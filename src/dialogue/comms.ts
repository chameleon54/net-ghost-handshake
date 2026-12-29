import { dialogueConfig } from '../config/dialogue';
import type { EventBus } from '../core/events';
import type { TriggerName } from '../data/dialogue';
import type { CalloutKind, WeaponEvents } from '../weapons/events';
import type { Dialogue, Shouter } from './dialogue';
import type { RookGun } from './shouts';
import { Vitals, type Tracker } from './vitals';

/** What PP sees through the tracker and the cameras. */
export interface Watched extends Tracker {
  readonly squad: readonly Shouter[];
  /** The gun in Rook's hands. */
  readonly gun: () => RookGun | null;
  /** The angle from where Rook looks to a point: 0 ahead, growing to his right. */
  readonly bearingRad: (x: number, z: number) => number;
  /** Is a live enemy grenade close to him? */
  readonly grenadeNear: () => boolean;
}

const flankLines = ['flank_warning_left', 'flank_warning_right', 'flank_warning_behind', 'pincer_warning'] as const satisfies readonly TriggerName[];
type FlankLine = (typeof flankLines)[number];
interface Flank {
  readonly by: Shouter;
  readonly spot: { readonly xM: number; readonly zM: number };
  sec: number;
}

const pushes: readonly CalloutKind[] = ['player_dry', 'player_reloading', 'player_jammed'];
/** He is still on his way, and has not been for so long that a warning would be old news. */
const underWay = ({ by, sec }: Flank): boolean => by.awake && by.state === 'flank' && sec <= dialogueConfig.flankWarnLatestSec;
const isDue = ({ sec }: Flank): boolean => sec >= dialogueConfig.flankWarnDelaySec;

// What PP tells Rook in a fight (6.3, decision 355): how he is (`Vitals`) and what is coming. Each line is asked for when its
// event really happens and checked again before it is said. A flank is warned of a moment after it starts, from where Rook
// looks when the line begins: the enemies call their own left. Rules only, on game time.
export class Comms {
  private readonly vitals: Vitals;
  /** Flanks PP has not warned of yet. */
  private flanks: Flank[] = [];
  private grenadeWasNear = false;

  constructor(
    events: EventBus<WeaponEvents>,
    private readonly dialogue: Dialogue<TriggerName>,
    private readonly watched: Watched,
  ) {
    const { squad, gun } = watched;
    this.vitals = new Vitals(watched, (line, stillTrue) => dialogue.trigger(line, null, stillTrue));
    events.on('player:damaged', () => this.vitals.hurt());
    events.on('player:healed', () => this.vitals.healed());
    events.on('enemy:flanks', ({ by, spot }) => {
      this.flanks = [...this.flanks.filter((flank) => flank.by !== by), { by, spot, sec: 0 }];
    });
    events.on('enemy:callout', ({ kind }) => {
      const comes = () => squad.some(({ awake, state }) => awake && (state === 'advance' || state === 'flank'));
      if (pushes.includes(kind)) dialogue.trigger('enemy_pushing', null, comes);
    });
    events.on('weapon:jammed', () => dialogue.trigger('weapon_jammed', null, () => gun()?.jammed === true));
    events.on('weapon:empty-click', () => {
      const empty = () => gun()?.magazines.loadedRounds === 0 && gun()?.reloading === false;
      dialogue.trigger('mag_empty', null, empty);
    });
    events.on('dialogue:started', ({ trigger }) => {
      if (flankLines.some((line) => line === trigger)) this.flanks = this.flanks.filter((flank) => !isDue(flank));
    });
  }

  /** Once per game update, before the dialogue's. */
  update(dtSec: number): void {
    this.vitals.update(dtSec);
    const near = this.watched.grenadeNear();
    if (near && !this.grenadeWasNear) this.dialogue.trigger('grenade_incoming', null, this.watched.grenadeNear);
    this.grenadeWasNear = near;

    for (const flank of this.flanks) flank.sec += dtSec;
    this.flanks = this.flanks.filter(underWay);
    const due = this.flanks.filter(isDue);
    if (due.length === 0) return;
    // Asked again each update until it is said: Rook may turn while it waits.
    const line = this.flankLine(due);
    this.dialogue.trigger(line, null, () => due.every(underWay) && this.flankLine(due) === line);
  }

  /** Nothing pending and nothing remembered (death and restart). */
  clear(): void {
    this.vitals.clear();
    this.flanks = [];
    this.grenadeWasNear = false;
  }

  /** Two at once, or the side of Rook where the one will come out. */
  private flankLine(due: readonly Flank[]): FlankLine {
    if (due.length > 1) return 'pincer_warning';
    const angleRad = this.watched.bearingRad(due[0].spot.xM, due[0].spot.zM);
    if (Math.abs(angleRad) > (dialogueConfig.behindFromDeg * Math.PI) / 180) return 'flank_warning_behind';
    return angleRad < 0 ? 'flank_warning_left' : 'flank_warning_right';
  }
}
