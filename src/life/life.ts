import * as THREE from 'three';
import { fixtureConfig } from '../config/fixtures';
import { lifeConfig } from '../config/life';
import type { LevelDressing } from '../level/levelData';
import { palette } from '../data/materials';
import { nextBuffer } from '../fx/spareBuffers';
import { madeMaterial, rackUnits } from '../level/materials';
import { dressingMatrix } from '../level/modelFit';
import type { DressingDrawing, LoadedModel } from '../level/models';
import type { Blink } from './codeModels';
import { draw, drawPictures } from './screens';

// Signs of life (5.5d, decision 299): plays what makes the chamber look switched on. Each frame fan blades and the beacon's
// beam turn (their copies in the instanced meshes are rewritten), and status lights blink; ten times a second the screens'
// pictures are redrawn; a few times a second the server racks' painted lights change. Its clock stops with the game
// (paused, dead). A broken fixture (5.8) has its own copy darkened and its turning parts run down. Nothing here touches the game's rules.

/** A turning part's copy: where it is drawn, and how it turns. */
interface Spinner {
  /** Which piece of decoration it is part of. */
  piece: number;
  mesh: THREE.InstancedMesh;
  index: number;
  base: THREE.Matrix4;
  centre: THREE.Vector3;
  axis: THREE.Vector3;
  turnsPerSec: number;
  /** A swinging part (a security camera): how far each way, degrees. */
  sweepDeg?: number;
  /** Where in its turn it starts, so two fans side by side are out of step. */
  startTurn: number;
  /** When its fixture broke (5.8), or null while it runs. */
  brokenAtSec: number | null;
}

/** A number that looks random but is the same for the same input. */
const noise = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/** How bright a light playing `blink` is at `timeSec`, 0 (off) to 1 (on). */
export function blinkLevel(blink: Blink, timeSec: number, phase: number): number {
  switch (blink) {
    case 'steady':
      return 1;
    case 'slow':
      return (timeSec / lifeConfig.slowBlinkSec + phase) % 1 < 0.5 ? 1 : 0;
    case 'quick':
      return (timeSec / lifeConfig.quickBlinkSec + phase) % 1 < 0.5 ? 1 : 0;
    case 'activity':
      return noise(Math.floor(timeSec / lifeConfig.activityStepSec) + phase * 1000) < 0.55 ? 1 : 0;
    case 'faulty':
      return noise(Math.floor(timeSec / lifeConfig.faultyStepSec) + phase * 1000) < lifeConfig.faultyOnShare ? 1 : 0;
    case 'pulse':
      return 0.5 + 0.5 * Math.sin((timeSec * lifeConfig.beaconPulsePerSec + phase) * Math.PI * 2);
  }
}

/** For how long something has turned at full speed by `timeSec`, if it broke at `brokenAtSec`: from then on it slows to a stop. */
export function turningSec(timeSec: number, brokenAtSec: number | null): number {
  if (brokenAtSec === null) return timeSec;
  return brokenAtSec + fixtureConfig.runDownSec * (1 - Math.exp(-(timeSec - brokenAtSec) / fixtureConfig.runDownSec));
}

export class Life {
  private timeSec = 0;
  private nextPictureSec = 0;
  private nextRackSec = 0;
  private readonly dead = new THREE.Color().setScalar(fixtureConfig.deadBrightness);
  private readonly whole = new THREE.Color(1, 1, 1);
  private readonly spinners: Spinner[] = [];
  private readonly lights: THREE.MeshBasicMaterial[] = [];
  private readonly spinnerMeshes: ReadonlySet<THREE.InstancedMesh>;
  private readonly turn = new THREE.Matrix4();
  private readonly step = new THREE.Matrix4();
  private readonly out = new THREE.Matrix4();
  /** The server racks' glowing lights: a canvas the size of the rack picture, black but for the lights that are on. */
  private rack: { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture } | null = null;
  /** The console faces' material (code-drawn `screen`), if some box uses it. */
  private readonly consoleScreen: THREE.MeshStandardMaterial | undefined;

  constructor(dressing: readonly LevelDressing[], private readonly drawing: DressingDrawing, models: ReadonlyMap<string, LoadedModel>) {
    dressing.forEach((item, i) => {
      const slot = drawing.slots[i];
      const model = models.get(item.model);
      if (!slot || !model) return;
      const base = dressingMatrix(item, model.bounds);
      model.parts.forEach((part, k) => {
        if (part.spin) this.spinners.push({ piece: i, mesh: slot.meshes[k], index: slot.index, base, ...part.spin, startTurn: noise(i), brokenAtSec: null });
      });
    });
    this.spinnerMeshes = new Set(this.spinners.map((spinner) => spinner.mesh));
    const seen = new Set<THREE.Material>();
    for (const mesh of drawing.meshes) {
      for (const material of [mesh.material].flat()) {
        if (seen.has(material) || !material.userData.blink) continue;
        seen.add(material);
        this.lights.push(material as THREE.MeshBasicMaterial);
      }
    }
    this.consoleScreen = madeMaterial('screen') as THREE.MeshStandardMaterial | undefined;
    const rack = madeMaterial('rack-front') as THREE.MeshStandardMaterial | undefined;
    if (rack?.map) this.rack = this.glowingRackLights(rack);
  }

