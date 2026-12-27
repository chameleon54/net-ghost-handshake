// Breakable glass (milestone 5.4, level.md "Breakable glass"). Starting values, to be readjusted by feel. Units are in the names.
export const glassConfig = {
  /** A pane longer than this is sheets side by side, as equal as can be, with a gap between them. Each breaks by itself. */
  sheetMaxM: 4,
  sheetGapM: 0.01,
  /** What is left of a sheet comes down once only this share of its pieces still stands (decision 312). */
  restFallsShare: 0.4,
  /** A hole this wide lets bodies through (they are 0.6 m wide). Narrower than 0.9 m the enemies' routes do not go through. */
  walkGapM: 0.9,
  /** Glass no higher than this at the foot of such a hole falls too, so nothing is left to trip on. */
  kneeM: 0.25,
  /** Glass that starts at least this high above the foot hangs over the hole and does not block it. */
  headroomM: 1.9,
  /**
   * What an enemy's *hit* shot does when standing glass is in its line. True: it still hurts Rook (the glass is no protection).
   * False: the shot only cracks the glass and does no damage (the owner may switch to this later, decision 283).
   */
  enemyHitsLandThroughGlass: true,
  /** How thick glass is drawn. What blocks walking is the pane's own box, whatever its thickness. */
  drawnThicknessM: 0.02,
  /** How much of its colour glass lays over what is behind it. 0.35 made a room behind large panes teal (5.7). */
  drawnOpacity: 0.18,
  /** How many pieces a pane is cut into at its first hit: so many per square metre, within these limits (5.6B). */
  pieces: { min: 30, max: 80, perM2: 12 },
  /** How far round the bullet pieces fall out, for a sheet's first hit, then each later one (the last entry goes for all after it). */
  holeRadiusM: [0.2, 0.35, 0.5],
  /** How far from a hole's middle the cracks run. */
  crackReachM: 0.7,
  /** The jagged teeth glass leaves along its foot: the share of the fallen pieces there that leave one, and the tallest one. */
  toothShare: 0.6,
  toothMaxM: 0.22,
  /** Falling pieces: how many at once in the whole level (the oldest is reused), the largest, how fast they are thrown, how long they last. */
  maxShards: 160,
  shardMaxM: 0.3,
  shardSpeedMps: 2.5,
  shardLifeSec: 4,
};
