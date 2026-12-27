import { beforeAll, describe, expect, it } from 'vitest';
import { InstancedMesh, Matrix4, Vector3 } from 'three';
import { hangingLightConfig as config } from '../src/config/hangingLights';
import { propConfig } from '../src/config/props';
import { EventBus } from '../src/core/events';
import { chamberLevel } from '../src/data/chamber';
import type { RoomBox } from '../src/data/greyboxRoom';
import { createRayHit } from '../src/level/collision';
import { buildGreybox } from '../src/level/greybox';
import type { LevelDressing } from '../src/level/levelData';
import { drawDressing, type LoadedModel } from '../src/level/models';
import { buildCodeModel } from '../src/life/codeModels';
import { Fixtures } from '../src/life/fixtures';
import { HangingLights, type Underneath } from '../src/life/hangingLights';
import { loadRapier, PhysicsWorld, type RapierLib } from '../src/props/physicsWorld';
import { PropSystem } from '../src/props/props';
import { PropsView } from '../src/props/propsView';
import type { WeaponEvents } from '../src/weapons/events';

// 5.8 part A2 (decisions 333 and 334): strip lights sway, hang from one cable, fall, and hurt whoever is under them.

const dtSec = 1 / 60;
const models = new Map<string, LoadedModel>(['code:pendant-light', 'code:pendant-light-flicker'].map((name) => [name, buildCodeModel(name)]));
const crate: RoomBox = { kind: 'prop', xM: 80, zM: 80, widthM: 1, depthM: 1, heightM: 1 };
/** As in the chamber: 6.67 m up, running along z. */
const strip: LevelDressing = { id: 'strip', model: 'code:pendant-light', xM: 0, yM: 6.67, zM: 0, yawDeg: 90, scale: 1 };

let rapier: RapierLib;
beforeAll(async () => {
  rapier = await loadRapier();
});

function setUp(dressing: LevelDressing[] = [strip], boxes: RoomBox[] = []) {
  const level = buildGreybox([crate, ...boxes]);
  const events = new EventBus<WeaponEvents>();
  const fixtures = new Fixtures(events, dressing, [], models, level.collision);
  const props = new PropSystem(events, dressing, models, new PhysicsWorld(rapier, level.rayGeometry, dtSec), level.collision, () => 0.5);
  level.collision.setPropRay(props.bulletRay);
  const drawing = drawDressing(dressing, models);
  const view = new PropsView(props, drawing.slots);
  const mover = props.addMover(0.35, 1.8, 'player');
  const hurt: number[] = [];
  const person: Underneath = { mover, hurt: (damage) => hurt.push(damage) };
  const pools: number[] = [];
  const lights = new HangingLights(events, props, fixtures, level.collision, [person], (_, xM) => pools.push(xM));
  const seen = { snapped: 0, crashed: 0 };
  events.on('light:cable-snapped', () => seen.snapped++);
  events.on('light:crashed', () => seen.crashed++);
  /** A bullet from `from` through `at`, stopped by what it meets, as the game's guns do it. */
  const shoot = (from: Vector3, at: Vector3) => {
    const direction = at.clone().sub(from).normalize();
    const hit = createRayHit();
    const met = level.collision.bulletRaycast(from, direction, 100, hit);
    events.emit('shot:landed', { muzzle: from, end: met ? hit.point.clone() : from.clone().addScaledVector(direction, 100), hit: met, normal: hit.normal, shooter: 'player' });
  };
  const step = (seconds: number, feet: Vector3 | null = null) => {
    for (let t = 0; t < seconds; t += dtSec) {
      props.physics.moveMover(mover, feet, 1.8);
      props.update(dtSec);
      lights.update();
      fixtures.update(dtSec);
      view.update();
    }
  };
  const prop = props.props[0];
  let side = 4;
  /** One bullet at the strip where it is now, `alongM` from its middle, from the other side each time, so the pushes cancel out. */
  const shootStrip = (alongM = 0) => {
    const at = new Vector3(alongM, 0, 0).applyQuaternion(prop.body.turn).add(prop.body.centre);
    side = -side;
    shoot(at.clone().add(new Vector3(side, 0, 0)), at);
  };
  return { events, fixtures, props, prop, drawing, lights, hurt, pools, seen, shoot, shootStrip, step, holding: () => prop.cables.filter(({ joint }) => joint).length };
}

