// Models made in code (5.5d, decision 299): signs, fans, the beacon, status lights and the eyewash station, with no asset
// files. A level names one as decoration with `model: "code:<name>"`, so it is placed, moved and listed in the editor like
// any model; the asset browser shows them under "made in code". This file is only the catalogue (names and words); the
// shapes are built in src/life/codeModels.ts. To add a sign, add one line to `signDefs`. British spelling (decision 298).

/** A code model's name in a level file starts with this. */
export const codePrefix = 'code:';

/**
 * How a sign looks: names on a dark board (`zone`), names painted large on concrete (`painted`) or on a white wall
 * (`painted-dark`), hazard warnings (yellow), instructions (blue), exits (green), small labels.
 */
export type SignStyle = 'zone' | 'painted' | 'painted-dark' | 'hazard' | 'notice' | 'exit' | 'label';

export interface SignDef {
  name: string;
  style: SignStyle;
  /** The zone's number, painted before its name (5.7); the floor numbers match. */
  number?: number;
  /** Its words, one line each. No lab or company name (decision 298, answer 3). */
  lines: readonly string[];
  /** An arrow on the right (exit signs). */
  arrow?: boolean;
}

/** Each style's board size, metres across and up (the board is 2 cm thick; its back is plain). */
export const signSizeM: Record<Exclude<SignStyle, 'painted' | 'painted-dark'>, readonly [number, number]> = {
  zone: [1.4, 0.32],
  hazard: [0.36, 0.46],
  notice: [0.5, 0.36],
  exit: [0.6, 0.22],
  label: [0.22, 0.09],
};

/** A painted name's height, metres; it is as wide as its number and letters need. */
export const paintedNameHeightM = 0.7;

export const signDefs: readonly SignDef[] = [
  { name: 'sign-instrument-bay', style: 'painted', number: 1, lines: ['Instrument bay'] },
  { name: 'sign-goods-in', style: 'painted', number: 2, lines: ['Goods in'] },
  { name: 'sign-wet-lab', style: 'painted', number: 3, lines: ['Wet lab'] },
  { name: 'sign-test-rig', style: 'painted-dark', number: 4, lines: ['Test rig'] },
  { name: 'sign-plant-room', style: 'painted', number: 5, lines: ['Plant room'] },
  { name: 'sign-entry', style: 'painted', number: 6, lines: ['Entry'] },
  { name: 'sign-observation-wall', style: 'painted-dark', lines: ['Observation'] },
  { name: 'sign-staff-wall', style: 'painted-dark', lines: ['Staff'] },
  { name: 'sign-server-core', style: 'zone', lines: ['Server core'] },
  { name: 'sign-observation', style: 'zone', lines: ['Observation ring'] },
  { name: 'sign-high-voltage', style: 'hazard', lines: ['Danger', 'High voltage'] },
  { name: 'sign-corrosive', style: 'hazard', lines: ['Caution', 'Corrosive'] },
  { name: 'sign-biohazard', style: 'hazard', lines: ['Danger', 'Biohazard'] },
  { name: 'sign-chamber-sealed', style: 'notice', lines: ['Chamber sealed', 'while a test', 'is running'] },
  { name: 'sign-cold', style: 'hazard', lines: ['Caution', 'Very cold'] },
  { name: 'sign-gas', style: 'hazard', lines: ['Caution', 'Gas under', 'pressure'] },
  { name: 'sign-ppe', style: 'notice', lines: ['Lab coat and', 'eye protection', 'must be worn'] },
  { name: 'sign-authorised', style: 'notice', lines: ['Authorised', 'personnel only'] },
  { name: 'sign-deliveries', style: 'notice', lines: ['All deliveries', 'check in here'] },
  { name: 'sign-no-food', style: 'notice', lines: ['No food or drink', 'in this area'] },
  { name: 'sign-exit', style: 'exit', lines: ['Exit'], arrow: true },
  { name: 'label-do-not-switch-off', style: 'label', lines: ['Do not', 'switch off'] },
  { name: 'label-hot-surface', style: 'label', lines: ['Hot surface'] },
  { name: 'label-keep-4c', style: 'label', lines: ['Keep at 4 °C'] },
  { name: 'label-inspected', style: 'label', lines: ['Inspected'] },
];

