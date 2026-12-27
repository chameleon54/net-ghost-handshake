import { Color, Matrix4, Mesh, Quaternion, Raycaster, Vector3, type InstancedMesh, type Intersection, type Material } from 'three';
import { lifeConfig } from '../config/life';
import { nextBuffer } from '../fx/spareBuffers';
import type { DressingDrawing } from '../level/models';
import type { MarkAnchor } from '../fx/bulletMarks';
import type { Prop, PropCable, PropSystem } from './props';

const up = new Vector3(0, 1, 0);

// Draws the props where their bodies are (5.5e): each piece that moved or broke since the last frame has its copy in its
// model's instanced meshes rewritten. A broken piece is shrunk to nothing where it was, so it stays out of sight until a
// restart puts it back. A cable is drawn from where it is tied to where its lamp is now (5.8 part A2). A screen knocked off its place (5.5d, decision 299) or shot (5.8) goes dark: its display's copy turns black.
export class PropsView {
  private readonly matrix = new Matrix4();
  private readonly touched = new Set<InstancedMesh>();
  private readonly dark = new Color(0, 0, 0);
  private readonly lit = new Color(1, 1, 1);

  private readonly cableMatrix = new Matrix4();
  private readonly toTop = new Matrix4();
  private readonly cableTurn = new Quaternion();
  private readonly cableEnd = new Vector3();
  private readonly cableScale = new Vector3();

  // For `surfaceHit`: one drawn copy of a model at a time, raycast on its own.
  private readonly raycaster = new Raycaster();
  private readonly probe = new Mesh();
  private readonly hits: Intersection[] = [];
  private readonly direction = new Vector3();

  constructor(
    private readonly system: PropSystem,
    private readonly slots: DressingDrawing['slots'],
    /** Told where each piece is that moved or broke (its shadow must be drawn again). */
    private readonly onMoved: (at: Vector3) => void = () => {},
  ) {}

  /**
   * Where a shot from `muzzle` to `end` met a prop's drawn model (5.5g follow-up 2), written into `point` and `normal`
   * (facing the shooter): the prop, so a bullet hole can stick to it; 'gap' if it met the prop's physics box but not the
   * model inside it (a chair's box is mostly air), so no hole is left hanging there; null if no prop is on the line.
   */
  readonly surfaceHit = (muzzle: Vector3, end: Vector3, point: Vector3, normal: Vector3): MarkAnchor | 'gap' | null => {
    const lengthM = this.direction.subVectors(end, muzzle).length();
    if (lengthM < 1e-6) return null;
    this.direction.divideScalar(lengthM);
    const prop = this.system.propAlong(muzzle, this.direction, lengthM);
    if (!prop) return null;
    const slot = this.slots[prop.index];
    if (!slot) return 'gap';
    this.raycaster.set(muzzle, this.direction);
    this.raycaster.far = lengthM + 2 * prop.body.half.length(); // the model is inside the box the bullet stopped at
    let nearestM = Infinity;
    for (const mesh of slot.meshes) {
      mesh.getMatrixAt(slot.index, this.matrix);
      this.probe.geometry = mesh.geometry;
      this.probe.material = mesh.material;
      this.probe.matrixWorld.multiplyMatrices(mesh.matrixWorld, this.matrix);
      this.hits.length = 0;
      this.raycaster.intersectObject(this.probe, false, this.hits);
      const first = this.hits[0];
      if (!first?.face || first.distance >= nearestM) continue;
      nearestM = first.distance;
      point.copy(first.point);
      normal.copy(first.face.normal).transformDirection(this.probe.matrixWorld);
      if (normal.dot(this.direction) > 0) normal.negate();
    }
    return nearestM < Infinity ? prop : 'gap';
  };

  update(): void {
    for (const prop of this.system.props) {
      if (!prop.dirty) continue;
      prop.dirty = false;
      if (prop.cables.length === 0) this.onMoved(prop.body.centre); // a hanging light casts no shadow
      const slot = this.slots[prop.index];
      if (!slot) continue;
      if (prop.broken) this.matrix.makeScale(0, 0, 0).setPosition(prop.body.centre);
      else prop.body.matrix(this.matrix);
      const dark = prop.broken || prop.screenOn === false || prop.body.centre.distanceTo(prop.homeCentre) > lifeConfig.screenDarkAfterMoveM;
      slot.meshes.forEach((mesh, part) => {
        const shaded = mesh.instanceColor !== null && (mesh.material as Material).userData.screen; // a lamp's light is src/life/life.ts's
        if (!this.touched.has(mesh)) {
          this.touched.add(mesh);
          mesh.instanceMatrix = nextBuffer(mesh.instanceMatrix);
          if (shaded) mesh.instanceColor = nextBuffer(mesh.instanceColor!);
        }
        const cable = prop.cables.find((candidate) => candidate.part === part);
        mesh.setMatrixAt(slot.index, cable ? this.cableAt(prop, cable) : this.matrix);
        if (shaded) mesh.setColorAt(slot.index, dark ? this.dark : this.lit);
      });
    }
    for (const mesh of this.touched) mesh.computeBoundingSphere(); // a piece may have left the old sphere, which would cull it wrongly
    this.touched.clear();
  }

  /** Where a cable's copy is drawn: made upright `lengthM` long, now from its top to the lamp; nothing once it has snapped. */
  private cableAt(prop: Prop, cable: PropCable): Matrix4 {
    if (!cable.joint) return this.cableMatrix.makeScale(0, 0, 0).setPosition(cable.top);
    const end = this.cableEnd.copy(cable.end).applyQuaternion(prop.body.turn).add(prop.body.centre);
    const along = this.cableScale.subVectors(cable.top, end);
    const lengthM = along.length();
    this.cableTurn.setFromUnitVectors(up, along.divideScalar(Math.max(lengthM, 1e-6)));
    // its shape has its upper end at the part's own `top`: that point goes to where it is tied
    this.cableMatrix.compose(cable.top, this.cableTurn, this.cableScale.set(1, lengthM / cable.lengthM, 1));
    return this.cableMatrix.multiply(this.toTop.makeTranslation(-cable.shapeTop.x, -cable.shapeTop.y, -cable.shapeTop.z));
  }
}
