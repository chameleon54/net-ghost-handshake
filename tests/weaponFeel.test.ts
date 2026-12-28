import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { viewmodelConfigDefaults } from '../src/config/viewmodel';
import { weaponFeel, weaponFeelConfigDefaults as feel } from '../src/config/weaponFeel';
import { EventBus } from '../src/core/events';
import { Input } from '../src/core/input';
import { greyboxRoom } from '../src/data/greyboxRoom';
import { buildGreybox } from '../src/level/greybox';
import { type BodyMotion, Player } from '../src/player/player';
import { MuzzleLight } from '../src/fx/muzzleLight';
import type { GunId, WeaponEvents, WeaponId } from '../src/weapons/events';
import { ViewmodelAnimator } from '../src/weapons/viewmodel/animator';
import { Kick } from '../src/weapons/viewmodel/kick';
import { MuzzleFlash } from '../src/weapons/viewmodel/muzzleFlash';
import { Spring } from '../src/weapons/viewmodel/spring';
import { Weight } from '../src/weapons/viewmodel/weight';

// How the guns fire (decision 345) and trail behind Rook's movement (346), and the switches back to how it was.

const dtSec = 1 / 60;
const heldInput = (weapon: GunId) => ({ weapon, slideLocked: false, sprinting: false, drawProgress: 1, reloadProgress: null, onGround: false, horizontalSpeedMps: 0 });
const middling = () => 0.5; // a shot of the usual strength, straight up
const rest = { x: 0, y: 0, z: 0, pitchRad: 0, yawRad: 0, rollRad: 0 };
const allNew = () => void Object.assign(weaponFeel, { firing: 'new', movement: 'new' });
beforeEach(allNew);
afterEach(allNew);

/** Where the gun is each step: `shots` shots, `everySteps` apart, then `restSteps` more. */
function fire(gun: GunId, { shots = 1, everySteps = 5, restSteps = 90, aimBlend = 0, random = middling as () => number, stepSec = dtSec } = {}) {
  const kick = new Kick(random);
  const path: (typeof rest)[] = [];
  for (let i = 0; i < shots * everySteps + restSteps; i++) {
    if (i % everySteps === 0 && i / everySteps < shots) kick.fired(gun, aimBlend);
    const at = { ...rest };
    kick.update(stepSec, aimBlend, at);
    path.push(at);
  }
  return path;
}
const highest = (path: (typeof rest)[]) => Math.max(...path.map((at) => at.pitchRad));

describe('a pistol shot', () => {
  const path = fire('pistol', { stepSec: 1 / 600, restSteps: 900 });
  const peakSec = (part: 'z' | 'pitchRad') => path.findIndex((at) => at[part] === Math.max(...path.map((p) => p[part]))) / 600;
  const at = (sec: number) => path[Math.round(sec * 600)];

  it('slams back first, then the muzzle is at its highest', () => {
    expect(peakSec('z')).toBeGreaterThan(0.015);
    expect(peakSec('z')).toBeLessThan(0.045);
    expect(peakSec('pitchRad')).toBeGreaterThan(0.05);
    expect(peakSec('pitchRad')).toBeLessThan(0.1);
  });

  it('is forward again while the muzzle still hangs up there, then dips a little under the hold and rests', () => {
    expect(at(0.1).z).toBeLessThan(feel.pistolPushM * 0.1);
    expect(at(0.1).pitchRad).toBeGreaterThan(highest(path) * 0.5);
    const lowest = Math.min(...path.map((p) => p.pitchRad));
    expect(lowest).toBeLessThan(0);
    expect(lowest).toBeGreaterThan(-feel.pistolRiseRad * 0.15);
    expect(Math.abs(at(0.9).pitchRad)).toBeLessThan(0.01);
  });
});

describe('a spray', () => {
  it('lifts the rifle more than one shot does, up to a limit', () => {
    const one = highest(fire('rifle'));
    const short = highest(fire('rifle', { shots: 8 }));
    expect(short).toBeGreaterThan(one * 1.3);
    expect(highest(fire('rifle', { shots: 60, random: () => 1 }))).toBeLessThanOrEqual(feel.rifleRiseRad * feel.rifleBuildUp * 1.05);
  });

  it('is never the same shot twice, and turns the gun less while aiming', () => {
    let n = 0;
    const path = fire('rifle', { shots: 6, random: () => [0.1, 0.9, 0.4, 0.7, 0.2][n++ % 5] });
    const shots = [0, 1, 2, 3].map((i) => path[i * 5 + 2].yawRad);
    expect(new Set(shots.map((v) => v.toFixed(5))).size).toBe(4);
    expect(highest(fire('rifle', { shots: 8, aimBlend: 1 }))).toBeLessThan(highest(fire('rifle', { shots: 8 })) * 0.4);
  });

  it('leaves nothing behind', () => {
    const last = fire('rifle', { shots: 20, restSteps: 240, random: () => 0.8 }).at(-1)!;
    for (const value of Object.values(last)) expect(Math.abs(value)).toBeLessThan(1e-9);
  });
});

