import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lifeConfig } from '../config/life';
import { lightingConfig } from '../config/lighting';
import { architectureSizeM, codePrefix, paintedNameHeightM, signDefs, signSizeM, type SignDef } from '../data/codeModels';
import { palette } from '../data/materials';
import type { LoadedModel } from '../level/models';
import { architectureParts } from './architecture';
import { equipmentParts } from './equipment';

// Builds the models made in code (5.5d, decision 299): the catalogue is src/data/codeModels.ts. Each comes out as a
// `LoadedModel`, the same as a model file, so the level draws it as instances, and the editor and the asset browser show it
// like any other. All sizes are in metres (a level places them with scale 1). Their front faces +z, as the model files'.
//
// Moving parts are marked, not moved here: a part with `spin` turns (src/life/life.ts writes its copies each frame), and a
// glowing material carries `userData.blink`, the name of the light pattern src/life/life.ts plays on it.

/** A light pattern (src/life/life.ts plays it): always on, slow blink, quick blink, busy flicker, a smooth pulse, or a failing tube. */
export type Blink = 'steady' | 'slow' | 'quick' | 'activity' | 'pulse' | 'faulty';

const colours = {
  green: 0x4dff88,
  amber: 0xffa31a,
  red: 0xff4033,
  beam: 0xffb347,
  eyewashGreen: 0x1d8a4a,
  safetyYellow: 0xe3b51c,
};

/** A plain lit surface. */
const solid = (colour: string | number, metal = 0.2) => new THREE.MeshStandardMaterial({ color: colour, roughness: 0.7, metalness: metal });

/** A light: drawn brighter than paint whatever the lighting (unlit, it glows since 5.6), with the pattern src/life/life.ts plays on it. */
export function glow(colour: number, blink: Blink, phase = 0): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(lightingConfig.glowBrightness) });
  material.userData.blink = blink;
  material.userData.phase = phase;
  material.userData.colour = material.color.clone();
  return material;
}

/** A box `w` x `h` x `d` metres with its middle at (x, y, z). */
function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}

/** An upright cylinder, radius `r` (top radius `rTop` if given), height `h`, its base at (x, y, z). */
function cylinder(r: number, h: number, x: number, y: number, z: number, rTop = r): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(rTop, r, h, 16).translate(x, y + h / 2, z);
}

/** Pieces that share one material, merged into one part. */
function part(material: THREE.Material | THREE.Material[], ...pieces: THREE.BufferGeometry[]): LoadedModel['parts'][number] {
  const geometry = pieces.length === 1 ? pieces[0] : mergeGeometries(pieces, false);
  if (!geometry) throw new Error('code model pieces could not be merged');
  return { geometry, material };
}

