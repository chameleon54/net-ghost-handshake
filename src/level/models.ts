import * as THREE from 'three';
import { gasSign, gasTanks } from '../config/gas';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { codePrefix } from '../data/codeModels';
import { buildCodeModel } from '../life/codeModels';
import { livenCamera } from '../life/cameras';
import { livenScreen } from '../life/screens';
import type { SharedSlot } from './kitCopy';
import type { LevelBox, LevelDressing } from './levelData';
import { dressingMatrix, isKitModel, kitFilesUrl, kitPrefix, modelMatrices } from './modelFit';

// Loads the models boxes are drawn with and draws them (5.5b, decision 287). The fitting maths is in modelFit.ts. A model
// that cannot load never stops the game: its boxes are drawn grey as before, and the console names it.

/**
 * How a moving part turns (5.5d): round `axis` through `centre`, in model units. With `sweepDeg` (5.5g) it swings that far
 * each way and back once per turn instead of going round.
 */
export interface Spin {
  centre: THREE.Vector3;
  axis: THREE.Vector3;
  turnsPerSec: number;
  sweepDeg?: number;
}

/** A model as loaded: its meshes flattened into its own space (so each part can be instanced), its bounds and its size. */
export interface LoadedModel {
  /**
   * `spin` (models made in code, 5.5d): the part turns round `axis` through `centre`, in model units (fan blades, a
   * beacon's beam). `cable` (5.8): the part is a cable the model hangs on, from `top` down to `end`.
   */
  parts: { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[]; spin?: Spin; cable?: { top: THREE.Vector3; end: THREE.Vector3 } }[];
  /** Its box, without the cables it hangs on. */
  bounds: THREE.Box3;
  triangles: number;
  /** A work lamp made in code (5.6): where its real light shines from, in model units. */
  lightAt?: THREE.Vector3;
}

/** The game's own model files, by path (empty until 5.5b Part 2 copies the chosen kit's pieces in). */
const gameModelUrls = import.meta.glob<string>('../assets/models/*.glb', { query: '?url', import: 'default', eager: true });

/** The shared pictures (5.5f, decision 300): trim sheets many models paint from, stored once each. */
const sharedTextureUrls = import.meta.glob<string>('../assets/textures/*.webp', { query: '?url', import: 'default', eager: true });
const sharedTextures = new Map<string, THREE.Texture>();
/** Pictures of colour (the rest hold numbers: normals, roughness, metalness), which are stored in sRGB. */
const colourSlots: readonly string[] = ['map', 'emissiveMap'];

/** A shared picture's address, or undefined if there is no such file. */
export const sharedTextureUrl = (name: string): string | undefined => sharedTextureUrls[`../assets/textures/${name}.webp`];

/**
 * A shared picture, loaded once per kind of use; null if there is no such file. Marked so freeing a model keeps it. Also
 * used by the materials made from picture files (src/level/materials.ts).
 */
export function sharedTexture(name: string, slot: string): THREE.Texture | null {
  const url = sharedTextureUrl(name);
  if (!url) return null;
  const colour = colourSlots.includes(slot);
  const key = `${name}|${colour}`;
  let texture = sharedTextures.get(key);
  if (!texture) {
    texture = new THREE.TextureLoader().load(url);
    texture.flipY = false; // glTF's picture coordinates start at the top
    texture.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    texture.userData.shared = true;
    sharedTextures.set(key, texture);
  }
  return texture;
}

/**
 * Puts the shared pictures back on a game model's materials (5.5f): each material names them in `userData.sharedMaps`
 * (src/level/kitCopy.ts, `sharedMapsOf`). Browser only: tests read the files without drawing them.
 */
export function attachSharedTextures(root: THREE.Object3D): void {
  if (typeof document === 'undefined') return;
  root.traverse((object) => {
    for (const material of [(object as THREE.Mesh).material ?? []].flat()) {
      const maps = material.userData.sharedMaps as Record<string, string> | undefined;
      if (!maps) continue;
      for (const [slot, name] of Object.entries(maps)) {
        const texture = sharedTexture(name, slot);
        if (texture) (material as unknown as Record<string, THREE.Texture>)[slot] = texture;
      }
      material.needsUpdate = true;
    }
  });
}

