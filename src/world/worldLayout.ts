import * as THREE from 'three';

export type WorldZoneId =
  | 'diner'
  | 'vespucci'
  | 'san_francisco'
  | 'asian_city'
  | 'beautiful_city'
  | 'city_scene'
  | 'city_building_c2'
  | 'city_building_c3'
  | 'city_building_s4'
  | 'art_gallery'
  | 'cider_house'
  | 'american_intersection'
  | 'american_road_1'
  | 'american_road_2'
  | 'forest_road_1'
  | 'forest_road_2'
  | 'forest_road_3'
  | 'burgerpiz'
  | 'tacos'
  | 'trailer_park'
  | 'laundry'
  | 'laundry_copy'
  | 'laundry_props'
  | 'nfs_garage'
  | 'cobalt_loft'
  | 'free_london_skyscraper'
  | 'loft_interior'
  | 'courtyard_house'
  | 'industrial_study'
  | 'maple_lantern'
  | 'hongkong'
  | 'new_york_city'
  | 'london_city'
  | 'city1'
  | 'station'
  | 'city2'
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
// MAJOR CITY ROAD GRIDS (CORE CITIES + NEW EXPANDED METROS)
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
// SWEEPING CURVED GTA / CPM LOS SANTOS BOULEVARDS & COASTAL FREEWAY LOOPS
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

// Vinewood Hills Scenic Curved Parkway (North / Northwest rolling foothills -> Chinatown & San Francisco)
export const VINEWOOD_PARKWAY_POINTS: ReadonlyArray<[number, number]> = [
  [-940, -240],
  [-1060, -520],
  [-960, -720],
  [-680, -1060],
  [-340, -1180],
  [0, -1120],
  [340, -1140],
  [660, -980],
  [820, -680],
  [780, -360],
  [700, -240],
];

// Northwest Bayfront Highway (connects Chinatown -> San Francisco Bay -> Vespucci West)
export const BAYFRONT_PARKWAY_POINTS: ReadonlyArray<[number, number]> = [
  [-960, -720],
  [-1140, -920],
  [-1320, -980],
  [-1640, -880],
  [-1660, -560],
  [-1460, -340],
  [-1160, -340],
];

// Southern & Eastern San Andreas Coastal Highway (Forest Parkway -> Harbor -> American Crossroads -> Emerald Metro -> City 2)
export const SOUTH_COAST_HIGHWAY_POINTS: ReadonlyArray<[number, number]> = [
  [-1260, 440],
  [-1360, 740],
  [-1220, 1080],
  [-860, 1220],
  [-420, 1290],
  [0, 1240],
  [440, 1220],
  [840, 1020],
  [1080, 760],
  [1240, 400],
  [1200, 120],
  [940, 0],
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
export const BAYFRONT_CURVE_SAMPLES = sampleCurvePoints(BAYFRONT_PARKWAY_POINTS, false, 120);
export const SOUTH_COAST_CURVE_SAMPLES = sampleCurvePoints(SOUTH_COAST_HIGHWAY_POINTS, false, 160);

export const ALL_CURVED_ROADS = [
  { id: 'vespucci', width: 17, sidewalk: 4.4, samples: VESPUCCI_CURVE_SAMPLES, hasRedCurb: true, hasMedian: true },
  { id: 'lapuerta', width: 20, sidewalk: 3.6, samples: LA_PUERTA_CURVE_SAMPLES, hasRedCurb: false, hasMedian: true },
  { id: 'vinewood', width: 15, sidewalk: 3.4, samples: VINEWOOD_CURVE_SAMPLES, hasRedCurb: true, hasMedian: false },
  { id: 'bayfront', width: 17, sidewalk: 4.0, samples: BAYFRONT_CURVE_SAMPLES, hasRedCurb: true, hasMedian: true },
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
  oceanCenterX: 1280,
  oceanCenterZ: -780,
  oceanRadius: 420,
  islandCenterX: 1280,
  islandCenterZ: -780,
  islandRadius: 195,
  bridgeStartX: 940,
  bridgeEndX: 1120,
  bridgeZ: -780,
};

// Rainy Season Village (Southwest Lush Valley)
export const RAINY_VILLAGE = {
  centerX: -940,
  centerZ: 740,
  radius: 260,
};

// ============================================================================
// ALL 32 REAL-TIME SUPABASE GLB CITIES, HIGHWAYS, PLAZAS & REPEATED SEGMENTS
// ============================================================================

export type CenterMode = 'none' | 'bboxMinY' | 'bboxZeroY' | 'sfCore' | 'londonCore';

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
  centerMode: CenterMode;
  groundY?: number;
  clearMinX: number;
  clearMaxX: number;
  clearMinZ: number;
  clearMaxZ: number;
  pinColor: string;
}

