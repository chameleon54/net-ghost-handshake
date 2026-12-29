import { beforeEach, describe, expect, it } from 'vitest';
import { dialogueConfigDefaults } from '../src/config/dialogue';
import { healthConfigDefaults } from '../src/config/health';
import { EventBus } from '../src/core/events';
import { PlayerHealth } from '../src/player/playerHealth';
import { Vitals } from '../src/dialogue/vitals';
import type { WeaponEvents } from '../src/weapons/events';

const stepSec = 1 / 60;
const { regenDelaySec, regenCeiling, regenPerSecNormal } = healthConfigDefaults;

let events: EventBus<WeaponEvents>;
let health: PlayerHealth;
let heals: { count: number };
let vitals: Vitals;
let said: { line: string; stillTrue: () => boolean }[];
const lines = () => said.map(({ line }) => line);
const run = (sec: number) => {
  for (let i = 0; i < Math.round(sec / stepSec); i++) {
    health.update(stepSec);
    vitals.update(stepSec);
  }
};
const hit = (amount: number) => {
  health.damage(amount, 'enemy');
  run(stepSec);
};

beforeEach(() => {
  events = new EventBus();
  health = new PlayerHealth(events);
  heals = { count: 1 };
  said = [];
  vitals = new Vitals({ health, heals }, (line, stillTrue) => said.push({ line, stillTrue }));
  events.on('player:damaged', () => vitals.hurt());
  events.on('player:healed', () => vitals.healed());
  run(stepSec);
});

describe("PP's health lines (6.3)", () => {
  it('a spray from full to nothing tells each threshold once, and death is not a state of health', () => {
    for (let i = 0; i < 10; i++) hit(10);
    expect(lines()).toEqual(['health_hit', 'health_below_half', 'health_low']);
    expect(health.dead).toBe(true);
  });

  it('one big hit past both thresholds tells only the worse one', () => {
    hit(80);
    expect(lines()).toEqual(['health_low']);
    hit(1);
    expect(lines()).toHaveLength(1);
  });

  it('a line that waited is dropped when its state is over', () => {
    hit(55);
    expect(said[0].stillTrue()).toBe(true);
    hit(20); // low now
    expect(said[0].stillTrue()).toBe(false);
  });

  it('regeneration that stops at half is told, by whether he has a heal left', () => {
    for (const [count, line] of [[1, 'health_capped'], [0, 'health_capped_no_heals']] as const) {
      health.reset();
      vitals.clear();
      heals.count = count;
      said.length = 0;
      hit(80);
      run(regenDelaySec + regenCeiling / regenPerSecNormal);
      expect(lines()).toEqual(['health_low', line]);
      expect(health.current).toBe(regenCeiling);
      run(5);
      expect(said).toHaveLength(2);
    }
  });

  it('back at half, the next hit is "hit", not "below half" again; low is told again, he had left it', () => {
    hit(80);
    run(regenDelaySec + regenCeiling / regenPerSecNormal);
    said.length = 0;
    run(dialogueConfigDefaults.hitQuietSec);
    hit(5);
    hit(5);
    expect(lines()).toEqual(['health_hit']);
    hit(15);
    expect(lines()).toEqual(['health_hit', 'health_low']);
  });

  it('a heal is told by how high he is now, and half may be told again after it', () => {
    hit(80);
    said.length = 0;
    health.heal(50);
    run(stepSec);
    expect(lines()).toEqual(['health_better']);
    health.heal(50);
    run(stepSec);
    expect(lines()).toEqual(['health_better', 'health_good']);
    hit(60);
    expect(lines().at(-1)).toBe('health_below_half');
  });
});
