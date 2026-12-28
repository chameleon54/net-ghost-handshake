// Leaks, and clouds that hide (milestone 5.8 part B, decisions 330, 331 and 335). Starting values, to be readjusted by
// feel. Units are in the names. Colours are how bright the drawn gas is (1 is a lit white; more would glow).

export type LeakKind = 'extinguisher' | 'pipe' | 'coolant' | 'gas' | 'drum';

export interface CloudLook {
  /** How much smoke it is: a ball of this size, which is about what it takes up in the open. In a small room it stands thicker. Then how long it pours out. */
  readonly radiusM: number;
  readonly growSec: number;
  /** When it starts to thin, and when it is gone. */
  readonly thinsAtSec: number;
  readonly lifeSec: number;
  /** How thick a metre through that ball's middle is (see `hidesAtThickness`). */
  readonly thicknessPerM: number;
  /** Where its middle is: this far along the jet, and this far up. */
  readonly outM: number;
  readonly upM: number;
  /** It slowly rises, or sinks and creeps along the floor (below 0): metres per second while it pours out, a third of that later. */
  readonly riseMps: number;
  /** Its colour, from -1 to 1 (src/config/smoke.ts). */
  readonly tone: number;
  /** It hides nobody (what an explosion leaves). */
  readonly thin?: boolean;
}

export interface LeakLook {
  readonly jet: { readonly lengthM: number; readonly widthM: number; readonly sec: number; readonly colour: readonly [number, number, number] };
  /** The hiss: its loudness, and its speed (lower is deeper and longer). */
  readonly hiss: { readonly volume: number; readonly rate: number };
  /** The cloud it makes, or none. */
  readonly cloud?: CloudLook;
  /** How long until the piece can make a cloud again; Infinity: it is empty, and neither leaks nor hides again. */
  readonly refillSec: number;
  /** The colour of the puddle under it, or none. */
  readonly puddleColour?: number;
}

const steam: CloudLook = { radiusM: 1.3, growSec: 1.2, thinsAtSec: 4.5, lifeSec: 7, thicknessPerM: 2.8, outM: 0.9, upM: 0.1, riseMps: 0.3, tone: 0.45 };

export const leakLooks: Readonly<Record<LeakKind, LeakLook>> = {
  extinguisher: {
    jet: { lengthM: 2, widthM: 0.7, sec: 3.5, colour: [0.6, 0.6, 0.58] },
    hiss: { volume: 1, rate: 0.75 },
    cloud: { radiusM: 2.5, growSec: 2, thinsAtSec: 7, lifeSec: 10, thicknessPerM: 2, outM: 1, upM: 0.6, riseMps: -0.6, tone: 0 },
    refillSec: Infinity,
  },
  pipe: { jet: { lengthM: 1.5, widthM: 0.35, sec: 3, colour: [0.6, 0.62, 0.64] }, hiss: { volume: 0.8, rate: 1 }, cloud: steam, refillSec: 20 },
  coolant: {
    jet: { lengthM: 1.3, widthM: 0.35, sec: 3, colour: [0.5, 0.62, 0.68] },
    hiss: { volume: 0.7, rate: 0.9 },
    cloud: { ...steam, upM: -0.2, riseMps: -0.25, tone: 1 },
    refillSec: 20,
    puddleColour: 0x2f8fa8,
  },
  gas: { jet: { lengthM: 1.4, widthM: 0.2, sec: 2.5, colour: [0.45, 0.48, 0.5] }, hiss: { volume: 0.8, rate: 1.3 }, refillSec: 0 },
  drum: { jet: { lengthM: 0.6, widthM: 0.12, sec: 2.5, colour: [0.42, 0.45, 0.2] }, hiss: { volume: 0.3, rate: 0.8 }, refillSec: 0, puddleColour: 0x8a9a3a },
};

/** What leaks when it is hit, by model: boxes, decoration and loose props alike. */
export const leakyModels: Readonly<Record<string, LeakKind>> = {
  'prop-mesh-extinguisher': 'extinguisher',
  'prop-ppe-fire-extinguisher-clamp': 'extinguisher',
  'prop-pipes': 'pipe',
  'code:pipe-run': 'pipe',
  'code:coolant-tank': 'coolant',
  'code:coolant-hose': 'coolant',
  'code:gas-cylinder-store': 'gas',
  'code:gas-bottle': 'gas',
  'prop-props-vessel': 'drum',
  'prop-props-vessel-short': 'drum',
  'prop-props-vessel-tall': 'drum',
};

export const leakConfig = {
  /** A line through this much cloud is hidden: about 11 % of what is behind still shows through (e to the power of minus this). */
  hidesAtThickness: 2.2,
  /** Somebody this near is seen through any cloud. */
  alwaysSeenM: 1.5,
  /** The most clouds at once: a new one replaces the one nearest its end. */
  maxClouds: 4,
  /** How wide the place is that a cloud pours out of, as a share of its full size. */
  startShare: 0.25,
  /** Smoke that pours out over a while spreads as if all of it had come out after this share of the time had passed, about. */
  pouredShare: 0.65,
  /** A piece hit again sooner than this does not start another jet. */
  againSec: 0.4,
  /** The most pieces one blast makes leak, the nearest first. */
  blastLeaks: 2,
  /** How far into a solid box a bullet goes on to look for the tank or bottle inside it. */
  intoBoxM: 1.4,

  /** Jets at once (the oldest is reused), and the puffs in one. */
  jets: 8,
  jetPuffs: 40,

  /** Puddles (the oldest is reused): their size, how long they spread, and how near another one no new one starts. */
  puddles: 8,
  puddleRadiusM: 0.7,
  puddleSpreadSec: 5,
  puddleApartM: 0.5,
} as const;
