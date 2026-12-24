import { InstancedMesh, Matrix4 } from 'three';
import { expect, it } from 'vitest';
import { nextBuffer } from '../src/fx/spareBuffers';

it('rewrites go round three copies, each holding everything written so far', () => {
  const mesh = new InstancedMesh(undefined, undefined, 2);
  const read = new Matrix4();
  const used = [mesh.instanceMatrix];
  mesh.setMatrixAt(1, new Matrix4().makeTranslation(9, 0, 0)); // a copy no rewrite below touches
  for (let i = 1; i <= 6; i++) {
    mesh.instanceMatrix = nextBuffer(mesh.instanceMatrix);
    expect(mesh.instanceMatrix).not.toBe(used.at(-1));
    expect(mesh.instanceMatrix.version).toBeGreaterThan(0); // marked to be sent
    mesh.setMatrixAt(0, new Matrix4().makeTranslation(i, 0, 0));
    used.push(mesh.instanceMatrix);
    mesh.getMatrixAt(0, read);
    expect(read.elements[12]).toBe(i);
    mesh.getMatrixAt(1, read);
    expect(read.elements[12]).toBe(9);
  }
  expect(new Set(used).size).toBe(3);
  expect(used[3]).toBe(used[0]);
});
