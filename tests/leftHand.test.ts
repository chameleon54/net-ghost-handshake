import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import armsFile from '../src/assets/viewmodel/view-arms.glb?inline';
import grenadeFile from '../src/assets/viewmodel/view-grenade.glb?inline';
import injectorFile from '../src/assets/viewmodel/view-injector.glb?inline';
import knifeFile from '../src/assets/viewmodel/view-knife.glb?inline';
import pistolFile from '../src/assets/viewmodel/view-pistol.glb?inline';
import rifleFile from '../src/assets/viewmodel/view-rifle.glb?inline';
import { grenadeThrow } from '../src/config/hands';
import { healAction, ledgeHand, throwAction } from '../src/config/leftHand';
import { EventBus } from '../src/core/events';
import type { WeaponEvents } from '../src/weapons/events';
import type { AnimatorInput } from '../src/weapons/viewmodel/animator';
import { type LedgeInView, ledgeInView, pathValue, withinReach } from '../src/weapons/viewmodel/leftHand';
import { grenadeLook, type ViewFile } from '../src/weapons/viewmodel/models';
import { Viewmodel } from '../src/weapons/viewmodel/viewmodel';

// The left hand throwing a grenade and using a heal (7c.6), with the real models.

const dtSec = 1 / 60;
const load = async (file: string): Promise<ViewFile> => {
  const { buffer } = Uint8Array.from(atob(file.split(',')[1]), (c) => c.charCodeAt(0));
  const { scene, animations } = await new GLTFLoader().parseAsync(buffer, '');
  return { scene, animations };
};

describe('the path of the hand', () => {
  it('passes its keys, never swings past them, and stands still between two that are the same', () => {
    const [times, values] = [[0, 0.1, 0.3, 0.5, 0.6], [0, 1, 1, -2, 0]];
    times.forEach((sec, i) => expect(pathValue(times, values, sec)).toBeCloseTo(values[i]));
    for (let sec = 0.1; sec <= 0.3; sec += 0.01) expect(pathValue(times, values, sec)).toBeCloseTo(1);
    for (let sec = -0.1; sec < 0.7; sec += 0.01) {
      expect(pathValue(times, values, sec)).toBeLessThanOrEqual(1 + 1e-9);
      expect(pathValue(times, values, sec)).toBeGreaterThanOrEqual(-2 - 1e-9);
    }
  });
});

describe('the edge of a ledge as the hand sees it', () => {
  const nothing = (): LedgeInView => ({ at: new THREE.Vector3(), forward: new THREE.Vector3(), up: new THREE.Vector3(), kind: 'vault', sec: 0, leftSec: 0, letGo: false });
  const camera = new THREE.PerspectiveCamera(90, 16 / 9);
  camera.position.set(3, 1.6, 2);
  camera.rotation.set(-0.5, 0.4, 0, 'YXZ');
  const weaponCamera = new THREE.PerspectiveCamera(60, 16 / 9);
  const [forward, at] = [{ x: 0, z: -1 }, { x: 2.7, y: 1.1, z: 1.1 }];

  it("within reach and in the picture, the hand is at the edge's own place on the screen, though the weapon's view is narrower", () => {
    const seen = ledgeInView({ at, forward, kind: 'climb', sec: 0, leftSec: 1 }, camera, weaponCamera.fov, nothing())!;
    const real = new THREE.Vector3(at.x, at.y + ledgeHand.liftM, at.z).project(camera);
    const hand = withinReach(seen.at, 0);
    expect(hand.length()).toBeLessThanOrEqual(ledgeHand.farthestM + 1e-9);
    hand.project(weaponCamera);
    expect(hand.x).toBeCloseTo(real.x);
    expect(hand.y).toBeCloseTo(real.y);
  });

  it('he turns away or looks up: the hand lets go, and stays off until the next move; looking down it holds on', () => {
    const out = nothing();
    const holds = (turnDeg: number, upDeg: number, sec: number) => {
      const eyes = new THREE.PerspectiveCamera(90, 16 / 9);
      eyes.rotation.set(THREE.MathUtils.degToRad(upDeg), THREE.MathUtils.degToRad(turnDeg), 0, 'YXZ');
      return ledgeInView({ at, forward, kind: 'climb', sec, leftSec: 1 - sec }, eyes, weaponCamera.fov, out) !== null;
    };
    expect([holds(0, 0, 0), holds(30, -85, 0.1), holds(-40, 20, 0.2)]).toEqual([true, true, true]);
    for (const [turnDeg, upDeg] of [[60, 0], [-60, -85], [180, 0], [0, 40]]) {
      expect(holds(turnDeg, upDeg, 0.3), `${turnDeg}, ${upDeg}`).toBe(false);
      expect(holds(0, 0, 0.4)).toBe(false);
      expect(holds(0, 0, 0)).toBe(true);
    }
  });

  it('an edge under the picture, or behind him: the hand is at the rim first, and out of the picture once he is past', () => {
    for (const under of [new THREE.Vector3(-0.2, -0.7, -0.3), new THREE.Vector3(-0.2, -0.7, 0.2)]) {
      expect(withinReach(under.clone(), ledgeHand.reachSec).project(weaponCamera).y).toBeGreaterThan(-1);
      expect(withinReach(under.clone(), 0.5).project(weaponCamera).y).toBeLessThan(-1);
    }
  });
});

