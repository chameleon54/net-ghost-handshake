import { beforeAll, describe, expect, it } from 'vitest';
import { Box3, Vector3, type BufferAttribute } from 'three';
import { chamberLevel } from '../src/data/chamber';
import { equipmentSizeM, signDefs } from '../src/data/codeModels';
import { propKinds } from '../src/config/props';
import { equipmentParts } from '../src/life/equipment';
import { levelLayout, spotRad } from '../src/level/levelData';
import { buildGreybox } from '../src/level/greybox';
import { Navigation } from '../src/level/navigation';
import { CoverPoints, levelCover, type CoverPoint } from '../src/level/cover';
import { Input } from '../src/core/input';
import { Player } from '../src/player/player';
import { LedgeProbe } from '../src/player/mantle';
import { fallDamage } from '../src/player/fall';
import { EventBus } from '../src/core/events';
import { StandInEnemy, type StandInShot } from '../src/enemies/standInEnemy';
import { StandInWorld } from '../src/enemies/standInWorld';
import { SquadCoordinator } from '../src/squad/squadCoordinator';
import { StoreyPush } from '../src/squad/storeyPush';
import { aggressionConfig } from '../src/config/aggression';
import { aggressionSetting } from '../src/config/aggression';
import { loopConfig } from '../src/config/loop';
import { grenadeConfig } from '../src/config/grenade';
import { playerConfigDefaults } from '../src/config/player';
import { standInConfig } from '../src/config/standInEnemy';
import type { WeaponEvents } from '../src/weapons/events';

// The grey-box central chamber (5.3, decision 274; layout.md pass 3): the checks a test can make of "three entrances,
// looping routes, no campable chokepoint". How it plays is the owner's playtest.

const level = buildGreybox(chamberLevel.boxes, levelLayout(chamberLevel));
let navigation: Navigation;
let cover: CoverPoint[];
const upM = 4.5;
const route: Vector3[] = [];

/** Just inside each floor door, at chest height: what "seeing a door" means here. */
const doorMouths = {
  N: new Vector3(6, 1.2, -11.5),
  S: new Vector3(-6, 1.2, 11.5),
  W: new Vector3(-14.5, 1.2, 5),
  E: new Vector3(14.5, 1.2, 3),
};
/** In each alcove, where a squad gathers. */
const alcoves = { N: new Vector3(6, 0, -13.8), S: new Vector3(-6, 0, 13.5), W: new Vector3(-16.5, 0, 5), E: new Vector3(16.5, 0, 3) };

/** True if nothing stands between the two points. */
function clear(from: Vector3, to: Vector3): boolean {
  const direction = to.clone().sub(from);
  const m = direction.length();
  return level.collision.rayDistance(from, direction.normalize(), m) >= m - 0.05;
}

/** The route's end is within `withinM` of `to` (the navigation mesh got there). */
function reaches(from: Vector3, to: Vector3, withinM = 0.5): boolean {
  return navigation.findPath(from, to, route) && route.length > 0 && route[route.length - 1].distanceTo(to) <= withinM;
}

beforeAll(async () => {
  navigation = await Navigation.create(level.navigationGeometry);
  const onMesh = new Vector3();
  cover = levelCover(chamberLevel).filter((p) => {
    const feet = new Vector3(p.xM, p.yM ?? 0, p.zM);
    return navigation.closestPoint(feet, onMesh) && Math.hypot(onMesh.x - feet.x, onMesh.z - feet.z) < 0.05 && Math.abs(onMesh.y - feet.y) < 0.5;
  });
});

