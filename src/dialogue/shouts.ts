import type { EventBus } from '../core/events';
import type { CalloutKind, WeaponEvents } from '../weapons/events';
import type { Dialogue, Shouter } from './dialogue';

/** What the shouts about Rook's gun are checked against: the gun in his hands. */
export interface RookGun {
  readonly magazines: { readonly loadedRounds: number };
  readonly reloading: boolean;
  readonly jammed: boolean;
}

const walks = ({ state }: Shouter): boolean => state === 'advance' || state === 'hunt' || state === 'approach';
const flanks = ({ state }: Shouter): boolean => state === 'flank';

/** Is it still so? Asked before a line that had to wait is said. The kinds left out are news that stays true. */
const stillSo: Partial<Record<CalloutKind, (by: Shouter, gun: RookGun | null, about: Shouter | null) => boolean>> = {
  flank_left: flanks,
  flank_right: flanks,
  order_left: (_by, _gun, sent) => sent !== null && flanks(sent),
  order_right: (_by, _gun, sent) => sent !== null && flanks(sent),
  player_dry: (_by, gun) => gun?.magazines.loadedRounds === 0,
  player_reloading: (_by, gun) => gun?.reloading === true,
  player_jammed: (_by, gun) => gun?.jammed === true,
  grenade_spotted: ({ state }) => state === 'flee',
  need_cover: ({ holdingPush }) => holdingPush,
  reloading: ({ reloading }) => reloading,
  advance_start: walks,
  suppressed: ({ state }) => state === 'cover',
  player_lost: ({ knowsFresh }) => !knowsFresh,
  contact: ({ knowsFresh }) => knowsFresh,
  contact_again: ({ knowsFresh }) => knowsFresh,
  flank_spotted: (by) => !flanks(by),
  badly_hurt: ({ wounded, state }) => wounded && (state === 'retreat' || state === 'cover'),
};

// What the enemies do becomes what they shout (6.2): each callout that Rook can hear asks for its line. An enemy grenade
// is always announced, however far away (enemies.md). What is no longer so when its turn comes stays unsaid.
export function shoutCallouts(events: EventBus<WeaponEvents>, shouts: Dialogue<CalloutKind>, heard: (by: Shouter) => boolean, rookGun: () => RookGun | null): void {
  events.on('enemy:callout', ({ kind, speaker, about = null }) => {
    if (kind !== 'grenade_out' && !heard(speaker)) return;
    if (kind === 'badly_hurt') shouts.forget('hit', speaker); // it says as much, and more
    shouts.trigger(kind, speaker, () => stillSo[kind]?.(speaker, rookGun(), about) ?? true, about);
  });
}
