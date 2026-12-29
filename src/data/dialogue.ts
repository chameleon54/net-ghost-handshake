import type { Role } from '../config/roles';
import type { CalloutKind } from '../weapons/events';

// Every line anyone says, by the trigger that makes them say it. A recording is found by its line's id
// (6.4, `src/assets/voice/README.md`). A new trigger needs its lines here and somebody who asks for it (`src/dialogue/comms.ts`). Placeholder wording; the real lines are written in 6.5.

/** Who can speak: the name and colour in the subtitle, and whether the voice comes over the radio (then it gets a blip). */
export const speakers = {
  pp: { name: 'PP', colour: '#8fd3ff', radio: true },
  rook: { name: 'Rook', colour: '#ffd9a0', radio: false },
  /** Any enemy: his subtitle shows his role (`roleNames`) and his surname. */
  contractor: { name: 'Contractor', colour: '#ff9d85', radio: false },
} as const;
export type Speaker = keyof typeof speakers;

export interface DialogueLine {
  /** Unique; also the name of its recording. */
  id: string;
  speaker: Speaker;
  /** `{name}` becomes the surname of the enemy it is about (6.2d). */
  text: string;
  /** The words in this colour instead of white, for a line that is a warning. */
  colour?: string;
  /** What Rook answers now and then, right after it (6.3), if what the line says is still so. */
  reply?: DialogueLine;
}

export interface DialogueTrigger {
  /** 1 is the most important. A more important line cuts off the one being said. */
  priority: number;
  /** Once it has spoken, this trigger stays quiet for this long. */
  cooldownSec: number;
  /** One is picked at random, never the same twice running. */
  lines: readonly DialogueLine[];
}

/** The importance of PP's extras: behind everything else. */
export const extraImportance = 6;

/** PP, and Rook's answers. The importance: 1 to 3 is Rook's life, 4 what comes at him, 5 his gun, 6 the extras. A worse state of health cuts off a better one.
 * The states of health have no pause: `Vitals` tells each once, and one that a pause swallowed would leave Rook in the dark. */
