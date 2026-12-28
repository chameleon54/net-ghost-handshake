import * as THREE from 'three';
import { lifeConfig } from '../config/life';
import { lightingConfig as config } from '../config/lighting';
import type { LevelDressing } from './levelData';
import { dressingMatrix } from './modelFit';
import type { LoadedModel } from './models';

// The chamber's lighting (5.6, decision 307; the ceiling's light and moving shadows since decision 313, nearly neutral since 328):
// - a dim light from everywhere;
// - one light for all the ceiling fittings, through a mask with a pool under each, read from the level's decoration;
// - the lights of the work lamps placed as decoration, so moving a lamp in the editor moves its light (the red emergency
//   lights carry none: their glow is painted, src/life/architecture.ts);
// - one picture of the room, taken at load, for soft light and reflections;
// - shadows from everything solid. A lamp's are drawn again only when something near it moved (`moved`), so a still room
//   costs nothing;
// - a faint haze.
// The number of lights never changes while playing: adding or removing one makes three rebuild every material.

/**
 * Outside a masked light's reach three.js gives its full light, without the mask: everything above the ceiling light's
 * `belowM` was about 7 times too bright (bright patches between the ceiling's ribs, a hard line on the walls). Here it
 * gives none, and fades in over the first `fadeM` below. Only the ceiling's light has a mask.
 */
function fadeMaskedLight(): void {
  const { belowM, fadeM } = config.ceiling;
  const chunks = THREE.ShaderChunk as Record<string, string>;
  const three = 'inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;';
  if (!chunks.lights_fragment_begin.includes(three)) throw new Error('three.js changed how it masks a light: see fadeMaskedLight');
  // the light looks straight down from very high, so its depth (0 at `belowM`, 1 a metre under the floor) is a height
  const share = (fadeM / (belowM + 1)).toFixed(5);
  chunks.lights_fragment_begin = chunks.lights_fragment_begin.replace(three, `inSpotLightMap ? directLight.color * spotColor.rgb * smoothstep( 0.0, ${share}, spotLightCoord.z ) : vec3( 0.0 );`);
}
fadeMaskedLight(); // before any material is built

/** Where the level's work lamps put their lights, in world metres. */
export function placedLights(dressing: readonly LevelDressing[], models: ReadonlyMap<string, LoadedModel>): THREE.Vector3[] {
  const lights: THREE.Vector3[] = [];
  for (const item of dressing) {
    const model = models.get(item.model);
    if (model?.lightAt) lights.push(model.lightAt.clone().applyMatrix4(dressingMatrix(item, model.bounds)));
  }
  return lights;
}

/** A soft pool of light on the floor under a ceiling fitting: its middle, half-lengths, and how far it is turned. */
export interface LightPool {
  xM: number;
  zM: number;
  alongM: number;
  acrossM: number;
  yawDeg: number;
  /** It goes dark when its strip does. */
  flickers: boolean;
  /** The fitting's place in the dressing list: broken, it gives no pool (5.8). */
  piece: number;
}

/**
 * The pools under the level's ceiling fittings, as the mask needs them: where the leaning ray through each pool's middle
 * meets the ground floor. For a pool on the ring's floor that is a little to the side.
 */
export function ceilingPools(dressing: readonly LevelDressing[]): LightPool[] {
  return dressing.flatMap(({ model, xM, zM, yawDeg }, piece) => {
    const pool = config.ceiling.poolsM[model];
    if (!pool) return [];
    const { leanX, leanZ } = config.ceiling;
    return [{ xM: xM - leanX * pool.floor, zM: zM - leanZ * pool.floor, alongM: pool.along, acrossM: pool.across, yawDeg, flickers: pool.flickers === true, piece }];
  });
}

/** A mask the ceiling's light shines through. `stale`: a fitting went dark, was mended or swayed since it was drawn (5.8). */
interface CeilingMask {
  texture: THREE.CanvasTexture;
  /** Its copies, which take turns when it is redrawn: sending a new picture over the one in use makes the graphics chip wait (as in src/fx/spareBuffers.ts). */
  readonly copies: readonly THREE.CanvasTexture[];
  flickersOn: boolean;
  stale: boolean;
}

const maskCopies = 4;

function ceilingMask(pools: readonly LightPool[], flickersOn: boolean): CeilingMask {
  const copies = Array.from({ length: maskCopies }, () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = config.ceiling.maskPx;
    canvas.getContext('2d', { willReadFrequently: true }); // kept in normal memory: it is sent to the graphics chip often while strips sway
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    drawMask(canvas, pools, flickersOn);
    return texture;
  });
  return { texture: copies[0], copies, flickersOn, stale: false };
}

