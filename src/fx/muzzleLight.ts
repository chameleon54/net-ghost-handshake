import * as THREE from 'three';
import { gasConfig } from '../config/gas';
import { lightingConfig } from '../config/lighting';
import { weaponFeel } from '../config/weaponFeel';
import type { EventBus } from '../core/events';
import type { Fire } from '../life/gas';
import type { WeaponEvents } from '../weapons/events';

const config = lightingConfig.muzzle;

// Muzzle flashes light the room for an instant (5.6): one light, moved to whoever fired last, Rook or an enemy. It is
// always in the scene and dark between shots: adding a light mid-game makes three rebuild every material, and each light
// costs on every lit surface (decision 307). For the same reason burning gas borrows it (5.8 part C): between shots it
// flickers over the flame, and it flashes when the gas goes off.

export class MuzzleLight {
  private readonly light = new THREE.PointLight(config.colour, 0, config.rangeM);
  private leftSec = 0;
  private flashCandela: number = config.candela;
  private timeSec = 0;
  /** What burns now, or null; set by the game. */
  fire: () => Fire | null = () => null;
  private readonly ahead = new THREE.Vector3();
  private readonly facing = new THREE.Vector3();

  constructor(scene: THREE.Scene, events: EventBus<WeaponEvents>, camera: THREE.Camera) {
    scene.add(this.light);
    events.on('weapon:fired', ({ weapon }) => {
      if (weapon === 'pistol' && weaponFeel.firing === 'new') return; // its suppressor swallows the flash
      // a little in front of Rook's eyes, where his gun's muzzle is
      this.flash(this.ahead.copy(camera.position).addScaledVector(camera.getWorldDirection(this.facing), config.aheadM));
    });
    events.on('enemy:fired', ({ position }) => this.flash(position));
    events.on('gas:exploded', ({ position }) => this.flash(position, gasConfig.explosionCandela, gasConfig.explosionFlashSec, 2));
  }

  /** Called every screen frame, so a flash lasts its time however fast the screen is. */
  update(frameSec: number): void {
    this.leftSec = Math.max(0, this.leftSec - frameSec);
    this.timeSec += frameSec;
    this.light.intensity = this.leftSec > 0 ? this.flashCandela : 0;
    const fire = this.leftSec > 0 ? null : this.fire();
    if (!fire) return;
    this.light.position.copy(fire.at);
    this.light.distance = config.rangeM;
    const flicker = 0.8 + 0.12 * Math.sin(this.timeSec * 31) + 0.08 * Math.sin(this.timeSec * 47); // shimmers, never flashes
    this.light.intensity = gasConfig.flameCandela * (gasConfig.flameStartShare + (1 - gasConfig.flameStartShare) * fire.share) * flicker;
  }

  private flash(at: THREE.Vector3, candela: number = config.candela, sec: number = config.flashSec, reach = 1): void {
    if (this.leftSec > 0 && candela < this.flashCandela) return; // a shot does not cut an explosion's flash short
    this.light.position.copy(at);
    this.light.distance = config.rangeM * reach;
    this.flashCandela = candela;
    this.leftSec = sec;
  }
}
