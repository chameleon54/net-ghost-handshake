import { afterEach, describe, expect, it } from 'vitest';
import { Box3, PointLight, Scene, Vector3 } from 'three';
import { leakConfig, leakLooks, type CloudLook } from '../src/config/leaks';
import { lightingConfig } from '../src/config/lighting';
import { rifleConfig } from '../src/config/rifle';
import { smokeConfig, smokeSetting, type SmokeLook } from '../src/config/smoke';
import { chamberLevel } from '../src/data/chamber';
import type { RoomBox } from '../src/data/greyboxRoom';
import { SmokeLights } from '../src/fx/smokeLights';
import { GlassPanes } from '../src/level/glass';
import { Clouds, type Cloud } from '../src/life/clouds';
import { SmokeGrid } from '../src/life/smokeGrid';

// 5.9 (decisions 338 to 342): smoke in cubes that spreads, stops at walls and glass, and hides people (part A); it reacts to
// bullets, blasts and whatever moves through it (part B); the medium and the high look show the same smoke (part C).

const powder = leakLooks.extinguisher.cloud!;
const steam = leakLooks.pipe.cloud!;
const at = (x: number, y = 1.5, z = 0) => new Vector3(x, y, z);
const wide = { min: { x: -8, y: -4, z: -6 }, max: { x: 8, y: 6, z: 6 } };

function room(boxes: RoomBox[] = [], bounds = wide) {
  const glass = new GlassPanes(boxes);
  const clouds = new Clouds(new SmokeGrid(boxes, glass, bounds), 1 / 60);
  const wait = (sec: number) => {
    for (let n = 0; n < Math.round(sec * 60); n++) clouds.update();
  };
  /** All the smoke in the cubes whose middle `where` accepts, thickness per metre times m3. */
  const smoke = (cloud: Cloud, where: (spot: Vector3) => boolean = () => true) => {
    let sum = 0;
    for (const cube of cloud.cubes.subarray(0, cloud.count)) if (where(clouds.grid.middleOf(cube, at(0)))) sum += cloud.thickness[cube];
    return sum * smokeConfig.cubeM ** 3;
  };
  return { clouds, glass, wait, smoke };
}
const wall = (box: Partial<RoomBox>): RoomBox => ({ kind: 'wall', xM: 1, zM: 0, yM: -4, widthM: 0.1, depthM: 12, heightM: 10, ...box });

