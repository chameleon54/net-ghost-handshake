// The hanging strip lights that sway, lose a cable and fall (5.8 part A2, decisions 333 and 334). Starting values, to be
// readjusted by feel. Units are in the names. Their weight is in src/config/props.ts, their flicker in src/config/fixtures.ts.

export const hangingLightConfig = {
  /** Hits on a strip add up: the first puts its light out, this many snap a cable, this many bring it down. */
  cableSnapsAtHits: 3,
  fallsAtHits: 6,
  /** A bullet this close to a cable snaps it at once (the cable itself is 8 mm thick). */
  cableHitMarginM: 0.04,
  /** A blast out of reach still sets strips swaying, up to this far away: the push nearest to it, falling to nothing. */
  blastSwayReachM: 14,
  blastSwayImpulseNs: 16,
  /** A strip coming down at least this fast hurts whoever it lands on, once, and crashes on what stops it. */
  crashMinSpeedMps: 2.5,
  crashDamage: 40,
  /** The patch of light on the floor follows a swaying strip in steps of this size, so its mask is not redrawn for nothing. */
  poolStepM: 0.05,
  poolStepDeg: 2,
  /** A tilted strip shines to the side, but its patch goes no further than this from under it. */
  poolAsideMaxM: 2.5,
} as const;
