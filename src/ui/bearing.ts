import { Vector3, type Camera } from 'three';

const look = new Vector3();

/** The angle from where the camera looks to the point (x, z): 0 ahead, growing clockwise, like CSS rotate. */
export function bearingRad(camera: Camera, x: number, z: number): number {
  camera.getWorldDirection(look);
  const toX = x - camera.position.x;
  const toZ = z - camera.position.z;
  // Right of where he looks is (-look.z, look.x).
  return Math.atan2(toX * -look.z + toZ * look.x, toX * look.x + toZ * look.z);
}
