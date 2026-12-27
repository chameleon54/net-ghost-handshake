import type * as Rapier from '@dimforge/rapier3d-compat';
import type { BufferGeometry, Quaternion, Vector3 } from 'three';
import { propConfig } from '../config/props';
import type { RayHit } from '../level/collision';

/** The Rapier library, once loaded (`loadRapier`). Passed in, so the game can load it while the level loads. */
export type RapierLib = typeof Rapier.default;

/** Loads Rapier and starts its WebAssembly. Its own file, so the first screen does not wait for it to download. */
export async function loadRapier(): Promise<RapierLib> {
  const lib = (await import('@dimforge/rapier3d-compat')).default;
  await lib.init();
  return lib;
}

// Collision groups: who touches whom. A body's groups are "what I am << 16 | what I touch".
const levelGroup = 0x0001;
const propGroup = 0x0002;
const moverGroup = 0x0004; // Rook and the enemies
const heldGroup = 0x0008; // the prop Rook carries: not his own body
const groups = (member: number, touches: number): number => ((member << 16) | touches) >>> 0;
const propGroups = groups(propGroup, levelGroup | propGroup | moverGroup | heldGroup);
const heldGroups = groups(heldGroup, levelGroup | propGroup);
const floorHalfM = 200; // the floor is a big slab under y = 0
const floorThicknessM = 1;
const parked = { x: 0, y: -100, z: 0 }; // where a body out of the fight waits, far under the floor

// The physics world for props (5.5e Part 2, decision 298), on Rapier: a free physics engine compiled to WebAssembly, the
// kind of engine Half-Life 2 has (Havok). Only props live here: walking, bullets, sight, routes and cover stay on the
// game's own collision (`LevelCollision`), and this world holds a copy of the level for props to land on and hit.
// - The level: its triangles as one fixed shape (the same ones bullets meet, open cabinets included), and the floor.
// - Props: solid bodies, a box or an upright cylinder the model's size, asleep until something touches them.
// - Movers: Rook and each enemy as a capsule moved by the game each update; they shove props, props never push them.
// shortcut: glass panes are not in this world, so a flying prop passes a whole pane; add the panes if it shows in play.
export class PhysicsWorld {
  readonly world: Rapier.World;
  private readonly ray: Rapier.Ray;
  /** The level's own body, at the world's origin: what lights hang from. */
  private readonly level: Rapier.RigidBody;

  constructor(
    private readonly lib: RapierLib,
    levelGeometry: BufferGeometry,
    stepSec: number,
  ) {
    this.world = new lib.World({ x: 0, y: -propConfig.gravityMps2, z: 0 });
    this.world.timestep = stepSec;
    const level = this.world.createRigidBody(lib.RigidBodyDesc.fixed());
    this.level = level;
    const { vertices, indices } = triangles(levelGeometry);
    this.world.createCollider(lib.ColliderDesc.trimesh(vertices, indices).setCollisionGroups(groups(levelGroup, propGroup | heldGroup)), level);
    this.world.createCollider(
      lib.ColliderDesc.cuboid(floorHalfM, floorThicknessM / 2, floorHalfM)
        .setTranslation(0, -floorThicknessM / 2, 0)
        .setCollisionGroups(groups(levelGroup, propGroup | heldGroup)),
      level,
    );
    this.ray = new lib.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  }

  /** A prop's body where it stands (`PropSystem` lets it find its surface for one step, then puts it to sleep): a box with half sizes `half`, or an upright cylinder if `round`. */
  addProp(centre: Vector3, turn: Quaternion, half: Vector3, round: boolean, massKg: number): Rapier.RigidBody {
    const body = this.world.createRigidBody(
      this.lib.RigidBodyDesc.dynamic()
        .setTranslation(centre.x, centre.y, centre.z)
        .setRotation(turn)
        .setCcdEnabled(true) // small fast things would otherwise pass thin walls
        .setLinearDamping(propConfig.linearDamping)
        .setAngularDamping(propConfig.angularDamping),
    );
    const shape = round ? this.lib.ColliderDesc.cylinder(half.y, Math.max(half.x, half.z)) : this.lib.ColliderDesc.cuboid(half.x, half.y, half.z);
    this.world.createCollider(shape.setMass(massKg).setFriction(propConfig.friction).setRestitution(propConfig.restitution).setCollisionGroups(propGroups), body);
    return body;
  }

