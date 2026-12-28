import { knifeConfig } from '../config/knife';
import { pistolConfig } from '../config/pistol';
import { ownPistolClips } from '../config/pistolClips';
import { rifleConfig } from '../config/rifle';
import type { EventBus } from '../core/events';
import type { WeaponEvents, WeaponId } from './events';
import type { Gun } from './gun';
import type { Knife } from './knife';

/** The order the mouse wheel cycles through, and the order of keys 1, 2, 3. */
export const weaponOrder: readonly WeaponId[] = ['rifle', 'pistol', 'knife'];

const drawTimeSec = (weapon: WeaponId): number =>
  weapon === 'rifle' ? rifleConfig.drawTimeSec : weapon === 'pistol' ? pistolConfig.drawTimeSec : knifeConfig.drawTimeSec;

const hideTimeSec = (weapon: WeaponId): number =>
  weapon === 'rifle' ? rifleConfig.hideTimeSec : weapon === 'pistol' ? pistolConfig.hideTimeSec : knifeConfig.hideTimeSec;

export interface WeaponSetInput {
  /** A weapon asked for by key, or null. */
  select: WeaponId | null;
  /** Mouse wheel steps this update: negative is up the list (knife to pistol to rifle), positive is down. */
  wheelSteps: number;
  triggerHeld: boolean;
  triggerPressed: boolean;
  reloadPressed: boolean;
  /** True once when R has been held long enough to check the magazine. */
  checkRequested: boolean;
  /** False while sprinting, climbing or vaulting. */
  canFire: boolean;
  /** R is down (a check stays on the lifted magazine while it is). */
  reloadHeld?: boolean;
  /** Rook is in a fight: a reload may go wrong. */
  underPressure?: boolean;
}

// Which weapon is out, the time to put it away, and the draw time after taking one out. The other weapons keep their own state while away.
export class WeaponSet {
  current: WeaponId = 'rifle';
  private drawLeftSec = 0;
  private drawTotalSec = 1;
  /** What comes out once the weapon in hand is away; null when nothing is being put away. */
  private next: WeaponId | null = null;
  private hideLeftSec = 0;
  private hideTotalSec = 1;

  constructor(
    private readonly events: EventBus<WeaponEvents>,
    private readonly rifle: Gun,
    private readonly pistol: Gun,
    private readonly knife: Knife,
  ) {}

  /** The gun in hand, or null when the knife is out. */
  get gun(): Gun | null {
    return this.current === 'rifle' ? this.rifle : this.current === 'pistol' ? this.pistol : null;
  }

  /** Dev panel testing aid: no gun uses ammo while on. */
  setInfiniteAmmo(on: boolean): void {
    this.rifle.infiniteAmmo = on;
    this.pistol.infiniteAmmo = on;
  }

  /** The rifle's heat, 0 to 100, even while it is not in hand (its smoke follows it). */
  get rifleHeat(): number {
    return this.rifle.heat;
  }

  /** How far through the draw we are, 0 to 1 (1 when done). The draw animation follows this. */
  get drawProgress(): number {
    return 1 - this.drawLeftSec / this.drawTotalSec;
  }

  /** How far the weapon in hand is put away, 0 to 1, or null when it is not. The hide animation follows this. */
  get hideProgress(): number | null {
    return this.next === null ? null : 1 - this.hideLeftSec / this.hideTotalSec;
  }

  /** The hands are busy changing weapons: putting one away or taking one out. */
  get drawing(): boolean {
    return this.drawLeftSec > 0 || this.next !== null;
  }

  select(weapon: WeaponId): void {
    if (weapon === (this.next ?? this.current)) return;
    if (weapon === this.current) {
      // He changes his mind: it comes back up from as far down as it is.
      const downShare = this.hideProgress ?? 0;
      this.next = null;
      this.redraw();
      this.drawLeftSec *= downShare;
      return;
    }
    const hiding = this.next !== null;
    this.next = weapon;
    if (hiding) return; // still putting the same one away, for another weapon
    (this.gun ?? this.knife).interrupt(); // weapons.md: reloads can be cancelled by switching, and so can a magazine check
    this.hideTotalSec = Math.max(hideTimeSec(this.current), 0.01);
    this.hideLeftSec = hideTimeSec(this.current) * this.drawProgress; // one that is only half out is away sooner
    if (this.hideLeftSec > 0) this.events.emit('weapon:hiding', { weapon: this.current });
    else this.takeOut(weapon);
  }

  private takeOut(weapon: WeaponId): void {
    this.current = weapon;
    this.next = null;
    this.redraw();
    const { jammed, magazines } = this.pistol;
    this.events.emit('weapon:switched', { weapon, slideMoves: weapon === 'pistol' && ownPistolClips && magazines.chambered && !jammed });
  }

  /** Every weapon back to its starting state, with the rifle drawn (instant restart). */
  reset(): void {
    this.rifle.reset();
    this.pistol.reset();
    this.knife.reset();
    this.current = 'rifle';
    this.next = null;
    this.redraw();
    this.events.emit('weapon:switched', { weapon: 'rifle' }); // so the weapon in view is drawn again
  }

  /** Draws the weapon in hand again, as after a grenade throw. No switch happens, so no switch sound. */
  redraw(): void {
    this.drawTotalSec = Math.max(drawTimeSec(this.current), 0.01);
    this.drawLeftSec = this.drawTotalSec;
  }

  /** Moves along the wheel order, wrapping around. */
  cycle(steps: number): void {
    const count = weaponOrder.length;
    const next = (((weaponOrder.indexOf(this.next ?? this.current) + steps) % count) + count) % count;
    this.select(weaponOrder[next]);
  }

  update(dtSec: number, input: WeaponSetInput): void {
    if (input.select) this.select(input.select);
    else if (input.wheelSteps !== 0) this.cycle(input.wheelSteps);

    if (this.next !== null) {
      this.hideLeftSec -= dtSec;
      if (this.hideLeftSec <= 0) this.takeOut(this.next);
    } else {
      this.drawLeftSec = Math.max(this.drawLeftSec - dtSec, 0);
    }
    const ready = !this.drawing;
    const canFire = input.canFire && ready;

    // A gun that is not in hand still cools down.
    for (const holstered of [this.rifle, this.pistol]) if (holstered !== this.gun) holstered.tickHeat(dtSec);

    const gun = this.gun;
    if (gun) {
      gun.update(dtSec, {
        triggerHeld: input.triggerHeld,
        triggerPressed: input.triggerPressed,
        reloadPressed: input.reloadPressed && ready,
        checkRequested: input.checkRequested && ready,
        reloadHeld: input.reloadHeld,
        underPressure: input.underPressure,
        canFire,
      });
    } else {
      this.knife.update(dtSec, { triggerPressed: input.triggerPressed, canFire });
    }
  }
}
