import * as THREE from 'three';
import { longestReachShare, type Grip } from '../../config/hands';
import { ClipPlayer } from './clips';

// Rook's arms (decisions 314 and 315): a model with a skeleton. Finished clips place all of it; then, for what the clips
// lack, the left hand can be sent on to a grip on the gun. The elbow follows from the shoulder and the wrist.

const fingerNames = ['index', 'middle', 'ring', 'pinky'] as const;

/** The third joint bends less than the second. */
const tipBendShare = 0.6;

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

/** A point on a gun's part where a hand holds it. It moves and turns with the part. */
export function gripPoint(part: THREE.Object3D, grip: Grip): THREE.Object3D {
  const point = new THREE.Object3D();
  point.position.set(...grip.atM).sub(part.position); // the grip is given in the gun's space
  point.quaternion.copy(handTurn(new THREE.Vector3(...grip.fingers), new THREE.Vector3(...grip.palm)));
  part.add(point);
  return point;
}

/** One finger joint: its place and turn in the open hand, and the lines it can turn round (in its own space). */
interface Joint {
  bone: THREE.Object3D;
  openAt: THREE.Vector3;
  open: THREE.Quaternion;
  axes: THREE.Vector3[];
}

export class Arms {
  readonly clips: ClipPlayer;
  /** Where the gun is held: a point on a bone of the right hand. */
  readonly gunHand: THREE.Object3D;
  private readonly upper: THREE.Object3D;
  private readonly forearm: THREE.Object3D;
  private readonly hand: THREE.Object3D;
  /** From the turn asked of the hand to the turn of its bone, and from the palm's middle to the wrist (in the hand's +y/+z space). */
  private readonly handToBone: THREE.Quaternion;
  private readonly palmToWrist: THREE.Vector3;
  private readonly upperM: number;
  private readonly lowerM: number;
  private readonly fingers: Record<(typeof fingerNames)[number], Joint[]>;
  private readonly thumb: Joint[];
  /** The bones inside the palm. The clips move them; a grip's finger angles start from them open. */
  private readonly knuckles: Joint[];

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
    this.upper = bone('upperArm_l');
    this.forearm = bone('lowerArm_l');
    this.hand = bone('hand_l');
    const chain = (name: string) => ['01', '02', '03'].map((part) => bone(`${name}_${part}_l`));
    const joints = (bones: THREE.Object3D[], axes: THREE.Vector3[]): Joint[] =>
      bones.map((b) => ({ bone: b, openAt: b.position.clone(), open: b.quaternion.clone(), axes: axes.map((axis) => axis.clone().applyQuaternion(turnOf(b).invert())) }));