/**
 * A copy of a model with its pictures taken out and named instead (5.5f), for converting a .gltf: `maps` says which
 * picture file each material uses (`sharedMapsOf`), `nameOf` gives a file's shared name. The model itself is not changed.
 */
export function withoutSharedTextures(model: LoadedModel, maps: Record<string, Partial<Record<SharedSlot, string>>>, nameOf: (file: string) => string): LoadedModel {
  const copies = new Map<THREE.Material, THREE.Material>();
  const strip = (material: THREE.Material): THREE.Material => {
    const slots = maps[material.name];
    if (!slots) return material;
    let copy = copies.get(material);
    if (!copy) {
      copy = material.clone();
      const named: Record<string, string> = {};
      for (const [slot, file] of Object.entries(slots)) {
        named[slot] = nameOf(file);
        (copy as unknown as Record<string, THREE.Texture | null>)[slot] = null;
      }
      copy.userData = { ...copy.userData, sharedMaps: named };
      copies.set(material, copy);
    }
    return copy;
  };
  return { ...model, parts: model.parts.map((part) => ({ ...part, material: Array.isArray(part.material) ? part.material.map(strip) : strip(part.material) })) };
}

/** Where a model's file is fetched from; null if there is no such file (a kit model outside the dev server, or a typo). */
export function modelUrl(name: string): string | null {
  if (isKitModel(name)) return import.meta.env.DEV ? kitFilesUrl + name.slice(kitPrefix.length).split('/').map(encodeURIComponent).join('/') : null;
  return gameModelUrls[`../assets/models/${name}.glb`] ?? null;
}

/** Whether the game draws this box as its model (a stair's hidden ramp and glass never are). */
export const drawsModel = (box: LevelBox): boolean => box.model !== undefined && box.drawn !== false && !box.glass;

const loaded = new Map<string, Promise<LoadedModel>>();

/** Loads a model once; later calls get the same one. */
export function loadModel(name: string): Promise<LoadedModel> {
  let model = loaded.get(name);
  if (!model) {
    model = loadModelOnce(name);
    loaded.set(name, model);
  }
  return model;
}

/** True if the model was already asked for through `loadModel` (it is kept, so it must not be freed). */
export const isModelKept = (name: string): boolean => loaded.has(name);

/** Frees a model loaded with `loadModelOnce`: its geometry, materials and their textures. */
export function disposeModel(model: LoadedModel): void {
  for (const part of model.parts) {
    part.geometry.dispose();
    for (const material of [part.material].flat()) {
      if (material.userData.screen) continue; // a screen's picture is shared with the game's screens (5.5d)
      for (const value of Object.values(material)) if (value instanceof THREE.Texture && !value.userData.shared) value.dispose(); // shared pictures stay (5.5f)
      material.dispose();
    }
  }
}

/** The furniture kit's seats are salmon, the loudest colour in the room: they get a quiet slate (5.7). Its models call them "carpet". */
const seatColour = '#46525e';
function quietSeats(root: THREE.Object3D): void {
  root.traverse((object) => {
    for (const material of [(object as THREE.Mesh).material ?? []].flat()) if (material.name === 'carpet') (material as THREE.MeshStandardMaterial).color.set(seatColour);
  });
}

/** Loads a model without keeping it (the editor's asset browser draws a picture of it, then frees it with `disposeModel`). */
export async function loadModelOnce(name: string): Promise<LoadedModel> {
  if (name.startsWith(codePrefix)) return buildCodeModel(name); // made in code (5.5d): no file
  const url = modelUrl(name);
  if (!url) throw new Error(`There is no model file for "${name}"`);
  const root = /\.obj$/i.test(url) ? await loadObj(url) : /\.fbx$/i.test(url) ? await loadFbx(url) : (await new GLTFLoader().loadAsync(url)).scene;
  if (!isKitModel(name)) attachSharedTextures(root); // a copied .gltf's pictures (5.5f)
  quietSeats(root);
  return flatOnFloor(name, livenLamp(livenCamera(name, livenScreen(name, flattenModel(root))))); // a screen's display gets its moving picture (5.5d); a camera sweeps (5.5g)
}

