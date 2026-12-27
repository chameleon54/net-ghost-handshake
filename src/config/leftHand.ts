import type { WeaponId } from '../weapons/events';
import type { Key } from '../weapons/viewmodel/timeline';
import { grenadeThrow, grenadeThrowSec } from './hands';

// What the left hand does by itself while the right one keeps the weapon (7c.6, decision 325): throwing a grenade and using a heal.
// Made in code: a path of keys for the palm, and where the weapon is thrown to meanwhile (springs take it there, as in the inspects).

type Vec = readonly [number, number, number];

/** A moment of the palm's path. Between keys it moves smoothly and never past them; two keys the same hold it still. */
export interface HandKey {
  sec: number;
  /** Where the palm is, from the eyes (x right, y up, z toward the player); with `on` 1, from a place on the right arm instead. */
  at: Vec;
  on?: 0 | 1;
  /** Where the fingers point and the palm faces. */
  fingers: Vec;
  palm: Vec;
}

export interface HandAction {
  lengthSec: number;
  path: readonly HandKey[];
  /** The hand leaves the weapon in this time, and from `backFromSec` on it goes back to it. */
  leaveSec: number;
  backFromSec: number;
  /** What it holds is taken out of a pouch here, below the picture. */
  takenSec: number;
  /** Where the weapon goes. */
  weapon: Record<WeaponId, readonly Key[]>;
}

const weaponAt = (t: number, x: number, y: number, z: number, pitchRad: number, yawRad: number, rollRad: number): Key => ({ t, x, y, z, pitchRad, yawRad, rollRad });
const { windupSec, throwSec } = grenadeThrow;
const releaseSec = windupSec + throwSec;
const thumbUp = { fingers: [0.5, 0.1, -0.85], palm: [0.85, 0.1, 0.5] } as const;
const atPin = { at: [-0.04, -0.035, 0], on: 1, fingers: [0.75, 0.2, -0.6], palm: [0.6, 0.1, 0.8] } as const;
const armBack = { at: [-0.2, -0.05, -0.36], fingers: [0.1, 0.95, 0.2], palm: [0.8, 0.05, -0.55] } as const;

/** The grenade: up to the gun hand, whose finger pulls the pin; back; through; and down out of the picture. `on` is that finger's tip. */
export const throwAction: HandAction = {
  lengthSec: grenadeThrowSec,
  leaveSec: 0.1,
  backFromSec: 0.72,
  takenSec: 0.1,
  path: [
    { sec: 0, at: [-0.06, -0.3, -0.32], ...thumbUp },
    { sec: 0.12, at: [-0.08, -0.32, -0.3], ...thumbUp },
    { sec: 0.23, ...atPin },
    { sec: 0.28, ...atPin },
    { sec: 0.36, at: [-0.21, -0.04, -0.34], fingers: [0.3, 0.8, -0.2], palm: [0.85, 0, -0.3] },
    { sec: windupSec, ...armBack },
    { sec: releaseSec, at: [-0.04, 0.02, -0.52], fingers: [0.15, 0.5, -0.85], palm: [0.1, -0.85, -0.5] },
    { sec: 0.58, at: [0.03, -0.1, -0.52], fingers: [0.35, -0.5, -0.8], palm: [0.1, -0.85, 0.5] },
    { sec: 0.74, at: [-0.02, -0.3, -0.38], fingers: [0.35, -0.3, -0.85], palm: [0.4, -0.4, 0.5] },
    { sec: grenadeThrowSec, at: [-0.02, -0.28, -0.4], ...thumbUp },
  ],
  weapon: {
    rifle: [weaponAt(0, 0.02, -0.02, -0.02, 0.05, 0.1, -0.2), weaponAt(0.12, 0.02, 0.05, -0.1, 0.25, 0.15, -0.35), weaponAt(0.28, 0.05, -0.02, 0, 0.1, -0.1, 0.15), weaponAt(windupSec + 0.001, 0.06, -0.07, 0.04, -0.12, 0.25, -0.25), weaponAt(0.7, 0, 0, 0, 0, 0, 0)],
    pistol: [weaponAt(0, 0.02, -0.02, 0, 0.05, 0.1, -0.2), weaponAt(0.12, 0.02, 0.05, -0.02, 0.35, 0.2, -0.35), weaponAt(0.28, 0.06, 0, 0, 0.15, -0.1, 0.15), weaponAt(windupSec + 0.001, 0.07, -0.05, 0.05, -0.12, 0.25, -0.25), weaponAt(0.7, 0, 0, 0, 0, 0, 0)],
    knife: [weaponAt(0, 0, -0.02, 0, 0, 0.1, -0.1), weaponAt(0.12, -0.13, 0.03, 0, 0.1, 0.3, 0.2), weaponAt(0.28, 0.02, 0, 0, 0, -0.1, 0), weaponAt(windupSec + 0.001, 0.04, -0.05, 0.05, 0, 0.2, 0.1), weaponAt(0.7, 0, 0, 0, 0, 0, 0)],
  },
};
/** The pin is out: it stays with the finger that pulled it. */
export const pinPulledSec = 0.29;

