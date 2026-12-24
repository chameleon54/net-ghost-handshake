import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { rifleGrips } from '../../config/hands';
import { attachSharedTextures } from '../../level/models';
import type { WeaponId } from '../events';
import { Arms, gripPoint } from './arms';
import { ClipPlayer } from './clips';

// The weapons. The rifle is a model from a file, held by Rook's real hands (7c.1); the others are still simple boxes and
// cylinders made in code, held by plain gloved blocks, until their own milestones (7c.4 to 7c.6).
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
  /** Follows the hand that pulls it, not the shots. */
  chargingHandle: THREE.Object3D;
  handleZ: number;
  /** Where the left hand goes when code moves it (`src/config/hands.ts`). */
  grips: Record<keyof typeof rifleGrips, THREE.Object3D>;
  /** Where the left hand has the magazine while it is lifted to the eyes: taken from the clip each frame. */
  onMagazine: THREE.Object3D;
  /** The magazine with no round showing, one, and two (all it ever shows from above). */
  rounds: readonly THREE.Object3D[];
}

export interface WeaponModel {
  root: THREE.Group;
  /** Moves down and away in a reload. Null for the knife. */
  mag: THREE.Object3D | null;
  /** The slide (pistol) or charging handle (rifle) that cycles on a shot. Null for the knife. */
  slide: THREE.Object3D | null;
  /** Real hands and a gun moved by clips. Only the rifle has them so far. */
  real?: RealHands;
  /** The block hand that dips out of frame to fetch a magazine. Null for the knife, and for a gun held by real hands. */
  handOff: THREE.Object3D | null;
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
  base: { magX: number; magY: number; magZ: number; slideZ: number; handOff: THREE.Vector3 };
}

