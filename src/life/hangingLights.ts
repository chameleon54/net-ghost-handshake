import type * as Rapier from '@dimforge/rapier3d-compat';
import { MathUtils, Ray, Vector3 } from 'three';
import { hangingLightConfig as config } from '../config/hangingLights';
import type { EventBus } from '../core/events';
import { createRayHit, type LevelCollision } from '../level/collision';
import type { Prop, PropCable, PropSystem } from '../props/props';
import { isShielded } from '../weapons/grenade/blast';
import type { WeaponEvents } from '../weapons/events';
import type { Fixtures } from './fixtures';

type By = 'player' | 'enemy' | 'blast';

/** Somebody a falling light can land on: his capsule in the props' physics world, and what it does to him. */
export interface Underneath {
  readonly mover: Rapier.RigidBody;
  hurt(damage: number, by: By): void;
}

interface Strip {
  readonly prop: Prop;
  hits: number;
  by: By;
  /** How fast it was coming down after the last update. */
  downMps: number;
  crashed: boolean;
  /** Whom it has hurt: each only once. */
  readonly hurt: Set<Underneath>;
  /** Where its patch of light was last put. */
  readonly pool: { xM: number; zM: number; yawDeg: number };
}

const down = new Vector3(0, -1, 0);
const floorSearchM = 50;

// Strip lights that sway, hang from one cable and fall (5.8 part A2, decisions 333 and 334). Each is a prop that hangs on
// two cables in the props' physics world, so bullets and blasts push it as they push any prop, and swinging, tilting and
// landing come from the physics. This is the rule on top: hits add up (dark, one cable, down), a shot cable snaps at once,
// a blast in reach counts as one step more. A strip that comes down hurts whoever it lands on. Until the physics library
// has loaded, src/life/fixtures.ts only puts them out.
export class HangingLights {
  private readonly strips: Strip[];
  private readonly ray = new Ray();
  private readonly end = new Vector3();
  private readonly near = new Vector3();
  private readonly push = new Vector3();
  private readonly hit = createRayHit();

  constructor(
    private readonly events: EventBus<WeaponEvents>,
    private readonly props: PropSystem,
    private readonly fixtures: Fixtures,
    private readonly collision: LevelCollision,
    private readonly people: readonly Underneath[],
    /** Told where a strip's patch of light on the floor is now, `piece` being its place in the dressing list. */
    private readonly onPool: (piece: number, xM: number, zM: number, yawDeg: number) => void = () => {},
  ) {
    this.strips = props.props
      .filter(({ cables }) => cables.length > 0)
      .map((prop) => ({ prop, hits: fixtures.broken.has(prop.index) ? 1 : 0, by: 'player', downMps: 0, crashed: false, hurt: new Set(), pool: this.poolOf(prop) }));
    for (const { prop } of this.strips) fixtures.handOver(prop.index);
    events.on('shot:landed', ({ muzzle, end, shooter }) => this.shot(muzzle, end, shooter));
    events.on('grenade:exploded', ({ position, radiusM }) => this.blast(position, radiusM));
  }

  /** After the props' update: whom a falling strip hit, whether it crashed, and where the swaying ones shine. */
  update(): void {
    for (const strip of this.strips) {
      const { prop } = strip;
      if (prop.rigid.isSleeping()) {
        strip.downMps = 0;
        continue;
      }
      this.shine(strip);
      const beforeMps = strip.downMps;
      strip.downMps = -prop.rigid.linvel().y;
      if (beforeMps < config.crashMinSpeedMps || prop.cables.some(({ joint }) => joint)) continue;
      for (const person of this.people) {
        if (strip.hurt.has(person) || !this.props.physics.inContact(prop.rigid, person.mover)) continue;
        strip.hurt.add(person);
        person.hurt(config.crashDamage, strip.by);
      }
      if (!strip.crashed && strip.downMps < beforeMps / 2) this.crash(strip);
    }
  }

  /** All whole again, once the props are back in their places (instant restart). */
  reset(): void {
    for (const strip of this.strips) {
      strip.hits = 0;
      strip.downMps = 0;
      strip.crashed = false;
      strip.hurt.clear();
      this.shine(strip);
    }
  }

