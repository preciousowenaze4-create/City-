import * as THREE from 'three';

export type WorldZoneId =
  | 'city1'
  | 'station'
  | 'city2'
  | 'seattle'
  | 'city3'
  | 'state4'
  | 'race'
  | 'football'
  | 'island'
  | 'village'
  | 'playstation';

export interface CameraPreset {
  id: WorldZoneId;
  label: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export const WORLD_HALF_EXTENT = 1800; // 3.6 km x 3.6 km expansive open world

export const HIGHWAY_WIDTH = 24;
export const STREET_WIDTH = 15;
export const SIDEWALK_WIDTH = 3.6;

// ============================================================================
// MAJOR CITY ROAD GRIDS (4 FULL CITIES / STATES)
// ============================================================================

// City 1 (Metro West & Central Garage #1) centered around (-700, 0)
export const CITY1_X_ROADS = [-940, -860, -780, -700, -620, -540, -460] as const;
export const CITY1_Z_ROADS = [-240, -160, -80, 0, 80, 160, 240] as const;

// City 2 (East Skyline & Garage #2) centered around (+700, 0)
export const CITY2_X_ROADS = [460, 540, 620, 700, 780, 860, 940] as const;
export const CITY2_Z_ROADS = [-240, -160, -80, 0, 80, 160, 240] as const;

// City 3 (Northside Heights, Football Stadium & Garage #3) centered around (0, -760)
export const CITY3_X_ROADS = [-240, -160, -80, 0, 80, 160, 240] as const;
export const CITY3_Z_ROADS = [-1000, -920, -840, -760, -680, -600, -520] as const;

// State 4 (South Ridge Industrial, Raid Circuit & Garage #4) centered around (0, +780)
export const STATE4_X_ROADS = [-240, -160, -80, 0, 80, 160, 240] as const;
export const STATE4_Z_ROADS = [540, 620, 700, 780, 860, 940, 1020] as const;

// ============================================================================
// SPECIAL DISTRICTS, GARAGES, STATIONS & LANDMARKS
// ============================================================================

// Main Highway 24/7 Filling Station Plaza (between City 1 and Central Overpass)
export const STATION_BOUNDS = {
  centerX: -220,
  centerZ: -52,
  minX: -270,
  maxX: -170,
  minZ: -86,
  maxZ: -18,
};

// State 4 / East Express Filling Station #2
export const STATION2_BOUNDS = {
  centerX: 220,
  centerZ: 52,
  minX: 170,
  maxX: 270,
  minZ: 18,
  maxZ: 86,
};

// Race & Drift Arena ("Raid Circuit") — South of Highway beside State 4
export const RACE_ARENA_BOUNDS = {
  centerX: 390,
  centerZ: 480,
  minX: 260,
  maxX: 520,
  minZ: 340,
  maxZ: 620,
};

// Full 3D Football Stadium (East side of City 3 North)
export const FOOTBALL_STADIUM_BOUNDS = {
  centerX: 390,
  centerZ: -760,
  minX: 300,
  maxX: 480,
  minZ: -855,
  maxZ: -665,
};

// PlayStation Gaming Lounge & Cyber Plaza (in City 1 Midtown)
export const PLAYSTATION_BOUNDS = {
  centerX: -580,
  centerZ: -120,
  w: 44,
  d: 44,
};

// Seattle Circuit 3D Track & Real Paved City District (placed in cleared South-East City 2 + adjacent plateau)
export const SEATTLE_CIRCUIT_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/gran_turismo_3_-_seattle_circuit.glb';

export const SEATTLE_CIRCUIT_BOUNDS = {
  minX: 562,
  maxX: 1546,
  minZ: 34,
  maxZ: 662,
  centerX: (562 + 1546) * 0.5,
  centerZ: (34 + 662) * 0.5,
};

/**
 * Cleared South-East section of City 2 (east of x = 548 avenue, south of z = 14 expressway)
 * where existing houses/curbs are removed so Seattle Circuit connects cleanly.
 */
export function isInClearedCity2Section(x: number, z: number, margin = 0): boolean {
  return x >= 548 - margin && x <= 1575 + margin && z >= 16 - margin && z <= 685 + margin;
}

// London Skyscraper Landmark (placed cleanly on 3 cleared residential blocks across City 1, City 2 & City 3)
export const LONDON_SKYSCRAPER_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/free_london_skyscraper.glb';

export interface SkyscraperSite {
  id: string;
  cityLabel: string;
  cx: number;
  cz: number;
  rotY: number;
}

export const LONDON_SKYSCRAPER_SITES: readonly SkyscraperSite[] = [
  {
    id: 'london_city1',
    cityLabel: 'City 1 Tower Plaza',
    cx: -580,
    cz: 120,
    rotY: 0.28,
  },
  {
    id: 'london_city2',
    cityLabel: 'City 2 Tower Plaza',
    cx: 500,
    cz: -40,
    rotY: Math.PI * 0.62,
  },
  {
    id: 'london_city3',
    cityLabel: 'City 3 Tower Plaza',
    cx: 120,
    cz: -640,
    rotY: -Math.PI * 0.72,
  },
];

export function isLondonSkyscraperBlock(x: number, z: number, margin = 0): boolean {
  const halfBlock = 32.5 + margin;
  return LONDON_SKYSCRAPER_SITES.some(
    (s) => Math.abs(x - s.cx) <= halfBlock && Math.abs(z - s.cz) <= halfBlock,
  );
}

// 4 Realistic Repair Garages (One inside each City / State)
export interface GarageLocation {
  id: string;
  cityLabel: string;
  x: number;
  z: number;
  rotY: number;
}

export const GARAGE_LOCATIONS: GarageLocation[] = [
  { id: 'garage1', cityLabel: 'City 1 Garage', x: -740, z: 120, rotY: 0 },
  { id: 'garage2', cityLabel: 'City 2 Garage', x: 660, z: -120, rotY: Math.PI },
  { id: 'garage3', cityLabel: 'City 3 Garage', x: -120, z: -720, rotY: Math.PI / 2 },
  { id: 'garage4', cityLabel: 'State 4 Garage', x: 120, z: 740, rotY: -Math.PI / 2 },
];

// Blue Island Coastal Basin & Tropical Island (Northeast Ocean Bay)
export const BLUE_ISLAND = {
  oceanCenterX: 1180,
  oceanCenterZ: -760,
  oceanRadius: 430,
  islandCenterX: 1180,
  islandCenterZ: -760,
  islandRadius: 195,
  bridgeStartX: 840,
  bridgeEndX: 1020,
  bridgeZ: -760,
};

// Rainy Season Village (Southwest Lush Valley)
export const RAINY_VILLAGE = {
  centerX: -940,
  centerZ: 740,
  radius: 260,
};

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'city1',
    label: 'City 1',
    position: new THREE.Vector3(-645, 38, 175),
    target: new THREE.Vector3(-740, 4, 100),
  },
  {
    id: 'station',
    label: 'Filling Station',
    position: new THREE.Vector3(-258, 18, -14),
    target: new THREE.Vector3(-220, 4, -52),
  },
  {
    id: 'city2',
    label: 'City 2',
    position: new THREE.Vector3(755, 42, -55),
    target: new THREE.Vector3(685, 5, -90),
  },
  {
    id: 'seattle',
    label: 'Seattle Circuit',
    position: new THREE.Vector3(515, 78, 225),
    target: new THREE.Vector3(960, 6, 330),
  },
  {
    id: 'city3',
    label: 'City 3',
    position: new THREE.Vector3(-42, 40, -640),
    target: new THREE.Vector3(-100, 4, -740),
  },
  {
    id: 'state4',
    label: 'State 4',
    position: new THREE.Vector3(50, 42, 860),
    target: new THREE.Vector3(105, 4, 760),
  },
  {
    id: 'race',
    label: 'Race Arena',
    position: new THREE.Vector3(270, 45, 480),
    target: new THREE.Vector3(390, 3, 480),
  },
  {
    id: 'football',
    label: 'Football Field',
    position: new THREE.Vector3(295, 42, -675),
    target: new THREE.Vector3(390, 2, -760),
  },
  {
    id: 'island',
    label: 'Blue Island',
    position: new THREE.Vector3(965, 38, -680),
    target: new THREE.Vector3(1180, 2, -760),
  },
  {
    id: 'village',
    label: 'Rainy Village',
    position: new THREE.Vector3(-840, 26, 820),
    target: new THREE.Vector3(-940, 3, 740),
  },
  {
    id: 'playstation',
    label: 'PlayStation Hub',
    position: new THREE.Vector3(-545, 16, -78),
    target: new THREE.Vector3(-580, 4, -120),
  },
];

