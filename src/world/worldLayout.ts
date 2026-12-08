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
  | 'vinewood';

export interface CameraPreset {
  id: WorldZoneId;
  label: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
}

// Massive 5.6 km x 5.6 km San Andreas Coastal Island surrounded by Pacific Ocean
export const WORLD_HALF_EXTENT = 2800;

export const HIGHWAY_WIDTH = 34;
export const STREET_WIDTH = 26;
export const SIDEWALK_WIDTH = 4.2;

// ============================================================================
// SWEEPING CURVED GTA / CPM LOS SANTOS BOULEVARDS & COASTAL FREEWAY LOOPS
// ============================================================================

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

export const BAYFRONT_PARKWAY_POINTS: ReadonlyArray<[number, number]> = [
  [-960, -720],
  [-1140, -920],
  [-1320, -980],
  [-1640, -880],
  [-1660, -560],
  [-1460, -340],
  [-1160, -340],
];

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
  { id: 'vespucci', width: 26, sidewalk: 4.4, samples: VESPUCCI_CURVE_SAMPLES, hasMedian: false },
  { id: 'lapuerta', width: 28, sidewalk: 3.8, samples: LA_PUERTA_CURVE_SAMPLES, hasMedian: false },
  { id: 'vinewood', width: 24, sidewalk: 3.6, samples: VINEWOOD_CURVE_SAMPLES, hasMedian: false },
  { id: 'bayfront', width: 25, sidewalk: 4.0, samples: BAYFRONT_CURVE_SAMPLES, hasMedian: false },
  { id: 'southcoast', width: 26, sidewalk: 4.0, samples: SOUTH_COAST_CURVE_SAMPLES, hasMedian: false },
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