const colours = {
  metal: 0x2f343a,
  dark: 0x23272b,
  magazine: 0x3a4047,
  suppressor: 0x15181b,
  glove: 0x14171a,
  blade: 0xc5ced6,
  handle: 0x2a2d31,
  sight: 0x0f1113,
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

/** The files of the hands and the rifle (7c.1b, made by scripts/view-assets.mjs). */
const viewUrls = import.meta.glob<string>('../../assets/viewmodel/*.glb', { query: '?url', import: 'default', eager: true });

/** A loaded file: what it shows and its clips. */
export interface ViewFile {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

export interface ViewFiles {
  arms: ViewFile;
  rifle: ViewFile;
}

/** Loads the arms and the rifle; done before the first frame. */
export async function loadViewFiles(): Promise<ViewFiles> {
  const load = async (name: string): Promise<ViewFile> => {
    const { scene, animations } = await new GLTFLoader().loadAsync(viewUrls[`../../assets/viewmodel/${name}.glb`]);
    attachSharedTextures(scene);
    return { scene, animations };
  };
  const [arms, rifle] = await Promise.all([load('view-arms'), load('view-rifle')]);
  return { arms, rifle };
}

function buildRifle(files: ViewFiles): WeaponModel {
  const arms = new Arms(files.arms.scene, files.arms.animations);
  const gun = files.rifle.scene;
  const part = (name: string): THREE.Object3D => {
    const found = gun.getObjectByName(name);
    if (!found) throw new Error(`The rifle's file has no part "${name}"`);
    return found;
  };
  const mag = part('magazine');
  const slide = part('bolt'); // what moves in the ejection port on every shot
  const chargingHandle = part('handle'); // moves only when a hand pulls it
  const muzzle = anchor(gun, 0, 0.153, -0.62);
  const ejection = anchor(gun, 0.025, 0.16, -0.15);
  const stuckCasing = box(gun, 0.012, 0.01, 0.035, colours.brass, 0.026, 0.163, -0.15);
  stuckCasing.visible = false;

  // The clips are made for eyes at 0, 0, 0. The root sits where they hold the gun, so kicks and sway turn it round there.
  arms.clips.mix('hold', 0, 1);
  arms.root.updateMatrixWorld(true);
  const heldAt = arms.gunHand.getWorldPosition(new THREE.Vector3());
  const root = new THREE.Group();
  const atEyes = anchor(root, -heldAt.x, -heldAt.y, -heldAt.z);
  atEyes.add(arms.root, gun);
  return {
    root, mag, slide, handOff: null, muzzle, ejection, stuckCasing, held: null,
    real: {
      arms, gun, atEyes, chargingHandle, handleZ: chargingHandle.position.z,
      clips: new ClipPlayer(gun, files.rifle.animations),
      grips: { handle: gripPoint(chargingHandle, rifleGrips.handle) },
      onMagazine: anchor(mag, 0, 0, 0),
      rounds: [part('rounds0'), part('rounds1'), part('rounds2')],
    },
    rest: { x: heldAt.x, y: heldAt.y, z: heldAt.z, ...noRotation },
    aimed: { x: heldAt.x, y: heldAt.y, z: heldAt.z }, // the aim clip brings the sights to the eye
    base: { magX: mag.position.x, magY: mag.position.y, magZ: mag.position.z, slideZ: slide.position.z, handOff: new THREE.Vector3() },
  };
}

function buildPistol(): WeaponModel {
  const root = new THREE.Group();
  box(root, 0.026, 0.05, 0.15, colours.metal, 0, 0, 0); // frame
  const slide = box(root, 0.03, 0.035, 0.17, colours.dark, 0, 0.04, -0.005); // slide
  barrel(root, 0.017, 0.14, colours.suppressor, 0, 0.04, -0.155); // suppressor, always fitted
  box(root, 0.028, 0.085, 0.045, colours.metal, 0, -0.065, 0.055, 0.15); // grip
  box(root, 0.008, 0.02, 0.015, colours.sight, 0, -0.025, 0.0); // trigger
  box(root, 0.008, 0.015, 0.008, colours.sight, 0, 0.065, -0.08); // front sight
  box(root, 0.02, 0.012, 0.012, colours.sight, 0, 0.065, 0.07); // rear sight
  const mag = box(root, 0.022, 0.075, 0.034, colours.magazine, 0, -0.1, 0.057);
  const handStrong = anchor(root, 0, -0.075, 0.065);
  box(handStrong, 0.045, 0.06, 0.07, colours.glove, 0, 0, 0);
  const handOff = anchor(root, -0.012, -0.1, 0.05);
  box(handOff, 0.05, 0.05, 0.06, colours.glove, 0, 0, 0);
  const muzzle = anchor(root, 0, 0.04, -0.23);
  const ejection = anchor(root, 0.016, 0.04, 0.0); // the slide's ejection port
  const stuckCasing = box(root, 0.02, 0.012, 0.03, colours.brass, 0.03, 0.05, 0.0);
  stuckCasing.visible = false;
  return {
    root, mag, slide, handOff, muzzle, ejection, stuckCasing, held: null,
    rest: { x: 0.13, y: -0.17, z: -0.33, ...noRotation },
    aimed: { x: 0, y: -0.075, z: -0.33 },
    base: { magX: mag.position.x, magY: mag.position.y, magZ: mag.position.z, slideZ: slide.position.z, handOff: handOff.position.clone() },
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
    root, mag: null, slide: null, handOff: null, muzzle: null, ejection: null, stuckCasing: null, held: null,
    // Held blade-up and angled across, ready to swing.
    rest: { x: 0.14, y: -0.17, z: -0.36, pitchRad: 0.6, yawRad: 0.3, rollRad: -0.2 },
    aimed: { x: 0.14, y: -0.17, z: -0.36 },
    base: { magX: 0, magY: 0, magZ: 0, slideZ: 0, handOff: new THREE.Vector3() },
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
    root, mag: null, slide: null, handOff: null, muzzle: null, ejection: null, stuckCasing: null, held,
    rest: { x: 0.14, y: -0.16, z: -0.32, ...noRotation },
    aimed: { x: 0.14, y: -0.16, z: -0.32 },
    base: { magX: 0, magY: 0, magZ: 0, slideZ: 0, handOff: new THREE.Vector3() },
  };
}

export function buildModels(files: ViewFiles): Record<ViewWeapon, WeaponModel> {
  return { rifle: buildRifle(files), pistol: buildPistol(), knife: buildKnife(), grenade: buildGrenade() };
}
