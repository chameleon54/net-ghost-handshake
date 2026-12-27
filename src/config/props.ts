// Props that react to shots (milestone 5.5e, decisions 297 and 298). Starting values, to be readjusted by feel. Units are in
// the names. Since 5.5e Part 2 props are solid bodies in a physics world (Rapier, decision 298).

/**
 * How a piece of decoration reacts: `light` is pushed and can fall, `glass` shatters, `paper` bursts into sheets, `fixed`
 * does nothing (it is on a hook, a wall or the floor's cable run).
 */
export type PropKind = 'light' | 'glass' | 'paper' | 'fixed';

/**
 * Each game model's reaction, mass and shape. A model not listed here is `fixed`, so a newly placed model never moves by
 * surprise. `round`: the body is an upright cylinder, so it rolls (bins, bottles, mugs); otherwise a box the model's size.
 * `screen`: a bullet makes it spark and go dark (5.8).
 */
export const propKinds: Record<string, { kind: PropKind; massKg: number; round?: boolean; screen?: boolean }> = {
  'prop-computerscreen': { kind: 'light', massKg: 3, screen: true },
  'prop-computerkeyboard': { kind: 'light', massKg: 0.8 },
  'prop-computermouse': { kind: 'light', massKg: 0.2 },
  'prop-laptop': { kind: 'light', massKg: 2, screen: true },
  'prop-mesh-pc-tower-01': { kind: 'light', massKg: 8 },
  'prop-mesh-cups-01': { kind: 'light', massKg: 0.3, round: true },
  'prop-cardboardboxopen': { kind: 'light', massKg: 1.5 },
  'prop-cardboardboxclosed': { kind: 'light', massKg: 3 },
  'prop-mesh-box-03': { kind: 'light', massKg: 1 },
  'prop-trashcan': { kind: 'light', massKg: 2, round: true },
  'prop-mesh-binbag-01': { kind: 'light', massKg: 3 },
  'prop-stoolbarsquare': { kind: 'light', massKg: 4 },
  'prop-chairdesk': { kind: 'light', massKg: 10 },
  'prop-pottedplant': { kind: 'light', massKg: 6, round: true },
  'prop-mesh-extinguisher': { kind: 'light', massKg: 9, round: true },
  'prop-machine-electronic-scale': { kind: 'light', massKg: 3 },
  'prop-machine-microscope': { kind: 'light', massKg: 6 },
  'prop-machine-hot-plate': { kind: 'light', massKg: 4 },
  'prop-machine-centrifuge': { kind: 'light', massKg: 12 },
  'prop-heating-equipment-ring-stand': { kind: 'light', massKg: 1.5 },
  'prop-ppe-rubber-gloves-003': { kind: 'light', massKg: 0.1 },
  'prop-ppe-safety-glasses': { kind: 'light', massKg: 0.1 },
  'prop-ppe-lab-gown-folded': { kind: 'light', massKg: 0.5 },
  'prop-misc-wash-bottle': { kind: 'light', massKg: 0.3, round: true },
  'prop-bottle-plastic-bottle-large': { kind: 'light', massKg: 0.6, round: true },
  'prop-bottle-glassware-erlenmeyer-flask-medium': { kind: 'glass', massKg: 0.3, round: true },
  'prop-bottle-glassware-beaker-large': { kind: 'glass', massKg: 0.4, round: true },
  'prop-bottle-glassware-reagent-bottle-large': { kind: 'glass', massKg: 0.6, round: true },
  'prop-bottle-test-tube-rack': { kind: 'glass', massKg: 0.5 },
  'prop-bottle-pipet': { kind: 'glass', massKg: 0.1 },
  'prop-dish-petridish': { kind: 'glass', massKg: 0.1, round: true },
  'prop-mesh-paperstack-01': { kind: 'paper', massKg: 0.5 },
  'prop-mesh-file-01': { kind: 'paper', massKg: 0.5 },
  // 5.5g follow-up: the fill's loose things. Wall-mounted ones (cameras, pipes, lights, vents, cable runs, floor numbers,
  // gowns on hooks, extinguisher clamps) are left out, so they stay fixed.
  'prop-bottle-glassware-beaker-medium': { kind: 'glass', massKg: 0.25, round: true },
  'prop-bottle-glassware-boiling-tube-medium': { kind: 'glass', massKg: 0.05, round: true },
  'prop-bottle-glassware-buchner-flask-small': { kind: 'glass', massKg: 0.3, round: true },
  'prop-bottle-glassware-florence-flask-medium': { kind: 'glass', massKg: 0.3, round: true },
  'prop-bottle-glassware-graduated-cylinder-medium-base': { kind: 'glass', massKg: 0.3, round: true },
  'prop-bottle-glassware-graduated-cylinder-small-base': { kind: 'glass', massKg: 0.15, round: true },
  'prop-bottle-glassware-kjeldahl-flask-small': { kind: 'glass', massKg: 0.2, round: true },
  'prop-bottle-glassware-pear-shaped-flask-medium': { kind: 'glass', massKg: 0.25, round: true },
  'prop-bottle-glassware-reagent-bottle-medium': { kind: 'glass', massKg: 0.4, round: true },
  'prop-bottle-glassware-round-bottom-flask-small': { kind: 'glass', massKg: 0.2, round: true },
  'prop-bottle-glassware-vial-medium': { kind: 'glass', massKg: 0.05, round: true },
  'prop-bottle-glassware-volumetric-flask-small': { kind: 'glass', massKg: 0.2, round: true },
  'prop-funnel-seperatory-funnel': { kind: 'glass', massKg: 0.3 },
  'prop-sercups-teacup': { kind: 'glass', massKg: 0.2, round: true },
  'prop-bottle-dropper': { kind: 'light', massKg: 0.05, round: true },
  'prop-bottle-plastic-bottle-medium': { kind: 'light', massKg: 0.4, round: true },
  'prop-healthpack-tube': { kind: 'light', massKg: 0.4, round: true },
  'prop-heating-equipment-bunsen-burner': { kind: 'light', massKg: 0.8, round: true },
  'prop-misc-kettle': { kind: 'light', massKg: 1.2, round: true },
  'prop-misc-tape': { kind: 'light', massKg: 0.1, round: true },
  'prop-mug': { kind: 'light', massKg: 0.3, round: true },
  'prop-sercups-mug': { kind: 'light', massKg: 0.3, round: true },
  'prop-sercups-mug-001': { kind: 'light', massKg: 0.3, round: true },
  'prop-sercups-mug-002': { kind: 'light', massKg: 0.3, round: true },
  'prop-plantsmall1': { kind: 'light', massKg: 1, round: true },
  'prop-plantsmall2': { kind: 'light', massKg: 1, round: true },
  'prop-plantsmall3': { kind: 'light', massKg: 1, round: true },
  'prop-props-vessel': { kind: 'light', massKg: 40, round: true },
  'prop-props-vessel-short': { kind: 'light', massKg: 12, round: true },
  'prop-props-vessel-tall': { kind: 'light', massKg: 20, round: true },
  'prop-appliance-microwave': { kind: 'light', massKg: 12 },
  'prop-clamp-tube-clamp': { kind: 'light', massKg: 0.1 },
  'prop-heating-equipment-iron-stand': { kind: 'light', massKg: 2 },
  'prop-keycard': { kind: 'light', massKg: 0.02 },
  'prop-machine-calculator-large': { kind: 'light', massKg: 0.4 },
  'prop-machine-calculator-small': { kind: 'light', massKg: 0.15 },
  'prop-misc-brush-low-poly': { kind: 'light', massKg: 0.1 },
  'prop-misc-magnifying-glass': { kind: 'light', massKg: 0.2 },
  'prop-misc-tape-003': { kind: 'light', massKg: 0.1 },
  'prop-radio': { kind: 'light', massKg: 1.5 },
  'prop-router': { kind: 'light', massKg: 0.5 },
  'prop-syringe': { kind: 'light', massKg: 0.05 },
  'prop-syringe-needle': { kind: 'light', massKg: 0.05 },
  'prop-walkietalkie': { kind: 'light', massKg: 0.3 },
  // 5.7 follow-up: loose things that had been missed, so they stood as if glued down. A test now lists what stays fixed.
  'prop-mesh-pc-tower-02': { kind: 'light', massKg: 8 },
  'prop-kitchencoffeemachine': { kind: 'light', massKg: 5 },
  'prop-coatrackstanding': { kind: 'light', massKg: 6 },
  'prop-bench': { kind: 'light', massKg: 12 },
  'prop-mesh-trolley-013': { kind: 'light', massKg: 25 },
  'prop-bottle-glassware-beaker-small': { kind: 'glass', massKg: 0.15, round: true },
  'prop-bottle-glassware-erlenmeyer-flask-small': { kind: 'glass', massKg: 0.15, round: true },
  'prop-heating-equipment-electronic-thermometer': { kind: 'light', massKg: 0.2 },
  'prop-heating-equipment-forceps': { kind: 'light', massKg: 0.05 },
  'prop-bottle-micropipet': { kind: 'light', massKg: 0.1 },
  'prop-misc-spatula': { kind: 'light', massKg: 0.05 },
  // 5.8 part A2: these hang on their two cables until those snap (src/life/hangingLights.ts).
  'code:pendant-light': { kind: 'light', massKg: 18 },
  'code:pendant-light-flicker': { kind: 'light', massKg: 18 },
};