describe('the switch', () => {

  it("'before' moves the guns exactly as they did", () => {
    weaponFeel.firing = 'before';
    const animator = new ViewmodelAnimator();
    const back = new Spring(viewmodelConfigDefaults.kickFrequencyHz, viewmodelConfigDefaults.kickDampingRatio);
    const up = new Spring(viewmodelConfigDefaults.kickFrequencyHz, viewmodelConfigDefaults.kickDampingRatio);
    animator.update(dtSec, heldInput('pistol'));
    animator.fired('pistol');
    animator.clicked();
    back.impulse(viewmodelConfigDefaults.pistolKickBackM);
    up.impulse(viewmodelConfigDefaults.pistolKickUpRad);
    for (let i = 0; i < 40; i++) {
      animator.update(dtSec, heldInput('pistol'));
      back.update(dtSec);
      up.update(dtSec);
      expect(animator.pose.z).toBe(back.value);
      expect(animator.pose.pitchRad).toBe(up.value);
      expect(animator.pose.yawRad).toBe(0);
      expect(animator.pose.rollRad).toBe(0);
    }
  });

  it('an empty click twitches the gun, and a kick does not follow him to the other weapon', () => {
    const animator = new ViewmodelAnimator(() => 1);
    animator.update(dtSec, heldInput('pistol'));
    animator.clicked();
    let most = 0;
    for (let i = 0; i < 10; i++) {
      animator.update(dtSec, heldInput('pistol'));
      most = Math.max(most, Math.abs(animator.pose.pitchRad));
    }
    expect(most).toBeGreaterThan(0.005);
    animator.fired('pistol');
    animator.update(dtSec, heldInput('pistol'));
    expect(animator.pose.z).toBeGreaterThan(0.01);
    animator.update(dtSec, heldInput('rifle'));
    expect(animator.pose.z).toBe(0);
    expect(animator.pose.rollRad).toBe(0);
  });

  it('the suppressed pistol no longer lights the room; before, it did', () => {
    const events = new EventBus<WeaponEvents>();
    const scene = new THREE.Scene();
    const roomLight = new MuzzleLight(scene, events, new THREE.PerspectiveCamera());
    const light = scene.children.find((child): child is THREE.PointLight => child instanceof THREE.PointLight)!;
    const shoot = (weapon: GunId) => {
      events.emit('weapon:fired', { weapon } as WeaponEvents['weapon:fired']);
      roomLight.update(0.01);
      return light.intensity;
    };
    expect(shoot('pistol')).toBe(0);
    weaponFeel.firing = 'before';
    expect(shoot('pistol')).toBeGreaterThan(0);
  });
});

describe('what a shot shows at the muzzle', () => {
  const muzzles = { rifle: new THREE.Vector3(0, 0, -1), pistol: new THREE.Vector3(0, 0, -0.6) };
  const made = () => {
    const flash = new MuzzleFlash(new THREE.Scene());
    return { flash, step: (sec: number, held: WeaponId = 'rifle') => flash.update(sec, muzzles, 0, held) };
  };

  it("the rifle's flash shows for one frame at least, goes out, and goes with the gun", () => {
    const { flash, step } = made();
    step(dtSec);
    expect(flash.group.visible).toBe(false);
    flash.fired('rifle');
    step(0.2); // a very slow screen
    expect(flash.group.visible).toBe(true);
    expect(flash.light.intensity).toBeCloseTo(feel.flashLightCandela);
    step(0.2);
    expect(flash.group.visible).toBe(false);
    expect(flash.light.intensity).toBe(0);
    flash.fired('rifle');
    step(dtSec, 'knife');
    expect(flash.group.visible).toBe(false);
  });

  it('the pistol gives a puff that thins out, and no flash', () => {
    const { flash, step } = made();
    flash.fired('pistol');
    step(dtSec, 'pistol');
    expect(flash.puff.visible).toBe(true);
    expect(flash.group.visible).toBe(false);
    expect(flash.light.intensity).toBe(0);
    for (let i = 0; i < 60; i++) step(dtSec, 'pistol');
    expect(flash.puff.visible).toBe(false);
  });
});

