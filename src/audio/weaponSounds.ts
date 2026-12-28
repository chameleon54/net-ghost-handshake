import { reloadMoments } from '../weapons/reloadTiming';
import { audioConfig } from '../config/audio';
import { exposureConfig } from '../config/exposure';
import { healthConfig } from '../config/health';
import type { Struck } from '../config/impacts';
import { capFlickedSec, healAction, healJabSec, pinPulledSec } from '../config/leftHand';
import { leakLooks } from '../config/leaks';
import type { EventBus } from '../core/events';
import { knifeInspect, knifeInspectCatchSec } from '../config/hands';
import { ownPistolClips, pistolDraw, pistolJamSlideBackSec, pistolJamSteps, pistolOwnInspect } from '../config/pistolClips';
import { checkMoments, inspectChamber } from '../weapons/checkTiming';
import type { WeaponEvents, WeaponId } from '../weapons/events';
import type { SoundName } from './recipes';
import type { SoundPlayer } from './soundPlayer';
import type { Rng } from './synth';

// Where each part of an animation happens, as a share of its length. They match the animations in
// weapons/viewmodel/timeline.ts, so a magazine is heard leaving when it is seen leaving.
const knifeInspectWhooshVolume = 0.5;
const hideVolume = 0.5; // putting a gun away is its draw, quieter
// The P9's own clips (decision 348), with sounds the game already has until 7d.
const knockVolume = 0.7;
const drawSlideVolume = 0.45;
const secondSlapVolume = 0.7;
const slidePeekVolume = 0.35;

/** The most clicks the taps that clear a jam have their own sound for; the last tap has its own too. */
const distinctRackSounds = 3;
const heatMax = 100;
const clinkSpeedForFullVolumeMps = 3;
const clinkMinVolume = 0.2;
const grenadeBounceMinGapSec = 0.05;
const bounceSpeedForFullVolumeMps = 6;
const bounceMinVolume = 0.25;
const crackVolume = { first: 0.6, last: 1 }; // each hole sounds louder...
const crackRate = { first: 1.15, last: 0.75 }; // ...and deeper, the less of the sheet still stands
const propShatterVolume = 0.5; // a flask is smaller than a window: quieter...
const propShatterRate = 1.4; // ...and higher
const impactSounds: Readonly<Record<Struck, SoundName>> = { concrete: 'impact', metal: 'impact-metal', tile: 'impact-tile', equipment: 'impact-equipment' };
const sparkAgainVolume = 0.4; // broken electrics sparking on

interface Scheduled {
  inSec: number;
  group: 'reload' | 'check' | 'inspect' | 'leftHand';
  play: () => void;
}

// Decides which sound plays for each weapon event, and when. Plain logic with no browser code: it talks to a SoundPlayer.
// Sounds that belong to an animation (the magazine leaving, the slide snapping forward) are scheduled by game time, so
// they follow the animation, wait while the game is paused, and are dropped if the action is interrupted.
export class WeaponSounds {
  private scheduled: Scheduled[] = [];
  private clockSec = 0;
  private lastClinkSec = -Infinity;
  private lastBounceSec = -Infinity;

