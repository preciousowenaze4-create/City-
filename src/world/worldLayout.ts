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
  | 'city_road_hub'
  | 'grand_road_boulevard'
  | 'tunnel_road_1'
  | 'tunnel_road_2'
  | 'procedural_city_5'
  | 'procedural_city_3'
  | 'street_city_buildings_8'
  | 'russian_apartment'
  | 'forest_mountains'
  | 'scenic_terrain'
  | 'warhammer_studio'
  | 'detective_office'
  | 'detective_office_east'
  | 'pine_garden'
  | 'island'
  | 'vinewood'
  | 'glacier_state'
  | 'desert_state'
  | 'harbor_state'
  | 'red_bridge';

export interface CameraPreset {
  id: WorldZoneId;
  label: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
}

// Massive 8.8 km x 8.8 km Multi-State San Andreas Continent surrounded by Pacific Ocean
export const WORLD_HALF_EXTENT = 4400;

export const HIGHWAY_WIDTH = 46;
export const STREET_WIDTH = 34;
export const SIDEWALK_WIDTH = 4.6;

// ============================================================================
// NEW BIOME STATES & GRAND BRIDGES
// ============================================================================

export const GLACIER_STATE = {
  centerX: 2150,
  centerZ: -2150,
  radius: 1080,
  channelCenterX: 1680,
  channelCenterZ: -1680,
  bridgeStartX: 1180,
  bridgeEndX: 1620,
  bridgeZ: -1780,
};

export const DESERT_STATE = {
  centerX: -2450,
  centerZ: 150,
  minX: -3480,
  maxX: -1680,
  minZ: -1450,
  maxZ: 2150,
  canyonBridgeX: -1820,
  canyonBridgeZ: 0,
};

export const HARBOR_STATE = {
  islandCenterX: 2740,
  islandCenterZ: 760,
  islandRadius: 480,
  oceanCenterX: 2740,
  oceanCenterZ: 760,
  oceanRadius: 720,
  bridgeStartX: 1940,
  bridgeEndX: 2280,
  bridgeZ: 760,
};

// ============================================================================
// SWEEPING CURVED GTA / CPM LOS SANTOS BOULEVARDS & COASTAL FREEWAY LOOPS
// ============================================================================

export const VESPUCCI_BOULEVARD_POINTS: ReadonlyArray<[number, number]> = [
  [-1180, -280],
  [-1420, -400],
  [-1680, -240],
  [-1760, 0],
  [-1690, 300],
  [-1520, 560],
  [-1240, 610],
  [-940, 480],
  [-720, 320],
  [-580, 280],
];

export const LA_PUERTA_LOOP_POINTS: ReadonlyArray<[number, number]> = [
  [-450, -170],
  [-275, -410],
  [0, -485],
  [295, -420],
  [460, -195],
  [470, 145],
  [320, 420],
  [0, 485],
  [-310, 410],
  [-450, 175],
];

export const VINEWOOD_PARKWAY_POINTS: ReadonlyArray<[number, number]> = [
  [-1180, -280],
  [-1320, -640],
  [-1180, -900],
  [-840, -1320],
  [-420, -1480],
  [0, -1410],
  [420, -1430],
  [820, -1220],
  [1020, -840],
  [970, -440],
  [860, -280],
];

export const BAYFRONT_PARKWAY_POINTS: ReadonlyArray<[number, number]> = [
  [-1180, -900],
  [-1420, -1140],
  [-1660, -1220],
  [-2020, -1080],
  [-2040, -680],
  [-1780, -420],
  [-1420, -400],
];

