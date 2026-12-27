import { breakOffSec, checkBreakOffSec, gunJolts, handlingClips, knifeClips, knifeHitJolt, pistolPullTurn, reloadClips, rifleJamClip, shortClips } from '../../config/hands';
import { viewmodelConfig as config } from '../../config/viewmodel';
import { inspectLengthSec } from '../checkTiming';
import type { GunId } from '../events';
import type { ViewWeapon } from './models';
import { MovementClips } from './movementClips';
import { Spring } from './spring';
import { type HeadTurn, Turn } from './turn';
import {
  type JamTap,
  clamp01,
  easeOutBack,
  grenadeThrowKeys,
  inspectClipPose,
  inspectSlidePose,
  pistolInspectSteps,
  rifleInspectSteps,
  type Key,
  type ReloadClipPose,
  checkClipPose,
  jamClipPose,
  reloadClipPose,
  restingClip,
  sampleKeys,
  segment,
  slidePullPose,
  type Slash,
  smooth,
  stepAt,
  type SlideHandPose,
  type Transform,
} from './timeline';

/** Where every moving part of the held weapon is, as offsets from its rest. Camera space: y up, z toward the player. */
export interface Pose {
  /** The whole weapon. Rotations are in radians; positive pitch lifts the muzzle. */
  x: number;
  y: number;
  z: number;
  pitchRad: number;
  yawRad: number;
  rollRad: number;
  /** The slide (pistol) or bolt (rifle), moved toward the player. */
  slideZ: number;
  /** The left hand on the pistol's slide, and how far back the hand is. */
  slideHand: SlideHandPose;
  slideHandZ: number;
  /** The knife's clips: the draw, the slash before this one, and this one on top. */
  knifeDrawSec: number;
  slashes: [last: Slash, now: Slash];
  /** How springs throw the knife's hand on top of its clip: in a slash, and when it hits. */
  knifeThrown: Transform;
  /** The knife tossed out of the hand in its inspect: how high (m), and how far it has turned over (rad). */
  tossM: number;
  tossRad: number;
  /** A brass casing stuck in the ejection port (a jam). */
  stuckCasing: boolean;
  /** The gun's reload clip (7c.1b). */
  reloadClip: ReloadClipPose;
  /** The reload is of an empty gun: at its end the slide or bolt goes home. */
  emptyReload: boolean;
  /** The gun's fire clips (7c.2): where they are, and where the shot before left them, shown `lastShare` strong. */
  fireSec: number;
  lastFireSec: number;
  lastShare: number;
  /** The nudge of picking something up. */
  interactSec: number;
  /** The reload has got to the new magazine, which is full. */
  newMagazine: boolean;
  /** The gun coming to the eye and leaving it (7c.2 part B): both clips at the same height, `aimOutShare` says which shows. */
  aimInSec: number;
  aimOutSec: number;
  aimShare: number;
  aimOutShare: number;
  /** The gun coming up from below, and being put away. */
  drawSec: number;
  drawShare: number;
  hideSec: number;
  hideShare: number;
}

/** What the game tells the animator each frame. The optional ones default to "nothing is happening". */
export interface AnimatorInput {
  /** What is in hand: a weapon, or 'grenade' while one is being thrown. */
  weapon: ViewWeapon;
  /** 0 just after switching to the weapon, 1 when the draw is done. */
  drawProgress: number;
  /** 0 to 1 while the weapon is put away for another, or null. */
  hideProgress?: number | null;
  /** 0 to 1 through a reload, or null when not reloading. */
  reloadProgress: number | null;
  /** The share of the reload that is the rack of an empty gun (0 for a reload with rounds left). */
  reloadRackShare?: number;
  /** 0 to 1 through checking the magazine, or null. */
  checkProgress?: number | null;
  /** 0 to 1 through a grenade throw (while `weapon` is 'grenade'), and the share of it at which the grenade leaves the hand. */
  throwProgress?: number | null;
  throwReleaseShare?: number;
  /** True when the gun is empty: the slide or bolt stays locked back. */
  lockedOpen?: boolean;
  /** True while the gun is jammed: the slide or bolt sits part way back with a casing stuck in the port. */
  jammed?: boolean;
  sprinting: boolean;
  /** Rounds in the magazine in the gun, not counting the chamber: the rifle's magazine shows its top ones. */
  magazineRounds?: number;
  /** 0 at the hip, 1 fully aimed. Walk bob and turning sway get smaller as it rises. */
  aimBlend?: number;
  /** The same before it is smoothed at both ends: the aim clips' own clock. */
  aimProgress?: number;
  /** Walking speed for the bob: 0 when still, in the air, sliding or climbing. */
  speedMps?: number;
  crouching?: boolean;
  /** How far the view turned this frame, left and up are positive. For the turning sway. */
  lookYawRad?: number;
  lookPitchRad?: number;
}

