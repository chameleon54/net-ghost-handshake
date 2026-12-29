import type { InputConfig } from '../config/input';
import type { PlayerConfig } from '../config/player';
import type { AudioConfig } from '../config/audio';
import type { CasingConfig } from '../config/casing';
import type { DialogueConfig } from '../config/dialogue';
import type { DummyConfig } from '../config/dummy';
import type { GrenadeConfig } from '../config/grenade';
import type { HealthConfig } from '../config/health';
import type { HealthFxConfig } from '../config/healthFx';
import type { KnifeConfig } from '../config/knife';
import type { MovementConfig } from '../config/movement';
import type { NoiseConfig } from '../config/noise';
import type { PistolConfig } from '../config/pistol';
import type { RifleConfig } from '../config/rifle';
import type { StandInConfig } from '../config/standInEnemy';
import type { CoverConfig } from '../config/cover';
import type { ExposureConfig } from '../config/exposure';
import type { SquadConfig } from '../config/squad';
import type { RoleValues } from '../config/roles';
import type { TierValues } from '../config/aggression';
import type { EnemyGunValues } from '../config/enemyGuns';
import type { EnemyGrenadeConfig } from '../config/enemyGrenades';
import type { EnemySoundConfig } from '../config/enemySounds';
import type { PickupConfig } from '../config/pickups';
import type { ViewmodelConfig } from '../config/viewmodel';
import type { WeaponFeelConfig } from '../config/weaponFeel';

// What the tuning panel offers, and the pure helpers behind its buttons. No DOM here, so it can be tested.

export interface Slider<Key extends string> {
  key: Key;
  /** Shown on the panel, with the unit. */
  label: string;
  min: number;
  max: number;
  step: number;
}

export interface Folder<Key extends string> {
  title: string;
  sliders: Slider<Key>[];
}

type PlayerKey = keyof PlayerConfig;
type InputKey = keyof InputConfig;
type RifleKey = keyof RifleConfig;
type DummyKey = keyof DummyConfig;
type PistolKey = keyof PistolConfig;
type KnifeKey = keyof KnifeConfig;
type ViewmodelKey = keyof ViewmodelConfig;
type CasingKey = keyof CasingConfig;
type AudioKey = keyof AudioConfig;
type GrenadeKey = keyof GrenadeConfig;
type NoiseKey = keyof NoiseConfig;
type HealthKey = keyof HealthConfig;
type MovementKey = keyof MovementConfig;
type HealthFxKey = keyof HealthFxConfig;
type StandInKey = keyof StandInConfig;
type CoverKey = keyof CoverConfig;
type ExposureKey = keyof ExposureConfig;
type SquadKey = keyof SquadConfig;
type RoleKey = keyof RoleValues;
type TierKey = keyof TierValues;
type EnemyGunKey = keyof EnemyGunValues;
type EnemyGrenadeKey = keyof EnemyGrenadeConfig;
type PickupKey = keyof PickupConfig;
type EnemySoundKey = keyof EnemySoundConfig;

// Ranges stop obviously broken values: a crouch shorter than the capsule is wide (0.6 m), a reach of zero, and so on.
export const playerFolders: Folder<PlayerKey>[] = [
  {
    title: 'Walking',
    sliders: [
      { key: 'moveSpeedMps', label: 'Walk speed (m/s)', min: 1, max: 10, step: 0.1 },
      { key: 'accelerationMps2', label: 'Acceleration (m/s²)', min: 5, max: 100, step: 1 },
      { key: 'brakingMps2', label: 'Braking (m/s²)', min: 5, max: 150, step: 1 },
    ],
  },
  {
    title: 'Sprint, crouch and size',
    sliders: [
      { key: 'sprintSpeedMps', label: 'Sprint speed (m/s)', min: 2, max: 14, step: 0.1 },
      { key: 'crouchSpeedMps', label: 'Crouch speed (m/s)', min: 0.5, max: 6, step: 0.1 },
      { key: 'heightM', label: 'Standing height (m)', min: 1.4, max: 2.2, step: 0.01 },
      { key: 'eyeHeightM', label: 'Standing eye height (m)', min: 1.1, max: 2.1, step: 0.01 },
      { key: 'crouchHeightM', label: 'Crouch height (m)', min: 0.7, max: 1.7, step: 0.01 },
      { key: 'crouchEyeHeightM', label: 'Crouch eye height (m)', min: 0.6, max: 1.6, step: 0.01 },
    ],
  },
  {
    title: 'Slide',
    sliders: [
      { key: 'slideStartSpeedMps', label: 'Start speed (m/s)', min: 3, max: 16, step: 0.1 },
      { key: 'slideEndSpeedMps', label: 'End speed (m/s)', min: 0, max: 10, step: 0.1 },
      { key: 'slideDurationSec', label: 'Duration (s)', min: 0.2, max: 2, step: 0.01 },
      { key: 'slideCooldownSec', label: 'Cooldown (s)', min: 0, max: 5, step: 0.05 },
      { key: 'slideEntrySpeedMps', label: 'Needed speed to start (m/s)', min: 0, max: 8, step: 0.1 },
      { key: 'slideBlockedSpeedMps', label: 'Wall stops slide below (m/s)', min: 0.1, max: 4, step: 0.1 },
      { key: 'slideSteerRateRadPerSec', label: 'Steer rate (rad/s)', min: 0, max: 4, step: 0.05 },
      { key: 'slideHeightM', label: 'Slide height (m)', min: 0.7, max: 1.2, step: 0.01 },
      { key: 'slideEyeHeightM', label: 'Slide eye height (m)', min: 0.5, max: 1.1, step: 0.01 },
    ],
  },
  {
    title: 'Lean',
    sliders: [
      { key: 'leanDistanceM', label: 'Lean distance (m)', min: 0, max: 0.8, step: 0.01 },
      { key: 'leanRollRad', label: 'Lean tilt (rad)', min: 0, max: 0.5, step: 0.005 },
      { key: 'leanSmoothingTimeSec', label: 'Lean smoothing (s)', min: 0.01, max: 0.3, step: 0.005 },
      { key: 'cameraClearanceM', label: 'Camera clearance from walls (m)', min: 0.1, max: 0.3, step: 0.005 },
    ],
  },
  {
    title: 'Camera feel',
    sliders: [{ key: 'eyeSmoothingTimeSec', label: 'Crouch camera ease (s)', min: 0.01, max: 0.4, step: 0.005 }],
  },
  {
    title: 'Falling',
    sliders: [
      { key: 'gravityMps2', label: 'Gravity (m/s²)', min: 5, max: 50, step: 0.5 },
      // Above about 36 m/s a fall could skip through a thin surface (see src/level/collision.ts).
      { key: 'maxFallSpeedMps', label: 'Fastest fall (m/s)', min: 5, max: 36, step: 0.5 },
      { key: 'groundSnapM', label: 'Stay on a slope going down: snap within (m)', min: 0, max: 0.5, step: 0.01 },
      { key: 'clearanceToleranceM', label: 'Overlap tolerance (m)', min: 0, max: 0.1, step: 0.005 },
    ],
  },
  {
    title: 'Climb and vault',
    sliders: [
      { key: 'mantleReachM', label: 'Reach (m)', min: 0.1, max: 1, step: 0.01 },
      { key: 'mantleMinHeightM', label: 'Smallest climb (m)', min: 0.1, max: 0.8, step: 0.01 },
      { key: 'vaultMaxHeightM', label: 'Highest vault (m)', min: 0.5, max: 1.5, step: 0.01 },
      { key: 'climbMaxHeightM', label: 'Highest climb (m)', min: 1, max: 3, step: 0.01 },
      { key: 'vaultMaxDepthM', label: 'Deepest vault (m)', min: 0.3, max: 2, step: 0.05 },
      { key: 'climbMinTopDepthM', label: 'Least top depth to stand (m)', min: 0.4, max: 1.5, step: 0.05 },
      { key: 'mantleProbeStepM', label: 'Depth probe step (m)', min: 0.05, max: 0.3, step: 0.01 },
      { key: 'vaultLandingMarginM', label: 'Vault landing margin (m)', min: 0, max: 0.5, step: 0.01 },
      { key: 'vaultMinSpeedMps', label: 'Vault: slowest crossing speed (m/s)', min: 1, max: 8, step: 0.1 },
      { key: 'vaultMinSec', label: 'Vault: shortest time (s)', min: 0.15, max: 1, step: 0.01 },
      { key: 'vaultMaxSec', label: 'Vault: longest time (s)', min: 0.2, max: 1.5, step: 0.01 },
      { key: 'vaultArcHeightM', label: 'Vault lift, highest obstacle (m)', min: 0, max: 0.8, step: 0.01 },
      { key: 'vaultArcMinHeightM', label: 'Vault lift, lowest obstacle (m)', min: 0, max: 0.8, step: 0.01 },
      { key: 'vaultHoldDecisionSec', label: 'Hold Space this long to climb (s)', min: 0.02, max: 0.4, step: 0.01 },
      { key: 'climbLowSec', label: 'Climb onto low cover (s)', min: 0.1, max: 1.5, step: 0.01 },
      { key: 'climbHighSec', label: 'Tall climb time (s)', min: 0.2, max: 2, step: 0.01 },
      { key: 'climbForwardLag', label: 'Climb: forward lag (1 = straight diagonal)', min: 1, max: 3, step: 0.05 },
    ],
  },
];

export const inputFolder: Folder<InputKey> = {
  title: 'Mouse',
  sliders: [
    { key: 'mouseSensitivityRadPerPx', label: 'Sensitivity (rad per pixel)', min: 0.0005, max: 0.008, step: 0.0001 },
    { key: 'pitchLimitRad', label: 'Look up and down limit (rad)', min: 0.5, max: 1.57, step: 0.01 },
    { key: 'holdTimeSec', label: 'Hold time for check or inspect (s)', min: 0.1, max: 0.8, step: 0.01 },
  ],
};

