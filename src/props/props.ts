import type * as Rapier from '@dimforge/rapier3d-compat';
import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import { propConfig, propKinds, type PropKind } from '../config/props';
import type { EventBus } from '../core/events';
import { createRayHit, type LevelCollision, type RayHit } from '../level/collision';
import type { LevelDressing } from '../level/levelData';
import { dressingMatrix } from '../level/modelFit';
import { isShielded } from '../weapons/grenade/blast';
import type { WeaponEvents } from '../weapons/events';
import { PropBody } from './propBody';
import type { PhysicsWorld } from './physicsWorld';
import type { LoadedModel } from '../level/models';

/** Who moved a prop last: Rook, an enemy, a blast, or nobody (it settled by itself). Only Rook's and blasts' knocks are noise. */
type Cause = 'player' | 'enemy' | 'blast' | 'world';

/** A cable a prop hangs on (5.8 part A2). */
export interface PropCable {
  /** Which of its model's parts draws it. */
  readonly part: number;
  /** Where it is tied, in the world, and its lower end in the prop's own frame. */
  readonly top: Vector3;
  readonly end: Vector3;
  /** Its upper end in its model's own space. */
  readonly shapeTop: Vector3;
  readonly lengthM: number;
  /** Null once it has snapped. */
  joint: Rapier.ImpulseJoint | null;
}

/** One piece of decoration that can react. `index` is its place in the level's `dressing` list (the drawing finds it by that). */
export interface Prop {
  readonly index: number;
  readonly kind: PropKind;
  readonly massKg: number;
  /** Its pose as the game reads it (copied from the physics body after each update). */
  readonly body: PropBody;
  /** Its body in the physics world. */
  readonly rigid: Rapier.RigidBody;
  broken: boolean;
  /** It has a screen that works (5.8); null for a prop without one. */
  screenOn: boolean | null;
  /** The cables it hangs on (none for most props). */
  readonly cables: readonly PropCable[];
  /** Who moved it last: a knock's noise is the player's only if he did. */
  by: Cause;
  /** Moved or broken since the drawing last looked; the drawing clears it. */
  dirty: boolean;
  /** Where it stands in the level file, for a restart. */
  readonly homeCentre: Vector3;
  readonly homeTurn: Quaternion;
  /** Its speed after the last update, to tell a knock (a sudden change of speed) from a steady fall. */
  readonly lastVelocity: Vector3;
  /** The update it woke up in (-1 asleep): the oldest awake are put to sleep first when too many are awake. */
  awakeSince: number;
  /** Pushed by the game this update: that change of speed is not a knock. */
  pushed: boolean;
}

const yAxis = new Vector3(0, 1, 0);
const zAxis = new Vector3(0, 0, 1);
const down = new Vector3(0, -1, 0);
const floorSearchM = 50;
const lineSlackM = 0.05; // a shot's line is searched a little past its end, which lies on the prop's surface

// Props that react to shots (5.5e; physics since Part 2, decision 298). Each piece of decoration that can react is a solid
// body in the physics world. A bullet (Rook's or an enemy's) that ends on a prop pushes it at the point it hit, so a hit
// high on a screen tips it and a hit at a corner spins it; glass shatters and paper bursts instead. A grenade blast reaches
// what it can see in its radius: it breaks glass and paper and throws the rest. The physics does the falling, the knocks
// between props and the settling. `prop:landed` (a hard knock) and `prop:broken` tell the drawing, the effects, the sound
// and the noise service. Fixed pieces are not physical.
export class PropSystem {
  readonly props: Prop[] = [];
  private readonly byBody = new Map<number, Prop>();
  private updates = 0;
  /** Rook's and the enemies' capsules, and whom a prop they shove counts as moved by. */
  private readonly movers: { body: Rapier.RigidBody; who: 'player' | 'enemy' }[] = [];
  private readonly point = new Vector3();
  private readonly direction = new Vector3();
  private readonly speed = new Vector3();
  private readonly change = new Vector3();
  private readonly hit = createRayHit();

