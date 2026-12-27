import { describe, expect, it } from 'vitest';
import { advanceFixedStep, clockBetween } from '../src/core/fixedStep';

// Step 0.25 s and gaps in quarters are exact in binary, so the maths below has no rounding noise.
const stepSec = 0.25;
const maxGapSec = 1;

describe('advanceFixedStep', () => {
  it('runs no update when less than one step has passed, and keeps the time', () => {
    expect(advanceFixedStep(0, 0.125, stepSec, maxGapSec)).toEqual({ steps: 0, accumulatorSec: 0.125 });
  });

  it('runs several updates when several steps have passed', () => {
    expect(advanceFixedStep(0, 0.75, stepSec, maxGapSec)).toEqual({ steps: 3, accumulatorSec: 0 });
  });

  it('carries leftover time into the next frame', () => {
    const first = advanceFixedStep(0, 0.375, stepSec, maxGapSec);
    expect(first).toEqual({ steps: 1, accumulatorSec: 0.125 });
    expect(advanceFixedStep(first.accumulatorSec, 0.125, stepSec, maxGapSec)).toEqual({ steps: 1, accumulatorSec: 0 });
  });

  it('cuts a huge frame gap to the maximum instead of catching up', () => {
    expect(advanceFixedStep(0, 60, stepSec, maxGapSec).steps).toBe(4);
  });

  it('ignores negative frame times', () => {
    expect(advanceFixedStep(0.125, -5, stepSec, maxGapSec)).toEqual({ steps: 0, accumulatorSec: 0.125 });
  });
});

describe('clockBetween', () => {
  it('is between the last two updates, so it moves on every frame', () => {
    expect([0, 0.5, 1].map((alpha) => clockBetween(1, 2, alpha))).toEqual([1, 1.5, 2]);
  });

  it('shows an action that has just begun, or begun again, as it is, and none when it is over', () => {
    expect(clockBetween(null, 0.1, 0.5)).toBe(0.1);
    expect(clockBetween(2, 0.1, 0.5)).toBe(0.1);
    expect(clockBetween(2, null, 0.5)).toBeNull();
  });
});