export type PreviewKind = 'draw' | 'fire' | 'reload' | 'emptyReload' | 'check' | 'inspect';

const previewRackShare = 0.2; // how much of an "empty reload" preview is the rack
const inspectBusyAim = 0.05; // aiming even a little cancels an inspect
const bobSmoothingPerSec = 10; // how fast the bob fades in and out when starting or stopping
const notStarted = Infinity;
const atRest: Readonly<Transform> = { x: 0, y: 0, z: 0, pitchRad: 0, yawRad: 0, rollRad: 0 };
const aimTakesOver = 0.3; // by this share of the way to the eye the aim clip shows in full (it starts from the standing hold, not the crouched one)

/** Eases `value` toward +/- `limit` without ever passing it (nearly unchanged when small). */
const softLimit = (value: number, limit: number): number => (limit <= 0 ? 0 : limit * Math.tanh(value / limit));

// Works out the weapon's pose from what the game is doing: drawing, shooting, reloading, checking, inspecting,
// sprinting, walking and turning. Springs give the snap; the draw, reload and check follow the real timers, so they
// take exactly as long as the rules say. No drawing code here.
export class ViewmodelAnimator {
  readonly pose: Pose = {
    x: 0, y: 0, z: 0, pitchRad: 0, yawRad: 0, rollRad: 0,
    slideZ: 0, slideHand: { share: 0, handBack: 0, slideBack: 0, busy: false }, slideHandZ: 0, stuckCasing: false, reloadClip: restingClip(), emptyReload: false, newMagazine: false, fireSec: 0, lastFireSec: 0, lastShare: 0, interactSec: 0,
    knifeDrawSec: 0, slashes: [{ index: 0, sec: notStarted }, { index: 0, sec: notStarted }], tossM: 0, tossRad: 0,
    knifeThrown: { x: 0, y: 0, z: 0, pitchRad: 0, yawRad: 0, rollRad: 0 },
    aimInSec: 0, aimOutSec: 0, aimShare: 0, aimOutShare: 0, drawSec: 0, drawShare: 0, hideSec: 0, hideShare: 0,
  };

  /** Breathing, walking and running with a gun. */
  readonly movement = new MovementClips();

  private readonly kickBack = new Spring(config.kickFrequencyHz, config.kickDampingRatio);
  private readonly kickUp = new Spring(config.kickFrequencyHz, config.kickDampingRatio);
  private readonly swayYaw = new Spring(config.swayFrequencyHz, config.swayDampingRatio);
  private readonly swayPitch = new Spring(config.swayFrequencyHz, config.swayDampingRatio);
  private readonly keyed: Transform = { x: 0, y: 0, z: 0, pitchRad: 0, yawRad: 0, rollRad: 0 };
  private sinceShotSec = notStarted;
  /** The last tap on a jam, until the hand is back on the hold. */
  private jamTap: JamTap | null = null;
  private sincePickUpSec = notStarted;
  private inspectSec: number | null = null;
  /** The moment of the clip a reload broke into (the hand on the handle), and how much of it still shows: it fades. */
  private cutInto = { sec: 0, share: 0 };
  private wasReloading = false;
  /** A gun turned over: springs throw it about. */
  private readonly turn = new Turn();
  /** How the view goes along with an inspect, and how much of that there is now. */
  readonly headTurn: HeadTurn = { pitchRad: 0, yawRad: 0, rollRad: 0 };
  private headShare = 0;
  private aimWas = 0;
  private sprintBlend = 0;
  private bobPhase = 0;
  private bobAmount = 0;
  private weapon: ViewWeapon = 'rifle';
  private throwKeys: { releaseShare: number; keys: readonly Key[] } = { releaseShare: -1, keys: [] };
  private preview: { kind: PreviewKind; timeSec: number; durationSec: number } | null = null;

  /** A round left a gun: kick it back and cycle the slide or bolt. */
  fired(weapon: GunId): void {
    this.kickBack.impulse(weapon === 'rifle' ? config.rifleKickBackM : config.pistolKickBackM);
    this.kickUp.impulse(weapon === 'rifle' ? config.rifleKickUpRad : config.pistolKickUpRad);
    this.pose.lastFireSec = this.pose.fireSec;
    this.jamTap = null;
    this.sinceShotSec = 0;
    this.inspectSec = null;
  }

