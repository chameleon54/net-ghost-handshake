// What a bullet does to a surface (milestone 5.8 part D, decision 337). Starting values, to be readjusted by feel. Units are
// in the names. Which material is which surface is in src/data/materials.ts (`struck`).

/** What a bullet can tell apart: concrete and plaster, thick metal, tiles, and thin painted things (cases, lockers, props). */
export type Struck = 'concrete' | 'metal' | 'tile' | 'equipment';

/** Small things that fly off: sparks, or chips in the surface's own colour (`colour` left out). */
export interface BitsLook {
  readonly count: number;
  readonly speedMps: number;
  readonly lifeSec: number;
  readonly sizeM: number;
  /** Above 1 glows. */
  readonly colour?: readonly [number, number, number];
}

/** A puff of dust in the surface's own colour: how big it starts and ends, and how much it hides at first (0 to 1). */
export interface DustLook {
  readonly count: number;
  readonly speedMps: number;
  readonly lifeSec: number;
  readonly sizeM: number;
  readonly growsToM: number;
  readonly opacity: number;
}

export interface StruckLook {
  /** Left out: the bullet sparks of the dev panel (src/config/rifle.ts). */
  readonly bits?: BitsLook;
  readonly dust?: DustLook;
  /** The mark's size, in times the bullet mark radius of the dev panel: a crater and cracks reach further than a clean hole. */
  readonly markScale: number;
}

export const struckLooks: Readonly<Record<Struck, StruckLook>> = {
  concrete: {
    bits: { count: 5, speedMps: 2.5, lifeSec: 0.6, sizeM: 0.02 },
    dust: { count: 6, speedMps: 1.4, lifeSec: 0.8, sizeM: 0.1, growsToM: 0.45, opacity: 0.45 },
    markScale: 1.7,
  },
  metal: { markScale: 1.4 },
  tile: {
    bits: { count: 10, speedMps: 3.5, lifeSec: 0.7, sizeM: 0.028 },
    dust: { count: 3, speedMps: 1, lifeSec: 0.4, sizeM: 0.08, growsToM: 0.22, opacity: 0.3 },
    markScale: 2.6,
  },
  equipment: { bits: { count: 6, speedMps: 2.2, lifeSec: 0.5, sizeM: 0.024 }, markScale: 1.3 },
};

export const impactConfig = {
  /** Bursts at once, of each kind (the oldest is reused): two guns on automatic keep about ten in the air. */
  bursts: 16,
  /** Bits in a burst of sparks off metal, and their colour (above 1 glows). */
  metalSparks: 9,
  metalSparkColour: [3.2, 2.1, 1.1],
  /** Chips and dust are the surface's colour times this (red, green, blue): drawn without light, so warmed as the room's light would. A fresh chip is paler than the surface. */
  chipLight: [1.45, 1.36, 1.22],
  dustLight: [0.85, 0.78, 0.68],
  /** Dust hangs: the share of gravity it feels, and the share of its speed it loses a second. */
  dustGravityShare: 0.06,
  dustDragPerSec: 4,
  /** A bullet's end is looked up this far under the surface, and a hidden shape (a stair's ramp) counts as the nearest drawn box within this. */
  underSurfaceM: 0.02,
  nearestDrawnM: 0.3,
} as const;