export const CUSTOM_DISTRICTS: readonly CustomDistrictSpec[] = [
  // --- ORIGINAL 7 SUPABASE NEIGHBORHOODS ---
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
    centerMode: 'none',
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
    centerMode: 'none',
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
    centerMode: 'none',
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
    centerMode: 'none',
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
    centerMode: 'none',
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
    centerMode: 'none',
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
    centerMode: 'none',
    clearMinX: -585,
    clearMaxX: -400,
    clearMinZ: 465,
    clearMaxZ: 705,
    pinColor: '#22c55e',
  },

  // --- NEW CITY234 SUPABASE CITIES, HIGHWAYS, TOWERS & PLAZAS ---
  {
    id: 'san_francisco',
    label: 'City 5: San Francisco',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/car_driving_simulator_sf_-_san_francisco.glb',
    dedupeKey: 'san_francisco',
    centerX: -1460,
    centerY: 0.28,
    centerZ: -1280,
    rotY: 0,
    scale: 0.5,
    centerMode: 'sfCore',
    groundY: 42.0,
    clearMinX: -1780,
    clearMaxX: -1150,
    clearMinZ: -1580,
    clearMaxZ: -970,
    pinColor: '#f43f5e',
  },
  {
    id: 'asian_city',
    label: 'City 6: Neon Asian City',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/asian_city_scene_42MB.glb',
    dedupeKey: 'asian_city',
    centerX: -970,
    centerY: 0.24,
    centerZ: -855,
    rotY: 0.14,
    scale: 8.6,
    centerMode: 'bboxZeroY',
    groundY: 0,
    clearMinX: -1075,
    clearMaxX: -865,
    clearMinZ: -935,
    clearMaxZ: -775,
    pinColor: '#ec4899',
  },
  {
    id: 'beautiful_city',
    label: 'City 7: Emerald Metro',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/beautiful_city.glb',
    dedupeKey: 'beautiful_city',
    centerX: 1240,
    centerY: 0.24,
    centerZ: 260,
    rotY: -Math.PI / 2,
    scale: 9.2,
    centerMode: 'bboxMinY',
    clearMinX: 1140,
    clearMaxX: 1340,
    clearMinZ: 155,
    clearMaxZ: 365,
    pinColor: '#10b981',
  },
  {
    id: 'city_scene',
    label: 'City 8: Downtown Metro',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/city_scene.glb',
    dedupeKey: 'city_scene',
    centerX: 785,
    centerY: 0.24,
    centerZ: 135,
    rotY: 0,
    scale: 1.08,
    centerMode: 'bboxMinY',
    clearMinX: 700,
    clearMaxX: 870,
    clearMinZ: 45,
    clearMaxZ: 225,
    pinColor: '#6366f1',
  },
  {
    id: 'city_building_c2',
    label: 'City 2 Skyline Tower',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/city_building.glb',
    dedupeKey: 'city_building',
    centerX: 590,
    centerY: 0.26,
    centerZ: 120,
    rotY: 0,
    scale: 0.34,
    centerMode: 'bboxMinY',
    clearMinX: 535,
    clearMaxX: 645,
    clearMinZ: 60,
    clearMaxZ: 180,
    pinColor: '#8b5cf6',
  },
  {
    id: 'city_building_c3',
    label: 'City 3 Skyline Tower',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/city_building.glb',
    dedupeKey: 'city_building',
    centerX: -195,
    centerY: 0.26,
    centerZ: -585,
    rotY: Math.PI / 2,
    scale: 0.32,
    centerMode: 'bboxMinY',
    clearMinX: -245,
    clearMaxX: -145,
    clearMinZ: -640,
    clearMaxZ: -530,
    pinColor: '#8b5cf6',
  },
  {
    id: 'city_building_s4',
    label: 'State 4 Skyline Tower',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/city_building.glb',
    dedupeKey: 'city_building',
    centerX: -120,
    centerY: 0.26,
    centerZ: 935,
    rotY: -Math.PI / 2,
    scale: 0.34,
    centerMode: 'bboxMinY',
    clearMinX: -185,
    clearMaxX: -55,
    clearMinZ: 875,
    clearMaxZ: 995,
    pinColor: '#8b5cf6',
  },
  {
    id: 'art_gallery',
    label: 'Civic Art Gallery',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/art_gallery.glb',
    dedupeKey: 'art_gallery',
    centerX: 540,
    centerY: 0.36,
    centerZ: -160,
    rotY: 0,
    scale: 2.35,
    centerMode: 'bboxZeroY',
    groundY: -2.2,
    clearMinX: 470,
    clearMaxX: 610,
    clearMinZ: -230,
    clearMaxZ: -90,
    pinColor: '#f59e0b',
  },
  {
    id: 'cider_house',
    label: 'Northside Cider House',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/apple_cider_basement_-_fantastic_mr._fox.glb',
    dedupeKey: 'cider_house',
    centerX: 120,
    centerY: 0.36,
    centerZ: -920,
    rotY: 0,
    scale: 4.8,
    centerMode: 'bboxMinY',
    clearMinX: 55,
    clearMaxX: 185,
    clearMinZ: -985,
    clearMaxZ: -855,
    pinColor: '#d97706',
  },
  {
    id: 'american_intersection',
    label: 'American Crossroads',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/american_road_intersection.glb',
    dedupeKey: 'american_intersection',
    centerX: 920,
    centerY: 0.24,
    centerZ: 620,
    rotY: 0,
    scale: 0.055,
    centerMode: 'bboxZeroY',
    groundY: 0.5,
    clearMinX: 780,
    clearMaxX: 1060,
    clearMinZ: 480,
    clearMaxZ: 760,
    pinColor: '#3b82f6',
  },
  {
    id: 'american_road_1',
    label: 'American Hill Highway',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/american_road.glb',
    dedupeKey: 'american_road',
    centerX: 650,
    centerY: 0.28,
    centerZ: -440,
    rotY: 0.35,
    scale: 0.055,
    centerMode: 'bboxMinY',
    clearMinX: 500,
    clearMaxX: 800,
    clearMinZ: -640,
    clearMaxZ: -250,
    pinColor: '#0284c7',
  },
  {
    id: 'american_road_2',
    label: 'East Harbor Highway',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/american_road.glb',
    dedupeKey: 'american_road',
    centerX: 640,
    centerY: 0.28,
    centerZ: 430,
    rotY: -2.4,
    scale: 0.055,
    centerMode: 'bboxMinY',
    clearMinX: 525,
    clearMaxX: 785,
    clearMinZ: 255,
    clearMaxZ: 605,
    pinColor: '#0284c7',
  },
  {
    id: 'forest_road_1',
    label: 'Night Forest Parkway',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/a_forest_3_with_a_road_at_night_for_game.glb',
    dedupeKey: 'forest_night_road',
    centerX: -980,
    centerY: 0.22,
    centerZ: 1120,
    rotY: 0,
    scale: 7.8,
    centerMode: 'bboxZeroY',
    groundY: -0.06,
    clearMinX: -1060,
    clearMaxX: -900,
    clearMinZ: 1075,
    clearMaxZ: 1165,
    pinColor: '#15803d',
  },
  {
    id: 'forest_road_2',
    label: 'Pine Forest Mid',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/a_forest_3_with_a_road_at_night_for_game.glb',
    dedupeKey: 'forest_night_road',
    centerX: -834,
    centerY: 0.22,
    centerZ: 1120,
    rotY: 0,
    scale: 7.8,
    centerMode: 'bboxZeroY',
    groundY: -0.06,
    clearMinX: -910,
    clearMaxX: -754,
    clearMinZ: 1075,
    clearMaxZ: 1165,
    pinColor: '#15803d',
  },
  {
    id: 'forest_road_3',
    label: 'Pine Forest East',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/a_forest_3_with_a_road_at_night_for_game.glb',
    dedupeKey: 'forest_night_road',
    centerX: -688,
    centerY: 0.22,
    centerZ: 1120,
    rotY: 0,
    scale: 7.8,
    centerMode: 'bboxZeroY',
    groundY: -0.06,
    clearMinX: -764,
    clearMaxX: -608,
    clearMinZ: 1075,
    clearMaxZ: 1165,
    pinColor: '#15803d',
  },

  // --- LATEST 10 CITY234 SUPABASE DISTRICTS, GARAGES, SKYSCRAPERS & METROS ---
  {
    id: 'nfs_garage',
    label: 'NFS No Limits Garage',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/nfs_no_limits_current_garage.glb',
    dedupeKey: 'nfs_garage',
    centerX: -740,
    centerY: 0.38,
    centerZ: -120,
    rotY: 0,
    scale: 115,
    centerMode: 'bboxMinY',
    clearMinX: -775,
    clearMaxX: -705,
    clearMinZ: -155,
    clearMaxZ: -85,
    pinColor: '#f43f5e',
  },
  {
    id: 'cobalt_loft',
    label: 'Cobalt Loft Showroom',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/cobalt_loft.glb',
    dedupeKey: 'cobalt_loft',
    centerX: -660,
    centerY: 0.36,
    centerZ: -120,
    rotY: 0,
    scale: 2.2,
    centerMode: 'bboxMinY',
    clearMinX: -692,
    clearMaxX: -628,
    clearMinZ: -152,
    clearMaxZ: -88,
    pinColor: '#0284c7',
  },
  {
    id: 'loft_interior',
    label: 'City 1 Modern Loft',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/loft_interior_6_for_free.glb',
    dedupeKey: 'loft_interior',
    centerX: -660,
    centerY: 0.36,
    centerZ: 120,
    rotY: 0,
    scale: 1.35,
    centerMode: 'bboxMinY',
    clearMinX: -692,
    clearMaxX: -628,
    clearMinZ: 88,
    clearMaxZ: 152,
    pinColor: '#14b8a6',
  },
  {
    id: 'free_london_skyscraper',
    label: 'London Shard Skyscraper',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/free_london_skyscraper.glb',
    dedupeKey: 'free_london_skyscraper',
    centerX: 500,
    centerY: 0.36,
    centerZ: 200,
    rotY: 0,
    scale: 0.72,
    centerMode: 'bboxMinY',
    clearMinX: 468,
    clearMaxX: 532,
    clearMinZ: 168,
    clearMaxZ: 232,
    pinColor: '#6366f1',
  },
  {
    id: 'courtyard_house',
    label: 'Vespucci Courtyard Estate',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/modern_courtyard_house_stage_scence.glb',
    dedupeKey: 'courtyard_house',
    centerX: -1210,
    centerY: 0.28,
    centerZ: 60,
    rotY: Math.PI / 2,
    scale: 1.45,
    centerMode: 'bboxMinY',
    clearMinX: -1265,
    clearMaxX: -1155,
    clearMinZ: 10,
    clearMaxZ: 110,
    pinColor: '#a855f7',
  },
  {
    id: 'industrial_study',
    label: 'Southside Industrial Works',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/industrial_building__architectural_study.glb',
    dedupeKey: 'industrial_study',
    centerX: 520,
    centerY: 0.28,
    centerZ: 840,
    rotY: 0,
    scale: 1.35,
    centerMode: 'bboxMinY',
    clearMinX: 460,
    clearMaxX: 580,
    clearMinZ: 800,
    clearMaxZ: 880,
    pinColor: '#78716c',
  },
  {
    id: 'maple_lantern',
    label: 'Vinewood Maple Estate',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/maple_lantern_house.glb',
    dedupeKey: 'maple_lantern',
    centerX: 180,
    centerY: 0.28,
    centerZ: -1280,
    rotY: 0,
    scale: 0.72,
    centerMode: 'bboxMinY',
    clearMinX: 115,
    clearMaxX: 245,
    clearMinZ: -1345,
    clearMaxZ: -1215,
    pinColor: '#f59e0b',
  },
  {
    id: 'hongkong',
    label: 'City 9: Hong Kong Metro',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/full_gameready_city_buildings_iii_hongkong.glb',
    dedupeKey: 'hongkong',
    centerX: 1420,
    centerY: 0.24,
    centerZ: 580,
    rotY: 0,
    scale: 1.45,
    centerMode: 'bboxMinY',
    clearMinX: 1330,
    clearMaxX: 1510,
    clearMinZ: 495,
    clearMaxZ: 665,
    pinColor: '#e11d48',
  },
  {
    id: 'new_york_city',
    label: 'City 10: New York City',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/new_york_city.glb',
    dedupeKey: 'new_york_city',
    centerX: -320,
    centerY: 0.24,
    centerZ: 1460,
    rotY: 0,
    scale: 1.05,
    centerMode: 'bboxMinY',
    clearMinX: -460,
    clearMaxX: -180,
    clearMinZ: 1345,
    clearMaxZ: 1575,
    pinColor: '#2563eb',
  },
  {
    id: 'london_city',
    label: 'City 11: London City',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/london_city.glb',
    dedupeKey: 'london_city',
    centerX: 480,
    centerY: 0.26,
    centerZ: -1420,
    rotY: 0,
    scale: 0.36,
    centerMode: 'londonCore',
    groundY: -7.5,
    clearMinX: 330,
    clearMaxX: 630,
    clearMinZ: -1650,
    clearMaxZ: -1190,
    pinColor: '#059669',
  },
];

