import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import { propConfig } from '../config/props';
import { createRayHit, type RayHit } from '../level/collision';

/** The level's bullet ray (`LevelCollision.raycast`): walls, props and the floor. Passed in so the rules can be tested without a level. */
export type PropRay = (origin: Vector3, direction: Vector3, maxDistanceM: number, out: RayHit) => boolean;

const skinM = 0.005; // a body is kept this far off what it touches, so the next ray starts outside it
const groundNormalY = 0.7; // a surface facing up at least this much is ground it can rest on
const down = new Vector3(0, -1, 0);
const up = new Vector3(0, 1, 0);
const groundSearchM = 50; // settling at once looks this far down for the ground
const ownAxes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];

// One piece of decoration that a shot or a blast set moving (5.5e, decision 297): simple motion written for the game, like
// the grenade's, with no physics engine. The body is a box (the model's size) around its centre. Each update it moves
// sideways, then up or down, each with one level ray as long as the move plus the box's reach that way, so a flat file
// and a tall bottle both stop on their faces. Off a table's edge the ray down finds nothing, so it falls. It spins while
// it flies, and once slow on the ground it is laid flat on its nearest face and stops. No drawing code here.
// shortcut: bodies do not touch each other and the box only feels the level along its moves (a spinning corner may
// dip into a wall for a moment); fine for small things falling off tables.
export class PropBody {
  readonly centre = new Vector3();
  readonly velocity = new Vector3();
  readonly turn = new Quaternion();
  /** Spin: its direction is the axis, its length the speed in radians per second. */
  readonly spin = new Vector3();
  moving = false;

  /** Half the box's size along the model's own axes, in metres. */
  private readonly half = new Vector3();
  /** Moves the model's middle (its own units) to its origin, and its metres per unit: for the matrix it is drawn with. */
  private readonly toMiddle = new Matrix4();
  private readonly hit = createRayHit();
  private readonly step = new Vector3();
  private readonly direction = new Vector3();
  private readonly axis = new Vector3();
  private readonly delta = new Quaternion();
  private readonly scaleVector = new Vector3();

  /** `bounds` is the model's own box (its units), `scale` metres per unit. Placed with `place`. */
  constructor(bounds: Box3, scale: number) {
    bounds.getSize(this.half).multiplyScalar(scale / 2);
    const middle = bounds.getCenter(new Vector3());
    this.toMiddle.makeTranslation(-middle.x, -middle.y, -middle.z);
    this.scaleVector.setScalar(scale);
  }

  /** Puts it at rest at a centre and turn. */
  place(centre: Vector3, turn: Quaternion): void {
    this.centre.copy(centre);
    this.turn.copy(turn);
    this.velocity.set(0, 0, 0);
    this.spin.set(0, 0, 0);
    this.moving = false;
  }

  /** Adds `speed` (m/s; capped) and sets the spin: it starts moving. */
  push(speed: Vector3, spin: Vector3): void {
    this.velocity.add(speed).clampLength(0, propConfig.maxSpeedMps);
    this.spin.copy(spin);
    this.moving = true;
  }

  /** How far its box reaches from the centre along the unit `direction` (the box's support, turned as it is). */
  reach(direction: Vector3): number {
    let total = 0;
    for (let i = 0; i < 3; i++) {
      this.axis.copy(ownAxes[i]).applyQuaternion(this.turn);
      total += Math.abs(direction.dot(this.axis)) * this.half.getComponent(i);
    }
    return total;
  }

  /** The matrix its model is drawn with: the model's middle at the centre, turned and scaled. */
  matrix(out: Matrix4): Matrix4 {
    return out.compose(this.centre, this.turn, this.scaleVector).multiply(this.toMiddle);
  }

  /**
   * One update. Returns how fast it hit the ground in it (m/s into the surface), or 0 if it did not: the system makes the
   * sound, the noise and glass breaking from that.
   */
  update(dtSec: number, ray: PropRay): number {
    if (!this.moving) return 0;
    this.velocity.y -= propConfig.gravityMps2 * dtSec;
    this.turnBySpin(dtSec);
    this.moveSideways(dtSec, ray);
    const landing = this.moveUpOrDown(dtSec, ray);
    if (landing >= 0 && this.velocity.length() < propConfig.restSpeedMps) this.rest(this.centre.y - this.reach(down));
    return Math.max(landing, 0);
  }