  constructor(
    private readonly events: EventBus<WeaponEvents>,
    dressing: readonly LevelDressing[],
    /** The loaded models by name (their own box sets each body's size); a piece whose model did not load is left out. */
    models: ReadonlyMap<string, { bounds: Box3; parts?: LoadedModel['parts'] }>,
    readonly physics: PhysicsWorld,
    private readonly collision: LevelCollision,
    /** A random number from 0 to 1 (a blast's tumble); tests pass a fixed one. */
    private readonly random: () => number = Math.random,
  ) {
    dressing.forEach((item, index) => {
      const model = models.get(item.model);
      const bounds = model?.bounds;
      const reaction = propKinds[item.model];
      if (!bounds || !reaction || reaction.kind === 'fixed') return;
      const body = new PropBody(bounds, item.scale);
      const homeCentre = bounds.getCenter(new Vector3()).applyMatrix4(dressingMatrix(item, bounds));
      const homeTurn = new Quaternion()
        .setFromAxisAngle(yAxis, (item.yawDeg * Math.PI) / 180)
        .multiply(new Quaternion().setFromAxisAngle(zAxis, ((item.tiltDeg ?? 0) * Math.PI) / 180));
      body.centre.copy(homeCentre);
      body.turn.copy(homeTurn);
      const rigid = physics.addProp(homeCentre, homeTurn, body.half, reaction.round ?? false, reaction.massKg);
      const place = dressingMatrix(item, bounds);
      const toProp = new Matrix4().compose(homeCentre, homeTurn, new Vector3(1, 1, 1)).invert();
      const cables = (model?.parts ?? []).flatMap(({ cable }, part): PropCable[] => {
        if (!cable) return [];
        const top = cable.top.clone().applyMatrix4(place);
        const end = cable.end.clone().applyMatrix4(place);
        return [{ part, top, shapeTop: cable.top, lengthM: top.distanceTo(end), end: end.applyMatrix4(toProp), joint: null }];
      });
      if (cables.length > 0) {
        rigid.setLinearDamping(propConfig.swayDamping);
        rigid.setAngularDamping(propConfig.swayDamping);
      }
      const prop: Prop = { index, kind: reaction.kind, massKg: reaction.massKg, body, rigid, broken: false, screenOn: reaction.screen ? true : null, cables, by: 'world', dirty: false, homeCentre, homeTurn, lastVelocity: new Vector3(), awakeSince: -1, pushed: false };
      this.props.push(prop);
      this.byBody.set(rigid.handle, prop);
      this.hangUp(prop);
    });
    this.settle();

    events.on('shot:landed', ({ muzzle, end, shooter }) => this.shot(muzzle, end, shooter));
    events.on('grenade:exploded', ({ position, radiusM }) => this.blast(position, radiusM));
  }

  /** A body's capsule in the physics world (Rook or an enemy): walking into a prop shoves it. Placed with `physics.moveMover`. */
  addMover(radiusM: number, heightM: number, who: 'player' | 'enemy'): Rapier.RigidBody {
    const body = this.physics.addMover(radiusM, heightM);
    this.movers.push({ body, who });
    return body;
  }

  /** The prop whose body this is (for a ray that met one), or undefined. */
  propOf(rigid: Rapier.RigidBody | null): Prop | undefined {
    return rigid ? this.byBody.get(rigid.handle) : undefined;
  }

  /** The whole prop a bullet from `origin` along `direction` (a unit vector) met within `lengthM`, or undefined. */
  propAlong(origin: Vector3, direction: Vector3, lengthM: number): Prop | undefined {
    const prop = this.propOf(this.physics.castProp(origin, direction, lengthM + lineSlackM, this.hit));
    return prop && !prop.broken ? prop : undefined;
  }

  /** The first whole prop on a bullet's line, written into `out`; for `LevelCollision.setPropRay`, so props stop bullets. */
  readonly bulletRay = (origin: Vector3, direction: Vector3, maxDistanceM: number, out: RayHit): boolean =>
    this.physics.castProp(origin, direction, maxDistanceM, out) !== null;

