import { DoubleSide, Matrix4, Mesh, MeshBasicMaterial, Raycaster, Vector3, type Intersection } from 'three';
import { gasTanks } from '../config/gas';
import { leakConfig as config, leakLooks, leakyModels, type LeakKind } from '../config/leaks';
import type { EventBus } from '../core/events';
import { distanceToBoxM } from '../level/boxShape';
import type { LevelCollision } from '../level/collision';
import type { LevelBox, LevelDressing } from '../level/levelData';
import { dressingMatrix, modelMatrices } from '../level/modelFit';
import type { LoadedModel } from '../level/models';
import type { Prop, PropSystem } from '../props/props';
import type { WeaponEvents } from '../weapons/events';
import { blastDistanceM, type Blast } from '../weapons/grenade/blast';
import type { Clouds } from './clouds';

/** A box or a piece of decoration that leaks where it is hit. */
interface Leaky {
  readonly kind: LeakKind;
  /** Its shape in the world, for finding the hole. */
  readonly meshes: readonly Mesh[];
  /** The solid box it stands in, if it is one. */
  readonly box: LevelBox | null;
  /** Its name in the level, and its place in the `dressing` list, or -1 for a box. */
  readonly id: string;
  readonly index: number;
  /** It holds gas that burns: its hits are counted (src/life/gas.ts). */
  readonly gas: boolean;
  /** It exploded: nothing is left in it. */
  spent: boolean;
  quietSec: number;
  refillSec: number;
}

const onSurfaceM = 0.03; // as in src/life/fixtures.ts
const shape = new MeshBasicMaterial({ side: DoubleSide });

// Pipes, tanks, bottles and extinguishers that leak where they are hit (5.8 part B, decisions 331 and 335). As for the
// lamps, a bullet flies on through decoration, so what it holed is worked out from the line it flew. Everyone's bullets
// count, and a blast opens the nearest pieces it can see. `leak:started` tells the jet, the puddle and the hiss; the cloud
// goes to `Clouds`. Loose pieces (an extinguisher on the floor, a drum) are props: they are hit where they are now.
export class Leaks {
  /** The loose props, once their physics has loaded; until then they count as standing where the level has them. */
  props: PropSystem | null = null;
  private readonly pieces: Leaky[] = [];
  private readonly ray = new Raycaster();
  private readonly found: Intersection[] = [];
  private readonly point = new Vector3();
  private readonly out = new Vector3();
  private readonly centre = new Vector3();

  constructor(
    private readonly events: EventBus<WeaponEvents>,
    dressing: readonly LevelDressing[],
    boxes: readonly LevelBox[],
    models: ReadonlyMap<string, LoadedModel>,
    private readonly collision: LevelCollision,
    private readonly clouds: Clouds,
  ) {
    const add = (id: string, name: string | undefined, index: number, box: LevelBox | null, places: (model: LoadedModel) => Matrix4[]): void => {
      const kind = leakyModels[name ?? ''];
      const model = models.get(name ?? '');
      if (!kind || !model) return;
      const meshes = places(model).flatMap((place) =>
        model.parts.map(({ geometry }) => {
          const mesh = new Mesh(geometry, shape);
          mesh.matrixWorld.copy(place);
          return mesh;
        }),
      );
      this.pieces.push({ kind, meshes, box, id, index, gas: gasTanks[name ?? ''] !== undefined, spent: false, quietSec: 0, refillSec: 0 });
    };
    dressing.forEach((item, index) => add(item.id, item.model, index, null, ({ bounds }) => [dressingMatrix(item, bounds)]));
    for (const box of boxes) add(box.id, box.model, -1, box, ({ bounds }) => modelMatrices(box, bounds, box.modelYawDeg ?? 0, box.modelFit, box.modelOverM));
    events.on('shot:landed', ({ muzzle, end, shooter }) => this.shot(muzzle, end, shooter));
    events.on('grenade:exploded', (blast) => this.blast(blast));
    events.on('gas:exploded', ({ id }) => {
      for (const piece of this.pieces) if (piece.id === id) piece.spent = true;
    });
  }

