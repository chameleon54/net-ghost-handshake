import type { MarkingKind } from '../data/codeModels';

// The room reacts to shots (milestone 5.8, decisions 330 and 331): which lamps and electrics break, and how it looks.
// Starting values, to be readjusted by eye. Units are in the names.

/** What a fixture is: a `lamp` pops and goes dark, `electric` crackles and goes dark, a `fan` runs down, a `camera` stops. */
export type FixtureKind = 'lamp' | 'electric' | 'fan' | 'camera';

/**
 * The decoration that breaks, by model. Not in the list, so never broken: the light well and the emergency lights (they
 * always leave enough light to fight in, question 2 a) and the exit signs. Loose screens are props (src/config/props.ts).
 */
export const fixtureKinds: Readonly<Record<string, FixtureKind>> = {
  'code:pendant-light': 'lamp',
  'code:pendant-light-flicker': 'lamp',
  'prop-light-small': 'lamp',
  'prop-light-wide': 'lamp',
  'code:bench-lamp': 'lamp',
  'code:cool-strip': 'lamp',
  'code:beacon': 'lamp',
  'code:status-panel': 'electric',
  'code:status-lights': 'electric',
  'code:fan-wall': 'fan',
  'code:fan-top': 'fan',
  'prop-securitycamera': 'camera',
};

/** Boxes full of electrics, by material or model: each hit burns a patch dark and sparks for a while, and they never "die". */
export const electricBoxes: readonly string[] = ['rack-front', 'prop-props-computer', 'prop-props-computersmall', 'prop-computer'];

/** Which lamps feed a painted pool of light: it dims as they break. */
export const poolLamps: Partial<Record<MarkingKind, string>> = {
  'strip-pool': 'prop-light-wide',
  'cool-pool': 'code:cool-strip',
};

export const fixtureConfig = {
  /** How far past its glowing or turning part a bullet still hits a fixture. */
  hitMarginM: 0.06,
  /** A pool of light is fed by its kind of lamp over it, or at most this far past its edge. */
  poolReachM: 0.5,
  /** How bright a broken lamp is drawn, as a share of whole: a grey tube, not a black hole. */
  deadBrightness: 0.04,
  /** How long a hit fan or camera takes to stop. */
  runDownSec: 0.7,
  /**
   * How a shot lamp dies: dark until the first of these times, lit until the next, and so on; dark for good after the last.
   * At most 3 flashes in any second, the usual limit for people sensitive to flashing light.
   */
  dyingFlickerSec: [0.12, 0.5, 0.66, 0.84, 1.08, 1.2],

  /** Electric sparks: how many bursts at once (the oldest is reused), and one burst. */
  sparkBursts: 12,
  sparksPerBurst: 14,
  sparkColour: 0x9fc8ff,
  /** Brighter than a lit white, so they glow. */
  sparkBrightness: 5,
  sparkSpeedMps: 3.2,
  sparkLifeSec: 0.6,
  sparkSizeM: 0.02,
  /** After a hit it sparks a few more times: how often at most, and the shortest and longest wait between. */
  afterSparks: 4,
  afterSparkMinSec: 0.25,
  afterSparkMaxSec: 1.4,
  /** The most hits that go on sparking at once (the oldest stops). */
  maxSparking: 6,

  /** The burnt patch on a rack: how many (the oldest is reused) and its size. */
  burns: 24,
  burnWidthM: 0.7,
  burnHeightM: 0.5,
} as const;
