import * as THREE from 'three';
import { dialogueConfig } from '../config/dialogue';
import { VoiceBank } from './voiceBank';

export interface SpeakOptions {
  volume: number;
  /** Playback speed: above 1 is a little higher and faster. */
  rate?: number;
  /** The words start this much later. */
  delaySec?: number;
  /** Where the speaker's mouth is. Without it the voice is centred. */
  position?: THREE.Vector3;
  /** The voice comes over the radio. */
  radio?: boolean;
  /** The recording turned out to be broken: nothing is heard. */
  onBroken: () => void;
}

/** Whatever can speak recorded lines, one at a time on each row of subtitles. Tests use a fake one. */
export interface Voices {
  /** The actors' folders there are. */
  readonly folders: readonly string[];
  /** Speaks `clips` one after another, in place of what the row was saying. False, and silence, if one is not there. */
  speak(row: number, clips: readonly string[], options: SpeakOptions): boolean;
  /** Is the row's voice still to be heard? */
  speaking(row: number): boolean;
  moveTo(row: number, position: THREE.Vector3): void;
  stop(row: number): void;
}

type Speaker = THREE.Audio | THREE.PositionalAudio;

const refDistanceM = 4; // inside this distance a voice is at full volume, like every sound in the world
const lowestHz = 20; // the ends of what can be heard: a radio of strength 0 cuts nothing
const highestHz = 20_000;
const curvePoints = 1025;

/** The bend a cheap radio puts into a voice: loud parts are squeezed, the more the higher `drive` is, quiet ones stay as they are. */
export function radioCurve(drive: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(curvePoints);
  const steep = Math.max(drive, 0.01);
  for (let i = 0; i < curvePoints; i++) curve[i] = Math.tanh(steep * ((2 * i) / (curvePoints - 1) - 1)) / steep;
  return curve;
}

// Plays the recorded voices (6.4): one voice per row, through three.js's audio on the game's own listener. The files are
// recorded clean; the radio sound is made here.
export class VoicePlayer implements Voices {
  private listener: THREE.AudioListener | null = null;
  private bank: VoiceBank | null = null;
  private readonly rows: { audio: Speaker; turn: number }[] = [];
  private radio: { low: BiquadFilterNode; high: BiquadFilterNode; bend: WaveShaperNode } | null = null;

  constructor(private readonly scene: THREE.Scene) {}

  /** Once the browser allows sound: starts fetching the recordings. */
  start(listener: THREE.AudioListener): void {
    this.listener = listener;
    this.bank = new VoiceBank(listener.context);
    void this.bank.load();
  }

  get folders(): readonly string[] {
    return this.bank?.folders ?? [];
  }

  speak(row: number, clips: readonly string[], options: SpeakOptions): boolean {
    this.stop(row);
    const { listener, bank } = this;
    if (!listener || !bank || listener.context.state !== 'running' || !bank.has(clips)) return false;
    const entry = (this.rows[row] ??= { audio: this.newAudio(listener, options.position !== undefined), turn: 0 });
    if (options.position) entry.audio.position.copy(options.position);
    const { turn } = entry;
    bank.decode(clips).then(
      (buffer) => {
        if (entry.turn !== turn) return; // cut off before the first word
        const { audio } = entry;
        audio.setBuffer(buffer);
        audio.setVolume(options.volume);
        audio.setPlaybackRate(options.rate ?? 1);
        audio.setFilters(options.radio ? this.radioFilters(listener.context) : []);
        audio.play(options.delaySec ?? 0);
        audio.updateMatrixWorld(true); // only a voice that plays takes its place in the room
      },
      (error: unknown) => {
        console.warn('A line falls back to its built-in sound:', error);
        if (entry.turn === turn) options.onBroken();
      },
    );
    return true;
  }

  speaking(row: number): boolean {
    return (this.rows[row]?.audio.isPlaying ?? false) && this.listener?.context.state === 'running';
  }

  moveTo(row: number, position: THREE.Vector3): void {
    this.rows[row]?.audio.position.copy(position);
  }

  stop(row: number): void {
    const entry = this.rows[row];
    if (!entry) return;
    entry.turn++;
    if (entry.audio.isPlaying) entry.audio.stop();
  }

  private newAudio(listener: THREE.AudioListener, inTheRoom: boolean): Speaker {
    if (!inTheRoom) return new THREE.Audio<GainNode>(listener);
    const audio = new THREE.PositionalAudio(listener);
    audio.setRefDistance(refDistanceM);
    this.scene.add(audio);
    return audio;
  }

  /** A narrow band of sound, a little overdriven. `radioStrength` moves all of it between clean and full. */
  private radioFilters(context: BaseAudioContext): AudioNode[] {
    const { radioStrength: strength, radioLowCutHz, radioHighCutHz, radioDrive } = dialogueConfig;
    if (strength <= 0) return [];
    this.radio ??= {
      low: new BiquadFilterNode(context, { type: 'highpass' }),
      high: new BiquadFilterNode(context, { type: 'lowpass' }),
      bend: new WaveShaperNode(context),
    };
    const { low, high, bend } = this.radio;
    low.frequency.value = lowestHz * (radioLowCutHz / lowestHz) ** strength;
    high.frequency.value = highestHz * (radioHighCutHz / highestHz) ** strength;
    bend.curve = radioCurve(radioDrive * strength);
    return [low, high, bend];
  }
}
