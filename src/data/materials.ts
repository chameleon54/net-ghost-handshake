// The lab's materials (5.5c Part 1, decision 290). Each is drawn by the game itself on a small canvas (src/level/materials.ts),
// so there are no texture files. A material repeats at real size: one picture covers `tileM` metres (width, height) of a
// face, so a long wall gets more tiles, not stretched ones. To add a material, add one entry here with a pattern and its
// colours; the editor's Materials tab and the level checker pick it up.
//
// The palette (assets.md, "for now"): cool greys and off-whites for the lab, one warning colour, one accent for screens.

import type { Struck } from '../config/impacts';

export const palette = {
  labWhite: '#c9ced3',
  labSeam: '#9aa1a8',
  tile: '#80878e',
  grout: '#61686f',
  metal: '#4c535a',
  metalLine: '#3a4046',
  darkMetal: '#2f3439',
  concrete: '#6b6e71',
  concreteSpeck: '#5d6063',
  warning: '#d9a321',
  warningDark: '#1d1f21',
  accent: '#39c6e6',
  accentDim: '#0f3a45',
  light: '#7dffb0',
} as const;

/** How a material's picture is drawn (src/level/materials.ts paints each). */
export type Pattern = 'panels' | 'tiles' | 'plates' | 'plain' | 'stripes' | 'screen' | 'rack' | 'lockers' | 'fridge' | 'hood' | 'case' | 'cage' | 'cylinders';

export interface MaterialDef {
  name: string;
  /** What the editor shows. */
  label: string;
  pattern: Pattern;
  /** What a bullet makes of it: what flies off, the mark and the sound (src/config/impacts.ts). */
  struck: Struck;
  /** How much of a face one picture covers, metres across and up. */
  tileM: readonly [number, number];
  /** The main colour, and the colour of its lines (seams, grout, slots). */
  base: string;
  line: string;
  /**
   * A front for a piece of equipment: this picture goes on the box's front face only (the side its turn faces, -z when
   * not turned) and `rest` on the other faces, so a plain box reads as a rack or a row of lockers.
   */
  front?: { rest: string };
  /** Glows in the dark (screens). */
  glow?: boolean;
  /**
   * Made from picture files instead of drawn (5.5f, decision 301): `tex-<files>-color`, `-normal` and `-orm` (ambient
   * occlusion, roughness, metalness) in src/assets/textures/, credited in CREDITS.md. The colour picture is multiplied by
   * `tint`. The drawn pattern stays as the stand-in where pictures cannot load (tests).
   */
  files?: { name: string; tint: string };
  /**
   * A photo surface under the drawn picture (5.5g, decision 303): the bumps and roughness of `tex-<name>-normal` and
   * `-orm` (as in `files`), repeating every `tileM` metres, so a drawn panel or tile does not look flat. Left off when
   * its pictures are not there. `bump`: how strongly it bumps, if not as strongly as usual (src/config/surfaces.ts); painted
   * steel is smoother than a wall.
   */
  surface?: { name: string; tileM: number; bump?: number };
}

