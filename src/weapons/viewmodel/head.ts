import type { HeadCue } from '../../config/head';
import { viewmodelConfig as config } from '../../config/viewmodel';
import type { MovementClips } from './movementClips';
import type { Transform } from './timeline';
import { type HeadTurn, type Jolt, Turn } from './turn';

const nowhere: Transform = { x: 0, y: 0, z: 0, pitchRad: 0, yawRad: 0, rollRad: 0 };

// How the player's view moves with his hands (decision 324): a small share of the turns and hits of whatever they do, on the same
// springs as a gun turned by code, and a soft sway with his steps. It lives on through a change of weapon, so the view never jumps.
export class Head {
  /** An offset of the view, on top of where the player looks. */
  readonly offset: HeadTurn = { pitchRad: 0, yawRad: 0, rollRad: 0 };

  private readonly motion = new Turn();
  private readonly unused: Transform = { ...nowhere };
  private cues: readonly HeadCue[] | null = null;
  private cueSec = -1;
  private target: Readonly<Transform> | null = null;

  hit(jolt: Jolt): void {
    this.motion.jolt(jolt);
  }

  /** Goes along with something that is turned by code, or back to straight ahead if it is null. */
  follow(target: Readonly<Transform> | null): void {
    this.cues = null;
    this.target = target;
  }

  /** Goes along with a clip that is at `sec`. The same cues from an earlier moment are a new start. */
  play(cues: readonly HeadCue[], sec: number): void {
    if (cues !== this.cues || sec < this.cueSec) {
      this.cues = cues;
      this.cueSec = -1;
      this.target = null;
    }
    for (const { atSec, turn, hit } of cues) {
      if (atSec > sec || atSec <= this.cueSec) continue;
      if (turn !== undefined) this.target = turn;
      if (hit) this.hit(hit);
    }
    this.cueSec = sec;
  }

  update(dtSec: number, { shares, strideShare }: MovementClips): void {
    this.motion.update(dtSec, this.target, this.unused);
    this.motion.headTurn(this.offset);
    const steps = shares.walk + shares.walkCrouch * config.bobCrouchScale + shares.walkAim * config.bobAimScale + shares.run * config.headRunScale;
    const stride = 2 * Math.PI * strideShare; // two steps: the view dips with each, and leans from side to side
    this.offset.pitchRad += steps * config.headWalkPitchRad * Math.sin(2 * stride);
    this.offset.rollRad += steps * config.headWalkRollRad * Math.sin(stride);
  }
}
