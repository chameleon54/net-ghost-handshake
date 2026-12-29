// Every line anyone says, by the trigger that makes them say it. Text only for now: a recording will be found by its
// line's id (6.4). Placeholder wording; the real lines are written in 6.5.

/** Who can speak: the name and colour in the subtitle, and whether the voice comes over the radio (then it gets a blip). */
export const speakers = {
  pp: { name: 'PP', colour: '#8fd3ff', radio: true },
  rook: { name: 'Rook', colour: '#ffd9a0', radio: false },
} as const;
export type Speaker = keyof typeof speakers;

export interface DialogueLine {
  /** Unique; also the name of its recording. */
  id: string;
  speaker: Speaker;
  text: string;
}

export interface DialogueTrigger {
  /** 1 is the most important. A more important line cuts off the one being said. */
  priority: number;
  /** Once it has spoken, this trigger stays quiet for this long. */
  cooldownSec: number;
  /** One is picked at random, never the same twice running. */
  lines: readonly DialogueLine[];
}

export const dialogueLines = {
  health_low: {
    priority: 1,
    cooldownSec: 15,
    lines: [
      { id: 'pp_health_low_01', speaker: 'pp', text: 'Your vitals are dropping. Get out of there.' },
      { id: 'pp_health_low_02', speaker: 'pp', text: "You're badly hurt. Find cover, now." },
    ],
  },
  weapon_jammed: {
    priority: 2,
    cooldownSec: 20,
    lines: [
      { id: 'pp_weapon_jammed_01', speaker: 'pp', text: "It's jammed. Aye, I can hear it from here." },
      { id: 'pp_weapon_jammed_02', speaker: 'pp', text: 'Stop mashing the trigger and clear it.' },
    ],
  },
  heal_used: {
    priority: 3,
    cooldownSec: 20,
    lines: [
      { id: 'rook_heal_used_01', speaker: 'rook', text: 'Patched up.' },
      { id: 'rook_heal_used_02', speaker: 'rook', text: 'Better. Moving.' },
    ],
  },
} satisfies Record<string, DialogueTrigger>;

export type TriggerName = keyof typeof dialogueLines;