export const rifleFolders: Folder<RifleKey>[] = [
  {
    title: 'Rifle',
    sliders: [
      { key: 'fireRateRpm', label: 'Fire rate (rounds/min)', min: 100, max: 1500, step: 10 },
      { key: 'reloadTimeSec', label: 'Reload time (s)', min: 0.3, max: 5, step: 0.05 },
      { key: 'emptyReloadRackSec', label: 'Extra time for an empty reload (s)', min: 0, max: 2, step: 0.05 },
      { key: 'checkMagazineSec', label: 'Check magazine time (s)', min: 0.3, max: 4, step: 0.05 },
      { key: 'drawTimeSec', label: 'Draw time (s)', min: 0.05, max: 2, step: 0.05 },
      { key: 'hideTimeSec', label: 'Time to put it away (s)', min: 0, max: 2, step: 0.05 },
      { key: 'bodyDamagePerHit', label: 'Body damage per hit', min: 1, max: 200, step: 1 },
      { key: 'maxRangeM', label: 'Bullet range (m)', min: 10, max: 300, step: 5 },
    ],
  },
  {
    title: 'Rifle aiming',
    sliders: [
      { key: 'hipSpreadRad', label: 'Hip spread (rad)', min: 0, max: 0.1, step: 0.001 },
      { key: 'aimedSpreadRad', label: 'Aimed spread (rad)', min: 0, max: 0.05, step: 0.0005 },
      { key: 'aimTimeSec', label: 'Time to aim (s)', min: 0.02, max: 0.6, step: 0.01 },
      { key: 'aimFovDeg', label: 'Aimed field of view (deg)', min: 20, max: 90, step: 1 },
      { key: 'aimMoveSpeedScale', label: 'Aimed walking speed (share)', min: 0.1, max: 1, step: 0.05 },
      { key: 'aimSensitivityScale', label: 'Aimed turning (share)', min: 0.1, max: 1.5, step: 0.05 },
    ],
  },
  {
    title: 'Rifle heat and jams',
    sliders: [
      { key: 'heatPerShot', label: 'Heat per shot', min: 0, max: 30, step: 0.5 },
      { key: 'heatCoolPerSec', label: 'Cooling (heat per s)', min: 1, max: 80, step: 1 },
      { key: 'heatCoolDelaySec', label: 'Cooling starts after (s)', min: 0, max: 3, step: 0.05 },
      { key: 'heatSmokeStart', label: 'Smoke from heat', min: 0, max: 100, step: 1 },
      { key: 'jamHeatStart', label: 'Shots add jam risk from heat', min: 0, max: 99, step: 1 },
      { key: 'jamRiskPerShotAtMaxHeat', label: 'Jam risk added per shot at 100 heat', min: 0, max: 0.05, step: 0.0005 },
      { key: 'jamRiskMax', label: 'Most jam risk that builds up', min: 0, max: 1, step: 0.01 },
      { key: 'jamChanceFlat', label: 'Jam chance per shot, flat', min: 0, max: 0.05, step: 0.0005 },
      { key: 'jamFreeRounds', label: 'No jam in a magazine\'s first rounds', min: 0, max: 30, step: 1 },
      { key: 'jamFreeAfterClearSec', label: 'No jam for this long after clearing (s)', min: 0, max: 30, step: 0.5 },
      { key: 'jamClearTaps', label: 'Taps of R to clear a jam', min: 1, max: 10, step: 1 },
    ],
  },
  {
    title: 'Rifle recoil',
    sliders: [
      { key: 'recoilPitchPerShotRad', label: 'Kick up per shot (rad)', min: 0, max: 0.05, step: 0.001 },
      { key: 'recoilMaxPitchRad', label: 'Most kick up (rad)', min: 0, max: 0.5, step: 0.005 },
      { key: 'recoilYawPerShotRad', label: 'Sideways kick per shot (rad)', min: 0, max: 0.02, step: 0.0005 },
      { key: 'recoilMaxYawRad', label: 'Most sideways kick (rad)', min: 0, max: 0.2, step: 0.005 },
      { key: 'recoilRecoveryDelaySec', label: 'Settle delay after last shot (s)', min: 0, max: 0.5, step: 0.01 },
      { key: 'recoilRecoveryRadPerSec', label: 'Settle speed (rad/s)', min: 0.05, max: 3, step: 0.05 },
    ],
  },
  {
    title: 'Rifle effects',
    sliders: [
      { key: 'tracerSpeedMps', label: 'Tracer speed (m/s)', min: 50, max: 1000, step: 10 },
      { key: 'tracerLengthM', label: 'Tracer length (m)', min: 0.5, max: 20, step: 0.5 },
      { key: 'markRadiusM', label: 'Bullet mark radius (m)', min: 0.01, max: 0.2, step: 0.005 },
      { key: 'sparkSpeedMps', label: 'Impact sparks: speed (m/s)', min: 0, max: 15, step: 0.5 },
      { key: 'sparkLifeSec', label: 'Impact sparks: last (s)', min: 0.05, max: 1.5, step: 0.05 },
      { key: 'sparkSizeM', label: 'Impact sparks: size (m)', min: 0.005, max: 0.15, step: 0.005 },
    ],
  },
];

export const pistolFolders: Folder<PistolKey>[] = [
  {
    title: 'Pistol',
    sliders: [
      { key: 'fireRateRpm', label: 'Fastest clicking (rounds/min)', min: 100, max: 1500, step: 10 },
      { key: 'reloadTimeSec', label: 'Reload time (s)', min: 0.3, max: 5, step: 0.05 },
      { key: 'emptyReloadRackSec', label: 'Extra time for an empty reload (s)', min: 0, max: 2, step: 0.05 },
      { key: 'checkMagazineSec', label: 'Check magazine time (s)', min: 0.3, max: 4, step: 0.05 },
      { key: 'drawTimeSec', label: 'Draw time (s)', min: 0.05, max: 2, step: 0.05 },
      { key: 'hideTimeSec', label: 'Time to put it away (s)', min: 0, max: 2, step: 0.05 },
      { key: 'bodyDamagePerHit', label: 'Body damage per hit', min: 1, max: 200, step: 1 },
    ],
  },
  {
    title: 'Pistol aiming',
    sliders: [
      { key: 'hipSpreadRad', label: 'Hip spread (rad)', min: 0, max: 0.1, step: 0.001 },
      { key: 'aimedSpreadRad', label: 'Aimed spread (rad)', min: 0, max: 0.05, step: 0.0005 },
      { key: 'aimTimeSec', label: 'Time to aim (s)', min: 0.02, max: 0.6, step: 0.01 },
      { key: 'aimFovDeg', label: 'Aimed field of view (deg)', min: 20, max: 90, step: 1 },
      { key: 'aimMoveSpeedScale', label: 'Aimed walking speed (share)', min: 0.1, max: 1, step: 0.05 },
      { key: 'aimSensitivityScale', label: 'Aimed turning (share)', min: 0.1, max: 1.5, step: 0.05 },
    ],
  },
  {
    title: 'Pistol jams',
    sliders: [
      { key: 'heatPerShot', label: 'Heat per shot', min: 0, max: 30, step: 0.5 },
      { key: 'heatCoolPerSec', label: 'Cooling (heat per s)', min: 1, max: 80, step: 1 },
      { key: 'heatCoolDelaySec', label: 'Cooling starts after (s)', min: 0, max: 3, step: 0.05 },
      { key: 'heatSmokeStart', label: 'Smoke from heat', min: 0, max: 100, step: 1 },
      { key: 'jamHeatStart', label: 'Shots add jam risk from heat', min: 0, max: 99, step: 1 },
      { key: 'jamRiskPerShotAtMaxHeat', label: 'Jam risk added per shot at 100 heat', min: 0, max: 0.05, step: 0.0005 },
      { key: 'jamRiskMax', label: 'Most jam risk that builds up', min: 0, max: 1, step: 0.01 },
      { key: 'jamChanceFlat', label: 'Jam chance per shot, flat', min: 0, max: 0.05, step: 0.0005 },
      { key: 'jamFreeRounds', label: 'No jam in a magazine\'s first rounds', min: 0, max: 30, step: 1 },
      { key: 'jamFreeAfterClearSec', label: 'No jam for this long after clearing (s)', min: 0, max: 30, step: 0.5 },
    ],
  },
  {
    title: 'Pistol recoil',
    sliders: [
      { key: 'recoilPitchPerShotRad', label: 'Kick up per shot (rad)', min: 0, max: 0.1, step: 0.001 },
      { key: 'recoilMaxPitchRad', label: 'Most kick up (rad)', min: 0, max: 0.5, step: 0.005 },
      { key: 'recoilYawPerShotRad', label: 'Sideways kick per shot (rad)', min: 0, max: 0.02, step: 0.0005 },
      { key: 'recoilMaxYawRad', label: 'Most sideways kick (rad)', min: 0, max: 0.2, step: 0.005 },
      { key: 'recoilRecoveryDelaySec', label: 'Settle delay after last shot (s)', min: 0, max: 0.5, step: 0.01 },
      { key: 'recoilRecoveryRadPerSec', label: 'Settle speed (rad/s)', min: 0.05, max: 3, step: 0.05 },
    ],
  },
];

/** Pistol config values that are deliberately not on the panel: they are read once when the game starts. */
export const pistolKeysNotOnPanel: readonly PistolKey[] = ['magazineRounds', 'startingMagazines', 'jamClearTaps', 'jamReachSec', 'jamPullSec', 'jamBackSec', 'jamHandStaysSec', 'reloadMissChance', 'reloadMissExtraSec']; // the animations' times; only the P9 can miss

