import { Vector3 } from 'three';
import { gasConfig as config, gasTanks, type BlastPower } from '../config/gas';
import type { EventBus } from '../core/events';
import type { LevelCollision } from '../level/collision';
import type { LevelBox, LevelDressing } from '../level/levelData';
import { dressingMatrix } from '../level/modelFit';
import type { LoadedModel } from '../level/models';
import type { WeaponEvents } from '../weapons/events';
import { blastDistanceM, nearestOnBox, type Blast } from '../weapons/grenade/blast';

/** The gas store or a single bottle. */
interface Tank {
  readonly id: string;
  readonly power: BlastPower;
  /** The solid box it is, if it is one: its blast starts at that box's surface. */
  readonly box?: LevelBox;
  readonly centre: Vector3;
  /** Just over its top: what enemies see burning and run from. */
  readonly danger: Vector3;
  /** Where the flame's light is while it burns. */
  readonly light: Vector3;
  hits: number;
  /** How long it still burns, or null if it does not. */
  burnLeftSec: number | null;
  exploded: boolean;
  /** Rook lit it: what it hurts is his doing. */
  byPlayer: boolean;
}

/** Where something burns, and how far on it is (0 to 1), for the light. */
export interface Fire {
  readonly at: Vector3;
  readonly share: number;
}

// Gas that explodes (5.8 part C, decisions 331 and 336): hits add up, then it burns for a while as a warning, then it goes
// off like a grenade. A blast that reaches a tank lights it, so one can set off the next. While it burns it counts as a
// live grenade to the enemies (`burning`), so they run from it and take no cover near it. What is left still stands.
export class Gas {
  private readonly tanks: Tank[] = [];
  private readonly point = new Vector3();
  private readonly way = new Vector3();
  private readonly dangers: Vector3[] = [];

  constructor(
    private readonly events: EventBus<WeaponEvents>,
    dressing: readonly LevelDressing[],
    boxes: readonly LevelBox[],
    models: ReadonlyMap<string, LoadedModel>,
    private readonly collision: LevelCollision,
    /** Sets off a blast that hurts, breaks and is heard (the grenade system's `explode`). */
    private readonly explode: (position: Vector3, byPlayer: boolean, power: BlastPower, source?: LevelBox) => void,
  ) {
    const add = (id: string, power: BlastPower, centre: Vector3, topM: number, box?: LevelBox): void => {
      const danger = new Vector3(centre.x, topM + config.dangerUpM, centre.z);
      this.tanks.push({ id, power, box, centre, danger, light: new Vector3(), hits: 0, burnLeftSec: null, exploded: false, byPlayer: false });
    };
    for (const box of boxes) {
      const power = gasTanks[box.model ?? ''];
      const bottomM = box.yM ?? 0;
      if (power) add(box.id, power, new Vector3(box.xM, bottomM + box.heightM / 2, box.zM), bottomM + box.heightM, box);
    }
    for (const item of dressing) {
      const power = gasTanks[item.model];
      const model = models.get(item.model);
      if (!power || !model) continue;
      const bounds = model.bounds.clone().applyMatrix4(dressingMatrix(item, model.bounds));
      add(item.id, power, bounds.getCenter(new Vector3()), bounds.max.y);
    }
    events.on('gas:hit', ({ id, position, direction, by }) => {
      const tank = this.tanks.find((candidate) => candidate.id === id);
      if (tank && ++tank.hits >= config.hitsToBurn) this.light(tank, position, direction, by === 'player');
    });
    events.on('grenade:exploded', (blast) => this.blast(blast));
  }

  update(dtSec: number): void {
    for (const tank of this.tanks) {
      if (tank.burnLeftSec === null) continue;
      tank.burnLeftSec -= dtSec;
      if (tank.burnLeftSec > 0) continue;
      tank.burnLeftSec = null;
      tank.exploded = true;
      this.events.emit('gas:exploded', { id: tank.id, position: tank.danger });
      this.explode(tank.centre, tank.byPlayer, tank.power, tank.box);
    }
  }

  /** Where gas burns now, for the enemies to run from. The array is reused. */
  burning(): readonly Vector3[] {
    this.dangers.length = 0;
    for (const { burnLeftSec, danger } of this.tanks) if (burnLeftSec !== null) this.dangers.push(danger);
    return this.dangers;
  }

  /** The fire nearest its end, or null. */
  get fire(): Fire | null {
    let next: Tank | null = null;
    for (const tank of this.tanks) if (tank.burnLeftSec !== null && (next === null || tank.burnLeftSec < next.burnLeftSec!)) next = tank;
    return next && { at: next.light, share: 1 - next.burnLeftSec! / config.burnSec };
  }

  /** Whole, full and not burning (instant restart). */
  reset(): void {
    for (const tank of this.tanks) {
      tank.hits = 0;
      tank.burnLeftSec = null;
      tank.exploded = false;
    }
  }

  private blast(blast: Blast): void {
    for (const tank of this.tanks) {
      if (tank.box) nearestOnBox(tank.box, blast.position, this.point);
      else this.point.copy(tank.centre);
      if (tank.exploded || blastDistanceM(blast, this.point, this.collision) === Infinity) continue;
      this.light(tank, this.point, this.way.subVectors(blast.position, this.point).normalize(), blast.byPlayer ?? false);
    }
  }

  private light(tank: Tank, hole: Vector3, direction: Vector3, byPlayer: boolean): void {
    if (tank.exploded || tank.burnLeftSec !== null) return;
    tank.burnLeftSec = config.burnSec;
    tank.byPlayer = byPlayer;
    tank.light.copy(hole).addScaledVector(direction, config.lightOutM);
    this.events.emit('gas:lit', { id: tank.id, position: hole, direction, top: tank.danger });
  }
}
