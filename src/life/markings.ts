import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lightingConfig } from '../config/lighting';
import { fixtureConfig, poolLamps } from '../config/fixtures';
import type { MarkingKind } from '../data/codeModels';
import { palette } from '../data/materials';
import { nextBuffer } from '../fx/spareBuffers';
import { overFootprint } from '../level/boxShape';
import type { LevelDressing, LevelMarking } from '../level/levelData';

// Markings (5.5d, decision 299): flat painted rectangles from the level's `markings` list, drawn just above the floor they
// lie on, or just off the wall they are painted on (5.5f, decision 300). All markings of one kind are merged into one
// mesh, so the whole list costs one draw call per kind. Tape, walkways and wall paint repeat at real size, like the
// materials (src/level/materials.ts); grime (stains, leaks, scuffs, dust) is one picture stretched over its rectangle.
// Browser only (canvases).

/** How far off its floor or wall a marking is drawn, so it never flickers with it. */
const liftM = 0.004;

/**
 * Each kind's picture: how many metres one copy covers along the marking (`tileM`), or `stretch` (one picture over the
 * whole rectangle); `band` repeats along it but stretches across it (a stripe of wall paint); `see` lets what is under it
 * show through (hatching, grime).
 */
interface KindLook {
  tileM: number;
  stretch?: boolean;
  band?: boolean;
  see?: boolean;
  /** Light, not paint (5.6): added to what is under it, unlit, at this share of a lamp's brightness. */
  light?: number;
  /** The light's colour, if not a work lamp's. */
  colour?: number;
  paint: (g: CanvasRenderingContext2D, px: number) => void;
}

