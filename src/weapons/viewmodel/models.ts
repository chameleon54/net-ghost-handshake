import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { aimLeftM } from '../../config/hands';
import { attachSharedTextures } from '../../level/models';
import type { GunId, WeaponId } from '../events';
import { Arms } from './arms';
import { ClipPlayer } from './clips';

// The weapons. The guns are models from files, held by Rook's real hands (7c.1, 7c.4); the others are still simple boxes and
// cylinders made in code, held by plain gloved blocks, until their own milestones (7c.5 and 7c.6).
// Each gun is separate pieces so the animation can move them. Local space: forward is -z, up is +y, right is +x,
// with the origin in the middle of the receiver (rifle), frame (pistol) or handle (knife). Sizes are in metres.

/** What the viewmodel can show: a weapon in hand, or the grenade being thrown. */
export type ViewWeapon = WeaponId | 'grenade';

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

export interface WeaponModel {
  root: THREE.Group;
  /** Null for the knife. */
  mag: THREE.Object3D | null;
  /** The slide (pistol) or bolt (rifle) that cycles on a shot. Null for the knife. */
  slide: THREE.Object3D | null;
  /** Real hands and a gun moved by clips. */
  real?: RealHands;
  /** The part that leaves the hand when thrown (the grenade). Null for weapons. */
  held: THREE.Object3D | null;
  /** Where tracers start. Null for the knife. */
  muzzle: THREE.Object3D | null;
  /** Where spent casings leave the gun. Null for the knife. */
  ejection: THREE.Object3D | null;
  /** A brass casing sticking out of the port, shown while the gun is jammed. Null for the knife. */
  stuckCasing: THREE.Object3D | null;
  /** Where the root sits in the camera's space when hanging at rest, and when fully aimed. */
  rest: { x: number; y: number; z: number; pitchRad: number; yawRad: number; rollRad: number };
  aimed: { x: number; y: number; z: number };
  /** The parts' rest places, so the pose can be added to them. */
  base: { magX: number; magY: number; magZ: number; slideZ: number };
}

const colours = {
  metal: 0x2f343a,
  dark: 0x23272b,
  suppressor: 0x15181b,
  glove: 0x14171a,
  blade: 0xc5ced6,
  handle: 0x2a2d31,
  brass: 0xc9a227,
  grenade: 0x3d4a2c,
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

/** A box of the given size (width, height, length) centred at x, y, z inside `parent`. */
function box(parent: THREE.Object3D, w: number, h: number, l: number, colour: number, x: number, y: number, z: number, pitchRad = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), material(colour));
  mesh.position.set(x, y, z);
  mesh.rotation.x = pitchRad;
  parent.add(mesh);
  return mesh;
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

/** The files of the hands and the guns (made by scripts/view-assets.mjs). */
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
}

/** Loads the arms and the guns; done before the first frame. */
export async function loadViewFiles(): Promise<ViewFiles> {
  const load = async (name: string): Promise<ViewFile> => {
    const { scene, animations } = await new GLTFLoader().loadAsync(viewUrls[`../../assets/viewmodel/${name}.glb`]);
    attachSharedTextures(scene);
    return { scene, animations };
  };
  const [arms, rifle, pistol] = await Promise.all([load('view-arms'), load('view-rifle'), load('view-pistol')]);
  return { arms, rifle, pistol };
}

/** Where things are on a gun that its file does not say. */
interface GunParts {
  slide: string;
  chargingHandle?: string;
  muzzleM: readonly [number, number, number];
  ejectionM: readonly [number, number, number];
  stuckCasingM: readonly [number, number, number];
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
  const slide = part(parts.slide); // what moves in the ejection port on every shot
  const chargingHandle = parts.chargingHandle ? part(parts.chargingHandle) : null; // moves only when a hand pulls it
  const muzzle = anchor(gun, ...parts.muzzleM);
  const ejection = anchor(gun, ...parts.ejectionM);
  const stuckCasing = box(gun, 0.012, 0.01, 0.035, colours.brass, ...parts.stuckCasingM);
  stuckCasing.visible = false;

