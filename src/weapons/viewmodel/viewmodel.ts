import * as THREE from 'three';
import { rifleAimUpDeg, rifleCheckHeld } from '../../config/hands';
import { viewConfig } from '../../config/view';
import { viewmodelConfig as config } from '../../config/viewmodel';
import type { EventBus } from '../../core/events';
import type { GunId, WeaponEvents } from '../events';
import { ViewmodelAnimator, type AnimatorInput, type Pose, type PreviewKind } from './animator';
import type { ClipPlayer } from './clips';
import type { LoopName } from './movementClips';
import { buildModels, type RealHands, type ViewFiles, type ViewWeapon, type WeaponModel } from './models';

const nearM = 0.01;
const farM = 5;
const lightColours = { sky: 0xffffff, ground: 0x444a50 } as const;
// Since 5.6 the room's picture (src/level/lighting.ts) also lights the weapon, so these only lift it, enough to
// tell the dark rifle and gloves from the dim room (7c.1). The sun is on the left, the side of the gun the player sees.
const lightStrength = { sky: 1, sun: 2 } as const;
const sunPositionM = { x: -1, y: 2, z: 1.5 };

// The lifted magazine, seen from the eyes.
const heldTurn = new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(rifleCheckHeld.pitchDeg), THREE.MathUtils.degToRad(rifleCheckHeld.yawDeg), THREE.MathUtils.degToRad(rifleCheckHeld.rollDeg), 'YXZ'));
const heldPose = new THREE.Matrix4().compose(new THREE.Vector3(...rifleCheckHeld.atM), heldTurn, new THREE.Vector3(1, 1, 1));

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

  private readonly models: Record<ViewWeapon, WeaponModel>;
  private currentWeapon: ViewWeapon = 'rifle';
  private readonly magazinePoint = new THREE.Vector3();
  private readonly inHand = new THREE.Matrix4();
  private readonly held = new THREE.Matrix4();
  private readonly heldAt = new THREE.Vector3();
  private readonly heldTurn = new THREE.Quaternion();
  private readonly heldScale = new THREE.Vector3();
  private readonly animator = new ViewmodelAnimator();

  private wasInspecting = false;

  constructor(private readonly events: EventBus<WeaponEvents>, files: ViewFiles) {
    this.models = buildModels(files);
    this.scene.add(new THREE.HemisphereLight(lightColours.sky, lightColours.ground, lightStrength.sky));
    const sun = new THREE.DirectionalLight(0xffffff, lightStrength.sun);
    sun.position.set(sunPositionM.x, sunPositionM.y, sunPositionM.z);
    this.scene.add(sun);
    for (const model of Object.values(this.models)) {
      model.root.visible = false;
      this.scene.add(model.root);
    }
    events.on('weapon:fired', ({ weapon }) => this.animator.fired(weapon));
    events.on('weapon:swing', () => this.animator.swung());
    events.on('weapon:rack', ({ tap, taps, reachSec }) => this.animator.racked(reachSec, tap === taps));
    events.on('weapon:interrupted', () => this.animator.interrupted());
    events.on('player:step', () => this.animator.movement.stepped());
    events.on('pickup:taken', () => this.pickedUp());
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Where the HUD's floating magazine picture goes while checking, as a point from -1 to 1 on each axis (y up): beside the
   * magazine as it is lifted and tipped toward the camera. False for the knife and the grenade, which have no magazine.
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

    for (const [id, model] of Object.entries(this.models) as [ViewWeapon, WeaponModel][]) {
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
      model.mag.position.set(base.magX + pose.magX, base.magY + pose.magY, base.magZ + pose.magZ);
      model.mag.rotation.set(pose.magPitchRad, 0, pose.magRollRad);
      model.mag.visible = pose.magVisible;
    }
    if (model.slide) model.slide.position.z = base.slideZ + pose.slideZ;
    if (model.stuckCasing) model.stuckCasing.visible = pose.stuckCasing;
    // The grenade leaves the hand at the release; the empty hand follows through.
    if (model.held) model.held.visible = (input.throwProgress ?? 0) < (input.throwReleaseShare ?? 1);
    if (model.handOff) model.handOff.position.set(base.handOff.x + pose.handX, base.handOff.y + pose.handY, base.handOff.z + pose.handZ);

    if (model.real) this.placeRealHands(model, model.real, pose, input);

    // Tracers start where the muzzle really is this frame, and casings where the ejection port is.
    if (model.muzzle && model.ejection && (input.weapon === 'rifle' || input.weapon === 'pistol')) {
      this.scene.updateMatrixWorld();
      model.muzzle.getWorldPosition(this.muzzles[input.weapon]);
      model.ejection.getWorldPosition(this.ejectionPorts[input.weapon]);
    }
  }

  /** One of the fire clips, going over from where the shot before left it. */
  private addShot(clips: ClipPlayer, name: 'fire' | 'fireAim', strength: number, pose: Pose): void {
    if (pose.fireSec >= clips.lengthSec(name)) return;
    clips.add(name, pose.lastFireSec, strength * pose.lastShare);
    clips.add(name, pose.fireSec, strength * (1 - pose.lastShare));
  }

  /**
   * The rifle in Rook's real hands (7c.1b): the clips place the arms and the gun's parts, the gun follows the right hand,
   * and while the magazine is checked code lifts it to the eyes in the left hand.
   */
  private placeRealHands(model: WeaponModel, real: RealHands, pose: Pose, input: AnimatorInput): void {
    const { arms, gun, atEyes, clips, chargingHandle } = real;
    const { timeSec, share, nextSec, nextShare, lift } = pose.reloadClip;
    atEyes.rotation.x = THREE.MathUtils.degToRad(rifleAimUpDeg) * (input.aimBlend ?? 0);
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
    // Laid over whichever pose that is: breathing or walking, the shot, picking something up.
    for (const name of loopNames) {
      const lengthSec = arms.clips.lengthSec(name);
      arms.clips.add(name, name.startsWith('breathe') ? movement.breathSec % lengthSec : movement.strideShare * lengthSec, movement.shares[name]);
    }
    this.addShot(arms.clips, 'fire', 1 - aimBlend, pose);
    this.addShot(arms.clips, 'fireAim', aimBlend, pose);
    if (pose.interactSec < arms.clips.lengthSec('interact')) arms.clips.add('interact', pose.interactSec, 1);
    const { mag, slide, base } = model;
    chargingHandle.position.z = real.handleZ;
    if (slide) slide.position.z = base.slideZ;
    clips.mix('fire', pose.fireSec, 1);
    clips.mix('reload', timeSec, share);
    clips.mix('reload', nextSec, share * nextShare);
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
      this.held.copy(gun.matrixWorld).invert().multiply(atEyes.matrixWorld).multiply(heldPose).decompose(this.heldAt, this.heldTurn, this.heldScale);
      mag.position.lerp(this.heldAt, lift);
      mag.quaternion.slerp(this.heldTurn, lift);
      mag.updateMatrixWorld(true);
      arms.reach(real.onMagazine);
    }
  }
}
