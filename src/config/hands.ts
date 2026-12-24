// Rook's hands (7c.1, decision 314): where each hand holds the rifle, how its fingers bend, and where the arms hang from.
// The movement itself is in src/weapons/viewmodel/timeline.ts; src/weapons/viewmodel/arms.ts turns all this into bones.

export type Vec = readonly [number, number, number];

/** How a hand is closed, in degrees from the model's open hand. Each finger: how far its knuckle bends, then its other joints. */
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
  swingM?: Vec;
}

export const rifleGrips = {
  /** The right hand on the pistol grip, the first finger on the trigger. */
  strong: {
    atM: [0.032, -0.063, 0.1],
    fingers: [0.3, -0.25, -1],
    palm: [-1, 0, -0.3],
    pose: { index: [15, 45], middle: [70, 100], ring: [75, 100], pinky: [80, 95], thumb: [40, -10, 15] },
  },
  /** The left hand under the handguard. */
  guard: {
    atM: [-0.012, -0.03, -0.2],
    fingers: [0.8, 0, -0.6],
    palm: [-0.1, 1, 0],
    pose: { index: [40, 55], middle: [45, 55], ring: [50, 55], pinky: [55, 55], thumb: [15, 0, 10] },
  },
  /** The left hand round the magazine. */
  magazine: {
    atM: [-0.03, -0.115, -0.066],
    fingers: [0, 0.2, -1],
    palm: [1, 0, 0],
    pose: { index: [65, 80], middle: [68, 85], ring: [70, 85], pinky: [72, 85], thumb: [35, -10, 10] },
    swingM: [-0.03, -0.03, 0],
  },
  /** The left hand at the charging handle, behind the rear sight. */
  handle: {
    atM: [-0.055, 0.03, 0.13],
    fingers: [0.5, 0.2, -0.9],
    palm: [1, 0, 0.5],
    pose: { index: [55, 60], middle: [70, 80], ring: [75, 85], pinky: [75, 85], thumb: [30, 0, 20] },
    swingM: [-0.1, 0, 0],
  },
} as const satisfies Record<string, Grip>;

/** Where each arm hangs from, and which way its elbow points, in the camera's space (x right, y up, z toward the player). */
export const armsConfig = {
  shoulderM: { right: [0.2, -0.3, 0.05], left: [-0.16, -0.34, -0.08] } as Record<'left' | 'right', Vec>,
  elbowToward: { right: [0.6, -1, 0.1], left: [-0.7, -1, 0] } as Record<'left' | 'right', Vec>,
  /** The arm is never quite straight: past this share of its length the shoulder follows the hand instead. */
  longestReachShare: 0.96,
} as const;
