import { describe, expect, it } from 'vitest';
import type { PlayOptions } from '../src/audio/soundPlayer';
import { VoiceSounds } from '../src/audio/voiceSounds';
import { dialogueConfig, dialogueConfigDefaults } from '../src/config/dialogue';
import type { Role } from '../src/config/roles';
import { EventBus } from '../src/core/events';
import { contractorLines, dialogueLines } from '../src/data/dialogue';
import { Dialogue, type Shouter } from '../src/dialogue/dialogue';
import { shoutCallouts } from '../src/dialogue/shouts';
import type { CalloutKind, WeaponEvents } from '../src/weapons/events';
import { shouter } from './shouter';

const stepSec = 1 / 60;

function setup() {
  const events = new EventBus<WeaponEvents>();
  const said: { kind: string; by: Shouter | null }[] = [];
  events.on('dialogue:started', ({ line, by }) => said.push({ kind: line.id.replace(/^[a-z]+_|_\d+$/g, ''), by }));
  const heard: { name: string; options?: PlayOptions }[] = [];
  new VoiceSounds(events, { play: (name, options) => void heard.push({ name, options }) }, [], null, () => 0.5);
  const shouts = new Dialogue(contractorLines, events, 'shoutWaitSec');
  const outOfEarshot = new Set<Shouter>();
  const gun = { magazines: { loadedRounds: 0 }, reloading: false, jammed: false };
  shoutCallouts(events, shouts, (by) => !outOfEarshot.has(by), () => gun);
  // Reloading in cover: every shout below is true until a test says otherwise.
  const enemy = (role: Role = 'trooper') => shouter({ role, reloading: true });
  const call = (kind: CalloutKind, speaker: Shouter, about?: Shouter) => events.emit('enemy:callout', { kind, speaker, about });
  const run = (sec: number) => {
    for (let i = 0; i < Math.round(sec / stepSec); i++) shouts.update(stepSec);
  };
  return { events, said, heard, shouts, outOfEarshot, gun, enemy, call, run };
}

describe("the enemies' shouts (6.2)", () => {
  it('a callout becomes a line of the enemy who really does it', () => {
    const { said, shouts, enemy, call, run } = setup();
    const heavy = enemy('heavy');
    call('suppressed', heavy);
    run(stepSec);
    expect(said).toEqual([{ kind: 'suppressed', by: heavy }]);
    expect(shouts.by).toBe(heavy);
  });

  it('out of earshot there is no line, except for a grenade, which is always announced', () => {
    const { said, outOfEarshot, enemy, call, run } = setup();
    const far = enemy();
    outOfEarshot.add(far);
    call('reloading', far);
    run(1);
    expect(said).toEqual([]);
    call('grenade_out', far);
    run(stepSec);
    expect(said.map((s) => s.kind)).toEqual(['grenade_out']);
  });

  it('"Frag out!" cuts off anything else', () => {
    const { shouts, enemy, call, run } = setup();
    const flanker = { ...enemy('flanker'), state: 'flank' };
    call('flank_left', flanker);
    run(0.3);
    call('grenade_out', enemy());
    run(stepSec);
    expect(shouts.current?.id).toMatch(/grenade_out/);
  });

  it('a flank that was called off while its line waited is not announced', () => {
    for (const calledOff of [true, false]) {
      const { said, enemy, call, run } = setup();
      const flanker = { ...enemy('flanker'), state: 'flank' };
      call('grenade_out', enemy());
      run(0.2);
      call('flank_right', flanker);
      run(0.2);
      if (calledOff) flanker.state = 'cover';
      run(3);
      expect(said.map((s) => s.kind)).toEqual(calledOff ? ['grenade_out'] : ['grenade_out', 'flank_right']);
    }
  });

  it('nor is anything else that is over: Rook has reloaded, the runner has arrived', () => {
    const { said, gun, enemy, call, run } = setup();
    const runner = { ...enemy(), state: 'advance' };
    call('grenade_out', enemy());
    call('player_dry', enemy('leader'));
    call('advance_start', runner);
    run(0.2);
    gun.magazines.loadedRounds = 30;
    runner.state = 'cover';
    run(3);
    expect(said.map((s) => s.kind)).toEqual(['grenade_out']);
  });

  it('who goes down stops in the middle of his line, and says nothing he was waiting to say', () => {
    const { said, shouts, enemy, call, run } = setup();
    const speaker = enemy();
    const waiting = enemy();
    call('reloading', speaker);
    call('suppressed', waiting);
    run(0.3);
    expect(shouts.by).toBe(speaker);
    speaker.awake = waiting.awake = false;
    run(stepSec);
    expect(shouts.current).toBeNull();
    expect(shouts.by).toBeNull();
    run(3);
    expect(said).toHaveLength(1);
  });

  it('names the one who fell, and the one who is sent, if he still goes', () => {
    const { shouts, enemy, call, run } = setup();
    const sent = { ...enemy('flanker'), name: 'Kemp', state: 'flank' };
    call('squadmate_down', enemy(), { ...enemy(), name: 'Walsh', awake: false });
    run(stepSec);
    expect(shouts.current?.text).toMatch(/^Walsh! /);
    run(3);
    call('order_left', enemy('leader'), sent);
    run(stepSec);
    expect(shouts.current?.text).toMatch(/^Kemp! .*left/i);
    run(6);
    sent.state = 'cover';
    call('order_left', enemy('leader'), sent);
    run(stepSec);
    expect(shouts.current).toBeNull();
  });

  it('two sent at once are both named, one after the other', () => {
    const { said, enemy, call, run } = setup();
    const sent = () => ({ ...enemy('flanker'), name: 'Jennings', state: 'flank' });
    const leader = enemy('leader');
    call('order_right', leader, sent());
    call('order_left', leader, sent());
    run(5);
    expect(said.map((s) => s.kind)).toEqual(['order_right', 'order_left']);
  });

  it("an enemy's line never keeps PP waiting", () => {
    const { events, shouts, enemy, call, run } = setup();
    const comms = new Dialogue(dialogueLines, events);
    call('grenade_out', enemy());
    run(0.2);
    comms.trigger('knife_kill'); // among the least important
    comms.update(stepSec);
    expect(comms.current).not.toBeNull();
    expect(shouts.current).not.toBeNull();
  });

  it('is heard from the head of the one who shouts, the heavy deeper; PP comes with a blip, Rook with nothing', () => {
    const { events, heard, enemy, call, run } = setup();
    call('reloading', enemy());
    run(4);
    call('suppressed', enemy('heavy'));
    run(stepSec);
    expect(heard.map((h) => h.name)).toEqual(['enemy-shout', 'enemy-shout']);
    expect(heard[0].options?.position?.toArray()).toEqual([3, 2.8, 4]);
    expect(heard[1].options!.rate!).toBeLessThan(heard[0].options!.rate!);
    heard.length = 0;
    events.emit('dialogue:started', { trigger: '', line: dialogueLines.weapon_jammed.lines[0], by: null, about: null });
    events.emit('dialogue:started', { trigger: '', line: dialogueLines.knife_kill.lines[0].reply, by: null, about: null });
    expect(heard.map((h) => h.name)).toEqual(['radio-blip']);
  });

  it('a shout volume of 0 switches the sound off, not the line', () => {
    const { said, heard, enemy, call, run } = setup();
    dialogueConfig.shoutVolume = 0;
    call('reloading', enemy());
    run(stepSec);
    dialogueConfig.shoutVolume = dialogueConfigDefaults.shoutVolume;
    expect(said).toHaveLength(1);
    expect(heard).toHaveLength(0);
  });
});