describe('the central chamber (5.3)', () => {
  it('loads through the checker with its four entrances, spawns and pieces', () => {
    expect(chamberLevel.name).toBe('chamber');
    expect(chamberLevel.arrivals).toHaveLength(4);
    expect(chamberLevel.spawns).toHaveLength(8);
    expect(chamberLevel.boxes.filter((b) => b.glass)).toHaveLength(23); // the splash screen, the core's three faces (5.4) and the ring's 19 windows (5.7)
  });

  it('routes from every alcove to the middle, the laptop bench, the stairs and every other alcove', () => {
    const targets = [new Vector3(-1, 0, 6), new Vector3(-7.5, 0, -2.4), new Vector3(-14.25, 0, 0), ...Object.values(alcoves)];
    for (const [name, from] of Object.entries(alcoves)) {
      for (const to of targets) expect(reaches(from, to), `${name} alcove to (${to.x}, ${to.z})`).toBe(true);
    }
  });

  it('routes from the floor up both stairs to the catwalk, the core and every side of the ring, and back down (5.3b)', () => {
    const places = { 'NW catwalk': [-8, upM, -11], core: [4, upM, -7.8], 'ring W': [-16.5, upM, 0], 'ring S': [0, upM, 13.5], 'ring E': [16.5, upM, -6] } as const;
    for (const [name, [x, y, z]] of Object.entries(places)) {
      const up = new Vector3(x, y, z);
      expect(reaches(alcoves.W, up, 1), `W alcove up to ${name}`).toBe(true);
      expect(reaches(up, alcoves.S, 1), `${name} down to S alcove`).toBe(true);
    }
  });

  it("a route over the floor is at floor height (not the mesh's lifted one), and up the stairs it rises to the catwalk", () => {
    expect(navigation.findPath(alcoves.W, new Vector3(-1, 0, 6), route)).toBe(true);
    for (const p of route) expect(Math.abs(p.y)).toBeLessThan(0.05);
    expect(navigation.findPath(alcoves.W, new Vector3(-8, upM, -11), route)).toBe(true);
    expect(Math.max(...route.map((p) => p.y))).toBeCloseTo(upM, 0);
  });

  it('almost no spot on the floor sees all four doors; the core cannot see the north door', () => {
    let points = 0;
    let seeAllFour = 0;
    for (let x = -14.5; x <= 14.5; x += 1) {
      for (let z = -11.5; z <= 11.5; z += 1) {
        const feet = new Vector3(x, 0, z);
        if (level.collision.overlapsCapsule(feet, 0.3, 1.8, 0.01)) continue; // inside a piece
        const eyes = new Vector3(x, 1.6, z);
        const seen = Object.values(doorMouths).filter((door) => clear(eyes, door)).length;
        if (seen === 4) seeAllFour++;
        points++;
      }
    }
    expect(points).toBeGreaterThan(400);
    // Glass never blocks sight (5.4), so the splash screen no longer hides the far north-west corner from the east door: exactly
    // two spots there (-12.5, -8.5 and -10.5, -11.5) now see all four. Raise this only on purpose (decision 283, for the owner).
    expect(seeAllFour).toBeLessThanOrEqual(2);
    for (let x = -1; x <= 9; x += 1) for (let z = -11.5; z <= -7.5; z += 1) expect(clear(new Vector3(x, upM + 1.6, z), doorMouths.N)).toBe(false);
  });

  it('has cover on the floor and upstairs that enemies can reach', () => {
    expect(cover.length).toBeGreaterThanOrEqual(60);
    const unreachable = cover.filter((p) => !reaches(alcoves.W, new Vector3(p.xM, p.yM ?? 0, p.zM), standInConfig.coverArriveM));
    expect(unreachable).toEqual([]);
  });
});

