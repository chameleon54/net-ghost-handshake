import { describe, expect, it } from 'vitest';
import { Mesh, Points, Scene, Vector3 } from 'three';
import { impactConfig, struckLooks, type Struck } from '../src/config/impacts';
import { EventBus } from '../src/core/events';
import { chamberLevel } from '../src/data/chamber';
import type { RoomBox } from '../src/data/greyboxRoom';
import { BulletMarks } from '../src/fx/bulletMarks';
import { ImpactFx } from '../src/fx/impactFx';
import { createRayHit } from '../src/level/collision';
import { buildGreybox } from '../src/level/greybox';
import { BulletStrikes, struckMaterial } from '../src/weapons/bulletStrikes';
import type { WeaponEvents } from '../src/weapons/events';

// 5.8 part D (decision 337): concrete, metal, tiles and equipment can be told apart when a bullet hits them.

const at = (x: number, y: number, z: number) => new Vector3(x, y, z);
const { boxes } = chamberLevel;
const { surfaces: floors } = chamberLevel.floor;
const { collision } = buildGreybox(boxes);

/** What a real bullet through the chamber's own collision hits. */
function shoot(from: Vector3, to: Vector3): Struck | null {
  const hit = createRayHit();
  if (!collision.raycast(from, to.clone().sub(from).normalize(), 60, hit)) return null;
  return struckMaterial(hit.point, hit.normal, boxes, floors).struck;
}

describe('what a bullet hit (5.8 part D)', () => {
  it('in the chamber: every solid box is hit as its own material, from the side and from above', () => {
    const seen = new Set<Struck>();
    for (const box of boxes) {
      if (box.glass || box.solid === false || box.drawn === false || box.yawDeg) continue;
      const topM = (box.yM ?? 0) + box.heightM;
      const got = struckMaterial(at(box.xM, topM, box.zM), at(0, 1, 0), [box], floors);
      seen.add(got.struck);
      // a neighbour that only touches it does not change the answer
      const side = at(box.xM + box.widthM / 2, topM - box.heightM / 2, box.zM);
      const touching: RoomBox = { kind: 'wall', material: got.struck === 'metal' ? 'concrete' : 'steel-plates', xM: side.x + 1, zM: box.zM, yM: box.yM, widthM: 2, depthM: 1, heightM: box.heightM };
      expect(struckMaterial(side, at(1, 0, 0), [touching, box], floors).struck, box.id).toBe(got.struck);
    }
    expect([...seen].sort()).toEqual(['concrete', 'equipment', 'metal']); // the tiles are the floor
  });

  it('the floor is what it is drawn as: tiles, or a patch of metal or concrete', () => {
    expect(shoot(at(0, 1.7, 11), at(0, 0, 10.5))).toBe('tile');
    for (const floor of floors) {
      const struck = struckMaterial(at(floor.xM, 0, floor.zM), at(0, 1, 0), [], floors).struck;
      expect(struck).toBe(floor.surface);
    }
  });

  it('a stair is hit as its drawn steps, not as the hidden ramp the bullet meets', () => {
    const ramps = boxes.filter(({ ramp }) => ramp);
    expect(ramps.length).toBeGreaterThan(0);
    for (const ramp of ramps) expect(shoot(at(ramp.xM, (ramp.yM ?? 0) + ramp.heightM + 0.5, ramp.zM), at(ramp.xM, 0, ramp.zM)), ramp.id).toBe('metal');
  });

  it('a turned box is found where it stands, and one with only a kit model is equipment', () => {
    const turned = { kind: 'prop', model: 'prop-locker', xM: 0, zM: 0, widthM: 4, depthM: 0.2, heightM: 2, yawDeg: 90 } as const;
    expect(struckMaterial(at(0.1, 1, 1.8), at(1, 0, 0), [turned], []).struck).toBe('equipment');
    expect(struckMaterial(at(0.1, 1, 1.8), at(1, 0, 0), [{ ...turned, material: 'steel-plates' }], []).struck).toBe('metal');
  });
});

describe('what each surface does (5.8 part D)', () => {
  const setUp = () => {
    const scene = new Scene();
    const events = new EventBus<WeaponEvents>();
    const fx = new ImpactFx(scene, events);
    const before = new Set(scene.children);
    const marks = new BulletMarks(scene, events);
    const strike = (surface: Struck, on: 'gap' | null = null) => events.emit('bullet:struck', { surface, colour: '#808080', position: at(0, 1, 0), normal: at(0, 0, 1), on });
    const flying = () => scene.children.filter((child): child is Points => child instanceof Points && child.visible);
    const holes = () => scene.children.filter((child): child is Mesh => child instanceof Mesh && !before.has(child) && child.visible);
    return { fx, marks, strike, flying, holes };
  };

  it('dust only off concrete and tiles, and a mark of its own for each', () => {
    const pictures = new Set<unknown>();
    for (const surface of Object.keys(struckLooks) as Struck[]) {
      const { strike, flying, holes } = setUp();
      strike(surface);
      expect(flying(), surface).toHaveLength(struckLooks[surface].dust ? 2 : 1);
      expect(holes()).toHaveLength(1);
      pictures.add(`${holes()[0].scale.x}`);
    }
    expect(pictures.size).toBe(4);
  });

  it('dust grows, hangs and is gone; a restart clears all; the air inside a prop\'s box gives nothing', () => {
    const { fx, marks, strike, flying, holes } = setUp();
    strike('equipment', 'gap');
    expect([flying().length, holes().length]).toEqual([0, 0]);
    strike('concrete');
    const size = () => Math.max(...flying().map(({ material }) => (material as unknown as { size: number }).size));
    const first = size();
    for (let i = 0; i < 20; i++) fx.update(1 / 60);
    expect(size()).toBeGreaterThan(first * 2);
    for (let i = 0; i < 60; i++) fx.update(1 / 60);
    expect(flying()).toHaveLength(0);
    for (let i = 0; i < impactConfig.bursts * 3; i++) strike('tile'); // more than the pool holds
    expect(flying().length).toBe(impactConfig.bursts * 2);
    fx.clear();
    marks.clear();
    expect([flying().length, holes().length]).toEqual([0, 0]);
  });

  it('a shot in the air or into a person strikes nothing; one into a loose prop strikes equipment', () => {
    const events = new EventBus<WeaponEvents>();
    const strikes = new BulletStrikes(events, boxes, floors);
    const got: string[] = [];
    events.on('bullet:struck', ({ surface, on }) => got.push(`${surface} ${on === 'gap' ? on : on ? 'prop' : 'level'}`));
    const shot = (hit: boolean) => events.emit('shot:landed', { muzzle: at(0, 1.7, 11), end: at(0, 0, 10.5), hit, normal: at(0, 1, 0), shooter: 'enemy' });
    shot(false);
    shot(true);
    strikes.propSurface = () => 'gap';
    shot(true);
    expect(got).toEqual(['tile level', 'equipment gap']);
  });
});
