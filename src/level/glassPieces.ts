import type { Rng } from '../audio/synth';
import { glassConfig } from '../config/glass';

// Cuts a pane of glass into irregular pieces that fit together with no gaps (5.6B), and says which of them fall and where a
// body fits through (5.6C). Plain maths on the pane's face, no drawing: `u` runs along the pane and `v` up it, in metres from its lower left corner.

export interface FacePoint {
  readonly u: number;
  readonly v: number;
}

export interface GlassPiece {
  /** The point this piece grew round: every spot of the pane belongs to the piece whose seed is nearest. */
  readonly seed: FacePoint;
  /** Its corners, counter-clockwise. Always convex. */
  readonly corners: readonly FacePoint[];
}

/** Cuts a pane into 30 to 80 pieces by its size: points scattered over it, each keeping the area nearest to it. */
export function cutPane(lengthM: number, heightM: number, rng: Rng): GlassPiece[] {
  const { min, max, perM2 } = glassConfig.pieces;
  const wanted = Math.min(Math.max(lengthM * heightM * perM2, min), max);
  // One point per cell of a grid of about square cells, moved about inside its cell, so no piece is far bigger than the rest.
  const rows = Math.max(1, Math.round(Math.sqrt((wanted * heightM) / lengthM)));
  const columns = Math.max(1, Math.min(Math.ceil(wanted / rows), Math.floor(max / rows)));
  const seeds: FacePoint[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) seeds.push({ u: ((column + rng()) * lengthM) / columns, v: ((row + rng()) * heightM) / rows });
  }
  const whole: FacePoint[] = [{ u: 0, v: 0 }, { u: lengthM, v: 0 }, { u: lengthM, v: heightM }, { u: 0, v: heightM }];
  return seeds.map((seed) => ({ seed, corners: seeds.reduce((corners, other) => (other === seed ? corners : keepNearer(corners, seed, other)), whole) }));
}

/** The part of a convex shape that is nearer to `seed` than to `other`. */
function keepNearer(corners: readonly FacePoint[], seed: FacePoint, other: FacePoint): FacePoint[] {
  const du = other.u - seed.u;
  const dv = other.v - seed.v;
  const middle = ((seed.u + other.u) * du + (seed.v + other.v) * dv) / 2;
  const beyond = (p: FacePoint): number => p.u * du + p.v * dv - middle; // above 0: nearer to `other`
  const kept: FacePoint[] = [];
  corners.forEach((from, i) => {
    const to = corners[(i + 1) % corners.length];
    const a = beyond(from);
    const b = beyond(to);
    if (a <= 0) kept.push(from);
    if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
      const t = a / (a - b);
      kept.push({ u: from.u + (to.u - from.u) * t, v: from.v + (to.v - from.v) * t });
    }
  });
  return kept;
}

/** How far a piece reaches along the pane (`u`) or up it (`v`). */
export function reachOf({ corners }: GlassPiece, axis: 'u' | 'v'): { min: number; max: number } {
  const values = corners.map((corner) => corner[axis]);
  return { min: Math.min(...values), max: Math.max(...values) };
}

const onFoot = (piece: GlassPiece): boolean => reachOf(piece, 'v').min < 1e-6;

/** The piece that covers `at`, if one of these does. */
export function pieceAt(pieces: readonly GlassPiece[], at: FacePoint): GlassPiece | undefined {
  return pieces.find(({ corners }) =>
    corners.every((from, i) => {
      const to = corners[(i + 1) % corners.length];
      return (to.u - from.u) * (at.v - from.v) - (to.v - from.v) * (at.u - from.u) >= -1e-9; // on the inner side of every edge
    }),
  );
}

/** The pieces a bullet at `at` leaves standing: not the one it went through, nor those near it. */
export function afterHit(standing: readonly GlassPiece[], at: FacePoint, radiusM: number): GlassPiece[] {
  const struck = pieceAt(standing, at);
  return standing.filter((piece) => piece !== struck && Math.hypot(piece.seed.u - at.u, piece.seed.v - at.v) > radiusM);
}

/** Which pieces share an edge. */
export function neighboursOf(pieces: readonly GlassPiece[]): Map<GlassPiece, GlassPiece[]> {
  const sameCorner = (a: FacePoint, b: FacePoint): boolean => Math.abs(a.u - b.u) < 1e-6 && Math.abs(a.v - b.v) < 1e-6;
  const touching = (a: GlassPiece, b: GlassPiece): boolean => a.corners.filter((corner) => b.corners.some((other) => sameCorner(corner, other))).length >= 2;
  return new Map(pieces.map((piece) => [piece, pieces.filter((other) => other !== piece && touching(piece, other))]));
}

/** The pieces still held up: those on the pane's foot, and those joined to them through standing glass. */
export function heldUp(standing: readonly GlassPiece[], neighbours: ReadonlyMap<GlassPiece, readonly GlassPiece[]>): GlassPiece[] {
  const waiting = new Set(standing);
  const next = standing.filter(onFoot);
  const held = new Set(next);
  for (let piece = next.pop(); piece; piece = next.pop()) {
    for (const other of neighbours.get(piece) ?? []) {
      if (!waiting.has(other) || held.has(other)) continue;
      held.add(other);
      next.push(other);
    }
  }
  return standing.filter((piece) => held.has(piece));
}

/** A stretch of the pane, from its left end. */
export interface Stretch {
  readonly fromM: number;
  readonly toM: number;
}

/** The holes a body fits through: at least `walkGapM` wide with nothing standing above the knee and below head height. */
export function walkGaps(standing: readonly GlassPiece[], lengthM: number): Stretch[] {
  const { walkGapM, kneeM, headroomM } = glassConfig;
  const inTheWay = standing.filter((piece) => {
    const { min, max } = reachOf(piece, 'v');
    return max > kneeM && min < headroomM;
  });
  const gaps: Stretch[] = [];
  let clearFromM = 0;
  for (const { min, max } of [...inTheWay.map((piece) => reachOf(piece, 'u')).sort((a, b) => a.min - b.min), { min: lengthM, max: lengthM }]) {
    if (min - clearFromM >= walkGapM) gaps.push({ fromM: clearFromM, toM: min });
    clearFromM = Math.max(clearFromM, max);
  }
  return gaps;
}

/** Jagged teeth the fallen pieces leave along the foot of the pane: a spike for some of those that stood on it. */
export function teethOf(pieces: readonly GlassPiece[], rng: Rng): Map<GlassPiece, FacePoint[]> {
  const teeth = new Map<GlassPiece, FacePoint[]>();
  for (const piece of pieces) {
    const foot = piece.corners.filter((corner) => corner.v < 1e-6).sort((a, b) => a.u - b.u);
    if (foot.length < 2 || rng() > glassConfig.toothShare) continue;
    const left = foot[0];
    const right = foot[foot.length - 1];
    teeth.set(piece, [left, right, { u: left.u + (right.u - left.u) * rng(), v: Math.min(reachOf(piece, 'v').max, glassConfig.toothMaxM) * (0.3 + 0.7 * rng()) }]);
  }
  return teeth;
}
