import * as THREE from 'three';
import { capFlickedSec, cookTremble, type HandAction, type HandKey, healAction, heldAtM, injectorDroppedSec, jabAtShare, leftArm, looseParts, pinPulledSec, throwAction } from '../../config/leftHand';
import { grenadeThrow } from '../../config/hands';
import { viewmodelConfig as config } from '../../config/viewmodel';
import { type Arms, handTurn } from './arms';
import type { MovementClips } from './movementClips';
import type { ViewFiles } from './models';
import { segment, smooth } from './timeline';

// The left hand while it does something by itself (7c.6): throwing a grenade and using a heal, the same with every weapon. The weapon and
// its hand are placed first; then this takes the left hand off it, along the path in config/leftHand.ts, and gives it back.

const gravityMps2 = 9.81;
const releaseSec = grenadeThrow.windupSec + grenadeThrow.throwSec;
const openAfterSec = 0.05; // the fingers let go

/**
 * A smooth line through values at given times that never swings past them (monotone cubic interpolation, Fritsch and Butland), so a hand
 * that is held still stays still. Before the first and after the last it holds.
 */
export function pathValue(times: readonly number[], values: readonly number[], t: number): number {
  const last = times.length - 1;
  if (t <= times[0]) return values[0];
  if (t >= times[last]) return values[last];
  let i = 0;
  while (t > times[i + 1]) i++;
  const slope = (k: number): number => (k < 0 || k >= last ? 0 : (values[k + 1] - values[k]) / (times[k + 1] - times[k]));
  /** How fast it passes key k: 0 where it turns round. */
  const speedAt = (k: number): number => {
    const [before, after] = [slope(k - 1), slope(k)];
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  const h = times[i + 1] - times[i];
  const u = (t - times[i]) / h;
  const v = 1 - u;
  return v * v * (1 + 2 * u) * values[i] + u * u * (1 + 2 * v) * values[i + 1] + h * u * v * (v * speedAt(i) - u * speedAt(i + 1));
}

/** The keys of a path as a line of times and one line of values for each number that changes. */
const linesOf = (path: readonly HandKey[]) => ({
  times: path.map(({ sec }) => sec),
  values: [0, 1, 2].flatMap((axis) => [path.map(({ at }) => at[axis])])
    .concat([0, 1, 2].map((axis) => path.map(({ fingers }) => fingers[axis])))
    .concat([0, 1, 2].map((axis) => path.map(({ palm }) => palm[axis])), [path.map(({ on }) => on ?? 0)]),
});

interface Action {
  action: HandAction;
  lines: ReturnType<typeof linesOf>;
  item: THREE.Object3D;
  /** The fingers' shape round it (made in models.ts). */
  fingers: string;
}

/** Something that flies off or falls, for a moment. */
interface Loose {
  object: THREE.Object3D;
  velocity: THREE.Vector3;
  spin: readonly [number, number, number];
  leftSec: number;
}

export interface LeftHandInput {
  /** Where the throw or the heal is, in the seconds of its action, or null. */
  throwSec: number | null;
  healSec: number | null;
  /** How much of the fuse has burned in the hand, 0 to 1. */
  cookShare: number;
}

export class LeftHand {
  /** Where the palm goes. */
  private readonly grip = new THREE.Object3D();
  /** Where the weapon's clip has it: the way there and back starts from this. */
  private readonly onWeapon = new THREE.Object3D();
  private readonly parts: Record<'body' | 'lever' | 'pin' | 'injector' | 'cap', THREE.Object3D>;
  private readonly throwing: Action;
  private readonly healing: Action;
  private readonly loose: Record<keyof typeof looseParts, Loose>;
  /** His own shoulder: the arm no longer turns with the weapon. */
  private readonly body = { shoulder: new THREE.Vector3(...leftArm.shoulderM), elbow: new THREE.Vector3(...leftArm.elbow), share: 0 };
  private wasSec = 0;
  private clockSec = 0;
  private leverOff = false;

  constructor(private readonly scene: THREE.Scene, files: Pick<ViewFiles, 'grenade' | 'injector'>) {
    const part = (file: keyof typeof files, name: string): THREE.Object3D => {
      const found = files[file].scene.getObjectByName(name)?.clone();
      if (!found) throw new Error(`The file of the ${file} has no part "${name}"`);
      return found;
    };
    this.parts = { body: part('grenade', 'body'), lever: part('grenade', 'lever'), pin: part('grenade', 'pin'), injector: part('injector', 'body'), cap: part('injector', 'cap') };
    const { body, lever, pin, injector, cap } = this.parts;
    const itemOf = (name: keyof typeof heldAtM, ...pieces: THREE.Object3D[]): THREE.Object3D => {
      const item = new THREE.Group();
      for (const piece of pieces) item.add(piece);
      item.position.fromArray(heldAtM[name]);
      item.rotation.z = Math.PI / 2; // its top at the thumb
      this.grip.add(item);
      return item;
    };
    this.throwing = { action: throwAction, lines: linesOf(throwAction.path), item: itemOf('grenade', body, lever, pin), fingers: 'roundGrenade' };
    this.healing = { action: healAction, lines: linesOf(healAction.path), item: itemOf('injector', injector, cap), fingers: 'roundInjector' };
    const looseOf = (object: THREE.Object3D, name: keyof typeof looseParts): Loose => {
      const flying = object.clone();
      flying.visible = false;
      scene.add(flying);
      return { object: flying, velocity: new THREE.Vector3(), spin: looseParts[name].spin, leftSec: 0 };
    };
    this.loose = { pin: looseOf(pin, 'pin'), lever: looseOf(lever, 'lever'), cap: looseOf(cap, 'cap'), injector: looseOf(injector, 'injector') };
    scene.add(this.grip, this.onWeapon);
    this.grip.visible = false;
  }

  /** Once per frame, after the weapon and both hands have been placed on it. `held`: the weapon with the arms. */
  update(dtSec: number, arms: Arms, held: THREE.Object3D, { throwSec, healSec, cookShare }: LeftHandInput, { shares, strideShare }: MovementClips): void {
    this.fall(dtSec);
    const now = throwSec !== null ? this.throwing : healSec !== null ? this.healing : null;
    const sec = throwSec ?? healSec ?? 0;
    this.grip.visible = now !== null;
    if (!now) {
      this.wasSec = 0;
      return;
    }
    if (sec < this.wasSec) this.wasSec = 0; // straight on with another one
    this.clockSec += dtSec;
    const { action, lines, item, fingers } = now;
    const share = smooth(segment(sec, 0, action.leaveSec)) * (1 - smooth(segment(sec, action.backFromSec, action.lengthSec)));
    held.updateMatrixWorld(true);
    arms.holdPart(this.scene, this.onWeapon);

    // Along the path; a key `on` the other arm counts from there.
    const read = (line: number): number => pathValue(lines.times, lines.values[line], sec);
    const { grip } = this;
    grip.position.set(read(0), read(1), read(2)).addScaledVector(throwSec !== null ? arms.fingertip(place) : arms.forearmAt(jabAtShare, place), read(9));
    grip.quaternion.copy(handTurn(towards.set(read(3), read(4), read(5)), facing.set(read(6), read(7), read(8))));

    // Alive: his steps carry it along, and a cooking grenade makes it tremble.
    const steps = shares.walk + shares.walkCrouch * config.bobCrouchScale + shares.run;
    const stride = 2 * Math.PI * strideShare;
    grip.position.x += steps * config.bobSideM * Math.sin(stride);
    grip.position.y += steps * config.bobUpM * Math.sin(2 * stride);
    if (cookShare > 0) this.tremble(cookShare);

    grip.position.lerp(this.onWeapon.position, 1 - share);
    grip.quaternion.slerp(this.onWeapon.quaternion, 1 - share);
    arms.clips.mix(fingers, 0, share);
    const letGoSec = throwSec !== null ? releaseSec : injectorDroppedSec;
    arms.clips.mix('openLeft', 0, share * segment(sec, letGoSec, letGoSec + openAfterSec));
    grip.updateMatrixWorld(true);
    held.updateMatrixWorld(true);
    this.body.share = share;
    arms.reach(grip, 'left', this.body);

    this.throwing.item.visible = throwSec !== null && sec >= action.takenSec && sec < releaseSec;
    this.healing.item.visible = throwSec === null && sec >= action.takenSec && sec < injectorDroppedSec;
    item.updateMatrixWorld(true);
    if (throwSec !== null) this.takeApart(sec, cookShare);
    else this.useInjector(sec);
    this.wasSec = sec;
  }

  private passed(atSec: number, sec: number): boolean {
    return this.wasSec < atSec && sec >= atSec;
  }

  private takeApart(sec: number, cookShare: number): void {
    const { pin, lever } = this.parts;
    pin.visible = sec < pinPulledSec;
    if (this.passed(pinPulledSec, sec)) this.flyOff('pin', pin);
    if (sec < pinPulledSec) this.leverOff = false;
    if (cookShare > 0 && !this.leverOff) {
      this.leverOff = true;
      this.flyOff('lever', lever);
    }
    lever.visible = !this.leverOff;
  }

  private useInjector(sec: number): void {
    const { cap, injector } = this.parts;
    cap.visible = sec < capFlickedSec;
    if (this.passed(capFlickedSec, sec)) this.flyOff('cap', cap);
    if (this.passed(injectorDroppedSec, sec)) this.flyOff('injector', injector);
  }

  private tremble(cookShare: number): void {
    const { offM, turnRad, atStartShare, wavesPerSec } = cookTremble;
    const strength = atStartShare + (1 - atStartShare) * cookShare;
    const [a, b, c] = wavesPerSec.map((perSec) => strength * Math.sin(this.clockSec * perSec * 2 * Math.PI));
    this.grip.position.add(place.set(a, b, c).multiplyScalar(offM));
    this.grip.quaternion.multiply(turn.setFromEuler(shaken.set(b * turnRad, c * turnRad, a * turnRad)));
  }

  /** A part leaves what it was on, from where it is now. */
  private flyOff(name: keyof typeof looseParts, from: THREE.Object3D): void {
    const loose = this.loose[name];
    from.matrixWorld.decompose(loose.object.position, loose.object.quaternion, loose.object.scale);
    loose.object.visible = true;
    loose.velocity.fromArray(looseParts[name].mps);
    loose.leftSec = looseParts[name].sec;
  }

  private fall(dtSec: number): void {
    for (const piece of Object.values(this.loose)) {
      if (piece.leftSec <= 0) continue;
      piece.leftSec -= dtSec;
      piece.object.visible = piece.leftSec > 0;
      piece.velocity.y -= gravityMps2 * dtSec;
      piece.object.position.addScaledVector(piece.velocity, dtSec);
      const [x, y, z] = piece.spin;
      piece.object.quaternion.multiply(turn.setFromEuler(shaken.set(x * dtSec, y * dtSec, z * dtSec)));
    }
  }
}

const place = new THREE.Vector3();
const towards = new THREE.Vector3();
const facing = new THREE.Vector3();
const turn = new THREE.Quaternion();
const shaken = new THREE.Euler();