export const materialDefs: readonly MaterialDef[] = [
  { name: 'lab-wall', label: 'lab wall panels', struck: 'concrete', pattern: 'panels', tileM: [1.2, 1.2], base: palette.labWhite, line: palette.labSeam, surface: { name: 'paintedplaster017', tileM: 2 } },
  { name: 'floor-tiles', label: 'floor tiles', struck: 'tile', pattern: 'tiles', tileM: [0.6, 0.6], base: palette.tile, line: palette.grout, surface: { name: 'concrete046', tileM: 2.4 } },
  { name: 'metal-floor', label: 'metal floor plates', struck: 'metal', pattern: 'plates', tileM: [1.2, 1.2], base: '#7e8183', line: '#64676a', surface: { name: 'paintedplaster017', tileM: 2, bump: 0.25 } },
  { name: 'metal-panel', label: 'metal panel', struck: 'metal', pattern: 'panels', tileM: [1, 1], base: '#6d7174', line: '#53575a', surface: { name: 'paintedplaster017', tileM: 2, bump: 0.25 } },
  // 5.5g (decision 303): PaintedPlaster017 lies under the painted things; under the metal ones too since decision 328, which
  // keeps rust to the ducts. The steel plates are drawn: the MetalPlates002 photo was black as pure metal, and lighter its
  // bolts, 15 cm across, looked like holes.
  // ambientCG Concrete 046 is 2.4 m across; its pale, warm colour is tinted down to the lab's cool grey
  { name: 'concrete', label: 'concrete', struck: 'concrete', pattern: 'plain', tileM: [2.4, 2.4], base: palette.concrete, line: palette.concreteSpeck, files: { name: 'concrete046', tint: '#a4a6bb' } },
  // the ceiling's ribs: lighter than the slab behind them, so the grid shows although no lamp shines up at it (decision 328)
  { name: 'pale-concrete', label: 'pale concrete (ceiling ribs)', struck: 'concrete', pattern: 'plain', tileM: [2.4, 2.4], base: '#8d8f91', line: '#7f8183', files: { name: 'concrete046', tint: '#e4e0f2' } },
  { name: 'hazard', label: 'hazard stripes', struck: 'metal', pattern: 'stripes', tileM: [0.8, 0.8], base: palette.warning, line: palette.warningDark },
  { name: 'screen', label: 'screen', struck: 'equipment', pattern: 'screen', tileM: [0.6, 0.4], base: palette.accentDim, line: palette.accent, glow: true },
  { name: 'rack-front', label: 'server rack front', struck: 'equipment', pattern: 'rack', tileM: [0.6, 2], base: '#5a5e61', line: palette.darkMetal, front: { rest: 'metal-panel' }, surface: { name: 'paintedplaster017', tileM: 2, bump: 0.25 } },
  { name: 'lockers-front', label: 'lockers front', struck: 'equipment', pattern: 'lockers', tileM: [0.5, 1.9], base: palette.metal, line: palette.metalLine, front: { rest: 'metal-panel' }, surface: { name: 'paintedplaster017', tileM: 2, bump: 0.25 } },
  { name: 'fridge-front', label: 'fridge front', struck: 'equipment', pattern: 'fridge', tileM: [0.8, 1.9], base: palette.labWhite, line: palette.labSeam, front: { rest: 'lab-wall' }, surface: { name: 'paintedplaster017', tileM: 2 } },
  { name: 'hood-front', label: 'fume hood front', struck: 'equipment', pattern: 'hood', tileM: [1.5, 2.2], base: palette.labWhite, line: palette.labSeam, front: { rest: 'lab-wall' }, surface: { name: 'paintedplaster017', tileM: 2 } },
  // Decision 296: the plain equipment of the first three zones. A case tile is one case, so a big box reads as a stack.
  { name: 'flight-case', label: 'flight cases (stacked)', struck: 'equipment', pattern: 'case', tileM: [0.75, 0.85], base: '#4d5154', line: palette.labSeam, surface: { name: 'paintedplaster017', tileM: 2, bump: 0.25 } },
  { name: 'sample-crate', label: 'plastic crates (stacked)', struck: 'equipment', pattern: 'case', tileM: [1, 0.5], base: palette.labWhite, line: palette.metal, surface: { name: 'paintedplaster017', tileM: 2 } },
  { name: 'coolant-tank', label: 'tank in a steel cage', struck: 'equipment', pattern: 'cage', tileM: [0.7, 0.6], base: palette.labWhite, line: palette.metal, surface: { name: 'paintedplaster017', tileM: 2 } },
  { name: 'gas-cage', label: 'gas cylinders behind bars', struck: 'metal', pattern: 'cylinders', tileM: [0.5, 1.5], base: palette.darkMetal, line: palette.metal, surface: { name: 'paintedplaster017', tileM: 2, bump: 0.25 } },
  { name: 'painted-steel', label: 'painted steel (worn, for ducts)', struck: 'metal', pattern: 'plain', tileM: [2, 2], base: palette.metal, line: palette.metalLine, files: { name: 'paintedmetal014', tint: '#c4d0dc' } },
  { name: 'clean-steel', label: 'painted steel (clean)', struck: 'metal', pattern: 'plain', tileM: [2, 2], base: '#5a5e61', line: '#53575a', surface: { name: 'paintedplaster017', tileM: 2, bump: 0.25 } },
  { name: 'steel-plates', label: 'riveted steel plates', struck: 'metal', pattern: 'plates', tileM: [1.5, 1.5], base: '#898c8f', line: '#6a6d70', surface: { name: 'paintedplaster017', tileM: 2, bump: 0.25 } },
];

export const materialNames: readonly string[] = materialDefs.map((def) => def.name);
export const materialDef = (name: string): MaterialDef | undefined => materialDefs.find((def) => def.name === name);

/** The material a box gets when it names none: walls are lab wall panels, everything else metal panels. */
export const defaultMaterial = (kind: 'wall' | 'prop' | 'marker'): string => (kind === 'wall' ? 'lab-wall' : 'metal-panel');

/** The floor: the bare floor is tiles; a patch with its own footstep surface gets the matching look. */
export const floorMaterial = { bare: 'floor-tiles', tile: 'floor-tiles', metal: 'metal-floor', concrete: 'concrete' } as const;

/** A first guess from a piece's label, for the grey equipment no model fits (the owner changes it by eye); null: keep the default. */
export function suggestMaterial(label: string): string | null {
  // The first rule that matches wins, so floors and structure come before equipment ("server core floor" is a floor).
  const rules: [RegExp, string][] = [
    [/floor|deck/i, 'metal-floor'],
    [/pillar|catwalk|parapet/i, 'concrete'],
    [/server|power cabinet|rack/i, 'rack-front'],
    [/locker|cupboard|ppe/i, 'lockers-front'],
    [/fridge|chiller|cooling/i, 'fridge-front'],
    [/fume hood/i, 'hood-front'],
    [/console/i, 'screen'],
  ];
  return rules.find(([pattern]) => pattern.test(label))?.[1] ?? null;
}
