// Makes the files of Rook's arms and the guns in his hands (7c.1b and 7c.4, decisions 315 and 319) from the Retro Weapon Pack by
// Kuptchi: src/assets/viewmodel/view-arms.glb, view-rifle.glb and view-pistol.glb, and their pictures in src/assets/textures/. The knife (7c.5, decision 322),
// view-knife.glb, is "Kabar Knife" by movahed, moved by the path of the hands in the PSX First Person Arms by Drillimpact. The grenade (7c.6, decision
// 325), view-grenade.glb, is the frag of "Guns & Explosives" by 3dmodelscc0; view-injector.glb is the game's own prop-syringe.glb in two parts. The packs
// stay outside the repo (WORK/game kits: RetroWeaponPack_V1, kabar_knife, PSX First Person Arms, Guns&Explosives). The pistol's draw, reloads, jam,
// inspect and put away are the game's own clips, made in Blender on the pack's arms (decision 347; WORK/game kits/pistol animations brief/export). Needs the dev server (`npm run dev`) and Google Chrome.
// Run with `node scripts/view-assets.mjs`. To use another clip, add it to `clipsOf` or to the gun's `clips` in `guns`.
//
// What it does: metres instead of centimetres; forward is -z; clips thinned out to `clipFps`; the gun's parts as plain
// meshes, joined where nothing moves; long dark sleeves and fingerless black gloves painted on the arms.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = process.env.SHOTS_URL ?? 'http://localhost:5173/';
const port = 9334;
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Runs in the page: returns { file: base64 }. */
async function convert() {
  const T = await import('/node_modules/three/build/three.module.js');
  const jsm = '/node_modules/three/examples/jsm/';
  const { FBXLoader } = await import(`${jsm}loaders/FBXLoader.js`);
  const { GLTFLoader } = await import(`${jsm}loaders/GLTFLoader.js`);
  const { GLTFExporter } = await import(`${jsm}exporters/GLTFExporter.js`);
  const { mergeGeometries, mergeVertices } = await import(`${jsm}utils/BufferGeometryUtils.js`);

  const pack = '/__kits/file/RetroWeaponPack_V1/Assets/RetroWeaponsPack/';
  const armsAt = `${pack}FP_Arms/FBX_Files/`;
  const clipFps = 30;
  const slowFps = 10; // breathing
  /** Every gun has the same clips for the arms: [name in the game, file, what is kept: 'pose' (one frame), 'whole', or 'moves' (only what moves: laid over a pose), keys a second]. */
  const clipsOf = (gun, prefix) => {
    const file = (folder, name) => `${armsAt}Animations/${gun}_Animations/${folder}/FP_Arms_${gun}_${name}.fbx`;
    return [
      ['hold', file('Poses', 'BasePose'), 'pose'],
      ['reload', file('OneTimeAnimations', 'Reload'), 'whole'],
      ['aimIn', file('TransitionAnimations', 'AimStart'), 'whole'],
      ['aimOut', file('TransitionAnimations', 'AimEnd'), 'whole'],
      ['draw', file('TransitionAnimations', 'Draw'), 'whole'],
      ['hide', file('TransitionAnimations', 'Hide'), 'whole'],
      ['crouch', file('Cycles', 'Breathing_Crouching'), 'pose'],
      ['breathe', file('Cycles', 'Breathing'), 'moves', slowFps],
      ['breatheCrouch', file('Cycles', 'Breathing_Crouching'), 'moves', slowFps],
      ['breatheAim', file('Cycles', 'Breathing_Aiming'), 'moves', slowFps],
      ['walk', file('Cycles', 'Walk'), 'moves'],
      ['walkCrouch', file('Cycles', 'Walk_Crouching'), 'moves'],
      ['walkAim', file('Cycles', 'Walk_Aiming'), 'moves'],
      ['run', file('Cycles', 'Run'), 'moves'],
      ['fire', file('OneTimeAnimations', 'Fire'), 'moves'],
      ['fireAim', file('OneTimeAnimations', 'Fire_Aiming'), 'moves'],
      ['interact', file('OneTimeAnimations', 'Interact'), 'moves'],
    ].map(([name, ...rest]) => [prefix + name, ...rest]);
  };
  /** The pistol's own clips (decision 347): two files each, for the arms and for the gun. Their first key is one frame late. */
  const ownAt = `/__kits/file/${encodeURIComponent('pistol animations brief')}/export/`;
  const ownClips = { quickReload: 'QuickReload', missReload: 'QuickReloadMiss', emptyReload: 'EmptyReload', ownDraw: 'Draw', putAway: 'PutAway', jam1: 'Malfunction1', jam2: 'Malfunction2', jam3: 'Malfunction3', inspect: 'Inspect' };
  const ownLateSec = 1 / clipFps;
  const armClips = [
    ...clipsOf('Rifle_01', ''),
    ...clipsOf('Pistol_01', 'pistol-'),
    ...Object.entries(ownClips).map(([name, file]) => [`pistol-${name}`, `${ownAt}FP_Arms_Pistol_New_${file}.fbx`, 'whole', clipFps, ownLateSec]),
  ];

  const rifle = `${pack}Guns/Rifle_01/Fbx_Files/`;
  const pistol = `${pack}Guns/Pistol_01/FbxFiles/`;
  /**
   * The guns. `clips`: [name in the game, file, the parts it moves, how late it starts]; the first one starts with every part at rest. `partOf`: the
   * meshes that move, all others are joined into one body. `boneOf`: what moves each part. `rounds`: the magazine with two rounds
   * or more showing, one, and none.
   */
  const guns = [
    {
      name: 'rifle', material: 'Rifle', file: `${rifle}Rifle_01.fbx`, picture: `${pack}Guns/Rifle_01/Textures/Rifle_01_Albedo.png`,
      clips: [
        ['reload', `${rifle}Animations/Rifle_01_Reload.fbx`, ['bolt', 'handle', 'magazine']],
        ['fire', `${rifle}Animations/Rifle_01_Fire.fbx`, ['bolt']],
      ],
      partOf: { DustCover_Mesh: 'bolt', ChargeHandle_Mesh: 'handle' },
      // The cover of the ejection port hangs open, as on a gun that was cocked: the pack has it closed, which hides the bolt and the round in the chamber.
      swungOpen: { mesh: 'EjectionCover_Mesh', hingeCm: [17.26, 15.45, 1.22], deg: 150 },
      boneOf: { bolt: 'DustCover', handle: 'ChargeHandle', magazine: 'Magazine' },
      extra: `${rifle}Rifle_01_AdditionalMeshes.fbx`, rounds: ['Rifle_01_Magazine_2+Bullets', 'Rifle_01_Magazine_OneBullet', 'Rifle_01_Magazine_Separated'],
    },
    {
      name: 'pistol', material: 'Pistol', file: `${pistol}Pistol_01.fbx`, picture: `${pack}Guns/Pistol_01/Textures/Pistol_01_Albedo.png`,
      clips: [
        ['fire', `${pistol}Animations/Pistol_01_Fire.fbx`, ['slide']],
        ['reload', `${pistol}Animations/Pistol_01_Reload.fbx`, ['magazine']],
        ['slideHome', `${pistol}Animations/Pistol_01_Reload.fbx`, ['slide']], // apart: only an empty pistol's slide is locked back
        ...Object.entries(ownClips).map(([name, file]) => [name, `${ownAt}Pistol_New_${file}.fbx`, ['slide', 'magazine', 'hammer'], ownLateSec]),
      ],
      partOf: { Slide_Mesh: 'slide', Hammer_Mesh: 'hammer' },
      boneOf: { slide: 'Slide', magazine: 'Magazine', hammer: 'Hammer' },
      extra: `${pistol}Pistol_01_AdditionalMeshes.fbx`, rounds: ['Pistol_01_Magazine_Full_Mesh', 'Pistol_01_Magazine_OneBullet_Mesh', 'Pistol_01_Magazine_Mesh_Separated'],
    },
  ];
  const metres = 0.01;
  const toGame = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 2); // the pack's forward is +x

  const files = {};
  const base64 = (buffer) => {
    const bytes = new Uint8Array(buffer);
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(text);
  };
  const load = (file) => new FBXLoader().loadAsync(file);
  const exportGlb = async (name, root, animations) => {
    files[`viewmodel/${name}.glb`] = base64(await new GLTFExporter().parseAsync(root, { binary: true, trs: true, onlyVisible: false, animations }));
  };
  const exportPicture = async (name, canvas, quality = 0.95) => {
    files[`textures/${name}.webp`] = base64(await (await canvas.convertToBlob({ type: 'image/webp', quality })).arrayBuffer());
  };
  const picture = async (file, px) => {
    const image = await createImageBitmap(await (await fetch(file)).blob(), px ? { resizeWidth: px, resizeHeight: px, resizeQuality: 'high' } : {});
    const canvas = new OffscreenCanvas(image.width, image.height);
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas;
  };
  const flipV = (geometry) => {
    const { uv } = geometry.attributes;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); // glTF pictures start at the top
  };
  const material = (name, map, roughness, metalness) => {
    const made = new T.MeshStandardMaterial({ name, roughness, metalness });
    made.userData.sharedMaps = { map };
    return made;
  };
  /** Samples a track at `clipFps`, from `lateSec` on; one key if it never changes. */
  const thin = (track, durationSec, one, change = (v) => v, fps = clipFps, lateSec = 0) => {
    const read = track.createInterpolant();
    const times = [];
    const values = [];
    const count = one ? 1 : Math.round(durationSec * fps) + 1;
    for (let i = 0; i < count; i++) {
      const t = Math.min(i / fps, durationSec);
      times.push(t);
      values.push(...change([...read.evaluate(t + lateSec)]));
    }
    const size = track.getValueSize();
    const still = values.every((v, i) => Math.abs(v - values[i % size]) < 1e-5);
    return new track.constructor(track.name, still ? [0] : times, still ? values.slice(0, size) : values);
  };

  // ---- The arms ----
  const arms = await load(`${armsAt}FP_Arms.fbx`);
  const skin = arms.getObjectByName('FPS_Arms_Mesh');
  arms.updateMatrixWorld(true);
  const bones = skin.skeleton.bones;
  const at = Object.fromEntries(bones.map((bone) => [bone.name, bone.getWorldPosition(new T.Vector3())]));
  const { position, normal, uv, skinIndex, skinWeight } = skin.geometry.attributes;
  /** How far a point is from one joint to the next, 0 to 1. */
  const between = (p, a, b) => p.clone().sub(at[a]).dot(at[b].clone().sub(at[a])) / at[a].distanceToSquared(at[b]);
  const cuffAt = 0.93; // the sleeve ends just before the wrist
  const gloveEnd = 0.55; // of a finger's first joint
  const point = (i) => new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(skin.matrixWorld);
  const mainBone = (i) => {
    let best = 0;
    for (let j = 1; j < 4; j++) if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, best)) best = j;
    return bones[skinIndex.getComponent(i, best)].name;
  };
  const isArm = (bone) => /^(shoulder|upperArm|lowerArm|twist)/.test(bone);
  const clothing = (bone, p) => {
    const side = bone.slice(-1);
    if (/^(shoulder|upperArm)/.test(bone)) return 'sleeve';
    if (isArm(bone) || bone.startsWith('hand')) return between(p, `lowerArm_${side}`, `hand_${side}`) < cuffAt ? 'sleeve' : 'glove';
    const finger = bone.match(/^(index|middle|ring|pinky|thumb)/)?.[0];
    if (!finger || bone.includes('Knuckle')) return 'glove';
    return between(p, `${finger}_01_${side}`, `${finger}_02_${side}`) < gloveEnd ? 'glove' : 'skin';
  };

  // Paint: every triangle is filled in the picture, each pixel dressed by where it is on the arm.
  const size = 512;
  const source = await picture(`${pack}FP_Arms/Texture/FPS_Arms_Albedo.png`);
  const canvas = new OffscreenCanvas(size, size);
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(source, 0, 0, size, size);
  const pixels = g.getImageData(0, 0, size, size);
  const clean = pixels.data.slice();
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const paint = (x, y, colour) => {
    const o = (y * size + x) * 4;
    for (let k = 0; k < 3; k++) pixels.data[o + k] = colour[k];
  };
  const dress = (x, y, bone, p) => {
    const kind = clothing(bone, p);
    if (kind === 'skin') return [0, 1, 2].map((k) => clean[(y * size + x) * 4 + k] * 0.86);
    const side = bone.slice(-1);
    const weave = 0.94 + ((x + y) % 4 < 2 ? 0.05 : 0) + random() * 0.1;
    if (kind === 'glove') {
      const wrist = between(p, `lowerArm_${side}`, `hand_${side}`);
      const strap = isArm(bone) || bone.startsWith('hand') ? (wrist < cuffAt + 0.05 ? 1.7 : 1) : 1;
      return [30, 30, 32].map((v) => v * strap * (0.85 + random() * 0.3));
    }
    const along = between(p, `lowerArm_${side}`, `hand_${side}`);
    const folds = 1 + 0.1 * Math.sin(along * 38 + p.y * 0.5) * Math.sin(along * 17 + p.z * 0.4);
    const cuff = along > cuffAt - 0.13 ? 0.82 : 1;
    const seam = Math.abs(along - (cuffAt - 0.13)) < 0.012 ? 0.55 : 1;
    return [58, 61, 66].map((v) => v * weave * folds * cuff * seam);
  };
  const edge = 1.5; // pixels painted past a triangle's edge, so no skin shows in the seams
  for (const inside of [false, true]) {
    for (let i = 0; i < position.count; i += 3) {
      const p = [0, 1, 2].map((j) => point(i + j));
      const q = [0, 1, 2].map((j) => [uv.getX(i + j) * size, (1 - uv.getY(i + j)) * size]);
      const area = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]);
      if (Math.abs(area) < 1e-6) continue;
      const xs = q.map((v) => v[0]);
      const ys = q.map((v) => v[1]);
      for (let y = Math.max(0, Math.floor(Math.min(...ys) - 2)); y <= Math.min(size - 1, Math.max(...ys) + 2); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(...xs) - 2)); x <= Math.min(size - 1, Math.max(...xs) + 2); x++) {
          const share = [1, 2].map((k) => {
            const [a, b] = k === 1 ? [q[2], q[0]] : [q[0], q[1]];
            return ((b[0] - a[0]) * (y + 0.5 - a[1]) - (b[1] - a[1]) * (x + 0.5 - a[0])) / area;
          });
          const all = [1 - share[0] - share[1], share[0], share[1]];
          const slack = inside ? 0 : edge / Math.sqrt(Math.abs(area));
          if (all.some((v) => v < -slack)) continue;
          const spot = new T.Vector3();
          all.forEach((v, k) => spot.addScaledVector(p[k], v));
          paint(x, y, dress(x, y, mainBone(i + all.indexOf(Math.max(...all))), spot));
        }
      }
    }
  }
  g.putImageData(pixels, 0, 0);
  await exportPicture('tex-view-arms-color', canvas);

  // Cloth is thicker than skin.
  const sleeveCm = 0.7;
  for (let i = 0; i < position.count; i++) {
    const p = point(i);
    const bone = mainBone(i);
    const thick = clothing(bone, p) === 'sleeve' ? sleeveCm : 0;
    position.setXYZ(i, (position.getX(i) + normal.getX(i) * thick) * metres, (position.getY(i) + normal.getY(i) * thick) * metres, (position.getZ(i) + normal.getZ(i) * thick) * metres);
  }
  for (const name of Object.keys(skin.geometry.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(name)) skin.geometry.deleteAttribute(name);
  flipV(skin.geometry);
  skin.geometry = mergeVertices(skin.geometry, 1e-6);
  skin.material = material('Arms', 'tex-view-arms-color', 0.8, 0);
  arms.traverse((object) => object.position.multiplyScalar(metres));
  for (const inverse of [...skin.skeleton.boneInverses, skin.bindMatrix]) for (const k of [12, 13, 14]) inverse.elements[k] *= metres;
  skin.bindMatrixInverse.copy(skin.bindMatrix).invert();
  arms.quaternion.copy(toGame);
  arms.name = 'arms';

  // The own clips hold the right index finger in a better place on the pistol's trigger. The pack's clips for the pistol get it too: their own movement
  // of it, laid over the new place, so nothing jumps where one follows the other.
  const isTriggerFinger = (track) => /^index(Knuckle|_0[123])_r\.quaternion$/.test(track.name);
  const restOfFinger = async (file, atEnd) => {
    const [{ tracks, duration }] = (await load(file)).animations;
    return Object.fromEntries(tracks.filter(isTriggerFinger).map((track) => [track.name, new T.Quaternion().fromArray(track.createInterpolant().evaluate(atEnd ? duration : 0))]));
  };
  const packFinger = await restOfFinger(clipsOf('Pistol_01', '').find(([name]) => name === 'hold')[1], false);
  const ownFinger = await restOfFinger(`${ownAt}FP_Arms_Pistol_New_Draw.fbx`, true);
  const toOwnFinger = ({ name }) => {
    const move = ownFinger[name].clone().multiply(packFinger[name].clone().invert());
    return (v) => move.clone().multiply(new T.Quaternion().fromArray(v)).toArray();
  };
  const armAnimations = [];
  for (const [name, file, kept, fps, lateSec = 0] of armClips) {
    const one = kept === 'pose';
    const [clip] = (await load(file)).animations;
    const lengthSec = clip.duration - lateSec;
    const packPistol = name.startsWith('pistol-') && !file.startsWith(ownAt);
    const change = (track) => (track.name.endsWith('.position') ? (v) => v.map((n) => n * metres) : packPistol && isTriggerFinger(track) ? toOwnFinger(track) : undefined);
    const tracks = clip.tracks
      .filter((track) => !/^(ctrl_|camera|root|.*Armature)|\.scale$/.test(track.name))
      .map((track) => thin(track, lengthSec, one, change(track), fps, lateSec))
      .filter((track) => kept !== 'moves' || track.times.length > 1);
    armAnimations.push(new T.AnimationClip(name, one ? 0 : lengthSec, tracks));
  }
  // The pack pulls the pistol's trigger only when aiming; from the hip it is the same pull.
  const armClip = (name) => armAnimations.find((clip) => clip.name === name);
  armClip('pistol-fire').tracks.push(...armClip('pistol-fireAim').tracks.filter(isTriggerFinger));
  await exportGlb('view-arms', arms, armAnimations);

  // ---- The guns ----
  const brass = material('Rounds', 'tex-view-rounds-color', 0.4, 0.4);
  for (const { name: gunName, material: metalName, file: gunFile, picture: gunPicture, clips: gunClips, partOf, boneOf, swungOpen, extra: extraFile, rounds } of guns) {
    const gun = await load(gunFile);
    gun.updateMatrixWorld(true);
    const metal = material(metalName, `tex-view-${gunName}-color`, 0.6, 0.4);
    /** A mesh's geometry in the gun's space, in the game's axes, turning round `origin` (cm, in the pack's axes). */
    const plain = (mesh, origin) => {
      const made = mesh.geometry.clone();
      for (const name of Object.keys(made.attributes)) if (!['position', 'normal', 'uv'].includes(name)) made.deleteAttribute(name);
      made.applyMatrix4(mesh.matrixWorld);
      if (swungOpen?.mesh === mesh.name) {
        const [x, y, z] = swungOpen.hingeCm;
        made.translate(-x, -y, -z).rotateX(T.MathUtils.degToRad(swungOpen.deg)).translate(x, y, z);
      }
      made.translate(-origin.x, -origin.y, -origin.z).applyQuaternion(toGame).scale(metres, metres, metres);
      flipV(made);
      return made;
    };
    const clipFiles = [];
    for (const [name, file, parts, lateSec = 0] of gunClips) clipFiles.push([name, (await load(file)).animations[0], parts, lateSec]);
    const firstKey = (part, kind) => clipFiles[0][1].tracks.find((track) => track.name === `${boneOf[part]}.${kind}`).values;
    const origin = Object.fromEntries(Object.keys(boneOf).map((part) => [part, new T.Vector3().fromArray(firstKey(part, 'position'))]));
    const inGame = (v) => v.clone().applyQuaternion(toGame).multiplyScalar(metres);

    const root = new T.Group();
    root.name = gunName;
    const still = [];
    gun.traverse((mesh) => {
      if (!mesh.isMesh || mesh.geometry.attributes.position.count === 0) return;
      const part = partOf[mesh.name];
      if (!part) return void still.push(plain(mesh, new T.Vector3()));
      const made = new T.Mesh(mergeVertices(plain(mesh, origin[part]), 1e-6), metal);
      made.name = part;
      made.position.copy(inGame(origin[part]));
      root.add(made);
    });
    const body = new T.Mesh(mergeVertices(mergeGeometries(still), 1e-6), metal);
    body.name = 'body';
    root.add(body);
    // The magazine in three versions: two rounds or more showing, one, and none.
    const magazine = new T.Group();
    magazine.name = 'magazine';
    magazine.position.copy(inGame(origin.magazine));
    const extra = await load(extraFile);
    extra.updateMatrixWorld(true);
    for (const [file, name] of [[rounds[0], 'rounds2'], [rounds[1], 'rounds1'], [rounds[2], 'rounds0']]) {
      let mesh;
      extra.traverse((object) => object.name === file && (mesh = object));
      const made = plain(mesh, new T.Vector3());
      const many = Array.isArray(mesh.material) && made.groups.length > 0; // the pistol's empty magazine lists two materials but has no groups
      const version = new T.Group();
      version.name = name;
      for (const group of many ? made.groups : [{ start: 0, count: made.attributes.position.count, materialIndex: 0 }]) {
        const piece = new T.BufferGeometry();
        for (const [key, attribute] of Object.entries(made.attributes)) {
          const from = group.start * attribute.itemSize;
          piece.setAttribute(key, new T.BufferAttribute(attribute.array.slice(from, from + group.count * attribute.itemSize), attribute.itemSize));
        }
        const isRound = many && mesh.material[group.materialIndex].name.startsWith('Projectiles');
        version.add(new T.Mesh(mergeVertices(piece, 1e-6), isRound ? brass : metal));
      }
      magazine.add(version);
    }
    root.add(magazine);

    const gunAnimations = clipFiles.map(([name, clip, parts, lateSec]) => {
      const tracks = [];
      for (const part of parts) {
        const bone = boneOf[part];
        for (const track of clip.tracks.filter((t) => t.name.startsWith(`${bone}.`) && !t.name.endsWith('.scale'))) {
          const turnBack = new T.Quaternion().fromArray(firstKey(part, 'quaternion')).invert();
          const change = track.name.endsWith('.position')
            ? (v) => inGame(new T.Vector3().fromArray(v)).toArray()
            : (v) => toGame.clone().multiply(new T.Quaternion().fromArray(v).multiply(turnBack)).multiply(toGame.clone().invert()).toArray();
          const made = thin(track, clip.duration - lateSec, false, change, clipFps, lateSec);
          made.name = track.name.replace(bone, part);
          tracks.push(made);
        }
      }
      return new T.AnimationClip(name, clip.duration - lateSec, tracks);
    });
    await exportGlb(`view-${gunName}`, root, gunAnimations);
    await exportPicture(`tex-view-${gunName}-color`, await picture(gunPicture));
  }
  // ---- The knife ----
  const knifeAt = '/__kits/file/kabar_knife/';
  const knifeM = 0.3 / 19.25; // the file's length is 19.25: a real one is 30 cm
  const gripAt = -3.2; // the middle of its grip
  const { scene: knifeScene } = await new GLTFLoader().loadAsync(`${knifeAt}scene.gltf`);
  let blade;
  knifeScene.traverse((object) => object.isMesh && (blade = object));
  const shape = new T.BufferGeometry().setIndex(blade.geometry.index);
  for (const name of ['position', 'normal', 'uv']) shape.setAttribute(name, blade.geometry.attributes[name]);
  shape.translate(0, 0, -gripAt).rotateZ(Math.PI).scale(knifeM, knifeM, knifeM); // the tip already points along -z; the edge goes down
  const steel = new T.MeshStandardMaterial({ name: 'Knife', roughness: 1, metalness: 1 });
  steel.userData.sharedMaps = { map: 'tex-view-knife-color', roughnessMap: 'tex-view-knife-orm', metalnessMap: 'tex-view-knife-orm', normalMap: 'tex-view-knife-normal' };
  const knife = new T.Mesh(shape, steel);
  knife.name = 'knife';
  for (const [kind, file] of [['color', 'baseColor.jpeg'], ['orm', 'metallicRoughness.png'], ['normal', 'normal.png']]) {
    await exportPicture(`tex-view-knife-${kind}`, await picture(`${knifeAt}textures/Material_${file}`, 1024), 0.9);
  }

  // The path of both palms, seen from the eyes, as src/weapons/viewmodel/arms.ts has a palm: +y along the fingers, +z out of it.
  const other = await new GLTFLoader().loadAsync('/__kits/file/PSX First Person Arms/arms_rig.glb');
  const boneOfOther = (name) => other.scene.getObjectByName(name);
  const placeOf = (object) => object.getWorldPosition(new T.Vector3());
  other.scene.updateMatrixWorld(true);
  const palms = ['left', 'right'].map((side) => {
    const end = side === 'left' ? 'L' : 'R';
    const [hand, middle, index, pinky] = ['hand', 'f_middle01', 'f_index01', 'f_pinky01'].map((name) => boneOfOther(name + end));
    const along = placeOf(middle).sub(placeOf(hand)).normalize();
    const palm = along.clone().cross(placeOf(index).sub(placeOf(pinky))).multiplyScalar(side === 'left' ? 1 : -1);
    const x = along.clone().cross(palm).normalize();
    const openTurn = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, along, x.clone().cross(along)));
    const back = openTurn.clone().invert();
    return { side, hand, toPalm: placeOf(hand).lerp(placeOf(middle), 0.7).sub(placeOf(hand)).applyQuaternion(back), boneToHand: back.multiply(hand.getWorldQuaternion(new T.Quaternion())).invert() };
  });
  const mixer = new T.AnimationMixer(other.scene);
  const pose = (name, sec) => {
    mixer.stopAllAction();
    mixer.clipAction(other.animations.find((clip) => clip.name === name)).play();
    mixer.setTime(sec);
    other.scene.updateMatrixWorld(true);
  };
  pose('knife_idle', 0);
  const eyes = placeOf(boneOfOther('camera'));
  const faces = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), placeOf(palms[1].hand).z > eyes.z ? Math.PI : 0); // forward is -z
  const knifeAnimations = [];
  for (const [name, file, fps] of [['idle', 'knife_idle', slowFps], ['draw', 'knife_draw', clipFps], ['slash1', 'knife_hit_01', clipFps], ['slash2', 'knife_hit_02', clipFps]]) {
    const { duration } = other.animations.find((clip) => clip.name === file);
    const times = Array.from({ length: Math.round(duration * fps) + 1 }, (_, i) => Math.min(i / fps, duration - 1e-4));
    const values = palms.map(() => ({ at: [], turn: [] }));
    for (const sec of times) {
      pose(file, sec);
      palms.forEach(({ hand, toPalm, boneToHand }, i) => {
        const turn = hand.getWorldQuaternion(new T.Quaternion()).multiply(boneToHand);
        values[i].at.push(...toPalm.clone().applyQuaternion(turn).add(placeOf(hand)).sub(eyes).applyQuaternion(faces).toArray());
        const last = values[i].turn.slice(-4);
        const seen = faces.clone().multiply(turn);
        if (last.length > 0 && seen.dot(new T.Quaternion().fromArray(last)) < 0) seen.set(-seen.x, -seen.y, -seen.z, -seen.w);
        values[i].turn.push(...seen.toArray());
      });
    }
    knifeAnimations.push(new T.AnimationClip(name, duration, palms.flatMap(({ side }, i) => [
      new T.VectorKeyframeTrack(`${side}.position`, times, values[i].at),
      new T.QuaternionKeyframeTrack(`${side}.quaternion`, times, values[i].turn),
    ])));
  }
  const knifeRoot = new T.Group();
  knifeRoot.add(knife);
  for (const { side } of palms) knifeRoot.add(Object.assign(new T.Object3D(), { name: side }));
  await exportGlb('view-knife', knifeRoot, knifeAnimations);

  // ---- The grenade and the injector: one mesh each, taken apart into the pieces that move ----
  /** The loose parts of a mesh, in the model's space: triangles that share no corner with the others. */
  const loosePartsOf = (mesh) => {
    const shape = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    for (const name of Object.keys(shape.attributes)) if (!['position', 'normal', 'uv'].includes(name)) shape.deleteAttribute(name);
    shape.applyMatrix4(mesh.matrixWorld);
    const { position: corners } = shape.attributes;
    const corner = (i) => [corners.getX(i), corners.getY(i), corners.getZ(i)].map((v) => v.toFixed(4)).join();
    const parent = new Map();
    const partOfCorner = (key) => {
      while (parent.has(key) && parent.get(key) !== key) key = parent.get(key);
      return key;
    };
    for (let i = 0; i < corners.count; i += 3) for (const j of [1, 2]) parent.set(partOfCorner(corner(i + j)), partOfCorner(corner(i)));
    const triangles = new Map();
    for (let i = 0; i < corners.count; i += 3) {
      const key = partOfCorner(corner(i));
      triangles.set(key, [...(triangles.get(key) ?? []), i]);
    }
    return [...triangles.values()].map((starts) => {
      const piece = new T.BufferGeometry();
      for (const [name, { array, itemSize }] of Object.entries(shape.attributes)) {
        piece.setAttribute(name, new T.Float32BufferAttribute(starts.flatMap((i) => [...array.slice(i * itemSize, (i + 3) * itemSize)]), itemSize));
      }
      piece.computeBoundingBox();
      return piece;
    });
  };
  /** A model of named meshes, each joined from the pieces that `partOf` gives that name. */
  const inParts = (root, partOf, change, made) => {
    root.updateMatrixWorld(true);
    const pieces = {};
    root.traverse((mesh) => mesh.isMesh && loosePartsOf(mesh).forEach((piece) => (pieces[partOf(piece.boundingBox, mesh.name)] ??= []).push(piece)));
    const model = new T.Group();
    for (const [name, all] of Object.entries(pieces)) {
      const joined = mergeVertices(mergeGeometries(all), 1e-6);
      change(joined);
      model.add(Object.assign(new T.Mesh(joined, made), { name }));
    }
    return model;
  };
  const fragAt = `/__kits/file/${['Guns&Explosives', 'Guns&Explosives', 'FragGrenade'].map(encodeURIComponent).join('/')}/`;
  const leverReachCm = -3; // only the lever stands out this far
  const middleCm = 4.5;
  const frag = inParts(
    await load(`${fragAt}FragGrenadeModel.fbx`),
    (box, mesh) => (mesh === 'Pin' ? 'pin' : box.min.z < leverReachCm ? 'lever' : 'body'),
    (shape) => {
      shape.translate(0, -middleCm, 0).scale(metres, metres, metres);
      flipV(shape);
    },
    material('Grenade', 'tex-view-grenade-color', 0.55, 0.3),
  );
  await exportGlb('view-grenade', frag, []);
  await exportPicture('tex-view-grenade-color', await picture(`${fragAt}FragGrenade_Base_Color.png`, 512));

  const { scene: syringe } = await new GLTFLoader().loadAsync('/src/assets/models/prop-syringe.glb');
  let syringeMaterial;
  syringe.traverse((mesh) => mesh.isMesh && (syringeMaterial = mesh.material));
  const injectorShare = 0.2; // the kit's is 65 cm long
  const capFrom = 0.385;
  await exportGlb('view-injector', inParts(syringe, (box) => (box.min.y > capFrom ? 'cap' : 'body'), (shape) => shape.scale(injectorShare, injectorShare, injectorShare), syringeMaterial), []);

  await exportPicture('tex-view-rounds-color', await picture(`${pack}Guns/AdditionalMeshes/Projectiles/Texture/Projectiles_Albedo.png`));
  return files;
}

