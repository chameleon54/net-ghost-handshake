// Lighting, glow and the finished picture (5.6, decision 307). Starting values, to be readjusted by eye. Light strengths
// are three.js's physical units: candela for lamps, so a lamp's light on a surface falls with the square of the distance.

export const lightingConfig = {
  /** Overall brightness of the finished picture, before the filmic finish (Neutral tone mapping). */
  exposure: 1,
  /** Glow (bloom): only what is brighter than `threshold` (1 = a white wall fully lit) spreads light round itself. */
  bloomStrength: 0.2, // three.js multiplies this by 3 inside
  bloomRadius: 0.35,
  bloomThreshold: 0.95,
  /** How far above the threshold a light reaches its full glow. Near 0, a light at the threshold flickers on and off as Rook moves. */
  bloomSoftness: 0.6,
  /** How much brighter than a lit white the lights made in code (strip lights, status lights, the beacon) are drawn, so they glow. */
  glowBrightness: 3,
  /** The same for screens' pictures: brighter than paint, less than a lamp. */
  screenBrightness: 1.5,

  /** The picture of the room taken once at load for soft light and reflections: where it is taken from, metres. */
  environmentAtM: { x: 5, y: 2.5, z: -3.5 },
  /** How strongly that picture lights and is reflected (1 = as taken). */
  environmentStrength: 1,
  /** How much brighter the ceiling strips are in that picture than drawn, so their soft light reaches walls and metal. */
  environmentStripBoost: 5,
  /**
   * The dim warm light from everywhere, under the lamps and the room's picture (decision 313; it was cold before).
   * Stronger in a level without ceiling fittings (the test arena), which has little else.
   */
  ambient: { sky: 0xfff3e2, ground: 0x55493c, strength: 0.4, strengthNoCeiling: 1.1 },

  /**
   * All the ceiling fittings' light as one real light (decision 313): it shines from far above, through a mask with a soft
   * pool under every fitting, so 35 fittings cost what one lamp does.
   */
  ceiling: {
    colour: 0xffe3bf,
    strength: 7,
    /** From how high it shines (so high that its rays are almost parallel), and how far to each side of the room's middle it reaches. */
    heightM: 200,
    reachM: 24,
    /**
     * How far its rays lean, metres sideways per metre down: straight down, a standing body would hide its own shadow. At
     * this lean a person's shadow is about 0.6 m long.
     */
    leanX: 0.3,
    leanZ: 0.2,
    /** What is above this casts no shadow in it: the ceiling, the trusses and the fittings themselves. */
    shadowsBelowM: 6.55,
    maskPx: 1024,
    /** How bright the mask is between the pools and what a pool adds in its middle (0 to 1). */
    betweenPools: 0.42,
    poolMiddle: 0.42,
    /** By model: each fitting's pool, half-lengths along it and across it, the height of the floor it falls on, and whether it blinks with its strip. */
    poolsM: {
      'code:pendant-light': { along: 4.3, across: 3.6, floor: 0 },
      'code:pendant-light-flicker': { along: 4.3, across: 3.6, floor: 0, flickers: true },
      'prop-light-small': { along: 2.4, across: 2.4, floor: 4.5 }, // the ring's
    } as Readonly<Record<string, { along: number; across: number; floor: number; flickers?: boolean }>>,
    shadowMapPx: 2048,
    /** How soft its shadows' edges are, in shadow map pixels (each about 2 cm). */
    shadowSoftnessPx: 4,
    shadowBias: -0.0008,
  },

  /** The warm hanging work lamps: a cone shining down from just under the lamp (`belowM` under its base). */
  work: { colour: 0xffd2a0, candela: 30, rangeM: 11, coneDeg: 58, softEdge: 0.6, belowM: 0.06 },
  /**
   * The red emergency lights by the doors carry no real light (a real one costs on every lit surface): their glow on the
   * wall is painted round the lens, this many metres across, and pulses with it at this share of a lamp's brightness.
   */
  emergencyWash: { sizeM: 1.6, brightness: 0.35 },

  /**
   * Whether the enemies cast real shadows (decision 313, the owner's choice). They cost while enemies move. If the frame rate
   * ever suffers, set this to false and draw a soft dark spot under their feet instead: the agreed fallback.
   */
  enemyShadows: true,
  /** Shadows from the work lamps. */
  shadowMapPx: 1024,
  shadowBias: -0.0004,
  shadowNormalBias: 0.03,

  /** Muzzle flashes light the room for an instant: one light, moved to whoever fired last (Rook or an enemy). */
  muzzle: { colour: 0xffc070, candela: 6, rangeM: 6, flashSec: 0.05, aheadM: 0.6 },

  /** A faint haze that grows with distance (exponential fog): at 30 m about a tenth of the way to the haze's colour. */
  haze: { colour: 0x101418, densityPerM: 0.011 },

  /**
   * The most real lights the chamber may have: its work lamps, the ceiling's light and the muzzle light. Each one costs on every lit surface,
   * about 0.85 ms a frame on integrated graphics (measured, decision 307).
   */
  lightBudget: 8,
} as const;