const jab = { at: [-0.012, 0.066, -0.012], on: 1, fingers: [0.8, 0, -0.6], palm: [0.6, 0, 0.8] } as const;
/** The injector: up, the thumb flicks its cap off, into the forearm of the gun arm, held there, out and dropped. `on` is that forearm. */
export const healAction: HandAction = {
  lengthSec: 1, // stretched to `healUseSec` (health.ts)
  leaveSec: 0.1,
  backFromSec: 0.84,
  takenSec: 0.1,
  path: [
    { sec: 0, at: [-0.08, -0.32, -0.3], ...thumbUp },
    { sec: 0.12, at: [-0.1, -0.32, -0.3], ...thumbUp },
    { sec: 0.26, at: [-0.11, -0.05, -0.36], fingers: [0.75, 0.15, -0.6], palm: [0.6, 0.1, 0.8] },
    { sec: 0.36, at: [-0.1, -0.03, -0.36], fingers: [0.75, 0.1, -0.6], palm: [0.6, 0.1, 0.8] },
    { sec: 0.42, at: [-0.02, 0.05, -0.36], fingers: [0.8, 0, -0.6], palm: [0.6, 0, 0.8] },
    { sec: 0.48, ...jab },
    { sec: 0.74, ...jab },
    { sec: 0.8, at: [-0.08, 0, -0.34], fingers: [0.7, 0.2, -0.6], palm: [0.6, 0.1, 0.7] },
    { sec: 0.9, at: [-0.12, -0.3, -0.32], fingers: [0.6, 0, -0.7], palm: [0.7, 0, 0.6] },
    { sec: 1, at: [-0.06, -0.28, -0.36], ...thumbUp },
  ],
  weapon: {
    rifle: [weaponAt(0, 0, -0.03, 0, -0.05, 0.1, -0.15), weaponAt(0.1, -0.05, 0.05, -0.27, 0.1, 0.85, 0.8), weaponAt(0.78, 0, 0, 0, 0, 0, 0)],
    pistol: [weaponAt(0, 0, -0.03, 0, -0.05, 0.1, -0.15), weaponAt(0.1, -0.06, 0.04, -0.1, 0.1, 0.9, 0.4), weaponAt(0.78, 0, 0, 0, 0, 0, 0)],
    knife: [weaponAt(0, 0, -0.03, 0, -0.05, 0.1, -0.15), weaponAt(0.1, -0.24, 0.05, -0.08, 0.1, 0.6, 0.1), weaponAt(0.78, 0, 0, 0, 0, 0, 0)],
  },
};
export const capFlickedSec = 0.34;
/** The dose goes in while it is held here, and it is let go at `droppedSec`. */
export const healJabSec = 0.48;
export const injectorDroppedSec = 0.82;

/**
 * Going over or up a ledge (Space): the left hand goes to its edge and stays there while he moves past. It is put on the line from the
 * eyes to the real place, no further away than the arm is long, so on the screen it is on the edge.
 */