  update(dtSec: number): void {
    for (const piece of this.pieces) {
      piece.quietSec -= dtSec;
      piece.refillSec -= dtSec;
    }
  }

  /** Every piece full again (instant restart). */
  reset(): void {
    for (const piece of this.pieces) {
      piece.quietSec = piece.refillSec = 0;
      piece.spent = false;
    }
  }

  private shot(muzzle: Vector3, end: Vector3, by: 'player' | 'enemy'): void {
    const lengthM = this.out.subVectors(muzzle, end).length();
    if (lengthM < 1e-6) return;
    this.out.divideScalar(lengthM); // out of the hole, back along the bullet's way
    this.ray.set(muzzle, this.out.clone().negate());
    const struck = this.props?.propAlong(muzzle, this.ray.ray.direction, lengthM);
    for (const piece of this.pieces) {
      const loose = this.looseProp(piece);
      if (loose) {
        if (loose === struck) this.leak(piece, end, this.out, loose);
        continue;
      }
      // A solid box stops the bullet at its side: the tank or the bottle is a little further in.
      const stoppedBy = piece.box !== null && distanceToBoxM(piece.box, end.x, end.y, end.z) < onSurfaceM;
      if (piece.box && !stoppedBy) continue;
      this.ray.far = lengthM + (stoppedBy ? config.intoBoxM : 0);
      this.found.length = 0;
      this.ray.intersectObjects(piece.meshes as Mesh[], false, this.found);
      if (this.found.length === 0) continue;
      const { point } = this.found[0];
      this.leak(piece, point, this.out);
      if (piece.gas && !piece.spent) this.events.emit('gas:hit', { id: piece.id, position: point, direction: this.out, by }); // every hit counts, also those too soon for a jet
    }
  }

  /** A blast opens the few nearest pieces it can see. */
  private blast(blast: Blast): void {
    const { position } = blast;
    const near = this.pieces
      .map((piece) => ({ piece, loose: this.looseProp(piece), at: this.nearest(piece, position) }))
      .filter(({ piece, at }) => !piece.spent && blastDistanceM(blast, at, this.collision) < Infinity)
      .sort((a, b) => a.at.distanceTo(position) - b.at.distanceTo(position))
      .slice(0, config.blastLeaks);
    for (const { piece, loose, at } of near) this.leak(piece, at, this.out.subVectors(position, at).normalize(), loose);
  }

  private nearest(piece: Leaky, to: Vector3): Vector3 {
    const loose = this.looseProp(piece);
    if (loose) return loose.body.centre.clone();
    const best = new Vector3(Infinity, 0, 0);
    for (const { geometry, matrixWorld } of piece.meshes) {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const at = geometry.boundingBox!.clone().applyMatrix4(matrixWorld).clampPoint(to, this.point);
      if (at.distanceTo(to) < best.distanceTo(to)) best.copy(at);
    }
    return best;
  }

  private looseProp({ index }: Leaky): Prop | undefined {
    return index < 0 ? undefined : this.props?.props.find((prop) => prop.index === index);
  }

  private leak(piece: Leaky, at: Vector3, direction: Vector3, loose?: Prop): void {
    const { kind } = piece;
    const { cloud, refillSec } = leakLooks[kind];
    const full = piece.refillSec <= 0;
    if (piece.spent || piece.quietSec > 0 || (!full && refillSec === Infinity)) return;
    piece.quietSec = config.againSec;
    this.events.emit('leak:started', { kind, position: at, direction, follow: loose?.body });
    if (!cloud || !full) return;
    piece.refillSec = refillSec;
    this.centre.copy(direction).multiplyScalar(cloud.outM).add(at);
    this.centre.y += cloud.upM;
    this.clouds.add(cloud, this.centre);
  }
}
