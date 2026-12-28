import { Vector3, type Box3 } from 'three';
import { createRng } from '../audio/synth';
import { smokeConfig as config } from '../config/smoke';
import type { RoomBox } from '../data/greyboxRoom';
import { distanceToBoxM, rayTurnedBoxM, worldBounds } from '../level/boxShape';
import type { GlassPane, GlassPanes } from '../level/glass';

// The room as cubes that smoke moves through (milestone 5.9, decision 340). Two cubes side by side are joined unless something
// stands between their middles: a wall, a bench, or a sheet of glass, however thin. Boxes never change while playing, so they
// are worked out once, at load; glass is looked at again where it was hit, so smoke pours through the very hole in it.

/** One bit for each side of a cube: towards +x, -x, +y, -y, +z, -z. */
const sides = [1, 2, 4, 8, 16, 32] as const;
const ways = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)] as const;

/** Soft random blobs in a cube of `noiseSize` a side, 0 to 255, that repeat in every direction: cloudiness, for the rule and the picture. */
export const noiseSize = 32;
export const noise: Uint8Array<ArrayBuffer> = makeNoise();

type Point = { x: number; y: number; z: number };
type Bounds = { readonly min: Readonly<Point>; readonly max: Readonly<Point> };
/** A level's box; an `open` one (a cabinet, a shelf) has gaps that smoke goes through. */
type SmokeBox = RoomBox & { readonly open?: boolean };

/** What smoke cannot go through: all that is drawn, also a stair's steps (its hidden ramp is not). Glass is asked piece by piece. */
const stopsSmoke = (box: SmokeBox): boolean => box.kind !== 'marker' && box.drawn !== false && !box.open && !box.glass;

/** The space a level takes up, from the floor to its highest box. */
export function roomBounds(boxes: readonly RoomBox[]): Bounds {
  const all = boxes.map(worldBounds);
  const least = (axis: 'x' | 'z') => Math.min(...all.map(({ min }) => min[axis]));
  const most = (axis: 'x' | 'y' | 'z') => Math.max(...all.map(({ max }) => max[axis]));
  return { min: { x: least('x'), y: 0, z: least('z') }, max: { x: most('x'), y: Math.max(most('y'), config.lowestTopM), z: most('z') } };
}

export class SmokeGrid {
  /**
   * How many cubes along x, y and z, and where the first one's corner is. Cube (x, y, z) is number x + size.x * (y + size.y * z).
   * The outermost layer is a closed shell round the room, so a cube with smoke always has a cube on every side.
   */
  readonly size: Readonly<Point>;
  readonly corner: Readonly<Point>;
  /** For each cube, the sides that are shut (`sides`), and whether its middle is inside something. */
  readonly shut: Uint8Array;
  readonly solid: Uint8Array;
  /** How easily smoke moves on from each cube, about 1: lumps about a metre wide, so a cloud grows ragged. The same at every load. */
  readonly ease: Float32Array;
  /** How far apart in the list the cubes on either side are, for each of the six sides. */
  readonly step: readonly number[];
  /** The sides shut by boxes alone, to go back to when glass breaks. */
  private readonly shutByBoxes: Uint8Array;

