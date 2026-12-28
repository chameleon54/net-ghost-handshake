import * as THREE from 'three';
import { lightingConfig } from '../config/lighting';
import { equipmentSizeM } from '../data/codeModels';
import { palette } from '../data/materials';
import type { LoadedModel } from '../level/models';
import { box, glow, labMaterial, metreUvs, part, pipe, solid } from './architecture';

// Equipment and services made in code (5.5g follow-up, decision 304): the gas cylinder store and the coolant tank, drawn as
// real shapes instead of pictures on a box (their boxes stay the collision and the cover), and the pieces that connect the
// test rig: cable risers to the ceiling's trays, floor cable covers, the coolant hose; and the rig's enclosure as a sealed
// test chamber (5.5g follow-up 2). Sizes are in metres (placed with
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
  const steel = labMaterial('clean-steel', '#8f979d');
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

/** One tall red gas bottle with a yellow shoulder, held to the wall by a bracket and a chain. It explodes (5.8 part C). */
function gasBottle(): Part[] {
  const r = 0.12;
  const body = 1.15;
  const wall = -equipmentSizeM.bottleFromWallM;
  const steel = solid(palette.darkMetal, 0.6, 0.5);
  const bracketAt = [0.35, 0.95];
  const brackets = bracketAt.flatMap((y) => [box(0.3, 0.06, 0.02, 0, y, wall + 0.01), box(0.03, 0.05, r - wall, -r - 0.015, y, (wall + 0.02) / 2), box(0.03, 0.05, r - wall, r + 0.015, y, (wall + 0.02) / 2), box(0.3, 0.02, 0.012, 0, y, r + 0.006)]);
  return [
    part(solid('#a32218', 0.35, 0.4), upright(r, body, 0, 0, 0)),
    part(solid('#d1a21d', 0.35, 0.4), dome(r, r, 0, body, 0), new THREE.CylinderGeometry(r + 0.002, r + 0.002, 0.1, 16, 1, true).translate(0, 0.68, 0)),
    part(solid('#b08d3c', 0.7, 0.35), upright(0.025, 0.12, 0, body + r - 0.01, 0, 8), pipe(0.015, 0.1, 0.03, body + r + 0.06, 0)),
    part(steel, ...brackets),
  ];
}

/** A white coolant tank with a domed top on four legs, a blue band, a gauge on its front and an outlet on its +x side, in a steel cage. */
function coolantTank(): Part[] {
  const { tankWidthM: width, tankHeightM: height } = equipmentSizeM;
  const r = 0.55;
  const legs = 0.35;
  const body = 1.55;
  const top = legs + body;
  const steel = labMaterial('clean-steel', '#8f979d');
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

/** A cable `r` thick through `points`: straight lengths with a short round bend at each corner. */
function bentCable(points: THREE.Vector3[], r: number): THREE.BufferGeometry[] {
  const bend = 0.09;
  const pieces: THREE.BufferGeometry[] = [];
  let from = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const corner = points[i];
    const before = corner.clone().add(points[i - 1].clone().sub(corner).setLength(bend));
    const after = corner.clone().add(points[i + 1].clone().sub(corner).setLength(bend));
    pieces.push(new THREE.TubeGeometry(new THREE.LineCurve3(from, before), 1, r, 6));
    pieces.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(before, corner, after), 4, r, 6));
    from = after;
  }
  pieces.push(new THREE.TubeGeometry(new THREE.LineCurve3(from, points[points.length - 1]), 1, r, 6));
  return pieces;
}

/**
 * What ties the two server floors together: six cables from a plant room cabinet's top, up a ladder rack, forward under
 * the server core's floor, through it in a steel collar, up the end of the racks above and over onto their top. The racks'
 * end is the plane x 0 (the cables run on its -x side), the cabinet's middle is z 0.
 */