  update(dtSec: number): void {
    this.timeSec += dtSec;
    const t = this.timeSec;
    for (const mesh of this.spinnerMeshes) mesh.instanceMatrix = nextBuffer(mesh.instanceMatrix);
    for (const spinner of this.spinners) {
      const turn = (spinner.startTurn + turningSec(t, spinner.brokenAtSec) * spinner.turnsPerSec) * Math.PI * 2;
      const angle = spinner.sweepDeg === undefined ? turn : THREE.MathUtils.degToRad(spinner.sweepDeg) * Math.sin(turn);
      // Turned round its centre: move the centre to the origin, turn, move back; then placed as the piece is.
      this.turn.makeTranslation(spinner.centre.x, spinner.centre.y, spinner.centre.z);
      this.turn.multiply(this.step.makeRotationAxis(spinner.axis, angle));
      this.turn.multiply(this.step.makeTranslation(-spinner.centre.x, -spinner.centre.y, -spinner.centre.z));
      spinner.mesh.setMatrixAt(spinner.index, this.out.multiplyMatrices(spinner.base, this.turn));
    }
    for (const light of this.lights) {
      const level = blinkLevel(light.userData.blink as Blink, t, light.userData.phase as number);
      light.color.copy(light.userData.colour as THREE.Color).multiplyScalar(lifeConfig.offBrightness + (1 - lifeConfig.offBrightness) * level);
    }
    if (t >= this.nextPictureSec) {
      this.nextPictureSec = t + 1 / lifeConfig.pictureRateHz;
      drawPictures(t);
      const face = this.consoleScreen?.map;
      if (face) {
        draw('table', face.image as HTMLCanvasElement, t);
        face.needsUpdate = true;
      }
    }
    if (this.rack && t >= this.nextRackSec) {
      this.nextRackSec = t + 1 / lifeConfig.rackLightRateHz;
      this.drawRackLights(t);
    }
  }

  /** A fixture broke (5.8): its lights go dark and what turns on it runs down. `piece` is its place in the dressing list. */
  break(piece: number): void {
    this.shade(piece, this.dead);
    for (const spinner of this.spinners) if (spinner.piece === piece) spinner.brokenAtSec = this.timeSec;
  }

  /** The broken `pieces` light and turn again (a restart). */
  mend(pieces: Iterable<number>): void {
    for (const piece of pieces) this.shade(piece, this.whole);
    for (const spinner of this.spinners) spinner.brokenAtSec = null;
  }

  /** Gives one piece's lights their colour (screens belong to the props, src/props/propsView.ts). */
  private shade(piece: number, colour: THREE.Color): void {
    const slot = this.drawing.slots[piece];
    for (const mesh of slot?.meshes ?? []) {
      if (!mesh.instanceColor || (mesh.material as THREE.Material).userData.screen) continue;
      mesh.instanceColor = nextBuffer(mesh.instanceColor);
      mesh.setColorAt(slot!.index, colour);
    }
  }

  /** Gives the rack material a glow map of its own lights, so they shine in the dark lab and can blink. */
  private glowingRackLights(rack: THREE.MeshStandardMaterial): { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture } {
    const picture = rack.map!.image as HTMLCanvasElement;
    const canvas = document.createElement('canvas');
    canvas.width = picture.width;
    canvas.height = picture.height;
    canvas.getContext('2d', { willReadFrequently: true }); // kept in normal memory, see `picture` in screens.ts
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.copy(rack.map!.repeat);
    rack.emissive.set(0xffffff);
    rack.emissiveMap = texture;
    rack.needsUpdate = true;
    return { canvas, texture };
  }

  /** The rack lights now: the accent ones blink slowly, the rest flicker with disk and network activity. */
  private drawRackLights(timeSec: number): void {
    const { canvas, texture } = this.rack!;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#000000';
    g.fillRect(0, 0, canvas.width, canvas.height);
    rackUnits(canvas.width, canvas.height).forEach((unit, i) => {
      const on = unit.accent ? blinkLevel('slow', timeSec, i * 0.21) > 0 : blinkLevel('activity', timeSec, i * 0.13) > 0;
      if (!on) return;
      g.fillStyle = unit.accent ? palette.accent : palette.light;
      g.fillRect(unit.light.x, unit.light.y, unit.light.w, unit.light.h);
    });
    texture.needsUpdate = true;
  }
}