export const ledgeHand = {
  /** To the left of where he goes over: the first of these with something under it. */
  leftM: [0.24, 0.16, 0.08, 0],
  /** The hand comes from the weapon in this time and is back on it by the end of the move, which takes it this long. */
  reachSec: 0.09,
  backSec: 0.17,
  /** How far from the eyes the hand may be. */
  nearestM: 0.34,
  farthestM: 0.5,
  /** A low edge soon is under the picture: the hand stays at its rim (as slopes from straight ahead: down, left, right). */
  lowestSlope: -0.42,
  leftSlope: -0.5,
  rightSlope: 0.1,
  /** From here on it no longer keeps to the lower rim: he pushes himself past, and it sinks out of the picture with the edge. */
  pushedPastSec: 0.2,
  sinkSec: 0.16,
  sunkSlope: -0.95,
  /** Turned further than this from the way he goes, or looking up further, his wrist would twist: the hand lets go. */
  letGoTurnDeg: 45,
  letGoUpDeg: 30,
  /** The palm is this far above what it lies on. */
  liftM: 0.02,
} as const;
const outOfTheWay = { rifle: weaponAt(0, 0.06, -0.05, 0.03, 0.12, -0.12, -0.45), pistol: weaponAt(0, 0.05, -0.03, 0.04, 0.3, -0.05, -0.4), knife: weaponAt(0, 0.03, -0.03, 0.04, 0.15, 0.1, -0.3) } as const;
const pulledUp = { rifle: weaponAt(0, 0.05, -0.02, 0.05, 0.6, -0.1, -0.35), pistol: weaponAt(0, 0.05, 0, 0.06, 0.7, 0, -0.3), knife: weaponAt(0, 0.03, 0, 0.05, 0.4, 0.15, -0.25) } as const;
/** Where the weapon goes meanwhile: over to the side in a vault, up in a climb. */
export const ledgeWeapon: Record<'vault' | 'climb', Record<WeaponId, Key>> = { vault: outOfTheWay, climb: pulledUp };
/** The hand slaps onto the edge. */
export const ledgeJolt = { backM: 0.008, pitchRad: -0.07, rollRad: 0.08 } as const;

/** How the grenade and the injector lie in the palm (+z is out of the palm), and which weapon's clip has the fingers for them. */
export const heldAtM = { grenade: [0, 0.01, 0.036], injector: [0, 0.01, 0.022] } as const;

/** The left arm while it is by itself, from the eyes: its shoulder, and to which side its elbow points. */
export const leftArm = { shoulderM: [-0.2, -0.26, -0.02], elbow: [-0.5, -0.8, 0.2] } as const;

/** Where on the forearm of the gun arm the injector goes in: a share of the way from the elbow to the wrist. */
export const jabAtShare = 0.55;

/** Hits that shake the weapon: the pin comes out, the jab. */
export const pinJolt = { backM: 0.006, pitchRad: 0.05, rollRad: 0.09 } as const;
export const jabJolt = { backM: 0.01, pitchRad: -0.09, rollRad: 0.05 } as const;

/** The hand with a cooking grenade trembles, more and more: this much when the fuse is nearly out. */
export const cookTremble = { offM: 0.006, turnRad: 0.07, atStartShare: 0.12, wavesPerSec: [9.7, 13.3, 11.1] } as const;

/** What is dropped or flies off, and how: speed (m/s), spin (rad/s), and how long it is drawn. */
export const looseParts = {
  pin: { mps: [0.35, -0.1, -0.1], spin: [9, 4, 14], sec: 0.6 },
  lever: { mps: [-0.5, 1.5, 0.35], spin: [22, 5, 9], sec: 0.8 },
  cap: { mps: [-0.5, 1.1, -0.35], spin: [18, 4, 12], sec: 0.8 },
  injector: { mps: [-0.35, 0.25, -0.1], spin: [3, 2, 9], sec: 0.7 },
} as const;
