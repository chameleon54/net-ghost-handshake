import * as THREE from 'three';

// Plays finished animation clips by the clock the game gives it (7c.1b, decision 315), not by its own: a reload clip takes
// exactly as long as the rules say. Three's AnimationMixer is not used, because it does not write a value again that has
// not changed, and the hands are moved further by code after the clip.

interface Channel {
  target: THREE.Object3D;
  turns: boolean;
  read: THREE.Interpolant;
  /** Where the clip starts: `add` lays the movement away from here over the pose. */
  first: Float32Array;
}

export class ClipPlayer {
  private readonly clips = new Map<string, Channel[]>();
  private readonly lengthsSec = new Map<string, number>();

  constructor(root: THREE.Object3D, animations: readonly THREE.AnimationClip[]) {
    for (const clip of animations) {
      const channels: Channel[] = [];
      for (const track of clip.tracks) {
        const dot = track.name.lastIndexOf('.');
        const target = root.getObjectByName(track.name.slice(0, dot));
        if (!target) throw new Error(`The clip "${clip.name}" moves "${track.name}", which the model does not have`);
        channels.push({ target, turns: track.name.endsWith('.quaternion'), read: (track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant(), first: Float32Array.from(track.values.slice(0, track.getValueSize())) });
      }
      this.clips.set(clip.name, channels);
      this.lengthsSec.set(clip.name, clip.duration);
    }
  }

  /** Adds a pose made by code, played like a clip. */
  set(name: string, pose: readonly { target: THREE.Object3D; turn: THREE.Quaternion }[]): void {
    this.clips.set(name, pose.map(({ target, turn }) => {
      const read = new THREE.QuaternionKeyframeTrack('', [0], turn.toArray());
      return { target, turns: true, read: (read as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant(), first: Float32Array.from(turn.toArray()) };
    }));
  }

  lengthSec(name: string): number {
    return this.lengthsSec.get(name) ?? 0;
  }

  /** Moves everything the clip moves `share` of the way (0 to 1) from where it is now to where the clip has it at `timeSec`. */
  mix(name: string, timeSec: number, share: number): void {
    if (share <= 0) return;
    for (const { target, turns, read } of this.channels(name)) {
      const value = read.evaluate(timeSec) as ArrayLike<number>;
      if (turns) target.quaternion.slerp(turn.fromArray(value as number[]).normalize(), share);
      else target.position.lerp(place.fromArray(value as number[]), share);
    }
  }

  /** Lays the clip's movement so far (from its start to `timeSec`) over the pose as it is now, `share` strong (0 to 1). */
  add(name: string, timeSec: number, share: number): void {
    if (share <= 0) return;
    for (const { target, turns, read, first } of this.channels(name)) {
      const value = read.evaluate(timeSec) as ArrayLike<number>;
      if (turns) {
        turn.fromArray(first).invert().multiply(start.fromArray(value as number[])).normalize();
        target.quaternion.multiply(start.identity().slerp(turn, share));
      } else {
        target.position.addScaledVector(place.fromArray(value as number[]).sub(from.fromArray(first)), share);
      }
    }
  }

  private channels(name: string): Channel[] {
    const channels = this.clips.get(name);
    if (!channels) throw new Error(`There is no clip "${name}"`);
    return channels;
  }
}

const turn = new THREE.Quaternion();
const start = new THREE.Quaternion();
const from = new THREE.Vector3();
const place = new THREE.Vector3();
