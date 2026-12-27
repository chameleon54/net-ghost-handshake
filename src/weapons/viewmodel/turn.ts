import { viewmodelConfig as config } from '../../config/viewmodel';
import { Spring } from './spring';
import type { Transform } from './timeline';

// A gun turned over by hand (both guns' inspects and the pistol's jam), without a clip. Springs throw it from pose to pose, so it starts
// fast, swings a little too far and settles; the roll comes last, so not everything stops at once. Hits shake it on
// springs of their own, and a small tremor keeps it alive while he looks. No drawing code here.

const parts = ['x', 'y', 'z', 'pitchRad', 'yawRad', 'rollRad'] as const;
/** How fast each part is, next to the others. */
const pace: Record<(typeof parts)[number], number> = { x: 1, y: 1.1, z: 1, pitchRad: 1.15, yawRad: 1, rollRad: 0.85 };
/** The tremor: two slow waves for each angle that never line up (radians per second). */
const waves = { pitchRad: [9.1, 5.3], yawRad: [7.3, 4.1], rollRad: [6.1, 10.7] } as const;
const still = 1e-4; // closer than this to the hold and this slow, it is there

export interface Jolt {
  backM: number;
  pitchRad: number;
  rollRad: number;
}

/** An offset of the view, on top of where the player looks. */
export interface HeadTurn {
  pitchRad: number;
  yawRad: number;
  rollRad: number;
}

export class Turn {
  private readonly turn = Object.fromEntries(parts.map((part) => [part, new Spring(1, 1)])) as Record<(typeof parts)[number], Spring>;
  private readonly shake = { z: new Spring(1, 1), pitchRad: new Spring(1, 1), rollRad: new Spring(1, 1) };
  private sec = 0;
  private readonly tremor = { pitchRad: 0, yawRad: 0, rollRad: 0 };

  /** Something hits the gun. */
  jolt({ backM, pitchRad, rollRad }: Jolt): void {
    this.shake.z.impulse(backM);
    this.shake.pitchRad.impulse(pitchRad);
    this.shake.rollRad.impulse(rollRad);
  }

  /** Goes on toward `target`, or back to the hold if it is null, and adds where it is to `out`. */
  update(dtSec: number, target: Readonly<Transform> | null, out: Transform): void {
    this.sec += dtSec;
    let farthest = 0;
    for (const part of parts) {
      const spring = this.turn[part];
      spring.target = target ? target[part] : 0;
      spring.frequencyHz = (target ? config.turnFrequencyHz : config.turnBackFrequencyHz) * pace[part];
      spring.dampingRatio = target ? config.turnDampingRatio : config.turnBackDampingRatio;
      spring.update(dtSec);
      if (!target && Math.abs(spring.value) < still && Math.abs(spring.velocity) < still) spring.reset();
      out[part] += spring.value;
      farthest = Math.max(farthest, Math.abs(spring.value));
    }
    for (const part of ['z', 'pitchRad', 'rollRad'] as const) {
      const spring = this.shake[part];
      spring.frequencyHz = config.joltFrequencyHz;
      spring.dampingRatio = config.joltDampingRatio;
      spring.update(dtSec);
      if (Math.abs(spring.value) < still && Math.abs(spring.velocity) < still) spring.reset();
      out[part] += spring.value;
    }
    // The further it is held from the usual hold, the less steady it is.
    const tremorRad = config.tremorRad * Math.min(farthest, 1);
    for (const part of ['pitchRad', 'yawRad', 'rollRad'] as const) {
      this.tremor[part] = (tremorRad / 2) * (Math.sin(this.sec * waves[part][0]) + Math.sin(this.sec * waves[part][1]));
      out[part] += this.tremor[part];
    }
  }

  /** What the head does with it, `share` strong: it goes a little way along with the gun, and feels its hits and the tremor. */
  headTurn(share: number, out: HeadTurn): void {
    const follow = share * config.headFollowShare;
    const feel = share * config.headShakeShare;
    out.pitchRad = follow * this.turn.pitchRad.value + feel * (this.shake.pitchRad.value + this.tremor.pitchRad);
    out.yawRad = follow * this.turn.yawRad.value + feel * this.tremor.yawRad;
    out.rollRad = follow * this.turn.rollRad.value + feel * (this.shake.rollRad.value + this.tremor.rollRad);
  }

  reset(): void {
    for (const spring of [...Object.values(this.turn), ...Object.values(this.shake)]) spring.reset();
  }
}