const profile = mkdtempSync(join(tmpdir(), 'cdp-'));
const proc = spawn(chrome, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
/** Closes Chrome and takes its folder away: over 100 MB each time. */
const close = async () => {
  proc.kill();
  await sleep(500); // it lets go of its files
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
};
let ws;
for (let i = 0; i < 50 && !ws; i++) {
  await sleep(200);
  try {
    const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
    if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
  } catch {}
}
if (!ws) {
  console.log(`Chrome did not start (looked for it at ${chrome}).`);
  await close();
  process.exit(1);
}
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const send = (method, params = {}) =>
  new Promise((done) => {
    const mine = ++id;
    const hear = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id !== mine) return;
      ws.removeEventListener('message', hear);
      done(msg);
    };
    ws.addEventListener('message', hear);
    ws.send(JSON.stringify({ id: mine, method, params }));
  });
await send('Page.enable');
await send('Page.navigate', { url: `${url}src/config/loop.ts` }); // any small file: a page of the dev server without the game
await sleep(1000);
const answer = await send('Runtime.evaluate', { expression: `(${convert})()`, awaitPromise: true, returnByValue: true });
await close();
if (answer.result?.exceptionDetails) {
  console.log('Failed:', answer.result.exceptionDetails.exception?.description ?? answer.result.exceptionDetails.text);
  process.exit(1);
}
for (const [file, data] of Object.entries(answer.result.result.value)) {
  const bytes = Buffer.from(data, 'base64');
  writeFileSync(join('src/assets', file), bytes);
  console.log(`${file}: ${Math.round(bytes.length / 1024)} KB`);
}
process.exit(0);
