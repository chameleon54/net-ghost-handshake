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
  /** The dim cold light from everywhere, under the lamps and the room's picture. */
  ambient: { sky: 0xe8f0ff, ground: 0x30363c, strength: 1.1 },

  /** The warm hanging work lamps: a cone shining down from just under the lamp (`belowM` under its base). */
  work: { colour: 0xffd2a0, candela: 30, rangeM: 11, coneDeg: 58, softEdge: 0.6, belowM: 0.06 },
  /**
   * The red emergency lights by the doors carry no real light (a real one costs on every lit surface): their glow on the
   * wall is painted round the lens, this many metres across, and pulses with it at this share of a lamp's brightness.
   */
  emergencyWash: { sizeM: 1.6, brightness: 0.35 },

  /** Shadows from the work lamps, drawn once at load from the room's fixed pieces. */
  shadowMapPx: 1024,
  shadowBias: -0.0004,
  shadowNormalBias: 0.03,

  /** Muzzle flashes light the room for an instant: one light, moved to whoever fired last (Rook or an enemy). */
  muzzle: { colour: 0xffc070, candela: 6, rangeM: 6, flashSec: 0.05, aheadM: 0.6 },

  /** A faint haze that grows with distance (exponential fog): at 30 m about a tenth of the way to the haze's colour. */
  haze: { colour: 0x101418, densityPerM: 0.011 },

  /**
   * The most real lights the chamber may have: its work lamps plus the muzzle light. Each one costs on every lit surface,
   * about 0.85 ms a frame on integrated graphics (measured, decision 307).
   */
  lightBudget: 8,
} as const;
