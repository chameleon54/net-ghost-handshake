import type { Shouter } from '../src/dialogue/dialogue';

/** An enemy as the dialogue sees him: up, in cover, doing nothing. A test changes what it needs. */
export const shouter = (changes: Partial<Shouter> = {}): { -readonly [K in keyof Shouter]: Shouter[K] } => ({
  xM: 3, yM: 1, zM: 4, heightM: 1.8, role: 'trooper', name: 'Foster', awake: true, state: 'cover', reloading: false, isSuppressing: false, holdingPush: false, knowsFresh: true, wounded: false, ...changes,
});