// Clean open lots kept clear for upcoming city expansions
export const RESERVED_OPEN_LOTS: ReadonlyArray<{
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}> = [
  { id: 'open_city3_nw', label: 'Open City 3 Lot', minX: -240, maxX: -80, minZ: -1000, maxZ: -840 },
  { id: 'open_state4_sw', label: 'Open State 4 Lot', minX: -240, maxX: -160, minZ: 780, maxZ: 860 },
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
    id: 'diner',
    label: 'Route 66 Diner',
    position: new THREE.Vector3(-772, 32, -48),
    target: new THREE.Vector3(-858, 4, -158),
  },
  {
    id: 'nfs_garage',
    label: 'NFS No Limits Garage',
    position: new THREE.Vector3(-702, 22, -68),
    target: new THREE.Vector3(-740, 3, -120),
  },
  {
    id: 'cobalt_loft',
    label: 'Cobalt Loft Showroom',
    position: new THREE.Vector3(-622, 24, -68),
    target: new THREE.Vector3(-660, 4, -120),
  },
  {
    id: 'loft_interior',
    label: 'City 1 Modern Loft',
    position: new THREE.Vector3(-615, 28, 175),
    target: new THREE.Vector3(-660, 6, 120),
  },
  {
    id: 'courtyard_house',
    label: 'Vespucci Courtyard Estate',
    position: new THREE.Vector3(-1145, 34, 130),
    target: new THREE.Vector3(-1210, 4, 60),
  },
  {
    id: 'free_london_skyscraper',
    label: 'London Shard Skyscraper',
    position: new THREE.Vector3(415, 76, 290),
    target: new THREE.Vector3(500, 38, 200),
  },
  {
    id: 'hongkong',
    label: 'City 9: Hong Kong Metro',
    position: new THREE.Vector3(1275, 82, 710),
    target: new THREE.Vector3(1420, 22, 580),
  },
  {
    id: 'new_york_city',
    label: 'City 10: New York City',
    position: new THREE.Vector3(-140, 108, 1620),
    target: new THREE.Vector3(-320, 24, 1460),
  },
  {
    id: 'london_city',
    label: 'City 11: London City',
    position: new THREE.Vector3(240, 118, -1180),
    target: new THREE.Vector3(480, 20, -1420),
  },
  {
    id: 'maple_lantern',
    label: 'Vinewood Maple Estate',
    position: new THREE.Vector3(95, 38, -1195),
    target: new THREE.Vector3(180, 6, -1280),
  },
  {
    id: 'industrial_study',
    label: 'Southside Industrial Works',
    position: new THREE.Vector3(440, 34, 915),
    target: new THREE.Vector3(520, 6, 840),
  },
  {
    id: 'san_francisco',
    label: 'City 5: San Francisco',
    position: new THREE.Vector3(-1210, 125, -940),
    target: new THREE.Vector3(-1460, 16, -1260),
  },
  {
    id: 'asian_city',
    label: 'City 6: Neon Asian City',
    position: new THREE.Vector3(-875, 42, -745),
    target: new THREE.Vector3(-970, 10, -855),
  },
  {
    id: 'beautiful_city',
    label: 'City 7: Emerald Metro',
    position: new THREE.Vector3(1110, 58, 360),
    target: new THREE.Vector3(1240, 14, 260),
  },
  {
    id: 'city_scene',
    label: 'City 8: Downtown Metro',
    position: new THREE.Vector3(690, 52, 235),
    target: new THREE.Vector3(785, 10, 135),
  },
  {
    id: 'city_building_c2',
    label: 'City 2 Skyline Tower',
    position: new THREE.Vector3(495, 65, 220),
    target: new THREE.Vector3(590, 28, 120),
  },
  {
    id: 'art_gallery',
    label: 'Civic Art Gallery',
    position: new THREE.Vector3(475, 28, -95),
    target: new THREE.Vector3(540, 6, -160),
  },
  {
    id: 'cider_house',
    label: 'Northside Cider House',
    position: new THREE.Vector3(72, 22, -855),
    target: new THREE.Vector3(120, 5, -920),
  },
  {
    id: 'american_intersection',
    label: 'American Crossroads',
    position: new THREE.Vector3(780, 75, 760),
    target: new THREE.Vector3(920, 4, 620),
  },
  {
    id: 'american_road_1',
    label: 'American Hill Highway',
    position: new THREE.Vector3(510, 58, -280),
    target: new THREE.Vector3(650, 8, -440),
  },
  {
    id: 'forest_road_2',
    label: 'Night Forest Parkway',
    position: new THREE.Vector3(-960, 32, 1030),
    target: new THREE.Vector3(-834, 6, 1120),
  },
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
    position: new THREE.Vector3(1065, 38, -700),
    target: new THREE.Vector3(1280, 2, -780),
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
 * Expanded San Andreas coastal landmass radius (~2.3km radius / 4.6km across).
 * Outside this perimeter lies sandy beach sloping into the surrounding Pacific Ocean.
 */
