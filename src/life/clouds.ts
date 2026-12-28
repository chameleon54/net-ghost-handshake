import { Box3, Vector3 } from 'three';
import { leakConfig, type CloudLook } from '../config/leaks';
import { smokeConfig } from '../config/smoke';
import type { GlassPane } from '../level/glass';
import type { SmokeGrid } from './smokeGrid';
import { SmokeHoles } from './smokeHoles';

// The clouds that hide people from each other (5.8 part B; in cubes since 5.9, decision 340): each pours out of a leak,
// spreads through the room, stays a while, thins and is gone. Only sight asks about them (enemies seeing Rook, Rook seeing
// enemies): bullets, cover, routes and hearing pass through. The drawing (src/fx/cloudPass.ts) shows the very same cubes, so
// what looks thick is what hides. It reacts (part B): bullets cut tunnels that open the sight for a moment, blasts push it
// away, and whoever moves through it leaves a wake.

/** A blast that is pushing smoke away right now. */
interface Wind {
  readonly at: Vector3;
  reachM: number;
  leftSec: number;
  /** The cubes it gets to without going through anything, and the same as marks. */
  readonly cubes: number[];
  readonly reaches: Uint8Array;
}

/** Somebody who leaves a wake: where his feet are, and where they were an update ago. */
export interface Walker {
  readonly feet: Vector3;
  readonly was: Vector3;
  readonly heightM: number;
}

const { cubeM, mostShare, thinnestPerM, settledEvery, hazePerM } = smokeConfig;

/** How much smoke makes a ball of a cloud's size, thickest in its middle and thinning to nothing at its edge: thickness per metre times m3. */
const smokeIn = ({ radiusM, thicknessPerM }: CloudLook): number => (thicknessPerM * 8 * Math.PI * radiusM ** 3) / 15;

/** A cloud of steam, vapour or powder in the room. */
export class Cloud {
  look!: CloudLook;
  ageSec = 0;
  /** How much of it is left, from 1 down to 0 while it thins out. */
  share = 1;
  /** How thick it is in each cube of the room (per metre, before `share`), and which cubes have any: the first `count` of `cubes`. */
  readonly thickness: Float32Array;
  readonly cubes: Int32Array;
  count = 0;
  /** The space its cubes take up. */
  readonly bounds = new Box3();
  /** What each update changes, before it counts. Always all zero between updates, so the clouds share one list. */
  private readonly change: Float32Array;
  /** The cubes it pours into, and how much more comes into each of them per second. */
  private readonly source: number[] = [];
  private pourPerSec = 0;
  /** How easily it moves on: this times the thickness of two cubes is the share of their difference that passes. */
  private flow = 0;
  /** The share of each cube that rises or sinks to the next one, and to which side: 2 is up, 3 is down. */
  private drift = 0;
  private driftSide = 2;
  private readonly spot = new Vector3();
  private readonly end = new Vector3();

  constructor(
    private readonly grid: SmokeGrid,
    private readonly tunnels: SmokeHoles,
    change: Float32Array,
  ) {
    this.thickness = new Float32Array(change.length);
    this.cubes = new Int32Array(change.length);
    this.change = change;
  }

  /** Starts to pour out at a point. The cloud is the same smoke as a ball of its look's size, and takes that size in the open. */
  start(look: CloudLook, at: Vector3, updateSec: number): void {
    this.empty();
    this.look = look;
    const { grid, source } = this;
    const { radiusM, thicknessPerM, growSec } = look;
    const first = grid.freeCubeNear(at, radiusM);
    if (first < 0) return;
    // The free cubes round the point that can be reached from it, so nothing comes out behind a wall.
    const startM = radiusM * leakConfig.startShare;
    source.push(first);
    for (let n = 0; n < source.length; n++) {
      for (let side = 0; side < 6; side++) {
        const next = source[n] + grid.step[side];
        if (grid.shut[source[n]] & (1 << side) || source.includes(next) || grid.middleOf(next, this.spot).distanceTo(at) > startM) continue;
        source.push(next);
      }
    }
    this.pourPerSec = smokeIn(look) / growSec / source.length / cubeM ** 3;
    // Smoke that moves on faster the thicker it is keeps the shape of that ball in the open, and its radius squared is
    // 20 x how easily it moves x its thickness x the time since it all came out at once (the porous medium equation's own
    // solution). It pours out over `growSec`, which is like all at once a little later.
    const easePerSec = radiusM ** 2 / (20 * thicknessPerM * growSec * leakConfig.pouredShare);
    this.flow = (easePerSec * updateSec) / cubeM ** 2;
    this.drift = (Math.abs(look.riseMps) * updateSec) / cubeM;
    this.driftSide = look.riseMps > 0 ? 2 : 3;
  }