/**
 * The MegaKit's lamps glow through a black material that gives off light, which a colour per copy cannot darken: their
 * glowing part gets a plain, unlit white of the same brightness instead (5.8).
 */
function livenLamp(model: LoadedModel): LoadedModel {
  for (const part of model.parts) {
    if (Array.isArray(part.material) || part.material.name !== 'M_Light') continue;
    part.material = new THREE.MeshBasicMaterial({ name: 'M_Light', color: 0xffffff });
    part.material.userData.lamp = true;
  }
  return model;
}

/** The kit's floor decals (MegaKit's floor numbers): stickers lying on the floor. */
const floorDecalPattern = /^prop-decal-/;

/**
 * A floor decal is drawn pulled toward the camera, as the markings are (5.5g follow-up 2): a tile patch is pulled too, so
 * it does not flicker on the floor, and seen at a low angle from afar that pull hid a decal lying just above it.
 */
function flatOnFloor(name: string, model: LoadedModel): LoadedModel {
  if (!floorDecalPattern.test(name)) return model;
  for (const part of model.parts) for (const material of [part.material].flat()) Object.assign(material, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return model;
}

/**
 * An FBX file (the low-poly pack has nothing else, decision 295; only while trying kits: the copy converts it to .glb).
 * Its loader is fetched only when needed. Its colours come from a tiny palette picture, so the picture is read pixel by
 * pixel (no blending between neighbouring colours, which blurs them).
 */
async function loadFbx(url: string): Promise<THREE.Object3D> {
  const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
  // The loader hands the model back before its palette picture arrives; the manager says when everything has.
  const manager = new THREE.LoadingManager();
  const allLoaded = new Promise<void>((done) => (manager.onLoad = done));
  const root = await new FBXLoader(manager).loadAsync(url);
  await allLoaded;
  root.traverse((object) => {
    for (const material of [(object as THREE.Mesh).material ?? []].flat()) {
      for (const value of Object.values(material)) {
        if (!(value instanceof THREE.Texture)) continue;
        value.magFilter = THREE.NearestFilter;
        value.minFilter = THREE.NearestFilter;
        value.generateMipmaps = false;
      }
    }
  });
  return root;
}

/** A loaded model written as a .glb (5.5c, decision 295): how the editor converts an FBX file before copying it into the game. */
export async function modelToGlb(model: LoadedModel): Promise<ArrayBuffer> {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const root = new THREE.Group();
  for (const part of model.parts) root.add(new THREE.Mesh(part.geometry, part.material));
  return (await new GLTFExporter().parseAsync(root, { binary: true })) as ArrayBuffer;
}


/** An OBJ file (only some kits come without glTF), with the materials of the .mtl beside it if there is one. Its loaders are fetched only when needed. */
async function loadObj(url: string): Promise<THREE.Object3D> {
  const [{ OBJLoader }, { MTLLoader }] = await Promise.all([import('three/addons/loaders/OBJLoader.js'), import('three/addons/loaders/MTLLoader.js')]);
  const loader = new OBJLoader();
  try {
    const materials = await new MTLLoader().loadAsync(url.replace(/\.obj$/i, '.mtl'));
    materials.preload();
    loader.setMaterials(materials);
  } catch {
    // No .mtl: the OBJ loader's plain material.
  }
  return loader.loadAsync(url);
}

/** Every mesh's geometry moved into the model's own space, so the model can be drawn as instances of plain parts. */
export function flattenModel(root: THREE.Object3D): LoadedModel {
  root.updateMatrixWorld(true);
  const model: LoadedModel = { parts: [], bounds: new THREE.Box3(), triangles: 0 };
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry.clone();
    // Props never animate, and an instanced mesh has no morph weights: drawing one with morph targets throws and stops
    // the game (a Lab Assets extinguisher has one). So the model is kept in its rest shape.
    geometry.morphAttributes = {};
    geometry.morphTargetsRelative = false; // goes with the morph targets just dropped (pieces are merged by material)
    geometry.applyMatrix4(mesh.matrixWorld);
    geometry.computeBoundingBox();
    model.bounds.union(geometry.boundingBox!);
    model.parts.push({ geometry, material: mesh.material });
    model.triangles += (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
  });
  if (model.parts.length === 0) throw new Error('The file has no meshes');
  model.parts = mergedByMaterial(model.parts);
  return model;
}

