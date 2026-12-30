import * as THREE from 'three';
import { SAVED_GARAGE_CONFIG } from './worldLayout';

export interface GarageArrivalSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  yaw: number;
  curvature: number;
  isReversing: boolean;
}

/**
 * Right-side corner courtyard start for `city_online_garage.glb`:
 * World center (-180, 0.24, 144.0), rotY = 0, scale = 1.0.
 * Looking toward the garage (+Z): camera LEFT = +X, camera RIGHT = -X.
 * The car spawns clear of the right-side trees at (-199.0, 176.2), drives forward
 * across the open paver courtyard, and parks quarter-right of the doorway at
 * `SAVED_GARAGE_CONFIG.bayEntry` (-182.6, 176.8) facing +X (yaw = -PI/2).
 */
export const GARAGE_RIGHT_CORNER_START = {
  x: -199.0,
  z: 176.2,
} as const;

export const GARAGE_LEFT_BAY_START = GARAGE_RIGHT_CORNER_START;
export const GARAGE_MIDDLE_BAY_START = GARAGE_RIGHT_CORNER_START;

const P0X = GARAGE_RIGHT_CORNER_START.x;
const P0Z = GARAGE_RIGHT_CORNER_START.z;
const P3X = SAVED_GARAGE_CONFIG.bayEntry.x; // -182.6
const P3Z = SAVED_GARAGE_CONFIG.bayEntry.z; // 176.8
// Gentle forward sweep into the quarter-right showcase spot while staying completely unobstructed
const P1X = P0X + (P3X - P0X) * 0.36;
const P1Z = P0Z - 0.55;
const P2X = P0X + (P3X - P0X) * 0.72;
const P2Z = P3Z;

export function sampleGarageArrivalPath(u: number): GarageArrivalSample {
  const t = Math.max(0, Math.min(1, u));
  const inv = 1 - t;

  const x =
    inv * inv * inv * P0X +
    3 * inv * inv * t * P1X +
    3 * inv * t * t * P2X +
    t * t * t * P3X;
  const z =
    inv * inv * inv * P0Z +
    3 * inv * inv * t * P1Z +
    3 * inv * t * t * P2Z +
    t * t * t * P3Z;

  const tx =
    3 * inv * inv * (P1X - P0X) +
    6 * inv * t * (P2X - P1X) +
    3 * t * t * (P3X - P2X);
  const tz =
    3 * inv * inv * (P1Z - P0Z) +
    6 * inv * t * (P2Z - P1Z) +
    3 * t * t * (P3Z - P2Z);

  const ax = 6 * inv * (P2X - 2 * P1X + P0X) + 6 * t * (P3X - 2 * P2X + P1X);
  const az = 6 * inv * (P2Z - 2 * P1Z + P0Z) + 6 * t * (P3Z - 2 * P2Z + P1Z);
  const speedSq = tx * tx + tz * tz;
  const denom = Math.pow(Math.max(speedSq, 0.0001), 1.5);
  const curvature = (tx * az - tz * ax) / denom;

  // Vehicle nose points along (+tx, +tz): yaw = atan2(-tx, -tz)
  const yaw = t >= 0.995 ? -Math.PI * 0.5 : Math.atan2(-tx, -tz);
  return {
    x,
    z,
    tx,
    tz,
    yaw,
    curvature,
    isReversing: false,
  };
}

export interface GarageSurroundingsHandle {
  root: THREE.Group;
  dispose: () => void;
}

/**
 * `city_online_garage.glb` already ships its own full paver courtyard, checkered interior,
 * asphalt roads, trees, houses, and rolling hills. Skip the legacy fake asphalt circle,
 * white stripes, and wheel stop bar so nothing z-fights or wastes draw calls.
 */
export function buildGarageSurroundings(
  _maxAnisotropy: number,
  _isMobile: boolean,
): GarageSurroundingsHandle {
  const root = new THREE.Group();
  root.name = 'GarageSurroundings';
  return {
    root,
    dispose: () => {
      root.clear();
    },
  };
}
