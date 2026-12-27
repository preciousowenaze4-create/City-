import * as THREE from 'three';

export type WorldZoneId =
  | 'cpm_garage'
  | 'metropolis'
  | (string & {});

export interface CameraPreset {
  id: WorldZoneId;
  label: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
}

// 48 km x 48 km Urban Continent enclosing Midtown NYC + Garage + All 25 Expanded City Districts
export const WORLD_HALF_EXTENT = 24000;

export const SF_OFFSET_X = -12400;
export const SF_OFFSET_Z = 0;
export const SF_WORLD_BOUNDS = {
  minX: -10240 + SF_OFFSET_X,
  maxX: 6144 + SF_OFFSET_X,
  minZ: -8192 + SF_OFFSET_Z,
  maxZ: 8704 + SF_OFFSET_Z,
} as const;

export const METRO_GP_CIRCUIT = {
  centerX: 2580,
  centerZ: 0,
  halfSpan: 780,
} as const;

export const EXPANDED_WORLD_FOOTPRINT = {
  minX: -3900,
  maxX: 3480,
  minZ: -3900,
  maxZ: 3600,
} as const;

export const MIAMI_WORLD_OFFSET = {
  dx: 0,
  dz: -2400,
} as const;

export const OCEAN_DRIVE_WORLD_OFFSET = {
  dx: -1680,
  dz: 0,
} as const;

export function isInsideSanFranciscoBounds(x: number, z: number, pad = 0): boolean {
  return (
    x >= SF_WORLD_BOUNDS.minX - pad &&
    x <= SF_WORLD_BOUNDS.maxX + pad &&
    z >= SF_WORLD_BOUNDS.minZ - pad &&
    z <= SF_WORLD_BOUNDS.maxZ + pad
  );
}

export const HIGHWAY_WIDTH = 36;
export const STREET_WIDTH = 24;
export const SIDEWALK_WIDTH = 4.2;

export type CenterMode =
  | 'none'
  | 'bboxMinY'
  | 'bboxZeroY'
  | 'sfCore'
  | 'londonCore'
  | 'russianCore';

export interface CustomDistrictSpec {
  id: WorldZoneId;
  label: string;
  url: string;
  fallbackUrl?: string;
  dedupeKey: string;
  centerX: number;
  centerY: number;
  centerZ: number;
  rotY: number;
  scale: number;
  centerMode: CenterMode;
  groundY?: number;
  autoTargetSpan?: number;
  minBuildHeight?: number;
  stripSkyDomes?: boolean;
  isCircuitOrHighway?: boolean;
  skipAutoWallColliders?: boolean;
  clearMinX: number;
  clearMaxX: number;
  clearMinZ: number;
  clearMaxZ: number;
  pinColor: string;
  isSatellite?: boolean;
}

export const SAVED_GARAGE_CONFIG = {
  id: 'cpm_garage' as const,
  modelUrl: '/models/districts/cpm_garage_v2.glb',
  center: { x: -180, y: 0.24, z: 189 },
  rotY: Math.PI,
  scale: 0.68,
  bayEntry: { x: -190.55, y: 0.256, z: 183.4 },
  upgradeBay: { x: -180.0, y: 0.256, z: 196.4 },
  spawnOutside: { x: -179, z: 62 },
  clearBounds: { minX: -248, maxX: -112, minZ: 112, maxZ: 234 },
} as const;

import {
  eastBayCoastX,
  EMERALD_ISLAND_CENTER,
  EMERALD_ISLAND_RADIUS,
  emeraldIslandRadiusAt,
  isOnEmeraldIsland,
  sanAndreasCoastRadius,
  sandMixAtMath,
  terrainHeightAtMath,
} from './cityLayoutMath';

export {
  eastBayCoastX,
  EMERALD_ISLAND_CENTER,
  EMERALD_ISLAND_RADIUS,
  emeraldIslandRadiusAt,
  isOnEmeraldIsland,
  sanAndreasCoastRadius,
};

export const CUSTOM_DISTRICTS: readonly CustomDistrictSpec[] = [
  // 0. Core Hero Garage inside Midtown NYC
  {
    id: 'cpm_garage',
    label: 'Garage',
    url: '/models/districts/cpm_garage_v2.glb',
    dedupeKey: 'cpm_garage',
    centerX: -180,
    centerY: 0.24,
    centerZ: 189,
    rotY: Math.PI,
    scale: 0.68,
    centerMode: 'none',
    skipAutoWallColliders: true,
    clearMinX: -248,
    clearMaxX: -112,
    clearMinZ: 112,
    clearMaxZ: 234,
    pinColor: '#ef4444',
  },

  // 1. Imported Metropolis City — vast downtown connected east of Midtown NYC
  {
    id: 'metropolis',
    label: 'Metropolis',
    url: '/models/districts/metropolis.glb',
    dedupeKey: 'metropolis',
    centerX: 2060,
    centerY: 0,
    centerZ: 0,
    rotY: 0,
    scale: 1.0,
    centerMode: 'bboxMinY',
    autoTargetSpan: 2380,
    stripSkyDomes: false,
    clearMinX: 840,
    clearMaxX: 3280,
    clearMinZ: -1200,
    clearMaxZ: 1200,
    pinColor: '#0ea5e9',
  },
];

