import { describe, expect, it } from 'vitest';
import { Box3, Quaternion, Vector3 } from 'three';
import { propConfig } from '../src/config/props';
import { EventBus } from '../src/core/events';
import type { RoomBox } from '../src/data/greyboxRoom';
import { buildGreybox } from '../src/level/greybox';
import type { LevelDressing } from '../src/level/levelData';
import { PropBody, type PropRay } from '../src/props/propBody';
import { PropSystem } from '../src/props/props';
import type { WeaponEvents } from '../src/weapons/events';

const dtSec = 1 / 60;
const farCrate: RoomBox = { kind: 'prop', xM: 80, zM: 80, widthM: 1, depthM: 1, heightM: 1 };
const table: RoomBox = { kind: 'prop', xM: 0, zM: 0, widthM: 1, depthM: 1, heightM: 1 }; // x and z from -0.5 to 0.5, top at 1
const wallAtX3: RoomBox = { kind: 'wall', xM: 3, zM: 0, widthM: 0.2, depthM: 10, heightM: 3 }; // x from 2.9 to 3.1
const collision = (boxes: RoomBox[] = []) => buildGreybox([farCrate, ...boxes]).collision;
const rayOf = (boxes: RoomBox[] = []): PropRay => {
  const level = collision(boxes);
  return (origin, direction, maxM, out) => level.raycast(origin, direction, maxM, out);
};
/** A model 40 x 20 x 10 units at 0.01 m a unit: a 0.4 m wide, 0.2 m tall, 0.1 m deep box, its base at 0. */
const bounds = new Box3(new Vector3(-20, 0, -5), new Vector3(20, 20, 5));
const still = new Quaternion();
const noSpin = new Vector3();

function bodyAt(x: number, y: number, z: number, turn = still): PropBody {
  const body = new PropBody(bounds, 0.01);
  body.place(new Vector3(x, y, z), turn);
  return body;
}

function run(body: PropBody, ray: PropRay, seconds = 4): number {
  let lowest = Infinity;
  for (let t = 0; t < seconds && body.moving; t += dtSec) {
    body.update(dtSec, ray);
    lowest = Math.min(lowest, body.centre.y - body.reach(new Vector3(0, -1, 0)));
  }
  return lowest;
}

describe('a prop body (5.5e)', () => {
  it('falls onto the floor and rests on it, never below it', () => {
    const body = bodyAt(0, 2, 0);
    body.push(new Vector3(), noSpin);
    const lowest = run(body, rayOf());
    expect(body.moving).toBe(false);
    expect(body.centre.y).toBeCloseTo(0.1, 2);
    expect(lowest).toBeGreaterThan(-0.01);
  });

  it('rests on a table it falls onto', () => {
    const body = bodyAt(0, 1.5, 0);
    body.push(new Vector3(), noSpin);
    run(body, rayOf([table]));
    expect(body.centre.y).toBeCloseTo(1.1, 2);
  });

  it('slides off the edge of a table and lands on the floor', () => {
    const body = bodyAt(0.3, 1.1, 0);
    body.push(new Vector3(3, 0, 0), noSpin);
    run(body, rayOf([table]));
    expect(body.moving).toBe(false);
    expect(body.centre.x).toBeGreaterThan(0.5);
    expect(body.centre.y).toBeLessThan(0.3);
  });

  it('bounces off a wall instead of going through it', () => {
    const body = bodyAt(2, 0.1, 0);
    body.push(new Vector3(6, 0, 0), noSpin);
    run(body, rayOf([wallAtX3]));
    expect(body.centre.x).toBeLessThan(2.9 - 0.2 + 0.01);
  });

  it('thrown down hard, it still stops on the floor', () => {
    const body = bodyAt(0, 0.5, 0);
    body.push(new Vector3(0, -propConfig.maxSpeedMps, 0), noSpin);
    const lowest = run(body, rayOf());
    expect(lowest).toBeGreaterThan(-0.01);
  });

  it('comes to rest lying flat on one of its faces, after tumbling', () => {
    const body = bodyAt(0, 2, 0);
    body.push(new Vector3(1, 2, 0.5), new Vector3(3, 1, 7));
    run(body, rayOf());
    expect(body.moving).toBe(false);
    const up = new Vector3(0, 1, 0);
    const alignments = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((axis) => Math.abs(axis.applyQuaternion(body.turn).dot(up)));
    expect(Math.max(...alignments)).toBeCloseTo(1, 4);
    expect([0.2, 0.1, 0.05].some((half) => Math.abs(body.centre.y - half) < 0.002)).toBe(true);
  });

  it('settling at once lays it flat on the ground below', () => {
    const body = bodyAt(0, 3, 0, new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.5));
    body.push(new Vector3(0, 1, 0), noSpin);
    body.settleNow(rayOf([table]));
    expect(body.moving).toBe(false);
    expect(body.centre.y).toBeCloseTo(1.1, 3);
  });
});

const item = (id: string, model: string, xM: number, yM: number, zM = 0): LevelDressing => ({ id, model, xM, yM, zM, yawDeg: 0, scale: 0.01 });
const models = new Map(['prop-computerscreen', 'prop-dish-petridish', 'prop-mesh-paperstack-01', 'prop-mesh-cable-02', 'prop-unknown'].map((name) => [name, { bounds }]));

