import { describe, expect, it } from 'vitest';
import { InstancedMesh, Matrix4, Mesh, PlaneGeometry, Scene, Vector3, type BufferAttribute, type SpotLight, Group, BufferGeometry } from 'three';
import { electricBoxes, fixtureConfig, fixtureKinds, poolLamps } from '../src/config/fixtures';
import { lightingConfig } from '../src/config/lighting';
import { EventBus } from '../src/core/events';
import { chamberLevel } from '../src/data/chamber';
import { ElectricFx } from '../src/fx/electricFx';
import { distanceToBoxM } from '../src/level/boxShape';
import { buildGreybox } from '../src/level/greybox';
import type { LevelBox, LevelDressing } from '../src/level/levelData';
import { Lighting } from '../src/level/lighting';
import { drawDressing, type LoadedModel } from '../src/level/models';
import { buildCodeModel } from '../src/life/codeModels';
import { Fixtures, fixtureTarget, litWhileDying } from '../src/life/fixtures';
import { Life, turningSec } from '../src/life/life';
import { lampsOver, LightPools } from '../src/life/markings';
import type { WeaponEvents } from '../src/weapons/events';

// 5.8 part A (decisions 330 and 331): lamps and electrics break, and the light goes with them.

const codeModels = new Map<string, LoadedModel>(Object.keys(fixtureKinds).filter((name) => name.startsWith('code:')).map((name) => [name, buildCodeModel(name)]));
const lamp: LevelDressing = { id: 'lamp', model: 'code:pendant-light', xM: 0, yM: 3, zM: 0, yawDeg: 90, scale: 1 };
const fan: LevelDressing = { id: 'fan', model: 'code:fan-wall', xM: 3, yM: 2, zM: 0, yawDeg: 0, scale: 1 };
const rack: LevelBox = { id: 'rack', label: 'rack', kind: 'prop', xM: 0, zM: -4, widthM: 2, depthM: 0.6, heightM: 2, material: 'rack-front' };
const wall: LevelBox = { id: 'wall', label: 'wall', kind: 'wall', xM: 4, zM: 3, widthM: 4, depthM: 0.3, heightM: 6 };

function setUp(dressing: LevelDressing[], boxes: LevelBox[] = [rack, wall]) {
  const events = new EventBus<WeaponEvents>();
  const fixtures = new Fixtures(events, dressing, boxes, codeModels, buildGreybox(boxes).collision);
  const broke: number[] = [];
  events.on('fixture:broken', ({ index }) => broke.push(index));
  const burnt: Vector3[] = [];
  events.on('electrics:hit', ({ position }) => burnt.push(position.clone()));
  const shoot = (from: [number, number, number], to: [number, number, number], normal = new Vector3(0, 0, 1)) =>
    events.emit('shot:landed', { muzzle: new Vector3(...from), end: new Vector3(...to), hit: true, normal, shooter: 'enemy' });
  return { events, fixtures, broke, burnt, shoot };
}