/** Weapon animation numbers. Slow motion is not here: it has its own slider next to the preview buttons. */
export const viewmodelFolders: Folder<ViewmodelKey>[] = [
  {
    title: 'Kick and slide',
    sliders: [
      { key: 'kickFrequencyHz', label: 'Spring speed (Hz)', min: 4, max: 40, step: 0.5 },
      { key: 'kickDampingRatio', label: 'Spring damping (1 = no overshoot)', min: 0.1, max: 1.5, step: 0.05 },
      { key: 'rifleKickBackM', label: 'Rifle kick back (m)', min: 0, max: 0.1, step: 0.005 },
      { key: 'rifleKickUpRad', label: 'Rifle muzzle flip (rad)', min: 0, max: 0.3, step: 0.005 },
      { key: 'pistolKickBackM', label: 'Pistol kick back (m)', min: 0, max: 0.1, step: 0.005 },
      { key: 'pistolKickUpRad', label: 'Pistol muzzle flip (rad)', min: 0, max: 0.4, step: 0.005 },
      { key: 'rifleBoltBackM', label: 'Rifle bolt travel (m)', min: 0, max: 0.1, step: 0.005 },
      { key: 'pistolSlideBackM', label: 'Pistol slide travel (m)', min: 0, max: 0.1, step: 0.005 },
      { key: 'slideBackSec', label: 'Slide back time (s)', min: 0.01, max: 0.2, step: 0.005 },
    ],
  },
  {
    title: 'Sprint pose',
    sliders: [
      { key: 'sprintPoseTimeSec', label: 'Sprint pose time (s)', min: 0.02, max: 0.6, step: 0.01 },
      { key: 'gunSprintOffsetXM', label: 'Sprint: right (m)', min: -0.2, max: 0.2, step: 0.005 },
      { key: 'gunSprintOffsetYM', label: 'Sprint: up (m)', min: -0.3, max: 0.1, step: 0.005 },
      { key: 'gunSprintOffsetZM', label: 'Sprint: toward you (m)', min: -0.2, max: 0.2, step: 0.005 },
      { key: 'gunSprintPitchRad', label: 'Sprint: muzzle up (rad)', min: -1, max: 1, step: 0.05 },
      { key: 'gunSprintYawRad', label: 'Sprint: muzzle left (rad)', min: -1, max: 1, step: 0.05 },
      { key: 'gunSprintRollRad', label: 'Sprint: roll (rad)', min: -1, max: 1, step: 0.05 },
    ],
  },
  {
    title: 'Reload and knife',
    sliders: [
    ],
  },
  {
    title: 'Jam rack and smoke',
    sliders: [
      { key: 'jammedSlideShare', label: 'Jammed slide position (share)', min: 0, max: 1, step: 0.05 },
      { key: 'smokeEverySecAtStart', label: 'Smoke: puff every (s), just warm', min: 0.05, max: 2, step: 0.05 },
      { key: 'smokeEverySecAtMaxHeat', label: 'Smoke: puff every (s), at 100 heat', min: 0.02, max: 1, step: 0.01 },
      { key: 'smokeLifeSec', label: 'Smoke: lasts (s)', min: 0.2, max: 4, step: 0.1 },
      { key: 'smokeRiseMps', label: 'Smoke: rises (m/s)', min: 0, max: 1.5, step: 0.05 },
      { key: 'smokeSizeM', label: 'Smoke: starting size (m)', min: 0.005, max: 0.15, step: 0.005 },
      { key: 'smokeGrowth', label: 'Smoke: growth (times)', min: 1, max: 8, step: 0.5 },
      { key: 'smokeOpacity', label: 'Smoke: opacity', min: 0.05, max: 1, step: 0.05 },
    ],
  },
  {
    title: 'Check, inspect and walking',
    sliders: [
      { key: 'magPictureOffsetXM', label: 'Check picture: right of the magazine (m)', min: -0.3, max: 0.3, step: 0.01 },
      { key: 'magPictureOffsetYM', label: 'Check picture: above the magazine (m)', min: -0.3, max: 0.3, step: 0.01 },
      { key: 'turnFrequencyHz', label: 'Gun turned over: speed (Hz)', min: 1, max: 8, step: 0.1 },
      { key: 'turnDampingRatio', label: 'Gun turned over: damping (1 = no overshoot)', min: 0.2, max: 1.2, step: 0.05 },
      { key: 'turnBackFrequencyHz', label: 'Gun back to the hold: speed (Hz)', min: 1, max: 10, step: 0.1 },
      { key: 'turnBackDampingRatio', label: 'Gun back to the hold: damping', min: 0.2, max: 1.2, step: 0.05 },
      { key: 'joltFrequencyHz', label: 'Slide and bolt hits: shake speed (Hz)', min: 2, max: 25, step: 0.5 },
      { key: 'joltDampingRatio', label: 'Slide and bolt hits: shake damping', min: 0.1, max: 1, step: 0.02 },
      { key: 'tremorRad', label: 'Tremor while a gun is turned (rad)', min: 0, max: 0.05, step: 0.001 },
      { key: 'headFollowShare', label: 'View follows the hands (share, 0 = off)', min: 0, max: 0.15, step: 0.005 },
      { key: 'headShakeShare', label: 'View shakes with its hits (share, 0 = off)', min: 0, max: 0.6, step: 0.02 },
      { key: 'headWalkPitchRad', label: 'View dips with each step (rad, 0 = off)', min: 0, max: 0.02, step: 0.0005 },
      { key: 'headWalkRollRad', label: 'View leans with each step (rad, 0 = off)', min: 0, max: 0.02, step: 0.0005 },
      { key: 'headRunScale', label: 'View: more with running steps (times)', min: 0, max: 5, step: 0.1 },
      { key: 'bobStrideM', label: 'Bob: one cycle every (m)', min: 0.5, max: 8, step: 0.1 },
      { key: 'bobSideM', label: 'Bob: sideways (m)', min: 0, max: 0.03, step: 0.001 },
      { key: 'bobUpM', label: 'Bob: up and down (m)', min: 0, max: 0.03, step: 0.001 },
      { key: 'bobReferenceSpeedMps', label: 'Bob: full at this speed (m/s)', min: 1, max: 8, step: 0.1 },
      { key: 'bobCrouchScale', label: 'Bob: crouched (share)', min: 0, max: 1, step: 0.05 },
      { key: 'bobAimScale', label: 'Bob: aiming (share)', min: 0, max: 1, step: 0.05 },
      { key: 'swayGain', label: 'Sway: strength', min: 0, max: 400, step: 5 },
      { key: 'swayFrequencyHz', label: 'Sway: spring speed (Hz)', min: 1, max: 30, step: 0.5 },
      { key: 'swayDampingRatio', label: 'Sway: damping (1 = no overshoot)', min: 0.1, max: 1.5, step: 0.05 },
      { key: 'swayMaxRad', label: 'Sway: most lag (rad)', min: 0, max: 0.2, step: 0.005 },
      { key: 'swayAimScale', label: 'Sway: aiming (share)', min: 0, max: 1, step: 0.05 },
    ],
  },
];

/** Viewmodel config values that are deliberately not in those folders. */
export const viewmodelKeysNotOnPanel: readonly ViewmodelKey[] = ['slowMotionScale']; // next to the preview buttons

export const movementFolder: Folder<MovementKey> = {
  title: 'Movement sounds',
  sliders: [
    { key: 'stepEveryWalkM', label: 'Step spacing, walking (m)', min: 0.5, max: 4, step: 0.1 },
    { key: 'stepEveryCrouchM', label: 'Step spacing, crouching (m)', min: 0.5, max: 4, step: 0.1 },
    { key: 'stepEverySprintM', label: 'Step spacing, sprinting (m)', min: 0.5, max: 5, step: 0.1 },
    { key: 'stepVolumeWalk', label: 'Footstep volume, walking', min: 0, max: 1.5, step: 0.05 },
    { key: 'stepVolumeCrouch', label: 'Footstep volume, crouching', min: 0, max: 1.5, step: 0.05 },
    { key: 'stepVolumeSprint', label: 'Footstep volume, sprinting', min: 0, max: 1.5, step: 0.05 },
    { key: 'footPitchShare', label: 'Left and right foot pitch apart', min: 0, max: 0.15, step: 0.005 },
    { key: 'slideVolume', label: 'Slide volume', min: 0, max: 1.5, step: 0.05 },
    { key: 'vaultVolume', label: 'Vault volume', min: 0, max: 1.5, step: 0.05 },
    { key: 'climbVolume', label: 'Climb volume', min: 0, max: 1.5, step: 0.05 },
    { key: 'landMinSpeedMps', label: 'Landings slower than this are silent (m/s)', min: 1, max: 9, step: 0.5 },
    { key: 'landSoftMinVolume', label: 'Quietest landing volume', min: 0, max: 1, step: 0.05 },
  ],
};

export const noiseFolder: Folder<NoiseKey> = {
  title: 'Noise (how far enemies hear)',
  sliders: [
    { key: 'wallMuffleShare', label: 'Through a wall or prop: carries (share)', min: 0, max: 1, step: 0.05 },
    { key: 'rifleShotM', label: 'M4-A shot (m)', min: 0, max: 100, step: 1 },
    { key: 'pistolShotM', label: 'P9 shot, suppressed (m)', min: 0, max: 50, step: 0.5 },
    { key: 'impactM', label: 'Bullet hitting a surface (m)', min: 0, max: 60, step: 1 },
    { key: 'emptyClickM', label: 'Empty click (m)', min: 0, max: 40, step: 1 },
    { key: 'reloadM', label: 'Starting a reload (m)', min: 0, max: 40, step: 1 },
    { key: 'jamM', label: 'A jam (m)', min: 0, max: 40, step: 1 },
    { key: 'jamClickM', label: 'Dead click when jammed (m)', min: 0, max: 40, step: 1 },
    { key: 'rackM', label: 'Rack while clearing a jam (m)', min: 0, max: 40, step: 1 },
    { key: 'knifeSwingM', label: 'Knife swing (m)', min: 0, max: 20, step: 0.5 },
    { key: 'knifeStabM', label: 'Knife stab (m)', min: 0, max: 20, step: 0.5 },
    { key: 'grenadeBounceM', label: 'Grenade bounce (m)', min: 0, max: 40, step: 1 },
    { key: 'grenadeBlastM', label: 'Grenade blast (m)', min: 0, max: 200, step: 5 },
    { key: 'glassHitM', label: 'Bullet through glass (m)', min: 0, max: 60, step: 1 },
    { key: 'glassBreakM', label: 'Glass shattering (m)', min: 0, max: 60, step: 1 },
    { key: 'propFallM', label: 'Prop falling (m)', min: 0, max: 40, step: 1 },
    { key: 'propGlassBreakM', label: 'Glassware shattering (m)', min: 0, max: 40, step: 1 },
    { key: 'propPaperM', label: 'Paper bursting (m)', min: 0, max: 20, step: 1 },
    { key: 'lightCrashM', label: 'Strip light crashing down (m)', min: 0, max: 60, step: 1 },
    { key: 'walkStepM', label: 'Footstep, walking (m)', min: 0, max: 40, step: 0.5 },
    { key: 'crouchStepM', label: 'Footstep, crouching (m)', min: 0, max: 40, step: 0.5 },
    { key: 'sprintStepM', label: 'Footstep, sprinting (m)', min: 0, max: 60, step: 0.5 },
    { key: 'slideM', label: 'Slide (m)', min: 0, max: 40, step: 0.5 },
    { key: 'vaultM', label: 'Vault (m)', min: 0, max: 40, step: 0.5 },
    { key: 'climbM', label: 'Climb (m)', min: 0, max: 40, step: 0.5 },
    { key: 'landingSoftM', label: 'Landing, light (m)', min: 0, max: 40, step: 0.5 },
    { key: 'landingHardM', label: 'Landing, hard fall (m)', min: 0, max: 60, step: 0.5 },
  ],
};

