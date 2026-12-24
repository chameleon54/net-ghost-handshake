import { rifleLoops as config } from '../../config/hands';
import { movementConfig } from '../../config/movement';
import { playerConfig } from '../../config/player';
import { clamp01 } from './timeline';

// Which of the rifle's looping clips move Rook's hands, and how far through they are (7c.2): breathing when he stands,
// walking or running when he moves, each in a crouched and an aimed version. No drawing code.

export interface Moving {
  /** 0 when still, in the air, sliding or climbing. */
  speedMps?: number;
  crouching?: boolean;
  aimBlend?: number;
}

export type LoopName = 'breathe' | 'breatheCrouch' | 'breatheAim' | 'walk' | 'walkCrouch' | 'walkAim' | 'run';

export class MovementClips {
  /** How strongly each loop moves the hands. Together they are always 1. */
  readonly shares: Record<LoopName, number> = { breathe: 1, breatheCrouch: 0, breatheAim: 0, walk: 0, walkCrouch: 0, walkAim: 0, run: 0 };
  /** How far down the crouched hold is, 0 to 1. */
  crouch = 0;
  breathSec = 0;
  /** Counted in steps: a whole number is a foot on the floor. A loop of the clip is two steps. */
  private steps = 0;
  /** How far `steps` still has to be moved to meet the footstep that was heard. */
  private stepsBehind = 0;
  private moving = 0;
  private running = 0;

  /** How far through the walking or running loop he is, 0 to 1. */
  get strideShare(): number {
    return (this.steps / 2) % 1;
  }

  /** A footstep is heard: the loop is eased to where its foot comes down too. */
  stepped(): void {
    this.stepsBehind = Math.round(this.steps) - this.steps;
  }

  update(dtSec: number, { speedMps = 0, crouching = false, aimBlend = 0 }: Moving): void {
    const ease = 1 - Math.exp(-config.changePerSec * dtSec);
    const runs = speedMps > playerConfig.moveSpeedMps * config.runFromWalkShare;
    this.moving += (clamp01(speedMps / config.fullSpeedMps) - this.moving) * ease;
    this.running += ((runs ? 1 : 0) - this.running) * ease;
    this.crouch += ((crouching ? 1 : 0) - this.crouch) * ease;

    this.breathSec += dtSec;
    const stepM = runs ? movementConfig.stepEverySprintM : crouching ? movementConfig.stepEveryCrouchM : movementConfig.stepEveryWalkM;
    const caughtUp = this.stepsBehind * ease;
    this.stepsBehind -= caughtUp;
    this.steps = Math.max(this.steps + (speedMps * dtSec) / stepM + caughtUp, 0);

    const { shares } = this;
    const walking = this.moving * (1 - this.running);
    const still = 1 - this.moving;
    const hip = 1 - aimBlend;
    shares.run = this.moving * this.running;
    shares.breatheAim = still * aimBlend;
    shares.walkAim = walking * aimBlend;
    shares.breatheCrouch = still * hip * this.crouch;
    shares.walkCrouch = walking * hip * this.crouch;
    shares.breathe = still * hip * (1 - this.crouch);
    shares.walk = walking * hip * (1 - this.crouch);
  }
}
