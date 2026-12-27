import { beforeAll, describe, expect, it } from 'vitest';
import { BoxGeometry, Box3, MeshBasicMaterial, Points, Scene, Vector3 } from 'three';
import { leakConfig, leakLooks, leakyModels, type LeakKind } from '../src/config/leaks';
import { EventBus } from '../src/core/events';
import { chamberLevel } from '../src/data/chamber';
import type { RoomBox } from '../src/data/greyboxRoom';
import { LeakFx } from '../src/fx/leakFx';
import { buildGreybox } from '../src/level/greybox';
import type { LevelBox, LevelDressing } from '../src/level/levelData';
import type { LoadedModel } from '../src/level/models';
import { Clouds, thicknessBetween } from '../src/life/clouds';
import { buildCodeModel } from '../src/life/codeModels';
import { Leaks } from '../src/life/leaks';
import { loadRapier, PhysicsWorld, type RapierLib } from '../src/props/physicsWorld';
import { PropSystem } from '../src/props/props';
import type { WeaponEvents } from '../src/weapons/events';

// 5.8 part B (decisions 331 and 335): pipes, tanks and extinguishers leak where they are hit, and thick clouds hide people.

const powder = leakLooks.extinguisher.cloud!;
const steam = leakLooks.pipe.cloud!;
const at = (x: number, y = 0, z = 0) => new Vector3(x, y, z);

describe('clouds that hide (5.8)', () => {
  const thick = () => {
    const clouds = new Clouds();
    clouds.add(powder, at(0));
    clouds.update(powder.growSec);
    return clouds;
  };

  it('its thickness on a line is the same sum as adding it up in small steps', () => {
    const [cloud] = thick().list;
    for (const [from, to] of [[at(-6, 0.7), at(5, 1.1, 0.4)], [at(0.3, 0.2), at(4, 1)], [at(-1), at(1, 0.5)], [at(4, 9), at(-4, 9)]]) {
      let sum = 0;
      const steps = 4000;
      for (let i = 0; i < steps; i++) {
        const out = from.clone().lerp(to, (i + 0.5) / steps).length() / cloud.radiusM;
        sum += Math.max(1 - out * out, 0) * cloud.thicknessPerM * (from.distanceTo(to) / steps);
      }
      expect(thicknessBetween(cloud, from, to)).toBeCloseTo(sum, 3);
    }
  });

  it('hides across it, into it and out of it; not past its edge, not in front of it, not somebody within arm\'s reach', () => {
    const clouds = thick();
    expect(clouds.hides(at(-6), at(6))).toBe(true);
    expect(clouds.hides(at(-6), at(0))).toBe(true); // Rook stands in the middle of it
    expect(clouds.hides(at(0), at(-6))).toBe(true);
    expect(clouds.hides(at(-6, powder.radiusM * 0.95), at(6, powder.radiusM * 0.95))).toBe(false); // its thin rim
    expect(clouds.hides(at(-9), at(-3))).toBe(false);
    expect(clouds.hides(at(0), at(leakConfig.alwaysSeenM - 0.1))).toBe(false);
  });

  it('a new cloud does not hide yet, a thinning one no longer does, and it ends', () => {
    for (const look of [powder, steam]) {
      const clouds = new Clouds();
      clouds.add(look, at(0));
      expect(clouds.hides(at(-6), at(6))).toBe(false);
      clouds.update(look.growSec);
      expect(clouds.hides(at(-6), at(6))).toBe(true);
      clouds.update(look.lifeSec - look.growSec - 0.3);
      expect(clouds.hides(at(-6), at(6))).toBe(false);
      clouds.update(0.3);
      expect(clouds.list).toHaveLength(0);
    }
  });

  it('there are never more than the most allowed: the one nearest its end goes', () => {
    const clouds = new Clouds();
    for (let i = 0; i <= leakConfig.maxClouds; i++) {
      clouds.add(powder, at(i * 10));
      clouds.update(0.5);
    }
    expect(clouds.list.map(({ centre }) => centre.x / 10)).toEqual([1, 2, 3, 4]);
  });
});