export const dialogueLines = {
  health_low: {
    priority: 1,
    cooldownSec: 0,
    lines: [
      { id: 'pp_health_low_01', speaker: 'pp', text: "You're low! Get down!" },
      { id: 'pp_health_low_02', speaker: 'pp', text: "You're nearly gone! Cover, now!" },
    ],
  },
  health_below_half: {
    priority: 2,
    cooldownSec: 0,
    lines: [
      { id: 'pp_health_below_half_01', speaker: 'pp', text: 'Under half. Careful.', reply: { id: 'rook_health_below_half_01', speaker: 'rook', text: "I've had worse." } },
      { id: 'pp_health_below_half_02', speaker: 'pp', text: "You're below half, Rook.", reply: { id: 'rook_health_below_half_02', speaker: 'rook', text: 'I noticed.' } },
    ],
  },
  /** Healed: nearly full again, or not quite. */
  health_good: {
    priority: 3,
    cooldownSec: 0,
    lines: [
      { id: 'pp_health_good_01', speaker: 'pp', text: 'Vitals are good.', reply: { id: 'rook_health_good_01', speaker: 'rook', text: 'Feels good.' } },
      { id: 'pp_health_good_02', speaker: 'pp', text: "There he is. You're good.", reply: { id: 'rook_health_good_02', speaker: 'rook', text: 'Never left.' } },
    ],
  },
  health_better: {
    priority: 3,
    cooldownSec: 0,
    lines: [
      { id: 'pp_health_better_01', speaker: 'pp', text: 'Better. Not great.', reply: { id: 'rook_health_better_01', speaker: 'rook', text: "It'll do." } },
      { id: 'pp_health_better_02', speaker: 'pp', text: 'Better. Still patchy.', reply: { id: 'rook_health_better_02', speaker: 'rook', text: 'Good enough.' } },
    ],
  },
  /** Regeneration stopped: with a heal item left, and without. */
  health_capped: {
    priority: 4,
    cooldownSec: 0,
    lines: [
      { id: 'pp_health_capped_01', speaker: 'pp', text: "That's half back. Patch up.", reply: { id: 'rook_health_capped_01', speaker: 'rook', text: 'In a second.' } },
      { id: 'pp_health_capped_02', speaker: 'pp', text: 'Half is all you get. Use a patch.', reply: { id: 'rook_health_capped_02', speaker: 'rook', text: 'When I get a second.' } },
    ],
  },
  health_capped_no_heals: {
    priority: 4,
    cooldownSec: 0,
    lines: [
      { id: 'pp_health_capped_no_heals_01', speaker: 'pp', text: "That's half back. No patches left.", reply: { id: 'rook_health_capped_no_heals_01', speaker: 'rook', text: 'Figures.' } },
      { id: 'pp_health_capped_no_heals_02', speaker: 'pp', text: "Half is all you get. You're out of patches.", reply: { id: 'rook_health_capped_no_heals_02', speaker: 'rook', text: "Then I'll stop getting hit." } },
    ],
  },
  /** The first hit after a quiet spell. */
  health_hit: {
    priority: 5,
    cooldownSec: 8,
    lines: [
      { id: 'pp_health_hit_01', speaker: 'pp', text: "You're hit.", reply: { id: 'rook_health_hit_01', speaker: 'rook', text: "You don't say." } },
      { id: 'pp_health_hit_02', speaker: 'pp', text: 'That one got you.', reply: { id: 'rook_health_hit_02', speaker: 'rook', text: 'Barely.' } },
    ],
  },
  /** On the death screen. */
  player_death: {
    priority: 1,
    cooldownSec: 0,
    lines: [
      { id: 'pp_player_death_01', speaker: 'pp', text: 'Rook? Rook!' },
      { id: 'pp_player_death_02', speaker: 'pp', text: 'No, no. Rook, answer me!' },
    ],
  },
  grenade_incoming: {
    priority: 2,
    cooldownSec: 4,
    lines: [
      { id: 'pp_grenade_incoming_01', speaker: 'pp', text: 'Grenade! Move!' },
      { id: 'pp_grenade_incoming_02', speaker: 'pp', text: 'Grenade, right by you!' },
    ],
  },
  /** Flanks: the side is from where Rook looks as the line begins (the enemies call their own). */
  pincer_warning: {
    priority: 3,
    cooldownSec: 6,
    lines: [
      { id: 'pp_pincer_warning_01', speaker: 'pp', text: 'Both sides! They want you boxed in.', reply: { id: 'rook_pincer_warning_01', speaker: 'rook', text: 'One at a time, then.' } },
      { id: 'pp_pincer_warning_02', speaker: 'pp', text: 'Two of them, one each side!', reply: { id: 'rook_pincer_warning_02', speaker: 'rook', text: 'Lucky me.' } },
    ],
  },
  flank_warning_left: {
    priority: 4,
    cooldownSec: 6,
    lines: [
      { id: 'pp_flank_warning_left_01', speaker: 'pp', text: 'One coming round your left.', reply: { id: 'rook_flank_warning_left_01', speaker: 'rook', text: 'Got it.' } },
      { id: 'pp_flank_warning_left_02', speaker: 'pp', text: 'On your left, going round you.', reply: { id: 'rook_flank_warning_left_02', speaker: 'rook', text: 'Copy.' } },
    ],
  },
  flank_warning_right: {
    priority: 4,
    cooldownSec: 6,
    lines: [
      { id: 'pp_flank_warning_right_01', speaker: 'pp', text: 'One coming round your right.', reply: { id: 'rook_flank_warning_right_01', speaker: 'rook', text: 'Got it.' } },
      { id: 'pp_flank_warning_right_02', speaker: 'pp', text: 'On your right, going round you.', reply: { id: 'rook_flank_warning_right_02', speaker: 'rook', text: 'Copy.' } },
    ],
  },
  flank_warning_behind: {
    priority: 4,
    cooldownSec: 6,
    lines: [
      { id: 'pp_flank_warning_behind_01', speaker: 'pp', text: 'One going round behind you.', reply: { id: 'rook_flank_warning_behind_01', speaker: 'rook', text: 'Got it.' } },
      { id: 'pp_flank_warning_behind_02', speaker: 'pp', text: 'Behind you, Rook. One coming.', reply: { id: 'rook_flank_warning_behind_02', speaker: 'rook', text: 'Copy.' } },
    ],
  },
  /** They come because of his gun: empty, reloading or jammed. */
  enemy_pushing: {
    priority: 4,
    cooldownSec: 10,
    lines: [
      { id: 'pp_enemy_pushing_01', speaker: 'pp', text: "They heard that. They're coming.", reply: { id: 'rook_enemy_pushing_01', speaker: 'rook', text: 'Good.' } },
      { id: 'pp_enemy_pushing_02', speaker: 'pp', text: 'Here they come!', reply: { id: 'rook_enemy_pushing_02', speaker: 'rook', text: 'Let them.' } },
    ],
  },
  mag_empty: {
    priority: 5,
    cooldownSec: 15,
    lines: [
      { id: 'pp_mag_empty_01', speaker: 'pp', text: "You're empty.", reply: { id: 'rook_mag_empty_01', speaker: 'rook', text: 'I know.' } },
      { id: 'pp_mag_empty_02', speaker: 'pp', text: 'Magazine is empty. Reload.', reply: { id: 'rook_mag_empty_02', speaker: 'rook', text: 'I can count.' } },
    ],
  },
  weapon_jammed: {
    priority: 5,
    cooldownSec: 20,
    lines: [
      { id: 'pp_weapon_jammed_01', speaker: 'pp', text: "It's jammed. Aye, I can hear it from here.", reply: { id: 'rook_weapon_jammed_01', speaker: 'rook', text: 'Working on it.' } },
      { id: 'pp_weapon_jammed_02', speaker: 'pp', text: 'Stop mashing the trigger and clear it.', reply: { id: 'rook_weapon_jammed_02', speaker: 'rook', text: 'Thanks, PP.' } },
    ],
  },
  // The extras (decision 355): one at a time with one pause for all of them, and only when the radio is quiet.
  weapon_overheating: {
    priority: extraImportance,
    cooldownSec: 60,
    lines: [
      { id: 'pp_weapon_overheating_01', speaker: 'pp', text: "That barrel's cooking. Ease off.", reply: { id: 'rook_weapon_overheating_01', speaker: 'rook', text: 'Tell them to ease off.' } },
      { id: 'pp_weapon_overheating_02', speaker: 'pp', text: "You're running hot, Rook.", reply: { id: 'rook_weapon_overheating_02', speaker: 'rook', text: 'Keeps my hands warm.' } },
    ],
  },
  /** He looked at the magazine in the gun, and there is little in it. */
  mag_checked_low: {
    priority: extraImportance,
    cooldownSec: 20,
    lines: [
      { id: 'pp_mag_checked_low_01', speaker: 'pp', text: "That one's nearly dry.", reply: { id: 'rook_mag_checked_low_01', speaker: 'rook', text: 'Nearly.' } },
      { id: 'pp_mag_checked_low_02', speaker: 'pp', text: 'Not much left in there.', reply: { id: 'rook_mag_checked_low_02', speaker: 'rook', text: 'Enough.' } },
    ],
  },
  grenade_looted: {
    priority: extraImportance,
    cooldownSec: 20,
    lines: [
      { id: 'pp_grenade_looted_01', speaker: 'pp', text: 'Finders keepers.', reply: { id: 'rook_grenade_looted_01', speaker: 'rook', text: "They won't miss it." } },
      { id: 'pp_grenade_looted_02', speaker: 'pp', text: 'Oh, a present.', reply: { id: 'rook_grenade_looted_02', speaker: 'rook', text: "They shouldn't have." } },
    ],
  },
  knife_kill: {
    priority: extraImportance,
    cooldownSec: 20,
    lines: [
      { id: 'pp_knife_kill_01', speaker: 'pp', text: 'Up close. Nice.', reply: { id: 'rook_knife_kill_01', speaker: 'rook', text: 'He was in the way.' } },
      { id: 'pp_knife_kill_02', speaker: 'pp', text: 'A knife? Really?', reply: { id: 'rook_knife_kill_02', speaker: 'rook', text: 'Saves ammo.' } },
    ],
  },
  glass_broken_near: {
    priority: extraImportance,
    cooldownSec: 40,
    lines: [
      { id: 'pp_glass_broken_near_01', speaker: 'pp', text: 'Mind the glass.', reply: { id: 'rook_glass_broken_near_01', speaker: 'rook', text: 'Which glass?' } },
      { id: 'pp_glass_broken_near_02', speaker: 'pp', text: 'That sounded expensive.', reply: { id: 'rook_glass_broken_near_02', speaker: 'rook', text: 'Send me the bill.' } },
    ],
  },
  /** He holds one spot for very long in a fight. */
  idle_too_long: {
    priority: extraImportance,
    cooldownSec: 60,
    lines: [
      { id: 'pp_idle_too_long_01', speaker: 'pp', text: 'You planning to live there?', reply: { id: 'rook_idle_too_long_01', speaker: 'rook', text: "It's a good spot." } },
      { id: 'pp_idle_too_long_02', speaker: 'pp', text: "That spot's getting old, Rook.", reply: { id: 'rook_idle_too_long_02', speaker: 'rook', text: 'So am I.' } },
    ],
  },
} satisfies Record<string, DialogueTrigger>;

