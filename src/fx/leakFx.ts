import * as THREE from 'three';
import { gasConfig } from '../config/gas';
import { leakConfig as config, leakLooks, type LeakLook } from '../config/leaks';
import type { EventBus } from '../core/events';
import { createRayHit, type LevelCollision } from '../level/collision';
import type { PropBody } from '../props/propBody';
import type { WeaponEvents } from '../weapons/events';
import { nextBuffer } from './spareBuffers';

const ahead = new THREE.Vector3(0, 0, 1);
const down = new THREE.Vector3(0, -1, 0);
const up = new THREE.Vector3(0, 1, 0);
/** A flame blows for as long as the gas burns (5.8 part C). */
const flame: LeakLook['jet'] = { ...gasConfig.flame, colour: [...gasConfig.flame.colour], sec: gasConfig.burnSec };
const puddleLiftM = 0.008; // over the floor's paint (4 mm), under bullet marks (1 cm)
const puddleOutM = 0.3; // it lands this far in front of the hole
const floorSearchM = 12;

interface Jet {
  readonly points: THREE.Points;
  readonly material: THREE.ShaderMaterial;
  look: LeakLook['jet'];
  ageSec: number;
  /** The loose prop the hole is in, and the hole's place and direction in that prop's own frame. */
  follow: PropBody | null;
  readonly at: THREE.Vector3;
  readonly way: THREE.Vector3;
}

interface Puddle {
  readonly at: THREE.Vector3;
  turnRad: number;
  ageSec: number;
}

// What a leak looks like (5.8 part B): a thin jet from the hole that dies down by itself, and a puddle that spreads under
// a tank and stays until a restart. The puffs of a jet are moved by the graphics chip, so nothing is rewritten while it
// blows; the puddles are one draw. Everything is made at the start and reused. Cosmetic only.
export class LeakFx {
  private readonly jets: Jet[] = [];
  private nextJet = 0;
  private readonly puddles: Puddle[] = [];
  private nextPuddle = 0;
  private readonly pools: THREE.InstancedMesh;
  private readonly from = new THREE.Vector3();
  private readonly hit = createRayHit();
  private readonly matrix = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly size = new THREE.Vector3();
  private readonly screen = new THREE.Vector2();

  constructor(
    scene: THREE.Scene,
    events: EventBus<WeaponEvents>,
    private readonly collision: LevelCollision,
  ) {
    const geometry = new THREE.BufferGeometry();
    // Each puff's own random numbers: where across the jet it flies (x, y), and when it starts (z).
    geometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: config.jetPuffs * 3 }, () => Math.random()), 3));
    for (let i = 0; i < config.jets; i++) {
      const material = jetMaterial();
      const points = new THREE.Points(geometry, material);
      points.visible = false;
      points.frustumCulled = false; // its puffs are placed by the graphics chip, so its bounds mean nothing
      points.onBeforeRender = (renderer) => void (material.uniforms.halfHeightPx.value = renderer.getDrawingBufferSize(this.screen).y / 2);
      scene.add(points);
      this.jets.push({ points, material, look: leakLooks.pipe.jet, ageSec: 0, follow: null, at: new THREE.Vector3(), way: new THREE.Vector3() });
    }
    const flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const material = new THREE.MeshStandardMaterial({ map: puddlePicture(), roughness: 0.08, metalness: 0.1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.pools = new THREE.InstancedMesh(flat, material, config.puddles);
    this.pools.frustumCulled = false; // the puddles come anywhere in the room
    for (let i = 0; i < config.puddles; i++) this.pools.setColorAt(i, new THREE.Color(1, 1, 1));
    this.clearPuddles();
    scene.add(this.pools);
    events.on('leak:started', ({ kind, position, direction, follow }) => {
      const look = leakLooks[kind];
      this.blow(look.jet, position, direction, follow ?? null);
      if (look.puddleColour !== undefined) this.spill(look.puddleColour, position, direction);
    });
    // Gas that burns (5.8 part C): a flame from the hole and one from the top, until it goes off.
    events.on('gas:lit', ({ position, direction, top }) => {
      this.blow(flame, position, direction, null);
      this.blow(flame, top, up, null);
    });
  }

  update(dtSec: number): void {
    for (const jet of this.jets) {
      if (!jet.points.visible) continue;
      jet.ageSec += dtSec;
      jet.material.uniforms.ageSec.value = jet.ageSec;
      jet.points.visible = jet.ageSec < jet.look.sec;
      this.place(jet);
    }
    if (this.puddles.every(({ ageSec }) => ageSec >= config.puddleSpreadSec)) return;
    this.pools.instanceMatrix = nextBuffer(this.pools.instanceMatrix);
    this.puddles.forEach((puddle, i) => {
      puddle.ageSec += dtSec;
      const share = Math.sqrt(Math.min(puddle.ageSec / config.puddleSpreadSec, 1)); // the same amount runs out each second
      this.turn.setFromAxisAngle(down, puddle.turnRad);
      this.pools.setMatrixAt(i, this.matrix.compose(puddle.at, this.turn, this.size.setScalar(config.puddleRadiusM * share)));
    });
  }

  /** No jets and no puddles (instant restart). */
  clear(): void {
    for (const jet of this.jets) jet.points.visible = false;
    this.clearPuddles();
  }

  private blow(look: LeakLook['jet'], position: THREE.Vector3, direction: THREE.Vector3, follow: PropBody | null): void {
    // The oldest jet is used again, but not a flame: that is a warning.
    for (let i = 0; i < this.jets.length && this.jets[this.nextJet].points.visible && this.jets[this.nextJet].look === flame; i++) this.nextJet = (this.nextJet + 1) % this.jets.length;
    const jet = this.jets[this.nextJet];
    this.nextJet = (this.nextJet + 1) % this.jets.length;
    jet.look = look;
    jet.ageSec = 0;
    jet.follow = follow;
    jet.at.copy(position);
    jet.way.copy(direction);
    if (follow) {
      this.turn.copy(follow.turn).invert();
      jet.at.sub(follow.centre).applyQuaternion(this.turn);
      jet.way.applyQuaternion(this.turn);
    }
    const { uniforms } = jet.material;
    uniforms.colour.value.setRGB(...look.colour);
    uniforms.size.value.set(look.widthM, look.lengthM);
    uniforms.lastsSec.value = look.sec;
    uniforms.startShare.value = look === flame ? gasConfig.flameStartShare : 1;
    uniforms.endShare.value = look === flame ? 1 : 0;
    uniforms.ageSec.value = 0;
    jet.points.visible = true;
    this.place(jet);
  }

  private place({ points, at, way, follow }: Jet): void {
    points.position.copy(at);
    points.quaternion.setFromUnitVectors(ahead, way);
    if (!follow) return;
    points.position.applyQuaternion(follow.turn).add(follow.centre);
    points.quaternion.premultiply(follow.turn);
  }

  private spill(colour: number, position: THREE.Vector3, direction: THREE.Vector3): void {
    this.from.copy(direction).setY(0).normalize().multiplyScalar(puddleOutM).add(position);
    if (!this.collision.raycast(this.from, down, floorSearchM, this.hit)) return;
    const { point } = this.hit;
    if (this.puddles.some(({ at }) => at.distanceTo(point) < config.puddleApartM)) return;
    const at = point.clone();
    at.y += puddleLiftM;
    this.puddles[this.nextPuddle] = { at, turnRad: Math.random() * Math.PI * 2, ageSec: 0 };
    this.pools.setColorAt(this.nextPuddle, new THREE.Color(colour));
    this.pools.instanceColor!.needsUpdate = true;
    this.nextPuddle = (this.nextPuddle + 1) % config.puddles;
  }

  private clearPuddles(): void {
    this.puddles.length = 0;
    this.nextPuddle = 0;
    this.pools.instanceMatrix = nextBuffer(this.pools.instanceMatrix);
    for (let i = 0; i < config.puddles; i++) this.pools.setMatrixAt(i, this.matrix.makeScale(0, 0, 0));
  }
}

