// How dialogue lines wait, how long they stay up, and how subtitles look (milestone 6.1). Starting values.
export const dialogueConfigDefaults = {
  /** A line that could not be said within this long is dropped: it would be old news. Longer than most lines last. */
  waitSec: 4,
  /** A line stays up this long, plus `readPerLetterSec` for each letter, and never less than `readLeastSec`. */
  readBaseSec: 1,
  readPerLetterSec: 0.06,
  readLeastSec: 1.5,
  /** A subtitle fades out over this long once its line is over. */
  fadeSec: 0.25,
  textSizePx: 20,
  /** How loud the radio blip is, as a share (1 is as made). */
  blipVolume: 0.7,
} as const;

/** The live values the game reads. The debug panel (dev server only) changes these; Reset puts the defaults above back. */
export type DialogueConfig = { -readonly [K in keyof typeof dialogueConfigDefaults]: number };
export const dialogueConfig: DialogueConfig = { ...dialogueConfigDefaults };