describe('the weapon has weight', () => {
  const standing: BodyMotion = { rightMps: 0, forwardMps: 0, fallMps: 0, sliding: false, leanShare: 0 };
  /** Where the weapon is after each step of moving like that. */
  const move = (weight: Weight, body: Partial<BodyMotion>, sec: number, aimBlend = 0) =>
    Array.from({ length: Math.round(sec / dtSec) }, () => {
      const at = { ...rest };
      weight.update(dtSec, { ...standing, ...body }, aimBlend, at);
      return at;
    });

  it('trails behind a strafe and tips into it, the same to both sides, and swings past the hold when he stops', () => {
    const weight = new Weight();
    const right = move(weight, { rightMps: 4 }, 1.5).at(-1)!;
    expect(right.x).toBeCloseTo(-feel.strafeTrailM, 3);
    expect(right.rollRad).toBeCloseTo(-feel.strafeRollRad, 3);
    const stop = move(weight, {}, 2);
    expect(Math.max(...stop.map((at) => at.x))).toBeGreaterThan(feel.strafeTrailM * 0.05);
    expect(stop.at(-1)).toEqual(rest);
    const left = move(new Weight(), { rightMps: -4 }, 1.5).at(-1)!;
    expect(left.x).toBeCloseTo(-right.x, 5);
    expect(left.rollRad).toBeCloseTo(-right.rollRad, 5);
  });

  it('never jumps: every change is spread over frames, also into and out of a slide', () => {
    const weight = new Weight();
    const path = [...move(weight, { forwardMps: 6 }, 0.5), ...move(weight, { sliding: true, forwardMps: 8 }, 0.7), ...move(weight, {}, 1)];
    expect(path[70].rollRad).toBeCloseTo(feel.slideRollRad, 1);
    for (let i = 1; i < path.length; i++) expect(Math.abs(path[i].rollRad - path[i - 1].rollRad)).toBeLessThan(feel.slideRollRad * 0.25);
  });

  it('floats up in a fall and dips on landing, more after a harder one, up to a limit', () => {
    const dip = (speedMps: number) => {
      const weight = new Weight();
      weight.landed(speedMps);
      return -Math.min(...move(weight, {}, 0.5).map((at) => at.y));
    };
    expect(move(new Weight(), { fallMps: 9 }, 0.3).at(-1)!.y).toBeGreaterThan(0);
    expect(dip(9)).toBeGreaterThan(dip(3) * 2);
    expect(dip(9)).toBeCloseTo(feel.landDipM, 2);
    expect(dip(40)).toBeCloseTo(dip(9));
  });

  it('is nearly gone while aiming', () => {
    const body = { rightMps: 4, forwardMps: 4, leanShare: 1 };
    const hip = move(new Weight(), body, 1).at(-1)!;
    const aimed = move(new Weight(), body, 1, 1).at(-1)!;
    for (const part of ['x', 'z', 'yawRad', 'rollRad'] as const) expect(Math.abs(aimed[part])).toBeLessThanOrEqual(Math.abs(hip[part]) * 0.101);
  });

  it("'before' leaves the weapon where it was", () => {
    const at = (movement: 'new' | 'before') => {
      weaponFeel.movement = movement;
      const animator = new ViewmodelAnimator();
      animator.landed(9);
      for (let i = 0; i < 10; i++) animator.update(dtSec, { ...heldInput('rifle'), body: { ...standing, rightMps: 4, sliding: true } });
      const { x, y, z, pitchRad, yawRad, rollRad } = animator.pose;
      return { x, y, z, pitchRad, yawRad, rollRad };
    };
    expect(at('before')).toEqual(rest);
    expect(at('new').rollRad).toBeGreaterThan(0.1);
  });

  it('knows which way is right, whichever way he faces', () => {
    const { collision } = buildGreybox(greyboxRoom);
    for (const yawRad of [0, 1.2, 3]) {
      const player = new Player(collision, { xM: 2, zM: 5, yawRad });
      const input = new Input();
      input.enabled = true;
      input.keyDown('KeyD');
      for (let i = 0; i < 12; i++) player.fixedUpdate(dtSec, input);
      const body = player.motion({ ...standing });
      expect(body.rightMps).toBeGreaterThan(2);
      expect(Math.abs(body.forwardMps)).toBeLessThan(0.01);
      expect(body.fallMps).toBe(0);
    }
  });
});
