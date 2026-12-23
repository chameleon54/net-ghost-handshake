import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { architectureSizeM } from '../src/data/codeModels';
import { chamberLevel } from '../src/data/chamber';
import { checkLevel, levelToJson, type LevelData, type LevelMarking } from '../src/level/levelData';
import { pickAt } from '../src/level/levelEdit';
import { buildCodeModel } from '../src/life/codeModels';
import { markingGeometry } from '../src/life/markings';

// The chamber's architecture (5.5f, decision 300): pieces made in code, and markings painted on walls (level format 12).

const wallBand: LevelMarking = { id: 'band', kind: 'wall-band', xM: -15, yM: 2.5, zM: 0, widthM: 24, depthM: 0.3, yawDeg: 90, onWall: true };

const level = (): LevelData => ({
  formatVersion: 12,
  name: 'small',
  floor: { widthM: 40, depthM: 40, surfaces: [], hazards: [] },
  start: { id: 'start', xM: 0, zM: 3, yawDeg: 0 },
  dummies: [],
  spawns: [],
  boxes: [],
  dressing: [],
  markings: [wallBand, { id: 'stain', kind: 'stain', xM: 2, yM: 0, zM: 2, widthM: 1, depthM: 0.6, yawDeg: 0 }],
  coverAdd: [],
  coverRemove: [],
  acousticZones: [],
  speakers: [],
  arrivals: [],
});

describe('architecture made in code', () => {
  it('a door frame leaves its whole doorway clear (2 m by 2.5 m): nothing narrows a door', () => {
    const { doorWidthM, doorHeightM } = architectureSizeM;
    for (const part of buildCodeModel('code:door-frame').parts) {
      const position = part.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i++) {
        const inside = Math.abs(position.getX(i)) < doorWidthM / 2 - 1e-6 && position.getY(i) < doorHeightM - 1e-6;
        expect(inside, `a corner at ${position.getX(i)}, ${position.getY(i)}`).toBe(false);
      }
    }
  });

  it('ceiling squares are 6 m and meet edge to edge; a truss spans one square', () => {
    const coffers = buildCodeModel('code:ceiling-coffers').bounds;
    expect(coffers.max.x - coffers.min.x).toBeCloseTo(architectureSizeM.cofferM, 5);
    expect(coffers.max.z - coffers.min.z).toBeCloseTo(architectureSizeM.cofferM, 5);
    expect(coffers.max.y).toBeCloseTo(architectureSizeM.cofferRibDepthM, 5);
    const truss = buildCodeModel('code:truss').bounds;
    expect(truss.max.x - truss.min.x).toBeCloseTo(architectureSizeM.trussLengthM, 5);
  });

  it('a flickering light blinks; a steady one does not', () => {
    const blinks = (name: string) => buildCodeModel(name).parts.map((part) => (part.material as { userData: { blink?: string } }).userData.blink).filter(Boolean);
    expect(blinks('code:pendant-light')).toEqual(['steady']);
    expect(blinks('code:pendant-light-flicker')).toEqual(['activity']);
  });
});

describe('markings on walls (format 12)', () => {
  it('are read and written back with onWall; a floor marking stays without it; an older file still loads', () => {
    const checked = checkLevel(JSON.parse(JSON.stringify(level())));
    expect(checked.markings[0]).toEqual(wallBand);
    expect(checked.markings[1].onWall).toBeUndefined();
    expect(levelToJson(checked)).toContain('"onWall":true');
    expect(checkLevel({ ...level(), formatVersion: 11, markings: [level().markings[1]] }).formatVersion).toBe(12);
  });

  it('stand upright on their bottom edge, just off the wall, facing the way they are turned', () => {
    const geometry = markingGeometry(wallBand);
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!;
    expect(bounds.min.y).toBeCloseTo(2.5, 5);
    expect(bounds.max.y).toBeCloseTo(2.8, 5);
    expect(bounds.max.z - bounds.min.z).toBeCloseTo(24, 5); // along the west wall
    expect(bounds.min.x).toBeGreaterThan(-15); // a few millimetres into the room...
    expect(bounds.max.x).toBeLessThan(-14.99);
    const normal = geometry.getAttribute('normal');
    expect(new Vector3(normal.getX(0), normal.getY(0), normal.getZ(0)).x).toBeCloseTo(1, 5); // ...facing east, into the room
  });

  it('are picked in the editor by looking at the wall', () => {
    expect(pickAt(level(), new Vector3(-10, 2.65, 1), new Vector3(-1, 0, 0))).toBe('band');
    expect(pickAt(level(), new Vector3(-10, 1.5, 1), new Vector3(-1, 0, 0))).toBeNull(); // under the band: nothing there
  });
});

describe('the chamber (5.5f)', () => {
  it('has a door frame round each of its four doors, its ceilings, and no grey upper walls', () => {
    expect(chamberLevel.dressing.filter((item) => item.model === 'code:door-frame')).toHaveLength(4);
    expect(chamberLevel.boxes.filter((box) => box.id.startsWith('arch-ceiling'))).toHaveLength(5);
    const upper = chamberLevel.boxes.filter((box) => box.kind === 'wall' && (box.yM ?? 0) >= 2.5 && /^(north|south|east|west)-wall/.test(box.id));
    expect(upper.length).toBeGreaterThan(0);
    expect(upper.every((box) => box.material === 'concrete')).toBe(true);
  });
});
