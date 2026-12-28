import * as THREE from 'three';
import { aimUpDeg, breakOffSec, checkHeld, knifeClips, knifeGrip, knifeInspect, pistolHandArcM, pistolSlideGrip } from '../../config/hands';
import { viewConfig } from '../../config/view';
import { viewmodelConfig as config } from '../../config/viewmodel';
import { weaponFeel } from '../../config/weaponFeel';
import type { EventBus } from '../../core/events';
import type { GunId, WeaponEvents, WeaponId } from '../events';
import { ViewmodelAnimator, type AnimatorInput, type Pose, type PreviewKind } from './animator';
import { type Arms, handTurn } from './arms';
import type { ClipPlayer } from './clips';
import { LeftHand } from './leftHand';
import type { LoopName } from './movementClips';
import { MuzzleFlash } from './muzzleFlash';
import { buildModels, type KnifeHands, type RealHands, type ViewFiles, type WeaponModel } from './models';
import { segment, slashShare, smooth } from './timeline';
import type { HeadTurn } from './turn';

const nearM = 0.01;
const farM = 5;
const lightColours = { sky: 0xffffff, ground: 0x444a50 } as const;
// Since 5.6 the room's picture (src/level/lighting.ts) also lights the weapon, so these only lift it, enough to
// tell the dark rifle and gloves from the dim room (7c.1). The sun is on the left, the side of the gun the player sees.
const lightStrength = { sky: 1, sun: 2 } as const;
const sunPositionM = { x: -1, y: 2, z: 1.5 };

// The lifted magazine, seen from the eyes.
const heldPoseOf = ({ atM, pitchDeg, yawDeg, rollDeg }: (typeof checkHeld)[GunId]): THREE.Matrix4 => {
  const turn = new THREE.Euler(THREE.MathUtils.degToRad(pitchDeg), THREE.MathUtils.degToRad(yawDeg), THREE.MathUtils.degToRad(rollDeg), 'YXZ');
  return new THREE.Matrix4().compose(new THREE.Vector3(...atM), new THREE.Quaternion().setFromEuler(turn), new THREE.Vector3(1, 1, 1));
};
const heldPoses: Record<GunId, THREE.Matrix4> = { rifle: heldPoseOf(checkHeld.rifle), pistol: heldPoseOf(checkHeld.pistol) };
const handArc = new THREE.Vector3(...pistolHandArcM);
const slideGripTurn = handTurn(new THREE.Vector3(...pistolSlideGrip.fingers), new THREE.Vector3(...pistolSlideGrip.palm));

const thrownTurn = new THREE.Quaternion();
const thrownEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const tossTurn = new THREE.Quaternion();
const sideways = new THREE.Vector3(1, 0, 0);

const loopNames: readonly LoopName[] = ['breathe', 'breatheCrouch', 'breatheAim', 'walk', 'walkCrouch', 'walkAim', 'run'];

