import { describe, expect, it } from 'vitest';
import { dialogueConfigDefaults } from '../src/config/dialogue';
import { EventBus } from '../src/core/events';
import { answerLines, contractorLines, dialogueLines, type DialogueLine, type DialogueTrigger } from '../src/data/dialogue';
import { dialogueFolder } from '../src/debug/tuning';
import { Dialogue, readingSec } from '../src/dialogue/dialogue';
import type { WeaponEvents } from '../src/weapons/events';

const line = (id: string) => ({ id, speaker: 'pp' as const, text: 'Twenty letters long.' });
const lineSec = readingSec(line('any').text);
const script = {
  urgent: { priority: 1, cooldownSec: 5, lines: [line('urgent')] },
  usual: { priority: 2, cooldownSec: 5, lines: [line('usual')] },
  chatty: { priority: 2, cooldownSec: 0.1, lines: [line('chatty-1'), line('chatty-2'), line('chatty-3')] },
  idle: { priority: 3, cooldownSec: 5, lines: [line('idle')] },
} satisfies Record<string, DialogueTrigger>;
const stepSec = 1 / 60;

function setup() {
  const events = new EventBus<WeaponEvents>();
  const said: string[] = [];
  events.on('dialogue:started', ({ line }) => said.push(line.id));
  const dialogue = new Dialogue(script, events);
  const run = (sec: number) => {
    for (let i = 0; i < Math.round(sec / stepSec); i++) dialogue.update(stepSec);
  };
  return { dialogue, said, run };
}

describe('dialogue (6.1)', () => {
  it('says a line for as long as it takes to read, then is quiet', () => {
    const { dialogue, said, run } = setup();
    dialogue.trigger('usual');
    run(stepSec);
    expect(dialogue.current?.id).toBe('usual');
    run(lineSec - 0.1);
    expect(dialogue.current?.id).toBe('usual');
    run(0.2);
    expect(dialogue.current).toBeNull();
    expect(said).toEqual(['usual']);
  });

  it('two at once: the more important one first, the other after it, never both', () => {
    const { dialogue, said, run } = setup();
    dialogue.trigger('usual');
    dialogue.trigger('urgent');
    run(lineSec - 0.1);
    expect(said).toEqual(['urgent']);
    run(0.2);
    expect(said).toEqual(['urgent', 'usual']);
  });

  it('a more important line cuts off the one being said, which does not come back', () => {
    const { dialogue, said, run } = setup();
    dialogue.trigger('usual');
    run(0.5);
    dialogue.trigger('urgent');
    run(stepSec);
    expect(dialogue.current?.id).toBe('urgent');
    run(20);
    expect(said).toEqual(['usual', 'urgent']);
  });

  it('an equal or less important line waits its turn', () => {
    const { dialogue, said, run } = setup();
    dialogue.trigger('usual');
    run(0.5);
    dialogue.trigger('idle');
    dialogue.trigger('chatty');
    run(0.5);
    expect(said).toEqual(['usual']);
    run(lineSec);
    expect(said).toHaveLength(2);
    expect(said[1]).toMatch(/^chatty/); // more important than the one that came before it
  });

  it('drops a line that waited too long', () => {
    const { dialogue, said, run } = setup();
    dialogue.trigger('urgent');
    dialogue.trigger('usual');
    dialogue.trigger('chatty');
    dialogue.trigger('idle');
    run(20);
    // 2.2 s a line: the third starts at 4.4 s, after the 4 s it may wait.
    expect(said).toEqual(['urgent', 'usual']);
  });

  it('a trigger stays quiet for its pause, then speaks again', () => {
    const { dialogue, said, run } = setup();
    dialogue.trigger('usual');
    run(4);
    dialogue.trigger('usual');
    run(1.5); // its pause is over, but what came during it is forgotten
    expect(said).toEqual(['usual']);
    dialogue.trigger('usual');
    run(stepSec);
    expect(said).toEqual(['usual', 'usual']);
  });

  it('never says the same line twice running, and gets round to all of them', () => {
    const { dialogue, said, run } = setup();
    for (let i = 0; i < 60; i++) {
      dialogue.trigger('chatty');
      run(lineSec + 0.1);
    }
    expect(said).toHaveLength(60);
    for (let i = 1; i < said.length; i++) expect(said[i]).not.toBe(said[i - 1]);
    expect(new Set(said).size).toBe(3);
  });

  it('is silent after clear, and every trigger may speak again', () => {
    const { dialogue, said, run } = setup();
    dialogue.trigger('usual');
    dialogue.trigger('idle');
    run(0.5);
    dialogue.clear();
    expect(dialogue.current).toBeNull();
    run(10);
    expect(said).toEqual(['usual']);
    dialogue.trigger('usual');
    run(stepSec);
    expect(said).toEqual(['usual', 'usual']);
  });

  it('a very short line still stays up long enough to see', () => {
    expect(readingSec('Aye.')).toBe(dialogueConfigDefaults.readLeastSec);
  });
});

