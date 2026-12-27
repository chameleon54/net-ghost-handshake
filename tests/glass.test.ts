import { beforeAll, describe, expect, test } from 'vitest';
import { InstancedMesh, Matrix4, Object3D, PerspectiveCamera, Raycaster, Scene, Triangle, Vector3, type Mesh } from 'three';
import { GlassFx } from '../src/fx/glassFx';
import { EventBus } from '../src/core/events';
import type { RoomBox, RoomLayout } from '../src/data/greyboxRoom';
import { glassConfig } from '../src/config/glass';
import { noiseConfig } from '../src/config/noise';
import { Input } from '../src/core/input';
import { dirToWorld, toLocal, toWorld, yawRadOf } from '../src/level/boxShape';
import { GlassPanes, type GlassPane } from '../src/level/glass';
import { buildGreybox } from '../src/level/greybox';
import { GlassSystem } from '../src/level/glassSystem';
import { Navigation } from '../src/level/navigation';
import { Player } from '../src/player/player';
import { NoiseReporter } from '../src/stealth/noiseReporter';
import type { WeaponEvents } from '../src/weapons/events';
import { grenadeConfig } from '../src/config/grenade';
import { GrenadeSystem } from '../src/weapons/grenade/grenadeSystem';

// A 20 m by 20 m room cut in two by a wall along z = 0, with a 6 m gap in the middle filled by a floor-standing pane (index 2)
// and a raised pane (index 3) floating over the north half, like a parapet.
const layout: RoomLayout = { size: { widthM: 20, depthM: 20 }, floors: [], hazards: [] };
const boxes: RoomBox[] = [
  { kind: 'wall', xM: -6.5, zM: 0, widthM: 7, depthM: 0.4, heightM: 3 },
  { kind: 'wall', xM: 6.5, zM: 0, widthM: 7, depthM: 0.4, heightM: 3 },
  { kind: 'prop', xM: 0, zM: 0, widthM: 6, depthM: 0.2, heightM: 2.4, glass: true },
  { kind: 'prop', xM: 0, zM: -6, widthM: 4, depthM: 0.1, heightM: 1, yM: 4.5, glass: true },
];
const floorPane = 'glass-2/1'; // the 6 m pane is two sheets of 3 m; this one is x -3 to 0
const besidePane = 'glass-2/2';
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

const south = new Vector3(-1.5, 1.2, 5); // through the middle of the first sheet
const north = new Vector3(-1.5, 1.2, -5);

/** Shoots at glass of `pane` that still stands, near `nearM` along it (or anywhere left), until `done`. Returns the number of shots. */
function shootOut(events: EventBus<WeaponEvents>, pane: GlassPane, nearM: number, done: () => boolean): number {
  const lengthM = pane.box.widthM; // these panes run along their box's x
  const off = dirToWorld(pane.box, 0, 1);
  const square = [{ u: nearM, v: pane.box.heightM / 2 }];
  for (let shots = 0; ; shots++) {
    if (done()) return shots;
    const strip = pane.standing.filter((piece) => Math.abs(piece.seed.u - nearM) < 0.6);
    const left = pane.pieces.length === 0 ? square : (strip.length > 0 ? strip : pane.standing).map((piece) => piece.seed);
    const at = left[Math.floor(left.length / 2)];
    const spot = toWorld(pane.box, at.u - lengthM / 2, 0);
    const y = (pane.box.yM ?? 0) + at.v;
    shoot(events, new Vector3(spot.x + off.x * 2, y, spot.z + off.z * 2), new Vector3(spot.x - off.x * 2, y, spot.z - off.z * 2));
  }
}
const isOpen = (pane: GlassPane) => () => pane.broken || pane.blocks[0] !== pane.box;


