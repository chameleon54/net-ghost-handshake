import { Box3, Matrix4, Ray, Vector3, type Material } from 'three';
import { electricBoxes, fixtureConfig, fixtureKinds, type FixtureKind } from '../config/fixtures';
import type { EventBus } from '../core/events';
import { dirToLocal, dirToWorld, distanceToBoxM, toLocal, toWorld } from '../level/boxShape';
import type { LevelCollision } from '../level/collision';
import type { LevelBox, LevelDressing } from '../level/levelData';
import { dressingMatrix } from '../level/modelFit';
import type { LoadedModel } from '../level/models';
import type { WeaponEvents } from '../weapons/events';
import { isShielded } from '../weapons/grenade/blast';

/** A piece of decoration that can break: `index` is its place in the level's `dressing` list. */
interface Fixture {
  readonly index: number;
  readonly kind: FixtureKind;
  /** From the world into its model's space, where `target` is. */
  readonly toModel: Matrix4;
  readonly target: Box3;
  readonly centre: Vector3;
}

type By = 'player' | 'enemy' | 'blast';

/** A shot's end lies on the surface it hit: a box this close to it is the one that was hit. */
const onSurfaceM = 0.03;

/** The part of a model that is shot at: what glows or turns, not a lamp's long cable or a beacon's beam. Null if it has none. */
export function fixtureTarget(model: LoadedModel, scale: number): Box3 | null {
  const target = new Box3();
  for (const { geometry, material, spin } of model.parts) {
    const { userData, transparent } = [material].flat()[0] as Material;
    if (transparent || !(spin || userData.blink || userData.lamp)) continue;
    geometry.computeBoundingBox();
    target.union(geometry.boundingBox!);
  }
  return target.isEmpty() ? null : target.expandByScalar(fixtureConfig.hitMarginM / scale);
}

// Lamps and electrics that break (5.8 part A, decisions 330 and 331). Decoration has no collision, so a bullet flies on
// through a lamp to the wall behind: what it broke is worked out from the line it flew (`shot:landed`), as for glass. A
// blast breaks what it can see in its radius. Everyone's bullets count (question 4 a). `fixture:broken` tells the drawing,
// the light and the sound; `electrics:hit` says where a server rack or a computer cabinet was hit. Nothing here changes
// collision, cover, routes or what enemies see.
export class Fixtures {
  /** What is broken, as places in the level's `dressing` list. Stays so until a restart. */
  readonly broken = new Set<number>();
  private readonly fixtures: Fixture[] = [];
  private readonly electrics: LevelBox[];
  private readonly ray = new Ray();
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly point = new Vector3();
  private readonly normal = new Vector3();

  constructor(
    private readonly events: EventBus<WeaponEvents>,
    dressing: readonly LevelDressing[],
    boxes: readonly LevelBox[],
    models: ReadonlyMap<string, LoadedModel>,
    private readonly collision: LevelCollision,
  ) {
    dressing.forEach((item, index) => {
      const kind = fixtureKinds[item.model];
      const model = models.get(item.model);
      const target = kind && model ? fixtureTarget(model, item.scale) : null;
      if (!kind || !model || !target) return;
      const place = dressingMatrix(item, model.bounds);
      this.fixtures.push({ index, kind, target, centre: target.getCenter(new Vector3()).applyMatrix4(place), toModel: place.invert() });
    });
    this.electrics = boxes.filter(({ material, model }) => electricBoxes.includes(material ?? '') || electricBoxes.includes(model ?? ''));
    events.on('shot:landed', ({ muzzle, end, hit, normal, shooter }) => this.shot(muzzle, end, hit ? normal : null, shooter));
    events.on('grenade:exploded', ({ position, radiusM }) => this.blast(position, radiusM));
  }

  /** Everything whole again (instant restart). */
  reset(): void {
    this.broken.clear();
  }