describe('Rook in the chamber (5.3)', () => {
  const dtSec = 1 / 60;
  /**
   * Rook at (x, y, z) facing `yawRad`, holding W (and Shift to sprint) for `seconds`: where he ended, and how long he was
   * off the ground on the way.
   */
  const walk = (xM: number, zM: number, yawRad: number, seconds: number, y = 0, sprint = false) => {
    const input = new Input();
    input.enabled = true;
    const player = new Player(level.collision, { xM, zM, yawRad });
    player.position.y = y;
    input.keyDown('KeyW');
    if (sprint) input.keyDown('ShiftLeft');
    let airSec = 0;
    for (let i = 0; i < Math.round(seconds / dtSec); i++) {
      player.fixedUpdate(dtSec, input);
      if (!player.grounded) airSec += dtSec;
    }
    return { at: player.position, airSec };
  };
  // A flight is 9 m long: at walking speed (4 m/s) about 2.3 s, sprinting (6.5 m/s) about 1.4 s.

  it('walks up the west stairs at walking speed onto the NW catwalk, and back down without skipping', () => {
    const up = walk(-14.25, 0, 0, 2.9); // facing north
    expect(up.at.y).toBeCloseTo(upM, 1);
    expect(up.at.z).toBeLessThan(-10);
    expect(up.airSec).toBe(0);
    const down = walk(-14.25, -10.8, Math.PI, 2.9, upM); // facing south from the catwalk
    expect(down.at.y).toBeCloseTo(0, 1);
    expect(down.at.z).toBeGreaterThan(-1);
    expect(down.airSec).toBeLessThan(0.05); // it stays on the ramp (at most a frame stepping onto it), no hops
  });

  it('sprints up and down the stairs at sprinting speed', () => {
    expect(walk(-14.25, 0, 0, 1.9, 0, true).at.y).toBeCloseTo(upM, 1);
    const down = walk(-14.25, -10.8, Math.PI, 1.9, upM, true);
    expect(down.at.y).toBeCloseTo(0, 1);
    expect(down.airSec).toBeLessThan(0.05);
  });

  it('walks up the south stairs to the landing and through the doorway into the ring', () => {
    const up = walk(3.5, 11.25, -Math.PI / 2, 2.9); // facing east
    expect(up.at.y).toBeCloseTo(upM, 1);
    expect(up.at.x).toBeGreaterThan(13);
    const ring = walk(14, 11.25, Math.PI, 2, upM); // facing south, through the doorway
    expect(ring.at.y).toBeCloseTo(upM, 1);
    expect(ring.at.z).toBeGreaterThan(12.5);
  });

  it("still falls off a real edge: through the NE catwalk's climb gap he drops onto the 3 m cabinet, not snapped", () => {
    const off = walk(11.75, -11, Math.PI, 2, upM); // facing south, through the gap in the parapet
    expect(off.at.y).toBeLessThan(upM - 1);
  });

  it('climbs the plant room with Space held: cooling unit, power cabinet, then the NE catwalk through the parapet gap', () => {
    const input = new Input();
    input.enabled = true;
    const player = new Player(level.collision, { xM: 11.75, zM: -7, yawRad: 0 }); // facing north at the cooling unit
    input.keyDown('KeyW');
    let highestM = 0;
    for (let i = 0; i < Math.round(6 / dtSec); i++) {
      // A fresh press of Space every half second (a climb starts on a press), held in between so it climbs, not vaults.
      if (i % 30 === 0) {
        input.keyUp('Space');
        input.keyDown('Space');
      }
      player.fixedUpdate(dtSec, input);
      highestM = Math.max(highestM, player.position.y);
    }
    expect(highestM).toBeCloseTo(upM, 1);
    expect(player.position.y).toBeCloseTo(upM, 1);
    expect(player.position.z).toBeLessThan(-10); // on the catwalk, past its edge
  });

  it("the steps are drawn but not solid, and each stair's ramp is solid but not drawn", () => {
    const steps = chamberLevel.boxes.filter((b) => b.label.includes('stairs step'));
    const ramps = chamberLevel.boxes.filter((b) => b.ramp);
    expect(steps).toHaveLength(36);
    expect(steps.every((b) => b.solid === false && b.drawn !== false)).toBe(true);
    expect(ramps.map((b) => b.ramp)).toEqual(['north', 'east']);
    expect(ramps.every((b) => b.drawn === false && b.solid !== false)).toBe(true);
  });
});

