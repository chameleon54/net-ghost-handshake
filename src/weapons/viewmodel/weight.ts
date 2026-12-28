import { viewmodelConfig } from '../../config/viewmodel';
import { weaponFeelConfig as config } from '../../config/weaponFeel';
import type { BodyMotion } from '../../player/player';
import { Spring } from './spring';
import { clamp01, type Transform } from './timeline';

// The weapon has weight (decision 346): it trails behind when Rook starts, stops and strafes, floats in a fall, dips when he
// lands, is held across him in a slide, and tips over with a lean. One set of springs on top of whatever clip is playing, so
// it works with any clip and any weapon. It lives on through a change of weapon: his body does not stop. No drawing code here.

const parts = ['x', 'y', 'z', 'pitchRad', 'yawRad', 'rollRad'] as const;
const still = 1e-5; // closer than this to where it belongs and this slow, it is there
/** Speed as a share of full, -1 to 1: running trails no further than walking fast. */
const share = (speedMps: number): number => Math.max(-1, Math.min(1, speedMps / Math.max(viewmodelConfig.bobReferenceSpeedMps, 0.1)));

export class Weight {
  private readonly springs = Object.fromEntries(parts.map((part) => [part, new Spring(1, 1)])) as Record<(typeof parts)[number], Spring>;

  /** His feet hit the ground at `speedMps`: the weapon goes on down for a moment. */
  landed(speedMps: number): void {
    this.tune();
    const hard = clamp01(speedMps / Math.max(config.landFullMps, 0.1));
    this.springs.y.impulse(-config.landDipM * hard);
    this.springs.pitchRad.impulse(-config.landPitchRad * hard);
  }

  private tune(): void {
    for (const part of parts) {
      this.springs[part].frequencyHz = config.weightFrequencyHz;
      this.springs[part].dampingRatio = config.weightDampingRatio;
    }
  }

  /** Adds where the weapon is to `out`. */
  update(dtSec: number, { rightMps, forwardMps, fallMps, sliding, leanShare }: Readonly<BodyMotion>, aimBlend: number, out: Transform): void {
    this.tune();
    const { x, y, z, pitchRad, yawRad, rollRad } = this.springs;
    const right = sliding ? 0 : share(rightMps); // a slide has its own pose
    const forward = sliding ? 0 : share(forwardMps);
    const fall = clamp01(fallMps / Math.max(config.landFullMps, 0.1));
    const slide = sliding ? 1 : 0;
    x.target = -right * config.strafeTrailM + leanShare * config.leanSideM + slide * config.slideXM;
    y.target = fall * config.fallLiftM + slide * config.slideYM;
    z.target = forward * config.forwardTrailM + slide * config.slideZM;
    pitchRad.target = fall * config.fallPitchRad + slide * config.slidePitchRad;
    yawRad.target = right * config.strafeYawRad + slide * config.slideYawRad;
    rollRad.target = -right * config.strafeRollRad - leanShare * config.leanRollRad + slide * config.slideRollRad; // clockwise is negative
    const kept = 1 - (1 - config.aimedWeightShare) * aimBlend; // aiming, the sights stay where the bullets go
    for (const part of parts) {
      const spring = this.springs[part];
      spring.update(dtSec);
      if (spring.target === 0 && Math.abs(spring.value) < still && Math.abs(spring.velocity) < still) spring.reset();
      out[part] += spring.value * kept;
    }
  }
}
