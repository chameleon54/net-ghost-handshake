import { describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { pistolConfig, pistolConfigDefaults } from '../src/config/pistol';
import { rifleConfig, rifleConfigDefaults } from '../src/config/rifle';
import { viewmodelConfig, viewmodelConfigDefaults } from '../src/config/viewmodel';
import { EventBus } from '../src/core/events';
import type { WeaponEvents } from '../src/weapons/events';
import { Gun } from '../src/weapons/gun';
import { Knife } from '../src/weapons/knife';
import { ViewmodelAnimator, type AnimatorInput } from '../src/weapons/viewmodel/animator';
import { Spring } from '../src/weapons/viewmodel/spring';
import { reloadClipPose, restingClip, segment, slashShare, smooth } from '../src/weapons/viewmodel/timeline';
import { healAction } from '../src/config/leftHand';
import { grenadeThrowSec, handlingClips, reloadClips, rifleHandlingClips, rifleReloadClip } from '../src/config/hands';
import { WeaponSet } from '../src/weapons/weaponSet';

// The pack's handling of the P9, as `handling: 'before'` brings it back (decision 348). Its own clips: pistolClips.test.ts.
vi.mock('../src/config/weaponFeel', async (original) => {
  const module = await original<typeof import('../src/config/weaponFeel')>();
  return { ...module, weaponFeel: { ...module.weaponFeel, handling: 'before' } };
});

const dtSec = 1 / 60;

describe('Spring', () => {
  it('settles back to its target after a kick', () => {
    const spring = new Spring(14, 0.45);
    spring.impulse(1);
    for (let i = 0; i < 120; i++) spring.update(dtSec);
    expect(Math.abs(spring.value)).toBeLessThan(0.001);
    expect(Math.abs(spring.velocity)).toBeLessThan(0.01);
  });

  it('overshoots only a little with the starting values, and not at all when fully damped', () => {
    const lightlyDamped = new Spring(14, 0.45);
    lightlyDamped.impulse(1);
    let highest = 0;
    let lowest = 0;
    for (let i = 0; i < 600; i++) {
      lightlyDamped.update(1 / 600);
      highest = Math.max(highest, lightlyDamped.value);
      lowest = Math.min(lowest, lightlyDamped.value);
    }
    expect(highest).toBeCloseTo(1, 1); // the push reaches the asked-for peak
    expect(lowest).toBeLessThan(0); // it does swing back past home
    expect(lowest).toBeGreaterThan(-0.3); // but not by much

    const critical = new Spring(14, 1);
    critical.impulse(1);
    for (let i = 0; i < 120; i++) {
      critical.update(dtSec);
      expect(critical.value).toBeGreaterThanOrEqual(-1e-6);
    }
  });

  it('stays stable after a very long frame', () => {
    const spring = new Spring(40, 0.3);
    spring.impulse(1);
    spring.update(0.5);
    expect(Math.abs(spring.value)).toBeLessThan(1.5);
    expect(Number.isFinite(spring.value)).toBe(true);
  });
});

describe('timeline curves', () => {
  it('segment and smooth stay between 0 and 1 and hit the ends', () => {
    expect(segment(0.5, 0.2, 0.4)).toBe(1);
    expect(segment(0.1, 0.2, 0.4)).toBe(0);
    expect(smooth(0)).toBe(0);
    expect(smooth(1)).toBe(1);
  });
});

describe.each([['rifle', rifleConfigDefaults], ['pistol', pistolConfigDefaults]] as const)("reloadClipPose (the %s's reload clip at its own speed)", (gun, config) => {
  const { lengthSec, emptyLengthSec, magazineInSec, handleReleasedSec } = reloadClips[gun];
  const emptyShare = config.emptyReloadRackSec / (config.reloadTimeSec + config.emptyReloadRackSec);
  const at = (progress: number, rackShare: number) => reloadClipPose(gun, progress, rackShare, restingClip());

  it('starts and ends on the usual hold', () => {
    for (const rackShare of [0, emptyShare]) for (const progress of [0, 1]) expect(at(progress, rackShare).share).toBeCloseTo(0);
  });

  it('a second of the game\'s reload is a second of the clip, with the configured times', () => {
    expect(at(1 / config.reloadTimeSec, 0).timeSec).toBeCloseTo(1);
    expect(at(1 / (config.reloadTimeSec + config.emptyReloadRackSec), emptyShare).timeSec).toBeCloseTo(1);
  });

  it('the clip shows in full until the magazine is home, and from empty until the bolt or slide is home', () => {
    expect(at(magazineInSec / lengthSec, 0).share).toBe(1);
    expect(at((handleReleasedSec + 0.07) / emptyLengthSec, emptyShare).share).toBe(1);
  });
});

describe('ViewmodelAnimator', () => {
  const idle: AnimatorInput = { weapon: 'rifle', drawProgress: 1, reloadProgress: null, sprinting: false };
  const run = (animator: ViewmodelAnimator, input: AnimatorInput, seconds: number) => {
    for (let i = 0; i < Math.round(seconds / dtSec); i++) animator.update(dtSec, input);
  };

  it('rests at zero when nothing is happening', () => {
    const animator = new ViewmodelAnimator();
    run(animator, idle, 0.5);
    const p = animator.pose;
    for (const value of [p.x, p.y, p.z, p.pitchRad, p.yawRad, p.rollRad, p.slideZ]) expect(Math.abs(value)).toBeLessThan(1e-9);
  });

  it('kicks back and flips the muzzle up on a shot, then settles', () => {
    const animator = new ViewmodelAnimator();
    animator.fired('rifle');
    animator.update(dtSec, idle);
    expect(animator.pose.z).toBeGreaterThan(0.01);
    run(animator, idle, 0.05); // the muzzle rises a moment after the push (decision 345)
    expect(animator.pose.pitchRad).toBeGreaterThan(0.02);
    run(animator, idle, 1.5);
    expect(Math.abs(animator.pose.z)).toBeLessThan(0.001);
    expect(Math.abs(animator.pose.pitchRad)).toBeLessThan(0.001);
  });

  it('the pistol kicks harder than the rifle', () => {
    const rifle = new ViewmodelAnimator();
    const pistol = new ViewmodelAnimator();
    const pistolIdle: AnimatorInput = { ...idle, weapon: 'pistol' };
    pistol.update(dtSec, pistolIdle); // taking the pistol out first, which clears any older motion
    rifle.fired('rifle');
    pistol.fired('pistol');
    rifle.update(dtSec, idle);
    pistol.update(dtSec, pistolIdle);
    expect(pistol.pose.pitchRad).toBeGreaterThan(rifle.pose.pitchRad);
  });

  it.each(['rifle', 'pistol'] as const)('the %s comes up and goes away with its clips, not with the move made in code', (weapon) => {
    const animator = new ViewmodelAnimator();
    const idle: AnimatorInput = { weapon, drawProgress: 1, reloadProgress: null, sprinting: false };
    animator.update(dtSec, { ...idle, drawProgress: 0 });
    expect([animator.pose.y, animator.pose.drawSec, animator.pose.drawShare]).toEqual([expect.closeTo(0), 0, 1]);
    animator.update(dtSec, idle);
    expect(animator.pose.drawShare).toBe(0);
    run(animator, { ...idle, hideProgress: 1 }, 0.2);
    expect(animator.pose.hideShare).toBe(1);
    expect(animator.pose.hideSec).toBeCloseTo(handlingClips[weapon].hideFromSec + handlingClips[weapon].hideLengthSec);
  });

  it('aiming let go half way changes from one aim clip to the other bit by bit, at the same height', () => {
    const animator = new ViewmodelAnimator();
    animator.update(dtSec, { ...idle, aimProgress: 0.5 });
    expect([animator.pose.aimShare, animator.pose.aimOutShare]).toEqual([1, 0]);
    animator.update(dtSec, { ...idle, aimProgress: 0.45 });
    expect(animator.pose.aimOutShare).toBeGreaterThan(0);
    expect(animator.pose.aimOutShare).toBeLessThan(0.5);
    expect(animator.pose.aimInSec + animator.pose.aimOutSec).toBeCloseTo(2 * rifleHandlingClips.aimFromSec + rifleHandlingClips.aimLengthSec);
    animator.update(dtSec, { ...idle, aimProgress: 0 });
    expect(animator.pose.aimShare).toBe(0);
  });

  it('follows the reload progress it is given, and takes the magazine out of the picture mid-reload', () => {
    const animator = new ViewmodelAnimator();
    animator.update(dtSec, { ...idle, reloadProgress: 0.4 });
    expect(animator.pose.reloadClip.share).toBeCloseTo(1); // the clip carries it down
    expect(animator.pose.reloadClip.timeSec).toBeGreaterThan(rifleReloadClip.magazineOutSec);
    animator.update(dtSec, { ...idle, reloadProgress: null });
    expect(animator.pose.reloadClip.share).toBeGreaterThan(0.5); // broken off: it gives its pose back over a few frames
    run(animator, idle, 0.2);
    expect(animator.pose.reloadClip.share).toBe(0);
    animator.update(dtSec, { ...idle, weapon: 'pistol', reloadProgress: 0.4 });
    expect(animator.pose.reloadClip.share).toBe(1); // the pistol's too
  });

  it('eases into the sprint pose and back out', () => {
    const animator = new ViewmodelAnimator();
    run(animator, { ...idle, sprinting: true }, 0.5);
    expect(animator.pose.yawRad).toBeCloseTo(viewmodelConfigDefaults.gunSprintYawRad);
    expect(animator.pose.y).toBeCloseTo(viewmodelConfigDefaults.gunSprintOffsetYM);
    run(animator, idle, 0.5);
    expect(animator.pose.yawRad).toBeCloseTo(0);
  });

  it('a knife slash winds up, is thrown with the cut, and ends at rest; the next one takes over from it', () => {
    const animator = new ViewmodelAnimator();
    const knife: AnimatorInput = { ...idle, weapon: 'knife' };
    animator.update(dtSec, knife);
    animator.swung(0);
    run(animator, knife, 0.08);
    const { slashes, knifeThrown } = animator.pose;
    expect(knifeThrown.x).toBeGreaterThan(0.005); // to the right first
    run(animator, knife, 0.17);
    expect(knifeThrown.x).toBeLessThan(-0.02); // then with the cut to the left
    expect(slashShare(slashes[1])).toBe(1);
    animator.swung(1);
    animator.update(dtSec, knife);
    expect([slashes[0].index, slashes[1].index]).toEqual([0, 1]);
    expect(slashShare(slashes[0])).toBe(1); // still there under the new one, which has only begun
    expect(slashShare(slashes[1])).toBeLessThan(0.3);
    run(animator, knife, 2);
    expect(slashes.map(slashShare)).toEqual([0, 0]);
    expect(Object.values(knifeThrown)).toEqual([0, 0, 0, 0, 0, 0]);
  });

  describe('the view goes along with the hands, a little, never jumps, and is still at the end', () => {
    const still: AnimatorInput = { ...idle, weapon: 'pistol' };
    /** The most the view turned, after `start`, while `input` says what goes on at each moment. */
    const most = (animator: ViewmodelAnimator, seconds: number, input: (sec: number) => AnimatorInput) => {
      let rad = 0;
      let was = { ...animator.headTurn };
      for (let i = 1; i <= Math.round(seconds / dtSec); i++) {
        animator.update(dtSec, input(i * dtSec));
        const now = { ...animator.headTurn };
        for (const angle of ['pitchRad', 'yawRad', 'rollRad'] as const) {
          rad = Math.max(rad, Math.abs(now[angle]));
          expect(Math.abs(now[angle] - was[angle])).toBeLessThan(0.016); // under a degree a frame, and that only when something hits
        }
        was = now;
      }
      return rad;
    };
    const during = (lengthSec: number, at: (progress: number) => Partial<AnimatorInput>) => (weapon: AnimatorInput['weapon']) => (sec: number): AnimatorInput => ({
      ...idle, weapon, ...(sec < lengthSec ? at(sec / lengthSec) : {}),
    });
    const actions: [string, AnimatorInput['weapon'], (weapon: AnimatorInput['weapon']) => (sec: number) => AnimatorInput, ((a: ViewmodelAnimator) => void)?][] = [
      ...(['rifle', 'pistol'] as const).flatMap((gun): [string, AnimatorInput['weapon'], ReturnType<typeof during>, ((a: ViewmodelAnimator) => void)?][] => [
        [`${gun}: reload`, gun, during(2, (reloadProgress) => ({ reloadProgress }))],
        [`${gun}: empty reload`, gun, during(3, (reloadProgress) => ({ reloadProgress, reloadRackShare: 0.2 }))],
        [`${gun}: magazine check`, gun, during(2, (checkProgress) => ({ checkProgress }))],
        [`${gun}: draw`, gun, during(0.5, (drawProgress) => ({ drawProgress }))],
        [`${gun}: put away`, gun, during(0.4, (hideProgress) => ({ hideProgress }))],
        [`${gun}: jam`, gun, during(0, () => ({})), (a) => a.racked(0.1, true)],
        [`${gun}: inspect`, gun, during(0, () => ({})), (a) => a.inspect()],
      ]),
      ['knife: draw', 'knife', during(0.4, (drawProgress) => ({ drawProgress }))],
      ['knife: slash', 'knife', during(0, () => ({})), (a) => a.swung(0)],
      ['knife: slash back', 'knife', during(0, () => ({})), (a) => a.swung(1)],
      ['knife: inspect', 'knife', during(0, () => ({})), (a) => a.inspect()],
      ...(['rifle', 'pistol', 'knife'] as const).flatMap((weapon): [string, AnimatorInput['weapon'], ReturnType<typeof during>][] => [
        [`${weapon}: throw a grenade`, weapon, during(grenadeThrowSec, (progress) => ({ throwSec: progress * grenadeThrowSec }))],
        ...(['vault', 'climb'] as const).map((kind): [string, AnimatorInput['weapon'], ReturnType<typeof during>] => [
          `${weapon}: ${kind}`, weapon, during(0.6, (progress) => ({ ledge: { at: new Vector3(), forward: new Vector3(), up: new Vector3(), kind, sec: progress * 0.6, leftSec: (1 - progress) * 0.6, letGo: false } })),
        ]),
        [`${weapon}: heal`, weapon, during(healAction.lengthSec, (progress) => ({ healSec: progress * healAction.lengthSec }))],
      ]),
    ];
    it.each(actions)('%s', (_name, weapon, input, start) => {
      const animator = new ViewmodelAnimator();
      animator.update(dtSec, { ...idle, weapon });
      start?.(animator);
      const rad = most(animator, 5, input(weapon));
      expect(rad).toBeGreaterThan(0.004);
      expect(rad).toBeLessThan(0.05); // under 3 degrees
      for (const value of Object.values(animator.headTurn)) expect(Math.abs(value)).toBeLessThan(1e-4);
    });

    it('walking moves it less than any of those', () => {
      const rad = most(new ViewmodelAnimator(), 3, () => ({ ...still, speedMps: 4 }));
      expect(rad).toBeGreaterThan(0.001);
      expect(rad).toBeLessThan(0.0045);
    });
  });

  it('a preview plays a reload on its own and then stops', () => {
    const animator = new ViewmodelAnimator();
    animator.update(dtSec, idle);
    animator.playPreview('reload', 1);
    let sawClip = false;
    for (let i = 0; i < 90; i++) {
      animator.update(dtSec, idle);
      if (animator.pose.reloadClip.share > 0.99) sawClip = true;
    }
    expect(sawClip).toBe(true);
    expect(animator.pose.reloadClip.share).toBe(0);
  });

  it('slow motion stretches a preview', () => {
    viewmodelConfig.slowMotionScale = 0.25;
    try {
      const animator = new ViewmodelAnimator();
      animator.update(dtSec, idle);
      animator.playPreview('reload', 1);
      for (let i = 0; i < 60; i++) animator.update(dtSec, idle); // 1 s of real time is only 0.25 s of animation
      animator.update(dtSec, idle);
      expect(animator.pose.reloadClip.share).toBeGreaterThan(0.1); // still in the reload
      expect(animator.pose.reloadClip.timeSec).toBeLessThan(rifleReloadClip.newMagazineSec); // and early in it
    } finally {
      viewmodelConfig.slowMotionScale = viewmodelConfigDefaults.slowMotionScale;
    }
  });

  it('switching weapon clears the kick of the old one', () => {
    const animator = new ViewmodelAnimator();
    animator.fired('rifle');
    animator.update(dtSec, idle);
    animator.update(dtSec, { ...idle, weapon: 'pistol' });
    expect(animator.pose.z).toBe(0);
    expect(animator.pose.slideZ).toBe(0);
  });
});

describe('progress from the rules', () => {
  const events = new EventBus<WeaponEvents>();

  it('a gun reports how far through its reload it is, and 0 when not reloading', () => {
    const gun = new Gun(events, 'rifle', { ...rifleConfig }, true);
    for (let i = 0; i < 10; i++) gun.update(dtSec, { triggerHeld: true, triggerPressed: false, reloadPressed: false, checkRequested: false, canFire: true });
    expect(gun.reloadProgress).toBe(0);
    gun.update(dtSec, { triggerHeld: false, triggerPressed: false, reloadPressed: true, checkRequested: false, canFire: true });
    expect(gun.reloading).toBe(true);
    const steps = Math.round(rifleConfig.reloadTimeSec / dtSec / 2);
    for (let i = 0; i < steps; i++) gun.update(dtSec, { triggerHeld: false, triggerPressed: false, reloadPressed: false, checkRequested: false, canFire: true });
    expect(gun.reloadProgress).toBeGreaterThan(0.4);
    expect(gun.reloadProgress).toBeLessThan(0.65);
    gun.interrupt();
    expect(gun.reloadProgress).toBe(0);
  });

  it('the weapon set reports how far through the draw it is, and 1 when done', () => {
    const set = new WeaponSet(events, new Gun(events, 'rifle', rifleConfig, true), new Gun(events, 'pistol', pistolConfig, false), new Knife(events));
    expect(set.drawProgress).toBe(1);
    set.select('pistol');
    const none = { select: null, wheelSteps: 0, triggerHeld: false, triggerPressed: false, reloadPressed: false, checkRequested: false, canFire: true };
    while (set.current === 'rifle') set.update(dtSec, none);
    expect(set.drawProgress).toBe(0);
    for (let i = 0; i < Math.round(pistolConfig.drawTimeSec / dtSec / 2); i++) set.update(dtSec, none);
    expect(set.drawProgress).toBeGreaterThan(0.3);
    expect(set.drawProgress).toBeLessThan(0.7);
    for (let i = 0; i < 60; i++) set.update(dtSec, none);
    expect(set.drawProgress).toBe(1);
  });
});
