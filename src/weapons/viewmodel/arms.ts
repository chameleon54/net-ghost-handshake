import * as THREE from 'three';
import { armsConfig, type FingerPose, type Grip } from '../../config/hands';

// Rook's arms (7c.1, decision 314): a model with a skeleton, whose bones are placed here every frame. Each hand is told
// where to be; the elbow follows from the shoulder and the wrist, and the fingers bend by a pose. The file has no
// animation clips: src/weapons/viewmodel/timeline.ts decides the movement.

export type Side = 'left' | 'right';
const fingerNames = ['index', 'middle', 'ring', 'pinky'] as const;

/** The third joint bends less than the second. */
const tipBendShare = 0.6;

/**
 * Where the elbow goes: `upperM` from the shoulder, `lowerM` from the wrist, on the `toward` side of the line between
 * them. If the wrist is too far away, the shoulder is moved toward it (`shoulder` is changed), so the hand always arrives.
 */
export function placeElbow(shoulder: THREE.Vector3, wrist: THREE.Vector3, upperM: number, lowerM: number, toward: THREE.Vector3, elbow: THREE.Vector3): void {
  const longestM = (upperM + lowerM) * armsConfig.longestReachShare;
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

/** A point on a gun's part where a hand holds it. It moves and turns with the part. */
export function gripPoint(part: THREE.Object3D, grip: Grip): THREE.Object3D {
  const point = new THREE.Object3D();
  point.position.set(...grip.atM).sub(part.position); // the grip is given in the gun's space
  point.quaternion.copy(handTurn(new THREE.Vector3(...grip.fingers), new THREE.Vector3(...grip.palm)));
  part.add(point);
  return point;
}

/** `share` of the way from one finger pose to another. */
export function blendFingers(from: FingerPose, to: FingerPose, share: number): FingerPose {
  const mix = (a: number, b: number) => a + (b - a) * share;
  const pair = (name: (typeof fingerNames)[number]) => [mix(from[name][0], to[name][0]), mix(from[name][1], to[name][1])] as const;
  return {
    index: pair('index'), middle: pair('middle'), ring: pair('ring'), pinky: pair('pinky'),
    thumb: [mix(from.thumb[0], to.thumb[0]), mix(from.thumb[1], to.thumb[1]), mix(from.thumb[2], to.thumb[2])],
  };
}

/** One finger joint: its turn in the open hand, and the lines it can turn round (in its own space). */
interface Joint {
  bone: THREE.Object3D;
  open: THREE.Quaternion;
  axes: THREE.Vector3[];
}

interface Arm {
  shoulder: THREE.Object3D;
  upper: THREE.Object3D;
  forearm: THREE.Object3D;
  hand: THREE.Object3D;
  shoulderTurn: THREE.Quaternion;
  toShoulderParent: THREE.Matrix4;
  upperTurn: THREE.Quaternion;
  handToForearm: THREE.Quaternion;
  /** From the turn asked of the hand to the turn of its bone, and from the palm's middle to the wrist (in the hand's +y/+z space). */
  handToBone: THREE.Quaternion;
  palmToWrist: THREE.Vector3;
  upperM: number;
  lowerM: number;
  fingers: Record<(typeof fingerNames)[number], Joint[]>;
  thumb: Joint[];
}

const boneY = new THREE.Vector3(0, 1, 0); // every bone in the model runs along its own +y

export class Arms {
  private readonly arms: Record<Side, Arm>;

  constructor(readonly root: THREE.Object3D) {
    root.updateMatrixWorld(true);
    root.traverse((object) => (object.frustumCulled = false)); // it is always in view, and its bounds are those of the open arms
    this.arms = { left: this.readArm('left'), right: this.readArm('right') };
  }

  /** Puts a hand's palm at `at`, turned as `handTurn` says, with the arm behind it. Call after the gun has moved. */
  place(which: Side, at: THREE.Vector3, turn: THREE.Quaternion, fingers: FingerPose): void {
    const arm = this.arms[which];
    wrist.copy(arm.palmToWrist).applyQuaternion(turn).add(at);
    shoulder.set(...armsConfig.shoulderM[which]);
    placeElbow(shoulder, wrist, arm.upperM, arm.lowerM, toward.set(...armsConfig.elbowToward[which]), elbow);

    // The upper arm swings from its open pose. The forearm turns with the hand, then swings to point from elbow to wrist.
    handBone.copy(turn).multiply(arm.handToBone);
    aim(upperBone.copy(arm.upperTurn), direction.subVectors(elbow, shoulder));
    aim(forearmBone.copy(handBone).multiply(arm.handToForearm), direction.subVectors(wrist, elbow));

    arm.shoulder.position.copy(arm.upper.position).applyQuaternion(arm.shoulderTurn).negate().add(shoulder).applyMatrix4(arm.toShoulderParent);
    arm.upper.quaternion.copy(arm.shoulderTurn).invert().multiply(upperBone);
    arm.forearm.quaternion.copy(upperBone).invert().multiply(forearmBone);
    arm.hand.quaternion.copy(forearmBone).invert().multiply(handBone);

    for (const name of fingerNames) {
      const [knuckle, bend] = fingers[name];
      const [first, second, third] = arm.fingers[name];
      bendJoint(first, knuckle);
      bendJoint(second, bend);
      bendJoint(third, bend * tipBendShare);
    }
    const [under, spread, bend] = fingers.thumb;
    bendJoint(arm.thumb[0], under, spread);
    bendJoint(arm.thumb[1], 0, 0, bend);
    bendJoint(arm.thumb[2], 0, 0, bend);
  }

  /** Where a hand's palm is now, in the scene's space (for tests). */
  palmAt(which: Side): THREE.Vector3 {
    const arm = this.arms[which];
    this.root.updateMatrixWorld(true);
    const turn = arm.hand.getWorldQuaternion(new THREE.Quaternion()).multiply(arm.handToBone.clone().invert());
    return arm.palmToWrist.clone().negate().applyQuaternion(turn).add(arm.hand.getWorldPosition(new THREE.Vector3()));
  }

  /** Measures one arm in the model's open pose. */
  private readArm(which: Side): Arm {
    const letter = which === 'left' ? 'L' : 'R';
    const bone = (name: string): THREE.Object3D => {
      const found = this.root.getObjectByName(`${name}${letter}`);
      if (!found) throw new Error(`The arms model has no bone "${name}${letter}"`);
      return found;
    };
    const place = (object: THREE.Object3D) => object.getWorldPosition(new THREE.Vector3());
    const turnOf = (object: THREE.Object3D) => object.getWorldQuaternion(new THREE.Quaternion());
    const [shoulderBone, upper, forearm, hand] = [bone('shoulder'), bone('upper_arm'), bone('forearm'), bone('hand')];
    // GLTFLoader takes the dots out of names: "f_index.01.L" is "f_index01L".
    const chain = (name: string) => ['01', '02', '03'].map((part) => bone(name + part));
    const joints = (bones: THREE.Object3D[], axes: THREE.Vector3[]): Joint[] =>
      bones.map((b) => ({ bone: b, open: b.quaternion.clone(), axes: axes.map((axis) => axis.clone().applyQuaternion(turnOf(b).invert())) }));

    // The open hand's directions: along the fingers, toward the thumb's side, and out of the palm.
    const along = place(bone('f_middle01')).sub(place(hand)).normalize();
    const thumbSide = place(bone('f_index01')).sub(place(bone('f_pinky01'))).normalize();
    const palm = new THREE.Vector3().crossVectors(thumbSide, along).multiplyScalar(which === 'right' ? 1 : -1);
    const openTurn = handTurn(along, palm);
    const thumb = chain('thumb');
    const thumbAlong = place(thumb[2]).sub(place(thumb[1])).normalize();
    const cross = (a: THREE.Vector3, b: THREE.Vector3) => new THREE.Vector3().crossVectors(a, b).normalize();
    const palmMiddle = place(hand).lerp(place(bone('f_middle01')), 0.7);

    return {
      shoulder: shoulderBone, upper, forearm, hand,
      shoulderTurn: turnOf(shoulderBone),
      toShoulderParent: shoulderBone.parent!.matrixWorld.clone().invert(),
      upperTurn: turnOf(upper),
      handToForearm: hand.quaternion.clone().invert(),
      handToBone: openTurn.clone().invert().multiply(turnOf(hand)),
      palmToWrist: place(hand).sub(palmMiddle).applyQuaternion(openTurn.clone().invert()),
      upperM: place(upper).distanceTo(place(forearm)),
      lowerM: place(forearm).distanceTo(place(hand)),
      fingers: Object.fromEntries(fingerNames.map((name) => [name, joints(chain(`f_${name}`), [cross(along, palm)])])) as Arm['fingers'],
      // Under the palm; away from the fingers; and bending in toward the fingers' side of the palm.
      thumb: joints(thumb, [cross(thumbSide, palm), cross(along, thumbSide), cross(thumbAlong, palm.clone().sub(thumbSide))]),
    };
  }
}

const shoulder = new THREE.Vector3();
const elbow = new THREE.Vector3();
const wrist = new THREE.Vector3();
const toward = new THREE.Vector3();
const direction = new THREE.Vector3();
const handBone = new THREE.Quaternion();
const forearmBone = new THREE.Quaternion();
const upperBone = new THREE.Quaternion();
const swing = new THREE.Quaternion();
const pointing = new THREE.Vector3();

/** Turns a bone the shortest way so it points along `to`. */
function aim(turn: THREE.Quaternion, to: THREE.Vector3): void {
  turn.premultiply(swing.setFromUnitVectors(pointing.copy(boneY).applyQuaternion(turn), to.normalize()));
}

/** Turns a joint from its open pose by so many degrees round each of its lines. */
function bendJoint(joint: Joint, ...degrees: number[]): void {
  joint.bone.quaternion.copy(joint.open);
  degrees.forEach((deg, i) => {
    if (deg !== 0) joint.bone.quaternion.multiply(swing.setFromAxisAngle(joint.axes[i], THREE.MathUtils.degToRad(deg)));
  });
}
