import { grenadeConfig } from './grenade';

// Gas that burns and explodes (milestone 5.8 part C, decisions 331 and 336). Starting values, to be readjusted by feel.
// Units are in the names.

/** How hard a blast is: its reach, and its damage at the middle, falling in a straight line to the damage at the edge. */
export interface BlastPower {
  readonly blastRadiusM: number;
  readonly damageAtCentre: number;
  readonly damageAtEdge: number;
}

/** What explodes, by model, and how hard: the store like a grenade (its live values), a single bottle less. */
export const gasTanks: Readonly<Record<string, BlastPower>> = {
  'code:gas-cylinder-store': grenadeConfig,
  'code:gas-bottle': { blastRadiusM: 3.5, damageAtCentre: 90, damageAtEdge: 10 },
};

/** The sign on or over them, which burns with them. */
export const gasSign = 'code:sign-gas';

export const gasConfig = {
  /** Hits add up: after this many it burns. A blast that reaches it lights it at once. */
  hitsToBurn: 3,
  /** The warning: how long it burns before it goes off. */
  burnSec: 2.5,
  /** What enemies run from: this far over its top. */
  dangerUpM: 0.25,
  /** The flames: one from the hole, one from the top. They grow from this share of their size to all of it. */
  flame: { lengthM: 1.3, widthM: 0.55, colour: [7, 2.4, 0.5] },
  flameStartShare: 0.35,
  /** The flames' light on the room at its brightest, and the flash of the explosion. */
  flameCandela: 8,
  /** That light is this far out of the hole, so it does not burn a white patch into the wall behind. */
  lightOutM: 0.8,
  explosionCandela: 80,
  explosionFlashSec: 0.12,
  /** How dark a burnt store or bottle is drawn, as a share of whole, and the signs this near to it. */
  burntBrightness: 0.07,
  burntSignsM: 1,
} as const;