/**
 * Deterministic 3.6km terrain heightfield:
 * - Urban grids, highways, race arena, football field, and village road stay flat at y=0
 * - Northeast ocean basin dips below y=-7 for deep blue water while Blue Island rises smoothly above water
 * - Outer countryside rises into dramatic rolling hills and valleys
 */
export function terrainHeightAt(x: number, z: number): number {
  // 1. Northeast Blue Island & Surrounding Ocean Basin
  const distOcean = Math.hypot(x - BLUE_ISLAND.oceanCenterX, z - BLUE_ISLAND.oceanCenterZ);
  if (distOcean < BLUE_ISLAND.oceanRadius) {
    // Keep causeway road corridor approach on the west slightly shallow
    const distIsland = Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ);
    if (distIsland < BLUE_ISLAND.islandRadius) {
      // Island rises cleanly above water (y = +1.8m flat center, sloping down into sandy shore)
      const shoreT = THREE.MathUtils.clamp((BLUE_ISLAND.islandRadius - distIsland) / 38, 0, 1);
      const interiorBump =
        Math.sin(x * 0.025) * Math.cos(z * 0.025) * 1.4 * Math.max(0, 1 - distIsland / 120);
      return THREE.MathUtils.lerp(-3.5, 2.2 + Math.max(0, interiorBump), shoreT);
    }
    const basinT = THREE.MathUtils.clamp(
      (BLUE_ISLAND.oceanRadius - distOcean) / 70,
      0,
      1,
    );
    return THREE.MathUtils.lerp(0, -8.5, basinT);
  }

  // 2. Keep all 4 cities, highway corridors, stations, stadium, race arena & village hub flat
  const inEWCorridor = Math.abs(x) <= 1650 && Math.abs(z) <= 270;
  const inNSCorridor = Math.abs(z) <= 1550 && Math.abs(x) <= 270;
  const inRace =
    x >= RACE_ARENA_BOUNDS.minX - 25 &&
    x <= RACE_ARENA_BOUNDS.maxX + 25 &&
    z >= RACE_ARENA_BOUNDS.minZ - 25 &&
    z <= RACE_ARENA_BOUNDS.maxZ + 25;
  const inFootball =
    x >= FOOTBALL_STADIUM_BOUNDS.minX - 25 &&
    x <= FOOTBALL_STADIUM_BOUNDS.maxX + 25 &&
    z >= FOOTBALL_STADIUM_BOUNDS.minZ - 25 &&
    z <= FOOTBALL_STADIUM_BOUNDS.maxZ + 25;
  const inVillage =
    Math.hypot(x - RAINY_VILLAGE.centerX, z - RAINY_VILLAGE.centerZ) < RAINY_VILLAGE.radius + 35;
  const inSeattle =
    x >= SEATTLE_CIRCUIT_BOUNDS.minX - 40 &&
    x <= SEATTLE_CIRCUIT_BOUNDS.maxX + 45 &&
    z >= SEATTLE_CIRCUIT_BOUNDS.minZ - 35 &&
    z <= SEATTLE_CIRCUIT_BOUNDS.maxZ + 45;

  if (inEWCorridor || inNSCorridor || inRace || inFootball || inVillage || inSeattle) {
    return 0;
  }

  // 3. Smooth rolling countryside hills outside urbanized zones
  const dxEW = Math.max(0, Math.abs(z) - 270);
  const dxNS = Math.max(0, Math.abs(x) - 270);
  const distGrid = Math.min(dxEW, dxNS);
  const dxSeattle = Math.max(
    0,
    x < SEATTLE_CIRCUIT_BOUNDS.minX - 40
      ? SEATTLE_CIRCUIT_BOUNDS.minX - 40 - x
      : x > SEATTLE_CIRCUIT_BOUNDS.maxX + 45
        ? x - (SEATTLE_CIRCUIT_BOUNDS.maxX + 45)
        : 0,
  );
  const dzSeattle = Math.max(
    0,
    z < SEATTLE_CIRCUIT_BOUNDS.minZ - 35
      ? SEATTLE_CIRCUIT_BOUNDS.minZ - 35 - z
      : z > SEATTLE_CIRCUIT_BOUNDS.maxZ + 45
        ? z - (SEATTLE_CIRCUIT_BOUNDS.maxZ + 45)
        : 0,
  );
  const distFromSeattle = Math.hypot(dxSeattle, dzSeattle);
  const distFromCore = Math.min(distGrid, distFromSeattle);
  const blend = THREE.MathUtils.clamp(distFromCore / 140, 0, 1);

  const hills =
    Math.sin(x * 0.0085) * Math.cos(z * 0.009) * 26 +
    Math.sin(x * 0.021 + 1.4) * Math.sin(z * 0.019) * 11 +
    22;

  return Math.max(0, hills * blend * blend);
}