/** Draws a mask, seen from above (x to the right, z down): dim everywhere, bright in the pools (a flickering strip's only if `flickersOn`). */
function drawMask(canvas: HTMLCanvasElement, pools: readonly LightPool[], flickersOn: boolean): void {
  const { maskPx, reachM, betweenPools, poolMiddle } = config.ceiling;
  const g = canvas.getContext('2d')!;
  g.globalCompositeOperation = 'source-over';
  const grey = Math.round(betweenPools * 255);
  g.fillStyle = `rgb(${grey}, ${grey}, ${grey})`;
  g.fillRect(0, 0, maskPx, maskPx);
  g.globalCompositeOperation = 'lighter'; // light adds up where pools meet
  const fade = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [at, share] of [[0, 1], [0.35, 0.58], [0.7, 0.16], [1, 0]]) fade.addColorStop(at, `rgba(255, 255, 255, ${poolMiddle * share})`);
  g.fillStyle = fade;
  const pxPerM = maskPx / (2 * reachM);
  for (const pool of pools) {
    g.save();
    g.globalAlpha = pool.flickers && !flickersOn ? lifeConfig.offBrightness : 1;
    g.translate(maskPx / 2 + pool.xM * pxPerM, maskPx / 2 + pool.zM * pxPerM);
    g.rotate(-THREE.MathUtils.degToRad(pool.yawDeg)); // a yaw turns left seen from above, a canvas turns right
    g.scale(pool.alongM * pxPerM, pool.acrossM * pxPerM);
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
}

/** Whether a level mesh casts shadows: not see-through glass, a glow, a lamp or a ceiling fitting (they are the light). */
export function castsShadow(mesh: THREE.Mesh, models: ReadonlyMap<string, LoadedModel>): boolean {
  const name = mesh.userData.model as string | undefined;
  if (name && (models.get(name)?.lightAt || config.ceiling.poolsM[name])) return false;
  return [mesh.material].flat().every((material) => !material.transparent && !(material instanceof THREE.MeshBasicMaterial));
}

export class Lighting {
  private readonly shadowLights: THREE.SpotLight[] = [];
  /** The ceiling strips' glowing material, brighter while the room's picture is taken. */
  private readonly strips = new Set<THREE.MeshBasicMaterial>();
  /** The ceiling's light and its two masks, with the flickering strips' pools lit and dark: swapped, and redrawn only when a fitting goes dark or sways. */
  private ceiling: { light: THREE.SpotLight; lit: CeilingMask; dark: CeilingMask } | null = null;
  private readonly pools: readonly LightPool[];
  /** The work lamps' real lights, by the lamp's place in the dressing list. */
  private readonly workLights = new Map<number, THREE.SpotLight>();
  /** The fittings and lamps that are dark (5.8). */
  private dark: ReadonlySet<number> = new Set();