  private shot(muzzle: Vector3, end: Vector3, normal: Vector3 | null, by: By): void {
    for (const fixture of this.fixtures) {
      if (this.broken.has(fixture.index)) continue;
      this.from.copy(muzzle).applyMatrix4(fixture.toModel);
      this.to.copy(end).applyMatrix4(fixture.toModel);
      this.ray.origin.copy(this.from);
      this.ray.direction.subVectors(this.to, this.from).normalize();
      if (!this.ray.intersectBox(fixture.target, this.point) || this.point.distanceTo(this.from) > this.to.distanceTo(this.from)) continue;
      this.point.applyMatrix4(fixture.toModel.clone().invert());
      this.break(fixture, this.point, this.normal.subVectors(muzzle, end).normalize(), by);
    }
    if (!normal) return;
    const box = this.electrics.find((candidate) => distanceToBoxM(candidate, end.x, end.y, end.z) < onSurfaceM);
    if (!box) return;
    this.point.copy(end);
    if (!box.open) keepOnFace(box, this.point, normal);
    this.events.emit('electrics:hit', { position: this.point, normal });
  }

  private blast(position: Vector3, radiusM: number): void {
    for (const fixture of this.fixtures) {
      if (this.broken.has(fixture.index) || fixture.centre.distanceTo(position) >= radiusM || isShielded(position, fixture.centre, this.collision)) continue;
      this.break(fixture, fixture.centre, this.normal.subVectors(position, fixture.centre).normalize(), 'blast');
    }
    for (const box of this.electrics) {
      if (!nearestOnSide(box, position, this.point, this.normal)) continue;
      if (this.point.distanceTo(position) >= radiusM || isShielded(position, this.point, this.collision)) continue;
      if (!box.open) keepOnFace(box, this.point, this.normal);
      this.events.emit('electrics:hit', { position: this.point, normal: this.normal });
    }
  }

  private break({ index, kind }: Fixture, position: Vector3, normal: Vector3, by: By): void {
    this.broken.add(index);
    this.events.emit('fixture:broken', { index, kind, position, normal, by });
  }
}

/** Moves a point on one of a box's sides in from its edges, so a burnt patch there does not hang over them. */
function keepOnFace(box: LevelBox, point: Vector3, normal: Vector3): void {
  const { burnWidthM, burnHeightM } = fixtureConfig;
  const at = toLocal(box, point.x, point.z);
  const out = dirToLocal(box, normal.x, normal.z);
  const within = (value: number, halfM: number, marginM: number) => Math.min(Math.max(value, -Math.max(halfM - marginM, 0)), Math.max(halfM - marginM, 0));
  if (Math.abs(out.x) < 0.5) at.x = within(at.x, box.widthM / 2, burnWidthM / 2);
  if (Math.abs(out.z) < 0.5) at.z = within(at.z, box.depthM / 2, burnWidthM / 2);
  const middleM = (box.yM ?? 0) + box.heightM / 2;
  if (Math.abs(normal.y) < 0.5) point.y = middleM + within(point.y - middleM, box.heightM / 2, burnHeightM / 2);
  const world = toWorld(box, at.x, at.z);
  point.x = world.x;
  point.z = world.z;
}

/** The point of a box's four sides nearest `from`, and the way that side faces; false if `from` is over or in its footprint. */
function nearestOnSide(box: LevelBox, from: Vector3, point: Vector3, normal: Vector3): boolean {
  const at = toLocal(box, from.x, from.z);
  const x = Math.min(Math.max(at.x, -box.widthM / 2), box.widthM / 2);
  const z = Math.min(Math.max(at.z, -box.depthM / 2), box.depthM / 2);
  const [asideX, asideZ] = [at.x - x, at.z - z];
  if (asideX === 0 && asideZ === 0) return false;
  const out = Math.abs(asideX) > Math.abs(asideZ) ? dirToWorld(box, Math.sign(asideX), 0) : dirToWorld(box, 0, Math.sign(asideZ));
  const world = toWorld(box, x, z);
  point.set(world.x, Math.min(Math.max(from.y, box.yM ?? 0), (box.yM ?? 0) + box.heightM), world.z);
  normal.set(out.x, 0, out.z);
  return true;
}
