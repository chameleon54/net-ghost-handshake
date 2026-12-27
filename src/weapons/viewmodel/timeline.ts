import { checkClips, checkLengthsSec, knifeClips, knifeInspect, knifeInspectCatchSec, pistolCheckClip, pistolInspect, pistolInspectLetGoSec, pistolPullTurn, pistolSlidePull, rifleCheckClip, rifleInspectClip as inspectClip, rifleInspectLetGoSec, rifleJamClip as jamClip, reloadClips, rifleReloadClip as clip } from '../../config/hands';
import type { GunId } from '../events';

// Pure motion curves for the weapon animations. Each takes a progress number and gives positions; no drawing code,
// so they can be tested. Progress goes from 0 (start) to 1 (end); the curves start and end at rest so nothing pops.

const gravityMps2 = 9.81;

export const clamp01 = (t: number): number => Math.min(Math.max(t, 0), 1);

/** How far `t` is through the stretch from `start` to `end`, as 0 to 1. */
export const segment = (t: number, start: number, end: number): number => clamp01((t - start) / (end - start));

/** Smooth start and end. */
export const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Gentler still at both ends. */
const smoother = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Speeds up as it goes, like something falling. */
export const easeIn = (t: number): number => t * t;

/** Slows down as it arrives. */
export const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);

/** Goes past 1 and settles back to 1: the overshoot of a snappy draw. `overshoot` of 1.7 is the classic amount. */
export function easeOutBack(t: number, overshoot: number): number {
  const c = overshoot + 1;
  const u = t - 1;
  return 1 + c * u * u * u + overshoot * u * u;
}

// ---- Reload ----

/** Where the gun's reload clip is: its own clock, and how much of the clip shows over the usual hold (0 to 1). */
export interface ReloadClipPose {
  timeSec: number;
  share: number;
  /** A second moment of the clip, and how far the hands have gone over to it (0 to 1). */
  nextSec: number;
  nextShare: number;
  /** How far the magazine is lifted to the eyes (0 to 1): the check only. */
  lift: number;
}

export const restingClip = (): ReloadClipPose => ({ timeSec: 0, share: 0, nextSec: 0, nextShare: 0, lift: 0 });

const clipEaseSec = 0.12; // how long the clip takes to take over from the hold or the aim, and to give it back at its end

/**
 * A gun's reload is a finished clip, played at its own speed (decision 316): with rounds left, up to the magazine being home
 * and then back to the hold; from empty (`rackShare` above 0), all of it, with the charging handle or the slide.
 */
export function reloadClipPose(gun: GunId, progress: number, rackShare: number, out: ReloadClipPose): ReloadClipPose {
  const clip = reloadClips[gun];
  const empty = rackShare > 0;
  const lengthSec = empty ? clip.emptyLengthSec : clip.lengthSec;
  const leaveSec = empty ? lengthSec - clipEaseSec : clip.leaveSec;
  out.timeSec = progress * lengthSec;
  out.share = smooth(segment(out.timeSec, 0, clipEaseSec)) * (1 - smooth(segment(out.timeSec, leaveSec, lengthSec)));
  out.nextShare = out.lift = 0;
  return out;
}

/** Checking the magazine (7c.3, 7c.4): out with the clip, up to the eyes by code, back down, and in with the clip. */
export function checkClipPose(gun: GunId, progress: number, out: ReloadClipPose): ReloadClipPose {
  const { heldAtSec, lowerSec, inFromSec } = checkClips[gun];
  const { leaveSec, lengthSec } = reloadClips[gun];
  const sec = progress * checkLengthsSec[gun];
  const loweredSec = heldAtSec + lowerSec;
  const lifted = (fromSec: number): number => smoother(segment(sec, fromSec, heldAtSec)) * (1 - smoother(segment(sec, heldAtSec, loweredSec)));
  if (sec >= loweredSec) {
    out.timeSec = inFromSec + sec - loweredSec;
    out.share = 1 - smooth(segment(out.timeSec, leaveSec, lengthSec));
    out.nextShare = out.lift = 0;
  } else if (gun === 'pistol') {
    // The hand goes to the magazine, then the clip runs backwards: the magazine comes out the way it went in.
    const { reachSec, takeOutSec, liftFromSec } = pistolCheckClip;
    out.timeSec = leaveSec + (inFromSec - leaveSec) * smooth(segment(sec, reachSec, reachSec + takeOutSec));
    out.share = smooth(segment(sec, 0, reachSec));
    out.nextShare = 0;
    out.lift = lifted(liftFromSec);
  } else {
    const { slowFromSec, outSec } = rifleCheckClip;
    // From `slowFromSec` the clip's clock slows down evenly until it stands still at `outSec`.
    const slowingSec = 2 * (outSec - slowFromSec);
    const x = Math.min(Math.max(sec - slowFromSec, 0), slowingSec);
    out.timeSec = Math.min(sec, slowFromSec) + x - (x * x) / (2 * slowingSec);
    out.share = smooth(segment(sec, 0, clipEaseSec));
    out.nextSec = inFromSec;
    out.nextShare = smooth(segment(sec, heldAtSec, loweredSec));
    out.lift = lifted(slowFromSec);
  }
  return out;
}

