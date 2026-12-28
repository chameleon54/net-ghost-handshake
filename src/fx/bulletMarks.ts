import * as THREE from 'three';
import { struckLooks, type Struck } from '../config/impacts';
import { rifleConfig } from '../config/rifle';
import type { EventBus } from '../core/events';
import type { WeaponEvents } from '../weapons/events';

const maxMarks = 64; // the oldest is reused when they run out
const liftM = 0.01; // sits just off the surface so it does not flicker against it
const picturePx = 128;
const surfaces = Object.keys(struckLooks) as Struck[];
const forward = new THREE.Vector3(0, 0, 1);
const one = new THREE.Vector3(1, 1, 1);

/** Something a hole can stick to (a prop, 5.5g follow-up 2): it moves, and it may break. */
export interface MarkAnchor {
  readonly body: { readonly centre: THREE.Vector3; readonly turn: THREE.Quaternion };
  readonly broken: boolean;
}

/** Where a shot met a prop's drawn surface (into `point` and `normal`): the prop; 'gap' for its box but not its model; null for no prop. */
export type PropSurface = (muzzle: THREE.Vector3, end: THREE.Vector3, point: THREE.Vector3, normal: THREE.Vector3) => MarkAnchor | 'gap' | null;

// The marks bullets leave, a picture per kind of surface (5.8 part D): a pale crater in concrete, a hole with a bright rim in
// metal, a star of cracks in a tile, a clean dark hole in equipment. Pooled in a ring: the 65th shot reuses the 1st mark. A
// hole in a prop sticks to it and moves with it, and goes when the prop breaks.
export class BulletMarks {
  private readonly marks: THREE.Mesh[] = [];
  private next = 0;
  private readonly turn = new THREE.Quaternion();
  /** The prop each mark is stuck to, or null for the level; and the mark's place in that prop's frame. */
  private readonly anchors: (MarkAnchor | null)[] = [];
  private readonly local: THREE.Matrix4[] = [];
  private readonly frame = new THREE.Matrix4();
  private readonly materials = new Map<Struck, THREE.Material>();