  /** Rook picked something up. */
  pickedUp(): void {
    this.sincePickUpSec = 0;
  }

  /** One tap while clearing a jam: one pull of the slide or handle, which the hand may first have to reach. */
  racked(reachSec = 0, last = false): void {
    this.jamTap = { sec: 0, reachSec, fromShare: this.weapon === 'pistol' ? this.pose.slideHand.share : this.pose.reloadClip.share, last };
    this.inspectSec = null;
  }

  /** What the hands were doing is broken off. */
  interrupted(): void {
    this.jamTap = null;
  }

  /** The knife was swung: this slash takes over from the one before it. */
  swung(index: number): void {
    const [last, now] = this.pose.slashes;
    Object.assign(last, now);
    now.index = index;
    now.sec = knifeClips.slashes[index].fromSec;
    this.inspectSec = null;
  }

  /** The blade hit somebody. */
  knifeHit(): void {
    this.turn.jolt(knifeHitJolt);
  }

  /** Start inspecting the weapon (F held). Ignored if something else is going on; the next update decides. */
  inspect(): void {
    this.inspectSec = 0;
  }

  get inspecting(): boolean {
    return this.inspectSec !== null;
  }

  /** Dev panel: play one animation on its own, taking `durationSec`, whatever the game is doing. */
  playPreview(kind: PreviewKind, durationSec: number): void {
    if (kind === 'fire') {
      if (this.weapon === 'knife') this.swung((this.pose.slashes[1].index + 1) % knifeClips.slashes.length);
      else if (this.weapon !== 'grenade') this.fired(this.weapon);
    } else if (kind === 'inspect') {
      this.inspect();
    } else {
      this.preview = { kind, timeSec: 0, durationSec: Math.max(durationSec, 0.05) };
    }
  }

