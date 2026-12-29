import { describe, expect, it } from 'vitest';
import { Object3D, PerspectiveCamera, Scene, Vector3, type InstancedMesh } from 'three';
import { gasConfig, gasSign, gasTanks } from '../src/config/gas';
import { grenadeConfig } from '../src/config/grenade';
import { EventBus } from '../src/core/events';
import { chamberLevel } from '../src/data/chamber';
import type { RoomBox } from '../src/data/greyboxRoom';
import { BurntGas } from '../src/fx/burntGas';
import { MuzzleLight } from '../src/fx/muzzleLight';
import { buildGreybox } from '../src/level/greybox';
import type { LevelBox, LevelDressing } from '../src/level/levelData';
import { drawBoxModels, drawDressing, type LoadedModel } from '../src/level/models';
import { Clouds } from '../src/life/clouds';
import { SmokeGrid } from '../src/life/smokeGrid';
import { buildCodeModel } from '../src/life/codeModels';
import { Gas } from '../src/life/gas';
import { Leaks } from '../src/life/leaks';
import type { WeaponEvents } from '../src/weapons/events';
import { blastDistanceM, type BlastTarget } from '../src/weapons/grenade/blast';
import { GrenadeSystem } from '../src/weapons/grenade/grenadeSystem';
import { shouter } from './shouter';

// 5.8 part C (decisions 331 and 336): the gas store and single bottles burn as a warning, then explode.

const at = (x: number, y = 0, z = 0) => new Vector3(x, y, z);
const models = new Map<string, LoadedModel>([...Object.keys(gasTanks), gasSign].map((name) => [name, buildCodeModel(name)]));
const store: LevelBox = { id: 'store', label: 'store', kind: 'prop', xM: 0, zM: 0, widthM: 1.5, depthM: 1.5, heightM: 1.5, model: 'code:gas-cylinder-store' };
const bottle: LevelDressing = { id: 'bottle', model: 'code:gas-bottle', xM: 4.5, yM: 0, zM: 0, yawDeg: 0, scale: 1 };
/** Between the store and a man at x -4. */
const cover: RoomBox = { kind: 'prop', xM: -2.5, zM: 0, widthM: 0.5, depthM: 3, heightM: 2 };

/** In the game's own small steps. */
function run(gas: Gas, sec: number): void {
  for (let i = 0; i < Math.round(sec * 60); i++) gas.update(1 / 60);
}

function setUp(boxes: RoomBox[] = [], dressing: LevelDressing[] = [bottle]) {
  const events = new EventBus<WeaponEvents>();
  const { collision } = buildGreybox([store, ...boxes]);
  const hurt: Record<string, number> = {};
  const target = (name: string, xM: number, zM = 0): BlastTarget => ({ chest: (out) => out.set(xM, 1, zM), vulnerable: () => true, hurt: (damage) => (hurt[name] = (hurt[name] ?? 0) + damage) });
  const grenades = new GrenadeSystem(new Scene(), events, collision, new PerspectiveCamera(), [target('beside', 0, 1.2), target('west', -4), target('far', 0, 7)], target('rook', 0, -3), () => new Object3D());
  new Leaks(events, dressing, [store], models, collision, new Clouds(new SmokeGrid([store]), 1 / 60));
  const gas = new Gas(events, dressing, [store], models, collision, (position, byPlayer, power, source) => grenades.explode(position, byPlayer, power, source));
  const exploded: string[] = [];
  events.on('gas:exploded', ({ id }) => exploded.push(id));
  const blasts: { radiusM: number; byPlayer?: boolean }[] = [];
  events.on('grenade:exploded', ({ radiusM, byPlayer }) => blasts.push({ radiusM, byPlayer }));
  const shootStore = (shooter: 'player' | 'enemy' = 'player') => events.emit('shot:landed', { muzzle: at(-0.45, 0.6, 5), end: at(-0.45, 0.6, 0.75), hit: true, normal: at(0, 0, 1), shooter });
  const shootBottle = () => events.emit('shot:landed', { muzzle: at(4.5, 0.6, 5), end: at(4.5, 0.6, -3), hit: true, normal: at(0, 0, 1), shooter: 'player' });
  return { events, gas, hurt, exploded, blasts, shootStore, shootBottle, collision, grenades };
}