  /** `turn` counts the updates, for the ones a settled cloud leaves out. */
  update(dtSec: number, turn: number): void {
    const { growSec, thinsAtSec, lifeSec } = this.look;
    const pouredSec = Math.min(this.ageSec + dtSec, growSec) - Math.min(this.ageSec, growSec);
    for (const cube of this.source) this.put(cube, this.pourPerSec * pouredSec);
    this.ageSec += dtSec;
    this.share = Math.min(Math.max((lifeSec - this.ageSec) / (lifeSec - thinsAtSec), 0), 1);
    if (this.ageSec <= growSec || turn % settledEvery === 0) this.spread();
  }

  /** How much of it lies on the line between two points, less what bullets have opened. */
  thicknessBetween(from: Vector3, to: Vector3): number {
    const { spot, end, bounds, grid, thickness } = this;
    const lengthM = from.distanceTo(to);
    if (this.count === 0 || lengthM < 1e-6) return 0;
    // Only the stretch inside its bounds, in steps of half a cube.
    let start = 0;
    let stop = 1;
    for (const axis of ['x', 'y', 'z'] as const) {
      const way = to[axis] - from[axis];
      if (Math.abs(way) < 1e-9) {
        if (from[axis] < bounds.min[axis] || from[axis] > bounds.max[axis]) return 0;
        continue;
      }
      const [a, b] = [(bounds.min[axis] - from[axis]) / way, (bounds.max[axis] - from[axis]) / way];
      start = Math.max(start, Math.min(a, b));
      stop = Math.min(stop, Math.max(a, b));
    }
    if (stop <= start) return 0;
    const steps = Math.ceil(((stop - start) * lengthM) / (cubeM / 2));
    let sum = 0;
    for (let n = 0; n < steps; n++) {
      const cube = grid.cubeAt(spot.lerpVectors(from, end.copy(to), start + ((n + 0.5) / steps) * (stop - start)));
      if (cube >= 0 && thickness[cube] > 0) sum += thickness[cube] * this.tunnels.leaves(cube);
    }
    return (sum / steps) * (stop - start) * lengthM * this.share;
  }

  /** None of it left, ready for the next one. */
  empty(): void {
    for (let n = 0; n < this.count; n++) this.thickness[this.cubes[n]] = 0;
    this.count = this.ageSec = this.source.length = 0;
    this.share = 1;
    this.bounds.makeEmpty();
  }

  private put(cube: number, amount: number): void {
    if (this.thickness[cube] === 0 && amount > 0) this.enter(cube);
    this.thickness[cube] += amount;
  }

  private enter(cube: number): void {
    this.cubes[this.count++] = cube;
    this.grid.middleOf(cube, this.spot);
    this.bounds.expandByPoint(this.end.copy(this.spot).addScalar(cubeM / 2)).expandByPoint(this.end.copy(this.spot).addScalar(-cubeM / 2));
  }

  /** Smoke passes from each cube to its thinner neighbours, unless something stands between them. None is made or lost. */
  private spread(): void {
    const { thickness, cubes, change, flow, drift, driftSide } = this;
    const { shut, step, ease } = this.grid;
    const had = this.count;
    for (let n = 0; n < had; n++) {
      const cube = cubes[n];
      const here = thickness[cube];
      const walls = shut[cube];
      for (let side = 0; side < 6; side++) {
        if (walls & (1 << side)) continue;
        const next = cube + step[side];
        const there = thickness[next];
        if (side & 1 && there !== 0) continue; // counted from the other cube, whose +x, +y or +z this is
        if (here < thinnestPerM && there < thinnestPerM) continue;
        const share = flow * (here + there + hazePerM) * 0.5 * (ease[cube] + ease[next]);
        const passes = (share < mostShare ? share : mostShare) * (here - there);
        if (there === 0 && change[next] === 0) this.enter(next);
        change[cube] -= passes;
        change[next] += passes;
      }
      if (here < thinnestPerM || walls & (1 << driftSide)) continue;
      const next = cube + step[driftSide];
      if (thickness[next] === 0 && change[next] === 0) this.enter(next);
      change[cube] -= drift * here;
      change[next] += drift * here;
    }
    this.settle();
  }

