import { Vector3 } from 'three';
import { dialogueConfig } from '../config/dialogue';
import { enemySoundConfig } from '../config/enemySounds';
import type { EventBus } from '../core/events';
import { speakers } from '../data/dialogue';
import type { Shouter } from '../dialogue/dialogue';
import type { Pain } from '../enemies/standInEnemy';
import type { WeaponEvents } from '../weapons/events';
import type { SoundName } from './recipes';
import type { SoundPlayer } from './soundPlayer';
import type { Rng } from './synth';

const pitchVariationShare = 0.06; // so two shouts do not sound like the same man
const painSounds: Record<Pain, SoundName> = { hurt: 'enemy-grunt', flinch: 'enemy-cry', death: 'enemy-death' };

// What a voice sounds like until voices are recorded: one on the radio comes on with a blip (6.1), an enemy gives a short,
// gruff shout from where he stands (6.2), the heavy's deeper, and a grunt, a cry or a groan when he is hurt (6.2c). One
// mouth makes one sound at a time: a cry is also the voice of the line that comes with it, and in a spray of hits only
// some are grunted at. Rook's own lines are silent (decision 349).
export class VoiceSounds {
  private readonly mouth = new Vector3();
  private nowSec = 0;
  /** Until when an enemy's last grunt or cry fills his mouth. */
  private readonly busyUntilSec = new Map<Shouter, number>();

  constructor(
    events: EventBus<WeaponEvents>,
    private readonly player: SoundPlayer,
    private readonly random: Rng = Math.random,
  ) {
    events.on('dialogue:started', ({ line, by }) => {
      if (speakers[line.speaker].radio) player.play('radio-blip', { volume: dialogueConfig.blipVolume, note: `${speakers[line.speaker].name} on the radio` });
      if (by && !this.busy(by)) this.play(by, 'enemy-shout', dialogueConfig.shoutVolume, line.text);
    });
    events.on('enemy:pain', ({ by, kind }) => {
      if (kind === 'hurt' && this.busy(by)) return;
      this.play(by, painSounds[kind], dialogueConfig.painVolume, kind);
      this.busyUntilSec.set(by, this.nowSec + dialogueConfig.painGapSec);
    });
  }

  /** Once per game update. */
  update(dtSec: number): void {
    this.nowSec += dtSec;
  }

  private busy(by: Shouter): boolean {
    return this.nowSec < (this.busyUntilSec.get(by) ?? 0);
  }

  private play(by: Shouter, sound: SoundName, volume: number, what: string): void {
    if (volume <= 0) return;
    this.mouth.set(by.xM, by.yM + by.heightM, by.zM);
    const rate = (by.role === 'heavy' ? enemySoundConfig.heavyStepPitch : 1) * (1 + (this.random() * 2 - 1) * pitchVariationShare);
    this.player.play(sound, { position: this.mouth, volume, rate, note: `enemy ${by.role}: ${what}` });
  }
}
