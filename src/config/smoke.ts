// Smoke in cubes (milestone 5.9, decisions 338 to 340): steam, powder and coolant vapour that fill the room. How much of it
// there is and how long it lasts stays with what leaks (src/config/leaks.ts); this is how it moves and how it is drawn.

/** How smoke is drawn: a choice of looks only, never of what it does or whom it hides (decision 338). In the dev panel until the settings screen (7.3). */
export type SmokeLook = 'medium' | 'high';
export const smokeSetting: { look: SmokeLook } = { look: 'medium' };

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

  /** Both looks are drawn at one over this of the screen's width and height (full size made the graphics chip jam). */
  drawnAtOneOver: 2,
  /** How many times each pixel looks into the smoke along its line, by look. */
  steps: { medium: 24, high: 40 },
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

  /** The high look: curls that drift with the smoke, and the room's light in it. */
  high: {
    /** How large the curls are: more is finer (blobs per 3 m, about). */
    curls: 1.1,
    /** How much thicker and thinner they make the smoke, round the average that hides people. It never gets thinner than `leastShare`, so no curl opens a gap. */
    contrast: 3,
    leastShare: 0.45,
    mostShare: 1.7,
    /** Curls drift from thick to thin smoke, as the smoke itself does: at most this far, starting afresh every so many seconds. */
    driftM: 0.6,
    driftSec: 5,
    /** Where a bullet, a person or a prop has just been, curls are pulled this far aside, turning over this many times a second. */
    stirredM: 0.8,
    stirsPerSec: 0.35,
    /** The light in smoke that no lamp reaches (1: as bright as the medium look), and how much of the lamps' light it takes. */
    ambient: 0.45,
    lightShare: 0.36,
    /** How much darker smoke gets under more smoke. */
    shade: 1,
    /**
     * Shots inside a cloud must not make the whole screen flicker (a danger to people with photosensitive epilepsy): the
     * most one light can add, how long a flash glows on, so a burst is one steady glow, and how near to the eyes it counts
     * for less and less.
     */
    mostFromLamp: 0.6,
    glowsOnSec: 0.3,
    nearEyesM: 2.5,
  },
} as const;