describe('smoke that spreads (5.9)', () => {
  it('in the open it takes about the size of its look, and none is made or lost', () => {
    for (const look of [powder, steam]) {
      const { clouds, wait, smoke } = room();
      clouds.add(look, at(0));
      wait(look.growSec);
      const [cloud] = clouds.list;
      const all = (look.thicknessPerM * 8 * Math.PI * look.radiusM ** 3) / 15;
      expect(smoke(cloud) / all).toBeCloseTo(1, 2);
      const within = (share: number) => smoke(cloud, (spot) => spot.distanceTo(at(0)) < look.radiusM * share) / all;
      expect(within(1.2)).toBeGreaterThan(0.85); // the rest is its haze
      expect(within(0.5)).toBeLessThan(0.7);
      wait(look.thinsAtSec - look.growSec);
      expect(smoke(cloud) / all).toBeCloseTo(1, 2);
      expect(cloud.thickness.every((value) => value >= 0)).toBe(true);
    }
  });

  it('powder sinks and steam rises', () => {
    const drifts = [powder, steam].map((look) => {
      const { clouds, wait } = room();
      clouds.add(look, at(0));
      wait(look.thinsAtSec);
      const [{ cubes, count, thickness }] = clouds.list;
      let [sum, heights] = [0, 0];
      for (const cube of cubes.subarray(0, count)) {
        sum += thickness[cube];
        heights += thickness[cube] * clouds.grid.middleOf(cube, at(0)).y;
      }
      return heights / sum - 1.5;
    });
    expect(drifts[0]).toBeLessThan(-0.5);
    expect(drifts[1]).toBeGreaterThan(0.3);
  });

  it('stops at a wall, square or turned, and at glass thinner than a cube', () => {
    for (const barrier of [wall({}), wall({ yawDeg: 30, depthM: 30 }), wall({ glass: true, kind: 'prop', widthM: 0.06 })]) {
      const { clouds, wait, smoke } = room([barrier]);
      clouds.add(powder, at(0));
      wait(powder.thinsAtSec);
      const turn = ((barrier.yawDeg ?? 0) * Math.PI) / 180;
      const beyond = ({ x, z }: Vector3) => (x - 1) * Math.cos(turn) - z * Math.sin(turn) > 0;
      expect(smoke(clouds.list[0])).toBeGreaterThan(40);
      expect(smoke(clouds.list[0], beyond)).toBe(0);
    }
  });

  it('goes through a doorway, over a low wall and through an open cabinet, not through a whole one', () => {
    const past = (...boxes: RoomBox[]) => {
      const { clouds, wait, smoke } = room(boxes);
      clouds.add(powder, at(0));
      wait(powder.thinsAtSec);
      return smoke(clouds.list[0], ({ x }) => x > 1.2);
    };
    expect(past(wall({ zM: -3.5, depthM: 5 }), wall({ zM: 3.5, depthM: 5 }))).toBeGreaterThan(1);
    expect(past(wall({ heightM: 5 }))).toBeGreaterThan(1);
    expect(past(wall({ open: true } as Partial<RoomBox>))).toBeGreaterThan(1);
    expect(past(wall({ drawn: false }))).toBeGreaterThan(1); // a stair's hidden ramp; the steps over it are what smoke meets
  });

  it('stands thicker in a small room than in the open', () => {
    const across = (bounds: typeof wide) => {
      const { clouds, wait } = room([], bounds);
      clouds.add(powder, at(0));
      wait(powder.thinsAtSec);
      return clouds.list[0].thicknessBetween(at(-1.4, 1.5, 1.2), at(1.4, 1.5, 1.2));
    };
    expect(across({ min: { x: -1.5, y: 0, z: -1.5 }, max: { x: 1.5, y: 2.5, z: 1.5 } })).toBeGreaterThan(2 * across(wide));
  });

  it('a hole in glass lets it through, there and nowhere else; whole again after a restart', () => {
    const { clouds, glass, wait, smoke } = room([wall({ glass: true, kind: 'prop', yM: 0, heightM: 3, depthM: 4 })], { min: { x: -4, y: 0, z: -2 }, max: { x: 4, y: 3, z: 2 } });
    const [pane] = glass.panes;
    const beyond = () => {
      clouds.add(powder, at(0));
      wait(powder.growSec);
      return smoke(clouds.list[0], ({ x }) => x > 1);
    };
    expect(beyond()).toBe(0);
    glass.hit(pane, glass.crossing(pane, at(0), at(2), at(0))!);
    glass.hit(pane, glass.crossing(pane, at(0, 1.6), at(2, 1.6), at(0)) ?? { u: 2.3, v: 1.6 });
    expect(pane.broken).toBe(false);
    clouds.glassHit(pane);
    wait(2);
    const first = smoke(clouds.list[0], ({ x }) => x > 1);
    expect(first).toBeGreaterThan(0);
    glass.shatter(pane);
    clouds.glassHit(pane);
    wait(2);
    expect(smoke(clouds.list[0], ({ x }) => x > 1)).toBeGreaterThan(2 * first);
    glass.reset();
    clouds.clear();
    expect(beyond()).toBe(0);
  });

  it('pours out in the open even if the leak is inside a tank, and on its own side of a thin wall', () => {
    const tank: RoomBox = { kind: 'prop', xM: 0, zM: 0, widthM: 1.4, depthM: 1.4, heightM: 2.4 };
    const { clouds, wait, smoke } = room([tank, wall({ xM: 1.4 })]);
    clouds.add(steam, at(0.6));
    wait(steam.growSec);
    expect(smoke(clouds.list[0])).toBeGreaterThan(5);
    expect(smoke(clouds.list[0], ({ x, y, z }) => Math.abs(x) < 0.7 && Math.abs(z) < 0.7 && y > 0 && y < 2.4)).toBe(0);
    expect(smoke(clouds.list[0], ({ x }) => x > 1.4)).toBe(0);
  });
});