/**
 * Pieces of a model that share one material, merged into one (5.5g): each part is drawn once per kind of model, so a model
 * cut into 147 pieces of 5 materials (a kit's capsule) would cost 147 draws where 5 do. Pieces whose attributes differ,
 * and pieces with several materials, stay apart.
 */
function mergedByMaterial(parts: LoadedModel['parts']): LoadedModel['parts'] {
  const groups = new Map<string, LoadedModel['parts']>();
  const kept: LoadedModel['parts'] = [];
  const ids = new Map<THREE.Material, number>();
  for (const part of parts) {
    if (Array.isArray(part.material) || part.spin) {
      kept.push(part);
      continue;
    }
    if (!ids.has(part.material)) ids.set(part.material, ids.size);
    const g = part.geometry;
    const key = `${ids.get(part.material)}|${g.index ? 'indexed' : 'flat'}|${Object.keys(g.attributes).sort().join(',')}`;
    groups.set(key, [...(groups.get(key) ?? []), part]);
  }
  for (const group of groups.values()) {
    const merged = group.length > 1 ? mergeGeometries(group.map((part) => part.geometry), false) : null;
    if (merged) kept.push({ geometry: merged, material: group[0].material });
    else kept.push(...group);
  }
  return kept;
}

/**
 * Loads every model the level's boxes and decoration are drawn with, before the first frame. One that fails is left out
 * (its boxes stay grey, its decoration is not drawn).
 */
export async function loadLevelModels(boxes: readonly LevelBox[], dressing: readonly LevelDressing[] = []): Promise<Map<string, LoadedModel>> {
  const names = new Set([...boxes.filter(drawsModel).map((box) => box.model!), ...dressing.map((item) => item.model)]);
  const models = new Map<string, LoadedModel>();
  await Promise.all(
    [...names].map(async (name) => {
      try {
        models.set(name, await loadModel(name));
      } catch (error) {
        console.warn(`Model "${name}" could not load; its boxes are drawn grey.`, error);
      }
    }),
  );
  return models;
}

/** The boxes drawn as a model: those that want one whose model has loaded. The grey-box builder leaves these out. */
export function modelledBoxes(boxes: readonly LevelBox[], models: ReadonlyMap<string, LoadedModel>): LevelBox[] {
  return boxes.filter((box) => drawsModel(box) && models.has(box.model!));
}

const lit = new THREE.Color(1, 1, 1);

/** Whether a material is one that can go dark copy by copy: a screen's picture, a light that blinks, or another lamp's glow. */
const goesDark = ({ userData }: THREE.Material): boolean => Boolean(userData.screen || userData.blink || userData.lamp);

