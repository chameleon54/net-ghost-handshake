import { describe, expect, it } from 'vitest';
import credits from '../CREDITS.md?raw';
import { materialDefs } from '../src/data/materials';
import { gameModelPattern, levelModelsBudgetBytes, maxTexturePx, propTriangleBudget, sharedTexturesBudgetBytes } from '../src/level/modelFit';
import { glbFacts } from './glbFacts';

// The game's own model files (5.5b Part 2, decision 289) keep the asset rules (assets.md): every one is credited, under
// 2000 triangles, its pictures no wider than 1024 px and inside the file, and all of them together under the budget.

const files = import.meta.glob<string>('../src/assets/models/*.glb', { eager: true, query: '?inline', import: 'default' });
const bytesOf = (dataUrl: string) => Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (char) => char.charCodeAt(0));
const models = Object.entries(files).map(([path, dataUrl]) => ({ file: path.split('/').pop()!, bytes: bytesOf(dataUrl) }));
// Rook's arms and the guns in hand (7c.1): drawn once each, up close, so they may have more triangles than a prop.
const viewFiles = import.meta.glob<string>('../src/assets/viewmodel/*.glb', { eager: true, query: '?inline', import: 'default' });
const viewModels = Object.entries(viewFiles).map(([path, dataUrl]) => ({ file: path.split('/').pop()!, bytes: bytesOf(dataUrl) }));
const viewTriangleBudget = 11_000; // the knife has 10,576
const pictureFiles = import.meta.glob<string>('../src/assets/textures/*', { eager: true, query: '?inline', import: 'default' });
const pictures = Object.entries(pictureFiles).map(([path, dataUrl]) => ({ file: path.split('/').pop()!, bytes: bytesOf(dataUrl) }));

/** A WebP picture's width or height, whichever is bigger, from its first chunk (lossy VP8, lossless VP8L or extended VP8X). */
function webpPx(bytes: Uint8Array): number {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (text(0, 4) !== 'RIFF' || text(8, 12) !== 'WEBP') throw new Error('not a WebP picture');
  const chunk = text(12, 16);
  const u16 = (at: number) => bytes[at] | (bytes[at + 1] << 8);
  const u24 = (at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
  if (chunk === 'VP8 ') return Math.max(u16(26) & 0x3fff, u16(28) & 0x3fff);
  if (chunk === 'VP8L') {
    const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
    return Math.max((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
  }
  if (chunk === 'VP8X') return Math.max(u24(24) + 1, u24(27) + 1);
  throw new Error(`unknown WebP chunk ${chunk}`);
}

describe('the game model files', () => {
  it(`together stay under ${levelModelsBudgetBytes / 1e6} MB`, () => {
    expect([...models, ...viewModels].reduce((sum, model) => sum + model.bytes.length, 0)).toBeLessThan(levelModelsBudgetBytes);
  });

  for (const { file, bytes } of models) {
    it(`${file}: named, credited, under the triangle budget, pictures inside and small`, () => {
      expect(gameModelPattern.test(file.replace(/\.glb$/, '')), 'named prop-<name>.glb').toBe(true);
      expect(credits.includes(file), `${file} needs a line in CREDITS.md`).toBe(true);
      const facts = glbFacts(bytes);
      expect(facts.triangles).toBeLessThan(propTriangleBudget);
      expect(facts.otherImages, 'pictures must be PNG inside the file (or checked by hand and this test widened)').toEqual([]);
      for (const px of facts.texturePx) expect(px).toBeLessThanOrEqual(maxTexturePx);
      for (const name of facts.sharedMaps) expect(pictures.some((picture) => picture.file === `${name}.webp`), `${file} needs ${name}.webp in src/assets/textures/`).toBe(true);
    });
  }
});

describe('the hands and the guns in hand', () => {
  for (const { file, bytes } of viewModels) {
    it(`${file}: named, credited, under the triangle budget, its pictures shared`, () => {
      expect(/^view-[a-z0-9-]+\.glb$/.test(file), 'named view-<name>.glb').toBe(true);
      expect(credits.includes(file), `${file} needs a line in CREDITS.md`).toBe(true);
      const facts = glbFacts(bytes);
      expect(facts.triangles).toBeLessThan(viewTriangleBudget);
      expect([...facts.texturePx, ...facts.otherImages], 'no pictures inside the file').toEqual([]);
      expect(facts.sharedMaps.length).toBeGreaterThan(0);
      for (const name of facts.sharedMaps) expect(pictures.some((picture) => picture.file === `${name}.webp`), `${file} needs ${name}.webp`).toBe(true);
    });
  }
});

describe('the materials made from picture files', () => {
  for (const def of materialDefs.filter((def) => def.files)) {
    it(`${def.name} has its colour, normal and ORM pictures`, () => {
      for (const kind of ['color', 'normal', 'orm']) expect(pictures.map((picture) => picture.file)).toContain(`tex-${def.files!.name}-${kind}.webp`);
    });
  }
  for (const def of materialDefs.filter((def) => def.surface)) {
    it(`${def.name} has its photo surface's normal and ORM pictures (5.5g)`, () => {
      for (const kind of ['normal', 'orm']) expect(pictures.map((picture) => picture.file)).toContain(`tex-${def.surface!.name}-${kind}.webp`);
    });
  }
});

// Shared pictures (5.5f, decisions 300 and 301): the trim sheets converted .gltf models paint from, and the pictures of
// the materials made from files, one file each.
describe('the shared pictures', () => {
  it(`together stay under ${sharedTexturesBudgetBytes / 1e6} MB`, () => {
    expect(pictures.reduce((sum, picture) => sum + picture.bytes.length, 0)).toBeLessThan(sharedTexturesBudgetBytes);
  });

  for (const { file, bytes } of pictures) {
    it(`${file}: named, credited, a WebP picture no wider than ${maxTexturePx} px, used by a model or a material`, () => {
      expect(/^tex-[a-z0-9-]+\.webp$/.test(file), 'named tex-<name>.webp').toBe(true);
      expect(credits.includes(file), `${file} needs a line in CREDITS.md`).toBe(true);
      expect(webpPx(bytes)).toBeLessThanOrEqual(maxTexturePx);
      const name = file.replace(/\.webp$/, '');
      const byMaterial = materialDefs.some(
        (def) =>
          (def.files && ['color', 'normal', 'orm'].some((kind) => name === `tex-${def.files!.name}-${kind}`)) ||
          (def.surface && ['normal', 'orm'].some((kind) => name === `tex-${def.surface!.name}-${kind}`)),
      );
      expect(byMaterial || [...models, ...viewModels].some((model) => glbFacts(model.bytes).sharedMaps.includes(name)), 'no model or material uses it: delete it').toBe(true);
    });
  }
});
