import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { dialogueConfigDefaults } from '../src/config/dialogue';
import { EventBus } from '../src/core/events';
import { answerLines, contractorLines } from '../src/data/dialogue';
import { Answers } from '../src/dialogue/answers';
import { Dialogue, type Shouter } from '../src/dialogue/dialogue';
import { shoutCallouts } from '../src/dialogue/shouts';
import type { CalloutKind, WeaponEvents } from '../src/weapons/events';
import { shouter } from './shouter';

const stepSec = 1 / 60;
const { answerSoonestSec, answerLatestSec, answerGapSec } = dialogueConfigDefaults;

/** A squad of three: the one who shouts, a mate next to him and one far off. */
function setup() {
  const events = new EventBus<WeaponEvents>();
  const asker = shouter({ xM: 0, zM: 0 });
  const mate = shouter({ xM: 2, zM: 0 });
  const far = shouter({ xM: 12, zM: 0, role: 'heavy' });
  const said: { what: string; by: Shouter | null }[] = [];
  events.on('dialogue:started', ({ trigger, by }) => said.push({ what: trigger, by }));
  const outOfEarshot = new Set<Shouter>();
  const heard = (by: Shouter) => !outOfEarshot.has(by);
  const shouts = new Dialogue(contractorLines, events, 'shoutWaitSec');
  const answers = new Dialogue(answerLines, events, 'shoutWaitSec');
  shoutCallouts(events, shouts, heard, () => ({ magazines: { loadedRounds: 0 }, reloading: true, jammed: true }));
  const answering = new Answers(events, shouts, answers, [asker, mate, far], heard);
  const call = (kind: CalloutKind, speaker: Shouter = asker, about?: Shouter) => events.emit('enemy:callout', { kind, speaker, about });
  const fire = (by: Shouter) => events.emit('enemy:fired', { by, position: new Vector3(), gun: 'rifle' });
  const run = (sec: number, eachStep = () => {}) => {
    for (let i = 0; i < Math.round(sec / stepSec); i++) {
      eachStep();
      for (const part of [shouts, answering, answers]) part.update(stepSec);
    }
  };
  const answered = () => said.filter(({ what }) => what in answerLines);
  return { asker, mate, far, said, shouts, answering, outOfEarshot, call, fire, run, answered };
}

/** The asker walks, the mate has been told to cover him. */
function covered() {
  const s = setup();
  s.asker.state = 'advance';
  s.mate.isSuppressing = true;
  return s;
}