/** The finished model: its bounds and triangle count from its parts. */
function finish(parts: LoadedModel['parts']): LoadedModel {
  const model: LoadedModel = { parts, bounds: new THREE.Box3(), triangles: 0 };
  for (const { geometry, cable } of parts) {
    geometry.computeBoundingBox();
    if (!cable) model.bounds.union(geometry.boundingBox!);
    model.triangles += (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
  }
  return model;
}

/** A fan in a square housing, facing +z, its hub at `hubY`; the blades spin. */
function fan(sizeM: number): LoadedModel['parts'] {
  const half = sizeM / 2;
  const depth = 0.12;
  const bar = 0.04;
  const housing = part(
    solid(palette.metal, 0.4),
    box(sizeM, bar, depth, 0, bar / 2, 0),
    box(sizeM, bar, depth, 0, sizeM - bar / 2, 0),
    box(bar, sizeM, depth, -half + bar / 2, half, 0),
    box(bar, sizeM, depth, half - bar / 2, half, 0),
    new THREE.CylinderGeometry(0.06, 0.06, 0.08, 12).rotateX(Math.PI / 2).translate(0, half, -0.02), // the motor
  );
  const back = part(solid(palette.darkMetal), new THREE.CircleGeometry(half - bar, 24).translate(0, half, -depth / 2 + 0.005)); // dark inside
  const bladeCount = 5;
  const blades = Array.from({ length: bladeCount }, (_, i) =>
    box(half * 0.75, 0.07, 0.008, half * 0.42, 0, 0)
      .rotateX(0.35) // pitched, as a real blade
      .rotateZ((i * Math.PI * 2) / bladeCount)
      .translate(0, half, 0.02),
  );
  const spinning = { ...part(solid(palette.labSeam, 0.3), ...blades), spin: { centre: new THREE.Vector3(0, half, 0), axis: new THREE.Vector3(0, 0, 1), turnsPerSec: lifeConfig.fanTurnsPerSec } };
  return [housing, back, spinning];
}

/** The fan turned to face up (on top of a chiller), its housing's base at 0. */
function topFan(): LoadedModel['parts'] {
  const parts = fan(0.6);
  const halfDepth = 0.06;
  const turn = new THREE.Matrix4().makeRotationX(-Math.PI / 2); // the front (+z) now faces up (+y)
  const lift = new THREE.Matrix4().makeTranslation(0, halfDepth, 0.3); // the housing back on the floor, centred
  const place = lift.multiply(turn);
  for (const p of parts) {
    p.geometry.applyMatrix4(place);
    if (p.spin) p.spin = { ...p.spin, centre: p.spin.centre.clone().applyMatrix4(place), axis: new THREE.Vector3(0, 1, 0) };
  }
  return parts;
}

/** How high the beam leaves the beacon, how far it reaches, and how wide it is at the lamp and at its end (metres). */
const beamHeightM = 0.2;
const beamReachM = 1.6;
const beamWidthM: readonly [number, number] = [0.08, 0.36];

/** One wedge of the beam along +x (`side` 1) or -x (-1), standing up, or lying flat (`flat`, so it reads from above too). */
function beamWedge(side: number, flat: boolean): THREE.BufferGeometry {
  const [near, far] = [beamWidthM[0] / 2, beamWidthM[1] / 2];
  const start = side * 0.08;
  const end = side * beamReachM;
  // Two triangles; the corner offsets go up and down (standing) or across (flat).
  const corners = [
    [start, -near], [end, -far], [end, far],
    [start, -near], [end, far], [start, near],
  ];
  const position = new Float32Array(corners.flatMap(([x, o]) => (flat ? [x, beamHeightM, o] : [x, beamHeightM + o, 0])));
  const bright = new THREE.Color(colours.beam).multiplyScalar(0.6);
  const colour = new Float32Array(corners.flatMap(([x]) => (Math.abs(x) < beamReachM / 2 ? [bright.r, bright.g, bright.b] : [0, 0, 0])));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  geometry.computeVertexNormals();
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(corners.length * 2), 2)); // unused, but every part merges alike
  return geometry;
}

/** The amber alarm beacon: a dark base, a pulsing lamp, and a beam that sweeps round (decision 298, answer 2 a). */
function beacon(): LoadedModel['parts'] {
  const base = part(solid(palette.darkMetal), cylinder(0.12, 0.06, 0, 0, 0));
  const lamp = part(glow(colours.amber, 'pulse'), cylinder(0.09, 0.14, 0, 0.06, 0, 0.085), new THREE.SphereGeometry(0.085, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.2, 0));
  // The beam: two wedges of light on opposite sides of the lamp, bright at the lamp and fading to nothing, drawn added on top
  // (light, not paint, so where it fades to black it adds nothing), turning together.
  const beamMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  beamMaterial.userData.lamp = true; // it goes dark with its lamp (5.8)
  const beams = [1, -1].flatMap((side) => [beamWedge(side, false), beamWedge(side, true)]);
  const beam = { ...part(beamMaterial, ...beams), spin: { centre: new THREE.Vector3(0, beamHeightM, 0), axis: new THREE.Vector3(0, 1, 0), turnsPerSec: lifeConfig.beaconTurnsPerSec } };
  return [base, lamp, beam];
}

/** A strip of status lights (`columns` by `rows` dots on a dark plate), facing +z; each dot plays a pattern. */
function statusLights(columns: number, rows: number, pattern: readonly [number, Blink][]): LoadedModel['parts'] {
  const dot = 0.014;
  const gap = 0.03;
  const w = columns * gap + 0.02;
  const h = rows * gap + 0.02;
  const plate = part(solid(palette.darkMetal), box(w, h, 0.01, 0, h / 2, 0));
  const groups = new Map<string, { material: THREE.Material; pieces: THREE.BufferGeometry[] }>();
  for (let i = 0; i < columns * rows; i++) {
    const [colour, blink] = pattern[i % pattern.length];
    const phase = (i * 0.37) % 1; // dots of one pattern blink out of step
    const key = `${colour}-${blink}-${blink === 'steady' ? 0 : i % 3}`;
    if (!groups.has(key)) groups.set(key, { material: glow(colour, blink, phase), pieces: [] });
    const x = -w / 2 + 0.01 + gap / 2 + (i % columns) * gap;
    const y = 0.01 + gap / 2 + Math.floor(i / columns) * gap;
    groups.get(key)!.pieces.push(box(dot, dot, 0.006, x, y, 0.007));
  }
  return [plate, ...[...groups.values()].map((group) => part(group.material, ...group.pieces))];
}