// ============================================================================
// ALL 46 REAL-TIME SUPABASE GLB CITIES, ROADS, TERRAINS & BUILDINGS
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
  // --- ORIGINAL 7 SUPABASE NEIGHBORHOODS (SCALED UP TO LARGE CPM SIZE) ---
  {
    id: 'burgerpiz',
    label: 'Burger & Pizza Plaza',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/burgerpiz.glb',
    dedupeKey: 'burgerpiz',
    centerX: -640,
    centerY: 0.42,
    centerZ: -560,
    rotY: 0,
    scale: 1.5,
    centerMode: 'none',
    clearMinX: -960,
    clearMaxX: -340,
    clearMinZ: -770,
    clearMaxZ: -350,
    pinColor: '#f97316',
  },
  {
    id: 'diner',
    label: 'Route 66 Diner',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/diner.glb',
    dedupeKey: 'diner',
    centerX: -980,
    centerY: 0.52,
    centerZ: -180,
    rotY: 0,
    scale: 2.15,
    centerMode: 'none',
    clearMinX: -1108,
    clearMaxX: -852,
    clearMinZ: -308,
    clearMaxZ: -52,
    pinColor: '#ef4444',
  },
  {
    id: 'laundry_copy',
    label: 'State 4 Laundromat',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/laundry%20(1).glb',
    dedupeKey: 'laundry_main',
    centerX: -395,
    centerY: 0.42,
    centerZ: 965,
    rotY: 0,
    scale: 1.45,
    centerMode: 'none',
    clearMinX: -540,
    clearMaxX: -47,
    clearMinZ: 769,
    clearMaxZ: 1132,
    pinColor: '#38bdf8',
  },
  {
    id: 'laundry',
    label: 'City 2 Laundromat',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/laundry.glb',
    dedupeKey: 'laundry_main',
    centerX: 1045,
    centerY: 0.42,
    centerZ: -187,
    rotY: 0,
    scale: 1.32,
    centerMode: 'none',
    clearMinX: 847,
    clearMaxX: 1362,
    clearMinZ: -359,
    clearMaxZ: -29,
    pinColor: '#0ea5e9',
  },
  {
    id: 'laundry_props',
    label: 'Westside Laundry & Props',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/laundry_props.glb',
    dedupeKey: 'laundry_props',
    centerX: -980,
    centerY: 0.42,
    centerZ: 175,
    rotY: 0,
    scale: 1.85,
    centerMode: 'none',
    clearMinX: -1110,
    clearMaxX: -850,
    clearMinZ: 47,
    clearMaxZ: 303,
    pinColor: '#06b6d4',
  },
  {
    id: 'tacos',
    label: 'Taco Crossroads',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/tacos.glb',
    dedupeKey: 'tacos',
    centerX: 225,
    centerY: 0.42,
    centerZ: 1020,
    rotY: 0,
    scale: 1.65,
    centerMode: 'none',
    clearMinX: 27,
    clearMaxX: 423,
    clearMinZ: 828,
    clearMaxZ: 1212,
    pinColor: '#eab308',
  },
  {
    id: 'trailer_park',
    label: 'San Andreas Trailer Park',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/trailer_park.glb',
    dedupeKey: 'trailer_park',
    centerX: -680,
    centerY: 1.0,
    centerZ: 580,
    rotY: 0,
    scale: 1.85,
    centerMode: 'none',
    clearMinX: -810,
    clearMaxX: -550,
    clearMinZ: 412,
    clearMaxZ: 748,
    pinColor: '#22c55e',
  },

  // --- PREVIOUS 10 CITY234 SUPABASE DISTRICTS ---
  {
    id: 'san_francisco',
    label: 'San Francisco Bay',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/car_driving_simulator_sf_-_san_francisco.glb',
    dedupeKey: 'san_francisco',
    centerX: -1540,
    centerY: 0.28,
    centerZ: -1340,
    rotY: 0,
    scale: 0.58,
    centerMode: 'sfCore',
    groundY: 42.0,
    clearMinX: -1905,
    clearMaxX: -1175,
    clearMinZ: -1695,
    clearMaxZ: -985,
    pinColor: '#f43f5e',
  },
  {
    id: 'asian_city',
    label: 'Neon Asian City',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/asian_city_scene_42MB.glb',
    dedupeKey: 'asian_city',
    centerX: -990,
    centerY: 0.24,
    centerZ: -940,
    rotY: 0.14,
    scale: 12.2,
    centerMode: 'bboxZeroY',
    groundY: 0,
    clearMinX: -1140,
    clearMaxX: -840,
    clearMinZ: -1054,
    clearMaxZ: -826,
    pinColor: '#ec4899',
  },
  {
    id: 'beautiful_city',
    label: 'Emerald Metro',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/beautiful_city.glb',
    dedupeKey: 'beautiful_city',
    centerX: 1220,
    centerY: 0.24,
    centerZ: 220,
    rotY: -Math.PI / 2,
    scale: 12.6,
    centerMode: 'bboxMinY',
    clearMinX: 1083,
    clearMaxX: 1357,
    clearMinZ: 76,
    clearMaxZ: 364,
    pinColor: '#10b981',
  },
  {
    id: 'city_scene',
    label: 'Downtown Metro',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/city_scene.glb',
    dedupeKey: 'city_scene',
    centerX: 830,
    centerY: 0.24,
    centerZ: 170,
    rotY: 0,
    scale: 1.58,
    centerMode: 'bboxMinY',
    clearMinX: 706,
    clearMaxX: 954,
    clearMinZ: 38,
    clearMaxZ: 302,
    pinColor: '#6366f1',
  },
  {
    id: 'city_building_c2',
    label: 'East Skyline Tower',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/city_building.glb',
    dedupeKey: 'city_building',
    centerX: 560,
    centerY: 0.26,
    centerZ: 145,
    rotY: 0,
    scale: 0.56,
    centerMode: 'bboxMinY',
    clearMinX: 470,
    clearMaxX: 650,
    clearMinZ: 47,
    clearMaxZ: 243,
    pinColor: '#8b5cf6',
  },
  {
    id: 'city_building_c3',
    label: 'North Skyline Tower',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/city_building.glb',
    dedupeKey: 'city_building',
    centerX: -215,
    centerY: 0.26,
    centerZ: -520,
    rotY: Math.PI / 2,
    scale: 0.54,
    centerMode: 'bboxMinY',
    clearMinX: -300,
    clearMaxX: -130,
    clearMinZ: -605,
    clearMaxZ: -435,
    pinColor: '#8b5cf6',
  },
  {
    id: 'city_building_s4',
    label: 'South Skyline Tower',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/city_building.glb',
    dedupeKey: 'city_building',
    centerX: 150,
    centerY: 0.26,
    centerZ: 185,
    rotY: -Math.PI / 2,
    scale: 0.56,
    centerMode: 'bboxMinY',
    clearMinX: 44,
    clearMaxX: 256,
    clearMinZ: 87,
    clearMaxZ: 283,
    pinColor: '#8b5cf6',
  },
  {
    id: 'art_gallery',
    label: 'Civic Art Gallery',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/art_gallery.glb',
    dedupeKey: 'art_gallery',
    centerX: 220,
    centerY: 0.34,
    centerZ: -160,
    rotY: 0,
    scale: 3.8,
    centerMode: 'bboxZeroY',
    groundY: -2.2,
    clearMinX: 105,
    clearMaxX: 335,
    clearMinZ: -275,
    clearMaxZ: -45,
    pinColor: '#f59e0b',
  },
  {
    id: 'cider_house',
    label: 'Northside Cider House',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/apple_cider_basement_-_fantastic_mr._fox.glb',
    dedupeKey: 'cider_house',
    centerX: 130,
    centerY: 0.34,
    centerZ: -1040,
    rotY: 0,
    scale: 7.6,
    centerMode: 'bboxMinY',
    clearMinX: 25,
    clearMaxX: 235,
    clearMinZ: -1145,
    clearMaxZ: -935,
    pinColor: '#d97706',
  },
  {
    id: 'american_intersection',
    label: 'American Crossroads',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/american_road_intersection.glb',
    dedupeKey: 'american_intersection',
    centerX: 990,
    centerY: 0.24,
    centerZ: 745,
    rotY: 0,
    scale: 0.068,
    centerMode: 'bboxZeroY',
    groundY: 0.5,
    clearMinX: 815,
    clearMaxX: 1165,
    clearMinZ: 570,
    clearMaxZ: 920,
    pinColor: '#3b82f6',
  },
  {
    id: 'american_road_1',
    label: 'American Hill Highway',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/american_road.glb',
    dedupeKey: 'american_road',
    centerX: 650,
    centerY: 0.28,
    centerZ: -460,
    rotY: 0.35,
    scale: 0.065,
    centerMode: 'bboxMinY',
    clearMinX: 475,
    clearMaxX: 825,
    clearMinZ: -670,
    clearMaxZ: -250,
    pinColor: '#0284c7',
  },
  {
    id: 'american_road_2',
    label: 'East Harbor Highway',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/american_road.glb',
    dedupeKey: 'american_road',
    centerX: 645,
    centerY: 0.28,
    centerZ: 560,
    rotY: -2.4,
    scale: 0.064,
    centerMode: 'bboxMinY',
    clearMinX: 495,
    clearMaxX: 795,
    clearMinZ: 350,
    clearMaxZ: 770,
    pinColor: '#0284c7',
  },
  {
    id: 'forest_road_1',
    label: 'Night Forest Parkway',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/a_forest_3_with_a_road_at_night_for_game.glb',
    dedupeKey: 'forest_night_road',
    centerX: -1140,
    centerY: 0.22,
    centerZ: 1140,
    rotY: 0,
    scale: 7.8,
    centerMode: 'bboxZeroY',
    groundY: -0.06,
    clearMinX: -1220,
    clearMaxX: -1060,
    clearMinZ: 1095,
    clearMaxZ: 1185,
    pinColor: '#15803d',
  },
  {
    id: 'forest_road_2',
    label: 'Pine Forest Mid',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/a_forest_3_with_a_road_at_night_for_game.glb',
    dedupeKey: 'forest_night_road',
    centerX: -994,
    centerY: 0.22,
    centerZ: 1140,
    rotY: 0,
    scale: 7.8,
    centerMode: 'bboxZeroY',
    groundY: -0.06,
    clearMinX: -1070,
    clearMaxX: -914,
    clearMinZ: 1095,
    clearMaxZ: 1185,
    pinColor: '#15803d',
  },
  {
    id: 'forest_road_3',
    label: 'Pine Forest East',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/a_forest_3_with_a_road_at_night_for_game.glb',
    dedupeKey: 'forest_night_road',
    centerX: -848,
    centerY: 0.22,
    centerZ: 1140,
    rotY: 0,
    scale: 7.8,
    centerMode: 'bboxZeroY',
    groundY: -0.06,
    clearMinX: -924,
    clearMaxX: -768,
    clearMinZ: 1095,
    clearMaxZ: 1185,
    pinColor: '#15803d',
  },

  // --- SECOND 10 CITY234 SUPABASE DISTRICTS ---
  {
    id: 'nfs_garage',
    label: 'NFS No Limits Garage',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/nfs_no_limits_current_garage.glb',
    dedupeKey: 'nfs_garage',
    centerX: -760,
    centerY: 0.34,
    centerZ: -100,
    rotY: 0,
    scale: 195,
    centerMode: 'bboxMinY',
    clearMinX: -820,
    clearMaxX: -700,
    clearMinZ: -160,
    clearMaxZ: -40,
    pinColor: '#f43f5e',
  },
  {
    id: 'cobalt_loft',
    label: 'Cobalt Loft Showroom',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/cobalt_loft.glb',
    dedupeKey: 'cobalt_loft',
    centerX: -625,
    centerY: 0.34,
    centerZ: -100,
    rotY: 0,
    scale: 3.8,
    centerMode: 'bboxMinY',
    clearMinX: -681,
    clearMaxX: -569,
    clearMinZ: -156,
    clearMaxZ: -44,
    pinColor: '#0284c7',
  },
  {
    id: 'loft_interior',
    label: 'Westside Modern Loft',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/loft_interior_6_for_free.glb',
    dedupeKey: 'loft_interior',
    centerX: -685,
    centerY: 0.34,
    centerZ: 115,
    rotY: 0,
    scale: 2.45,
    centerMode: 'bboxMinY',
    clearMinX: -743,
    clearMaxX: -627,
    clearMinZ: 57,
    clearMaxZ: 173,
    pinColor: '#14b8a6',
  },
  {
    id: 'free_london_skyscraper',
    label: 'London Shard Skyscraper',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/free_london_skyscraper.glb',
    dedupeKey: 'free_london_skyscraper',
    centerX: 360,
    centerY: 0.32,
    centerZ: 195,
    rotY: 0,
    scale: 1.42,
    centerMode: 'bboxMinY',
    clearMinX: 296,
    clearMaxX: 424,
    clearMinZ: 131,
    clearMaxZ: 259,
    pinColor: '#6366f1',
  },
  {
    id: 'courtyard_house',
    label: 'Vespucci Courtyard Estate',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/modern_courtyard_house_stage_scence.glb',
    dedupeKey: 'courtyard_house',
    centerX: -1280,
    centerY: 0.28,
    centerZ: 130,
    rotY: Math.PI / 2,
    scale: 2.5,
    centerMode: 'bboxMinY',
    clearMinX: -1375,
    clearMaxX: -1185,
    clearMinZ: 44,
    clearMaxZ: 216,
    pinColor: '#a855f7',
  },
  {
    id: 'industrial_study',
    label: 'Southside Industrial Works',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/industrial_building__architectural_study.glb',
    dedupeKey: 'industrial_study',
    centerX: 565,
    centerY: 0.28,
    centerZ: 895,
    rotY: 0,
    scale: 2.35,
    centerMode: 'bboxMinY',
    clearMinX: 461,
    clearMaxX: 669,
    clearMinZ: 825,
    clearMaxZ: 965,
    pinColor: '#78716c',
  },
  {
    id: 'maple_lantern',
    label: 'Vinewood Maple Estate',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/maple_lantern_house.glb',
    dedupeKey: 'maple_lantern',
    centerX: 185,
    centerY: 0.28,
    centerZ: -1310,
    rotY: 0,
    scale: 1.32,
    centerMode: 'bboxMinY',
    clearMinX: 65,
    clearMaxX: 305,
    clearMinZ: -1430,
    clearMaxZ: -1190,
    pinColor: '#f59e0b',
  },
  {
    id: 'hongkong',
    label: 'Hong Kong Metro',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/full_gameready_city_buildings_iii_hongkong.glb',
    dedupeKey: 'hongkong',
    centerX: 1350,
    centerY: 0.24,
    centerZ: 620,
    rotY: 0,
    scale: 2.05,
    centerMode: 'bboxMinY',
    clearMinX: 1222,
    clearMaxX: 1478,
    clearMinZ: 500,
    clearMaxZ: 740,
    pinColor: '#e11d48',
  },
  {
    id: 'new_york_city',
    label: 'New York City',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/new_york_city.glb',
    dedupeKey: 'new_york_city',
    centerX: -280,
    centerY: 0.24,
    centerZ: 1320,
    rotY: 0,
    scale: 1.48,
    centerMode: 'bboxMinY',
    clearMinX: -478,
    clearMaxX: -82,
    clearMinZ: 1158,
    clearMaxZ: 1482,
    pinColor: '#2563eb',
  },
  {
    id: 'london_city',
    label: 'London City',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/london_city.glb',
    dedupeKey: 'london_city',
    centerX: 620,
    centerY: 0.26,
    centerZ: -1420,
    rotY: 0,
    scale: 0.48,
    centerMode: 'londonCore',
    groundY: -7.5,
    clearMinX: 420,
    clearMaxX: 820,
    clearMinZ: -1725,
    clearMaxZ: -1115,
    pinColor: '#059669',
  },

  // --- LATEST 13 CITY234 REAL CITIES, CONNECTED ROADS & TERRAINS ---
  {
    id: 'detective_office',
    label: 'Private Detective Office',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/private_detectives_office.glb',
    dedupeKey: 'detective_office',
    centerX: -495,
    centerY: 0.32,
    centerZ: -95,
    rotY: 0,
    scale: 7.6,
    centerMode: 'bboxMinY',
    clearMinX: -545,
    clearMaxX: -445,
    clearMinZ: -145,
    clearMaxZ: -45,
    pinColor: '#f59e0b',
  },
  {
    id: 'detective_office_east',
    label: 'East Detective Bureau',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/private_detectives_office%20(1).glb',
    dedupeKey: 'detective_office_1',
    centerX: 415,
    centerY: 0.32,
    centerZ: -105,
    rotY: Math.PI,
    scale: 7.6,
    centerMode: 'bboxMinY',
    clearMinX: 365,
    clearMaxX: 465,
    clearMinZ: -153,
    clearMaxZ: -57,
    pinColor: '#d97706',
  },
  {
    id: 'street_city_buildings_8',
    label: 'Westside Commercial Row',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/street_city_buildings_8.glb',
    dedupeKey: 'street_city_8',
    centerX: -355,
    centerY: 0.28,
    centerZ: -110,
    rotY: 0,
    scale: 6.0,
    centerMode: 'bboxMinY',
    clearMinX: -419,
    clearMaxX: -291,
    clearMinZ: -186,
    clearMaxZ: -34,
    pinColor: '#3b82f6',
  },
  {
    id: 'warhammer_studio',
    label: 'Warhammer Studio Loft',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/warhammer_painting_studio_bedroom.glb',
    dedupeKey: 'warhammer',
    centerX: 550,
    centerY: 0.32,
    centerZ: -90,
    rotY: 0,
    scale: 8.2,
    centerMode: 'bboxMinY',
    clearMinX: 502,
    clearMaxX: 598,
    clearMinZ: -136,
    clearMaxZ: -44,
    pinColor: '#6366f1',
  },
  {
    id: 'russian_apartment',
    label: 'Northside Apartments',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/russian_apartment_building__night_scene.glb',
    dedupeKey: 'russian_apt',
    centerX: -440,
    centerY: 0.28,
    centerZ: 290,
    rotY: 0,
    scale: 2.45,
    centerMode: 'russianCore',
    clearMinX: -535,
    clearMaxX: -345,
    clearMinZ: 218,
    clearMaxZ: 362,
    pinColor: '#0ea5e9',
  },
  {
    id: 'pine_garden',
    label: 'Pine Garden Washitsu',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/pine_garden_washitsu.glb',
    dedupeKey: 'pine_garden',
    centerX: -435,
    centerY: 0.28,
    centerZ: -910,
    rotY: 0,
    scale: 7.2,
    centerMode: 'bboxMinY',
    clearMinX: -490,
    clearMaxX: -380,
    clearMinZ: -965,
    clearMaxZ: -855,
    pinColor: '#10b981',
  },
  {
    id: 'city_road_hub',
    label: 'Central City Road Network',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/road.glb',
    dedupeKey: 'road_hub',
    centerX: 0,
    centerY: 0.22,
    centerZ: -760,
    rotY: 0,
    scale: 0.54,
    centerMode: 'bboxMinY',
    clearMinX: -172,
    clearMaxX: 172,
    clearMinZ: -882,
    clearMaxZ: -638,
    pinColor: '#64748b',
  },
  {
    id: 'grand_road_boulevard',
    label: 'Grand Highway Boulevard',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/road__1_.glb',
    dedupeKey: 'road_1',
    centerX: 145,
    centerY: 0.22,
    centerZ: 745,
    rotY: 0,
    scale: 0.042,
    centerMode: 'bboxMinY',
    clearMinX: 29,
    clearMaxX: 261,
    clearMinZ: 721,
    clearMaxZ: 769,
    pinColor: '#475569',
  },
  {
    id: 'tunnel_road_1',
    label: 'La Puerta Tunnel West',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/tunnel_road.glb',
    dedupeKey: 'tunnel_road',
    centerX: -150,
    centerY: 0.22,
    centerZ: 480,
    rotY: 0,
    scale: 36,
    centerMode: 'bboxMinY',
    clearMinX: -242,
    clearMaxX: -58,
    clearMinZ: 462,
    clearMaxZ: 498,
    pinColor: '#334155',
  },
  {
    id: 'tunnel_road_2',
    label: 'La Puerta Tunnel East',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/tunnel_road.glb',
    dedupeKey: 'tunnel_road',
    centerX: 30,
    centerY: 0.22,
    centerZ: 480,
    rotY: 0,
    scale: 36,
    centerMode: 'bboxMinY',
    clearMinX: -58,
    clearMaxX: 122,
    clearMinZ: 462,
    clearMaxZ: 498,
    pinColor: '#334155',
  },
  {
    id: 'procedural_city_5',
    label: 'North Metro District',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/procedural_city_5.glb',
    dedupeKey: 'proc_city_5',
    centerX: 440,
    centerY: 0.24,
    centerZ: -885,
    rotY: 0,
    scale: 1.5,
    centerMode: 'bboxMinY',
    clearMinX: 238,
    clearMaxX: 642,
    clearMinZ: -1079,
    clearMaxZ: -691,
    pinColor: '#ef4444',
  },
  {
    id: 'procedural_city_3',
    label: 'Southside Metro',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/procedural_city_3.glb',
    dedupeKey: 'proc_city_3',
    centerX: 340,
    centerY: 0.24,
    centerZ: 460,
    rotY: 0,
    scale: 1.75,
    centerMode: 'bboxMinY',
    clearMinX: 200,
    clearMaxX: 480,
    clearMinZ: 312,
    clearMaxZ: 608,
    pinColor: '#f97316',
  },
  {
    id: 'forest_mountains',
    label: 'Southwest Forest Valley',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/the_landscape_is_a_forest_in_the_mountains.glb',
    dedupeKey: 'forest_mountains',
    centerX: -1050,
    centerY: 0.14,
    centerZ: 740,
    rotY: 0,
    scale: 7.2,
    centerMode: 'bboxMinY',
    clearMinX: -1180,
    clearMaxX: -920,
    clearMinZ: 652,
    clearMaxZ: 828,
    pinColor: '#16a34a',
  },
  {
    id: 'scenic_terrain',
    label: 'Northwest Mountain Ridge',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/terrain.glb',
    dedupeKey: 'terrain',
    centerX: -840,
    centerY: 0.1,
    centerZ: -1420,
    rotY: 0,
    scale: 165,
    centerMode: 'bboxMinY',
    clearMinX: -1010,
    clearMaxX: -670,
    clearMinZ: -1590,
    clearMaxZ: -1250,
    pinColor: '#65a30d',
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
    position: new THREE.Vector3(-845, 42, -30),
    target: new THREE.Vector3(-980, 6, -180),
  },
  {
    id: 'nfs_garage',
    label: 'NFS No Limits Garage',
    position: new THREE.Vector3(-700, 32, -25),
    target: new THREE.Vector3(-760, 5, -100),
  },
  {
    id: 'detective_office',
    label: 'Private Detective Office',
    position: new THREE.Vector3(-445, 34, -25),
    target: new THREE.Vector3(-495, 6, -95),
  },
  {
    id: 'street_city_buildings_8',
    label: 'Westside Commercial Row',
    position: new THREE.Vector3(-255, 48, -20),
    target: new THREE.Vector3(-355, 10, -110),
  },
  {
    id: 'russian_apartment',
    label: 'Northside Apartments',
    position: new THREE.Vector3(-320, 48, 395),
    target: new THREE.Vector3(-440, 12, 290),
  },
  {
    id: 'city_road_hub',
    label: 'Central City Road Network',
    position: new THREE.Vector3(-190, 92, -570),
    target: new THREE.Vector3(0, 4, -760),
  },
  {
    id: 'grand_road_boulevard',
    label: 'Grand Highway Boulevard',
    position: new THREE.Vector3(-10, 48, 860),
    target: new THREE.Vector3(145, 6, 745),
  },
  {
    id: 'tunnel_road_1',
    label: 'La Puerta Tunnel Road',
    position: new THREE.Vector3(-220, 36, 560),
    target: new THREE.Vector3(-60, 4, 480),
  },
  {
    id: 'procedural_city_5',
    label: 'North Metro District',
    position: new THREE.Vector3(210, 118, -630),
    target: new THREE.Vector3(440, 26, -885),
  },
  {
    id: 'procedural_city_3',
    label: 'Southside Metro',
    position: new THREE.Vector3(165, 86, 635),
    target: new THREE.Vector3(340, 16, 460),
  },
  {
    id: 'forest_mountains',
    label: 'Southwest Forest Valley',
    position: new THREE.Vector3(-850, 82, 910),
    target: new THREE.Vector3(-1050, 18, 740),
  },
  {
    id: 'scenic_terrain',
    label: 'Northwest Mountain Ridge',
    position: new THREE.Vector3(-620, 115, -1210),
    target: new THREE.Vector3(-840, 24, -1420),
  },
  {
    id: 'warhammer_studio',
    label: 'Warhammer Studio Loft',
    position: new THREE.Vector3(625, 34, -15),
    target: new THREE.Vector3(550, 6, -90),
  },
  {
    id: 'detective_office_east',
    label: 'East Detective Bureau',
    position: new THREE.Vector3(490, 34, -30),
    target: new THREE.Vector3(415, 6, -105),
  },
  {
    id: 'pine_garden',
    label: 'Pine Garden Washitsu',
    position: new THREE.Vector3(-355, 36, -825),
    target: new THREE.Vector3(-435, 6, -910),
  },
  {
    id: 'cobalt_loft',
    label: 'Cobalt Loft Showroom',
    position: new THREE.Vector3(-565, 34, -25),
    target: new THREE.Vector3(-625, 6, -100),
  },
  {
    id: 'loft_interior',
    label: 'Westside Modern Loft',
    position: new THREE.Vector3(-615, 38, 195),
    target: new THREE.Vector3(-685, 8, 115),
  },
  {
    id: 'courtyard_house',
    label: 'Vespucci Courtyard Estate',
    position: new THREE.Vector3(-1175, 48, 225),
    target: new THREE.Vector3(-1280, 6, 130),
  },
  {
    id: 'free_london_skyscraper',
    label: 'London Shard Skyscraper',
    position: new THREE.Vector3(245, 112, 315),
    target: new THREE.Vector3(360, 56, 195),
  },
  {
    id: 'hongkong',
    label: 'Hong Kong Metro',
    position: new THREE.Vector3(1170, 96, 780),
    target: new THREE.Vector3(1350, 26, 620),
  },
  {
    id: 'new_york_city',
    label: 'New York City',
    position: new THREE.Vector3(-65, 128, 1510),
    target: new THREE.Vector3(-280, 28, 1320),
  },
  {
    id: 'london_city',
    label: 'London City',
    position: new THREE.Vector3(345, 135, -1140),
    target: new THREE.Vector3(620, 24, -1420),
  },
  {
    id: 'maple_lantern',
    label: 'Vinewood Maple Estate',
    position: new THREE.Vector3(65, 52, -1190),
    target: new THREE.Vector3(185, 8, -1310),
  },
  {
    id: 'industrial_study',
    label: 'Southside Industrial Works',
    position: new THREE.Vector3(445, 46, 995),
    target: new THREE.Vector3(565, 8, 895),
  },
  {
    id: 'san_francisco',
    label: 'San Francisco Bay',
    position: new THREE.Vector3(-1260, 145, -960),
    target: new THREE.Vector3(-1540, 20, -1320),
  },
  {
    id: 'asian_city',
    label: 'Neon Asian City',
    position: new THREE.Vector3(-855, 56, -790),
    target: new THREE.Vector3(-990, 14, -940),
  },
  {
    id: 'beautiful_city',
    label: 'Emerald Metro',
    position: new THREE.Vector3(1055, 72, 355),
    target: new THREE.Vector3(1220, 18, 220),
  },
  {
    id: 'city_scene',
    label: 'Downtown Metro',
    position: new THREE.Vector3(695, 68, 295),
    target: new THREE.Vector3(830, 14, 170),
  },
  {
    id: 'city_building_c2',
    label: 'East Skyline Tower',
    position: new THREE.Vector3(435, 86, 275),
    target: new THREE.Vector3(560, 38, 145),
  },
  {
    id: 'art_gallery',
    label: 'Civic Art Gallery',
    position: new THREE.Vector3(120, 42, -55),
    target: new THREE.Vector3(220, 8, -160),
  },
  {
    id: 'cider_house',
    label: 'Northside Cider House',
    position: new THREE.Vector3(45, 36, -940),
    target: new THREE.Vector3(130, 8, -1040),
  },
  {
    id: 'american_intersection',
    label: 'American Crossroads',
    position: new THREE.Vector3(820, 88, 910),
    target: new THREE.Vector3(990, 6, 745),
  },
  {
    id: 'american_road_1',
    label: 'American Hill Highway',
    position: new THREE.Vector3(490, 68, -280),
    target: new THREE.Vector3(650, 10, -460),
  },
  {
    id: 'american_road_2',
    label: 'East Harbor Highway',
    position: new THREE.Vector3(485, 68, 725),
    target: new THREE.Vector3(645, 10, 560),
  },
  {
    id: 'forest_road_2',
    label: 'Night Forest Parkway',
    position: new THREE.Vector3(-1120, 36, 1045),
    target: new THREE.Vector3(-994, 6, 1140),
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
    position: new THREE.Vector3(-520, 48, -395),
    target: new THREE.Vector3(-640, 6, -560),
  },
  {
    id: 'tacos',
    label: 'Taco Crossroads',
    position: new THREE.Vector3(105, 42, 915),
    target: new THREE.Vector3(225, 6, 1020),
  },
  {
    id: 'trailer_park',
    label: 'Trailer Park',
    position: new THREE.Vector3(-565, 46, 685),
    target: new THREE.Vector3(-680, 6, 580),
  },
  {
    id: 'laundry',
    label: 'City 2 Laundry',
    position: new THREE.Vector3(940, 42, -75),
    target: new THREE.Vector3(1045, 6, -187),
  },
  {
    id: 'laundry_copy',
    label: 'State 4 Laundry',
    position: new THREE.Vector3(-490, 42, 1065),
    target: new THREE.Vector3(-395, 6, 965),
  },
  {
    id: 'laundry_props',
    label: 'Laundry Plaza',
    position: new THREE.Vector3(-895, 38, 265),
    target: new THREE.Vector3(-980, 6, 175),
  },
  {
    id: 'vinewood',
    label: 'Vinewood Hills',
    position: new THREE.Vector3(-560, 62, -930),
    target: new THREE.Vector3(-340, 14, -1140),
  },
  {
    id: 'island',
    label: 'Blue Island',
    position: new THREE.Vector3(1065, 38, -700),
    target: new THREE.Vector3(1280, 2, -780),
  },
];

