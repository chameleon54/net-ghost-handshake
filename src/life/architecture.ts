import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { architectureSizeM } from '../data/codeModels';
import { palette } from '../data/materials';
import { texturedMaterial } from '../level/materials';
import type { LoadedModel } from '../level/models';
import type { Blink } from './codeModels';

// The building's own structure, made in code (5.5f, decision 300): the coffered concrete ceiling, steel trusses, hanging
// light fittings, ducts, pipe runs, cable trays, door frames and concrete wall fins. All decoration: no collision, route or
// cover. Sizes are in metres (placed with scale 1), the front faces +z, the base is at y 0, and long pieces run along x.
// The catalogue (names, sizes) is in src/data/codeModels.ts.

type Part = LoadedModel['parts'][number];

/** A plain surface. */
export const solid = (colour: string | number, metal = 0.2, rough = 0.7) => new THREE.MeshStandardMaterial({ color: colour, roughness: rough, metalness: metal });

/** One of the lab's materials (src/data/materials.ts) in the browser, so a fin matches the concrete walls; a plain colour in tests. */
export const labMaterial = (name: string, fallback: string): THREE.Material => (typeof document === 'undefined' ? solid(fallback, 0.05, 0.9) : texturedMaterial(name));

/** A light that is always on, or plays a pattern (src/life/life.ts), unlit by the scene. */
export function glow(colour: number, blink: Blink): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ color: colour });
  material.userData.blink = blink;
  material.userData.phase = 0;
  material.userData.colour = new THREE.Color(colour);
  return material;
}

/** A box `w` x `h` x `d` with its middle at (x, y, z). */
export const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** A cylinder along x, radius `r`, `length` long, its middle at (x, y, z). */
export const pipe = (r: number, length: number, x: number, y: number, z: number) => new THREE.CylinderGeometry(r, r, length, 12).rotateZ(Math.PI / 2).translate(x, y, z);

/**
 * Picture coordinates in metres, projected along each face's facing (as src/level/greybox.ts gives box faces), so a lab
 * material repeats at its real size on a fin or a rib however long it is.
 */
export function metreUvs(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const [nx, ny] = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i))];
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const [u, v] = nx >= 0.5 ? [z, y] : ny >= 0.5 ? [x, z] : [x, y];
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/** Pieces that share one material, merged into one part. */
export function part(material: THREE.Material, ...pieces: THREE.BufferGeometry[]): Part {
  const geometry = pieces.length === 1 ? pieces[0] : mergeGeometries(pieces, false);
  if (!geometry) throw new Error('architecture pieces could not be merged');
  return { geometry, material };
}

/**
 * A 6 m square of coffered ceiling: concrete ribs hanging under the slab, 2 m apart, making a grid of deep square
 * hollows (the hall's ceiling, after Control's concrete). The ribs on its edges are half width, so squares laid side by
 * side meet in full ribs. Its base is the ribs' underside; the slab itself is the level's ceiling box.
 */
function ceilingCoffers(): Part[] {
  const [size, depth] = [architectureSizeM.cofferM, architectureSizeM.cofferRibDepthM];
  const rib = architectureSizeM.cofferRibM;
  const half = size / 2;
  const pieces: THREE.BufferGeometry[] = [];
  for (let line = -half; line <= half + 1e-6; line += architectureSizeM.cofferSpacingM) {
    const edge = Math.abs(Math.abs(line) - half) < 1e-6;
    const w = edge ? rib / 2 : rib;
    const at = edge ? line - Math.sign(line) * (rib / 4) : line;
    pieces.push(metreUvs(box(size, depth, w, 0, depth / 2, at))); // along x
    pieces.push(metreUvs(box(w, depth, size, at, depth / 2, 0))); // along z
  }
  return [part(labMaterial('concrete', palette.concrete), ...pieces)];
}

/** A 6 m steel truss along x (top and bottom chords, a zigzag of diagonals, posts at the ends), hung under the ceiling. */
function truss(): Part[] {
  const { trussLengthM: length, trussHeightM: height } = architectureSizeM;
  const chord = 0.12;
  const width = 0.2;
  const bar = 0.07;
  const half = length / 2;
  const pieces = [box(length, chord, width, 0, chord / 2, 0), box(length, chord, width, 0, height - chord / 2, 0), box(bar, height, bar, -half + bar / 2, height / 2, 0), box(bar, height, bar, half - bar / 2, height / 2, 0)];
  const bays = 6;
  const inner = length - bar * 2; // between the end posts, so no diagonal pokes out past the ends
  const bayM = inner / bays;
  const rise = height - chord * 2;
  const slant = Math.atan2(rise, bayM);
  const barLength = Math.hypot(rise, bayM);
  for (let i = 0; i < bays; i++) {
    const midX = -inner / 2 + bayM * (i + 0.5);
    pieces.push(box(barLength, bar, bar, 0, 0, 0).rotateZ(i % 2 === 0 ? slant : -slant).translate(midX, height / 2, 0));
  }
  return [part(labMaterial('painted-steel', palette.darkMetal), ...pieces.map(metreUvs))];
}

/** A hanging fluorescent fitting: a housing with a glowing diffuser under it, on two wires `dropM` long. Its base is the diffuser. */
function pendantLight(blink: Blink): Part[] {
  const { lightLengthM: length, lightDropM: drop } = architectureSizeM;
  const housingH = 0.1;
  const diffuserH = 0.03;
  const housing = part(solid(palette.labWhite, 0.3, 0.5), box(length, housingH, 0.24, 0, diffuserH + housingH / 2, 0));
  const diffuser = part(glow(0xf2f7ff, blink), box(length - 0.08, diffuserH, 0.18, 0, diffuserH / 2, 0));
  const wireTop = diffuserH + housingH;
  const wires = part(solid(palette.darkMetal, 0.5), box(0.008, drop, 0.008, -length * 0.35, wireTop + drop / 2, 0), box(0.008, drop, 0.008, length * 0.35, wireTop + drop / 2, 0));
  return [housing, diffuser, wires];
}

