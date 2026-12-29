import type { Vector3 } from 'three';
import type { FixtureKind } from '../config/fixtures';
import type { Struck } from '../config/impacts';
import type { LeakKind } from '../config/leaks';
import type { Role } from '../config/roles';
import type { EnemyGun } from '../config/enemyGuns';
import type { HitZone } from '../enemies/dummy';
import type { DialogueLine } from '../data/dialogue';
import type { Shouter } from '../dialogue/dialogue';
import type { Pain } from '../enemies/standInEnemy';
import type { Surface } from '../data/greyboxRoom';
import type { MarkAnchor } from '../fx/bulletMarks';
import type { PropBody } from '../props/propBody';
import type { DamageSource } from '../player/playerHealth';
import type { GlassPane } from '../level/glass';
import type { GlassPiece } from '../level/glassPieces';
import type { Noise } from '../stealth/noise';
import type { Blast } from './grenade/blast';
import type { MagazineCheck } from './magazineFeel';

export type GunId = 'rifle' | 'pistol';
/** With rounds left; the same, but the magazine hits the side of the grip first (the P9 only); from empty. */
export type ReloadKind = 'quick' | 'miss' | 'empty';
/**
 * What an enemy can call out (dialogue.md, Contractors). Sent only when the AI really does it (4.14); the lines are in
 * `contractorLines` (6.2). A flank's side is that of the one who goes, as he faces Rook.
 */
export type CalloutKind = 'grenade_out' | 'grenade_spotted' | 'reloading' | 'flank_left' | 'flank_right' | 'order_left' | 'order_right' | 'advance_start' | 'player_dry' | 'player_reloading' | 'player_jammed' | 'squadmate_down' | 'leader_down' | 'suppressed' | 'player_lost' | 'need_cover' | 'contact' | 'contact_again' | 'flank_spotted' | 'hit' | 'badly_hurt';
export type WeaponId = GunId | 'knife';
/** What can lie on the floor to pick up (4.12): a grenade, or a magazine for the rifle or the pistol. */
export type PickupKind = 'grenade' | GunId;

/** Pieces of a pane coming down. `position` (where it was hit) and `direction` (the way the bullet or blast flew) are reused vectors. */
export interface GlassHit {
  pane: GlassPane;
  position: Vector3;
  direction: Vector3;
  fallen: readonly GlassPiece[];
  by: 'player' | 'enemy' | 'blast';
}

/** Where a shot went, for effects (and later sound and enemy hearing). The vectors are reused: read them straight away. */
export interface ShotLanded {
  /** Where the tracer starts: the gun's muzzle. */
  muzzle: Vector3;
  /** Where the bullet ended: the surface it hit, or the end of its range. */
  end: Vector3;
  /** True if it hit a wall, prop or the floor (a bullet mark goes there); `normal` is then the surface direction. */
  hit: boolean;
  normal: Vector3;
  /** Who fired it. Only the player's bullets make a noise enemies hear. */
  shooter: 'player' | 'enemy';
}

