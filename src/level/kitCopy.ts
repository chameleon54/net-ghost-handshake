import type { LevelData } from './levelData';
import { isKitModel, kitPrefix } from './modelFit';

// Bringing kit models into the game (5.5b Part 2, decision 289). While trying, a box's model is a file in the owner's kits
// folder outside the repo (`kit:<pack>/<path>`). The editor's "Copy kit models into the game" sends the level to the dev
// server, which copies every such file from a credited pack into src/assets/models/ and renames the boxes' models to the
// game names. This file is the plan (which files, which names), with no file access, so it can be tested.

/**
 * The packs (folder names in the kits folder) whose models may be copied into the game: each has an entry in CREDITS.md
 * and a licence that allows redistributing the files (assets.md). A pack is added here only with its credit.
 */
export const creditedPacks: readonly string[] = [
  'Lab Assets',
  'kenney_furniture-kit',
  'kenny modular spacestation',
  'LowPolyAssetPack_Free',
  'Modular SciFi MegaKit[Standard]',
  // 5.5g (decision 303)
  'Gadgets&Electronics',
  'scifi essentials',
  'Ultimate Modular Sci-Fi - Feb 2021',
  'Cooking Assets',
];

/**
 * Metres per model unit, by pack (5.5c Part 2), so a model placed as decoration has its real size at once. Lab Assets is
 * modelled in centimetres (a cabinet is 62 units wide). The two Kenney kits are small toy scale: the Furniture Kit's
 * doorway is 1.01 units and its desk 0.38 (real: about 2.1 m and 0.75 m), so 2; the Space Station Kit is not even (its
 * door says 3, its chairs 2), so 2, with single pieces scaled by hand. The low-poly pack is in centimetres too (its
 * wheelie bin is 128 units tall, its laptop 35 wide). A pack not listed is taken to be in metres, as glTF
 * intends (the Sci-Fi Essentials Kit and the Kenney Modular Space Kit are).
 */
export const packUnitM: Readonly<Record<string, number>> = {
  'Lab Assets': 0.01,
  'kenney_furniture-kit': 2,
  'kenny modular spacestation': 2,
  LowPolyAssetPack_Free: 0.01,
  // 5.5g (decision 303), measured: a security camera is 39 units long (39 cm), a computer cabinet 208 units tall, an oven 13.8 units wide
  'Gadgets&Electronics': 0.01,
  'Ultimate Modular Sci-Fi - Feb 2021': 0.01,
  'Cooking Assets': 0.04,
};

/** The unit of a kit model's pack (`kit:<pack>/...`); 1 (metres) for anything else. */
export function modelUnitM(model: string): number {
  if (!isKitModel(model)) return 1;
  return packUnitM[model.slice(kitPrefix.length).split('/')[0]] ?? 1;
}

/**
 * The game's name for a kit file: `prop-` and the file's name in lowercase with hyphens, the pack's repeated first word
 * dropped (Lab Assets names `counter_counter_sink`, `cabinet_cabinet`): `prop-counter-sink`, `prop-cabinet`; a leading
 * "prop" too (the MegaKit's `Prop_Light_Small`: `prop-light-small`).
 */
export function gameModelName(kitPath: string): string {
  const file = kitPath.split('/').pop() ?? kitPath;
  const words = file
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '');
  if (words.length > 1 && words[0] === words[1]) words.shift();
  if (words.length > 1 && words[0] === 'prop') words.shift(); // the MegaKit's Prop_Light_Small: prop-light-small, not prop-prop-light-small
  return `prop-${words.join('-')}`;
}

/**
 * An FBX file (the low-poly pack has nothing else) is converted to .glb by the editor before it is copied (5.5c, decision
 * 295): three.js loads it and its glTF exporter writes it, so the game only ever ships .glb. A .gltf file (5.5f, decision
 * 300) is converted too, with its pictures taken out and shared (see `sharedMapsOf`).
 */
export const needsConversion = (path: string): boolean => /\.(fbx|gltf)$/i.test(path);

/**
 * The game's name for a shared picture (5.5f): `tex-` and the file's name in lowercase with hyphens, the kit's `T_` dropped
 * (`T_Trim_01_ORM.png`: `tex-trim-01-orm`). Stored as `src/assets/textures/<name>.webp`.
 */
export function textureGameName(file: string): string {
  const words = (file.split('/').pop() ?? file)
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '');
  if (words[0] === 't' && words.length > 1) words.shift();
  return `tex-${words.join('-')}`;
}

/** The material slots a shared picture can fill, as three.js names them. */
export type SharedSlot = 'map' | 'normalMap' | 'roughnessMap' | 'metalnessMap' | 'aoMap' | 'emissiveMap';

/**
 * Which picture file each material of a .gltf uses, by material name and slot (5.5f, decision 300). A kit like the
 * MegaKit paints every piece from the same few 2048 px trim sheets; were each converted .glb to carry its own copy, ten
 * pieces would cost 50 MB. So the editor converts a .gltf without its pictures, writes these names into each material
 * (`userData.sharedMaps`, kept in the .glb as glTF "extras"), and copies each picture once, shrunk, into
 * src/assets/textures/; the game puts them back when it loads the model (src/level/models.ts).
 */