export function sanAndreasCoastRadius(x: number, z: number): number {
  const ang = Math.atan2(z, x);
  return (
    2320 +
    Math.sin(ang * 3 + 0.5) * 140 +
    Math.cos(ang * 5 - 1.1) * 85 +
    Math.sin(ang * 2 + 2.2) * 110
  );
}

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

  // Main expressway corridors & all real GLB district footprints remain cleanly flat
  const inEWCorridor = x >= -1340 && x <= 1400 && Math.abs(z) <= 230;
  const inNSCorridor = z >= -1170 && z <= 1370 && Math.abs(x) <= 240;

  if (inEWCorridor || inNSCorridor || isInCustomDistrict(x, z, 46)) {
    return 0;
  }

  // Keep all connecting tar road spurs flat
  if (
    (x >= -350 && x <= -85 && z >= -790 && z <= -18) ||
    (x >= -870 && x <= -150 && z >= -835 && z <= -735) ||
    (x >= -830 && x <= -770 && z >= -1280 && z <= -790) ||
    (x >= -1185 && x <= -1125 && z >= -1010 && z <= -740) ||
    (x >= -610 && x <= -550 && z >= 0 && z <= 415) ||
    (x >= -860 && x <= -270 && z >= 355 && z <= 415) ||
    (x >= -325 && x <= -265 && z >= 360 && z <= 780) ||
    (x >= -320 && x <= 40 && z >= 715 && z <= 775) ||
    (x >= -900 && x <= -840 && z >= 715 && z <= 1160) ||
    (x >= -790 && x <= 20 && z >= 1115 && z <= 1175) ||
    (x >= 175 && x <= 235 && z >= -790 && z <= -250) ||
    (x >= 325 && x <= 515 && z >= -320 && z <= 0) ||
    (x >= 20 && x <= 440 && z >= -1340 && z <= -1015) ||
    (x >= 990 && x <= 1050 && z >= 0 && z <= 645) ||
    (x >= 780 && x <= 1250 && z >= 450 && z <= 650) ||
    (x >= 100 && x <= 840 && z >= 450 && z <= 925)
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

  const dxEW = Math.max(0, Math.abs(z) - 230);
  const dxNS = Math.max(0, Math.abs(x) - 240);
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
    x >= 720 &&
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

  if (x >= -1320 && x <= 1380 && Math.abs(z) <= HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH + margin) {
    return true;
  }
  if (z >= -1150 && z <= 1350 && Math.abs(x) <= HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH + margin) {
    return true;
  }

  if (isInCustomDistrict(x, z, margin + 8)) {
    return true;
  }
  if (
    (Math.abs(x - -110) <= 18 + margin && z >= -260 && z <= 0) ||
    (Math.abs(z - -250) <= 18 + margin && x >= -330 && x <= -110) ||
    (Math.abs(x - -320) <= 18 + margin && z >= -770 && z <= -250) ||
    (Math.abs(z - -760) <= 18 + margin && x >= -330 && x <= -170) ||
    (Math.abs(z - -810) <= 18 + margin && x >= -850 && x <= -170) ||
    (Math.abs(x - -435) <= 18 + margin && z >= -860 && z <= -810) ||
    (Math.abs(x - -800) <= 18 + margin && z >= -1260 && z <= -810) ||
    (Math.abs(x - -1155) <= 18 + margin && z >= -990 && z <= -750) ||
    (Math.abs(x - -980) <= 18 + margin && z >= -60 && z <= 55) ||
    (Math.abs(x - -760) <= 18 + margin && z >= -45 && z <= 0) ||
    (Math.abs(x - -685) <= 18 + margin && z >= 0 && z <= 62) ||
    (Math.abs(x - -625) <= 18 + margin && z >= -48 && z <= 0) ||
    (Math.abs(x - -495) <= 18 + margin && z >= -48 && z <= 0) ||
    (Math.abs(x - -355) <= 18 + margin && z >= -40 && z <= 0) ||
    (Math.abs(x - -1280) <= 18 + margin && z >= 0 && z <= 50) ||
    (Math.abs(x - -580) <= 18 + margin && z >= 0 && z <= 395) ||
    (Math.abs(z - 385) <= 18 + margin && x >= -840 && x <= -290) ||
    (Math.abs(x - -295) <= 18 + margin && z >= 385 && z <= 755) ||
    (Math.abs(z - 745) <= 18 + margin && x >= -300 && x <= 495) ||
    (Math.abs(x - -870) <= 18 + margin && z >= 730 && z <= 1105) ||
    (Math.abs(z - 740) <= 18 + margin && x >= -930 && x <= -870) ||
    (Math.abs(z - 1145) <= 18 + margin && x >= -780 && x <= 10) ||
    (Math.abs(x - 220) <= 18 + margin && z >= -50 && z <= 0) ||
    (Math.abs(x - 415) <= 18 + margin && z >= -62 && z <= 0) ||
    (Math.abs(x - 550) <= 18 + margin && z >= -48 && z <= 0) ||
    (Math.abs(x - 1045) <= 18 + margin && z >= -36 && z <= 0) ||
    (Math.abs(x - 205) <= 18 + margin && z >= -770 && z <= -275) ||
    (Math.abs(z - -760) <= 18 + margin && x >= 170 && x <= 245) ||
    (Math.abs(z - -290) <= 18 + margin && x >= 330 && x <= 490) ||
    (Math.abs(x - 483) <= 18 + margin && z >= -295 && z <= 0) ||
    (Math.abs(z - -1040) <= 18 + margin && x >= 0 && x <= 32) ||
    (Math.abs(x - 45) <= 18 + margin && z >= -1315 && z <= -1040) ||
    (Math.abs(z - -1310) <= 18 + margin && x >= 45 && x <= 75) ||
    (Math.abs(x - 365) <= 18 + margin && z >= -1315 && z <= -1095) ||
    (Math.abs(z - -1310) <= 18 + margin && x >= 300 && x <= 425) ||
    (Math.abs(x - 150) <= 18 + margin && z >= 0 && z <= 92) ||
    (Math.abs(x - 360) <= 18 + margin && z >= 0 && z <= 136) ||
    (Math.abs(x - 560) <= 18 + margin && z >= 0 && z <= 52) ||
    (Math.abs(x - 830) <= 18 + margin && z >= 0 && z <= 42) ||
    (Math.abs(x - 1220) <= 18 + margin && z >= 0 && z <= 80) ||
    (Math.abs(x - 1018) <= 18 + margin && z >= 0 && z <= 575) ||
    (Math.abs(z - 220) <= 18 + margin && x >= 1015 && x <= 1090) ||
    (Math.abs(z - 480) <= 18 + margin && x >= 795 && x <= 1025) ||
    (Math.abs(z - 620) <= 18 + margin && x >= 1160 && x <= 1230) ||
    (Math.abs(z - 480) <= 18 + margin && x >= 120 && x <= 205) ||
    (Math.abs(x - 442) <= 18 + margin && z >= 605 && z <= 900) ||
    (Math.abs(z - 895) <= 18 + margin && x >= 665 && x <= 820)
  ) {
    return true;
  }

  return false;
}

export function describeCameraContext(x: number, z: number): string {
  if (Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ) < 350) {
    return 'Blue Island';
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
  return 'La Puerta Freeway';
}
