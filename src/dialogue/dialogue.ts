import { dialogueConfig } from '../config/dialogue';
import type { EventBus } from '../core/events';
import type { DialogueLine, DialogueTrigger } from '../data/dialogue';
import type { Role } from '../config/roles';
import type { WeaponEvents } from '../weapons/events';

/** An enemy as somebody who shouts: where his feet are, how tall he is, whether he is up and fighting, and what he does. */
export interface Shouter {
  readonly xM: number;
  readonly yM: number;
  readonly zM: number;
  readonly heightM: number;
  readonly role: Role;
  readonly name: string;
  readonly awake: boolean;
  readonly state: string;
  readonly reloading: boolean;
  readonly isSuppressing: boolean;
  readonly holdingPush: boolean;
  readonly knowsFresh: boolean;
  readonly wounded: boolean;
}

/** `text` with the surname of the one it is about. */
export const withName = (text: string, about: { readonly name: string } | null): string => (about ? text.replace('{name}', about.name) : text);

/** How long a line stays up: as long as it takes to read. */
export function readingSec(text: string): number {
  const { readBaseSec, readPerLetterSec, readLeastSec } = dialogueConfig;
  return Math.max(readBaseSec + readPerLetterSec * text.length, readLeastSec);
}

// Who speaks when (dialogue.md): one line at a time. A more important line cuts off the one being said, which does not
// come back; the others wait their turn, and are dropped when they have waited too long. Rules only, on game time, so a
// pause holds them. A line that belongs to somebody in the room stops when he goes down, and one that had to wait is said
// only if it is still true. PP and Rook share one of these; the enemies' shouts and their answers have one each. Each line
// that starts is sent as `dialogue:started`; the subtitle is drawn from `current`.
export class Dialogue<Name extends string> {
  /** The line being said, or null. */
  current: DialogueLine | null = null;
  /** The enemy who shouts it, or null for a voice that is not in the room. */
  by: Shouter | null = null;

  private currentPriority = 0;
  private leftSec = 0;
  /** Triggers that have not been answered yet, oldest first. */
  private waiting: { name: Name; by: Shouter | null; about: Shouter | null; stillTrue: () => boolean; waitedSec: number }[] = [];
  private readonly quietLeftSec = new Map<Name, number>();
  private readonly lastLine = new Map<Name, DialogueLine>();

  constructor(
    private readonly script: Record<Name, DialogueTrigger>,
    private readonly events: EventBus<WeaponEvents>,
    /** Which of the config's values says how long a line may wait. */
    private readonly waitKey: 'waitSec' | 'shoutWaitSec' = 'waitSec',
    private readonly random: () => number = Math.random,
  ) {}

  /**
   * Something happened that somebody has a line for. It is said, or starts to wait, at the next update. `by`: the enemy who
   * shouts it. `stillTrue` is asked before it is said. `about`: the enemy he names.
   */
  trigger(name: Name, by: Shouter | null = null, stillTrue: () => boolean = () => true, about: Shouter | null = null): void {
    if (this.quietLeftSec.has(name) || this.waiting.some((entry) => entry.name === name)) return;
    this.waiting.push({ name, by, about, stillTrue, waitedSec: 0 });
  }

  /** `by` no longer needs to say `name`: he has just said as much another way. */
  forget(name: Name, by: Shouter): void {
    this.waiting = this.waiting.filter((entry) => entry.name !== name || entry.by !== by);
  }

  /** Once per game update. */
  update(dtSec: number): void {
    for (const [name, leftSec] of this.quietLeftSec) {
      if (leftSec > dtSec) this.quietLeftSec.set(name, leftSec - dtSec);
      else this.quietLeftSec.delete(name);
    }
    this.leftSec -= dtSec;
    if (this.leftSec <= 0 || (this.by && !this.by.awake)) this.current = this.by = null;
    this.waiting = this.waiting.filter(({ by, stillTrue }) => (!by || by.awake) && stillTrue());
    if (this.waiting.length === 0) return;

    const next = this.waiting.reduce((best, entry) => (this.script[entry.name].priority < this.script[best.name].priority ? entry : best));
    if (!this.current || this.script[next.name].priority < this.currentPriority) {
      this.waiting.splice(this.waiting.indexOf(next), 1);
      this.say(next);
    }
    for (const entry of this.waiting) entry.waitedSec += dtSec;
    this.waiting = this.waiting.filter((entry) => entry.waitedSec < dialogueConfig[this.waitKey]);
  }

  /** Silence, with nothing waiting and nothing remembered (death and restart). */
  clear(): void {
    this.current = this.by = null;
    this.leftSec = 0;
    this.waiting = [];
    this.quietLeftSec.clear();
    this.lastLine.clear();
  }

  private say({ name, by, about }: { name: Name; by: Shouter | null; about: Shouter | null }): void {
    const { lines, priority, cooldownSec } = this.script[name];
    const last = this.lastLine.get(name);
    const choices = lines.length > 1 ? lines.filter((line) => line !== last) : lines;
    const choice = choices[Math.floor(this.random() * choices.length)];
    this.lastLine.set(name, choice);
    const line = { ...choice, text: withName(choice.text, about) };
    this.quietLeftSec.set(name, cooldownSec);
    this.current = line;
    this.by = by;
    this.currentPriority = priority;
    this.leftSec = readingSec(line.text);
    this.events.emit('dialogue:started', { trigger: name, line, by, about });
  }
}
