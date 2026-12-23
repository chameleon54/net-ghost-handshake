import { Color, Matrix4, type InstancedMesh } from 'three';
import { lifeConfig } from '../config/life';
import type { DressingDrawing } from '../level/models';
import type { PropSystem } from './props';

// Draws the props where their bodies are (5.5e): each piece that moved or broke since the last frame has its copy in its
// model's instanced meshes rewritten. A broken piece is shrunk to nothing where it was, so it stays out of sight until a
// restart puts it back. A screen knocked off its place goes dark (5.5d, decision 299): its display's copy turns black.
export class PropsView {
  private readonly matrix = new Matrix4();
  private readonly touched = new Set<InstancedMesh>();
  private readonly dark = new Color(0, 0, 0);
  private readonly lit = new Color(1, 1, 1);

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
      const knocked = prop.broken || prop.body.centre.distanceTo(prop.homeCentre) > lifeConfig.screenDarkAfterMoveM;
      for (const mesh of slot.meshes) {
        mesh.setMatrixAt(slot.index, this.matrix);
        if (mesh.instanceColor) {
          mesh.setColorAt(slot.index, knocked ? this.dark : this.lit);
          mesh.instanceColor.needsUpdate = true;
        }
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
