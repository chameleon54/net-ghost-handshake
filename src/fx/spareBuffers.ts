import type { BufferAttribute, BufferGeometry } from 'three';

// Data that is rewritten while playing (moving copies, flying pieces) goes to the graphics chip again each time. Overwriting
// the list the chip may still be reading for the last frame makes the game wait, about 3 ms on integrated graphics whatever
// the list's size. So there are three copies of such a list, and each rewrite uses the next one.

const nextOf = new WeakMap<BufferAttribute, BufferAttribute>();

/**
 * The copy to write into now, holding what `current` holds and marked to be sent. Put it where `current` was, then write:
 * `mesh.instanceMatrix = nextBuffer(mesh.instanceMatrix)`. The spare copies are made at the first call.
 */
export function nextBuffer<T extends BufferAttribute>(current: T): T {
  let next = nextOf.get(current);
  if (!next) {
    next = current.clone();
    const last = current.clone();
    nextOf.set(current, next).set(next, last).set(last, current);
  }
  next.array.set(current.array);
  next.needsUpdate = true;
  return next as T; // a clone of a T
}

/** The same for a shape whose points move (sparks, streaks): the shape's positions, ready to be rewritten. */
export function nextPositions(geometry: BufferGeometry): BufferAttribute {
  const position = nextBuffer(geometry.getAttribute('position') as BufferAttribute);
  geometry.setAttribute('position', position);
  return position;
}
