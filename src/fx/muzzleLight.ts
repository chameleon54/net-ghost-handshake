import * as THREE from 'three';
import { lightingConfig } from '../config/lighting';
import type { EventBus } from '../core/events';
import type { WeaponEvents } from '../weapons/events';

const config = lightingConfig.muzzle;

// Muzzle flashes light the room for an instant (5.6): one light, moved to whoever fired last, Rook or an enemy. It is
// always in the scene and dark between shots: adding a light mid-game makes three rebuild every material, and each light
// costs on every lit surface (decision 307).

export class MuzzleLight {
  private readonly light = new THREE.PointLight(config.colour, 0, config.rangeM);
  private leftSec = 0;
  private readonly ahead = new THREE.Vector3();
  private readonly facing = new THREE.Vector3();

  constructor(scene: THREE.Scene, events: EventBus<WeaponEvents>, camera: THREE.Camera) {
    scene.add(this.light);
    events.on('weapon:fired', () => {
      // a little in front of Rook's eyes, where his gun's muzzle is
      this.flash(this.ahead.copy(camera.position).addScaledVector(camera.getWorldDirection(this.facing), config.aheadM));
    });
    events.on('enemy:fired', ({ position }) => this.flash(position));
  }

  /** Called every screen frame, so a flash lasts its time however fast the screen is. */
  update(frameSec: number): void {
    this.leftSec = Math.max(0, this.leftSec - frameSec);
    this.light.intensity = this.leftSec > 0 ? config.candela : 0;
  }

  private flash(at: THREE.Vector3): void {
    this.light.position.copy(at);
    this.leftSec = config.flashSec;
  }
}
