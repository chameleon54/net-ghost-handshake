import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { leakConfig } from '../config/leaks';
import { smokeConfig as config, smokeSetting, type SmokeLook } from '../config/smoke';
import type { Clouds } from '../life/clouds';
import { noise, noiseSize } from '../life/smokeGrid';
import { SmokeLights } from './smokeLights';

const mostClouds = leakConfig.maxClouds + config.blastClouds;
const vertexShader = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
const vec3 = (v: { x: number; y: number; z: number } | readonly [number, number, number]) => `vec3(${('x' in v ? [v.x, v.y, v.z] : v).map((n) => n.toFixed(4)).join(', ')})`;

// Draws the smoke over the finished room (5.8 part B; in cubes since 5.9, decision 340). All the clouds are written into one
// block of cubes for the whole room, a 3D picture, so however many lie over each other cost the same. Then two steps over
// the screen, only while a cloud is in view:
// 1. a smaller picture of the smoke alone: each pixel walks along its line, up to what is drawn there, and adds up the smoke
//    in the cubes, the same ones that hide people (`Clouds.hides`). The soft lumps are looks only;
// 2. the room with that picture over it. Each pixel takes the smoke of those neighbours that are about as far away as
//    itself, so the small picture leaves no rim round things.
// The two looks (part C) differ only in step 1: medium has soft lumps and one light everywhere, high has curls that drift
// with the smoke and the room's own light in it (smokeLights.ts). Both read the same cubes and are as thick on average.
// The chip may still be reading the cubes of the last frame, so there are three copies that take turns (as in spareBuffers.ts).
export class CloudPass extends Pass {
  private readonly smoke: THREE.WebGLRenderTarget;
  private readonly uniforms;
  /** Step 1 of each look, made when it is first chosen, and the look that is shown. */
  private readonly looks: Partial<Record<SmokeLook, FullScreenQuad>> = {};
  private look: SmokeLook | null = null;
  private lights: SmokeLights | null = null;
  private readonly over: FullScreenQuad;
  private copies: { texture: THREE.Data3DTexture; bytes: Uint8Array; written: Int32Array; count: number }[] = [];
  /** Numbers per cube: how thick; that times its colour's tone (blended with an empty cube, the tone stays right); for the high look also how stirred up. */
  private perCube = 2;
  /** The first frame draws the steps without any smoke, so the chip has them ready before the first cloud bursts. */
  private prepared = false;
  private shownChanges = 0;
  private shownAtSec = -Infinity;
  private readonly toScreen = new THREE.Matrix4();
  private readonly frustum = new THREE.Frustum();

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly clouds: Clouds,
  ) {
    super();
    this.smoke = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.uniforms = {
      picture: { value: null as THREE.Texture | null },
      depth: { value: null as THREE.Texture | null },
      smoke: { value: this.smoke.texture },
      room: { value: null as THREE.Texture | null },
      noise: { value: noisePicture() },
      toWorld: { value: new THREE.Matrix4() },
      eye: { value: new THREE.Vector3() },
      nearFar: { value: new THREE.Vector2(camera.near, camera.far) },
      timeSec: { value: 0 },
      count: { value: 0 },
      least: { value: Array.from({ length: mostClouds }, () => new THREE.Vector3()) },
      most: { value: Array.from({ length: mostClouds }, () => new THREE.Vector3()) },
    };
    this.over = this.step(`
      uniform sampler2D picture, depth, smoke;
      uniform vec2 nearFar;
      float farM(ivec2 pixel) { return nearFar.x * nearFar.y / (nearFar.y - texelFetch(depth, pixel, 0).x * (nearFar.y - nearFar.x)); }
      void main() {
        ivec2 pixel = ivec2(gl_FragCoord.xy);
        ivec2 last = textureSize(depth, 0) - 1, lastSmall = textureSize(smoke, 0) - 1;
        float own = farM(pixel);
        vec2 place = gl_FragCoord.xy / ${config.drawnAtOneOver.toFixed(1)} - 0.5;
        ivec2 corner = ivec2(floor(place));
        vec2 part = fract(place);
        vec4 sum = vec4(0.0);
        float weights = 0.0;
        for (int k = 0; k < 4; k++) {
          ivec2 beside = ivec2(k & 1, k >> 1);
          ivec2 small = clamp(corner + beside, ivec2(0), lastSmall);
          float near = (beside.x == 1 ? part.x : 1.0 - part.x) * (beside.y == 1 ? part.y : 1.0 - part.y) + 0.01;
          float weight = near / (0.02 + abs(farM(min(small * ${config.drawnAtOneOver}, last)) - own) / own);
          sum += texelFetch(smoke, small, 0) * weight;
          weights += weight;
        }
        sum /= weights;
        vec4 behind = texelFetch(picture, pixel, 0);
        gl_FragColor = vec4(behind.rgb * sum.a + sum.rgb, behind.a);
      }`);
  }

  private step(fragmentShader: string, more: Record<string, THREE.IUniform> = {}): FullScreenQuad {
    return new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { ...this.uniforms, ...more }, vertexShader, fragmentShader, depthTest: false, depthWrite: false }));
  }

  /** Step 1 of a look. */
  private smokeStep(look: SmokeLook): FullScreenQuad {
    const { size, corner } = this.clouds.grid;
    const high = look === 'high';
    if (high) this.lights = new SmokeLights(this.scene);
    const roomM = vec3([size.x * config.cubeM, size.y * config.cubeM, size.z * config.cubeM]);
    const { curls, contrast, leastShare, mostShare, driftM, driftSec, stirredM, stirsPerSec } = config.high;
    return this.step(`
      uniform sampler2D depth;
      uniform highp sampler3D room, noise;
      uniform mat4 toWorld;
      uniform vec3 eye;
      uniform float timeSec;
      uniform int count;
      uniform vec3 least[${mostClouds}], most[${mostClouds}]; // the space each cloud takes up
      vec4 cubeAt(vec3 spot) { return textureLod(room, (spot - ${vec3(corner)}) / ${roomM}, 0.0); }
      float blobs(vec3 place) { return textureLod(noise, place, 0.0).r; }
      ${high ? this.lights!.glsl : ''}
      void main() {
        ivec2 full = textureSize(depth, 0);
        ivec2 pixel = min(ivec2(gl_FragCoord.xy) * ${config.drawnAtOneOver}, full - 1);
        vec4 seen = toWorld * vec4(vec3((vec2(pixel) + 0.5) / vec2(full), texelFetch(depth, pixel, 0).x) * 2.0 - 1.0, 1.0);
        vec3 way = seen.xyz / seen.w - eye;
        float far = length(way);
        way /= far;
        // Where the line is in each cloud's space, and how far apart to look: what lies between two clouds is left out.
        vec3 over = 1.0 / (way + vec3(1e-6));
        float from[${mostClouds}], to[${mostClouds}];
        float start = 1e9, end = 0.0, inside = 0.0;
        for (int i = 0; i < count; i++) {
          vec3 a = (least[i] - eye) * over, b = (most[i] - eye) * over;
          vec3 enters = min(a, b), leaves = max(a, b);
          from[i] = max(max(enters.x, enters.y), max(enters.z, 0.0));
          to[i] = min(min(leaves.x, leaves.y), min(leaves.z, far));
          if (to[i] <= from[i]) continue;
          start = min(start, from[i]);
          end = max(end, to[i]);
          inside += to[i] - from[i];
        }
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        if (end <= start) return;
        float stepM = min(inside, end - start) / ${config.steps[look].toFixed(1)};
        ${high ? '' : `// Soft lumps that drift up, read once a little way in.
        vec3 skin = eye + way * (start + min(1.5, (end - start) * 0.5));
        float lumps = textureLod(noise, skin * 0.16 - vec3(0.0, timeSec * 0.03, 0.0), 0.0).r * 0.6 + textureLod(noise, skin * 0.45 - vec3(0.0, timeSec * 0.05, 0.0), 0.0).r * 0.4;`}
        // Every pixel starts a little further or less far along, so the steps do not show as slices.
        float at = start + stepM * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 light = vec3(0.0);
        float through = 1.0; // how much of what is behind still shows
        for (int n = 0; n < ${config.steps[look]}; n++) {
          bool here = false;
          float next = 1e9;
          for (int i = 0; i < count; i++) {
            if (to[i] <= from[i]) continue;
            if (at >= from[i] && at < to[i]) here = true;
            else if (from[i] > at) next = min(next, from[i]);
          }
          if (!here) {
            if (next > end) break;
            at = next + stepM * 0.5;
          }
          vec3 spot = eye + way * at;
          float hole = textureLod(noise, spot * 0.3 - vec3(0.0, timeSec * 0.04, 0.0), 0.0).r;
          vec3 aside = (hole - 0.5) * vec3(${config.wobbleM.toFixed(2)}, -${config.wobbleM.toFixed(2)}, ${config.wobbleM.toFixed(2)}); // or a bullet's tunnel shows the cubes' corners
          vec4 cube = cubeAt(spot + aside);
          ${high ? 'if (cube.r < 0.004) { at += stepM; continue; }' : ''}
          float thick = max(cube.r * ${config.mostPerM.toFixed(1)} - hole * ${config.frayPerM.toFixed(2)}, 0.0);
          ${high ? `
          // Smoke flows from where it is thick to where it is thin, and the curls with it: two sets that take turns to start afresh.
          float above = cubeAt(spot + aside + vec3(0.15, 0.5, 0.1)).r;
          vec3 flow = cube.r - vec3(cubeAt(spot + aside + vec3(0.5, 0.0, 0.0)).r, above, cubeAt(spot + aside + vec3(0.0, 0.0, 0.5)).r);
          flow *= ${driftM.toFixed(2)} / max(length(flow), 0.15);
          float turn = fract(timeSec / ${driftSec.toFixed(1)} + hole), other = fract(turn + 0.5);
          vec3 place = spot + (hole - 0.5) * 0.5;
          // Where somebody or something has just been, they are pulled round.
          float churn = cube.b * ${stirredM.toFixed(2)};
          if (churn > 0.01) {
            float angle = 6.2832 * (timeSec * ${stirsPerSec.toFixed(2)} + blobs(spot * 0.5) * 2.0);
            place += churn * vec3(sin(angle), cos(angle), sin(angle + 2.0));
          }
          float curl = mix(blobs((place - flow * turn) * ${curls.toFixed(2)} * 0.32), blobs((place - flow * other) * ${curls.toFixed(2)} * 0.32 + 0.37), abs(turn * 2.0 - 1.0));
          float fine = blobs(place * ${curls.toFixed(2)} * 0.9 + curl * 0.25 + vec3(0.0, timeSec * 0.02, 0.0));
          float lumps = curl * 0.65 + fine * 0.35;
          thick *= clamp(1.0 + (lumps - 0.47) * ${contrast.toFixed(2)}, ${leastShare.toFixed(2)}, ${mostShare.toFixed(2)});
          float past = exp(-thick * stepM);` : 'float past = exp(-thick * stepM * (0.7 + 0.6 * lumps));'}
          float tone = cube.g / max(cube.r, 0.001) * 2.0 - 1.0;
          vec3 colour = mix(${vec3(config.powderColour)}, tone < 0.0 ? ${vec3(config.sootColour)} : ${vec3(config.coldColour)}, abs(tone));
          light += through * (1.0 - past) * colour * ${high ? `(0.85 + 0.3 * lumps) * lightAt(spot, (cube.r * 0.25 + above * 0.5) * ${config.mostPerM.toFixed(1)})` : '(0.8 + 0.4 * lumps)'};
          through *= past;
          if (through < 0.03) break;
          at += stepM;
        }
        gl_FragColor = vec4(light, through);
      }`, high ? this.lights!.uniforms : {});
  }

  /** Shows the look that is chosen now. Its shader is made here, so the first time takes a moment: in a menu, not in a fight. */
  private useLook(look: SmokeLook): void {
    this.look = look;
    this.looks[look] ??= this.smokeStep(look);
    const { size } = this.clouds.grid;
    const cubes = size.x * size.y * size.z;
    for (const { texture } of this.copies) texture.dispose();
    this.perCube = look === 'high' ? 4 : 2;
    this.copies = Array.from({ length: 3 }, () => {
      const bytes = new Uint8Array(cubes * this.perCube);
      const texture = new THREE.Data3DTexture(bytes, size.x, size.y, size.z);
      texture.format = look === 'high' ? THREE.RGBAFormat : THREE.RGFormat;
      texture.minFilter = texture.magFilter = THREE.LinearFilter;
      texture.unpackAlignment = 1;
      texture.needsUpdate = true;
      this.renderer.initTexture(texture); // now, not when the first cloud bursts
      return { texture, bytes, written: new Int32Array(cubes), count: 0 };
    });
    this.uniforms.room.value = this.copies[0].texture;
    this.shownAtSec = -Infinity;
    this.shownChanges = -1;
    this.prepared = false;
  }

  override setSize(width: number, height: number): void {
    this.smoke.setSize(Math.ceil(width / config.drawnAtOneOver), Math.ceil(height / config.drawnAtOneOver));
  }

  /** Before each frame: which clouds are in view. With none, the steps are left out. */
  prepare(timeSec: number): void {
    if (this.look !== smokeSetting.look) this.useLook(smokeSetting.look);
    const { camera, clouds, uniforms } = this;
    camera.updateMatrixWorld(); // it has just been moved for this frame; the room's own step would only update it later
    this.toScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.toScreen);
    let count = 0;
    for (const { bounds } of clouds.list) {
      if (!this.frustum.intersectsBox(bounds)) continue;
      uniforms.least.value[count].copy(bounds.min);
      uniforms.most.value[count].copy(bounds.max);
      count++;
    }
    this.enabled = count > 0 || !this.prepared;
    if (!this.enabled) return;
    uniforms.count.value = count;
    uniforms.timeSec.value = timeSec;
    uniforms.toWorld.value.copy(this.toScreen).invert();
    camera.getWorldPosition(uniforms.eye.value);
    if (this.look === 'high') this.lights!.update(clouds.list.map(({ bounds }) => bounds), uniforms.eye.value, timeSec);
    if (clouds.changes === this.shownChanges || timeSec - this.shownAtSec < 1 / config.picturesPerSec) return;
    this.shownChanges = clouds.changes;
    this.shownAtSec = timeSec;
    this.writeCubes();
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    this.prepared = true;
    this.uniforms.picture.value = readBuffer.texture;
    this.uniforms.depth.value = readBuffer.depthTexture;
    renderer.setRenderTarget(this.smoke);
    this.looks[this.look!]!.render(renderer);
    renderer.setRenderTarget(writeBuffer);
    this.over.render(renderer);
  }

  /** The clouds as they are now, into the copy that was used longest ago. */
  private writeCubes(): void {
    const copy = this.copies.shift()!;
    this.copies.push(copy);
    const { bytes, written } = copy;
    const { tunnels, wakes } = this.clouds;
    const { solid, shut, step } = this.clouds.grid;
    const { perCube } = this;
    const stirred = perCube > 2;
    for (let n = 0; n < copy.count; n++) {
      const at = written[n] * perCube;
      bytes[at] = bytes[at + 1] = 0;
      if (stirred) bytes[at + 2] = 0;
    }
    copy.count = 0;
    const write = (cube: number, value: number, tone: number): void => {
      const had = bytes[cube * perCube];
      if (had === 0) written[copy.count++] = cube;
      const adds = value < 255 - had ? value : 255 - had; // a full cube takes no more, of its colour neither
      bytes[cube * perCube] = had + adds;
      bytes[cube * perCube + 1] += adds * tone;
    };
    for (const { thickness, cubes, count, share, look } of this.clouds.list) {
      const toByte = (share * 255) / config.mostPerM;
      const tone = (look.tone + 1) / 2;
      for (let n = 0; n < count; n++) {
        const cube = cubes[n];
        let own = thickness[cube] * toByte;
        if (own < 1) continue; // a good part of a cloud's cubes: too thin to show
        own = Math.min(Math.round(own * tunnels.leaves(cube) * wakes.leaves(cube)), 255);
        if (own === 0) continue;
        write(cube, own, tone);
        if (stirred) bytes[cube * perCube + 2] = Math.min(Math.max(tunnels.open[cube], wakes.open[cube]), 1) * 255;
        // The picture blends neighbouring cubes, so smoke would turn pale in front of a wall: the cube in the wall gets it too.
        const walls = shut[cube];
        if (walls === 0) continue;
        for (let side = 0; side < 6; side++) {
          if (!(walls & (1 << side))) continue;
          const next = cube + step[side];
          if (solid[next] === 1 && bytes[next * perCube] < own) write(next, own - bytes[next * perCube], tone);
        }
      }
    }
    copy.texture.needsUpdate = true;
    this.uniforms.room.value = copy.texture;
  }
}

/** The rule's soft blobs as a picture to read lumps and holes from. */
function noisePicture(): THREE.Data3DTexture {
  const texture = new THREE.Data3DTexture(noise, noiseSize, noiseSize, noiseSize);
  texture.format = THREE.RedFormat;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}
