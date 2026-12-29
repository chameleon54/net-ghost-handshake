import { describe, expect, it } from 'vitest';
import { SpeechLines } from '../src/debug/speech';

describe('dev speech above heads (4.17)', () => {
  it('a line stays up 2 s; a newer one from the same speaker replaces it and starts its time again', () => {
    const lines = new SpeechLines<string>();
    lines.say('A', 'Reloading!');
    lines.update(1.5);
    expect(lines.textOf('A')).toBe('Reloading!');
    lines.say('A', 'Moving up!');
    lines.update(1.5);
    expect(lines.textOf('A')).toBe('Moving up!');
    lines.update(0.6);
    expect(lines.textOf('A')).toBe(null);
    expect(lines.textOf('B')).toBe(null);
  });
});
