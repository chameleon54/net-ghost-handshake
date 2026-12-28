import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import armsFile from '../src/assets/viewmodel/view-arms.glb?inline';
import knifeFile from '../src/assets/viewmodel/view-knife.glb?inline';
import pistolFile from '../src/assets/viewmodel/view-pistol.glb?inline';
import rifleFile from '../src/assets/viewmodel/view-rifle.glb?inline';
import { pistolDraw, pistolJamSteps, pistolOwnInspect, pistolPutAway, pistolReloads } from '../src/config/pistolClips';
import { knifeClips, longestReachShare, pistolReloadClip, rifleReloadClip } from '../src/config/hands';
import { viewmodelConfigDefaults } from '../src/config/viewmodel';
import { Arms, handTurn, placeElbow } from '../src/weapons/viewmodel/arms';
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
  const arm = ['upperArm_l', 'lowerArm_l', 'hand_l'];
  const fingers = v(0.3, 0.2, -1);
  const point = new THREE.Object3D();
  point.position.set(-0.1, -0.2, -0.45);
  point.quaternion.copy(handTurn(fingers, v(0, 1, 0.2)));
  point.updateMatrixWorld(true);

  it('the left hand arrives at a grip, turned as asked, on an arm of the same length', () => {
    hold();
    const lengths = [bone(arm[0]).distanceTo(bone(arm[1])), bone(arm[1]).distanceTo(bone(arm[2]))];
    arms.reach(point);
    expect(arms.palmAt().distanceTo(point.position)).toBeLessThan(1e-4);
    expect(bone('middle_01_l').sub(bone('hand_l')).normalize().dot(fingers.clone().normalize())).toBeGreaterThan(0.999);
    expect(bone(arm[0]).distanceTo(bone(arm[1]))).toBeCloseTo(lengths[0], 4);
    expect(bone(arm[1]).distanceTo(bone(arm[2]))).toBeCloseTo(lengths[1], 4);
  });

  it('sent to where it already is, the arm stays as the clip has it', () => {
    hold();
    const before = arm.map(bone);
    const part = new THREE.Object3D();
    const grip = new THREE.Object3D();
    part.add(grip);
    arms.holdPart(part, grip);
    part.updateMatrixWorld(true);
    arms.reach(grip);
    scene.updateMatrixWorld(true);
    arm.forEach((name, i) => expect(bone(name).distanceTo(before[i]), name).toBeLessThan(1e-3));
  });
});

describe("the knife's clips", async () => {
  const [armsModel, knife] = await Promise.all([load(armsFile), load(knifeFile)]);
  const arms = new Arms(armsModel.scene, armsModel.animations);
  const clips = new ClipPlayer(knife.scene, knife.animations);
  const right = knife.scene.getObjectByName('right')!;
  const xAt = (clip: string, sec: number) => {
    clips.mix(clip, sec, 1);
    return right.position.x;
  };

  it('are as long as the game says', () => {
    expect(clips.lengthSec('draw')).toBeCloseTo(knifeClips.drawLengthSec, 2);
    knifeClips.slashes.forEach(({ lengthSec }, i) => expect(clips.lengthSec(`slash${i + 1}`)).toBeCloseTo(lengthSec, 2));
  });

  it('the first slash goes to the left', () => {
    const { fromSec } = knifeClips.slashes[0];
    expect(xAt('slash1', fromSec + 0.25)).toBeLessThan(xAt('slash1', fromSec) - 0.1);
  });

  it('the right hand can follow all of them', () => {
    for (const clip of ['idle', 'draw', 'slash1', 'slash2']) {
      for (let sec = 0; sec < clips.lengthSec(clip); sec += 0.05) {
        arms.clips.mix('pistol-hold', 0, 1);
        clips.mix(clip, sec, 1);
        knife.scene.updateMatrixWorld(true);
        arms.root.updateMatrixWorld(true);
        arms.reach(right, 'right');
        expect(arms.palmAt('right').distanceTo(right.getWorldPosition(v(0, 0, 0))), `${clip} ${sec}`).toBeLessThan(1e-3);
      }
    }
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
    arms.reach(grip);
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

  it("the pistol's magazine and slide move when its sounds and rules say so", async () => {
    const pistol = await load(pistolFile);
    const clips = new ClipPlayer(pistol.scene, pistol.animations);
    const [magazine, slide] = ['magazine', 'slide'].map((name) => pistol.scene.getObjectByName(name)!);
    const [magazineAt, slideAt] = [magazine.position.clone(), slide.position.clone()];
    const at = (sec: number) => {
      clips.mix('reload', sec, 1);
      clips.mix('slideHome', sec, 1);
      return { magazineM: magazine.position.distanceTo(magazineAt), slideM: slide.position.z - slideAt.z };
    };
    expect(at(pistolReloadClip.magazineOutSec - 0.03).magazineM).toBeLessThan(0.01);
    expect(at(pistolReloadClip.newMagazineSec).magazineM).toBeGreaterThan(0.2);
    expect(at(pistolReloadClip.magazineInSec).magazineM).toBeLessThan(0.012); // the last centimetre, as it clicks home
    expect(at(pistolReloadClip.handleReleasedSec).slideM).toBeCloseTo(viewmodelConfigDefaults.pistolSlideBackM, 3);
    expect(at(pistolReloadClip.handleReleasedSec + 0.07).slideM).toBeCloseTo(0, 3);
  });

  it.each([['rifle', () => rifleFile], ['pistol', () => pistolFile]])("the %s's magazine can be seen with two rounds, one and none", async (_, file) => {
    const { scene } = await load(file());
    for (const rounds of ['rounds2', 'rounds1', 'rounds0']) {
      let meshes = 0;
      scene.getObjectByName(rounds)!.traverse((object) => (meshes += object instanceof THREE.Mesh ? 1 : 0));
      expect(meshes, rounds).toBeGreaterThan(0);
    }
  });

  it('the pistol has every arm clip the rifle has, and its own ones, as long as the rules think they are', async () => {
    const pistol = await load(pistolFile);
    const names = armsModel.animations.map((clip) => clip.name);
    const rifleNames = names.filter((name) => !name.startsWith('pistol-'));
    const own = [...Object.values(pistolReloads), pistolDraw, pistolPutAway, ...pistolJamSteps, pistolOwnInspect];
    expect(names.filter((name) => name.startsWith('pistol-')).sort()).toEqual([...rifleNames, ...own.map(({ clip }) => clip)].map((name) => `pistol-${name}`).sort());
    for (const { clip, lengthSec } of own) {
      expect(armsModel.animations.find(({ name }) => name === `pistol-${clip}`)!.duration, clip).toBeCloseTo(lengthSec, 1);
      expect(pistol.animations.some(({ name }) => name === clip), clip).toBe(true);
    }
  });

  it('a clip that moves something the model lacks is an error, not a silent miss', () => {
    expect(() => new ClipPlayer(new THREE.Object3D(), rifle.animations)).toThrow(/does not have/);
  });
});