export const grenadeFolder: Folder<GrenadeKey> = {
  title: 'Grenades',
  sliders: [
    { key: 'fuseSec', label: 'Fuse (s)', min: 0.5, max: 8, step: 0.1 },
    { key: 'tickSlowSec', label: 'Cooking: ticks apart at first (s)', min: 0.05, max: 1, step: 0.05 },
    { key: 'tickFastSec', label: 'Cooking: and at the end (s)', min: 0.05, max: 1, step: 0.05 },
    { key: 'throwSpeedMps', label: 'Throw speed (m/s)', min: 3, max: 30, step: 0.5 },
    { key: 'throwUpRad', label: 'Aimed above view (rad)', min: 0, max: 0.8, step: 0.01 },
    { key: 'gravityMps2', label: 'Gravity (m/s²)', min: 1, max: 30, step: 0.5 },
    { key: 'restitution', label: 'Bounce (share of speed kept)', min: 0, max: 0.9, step: 0.05 },
    { key: 'friction', label: 'Sideways speed lost in a bounce', min: 0, max: 1, step: 0.05 },
    { key: 'restSpeedMps', label: 'Comes to rest below (m/s)', min: 0.1, max: 3, step: 0.1 },
    { key: 'blastRadiusM', label: 'Blast radius (m)', min: 1, max: 15, step: 0.5 },
    { key: 'damageAtCentre', label: 'Damage at the centre', min: 1, max: 500, step: 5 },
    { key: 'damageAtEdge', label: 'Damage at the edge', min: 0, max: 500, step: 5 },
    { key: 'targetChestHeightM', label: 'Blast aims this high (m)', min: 0.3, max: 1.6, step: 0.05 },
    { key: 'targetChestShareOfHeight', label: 'On a crouched target, at most (share of height)', min: 0.2, max: 1, step: 0.05 },
    { key: 'blastLiftM', label: 'Blast starts this far up (m)', min: 0, max: 0.6, step: 0.05 },
    { key: 'shakeMaxRad', label: 'Camera shake, closest (rad)', min: 0, max: 0.2, step: 0.005 },
    { key: 'shakeRadiusM', label: 'Camera shake reaches (m)', min: 1, max: 40, step: 1 },
  ],
};

/** Grenade values that are deliberately not on the panel: they are read once when the game starts. */
export const grenadeKeysNotOnPanel: readonly GrenadeKey[] = ['startingGrenades', 'carryLimit'];

export const audioFolder: Folder<AudioKey> = {
  title: 'Audio',
  sliders: [
    { key: 'masterVolume', label: 'Master volume', min: 0, max: 1.5, step: 0.05 },
    { key: 'weaponVolume', label: 'Gunshots and stabs', min: 0, max: 1.5, step: 0.05 },
    { key: 'handlingVolume', label: 'Handling (clicks, racks, magazines)', min: 0, max: 1.5, step: 0.05 },
    { key: 'movementVolume', label: 'Movement (footsteps, slide, vault, climb)', min: 0, max: 1.5, step: 0.05 },
    { key: 'impactVolume', label: 'Impacts, hit ticks, casings', min: 0, max: 1.5, step: 0.05 },
    { key: 'pistolLoudness', label: 'Pistol loudness (share of rifle)', min: 0, max: 1, step: 0.05 },
    { key: 'rattleStartHeat', label: 'Hot-barrel rattle from heat', min: 0, max: 100, step: 1 },
    { key: 'earRingingVolume', label: 'Ringing ears volume (0 = none yet)', min: 0, max: 1.5, step: 0.05 },
    { key: 'earRingingDuckShare', label: 'Ringing ears lower other sounds by', min: 0, max: 1, step: 0.05 },
    { key: 'earRingingRadiusM', label: 'Blast rings the ears within (m)', min: 0, max: 20, step: 0.5 },
    { key: 'earRingingMaxSec', label: 'Ringing lasts at most (s)', min: 0.5, max: 10, step: 0.5 },
    { key: 'pitchVariation', label: 'Pitch variation (share)', min: 0, max: 0.2, step: 0.005 },
    { key: 'casingClinkMinGapSec', label: 'Casing clinks at most every (s)', min: 0, max: 0.5, step: 0.01 },
  ],
};

/** How the weapon feels (decisions 345 and 346); each folder counts only while its switch at the top of the panel says 'new'. */
export const weaponFeelFolders: Folder<keyof WeaponFeelConfig>[] = [{
  title: 'New firing feel',
  sliders: [
    { key: 'riflePushM', label: 'Rifle: pushed back (m)', min: 0, max: 0.1, step: 0.002 },
    { key: 'rifleRiseRad', label: 'Rifle: muzzle up, per shot (rad)', min: 0, max: 0.2, step: 0.002 },
    { key: 'rifleSideRad', label: 'Rifle: to a side, at most (rad)', min: 0, max: 0.1, step: 0.002 },
    { key: 'rifleRollRad', label: 'Rifle: rolls, at most (rad)', min: 0, max: 0.2, step: 0.005 },
    { key: 'rifleLeanShare', label: 'Rifle: favours the left (1 = always)', min: 0, max: 1, step: 0.05 },
    { key: 'rifleLiftM', label: 'Rifle: hands go up, per shot (m)', min: 0, max: 0.05, step: 0.001 },
    { key: 'rifleBuildUp', label: 'Rifle: a spray lifts it (shots)', min: 1, max: 5, step: 0.1 },
    { key: 'rifleIntoShoulderM', label: 'Rifle: into the shoulder, per shot (m)', min: 0, max: 0.03, step: 0.001 },
    { key: 'rifleSettleHz', label: 'Rifle: comes down (Hz, higher = faster)', min: 0.5, max: 8, step: 0.1 },
    { key: 'pistolPushM', label: 'Pistol: pushed back (m)', min: 0, max: 0.15, step: 0.002 },
    { key: 'pistolRiseRad', label: 'Pistol: muzzle up, per shot (rad)', min: 0, max: 0.6, step: 0.01 },
    { key: 'pistolSideRad', label: 'Pistol: to a side, at most (rad)', min: 0, max: 0.2, step: 0.005 },
    { key: 'pistolRollRad', label: 'Pistol: rolls, at most (rad)', min: 0, max: 0.4, step: 0.01 },
    { key: 'pistolLeanShare', label: 'Pistol: favours the left (1 = always)', min: 0, max: 1, step: 0.05 },
    { key: 'pistolLiftM', label: 'Pistol: hands go up, per shot (m)', min: 0, max: 0.05, step: 0.001 },
    { key: 'pistolBuildUp', label: 'Pistol: quick shots lift it (shots)', min: 1, max: 5, step: 0.1 },
    { key: 'pistolIntoShoulderM', label: 'Pistol: pushed in, per shot (m)', min: 0, max: 0.03, step: 0.001 },
    { key: 'pistolSettleHz', label: 'Pistol: comes down (Hz, higher = faster)', min: 0.5, max: 8, step: 0.1 },
    { key: 'aimedTurnShare', label: 'Aiming: turns this share of it', min: 0, max: 1, step: 0.05 },
    { key: 'strengthVariesShare', label: 'Shots differ by up to (share)', min: 0, max: 0.6, step: 0.02 },
    { key: 'pushFrequencyHz', label: 'Push: speed (Hz)', min: 2, max: 20, step: 0.5 },
    { key: 'pushDampingRatio', label: 'Push: damping (1 = no overshoot)', min: 0.2, max: 1.2, step: 0.05 },
    { key: 'riseFrequencyHz', label: 'Rise: speed (Hz)', min: 3, max: 25, step: 0.5 },
    { key: 'riseDampingRatio', label: 'Rise: damping (1 = no overshoot)', min: 0.2, max: 1.2, step: 0.05 },
    { key: 'settleDampingRatio', label: 'Coming down: damping (1 = no dip)', min: 0.3, max: 1.2, step: 0.05 },
    { key: 'flashRadiusM', label: 'Flash: size (m)', min: 0, max: 0.2, step: 0.005 },
    { key: 'flashAimedShare', label: 'Flash: size while aiming (share)', min: 0, max: 1, step: 0.05 },
    { key: 'flashSec', label: 'Flash: lasts (s)', min: 0.01, max: 0.08, step: 0.005 },
    { key: 'flashBrightness', label: 'Flash: brightness', min: 0, max: 8, step: 0.25 },
    { key: 'flashLightCandela', label: 'Flash: light on gun and hands', min: 0, max: 3, step: 0.05 },
    { key: 'flashLightSec', label: 'Flash: that light lasts (s)', min: 0.02, max: 0.3, step: 0.01 },
    { key: 'puffSizeM', label: 'Pistol puff: spreads to (m)', min: 0.005, max: 0.2, step: 0.001 },
    { key: 'puffSec', label: 'Pistol puff: lasts (s)', min: 0.1, max: 2, step: 0.05 },
    { key: 'puffOpacity', label: 'Pistol puff: opacity', min: 0, max: 1, step: 0.02 },
  ],
}, {
  title: 'New movement feel',
  sliders: [
    { key: 'weightFrequencyHz', label: 'Speed (Hz, lower = heavier)', min: 1, max: 8, step: 0.1 },
    { key: 'weightDampingRatio', label: 'Damping (1 = no overshoot)', min: 0.2, max: 1.2, step: 0.05 },
    { key: 'aimedWeightShare', label: 'Aiming: this share of it', min: 0, max: 1, step: 0.05 },
    { key: 'strafeTrailM', label: 'Strafe: stays behind (m)', min: 0, max: 0.06, step: 0.002 },
    { key: 'strafeYawRad', label: 'Strafe: muzzle stays behind (rad)', min: 0, max: 0.2, step: 0.005 },
    { key: 'strafeRollRad', label: 'Strafe: tips over (rad)', min: 0, max: 0.3, step: 0.01 },
    { key: 'forwardTrailM', label: 'Forward: comes nearer (m)', min: 0, max: 0.06, step: 0.002 },
    { key: 'landFullMps', label: 'Fall and landing: full at (m/s)', min: 2, max: 20, step: 0.5 },
    { key: 'fallLiftM', label: 'Fall: floats up (m)', min: 0, max: 0.1, step: 0.005 },
    { key: 'fallPitchRad', label: 'Fall: muzzle up (rad)', min: 0, max: 0.3, step: 0.01 },
    { key: 'landDipM', label: 'Landing: dips (m)', min: 0, max: 0.15, step: 0.005 },
    { key: 'landPitchRad', label: 'Landing: muzzle down (rad)', min: 0, max: 0.4, step: 0.01 },
    { key: 'slideXM', label: 'Slide: right (m)', min: -0.15, max: 0.15, step: 0.005 },
    { key: 'slideYM', label: 'Slide: up (m)', min: -0.15, max: 0.15, step: 0.002 },
    { key: 'slideZM', label: 'Slide: toward you (m)', min: -0.1, max: 0.15, step: 0.005 },
    { key: 'slidePitchRad', label: 'Slide: muzzle up (rad)', min: -0.5, max: 0.5, step: 0.01 },
    { key: 'slideYawRad', label: 'Slide: muzzle left (rad)', min: -0.5, max: 0.5, step: 0.01 },
    { key: 'slideRollRad', label: 'Slide: tips left (rad)', min: -1, max: 1, step: 0.02 },
    { key: 'leanSideM', label: 'Lean: goes along (m)', min: 0, max: 0.06, step: 0.002 },
    { key: 'leanRollRad', label: 'Lean: tips over (rad)', min: 0, max: 0.4, step: 0.01 },
  ],
}];

