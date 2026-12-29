export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface CameraPresetCoords {
  label: string;
  position: Vec3Tuple;
  target: Vec3Tuple;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function isLandscapeAspect(aspect: number): boolean {
  return Number.isFinite(aspect) && aspect >= 1;
}

/**
 * Detects when viewport orientation flips between Portrait and Landscape
 * or undergoes a major mobile aspect ratio jump so Garage camera re-frames cleanly.
 */
export function shouldReapplyGarageFraming(
  prevAspect: number,
  nextAspect: number,
): boolean {
  if (!Number.isFinite(prevAspect) || !Number.isFinite(nextAspect)) return false;
  if (prevAspect <= 0 || nextAspect <= 0) return false;
  if ((prevAspect < 1) !== (nextAspect < 1)) return true;
  return Math.abs(prevAspect - nextAspect) > 0.35;
}

/**
 * Computes consistent vertical FOV across Portrait phones, iPhone Landscape, and Desktop.
 * - Portrait Garage keeps tall ~78 deg framing matching the original mobile portrait view.
 * - Landscape Garage keeps ~48-49 deg vertical FOV so both bays, car, and floor stay cleanly visible.
 * - Play Mode gives generous vertical FOV (58 landscape / 64 portrait) so full car + ground show cleanly.
 */
export function computeTargetCameraFov(
  garageLocked: boolean,
  aspect: number,
): number {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.2 ? aspect : 16 / 9;
  if (garageLocked) {
    if (safeAspect < 1) {
      const fovRad =
        2 * Math.atan(Math.tan(50 * 0.5 * DEG_TO_RAD) / Math.max(safeAspect, 0.42));
      return Math.min(78, Math.max(40, Math.round(fovRad * RAD_TO_DEG)));
    }
    return safeAspect >= 1.85 ? 55 : 53;
  }
  return safeAspect >= 1 ? 58 : 64;
}

const PORTRAIT_GARAGE_VIEWS: readonly CameraPresetCoords[] = [
  {
    label: 'Garage Showcase',
    position: { x: -185.0, y: 1.80, z: 176.85 },
    target: { x: -190.55, y: 1.02, z: 183.4 },
  },
  {
    label: 'Front Quarter Bay',
    position: { x: -184.6, y: 1.78, z: 177.2 },
    target: { x: -190.55, y: 0.98, z: 183.4 },
  },
  {
    label: 'Rear Quarter View',
    position: { x: -196.4, y: 1.78, z: 177.2 },
    target: { x: -190.55, y: 0.98, z: 183.4 },
  },
];

// Matches wide CPM landscape reference (IMG_6193): eye-level car side view, full tires, rims, body, and compact garage bays
const LANDSCAPE_GARAGE_VIEWS: readonly CameraPresetCoords[] = [
  {
    label: 'Garage Showcase',
    position: { x: -188.4, y: 1.44, z: 176.85 },
    target: { x: -190.55, y: 1.02, z: 183.4 },
  },
  {
    label: 'Front Quarter Bay',
    position: { x: -184.4, y: 1.42, z: 177.0 },
    target: { x: -190.55, y: 0.96, z: 183.4 },
  },
  {
    label: 'Rear Quarter View',
    position: { x: -196.6, y: 1.42, z: 177.0 },
    target: { x: -190.55, y: 0.96, z: 183.4 },
  },
];

export function getGarageShowcaseView(
  index: number,
  aspect: number,
): CameraPresetCoords {
  const bank = isLandscapeAspect(aspect)
    ? LANDSCAPE_GARAGE_VIEWS
    : PORTRAIT_GARAGE_VIEWS;
  const len = bank.length;
  const safeIdx = ((Math.trunc(index) % len) + len) % len;
  const src = bank[safeIdx];
  return {
    label: src.label,
    position: { ...src.position },
    target: { ...src.target },
  };
}

export const DEFAULT_CHASE_PITCH_RAD = 0.24;


export function getDefaultChaseDistance(aspect: number, far = false): number {
  const landscape = isLandscapeAspect(aspect);
  if (far) {
    return landscape ? 8.8 : 9.8;
  }
  return landscape ? 6.4 : 7.4;
}

export function computeChaseCameraFraming(params: {
  carX: number;
  carY: number;
  carZ: number;
  camYaw: number;
  camPitch: number;
  camDist: number;
  camMode: number;
  aspect: number;
  groundAt: (x: number, z: number) => number;
  resolveObstacle?: (x: number, z: number, radius: number) => [number, number];
}): {
  lookTarget: Vec3Tuple;
  camPos: Vec3Tuple;
} {
  const {
    carX,
    carY,
    carZ,
    camYaw,
    camPitch,
    camDist,
    camMode,
    aspect,
    groundAt,
    resolveObstacle,
  } = params;
  const lookTarget: Vec3Tuple = {
    x: carX,
    y: carY + 0.68,
    z: carZ,
  };
  const baseDist = getDefaultChaseDistance(aspect, camMode === 1);
  const clampedCamDist =
    Number.isFinite(camDist) && camDist > 0.5
      ? Math.max(3.2, Math.min(16.0, camDist))
      : baseDist;
  const effectiveDist =
    camMode === 1 ? Math.max(baseDist, clampedCamDist) : clampedCamDist;
  const clampedPitch = Math.max(0.12, Math.min(0.76, camPitch));
  const cp = Math.cos(clampedPitch);
  const sp = Math.sin(clampedPitch);
  const dirX = Math.sin(camYaw) * cp;
  const dirZ = Math.cos(camYaw) * cp;

  let pullDist = effectiveDist;
  if (resolveObstacle) {
    const camRad = 0.45;
    const steps = 8;
    let lastClearDist = 0.55;
    for (let i = 1; i <= steps; i++) {
      const testDist = (effectiveDist * i) / steps;
      if (testDist <= 0.6) {
        lastClearDist = testDist;
        continue;
      }
      const px = lookTarget.x + dirX * testDist;
      const pz = lookTarget.z + dirZ * testDist;
      const [rx, rz] = resolveObstacle(px, pz, camRad);
      if (Math.hypot(rx - px, rz - pz) > 0.05) {
        pullDist = Math.max(1.35, lastClearDist);
        break;
      }
      lastClearDist = testDist;
    }
  }

  const camX = lookTarget.x + dirX * pullDist;
  const camZ = lookTarget.z + dirZ * pullDist;
  const midX = (lookTarget.x + camX) * 0.5;
  const midZ = (lookTarget.z + camZ) * 0.5;
  const camY = Math.max(
    lookTarget.y + sp * pullDist,
    groundAt(midX, midZ) + 0.48,
    groundAt(camX, camZ) + 0.65,
  );
  return {
    lookTarget,
    camPos: { x: camX, y: camY, z: camZ },
  };
}

/**
 * Computes optimal side-profile camera distance in the Exterior Paint & Wheel Workshop
 * so the full ~4.55m vehicle and studio bay framing stay clear of walls and bottom UI across
 * desktop (1440x900), phone landscape (844x390), and portrait (390x844).
 */
export function computeWorkshopSideCameraDistance(
  aspect: number,
  fovDeg: number,
): number {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.25 ? aspect : 16 / 9;
  const safeFov = Number.isFinite(fovDeg) ? Math.max(35, Math.min(85, fovDeg)) : 53;
  const vHalf = Math.tan((safeFov * 0.5 * Math.PI) / 180);
  const hHalf = vHalf * safeAspect;
  const distForWidth = 3.25 / Math.max(hHalf, 0.2);
  const distForHeight = 1.68 / Math.max(vHalf, 0.2);
  return Math.max(4.75, Math.min(9.8, Math.max(distForWidth, distForHeight)));
}

export type UpgradeBayCameraTab =
  | 'tuning_engine'
  | 'tuning_other'
  | 'suspension'
  | 'gearing'
  | 'overview';

/**
 * Computes Front-3/4 (+Z side) Middle Upgrade Bay camera framing for the parked car at (-180, 196.4)
 * facing +Z (`yaw = Math.PI`). Uses a low target.y bias so the open hood, swapped 3D engine,
 * wheels, and full body sit cleanly above the bottom card carousel on both Desktop & Mobile Landscape.
 */
export function getUpgradeBayCameraPreset(
  tab: string | null | undefined,
  aspect: number,
): CameraPresetCoords {
  const portrait = !isLandscapeAspect(aspect);
  const normTab = tab === 'tuning' ? 'tuning_engine' : (tab ?? 'overview');

  if (normTab === 'tuning_engine') {
    return portrait
      ? {
          label: 'Engine Bay',
          position: { x: -183.6, y: 2.15, z: 202.3 },
          target: { x: -180.0, y: 0.44, z: 197.2 },
        }
      : {
          label: 'Engine Bay',
          position: { x: -182.9, y: 1.98, z: 201.0 },
          target: { x: -180.0, y: 0.48, z: 197.2 },
        };
  }

  if (normTab === 'tuning_other') {
    return portrait
      ? {
          label: 'Performance Parts',
          position: { x: -184.2, y: 1.68, z: 202.5 },
          target: { x: -180.0, y: 0.42, z: 196.5 },
        }
      : {
          label: 'Performance Parts',
          position: { x: -183.4, y: 1.52, z: 201.2 },
          target: { x: -180.0, y: 0.44, z: 196.5 },
        };
  }

  if (normTab === 'suspension') {
    return portrait
      ? {
          label: 'Suspension Stance',
          position: { x: -184.9, y: 1.58, z: 201.6 },
          target: { x: -180.0, y: 0.44, z: 196.4 },
        }
      : {
          label: 'Suspension Stance',
          position: { x: -184.2, y: 1.38, z: 200.6 },
          target: { x: -180.0, y: 0.45, z: 196.4 },
        };
  }

  if (normTab === 'cog') {
    return portrait
      ? {
          label: 'Center of Gravity',
          position: { x: -184.9, y: 1.28, z: 197.9 },
          target: { x: -180.0, y: 0.52, z: 196.4 },
        }
      : {
          label: 'Center of Gravity',
          position: { x: -184.9, y: 1.22, z: 197.65 },
          target: { x: -180.0, y: 0.52, z: 196.65 },
        };
  }

  return portrait
    ? {
        label: 'Upgrade Bay',
        position: { x: -184.7, y: 1.66, z: 202.3 },
        target: { x: -180.0, y: 0.58, z: 196.95 },
      }
    : {
        label: 'Upgrade Bay',
        position: { x: -184.4, y: 1.48, z: 201.0 },
        target: { x: -180.0, y: 0.60, z: 197.25 },
      };
}

