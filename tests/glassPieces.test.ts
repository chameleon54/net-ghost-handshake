import { describe, expect, test } from 'vitest';
import { createRng } from '../src/audio/synth';
import { glassConfig } from '../src/config/glass';
import { areaM2 } from '../src/fx/glassFx';
import { cutPane, knockedOut, teethOf } from '../src/fx/glassPieces';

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

  test('a hit knocks out at least one piece, even through a hole already there', () => {
    let standing = cutPane(4, 1.6, createRng(1));
    const at = { u: 2, v: 0.8 };
    for (let hit = 0; hit < 3; hit++) {
      const out = knockedOut(standing, at, 0.01);
      expect(out.length).toBe(1);
      standing = standing.filter((piece) => !out.includes(piece));
    }
    expect(knockedOut([], at, 1)).toEqual([]);
  });

  test('teeth stand on the bottom edge and stay short', () => {
    const teeth = teethOf(cutPane(12, 1, createRng(3)), createRng(4));
    expect(teeth.length).toBeGreaterThan(3);
    for (const [left, right, tip] of teeth) {
      expect(left.v).toBeCloseTo(0);
      expect(right.v).toBeCloseTo(0);
      expect(tip.v).toBeGreaterThan(0);
      expect(tip.v).toBeLessThanOrEqual(glassConfig.toothMaxM);
    }
  });
});
