import { beforeAll, describe, expect, test } from 'vitest';
import { InstancedMesh, Matrix4, Raycaster, Scene, Triangle, Vector3, type Mesh } from 'three';
import { GlassFx } from '../src/fx/glassFx';
import { EventBus } from '../src/core/events';
import type { RoomBox, RoomLayout } from '../src/data/greyboxRoom';
import { glassConfig } from '../src/config/glass';
import { dirToWorld } from '../src/level/boxShape';
import { buildGreybox } from '../src/level/greybox';
import { GlassSystem } from '../src/level/glassSystem';
import { Navigation } from '../src/level/navigation';
import type { WeaponEvents } from '../src/weapons/events';

// A 20 m by 20 m room cut in two by a wall along z = 0, with a 6 m gap in the middle filled by a floor-standing pane (index 2)
// and a raised pane (index 3) floating over the north half, like a parapet.
const layout: RoomLayout = { size: { widthM: 20, depthM: 20 }, floors: [], hazards: [] };
const boxes: RoomBox[] = [
  { kind: 'wall', xM: -6.5, zM: 0, widthM: 7, depthM: 0.4, heightM: 3 },
  { kind: 'wall', xM: 6.5, zM: 0, widthM: 7, depthM: 0.4, heightM: 3 },
  { kind: 'prop', xM: 0, zM: 0, widthM: 6, depthM: 0.2, heightM: 2.4, glass: true },
  { kind: 'prop', xM: 0, zM: -6, widthM: 4, depthM: 0.1, heightM: 1, yM: 4.5, glass: true },
];
const floorPane = 'glass-2';
const raisedPane = 'glass-3';

function setup() {
  const level = buildGreybox(boxes, layout);
  const events = new EventBus<WeaponEvents>();
  return { level, events };
}

/** A shot from `from` to `to`, as the shooters announce it. */
function shoot(events: EventBus<WeaponEvents>, from: Vector3, to: Vector3, shooter: 'player' | 'enemy' = 'player') {
  events.emit('shot:landed', { muzzle: from, end: to, hit: false, normal: new Vector3(0, 1, 0), shooter });
}

const south = new Vector3(0, 1.2, 5);
const north = new Vector3(0, 1.2, -5);

describe('glass panes', () => {
  test('only solid glass boxes become panes, and the raised one does not stand on the floor', () => {
    const { level } = setup();
    expect(level.glass.panes.map((pane) => pane.id)).toEqual([floorPane, raisedPane]);
    expect(level.floorGlass.map((pane) => pane.id)).toEqual([floorPane]);
  });

  test('intact glass blocks walking but not rays; a broken pane blocks nothing', () => {
    const { level, events } = setup();
    new GlassSystem(events, level, Navigation.unavailable());
    expect(level.collision.overlapsCapsule(new Vector3(0, 0, 0), 0.3, 1.8, 0.01)).toBe(true);
    expect(level.collision.rayDistance(south, new Vector3(0, 0, -1), 20)).toBe(Infinity); // sight passes the glass
    for (let i = 0; i < glassConfig.hitsToBreak; i++) shoot(events, south, north);
    expect(level.glass.panes[0].broken).toBe(true);
    expect(level.collision.overlapsCapsule(new Vector3(0, 0, 0), 0.3, 1.8, 0.01)).toBe(false);
  });

  test('every bullet goes through, the last hit shatters the pane, and later bullets add nothing', () => {
    const { level, events } = setup();
    new GlassSystem(events, level, Navigation.unavailable());
    const cracked: number[] = [];
    const broken: string[] = [];
    events.on('glass:cracked', ({ hits }) => void cracked.push(hits));
    events.on('glass:broken', ({ pane, by }) => broken.push(`${pane.id} by ${by}`));
    for (let i = 0; i < glassConfig.hitsToBreak + 2; i++) shoot(events, south, north, 'enemy');
    expect(cracked).toEqual([1, 2, 3]);
    expect(broken).toEqual([`${floorPane} by enemy`]);
  });

  test('a shot that stops before the pane, or flies beside it, does nothing', () => {
    const { level, events } = setup();
    new GlassSystem(events, level, Navigation.unavailable());
    shoot(events, south, new Vector3(0, 1.2, 1)); // stops short of the pane
    shoot(events, south, new Vector3(8, 1.2, -5)); // crosses the wall line beside the pane (x = 8 is wall, not glass)
    expect(level.glass.panes[0].hits).toBe(0);
  });

  test('a blast shatters only the panes in its radius, at once, and a reset puts them back', () => {
    const { level, events } = setup();
    const system = new GlassSystem(events, level, Navigation.unavailable());
    const by: string[] = [];
    events.on('glass:broken', ({ pane, by: who }) => by.push(`${pane.id} ${who}`));
    events.emit('grenade:exploded', { position: new Vector3(0, 0.5, 2), radiusM: 3 });
    expect(by).toEqual([`${floorPane} blast`]); // the raised pane is 8 m away
    expect(level.glass.panes[1].broken).toBe(false);
    system.reset();
    expect(level.glass.panes.every((pane) => !pane.broken)).toBe(true);
    expect(level.collision.overlapsCapsule(new Vector3(0, 0, 0), 0.3, 1.8, 0.01)).toBe(true);
  });

  test('a pane an enemy line crosses is found, a broken one is not', () => {
    const { level } = setup();
    expect(level.glass.intactOnSegment(south, north)).toBe(true);
    level.glass.blast(new Vector3(0, 0, 0), 1);
    expect(level.glass.intactOnSegment(south, north)).toBe(false);
  });
});