  constructor(
    events: EventBus<WeaponEvents>,
    private readonly player: SoundPlayer,
    private readonly random: Rng = Math.random,
  ) {
    events.on('weapon:fired', ({ weapon, heat }) => {
      this.cancel('inspect'); // firing ends an inspect
      if (weapon === 'rifle') {
        this.play('rifle-fire');
        // A hot barrel adds a rattle to the shot, louder as it gets hotter.
        if (heat >= audioConfig.rattleStartHeat) {
          const hotness = (heat - audioConfig.rattleStartHeat) / Math.max(heatMax - audioConfig.rattleStartHeat, 1);
          this.play('fire-rattle', Math.min(hotness, 1));
        }
      } else {
        this.play('pistol-fire', audioConfig.pistolLoudness); // suppressed: quieter, never silent
      }
    });
    // Enemy shots and footsteps are in EnemySounds (4.14).
    // A near miss cracks from where the bullet passed, louder as Rook's exposure rises (4.5).
    events.on('shot:near-miss', ({ position, exposure }) => {
      const volume = exposureConfig.crackQuietVolume + (1 - exposureConfig.crackQuietVolume) * exposure;
      this.player.play('bullet-crack', { position, volume, rate: this.rate(), note: 'bullet crack' });
    });
    events.on('enemy:peek-tell', ({ position }) => this.player.play('enemy-peek-tell', { position, rate: this.rate(), note: 'enemy about to peek' }));
    events.on('weapon:empty-click', () => this.play('dry-click'));
    events.on('weapon:jammed', () => this.play('jam-clunk'));
    events.on('weapon:jam-click', () => this.play('jam-click'));
    events.on('weapon:rack', ({ weapon, tap, taps, reachSec }) => {
      this.cancel('inspect');
      if (weapon === 'pistol' && ownPistolClips) {
        // The hammer is cocked, the magazine slapped, the slide pulled and let go.
        const { doneSec } = pistolJamSteps[tap - 1];
        if (tap === taps) this.later(pistolJamSlideBackSec, 'reload', () => this.play('rack-tap-1'));
        this.later(doneSec, 'reload', () => this.play(tap === 1 ? 'check-out' : tap === taps ? 'slide-release' : 'mag-in'));
        return;
      }
      const own = tap < taps ? (`rack-tap-${Math.min(tap, distinctRackSounds)}` as SoundName) : 'rack-final';
      if (reachSec > 0) this.later(reachSec, 'reload', () => this.play(own));
      else this.play(own);
    });
    events.on('weapon:reload-started', ({ weapon, durationSec, rackShare, missed }) => {
      this.cancelAll();
      const at = reloadMoments(weapon, durationSec, rackShare, missed);
      if (at.knockSec !== null) this.later(at.knockSec, 'reload', () => this.play('check-in', knockVolume));
      this.later(at.magOutSec, 'reload', () => this.play('mag-out'));
      this.later(at.magInSec, 'reload', () => this.play('mag-in'));
      if (rackShare > 0) {
        // An empty gun: the bolt is pulled back, then it or the slide snaps forward.
        if (at.rackPullSec !== null) this.later(at.rackPullSec, 'reload', () => this.play('rack-tap-1'));
        this.later(at.rackReleaseSec, 'reload', () => this.play('slide-release'));
      }
    });
    events.on('weapon:check-started', ({ weapon, durationSec }) => {
      this.cancelAll();
      this.later(durationSec * checkMoments[weapon].out, 'check', () => this.play('check-out'));
    });
    // The put-back begins when R is let go (or the check ran through): the magazine is pushed home near its end.
    events.on('weapon:check-returning', ({ weapon, remainingSec }) => {
      const at = checkMoments[weapon];
      this.later(remainingSec * ((at.in - at.held) / (1 - at.held)), 'check', () => this.play('check-in'));
    });
    events.on('weapon:inspect-started', ({ weapon, durationSec }) => {
      this.cancel('inspect');
      if (weapon === 'knife') {
        this.later(knifeInspect.tossSec, 'inspect', () => this.play('knife-swing', knifeInspectWhooshVolume));
        this.later(knifeInspectCatchSec, 'inspect', () => this.play('draw-knife'));
      } else {
        if (weapon === 'pistol' && ownPistolClips) {
          this.later(pistolOwnInspect.magazineOutSec, 'inspect', () => this.play('check-out'));
          this.later(pistolOwnInspect.firstSlapSec, 'inspect', () => this.play('check-in'));
          this.later(pistolOwnInspect.secondSlapSec, 'inspect', () => this.play('check-in', secondSlapVolume));
        }
        this.later(durationSec * inspectChamber[weapon].pull, 'inspect', () => this.play('inspect-clack', weapon === 'pistol' && ownPistolClips ? slidePeekVolume : 1));
        this.later(durationSec * inspectChamber[weapon].release, 'inspect', () => this.play('slide-release', 0.6));
      }
    });
    events.on('weapon:inspect-ended', () => this.cancel('inspect'));
    events.on('weapon:interrupted', () => {
      this.cancel('reload');
      this.cancel('check');
    });
    events.on('weapon:hiding', ({ weapon }) => {
      this.cancelAll();
      this.play(drawSound(weapon), hideVolume);
    });
    events.on('weapon:switched', ({ weapon, slideMoves }) => {
      this.cancelAll(); // the old weapon's sounds stop with it
      this.play(drawSound(weapon));
      if (slideMoves) {
        this.later(pistolDraw.slideBackSec, 'reload', () => this.play('inspect-clack', drawSlideVolume));
        this.later(pistolDraw.slideHomeSec, 'reload', () => this.play('slide-release', drawSlideVolume));
      }
    });
    events.on('weapon:swing', () => {
      this.cancel('inspect');
      this.play('knife-swing');
    });
    events.on('target:hit', ({ killed, weapon }) => {
      if (weapon === 'knife') this.play('knife-stab');
      this.play(killed ? 'kill-tick' : 'hit-tick');
    });
    // A bullet landing, from where it landed, by what it hit (5.8 part D).
    events.on('bullet:struck', ({ surface, position }) => this.player.play(impactSounds[surface], { position, rate: this.rate() }));
    // Glass (5.4): a crack for each bullet through it, the shatter when the last of a sheet comes down, both from where it was hit.
    events.on('glass:cracked', ({ pane, position }) => {
      const gone = 1 - pane.standing.length / pane.pieces.length;
      const between = ({ first, last }: { first: number; last: number }) => first + (last - first) * gone;
      this.player.play('glass-crack', { position, volume: between(crackVolume), rate: this.rate() * between(crackRate), note: 'glass cracks' });
    });
    events.on('glass:broken', ({ position }) => this.player.play('glass-break', { position, rate: this.rate(), note: 'glass shatters' }));
    // Props (5.5e), with sounds the game already has until 7d: a thud when one lands (louder the faster), a small shatter for
    // glassware. A paper stack bursting is quiet: the bullet's own impact covers it.
    events.on('prop:landed', ({ position, speedMps }) => {
      const volume = Math.min(Math.max(speedMps / bounceSpeedForFullVolumeMps, bounceMinVolume), 1);
      this.player.play('land-soft', { position, volume, rate: this.rate(), note: 'a prop lands' });
    });
    events.on('prop:broken', ({ position, kind }) => {
      if (kind === 'glass') this.player.play('glass-break', { position, volume: propShatterVolume, rate: this.rate() * propShatterRate, note: 'glassware shatters' });
    });
    // Broken lamps and electrics (5.8): the pop or the crackle, and a softer crackle each time they spark again.
    events.on('fixture:broken', ({ position, kind }) => {
      const lamp = kind === 'lamp';
      this.player.play(lamp ? 'lamp-pop' : 'electric-crackle', { position, rate: this.rate(), note: lamp ? 'a lamp pops' : 'electrics crackle' });
    });
    events.on('electrics:hit', ({ position }) => this.player.play('electric-crackle', { position, rate: this.rate(), note: 'electrics crackle' }));
    events.on('electrics:sparked', ({ position }) => this.player.play('electric-crackle', { position, volume: sparkAgainVolume, rate: this.rate(), note: 'electrics spark' }));
    // Strip lights that lose a cable and come down (5.8 part A2); the glass of the crash is a `prop:broken`.
    events.on('light:cable-snapped', ({ position }) => this.player.play('cable-snap', { position, rate: this.rate(), note: 'a cable snaps' }));
    events.on('light:crashed', ({ position }) => this.player.play('light-crash', { position, rate: this.rate(), note: 'a light crashes down' }));
    // Leaks (5.8 part B): the hiss of what blows out.
    events.on('leak:started', ({ kind, position }) => {
      const { volume, rate } = leakLooks[kind].hiss;
      this.player.play('leak-hiss', { position, volume, rate: rate * this.rate(), note: 'something leaks' });
    });
    events.on('gas:lit', ({ position }) => this.player.play('gas-burn', { position, note: 'gas burns, about to explode' }));
    events.on('grenade:pin', () => this.later(pinPulledSec, 'leftHand', () => this.play('grenade-pin')));
    events.on('grenade:lever', () => this.play('grenade-lever'));
    events.on('grenade:tick', () => this.play('grenade-tick'));
    events.on('grenade:thrown', () => this.play('grenade-throw'));
    events.on('grenade:bounced', ({ position, speedMps }) => {
      if (this.clockSec - this.lastBounceSec < grenadeBounceMinGapSec) return;
      this.lastBounceSec = this.clockSec;
      const volume = Math.min(Math.max(speedMps / bounceSpeedForFullVolumeMps, bounceMinVolume), 1);
      this.player.play('grenade-bounce', { position, volume, rate: this.rate() });
    });
    events.on('grenade:exploded', ({ position }) => this.player.play('grenade-explosion', { position, rate: this.rate() }));
    // Enemy grenades (4.12): the throw from where it left the hand, and the warning beep from where the grenade is.
    events.on('enemy:grenade-thrown', ({ position }) => this.player.play('grenade-throw', { position, rate: this.rate(), note: 'enemy grenade thrown' }));
    events.on('grenade:beep', ({ position }) => this.player.play('grenade-beep', { position, note: 'enemy grenade beep' }));
    events.on('pickup:taken', () => this.play('pickup'));
    // Ringing ears: the hook is ready; it stays silent until the sound's volume is raised (and the real sound added).
    events.on('player:deafened', ({ intensity, durationSec }) => {
      if (audioConfig.earRingingVolume > 0) this.play('ear-ringing', intensity * audioConfig.earRingingVolume);
      if (audioConfig.earRingingDuckShare > 0) this.player.duck?.(audioConfig.earRingingDuckShare * intensity, durationSec);
    });
    events.on('heal:started', () => {
      const stretched = healthConfig.healUseSec / healAction.lengthSec;
      this.later(capFlickedSec * stretched, 'leftHand', () => this.play('heal-cap'));
      this.later(healJabSec * stretched, 'leftHand', () => this.play('heal-use'));
    });
    events.on('player:died', () => this.cancelAll());
    events.on('player:healed', () => this.play('heal-done'));
    events.on('casing:bounced', ({ position, speedMps }) => {
      if (this.clockSec - this.lastClinkSec < audioConfig.casingClinkMinGapSec) return; // not a wall of clinks in a spray
      this.lastClinkSec = this.clockSec;
      const volume = Math.min(Math.max(speedMps / clinkSpeedForFullVolumeMps, clinkMinVolume), 1);
      this.player.play('casing-clink', { position, volume, rate: this.rate() });
    });
  }