/** One tap on a jammed gun: `sec` since it began, `reachSec` for the hand to get there, `fromShare` how much of the clip (or how far on the slide) it was. */
export interface JamTap {
  sec: number;
  reachSec: number;
  fromShare: number;
  last: boolean;
}

/** Clearing a jam (7c.3): the clip's pull of the handle; then back to the handle to wait, or after the last tap on to the hold. */
export function jamClipPose({ sec, reachSec, fromShare, last }: JamTap, out: ReloadClipPose): ReloadClipPose {
  const { pullFromSec, pulledSec, letGoSec, homeSec, backSec, waitSec, leaveSec } = jamClip;
  const pullSec = sec - reachSec;
  const stillAtSec = pulledSec - pullFromSec;
  const afterSec = pullSec - stillAtSec - (homeSec - letGoSec); // since the bolt was home
  out.share = fromShare + (1 - fromShare) * smooth(segment(sec, 0, clipEaseSec));
  out.nextShare = out.lift = 0;
  if (pullSec < stillAtSec) out.timeSec = pullFromSec + pullSec;
  else if (afterSec < 0) out.timeSec = homeSec + afterSec;
  else if (last) {
    out.timeSec = homeSec + afterSec;
    out.share = 1 - smooth(segment(out.timeSec, clip.emptyLengthSec - clipEaseSec, clip.emptyLengthSec));
  } else {
    out.timeSec = homeSec;
    out.nextSec = pullFromSec;
    out.nextShare = smooth(segment(afterSec, 0, backSec));
    out.share = 1 - smooth(segment(afterSec, backSec + waitSec, backSec + waitSec + leaveSec));
  }
  return out;
}

/** The rifle's inspect (7c.3): from `handFromSec` the clip pulls the handle, holds the bolt back for a look, and lets go. */
export function inspectClipPose(sec: number, out: ReloadClipPose): ReloadClipPose {
  const { reachFromSec, pulledSec, letGoSec } = jamClip;
  const handSec = sec - inspectClip.handFromSec;
  if (sec < rifleInspectLetGoSec) out.timeSec = Math.min(reachFromSec + Math.max(handSec, 0), pulledSec);
  else out.timeSec = letGoSec + sec - rifleInspectLetGoSec;
  out.share = smooth(segment(handSec, 0, clipEaseSec)) * (1 - smooth(segment(out.timeSec, clip.emptyLengthSec - clipEaseSec, clip.emptyLengthSec)));
  out.nextShare = out.lift = 0;
  return out;
}

/** The left hand on the pistol's slide (7c.4): how far it has come from the hold and how far back the slide is (0 to 1), and the hand, which flies on past 1. */
export interface SlideHandPose {
  share: number;
  handBack: number;
  slideBack: number;
  /** The hand is on the slide, not on its way back to the hold. */
  busy: boolean;
}

