import * as THREE from 'three';
import { nextPositions } from './spareBuffers';

const gravityMps2 = 9.8;
const spreadShare = 0.8; // how far sideways from the way it is thrown a spark may fly, as a share of its speed

/** One burst: how many pieces (at most the pool's), and how they look and fly. */
export interface SparkLook {
  readonly count: number;
  readonly colour: THREE.Color;
  readonly speedMps: number;
  readonly lifeSec: number;
  readonly sizeM: number;
  /** For dust: the size it grows to, how much it hides at first (0 to 1), its share of gravity, and the share of its speed it loses a second. */
  readonly growsToM?: number;
  readonly opacity?: number;
  readonly gravityShare?: number;
  readonly dragPerSec?: number;
}

interface Burst {
  points: THREE.Points;
  material: THREE.PointsMaterial;
  velocities: Float32Array;
  look: SparkLook | null;
  ageSec: number;
}

// Small things that fly off a point, fall and fade: what a bullet knocks off a surface (`ImpactFx`) and electric sparks
// (`ElectricFx`). Pooled in a ring: nothing is created while playing. Cosmetic only.
export class SparkPool {
  private readonly bursts: Burst[] = [];
  private next = 0;

  constructor(
    scene: THREE.Scene,
    burstCount: number,
    mostPerBurst: number,
    /** A soft picture for each piece (dust); left out, small squares. */
    picture: THREE.Texture | null = null,
  ) {
    for (let i = 0; i < burstCount; i++) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(mostPerBurst * 3), 3));
      const material = new THREE.PointsMaterial({ map: picture, transparent: true, depthWrite: false });
      const points = new THREE.Points(geometry, material);
      points.visible = false;
      points.frustumCulled = false; // its points move, so the bounds would be stale
      scene.add(points);
      this.bursts.push({ points, material, velocities: new Float32Array(mostPerBurst * 3), look: null, ageSec: 0 });
    }
  }

  /** Removes every spark (instant restart). */
  clear(): void {
    for (const burst of this.bursts) this.end(burst);
  }

  /** One burst from `at`, mostly along `normal`. */
  spawn(at: THREE.Vector3, normal: THREE.Vector3, look: SparkLook): void {
    const burst = this.bursts[this.next];
    this.next = (this.next + 1) % this.bursts.length;
    const position = nextPositions(burst.points.geometry);
    for (let i = 0; i < look.count; i++) {
      position.setXYZ(i, at.x, at.y, at.z);
      // Mostly out along the normal, scattered sideways, each at its own speed.
      const speedMps = look.speedMps * (0.5 + Math.random() * 0.5);
      burst.velocities[i * 3] = (normal.x + (Math.random() * 2 - 1) * spreadShare) * speedMps;
      burst.velocities[i * 3 + 1] = (normal.y + (Math.random() * 2 - 1) * spreadShare) * speedMps;
      burst.velocities[i * 3 + 2] = (normal.z + (Math.random() * 2 - 1) * spreadShare) * speedMps;
    }
    burst.points.geometry.setDrawRange(0, look.count);
    burst.material.color.copy(look.colour);
    burst.material.size = look.sizeM;
    burst.material.opacity = look.opacity ?? 1;
    burst.look = look;
    burst.ageSec = 0;
    burst.points.visible = true;
  }

  update(dtSec: number): void {
    for (const burst of this.bursts) {
      const { look } = burst;
      if (!look) continue;
      burst.ageSec += dtSec;
      const age = burst.ageSec / Math.max(look.lifeSec, 1e-3);
      if (age >= 1) {
        this.end(burst);
        continue;
      }
      const position = nextPositions(burst.points.geometry);
      const v = burst.velocities;
      const kept = 1 - Math.min((look.dragPerSec ?? 0) * dtSec, 1);
      for (let i = 0; i < look.count; i++) {
        v[i * 3] *= kept;
        v[i * 3 + 1] = v[i * 3 + 1] * kept - gravityMps2 * (look.gravityShare ?? 1) * dtSec;
        v[i * 3 + 2] *= kept;
        position.setXYZ(i, position.getX(i) + v[i * 3] * dtSec, position.getY(i) + v[i * 3 + 1] * dtSec, position.getZ(i) + v[i * 3 + 2] * dtSec);
      }
      if (look.growsToM) burst.material.size = look.sizeM + (look.growsToM - look.sizeM) * (1 - (1 - age) ** 2); // fast at first
      burst.material.opacity = (look.opacity ?? 1) * (1 - age);
    }
  }

  private end(burst: Burst): void {
    burst.look = null;
    burst.points.visible = false;
  }
}
