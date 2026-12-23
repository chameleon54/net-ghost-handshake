import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MarkingKind } from '../data/codeModels';
import { palette } from '../data/materials';
import type { LevelMarking } from '../level/levelData';

// Floor markings (5.5d, decision 299): flat painted rectangles from the level's `markings` list, drawn just above the floor
// they lie on. All markings of one kind are merged into one mesh, so the whole list costs three draw calls. Their pictures
// repeat at real size, like the materials (src/level/materials.ts). Browser only (canvases).

/** How far above its floor a marking is drawn, so it never flickers with the floor. */
const liftM = 0.004;

/** Each kind's picture: how many metres one copy covers, and how it is painted. */
const kinds: Record<MarkingKind, { tileM: number; paint: (g: CanvasRenderingContext2D, px: number) => void }> = {
  'hazard-tape': {
    tileM: 0.3,
    paint(g, px) {
      g.fillStyle = palette.warning;
      g.fillRect(0, 0, px, px);
      g.fillStyle = palette.warningDark; // diagonal bands that join up from copy to copy
      const band = px / 4;
      for (let x = -px; x < px * 2; x += band * 2) {
        g.beginPath();
        g.moveTo(x, px);
        g.lineTo(x + band, px);
        g.lineTo(x + band + px, 0);
        g.lineTo(x + px, 0);
        g.fill();
      }
    },
  },
  walkway: {
    tileM: 1,
    paint(g, px) {
      g.fillStyle = '#d8c35a'; // worn yellow floor paint
      g.fillRect(0, 0, px, px);
      g.fillStyle = 'rgba(0, 0, 0, 0.12)'; // scuffs
      for (let i = 0; i < 40; i++) g.fillRect((i * 53) % px, (i * 97) % px, 3 + (i % 5), 2);
    },
  },
  'keep-clear': {
    tileM: 0.6,
    paint(g, px) {
      g.clearRect(0, 0, px, px); // the floor shows between thin hatching lines
      g.strokeStyle = palette.warning;
      g.lineWidth = px * 0.08;
      for (let x = -px; x <= px * 2; x += px / 2) {
        g.beginPath();
        g.moveTo(x, px);
        g.lineTo(x + px, 0);
        g.stroke();
      }
    },
  },
};

const materials = new Map<MarkingKind, THREE.Material>();

/** The material for a kind, made once. */
function material(kind: MarkingKind): THREE.Material {
  let known = materials.get(kind);
  if (!known) {
    const px = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = px;
    kinds[kind].paint(canvas.getContext('2d')!, px);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    known = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9, transparent: kind === 'keep-clear', depthWrite: kind !== 'keep-clear', polygonOffset: true, polygonOffsetFactor: -2 });
    materials.set(kind, known);
  }
  return known;
}

/** One marking's flat rectangle in the level's space, its picture coordinates in tiles. */
export function markingGeometry(marking: LevelMarking): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(marking.widthM, marking.depthM);
  const uv = geometry.getAttribute('uv');
  const tileM = kinds[marking.kind].tileM;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * marking.widthM) / tileM, (uv.getY(i) * marking.depthM) / tileM);
  geometry.rotateX(-Math.PI / 2); // lying on the floor, facing up
  geometry.rotateY((marking.yawDeg * Math.PI) / 180);
  geometry.translate(marking.xM, marking.yM + liftM, marking.zM);
  return geometry;
}

/** The level's markings drawn: one mesh per kind used. */
export function drawMarkings(markings: readonly LevelMarking[]): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  for (const kind of Object.keys(kinds) as MarkingKind[]) {
    const pieces = markings.filter((marking) => marking.kind === kind).map(markingGeometry);
    if (pieces.length === 0) continue;
    const merged = mergeGeometries(pieces, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material(kind));
    mesh.receiveShadow = true;
    meshes.push(mesh);
  }
  return meshes;
}