// The weapon in front of the player. It lives in its own scene, drawn after the world with the depth cleared and its own
// camera at a fixed field of view, so it never sinks into walls and does not grow when the view zooms in to aim.
// Positions here are therefore camera space: the camera sits at the origin looking down -z.
export class Viewmodel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(viewConfig.viewmodelFovDeg, 1, nearM, farM);
  /** Each gun's muzzle in camera space, kept up to date every frame, for the tracers. */
  readonly muzzles: Record<GunId, THREE.Vector3> = { rifle: new THREE.Vector3(), pistol: new THREE.Vector3() };
  /** Each gun's ejection port in camera space, kept up to date every frame, for the casings. */
  readonly ejectionPorts: Record<GunId, THREE.Vector3> = { rifle: new THREE.Vector3(), pistol: new THREE.Vector3() };

  private readonly models: Record<WeaponId, WeaponModel>;
  private currentWeapon: WeaponId = 'rifle';
  private readonly magazinePoint = new THREE.Vector3();
  private readonly inHand = new THREE.Matrix4();
  private readonly held = new THREE.Matrix4();
  private readonly heldAt = new THREE.Vector3();
  private readonly heldTurn = new THREE.Quaternion();
  private readonly heldScale = new THREE.Vector3();
  private readonly animator = new ViewmodelAnimator();
  private readonly leftHand: LeftHand;
  private readonly flash: MuzzleFlash;

  private wasInspecting = false;
  private readonly knifeRest = new THREE.Quaternion();

  constructor(private readonly events: EventBus<WeaponEvents>, files: ViewFiles) {
    this.models = buildModels(files);
    this.leftHand = new LeftHand(this.scene, files);
    this.knifeRest.copy(this.models.knife.knifeHands!.knife.quaternion);
    this.scene.add(new THREE.HemisphereLight(lightColours.sky, lightColours.ground, lightStrength.sky));
    const sun = new THREE.DirectionalLight(0xffffff, lightStrength.sun);
    sun.position.set(sunPositionM.x, sunPositionM.y, sunPositionM.z);
    this.scene.add(sun);
    this.flash = new MuzzleFlash(this.scene);
    for (const model of Object.values(this.models)) {
      model.root.visible = false;
      this.scene.add(model.root);
    }
    events.on('weapon:fired', ({ weapon }) => {
      this.animator.fired(weapon);
      if (weaponFeel.firing === 'new') this.flash.fired(weapon);
    });
    events.on('player:landed', ({ speedMps }) => this.animator.landed(speedMps));
    events.on('weapon:empty-click', () => this.animator.clicked());
    events.on('weapon:jam-click', () => this.animator.clicked());
    events.on('weapon:swing', ({ slash }) => this.animator.swung(slash));
    events.on('target:hit', ({ weapon }) => weapon === 'knife' && this.animator.knifeHit());
    events.on('weapon:rack', ({ tap, taps, reachSec }) => this.animator.racked(reachSec, tap === taps, tap));
    events.on('weapon:interrupted', () => this.animator.interrupted());
    events.on('player:step', () => this.animator.movement.stepped());
    events.on('pickup:taken', () => this.pickedUp());
  }

  /** Draws everything Rook can ever hold once, before the game starts: the first knife or heal must not stop the game for a moment. */
  warmUp(draw: () => void): void {
    const changed: { object: THREE.Object3D; visible: boolean; frustumCulled: boolean }[] = [];
    this.scene.traverse((object) => {
      const { visible, frustumCulled } = object;
      changed.push({ object, visible, frustumCulled });
      object.visible = true;
      object.frustumCulled = false;
    });
    draw();
    for (const { object, ...was } of changed) Object.assign(object, was);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Where the HUD's floating magazine picture goes while checking, as a point from -1 to 1 on each axis (y up): beside the
   * magazine as it is lifted and tipped toward the camera. False for the knife, which has none.
   */
  magazineScreen(out: { x: number; y: number }): boolean {
    const mag = this.models[this.currentWeapon].mag;
    if (!mag) return false;
    this.scene.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    mag.getWorldPosition(this.magazinePoint);
    this.magazinePoint.x += config.magPictureOffsetXM;
    this.magazinePoint.y += config.magPictureOffsetYM;
    this.magazinePoint.project(this.camera);
    out.x = this.magazinePoint.x;
    out.y = this.magazinePoint.y;
    return true;
  }

  get inspecting(): boolean {
    return this.animator.inspecting;
  }

  /** How the view goes along with the hands: added to the player's camera. */
  get headTurn(): Readonly<HeadTurn> {
    return this.animator.headTurn;
  }

  /** Rook picked up a prop, a grenade or a magazine. */
  pickedUp(): void {
    this.animator.pickedUp();
  }

  /** Hold F: inspect the weapon. Ignored if something else is going on. */
  inspect(): void {
    this.animator.inspect();
  }

  /** Dev panel: play one animation on its own. `durationSec` is how long a draw, reload or check preview takes. */
  preview(kind: PreviewKind, durationSec: number): void {
    this.animator.playPreview(kind, durationSec);
  }

  /** Once per screen frame. `input.aimBlend` is 0 at the hip and 1 fully aimed. */
  update(dtSec: number, input: AnimatorInput): void {
    const aimBlend = input.aimBlend ?? 0;
    this.animator.update(dtSec, input);
    if (this.wasInspecting && !this.animator.inspecting) this.events.emit('weapon:inspect-ended', undefined);
    this.wasInspecting = this.animator.inspecting;
    const pose = this.animator.pose;

    for (const [id, model] of Object.entries(this.models) as [WeaponId, WeaponModel][]) {
      model.root.visible = id === input.weapon;
    }
    this.currentWeapon = input.weapon;
    const model = this.models[input.weapon];
    const { rest, aimed, base } = model;

    model.root.position.set(
      rest.x + (aimed.x - rest.x) * aimBlend + pose.x,
      rest.y + (aimed.y - rest.y) * aimBlend + pose.y,
      rest.z + (aimed.z - rest.z) * aimBlend + pose.z,
    );
    model.root.rotation.set(rest.pitchRad + pose.pitchRad, rest.yawRad + pose.yawRad, rest.rollRad + pose.rollRad, 'YXZ');

    if (model.mag) {
      model.mag.position.set(base.magX, base.magY, base.magZ);
      model.mag.rotation.set(0, 0, 0);
    }
    if (model.slide) model.slide.position.z = base.slideZ + pose.slideZ;
    if (model.stuckCasing) model.stuckCasing.visible = pose.stuckCasing;
    if (model.round) model.round.visible = (input.chambered ?? false) && !pose.stuckCasing;

    if (model.knifeHands) {
      this.placeKnifeHands(model, model.knifeHands, pose);
      this.takeLeftHand(dtSec, model.knifeHands.arms, model, input);
    }
    // Tracers start where the muzzle really is this frame, and casings where the ejection port is.
    if (model.real && model.muzzle && model.ejection && (input.weapon === 'rifle' || input.weapon === 'pistol')) {
      this.placeRealHands(input.weapon, model, model.real, pose, input);
      this.takeLeftHand(dtSec, model.real.arms, model, input);
      this.scene.updateMatrixWorld();
      model.muzzle.getWorldPosition(this.muzzles[input.weapon]);
      model.ejection.getWorldPosition(this.ejectionPorts[input.weapon]);
    }
    this.flash.update(dtSec, this.muzzles, aimBlend, input.weapon);
  }

  /** Throwing a grenade, using a heal or holding a ledge, the left hand leaves the weapon (7c.6). */
  private takeLeftHand(dtSec: number, arms: Arms, { root }: WeaponModel, { throwSec = null, healSec = null, cookShare = 0, ledge = null }: AnimatorInput): void {
    this.leftHand.update(dtSec, arms, root, { throwSec, healSec, cookShare, ledge }, this.animator.movement);
  }

  /** The knife (7c.5): the clips move the palms, the knife goes with the right one, and Rook's arms follow them. */
  private placeKnifeHands(model: WeaponModel, { arms, clips, left, right, knife }: KnifeHands, pose: Pose): void {
    clips.mix('idle', this.animator.movement.breathSec % clips.lengthSec('idle'), 1);
    for (const slash of pose.slashes) if (Number.isFinite(slash.sec)) clips.mix(`slash${slash.index + 1}`, slash.sec, slashShare(slash));
    clips.mix('draw', pose.knifeDrawSec, 1 - smooth(segment(pose.knifeDrawSec, knifeClips.drawLengthSec - breakOffSec, knifeClips.drawLengthSec))); // last: a slash is put away with it
    const { x, y, z, pitchRad, yawRad, rollRad } = pose.knifeThrown;
    right.position.add(this.heldAt.set(x, y, z));
    right.quaternion.premultiply(thrownTurn.setFromEuler(thrownEuler.set(pitchRad, yawRad, rollRad)));
    arms.clips.mix('hold', 0, 1);
    arms.clips.mix('fist', 0, 1);
    arms.clips.mix('open', 0, pose.toss.openShare * knifeInspect.openHandShare);
    model.root.updateMatrixWorld(true);
    arms.reach(left, 'left');
    arms.reach(right, 'right');
    knife.position.set(...knifeGrip.atM);
    knife.position.z += pose.toss.outM;
    knife.position.add(this.heldAt.set(0, pose.toss.upM, 0).applyQuaternion(thrownTurn.copy(right.quaternion).invert())); // up in the picture, whichever way the hand is
    knife.quaternion.copy(this.knifeRest).multiply(tossTurn.setFromAxisAngle(sideways, pose.toss.turnRad));
  }

  /** One of the fire clips, going over from where the shot before left it. */
  private addShot(clips: ClipPlayer, name: 'fire' | 'fireAim', strength: number, pose: Pose): void {
    if (pose.fireSec >= clips.lengthSec(name)) return;
    clips.add(name, pose.lastFireSec, strength * pose.lastShare);
    clips.add(name, pose.fireSec, strength * (1 - pose.lastShare));
  }

  /**
   * A gun in Rook's real hands (7c.1b): the clips place the arms and the gun's parts, the gun follows the right hand,
   * and code moves the left hand on: to the eyes with a magazine being checked, or to the pistol's slide.
   */
  private placeRealHands(weapon: GunId, model: WeaponModel, real: RealHands, pose: Pose, input: AnimatorInput): void {
    const { arms, gun, atEyes, clips, chargingHandle } = real;
    const { timeSec, share, nextSec, nextShare, lift } = pose.reloadClip;
    atEyes.rotation.x = THREE.MathUtils.degToRad(aimUpDeg[weapon]) * (input.aimBlend ?? 0);
    const { movement } = this.animator;
    const aimBlend = input.aimBlend ?? 0;
    arms.clips.mix('hold', 0, 1);
    arms.clips.mix('crouch', 0, movement.crouch);
    arms.clips.mix('aimIn', pose.aimInSec, pose.aimShare);
    arms.clips.mix('aimOut', pose.aimOutSec, pose.aimShare * pose.aimOutShare);
    arms.clips.mix('reload', timeSec, share);
    arms.clips.mix('reload', nextSec, share * nextShare);
    arms.clips.mix('draw', pose.drawSec, pose.drawShare);
    arms.clips.mix('hide', pose.hideSec, pose.hideShare);
    const { actions } = this.animator;
    const own = weapon === 'pistol' ? actions.count : 0; // the P9's own clips
    for (let i = 0; i < own; i++) arms.clips.mix(actions.layers[i].clip, actions.layers[i].sec, actions.layers[i].share);
    // Laid over whichever pose that is: breathing or walking, the shot, picking something up.
    for (const name of loopNames) {
      const lengthSec = arms.clips.lengthSec(name);
      arms.clips.add(name, name.startsWith('breathe') ? movement.breathSec % lengthSec : movement.strideShare * lengthSec, movement.shares[name]);
    }
    this.addShot(arms.clips, 'fire', 1 - aimBlend, pose);
    this.addShot(arms.clips, 'fireAim', aimBlend, pose);
    if (pose.interactSec < arms.clips.lengthSec('interact')) arms.clips.add('interact', pose.interactSec, 1);
    const { mag, slide, hammer, base } = model;
    if (chargingHandle) chargingHandle.position.z = real.handleZ;
    if (slide) slide.position.z = base.slideZ;
    clips.mix('fire', pose.fireSec, 1);
    clips.mix('reload', timeSec, share);
    clips.mix('reload', nextSec, share * nextShare);
    if (weapon === 'pistol' && pose.emptyReload) clips.mix('slideHome', timeSec, share);
    if (hammer) hammer.rotation.set(pose.hammerRad, 0, 0);
    for (let i = 0; i < own; i++) clips.mix(actions.layers[i].clip, actions.layers[i].sec, actions.layers[i].share);
    if (hammer && pose.hammerHeld) hammer.rotation.set(pose.hammerRad, 0, 0);
    if (slide && pose.slideHeld) slide.position.z = base.slideZ;
    if (slide) slide.position.z = Math.max(slide.position.z, base.slideZ + pose.slideZ); // locked back when empty, or cycling

    // The new magazine is full; it takes the old one's place while both are out of the picture.
    const showing = pose.newMagazine ? real.rounds.length - 1 : Math.min(input.magazineRounds ?? Infinity, real.rounds.length - 1);
    real.rounds.forEach((version, rounds) => (version.visible = rounds === showing));

    model.root.updateMatrixWorld(true);
    this.inHand.copy(atEyes.matrixWorld).invert().multiply(arms.gunHand.matrixWorld).decompose(gun.position, gun.quaternion, gun.scale);
    gun.updateMatrixWorld(true);
    if (mag && lift > 0) {
      // The magazine is lifted from where the clip has it to the eyes, and the hand goes along, holding it as in the clip.
      arms.holdPart(mag, real.onMagazine);
      this.held.copy(gun.matrixWorld).invert().multiply(atEyes.matrixWorld).multiply(heldPoses[weapon]).decompose(this.heldAt, this.heldTurn, this.heldScale);
      mag.position.lerp(this.heldAt, lift);
      mag.quaternion.slerp(this.heldTurn, lift);
      mag.updateMatrixWorld(true);
      arms.reach(real.onMagazine);
    }
    if (pose.slideHand.share > 0) {
      const { onSlide } = real;
      arms.holdPart(gun, onSlide); // where the clip has the hand; from there it goes to the slide
      this.heldAt.set(...pistolSlideGrip.atM).z += pose.slideHandZ;
      const { share: there } = pose.slideHand;
      onSlide.position.lerp(this.heldAt, there).addScaledVector(handArc, 4 * there * (1 - there)); // in an arc, widest half way
      onSlide.quaternion.slerp(slideGripTurn, there);
      onSlide.updateMatrixWorld(true);
      arms.reach(onSlide);
    }
  }
}
