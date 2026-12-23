import { describe, expect, it } from 'vitest';
import { checkLevel } from '../src/level/levelData';
import { modelCount, noModelGroup, noModelGroupName } from '../src/level/levelEdit';
import { creditsWithCopies, fbxPictureCandidates, gameModelName, isDirectXNormal, needsConversion, planKitCopy, sharedMapsOf, textureGameName } from '../src/level/kitCopy';

// Copying kit models into the game (5.5b Part 2, decision 289), and the editor's count of what still has no model.

const level = () =>
  checkLevel({
    formatVersion: 5,
    name: 'kits',
    floor: { widthM: 10, depthM: 10, surfaces: [], hazards: [] },
    start: { id: 'start', xM: 0, zM: 0, yawDeg: 0 },
    dummies: [],
    spawns: [],
    boxes: [
      { id: 'bench-a', label: 'bench', kind: 'prop', xM: 1, zM: 1, widthM: 1, depthM: 1, heightM: 1, model: 'kit:Lab Assets/GLB/All/counter_counter_sink.glb' },
      { id: 'bench-b', label: 'bench', kind: 'prop', xM: 3, zM: 1, widthM: 1, depthM: 1, heightM: 1, model: 'kit:Lab Assets/GLB/Furniture/Counters/counter_counter_sink.glb' },
      { id: 'cabinet', label: 'cabinet', kind: 'prop', xM: 5, zM: 1, widthM: 1, depthM: 1, heightM: 2, model: 'kit:Lab Assets/GLB/All/cabinet_cabinet.glb', modelYawDeg: 90 },
      { id: 'rack', label: 'server rack', kind: 'prop', xM: 7, zM: 1, widthM: 1, depthM: 1, heightM: 2, model: 'kit:Uncredited Pack/Models/GLB format/computer.glb' },
      { id: 'mega', label: 'console', kind: 'prop', xM: 1, zM: 3, widthM: 1, depthM: 1, heightM: 1, model: 'kit:Lab Assets/somewhere/console.obj' },
      { id: 'done', label: 'desk', kind: 'prop', xM: 3, zM: 3, widthM: 1, depthM: 1, heightM: 1, model: 'prop-desk' },
      { id: 'crate', label: 'crate', kind: 'prop', xM: 5, zM: 3, widthM: 1, depthM: 1, heightM: 1 },
      { id: 'pane', label: 'window', kind: 'prop', xM: 7, zM: 3, widthM: 1, depthM: 0.1, heightM: 2, glass: true },
      { id: 'wall', label: 'wall', kind: 'wall', xM: 0, zM: 5, widthM: 10, depthM: 0.2, heightM: 3 },
    ],
    coverAdd: [],
    coverRemove: [],
    acousticZones: [],
    speakers: [],
    arrivals: [],
  });

describe('game names for kit files', () => {
  it('prop- and the file name in lowercase with hyphens, the repeated first word dropped', () => {
    expect(gameModelName('Lab Assets/GLB/All/counter_counter_sink.glb')).toBe('prop-counter-sink');
    expect(gameModelName('Lab Assets/GLB/All/cabinet_cabinet.glb')).toBe('prop-cabinet');
    expect(gameModelName('Lab Assets/GLB/All/cabinet_cabinet_two_shelves.glb')).toBe('prop-cabinet-two-shelves');
    expect(gameModelName('Lab Assets/GLB/All/ppe_fire_extinguisher_clamp.glb')).toBe('prop-ppe-fire-extinguisher-clamp');
    expect(gameModelName('Pack/Big Crate (2).GLB')).toBe('prop-big-crate-2');
    expect(gameModelName('Modular SciFi MegaKit[Standard]/glTF/Props/Prop_Light_Small.gltf')).toBe('prop-light-small');
    expect(gameModelName('Pack/prop.glb')).toBe('prop-prop'); // a name that is only "prop" keeps it
  });
});