/**
 * Checks whether (x, z) falls inside any road, sidewalk, garage, station, stadium, arena, or ocean water.
 */
export function isOnPavedSurface(x: number, z: number, margin = 0): boolean {
  // Blue Island ocean water (skip tree/house placement in deep water)
  const distOcean = Math.hypot(x - BLUE_ISLAND.oceanCenterX, z - BLUE_ISLAND.oceanCenterZ);
  const distIsland = Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ);
  if (distOcean < BLUE_ISLAND.oceanRadius && distIsland > BLUE_ISLAND.islandRadius - 18) {
    return true;
  }
  // Island ring road
  if (Math.abs(distIsland - 110) < 12 + margin) return true;
  if (
    z >= BLUE_ISLAND.bridgeZ - 14 - margin &&
    z <= BLUE_ISLAND.bridgeZ + 14 + margin &&
    x >= 250 &&
    x <= 1220
  ) {
    return true;
  }

  // Grand East-West Expressway (Z = 0)
  if (Math.abs(x) <= 1650 && Math.abs(z) <= HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH + margin) {
    return true;
  }
  // Grand North-South Expressway (X = 0)
  if (Math.abs(z) <= 1550 && Math.abs(x) <= HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH + margin) {
    return true;
  }

  // Filling Stations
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

  // Race Arena & Football Stadium
  for (const box of [RACE_ARENA_BOUNDS, FOOTBALL_STADIUM_BOUNDS]) {
    if (
      x >= box.minX - margin &&
      x <= box.maxX + margin &&
      z >= box.minZ - margin &&
      z <= box.maxZ + margin
    ) {
      return true;
    }
  }

  // 4 Garages
  for (const g of GARAGE_LOCATIONS) {
    if (Math.abs(x - g.x) <= 32 + margin && Math.abs(z - g.z) <= 32 + margin) {
      return true;
    }
  }

  // PlayStation Plaza
  if (
    Math.abs(x - PLAYSTATION_BOUNDS.centerX) <= 28 + margin &&
    Math.abs(z - PLAYSTATION_BOUNDS.centerZ) <= 28 + margin
  ) {
    return true;
  }

  // Seattle Circuit Zone (prevent trees/rocks/bushes from spawning inside circuit)
  if (isInClearedCity2Section(x, z, margin + 8)) {
    return true;
  }

  // City Grid Roads
  const roadHalf = STREET_WIDTH * 0.5 + SIDEWALK_WIDTH + margin;
  const grids: Array<{ xr: readonly number[]; zr: readonly number[] }> = [
    { xr: CITY1_X_ROADS, zr: CITY1_Z_ROADS },
    { xr: CITY2_X_ROADS, zr: CITY2_Z_ROADS },
    { xr: CITY3_X_ROADS, zr: CITY3_Z_ROADS },
    { xr: STATE4_X_ROADS, zr: STATE4_Z_ROADS },
  ];

  for (const g of grids) {
    const minX = g.xr[0] - roadHalf;
    const maxX = g.xr[g.xr.length - 1] + roadHalf;
    const minZ = g.zr[0] - roadHalf;
    const maxZ = g.zr[g.zr.length - 1] + roadHalf;
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
      for (const rx of g.xr) if (Math.abs(x - rx) <= roadHalf) return true;
      for (const rz of g.zr) if (Math.abs(z - rz) <= roadHalf) return true;
    }
  }

  // Rainy Village connecting road from City 1 south (-700, 240 -> -940, 740)
  if (x <= -600 && x >= -1180 && z >= 220 && z <= 960) {
    if (Math.abs(z - RAINY_VILLAGE.centerZ) <= 12 + margin) return true;
    if (Math.abs(x - RAINY_VILLAGE.centerX) <= 12 + margin) return true;
  }

  return false;
}

