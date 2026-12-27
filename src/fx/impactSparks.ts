import type { Scene } from 'three';
import { rifleConfig } from '../config/rifle';
import type { EventBus } from '../core/events';
import type { WeaponEvents } from '../weapons/events';
import { SparkPool } from './sparkPool';

const burstCount = 16; // the oldest burst is reused; a spray needs a handful at once
const sparksPerBurst = 8;
const sparkColour = 0xffd9a0;

// A few bright sparks that fly off a surface where any bullet hits it (Rook's or an enemy's). Part of the near-miss
// feedback (enemies.md, 4.5).
export class ImpactSparks extends SparkPool {
  constructor(scene: Scene, events: EventBus<WeaponEvents>) {
    super(scene, burstCount, sparksPerBurst, sparkColour, () => ({ speedMps: rifleConfig.sparkSpeedMps, lifeSec: rifleConfig.sparkLifeSec, sizeM: rifleConfig.sparkSizeM }));
    events.on('shot:landed', ({ hit, end, normal }) => {
      if (hit) this.spawn(end, normal);
    });
  }
}