describe('a squad in the chamber (5.3)', () => {
  it('an enemy waiting in cover below climbs to Rook on the ring after the push time, and stays up there (the storey push, decision 277)', () => {
    aggressionSetting.current = 'assertive';
    const at = new Vector3(-3, upM, 14.5); // the ring's south walkway: no cover up there
    const rook = { position: at, eyeHeightNowM: 1.05, eyes: new Vector3(at.x, at.y + 1.05, at.z), forward: new Vector3(0, 0, -1), inView: () => true, exposure: 0.9, movingFast: false };
    const points = new CoverPoints(cover, level.collision);
    const squad = new SquadCoordinator();
    const world = new StandInWorld(new EventBus<WeaponEvents>(), level.collision, navigation, points, rook, () => {}, () => [], Math.random, squad);
    const enemy = new StandInEnemy(spotRad(chamberLevel.spawns[2]), world);
    world.squadmates = [enemy];
    const push = new StoreyPush();
    const shot = { kind: 'rifle-shot' as const, position: rook.position, radiusM: 80 };
    const stepSec = 1 / loopConfig.updateRateHz;
    let sentAtSec = Infinity;
    let upAtSec = Infinity;
    for (let i = 0; i < 90 * loopConfig.updateRateHz; i++) {
      const t = i * stepSec;
      if (i % loopConfig.updateRateHz === 0) enemy.hear(shot, at.y);
      squad.update(stepSec, rook.position, false);
      const sent = push.update(stepSec, at.y, [enemy], aggressionConfig.assertive, 2, 6);
      if (sent) {
        sent.beginClimb();
        sentAtSec = Math.min(sentAtSec, t);
      }
      enemy.update(stepSec, rook.position);
      world.glimpse(enemy, stepSec);
      if (enemy.feet.y > upM - 0.3) upAtSec = Math.min(upAtSec, t);
    }
    expect(sentAtSec).toBeGreaterThanOrEqual(aggressionConfig.assertive.storeyPushAfterSec);
    expect(upAtSec).toBeLessThan(sentAtSec + 25);
    expect(enemy.feet.y).toBeGreaterThan(upM - 0.3); // and it is still up there at the end: it did not pick cover back on the floor
    expect(enemy.isClimbing).toBe(false);
  });

  it('an enemy sent to cover on the upper level climbs the west stairs and ends up near Rook on the catwalk (5.3b)', () => {
    aggressionSetting.current = 'relentless';
    const at = new Vector3(-8, upM, -11);
    const rook = { position: at, eyeHeightNowM: 1.6, eyes: new Vector3(at.x, at.y + 1.6, at.z), forward: new Vector3(0, 0, 1), inView: () => false, exposure: 0.9, movingFast: false };
    const points = new CoverPoints(cover, level.collision);
    const squad = new SquadCoordinator();
    const world = new StandInWorld(new EventBus<WeaponEvents>(), level.collision, navigation, points, rook, () => {}, () => [], Math.random, squad);
    const enemy = new StandInEnemy(spotRad(chamberLevel.spawns[2]), world);
    world.squadmates = [enemy];
    const shot = { kind: 'rifle-shot' as const, position: rook.position, radiusM: 80 };
    const stepSec = 1 / loopConfig.updateRateHz;
    enemy.hear(shot, at.y);
    const upstairs = cover.filter((p) => (p.yM ?? 0) > 0);
    expect(upstairs.length).toBeGreaterThan(5);
    const goal = upstairs.reduce((a, b) => (Math.hypot(a.xM - at.x, a.zM - at.z) < Math.hypot(b.xM - at.x, b.zM - at.z) ? a : b));
    enemy.beginFlank(goal);
    let highestM = 0;
    let topAtSec = Infinity;
    for (let i = 0; i < 60 * loopConfig.updateRateHz; i++) {
      squad.update(stepSec, rook.position, false);
      enemy.update(stepSec, rook.position);
      world.glimpse(enemy, stepSec);
      highestM = Math.max(highestM, enemy.feet.y);
      if (highestM > upM - 0.3 && topAtSec === Infinity) topAtSec = i * stepSec;
    }
    expect(topAtSec).toBeLessThan(11); // at stair speed: the ramp must not hold it back (it took 12 s and more when it was pushed down the slope)
    expect(highestM).toBeGreaterThan(upM - 0.3);
    expect(enemy.feet.y).toBeGreaterThan(upM - 0.3); // and it stays up there
    expect(Math.hypot(enemy.feet.x - at.x, enemy.feet.z - at.z)).toBeLessThan(8); // close to Rook on the catwalk
  });

  it('four enemies from the alcoves wake, reach cover and fire at Rook standing at the start', () => {
    aggressionSetting.current = 'assertive';
    const start = spotRad(chamberLevel.start);
    const rook = {
      position: new Vector3(start.xM, 0, start.zM),
      eyeHeightNowM: 1.6,
      eyes: new Vector3(start.xM, 1.6, start.zM),
      forward: new Vector3(0, 0, -1),
      inView: () => true,
      exposure: 0.9,
      movingFast: false,
    };
    const points = new CoverPoints(cover, level.collision);
    const squad = new SquadCoordinator();
    const shots: StandInShot[] = [];
    const members = chamberLevel.spawns.slice(0, 4).map((spawn) => {
      const world = new StandInWorld(new EventBus<WeaponEvents>(), level.collision, navigation, points, rook, () => {}, () => [], Math.random, squad);
      const fire = world.fire.bind(world);
      world.fire = (enemy, shot) => {
        shots.push(shot);
        fire(enemy, shot);
      };
      return { enemy: new StandInEnemy(spotRad(spawn), world), world };
    });
    const enemies = members.map((m) => m.enemy);
    for (const m of members) m.world.squadmates = enemies;
    const shot = { kind: 'rifle-shot' as const, position: rook.position, radiusM: 60 };
    const stepSec = 1 / loopConfig.updateRateHz;
    for (let i = 0; i < 20 * loopConfig.updateRateHz; i++) {
      if (i % (2 * loopConfig.updateRateHz) === 0) for (const e of enemies) e.hear(shot);
      squad.update(stepSec, rook.position, false);
      for (const { enemy, world } of members) {
        enemy.update(stepSec, rook.position);
        world.glimpse(enemy, stepSec);
      }
    }
    expect(enemies.every((e) => e.awake)).toBe(true);
    expect(enemies.filter((e) => e.cover !== null).length).toBeGreaterThanOrEqual(3);
    expect(shots.length).toBeGreaterThan(0);
  });
});