export const casingFolder: Folder<CasingKey> = {
  title: 'Casings',
  sliders: [
    { key: 'ejectSpeedMps', label: 'Eject speed, sideways (m/s)', min: 0, max: 8, step: 0.1 },
    { key: 'ejectUpMps', label: 'Eject speed, up (m/s)', min: 0, max: 8, step: 0.1 },
    { key: 'ejectSpreadMps', label: 'Random extra speed (m/s)', min: 0, max: 3, step: 0.1 },
    { key: 'gravityMps2', label: 'Gravity (m/s²)', min: 1, max: 30, step: 0.5 },
    { key: 'restitution', label: 'Bounce (share of speed kept)', min: 0, max: 0.9, step: 0.05 },
    { key: 'friction', label: 'Sideways speed lost in a bounce', min: 0, max: 1, step: 0.05 },
    { key: 'restSpeedMps', label: 'Comes to rest below (m/s)', min: 0.1, max: 3, step: 0.1 },
    { key: 'lifetimeSec', label: 'Lasts (s)', min: 1, max: 20, step: 0.5 },
  ],
};

export const knifeFolder: Folder<KnifeKey> = {
  title: 'Knife',
  sliders: [
    { key: 'reachM', label: 'Reach (m)', min: 0.5, max: 3, step: 0.05 },
    { key: 'swingCooldownSec', label: 'Time between swings (s)', min: 0.1, max: 2, step: 0.05 },
    { key: 'hitAfterSec', label: 'Blade lands after the click (s)', min: 0, max: 0.45, step: 0.01 },
    { key: 'drawTimeSec', label: 'Draw time (s)', min: 0.05, max: 2, step: 0.05 },
    { key: 'hideTimeSec', label: 'Time to put it away (s)', min: 0, max: 2, step: 0.05 },
    { key: 'frontDamagePerHit', label: 'Damage from the front', min: 1, max: 200, step: 1 },
  ],
};

export const dummyFolder: Folder<DummyKey> = {
  title: 'Target dummies',
  sliders: [
    { key: 'healthPoints', label: 'Health (from next stand-up)', min: 1, max: 500, step: 1 },
    { key: 'fallTimeSec', label: 'Fall time (s)', min: 0.05, max: 2, step: 0.05 },
    { key: 'respawnDelaySec', label: 'Time down before standing (s)', min: 0.5, max: 20, step: 0.5 },
  ],
};

export const standInFolder: Folder<StandInKey> = {
  title: 'Stand-in enemy',
  sliders: [
    { key: 'turnSpeedDegPerSec', label: 'Turn speed (deg/s)', min: 30, max: 1080, step: 10 },
    { key: 'cornerSpeedShareRightAngle', label: 'Moving: speed share through a right-angle corner', min: 0.05, max: 1, step: 0.05 },
    { key: 'lookaheadMinM', label: 'Moving: steers at least this far ahead (m)', min: 0.1, max: 3, step: 0.05 },
    { key: 'lookaheadSec', label: 'Moving: steers this far ahead in time (s)', min: 0, max: 1, step: 0.05 },
    { key: 'creepSpeedMps', label: 'Moving: creeps into its spot at least (m/s)', min: 0.05, max: 2, step: 0.05 },
    { key: 'turnAccelMps2', label: 'Moving: turns this hard on the move (m/s^2 sideways)', min: 1, max: 60, step: 1 },
    { key: 'friendLineMarginM', label: 'Squadmate in the line of fire within (m beyond its body)', min: 0, max: 1, step: 0.05 },
    { key: 'friendBlockedMoveSec', label: 'Squadmate in the line this long: moves on (s)', min: 0.2, max: 10, step: 0.1 },
    { key: 'topUpBelowShare', label: 'Tops up its magazine below this share', min: 0, max: 1, step: 0.05 },
    { key: 'topUpCalmSec', label: '...after no sight or sound of you for (s)', min: 0, max: 30, step: 0.5 },
    { key: 'stopRangeM', label: 'Stops to fire within (m)', min: 1, max: 30, step: 0.5 },
    { key: 'closestM', label: 'Never closer than (m)', min: 0.5, max: 5, step: 0.1 },
    { key: 'repathIntervalSec', label: 'Plans a fresh route every (s)', min: 0.1, max: 3, step: 0.1 },
    { key: 'walkStuckSec', label: 'Gives up a walk with no progress after (s)', min: 0.2, max: 10, step: 0.1 },
    { key: 'coverCheckIntervalSec', label: 'Checks its cover every (s)', min: 0.1, max: 3, step: 0.1 },
    { key: 'coverArriveM', label: 'At its cover within (m)', min: 0.05, max: 1, step: 0.05 },
    { key: 'standGroundM', label: 'Stands and fights within (m)', min: 0, max: 30, step: 0.5 },
    { key: 'fightSec', label: 'Fights up close for (s)', min: 0, max: 10, step: 0.1 },
    { key: 'retreatSpeedShare', label: 'Backing off: speed (share of walk)', min: 0.1, max: 1, step: 0.05 },
    { key: 'retreatHitChanceShare', label: 'Backing off: hit chance (share)', min: 0, max: 1, step: 0.05 },
    { key: 'flinchWindowSec', label: 'Flinch: damage counts within (s)', min: 0.05, max: 3, step: 0.05 },
    { key: 'flinchSec', label: 'Flinch: lasts (s)', min: 0, max: 3, step: 0.05 },
    { key: 'flinchSpeedShare', label: 'Flinch: moves at (share of speed)', min: 0, max: 1, step: 0.05 },
    { key: 'flinchTiltDeg', label: 'Flinch: tips back (deg)', min: 0, max: 45, step: 1 },
    { key: 'flinchImmuneSec', label: 'Flinch: none again for (s)', min: 0, max: 10, step: 0.1 },
    { key: 'panicHitChanceShare', label: 'Panic fire after a flinch: hit chance (share)', min: 0, max: 1, step: 0.05 },
    { key: 'peekHoldMinSec', label: 'Peek: holds at least (s)', min: 0.2, max: 15, step: 0.1 },
    { key: 'peekHoldMaxSec', label: 'Peek: holds at most (s)', min: 0.2, max: 20, step: 0.1 },
    { key: 'tellSec', label: 'Peek: tell lasts (s)', min: 0, max: 2, step: 0.05 },
    { key: 'tellShare', label: 'Peek: tell moves out (share)', min: 0, max: 0.8, step: 0.05 },
    { key: 'peekOutSec', label: 'Peek: comes out in (s)', min: 0.05, max: 1.5, step: 0.05 },
    { key: 'peekBackSec', label: 'Peek: goes back in (s)', min: 0.05, max: 1.5, step: 0.05 },
    { key: 'peekStepM', label: 'Peek: steps out from high cover (m)', min: 0.2, max: 1.5, step: 0.05 },
    { key: 'crouchPeekStepM', label: 'Peek: steps out crouched from low cover (m)', min: 0.2, max: 1.5, step: 0.05 },
    { key: 'memoryFreshSec', label: 'Fires at your cover only if it knew within (s)', min: 0, max: 30, step: 0.5 },
    { key: 'hiddenFireChance', label: 'Peek: fires at your cover when hidden (0 to 1)', min: 0, max: 1, step: 0.05 },
    { key: 'woundedHealthShare', label: 'Wounded below (share of health)', min: 0, max: 1, step: 0.05 },
    { key: 'woundedHoldScale', label: 'Wounded: holds longer between peeks (x)', min: 1, max: 5, step: 0.1 },
    { key: 'grenadeMarginM', label: 'Grenade: runs within blast radius plus (m)', min: 0, max: 5, step: 0.25 },
    { key: 'grenadeReactionSec', label: 'Grenade: reacts after (s)', min: 0, max: 2, step: 0.05 },
    { key: 'grenadeRunSpeedMps', label: 'Grenade: runs at (m/s)', min: 1, max: 10, step: 0.1 },
    { key: 'grenadeRunMaxM', label: 'Grenade: runs to cover at most (m of walking)', min: 1, max: 30, step: 0.5 },
    { key: 'sightChecksPerSec', label: 'Sight checks per s', min: 1, max: 30, step: 1 },
    { key: 'reactionSec', label: 'Reaction before firing (s)', min: 0, max: 3, step: 0.05 },
    { key: 'aimToleranceDeg', label: 'Fires when facing within (deg)', min: 1, max: 90, step: 1 },
    { key: 'ownCoverM', label: 'Never fires into cover within (m past its muzzle)', min: 0, max: 3, step: 0.1 },
    { key: 'roundIntervalSec', label: 'Time between rounds (s)', min: 0.03, max: 1, step: 0.01 },
    { key: 'burstPauseSec', label: 'Pause between bursts (s)', min: 0.1, max: 5, step: 0.1 },
    { key: 'fallTimeSec', label: 'Fall time (s)', min: 0.05, max: 2, step: 0.05 },
    { key: 'respawnDelaySec', label: 'Time down before getting up (s)', min: 0.5, max: 30, step: 0.5 },
  ],
};

export const coverFolder: Folder<CoverKey> = {
  title: 'Choosing cover',
  sliders: [
    { key: 'rangePenaltyPerM', label: 'Penalty per m outside that', min: 0, max: 5, step: 0.1 },
    { key: 'walkPenaltyPerM', label: 'Penalty per m of walking', min: 0, max: 5, step: 0.05 },
    { key: 'chestShareOfHeight', label: 'Hidden check: chest at (share of height)', min: 0.2, max: 0.9, step: 0.05 },
    { key: 'ownCoverReachM', label: 'Hidden check: own cover within (m of the body)', min: 0.5, max: 3, step: 0.05 },
    { key: 'blindSpotPenalty', label: 'Penalty for a spot whose peek cannot see you', min: 0, max: 50, step: 0.5 },
  ],
};

