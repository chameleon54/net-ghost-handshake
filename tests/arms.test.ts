import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import armsFile from '../src/assets/viewmodel/view-arms.glb?inline';
import { armsConfig, rifleGrips } from '../src/config/hands';
import { Arms, blendFingers, handTurn, placeElbow, type Side } from '../src/weapons/viewmodel/arms';

// Rook's arms (7c.1): the elbow maths, and the real model's hands arriving where they are told to be.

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
    expect(shoulder.distanceTo(wrist)).toBeCloseTo(0.56 * armsConfig.longestReachShare);
    expect(elbow.distanceTo(wrist)).toBeCloseTo(0.24);
  });

  it('gives a real place even when the wrist is on the shoulder', () => {
    const elbow = v(0, 0, 0);
    placeElbow(v(0, 0, 0), v(0, 0, 0), 0.32, 0.24, v(0, -1, 0), elbow);
    expect(Number.isFinite(elbow.x + elbow.y + elbow.z)).toBe(true);
  });
});

describe('blendFingers', () => {
  it('goes from one pose to the other', () => {
    const [from, to] = [rifleGrips.guard.pose, rifleGrips.magazine.pose];
    expect(blendFingers(from, to, 0)).toEqual(from);
    expect(blendFingers(from, to, 1)).toEqual(to);
    expect(blendFingers(from, to, 0.5).index[0]).toBeCloseTo((from.index[0] + to.index[0]) / 2);
  });
});

describe('the arms model', async () => {
  const bytes = Uint8Array.from(atob(armsFile.slice(armsFile.indexOf(',') + 1)), (char) => char.charCodeAt(0));
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer, '');
  const arms = new Arms(scene);
  const bone = (name: string) => scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());

  for (const which of ['left', 'right'] as const satisfies readonly Side[]) {
    const letter = which === 'left' ? 'L' : 'R';
    it(`the ${which} hand arrives, turned as asked, on an arm of the same length`, () => {
      const at = v(which === 'left' ? -0.1 : 0.15, -0.2, -0.45);
      const [fingers, palm] = [v(0.3, 0.2, -1).normalize(), v(0, 1, 0.2).normalize()];
      arms.place(which, at, handTurn(fingers, palm), blendFingers(rifleGrips.guard.pose, rifleGrips.guard.pose, 0));
      expect(arms.palmAt(which).distanceTo(at)).toBeLessThan(1e-4);
      expect(bone(`f_middle01${letter}`).sub(bone(`hand${letter}`)).normalize().dot(fingers)).toBeGreaterThan(0.999);
      expect(bone(`forearm${letter}`).distanceTo(bone(`hand${letter}`))).toBeCloseTo(0.237, 2);
      expect(bone(`upper_arm${letter}`).distanceTo(bone(`forearm${letter}`))).toBeCloseTo(0.322, 2);
    });

    it(`the ${which} hand's fingers and thumb close toward the palm`, () => {
      const turn = handTurn(v(0, 0, -1), v(0, -1, 0));
      const height = (name: string) => bone(`${name}${letter}`).y;
      const open = { index: [0, 0], middle: [0, 0], ring: [0, 0], pinky: [0, 0], thumb: [0, 0, 0] } as const;
      const closed = { index: [60, 60], middle: [60, 60], ring: [60, 60], pinky: [60, 60], thumb: [40, 0, 0] } as const;
      arms.place(which, v(0, -0.2, -0.4), turn, open);
      scene.updateMatrixWorld(true);
      const names = ['f_index03', 'f_middle03', 'f_ring03', 'f_pinky03', 'thumb03'];
      const before = names.map(height);
      arms.place(which, v(0, -0.2, -0.4), turn, closed);
      scene.updateMatrixWorld(true);
      names.forEach((name, i) => expect(height(name), name).toBeLessThan(before[i] - 0.01)); // the palm faces down
    });
  }
});