export function describeCameraContext(x: number, z: number): string {
  if (Math.hypot(x - STATION_BOUNDS.centerX, z - STATION_BOUNDS.centerZ) < 110) {
    return 'Filling Station';
  }
  if (Math.hypot(x - STATION2_BOUNDS.centerX, z - STATION2_BOUNDS.centerZ) < 110) {
    return 'Filling Station';
  }
  if (Math.hypot(x - PLAYSTATION_BOUNDS.centerX, z - PLAYSTATION_BOUNDS.centerZ) < 85) {
    return 'PlayStation Hub';
  }
  for (const g of GARAGE_LOCATIONS) {
    if (Math.hypot(x - g.x, z - g.z) < 80) return g.cityLabel;
  }
  if (Math.hypot(x - FOOTBALL_STADIUM_BOUNDS.centerX, z - FOOTBALL_STADIUM_BOUNDS.centerZ) < 150) {
    return 'Football Stadium';
  }
  if (Math.hypot(x - RACE_ARENA_BOUNDS.centerX, z - RACE_ARENA_BOUNDS.centerZ) < 180) {
    return 'Race Arena';
  }
  if (
    x >= SEATTLE_CIRCUIT_BOUNDS.minX - 25 &&
    x <= SEATTLE_CIRCUIT_BOUNDS.maxX + 25 &&
    z >= SEATTLE_CIRCUIT_BOUNDS.minZ - 25 &&
    z <= SEATTLE_CIRCUIT_BOUNDS.maxZ + 25
  ) {
    return 'Seattle Circuit';
  }
  if (Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ) < 350) {
    return 'Blue Island';
  }
  if (Math.hypot(x - RAINY_VILLAGE.centerX, z - RAINY_VILLAGE.centerZ) < 290) {
    return 'Rainy Village';
  }
  if (x < -380 && Math.abs(z) < 340) return 'City 1';
  if (x > 380 && Math.abs(z) < 340) return 'City 2';
  if (z < -420) return 'City 3';
  if (z > 420) return 'State 4';
  return 'Grand Highway';
}
