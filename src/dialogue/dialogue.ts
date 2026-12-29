import { dialogueConfig } from '../config/dialogue';
import type { EventBus } from '../core/events';
import type { DialogueLine, DialogueTrigger } from '../data/dialogue';
import type { WeaponEvents } from '../weapons/events';

/** How long a line stays up: as long as it takes to read. */
export function readingSec(text: string): number {
  const { readBaseSec, readPerLetterSec, readLeastSec } = dialogueConfig;
  return Math.max(readBaseSec + readPerLetterSec * text.length, readLeastSec);
}

// Who speaks when (dialogue.md): one line at a time. A more important line cuts off the one being said, which does not
// come back; the others wait their turn, and are dropped when they have waited too long. Rules only, on game time, so a
// pause holds them. Each line that starts is sent as `dialogue:started`; the subtitle is drawn from `current`.
export class Dialogue<Name extends string> {
  /** The line being said, or null. */
  current: DialogueLine | null = null;

  private currentPriority = 0;
  private leftSec = 0;
  /** Triggers that have not been answered yet, oldest first. */
  private waiting: { name: Name; waitedSec: number }[] = [];
  private readonly quietLeftSec = new Map<Name, number>();
  private readonly lastLine = new Map<Name, DialogueLine>();

  constructor(
    private readonly script: Record<Name, DialogueTrigger>,
    private readonly events: EventBus<WeaponEvents>,
    private readonly random: () => number = Math.random,
  ) {}

  /** Something happened that somebody has a line for. It is said, or starts to wait, at the next update. */
  trigger(name: Name): void {
    if (this.quietLeftSec.has(name) || this.waiting.some((entry) => entry.name === name)) return;
    this.waiting.push({ name, waitedSec: 0 });
  }

  /** Once per game update. */
  update(dtSec: number): void {
    for (const [name, leftSec] of this.quietLeftSec) {
      if (leftSec > dtSec) this.quietLeftSec.set(name, leftSec - dtSec);
      else this.quietLeftSec.delete(name);
    }
    this.leftSec -= dtSec;
    if (this.leftSec <= 0) this.current = null;
    if (this.waiting.length === 0) return;

    const next = this.waiting.reduce((best, entry) => (this.script[entry.name].priority < this.script[best.name].priority ? entry : best));
    if (!this.current || this.script[next.name].priority < this.currentPriority) {
      this.waiting.splice(this.waiting.indexOf(next), 1);
      this.say(next.name);
    }
    for (const entry of this.waiting) entry.waitedSec += dtSec;
    this.waiting = this.waiting.filter((entry) => entry.waitedSec < dialogueConfig.waitSec);
  }

  /** Silence, with nothing waiting and nothing remembered (death and restart). */
  clear(): void {
    this.current = null;
    this.leftSec = 0;
    this.waiting = [];
    this.quietLeftSec.clear();
    this.lastLine.clear();
  }

  private say(name: Name): void {
    const { lines, priority, cooldownSec } = this.script[name];
    const last = this.lastLine.get(name);
    const choices = lines.length > 1 ? lines.filter((line) => line !== last) : lines;
    const line = choices[Math.floor(this.random() * choices.length)];
    this.lastLine.set(name, line);
    this.quietLeftSec.set(name, cooldownSec);
    this.current = line;
    this.currentPriority = priority;
    this.leftSec = readingSec(line.text);
    this.events.emit('dialogue:started', line);
  }
}
