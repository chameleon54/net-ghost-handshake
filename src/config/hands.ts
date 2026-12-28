import type { GunId } from '../weapons/events';
import { ownPistolClips, pistolDraw, pistolOwnCheck, pistolOwnInspect } from './pistolClips';

// Rook's hands on his guns (7c.1b, 7c.4, decisions 315 and 319). The hold, the aim and the reload are finished clips; checking the
// magazine uses parts of the reload clip, and so do clearing a jam and the inspect's chamber check with the rifle (7c.3). No clip
// pulls the pistol's slide: code puts the left hand there, in the shape it has round the grip.

/** The aim clip's front sight sits this far under the middle of the screen, where bullets go; the aim is turned up by it. */
export const aimUpDeg: Record<GunId, number> = { rifle: 1.12, pistol: 0.48 };
/** And this far to the left of where the clip has it: the pistol's sits a little to the right. */
export const aimLeftM: Record<GunId, number> = { rifle: 0, pistol: 0.003 };

/** The arm is never quite straight: past this share of its length the shoulder follows the hand instead. */
export const longestReachShare = 0.96;

/** Standing, walking and running with a gun (7c.2). The loops follow the footsteps, not their own speed (decision 317). */
export const rifleLoops = {
  /** How fast one gives way to another: standing up, stopping, breaking into a run. */
  changePerSec: 10,
  /** From this speed the walking clip shows in full. */
  fullSpeedMps: 1.5,
  /** Faster than walking by this share, he runs. */
  runFromWalkShare: 1.1,
} as const;

/**
 * Aiming, drawing and putting away: the parts of the clips in which something moves, at their own speed. The rifle's times
 * are taken from here (`src/config/rifle.ts`, decisions 316 and 317).
 */
export const rifleHandlingClips = {
  aimFromSec: 0.07,
  aimLengthSec: 0.37,
  drawLengthSec: 0.53,
  hideFromSec: 0.07,
  hideLengthSec: 0.4,
} as const;
export const pistolHandlingClips = { aimFromSec: 0.03, aimLengthSec: 0.17, drawLengthSec: ownPistolClips ? pistolDraw.readySec : 0.4, hideFromSec: 0.03, hideLengthSec: 0.3 } as const;
export const handlingClips = { rifle: rifleHandlingClips, pistol: pistolHandlingClips };

/** An action broken off half way gives way to the next pose in this time. */
export const breakOffSec = 0.1;

/** Where the short clips start: their first moments are still, and a shot must be seen at once. */
export const shortClips = {
  fireFromSec: 0.05,
  /** The next shot of a burst comes before the clip is over: how long going back to its start takes. */
  fireBlendSec: 0.03,
  interactFromSec: 0.05,
} as const;

/**
 * When things happen in the rifle's reload clip, in its own seconds. The clip plays at the speed its author made it, and the
 * game's reload times are taken from it (`src/config/rifle.ts`), not the other way round (decision 316).
 */
export const rifleReloadClip = {
  magazineOutSec: 0.57,
  /** The two magazines are changed while out of the picture. */
  newMagazineSec: 1,
  magazineInSec: 1.53,
  /** With rounds left the hand goes back to the hold from here, and is there at `lengthSec`: the handle is not needed. */
  leaveSec: 1.65,
  lengthSec: 2.1,
  /** An empty reload is the whole clip: the charging handle is pulled and let go. */
  handlePulledSec: 2.27,
  handleReleasedSec: 2.6,
  emptyLengthSec: 3.33,
} as const;
/** The pistol's before it had its own clips (pistolClips.ts): the old magazine falls out by itself, and from empty Rook's thumb lets the slide go. Nobody pulls it. */
export const pistolReloadClip = {
  magazineOutSec: 0.38,
  newMagazineSec: 0.6,
  magazineInSec: 1.12,
  leaveSec: 1.16,
  lengthSec: 1.35,
  handlePulledSec: null,
  handleReleasedSec: 1.2,
  emptyLengthSec: 1.47,
} as const;
export const reloadClips = { rifle: rifleReloadClip, pistol: pistolReloadClip };

/**
 * Checking the magazine (7c.3): the reload clip takes it out, code lifts it to the eyes in the same hand, and the clip puts
 * it back in. The clip slows down from `slowFromSec` to stand still at `outSec`, while the lift takes over.
 */
