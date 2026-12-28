import * as THREE from 'three';
import { lightingConfig } from '../config/lighting';
import { smokeConfig } from '../config/smoke';

const config = smokeConfig.high;
const f = (n: number) => n.toFixed(4);

// The light in the smoke, for its high look (5.9 part C). It adds no lights: it reads the ones the room has, which never
// change in number while playing. The ceiling's light goes through the same mask and shadows as on the floor, so smoke is
// bright under a lamp and dark under the catwalk; the bench lamps, and the muzzle light with its shots, burning gas and
// explosions, glow in the smoke round them.
export class SmokeLights {
  readonly uniforms;
  /** GLSL: `vec3 lightAt(vec3 spot, float above)`, the light that reaches a point with `above` as the thickness between it and the ceiling's light. */
  readonly glsl: string;
  private readonly ceiling: THREE.SpotLight | undefined;
  private readonly lamps: (THREE.PointLight | THREE.SpotLight)[] = [];
  private readonly reach = new THREE.Sphere();
  private readonly target = new THREE.Vector3();
  /** How bright each lamp is in the smoke: a flash fades there more slowly than on the walls. */
  private readonly glow: number[];
  private shownAtSec = 0;

  constructor(scene: THREE.Scene) {
    scene.traverse((light) => {
      if (light instanceof THREE.SpotLight || light instanceof THREE.PointLight) this.lamps.push(light);
    });
    const masked = this.lamps.findIndex((light) => light instanceof THREE.SpotLight && light.map);
    if (masked >= 0) this.ceiling = this.lamps.splice(masked, 1)[0] as THREE.SpotLight;
    this.glow = this.lamps.map(() => 0);
    const most = Math.max(this.lamps.length, 1);
    const list = <T>(make: () => T) => ({ value: Array.from({ length: most }, make) });
    this.uniforms = {
      mask: { value: null as THREE.Texture | null },
      ceilingShadow: { value: null as THREE.Texture | null },
      toCeiling: { value: new THREE.Matrix4() },
      ceilingLight: { value: new THREE.Vector3() },
      lampCount: { value: 0 },
      lampAt: list(() => new THREE.Vector4()), // and how far it reaches
      lampWay: list(() => new THREE.Vector3()),
      lampCone: list(() => new THREE.Vector2()),
      lampLight: list(() => new THREE.Vector3()),
    };
    const { belowM, fadeM } = lightingConfig.ceiling;
    this.glsl = `
      uniform int lampCount;
      uniform vec4 lampAt[${most}];
      uniform vec3 lampWay[${most}], lampLight[${most}];
      uniform vec2 lampCone[${most}];
      ${this.ceiling ? 'uniform sampler2D mask; uniform highp sampler2DShadow ceilingShadow; uniform mat4 toCeiling; uniform vec3 ceilingLight;' : ''}
      vec3 lightAt(vec3 spot, float above) {
        vec3 sum = vec3(${f(this.ceiling ? config.ambient : 1)});
        ${this.ceiling ? `
        vec4 place = toCeiling * vec4(spot, 1.0);
        place.xyz /= place.w;
        sum += ceilingLight * textureLod(mask, place.xy, 0.0).rgb * smoothstep(0.0, ${f(fadeM / (belowM + 1))}, place.z)
          * textureLod(ceilingShadow, place.xyz, 0.0) * exp(-above * ${f(config.shade)});` : ''}
        for (int i = 0; i < lampCount; i++) {
          vec3 way = spot - lampAt[i].xyz;
          float farM = length(way);
          float share = farM / lampAt[i].w;
          float fades = max(1.0 - share * share * share * share, 0.0);
          vec3 lit = lampLight[i] * fades * fades / max(farM * farM, 0.05) * smoothstep(lampCone[i].x, lampCone[i].y, dot(way, lampWay[i]) / max(farM, 0.001));
          sum += lit / (1.0 + max(lit.r, max(lit.g, lit.b)) * ${f(1 / config.mostFromLamp)}); // close to a flash smoke does not get blinding
        }
        return sum;
      }`;
  }

  /** Before each frame: the lights as they are now. Only the lamps whose light reaches a cloud count. */
  update(clouds: readonly THREE.Box3[], eye: THREE.Vector3, timeSec: number): void {
    const { uniforms, ceiling } = this;
    if (ceiling) {
      uniforms.mask.value = ceiling.map;
      uniforms.ceilingShadow.value = ceiling.shadow.map?.depthTexture ?? null;
      uniforms.toCeiling.value.copy(ceiling.shadow.matrix);
      uniforms.ceilingLight.value.setFromColor(ceiling.color).multiplyScalar(ceiling.intensity * config.lightShare);
    }
    const fades = Math.exp((this.shownAtSec - timeSec) / config.glowsOnSec);
    this.shownAtSec = timeSec;
    let count = 0;
    for (const [n, lamp] of this.lamps.entries()) {
      this.glow[n] = Math.max(lamp.intensity, this.glow[n] * fades);
      let candela = this.glow[n];
      this.reach.set(lamp.position, lamp.distance);
      if (candela < 0.01 || !clouds.some((bounds) => bounds.intersectsSphere(this.reach))) continue;
      uniforms.lampAt.value[count].set(lamp.position.x, lamp.position.y, lamp.position.z, lamp.distance);
      if (lamp instanceof THREE.SpotLight) {
        uniforms.lampWay.value[count].copy(this.target.copy(lamp.target.position).sub(lamp.position).normalize());
        uniforms.lampCone.value[count].set(Math.cos(lamp.angle), Math.cos(lamp.angle * (1 - lamp.penumbra)));
      } else {
        uniforms.lampCone.value[count].set(-3, -2); // it shines everywhere
        candela *= Math.min(eye.distanceTo(lamp.position) / config.nearEyesM, 1);
      }
      uniforms.lampLight.value[count].setFromColor(lamp.color).multiplyScalar(candela * config.lightShare);
      count++;
    }
    uniforms.lampCount.value = count;
  }
}
