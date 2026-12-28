import type { Jolt } from '../weapons/viewmodel/turn';
import type { Transform } from '../weapons/viewmodel/timeline';
import type { GunId, ReloadKind } from '../weapons/events';
import { capFlickedSec, healJabSec, injectorDroppedSec, ledgeHand, pinPulledSec } from './leftHand';
import { ownPistolClips, pistolDraw, pistolJamSteps, pistolOwnCheck, pistolOwnInspect, pistolReloads } from './pistolClips';
import { checkClips, grenadeThrow, handlingClips, knifeClips, pistolCheckClip, pistolReloadClip, reloadClips, rifleReloadClip } from './hands';

// How the player's view moves with what the hands do (decision 324). The turns are written as large as a gun's own (rad); the view
// takes only a small share of them (`headFollowShare` and `headShakeShare` in viewmodel.ts), so 0.3 here is about half a degree.

export interface HeadCue {
  /** From this moment of the action on. */
  atSec: number;
  /** Where the head goes: null is back to straight ahead. Left out, it goes on as it was. */
  turn?: Readonly<Transform> | null;
  /** Something that is felt. */
  hit?: Jolt;
}

const look = (pitchRad: number, yawRad: number, rollRad: number): Transform => ({ x: 0, y: 0, z: 0, pitchRad, yawRad, rollRad });
const felt = (pitchRad: number, rollRad: number): Jolt => ({ backM: 0, pitchRad, rollRad });
const magazineOut = felt(-0.05, 0.05);
const magazineIn = felt(0.09, -0.05);

/** By the reload clip's clock. The hits of the rifle's charging handle are not here: they come with every pull of it (`gunJolts` in hands.ts). */
export const reloadCues: Record<GunId, readonly HeadCue[]> = {
  rifle: [
    { atSec: 0, turn: look(-0.12, 0.1, 0.25) },
    { atSec: rifleReloadClip.magazineOutSec, turn: look(-0.32, 0.22, 0.18), hit: magazineOut },
    { atSec: 1.3, turn: look(-0.12, 0.05, 0.22) },
    { atSec: rifleReloadClip.magazineInSec, hit: magazineIn },
    { atSec: rifleReloadClip.leaveSec, turn: null },
    { atSec: 2.12, turn: look(0.06, -0.22, -0.2) }, // only an empty reload gets here
    { atSec: 2.75, turn: null },
  ],
  pistol: [
    { atSec: 0, turn: look(0.12, 0.08, 0.28) },
    { atSec: pistolReloadClip.magazineOutSec, turn: look(-0.25, 0.18, 0.12), hit: magazineOut },
    { atSec: 0.9, turn: look(-0.05, 0.05, 0.2) },
    { atSec: pistolReloadClip.magazineInSec, turn: null, hit: magazineIn },
  ],
};
/** The slide the pistol's thumb lets go, in an empty reload. */
export const pistolSlideHomeSec = pistolReloadClip.handleReleasedSec;

const checkCuesOf = (gun: GunId, outSec: number): readonly HeadCue[] => {
  const { heldAtSec, lowerSec, inFromSec } = checkClips[gun];
  return [
    { atSec: 0, turn: look(-0.12, 0.08, 0.2) },
    { atSec: outSec, turn: look(-0.3, 0.3, 0.28), hit: magazineOut },
    { atSec: heldAtSec + 0.02, turn: look(-0.15, 0.06, 0.15) }, // the check waits before this while R is held
    { atSec: heldAtSec + lowerSec + reloadClips[gun].magazineInSec - inFromSec, turn: null, hit: magazineIn },
  ];
};
/** By the seconds of the check. */
export const checkCues: Record<GunId, readonly HeadCue[]> = {
  rifle: checkCuesOf('rifle', rifleReloadClip.magazineOutSec),
  pistol: ownPistolClips
    ? [
        { atSec: 0, turn: look(-0.12, 0.08, 0.2) },
        { atSec: pistolOwnCheck.outSec, turn: look(-0.15, 0.25, 0.2), hit: magazineOut },
        { atSec: pistolOwnCheck.waitAtSec + 0.02, turn: look(-0.15, 0.06, 0.15) },
        { atSec: pistolOwnCheck.inSec, turn: null, hit: magazineIn },
      ]
    : checkCuesOf('pistol', pistolCheckClip.reachSec + pistolCheckClip.takeOutSec / 2),
};

