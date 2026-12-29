import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { dialogueConfigDefaults } from '../src/config/dialogue';
import { rifleConfigDefaults } from '../src/config/rifle';
import { EventBus } from '../src/core/events';
import { dialogueLines } from '../src/data/dialogue';
import { Comms } from '../src/dialogue/comms';
import { Dialogue } from '../src/dialogue/dialogue';
import type { WeaponEvents } from '../src/weapons/events';
import { shouter } from './shouter';

const stepSec = 1 / 60;
const { flankWarnDelaySec, flankWarnLatestSec, extraGapSec, glassNearM, idleSec } = dialogueConfigDefaults;

/** Rook at the middle, looking north (-z); `turnRad` turns him to his right. */
function setup() {
  const events = new EventBus<WeaponEvents>();
  const said: string[] = [];
  events.on('dialogue:started', ({ trigger }) => said.push(trigger));
  const dialogue = new Dialogue(dialogueLines, events);
  const flanker = shouter({ role: 'flanker', state: 'flank' });
  const second = shouter({ state: 'flank' });
  const gun = { magazines: { loadedRounds: 0 }, reloading: false, jammed: true };
  const rook = { at: { x: 0, z: 0 }, turnRad: 0, grenadeNear: false, answers: false };
  const health = { current: 100 };
  const comms = new Comms(events, dialogue, {
    position: rook.at,
    health,
    heals: { count: 1 },
    squad: [flanker, second],
    gun: () => gun,
    bearingRad: (x, z) => {
      const rad = Math.atan2(x, -z) - rook.turnRad;
      return Math.atan2(Math.sin(rad), Math.cos(rad));
    },
    grenadeNear: () => rook.grenadeNear,
  }, () => (rook.answers ? 0 : 1));
  const run = (sec: number) => {
    for (let i = 0; i < Math.round(sec / stepSec); i++) {
      comms.update(stepSec);
      dialogue.update(stepSec);
    }
  };
  const flank = (xM: number, zM: number, by = flanker) => events.emit('enemy:flanks', { by, spot: { xM, zM } });
  return { events, said, dialogue, comms, flanker, second, gun, rook, health, run, flank };
}