  private shot(muzzle: Vector3, end: Vector3, by: By): void {
    this.ray.origin.copy(muzzle);
    const lengthM = this.ray.direction.subVectors(end, muzzle).length();
    if (lengthM < 1e-6) return;
    this.ray.direction.divideScalar(lengthM);
    const struck = this.props.propAlong(muzzle, this.ray.direction, lengthM);
    for (const strip of this.strips) {
      const { prop } = strip;
      if (prop === struck) this.damage(strip, strip.hits + 1, end, by);
      for (const cable of prop.cables) {
        if (!cable.joint) continue;
        const asideM = Math.sqrt(this.ray.distanceSqToSegment(cable.top, this.lowerEnd(prop, cable), this.near));
        if (asideM <= config.cableHitMarginM && this.near.distanceTo(muzzle) <= lengthM) this.snap(strip, cable, by);
      }
    }
  }

  private blast(position: Vector3, radiusM: number): void {
    for (const strip of this.strips) {
      const { prop } = strip;
      const { centre } = prop.body;
      const distanceM = centre.distanceTo(position);
      if (distanceM < radiusM && !isShielded(position, centre, this.collision)) {
        const next = [1, config.cableSnapsAtHits, config.fallsAtHits].find((hits) => hits > strip.hits) ?? strip.hits;
        this.damage(strip, next, position, 'blast');
      } else if (distanceM < config.blastSwayReachM && prop.cables.some(({ joint }) => joint)) {
        this.push.subVectors(centre, position).setY(0).normalize().multiplyScalar(config.blastSwayImpulseNs * (1 - distanceM / config.blastSwayReachM));
        prop.rigid.applyImpulse(this.push, true);
        this.props.moved(prop, 'blast');
      }
    }
  }

  /** The strip has now taken `hits`, the last one at `at`. */
  private damage(strip: Strip, hits: number, at: Vector3, by: By): void {
    strip.hits = hits;
    const { index, cables } = strip.prop;
    this.fixtures.breakPiece(index, at, down, by);
    const holding = cables.filter(({ joint }) => joint);
    if (hits >= config.fallsAtHits) for (const cable of holding) this.snap(strip, cable, by);
    else if (hits >= config.cableSnapsAtHits && holding.length === cables.length) {
      const [nearest] = holding.sort((a, b) => a.top.distanceTo(at) - b.top.distanceTo(at));
      this.snap(strip, nearest, by);
    }
  }

  /** One cable less; without the last the light goes out, if it had not, and the strip falls. */
  private snap(strip: Strip, cable: PropCable, by: By): void {
    strip.by = by;
    this.props.snap(strip.prop, cable, by);
    this.events.emit('light:cable-snapped', { position: this.near.copy(cable.top), by });
    if (!strip.prop.cables.some(({ joint }) => joint)) this.fixtures.breakPiece(strip.prop.index, strip.prop.body.centre, down, by);
  }

  /** Its glass bursts where it came down. */
  private crash(strip: Strip): void {
    strip.crashed = true;
    const { centre } = strip.prop.body;
    const floorY = this.collision.raycast(centre, down, floorSearchM, this.hit) ? this.hit.point.y : 0;
    this.events.emit('light:crashed', { position: this.near.copy(centre), by: strip.by });
    this.events.emit('prop:broken', { position: this.near, direction: this.push.set(0, 1, 0), floorY, kind: 'glass', by: strip.by });
  }

  private lowerEnd(prop: Prop, cable: PropCable): Vector3 {
    return this.end.copy(cable.end).applyQuaternion(prop.body.turn).add(prop.body.centre);
  }

  /** Moves its patch of light, once the strip has swayed far enough for that to show. */
  private shine(strip: Strip): void {
    const now = this.poolOf(strip.prop);
    const { pool } = strip;
    if (Math.hypot(now.xM - pool.xM, now.zM - pool.zM) < config.poolStepM && Math.abs(now.yawDeg - pool.yawDeg) < config.poolStepDeg) return;
    Object.assign(pool, now);
    this.onPool(strip.prop.index, now.xM, now.zM, now.yawDeg);
  }

  /** Where a strip shines on the floor: under it, and to the side it is tilted to. */
  private poolOf({ body }: Prop): Strip['pool'] {
    const beam = new Vector3(0, -1, 0).applyQuaternion(body.turn);
    const aside = new Vector3(beam.x, 0, beam.z).multiplyScalar(body.centre.y / Math.max(-beam.y, 0.2)).clampLength(0, config.poolAsideMaxM);
    const along = new Vector3(1, 0, 0).applyQuaternion(body.turn);
    return { xM: body.centre.x + aside.x, zM: body.centre.z + aside.z, yawDeg: MathUtils.radToDeg(Math.atan2(-along.z, along.x)) };
  }
}