  constructor(boxes: readonly SmokeBox[], private readonly glass: GlassPanes | null = null, { min, max }: Bounds = roomBounds(boxes)) {
    const count = (axis: 'x' | 'y' | 'z') => Math.ceil((max[axis] - min[axis]) / config.cubeM - 1e-6) + 2;
    this.size = { x: count('x'), y: count('y'), z: count('z') };
    this.corner = { x: min.x - config.cubeM, y: min.y - config.cubeM, z: min.z - config.cubeM };
    const { size } = this;
    this.step = [1, -1, size.x, -size.x, size.x * size.y, -size.x * size.y];
    this.shutByBoxes = new Uint8Array(size.x * size.y * size.z);
    this.solid = new Uint8Array(this.shutByBoxes.length);
    this.ease = new Float32Array(this.solid.length);
    const wrap = noiseSize - 1;
    this.each({ x: 0, y: 0, z: 0 }, { x: size.x - 1, y: size.y - 1, z: size.z - 1 }, (i, x, y, z) => {
      this.ease[i] = 1 + config.uneven * (noise[(x & wrap) + noiseSize * ((y & wrap) + noiseSize * (z & wrap))] / 127.5 - 1);
    });
    const inShell = (x: number, y: number, z: number) => x < 1 || y < 1 || z < 1 || x > size.x - 2 || y > size.y - 2 || z > size.z - 2;
    this.each({ x: 0, y: 0, z: 0 }, { x: size.x - 1, y: size.y - 1, z: size.z - 1 }, (i, x, y, z) => {
      if (inShell(x, y, z)) {
        this.solid[i] = 1;
        this.shutByBoxes[i] = 63;
      } else {
        this.shutByBoxes[i] = (x === size.x - 2 ? 1 : 0) | (x === 1 ? 2 : 0) | (y === size.y - 2 ? 4 : 0) | (y === 1 ? 8 : 0) | (z === size.z - 2 ? 16 : 0) | (z === 1 ? 32 : 0);
      }
    });
    const middle = { x: 0, y: 0, z: 0 };
    for (const box of boxes) {
      if (!stopsSmoke(box)) continue;
      const bounds = worldBounds(box);
      if (!box.yawDeg) {
        this.shutSquare(bounds);
        continue;
      }
      this.near(bounds, (i, x, y, z) => {
        this.middle(x, y, z, middle);
        if (distanceToBoxM(box, middle.x, middle.y, middle.z) === 0) this.solid[i] = 1;
        ways.forEach((way, axis) => {
          if (rayTurnedBoxM(middle, way, box) <= config.cubeM) this.shutSide(this.shutByBoxes, i, axis);
        });
      });
    }
    this.shut = this.shutByBoxes.slice();
    for (const pane of glass?.panes ?? []) this.lookAtGlass(pane);
  }

  /** The number of the cube a point is in, or -1 outside the room. */
  cubeAt({ x, y, z }: Point): number {
    const { size, corner } = this;
    const ix = Math.floor((x - corner.x) / config.cubeM);
    const iy = Math.floor((y - corner.y) / config.cubeM);
    const iz = Math.floor((z - corner.z) / config.cubeM);
    if (ix < 0 || iy < 0 || iz < 0 || ix >= size.x || iy >= size.y || iz >= size.z) return -1;
    return ix + size.x * (iy + size.y * iz);
  }

  /** The middle of a cube, by its number. */
  middleOf(cube: number, out: Vector3): Vector3 {
    const { x, y } = this.size;
    this.middle(cube % x, Math.floor(cube / x) % y, Math.floor(cube / (x * y)), out);
    return out;
  }

  /** The cube nearest to a point whose middle is free, or -1 if there is none within `withinM`. */
  freeCubeNear(at: Vector3, withinM: number): number {
    const own = this.cubeAt(at);
    if (own >= 0 && !this.solid[own]) return own;
    let best = -1;
    let bestM = withinM;
    const middle = { x: 0, y: 0, z: 0 };
    this.near({ min: { x: at.x - withinM, y: at.y - withinM, z: at.z - withinM }, max: { x: at.x + withinM, y: at.y + withinM, z: at.z + withinM } }, (i, x, y, z) => {
      if (this.solid[i]) return;
      this.middle(x, y, z, middle);
      const farM = Math.hypot(middle.x - at.x, middle.y - at.y, middle.z - at.z);
      if (farM < bestM) [best, bestM] = [i, farM];
    });
    return best;
  }

  /** Looks again at which cubes a sheet of glass keeps apart: at load, when it was hit, and when it is whole again. */
  lookAtGlass({ bounds }: GlassPane): void {
    const { glass } = this;
    if (!glass) return;
    const here = glass.panes.filter((pane) => pane.bounds.intersectsBox(bounds.clone().expandByScalar(config.cubeM))); // sheets side by side share cubes
    const [from, to, found] = [bounds.min.clone(), bounds.min.clone(), bounds.min.clone()];
    const cubes: { i: number; x: number; y: number; z: number }[] = [];
    this.near(bounds, (i, x, y, z) => {
      cubes.push({ i, x, y, z });
      ways.forEach((_, axis) => this.openSide(i, axis));
    });
    for (const { i, x, y, z } of cubes) {
      this.middle(x, y, z, from);
      ways.forEach((way, axis) => {
        to.copy(from).addScaledVector(way, config.cubeM);
        if (here.some((pane) => glass.crossing(pane, from, to, found) !== null)) this.shutSide(this.shut, i, axis);
      });
    }
  }

