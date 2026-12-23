import { Matrix4, type InstancedMesh } from 'three';
import type { DressingDrawing } from '../level/models';
import type { PropSystem } from './props';

// Draws the props where their bodies are (5.5e): each piece that moved or broke since the last frame has its copy in its
// model's instanced meshes rewritten. A broken piece is shrunk to nothing where it was, so it stays out of sight until a
// restart puts it back.
export class PropsView {
  private readonly matrix = new Matrix4();
  private readonly touched = new Set<InstancedMesh>();

  constructor(
    private readonly system: PropSystem,
    private readonly slots: DressingDrawing['slots'],
  ) {}

  update(): void {
    for (const prop of this.system.props) {
      if (!prop.dirty) continue;
      prop.dirty = false;
      const slot = this.slots[prop.index];
      if (!slot) continue;
      if (prop.broken) this.matrix.makeScale(0, 0, 0).setPosition(prop.body.centre);
      else prop.body.matrix(this.matrix);
      for (const mesh of slot.meshes) {
        mesh.setMatrixAt(slot.index, this.matrix);
        this.touched.add(mesh);
      }
    }
    for (const mesh of this.touched) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere(); // a piece may have left the old sphere, which would cull it wrongly
    }
    this.touched.clear();
  }
}
