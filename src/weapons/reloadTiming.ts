import { reloadClips } from '../config/hands';
import { ownPistolClips, pistolReloads } from '../config/pistolClips';
import type { GunId } from './events';

// When each part of a reload is heard, in seconds from its start.

export interface ReloadMoments {
  /** The old magazine comes out, the new one clicks in. */
  magOutSec: number;
  magInSec: number;
  /** An empty gun only: the bolt is pulled back (null for the pistol: its slide is back already), and the bolt or slide let go. */
  rackPullSec: number | null;
  rackReleaseSec: number;
  /** The new magazine hits the side of the grip first, or null. */
  knockSec: number | null;
}

export function reloadMoments(gun: GunId, durationSec: number, rackShare: number, missed = false): ReloadMoments {
  if (gun === 'pistol' && ownPistolClips) {
    const { magazineOutSec, magazineInSec, slideHomeSec, knockSec, readySec } = pistolReloads[rackShare > 0 ? 'empty' : missed ? 'miss' : 'quick'];
    const scale = durationSec / readySec;
    return { magOutSec: magazineOutSec * scale, magInSec: magazineInSec * scale, rackPullSec: null, rackReleaseSec: (slideHomeSec ?? readySec) * scale, knockSec: knockSec === null ? null : knockSec * scale };
  }
  const clip = reloadClips[gun];
  // The clip plays at its own speed; `scale` is 1 unless the reload time was changed on the tuning panel.
  const scale = durationSec / (rackShare > 0 ? clip.emptyLengthSec : clip.lengthSec);
  return {
    magOutSec: clip.magazineOutSec * scale,
    magInSec: clip.magazineInSec * scale,
    rackPullSec: clip.handlePulledSec === null ? null : clip.handlePulledSec * scale,
    rackReleaseSec: clip.handleReleasedSec * scale,
    knockSec: null,
  };
}
