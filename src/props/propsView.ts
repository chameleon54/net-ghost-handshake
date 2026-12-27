import { Color, Matrix4, Mesh, Raycaster, Vector3, type InstancedMesh, type Intersection } from 'three';
import { lifeConfig } from '../config/life';
import { nextBuffer } from '../fx/spareBuffers';
import type { DressingDrawing } from '../level/models';
import type { MarkAnchor } from '../fx/bulletMarks';
import type { PropSystem } from './props';

// Draws the props where their bodies are (5.5e): each piece that moved or broke since the last frame has its copy in its
// model's instanced meshes rewritten. A broken piece is shrunk to nothing where it was, so it stays out of sight until a
// restart puts it back. A screen knocked off its place (5.5d, decision 299) or shot (5.8) goes dark: its display's copy turns black.
export class PropsView {
  private readonly matrix = new Matrix4();
  private readonly touched = new Set<InstancedMesh>();
  private readonly dark = new Color(0, 0, 0);
  private readonly lit = new Color(1, 1, 1);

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
      this.onMoved(prop.body.centre);
      const slot = this.slots[prop.index];
      if (!slot) continue;
      if (prop.broken) this.matrix.makeScale(0, 0, 0).setPosition(prop.body.centre);
      else prop.body.matrix(this.matrix);
      const dark = prop.broken || prop.screenOn === false || prop.body.centre.distanceTo(prop.homeCentre) > lifeConfig.screenDarkAfterMoveM;
      for (const mesh of slot.meshes) {
        if (!this.touched.has(mesh)) {
          this.touched.add(mesh);
          mesh.instanceMatrix = nextBuffer(mesh.instanceMatrix);
          if (mesh.instanceColor) mesh.instanceColor = nextBuffer(mesh.instanceColor);
        }
        mesh.setMatrixAt(slot.index, this.matrix);
        if (mesh.instanceColor) mesh.setColorAt(slot.index, dark ? this.dark : this.lit);
      }
    }
    for (const mesh of this.touched) mesh.computeBoundingSphere(); // a piece may have left the old sphere, which would cull it wrongly
    this.touched.clear();
  }
}
