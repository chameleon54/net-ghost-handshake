import * as THREE from 'three';
import { inputConfig } from '../config/input';
import { healthConfig } from '../config/health';
import { playerConfig } from '../config/player';
import type { Input } from '../core/input';
import type { Contact, LevelCollision } from '../level/collision';
import { fallSlowSec } from './fall';
import { HeadPlacer } from './head';
import { easeToward, limitLean, rollForLean, wantedLean } from './lean';
import { LedgeProbe, Mantle, type Spot } from './mantle';
import { accelerate, steerToward, wishDirection, type Vec2 } from './movement';
import { StanceMachine, type Stance } from './stance';

// Read from the config each time, so the debug panel can change them while the game runs.
function capsuleHeightFor(stance: Stance): number {
  return stance === 'standing' ? playerConfig.heightM : stance === 'crouching' ? playerConfig.crouchHeightM : playerConfig.slideHeightM;
}

function eyeHeightFor(stance: Stance): number {
  return stance === 'standing' ? playerConfig.eyeHeightM : stance === 'crouching' ? playerConfig.crouchEyeHeightM : playerConfig.slideEyeHeightM;
}

/** How Rook's body moves, as he sees it: sideways and ahead along his view, down through the air, and how far he leans (-1 left, 1 right). */
export interface BodyMotion {
  rightMps: number;
  forwardMps: number;
  fallMps: number;
  sliding: boolean;
  leanShare: number;
}

// The player: position, walking, stance, climbing, looking and the camera. Movement runs on the fixed update;
// looking runs every screen frame so turning feels immediate.
export class Player {
  /** Feet position. */
  readonly position = new THREE.Vector3(playerConfig.startXM, 0, playerConfig.startZM);
  readonly stance = new StanceMachine();
  readonly mantle = new Mantle();

  /** Share of normal walking speed, set by aiming down sights. Does not affect slides, climbs or vaults. */
  speedScale = 1;

  /** True when standing on the floor or on something. */
  grounded = true;

  /** Set by the game while the hands are busy (using a heal): no sprinting and no climbing or vaulting. */
  handsBusy = false;

  /** Called when the player lands after being in the air, with the downward speed. The game uses it for fall damage. */
  onLanded: (speedMps: number) => void = () => {};

  /** Seconds of slowed walking left after a hard landing. */
  private slowLeftSec = 0;

  private readonly previousPosition = this.position.clone();
  /** Where he was before a ground-snap try, to go back to if there is no ground near below. */
  private readonly snapFrom = new THREE.Vector3();
  private readonly velocity: Vec2 = { x: 0, z: 0 };
  private velocityYMps = 0;
  private readonly wish: Vec2 = { x: 0, z: 0 };
  private readonly slideDirection: Vec2 = { x: 0, z: -1 };
  private readonly mouseMove = { x: 0, y: 0 };
  private readonly mantleSpot: Spot = { x: 0, y: 0, z: 0 };
  private yawRad = playerConfig.startYawRad;
  private pitchRad = 0;
  private eyeHeightM: number = playerConfig.eyeHeightM;
  private previousEyeHeightM: number = playerConfig.eyeHeightM;
  /** Sideways camera shift from leaning: positive is right. Only the head moves; the body stays put. */
  private leanOffsetM = 0;
  private previousLeanOffsetM = 0;
  private readonly head: HeadPlacer;
  private readonly ledges: LedgeProbe;
  private readonly headPosition = new THREE.Vector3();
  private readonly leanOrigin = new THREE.Vector3();
  private readonly leanDirection = new THREE.Vector3();

  /** Where it starts and restarts: the room's start spot, or the one in the config (the old test room's). */
  private readonly start: { readonly xM: number; readonly zM: number; readonly yawRad: number };

  constructor(
    private readonly collision: LevelCollision,
    start?: { readonly xM: number; readonly zM: number; readonly yawRad: number },
  ) {
    this.head = new HeadPlacer(collision);
    this.ledges = new LedgeProbe(collision);
    this.start = start ?? { xM: playerConfig.startXM, zM: playerConfig.startZM, yawRad: playerConfig.startYawRad };
    this.position.set(this.start.xM, 0, this.start.zM);
    this.previousPosition.copy(this.position);
    this.yawRad = this.start.yawRad;
  }