describe('fixtures that break (5.8)', () => {
  it('a bullet through a lamp breaks it once, whoever fired; one that stops short or passes beside it does not', () => {
    const { fixtures, broke, shoot } = setUp([lamp]);
    shoot([0, 1.5, 3], [0, 2, 2]); // stops short
    shoot([1, 1.5, 3], [1, 6, -6]); // past its side: it is turned 90 degrees, so it is long along z
    expect(broke).toEqual([]);
    shoot([0, 1, 2], [0, 5.02, -2]); // through its middle
    shoot([0, 1, 2], [0, 5.02, -2]);
    expect(broke).toEqual([0]);
    expect([...fixtures.broken]).toEqual([0]);
    fixtures.reset();
    shoot([0, 1, 2], [0, 5.02, -2]);
    expect(broke).toEqual([0, 0]);
  });

  it('a strip is hit at its tube, not at its cables; a work lamp at its bulb, not its arm; a beacon at its lamp, not in its beam', () => {
    const height = (name: string) => fixtureTarget(codeModels.get(name)!, 1)!.getSize(new Vector3());
    expect(height('code:pendant-light').y).toBeLessThan(0.2);
    expect(height('code:bench-lamp').y).toBeLessThan(0.2);
    expect(height('code:beacon').x).toBeLessThan(0.4);
  });

  it('a shot lamp flickers at most 3 times in any second, then stays dark; one that blinks anyway goes out at once', () => {
    const { events, fixtures, shoot } = setUp([lamp, { ...lamp, id: 'faulty', model: 'code:pendant-light-flicker', xM: 5 }]);
    const lit: [number, boolean][] = [];
    events.on('fixture:lit', ({ index, lit: on }) => lit.push([index, on]));
    shoot([5, 1, 2], [5, 5.02, -2]);
    shoot([0, 1, 2], [0, 5.02, -2]);
    expect([...fixtures.dark].sort()).toEqual([0, 1]);
    for (let i = 0; i < 180; i++) fixtures.update(1 / 60);
    expect(lit.filter(([index]) => index === 1)).toEqual([[1, false]]);
    const steady = lit.filter(([index]) => index === 0).map(([, on]) => on);
    expect(steady.length).toBeGreaterThan(3);
    expect(steady.at(-1)).toBe(false);
    const goesDark = [0, ...fixtureConfig.dyingFlickerSec.filter((_, i) => i % 2 === 1)];
    expect(litWhileDying(60)).toBe(false);
    for (const at of goesDark) expect(goesDark.filter((t) => t >= at && t < at + 1).length).toBeLessThanOrEqual(3);
    fixtures.reset();
    expect(fixtures.dark.size).toBe(0);
    expect(lit.slice(-2).every(([, on]) => on)).toBe(true);
  });

  it('a blast breaks what it can see in its radius', () => {
    const { events, broke } = setUp([lamp, fan, { ...fan, id: 'far', xM: 40 }]);
    events.emit('grenade:exploded', { position: new Vector3(3, 0.1, 4.5), radiusM: 5 }); // behind the wall
    expect(broke).toEqual([]);
    events.emit('grenade:exploded', { position: new Vector3(2, 0.1, 1), radiusM: 5 });
    expect(broke).toEqual([0, 1]);
  });

  it('a hit rack burns where it was hit, never over its edge, each time; another box does not', () => {
    const { burnt, shoot } = setUp([]);
    shoot([0, 1, 3], [0.99, 1.98, -3.7]);
    shoot([0, 1, 0], [4, 1, 2.85], new Vector3(0, 0, -1));
    expect(burnt).toHaveLength(1);
    expect(burnt[0].x).toBeCloseTo(1 - fixtureConfig.burnWidthM / 2);
    expect(burnt[0].y).toBeCloseTo(2 - fixtureConfig.burnHeightM / 2);
    expect(burnt[0].z).toBeCloseTo(-3.7);
  });

  it('a blast burns the side of a rack that faces it', () => {
    const { events, burnt } = setUp([]);
    events.emit('grenade:exploded', { position: new Vector3(0, 0.1, -2), radiusM: 5 });
    expect(burnt).toHaveLength(1);
    expect(distanceToBoxM(rack, burnt[0].x, burnt[0].y, burnt[0].z)).toBe(0);
    expect(burnt[0].z).toBeCloseTo(-3.7);
  });

  it('goes dark alone: its copy, its real light; a fan runs down; a restart mends all', () => {
    const other = { ...lamp, id: 'other', xM: 8 };
    const work = { ...lamp, id: 'work', model: 'code:bench-lamp' };
    const dressing = [lamp, other, work, fan];
    const drawing = drawDressing(dressing, codeModels);
    const life = new Life(dressing, drawing, codeModels);
    const scene = new Scene();
    const lighting = new Lighting(scene, new Group(), dressing, codeModels);
    const light = scene.children.find((child) => (child as SpotLight).isSpotLight) as SpotLight;
    const lights = scene.children.length;
    const brightness = (index: number) => drawing.slots[index]!.meshes.flatMap((mesh) => (mesh.instanceColor ? [mesh.instanceColor.getX(drawing.slots[index]!.index)] : []));
    const blades = () => {
      const at = new Matrix4();
      (drawing.slots[3]!.meshes[2] as InstancedMesh).getMatrixAt(0, at);
      return at.elements.slice();
    };
    life.break(3);
    for (const piece of [0, 2, 3]) life.light(piece, false);
    lighting.showDark(new Set([0, 2, 3]));
    expect(brightness(0)[0]).toBeCloseTo(fixtureConfig.deadBrightness);
    expect(brightness(1)).toEqual([1]);
    expect(light.intensity).toBe(0);
    expect(scene.children).toHaveLength(lights); // never a light more or less while playing
    life.update(20);
    const still = blades();
    life.update(0.1);
    blades().forEach((value, i) => expect(value).toBeCloseTo(still[i], 5));
    life.mend();
    for (const piece of [0, 2, 3]) life.light(piece, true);
    lighting.showDark(new Set());
    expect(brightness(0)).toEqual([1]);
    expect(light.intensity).toBe(lightingConfig.work.candela);
    life.update(0.1);
    expect(blades()).not.toEqual(still);
  });

  it('slows to a stop without a jump', () => {
    expect(turningSec(5, null)).toBe(5);
    expect(turningSec(5, 5)).toBe(5);
    expect(turningSec(5.01, 5)).toBeCloseTo(5.01, 3);
    expect(turningSec(60, 5)).toBeCloseTo(5 + fixtureConfig.runDownSec);
  });

  it('a painted pool dims with the share of its lamps that are broken', () => {
    const strip = (id: string, xM: number): LevelDressing => ({ id, model: 'code:cool-strip', xM, yM: 6.7, zM: 0, yawDeg: 0, scale: 1 });
    const mesh = new Mesh(new BufferGeometry().copy(new PlaneGeometry()));
    mesh.geometry.setAttribute('color', mesh.geometry.getAttribute('position').clone());
    mesh.userData.marking = 'cool-pool';
    const pools = new LightPools([{ id: 'pool', kind: 'cool-pool', xM: 0, yM: 4.5, zM: 0, widthM: 8, depthM: 2, yawDeg: 0 }], [strip('a', -2), strip('b', 2), strip('elsewhere', 9)], [mesh]);
    const colour = () => (mesh.geometry.getAttribute('color') as BufferAttribute).getX(0);
    pools.showDark(new Set([0]));
    expect(colour()).toBeCloseTo(0.5);
    pools.showDark(new Set([0, 1]));
    expect(colour()).toBe(0);
    pools.showDark(new Set());
    expect(colour()).toBe(1);
  });

  it('sparks at the hit and a few times after, then stops', () => {
    const events = new EventBus<WeaponEvents>();
    const fx = new ElectricFx(new Scene(), events, () => 0.99);
    let again = 0;
    events.on('electrics:sparked', () => again++);
    events.emit('electrics:hit', { position: new Vector3(), normal: new Vector3(0, 0, 1) });
    for (let i = 0; i < 600; i++) fx.update(1 / 60);
    expect(again).toBe(fixtureConfig.afterSparks);
  });
});

