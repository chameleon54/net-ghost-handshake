import * as THREE from 'three';
import { createRng, seedFromText, type Rng } from '../audio/synth';
import { glassConfig } from '../config/glass';
import type { EventBus } from '../core/events';
import { dirToWorld } from '../level/boxShape';
import { createRayHit, type LevelCollision } from '../level/collision';
import { runsAlongX, type GlassPane } from '../level/glass';
import type { WeaponEvents } from '../weapons/events';
import { nextBuffer } from './spareBuffers';
import { cutPane, knockedOut, teethOf, type FacePoint, type GlassPiece } from './glassPieces';

const gravityMps2 = 9.8;
const crackColour = 0xcfe6f0;
const shardColour = 0x9fdcf2;
const sprayShare = 0.6; // how far sideways a shard may fly, as a share of its speed
const landingGuessSec = 0.4; // a shard lands on whatever is under the spot it reaches after this long
const shrinkSec = 0.5; // a shard shrinks away over the last part of its life
const lieLiftM = 0.01; // it lies just off the surface, so it does not flicker against it
const maxSpinRadPerSec = 9;
const down = new THREE.Vector3(0, -1, 0);

/** Where a pane's face is in the world: its lower left corner, the way it runs, and the way it faces. */
interface Face {
  origin: THREE.Vector3;
  along: THREE.Vector3;
  out: THREE.Vector3;
  lengthM: number;
}

/** A pane that has been hit: the pieces still in it. Its mesh draws them in place of the whole pane. */
interface Damaged {
  mesh: THREE.Mesh;
  whole: THREE.BufferGeometry;
  cracks: THREE.LineSegments;
  face: Face;
  standing: GlassPiece[];
  holes: FacePoint[];
  rng: Rng;
}

/** A piece on its way down, or lying where it fell. */
interface Shard {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  turn: THREE.Quaternion;
  spinAxis: THREE.Vector3;
  spinRadPerSec: number;
  sizeM: number;
  groundY: number;
  lying: boolean;
  /** Seconds left; 0 or less: not in use. */
  leftSec: number;
}

// What breaking glass looks like (5.4, piece by piece since 5.6B). A pane is a plain box until its first hit, which cuts it
// into pieces. Each hit knocks out the pieces round the bullet, so a ragged hole grows, with cracks round it; the last hit,
// or a blast, brings down the rest but for jagged teeth along the bottom. Pieces fall as tumbling shards from one shared
// pool. Looks only: when a pane opens for walking and routes is `GlassSystem`'s business, and teeth block nothing.
// A damaged pane keeps its mesh and only its shape is swapped, so whatever hides the level's meshes (the editor) still works.
export class GlassFx {
  private readonly damaged = new Map<string, Damaged>();
  private readonly crackMaterial = new THREE.LineBasicMaterial({ color: crackColour, transparent: true, opacity: 0.8 });
  private readonly shards: Shard[] = [];
  private readonly shardMesh: THREE.InstancedMesh;
  private nextShard = 0;
  private readonly matrix = new THREE.Matrix4();
  private readonly scale = new THREE.Vector3();
  private readonly spin = new THREE.Quaternion();
  private readonly probe = new THREE.Vector3();
  private readonly ground = createRayHit();

  constructor(
    scene: THREE.Scene,
    events: EventBus<WeaponEvents>,
    private readonly paneMeshes: ReadonlyMap<string, THREE.Mesh>,
    private readonly collision: Pick<LevelCollision, 'raycast'>,
  ) {
    const material = new THREE.MeshStandardMaterial({ color: shardColour, transparent: true, opacity: 0.55, roughness: 0.2, side: THREE.DoubleSide, depthWrite: false });
    this.shardMesh = new THREE.InstancedMesh(shardGeometry(), material, glassConfig.maxShards);
    this.shardMesh.frustumCulled = false; // the shards move, so the bounds would be stale
    for (let i = 0; i < glassConfig.maxShards; i++) {
      this.shards.push({ position: new THREE.Vector3(), velocity: new THREE.Vector3(), turn: new THREE.Quaternion(), spinAxis: new THREE.Vector3(), spinRadPerSec: 0, sizeM: 0, groundY: 0, lying: false, leftSec: 0 });
      this.shardMesh.setMatrixAt(i, this.matrix.makeScale(0, 0, 0));
    }
    // Left visible (every shard at size 0) until the first update, so its shader is ready before the first pane breaks.
    scene.add(this.shardMesh);
    events.on('glass:cracked', ({ pane, position, direction, hits }) => this.punch(pane, position, direction, hits));
    events.on('glass:broken', ({ pane, direction }) => this.shatter(pane, direction));
  }