export const propConfigDefaults = {
  /** What one bullet gives a prop, at the point it hits: speed = this / its mass. Where it hits decides how it tips and spins. */
  bulletImpulseNs: 10,
  /** A grenade blast: the push at its centre, falling in a straight line to nothing at the edge of its radius, with an upward share. */
  blastImpulseNs: 40,
  blastLiftShare: 0.6,
  /** No bullet or blast sends a prop faster than this (a pair of gloves would otherwise fly off at 100 m/s). */
  maxSpeedMps: 7,
  /** A body's capsule that moves further than this in one update (a respawn, a restart) jumps there instead of sweeping props aside. */
  moverJumpM: 1,
  /** A blast also sets things tumbling: at most this turning push (N m s per kg of the prop). */
  blastSpinPerKg: 0.15,
  gravityMps2: 9.8,
  /** Surface grip and bounce of every prop (0 to 1). */
  friction: 0.6,
  restitution: 0.2,
  /** Air drag on moving and turning (share lost per second, roughly), so nothing spins forever. */
  linearDamping: 0.1,
  angularDamping: 0.4,
  /** The same for a light swaying on its cables, on both: it comes to rest after about 15 seconds. */
  swayDamping: 0.5,
  /** At most this many props awake at once (decision 298); beyond it, the oldest slow ones are put to sleep. */
  maxAwake: 30,
  /** "Slow" for that: below this speed a prop may be put to sleep early. */
  sleepEarlySpeedMps: 1,
  /** Glass that hits something this hard (a sudden change of speed) breaks. */
  glassBreakSpeedMps: 3,
  /** A knock at least this hard makes a sound and a noise. */
  landingNoiseMinSpeedMps: 1.5,
  /** Below the floor by this much, a prop that slipped out of the world is put back where it started. */
  lostBelowFloorM: 2,

  // Carrying (decision 298): a tap of F picks up, a left click throws, a tap of F puts down.
  /** Heavier than this cannot be lifted. */
  carryMaxKg: 15,
  /** How far away a prop can be picked up, from the eyes. */
  carryReachM: 2.5,
  /** Where a held prop floats: this far in front of the eyes. */
  holdDistanceM: 1.3,
  /** How hard it is pulled to that spot (its speed is the distance times this), and its top speed. */
  holdPullPerSec: 15,
  holdMaxSpeedMps: 12,
  /** Pulled further than this from the spot (stuck behind something), it is let go. */
  holdBreakDistanceM: 1.2,
  /** A throw: speed = this / mass, at most `throwMaxSpeedMps`. */
  throwImpulseNs: 15,
  throwMaxSpeedMps: 12,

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
