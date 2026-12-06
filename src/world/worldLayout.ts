import * as THREE from 'three';

export type WorldZoneId =
  | 'spa2022'
  | 'spa1992'
  | 'nurburgring'
  | 'shanghai'
  | 'suzuka'
  | 'expansion'
  | 'station'
  | 'garage'
  | 'island';

export interface CameraPreset {
  id: WorldZoneId;
  label: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export interface WorldTrackSpec {
  id: string;
  name: string;
  shortLabel: string;
  url: string;
  centerX: number;
  centerZ: number;
  targetSpan: number;
  rotY: number;
  yOffset: number;
  color: string;
}

export const WORLD_HALF_EXTENT = 2800; // Expansive 5.6km x 5.6km open world

export const HIGHWAY_WIDTH = 24;
export const STREET_WIDTH = 15;
export const SIDEWALK_WIDTH = 3.6;

// ============================================================================
// 5 UPLOADED CIRCUITS & BIG OPEN EXPANSION ZONE BOUNDS (Zero Overlap)
// ============================================================================

// 1. Spa-Francorchamps (2022) - North-East South Sector
export const SPA_2022_BOUNDS = {
  centerX: 1050,
  centerZ: -560,
  minX: 325,
  maxX: 1775,
  minZ: -985,
  maxZ: -135,
};

// 2. Spa-Francorchamps (1992) - South-West Sector
export const SPA_1992_BOUNDS = {
  centerX: -1050,
  centerZ: 920,
  minX: -1750,
  maxX: -350,
  minZ: 245,
  maxZ: 1595,
};

// 3. Nürburgring GP (2016) - North-West South Sector
export const NURBURGRING_BOUNDS = {
  centerX: -1050,
  centerZ: -520,
  minX: -1725,
  maxX: -375,
  minZ: -895,
  maxZ: -145,
};

// 4. Shanghai International Circuit (2018) - Far North-East Sector
export const SHANGHAI_BOUNDS = {
  centerX: 950,
  centerZ: -1780,
  minX: 260,
  maxX: 1640,
  minZ: -2470,
  maxZ: -1090,
};

// 5. Suzuka Circuit (2001) - South-East Sector
export const SUZUKA_BOUNDS = {
  centerX: 1050,
  centerZ: 880,
  minX: 360,
  maxX: 1740,
  minZ: 455,
  maxZ: 1305,
};

// 6. BIG OPEN SPACE (Reserved for User's Upcoming Uploads) - North-West Sector
export const EXPANSION_ZONE_BOUNDS = {
  centerX: -1050,
  centerZ: -1580,
  minX: -1500,
  maxX: -600,
  minZ: -2030,
  maxZ: -1130,
};

// ============================================================================
// CENTRAL HIGHWAY INFRASTRUCTURE (24/7 Filling Stations & Repair Garages)
// ============================================================================

export const STATION_BOUNDS = {
  centerX: -200,
  centerZ: -52,
  minX: -250,
  maxX: -150,
  minZ: -86,
  maxZ: -18,
};

export const STATION2_BOUNDS = {
  centerX: 200,
  centerZ: 52,
  minX: 150,
  maxX: 250,
  minZ: 18,
  maxZ: 86,
};

export interface GarageLocation {
  id: string;
  cityLabel: string;
  x: number;
  z: number;
  rotY: number;
}

export const GARAGE_LOCATIONS: GarageLocation[] = [
  { id: 'garage1', cityLabel: 'West Repair Garage', x: -200, z: 62, rotY: Math.PI },
  { id: 'garage2', cityLabel: 'East Repair Garage', x: 200, z: -62, rotY: 0 },
];

// Blue Island Coastal Basin (Far East Bay off Shanghai Circuit)
export const BLUE_ISLAND = {
  oceanCenterX: 2220,
  oceanCenterZ: -1780,
  oceanRadius: 420,
  islandCenterX: 2220,
  islandCenterZ: -1780,
  islandRadius: 205,
  bridgeStartX: 1630,
  bridgeEndX: 2020,
  bridgeZ: -1780,
};

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'spa2022',
    label: 'Spa 2022',
    position: new THREE.Vector3(680, 95, -220),
    target: new THREE.Vector3(1050, 4, -560),
  },
  {
    id: 'spa1992',
    label: 'Spa 1992',
    position: new THREE.Vector3(-680, 95, 580),
    target: new THREE.Vector3(-1050, 4, 920),
  },
  {
    id: 'nurburgring',
    label: 'Nürburgring GP',
    position: new THREE.Vector3(-680, 95, -180),
    target: new THREE.Vector3(-1050, 4, -520),
  },
  {
    id: 'shanghai',
    label: 'Shanghai Circuit',
    position: new THREE.Vector3(560, 110, -1380),
    target: new THREE.Vector3(950, 4, -1780),
  },
  {
    id: 'suzuka',
    label: 'Suzuka Circuit',
    position: new THREE.Vector3(680, 95, 540),
    target: new THREE.Vector3(1050, 4, 880),
  },
  {
    id: 'expansion',
    label: 'Expansion Zone',
    position: new THREE.Vector3(-680, 82, -1220),
    target: new THREE.Vector3(-1050, 3, -1580),
  },
  {
    id: 'station',
    label: 'Filling Station',
    position: new THREE.Vector3(-240, 20, -10),
    target: new THREE.Vector3(-200, 4, -52),
  },
  {
    id: 'garage',
    label: 'Repair Garage',
    position: new THREE.Vector3(-240, 20, 22),
    target: new THREE.Vector3(-200, 4, 62),
  },
  {
    id: 'island',
    label: 'Blue Island',
    position: new THREE.Vector3(1960, 48, -1690),
    target: new THREE.Vector3(2220, 2, -1780),
  },
];

