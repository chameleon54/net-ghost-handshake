// Signs of life (5.5d, decision 299): how fast screens, lights, fans and the alarm beacon move.

export const lifeConfig = {
  /** How often the screens' moving pictures are redrawn: enough to read as live, cheap enough to cost nothing. */
  pictureRateHz: 10,
  /** How often the server racks' painted status lights change. */
  rackLightRateHz: 4,
  /** Fan blades' speed, turns a second. */
  fanTurnsPerSec: 1.6,
  /** The alarm beacon's beam, turns a second. */
  beaconTurnsPerSec: 0.7,
  /** The beacon's lamp pulses this many times a second. */
  beaconPulsePerSec: 1.4,
  /** A slow amber light: one blink this long (half on, half off). */
  slowBlinkSec: 2,
  /** A quick light: one blink this long. */
  quickBlinkSec: 0.5,
  /** A busy (activity) light changes on or off at random this often. */
  activityStepSec: 0.08,
  /**
   * A failing tube: mostly on, dark at random for one step of this long. A whole patch of floor blinks with it, so keep it
   * at 0.17 or more: that is at most 3 flashes a second, the usual limit for people sensitive to flashing light.
   */
  faultyStepSec: 0.2,
  /** The share of those steps it is on. */
  faultyOnShare: 0.8,
  /** How bright a light is when off, as a share of on (a dark LED is not quite black). */
  offBrightness: 0.12,
  /** How much a screen's brightness wobbles, as a share (a faint flicker). */
  screenFlicker: 0.06,
  /** The alarm banner on the screens flashes once this often. */
  alarmFlashSec: 1.2,
  /** A screen that is knocked this far from where the level puts it goes dark (decision 299, answer 6 a). */
  screenDarkAfterMoveM: 0.05,
  /** Security cameras (5.5g, decision 303) turn this far each way from where they point, degrees. */
  cameraSweepDeg: 35,
  /** One sweep there and back takes this long, seconds. */
  cameraSweepSec: 14,
};