  /** Once per game update. Plays the scheduled sounds that are due. */
  update(dtSec: number): void {
    this.clockSec += dtSec;
    if (this.scheduled.length === 0) return;
    const due: Scheduled[] = [];
    for (const item of this.scheduled) {
      item.inSec -= dtSec;
      if (item.inSec <= 0) due.push(item);
    }
    if (due.length === 0) return;
    this.scheduled = this.scheduled.filter((item) => item.inSec > 0);
    for (const item of due) item.play();
  }

  private later(inSec: number, group: Scheduled['group'], play: () => void): void {
    this.scheduled.push({ inSec, group, play });
  }

  private cancel(group: Scheduled['group']): void {
    this.scheduled = this.scheduled.filter((item) => item.group !== group);
  }

  private cancelAll(): void {
    this.scheduled = [];
  }

  /** A playback speed a little off 1, so repeated sounds are not identical. */
  private rate(): number {
    return 1 + (this.random() * 2 - 1) * audioConfig.pitchVariation;
  }

  private play(name: SoundName, volume = 1): void {
    this.player.play(name, { volume, rate: this.rate() });
  }
}

function drawSound(weapon: WeaponId): SoundName {
  return weapon === 'rifle' ? 'draw-rifle' : weapon === 'pistol' ? 'draw-pistol' : 'draw-knife';
}