describe('planning a copy', () => {
  it('copies .glb files from credited packs and renames the boxes; the same file stored twice gets one name', () => {
    const plan = planKitCopy(level());
    expect(plan.copies.map((copy) => copy.to).sort()).toEqual(['prop-cabinet', 'prop-counter-sink', 'prop-counter-sink']);
    const model = (id: string) => plan.level.boxes.find((box) => box.id === id)?.model;
    expect(model('bench-a')).toBe('prop-counter-sink');
    expect(model('bench-b')).toBe('prop-counter-sink');
    expect(model('cabinet')).toBe('prop-cabinet');
    expect(plan.level.boxes.find((box) => box.id === 'cabinet')?.modelYawDeg).toBe(90); // the turn is kept
    expect(model('done')).toBe('prop-desk');
  });

  it('leaves a pack without credit and an .obj file as they are, and says why', () => {
    const plan = planKitCopy(level());
    expect(plan.refused.map((item) => item.why)).toEqual(['the pack "Uncredited Pack" has no entry in CREDITS.md', 'only .glb files (or .fbx and .gltf, converted) can be copied']);
    expect(plan.level.boxes.find((box) => box.id === 'rack')?.model).toMatch(/^kit:/);
    expect(plan.level.boxes.find((box) => box.id === 'mega')?.model).toMatch(/^kit:/);
  });

  it('the renamed level still passes the checker', () => {
    expect(() => checkLevel(JSON.parse(JSON.stringify(planKitCopy(level()).level)))).not.toThrow();
  });
});

describe('credits for copied files', () => {
  const credits = ['# Credits', '', '### Lab Assets, by MilkAndBanana', '', '- **Licence:** CC0', '', '| File in this repo | Original file in the pack |', '|---|---|', '| prop-old.glb | GLB/All/old.glb |', '', '### Other pack', '', '| File | Original |', '|---|---|', ''].join('\n');

  it('adds a row under the pack for each new file, once', () => {
    const copies = [
      { from: 'Lab Assets/GLB/All/counter_counter_sink.glb', to: 'prop-counter-sink' },
      { from: 'Lab Assets/GLB/Furniture/Counters/counter_counter_sink.glb', to: 'prop-counter-sink' },
      { from: 'Lab Assets/GLB/All/old.glb', to: 'prop-old' },
    ];
    const lines = creditsWithCopies(credits, copies).split('\n');
    expect(lines.filter((line) => line.startsWith('| prop-counter-sink.glb |'))).toEqual(['| prop-counter-sink.glb | GLB/All/counter_counter_sink.glb |']);
    expect(lines.indexOf('| prop-counter-sink.glb | GLB/All/counter_counter_sink.glb |')).toBe(lines.indexOf('| prop-old.glb | GLB/All/old.glb |') + 1);
    expect(lines.filter((line) => line.startsWith('| prop-old.glb'))).toHaveLength(1);
  });

  it('names shared pictures with their own extension (5.5f)', () => {
    const lines = creditsWithCopies(credits, [{ from: 'Lab Assets/Textures/T_Trim_01_ORM.png', to: 'tex-trim-01-orm' }], '.webp').split('\n');
    expect(lines).toContain('| tex-trim-01-orm.webp | Textures/T_Trim_01_ORM.png |');
  });

  it('leaves a pack without a heading out', () => {
    expect(creditsWithCopies(credits, [{ from: 'Unknown/x.glb', to: 'prop-x' }])).toBe(credits);
  });
});

describe('what still has no model (the editor and the asset tracker)', () => {
  it('counts the drawn equipment, not walls or glass', () => {
    expect(modelCount(level())).toEqual({ withModel: 6, total: 7 });
  });

  it('lists the grey ones in their own folder, filtered by the search', () => {
    expect(noModelGroup(level(), '')).toEqual({ name: noModelGroupName, entries: [{ id: 'crate', label: 'crate' }] });
    expect(noModelGroup(level(), 'bench')).toBeNull();
  });
});

