import { rifleCheckClip as clip, rifleCheckLengthSec, rifleInspectClip, rifleInspectLengthSec, rifleInspectLetGoSec, rifleJamClip, rifleReloadClip } from '../config/hands';
import { viewmodelConfig } from '../config/viewmodel';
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

export const checkMoments: Record<GunId, CheckMoments> = {
  rifle: {
    held: clip.heldAtSec / rifleCheckLengthSec,
    out: rifleReloadClip.magazineOutSec / rifleCheckLengthSec,
    in: (clip.heldAtSec + clip.lowerSec + rifleReloadClip.magazineInSec - clip.inFromSec) / rifleCheckLengthSec,
  },
  // Made in code (`checkPose` in viewmodel/timeline.ts): it slides out from 0.15 to 0.3 and back in from 0.7 to 0.95.
  pistol: { held: 0.6, out: 0.22, in: 0.9 },
};

/** How long an inspect takes: the rifle's is set by its clip. */
export function inspectLengthSec(weapon: WeaponId): number {
  if (weapon === 'rifle') return rifleInspectLengthSec;
  return weapon === 'pistol' ? viewmodelConfig.inspectGunSec : viewmodelConfig.inspectKnifeSec;
}

/** When the chamber is opened and let go in an inspect, as shares of it. */
export const inspectChamber: Record<GunId, { pull: number; release: number }> = {
  rifle: {
    pull: (rifleInspectClip.handFromSec + rifleJamClip.pullFromSec - rifleJamClip.reachFromSec) / rifleInspectLengthSec,
    release: (rifleInspectLetGoSec + rifleReloadClip.handleReleasedSec - rifleJamClip.letGoSec) / rifleInspectLengthSec,
  },
  pistol: { pull: 0.66, release: 0.8 },
};