export interface ConnectingRoadSegmentSpec {
  name: string;
  roadClass: 'primary' | 'secondary';
  lanes: number;
  points: ReadonlyArray<readonly [number, number]>;
}

/**
 * Multi-lane paved arterial roads connecting Midtown NYC border streets directly
 * into the adjacent Metropolis city grid.
 */
export const DISTRICT_CONNECTING_ROADS: readonly ConnectingRoadSegmentSpec[] = [
  {
    name: 'Metropolis Central Expressway',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [750, 27],
      [795, 0],
      [840, 0],
      [920, 0],
    ],
  },
  {
    name: 'Metropolis East 48th Connector',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [740, -63],
      [840, -63],
    ],
  },
  {
    name: 'Metropolis East 46th Connector',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [740, 118],
      [840, 118],
    ],
  },
  {
    name: 'Metropolis North Connector',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [740, -520],
      [840, -520],
      [920, -520],
    ],
  },
  {
    name: 'Metropolis South Connector',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [740, 520],
      [840, 520],
      [920, 520],
    ],
  },
  {
    name: 'Metropolis West Beltway',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [840, -1200],
      [840, -520],
      [840, -63],
      [840, 0],
      [840, 118],
      [840, 520],
      [840, 1200],
    ],
  },
  {
    name: 'I-95 North Bay Bridge (Midtown NYC – Miami Beach)',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [91.1, -750],
      [90.5, -1000],
      [90.5, -1256.9],
    ],
  },
  {
    name: 'I-95 Travel Plaza Spur',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [90.5, -1000],
      [185, -1000],
    ],
  },
  {
    name: 'Ocean Causeway Bridge (Midtown NYC – Ocean Drive)',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [-750, 24.4],
      [-1220, 24.4],
      [-1698, 24.4],
    ],
  },
  {
    name: 'Ocean Causeway Station Spur',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [-1220, 24.4],
      [-1220, -42],
    ],
  },
  {
    name: 'MacArthur Coastal Highway (Ocean Drive – Miami Beach)',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [-1698, -950],
      [-1698, -1674.9],
      [-1300, -1674.9],
    ],
  },
  {
    name: 'Metropolis North – Miami Express Loop',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [840, -1200],
      [840, -1380],
      [840, -2463.5],
      [608.4, -2463.5],
    ],
  },
  {
    name: 'Metropolis Super-Tanker Hub Spur',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [840, -1380],
      [975, -1380],
    ],
  },
];

export function isInCustomDistrict(x: number, z: number, margin = 0): boolean {
  for (let i = 0; i < CUSTOM_DISTRICTS.length; i++) {
    const d = CUSTOM_DISTRICTS[i];
    if (
      x >= d.clearMinX - margin &&
      x <= d.clearMaxX + margin &&
      z >= d.clearMinZ - margin &&
      z <= d.clearMaxZ + margin
    ) {
      return true;
    }
  }
  return false;
}

export const GARAGE_SHOWCASE_VIEWS: ReadonlyArray<{
  label: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
}> = [
  {
    label: 'Garage Showcase',
    position: new THREE.Vector3(-188.4, 1.44, 176.85),
    target: new THREE.Vector3(-190.55, 1.02, 183.4),
  },
  {
    label: 'Front Quarter Bay',
    position: new THREE.Vector3(-184.4, 1.42, 177.0),
    target: new THREE.Vector3(-190.55, 0.96, 183.4),
  },
  {
    label: 'Rear Quarter View',
    position: new THREE.Vector3(-196.6, 1.42, 177.0),
    target: new THREE.Vector3(-190.55, 0.96, 183.4),
  },
];

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'cpm_garage',
    label: 'Garage',
    position: new THREE.Vector3(-188.4, 1.44, 176.85),
    target: new THREE.Vector3(-190.55, 1.02, 183.4),
  },
  ...CUSTOM_DISTRICTS.filter((d) => d.id !== 'cpm_garage').map((d) => {
    const span = Math.max(d.clearMaxX - d.clearMinX, d.clearMaxZ - d.clearMinZ, 90);
    return {
      id: d.id,
      label: d.label,
      position: new THREE.Vector3(
        d.centerX - span * 0.42,
        Math.min(180, Math.max(24, span * 0.22)),
        d.centerZ + span * 0.52,
      ),
      target: new THREE.Vector3(d.centerX, 6, d.centerZ),
    };
  }),
];

export function terrainHeightAt(x: number, z: number): number {
  return terrainHeightAtMath(x, z, SF_WORLD_BOUNDS);
}

export function sandMixAt(x: number, z: number): number {
  return sandMixAtMath(x, z, SF_WORLD_BOUNDS);
}

export function describeCameraContext(x: number, z: number): string {
  for (let i = 0; i < CUSTOM_DISTRICTS.length; i++) {
    const d = CUSTOM_DISTRICTS[i];
    if (
      x >= d.clearMinX - 8 &&
      x <= d.clearMaxX + 8 &&
      z >= d.clearMinZ - 8 &&
      z <= d.clearMaxZ + 8
    ) {
      return d.label;
    }
  }
  return '';
}
