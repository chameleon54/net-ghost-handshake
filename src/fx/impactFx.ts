import { CanvasTexture, Color, type Scene, type Texture } from 'three';
import { impactConfig as config, struckLooks } from '../config/impacts';
import { rifleConfig } from '../config/rifle';
import type { EventBus } from '../core/events';
import type { WeaponEvents } from '../weapons/events';
import { SparkPool } from './sparkPool';

const sparkColour = new Color(...config.metalSparkColour);
const chipLight = new Color(...config.chipLight);
const dustLight = new Color(...config.dustLight);
const most = (counts: (number | undefined)[]): number => Math.max(...counts.map((count) => count ?? 0));
const looks = Object.values(struckLooks);

// What flies off a surface where any bullet hits it, Rook's or an enemy's (near-miss feedback, enemies.md 4.5): sparks off
// metal, a puff of dust off concrete, sharp chips off tiles, flakes of paint off equipment (5.8 part D). Pooled, cosmetic.
export class ImpactFx {
  private readonly bits: SparkPool;
  private readonly dust: SparkPool;
  private readonly colour = new Color();

  constructor(scene: Scene, events: EventBus<WeaponEvents>) {
    this.bits = new SparkPool(scene, config.bursts, most([config.metalSparks, ...looks.map(({ bits }) => bits?.count)]));
    this.dust = new SparkPool(scene, config.bursts, most(looks.map(({ dust }) => dust?.count)), dustPicture());
    events.on('bullet:struck', ({ surface, colour, position, normal, on }) => {
      if (on === 'gap') return; // through the air inside a prop's box: nothing is there to fly off
      const { bits, dust } = struckLooks[surface];
      if (bits) this.bits.spawn(position, normal, { ...bits, colour: this.colour.set(colour).multiply(chipLight) });
      else this.bits.spawn(position, normal, { count: config.metalSparks, colour: sparkColour, speedMps: rifleConfig.sparkSpeedMps, lifeSec: rifleConfig.sparkLifeSec, sizeM: rifleConfig.sparkSizeM });
      if (dust) this.dust.spawn(position, normal, { ...dust, colour: this.colour.set(colour).multiply(dustLight), gravityShare: config.dustGravityShare, dragPerSec: config.dustDragPerSec });
    });
  }

  update(dtSec: number): void {
    this.bits.update(dtSec);
    this.dust.update(dtSec);
  }

  /** Nothing in the air (instant restart). */
  clear(): void {
    this.bits.clear();
    this.dust.clear();
  }
}

/** A soft round puff. None in tests. */
function dustPicture(): Texture | null {
  if (typeof document === 'undefined') return null;
  const px = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  const g = canvas.getContext('2d')!;
  const fade = g.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
  for (const [at, alpha] of [[0, 1], [0.4, 0.6], [1, 0]]) fade.addColorStop(at, `rgba(255, 255, 255, ${alpha})`);
  g.fillStyle = fade;
  g.fillRect(0, 0, px, px);
  return new CanvasTexture(canvas);
}