const bottle: LoadedModel = { parts: [{ geometry: new BoxGeometry(0.2, 0.5, 0.2).translate(0, 0.25, 0), material: new MeshBasicMaterial() }], bounds: new Box3(at(-0.1, 0, -0.1), at(0.1, 0.5, 0.1)), triangles: 12 };
const models = new Map<string, LoadedModel>([
  ...Object.keys(leakyModels).filter((name) => name.startsWith('code:')).map((name): [string, LoadedModel] => [name, buildCodeModel(name)]),
  ['prop-mesh-extinguisher', bottle],
  ['prop-ppe-fire-extinguisher-clamp', bottle],
]);
const pipe: LevelDressing = { id: 'pipe', model: 'code:pipe-run', xM: 0, yM: 2, zM: 0, yawDeg: 0, scale: 1 };
const onWall: LevelDressing = { id: 'wall one', model: 'prop-ppe-fire-extinguisher-clamp', xM: 6, yM: 1, zM: 0, yawDeg: 0, scale: 1 };
const loose: LevelDressing = { id: 'loose', model: 'prop-mesh-extinguisher', xM: -6, yM: 0, zM: 3, yawDeg: 0, scale: 1 };
const tank: LevelBox = { id: 'tank', label: 'tank', kind: 'prop', xM: 0, zM: -8, widthM: 1.4, depthM: 1.4, heightM: 2.4, model: 'code:coolant-tank' };
const backWall: RoomBox = { kind: 'wall', xM: 0, zM: -0.3, widthM: 20, depthM: 0.3, heightM: 4 };

let rapier: RapierLib;
beforeAll(async () => {
  rapier = await loadRapier();
});

function setUp(dressing: LevelDressing[], boxes: LevelBox[] = []) {
  const events = new EventBus<WeaponEvents>();
  const { collision, rayGeometry } = buildGreybox([backWall, ...boxes]);
  const clouds = new Clouds();
  const leaks = new Leaks(events, dressing, boxes, models, collision, clouds);
  const fx = new LeakFx(new Scene(), events, collision);
  const leaked: { kind: LeakKind; position: Vector3; direction: Vector3 }[] = [];
  events.on('leak:started', ({ kind, position, direction }) => leaked.push({ kind, position: position.clone(), direction: direction.clone() }));
  const shoot = (muzzle: Vector3, end: Vector3) => events.emit('shot:landed', { muzzle, end, hit: true, normal: at(0, 0, 1), shooter: 'enemy' });
  const wait = (sec: number) => {
    leaks.update(sec);
    clouds.update(sec);
    fx.update(sec);
  };
  return { events, clouds, leaks, leaked, shoot, wait, fx, rayGeometry, collision };
}

