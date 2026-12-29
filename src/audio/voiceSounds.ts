import { Vector3 } from 'three';
import { dialogueConfig } from '../config/dialogue';
import { enemySoundConfig } from '../config/enemySounds';
import type { EventBus } from '../core/events';
import { speakers, type DialogueLine } from '../data/dialogue';
import type { Shouter } from '../dialogue/dialogue';
import type { Pain } from '../enemies/standInEnemy';
import type { WeaponEvents } from '../weapons/events';
import type { SoundName } from './recipes';
import type { SoundPlayer } from './soundPlayer';
import type { Rng } from './synth';
import { clipsFor, folderFor, pitchFor } from './voiceFiles';
import type { Voices } from './voicePlayer';

const pitchVariationShare = 0.06; // so two shouts do not sound like the same man
const painSounds: Record<Pain, SoundName> = { hurt: 'enemy-grunt', flinch: 'enemy-cry', death: 'enemy-death' };

/** One row of subtitles: what is being said on it. */
interface Row {
  readonly current: DialogueLine | null;
}

// What a voice sounds like. A line with a recording is spoken (6.4): PP over the radio, Rook clean, an enemy from where he
// stands, and the voice stops when its line does. A line without one: a voice on the radio comes on with a blip (6.1), an
// enemy gives a short, gruff shout (6.2), the heavy's deeper, and Rook is silent (decision 349). Enemies also grunt, cry
// and groan when they are hurt (6.2c). One mouth makes one sound at a time: a cry cuts off his words, the words that come
// with it wait until it is over, and in a spray of hits only some are grunted at.
export class VoiceSounds {
  private readonly mouth = new Vector3();
  private nowSec = 0;
  /** Until when an enemy's last grunt or cry fills his mouth. */
  private readonly busyUntilSec = new Map<Shouter, number>();
  /** Per row, the line whose recording is being spoken. */
  private readonly spoken: ({ line: DialogueLine; by: Shouter | null } | null)[] = [];

  constructor(
    events: EventBus<WeaponEvents>,
    private readonly player: SoundPlayer,
    private readonly rows: readonly Row[] = [],
    private readonly voices: Voices | null = null,
    private readonly random: Rng = Math.random,
  ) {
    events.on('dialogue:started', ({ line, by, about }) => {
      if (!this.speak(line, by, about)) this.standIn(line, by);
    });
    events.on('enemy:pain', ({ by, kind }) => {
      const row = this.spoken.findIndex((said, i) => said?.by === by && voices?.speaking(i));
      if (kind === 'hurt' && (row >= 0 || this.busy(by))) return;
      if (row >= 0) this.hush(row);
      this.play(by, painSounds[kind], dialogueConfig.painVolume, kind);
      this.busyUntilSec.set(by, this.nowSec + dialogueConfig.painGapSec);
    });
  }

  /** Once per game update: a voice stops with its line, and an enemy's moves with him. */
  update(dtSec: number): void {
    this.nowSec += dtSec;
    this.spoken.forEach((said, row) => {
      if (!said) return;
      if (this.rows[row].current !== said.line) this.hush(row);
      else if (said.by) this.voices?.moveTo(row, this.mouthOf(said.by));
    });
  }

  /** Is the line on this row still being spoken? */
  speaking(row: Row): boolean {
    const i = this.rows.indexOf(row);
    return !!this.spoken[i] && !!this.voices?.speaking(i);
  }

  /** Speaks the line's recording, if there is one in this voice. */
  private speak(line: DialogueLine, by: Shouter | null, about: Shouter | null): boolean {
    const row = this.rows.findIndex(({ current }) => current === line);
    if (row < 0 || !this.voices) return false;
    this.hush(row);
    const folder = by && folderFor(by, this.voices.folders);
    if (by && !folder) return false;
    const started = this.voices.speak(row, clipsFor(line, folder, about), {
      volume: by ? dialogueConfig.shoutVolume : dialogueConfig.voiceVolume,
      rate: by ? pitchFor(by.name, pitchVariationShare) : 1,
      delaySec: by ? Math.max((this.busyUntilSec.get(by) ?? 0) - this.nowSec, 0) : 0,
      position: by ? this.mouthOf(by) : undefined,
      radio: speakers[line.speaker].radio,
      onBroken: () => {
        this.spoken[row] = null;
        this.standIn(line, by);
      },
    });
    if (started) this.spoken[row] = { line, by };
    return started;
  }

  private hush(row: number): void {
    this.voices?.stop(row);
    this.spoken[row] = null;
  }

  /** What a line without a recording sounds like. */
  private standIn(line: DialogueLine, by: Shouter | null): void {
    const { name, radio } = speakers[line.speaker];
    if (radio) this.player.play('radio-blip', { volume: dialogueConfig.blipVolume, note: `${name} on the radio` });
    if (by && !this.busy(by)) this.play(by, 'enemy-shout', dialogueConfig.shoutVolume, line.text);
  }

  private busy(by: Shouter): boolean {
    return this.nowSec < (this.busyUntilSec.get(by) ?? 0);
  }

  private mouthOf(by: Shouter): Vector3 {
    return this.mouth.set(by.xM, by.yM + by.heightM, by.zM);
  }

  private play(by: Shouter, sound: SoundName, volume: number, what: string): void {
    if (volume <= 0) return;
    const rate = (by.role === 'heavy' ? enemySoundConfig.heavyStepPitch : 1) * (1 + (this.random() * 2 - 1) * pitchVariationShare);
    this.player.play(sound, { position: this.mouthOf(by), volume, rate, note: `enemy ${by.role}: ${what}` });
  }
}