export function sanAndreasCoastRadius(x: number, z: number): number {
  const ang = Math.atan2(z, x);
  return (
    2320 +
    Math.sin(ang * 3 + 0.5) * 140 +
    Math.cos(ang * 5 - 1.1) * 85 +
    Math.sin(ang * 2 + 2.2) * 110
  );
}

/**
 * Deterministic 5.6km San Andreas Island terrain heightfield
 */
export function terrainHeightAt(x: number, z: number): number {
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

  const radial = Math.hypot(x, z);
  const coastR = sanAndreasCoastRadius(x, z);
  if (radial > coastR - 60) {
    const coastDepth = THREE.MathUtils.clamp((radial - (coastR - 60)) / 180, 0, 1);
    return THREE.MathUtils.lerp(0, -12.5, coastDepth);
  }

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

  if (
    inEWCorridor ||
    inNSCorridor ||
    inRace ||
    inFootball ||
    inVillage ||
    isInCustomDistrict(x, z, 42)
  ) {
    return 0;
  }

  // Keep connecting tar road corridors to custom districts flat
  if (
    (x >= -565 && x <= -515 && z >= -640 && z <= -220) ||
    (x >= -560 && x <= -220 && z >= -625 && z <= -575) ||
    (x >= -565 && x <= -220 && z >= 520 && z <= 585) ||
    (x >= -565 && x <= -515 && z >= 220 && z <= 585) ||
    (x >= 910 && x <= 1260 && z >= -25 && z <= 290) ||
    (x >= -1090 && x <= -600 && z >= 1070 && z <= 1240) ||
    (x >= 1220 && x <= 1450 && z >= 555 && z <= 610) ||
    (x >= -360 && x <= -290 && z >= 1230 && z <= 1380) ||
    (x >= 160 && x <= 360 && z >= -1310 && z <= -1140) ||
    (x >= 220 && x <= 510 && z >= 820 && z <= 865) ||
    (x >= -1395 && x <= -1245 && z >= 35 && z <= 85)
  ) {
    return 0;
  }

  let minCurveDist = Infinity;
  for (const cr of ALL_CURVED_ROADS) {
    const d = distanceToCurveSamples(x, z, cr.samples);
    if (d < minCurveDist) minCurveDist = d;
  }
  if (minCurveDist < 34) {
    return 0;
  }

  const dxEW = Math.max(0, Math.abs(z) - 270);
  const dxNS = Math.max(0, Math.abs(x) - 270);
  const distGrid = Math.min(dxEW, dxNS);
  const distFromCurve = Math.max(0, minCurveDist - 34);
  const distFromCore = Math.min(distGrid, distFromCurve);
  const blend = THREE.MathUtils.clamp(distFromCore / 130, 0, 1);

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
  const radial = Math.hypot(x, z);
  const coastR = sanAndreasCoastRadius(x, z);
  if (radial > coastR - 62 - margin) {
    return true;
  }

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
    x <= 1320
  ) {
    return true;
  }

  for (const cr of ALL_CURVED_ROADS) {
    const roadHalf = cr.width * 0.5 + cr.sidewalk + margin;
    if (distanceToCurveSamples(x, z, cr.samples) <= roadHalf) {
      return true;
    }
  }

  if (Math.abs(x) <= 1650 && Math.abs(z) <= HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH + margin) {
    return true;
  }
  if (Math.abs(z) <= 1550 && Math.abs(x) <= HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH + margin) {
    return true;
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

  for (const g of GARAGE_LOCATIONS) {
    if (Math.abs(x - g.x) <= 32 + margin && Math.abs(z - g.z) <= 32 + margin) {
      return true;
    }
  }

  if (
    Math.abs(x - PLAYSTATION_BOUNDS.centerX) <= 28 + margin &&
    Math.abs(z - PLAYSTATION_BOUNDS.centerZ) <= 28 + margin
  ) {
    return true;
  }

  if (isInCustomDistrict(x, z, margin + 8)) {
    return true;
  }
  if (
    (Math.abs(x - -540) <= 13 + margin && z >= -620 && z <= -240) ||
    (Math.abs(z - -600) <= 13 + margin && x >= -560 && x <= -240) ||
    (Math.abs(z - 540) <= 13 + margin && x >= -500 && x <= -240) ||
    (Math.abs(x - -540) <= 13 + margin && z >= 240 && z <= 560) ||
    (Math.abs(x - 1080) <= 13 + margin && z >= 0 && z <= 520) ||
    (Math.abs(z - 260) <= 13 + margin && x >= 940 && x <= 1160) ||
    (Math.abs(z - 580) <= 13 + margin && x >= 1060 && x <= 1340) ||
    (Math.abs(x - -320) <= 13 + margin && z >= 1230 && z <= 1365) ||
    (Math.abs(x - 180) <= 13 + margin && z >= -1220 && z <= -1130) ||
    (Math.abs(x - 420) <= 13 + margin && z >= -1220 && z <= -1090) ||
    (Math.abs(z - 840) <= 13 + margin && x >= 240 && x <= 470) ||
    (Math.abs(z - 60) <= 13 + margin && x >= -1450 && x <= -1255)
  ) {
    return true;
  }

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

  if (x <= -600 && x >= -1180 && z >= 220 && z <= 1150) {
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
