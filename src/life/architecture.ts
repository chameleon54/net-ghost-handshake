import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lightingConfig } from '../config/lighting';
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

/** A light that is always on, or plays a pattern (src/life/life.ts), unlit by the scene; brighter than paint, so it glows (5.6). */
export function glow(colour: number, blink: Blink): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(lightingConfig.glowBrightness) });
  material.userData.blink = blink;
  material.userData.phase = 0;
  material.userData.colour = material.color.clone();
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
  return [part(labMaterial('pale-concrete', palette.concrete), ...pieces)];
}

/**
 * The light well over the test rig (5.7): in place of one coffered square, a flat soffit level with the ribs' undersides
 * and, hanging from it, a deep frame round one large soft panel in nine fields. Its base is the frame's underside. The
 * panel is unlit and only just white; its light on the floor is a pool in the ceiling's mask (src/config/lighting.ts).
 */
function lightWell(): Part[] {
  const { cofferM: square, wellM: well, wellDropM: drop, wellPanelUpM: up } = architectureSizeM;
  const wall = 0.12;
  const inside = well - wall * 2;
  const ring = (outer: number, inner: number, h: number, y: number) => {
    const w = (outer - inner) / 2;
    const at = (inner + w) / 2;
    return [box(outer, h, w, 0, y, -at), box(outer, h, w, 0, y, at), box(w, h, inner, -at, y, 0), box(w, h, inner, at, y, 0)];
  };
  const soffit = part(labMaterial('pale-concrete', palette.concrete), ...ring(square, well, 0.06, drop + 0.03).map(metreUvs));
  const frame = part(labMaterial('clean-steel', palette.metal), ...ring(well, inside, drop + 0.06, (drop + 0.06) / 2).map(metreUvs));
  const third = inside / 3;
  const bars = part(solid(palette.darkMetal, 0.3), ...[-third / 2, third / 2].flatMap((at) => [box(inside, 0.08, 0.06, 0, up - 0.04, at), box(0.06, 0.08, inside, at, up - 0.04, 0)]));
  const share = lightingConfig.wellBrightness / lightingConfig.glowBrightness;
  const dimmed = (by: number) => {
    const material = glow(0xfff4e6, 'steady');
    material.color.multiplyScalar(share * by);
    material.userData.colour = material.color.clone();
    return material;
  };
  const panel = part(dimmed(1), box(inside, 0.03, inside, 0, up + 0.015, 0));
  const lit = part(dimmed(0.35), ...ring(inside, inside - 0.02, up, up / 2)); // the frame's inner faces, lit by the panel
  return [soffit, frame, bars, panel, lit];
}

/** A cool light bar along x for the tops of the server racks (5.7): a dark housing with a glowing underside, which is its base. */
function coolStrip(): Part[] {
  const length = architectureSizeM.coolStripM;
  return [part(glow(lightingConfig.coolColour, 'steady'), box(length, 0.02, 0.05, 0, 0.01, 0)), part(solid(palette.darkMetal, 0.4), box(length + 0.04, 0.05, 0.08, 0, 0.045, 0))];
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
  return [part(labMaterial('clean-steel', palette.metal), ...pieces.map(metreUvs))];
}

/** A hanging fluorescent fitting: a housing with a glowing diffuser under it, on two cables `lightDropM` long, each its own part so it can snap (5.8). Its base is the diffuser. */
function pendantLight(blink: Blink): Part[] {
  const { lightLengthM: length, lightDropM: drop } = architectureSizeM;
  const housingH = 0.1;
  const diffuserH = 0.03;
  const housing = part(solid(palette.labWhite, 0.3, 0.5), box(length, housingH, 0.24, 0, diffuserH + housingH / 2, 0));
  const diffuser = part(glow(0xfff1de, blink), box(length - 0.08, diffuserH, 0.18, 0, diffuserH / 2, 0));
  const wireTop = diffuserH + housingH;
  const steel = solid(palette.darkMetal, 0.5);
  const cables = [-0.35, 0.35].map((share) => {
    const x = length * share;
    return { ...part(steel, box(0.008, drop, 0.008, x, wireTop + drop / 2, 0)), cable: { top: new THREE.Vector3(x, wireTop + drop, 0), end: new THREE.Vector3(x, wireTop, 0) } };
  });
  return [housing, diffuser, ...cables];
}