/** One pull of the pistol's slide: the hand comes, pulls, holds it back for `lookSec` and lets go. Then like `jamClipPose`. */
export function slidePullPose({ sec, reachSec, fromShare, last }: JamTap, lookSec: number, out: SlideHandPose): SlideHandPose {
  const { pullSec, homeSec, followShare, followSec, backSec, waitSec, leaveSec } = pistolSlidePull;
  const pulled = easeIn(segment(sec, reachSec, reachSec + pullSec));
  const freeSec = sec - reachSec - pullSec - lookSec; // since it was let go
  const leaveFromSec = last ? followSec / 2 : homeSec + backSec + waitSec;
  out.slideBack = pulled * (1 - easeIn(segment(freeSec, 0, homeSec)));
  const flying = pulled + followShare * easeOut(segment(freeSec, 0, followSec));
  out.handBack = last ? flying : flying * (1 - smooth(segment(freeSec, homeSec, homeSec + backSec)));
  const arrived = 1 - (1 - segment(sec, 0, Math.max(reachSec, clipEaseSec))) ** 3; // thrown there: fast first
  out.share = (fromShare + (1 - fromShare) * arrived) * (1 - smooth(segment(freeSec, leaveFromSec, leaveFromSec + leaveSec - followSec / 2)));
  out.busy = freeSec < leaveFromSec;
  return out;
}

/** One of the knife's slashes: which, and where its clip is. */
export interface Slash {
  index: number;
  sec: number;
}

/** How much of a slash's clip shows over the hold (0 to 1). */
export function slashShare({ index, sec }: Slash): number {
  const { slashInSec, slashOutSec, slashes } = knifeClips;
  const { fromSec, lengthSec } = slashes[index];
  return smooth(segment(sec, fromSec, fromSec + slashInSec)) * (1 - smooth(segment(sec, lengthSec - slashOutSec, lengthSec)));
}

/** The pistol's inspect: from `handFromSec` the hand pulls the slide, holds it back for a look, and lets go. */
export function inspectSlidePose(sec: number, out: SlideHandPose): SlideHandPose {
  return slidePullPose({ sec: Math.max(sec - pistolInspect.handFromSec, 0), reachSec: pistolSlidePull.reachSec, fromShare: 0, last: true }, pistolInspect.lookSec, out);
}

// ---- Keyframed poses (inspect, grenade throw) ----

/** Where the whole weapon is, as offsets from its rest. */
export interface Transform {
  x: number;
  y: number;
  z: number;
  pitchRad: number;
  yawRad: number;
  rollRad: number;
}

export interface Key extends Transform {
  /** When this key is reached: a share of the whole animation (0 to 1), or seconds for the steps of the guns' inspects. */
  t: number;
}

/** Moves smoothly from key to key. Before the first key and after the last it holds still. Keys must be in time order. */
export function sampleKeys(keys: readonly Key[], t: number, out: Transform): void {
  let from = keys[0];
  let to = keys[keys.length - 1];
  for (let i = 0; i < keys.length - 1; i++) {
    if (t <= keys[i + 1].t) {
      from = keys[i];
      to = keys[i + 1];
      break;
    }
  }
  const u = t <= keys[0].t ? 0 : t >= keys[keys.length - 1].t ? 1 : smooth(segment(t, from.t, to.t));
  out.x = from.x + (to.x - from.x) * u;
  out.y = from.y + (to.y - from.y) * u;
  out.z = from.z + (to.z - from.z) * u;
  out.pitchRad = from.pitchRad + (to.pitchRad - from.pitchRad) * u;
  out.yawRad = from.yawRad + (to.yawRad - from.yawRad) * u;
  out.rollRad = from.rollRad + (to.rollRad - from.rollRad) * u;
}

const at = (t: number, x: number, y: number, z: number, pitchRad: number, yawRad: number, rollRad: number): Key => ({ t, x, y, z, pitchRad, yawRad, rollRad });

/**
 * The pistol's inspect: where the gun is thrown to and from which second on. Springs take it there (`Turn` in turn.ts). It dips
 * before it comes up; its right side, its left side, over to the hand on the slide, closer for a look, and back.
 */
export const pistolInspectSteps: readonly Key[] = [
  at(0, 0.01, -0.03, 0, -0.1, 0.05, -0.18),
  at(0.09, -0.06, 0.07, 0, 0.5, -0.2, 0.9),
  at(0.72, -0.08, 0.07, 0, 0.2, 0.7, -0.7),
  { t: pistolInspect.handFromSec, ...pistolPullTurn },
  at(pistolInspect.handFromSec + pistolSlidePull.reachSec + pistolSlidePull.pullSec + 0.08, -0.09, 0.08, -0.01, 0.2, -0.75, 0.62),
  at(pistolInspectLetGoSec + 0.08, 0, 0, 0, 0, 0, 0),
];

