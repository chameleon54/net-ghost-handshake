import { describe, expect, it } from 'vitest';
import { WeaponSounds } from '../src/audio/weaponSounds';
import { grenadeConfigDefaults } from '../src/config/grenade';
import { healthConfigDefaults } from '../src/config/health';
import { reloadClips } from '../src/config/hands';
import { knifeConfigDefaults } from '../src/config/knife';
import { pistolConfigDefaults } from '../src/config/pistol';
import { rifleConfigDefaults } from '../src/config/rifle';
import { EventBus } from '../src/core/events';
import { PlayerHealth } from '../src/player/playerHealth';
import { HealItems } from '../src/player/healItems';
import { Aim } from '../src/weapons/aim';
import type { GunId, WeaponEvents, WeaponId } from '../src/weapons/events';
import { GrenadeThrower } from '../src/weapons/grenade/thrower';
import { Gun } from '../src/weapons/gun';
import { Knife } from '../src/weapons/knife';
import { WeaponSet, type WeaponSetInput } from '../src/weapons/weaponSet';

// How long everything Rook does with his hands takes, played through the rules (7c.7). The same table is in `weapons.md`: a time
// that changes here is a change of the game's feel, so change both, and only with the owner's yes.
const agreedSec = {
  aim: { rifle: 0.37, pistol: 0.17 },
  reload: { rifle: 2.1, pistol: 1.35 },
  reloadFromEmpty: { rifle: 3.33, pistol: 1.47 },
  /** From here the reload counts, though he switches weapon. */
  magazineHome: { rifle: 1.53, pistol: 1.12 },
  boltHomeFromEmpty: { rifle: 2.6, pistol: 1.2 },
  magazineCheck: { rifle: 2.15, pistol: 1.53 },
  switch: { rifle: { pistol: 0.8, knife: 0.83 }, pistol: { rifle: 0.83, knife: 0.73 }, knife: { rifle: 0.83, pistol: 0.7 } },
  knifeLands: 0.2,
  knifeAgain: 0.5,
  throw: 0.95,
  heal: 1,
};

const dtSec = 1 / 240;
const none: WeaponSetInput = { select: null, wheelSteps: 0, triggerHeld: false, triggerPressed: false, reloadPressed: false, checkRequested: false, canFire: true };

function setup() {
  const events = new EventBus<WeaponEvents>();
  const heard: string[] = [];
  const sounds = new WeaponSounds(events, { play: (name) => void heard.push(name) }, () => 0.5);
  const guns: Record<GunId, Gun> = {
    rifle: new Gun(events, 'rifle', { ...rifleConfigDefaults }, true, () => 0.999),
    pistol: new Gun(events, 'pistol', { ...pistolConfigDefaults }, false, () => 0.999),
  };
  const weapons = new WeaponSet(events, guns.rifle, guns.pistol, new Knife(events));
  const step = (input: Partial<WeaponSetInput> = {}): void => {
    weapons.update(dtSec, { ...none, ...input });
    sounds.update(dtSec);
  };
  /** How long until `done`, in seconds. */
  const until = (done: () => boolean, input: Partial<WeaponSetInput> = {}): number => {
    let steps = 0;
    while (!done() && steps < 10 / dtSec) {
      step(input);
      steps++;
    }
    return steps * dtSec;
  };
  const take = (weapon: WeaponId): void => {
    step({ select: weapon });
    until(() => !weapons.drawing);
  };
  return { events, heard, guns, weapons, step, until, take };
}
const isAbout = (sec: number, agreed: number): void => expect(Math.abs(sec - agreed)).toBeLessThan(0.02);