    // The open hand's directions: along the fingers, toward the thumb's side, and out of the palm.
    const along = place(bone('middle_01_l')).sub(place(this.hand)).normalize();
    const thumbSide = place(bone('index_01_l')).sub(place(bone('pinky_01_l'))).normalize();
    const palm = new THREE.Vector3().crossVectors(along, thumbSide);
    const openTurn = handTurn(along, palm);
    const thumb = chain('thumb');
    const thumbAlong = place(thumb[2]).sub(place(thumb[1])).normalize();
    const cross = (a: THREE.Vector3, b: THREE.Vector3) => new THREE.Vector3().crossVectors(a, b).normalize();
    const palmMiddle = place(this.hand).lerp(place(bone('middle_01_l')), 0.7);
    this.handToBone = openTurn.clone().invert().multiply(turnOf(this.hand));
    this.palmToWrist = place(this.hand).sub(palmMiddle).applyQuaternion(openTurn.clone().invert());
    this.upperM = place(this.upper).distanceTo(place(this.forearm));
    this.lowerM = place(this.forearm).distanceTo(place(this.hand));
    this.fingers = Object.fromEntries(fingerNames.map((name) => [name, joints(chain(name), [cross(along, palm)])])) as typeof this.fingers;
    this.knuckles = joints([...fingerNames, 'thumb'].map((name) => bone(`${name}Knuckle_l`)), []);
    // Under the palm; away from the fingers; and bending in toward the fingers' side of the palm.
    this.thumb = joints(thumb, [cross(thumbSide, palm), cross(along, thumbSide), cross(thumbAlong, palm.clone().sub(thumbSide))]);
  }

  /**
   * Moves the left hand `share` of the way (0 to 1) from where the clip has it to `grip`. Call after the clips and the gun
   * have been placed and their world matrices updated. Without a `pose` the fingers stay as they are.
   */
  reach(grip: THREE.Object3D, share: number, { pose, swingM }: Pick<Grip, 'swingM'> & Partial<Grip>): void {
    if (share <= 0) return;
    this.upper.getWorldPosition(shoulder);
    this.forearm.getWorldPosition(elbow);
    this.hand.getWorldPosition(wrist);
    this.hand.getWorldQuaternion(handWas);
    this.forearm.getWorldQuaternion(forearmTurn);
    this.upper.getWorldQuaternion(upperTurn);
    handToForearm.copy(handWas).invert().multiply(forearmTurn);
    upperWas.subVectors(elbow, shoulder).normalize();
    toward.copy(elbow).addScaledVector(shoulder, -0.5).addScaledVector(wrist, -0.5); // the elbow stays on its side

    // The palm goes to the grip, swinging out on the way.
    turn.copy(handWas).multiply(boneToHand.copy(this.handToBone).invert());
    palmAt.copy(this.palmToWrist).applyQuaternion(turn).negate().add(wrist).lerp(grip.getWorldPosition(target), share);
    const swing = Math.sin(Math.PI * share); // widest half way
    palmAt.x += swingM[0] * swing;
    palmAt.y += swingM[1] * swing;
    palmAt.z += swingM[2] * swing;
    turn.slerp(grip.getWorldQuaternion(targetTurn), share);
    wrist.copy(this.palmToWrist).applyQuaternion(turn).add(palmAt);
    placeElbow(shoulder, wrist, this.upperM, this.lowerM, toward, elbow);

    // The upper arm swings along; the forearm turns with the hand, then swings to point from the elbow to the wrist.
    handBone.copy(turn).multiply(this.handToBone);
    upperTurn.premultiply(swingTurn.setFromUnitVectors(upperWas, direction.subVectors(elbow, shoulder).normalize()));
    forearmTurn.copy(handBone).multiply(handToForearm);
    pointing.copy(this.hand.position).normalize().applyQuaternion(forearmTurn);
    forearmTurn.premultiply(swingTurn.setFromUnitVectors(pointing, direction.subVectors(wrist, elbow).normalize()));
    this.upper.parent!.worldToLocal(this.upper.position.copy(shoulder));
    this.upper.quaternion.copy(this.upper.parent!.getWorldQuaternion(parentTurn).invert()).multiply(upperTurn);
    this.forearm.quaternion.copy(upperTurn).invert().multiply(forearmTurn);
    this.hand.quaternion.copy(forearmTurn).invert().multiply(handBone);

    if (!pose) return;
    for (const knuckle of this.knuckles) bendJoint(knuckle, share);
    for (const name of fingerNames) {
      const [knuckle, bend] = pose[name];
      const [first, second, third] = this.fingers[name];
      bendJoint(first, share, knuckle);
      bendJoint(second, share, bend);
      bendJoint(third, share, bend * tipBendShare);
    }
    const [under, spread, bend] = pose.thumb;
    bendJoint(this.thumb[0], share, under, spread);
    bendJoint(this.thumb[1], share, 0, 0, bend);
    bendJoint(this.thumb[2], share, 0, 0, bend);
  }

  /** Makes `grip` (a child of the part) the way the left hand holds the part right now, so the hand can go along with it. */
  holdPart(part: THREE.Object3D, grip: THREE.Object3D): void {
    grip.position.copy(part.worldToLocal(this.palmAt()));
    turn.copy(this.hand.getWorldQuaternion(handWas)).multiply(boneToHand.copy(this.handToBone).invert());
    grip.quaternion.copy(part.getWorldQuaternion(targetTurn).invert()).multiply(turn);
  }

  /** Where the left palm is now, in the scene's space. */
  palmAt(): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const now = this.hand.getWorldQuaternion(new THREE.Quaternion()).multiply(this.handToBone.clone().invert());
    return this.palmToWrist.clone().negate().applyQuaternion(now).add(this.hand.getWorldPosition(new THREE.Vector3()));
  }
}

const shoulder = new THREE.Vector3();
const elbow = new THREE.Vector3();
const wrist = new THREE.Vector3();
const toward = new THREE.Vector3();
const upperWas = new THREE.Vector3();
const palmAt = new THREE.Vector3();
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
const bent = new THREE.Quaternion();

/** Turns a joint `share` of the way from where it is to its open pose bent by so many degrees round each of its lines. */
function bendJoint(joint: Joint, share: number, ...degrees: number[]): void {
  bent.copy(joint.open);
  degrees.forEach((deg, i) => {
    if (deg !== 0) bent.multiply(swingTurn.setFromAxisAngle(joint.axes[i], THREE.MathUtils.degToRad(deg)));
  });
  joint.bone.quaternion.slerp(bent, share);
  joint.bone.position.lerp(joint.openAt, share);
}