  update(dtSec: number, input: AnimatorInput): void {
    if (input.weapon !== this.weapon) this.resetMotion();
    this.weapon = input.weapon;
    // Slow motion slows the motion we drive ourselves (kicks, previews, inspect); the real timers cannot be slowed.
    const motionDtSec = dtSec * config.slowMotionScale;
    const isKnife = input.weapon === 'knife';
    const gun: GunId | null = input.weapon === 'knife' || input.weapon === 'grenade' ? null : input.weapon;

    this.kickBack.frequencyHz = this.kickUp.frequencyHz = config.kickFrequencyHz;
    this.kickBack.dampingRatio = this.kickUp.dampingRatio = config.kickDampingRatio;
    this.kickBack.update(motionDtSec);
    this.kickUp.update(motionDtSec);
    this.sinceShotSec += motionDtSec;
    this.sincePickUpSec += motionDtSec;

    // Sprint pose eases in and out over its time.
    const sprintStep = dtSec / Math.max(config.sprintPoseTimeSec, 0.01);
    this.sprintBlend = clamp01(this.sprintBlend + (input.sprinting ? sprintStep : -sprintStep));
    const sprint = smooth(this.sprintBlend);

    // The animations the rules drive, or a preview standing in for them.
    let drawProgress = input.drawProgress;
    let reloadProgress = input.reloadProgress;
    let rackShare = input.reloadRackShare ?? 0;
    let checkProgress = input.checkProgress ?? null;
    if (this.preview) {
      this.preview.timeSec += motionDtSec;
      const progress = this.preview.timeSec / this.preview.durationSec;
      const kind = this.preview.kind;
      if (progress >= 1) this.preview = null;
      else if (kind === 'draw') drawProgress = progress;
      else if (kind === 'check') checkProgress = progress;
      else {
        reloadProgress = progress;
        rackShare = kind === 'emptyReload' ? previewRackShare : 0;
      }
    }
    const lockedOpen = (input.lockedOpen ?? false) || this.preview?.kind === 'emptyReload';

    // An inspect gives way to anything else going on, and plays once.
    const hideProgress = input.hideProgress ?? null;
    const busy =
      hideProgress !== null || reloadProgress !== null || checkProgress !== null || drawProgress < 1 || input.sprinting || (input.aimBlend ?? 0) > inspectBusyAim;
    if (this.inspectSec !== null) {
      this.inspectSec += motionDtSec;
      if (busy || input.weapon === 'grenade' || this.inspectSec >= inspectLengthSec(input.weapon)) this.inspectSec = null;
    }

    const pose = this.pose;
    const draw = gun || isKnife ? 1 : easeOutBack(clamp01(drawProgress), config.drawOvershoot); // the weapons come up with their clips

    // Base pose: draw, kick, sprint.
    pose.x = sprint * (gun || isKnife ? config.gunSprintOffsetXM : config.sprintOffsetXM);
    pose.y = sprint * (gun || isKnife ? config.gunSprintOffsetYM : config.sprintOffsetYM) - config.drawLowerM * (1 - draw);
    pose.z = this.kickBack.value + sprint * (gun || isKnife ? config.gunSprintOffsetZM : config.sprintOffsetZM);
    pose.pitchRad = this.kickUp.value + sprint * (gun || isKnife ? config.gunSprintPitchRad : config.sprintPitchRad) + config.drawTiltRad * (1 - draw);
    pose.yawRad = sprint * (gun || isKnife ? config.gunSprintYawRad : config.sprintYawRad);
    pose.rollRad = sprint * (gun || isKnife ? config.gunSprintRollRad : config.sprintRollRad);
    const breakOff = dtSec / breakOffSec;
    if (gun) this.handleGun(gun, pose, input, drawProgress, hideProgress, breakOff);
    if (reloadProgress !== null || checkProgress !== null) this.jamTap = null;
    this.followReloadClip(pose, gun, input, reloadProgress, rackShare, checkProgress, dtSec);

    this.addBobAndSway(dtSec, input, pose);
    this.movement.update(dtSec, input);
    pose.fireSec = this.sinceShotSec + shortClips.fireFromSec;
    pose.lastShare = 1 - smooth(clamp01(this.sinceShotSec / shortClips.fireBlendSec));
    pose.interactSec = this.sincePickUpSec + shortClips.interactFromSec;

    // The slide or bolt: cycles on a shot, and stays locked back when the gun is empty.
    const slideTravelM = gun === null ? 0 : gun === 'rifle' ? config.rifleBoltBackM : config.pistolSlideBackM;
    pose.slideZ = lockedOpen ? this.lockedBack(slideTravelM) : 0; // on any other shot the fire clip moves it
    // No longer locked back: the reload clip lets it go.
    if (gun !== null && reloadProgress !== null && rackShare > 0 && pose.reloadClip.timeSec >= reloadClips[gun].handleReleasedSec) pose.slideZ = 0;
    pose.stuckCasing = gun !== null && (input.jammed ?? false);
    if (pose.stuckCasing) pose.slideZ = slideTravelM * config.jammedSlideShare;
    // The left hand goes to where the slide is and takes it along.
    const slideHand = pose.slideHand;
    pose.slideHandZ = Math.max(slideTravelM * slideHand.handBack, pose.slideZ);
    pose.slideZ = Math.max(slideTravelM * slideHand.slideBack, pose.slideZ);

    if (isKnife) {
      pose.knifeDrawSec = drawProgress * knifeClips.drawLengthSec;
      for (const slash of pose.slashes) slash.sec += motionDtSec;
      const { index, sec } = pose.slashes[1];
      const { fromSec, windUp, thrown } = knifeClips.slashes[index];
      const cutSec = sec - fromSec - knifeClips.windUpSec;
      Object.assign(pose.knifeThrown, atRest);
      this.turn.update(motionDtSec, cutSec < 0 ? windUp : cutSec < knifeClips.thrownSec ? thrown : null, pose.knifeThrown);
      this.tossKnife(pose);
    }
    else if (gun !== null) {
      const target = this.inspectSec !== null ? stepAt(gun === 'rifle' ? rifleInspectSteps : pistolInspectSteps, this.inspectSec) : this.jamTap && slideHand.busy ? pistolPullTurn : null;
      this.turn.update(motionDtSec, target, pose);
    }

    // The grenade throw: up with the pin pulled, back, forward through the release, away.
    if (input.weapon === 'grenade') {
      const releaseShare = input.throwReleaseShare ?? 0.5;
      if (this.throwKeys.releaseShare !== releaseShare) this.throwKeys = { releaseShare, keys: grenadeThrowKeys(releaseShare) };
      sampleKeys(this.throwKeys.keys, clamp01(input.throwProgress ?? 0), this.keyed);
      this.addTransform(pose, this.keyed);
    }

    // The view goes along with an inspect.
    this.headShare += ((this.inspectSec !== null ? 1 : 0) - this.headShare) * (1 - Math.exp(-config.headChangePerSec * dtSec));
    this.turn.headTurn(this.headShare, this.headTurn);
  }

