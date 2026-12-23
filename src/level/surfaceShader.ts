import * as THREE from 'three';
import { surfaceConfig } from '../config/surfaces';

// Hides the repeat of a photo material (5.5g, decision 303), after Inigo Quilez's "texture repetition" (method 3): every
// picture the material reads (colour, normal, roughness, metalness) is read twice, at two shifted spots, and a smooth
// noise picks which shift shows where, blending across a narrow band. A second, slower noise brightens and darkens the
// colour over several metres. All its pictures repeat at the same size, so one set of picture coordinates serves all.

/** GLSL: a float literal (GLSL wants the decimal point). */
const f = (value: number) => value.toFixed(5);

/** The shader helpers, with this material's sizes written in. `tileM` turns picture coordinates (tiles) into metres. */
function helpers(tileM: readonly [number, number]): string {
  const c = surfaceConfig;
  const toMetres = `vec2(${f(tileM[0])}, ${f(tileM[1])})`;
  const edge = 0.5 - c.blendShare / 2;
  return /* glsl */ `
float surfaceHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float surfaceNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  return mix(mix(surfaceHash(i), surfaceHash(i + vec2(1.0, 0.0)), t.x), mix(surfaceHash(i + vec2(0.0, 1.0)), surfaceHash(i + vec2(1.0, 1.0)), t.x), t.y);
}
vec4 untiled(sampler2D tex, vec2 uv) {
  float k = surfaceNoise(uv * ${toMetres} / ${f(c.patchNoiseM)}) * ${f(c.copiesPerNoise)};
  float index = floor(k);
  vec2 shiftA = sin(vec2(3.0, 7.0) * index);
  vec2 shiftB = sin(vec2(3.0, 7.0) * (index + 1.0));
  vec2 dx = dFdx(uv);
  vec2 dy = dFdy(uv);
  return mix(textureGrad(tex, uv + shiftA, dx, dy), textureGrad(tex, uv + shiftB, dx, dy), smoothstep(${f(edge)}, ${f(1 - edge)}, fract(k)));
}
float surfaceVariation(vec2 uv) {
  vec2 metres = uv * ${toMetres} / ${f(c.variationM)};
  float n = surfaceNoise(metres) * 0.65 + surfaceNoise(metres * 2.7 + 13.0) * 0.35;
  return 1.0 + ${f(c.variationAmount)} * (n * 2.0 - 1.0);
}
`;
}

/** The pictures' reads the shader makes, each swapped for the two-spot read. */
export const photoReads = {
  all: ['map, vMapUv', 'normalMap, vNormalMapUv', 'roughnessMap, vRoughnessMapUv', 'metalnessMap, vMetalnessMapUv'],
  /** A drawn material with a photo surface under it: only the photo's pictures (the drawn one does not repeat by itself). */
  surface: ['normalMap, vNormalMapUv', 'roughnessMap, vRoughnessMapUv'],
  /** A regular pattern whose repeat is its design (riveted plates): read once, as drawn; only the slow variation. */
  regular: [] as string[],
};

/**
 * Makes a material's photos hide their repeat. The pictures in `reads` must all repeat every `tileM` metres; the slow
 * variation follows the first one's picture coordinates. `detail` (a photo surface under a drawn picture, 5.5g follow-up):
 * how much the photo's own light and dark (its roughness, against the picture's average) shows in the colour, so plaster
 * or concrete reads in the paint and not only in the light.
 */
export function breakRepetition(material: THREE.MeshStandardMaterial, tileM: readonly [number, number], reads: readonly string[] = photoReads.all, detail = 0): void {
  const uv = (reads[0] ?? 'map, vMapUv').split(', ')[1];
  material.onBeforeCompile = (shader) => {
    let fragment = shader.fragmentShader.replace('#include <common>', `#include <common>\n${helpers(tileM)}`);
    // the smallest picture level (lod 10 of a 1024 px picture) is its average, so the detail brightens and darkens round 1
    const photo = detail > 0 ? ` * (1.0 + ${f(detail * 2)} * (untiled(roughnessMap, vRoughnessMapUv).g - textureLod(roughnessMap, vRoughnessMapUv, 10.0).g))` : '';
    fragment = fragment.replace('#include <map_fragment>', `#include <map_fragment>\n  diffuseColor.rgb *= surfaceVariation(${uv})${photo};`);
    for (const chunk of ['map_fragment', 'normal_fragment_maps', 'roughnessmap_fragment', 'metalnessmap_fragment']) {
      // the pieces are written out here (three fills in the rest later) so their picture reads can be swapped
      fragment = fragment.replace(`#include <${chunk}>`, (THREE.ShaderChunk as Record<string, string>)[chunk]);
    }
    for (const read of reads) fragment = fragment.replaceAll(`texture2D( ${read} )`, `untiled( ${read} )`);
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => `untiled-${tileM.join('x')}-${reads.length}-${detail}`;
}