export const exposureFolder: Folder<ExposureKey> = {
  title: 'Exposure and misses',
  sliders: [
    { key: 'fillPerSec', label: 'Meter fills per s (fully seen, close)', min: 0.05, max: 3, step: 0.05 },
    { key: 'drainPerSec', label: 'Meter drains per s (in cover)', min: 0.05, max: 5, step: 0.05 },
    { key: 'holdMaxSec', label: 'Holds unseen at most (s)', min: 0, max: 30, step: 0.5 },
    { key: 'fullFillRangeM', label: 'Full fill up to (m)', min: 1, max: 50, step: 1 },
    { key: 'farRangeM', label: 'Slowest fill from (m)', min: 2, max: 100, step: 1 },
    { key: 'farFillShare', label: 'Fill when far (share)', min: 0, max: 1, step: 0.05 },
    { key: 'crouchFillShare', label: 'Fill when crouched (share)', min: 0, max: 1, step: 0.05 },
    { key: 'sideFillScale', label: 'Fill when seen from side or behind (x)', min: 1, max: 4, step: 0.1 },
    { key: 'hitStartExposure', label: 'Hits start above exposure', min: 0, max: 0.95, step: 0.05 },
    { key: 'maxHitChance', label: 'Hit chance at full exposure (0 to 1)', min: 0, max: 1, step: 0.05 },
    { key: 'movingHitShare', label: 'Hit chance sprinting or sliding (share)', min: 0, max: 1, step: 0.05 },
    { key: 'missFarOffsetM', label: 'Miss passes at exposure 0 (m)', min: 0.1, max: 5, step: 0.05 },
    { key: 'missNearOffsetM', label: 'Miss passes at full exposure (m)', min: 0.05, max: 3, step: 0.05 },
    { key: 'missNearSurfaceM', label: 'Misses prefer a surface within (m of you)', min: 0, max: 6, step: 0.25 },
    { key: 'crackRadiusM', label: 'Bullet crack within (m of your head)', min: 0, max: 6, step: 0.25 },
    { key: 'crackQuietVolume', label: 'Bullet crack volume at exposure 0', min: 0, max: 1, step: 0.05 },
    { key: 'checksPerSec', label: 'Exposure checks per s', min: 1, max: 60, step: 1 },
    { key: 'pinnedExtraSec', label: 'Pinned side lasts after the fire (s)', min: 0, max: 5, step: 0.1 },
    { key: 'pinnedStartExposure', label: 'Out on a pinned side: meter starts at', min: 0, max: 1, step: 0.05 },
    { key: 'pinnedSideM', label: 'Out on the pinned side from (m)', min: 0, max: 1, step: 0.05 },
  ],
};

/** The sliders for one role's values (4.8); the dev panel shows one folder of these per role. */
export const roleSliders: Slider<RoleKey>[] = [
  { key: 'healthPoints', label: 'Health (from next spawn)', min: 1, max: 500, step: 1 },
  { key: 'walkSpeedMps', label: 'Walk speed (m/s, backing off and the 4.1 walk)', min: 0.2, max: 8, step: 0.1 },
  { key: 'runSpeedMps', label: 'Run speed between cover (m/s)', min: 0.2, max: 8, step: 0.1 },
  { key: 'flankSpeedMps', label: 'Flank speed (m/s, 0: never flanks)', min: 0, max: 8, step: 0.1 },
  { key: 'burstRounds', label: 'Rounds per burst', min: 1, max: 12, step: 1 },
  { key: 'preferMinM', label: 'Likes cover at least (m from you)', min: 0, max: 30, step: 0.5 },
  { key: 'preferMaxM', label: 'Likes cover at most (m from you)', min: 1, max: 40, step: 0.5 },
  { key: 'firesOnTheMove', label: 'Fires while it moves (0 or 1)', min: 0, max: 1, step: 1 },
  { key: 'flinchDamage', label: 'Flinches at this damage within the window', min: 1, max: 300, step: 1 },
  { key: 'grenades', label: 'Grenades carried (from next spawn)', min: 0, max: 3, step: 1 },
  { key: 'accelMps2', label: 'Speeds up by (m/s each second)', min: 0.5, max: 30, step: 0.5 },
  { key: 'brakeMps2', label: 'Slows down by (m/s each second)', min: 0.5, max: 30, step: 0.5 },
];

/** The sliders for one enemy gun's values (4.12); the dev panel shows one folder of these per gun. */
export const enemyGunSliders: Slider<EnemyGunKey>[] = [
  { key: 'damagePerHit', label: 'Damage per hit', min: 0, max: 100, step: 1 },
  { key: 'magazineRounds', label: 'Magazine (rounds)', min: 1, max: 200, step: 1 },
  { key: 'reloadSec', label: 'Reload takes (s)', min: 0, max: 10, step: 0.1 },
];

export const enemyGrenadeFolder: Folder<EnemyGrenadeKey> = {
  title: 'Enemy grenades (4.12)',
  sliders: [
    { key: 'grenadeHoldRadiusM', label: 'You hold a spot within (m), for grenades', min: 0.5, max: 15, step: 0.25 },
    { key: 'throwMinM', label: 'Throws from at least (m from you)', min: 0, max: 20, step: 0.5 },
    { key: 'throwMaxM', label: 'Throws from at most (m from you)', min: 2, max: 40, step: 0.5 },
    { key: 'throwScatterM', label: 'Lands up to (m from your feet)', min: 0, max: 5, step: 0.1 },
    { key: 'throwHandAboveEyesM', label: 'Leaves the hand above its eyes (m)', min: 0, max: 0.6, step: 0.05 },
    { key: 'throwAngleMaxDeg', label: 'Throw angle, highest tried (deg)', min: 10, max: 80, step: 1 },
    { key: 'throwAngleMinDeg', label: 'Throw angle, lowest tried (deg)', min: 5, max: 75, step: 1 },
    { key: 'throwSpeedMaxMps', label: 'Throw speed at most (m/s)', min: 3, max: 40, step: 0.5 },
    { key: 'throwLandToleranceM', label: 'Flight clear if it first strikes within (m of the aim)', min: 0.1, max: 3, step: 0.05 },
    { key: 'throwWindupSec', label: 'Wind-up before letting go (s)', min: 0, max: 3, step: 0.05 },
    { key: 'throwCancelMovedM', label: 'No throw if you moved more than (m)', min: 0.25, max: 10, step: 0.25 },
    { key: 'throwRetrySec', label: 'Nobody can throw: try again after (s)', min: 0.2, max: 20, step: 0.1 },
    { key: 'fuseSec', label: 'Fuse from landing (s)', min: 0.5, max: 8, step: 0.1 },
    { key: 'beepSlowSec', label: 'Beeps every (s), at first', min: 0.05, max: 2, step: 0.05 },
    { key: 'beepFastSec', label: 'Beeps every (s), at the end', min: 0.03, max: 1, step: 0.01 },
    { key: 'trailSec', label: 'Trail lasts (s)', min: 0.05, max: 1, step: 0.05 },
    { key: 'warningExtraM', label: 'Marker shows within blast radius plus (m)', min: 0, max: 10, step: 0.5 },
  ],
};

export const enemySoundFolder: Folder<EnemySoundKey> = {
  title: 'Enemy sounds (4.14)',
  sliders: [
    { key: 'strideWalkM', label: 'A step every (m), walking', min: 0.3, max: 2, step: 0.05 },
    { key: 'strideRunM', label: 'A step every (m), running', min: 0.3, max: 3, step: 0.05 },
    { key: 'strideCrouchM', label: 'A step every (m), crouched', min: 0.2, max: 2, step: 0.05 },
    { key: 'runFromSpeedMps', label: 'Running from (m/s)', min: 1, max: 6, step: 0.1 },
    { key: 'stepVolumeWalk', label: 'Step volume, walking', min: 0, max: 2, step: 0.05 },
    { key: 'stepVolumeRun', label: 'Step volume, running', min: 0, max: 2, step: 0.05 },
    { key: 'stepVolumeCrouch', label: 'Step volume, crouched', min: 0, max: 2, step: 0.05 },
    { key: 'heavyStepLoudness', label: 'Heavy: steps louder (x)', min: 0.5, max: 3, step: 0.05 },
    { key: 'heavyStepPitch', label: 'Heavy: step pitch (below 1 deeper)', min: 0.5, max: 1.5, step: 0.01 },
    { key: 'footPitchShare', label: 'Left and right foot pitched apart', min: 0, max: 0.2, step: 0.005 },
    { key: 'pistolVolume', label: 'Pistol shot volume (flankers)', min: 0, max: 2, step: 0.05 },
    { key: 'rifleVolume', label: 'Rifle shot volume (troopers, leader)', min: 0, max: 2, step: 0.05 },
    { key: 'lmgVolume', label: 'Machine gun shot volume (heavy)', min: 0, max: 2, step: 0.05 },
    { key: 'reloadVolume', label: 'Reload volume', min: 0, max: 2, step: 0.05 },
  ],
};

export const pickupFolder: Folder<PickupKey> = {
  title: 'Drops and pick-ups (4.12)',
  sliders: [
    { key: 'pickupRadiusM', label: 'Picked up within (m of your feet)', min: 0.2, max: 4, step: 0.1 },
    { key: 'pickupReachUpM', label: 'Picked up within (m up or down)', min: 0.5, max: 5, step: 0.1 },
    { key: 'dropSpreadM', label: 'Drops lie apart (m)', min: 0, max: 1.5, step: 0.05 },
    { key: 'glowPulseSec', label: 'Glow pulses every (s)', min: 0.2, max: 5, step: 0.1 },
  ],
};

