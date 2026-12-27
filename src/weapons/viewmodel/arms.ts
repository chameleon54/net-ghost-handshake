import * as THREE from 'three';
import { longestReachShare } from '../../config/hands';
import { ClipPlayer } from './clips';

// Rook's arms (decisions 314 and 315): a model with a skeleton. Finished clips place all of it; then
// a hand can be sent on to a place that code gives it (the magazine of a check, the knife's clips). The elbow follows from the shoulder and the wrist.

/**
 * Where the elbow goes: `upperM` from the shoulder, `lowerM` from the wrist, on the `toward` side of the line between
 * them. If the wrist is too far away, the shoulder is moved toward it (`shoulder` is changed), so the hand always arrives.
 */
export function placeElbow(shoulder: THREE.Vector3, wrist: THREE.Vector3, upperM: number, lowerM: number, toward: THREE.Vector3, elbow: THREE.Vector3): void {
  const longestM = (upperM + lowerM) * longestReachShare;
  line.subVectors(wrist, shoulder);
  if (line.length() > longestM) shoulder.copy(wrist).addScaledVector(line.normalize(), -longestM);
  const distanceM = Math.max(shoulder.distanceTo(wrist), Math.abs(upperM - lowerM) + 1e-4, 1e-4);
  line.subVectors(wrist, shoulder).normalize();
  // How far along the line the elbow is, and how far out from it (Pythagoras on both halves).
  const alongM = (upperM * upperM - lowerM * lowerM + distanceM * distanceM) / (2 * distanceM);
  const outM = Math.sqrt(Math.max(upperM * upperM - alongM * alongM, 0));
  side.copy(toward).addScaledVector(line, -toward.dot(line)).normalize();
  elbow.copy(shoulder).addScaledVector(line, alongM).addScaledVector(side, outM);
}
const line = new THREE.Vector3();
const side = new THREE.Vector3();

/** The turn that points a hand's fingers along `fingers` with the palm facing `palm`: its own +y and +z. */
export function handTurn(fingers: THREE.Vector3, palm: THREE.Vector3): THREE.Quaternion {
  const y = fingers.clone().normalize();
  const x = new THREE.Vector3().crossVectors(y, palm).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
}

export type Side = 'left' | 'right';

interface OneArm {
  upper: THREE.Object3D;
  forearm: THREE.Object3D;
  hand: THREE.Object3D;
  /** From the turn asked of the hand to the turn of its bone, and from the palm's middle to the wrist (in the hand's +y/+z space). */
  handToBone: THREE.Quaternion;
  palmToWrist: THREE.Vector3;
  upperM: number;
  lowerM: number;
}

export class Arms {
  readonly clips: ClipPlayer;
  /** Where the gun is held: a point on a bone of the right hand. */
  readonly gunHand: THREE.Object3D;
  private readonly sides: Record<Side, OneArm>;
  /** The tip of the right index finger: it pulls a grenade's pin. */
  private readonly indexTip: THREE.Object3D;

  /** `root` in the open pose its file has. */
  constructor(readonly root: THREE.Object3D, animations: readonly THREE.AnimationClip[]) {
    root.updateMatrixWorld(true);
    root.traverse((object) => (object.frustumCulled = false)); // it is always in view, and its bounds are those of the open arms
    this.clips = new ClipPlayer(root, animations);
    const bone = (name: string): THREE.Object3D => {
      const found = root.getObjectByName(name);
      if (!found) throw new Error(`The arms model has no bone "${name}"`);
      return found;
    };
    const place = (object: THREE.Object3D) => object.getWorldPosition(new THREE.Vector3());
    const turnOf = (object: THREE.Object3D) => object.getWorldQuaternion(new THREE.Quaternion());
    // The file's top node turns the arms to face forward; the gun's file is already turned, so its place undoes that.
    this.gunHand = new THREE.Object3D();
    this.gunHand.quaternion.copy(bone('arms').quaternion).invert();
    bone('hand_item_r').add(this.gunHand);
    const oneArm = (end: 'l' | 'r'): OneArm => {
      const [upper, forearm, hand] = [bone(`upperArm_${end}`), bone(`lowerArm_${end}`), bone(`hand_${end}`)];

      // The open hand's directions: along the fingers, toward the thumb's side, and out of the palm.
      const along = place(bone(`middle_01_${end}`)).sub(place(hand)).normalize();
      const thumbSide = place(bone(`index_01_${end}`)).sub(place(bone(`pinky_01_${end}`))).normalize();
      const palm = new THREE.Vector3().crossVectors(along, thumbSide).multiplyScalar(end === 'l' ? 1 : -1);
      const openTurn = handTurn(along, palm);
      const palmMiddle = place(hand).lerp(place(bone(`middle_01_${end}`)), 0.7);
      return {
        upper, forearm, hand,
        handToBone: openTurn.clone().invert().multiply(turnOf(hand)),
        palmToWrist: place(hand).sub(palmMiddle).applyQuaternion(openTurn.clone().invert()),
        upperM: place(upper).distanceTo(place(forearm)),
        lowerM: place(forearm).distanceTo(place(hand)),
      };
    };
    this.sides = { left: oneArm('l'), right: oneArm('r') };
    this.indexTip = bone('index_03_r');
  }