  /** Every pane whole again, the cracks and shards gone (instant restart). */
  clear(): void {
    for (const { mesh, whole, cracks } of this.damaged.values()) {
      mesh.geometry.dispose();
      mesh.geometry = whole;
      mesh.remove(cracks);
      cracks.geometry.dispose();
    }
    this.damaged.clear();
    this.shards.forEach((shard, i) => {
      shard.leftSec = 0;
      this.shardMesh.setMatrixAt(i, this.matrix.makeScale(0, 0, 0)); // or it would hang there when the next pane breaks
    });
    this.shardMesh.visible = false;
  }

  update(dtSec: number): void {
    const any = this.shards.some((shard) => shard.leftSec > 0);
    this.shardMesh.visible = any;
    if (!any) return;
    this.shardMesh.instanceMatrix = nextBuffer(this.shardMesh.instanceMatrix);
    this.shards.forEach((shard, i) => {
      if (shard.leftSec <= 0) return;
      shard.leftSec -= dtSec;
      if (!shard.lying) {
        shard.velocity.y -= gravityMps2 * dtSec;
        shard.position.addScaledVector(shard.velocity, dtSec);
        shard.turn.premultiply(this.spin.setFromAxisAngle(shard.spinAxis, shard.spinRadPerSec * dtSec));
        if (shard.position.y <= shard.groundY + lieLiftM) {
          shard.position.y = shard.groundY + lieLiftM;
          shard.turn.setFromAxisAngle(this.probe.set(1, 0, 0), -Math.PI / 2); // flat
          shard.turn.premultiply(this.spin.setFromAxisAngle(this.probe.set(0, 1, 0), i)); // each its own way round
          shard.lying = true;
        }
      }
      this.scale.setScalar(shard.sizeM * THREE.MathUtils.clamp(shard.leftSec / shrinkSec, 0, 1));
      this.shardMesh.setMatrixAt(i, this.matrix.compose(shard.position, shard.turn, this.scale));
    });
  }

  /** A bullet went through: the pieces round it fall, and the hole gets its cracks. */
  private punch(pane: GlassPane, position: THREE.Vector3, direction: THREE.Vector3, hits: number): void {
    const damage = this.damage(pane);
    if (!damage) return;
    const { face } = damage;
    const at: FacePoint = { u: this.probe.subVectors(position, face.origin).dot(face.along), v: position.y - face.origin.y };
    const radii = glassConfig.holeRadiusM;
    const out = knockedOut(damage.standing, at, radii[Math.min(hits, radii.length) - 1]);
    damage.standing = damage.standing.filter((piece) => !out.includes(piece));
    damage.holes.push(at);
    this.redraw(damage, damage.standing.map((piece) => piece.corners));
    damage.cracks.geometry.dispose();
    damage.cracks.geometry = crackGeometry(face, damage.standing, damage.holes);
    for (const piece of out) this.drop(face, piece, direction);
  }

  /** The rest of the pane comes down, but for the teeth. */
  private shatter(pane: GlassPane, direction: THREE.Vector3): void {
    const damage = this.damage(pane);
    if (!damage) return;
    for (const piece of damage.standing) this.drop(damage.face, piece, direction);
    this.redraw(damage, teethOf(damage.standing, damage.rng));
    damage.standing = [];
    damage.cracks.visible = false;
  }

  /** The pane's pieces, cut now if this is its first hit. The same pane is always cut the same way. */
  private damage(pane: GlassPane): Damaged | null {
    const known = this.damaged.get(pane.id);
    if (known) return known;
    const mesh = this.paneMeshes.get(pane.id);
    if (!mesh) return null; // a pane that is not drawn
    const face = faceOf(pane);
    const rng = createRng(seedFromText(pane.id));
    const cracks = new THREE.LineSegments(new THREE.BufferGeometry(), this.crackMaterial);
    mesh.add(cracks); // hidden and shown with the pane
    const fresh: Damaged = { mesh, whole: mesh.geometry, cracks, face, standing: cutPane(face.lengthM, pane.box.heightM, rng), holes: [], rng };
    this.damaged.set(pane.id, fresh);
    return fresh;
  }

  private redraw(damage: Damaged, shapes: readonly (readonly FacePoint[])[]): void {
    if (damage.mesh.geometry !== damage.whole) damage.mesh.geometry.dispose();
    damage.mesh.geometry = facesGeometry(damage.face, shapes);
  }

