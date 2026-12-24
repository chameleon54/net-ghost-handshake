import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import armsFile from '../src/assets/viewmodel/view-arms.glb?inline';
import rifleFile from '../src/assets/viewmodel/view-rifle.glb?inline';
import { longestReachShare, rifleGrips, rifleReloadClip } from '../src/config/hands';
import { viewmodelConfigDefaults } from '../src/config/viewmodel';
import { Arms, gripPoint, placeElbow } from '../src/weapons/viewmodel/arms';
import { ClipPlayer } from '../src/weapons/viewmodel/clips';

// Rook's arms (7c.1, 7c.1b): the elbow maths, the real model's left hand arriving where it is told to, and the clips.

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

describe('placeElbow', () => {
  it('keeps both arm lengths and bends to the asked side', () => {
    const [shoulder, wrist, elbow] = [v(0, 0, 0), v(0.1, 0.05, -0.4), v(0, 0, 0)];
    const down = v(0, -1, 0);
    placeElbow(shoulder, wrist, 0.32, 0.24, down, elbow);
    expect(elbow.distanceTo(shoulder)).toBeCloseTo(0.32);
    expect(elbow.distanceTo(wrist)).toBeCloseTo(0.24);
    expect(elbow.y).toBeLessThan(0); // never bent the other way
  });

  it('moves the shoulder, not the hand, when the wrist is out of reach', () => {
    const [shoulder, wrist, elbow] = [v(0, 0, 0), v(0, 0, -2), v(0, 0, 0)];
    placeElbow(shoulder, wrist, 0.32, 0.24, v(0, -1, 0), elbow);
    expect(wrist.z).toBe(-2);
    expect(shoulder.distanceTo(wrist)).toBeCloseTo(0.56 * longestReachShare);
    expect(elbow.distanceTo(wrist)).toBeCloseTo(0.24);
  });

  it('gives a real place even when the wrist is on the shoulder', () => {
    const elbow = v(0, 0, 0);
    placeElbow(v(0, 0, 0), v(0, 0, 0), 0.32, 0.24, v(0, -1, 0), elbow);
    expect(Number.isFinite(elbow.x + elbow.y + elbow.z)).toBe(true);
  });
});

const load = (file: string) => {
  const bytes = Uint8Array.from(atob(file.slice(file.indexOf(',') + 1)), (char) => char.charCodeAt(0));
  return new GLTFLoader().parseAsync(bytes.buffer, '');
};

describe('the arms model', async () => {
  const { scene, animations } = await load(armsFile);
  const arms = new Arms(scene, animations);
  const bone = (name: string) => scene.getObjectByName(name)!.getWorldPosition(v(0, 0, 0));
  const hold = () => {
    arms.clips.mix('hold', 0, 1);
    scene.updateMatrixWorld(true);
  };
  const names = ['index_03_l', 'middle_03_l', 'ring_03_l', 'pinky_03_l', 'thumb_03_l'];
  const arm = ['upperArm_l', 'lowerArm_l', 'hand_l'];
  const grip = { ...rifleGrips.handle, atM: [-0.1, -0.2, -0.45], fingers: [0.3, 0.2, -1], palm: [0, 1, 0.2] } as const;
  const space = new THREE.Object3D();
  const point = gripPoint(space, grip);
  space.updateMatrixWorld(true);

  it('the left hand arrives at a grip, turned as asked, on an arm of the same length', () => {
    hold();
    const lengths = [bone(arm[0]).distanceTo(bone(arm[1])), bone(arm[1]).distanceTo(bone(arm[2]))];
    arms.reach(point, 1, grip);
    expect(arms.palmAt().distanceTo(v(...grip.atM))).toBeLessThan(1e-4);
    expect(bone('middle_01_l').sub(bone('hand_l')).normalize().dot(v(...grip.fingers).normalize())).toBeGreaterThan(0.999);
    expect(bone(arm[0]).distanceTo(bone(arm[1]))).toBeCloseTo(lengths[0], 4);
    expect(bone(arm[1]).distanceTo(bone(arm[2]))).toBeCloseTo(lengths[1], 4);
  });

  it('leaves the clip without a jump: a tiny share moves the hand and its fingers a tiny bit', () => {
    hold();
    const before = [...arm, ...names].map(bone);
    arms.reach(point, 1e-4, grip);
    scene.updateMatrixWorld(true);
    [...arm, ...names].forEach((name, i) => expect(bone(name).distanceTo(before[i]), name).toBeLessThan(1e-3));
  });

  it('the fingers and the thumb close toward the palm', () => {
    const heights = (pose: typeof grip.pose | object) => {
      hold();
      arms.reach(point, 1, { ...grip, pose: pose as typeof grip.pose });
      scene.updateMatrixWorld(true);
      return names.map((name) => bone(name).y);
    };
    const open = heights({ index: [0, 0], middle: [0, 0], ring: [0, 0], pinky: [0, 0], thumb: [0, 0, 0] });
    const closed = heights({ index: [60, 60], middle: [60, 60], ring: [60, 60], pinky: [60, 60], thumb: [40, 0, 0] });
    names.forEach((name, i) => expect(closed[i], name).toBeGreaterThan(open[i] + (name === 'thumb_03_l' ? 0.002 : 0.01))); // the palm faces up; the open thumb is half under it already
  });
});