  /** The gun's reload clip, and what uses parts of it: the magazine check; with the rifle also clearing a jam and the inspect. */
  private followReloadClip(pose: Pose, gun: GunId | null, input: AnimatorInput, reloadProgress: number | null, rackShare: number, checkProgress: number | null, dtSec: number): void {
    const clip = pose.reloadClip;
    pose.newMagazine = false;
    pose.emptyReload = reloadProgress !== null && rackShare > 0;
    const rifle = gun === 'rifle';
    if (gun === null) this.jamTap = null;
    const tap = this.jamTap;
    if (tap && (input.sprinting || input.drawProgress < 1 || (tap.last && (input.aimProgress ?? 0) > 0))) this.jamTap = null; // the gun is ready: aiming comes first
    if (reloadProgress === null) this.cutInto.share = 0;
    else if (!this.wasReloading) this.cutInto = { sec: clip.nextShare > 0.5 ? clip.nextSec : clip.timeSec, share: clip.share };
    this.wasReloading = reloadProgress !== null;
    if (gun !== null && reloadProgress !== null) {
      reloadClipPose(gun, reloadProgress, rackShare, clip);
      const cut = this.cutInto;
      cut.share = Math.max(cut.share - dtSec / breakOffSec, 0);
      if (cut.share > 0) {
        clip.share = Math.max(clip.share, cut.share);
        clip.nextSec = cut.sec;
        clip.nextShare = cut.share / clip.share;
      }
      pose.newMagazine = clip.timeSec >= reloadClips[gun].newMagazineSec;
    } else if (gun !== null && checkProgress !== null) {
      checkClipPose(gun, checkProgress, clip);
    } else if (rifle && this.jamTap) {
      this.jamTap.sec += dtSec;
      jamClipPose(this.jamTap, clip);
      if (clip.share === 0 && this.jamTap.sec > this.jamTap.reachSec) this.jamTap = null; // back on the hold
    } else if (rifle && this.inspectSec !== null) {
      const wasSec = clip.timeSec;
      inspectClipPose(this.inspectSec, clip);
      const reached = (sec: number): boolean => wasSec < sec && clip.timeSec >= sec;
      if (reached(rifleJamClip.pullFromSec)) this.turn.jolt(gunJolts.grab);
      if (reached(rifleJamClip.pulledSec)) this.turn.jolt(gunJolts.stop);
      if (reached(rifleJamClip.homeSec)) this.turn.jolt(gunJolts.home);
    } else {
      // Over, or broken off: the pose is given back.
      const breakOff = dtSec / (clip.lift > 0 ? checkBreakOffSec : breakOffSec);
      clip.share = Math.max(clip.share - breakOff, 0);
      clip.lift = Math.max(clip.lift - breakOff, 0);
    }
    if (!rifle) this.moveSlideHand(pose.slideHand, dtSec);
  }

  /** The left hand on the pistol's slide: clearing a jam, and the inspect. */
  private moveSlideHand(hand: SlideHandPose, dtSec: number): void {
    const { share, slideBack, handBack } = hand;
    if (this.jamTap) {
      this.jamTap.sec += dtSec;
      slidePullPose(this.jamTap, 0, hand);
      if (hand.share === 0 && this.jamTap.sec > this.jamTap.reachSec) this.jamTap = null; // back on the hold
    } else if (this.inspectSec !== null && this.weapon === 'pistol') {
      inspectSlidePose(this.inspectSec, hand);
    } else {
      hand.share = Math.max(hand.share - dtSec / breakOffSec, 0);
      hand.slideBack = 0;
      return;
    }
    if (share < 1 && hand.share === 1) this.turn.jolt(gunJolts.grab);
    if (handBack < 1 && hand.handBack >= 1) this.turn.jolt(gunJolts.stop);
    if (slideBack > 0 && hand.slideBack === 0) this.turn.jolt(gunJolts.home);
  }