/** The eyewash station (left over from 5.5c): a yellow pedestal with a bowl and a push paddle, and a green sign on a post. */
function eyewash(): LoadedModel['parts'] {
  const yellow = solid(colours.safetyYellow, 0.1);
  const pedestal = part(
    yellow,
    cylinder(0.14, 0.02, 0, 0, 0), // the floor plate
    cylinder(0.025, 0.86, 0, 0.02, 0), // the pipe
    cylinder(0.07, 0.08, 0, 0.88, 0, 0.16), // the bowl
    box(0.12, 0.06, 0.01, 0.2, 0.92, 0), // the push paddle
    box(0.12, 0.012, 0.012, 0.14, 0.92, 0),
  );
  const nozzles = part(solid(palette.labWhite), cylinder(0.012, 0.04, -0.05, 0.9, 0), cylinder(0.012, 0.04, 0.05, 0.9, 0));
  const post = part(solid(palette.metal, 0.4), box(0.04, 1.2, 0.04, 0, 1.6, -0.18));
  const signFace = signMaterial({ name: 'eyewash', style: 'exit', lines: ['Eye wash'] }, 0.32, 0.22);
  const sign = part([solid(palette.labWhite), solid(palette.labWhite), solid(palette.labWhite), solid(palette.labWhite), signFace, solid(palette.labWhite)], new THREE.BoxGeometry(0.32, 0.22, 0.02).translate(0, 2.1, -0.15));
  return [pedestal, nozzles, post, sign];
}

/** Each sign style's colours: the board, the words, and a stripe or symbol colour. */
const signColours: Record<SignDef['style'], { board: string; text: string; mark: string }> = {
  zone: { board: '#2f3439', text: '#e8ecef', mark: palette.accent },
  painted: { board: '#6b6e71', text: '#f2f4f4', mark: '#f2f4f4' }, // the board only shows in tests: paint has none
  'painted-dark': { board: palette.labWhite, text: '#2f3439', mark: '#2f3439' },
  hazard: { board: '#f2c21b', text: '#111111', mark: '#111111' },
  notice: { board: '#1f5fa8', text: '#ffffff', mark: '#ffffff' },
  exit: { board: '#1d8a4a', text: '#ffffff', mark: '#ffffff' },
  label: { board: '#f4f4f0', text: '#111111', mark: '#111111' },
};