describe('smoke that hides (5.9)', () => {
  it('its thickness on a line is about what the cubes on it hold', () => {
    const { clouds, wait } = room();
    clouds.add(powder, at(0));
    wait(powder.growSec + 1);
    const [cloud] = clouds.list;
    // A ball of its look holds 4/3 x radius x thickness through its middle; a cloud is still a little thicker there at first.
    const ofBall = cloud.thicknessBetween(at(-6), at(6)) / ((4 / 3) * powder.radiusM * powder.thicknessPerM);
    expect(ofBall).toBeGreaterThan(0.9);
    expect(ofBall).toBeLessThan(1.5);
    expect(cloud.thicknessBetween(at(-6), at(0)) + cloud.thicknessBetween(at(0), at(6))).toBeCloseTo(cloud.thicknessBetween(at(-6), at(6)), 1);
    expect(cloud.thicknessBetween(at(6), at(-6))).toBeCloseTo(cloud.thicknessBetween(at(-6), at(6)), 1);
    expect(cloud.thicknessBetween(at(-6), at(-3.5))).toBe(0);
    expect(cloud.thicknessBetween(at(0, 20), at(20, 20))).toBe(0); // outside the room
  });

  it("hides across it, into it and out of it; not past its edge, not in front of it, not somebody within arm's reach", () => {
    const { clouds, wait } = room();
    clouds.add(powder, at(0));
    wait(powder.growSec);
    expect(clouds.hides(at(-6), at(6))).toBe(true);
    expect(clouds.hides(at(-6), at(0))).toBe(true); // Rook stands in the middle of it
    expect(clouds.hides(at(0), at(-6))).toBe(true);
    const edge = 1.5 + powder.radiusM * 0.95;
    expect(clouds.hides(at(-6, edge), at(6, edge))).toBe(false); // its thin rim
    expect(clouds.hides(at(-7), at(-3))).toBe(false);
    expect(clouds.hides(at(0), at(leakConfig.alwaysSeenM - 0.1))).toBe(false);
  });

  it('a new cloud does not hide yet, a grown one does until it thins, and it ends', () => {
    for (const look of [powder, steam] as CloudLook[]) {
      const { clouds, wait } = room();
      clouds.add(look, at(0));
      expect(clouds.hides(at(-6), at(6))).toBe(false);
      wait(look.growSec);
      expect(clouds.hides(at(-6), at(6))).toBe(true);
      wait(look.thinsAtSec - look.growSec);
      expect(clouds.hides(at(-6), at(6))).toBe(true);
      wait(look.lifeSec - look.thinsAtSec - 0.3);
      expect(clouds.hides(at(-6), at(6))).toBe(false);
      wait(0.35);
      expect(clouds.list).toHaveLength(0);
    }
  });

  it('there are never more than the most allowed: the one nearest its end goes, and a used one starts clean', () => {
    const { clouds, wait, smoke } = room();
    for (let i = 0; i <= leakConfig.maxClouds; i++) {
      clouds.add(powder, at(i * 2 - 4));
      wait(0.5);
    }
    expect(clouds.list).toHaveLength(leakConfig.maxClouds);
    expect(Math.max(...clouds.list.map(({ ageSec }) => ageSec))).toBeCloseTo(leakConfig.maxClouds * 0.5);
    clouds.clear();
    expect(clouds.hides(at(-6), at(6))).toBe(false);
    clouds.add(steam, at(0));
    wait(steam.growSec);
    expect(smoke(clouds.list[0])).toBeCloseTo((steam.thicknessPerM * 8 * Math.PI * steam.radiusM ** 3) / 15, 1);
  });
});

