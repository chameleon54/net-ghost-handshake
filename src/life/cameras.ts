import * as THREE from 'three';
import { lifeConfig } from '../config/life';
import type { LoadedModel } from '../level/models';
import { glow } from './codeModels';

// Security cameras (5.5g, decision 303): the Gadgets & Electronics camera turns slowly from side to side round its wall
// plate and blinks a small red light (src/life/life.ts plays both). They watch nothing yet; stealth (phase 7a) may use them.

/** The game names of the models that behave as security cameras. */
export const cameraModels: readonly string[] = ['prop-securitycamera'];

/** The red light's size, as a share of the camera's length. */
const lightShare = 0.05;

/**
 * Makes a camera model sweep and adds its red light. The model's wall plate is its +z end, so it turns round an upright
 * line through there. Any other model is left as it is.
 */
export function livenCamera(modelName: string, model: LoadedModel): LoadedModel {
  if (!cameraModels.includes(modelName)) return model;
  const { min, max } = model.bounds;
  const centre = new THREE.Vector3((min.x + max.x) / 2, (min.y + max.y) / 2, max.z);
  const turnsPerSec = 1 / lifeConfig.cameraSweepSec;
  const spin = { centre, axis: new THREE.Vector3(0, 1, 0), turnsPerSec, sweepDeg: lifeConfig.cameraSweepDeg };
  const size = (max.z - min.z) * lightShare;
  // on top of the body, a little back from the lens (the -z end)
  const light = new THREE.BoxGeometry(size, size, size).translate((min.x + max.x) / 2, max.y - size / 2, min.z + (max.z - min.z) * 0.2);
  return {
    ...model,
    parts: [...model.parts.map((part) => ({ ...part, spin })), { geometry: light, material: glow(0xff2020, 'slow'), spin }],
  };
}
