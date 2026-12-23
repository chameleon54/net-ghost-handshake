import { Box3, Matrix4, Quaternion, Ray, Vector3 } from 'three';
import { propConfig, propKinds, type PropKind } from '../config/props';
import type { EventBus } from '../core/events';
import { createRayHit, type LevelCollision } from '../level/collision';
import type { LevelDressing } from '../level/levelData';
import { dressingMatrix } from '../level/modelFit';
import { isShielded } from '../weapons/grenade/blast';
import type { WeaponEvents } from '../weapons/events';
import { PropBody, type PropRay } from './propBody';

type Cause = 'player' | 'enemy' | 'blast';

/** One piece of decoration that can react. `index` is its place in the level's `dressing` list (the drawing finds it by that). */
export interface Prop {
  readonly index: number;
  readonly kind: PropKind;
  readonly massKg: number;
  readonly body: PropBody;
  broken: boolean;
  /** Who set it moving last: its landing's noise is the player's only if he did. */
  by: Cause;
  /** Moved or broken since the drawing last looked; the drawing clears it. */
  dirty: boolean;
  /** Where it stands in the level file, for a restart. */
  readonly homeCentre: Vector3;
  readonly homeTurn: Quaternion;
  /** The model's own box (its units), for the hit test. */
  readonly bounds: Box3;
}

const yAxis = new Vector3(0, 1, 0);
const zAxis = new Vector3(0, 0, 1);
const down = new Vector3(0, -1, 0);
const floorSearchM = 50;

// Props that react to shots (5.5e, decision 297). Every bullet's line (`shot:landed`, Rook's or an enemy's) is tested
// against the decoration that can react; the nearest piece on it is hit: glass shatters, paper bursts, a light thing is
// pushed along the bullet and set spinning. A grenade blast reaches what it can see in its radius: it breaks glass and
// paper and throws the rest away from it. Moving pieces fall and settle (`PropBody`); at most `maxMoving` at once.
// `prop:landed` and `prop:broken` tell the drawing, the effects, the sound and the noise service. Fixed pieces never react.
// shortcut: the bullet's line is from the muzzle (as glass), and the bullet goes on through what it moves.
export class PropSystem {
  readonly props: Prop[] = [];
  /** The pieces moving now, the oldest first. */
  private readonly moving: Prop[] = [];
  private readonly ray: PropRay;
  private readonly line = new Ray();
  private readonly box = new Box3();
  private readonly matrix = new Matrix4();
  private readonly point = new Vector3();
  private readonly direction = new Vector3();
  private readonly speed = new Vector3();
  private readonly spin = new Vector3();
  private readonly hit = createRayHit();

  constructor(
    private readonly events: EventBus<WeaponEvents>,
    dressing: readonly LevelDressing[],
    /** The loaded models by name (their own box is used); a piece whose model did not load is left out. */
    models: ReadonlyMap<string, { bounds: Box3 }>,
    private readonly collision: LevelCollision,
    /** A random number from 0 to 1 (spin and scatter); tests pass a fixed one. */
    private readonly random: () => number = Math.random,
  ) {
    this.ray = (origin, direction, maxDistanceM, out) => collision.raycast(origin, direction, maxDistanceM, out);
    dressing.forEach((item, index) => {
      const bounds = models.get(item.model)?.bounds;
      const reaction = propKinds[item.model];
      if (!bounds || !reaction || reaction.kind === 'fixed') return;
      const homeCentre = bounds.getCenter(new Vector3()).applyMatrix4(dressingMatrix(item, bounds));
      const homeTurn = new Quaternion()
        .setFromAxisAngle(yAxis, (item.yawDeg * Math.PI) / 180)
        .multiply(new Quaternion().setFromAxisAngle(zAxis, ((item.tiltDeg ?? 0) * Math.PI) / 180));
      const body = new PropBody(bounds, item.scale);
      body.place(homeCentre, homeTurn);
      this.props.push({ index, kind: reaction.kind, massKg: reaction.massKg, body, broken: false, by: 'player', dirty: false, homeCentre, homeTurn, bounds });
    });

    events.on('shot:landed', ({ muzzle, end, shooter }) => this.shot(muzzle, end, shooter));
    events.on('grenade:exploded', ({ position, radiusM }) => this.blast(position, radiusM));
  }

