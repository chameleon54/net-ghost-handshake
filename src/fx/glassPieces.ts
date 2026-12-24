import type { Rng } from '../audio/synth';
import { glassConfig } from '../config/glass';

// Cuts a pane of glass into irregular pieces that fit together with no gaps (5.6B). Plain maths on the pane's face, no
// drawing: `u` runs along the pane and `v` up it, in metres from its lower left corner.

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

/** The pieces a bullet at `at` knocks out: those round it, or the nearest one left (a second bullet through the hole widens it). */
export function knockedOut(standing: readonly GlassPiece[], at: FacePoint, radiusM: number): GlassPiece[] {
  const distanceM = (piece: GlassPiece): number => Math.hypot(piece.seed.u - at.u, piece.seed.v - at.v);
  const near = standing.filter((piece) => distanceM(piece) <= radiusM);
  if (near.length > 0 || standing.length === 0) return near;
  return [standing.reduce((best, piece) => (distanceM(piece) < distanceM(best) ? piece : best))];
}

/** Jagged teeth left along the bottom edge of a shattered pane: a spike on some of the pieces that stood on it. */
export function teethOf(pieces: readonly GlassPiece[], rng: Rng): FacePoint[][] {
  const teeth: FacePoint[][] = [];
  for (const { corners } of pieces) {
    const foot = corners.filter((corner) => corner.v < 1e-6).sort((a, b) => a.u - b.u);
    if (foot.length < 2 || rng() > glassConfig.toothShare) continue;
    const left = foot[0];
    const right = foot[foot.length - 1];
    const topM = Math.max(...corners.map((corner) => corner.v));
    teeth.push([left, right, { u: left.u + (right.u - left.u) * rng(), v: Math.min(topM, glassConfig.toothMaxM) * (0.3 + 0.7 * rng()) }]);
  }
  return teeth;
}