describe('PP warns Rook (6.3)', () => {
  it('of a flanker, a moment after he set off, by the side Rook sees him come out on, once', () => {
    for (const [x, z, line] of [[8, 0, 'flank_warning_right'], [-8, -2, 'flank_warning_left'], [1, 9, 'flank_warning_behind']] as const) {
      const { said, run, flank } = setup();
      flank(x, z);
      run(flankWarnDelaySec - 0.1);
      expect(said).toEqual([]);
      run(5);
      expect(said).toEqual([line]);
    }
  });

  it('by the way he looks when the line begins, not when it was asked for', () => {
    const { events, said, dialogue, rook, run, flank } = setup();
    dialogue.trigger('health_low');
    flank(8, 0);
    run(flankWarnDelaySec + 0.2); // PP still talks, the warning waits
    rook.turnRad = Math.PI; // Rook turns round: right is left now
    run(3);
    expect(said).toEqual(['health_low', 'flank_warning_left']);
    events.emit('weapon:jammed', { weapon: 'rifle' });
    run(5);
    expect(said).toHaveLength(3); // and the flank is not warned of twice
  });

  it('not of one who called it off, fell, or has been on his way for too long', () => {
    for (const over of ['called off', 'fell', 'old'] as const) {
      const { said, dialogue, flanker, run, flank } = setup();
      flank(8, 0);
      run(flankWarnDelaySec / 2);
      if (over === 'called off') flanker.state = 'cover';
      if (over === 'fell') flanker.awake = false;
      if (over === 'old') {
        dialogue.trigger('player_death');
        while (dialogue.current === null) run(stepSec);
        for (let sec = 0; sec < flankWarnLatestSec; sec += 1) {
          dialogue.clear();
          dialogue.trigger('player_death');
          run(1);
        }
      }
      run(5);
      expect(said.filter((line) => line !== 'player_death'), over).toEqual([]);
    }
  });

  it('of both sides in one line when two set off together', () => {
    const { said, second, run, flank } = setup();
    flank(8, 0);
    flank(-8, 0, second);
    run(6);
    expect(said).toEqual(['pincer_warning']);
  });

  it("an enemy's own call of the same flank does not count as PP's", () => {
    const { events, said, flanker, run, flank } = setup();
    flank(8, 0);
    run(0.5);
    events.emit('dialogue:started', { trigger: 'flank_left', line: dialogueLines.health_low.lines[0], by: flanker, about: null });
    said.length = 0;
    run(2);
    expect(said).toEqual(['flank_warning_right']);
  });

  it('of a push only while somebody comes, and of a jam or an empty gun only while it is so', () => {
    const { events, said, flanker, second, gun, run } = setup();
    flanker.state = second.state = 'cover';
    events.emit('enemy:callout', { kind: 'player_dry', speaker: flanker });
    run(1);
    expect(said).toEqual([]);
    flanker.state = 'advance';
    events.emit('enemy:callout', { kind: 'player_dry', speaker: flanker });
    events.emit('weapon:jammed', { weapon: 'rifle' });
    events.emit('weapon:empty-click', undefined);
    run(0.5);
    gun.reloading = true;
    run(8);
    expect(said).toEqual(['enemy_pushing', 'weapon_jammed']);
  });

  it('of each grenade near him once, before anything but his life', () => {
    const { events, said, rook, run } = setup();
    events.emit('weapon:jammed', { weapon: 'rifle' });
    run(0.3);
    rook.grenadeNear = true;
    run(stepSec);
    expect(said).toEqual(['weapon_jammed', 'grenade_incoming']); // it cuts the jam off
    run(3);
    rook.grenadeNear = false;
    run(3);
    rook.grenadeNear = true;
    run(1);
    expect(said).toEqual(['weapon_jammed', 'grenade_incoming', 'grenade_incoming']);
  });

  it('lets an extra through only while the radio is quiet and Rook is not low, and then no other for a while', () => {
    const knife = (events: ReturnType<typeof setup>['events']) => events.emit('target:hit', { zone: 'body', killed: true, weapon: 'knife' });
    const loot = (events: ReturnType<typeof setup>['events']) => events.emit('pickup:taken', { kind: 'grenade' });
    const { events, said, health, rook, run } = setup();
    events.emit('weapon:jammed', { weapon: 'rifle' });
    run(0.5);
    knife(events); // PP is talking: dropped, not kept for later
    run(10);
    expect(said).toEqual(['weapon_jammed']);
    knife(events);
    loot(events);
    run(10);
    expect(said).toEqual(['weapon_jammed', 'knife_kill']);
    loot(events);
    rook.at.x = 10; // he moves about, so holding one spot is no reason to talk
    run(extraGapSec);
    health.current = 20;
    loot(events);
    run(1);
    expect(said).toHaveLength(2);
    health.current = 60;
    loot(events);
    run(1);
    expect(said).toEqual(['weapon_jammed', 'knife_kill', 'grenade_looted']);
  });

  it('an extra that a warning beat to it is dropped, and a warning cuts one off', () => {
    const { events, said, rook, run } = setup();
    events.emit('pickup:taken', { kind: 'grenade' });
    events.emit('weapon:jammed', { weapon: 'rifle' });
    run(8);
    expect(said).toEqual(['weapon_jammed']);
    events.emit('pickup:taken', { kind: 'grenade' });
    run(0.3);
    rook.grenadeNear = true;
    run(stepSec);
    expect(said).toEqual(['weapon_jammed', 'grenade_looted', 'grenade_incoming']);
  });

  it('each extra for its own reason: heat, a nearly empty magazine, glass near him, one spot for very long', () => {
    const cases: [string, (s: ReturnType<typeof setup>) => void][] = [
      ['weapon_overheating', ({ events }) => events.emit('weapon:fired', { weapon: 'rifle', heat: rifleConfigDefaults.heatSmokeStart })],
      ['mag_checked_low', ({ events }) => events.emit('weapon:magazine-checked', { check: { gun: { feel: 'nearlyEmpty', share: 0.1 }, spares: [] } })],
      ['glass_broken_near', ({ events }) => events.emit('glass:broken', { position: new Vector3(glassNearM - 0.5, 1, 0) } as WeaponEvents['glass:broken'])],
      ['idle_too_long', ({ run }) => run(idleSec)],
    ];
    for (const [line, happens] of cases) {
      const s = setup();
      happens(s);
      s.run(1);
      expect(s.said).toEqual([line]);
    }
    const none = setup();
    none.events.emit('weapon:fired', { weapon: 'rifle', heat: rifleConfigDefaults.heatSmokeStart - 1 });
    none.events.emit('weapon:magazine-checked', { check: { gun: { feel: 'aboutHalf', share: 0.5 }, spares: [] } });
    none.events.emit('glass:broken', { position: new Vector3(glassNearM + 0.5, 1, 0) } as WeaponEvents['glass:broken']);
    none.run(idleSec - 1);
    none.rook.at.x = 5; // he moved on
    none.run(idleSec - 1);
    none.flanker.awake = none.second.awake = false; // nobody is left to fight
    none.run(idleSec);
    expect(none.said).toEqual([]);
  });

  it('Rook answers PP, but never when he is low', () => {
    const { events, said, health, rook, run } = setup();
    rook.answers = true;
    events.emit('weapon:jammed', { weapon: 'rifle' });
    run(5);
    expect(said).toEqual(['weapon_jammed', 'reply']);
    run(20);
    health.current = 20;
    events.emit('weapon:jammed', { weapon: 'rifle' });
    run(5);
    expect(said).toEqual(['weapon_jammed', 'reply', 'weapon_jammed']);
  });

  it('Rook answers only what is still so, but a warning of a flank always', () => {
    const { events, said, gun, rook, flanker, run, flank } = setup();
    rook.answers = true;
    events.emit('weapon:jammed', { weapon: 'rifle' });
    run(1);
    gun.jammed = false; // cleared while PP still talks: "Working on it" would be wrong
    run(5);
    expect(said).toEqual(['weapon_jammed']);
    flank(8, 0);
    run(flankWarnDelaySec + 0.5);
    flanker.state = 'cover';
    run(5);
    expect(said).toEqual(['weapon_jammed', 'flank_warning_right', 'reply']);
  });

  it('low is said again soon after a heal: no pause swallows a state of health', () => {
    const { events, said, health, run } = setup();
    const change = (to: number) => {
      const amount = Math.abs(to - health.current);
      events.emit(to < health.current ? 'player:damaged' : 'player:healed', { amount, health: (health.current = to), source: 'enemy' });
      run(2.5);
    };
    [25, 75, 20].forEach(change);
    expect(said).toEqual(['health_low', 'health_better', 'health_low']);
  });

  it('worse health cuts off everything, and death forgets what was pending', () => {
    const { events, said, dialogue, comms, health, run, flank } = setup();
    events.emit('weapon:jammed', { weapon: 'rifle' });
    run(0.3);
    health.current = 20;
    events.emit('player:damaged', { amount: 80, health: 20, source: 'enemy' });
    run(stepSec);
    expect(dialogue.current?.id).toMatch(/^pp_health_low/);
    flank(8, 0);
    dialogue.clear();
    comms.clear();
    run(5);
    expect(said).toEqual(['weapon_jammed', 'health_low']);
  });
});