describe('the agreed times', () => {
  it.each(['rifle', 'pistol'] as const)('%s: aiming, both reloads and the magazine check', (id) => {
    const aim = new Aim();
    let aimSec = 0;
    while (aim.blend < 1) {
      aim.update(dtSec, true, id === 'rifle' ? rifleConfigDefaults : pistolConfigDefaults);
      aimSec += dtSec;
    }
    isAbout(aimSec, agreedSec.aim[id]);

    for (const empty of [false, true]) {
      const { guns, take, step, until, heard } = setup();
      const gun = guns[id];
      take(id);
      while (gun.magazines.loadedRounds > (empty ? 0 : 3)) gun.magazines.takeRound();
      const spares = gun.magazines.spareCount;
      step({ reloadPressed: true });
      heard.length = 0;
      const countsSec = until(() => gun.magazines.loadedRounds > 3);
      isAbout(countsSec, (empty ? agreedSec.boltHomeFromEmpty : agreedSec.magazineHome)[id]);
      step();
      step();
      expect(heard).toContain(empty ? 'slide-release' : 'mag-in'); // heard as it counts
      expect(gun.reloading).toBe(true); // he cannot shoot before the end
      isAbout(countsSec + until(() => !gun.reloading), (empty ? agreedSec.reloadFromEmpty : agreedSec.reload)[id]);
      expect(gun.magazines.spareCount).toBe(empty ? spares - 1 : spares);
    }

    const { guns, take, step, until } = setup();
    take(id);
    step({ checkRequested: true });
    isAbout(until(() => !guns[id].checking), agreedSec.magazineCheck[id]);
  });

  it('switching, from each weapon to each other', () => {
    for (const [from, to] of Object.entries(agreedSec.switch) as [WeaponId, Partial<Record<WeaponId, number>>][]) {
      for (const [weapon, sec] of Object.entries(to) as [WeaponId, number][]) {
        const { weapons, take, step, until } = setup();
        until(() => !weapons.drawing);
        take(from);
        step({ select: weapon });
        isAbout(until(() => !weapons.drawing), sec);
        expect(weapons.current).toBe(weapon);
      }
    }
  });

  it('the knife, a grenade and a heal', () => {
    expect(knifeConfigDefaults.hitAfterSec).toBe(agreedSec.knifeLands);
    expect(knifeConfigDefaults.swingCooldownSec).toBe(agreedSec.knifeAgain);

    const events = new EventBus<WeaponEvents>();
    const thrower = new GrenadeThrower(events, grenadeConfigDefaults.carryLimit);
    let sec = 0;
    do thrower.update(dtSec, { pressed: sec === 0, held: false, canThrow: true });
    while (thrower.busy && (sec += dtSec) < 5);
    isAbout(sec, agreedSec.throw);

    const health = new PlayerHealth(events);
    health.damage(healthConfigDefaults.maxHealth / 2, 'enemy');
    const heals = new HealItems(events, health);
    heals.give(1);
    sec = 0;
    do heals.update(dtSec, { pressed: sec === 0, canUse: true });
    while (heals.busy && (sec += dtSec) < 5);
    isAbout(sec, agreedSec.heal);
  });
});

describe('a reload counts once the magazine is home', () => {
  const cases = (['rifle', 'pistol'] as const).flatMap((id) => [false, true].map((empty) => ({ id, empty })));
  it.each(cases)('$id, from empty: $empty: switching just before loses it, just after keeps it', ({ id, empty }) => {
    for (const early of [true, false]) {
      const { guns, take, step, events } = setup();
      let done = 0;
      events.on('weapon:reloaded', () => done++);
      const gun = guns[id];
      take(id);
      while (gun.magazines.loadedRounds > (empty ? 0 : 3)) gun.magazines.takeRound();
      const [before, total] = [gun.magazines.loadedRounds, gun.magazines.totalRounds];
      const homeSec = empty ? reloadClips[id].handleReleasedSec : reloadClips[id].magazineInSec;
      step({ reloadPressed: true });
      for (let sec = 0; sec < homeSec + (early ? -0.05 : 0.05); sec += dtSec) step();
      take('knife');
      expect(gun.magazines.totalRounds).toBe(total);
      expect(done).toBe(early ? 0 : 1);
      expect(gun.magazines.loadedRounds === before).toBe(early);
      take(id);
      expect(gun.reloading).toBe(false);
      step({ triggerHeld: true, triggerPressed: true });
      if (!early) expect(gun.magazines.totalRounds).toBe(total - 1); // ready to fire
    }
  });
});