export const rifleCheckClip = {
  slowFromSec: 0.6,
  outSec: 0.68,
  /** The magazine is at the eyes: where the check waits while R is held. */
  heldAtSec: 1.05,
  lowerSec: 0.42,
  /** From here the clip pushes it in, and goes back to the hold like a reload. */
  inFromSec: 1.42,
} as const;
/** The pistol's (7c.4): in its clip the old magazine falls, so the part where the new one goes in is played backwards to take it out. */
export const pistolCheckClip = {
  /** The hand comes from the hold to the magazine. */
  reachSec: 0.15,
  takeOutSec: 0.22,
  /** The lift begins before the magazine has stopped. */
  liftFromSec: 0.31,
  heldAtSec: 0.85,
  lowerSec: 0.35,
  inFromSec: 1.02,
} as const;
export const checkClips = { rifle: rifleCheckClip, pistol: pistolCheckClip };
const checkLengthSec = (gun: GunId): number => checkClips[gun].heldAtSec + checkClips[gun].lowerSec + reloadClips[gun].lengthSec - checkClips[gun].inFromSec;
export const checkLengthsSec: Record<GunId, number> = { rifle: checkLengthSec('rifle'), pistol: ownPistolClips ? pistolOwnCheck.readySec : checkLengthSec('pistol') };
/** Broken off, the magazine goes back in this time. */
export const checkBreakOffSec = 0.2;

/** Where the magazine is held up, from the eyes (x right, y up, z toward the player), and how it is turned. */
export const checkHeld = {
  rifle: { atM: [-0.06, 0, -0.32], pitchDeg: 65, yawDeg: 15, rollDeg: 0 },
  pistol: { atM: [-0.05, -0.08, -0.32], pitchDeg: 65, yawDeg: 15, rollDeg: 0 },
} as const;

/** Clearing a jam (7c.3): each tap of R is the reload clip's pull of the charging handle, without its still moment half way. */
export const rifleJamClip = {
  /** The hand comes from the hold to the handle: only when it is not there yet. */
  reachFromSec: 2.08,
  pullFromSec: 2.23,
  /** Pulled back; the clip stands still until `letGoSec`. */
  pulledSec: 2.4,
  letGoSec: 2.57,
  /** The bolt is home. After the last tap the jam is cleared here, and the clip runs on to the hold. */
  homeSec: 2.68,
  /** Back to the handle for the next tap. */
  backSec: 0.17,
  /** With no new tap the hand waits at the handle this long, then goes back to the hold. */
  waitSec: 1,
  leaveSec: 0.25,
} as const;

/** Inspecting (7c.3): code turns the gun (`rifleInspectSteps` in viewmodel/timeline.ts), then the clip pulls the handle. */
export const rifleInspectClip = {
  /** The left hand leaves the hold for the handle. */
  handFromSec: 1.35,
  /** Rook looks into the chamber this long: the clip's still moment with the handle back, stretched. */
  lookSec: 0.4,
} as const;
/** The handle is let go, and the hands are back on the hold. */
export const rifleInspectLetGoSec = rifleInspectClip.handFromSec + rifleJamClip.pulledSec - rifleJamClip.reachFromSec + rifleInspectClip.lookSec;
export const rifleInspectLengthSec = rifleInspectLetGoSec + rifleReloadClip.emptyLengthSec - rifleJamClip.letGoSec;

/** The left hand pulls the pistol's slide (7c.4): one tap on a jam, and the inspect's chamber check. Made in code. */
export const pistolSlidePull = {
  /** The hand comes from the hold to the slide. */
  reachSec: 0.15,
  /** Pulled hard: it speeds up until the slide hits its stop. */
  pullSec: 0.1,
  /** Let go, the slide slams home in this time. */
  homeSec: 0.04,
  /** The hand flies on past the stop by this share of the slide's travel, in this time. */
  followShare: 0.8,
  followSec: 0.08,
  /** Back to the slide for the next tap; with none, the hand waits and then goes back to the hold. */
  backSec: 0.17,
  waitSec: 1,
  leaveSec: 0.28,
} as const;
/** The left hand over the back of the slide, in the gun's space: where its palm is, and where its fingers point and its palm faces. */
export const pistolSlideGrip = { atM: [-0.034, 0.149, -0.005], fingers: [1, -0.1, -0.15], palm: [-0.2, -1, 0] } as const;
/** On its way between the hold and the slide the hand swings out this far, so it goes round the gun and not through it. */
export const pistolHandArcM = [-0.04, 0.035, 0.02] as const;
/** The gun comes up and turns its right side to him, so the open slide can be seen. */
export const pistolPullTurn = { x: -0.09, y: 0.065, z: -0.04, pitchRad: 0.1, yawRad: -0.8, rollRad: 0.4 } as const;

