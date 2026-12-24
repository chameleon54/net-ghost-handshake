import * as THREE from 'three';
import { lightingConfig as config } from '../config/lighting';
import { propKinds } from '../config/props';
import type { LevelDressing } from './levelData';
import { dressingMatrix } from './modelFit';
import type { LoadedModel } from './models';

// The chamber's lighting (5.6, decision 307):
// - a dim cold light from everywhere;
// - the lights of the work lamps placed as decoration, so moving a lamp in the editor moves its light (the red emergency
//   lights carry none: their glow is painted, src/life/architecture.ts);
// - one picture of the room, taken at load, for soft light and reflections;
// - the lamps' shadows from the room's fixed pieces, drawn once at load (what moves, breaks or glows casts none);
// - a faint haze.
// The number of lights never changes while playing: adding or removing one makes three rebuild every material.

/** Where the level's work lamps put their lights, in world metres. */
export function placedLights(dressing: readonly LevelDressing[], models: ReadonlyMap<string, LoadedModel>): THREE.Vector3[] {
  const lights: THREE.Vector3[] = [];
  for (const item of dressing) {
    const model = models.get(item.model);
    if (model?.lightAt) lights.push(model.lightAt.clone().applyMatrix4(dressingMatrix(item, model.bounds)));
  }
  return lights;
}

/** Whether a level mesh casts the shadows drawn once at load: not a prop that moves, glass that breaks, a glow or a lamp itself. */
export function castsStaticShadow(mesh: THREE.Mesh, models: ReadonlyMap<string, LoadedModel>): boolean {
  const name = mesh.userData.model as string | undefined;
  if (name && models.get(name)?.lightAt) return false;
  if (name && propKinds[name] && propKinds[name].kind !== 'fixed') return false;
  return [mesh.material].flat().every((material) => !material.transparent && !(material instanceof THREE.MeshBasicMaterial));
}

export class Lighting {
  constructor(
    private readonly scene: THREE.Scene,
    level: THREE.Object3D,
    dressing: readonly LevelDressing[],
    models: ReadonlyMap<string, LoadedModel>,
  ) {
    scene.add(new THREE.HemisphereLight(config.ambient.sky, config.ambient.ground, config.ambient.strength));
    for (const at of placedLights(dressing, models)) scene.add(...this.workLamp(at));
    level.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.receiveShadow = true;
      mesh.castShadow = castsStaticShadow(mesh, models);
    });
  }

  /**
   * Takes the room's picture from the hall for soft light and reflections, gives it to the world and the weapon's scene,
   * and has the lamps' shadows drawn (on this first render; never again). Call once, after every model is in the scene.
   */
  capture(renderer: THREE.WebGLRenderer, weaponScene: THREE.Scene): void {
    renderer.shadowMap.needsUpdate = true;
    const generator = new THREE.PMREMGenerator(renderer);
    const { x, y, z } = config.environmentAtM;
    const picture = generator.fromScene(this.scene, 0, 0.1, 100, { position: new THREE.Vector3(x, y, z) }).texture;
    generator.dispose();
    for (const scene of [this.scene, weaponScene]) {
      scene.environment = picture;
      scene.environmentIntensity = config.environmentStrength;
    }
    // after the picture, so it is not hazy itself
    this.scene.fog = new THREE.FogExp2(config.haze.colour, config.haze.densityPerM);
  }

  /** A work lamp's light: a cone shining straight down, casting the shadows drawn once. */
  private workLamp(at: THREE.Vector3): THREE.Object3D[] {
    const { colour, candela, rangeM, coneDeg, softEdge } = config.work;
    const light = new THREE.SpotLight(colour, candela, rangeM, THREE.MathUtils.degToRad(coneDeg), softEdge);
    light.position.copy(at);
    light.target.position.set(at.x, at.y - 1, at.z);
    light.castShadow = true;
    light.shadow.mapSize.set(config.shadowMapPx, config.shadowMapPx);
    light.shadow.bias = config.shadowBias;
    light.shadow.normalBias = config.shadowNormalBias;
    light.shadow.camera.near = 0.1;
    light.shadow.camera.far = rangeM;
    return [light, light.target];
  }
}
