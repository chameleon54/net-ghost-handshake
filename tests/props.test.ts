import { beforeAll, describe, expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import { propConfig } from '../src/config/props';
import { EventBus } from '../src/core/events';
import type { RoomBox } from '../src/data/greyboxRoom';
import { createRayHit } from '../src/level/collision';
import { buildGreybox } from '../src/level/greybox';
import type { LevelDressing } from '../src/level/levelData';
import { PropCarrier, type CarryInput } from '../src/props/carry';
import { loadRapier, PhysicsWorld, type RapierLib } from '../src/props/physicsWorld';
import { PropSystem } from '../src/props/props';
import type { WeaponEvents } from '../src/weapons/events';

const dtSec = 1 / 60;
const farCrate: RoomBox = { kind: 'prop', xM: 80, zM: 80, widthM: 1, depthM: 1, heightM: 1 };
const table: RoomBox = { kind: 'prop', xM: 0, zM: 0, widthM: 1, depthM: 1, heightM: 1 }; // x and z from -0.5 to 0.5, top at 1
const wallAtX3: RoomBox = { kind: 'wall', xM: 3, zM: 0, widthM: 0.2, depthM: 10, heightM: 3 }; // x from 2.9 to 3.1
/** A screen-like model: 40 x 40 x 10 units at 0.01 m a unit, so a 0.4 m square, 0.1 m deep, its base at 0. */
const tall = new Box3(new Vector3(-20, 0, -5), new Vector3(20, 40, 5));
/** A flat model: 0.3 m square, 0.1 m tall. */
const flat = new Box3(new Vector3(-15, 0, -15), new Vector3(15, 10, 15));
const models = new Map([
  ['prop-computerscreen', { bounds: tall }],
  ['prop-cardboardboxclosed', { bounds: flat }],
  ['prop-dish-petridish', { bounds: flat }],
  ['prop-mesh-paperstack-01', { bounds: flat }],
  ['prop-mesh-cable-02', { bounds: flat }],
  ['prop-mesh-pc-tower-01', { bounds: tall }],
  ['prop-machine-centrifuge', { bounds: tall }],
  ['prop-trashcan', { bounds: tall }],
  ['prop-ppe-rubber-gloves-003', { bounds: new Box3(new Vector3(-10, 0, -15), new Vector3(10, 1, 15)) }], // 1 cm thin
]);
const item = (id: string, model: string, xM: number, yM: number, zM = 0): LevelDressing => ({ id, model, xM, yM, zM, yawDeg: 0, scale: 0.01 });

let rapier: RapierLib;
beforeAll(async () => {
  rapier = await loadRapier();
});

function setup(dressing: LevelDressing[], boxes: RoomBox[] = [table]) {
  const level = buildGreybox([farCrate, ...boxes]);
  const events = new EventBus<WeaponEvents>();
  const props = new PropSystem(events, dressing, models, new PhysicsWorld(rapier, level.rayGeometry, dtSec), level.collision, () => 0.5);
  level.collision.setPropRay(props.bulletRay);
  const broken: string[] = [];
  const landed: number[] = [];
  events.on('prop:broken', ({ kind }) => broken.push(kind));
  events.on('prop:landed', ({ speedMps }) => landed.push(speedMps));
  const shoot = (from: Vector3, to: Vector3, shooter: 'player' | 'enemy' = 'player') =>
    events.emit('shot:landed', { muzzle: from, end: to, hit: true, normal: new Vector3(), shooter });
  const blast = (at: Vector3, radiusM = 5) => events.emit('grenade:exploded', { position: at, radiusM });
  const step = (seconds: number, each?: () => void) => {
    for (let t = 0; t < seconds; t += dtSec) {
      each?.();
      props.update(dtSec);
    }
  };
  /** How far the prop's own up axis leans from straight up, in degrees. */
  const leanDeg = (i: number) => (Math.acos(Math.min(1, new Vector3(0, 1, 0).applyQuaternion(props.props[i].body.turn).y)) * 180) / Math.PI;
  return { level, events, props, broken, landed, shoot, blast, step, leanDeg };
}

describe('props as solid bodies (5.5e Part 2)', () => {
  it('only models with a reaction take part; fixed and unknown models are not physical', () => {
    const { props } = setup([item('a', 'prop-computerscreen', 0, 1), item('b', 'prop-mesh-cable-02', 2, 0), item('c', 'prop-unknown', 3, 0)]);
    expect(props.props.map((p) => p.index)).toEqual([0]);
  });

  it('sleeps where the level puts it until something touches it', () => {
    const { props, step } = setup([item('screen', 'prop-computerscreen', 0, 1)]);
    step(1);
    expect(props.props[0].rigid.isSleeping()).toBe(true);
    expect(props.props[0].body.centre.y).toBeCloseTo(1.2, 3);
  });

  it('a shot high on a screen tips it over and off the table; it lands on the floor with a sound', () => {
    const { props, shoot, step, landed, leanDeg } = setup([item('screen', 'prop-computerscreen', 0, 1)]);
    shoot(new Vector3(0, 1.35, -3), new Vector3(0, 1.35, -0.05)); // ends on its face, near the top
    step(4);
    const { centre } = props.props[0].body;
    expect(leanDeg(0)).toBeGreaterThan(45);
    expect(centre.y).toBeLessThan(0.5);
    expect(landed.length).toBeGreaterThan(0);
  });

  it('a knocked prop sweeps the one beside it', () => {
    const { props, shoot, step } = setup([item('a', 'prop-cardboardboxclosed', -0.3, 0), item('b', 'prop-cardboardboxclosed', 0.05, 0)], []);
    shoot(new Vector3(-3, 0.05, 0), new Vector3(-0.45, 0.05, 0));
    step(2);
    expect(props.props[1].body.centre.x).toBeGreaterThan(0.1);
  });

  it('a blast scatters a stack and everything comes to rest above the floor, and a wall shields what is behind it', () => {
    const dressing = [item('a', 'prop-cardboardboxclosed', 0, 0), item('b', 'prop-cardboardboxclosed', 0, 0.1), item('c', 'prop-cardboardboxclosed', 0, 0.2), item('behind', 'prop-cardboardboxclosed', 3.5, 0)];
    const { props, blast, step } = setup(dressing, [wallAtX3]);
    blast(new Vector3(-0.8, 0, 0));
    step(6);
    for (const prop of props.props.slice(0, 3)) expect(prop.body.centre.distanceTo(prop.homeCentre)).toBeGreaterThan(0.3); // thrown (some bounce back off the wall)
    for (const prop of props.props) expect(prop.body.centre.y).toBeGreaterThan(0.03);
    expect(props.props[3].body.centre.distanceTo(props.props[3].homeCentre)).toBeLessThan(0.05); // not thrown (a box flying over the wall may nudge it)
  });

  it('glass shatters and paper bursts when shot, and are gone until a restart', () => {
    const { props, shoot, broken } = setup([item('dish', 'prop-dish-petridish', 0, 1, 0), item('paper', 'prop-mesh-paperstack-01', 0, 1, 0.4)]);
    shoot(new Vector3(-3, 1.05, 0), new Vector3(-0.15, 1.05, 0));
    shoot(new Vector3(-3, 1.05, 0.4), new Vector3(-0.15, 1.05, 0.4));
    expect(broken).toEqual(['glass', 'paper']);
    props.reset();
    expect(props.props.every((p) => !p.broken && p.rigid.isEnabled())).toBe(true);
  });

  it('glass that falls onto the floor breaks', () => {
    const { props, step, broken } = setup([item('dish', 'prop-dish-petridish', 0, 2)], []);
    props.props[0].rigid.wakeUp(); // nothing under it: it falls 2 m
    step(2);
    expect(broken).toEqual(['glass']);
  });

  it('props stop bullets: the bullet ray meets the prop before the wall behind it', () => {
    const { level, props } = setup([item('box', 'prop-cardboardboxclosed', 1, 0)], [wallAtX3]);
    const hit = createRayHit();
    expect(level.collision.bulletRaycast(new Vector3(-2, 0.05, 0), new Vector3(1, 0, 0), 20, hit)).toBe(true);
    expect(hit.point.x).toBeCloseTo(0.85, 2);
    expect(level.collision.raycast(new Vector3(-2, 0.05, 0), new Vector3(1, 0, 0), 20, hit)).toBe(true); // sight still sees the wall
    expect(hit.point.x).toBeCloseTo(2.9, 2);
    props.reset();
  });

  it('a mover walking into a prop shoves it; it never pushes the mover', () => {
    const { props, step } = setup([item('bin', 'prop-trashcan', 0.5, 0)], []);
    const mover = props.physics.addMover(0.3, 1.8);
    const feet = new Vector3(-1, 0, 0);
    step(1.5, () => {
      feet.x += 1.5 * dtSec;
      props.physics.moveMover(mover, feet, 1.8);
    });
    expect(props.props[0].body.centre.x).toBeGreaterThan(feet.x + 0.2);
  });

  it('a very thin prop lying flush on a table stays on it when woken (gloves are 1 cm thin)', () => {
    const { props, step, landed } = setup([item('gloves', 'prop-ppe-rubber-gloves-003', 0, 1)]);
    for (const round of ['as built', 'after a restart']) {
      props.props[0].rigid.wakeUp();
      step(2);
      expect(props.props[0].body.centre.y, round).toBeCloseTo(1.005, 2);
      props.reset();
    }
    expect(landed).toEqual([]);
  });

  it("a prop Rook walks into counts as his noise, and passes that on to what it knocks; settling by itself is nobody's", () => {
    const { props, step, events } = setup([item('bin', 'prop-trashcan', 0.5, 0), item('box', 'prop-cardboardboxclosed', 0.95, 0)], []);
    const causes = new Set<string>();
    events.on('prop:landed', ({ by }) => causes.add(by));
    expect(props.props.every((p) => p.by === 'world')).toBe(true);
    const rook = props.addMover(0.3, 1.8, 'player');
    const feet = new Vector3(-1, 0, 0);
    step(1.5, () => {
      feet.x += 2 * dtSec;
      props.physics.moveMover(rook, feet, 1.8);
    });
    expect(props.props[0].by).toBe('player');
    expect(props.props[1].by).toBe('player');
    expect(causes.has('world')).toBe(false);
  });

  it(`no more than ${propConfig.maxAwake} stay awake once they slow down`, () => {
    const dressing = Array.from({ length: propConfig.maxAwake + 10 }, (_, i) => item(`b${i}`, 'prop-cardboardboxclosed', (i % 10) * 0.5 - 2.5, 0, Math.floor(i / 10) * 0.5 + 2));
    const { props, blast, step } = setup(dressing, []);
    blast(new Vector3(0, 0, 3), 6);
    step(3);
    expect(props.props.filter((p) => !p.rigid.isSleeping()).length).toBeLessThanOrEqual(propConfig.maxAwake);
  });

  it('a restart puts a moved piece back, asleep', () => {
    const { props, shoot, step } = setup([item('screen', 'prop-computerscreen', 0, 1)]);
    shoot(new Vector3(0, 1.35, -3), new Vector3(0, 1.35, -0.05));
    step(1);
    props.reset();
    expect(props.props[0].body.centre.distanceTo(props.props[0].homeCentre)).toBeLessThan(1e-9);
    expect(props.props[0].rigid.isSleeping()).toBe(true);
  });
});

describe('carrying props (5.5e Part 2)', () => {
  const eye = new Vector3(0, 1.6, -1.5);
  const forward = new Vector3(0, -0.4, 1).normalize(); // looking down at the box on the table
  const input = (over: Partial<CarryInput> = {}): CarryInput => ({ usePressed: false, throwPressed: false, canPickUp: true, eye, forward, ...over });

  it('a tap picks up the prop looked at; it floats in front of Rook; a click throws it', () => {
    const { props, step } = setup([item('box', 'prop-cardboardboxclosed', 0, 1, -0.2)]);
    const carrier = new PropCarrier(props);
    carrier.update(input({ usePressed: true }));
    expect(carrier.holding).toBe(true);
    step(1, () => carrier.update(input()));
    const hold = forward.clone().multiplyScalar(propConfig.holdDistanceM).add(eye);
    expect(props.props[0].body.centre.distanceTo(hold)).toBeLessThan(0.15);
    carrier.update(input({ throwPressed: true }));
    expect(carrier.holding).toBe(false);
    const v = props.props[0].rigid.linvel();
    expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(Math.min(propConfig.throwImpulseNs / 3, propConfig.throwMaxSpeedMps), 1);
  });

  it('too heavy, out of reach or with busy hands: nothing is picked up', () => {
    const heavy = setup([item('centrifuge', 'prop-machine-centrifuge', 0, 1, -0.2)]);
    const carrier = new PropCarrier(heavy.props);
    const limit = propConfig.carryMaxKg;
    propConfig.carryMaxKg = 10; // the centrifuge is 12 kg
    carrier.update(input({ usePressed: true }));
    propConfig.carryMaxKg = limit;
    expect(carrier.holding).toBe(false);
    const far = setup([item('box', 'prop-cardboardboxclosed', 0, 1, 3)]);
    const farCarrier = new PropCarrier(far.props);
    farCarrier.update(input({ usePressed: true }));
    expect(farCarrier.holding).toBe(false);
    const busy = setup([item('box', 'prop-cardboardboxclosed', 0, 1, -0.2)]);
    const busyCarrier = new PropCarrier(busy.props);
    busyCarrier.update(input({ usePressed: true, canPickUp: false }));
    expect(busyCarrier.holding).toBe(false);
  });
});