describe('the left hand by itself', async () => {
  const [arms, rifle, pistol, knife, grenade, injector] = await Promise.all([armsFile, rifleFile, pistolFile, knifeFile, grenadeFile, injectorFile].map(load));
  const view = new Viewmodel(new EventBus<WeaponEvents>(), { arms, rifle, pistol, knife, grenade, injector });
  const seen = (name: string) => {
    const shown: THREE.Object3D[] = [];
    view.scene.traverseVisible((object) => object.name === name && shown.push(object));
    return shown;
  };
  /** The left hand of the weapon that shows, in eye space. */
  const hand = () => {
    view.scene.updateMatrixWorld(true);
    return seen('hand_l')[0].getWorldPosition(new THREE.Vector3());
  };

  const actions = [['throwSec', throwAction], ['healSec', healAction]] as const;
  const cases = (['rifle', 'pistol', 'knife'] as const).flatMap((weapon) => actions.map(([clock, action]) => ({ weapon, clock, action })));
  it.each(cases)('$weapon, $clock: it leaves the weapon, does not jump, and is back on it at the end', ({ weapon, clock, action }) => {
    const idle: AnimatorInput = { weapon, drawProgress: 1, reloadProgress: null, sprinting: false };
    for (let i = 0; i < 60; i++) view.update(dtSec, idle);
    const start = hand();
    let was = start;
    let farthestM = 0;
    for (let sec = 0; sec < action.lengthSec; sec += dtSec) {
      view.update(dtSec, { ...idle, [clock]: sec });
      const now = hand();
      expect(now.distanceTo(was), `at ${sec.toFixed(2)}`).toBeLessThan(0.14); // the whip of the throw is the fastest: 8 m/s
      farthestM = Math.max(farthestM, now.distanceTo(start));
      was = now;
    }
    expect(farthestM).toBeGreaterThan(0.15);
    view.update(dtSec, idle);
    expect(hand().distanceTo(was)).toBeLessThan(0.03);
    for (let i = 0; i < 60; i++) view.update(dtSec, idle);
    expect(hand().distanceTo(start)).toBeLessThan(0.02); // he breathes
  });

  // How long the moves take: vaults from a sprint and from standing, a tall climb. `offSec`: a restart takes it away in the middle.
  const moves = (['rifle', 'pistol', 'knife'] as const).flatMap((weapon) =>
    ([['vault', 0.3, null], ['vault', 0.6, null], ['climb', 0.7, null], ['climb', 0.7, 0.2]] as const).map(([kind, lengthSec, offSec]) => ({ weapon, kind, lengthSec, offSec })));
  it.each(moves)('$weapon, $kind of $lengthSec s (broken off: $offSec): onto the edge, no jump, and back on the weapon', ({ weapon, kind, lengthSec, offSec }) => {
    const idle: AnimatorInput = { weapon, drawProgress: 1, reloadProgress: null, sprinting: false };
    for (let i = 0; i < 60; i++) view.update(dtSec, idle);
    const start = hand();
    let was = start;
    let farthestM = 0;
    const step = (input: AnimatorInput) => {
      view.update(dtSec, input);
      const now = hand();
      expect(now.distanceTo(was)).toBeLessThan(0.14);
      farthestM = Math.max(farthestM, now.distanceTo(start));
      was = now;
    };
    for (let sec = 0; sec < (offSec ?? lengthSec); sec += dtSec) {
      const at = new THREE.Vector3(-0.2, -0.3, -0.6 + sec); // he moves past it
      step({ ...idle, ledge: { at, forward: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0), kind, sec, leftSec: lengthSec - sec, letGo: false } });
    }
    expect(farthestM).toBeGreaterThan(0.12);
    if (offSec === null) expect(was.distanceTo(start)).toBeLessThan(0.08); // the weapon itself still settles
    for (let i = 0; i < 60; i++) step(idle);
    expect(was.distanceTo(start)).toBeLessThan(0.02);
  });

  it('the grenade is in the hand until it is thrown; cooking takes its lever, and it trembles', () => {
    const idle: AnimatorInput = { weapon: 'rifle', drawProgress: 1, reloadProgress: null, sprinting: false };
    const { windupSec, throwSec } = grenadeThrow;
    for (let sec = 0; sec < windupSec; sec += dtSec) view.update(dtSec, { ...idle, throwSec: sec });
    expect(['body', 'lever', 'pin'].map((name) => seen(name).length > 0)).toEqual([true, true, true]); // the pin is falling
    const places: THREE.Vector3[] = [];
    for (let i = 0; i < 60; i++) {
      view.update(dtSec, { ...idle, throwSec: windupSec, cookShare: 0.9 });
      places.push(hand());
    }
    expect([seen('lever').length, seen('pin').length]).toEqual([0, 0]); // both flew off and are gone
    expect(places[59].distanceTo(places[56])).toBeGreaterThan(1e-4);
    const before = seen('body').length;
    view.update(dtSec, { ...idle, throwSec: windupSec + throwSec });
    expect(seen('body').length).toBe(before - 1);
    view.update(dtSec, idle);
  });

  it('in the air it has no pin and no lever, on the floor it has', () => {
    expect(grenadeLook(grenade, false).children.map(({ name }) => name)).toEqual(['body']);
    expect(grenadeLook(grenade, true).children).toHaveLength(3);
  });
});