export function sharedMapsOf(gltf: unknown): Record<string, Partial<Record<SharedSlot, string>>> {
  interface Ref {
    index: number;
  }
  const json = gltf as {
    images?: { uri?: string }[];
    textures?: { source?: number }[];
    materials?: { name?: string; pbrMetallicRoughness?: { baseColorTexture?: Ref; metallicRoughnessTexture?: Ref }; normalTexture?: Ref; occlusionTexture?: Ref; emissiveTexture?: Ref }[];
  };
  const uriOf = (ref: Ref | undefined): string | undefined => {
    const source = ref === undefined ? undefined : json.textures?.[ref.index]?.source;
    return source === undefined ? undefined : json.images?.[source]?.uri;
  };
  const result: Record<string, Partial<Record<SharedSlot, string>>> = {};
  for (const material of json.materials ?? []) {
    const slots: Partial<Record<SharedSlot, string>> = {};
    const set = (slot: SharedSlot, ref: Ref | undefined) => {
      const uri = uriOf(ref);
      if (uri) slots[slot] = uri;
    };
    set('map', material.pbrMetallicRoughness?.baseColorTexture);
    set('roughnessMap', material.pbrMetallicRoughness?.metallicRoughnessTexture); // glTF keeps roughness in green and metalness in blue of one picture
    set('metalnessMap', material.pbrMetallicRoughness?.metallicRoughnessTexture);
    set('normalMap', material.normalTexture);
    set('aoMap', material.occlusionTexture);
    set('emissiveMap', material.emissiveTexture);
    if (Object.keys(slots).length > 0) result[material.name ?? ''] = slots;
  }
  return result;
}

/** How a PBR kit names its colour picture (Gadgets & Electronics: `Radio_Base_Color.png`; Unity exports: `_AlbedoTransparency`). */
const colourSuffix = /_(Base_?Color|AlbedoTransparency|Albedo)\.(png|jpe?g)$/i;

/** The other pictures such a kit keeps beside the colour one, by slot, most likely name first. */
const siblingSuffixes: readonly [SharedSlot, readonly string[]][] = [
  ['normalMap', ['_Normal_DirectX', '_Normal_OpenGL', '_Normal']],
  ['roughnessMap', ['_Roughness']],
  ['metalnessMap', ['_Metallic', '_Metalness']],
  ['emissiveMap', ['_Emissive']],
];

/**
 * The picture files an FBX material may use beside its colour picture (5.5g, decision 303), by slot, to try in order. An FBX
 * names only its colour and normal pictures; a PBR kit keeps roughness, metalness and glow beside them under the same
 * name with another ending. Empty for a colour picture not named that way (the low-poly pack's palette stays inside its
 * model, as before).
 */
export function fbxPictureCandidates(colourFile: string): Partial<Record<SharedSlot, string[]>> {
  const match = colourSuffix.exec(colourFile);
  if (!match) return {};
  const stem = colourFile.slice(0, match.index);
  const extension = colourFile.slice(colourFile.lastIndexOf('.'));
  const candidates: Partial<Record<SharedSlot, string[]>> = { map: [colourFile] };
  for (const [slot, suffixes] of siblingSuffixes) candidates[slot] = suffixes.map((suffix) => stem + suffix + extension);
  return candidates;
}

/** A normal map drawn for DirectX, whose green channel points the other way from three.js's (it is flipped when copied). */
export const isDirectXNormal = (file: string): boolean => /directx/i.test(file);

/** What one press of the button does: the files to copy (from the kits folder, to a game name) and the level with the new names. */
export interface KitCopyPlan {
  level: LevelData;
  copies: { from: string; to: string }[];
  /** Kit models left as they are, with why (a pack that is not credited, or a file that is not a single .glb). */
  refused: { model: string; why: string }[];
}

/**
 * CREDITS.md with a row for every copied file that has none yet: `| prop-x.glb | <the file's path in the pack> |`, added at
 * the end of the table under the pack's heading (`### <pack>, by ...`). A pack without a heading is left out (the copy
 * refuses it anyway); the tests then fail until its credit is written by hand.
 */
export function creditsWithCopies(credits: string, copies: readonly { from: string; to: string }[], extension = '.glb'): string {
  const lines = credits.replace(/\r\n/g, '\n').split('\n');
  for (const { from, to } of copies) {
    const file = `${to}${extension}`;
    if (lines.some((line) => line.startsWith(`| ${file} |`))) continue;
    const [pack, ...rest] = from.split('/');
    const heading = lines.findIndex((line) => line.startsWith(`### ${pack}`));
    if (heading < 0) continue;
    let end = heading + 1;
    while (end < lines.length && !lines[end].startsWith('|')) end++; // the table's first line
    while (end < lines.length && lines[end].startsWith('|')) end++; // past its last row
    lines.splice(end, 0, `| ${file} | ${rest.join('/')} |`);
  }
  return lines.join('\n');
}

export function planKitCopy(level: LevelData): KitCopyPlan {
  const copies = new Map<string, string>();
  const refused = new Map<string, string>();
  // Boxes' models and decoration's (5.5c Part 2) alike.
  for (const item of [...level.boxes, ...level.dressing]) {
    if (!item.model || !isKitModel(item.model)) continue;
    const path = item.model.slice(kitPrefix.length);
    const pack = path.split('/')[0];
    if (!creditedPacks.includes(pack)) refused.set(item.model, `the pack "${pack}" has no entry in CREDITS.md`);
    // shortcut: an .obj is not copied (it needs its .mtl and pictures too); add it when a credited pack needs it.
    else if (!/\.glb$/i.test(path) && !needsConversion(path)) refused.set(item.model, 'only .glb files (or .fbx and .gltf, converted) can be copied');
    else copies.set(path, gameModelName(path));
  }
  const rename = <T extends { model?: string }>(item: T): T => {
    const path = item.model && isKitModel(item.model) ? item.model.slice(kitPrefix.length) : '';
    const name = copies.get(path);
    return name ? { ...item, model: name } : item;
  };
  const renamed: LevelData = { ...level, boxes: level.boxes.map(rename), dressing: level.dressing.map(rename) };
  return {
    level: renamed,
    copies: [...copies].map(([from, to]) => ({ from, to })),
    refused: [...refused].map(([model, why]) => ({ model, why })),
  };
}