describe('the chamber’s fixtures', () => {
  const { dressing, markings, boxes } = chamberLevel;

  it('has lamps, fans, cameras, status lights and racks that break', () => {
    const kinds = new Set(dressing.map(({ model }) => fixtureKinds[model]).filter(Boolean));
    expect(kinds).toEqual(new Set(['lamp', 'electric', 'fan', 'camera']));
    for (const name of electricBoxes) expect(boxes.some(({ material, model }) => material === name || model === name), name).toBe(true);
  });

  it('keeps the light well and the emergency lights whatever is shot, so there is light to fight in', () => {
    for (const name of ['code:light-well', 'code:emergency-light']) {
      expect(dressing.some(({ model }) => model === name)).toBe(true);
      expect(fixtureKinds[name]).toBeUndefined();
    }
  });

  it('every painted pool of light has a lamp that feeds it, and every such lamp a pool', () => {
    const pools = markings.filter(({ kind }) => poolLamps[kind]);
    expect(pools.length).toBeGreaterThan(10);
    const feeding = new Set(pools.flatMap((pool) => {
      const lamps = lampsOver(pool, dressing);
      expect(lamps.length, pool.id).toBeGreaterThan(0);
      return lamps;
    }));
    dressing.forEach(({ id, model }, i) => {
      if (Object.values(poolLamps).includes(model)) expect(feeding.has(i), id).toBe(true);
    });
  });
});
