import { describe, expect, it } from 'vitest';
import type { Role } from '../src/config/roles';
import { roles } from '../src/config/roles';
import { chamberLevel } from '../src/data/chamber';
import { surnames } from '../src/data/contractors';
import { answerLines, contractorLines, roleNames } from '../src/data/dialogue';
import { testArenaLevel } from '../src/data/testArena';
import { withName } from '../src/dialogue/dialogue';
import { orderCaller } from '../src/squad/callouts';
import { Names } from '../src/squad/names';
import { shouter } from './shouter';

const longest = (words: readonly string[]) => words.reduce((a, b) => (b.length > a.length ? b : a));

describe('the enemies have names (6.2d)', () => {
  it('each starts with a letter of its own, and there are enough for every level', () => {
    expect(new Set(surnames.map((name) => name[0])).size).toBe(surnames.length);
    for (const level of [chamberLevel, testArenaLevel]) expect(level.spawns.length).toBeLessThanOrEqual(surnames.length);
  });

  it('nobody shares a name within a squad, and a name comes back only when the others have had their turn', () => {
    for (let run = 0; run < 50; run++) {
      const names = new Names(surnames);
      const first = names.draw(4);
      const second = names.draw(4);
      expect(new Set([...first, ...second]).size).toBe(8);
      const third = names.draw(8);
      expect(new Set(third).size).toBe(8);
      expect(third).toEqual(expect.arrayContaining(surnames.filter((name) => !first.includes(name) && !second.includes(name))));
    }
  });

  it('two games do not start with the same squad', () => {
    expect(new Set(Array.from({ length: 20 }, () => new Names(surnames).draw(4).join())).size).toBeGreaterThan(1);
  });

  it('a name comes first and stands alone, and only the news of a death and an order carry one', () => {
    const named = Object.entries(contractorLines).filter(([, { lines }]) => lines.some(({ text }) => text.includes('{')));
    expect(named.map(([kind]) => kind).sort()).toEqual(['leader_down', 'order_left', 'order_right', 'squadmate_down']);
    for (const [kind, { lines }] of named) for (const { text } of lines) expect(text, kind).toMatch(/^\{name\}! [^{]+$/);
    for (const { lines } of Object.values(answerLines)) for (const { text } of lines) expect(text).not.toContain('{');
  });

  it('the longest line with the longest names stays on one row of subtitles', () => {
    const rowLetters = 75; // 46em of the box at 16 px, letters of 17 px that are about 0.55 em wide
    const name = longest(surnames);
    const speaker = `${longest(Object.values(roleNames))} ${name}  `;
    for (const { lines } of [...Object.values(contractorLines), ...Object.values(answerLines)])
      for (const { text } of lines) expect((speaker + withName(text, { name })).length, text).toBeLessThanOrEqual(rowLetters);
  });
});

describe('who sends a flanker round (6.2d)', () => {
  const squad = (...of: Role[]) => of.map((role) => shouter({ role }));
  const heard = () => true;

  it('the leader; without one, or when he is down, goes himself or is out of earshot, nobody', () => {
    const [leader, flanker, heavy] = squad('leader', 'flanker', 'heavy');
    expect(orderCaller([flanker, heavy, leader], flanker, heard)).toBe(leader);
    expect(orderCaller([flanker, heavy], flanker, heard)).toBeNull();
    expect(orderCaller([flanker, leader], leader, heard)).toBeNull();
    expect(orderCaller([flanker, leader], flanker, () => false)).toBeNull();
    leader.awake = false;
    expect(orderCaller([flanker, leader], flanker, heard)).toBeNull();
  });

  it('every role has a name for the subtitle', () => expect(Object.keys(roleNames).sort()).toEqual([...roles].sort()));
});