export const SOUTH_COAST_HIGHWAY_POINTS: ReadonlyArray<[number, number]> = [
  [-1520, 560],
  [-1680, 920],
  [-1520, 1340],
  [-1080, 1520],
  [-520, 1610],
  [0, 1550],
  [540, 1520],
  [1040, 1280],
  [1340, 940],
  [1540, 500],
  [1490, 150],
  [1180, 0],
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

export const VESPUCCI_CURVE_SAMPLES = sampleCurvePoints(VESPUCCI_BOULEVARD_POINTS, false, 150);
export const LA_PUERTA_CURVE_SAMPLES = sampleCurvePoints(LA_PUERTA_LOOP_POINTS, true, 140);
export const VINEWOOD_CURVE_SAMPLES = sampleCurvePoints(VINEWOOD_PARKWAY_POINTS, false, 150);
export const BAYFRONT_CURVE_SAMPLES = sampleCurvePoints(BAYFRONT_PARKWAY_POINTS, false, 130);
export const SOUTH_COAST_CURVE_SAMPLES = sampleCurvePoints(SOUTH_COAST_HIGHWAY_POINTS, false, 170);

export const ALL_CURVED_ROADS = [
  { id: 'vespucci', width: 32, sidewalk: 4.6, samples: VESPUCCI_CURVE_SAMPLES, hasMedian: false },
  { id: 'lapuerta', width: 34, sidewalk: 4.2, samples: LA_PUERTA_CURVE_SAMPLES, hasMedian: false },
  { id: 'vinewood', width: 30, sidewalk: 4.0, samples: VINEWOOD_CURVE_SAMPLES, hasMedian: false },
  { id: 'bayfront', width: 30, sidewalk: 4.2, samples: BAYFRONT_CURVE_SAMPLES, hasMedian: false },
  { id: 'southcoast', width: 32, sidewalk: 4.4, samples: SOUTH_COAST_CURVE_SAMPLES, hasMedian: false },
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
// NATURAL ISLAND LANDMARK (BLUE ISLAND)
// ============================================================================

export const BLUE_ISLAND = {
  oceanCenterX: 1920,
  oceanCenterZ: -740,
  oceanRadius: 420,
  islandCenterX: 1920,
  islandCenterZ: -740,
  islandRadius: 195,
  bridgeStartX: 1360,
  bridgeEndX: 1735,
  bridgeZ: -740,
};

// ============================================================================
// ALL 46 REAL-TIME SUPABASE GLB CITIES, ROADS, TERRAINS & BUILDINGS
// (ENLARGED TO CPM SCALE & GROUPED INTO CLEAN COHESIVE NEIGHBORHOOD BLOCKS)
// ============================================================================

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
  // --- WESTSIDE / NW BOULEVARD CLUSTER (Diner, Garage, Cobalt, Detective, Row, Burger, Asian, SF) ---
  {
    id: 'diner',
    label: 'Route 66 Diner',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/diner.glb',
    dedupeKey: 'diner',
    centerX: -1290,
    centerY: 0.52,
    centerZ: -220,
    rotY: 0,
    scale: 3.1,
    centerMode: 'none',
    clearMinX: -1475,
    clearMaxX: -1105,
    clearMinZ: -405,
    clearMaxZ: -35,
    pinColor: '#ef4444',
  },
  {
    id: 'nfs_garage',
    label: 'NFS No Limits Garage',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/nfs_no_limits_current_garage.glb',
    dedupeKey: 'nfs_garage',
    centerX: -975,
    centerY: 0.34,
    centerZ: -130,
    rotY: 0,
    scale: 280,
    centerMode: 'bboxMinY',
    clearMinX: -1062,
    clearMaxX: -888,
    clearMinZ: -217,
    clearMaxZ: -43,
    pinColor: '#f43f5e',
  },
  {
    id: 'cobalt_loft',
    label: 'Cobalt Loft Showroom',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/cobalt_loft.glb',
    dedupeKey: 'cobalt_loft',
    centerX: -780,
    centerY: 0.34,
    centerZ: -130,
    rotY: 0,
    scale: 5.5,
    centerMode: 'bboxMinY',
    clearMinX: -862,
    clearMaxX: -698,
    clearMinZ: -212,
    clearMaxZ: -48,
    pinColor: '#0284c7',
  },
  {
    id: 'detective_office',
    label: 'Private Detective Office',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/private_detectives_office.glb',
    dedupeKey: 'detective_office',
    centerX: -600,
    centerY: 0.32,
    centerZ: -120,
    rotY: 0,
    scale: 11.2,
    centerMode: 'bboxMinY',
    clearMinX: -674,
    clearMaxX: -526,
    clearMinZ: -194,
    clearMaxZ: -46,
    pinColor: '#f59e0b',
  },
  {
    id: 'street_city_buildings_8',
    label: 'Westside Commercial Row',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/street_city_buildings_8.glb',
    dedupeKey: 'street_city_8',
    centerX: -415,
    centerY: 0.28,
    centerZ: -145,
    rotY: 0,
    scale: 8.6,
    centerMode: 'bboxMinY',
    clearMinX: -508,
    clearMaxX: -322,
    clearMinZ: -254,
    clearMaxZ: -36,
    pinColor: '#3b82f6',
  },
  {
    id: 'burgerpiz',
    label: 'Burger & Pizza Plaza',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/burgerpiz.glb',
    dedupeKey: 'burgerpiz',
    centerX: -720,
    centerY: 0.42,
    centerZ: -740,
    rotY: 0,
    scale: 2.0,
    centerMode: 'none',
    clearMinX: -1135,
    clearMaxX: -305,
    clearMinZ: -1020,
    clearMaxZ: -460,
    pinColor: '#f97316',
  },
  {
    id: 'city_building_c3',
    label: 'North Skyline Tower',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/city_building.glb',
    dedupeKey: 'city_building',
    centerX: -175,
    centerY: 0.26,
    centerZ: -640,
    rotY: Math.PI / 2,
    scale: 0.8,
    centerMode: 'bboxMinY',
    clearMinX: -300,
    clearMaxX: -50,
    clearMinZ: -766,
    clearMaxZ: -514,
    pinColor: '#8b5cf6',
  },
  {
    id: 'pine_garden',
    label: 'Pine Garden Washitsu',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/pine_garden_washitsu.glb',
    dedupeKey: 'pine_garden',
    centerX: -520,
    centerY: 0.28,
    centerZ: -1140,
    rotY: 0,
    scale: 10.6,
    centerMode: 'bboxMinY',
    clearMinX: -602,
    clearMaxX: -438,
    clearMinZ: -1222,
    clearMaxZ: -1058,
    pinColor: '#10b981',
  },
  {
    id: 'asian_city',
    label: 'Neon Asian City',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/asian_city_scene_42MB.glb',
    dedupeKey: 'asian_city',
    centerX: -940,
    centerY: 0.24,
    centerZ: -1180,
    rotY: 0.14,
    scale: 16.5,
    centerMode: 'bboxZeroY',
    groundY: 0,
    clearMinX: -1145,
    clearMaxX: -735,
    clearMinZ: -1336,
    clearMaxZ: -1024,
    pinColor: '#ec4899',
  },
  {
    id: 'san_francisco',
    label: 'San Francisco Bay',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/car_driving_simulator_sf_-_san_francisco.glb',
    dedupeKey: 'san_francisco',
    centerX: -1620,
    centerY: 0.28,
    centerZ: -1680,
    rotY: 0,
    scale: 0.72,
    centerMode: 'sfCore',
    groundY: 42.0,
    clearMinX: -2075,
    clearMaxX: -1165,
    clearMinZ: -2120,
    clearMaxZ: -1240,
    pinColor: '#f43f5e',
  },
  {
    id: 'scenic_terrain',
    label: 'Northwest Mountain Ridge',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/terrain.glb',
    dedupeKey: 'terrain',
    centerX: -840,
    centerY: 0.1,
    centerZ: -1950,
    rotY: 0,
    scale: 205,
    centerMode: 'bboxMinY',
    clearMinX: -1055,
    clearMaxX: -625,
    clearMinZ: -2165,
    clearMaxZ: -1735,
    pinColor: '#65a30d',
  },

  // --- SW CLUSTER (Courtyard, Laundry Props, Loft, Russian Apt, Trailer Park, Forest Valley & Road, Laundry Copy, NYC) ---
  {
    id: 'courtyard_house',
    label: 'Vespucci Courtyard Estate',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/modern_courtyard_house_stage_scence.glb',
    dedupeKey: 'courtyard_house',
    centerX: -1450,
    centerY: 0.28,
    centerZ: 185,
    rotY: Math.PI / 2,
    scale: 3.6,
    centerMode: 'bboxMinY',
    clearMinX: -1588,
    clearMaxX: -1312,
    clearMinZ: 60,
    clearMaxZ: 310,
    pinColor: '#a855f7',
  },
  {
    id: 'laundry_props',
    label: 'Westside Laundry & Props',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/laundry_props.glb',
    dedupeKey: 'laundry_props',
    centerX: -1120,
    centerY: 0.42,
    centerZ: 225,
    rotY: 0,
    scale: 2.4,
    centerMode: 'none',
    clearMinX: -1290,
    clearMaxX: -950,
    clearMinZ: 58,
    clearMaxZ: 392,
    pinColor: '#06b6d4',
  },
  {
    id: 'loft_interior',
    label: 'Westside Modern Loft',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/loft_interior_6_for_free.glb',
    dedupeKey: 'loft_interior',
    centerX: -780,
    centerY: 0.34,
    centerZ: 140,
    rotY: 0,
    scale: 3.5,
    centerMode: 'bboxMinY',
    clearMinX: -864,
    clearMaxX: -696,
    clearMinZ: 56,
    clearMaxZ: 224,
    pinColor: '#14b8a6',
  },
  {
    id: 'russian_apartment',
    label: 'Northside Apartments',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/russian_apartment_building__night_scene.glb',
    dedupeKey: 'russian_apt',
    centerX: -500,
    centerY: 0.28,
    centerZ: 365,
    rotY: 0,
    scale: 3.5,
    centerMode: 'russianCore',
    clearMinX: -636,
    clearMaxX: -364,
    clearMinZ: 262,
    clearMaxZ: 468,
    pinColor: '#0ea5e9',
  },
  {
    id: 'trailer_park',
    label: 'San Andreas Trailer Park',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/trailer_park.glb',
    dedupeKey: 'trailer_park',
    centerX: -780,
    centerY: 1.0,
    centerZ: 740,
    rotY: 0,
    scale: 2.35,
    centerMode: 'none',
    clearMinX: -946,
    clearMaxX: -614,
    clearMinZ: 525,
    clearMaxZ: 955,
    pinColor: '#22c55e',
  },
  {
    id: 'forest_mountains',
    label: 'Southwest Forest Valley',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/the_landscape_is_a_forest_in_the_mountains.glb',
    dedupeKey: 'forest_mountains',
    centerX: -1240,
    centerY: 0.14,
    centerZ: 920,
    rotY: 0,
    scale: 9.2,
    centerMode: 'bboxMinY',
    clearMinX: -1408,
    clearMaxX: -1072,
    clearMinZ: 806,
    clearMaxZ: 1034,
    pinColor: '#16a34a',
  },
  {
    id: 'forest_road_1',
    label: 'Night Forest Parkway',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/a_forest_3_with_a_road_at_night_for_game.glb',
    dedupeKey: 'forest_night_road',
    centerX: -1330,
    centerY: 0.22,
    centerZ: 1460,
    rotY: 0,
    scale: 10.0,
    centerMode: 'bboxZeroY',
    groundY: -0.06,
    clearMinX: -1434,
    clearMaxX: -1226,
    clearMinZ: 1400,
    clearMaxZ: 1520,
    pinColor: '#15803d',
  },
  {
    id: 'forest_road_2',
    label: 'Pine Forest Mid',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/a_forest_3_with_a_road_at_night_for_game.glb',
    dedupeKey: 'forest_night_road',
    centerX: -1140,
    centerY: 0.22,
    centerZ: 1460,
    rotY: 0,
    scale: 10.0,
    centerMode: 'bboxZeroY',
    groundY: -0.06,
    clearMinX: -1240,
    clearMaxX: -1036,
    clearMinZ: 1400,
    clearMaxZ: 1520,
    pinColor: '#15803d',
  },
  {
    id: 'forest_road_3',
    label: 'Pine Forest East',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/a_forest_3_with_a_road_at_night_for_game.glb',
    dedupeKey: 'forest_night_road',
    centerX: -950,
    centerY: 0.22,
    centerZ: 1460,
    rotY: 0,
    scale: 10.0,
    centerMode: 'bboxZeroY',
    groundY: -0.06,
    clearMinX: -1050,
    clearMaxX: -846,
    clearMinZ: 1400,
    clearMaxZ: 1520,
    pinColor: '#15803d',
  },
  {
    id: 'laundry_copy',
    label: 'State 4 Laundromat',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/laundry%20(1).glb',
    dedupeKey: 'laundry_main',
    centerX: -480,
    centerY: 0.42,
    centerZ: 1220,
    rotY: 0,
    scale: 1.9,
    centerMode: 'none',
    clearMinX: -672,
    clearMaxX: -36,
    clearMinZ: 962,
    clearMaxZ: 1442,
    pinColor: '#38bdf8',
  },
  {
    id: 'new_york_city',
    label: 'New York City',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/new_york_city.glb',
    dedupeKey: 'new_york_city',
    centerX: -360,
    centerY: 0.24,
    centerZ: 1700,
    rotY: 0,
    scale: 1.95,
    centerMode: 'bboxMinY',
    clearMinX: -625,
    clearMaxX: -95,
    clearMinZ: 1485,
    clearMaxZ: 1915,
    pinColor: '#2563eb',
  },

  // --- NE CLUSTER (Art Gallery, East Detective, Warhammer, City 2 Laundry, Road Hub, Proc City 5, Cider, Maple, London) ---
  {
    id: 'art_gallery',
    label: 'Civic Art Gallery',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/art_gallery.glb',
    dedupeKey: 'art_gallery',
    centerX: 245,
    centerY: 0.34,
    centerZ: -200,
    rotY: 0,
    scale: 5.4,
    centerMode: 'bboxZeroY',
    groundY: -2.2,
    clearMinX: 80,
    clearMaxX: 410,
    clearMinZ: -365,
    clearMaxZ: -35,
    pinColor: '#f59e0b',
  },
  {
    id: 'detective_office_east',
    label: 'East Detective Bureau',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/private_detectives_office%20(1).glb',
    dedupeKey: 'detective_office_1',
    centerX: 520,
    centerY: 0.32,
    centerZ: -120,
    rotY: Math.PI,
    scale: 11.2,
    centerMode: 'bboxMinY',
    clearMinX: 446,
    clearMaxX: 594,
    clearMinZ: -192,
    clearMaxZ: -48,
    pinColor: '#d97706',
  },
  {
    id: 'warhammer_studio',
    label: 'Warhammer Studio Loft',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/warhammer_painting_studio_bedroom.glb',
    dedupeKey: 'warhammer',
    centerX: 695,
    centerY: 0.32,
    centerZ: -115,
    rotY: 0,
    scale: 12.0,
    centerMode: 'bboxMinY',
    clearMinX: 625,
    clearMaxX: 765,
    clearMinZ: -183,
    clearMaxZ: -47,
    pinColor: '#6366f1',
  },
  {
    id: 'laundry',
    label: 'City 2 Laundromat',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/laundry.glb',
    dedupeKey: 'laundry_main',
    centerX: 1180,
    centerY: 0.42,
    centerZ: -250,
    rotY: 0,
    scale: 1.78,
    centerMode: 'none',
    clearMinX: 912,
    clearMaxX: 1608,
    clearMinZ: -482,
    clearMaxZ: -38,
    pinColor: '#0ea5e9',
  },
  {
    id: 'city_road_hub',
    label: 'Central City Road Network',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/road.glb',
    dedupeKey: 'road_hub',
    centerX: 0,
    centerY: 0.22,
    centerZ: -960,
    rotY: 0,
    scale: 0.72,
    centerMode: 'bboxMinY',
    clearMinX: -230,
    clearMaxX: 230,
    clearMinZ: -1122,
    clearMaxZ: -798,
    pinColor: '#64748b',
  },
  {
    id: 'procedural_city_5',
    label: 'North Metro District',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/procedural_city_5.glb',
    dedupeKey: 'proc_city_5',
    centerX: 540,
    centerY: 0.24,
    centerZ: -1170,
    rotY: 0,
    scale: 1.92,
    centerMode: 'bboxMinY',
    clearMinX: 280,
    clearMaxX: 800,
    clearMinZ: -1420,
    clearMaxZ: -920,
    pinColor: '#ef4444',
  },
  {
    id: 'american_road_1',
    label: 'American Hill Highway',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/american_road.glb',
    dedupeKey: 'american_road',
    centerX: 685,
    centerY: 0.28,
    centerZ: -640,
    rotY: 0.35,
    scale: 0.08,
    centerMode: 'bboxMinY',
    clearMinX: 470,
    clearMaxX: 900,
    clearMinZ: -900,
    clearMaxZ: -380,
    pinColor: '#0284c7',
  },
  {
    id: 'cider_house',
    label: 'Northside Cider House',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/apple_cider_basement_-_fantastic_mr._fox.glb',
    dedupeKey: 'cider_house',
    centerX: -200,
    centerY: 0.34,
    centerZ: -1460,
    rotY: 0,
    scale: 10.8,
    centerMode: 'bboxMinY',
    clearMinX: -350,
    clearMaxX: -50,
    clearMinZ: -1610,
    clearMaxZ: -1310,
    pinColor: '#d97706',
  },
  {
    id: 'maple_lantern',
    label: 'Vinewood Maple Estate',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/maple_lantern_house.glb',
    dedupeKey: 'maple_lantern',
    centerX: 210,
    centerY: 0.28,
    centerZ: -1750,
    rotY: 0,
    scale: 1.9,
    centerMode: 'bboxMinY',
    clearMinX: 36,
    clearMaxX: 384,
    clearMinZ: -1924,
    clearMaxZ: -1576,
    pinColor: '#f59e0b',
  },
  {
    id: 'london_city',
    label: 'London City',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/london_city.glb',
    dedupeKey: 'london_city',
    centerX: 740,
    centerY: 0.26,
    centerZ: -1860,
    rotY: 0,
    scale: 0.62,
    centerMode: 'londonCore',
    groundY: -7.5,
    clearMinX: 480,
    clearMaxX: 1000,
    clearMinZ: -2255,
    clearMaxZ: -1465,
    pinColor: '#059669',
  },

  // --- SE CLUSTER (Towers, Shard, Downtown, Emerald Metro, Tunnel, Proc City 3, Grand Road, Tacos, Industrial, Crossroads, Hong Kong) ---
  {
    id: 'city_building_s4',
    label: 'South Skyline Tower',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/city_building.glb',
    dedupeKey: 'city_building',
    centerX: 205,
    centerY: 0.26,
    centerZ: 215,
    rotY: -Math.PI / 2,
    scale: 0.84,
    centerMode: 'bboxMinY',
    clearMinX: 45,
    clearMaxX: 365,
    clearMinZ: 68,
    clearMaxZ: 362,
    pinColor: '#8b5cf6',
  },
  {
    id: 'free_london_skyscraper',
    label: 'London Shard Skyscraper',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/free_london_skyscraper.glb',
    dedupeKey: 'free_london_skyscraper',
    centerX: 500,
    centerY: 0.32,
    centerZ: 215,
    rotY: 0,
    scale: 2.1,
    centerMode: 'bboxMinY',
    clearMinX: 405,
    clearMaxX: 595,
    clearMinZ: 120,
    clearMaxZ: 310,
    pinColor: '#6366f1',
  },
  {
    id: 'city_building_c2',
    label: 'East Skyline Tower',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/city_building.glb',
    dedupeKey: 'city_building',
    centerX: 785,
    centerY: 0.26,
    centerZ: 215,
    rotY: 0,
    scale: 0.84,
    centerMode: 'bboxMinY',
    clearMinX: 650,
    clearMaxX: 920,
    clearMinZ: 68,
    clearMaxZ: 362,
    pinColor: '#8b5cf6',
  },
  {
    id: 'city_scene',
    label: 'Downtown Metro',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/city_scene.glb',
    dedupeKey: 'city_scene',
    centerX: 1120,
    centerY: 0.24,
    centerZ: 230,
    rotY: 0,
    scale: 2.08,
    centerMode: 'bboxMinY',
    clearMinX: 956,
    clearMaxX: 1284,
    clearMinZ: 56,
    clearMaxZ: 404,
    pinColor: '#6366f1',
  },
  {
    id: 'beautiful_city',
    label: 'Emerald Metro',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/beautiful_city.glb',
    dedupeKey: 'beautiful_city',
    centerX: 1540,
    centerY: 0.24,
    centerZ: 245,
    rotY: -Math.PI / 2,
    scale: 16.5,
    centerMode: 'bboxMinY',
    clearMinX: 1360,
    clearMaxX: 1720,
    clearMinZ: 56,
    clearMaxZ: 434,
    pinColor: '#10b981',
  },
  {
    id: 'tunnel_road_1',
    label: 'La Puerta Tunnel West',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/tunnel_road.glb',
    dedupeKey: 'tunnel_road',
    centerX: -275,
    centerY: 0.22,
    centerZ: 590,
    rotY: 0,
    scale: 46,
    centerMode: 'bboxMinY',
    clearMinX: -392,
    clearMaxX: -158,
    clearMinZ: 565,
    clearMaxZ: 615,
    pinColor: '#334155',
  },
  {
    id: 'tunnel_road_2',
    label: 'La Puerta Tunnel East',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/tunnel_road.glb',
    dedupeKey: 'tunnel_road',
    centerX: 155,
    centerY: 0.22,
    centerZ: 590,
    rotY: 0,
    scale: 46,
    centerMode: 'bboxMinY',
    clearMinX: 38,
    clearMaxX: 272,
    clearMinZ: 565,
    clearMaxZ: 615,
    pinColor: '#334155',
  },
  {
    id: 'procedural_city_3',
    label: 'Southside Metro',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/procedural_city_3.glb',
    dedupeKey: 'proc_city_3',
    centerX: 480,
    centerY: 0.24,
    centerZ: 605,
    rotY: 0,
    scale: 2.25,
    centerMode: 'bboxMinY',
    clearMinX: 298,
    clearMaxX: 662,
    clearMinZ: 414,
    clearMaxZ: 796,
    pinColor: '#f97316',
  },
  {
    id: 'american_road_2',
    label: 'East Harbor Highway',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/american_road.glb',
    dedupeKey: 'american_road',
    centerX: 870,
    centerY: 0.28,
    centerZ: 690,
    rotY: -2.4,
    scale: 0.08,
    centerMode: 'bboxMinY',
    clearMinX: 682,
    clearMaxX: 1058,
    clearMinZ: 428,
    clearMaxZ: 952,
    pinColor: '#0284c7',
  },
  {
    id: 'american_intersection',
    label: 'American Crossroads',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/american_road_intersection.glb',
    dedupeKey: 'american_intersection',
    centerX: 1320,
    centerY: 0.24,
    centerZ: 910,
    rotY: 0,
    scale: 0.085,
    centerMode: 'bboxZeroY',
    groundY: 0.5,
    clearMinX: 1100,
    clearMaxX: 1540,
    clearMinZ: 690,
    clearMaxZ: 1130,
    pinColor: '#3b82f6',
  },
  {
    id: 'hongkong',
    label: 'Hong Kong Metro',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/full_gameready_city_buildings_iii_hongkong.glb',
    dedupeKey: 'hongkong',
    centerX: 1750,
    centerY: 0.24,
    centerZ: 760,
    rotY: 0,
    scale: 2.65,
    centerMode: 'bboxMinY',
    clearMinX: 1584,
    clearMaxX: 1916,
    clearMinZ: 604,
    clearMaxZ: 916,
    pinColor: '#e11d48',
  },
  {
    id: 'grand_road_boulevard',
    label: 'Grand Highway Boulevard',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/road__1_.glb',
    dedupeKey: 'road_1',
    centerX: 195,
    centerY: 0.22,
    centerZ: 960,
    rotY: 0,
    scale: 0.056,
    centerMode: 'bboxMinY',
    clearMinX: 40,
    clearMaxX: 350,
    clearMinZ: 926,
    clearMaxZ: 994,
    pinColor: '#475569',
  },
  {
    id: 'industrial_study',
    label: 'Southside Industrial Works',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/industrial_building__architectural_study.glb',
    dedupeKey: 'industrial_study',
    centerX: 730,
    centerY: 0.28,
    centerZ: 1140,
    rotY: 0,
    scale: 3.35,
    centerMode: 'bboxMinY',
    clearMinX: 580,
    clearMaxX: 880,
    clearMinZ: 1038,
    clearMaxZ: 1242,
    pinColor: '#78716c',
  },
  {
    id: 'tacos',
    label: 'Taco Crossroads',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/tacos.glb',
    dedupeKey: 'tacos',
    centerX: 300,
    centerY: 0.42,
    centerZ: 1340,
    rotY: 0,
    scale: 2.15,
    centerMode: 'none',
    clearMinX: 42,
    clearMaxX: 558,
    clearMinZ: 1088,
    clearMaxZ: 1592,
    pinColor: '#eab308',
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

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'diner',
    label: 'Route 66 Diner',
    position: new THREE.Vector3(-1100, 62, -25),
    target: new THREE.Vector3(-1290, 10, -220),
  },
  {
    id: 'glacier_state',
    label: 'Frostpeak Ice State',
    position: new THREE.Vector3(1720, 125, -1620),
    target: new THREE.Vector3(2150, 18, -2150),
  },
  {
    id: 'desert_state',
    label: 'Bone County Sand Desert',
    position: new THREE.Vector3(-2060, 95, 360),
    target: new THREE.Vector3(-2450, 12, 120),
  },
  {
    id: 'harbor_state',
    label: 'East Harbor Bay',
    position: new THREE.Vector3(2400, 105, 980),
    target: new THREE.Vector3(2740, 16, 760),
  },
  {
    id: 'red_bridge',
    label: 'Glacier Suspension Bridge',
    position: new THREE.Vector3(1140, 82, -1580),
    target: new THREE.Vector3(1410, 16, -1780),
  },
  {
    id: 'nfs_garage',
    label: 'NFS No Limits Garage',
    position: new THREE.Vector3(-880, 48, -20),
    target: new THREE.Vector3(-975, 8, -130),
  },
  {
    id: 'detective_office',
    label: 'Private Detective Office',
    position: new THREE.Vector3(-525, 48, -20),
    target: new THREE.Vector3(-600, 10, -120),
  },
  {
    id: 'street_city_buildings_8',
    label: 'Westside Commercial Row',
    position: new THREE.Vector3(-280, 68, -25),
    target: new THREE.Vector3(-415, 16, -145),
  },
  {
    id: 'russian_apartment',
    label: 'Northside Apartments',
    position: new THREE.Vector3(-340, 68, 520),
    target: new THREE.Vector3(-500, 18, 365),
  },
  {
    id: 'city_road_hub',
    label: 'Central City Road Network',
    position: new THREE.Vector3(-240, 118, -710),
    target: new THREE.Vector3(0, 6, -960),
  },
  {
    id: 'grand_road_boulevard',
    label: 'Grand Highway Boulevard',
    position: new THREE.Vector3(-15, 62, 1120),
    target: new THREE.Vector3(195, 8, 960),
  },
  {
    id: 'tunnel_road_1',
    label: 'La Puerta Tunnel Road',
    position: new THREE.Vector3(-280, 48, 700),
    target: new THREE.Vector3(-80, 6, 590),
  },
  {
    id: 'procedural_city_5',
    label: 'North Metro District',
    position: new THREE.Vector3(240, 145, -850),
    target: new THREE.Vector3(540, 32, -1170),
  },
  {
    id: 'procedural_city_3',
    label: 'Southside Metro',
    position: new THREE.Vector3(250, 112, 825),
    target: new THREE.Vector3(480, 22, 605),
  },
  {
    id: 'forest_mountains',
    label: 'Southwest Forest Valley',
    position: new THREE.Vector3(-990, 98, 1120),
    target: new THREE.Vector3(-1240, 22, 920),
  },
  {
    id: 'scenic_terrain',
    label: 'Northwest Mountain Ridge',
    position: new THREE.Vector3(-560, 145, -1680),
    target: new THREE.Vector3(-840, 28, -1950),
  },
  {
    id: 'warhammer_studio',
    label: 'Warhammer Studio Loft',
    position: new THREE.Vector3(790, 48, -15),
    target: new THREE.Vector3(695, 10, -115),
  },
  {
    id: 'detective_office_east',
    label: 'East Detective Bureau',
    position: new THREE.Vector3(620, 48, -20),
    target: new THREE.Vector3(520, 10, -120),
  },
  {
    id: 'pine_garden',
    label: 'Pine Garden Washitsu',
    position: new THREE.Vector3(-400, 48, -1010),
    target: new THREE.Vector3(-520, 10, -1140),
  },
  {
    id: 'cobalt_loft',
    label: 'Cobalt Loft Showroom',
    position: new THREE.Vector3(-695, 48, -20),
    target: new THREE.Vector3(-780, 10, -130),
  },
  {
    id: 'loft_interior',
    label: 'Westside Modern Loft',
    position: new THREE.Vector3(-685, 52, 240),
    target: new THREE.Vector3(-780, 12, 140),
  },
  {
    id: 'courtyard_house',
    label: 'Vespucci Courtyard Estate',
    position: new THREE.Vector3(-1300, 62, 315),
    target: new THREE.Vector3(-1450, 10, 185),
  },
  {
    id: 'free_london_skyscraper',
    label: 'London Shard Skyscraper',
    position: new THREE.Vector3(345, 145, 365),
    target: new THREE.Vector3(500, 72, 215),
  },
  {
    id: 'hongkong',
    label: 'Hong Kong Metro',
    position: new THREE.Vector3(1510, 125, 960),
    target: new THREE.Vector3(1750, 32, 760),
  },
  {
    id: 'new_york_city',
    label: 'New York City',
    position: new THREE.Vector3(-75, 155, 1950),
    target: new THREE.Vector3(-360, 36, 1700),
  },
  {
    id: 'london_city',
    label: 'London City',
    position: new THREE.Vector3(390, 165, -1500),
    target: new THREE.Vector3(740, 30, -1860),
  },
  {
    id: 'maple_lantern',
    label: 'Vinewood Maple Estate',
    position: new THREE.Vector3(55, 68, -1580),
    target: new THREE.Vector3(210, 12, -1750),
  },
  {
    id: 'industrial_study',
    label: 'Southside Industrial Works',
    position: new THREE.Vector3(560, 62, 1280),
    target: new THREE.Vector3(730, 12, 1140),
  },
  {
    id: 'san_francisco',
    label: 'San Francisco Bay',
    position: new THREE.Vector3(-1280, 170, -1240),
    target: new THREE.Vector3(-1620, 26, -1660),
  },
  {
    id: 'asian_city',
    label: 'Neon Asian City',
    position: new THREE.Vector3(-760, 76, -980),
    target: new THREE.Vector3(-940, 18, -1180),
  },
  {
    id: 'beautiful_city',
    label: 'Emerald Metro',
    position: new THREE.Vector3(1320, 92, 420),
    target: new THREE.Vector3(1540, 24, 245),
  },
  {
    id: 'city_scene',
    label: 'Downtown Metro',
    position: new THREE.Vector3(940, 88, 390),
    target: new THREE.Vector3(1120, 20, 230),
  },
  {
    id: 'city_building_c2',
    label: 'East Skyline Tower',
    position: new THREE.Vector3(620, 112, 385),
    target: new THREE.Vector3(785, 52, 215),
  },
  {
    id: 'art_gallery',
    label: 'Civic Art Gallery',
    position: new THREE.Vector3(110, 56, -65),
    target: new THREE.Vector3(245, 12, -200),
  },
  {
    id: 'cider_house',
    label: 'Northside Cider House',
    position: new THREE.Vector3(-310, 50, -1320),
    target: new THREE.Vector3(-200, 12, -1460),
  },
  {
    id: 'american_intersection',
    label: 'American Crossroads',
    position: new THREE.Vector3(1090, 112, 1120),
    target: new THREE.Vector3(1320, 8, 910),
  },
  {
    id: 'american_road_1',
    label: 'American Hill Highway',
    position: new THREE.Vector3(485, 84, -410),
    target: new THREE.Vector3(685, 12, -640),
  },
  {
    id: 'american_road_2',
    label: 'East Harbor Highway',
    position: new THREE.Vector3(660, 84, 895),
    target: new THREE.Vector3(870, 12, 690),
  },
  {
    id: 'forest_road_2',
    label: 'Night Forest Parkway',
    position: new THREE.Vector3(-1290, 48, 1340),
    target: new THREE.Vector3(-1140, 8, 1460),
  },
  {
    id: 'vespucci',
    label: 'Vespucci Coast',
    position: new THREE.Vector3(-1640, 24, 340),
    target: new THREE.Vector3(-1740, 8, 80),
  },
  {
    id: 'burgerpiz',
    label: 'Burger & Pizza',
    position: new THREE.Vector3(-550, 62, -530),
    target: new THREE.Vector3(-720, 8, -740),
  },
  {
    id: 'tacos',
    label: 'Taco Crossroads',
    position: new THREE.Vector3(140, 58, 1180),
    target: new THREE.Vector3(300, 8, 1340),
  },
  {
    id: 'trailer_park',
    label: 'Trailer Park',
    position: new THREE.Vector3(-625, 60, 875),
    target: new THREE.Vector3(-780, 8, 740),
  },
  {
    id: 'laundry',
    label: 'City 2 Laundry',
    position: new THREE.Vector3(1035, 58, -100),
    target: new THREE.Vector3(1180, 8, -250),
  },
  {
    id: 'laundry_copy',
    label: 'State 4 Laundry',
    position: new THREE.Vector3(-605, 58, 1350),
    target: new THREE.Vector3(-480, 8, 1220),
  },
  {
    id: 'laundry_props',
    label: 'Laundry Plaza',
    position: new THREE.Vector3(-995, 52, 345),
    target: new THREE.Vector3(-1120, 8, 225),
  },
  {
    id: 'vinewood',
    label: 'Vinewood Hills',
    position: new THREE.Vector3(-680, 78, -1180),
    target: new THREE.Vector3(-420, 18, -1450),
  },
  {
    id: 'island',
    label: 'Blue Island',
    position: new THREE.Vector3(1680, 48, -660),
    target: new THREE.Vector3(1920, 3, -740),
  },
];

export function sanAndreasCoastRadius(x: number, z: number): number {
  const ang = Math.atan2(z, x);
  return (
    3560 +
    Math.sin(ang * 3 + 0.5) * 210 +
    Math.cos(ang * 5 - 1.1) * 135 +
    Math.sin(ang * 2 + 2.2) * 165
  );
}

export function isInGlacierState(x: number, z: number): boolean {
  return Math.hypot(x - GLACIER_STATE.centerX, z - GLACIER_STATE.centerZ) <= GLACIER_STATE.radius;
}

export function isInDesertState(x: number, z: number): boolean {
  return (
    x >= DESERT_STATE.minX &&
    x <= DESERT_STATE.maxX &&
    z >= DESERT_STATE.minZ &&
    z <= DESERT_STATE.maxZ &&
    !isInCustomDistrict(x, z, 28)
  );
}

export function terrainHeightAt(x: number, z: number): number {
  const distBlueOcean = Math.hypot(x - BLUE_ISLAND.oceanCenterX, z - BLUE_ISLAND.oceanCenterZ);
  if (distBlueOcean < BLUE_ISLAND.oceanRadius) {
    const distIsland = Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ);
    if (distIsland < BLUE_ISLAND.islandRadius) {
      const shoreT = THREE.MathUtils.clamp((BLUE_ISLAND.islandRadius - distIsland) / 38, 0, 1);
      const interiorBump =
        Math.sin(x * 0.025) * Math.cos(z * 0.025) * 1.4 * Math.max(0, 1 - distIsland / 120);
      return THREE.MathUtils.lerp(-3.5, 2.2 + Math.max(0, interiorBump), shoreT);
    }
    const basinT = THREE.MathUtils.clamp((BLUE_ISLAND.oceanRadius - distBlueOcean) / 70, 0, 1);
    return THREE.MathUtils.lerp(0, -8.5, basinT);
  }

  // East Harbor Bay & Island
  const distHarborOcean = Math.hypot(x - HARBOR_STATE.oceanCenterX, z - HARBOR_STATE.oceanCenterZ);
  if (distHarborOcean < HARBOR_STATE.oceanRadius) {
    const distHarborIsland = Math.hypot(
      x - HARBOR_STATE.islandCenterX,
      z - HARBOR_STATE.islandCenterZ,
    );
    if (distHarborIsland < HARBOR_STATE.islandRadius) {
      const shoreT = THREE.MathUtils.clamp((HARBOR_STATE.islandRadius - distHarborIsland) / 48, 0, 1);
      return THREE.MathUtils.lerp(-4.0, 1.8, shoreT);
    }
    const basinT = THREE.MathUtils.clamp((HARBOR_STATE.oceanRadius - distHarborOcean) / 85, 0, 1);
    return THREE.MathUtils.lerp(0, -9.5, basinT);
  }

  // Glacial Bay Channel separating NE Glacier State from mainland (crossed by Suspension Bridge!)
  const inGlacierBay =
    x >= 1140 &&
    x <= 1650 &&
    z >= -2150 &&
    z <= -1350 &&
    Math.hypot(x - 1395, z - -1780) < 310;
  if (inGlacierBay) {
    return -7.5;
  }

  const radial = Math.hypot(x, z);
  const coastR = sanAndreasCoastRadius(x, z);
  if (radial > coastR - 80) {
    const coastDepth = THREE.MathUtils.clamp((radial - (coastR - 80)) / 210, 0, 1);
    return THREE.MathUtils.lerp(0, -13.5, coastDepth);
  }

  // Main expressway corridors & all real GLB district footprints remain cleanly flat
  const inEWCorridor = x >= -2900 && x <= 2900 && Math.abs(z) <= 265;
  const inNSCorridor = z >= -2900 && z <= 2900 && Math.abs(x) <= 265;

  if (inEWCorridor || inNSCorridor || isInCustomDistrict(x, z, 52)) {
    return 0;
  }

  // Flat urban/suburban build zones & state town centers
  const distGlacierTown = Math.hypot(x - GLACIER_STATE.centerX, z - GLACIER_STATE.centerZ);
  if (distGlacierTown < 680) {
    return 0;
  }
  if (
    x >= -2650 &&
    x <= -1750 &&
    z >= -1050 &&
    z <= 1150
  ) {
    // Flat desert highway & oasis town strip, gentle sand dunes outside it
    const desertTownCore = Math.abs(z) < 420 || Math.abs(x - -2200) < 320;
    if (desertTownCore) return 0;
  }

  // Keep all connecting tar road spurs flat
  if (
    (x >= -460 && x <= -110 && z >= -990 && z <= -18) ||
    (x >= -1080 && x <= -180 && z >= -1010 && z <= -890) ||
    (x >= -1020 && x <= -910 && z >= -1580 && z <= -940) ||
    (x >= -1460 && x <= -1360 && z >= -1260 && z <= -920) ||
    (x >= -740 && x <= -640 && z >= 0 && z <= 520) ||
    (x >= -1140 && x <= -340 && z >= 440 && z <= 525) ||
    (x >= -405 && x <= -320 && z >= 460 && z <= 990) ||
    (x >= -400 && x <= 60 && z >= 910 && z <= 1000) ||
    (x >= -1140 && x <= -1040 && z >= 900 && z <= 1495) ||
    (x >= -1040 && x <= 40 && z >= 1420 && z <= 1500) ||
    (x >= 210 && x <= 300 && z >= -1010 && z <= -320) ||
    (x >= 420 && x <= 640 && z >= -420 && z <= 0) ||
    (x >= 25 && x <= 560 && z >= -1800 && z <= -1320) ||
    (x >= 1220 && x <= 1320 && z >= 0 && z <= 820) ||
    (x >= 1020 && x <= 1620 && z >= 560 && z <= 820) ||
    (x >= 140 && x <= 1120 && z >= 560 && z <= 1180) ||
    (x >= 1560 && x <= 2300 && z >= -1840 && z <= -1720) ||
    (x >= 2090 && x <= 2210 && z >= -2450 && z <= -1650) ||
    (x >= 1650 && x <= 2650 && z >= 710 && z <= 810) ||
    (x >= 1000 && x <= 1100 && z >= -1830 && z <= -700) ||
    (x >= 880 && x <= 1400 && z >= -780 && z <= -700) ||
    (x >= 1240 && x <= 2000 && z >= 710 && z <= 810)
  ) {
    return 0;
  }

  let minCurveDist = Infinity;
  for (const cr of ALL_CURVED_ROADS) {
    const d = distanceToCurveSamples(x, z, cr.samples);
    if (d < minCurveDist) minCurveDist = d;
  }
  if (minCurveDist < 42) {
    return 0;
  }

  // Flat urban ring for GitHub GLB suburban blocks around central metro
  if (
    Math.abs(x) < 1680 &&
    Math.abs(z) < 1580 &&
    !(x < -1250 && z < -1100)
  ) {
    return 0;
  }

  const dxEW = Math.max(0, Math.abs(z) - 265);
  const dxNS = Math.max(0, Math.abs(x) - 265);
  const distGrid = Math.min(dxEW, dxNS);
  const distFromCurve = Math.max(0, minCurveDist - 42);
  const distFromCore = Math.min(distGrid, distFromCurve);
  const blend = THREE.MathUtils.clamp(distFromCore / 180, 0, 1);

  const coastTaper = THREE.MathUtils.clamp((coastR - 90 - radial) / 260, 0, 1);

  // Desert sand dunes in West/SW
  if (x < -1750) {
    const dune =
      Math.sin(x * 0.0065 + z * 0.0032) * 14 +
      Math.cos(z * 0.0085 - x * 0.002) * 9 +
      16;
    return Math.max(0, dune * blend * coastTaper);
  }

  // Glacier ice peaks in North-East Frostpeak State
  if (isInGlacierState(x, z)) {
    const glacierBlend = THREE.MathUtils.clamp((distGlacierTown - 680) / 190, 0, 1);
    const icePeaks =
      (Math.abs(Math.sin(x * 0.0075) * Math.cos(z * 0.0072)) * 58 +
        Math.sin(x * 0.015) * 14 +
        24) *
      glacierBlend;
    return Math.max(0, icePeaks * coastTaper);
  }

  const northBias = z < -250 ? 1.45 : 0.95;
  const hills =
    (Math.sin(x * 0.0045) * Math.cos(z * 0.0052) * 38 +
      Math.sin(x * 0.012 + 1.4) * Math.sin(z * 0.011) * 18 +
      34) *
    northBias;

  return Math.max(0, hills * blend * blend * coastTaper);
}

