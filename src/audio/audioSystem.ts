import * as THREE from 'three';
import { audioConfig } from '../config/audio';
import { resumeAudio, suspendAudio } from '../platform/audio';
import { recipes, type SoundGroup, type SoundName } from './recipes';
import { SoundBank } from './soundBank';
import type { PlayOptions, SoundPlayer } from './soundPlayer';
import { VoicePlayer } from './voicePlayer';

const plainVoices = 20; // sounds that can play at once without a position (your own gun and handling)
const spatialVoices = 16; // sounds that can play at once in the world (shots, impacts, tells, grenades)
const stepVoices = 12; // footsteps and other movement (Rook's and the enemies'): their own voices, so a step never cuts off a shot or a beep (4.14)
const duckFadeSec = 0.6; // the lowering fades back over this long at the end
const spatialRefDistanceM = 4; // inside this distance a positional sound is at full volume; beyond it, it fades

/**
 * Which busy voice a new sound at `newM` metres should take over: the one playing farthest away, if it is farther than the
 * new sound; -1 if every one is nearer (the new sound is dropped). For the footstep voices (4.14).
 */
export function farthestBeyond(playingM: readonly number[], newM: number): number {
  let index = -1;
  let farthestM = newM;
  playingM.forEach((distanceM, i) => {
    if (distanceM > farthestM) {
      farthestM = distanceM;
      index = i;
    }
  });
  return index;
}

const groupVolume = (group: SoundGroup): number =>
  group === 'weapon'
    ? audioConfig.weaponVolume
    : group === 'handling'
      ? audioConfig.handlingVolume
      : group === 'movement'
        ? audioConfig.movementVolume
        : audioConfig.impactVolume;

// The game's sound: three.js's built-in audio on a listener that rides on the camera, with a fixed number of voices
// (so nothing is created while shooting). Sounds in the world are positional, so they come from where they happen.
// Nothing starts until `unlock` is called from the Play click (the browser rule; see platform/audio.ts).
export class AudioSystem implements SoundPlayer {
  /** The recorded voices (6.4). */
  readonly voices: VoicePlayer;
  private listener: THREE.AudioListener | null = null;
  private bank: SoundBank | null = null;
  private plain: THREE.Audio[] = [];
  private spatial: THREE.PositionalAudio[] = [];
  private steps: THREE.PositionalAudio[] = [];
  private readonly ear = new THREE.Vector3();
  private readonly distancesM: number[] = [];
  private nextPlain = 0;
  private nextSpatial = 0;
  private duckShare = 0;
  private duckLeftSec = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
  ) {
    this.voices = new VoicePlayer(scene);
  }

  /** Call from inside the Play click: starts the sound system the first time, and resumes it after a pause. */
  unlock(): void {
    if (!this.listener) this.create();
    resumeAudio(this.listener!.context as AudioContext);
  }

  /** True when sound can really be heard: the audio has started and is not suspended. */
  get running(): boolean {
    return this.listener !== null && this.listener.context.state === 'running';
  }

  /** Lowers everything by `share` for `seconds` (ringing ears). A longer or stronger one wins over a weaker one still running. */
  duck(share: number, seconds: number): void {
    if (seconds > this.duckLeftSec) this.duckLeftSec = seconds;
    this.duckShare = Math.max(this.duckShare, Math.min(Math.max(share, 0), 1));
  }

  /** Once per game update: counts the ducking down. */
  update(dtSec: number): void {
    if (this.duckLeftSec <= 0) return;
    this.duckLeftSec = Math.max(this.duckLeftSec - dtSec, 0);
    if (this.duckLeftSec === 0) this.duckShare = 0;
  }

  /** Freezes the sound while the game is paused. */
  suspend(): void {
    if (this.listener) suspendAudio(this.listener.context as AudioContext);
  }

  play(name: SoundName, options: PlayOptions = {}): void {
    const listener = this.listener;
    const buffer = this.bank?.pick(name);
    if (!listener || !buffer || listener.context.state !== 'running') return;

    // While the ears ring everything else is lowered; the ducking fades out over its last moments.
    const duck = this.duckShare * Math.min(this.duckLeftSec / duckFadeSec, 1);
    listener.setMasterVolume(audioConfig.masterVolume * (1 - duck));
    const volume = (options.volume ?? 1) * groupVolume(recipes[name].group);
    const voice = !options.position ? this.nextPlainVoice()
      : recipes[name].group === 'movement' ? this.stepVoiceFor(options.position)
      : this.nextSpatialVoice();
    if (!voice) return; // every footstep voice is busy with a nearer step
    if (voice.isPlaying) voice.stop(); // all voices busy: the oldest is cut off
    voice.setBuffer(buffer);
    voice.setVolume(volume);
    voice.setPlaybackRate(options.rate ?? 1);
    if (options.position && voice instanceof THREE.PositionalAudio) {
      voice.position.copy(options.position);
      voice.updateMatrixWorld(true);
    }
    voice.play();
  }

  /** Dev panel: play a sound on its own, even while the game is paused (this runs from a button click). */
  preview(name: SoundName): void {
    if (!this.listener) this.create();
    resumeAudio(this.listener!.context as AudioContext);
    this.play(name);
  }

  private create(): void {
    const listener = new THREE.AudioListener();
    this.camera.add(listener); // the listener rides on the camera: sounds are placed around the player's head
    listener.setMasterVolume(audioConfig.masterVolume);
    this.listener = listener;
    this.bank = new SoundBank(listener.context);
    for (let i = 0; i < plainVoices; i++) this.plain.push(new THREE.Audio(listener));
    for (let i = 0; i < spatialVoices + stepVoices; i++) {
      const voice = new THREE.PositionalAudio(listener);
      voice.setRefDistance(spatialRefDistanceM);
      this.scene.add(voice);
      (i < spatialVoices ? this.spatial : this.steps).push(voice);
    }
    void this.bank.loadRecordings(); // real files, if any, replace the built-in sounds when they have loaded
    this.voices.start(listener);
  }

  private nextPlainVoice(): THREE.Audio {
    const free = this.plain.find((voice) => !voice.isPlaying);
    if (free) return free;
    this.nextPlain = (this.nextPlain + 1) % this.plain.length;
    return this.plain[this.nextPlain];
  }

  /** A footstep voice: a free one, or else the one playing farthest away if the new step is nearer; null if none. */
  private stepVoiceFor(position: THREE.Vector3): THREE.PositionalAudio | null {
    const free = this.steps.find((voice) => !voice.isPlaying);
    if (free) return free;
    this.camera.getWorldPosition(this.ear);
    this.distancesM.length = 0;
    for (const voice of this.steps) this.distancesM.push(voice.position.distanceTo(this.ear));
    const index = farthestBeyond(this.distancesM, position.distanceTo(this.ear));
    return index < 0 ? null : this.steps[index];
  }

  private nextSpatialVoice(): THREE.PositionalAudio {
    const free = this.spatial.find((voice) => !voice.isPlaying);
    if (free) return free;
    this.nextSpatial = (this.nextSpatial + 1) % this.spatial.length;
    return this.spatial[this.nextSpatial];
  }
}
