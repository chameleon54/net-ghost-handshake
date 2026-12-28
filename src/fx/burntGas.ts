import { Color, type InstancedMesh } from 'three';
import { gasConfig, gasSign, gasTanks } from '../config/gas';
import type { EventBus } from '../core/events';
import type { LevelBox, LevelDressing } from '../level/levelData';
import type { DressingDrawing } from '../level/models';
import type { WeaponEvents } from '../weapons/events';
import { nextBuffer } from './spareBuffers';

const whole = new Color(1, 1, 1);
const burnt = new Color().setScalar(gasConfig.burntBrightness);

// Draws a gas store or bottle that exploded as a blackened shell (5.8 part C). It stays where it is: the store is cover,
// and cover does not change. The sign on it burns with it. Each has a colour of its own from the start (`instanced` in src/level/models.ts).
export class BurntGas {
  private readonly copies = new Map<string, { meshes: readonly InstancedMesh[]; index: number }[]>();

  constructor(events: EventBus<WeaponEvents>, boxes: readonly LevelBox[], boxMeshes: readonly InstancedMesh[], dressing: readonly LevelDressing[], { slots }: DressingDrawing) {
    const signsNear = ({ xM, zM }: { xM: number; zM: number }) =>
      slots.flatMap((slot, i) => (slot && dressing[i].model === gasSign && Math.hypot(dressing[i].xM - xM, dressing[i].zM - zM) < gasConfig.burntSignsM ? [slot] : []));
    dressing.forEach((item, i) => {
      const slot = slots[i];
      if (gasTanks[item.model] && slot) this.copies.set(item.id, [slot, ...signsNear(item)]);
    });
    // A box draws one copy of its model (it is not a "repeat" box), in the boxes' order.
    for (const model of Object.keys(gasTanks)) {
      const meshes = boxMeshes.filter(({ userData }) => userData.model === model);
      boxes.filter((box) => box.model === model).forEach((box, index) => this.copies.set(box.id, [{ meshes, index }, ...signsNear(box)]));
    }
    events.on('gas:exploded', ({ id }) => this.paint(id, burnt));
  }

  /** All as new (instant restart). */
  reset(): void {
    for (const id of this.copies.keys()) this.paint(id, whole);
  }

  private paint(id: string, colour: Color): void {
    for (const { meshes, index } of this.copies.get(id) ?? []) {
      for (const mesh of meshes) {
        if (!mesh.instanceColor) continue;
        mesh.instanceColor = nextBuffer(mesh.instanceColor);
        mesh.setColorAt(index, colour);
      }
    }
  }
}
