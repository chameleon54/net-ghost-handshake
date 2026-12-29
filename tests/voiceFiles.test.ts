import type { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import creditsText from '../CREDITS.md?raw';
import { clipOfFile, clipsFor, folderFor, foldersOf, pitchFor } from '../src/audio/voiceFiles';
import { radioCurve, type SpeakOptions } from '../src/audio/voicePlayer';
import { VoiceSounds } from '../src/audio/voiceSounds';
import { dialogueConfigDefaults } from '../src/config/dialogue';
import { EventBus } from '../src/core/events';
import { surnames } from '../src/data/contractors';
import { answerLines, contractorLines, dialogueLines, type DialogueTrigger } from '../src/data/dialogue';
import { Dialogue, readingSec } from '../src/dialogue/dialogue';
import type { WeaponEvents } from '../src/weapons/events';
import { shouter } from './shouter';

// Everything in the folder, also what the game would not find.
const files = Object.keys(import.meta.glob(['../src/assets/voice/**/*', '!**/README.md'], { query: '?url' }));
const stepSec = 1 / 60;

describe('the voice folder (6.4)', () => {
  it('holds only recordings whose name fits a line', () => {
    expect(files.filter((file) => !clipOfFile(file))).toEqual([]);
  });

  it('holds no recording while CREDITS.md names no voices', () => {
    if (files.length > 0) expect(creditsText).toMatch(/^## Voices/m);
  });
});

describe('voice files (6.4)', () => {
  const clip = (file: string) => clipOfFile(`../assets/voice/${file}`);

  it('are found by the id of their line, an enemy in the folder of his actor', () => {
    expect(clip('pp_health_low_01.ogg')).toBe('pp_health_low_01');
    expect(clip('rook_health_below_half_01.ogg')).toBe('rook_health_below_half_01'); // an answer to a line
    expect(clip('contractor-2/contractor_reloading_01.ogg')).toBe('contractor-2/contractor_reloading_01');
    expect(clip('leader/name_kemp.ogg')).toBe('leader/name_kemp');
  });

  it('are refused with a wrong name, folder or ending', () => {
    const wrong = ['pp_health_lo_01.ogg', 'contractor_reloading_01.ogg', 'contractor-1/pp_health_low_01.ogg', 'contractor-1/name_smith.ogg', 'name_kemp.ogg', 'bob/contractor_reloading_01.ogg', 'pp_health_low_01.mp3'];
    expect(wrong.filter(clip)).toEqual([]);
  });

  it('a surname always has the same voice, and the leader his own once there is one', () => {
    const folders = foldersOf(['leader/a', 'contractor-10/a', 'contractor-2/a', 'contractor-1/a', 'contractor-1/b', 'pp_a']);
    expect(folders).toEqual(['contractor-1', 'contractor-2', 'contractor-10', 'leader']);
    const used = surnames.map((name) => folderFor({ name, role: 'heavy' }, folders));
    expect(used).toEqual(surnames.map((name) => folderFor({ name, role: 'trooper' }, folders)));
    expect(new Set(used)).toEqual(new Set(['contractor-1', 'contractor-2', 'contractor-10']));
    expect(folderFor({ name: 'Kemp', role: 'leader' }, folders)).toBe('leader');
    expect(folderFor({ name: 'Kemp', role: 'leader' }, ['contractor-1'])).toBe('contractor-1');
    expect(folderFor({ name: 'Kemp', role: 'trooper' }, ['leader'])).toBeNull();
    expect(new Set(surnames.map((name) => pitchFor(name, 0.06))).size).toBe(surnames.length);
  });

  it('a line that begins with a surname is two clips; every other line is one', () => {
    const { order_left: order, hit } = contractorLines;
    const kemp = { name: 'Kemp' };
    expect(clipsFor({ ...order.lines[0], text: 'Kemp! Go left!' }, 'leader', kemp)).toEqual(['leader/name_kemp', `leader/${order.lines[0].id}`]);
    expect(clipsFor(hit.lines[0], 'contractor-1', kemp)).toEqual([`contractor-1/${hit.lines[0].id}`]);
  });

  it('a surname only ever stands first and alone, so its recording fits', () => {
    const lines = [dialogueLines, contractorLines, answerLines].flatMap((script) => Object.values(script as Record<string, DialogueTrigger>)).flatMap((trigger) => trigger.lines);
    expect(lines.filter(({ text }) => text.includes('{name}') && !/^\{name\}! [^{]+$/.test(text))).toEqual([]);
  });
});

describe('spoken lines (6.4)', () => {
  /** A fight with recordings of the given clips; `broken` plays the part of a file that cannot be decoded. */
  function setup(recorded: string[]) {
    const events = new EventBus<WeaponEvents>();
    const heard: string[] = [];
    const comms = new Dialogue(dialogueLines, events);
    const shouts = new Dialogue(contractorLines, events, 'shoutWaitSec', () => 0);
    const playing: ({ clips: readonly string[]; options: SpeakOptions; at: Vector3 | null } | null)[] = [];
    const voices = {
      folders: foldersOf(recorded),
      speak: (row: number, clips: readonly string[], options: SpeakOptions) => {
        if (!clips.every((clip) => recorded.includes(clip))) return false;
        playing[row] = { clips, options, at: options.position?.clone() ?? null };
        return true;
      },
      speaking: (row: number) => !!playing[row],
      moveTo: (row: number, position: Vector3) => void playing[row]?.at?.copy(position),
      stop: (row: number) => void (playing[row] = null),
    };
    const rows = [comms, shouts];
    const sounds = new VoiceSounds(events, { play: (name) => void heard.push(name) }, rows, voices, () => 0.5);
    for (const row of rows) row.stillSpoken = () => sounds.speaking(row);
    const run = (sec: number) => {
      for (let i = 0; i < Math.round(sec / stepSec); i++) {
        sounds.update(stepSec);
        for (const row of rows) row.update(stepSec);
      }
      sounds.update(0);
    };
    return { events, heard, comms, shouts, playing, sounds, run };
  }
  const deathLine = dialogueLines.player_death.lines.map(({ id }) => id);
  const reload = 'contractor-1/contractor_reloading_01';

  it('PP speaks over the radio instead of the blip, and his line stays until he has finished', () => {
    const { comms, playing, heard, run } = setup(deathLine);
    comms.trigger('player_death');
    run(readingSec(dialogueLines.player_death.lines[0].text) + 5);
    expect(playing[0]?.options).toMatchObject({ radio: true, position: undefined });
    expect(heard).toEqual([]);
    expect(comms.current).not.toBeNull();
    playing[0] = null; // the recording is over
    run(stepSec);
    expect(comms.current).toBeNull();
  });

  it('a line without a recording sounds as before', () => {
    const { comms, shouts, playing, heard, run } = setup([reload]);
    comms.trigger('player_death');
    shouts.trigger('hit', shouter());
    run(stepSec);
    expect(heard).toEqual(['radio-blip', 'enemy-shout']);
    expect(playing.some(Boolean)).toBe(false);
  });

  it('a more important line without a recording silences the one being spoken', () => {
    const { comms, playing, heard, run } = setup(dialogueLines.weapon_jammed.lines.map(({ id }) => id));
    comms.trigger('weapon_jammed');
    run(0.5);
    expect(playing[0]).toBeTruthy();
    comms.trigger('player_death');
    run(stepSec);
    expect(playing[0]).toBeNull();
    expect(heard).toEqual(['radio-blip']);
  });

  it("an enemy's voice moves with him and stops when he goes down", () => {
    const { shouts, playing, heard, run } = setup([reload]);
    const by = { ...shouter() };
    shouts.trigger('reloading', by);
    run(stepSec);
    expect(playing[1]?.at?.toArray()).toEqual([by.xM, by.yM + by.heightM, by.zM]);
    by.xM = 9;
    run(stepSec);
    expect(playing[1]?.at?.x).toBe(9);
    by.awake = false;
    run(stepSec);
    expect(playing[1]).toBeNull();
    expect(heard).toEqual([]);
  });

  it('one mouth: no grunt over his own words, a cry cuts them off, and new words wait for the cry to end', () => {
    const { events, shouts, playing, heard, run } = setup([reload]);
    const by = shouter();
    shouts.trigger('reloading', by);
    run(stepSec);
    events.emit('enemy:pain', { by, kind: 'hurt' });
    expect(heard).toEqual([]);
    events.emit('enemy:pain', { by, kind: 'flinch' });
    expect(heard).toEqual(['enemy-cry']);
    expect(playing[1]).toBeNull();
    shouts.clear();
    shouts.trigger('reloading', by);
    shouts.update(0);
    expect(playing[1]?.options.delaySec).toBeCloseTo(dialogueConfigDefaults.painGapSec);
  });

  it('a broken recording gives way to the built-in sound', () => {
    const { shouts, playing, heard, sounds, run } = setup([reload]);
    shouts.trigger('reloading', shouter());
    run(stepSec);
    const { onBroken } = playing[1]!.options;
    playing[1] = null;
    onBroken();
    expect(heard).toEqual(['enemy-shout']);
    expect(sounds.speaking(shouts)).toBe(false);
  });

  it('the radio squeezes loud parts and leaves quiet ones as they are', () => {
    const curve = radioCurve(dialogueConfigDefaults.radioDrive);
    const middle = (curve.length - 1) / 2;
    expect(curve[middle]).toBe(0);
    expect(curve[middle + 20] / (20 / middle)).toBeCloseTo(1, 1);
    expect(curve[curve.length - 1]).toBeLessThan(0.5);
    expect(radioCurve(0)[768]).toBeCloseTo(0.5, 3); // no drive: a straight line
  });
});