describe('smoke that reacts (5.9 part B)', () => {
  const [west, east] = [at(-6), at(6)];
  const inPowder = (boxes: RoomBox[] = []) => {
    const set = room(boxes);
    set.clouds.add(powder, at(0));
    set.wait(powder.growSec + 1);
    expect(set.clouds.hides(west, east)).toBe(true);
    return set;
  };
  /** Shots a tenth of a second apart, an automatic rifle's. */
  const burst = ({ clouds, wait }: ReturnType<typeof room>, shots: number, from = west, to = east) => {
    for (let n = 0; n < shots; n++) {
      if (n > 0) wait(0.1);
      clouds.shot(from, to);
    }
  };

  it('one bullet leaves a streak, a short burst through the same spot opens the sight both ways, and it closes', () => {
    const set = inPowder();
    const { clouds, wait, smoke } = set;
    const whole = clouds.list[0].thicknessBetween(west, east);
    burst(set, 1);
    expect(clouds.list[0].thicknessBetween(west, east)).toBeLessThan(0.8 * whole);
    expect(clouds.hides(west, east)).toBe(true);
    wait(1);
    burst(set, 3);
    expect(clouds.hides(west, east)).toBe(false);
    expect(clouds.hides(east, west)).toBe(false);
    expect(clouds.hides(at(-6, 1.65), at(6, 1.5, 0.15))).toBe(false); // the eyes are not quite where the gun is
    expect(clouds.hides(at(-6, 1.5, 1), at(6, 1.5, 1))).toBe(true); // a metre beside it
    wait(1.5);
    expect(clouds.hides(west, east)).toBe(true);
    const all = (powder.thicknessPerM * 8 * Math.PI * powder.radiusM ** 3) / 15;
    expect(smoke(clouds.list[0]) / all).toBeCloseTo(1, 2); // none was lost
  });

  it('however long the burst, the tunnel is gone 1.5 s after it; it ends where the bullets did; a slanting one is whole', () => {
    const set = inPowder();
    burst(set, 30);
    expect(set.clouds.hides(west, east)).toBe(false);
    set.wait(1.5);
    expect(Math.max(...set.clouds.list[0].cubes.subarray(0, set.clouds.list[0].count).map((cube) => set.clouds.tunnels.open[cube] * 1000))).toBe(0);
    burst(set, 4, west, at(0));
    expect(set.clouds.hides(west, at(-0.3))).toBe(false);
    expect(set.clouds.tunnels.leaves(set.clouds.grid.cubeAt(at(1)))).toBe(1);
    burst(set, 4, at(-5, 0, -4), at(5, 3, 4));
    expect(set.clouds.hides(at(-5, 0, -4), at(5, 3, 4))).toBe(false);
  });

  it('a blast clears the smoke round it, loses none of it, and pushes none through a wall', () => {
    const { clouds, wait, smoke } = inPowder();
    const near = ({ x, y, z }: Vector3) => Math.hypot(x, y - 1.5, z) < 1.2;
    const [cloud] = clouds.list;
    const [all, before] = [smoke(cloud), smoke(cloud, near)];
    clouds.blast(at(0), 5);
    wait(smokeConfig.blastSec);
    expect(smoke(cloud, near)).toBeLessThan(0.3 * before);
    expect(smoke(cloud) / all).toBeCloseTo(1, 2);
    expect(clouds.hides(west, east)).toBe(false);

    const walled = inPowder([wall({})]);
    walled.clouds.blast(at(0.6), 5);
    walled.wait(1);
    expect(walled.smoke(walled.clouds.list[0], ({ x }) => x > 1)).toBe(0);
    const behind = inPowder([wall({})]);
    const still = behind.smoke(behind.clouds.list[0], ({ x }) => x > 0.5);
    behind.clouds.blast(at(1.8), 5); // on the other side of the wall
    behind.wait(0.3);
    expect(behind.smoke(behind.clouds.list[0], ({ x }) => x > 0.5) / still).toBeCloseTo(1, 1);
  });

  it('what an explosion leaves hides nobody, and never takes away a cloud somebody hides in', () => {
    const { clouds, wait } = room();
    for (let n = 0; n < 4; n++) {
      clouds.blast(at(0), 5);
      wait(0.2);
    }
    expect(clouds.list).toHaveLength(smokeConfig.blastClouds);
    expect(clouds.list[0].thicknessBetween(west, east)).toBeGreaterThan(0);
    expect(clouds.hides(west, east)).toBe(false);
    for (let n = 0; n < leakConfig.maxClouds; n++) clouds.add(powder, at(0));
    const leaks = clouds.list.filter(({ look }) => !look.thin);
    clouds.blast(at(6), 1);
    expect(clouds.list.filter(({ look }) => !look.thin)).toEqual(leaks);
    expect(clouds.list).toHaveLength(leakConfig.maxClouds + smokeConfig.blastClouds);
    wait(smokeConfig.afterBlast.lifeSec + 0.1);
    expect(clouds.list).toEqual(leaks);
  });

  it('a wake shows where somebody walked, not where he stands, and nobody is seen through it', () => {
    const { clouds, wait } = inPowder();
    const walker = { feet: at(-3, 0), was: at(-3, 0), heightM: 1.8 };
    const whole = clouds.list[0].thicknessBetween(west, east);
    clouds.walk(walker);
    expect(clouds.wakes.leaves(clouds.grid.cubeAt(at(-3)))).toBe(1);
    for (let n = 0; n < 60; n++) {
      walker.feet.x += 0.1;
      clouds.walk(walker);
    }
    const left = clouds.wakes.leaves(clouds.grid.cubeAt(at(0)));
    expect(left).toBeLessThan(0.6);
    expect(left).toBeGreaterThan(1 - smokeConfig.wake.most - 1e-6);
    expect(clouds.list[0].thicknessBetween(west, east)).toBeCloseTo(whole);
    expect(clouds.hides(west, east)).toBe(true);
    wait(smokeConfig.wake.most / smokeConfig.wake.closesPerSec + 0.1);
    expect(clouds.wakes.leaves(clouds.grid.cubeAt(at(0)))).toBe(1);
    walker.feet.x = -3; // put back by a restart, not walked
    clouds.walk(walker);
    expect(clouds.wakes.leaves(clouds.grid.cubeAt(at(-3)))).toBe(1);
  });

  it('the next cloud does not start with the last one\'s holes', () => {
    const set = inPowder();
    set.wait(powder.lifeSec - powder.growSec - 1.05);
    burst(set, 5);
    set.wait(0.2);
    expect(set.clouds.list.length).toBe(0);
    expect(set.clouds.tunnels.open.every((open) => open === 0)).toBe(true);
  });

  it('a restart closes every hole and stops every blast', () => {
    const set = inPowder();
    burst(set, 5);
    set.clouds.stir(west, east);
    set.clouds.blast(at(0), 5);
    set.clouds.clear();
    expect(set.clouds.list).toHaveLength(0);
    const cube = set.clouds.grid.cubeAt(at(0));
    expect([set.clouds.tunnels.leaves(cube), set.clouds.wakes.leaves(cube)]).toEqual([1, 1]);
    set.clouds.add(powder, at(0));
    set.wait(powder.growSec);
    const fresh = room();
    fresh.clouds.add(powder, at(0));
    fresh.wait(powder.growSec);
    expect(set.clouds.list[0].thicknessBetween(west, east)).toBeCloseTo(fresh.clouds.list[0].thicknessBetween(west, east), 5);
  });
});