  /**
   * Moves a hand from where the clip has it to `grip`; its fingers stay as they are. Call after the clips and the gun
   * have been placed and their world matrices updated. `body`: where the shoulder is and to which side the elbow points when the
   * arm does not go along with the weapon, and how much of that (0 to 1).
   */
  reach(grip: THREE.Object3D, side: Side = 'left', body?: { shoulder: THREE.Vector3; elbow: THREE.Vector3; share: number }): void {
    const { upper, forearm, hand, handToBone, palmToWrist, upperM, lowerM } = this.sides[side];
    upper.getWorldPosition(shoulder);
    forearm.getWorldPosition(elbow);
    hand.getWorldPosition(wrist);
    hand.getWorldQuaternion(handWas);
    forearm.getWorldQuaternion(forearmTurn);
    upper.getWorldQuaternion(upperTurn);
    handToForearm.copy(handWas).invert().multiply(forearmTurn);
    upperWas.subVectors(elbow, shoulder).normalize();
    toward.copy(elbow).addScaledVector(shoulder, -0.5).addScaledVector(wrist, -0.5); // the elbow stays on its side
    if (body) {
      shoulder.lerp(body.shoulder, body.share);
      toward.normalize().lerp(body.elbow, body.share);
    }

    // The palm goes to the grip.
    grip.getWorldQuaternion(turn);
    wrist.copy(palmToWrist).applyQuaternion(turn).add(grip.getWorldPosition(target));
    placeElbow(shoulder, wrist, upperM, lowerM, toward, elbow);

    // The upper arm swings along; the forearm turns with the hand, then swings to point from the elbow to the wrist.
    handBone.copy(turn).multiply(handToBone);
    upperTurn.premultiply(swingTurn.setFromUnitVectors(upperWas, direction.subVectors(elbow, shoulder).normalize()));
    forearmTurn.copy(handBone).multiply(handToForearm);
    pointing.copy(hand.position).normalize().applyQuaternion(forearmTurn);
    forearmTurn.premultiply(swingTurn.setFromUnitVectors(pointing, direction.subVectors(wrist, elbow).normalize()));
    upper.parent!.worldToLocal(upper.position.copy(shoulder));
    upper.quaternion.copy(upper.parent!.getWorldQuaternion(parentTurn).invert()).multiply(upperTurn);
    forearm.quaternion.copy(upperTurn).invert().multiply(forearmTurn);
    hand.quaternion.copy(forearmTurn).invert().multiply(handBone);
  }

  /** Makes `grip` (a child of the part) the way the left hand holds the part right now, so the hand can go along with it. */
  holdPart(part: THREE.Object3D, grip: THREE.Object3D): void {
    const { hand, handToBone } = this.sides.left;
    grip.position.copy(part.worldToLocal(this.palmAt()));
    turn.copy(hand.getWorldQuaternion(handWas)).multiply(boneToHand.copy(handToBone).invert());
    grip.quaternion.copy(part.getWorldQuaternion(targetTurn).invert()).multiply(turn);
  }

  /** The tip of the right index finger, in the scene's space. */
  fingertip(out: THREE.Vector3): THREE.Vector3 {
    return this.indexTip.getWorldPosition(out);
  }

  /** A place on the right forearm, `share` of the way from the elbow to the wrist, in the scene's space. */
  forearmAt(share: number, out: THREE.Vector3): THREE.Vector3 {
    const { forearm, hand } = this.sides.right;
    return forearm.getWorldPosition(out).lerp(hand.getWorldPosition(wrist), share);
  }

  /** Where a palm is now, in the scene's space. */
  palmAt(side: Side = 'left'): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const { hand, handToBone, palmToWrist } = this.sides[side];
    const now = hand.getWorldQuaternion(new THREE.Quaternion()).multiply(handToBone.clone().invert());
    return palmToWrist.clone().negate().applyQuaternion(now).add(hand.getWorldPosition(new THREE.Vector3()));
  }
}

const shoulder = new THREE.Vector3();
const elbow = new THREE.Vector3();
const wrist = new THREE.Vector3();
const toward = new THREE.Vector3();
const upperWas = new THREE.Vector3();
const target = new THREE.Vector3();
const direction = new THREE.Vector3();
const pointing = new THREE.Vector3();
const turn = new THREE.Quaternion();
const targetTurn = new THREE.Quaternion();
const handWas = new THREE.Quaternion();
const boneToHand = new THREE.Quaternion();
const handToForearm = new THREE.Quaternion();
const handBone = new THREE.Quaternion();
const forearmTurn = new THREE.Quaternion();
const upperTurn = new THREE.Quaternion();
const parentTurn = new THREE.Quaternion();
const swingTurn = new THREE.Quaternion();
