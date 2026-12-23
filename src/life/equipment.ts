import * as THREE from 'three';
import { equipmentSizeM } from '../data/codeModels';
import { palette } from '../data/materials';
import type { LoadedModel } from '../level/models';
import { box, labMaterial, metreUvs, part, pipe, solid } from './architecture';

// Equipment and services made in code (5.5g follow-up, decision 304): the gas cylinder store and the coolant tank, drawn as
// real shapes instead of pictures on a box (their boxes stay the collision and the cover), and the pieces that connect the
// test rig: cable risers to the ceiling's trays, floor cable covers, the coolant hose. Sizes are in metres (placed with
// scale 1 or fitted to a box of the same size), the base is at y 0, the front faces +z. The catalogue is in
// src/data/codeModels.ts.

type Part = LoadedModel['parts'][number];

/** An upright cylinder, radius `r`, `height` tall, standing on y = `bottom` at (x, z). */
const upright = (r: number, height: number, x: number, bottom: number, z: number, sides = 16) => new THREE.CylinderGeometry(r, r, height, sides).translate(x, bottom + height / 2, z);

/** A dome (half a sphere, flattened to `rise` high) on y = `bottom` at (x, z). */
const dome = (r: number, rise: number, x: number, bottom: number, z: number, sides = 16) => new THREE.SphereGeometry(r, sides, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, rise / r, 1).translate(x, bottom, z);

/** The four corner posts of a cage `width` square and `height` tall, and square rails round it at each height in `railsAt`. */
function cageFrame(width: number, height: number, railsAt: readonly number[], bar: number): THREE.BufferGeometry[] {
  const edge = width / 2 - bar / 2;
  const pieces = [-edge, edge].flatMap((x) => [-edge, edge].map((z) => box(bar, height, bar, x, height / 2, z)));
  for (const y of railsAt) {
    for (const side of [-edge, edge]) {
      pieces.push(box(width, bar, bar, 0, y, side)); // along x
      pieces.push(box(bar, bar, width, side, y, 0)); // along z
    }
  }
  return pieces;
}

/**
 * Six tall gas cylinders, chained in two rows inside a barred steel cage on a base plate, its back a solid panel. Each
 * cylinder's body and shoulder are painted in the usual gas colours.
 */
function gasCylinderStore(): Part[] {
  const size = equipmentSizeM.gasStoreM;
  const bar = 0.05;
  const plate = 0.05;
  const edge = size / 2 - bar / 2;
  const steel = labMaterial('painted-steel', '#8f979d');
  const frame = cageFrame(size, size, [plate + 0.7, size - bar / 2], bar);
  const bars: THREE.BufferGeometry[] = [];
  for (let along = -size / 2 + 0.125; along <= size / 2 - 0.12; along += 0.125) {
    bars.push(box(0.025, size, 0.025, along, size / 2, edge)); // the front
    bars.push(box(0.025, size, 0.025, -edge, size / 2, along)); // the sides
    bars.push(box(0.025, size, 0.025, edge, size / 2, along));
  }
  const back = box(size, size - plate, 0.02, 0, plate + (size - plate) / 2, -edge);
  const cage = part(steel, ...[...frame, ...bars, back].map(metreUvs));
  const base = part(solid(palette.darkMetal, 0.5, 0.6), box(size, plate, size, 0, plate / 2, 0));

  // [body colour, shoulder colour] for each of the six, front row first.
  const colours: [string, string][] = [
    ['#2b2f33', '#e8e8e4'],
    ['#2f5d8a', '#2f5d8a'],
    ['#7b2a2a', '#7b2a2a'],
    ['#5c6670', '#d1a21d'],
    ['#2b2f33', '#2b2f33'],
    ['#3a6b3a', '#e8e8e4'],
  ];
  const r = 0.11;
  const body = 1.15;
  const byColour = new Map<string, THREE.BufferGeometry[]>();
  const add = (colour: string, geometry: THREE.BufferGeometry) => byColour.set(colour, [...(byColour.get(colour) ?? []), geometry]);
  const valves: THREE.BufferGeometry[] = [];
  colours.forEach(([bodyColour, shoulderColour], i) => {
    const [x, z] = [(i % 3) * 0.45 - 0.45, i < 3 ? 0.3 : -0.3];
    add(bodyColour, upright(r, body, x, plate, z, 12));
    add(shoulderColour, dome(r, r, x, plate + body, z, 12));
    valves.push(upright(0.025, 0.12, x, plate + body + r - 0.01, z, 8));
  });
  const cylinders = [...byColour].map(([colour, pieces]) => part(solid(colour, 0.35, 0.45), ...pieces));
  const brass = part(solid('#b08d3c', 0.7, 0.35), ...valves);
  const chain = part(solid(palette.darkMetal, 0.6, 0.5), box(size - 0.2, 0.025, 0.025, 0, 0.95, 0.43), box(size - 0.2, 0.025, 0.025, 0, 0.95, -0.17));
  return [base, cage, ...cylinders, brass, chain];
}

