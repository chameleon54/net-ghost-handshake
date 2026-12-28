import { weaponFeelConfig as config } from '../../config/weaponFeel';
import type { GunId } from '../events';
import { Spring } from './spring';
import type { Transform } from './timeline';

// How a shot throws the gun (decision 345): a fast push back, and a rise that hangs for a moment and settles slowly. Each
// shot is a little different, and quick shots add up to a limit. No drawing code here.

const parts = ['y', 'z', 'pitchRad', 'yawRad', 'rollRad'] as const;
type Part = (typeof parts)[number];
const still = 1e-5; // closer than this to the hold and this slow, it is there

export class Kick {
  private readonly push = new Spring(1, 1);
  /** Where the shots have brought the gun: up at once, then slowly home. */
  private readonly brought = this.springs();
  /** The gun, which follows that with some weight. */
  private readonly gunAt = this.springs();
  private gun: GunId = 'rifle';

  /** `random` gives numbers from 0 to 1, like Math.random. */
  constructor(private readonly random: () => number = Math.random) {}

  private springs(): Record<Part, Spring> {
    return { y: new Spring(1, 1), z: new Spring(1, 1), pitchRad: new Spring(1, 1), yawRad: new Spring(1, 1), rollRad: new Spring(1, 1) };
  }

  fired(gun: GunId, aimBlend: number): void {
    this.gun = gun;
    this.tune();
    const strength = 1 + (this.random() * 2 - 1) * config.strengthVariesShare;
    const most = 1 + (config[`${gun}BuildUp`] - 1) * (1 - aimBlend); // aiming, a spray does not lift the sights
    const lean = config[`${gun}LeanShare`];
    const side = lean + (1 - lean) * (this.random() * 2 - 1); // -1 right, 1 left: the gun turns and rolls the same way
    this.push.impulse(config[`${gun}PushM`] * strength);
    this.bring('pitchRad', config[`${gun}RiseRad`] * strength, config[`${gun}RiseRad`] * most);
    this.bring('y', config[`${gun}LiftM`] * strength, config[`${gun}LiftM`] * most);
    this.bring('z', config[`${gun}IntoShoulderM`], config[`${gun}IntoShoulderM`] * most);
    this.bring('yawRad', side * config[`${gun}SideRad`], config[`${gun}SideRad`]);
    this.bring('rollRad', side * config[`${gun}RollRad`], config[`${gun}RollRad`]);
  }

  private bring(part: Part, by: number, most: number): void {
    const spring = this.brought[part];
    spring.value = Math.max(-most, Math.min(most, spring.value + by));
    spring.velocity = 0;
  }

  private tune(): void {
    this.push.frequencyHz = config.pushFrequencyHz;
    this.push.dampingRatio = config.pushDampingRatio;
    for (const part of parts) {
      this.brought[part].frequencyHz = config[`${this.gun}SettleHz`];
      this.brought[part].dampingRatio = config.settleDampingRatio;
      this.gunAt[part].frequencyHz = config.riseFrequencyHz;
      this.gunAt[part].dampingRatio = config.riseDampingRatio;
    }
  }

  /** Adds where the gun is to `out`. */
  update(dtSec: number, aimBlend: number, out: Transform): void {
    this.tune();
    this.push.update(dtSec);
    out.z += this.push.value;
    const aimedShare = 1 - (1 - config.aimedTurnShare) * aimBlend;
    for (const part of parts) {
      const from = this.brought[part];
      const at = this.gunAt[part];
      from.update(dtSec);
      at.target = from.value;
      at.update(dtSec);
      if (Math.abs(from.value) + Math.abs(at.value) < still && Math.abs(from.velocity) + Math.abs(at.velocity) < still) {
        from.reset();
        at.reset();
      }
      out[part] += at.value * (part === 'z' ? 1 : aimedShare);
    }
  }

  reset(): void {
    this.push.reset();
    for (const part of parts) {
      this.brought[part].reset();
      this.gunAt[part].reset();
    }
  }
}