describe('the reload clips', async () => {
  const [armsModel, rifle] = await Promise.all([load(armsFile), load(rifleFile)]);
  const arms = new Arms(armsModel.scene, armsModel.animations);
  const gunClips = new ClipPlayer(rifle.scene, rifle.animations);
  const [magazine, handle] = ['magazine', 'handle'].map((name) => rifle.scene.getObjectByName(name)!);
  const bolt = rifle.scene.getObjectByName('bolt')!;
  const boltAt = bolt.position.clone();
  const [magazineAt, handleAt] = [magazine.position.clone(), handle.position.clone()];
  const at = (timeSec: number) => {
    arms.clips.mix('reload', timeSec, 1);
    gunClips.mix('reload', timeSec, 1);
  };

  it('the magazine is home at the moment the click is heard, and out of the gun when it is changed', () => {
    at(rifleReloadClip.magazineInSec);
    expect(magazine.position.distanceTo(magazineAt)).toBeLessThan(0.01);
    at(rifleReloadClip.newMagazineSec);
    expect(magazine.position.distanceTo(magazineAt)).toBeGreaterThan(0.2);
  });

  it('the charging handle is back when the pull is heard, and home at the end', () => {
    at(rifleReloadClip.handlePulledSec + 0.1);
    expect(handle.position.z - handleAt.z).toBeGreaterThan(0.04);
    at(rifleReloadClip.handleReleasedSec); // the clip takes the bolt over from being locked back, so it must hold it back here
    expect(bolt.position.z - boltAt.z).toBeGreaterThan(viewmodelConfigDefaults.rifleBoltBackM);
    at(rifleReloadClip.emptyLengthSec);
    expect(handle.position.distanceTo(handleAt)).toBeLessThan(0.005);
  });

  it('the hand goes along when code lifts the magazine it holds', () => {
    at(rifleReloadClip.newMagazineSec);
    arms.root.updateMatrixWorld(true);
    const part = new THREE.Object3D();
    part.position.copy(arms.palmAt());
    part.updateMatrixWorld(true);
    const grip = new THREE.Object3D();
    part.add(grip);
    arms.holdPart(part, grip);
    part.position.y += 0.2;
    part.rotation.x = 0.5;
    part.updateMatrixWorld(true);
    arms.reach(grip, 1, { swingM: [0, 0, 0] });
    expect(arms.palmAt().distanceTo(grip.getWorldPosition(v(0, 0, 0)))).toBeLessThan(0.002);
  });

  it('a shot throws the bolt back and brings it home', () => {
    let furthestM = 0;
    for (let sec = 0; sec <= gunClips.lengthSec('fire') + 0.02; sec += 0.01) {
      gunClips.mix('fire', sec, 1);
      furthestM = Math.max(furthestM, bolt.position.z - boltAt.z);
    }
    expect(furthestM).toBeGreaterThan(0.05);
    expect(bolt.position.distanceTo(boltAt)).toBeLessThan(0.002);
  });

  it('a movement laid over a pose moves it from that pose, and its start changes nothing', () => {
    const hand = armsModel.scene.getObjectByName('hand_r')!;
    const at = () => hand.getWorldPosition(v(0, 0, 0));
    arms.clips.mix('aimIn', arms.clips.lengthSec('aimIn'), 1);
    const aimed = at();
    arms.clips.add('walk', 0, 1);
    expect(at().distanceTo(aimed)).toBeLessThan(1e-5);
    arms.clips.add('walk', arms.clips.lengthSec('walk') * 0.4, 1);
    const movedM = at().distanceTo(aimed);
    expect(movedM).toBeGreaterThan(0.001);
    expect(movedM).toBeLessThan(0.03); // still at the eye, not thrown back to the walking clip's own pose
  });

  it('a clip that moves something the model lacks is an error, not a silent miss', () => {
    expect(() => new ClipPlayer(new THREE.Object3D(), rifle.animations)).toThrow(/does not have/);
  });
});
