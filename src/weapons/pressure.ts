import { pressureLastsSec } from '../config/pistolClips';
import type { EventBus } from '../core/events';
import type { WeaponEvents } from './events';

// Whether Rook is under pressure (decision 348): he just fired, was shot at or was hit, or an enemy knows where he is. Only then
// can a reload go wrong.
export class Pressure {
  private leftSec = 0;

  constructor(events: EventBus<WeaponEvents>) {
    const renew = (): void => void (this.leftSec = pressureLastsSec);
    events.on('weapon:fired', renew);
    events.on('shot:near-miss', renew);
    events.on('player:damaged', renew);
  }

  get on(): boolean {
    return this.leftSec > 0;
  }

  update(dtSec: number, enemyKnowsWhere: boolean): void {
    this.leftSec = enemyKnowsWhere ? pressureLastsSec : Math.max(this.leftSec - dtSec, 0);
  }

  /** Instant restart. */
  reset(): void {
    this.leftSec = 0;
  }
}
