import { type Object3D, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import armsFile from '../src/assets/viewmodel/view-arms.glb?inline';
import grenadeFile from '../src/assets/viewmodel/view-grenade.glb?inline';
import injectorFile from '../src/assets/viewmodel/view-injector.glb?inline';
import knifeFile from '../src/assets/viewmodel/view-knife.glb?inline';
import pistolFile from '../src/assets/viewmodel/view-pistol.glb?inline';
import rifleFile from '../src/assets/viewmodel/view-rifle.glb?inline';
import { hammerOnShot, pistolHammer, pistolJamSteps, pistolMissChance, pistolOwnCheck, pistolOwnInspect, pistolReloads, pressureLastsSec } from '../src/config/pistolClips';
import { pistolConfigDefaults } from '../src/config/pistol';
import { rifleConfigDefaults } from '../src/config/rifle';
import { EventBus } from '../src/core/events';
import type { WeaponEvents } from '../src/weapons/events';
import { Gun, type GunInput } from '../src/weapons/gun';
import { Knife } from '../src/weapons/knife';
import { Pressure } from '../src/weapons/pressure';
import { hammerDeg } from '../src/weapons/viewmodel/timeline';
import { Viewmodel } from '../src/weapons/viewmodel/viewmodel';
import { WeaponSet, type WeaponSetInput } from '../src/weapons/weaponSet';

// The P9's own animations (decision 348): the rules that go with them, and the real hands and gun in them.

const dtSec = 1 / 240;
const coarseSec = 1 / 60; // where nothing is measured
const idle: GunInput = { triggerHeld: false, triggerPressed: false, reloadPressed: false, checkRequested: false, canFire: true };
const shoot: GunInput = { ...idle, triggerHeld: true, triggerPressed: true };
const pressR: GunInput = { ...idle, reloadPressed: true };

/** A P9 whose chance is a list of numbers; the last one stays. */
function setup(...chances: number[]) {
  const events = new EventBus<WeaponEvents>();
  const seen: string[] = [];
  for (const name of ['weapon:jam-cleared', 'weapon:round-thrown-out', 'weapon:reload-started', 'weapon:fired'] as const) events.on(name, () => void seen.push(name.slice(7)));
  const gun = new Gun(events, 'pistol', { ...pistolConfigDefaults, jamFreeRounds: 0, jamChanceFlat: 1 }, false, () => (chances.length > 1 ? chances.shift()! : chances[0]));
  const run = (sec: number, input = idle): void => {
    for (let i = 0; i < Math.round(sec / dtSec); i++) gun.update(dtSec, input);
  };
  const jam = (): void => gun.update(dtSec, shoot);
  /** Presses R until the jam is cleared, each time once the last step has played out, and says how often. */
  const pressesToClear = (): number => {
    let presses = 0;
    while (gun.jammed && presses < 9) {
      presses++;
      gun.update(dtSec, pressR);
      run(1.5);
    }
    return presses;
  };
  return { events, seen, gun, run, jam, pressesToClear };
}

describe('clearing a jam step by step', () => {
  it('one, two and three presses are equally likely, and only the third throws the round out', () => {
    const share = [1 / 3, (2 / 3) * (1 / 2), (2 / 3) * (1 / 2)];
    const [first, second, last] = pistolJamSteps.map((step) => step.clearsChance);
    [first, (1 - first) * second, (1 - first) * (1 - second) * last].forEach((chance, i) => expect(chance).toBeCloseTo(share[i]));

    for (const [presses, chances] of [[1, [0, 0]], [2, [0, 0.99, 0]], [3, [0, 0.99, 0.99, 0.99]]] as const) {
      const { gun, seen, jam, pressesToClear } = setup(...chances);
      const rounds = gun.magazines.totalRounds;
      jam();
      expect(gun.jammed).toBe(true);
      expect(pressesToClear()).toBe(presses);
      expect(seen).toEqual(presses === 3 ? ['round-thrown-out', 'jam-cleared'] : ['jam-cleared']);
      expect(gun.magazines.totalRounds).toBe(presses === 3 ? rounds - 1 : rounds);
    }
  });

  it('a press during a step waits for its end, and only one waits', () => {
    const { gun, run, jam } = setup(0, 0.99);
    jam();
    gun.update(dtSec, pressR);
    run(0.3);
    for (let i = 0; i < 5; i++) gun.update(dtSec, pressR);
    run(pistolJamSteps[0].lengthSec - 0.4);
    expect(gun.jammed).toBe(true);
    run(0.2 + pistolJamSteps[1].lengthSec + 1); // the second plays, and nothing after it
    expect(gun.jammed).toBe(true);
    gun.update(dtSec, pressR);
    run(pistolJamSteps[2].doneSec + 0.02);
    expect(gun.jammed).toBe(false);
  });

  it.each([[1, [0, 0, 0]], [3, [0, 0.99]]] as const)('cleared by press %i, he shoots once both hands are back, and mashing R does not start a reload', (press, chances) => {
    const step = pistolJamSteps[press - 1];
    const { gun, seen, run, jam } = setup(...chances);
    jam();
    for (let i = 1; i < press; i++) {
      gun.update(dtSec, pressR);
      run(1.5);
    }
    gun.magazines.takeRound(); // so a reload would do something
    for (let sec = 0; sec < step.lengthSec - 0.05; sec += dtSec) gun.update(dtSec, pressR);
    expect(gun.jammed).toBe(false);
    expect(seen).not.toContain('reload-started');
    run(0.1);
    gun.update(dtSec, pressR);
    expect(seen).toContain('reload-started');

    const again = setup(...chances);
    again.jam();
    for (let i = 1; i < press; i++) {
      again.gun.update(dtSec, pressR);
      again.run(1.5);
    }
    let sec = 0;
    for (; !again.seen.includes('fired') && !(again.gun.jammed && sec > step.doneSec + 0.05) && sec < 3; sec += dtSec) again.gun.update(dtSec, sec === 0 ? pressR : shoot);
    expect(Math.abs(sec - step.readySec)).toBeLessThan(0.02);
  });

  it('running away in the middle keeps only what was done', () => {
    const { gun, run, jam } = setup(0, 0.99);
    jam();
    gun.update(dtSec, pressR);
    run(pistolJamSteps[0].doneSec - 0.1);
    gun.update(dtSec, { ...idle, canFire: false });
    expect(gun.hammerDown).toBe(true); // not cocked yet
    gun.update(dtSec, pressR);
    run(pistolJamSteps[0].doneSec + 0.05);
    gun.update(dtSec, { ...idle, canFire: false });
    expect(gun.hammerDown).toBe(false); // cocked: the next press is the second step
    expect(gun.jammed).toBe(true);
  });
});

describe('a reload that misses the grip', () => {
  const reload = (gun: Gun, underPressure: boolean): { missed: boolean; sec: number; homeSec: number } => {
    gun.magazines.takeRound();
    const rounds = gun.magazines.magRounds;
    gun.update(dtSec, { ...pressR, underPressure });
    const missed = gun.reloadMissed;
    let [sec, homeSec] = [0, 0];
    for (; gun.reloading; sec += dtSec) {
      gun.update(dtSec, { ...idle, underPressure });
      if (!homeSec && gun.magazines.magRounds !== rounds) homeSec = sec;
    }
    return { missed, sec, homeSec };
  };

  it('only under pressure, never twice running, and it takes 0.2 s longer', () => {
    const { gun } = setup(0); // chance always says yes
    expect(reload(gun, false).missed).toBe(false);
    const missed = reload(gun, true);
    expect(missed.missed).toBe(true);
    expect(Math.abs(missed.sec - pistolReloads.miss.readySec)).toBeLessThan(0.02);
    expect(Math.abs(missed.homeSec - pistolReloads.miss.magazineInSec)).toBeLessThan(0.02);
    expect(reload(gun, true).missed).toBe(false);
    const { gun: lucky } = setup(pistolMissChance);
    expect(reload(lucky, true).missed).toBe(false);
  });

  it('never from empty, and never with the rifle', () => {
    const { gun } = setup(0);
    while (gun.magazines.loadedRounds > 0) gun.magazines.takeRound();
    gun.update(dtSec, { ...pressR, underPressure: true });
    expect(gun.reloading && !gun.reloadMissed).toBe(true);
    const rifle = new Gun(new EventBus<WeaponEvents>(), 'rifle', { ...rifleConfigDefaults }, true, () => 0);
    expect(reload(rifle, true).missed).toBe(false);
  });

  it('pressure: a shot, a near miss, a hit, or an enemy who knows where he is, and a while after', () => {
    const events = new EventBus<WeaponEvents>();
    const pressure = new Pressure(events);
    expect(pressure.on).toBe(false);
    events.emit('weapon:fired', { weapon: 'pistol', heat: 0 });
    pressure.update(pressureLastsSec - 0.1, false);
    expect(pressure.on).toBe(true);
    pressure.update(0.2, false);
    expect(pressure.on).toBe(false);
    pressure.update(0.1, true);
    expect(pressure.on).toBe(true);
    pressure.reset();
    expect(pressure.on).toBe(false);
  });
});

const load = async (file: string) => {
  const bytes = Uint8Array.from(atob(file.slice(file.indexOf(',') + 1)), (char) => char.charCodeAt(0));
  const { scene, animations } = await new GLTFLoader().parseAsync(bytes.buffer, '');
  return { scene, animations };
};

describe('the P9 in the real hands', async () => {
  /** Rook with a P9, played through the rules, with everything measured that could jump. */
  const start = async (jams = false) => {
    const [arms, rifle, pistolModel, knife, grenade, injector] = await Promise.all([armsFile, rifleFile, pistolFile, knifeFile, grenadeFile, injectorFile].map(load));
    const events = new EventBus<WeaponEvents>();
    const view = new Viewmodel(events, { arms, rifle, pistol: pistolModel, knife, grenade, injector });
    const chance = { now: 0.99 };
    const pistol = new Gun(events, 'pistol', { ...pistolConfigDefaults, ...(jams ? { jamFreeRounds: 0, jamChanceFlat: 1 } : {}) }, false, () => chance.now);
    const weapons = new WeaponSet(events, new Gun(events, 'rifle', { ...rifleConfigDefaults }, true, () => 0.99), pistol, new Knife(events));
    const state = { sprinting: false, aim: 0, aiming: false, crouching: false };
    const part = (name: string) => {
      let found: Object3D | undefined;
      view.scene.traverse((object) => { if (object.name === name && !found && shown(object)) found = object; });
      return found!;
    };
    const shown = (object: Object3D | null): boolean => !object || (object.visible && shown(object.parent));
    const step = (input: Partial<WeaponSetInput> = {}, sec = dtSec): void => {
      state.aim = Math.min(Math.max(state.aim + ((state.aiming ? 1 : -1) * sec) / 0.17, 0), 1);
      weapons.update(sec, { select: null, wheelSteps: 0, ...idle, canFire: !state.sprinting, ...input });
      const gun = weapons.gun;
      view.update(sec, {
        weapon: weapons.current, drawProgress: weapons.drawProgress, hideProgress: weapons.hideProgress,
        reloadProgress: gun?.reloading ? gun.reloadProgress : null, reloadRackShare: gun?.reloadRackShare ?? 0, reloadMissed: gun?.reloadMissed ?? false,
        checkProgress: gun?.checking ? gun.checkProgress : null, lockedOpen: gun?.empty ?? false, jammed: gun?.jammed ?? false, hammerDown: gun?.hammerDown ?? false,
        chambered: gun?.magazines.chambered ?? false, magazineRounds: gun?.magazines.magRounds,
        sprinting: state.sprinting, crouching: state.crouching, aimBlend: state.aim * state.aim * (3 - 2 * state.aim), aimProgress: state.aim, speedMps: 0,
      });
    };
    const wait = (sec: number): void => { for (let i = 0; i < Math.round(sec / coarseSec); i++) step({}, coarseSec); };
    step({ select: 'pistol' });
    wait(2.5);
    const names = ['hand_r', 'hand_l', 'index_03_r', 'thumb_03_l'];
    const bones = names.map(part);
    const hammer = part('hammer');
    const measure = () => ({ places: bones.map((bone) => bone.getWorldPosition(new Vector3())), hammerDeg: (hammer.rotation.x * 180) / Math.PI });
    /** The farthest anything moved in one step, and the farthest the hammer turned. */
    const watch = (sec: number, input: (i: number) => Partial<WeaponSetInput> = () => ({})): { movedM: number; turnedDeg: number } => {
      const most = { movedM: 0, turnedDeg: 0 };
      let was = measure();
      for (let i = 0; i < Math.round(sec / dtSec); i++) {
        step(input(i));
        if (weapons.current !== 'pistol') break;
        const now = measure();
        now.places.forEach((place, k) => (most.movedM = Math.max(most.movedM, place.distanceTo(was.places[k]))));
        most.turnedDeg = Math.max(most.turnedDeg, Math.abs(now.hammerDeg - was.hammerDeg));
        was = now;
      }
      return most;
    };
    return { events, view, weapons, pistol, chance, state, step, wait, watch, measure, slide: part('slide') };
  };
  type Hands = Awaited<ReturnType<typeof start>>;
  const [calm, jamming] = await Promise.all([start(), start(true)]); // the tests share them, and leave them at the hold
  const jumpM = 0.06; // in 1/240 s: the fastest hand of the clips and the 0.1 s it takes to break one off stay under it

  const begin: Record<string, (hands: Hands) => void> = {
    'quick reload': ({ pistol, step }) => { pistol.magazines.takeRound(); step({ reloadPressed: true }); },
    'missed reload': ({ pistol, chance, step }) => { pistol.magazines.takeRound(); chance.now = 0; step({ reloadPressed: true, underPressure: true }); chance.now = 0.99; },
    'empty reload': ({ pistol, step, wait }) => { while (pistol.magazines.loadedRounds > 0) pistol.magazines.takeRound(); wait(0.2); step({ reloadPressed: true }); },
    'magazine check': ({ step }) => step({ checkRequested: true }),
    inspect: ({ view, step }) => { view.inspect(); step(); },
    draw: ({ step, wait }) => { step({ select: 'knife' }); wait(1); step({ select: 'pistol' }); wait(0.31); },
  };
  const lengthSec: Record<string, number> = { 'quick reload': 1.8, 'missed reload': 2, 'empty reload': 3.1, 'magazine check': pistolOwnCheck.readySec + 0.3, inspect: pistolOwnInspect.lengthSec, draw: 1.3 };

  it.each(Object.keys(begin))('%s: ends at the hold, and nothing jumps on the way', (name) => {
    const hands = calm;
    hands.pistol.reset();
    hands.wait(1);
    const rest = hands.measure();
    begin[name](hands);
    if (name !== 'draw') hands.measure().places.forEach((place, k) => expect(place.distanceTo(rest.places[k])).toBeLessThan(jumpM)); // its first step
    expect(hands.watch(lengthSec[name] + 0.3).movedM).toBeLessThan(jumpM);
    hands.wait(0.5);
    const end = hands.measure();
    end.places.forEach((place, k) => expect(place.distanceTo(rest.places[k])).toBeLessThan(0.02)); // he breathes
    expect(end.hammerDeg).toBeCloseTo(pistolHammer.cockedDeg, 1);
  });

  const breaks: Record<string, (hands: Hands) => (i: number) => Partial<WeaponSetInput>> = {
    'he sprints': ({ state }) => { state.sprinting = true; return () => ({}); },
    'he aims': ({ state }) => { state.aiming = true; return () => ({}); },
    'he puts it away': () => (i) => (i === 0 ? { select: 'knife' } : {}),
    'he presses R': () => (i) => (i === 0 ? { reloadPressed: true } : {}),
    'he shoots': () => (i) => (i === 0 ? { triggerPressed: true, triggerHeld: true } : {}),
  };
  it.each(Object.keys(begin).flatMap((name) => Object.keys(breaks).map((by) => [name, by])))('%s, and then %s: nothing jumps, whenever it comes', (name, by) => {
    const hands = calm;
    hands.pistol.reset();
    hands.wait(1);
    for (const share of [0.03, 0.2, 0.45, 0.7, 0.93]) {
      begin[name](hands);
      hands.wait(share * lengthSec[name]);
      expect(hands.watch(0.5, breaks[by](hands)).movedM, `at ${share}`).toBeLessThan(jumpM);
      Object.assign(hands.state, { sprinting: false, aiming: false });
      hands.step({ select: 'pistol' });
      hands.wait(4);
      hands.pistol.reset();
      hands.wait(0.5);
    }
  });

  it('the hammer: cocked with a round ready, back under the open slide, down in a jam, cocked by the first press', () => {
    const hands = jamming;
    hands.pistol.reset();
    hands.wait(1);
    const deg = () => hands.measure().hammerDeg;
    expect(deg()).toBeCloseTo(pistolHammer.cockedDeg, 1);
    hands.step({ triggerHeld: true, triggerPressed: true });
    hands.wait(0.2);
    expect(deg()).toBeCloseTo(0, 1);
    hands.step({ reloadPressed: true });
    expect(hands.watch(pistolJamSteps[0].lengthSec + 0.3).turnedDeg).toBeLessThan(15);
    expect(hands.pistol.jammed).toBe(true);
    expect(deg()).toBeCloseTo(pistolHammer.cockedDeg, 1);
    hands.step({ reloadPressed: true });
    expect(hands.watch(pistolJamSteps[1].lengthSec + 0.3).movedM).toBeLessThan(jumpM);
    expect(deg()).toBeCloseTo(pistolHammer.cockedDeg, 1);
    hands.step({ reloadPressed: true });
    expect(hands.watch(pistolJamSteps[2].lengthSec + 0.3).movedM).toBeLessThan(jumpM);
    expect(hands.pistol.jammed).toBe(false);
    expect(deg()).toBeCloseTo(pistolHammer.cockedDeg, 1);
    while (hands.pistol.magazines.loadedRounds > 0) hands.pistol.magazines.takeRound();
    hands.wait(0.2);
    expect(deg()).toBeCloseTo(pistolHammer.slideBackDeg, 1);
  });

  it('a gun put away jammed comes back jammed: hammer down, slide closed', () => {
    const hands = jamming;
    hands.pistol.reset();
    hands.wait(1);
    const closed = hands.slide.position.z;
    hands.step({ triggerHeld: true, triggerPressed: true });
    hands.step({ select: 'knife' });
    hands.wait(1);
    hands.step({ select: 'pistol' });
    hands.wait(0.31);
    for (let i = 0; i < 1.2 / dtSec; i++) {
      hands.step();
      expect(hands.measure().hammerDeg).toBeCloseTo(0, 1);
      expect(hands.slide.position.z).toBeCloseTo(closed, 4);
    }
  });

  it('a shot: the hammer falls at once, the slide throws it back, and it stays cocked', () => {
    expect(hammerDeg(Infinity)).toBe(pistolHammer.cockedDeg);
    expect(hammerDeg(hammerOnShot.fallenSec)).toBe(0);
    expect(hammerDeg(hammerOnShot.thrownBackSec)).toBe(pistolHammer.slideBackDeg);
    expect(hammerDeg(hammerOnShot.cockedSec)).toBe(pistolHammer.cockedDeg);
  });

  it('the view goes along with the inspect a little and is still at the end', () => {
    const hands = calm;
    hands.pistol.reset();
    hands.wait(1);
    hands.view.inspect();
    let most = 0;
    for (let i = 0; i < pistolOwnInspect.lengthSec / dtSec; i++) {
      hands.step();
      most = Math.max(most, Math.abs(hands.view.headTurn.pitchRad), Math.abs(hands.view.headTurn.yawRad), Math.abs(hands.view.headTurn.rollRad));
    }
    expect(most).toBeGreaterThan(0.004);
    expect(most).toBeLessThan(0.05);
    hands.wait(2);
    for (const angle of ['pitchRad', 'yawRad', 'rollRad'] as const) expect(Math.abs(hands.view.headTurn[angle])).toBeLessThan(0.0001);
  });
});