  /** Every piece back where the level puts it, whole and asleep (instant restart). */
  reset(): void {
    for (const prop of this.props) {
      prop.rigid.setEnabled(true);
      prop.rigid.setTranslation(prop.homeCentre, true);
      prop.rigid.setRotation(prop.homeTurn, true);
      prop.rigid.setLinvel({ x: 0, y: 0, z: 0 }, true);
      prop.rigid.setAngvel({ x: 0, y: 0, z: 0 }, true);
      prop.body.centre.copy(prop.homeCentre);
      prop.body.turn.copy(prop.homeTurn);
      prop.lastVelocity.set(0, 0, 0);
      prop.awakeSince = -1;
      prop.by = 'world';
      prop.broken = false;
      if (prop.screenOn === false) prop.screenOn = true;
      prop.dirty = true;
      this.hangUp(prop);
    }
    this.settle();
  }

  /** Ties the prop to every cable it has lost. */
  private hangUp(prop: Prop): void {
    for (const cable of prop.cables) cable.joint ??= this.physics.hang(prop.rigid, cable.top, cable.end, cable.lengthM);
  }

  /** A cable of a hanging prop snaps. */
  snap(prop: Prop, cable: PropCable, by: Cause): void {
    if (!cable.joint) return;
    this.physics.cut(cable.joint);
    cable.joint = null;
    prop.by = by;
    prop.dirty = true;
  }

  /** Steps the world once with every prop awake, then puts them all to sleep. Awake for that step, each finds what it rests on:
   * a body made or moved while asleep has no contact with the level when it wakes, and a thin one (gloves, a file) falls through.
   * Rays also only see bodies after a step. */
  private settle(): void {
    this.physics.step();
    for (const prop of this.props) if (!prop.broken) prop.rigid.sleep();
  }

  /** One update of the physics; then each awake prop's pose is read back, hard knocks are heard and glass breaks. */
  update(dtSec: number): void {
    this.physics.step();
    this.updates++;
    for (const mover of this.movers) {
      this.physics.touching(mover.body, (body) => {
        const prop = this.propOf(body);
        if (prop) prop.by = mover.who;
      });
    }
    const awake: Prop[] = [];
    for (const prop of this.props) {
      if (prop.broken || prop.rigid.isSleeping()) {
        prop.awakeSince = -1;
        continue;
      }
      if (prop.awakeSince < 0) prop.awakeSince = this.updates;
      if (!prop.cables.some(({ joint }) => joint)) awake.push(prop); // one that hangs is never put to sleep in mid-swing
      this.readPose(prop);
      const v = prop.rigid.linvel();
      // A knock: the speed changed more than gravity alone would change it in one update.
      this.change.set(v.x - prop.lastVelocity.x, v.y - prop.lastVelocity.y + propConfig.gravityMps2 * dtSec * prop.rigid.gravityScale(), v.z - prop.lastVelocity.z);
      prop.lastVelocity.set(v.x, v.y, v.z);
      const knockMps = prop.pushed ? 0 : this.change.length();
      prop.pushed = false;
      // A prop knocked into another passes on who did it: a bin Rook kicks into a shelf makes the shelf's fall his noise too.
      if (prop.by !== 'world') {
        this.physics.touching(prop.rigid, (body) => {
          const other = this.propOf(body);
          if (other && other.by === 'world') other.by = prop.by;
        });
      }
      if (knockMps >= propConfig.glassBreakSpeedMps && prop.kind === 'glass') this.break(prop, this.change.normalize().negate(), prop.by);
      else if (knockMps >= propConfig.landingNoiseMinSpeedMps) this.events.emit('prop:landed', { position: prop.body.centre, speedMps: knockMps, by: prop.by });
      if (prop.body.centre.y < -propConfig.lostBelowFloorM) this.putBack(prop); // slipped out of the world: never seen under the floor
    }
    this.sleepOldest(awake);
  }