export type TriggerName = keyof typeof dialogueLines;

/** The orange of an enemy grenade's warnings: its trail, its marker on the HUD and "Frag out!". */
export const grenadeColour = '#ffb040';

/** An enemy's role in his subtitle, before his surname. */
export const roleNames: Record<Role, string> = { leader: 'Leader', trooper: 'Trooper', flanker: 'Flanker', heavy: 'Heavy' };

/**
 * What the enemies shout, by what they are really doing. They have a channel of their own, so these priorities count only
 * among themselves. Left and right are the speaker's own, as he faces Rook (decision 351).
 */
export const contractorLines = {
  grenade_out: {
    priority: 1,
    cooldownSec: 0,
    lines: [
      { id: 'contractor_grenade_out_01', speaker: 'contractor', text: 'Frag out!', colour: grenadeColour },
      { id: 'contractor_grenade_out_02', speaker: 'contractor', text: 'Grenade out!', colour: grenadeColour },
    ],
  },
  flank_left: {
    priority: 2,
    cooldownSec: 5,
    lines: [
      { id: 'contractor_flank_left_01', speaker: 'contractor', text: 'Flanking left!' },
      { id: 'contractor_flank_left_02', speaker: 'contractor', text: 'Going round left!' },
    ],
  },
  flank_right: {
    priority: 2,
    cooldownSec: 5,
    lines: [
      { id: 'contractor_flank_right_01', speaker: 'contractor', text: 'Flanking right!' },
      { id: 'contractor_flank_right_02', speaker: 'contractor', text: 'Going round right!' },
    ],
  },
  /** The leader sends somebody round (6.2d): left and right are those of the one he sends. */
  order_left: {
    priority: 2,
    cooldownSec: 5,
    lines: [
      { id: 'contractor_order_left_01', speaker: 'contractor', text: '{name}! Go left!' },
      { id: 'contractor_order_left_02', speaker: 'contractor', text: '{name}! Left side!' },
    ],
  },
  order_right: {
    priority: 2,
    cooldownSec: 5,
    lines: [
      { id: 'contractor_order_right_01', speaker: 'contractor', text: '{name}! Go right!' },
      { id: 'contractor_order_right_02', speaker: 'contractor', text: '{name}! Right side!' },
    ],
  },
  player_dry: {
    priority: 3,
    cooldownSec: 6,
    lines: [
      { id: 'contractor_player_dry_01', speaker: 'contractor', text: "He's dry, push!" },
      { id: 'contractor_player_dry_02', speaker: 'contractor', text: "He's out, go!" },
    ],
  },
  player_reloading: {
    priority: 3,
    cooldownSec: 6,
    lines: [
      { id: 'contractor_player_reloading_01', speaker: 'contractor', text: "He's reloading, push!" },
      { id: 'contractor_player_reloading_02', speaker: 'contractor', text: 'He is reloading, go!' },
    ],
  },
  player_jammed: {
    priority: 3,
    cooldownSec: 6,
    lines: [
      { id: 'contractor_player_jammed_01', speaker: 'contractor', text: "Weapon's down, go!" },
      { id: 'contractor_player_jammed_02', speaker: 'contractor', text: "His gun's jammed, push!" },
    ],
  },
  grenade_spotted: {
    priority: 3,
    cooldownSec: 4,
    lines: [
      { id: 'contractor_grenade_spotted_01', speaker: 'contractor', text: 'Grenade, move!' },
      { id: 'contractor_grenade_spotted_02', speaker: 'contractor', text: 'Grenade! Get out!' },
    ],
  },
  squadmate_down: {
    priority: 4,
    cooldownSec: 4,
    lines: [
      { id: 'contractor_squadmate_down_01', speaker: 'contractor', text: '{name}! Man down!' },
      { id: 'contractor_squadmate_down_02', speaker: 'contractor', text: '{name}! Talk to me!' },
    ],
  },
  leader_down: {
    priority: 3,
    cooldownSec: 4,
    lines: [
      { id: 'contractor_leader_down_01', speaker: 'contractor', text: "{name}! Leader's down!" },
      { id: 'contractor_leader_down_02', speaker: 'contractor', text: '{name}! He got the leader!' },
    ],
  },
  need_cover: {
    priority: 4,
    cooldownSec: 6,
    lines: [
      { id: 'contractor_need_cover_01', speaker: 'contractor', text: 'Need cover!' },
      { id: 'contractor_need_cover_02', speaker: 'contractor', text: "I'm stuck, cover me!" },
    ],
  },
  player_lost: {
    priority: 4,
    cooldownSec: 10,
    lines: [
      { id: 'contractor_player_lost_01', speaker: 'contractor', text: 'Lost him!' },
      { id: 'contractor_player_lost_02', speaker: 'contractor', text: "Where'd he go?" },
    ],
  },
  reloading: {
    priority: 5,
    cooldownSec: 6,
    lines: [
      { id: 'contractor_reloading_01', speaker: 'contractor', text: 'Reloading!' },
      { id: 'contractor_reloading_02', speaker: 'contractor', text: 'Changing mags!' },
    ],
  },
  advance_start: {
    priority: 5,
    cooldownSec: 8,
    lines: [
      { id: 'contractor_advance_start_01', speaker: 'contractor', text: 'Moving!' },
      { id: 'contractor_advance_start_02', speaker: 'contractor', text: "I'm moving!" },
    ],
  },
  suppressed: {
    priority: 5,
    cooldownSec: 8,
    lines: [
      { id: 'contractor_suppressed_01', speaker: 'contractor', text: 'Pinned!' },
      { id: 'contractor_suppressed_02', speaker: 'contractor', text: "I'm pinned!" },
    ],
  },
  contact: {
    priority: 3,
    cooldownSec: 5,
    lines: [
      { id: 'contractor_contact_01', speaker: 'contractor', text: 'Contact!' },
      { id: 'contractor_contact_02', speaker: 'contractor', text: 'There he is!' },
    ],
  },
  contact_again: {
    priority: 3,
    cooldownSec: 5,
    lines: [
      { id: 'contractor_contact_again_01', speaker: 'contractor', text: 'Got him again!' },
      { id: 'contractor_contact_again_02', speaker: 'contractor', text: 'There, I see him!' },
    ],
  },
  flank_spotted: {
    priority: 3,
    cooldownSec: 5,
    lines: [
      { id: 'contractor_flank_spotted_01', speaker: 'contractor', text: 'Shit, he saw me!' },
      { id: 'contractor_flank_spotted_02', speaker: 'contractor', text: "Fuck, I'm spotted!" },
    ],
  },
  badly_hurt: {
    priority: 3,
    cooldownSec: 2,
    lines: [
      { id: 'contractor_badly_hurt_01', speaker: 'contractor', text: "Fuck, I'm hit bad! I have to fall back!" },
      { id: 'contractor_badly_hurt_02', speaker: 'contractor', text: "Shit, I'm bleeding! I have to pull back!" },
    ],
  },
  hit: {
    priority: 4,
    cooldownSec: 2,
    lines: [
      { id: 'contractor_hit_01', speaker: 'contractor', text: "I'm hit!" },
      { id: 'contractor_hit_02', speaker: 'contractor', text: "Shit, I'm hit!" },
    ],
  },
} satisfies Record<CalloutKind, DialogueTrigger>;

