import { grenadeConfig } from '../../config/grenade';
import { grenadeThrow, grenadeThrowSec } from '../../config/hands';
import type { EventBus } from '../../core/events';
import type { WeaponEvents } from '../events';

export interface ThrowerInput {
  /** True once per press of G. */
  pressed: boolean;
  /** G is down: with the arm back he goes on holding the grenade, and it cooks. */
  held: boolean;
  /** False while sprinting, climbing, vaulting, drawing, reloading or checking the magazine. */
  canThrow: boolean;
}

// Rook's grenades: how many he carries, and the throw: pull the pin, wind up, let go, follow through. With G still held when the
// arm is back the lever flies off and the grenade cooks: its fuse burns in his hand until he lets go of G, and at its end it goes
// off there (7c.6, decision 325). It only decides what happens and says so through events; the grenade itself is flown by
// GrenadeSystem. While the throw lasts the hands are busy: no firing, reloading, aiming, switching, sprinting or climbing (the
// game checks `busy`). No drawing code here.
export class GrenadeThrower {
  private carried: number;
  /** The throw's own clock, or null when not throwing. It stands still while cooking. */
  private clockSec: number | null = null;
  private released = false;
  /** How long the fuse has burned in his hand, or null with the lever still on. */
  private burnedSec: number | null = null;
  private nextTickSec = 0;

  constructor(
    private readonly events: EventBus<WeaponEvents>,
    startingGrenades: number = grenadeConfig.startingGrenades,
  ) {
    this.carried = Math.min(startingGrenades, grenadeConfig.carryLimit);
  }

  /** Back to the starting grenades, hands free (instant restart). */
  reset(): void {
    this.carried = Math.min(grenadeConfig.startingGrenades, grenadeConfig.carryLimit);
    this.clockSec = null;
    this.released = false;
    this.burnedSec = null;
  }

  get count(): number {
    return this.carried;
  }

  /** True from the pin to the end of the follow-through. */
  get busy(): boolean {
    return this.clockSec !== null;
  }

  /** Where the throw is, in the seconds of its animation, or null when not throwing. */
  get throwSec(): number | null {
    return this.clockSec;
  }

  /** How much of the fuse has burned in his hand, 0 to 1. */
  get cookShare(): number {
    return this.burnedSec === null || this.released ? 0 : Math.min(this.burnedSec / Math.max(grenadeConfig.fuseSec, 0.01), 1);
  }

  /** Picks up grenades (from a body, later), up to the carry limit. Returns how many were taken. */
  give(count: number): number {
    const taken = Math.max(Math.min(count, grenadeConfig.carryLimit - this.carried), 0);
    this.carried += taken;
    return taken;
  }

  update(dtSec: number, input: ThrowerInput): void {
    if (this.clockSec === null) {
      if (!input.pressed || !input.canThrow || this.carried <= 0) return;
      this.carried -= 1; // the pin is out: this grenade is spent whatever happens next
      this.clockSec = 0;
      this.released = false;
      this.burnedSec = null;
      this.events.emit('grenade:pin', undefined);
      return;
    }
    const { windupSec, throwSec } = grenadeThrow;
    const wasSec = this.clockSec;
    this.clockSec += dtSec;
    if (wasSec <= windupSec && this.clockSec >= windupSec && input.held) {
      this.clockSec = windupSec; // the arm stays back
      if (this.burnedSec === null) {
        this.burnedSec = 0;
        this.nextTickSec = grenadeConfig.tickSlowSec;
        this.events.emit('grenade:lever', undefined);
      }
    }
    if (!this.released && this.burnedSec !== null) this.cook(dtSec, this.burnedSec);
    if (!this.released && this.clockSec >= windupSec + throwSec) this.release();
    if (this.clockSec >= grenadeThrowSec) this.clockSec = null;
  }

  private cook(dtSec: number, burnedSec: number): void {
    const { fuseSec, tickSlowSec, tickFastSec } = grenadeConfig;
    this.burnedSec = burnedSec + dtSec;
    if (this.burnedSec >= fuseSec) {
      // Held too long: it goes off in his hand.
      this.clockSec = grenadeThrow.windupSec + grenadeThrow.throwSec;
    } else if (this.burnedSec >= this.nextTickSec) {
      this.events.emit('grenade:tick', undefined);
      this.nextTickSec = this.burnedSec + tickSlowSec + (tickFastSec - tickSlowSec) * this.cookShare;
    }
  }

  private release(): void {
    this.released = true;
    this.events.emit('grenade:release', { fuseLeftSec: Math.max(grenadeConfig.fuseSec - (this.burnedSec ?? 0), 0) });
  }
}
