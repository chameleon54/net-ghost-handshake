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
import { healAction, throwAction } from '../src/config/leftHand';
import { EventBus } from '../src/core/events';
import type { WeaponEvents } from '../src/weapons/events';
import type { AnimatorInput } from '../src/weapons/viewmodel/animator';
import { pathValue } from '../src/weapons/viewmodel/leftHand';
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
