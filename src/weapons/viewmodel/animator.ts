import { aimFelt, checkCues, drawCues, healCues, hideCues, ledgeCues, pickUpFelt, pistolInspectCues, pistolJamCues, pistolReloadCues, pistolSlideHomeSec, reloadCues, rifleJamCues, slashCues, throwCues } from '../../config/head';
import { ownPistolClips, pistolDraw, pistolHammer, pistolJamSteps, pistolOwnInspect, pistolPutAway, pistolReloads } from '../../config/pistolClips';
import { breakOffSec, checkBreakOffSec, checkLengthsSec, gunJolts, handlingClips, knifeClips, knifeCatchJolt, knifeHitJolt, pistolPullTurn, reloadClips, rifleJamClip, shortClips } from '../../config/hands';
import { healAction, healJabSec, jabJolt, ledgeHand, ledgeJolt, ledgeWeapon, pinJolt, pinPulledSec, throwAction } from '../../config/leftHand';
import { viewmodelConfig as config } from '../../config/viewmodel';
import { emptyClickJolt, weaponFeel } from '../../config/weaponFeel';
import { inspectLengthSec } from '../checkTiming';
import type { BodyMotion } from '../../player/player';
import type { GunId, ReloadKind, WeaponId } from '../events';
import { type Action, ActionClips } from './actionClips';
import { Head } from './head';
import { Kick } from './kick';
import type { LedgeInView } from './leftHand';
import { MovementClips } from './movementClips';
import { Spring } from './spring';
import { type HeadTurn, type Jolt, Turn } from './turn';
import { Weight } from './weight';
import {
  type JamTap,
  clamp01,
  hammerDeg,
  inspectClipPose,
  inspectSlidePose,
  knifeInspectSteps,
  knifeTossPose,
  pistolInspectSteps,
  rifleInspectSteps,
  type ReloadClipPose,
  checkClipPose,
  jamClipPose,
  ownCheckAction,
  reloadClipPose,
  restingClip,
  segment,
  slidePullPose,
  type Slash,
  smooth,
  stepAt,
  type SlideHandPose,
  type TossPose,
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
  /** The knife tossed out of the hand in its inspect. */
  toss: TossPose;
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
  /** The P9's hammer: 0 is down. */
  hammerRad: number;
  /** The hammer stays where `hammerRad` has it, whatever a clip does with it; and so does the slide, closed. */
  hammerHeld: boolean;
  slideHeld: boolean;
}

/** What the game tells the animator each frame. The optional ones default to "nothing is happening". */
export interface AnimatorInput {
  weapon: WeaponId;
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
  /** Where a grenade throw or the use of a heal is, in the seconds of its action (config/leftHand.ts), or null. */
  throwSec?: number | null;
  healSec?: number | null;
  /** How much of the fuse has burned in the hand, 0 to 1. */
  cookShare?: number;
  /** Going over or up a ledge: the hand goes to its edge. Null if not, or if the hand has something else to do. */
  ledge?: LedgeInView | null;
  /** True when the gun is empty: the slide or bolt stays locked back. */
  lockedOpen?: boolean;
  /** True while the gun is jammed: the slide or bolt sits part way back with a casing stuck in the port. */
  jammed?: boolean;
  /** The P9 did not fire and its hammer is down. */
  hammerDown?: boolean;
  /** The magazine hits the side of the grip first in this reload (the P9). */
  reloadMissed?: boolean;
  sprinting: boolean;
  /** A round is in the chamber: it is seen when the slide or bolt is pulled back. */
  chambered?: boolean;
  /** Rounds in the magazine in the gun, not counting the chamber: the rifle's magazine shows its top ones. */
  magazineRounds?: number;
  /** 0 at the hip, 1 fully aimed. Walk bob and turning sway get smaller as it rises. */
  aimBlend?: number;
  /** The same before it is smoothed at both ends: the aim clips' own clock. */
  aimProgress?: number;
  /** Walking speed for the bob: 0 when still, in the air, sliding or climbing. */
  speedMps?: number;
  crouching?: boolean;
  /** How his body moves: the weapon trails behind it. */
  body?: Readonly<BodyMotion>;
  /** How far the view turned this frame, left and up are positive. For the turning sway. */
  lookYawRad?: number;
  lookPitchRad?: number;
}

export type PreviewKind = 'draw' | 'fire' | 'reload' | 'emptyReload' | 'check' | 'inspect';