/** A round bar `r` thick from one point to another. */
function bar(r: number, from: THREE.Vector3, to: THREE.Vector3): THREE.BufferGeometry {
  const along = to.clone().sub(from);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize());
  return new THREE.CylinderGeometry(r, r, along.length(), 10).applyQuaternion(turn).translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
}

/**
 * A warm work lamp for a bench (5.8 part A2, instead of the hanging ones): a foot, two arms and an enamelled dome shade
 * over a glowing bulb face, `benchLampUpM` over the bench and `benchLampReachM` in front (+z) of the foot. The lamp's
 * real light shines down from just under the face (src/level/lighting.ts). Screwed down: it breaks, but never moves.
 */
function benchLamp(): Part[] {
  const { benchLampUpM: up, benchLampReachM: reach, benchLampShadeM: shade } = architectureSizeM;
  const high = shade * 0.85;
  const face = part(glow(0xffd2a0, 'steady'), new THREE.CylinderGeometry(shade - 0.012, shade - 0.012, 0.01, 24).translate(0, up + 0.005, reach));
  const dome = new THREE.CylinderGeometry(shade * 0.35, shade, high, 24).translate(0, up + high / 2 + 0.002, reach);
  const cap = new THREE.CylinderGeometry(0.03, 0.03, 0.05, 12).translate(0, up + high + 0.025, reach);
  const shell = part(solid('#3d4a45', 0.4, 0.45), dome, cap, new THREE.CylinderGeometry(0.085, 0.095, 0.025, 24).translate(0, 0.0125, 0));
  const [foot, elbow, head] = [new THREE.Vector3(0, 0.025, 0), new THREE.Vector3(0, up * 0.72, -0.12), new THREE.Vector3(0, up + high + 0.03, reach)];
  const joint = (at: THREE.Vector3) => new THREE.SphereGeometry(0.018, 10, 8).translate(at.x, at.y, at.z);
  const plain = [bar(0.009, foot, elbow), bar(0.009, elbow, head), joint(elbow), joint(head)];
  return [face, shell, part(solid(palette.darkMetal, 0.5), ...plain)];
}

/**
 * A red emergency light for a wall (5.6): a steel back plate, a red lens that pulses slowly, and its red glow on the wall
 * round it, painted (a real light costs too much, decision 307) and pulsing with the lens. Its back (-z) goes on the wall;
 * its base is the painted glow's bottom edge, so the lens is half the glow's size up.
 */
function emergencyLight(): Part[] {
  const [w, h, plate] = [0.18, 0.24, 0.05];
  const size = lightingConfig.emergencyWash.sizeM;
  const middle = size / 2;
  const back = part(solid(palette.darkMetal, 0.5, 0.5), box(w, h, plate, 0, middle, plate / 2));
  const lens = part(glow(0xff2a1a, 'pulse'), new THREE.CylinderGeometry(0.06, 0.07, 0.07, 16).rotateX(Math.PI / 2).translate(0, middle, plate + 0.035));
  const wash = glow(0xff2a1a, 'pulse');
  wash.color.multiplyScalar(lightingConfig.emergencyWash.brightness / lightingConfig.glowBrightness);
  wash.userData.colour = wash.color.clone();
  Object.assign(wash, { map: washPicture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  return [back, lens, part(wash, new THREE.PlaneGeometry(size, size).translate(0, middle, 0.005))];
}

/** A soft round glow, bright in the middle and fading to nothing at the edge (no picture in tests). */
function washPicture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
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
    case 'light-well':
      return lightWell();
    case 'cool-strip':
      return coolStrip();
    case 'truss':
      return truss();
    case 'pendant-light':
      return pendantLight('steady');
    case 'pendant-light-flicker':
      return pendantLight('faulty');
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
    case 'bench-lamp':
      return benchLamp();
    case 'emergency-light':
      return emergencyLight();
  }
  return null;
}
