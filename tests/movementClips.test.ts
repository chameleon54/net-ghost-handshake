import { describe, expect, it } from 'vitest';
import { movementConfig } from '../src/config/movement';
import { playerConfig } from '../src/config/player';
import { MovementClips, type Moving } from '../src/weapons/viewmodel/movementClips';

// Which of the rifle's loops play (7c.2).

const dtSec = 1 / 60;
const run = (clips: MovementClips, moving: Moving, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / dtSec); i++) clips.update(dtSec, moving);
};
const after = (moving: Moving) => {
  const clips = new MovementClips();
  run(clips, moving, 2);
  return clips.shares;
};

describe('MovementClips', () => {
  it('plays the loop that fits what Rook does', () => {
    expect(after({}).breathe).toBeCloseTo(1);
    expect(after({ crouching: true }).breatheCrouch).toBeCloseTo(1);
    expect(after({ aimBlend: 1 }).breatheAim).toBeCloseTo(1);
    expect(after({ speedMps: playerConfig.moveSpeedMps }).walk).toBeCloseTo(1);
    expect(after({ speedMps: playerConfig.crouchSpeedMps, crouching: true }).walkCrouch).toBeCloseTo(1);
    expect(after({ speedMps: 2.4, aimBlend: 1 }).walkAim).toBeCloseTo(1);
    expect(after({ speedMps: playerConfig.sprintSpeedMps }).run).toBeCloseTo(1);
  });

  it('the shares always add up to 1 and never jump', () => {
    const clips = new MovementClips();
    let before = { ...clips.shares };
    const doing: Moving[] = [{ speedMps: 4 }, { speedMps: 6.5 }, {}, { speedMps: 2, crouching: true }, { crouching: true }, { speedMps: 4 }];
    for (const moving of doing) {
      for (let i = 0; i < 20; i++) {
        clips.update(dtSec, moving);
        expect(Object.values(clips.shares).reduce((sum, share) => sum + share, 0)).toBeCloseTo(1);
        for (const [name, share] of Object.entries(clips.shares)) expect(Math.abs(share - before[name as keyof typeof before])).toBeLessThan(0.3); // about 0.1 s to change over
        before = { ...clips.shares };
      }
    }
  });

  it('a loop is two footsteps long, and is eased to where the steps are heard', () => {
    const clips = new MovementClips();
    const speedMps = playerConfig.moveSpeedMps;
    const stepSec = movementConfig.stepEveryWalkM / speedMps;
    run(clips, { speedMps }, stepSec / 2); // half a step out
    let last = clips.strideShare;
    for (let step = 0; step < 8; step++) {
      clips.stepped();
      for (let i = 0; i < Math.round(stepSec / dtSec); i++) {
        clips.update(dtSec, { speedMps });
        const movedShare = (clips.strideShare - last + 1) % 1;
        expect(movedShare).toBeLessThan(0.1); // no jump, and never backward
        last = clips.strideShare;
      }
    }
    const steps = clips.strideShare * 2;
    expect(Math.abs(steps - Math.round(steps))).toBeLessThan(0.05);
  });
});