  /** Every piece back where the level puts it, whole and still (instant restart). */
  reset(): void {
    for (const prop of this.props) {
      prop.body.place(prop.homeCentre, prop.homeTurn);
      prop.broken = false;
      prop.dirty = true;
    }
    this.moving.length = 0;
  }

  /** Moves what is moving; a fast landing breaks glass and makes a sound. */
  update(dtSec: number): void {
    for (const prop of this.moving) {
      const landingMps = prop.body.update(dtSec, this.ray);
      prop.dirty = true;
      if (landingMps >= propConfig.glassBreakSpeedMps && prop.kind === 'glass') this.break(prop, prop.body.velocity, prop.by);
      else if (landingMps >= propConfig.landingNoiseMinSpeedMps) this.events.emit('prop:landed', { position: prop.body.centre, speedMps: landingMps, by: prop.by });
    }
    for (let i = this.moving.length - 1; i >= 0; i--) if (!this.moving[i].body.moving || this.moving[i].broken) this.moving.splice(i, 1);
  }

  /** The nearest piece on the bullet's line from `muzzle` to `end` reacts. */
  private shot(muzzle: Vector3, end: Vector3, shooter: 'player' | 'enemy'): void {
    this.direction.subVectors(end, muzzle);
    const lengthM = this.direction.length();
    if (lengthM < 1e-6) return;
    this.direction.divideScalar(lengthM);
    this.line.set(muzzle, this.direction);
    let nearest: Prop | null = null;
    let nearestM = lengthM;
    for (const prop of this.props) {
      if (prop.broken) continue;
      this.box.copy(prop.bounds).applyMatrix4(prop.body.matrix(this.matrix));
      if (!this.line.intersectBox(this.box, this.point)) continue;
      const distanceM = this.point.distanceTo(muzzle);
      if (distanceM <= nearestM) {
        nearest = prop;
        nearestM = distanceM;
      }
    }
    if (!nearest) return;
    if (nearest.kind !== 'light') return this.break(nearest, this.direction, shooter);
    this.speed.copy(this.direction).multiplyScalar(propConfig.bulletImpulseNs / nearest.massKg);
    this.speed.y += this.speed.length() * propConfig.bulletLiftShare;
    this.push(nearest, this.speed, shooter);
  }

  /** Everything a blast at `position` can see within `radiusM`: glass and paper break, the rest is thrown away from it. */
  private blast(position: Vector3, radiusM: number): void {
    for (const prop of this.props) {
      if (prop.broken) continue;
      this.direction.subVectors(prop.body.centre, position);
      const distanceM = this.direction.length();
      if (distanceM >= radiusM || isShielded(position, prop.body.centre, this.collision)) continue;
      this.direction.divideScalar(Math.max(distanceM, 1e-6));
      if (prop.kind !== 'light') {
        this.break(prop, this.direction, 'blast');
        continue;
      }
      const strengthNs = propConfig.blastImpulseNs * (1 - distanceM / radiusM);
      this.speed.copy(this.direction).multiplyScalar(strengthNs / prop.massKg);
      this.speed.y += this.speed.length() * propConfig.blastLiftShare;
      this.push(prop, this.speed, 'blast');
    }
  }

  /** Sets a light piece moving and spinning (tipping away from the push); the oldest moving one settles if too many move. */
  private push(prop: Prop, speed: Vector3, by: Cause): void {
    this.spin.set(speed.z, 0, -speed.x); // a level axis across the push: it tips over away from the shot
    if (this.spin.lengthSq() > 0) this.spin.normalize().multiplyScalar(propConfig.maxSpinRadPerSec * (0.5 + this.random() * 0.5));
    prop.body.push(speed, this.spin);
    prop.by = by;
    prop.dirty = true;
    if (!this.moving.includes(prop)) {
      if (this.moving.length >= propConfig.maxMoving) this.moving.shift()!.body.settleNow(this.ray);
      this.moving.push(prop);
    }
  }

  /** Glass shatters, paper bursts: gone until a restart. */
  private break(prop: Prop, direction: Vector3, by: Cause): void {
    prop.broken = true;
    prop.dirty = true;
    const { centre } = prop.body;
    const floorY = this.collision.raycast(centre, down, floorSearchM, this.hit) ? this.hit.point.y : 0;
    this.point.copy(centre);
    this.events.emit('prop:broken', { position: this.point, direction: this.speed.copy(direction).normalize(), floorY, kind: prop.kind === 'glass' ? 'glass' : 'paper', by });
  }
}