/** The other code models, with what the editor calls them. */
export const shapeDefs: readonly { name: string; label: string }[] = [
  { name: 'fan-wall', label: 'wall fan (spins)' },
  { name: 'fan-top', label: 'top fan, facing up (spins)' },
  { name: 'beacon', label: 'amber alarm beacon (turns)' },
  { name: 'eyewash', label: 'eyewash station' },
  { name: 'status-lights', label: 'status light strip (blinks)' },
  { name: 'status-panel', label: 'status light panel (blinks)' },
  // The building's structure (5.5f, decision 300), built in src/life/architecture.ts.
  { name: 'ceiling-coffers', label: 'coffered ceiling, 6 m square (hangs under the slab)' },
  { name: 'truss', label: 'steel roof truss, 6 m' },
  { name: 'pendant-light', label: 'hanging strip light' },
  { name: 'pendant-light-flicker', label: 'hanging strip light, flickering' },
  { name: 'duct', label: 'air duct, 3 m' },
  { name: 'pipe-run', label: 'wall pipes, 3 m' },
  { name: 'cable-tray', label: 'cable tray, 3 m' },
  { name: 'door-frame', label: 'heavy door frame (2 m by 2.5 m doorway)' },
  { name: 'wall-fin', label: 'concrete wall fin' },
  { name: 'light-well', label: 'light well: a deep frame with a large soft panel (takes one 6 m ceiling square)' },
  { name: 'cool-strip', label: 'cool light bar, 2.8 m (glows only; add a cool pool marking)' },
  // Light fittings (5.6, decision 307): a work lamp carries a real light, so moving one in the editor moves its light. Real
  // lights cost on integrated graphics: at most `lightBudget` in a level.
  { name: 'bench-lamp', label: 'warm work lamp for a bench (a real light, casts shadows)' },
  { name: 'emergency-light', label: 'red emergency light, wall (pulses, glows on the wall)' },
  // Equipment and services (5.5g follow-up, decision 304), built in src/life/equipment.ts.
  { name: 'gas-cylinder-store', label: 'gas cylinders in a steel cage (1.5 m cube)' },
  { name: 'gas-bottle', label: 'gas bottle in a wall bracket (explodes, 1.4 m high)' },
  { name: 'coolant-tank', label: 'coolant tank in a steel cage (1.4 m by 2.4 m high)' },
  { name: 'cable-riser', label: 'cable riser, rig top to the ceiling (4.12 m)' },
  { name: 'cable-drop', label: 'cable riser, rack top to the ceiling (1.42 m)' },
  { name: 'server-riser', label: 'cables, plant room cabinet up through the floor to the server racks' },
  { name: 'cable-cover', label: 'floor cable cover, 1 m' },
  { name: 'coolant-hose', label: 'coolant hose, tank to the test rig (2.95 m)' },
  // 5.5g follow-up 2: the test rig's enclosure as a sealed containment test chamber.
  { name: 'test-chamber', label: 'sealed test chamber (3 m by 5 m, 4 m high)' },
];

