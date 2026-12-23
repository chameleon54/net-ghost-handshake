// Models made in code (5.5d, decision 299): signs, fans, the beacon, status lights and the eyewash station, with no asset
// files. A level names one as decoration with `model: "code:<name>"`, so it is placed, moved and listed in the editor like
// any model; the asset browser shows them under "made in code". This file is only the catalogue (names and words); the
// shapes are built in src/life/codeModels.ts. To add a sign, add one line to `signDefs`. British spelling (decision 298).

/** A code model's name in a level file starts with this. */
export const codePrefix = 'code:';

/** How a sign looks: zone names (dark board), hazard warnings (yellow), instructions (blue), exits (green), small labels. */
export type SignStyle = 'zone' | 'hazard' | 'notice' | 'exit' | 'label';

export interface SignDef {
  name: string;
  style: SignStyle;
  /** Its words, one line each. No lab or company name (decision 298, answer 3). */
  lines: readonly string[];
  /** An arrow on the right (exit signs). */
  arrow?: boolean;
}

/** Each style's board size, metres across and up (the board is 2 cm thick; its back is plain). */
export const signSizeM: Record<SignStyle, readonly [number, number]> = {
  zone: [1.4, 0.32],
  hazard: [0.36, 0.46],
  notice: [0.5, 0.36],
  exit: [0.6, 0.22],
  label: [0.22, 0.09],
};

export const signDefs: readonly SignDef[] = [
  { name: 'sign-test-rig', style: 'zone', lines: ['Test rig'] },
  { name: 'sign-instrument-bay', style: 'zone', lines: ['Instrument bay'] },
  { name: 'sign-goods-in', style: 'zone', lines: ['Goods in'] },
  { name: 'sign-wet-lab', style: 'zone', lines: ['Wet prep lab'] },
  { name: 'sign-plant-room', style: 'zone', lines: ['Plant room'] },
  { name: 'sign-entry', style: 'zone', lines: ['Entry and PPE'] },
  { name: 'sign-server-core', style: 'zone', lines: ['Server core'] },
  { name: 'sign-observation', style: 'zone', lines: ['Observation ring'] },
  { name: 'sign-high-voltage', style: 'hazard', lines: ['Danger', 'High voltage'] },
  { name: 'sign-corrosive', style: 'hazard', lines: ['Caution', 'Corrosive'] },
  { name: 'sign-cold', style: 'hazard', lines: ['Caution', 'Very cold'] },
  { name: 'sign-gas', style: 'hazard', lines: ['Caution', 'Gas under', 'pressure'] },
  { name: 'sign-ppe', style: 'notice', lines: ['Lab coat and', 'eye protection', 'must be worn'] },
  { name: 'sign-authorised', style: 'notice', lines: ['Authorised', 'personnel only'] },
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
];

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

/** Floor markings (5.5d, the level's `markings` list): hazard tape round equipment, walkway lines, keep-clear boxes. */
export const markingKinds = ['hazard-tape', 'walkway', 'keep-clear'] as const;
export type MarkingKind = (typeof markingKinds)[number];