  constructor(scene: THREE.Scene, events: EventBus<WeaponEvents>) {
    // One square from -1 to 1, scaled to the radius in the config each time, so the panel can change it live. Lit like the
    // wall it is on, so a pale crater does not glow in a dark corner.
    const geometry = new THREE.PlaneGeometry(2, 2);
    for (const surface of surfaces) {
      const material = new THREE.MeshStandardMaterial({ map: markPicture(surface), roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      this.materials.set(surface, material);
    }
    for (let i = 0; i < maxMarks; i++) {
      const mark = new THREE.Mesh(geometry, this.materials.get(surfaces[i % surfaces.length])); // each picture once, so all are ready before the start
      mark.receiveShadow = true;
      mark.visible = false;
      scene.add(mark);
      this.marks.push(mark);
      this.anchors.push(null);
      this.local.push(new THREE.Matrix4());
    }
    events.on('bullet:struck', ({ surface, position, normal, on }) => {
      if (on !== 'gap') this.place(surface, position, normal, on); // through the air inside a prop's box: no hole hanging there
    });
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

  private place(surface: Struck, point: THREE.Vector3, normal: THREE.Vector3, anchor: MarkAnchor | null): void {
    const i = this.next;
    const mark = this.marks[i];
    this.next = (this.next + 1) % maxMarks;
    mark.material = this.materials.get(surface)!;
    mark.position.copy(normal).multiplyScalar(liftM).add(point);
    mark.quaternion.setFromUnitVectors(forward, normal);
    // A random spin around the normal so the spots do not all look the same.
    mark.quaternion.multiply(this.turn.setFromAxisAngle(forward, Math.random() * Math.PI * 2));
    mark.scale.setScalar(rifleConfig.markRadiusM * struckLooks[surface].markScale);
    mark.visible = true;
    this.anchors[i] = anchor;
    if (anchor) {
      // The mark's place in the prop's own frame, so `update` can carry it along.
      mark.updateMatrix();
      this.local[i].copy(this.frame.compose(anchor.body.centre, anchor.body.turn, one).invert()).multiply(mark.matrix);
    }
  }
}

/** From 1 at `from` to 0 at `to`, softly. */
const falls = (value: number, from: number, to: number): number => 1 - THREE.MathUtils.smoothstep(value, from, to);

/** One pixel of a mark: how light it is and how much it covers (0 to 1), `out` from its middle (1 at the edge) at `angle`. */
const pixels: Record<Struck, (out: number, angle: number) => [light: number, cover: number]> = {
  // a pale, ragged crater round a dark hole
  concrete: (out, angle) => {
    const ragged = 0.66 + 0.08 * Math.sin(angle * 2 + 1) + 0.06 * Math.sin(angle * 3 + 4) + 0.05 * Math.sin(angle * 5 + 2) + 0.03 * Math.sin(angle * 11) + 0.02 * Math.sin(angle * 17 + 3);
    const hole = falls(out, 0.16 + 0.04 * Math.sin(angle * 3), 0.42);
    return [0.74 - 0.7 * hole, Math.max(hole, 0.75 * falls(out, ragged - 0.2, ragged + 0.08))];
  },
  // a small black hole, a bright torn rim, soot round it
  metal: (out, angle) => {
    const rim = 0.5 + 0.03 * Math.sin(angle * 2 + 1) + 0.025 * Math.sin(angle * 3);
    const bright = falls(Math.abs(out - rim), 0.03, 0.12) * (0.7 + 0.3 * Math.sin(angle + 1)); // one side catches more light
    return [0.02 + 0.93 * bright, Math.max(falls(out, rim, rim + 0.06), bright, 0.45 * falls(out, 0.5, 1))];
  },
  // a chipped spot and cracks running out of it, each its own length
  tile: (out, angle) => {
    const hole = falls(out, 0.09, 0.15);
    const chipped = 0.28 + 0.05 * Math.sin(angle * 2 + 1) + 0.04 * Math.sin(angle * 3) + 0.03 * Math.sin(angle * 7 + 2);
    const chip = 0.85 * falls(out, chipped - 0.05, chipped + 0.03);
    let crack = 0;
    for (const [at, reach] of [[0.3, 0.95], [1.2, 0.6], [2.2, 0.85], [3.0, 0.7], [4.1, 1], [5.0, 0.55], [5.7, 0.8]]) {
      const bend = at + 0.12 * Math.sin(out * 9 + at * 5);
      const aside = Math.abs(Math.atan2(Math.sin(angle - bend), Math.cos(angle - bend))) * out;
      if (Math.cos(angle - bend) > 0) crack = Math.max(crack, falls(aside, 0.008, 0.026) * falls(out, reach - 0.25, reach));
    }
    const pale = chip * (1 - hole);
    return [0.8 * pale, Math.max(hole, chip, 0.85 * crack)];
  },
  // a clean dark hole through thin sheet, a hair of bare metal round it
  equipment: (out, angle) => {
    const edge = 0.56 + 0.05 * Math.sin(angle * 2 + 2) + 0.03 * Math.sin(angle * 3) + 0.015 * Math.sin(angle * 9);
    const bare = falls(Math.abs(out - edge), 0.03, 0.1) * (0.75 + 0.25 * Math.sin(angle * 2));
    return [0.02 + 0.55 * bare, Math.max(falls(out, edge, edge + 0.05), 0.9 * bare)];
  },
};

/** A mark's picture. None in tests. */
function markPicture(surface: Struck): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = picturePx;
  const g = canvas.getContext('2d')!;
  const picture = g.createImageData(picturePx, picturePx);
  for (let i = 0; i < picturePx * picturePx; i++) {
    const x = ((i % picturePx) + 0.5) / (picturePx / 2) - 1;
    const y = (Math.floor(i / picturePx) + 0.5) / (picturePx / 2) - 1;
    const out = Math.hypot(x, y);
    const [light, cover] = out < 1 ? pixels[surface](out, Math.atan2(y, x)) : [0, 0];
    picture.data.set([light * 255, light * 255, light * 255, cover * 255], i * 4);
  }
  g.putImageData(picture, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