/** Soft puffs that fly out along +z, spread and fade, one after another for as long as the jet blows. */
function jetMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ageSec: { value: 0 }, lastsSec: { value: 1 }, colour: { value: new THREE.Color() }, size: { value: new THREE.Vector2(0.3, 1) }, halfHeightPx: { value: 450 }, startShare: { value: 1 }, endShare: { value: 0 } },
    vertexShader: `
      uniform float ageSec, lastsSec, halfHeightPx, startShare, endShare;
      uniform vec2 size; // how wide the jet ends up, and how long
      varying float strength;
      const float flightSec = 0.45;
      void main() {
        float flights = ageSec / flightSec + position.z;
        float way = fract(flights); // how far out this puff is, 0 to 1
        // A leak dies down, shorter and thinner; a flame grows. Never below 0: the root of that is no number, which the glow spreads over the screen.
        float left = max(mix(startShare, endShare, ageSec / lastsSec), 0.0);
        float started = step(1.0, flights); // nothing hangs in the air before the hole is there
        vec2 aside = (position.xy - 0.5) * size.x * way;
        vec4 seen = modelViewMatrix * vec4(aside, size.y * way * (0.4 + 0.6 * left), 1.0);
        gl_Position = projectionMatrix * seen;
        strength = started * (1.0 - way) * sqrt(left) * 0.5;
        gl_PointSize = size.x * (0.1 + 0.7 * way) * projectionMatrix[1][1] * halfHeightPx / max(-seen.z, 0.1);
      }`,
    fragmentShader: `
      uniform vec3 colour;
      varying float strength;
      void main() {
        float out2 = dot(gl_PointCoord - 0.5, gl_PointCoord - 0.5) * 4.0;
        if (out2 > 1.0) discard;
        gl_FragColor = vec4(colour, strength * (1.0 - out2) * (1.0 - out2));
      }`,
    transparent: true,
    depthWrite: false,
  });
}

/** A puddle seen from above: an uneven round edge, clear water inside. None in tests. */
function puddlePicture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const px = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  const g = canvas.getContext('2d')!;
  const picture = g.createImageData(px, px);
  for (let y = 0, i = 0; y < px; y++) {
    for (let x = 0; x < px; x++, i += 4) {
      const [u, v] = [(x / px) * 2 - 1, (y / px) * 2 - 1];
      const angle = Math.atan2(v, u);
      const edge = 0.78 + 0.1 * Math.sin(angle * 2 + 1) + 0.06 * Math.sin(angle * 5) + 0.03 * Math.sin(angle * 9 + 2);
      const inside = Math.min(Math.max((edge - Math.hypot(u, v)) * 18, 0), 1);
      picture.data.fill(255, i, i + 3);
      picture.data[i + 3] = 255 * 0.6 * inside;
    }
  }
  g.putImageData(picture, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
