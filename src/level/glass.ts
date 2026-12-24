import { Box3, Vector3 } from 'three';
import { createRng, seedFromText } from '../audio/synth';
import { glassConfig } from '../config/glass';
import type { RoomBox } from '../data/greyboxRoom';
import { distanceToBoxM, toLocal, toWorld, worldBounds } from './boxShape';
import { afterHit, cutPane, heldUp, neighboursOf, pieceAt, walkGaps, type FacePoint, type GlassPiece, type Stretch } from './glassPieces';

/** One sheet of breakable glass: a box of the level with `glass: true`, or a part of a long one (5.6C). */
export interface GlassPane {
  readonly id: string;
  readonly box: RoomBox;
  /** The square box around it on the world's axes (the pane itself, unless it is turned). */
  readonly bounds: Box3;
  hits: number;
  /** Nothing of it stands any more (but teeth, which block nothing). */
  broken: boolean;
  /** All its pieces, cut at its first hit; empty while it is whole. */
  pieces: readonly GlassPiece[];
  /** The pieces that still stand. */
  standing: readonly GlassPiece[];
  neighbours: ReadonlyMap<GlassPiece, readonly GlassPiece[]>;
  /** What bodies and routes meet: the whole box, then the parts beside its walk-through holes. Plain boxes, so nothing snags on a jagged edge. */
  blocks: readonly RoomBox[];
}

/** Whether a pane runs along its box's own x (it is thin along its z), or the other way round. */
export const runsAlongX = (box: RoomBox): boolean => box.depthM <= box.widthM;

const lengthOf = (box: RoomBox): number => Math.max(box.widthM, box.depthM);

/** The pane as it is drawn: a thin sheet in the middle of its box (5.6B). */
export const drawnPane = (box: RoomBox): RoomBox => ({ ...box, [runsAlongX(box) ? 'depthM' : 'widthM']: glassConfig.drawnThicknessM });

/** Glass that stands on the floor: a hole in it can be a way through. A raised one (a parapet) never is, for routes. */
export const standsOnFloor = (box: RoomBox): boolean => (box.yM ?? 0) === 0;

/** The part of a pane's box between two distances from its left end (where its pieces' `u` starts). */
function partOf(box: RoomBox, fromM: number, toM: number): RoomBox {
  const alongX = runsAlongX(box);
  const middleM = (fromM + toM) / 2 - lengthOf(box) / 2;
  const centre = alongX ? toWorld(box, middleM, 0) : toWorld(box, 0, -middleM);
  return { ...box, xM: centre.x, zM: centre.z, [alongX ? 'widthM' : 'depthM']: toM - fromM };
}

/** A long pane as sheets side by side with a thin gap between them; a short one as it is. */
function sheetsOf(box: RoomBox): RoomBox[] {
  const { sheetMaxM, sheetGapM } = glassConfig;
  const count = Math.max(1, Math.ceil(lengthOf(box) / sheetMaxM - 1e-6));
  if (count === 1) return [box];
  const sheetM = (lengthOf(box) - sheetGapM * (count - 1)) / count;
  return Array.from({ length: count }, (_, i) => partOf(box, i * (sheetM + sheetGapM), i * (sheetM + sheetGapM) + sheetM));
}

/** What a bullet or blast did to a pane: the pieces that came down, and whether bodies now meet something else. */
export interface GlassChange {
  readonly fallen: readonly GlassPiece[];
  readonly blocksChanged: boolean;
}

// The glass of a level and what still stands of it (level.md, "Breakable glass"). Plain rules, no drawing and no events:
// `GlassSystem` (glassSystem.ts) feeds it shots and blasts and tells the rest of the game. Panes are few, so every query is a loop.
// Rules (decision 312): bullets pass through glass, each knocking out the pieces round it; one through a hole touches
// nothing; pieces cut off from the pane's foot fall; a hole wide enough lets bodies through; the rest comes down when little
// is left; a blast shatters every sheet in its radius at once; all of it lasts until `reset` (a new run).
// shortcut: a gap is looked for in one sheet at a time, so two half gaps that meet at a joint stay closed until one is wide
// enough by itself; look across sheets if that is ever noticed.
export class GlassPanes {
  readonly panes: GlassPane[];
  private readonly found = new Vector3();

  /** Takes the level's boxes and keeps the solid glass ones. A box without an id (the old test room) is named by its place in the list. */
  constructor(boxes: readonly RoomBox[]) {
    this.panes = [];
    boxes.forEach((whole, index) => {
      if (!whole.glass || whole.solid === false) return;
      const name = (whole as { id?: string }).id ?? `glass-${index}`;
      sheetsOf(whole).forEach((box, i, sheets) => {
        const { min, max } = worldBounds(box);
        const bounds = new Box3(new Vector3(min.x, min.y, min.z), new Vector3(max.x, max.y, max.z));
        this.panes.push({ id: sheets.length === 1 ? name : `${name}/${i + 1}`, box, bounds, hits: 0, broken: false, pieces: [], standing: [], neighbours: new Map(), blocks: [box] });
      });
    });
  }

