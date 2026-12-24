import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { lightingConfig as config } from '../config/lighting';

// The finished picture (5.6, decision 307). Each frame, in order:
// 1. the world, into a picture that keeps brightness above white (so lights can glow);
// 2. the weapon on top, with the depth cleared, so it never sinks into walls (as before 5.6);
// 3. glow (bloom) round whatever is brighter than the threshold: lights, screens, muzzle flashes, worked out at a share
//    of the resolution;
// 4. the filmic finish (Neutral tone mapping) and the screen's colours;
// 5. edge smoothing (FXAA).
// Measured on integrated graphics (decision 307), two things were left out: soft darkening where things meet (three's
// GTAOPass) cost more than all the rest and made the frame time jump; antialiasing the picture itself (MSAA) cost about
// 9 ms a frame, because every pass that writes to it pays again, where FXAA costs about 2.

export class Picture {
  private readonly composer: EffectComposer;
  private readonly weapon: RenderPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, weaponScene: THREE.Scene, weaponCamera: THREE.Camera) {
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = config.exposure;
    const size = renderer.getSize(new THREE.Vector2());
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType }));
    this.composer.addPass(new RenderPass(scene, camera));
    this.weapon = new RenderPass(weaponScene, weaponCamera);
    this.weapon.clear = false;
    this.weapon.clearDepth = true;
    this.composer.addPass(this.weapon);
    const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), config.bloomStrength, config.bloomRadius, config.bloomThreshold);
    // the composer sizes every pass to the screen; the glow is soft, so it is worked out smaller (and stretched to fit)
    const bloomSize = bloom.setSize.bind(bloom);
    bloom.setSize = (width, height) => bloomSize(Math.round(width * config.bloomResolutionShare), Math.round(height * config.bloomResolutionShare));
    this.composer.addPass(bloom);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(new FXAAPass());
    this.setSize(size.x, size.y);
  }

  setSize(width: number, height: number): void {
    this.composer.setSize(width, height);
  }

  /** Draws a frame; `withWeapon` false leaves the weapon out (the free camera and the level editor). */
  render(withWeapon: boolean): void {
    this.weapon.enabled = withWeapon;
    this.composer.render();
  }
}