function system(dressing: LevelDressing[], boxes: RoomBox[] = [table]) {
  const events = new EventBus<WeaponEvents>();
  const props = new PropSystem(events, dressing, models, collision(boxes), () => 0.5);
  const broken: string[] = [];
  const landed: number[] = [];
  events.on('prop:broken', ({ kind }) => broken.push(kind));
  events.on('prop:landed', ({ speedMps }) => landed.push(speedMps));
  const shoot = (from: Vector3, to: Vector3, shooter: 'player' | 'enemy' = 'player') =>
    events.emit('shot:landed', { muzzle: from, end: to, hit: true, normal: new Vector3(), shooter });
  const blast = (at: Vector3, radiusM = 5) => events.emit('grenade:exploded', { position: at, radiusM });
  const step = (seconds: number) => {
    for (let t = 0; t < seconds; t += dtSec) props.update(dtSec);
  };
  return { props, broken, landed, shoot, blast, step };
}

describe('props that react to shots (5.5e)', () => {
  it('only models with a reaction take part; fixed and unknown models never move', () => {
    const { props } = system([item('a', 'prop-computerscreen', 0, 1), item('b', 'prop-mesh-cable-02', 2, 0), item('c', 'prop-unknown', 3, 0), item('d', 'prop-missing', 4, 0)]);
    expect(props.props.map((p) => p.index)).toEqual([0]);
  });

  it('a shot knocks a screen off the table; it lands on the floor with a sound', () => {
    const { props, shoot, step, landed } = system([item('screen', 'prop-computerscreen', 0, 1)]);
    shoot(new Vector3(-3, 1.1, 0), new Vector3(5, 1.1, 0));
    expect(props.props[0].body.moving).toBe(true);
    step(4);
    const { centre } = props.props[0].body;
    expect(centre.x).toBeGreaterThan(0.5);
    expect(centre.y).toBeLessThan(0.3);
    expect(landed.length).toBeGreaterThan(0);
  });

  it('a shot that passes by moves nothing', () => {
    const { props, shoot } = system([item('screen', 'prop-computerscreen', 0, 1)]);
    shoot(new Vector3(-3, 2, 0), new Vector3(5, 2, 0));
    expect(props.props[0].body.moving).toBe(false);
  });

  it('only the nearest piece on the line reacts', () => {
    const { props, shoot } = system([item('near', 'prop-computerscreen', -0.3, 1), item('far', 'prop-computerscreen', 0.3, 1)]);
    shoot(new Vector3(-3, 1.1, 0), new Vector3(5, 1.1, 0));
    expect(props.props.map((p) => p.body.moving)).toEqual([true, false]);
  });

  it('glass shatters and paper bursts when shot, and are gone until a restart', () => {
    const { props, shoot, broken } = system([item('dish', 'prop-dish-petridish', 0, 1, 0), item('paper', 'prop-mesh-paperstack-01', 0, 1, 2)], [table]);
    shoot(new Vector3(-3, 1.1, 0), new Vector3(5, 1.1, 0));
    shoot(new Vector3(-3, 1.1, 2), new Vector3(5, 1.1, 2));
    expect(broken).toEqual(['glass', 'paper']);
    shoot(new Vector3(-3, 1.1, 0), new Vector3(5, 1.1, 0));
    expect(broken).toHaveLength(2); // a broken piece is not hit again
    props.reset();
    expect(props.props.every((p) => !p.broken)).toBe(true);
  });

  it('a blast breaks glass and throws light things away from it, but not past its radius or through a wall', () => {
    const { props, blast, broken } = system(
      [item('dish', 'prop-dish-petridish', 1, 0), item('screen', 'prop-computerscreen', -1, 0), item('far', 'prop-computerscreen', -8, 0), item('behind', 'prop-computerscreen', 4, 0)],
      [wallAtX3],
    );
    blast(new Vector3(0, 0, 0));
    expect(broken).toEqual(['glass']);
    expect(props.props[1].body.velocity.x).toBeLessThan(0);
    expect(props.props[1].body.velocity.y).toBeGreaterThan(0);
    expect(props.props[2].body.moving).toBe(false);
    expect(props.props[3].body.moving).toBe(false);
  });

  it(`at most ${propConfig.maxMoving} move at once: the oldest settles`, () => {
    const dressing = Array.from({ length: propConfig.maxMoving + 1 }, (_, i) => item(`s${i}`, 'prop-computerscreen', i * 2 - 12, 0, 3));
    const { props, blast } = system(dressing, []);
    blast(new Vector3(0, 0, 3), 40); // sets all of them moving, the first in the list first
    expect(props.props.filter((p) => p.body.moving)).toHaveLength(propConfig.maxMoving);
    expect(props.props[0].body.moving).toBe(false);
  });

  it('a restart puts a moved piece back where the level has it', () => {
    const { props, shoot, step } = system([item('screen', 'prop-computerscreen', 0, 1)]);
    const home = props.props[0].body.centre.clone();
    shoot(new Vector3(-3, 1.1, 0), new Vector3(5, 1.1, 0));
    step(2);
    props.reset();
    expect(props.props[0].body.centre.distanceTo(home)).toBeLessThan(1e-9);
    expect(props.props[0].body.moving).toBe(false);
  });
});