  /** A blast pushes it outwards, from cube to cube, so it piles up in front of walls. `push` is the share that moves on right at the blast. */
  blow({ at, reachM, reaches }: Wind, push: number): void {
    const { thickness, cubes, change, spot, grid } = this;
    const had = this.count;
    for (let n = 0; n < had; n++) {
      const cube = cubes[n];
      if (reaches[cube] === 0 || thickness[cube] < thinnestPerM) continue;
      grid.middleOf(cube, spot).sub(at);
      const moves = push * Math.max(1 - spot.length() / reachM, 0) * thickness[cube];
      const away = [spot.x, spot.y, spot.z];
      const sum = Math.abs(spot.x) + Math.abs(spot.y) + Math.abs(spot.z);
      for (let axis = 0; axis < 3; axis++) {
        const side = axis * 2 + (away[axis] < 0 ? 1 : 0);
        const part = (moves * Math.abs(away[axis])) / sum;
        if (!(part > 0) || grid.shut[cube] & (1 << side)) continue;
        const next = cube + grid.step[side];
        if (thickness[next] === 0 && change[next] === 0) this.enter(next);
        change[cube] -= part;
        change[next] += part;
      }
    }
    this.settle();
  }

  /** What has passed between the cubes counts now. */
  private settle(): void {
    const { thickness, cubes, change } = this;
    for (let n = 0; n < this.count; n++) {
      const cube = cubes[n];
      thickness[cube] += change[cube];
      change[cube] = 0;
    }
  }
}

export class Clouds {
  /** The clouds there are now, for the drawing. */
  readonly list: Cloud[] = [];
  /** Counts every change, so the drawing knows when to look again. */
  changes = 0;
  /** Holes in all the clouds: the bullets' tunnels, which people see through, and the wakes, which are looks only. */
  readonly tunnels: SmokeHoles;
  readonly wakes: SmokeHoles;
  private readonly winds: Wind[] = [];
  private readonly spareWinds: Wind[];
  private readonly low = new Vector3();
  private readonly high = new Vector3();
  private readonly spare: Cloud[];
  /** The sheets of glass that were ever hit, and those to look at again before smoke next moves. */
  private readonly hitGlass = new Set<GlassPane>();
  private readonly glassToLookAt = new Set<GlassPane>();

  constructor(readonly grid: SmokeGrid, private readonly updateSec: number) {
    const change = new Float32Array(grid.solid.length);
    this.tunnels = new SmokeHoles(grid, smokeConfig.tunnel);
    this.wakes = new SmokeHoles(grid, smokeConfig.wake);
    this.spare = Array.from({ length: leakConfig.maxClouds + smokeConfig.blastClouds }, () => new Cloud(grid, this.tunnels, change));
    this.spareWinds = Array.from({ length: smokeConfig.blasts }, () => ({ at: new Vector3(), reachM: 0, leftSec: 0, cubes: [], reaches: new Uint8Array(grid.solid.length) }));
  }

  add(look: CloudLook, at: Vector3): void {
    // Each kind makes room for its own, so an explosion never takes away a cloud somebody hides in.
    const alike = this.list.filter((cloud) => !cloud.look.thin === !look.thin);
    if (alike.length >= (look.thin ? smokeConfig.blastClouds : leakConfig.maxClouds)) {
      const lived = (cloud: Cloud) => cloud.ageSec / cloud.look.lifeSec;
      this.end(alike.reduce((a, b) => (lived(b) > lived(a) ? b : a)));
    }
    this.lookAtGlass();
    const cloud = this.spare.pop()!;
    cloud.start(look, at, this.updateSec);
    this.list.push(cloud);
    this.changes++;
  }

  /** One of the game's updates. */
  update(): void {
    if (this.list.length === 0) return;
    this.lookAtGlass();
    this.changes++;
    this.tunnels.update(this.updateSec);
    this.wakes.update(this.updateSec);
    for (const wind of [...this.winds]) {
      for (const cloud of this.list) cloud.blow(wind, (smokeConfig.pushShare * wind.leftSec) / smokeConfig.blastSec);
      wind.leftSec -= this.updateSec;
      if (wind.leftSec <= 0) this.calm(wind);
    }
    for (const cloud of [...this.list]) {
      cloud.update(this.updateSec, this.changes + this.list.indexOf(cloud)); // settled clouds take turns
      if (cloud.ageSec >= cloud.look.lifeSec) this.end(cloud);
    }
  }