/** The sliders for one aggression tier's values (4.11); the dev panel shows one folder of these per tier. */
export const tierSliders: Slider<TierKey>[] = [
  { key: 'suppression', label: 'Suppressing fire at all (0 or 1)', min: 0, max: 1, step: 1 },
  { key: 'playEverySec', label: 'Suppress and advance: at most every (s)', min: 1, max: 60, step: 0.5 },
  { key: 'playMovers', label: 'Suppress and advance: how many move up (8: everyone)', min: 1, max: 8, step: 1 },
  { key: 'holdBeforeFlankSec', label: 'Flank: after you hold a spot for (s)', min: 1, max: 60, step: 0.5 },
  { key: 'flankWaitSec', label: 'Flank: wait before the next (s)', min: 0, max: 60, step: 0.5 },
  { key: 'pincer', label: 'Pincer: two flank at once (0 or 1)', min: 0, max: 1, step: 1 },
  { key: 'hearChance', label: 'Hearing: chance it reacts to your gun', min: 0, max: 1, step: 0.05 },
  { key: 'pushMoversDry', label: 'Hearing: move up on a dry gun (8: everyone)', min: 0, max: 8, step: 1 },
  { key: 'pushMoversReload', label: 'Hearing: move up on a reload', min: 0, max: 8, step: 1 },
  { key: 'pushMoversJam', label: 'Hearing: move up on a jam (plus a flank)', min: 0, max: 8, step: 1 },
  { key: 'hunt', label: 'Hunt: comes looking at all (0 or 1)', min: 0, max: 1, step: 1 },
  { key: 'huntAfterSec', label: 'Hunt: after its knowledge is old for (s)', min: 0, max: 60, step: 0.5 },
  { key: 'huntFollowers', label: 'Hunt: followers per step (8: everyone)', min: 0, max: 8, step: 1 },
  { key: 'huntStepEverySec', label: 'Hunt: a follow step every (s)', min: 0.5, max: 30, step: 0.5 },
  { key: 'throwsGrenades', label: 'Grenades: throws at all (0 or 1)', min: 0, max: 1, step: 1 },
  { key: 'holdBeforeGrenadeSec', label: 'Grenades: after you hold a spot for (s)', min: 1, max: 60, step: 0.5 },
  { key: 'grenadeCooldownSec', label: 'Grenades: wait before the next (s)', min: 0, max: 120, step: 1 },
  { key: 'storeyPush', label: 'Storeys: climbs to you at all (0 or 1)', min: 0, max: 1, step: 1 },
  { key: 'storeyPushAfterSec', label: 'Storeys: after you fight from another floor for (s)', min: 1, max: 60, step: 0.5 },
  { key: 'storeyPushMax', label: 'Storeys: climbing at once (at most)', min: 1, max: 8, step: 1 },
];

export const squadFolder: Folder<SquadKey> = {
  title: 'Squad',
  sliders: [
    { key: 'standInCount', label: 'Stand-ins in the room (from next Respawn)', min: 1, max: 8, step: 1 },
    { key: 'respawnTogether', label: 'Respawn the squad together, after the last is down (1) or each alone (0)', min: 0, max: 1, step: 1 },
    { key: 'firingSlots', label: 'Firing slots (fire at once)', min: 1, max: 4, step: 1 },
    { key: 'hitGapSec', label: 'Hit budget: no other enemy hits within (s); 0 off', min: 0, max: 3, step: 0.05 },
    { key: 'slotRetrySec', label: 'Refused peek asks again after (s)', min: 0.05, max: 3, step: 0.05 },
    { key: 'holdRadiusM', label: 'Flank: you hold a spot within (m)', min: 0.5, max: 8, step: 0.25 },
    { key: 'flankRetrySec', label: 'Flank: none possible, try again after (s)', min: 0.2, max: 10, step: 0.1 },
    { key: 'flankMinAngleDeg', label: 'Flank: spot at least (deg round from your view)', min: 0, max: 180, step: 5 },
    { key: 'flankMaxExposedM', label: 'Flank: route in your view at most (m)', min: 0, max: 30, step: 0.5 },
    { key: 'disorderSec', label: 'Leader down: squad disorganised for (s)', min: 0, max: 30, step: 0.5 },
    { key: 'disorderSlots', label: 'Leader down: firing slots', min: 1, max: 4, step: 1 },
    { key: 'disorderHoldScale', label: 'Leader down: holds longer (x)', min: 1, max: 5, step: 0.1 },
    { key: 'spottedSec', label: 'Flank: called off when seen for (s)', min: 0, max: 3, step: 0.05 },
    { key: 'playRetrySec', label: 'Suppress and advance: none possible, try again after (s)', min: 0.2, max: 10, step: 0.1 },
    { key: 'advanceMinGainM', label: 'Advance: at least this much closer (m)', min: 0.5, max: 10, step: 0.25 },
    { key: 'advanceClosestM', label: 'Advance and reposition: never closer to you than (m)', min: 1, max: 10, step: 0.25 },
    { key: 'moveMaxExposedM', label: 'Advance and reposition: route in your view at most (m)', min: 0, max: 20, step: 0.5 },
    { key: 'suppressBurstRounds', label: 'Suppress: rounds per burst', min: 1, max: 20, step: 1 },
    { key: 'suppressBurstPauseSec', label: 'Suppress: pause between bursts (s)', min: 0.1, max: 3, step: 0.05 },
    { key: 'suppressEdgeOffsetM', label: 'Suppress: aims beside your cover (m)', min: 0, max: 2, step: 0.05 },
    { key: 'suppressMaxSec', label: 'Suppress: stays out at most (s)', min: 1, max: 30, step: 0.5 },
    { key: 'suppressAfterMoveSec', label: 'Suppress: stops after the move by (s)', min: 0, max: 5, step: 0.1 },
    { key: 'pinnedByFireM', label: 'Your near miss pins an enemy within (m)', min: 0, max: 3, step: 0.1 },
    { key: 'pinnedHoldScale', label: 'Pinned enemy holds longer (x)', min: 1, max: 5, step: 0.1 },
    { key: 'coverLostSec', label: 'Held push: covering fire lost after (s)', min: 0, max: 3, step: 0.1 },
    { key: 'holdSpotMaxM', label: 'Held push: holds at cover within (m)', min: 0, max: 10, step: 0.5 },
    { key: 'askCoverEverySec', label: 'Held push: asks for cover every (s)', min: 0.2, max: 5, step: 0.1 },
    { key: 'pushGiveUpSec', label: 'Held push: gives up after (s)', min: 0, max: 30, step: 0.5 },
    { key: 'pushReactionSec', label: 'Hearing: push after (s)', min: 0, max: 5, step: 0.1 },
    { key: 'pushMaxWindowSec', label: 'Hearing: dry or jam window at most (s)', min: 0.5, max: 30, step: 0.5 },
    { key: 'repositionPeeksMin', label: 'Reposition: after at least (peeks)', min: 1, max: 10, step: 1 },
    { key: 'repositionPeeksMax', label: 'Reposition: after at most (peeks)', min: 1, max: 10, step: 1 },
    { key: 'repositionBlindPeeks', label: 'Reposition: after blind peeks in a row', min: 1, max: 10, step: 1 },
    { key: 'repositionMinM', label: 'Reposition: new spot at least (m away)', min: 0.5, max: 15, step: 0.5 },
    { key: 'repositionMaxExposedM', label: 'Reposition: uncovered, route in your view at most (m)', min: 0, max: 20, step: 0.5 },
    { key: 'flankPressMaxSec', label: 'Flank attack: stays out at most (s)', min: 0, max: 20, step: 0.5 },
    { key: 'flankPressLostSightSec', label: 'Flank attack: back in when unseen for (s)', min: 0.1, max: 5, step: 0.1 },
    { key: 'storeyPushGapSec', label: 'Storeys: wait between climbers (s)', min: 0, max: 30, step: 0.5 },
    { key: 'climbGiveUpSec', label: 'Storeys: a climb is given up after (s)', min: 5, max: 90, step: 1 },
    { key: 'sameFloorM', label: 'Flank, advance, hunt: cover within (m up or down) of his floor', min: 0.5, max: 6, step: 0.5 },
    { key: 'huntNearM', label: 'Hunt: leader goes to cover within (m) of your last spot', min: 1, max: 20, step: 0.5 },
    { key: 'huntLookSec', label: 'Hunt: leader looks from there for (s)', min: 0, max: 30, step: 0.5 },
    { key: 'huntRetrySec', label: 'Hunt: nobody can lead, try again after (s)', min: 0.2, max: 10, step: 0.1 },
    { key: 'huntWatchHoldScale', label: 'Hunt: watcher holds (times as long)', min: 0.1, max: 2, step: 0.05 },
    { key: 'huntCarefulHoldScale', label: 'Hunt found nothing: holds (times as long)', min: 1, max: 4, step: 0.1 },
  ],
};

/** Exposure values that are not on the panel: where on Rook's body the third sight point is. */
export const exposureKeysNotOnPanel: readonly ExposureKey[] = ['hipHeightShareOfEyes'];

export const healthFolder: Folder<HealthKey> = {
  title: 'Health and falls',
  sliders: [
    { key: 'maxHealth', label: 'Max health (from next restart)', min: 10, max: 500, step: 5 },
    { key: 'regenDelaySec', label: 'Regeneration starts after (s)', min: 0.5, max: 15, step: 0.5 },
    { key: 'regenCeiling', label: 'Regeneration stops at', min: 10, max: 100, step: 5 },
    { key: 'regenPerSecEasy', label: 'Regeneration per s: Easy', min: 1, max: 50, step: 1 },
    { key: 'regenPerSecNormal', label: 'Regeneration per s: Normal', min: 1, max: 50, step: 1 },
    { key: 'regenPerSecHard', label: 'Regeneration per s: Hard', min: 1, max: 50, step: 1 },
    { key: 'healAmount', label: 'A heal restores', min: 5, max: 100, step: 5 },
    { key: 'healUseSec', label: 'A heal takes (s)', min: 0.1, max: 5, step: 0.1 },
    { key: 'hazardDamagePerSec', label: 'Hazard pad damage (per s)', min: 1, max: 200, step: 1 },
    { key: 'fallSafeSpeedMps', label: 'Safe landing speed (m/s)', min: 3, max: 30, step: 0.5 },
    { key: 'fallDamagePerMps', label: 'Fall damage per m/s over safe', min: 0, max: 100, step: 1 },
    { key: 'fallSlowBaseSec', label: 'Slow after a hard landing (s)', min: 0, max: 5, step: 0.1 },
    { key: 'fallSlowPerMpsSec', label: 'Extra slow per m/s over safe (s)', min: 0, max: 2, step: 0.05 },
    { key: 'fallSlowMaxSec', label: 'Slow lasts at most (s)', min: 0.5, max: 10, step: 0.5 },
    { key: 'fallSlowSpeedShare', label: 'Walking speed while slowed (share)', min: 0.1, max: 1, step: 0.05 },
  ],
};

