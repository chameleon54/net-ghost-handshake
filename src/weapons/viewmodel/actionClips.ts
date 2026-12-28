import { breakOffSec } from '../../config/hands';
import { pistolOwnCheck } from '../../config/pistolClips';
import { segment, smooth } from './timeline';

// The P9's own clips (decision 348): which one shows, where it is, and how it takes over from whatever showed before. The rules
// say where an action is until the hands are back on the gun; from there the clip plays to its end by itself, unless Rook does
// something else, and then it gives way without a jump. No drawing code.

/** A clip that shows, `share` strong (0 to 1), over the ones before it in the list. */
export interface ClipLayer {
  clip: string;
  sec: number;
  share: number;
}

/** What the game wants to see now. */
export interface Action {
  /** Tells one action, or one part of it, from the next. */
  key: string;
  clip: string;
  sec: number;
  lengthSec: number;
}

const mostLayers = 4;
const easeSec = 0.12; // from the aimed or crouched pose into a clip, which starts and ends at the standing hold
const restartSec = 0.05; // the same action this much earlier is a new one

export class ActionClips {
  /** What shows, bottom first. Reused: only the first `count` count. */
  readonly layers: ClipLayer[] = Array.from({ length: mostLayers }, () => ({ clip: '', sec: 0, share: 0 }));
  count = 0;
  private key = '';
  private lengthSec = 0;
  private startedSec = 0;
  private overOther = false;
  private leaving = false;

  /** The action that shows on top, or '' when nothing does. */
  get playing(): string {
    return this.count > 0 ? this.key : '';
  }

  get top(): Readonly<ClipLayer> | null {
    return this.count > 0 ? this.layers[this.count - 1] : null;
  }

  /** It gives way now, wherever it is. */
  stop(): void {
    this.leaving = true;
  }

  reset(): void {
    this.count = 0;
    this.key = '';
  }

  /** `away`: how far the hands' usual pose is from the standing hold (crouched or aimed), 0 to 1. */
  update(dtSec: number, action: Action | null, away: number): void {
    for (let i = 0; i < this.count; i++) this.layers[i].sec += dtSec;
    if (action) {
      if (this.count === 0 || this.leaving || action.key !== this.key || action.sec < this.top!.sec - dtSec - restartSec) this.start(action);
      const now = this.layers[this.count - 1];
      now.sec = action.sec;
      this.startedSec += dtSec;
      // The check's parts start in the middle of the inspect, with the gun up already: it is brought there. Every other clip starts at the hold.
      if (this.key === 'check out' || this.key === 'check in') now.share = smooth(segment(this.startedSec, 0, pistolOwnCheck.raiseSec));
      else now.share = this.overOther ? smooth(segment(this.startedSec, 0, breakOffSec)) : this.key === 'draw' ? 1 : Math.max(smooth(segment(this.startedSec, 0, easeSec)), 1 - away);
      if (now.share >= 1 && this.count > 1) this.keepOnlyTop();
      if (now.share >= 1) this.overOther = false;
      return;
    }
    if (this.count === 0) return;
    const now = this.layers[this.count - 1];
    if (this.leaving) {
      let shows = false;
      for (let i = 0; i < this.count; i++) {
        this.layers[i].share = Math.max(this.layers[i].share - dtSec / breakOffSec, 0);
        if (this.layers[i].share > 0) shows = true;
      }
      if (!shows) this.reset();
    } else if (now.sec >= this.lengthSec) this.reset();
    else now.share = Math.min(now.share, Math.max(1 - smooth(segment(now.sec, this.lengthSec - easeSec, this.lengthSec)), 1 - away));
  }

  private start({ key, clip, lengthSec }: Action): void {
    this.overOther = this.count > 0;
    if (this.count === mostLayers) this.layers.push(this.layers.shift()!);
    else this.count += 1;
    const now = this.layers[this.count - 1];
    now.clip = clip;
    now.share = 0;
    this.key = key;
    this.lengthSec = lengthSec;
    this.startedSec = 0;
    this.leaving = false;
  }

  private keepOnlyTop(): void {
    const top = this.count - 1;
    [this.layers[0], this.layers[top]] = [this.layers[top], this.layers[0]];
    this.count = 1;
  }
}
