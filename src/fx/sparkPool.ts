import * as THREE from 'three';
import { nextPositions } from './spareBuffers';

const gravityMps2 = 9.8;
const spreadShare = 0.8; // how far sideways from the way it is thrown a spark may fly, as a share of its speed

interface Burst {
  points: THREE.Points;
  material: THREE.PointsMaterial;
  velocities: Float32Array;
  ageSec: number;
  active: boolean;
}

/** One kind of spark, read each time, so the debug panel can change it live. */
export interface SparkLook {
  speedMps: number;
  lifeSec: number;
  sizeM: number;
}

// Bright sparks that fly off a point, fall and fade: a bullet's (`ImpactSparks`) and electric ones (`ElectricFx`). Pooled
// in a ring: nothing is created while playing. Cosmetic only.
export class SparkPool {
  private readonly bursts: Burst[] = [];
  private next = 0;

  constructor(
    scene: THREE.Scene,
    burstCount: number,
    private readonly sparksPerBurst: number,
    colour: THREE.ColorRepresentation,
    private readonly look: () => SparkLook,
  ) {
    for (let i = 0; i < burstCount; i++) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sparksPerBurst * 3), 3));
      const material = new THREE.PointsMaterial({ color: colour, size: look().sizeM, transparent: true, depthWrite: false });
      const points = new THREE.Points(geometry, material);
      points.visible = false;
      points.frustumCulled = false; // its points move, so the bounds would be stale
      scene.add(points);
      this.bursts.push({ points, material, velocities: new Float32Array(sparksPerBurst * 3), ageSec: 0, active: false });
    }
  }

  /** Removes every spark (instant restart). */
  clear(): void {
    for (const burst of this.bursts) {
      burst.active = false;
      burst.points.visible = false;
    }
  }

  /** One burst from `at`, mostly along `normal`. */
  spawn(at: THREE.Vector3, normal: THREE.Vector3): void {
    const burst = this.bursts[this.next];
    this.next = (this.next + 1) % this.bursts.length;
    const { speedMps: fastestMps, sizeM } = this.look();
    const position = nextPositions(burst.points.geometry);
    for (let i = 0; i < this.sparksPerBurst; i++) {
      position.setXYZ(i, at.x, at.y, at.z);
      // Mostly out along the normal, scattered sideways, each at its own speed.
      const speedMps = fastestMps * (0.5 + Math.random() * 0.5);
      burst.velocities[i * 3] = (normal.x + (Math.random() * 2 - 1) * spreadShare) * speedMps;
      burst.velocities[i * 3 + 1] = (normal.y + (Math.random() * 2 - 1) * spreadShare) * speedMps;
      burst.velocities[i * 3 + 2] = (normal.z + (Math.random() * 2 - 1) * spreadShare) * speedMps;
    }
    burst.material.size = sizeM;
    burst.material.opacity = 1;
    burst.ageSec = 0;
    burst.active = true;
    burst.points.visible = true;
  }

  update(dtSec: number): void {
    const lifeSec = Math.max(this.look().lifeSec, 1e-3);
    for (const burst of this.bursts) {
      if (!burst.active) continue;
      burst.ageSec += dtSec;
      if (burst.ageSec >= lifeSec) {
        burst.active = false;
        burst.points.visible = false;
        continue;
      }
      const position = nextPositions(burst.points.geometry);
      const v = burst.velocities;
      for (let i = 0; i < this.sparksPerBurst; i++) {
        v[i * 3 + 1] -= gravityMps2 * dtSec;
        position.setXYZ(i, position.getX(i) + v[i * 3] * dtSec, position.getY(i) + v[i * 3 + 1] * dtSec, position.getZ(i) + v[i * 3 + 2] * dtSec);
      }
      burst.material.opacity = 1 - burst.ageSec / lifeSec;
    }
  }
}