export function isOnPavedSurface(x: number, z: number, margin = 0): boolean {
  const radial = Math.hypot(x, z);
  const coastR = sanAndreasCoastRadius(x, z);
  if (radial > coastR - 72 - margin) {
    return true;
  }

  const distOcean = Math.hypot(x - BLUE_ISLAND.oceanCenterX, z - BLUE_ISLAND.oceanCenterZ);
  const distIsland = Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ);
  if (distOcean < BLUE_ISLAND.oceanRadius && distIsland > BLUE_ISLAND.islandRadius - 18) {
    return true;
  }
  if (Math.abs(distIsland - 110) < 14 + margin) return true;
  if (
    z >= BLUE_ISLAND.bridgeZ - 18 - margin &&
    z <= BLUE_ISLAND.bridgeZ + 18 + margin &&
    x >= 1220 &&
    x <= 1940
  ) {
    return true;
  }

  // Harbor Bay & Bridge
  const distHarborOcean = Math.hypot(x - HARBOR_STATE.oceanCenterX, z - HARBOR_STATE.oceanCenterZ);
  const distHarborIsland = Math.hypot(x - HARBOR_STATE.islandCenterX, z - HARBOR_STATE.islandCenterZ);
  if (distHarborOcean < HARBOR_STATE.oceanRadius && distHarborIsland > HARBOR_STATE.islandRadius - 22) {
    return true;
  }
  if (
    z >= HARBOR_STATE.bridgeZ - 18 - margin &&
    z <= HARBOR_STATE.bridgeZ + 18 + margin &&
    x >= 1880 &&
    x <= 2960
  ) {
    return true;
  }

  // Glacier Bay & Suspension Bridge
  if (Math.hypot(x - 1395, z - -1780) < 310 + margin) {
    return true;
  }
  if (
    z >= GLACIER_STATE.bridgeZ - 20 - margin &&
    z <= GLACIER_STATE.bridgeZ + 20 + margin &&
    x >= 960 &&
    x <= 2450
  ) {
    return true;
  }
  if (
    x >= 2150 - 22 - margin &&
    x <= 2150 + 22 + margin &&
    z >= -2600 &&
    z <= -1600
  ) {
    return true;
  }

  for (const cr of ALL_CURVED_ROADS) {
    const roadHalf = cr.width * 0.5 + cr.sidewalk + margin;
    if (distanceToCurveSamples(x, z, cr.samples) <= roadHalf) {
      return true;
    }
  }

  if (x >= -2850 && x <= 2850 && Math.abs(z) <= HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH + margin) {
    return true;
  }
  if (z >= -2850 && z <= 2850 && Math.abs(x) <= HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH + margin) {
    return true;
  }

  if (isInCustomDistrict(x, z, margin + 10)) {
    return true;
  }

  // Desert North-South Boulevard (-2200, -1000..1100)
  if (Math.abs(x - -2200) <= 22 + margin && z >= -1050 && z <= 1100) {
    return true;
  }

  if (
    (Math.abs(x - -145) <= 22 + margin && z >= -340 && z <= 0) ||
    (Math.abs(z - -320) <= 22 + margin && x >= -410 && x <= -145) ||
    (Math.abs(x - -400) <= 22 + margin && z >= -980 && z <= -320) ||
    (Math.abs(z - -960) <= 22 + margin && x >= -410 && x <= -215) ||
    (Math.abs(z - -1000) <= 22 + margin && x >= -1060 && x <= -215) ||
    (Math.abs(x - -520) <= 22 + margin && z >= -1080 && z <= -1000) ||
    (Math.abs(x - -965) <= 22 + margin && z >= -1560 && z <= -1000) ||
    (Math.abs(x - -1410) <= 22 + margin && z >= -1240 && z <= -940) ||
    (Math.abs(x - -1290) <= 22 + margin && z >= -60 && z <= 0) ||
    (Math.abs(x - -975) <= 22 + margin && z >= -60 && z <= 0) ||
    (Math.abs(x - -780) <= 22 + margin && z >= -60 && z <= 68) ||
    (Math.abs(x - -600) <= 22 + margin && z >= -60 && z <= 0) ||
    (Math.abs(x - -415) <= 22 + margin && z >= -55 && z <= 0) ||
    (Math.abs(x - -1450) <= 22 + margin && z >= 0 && z <= 70) ||
    (Math.abs(x - -700) <= 22 + margin && z >= 0 && z <= 500) ||
    (Math.abs(z - 490) <= 22 + margin && x >= -1120 && x <= -360) ||
    (Math.abs(x - -365) <= 22 + margin && z >= 490 && z <= 975) ||
    (Math.abs(z - 960) <= 22 + margin && x >= -375 && x <= 620) ||
    (Math.abs(x - -1090) <= 22 + margin && z >= 900 && z <= 1460) ||
    (Math.abs(z - 1460) <= 22 + margin && x >= -1090 && x <= 25) ||
    (Math.abs(x - 245) <= 22 + margin && z >= -60 && z <= 0) ||
    (Math.abs(x - 520) <= 22 + margin && z >= -65 && z <= 0) ||
    (Math.abs(x - 695) <= 22 + margin && z >= -60 && z <= 0) ||
    (Math.abs(x - 1180) <= 22 + margin && z >= -55 && z <= 0) ||
    (Math.abs(x - 255) <= 22 + margin && z >= -980 && z <= -340) ||
    (Math.abs(z - -960) <= 22 + margin && x >= 210 && x <= 300) ||
    (Math.abs(z - -380) <= 22 + margin && x >= 420 && x <= 620) ||
    (Math.abs(x - 615) <= 22 + margin && z >= -385 && z <= 0) ||
    (Math.abs(x - 50) <= 22 + margin && z >= -1760 && z <= -1350) ||
    (Math.abs(x - 445) <= 22 + margin && z >= -1760 && z <= -1360) ||
    (Math.abs(x - 205) <= 22 + margin && z >= 0 && z <= 85) ||
    (Math.abs(x - 500) <= 22 + margin && z >= 0 && z <= 135) ||
    (Math.abs(x - 785) <= 22 + margin && z >= 0 && z <= 85) ||
    (Math.abs(x - 1120) <= 22 + margin && z >= 0 && z <= 75) ||
    (Math.abs(x - 1540) <= 22 + margin && z >= 0 && z <= 75) ||
    (Math.abs(x - 1270) <= 22 + margin && z >= 0 && z <= 760) ||
    (Math.abs(x - 565) <= 22 + margin && z >= 780 && z <= 1160) ||
    (Math.abs(x - 1050) <= 22 + margin && z >= -1780 && z <= -740) ||
    (Math.abs(z - -740) <= 22 + margin && x >= 900 && x <= 1360) ||
    (Math.abs(z - 760) <= 22 + margin && x >= 1270 && x <= 1950)
  ) {
    return true;
  }

  return false;
}

export function describeCameraContext(x: number, z: number): string {
  if (Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ) < 350) {
    return 'Blue Island';
  }
  if (isInGlacierState(x, z)) {
    return 'Frostpeak Ice State';
  }
  if (Math.hypot(x - HARBOR_STATE.islandCenterX, z - HARBOR_STATE.islandCenterZ) < 520) {
    return 'East Harbor Bay';
  }
  if (x <= DESERT_STATE.maxX) {
    return 'Bone County Sand Desert';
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
  if (x < -1200 && Math.abs(z) < 650) return 'Vespucci Coast';
  if (z < -1100 && x < 300) return 'Vinewood Hills';
  return 'La Puerta Freeway';
}
