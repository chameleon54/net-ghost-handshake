import { dialogueConfig } from '../config/dialogue';
import { healthConfig } from '../config/health';
import type { TriggerName } from '../data/dialogue';

export type VitalsLine = Extract<TriggerName, 'health_hit' | 'health_below_half' | 'health_low' | 'health_capped' | 'health_capped_no_heals' | 'health_good' | 'health_better'>;

/** What PP reads off Rook's tracker. */
export interface Tracker {
  readonly health: { readonly current: number };
  readonly heals: { readonly count: number };
}

// Which of Rook's states PP has to tell (6.3): there is no health bar, so his lines are it. Each state is told once and
// again only after Rook had clearly left it, because regeneration stops exactly where "below half" begins. A line that had to
// wait is said only while its state still holds, so an old one never comes late.
export class Vitals {
  private toldHalf = false;
  private toldLow = false;
  private sinceHitSec = Infinity;
  private before = Infinity;

  constructor(
    private readonly tracker: Tracker,
    private readonly say: (line: VitalsLine, stillTrue: () => boolean) => void,
  ) {}

  private get now(): number {
    return this.tracker.health.current;
  }

  /** Rook was hurt; his health is what is left. */
  hurt(): void {
    const quietSec = this.sinceHitSec;
    this.sinceHitSec = 0;
    if (this.now <= 0) return;
    const { lowHealth, halfHealth, hitQuietSec } = dialogueConfig;
    if (this.now < lowHealth && !this.toldLow) {
      this.toldLow = this.toldHalf = true;
      this.say('health_low', () => this.now < lowHealth);
    } else if (this.now < halfHealth && !this.toldHalf) {
      this.toldHalf = true;
      this.say('health_below_half', () => this.now < halfHealth && this.now >= lowHealth);
    } else if (quietSec >= hitQuietSec) {
      this.say('health_hit', () => this.now >= lowHealth);
    }
  }

  /** A heal item did its work. */
  healed(): void {
    const { goodHealth, halfHealth } = dialogueConfig;
    if (this.now >= goodHealth) this.say('health_good', () => this.now >= goodHealth);
    else this.say('health_better', () => this.now > halfHealth && this.now < goodHealth);
  }

  /** Once per game update, after health has climbed. */
  update(dtSec: number): void {
    this.sinceHitSec += dtSec;
    const { now, before } = this;
    this.before = now;
    if (now > dialogueConfig.halfHealth) this.toldHalf = false;
    if (now >= dialogueConfig.lowOverHealth) this.toldLow = false;
    const cap = healthConfig.regenCeiling;
    if (before >= cap || now !== cap) return; // only regeneration ends exactly there
    const { heals } = this.tracker;
    if (heals.count > 0) this.say('health_capped', () => this.now === cap && heals.count > 0);
    else this.say('health_capped_no_heals', () => this.now === cap && heals.count === 0);
  }

  /** A fresh Rook (restart). */
  clear(): void {
    this.toldHalf = this.toldLow = false;
    this.sinceHitSec = this.before = Infinity;
  }
}