describe('the two looks (5.9 part C)', () => {
  afterEach(() => {
    smokeSetting.look = 'medium';
  });

  it('the look never changes how smoke spreads or whom it hides', () => {
    const run = (look: SmokeLook) => {
      smokeSetting.look = look;
      const { clouds, wait } = room([]);
      clouds.add(powder, at(0));
      wait(2);
      clouds.shot(at(-6), at(6));
      clouds.blast(at(1), 5);
      wait(0.5);
      return [clouds.list.length, clouds.list[0].count, clouds.list[0].thicknessBetween(at(-6), at(6)), clouds.hides(at(-6), at(6))];
    };
    expect(run('high')).toEqual(run('medium'));
  });

  it('a rifle fired inside a cloud makes a steady glow, not a flicker', () => {
    const flash = new PointLight(0xffffff, 0, lightingConfig.muzzle.rangeM);
    const lights = new SmokeLights(new Scene().add(flash));
    const cloud = [new Box3(new Vector3(-2, 0, -2), new Vector3(2, 3, 2))];
    const glow = (aheadM: number, fromSec: number): number[] => {
      flash.position.set(0, 1.5, aheadM);
      const seen: number[] = [];
      for (let frame = 0; frame < 60; frame++) {
        const sec = frame / 60;
        flash.intensity = sec % (60 / rifleConfig.fireRateRpm) < lightingConfig.muzzle.flashSec ? lightingConfig.muzzle.candela : 0;
        lights.update(cloud, new Vector3(0, 1.5, 0), fromSec + sec);
        seen.push(lights.uniforms.lampLight.value[0].x);
      }
      return seen;
    };
    const own = glow(lightingConfig.muzzle.aheadM, 10);
    expect(Math.min(...own)).toBeGreaterThan(0.6 * Math.max(...own));
    expect(Math.max(...own)).toBeLessThan(0.3 * Math.max(...glow(5, 20))); // right before the eyes it counts for less
    flash.intensity = 0;
    lights.update(cloud, new Vector3(), 30);
    expect(lights.uniforms.lampCount.value).toBe(0); // and it goes out
  });
});

