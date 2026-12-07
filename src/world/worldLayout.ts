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
  // --- ORIGINAL 7 SUPABASE NEIGHBORHOODS ---
  {
    id: 'burgerpiz',
    label: 'Burger & Pizza Plaza',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/burgerpiz.glb',
    dedupeKey: 'burgerpiz',
    centerX: -560,
    centerY: 0.42,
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
    centerX: -885,
    centerY: 0.52,
    centerZ: -160,
    rotY: 0,
    scale: 1.48,
    centerMode: 'none',
    clearMinX: -973,
    clearMaxX: -797,
    clearMinZ: -248,
    clearMaxZ: -72,
    pinColor: '#ef4444',
  },
  {
    id: 'laundry_copy',
    label: 'State 4 Laundromat',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/laundry%20(1).glb',
    dedupeKey: 'laundry_main',
    centerX: -285,
    centerY: 0.42,
    centerZ: 675,
    rotY: 0,
    scale: 1.0,
    centerMode: 'none',
    clearMinX: -385,
    clearMaxX: -45,
    clearMinZ: 540,
    clearMaxZ: 790,
    pinColor: '#38bdf8',
  },
  {
    id: 'laundry',
    label: 'City 2 Laundromat',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/laundry.glb',
    dedupeKey: 'laundry_main',
    centerX: 895,
    centerY: 0.42,
    centerZ: -135,
    rotY: 0,
    scale: 1.0,
    centerMode: 'none',
    clearMinX: 745,
    clearMaxX: 1135,
    clearMinZ: -265,
    clearMaxZ: -15,
    pinColor: '#0ea5e9',
  },
  {
    id: 'laundry_props',
    label: 'Westside Laundry & Props',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/laundry_props.glb',
    dedupeKey: 'laundry_props',
    centerX: -848,
    centerY: 0.42,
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
    centerX: 140,
    centerY: 0.42,
    centerZ: 920,
    rotY: 0,
    scale: 1.12,
    centerMode: 'none',
    clearMinX: 22,
    clearMaxX: 292,
    clearMinZ: 783,
    clearMaxZ: 1046,
    pinColor: '#eab308',
  },
  {
    id: 'trailer_park',
    label: 'San Andreas Trailer Park',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/trailer_park.glb',
    dedupeKey: 'trailer_park',
    centerX: -500,
    centerY: 1.0,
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

  // --- PREVIOUS 10 CITY234 SUPABASE DISTRICTS ---
  {
    id: 'san_francisco',
    label: 'San Francisco Bay',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/car_driving_simulator_sf_-_san_francisco.glb',
    dedupeKey: 'san_francisco',
    centerX: -1410,
    centerY: 0.28,
    centerZ: -1210,
    rotY: 0,
    scale: 0.5,
    centerMode: 'sfCore',
    groundY: 42.0,
    clearMinX: -1730,
    clearMaxX: -1100,
    clearMinZ: -1510,
    clearMaxZ: -900,
    pinColor: '#f43f5e',
  },
  {
    id: 'asian_city',
    label: 'Neon Asian City',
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
    label: 'Emerald Metro',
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
    label: 'Downtown Metro',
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
    label: 'East Skyline Tower',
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
    label: 'North Skyline Tower',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/city_building.glb',
    dedupeKey: 'city_building',
    centerX: -245,
    centerY: 0.26,
    centerZ: -575,
    rotY: Math.PI / 2,
    scale: 0.32,
    centerMode: 'bboxMinY',
    clearMinX: -295,
    clearMaxX: -195,
    clearMinZ: -630,
    clearMaxZ: -520,
    pinColor: '#8b5cf6',
  },
  {
    id: 'city_building_s4',
    label: 'South Skyline Tower',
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
    centerY: 0.34,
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
    centerY: 0.34,
    centerZ: -975,
    rotY: 0,
    scale: 4.8,
    centerMode: 'bboxMinY',
    clearMinX: 55,
    clearMaxX: 185,
    clearMinZ: -1040,
    clearMaxZ: -910,
    pinColor: '#d97706',
  },
  {
    id: 'american_intersection',
    label: 'American Crossroads',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/american_road_intersection.glb',
    dedupeKey: 'american_intersection',
    centerX: 955,
    centerY: 0.24,
    centerZ: 640,
    rotY: 0,
    scale: 0.055,
    centerMode: 'bboxZeroY',
    groundY: 0.5,
    clearMinX: 815,
    clearMaxX: 1095,
    clearMinZ: 500,
    clearMaxZ: 780,
    pinColor: '#3b82f6',
  },
  {
    id: 'american_road_1',
    label: 'American Hill Highway',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/american_road.glb',
    dedupeKey: 'american_road',
    centerX: 710,
    centerY: 0.28,
    centerZ: -465,
    rotY: 0.35,
    scale: 0.055,
    centerMode: 'bboxMinY',
    clearMinX: 560,
    clearMaxX: 860,
    clearMinZ: -645,
    clearMaxZ: -285,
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

  // --- SECOND 10 CITY234 SUPABASE DISTRICTS ---
  {
    id: 'nfs_garage',
    label: 'NFS No Limits Garage',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/nfs_no_limits_current_garage.glb',
    dedupeKey: 'nfs_garage',
    centerX: -740,
    centerY: 0.34,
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
    centerY: 0.34,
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
    label: 'Westside Modern Loft',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/loft_interior_6_for_free.glb',
    dedupeKey: 'loft_interior',
    centerX: -660,
    centerY: 0.34,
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
    centerX: 480,
    centerY: 0.32,
    centerZ: 215,
    rotY: 0,
    scale: 0.72,
    centerMode: 'bboxMinY',
    clearMinX: 448,
    clearMaxX: 512,
    clearMinZ: 183,
    clearMaxZ: 247,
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
    centerX: 165,
    centerY: 0.28,
    centerZ: -1165,
    rotY: 0,
    scale: 0.72,
    centerMode: 'bboxMinY',
    clearMinX: 100,
    clearMaxX: 230,
    clearMinZ: -1230,
    clearMaxZ: -1100,
    pinColor: '#f59e0b',
  },
  {
    id: 'hongkong',
    label: 'Hong Kong Metro',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/full_gameready_city_buildings_iii_hongkong.glb',
    dedupeKey: 'hongkong',
    centerX: 1270,
    centerY: 0.24,
    centerZ: 580,
    rotY: 0,
    scale: 1.45,
    centerMode: 'bboxMinY',
    clearMinX: 1180,
    clearMaxX: 1360,
    clearMinZ: 495,
    clearMaxZ: 665,
    pinColor: '#e11d48',
  },
  {
    id: 'new_york_city',
    label: 'New York City',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/new_york_city.glb',
    dedupeKey: 'new_york_city',
    centerX: -345,
    centerY: 0.24,
    centerZ: 1135,
    rotY: 0,
    scale: 1.05,
    centerMode: 'bboxMinY',
    clearMinX: -485,
    clearMaxX: -205,
    clearMinZ: 1020,
    clearMaxZ: 1250,
    pinColor: '#2563eb',
  },
  {
    id: 'london_city',
    label: 'London City',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/london_city.glb',
    dedupeKey: 'london_city',
    centerX: 515,
    centerY: 0.26,
    centerZ: -1290,
    rotY: 0,
    scale: 0.36,
    centerMode: 'londonCore',
    groundY: -7.5,
    clearMinX: 365,
    clearMaxX: 665,
    clearMinZ: -1520,
    clearMaxZ: -1060,
    pinColor: '#059669',
  },

  // --- LATEST 13 CITY234 REAL CITIES, CONNECTED ROADS & TERRAINS (REPLACING DUMMY CARTOON SITES) ---
  {
    id: 'detective_office',
    label: 'Private Detective Office',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/private_detectives_office.glb',
    dedupeKey: 'detective_office',
    centerX: -580,
    centerY: 0.32,
    centerZ: -120,
    rotY: 0,
    scale: 4.2,
    centerMode: 'bboxMinY',
    clearMinX: -608,
    clearMaxX: -552,
    clearMinZ: -146,
    clearMaxZ: -94,
    pinColor: '#f59e0b',
  },
  {
    id: 'detective_office_east',
    label: 'East Detective Bureau',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/private_detectives_office%20(1).glb',
    dedupeKey: 'detective_office_1',
    centerX: 660,
    centerY: 0.32,
    centerZ: -120,
    rotY: Math.PI,
    scale: 4.2,
    centerMode: 'bboxMinY',
    clearMinX: 632,
    clearMaxX: 688,
    clearMinZ: -146,
    clearMaxZ: -94,
    pinColor: '#d97706',
  },
  {
    id: 'street_city_buildings_8',
    label: 'Westside Commercial Row',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/street_city_buildings_8.glb',
    dedupeKey: 'street_city_8',
    centerX: -520,
    centerY: 0.28,
    centerZ: -20,
    rotY: 0,
    scale: 3.6,
    centerMode: 'bboxMinY',
    clearMinX: -558,
    clearMaxX: -482,
    clearMinZ: -66,
    clearMaxZ: 26,
    pinColor: '#3b82f6',
  },
  {
    id: 'warhammer_studio',
    label: 'Warhammer Studio Loft',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/warhammer_painting_studio_bedroom.glb',
    dedupeKey: 'warhammer',
    centerX: 675,
    centerY: 0.32,
    centerZ: -45,
    rotY: 0,
    scale: 4.5,
    centerMode: 'bboxMinY',
    clearMinX: 649,
    clearMaxX: 701,
    clearMinZ: -70,
    clearMaxZ: -20,
    pinColor: '#6366f1',
  },
  {
    id: 'russian_apartment',
    label: 'Northside Apartments',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/russian_apartment_building__night_scene.glb',
    dedupeKey: 'russian_apt',
    centerX: -650,
    centerY: 0.28,
    centerZ: 315,
    rotY: 0,
    scale: 1.55,
    centerMode: 'russianCore',
    clearMinX: -710,
    clearMaxX: -590,
    clearMinZ: 270,
    clearMaxZ: 360,
    pinColor: '#0ea5e9',
  },
  {
    id: 'pine_garden',
    label: 'Pine Garden Washitsu',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/pine_garden_washitsu.glb',
    dedupeKey: 'pine_garden',
    centerX: -380,
    centerY: 0.28,
    centerZ: -820,
    rotY: 0,
    scale: 4.2,
    centerMode: 'bboxMinY',
    clearMinX: -412,
    clearMaxX: -348,
    clearMinZ: -852,
    clearMaxZ: -788,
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
    centerX: 110,
    centerY: 0.22,
    centerZ: 735,
    rotY: 0,
    scale: 0.042,
    centerMode: 'bboxMinY',
    clearMinX: -6,
    clearMaxX: 226,
    clearMinZ: 711,
    clearMaxZ: 759,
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
    centerX: 380,
    centerY: 0.24,
    centerZ: -775,
    rotY: 0,
    scale: 1.08,
    centerMode: 'bboxMinY',
    clearMinX: 234,
    clearMaxX: 526,
    clearMinZ: -915,
    clearMaxZ: -635,
    pinColor: '#ef4444',
  },
  {
    id: 'procedural_city_3',
    label: 'Southside Metro',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/procedural_city_3.glb',
    dedupeKey: 'proc_city_3',
    centerX: 390,
    centerY: 0.24,
    centerZ: 480,
    rotY: 0,
    scale: 1.28,
    centerMode: 'bboxMinY',
    clearMinX: 288,
    clearMaxX: 492,
    clearMinZ: 372,
    clearMaxZ: 588,
    pinColor: '#f97316',
  },
  {
    id: 'forest_mountains',
    label: 'Southwest Forest Valley',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/the_landscape_is_a_forest_in_the_mountains.glb',
    dedupeKey: 'forest_mountains',
    centerX: -940,
    centerY: 0.14,
    centerZ: 740,
    rotY: 0,
    scale: 6.2,
    centerMode: 'bboxMinY',
    clearMinX: -1052,
    clearMaxX: -828,
    clearMinZ: 664,
    clearMaxZ: 816,
    pinColor: '#16a34a',
  },
  {
    id: 'scenic_terrain',
    label: 'Northwest Mountain Ridge',
    url: 'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City234/terrain.glb',
    dedupeKey: 'terrain',
    centerX: -820,
    centerY: 0.1,
    centerZ: -1380,
    rotY: 0,
    scale: 155,
    centerMode: 'bboxMinY',
    clearMinX: -978,
    clearMaxX: -662,
    clearMinZ: -1538,
    clearMaxZ: -1222,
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
    position: new THREE.Vector3(-797, 32, -48),
    target: new THREE.Vector3(-883, 4, -158),
  },
  {
    id: 'nfs_garage',
    label: 'NFS No Limits Garage',
    position: new THREE.Vector3(-702, 22, -68),
    target: new THREE.Vector3(-740, 3, -120),
  },
  {
    id: 'detective_office',
    label: 'Private Detective Office',
    position: new THREE.Vector3(-542, 22, -68),
    target: new THREE.Vector3(-580, 4, -120),
  },
  {
    id: 'street_city_buildings_8',
    label: 'Westside Commercial Row',
    position: new THREE.Vector3(-448, 36, 42),
    target: new THREE.Vector3(-520, 8, -20),
  },
  {
    id: 'russian_apartment',
    label: 'Northside Apartments',
    position: new THREE.Vector3(-565, 34, 385),
    target: new THREE.Vector3(-650, 8, 315),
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
    position: new THREE.Vector3(-30, 46, 840),
    target: new THREE.Vector3(110, 6, 735),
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
    position: new THREE.Vector3(180, 96, -585),
    target: new THREE.Vector3(380, 22, -775),
  },
  {
    id: 'procedural_city_3',
    label: 'Southside Metro',
    position: new THREE.Vector3(235, 72, 625),
    target: new THREE.Vector3(390, 14, 480),
  },
  {
    id: 'forest_mountains',
    label: 'Southwest Forest Valley',
    position: new THREE.Vector3(-770, 74, 880),
    target: new THREE.Vector3(-940, 18, 740),
  },
  {
    id: 'scenic_terrain',
    label: 'Northwest Mountain Ridge',
    position: new THREE.Vector3(-620, 110, -1180),
    target: new THREE.Vector3(-820, 22, -1380),
  },
  {
    id: 'warhammer_studio',
    label: 'Warhammer Studio Loft',
    position: new THREE.Vector3(730, 24, 12),
    target: new THREE.Vector3(675, 4, -45),
  },
  {
    id: 'detective_office_east',
    label: 'East Detective Bureau',
    position: new THREE.Vector3(715, 22, -62),
    target: new THREE.Vector3(660, 4, -120),
  },
  {
    id: 'pine_garden',
    label: 'Pine Garden Washitsu',
    position: new THREE.Vector3(-322, 26, -756),
    target: new THREE.Vector3(-380, 4, -820),
  },
  {
    id: 'cobalt_loft',
    label: 'Cobalt Loft Showroom',
    position: new THREE.Vector3(-622, 24, -68),
    target: new THREE.Vector3(-660, 4, -120),
  },
  {
    id: 'loft_interior',
    label: 'Westside Modern Loft',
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
    position: new THREE.Vector3(395, 76, 305),
    target: new THREE.Vector3(480, 38, 215),
  },
  {
    id: 'hongkong',
    label: 'Hong Kong Metro',
    position: new THREE.Vector3(1125, 82, 710),
    target: new THREE.Vector3(1270, 22, 580),
  },
  {
    id: 'new_york_city',
    label: 'New York City',
    position: new THREE.Vector3(-165, 108, 1295),
    target: new THREE.Vector3(-345, 24, 1135),
  },
  {
    id: 'london_city',
    label: 'London City',
    position: new THREE.Vector3(275, 118, -1050),
    target: new THREE.Vector3(515, 20, -1290),
  },
  {
    id: 'maple_lantern',
    label: 'Vinewood Maple Estate',
    position: new THREE.Vector3(80, 38, -1080),
    target: new THREE.Vector3(165, 6, -1165),
  },
  {
    id: 'industrial_study',
    label: 'Southside Industrial Works',
    position: new THREE.Vector3(440, 34, 915),
    target: new THREE.Vector3(520, 6, 840),
  },
  {
    id: 'san_francisco',
    label: 'San Francisco Bay',
    position: new THREE.Vector3(-1160, 125, -870),
    target: new THREE.Vector3(-1410, 16, -1190),
  },
  {
    id: 'asian_city',
    label: 'Neon Asian City',
    position: new THREE.Vector3(-875, 42, -745),
    target: new THREE.Vector3(-970, 10, -855),
  },
  {
    id: 'beautiful_city',
    label: 'Emerald Metro',
    position: new THREE.Vector3(1110, 58, 360),
    target: new THREE.Vector3(1240, 14, 260),
  },
  {
    id: 'city_scene',
    label: 'Downtown Metro',
    position: new THREE.Vector3(690, 52, 235),
    target: new THREE.Vector3(785, 10, 135),
  },
  {
    id: 'city_building_c2',
    label: 'East Skyline Tower',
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
    position: new THREE.Vector3(72, 22, -910),
    target: new THREE.Vector3(120, 5, -975),
  },
  {
    id: 'american_intersection',
    label: 'American Crossroads',
    position: new THREE.Vector3(815, 75, 780),
    target: new THREE.Vector3(955, 4, 640),
  },
  {
    id: 'american_road_1',
    label: 'American Hill Highway',
    position: new THREE.Vector3(570, 58, -305),
    target: new THREE.Vector3(710, 8, -465),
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
    position: new THREE.Vector3(57, 28, 848),
    target: new THREE.Vector3(140, 3, 920),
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
    position: new THREE.Vector3(820, 28, -65),
    target: new THREE.Vector3(895, 4, -155),
  },
  {
    id: 'laundry_copy',
    label: 'State 4 Laundry',
    position: new THREE.Vector3(-355, 28, 745),
    target: new THREE.Vector3(-280, 4, 655),
  },
  {
    id: 'laundry_props',
    label: 'Laundry Plaza',
    position: new THREE.Vector3(-795, 24, 225),
    target: new THREE.Vector3(-848, 3, 165),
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
  const inEWCorridor = x >= -1000 && x <= 1150 && Math.abs(z) <= 230;
  const inNSCorridor = z >= -1020 && z <= 1040 && Math.abs(x) <= 240;

  if (inEWCorridor || inNSCorridor || isInCustomDistrict(x, z, 42)) {
    return 0;
  }

  // Keep connecting road spurs flat
  if (
    (x >= -565 && x <= -515 && z >= -640 && z <= -18) ||
    (x >= -560 && x <= -150 && z >= -625 && z <= -575) ||
    (x >= -565 && x <= -200 && z >= 460 && z <= 585) ||
    (x >= -565 && x <= -515 && z >= 18 && z <= 585) ||
    (x >= -905 && x <= -520 && z >= -110 && z <= -65) ||
    (x >= 520 && x <= 1110 && z >= -100 && z <= 285) ||
    (x >= 910 && x <= 1260 && z >= -25 && z <= 290) ||
    (x >= -1090 && x <= -290 && z >= 720 && z <= 1340) ||
    (x >= 940 && x <= 1290 && z >= 550 && z <= 615) ||
    (x >= 100 && x <= 510 && z >= -1210 && z <= -735) ||
    (x >= 100 && x <= 510 && z >= 460 && z <= 940) ||
    (x >= -1450 && x <= -1245 && z >= 35 && z <= 85) ||
    (x >= -680 && x <= -620 && z >= 40 && z <= 325)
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

  if (x >= -1000 && x <= 1150 && Math.abs(z) <= HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH + margin) {
    return true;
  }
  if (z >= -1020 && z <= 1040 && Math.abs(x) <= HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH + margin) {
    return true;
  }

  if (isInCustomDistrict(x, z, margin + 8)) {
    return true;
  }
  if (
    (Math.abs(x - -540) <= 18 + margin && z >= -620 && z <= 560) ||
    (Math.abs(z - -600) <= 18 + margin && x >= -560 && x <= -150) ||
    (Math.abs(z - 540) <= 18 + margin && x >= -540 && x <= -200) ||
    (Math.abs(z - -90) <= 18 + margin && x >= -900 && x <= -520) ||
    (Math.abs(x - -885) <= 18 + margin && z >= -95 && z <= 0) ||
    (Math.abs(z - -70) <= 18 + margin && x >= 500 && x <= 920) ||
    (Math.abs(x - 895) <= 18 + margin && z >= -80 && z <= 0) ||
    (Math.abs(x - 480) <= 18 + margin && z >= 0 && z <= 215) ||
    (Math.abs(x - 710) <= 18 + margin && z >= -360 && z <= -100) ||
    (Math.abs(x - 1080) <= 18 + margin && z >= 0 && z <= 580) ||
    (Math.abs(z - 260) <= 18 + margin && x >= 940 && x <= 1160) ||
    (Math.abs(z - 580) <= 18 + margin && x >= 1040 && x <= 1280) ||
    (Math.abs(x - -345) <= 18 + margin && z >= 1135 && z <= 1300) ||
    (Math.abs(z - 1120) <= 18 + margin && x >= -640 && x <= -420) ||
    (Math.abs(x - 165) <= 18 + margin && z >= -1180 && z <= -1090) ||
    (Math.abs(x - 120) <= 18 + margin && z >= -1090 && z <= -870) ||
    (Math.abs(x - 480) <= 18 + margin && z >= -1215 && z <= -1065) ||
    (Math.abs(x - 380) <= 18 + margin && z >= -1080 && z <= -860) ||
    (Math.abs(z - 735) <= 18 + margin && x >= -240 && x <= 110) ||
    (Math.abs(x - 140) <= 18 + margin && z >= 735 && z <= 920) ||
    (Math.abs(z - 840) <= 18 + margin && x >= 240 && x <= 470) ||
    (Math.abs(z - 60) <= 18 + margin && x >= -1450 && x <= -1255) ||
    (Math.abs(z - 480) <= 18 + margin && x >= -230 && x <= 300) ||
    (Math.abs(x - -940) <= 18 + margin && z >= 800 && z <= 1120) ||
    (Math.abs(x - -650) <= 18 + margin && z >= 0 && z <= 320)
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