  /**
   * The same for a box square to the room, which nearly all are: the cubes it meets are simply counted off. Asking for each
   * way whether it meets the box took a third of a second for the chamber.
   */
  private shutSquare({ min, max }: Bounds): void {
    const { corner, size } = this;
    // The first and last cubes whose middle is in the box along an axis; with `ways`, also the cube whose way to the next one meets it.
    const range = (axis: 'x' | 'y' | 'z', ways: boolean) => [
      Math.max(Math.ceil((min[axis] - corner[axis]) / config.cubeM - 0.5 - (ways ? 1 : 0) - 1e-6), 0),
      Math.min(Math.floor((max[axis] - corner[axis]) / config.cubeM - 0.5 + 1e-6), size[axis] - 1),
    ];
    const visit = (along: number, act: (cube: number) => void) => {
      const [x, y, z] = [range('x', along === 0), range('y', along === 1), range('z', along === 2)];
      this.each({ x: x[0], y: y[0], z: z[0] }, { x: x[1], y: y[1], z: z[1] }, act);
    };
    visit(-1, (cube) => (this.solid[cube] = 1));
    ways.forEach((_, axis) => visit(axis, (cube) => this.shutSide(this.shutByBoxes, cube, axis)));
  }

  /** Shuts the way from a cube to the next one along an axis, from both sides. */
  private shutSide(shut: Uint8Array, cube: number, axis: number): void {
    shut[cube] |= sides[axis * 2];
    const next = cube + this.step[axis * 2];
    if (next < shut.length) shut[next] |= sides[axis * 2 + 1];
  }

  /** The same way as the boxes alone leave it. */
  private openSide(cube: number, axis: number): void {
    const [there, back] = [sides[axis * 2], sides[axis * 2 + 1]];
    this.shut[cube] = (this.shut[cube] & ~there) | (this.shutByBoxes[cube] & there);
    const next = cube + this.step[axis * 2];
    if (next < this.shut.length) this.shut[next] = (this.shut[next] & ~back) | (this.shutByBoxes[next] & back);
  }

  /** The middle of a cube, by its place. */
  middle(x: number, y: number, z: number, out: Point): void {
    out.x = this.corner.x + (x + 0.5) * config.cubeM;
    out.y = this.corner.y + (y + 0.5) * config.cubeM;
    out.z = this.corner.z + (z + 0.5) * config.cubeM;
  }

  /** Every cube in or right beside a space. */
  near({ min, max }: Bounds | Box3, visit: (cube: number, x: number, y: number, z: number) => void): void {
    const { corner, size } = this;
    const cube = (value: number, axis: 'x' | 'y' | 'z') => Math.min(Math.max(Math.floor((value - corner[axis]) / config.cubeM), 0), size[axis] - 1);
    const first = (axis: 'x' | 'y' | 'z') => cube(min[axis] - config.cubeM, axis);
    const last = (axis: 'x' | 'y' | 'z') => cube(max[axis] + config.cubeM, axis);
    this.each({ x: first('x'), y: first('y'), z: first('z') }, { x: last('x'), y: last('y'), z: last('z') }, visit);
  }

  private each(from: Point, to: Point, visit: (cube: number, x: number, y: number, z: number) => void): void {
    for (let z = from.z; z <= to.z; z++) for (let y = from.y; y <= to.y; y++) for (let x = from.x; x <= to.x; x++) visit(x + this.size.x * (y + this.size.y * z), x, y, z);
  }
}

function makeNoise(): Uint8Array<ArrayBuffer> {
  const random = createRng(noiseSize);
  const data = new Uint8Array(noiseSize ** 3);
  // One random value for each 4 x 4 x 4 cells, blended softly in between.
  const coarse = 8;
  const values = Array.from({ length: coarse ** 3 }, () => random());
  const value = (x: number, y: number, z: number) => values[((z % coarse) * coarse + (y % coarse)) * coarse + (x % coarse)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let z = 0, i = 0; z < noiseSize; z++) {
    for (let y = 0; y < noiseSize; y++) {
      for (let x = 0; x < noiseSize; x++, i++) {
        const [cx, cy, cz] = [x, y, z].map((v) => (v * coarse) / noiseSize);
        const [ix, iy, iz] = [cx, cy, cz].map(Math.floor);
        const [tx, ty, tz] = [ease(cx - ix), ease(cy - iy), ease(cz - iz)];
        let sum = 0;
        for (let k = 0; k < 8; k++) {
          const [dx, dy, dz] = [k & 1, (k >> 1) & 1, k >> 2];
          sum += value(ix + dx, iy + dy, iz + dz) * (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty) * (dz ? tz : 1 - tz);
        }
        data[i] = Math.round(255 * Math.min(Math.max((sum - 0.5) * 1.5 + 0.5, 0), 1));
      }
    }
  }
  return data;
}
