import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { levelCover } from '../src/level/cover';
import { createRayHit } from '../src/level/collision';
import { buildGreybox } from '../src/level/greybox';
import { modelUnitM, planKitCopy } from '../src/level/kitCopy';
import { checkLevel, LevelError, levelToJson, type LevelBox, type LevelData } from '../src/level/levelData';
import { addDressing, addEquipment, duplicateMany, listGroups, dressingGroupName, moveMany, pickAt, picked, removeMany, turnMany } from '../src/level/levelEdit';
import { dressingMatrix, modelSizeM, tiltedBounds } from '../src/level/modelFit';
import { drawDressing, flattenModel, openShape, openShapes, type LoadedModel } from '../src/level/models';

// 5.5c Part 2 (decision 291): decoration (the `dressing` list, drawn only) and open boxes (bullets and sight meet the
// model's own triangles, so they pass its gaps; walking and routes still meet the box).

/** A level in the current format, as the checker gives it. */
const level = (extra: Partial<LevelData> = {}): LevelData =>
  checkLevel({
    formatVersion: 8,
    name: 'dressing',
    floor: { widthM: 20, depthM: 20, surfaces: [], hazards: [] },
    start: { id: 'start', xM: 0, zM: 5, yawDeg: 0 },
    dummies: [],
    spawns: [],
    boxes: [{ id: 'bench', label: 'bench', kind: 'prop', xM: 0, zM: 0, widthM: 2, depthM: 1, heightM: 1 }],
    dressing: [{ id: 'flask', model: 'prop-flask', xM: 0, yM: 1, zM: 0, yawDeg: 0, scale: 0.01 }],
    coverAdd: [],
    coverRemove: [],
    acousticZones: [],
    speakers: [],
    arrivals: [],
    ...extra,
  });

const problemsOf = (raw: unknown): readonly string[] => {
  try {
    checkLevel(raw);
    return [];
  } catch (error) {
    return (error as LevelError).problems;
  }
};

/**
 * A model shaped like shelves with no back and no front: two side posts (0.1 m thick) and nothing between, 1 m wide, 2 m
 * tall, 1 m deep, its base's middle at the origin. A ray along z through the middle passes; one into a post hits.
 */
function shelvesModel(): LoadedModel {
  const root = new THREE.Group();
  for (const x of [-0.45, 0.45]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2, 1), new THREE.MeshBasicMaterial());
    post.position.set(x, 1, 0);
    root.add(post);
  }
  return flattenModel(root);
}

/** An open cabinet box 1 x 1 x 2 m at the origin, drawn as the shelves model. */
const cabinet: LevelBox = { id: 'cabinet', label: 'cabinet', kind: 'prop', xM: 0, zM: 0, widthM: 1, depthM: 1, heightM: 2, model: 'prop-shelves', open: true };

describe('the level format, version 8', () => {
  it('reads and writes decoration and an open box', () => {
    const before = level({ boxes: [cabinet] });
    const again = checkLevel(JSON.parse(levelToJson(before)));
    expect(again.dressing).toEqual(before.dressing);
    expect(again.boxes[0].open).toBe(true);
    expect(levelToJson(before)).toContain('"dressing": [\n');
  });

  it('gives an older file an empty decoration list', () => {
    const old = JSON.parse(levelToJson(level())) as Record<string, unknown>;
    old.formatVersion = 7;
    delete old.dressing;
    expect(checkLevel(old).dressing).toEqual([]);
  });

  it('refuses an open box with no model, a bad decoration and an id used by a box and decoration', () => {
    const raw = JSON.parse(levelToJson(level())) as { boxes: object[]; dressing: object[] };
    raw.boxes.push({ id: 'shelf', label: 'shelf', kind: 'prop', xM: 5, zM: 5, widthM: 1, depthM: 1, heightM: 1, open: true });
    raw.dressing.push({ id: 'bench', model: 'flask.glb', xM: 0, yM: -1, zM: 0, yawDeg: 0, scale: 0 });
    expect(problemsOf(raw)).toEqual([
      "boxes[1] is open but has no model (the model's shape is what bullets meet)",
      'dressing[1].yM must be a number of 0 or more',
      'dressing[1].scale must be a number above 0',
      'dressing[1].model must be "prop-<name>" (a game model), "code:<name>" (made in code, src/data/codeModels.ts) or "kit:<folder>/<file>" (a kit being tried)',
      'dressing[1].id "bench" is used twice (ids must be unique)',
    ]);
  });
});