const previewRackShare = 0.2; // how much of an "empty reload" preview is the rack
const inspectBusyAim = 0.05; // aiming even a little cancels an inspect
const bobSmoothingPerSec = 10; // how fast the bob fades in and out when starting or stopping
const notStarted = Infinity;
const standing: Readonly<BodyMotion> = { rightMps: 0, forwardMps: 0, fallMps: 0, sliding: false, leanShare: 0 };
const degToRad = (deg: number): number => (deg * Math.PI) / 180;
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
    knifeDrawSec: 0, slashes: [{ index: 0, sec: notStarted }, { index: 0, sec: notStarted }], toss: { upM: 0, outM: 0, turnRad: 0, openShare: 0 },
    knifeThrown: { x: 0, y: 0, z: 0, pitchRad: 0, yawRad: 0, rollRad: 0 },
    aimInSec: 0, aimOutSec: 0, aimShare: 0, aimOutShare: 0, drawSec: 0, drawShare: 0, hideSec: 0, hideShare: 0,
    hammerRad: 0, hammerHeld: false, slideHeld: false,
  };

  /** What shows of the P9's own clips. */
  readonly actions = new ActionClips();
  private readonly action: Action = { key: '', clip: '', sec: 0, lengthSec: 0 };
  /** The press of R that is being carried out on a jammed P9: which, and since when. */
  private jamStep: { index: number; sec: number } | null = null;

  /** Breathing, walking and running with a gun. */
  readonly movement = new MovementClips();

  /** A shot, as it is now, and as it was before (`weaponFeel`): both always run, so the switch works at any moment. */
  private readonly kick: Kick;
  /** What his own movement does to the weapon. */
  private readonly weight = new Weight();
  private readonly moved: Transform = { ...atRest };
  private readonly shot: Transform = { ...atRest };
  private readonly kickBack = new Spring(config.kickFrequencyHz, config.kickDampingRatio);
  private readonly kickUp = new Spring(config.kickFrequencyHz, config.kickDampingRatio);
  private readonly swayYaw = new Spring(config.swayFrequencyHz, config.swayDampingRatio);
  private readonly swayPitch = new Spring(config.swayFrequencyHz, config.swayDampingRatio);
  /** Where the last throw or heal was. */
  private leftHandSec = 0;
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
  /** The player's view goes along with all of it, a little. */
  private readonly head = new Head();
  private aimWas = 0;
  private aimBlend = 0;
  private sprintBlend = 0;
  private bobPhase = 0;
  private bobAmount = 0;
  private weapon: WeaponId = 'rifle';
  private preview: { kind: PreviewKind; timeSec: number; durationSec: number } | null = null;

  /** `random` decides how each shot differs: numbers from 0 to 1. */
  constructor(random: () => number = Math.random) {
    this.kick = new Kick(random);
  }

  /** He came down on his feet at `speedMps`. */
  landed(speedMps: number): void {
    this.weight.landed(speedMps);
  }

  /** The trigger was pulled and nothing left the gun. */
  clicked(): void {
    if (weaponFeel.firing === 'new') this.turn.jolt(emptyClickJolt);
  }

  /** A round left a gun: kick it back and cycle the slide or bolt. */
  fired(weapon: GunId): void {
    this.kick.fired(weapon, this.aimBlend);
    this.kickBack.impulse(weapon === 'rifle' ? config.rifleKickBackM : config.pistolKickBackM);
    this.kickUp.impulse(weapon === 'rifle' ? config.rifleKickUpRad : config.pistolKickUpRad);
    this.pose.lastFireSec = this.pose.fireSec;
    this.jamTap = this.jamStep = null;
    this.sinceShotSec = 0;
    this.inspectSec = null;
    this.actions.stop();
  }

  get headTurn(): Readonly<HeadTurn> {
    return this.head.offset;
  }

  /** Rook picked something up. */
  pickedUp(): void {
    this.head.hit(pickUpFelt);
    this.sincePickUpSec = 0;
  }

  /** One tap while clearing a jam: one pull of the slide or handle, which the hand may first have to reach; the P9: the next of its steps. */
  racked(reachSec = 0, last = false, tap = 1): void {
    if (this.weapon === 'pistol' && ownPistolClips) {
      this.jamStep = { index: tap - 1, sec: 0 };
      this.inspectSec = null;
      return;
    }
    this.jamTap = { sec: 0, reachSec, fromShare: this.weapon === 'pistol' ? this.pose.slideHand.share : this.pose.reloadClip.share, last };
    this.inspectSec = null;
  }

  /** What the hands were doing is broken off. */
  interrupted(): void {
    this.jamTap = this.jamStep = null;
    this.actions.stop();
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
    this.jolt(knifeHitJolt);
  }

  /** A hit that shakes what he holds, and that his head feels. */
  private jolt(jolt: Jolt): void {
    this.turn.jolt(jolt);
    this.head.hit(jolt);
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
      else this.fired(this.weapon);
    } else if (kind === 'inspect') {
      this.inspect();
    } else {
      this.preview = { kind, timeSec: 0, durationSec: Math.max(durationSec, 0.05) };
    }
  }

  update(dtSec: number, input: AnimatorInput): void {
    if (input.weapon !== this.weapon) this.resetMotion();
    this.weapon = input.weapon;
    this.aimBlend = input.aimBlend ?? 0;
    // Slow motion slows the motion we drive ourselves (kicks, previews, inspect); the real timers cannot be slowed.
    const motionDtSec = dtSec * config.slowMotionScale;
    const isKnife = input.weapon === 'knife';
    const gun: GunId | null = input.weapon === 'knife' ? null : input.weapon;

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
    const leftHand = this.leftHandAction(input);
    const busy =
      leftHand !== null || hideProgress !== null || reloadProgress !== null || checkProgress !== null || drawProgress < 1 || input.sprinting || (input.aimBlend ?? 0) > inspectBusyAim;
    if (this.inspectSec !== null) {
      this.inspectSec += motionDtSec;
      if (busy || this.inspectSec >= inspectLengthSec(input.weapon)) this.inspectSec = null;
    }

    const pose = this.pose;

    // Base pose: kick, sprint.
    pose.x = sprint * config.gunSprintOffsetXM;
    pose.y = sprint * config.gunSprintOffsetYM;
    const before = weaponFeel.firing === 'before';
    pose.z = (before ? this.kickBack.value : 0) + sprint * config.gunSprintOffsetZM;
    pose.pitchRad = (before ? this.kickUp.value : 0) + sprint * config.gunSprintPitchRad;
    pose.yawRad = sprint * config.gunSprintYawRad;
    pose.rollRad = sprint * config.gunSprintRollRad;
    this.shot.y = this.shot.z = this.shot.pitchRad = this.shot.yawRad = this.shot.rollRad = 0;
    this.kick.update(motionDtSec, this.aimBlend, this.shot);
    if (!before) for (const part of ['y', 'z', 'pitchRad', 'yawRad', 'rollRad'] as const) pose[part] += this.shot[part];
    const breakOff = dtSec / breakOffSec;
    if (gun) this.handleGun(gun, pose, input, drawProgress, hideProgress, breakOff);
    const own = gun === 'pistol' && ownPistolClips;
    if (own) this.followOwnClips(pose, input, { drawProgress, hideProgress, reloadProgress, rackShare, checkProgress, handTaken: leftHand !== null }, motionDtSec);
    else {
      if (reloadProgress !== null || checkProgress !== null || leftHand) this.jamTap = null;
      this.followReloadClip(pose, gun, input, reloadProgress, rackShare, checkProgress, dtSec);
    }

    this.addBobAndSway(dtSec, input, pose);
    Object.assign(this.moved, atRest);
    this.weight.update(motionDtSec, input.body ?? standing, this.aimBlend, this.moved);
    if (weaponFeel.movement === 'new') for (const part of ['x', 'y', 'z', 'pitchRad', 'yawRad', 'rollRad'] as const) pose[part] += this.moved[part];
    this.movement.update(dtSec, input);
    pose.fireSec = this.sinceShotSec + shortClips.fireFromSec;
    pose.lastShare = 1 - smooth(clamp01(this.sinceShotSec / shortClips.fireBlendSec));
    pose.interactSec = this.sincePickUpSec + shortClips.interactFromSec;

    // The slide or bolt: cycles on a shot, and stays locked back when the gun is empty.
    const slideTravelM = gun === null ? 0 : gun === 'rifle' ? config.rifleBoltBackM : config.pistolSlideBackM;
    pose.slideZ = lockedOpen ? this.lockedBack(slideTravelM) : 0; // on any other shot the fire clip moves it
    // No longer locked back: the reload clip lets it go.
    if (own) {
      if (this.actions.playing === 'empty' && this.actions.top!.sec >= pistolReloads.empty.slideHomeSec!) pose.slideZ = 0;
      const down = input.hammerDown ?? false;
      const drawnJammed = this.actions.playing === 'draw' && (input.jammed ?? false);
      pose.hammerRad = degToRad(down ? 0 : pose.slideZ > 0 ? pistolHammer.slideBackDeg : hammerDeg(this.sinceShotSec));
      pose.hammerHeld = pose.slideZ > 0 || drawnJammed || (down && this.actions.playing !== 'jam 1');
      pose.slideHeld = drawnJammed;
    } else if (gun !== null && reloadProgress !== null && rackShare > 0 && pose.reloadClip.timeSec >= reloadClips[gun].handleReleasedSec) pose.slideZ = 0;
    pose.stuckCasing = gun !== null && !own && (input.jammed ?? false);
    if (pose.stuckCasing) pose.slideZ = slideTravelM * config.jammedSlideShare;
    // The left hand goes to where the slide is and takes it along.
    const slideHand = pose.slideHand;
    pose.slideHandZ = Math.max(slideTravelM * slideHand.handBack, pose.slideZ);
    pose.slideZ = Math.max(slideTravelM * slideHand.slideBack, pose.slideZ);

    if (isKnife) {
      pose.knifeDrawSec = (hideProgress === null ? drawProgress : 1 - hideProgress) * knifeClips.drawLengthSec; // put away: the draw backwards
      for (const slash of pose.slashes) slash.sec += motionDtSec;
      const { index, sec } = pose.slashes[1];
      const { fromSec, windUp, thrown } = knifeClips.slashes[index];
      const cutSec = sec - fromSec - knifeClips.windUpSec;
      Object.assign(pose.knifeThrown, atRest);
      const { toss } = pose;
      if (this.inspectSec !== null) {
        const wasUpM = toss.upM;
        knifeTossPose(this.inspectSec, toss);
        if (wasUpM > 0 && toss.upM === 0) this.jolt(knifeCatchJolt);
      } else {
        // Broken off in the air: it is back in the hand at once, but does not jump there.
        const left = Math.max(1 - motionDtSec / breakOffSec, 0);
        toss.openShare *= left;
        toss.upM *= left;
        toss.outM *= left;
        toss.turnRad = toss.turnRad > Math.PI ? 2 * Math.PI - (2 * Math.PI - toss.turnRad) * left : toss.turnRad * left;
      }
      const cut = leftHand ? leftHand.turn : hideProgress !== null ? null : cutSec < 0 ? windUp : cutSec < knifeClips.thrownSec ? thrown : null;
      this.turn.update(motionDtSec, this.inspectSec !== null ? stepAt(knifeInspectSteps, this.inspectSec) : cut, pose.knifeThrown);
    }
    else if (gun !== null) {
      const target = leftHand ? leftHand.turn : own ? null : this.inspectSec !== null ? stepAt(gun === 'rifle' ? rifleInspectSteps : pistolInspectSteps, this.inspectSec) : this.jamTap && slideHand.busy ? pistolPullTurn : null;
      this.turn.update(motionDtSec, target, pose);
    }

    this.moveHead(input, pose, drawProgress, hideProgress, reloadProgress, checkProgress);
    this.head.update(motionDtSec, this.movement);
  }

  /** The left hand throws a grenade, uses a heal or holds a ledge (7c.6): where the weapon goes meanwhile. The hits shake it. */
  private leftHandAction({ weapon, throwSec = null, healSec = null, ledge = null }: AnimatorInput): { turn: Transform | null } | null {
    const sec = throwSec ?? healSec ?? ledge?.sec ?? null;
    if (sec === null) {
      this.leftHandSec = 0;
      return null;
    }
    const [hitSec, jolt] = throwSec !== null ? [pinPulledSec, pinJolt] : healSec !== null ? [healJabSec, jabJolt] : [ledgeHand.reachSec, ledgeJolt];
    if (this.leftHandSec < hitSec && sec >= hitSec) this.turn.jolt(jolt);
    this.leftHandSec = sec;
    if (throwSec === null && healSec === null && ledge) return { turn: ledge.leftSec > ledgeHand.backSec ? ledgeWeapon[ledge.kind][weapon] : null };
    return { turn: stepAt((throwSec !== null ? throwAction : healAction).weapon[weapon], sec) };
  }

  /** The P9's own clips (decision 348): what the rules are doing, or the end of what they did, until Rook does something else. */
  private followOwnClips(
    pose: Pose,
    input: AnimatorInput,
    { drawProgress, hideProgress, reloadProgress, rackShare, checkProgress, handTaken }: { drawProgress: number; hideProgress: number | null; reloadProgress: number | null; rackShare: number; checkProgress: number | null; handTaken: boolean },
    dtSec: number,
  ): void {
    const { actions, action } = this;
    if (this.jamStep) {
      this.jamStep.sec += dtSec;
      const cleared = !(input.jammed ?? false) && this.jamStep.sec >= pistolJamSteps[this.jamStep.index].readySec;
      if (handTaken || input.sprinting || hideProgress !== null || drawProgress < 1 || reloadProgress !== null || checkProgress !== null || (cleared && (input.aimProgress ?? 0) > 0)) this.jamStep = null;
      else if (this.jamStep.sec >= pistolJamSteps[this.jamStep.index].lengthSec) this.jamStep = null;
    }
    const set = (key: string, clip: string, sec: number, lengthSec: number): Action => Object.assign(action, { key, clip, sec, lengthSec });
    let wanted: Action | null = null;
    if (hideProgress !== null) wanted = set('hide', pistolPutAway.clip, hideProgress * pistolPutAway.lengthSec, Infinity);
    else if (drawProgress < 1) wanted = set('draw', pistolDraw.clip, drawProgress * pistolDraw.readySec, pistolDraw.lengthSec);
    else if (reloadProgress !== null) {
      const kind: ReloadKind = rackShare > 0 ? 'empty' : input.reloadMissed ? 'miss' : 'quick';
      wanted = set(kind, pistolReloads[kind].clip, reloadProgress * pistolReloads[kind].readySec, pistolReloads[kind].lengthSec);
    } else if (checkProgress !== null) wanted = ownCheckAction(checkProgress * checkLengthsSec.pistol, action);
    else if (this.jamStep) wanted = set(`jam ${this.jamStep.index + 1}`, pistolJamSteps[this.jamStep.index].clip, this.jamStep.sec, pistolJamSteps[this.jamStep.index].lengthSec);
    else if (this.inspectSec !== null) wanted = set('inspect', pistolOwnInspect.clip, this.inspectSec, pistolOwnInspect.lengthSec);
    // The end of a clip is only the hands settling: anything else he does comes first. An inspect, or a hide taken back, has no such end.
    const { playing } = actions;
    if (!wanted && (handTaken || input.sprinting || (input.aimProgress ?? 0) > 0 || playing === 'hide' || playing === 'check out' || playing === 'check in' || (playing === 'inspect' && actions.top!.sec < pistolOwnInspect.lengthSec - 0.05))) actions.stop();
    actions.update(dtSec, wanted, Math.max(this.movement.crouch, pose.aimShare));
    pose.drawShare = pose.hideShare = pose.reloadClip.share = pose.reloadClip.lift = 0;
    pose.emptyReload = playing === 'empty';
    const reload = reloadProgress === null ? null : pistolReloads[rackShare > 0 ? 'empty' : input.reloadMissed ? 'miss' : 'quick'];
    pose.newMagazine = reload !== null && action.sec >= reload.newMagazineSec;
  }

  /** The view goes along with whatever the hands are doing. */
  private moveHead({ weapon, throwSec, healSec, ledge }: AnimatorInput, pose: Pose, drawProgress: number, hideProgress: number | null, reloadProgress: number | null, checkProgress: number | null): void {
    const { head } = this;
    const slash = pose.slashes[1];
    if ((throwSec ?? null) !== null) head.play(throwCues, throwSec!);
    else if ((healSec ?? null) !== null) head.play(healCues, healSec!);
    else if (ledge) head.play(ledgeCues[ledge.kind], ledge.sec);
    else if (hideProgress !== null) head.play(hideCues, hideProgress);
    else if (drawProgress < 1) head.play(drawCues[weapon], drawProgress * (weapon === 'knife' ? knifeClips : handlingClips[weapon]).drawLengthSec);
    else if (weapon === 'knife') {
      if (this.inspectSec !== null) head.follow(stepAt(knifeInspectSteps, this.inspectSec));
      else if (Number.isFinite(slash.sec)) head.play(slashCues[slash.index], slash.sec - knifeClips.slashes[slash.index].fromSec);
      else head.follow(null);
    } else if (weapon === 'pistol' && ownPistolClips) {
      const { playing, top } = this.actions;
      if (checkProgress !== null) head.play(checkCues.pistol, checkProgress * checkLengthsSec.pistol);
      else if (playing === 'quick' || playing === 'miss' || playing === 'empty') head.play(pistolReloadCues[playing], top!.sec);
      else if (this.jamStep) head.play(pistolJamCues[this.jamStep.index], this.jamStep.sec);
      else if (this.inspectSec !== null) head.play(pistolInspectCues, this.inspectSec);
      else head.follow(null);
    } else if (reloadProgress !== null) head.play(reloadCues[weapon], pose.reloadClip.timeSec);
    else if (checkProgress !== null) head.play(checkCues[weapon], checkProgress * checkLengthsSec[weapon]);
    else if (this.inspectSec !== null) head.follow(stepAt(weapon === 'rifle' ? rifleInspectSteps : pistolInspectSteps, this.inspectSec));
    else if (this.jamTap && weapon === 'rifle') head.play(rifleJamCues, 0);
    else head.follow(this.jamTap && pose.slideHand.busy ? pistolPullTurn : null);
  }

  /** The gun's reload clip, and what uses parts of it: the magazine check; with the rifle also clearing a jam and the inspect. */
  private followReloadClip(pose: Pose, gun: GunId | null, input: AnimatorInput, reloadProgress: number | null, rackShare: number, checkProgress: number | null, dtSec: number): void {
    const clip = pose.reloadClip;
    const wasSec = clip.timeSec;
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
      inspectClipPose(this.inspectSec, clip);
    } else {
      // Over, or broken off: the pose is given back.
      const breakOff = dtSec / (clip.lift > 0 ? checkBreakOffSec : breakOffSec);
      clip.share = Math.max(clip.share - breakOff, 0);
      clip.lift = Math.max(clip.lift - breakOff, 0);
    }
    // The handle and the slide hit: the head feels it in every action, the gun is shaken in an inspect (the clips have it for the others).
    const reached = (sec: number): boolean => wasSec < sec && clip.timeSec >= sec;
    const hit = (jolt: Jolt): void => (this.inspectSec !== null ? this.jolt(jolt) : this.head.hit(jolt));
    if (rifle && reached(rifleJamClip.pullFromSec)) hit(gunJolts.grab);
    if (rifle && reached(rifleJamClip.pulledSec)) hit(gunJolts.stop);
    if (rifle && reached(rifleJamClip.homeSec)) hit(gunJolts.home);
    if (gun === 'pistol' && pose.emptyReload && reached(pistolSlideHomeSec)) hit(gunJolts.home);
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
    if (share < 1 && hand.share === 1) this.jolt(gunJolts.grab);
    if (handBack < 1 && hand.handBack >= 1) this.jolt(gunJolts.stop);
    if (slideBack > 0 && hand.slideBack === 0) this.jolt(gunJolts.home);
  }

  /** Where the gun's aim, draw and hide clips are. */
  private handleGun(gun: GunId, pose: Pose, input: AnimatorInput, drawProgress: number, hideProgress: number | null, breakOff: number): void {
    const handling = handlingClips[gun];
    // Going to the eye and leaving it are two clips; turned back half way, one gives way to the other at the same height.
    const aim = input.aimProgress ?? input.aimBlend ?? 0;
    if (aim !== this.aimWas && (this.aimWas === 0 || this.aimWas === 1)) this.head.hit(aimFelt);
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
    if (input.weapon === 'knife') {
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

  /** The slide or bolt goes back with the last shot and stays there. */
  private lockedBack(travelM: number): number {
    return travelM * smooth(segment(this.sinceShotSec, 0, config.slideBackSec));
  }

  /** Switching weapon starts from rest: no leftover kick from the other one. */
  private resetMotion(): void {
    this.kick.reset();
    this.kickBack.reset();
    this.kickUp.reset();
    this.swayYaw.reset();
    this.swayPitch.reset();
    this.sinceShotSec = notStarted;
    for (const slash of this.pose.slashes) slash.sec = notStarted;
    Object.assign(this.pose.toss, { upM: 0, outM: 0, turnRad: 0, openShare: 0 });
    this.sincePickUpSec = notStarted;
    this.aimWas = 0;
    this.pose.aimOutShare = this.pose.slideHand.share = this.pose.slideHand.slideBack = this.pose.hideShare = this.pose.reloadClip.share = 0;
    this.inspectSec = null;
    this.jamStep = null;
    this.actions.reset();
    this.turn.reset();
    this.preview = null;
  }
}
