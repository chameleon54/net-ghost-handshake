import { describe, expect, test } from 'vitest';
import { createRng } from '../src/audio/synth';
import { glassConfig } from '../src/config/glass';
import { areaM2 } from '../src/fx/glassFx';
import { afterHit, cutPane, heldUp, neighboursOf, pieceAt, reachOf, teethOf, walkGaps } from '../src/level/glassPieces';

// The chamber's panes, a tall narrow one and a tiny one: length, height.
const sizes: [number, number][] = [[12, 1], [2.9, 1], [4, 1.6], [1, 3], [0.3, 0.3]];

describe('cutting a pane into pieces', () => {
  test.each(sizes)('a %d x %d m pane: 30 to 80 convex pieces that cover it exactly and never leave it', (lengthM, heightM) => {
    for (let seed = 0; seed < 20; seed++) {
      const pieces = cutPane(lengthM, heightM, createRng(seed));
      expect(pieces.length).toBeGreaterThanOrEqual(glassConfig.pieces.min);
      expect(pieces.length).toBeLessThanOrEqual(glassConfig.pieces.max);
      let areaSum = 0;
      for (const { corners } of pieces) {
        expect(areaM2(corners)).toBeGreaterThan(0); // counter-clockwise, not empty
        areaSum += areaM2(corners);
        for (const { u, v } of corners) {
          expect(Math.min(u, v)).toBeGreaterThanOrEqual(-1e-9);
          expect(u).toBeLessThanOrEqual(lengthM + 1e-9);
          expect(v).toBeLessThanOrEqual(heightM + 1e-9);
        }
      }
      expect(areaSum).toBeCloseTo(lengthM * heightM, 6); // no gaps and no overlaps
    }
  });

  test('the same seed cuts the same way', () => {
    expect(cutPane(4, 1.6, createRng(7))).toEqual(cutPane(4, 1.6, createRng(7)));
  });

  test('every spot belongs to a piece; a hit takes out the one it goes through, however small the hole', () => {
    const pieces = cutPane(4, 1.6, createRng(1));
    for (const at of [{ u: 0, v: 0 }, { u: 2, v: 0.8 }, { u: 3.99, v: 1.59 }]) {
      const struck = pieceAt(pieces, at)!;
      expect(struck).toBeDefined();
      const left = afterHit(pieces, at, 0.001);
      expect(left).toEqual(pieces.filter((piece) => piece !== struck));
      expect(pieceAt(left, at)).toBeUndefined(); // a hole now
    }
  });

  test('pieces cut off from the foot fall; those joined to it round a hole stay', () => {
    const pieces = cutPane(4, 1.6, createRng(1));
    const neighbours = neighboursOf(pieces);
    expect(heldUp(pieces, neighbours)).toHaveLength(pieces.length);
    const holed = afterHit(pieces, { u: 2, v: 0.8 }, 0.35);
    expect(heldUp(holed, neighbours)).toHaveLength(holed.length); // held from the sides
    const cutThrough = pieces.filter((piece) => !(reachOf(piece, 'v').min <= 0.8 && reachOf(piece, 'v').max >= 0.8)); // a cut right across at 0.8 m
    const held = heldUp(cutThrough, neighbours);
    expect(held.length).toBeGreaterThan(0);
    expect(held.length).toBeLessThan(cutThrough.length);
    for (const piece of held) expect(reachOf(piece, 'v').max).toBeLessThan(0.8);
  });

  test('a body fits only through a hole wide enough, clear from the knee to above the head', () => {
    const block = (fromU: number, toU: number, fromV: number, toV: number) => ({ seed: { u: (fromU + toU) / 2, v: (fromV + toV) / 2 }, corners: [{ u: fromU, v: fromV }, { u: toU, v: fromV }, { u: toU, v: toV }, { u: fromU, v: toV }] });
    const { walkGapM, kneeM, headroomM } = glassConfig;
    const sides = (gapM: number) => [block(0, 1, 0, 2.4), block(1 + gapM, 4, 0, 2.4)];
    expect(walkGaps(sides(walkGapM - 0.01), 4)).toEqual([]);
    expect(walkGaps(sides(walkGapM + 0.01), 4)).toHaveLength(1);
    expect(walkGaps([...sides(1), block(1, 2, 0, kneeM)], 4)).toHaveLength(1); // low glass falls with it
    expect(walkGaps([...sides(1), block(1, 2, 0, kneeM + 0.05)], 4)).toEqual([]);
    expect(walkGaps([...sides(1), block(1, 2, headroomM, 2.4)], 4)).toHaveLength(1); // glass over the head
    expect(walkGaps([...sides(1), block(1, 2, headroomM - 0.05, 2.4)], 4)).toEqual([]);
    expect(walkGaps([], 4)).toEqual([{ fromM: 0, toM: 4 }]);
  });

  test('teeth stand on the bottom edge and stay short', () => {
    const teeth = teethOf(cutPane(12, 1, createRng(3)), createRng(4));
    expect(teeth.size).toBeGreaterThan(3);
    for (const [left, right, tip] of teeth.values()) {
      expect(left.v).toBeCloseTo(0);
      expect(right.v).toBeCloseTo(0);
      expect(tip.v).toBeGreaterThan(0);
      expect(tip.v).toBeLessThanOrEqual(glassConfig.toothMaxM);
    }
  });
});