describe('the structure (5.7 part B)', () => {
  const named = (start: string) => chamberLevel.boxes.filter((box) => box.id.startsWith(start));

  it('the server core has glass too high to climb, open above, and stays open to both catwalks', () => {
    const panes = named('core-glass-');
    expect(panes).toHaveLength(3);
    for (const pane of panes) expect(pane.heightM).toBeGreaterThan(playerConfigDefaults.climbMaxHeightM);
    const eye = new Vector3(4, upM + 1.6, -8);
    expect(level.collision.rayDistance(eye, new Vector3(0, 1, 0), 10)).toBeCloseTo(9 - upM - 1.6, 1); // the hall's ceiling, not a roof
    // the way in from each catwalk (the east one is narrower: the maintenance cupboard stands in it)
    for (const [x, way] of [[-3, 1], [11, -1]]) expect(level.collision.rayDistance(new Vector3(x, upM + 1, -10.4), new Vector3(way, 0, 0), 2)).toBeGreaterThanOrEqual(2);
  });

  it('a frame post stands at every joint of the core’s glass, and the window bays are at most one sheet (4 m) wide', () => {
    const joints = level.glass.panes.filter((pane) => pane.id.startsWith('core-glass-s')).slice(1).map((pane) => pane.bounds.min.x);
    for (const x of joints) expect(named('core-post-').some((post) => Math.abs(post.xM - x) < post.widthM / 2)).toBe(true);
    for (const side of ['w', 'e', 's']) {
      const at = named(`ring-${side}-post-`).map((post) => (side === 's' ? post.xM : post.zM));
      at.slice(1).forEach((spot, i) => expect(spot - at[i]).toBeLessThanOrEqual(4 + 1e-6));
    }
  });

  it('gives the enemies no new cover, and takes only the two spots behind the ends of the parapets, where posts stand now', () => {
    const without = { ...chamberLevel, boxes: chamberLevel.boxes.filter((box) => !['ring windows', 'wall fins', 'server core frame'].includes(box.group ?? '')) };
    expect(chamberLevel.boxes.length - without.boxes.length).toBeGreaterThan(40);
    const now = levelCover(chamberLevel);
    const before = levelCover(without);
    expect(now.filter((spot) => !before.some((b) => b.xM === spot.xM && b.zM === spot.zM && b.facingYawRad === spot.facingYawRad))).toEqual([]);
    const lost = before.filter((spot) => !now.some((b) => b.xM === spot.xM && b.zM === spot.zM && b.facingYawRad === spot.facingYawRad));
    expect(lost.map(({ zM, yM }) => [zM, yM])).toEqual([[-10.05, upM], [-10.05, upM]]);
  });
});