  /** One piece falls out as a shard, the way the bullet or blast was going. The oldest shard is reused when all are busy. */
  private drop(face: Face, piece: GlassPiece, direction: THREE.Vector3): void {
    const shard = this.shards[this.nextShard];
    this.nextShard = (this.nextShard + 1) % this.shards.length;
    place(face, piece.seed, 0, shard.position);
    const speedMps = glassConfig.shardSpeedMps * (0.4 + Math.random() * 0.6);
    const spray = (): number => (Math.random() * 2 - 1) * sprayShare;
    shard.velocity.set(direction.x + spray(), direction.y + spray(), direction.z + spray()).multiplyScalar(speedMps);
    shard.turn.setFromUnitVectors(this.probe.set(0, 0, 1), face.out);
    shard.spinAxis.randomDirection();
    shard.spinRadPerSec = Math.random() * maxSpinRadPerSec;
    shard.sizeM = Math.min(Math.sqrt(areaM2(piece.corners)), glassConfig.shardMaxM);
    shard.lying = false;
    shard.leftSec = glassConfig.shardLifeSec * (0.8 + Math.random() * 0.4);
    // shortcut: the surface is looked up once, under where it will roughly be, so a shard may end up slightly over an edge
    // or go into a wall; upgrade to a ray per step if that is ever noticed.
    this.probe.copy(shard.position);
    this.probe.x += shard.velocity.x * landingGuessSec;
    this.probe.z += shard.velocity.z * landingGuessSec;
    shard.groundY = this.collision.raycast(this.probe, down, this.probe.y + 1, this.ground) ? this.ground.point.y : 0;
  }
}

function faceOf({ box }: GlassPane): Face {
  const alongX = runsAlongX(box);
  // The way it runs and the way it faces, chosen so that counter-clockwise on the face is counter-clockwise seen from outside.
  const along = alongX ? dirToWorld(box, 1, 0) : dirToWorld(box, 0, -1);
  const out = alongX ? dirToWorld(box, 0, 1) : dirToWorld(box, 1, 0);
  const lengthM = alongX ? box.widthM : box.depthM;
  return {
    origin: new THREE.Vector3(box.xM - (along.x * lengthM) / 2, box.yM ?? 0, box.zM - (along.z * lengthM) / 2),
    along: new THREE.Vector3(along.x, 0, along.z),
    out: new THREE.Vector3(out.x, 0, out.z),
    lengthM,
  };
}

/** A point of the face in the world, `offM` out from the pane's middle. */
function place(face: Face, at: FacePoint, offM: number, out: THREE.Vector3): THREE.Vector3 {
  out.copy(face.origin).addScaledVector(face.along, at.u).addScaledVector(face.out, offM);
  out.y += at.v;
  return out;
}

/** Flat shapes on both faces of the pane. No edges are drawn between pieces, so an undamaged part looks as it did whole. */
function facesGeometry(face: Face, shapes: readonly (readonly FacePoint[])[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const point = new THREE.Vector3();
  for (const side of [1, -1]) {
    const add = (at: FacePoint): void => {
      place(face, at, (side * glassConfig.drawnThicknessM) / 2, point);
      positions.push(point.x, point.y, point.z);
      normals.push(face.out.x * side, 0, face.out.z * side);
    };
    for (const corners of shapes) {
      for (let i = 1; i + 1 < corners.length; i++) {
        add(corners[0]);
        add(corners[side === 1 ? i : i + 1]);
        add(corners[side === 1 ? i + 1 : i]);
      }
    }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
}

/** The edges of the pieces near a hole, as lines. */
function crackGeometry(face: Face, standing: readonly GlassPiece[], holes: readonly FacePoint[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const point = new THREE.Vector3();
  for (const { corners } of standing) {
    corners.forEach((from, i) => {
      const to = corners[(i + 1) % corners.length];
      const near = holes.some((hole) => Math.hypot((from.u + to.u) / 2 - hole.u, (from.v + to.v) / 2 - hole.v) <= glassConfig.crackReachM);
      if (!near) return;
      for (const end of [from, to]) positions.push(...place(face, end, 0, point).toArray());
    });
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
}

/** An uneven four-cornered splinter about 1 m across, facing +z; each shard scales it to its piece's size. */
function shardGeometry(): THREE.BufferGeometry {
  const corners = [-0.5, -0.35, 0, 0.45, -0.5, 0, 0.55, 0.25, 0, -0.2, 0.55, 0];
  return new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(corners, 3))
    .setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
    .setIndex([0, 1, 2, 0, 2, 3]);
}

export function areaM2(corners: readonly FacePoint[]): number {
  return corners.reduce((sum, a, i) => sum + a.u * corners[(i + 1) % corners.length].v - corners[(i + 1) % corners.length].u * a.v, 0) / 2;
}