function serverRiser(): Part[] {
  const { serverRiserM: height, serverRiserForwardM: forward, serverFloorFromM: under, serverFloorToM: floor } = equipmentSizeM;
  const x = -0.06;
  const runAt = under - 0.25; // the middle of the level run under the floor
  const colours = ['#1b1e21', '#2f6ea8', '#1b1e21', '#c9772b', '#2f6ea8', '#1b1e21'];
  const cables = colours.map((colour, i) => {
    const across = (i - 2.5) * 0.06;
    // The cable nearest the front turns forward lowest, so none crosses another.
    const points = [[x, 0, across], [x, runAt - across, across], [x, runAt - across, forward + across], [x, height + 0.05, forward + across], [0.3, height + 0.05, forward + across]];
    return part(solid(colour, 0.05, 0.7), ...bentCable(points.map(([px, py, pz]) => new THREE.Vector3(px, py, pz)), 0.024));
  });
  // Two lengths of ladder rack behind the cables: cabinet to the run, and the core's floor to the racks' top.
  const ladder = (from: number, to: number, z: number) => [
    ...[-0.19, 0.19].map((side) => box(0.05, to - from, 0.03, -0.025, (from + to) / 2, z + side)),
    ...Array.from({ length: Math.floor((to - from) / 0.3) }, (_, i) => box(0.02, 0.03, 0.38, -0.015, from + 0.15 + i * 0.3, z)),
  ];
  const rack = part(solid('#b4babe', 0.55, 0.5), ...ladder(0, runAt - 0.2, 0), ...ladder(floor, height, forward));
  const collar = (y: number) => box(0.2, 0.05, 0.46, x, y, forward);
  const boots = part(solid(palette.darkMetal, 0.5, 0.6), collar(under - 0.025), collar(floor + 0.025), box(0.2, 0.08, 0.46, x, 0.04, 0), box(0.16, 0.12, 0.46, 0.3, height + 0.06, forward));
  return [...cables, rack, boots];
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

/**
 * What a viewport shows: the lit inside of the chamber through thick glass, a test stand with a sealed vessel on it in a
 * pale green haze, darker at the rim. Unlit, so it glows. A plain light in tests (no canvas there).
 */
function chamberInside(): THREE.Material {
  if (typeof document === 'undefined') return glow(0x6fd3b4, 'steady');
  const px = 128;
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const g = canvas.getContext('2d')!;
  const air = g.createLinearGradient(0, 0, 0, px);
  air.addColorStop(0, '#d8fff2');
  air.addColorStop(0.35, '#6fd3b4');
  air.addColorStop(1, '#0f3a31');
  g.fillStyle = air;
  g.fillRect(0, 0, px, px);
  g.fillStyle = 'rgba(255, 255, 255, 0.85)'; // the light strip along the inside's ceiling
  g.fillRect(10, 6, 108, 6);
  g.fillStyle = 'rgba(10, 30, 26, 0.75)'; // the stand and its vessel, as shapes behind the haze
  g.fillRect(44, 72, 40, 56);
  g.fillRect(30, 66, 68, 6);
  g.beginPath();
  g.ellipse(64, 46, 15, 20, 0, 0, Math.PI * 2);
  g.fill();
  const mist = g.createRadialGradient(64, 60, 10, 64, 60, 90);
  mist.addColorStop(0, 'rgba(190, 255, 230, 0.35)');
  mist.addColorStop(1, 'rgba(190, 255, 230, 0)');
  g.fillStyle = mist;
  g.fillRect(0, 0, px, px);
  const rim = g.createRadialGradient(64, 64, 40, 64, 64, 92);
  rim.addColorStop(0, 'rgba(0, 0, 0, 0)');
  rim.addColorStop(1, 'rgba(0, 0, 0, 0.55)');
  g.fillStyle = rim;
  g.fillRect(0, 0, px, px);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color().setScalar(lightingConfig.viewportBrightness) });
}

/**
 * The test rig's enclosure as a sealed containment test chamber, filling its box exactly (the box stays the collision and
 * the sightline blocker, so the windows only show a picture of the inside): white panelled walls in a dark steel frame with ribs, a
 * round pressure hatch with a wheel and a porthole on its east side (+x, facing the console), glowing viewports on the
 * other sides, gauges and status lights by the hatch, a filter unit on the roof, a gland where the riser's cables go in
 * and the coolant inlet the hose fits on (west side, 1.4 m up).
 */
