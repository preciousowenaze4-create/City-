import * as THREE from 'three';

export type WorldZoneId =
  | 'vespucci'
  | 'burgerpiz'
  | 'diner'
  | 'tacos'
  | 'trailer_park'
  | 'laundry'
  | 'laundry_copy'
  | 'laundry_props'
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
  | 'playstation'
  | 'vinewood';

export interface CameraPreset {
  id: WorldZoneId;
  label: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
}

// Massive 5.6 km x 5.6 km San Andreas Coastal Island surrounded by Pacific Ocean
export const WORLD_HALF_EXTENT = 2800;

export const HIGHWAY_WIDTH = 24;
export const STREET_WIDTH = 16;
export const SIDEWALK_WIDTH = 4.2;

// ============================================================================
// MAJOR CITY ROAD GRIDS (4 FULL CITIES / STATES)
// ============================================================================

// City 1 (Vespucci West & Central Garage #1) centered around (-700, 0)
export const CITY1_X_ROADS = [-940, -860, -780, -700, -620, -540, -460] as const;
export const CITY1_Z_ROADS = [-240, -160, -80, 0, 80, 160, 240] as const;

// City 2 (Downtown East & Garage #2) centered around (+700, 0)
export const CITY2_X_ROADS = [460, 540, 620, 700, 780, 860, 940] as const;
export const CITY2_Z_ROADS = [-240, -160, -80, 0, 80, 160, 240] as const;

// City 3 (Northside Heights, Football Stadium & Garage #3) centered around (0, -760)
export const CITY3_X_ROADS = [-240, -160, -80, 0, 80, 160, 240] as const;
export const CITY3_Z_ROADS = [-1000, -920, -840, -760, -680, -600, -520] as const;

// State 4 (South Ridge Industrial, Raid Circuit & Garage #4) centered around (0, +780)
export const STATE4_X_ROADS = [-240, -160, -80, 0, 80, 160, 240] as const;
export const STATE4_Z_ROADS = [540, 620, 700, 780, 860, 940, 1020] as const;

// ============================================================================
// SWEEPING CURVED LOS SANTOS BOULEVARDS & COASTAL FREEWAY LOOPS
// ============================================================================

// Vespucci / Del Perro Curved Coastal Boulevard (sweeping curves + beach townhouses)
export const VESPUCCI_BOULEVARD_POINTS: ReadonlyArray<[number, number]> = [
  [-940, -240],
  [-1160, -340],
  [-1390, -220],
  [-1460, 0],
  [-1410, 240],
  [-1260, 440],
  [-1020, 490],
  [-760, 390],
  [-580, 260],
  [-460, 240],
];

// La Puerta Curved Inner Freeway Beltway (sweeping S-curves + concrete retaining walls)
export const LA_PUERTA_LOOP_POINTS: ReadonlyArray<[number, number]> = [
  [-360, -140],
  [-220, -330],
  [0, -390],
  [240, -340],
  [370, -160],
  [380, 120],
  [260, 340],
  [0, 390],
  [-250, 330],
  [-360, 140],
];

// Vinewood Hills Scenic Curved Parkway (North / Northwest rolling foothills)
export const VINEWOOD_PARKWAY_POINTS: ReadonlyArray<[number, number]> = [
  [-940, -240],
  [-1060, -520],
  [-960, -820],
  [-680, -1060],
  [-340, -1180],
  [0, -1120],
  [340, -1140],
  [660, -980],
  [820, -680],
  [780, -360],
  [700, -240],
];

// Southern San Andreas Coastal Highway (connects Rainy Village -> South Harbor -> East Coast)
export const SOUTH_COAST_HIGHWAY_POINTS: ReadonlyArray<[number, number]> = [
  [-1260, 440],
  [-1360, 740],
  [-1220, 1060],
  [-860, 1260],
  [-420, 1320],
  [0, 1240],
  [440, 1260],
  [840, 1080],
  [1120, 780],
  [1240, 440],
];

export interface CurvedRoadSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
}

function sampleCurvePoints(
  pts: ReadonlyArray<[number, number]>,
  closed: boolean,
  segments: number,
): CurvedRoadSample[] {
  const vecs = pts.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(vecs, closed, 'catmullrom', 0.5);
  const out: CurvedRoadSample[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    out.push({ x: p.x, z: p.z, tx: tan.x, tz: tan.z });
  }
  return out;
}

