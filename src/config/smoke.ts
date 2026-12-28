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

  /** The medium look. Drawn at one over this of the screen's width and height (full size made the graphics chip jam). */
  drawnAtOneOver: 2,
  /** How many times each pixel looks into the smoke along its line. */
  steps: 24,
  /** Holes in the thin haze at its edge, so it ends in wisps: at most this thickness per metre is left out. Looks only. */
  frayPerM: 0.3,
  /** The most smoke in a cube the picture can show, per metre: far more than one can see through. */
  mostPerM: 4,
  /** The picture gets the cubes at most this often. */
  picturesPerSec: 30,
  /** The colours of smoke (1 is a lit white): powder, and the coldest coolant vapour. A cloud's `cold` is between them. */
  warmColour: [0.56, 0.56, 0.54],
  coldColour: [0.42, 0.52, 0.57],
} as const;