describe('FBX models (decision 295)', () => {
  it('plans an FBX file from a credited pack for conversion, with a game name', () => {
    const fbx = level();
    fbx.dressing = [{ id: 'laptop', model: 'kit:LowPolyAssetPack_Free/FBX and Blend Files/Technology Props/Computer Parts/Mesh_Laptop_01.fbx', xM: 0, yM: 1, zM: 0, yawDeg: 0, scale: 1 }];
    const plan = planKitCopy(fbx);
    expect(plan.copies).toContainEqual({ from: 'LowPolyAssetPack_Free/FBX and Blend Files/Technology Props/Computer Parts/Mesh_Laptop_01.fbx', to: 'prop-mesh-laptop-01' });
    expect(needsConversion(plan.copies.find((copy) => copy.to === 'prop-mesh-laptop-01')!.from)).toBe(true);
    expect(plan.level.dressing[0].model).toBe('prop-mesh-laptop-01');
  });
});

describe('glTF models with shared pictures (5.5f, decision 300)', () => {
  it('plans a .gltf file from a credited pack for conversion', () => {
    const gltf = level();
    gltf.dressing = [{ id: 'light', model: 'kit:Modular SciFi MegaKit[Standard]/glTF/Props/Prop_Light_Small.gltf', xM: 0, yM: 1, zM: 0, yawDeg: 0, scale: 1 }];
    const plan = planKitCopy(gltf);
    expect(plan.copies).toContainEqual({ from: 'Modular SciFi MegaKit[Standard]/glTF/Props/Prop_Light_Small.gltf', to: 'prop-light-small' });
    expect(needsConversion('x/y.gltf')).toBe(true);
    expect(plan.level.dressing[0].model).toBe('prop-light-small');
  });

  it('names a picture tex- and its file name, the kit\'s T_ dropped', () => {
    expect(textureGameName('T_Trim_01_BaseColor_Red.png')).toBe('tex-trim-01-basecolor-red');
    expect(textureGameName('glTF/Walls/T_Decals.png')).toBe('tex-decals');
    expect(textureGameName('concrete.jpg')).toBe('tex-concrete');
  });

  it('reads which picture each material uses, by slot; roughness and metalness share one picture', () => {
    const gltf = {
      images: [{ uri: 'T_Base.png' }, { uri: 'T_ORM.png' }, { uri: 'T_Normal.png' }],
      textures: [{ source: 0 }, { source: 1 }, { source: 2 }],
      materials: [
        { name: 'MI_Trim', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 1 } }, normalTexture: { index: 2 } },
        { name: 'M_Light', pbrMetallicRoughness: {} },
      ],
    };
    expect(sharedMapsOf(gltf)).toEqual({ MI_Trim: { map: 'T_Base.png', roughnessMap: 'T_ORM.png', metalnessMap: 'T_ORM.png', normalMap: 'T_Normal.png' } });
    expect(sharedMapsOf({})).toEqual({});
  });
});

describe('FBX models with PBR pictures beside them (5.5g, decision 303)', () => {
  it('finds the normal, roughness, metalness and glow pictures by name beside the colour one', () => {
    const found = fbxPictureCandidates('SecurityCamera_Base_Color.png');
    expect(found.map).toEqual(['SecurityCamera_Base_Color.png']);
    expect(found.normalMap?.[0]).toBe('SecurityCamera_Normal_DirectX.png');
    expect(found.roughnessMap).toEqual(['SecurityCamera_Roughness.png']);
    expect(found.metalnessMap?.[0]).toBe('SecurityCamera_Metallic.png');
    expect(found.emissiveMap).toEqual(['SecurityCamera_Emissive.png']);
    expect(fbxPictureCandidates('Radiophone_WalkieTalkie_AlbedoTransparency.png').normalMap).toContain('Radiophone_WalkieTalkie_Normal.png');
  });

  it('leaves a palette picture inside its model', () => {
    expect(fbxPictureCandidates('PolygonPalette.png')).toEqual({});
  });

  it('knows a DirectX normal map, which is flipped when copied', () => {
    expect(isDirectXNormal('Radio_Normal_DirectX.png')).toBe(true);
    expect(isDirectXNormal('Router_Normal.png')).toBe(false);
  });
});