/** A soft dark blot, for grime: a radial fade from `colour` at `alpha` to nothing. */
function blot(g: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string, alpha: number): void {
  const fade = g.createRadialGradient(x, y, 0, x, y, r);
  fade.addColorStop(0, `rgba(${colour}, ${alpha})`);
  fade.addColorStop(1, `rgba(${colour}, 0)`);
  g.fillStyle = fade;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Numbers that look random but are the same every time, so grime does not change between loads. */
const settled = (i: number): number => {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

/** A round pool of light, brightest in the middle, fading out. */
function lightPool(g: CanvasRenderingContext2D, px: number): void {
  g.clearRect(0, 0, px, px);
  const fade = g.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
  fade.addColorStop(0, 'rgba(255, 255, 255, 1)');
  fade.addColorStop(0.5, 'rgba(255, 255, 255, 0.45)');
  fade.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, px, px);
}

/** A plain painted stripe. */
const stripe = (colour: string) => (g: CanvasRenderingContext2D, px: number) => {
  g.fillStyle = colour;
  g.fillRect(0, 0, px, px);
};

const kinds: Record<MarkingKind, KindLook> = {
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
    see: true,
  },
  // Wall paint (5.5f): the dark band where the white panels meet the concrete, with a thin red line (after Control).
  'wall-band': {
    tileM: 1,
    band: true,
    paint(g, px) {
      g.fillStyle = palette.darkMetal;
      g.fillRect(0, 0, px, px);
      g.fillStyle = '#5a6168'; // a lighter top edge, as a lip catching the light
      g.fillRect(0, 0, px, px * 0.08);
      g.fillStyle = '#b3261e';
      g.fillRect(0, px * 0.7, px, px * 0.07);
    },
  },
  skirting: {
    tileM: 1,
    band: true,
    paint(g, px) {
      g.fillStyle = '#26292d';
      g.fillRect(0, 0, px, px);
      g.fillStyle = '#3d4247';
      g.fillRect(0, 0, px, px * 0.12);
    },
  },
  // Grime (5.5f, answer 4 a: lived in but kept).
  stain: {
    tileM: 1,
    stretch: true,
    see: true,
    paint(g, px) {
      g.clearRect(0, 0, px, px);
      for (let i = 0; i < 9; i++) blot(g, px * (0.25 + settled(i) * 0.5), px * (0.25 + settled(i + 50) * 0.5), px * (0.12 + settled(i + 90) * 0.2), '45, 38, 30', 0.28);
    },
  },
  leak: {
    tileM: 1,
    stretch: true,
    see: true,
    paint(g, px) {
      g.clearRect(0, 0, px, px);
      // Streaks running down from the top (the canvas's top is the marking's top), rusty and fading.
      for (let i = 0; i < 14; i++) {
        const x = px * (0.2 + settled(i) * 0.6);
        const w = px * (0.02 + settled(i + 20) * 0.05);
        const long = px * (0.4 + settled(i + 40) * 0.6);
        const fade = g.createLinearGradient(0, 0, 0, long);
        fade.addColorStop(0, 'rgba(92, 58, 30, 0.45)');
        fade.addColorStop(1, 'rgba(92, 58, 30, 0)');
        g.fillStyle = fade;
        g.fillRect(x, 0, w, long);
      }
      blot(g, px / 2, 0, px * 0.3, '70, 48, 28', 0.4);
    },
  },
  scuff: {
    tileM: 1,
    stretch: true,
    see: true,
    paint(g, px) {
      g.clearRect(0, 0, px, px);
      g.lineCap = 'round';
      // Black rubber arcs where trolleys and boots turned.
      for (let i = 0; i < 12; i++) {
        g.strokeStyle = `rgba(20, 20, 20, ${0.15 + settled(i) * 0.2})`;
        g.lineWidth = px * (0.006 + settled(i + 7) * 0.012);
        g.beginPath();
        const r = px * (0.2 + settled(i + 3) * 0.5);
        const start = settled(i + 11) * Math.PI * 2;
        g.arc(px * (0.3 + settled(i + 5) * 0.4), px * (0.3 + settled(i + 9) * 0.4), r, start, start + 0.4 + settled(i + 13) * 0.8);
        g.stroke();
      }
    },
  },
  dust: {
    tileM: 1,
    stretch: true,
    see: true,
    paint(g, px) {
      // Grey-brown dust, thickest along one long edge (the canvas's bottom: put it against the wall).
      const fade = g.createLinearGradient(0, px, 0, 0);
      fade.addColorStop(0, 'rgba(110, 100, 85, 0.45)');
      fade.addColorStop(1, 'rgba(110, 100, 85, 0)');
      g.fillStyle = fade;
      g.fillRect(0, 0, px, px);
      for (let i = 0; i < 200; i++) {
        g.fillStyle = `rgba(80, 72, 60, ${0.1 + settled(i) * 0.2})`;
        g.fillRect(settled(i + 300) * px, px * (1 - settled(i + 600) ** 2), 2, 2);
      }
    },
  },
  // A warm pool of light under a lamp that carries no real light (5.6, decision 307).
  'light-pool': {
    tileM: 1,
    stretch: true,
    light: 0.55,
    paint: lightPool,
  },
  // The same, fainter and paler, under a strip light the ceiling's light cannot reach: below a floor or a catwalk (decision 313).
  'strip-pool': {
    tileM: 1,
    stretch: true,
    light: 0.2,
    colour: lightingConfig.ceiling.colour,
    paint: lightPool,
  },
  // The server core's cool light, on its racks and floor (5.7).
  'cool-pool': {
    tileM: 1,
    stretch: true,
    light: 0.35,
    colour: lightingConfig.coolColour,
    paint: lightPool,
  },
  // What the test rig's viewports spill in front of them (5.7).
  'rig-pool': {
    tileM: 1,
    stretch: true,
    light: 0.3,
    colour: lightingConfig.rigColour,
    paint: lightPool,
  },
  // A stripe along each of the ring's side walkways, so you know which one you are on (5.7): observation west, staff east.
  'band-blue': { tileM: 1, band: true, paint: stripe('#2f6f9f') },
  'band-ochre': { tileM: 1, band: true, paint: stripe('#b98328') },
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
    if (kinds[kind].stretch || kinds[kind].band) texture.wrapT = THREE.ClampToEdgeWrapping;
    if (kinds[kind].stretch) texture.wrapS = THREE.ClampToEdgeWrapping;
    const see = kinds[kind].see === true;
    const light = kinds[kind].light;
    known =
      light === undefined
        ? new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9, transparent: see, depthWrite: !see, polygonOffset: true, polygonOffsetFactor: -2 })
        : new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color(kinds[kind].colour ?? lightingConfig.work.colour).multiplyScalar(light), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 });
    materials.set(kind, known);
  }
  return known;
}