const TRACK_ZONES = [
  SPA_2022_BOUNDS,
  SPA_1992_BOUNDS,
  NURBURGRING_BOUNDS,
  SHANGHAI_BOUNDS,
  SUZUKA_BOUNDS,
  EXPANSION_ZONE_BOUNDS,
];

interface TieRoadCorridor {
  cx: number;
  cz: number;
  w: number;
  d: number;
}

export const TIE_ROAD_CORRIDORS: readonly TieRoadCorridor[] = [
  // Grand Cross Expressways
  { cx: 0, cz: 0, w: 4800, d: HIGHWAY_WIDTH },
  { cx: 0, cz: 0, w: HIGHWAY_WIDTH, d: 4800 },
  // Spa 2022 connectors
  { cx: 170, cz: -560, w: 340, d: HIGHWAY_WIDTH },
  { cx: 1050, cz: -75, w: HIGHWAY_WIDTH, d: 150 },
  // Nürburgring connectors
  { cx: -195, cz: -520, w: 390, d: HIGHWAY_WIDTH },
  { cx: -1050, cz: -75, w: HIGHWAY_WIDTH, d: 150 },
  // Shanghai connector
  { cx: 140, cz: -1780, w: 280, d: HIGHWAY_WIDTH },
  // Expansion Zone connectors
  { cx: -300, cz: -1580, w: 600, d: HIGHWAY_WIDTH },
  { cx: -1050, cz: -1012, w: HIGHWAY_WIDTH, d: 245 },
  // Spa 1992 connectors
  { cx: -180, cz: 920, w: 360, d: HIGHWAY_WIDTH },
  { cx: -1050, cz: 125, w: HIGHWAY_WIDTH, d: 250 },
  // Suzuka connectors
  { cx: 185, cz: 880, w: 370, d: HIGHWAY_WIDTH },
  { cx: 1050, cz: 230, w: HIGHWAY_WIDTH, d: 460 },
  // Blue Island approach
  { cx: 1825, cz: -1780, w: 390, d: 18 },
];

/**
 * Deterministic terrain heightfield:
 * - All 5 racing circuits, the Big Open Space, tie-roads, and highway network stay level at y=0.
 * - Outer countryside rolls into smooth natural hills with zero clipping or floating seams.
 */
export function terrainHeightAt(x: number, z: number): number {
  // 1. Blue Island ocean basin
  const distOcean = Math.hypot(x - BLUE_ISLAND.oceanCenterX, z - BLUE_ISLAND.oceanCenterZ);
  if (distOcean < BLUE_ISLAND.oceanRadius) {
    const distIsland = Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ);
    if (distIsland < BLUE_ISLAND.islandRadius) {
      const shoreT = THREE.MathUtils.clamp((BLUE_ISLAND.islandRadius - distIsland) / 38, 0, 1);
      return THREE.MathUtils.lerp(-3.5, 2.2, shoreT);
    }
    const basinT = THREE.MathUtils.clamp((BLUE_ISLAND.oceanRadius - distOcean) / 70, 0, 1);
    return THREE.MathUtils.lerp(0, -8.5, basinT);
  }

  // 2. Keep all 5 circuits, Big Open Expansion Zone, highways, and tie-roads level at y=0
  for (const b of TRACK_ZONES) {
    if (x >= b.minX - 60 && x <= b.maxX + 60 && z >= b.minZ - 60 && z <= b.maxZ + 60) {
      return 0;
    }
  }

  for (const c of TIE_ROAD_CORRIDORS) {
    if (
      Math.abs(x - c.cx) <= c.w * 0.5 + 24 &&
      Math.abs(z - c.cz) <= c.d * 0.5 + 24
    ) {
      return 0;
    }
  }

  // Central hub stations & garages
  if (Math.abs(x) <= 290 && Math.abs(z) <= 130) {
    return 0;
  }

  // 3. Gentle rolling hillside transitions in outer countryside
  const hills =
    Math.sin(x * 0.005) * Math.cos(z * 0.005) * 20 +
    Math.sin(x * 0.012 + 1.2) * Math.sin(z * 0.012) * 7 +
    12;

  return Math.max(0, hills * 0.42);
}

