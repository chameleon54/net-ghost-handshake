import { Vector3, type Box3 } from 'three';
import type { SmokeGrid } from './smokeGrid';

export interface HoleLook {
  /** How wide it is round the line: whole to `coreM` from it, then less and less to `edgeM`. */
  readonly coreM: number;
  readonly edgeM: number;
  /** How much each pass opens in the middle, and the most there can be there: 1 leaves no smoke. Over 1, it stays wholly open for a while first. */
  readonly opens: number;
  readonly most: number;
  /** How much closes again per second. */
  readonly closesPerSec: number;
}

const pieceM = 1; // a long line is done in pieces, so a slanting one does not ask the whole room

// Holes in the smoke along a line (5.9 part B): a bullet's tunnel, or the wake of somebody walking. They lie over the
// clouds and close by themselves, so no smoke is lost and how long one lasts does not depend on the cloud.
export class SmokeHoles {
  /** For each cube how open it is; from 1 on there is nothing to be seen of the smoke in it. */
  readonly open: Float32Array;
  /** The cubes with a hole: the first `count`. */
  private readonly cubes: Int32Array;
  private count = 0;
  private readonly way = new Vector3();
  private readonly from = new Vector3();
  private readonly low = new Vector3();
  private readonly high = new Vector3();

  constructor(private readonly grid: SmokeGrid, private readonly look: HoleLook) {
    this.open = new Float32Array(grid.solid.length);
    this.cubes = new Int32Array(grid.solid.length);
  }

  /** Something went from one point to another. `within`: the space each cloud takes up; nothing is done outside them. `widerM` is added all round. */
  cut(start: Vector3, end: Vector3, within: readonly Box3[], widerM = 0): void {
    const { way, from, low, high, open, cubes } = this;
    const { opens, most } = this.look;
    const [coreM, edgeM] = [this.look.coreM + widerM, this.look.edgeM + widerM];
    const lengthM = way.subVectors(end, start).length();
    if (lengthM > 0) way.divideScalar(lengthM);
    const pieces = Math.max(1, Math.ceil(lengthM / pieceM));
    for (let piece = 0; piece < pieces; piece++) {
      const [startM, endM] = [(piece / pieces) * lengthM, ((piece + 1) / pieces) * lengthM];
      from.copy(start).addScaledVector(way, startM);
      low.copy(start).addScaledVector(way, endM);
      high.copy(from).max(low).addScalar(edgeM);
      low.min(from).addScalar(-edgeM);
      if (!within.some(({ min, max }) => low.x < max.x && high.x > min.x && low.y < max.y && high.y > min.y && low.z < max.z && high.z > min.z)) continue;
      this.grid.near({ min: low, max: high }, (cube, x, y, z) => {
        this.grid.middle(x, y, z, from);
        const alongM = Math.min(Math.max(from.sub(start).dot(way), 0), lengthM);
        if (alongM < startM || (alongM >= endM && piece < pieces - 1)) return; // the next piece's
        const besideM = from.addScaledVector(way, -alongM).length();
        if (besideM >= edgeM) return;
        if (open[cube] === 0) cubes[this.count++] = cube;
        const part = Math.min((edgeM - besideM) / (edgeM - coreM), 1);
        open[cube] = Math.max(open[cube], Math.min(open[cube] + opens * part, most * part)); // a long burst keeps the soft edge
      });
    }
  }

  /** Holes close. */
  update(dtSec: number): void {
    const { open, cubes } = this;
    const closes = this.look.closesPerSec * dtSec;
    let left = 0;
    for (let n = 0; n < this.count; n++) {
      const cube = cubes[n];
      open[cube] = Math.max(open[cube] - closes, 0);
      if (open[cube] > 0) cubes[left++] = cube;
    }
    this.count = left;
  }

  /** How much of the smoke in a cube is still there, from 1 to 0. */
  leaves(cube: number): number {
    return this.open[cube] < 1 ? 1 - this.open[cube] : 0;
  }

  clear(): void {
    for (let n = 0; n < this.count; n++) this.open[this.cubes[n]] = 0;
    this.count = 0;
  }
}