  get isSprinting(): boolean {
    return this.stance.sprinting && !this.mantle.active;
  }

  /** Real horizontal speed after walls, for the debug readouts. */
  get speedMps(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  /** How his body moves as he sees it, for the weapon in his hands. */
  motion(out: BodyMotion): BodyMotion {
    const sin = Math.sin(this.yawRad);
    const cos = Math.cos(this.yawRad);
    out.rightMps = this.velocity.x * cos - this.velocity.z * sin;
    out.forwardMps = -this.velocity.x * sin - this.velocity.z * cos;
    out.fallMps = this.grounded ? 0 : Math.max(-this.velocityYMps, 0);
    out.sliding = this.stance.stance === 'sliding';
    out.leanShare = this.leanOffsetM / playerConfig.leanDistanceM;
    return out;
  }

  /** Height of the capsule in the current stance, for the debug capsule. */
  get capsuleHeightM(): number {
    return capsuleHeightFor(this.stance.stance);
  }

  /** Height of the eyes above the feet right now (it eases when the stance changes), for the debug capsule. */
  get eyeHeightNowM(): number {
    return this.eyeHeightM;
  }

  /** True while a hard landing still slows walking and forbids sprinting. */
  get slowed(): boolean {
    return this.slowLeftSec > 0;
  }

  /** Back to the start spot, standing still, looking the starting way (instant restart). */
  respawn(): void {
    this.position.set(this.start.xM, 0, this.start.zM);
    this.previousPosition.copy(this.position);
    this.velocity.x = 0;
    this.velocity.z = 0;
    this.velocityYMps = 0;
    this.grounded = true;
    this.slowLeftSec = 0;
    this.stance.reset();
    this.mantle.cancel();
    this.yawRad = this.start.yawRad;
    this.pitchRad = 0;
    this.eyeHeightM = this.previousEyeHeightM = playerConfig.eyeHeightM;
    this.leanOffsetM = this.previousLeanOffsetM = 0;
  }

  /** One fixed-rate update: read the keys, pick a stance, move, fall, climb, get pushed out of walls. */
  fixedUpdate(dtSec: number, input: Input): void {
    this.slowLeftSec = Math.max(this.slowLeftSec - dtSec, 0);
    this.previousPosition.copy(this.position);
    this.previousEyeHeightM = this.eyeHeightM;
    this.previousLeanOffsetM = this.leanOffsetM;

    // Always consume presses, so a tap that did nothing is not remembered for later.
    const spacePressed = input.consumePress('Space');
    if (spacePressed && this.grounded && !this.handsBusy && !this.mantle.active && this.stance.stance !== 'sliding') this.tryStartMantle();
    const crouchPressed = !this.mantle.active && input.consumePress('KeyC'); // pressed in a climb or a vault, it counts once he is over

    if (this.mantle.active) {
      this.updateMantle(dtSec, input);
    } else {
      this.updateWalking(dtSec, input, crouchPressed);
    }

    // The camera eases toward the stance's eye height instead of snapping, so crouching looks smooth.
    const ease = 1 - Math.exp(-dtSec / playerConfig.eyeSmoothingTimeSec);
    this.eyeHeightM += (eyeHeightFor(this.stance.stance) - this.eyeHeightM) * ease;

    this.updateLean(dtSec, input);
  }

  /**
   * He was on the ground and has just left it without jumping (Rook cannot jump): if ground is within `groundSnapM` below,
   * he is put down on it (walking down a ramp); if not, he is where he was and falls (a ledge). Returns the contact to use.
   */
  private snapToGround(contact: Contact): Contact {
    const down = contact.down;
    this.snapFrom.copy(this.position);
    this.position.y = Math.max(this.position.y - playerConfig.groundSnapM, 0);
    const probe = this.collision.pushOut(this.position, playerConfig.capsuleRadiusM, capsuleHeightFor(this.stance.stance), playerConfig.collisionIterations, true);
    if (probe.up || this.position.y <= 0) {
      this.velocityYMps = 0;
      return probe;
    }
    this.position.copy(this.snapFrom); // nothing near below: a real drop
    probe.up = false;
    probe.down = down;
    return probe;
  }

  private updateWalking(dtSec: number, input: Input, crouchPressed: boolean): void {
    const forward = (input.isKeyDown('KeyW') ? 1 : 0) - (input.isKeyDown('KeyS') ? 1 : 0);
    const right = (input.isKeyDown('KeyD') ? 1 : 0) - (input.isKeyDown('KeyA') ? 1 : 0);
    wishDirection(forward, right, this.yawRad, this.wish);

    // Standing up needs room. Only asked when not already standing.
    const canStand =
      this.stance.stance === 'standing' ||
      !this.collision.overlapsCapsule(this.position, playerConfig.capsuleRadiusM, playerConfig.heightM, playerConfig.clearanceToleranceM);

    // this.velocity still holds last update's real movement, after walls.
    this.stance.update(
      {
        crouchPressed,
        sprintHeld: !this.slowed && !this.handsBusy && (input.isKeyDown('ShiftLeft') || input.isKeyDown('ShiftRight')),
        forwardInput: forward,
        canStand,
      },
      dtSec,
      Math.hypot(this.velocity.x, this.velocity.z),
    );

    if (this.stance.slideStarted) {
      const speed = Math.hypot(this.velocity.x, this.velocity.z);
      this.slideDirection.x = this.velocity.x / speed;
      this.slideDirection.z = this.velocity.z / speed;
    }

    if (this.stance.stance === 'sliding') {
      steerToward(this.slideDirection, this.wish, playerConfig.slideSteerRateRadPerSec * dtSec);
      this.velocity.x = this.slideDirection.x * this.stance.slideSpeedMps;
      this.velocity.z = this.slideDirection.z * this.stance.slideSpeedMps;
    } else {
      const maxSpeedMps = this.stance.sprinting
        ? playerConfig.sprintSpeedMps
        : this.stance.stance === 'crouching'
          ? playerConfig.crouchSpeedMps
          : playerConfig.moveSpeedMps;
      const slowScale = this.slowed ? healthConfig.fallSlowSpeedShare : 1;
      accelerate(this.velocity, this.wish, maxSpeedMps * this.speedScale * slowScale,playerConfig.accelerationMps2, playerConfig.brakingMps2, dtSec);
    }

    this.position.x += this.velocity.x * dtSec;
    this.position.z += this.velocity.z * dtSec;

    // Gravity. The floor is height 0; props push the capsule up (standing on them) or down (a ceiling).
    this.velocityYMps = Math.max(this.velocityYMps - playerConfig.gravityMps2 * dtSec, -playerConfig.maxFallSpeedMps);
    this.position.y += this.velocityYMps * dtSec;
    let contact = this.collision.pushOut(
      this.position,
      playerConfig.capsuleRadiusM,
      capsuleHeightFor(this.stance.stance),
      playerConfig.collisionIterations,
      true,
    );
    const wasGrounded = this.grounded;
    if (!contact.up && wasGrounded && this.position.y > 0 && this.velocityYMps <= 0) contact = this.snapToGround(contact);
    const impactMps = -this.velocityYMps;
    if (this.position.y < 0) {
      this.position.y = 0;
      this.grounded = true;
      this.velocityYMps = 0;
    } else if (contact.up) {
      this.grounded = true;
      this.velocityYMps = 0;
    } else {
      this.grounded = false;
      if (contact.down && this.velocityYMps > 0) this.velocityYMps = 0;
    }
    // Coming down onto something after being in the air: a hard landing slows walking and may hurt (health.ts decides).
    if (this.grounded && !wasGrounded) {
      this.slowLeftSec = Math.max(this.slowLeftSec, fallSlowSec(impactMps));
      this.onLanded(impactMps);
    }

    // Speed is whatever movement survived the walls, so pressing into a wall does not store up speed.
    this.velocity.x = (this.position.x - this.previousPosition.x) / dtSec;
    this.velocity.z = (this.position.z - this.previousPosition.z) / dtSec;
  }

  /** Space: look for a ledge in front and start climbing or vaulting if there is one. */
  private tryStartMantle(): void {
    const plan = this.ledges.probe(this.position, this.yawRad, capsuleHeightFor(this.stance.stance));
    if (!plan) return;
    this.mantle.start(this.position, plan, this.velocity);
    this.velocity.x = 0;
    this.velocity.z = 0;
    this.velocityYMps = 0;
  }

  private updateMantle(dtSec: number, input: Input): void {
    this.mantle.update(dtSec, input.isKeyDown('Space'), this.mantleSpot);
    this.position.set(this.mantleSpot.x, this.mantleSpot.y, this.mantleSpot.z);
    if (!this.mantle.active) {
      // Done: a vault carries its speed on, a climb ends standing still.
      this.velocity.x = this.mantle.exitVelocity.x;
      this.velocity.z = this.mantle.exitVelocity.z;
      this.velocityYMps = 0;
      this.grounded = true;
    }
  }

  /** Q and E lean the head sideways, never into a wall. No leaning while sprinting, sliding or climbing. */
  private updateLean(dtSec: number, input: Input): void {
    const allowed = !this.mantle.active && !this.stance.sprinting && this.stance.stance !== 'sliding';
    const wanted = wantedLean(input.isKeyDown('KeyQ'), input.isKeyDown('KeyE'), allowed);
    // Check the side being leaned toward, or the side still leaned out to while returning to centre.
    const side = wanted !== 0 ? wanted : Math.sign(this.leanOffsetM);

    let wallDistanceM = Infinity;
    if (side !== 0) {
      this.leanOrigin.set(this.position.x, this.position.y + this.eyeHeightM, this.position.z);
      this.leanDirection.set(Math.cos(this.yawRad) * side, 0, -Math.sin(this.yawRad) * side);
      const reachM = playerConfig.leanDistanceM + playerConfig.cameraClearanceM;
      wallDistanceM = this.collision.rayDistance(this.leanOrigin, this.leanDirection, reachM);
    }

    const clearanceM = playerConfig.cameraClearanceM;
    const targetM = limitLean(wanted * playerConfig.leanDistanceM, side, wallDistanceM, clearanceM);
    const easedM = easeToward(this.leanOffsetM, targetM, dtSec, playerConfig.leanSmoothingTimeSec);
    // Walking toward a wall while leaned cuts the lean back at once; it is never allowed through.
    this.leanOffsetM = limitLean(easedM, side, wallDistanceM, clearanceM);
  }

  /** How far the view turned in the last `look` call: left and up are positive. The weapon sways with it. */
  lookYawDeltaRad = 0;
  lookPitchDeltaRad = 0;

  /** Turn with the mouse. Called once per screen frame. `sensitivityScale` slows the turn while aiming. */
  look(input: Input, sensitivityScale = 1): void {
    input.consumeMouseMove(this.mouseMove);
    const radPerPx = inputConfig.mouseSensitivityRadPerPx * sensitivityScale;
    const pitchBefore = this.pitchRad;
    this.lookYawDeltaRad = -this.mouseMove.x * radPerPx;
    this.yawRad += this.lookYawDeltaRad;
    this.pitchRad -= this.mouseMove.y * radPerPx;
    this.pitchRad = Math.max(-inputConfig.pitchLimitRad, Math.min(inputConfig.pitchLimitRad, this.pitchRad));
    this.lookPitchDeltaRad = this.pitchRad - pitchBefore;
  }

  /** Place the camera. `alpha` blends between the last two updates so motion is smooth on fast screens. */
  applyToCamera(camera: THREE.PerspectiveCamera, alpha: number, kickPitchRad = 0, kickYawRad = 0, kickRollRad = 0): void {
    const wantedLeanM = this.previousLeanOffsetM + (this.leanOffsetM - this.previousLeanOffsetM) * alpha;
    const feetY = this.previousPosition.y + (this.position.y - this.previousPosition.y) * alpha;
    // The head position is checked against walls every frame with this frame's facing, so turning cannot clip it into one.
    const leanM = this.head.place(
      this.previousPosition.x + (this.position.x - this.previousPosition.x) * alpha,
      this.previousPosition.z + (this.position.z - this.previousPosition.z) * alpha,
      feetY + this.previousEyeHeightM + (this.eyeHeightM - this.previousEyeHeightM) * alpha,
      this.yawRad,
      wantedLeanM,
      this.headPosition,
    );
    camera.position.copy(this.headPosition);
    // Weapon recoil is added on top of the mouse angles, never stored in them, so it settles back by itself.
    camera.rotation.set(
      this.pitchRad + kickPitchRad,
      this.yawRad + kickYawRad,
      rollForLean(leanM, playerConfig.leanDistanceM, playerConfig.leanRollRad) + kickRollRad,
      'YXZ',
    );
  }
}