describe("the glass in the ring's windows (5.7 part C)", () => {
  // Its own copy of the room, because its glass gets broken.
  const room = buildGreybox(chamberLevel.boxes, levelLayout(chamberLevel));
  const windows = room.glass.panes.filter((pane) => pane.id.startsWith('ring-'));
  const setBroken = (broken: boolean) => {
    if (broken) for (const pane of windows) room.glass.shatter(pane);
    else room.glass.reset();
    room.collision.setGlass(room.glassGeometry());
  };
  /** In the ring in front of a window, `asideM` along it from its middle, turned `turnRad` from facing the hall. */
  const inFront = ({ box }: (typeof windows)[number], asideM = 0, turnRad = 0) => {
    const south = box.zM > 12;
    const side = Math.sign(box.xM); // west -1, east 1
    return south
      ? { xM: box.xM + asideM, zM: box.zM + 0.55, yawRad: turnRad } // facing north
      : { xM: box.xM + side * 0.55, zM: box.zM + asideM, yawRad: (side * Math.PI) / 2 + turnRad };
  };
  const press = (start: { xM: number; zM: number; yawRad: number }, seconds: number, y = upM) => {
    const input = new Input();
    input.enabled = true;
    const player = new Player(room.collision, start);
    player.position.y = y;
    const landings: number[] = [];
    player.onLanded = (speedMps) => landings.push(speedMps);
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      if (i === 10) input.keyDown('Space');
      if (i === 13) input.keyUp('Space');
      player.fixedUpdate(1 / 60, input);
    }
    return { player, landings };
  };

  it('every bay has one pane, and each is a single sheet', () => {
    expect(windows).toHaveLength(19);
  });

  it('nobody can vault, climb or walk through whole glass, wherever he stands and however he turns', () => {
    setBroken(false);
    const ledges = new LedgeProbe(room.collision);
    for (const pane of windows) {
      for (const aside of [-1.6, -0.8, 0, 0.8, 1.6]) {
        for (const turn of [-0.9, -0.4, 0, 0.4, 0.9]) {
          const { xM, zM, yawRad } = inFront(pane, aside, turn);
          expect(ledges.probe(new Vector3(xM, upM, zM), yawRad, playerConfigDefaults.heightM), `${pane.id} ${aside} ${turn}`).toBeNull();
        }
      }
    }
    const { player } = press(inFront(windows[2]), 1);
    expect(player.position.y).toBeCloseTo(upM, 1);
  });

  it('a broken window lets him vault out: he falls into the hall, hurt but alive, and ends up standing free', () => {
    setBroken(true);
    for (const pane of windows) {
      const { player, landings } = press(inFront(pane), 3);
      expect(Math.abs(player.position.x), pane.id).toBeLessThan(15);
      expect(player.position.z, pane.id).toBeLessThan(12);
      expect(player.position.y, pane.id).toBeLessThan(upM - 0.5);
      expect(player.grounded, pane.id).toBe(true);
      expect(room.collision.overlapsCapsule(player.position, playerConfigDefaults.capsuleRadiusM, playerConfigDefaults.heightM, 0.02), pane.id).toBe(false);
      expect(landings.reduce((sum, speed) => sum + fallDamage(speed), 0), pane.id).toBeLessThan(50);
    }
    const { landings } = press(inFront(windows.find((pane) => pane.id === 'ring-s-glass-3')!), 3);
    expect(fallDamage(Math.max(...landings))).toBeCloseTo(41, -1); // straight to the floor
    setBroken(false);
  });

  it('a hole just wide enough is a way through, and a post still is not', () => {
    setBroken(false);
    const ledges = new LedgeProbe(room.collision);
    const pane = windows.find(({ id }) => id === 'ring-s-glass-4')!;
    const at = inFront(pane);
    const probe = () => ledges.probe(new Vector3(at.xM, upM, at.zM), at.yawRad, playerConfigDefaults.heightM);
    for (let i = 0; probe() === null && i < 40; i++) {
      const strip = pane.pieces.length === 0 ? [{ seed: { u: pane.box.widthM / 2, v: 1 } }] : pane.standing.filter((piece) => Math.abs(piece.seed.u - pane.box.widthM / 2) < 0.6);
      room.glass.hit(pane, (strip[0] ?? pane.standing[0]).seed);
      room.collision.setGlass(room.glassGeometry());
    }
    expect(probe()?.over).toBeTruthy();
    setBroken(true);
    const post = chamberLevel.boxes.find((box) => box.id === 'ring-s-post-4')!;
    expect(ledges.probe(new Vector3(post.xM, upM, post.zM + 0.55), 0, playerConfigDefaults.heightM)).toBeNull();
    setBroken(false);
  });

  it("the catwalk's parapet can be vaulted into the hall too", () => {
    const { player, landings } = press({ xM: -6, zM: -10.6, yawRad: Math.PI }, 3); // facing south
    expect(player.position.z).toBeGreaterThan(-10);
    expect(player.position.y).toBeLessThan(upM - 0.5);
    expect(landings.length).toBeGreaterThan(0);
  });
});

