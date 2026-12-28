import { Vector3 } from 'three';
import type { BlastPower } from '../../config/gas';
import { grenadeConfig } from '../../config/grenade';
import { toLocal, toWorld, type TurnedBox } from '../../level/boxShape';
import { createRayHit, type LevelCollision } from '../../level/collision';

/** Anything a blast can hurt: a dummy now, enemies later, and Rook. */
export interface BlastTarget {
  /** Where the blast aims: the target's chest. */
  chest(out: Vector3): Vector3;
  /** False for a target that is already out of the fight (falling, lying down, dead). */
  vulnerable(): boolean;
  /** Takes the damage. `byPlayer`: false for an enemy's grenade (4.12), so no hit marker shows. */
  hurt(damage: number, byPlayer: boolean): void;
}

/** A blast as it is told to everything that reacts to one (`grenade:exploded`). */
export interface Blast {
  position: Vector3;
  radiusM: number;
  /** The solid box that blew up (the gas store, 5.8 part C): the blast starts at its surface, or it would shield everything from itself. */
  source?: TurnedBox;
  /** Rook's doing. */
  byPlayer?: boolean;
}

/** Damage at a distance from the centre: full at the centre, falling in a straight line to the edge value at the edge, none beyond. */
export function blastDamageAt(distanceM: number, power: BlastPower = grenadeConfig): number {
  if (distanceM >= power.blastRadiusM) return 0;
  const share = Math.max(distanceM, 0) / power.blastRadiusM;
  return power.damageAtCentre + (power.damageAtEdge - power.damageAtCentre) * share;
}

const from = new Vector3();
const outward = new Vector3();
const chest = new Vector3();
const toTarget = new Vector3();
const start = new Vector3();
const hit = createRayHit();
const surfaceGapM = 0.02; // off the box that blew up, so its own side is not in the way
const clearanceM = 0.3; // a wall right at the target does not count as between: it is the surface the target stands against

/** True if something solid (a wall, a prop) is between the blast and the point: cover protects. */
export function isShielded(origin: Vector3, point: Vector3, collision: LevelCollision): boolean {
  start.copy(origin);
  start.y += grenadeConfig.blastLiftM; // taken from just above the ground, so the floor under the grenade is not "in the way"
  toTarget.copy(point).sub(start);
  const distanceM = toTarget.length();
  if (distanceM < 1e-6) return false;
  toTarget.divideScalar(distanceM);
  return collision.raycast(start, toTarget, distanceM - clearanceM, hit);
}

/** The point of a box nearest `to` (`to` itself if it is inside), written into `out`. */
export function nearestOnBox(box: TurnedBox, to: Vector3, out: Vector3): Vector3 {
  const at = toLocal(box, to.x, to.z);
  const within = (value: number, halfM: number) => Math.min(Math.max(value, -halfM), halfM);
  const world = toWorld(box, within(at.x, box.widthM / 2), within(at.z, box.depthM / 2));
  const bottomM = box.yM ?? 0;
  return out.set(world.x, Math.min(Math.max(to.y, bottomM), bottomM + box.heightM), world.z);
}

/** Where a blast comes from for something at `point`: its middle, or the nearest place on the box that blew up. */
function blastFrom({ position, source }: Pick<Blast, 'position' | 'source'>, point: Vector3): Vector3 {
  if (!source) return from.copy(position);
  nearestOnBox(source, point, from);
  outward.subVectors(point, from);
  return outward.lengthSq() < 1e-6 ? from : from.addScaledVector(outward.normalize(), surfaceGapM);
}

/** How far a blast is from a point it reaches; Infinity if that is out of its radius or behind something solid. */
export function blastDistanceM(blast: Blast, point: Vector3, collision: LevelCollision): number {
  const start = blastFrom(blast, point);
  const distanceM = start.distanceTo(point);
  return distanceM < blast.radiusM && !isShielded(start, point, collision) ? distanceM : Infinity;
}

/** What one target took, for tests and for the readouts. */
export interface BlastResult {
  target: BlastTarget;
  distanceM: number;
  damage: number;
}

/**
 * Works out a blast at `origin`: every vulnerable target within the radius and not shielded by cover takes the damage for its
 * distance. Returns what each one took (targets that took nothing are left out). `byPlayer`: false for an enemy's grenade.
 * `power` and `source`: for gas (5.8 part C), how hard it is and the box it was in.
 */
export function resolveBlast(origin: Vector3, collision: LevelCollision, targets: readonly BlastTarget[], byPlayer = true, power: BlastPower = grenadeConfig, source?: TurnedBox): BlastResult[] {
  const results: BlastResult[] = [];
  for (const target of targets) {
    if (!target.vulnerable()) continue;
    target.chest(chest);
    const distanceM = blastDistanceM({ position: origin, radiusM: power.blastRadiusM, source }, chest, collision);
    const damage = blastDamageAt(distanceM, power);
    if (damage <= 0) continue;
    target.hurt(damage, byPlayer);
    results.push({ target, distanceM, damage });
  }
  return results;
}