describe('open boxes (bullets pass the gaps of their model)', () => {
  const model = shelvesModel();
  const built = () => buildGreybox([cabinet], { size: { widthM: 20, depthM: 20 }, floors: [], hazards: [] }, new Set(), undefined, new Map([[cabinet, openShape(cabinet, model)]]));
  const along = new THREE.Vector3(0, 0, -1);

  it('lets a ray through the gap between the posts and stops one that meets a post', () => {
    const { collision } = built();
    expect(collision.rayDistance(new THREE.Vector3(0, 1, 3), along, 10)).toBe(Infinity);
    expect(collision.rayDistance(new THREE.Vector3(0.45, 1, 3), along, 10)).toBeCloseTo(2.5);
    const hit = createRayHit();
    expect(collision.raycast(new THREE.Vector3(0, 1, 3), along, 10, hit) && hit.point.y > 0).toBe(false); // a bullet: no wall, nor the floor
  });

  it('still blocks walking as its whole box', () => {
    const { collision } = built();
    const feet = new THREE.Vector3(0, 0, 0.6); // the capsule (0.3 m) reaches 0.3 m into the box's front
    collision.pushOut(feet, 0.3, 1.8, 5);
    expect(feet.z).toBeCloseTo(0.8, 2);
  });

  it('is never cover, and a box whose model did not load stays solid', () => {
    expect(levelCover(level({ boxes: [cabinet] }))).toEqual([]);
    expect(openShapes([cabinet], new Map())).toEqual(new Map());
    expect(openShapes([cabinet], new Map([['prop-shelves', model]])).has(cabinet)).toBe(true);
  });

  it('follows the copies of a repeat box', () => {
    const tall: LevelBox = { ...cabinet, heightM: 4, modelFit: 'repeat' };
    const shape = openShape(tall, model);
    shape.computeBoundingBox();
    expect(shape.boundingBox!.max.y).toBeCloseTo(4);
    expect(shape.boundingBox!.max.x).toBeCloseTo(0.5);
  });
});

describe('decoration', () => {
  it('stands its base on its spot at its real size, turned', () => {
    const bounds = new THREE.Box3(new THREE.Vector3(-31, 0, -10), new THREE.Vector3(31, 50, 10)); // centimetres
    const item = { xM: 2, yM: 1, zM: -3, yawDeg: 90, scale: 0.01 };
    const drawn = bounds.clone().applyMatrix4(dressingMatrix(item, bounds));
    expect(drawn.min.y).toBeCloseTo(1);
    expect(drawn.max.y).toBeCloseTo(1.5);
    expect(drawn.getCenter(new THREE.Vector3()).x).toBeCloseTo(2);
    expect(drawn.max.z - drawn.min.z).toBeCloseTo(0.62); // turned a quarter: its width now runs along z
    expect(modelSizeM(bounds, 0.01, 90)).toEqual({ widthM: expect.closeTo(0.2), heightM: expect.closeTo(0.5), depthM: expect.closeTo(0.62) });
  });

  it('tilted (decision 296), lies on its side resting on its spot, and keeps the tilt in the file', () => {
    const bounds = new THREE.Box3(new THREE.Vector3(-20, 0, -20), new THREE.Vector3(20, 80, 20)); // a stool, 0.8 m tall
    const item = { xM: 2, yM: 0, zM: -3, yawDeg: 0, scale: 0.01, tiltDeg: 90 };
    const drawn = bounds.clone().applyMatrix4(dressingMatrix(item, bounds));
    expect(drawn.min.y).toBeCloseTo(0);
    expect(drawn.max.y).toBeCloseTo(0.4); // its width is now its height
    expect(drawn.max.x - drawn.min.x).toBeCloseTo(0.8);
    expect(drawn.getCenter(new THREE.Vector3()).x).toBeCloseTo(2);
    expect(modelSizeM(tiltedBounds(bounds, 90), 0.01)).toEqual({ widthM: expect.closeTo(0.8), heightM: expect.closeTo(0.4), depthM: expect.closeTo(0.4) });
    const tilted = level({ dressing: [{ ...level().dressing[0], tiltDeg: 90 }] });
    expect(checkLevel(JSON.parse(levelToJson(tilted))).dressing[0].tiltDeg).toBe(90);
    expect(levelToJson(level({ dressing: [{ ...level().dressing[0], tiltDeg: 0 }] }))).not.toContain('tiltDeg'); // upright: left out
  });

  it('is drawn as instances, and left out when its model did not load', () => {
    const model = shelvesModel();
    const two = [...level().dressing, { ...level().dressing[0], id: 'flask-2', xM: 1 }];
    const { meshes, slots } = drawDressing(two, new Map([['prop-flask', model]]));
    expect(meshes).toHaveLength(model.parts.length);
    expect(meshes[0].count).toBe(2);
    expect(slots.map((slot) => slot?.index)).toEqual([0, 1]); // where each piece's copy is (5.5e)
    expect(slots[1]!.meshes).toEqual(meshes);
    expect(drawDressing(two, new Map())).toEqual({ meshes: [], slots: [null, null] });
  });

  it('takes its pack unit when placed: Lab Assets in centimetres, others in metres', () => {
    expect(modelUnitM('kit:Lab Assets/GLB/All/flask.glb')).toBe(0.01);
    expect(modelUnitM('kit:Some Pack/flask.glb')).toBe(1);
    expect(modelUnitM('prop-flask')).toBe(1);
  });

  it('is copied into the game with the kit models, and renamed', () => {
    const plan = planKitCopy(level({ dressing: [{ id: 'flask', model: 'kit:Lab Assets/GLB/All/glassware_flask.glb', xM: 0, yM: 1, zM: 0, yawDeg: 0, scale: 0.01 }] }));
    expect(plan.copies).toEqual([{ from: 'Lab Assets/GLB/All/glassware_flask.glb', to: 'prop-glassware-flask' }]);
    expect(plan.level.dressing[0].model).toBe('prop-glassware-flask');
  });
});