  /** Stops it where it is: laid flat, on the ground below it (the system does this to the oldest when too many move). */
  settleNow(ray: PropRay): void {
    this.layFlat();
    const reachDown = this.reach(down);
    const groundY = ray(this.centre, down, groundSearchM, this.hit) ? this.hit.point.y : this.centre.y - reachDown;
    this.rest(groundY);
  }

  private turnBySpin(dtSec: number): void {
    const speed = this.spin.length();
    if (speed < 1e-6) return;
    this.delta.setFromAxisAngle(this.axis.copy(this.spin).divideScalar(speed), speed * dtSec);
    this.turn.premultiply(this.delta).normalize();
  }

  /** Sideways: into a wall it bounces off, keeping only some of its speed (as a grenade). */
  private moveSideways(dtSec: number, ray: PropRay): void {
    this.step.set(this.velocity.x * dtSec, 0, this.velocity.z * dtSec);
    const distanceM = this.step.length();
    if (distanceM < 1e-6) return;
    this.direction.copy(this.step).divideScalar(distanceM);
    const reachM = this.reach(this.direction);
    if (!ray(this.centre, this.direction, distanceM + reachM + skinM, this.hit)) {
      this.centre.add(this.step);
      return;
    }
    this.centre.addScaledVector(this.direction, Math.max(this.hit.distanceM - reachM - skinM, 0));
    const { normal } = this.hit;
    const into = this.velocity.dot(normal);
    if (into < 0) {
      this.velocity.addScaledVector(normal, -(1 + propConfig.restitution) * into);
      this.velocity.x *= 1 - propConfig.bounceFriction;
      this.velocity.z *= 1 - propConfig.bounceFriction;
    }
  }

  /** Up or down. Returns the speed it hit the ground at (0 for a slide along it), or -1 if it is not on the ground. */
  private moveUpOrDown(dtSec: number, ray: PropRay): number {
    const dy = this.velocity.y * dtSec;
    const way = dy > 0 ? up : down;
    const reachM = this.reach(way);
    if (!ray(this.centre, way, Math.abs(dy) + reachM + skinM, this.hit)) {
      this.centre.y += dy;
      return -1;
    }
    if (way === up) {
      this.centre.y = this.hit.point.y - reachM - skinM; // a ceiling: it drops away from it
      this.velocity.y = -this.velocity.y * propConfig.restitution;
      return -1;
    }
    this.centre.y = this.hit.point.y + reachM;
    if (this.hit.normal.y < groundNormalY) {
      // A steep face below (a ramp's side, a pipe): slide off it like a wall.
      this.velocity.addScaledVector(this.hit.normal, -(1 + propConfig.restitution) * Math.min(this.velocity.dot(this.hit.normal), 0));
      return -1;
    }
    const into = -this.velocity.y;
    if (into > propConfig.bounceMinSpeedMps) {
      this.velocity.y = into * propConfig.restitution;
      this.velocity.x *= 1 - propConfig.bounceFriction;
      this.velocity.z *= 1 - propConfig.bounceFriction;
      this.spin.multiplyScalar(propConfig.spinKeptOnTouch);
    } else {
      this.velocity.y = 0;
    }
    this.slide(dtSec);
    return into > propConfig.bounceMinSpeedMps ? into : 0;
  }

  /** On the ground, sliding slows it, and the ground slows its spin. */
  private slide(dtSec: number): void {
    const sideways = Math.hypot(this.velocity.x, this.velocity.z);
    const kept = sideways > 0 ? Math.max(sideways - propConfig.slideFrictionMps2 * dtSec, 0) / sideways : 0;
    this.velocity.x *= kept;
    this.velocity.z *= kept;
    this.spin.multiplyScalar(propConfig.spinKeptOnTouch);
  }

  /** Comes to rest on the ground at `groundY`, laid on its nearest face. */
  private rest(groundY: number): void {
    this.layFlat();
    this.centre.y = groundY + this.reach(down);
    this.velocity.set(0, 0, 0);
    this.spin.set(0, 0, 0);
    this.moving = false;
  }

  /** Turns it the least it takes so one of its own axes points straight up or down: it lies on a face. */
  private layFlat(): void {
    let best = 0;
    let bestY = 0;
    for (let i = 0; i < 3; i++) {
      const y = this.axis.copy(ownAxes[i]).applyQuaternion(this.turn).y;
      if (Math.abs(y) > Math.abs(bestY)) {
        best = i;
        bestY = y;
      }
    }
    this.axis.copy(ownAxes[best]).applyQuaternion(this.turn);
    this.delta.setFromUnitVectors(this.axis, bestY >= 0 ? up : down);
    this.turn.premultiply(this.delta).normalize();
  }
}
