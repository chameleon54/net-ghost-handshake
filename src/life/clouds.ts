import { Vector3 } from 'three';
import { leakConfig, type CloudLook } from '../config/leaks';

/** A cloud of steam, vapour or powder in the room. */
export interface Cloud {
  readonly look: CloudLook;
  readonly centre: Vector3;
  ageSec: number;
  /** How big it is now, and how thick a metre through its middle is now. */
  radiusM: number;
  thicknessPerM: number;
}

const along = new Vector3();
const fromCentre = new Vector3();

/**
 * How much cloud lies on the line between two points. A cloud is thickest in its middle and thins to nothing at its edge
 * (as 1 minus the square of the way out), and this adds that up along the line. The drawing (src/fx/cloudPass.ts) works
 * out the very same thing for each pixel, so what looks thick is what hides.
 */
export function thicknessBetween(cloud: Cloud, from: Vector3, to: Vector3): number {
  const { centre, radiusM, thicknessPerM } = cloud;
  const lengthM = along.subVectors(to, from).length();
  if (lengthM < 1e-6) return 0;
  along.divideScalar(lengthM);
  fromCentre.subVectors(from, centre);
  const nearestM = -fromCentre.dot(along); // how far along the line its middle is passed
  const halfSq = radiusM * radiusM - (fromCentre.lengthSq() - nearestM * nearestM);
  if (halfSq <= 0) return 0;
  const half = Math.sqrt(halfSq);
  const start = Math.max(-half, -nearestM);
  const end = Math.min(half, lengthM - nearestM);
  if (end <= start) return 0;
  return (thicknessPerM * (halfSq * (end - start) - (end ** 3 - start ** 3) / 3)) / (radiusM * radiusM);
}

// The clouds that hide people from each other (5.8 part B): each grows, stays a while, thins and is gone. Only sight asks
// about them (enemies seeing Rook, Rook seeing enemies): bullets, cover, routes and hearing pass through.
export class Clouds {
  /** The clouds there are now, for the drawing. */
  readonly list: Cloud[] = [];

  add(look: CloudLook, at: Vector3): void {
    if (this.list.length >= leakConfig.maxClouds) {
      const share = ({ ageSec, look: { lifeSec } }: Cloud) => ageSec / lifeSec;
      const ending = this.list.reduce((a, b) => (share(b) > share(a) ? b : a));
      this.list.splice(this.list.indexOf(ending), 1);
    }
    const cloud: Cloud = { look, centre: at.clone(), ageSec: 0, radiusM: 0, thicknessPerM: 0 };
    age(cloud, 0);
    this.list.push(cloud);
  }

  update(dtSec: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      age(this.list[i], dtSec);
      if (this.list[i].ageSec >= this.list[i].look.lifeSec) this.list.splice(i, 1);
    }
  }

  /** True if somebody at one point cannot be seen from the other for the cloud between them. */
  hides(from: Vector3, to: Vector3): boolean {
    if (this.list.length === 0 || from.distanceTo(to) <= leakConfig.alwaysSeenM) return false;
    let thickness = 0;
    for (const cloud of this.list) thickness += thicknessBetween(cloud, from, to);
    return thickness >= leakConfig.hidesAtThickness;
  }

  /** None left (instant restart). */
  clear(): void {
    this.list.length = 0;
  }
}

function age(cloud: Cloud, dtSec: number): void {
  const { radiusM, growSec, thinsAtSec, lifeSec, thicknessPerM } = cloud.look;
  cloud.ageSec += dtSec;
  const toGrow = 1 - Math.min(cloud.ageSec / growSec, 1);
  cloud.radiusM = radiusM * (1 - (1 - leakConfig.startShare) * toGrow * toGrow); // fast at first, then slower
  cloud.thicknessPerM = thicknessPerM * Math.min(Math.max((lifeSec - cloud.ageSec) / (lifeSec - thinsAtSec), 0), 1);
}
