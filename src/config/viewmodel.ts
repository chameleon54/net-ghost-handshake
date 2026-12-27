// Weapon animation tuning (milestone 2.5). All starting values, to be readjusted by feel. Units are in the names.
// Offsets are in the camera's space: x right, y up, z toward the player (so a gun kicking back moves +z).
export const viewmodelConfigDefaults = {
  // The spring that settles the gun after a kick: higher frequency is snappier, damping ratio 1 means no overshoot.
  kickFrequencyHz: 14,
  kickDampingRatio: 0.45,
  // Per shot: how far the gun jumps back and how far the muzzle flips up.
  rifleKickBackM: 0.03,
  rifleKickUpRad: 0.05,
  pistolKickBackM: 0.045,
  pistolKickUpRad: 0.14,

  // Cycling the slide (pistol) or bolt (rifle) on a shot.
  rifleBoltBackM: 0.08,
  pistolSlideBackM: 0.04,
  slideBackSec: 0.04,

  // Draw of the grenade hand (the weapons have clips): it rises from below and tilts into place, with a little overshoot.
  drawLowerM: 0.28,
  drawTiltRad: 0.7,
  drawOvershoot: 1.6,

  // Sprint pose: the grenade hand is lowered and angled across.
  sprintPoseTimeSec: 0.18,
  sprintOffsetXM: -0.03,
  sprintOffsetYM: -0.12,
  sprintOffsetZM: 0.03,
  sprintPitchRad: -0.25,
  sprintYawRad: 0.6,
  sprintRollRad: -0.3,
  // The guns' and the knife's own, since they are held in real hands (7c.2): lowered and across, but in the picture.
  gunSprintOffsetXM: -0.02,
  gunSprintOffsetYM: -0.045,
  gunSprintOffsetZM: 0,
  gunSprintPitchRad: -0.15,
  gunSprintYawRad: 0.5,
  gunSprintRollRad: -0.2,

  /** While jammed the slide or bolt sits this part of the way back. */
  jammedSlideShare: 0.45,

  // A hot barrel (the heat values come from each gun's config): the smoke puffs.
  smokeEverySecAtStart: 0.35,
  smokeEverySecAtMaxHeat: 0.07,
  smokeLifeSec: 1.2,
  smokeRiseMps: 0.25,
  smokeSizeM: 0.03,
  smokeGrowth: 3,
  smokeOpacity: 0.35,

  // Checking the magazine (hold R; its movement is in hands.ts).
  /** The HUD's floating picture sits this far from the magazine on screen (x right, y up, in metres at the weapon's distance). */
  magPictureOffsetXM: -0.07,
  magPictureOffsetYM: 0.02,

  // A gun turned over by code (both inspects, and the pistol's jam): springs throw it from pose to pose, so it overshoots and settles.
  turnFrequencyHz: 3.2,
  turnDampingRatio: 0.55,
  /** Going back to the hold is faster and does not swing: he may want to shoot. */
  turnBackFrequencyHz: 5,
  turnBackDampingRatio: 0.8,
  // The slide's or bolt's hits shake it (`gunJolts` in hands.ts), and his hands are never quite still.
  joltFrequencyHz: 11,
  joltDampingRatio: 0.28,
  tremorRad: 0.012,
  // The player's view goes along with what the hands do (`src/config/head.ts`): by this share of the turns, and of the hits. 0 keeps it still.
  headFollowShare: 0.03,
  headShakeShare: 0.12,
  /** It sways with his steps, softer than all that: how far it dips with each and leans to its side, and how much more so running. */
  headWalkPitchRad: 0.003,
  headWalkRollRad: 0.004,
  headRunScale: 1.8,

  // Walking: the weapon sways side to side and bobs up and down, less when crouched or aiming.
  bobStrideM: 4,
  bobSideM: 0.006,
  bobUpM: 0.008,
  bobReferenceSpeedMps: 4,
  bobCrouchScale: 0.5,
  bobAimScale: 0.2,

  // Turning: the weapon lags a little behind the view, then catches up. Less when aiming.
  swayGain: 100,
  swayFrequencyHz: 15,
  swayDampingRatio: 0.85,
  swayMaxRad: 0.06,
  swayAimScale: 0.3,

  /** Slow motion for the dev panel's animation previews and kicks (1 is normal). */
  slowMotionScale: 1,
} as const;

/** The live values the game reads. The debug panel (dev server only) changes these; Reset puts the defaults above back. */
export type ViewmodelConfig = { -readonly [K in keyof typeof viewmodelConfigDefaults]: number };
export const viewmodelConfig: ViewmodelConfig = { ...viewmodelConfigDefaults };