describe('fewer things, and places you recognise (5.7 part D)', () => {
  const placed = (model: RegExp) => chamberLevel.dressing.filter((item) => model.test(item.model));

  it('has no test dummies, and loose boxes only where goods arrive and on the shelves', () => {
    expect(chamberLevel.dummies).toEqual([]);
    const boxes = placed(/cardboardbox|mesh-box-03/);
    expect(boxes.length).toBeLessThanOrEqual(27); // half of the 54 there were
    const shelves = chamberLevel.boxes.filter((box) => box.model?.startsWith('prop-props-shelf'));
    for (const { id, xM, zM } of boxes) {
      const delivery = xM < -8 && zM > 0 && zM < 10;
      expect(delivery || shelves.some((shelf) => Math.hypot(shelf.xM - xM, shelf.zM - zM) < 1.2), id).toBe(true);
    }
  });

  it('the two side walkways are not a mirror of each other, and both keep their cover', () => {
    const side = (sign: number) => chamberLevel.boxes.filter((box) => box.kind === 'prop' && !box.glass && box.yM === upM && box.xM * sign > 15.5 && box.zM < 12);
    const looks = (sign: number) => side(sign).map((box) => `${box.model ?? box.material} ${Math.round(box.zM)}`);
    expect(looks(-1).filter((look) => looks(1).includes(look))).toEqual(['prop-counter -6']); // a desk here, the kitchen counter there
    const spots = (sign: number) => cover.filter((spot) => spot.yM === upM && spot.xM * sign > 15.3 && spot.zM < 12).length;
    expect(spots(-1)).toBeGreaterThanOrEqual(11);
    expect(spots(1)).toBeGreaterThanOrEqual(11);
  });

  it('every numbered zone has its name on a wall and the same number on the floor near it', () => {
    for (const { name, number } of signDefs.filter((def) => def.number !== undefined)) {
      const names = placed(new RegExp(`^code:${name}$`));
      const numbers = placed(new RegExp(`^prop-decal-${number}$`));
      expect(names.length, name).toBeGreaterThan(0);
      expect(numbers, name).toHaveLength(1);
      expect(Math.min(...names.map((n) => Math.hypot(n.xM - numbers[0].xM, n.zM - numbers[0].zM))), name).toBeLessThan(10);
    }
  });

  it('the footsteps follow the new floors: concrete in goods in, metal in the plant room, tiles in the wet lab', () => {
    const at = (xM: number, zM: number) => chamberLevel.floor.surfaces.find((f) => Math.abs(xM - f.xM) <= f.widthM / 2 && Math.abs(zM - f.zM) <= f.depthM / 2)?.surface;
    expect([at(-12, 5), at(4, -9), at(9, 2)]).toEqual(['concrete', 'metal', 'tile']);
  });
});

describe('the follow-up to 5.7 part D', () => {
  it('anything loose reacts: only what is fastened to a wall, a floor or the ceiling is fixed', () => {
    const fastened = /^(code:.*|prop-decal-\d|prop-pipes|prop-light-(small|wide)|prop-topcables-straight|prop-vent-big|prop-securitycamera|prop-mesh-cable-02|prop-ppe-lab-gown|prop-ppe-fire-extinguisher-clamp)$/;
    const stuck = chamberLevel.dressing.filter(({ model }) => !fastened.test(model) && (propKinds[model]?.kind ?? 'fixed') === 'fixed');
    expect(stuck.map(({ id }) => id)).toEqual([]);
  });

  it('no two walls of different materials show a face in the same plane (it flickers)', () => {
    const walls = chamberLevel.boxes.filter((box) => box.kind === 'wall' && box.solid !== false && !box.yawDeg && !box.id.includes('ramp'));
    const span = (box: (typeof walls)[number], axis: number) => {
      const [middle, size] = [[box.xM, box.widthM], [(box.yM ?? 0) + box.heightM / 2, box.heightM], [box.zM, box.depthM]][axis];
      return [middle - size / 2, middle + size / 2];
    };
    const clashes: string[] = [];
    walls.forEach((a, i) => {
      for (const b of walls.slice(i + 1)) {
        if (a.material === b.material) continue;
        const overlap = [0, 1, 2].map((axis) => Math.min(span(a, axis)[1], span(b, axis)[1]) - Math.max(span(a, axis)[0], span(b, axis)[0]));
        for (const axis of [0, 1, 2]) {
          const samePlane = [0, 1].some((end) => Math.abs(span(a, axis)[end] - span(b, axis)[end]) < 0.002);
          if (samePlane && overlap.every((m) => m > 0.02)) clashes.push(`${a.id} and ${b.id}`);
        }
      }
    });
    expect(clashes).toEqual([]);
  });

  it('cables join each plant room cabinet to the racks in the server core above it', () => {
    const risers = chamberLevel.dressing.filter(({ model }) => model === 'code:server-riser');
    expect(risers).toHaveLength(2);
    const box = (id: string) => chamberLevel.boxes.find((b) => b.id === id)!;
    const pairs = [
      ['power-cabinets', 'server-racks-front-row-w'],
      ['power-cabinets-n-door', 'server-racks-front-row-e'],
    ];
    risers.forEach((riser, i) => {
      const [below, above] = pairs[i].map(box);
      const bounds = new Box3();
      for (const { geometry } of equipmentParts('server-riser')!) bounds.union(new Box3().setFromBufferAttribute(geometry.getAttribute('position') as BufferAttribute));
      // Decoration is placed by the middle of its base: back to the model's own zero, the racks' end and the cabinet's middle.
      const middle = bounds.getCenter(new Vector3());
      const [endX, cabinetZ] = [riser.xM - middle.x, riser.zM - middle.z];
      expect(riser.yM).toBeCloseTo(below.heightM, 2);
      expect(riser.yM + equipmentSizeM.serverRiserM).toBeCloseTo(above.yM! + above.heightM, 2);
      expect(endX).toBeCloseTo(above.xM - above.widthM / 2, 2); // against the racks' end
      expect(Math.abs(cabinetZ - below.zM)).toBeLessThan(0.1); // on the cabinet
      expect(Math.abs(endX - below.xM)).toBeLessThan(below.widthM / 2);
      expect(cabinetZ + equipmentSizeM.serverRiserForwardM).toBeCloseTo(above.zM, 2);
    });
  });
});