export const VESPUCCI_CURVE_SAMPLES = sampleCurvePoints(VESPUCCI_BOULEVARD_POINTS, false, 140);
export const LA_PUERTA_CURVE_SAMPLES = sampleCurvePoints(LA_PUERTA_LOOP_POINTS, true, 140);
export const VINEWOOD_CURVE_SAMPLES = sampleCurvePoints(VINEWOOD_PARKWAY_POINTS, false, 140);
export const SOUTH_COAST_CURVE_SAMPLES = sampleCurvePoints(SOUTH_COAST_HIGHWAY_POINTS, false, 140);

export const ALL_CURVED_ROADS = [
  { id: 'vespucci', width: 17, sidewalk: 4.4, samples: VESPUCCI_CURVE_SAMPLES, hasRedCurb: true, hasMedian: true },
  { id: 'lapuerta', width: 20, sidewalk: 3.6, samples: LA_PUERTA_CURVE_SAMPLES, hasRedCurb: false, hasMedian: true },
  { id: 'vinewood', width: 15, sidewalk: 3.4, samples: VINEWOOD_CURVE_SAMPLES, hasRedCurb: true, hasMedian: false },
  { id: 'southcoast', width: 18, sidewalk: 3.8, samples: SOUTH_COAST_CURVE_SAMPLES, hasRedCurb: false, hasMedian: true },
] as const;

export function distanceToCurveSamples(
  x: number,
  z: number,
  samples: readonly CurvedRoadSample[],
): number {
  let minD2 = Infinity;
  for (let i = 0; i < samples.length; i++) {
    const dx = x - samples[i].x;
    const dz = z - samples[i].z;
    const d2 = dx * dx + dz * dz;
    if (d2 < minD2) minD2 = d2;
  }
  return Math.sqrt(minD2);
}

// ============================================================================
// SPECIAL DISTRICTS, GARAGES, STATIONS & LANDMARKS
// ============================================================================

export const STATION_BOUNDS = {
  centerX: -220,
  centerZ: -52,
  minX: -270,
  maxX: -170,
  minZ: -86,
  maxZ: -18,
};

export const STATION2_BOUNDS = {
  centerX: 220,
  centerZ: 52,
  minX: 170,
  maxX: 270,
  minZ: 18,
  maxZ: 86,
};

export const RACE_ARENA_BOUNDS = {
  centerX: 390,
  centerZ: 480,
  minX: 260,
  maxX: 520,
  minZ: 340,
  maxZ: 620,
};

export const FOOTBALL_STADIUM_BOUNDS = {
  centerX: 390,
  centerZ: -760,
  minX: 300,
  maxX: 480,
  minZ: -855,
  maxZ: -665,
};

export const PLAYSTATION_BOUNDS = {
  centerX: -580,
  centerZ: -120,
  w: 44,
  d: 44,
};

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

export function isInClearedCity2Section(x: number, z: number, margin = 0): boolean {
  return x >= 548 - margin && x <= 1575 + margin && z >= 16 - margin && z <= 685 + margin;
}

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

// ============================================================================
// USER-UPLOADED SUPABASE GLB NEIGHBORHOOD DISTRICTS (7 REAL-TIME DISTRICTS)
// & RESERVED OPEN DEVELOPMENT LOTS FOR FUTURE UPLOADS
// ============================================================================

export interface CustomDistrictSpec {
  id: WorldZoneId;
  label: string;
  url: string;
  dedupeKey: string;
  centerX: number;
  centerY: number;
  centerZ: number;
  rotY: number;
  scale: number;
  clearMinX: number;
  clearMaxX: number;
  clearMinZ: number;
  clearMaxZ: number;
  pinColor: string;
}