  /** A bullet flew from one point to another, Rook's or an enemy's. */
  shot(muzzle: Vector3, end: Vector3): void {
    if (this.list.length > 0) this.tunnels.cut(muzzle, end, this.spaces());
  }

  /** Something `widerM` in radius moved from one point to another (a prop, a grenade in flight). */
  stir(from: Vector3, to: Vector3, widerM = 0): void {
    if (this.list.length > 0) this.wakes.cut(from, to, this.spaces(), widerM);
  }

  /** Once per update for everybody who can walk. */
  walk({ feet, was, heightM }: Walker): void {
    const movedM = feet.distanceTo(was);
    was.copy(feet);
    if (movedM < smokeConfig.wakeFromMps * this.updateSec || movedM > smokeConfig.leapM) return;
    this.stir(this.low.copy(feet), this.high.set(feet.x, feet.y + heightM, feet.z));
  }

  /** An explosion pushes the smoke round it away, as far as it gets without going through a wall, and leaves some of its own. */
  blast(at: Vector3, radiusM: number): void {
    const { grid } = this;
    this.lookAtGlass(); // the panes it has just broken
    if (this.spareWinds.length === 0) this.calm(this.winds[0]);
    const wind = this.spareWinds.pop()!;
    wind.at.copy(at);
    wind.reachM = radiusM * smokeConfig.blastReachShare;
    wind.leftSec = smokeConfig.blastSec;
    const { cubes, reaches } = wind;
    const first = grid.freeCubeNear(at, wind.reachM);
    if (first >= 0) {
      cubes.push(first);
      reaches[first] = 1;
    }
    for (let n = 0; n < cubes.length; n++) {
      for (let side = 0; side < 6; side++) {
        const next = cubes[n] + grid.step[side];
        if (grid.shut[cubes[n]] & (1 << side) || reaches[next] === 1 || grid.middleOf(next, this.low).distanceTo(at) > wind.reachM) continue;
        reaches[next] = 1;
        cubes.push(next);
      }
    }
    this.winds.push(wind);
    const { afterBlast } = smokeConfig;
    this.add(afterBlast, this.high.copy(at).setY(at.y + afterBlast.upM));
  }

  /** A sheet of glass was hit: smoke goes through its hole from now on. */
  glassHit(pane: GlassPane): void {
    this.hitGlass.add(pane);
    this.glassToLookAt.add(pane);
  }

  /** True if somebody at one point cannot be seen from the other for the cloud between them. */
  hides(from: Vector3, to: Vector3): boolean {
    if (this.list.length === 0 || from.distanceTo(to) <= leakConfig.alwaysSeenM) return false;
    let thickness = 0;
    for (const cloud of this.list) if (!cloud.look.thin) thickness += cloud.thicknessBetween(from, to);
    return thickness >= leakConfig.hidesAtThickness;
  }

  /** None left, and all the glass whole again (instant restart). */
  clear(): void {
    for (const cloud of [...this.list]) this.end(cloud);
    for (const wind of [...this.winds]) this.calm(wind);
    for (const pane of this.hitGlass) this.glassToLookAt.add(pane);
    this.hitGlass.clear();
  }

  private end(cloud: Cloud): void {
    cloud.empty();
    this.list.splice(this.list.indexOf(cloud), 1);
    this.spare.push(cloud);
    this.changes++;
    if (this.list.length > 0) return;
    this.tunnels.clear(); // or the next cloud, much later, would start with them
    this.wakes.clear();
  }

  private spaces(): Box3[] {
    return this.list.map(({ bounds }) => bounds);
  }

  private calm(wind: Wind): void {
    for (const cube of wind.cubes) wind.reaches[cube] = 0;
    wind.cubes.length = 0;
    this.winds.splice(this.winds.indexOf(wind), 1);
    this.spareWinds.push(wind);
  }

  /** Only when there is smoke about to move: a fight breaks glass many times without any. */
  private lookAtGlass(): void {
    for (const pane of this.glassToLookAt) this.grid.lookAtGlass(pane);
    this.glassToLookAt.clear();
  }
}