/**
 * Checks whether (x, z) falls inside any circuit, highway, tie-road, or expansion zone
 * to prevent natural trees/bushes from obstructing roads or tracks.
 */
export function isOnPavedSurface(x: number, z: number, margin = 0): boolean {
  for (const b of TRACK_ZONES) {
    if (
      x >= b.minX - margin &&
      x <= b.maxX + margin &&
      z >= b.minZ - margin &&
      z <= b.maxZ + margin
    ) {
      return true;
    }
  }

  for (const c of TIE_ROAD_CORRIDORS) {
    if (
      Math.abs(x - c.cx) <= c.w * 0.5 + SIDEWALK_WIDTH + margin &&
      Math.abs(z - c.cz) <= c.d * 0.5 + SIDEWALK_WIDTH + margin
    ) {
      return true;
    }
  }

  for (const st of [STATION_BOUNDS, STATION2_BOUNDS]) {
    if (
      x >= st.minX - margin &&
      x <= st.maxX + margin &&
      z >= st.minZ - margin &&
      z <= st.maxZ + margin
    ) {
      return true;
    }
  }

  for (const g of GARAGE_LOCATIONS) {
    if (Math.abs(x - g.x) <= 32 + margin && Math.abs(z - g.z) <= 32 + margin) {
      return true;
    }
  }

  return false;
}

export function describeCameraContext(x: number, z: number): string {
  if (
    x >= SPA_2022_BOUNDS.minX &&
    x <= SPA_2022_BOUNDS.maxX &&
    z >= SPA_2022_BOUNDS.minZ &&
    z <= SPA_2022_BOUNDS.maxZ
  ) {
    return 'Spa-Francorchamps (2022)';
  }
  if (
    x >= SPA_1992_BOUNDS.minX &&
    x <= SPA_1992_BOUNDS.maxX &&
    z >= SPA_1992_BOUNDS.minZ &&
    z <= SPA_1992_BOUNDS.maxZ
  ) {
    return 'Spa-Francorchamps (1992)';
  }
  if (
    x >= NURBURGRING_BOUNDS.minX &&
    x <= NURBURGRING_BOUNDS.maxX &&
    z >= NURBURGRING_BOUNDS.minZ &&
    z <= NURBURGRING_BOUNDS.maxZ
  ) {
    return 'Nürburgring GP (2016)';
  }
  if (
    x >= SHANGHAI_BOUNDS.minX &&
    x <= SHANGHAI_BOUNDS.maxX &&
    z >= SHANGHAI_BOUNDS.minZ &&
    z <= SHANGHAI_BOUNDS.maxZ
  ) {
    return 'Shanghai Circuit (2018)';
  }
  if (
    x >= SUZUKA_BOUNDS.minX &&
    x <= SUZUKA_BOUNDS.maxX &&
    z >= SUZUKA_BOUNDS.minZ &&
    z <= SUZUKA_BOUNDS.maxZ
  ) {
    return 'Suzuka Circuit (2001)';
  }
  if (
    x >= EXPANSION_ZONE_BOUNDS.minX &&
    x <= EXPANSION_ZONE_BOUNDS.maxX &&
    z >= EXPANSION_ZONE_BOUNDS.minZ &&
    z <= EXPANSION_ZONE_BOUNDS.maxZ
  ) {
    return 'Expansion Zone (Open Space)';
  }
  if (Math.hypot(x - STATION_BOUNDS.centerX, z - STATION_BOUNDS.centerZ) < 85) {
    return '24/7 Filling Station';
  }
  if (Math.hypot(x - STATION2_BOUNDS.centerX, z - STATION2_BOUNDS.centerZ) < 85) {
    return 'East Filling Station';
  }
  for (const g of GARAGE_LOCATIONS) {
    if (Math.hypot(x - g.x, z - g.z) < 75) return g.cityLabel;
  }
  if (Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ) < 350) {
    return 'Blue Island';
  }
  return 'Grand Highway';
}