describe('leaks (5.8)', () => {
  it('a bullet that goes through a pipe holes it there, blowing back the way it came; one beside it does not', () => {
    const { leaked, shoot, clouds } = setUp([pipe]);
    shoot(at(1, 2.42, 5), at(1, 2.8, -0.15)); // over it
    expect(leaked).toEqual([]);
    shoot(at(1, 2.42, 5), at(1, 2.42, -0.15));
    expect(leaked).toHaveLength(1);
    expect(leaked[0].kind).toBe('pipe');
    expect(leaked[0].position.x).toBeCloseTo(1);
    expect(leaked[0].position.z).toBeGreaterThan(-0.15);
    expect(leaked[0].direction.z).toBeCloseTo(1);
    expect(clouds.list[0].centre.z).toBeCloseTo(leaked[0].position.z + steam.outM);
  });

  it('a pipe makes its next cloud only after a while, but every hit a jet; an extinguisher empties once; a restart refills', () => {
    const { leaks, leaked, shoot, clouds, wait } = setUp([pipe, onWall]);
    const hitPipe = () => shoot(at(0, 2.42, 5), at(0, 2.42, -0.15));
    const hitBottle = () => shoot(at(6, 1.2, 5), at(6, 1.2, -0.15));
    hitPipe();
    hitPipe(); // too soon even for a jet
    expect(leaked).toHaveLength(1);
    wait(steam.lifeSec);
    hitPipe();
    expect([leaked.length, clouds.list.length]).toEqual([2, 0]);
    wait(leakLooks.pipe.refillSec);
    hitPipe();
    expect([leaked.length, clouds.list.length]).toEqual([3, 1]);
    wait(steam.lifeSec);
    hitBottle();
    wait(100);
    hitBottle();
    expect([leaked.length, clouds.list.length]).toEqual([4, 0]);
    leaks.reset();
    hitBottle();
    expect([leaked.length, clouds.list.length]).toEqual([5, 1]);
  });

  it('a bullet stopped by the tank\'s box holes the tank inside it; one that hits the floor beside it does not', () => {
    const { leaked, shoot } = setUp([], [tank]);
    shoot(at(0, 1.2, -4), at(3, 0, -7));
    expect(leaked).toEqual([]);
    shoot(at(0, 1.2, -4), at(0, 1.2, -7.3));
    expect(leaked[0].kind).toBe('coolant');
    expect(leaked[0].position.distanceTo(at(0, 1.2, -7.3))).toBeLessThan(0.7);
  });

  it('a blast opens the nearest pieces it can see, not those behind a wall or out of reach', () => {
    const row = [0, 3, 6, 9].map((xM) => ({ ...pipe, id: `p${xM}`, xM }));
    const { events, leaked } = setUp(row);
    events.emit('grenade:exploded', { position: at(0, 0.5, -3), radiusM: 6 });
    expect(leaked).toEqual([]);
    events.emit('grenade:exploded', { position: at(0, 0.5, 2), radiusM: 6 });
    expect(leaked).toHaveLength(leakConfig.blastLeaks);
    expect(leaked.every(({ position }) => position.x < 4.6)).toBe(true);
  });

  it('a loose extinguisher is hit where it is now, and its jet moves with it', () => {
    const { events, leaks, leaked, rayGeometry, collision, shoot } = setUp([loose]);
    const props = new PropSystem(events, [loose], models, new PhysicsWorld(rapier, rayGeometry, 1 / 60), collision, () => 0.5);
    leaks.props = props;
    const scene = new Scene();
    const fx = new LeakFx(scene, events, collision);
    const [prop] = props.props;
    prop.rigid.setTranslation({ x: -3, y: 0.25, z: 3 }, true);
    props.update(1 / 60);
    shoot(at(-6, 0.25, 8), at(-6, 0.25, 0)); // where it stood
    expect(leaked).toEqual([]);
    shoot(at(-3, 0.25, 8), at(-3, 0.25, 3.1));
    expect(leaked.map(({ kind }) => kind)).toEqual(['extinguisher']);
    const jet = scene.children.find((child) => child instanceof Points && child.visible)!;
    expect(jet.position.distanceTo(at(-3, 0.25, 3.1))).toBeLessThan(1e-6);
    prop.body.centre.x += 1;
    fx.update(1 / 60);
    expect(jet.position.x).toBeCloseTo(-2);
    fx.update(leakLooks.extinguisher.jet.sec);
    expect(jet.visible).toBe(false);
  });

  it('in the chamber: everything that should leak is there, and its models are known', () => {
    const count = (kind: LeakKind) => [...chamberLevel.dressing, ...chamberLevel.boxes].filter(({ model }) => leakyModels[model ?? ''] === kind).length;
    expect(count('extinguisher')).toBe(9);
    expect(count('pipe')).toBeGreaterThan(40);
    expect([count('coolant'), count('gas')]).toEqual([2, 1]);
    expect(count('drum')).toBeGreaterThan(0);
  });
});