export const CUSTOM_DISTRICTS: readonly CustomDistrictSpec[] = [
  {
    id: 'burgerpiz',
    label: 'Burger & Pizza Plaza',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/burgerpiz.glb',
    dedupeKey: 'burgerpiz',
    centerX: -560,
    centerY: 0.46,
    centerZ: -620,
    rotY: 0,
    scale: 1.12,
    clearMinX: -825,
    clearMaxX: -345,
    clearMinZ: -770,
    clearMaxZ: -445,
    pinColor: '#f97316',
  },
  {
    id: 'diner',
    label: 'Route 66 Diner',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/diner.glb',
    dedupeKey: 'diner',
    centerX: -860,
    centerY: 0.56,
    centerZ: -160,
    rotY: 0,
    scale: 1.48,
    clearMinX: -948,
    clearMaxX: -772,
    clearMinZ: -248,
    clearMaxZ: -72,
    pinColor: '#ef4444',
  },
  {
    id: 'laundry_copy',
    label: 'State 4 Laundromat',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/laundry%20(1).glb',
    dedupeKey: 'laundry_main',
    centerX: -215,
    centerY: 0.46,
    centerZ: 675,
    rotY: 0,
    scale: 1.0,
    clearMinX: -315,
    clearMaxX: 25,
    clearMinZ: 540,
    clearMaxZ: 790,
    pinColor: '#38bdf8',
  },
  {
    id: 'laundry',
    label: 'City 2 Laundromat',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/laundry.glb',
    dedupeKey: 'laundry_main',
    centerX: 850,
    centerY: 0.46,
    centerZ: -135,
    rotY: 0,
    scale: 1.0,
    clearMinX: 700,
    clearMaxX: 1090,
    clearMinZ: -270,
    clearMaxZ: -15,
    pinColor: '#0ea5e9',
  },
  {
    id: 'laundry_props',
    label: 'Westside Laundry & Props',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/laundry_props.glb',
    dedupeKey: 'laundry_props',
    centerX: -848,
    centerY: 0.46,
    centerZ: 165,
    rotY: 0,
    scale: 1.25,
    clearMinX: -950,
    clearMaxX: -775,
    clearMinZ: 75,
    clearMaxZ: 248,
    pinColor: '#06b6d4',
  },
  {
    id: 'tacos',
    label: 'Taco Crossroads',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/tacos.glb',
    dedupeKey: 'tacos',
    centerX: 128,
    centerY: 0.46,
    centerZ: 912,
    rotY: 0,
    scale: 1.12,
    clearMinX: 10,
    clearMaxX: 280,
    clearMinZ: 775,
    clearMaxZ: 1038,
    pinColor: '#eab308',
  },
  {
    id: 'trailer_park',
    label: 'San Andreas Trailer Park',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/trailer_park.glb',
    dedupeKey: 'trailer_park',
    centerX: -500,
    centerY: 1.05,
    centerZ: 560,
    rotY: 0,
    scale: 1.32,
    clearMinX: -585,
    clearMaxX: -400,
    clearMinZ: 465,
    clearMaxZ: 705,
    pinColor: '#22c55e',
  },
];