  /** Hangs a body on a cable from `top` (in the world) to `end` (in the body's own frame): it may swing, but not get further away than `lengthM`. */
  hang(body: Rapier.RigidBody, top: Vector3, end: Vector3, lengthM: number): Rapier.ImpulseJoint {
    return this.world.createImpulseJoint(this.lib.JointData.rope(lengthM, { x: top.x, y: top.y, z: top.z }, { x: end.x, y: end.y, z: end.z }), this.level, body, true);
  }

  /** The cable is gone; the body wakes up. */
  cut(cable: Rapier.ImpulseJoint): void {
    this.world.removeImpulseJoint(cable, true);
  }

  /** Whether two bodies really touch (`touching` also gives near ones). */
  inContact(a: Rapier.RigidBody, b: Rapier.RigidBody): boolean {
    let contact = false;
    this.world.contactPair(a.collider(0), b.collider(0), (manifold) => {
      if (manifold.numContacts() > 0) contact = true;
    });
    return contact;
  }

  /** Calls `touched` with each body this body (a mover's capsule or a prop) is touching now, after a step: who shoved which prop. */
  touching(mover: Rapier.RigidBody, touched: (body: Rapier.RigidBody) => void): void {
    this.world.contactPairsWith(mover.collider(0), (other) => {
      const body = other.parent();
      if (body) touched(body);
    });
  }

  /** A mover's capsule (Rook or an enemy), placed each update with `moveMover`. */
  addMover(radiusM: number, heightM: number): Rapier.RigidBody {
    const body = this.world.createRigidBody(this.lib.RigidBodyDesc.kinematicPositionBased().setTranslation(parked.x, parked.y, parked.z));
    this.world.createCollider(this.lib.ColliderDesc.capsule(Math.max(heightM / 2 - radiusM, 0.01), radiusM).setCollisionGroups(groups(moverGroup, propGroup)), body);
    return body;
  }

  /** Moves a mover's capsule so its feet are at `feet` (far below the world when it is out of the fight). */
  moveMover(body: Rapier.RigidBody, feet: Vector3 | null, heightM: number): void {
    const to = feet ? { x: feet.x, y: feet.y + heightM / 2, z: feet.z } : parked;
    const now = body.translation();
    // A long jump (in or out of the fight, a restart) is a jump: swept, it would hit props at a hundred metres a second.
    if (Math.hypot(to.x - now.x, to.y - now.y, to.z - now.z) > propConfig.moverJumpM) body.setTranslation(to, true);
    else body.setNextKinematicTranslation(to);
  }

  /** While carried, a prop does not bump into Rook's own capsule and gravity leaves it alone. */
  setHeld(body: Rapier.RigidBody, held: boolean): void {
    body.collider(0).setCollisionGroups(held ? heldGroups : propGroups);
    body.setGravityScale(held ? 0 : 1, true);
  }

  step(): void {
    this.world.step();
  }

  /**
   * The first prop along the unit `direction` from `origin` within `maxDistanceM`, written into `out` (point, normal toward
   * the ray, distance); null if none. `skip` is left out (the prop Rook carries, for picking things through it).
   */
  castProp(origin: Vector3, direction: Vector3, maxDistanceM: number, out: RayHit, skip?: Rapier.RigidBody): Rapier.RigidBody | null {
    this.ray.origin = { x: origin.x, y: origin.y, z: origin.z };
    this.ray.dir = { x: direction.x, y: direction.y, z: direction.z };
    const hit = this.world.castRayAndGetNormal(this.ray, maxDistanceM, true, this.lib.QueryFilterFlags.ONLY_DYNAMIC, undefined, undefined, skip);
    if (!hit) return null;
    out.distanceM = hit.timeOfImpact;
    out.point.copy(direction).multiplyScalar(hit.timeOfImpact).add(origin);
    out.normal.set(hit.normal.x, hit.normal.y, hit.normal.z);
    if (out.normal.dot(direction) > 0) out.normal.negate();
    return hit.collider.parent();
  }
}

/** A geometry's triangles as Rapier wants them: the positions and, for a geometry with no index, 0, 1, 2, ... */
function triangles(geometry: BufferGeometry): { vertices: Float32Array; indices: Uint32Array } {
  const vertices = new Float32Array(geometry.getAttribute('position').array);
  const indices = geometry.index ? new Uint32Array(geometry.index.array) : Uint32Array.from({ length: vertices.length / 3 }, (_, i) => i);
  return { vertices, indices };
}
