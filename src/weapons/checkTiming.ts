import { checkClips, checkLengthsSec, knifeInspect, pistolCheckClip, pistolInspect, pistolInspectLengthSec, pistolSlidePull, reloadClips, rifleInspectClip, rifleInspectLengthSec, rifleInspectLetGoSec, rifleJamClip, rifleReloadClip } from '../config/hands';
import { ownPistolClips, pistolOwnCheck, pistolOwnInspect } from '../config/pistolClips';
import type { GunId, WeaponId } from './events';

/** When things happen in a magazine check, as shares of the check (0 to 1). */
export interface CheckMoments {
  /**
   * The magazine is lifted and faces the camera. The gun rules hold the check here while R stays down, the animation is
   * fully lifted here, and the sounds time the put-back from here.
   */
  held: number;
  /** It leaves the gun, and is pushed home. */
  out: number;
  in: number;
}

const momentsOf = (gun: GunId, outSec: number): CheckMoments => {
  const { heldAtSec, lowerSec, inFromSec } = checkClips[gun];
  const lengthSec = checkLengthsSec[gun];
  return { held: heldAtSec / lengthSec, out: outSec / lengthSec, in: (heldAtSec + lowerSec + reloadClips[gun].magazineInSec - inFromSec) / lengthSec };
};
export const checkMoments: Record<GunId, CheckMoments> = {
  rifle: momentsOf('rifle', rifleReloadClip.magazineOutSec),
  pistol: ownPistolClips
    ? { held: pistolOwnCheck.waitAtSec / pistolOwnCheck.readySec, out: pistolOwnCheck.outSec / pistolOwnCheck.readySec, in: pistolOwnCheck.inSec / pistolOwnCheck.readySec }
    : momentsOf('pistol', pistolCheckClip.reachSec + pistolCheckClip.takeOutSec / 2),
};

/** How long an inspect takes. */
export function inspectLengthSec(weapon: WeaponId): number {
  if (weapon === 'rifle') return rifleInspectLengthSec;
  return weapon === 'pistol' ? pistolInspectLengthSec : knifeInspect.lengthSec;
}

/** When the chamber is opened and let go in an inspect, as shares of it. */
export const inspectChamber: Record<GunId, { pull: number; release: number }> = {
  rifle: {
    pull: (rifleInspectClip.handFromSec + rifleJamClip.pullFromSec - rifleJamClip.reachFromSec) / rifleInspectLengthSec,
    release: (rifleInspectLetGoSec + rifleReloadClip.handleReleasedSec - rifleJamClip.letGoSec) / rifleInspectLengthSec,
  },
  pistol: ownPistolClips ? { pull: pistolOwnInspect.slidePulledSec / pistolInspectLengthSec, release: pistolOwnInspect.slideHomeSec / pistolInspectLengthSec } : {
    pull: (pistolInspect.handFromSec + pistolSlidePull.reachSec) / pistolInspectLengthSec,
    release: 1 - pistolSlidePull.leaveSec / pistolInspectLengthSec,
  },
};