/**
 * The knife's (7c.5): one side of the blade; over to thumb up while it dips, and up with the toss; the hand waits for it, goes down
 * with the catch, then shows the other side.
 */
export const knifeInspectSteps: readonly Key[] = [
  at(0, 0.01, -0.03, 0, 0, 0.05, 0.15),
  at(0.09, -0.08, 0.05, 0.02, 0.1, 0.5, 0.5),
  at(knifeInspect.tossSec - 0.3, -0.08, -0.03, 0, 0, 0, -1),
  at(knifeInspect.tossSec - 0.06, -0.08, 0.04, 0, 0, 0, -1),
  at(knifeInspectCatchSec, -0.08, -0.04, 0, -0.1, 0, -0.9),
  at(knifeInspectCatchSec + 0.18, -0.1, 0.07, 0.02, 0.15, -0.6, -0.4),
  at(knifeInspect.lengthSec - 0.4, 0, 0, 0, 0, 0, 0),
];

/** The knife out of the hand: how high (m), how far turned over (rad), and how far the hand is open (0 to 1). */
export interface TossPose {
  upM: number;
  /** Out of the palm, so it does not fly through the hand (m). */
  outM: number;
  turnRad: number;
  openShare: number;
}

/** It flies up and falls like any thrown thing, turning over once. */
export function knifeTossPose(sec: number, out: TossPose): TossPose {
  const { tossSec, airSec, outM, openSec, closeSec } = knifeInspect;
  const t = segment(sec, tossSec, knifeInspectCatchSec);
  out.upM = (gravityMps2 / 2) * airSec * airSec * t * (1 - t);
  out.outM = outM * 4 * t * (1 - t);
  out.turnRad = t < 1 ? 2 * Math.PI * t : 0;
  out.openShare = smooth(segment(sec, tossSec - openSec / 2, tossSec + openSec / 2)) * (1 - smooth(segment(sec, knifeInspectCatchSec - closeSec / 2, knifeInspectCatchSec + closeSec / 2)));
  return out;
}

/** The step that `t` is in: the last one that has begun. */
export function stepAt(steps: readonly Key[], t: number): Key {
  let now = steps[0];
  for (const step of steps) if (step.t <= t) now = step;
  return now;
}

/** The rifle's, thrown the same way: its right side, its left side, then held out while the clip pulls the handle, and tipped over for a look. */
export const rifleInspectSteps: readonly Key[] = [
  at(0, 0.01, -0.03, 0, -0.08, 0.04, -0.15),
  at(0.1, -0.04, 0.07, 0, 0.5, -0.1, 0.8),
  at(0.72, -0.08, 0.06, 0, 0.15, 0.5, -0.55),
  at(inspectClip.handFromSec - 0.09, -0.04, 0, -0.16, -0.06, 0.05, 0.1), // low and far out, so the stock stays clear of the eye
  at(inspectClip.handFromSec + 0.04, -0.04, 0.07, -0.1, 0, 0, 0.45),
  at(rifleInspectLetGoSec - inspectClip.lookSec, -0.06, 0.09, -0.09, 0.09, -0.07, 0.62),
  at(rifleInspectLetGoSec + 0.08, 0, 0, 0, 0, 0, 0),
];

/**
 * The grenade throw: the hand comes up with the pin pulled, goes back, swings forward through the release, and drops
 * away. `releaseShare` is the share of the throw at which the grenade leaves the hand, so the swing meets it.
 */
export function grenadeThrowKeys(releaseShare: number): readonly Key[] {
  const r = Math.min(Math.max(releaseShare, 0.1), 0.9);
  return [
    at(0, 0, -0.2, 0.05, 0.6, 0, 0),
    at(r * 0.3, 0, 0, 0, 0.2, 0, 0),
    at(r * 0.9, 0.04, 0.06, 0.1, 0.7, 0, 0.2),
    at(r + (1 - r) * 0.35, -0.03, -0.02, -0.3, -0.5, 0, -0.1),
    at(1, 0, -0.22, -0.05, -0.2, 0, 0),
  ];
}