describe('gas that explodes (5.8 part C)', () => {
  it('burns after the set number of hits, even in one burst, and goes off only after the warning', () => {
    const { gas, exploded, shootStore, blasts } = setUp([], []);
    for (let i = 1; i < gasConfig.hitsToBurn; i++) shootStore();
    run(gas, 10);
    expect(gas.burning()).toHaveLength(0);
    shootStore();
    expect(gas.burning()).toHaveLength(1);
    expect(gas.burning()[0].y).toBeGreaterThan(1.5); // over the store, where enemies can see it
    run(gas, gasConfig.burnSec - 0.1);
    shootStore(); // more hits change nothing
    expect(exploded).toEqual([]);
    expect(gas.fire!.share).toBeGreaterThan(0.9);
    run(gas, 0.2);
    expect(exploded).toEqual(['store']);
    expect(blasts).toEqual([{ radiusM: grenadeConfig.blastRadiusM, byPlayer: true }]);
    expect(gas.burning()).toHaveLength(0);
    for (let i = 0; i < 5; i++) shootStore(); // empty now
    run(gas, 10);
    expect(exploded).toEqual(['store']);
  });

  it('hurts as a grenade does, measured from the store\'s side; cover still protects, and it does not shield anyone from itself', () => {
    const blown = (boxes: RoomBox[]) => {
      const { gas, hurt, shootStore } = setUp(boxes, []);
      for (let i = 0; i < gasConfig.hitsToBurn; i++) shootStore('enemy');
      run(gas, gasConfig.burnSec + 0.05);
      return hurt;
    };
    const open = blown([]);
    expect(open.beside).toBeGreaterThan(130); // 0.45 m from its side
    expect(open.rook).toBeCloseTo(160 - (140 * (3 - 0.75)) / 5, -0.5);
    expect(open.west).toBeGreaterThan(50);
    expect(open.far).toBeUndefined();
    expect(blown([cover]).west).toBeUndefined();
  });

  it('one blast sets off the next, a while later; a bottle\'s is smaller', () => {
    const { gas, exploded, blasts, shootStore } = setUp();
    for (let i = 0; i < gasConfig.hitsToBurn; i++) shootStore();
    run(gas, gasConfig.burnSec + 0.05);
    expect(exploded).toEqual(['store']);
    expect(gas.burning()).toHaveLength(1);
    run(gas, gasConfig.burnSec + 0.05);
    expect(exploded).toEqual(['store', 'bottle']);
    expect(blasts[1].radiusM).toBeLessThan(blasts[0].radiusM);
    expect(gasTanks['code:gas-bottle'].damageAtCentre).toBeLessThan(100); // never kills Rook from full health
  });

  it('a blast from outside lights it, unless something is in the way', () => {
    const { gas, grenades } = setUp([cover], []);
    grenades.explode(at(-4, 0.2, 0), false);
    expect(gas.burning()).toHaveLength(0);
    grenades.explode(at(0, 0.2, 4), false);
    expect(gas.burning()).toHaveLength(1);
  });

  it('a bottle is hit through its line, and a restart in the middle of the burning puts all back', () => {
    const { gas, exploded, shootBottle } = setUp();
    for (let i = 0; i < gasConfig.hitsToBurn; i++) shootBottle();
    expect(gas.burning()).toHaveLength(1);
    gas.reset();
    run(gas, 10);
    expect([gas.burning().length, exploded.length]).toEqual([0, 0]);
    shootBottle();
    expect(gas.burning()).toHaveLength(0); // the hits start again too
  });

  it('a blast that starts in a box reaches what stands beside, over and behind each side of it', () => {
    const { collision } = setUp([], []);
    const blast = { position: at(0, 0.75, 0), radiusM: 5, source: store };
    for (const point of [at(2, 0.3), at(-2, 1), at(0, 3), at(0, 0.3, 2), at(0, 0.3, -2)]) expect(blastDistanceM(blast, point, collision), point.toArray().join()).toBeLessThan(2);
    expect(blastDistanceM({ ...blast, source: undefined }, at(2, 0.3), collision)).toBe(Infinity); // why it starts at the side
  });

  it('what is left is drawn burnt, the others as new, until a restart', () => {
    const { events } = setUp([], []);
    const boxMeshes = drawBoxModels([store], models);
    const sign = { ...bottle, id: 'sign', model: gasSign, yM: 1.45 };
    const dressing = [bottle, { ...bottle, id: 'other', xM: 8 }, sign, { ...sign, id: 'other sign', xM: 8 }];
    const drawing = drawDressing(dressing, models);
    const look = new BurntGas(events, [store], boxMeshes, dressing, drawing);
    const brightness = (mesh: InstancedMesh, i: number) => mesh.instanceColor!.getX(i);
    events.emit('gas:exploded', { id: 'store', position: at(0) });
    events.emit('gas:exploded', { id: 'other', position: at(0) });
    expect(boxMeshes.every((mesh) => brightness(mesh, 0) < 0.1)).toBe(true);
    expect(drawing.meshes.every((mesh) => brightness(mesh, 0) === 1 && brightness(mesh, 1) < 0.1), 'the bottle and its sign').toBe(true);
    look.reset();
    expect([...boxMeshes, ...drawing.meshes].every((mesh) => brightness(mesh, 0) === 1)).toBe(true);
  });

  it('the flame lights the room between shots, and a shot does not cut the explosion\'s flash short', () => {
    const { events, gas, shootStore } = setUp([], []);
    const scene = new Scene();
    const muzzle = new MuzzleLight(scene, events, new PerspectiveCamera());
    muzzle.fire = () => gas.fire;
    const light = scene.children[0] as unknown as { intensity: number };
    muzzle.update(0.01);
    expect(light.intensity).toBe(0);
    for (let i = 0; i < gasConfig.hitsToBurn; i++) shootStore();
    muzzle.update(0.01);
    expect(light.intensity).toBeGreaterThan(1);
    run(gas, gasConfig.burnSec + 0.05);
    events.emit('enemy:fired', { by: shouter(), position: at(9), gun: 'rifle' });
    muzzle.update(0.01);
    expect(light.intensity).toBe(gasConfig.explosionCandela);
    muzzle.update(1);
    expect(light.intensity).toBe(0);
  });

  it('in the chamber: the store and four bottles, each bottle against a wall, clear of the spots enemies use', () => {
    expect(chamberLevel.boxes.filter(({ model }) => gasTanks[model ?? ''])).toHaveLength(1);
    const bottles = chamberLevel.dressing.filter(({ model }) => gasTanks[model]);
    expect(bottles).toHaveLength(4);
    for (const { xM, zM } of bottles) expect(Math.min(15 - Math.abs(xM), 12 - Math.abs(zM))).toBeLessThan(0.2);
    for (const a of bottles) for (const b of bottles) if (a !== b) expect(Math.hypot(a.xM - b.xM, a.zM - b.zM)).toBeGreaterThan(6);
  });
});
