import * as THREE from 'three';
import { isCodeModel } from '../data/codeModels';
import type { RoomBox } from '../data/greyboxRoom';

// Models on boxes (5.5b, decision 287). A box may carry a `model`: the box stays the collision, cover and route truth, and
// the model is only its skin, scaled evenly to fit inside it, standing on its base, centred and turned with it. This file
// is the maths and the names, with no loading and no drawing, so it can be tested; src/level/models.ts loads and draws.

/** A game model: a file `src/assets/models/<name>.glb` (Part 2 of 5.5b copies the chosen kit's pieces there). */
export const gameModelPattern = /^prop-[a-z0-9-]+$/;
/** A kit model, for trying kits on the dev server only: `kit:<kit folder>/<path to the file>` in the kits folder. */
export const kitPrefix = 'kit:';
/** The dev server's kits endpoints (the names match vite.config.ts). */
export const kitListUrl = '/__kits/list';
export const kitFilesUrl = '/__kits/file/';
export const kitCopyUrl = '/__kits/copy';
/** A model may be turned inside its box by quarter turns, since kits do not agree on which way a piece faces. */
export const modelTurnsDeg: readonly number[] = [0, 90, 180, 270];
/**
 * How a model fills its box: one copy scaled evenly ("even", left out of the file), copies along its longest side
 * ("repeat"), or copies stretched to fill the box exactly ("fill", decision 297: a counter as tall as its 1 m box).
 */
export type ModelFit = 'even' | 'repeat' | 'fill';

/** The asset rules for a prop (assets.md): under this many triangles, textures no wider than this. */
export const propTriangleBudget = 2000;
export const maxTexturePx = 1024;
/** All of the lab's models together (decision 286: 8 MB of the 30 MB needed to start a wave). */
export const levelModelsBudgetBytes = 8_000_000;
/** All shared pictures together (5.5f, decision 300: kit trim sheets and photo materials, at most 1024 px, as WebP; 8 MB since decision 303), bytes. */
export const sharedTexturesBudgetBytes = 8_000_000;

export const isKitModel = (name: string): boolean => name.startsWith(kitPrefix) && name.length > kitPrefix.length;
/** A model name a level may use: a game file, a kit being tried, or a model made in code (5.5d, `code:<name>`). */
export const isModelName = (name: string): boolean => gameModelPattern.test(name) || isKitModel(name) || isCodeModel(name);

/** The model's size along the box's own width (x), height (y) and depth (z), once turned inside the box. */
function turnedSize(bounds: THREE.Box3, modelYawDeg: number): THREE.Vector3 {
  const size = bounds.getSize(new THREE.Vector3());
  return modelYawDeg % 180 === 0 ? size : new THREE.Vector3(size.z, size.y, size.x);
}

/** The even scale that makes the model fit inside the box (the tightest of the three directions). */
export function fitScale(box: RoomBox, bounds: THREE.Box3, modelYawDeg = 0): number {
  const size = turnedSize(bounds, modelYawDeg);
  // A flat model (a decal) has no size in one direction; that direction cannot limit the scale.
  const limits = [box.widthM / size.x, box.heightM / size.y, box.depthM / size.z].filter(Number.isFinite);
  return limits.length > 0 ? Math.min(...limits) : 1;
}

/** Where the model is drawn: centred on the box, standing on its base, turned with it, scaled evenly to fit inside it. */
export function modelMatrix(box: RoomBox, bounds: THREE.Box3, modelYawDeg = 0, target = new THREE.Matrix4()): THREE.Matrix4 {
  return placeModel(box, bounds, modelYawDeg, fitScale(box, bounds, modelYawDeg), new THREE.Vector3(), target);
}

/**
 * One copy of the model: scaled by `scale` (one number, or one per box axis for "fill"), its base's middle at the box's base
 * centre moved by `offset` (in the box's own axes), turned with the box.
 */