describe('glass effects', () => {
  /** The glass a mesh draws, both faces, in square metres. */
  const drawnM2 = (mesh: Mesh): number => {
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const position = geometry.getAttribute('position');
    const triangle = new Triangle();
    let areaM2 = 0;
    for (let i = 0; i < position.count; i += 3) areaM2 += triangle.setFromAttributeAndIndices(position, i, i + 1, i + 2).getArea();
    return areaM2;
  };

  function setupFx(roomBoxes: RoomBox[] = boxes) {
    const level = buildGreybox(roomBoxes, layout);
    const events = new EventBus<WeaponEvents>();
    const scene = new Scene();
    const fx = new GlassFx(scene, events, level.glassMeshes, level.collision);
    new GlassSystem(events, level, Navigation.unavailable());
    return { level, events, fx, shards: scene.children[0] as InstancedMesh, pane: level.glassMeshes.get(floorPane)! };
  }

  /** Where every shard in use is. */
  const shardSpots = (shards: InstancedMesh): Vector3[] => {
    const matrix = new Matrix4();
    return Array.from({ length: shards.count }, (_, i) => (shards.getMatrixAt(i, matrix), matrix.clone()))
      .filter((m) => m.getMaxScaleOnAxis() > 0)
      .map((m) => new Vector3().setFromMatrixPosition(m));
  };

  test('the hole grows with each hit, and the last one leaves only teeth along the bottom', () => {
    const { events, fx, shards, pane } = setupFx();
    const paneM2 = 2 * 6 * 2.4; // both faces
    const whole = pane.geometry;
    shoot(events, south, north);
    let leftM2 = drawnM2(pane);
    expect(leftM2).toBeLessThan(paneM2);
    expect(leftM2).toBeGreaterThan(paneM2 * 0.8);
    expect(pane.children[0].visible).toBe(true); // the cracks
    for (let hit = 2; hit < glassConfig.hitsToBreak; hit++) {
      shoot(events, south, north);
      expect(drawnM2(pane)).toBeLessThan(leftM2);
      leftM2 = drawnM2(pane);
    }
    expect(leftM2).toBeGreaterThan(paneM2 * 0.5); // still a pane until the last hit
    shoot(events, south, north);
    pane.geometry.computeBoundingBox();
    expect(drawnM2(pane)).toBeLessThan(paneM2 * 0.1);
    expect(pane.geometry.boundingBox!.min.y).toBeCloseTo(0);
    expect(pane.geometry.boundingBox!.max.y).toBeLessThanOrEqual(glassConfig.toothMaxM + 1e-6);
    expect(pane.children[0].visible).toBe(false);
    fx.update(0.01);
    expect(shards.visible).toBe(true);
    for (let t = 0; t < glassConfig.shardLifeSec * 1.3; t += 0.05) fx.update(0.05);
    expect(shards.visible).toBe(false); // gone after a while
    fx.clear();
    expect(pane.geometry).toBe(whole); // a new run: whole again
    expect(pane.children.length).toBe(0);
  });

  test('a blast shatters an untouched pane straight to teeth', () => {
    const { events, pane } = setupFx();
    events.emit('grenade:exploded', { position: new Vector3(0, 0.5, 2), radiusM: 5 });
    pane.geometry.computeBoundingBox();
    expect(pane.geometry.boundingBox!.max.y).toBeLessThanOrEqual(glassConfig.toothMaxM + 1e-6);
  });

  test('a turned pane breaks where it stands, facing outward, on either of its long sides', () => {
    for (const [widthM, depthM] of [[4, 0.2], [0.2, 4]]) {
      const turned: RoomBox = { kind: 'prop', xM: 3, zM: 2, widthM, depthM, heightM: 2, yawDeg: 30, glass: true };
      const { events, pane } = setupFx([boxes[0], boxes[1], turned]);
      const normal = dirToWorld(turned, widthM < depthM ? 1 : 0, widthM < depthM ? 0 : 1);
      const from = new Vector3(3 + normal.x * 3, 1, 2 + normal.z * 3);
      const to = new Vector3(3 - normal.x * 3, 1, 2 - normal.z * 3);
      shoot(events, from, to);
      const position = pane.geometry.getAttribute('position');
      const normals = pane.geometry.getAttribute('normal');
      expect(position.count).toBeGreaterThan(0);
      const [a, b, c, n] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
      for (let i = 0; i < position.count; i += 3) {
        const offM = (position.getX(i) - 3) * normal.x + (position.getZ(i) - 2) * normal.z;
        expect(Math.abs(offM)).toBeCloseTo(glassConfig.drawnThicknessM / 2, 5);
        // Each triangle must turn the way its normal says, or it would not be drawn from that side.
        a.fromBufferAttribute(position, i);
        b.fromBufferAttribute(position, i + 1).sub(a);
        c.fromBufferAttribute(position, i + 2).sub(a);
        expect(b.cross(c).dot(n.fromBufferAttribute(normals, i))).toBeGreaterThanOrEqual(-1e-9);
        expect(Math.sign(offM)).toBe(Math.sign(n.x * normal.x + n.z * normal.z));
      }
      // The hole is where the bullet went: through the pane's middle at 1 m.
      const ray = new Raycaster(from, to.clone().sub(from).normalize());
      expect(ray.intersectObject(pane, false)).toEqual([]);
    }
  });

  test('pieces of a raised pane land on what is under them, and the pool never grows', () => {
    const slab: RoomBox = { kind: 'wall', xM: 0, zM: -6, widthM: 12, depthM: 7, heightM: 0.4, yM: 4.1 };
    const { events, fx, shards } = setupFx([...boxes, slab]);
    for (let i = 0; i < glassConfig.hitsToBreak; i++) shoot(events, new Vector3(0, 5, -4), new Vector3(0, 5, -8));
    for (let t = 0; t < 2; t += 0.02) fx.update(0.02);
    const spots = shardSpots(shards);
    expect(spots.length).toBeGreaterThan(20);
    for (const spot of spots) expect(spot.y).toBeCloseTo(4.5, 1);
    events.emit('grenade:exploded', { position: new Vector3(0, 2, -3), radiusM: 20 });
    fx.update(0.01);
    expect(shardSpots(shards).length).toBeLessThanOrEqual(glassConfig.maxShards);
    fx.clear();
    expect(shardSpots(shards)).toEqual([]); // none left to show up when the next pane breaks
  });
});