/** A white coolant tank with a domed top on four legs, a blue band, a gauge on its front and an outlet on its +x side, in a steel cage. */
function coolantTank(): Part[] {
  const { tankWidthM: width, tankHeightM: height } = equipmentSizeM;
  const r = 0.55;
  const legs = 0.35;
  const body = 1.55;
  const top = legs + body;
  const steel = labMaterial('painted-steel', '#8f979d');
  const cage = part(steel, ...cageFrame(width, height, [0.4, 1.4, height - 0.025], 0.05).map(metreUvs));
  const white = part(solid(palette.labWhite, 0.25, 0.35), upright(r, body, 0, legs, 0, 24), dome(r, 0.22, 0, top, 0));
  const band = part(solid('#3b6ea5', 0.2, 0.5), upright(r + 0.006, 0.12, 0, legs + 1.2, 0, 24));
  const legPieces = [-0.35, 0.35].flatMap((x) => [-0.35, 0.35].map((z) => box(0.06, legs, 0.06, x, legs / 2, z)));
  const fittings = part(
    solid('#8c9399', 0.55, 0.4),
    ...legPieces,
    upright(0.04, 0.18, 0, top + 0.2, 0, 10),
    new THREE.TorusGeometry(0.08, 0.012, 6, 16).rotateX(Math.PI / 2).translate(0, top + 0.38, 0),
    pipe(0.05, 0.2, r + 0.05, 0.9, 0), // the outlet the coolant hose fits on
    new THREE.CylinderGeometry(0.08, 0.08, 0.02, 16).rotateX(Math.PI / 2).translate(0, 1.4, r + 0.01),
  );
  const gaugeFace = part(solid('#f4f4ef', 0, 0.6), new THREE.CylinderGeometry(0.065, 0.065, 0.005, 16).rotateX(Math.PI / 2).translate(0, 1.4, r + 0.022));
  return [cage, white, band, fittings, gaugeFace];
}

/** A run of four cables going straight up `height` metres in a ladder rack, its back (-z) against what it climbs. */
function cableRiser(height: number): Part[] {
  const rungs = Array.from({ length: Math.floor(height / 0.3) }, (_, i) => box(0.3, 0.02, 0.03, 0, 0.15 + i * 0.3, -0.05));
  const rack = part(solid('#b4babe', 0.55, 0.5), box(0.03, height, 0.08, -0.16, height / 2, -0.02), box(0.03, height, 0.08, 0.16, height / 2, -0.02), ...rungs);
  const cables = part(solid('#1b1e21', 0.05, 0.8), ...[-0.09, -0.03, 0.03, 0.09].map((x, i) => upright(0.022 + (i % 2) * 0.006, height, x, 0, 0, 8)));
  return [rack, cables];
}

/** A rubber cable cover lying on the floor along x: a low ramp with a yellow stripe on top, so feet and trolleys go over the cables. */
function cableCover(): Part[] {
  const { coverLengthM: length, coverWidthM: width } = equipmentSizeM;
  const rise = 0.035;
  const shape = new THREE.Shape([new THREE.Vector2(-width / 2, 0), new THREE.Vector2(width / 2, 0), new THREE.Vector2(0.05, rise), new THREE.Vector2(-0.05, rise)]);
  const ramp = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false }).translate(0, 0, -length / 2).rotateY(Math.PI / 2);
  return [part(solid('#1d1f22', 0, 0.9), ramp), part(solid(palette.warning, 0.1, 0.6), box(length, 0.003, 0.035, 0, rise + 0.0015, 0))];
}

/**
 * The coolant hose from the tank's outlet (x = 0, 0.9 m up) down to the floor, up over the edge of the rig's 1 m deck and
 * along it to the rig's west face (x = its length, 1.4 m up), with a clamp at each end.
 */
function coolantHose(): Part[] {
  const { hoseLengthM: length, hoseDeckAtM: deck, hoseDeckHeightM: high } = equipmentSizeM;
  const r = 0.04;
  const points: [number, number][] = [
    [0, 0.9],
    [0.15, 0.75],
    [0.3, 0.35],
    [0.45, r + 0.03],
    [0.8, r],
    [deck - 0.2, r],
    [deck - 0.07, 0.25],
    [deck - 0.04, high * 0.7],
    [deck + 0.05, high + r * 0.6],
    [deck + 0.2, high + r],
    [length - 0.65, high + r],
    [length - 0.3, high + 0.15],
    [length - 0.1, high + 0.35],
    [length, high + 0.4],
  ];
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const tube = new THREE.TubeGeometry(curve, 64, r, 8);
  tube.computeBoundingBox();
  const lift = -Math.min(0, tube.boundingBox!.min.y); // the bends near the floor dip a little below it: the whole hose rises that much
  const clamps = [pipe(r + 0.015, 0.08, 0.04, 0.9, 0), pipe(r + 0.015, 0.08, length - 0.04, high + 0.4, 0)];
  return [part(solid('#22262a', 0.05, 0.75), tube.translate(0, lift, 0)), part(solid('#8c9399', 0.6, 0.4), ...clamps.map((clamp) => clamp.translate(0, lift, 0)))];
}

/** The equipment and services pieces' parts by name, or null for a name that is not one. */
export function equipmentParts(name: string): Part[] | null {
  switch (name) {
    case 'gas-cylinder-store':
      return gasCylinderStore();
    case 'coolant-tank':
      return coolantTank();
    case 'cable-riser':
      return cableRiser(equipmentSizeM.riserM);
    case 'cable-drop':
      return cableRiser(equipmentSizeM.dropM);
    case 'cable-cover':
      return cableCover();
    case 'coolant-hose':
      return coolantHose();
  }
  return null;
}