export type WeaponEvents = {
  /** A round left a gun. The shooter works out where it went. The P9 is suppressed: the noise system will know from `weapon`. */
  'weapon:fired': { weapon: GunId; /** The gun's heat after this shot, 0 to 100. A hot gun rattles. */ heat: number };
  /** The knife was swung. The strike works out what it hit. */
  'weapon:swing': { slash: number };
  /** The blade of that swing gets there: now it hits what is in reach. */
  'weapon:slash-lands': undefined;
  /** The trigger was pulled on an empty gun. Enemies will hear this later. */
  'weapon:empty-click': undefined;
  /** A reload began. `durationSec` is all of it; `rackShare` is the share at the end that is the rack of an empty gun. */
  'weapon:reload-started': { weapon: GunId; durationSec: number; rackShare: number; /** The magazine hits the side of the grip first (the P9, under pressure). */ missed?: boolean };
  /** The player started checking the magazine; it takes `durationSec`. */
  'weapon:check-started': { weapon: GunId; durationSec: number };
  /** The put-back of the magazine began (R was let go, or the check ran through); `remainingSec` is how long it has left. */
  'weapon:check-returning': { weapon: GunId; remainingSec: number };
  /** The player started inspecting the weapon; it takes `durationSec`. */
  'weapon:inspect-started': { weapon: WeaponId; durationSec: number };
  /** The inspect is over, or gave way to something else. */
  'weapon:inspect-ended': undefined;
  /** A reload or a magazine check was stopped before it finished (switching weapon, sprinting). */
  'weapon:interrupted': { weapon: GunId };
  'weapon:reloaded': undefined;
  /** The gun jammed instead of firing: the chambered round is stuck. Enemies will hear this later. */
  'weapon:jammed': { weapon: GunId };
  /** The trigger was pulled on a jammed gun: a dead click. */
  'weapon:jam-click': { weapon: GunId };
  /** One fast rack while clearing a jam: `tap` of `taps` done. */
  'weapon:rack': { weapon: GunId; tap: number; taps: number; /** The hand first has to reach the handle. */ reachSec: number };
  /** The jam is cleared and the gun is ready (the P9: once both hands are back on it). */
  'weapon:jam-cleared': { weapon: GunId };
  /** The round that would not fire flies out of the gun. */
  'weapon:round-thrown-out': { weapon: GunId };
  /** The player looked at the magazine in the gun and the spares and judged how full each is (rough words, never numbers). */
  'weapon:magazine-checked': { check: MagazineCheck };
  /** The weapon in hand is being put away; another comes up after it. */
  'weapon:hiding': { weapon: WeaponId };
  /** A different weapon was taken out. `slideMoves`: its draw works the slide (the P9's own draw, with a round ready). */
  'weapon:switched': { weapon: WeaponId; slideMoves?: boolean };
  'shot:landed': ShotLanded;
  /**
   * What a bullet that hit something hit (5.8 part D): the surface and its colour, for what flies off, the mark and the sound.
   * `on`: the loose prop it hit, 'gap' for the air inside a prop's box, null for the level. The vectors are reused.
   */
  'bullet:struck': { surface: Struck; colour: string; position: Vector3; normal: Vector3; on: MarkAnchor | 'gap' | null };
  /** An enemy fired a round from its muzzle at `position` (a reused vector), from `gun`. For its gunshot sound, and for who really covers whom (6.2b). */
  'enemy:fired': { by: Shouter; position: Vector3; gun: EnemyGun };
  /**
   * An enemy took a step (4.14): where its foot came down (a reused vector), on what, which foot, and how it moves.
   * Timed by distance moved until enemy animation (7b).
   */
  /** An enemy began (`start`) or finished (`end`) a reload of its `gun`, at `position` (a reused vector), 4.16. For its sounds. */
  'enemy:reload': { phase: 'start' | 'end'; position: Vector3; gun: EnemyGun };
  'enemy:step': { position: Vector3; surface: Surface; foot: 0 | 1; role: Role; gait: 'walk' | 'run' | 'crouch' };
  /**
   * A callout (4.14): an enemy really started doing `kind`. `speaker` is the enemy who says it; `about` the one he names, if
   * he names one (6.2d): who fell, or whom he sends.
   */
  'enemy:callout': { kind: CalloutKind; speaker: Shouter; about?: Shouter };
  /** `by` sets off to flank Rook and will come out at `spot` (6.3). For PP, who sees it on the cameras. */
  'enemy:flanks': { by: Shouter; spot: { readonly xM: number; readonly zM: number } };
  /** Suppressing fire landed on one side of Rook's cover (4.9): `anchor` is where he hides, `side` points to that side. */
  'cover:pinned': { anchor: Vector3; side: Vector3 };
  /** An enemy was hurt and lives, flinched, or died of it (6.2c), for its voice. Not sent when it is killed outright. */
  'enemy:pain': { by: Shouter; kind: Pain };
  /** An enemy round passed close by Rook's head without hitting him (4.5): `position` is the nearest point of its path. */
  'shot:near-miss': { position: Vector3; distanceM: number; /** His exposure then, 0 to 1: the crack is louder as it rises. */ exposure: number };
  /** An enemy is about to peek out of cover (the tell, 4.4): a sound from `position` (a reused vector) warns the player. */
  'enemy:peek-tell': { position: Vector3 };
  /** An enemy let go of a grenade at `position` (a reused vector), 4.12. For the sound; "Frag out!" is the callout `grenade_out`. */
  'enemy:grenade-thrown': { position: Vector3 };
  /** The enemy `by` went down at `position` (a reused vector) carrying `grenades`: what it drops (4.12) listens. */
  'enemy:downed': { by: Shouter; position: Vector3; role: Role; grenades: number };
  /** Rook walked over a dropped item and took it (4.12): a grenade, or a magazine for one of his guns. */
  'pickup:taken': { kind: PickupKind };
  /** A weapon hit a target. Hit markers (and later sound) listen. */
  'target:hit': { zone: HitZone; killed: boolean; weapon: WeaponId | 'grenade' | 'light' };
  /** The player made a sound enemies could hear, at `position`, carrying `radiusM`. Enemy hearing (4.10) listens to this. */
  'noise:made': Noise;
  /** G was pressed with a grenade and the pin is out. */
  'grenade:pin': undefined;
  /** G is still held with the arm back: the lever flies off and the fuse burns in his hand (cooking). */
  'grenade:lever': undefined;
  /** A tick while cooking, faster as the fuse burns down. */
  'grenade:tick': undefined;
  /** The grenade leaves the hand (or goes off in it: nothing left). The grenade system then flies it and says `grenade:thrown`. */
  'grenade:release': { fuseLeftSec: number };
  'grenade:thrown': { position: Vector3; velocity: Vector3 };
  /** The stretch a grenade flew this update, for the glass it goes through (5.7). The vectors are reused. */
  'grenade:flew': { from: Vector3; to: Vector3; by: 'player' | 'enemy' };
  /** A grenade bounced off a surface at `speedMps` into it. The position vector is reused. */
  'grenade:bounced': { position: Vector3; speedMps: number };
  /** An enemy grenade's warning beep, from where it is (4.12). The position vector is reused. */
  'grenade:beep': { position: Vector3 };
  /** A grenade went off. Glass (phase 5) and enemies (4.12) will react to this; enemies hear it too. The position vector is reused. */
  'grenade:exploded': Blast;
  /** A bullet hit the gas store or a gas bottle, the piece `id` of the level, 5.8 part C. */
  'gas:hit': { id: string; position: Vector3; direction: Vector3; by: 'player' | 'enemy' };
  /** It burns now, out of the hole at `position` along `direction` and from its top (reused vectors). It goes off in a moment. */
  'gas:lit': { id: string; position: Vector3; direction: Vector3; top: Vector3 };
  /** It went off (its blast is a `grenade:exploded`): what is left is a burnt shell. */
  'gas:exploded': { id: string; position: Vector3 };
  /** A bullet knocked the `fallen` pieces out of a pane (5.6C), at `position`, flying along `direction` (reused vectors). The rest stands. */
  'glass:cracked': GlassHit;
  /** The last of a pane came down (5.4), shot out or by a blast: the `fallen` pieces were what still stood. */
  'glass:broken': GlassHit;
  /** A piece of decoration hit the ground at `speedMps` (5.5e), at `position` (a reused vector). `by` set it moving. */
  'prop:landed': { position: Vector3; speedMps: number; by: 'player' | 'enemy' | 'blast' | 'world' };
  /**
   * Glassware shattered or a paper stack burst (5.5e) at `position` (a reused vector), flung along `direction`; `floorY`
   * is the ground under it, where its pieces come to rest. The piece is gone until a restart.
   */
  'prop:broken': { position: Vector3; direction: Vector3; floorY: number; kind: 'glass' | 'paper'; by: 'player' | 'enemy' | 'blast' | 'world' };
  /**
   * A lamp or another electric fixture broke (5.8), at `position`, its sparks flying along `normal` (reused vectors).
   * `index` is its place in the level's `dressing` list. It stays broken until a restart.
   */
  'fixture:broken': { index: number; kind: FixtureKind | 'screen'; position: Vector3; normal: Vector3; by: 'player' | 'enemy' | 'blast' };
  /** A fixture's light went out or came back (5.8): a shot lamp flickers before it stays dark, a restart lights all again. */
  'fixture:lit': { index: number; lit: boolean };
  /** One of the two cables of a hanging strip light snapped, at its upper end `position` (a reused vector). */
  'light:cable-snapped': { position: Vector3; by: 'player' | 'enemy' | 'blast' };
  /** A strip light that lost both cables came down on something, at `position` (a reused vector). */
  'light:crashed': { position: Vector3; by: 'player' | 'enemy' | 'blast' };
  /** A server rack or a computer cabinet was hit at `position`, on a side facing `normal` (reused vectors): it burns there (5.8). */
  'electrics:hit': { position: Vector3; normal: Vector3 };
  /** Broken electrics sparked again, a while after the hit (5.8). */
  'electrics:sparked': { position: Vector3 };
  /**
   * A pipe, tank, bottle or extinguisher was holed at `position` and blows out along `direction` (reused vectors), 5.8
   * part B. `follow`: the loose prop it is in, which goes on moving.
   */
  'leak:started': { kind: LeakKind; position: Vector3; direction: Vector3; follow?: PropBody };
  /** A blast hurt the player by `damage` (the health system has already taken it). */
  'player:blast': { damage: number; distanceM: number };
  /** The player took damage; `health` is what is left. The screen effects (3.3) and PP's lines (phase 6) listen. */
  'player:damaged': { amount: number; health: number; source: DamageSource; /** Where the shot came from, for the damage direction arc. */ from?: Vector3 };
  /** A heal item was used: `amount` was added, `health` is the total. PP's lines (phase 6) listen. */
  'player:healed': { amount: number; health: number };
  /** The pin of a heal item is out: the use has begun (it takes `healUseSec`). */
  'heal:started': undefined;
  /** The player's health reached 0. */
  'player:died': { source: DamageSource };
  /** A blast went off close to the player: his ears ring for `durationSec`. The sound is added later. */
  'player:deafened': { intensity: number; durationSec: number };
  /** A footstep: `foot` alternates 0 and 1. The sound and the noise service listen. The position vector is a copy. */
  'player:step': { kind: 'walk' | 'crouch' | 'sprint'; surface: Surface; foot: 0 | 1; position: Vector3 };
  /** A slide began. */
  'player:slid': { surface: Surface; position: Vector3 };
  /** A vault or a climb began. */
  'player:mantled': { kind: 'vault' | 'climb'; position: Vector3 };
  /** The player came down onto something after being in the air, at `speedMps` downward. */
  'player:landed': { speedMps: number; surface: Surface; position: Vector3 };
  /** A spent casing bounced off a surface, at `speedMps` into it. For the clink. The position vector is reused. */
  'casing:bounced': { position: Vector3; speedMps: number };
  /**
   * Somebody started to say a line (6.1), one of `trigger`'s; `by`: the enemy who shouts it, if it is one. The voices' sounds listen; the
   * subtitle is drawn from the dialogue's `current`.
   */
  'dialogue:started': { trigger: string; line: DialogueLine; by: Shouter | null; about: Shouter | null };
};