describe('an answer to a line (6.3)', () => {
  const answered = { ...line('asked'), reply: { ...line('answer'), speaker: 'rook' as const } };
  function withAnswer(mayReply = true) {
    const events = new EventBus<WeaponEvents>();
    const said: string[] = [];
    events.on('dialogue:started', ({ line }) => said.push(line.id));
    const dialogue = new Dialogue({ ...script, asks: { priority: 2, cooldownSec: 5, lines: [answered] } }, events);
    dialogue.mayReply = () => mayReply;
    const run = (sec: number) => {
      for (let i = 0; i < Math.round(sec / stepSec); i++) dialogue.update(stepSec);
    };
    return { dialogue, said, run };
  }

  it('comes right after the line, once, and only if it may', () => {
    for (const may of [true, false]) {
      const { dialogue, said, run } = withAnswer(may);
      dialogue.trigger('asks');
      run(lineSec - 0.1);
      expect(said).toEqual(['asked']);
      run(20);
      expect(said).toEqual(may ? ['asked', 'answer'] : ['asked']);
      expect(dialogue.quiet).toBe(true);
    }
  });

  it('not when the line was cut off, somebody waits to speak, or what it said is over', () => {
    for (const why of ['cut off', 'waiting', 'over'] as const) {
      const { dialogue, said, run } = withAnswer();
      let so = true;
      dialogue.trigger('asks', null, () => so);
      run(0.5);
      if (why === 'cut off') dialogue.trigger('urgent');
      if (why === 'waiting') dialogue.trigger('idle');
      so = why !== 'over';
      run(20);
      expect(said, why).not.toContain('answer');
    }
  });

  it('gives way to any new line, and is forgotten at death', () => {
    const { dialogue, said, run } = withAnswer();
    dialogue.trigger('asks');
    run(lineSec + 0.3);
    dialogue.trigger('idle');
    run(stepSec);
    expect(said).toEqual(['asked', 'answer', 'idle']);
    run(20);
    dialogue.trigger('asks');
    run(1);
    dialogue.clear();
    run(20);
    expect(said.filter((id) => id === 'answer')).toHaveLength(1);
  });
});

describe('the lines', () => {
  it('have ids that are used once and name their speaker and trigger', () => {
    const seen = new Set<string>();
    for (const [name, { lines }] of [...Object.entries(dialogueLines), ...Object.entries(contractorLines), ...Object.entries(answerLines)]) {
      expect(lines.length, name).toBeGreaterThan(0);
      for (const { id, speaker, text, reply } of lines as readonly DialogueLine[]) {
        expect(seen.has(id), `${id} is used twice`).toBe(false);
        seen.add(id);
        expect(id).toMatch(new RegExp(`^${speaker}_${name}_\\d\\d$`));
        expect(text.trim(), id).not.toBe('');
        if (!reply) continue;
        expect(reply.speaker, id).toBe('rook');
        expect(reply.id).toBe(id.replace('pp_', 'rook_'));
      }
    }
  });
});

describe('the dialogue panel', () => {
  it('has a sensible range around every default and lists every value', () => {
    for (const s of dialogueFolder.sliders) {
      expect(dialogueConfigDefaults[s.key], s.key).toBeGreaterThanOrEqual(s.min);
      expect(dialogueConfigDefaults[s.key], s.key).toBeLessThanOrEqual(s.max);
    }
    expect(dialogueFolder.sliders.map((s) => s.key).sort()).toEqual(Object.keys(dialogueConfigDefaults).sort());
  });
});
