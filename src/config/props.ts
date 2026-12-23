// Props that react to shots (milestone 5.5e, decision 297). Starting values, to be readjusted by feel. Units are in the names.

/**
 * How a piece of decoration reacts: `light` is pushed and can fall, `glass` shatters, `paper` bursts into sheets, `fixed`
 * does nothing (it is on a hook, a wall or the floor's cable run).
 */
export type PropKind = 'light' | 'glass' | 'paper' | 'fixed';

/** Each game model's reaction and mass. A model not listed here is `fixed`, so a newly placed model never moves by surprise. */
export const propKinds: Record<string, { kind: PropKind; massKg: number }> = {
  'prop-computerscreen': { kind: 'light', massKg: 3 },
  'prop-computerkeyboard': { kind: 'light', massKg: 0.8 },
  'prop-computermouse': { kind: 'light', massKg: 0.2 },
  'prop-laptop': { kind: 'light', massKg: 2 },
  'prop-mesh-pc-tower-01': { kind: 'light', massKg: 8 },
  'prop-mesh-cups-01': { kind: 'light', massKg: 0.3 },
  'prop-cardboardboxopen': { kind: 'light', massKg: 1.5 },
  'prop-cardboardboxclosed': { kind: 'light', massKg: 3 },
  'prop-mesh-box-03': { kind: 'light', massKg: 1 },
  'prop-trashcan': { kind: 'light', massKg: 2 },
  'prop-mesh-binbag-01': { kind: 'light', massKg: 3 },
  'prop-stoolbarsquare': { kind: 'light', massKg: 4 },
  'prop-chairdesk': { kind: 'light', massKg: 10 },
  'prop-pottedplant': { kind: 'light', massKg: 6 },
  'prop-mesh-extinguisher': { kind: 'light', massKg: 9 },
  'prop-machine-electronic-scale': { kind: 'light', massKg: 3 },
  'prop-machine-microscope': { kind: 'light', massKg: 6 },
  'prop-machine-hot-plate': { kind: 'light', massKg: 4 },
  'prop-machine-centrifuge': { kind: 'light', massKg: 12 },
  'prop-heating-equipment-ring-stand': { kind: 'light', massKg: 1.5 },
  'prop-ppe-rubber-gloves-003': { kind: 'light', massKg: 0.1 },
  'prop-ppe-safety-glasses': { kind: 'light', massKg: 0.1 },
  'prop-ppe-lab-gown-folded': { kind: 'light', massKg: 0.5 },
  'prop-misc-wash-bottle': { kind: 'light', massKg: 0.3 },
  'prop-bottle-plastic-bottle-large': { kind: 'light', massKg: 0.6 },
  'prop-bottle-glassware-erlenmeyer-flask-medium': { kind: 'glass', massKg: 0.3 },
  'prop-bottle-glassware-beaker-large': { kind: 'glass', massKg: 0.4 },
  'prop-bottle-glassware-reagent-bottle-large': { kind: 'glass', massKg: 0.6 },
  'prop-bottle-test-tube-rack': { kind: 'glass', massKg: 0.5 },
  'prop-bottle-pipet': { kind: 'glass', massKg: 0.1 },
  'prop-dish-petridish': { kind: 'glass', massKg: 0.1 },
  'prop-mesh-paperstack-01': { kind: 'paper', massKg: 0.5 },
  'prop-mesh-file-01': { kind: 'paper', massKg: 0.5 },
};

export const propConfigDefaults = {
  /** What one bullet gives a prop: speed = this / its mass, along the bullet, plus an upward share. */
  bulletImpulseNs: 10,
  bulletLiftShare: 0.3,
  /** A grenade blast: the push at its centre, falling in a straight line to nothing at the edge of its radius. */
  blastImpulseNs: 40,
  blastLiftShare: 0.6,
  /** No prop is ever sent faster than this (a pair of gloves would otherwise fly off at 60 m/s). */
  maxSpeedMps: 7,
  /** How fast a hit sets it spinning, at most (radians per second, a random turn about a level axis). */
  maxSpinRadPerSec: 9,
  gravityMps2: 9.8,
  /** Share of speed kept into a bounce, and the share of sideways speed lost by it (as the grenade). */
  restitution: 0.3,
  bounceFriction: 0.4,
  /** Slower than this into a surface, it does not bounce: it stays on it. */
  bounceMinSpeedMps: 1,
  /** Sliding on something: sideways speed lost each second. */
  slideFrictionMps2: 6,
  /** Each touch of the ground keeps this share of the spin. */
  spinKeptOnTouch: 0.6,
  /** Slower than this, on something facing up, it comes to rest and is laid flat on its nearest face. */
  restSpeedMps: 0.25,
  /** At most this many props move at once; one more settles the oldest straight away (60 fps, decision 297). */
  maxMoving: 12,
  /** Glass that lands this fast breaks. */
  glassBreakSpeedMps: 3,
  /** A landing at least this fast makes a sound and a noise. */
  landingNoiseMinSpeedMps: 1.5,
  /** Shards or sheets in one burst, bursts alive at once (the oldest is reused), their size and life. */
  piecesPerBurst: 24,
  maxBursts: 6,
  shardSizeM: 0.04,
  sheetSizeM: 0.09,
  shardSpeedMps: 2,
  sheetSpeedMps: 1.5,
  /** Paper sheets fall no faster than this (air holds them up) and drift sideways while they do. */
  sheetFallMps: 0.6,
  sheetDriftMps: 0.5,
  burstLifeSec: 2,
};

/** The live values the game reads. */
export type PropConfig = { -readonly [K in keyof typeof propConfigDefaults]: number };
export const propConfig: PropConfig = { ...propConfigDefaults };