/** The architecture pieces' sizes, metres (5.5f): the level's grid and doorways decide them. */
export const architectureSizeM = {
  /** A ceiling square, its ribs' spacing, width and depth: the hall's 30 m by 24 m takes 5 by 4 squares. */
  cofferM: 6,
  cofferSpacingM: 2,
  cofferRibM: 0.3,
  cofferRibDepthM: 0.5,
  /** The light well over the test rig (5.7): its frame's outer width, how far that hangs under the ribs, and how deep in it the panel sits. */
  wellM: 4.4,
  wellDropM: 0.8,
  wellPanelUpM: 0.55,
  coolStripM: 2.8,
  trussLengthM: 6,
  trussHeightM: 0.9,
  lightLengthM: 1.5,
  /** How far a light hangs below what holds it (the wires). */
  lightDropM: 0.8,
  ductLengthM: 3,
  ductWidthM: 0.7,
  ductHeightM: 0.45,
  ductRodM: 0.4,
  pipeLengthM: 3,
  /** From the wall to the front of the pipes. */
  pipeDepthM: 0.25,
  trayLengthM: 3,
  trayWidthM: 0.4,
  trayRodM: 0.3,
  /** The chamber's doorways (layout.md): 2 m wide, 2.5 m high, in 0.3 m walls. */
  doorWidthM: 2,
  doorHeightM: 2.5,
  frameM: 0.2,
  frameDepthM: 0.42,
  /** The frame stands this far clear of the doorway's sides and top, so no face of it lies on the wall's (they flickered). */
  frameClearM: 0.01,
  finWidthM: 0.6,
  finHeightM: 4,
  finDepthM: 0.25,
  /** The bench lamp: its bulb face over the bench, how far in front of its foot that is, and its shade's radius. */
  benchLampUpM: 0.62,
  benchLampReachM: 0.22,
  benchLampShadeM: 0.12,
} as const;

/** The equipment and services' sizes, metres (5.5g follow-up): each matches the box or the gap it is made for. */
export const equipmentSizeM = {
  /** The gas cylinder store's box. */
  gasStoreM: 1.5,
  /** A gas bottle's middle, from the wall behind it. */
  bottleFromWallM: 0.17,
  /** The coolant tank's box: 1.4 m square, 2.4 m high. */
  tankWidthM: 1.4,
  tankHeightM: 2.4,
  /** From the test rig's top (4 m) up to the hall's ceiling cable trays (8.12 m: their rods meet the ribs at 8.5 m). */
  riserM: 4.12,
  /** From the server racks' top (6.7 m) up to the same trays. */
  dropM: 1.42,
  /** From a plant room cabinet's top (2.4 m) to the top of the server racks above it (6.7 m), and how far forward (z) those stand. */
  serverRiserM: 4.3,
  serverRiserForwardM: 0.75,
  /** The server core's floor, measured from the cabinet's top: its underside and its top. */
  serverFloorFromM: 1.9,
  serverFloorToM: 2.1,
  /** A floor cable cover's length and width. */
  coverLengthM: 1,
  coverWidthM: 0.3,
  /** The coolant hose: from the tank's side to the rig's west face, over the 1 m rig deck whose edge is 1.45 m along. */
  hoseLengthM: 2.95,
  hoseDeckAtM: 1.45,
  hoseDeckHeightM: 1,
  /** The test rig's enclosure box (layout.md): 3 m across (x), 4 m high, 5 m long (z). */
  chamberWidthM: 3,
  chamberHeightM: 4,
  chamberDepthM: 5,
} as const;

/** Every code model's name without the prefix: the shapes, then the signs. */
export const codeModelNames: readonly string[] = [...shapeDefs.map((def) => def.name), ...signDefs.map((def) => def.name)];

export const isCodeModel = (model: string): boolean => model.startsWith(codePrefix) && codeModelNames.includes(model.slice(codePrefix.length));

/** What a code model is called in the editor and the asset browser. */
export function codeModelLabel(name: string): string {
  const shape = shapeDefs.find((def) => def.name === name);
  if (shape) return shape.label;
  const sign = signDefs.find((def) => def.name === name);
  return sign ? `${sign.style} sign: ${sign.lines.join(' ')}` : name;
}

/**
 * Markings (5.5d, the level's `markings` list): hazard tape round equipment, walkway lines, keep-clear boxes; since 5.5f
 * (decision 300) also paint on walls (a dark band, skirting, and since 5.7 a blue and an ochre stripe for the two walkways) and grime (stains, leak streaks under pipes, scuffs, dust), and pools of light.
 */
export const markingKinds = ['hazard-tape', 'walkway', 'keep-clear', 'wall-band', 'skirting', 'stain', 'leak', 'scuff', 'dust', 'strip-pool', 'cool-pool', 'rig-pool', 'band-blue', 'band-ochre'] as const;
export type MarkingKind = (typeof markingKinds)[number];