  /** Copies the physics body's place and turn into the game's pose. */
  private readPose(prop: Prop): void {
    const t = prop.rigid.translation();
    const r = prop.rigid.rotation();
    prop.body.centre.set(t.x, t.y, t.z);
    prop.body.turn.set(r.x, r.y, r.z, r.w);
    prop.dirty = true;
  }

  /** Too many awake: the ones awake longest that are slow anyway are put to sleep (never one in the air at speed). */
  private sleepOldest(awake: Prop[]): void {
    let extra = awake.length - propConfig.maxAwake;
    if (extra <= 0) return;
    awake.sort((a, b) => a.awakeSince - b.awakeSince);
    for (const prop of awake) {
      if (extra <= 0) break;
      if (prop.lastVelocity.length() >= propConfig.sleepEarlySpeedMps || prop.rigid.gravityScale() === 0) continue; // fast, or carried
      prop.rigid.sleep();
      extra--;
    }
  }

  private putBack(prop: Prop): void {
    prop.rigid.setTranslation(prop.homeCentre, true); // left awake for a moment, so it finds the surface it rests on (see settle)
    prop.rigid.setRotation(prop.homeTurn, true);
    prop.rigid.setLinvel({ x: 0, y: 0, z: 0 }, true);
    prop.rigid.setAngvel({ x: 0, y: 0, z: 0 }, true);
    prop.body.centre.copy(prop.homeCentre);
    prop.body.turn.copy(prop.homeTurn);
  }

  /** A bullet that ended on a prop: glass and paper break, anything else is pushed at the point it hit. */
  private shot(muzzle: Vector3, end: Vector3, shooter: 'player' | 'enemy'): void {
    this.direction.subVectors(end, muzzle);
    const lengthM = this.direction.length();
    if (lengthM < 1e-6) return;
    this.direction.divideScalar(lengthM);
    const prop = this.propAlong(muzzle, this.direction, lengthM);
    if (!prop) return;
    if (prop.kind !== 'light') return this.break(prop, this.direction, shooter);
    this.speed.copy(this.direction).multiplyScalar(Math.min(propConfig.bulletImpulseNs, prop.massKg * propConfig.maxSpeedMps));
    prop.rigid.applyImpulseAtPoint(this.speed, this.hit.point, true);
    this.moved(prop, shooter);
    if (prop.screenOn) {
      prop.screenOn = false;
      prop.dirty = true;
      this.events.emit('fixture:broken', { index: prop.index, kind: 'screen', position: this.hit.point, normal: this.direction.negate(), by: shooter });
    }
  }

  /** Everything a blast at `position` can see within `radiusM`: glass and paper break, the rest is thrown and set tumbling. */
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
      const share = 1 - distanceM / radiusM;
      this.speed.copy(this.direction).multiplyScalar(propConfig.blastImpulseNs * share);
      this.speed.y += this.speed.length() * propConfig.blastLiftShare;
      this.speed.clampLength(0, prop.massKg * propConfig.maxSpeedMps);
      prop.rigid.applyImpulse(this.speed, true);
      const spin = propConfig.blastSpinPerKg * prop.massKg * share;
      prop.rigid.applyTorqueImpulse({ x: (this.random() * 2 - 1) * spin, y: (this.random() * 2 - 1) * spin, z: (this.random() * 2 - 1) * spin }, true);
      this.moved(prop, 'blast');
    }
  }

  /** Something the game did (not a knock) moved the prop: remember who, and do not hear it as a knock. */
  moved(prop: Prop, by: Cause): void {
    prop.by = by;
    prop.pushed = true;
  }

  /** Glass shatters, paper bursts: gone until a restart. */
  private break(prop: Prop, direction: Vector3, by: Cause): void {
    prop.broken = true;
    prop.dirty = true;
    prop.rigid.setEnabled(false);
    const { centre } = prop.body;
    const floorY = this.collision.raycast(centre, down, floorSearchM, this.hit) ? this.hit.point.y : 0;
    this.point.copy(centre);
    this.events.emit('prop:broken', { position: this.point, direction: this.speed.copy(direction).normalize(), floorY, kind: prop.kind === 'glass' ? 'glass' : 'paper', by });
  }
}