describe('hanging strip lights (5.8 part A2)', () => {
  it('hang still where the level puts them, until something touches them', () => {
    const { prop, step } = setUp();
    step(1);
    expect(prop.rigid.isSleeping()).toBe(true);
    prop.rigid.wakeUp();
    step(5);
    expect(prop.body.centre.distanceTo(prop.homeCentre)).toBeLessThan(0.03);
  });

  it('a hit puts one out and sets it swaying; it comes to rest again', () => {
    const { prop, step, shootStrip, fixtures, holding } = setUp();
    shootStrip();
    expect(fixtures.broken.has(0)).toBe(true);
    let widestM = 0;
    for (let i = 0; i < 60; i++) {
      step(dtSec);
      widestM = Math.max(widestM, Math.abs(prop.body.centre.x));
    }
    expect(widestM).toBeGreaterThan(0.08);
    expect(widestM).toBeLessThan(0.7);
    step(60);
    expect(prop.rigid.isSleeping()).toBe(true);
    expect(prop.body.centre.distanceTo(prop.homeCentre)).toBeLessThan(0.05);
    expect(holding()).toBe(2);
  });

  it('more hits snap the cable nearer the hit: it hangs from the other; still more bring it down, where it stays', () => {
    const { prop, step, shootStrip, holding, seen } = setUp();
    for (let i = 0; i < config.cableSnapsAtHits; i++) shootStrip(0.6);
    expect(holding()).toBe(1);
    expect(prop.cables[1].joint).toBeNull(); // the one at +x of the strip, where it was hit
    step(20);
    const lean = Math.abs(new Vector3(1, 0, 0).applyQuaternion(prop.body.turn).y);
    expect(lean).toBeGreaterThan(0.8); // nearly upright
    expect(prop.body.centre.y).toBeGreaterThan(5);
    for (let i = config.cableSnapsAtHits; i < config.fallsAtHits; i++) shootStrip();
    expect(holding()).toBe(0);
    step(6);
    expect(prop.body.centre.y).toBeLessThan(1);
    expect(prop.body.centre.y).toBeGreaterThan(0);
    expect(seen).toEqual({ snapped: 2, crashed: 1 });
  });

  it('a shot cable snaps at once and the light stays on; without the second it falls and goes out', () => {
    const { shoot, step, holding, fixtures } = setUp();
    shoot(new Vector3(3, 7.2, 0.525), new Vector3(0, 7.2, 0.525));
    expect(holding()).toBe(1);
    expect(fixtures.broken.size).toBe(0);
    shoot(new Vector3(3, 7.55, -0.525), new Vector3(0, 7.55, -0.525));
    expect(holding()).toBe(0);
    expect(fixtures.broken.size).toBe(1);
    step(3);
  });

  it('a blast in reach counts one step more; one further off only makes it sway, and its patch of light with it', () => {
    const { events, step, holding, fixtures, pools, prop } = setUp();
    events.emit('grenade:exploded', { position: new Vector3(3, 0.1, 0), radiusM: 5 });
    expect(fixtures.broken.size).toBe(0);
    step(1);
    expect(Math.min(...pools)).toBeLessThan(-config.poolStepM);
    const near = () => events.emit('grenade:exploded', { position: prop.body.centre.clone().add(new Vector3(1, -1, 0)), radiusM: 5 });
    near();
    expect([fixtures.broken.size, holding()]).toEqual([1, 2]);
    near();
    expect(holding()).toBe(1);
    near();
    expect(holding()).toBe(0);
  });

  it('hurts whoever it falls on, once; not one standing beside it, nor one who walks into it lying there', () => {
    const under = setUp();
    for (let i = 0; i < config.fallsAtHits; i++) under.shootStrip();
    under.step(4, new Vector3(0, 0, 0));
    expect(under.hurt).toEqual([config.crashDamage]);

    const beside = setUp();
    for (let i = 0; i < config.fallsAtHits; i++) beside.shootStrip();
    beside.step(4, new Vector3(3, 0, 0));
    expect(beside.hurt).toEqual([]);
    const { centre } = beside.prop.body;
    for (let i = 0; i < 90; i++) beside.step(dtSec, new Vector3(centre.x + 2 - i * 0.05, 0, centre.z));
    expect(beside.hurt).toEqual([]);
  });

  it('a restart hangs it up again, whole, also in mid-fall', () => {
    const { prop, step, shootStrip, props, lights, fixtures, holding } = setUp();
    for (let i = 0; i < config.fallsAtHits; i++) shootStrip();
    step(0.4);
    expect(prop.body.centre.y).toBeLessThan(6.5);
    fixtures.reset();
    props.reset();
    lights.reset();
    expect(holding()).toBe(2);
    step(2);
    expect(prop.body.centre.distanceTo(prop.homeCentre)).toBeLessThan(0.03);
    shootStrip();
    expect([fixtures.broken.size, holding()]).toEqual([1, 2]); // it counts from none again
  });

  it('draws each cable from its tie to the light, and none once it has snapped', () => {
    const { drawing, prop, step, shootStrip } = setUp();
    const ends = (part: number) => {
      const at = new Matrix4();
      (drawing.slots[0]!.meshes[part] as InstancedMesh).getMatrixAt(0, at);
      const { top, end } = models.get('code:pendant-light')!.parts[part].cable!;
      return [top.clone().applyMatrix4(at), end.clone().applyMatrix4(at)];
    };
    shootStrip();
    step(0.4);
    for (const cable of prop.cables) {
      const [top, end] = ends(cable.part);
      expect(top.distanceTo(cable.top)).toBeLessThan(1e-4);
      expect(end.distanceTo(cable.end.clone().applyQuaternion(prop.body.turn).add(prop.body.centre))).toBeLessThan(1e-4);
    }
    for (let i = 1; i < config.cableSnapsAtHits; i++) shootStrip(0.6);
    step(0.1);
    const [top, end] = ends(prop.cables[1].part);
    expect(top.distanceTo(end)).toBe(0);
  });

  it('is too heavy to pick up, and all of the chamber’s hanging strips can fall', () => {
    const { prop } = setUp();
    expect(prop.massKg).toBeGreaterThan(propConfig.carryMaxKg);
    const hanging = chamberLevel.dressing.filter(({ model }) => model.startsWith('code:pendant-light'));
    expect(hanging).toHaveLength(13);
    expect(setUp(hanging).props.props.every(({ cables }) => cables.length === 2)).toBe(true);
  });
});