describe('glass panes', () => {
  test('only solid glass boxes become panes, a long one as sheets that cover it, and the raised one does not stand on the floor', () => {
    const { level } = setup();
    expect(level.glass.panes.map((pane) => pane.id)).toEqual([floorPane, besidePane, raisedPane]);
    expect(level.floorGlass.map((pane) => pane.id)).toEqual([floorPane, besidePane]);
    const [first, second] = level.glass.panes;
    expect(first.bounds.min.x).toBeCloseTo(-3);
    expect(second.bounds.min.x - first.bounds.max.x).toBeCloseTo(glassConfig.sheetGapM);
    expect(second.bounds.max.x).toBeCloseTo(3);
  });

  test('a long pane that is turned, or thin along its other side, is split along its own length', () => {
    for (const [widthM, depthM] of [[12, 0.1], [0.1, 12]]) {
      const whole: RoomBox = { kind: 'prop', xM: 2, zM: -1, widthM, depthM, heightM: 1, yawDeg: 25, glass: true };
      const { panes } = new GlassPanes([whole]);
      expect(panes).toHaveLength(3);
      for (const pane of panes) {
        const middle = toLocal(whole, pane.box.xM, pane.box.zM);
        expect(widthM < depthM ? middle.x : middle.z).toBeCloseTo(0);
        expect(Math.max(pane.box.widthM, pane.box.depthM)).toBeLessThanOrEqual(glassConfig.sheetMaxM);
      }
      expect(toLocal(whole, panes[1].box.xM, panes[1].box.zM).x).toBeCloseTo(0);
    }
  });

  test('intact glass blocks walking but not rays; a sheet shot out blocks nothing, its neighbour still does', () => {
    const { level, events } = setup();
    new GlassSystem(events, level, Navigation.unavailable());
    const blocked = (x: number) => level.collision.overlapsCapsule(new Vector3(x, 0, 0), 0.3, 1.8, 0.01);
    expect(blocked(-1.5)).toBe(true);
    expect(level.collision.rayDistance(south, new Vector3(0, 0, -1), 20)).toBe(Infinity); // sight passes the glass
    const [pane] = level.glass.panes;
    shootOut(events, pane, 1.5, () => pane.broken);
    expect(blocked(-1.5)).toBe(false);
    expect(blocked(1.5)).toBe(true);
  });

  test('each bullet through glass takes pieces out; one through a hole does nothing; the rest falls when little is left', () => {
    const { level, events } = setup();
    new GlassSystem(events, level, Navigation.unavailable());
    const [pane] = level.glass.panes;
    const told: string[] = [];
    let fell = 0;
    for (const kind of ['glass:cracked', 'glass:broken'] as const) events.on(kind, ({ fallen, by }) => void (told.push(`${kind} by ${by}`), (fell += fallen.length)));
    shoot(events, south, north, 'enemy');
    expect(told).toEqual(['glass:cracked by enemy']);
    expect(pane.standing.length + fell).toBe(pane.pieces.length);
    shoot(events, south, north, 'enemy'); // through the hole
    expect(told).toHaveLength(1);
    expect(level.glass.intactOnSegment(south, north)).toBe(false);
    let leftBefore = 0;
    const shots = shootOut(events, pane, 1.5, () => {
      if (!pane.broken) leftBefore = pane.standing.length;
      return pane.broken;
    });
    expect(shots).toBeLessThan(25);
    expect(leftBefore / pane.pieces.length).toBeGreaterThan(glassConfig.restFallsShare); // it stood until the last hit
    expect(told.filter((line) => line.startsWith('glass:broken'))).toEqual(['glass:broken by player']);
    expect(fell).toBe(pane.pieces.length); // every piece fell once
    shoot(events, south, north);
    expect(told).toHaveLength(1 + shots);
  });

  test('enemies can hear Rook shoot glass, further when it comes down; not what an enemy breaks', () => {
    const { level, events } = setup();
    new GlassSystem(events, level, Navigation.unavailable());
    new NoiseReporter(events, () => south);
    const heard: string[] = [];
    events.on('noise:made', ({ kind, radiusM }) => heard.push(`${kind} ${radiusM}`));
    const [pane, beside] = level.glass.panes;
    shoot(events, south, north, 'enemy');
    expect(heard).toEqual([]);
    const shots = shootOut(events, pane, 1.5, () => pane.broken);
    expect(heard).toEqual([...Array<string>(shots - 1).fill(`glass-hit ${noiseConfig.glassHitM}`), `glass-break ${noiseConfig.glassBreakM}`]);
    expect(beside.hits).toBe(0);
  });

  test('a shot that stops before the pane, or flies beside it, does nothing', () => {
    const { level, events } = setup();
    new GlassSystem(events, level, Navigation.unavailable());
    shoot(events, south, new Vector3(-1.5, 1.2, 1)); // stops short of the pane
    shoot(events, south, new Vector3(8, 1.2, -5)); // crosses the wall line beside the first sheet
    expect(level.glass.panes[0].hits).toBe(0);
  });

  test('a blast shatters only the sheets in its radius, at once, and a reset puts them back', () => {
    const { level, events } = setup();
    const system = new GlassSystem(events, level, Navigation.unavailable());
    const by: string[] = [];
    events.on('glass:broken', ({ pane, by: who }) => by.push(`${pane.id} ${who}`));
    events.emit('grenade:exploded', { position: new Vector3(-2, 0.5, 1), radiusM: 1.5 });
    expect(by).toEqual([`${floorPane} blast`]); // the sheet beside it is 2.2 m away
    system.reset();
    expect(level.glass.panes.every((pane) => !pane.broken && pane.blocks[0] === pane.box)).toBe(true);
    expect(level.collision.overlapsCapsule(new Vector3(-1.5, 0, 0), 0.3, 1.8, 0.01)).toBe(true);
  });
});

