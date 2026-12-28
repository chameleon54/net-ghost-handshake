import { describe, expect, it } from 'vitest';
import { BoxGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Scene, Vector3 } from 'three';
import { BulletMarks, type MarkAnchor } from '../src/fx/bulletMarks';
import { EventBus } from '../src/core/events';
import { BulletStrikes } from '../src/weapons/bulletStrikes';
import type { WeaponEvents } from '../src/weapons/events';
import { PropsView } from '../src/props/propsView';
import type { PropSystem } from '../src/props/props';

describe('bullet holes on props (5.5g follow-up 2)', () => {
  const setup = (surface: MarkAnchor | 'gap' | null) => {
    const scene = new Scene();
    const events = new EventBus<WeaponEvents>();
    const marks = new BulletMarks(scene, events);
    new BulletStrikes(events, [], []).propSurface = (_muzzle, _end, point, normal) => {
      point.set(0, 1, 0.2); // the prop's drawn surface, in front of where the bullet stopped
      normal.set(0, 0, 1);
      return surface;
    };
    events.emit('shot:landed', { muzzle: new Vector3(0, 1, 5), end: new Vector3(0, 1, 0.5), hit: true, normal: new Vector3(0, 0, 1), shooter: 'player' });
    const shown = scene.children.filter((c): c is Mesh => c instanceof Mesh && c.visible);
    return { marks, shown };
  };

  it('a hole on a prop lands on its drawn surface and moves and turns with it', () => {
    const prop = { body: { centre: new Vector3(0, 1, 0), turn: new Quaternion() }, broken: false };
    const { marks, shown } = setup(prop);
    expect(shown).toHaveLength(1);
    expect(shown[0].position.z).toBeCloseTo(0.21, 3); // the surface point, lifted 1 cm off it
    prop.body.centre.set(3, 0.2, 0); // knocked over and away
    prop.body.turn.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
    marks.update();
    expect(shown[0].position.x).toBeCloseTo(3, 5);
    expect(shown[0].position.y).toBeCloseTo(0.2 - 0.21, 3); // its offset turned with the prop
    expect(shown[0].position.z).toBeCloseTo(0, 5);
  });

  it('a broken prop takes its holes with it', () => {
    const prop = { body: { centre: new Vector3(0, 1, 0), turn: new Quaternion() }, broken: false };
    const { marks, shown } = setup(prop);
    prop.broken = true;
    marks.update();
    expect(shown[0].visible).toBe(false);
  });

  it("no hole where the bullet met a prop's box but not its model, and the usual hole where no prop was", () => {
    expect(setup('gap').shown).toHaveLength(0);
    const { shown } = setup(null);
    expect(shown).toHaveLength(1);
    expect(shown[0].position.z).toBeCloseTo(0.51, 3); // the shot's own end
  });
});

describe("the props view finds where a shot met a prop's drawn model", () => {
  // One prop: a 0.4 m cube drawn as copy 1 of an instanced mesh, standing at (0, 1, 0), inside a physics box 1 m across.
  const mesh = new InstancedMesh(new BoxGeometry(0.4, 0.4, 0.4), new MeshBasicMaterial(), 2);
  mesh.setMatrixAt(0, new Matrix4().makeTranslation(9, 9, 9)); // another copy of the same model, elsewhere
  mesh.setMatrixAt(1, new Matrix4().makeTranslation(0, 1, 0));
  const prop = { index: 0, body: { centre: new Vector3(0, 1, 0), turn: new Quaternion(), half: new Vector3(0.5, 0.5, 0.5) }, broken: false };
  // The physics stops the bullet at the box's face (z 0.5) when the line passes within the box.
  const system = { propAlong: (origin: Vector3, direction: Vector3) => (Math.abs(origin.x) < 0.5 && direction.z < 0 ? prop : undefined) };
  const view = new PropsView(system as unknown as PropSystem, [{ meshes: [mesh], index: 1 }]);
  const point = new Vector3();
  const normal = new Vector3();

  it('on the model: the point on its face and the face pointing back at the shooter', () => {
    expect(view.surfaceHit(new Vector3(0.1, 1, 5), new Vector3(0.1, 1, 0.5), point, normal)).toBe(prop);
    expect(point.z).toBeCloseTo(0.2, 5);
    expect(normal.z).toBeCloseTo(1, 5);
  });

  it("through the air inside the prop's box: a gap; and no prop on the line: null", () => {
    expect(view.surfaceHit(new Vector3(0.35, 1, 5), new Vector3(0.35, 1, 0.5), point, normal)).toBe('gap');
    expect(view.surfaceHit(new Vector3(3, 1, 5), new Vector3(3, 1, 0.5), point, normal)).toBeNull();
  });
});
