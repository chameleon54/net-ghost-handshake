import { describe, expect, it, vi } from 'vitest';
import { WeaponSounds } from '../src/audio/weaponSounds';
import type { SoundName } from '../src/audio/recipes';
import type { SoundPlayer } from '../src/audio/soundPlayer';
import { checkLengthsSec } from '../src/config/hands';
import { rifleConfigDefaults } from '../src/config/rifle';
import { EventBus } from '../src/core/events';
import { checkMoments } from '../src/weapons/checkTiming';
import type { WeaponEvents } from '../src/weapons/events';
import { Gun, type GunInput } from '../src/weapons/gun';
import { checkClipPose, restingClip } from '../src/weapons/viewmodel/timeline';

// The pack's handling of the P9, as `handling: 'before'` brings it back (decision 348). Its own clips: pistolClips.test.ts.
vi.mock('../src/config/weaponFeel', async (original) => {
  const module = await original<typeof import('../src/config/weaponFeel')>();
  return { ...module, weaponFeel: { ...module.weaponFeel, handling: 'before' } };
});

const dt = 1 / 60;
describe.each(['rifle', 'pistol'] as const)("checking the %s's magazine: parts of the reload clip, with a lift by code", (gun) => {
  const pose = (sec: number) => checkClipPose(gun, sec / checkLengthsSec[gun], restingClip());

  it('starts and ends on the hold, and is fully lifted where the rules hold the check', () => {
    for (const p of [0, 1]) expect(checkClipPose(gun, p, restingClip()).share).toBeCloseTo(0);
    expect(checkClipPose(gun, checkMoments[gun].held, restingClip())).toMatchObject({ share: 1, lift: expect.closeTo(1), nextShare: expect.closeTo(0) });
  });

  it('goes over from one part of the clip to the other without a jump', () => {
    const step = 0.001;
    const place = (sec: number) => {
      const { timeSec, nextSec, nextShare, lift, share } = pose(sec);
      return [timeSec + (nextSec - timeSec) * nextShare, lift, share];
    };
    for (let sec = step; sec <= checkLengthsSec[gun]; sec += step) {
      const [before, now] = [place(sec - step), place(sec)];
      if (before[2] === 0) before[0] = now[0]; // where the clip starts from does not show yet
      now.forEach((value, i) => expect(Math.abs(value - before[i]), `at ${sec.toFixed(3)}`).toBeLessThan(0.02));
    }
  });
});

describe('holding R on the lifted magazine', () => {
  const total = rifleConfigDefaults.checkMagazineSec;
  const start: GunInput = { triggerHeld: false, triggerPressed: false, reloadPressed: false, checkRequested: true, canFire: true };
  const idle: GunInput = { ...start, checkRequested: false };

  function setup() {
    const events = new EventBus<WeaponEvents>();
    const log: string[] = [];
    events.on('weapon:magazine-checked', () => log.push('checked'));
    events.on('weapon:check-returning', ({ remainingSec }) => log.push(`returning ${remainingSec.toFixed(2)}`));
    events.on('weapon:interrupted', () => log.push('interrupted'));
    const gun = new Gun(events, 'rifle', { ...rifleConfigDefaults }, true, () => 0.999);
    gun.update(dt, start);
    const run = (input: GunInput, seconds: number) => {
      for (let i = 0; i < Math.round(seconds / dt); i++) gun.update(dt, input);
    };
    return { gun, log, run, events };
  }

  it('stays on the lifted magazine for as long as R is held, reading it once', () => {
    const { gun, log, run } = setup();
    run({ ...idle, reloadHeld: true }, total * 3);
    expect(gun.checking).toBe(true);
    expect(gun.checkProgress).toBeCloseTo(checkMoments.rifle.held, 4);
    expect(log).toEqual(['checked']);
  });

  it('puts the magazine back when R is let go, in the rest of the check time, and ends the check', () => {
    const { gun, log, run } = setup();
    run({ ...idle, reloadHeld: true }, total * 2);
    run({ ...idle, reloadHeld: false }, 0.05);
    expect(log[0]).toBe('checked');
    expect(log[1]).toMatch(/^returning /);
    expect(Number(log[1].split(' ')[1])).toBeCloseTo(total * (1 - checkMoments.rifle.held), 1); // the rest of the check time
    run({ ...idle, reloadHeld: false }, total);
    expect(gun.checking).toBe(false);
  });

  it('carries on by itself if R is let go early, reading the magazine at the top and putting it back', () => {
    const { gun, log, run } = setup();
    run({ ...idle, reloadHeld: false }, total + 0.1);
    expect(gun.checking).toBe(false);
    expect(log.filter((l) => l === 'checked')).toHaveLength(1);
    expect(log.filter((l) => l.startsWith('returning'))).toHaveLength(1);
  });

  it('goes home once it is on its way back: pressing R again does not lift it, nor start another check', () => {
    const { gun, log, run } = setup();
    run({ ...idle, reloadHeld: true }, total);
    run({ ...idle, reloadHeld: false }, 0.1);
    let was = gun.checkProgress;
    while (gun.checking) {
      gun.update(dt, { ...idle, reloadHeld: true, checkRequested: true, reloadPressed: true });
      if (gun.checking) expect(gun.checkProgress).toBeGreaterThan(was);
      was = gun.checkProgress;
    }
    run({ ...idle, reloadHeld: true }, 0.5);
    expect(gun.checking).toBe(false);
    expect(log.filter((l) => l === 'checked')).toHaveLength(1);
  });

  it('is put away at once by sprinting, even while R is held', () => {
    const { gun, log, run } = setup();
    run({ ...idle, reloadHeld: true }, total * 2);
    gun.update(dt, { ...idle, reloadHeld: true, canFire: false });
    expect(gun.checking).toBe(false);
    expect(log).toContain('interrupted');
  });

  it('times the magazine-in sound from the put-back, so it matches however long R was held', () => {
    const { events, gun, run } = setup();
    const names: SoundName[] = [];
    const player: SoundPlayer = { play: (name) => void names.push(name) };
    const sounds = new WeaponSounds(events, player, () => 0.5);
    // The check had already started in setup(); start a fresh one with the sounds listening.
    run({ ...idle, reloadHeld: false }, total + 0.1);
    names.length = 0;
    gun.update(dt, start);
    events.emit('weapon:check-started', { weapon: 'rifle', durationSec: total });
    const wait = (seconds: number) => {
      for (let i = 0; i < Math.round(seconds / dt); i++) {
        gun.update(dt, { ...idle, reloadHeld: true });
        sounds.update(dt);
      }
    };
    wait(total * 2); // held up for a long time: only the magazine-out sound so far
    expect(names).toEqual(['check-out']);
    for (let i = 0; i < Math.round(total / dt); i++) {
      gun.update(dt, { ...idle, reloadHeld: false });
      sounds.update(dt);
    }
    expect(names).toEqual(['check-out', 'check-in']);
  });
});