function testChamber(): Part[] {
  const { chamberWidthM: width, chamberHeightM: height, chamberDepthM: depth } = equipmentSizeM;
  const [halfX, halfZ] = [width / 2, depth / 2];
  const relief = 0.12; // how far the frame, ribs, hatch and window frames stand out from the walls
  const plinth = 0.12;
  const roofAt = 3.72;
  const cap = 0.1;
  const wallHeight = roofAt - plinth;
  const wallMiddle = plinth + wallHeight / 2;
  const [wallX, wallZ] = [halfX - relief, halfZ - relief];

  const walls = part(labMaterial('lab-wall', palette.labWhite), metreUvs(box(wallX * 2, wallHeight, wallZ * 2, 0, wallMiddle, 0)));
  const frameSteel = labMaterial('metal-panel', palette.metal);
  const posts = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => box(0.16, wallHeight, 0.16, sx * (halfX - 0.08), wallMiddle, sz * (halfZ - 0.08))));
  const sideRibs = [-1, 1].flatMap((sx) => [-1.6, 1.6].map((z) => box(relief, wallHeight, 0.1, sx * (halfX - relief / 2), wallMiddle, z)));
  const endRibs = [-1, 1].map((sz) => box(0.1, wallHeight, relief, 0, wallMiddle, sz * (halfZ - relief / 2)));
  const roof = box(width, cap, depth, 0, roofAt + cap / 2, 0);
  const frame = part(frameSteel, ...[...posts, ...sideRibs, ...endRibs, roof].map(metreUvs));
  const base = part(solid(palette.darkMetal, 0.5, 0.6), box(width, plinth, depth, 0, plinth / 2, 0));

  // The hatch on the east side: a ring, the door, two hinges, the wheel with its spokes and hub, a porthole.
  const hatchY = 2;
  const hatchSteel = solid('#6f777e', 0.5, 0.45);
  const hatch = part(
    hatchSteel,
    new THREE.TorusGeometry(0.62, 0.06, 8, 24).rotateY(Math.PI / 2).translate(halfX - 0.06, hatchY, 0),
    new THREE.CylinderGeometry(0.58, 0.58, 0.06, 24).rotateZ(Math.PI / 2).translate(wallX + 0.03, hatchY, 0),
    box(0.08, 0.16, 0.12, halfX - 0.04, hatchY + 0.35, -0.66),
    box(0.08, 0.16, 0.12, halfX - 0.04, hatchY - 0.35, -0.66),
  );
  const wheel = part(
    solid('#b0302a', 0.3, 0.5),
    new THREE.TorusGeometry(0.26, 0.022, 6, 20).rotateY(Math.PI / 2).translate(halfX - 0.03, hatchY, 0),
    box(0.02, 0.52, 0.03, halfX - 0.035, hatchY, 0),
    box(0.02, 0.03, 0.52, halfX - 0.035, hatchY, 0),
    pipe(0.05, 0.05, halfX - 0.035, hatchY, 0),
  );

  // Viewports: [x or z along the wall, which wall, width, height]. Each is a frame standing out of the wall, and the
  // picture of the inside just in front of the wall.
  const windowY = 2.2;
  const viewports: [number, 'south' | 'north' | 'west', number, number][] = [
    [-0.7, 'south', 1, 0.8],
    [0.7, 'south', 1, 0.8],
    [-0.7, 'north', 1, 0.8],
    [0.7, 'west', 1.2, 0.8],
  ];
  const windowFrames: THREE.BufferGeometry[] = [];
  const panes: THREE.BufferGeometry[] = [];
  const bar = 0.07;
  for (const [along, wall, w, h] of viewports) {
    // Built facing +z on the south wall, then turned onto its wall.
    const pieces = [
      box(w, bar, relief, along, windowY + h / 2 - bar / 2, wallZ + relief / 2),
      box(w, bar, relief, along, windowY - h / 2 + bar / 2, wallZ + relief / 2),
      box(bar, h - 2 * bar, relief, along - w / 2 + bar / 2, windowY, wallZ + relief / 2),
      box(bar, h - 2 * bar, relief, along + w / 2 - bar / 2, windowY, wallZ + relief / 2),
    ];
    const pane = new THREE.PlaneGeometry(w - 2 * bar, h - 2 * bar).translate(along, windowY, wallZ + 0.01);
    const turn = (g: THREE.BufferGeometry) => {
      if (wall === 'north') return g.rotateY(Math.PI);
      if (wall === 'west') return g.translate(0, 0, wallX - wallZ).rotateY(-Math.PI / 2);
      return g;
    };
    windowFrames.push(...pieces.map(turn));
    panes.push(turn(pane));
  }
  const porthole = new THREE.CircleGeometry(0.1, 16).rotateY(Math.PI / 2).translate(wallX + 0.065, hatchY + 0.4, 0);
  const inside = part(chamberInside(), ...panes, porthole);
  const frames = part(hatchSteel, ...windowFrames);

  // By the hatch: two gauges, and three status lights.
  const gaugeZ = -1.05;
  const gaugeBodies = part(solid(palette.darkMetal, 0.5, 0.5), pipe(0.07, 0.05, halfX - 0.035, 2.4, gaugeZ), pipe(0.07, 0.05, halfX - 0.035, 1.95, gaugeZ));
  const gaugeFaces = part(solid('#f4f4ef', 0, 0.6), pipe(0.058, 0.01, halfX - 0.005, 2.4, gaugeZ), pipe(0.058, 0.01, halfX - 0.005, 1.95, gaugeZ));
  const light = (y: number) => box(0.01, 0.05, 0.05, halfX - 0.005, y, 1.05);
  const lights = [
    part(glow(0x4dff88, 'steady'), light(2.5)),
    part(glow(0x4dff88, 'activity'), light(2.4)),
    part(glow(0xffa31a, 'slow'), light(2.3)),
  ];

  // On the roof: the filter unit with its grille, and the gland the riser's cables go into (the riser stands over it, at x 1.3, z -1.9).
  const unitTop = height - 0.02;
  const unit = box(1.6, unitTop - roofAt - cap, 2.6, -0.2, (roofAt + cap + unitTop) / 2, 0.3);
  const slats = Array.from({ length: 9 }, (_, i) => box(1.4, 0.02, 0.04, -0.2, height - 0.01, 0.3 - 1.1 + i * 0.275));
  const gland = box(0.42, height - roofAt - cap, 0.22, halfX - 0.22, (roofAt + cap + height) / 2, -1.9); // up to the box top, where the riser stands
  const roofKit = part(solid(palette.darkMetal, 0.45, 0.55), unit, ...slats, gland);

  // The coolant inlet on the west side, where the hose ends (x -1.5, 1.4 m up, z -1).
  const inlet = part(solid('#8c9399', 0.6, 0.4), pipe(0.06, relief, -halfX + relief / 2, 1.4, -1), pipe(0.1, 0.03, -wallX - 0.015, 1.4, -1));

  return [base, walls, frame, hatch, wheel, frames, inside, gaugeBodies, gaugeFaces, ...lights, roofKit, inlet];
}

/** The equipment and services pieces' parts by name, or null for a name that is not one. */
export function equipmentParts(name: string): Part[] | null {
  switch (name) {
    case 'gas-cylinder-store':
      return gasCylinderStore();
    case 'gas-bottle':
      return gasBottle();
    case 'coolant-tank':
      return coolantTank();
    case 'cable-riser':
      return cableRiser(equipmentSizeM.riserM);
    case 'cable-drop':
      return cableRiser(equipmentSizeM.dropM);
    case 'server-riser':
      return serverRiser();
    case 'cable-cover':
      return cableCover();
    case 'coolant-hose':
      return coolantHose();
    case 'test-chamber':
      return testChamber();
  }
  return null;
}