/** A sign's face: its words drawn on a canvas (browser only; in tests the face is plain board colour). */
function signMaterial(def: SignDef, widthM: number, heightM: number): THREE.Material {
  const colour = signColours[def.style];
  if (typeof document === 'undefined') return solid(colour.board, 0);
  const pxPerM = Math.min(600, 512 / widthM);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(widthM * pxPerM);
  canvas.height = Math.round(heightM * pxPerM);
  const g = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  g.fillStyle = colour.board;
  g.fillRect(0, 0, w, h);
  let textTop = 0;
  let textLeft = 0;
  if (def.style === 'zone') {
    g.fillStyle = colour.mark; // an accent stripe down the left
    g.fillRect(0, 0, h * 0.18, h);
    textLeft = h * 0.18;
  } else if (def.style === 'hazard') {
    g.fillStyle = colour.mark; // a warning triangle with "!" in the top half
    const size = h * 0.42;
    g.beginPath();
    g.moveTo(w / 2, h * 0.06);
    g.lineTo(w / 2 + size * 0.58, h * 0.06 + size);
    g.lineTo(w / 2 - size * 0.58, h * 0.06 + size);
    g.closePath();
    g.fill();
    g.fillStyle = colour.board;
    g.font = `bold ${Math.round(size * 0.7)}px sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('!', w / 2, h * 0.06 + size * 0.62);
    textTop = h * 0.52;
  }
  if (def.arrow) {
    g.fillStyle = colour.mark; // an arrow on the right
    g.font = `bold ${Math.round(h * 0.7)}px sans-serif`;
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    g.fillText('\u2192', w * 0.95, h / 2);
  }
  if (def.style === 'label' || def.style === 'notice') {
    g.strokeStyle = colour.mark;
    g.lineWidth = Math.max(2, h * 0.04);
    g.strokeRect(g.lineWidth, g.lineWidth, w - g.lineWidth * 2, h - g.lineWidth * 2);
  }
  // The words: as big as fits, centred in the space left.
  const lines = def.lines;
  const areaW = (def.arrow ? w * 0.7 : w - textLeft) * 0.88;
  const areaH = (h - textTop) * 0.8;
  let size = (areaH / lines.length) * 0.8;
  g.font = `bold ${Math.round(size)}px sans-serif`;
  const widest = Math.max(...lines.map((line) => g.measureText(line).width));
  if (widest > areaW) size *= areaW / widest;
  g.font = `bold ${Math.round(size)}px sans-serif`;
  g.fillStyle = colour.text;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const centreX = def.arrow ? w * 0.4 : textLeft + (w - textLeft) / 2;
  const lineH = size * 1.2;
  const firstY = textTop + (h - textTop) / 2 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, i) => g.fillText(line, centreX, firstY + i * lineH));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  // Exit signs glow, as real ones do; the rest are paint.
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.6, ...(def.style === 'exit' ? { emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.6 } : {}) });
}

/** Letter widths, as shares of the paint's height: an average capital, the number's square, and the gap after it. */
const paintedShare = { letter: 0.72, square: 0.86, gap: 0.22 };

/**
 * A name painted on a wall (5.7): capitals, with the zone's number cut out of a solid square before them. Only the paint is
 * drawn, so the wall shows between the letters.
 */
function paintedName(def: SignDef): LoadedModel['parts'] {
  const words = def.lines.join(' ').toUpperCase();
  const h = paintedNameHeightM;
  const before = def.number === undefined ? 0 : paintedShare.square + paintedShare.gap;
  const wideShare = before + words.length * paintedShare.letter;
  const face = new THREE.PlaneGeometry(h * wideShare, h).translate(0, h / 2, 0.005);
  const colour = signColours[def.style];
  if (typeof document === 'undefined') return [part(solid(colour.board, 0), face)];
  const px = 160;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(px * wideShare);
  canvas.height = px;
  const g = canvas.getContext('2d')!;
  g.fillStyle = colour.text;
  g.textBaseline = 'middle';
  g.font = `bold ${px}px sans-serif`;
  g.fillText(words, before * px, px * 0.54, canvas.width - before * px); // squeezed if the letters run wide
  if (def.number !== undefined) {
    const square = paintedShare.square * px;
    g.fillRect(0, (px - square) / 2, square, square);
    g.globalCompositeOperation = 'destination-out';
    g.textAlign = 'center';
    g.fillText(String(def.number), square / 2, px * 0.54);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return [part(new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), face)];
}

/** A sign: a 2 cm board, its words on the front (+z), plain on the back and edges. Its base's middle is the bottom edge. */
function sign(def: SignDef): LoadedModel['parts'] {
  if (def.style === 'painted' || def.style === 'painted-dark') return paintedName(def);
  const [w, h] = signSizeM[def.style];
  const plain = solid(def.style === 'label' ? palette.labWhite : palette.metal, 0.3);
  // BoxGeometry's faces in order: +x, -x, +y, -y, +z (the front), -z.
  return [part([plain, plain, plain, plain, signMaterial(def, w, h), plain], new THREE.BoxGeometry(w, h, 0.02).translate(0, h / 2, 0))];
}

/** Builds a code model by its level name (`code:<name>`); throws for a name the catalogue does not have. */
export function buildCodeModel(levelName: string): LoadedModel {
  const name = levelName.slice(codePrefix.length);
  switch (name) {
    case 'fan-wall':
      return finish(fan(0.5));
    case 'fan-top':
      return finish(topFan());
    case 'beacon':
      return finish(beacon());
    case 'eyewash':
      return finish(eyewash());
    case 'status-lights':
      return finish(statusLights(6, 1, [[colours.green, 'steady'], [colours.green, 'activity'], [colours.green, 'steady'], [colours.amber, 'slow'], [colours.green, 'activity'], [colours.green, 'quick']]));
    case 'status-panel':
      return finish(statusLights(4, 3, [[colours.green, 'steady'], [colours.green, 'activity'], [colours.amber, 'slow'], [colours.green, 'steady'], [colours.red, 'quick'], [colours.green, 'activity']]));
  }
  const architecture = architectureParts(name);
  if (architecture) {
    const model = finish(architecture);
    if (name === 'bench-lamp') model.lightAt = new THREE.Vector3(0, architectureSizeM.benchLampUpM - lightingConfig.work.belowM, architectureSizeM.benchLampReachM);
    return model;
  }
  const equipment = equipmentParts(name);
  if (equipment) return finish(equipment);
  const def = signDefs.find((candidate) => candidate.name === name);
  if (!def) throw new Error(`There is no model made in code called "${name}"`);
  return finish(sign(def));
}