describe('navigation through a broken floor pane', () => {
  let navigation: Navigation;
  let level: ReturnType<typeof buildGreybox>;
  beforeAll(async () => {
    level = buildGreybox(boxes, layout);
    navigation = await Navigation.create(level.navigationGeometryWithoutFloorGlass, {}, level.floorGlass);
  });

  /** True if a route from the south half reaches the north half. */
  const reachesNorth = (): boolean => {
    const path: Vector3[] = [];
    navigation.findPath(new Vector3(0, 0, 5), new Vector3(0, 0, -5), path);
    return path.length > 0 && Math.hypot(path[path.length - 1].x, path[path.length - 1].z + 5) < 0.6;
  };

  test('the pane is a wall while whole, a gap once opened, and a wall again when closed', () => {
    expect(reachesNorth()).toBe(false);
    navigation.openPane(floorPane);
    expect(reachesNorth()).toBe(true);
    navigation.closePane(floorPane);
    expect(reachesNorth()).toBe(false);
  });

  test('opening a pane the mesh does not know does nothing', () => {
    navigation.openPane(raisedPane);
    expect(reachesNorth()).toBe(false);
  });

  test('a room without floor glass is not changed: the same geometry goes to the solo mesh', () => {
    const plain = buildGreybox([boxes[0], boxes[1]], layout);
    expect(plain.floorGlass).toEqual([]);
    expect(plain.navigationGeometryWithoutFloorGlass).toBe(plain.navigationGeometry);
  });
});
