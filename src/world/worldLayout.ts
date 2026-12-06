import * as THREE from 'three';

export type WorldZoneId =
  | 'city1'
  | 'city2'
  | 'city3'
  | 'state4'
  | 'station'
  | 'garage'
  | 'race'
  | 'football'
  | 'playstation'
  | 'island'
  | 'village'
  | 'seattle'
  | 'skyscrapers'
  | 'spa1992'
  | 'suzuka'
  | 'nurburgring'
  | 'shanghai'
  | 'spa2022'
  | 'expansion';

export interface CameraPreset {
  id: WorldZoneId;
  label: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export interface WorldTrackSpec {
  id: WorldZoneId;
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

export const WORLD_HALF_EXTENT = 3000; // Expansive 6.0km x 6.0km open world

export const HIGHWAY_WIDTH = 24;
export const STREET_WIDTH = 15;
export const SIDEWALK_WIDTH = 3.6;

// ============================================================================
// 4 EXISTING CITIES (Preserved, with select perimeter pockets cleared for circuits)
// ============================================================================

// City 1 (West)
export const CITY1_X_ROADS = [-880, -760, -640, -520, -400] as const;
export const CITY1_Z_ROADS = [-320, -200, -80, 0, 80, 200, 320] as const;

// City 2 (East)
export const CITY2_X_ROADS = [400, 520, 640, 760, 880] as const;
export const CITY2_Z_ROADS = [-320, -200, -80, 0, 80, 200, 320] as const;

// City 3 (North)
export const CITY3_X_ROADS = [-240, -120, 0, 120, 240] as const;
export const CITY3_Z_ROADS = [-1020, -900, -780, -660, -540] as const;

// State 4 (South)
export const STATE4_X_ROADS = [-240, -120, 0, 120, 240] as const;
export const STATE4_Z_ROADS = [540, 660, 780, 900, 1020] as const;

// Cleared pocket in City 1 NW where Spa-Francorchamps (1992) connects smoothly
export function isInClearedCity1Section(x: number, z: number, margin = 0): boolean {
  return x < -765 + margin && z < 45 + margin;
}

// Cleared pocket in City 2 SE housing the Seattle Circuit
export const SEATTLE_CIRCUIT_BOUNDS = {
  centerX: 720,
  centerZ: 185,
  minX: 540,
  maxX: 900,
  minZ: 20,
  maxZ: 350,
};

export function isInClearedCity2Section(x: number, z: number, margin = 0): boolean {
  return x >= 540 - margin && x <= 910 + margin && z >= 18 - margin && z <= 355 + margin;
}

// 3 London Skyscrapers across City 1, City 2, and City 3
export interface LondonSkyscraperLocation {
  id: string;
  cityLabel: string;
  x: number;
  z: number;
  rotY: number;
  targetHeight: number;
}

export const LONDON_SKYSCRAPER_LOCATIONS: readonly LondonSkyscraperLocation[] = [
  { id: 'london1', cityLabel: 'City 1', x: -580, z: -140, rotY: 0.22, targetHeight: 118 },
  { id: 'london2', cityLabel: 'City 2', x: 460, z: -140, rotY: -0.65, targetHeight: 118 },
  { id: 'london3', cityLabel: 'City 3', x: 60, z: -720, rotY: 1.45, targetHeight: 118 },
];

export function isLondonSkyscraperBlock(x: number, z: number, margin = 22): boolean {
  return LONDON_SKYSCRAPER_LOCATIONS.some(
    (loc) => Math.abs(x - loc.x) < margin && Math.abs(z - loc.z) < margin,
  );
}

// ============================================================================
// EXISTING LANDMARKS: STATIONS, GARAGES, STADIUM, PLAYSTATION, RACE ARENA, VILLAGE, ISLAND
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
  { id: 'garage1', cityLabel: 'City 1 Garage', x: -200, z: 62, rotY: Math.PI },
  { id: 'garage2', cityLabel: 'City 2 Garage', x: 200, z: -62, rotY: 0 },
  { id: 'garage3', cityLabel: 'City 3 Garage', x: -290, z: -640, rotY: Math.PI / 2 },
  { id: 'garage4', cityLabel: 'State 4 Garage', x: 290, z: 640, rotY: -Math.PI / 2 },
];

export const PLAYSTATION_BOUNDS = {
  centerX: -460,
  centerZ: -140,
  minX: -495,
  maxX: -425,
  minZ: -175,
  maxZ: -105,
};

export const FOOTBALL_STADIUM_BOUNDS = {
  centerX: 350,
  centerZ: -780,
  minX: 262,
  maxX: 438,
  minZ: -873,
  maxZ: -687,
};

export const RACE_ARENA_BOUNDS = {
  centerX: 350,
  centerZ: 860,
  minX: 250,
  maxX: 450,
  minZ: 730,
  maxZ: 990,
};

export const RAINY_VILLAGE = {
  centerX: -1180,
  centerZ: 275,
  radius: 165,
};

export const BLUE_ISLAND = {
  oceanCenterX: 1520,
  oceanCenterZ: 0,
  oceanRadius: 360,
  islandCenterX: 1520,
  islandCenterZ: 0,
  islandRadius: 175,
  bridgeStartX: 890,
  bridgeEndX: 1345,
  bridgeZ: 0,
};

// ============================================================================
// 5 UPLOADED REAL-WORLD CIRCUITS & BIG OPEN EXPANSION ZONE (Zero Overlap)
// ============================================================================

export const SPA_1992_BOUNDS = {
  centerX: -1180,
  centerZ: -360,
  minX: -1570,
  maxX: -790,
  minZ: -750,
  maxZ: 30,
};

export const SUZUKA_BOUNDS = {
  centerX: 920,
  centerZ: -880,
  minX: 530,
  maxX: 1310,
  minZ: -1270,
  maxZ: -490,
};

export const NURBURGRING_BOUNDS = {
  centerX: -760,
  centerZ: -1220,
  minX: -1140,
  maxX: -380,
  minZ: -1600,
  maxZ: -840,
};

export const SHANGHAI_BOUNDS = {
  centerX: 960,
  centerZ: 920,
  minX: 570,
  maxX: 1350,
  minZ: 530,
  maxZ: 1310,
};

export const SPA_2022_BOUNDS = {
  centerX: -880,
  centerZ: 920,
  minX: -1280,
  maxX: -480,
  minZ: 520,
  maxZ: 1320,
};

export const EXPANSION_ZONE_BOUNDS = {
  centerX: 0,
  centerZ: -2220,
  minX: -550,
  maxX: 550,
  minZ: -2770,
  maxZ: -1670,
};

const UPLOADED_TRACK_ZONES = [
  SPA_1992_BOUNDS,
  SUZUKA_BOUNDS,
  NURBURGRING_BOUNDS,
  SHANGHAI_BOUNDS,
  SPA_2022_BOUNDS,
  EXPANSION_ZONE_BOUNDS,
];

interface TieRoadCorridor {
  cx: number;
  cz: number;
  w: number;
  d: number;
}

export const TIE_ROAD_CORRIDORS: readonly TieRoadCorridor[] = [
  // Grand Cross Expressways spanning all districts & circuits
  { cx: -320, cz: 0, w: 3200, d: HIGHWAY_WIDTH },
  { cx: 0, cz: -460, w: HIGHWAY_WIDTH, d: 4700 },
  // Spa 1992 tie-roads into City 1 & West Highway
  { cx: -840, cz: -200, w: 120, d: STREET_WIDTH },
  { cx: -1180, cz: 15, w: HIGHWAY_WIDTH, d: 60 },
  // Suzuka tie-roads into City 2 & East-North Highway
  { cx: 760, cz: -405, w: HIGHWAY_WIDTH, d: 185 },
  { cx: 265, cz: -880, w: 530, d: HIGHWAY_WIDTH },
  // Nürburgring tie-roads into North Highway & City 3
  { cx: -190, cz: -1220, w: 380, d: HIGHWAY_WIDTH },
  { cx: -760, cz: -795, w: HIGHWAY_WIDTH, d: 110 },
  // Shanghai tie-roads into State 4 & City 2
  { cx: 510, cz: 920, w: 140, d: HIGHWAY_WIDTH },
  { cx: 760, cz: 425, w: HIGHWAY_WIDTH, d: 215 },
  // Spa 2022 tie-roads into City 1 & State 4
  { cx: -360, cz: 920, w: 240, d: HIGHWAY_WIDTH },
  { cx: -640, cz: 420, w: HIGHWAY_WIDTH, d: 210 },
  // Expansion Zone direct feeder from North Highway
  { cx: 0, cz: -1345, w: HIGHWAY_WIDTH, d: 660 },
];

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'city1',
    label: 'City 1',
    position: new THREE.Vector3(-645, 42, 175),
    target: new THREE.Vector3(-700, 3, 0),
  },
  {
    id: 'spa1992',
    label: 'Spa 1992',
    position: new THREE.Vector3(-840, 82, -120),
    target: new THREE.Vector3(-1180, 4, -360),
  },
  {
    id: 'suzuka',
    label: 'Suzuka 2001',
    position: new THREE.Vector3(640, 82, -620),
    target: new THREE.Vector3(920, 4, -880),
  },
  {
    id: 'nurburgring',
    label: 'Nürburgring 2016',
    position: new THREE.Vector3(-480, 82, -960),
    target: new THREE.Vector3(-760, 4, -1220),
  },
  {
    id: 'shanghai',
    label: 'Shanghai 2018',
    position: new THREE.Vector3(660, 86, 650),
    target: new THREE.Vector3(960, 4, 920),
  },
  {
    id: 'spa2022',
    label: 'Spa 2022',
    position: new THREE.Vector3(-560, 86, 640),
    target: new THREE.Vector3(-880, 4, 920),
  },
  {
    id: 'expansion',
    label: 'Expansion Zone',
    position: new THREE.Vector3(240, 85, -1820),
    target: new THREE.Vector3(0, 3, -2220),
  },
  {
    id: 'seattle',
    label: 'Seattle Circuit',
    position: new THREE.Vector3(565, 38, 125),
    target: new THREE.Vector3(720, 4, 185),
  },
  {
    id: 'skyscrapers',
    label: 'London Towers',
    position: new THREE.Vector3(-510, 56, -72),
    target: new THREE.Vector3(-580, 38, -140),
  },
  {
    id: 'station',
    label: 'Filling Station',
    position: new THREE.Vector3(-240, 18, -10),
    target: new THREE.Vector3(-200, 4, -52),
  },
  {
    id: 'garage',
    label: 'Repair Garage',
    position: new THREE.Vector3(-240, 18, 22),
    target: new THREE.Vector3(-200, 4, 62),
  },
  {
    id: 'city2',
    label: 'City 2',
    position: new THREE.Vector3(540, 48, -195),
    target: new THREE.Vector3(640, 4, -80),
  },
  {
    id: 'city3',
    label: 'City 3',
    position: new THREE.Vector3(145, 50, -610),
    target: new THREE.Vector3(0, 4, -780),
  },
  {
    id: 'state4',
    label: 'State 4',
    position: new THREE.Vector3(-155, 50, 620),
    target: new THREE.Vector3(0, 4, 780),
  },
  {
    id: 'race',
    label: 'Race Arena',
    position: new THREE.Vector3(230, 52, 740),
    target: new THREE.Vector3(350, 3, 860),
  },
  {
    id: 'football',
    label: 'Football Stadium',
    position: new THREE.Vector3(250, 44, -670),
    target: new THREE.Vector3(350, 2, -780),
  },
  {
    id: 'island',
    label: 'Blue Island',
    position: new THREE.Vector3(1240, 45, 95),
    target: new THREE.Vector3(1520, 2, 0),
  },
  {
    id: 'village',
    label: 'Rainy Village',
    position: new THREE.Vector3(-1030, 34, 375),
    target: new THREE.Vector3(-1180, 2, 275),
  },
];

