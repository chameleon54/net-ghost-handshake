import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { aimLeftM, knifeGrip, knifeHandsAtM } from '../../config/hands';
import { attachSharedTextures } from '../../level/models';
import type { GunId, WeaponId } from '../events';
import { Arms, handTurn } from './arms';
import { ClipPlayer } from './clips';

// The weapons. The guns are models from files, held by Rook's real hands (7c.1, 7c.4), and so is the knife (7c.5). The
// grenade and the injector (7c.6) are held by the left hand alone (`LeftHand`).
// Each gun is separate pieces so the animation can move them. Local space: forward is -z, up is +y, right is +x,
// with the origin in the middle of the receiver (rifle), frame (pistol) or handle (knife). Sizes are in metres.

/** Rook's arms with the gun in their right hand (7c.1b). */
export interface RealHands {
  arms: Arms;
  gun: THREE.Object3D;
  /** Holds both; its middle is the player's eye. */
  atEyes: THREE.Object3D;
  /** The gun's own clips: its magazine, bolt and charging handle. */
  clips: ClipPlayer;
  /** The rifle's: follows the hand that pulls it, not the shots. */
  chargingHandle: THREE.Object3D | null;
  handleZ: number;
  /** Where the left hand has the magazine while it is lifted to the eyes: taken from the clip each frame. */
  onMagazine: THREE.Object3D;
  /** And on its way to the pistol's slide. */
  onSlide: THREE.Object3D;
  /** The magazine with no round showing, one, and two (all it ever shows from above). */
  rounds: readonly THREE.Object3D[];
}

/** Rook's arms with the knife (7c.5): both hands go where the clips of its file have them. */
export interface KnifeHands {
  arms: Arms;
  atEyes: THREE.Object3D;
  clips: ClipPlayer;
  /** The palms, moved by the clips. The knife hangs in the right one. */
  left: THREE.Object3D;
  right: THREE.Object3D;
  /** In the middle of the grip: what a toss moves. */
  knife: THREE.Object3D;
}

export interface WeaponModel {
  root: THREE.Group;
  /** Null for the knife. */
  mag: THREE.Object3D | null;
  /** The slide (pistol) or bolt (rifle) that cycles on a shot. Null for the knife. */
  slide: THREE.Object3D | null;
  /** Real hands and a gun moved by clips. */
  real?: RealHands;
  knifeHands?: KnifeHands;
  /** Where tracers start. Null for the knife. */
  muzzle: THREE.Object3D | null;
  /** Where spent casings leave the gun. Null for the knife. */
  ejection: THREE.Object3D | null;
  /** A brass casing sticking out of the port, shown while the gun is jammed. Null for the knife. */
  stuckCasing: THREE.Object3D | null;
  /** The round in the chamber, held by the slide or bolt. Null for the knife. */
  round: THREE.Object3D | null;
  /** The P9's. It turns round its own x: 0 is down, and it is cocked toward the player. */
  hammer?: THREE.Object3D;
  /** Where the root sits in the camera's space when hanging at rest, and when fully aimed. */
  rest: { x: number; y: number; z: number; pitchRad: number; yawRad: number; rollRad: number };
  aimed: { x: number; y: number; z: number };
  /** The parts' rest places, so the pose can be added to them. */
  base: { magX: number; magY: number; magZ: number; slideZ: number };
}

const colours = {
  suppressor: 0x15181b,
  brass: 0xc9a227,
  copper: 0xa8623a,
} as const;

const materials = new Map<number, THREE.MeshStandardMaterial>();
function material(colour: number): THREE.MeshStandardMaterial {
  let m = materials.get(colour);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.7, metalness: 0.2 });
    materials.set(colour, m);
  }
  return m;
}

