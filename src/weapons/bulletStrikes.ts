import { Vector3 } from 'three';
import { impactConfig as config } from '../config/impacts';
import type { EventBus } from '../core/events';
import type { FloorZone, RoomBox } from '../data/greyboxRoom';
import { defaultMaterial, floorMaterial, materialDef, palette, type MaterialDef } from '../data/materials';
import type { PropSurface } from '../fx/bulletMarks';
import { distanceToBoxM } from '../level/boxShape';
import type { WeaponEvents } from './events';

/** A box as this needs it: with a model or without. */
type StruckBox = RoomBox & { model?: string };

/** What the material `equipment` is called where a kit model hides the box, or a loose prop was hit. */
const equipment = { struck: 'equipment', base: palette.labSeam } as const;

/** What the level is made of where a bullet landed: `normal` points out of the surface. */
export function struckMaterial(point: Vector3, normal: Vector3, boxes: readonly StruckBox[], floors: readonly FloorZone[]): Pick<MaterialDef, 'struck' | 'base'> {
  const [x, y, z] = [point.x - normal.x * config.underSurfaceM, point.y - normal.y * config.underSurfaceM, point.z - normal.z * config.underSurfaceM];
  if (y < 0) {
    const zone = floors.find((floor) => Math.abs(x - floor.xM) <= floor.widthM / 2 && Math.abs(z - floor.zM) <= floor.depthM / 2);
    return materialDef(floorMaterial[zone?.surface ?? 'bare'])!;
  }
  let nearest: StruckBox | null = null;
  let nearestM: number = config.nearestDrawnM;
  for (const box of boxes) {
    if (box.drawn === false || box.glass || box.kind === 'marker') continue;
    const awayM = distanceToBoxM(box, x, y, z);
    if (awayM >= nearestM) continue;
    nearest = box;
    nearestM = awayM;
  }
  if (!nearest || (nearest.model && !nearest.material)) return equipment;
  return materialDef(nearest.material ?? defaultMaterial(nearest.kind)) ?? equipment;
}

// Says what each bullet hit (5.8 part D): concrete, metal, tile or equipment, and its colour, as `bullet:struck`. What flies
// off, the mark and the sound listen to that. Loose props are equipment; their hole goes on their drawn shape.
export class BulletStrikes {
  /** Finds where a shot met a prop's drawn shape; set once the props' physics has loaded. */
  propSurface: PropSurface | null = null;
  private readonly point = new Vector3();
  private readonly normal = new Vector3();

  constructor(events: EventBus<WeaponEvents>, boxes: readonly StruckBox[], floors: readonly FloorZone[]) {
    events.on('shot:landed', ({ muzzle, end, hit, normal }) => {
      if (!hit) return;
      const on = this.propSurface?.(muzzle, end, this.point, this.normal) ?? null;
      const { struck, base } = on ? equipment : struckMaterial(end, normal, boxes, floors);
      const drawn = on !== null && on !== 'gap';
      events.emit('bullet:struck', { surface: struck, colour: base, position: drawn ? this.point : end, normal: drawn ? this.normal : normal, on });
    });
  }
}