/**
 * Deterministic terrain heightfield:
 * - All 4 cities, 5 uploaded circuits, Seattle Circuit, Expansion Zone, stations,
 *   garages, stadium, race oval, village, and highways stay flat at y=0.
 * - Blue Island features coastal basin + sandy beach plateau.
 */
export function terrainHeightAt(x: number, z: number): number {
  const distOcean = Math.hypot(x - BLUE_ISLAND.oceanCenterX, z - BLUE_ISLAND.oceanCenterZ);
  if (distOcean < BLUE_ISLAND.oceanRadius) {
    const distIsland = Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ);
    if (distIsland < BLUE_ISLAND.islandRadius) {
      const shoreT = THREE.MathUtils.clamp((BLUE_ISLAND.islandRadius - distIsland) / 36, 0, 1);
      return THREE.MathUtils.lerp(-3.5, 2.2, shoreT);
    }
    const basinT = THREE.MathUtils.clamp((BLUE_ISLAND.oceanRadius - distOcean) / 68, 0, 1);
    return THREE.MathUtils.lerp(0, -8.5, basinT);
  }

  for (const b of UPLOADED_TRACK_ZONES) {
    if (x >= b.minX - 60 && x <= b.maxX + 60 && z >= b.minZ - 60 && z <= b.maxZ + 60) {
      return 0;
    }
  }

  for (const c of TIE_ROAD_CORRIDORS) {
    if (Math.abs(x - c.cx) <= c.w * 0.5 + 24 && Math.abs(z - c.cz) <= c.d * 0.5 + 24) {
      return 0;
    }
  }

  // Cities, stations, garages, stadium, race arena, village stay level at y=0
  if (
    (x >= -940 && x <= 940 && z >= -380 && z <= 380) ||
    (x >= -340 && x <= 480 && z >= -1080 && z <= -480) ||
    (x >= -340 && x <= 480 && z >= 480 && z <= 1080) ||
    Math.hypot(x - RAINY_VILLAGE.centerX, z - RAINY_VILLAGE.centerZ) < RAINY_VILLAGE.radius + 55
  ) {
    return 0;
  }

  const hills =
    Math.sin(x * 0.005) * Math.cos(z * 0.005) * 18 +
    Math.sin(x * 0.012 + 1.2) * Math.sin(z * 0.012) * 7 +
    12;

  return Math.max(0, hills * 0.42);
}

