import * as THREE from 'three';
import { propConfig } from '../config/props';
import type { EventBus } from '../core/events';
import type { WeaponEvents } from '../weapons/events';

const shardColour = 0x9fdcf2;
const sheetColour = 0xf2f0e8;
const startSpreadM = 0.08; // pieces start this far around the broken prop's middle
const sprayShare = 0.7; // how far sideways a piece may fly, as a share of its speed
const sheetSwayPerSec = 4; // how fast a falling sheet rocks from side to side
const sheetThrowLossPerSec = 2; // share of its sideways throw a sheet loses each second to the air

interface Burst {
  points: THREE.Points;
  material: THREE.PointsMaterial;
  velocities: Float32Array;
  /** Each piece's own phase, so the sheets do not sway together. */
  phases: Float32Array;
  paper: boolean;
  floorY: number;
  ageSec: number;
  active: boolean;
}

// What a broken prop looks like (5.5e): glassware flies apart in small shards that fall and lie on the floor, a paper
// stack throws a handful of sheets that drift down slowly. Cosmetic only, like the window shards (`GlassFx`): bursts are
// pooled (the oldest is reused) and fade out.
export class PropFx {
  private readonly bursts: Burst[] = [];
  private next = 0;

  constructor(scene: THREE.Scene, events: EventBus<WeaponEvents>) {
    const count = propConfig.piecesPerBurst;
    for (let i = 0; i < propConfig.maxBursts; i++) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      const material = new THREE.PointsMaterial({ transparent: true, depthWrite: false });
      const points = new THREE.Points(geometry, material);
      points.visible = false;
      points.frustumCulled = false; // its points move, so the bounds would be stale
      scene.add(points);
      this.bursts.push({ points, material, velocities: new Float32Array(count * 3), phases: new Float32Array(count), paper: false, floorY: 0, ageSec: 0, active: false });
    }
    events.on('prop:broken', ({ position, direction, floorY, kind }) => this.spawn(position, direction, floorY, kind === 'paper'));
  }

  /** No pieces left (instant restart). */
  clear(): void {
    for (const burst of this.bursts) {
      burst.active = false;
      burst.points.visible = false;
    }
  }

  update(dtSec: number): void {
    for (const burst of this.bursts) {
      if (!burst.active) continue;
      burst.ageSec += dtSec;
      if (burst.ageSec >= propConfig.burstLifeSec) {
        burst.active = false;
        burst.points.visible = false;
        continue;
      }
      const position = burst.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      const v = burst.velocities;
      for (let i = 0; i < propConfig.piecesPerBurst; i++) {
        v[i * 3 + 1] -= propConfig.gravityMps2 * dtSec;
        let dx = v[i * 3] * dtSec;
        let dz = v[i * 3 + 2] * dtSec;
        if (burst.paper) {
          // Air holds a sheet up: it falls slowly, rocking sideways, and loses its throw quickly.
          v[i * 3 + 1] = Math.max(v[i * 3 + 1], -propConfig.sheetFallMps);
          const sway = Math.sin(burst.ageSec * sheetSwayPerSec + burst.phases[i]) * propConfig.sheetDriftMps * dtSec;
          dx += sway;
          dz += sway * Math.cos(burst.phases[i]);
          const kept = 1 - Math.min(dtSec * sheetThrowLossPerSec, 1);
          v[i * 3] *= kept;
          v[i * 3 + 2] *= kept;
        }
        const y = position.getY(i) + v[i * 3 + 1] * dtSec;
        if (y <= burst.floorY) {
          position.setXYZ(i, position.getX(i), burst.floorY, position.getZ(i)); // lies where it fell
          v[i * 3] = v[i * 3 + 1] = v[i * 3 + 2] = 0;
          continue;
        }
        position.setXYZ(i, position.getX(i) + dx, y, position.getZ(i) + dz);
      }
      position.needsUpdate = true;
      burst.material.opacity = Math.min(1, 2 * (1 - burst.ageSec / propConfig.burstLifeSec)); // fades in the second half
    }
  }

  private spawn(at: THREE.Vector3, direction: THREE.Vector3, floorY: number, paper: boolean): void {
    const burst = this.bursts[this.next];
    this.next = (this.next + 1) % this.bursts.length;
    burst.paper = paper;
    burst.floorY = floorY;
    burst.material.color.set(paper ? sheetColour : shardColour);
    burst.material.size = paper ? propConfig.sheetSizeM : propConfig.shardSizeM;
    const speedMps = paper ? propConfig.sheetSpeedMps : propConfig.shardSpeedMps;
    const position = burst.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const spread = (): number => (Math.random() * 2 - 1) * startSpreadM;
    for (let i = 0; i < propConfig.piecesPerBurst; i++) {
      position.setXYZ(i, at.x + spread(), at.y + spread(), at.z + spread());
      const pieceMps = speedMps * (0.4 + Math.random() * 0.6);
      burst.velocities[i * 3] = (direction.x + (Math.random() * 2 - 1) * sprayShare) * pieceMps;
      burst.velocities[i * 3 + 1] = (Math.abs(direction.y) + Math.random() * sprayShare) * pieceMps; // up a little first
      burst.velocities[i * 3 + 2] = (direction.z + (Math.random() * 2 - 1) * sprayShare) * pieceMps;
      burst.phases[i] = Math.random() * Math.PI * 2;
    }
    position.needsUpdate = true;
    burst.material.opacity = 1;
    burst.ageSec = 0;
    burst.active = true;
    burst.points.visible = true;
  }
}