describe('the room in cubes (5.9)', () => {
  it('a square box and the same box turned by a hair shut the same ways', () => {
    const box = wall({ xM: 0.93, zM: 0.4, yM: 0.6, widthM: 1.3, depthM: 0.07, heightM: 1.1 });
    const [square, turned] = [0, 1e-9].map((yawDeg) => new SmokeGrid([{ ...box, yawDeg }], null, wide));
    expect(square.solid).toEqual(turned.solid);
    expect(square.shut).toEqual(turned.shut);
    expect(square.shut).not.toEqual(new SmokeGrid([], null, wide).shut);
  });
});

describe('smoke in the chamber (5.9)', () => {
  const glass = new GlassPanes(chamberLevel.boxes);
  const grid = new SmokeGrid(chamberLevel.boxes, glass);
  const reached = (from: Vector3, to: Vector3) => {
    const seen = new Uint8Array(grid.solid.length);
    const queue = [grid.cubeAt(from)];
    seen[queue[0]] = 1;
    for (let n = 0; n < queue.length; n++) {
      for (let side = 0; side < 6; side++) {
        const next = queue[n] + grid.step[side];
        if (grid.shut[queue[n]] & (1 << side) || seen[next]) continue;
        seen[next] = 1;
        queue.push(next);
      }
    }
    return seen[grid.cubeAt(to)] === 1;
  };

  it('fills the hall and the ring through their openings, and a shut way is shut from both sides', () => {
    expect(grid.solid[grid.cubeAt(at(-6, 1.5, 3.4))]).toBe(0);
    expect(reached(at(-6, 1.5, 3.4), at(6, 6, 8))).toBe(true);
    for (let cube = 0; cube < grid.shut.length; cube++) {
      for (const axis of [0, 1, 2]) {
        const next = cube + grid.step[axis * 2];
        if (next < grid.shut.length && !(grid.shut[cube] & (1 << (axis * 2))) !== !(grid.shut[next] & (2 << (axis * 2)))) throw new Error(`cube ${cube}, axis ${axis}: one-way`);
      }
    }
  });
});
