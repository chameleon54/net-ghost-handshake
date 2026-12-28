import type { Jolt } from '../weapons/viewmodel/turn';

// How the weapon in Rook's hands feels when it fires (decision 345) and when he moves (346). Looks only: damage, spread, times
// and where bullets go are elsewhere.

/**
 * Firing: 'new' is the kick below, the muzzle flash and the P9's puff. Movement: 'new' gives the weapon weight. 'before' is how
 * each was until 2026-12-28. To go back for good, write 'before' here. The dev panel switches between them while playing.
 * Handling: 'new' is the P9's own animations (config/pistolClips.ts, decision 348), 'before' the pack's. It changes the P9's times
 * too, so it is read once, when the page loads: change it here, not on the panel.
 */
export type Feel = 'new' | 'before';
export const weaponFeel: { firing: Feel; movement: Feel; readonly handling: Feel } = { firing: 'new', movement: 'new', handling: 'new' };

// A shot is two movements. The gun is slammed straight back to the eye and is home again in a tenth of a second (the push).
// Meanwhile the muzzle goes up, hangs there for a moment, and comes down slowly, dipping a little under the hold (the rise).
export const weaponFeelConfigDefaults = {
  /** The push: a fast spring. It is farthest back after about 0.03 s and swings a little past the hold. */
  pushFrequencyHz: 7,
  pushDampingRatio: 0.6,
  /** How fast the muzzle goes up: it is highest after about 0.07 s. */
  riseFrequencyHz: 11,
  riseDampingRatio: 0.75,
  /** Below 1 it dips under the hold before it rests. */
  settleDampingRatio: 0.7,
  /** No two shots are alike: each is stronger or weaker by up to this share. */
  strengthVariesShare: 0.18,
  /** Aiming, the gun turns only this much of it, so the sights stay near where the bullets go. */
  aimedTurnShare: 0.35,

  // Per shot: how far back, how far the muzzle turns up and the hands go up with it, and at most how far it turns and rolls to
  // a side. Chance picks the side; the lean favours the left (0 = neither, 1 = always left), as a one-handed grip gives way.
  riflePushM: 0.026,
  rifleRiseRad: 0.032,
  rifleSideRad: 0.014,
  rifleRollRad: 0.035,
  rifleLeanShare: 0,
  rifleLiftM: 0.002,
  /** A spray lifts the gun up to this many shots' worth, and pushes it into the shoulder as it goes. */
  rifleBuildUp: 2.2,
  rifleIntoShoulderM: 0.006,
  /** How fast it comes down again: higher is faster. */
  rifleSettleHz: 2.6,

  pistolPushM: 0.055,
  pistolRiseRad: 0.32,
  pistolSideRad: 0.05,
  pistolRollRad: 0.14,
  pistolLeanShare: 0.45,
  pistolLiftM: 0.016,
  pistolBuildUp: 1.2,
  pistolIntoShoulderM: 0,
  pistolSettleHz: 1.5,

  // The rifle's flash at the muzzle. Small and short on purpose: it comes 12 times a second.
  flashSec: 0.025,
  flashRadiusM: 0.09,
  /** Aiming it is smaller, because it is in the middle of the picture. */
  flashAimedShare: 0.5,
  flashBrightness: 1.6,
  /** Its light on the gun and the hands, which fades out over this time. */
  flashLightCandela: 0.3,
  flashLightSec: 0.09,

  // The P9 has its suppressor: a small puff in place of a flash (how far it spreads, how long it lasts).
  puffSizeM: 0.05,
  puffSec: 0.35,
  puffOpacity: 0.3,

  // Moving: one set of springs carries the weapon to where these put it, a little too far, and back (weight.ts). The numbers are
  // for full walking speed; sideways ones are for the right, the left is the mirror of it.
  weightFrequencyHz: 2.8,
  weightDampingRatio: 0.5,
  /** Aiming, only this much of all of it is left. */
  aimedWeightShare: 0.1,
  /** Strafing it stays behind, the muzzle most, and tips over into the way he goes. */
  strafeTrailM: 0.014,
  strafeYawRad: 0.025,
  strafeRollRad: 0.06,
  /** Walking forward it comes a little nearer, backward it goes a little out. */
  forwardTrailM: 0.012,
  /** In a fall it floats up, all of it from this speed on; landing at that speed it dips this far. */
  landFullMps: 9,
  fallLiftM: 0.03,
  fallPitchRad: 0.05,
  landDipM: 0.042,
  landPitchRad: 0.075,
  /** Sliding, he holds it across him: pulled in and tipped over to the left. */
  slideXM: 0.012,
  slideYM: 0.006,
  slideZM: 0.03,
  slidePitchRad: 0.03,
  slideYawRad: 0.02,
  slideRollRad: 0.24,
  /** Leaning, it goes over a little further than the view does. */
  leanSideM: 0.01,
  leanRollRad: 0.09,
} as const;

/** The live values the game reads. The debug panel (dev server only) changes these; Reset puts the defaults above back. */
export type WeaponFeelConfig = { -readonly [K in keyof typeof weaponFeelConfigDefaults]: number };
export const weaponFeelConfig: WeaponFeelConfig = { ...weaponFeelConfigDefaults };

/** The trigger of an empty or jammed gun: he feels nothing happen. */
export const emptyClickJolt: Jolt = { backM: -0.003, pitchRad: -0.022, rollRad: 0.014 };
