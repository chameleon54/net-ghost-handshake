// Smoke in cubes (milestone 5.9, decisions 338 to 340): steam, powder and coolant vapour that fill the room. How much of it
// there is and how long it lasts stays with what leaks (src/config/leaks.ts); this is how it moves and how it is drawn.

export const smokeConfig = {
  /** The cubes the room is split into. */
  cubeM: 0.25,
  /** A level without a ceiling (the test arena) gets cubes up to here at least. */
  lowestTopM: 5,

  /** The most of the difference between two cubes that may pass in one update. Over 1/6 the sums would swing up and down. */
  mostShare: 0.15,
  /**
   * How evenly it moves: some places in the air let it pass this much less and others this much more easily than the average
   * (0: all the same, and a cloud in the open is a plain ball).
   */
  uneven: 0.8,
  /** Smoke moves on faster the thicker it is; it always moves as if it were at least this thick (per metre): the haze round a cloud. */
  hazePerM: 0.8,
  /** Two cubes thinner than this (thickness per metre) pass nothing on, so a cloud has an edge and its cubes stay few. */
  thinnestPerM: 0.01,
  /** A cloud that is fully out is moved on once in this many updates: it widens more slowly, and costs less. */
  settledEvery: 3,

  /**
   * A bullet's tunnel (see `HoleLook` in src/life/smokeHoles.ts). One bullet leaves a thinner streak; about three in a row
   * through the same spot open it, for both sides to see and be seen through. It is gone after 1.5 s at the most.
   */
  tunnel: { coreM: 0.25, edgeM: 0.7, opens: 0.35, most: 1.5, closesPerSec: 1 },
  /** What somebody walking, a flying prop or a grenade leaves behind. Looks only: nobody can be seen through a wake. */
  wake: { coreM: 0.2, edgeM: 0.6, opens: 0.2, most: 0.7, closesPerSec: 0.35 },
  /** Slower than this leaves no wake. A step longer than `leapM` in one update was no walk (a restart). */
  wakeFromMps: 1,
  leapM: 1,

  /** A blast pushes smoke away this far, as a share of its radius, for this long, fading; `pushShare` of a cube's smoke moves on per update at first. */
  blastReachShare: 0.7,
  blastSec: 0.35,
  pushShare: 0.8,
  /** Blasts pushing at once; the oldest makes room. */
  blasts: 3,
  /** What an explosion leaves behind: a thin dark cloud that hides nobody. At most this many, apart from the leaks' clouds. */
  afterBlast: { radiusM: 2.2, growSec: 0.3, thinsAtSec: 2, lifeSec: 4, thicknessPerM: 1, outM: 0, upM: 0.8, riseMps: 0.6, tone: -1, thin: true },
  blastClouds: 2,

  /** The medium look. Drawn at one over this of the screen's width and height (full size made the graphics chip jam). */
  drawnAtOneOver: 2,
  /** How many times each pixel looks into the smoke along its line. */
  steps: 24,
  /** Holes in the thin haze at its edge, so it ends in wisps: at most this thickness per metre is left out. Looks only. */
  frayPerM: 0.3,
  /** The picture reads the cubes up to half this far to the side, more here and less there, so holes in the smoke have ragged edges. Looks only. */
  wobbleM: 0.35,
  /** The most smoke in a cube the picture can show, per metre: far more than one can see through. */
  mostPerM: 4,
  /** The picture gets the cubes at most this often. */
  picturesPerSec: 30,
  /** The colours of smoke (1 is a lit white), for a cloud's `tone`: -1 is an explosion's soot, 0 powder, 1 coolant vapour. */
  sootColour: [0.16, 0.155, 0.15],
  powderColour: [0.56, 0.56, 0.54],
  coldColour: [0.42, 0.52, 0.57],
} as const;