describe('the enemies answer each other (6.2b)', () => {
  it('"Covering fire!" comes with the shots, not with the order', () => {
    const { mate, call, fire, run, answered } = covered();
    call('advance_start');
    run(1.2);
    expect(answered()).toEqual([]); // told to cover, but he has not fired
    fire(mate);
    run(stepSec);
    expect(answered()).toEqual([{ what: 'covering', by: mate }]);
  });

  it('nobody answers when the shots come too late, or from one who covers nobody', () => {
    const late = covered();
    late.call('advance_start');
    late.run(answerLatestSec + 0.1);
    late.fire(late.mate);
    late.run(1);
    expect(late.answered()).toEqual([]);

    const other = covered();
    other.call('advance_start');
    other.run(2.5, () => other.fire(other.far));
    expect(other.answered()).toEqual([]);
  });

  it('an answer never comes at once, and the call is still up when it does', () => {
    const { mate, shouts, call, fire, run, answered } = covered();
    call('flank_left'); // not flanking: never said
    call('advance_start');
    run(answerSoonestSec - 0.05, () => fire(mate));
    expect(answered()).toEqual([]);
    run(0.1, () => fire(mate));
    expect(answered()).toHaveLength(1);
    expect(shouts.current).not.toBeNull();
  });

  it('one whom Rook cannot hear, or who is down, does not answer', () => {
    for (const change of ['far away', 'down'] as const) {
      const { mate, outOfEarshot, call, fire, run, answered } = covered();
      if (change === 'down') mate.awake = false;
      else outOfEarshot.add(mate);
      call('advance_start');
      run(2.5, () => fire(mate));
      expect(answered(), change).toEqual([]);
    }
  });

  it('nobody answers one who went down, or whose call was cut off by another', () => {
    const down = covered();
    down.call('advance_start');
    down.run(0.3);
    down.asker.awake = false;
    down.run(2, () => down.fire(down.mate));
    expect(down.answered()).toEqual([]);

    const cut = covered();
    cut.call('advance_start');
    cut.run(0.3);
    cut.call('grenade_out', cut.far);
    cut.run(2, () => cut.fire(cut.mate));
    expect(cut.answered()).toEqual([]);
  });

  it('the nearest one who is firing covers a reload, and never the one who reloads', () => {
    const { asker, mate, far, call, fire, run, answered } = setup();
    asker.reloading = true;
    call('reloading');
    run(1, () => [asker, far, mate].forEach(fire));
    expect(answered()).toEqual([{ what: 'got_you', by: mate }]);
  });

  it('a push is answered by one who really goes, and he does not say it twice', () => {
    const { mate, said, call, run } = setup();
    mate.state = 'advance';
    call('player_dry');
    call('advance_start', mate);
    run(5);
    expect(said.map(({ what }) => what)).toEqual(['player_dry', 'going']);

    const nobody = setup();
    nobody.call('player_dry');
    nobody.run(5);
    expect(nobody.answered()).toEqual([]);
  });

  it('"Man down!" is answered by the leader; when he is the one who fell, or the one who calls, by nobody', () => {
    const { far, call, run, answered } = setup();
    far.role = 'leader';
    call('squadmate_down');
    run(1);
    expect(answered()).toEqual([{ what: 'keep_on', by: far }]);

    const fell = setup();
    fell.call('leader_down');
    fell.run(3);
    expect(fell.said.map(({ what }) => what)).toEqual(['leader_down']);

    const himself = setup();
    himself.asker.role = 'leader';
    himself.call('squadmate_down');
    himself.run(3);
    expect(himself.answered()).toEqual([]);
  });

  it('"Need cover!" gets the reason why not, only from one who has it, and only while nobody covers', () => {
    const pinned = setup();
    pinned.asker.holdingPush = true;
    pinned.call('need_cover');
    pinned.run(0.3);
    pinned.call('suppressed', pinned.mate);
    pinned.run(0.5);
    expect(pinned.answered()).toEqual([{ what: 'cant_pinned', by: pinned.mate }]);

    const reloading = setup();
    reloading.asker.holdingPush = true;
    reloading.far.reloading = true;
    reloading.call('need_cover');
    reloading.run(1);
    expect(reloading.answered()).toEqual([{ what: 'cant_reloading', by: reloading.far }]);

    const helped = setup(); // one reloads, but another has been told to cover him
    helped.asker.holdingPush = helped.far.reloading = helped.mate.isSuppressing = true;
    helped.call('need_cover');
    helped.run(1);
    expect(helped.answered()).toEqual([]);
    helped.fire(helped.mate);
    helped.run(stepSec);
    expect(helped.answered()).toEqual([{ what: 'covering', by: helped.mate }]);
  });

  it('no shout is answered in the pause after an answer, and an answer is never answered', () => {
    const { asker, mate, call, fire, run, answered } = setup();
    asker.reloading = true;
    const ask = () => {
      call('reloading');
      run(1, () => fire(mate));
    };
    ask();
    expect(answered()).toHaveLength(1);
    run(contractorLines.reloading.cooldownSec);
    expect(contractorLines.reloading.cooldownSec).toBeGreaterThan(answerGapSec);
    ask();
    expect(answered()).toHaveLength(2);
    asker.state = 'advance';
    mate.isSuppressing = true;
    call('advance_start'); // at once: still in the pause
    run(3, () => fire(mate));
    expect(answered()).toHaveLength(2);
  });

  it('the one the leader sends answers him, also in the pause, and nobody else does', () => {
    const { asker, mate, far, call, fire, run, answered } = setup();
    asker.reloading = true;
    call('reloading');
    run(1, () => fire(mate));
    expect(answered()).toHaveLength(1);
    far.state = mate.state = 'flank';
    call('order_right', asker, far);
    run(answerSoonestSec + 1.5);
    expect(answered().slice(1)).toEqual([{ what: 'on_it', by: far }]);

    const calledOff = setup();
    calledOff.far.state = calledOff.mate.state = 'flank';
    calledOff.call('order_right', calledOff.asker, calledOff.far);
    calledOff.run(0.3);
    calledOff.far.state = 'cover';
    calledOff.run(3);
    expect(calledOff.answered()).toEqual([]);
  });

  it('death clears what was asked', () => {
    const { mate, shouts, answering, call, fire, run, answered } = covered();
    call('advance_start');
    run(0.3);
    shouts.clear();
    answering.clear();
    run(2, () => fire(mate));
    expect(answered()).toEqual([]);
  });
});
