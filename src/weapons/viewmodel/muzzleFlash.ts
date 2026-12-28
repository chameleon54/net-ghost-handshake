import * as THREE from 'three';
import { weaponFeelConfig as config } from '../../config/weaponFeel';
import type { GunId, WeaponId } from '../events';

// What a shot shows at the muzzle (decision 345). The rifle: a flat star in a soft glow that faces the eyes, two flames along the barrel, and
// a light on the gun and the hands. The suppressed P9: a few soft wisps that spread and thin out. Always in the scene and hidden between shots: adding a light while
// playing makes three rebuild every material (decision 307).

const spikes = 7;
const colours = { flash: [1, 0.8, 0.45], flashEdge: [1, 0.3, 0.05], glow: [0.16, 0.06, 0.015], smoke: [0.62, 0.64, 0.66], light: 0xffc070 } as const;
const lightRangeM = 1.6;
/** From the muzzle: up and back, so the light falls on what Rook sees of the gun and burns no spot on its front. */
const lightAtM = new THREE.Vector3(-0.08, 0.2, 0.2);
/** The wisps: which way each drifts from the muzzle, in times the puff's size, and how big it gets. */
const wisps = [
  { drift: [0.3, 0.5, -1.1], size: 1 },
  { drift: [-0.6, 0.9, -0.4], size: 0.8 },
  { drift: [0.5, 1.2, 0.1], size: 0.7 },
] as const;

/** Triangles from a full middle to nothing at the tips: `ring` is the outline, in radii. */
function flare(middle: THREE.Vector3, ring: readonly THREE.Vector3[], colour: readonly number[] = colours.flash, edge: readonly number[] = colours.flashEdge): THREE.BufferGeometry {
  const points: number[] = [];
  const shades: number[] = [];
  ring.forEach((corner, i) => {
    points.push(...middle.toArray(), ...corner.toArray(), ...ring[(i + 1) % ring.length].toArray());
    shades.push(...colour, 1, ...edge, 0, ...edge, 0);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 4));
  return geometry;
}

const star = (): THREE.BufferGeometry =>
  flare(new THREE.Vector3(), Array.from({ length: spikes * 2 }, (_, i) => {
    const long = i % 2 === 0 ? 1 - 0.3 * ((i / 2) % 2) : 0.38;
    const turn = (i / (spikes * 2)) * 2 * Math.PI;
    return new THREE.Vector3(Math.cos(turn) * long, Math.sin(turn) * long, 0);
  }));
/** A flat flame out of the barrel (-z). */
const flame = (): THREE.BufferGeometry =>
  flare(new THREE.Vector3(0, 0, -0.35), [new THREE.Vector3(0, 0, 0.1), new THREE.Vector3(0.3, 0, -0.6), new THREE.Vector3(0, 0, -2), new THREE.Vector3(-0.3, 0, -0.6)]);

/** A soft round spot. */
const spot = (colour: readonly number[], edge: readonly number[]): THREE.BufferGeometry =>
  flare(new THREE.Vector3(), Array.from({ length: 20 }, (_, i) => new THREE.Vector3(Math.cos((i / 10) * Math.PI), Math.sin((i / 10) * Math.PI), 0)), colour, edge);

export class MuzzleFlash {
  readonly group = new THREE.Group();
  /** Its position is the muzzle at the shot: the gun kicks away from it. */
  readonly puff = new THREE.Group();
  readonly light = new THREE.PointLight(colours.light, 0, lightRangeM);
  private readonly material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  private readonly smoke = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  private leftSec = 0;
  private puffAgeSec = Infinity;
  private lightLeftSec = 0;
  private fresh = false;
  private sizeShare = 1;

  constructor(scene: THREE.Scene) {
    const across = new THREE.Mesh(flame(), this.material);
    const upright = new THREE.Mesh(flame(), this.material);
    upright.rotation.z = Math.PI / 2;
    const glow = new THREE.Mesh(spot(colours.glow, colours.glow), this.material);
    this.group.add(new THREE.Mesh(star(), this.material), glow, across, upright);
    this.group.visible = false;
    const shape = spot(colours.smoke, colours.smoke);
    for (let i = 0; i < wisps.length; i++) this.puff.add(new THREE.Mesh(shape, this.smoke));
    this.puff.visible = false;
    scene.add(this.group, this.puff, this.light);
  }

  fired(gun: GunId): void {
    if (gun === 'pistol') {
      this.puffAgeSec = 0;
      this.puff.rotation.z = (Math.random() - 0.5) * 1.2;
      return;
    }
    this.fresh = true;
    this.leftSec = config.flashSec;
    this.lightLeftSec = config.flashLightSec;
    this.group.rotation.z = Math.random() * 2 * Math.PI;
    this.sizeShare = 0.75 + Math.random() * 0.5;
  }

  /** Every screen frame: where the muzzles are now, and the weapon in hand (a flash goes out with its gun). */
  update(dtSec: number, muzzles: Readonly<Record<GunId, THREE.Vector3>>, aimBlend: number, held: WeaponId): void {
    this.updatePuff(dtSec, muzzles.pistol, held === 'pistol');
    if (held !== 'rifle') this.leftSec = this.lightLeftSec = 0;
    const muzzle = muzzles.rifle;
    // A shot is seen for one frame at least, however slow the screen is.
    if (!this.fresh) {
      this.leftSec = Math.max(this.leftSec - dtSec, 0);
      this.lightLeftSec = Math.max(this.lightLeftSec - dtSec, 0);
    }
    this.fresh = false;
    this.group.visible = this.leftSec > 0;
    this.group.position.copy(muzzle);
    this.group.scale.setScalar(config.flashRadiusM * this.sizeShare * (1 - (1 - config.flashAimedShare) * aimBlend));
    this.material.color.setScalar(config.flashBrightness);
    this.light.position.copy(muzzle).add(lightAtM);
    this.light.intensity = config.flashLightCandela * (this.lightLeftSec / Math.max(config.flashLightSec, 0.01));
  }
  private updatePuff(dtSec: number, muzzle: THREE.Vector3, held: boolean): void {
    if (!held) this.puffAgeSec = Infinity;
    if (this.puffAgeSec === 0) this.puff.position.copy(muzzle);
    const life = this.puffAgeSec / Math.max(config.puffSec, 0.01);
    this.puffAgeSec += dtSec;
    this.puff.visible = life < 1;
    if (!this.puff.visible) return;
    const spread = 1 - (1 - life) ** 3; // bursts out, then hangs
    this.smoke.opacity = config.puffOpacity * (1 - life);
    wisps.forEach(({ drift, size }, i) => {
      const mesh = this.puff.children[i];
      mesh.position.set(drift[0], drift[1], drift[2]).multiplyScalar(config.puffSizeM * spread);
      mesh.scale.setScalar(config.puffSizeM * size * (0.25 + 0.75 * spread));
    });
  }
}