/** The pistol's inspect: code turns the gun (`pistolInspectSteps` in viewmodel/timeline.ts), then the hand pulls the slide and waits. */
export const pistolInspect = { handFromSec: 1.3, lookSec: 0.5 } as const;
/**
 * The grenade throw (7c.6, decision 325), made in code (its path is in config/leftHand.ts). The left hand throws, the right one keeps
 * the weapon. The rules take their times from here.
 */
export const grenadeThrow = {
  /** From pressing G to the arm being back, the pin out. Here it waits while G is held. */
  windupSec: 0.4,
  /** From letting go to the grenade leaving the hand. */
  throwSec: 0.1,
  /** The arm swings through, and the hand is back on the weapon. */
  followThroughSec: 0.45,
} as const;
export const grenadeThrowSec = grenadeThrow.windupSec + grenadeThrow.throwSec + grenadeThrow.followThroughSec;

/** Hits that shake either gun: how far they knock it back (m), up and over (rad). */
export const gunJolts = {
  /** The hand slaps onto the slide or the handle. */
  grab: { backM: -0.004, pitchRad: -0.03, rollRad: 0.03 },
  /** The slide or bolt hits its stop. */
  stop: { backM: 0.014, pitchRad: 0.06, rollRad: 0.05 },
  /** It slams home. */
  home: { backM: -0.012, pitchRad: -0.08, rollRad: -0.06 },
} as const;
export const pistolInspectLetGoSec = pistolInspect.handFromSec + pistolSlidePull.reachSec + pistolSlidePull.pullSec + pistolInspect.lookSec;
export const pistolInspectLengthSec = ownPistolClips ? pistolOwnInspect.lengthSec : pistolInspectLetGoSec + pistolSlidePull.leaveSec;

/**
 * The knife (7c.5, decision 322): the path of both hands comes from finished clips made for other arms; code bends Rook's arms after
 * them. The slashes take turns: the first cuts to the left, the second back to the right.
 */
export const knifeClips = {
  drawLengthSec: 0.43,
  /** Put away: the draw backwards, a little faster. */
  hideLengthSec: 0.3,
  /** A new slash takes over from the pose before it in this time, and gives way to the hold at its end. */
  slashInSec: 0.07,
  slashOutSec: 0.12,
  /** Where in the clip each starts, so that both blades get there `hitAfterSec` (config/knife.ts) after the click, and its end. */
  slashes: [
    {
      fromSec: 0.03, lengthSec: 0.7,
      windUp: { x: 0.06, y: 0.03, z: 0.03, pitchRad: 0, yawRad: -0.4, rollRad: -0.2 },
      thrown: { x: -0.06, y: 0.05, z: -0.05, pitchRad: 0, yawRad: 0.3, rollRad: 0.1 },
    },
    {
      fromSec: 0.1, lengthSec: 0.73,
      windUp: { x: -0.42, y: 0.1, z: 0, pitchRad: 0, yawRad: 1.1, rollRad: 0.3 },
      thrown: { x: 0.13, y: 0.05, z: 0, pitchRad: 0, yawRad: -0.1, rollRad: -0.1 },
    },
  ],
  /** On top of the clip springs throw the hand: first the other way (`windUp`), then with the cut (`thrown`): the snap of decision 321. */
  windUpSec: 0.09,
  thrownSec: 0.19,
} as const;
/** Where the clips' hands are held, from where they were made: higher in the picture (x right, y up, z toward the player). */
export const knifeHandsAtM = { left: [0, 0.01, 0], right: [-0.01, 0.045, -0.02] } as const;
/** The knife in the right palm: where the middle of its grip is, and where its tip and its edge point (+x to the thumb, +y along the fingers, +z out of the palm). */
export const knifeGrip = { atM: [0, 0, 0.02], tip: [1, 0.35, 0], edge: [-0.35, 1, 0] } as const;
/** The knife's inspect, made in code (its poses are `knifeInspectSteps` in viewmodel/timeline.ts): when it leaves the hand, and how long it flies. */
export const knifeInspect = { tossSec: 1, airSec: 0.42, outM: 0.05, openSec: 0.1, closeSec: 0.08, openHandShare: 0.7, lengthSec: 2.7 } as const;
export const knifeInspectCatchSec = knifeInspect.tossSec + knifeInspect.airSec;
/** It lands in the hand. */
export const knifeCatchJolt = { backM: 0.008, pitchRad: -0.1, rollRad: 0.06 } as const;
/** The blade hits somebody: how it knocks the hand. */
export const knifeHitJolt = { backM: 0.02, pitchRad: 0.06, rollRad: -0.09 } as const;