describe('editing decoration', () => {
  const origin = { x: 0, y: 3, z: 0 };
  const down = { x: 0, y: -1, z: 0 };

  it('is picked before the bench it stands on, by its model size once known', () => {
    expect(pickAt(level(), origin, down)).toBe('flask');
    expect(pickAt(level(), { x: 0.5, y: 3, z: 0 }, down)).toBe('bench'); // beyond the 0.3 m stand-in cube
    expect(pickAt(level(), { x: 0.5, y: 3, z: 0 }, down, () => ({ widthM: 1.2, heightM: 0.3, depthM: 0.3 }))).toBe('flask');
  });

  it('moves up and down but not below the floor, turns, copies and deletes like a box', () => {
    const moved = moveMany(level(), ['flask'], 1, -5, 0);
    expect(picked(moved, 'flask')).toMatchObject({ xM: 1, yM: 0 });
    expect(picked(turnMany(level(), ['flask']), 'flask')).toMatchObject({ yawDeg: 90 });
    const copied = duplicateMany(level(), ['flask'])!;
    expect(copied.level.dressing.map((item) => item.id)).toEqual(['flask', 'flask-2']);
    expect(removeMany(level(), ['flask'])!.dressing).toEqual([]);
  });

  it('is listed in its own folder', () => {
    const groups = listGroups(level(), '');
    expect(groups.find((group) => group.name === dressingGroupName)?.entries).toEqual([{ id: 'flask', label: 'prop-flask' }]);
    expect(listGroups(level(), 'flask').map((group) => group.name)).toEqual([dressingGroupName]);
  });

  it('is added with a free id; equipment becomes a solid box its model size, turned', () => {
    const added = addDressing(level(), { model: 'prop-flask', xM: 3, yM: 0, zM: 3, yawDeg: 0, scale: 0.01 }, 'flask');
    expect(added.pick).toBe('flask-2');
    const equipment = addEquipment(level(), { model: 'prop-cabinet', label: 'cabinet', xM: 4, yM: 0, zM: 4, yawDeg: 450, widthM: 0.62, depthM: 0.31, heightM: 0.62 }, 'bench');
    expect(equipment.pick).toBe('bench-2');
    expect(picked(equipment.level, 'bench-2')).toEqual({ id: 'bench-2', kind: 'prop', model: 'prop-cabinet', label: 'cabinet', xM: 4, zM: 4, widthM: 0.62, depthM: 0.31, heightM: 0.62, yawDeg: 90 });
  });
});