  // The clips are made for eyes at 0, 0, 0. The root sits where they hold the gun, so kicks and sway turn it round there.
  arms.clips.mix('hold', 0, 1);
  arms.root.updateMatrixWorld(true);
  const heldAt = arms.gunHand.getWorldPosition(new THREE.Vector3());
  const root = new THREE.Group();
  const atEyes = anchor(root, -heldAt.x, -heldAt.y, -heldAt.z);
  atEyes.add(arms.root, gun);
  return {
    root, mag, slide, muzzle, ejection, stuckCasing, held: null,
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
/** The left hand's fingers. */
const leftFingers = /^(thumb|index|middle|ring|pinky).*_l\.quaternion$/;
const suppressor = { radiusM: 0.0125, lengthM: 0.14, heightM: 0.123, fromM: -0.185 } as const;

function buildGuns({ arms, rifle, pistol }: ViewFiles): { rifle: WeaponModel; pistol: WeaponModel } {
  const isPistol = (clip: THREE.AnimationClip) => clip.name.startsWith(pistolClipPrefix);
  const pistolClips = arms.animations.filter(isPistol).map((clip) => new THREE.AnimationClip(clip.name.slice(pistolClipPrefix.length), clip.duration, clip.tracks));
  // No clip pulls the pistol's slide: the fingers take the shape they have on the rifle's charging handle (7c.4).
  const rifleReload = arms.animations.find((clip) => clip.name === 'reload')!;
  pistolClips.push(new THREE.AnimationClip('slideGrip', rifleReload.duration, rifleReload.tracks.filter((track) => leftFingers.test(track.name))));
  const pistolArms = cloneSkinned(arms.scene); // each gun has its own arms, in the open pose of the file
  const { radiusM, lengthM, heightM, fromM } = suppressor; // the P9 always has one
  barrel(pistol.scene, radiusM, lengthM, colours.suppressor, 0, heightM, fromM - lengthM / 2);
  const pistolModel = buildGun('pistol', pistolArms, pistolClips, pistol, {
    slide: 'slide', muzzleM: [0, heightM, fromM - lengthM], ejectionM: [0.013, 0.128, -0.09], stuckCasingM: [0.004, 0.138, -0.077],
  });
  pistolModel.stuckCasing!.rotation.x = 1; // standing up in the port, and going along with the slide
  pistolModel.stuckCasing!.scale.setScalar(0.65); // shorter than a rifle's
  pistolModel.slide!.attach(pistolModel.stuckCasing!);
  return {
    rifle: buildGun('rifle', arms.scene, arms.animations.filter((clip) => !isPistol(clip)), rifle, {
      slide: 'bolt', chargingHandle: 'handle', muzzleM: [0, 0.153, -0.62], ejectionM: [0.025, 0.16, -0.15], stuckCasingM: [0.026, 0.163, -0.15],
    }),
    pistol: pistolModel,
  };
}

function buildKnife(): WeaponModel {
  const root = new THREE.Group();
  box(root, 0.02, 0.022, 0.11, colours.handle, 0, 0, 0.04); // handle
  box(root, 0.03, 0.035, 0.012, colours.dark, 0, 0, -0.015); // guard
  box(root, 0.006, 0.032, 0.16, colours.blade, 0, 0, -0.1); // blade
  const handStrong = anchor(root, 0, -0.012, 0.05);
  box(handStrong, 0.04, 0.045, 0.06, colours.glove, 0, 0, 0);
  return {
    root, mag: null, slide: null, muzzle: null, ejection: null, stuckCasing: null, held: null,
    // Held blade-up and angled across, ready to swing.
    rest: { x: 0.14, y: -0.17, z: -0.36, pitchRad: 0.6, yawRad: 0.3, rollRad: -0.2 },
    aimed: { x: 0.14, y: -0.17, z: -0.36 },
    base: { magX: 0, magY: 0, magZ: 0, slideZ: 0 },
  };
}

function buildGrenade(): WeaponModel {
  const root = new THREE.Group();
  const held = new THREE.Group(); // the grenade itself: it leaves the hand when thrown
  root.add(held);
  held.add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 14, 10), material(colours.grenade)));
  box(held, 0.012, 0.05, 0.018, colours.metal, 0.03, 0.02, 0); // the lever
  box(held, 0.014, 0.014, 0.02, colours.brass, 0, 0.04, 0); // the fuse
  const handStrong = anchor(root, 0, -0.05, 0.01);
  box(handStrong, 0.055, 0.07, 0.07, colours.glove, 0, 0, 0);
  return {
    root, mag: null, slide: null, muzzle: null, ejection: null, stuckCasing: null, held,
    rest: { x: 0.14, y: -0.16, z: -0.32, ...noRotation },
    aimed: { x: 0.14, y: -0.16, z: -0.32 },
    base: { magX: 0, magY: 0, magZ: 0, slideZ: 0 },
  };
}

export function buildModels(files: ViewFiles): Record<ViewWeapon, WeaponModel> {
  return { ...buildGuns(files), knife: buildKnife(), grenade: buildGrenade() };
}
