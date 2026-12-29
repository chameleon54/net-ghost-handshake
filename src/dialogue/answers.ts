import { dialogueConfig } from '../config/dialogue';
import type { EventBus } from '../core/events';
import type { AnswerName } from '../data/dialogue';
import type { CalloutKind, WeaponEvents } from '../weapons/events';
import type { Dialogue, Shouter } from './dialogue';

const toMove: readonly AnswerName[] = ['covering'];
const toPush: readonly AnswerName[] = ['going'];
const toOrder: readonly AnswerName[] = ['on_it'];

/** Which answers a shout can get, the best first. The shouts left out get none. */
const answersTo: Partial<Record<string, readonly AnswerName[]>> = {
  advance_start: toMove,
  flank_left: toMove,
  flank_right: toMove,
  order_left: toOrder,
  order_right: toOrder,
  need_cover: ['covering', 'cant_pinned', 'cant_reloading'],
  reloading: ['got_you'],
  player_dry: toPush,
  player_reloading: toPush,
  player_jammed: toPush,
  squadmate_down: ['keep_on'],
} satisfies Partial<Record<CalloutKind, readonly AnswerName[]>>;

// Enemies answer each other (6.2b, decision 352). When a shout starts, this looks for a squadmate who really does the thing
// that answers it, for a moment: the one told to cover answers with his first shot, not with the order. Nobody fits, or
// another shout starts first: no answer. An answer is never answered. Whom the leader sends by name (6.2d) always answers, also in
// the pause: his arrow shows where he comes from. Rules only, on game time.
export class Answers {
  private asked: { by: Shouter; about: Shouter | null; answers: readonly AnswerName[]; sec: number } | null = null;
  private nowSec = 0;
  private quietUntilSec = 0;
  private readonly firedAtSec = new Map<Shouter, number>();
  private readonly pinnedAtSec = new Map<Shouter, number>();

  constructor(
    events: EventBus<WeaponEvents>,
    private readonly shouts: Dialogue<CalloutKind>,
    private readonly answers: Dialogue<AnswerName>,
    private readonly squad: readonly Shouter[],
    private readonly heard: (by: Shouter) => boolean,
  ) {
    events.on('enemy:fired', ({ by }) => this.firedAtSec.set(by, this.nowSec));
    events.on('enemy:callout', ({ kind, speaker }) => {
      if (kind === 'suppressed') this.pinnedAtSec.set(speaker, this.nowSec);
    });
    events.on('dialogue:started', ({ trigger, by, about }) => {
      if (!by || shouts.by !== by) return; // PP, Rook, or an answer
      const answers = answersTo[trigger];
      this.asked = answers && (answers === toOrder || this.nowSec >= this.quietUntilSec) ? { by, about, answers, sec: 0 } : null;
    });
  }

  /** Once per game update, after the shouts and before the answers. */
  update(dtSec: number): void {
    this.nowSec += dtSec;
    const { asked } = this;
    if (!asked) return;
    asked.sec += dtSec;
    if (asked.sec < dialogueConfig.answerSoonestSec) return;
    if (asked.sec > dialogueConfig.answerLatestSec || !asked.by.awake) {
      this.asked = null;
      return;
    }
    for (const name of asked.answers) {
      const by = this.nearest(asked.by, (who) => this.fits(name, who, asked));
      if (!by) continue;
      this.answers.trigger(name, by, name === 'on_it' ? () => by.state === 'flank' : undefined);
      if (name === 'going') this.shouts.forget('advance_start', by);
      this.quietUntilSec = this.nowSec + dialogueConfig.answerGapSec;
      this.asked = null;
      return;
    }
  }

  /** Nothing asked and nothing remembered (death and restart). */
  clear(): void {
    this.asked = null;
    this.quietUntilSec = this.nowSec;
    this.firedAtSec.clear();
    this.pinnedAtSec.clear();
  }

  /** Is `who` really doing what the answer says? */
  private fits(name: AnswerName, who: Shouter, { by: asker, about }: { by: Shouter; about: Shouter | null }): boolean {
    const firing = this.nowSec - (this.firedAtSec.get(who) ?? -Infinity) <= dialogueConfig.firingWithinSec;
    // Somebody was told to cover him: then his shots are the answer.
    const nobodyCovers = () => asker.holdingPush && !this.squad.some((other) => other.awake && other.isSuppressing);
    switch (name) {
      case 'covering':
        return who.isSuppressing && firing;
      case 'got_you':
        return firing && !who.reloading;
      case 'going':
        return who.state === 'advance' || who.state === 'flank';
      case 'on_it':
        return who === about && who.state === 'flank';
      case 'keep_on':
        return who.role === 'leader';
      case 'cant_pinned':
        return who.state === 'cover' && this.nowSec - (this.pinnedAtSec.get(who) ?? -Infinity) <= dialogueConfig.pinnedWithinSec && nobodyCovers();
      case 'cant_reloading':
        return who.reloading && nobodyCovers();
    }
  }

  /** The squadmate nearest `asker` who fits, is up, and whom Rook can hear. */
  private nearest(asker: Shouter, fits: (who: Shouter) => boolean): Shouter | null {
    const fromAskerM = (who: Shouter) => Math.hypot(who.xM - asker.xM, who.yM - asker.yM, who.zM - asker.zM);
    return this.squad
      .filter((who) => who !== asker && who.awake && fits(who) && this.heard(who))
      .reduce<Shouter | null>((best, who) => (best && fromAskerM(best) <= fromAskerM(who) ? best : who), null);
  }
}