/** One marking's flat rectangle in the level's space, its picture coordinates in tiles (or 0 to 1 where it stretches). */
export function markingGeometry(marking: LevelMarking): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(marking.widthM, marking.depthM);
  const uv = geometry.getAttribute('uv');
  const look = kinds[marking.kind];
  const across = look.stretch ? 1 : marking.widthM / look.tileM;
  const along = look.stretch || look.band ? 1 : marking.depthM / look.tileM;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * across, uv.getY(i) * along);
  const yaw = (marking.yawDeg * Math.PI) / 180;
  if (marking.onWall) {
    geometry.translate(0, marking.depthM / 2, liftM); // standing on its bottom edge, just off the wall, facing +z
    geometry.rotateY(yaw);
    geometry.translate(marking.xM, marking.yM, marking.zM);
    return geometry;
  }
  geometry.rotateX(-Math.PI / 2); // lying on the floor, facing up
  geometry.rotateY(yaw);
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
    if (kinds[kind].light !== undefined) merged.setAttribute('color', new THREE.BufferAttribute(new Float32Array(merged.getAttribute('position').count * 3).fill(1), 3)); // how bright each pool is
    const mesh = new THREE.Mesh(merged, material(kind));
    mesh.userData.marking = kind;
    mesh.receiveShadow = true;
    meshes.push(mesh);
  }
  return meshes;
}

const verticesPerPool = 4;

/** The lamps (places in the dressing list) that feed a pool of light: its kind of lamp, over it or just past its edge. */
export function lampsOver(pool: LevelMarking, dressing: readonly LevelDressing[]): number[] {
  const lamp = poolLamps[pool.kind];
  const area = { ...pool, depthM: pool.onWall ? 0 : pool.depthM, heightM: 0 };
  return dressing.flatMap(({ model, xM, zM }, piece) => (model === lamp && overFootprint(area, xM, zM, fixtureConfig.poolReachM) ? [piece] : []));
}

/** The painted pools of light, which dim as the lamps over them break (5.8). */
export class LightPools {
  private readonly pools: { mesh: THREE.Mesh; vertex: number; lamps: number[]; share: number }[] = [];

  constructor(markings: readonly LevelMarking[], dressing: readonly LevelDressing[], meshes: readonly THREE.Mesh[]) {
    for (const mesh of meshes) {
      if (!mesh.geometry.hasAttribute('color')) continue;
      markings
        .filter(({ kind }) => kind === mesh.userData.marking) // in the order they were merged
        .forEach((pool, i) => {
          const lamps = lampsOver(pool, dressing);
          if (lamps.length > 0) this.pools.push({ mesh, vertex: i * verticesPerPool, lamps, share: 1 });
        });
    }
  }

  /** Each pool as bright as the share of its lamps that still work. */
  showBroken(broken: ReadonlySet<number>): void {
    for (const pool of this.pools) {
      const share = pool.lamps.filter((piece) => !broken.has(piece)).length / pool.lamps.length;
      if (share === pool.share) continue;
      pool.share = share;
      const colour = nextBuffer(pool.mesh.geometry.getAttribute('color') as THREE.BufferAttribute);
      pool.mesh.geometry.setAttribute('color', colour);
      for (let i = pool.vertex; i < pool.vertex + verticesPerPool; i++) colour.setXYZ(i, share, share, share);
    }
  }
}
