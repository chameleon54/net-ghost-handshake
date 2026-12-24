import { reloadClips } from '../config/hands';
import type { GunId } from './events';

// When each part of a reload is heard, in seconds from its start.

export interface ReloadMoments {
  /** The old magazine comes out, the new one clicks in. */
  magOutSec: number;
  magInSec: number;
  /** An empty gun only: the bolt is pulled back (null for the pistol: its slide is back already), and the bolt or slide let go. */
  rackPullSec: number | null;
  rackReleaseSec: number;
}

export function reloadMoments(gun: GunId, durationSec: number, rackShare: number): ReloadMoments {
  const clip = reloadClips[gun];
  // The clip plays at its own speed; `scale` is 1 unless the reload time was changed on the tuning panel.
  const scale = durationSec / (rackShare > 0 ? clip.emptyLengthSec : clip.lengthSec);
  return {
    magOutSec: clip.magazineOutSec * scale,
    magInSec: clip.magazineInSec * scale,
    rackPullSec: clip.handlePulledSec === null ? null : clip.handlePulledSec * scale,
    rackReleaseSec: clip.handleReleasedSec * scale,
  };
}
