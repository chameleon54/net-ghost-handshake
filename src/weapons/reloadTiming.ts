import { rifleReloadClip as clip } from '../config/hands';
import type { GunId } from './events';

// When each part of a reload is heard, in seconds from its start.

export interface ReloadMoments {
  /** The old magazine comes out, the new one clicks in. */
  magOutSec: number;
  magInSec: number;
  /** An empty gun only: the slide or bolt is pulled back, and let go. */
  rackPullSec: number;
  rackReleaseSec: number;
}

// The pistol's reload is still made in code: shares of its magazine swap, and of the rack after it.
const pistolMagOutAt = 0.2;
const pistolMagInAt = 0.82;
const pistolRackPullAt = 0.15;
const pistolRackReleaseAt = 0.5;

export function reloadMoments(gun: GunId, durationSec: number, rackShare: number): ReloadMoments {
  if (gun === 'rifle') {
    // The clip plays at its own speed; `scale` is 1 unless the reload time was changed on the tuning panel.
    const scale = durationSec / (rackShare > 0 ? clip.emptyLengthSec : clip.lengthSec);
    return {
      magOutSec: clip.magazineOutSec * scale,
      magInSec: clip.magazineInSec * scale,
      rackPullSec: clip.handlePulledSec * scale,
      rackReleaseSec: clip.handleReleasedSec * scale,
    };
  }
  const swapSec = durationSec * (1 - rackShare);
  const rackSec = durationSec * rackShare;
  return {
    magOutSec: swapSec * pistolMagOutAt,
    magInSec: swapSec * pistolMagInAt,
    rackPullSec: swapSec + rackSec * pistolRackPullAt,
    rackReleaseSec: swapSec + rackSec * pistolRackReleaseAt,
  };
}
