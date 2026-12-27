import { describe, expect, it } from 'vitest';
import { Box3, BoxGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Vector3, type InstancedMesh } from 'three';
import { lifeConfig } from '../src/config/life';
import { codeModelNames, codePrefix, signDefs } from '../src/data/codeModels';
import { checkLevel, levelToJson, type LevelData, type LevelDressing } from '../src/level/levelData';
import { addMarking, listGroups, locate, markingsGroupName, moveBy, pickAt, remove } from '../src/level/levelEdit';
import { propTriangleBudget } from '../src/level/modelFit';
import { drawDressing, flattenModel, type LoadedModel } from '../src/level/models';
import { livenCamera } from '../src/life/cameras';
import { buildCodeModel } from '../src/life/codeModels';
import { blinkLevel, Life } from '../src/life/life';
import { PropBody } from '../src/props/propBody';
import type { Prop, PropSystem } from '../src/props/props';
import { PropsView } from '../src/props/propsView';

const level = (): LevelData => ({
  formatVersion: 11,
  name: 'small',
  floor: { widthM: 10, depthM: 8, surfaces: [], hazards: [] },
  start: { id: 'start', xM: 0, zM: 3, yawDeg: 0 },
  dummies: [],
  spawns: [],
  boxes: [],
  dressing: [{ id: 'exit', model: 'code:sign-exit', xM: 0, yM: 2, zM: -3.9, yawDeg: 0, scale: 1 }],
  markings: [{ id: 'tape', kind: 'hazard-tape', xM: 1, yM: 0, zM: 1, widthM: 2, depthM: 0.1, yawDeg: 90 }],
  coverAdd: [],
  coverRemove: [],
  acousticZones: [],
  speakers: [],
  arrivals: [],
});