  /** Where the gun's aim, draw and hide clips are. */
  private handleGun(gun: GunId, pose: Pose, input: AnimatorInput, drawProgress: number, hideProgress: number | null, breakOff: number): void {
    const handling = handlingClips[gun];
    // Going to the eye and leaving it are two clips; turned back half way, one gives way to the other at the same height.
    const aim = input.aimProgress ?? input.aimBlend ?? 0;
    if (aim !== this.aimWas) pose.aimOutShare = clamp01(pose.aimOutShare + (aim < this.aimWas ? breakOff : -breakOff));
    this.aimWas = aim;
    pose.aimInSec = handling.aimFromSec + aim * handling.aimLengthSec;
    pose.aimOutSec = handling.aimFromSec + (1 - aim) * handling.aimLengthSec;
    pose.aimShare = smooth(segment(aim, 0, aimTakesOver));

    pose.drawSec = drawProgress * handling.drawLengthSec;
    pose.drawShare = 1 - smooth(segment(pose.drawSec, handling.drawLengthSec - breakOffSec, handling.drawLengthSec));

    if (hideProgress !== null) pose.hideSec = handling.hideFromSec + hideProgress * handling.hideLengthSec;
    pose.hideShare = clamp01(pose.hideShare + (hideProgress !== null ? breakOff : -breakOff));
  }

  /** Walking sways the weapon side to side and up and down; turning makes it lag a little behind the view. */
  private addBobAndSway(dtSec: number, input: AnimatorInput, pose: Pose): void {
    const aim = input.aimBlend ?? 0;
    const speedMps = input.speedMps ?? 0;

    const bobTarget = clamp01(speedMps / Math.max(config.bobReferenceSpeedMps, 0.1));
    this.bobAmount += (bobTarget - this.bobAmount) * (1 - Math.exp(-bobSmoothingPerSec * dtSec));
    this.bobPhase += (speedMps / Math.max(config.bobStrideM, 0.1)) * 2 * Math.PI * dtSec;
    const bobScale = this.bobAmount * (input.crouching ? config.bobCrouchScale : 1) * (1 - aim * (1 - config.bobAimScale));
    if (input.weapon === 'knife' || input.weapon === 'grenade') {
      // A gun walks with its clips.
      pose.x += Math.sin(this.bobPhase) * config.bobSideM * bobScale;
      pose.y += Math.sin(2 * this.bobPhase) * config.bobUpM * bobScale;
    }

    this.swayYaw.frequencyHz = this.swayPitch.frequencyHz = config.swayFrequencyHz;
    this.swayYaw.dampingRatio = this.swayPitch.dampingRatio = config.swayDampingRatio;
    // A turn pushes the weapon the opposite way; the spring brings it back. Less while aiming.
    const gain = config.swayGain * (1 - aim * (1 - config.swayAimScale));
    this.swayYaw.velocity -= (input.lookYawRad ?? 0) * gain;
    this.swayPitch.velocity -= (input.lookPitchRad ?? 0) * gain;
    this.swayYaw.update(dtSec);
    this.swayPitch.update(dtSec);
    // A soft limit: the lag eases toward its largest instead of stopping dead against it, so a long turn does not end abruptly.
    pose.yawRad += softLimit(this.swayYaw.value, config.swayMaxRad);
    pose.pitchRad += softLimit(this.swayPitch.value, config.swayMaxRad);
  }

  /** The knife's inspect: tossed up and flipped end over end. */
  private tossKnife(pose: Pose): void {
    pose.tossM = pose.tossRad = 0;
    if (this.inspectSec === null) return;
    const t = this.inspectSec / Math.max(config.inspectKnifeSec, 0.01);
    const lift = Math.sin(Math.PI * segment(t, 0.1, 0.9));
    pose.tossM = config.inspectKnifeTossM * lift;
    pose.tossRad = 4 * Math.PI * smooth(segment(t, 0.15, 0.85));
  }

  private addTransform(pose: Pose, transform: Readonly<Transform>): void {
    pose.x += transform.x;
    pose.y += transform.y;
    pose.z += transform.z;
    pose.pitchRad += transform.pitchRad;
    pose.yawRad += transform.yawRad;
    pose.rollRad += transform.rollRad;
  }

  /** The slide or bolt goes back with the last shot and stays there. */
  private lockedBack(travelM: number): number {
    return travelM * smooth(segment(this.sinceShotSec, 0, config.slideBackSec));
  }

  /** Switching weapon starts from rest: no leftover kick from the other one. */
  private resetMotion(): void {
    this.kickBack.reset();
    this.kickUp.reset();
    this.swayYaw.reset();
    this.swayPitch.reset();
    this.sinceShotSec = notStarted;
    for (const slash of this.pose.slashes) slash.sec = notStarted;
    this.sincePickUpSec = notStarted;
    this.aimWas = 0;
    this.pose.aimOutShare = this.pose.slideHand.share = this.pose.slideHand.slideBack = this.pose.hideShare = this.pose.reloadClip.share = 0;
    this.inspectSec = null;
    this.turn.reset();
    this.preview = null;
  }
}