/** A cylinder lying along the gun (pointing forward). */
function barrel(parent: THREE.Object3D, radiusM: number, lengthM: number, colour: number, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusM, radiusM, lengthM, 12), material(colour));
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function anchor(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

const noRotation = { pitchRad: 0, yawRad: 0, rollRad: 0 };

/** The files of the hands and the weapons (made by scripts/view-assets.mjs). */
const viewUrls = import.meta.glob<string>('../../assets/viewmodel/*.glb', { query: '?url', import: 'default', eager: true });

/** A loaded file: what it shows and its clips. */
export interface ViewFile {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

export interface ViewFiles {
  arms: ViewFile;
  rifle: ViewFile;
  pistol: ViewFile;
  knife: ViewFile;
  /** Parts: body, lever, pin. */
  grenade: ViewFile;
  /** Parts: body, cap. */
  injector: ViewFile;
}

/** Loads the arms and the weapons; done before the first frame. */
export async function loadViewFiles(): Promise<ViewFiles> {
  const load = async (name: string): Promise<ViewFile> => {
    const { scene, animations } = await new GLTFLoader().loadAsync(viewUrls[`../../assets/viewmodel/${name}.glb`]);
    attachSharedTextures(scene);
    return { scene, animations };
  };
  const [arms, rifle, pistol, knife, grenade, injector] = await Promise.all(['view-arms', 'view-rifle', 'view-pistol', 'view-knife', 'view-grenade', 'view-injector'].map(load));
  return { arms, rifle, pistol, knife, grenade, injector };
}

/** The grenade in the world, lying on its side: in the air without its pin and lever, on the floor with them. */
export function grenadeLook({ scene }: ViewFile, whole: boolean): THREE.Object3D {
  const look = new THREE.Group();
  for (const name of whole ? ['body', 'lever', 'pin'] : ['body']) look.add(scene.getObjectByName(name)!.clone());
  look.rotation.z = Math.PI / 2;
  return look;
}

/** Where things are on a gun that its file does not say. */
interface GunParts {
  slide: string;
  chargingHandle?: string;
  muzzleM: readonly [number, number, number];
  ejectionM: readonly [number, number, number];
  stuckCasingM: readonly [number, number, number];
  /** The round in the chamber: the middle of its back end, on the face of the slide or bolt. */
  round: { atM: readonly [number, number, number]; radiusM: number; caseM: number; bulletM: number };
}

/** A gun from its file in Rook's hands. `armClips`: the arms' clips for this gun, by the names every gun has. */
function buildGun(id: GunId, armsRoot: THREE.Object3D, armClips: readonly THREE.AnimationClip[], file: ViewFile, parts: GunParts): WeaponModel {
  const arms = new Arms(armsRoot, armClips);
  const gun = file.scene;
  const part = (name: string): THREE.Object3D => {
    const found = gun.getObjectByName(name);
    if (!found) throw new Error(`The gun's file has no part "${name}"`);
    return found;
  };
  const mag = part('magazine');
  const hammer = gun.getObjectByName('hammer');
  const slide = part(parts.slide); // what moves in the ejection port on every shot
  const chargingHandle = parts.chargingHandle ? part(parts.chargingHandle) : null; // moves only when a hand pulls it
  const muzzle = anchor(gun, ...parts.muzzleM);
  const ejection = anchor(gun, ...parts.ejectionM);
  const stuckCasing = barrel(gun, 0.005, 0.035, colours.brass, ...parts.stuckCasingM);
  stuckCasing.visible = false;

  const round = anchor(gun, ...parts.round.atM);
  const { radiusM, caseM, bulletM } = parts.round;
  barrel(round, radiusM, caseM, colours.brass, 0, 0, -caseM / 2);
  barrel(round, radiusM * 0.75, bulletM, colours.copper, 0, 0, -caseM - bulletM / 2).geometry = new THREE.CylinderGeometry(radiusM * 0.75, radiusM * 0.25, bulletM, 12);
  slide.attach(round);

  // The clips are made for eyes at 0, 0, 0. The root sits where they hold the gun, so kicks and sway turn it round there.
  arms.clips.mix('hold', 0, 1);
  arms.root.updateMatrixWorld(true);
  const heldAt = arms.gunHand.getWorldPosition(new THREE.Vector3());
  const root = new THREE.Group();
  const atEyes = anchor(root, -heldAt.x, -heldAt.y, -heldAt.z);
  atEyes.add(arms.root, gun);
  return {
    root, mag, slide, muzzle, ejection, stuckCasing, round, hammer,
    real: {
      arms, gun, atEyes, chargingHandle, handleZ: chargingHandle?.position.z ?? 0,
      clips: new ClipPlayer(gun, file.animations),
      onMagazine: anchor(mag, 0, 0, 0),
      onSlide: anchor(gun, 0, 0, 0),
      rounds: [part('rounds0'), part('rounds1'), part('rounds2')],
    },
    rest: { x: heldAt.x, y: heldAt.y, z: heldAt.z, ...noRotation },
    aimed: { x: heldAt.x - aimLeftM[id], y: heldAt.y, z: heldAt.z }, // the aim clip brings the sights to the eye
    base: { magX: mag.position.x, magY: mag.position.y, magZ: mag.position.z, slideZ: slide.position.z },
  };
}

/** In the arms' file the pistol's clips have the rifle's names with this in front. */
const pistolClipPrefix = 'pistol-';
const suppressor = { radiusM: 0.0125, lengthM: 0.14, heightM: 0.123, fromM: -0.185 } as const;

const isPistol = (clip: THREE.AnimationClip): boolean => clip.name.startsWith(pistolClipPrefix);
const pistolClipsOf = (arms: ViewFile): THREE.AnimationClip[] =>
  arms.animations.filter(isPistol).map((clip) => new THREE.AnimationClip(clip.name.slice(pistolClipPrefix.length), clip.duration, clip.tracks));

function buildGuns({ arms, rifle, pistol }: ViewFiles): { rifle: WeaponModel; pistol: WeaponModel } {
  const pistolArms = cloneSkinned(arms.scene); // each gun has its own arms, in the open pose of the file
  const { radiusM, lengthM, heightM, fromM } = suppressor; // the P9 always has one
  barrel(pistol.scene, radiusM, lengthM, colours.suppressor, 0, heightM, fromM - lengthM / 2);
  const pistolModel = buildGun('pistol', pistolArms, pistolClipsOf(arms), pistol, {
    slide: 'slide', muzzleM: [0, heightM, fromM - lengthM], ejectionM: [0.013, 0.128, -0.09], stuckCasingM: [0.004, 0.138, -0.077],
    round: { atM: [0, 0.123, -0.075], radiusM: 0.0055, caseM: 0.02, bulletM: 0.01 },
  });
  pistolModel.stuckCasing!.rotation.x = Math.PI / 2 + 1; // standing up in the port, and going along with the slide
  pistolModel.stuckCasing!.scale.setScalar(0.65); // shorter than a rifle's
  pistolModel.slide!.attach(pistolModel.stuckCasing!);
  const rifleModel = buildGun('rifle', arms.scene, arms.animations.filter((clip) => !isPistol(clip)), rifle, {
    slide: 'bolt', chargingHandle: 'handle', muzzleM: [0, 0.153, -0.62], ejectionM: [0.025, 0.16, -0.15], stuckCasingM: [0.02, 0.167, -0.157],
    round: { atM: [0.004, 0.169, -0.222], radiusM: 0.005, caseM: 0.04, bulletM: 0.016 },
  });
  rifleModel.stuckCasing!.rotation.z = -0.8; // caught by the bolt, its back end sticking out
  return { rifle: rifleModel, pistol: pistolModel };
}

/** The knife in Rook's hands. Must be built before the guns: they pose the arms this copies. */
function buildKnife({ arms: armsFile, knife: file }: ViewFiles): WeaponModel {
  const armsRoot = cloneSkinned(armsFile.scene);
  const arms = new Arms(armsRoot, pistolClipsOf(armsFile)); // the pistol's hold has the shoulders and the fingers round a grip
  const part = (name: string): THREE.Object3D => {
    const found = file.scene.getObjectByName(name);
    if (!found) throw new Error(`The knife's file has no part "${name}"`);
    return found;
  };
  const [left, right, knife] = [part('left'), part('right'), part('knife')];
  right.add(knife);
  knife.position.set(...knifeGrip.atM);
  // The file's knife points along -z with its edge down; `handTurn` gives the turn for +y and +z.
  const pointsUp = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  knife.quaternion.copy(handTurn(new THREE.Vector3(...knifeGrip.tip), new THREE.Vector3(...knifeGrip.edge))).multiply(pointsUp);

  // The index finger is on the pistol's trigger; round the knife it closes like the middle one.
  const curl = ['01', '02', '03'].map((joint) => ['index', 'middle'].map((finger) => armsRoot.getObjectByName(`${finger}_${joint}_r`)!));
  const rightFingers: THREE.Object3D[] = [];
  armsRoot.traverse((bone) => /^(thumb|index|middle|ring|pinky)_\d+_r$/.test(bone.name) && rightFingers.push(bone));
  const openFingers = rightFingers.map((bone) => bone.quaternion.clone());
  const open = curl.map((pair) => pair.map((bone) => bone.quaternion.clone()));
  arms.clips.mix('hold', 0, 1);
  const closed = curl.map(([, middle], i) => open[i][0].clone().multiply(open[i][1].clone().invert()).multiply(middle.quaternion));
  arms.clips.set('fist', curl.map(([index], i) => ({ target: index, turn: closed[i] })));

  // The hand lets go of the knife in its inspect: the fingers as the file has them.
  arms.clips.set('open', rightFingers.map((bone, i) => ({ target: bone, turn: openFingers[i] })));

  const clips = new ClipPlayer(file.scene, file.animations);
  clips.mix('idle', 0, 1);
  const root = new THREE.Group();
  const atEyes = anchor(root, 0, 0, 0);
  const handsAt = (hand: THREE.Object3D, atM: readonly [number, number, number]) => anchor(atEyes, ...atM).add(hand);
  handsAt(left, knifeHandsAtM.left);
  handsAt(right, knifeHandsAtM.right);
  atEyes.add(arms.root);
  root.updateMatrixWorld(true);
  const heldAt = right.getWorldPosition(new THREE.Vector3()); // kicks and sway turn it round here, like the guns
  atEyes.position.copy(heldAt).negate();
  return {
    root, mag: null, slide: null, muzzle: null, ejection: null, stuckCasing: null, round: null,
    knifeHands: { arms, atEyes, clips, left, right, knife },
    rest: { x: heldAt.x, y: heldAt.y, z: heldAt.z, ...noRotation },
    aimed: { x: heldAt.x, y: heldAt.y, z: heldAt.z },
    base: { magX: 0, magY: 0, magZ: 0, slideZ: 0 },
  };
}

/** Finger shapes for the left hand; every weapon's arms get them. */
function addLeftFingers(arms: Record<WeaponId, Arms>, shapes: { name: string; turns: ReadonlyMap<string, THREE.Quaternion> }[]): void {
  for (const { root, clips } of Object.values(arms)) {
    for (const { name, turns } of shapes) clips.set(name, [...turns].map(([bone, turn]) => ({ target: root.getObjectByName(bone)!, turn })));
  }
}

function leftFingersOf(root: THREE.Object3D, bones = /^(thumb|index|middle|ring|pinky)(Knuckle|_\d+)_l$/): Map<string, THREE.Quaternion> {
  const turns = new Map<string, THREE.Quaternion>();
  root.traverse(({ name, quaternion }) => bones.test(name) && turns.set(name, quaternion.clone()));
  return turns;
}

export function buildModels(files: ViewFiles): Record<WeaponId, WeaponModel> {
  const open = leftFingersOf(files.arms.scene); // before the guns pose them
  const models = { knife: buildKnife(files), ...buildGuns(files) };
  const arms = { rifle: models.rifle.real!.arms, pistol: models.pistol.real!.arms, knife: models.knife.knifeHands!.arms };
  const roundHandguard = leftFingersOf(arms.rifle.root);
  addLeftFingers(arms, [
    { name: 'openLeft', turns: open },
    { name: 'roundGrenade', turns: roundHandguard },
    { name: 'roundInjector', turns: new Map([...roundHandguard, ...leftFingersOf(arms.pistol.root, /_\d+_l$/)]) }, // closed further, the thumb on top
  ]);
  return models;
}