/**
 * What an enemy answers a squadmate's shout (6.2b, decision 352), by what he is really doing; which shout gets which answer
 * is in `src/dialogue/answers.ts`. One answer at a time, with one pause for all of them (`answerGapSec`).
 */
export const answerLines = {
  /** Told to cover a move, and firing. */
  covering: {
    priority: 1,
    cooldownSec: 0,
    lines: [
      { id: 'contractor_covering_01', speaker: 'contractor', text: 'Covering fire!' },
      { id: 'contractor_covering_02', speaker: 'contractor', text: "Go, I've got you!" },
    ],
  },
  /** Firing while the other reloads. */
  got_you: {
    priority: 1,
    cooldownSec: 0,
    lines: [
      { id: 'contractor_got_you_01', speaker: 'contractor', text: 'Got you covered!' },
      { id: 'contractor_got_you_02', speaker: 'contractor', text: "I'm on him!" },
    ],
  },
  /** On the move after "push!". */
  going: {
    priority: 1,
    cooldownSec: 0,
    lines: [
      { id: 'contractor_going_01', speaker: 'contractor', text: 'Moving!' },
      { id: 'contractor_going_02', speaker: 'contractor', text: 'On it!' },
    ],
  },
  /** The one the leader sent, on his way (6.2d). */
  on_it: {
    priority: 1,
    cooldownSec: 0,
    lines: [
      { id: 'contractor_on_it_01', speaker: 'contractor', text: 'On it!' },
      { id: 'contractor_on_it_02', speaker: 'contractor', text: 'On my way!' },
    ],
  },
  /** The leader, when somebody fell. */
  keep_on: {
    priority: 1,
    cooldownSec: 0,
    lines: [
      { id: 'contractor_keep_on_01', speaker: 'contractor', text: 'Keep on him!' },
      { id: 'contractor_keep_on_02', speaker: 'contractor', text: 'Stay on him!' },
    ],
  },
  /** Asked for cover, but Rook just sent him back into his own. */
  cant_pinned: {
    priority: 1,
    cooldownSec: 0,
    lines: [
      { id: 'contractor_cant_pinned_01', speaker: 'contractor', text: "Can't, I'm pinned!" },
      { id: 'contractor_cant_pinned_02', speaker: 'contractor', text: "Pinned, can't help!" },
    ],
  },
  /** Asked for cover, but he reloads. */
  cant_reloading: {
    priority: 1,
    cooldownSec: 0,
    lines: [
      { id: 'contractor_cant_reloading_01', speaker: 'contractor', text: "Can't, reloading!" },
      { id: 'contractor_cant_reloading_02', speaker: 'contractor', text: 'Wait, reloading!' },
    ],
  },
} satisfies Record<string, DialogueTrigger>;

export type AnswerName = keyof typeof answerLines;
