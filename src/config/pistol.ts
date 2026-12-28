import { checkLengthsSec, pistolHandlingClips, pistolReloadClip, pistolSlidePull as pull } from './hands';
import { ownPistolClips, pistolJamSteps, pistolMissChance, pistolReloads } from './pistolClips';

// Pistol (P9) tuning. All starting values, to be readjusted by feel. Units are in the names.
// The P9 is always suppressed (weapons.md); who hears it is the noise system's job, later.
export const pistolConfigDefaults = {
  /** Semi-automatic: one shot per click. This caps how fast clicking can fire. */
  fireRateRpm: 600,
  /** Reloading, aiming, drawing and putting away take as long as their animations (decisions 316 and 319), until both hands are back on the gun (348). */
  reloadTimeSec: ownPistolClips ? pistolReloads.quick.readySec : pistolReloadClip.lengthSec,
  emptyReloadRackSec: ownPistolClips ? pistolReloads.empty.readySec - pistolReloads.quick.readySec : pistolReloadClip.emptyLengthSec - pistolReloadClip.lengthSec,
  /** Under pressure the magazine sometimes hits the side of the grip first. */
  reloadMissChance: ownPistolClips ? pistolMissChance : 0,
  reloadMissExtraSec: pistolReloads.miss.readySec - pistolReloads.quick.readySec,
  checkMagazineSec: checkLengthsSec.pistol,
  drawTimeSec: pistolHandlingClips.drawLengthSec,
  hideTimeSec: pistolHandlingClips.hideLengthSec,
  /** A 1911's magazine (decision 319). Read once at start, so it is not on the tuning panel. */
  magazineRounds: 7,
  /** The Squad Waves loadout, including the loaded one. Read once at start. */
  startingMagazines: 3,
  /** As much as the rifle's: a full magazine kills an enemy with 100 health (decision 320). A headshot always kills. */
  bodyDamagePerHit: 15,

  // Heat and jams: the P9 does not heat, but has a very rare flat chance (about 1 in 400 shots) to jam.
  heatPerShot: 0,
  heatCoolPerSec: 15,
  heatCoolDelaySec: 0.4,
  heatSmokeStart: 50,
  jamHeatStart: 60,
  jamRiskPerShotAtMaxHeat: 0,
  jamRiskMax: 0.3,
  jamChanceFlat: 0.0025,
  jamFreeRounds: 5,
  jamFreeAfterClearSec: 10,
  /** At most: any press may clear it. What each takes is in `pistolJamSteps`; the four times below are for the handling before. */
  jamClearTaps: ownPistolClips ? pistolJamSteps.length : 2,
  // One tap is one pull of the slide, like the rifle's handle (decision 319).
  jamReachSec: pull.reachSec,
  jamPullSec: pull.pullSec + pull.homeSec,
  jamBackSec: pull.backSec,
  jamHandStaysSec: pull.waitSec + pull.leaveSec,

  // Aiming down sights. About 1.1 degrees of scatter from the hip, about 0.1 when aimed.
  hipSpreadRad: 0.019,
  aimedSpreadRad: 0.002,
  aimTimeSec: pistolHandlingClips.aimLengthSec,
  aimFovDeg: 62,
  aimMoveSpeedScale: 0.75,
  aimSensitivityScale: 0.8,

  // Recoil: a sharp kick that settles within about 0.1 s.
  recoilPitchPerShotRad: 0.03,
  recoilMaxPitchRad: 0.06,
  recoilYawPerShotRad: 0.006,
  recoilMaxYawRad: 0.02,
  recoilRecoveryDelaySec: 0.03,
  recoilRecoveryRadPerSec: 0.4,
} as const;

/** The live values the game reads. The debug panel (dev server only) changes these; Reset puts the defaults above back. */
export type PistolConfig = { -readonly [K in keyof typeof pistolConfigDefaults]: number };
export const pistolConfig: PistolConfig = { ...pistolConfigDefaults };