// The P9's own clips (decision 348), by their own clocks.
const slideBack = felt(0.05, 0.04);
const slideHome = felt(-0.07, -0.05);
const pistolReloadCuesOf = (kind: ReloadKind): readonly HeadCue[] => {
  const { magazineOutSec, knockSec, magazineInSec, slideHomeSec, readySec } = pistolReloads[kind];
  const cues: HeadCue[] = [
    { atSec: 0, turn: look(0.12, 0.08, 0.28) },
    { atSec: magazineOutSec, turn: look(-0.2, 0.16, 0.12), hit: magazineOut },
    { atSec: magazineInSec - 0.35, turn: look(-0.12, 0.1, 0.2) },
    { atSec: magazineInSec, turn: look(0.05, 0, 0.05), hit: magazineIn },
  ];
  if (knockSec !== null) cues.push({ atSec: knockSec, hit: felt(-0.04, 0.05) });
  if (slideHomeSec !== null) cues.push({ atSec: slideHomeSec, hit: slideHome });
  cues.push({ atSec: readySec - 0.3, turn: null });
  return cues.sort((a, b) => a.atSec - b.atSec);
};
export const pistolReloadCues: Record<ReloadKind, readonly HeadCue[]> = { quick: pistolReloadCuesOf('quick'), miss: pistolReloadCuesOf('miss'), empty: pistolReloadCuesOf('empty') };
export const pistolJamCues: readonly (readonly HeadCue[])[] = [
  [{ atSec: 0, turn: look(-0.12, 0.05, 0.2) }, { atSec: pistolJamSteps[0].doneSec, turn: null, hit: felt(0.03, 0.02) }],
  [{ atSec: 0, turn: look(-0.1, 0.08, 0.15) }, { atSec: pistolJamSteps[1].doneSec, turn: null, hit: magazineIn }],
  [{ atSec: 0, turn: look(-0.05, -0.12, -0.2) }, { atSec: 0.57, hit: slideBack }, { atSec: pistolJamSteps[2].doneSec, turn: null, hit: slideHome }],
];
export const pistolInspectCues: readonly HeadCue[] = [
  { atSec: 0, turn: look(0.12, 0.15, 0.3) },
  { atSec: 1.4, turn: look(0.05, -0.2, -0.3) },
  { atSec: 2.5, turn: look(-0.15, 0.1, 0.2) },
  { atSec: pistolOwnInspect.magazineOutSec, hit: felt(-0.03, 0.03) },
  { atSec: 3.9, turn: look(-0.2, 0.4, 0.25) },
  { atSec: 5.4, turn: look(-0.1, 0.12, 0.2) },
  { atSec: pistolOwnInspect.firstSlapSec, hit: magazineIn },
  { atSec: pistolOwnInspect.secondSlapSec, hit: magazineIn },
  { atSec: 7, turn: look(-0.12, -0.08, -0.2) },
  { atSec: pistolOwnInspect.slideHomeSec, turn: null, hit: slideHome },
];

/** While the rifle's jam is cleared. */
export const rifleJamCues: readonly HeadCue[] = [{ atSec: 0, turn: look(0.05, -0.2, -0.28) }];

const drawCuesOf = (lengthSec: number): readonly HeadCue[] => [
  { atSec: 0, turn: look(-0.25, -0.1, 0.25) },
  { atSec: lengthSec * 0.6, turn: null, hit: felt(0.06, -0.05) },
];
/** Taking a weapon out, by its clip's clock. */
const pistolDrawCues: readonly HeadCue[] = [
  { atSec: 0, turn: look(-0.25, -0.1, 0.25) },
  { atSec: pistolDraw.slideBackSec, turn: look(-0.05, -0.05, 0.1), hit: slideBack },
  { atSec: pistolDraw.slideHomeSec, turn: null, hit: slideHome },
];
export const drawCues = { rifle: drawCuesOf(handlingClips.rifle.drawLengthSec), pistol: ownPistolClips ? pistolDrawCues : drawCuesOf(handlingClips.pistol.drawLengthSec), knife: drawCuesOf(knifeClips.drawLengthSec) };
export const hideCues: readonly HeadCue[] = [{ atSec: 0, turn: look(-0.22, 0.1, -0.25) }];

/** The head winds up with the slash and goes with the cut: to the left, then back to the right. */
const slashCuesOf = (side: 1 | -1): readonly HeadCue[] => [
  { atSec: 0, turn: look(0.05, -0.4 * side, -0.3 * side) },
  { atSec: knifeClips.windUpSec, turn: look(-0.1, 0.6 * side, 0.45 * side) },
  { atSec: knifeClips.windUpSec + 0.2, turn: null },
];
export const slashCues = [slashCuesOf(1), slashCuesOf(-1)] as const;

/** By the seconds of the throw: down to the pin, back with the arm, and through with it. */
export const throwCues: readonly HeadCue[] = [
  { atSec: 0, turn: look(-0.2, 0.05, 0.12) },
  { atSec: pinPulledSec, turn: look(0.15, 0.3, 0.3), hit: felt(0.05, 0.09) },
  { atSec: grenadeThrow.windupSec + 0.001, turn: look(-0.35, -0.4, -0.4) }, // it waits before this while cooking
  { atSec: 0.62, turn: null },
];
/** And of a heal: down to the arm, and the jab. */
export const healCues: readonly HeadCue[] = [
  { atSec: 0, turn: look(-0.12, 0.1, 0.12) },
  { atSec: capFlickedSec, turn: look(-0.1, -0.1, -0.1), hit: felt(0.03, 0.03) },
  { atSec: healJabSec, turn: look(-0.3, -0.2, -0.22), hit: felt(-0.12, 0.08) },
  { atSec: injectorDroppedSec - 0.06, turn: null },
];

/** Over a ledge he leans to the hand on it; up a ledge he looks for it, then down as he pulls himself over. The slap of the hand is felt. */
export const ledgeCues: Record<'vault' | 'climb', readonly HeadCue[]> = {
  vault: [
    { atSec: 0, turn: look(-0.25, 0.1, 0.4) },
    { atSec: ledgeHand.reachSec, hit: felt(-0.1, 0.09) },
    { atSec: 0.24, turn: look(0.05, -0.05, -0.2) },
  ],
  climb: [
    { atSec: 0, turn: look(0.2, 0.1, 0.3) },
    { atSec: ledgeHand.reachSec, hit: felt(-0.12, 0.09) },
    { atSec: 0.25, turn: look(-0.4, -0.05, -0.3) },
  ],
};

/** Small hits: the gun coming to the eye or leaving it, and picking something up. */
export const aimFelt = felt(0.025, 0.03);
export const pickUpFelt = felt(-0.05, 0.04);
