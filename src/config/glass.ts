// Breakable glass (milestone 5.4, level.md "Breakable glass"). Starting values, to be readjusted by feel. Units are in the names.
export const glassConfig = {
  /** Bullets that hit an intact pane before it shatters (decision 310). Every bullet passes through; a blast shatters at once. */
  hitsToBreak: 4,
  /**
   * What an enemy's *hit* shot does when an intact pane is in its line. True: it still hurts Rook (the glass is no protection).
   * False: the shot only cracks the glass and does no damage (the owner may switch to this later, decision 283).
   */
  enemyHitsLandThroughGlass: true,
  /** How far the noise of a pane shattering carries (like a bullet impact; enemies hear it, decision 179). */
  breakNoiseM: 15,
  /** How thick glass is drawn. What blocks walking is the pane's own box, whatever its thickness. */
  drawnThicknessM: 0.02,
  /** How many pieces a pane is cut into at its first hit: so many per square metre, within these limits (5.6B). */
  pieces: { min: 30, max: 80, perM2: 12 },
  /** How far round the bullet pieces fall out, for the first hit, then each later one (the last entry is used if there are more hits than entries). */
  holeRadiusM: [0.2, 0.35, 0.5],
  /** How far from a hole's middle the cracks run. */
  crackReachM: 0.7,
  /** The jagged teeth a shattered pane leaves: the share of the pieces along its bottom edge that leave one, and the tallest one. */
  toothShare: 0.6,
  toothMaxM: 0.22,
  /** Falling pieces: how many at once in the whole level (the oldest is reused), the largest, how fast they are thrown, how long they last. */
  maxShards: 160,
  shardMaxM: 0.3,
  shardSpeedMps: 2.5,
  shardLifeSec: 4,
};
