import { Vector3 } from 'three';
import { dialogueConfig } from '../config/dialogue';
import { enemySoundConfig } from '../config/enemySounds';
import type { EventBus } from '../core/events';
import { speakers } from '../data/dialogue';
import type { WeaponEvents } from '../weapons/events';
import type { SoundPlayer } from './soundPlayer';
import type { Rng } from './synth';

const pitchVariationShare = 0.06; // so two shouts do not sound like the same man

// What a line sounds like until voices are recorded: a voice on the radio comes on with a blip (6.1), an enemy gives a
// short, gruff shout from where he stands (6.2), the heavy's deeper. Rook's own lines are silent (decision 349).
export class VoiceSounds {
  private readonly mouth = new Vector3();

  constructor(events: EventBus<WeaponEvents>, player: SoundPlayer, random: Rng = Math.random) {
    events.on('dialogue:started', ({ line, by }) => {
      if (speakers[line.speaker].radio) player.play('radio-blip', { volume: dialogueConfig.blipVolume, note: `${speakers[line.speaker].name} on the radio` });
      if (!by || dialogueConfig.shoutVolume <= 0) return;
      this.mouth.set(by.xM, by.yM + by.heightM, by.zM);
      const rate = (by.role === 'heavy' ? enemySoundConfig.heavyStepPitch : 1) * (1 + (random() * 2 - 1) * pitchVariationShare);
      player.play('enemy-shout', { position: this.mouth, volume: dialogueConfig.shoutVolume, rate, note: `enemy ${by.role}: ${line.text}` });
    });
  }
}
