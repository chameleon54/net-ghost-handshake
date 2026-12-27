import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { leakConfig } from '../config/leaks';
import type { Clouds } from '../life/clouds';

const noiseSize = 32;

// Draws the clouds of steam and powder over the finished room (5.8 part B). For each pixel it knows how far away what is
// drawn there is, and adds up how much cloud lies on the way, by the same sum as `thicknessBetween` (src/life/clouds.ts):
// what looks thick is what hides. One step over the screen, whatever the number of clouds, and only while one is in view:
// see-through puffs piled up on each other would cost several times that with Rook inside. The swirls are looks only.
export class CloudPass extends Pass {
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private readonly toScreen = new THREE.Matrix4();
  private readonly frustum = new THREE.Frustum();
  private readonly sphere = new THREE.Sphere();

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly clouds: Clouds,
  ) {
    super();
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        picture: { value: null },
        depth: { value: null },
        noise: { value: noisePicture() },
        toWorld: { value: new THREE.Matrix4() },
        eye: { value: new THREE.Vector3() },
        timeSec: { value: 0 },
        count: { value: 0 },
        place: { value: Array.from({ length: leakConfig.maxClouds }, () => new THREE.Vector4()) },
        look: { value: Array.from({ length: leakConfig.maxClouds }, () => new THREE.Vector4()) },
      },
      vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        varying vec2 at;
        uniform sampler2D picture, depth;
        uniform sampler3D noise;
        uniform mat4 toWorld;
        uniform vec3 eye;
        uniform float timeSec;
        uniform int count;
        uniform vec4 place[${leakConfig.maxClouds}]; // the middle, and the radius
        uniform vec4 look[${leakConfig.maxClouds}]; // the colour, and how thick a metre of it is
        float swirls(vec3 p) { return textureLod(noise, p, 0.0).r; }
        void main() {
          vec4 behind = texture2D(picture, at);
          vec4 seen = toWorld * vec4(vec3(at, texture2D(depth, at).x) * 2.0 - 1.0, 1.0);
          vec3 way = seen.xyz / seen.w - eye;
          float far = length(way);
          way /= far;
          float thickness = 0.0;
          vec3 colour = vec3(0.0);
          for (int i = 0; i < count; i++) {
            vec3 middle = place[i].xyz - eye;
            float radius = place[i].w;
            float nearest = dot(middle, way);
            float halfSq = radius * radius - (dot(middle, middle) - nearest * nearest);
            if (halfSq <= 0.0) continue;
            float reach = sqrt(halfSq);
            float a = max(-reach, -nearest);
            float b = min(reach, far - nearest);
            if (b <= a) continue;
            float here = look[i].w * (halfSq * (b - a) - (b * b * b - a * a * a) / 3.0) / (radius * radius);
            // The swirls, in the cloud's own size, so they grow with it, and drifting up. They fray its rim and mottle it.
            float thickest = clamp(0.0, a, b);
            vec3 drift = vec3(float(i) * 0.37, -timeSec * 0.05, 0.0);
            vec3 spot = (way * (nearest + thickest) - middle) / radius;
            vec3 skin = (way * (nearest + a + 0.4 * radius) - middle) / radius;
            float lumps = swirls(spot * 0.3 + drift) * 0.65 + swirls(spot * 0.8 + drift * 1.7) * 0.35;
            float mottle = swirls(skin * 0.35 + drift) * 0.5 + swirls(skin * 1.1 + drift * 1.7) * 0.5;
            float inward = (halfSq - thickest * thickest) / (radius * radius); // 0 at its rim, 1 in its middle
            here *= clamp((inward - 0.6 * lumps) / 0.3, 0.0, 1.0) * (0.75 + 0.5 * mottle);
            thickness += here;
            colour += look[i].rgb * (0.75 + 0.35 * mottle + 0.2 * skin.y) * here;
          }
          if (thickness <= 0.0) { gl_FragColor = behind; return; }
          gl_FragColor = vec4(mix(colour / thickness, behind.rgb, exp(-thickness)), behind.a);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  /** Before each frame: which clouds are in view. With none, the step is left out. */
  prepare(timeSec: number): void {
    this.camera.updateMatrixWorld(); // it has just been moved for this frame; the room's own step would only update it later
    this.toScreen.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.toScreen);
    const { uniforms } = this.material;
    let count = 0;
    for (const { centre, radiusM, thicknessPerM, look } of this.clouds.list) {
      if (!this.frustum.intersectsSphere(this.sphere.set(centre, radiusM))) continue;
      (uniforms.place.value as THREE.Vector4[])[count].set(centre.x, centre.y, centre.z, radiusM);
      (uniforms.look.value as THREE.Vector4[])[count].set(...look.colour, thicknessPerM);
      count++;
    }
    uniforms.count.value = count;
    uniforms.timeSec.value = timeSec;
    (uniforms.toWorld.value as THREE.Matrix4).copy(this.toScreen).invert();
    this.camera.getWorldPosition(uniforms.eye.value as THREE.Vector3);
    this.enabled = count > 0;
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    this.material.uniforms.picture.value = readBuffer.texture;
    this.material.uniforms.depth.value = readBuffer.depthTexture;
    renderer.setRenderTarget(writeBuffer);
    this.quad.render(renderer);
  }
}

/** Soft random blobs that repeat in every direction: cloudiness to read swirls from. */
function noisePicture(): THREE.Data3DTexture {
  const data = new Uint8Array(noiseSize ** 3);
  // Two sizes of blob: every cell its own value, over one value for each 4 x 4 x 4 cells (smoothed by the reading below).
  const coarse = 8;
  const values = Array.from({ length: coarse ** 3 }, () => Math.random());
  const value = (x: number, y: number, z: number) => values[((z % coarse) * coarse + (y % coarse)) * coarse + (x % coarse)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let z = 0, i = 0; z < noiseSize; z++) {
    for (let y = 0; y < noiseSize; y++) {
      for (let x = 0; x < noiseSize; x++, i++) {
        const [cx, cy, cz] = [x, y, z].map((v) => (v * coarse) / noiseSize);
        const [ix, iy, iz] = [cx, cy, cz].map(Math.floor);
        const [tx, ty, tz] = [ease(cx - ix), ease(cy - iy), ease(cz - iz)];
        let sum = 0;
        for (let k = 0; k < 8; k++) {
          const [dx, dy, dz] = [k & 1, (k >> 1) & 1, k >> 2];
          sum += value(ix + dx, iy + dy, iz + dz) * (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty) * (dz ? tz : 1 - tz);
        }
        data[i] = Math.round(255 * Math.min(Math.max((sum - 0.5) * 1.5 + 0.5, 0), 1));
      }
    }
  }
  const texture = new THREE.Data3DTexture(data, noiseSize, noiseSize, noiseSize);
  texture.format = THREE.RedFormat;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}
