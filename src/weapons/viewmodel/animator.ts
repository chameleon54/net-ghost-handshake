import { rifleCheckClip, rifleHandlingClips as handling, rifleReloadClip, rifleShortClips } from '../../config/hands';
import { viewmodelConfig as config } from '../../config/viewmodel';
import { inspectLengthSec } from '../checkTiming';
import type { GunId } from '../events';
import type { ViewWeapon } from './models';
import { MovementClips } from './movementClips';
import { Spring } from './spring';
import {
  checkPose,
  type CheckShape,
  type JamTap,
  clamp01,
  easeOutBack,
  grenadeThrowKeys,
  gunInspectKeys,
  inspectClipPose,
  rifleInspectKeys,
  type Key,
  inspectChamberCheck,
  knifeSlashKeys,
  rackPose,
  type ReloadClipPose,
  checkClipPose,
  jamClipPose,
  reloadClipPose,
  restingClip,
  reloadPose,
  restingReload,
  sampleKeys,
  segment,
  smooth,
  type RackPose,
  type ReloadPose,
  type ReloadShape,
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
  /** The magazine, and whether it is in view. */
  magY: number;
  /** The magazine's sideways and forward offsets and its tilt (a check lifts it up and turns it toward the camera). */
  magX: number;
  magZ: number;
  magPitchRad: number;
  magRollRad: number;
  magVisible: boolean;
  /** The slide (pistol) or bolt (rifle), moved toward the player. */
  slideZ: number;
  /** A brass casing stuck in the ejection port (a jam). */
  stuckCasing: boolean;
  /** The off hand. */
  handX: number;
  handY: number;
  handZ: number;
  /** The rifle's reload clip (7c.1b). */
  reloadClip: ReloadClipPose;
  /** The rifle's fire clips (7c.2): where they are, and where the shot before left them, shown `lastShare` strong. */
  fireSec: number;
  lastFireSec: number;
  lastShare: number;
  /** The nudge of picking something up. */
  interactSec: number;
  /** The rifle's reload has got to the new magazine, which is full. */
  newMagazine: boolean;
  /** The rifle coming to the eye and leaving it (7c.2 part B): both clips at the same height, `aimOutShare` says which shows. */
  aimInSec: number;
  aimOutSec: number;
  aimShare: number;
  aimOutShare: number;
  /** The rifle coming up from below, and being put away. */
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

// How far back the off hand reaches along the gun to the magazine, and to the slide or bolt to rack it. They differ between
// guns: the pistol's hand already holds the grip by both, the rifle's holds the handguard.
const magazineReachM: Record<GunId, number> = { rifle: 0.26, pistol: 0.04 };
const rackReachM: Record<GunId, number> = { rifle: 0.34, pistol: 0.06 };
const reloadShape: ReloadShape = { handReachM: 0, magDropM: 0, handDipM: 0 }; // filled in each frame
const previewRackShare = 0.2; // how much of an "empty reload" preview is the rack
const inspectBusyAim = 0.05; // aiming even a little cancels an inspect
const bobSmoothingPerSec = 10; // how fast the bob fades in and out when starting or stopping
const notStarted = Infinity;
const brokenCheckPerSec = 3; // a magazine check broken off runs on to its end (or back to its start) this fast
const checkBarelyBegun = 0.2;
const aimTakesOver = 0.3; // by this share of the way to the eye the aim clip shows in full (it starts from the standing hold, not the crouched one)

/** Eases `value` toward +/- `limit` without ever passing it (nearly unchanged when small). */
const softLimit = (value: number, limit: number): number => (limit <= 0 ? 0 : limit * Math.tanh(value / limit));

// Works out the weapon's pose from what the game is doing: drawing, shooting, reloading, checking, inspecting,
// sprinting, walking and turning. Springs give the snap; the draw, reload and check follow the real timers, so they
// take exactly as long as the rules say. No drawing code here.
export class ViewmodelAnimator {
  readonly pose: Pose = {
    x: 0, y: 0, z: 0, pitchRad: 0, yawRad: 0, rollRad: 0,
    magY: 0, magX: 0, magZ: 0, magPitchRad: 0, magRollRad: 0, magVisible: true, slideZ: 0, stuckCasing: false, handX: 0, handY: 0, handZ: 0, reloadClip: restingClip(), newMagazine: false, fireSec: 0, lastFireSec: 0, lastShare: 0, interactSec: 0,
    aimInSec: 0, aimOutSec: 0, aimShare: 0, aimOutShare: 0, drawSec: 0, drawShare: 0, hideSec: 0, hideShare: 0,
  };

  /** Breathing, walking and running (the rifle only). */
  readonly movement = new MovementClips();

  private readonly kickBack = new Spring(config.kickFrequencyHz, config.kickDampingRatio);
  private readonly kickUp = new Spring(config.kickFrequencyHz, config.kickDampingRatio);
  private readonly swayYaw = new Spring(config.swayFrequencyHz, config.swayDampingRatio);
  private readonly swayPitch = new Spring(config.swayFrequencyHz, config.swayDampingRatio);
  private readonly swap = restingReload();
  private readonly check = restingReload();
  private readonly checkShape: CheckShape = { handReachM: 0, magPullM: 0, liftUpM: 0, liftSideM: 0, liftTowardM: 0, magTiltRad: 0, magRollRad: 0 };
  private readonly rack: RackPose = { slideShare: 0, handY: 0, handZ: 0 };
  private readonly keyed: Transform = { x: 0, y: 0, z: 0, pitchRad: 0, yawRad: 0, rollRad: 0 };
  private sinceShotSec = notStarted;
  private sinceSwingSec = notStarted;
  private sinceRackSec = notStarted;
  /** The rifle's last tap on a jam, until the hand is back on the hold. */
  private jamTap: JamTap | null = null;
  private sincePickUpSec = notStarted;
  private inspectSec: number | null = null;
  /** How an inspect turns the gun, and how much of that shows: broken off, it fades. */
  private readonly inspectTurn: Transform = { x: 0, y: 0, z: 0, pitchRad: 0, yawRad: 0, rollRad: 0 };
  private inspectShare = 0;
  private aimWas = 0;
  /** A magazine check broken off half way, still to be finished. */
  private checkWas = 0;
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
    this.sinceRackSec = 0;
    this.jamTap = { sec: 0, reachSec, fromShare: this.pose.reloadClip.share, last };
    this.inspectSec = null;
  }

  /** What the hands were doing is broken off. */
  interrupted(): void {
    this.jamTap = null;
  }

  /** The knife was swung. */
  swung(): void {
    this.sinceSwingSec = 0;
    this.inspectSec = null;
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
      if (this.weapon === 'knife') this.swung();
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
    this.sinceSwingSec += motionDtSec;
    this.sinceRackSec += motionDtSec;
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
    const rifle = gun === 'rifle';
    const draw = rifle ? 1 : easeOutBack(clamp01(drawProgress), config.drawOvershoot); // the rifle comes up with its clip

    // Base pose: draw, kick, sprint.
    pose.x = sprint * (rifle ? config.rifleSprintOffsetXM : config.sprintOffsetXM);
    pose.y = sprint * (rifle ? config.rifleSprintOffsetYM : config.sprintOffsetYM) - config.drawLowerM * (1 - draw);
    pose.z = this.kickBack.value + sprint * (rifle ? config.rifleSprintOffsetZM : config.sprintOffsetZM);
    pose.pitchRad = this.kickUp.value + sprint * (rifle ? config.rifleSprintPitchRad : config.sprintPitchRad) + config.drawTiltRad * (1 - draw);
    pose.yawRad = sprint * (rifle ? config.rifleSprintYawRad : config.sprintYawRad);
    pose.rollRad = sprint * (rifle ? config.rifleSprintRollRad : config.sprintRollRad);
    pose.handX = pose.handY = pose.handZ = pose.magY = 0;
    pose.magX = pose.magZ = pose.magPitchRad = pose.magRollRad = 0;
    pose.magVisible = true;
    const breakOff = dtSec / handling.breakOffSec;
    if (rifle) this.handleRifle(pose, input, drawProgress, hideProgress, breakOff);
    if (reloadProgress !== null || checkProgress !== null) this.jamTap = null;
    this.followReloadClip(pose, input, reloadProgress, rackShare, checkProgress, dtSec);
    if (rifle) this.checkWas = 0; // its check is a clip, broken off like the reload
    else if (checkProgress !== null) this.checkWas = checkProgress;
    else if (this.checkWas > 0) {
      this.checkWas += (this.checkWas < checkBarelyBegun ? -1 : 1) * brokenCheckPerSec * dtSec;
      if (this.checkWas > 0 && this.checkWas < 1) checkProgress = this.checkWas;
      else this.checkWas = 0;
    }

    this.addBobAndSway(dtSec, input, pose);
    this.movement.update(dtSec, input);
    pose.fireSec = this.sinceShotSec + rifleShortClips.fireFromSec;
    pose.lastShare = 1 - smooth(clamp01(this.sinceShotSec / rifleShortClips.fireBlendSec));
    pose.interactSec = this.sincePickUpSec + rifleShortClips.interactFromSec;

    // The slide or bolt: cycles on a shot, and stays locked back when the gun is empty.
    const slideTravelM = gun === null ? 0 : gun === 'rifle' ? config.rifleBoltBackM : config.pistolSlideBackM;
    pose.slideZ = gun === 'rifle' && !lockedOpen ? 0 : this.slideOffset(slideTravelM, lockedOpen); // the rifle's fire clip cycles its bolt
    pose.stuckCasing = gun !== null && (input.jammed ?? false);
    if (pose.stuckCasing) pose.slideZ = slideTravelM * config.jammedSlideShare;
    if (gun === 'pistol') {
      // Each tap that clears a jam: the off hand reaches back and the slide or bolt is pulled and let go, fast.
      const rack = this.sinceRackSec / Math.max(config.rackTapSec, 0.01);
      if (rack < 1) {
        const bump = Math.sin(Math.PI * rack);
        pose.slideZ = Math.max(pose.slideZ, slideTravelM * bump);
        pose.handZ = rackReachM[gun] * bump;
        pose.handY = 0.02 * bump;
      }
    }

    if (gun !== null && reloadProgress !== null) {
      // A reload with an empty chamber ends with a rack: the first part is the magazine swap, the last part the rack.
      const swapEnd = 1 - rackShare;
      const swap = swapEnd > 0 ? clamp01(reloadProgress / swapEnd) : 1;
      reloadShape.handReachM = magazineReachM[gun];
      reloadShape.magDropM = config.magDropM;
      reloadShape.handDipM = config.handDipM;
      if (gun === 'rifle') {
        if (rackShare > 0 && pose.reloadClip.timeSec >= rifleReloadClip.handleReleasedSec) pose.slideZ = 0; // no longer locked back: the clip lets the bolt go
      } else {
        reloadPose(swap, reloadShape, this.swap);
        this.holdMagazine(pose, this.swap);
        pose.pitchRad += this.swap.tilt * config.reloadTiltRad;
        pose.rollRad += this.swap.tilt * config.reloadTiltRad;
      }
      if (gun === 'pistol' && rackShare > 0 && reloadProgress >= swapEnd) {
        rackPose(clamp01((reloadProgress - swapEnd) / rackShare), rackReachM[gun], this.rack);
        pose.handY = this.rack.handY;
        pose.handZ = this.rack.handZ;
        pose.slideZ = slideTravelM * this.rack.slideShare;
      }
    } else if (gun === 'pistol' && checkProgress !== null) {
      const shape = this.checkShape;
      shape.handReachM = magazineReachM[gun];
      shape.magPullM = config.checkMagPullM;
      shape.liftUpM = config.checkLiftUpM;
      shape.liftSideM = config.checkLiftSideM;
      shape.liftTowardM = config.checkLiftTowardM;
      shape.magTiltRad = config.checkMagTiltRad;
      shape.magRollRad = config.checkMagRollRad;
      checkPose(checkProgress, shape, this.check);
      this.holdMagazine(pose, this.check);
      pose.rollRad += this.check.tilt * config.checkRollRad;
    }
    if (isKnife) this.flipKnife(pose);
    else this.turnGunOver(pose, rifle, slideTravelM, breakOff);

    // The grenade throw: up with the pin pulled, back, forward through the release, away.
    if (input.weapon === 'grenade') {
      const releaseShare = input.throwReleaseShare ?? 0.5;
      if (this.throwKeys.releaseShare !== releaseShare) this.throwKeys = { releaseShare, keys: grenadeThrowKeys(releaseShare) };
      sampleKeys(this.throwKeys.keys, clamp01(input.throwProgress ?? 0), this.keyed);
      this.addTransform(pose, this.keyed);
    }

    // The knife swing: wind back, slash across, recover.
    if (isKnife) {
      const swing = this.sinceSwingSec / Math.max(config.knifeSlashSec, 0.01);
      if (swing < 1) {
        sampleKeys(knifeSlashKeys, swing, this.keyed);
        this.addTransform(pose, this.keyed);
      }
    }
  }

  /** The rifle's reload clip and what uses parts of it: the magazine check and clearing a jam. */
  private followReloadClip(pose: Pose, input: AnimatorInput, reloadProgress: number | null, rackShare: number, checkProgress: number | null, dtSec: number): void {
    const clip = pose.reloadClip;
    pose.newMagazine = false;
    if (input.weapon !== 'rifle') {
      this.jamTap = null;
      clip.share = clip.lift = 0;
      return;
    }
    const tap = this.jamTap;
    if (tap && (input.sprinting || input.drawProgress < 1 || (tap.last && (input.aimProgress ?? 0) > 0))) this.jamTap = null; // the gun is ready: aiming comes first
    if (reloadProgress !== null) {
      reloadClipPose(reloadProgress, rackShare, clip);
      pose.newMagazine = clip.timeSec >= rifleReloadClip.newMagazineSec;
    } else if (checkProgress !== null) {
      checkClipPose(checkProgress, clip);
    } else if (this.jamTap) {
      this.jamTap.sec += dtSec;
      jamClipPose(this.jamTap, clip);
      if (clip.share === 0 && this.jamTap.sec > this.jamTap.reachSec) this.jamTap = null; // back on the hold
    } else if (this.inspectSec !== null) {
      inspectClipPose(this.inspectSec, clip);
    } else {
      // Over, or broken off: the pose is given back.
      const breakOff = dtSec / (clip.lift > 0 ? rifleCheckClip.breakOffSec : handling.breakOffSec);
      clip.share = Math.max(clip.share - breakOff, 0);
      clip.lift = Math.max(clip.lift - breakOff, 0);
    }
  }

  /** Where the rifle's aim, draw and hide clips are. */
  private handleRifle(pose: Pose, input: AnimatorInput, drawProgress: number, hideProgress: number | null, breakOff: number): void {
    // Going to the eye and leaving it are two clips; turned back half way, one gives way to the other at the same height.
    const aim = input.aimProgress ?? input.aimBlend ?? 0;
    if (aim !== this.aimWas) pose.aimOutShare = clamp01(pose.aimOutShare + (aim < this.aimWas ? breakOff : -breakOff));
    this.aimWas = aim;
    pose.aimInSec = handling.aimFromSec + aim * handling.aimLengthSec;
    pose.aimOutSec = handling.aimFromSec + (1 - aim) * handling.aimLengthSec;
    pose.aimShare = smooth(segment(aim, 0, aimTakesOver));

    pose.drawSec = drawProgress * handling.drawLengthSec;
    pose.drawShare = 1 - smooth(segment(pose.drawSec, handling.drawLengthSec - handling.breakOffSec, handling.drawLengthSec));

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
    if (input.weapon !== 'rifle') {
      // The rifle walks with its clips.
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
  private flipKnife(pose: Pose): void {
    if (this.inspectSec === null) return;
    const t = this.inspectSec / Math.max(config.inspectKnifeSec, 0.01);
    const lift = Math.sin(Math.PI * segment(t, 0.1, 0.9));
    pose.y += 0.04 * lift;
    pose.pitchRad += 4 * Math.PI * smooth(segment(t, 0.15, 0.85)) + 0.3 * lift;
  }

  /** A gun's inspect: turned over, then the chamber is checked (the rifle's by its clip). Broken off, the gun turns back. */
  private turnGunOver(pose: Pose, rifle: boolean, slideTravelM: number, breakOff: number): void {
    if (this.inspectSec === null) {
      this.inspectShare = Math.max(this.inspectShare - breakOff, 0);
    } else {
      this.inspectShare = 1;
      if (rifle) {
        sampleKeys(rifleInspectKeys, this.inspectSec, this.inspectTurn);
      } else {
        const t = this.inspectSec / Math.max(config.inspectGunSec, 0.01);
        sampleKeys(gunInspectKeys, t, this.inspectTurn);
        const check = inspectChamberCheck(t);
        pose.slideZ = Math.max(pose.slideZ, slideTravelM * check);
        pose.handZ = rackReachM.pistol * check;
      }
    }
    if (this.inspectShare > 0) this.addTransform(pose, this.inspectTurn, smooth(this.inspectShare));
  }

  /** The off hand and the magazine during a reload or a check. */
  private holdMagazine(pose: Pose, from: ReloadPose): void {
    pose.handX = from.handX;
    pose.handY = from.handY;
    pose.handZ = from.handZ;
    pose.magX = from.magX;
    pose.magY = from.magY;
    pose.magZ = from.magZ;
    pose.magPitchRad = from.magPitchRad;
    pose.magRollRad = from.magRollRad;
    pose.magVisible = from.magVisible;
  }

  private addTransform(pose: Pose, transform: Transform, share = 1): void {
    pose.x += transform.x * share;
    pose.y += transform.y * share;
    pose.z += transform.z * share;
    pose.pitchRad += transform.pitchRad * share;
    pose.yawRad += transform.yawRad * share;
    pose.rollRad += transform.rollRad * share;
  }

  /** The slide or bolt: quickly back, then forward, after each shot. Stays back when the gun is empty. */
  private slideOffset(travelM: number, lockedOpen: boolean): number {
    if (travelM === 0) return 0;
    const t = this.sinceShotSec;
    if (t < config.slideBackSec) return travelM * smooth(segment(t, 0, config.slideBackSec));
    if (lockedOpen) return travelM;
    return travelM * (1 - smooth(segment(t, config.slideBackSec, config.slideBackSec + config.slideForwardSec)));
  }

  /** Switching weapon starts from rest: no leftover kick from the other one. */
  private resetMotion(): void {
    this.kickBack.reset();
    this.kickUp.reset();
    this.swayYaw.reset();
    this.swayPitch.reset();
    this.sinceShotSec = notStarted;
    this.sinceSwingSec = notStarted;
    this.sinceRackSec = notStarted;
    this.sincePickUpSec = notStarted;
    this.aimWas = this.checkWas = 0;
    this.pose.aimOutShare = this.pose.hideShare = this.pose.reloadClip.share = 0;
    this.inspectSec = null;
    this.inspectShare = 0;
    this.preview = null;
  }
}
