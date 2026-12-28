import type { ReloadKind } from '../weapons/events';
import { weaponFeel } from './weaponFeel';

// The P9's own animations (decisions 347 and 348), made in Blender by the owner's animation session: draw, reloads, clearing a
// jam, inspect and put away. Every time is in the clip's own seconds, and the rules, the sounds and the view take theirs from
// here (decision 316). `readySec`: both hands are back on the gun and Rook can shoot; what follows is only the hands settling,
// and it gives way to anything he does.

/** False: the P9 is handled as until 2026-12-28 (`weaponFeel.handling`), with the times in hands.ts. */
export const ownPistolClips = weaponFeel.handling === 'new';

export interface PistolReload {
  clip: string;
  magazineOutSec: number;
  /** The one magazine of the model has jumped, out of the picture, and is the new one. */
  newMagazineSec: number;
  /** The new magazine hits the side of the grip (the miss only). */
  knockSec: number | null;
  magazineInSec: number;
  /** The thumb lets the slide go (from empty only). */
  slideHomeSec: number | null;
  readySec: number;
  lengthSec: number;
}
export const pistolReloads: Record<ReloadKind, PistolReload> = {
  quick: { clip: 'quickReload', magazineOutSec: 0.17, newMagazineSec: 0.47, knockSec: null, magazineInSec: 1.07, slideHomeSec: null, readySec: 1.5, lengthSec: 1.8 },
  miss: { clip: 'missReload', magazineOutSec: 0.17, newMagazineSec: 0.47, knockSec: 0.7, magazineInSec: 1.27, slideHomeSec: null, readySec: 1.7, lengthSec: 2 },
  empty: { clip: 'emptyReload', magazineOutSec: 0.37, newMagazineSec: 1.1, knockSec: null, magazineInSec: 1.87, slideHomeSec: 2.3, readySec: 2.73, lengthSec: 3.1 },
};

/** The magazine misses the grip only by chance, only under pressure, and never twice running (decision 348). */
export const pistolMissChance = 0.25;
/** He is under pressure this long after he fired, was shot at or was hit, and as long as an enemy knows where he is. */
export const pressureLastsSec = 5;

export const pistolDraw = { clip: 'ownDraw', slideBackSec: 0.5, slideHomeSec: 0.58, readySec: 0.97, lengthSec: 1.3 } as const;
export const pistolPutAway = { clip: 'putAway', lengthSec: 0.3 } as const;

/** One press of R on a jammed P9. Any of them may be the one that clears it; the last always does. */
export interface JamStep {
  clip: string;
  /** The hammer is cocked, the magazine slapped, the slide home: if this step clears the jam, it does so now. */
  doneSec: number;
  readySec: number;
  /** The next press starts after this. */
  lengthSec: number;
  /** How likely it is that this step clears it. */
  clearsChance: number;
  /** The round that would not fire flies out (the slide is back). It is lost only then. */
  throwsOutSec: number | null;
}
/** The chances make one, two and three presses equally likely. */
export const pistolJamSteps: readonly JamStep[] = [
  { clip: 'jam1', doneSec: 0.4, readySec: 0.97, lengthSec: 1.13, clearsChance: 1 / 3, throwsOutSec: null },
  { clip: 'jam2', doneSec: 0.37, readySec: 0.87, lengthSec: 1.13, clearsChance: 1 / 2, throwsOutSec: null },
  { clip: 'jam3', doneSec: 0.67, readySec: 1.03, lengthSec: 1.37, clearsChance: 1, throwsOutSec: 0.57 },
];
/** In the third the slide is on its way back from here. */
export const pistolJamSlideBackSec = 0.52;

export const pistolOwnInspect = {
  clip: 'inspect', lengthSec: 9.4,
  magazineOutSec: 3.33, firstSlapSec: 6.23, secondSlapSec: 6.77, slidePulledSec: 7.67, slideHomeSec: 8.37,
} as const;

/**
 * Checking the magazine (hold R): the part of the inspect where he takes it out and looks at the rounds, then the end of a quick
 * reload from its slap on. Moments of those clips, in their own seconds.
 */
const check = { fromSec: 3.03, heldSec: 4.6, putBackFromSec: 5.1, slapSec: 6.27, leaveSec: 6.4, reloadFromSec: 1.2 } as const;
/** The same as moments of the check itself: it waits at `heldSec` while R is held. */
export const pistolOwnCheck = {
  ...check,
  /** The gun comes up from the hold to where the inspect holds it, and later turns back, in this long. */
  raiseSec: 0.3,
  waitAtSec: check.heldSec - check.fromSec,
  outSec: pistolOwnInspect.magazineOutSec - check.fromSec,
  inSec: check.heldSec - check.fromSec + check.slapSec - check.putBackFromSec,
  reloadAtSec: check.heldSec - check.fromSec + check.leaveSec - check.putBackFromSec,
  readySec: check.heldSec - check.fromSec + check.leaveSec - check.putBackFromSec + pistolReloads.quick.readySec - check.reloadFromSec,
} as const;

/** The hammer (degrees): cocked whenever a round is ready, pressed a little further while the slide is back over it. */
export const pistolHammer = { cockedDeg: 60, slideBackDeg: 65 } as const;
/** A shot: it falls, the slide throws it back, and it stays cocked (seconds since the shot). */
export const hammerOnShot = { fallenSec: 0.015, thrownBackSec: 0.045, slideHomeSec: 0.1, cockedSec: 0.13 } as const;
