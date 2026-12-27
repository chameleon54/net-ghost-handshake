import { knifeClips } from '../config/hands';
import { knifeConfig } from '../config/knife';
import type { EventBus } from '../core/events';
import type { WeaponEvents } from './events';

export interface KnifeInput {
  /** True once per click. */
  triggerPressed: boolean;
  /** False while sprinting, climbing, vaulting or drawing the knife. */
  canFire: boolean;
}

// The knife's rules: a swing, the blade getting there, then a wait. What the swing hits is worked out by KnifeStrike. It never jams and is silent.
export class Knife {
  private cooldownSec = 0;
  /** Until the blade of the last swing gets there, or null. */
  private landsInSec: number | null = null;
  private slash = 0;

  constructor(private readonly events: EventBus<WeaponEvents>) {}

  reset(): void {
    this.cooldownSec = 0;
    this.slash = 0;
    this.interrupt();
  }

  /** Put away before the blade got there: it hits nothing. */
  interrupt(): void {
    this.landsInSec = null;
  }

  update(dtSec: number, input: KnifeInput): void {
    this.cooldownSec = Math.max(this.cooldownSec - dtSec, 0);
    if (this.landsInSec !== null) {
      this.landsInSec -= dtSec;
      if (this.landsInSec <= 0) {
        this.landsInSec = null;
        this.events.emit('weapon:slash-lands', undefined);
      }
    }
    if (!input.triggerPressed || !input.canFire || this.cooldownSec > 0) return;
    this.cooldownSec = knifeConfig.swingCooldownSec;
    this.landsInSec = knifeConfig.hitAfterSec;
    this.events.emit('weapon:swing', { slash: this.slash });
    this.slash = (this.slash + 1) % knifeClips.slashes.length; // they take turns
  }
}
