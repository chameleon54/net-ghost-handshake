// Player grenades (milestone 2.9). All starting values, to be readjusted by feel. Units are in the names. The throw's
// own times belong to its animation (`grenadeThrow` in hands.ts). Enemy grenades
// fly and blast the same way; their own values (fuse from landing, warnings) are in enemyGrenades.ts (4.12).
export const grenadeConfigDefaults = {
  /** Grenades carried at the start. Read once at start. Rook starts with none (weapons.md, decision 171): he loots them (4.12). */
  startingGrenades: 0,
  /** The most that can be carried. Read once at start. */
  carryLimit: 2,
  /** From the lever flying off to the blast: when it is thrown, or with G held as soon as the arm is back (cooking). */
  fuseSec: 3,
  /** Cooking: the ticks come this far apart at first, and this far when the fuse is nearly out. */
  tickSlowSec: 0.5,
  tickFastSec: 0.1,
  /** How fast it leaves the hand, and how far above the view direction it is aimed. */
  throwSpeedMps: 14,
  throwUpRad: 0.15,

  // Ballistics: gravity and bouncing (no physics engine, see Grenade).
  gravityMps2: 9.8,
  /** Share of speed kept into a bounce (0 dead stop, 1 perfect bounce). */
  restitution: 0.45,
  /** Share of sideways speed lost in a bounce. */
  friction: 0.4,
  /** Below this speed, on a surface facing up, the grenade comes to rest. */
  restSpeedMps: 0.8,

  // The blast.
  blastRadiusM: 5,
  /** Damage at the centre, falling in a straight line to the edge damage at the edge of the radius. */
  damageAtCentre: 160,
  damageAtEdge: 20,
  /** How high above a target's feet the blast aims (its chest), and how far above the ground the blast is taken to start. */
  targetChestHeightM: 1,
  /** For a crouched target the blast aims at most this share of its height (its chest). */
  targetChestShareOfHeight: 0.6,
  blastLiftM: 0.15,

  // What the player feels: the camera shakes, less with distance.
  shakeMaxRad: 0.08,
  shakeRadiusM: 15,
} as const;

/** The live values the game reads. The debug panel (dev server only) changes these; Reset puts the defaults above back. */
export type GrenadeConfig = { -readonly [K in keyof typeof grenadeConfigDefaults]: number };
export const grenadeConfig: GrenadeConfig = { ...grenadeConfigDefaults };
