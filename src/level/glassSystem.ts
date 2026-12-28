import { Vector3 } from 'three';
import type { EventBus } from '../core/events';
import type { WeaponEvents } from '../weapons/events';
import type { GreyboxLevel } from './greybox';
import type { GlassChange, GlassPane } from './glass';
import type { Navigation } from './navigation';

// Turns shots and blasts into broken glass (5.4, piece by piece since 5.6C; level.md "Breakable glass"). Every bullet, Rook's
// or an enemy's, that flies through standing glass knocks pieces out (`shot:landed` carries the line it flew); a grenade
// blast shatters every sheet in its radius, and a grenade in flight smashes the sheet it meets and flies on (5.7, decision 329). When a hole is wide enough to walk through, or a sheet is gone, the walking
// collision and the navigation mesh follow, and `glass:cracked` or `glass:broken` tells the effects, the sound and the noise.
// shortcut: the line counted is from the muzzle (a shot from Rook's gun), not his eye, so a pane brushed at a grazing angle
// right beside the gun may count or miss by a hair; fine for glass.
export class GlassSystem {
  private readonly point = new Vector3();
  private readonly direction = new Vector3();

  constructor(
    private readonly events: EventBus<WeaponEvents>,
    private readonly level: Pick<GreyboxLevel, 'glass' | 'collision' | 'glassGeometry'>,
    private readonly navigation: Navigation,
  ) {
    const { glass } = this.level;
    events.on('shot:landed', ({ muzzle, end, shooter }) => {
      this.direction.subVectors(end, muzzle).normalize();
      for (const pane of glass.panes) {
        const at = glass.crossing(pane, muzzle, end, this.point);
        if (at) this.tell(pane, glass.hit(pane, at), shooter);
      }
    });
    events.on('grenade:flew', ({ from, to, by }) => {
      for (const pane of glass.panes) {
        if (!glass.crossing(pane, from, to, this.point)) continue;
        this.direction.subVectors(to, from).normalize();
        this.tell(pane, glass.shatter(pane), by);
      }
    });
    events.on('grenade:exploded', ({ position, radiusM, source }) => {
      for (const pane of glass.inBlast(position, radiusM + (source ? source.widthM / 2 : 0))) {
        pane.bounds.clampPoint(position, this.point); // about the edge of the pane nearest the blast
        this.direction.set(pane.box.xM - position.x, (pane.box.yM ?? 0) + pane.box.heightM / 2 - position.y, pane.box.zM - position.z).normalize(); // blown away from it
        this.tell(pane, glass.shatter(pane), 'blast');
      }
    });
  }

  /** Every pane whole again, for a new run (instant restart). */
  reset(): void {
    const hit = this.level.glass.panes.filter((pane) => pane.pieces.length > 0);
    this.level.glass.reset();
    this.level.collision.setGlass(this.level.glassGeometry());
    for (const pane of hit) this.navigation.setPane(pane.id, pane.blocks);
  }

  private tell(pane: GlassPane, { fallen, blocksChanged }: GlassChange, by: 'player' | 'enemy' | 'blast'): void {
    if (blocksChanged) {
      this.level.collision.setGlass(this.level.glassGeometry());
      this.navigation.setPane(pane.id, pane.blocks);
    }
    this.events.emit(pane.broken ? 'glass:broken' : 'glass:cracked', { pane, position: this.point, direction: this.direction, fallen, by });
  }
}
