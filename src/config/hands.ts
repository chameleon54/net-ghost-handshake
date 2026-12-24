// Rook's hands on the rifle (7c.1 and 7c.1b, decisions 314 and 315). The hold, the aim and the reload are finished clips; checking
// the magazine and clearing a jam use parts of the reload clip (7c.3), and inspecting moves the left hand by code to the grip below.

export type Vec = readonly [number, number, number];

/** How a hand is closed, in degrees from the model's open hand. Each finger: how far its first joint bends, then the others. */
export interface FingerPose {
  index: readonly [number, number];
  middle: readonly [number, number];
  ring: readonly [number, number];
  pinky: readonly [number, number];
  /** Thumb: swung under the palm, spread away from the fingers (minus: laid against them), and bent. */
  thumb: readonly [number, number, number];
}

/** One way to hold one part of a gun. In the gun's own space: x right, y up, z toward the player. */
export interface Grip {
  /** The middle of the palm. */
  atM: Vec;
  /** Which way the straight fingers would point, and which way the palm faces. */
  fingers: Vec;
  palm: Vec;
  pose: FingerPose;
  /** How far the hand swings out half way there, so it goes round the gun and not through it. */
  swingM: Vec;
}

export const rifleGrips = {
  /** The left hand at the charging handle, behind the rear sight. */
  handle: {
    atM: [-0.055, 0.18, -0.03],
    fingers: [0.5, 0.2, -0.9],
    palm: [1, 0, 0.5],
    pose: { index: [55, 60], middle: [70, 80], ring: [75, 85], pinky: [75, 85], thumb: [30, 0, 20] },
    swingM: [-0.1, 0, 0],
  },
} as const satisfies Record<string, Grip>;

/** The aim clip's front sight sits this far under the middle of the screen, where bullets go; the aim is turned up by it. */
export const rifleAimUpDeg = 1.12;

/** The arm is never quite straight: past this share of its length the shoulder follows the hand instead. */
export const longestReachShare = 0.96;

/** Standing, walking and running with the rifle (7c.2). The loops follow the footsteps, not their own speed (decision 317). */
export const rifleLoops = {
  /** How fast one gives way to another: standing up, stopping, breaking into a run. */
  changePerSec: 10,
  /** From this speed the walking clip shows in full. */
  fullSpeedMps: 1.5,
  /** Faster than walking by this share, he runs. */
  runFromWalkShare: 1.1,
} as const;

/**
 * Aiming, drawing and putting away: the parts of the clips in which something moves, at their own speed. The rifle's times
 * are taken from here (`src/config/rifle.ts`, decisions 316 and 317).
 */
export const rifleHandlingClips = {
  aimFromSec: 0.07,
  aimLengthSec: 0.37,
  drawLengthSec: 0.53,
  hideFromSec: 0.07,
  hideLengthSec: 0.4,
  /** An action broken off half way gives way to the next pose in this time. */
  breakOffSec: 0.1,
} as const;

/** Where the short clips start: their first moments are still, and a shot must be seen at once. */
export const rifleShortClips = {
  fireFromSec: 0.05,
  /** The next shot of a burst comes before the clip is over: how long going back to its start takes. */
  fireBlendSec: 0.03,
  interactFromSec: 0.05,
} as const;

/**
 * When things happen in the rifle's reload clip, in its own seconds. The clip plays at the speed its author made it, and the
 * game's reload times are taken from it (`src/config/rifle.ts`), not the other way round (decision 316).
 */
export const rifleReloadClip = {
  magazineOutSec: 0.57,
  /** The two magazines are changed while out of the picture. */
  newMagazineSec: 1,
  magazineInSec: 1.53,
  /** With rounds left the hand goes back to the hold from here, and is there at `lengthSec`: the handle is not needed. */
  leaveSec: 1.65,
  lengthSec: 2.1,
  /** An empty reload is the whole clip: the charging handle is pulled and let go. */
  handlePulledSec: 2.27,
  handleReleasedSec: 2.6,
  emptyLengthSec: 3.33,
} as const;

/**
 * Checking the magazine (7c.3): the reload clip takes it out, code lifts it to the eyes in the same hand, and the clip puts
 * it back in. The clip slows down from `slowFromSec` to stand still at `outSec`, while the lift takes over.
 */
export const rifleCheckClip = {
  slowFromSec: 0.6,
  outSec: 0.68,
  /** The magazine is at the eyes: where the check waits while R is held. */
  heldAtSec: 1.05,
  lowerSec: 0.42,
  /** From here the clip pushes it in, and goes back to the hold like a reload. */
  inFromSec: 1.42,
  /** Broken off, the magazine goes back in this time. */
  breakOffSec: 0.2,
} as const;
export const rifleCheckLengthSec = rifleCheckClip.heldAtSec + rifleCheckClip.lowerSec + rifleReloadClip.lengthSec - rifleCheckClip.inFromSec;

/** Where the magazine is held up, from the eyes (x right, y up, z toward the player), and how it is turned. */
export const rifleCheckHeld = { atM: [-0.06, 0, -0.32], pitchDeg: 65, yawDeg: 15, rollDeg: 0 } as const;

/** Clearing a jam (7c.3): each tap of R is the reload clip's pull of the charging handle, without its still moment half way. */
export const rifleJamClip = {
  /** The hand comes from the hold to the handle: only when it is not there yet. */
  reachFromSec: 2.08,
  pullFromSec: 2.23,
  /** Pulled back; the clip stands still until `letGoSec`. */
  pulledSec: 2.4,
  letGoSec: 2.57,
  /** The bolt is home. After the last tap the jam is cleared here, and the clip runs on to the hold. */
  homeSec: 2.68,
  /** Back to the handle for the next tap. */
  backSec: 0.17,
  /** With no new tap the hand waits at the handle this long, then goes back to the hold. */
  waitSec: 1,
  leaveSec: 0.25,
} as const;
