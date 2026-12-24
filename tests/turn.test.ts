import { describe, expect, it } from 'vitest';
import { pistolJolts, pistolPullTurn } from '../src/config/hands';
import type { Transform } from '../src/weapons/viewmodel/timeline';
import { Turn } from '../src/weapons/viewmodel/turn';

const dtSec = 1 / 60;
const run = (turn: Turn, target: Readonly<Transform> | null, seconds: number): Transform[] =>
  Array.from({ length: Math.round(seconds / dtSec) }, () => {
    const out: Transform = { x: 0, y: 0, z: 0, pitchRad: 0, yawRad: 0, rollRad: 0 };
    turn.update(dtSec, target, out);
    return out;
  });

describe('a gun turned over by hand', () => {
  it('is thrown there fast, swings a little too far, and settles close to where it should be', () => {
    const yaws = run(new Turn(), pistolPullTurn, 1).map(({ yawRad }) => yawRad / pistolPullTurn.yawRad);
    expect(yaws[Math.round(0.2 / dtSec)]).toBeGreaterThan(0.9);
    expect(Math.max(...yaws)).toBeGreaterThan(1.05);
    expect(Math.max(...yaws)).toBeLessThan(1.25);
    expect(yaws.at(-1)).toBeCloseTo(1, 1);
  });

  it('comes back to the hold and is then quite still, also after a hit', () => {
    const turn = new Turn();
    run(turn, pistolPullTurn, 0.5);
    turn.jolt(pistolJolts.stop);
    const back = run(turn, null, 1.5);
    expect(Math.abs(back[Math.round(0.25 / dtSec)].yawRad)).toBeLessThan(0.08);
    expect(Object.values(back.at(-1)!)).toEqual([0, 0, 0, 0, 0, 0]);
  });
});
