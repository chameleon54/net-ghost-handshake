import * as THREE from 'three';
import { fixtureConfig as config } from '../config/fixtures';
import type { EventBus } from '../core/events';
import type { WeaponEvents } from '../weapons/events';
import { nextBuffer } from './spareBuffers';
import { SparkPool, type SparkLook } from './sparkPool';

const liftM = 0.006; // off the rack's face, under the bullet marks (1 cm), so neither flickers
const forward = new THREE.Vector3(0, 0, 1);
const down = new THREE.Vector3(0, -1, 0);
const look: SparkLook = { count: config.sparksPerBurst, colour: new THREE.Color(config.sparkColour).multiplyScalar(config.sparkBrightness), speedMps: config.sparkSpeedMps, lifeSec: config.sparkLifeSec, sizeM: config.sparkSizeM };
/** From a strip light's cable's top to the light's far end: what sparked there no longer hangs there once a cable snaps. */
const lightReachM = 2;

/** A place that goes on sparking after a hit: how many more times, and when next. */
interface Sparking {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  left: number;
  nextSec: number;
}

// What broken electrics look like (5.8 part A): a burst of blue-white sparks at the hit and a few more in the seconds
// after, and a burnt patch on a server rack that covers the lights under it. `electrics:sparked` is each later burst, for
// the sound. Everything is made at the start and reused; the patches are one draw. Cosmetic only.
export class ElectricFx {
  private readonly sparks: SparkPool;
  private readonly burns: THREE.InstancedMesh;
  private nextBurn = 0;
  private readonly sparking: Sparking[] = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly at = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    private readonly events: EventBus<WeaponEvents>,
    /** A random number from 0 to 1; tests pass a fixed one. */
    private readonly random: () => number = Math.random,
  ) {
    this.sparks = new SparkPool(scene, config.sparkBursts, config.sparksPerBurst);
    const material = new THREE.MeshBasicMaterial({ color: 0x0a0a0b, map: burnPicture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.burns = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, config.burns);
    this.burns.frustumCulled = false; // the patches come anywhere in the room
    this.clearBurns();
    scene.add(this.burns);
    events.on('fixture:broken', ({ position, normal }) => this.start(position, normal));
    // A strip light's cable snapped (5.8 part A2): the live end sparks up there, not the light that swings away.
    events.on('light:cable-snapped', ({ position }) => {
      for (let i = this.sparking.length - 1; i >= 0; i--) if (this.sparking[i].position.distanceTo(position) < lightReachM) this.sparking.splice(i, 1);
      this.start(position, down);
    });
    events.on('electrics:hit', ({ position, normal }) => {
      this.burn(position, normal);
      this.start(position, normal);
    });
  }

  update(dtSec: number): void {
    for (let i = this.sparking.length - 1; i >= 0; i--) {
      const place = this.sparking[i];
      place.nextSec -= dtSec;
      if (place.nextSec > 0) continue;
      this.sparks.spawn(place.position, place.normal, look);
      this.events.emit('electrics:sparked', { position: place.position });
      place.nextSec = this.wait();
      if (--place.left <= 0) this.sparking.splice(i, 1);
    }
    this.sparks.update(dtSec);
  }

  /** No sparks and no burnt patches (instant restart). */
  clear(): void {
    this.sparking.length = 0;
    this.sparks.clear();
    this.clearBurns();
  }

  private start(position: THREE.Vector3, normal: THREE.Vector3): void {
    this.sparks.spawn(position, normal, look);
    if (this.sparking.length >= config.maxSparking) this.sparking.shift();
    this.sparking.push({ position: position.clone(), normal: normal.clone(), left: 1 + Math.floor(this.random() * config.afterSparks), nextSec: this.wait() });
  }

  private wait(): number {
    return config.afterSparkMinSec + this.random() * (config.afterSparkMaxSec - config.afterSparkMinSec);
  }

  private burn(position: THREE.Vector3, normal: THREE.Vector3): void {
    this.turn.setFromUnitVectors(forward, normal);
    this.at.copy(normal).multiplyScalar(liftM).add(position);
    this.burns.instanceMatrix = nextBuffer(this.burns.instanceMatrix);
    this.burns.setMatrixAt(this.nextBurn, this.matrix.compose(this.at, this.turn, new THREE.Vector3(config.burnWidthM, config.burnHeightM, 1)));
    this.nextBurn = (this.nextBurn + 1) % config.burns;
  }

  private clearBurns(): void {
    this.burns.instanceMatrix = nextBuffer(this.burns.instanceMatrix);
    for (let i = 0; i < config.burns; i++) this.burns.setMatrixAt(i, this.matrix.makeScale(0, 0, 0));
    this.nextBurn = 0;
  }
}

/** A burnt patch: a charred middle with a ragged edge, which covers the lights under it, in thinner soot. None in tests. */
function burnPicture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const px = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  const g = canvas.getContext('2d')!;
  const picture = g.createImageData(px, px);
  for (let i = 0; i < px * px; i++) {
    const x = (i % px) / px - 0.5;
    const y = Math.floor(i / px) / px - 0.5;
    const out = Math.hypot(x, y) * 2; // 0 in the middle, 1 at the edge
    const angle = Math.atan2(y, x);
    const ragged = 0.62 + 0.08 * Math.sin(angle * 2 + 1) + 0.05 * Math.sin(angle * 5 + 2) + 0.015 * Math.sin(angle * 11 + 4);
    const charred = 1 - THREE.MathUtils.smoothstep(out, ragged - 0.38, ragged + 0.22);
    const soot = 0.6 * Math.max(1 - out, 0);
    picture.data.set([255, 255, 255, Math.min(charred * 0.95 + soot, 1) * 255], i * 4);
  }
  g.putImageData(picture, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}
