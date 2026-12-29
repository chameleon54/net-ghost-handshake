import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { lightingConfig } from '../src/config/lighting';
import { architectureSizeM } from '../src/data/codeModels';
import { EventBus } from '../src/core/events';
import { chamberLevel } from '../src/data/chamber';
import { MuzzleLight } from '../src/fx/muzzleLight';
import { blinkLevel } from '../src/life/life';
import { castsShadow, ceilingPools, Lighting, placedLights } from '../src/level/lighting';
import type { LoadedModel } from '../src/level/models';
import { buildCodeModel } from '../src/life/codeModels';
import type { WeaponEvents } from '../src/weapons/events';
import { shouter } from './shouter';

// 5.6 (decision 307): the lights the chamber's fittings carry, what casts the shadows drawn once, and the muzzle light.

/** The chamber's models made in code, by name (the model files are not needed: only code models carry lights). */
const codeModels = new Map<string, LoadedModel>(chamberLevel.dressing.filter((item) => item.model.startsWith('code:')).map((item) => [item.model, buildCodeModel(item.model)]));

describe('lighting', () => {
  it('keeps the chamber within its light budget: its work lamps, the ceiling’s one light and the muzzle light', () => {
    const lamps = placedLights(chamberLevel.dressing, codeModels);
    expect(lamps.length).toBeGreaterThan(0);
    expect(lamps.length + 2).toBeLessThanOrEqual(lightingConfig.lightBudget);
  });

  it('puts a work lamp’s light just under its shade, in front of its foot, whichever way it is turned', () => {
    const { benchLampUpM, benchLampReachM } = architectureSizeM;
    const { bounds } = codeModels.get('code:bench-lamp')!; // a piece is placed by the middle of its box
    const middleM = (bounds.min.z + bounds.max.z) / 2;
    const [at] = placedLights([{ id: 'lamp', model: 'code:bench-lamp', xM: 2, yM: 1, zM: 3, yawDeg: 90, scale: 1 }], codeModels);
    expect(at.x).toBeCloseTo(2 + benchLampReachM - middleM);
    expect(at.z).toBeCloseTo(3);
    expect(at.y).toBeCloseTo(1 + benchLampUpM - lightingConfig.work.belowM);
  });

  it('gives a real light only to the work lamp, not to a strip or the emergency light', () => {
    expect(buildCodeModel('code:bench-lamp').lightAt).toBeDefined();
    expect(buildCodeModel('code:pendant-light').lightAt).toBeUndefined();
    expect(buildCodeModel('code:emergency-light').lightAt).toBeUndefined();
  });

  it('pulses the emergency light’s lens and its painted glow on the wall together', () => {
    const blinks = buildCodeModel('code:emergency-light').parts.map((part) => (part.material as THREE.Material).userData.blink);
    expect(blinks.filter((blink) => blink === 'pulse')).toHaveLength(2);
  });

  it('lets solid, lit pieces cast shadows, loose ones too; not glass, glows, lamps or ceiling fittings', () => {
    const models = new Map<string, LoadedModel>([['code:bench-lamp', buildCodeModel('code:bench-lamp')]]);
    const mesh = (material: THREE.Material, model?: string) => {
      const made = new THREE.Mesh(new THREE.BoxGeometry(), material);
      if (model) made.userData.model = model;
      return made;
    };
    const lit = () => new THREE.MeshStandardMaterial();
    expect(castsShadow(mesh(lit()), models)).toBe(true); // a wall
    expect(castsShadow(mesh(lit(), 'prop-chairdesk'), models)).toBe(true); // its shadow follows it when it falls over
    expect(castsShadow(mesh(lit(), 'code:bench-lamp'), models)).toBe(false); // would hide its own light
    expect(castsShadow(mesh(lit(), 'code:pendant-light'), models)).toBe(false); // the ceiling's light comes from above it
    expect(castsShadow(mesh(new THREE.MeshBasicMaterial()), models)).toBe(false); // a glow
    expect(castsShadow(mesh(new THREE.MeshStandardMaterial({ transparent: true })), models)).toBe(false); // glass breaks
  });

  it('puts a pool of light under every ceiling strip and ring fitting, along the way it runs', () => {
    const fittings = chamberLevel.dressing.filter(({ model }) => /pendant-light|prop-light-small|light-well/.test(model));
    const pools = ceilingPools(chamberLevel.dressing);
    expect(fittings.length).toBeGreaterThan(30);
    expect(pools).toHaveLength(fittings.length);
    const { reachM, leanX, leanZ } = lightingConfig.ceiling;
    pools.forEach((pool, i) => {
      const floorM = fittings[i].model === 'prop-light-small' ? 4.5 : 0;
      expect(pool.xM + leanX * floorM).toBeCloseTo(fittings[i].xM); // the ray through it passes under the fitting, at its floor
      expect(pool.zM + leanZ * floorM).toBeCloseTo(fittings[i].zM);
      expect(pool.yawDeg).toBe(fittings[i].yawDeg);
      expect(pool.flickers).toBe(fittings[i].model === 'code:pendant-light-flicker');
      expect(Math.max(Math.abs(pool.xM), Math.abs(pool.zM))).toBeLessThan(reachM);
    });
  });

  it('fades the ceiling’s light out above everyone’s heads and below the trusses, instead of dropping its mask there', () => {
    const { belowM, fadeM } = lightingConfig.ceiling;
    const trusses = chamberLevel.dressing.filter(({ model }) => model === 'code:truss').map(({ yM }) => yM);
    expect(belowM).toBeLessThan(Math.min(...trusses));
    expect(belowM).toBeGreaterThan(4.5 + 1.8); // a head on the upper level
    expect(fadeM).toBeLessThan(belowM);
    const chunk = THREE.ShaderChunk.lights_fragment_begin;
    expect(chunk).toMatch(/spotColor\.rgb \* smoothstep\( 0\.0, 0\.\d+, spotLightCoord\.z \) : vec3\( 0\.0 \);/);
  });

  it('flickers a strip and its pool at most 3 times a second, mostly on', () => {
    const levels = Array.from({ length: 6000 }, (_, i) => blinkLevel('faulty', i / 100, 0)); // a minute
    const on = levels.filter((level) => level === 1).length / levels.length;
    expect(on).toBeGreaterThan(0.6);
    expect(on).toBeLessThan(1);
    const goesDark = levels.flatMap((level, i) => (i > 0 && level < levels[i - 1] ? [i / 100] : []));
    for (const at of goesDark) expect(goesDark.filter((t) => t >= at && t < at + 1).length).toBeLessThanOrEqual(3);
  });

  it('redraws the shadows of the lamps that something moved near, and of no other', () => {
    const scene = new THREE.Scene();
    const lamps = chamberLevel.dressing.filter((item) => item.model === 'code:bench-lamp');
    const lighting = new Lighting(scene, new THREE.Group(), lamps, codeModels);
    const lights = scene.children.filter((child): child is THREE.SpotLight => child instanceof THREE.SpotLight);
    expect(lights).toHaveLength(lamps.length);
    const asked = () => lights.map((light) => light.shadow.needsUpdate);
    expect(lights.some((light) => light.shadow.autoUpdate)).toBe(false);
    lighting.moved(new THREE.Vector3(100, 0, 0));
    expect(asked()).not.toContain(true);
    lighting.moved(lights[0].position.clone().setY(0));
    expect(asked()[0]).toBe(true);
    lighting.redrawShadows();
    expect(asked()).not.toContain(false);
  });

  it('lights the muzzle light where the last shot was fired, for a moment', () => {
    const scene = new THREE.Scene();
    const events = new EventBus<WeaponEvents>();
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(1, 1.7, 2);
    const muzzle = new MuzzleLight(scene, events, camera);
    const light = scene.children.find((child): child is THREE.PointLight => child instanceof THREE.PointLight)!;
    muzzle.update(0.01);
    expect(light.intensity).toBe(0);

    events.emit('weapon:fired', { weapon: 'rifle', heat: 0 });
    muzzle.update(0.01);
    expect(light.intensity).toBeGreaterThan(0);
    expect(light.position.z).toBeCloseTo(2 - lightingConfig.muzzle.aheadM); // the camera looks down -z
    muzzle.update(lightingConfig.muzzle.flashSec);
    expect(light.intensity).toBe(0);

    events.emit('enemy:fired', { by: shouter(), position: new THREE.Vector3(5, 1.5, -3), gun: 'rifle' });
    muzzle.update(0.01);
    expect(light.position.toArray()).toEqual([5, 1.5, -3]);
    expect(light.intensity).toBeGreaterThan(0);
  });
});