describe('a grenade against glass (5.7)', () => {
  /** Rook stands `zM` south of the glass wall looking north through the first sheet; a grenade of his or an enemy's flies at it. */
  function throwing(zM: number) {
    const { level, events } = setup();
    new GlassSystem(events, level, Navigation.unavailable());
    const camera = new PerspectiveCamera();
    camera.position.set(-1.5, 1.2, zM);
    const nobody = { chest: (out: Vector3) => out.set(0, 0, 50), vulnerable: () => false, hurt: () => {} };
    const grenades = new GrenadeSystem(new Scene(), events, level.collision, camera, [], nobody, () => new Object3D());
    const broken: string[] = [];
    const heard: string[] = [];
    events.on('glass:broken', ({ pane, by }) => broken.push(`${pane.id} ${by}`));
    new NoiseReporter(events, () => new Vector3());
    events.on('noise:made', ({ kind }) => heard.push(kind));
    const fly = (seconds: number) => {
      for (let i = 0; i < Math.round(seconds * 60); i++) grenades.update(1 / 60);
    };
    return { level, events, grenades, broken, heard, fly };
  }

  test("Rook's smashes the whole sheet, is heard, and lands beyond at full speed", () => {
    const { grenades, events, broken, heard, fly } = throwing(3);
    events.emit('grenade:release', { fuseLeftSec: grenadeConfig.fuseSec });
    fly(0.4);
    expect(broken).toEqual([`${floorPane} player`]);
    expect(heard.some((kind) => kind.startsWith('glass'))).toBe(true);
    expect(grenades.livePositions()[0].z).toBeCloseTo(3 - 0.4 - grenadeConfig.throwSpeedMps * Math.cos(grenadeConfig.throwUpRad) * 0.4, 1); // as if no glass were there
  });

  test('glass closer than his hand breaks as well', () => {
    const { events, broken } = throwing(0.35);
    events.emit('grenade:release', { fuseLeftSec: grenadeConfig.fuseSec });
    expect(broken).toEqual([`${floorPane} player`]);
  });

  test("an enemy's smashes it too, but its noise is not Rook's; through the hole the next one touches nothing", () => {
    const { grenades, broken, heard, fly } = throwing(3);
    grenades.throwEnemyGrenade(new Vector3(-1.5, 1.5, -3), new Vector3(0, 2, 12));
    fly(0.5);
    grenades.throwEnemyGrenade(new Vector3(-1.5, 1.5, -3), new Vector3(0, 2, 12));
    fly(0.5);
    expect(broken).toEqual([`${floorPane} enemy`]);
    expect(heard.filter((kind) => kind.startsWith('glass'))).toEqual([]);
  });

  test('one that flies over the glass leaves it whole', () => {
    const { grenades, broken, fly } = throwing(3);
    grenades.throwEnemyGrenade(new Vector3(-1.5, 2.6, -3), new Vector3(0, 6, 8));
    fly(0.6);
    expect(broken).toEqual([]);
  });
});