describe('the ceiling (5.3c, built in 5.5f)', () => {
  it('stops anything going up: 9 m over the hall, 7.5 m over the ring', () => {
    const up = new Vector3(0, 1, 0);
    expect(level.collision.rayDistance(new Vector3(5, 1, 8), up, 20)).toBeCloseTo(8, 1);
    expect(level.collision.rayDistance(new Vector3(-16.5, 5, 0), up, 20)).toBeCloseTo(2.5, 1);
  });

  it('changes no cover: the architecture is decoration, and the ceiling boxes are walls', () => {
    const without = { ...chamberLevel, boxes: chamberLevel.boxes.filter((box) => !box.id.startsWith('arch-')) };
    expect(chamberLevel.boxes.length - without.boxes.length).toBe(5);
    expect(levelCover(chamberLevel)).toEqual(levelCover(without));
  });

  it('every planned enemy lob stays under it, and most throws are still possible', async () => {
    // Without a ceiling over a third of the lobs peak above 9 m (the highest about 13.8 m). The lob check follows the whole
    // flight through the level's collision, so with the ceiling the steep throws fail and a flatter angle is used. These
    // were the 5.3c test ceiling's numbers; 5.5f built that ceiling into the chamber.
    const hallM = 9;
    const ringM = 7.5;
    const roofed = level;
    const points = new CoverPoints(cover, roofed.collision);
    const rooks = [new Vector3(-6, 0, 10.5), new Vector3(0, 0, 5), new Vector3(8, 0, -2), new Vector3(-16.5, upM, 0), new Vector3(0, upM, 13.5), new Vector3(4, upM, -8.5)];
    let pairs = 0;
    let found = 0;
    for (const position of rooks) {
      const rook = { position, eyeHeightNowM: 1.6, eyes: position.clone().setY(position.y + 1.6), forward: new Vector3(0, 0, -1), inView: () => true, exposure: 0, movingFast: false };
      const world = new StandInWorld(new EventBus<WeaponEvents>(), roofed.collision, navigation, points, rook, () => {}, () => [], () => 0);
      for (const point of cover) {
        const m = Math.hypot(point.xM - position.x, point.zM - position.z);
        if (m < 4 || m > 18) continue;
        pairs++;
        const plan = world.planThrow(null as never, point); // the enemy itself is not used: the spot is given
        if (!plan) continue;
        found++;
        const apexM = plan.from.y + plan.velocity.y ** 2 / (2 * grenadeConfig.gravityMps2);
        expect(apexM).toBeLessThanOrEqual(hallM); // never through the hall's ceiling...
        const underRing = (x: number, z: number) => Math.abs(x) > 15.3 || z > 12.3;
        const apexSec = plan.velocity.y / grenadeConfig.gravityMps2; // where the arc peaks (it may cross the hall through the windows)
        if (underRing(plan.from.x + plan.velocity.x * apexSec, plan.from.z + plan.velocity.z * apexSec)) expect(apexM).toBeLessThanOrEqual(ringM); // ...nor the ring's
      }
    }
    expect(found / pairs).toBeGreaterThan(0.6); // measured 0.7 (0.74 without a ceiling)
  });
});