/** Instanced meshes, one per part of each model, each part drawn at every matrix its model has; by model name. */
function instanced(placed: Map<string, THREE.Matrix4[]>, models: ReadonlyMap<string, LoadedModel>): Map<string, THREE.InstancedMesh[]> {
  const meshes = new Map<string, THREE.InstancedMesh[]>();
  for (const [name, matrices] of placed) {
    meshes.set(
      name,
      models.get(name)!.parts.map((part) => {
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, matrices.length);
        mesh.userData.model = name; // which model it draws, so the lighting knows what may cast a shadow (5.6)
        matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
        // A screen's display (5.5d), a light and gas that can burn (5.8) have a colour per copy: white is as made, black is one gone dark.
        if (gasTanks[name] || name === gasSign || (!Array.isArray(part.material) && goesDark(part.material))) matrices.forEach((_, i) => mesh.setColorAt(i, lit));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere(); // over all the instances, so the whole set is culled correctly
        return mesh;
      }),
    );
  }
  return meshes;
}

/** The decoration as drawn: its meshes, and for each piece of the level's list where its copy is (null: its model did not load). */
export interface DressingDrawing {
  meshes: THREE.InstancedMesh[];
  /** Per piece: the meshes of its model's parts and its copy's number in each, so a moved piece can be drawn where it is (5.5e). */
  slots: ({ meshes: THREE.InstancedMesh[]; index: number } | null)[];
}

/** The decoration drawn (5.5c Part 2): as instances, like the boxes' models, so twenty flasks cost what one costs. One whose model did not load is left out. */
export function drawDressing(dressing: readonly LevelDressing[], models: ReadonlyMap<string, LoadedModel>): DressingDrawing {
  const placed = new Map<string, THREE.Matrix4[]>();
  const copies = dressing.map((item) => {
    const model = models.get(item.model);
    if (!model) return null;
    const matrices = placed.get(item.model) ?? [];
    placed.set(item.model, matrices);
    return { model: item.model, index: matrices.push(dressingMatrix(item, model.bounds)) - 1 };
  });
  const byModel = instanced(placed, models);
  return { meshes: [...byModel.values()].flat(), slots: copies.map((copy) => copy && { meshes: byModel.get(copy.model)!, index: copy.index }) };
}

/** A geometry with only its positions and no index, so the pieces of the bullet shape all merge (mergeGeometries needs them alike). */
export function positionsOnly(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const plain = new THREE.BufferGeometry();
  plain.setAttribute('position', flat.getAttribute('position').clone());
  return plain;
}

/**
 * An open box's shape for bullets and sight (5.5c Part 2): its model's own triangles, placed as the box draws them (every
 * copy of a "repeat" box), so rays pass through the gaps between shelves.
 */
export function openShape(box: LevelBox, model: LoadedModel): THREE.BufferGeometry {
  const pieces: THREE.BufferGeometry[] = [];
  for (const matrix of modelMatrices(box, model.bounds, box.modelYawDeg ?? 0, box.modelFit, box.modelOverM)) {
    for (const part of model.parts) pieces.push(positionsOnly(part.geometry).applyMatrix4(matrix));
  }
  const merged = mergeGeometries(pieces, false);
  if (!merged) throw new Error(`Could not merge the model of open box "${box.id}"`);
  return merged;
}

/** The open boxes' shapes for `buildGreybox`: each open box drawn as a loaded model. One whose model did not load stays solid. */
export function openShapes(boxes: readonly LevelBox[], models: ReadonlyMap<string, LoadedModel>): Map<LevelBox, THREE.BufferGeometry> {
  return new Map(modelledBoxes(boxes, models).filter((box) => box.open).map((box) => [box, openShape(box, models.get(box.model!)!)]));
}

/** The modelled boxes drawn: one instanced mesh per part of each model, so ten benches of one model cost what one costs (a "repeat" box adds copies, not draw calls). */
export function drawBoxModels(boxes: readonly LevelBox[], models: ReadonlyMap<string, LoadedModel>): THREE.InstancedMesh[] {
  const placed = new Map<string, THREE.Matrix4[]>();
  for (const box of modelledBoxes(boxes, models)) {
    const model = models.get(box.model!)!;
    placed.set(box.model!, [...(placed.get(box.model!) ?? []), ...modelMatrices(box, model.bounds, box.modelYawDeg ?? 0, box.modelFit, box.modelOverM)]);
  }
  return [...instanced(placed, models).values()].flat();
}