// Rook walks at a window that is square to the walls or turned, cut a different way each time.
describe('walking through a hole', () => {
  const dt = 1 / 60;

  /** Walks Rook straight at the pane, `alongM` from its middle; true if he comes out behind it. */
  function walksThrough(level: ReturnType<typeof buildGreybox>, box: RoomBox, alongM: number): boolean {
    const input = new Input();
    input.enabled = true;
    const from = toWorld(box, alongM, 1.5);
    const player = new Player(level.collision, { xM: from.x, zM: from.z, yawRad: yawRadOf(box) });
    input.keyDown('KeyW');
    for (let i = 0; i < 1.5 / dt; i++) player.fixedUpdate(dt, input);
    return toLocal(box, player.position.x, player.position.z).z < -1;
  }

  test.each([0, 30, 77])('turned %d degrees: shut until the hole is wide enough, then clear across its width', (yawDeg) => {
    let holes = 0;
    for (let cut = 0; cut < 8; cut++) {
      const window = { id: `window-${cut}`, kind: 'prop', xM: 8, zM: 8, widthM: 4, depthM: 0.1, heightM: 2.4, yawDeg, glass: true } as RoomBox;
      const level = buildGreybox([boxes[0], window], { ...layout, size: { widthM: 40, depthM: 40 } });
      const events = new EventBus<WeaponEvents>();
      new GlassSystem(events, level, Navigation.unavailable());
      const [pane] = level.glass.panes;
      shootOut(events, pane, 2, () => pane.hits >= 2);
      if (pane.blocks[0] === window) expect(walksThrough(level, window, 0)).toBe(false); // a hole, but too small
      shootOut(events, pane, 2, isOpen(pane));
      if (pane.broken) continue;
      holes++;
      const ends = pane.blocks.map((block) => ({ middle: toLocal(window, block.xM, block.zM).x, half: block.widthM / 2 }));
      const left = ends.find(({ middle }) => middle < 0);
      const right = ends.find(({ middle }) => middle > 0);
      const fromM = left ? left.middle + left.half : -2;
      const toM = right ? right.middle - right.half : 2;
      expect(toM - fromM).toBeGreaterThanOrEqual(glassConfig.walkGapM - 1e-6);
      for (const at of [(fromM + toM) / 2, fromM + 0.31, toM - 0.31]) expect(walksThrough(level, window, at)).toBe(true);
      // Half onto the edge: he slides along it and through, or is stopped, but never ends up inside the glass.
      for (const block of pane.blocks) expect(walksThrough(level, window, toLocal(window, block.xM, block.zM).x)).toBe(false);
    }
    expect(holes).toBeGreaterThan(3);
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
    return { level, events, fx, shards: scene.children[0] as InstancedMesh, pane: level.glassMeshes.get(level.glass.panes[0].id)! };
  }

  /** Where every shard in use is. */
  const shardSpots = (shards: InstancedMesh): Vector3[] => {
    const matrix = new Matrix4();
    return Array.from({ length: shards.count }, (_, i) => (shards.getMatrixAt(i, matrix), matrix.clone()))
      .filter((m) => m.getMaxScaleOnAxis() > 0)
      .map((m) => new Vector3().setFromMatrixPosition(m));
  };

  test('the hole grows with each hit, and the last one leaves only teeth along the foot', () => {
    const { level, events, fx, shards, pane } = setupFx();
    const sheet = level.glass.panes[0];
    const paneM2 = 2 * sheet.box.widthM * 2.4; // both faces
    const whole = pane.geometry;
    let leftM2 = paneM2;
    shootOut(events, sheet, 1.5, () => {
      if (sheet.hits > 0 && !sheet.broken) {
        expect(drawnM2(pane)).toBeLessThan(leftM2);
        leftM2 = drawnM2(pane);
        expect(pane.children[0]).toBeDefined(); // the cracks
      }
      return sheet.broken;
    });
    pane.geometry.computeBoundingBox();
    expect(drawnM2(pane)).toBeLessThan(paneM2 * 0.1);
    expect(pane.geometry.boundingBox!.min.y).toBeCloseTo(0);
    expect(pane.geometry.boundingBox!.max.y).toBeLessThanOrEqual(glassConfig.toothMaxM + 1e-6);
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
    const { level, events, fx, shards } = setupFx([...boxes, slab]);
    const raised = level.glass.panes.find((pane) => pane.id === raisedPane)!;
    shootOut(events, raised, 2, () => raised.broken);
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
    navigation.setPane(floorPane, []);
    expect(reachesNorth()).toBe(true);
    navigation.setPane(floorPane, [level.glass.panes[0].box]);
    expect(reachesNorth()).toBe(false);
  });

  test('shooting: a route opens with the hole, not before, and a new run closes it', () => {
    const events = new EventBus<WeaponEvents>();
    const system = new GlassSystem(events, level, navigation);
    const [pane] = level.glass.panes;
    shootOut(events, pane, 1.5, () => {
      if (!isOpen(pane)()) expect(reachesNorth()).toBe(false);
      return isOpen(pane)();
    });
    expect(reachesNorth()).toBe(true);
    system.reset();
    expect(reachesNorth()).toBe(false);
  });

  test("an enemy's route through a hole keeps his body clear of the glass left beside it", async () => {
    for (const yawDeg of [0, 30, 77]) {
      for (let cut = 0; cut < 4; cut++) {
        const window = { id: `window-${cut}`, kind: 'prop', xM: 0, zM: 0, widthM: 4, depthM: 0.1, heightM: 2.4, yawDeg, glass: true } as RoomBox;
        const side = (alongM: number): RoomBox => ({ ...window, xM: toWorld(window, alongM, 0).x, zM: toWorld(window, alongM, 0).z, widthM: 14, glass: false });
        const room = buildGreybox([side(-9), side(9), window], layout);
        const routes = await Navigation.create(room.navigationGeometryWithoutFloorGlass, {}, room.floorGlass);
        const events = new EventBus<WeaponEvents>();
        new GlassSystem(events, room, routes);
        const [pane] = room.glass.panes;
        shootOut(events, pane, 2, isOpen(pane));
        const from = toWorld(window, 1.5, 2);
        const to = toWorld(window, -1.5, -2);
        const path: Vector3[] = [];
        routes.findPath(new Vector3(from.x, 0, from.z), new Vector3(to.x, 0, to.z), path);
        expect(Math.hypot(path[path.length - 1].x - to.x, path[path.length - 1].z - to.z)).toBeLessThan(0.3);
        for (let i = 1; i < path.length; i++) {
          for (let t = 0; t <= 1; t += 0.02) expect(room.collision.overlapsCapsule(path[i - 1].clone().lerp(path[i], t).setY(0), 0.3, 1.8, 0.05)).toBe(false);
        }
        routes.dispose();
      }
    }
  });

  test('opening a pane the mesh does not know does nothing', () => {
    navigation.setPane(raisedPane, []);
    expect(reachesNorth()).toBe(false);
  });

  test('a room without floor glass is not changed: the same geometry goes to the solo mesh', () => {
    const plain = buildGreybox([boxes[0], boxes[1]], layout);
    expect(plain.floorGlass).toEqual([]);
    expect(plain.navigationGeometryWithoutFloorGlass).toBe(plain.navigationGeometry);
  });
});