/**
 * Prevents natural countryside trees from spawning inside cities, roads, tracks,
 * expansion zone, or landmarks.
 */
export function isOnPavedSurface(x: number, z: number, margin = 0): boolean {
  for (const b of UPLOADED_TRACK_ZONES) {
    if (x >= b.minX - margin && x <= b.maxX + margin && z >= b.minZ - margin && z <= b.maxZ + margin) {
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

  // City footprints + Stadium + Race Arena + Village + Stations
  if (x >= -910 - margin && x <= 910 + margin && z >= -350 - margin && z <= 350 + margin) {
    if (Math.abs(x) > 360 || Math.abs(z) < 95) return true;
  }
  if (x >= -270 - margin && x <= 460 + margin && z >= -1050 - margin && z <= -510 + margin) {
    return true;
  }
  if (x >= -270 - margin && x <= 470 + margin && z >= 510 - margin && z <= 1050 + margin) {
    return true;
  }
  if (Math.hypot(x - RAINY_VILLAGE.centerX, z - RAINY_VILLAGE.centerZ) < RAINY_VILLAGE.radius + margin) {
    return true;
  }

  return false;
}

export function describeCameraContext(x: number, z: number): string {
  if (x >= SPA_1992_BOUNDS.minX && x <= SPA_1992_BOUNDS.maxX && z >= SPA_1992_BOUNDS.minZ && z <= SPA_1992_BOUNDS.maxZ) {
    return 'Spa-Francorchamps (1992)';
  }
  if (x >= SUZUKA_BOUNDS.minX && x <= SUZUKA_BOUNDS.maxX && z >= SUZUKA_BOUNDS.minZ && z <= SUZUKA_BOUNDS.maxZ) {
    return 'Suzuka Circuit (2001)';
  }
  if (x >= NURBURGRING_BOUNDS.minX && x <= NURBURGRING_BOUNDS.maxX && z >= NURBURGRING_BOUNDS.minZ && z <= NURBURGRING_BOUNDS.maxZ) {
    return 'Nürburgring GP (2016)';
  }
  if (x >= SHANGHAI_BOUNDS.minX && x <= SHANGHAI_BOUNDS.maxX && z >= SHANGHAI_BOUNDS.minZ && z <= SHANGHAI_BOUNDS.maxZ) {
    return 'Shanghai Circuit (2018)';
  }
  if (x >= SPA_2022_BOUNDS.minX && x <= SPA_2022_BOUNDS.maxX && z >= SPA_2022_BOUNDS.minZ && z <= SPA_2022_BOUNDS.maxZ) {
    return 'Spa-Francorchamps (2022)';
  }
  if (x >= EXPANSION_ZONE_BOUNDS.minX && x <= EXPANSION_ZONE_BOUNDS.maxX && z >= EXPANSION_ZONE_BOUNDS.minZ && z <= EXPANSION_ZONE_BOUNDS.maxZ) {
    return 'Expansion Zone';
  }
  if (Math.hypot(x - STATION_BOUNDS.centerX, z - STATION_BOUNDS.centerZ) < 85) {
    return 'Filling Station';
  }
  if (Math.hypot(x - STATION2_BOUNDS.centerX, z - STATION2_BOUNDS.centerZ) < 85) {
    return 'Filling Station';
  }
  for (const g of GARAGE_LOCATIONS) {
    if (Math.hypot(x - g.x, z - g.z) < 75) return g.cityLabel;
  }
  if (Math.hypot(x - PLAYSTATION_BOUNDS.centerX, z - PLAYSTATION_BOUNDS.centerZ) < 65) {
    return 'PlayStation Hub';
  }
  if (Math.hypot(x - FOOTBALL_STADIUM_BOUNDS.centerX, z - FOOTBALL_STADIUM_BOUNDS.centerZ) < 130) {
    return 'Football Stadium';
  }
  if (Math.hypot(x - RACE_ARENA_BOUNDS.centerX, z - RACE_ARENA_BOUNDS.centerZ) < 160) {
    return 'Race Arena';
  }
  if (isInClearedCity2Section(x, z, 20)) {
    return 'Seattle Circuit';
  }
  if (Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ) < 340) {
    return 'Blue Island';
  }
  if (Math.hypot(x - RAINY_VILLAGE.centerX, z - RAINY_VILLAGE.centerZ) < RAINY_VILLAGE.radius + 45) {
    return 'Rainy Village';
  }
  if (x < -340) return 'City 1';
  if (x > 340) return 'City 2';
  if (z < -420) return 'City 3';
  if (z > 420) return 'State 4';
  return 'Grand Highway';
}
