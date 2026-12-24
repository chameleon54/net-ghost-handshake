import * as THREE from 'three';
import { lifeConfig } from '../config/life';
import { lightingConfig } from '../config/lighting';
import { palette } from '../data/materials';
import type { LoadedModel } from '../level/models';

// The screens' moving pictures (5.5d, decision 299: plain lab software, some showing the alarm that emptied the room). A
// few pictures are drawn on small canvases and shared: every computer screen shows the log, every laptop the graph, and the
// code-drawn `screen` material (a console face) the sample table. Redrawn ten times a second by src/life/life.ts.
// Browser only: in tests nothing here runs.

export type PictureName = 'log' | 'graph' | 'table';

/** Which part of a model file is its display, found by its material's name, and the picture it shows. */
export const screenParts: Record<string, { material: string; picture: PictureName }> = {
  'prop-computerscreen': { material: 'metal', picture: 'log' },
  'prop-laptop': { material: 'metal', picture: 'graph' },
};

const pictureSizePx: readonly [number, number] = [256, 192];

interface Picture {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  /** The glowing material model displays get (screen parts of instanced models: a knocked one is turned black per copy). */
  material: THREE.MeshBasicMaterial;
}

const pictures = new Map<PictureName, Picture>();

/** A picture's canvas and the material that shows it, made once. */
export function picture(name: PictureName): Picture {
  let known = pictures.get(name);
  if (!known) {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = pictureSizePx;
    // Kept in normal memory: sending a redrawn canvas from the graphics chip's own memory costs over 1 ms a frame.
    // Only a canvas's first getContext may set this.
    canvas.getContext('2d', { willReadFrequently: true });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    // brighter than paint, so a screen glows a little in the dim lab (5.6)
    const material = new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color().setScalar(lightingConfig.screenBrightness) });
    material.userData.screen = true;
    known = { canvas, texture, material };
    pictures.set(name, known);
    draw(name, known.canvas, 0);
  }
  return known;
}

/** Redraws every picture made so far at `timeSec`, with a faint flicker. */
export function drawPictures(timeSec: number): void {
  for (const [name, known] of pictures) {
    draw(name, known.canvas, timeSec);
    known.texture.needsUpdate = true;
    const flicker = 1 - lifeConfig.screenFlicker * (0.5 + 0.5 * Math.sin(timeSec * 37 + name.length));
    known.material.color.setScalar(flicker);
  }
}

/**
 * Gives a model file's display its moving picture: the display part takes the picture's glowing material, with picture
 * coordinates laid flat across it (the file's own map a tiny colour swatch). A model with no display is left as it is.
 */
export function livenScreen(modelName: string, model: LoadedModel): LoadedModel {
  const display = screenParts[modelName];
  if (!display || typeof document === 'undefined') return model;
  const shown = picture(display.picture);
  for (const part of model.parts) {
    if (Array.isArray(part.material) || part.material.name !== display.material) continue;
    flatUvs(part.geometry);
    part.material = shown.material;
  }
  return model;
}

/** Picture coordinates across a flat display: left to right along x, bottom to top along y (the display faces +z, a little up). */
function flatUvs(geometry: THREE.BufferGeometry): void {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const position = geometry.getAttribute('position');
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    uv[i * 2] = (position.getX(i) - min.x) / (max.x - min.x || 1);
    uv[i * 2 + 1] = (position.getY(i) - min.y) / (max.y - min.y || 1);
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Whether the alarm banner shows at this moment (it flashes). */
const alarmOn = (timeSec: number) => timeSec % lifeConfig.alarmFlashSec < lifeConfig.alarmFlashSec * 0.6;

/** A number that looks random but is the same for the same inputs (so the pictures do not jitter between redraws). */
const noise = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/** One picture at `timeSec`. Text is avoided except a few short words: it would be unreadable at this size anyway. */
export function draw(name: PictureName, canvas: HTMLCanvasElement, timeSec: number): void {
  const g = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  g.fillStyle = '#061418';
  g.fillRect(0, 0, w, h);
  g.fillStyle = palette.accentDim; // the title bar
  g.fillRect(0, 0, w, h * 0.1);
  g.fillStyle = palette.accent;
  g.fillRect(w * 0.03, h * 0.03, w * 0.2, h * 0.04);
  if (name === 'log') {
    // Log lines scrolling up, of different lengths, a few in amber.
    const lineH = h * 0.07;
    const scroll = (timeSec * 2.5) % 1;
    const first = Math.floor(timeSec * 2.5);
    for (let row = 0; row < 13; row++) {
      const n = first + row;
      const y = h * 0.14 + (row - scroll) * lineH;
      if (y < h * 0.12) continue;
      g.fillStyle = noise(n) < 0.15 ? palette.warning : palette.accent;
      g.fillRect(w * 0.04, y, w * 0.08, lineH * 0.5);
      g.fillRect(w * 0.15, y, w * (0.2 + noise(n + 0.5) * 0.6), lineH * 0.5);
    }
  } else if (name === 'graph') {
    // A trace moving left over a grid, with a readout box.
    g.strokeStyle = palette.accentDim;
    g.lineWidth = 1;
    for (let x = 0; x <= 8; x++) {
      g.beginPath();
      g.moveTo((x * w) / 8, h * 0.12);
      g.lineTo((x * w) / 8, h);
      g.stroke();
    }
    g.strokeStyle = palette.light;
    g.lineWidth = 3;
    g.beginPath();
    for (let x = 0; x <= w; x += 4) {
      const t = x / 30 + timeSec * 3;
      const y = h * 0.6 - Math.sin(t) * h * 0.15 - Math.sin(t * 2.7) * h * 0.06 - (noise(Math.floor(t * 3)) - 0.5) * h * 0.06;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    g.fillStyle = palette.accentDim;
    g.fillRect(w * 0.65, h * 0.15, w * 0.3, h * 0.16);
    g.fillStyle = palette.accent;
    g.fillRect(w * 0.68, h * 0.19, w * (0.1 + 0.12 * noise(Math.floor(timeSec * 4))), h * 0.08);
  } else {
    // A sample table: rows with a status block each, two of them stopped in red.
    for (let row = 0; row < 8; row++) {
      const y = h * (0.15 + row * 0.1);
      g.fillStyle = row % 2 === 0 ? '#0b2228' : '#081b20';
      g.fillRect(0, y, w, h * 0.1);
      g.fillStyle = palette.accent;
      g.fillRect(w * 0.04, y + h * 0.03, w * 0.25, h * 0.04);
      g.fillRect(w * 0.35, y + h * 0.03, w * 0.2, h * 0.04);
      const stopped = row === 2 || row === 5;
      g.fillStyle = stopped ? (alarmOn(timeSec) ? '#ff4033' : '#5a1510') : palette.light;
      g.fillRect(w * 0.7, y + h * 0.025, w * 0.22, h * 0.05);
    }
  }
  // The alarm banner, flashing across the bottom of every picture but the graph.
  if (name !== 'graph' && alarmOn(timeSec)) {
    g.fillStyle = '#c4241a';
    g.fillRect(0, h * 0.78, w, h * 0.16);
    g.fillStyle = '#ffffff';
    g.font = `bold ${Math.round(h * 0.1)}px sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('ALARM ACTIVE', w / 2, h * 0.86);
  }
}