export const dialogueFolder: Folder<keyof DialogueConfig> = {
  title: 'Dialogue (phase 6)',
  sliders: [
    { key: 'waitSec', label: 'A line waits at most (s)', min: 0.5, max: 10, step: 0.5 },
    { key: 'shoutWaitSec', label: 'An enemy\'s line waits at most (s)', min: 0.5, max: 10, step: 0.5 },
    { key: 'shoutRangeM', label: 'An enemy\'s shout carries (m)', min: 0, max: 80, step: 1 },
    { key: 'answerSoonestSec', label: 'An answer comes at the soonest after (s)', min: 0, max: 2, step: 0.1 },
    { key: 'answerLatestSec', label: 'An answer comes at the latest after (s)', min: 0.5, max: 5, step: 0.1 },
    { key: 'answerGapSec', label: 'Pause between answers (s)', min: 0, max: 30, step: 0.5 },
    { key: 'firingWithinSec', label: 'Counts as firing after a shot for (s)', min: 0.2, max: 3, step: 0.1 },
    { key: 'pinnedWithinSec', label: 'Counts as pinned for (s)', min: 0.2, max: 5, step: 0.1 },
    { key: 'readBaseSec', label: 'Stays up: at first (s)', min: 0, max: 3, step: 0.1 },
    { key: 'readPerLetterSec', label: 'Stays up: per letter (s)', min: 0, max: 0.15, step: 0.005 },
    { key: 'readLeastSec', label: 'Stays up: at least (s)', min: 0.5, max: 5, step: 0.1 },
    { key: 'fadeSec', label: 'Fades out over (s)', min: 0, max: 1, step: 0.05 },
    { key: 'textSizePx', label: 'Text size (px)', min: 12, max: 40, step: 1 },
    { key: 'blipVolume', label: 'Radio blip volume', min: 0, max: 1.5, step: 0.05 },
    { key: 'voiceVolume', label: 'Recorded voice volume (PP, Rook)', min: 0, max: 2, step: 0.05 },
    { key: 'radioStrength', label: 'Radio sound of recordings (0 is off)', min: 0, max: 1, step: 0.05 },
    { key: 'radioLowCutHz', label: 'Radio: nothing below (Hz)', min: 100, max: 1000, step: 25 },
    { key: 'radioHighCutHz', label: 'Radio: nothing above (Hz)', min: 1500, max: 8000, step: 100 },
    { key: 'radioDrive', label: 'Radio: squeezed and rough', min: 0, max: 10, step: 0.5 },
    { key: 'shoutVolume', label: 'Enemy voice volume (0 is off)', min: 0, max: 1.5, step: 0.05 },
    { key: 'painVolume', label: 'Enemy pain volume (0 is off)', min: 0, max: 1.5, step: 0.05 },
    { key: 'painGapSec', label: 'Pause between an enemy\'s grunts (s)', min: 0, max: 3, step: 0.1 },
    { key: 'halfHealth', label: 'PP: "half" below (health)', min: 1, max: 100, step: 1 },
    { key: 'lowHealth', label: 'PP: "low" below (health)', min: 1, max: 100, step: 1 },
    { key: 'lowOverHealth', label: 'PP: "low" is over from (health)', min: 1, max: 100, step: 1 },
    { key: 'goodHealth', label: 'PP: "good" after a heal from (health)', min: 1, max: 100, step: 1 },
    { key: 'hitQuietSec', label: 'PP: "You\'re hit" after quiet for (s)', min: 0, max: 60, step: 1 },
    { key: 'flankWarnDelaySec', label: 'PP: warns of a flanker after (s)', min: 0, max: 5, step: 0.1 },
    { key: 'flankWarnLatestSec', label: 'PP: at the latest after (s)', min: 0.5, max: 10, step: 0.5 },
    { key: 'behindFromDeg', label: 'PP: "behind you" from (degrees)', min: 90, max: 180, step: 5 },
    { key: 'replyShare', label: 'Rook answers (share of lines)', min: 0, max: 1, step: 0.05 },
    { key: 'extraGapSec', label: 'PP: pause between extras (s)', min: 0, max: 120, step: 5 },
    { key: 'glassNearM', label: 'PP: glass breaks near within (m)', min: 0, max: 20, step: 0.5 },
    { key: 'idleSec', label: 'PP: too long in one spot after (s)', min: 5, max: 180, step: 5 },
    { key: 'idleRadiusM', label: 'PP: one spot is within (m)', min: 0.5, max: 10, step: 0.5 },
  ],
};

export const healthFxFolders: Folder<HealthFxKey>[] = [
  {
    title: 'Vignette and colour drain',
    sliders: [
      { key: 'vignetteStartHealth', label: 'Vignette starts at health', min: 10, max: 100, step: 5 },
      { key: 'vignetteFullHealth', label: 'Vignette strongest at health', min: 1, max: 50, step: 1 },
      { key: 'vignetteStartStrength', label: 'Vignette at its start (0 to 1)', min: 0, max: 1, step: 0.05 },
      { key: 'vignetteMaxStrength', label: 'Vignette strongest (0 to 1)', min: 0, max: 1, step: 0.05 },
      { key: 'drainStartHealth', label: 'Colour drain starts at health', min: 5, max: 100, step: 5 },
      { key: 'drainFullHealth', label: 'Colour drain strongest at health', min: 1, max: 50, step: 1 },
      { key: 'drainMax', label: 'Most colour drained (0 to 1)', min: 0, max: 1, step: 0.05 },
      { key: 'easeSec', label: 'Effects ease over (s)', min: 0.05, max: 3, step: 0.05 },
      { key: 'pulseDepth', label: 'Swell on each heartbeat', min: 0, max: 1, step: 0.05 },
      { key: 'pulseSec', label: 'Swell fades over (s)', min: 0.1, max: 1, step: 0.05 },
      { key: 'flashPerDamage', label: 'Hit flash per damage point', min: 0, max: 0.05, step: 0.001 },
      { key: 'flashMax', label: 'Hit flash at most', min: 0, max: 1, step: 0.05 },
      { key: 'flashSec', label: 'Hit flash fades over (s)', min: 0.05, max: 2, step: 0.05 },
    ],
  },
  {
    title: 'Heartbeat and breathing',
    sliders: [
      { key: 'heartbeatBelowHealth', label: 'Heartbeat below health', min: 5, max: 100, step: 5 },
      { key: 'heartbeatFastHealth', label: 'Heartbeat fastest at health', min: 1, max: 50, step: 1 },
      { key: 'heartbeatSlowPerMin', label: 'Slowest heartbeat (per min)', min: 30, max: 200, step: 5 },
      { key: 'heartbeatFastPerMin', label: 'Fastest heartbeat (per min)', min: 30, max: 240, step: 5 },
      { key: 'heartbeatVolume', label: 'Heartbeat volume', min: 0, max: 1.5, step: 0.05 },
      { key: 'breathBelowHealth', label: 'Breathing below health', min: 5, max: 100, step: 5 },
      { key: 'breathFastHealth', label: 'Breathing quickest at health', min: 1, max: 50, step: 1 },
      { key: 'breathSlowEverySec', label: 'Slowest breath (s apart)', min: 1, max: 10, step: 0.5 },
      { key: 'breathFastEverySec', label: 'Quickest breath (s apart)', min: 0.5, max: 5, step: 0.1 },
      { key: 'breathQuietVolume', label: 'Quietest breath volume', min: 0, max: 1.5, step: 0.05 },
      { key: 'breathLoudVolume', label: 'Loudest breath volume', min: 0, max: 1.5, step: 0.05 },
    ],
  },
  {
    title: 'HUD pop-ups',
    sliders: [
      { key: 'hudShowSec', label: 'A pop-up stays (s)', min: 0.5, max: 10, step: 0.5 },
      { key: 'hudFadeSec', label: 'Then fades over (s)', min: 0.1, max: 2, step: 0.1 },
      { key: 'magazinePictureShowSec', label: 'Magazine pictures stay (s)', min: 1, max: 10, step: 0.5 },
      { key: 'damageArcSec', label: 'Damage direction arc fades over (s)', min: 0.2, max: 5, step: 0.1 },
    ],
  },
];

/** Health values read when the game starts or restarts, so not on the panel. */
export const healthKeysNotOnPanel: readonly HealthKey[] = ['healCarryLimit', 'startingHeals'];

/** Dummy config values that are not on the panel: the shape is built once when the game starts. */
export const dummyKeysNotOnPanel: readonly DummyKey[] = ['heightM', 'bodyWidthM', 'bodyDepthM', 'headRadiusM'];

/** Stand-in values that are not on the panel: its shape, gun position and collision, built or read as they are. */
export const standInKeysNotOnPanel: readonly StandInKey[] = [
  'eyeHeightM',
  'muzzleHeightM',
  'muzzleForwardM',
  'capsuleRadiusM',
  'aimHeightShareOfEyes',
  'crouchHeightM',
  'crouchEyeHeightM',
  'crouchMuzzleHeightM',
];

/** Rifle config values that are deliberately not on the panel: they are read once when the game starts. */
export const rifleKeysNotOnPanel: readonly RifleKey[] = ['magazineRounds', 'startingMagazines', 'jamReachSec', 'jamPullSec', 'jamBackSec', 'jamHandStaysSec', 'reloadMissChance', 'reloadMissExtraSec']; // the animations' times; only the P9 can miss

/** Player config values that are deliberately not on the panel, and why. A test makes sure nothing else is missing. */
export const playerKeysNotOnPanel: readonly PlayerKey[] = [
  'capsuleRadiusM', // tied to collision and the camera clearances; change it in the file
  'collisionIterations', // a quality setting, not a feel setting
  'startXM', // spawn
  'startZM',
  'startYawRad',
];

/** The values in `current` that differ from `defaults`. */
export function changedValues(current: Record<string, number>, defaults: Record<string, number>): Record<string, number> {
  const changed: Record<string, number> = {};
  for (const key of Object.keys(defaults)) {
    if (current[key] !== defaults[key]) changed[key] = current[key];
  }
  return changed;
}

/** Puts every value in `current` back to its default. */
export function resetToDefaults(current: Record<string, number>, defaults: Record<string, number>): void {
  for (const key of Object.keys(defaults)) current[key] = defaults[key];
}

/** Text to paste into the config files: only the changed values, in the files' own format. */
export function toCodeSnippet(player: Record<string, number>, input: Record<string, number>, rifle: Record<string, number> = {},
  dummy: Record<string, number> = {},
  more: Record<string, Record<string, number>> = {},
): string {
  const lines: string[] = [];
  const add = (file: string, values: Record<string, number>): void => {
    const keys = Object.keys(values);
    if (keys.length === 0) return;
    lines.push(`// ${file}: change these in the defaults object`);
    for (const key of keys) lines.push(`${key}: ${Number(values[key].toPrecision(6))},`);
  };
  add('src/config/player.ts', player);
  add('src/config/input.ts', input);
  add('src/config/rifle.ts', rifle);
  add('src/config/dummy.ts', dummy);
  for (const [file, values] of Object.entries(more)) add(file, values);
  return lines.length > 0 ? lines.join('\n') : '// Nothing changed from the defaults.';
}