function placeModel(box: RoomBox, bounds: THREE.Box3, modelYawDeg: number, scale: number | THREE.Vector3, offset: THREE.Vector3, target: THREE.Matrix4): THREE.Matrix4 {
  const centre = bounds.getCenter(new THREE.Vector3());
  const toPivot = new THREE.Matrix4().makeTranslation(-centre.x, -bounds.min.y, -centre.z); // the middle of the model's base
  const boxTurn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ((box.yawDeg ?? 0) * Math.PI) / 180);
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (((box.yawDeg ?? 0) + modelYawDeg) * Math.PI) / 180);
  const position = offset.clone().applyQuaternion(boxTurn).add(new THREE.Vector3(box.xM, box.yM ?? 0, box.zM));
  // A scale per box axis is turned into the model's own axes: a quarter turn swaps its width and depth.
  const quarter = modelYawDeg % 180 !== 0;
  const scaled = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : quarter ? new THREE.Vector3(scale.z, scale.y, scale.x) : scale;
  return target.compose(position, turn, scaled).multiply(toPivot);
}

/**
 * Every copy of the model a box draws. `fit` "even" (the default): one copy, as `modelMatrix`. "repeat" (5.5b Part 2,
 * decision 289): copies side by side along the box's longest side (a counter unit along a bench, shelf boxes stacked in a
 * tall cabinet), as many as needed to fill it, each scaled evenly so the row is exactly as long as the box and no copy is
 * bigger than the box's other two sides. "fill" (decision 297): copies along the longest side as for "repeat", but each
 * stretched to fill the box's other two sides exactly, so what is seen is what is hit; the number of copies is the one that
 * keeps each closest to its own shape. `overM` lets the model rise that far above the box (a sink's taps): the box's top
 * is then where the model's work top is.
 */
export function modelMatrices(box: RoomBox, bounds: THREE.Box3, modelYawDeg = 0, fit: ModelFit = 'even', overM = 0): THREE.Matrix4[] {
  if (fit === 'fill') return fillRow(box, bounds, modelYawDeg, overM);
  const row = repeatRow(box, bounds, modelYawDeg, fit);
  if (!row) return [modelMatrix(box, bounds, modelYawDeg)];
  const { axis, count, scale, lengthM } = row;
  const stepM = lengthM / count;
  return Array.from({ length: count }, (_, k) => {
    const offset = new THREE.Vector3();
    // Along the floor the copies are centred in their share of the length; upward each stands on the one below.
    offset[axis] = axis === 'y' ? k * stepM : -lengthM / 2 + (k + 0.5) * stepM;
    return placeModel(box, bounds, modelYawDeg, scale, offset, new THREE.Matrix4());
  });
}

/** The copies of a "fill" box, each stretched to the box (taller by `overM`). */
function fillRow(box: RoomBox, bounds: THREE.Box3, modelYawDeg: number, overM: number): THREE.Matrix4[] {
  const boxSize = new THREE.Vector3(box.widthM, box.heightM, box.depthM);
  const target = boxSize.clone().setY(box.heightM + overM);
  const size = turnedSize(bounds, modelYawDeg);
  const axes = ['x', 'y', 'z'] as const;
  const axis = axes.reduce((longest, next) => (boxSize[next] > boxSize[longest] ? next : longest));
  const scale = new THREE.Vector3(target.x / size.x, target.y / size.y, target.z / size.z);
  if (![scale.x, scale.y, scale.z].every(Number.isFinite)) return [modelMatrix(box, bounds, modelYawDeg)]; // a flat model cannot be stretched
  const across = axes.filter((other) => other !== axis).map((other) => scale[other]);
  const usual = Math.sqrt(across[0] * across[1]); // the copies' length is scaled about as much as their other two sides
  const count = Math.max(1, Math.round(target[axis] / (size[axis] * usual)));
  scale[axis] = target[axis] / (count * size[axis]);
  const stepM = target[axis] / count;
  return Array.from({ length: count }, (_, k) => {
    const offset = new THREE.Vector3();
    offset[axis] = axis === 'y' ? k * stepM : -target[axis] / 2 + (k + 0.5) * stepM;
    return placeModel(box, bounds, modelYawDeg, scale, offset, new THREE.Matrix4());
  });
}

