// How dialogue lines wait, how long they stay up, and how subtitles look (milestone 6.1). Starting values.
export const dialogueConfigDefaults = {
  /** A line that could not be said within this long is dropped: it would be old news. Longer than most lines last. */
  waitSec: 4,
  /** An enemy's shout waits this long at most: news from a fight gets old fast. Long enough for a second order
   * (6.2d) to outlast the first. */
  shoutWaitSec: 2.5,
  /** How far an enemy's shout carries. Through a wall or prop it is `wallMuffleShare` of that, as for every noise. */
  shoutRangeM: 30,
  /** An answer to a shout (6.2b) comes this long after the shout began, at the soonest and at the latest. */
  answerSoonestSec: 0.6,
  answerLatestSec: 2,
  /** After an answer, no shout is answered for this long, so a fight is not a wall of talk. */
  answerGapSec: 4,
  /** An enemy counts as firing for this long after a shot, and as pinned for this long after Rook sent him into cover. */
  firingWithinSec: 1,
  pinnedWithinSec: 1.5,
  /** A line stays up this long, plus `readPerLetterSec` for each letter, and never less than `readLeastSec`. */
  readBaseSec: 1,
  readPerLetterSec: 0.06,
  readLeastSec: 1.5,
  /** A subtitle fades out over this long once its line is over. */
  fadeSec: 0.25,
  textSizePx: 20,
  /** How loud the radio blip is, as a share (1 is as made). */
  blipVolume: 0.7,
  /** How loud a recorded line of PP or Rook is (6.4). */
  voiceVolume: 1,
  /** How much a recorded voice on the radio sounds like one: 0 is as recorded, 1 is all of the three below. */
  radioStrength: 0.8,
  /** The radio lets nothing through below and above these, and squeezes the loud parts by this much. */
  radioLowCutHz: 350,
  radioHighCutHz: 3000,
  radioDrive: 3,
  /** How loud an enemy's line is, recorded or as a shout without words (6.2). 0 is off. */
  shoutVolume: 0.8,
  /** The same for his grunts, cries and groans when he is hurt (6.2c), and how long one of them keeps him from the next sound. */
  painVolume: 0.8,
  painGapSec: 0.4,
  /** What PP calls Rook's health (6.3): below this it is half, below this low, and low is over from here on. */
  halfHealth: 50,
  lowHealth: 30,
  lowOverHealth: 45,
  /** After a heal: good from here on. */
  goodHealth: 80,
  /** "You're hit" comes for the first hit after this long without one. */
  hitQuietSec: 10,
  /** PP warns of a flanker this long after he set off, at the soonest and at the latest. */
  flankWarnDelaySec: 1,
  flankWarnLatestSec: 4,
  /** Somebody who comes out this far to the side of where Rook looks, or further, is behind him. */
  behindFromDeg: 135,
  /** Rook answers this share of the lines he could answer (never while his health is low). */
  replyShare: 0.5,
  /** PP's extras: at most one in this long. */
  extraGapSec: 25,
  /** Glass that breaks this close to Rook is worth a word. */
  glassNearM: 4,
  /** So is staying within `idleRadiusM` of one spot for this long in a fight. */
  idleSec: 40,
  idleRadiusM: 2.5,
} as const;

/** The live values the game reads. The debug panel (dev server only) changes these; Reset puts the defaults above back. */
export type DialogueConfig = { -readonly [K in keyof typeof dialogueConfigDefaults]: number };
export const dialogueConfig: DialogueConfig = { ...dialogueConfigDefaults };