  constructor(
    private readonly scene: THREE.Scene,
    level: THREE.Object3D,
    dressing: readonly LevelDressing[],
    models: ReadonlyMap<string, LoadedModel>,
  ) {
    dressing.forEach((item, piece) => {
      for (const at of placedLights([item], models)) {
        const light = this.workLamp(at);
        this.workLights.set(piece, light);
        this.add(light);
      }
    });
    this.pools = ceilingPools(dressing);
    const { pools } = this;
    const { sky, ground, strength, strengthNoCeiling } = config.ambient;
    scene.add(new THREE.HemisphereLight(sky, ground, pools.length > 0 ? strength : strengthNoCeiling));
    if (pools.length > 0 && typeof document !== 'undefined') {
      this.ceiling = { light: this.ceilingLight(), lit: ceilingMask(pools, true), dark: ceilingMask(pools, false) };
      this.ceiling.light.map = this.ceiling.lit.texture;
      this.add(this.ceiling.light);
    }
    level.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.receiveShadow = true;
      mesh.castShadow = castsShadow(mesh, models);
      if (config.ceiling.poolsM[mesh.userData.model as string] && mesh.userData.model !== 'code:light-well') { // its panel is large enough as it is
        for (const material of [mesh.material].flat()) if (material instanceof THREE.MeshBasicMaterial) this.strips.add(material);
      }
    });
  }

  /**
   * Takes the room's picture from the hall for soft light and reflections, gives it to the world and the weapon's scene,
   * and has the lamps' shadows drawn. Call once, after every model is in the scene.
   */
  capture(renderer: THREE.WebGLRenderer, weaponScene: THREE.Scene): void {
    // Everything stands in the ceiling's shadow under the core and the catwalks, not only the level's own pieces.
    this.scene.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) object.receiveShadow = true;
    });
    if (this.ceiling) for (const copy of [...this.ceiling.lit.copies, ...this.ceiling.dark.copies]) renderer.initTexture(copy); // no hitch at the first flicker
    this.redrawShadows();
    for (const strip of this.strips) strip.color.multiplyScalar(config.environmentStripBoost);
    const generator = new THREE.PMREMGenerator(renderer);
    const { x, y, z } = config.environmentAtM;
    const picture = generator.fromScene(this.scene, 0, 0.1, 100, { position: new THREE.Vector3(x, y, z) }).texture;
    generator.dispose();
    for (const strip of this.strips) strip.color.multiplyScalar(1 / config.environmentStripBoost);
    for (const scene of [this.scene, weaponScene]) {
      scene.environment = picture;
      scene.environmentIntensity = config.environmentStrength;
    }
    // after the picture, so it is not hazy itself
    this.scene.fog = new THREE.FogExp2(config.haze.colour, config.haze.densityPerM);
  }

  /** Each update, after the strips have blinked (src/life/life.ts): the flickering ones' pools go dark and light with them. */
  update(): void {
    if (!this.ceiling) return;
    const flickering = [...this.strips].find((strip) => strip.userData.blink === 'faulty'); // they all blink together
    const lit = !flickering || flickering.color.r > (flickering.userData.colour as THREE.Color).r / 2;
    const [shown, other] = lit ? [this.ceiling.lit, this.ceiling.dark] : [this.ceiling.dark, this.ceiling.lit];
    const stale = shown.stale ? shown : other.stale ? other : null; // one an update, the one in use first
    if (stale) this.redraw(stale);
    this.ceiling.light.map = shown.texture;
  }

  private redraw(stale: CeilingMask): void {
    stale.texture = stale.copies[(stale.copies.indexOf(stale.texture) + 1) % stale.copies.length];
    drawMask(stale.texture.image as HTMLCanvasElement, this.pools.filter(({ piece }) => !this.dark.has(piece)), stale.flickersOn);
    stale.texture.needsUpdate = true;
    stale.stale = false;
  }

  /**
   * The light the `dark` pieces gave is gone, all others' is there (5.8; an empty set after a restart). A work lamp's
   * light goes to nothing but stays in the scene: a light less would make three rebuild every material.
   */
  showDark(dark: ReadonlySet<number>): void {
    const changed = this.pools.some(({ piece }) => dark.has(piece) !== this.dark.has(piece));
    this.dark = new Set(dark);
    for (const [piece, light] of this.workLights) light.intensity = dark.has(piece) ? 0 : config.work.candela;
    if (changed) this.redrawMasks();
  }

  /** The hanging strip `piece` now shines on the floor at (x, z), turned by `yawDeg` (5.8 part A2). */
  movePool(piece: number, xM: number, zM: number, yawDeg: number): void {
    const pool = this.pools.find((candidate) => candidate.piece === piece);
    if (!pool) return;
    Object.assign(pool, { xM, zM, yawDeg });
    if (!this.dark.has(piece)) this.redrawMasks();
  }

  private redrawMasks(): void {
    if (this.ceiling) this.ceiling.lit.stale = this.ceiling.dark.stale = true;
  }

  /** Something that casts a shadow moved, at `at`: the lamps that reach it draw their shadows again in the next frame. */
  moved(at: THREE.Vector3): void {
    for (const light of this.shadowLights) {
      if (light.distance === 0 || light.position.distanceTo(at) < light.distance) light.shadow.needsUpdate = true;
    }
  }

  /** Every lamp draws its shadows again in the next frame (a new run puts everything somewhere else). */
  redrawShadows(): void {
    for (const light of this.shadowLights) light.shadow.needsUpdate = true;
  }

  private add(light: THREE.SpotLight): void {
    light.castShadow = true;
    light.shadow.autoUpdate = false; // only when asked: `moved`, `redrawShadows`
    this.shadowLights.push(light);
    this.scene.add(light, light.target);
  }

  /**
   * The ceiling fittings' light: from far above and a little to the side, through the mask, not fading with distance. It
   * looks straight down, so `belowM` cuts at one height everywhere, and its view is only the window over the room.
   */
  private ceilingLight(): THREE.SpotLight {
    const { colour, strength, heightM, reachM, leanX, leanZ, belowM, shadowMapPx, shadowSoftnessPx, shadowBias } = config.ceiling;
    const [asideX, asideZ] = [leanX * heightM, leanZ * heightM];
    const coneM = Math.hypot(asideX + reachM, asideZ + reachM); // its circle on the floor takes in the whole window
    const light = new THREE.SpotLight(colour, strength, 0, Math.atan(coneM / heightM), 0, 0);
    light.position.set(asideX, heightM, asideZ);
    light.target.position.set(asideX, 0, asideZ);
    light.shadow.camera.setViewOffset(2 * coneM, 2 * coneM, coneM - asideX - reachM, coneM - asideZ - reachM, 2 * reachM, 2 * reachM);
    light.shadow.mapSize.set(shadowMapPx, shadowMapPx);
    light.shadow.radius = shadowSoftnessPx;
    light.shadow.bias = shadowBias;
    light.shadow.normalBias = config.shadowNormalBias;
    light.shadow.camera.near = heightM - belowM;
    light.shadow.camera.far = heightM + 1;
    return light;
  }

  /** A work lamp's light: a cone shining straight down. */
  private workLamp(at: THREE.Vector3): THREE.SpotLight {
    const { colour, candela, rangeM, coneDeg, softEdge } = config.work;
    const light = new THREE.SpotLight(colour, candela, rangeM, THREE.MathUtils.degToRad(coneDeg), softEdge);
    light.position.copy(at);
    light.target.position.set(at.x, at.y - 1, at.z);
    light.shadow.mapSize.set(config.shadowMapPx, config.shadowMapPx);
    light.shadow.bias = config.shadowBias;
    light.shadow.normalBias = config.shadowNormalBias;
    light.shadow.camera.near = 0.05;
    light.shadow.camera.far = rangeM;
    return light;
  }
}