  anyIntact(): boolean {
    return this.panes.some((pane) => !pane.broken);
  }

  /** What blocks walking: the panes, less their walk-through holes. */
  blocks(): RoomBox[] {
    return this.panes.flatMap((pane) => pane.blocks);
  }

  /**
   * Where the line from `from` to `to` goes through standing glass of `pane`: the spot on its face, and the place in the
   * world written into `out`. Null if it misses the pane or flies through a hole. Tested in the pane's own axes, against
   * the thin sheet that is drawn in the middle of its box.
   */
  crossing(pane: GlassPane, from: Vector3, to: Vector3, out: Vector3): FacePoint | null {
    if (pane.broken) return null;
    const { box } = pane;
    const alongX = runsAlongX(box);
    const a = toLocal(box, from.x, from.z);
    const b = toLocal(box, to.x, to.z);
    const [offA, offB] = alongX ? [a.z, b.z] : [a.x, b.x];
    if (offA * offB > 0 || offA === offB) return null; // both ends on one side, or along the sheet
    const share = offA / (offA - offB);
    const alongM = alongX ? a.x + (b.x - a.x) * share : -(a.z + (b.z - a.z) * share);
    const at = { u: alongM + lengthOf(box) / 2, v: from.y + (to.y - from.y) * share - (box.yM ?? 0) };
    if (at.u < 0 || at.u > lengthOf(box) || at.v < 0 || at.v > box.heightM) return null;
    if (pane.pieces.length > 0 && !pieceAt(pane.standing, at)) return null;
    out.lerpVectors(from, to, share);
    return at;
  }

  /** True if standing glass is in the way of the line from `from` to `to`. */
  intactOnSegment(from: Vector3, to: Vector3): boolean {
    return this.panes.some((pane) => this.crossing(pane, from, to, this.found) !== null);
  }

  /** A bullet went through standing glass at `at`. */
  hit(pane: GlassPane, at: FacePoint): GlassChange {
    this.cut(pane);
    pane.hits++;
    const radii = glassConfig.holeRadiusM;
    const lengthM = lengthOf(pane.box);
    let standing = afterHit(pane.standing, at, radii[Math.min(pane.hits, radii.length) - 1]);
    let gaps = walkGaps(standing, lengthM);
    // Each round something more may fall: what was cut off, then the low rest in a gap, which may have held up more.
    for (let before = -1; before !== standing.length; ) {
      before = standing.length;
      standing = heldUp(standing, pane.neighbours);
      gaps = walkGaps(standing, lengthM);
      standing = standing.filter((piece) => !gaps.some((gap) => piece.seed.v <= glassConfig.kneeM && piece.seed.u > gap.fromM && piece.seed.u < gap.toM));
    }
    if (standing.length <= pane.pieces.length * glassConfig.restFallsShare) return this.shatter(pane);
    const fallen = pane.standing.filter((piece) => !standing.includes(piece));
    pane.standing = standing;
    const blocks = gaps.length === 0 ? [pane.box] : besideGaps(gaps, lengthM).map(({ fromM, toM }) => partOf(pane.box, fromM, toM));
    const same = blocks.length === pane.blocks.length && blocks.every((block, i) => lengthOf(block) === lengthOf(pane.blocks[i]) && block.xM === pane.blocks[i].xM && block.zM === pane.blocks[i].zM);
    if (!same) pane.blocks = blocks;
    return { fallen, blocksChanged: !same };
  }

  /** The panes a blast reaches: standing ones whose box is within `radiusM` of `position`. */
  inBlast(position: Vector3, radiusM: number): GlassPane[] {
    return this.panes.filter((pane) => !pane.broken && distanceToBoxM(pane.box, position.x, position.y, position.z) <= radiusM);
  }

  /** All that stands of a pane comes down. */
  shatter(pane: GlassPane): GlassChange {
    this.cut(pane);
    const fallen = pane.standing;
    pane.standing = [];
    pane.blocks = [];
    pane.broken = true;
    return { fallen, blocksChanged: true };
  }

  /** Every pane whole again, for a new run. */
  reset(): void {
    for (const pane of this.panes) Object.assign(pane, { hits: 0, broken: false, pieces: [], standing: [], neighbours: new Map(), blocks: [pane.box] });
  }

  /** Cuts a pane into its pieces if this is the first thing to hit it. The same pane is always cut the same way. */
  private cut(pane: GlassPane): void {
    if (pane.pieces.length > 0) return;
    pane.pieces = cutPane(lengthOf(pane.box), pane.box.heightM, createRng(seedFromText(pane.id)));
    pane.standing = pane.pieces;
    pane.neighbours = neighboursOf(pane.pieces);
  }
}

/** The stretches of a pane that are not a gap. */
function besideGaps(gaps: readonly Stretch[], lengthM: number): Stretch[] {
  const starts = [0, ...gaps.map((gap) => gap.toM)];
  const ends = [...gaps.map((gap) => gap.fromM), lengthM];
  return starts.map((fromM, i) => ({ fromM, toM: ends[i] })).filter(({ fromM, toM }) => toM - fromM > 1e-3);
}
