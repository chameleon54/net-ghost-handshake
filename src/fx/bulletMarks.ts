import * as THREE from 'three';
import { rifleConfig } from '../config/rifle';
import type { EventBus } from '../core/events';
import type { WeaponEvents } from '../weapons/events';

const maxMarks = 64; // the oldest is reused when they run out
const liftM = 0.01; // sits just off the surface so it does not flicker against it
const markColour = 0x050505;
const markSides = 8;
const forward = new THREE.Vector3(0, 0, 1);
const one = new THREE.Vector3(1, 1, 1);

/** Something a hole can stick to (a prop, 5.5g follow-up 2): it moves, and it may break. */
export interface MarkAnchor {
  readonly body: { readonly centre: THREE.Vector3; readonly turn: THREE.Quaternion };
  readonly broken: boolean;
}

/** Where a shot met a prop's drawn surface (into `point` and `normal`): the prop; 'gap' for its box but not its model; null for no prop. */
export type PropSurface = (muzzle: THREE.Vector3, end: THREE.Vector3, point: THREE.Vector3, normal: THREE.Vector3) => MarkAnchor | 'gap' | null;

// Dark spots where bullets hit. Pooled in a ring: the 65th shot reuses the 1st mark. A hole in a prop sticks to it and
// moves with it, and goes when the prop breaks.
export class BulletMarks {
  private readonly marks: THREE.Mesh[] = [];
  private next = 0;
  private readonly turn = new THREE.Quaternion();
  /** The prop each mark is stuck to, or null for the level; and the mark's place in that prop's frame. */
  private readonly anchors: (MarkAnchor | null)[] = [];
  private readonly local: THREE.Matrix4[] = [];
  private readonly frame = new THREE.Matrix4();
  private readonly point = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private propSurface: PropSurface | null = null;

  constructor(scene: THREE.Scene, events: EventBus<WeaponEvents>) {
    // One unit-sized disc, scaled to the radius in the config each time, so the panel can change it live.
    const geometry = new THREE.CircleGeometry(1, markSides);
    const material = new THREE.MeshBasicMaterial({
      color: markColour,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    for (let i = 0; i < maxMarks; i++) {
      const mark = new THREE.Mesh(geometry, material);
      mark.visible = false;
      scene.add(mark);
      this.marks.push(mark);
      this.anchors.push(null);
      this.local.push(new THREE.Matrix4());
    }
    events.on('shot:landed', (shot) => {
      if (!shot.hit) return;
      const prop = this.propSurface?.(shot.muzzle, shot.end, this.point, this.normal) ?? null;
      if (prop === 'gap') return; // through the air inside a prop's box: no hole hanging there
      if (prop) this.place(this.point, this.normal, prop);
      else this.place(shot.end, shot.normal, null);
    });
  }

  /** Lets holes land on props' drawn surfaces and stick to them (once the props' physics has loaded). */
  stickTo(propSurface: PropSurface): void {
    this.propSurface = propSurface;
  }

  /** Moves each hole stuck to a prop with it; a broken prop's holes go with it. Once per frame. */
  update(): void {
    for (let i = 0; i < maxMarks; i++) {
      const anchor = this.anchors[i];
      if (!anchor) continue;
      const mark = this.marks[i];
      if (anchor.broken) {
        mark.visible = false;
        this.anchors[i] = null;
        continue;
      }
      this.frame.compose(anchor.body.centre, anchor.body.turn, one).multiply(this.local[i]);
      this.frame.decompose(mark.position, mark.quaternion, mark.scale);
    }
  }

  /** Removes every mark (instant restart). */
  clear(): void {
    for (const mark of this.marks) mark.visible = false;
    this.anchors.fill(null);
    this.next = 0;
  }

  private place(point: THREE.Vector3, normal: THREE.Vector3, anchor: MarkAnchor | null): void {
    const i = this.next;
    const mark = this.marks[i];
    this.next = (this.next + 1) % maxMarks;
    mark.position.copy(normal).multiplyScalar(liftM).add(point);
    mark.quaternion.setFromUnitVectors(forward, normal);
    // A random spin around the normal so the spots do not all look the same.
    mark.quaternion.multiply(this.turn.setFromAxisAngle(forward, Math.random() * Math.PI * 2));
    mark.scale.setScalar(rifleConfig.markRadiusM);
    mark.visible = true;
    this.anchors[i] = anchor;
    if (anchor) {
      // The mark's place in the prop's own frame, so `update` can carry it along.
      mark.updateMatrix();
      this.local[i].copy(this.frame.compose(anchor.body.centre, anchor.body.turn, one).invert()).multiply(mark.matrix);
    }
  }
}
