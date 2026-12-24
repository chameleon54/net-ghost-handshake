import { Vector3 } from 'three';
import { propConfig } from '../config/props';
import { createRayHit } from '../level/collision';
import type { Prop, PropSystem } from './props';

/** What the carrier reads from the player each update. The vectors are read straight away. */
export interface CarryInput {
  /** F was tapped: pick up what Rook looks at, or put down what he holds. */
  usePressed: boolean;
  /** The fire button was pressed: throw what he holds. */
  throwPressed: boolean;
  /** Whether his hands are free to take something (not throwing a grenade, healing, climbing). */
  canPickUp: boolean;
  eye: Vector3;
  /** Where he looks (a unit vector). */
  forward: Vector3;
}

// Rook picks up, carries and throws props (5.5e Part 2, decision 298, like Half-Life 2's hands). A tap of F on a prop within
// reach and under the carry limit lifts it; it floats in front of him, pulled toward that spot every update, so it still
// bumps into walls and other props. A tap of F puts it down, a left click throws it. Pulled too far from the spot (stuck
// behind something), or broken by a shot, it is let go. While he carries something his gun is lowered and cannot fire
// (`holding`, read by the game).
export class PropCarrier {
  private held: Prop | null = null;
  private readonly hit = createRayHit();
  private readonly target = new Vector3();
  private readonly pull = new Vector3();

  constructor(private readonly props: PropSystem) {}

  /** True while Rook carries a prop. */
  get holding(): boolean {
    return this.held !== null;
  }

  update(input: CarryInput): void {
    if (this.held?.broken) this.held = null; // shot out of his hands
    if (!this.held) {
      if (input.usePressed && input.canPickUp) this.pickUp(input.eye, input.forward);
      return;
    }
    const prop = this.held;
    if (input.throwPressed) {
      const speedMps = Math.min(propConfig.throwImpulseNs / prop.massKg, propConfig.throwMaxSpeedMps);
      this.letGo();
      prop.rigid.setLinvel({ x: input.forward.x * speedMps, y: input.forward.y * speedMps, z: input.forward.z * speedMps }, true);
      this.props.moved(prop, 'player');
      return;
    }
    if (input.usePressed) return this.letGo();
    this.target.copy(input.forward).multiplyScalar(propConfig.holdDistanceM).add(input.eye);
    this.pull.subVectors(this.target, prop.body.centre);
    if (this.pull.length() > propConfig.holdBreakDistanceM) return this.letGo();
    this.pull.multiplyScalar(propConfig.holdPullPerSec).clampLength(0, propConfig.holdMaxSpeedMps);
    prop.rigid.setLinvel(this.pull, true);
    prop.rigid.setAngvel({ x: 0, y: 0, z: 0 }, true); // it stays the way it was picked up
    this.props.moved(prop, 'player');
  }

  /** Drops whatever he holds, gently (instant restart, or a put-down). */
  letGo(): void {
    if (!this.held) return;
    const prop = this.held;
    this.held = null;
    this.props.physics.setHeld(prop.rigid, false);
    prop.rigid.setLinvel({ x: 0, y: 0, z: 0 }, true);
  }

  /** The prop he looks at, if it is within reach and light enough. */
  private pickUp(eye: Vector3, forward: Vector3): void {
    const prop = this.props.propOf(this.props.physics.castProp(eye, forward, propConfig.carryReachM, this.hit));
    if (!prop || prop.broken || prop.massKg > propConfig.carryMaxKg) return;
    this.held = prop;
    this.props.physics.setHeld(prop.rigid, true);
    prop.rigid.wakeUp();
    this.props.moved(prop, 'player');
  }
}