// Clean open lots where old procedural houses were cleared to leave room for future uploads
export const RESERVED_OPEN_LOTS: ReadonlyArray<{
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}> = [
  { id: 'open_city2_nw', label: 'Open City 2 Lot', minX: 460, maxX: 620, minZ: -240, maxZ: -80 },
  { id: 'open_city3_ne', label: 'Open City 3 Lot', minX: 0, maxX: 240, minZ: -1000, maxZ: -840 },
  { id: 'open_state4_sw', label: 'Open State 4 Lot', minX: -240, maxX: 0, minZ: 860, maxZ: 1020 },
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

export function isInClearedHouseZone(x: number, z: number, margin = 0): boolean {
  if (isInCustomDistrict(x, z, margin)) return true;
  for (let i = 0; i < RESERVED_OPEN_LOTS.length; i++) {
    const lot = RESERVED_OPEN_LOTS[i];
    if (
      x >= lot.minX - margin &&
      x <= lot.maxX + margin &&
      z >= lot.minZ - margin &&
      z <= lot.maxZ + margin
    ) {
      return true;
    }
  }
  return false;
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'vespucci',
    label: 'Vespucci Coast',
    position: new THREE.Vector3(-1355, 16, 285),
    target: new THREE.Vector3(-1435, 6, 85),
  },
  {
    id: 'burgerpiz',
    label: 'Burger & Pizza',
    position: new THREE.Vector3(-485, 34, -505),
    target: new THREE.Vector3(-560, 4, -610),
  },
  {
    id: 'diner',
    label: 'Route 66 Diner',
    position: new THREE.Vector3(-810, 24, -85),
    target: new THREE.Vector3(-860, 4, -162),
  },
  {
    id: 'tacos',
    label: 'Taco Crossroads',
    position: new THREE.Vector3(45, 28, 840),
    target: new THREE.Vector3(128, 3, 912),
  },
  {
    id: 'trailer_park',
    label: 'Trailer Park',
    position: new THREE.Vector3(-410, 32, 650),
    target: new THREE.Vector3(-480, 4, 575),
  },
  {
    id: 'laundry',
    label: 'City 2 Laundry',
    position: new THREE.Vector3(775, 28, -65),
    target: new THREE.Vector3(850, 4, -155),
  },
  {
    id: 'laundry_copy',
    label: 'State 4 Laundry',
    position: new THREE.Vector3(-285, 28, 745),
    target: new THREE.Vector3(-210, 4, 655),
  },
  {
    id: 'laundry_props',
    label: 'Laundry Plaza',
    position: new THREE.Vector3(-795, 24, 225),
    target: new THREE.Vector3(-848, 3, 165),
  },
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
    id: 'vinewood',
    label: 'Vinewood Hills',
    position: new THREE.Vector3(-560, 62, -930),
    target: new THREE.Vector3(-340, 14, -1140),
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
 * Organic San Andreas coastal landmass radius (meters from center).
 * Outside this perimeter lies sandy beach sloping into the surrounding Pacific Ocean.
 */
export function sanAndreasCoastRadius(x: number, z: number): number {
  const ang = Math.atan2(z, x);
  return (
    1840 +
    Math.sin(ang * 3 + 0.5) * 140 +
    Math.cos(ang * 5 - 1.1) * 85 +
    Math.sin(ang * 2 + 2.2) * 110
  );
}

/**
 * Deterministic 5.6km San Andreas Island terrain heightfield:
 * - Outer Pacific Ocean drops to y = -12m around the entire island perimeter
 * - Sandy beaches ring the San Andreas coastline & Blue Island
 * - Cities, curved coastal boulevards, highways, Seattle Circuit, stations, stadium & race arena stay flat
 * - Northern & Western Vinewood / Chiliad ridges rise into golden California hills
 */
export function terrainHeightAt(x: number, z: number): number {
  // 1. Northeast Blue Island & Surrounding Ocean Basin
  const distOcean = Math.hypot(x - BLUE_ISLAND.oceanCenterX, z - BLUE_ISLAND.oceanCenterZ);
  if (distOcean < BLUE_ISLAND.oceanRadius) {
    const distIsland = Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ);
    if (distIsland < BLUE_ISLAND.islandRadius) {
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

  // 2. Outer Pacific Ocean surrounding the entire San Andreas Island
  const radial = Math.hypot(x, z);
  const coastR = sanAndreasCoastRadius(x, z);
  if (radial > coastR - 60) {
    // Keep east-west / north-south highway end piers slightly elevated until near coast edge
    const coastDepth = THREE.MathUtils.clamp((radial - (coastR - 60)) / 180, 0, 1);
    return THREE.MathUtils.lerp(0, -12.5, coastDepth);
  }

  // 3. Keep all 4 cities, highway corridors, stations, stadium, race arena, village & Seattle Circuit flat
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

  if (
    inEWCorridor ||
    inNSCorridor ||
    inRace ||
    inFootball ||
    inVillage ||
    inSeattle ||
    isInCustomDistrict(x, z, 36)
  ) {
    return 0;
  }

  // Keep connecting tar road corridors to Burger & Pizza Plaza and Trailer Park flat
  if (
    (x >= -565 && x <= -515 && z >= -640 && z <= -220) ||
    (x >= -560 && x <= -220 && z >= -625 && z <= -575) ||
    (x >= -565 && x <= -220 && z >= 520 && z <= 585) ||
    (x >= -565 && x <= -515 && z >= 220 && z <= 585)
  ) {
    return 0;
  }

  // Flatten terrain smoothly beneath all curved Los Santos boulevards & coastal highways
  let minCurveDist = Infinity;
  for (const cr of ALL_CURVED_ROADS) {
    const d = distanceToCurveSamples(x, z, cr.samples);
    if (d < minCurveDist) minCurveDist = d;
  }
  if (minCurveDist < 34) {
    return 0;
  }

  // 4. Dramatic San Andreas / Vinewood Foothills (flattening near coast & roads)
  const dxEW = Math.max(0, Math.abs(z) - 270);
  const dxNS = Math.max(0, Math.abs(x) - 270);
  const distGrid = Math.min(dxEW, dxNS);
  const distFromCurve = Math.max(0, minCurveDist - 34);
  const distFromCore = Math.min(distGrid, distFromCurve);
  const blend = THREE.MathUtils.clamp(distFromCore / 130, 0, 1);

  // Coastline taper so hills drop cleanly toward golden beaches
  const coastTaper = THREE.MathUtils.clamp((coastR - 70 - radial) / 220, 0, 1);

  const northBias = z < -250 ? 1.45 : 0.9;
  const hills =
    (Math.sin(x * 0.0055) * Math.cos(z * 0.0062) * 34 +
      Math.sin(x * 0.014 + 1.4) * Math.sin(z * 0.013) * 16 +
      32) *
    northBias;

  return Math.max(0, hills * blend * blend * coastTaper);
}

/**
 * Checks whether (x, z) falls inside any road, curved boulevard, sidewalk, garage, station, stadium, arena, or ocean water.
 */
export function isOnPavedSurface(x: number, z: number, margin = 0): boolean {
  // Outer Pacific Ocean surrounding San Andreas Island
  const radial = Math.hypot(x, z);
  const coastR = sanAndreasCoastRadius(x, z);
  if (radial > coastR - 62 - margin) {
    return true;
  }

  // Blue Island ocean water
  const distOcean = Math.hypot(x - BLUE_ISLAND.oceanCenterX, z - BLUE_ISLAND.oceanCenterZ);
  const distIsland = Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ);
  if (distOcean < BLUE_ISLAND.oceanRadius && distIsland > BLUE_ISLAND.islandRadius - 18) {
    return true;
  }
  if (Math.abs(distIsland - 110) < 12 + margin) return true;
  if (
    z >= BLUE_ISLAND.bridgeZ - 14 - margin &&
    z <= BLUE_ISLAND.bridgeZ + 14 + margin &&
    x >= 250 &&
    x <= 1220
  ) {
    return true;
  }

  // Curved Los Santos Boulevards & Highways
  for (const cr of ALL_CURVED_ROADS) {
    const roadHalf = cr.width * 0.5 + cr.sidewalk + margin;
    if (distanceToCurveSamples(x, z, cr.samples) <= roadHalf) {
      return true;
    }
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

  // Seattle Circuit Zone
  if (isInClearedCity2Section(x, z, margin + 8)) {
    return true;
  }

  // User-uploaded 7 Custom District Zones & Connecting Tar Road Spurs
  if (isInCustomDistrict(x, z, margin + 6)) {
    return true;
  }
  if (
    (Math.abs(x - -540) <= 13 + margin && z >= -620 && z <= -240) ||
    (Math.abs(z - -600) <= 13 + margin && x >= -560 && x <= -240) ||
    (Math.abs(z - 540) <= 13 + margin && x >= -500 && x <= -240) ||
    (Math.abs(x - -540) <= 13 + margin && z >= 240 && z <= 560)
  ) {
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

  // Rainy Village connecting road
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
  for (let i = 0; i < CUSTOM_DISTRICTS.length; i++) {
    const d = CUSTOM_DISTRICTS[i];
    if (
      x >= d.clearMinX &&
      x <= d.clearMaxX &&
      z >= d.clearMinZ &&
      z <= d.clearMaxZ
    ) {
      return d.label;
    }
  }
  if (x < -1020 && Math.abs(z) < 550) return 'Vespucci Coast';
  if (z < -950 && x < 200) return 'Vinewood Hills';
  if (x < -380 && Math.abs(z) < 340) return 'City 1';
  if (x > 380 && Math.abs(z) < 340) return 'City 2';
  if (z < -420) return 'City 3';
  if (z > 420) return 'State 4';
  return 'La Puerta Freeway';
}