/** A 3 m length of rectangular painted steel duct along x, with joint flanges and two hanger rods going up. */
function duct(): Part[] {
  const { ductLengthM: length, ductWidthM: width, ductHeightM: height, ductRodM: rod } = architectureSizeM;
  const flange = 0.03;
  const metal = labMaterial('painted-steel', '#9aa1a6');
  const middle = flange + height / 2; // the flanges stand out below the duct, so they are its base
  const body = part(metal, ...[box(length, height, width, 0, middle, 0), box(0.04, height + flange * 2, width + flange * 2, -length / 2 + 0.02, middle, 0), box(0.04, height + flange * 2, width + flange * 2, length / 2 - 0.02, middle, 0)].map(metreUvs));
  const top = flange + height;
  const rods = part(solid(palette.darkMetal, 0.5), box(0.02, rod, 0.02, -length / 4, top + rod / 2, 0), box(0.02, rod, 0.02, length / 4, top + rod / 2, 0));
  return [body, rods];
}

/** A 3 m run of three pipes along x on wall brackets (green water, yellow gas, grey return); its back (-z) goes against the wall. */
function pipeRun(): Part[] {
  const length = architectureSizeM.pipeLengthM;
  const depth = architectureSizeM.pipeDepthM;
  const back = -depth / 2;
  const pipes: [number, number, string][] = [
    [0.07, 0.42, '#2f7d4f'],
    [0.05, 0.24, '#d1a21d'],
    [0.06, 0.08, '#8c9399'],
  ];
  const parts = pipes.map(([r, y, colour]) => part(solid(colour, 0.35, 0.5), pipe(r, length, 0, y, back + 0.14)));
  const brackets = [-length / 2 + 0.3, length / 2 - 0.3].flatMap((x) => [box(0.05, 0.54, 0.04, x, 0.27, back + 0.02), box(0.04, 0.04, 0.2, x, 0.42, back + 0.12), box(0.04, 0.04, 0.2, x, 0.24, back + 0.12), box(0.04, 0.04, 0.2, x, 0.08, back + 0.12)]);
  return [...parts, part(solid(palette.darkMetal, 0.5), ...brackets)];
}

/** A 3 m ladder cable tray along x, full of cables, hung on two rods going up. */
function cableTray(): Part[] {
  const { trayLengthM: length, trayWidthM: width, trayRodM: rod } = architectureSizeM;
  const side = 0.08;
  const steel = solid('#b4babe', 0.55, 0.5);
  const rungs = Array.from({ length: Math.round(length / 0.3) }, (_, i) => box(0.03, 0.015, width, -length / 2 + 0.15 + i * 0.3, 0.008, 0));
  const tray = part(steel, box(length, side, 0.015, 0, side / 2, -width / 2), box(length, side, 0.015, 0, side / 2, width / 2), ...rungs);
  const cables = part(solid('#1b1e21', 0.05, 0.8), ...[-0.12, -0.04, 0.05, 0.13].map((z, i) => pipe(0.022 + (i % 2) * 0.008, length, 0, 0.04, z)));
  const rods = part(solid(palette.darkMetal, 0.5), box(0.015, rod, 0.015, -length / 3, side + rod / 2, 0), box(0.015, rod, 0.015, length / 3, side + rod / 2, 0));
  return [tray, cables, rods];
}

/**
 * A heavy frame round a doorway (after the Black Mesa test labs): hazard-striped jambs and a dark steel head, a little
 * proud of the wall on both sides. Its opening is the doorway's (2 m by 2.5 m) and 1 cm more all round, so nothing is
 * narrowed and none of its faces lies on the wall's end (two faces in one place flicker).
 */
function doorFrame(): Part[] {
  const { doorWidthM: door, doorHeightM: doorHigh, frameM: frame, frameDepthM: depth, frameClearM: clear } = architectureSizeM;
  const [opening, high] = [door + clear * 2, doorHigh + clear];
  const jambX = opening / 2 + frame / 2;
  const jambs = part(labMaterial('hazard', palette.warning), metreUvs(box(frame, high, depth, -jambX, high / 2, 0)), metreUvs(box(frame, high, depth, jambX, high / 2, 0)));
  const head = part(solid(palette.darkMetal, 0.5, 0.5), box(opening + frame * 2, frame * 1.5, depth, 0, high + (frame * 1.5) / 2, 0));
  return [jambs, head];
}

/** A concrete fin (pilaster) standing out from a wall, giving the upper walls their rhythm (after Control). */
function wallFin(): Part[] {
  const { finWidthM: w, finHeightM: h, finDepthM: d } = architectureSizeM;
  return [part(labMaterial('concrete', palette.concrete), metreUvs(box(w, h, d, 0, h / 2, 0)))];
}

/** The architecture pieces' parts by name, or null for a name that is not one. */
export function architectureParts(name: string): Part[] | null {
  switch (name) {
    case 'ceiling-coffers':
      return ceilingCoffers();
    case 'truss':
      return truss();
    case 'pendant-light':
      return pendantLight('steady');
    case 'pendant-light-flicker':
      return pendantLight('activity');
    case 'duct':
      return duct();
    case 'pipe-run':
      return pipeRun();
    case 'cable-tray':
      return cableTray();
    case 'door-frame':
      return doorFrame();
    case 'wall-fin':
      return wallFin();
  }
  return null;
}