/** How a "repeat" box lays its copies: along which of its own axes, how many, at what scale; null when it draws one copy. */
function repeatRow(box: RoomBox, bounds: THREE.Box3, modelYawDeg: number, fit: ModelFit): { axis: 'x' | 'y' | 'z'; count: number; scale: number; lengthM: number } | null {
  if (fit !== 'repeat') return null;
  const boxSize = new THREE.Vector3(box.widthM, box.heightM, box.depthM);
  const size = turnedSize(bounds, modelYawDeg);
  const axes = ['x', 'y', 'z'] as const;
  const axis = axes.reduce((longest, next) => (boxSize[next] > boxSize[longest] ? next : longest));
  const across = axes.filter((other) => other !== axis).map((other) => boxSize[other] / size[other]).filter(Number.isFinite);
  const fitAcross = across.length > 0 ? Math.min(...across) : 1;
  const unitM = size[axis] * fitAcross;
  if (!(unitM > 0)) return null; // the model has no length that way: one copy
  const count = Math.max(1, Math.ceil(boxSize[axis] / unitM - 1e-9)); // rounded up, so the copies shrink to fit rather than poke out
  return { axis, count, scale: boxSize[axis] / (count * size[axis]), lengthM: boxSize[axis] };
}

/**
 * Where a piece of decoration is drawn (5.5c Part 2): the middle of its model's base at (xM, yM, zM), turned `yawDeg` left,
 * `scale` metres per model unit. Not fitted to anything: it keeps the size its file and its pack's unit give it.
 * `tiltDeg` (decision 296) first rolls the model round its own front-to-back axis (90: a stool on its side); its lowest
 * point still rests at yM.
 */
export function dressingMatrix(item: { xM: number; yM: number; zM: number; yawDeg: number; scale: number; tiltDeg?: number }, bounds: THREE.Box3, target = new THREE.Matrix4()): THREE.Matrix4 {
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (item.yawDeg * Math.PI) / 180);
  return target.compose(new THREE.Vector3(item.xM, item.yM, item.zM), turn, new THREE.Vector3(item.scale, item.scale, item.scale)).multiply(tiltPivot(bounds, item.tiltDeg ?? 0));
}

/** Rolls the model `tiltDeg` round its middle, then lifts it so the middle of its (rolled) base is at the origin. */
function tiltPivot(bounds: THREE.Box3, tiltDeg: number): THREE.Matrix4 {
  const centre = bounds.getCenter(new THREE.Vector3());
  const roll = new THREE.Matrix4().makeRotationZ((tiltDeg * Math.PI) / 180).multiply(new THREE.Matrix4().makeTranslation(-centre.x, -centre.y, -centre.z));
  const rolled = bounds.clone().applyMatrix4(roll);
  return new THREE.Matrix4().makeTranslation(0, -rolled.min.y, 0).multiply(roll);
}

/** The model's bounds once rolled `tiltDeg` as decoration is (its size when tilted; the same bounds when not). */
export function tiltedBounds(bounds: THREE.Box3, tiltDeg = 0): THREE.Box3 {
  return tiltDeg === 0 ? bounds : bounds.clone().applyMatrix4(tiltPivot(bounds, tiltDeg));
}

/** A model's real size in metres at `scale` metres per unit, turned `yawDeg` (by quarter turns; others are rounded to the nearest). */
export function modelSizeM(bounds: THREE.Box3, scale: number, yawDeg = 0): { widthM: number; heightM: number; depthM: number } {
  const quarter = ((Math.round(yawDeg / 90) % 2) + 2) % 2 === 1;
  const size = bounds.getSize(new THREE.Vector3()).multiplyScalar(scale);
  return { widthM: quarter ? size.z : size.x, heightM: size.y, depthM: quarter ? size.x : size.z };
}

/**
 * "Fit box to model": the box's size once shrunk to the fitted model (its centre and base stay where they are), no side
 * under `minSizeM`. A "repeat" box keeps its length and shrinks its other two sides to the row of copies.
 */
export function boxSizeFittedToModel(box: RoomBox, bounds: THREE.Box3, modelYawDeg: number, minSizeM: number, fit: ModelFit = 'even'): { widthM: number; depthM: number; heightM: number } {
  if (fit === 'fill') return { widthM: box.widthM, depthM: box.depthM, heightM: box.heightM }; // it already fills the box
  const row = repeatRow(box, bounds, modelYawDeg, fit);
  const size = turnedSize(bounds, modelYawDeg).multiplyScalar(row ? row.scale : fitScale(box, bounds, modelYawDeg));
  if (row) size[row.axis] = row.lengthM;
  return { widthM: Math.max(minSizeM, size.x), depthM: Math.max(minSizeM, size.z), heightM: Math.max(minSizeM, size.y) };
}
