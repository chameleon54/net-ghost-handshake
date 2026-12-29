import { describe, expect, it } from 'vitest';
import type { PlayOptions } from '../src/audio/soundPlayer';
import { VoiceSounds } from '../src/audio/voiceSounds';
import { dialogueConfigDefaults } from '../src/config/dialogue';
import { EventBus } from '../src/core/events';
import { contractorLines } from '../src/data/dialogue';
import { Dialogue } from '../src/dialogue/dialogue';
import { shoutCallouts } from '../src/dialogue/shouts';
import { Reactions } from '../src/squad/reactions';
import type { WeaponEvents } from '../src/weapons/events';
import { shouter } from './shouter';

const stepSec = 1 / 60;

function setup() {
  const member = () => ({ awake: true, seesPlayer: false, knowsFresh: true, wounded: false, state: 'cover', peekOut: 0 });
  const squad = [member(), member()];
  const calls: string[] = [];
  const reactions = new Reactions<(typeof squad)[number]>((kind, by) => calls.push(`${squad.indexOf(by)} ${kind}`));
  return { squad, calls, reactions, update: () => reactions.update(squad) };
}

describe('contact (6.2c)', () => {
  it('is called once, by the one who sees Rook, however often they lose sight of him for a moment', () => {
    const { squad, calls, update } = setup();
    update();
    expect(calls).toEqual([]); // they know of him, but nobody has seen him
    for (const sees of [true, false, true, false]) {
      squad[1].seesPlayer = sees;
      update();
    }
    squad[0].seesPlayer = true;
    update();
    expect(calls).toEqual(['1 contact']);
  });

  it('is called again once they had lost him, by sight only, and by a new squad from the start', () => {
    const { squad, calls, reactions, update } = setup();
    squad[0].seesPlayer = true;
    update();
    squad[0].seesPlayer = false;
    for (const each of squad) each.knowsFresh = false;
    update(); // lost
    squad[1].knowsFresh = true; // heard
    update();
    expect(calls).toEqual(['0 contact']);
    squad[1].seesPlayer = true;
    update();
    update();
    expect(calls).toEqual(['0 contact', '1 contact_again']);
    reactions.reset();
    update();
    expect(calls).toEqual(['0 contact', '1 contact_again', '1 contact']);
  });
});

describe('badly hurt (6.2c)', () => {
  it('is called once, when he really goes back, not while he still comes on', () => {
    const { squad, calls, update } = setup();
    squad[0].wounded = true;
    squad[0].state = 'flank';
    update();
    expect(calls).toEqual([]);
    squad[0].state = 'retreat';
    update();
    squad[0].state = 'cover';
    update();
    expect(calls).toEqual(['0 badly_hurt']);
  });

  it('behind cover he calls it once he is back in, and the dead call nothing', () => {
    const { squad, calls, update } = setup();
    Object.assign(squad[0], { wounded: true, peekOut: 0.5 });
    Object.assign(squad[1], { wounded: true, awake: false });
    update();
    expect(calls).toEqual([]);
    squad[0].peekOut = 0;
    update();
    expect(calls).toEqual(['0 badly_hurt']);
  });

  it('takes the place of his waiting "I\'m hit!"', () => {
    const events = new EventBus<WeaponEvents>();
    const said: string[] = [];
    events.on('dialogue:started', ({ trigger }) => said.push(trigger));
    const shouts = new Dialogue(contractorLines, events, 'shoutWaitSec');
    shoutCallouts(events, shouts, () => true, () => null);
    const speaker = shouter({ wounded: true, state: 'retreat' });
    events.emit('enemy:callout', { kind: 'hit', speaker });
    events.emit('enemy:callout', { kind: 'badly_hurt', speaker });
    for (let i = 0; i < 6 / stepSec; i++) shouts.update(stepSec);
    expect(said).toEqual(['badly_hurt']);
  });
});

describe('the sounds of pain (6.2c)', () => {
  function listen() {
    const events = new EventBus<WeaponEvents>();
    const heard: { name: string; options?: PlayOptions }[] = [];
    const voices = new VoiceSounds(events, { play: (name, options) => void heard.push({ name, options }) }, [], null, () => 0.5);
    return { events, voices, heard, names: () => heard.map(({ name }) => name) };
  }

  it('come from his head; a spray gives a grunt now and then, not one per hit', () => {
    const { events, voices, heard, names } = listen();
    const by = shouter();
    for (let hit = 0; hit < 4; hit++) events.emit('enemy:pain', { by, kind: 'hurt' });
    expect(names()).toEqual(['enemy-grunt']);
    expect(heard[0].options?.position?.toArray()).toEqual([3, 2.8, 4]);
    voices.update(dialogueConfigDefaults.painGapSec + 0.01);
    events.emit('enemy:pain', { by, kind: 'hurt' });
    events.emit('enemy:pain', { by: shouter(), kind: 'hurt' }); // another man's mouth
    expect(names()).toEqual(['enemy-grunt', 'enemy-grunt', 'enemy-grunt']);
  });

  it('a cry or a groan is always heard, and the line that comes with a cry has no second voice', () => {
    const { events, names } = listen();
    const by = shouter();
    events.emit('enemy:pain', { by, kind: 'hurt' });
    events.emit('enemy:pain', { by, kind: 'flinch' });
    events.emit('dialogue:started', { trigger: 'hit', line: contractorLines.hit.lines[0], by, about: null });
    events.emit('enemy:pain', { by, kind: 'death' });
    expect(names()).toEqual(['enemy-grunt', 'enemy-cry', 'enemy-death']);
  });
});