describe('signs of life (5.5d)', () => {
  it('a level may use models made in code and floor markings (format 11); an unknown code model is refused', () => {
    const checked = checkLevel(JSON.parse(JSON.stringify(level())));
    expect(checked.dressing[0].model).toBe('code:sign-exit');
    expect(checked.markings[0]).toEqual(level().markings[0]);
    expect(levelToJson(checked)).toContain('"markings": [\n    {"id":"tape","kind":"hazard-tape"');
    const bad = { ...level(), dressing: [{ ...level().dressing[0], model: 'code:no-such-thing' }], markings: [{ ...level().markings[0], kind: 'paint' }] };
    expect(() => checkLevel(bad)).toThrow(/dressing\[0\]\.model[\s\S]*markings\[0\]\.kind/);
    const { markings: _, ...older } = { ...level(), formatVersion: 10 };
    expect(checkLevel(older).markings).toEqual([]); // a version 10 file has none
  });

  it('every code model builds, inside the triangle budget, standing on its base', () => {
    for (const name of codeModelNames) {
      const model = buildCodeModel(codePrefix + name);
      expect(model.triangles, name).toBeGreaterThan(0);
      expect(model.triangles, name).toBeLessThan(propTriangleBudget);
      expect(model.bounds.min.y, name).toBeCloseTo(0, 3);
    }
    expect(() => buildCodeModel('code:nope')).toThrow();
    expect(signDefs.every((def) => !/[Aa]uthoriz/.test(def.lines.join(' ')))).toBe(true); // British spelling
  });

  it('fans and the beacon have a turning part; status lights carry light patterns', () => {
    for (const name of ['fan-wall', 'fan-top', 'beacon']) expect(buildCodeModel(codePrefix + name).parts.some((part) => part.spin), name).toBe(true);
    const blinks = buildCodeModel('code:status-panel').parts.map((part) => (part.material as MeshBasicMaterial).userData.blink).filter(Boolean);
    expect(new Set(blinks)).toEqual(new Set(['steady', 'activity', 'slow', 'quick']));
  });

  it('light patterns: steady stays on, a slow light is on half its blink, a pulse stays between off and on', () => {
    expect(blinkLevel('steady', 3.3, 0)).toBe(1);
    const samples = Array.from({ length: 200 }, (_, i) => blinkLevel('slow', (i * lifeConfig.slowBlinkSec) / 200, 0));
    expect(samples.filter((level) => level === 1).length).toBe(100);
    for (let t = 0; t < 2; t += 0.01) expect(blinkLevel('pulse', t, 0.3)).toBeGreaterThanOrEqual(0);
  });

  it('a fan on the wall turns: its blades copy is rewritten each update, the housing stays', () => {
    const models = new Map([['code:fan-wall', buildCodeModel('code:fan-wall')]]);
    const dressing: LevelDressing[] = [{ id: 'fan', model: 'code:fan-wall', xM: 2, yM: 2, zM: 0, yawDeg: 90, scale: 1 }];
    const drawing = drawDressing(dressing, models);
    const life = new Life(dressing, drawing, models);
    const read = (mesh: InstancedMesh) => {
      const m = new Matrix4();
      mesh.getMatrixAt(0, m);
      return m.elements.slice();
    };
    const [housing, , blades] = drawing.slots[0]!.meshes;
    const housingBefore = read(housing);
    life.update(0.1);
    const first = read(blades);
    life.update(0.1);
    expect(read(blades)).not.toEqual(first);
    expect(read(housing)).toEqual(housingBefore);
    const hub = new Vector3(0, 0.25, 0).applyMatrix4(new Matrix4().fromArray(read(blades)));
    expect(hub.x).toBeCloseTo(2, 3); // it turns round its hub, which stays put
    expect(hub.y).toBeCloseTo(2.25, 3);
  });

  it('a screen knocked off its place goes dark until a restart puts it back', () => {
    const display = new MeshBasicMaterial();
    display.userData.screen = true;
    const model: LoadedModel = { parts: [{ geometry: new PlaneGeometry(0.4, 0.3), material: display }], bounds: new Box3(new Vector3(-0.2, -0.15, 0), new Vector3(0.2, 0.15, 0)), triangles: 2 };
    const drawing = drawDressing([{ id: 'screen', model: 'screen', xM: 0, yM: 1, zM: 0, yawDeg: 0, scale: 1 }], new Map([['screen', model]]));
    const mesh = drawing.slots[0]!.meshes[0];
    const body = new PropBody(model.bounds, 1);
    body.centre.set(0, 1.15, 0);
    const prop = { index: 0, broken: false, dirty: true, cables: [] as Prop['cables'], body, homeCentre: body.centre.clone() } as Prop;
    const view = new PropsView({ props: [prop] } as unknown as PropSystem, drawing.slots);
    const red = () => mesh.instanceColor!.getX(0);
    view.update();
    expect(red()).toBe(1);
    body.centre.x += 0.5; // knocked across the desk
    prop.dirty = true;
    view.update();
    expect(red()).toBe(0);
    body.centre.copy(prop.homeCentre); // restart
    prop.dirty = true;
    view.update();
    expect(red()).toBe(1);
  });

  it('the editor adds, picks, moves, lists and deletes floor markings', () => {
    const added = addMarking(level(), -2, 0, 2);
    expect(locate(added.level, added.pick)?.list).toBe('markings');
    expect(pickAt(added.level, { x: -2, y: 3, z: 2 }, { x: 0, y: -1, z: 0 })).toBe(added.pick);
    const moved = moveBy(added.level, added.pick, 1, 4.5, 0);
    expect(moved.markings[1]).toMatchObject({ xM: -1, yM: 4.5 });
    expect(listGroups(moved, '').find((group) => group.name === markingsGroupName)?.entries.map((entry) => entry.id)).toEqual(['tape', added.pick]);
    expect(remove(moved, added.pick)!.markings.map((marking) => marking.id)).toEqual(['tape']);
  });
});

describe('security cameras (5.5g, decision 303)', () => {
  const box = () => new Mesh(new BoxGeometry(14, 28, 39), new MeshStandardMaterial());

  it('sweep round their wall plate (the +z end) and get a blinking red light', () => {
    const camera = livenCamera('prop-securitycamera', flattenModel(box()));
    expect(camera.parts.every((part) => part.spin?.sweepDeg === lifeConfig.cameraSweepDeg)).toBe(true);
    expect(camera.parts[0].spin!.centre.z).toBeCloseTo(19.5);
    const light = camera.parts[camera.parts.length - 1].material as MeshBasicMaterial;
    expect(light.userData.blink).toBe('slow');
  });

  it('leave other models alone', () => {
    const model = flattenModel(box());
    expect(livenCamera('prop-router', model)).toBe(model);
  });
});
