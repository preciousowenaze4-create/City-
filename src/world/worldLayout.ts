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
  | 'city_road_hub_2'
  | 'grand_road_boulevard'
  | 'grand_road_boulevard_2'
  | 'grand_road_boulevard_3'
  | 'grand_road_boulevard_4'
  | 'grand_road_boulevard_5'
  | 'tunnel_road_1'
  | 'tunnel_road_2'
  | 'tunnel_road_3'
  | 'tunnel_road_4'
  | 'tunnel_road_5'
  | 'american_road_3'
  | 'american_road_4'
  | 'american_road_5'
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
  | 'red_bridge'
  | 'oil_refinery'
  | 'deep_forest'
  | 'river_valley'
  | 'north_metro'
  | 'east_metro'
  | 'south_metro'
  | 'west_metro'
  | 'arizona_driving'
  | 'bahrain_circuit'
  | 'basalt_house'
  | 'tower_building'
  | 'canopy_conservatory'
  | 'spa_circuit'
  | 'copperleaf_cottage'
  | 'gas_station_lowpoly'
  | 'rawlings_conservatory'
  | 'army_menu_map'
  | 'model_pack'
  | 'old_highway_cpm'
  | 'old_parking_cpm'
  | 'onyx_gallery'
  | 'ribbon_valley'
  | 'ronan_sketchup'
  | 'walnut_gallery'
  | 'cpm_garage'
  | (string & {});

export interface CameraPreset {
  id: WorldZoneId;
  label: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
}

// Massive 26.4 km x 26.4 km (3x Expanded) Multi-State San Andreas Continent
export const WORLD_HALF_EXTENT = 13200;

export const HIGHWAY_WIDTH = 56;
export const STREET_WIDTH = 42;
export const SIDEWALK_WIDTH = 5.2;

// ============================================================================
// EXPANDED BIOME STATES, OIL COMPANY REFINERY, DEEP FOREST & BRIDGES
// ============================================================================

export const GLACIER_STATE = {
  centerX: 6600,
  centerZ: -6400,
  radius: 2950,
  channelCenterX: 4100,
  channelCenterZ: -5200,
  bridgeStartX: 3650,
  bridgeEndX: 4550,
  bridgeZ: -5200,
};

export const DESERT_STATE = {
  centerX: -7200,
  centerZ: 300,
  minX: -10200,
  maxX: -4800,
  minZ: -2600,
  maxZ: 4000,
  canyonBridgeX: -5200,
  canyonBridgeZ: 0,
};

export const DEEP_FOREST_STATE = {
  centerX: -6200,
  centerZ: 6400,
  radius: 2450,
};

export const OIL_REFINERY_STATE = {
  centerX: 6400,
  centerZ: 5200,
  minX: 5250,
  maxX: 7750,
  minZ: 4050,
  maxZ: 6350,
};

export const HARBOR_STATE = {
  islandCenterX: 8450,
  islandCenterZ: 1850,
  islandRadius: 1150,
  oceanCenterX: 8450,
  oceanCenterZ: 1850,
  oceanRadius: 1820,
  bridgeStartX: 6150,
  bridgeEndX: 7350,
  bridgeZ: 1850,
};

// ============================================================================
// SWEEPING SAN ANDREAS WINDING RIVER & CURVED BOULEVARDS
// ============================================================================

export const SAN_ANDREAS_RIVER_POINTS: ReadonlyArray<[number, number]> = [
  [4600, -6800],
  [3800, -4500],
  [2980, -2300],
  [2760, -800],
  [2840, 0], // Crossed by E-W Grand River Bridge!
  [3100, 1200],
  [3780, 2900],
  [4520, 4400],
  [4780, 5200], // Crossed by South-East Refinery Highway Bridge!
  [5250, 7200],
  [6500, 9400],
  [7900, 11400],
];

export const VESPUCCI_BOULEVARD_POINTS: ReadonlyArray<[number, number]> = [
  [-1750, -420],
  [-2100, -590],
  [-2480, -360],
  [-2620, 0],
  [-2500, 440],
  [-2240, 820],
  [-1840, 900],
  [-1400, 700],
  [-1060, 460],
  [-860, 410],
];

export const LA_PUERTA_LOOP_POINTS: ReadonlyArray<[number, number]> = [
  [-660, -250],
  [-410, -600],
  [0, -720],
  [430, -620],
  [680, -280],
  [690, 220],
  [470, 620],
  [0, 720],
  [-460, 600],
  [-660, 260],
];

export const VINEWOOD_PARKWAY_POINTS: ReadonlyArray<[number, number]> = [
  [-1750, -420],
  [-1950, -950],
  [-1750, -1340],
  [-1240, -1950],
  [-620, -2200],
  [0, -2100],
  [620, -2120],
  [1210, -1810],
  [1510, -1240],
  [1440, -650],
  [1270, -420],
];

export const BAYFRONT_PARKWAY_POINTS: ReadonlyArray<[number, number]> = [
  [-1750, -1340],
  [-2100, -1690],
  [-2460, -1810],
  [-2990, -1600],
  [-3020, -1010],
  [-2640, -620],
  [-2100, -590],
];

export const SOUTH_COAST_HIGHWAY_POINTS: ReadonlyArray<[number, number]> = [
  [-2240, 820],
  [-2480, 1360],
  [-2250, 1980],
  [-1600, 2250],
  [-770, 2380],
  [0, 2300],
  [800, 2250],
  [1540, 1900],
  [1980, 1400],
  [2260, 740],
  [2180, 220],
  [1750, 0],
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

export const RIVER_CURVE_SAMPLES = sampleCurvePoints(SAN_ANDREAS_RIVER_POINTS, false, 240);
export const VESPUCCI_CURVE_SAMPLES = sampleCurvePoints(VESPUCCI_BOULEVARD_POINTS, false, 160);
export const LA_PUERTA_CURVE_SAMPLES = sampleCurvePoints(LA_PUERTA_LOOP_POINTS, true, 160);
export const VINEWOOD_CURVE_SAMPLES = sampleCurvePoints(VINEWOOD_PARKWAY_POINTS, false, 160);
export const BAYFRONT_CURVE_SAMPLES = sampleCurvePoints(BAYFRONT_PARKWAY_POINTS, false, 140);
export const SOUTH_COAST_CURVE_SAMPLES = sampleCurvePoints(SOUTH_COAST_HIGHWAY_POINTS, false, 180);

export const ALL_CURVED_ROADS = [
  { id: 'vespucci', width: 34, sidewalk: 4.8, samples: VESPUCCI_CURVE_SAMPLES, hasMedian: false },
  { id: 'lapuerta', width: 36, sidewalk: 4.5, samples: LA_PUERTA_CURVE_SAMPLES, hasMedian: false },
  { id: 'vinewood', width: 32, sidewalk: 4.2, samples: VINEWOOD_CURVE_SAMPLES, hasMedian: false },
  { id: 'bayfront', width: 32, sidewalk: 4.4, samples: BAYFRONT_CURVE_SAMPLES, hasMedian: false },
  { id: 'southcoast', width: 34, sidewalk: 4.6, samples: SOUTH_COAST_CURVE_SAMPLES, hasMedian: false },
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
  oceanCenterX: 4400,
  oceanCenterZ: -2200,
  oceanRadius: 960,
  islandCenterX: 4400,
  islandCenterZ: -2200,
  islandRadius: 460,
  bridgeStartX: 3150,
  bridgeEndX: 3960,
  bridgeZ: -2200,
};

// ============================================================================
// ALL 46 REAL-TIME SUPABASE GLB CITIES (ENLARGED ~1.4x LONGER & WIDER)
// + REPEATED ACROSS OUTER SATELLITE CITIES IN THE 26.4 KM CONTINENT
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
  isSatellite?: boolean;
}

// Expand central 46 primary GLBs by 1.48x coordinate spread & 1.38x geometry scale
// so every house, road, and city is bigger, longer, and wider with zero overlap!
function enlargePrimaryDistrict(d: CustomDistrictSpec): CustomDistrictSpec {
  const COORD_MUL = 1.48;
  const SCALE_MUL = 1.38;
  const oldCX = d.centerX;
  const oldCZ = d.centerZ;
  const newCX = Math.round(oldCX * COORD_MUL);
  const newCZ = Math.round(oldCZ * COORD_MUL);
  const halfMinX = (oldCX - d.clearMinX) * SCALE_MUL;
  const halfMaxX = (d.clearMaxX - oldCX) * SCALE_MUL;
  const halfMinZ = (oldCZ - d.clearMinZ) * SCALE_MUL;
  const halfMaxZ = (d.clearMaxZ - oldCZ) * SCALE_MUL;
  return {
    ...d,
    centerX: newCX,
    centerZ: newCZ,
    scale: Number((d.scale * SCALE_MUL).toFixed(4)),
    clearMinX: Math.round(newCX - halfMinX),
    clearMaxX: Math.round(newCX + halfMaxX),
    clearMinZ: Math.round(newCZ - halfMinZ),
    clearMaxZ: Math.round(newCZ + halfMaxZ),
  };
}

const BASE_PRIMARY_DISTRICTS: readonly CustomDistrictSpec[] = [
  {
    id: 'diner',
    label: 'Route 66 Diner',
    url: '/models/districts/base_diner.glb',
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
    url: '/models/districts/base_nfs_garage.glb',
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
    url: '/models/districts/base_cobalt_loft.glb',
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
    url: '/models/districts/base_detective_office.glb',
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
    url: '/models/districts/base_street_city_8.glb',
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
    url: '/models/districts/base_burgerpiz.glb',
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
    url: '/models/districts/base_city_building.glb',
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
    url: '/models/districts/base_pine_garden.glb',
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
    url: '/models/districts/base_asian_city.glb',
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
    url: '/models/districts/base_san_francisco.glb',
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
    url: '/models/districts/base_terrain.glb',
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
  {
    id: 'courtyard_house',
    label: 'Vespucci Courtyard Estate',
    url: '/models/districts/base_courtyard_house.glb',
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
    url: '/models/districts/base_laundry_props.glb',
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
    url: '/models/districts/base_loft_interior.glb',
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
    url: '/models/districts/base_russian_apt.glb',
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
    url: '/models/districts/base_trailer_park.glb',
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
    url: '/models/districts/base_forest_mountains.glb',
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
    url: '/models/districts/base_forest_night_road.glb',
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
    url: '/models/districts/base_forest_night_road.glb',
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
    url: '/models/districts/base_forest_night_road.glb',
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
    url: '/models/districts/base_laundry_main.glb',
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
    url: '/models/districts/base_new_york_city.glb',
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
  {
    id: 'art_gallery',
    label: 'Civic Art Gallery',
    url: '/models/districts/base_art_gallery.glb',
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
    url: '/models/districts/base_detective_office_1.glb',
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
    url: '/models/districts/base_warhammer.glb',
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
    url: '/models/districts/base_laundry_main.glb',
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
    url: '/models/districts/base_road_hub.glb',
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
    url: '/models/districts/base_proc_city_5.glb',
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
    url: '/models/districts/base_american_road.glb',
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
    url: '/models/districts/base_cider_house.glb',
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
    url: '/models/districts/base_maple_lantern.glb',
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
    url: '/models/districts/base_london_city.glb',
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
  {
    id: 'city_building_s4',
    label: 'South Skyline Tower',
    url: '/models/districts/base_city_building.glb',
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
    url: '/models/districts/base_free_london_skyscraper.glb',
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
    url: '/models/districts/base_city_building.glb',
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
    url: '/models/districts/base_city_scene.glb',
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
    url: '/models/districts/base_beautiful_city.glb',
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
    label: 'La Puerta Tunnel 1',
    url: '/models/districts/base_tunnel_road.glb',
    dedupeKey: 'tunnel_road',
    centerX: -360,
    centerY: 0.22,
    centerZ: 590,
    rotY: 0,
    scale: 28,
    centerMode: 'bboxMinY',
    clearMinX: -430,
    clearMaxX: -290,
    clearMinZ: 566,
    clearMaxZ: 614,
    pinColor: '#334155',
  },
  {
    id: 'tunnel_road_2',
    label: 'La Puerta Tunnel 2',
    url: '/models/districts/base_tunnel_road.glb',
    dedupeKey: 'tunnel_road',
    centerX: -225,
    centerY: 0.22,
    centerZ: 590,
    rotY: 0,
    scale: 28,
    centerMode: 'bboxMinY',
    clearMinX: -295,
    clearMaxX: -155,
    clearMinZ: 566,
    clearMaxZ: 614,
    pinColor: '#334155',
  },
  {
    id: 'tunnel_road_3',
    label: 'La Puerta Tunnel 3',
    url: '/models/districts/base_tunnel_road.glb',
    dedupeKey: 'tunnel_road',
    centerX: -90,
    centerY: 0.22,
    centerZ: 590,
    rotY: 0,
    scale: 28,
    centerMode: 'bboxMinY',
    clearMinX: -160,
    clearMaxX: -20,
    clearMinZ: 566,
    clearMaxZ: 614,
    pinColor: '#334155',
  },
  {
    id: 'tunnel_road_4',
    label: 'La Puerta Tunnel 4',
    url: '/models/districts/base_tunnel_road.glb',
    dedupeKey: 'tunnel_road',
    centerX: 45,
    centerY: 0.22,
    centerZ: 590,
    rotY: 0,
    scale: 28,
    centerMode: 'bboxMinY',
    clearMinX: -25,
    clearMaxX: 115,
    clearMinZ: 566,
    clearMaxZ: 614,
    pinColor: '#334155',
  },
  {
    id: 'tunnel_road_5',
    label: 'La Puerta Tunnel 5',
    url: '/models/districts/base_tunnel_road.glb',
    dedupeKey: 'tunnel_road',
    centerX: 180,
    centerY: 0.22,
    centerZ: 590,
    rotY: 0,
    scale: 28,
    centerMode: 'bboxMinY',
    clearMinX: 110,
    clearMaxX: 250,
    clearMinZ: 566,
    clearMaxZ: 614,
    pinColor: '#334155',
  },
  {
    id: 'procedural_city_3',
    label: 'Southside Metro',
    url: '/models/districts/base_proc_city_3.glb',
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
    url: '/models/districts/base_american_road.glb',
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
    url: '/models/districts/base_american_intersection.glb',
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
    url: '/models/districts/base_hongkong.glb',
    dedupeKey: 'hongkong',
    centerX: 1860,
    centerY: 0.24,
    centerZ: 740,
    rotY: 0,
    scale: 2.65,
    centerMode: 'bboxMinY',
    clearMinX: 1694,
    clearMaxX: 2026,
    clearMinZ: 584,
    clearMaxZ: 896,
    pinColor: '#e11d48',
  },
  {
    id: 'grand_road_boulevard',
    label: 'Grand Highway Boulevard 1',
    url: '/models/districts/base_road_1.glb',
    dedupeKey: 'road_1',
    centerX: 90,
    centerY: 0.22,
    centerZ: 955,
    rotY: 0,
    scale: 0.038,
    centerMode: 'bboxMinY',
    clearMinX: 0,
    clearMaxX: 185,
    clearMinZ: 928,
    clearMaxZ: 982,
    pinColor: '#475569',
  },
  {
    id: 'grand_road_boulevard_2',
    label: 'Grand Highway Boulevard 2',
    url: '/models/districts/base_road_1.glb',
    dedupeKey: 'road_1',
    centerX: 280,
    centerY: 0.22,
    centerZ: 955,
    rotY: 0,
    scale: 0.038,
    centerMode: 'bboxMinY',
    clearMinX: 185,
    clearMaxX: 375,
    clearMinZ: 928,
    clearMaxZ: 982,
    pinColor: '#475569',
  },
  {
    id: 'grand_road_boulevard_3',
    label: 'Grand Highway Boulevard 3',
    url: '/models/districts/base_road_1.glb',
    dedupeKey: 'road_1',
    centerX: 470,
    centerY: 0.22,
    centerZ: 955,
    rotY: 0,
    scale: 0.038,
    centerMode: 'bboxMinY',
    clearMinX: 375,
    clearMaxX: 565,
    clearMinZ: 928,
    clearMaxZ: 982,
    pinColor: '#475569',
  },
  {
    id: 'grand_road_boulevard_4',
    label: 'Grand Highway Boulevard 4',
    url: '/models/districts/base_road_1.glb',
    dedupeKey: 'road_1',
    centerX: 660,
    centerY: 0.22,
    centerZ: 955,
    rotY: 0,
    scale: 0.038,
    centerMode: 'bboxMinY',
    clearMinX: 565,
    clearMaxX: 755,
    clearMinZ: 928,
    clearMaxZ: 982,
    pinColor: '#475569',
  },
  {
    id: 'grand_road_boulevard_5',
    label: 'Grand Highway Boulevard 5',
    url: '/models/districts/base_road_1.glb',
    dedupeKey: 'road_1',
    centerX: 850,
    centerY: 0.22,
    centerZ: 955,
    rotY: 0,
    scale: 0.038,
    centerMode: 'bboxMinY',
    clearMinX: 755,
    clearMaxX: 945,
    clearMinZ: 928,
    clearMaxZ: 982,
    pinColor: '#475569',
  },
  {
    id: 'city_road_hub_2',
    label: 'Eastside Road Hub',
    url: '/models/districts/base_road_hub.glb',
    dedupeKey: 'road_hub',
    centerX: 1320,
    centerY: 0.22,
    centerZ: -760,
    rotY: Math.PI / 2,
    scale: 0.65,
    centerMode: 'bboxMinY',
    clearMinX: 1120,
    clearMaxX: 1520,
    clearMinZ: -920,
    clearMaxZ: -600,
    pinColor: '#64748b',
  },
  {
    id: 'american_road_3',
    label: 'Vinewood Outer Highway',
    url: '/models/districts/base_american_road.glb',
    dedupeKey: 'american_road',
    centerX: 1320,
    centerY: 0.28,
    centerZ: -1220,
    rotY: 0.15,
    scale: 0.068,
    centerMode: 'bboxMinY',
    clearMinX: 1140,
    clearMaxX: 1500,
    clearMinZ: -1440,
    clearMaxZ: -1000,
    pinColor: '#0284c7',
  },
  {
    id: 'american_road_4',
    label: 'Westside Canyon Highway',
    url: '/models/districts/base_american_road.glb',
    dedupeKey: 'american_road',
    centerX: -1560,
    centerY: 0.28,
    centerZ: -740,
    rotY: 0.35,
    scale: 0.068,
    centerMode: 'bboxMinY',
    clearMinX: -1740,
    clearMaxX: -1380,
    clearMinZ: -960,
    clearMaxZ: -520,
    pinColor: '#0284c7',
  },
  {
    id: 'american_road_5',
    label: 'Vespucci South Connector',
    url: '/models/districts/base_american_road.glb',
    dedupeKey: 'american_road',
    centerX: -1620,
    centerY: 0.28,
    centerZ: 640,
    rotY: -0.45,
    scale: 0.068,
    centerMode: 'bboxMinY',
    clearMinX: -1800,
    clearMaxX: -1440,
    clearMinZ: 440,
    clearMaxZ: 840,
    pinColor: '#0284c7',
  },
  {
    id: 'industrial_study',
    label: 'Southside Industrial Works',
    url: '/models/districts/base_industrial_study.glb',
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
    url: '/models/districts/base_tacos.glb',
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

const EXTRA_PRIMARY_DISTRICTS: readonly CustomDistrictSpec[] = [
  {
    id: 'gas_station_lowpoly',
    label: 'Los Santos Gas Station',
    url: '/models/districts/user_gas_station.glb',
    dedupeKey: 'gas_station_lowpoly',
    centerX: -2350,
    centerY: 0.24,
    centerZ: -110,
    rotY: 0,
    scale: 3.4,
    centerMode: 'bboxMinY',
    clearMinX: -2396,
    clearMaxX: -2304,
    clearMinZ: -158,
    clearMaxZ: -62,
    pinColor: '#f59e0b',
  },
  {
    id: 'old_highway_cpm',
    label: 'Old Highway CPM',
    url: '/models/districts/dist_12_old_highway_cpm.glb',
    dedupeKey: 'old_highway_cpm',
    centerX: -2650,
    centerY: 0.24,
    centerZ: -390,
    rotY: 0,
    scale: 0.48,
    centerMode: 'bboxZeroY',
    groundY: -2.6,
    clearMinX: -3065,
    clearMaxX: -2235,
    clearMinZ: -555,
    clearMaxZ: -225,
    pinColor: '#0284c7',
  },
  {
    id: 'old_parking_cpm',
    label: 'Old Parking Level CPM',
    url: '/models/districts/dist_13_old_parking_cpm.glb',
    dedupeKey: 'old_parking_cpm',
    centerX: -3420,
    centerY: 0.24,
    centerZ: 420,
    rotY: 0,
    scale: 1.55,
    centerMode: 'bboxZeroY',
    groundY: 0.4,
    clearMinX: -3660,
    clearMaxX: -3180,
    clearMinZ: 140,
    clearMaxZ: 700,
    pinColor: '#0ea5e9',
  },
  {
    id: 'tower_building',
    label: 'Downtown Highrise Tower',
    url: '/models/districts/dist_04_building.glb',
    dedupeKey: 'tower_building',
    centerX: -210,
    centerY: 0.26,
    centerZ: -145,
    rotY: 0,
    scale: 4.5,
    centerMode: 'bboxMinY',
    clearMinX: -238,
    clearMaxX: -182,
    clearMinZ: -173,
    clearMaxZ: -117,
    pinColor: '#6366f1',
  },
  {
    id: 'model_pack',
    label: 'Boulevard Pavilion Row',
    url: '/models/districts/user_model_pack.glb',
    dedupeKey: 'model_pack',
    centerX: -420,
    centerY: 0.26,
    centerZ: 120,
    rotY: 0,
    scale: 2.8,
    centerMode: 'bboxMinY',
    clearMinX: -520,
    clearMaxX: -320,
    clearMinZ: 102,
    clearMaxZ: 138,
    pinColor: '#ec4899',
  },
  {
    id: 'basalt_house',
    label: 'Basalt Modern House',
    url: '/models/districts/dist_03_basalt_house.glb',
    dedupeKey: 'basalt_house',
    centerX: -2950,
    centerY: 0.24,
    centerZ: 960,
    rotY: 0,
    scale: 1.35,
    centerMode: 'bboxZeroY',
    groundY: -0.2,
    clearMinX: -3122,
    clearMaxX: -2778,
    clearMinZ: 788,
    clearMaxZ: 1132,
    pinColor: '#10b981',
  },
  {
    id: 'copperleaf_cottage',
    label: 'Copperleaf Estate',
    url: '/models/districts/dist_07_copperleaf_cottage.glb',
    dedupeKey: 'copperleaf_cottage',
    centerX: -2950,
    centerY: 0.24,
    centerZ: 1380,
    rotY: 0,
    scale: 1.45,
    centerMode: 'bboxZeroY',
    groundY: 0,
    clearMinX: -3095,
    clearMaxX: -2805,
    clearMinZ: 1235,
    clearMaxZ: 1525,
    pinColor: '#d97706',
  },
  {
    id: 'canopy_conservatory',
    label: 'Canopy Conservatory',
    url: '/models/districts/dist_05_canopy_conservatory.glb',
    dedupeKey: 'canopy_conservatory',
    centerX: 1480,
    centerY: 0.24,
    centerZ: -1960,
    rotY: 0,
    scale: 3.2,
    centerMode: 'bboxMinY',
    clearMinX: 1380,
    clearMaxX: 1580,
    clearMinZ: -2060,
    clearMaxZ: -1860,
    pinColor: '#14b8a6',
  },
  {
    id: 'rawlings_conservatory',
    label: 'Rawlings Glass Conservatory',
    url: '/models/districts/dist_09_rawlings_conservatory.glb',
    dedupeKey: 'rawlings_conservatory',
    centerX: 1480,
    centerY: 0.24,
    centerZ: -1620,
    rotY: 0,
    scale: 2.4,
    centerMode: 'bboxZeroY',
    groundY: -7.8,
    clearMinX: 1424,
    clearMaxX: 1536,
    clearMinZ: -1763,
    clearMaxZ: -1477,
    pinColor: '#06b6d4',
  },
  {
    id: 'onyx_gallery',
    label: 'Onyx Cultural Gallery',
    url: '/models/districts/dist_14_onyx_gallery.glb',
    dedupeKey: 'onyx_gallery',
    centerX: -1100,
    centerY: 0.24,
    centerZ: 1620,
    rotY: 0,
    scale: 2.4,
    centerMode: 'bboxZeroY',
    groundY: -0.2,
    clearMinX: -1200,
    clearMaxX: -1000,
    clearMinZ: 1520,
    clearMaxZ: 1720,
    pinColor: '#8b5cf6',
  },
  {
    id: 'walnut_gallery',
    label: 'Walnut Grand Gallery',
    url: '/models/districts/dist_19_walnut_gallery.glb',
    dedupeKey: 'walnut_gallery',
    centerX: -1440,
    centerY: 0.24,
    centerZ: 1620,
    rotY: 0,
    scale: 2.3,
    centerMode: 'bboxMinY',
    clearMinX: -1552,
    clearMaxX: -1328,
    clearMinZ: 1518,
    clearMaxZ: 1722,
    pinColor: '#f43f5e',
  },
  {
    id: 'ronan_sketchup',
    label: 'Ronan Architectural Complex',
    url: '/models/districts/user_ronan_building.glb',
    dedupeKey: 'ronan_sketchup',
    centerX: 1980,
    centerY: 0.24,
    centerZ: -2640,
    rotY: 0,
    scale: 1.3,
    centerMode: 'bboxMinY',
    clearMinX: 1795,
    clearMaxX: 2165,
    clearMinZ: -2807,
    clearMaxZ: -2473,
    pinColor: '#3b82f6',
  },
  {
    id: 'ribbon_valley',
    label: 'Ribbon Valley Park',
    url: '/models/districts/dist_15_ribbon_valley.glb',
    dedupeKey: 'ribbon_valley',
    centerX: -2980,
    centerY: 0.22,
    centerZ: -1450,
    rotY: 0,
    scale: 1.25,
    centerMode: 'bboxZeroY',
    groundY: 0,
    clearMinX: -3165,
    clearMaxX: -2795,
    clearMinZ: -1635,
    clearMaxZ: -1265,
    pinColor: '#22c55e',
  },
  {
    id: 'army_menu_map',
    label: 'Desert Proving Ground',
    url: '/models/districts/dist_10_army_menu_map.glb',
    dedupeKey: 'army_menu_map',
    centerX: -5850,
    centerY: 0.22,
    centerZ: -390,
    rotY: 0,
    scale: 0.36,
    centerMode: 'bboxZeroY',
    groundY: 0,
    clearMinX: -6135,
    clearMaxX: -5565,
    clearMinZ: -595,
    clearMaxZ: -185,
    pinColor: '#eab308',
  },
  {
    id: 'arizona_driving',
    label: 'Arizona Driving School',
    url: '/models/districts/dist_01_arizona.glb',
    dedupeKey: 'arizona_driving',
    centerX: -4250,
    centerY: 0.22,
    centerZ: -680,
    rotY: 0,
    scale: 0.14,
    centerMode: 'bboxZeroY',
    groundY: 0,
    clearMinX: -4400,
    clearMaxX: -4100,
    clearMinZ: -1107,
    clearMaxZ: -252,
    pinColor: '#f97316',
  },
  {
    id: 'bahrain_circuit',
    label: 'Bahrain Grand Prix Circuit',
    url: '/models/districts/dist_02_bahrain.glb',
    dedupeKey: 'bahrain_circuit',
    centerX: -3950,
    centerY: 0.22,
    centerZ: 2250,
    rotY: 0,
    scale: 0.34,
    centerMode: 'bboxZeroY',
    groundY: 99.0,
    clearMinX: -4250,
    clearMaxX: -3650,
    clearMinZ: 1950,
    clearMaxZ: 2550,
    pinColor: '#ef4444',
  },
  {
    id: 'spa_circuit',
    label: 'Spa-Francorchamps Circuit',
    url: '/models/districts/dist_06_spa_circuit.glb',
    dedupeKey: 'spa_circuit',
    centerX: 2320,
    centerY: 0.22,
    centerZ: 2280,
    rotY: 0,
    scale: 0.18,
    centerMode: 'bboxZeroY',
    groundY: -12.0,
    clearMinX: 2028,
    clearMaxX: 2612,
    clearMinZ: 1748,
    clearMaxZ: 2812,
    pinColor: '#dc2626',
  },
  {
    id: 'cpm_garage',
    label: 'CPM Tuning Garage',
    url: '/models/districts/cpm_garage_v2.glb',
    dedupeKey: 'cpm_garage',
    centerX: -180,
    centerY: 0.24,
    centerZ: 189,
    rotY: Math.PI,
    scale: 2.35,
    centerMode: 'none',
    clearMinX: -316,
    clearMaxX: -44,
    clearMinZ: 34,
    clearMaxZ: 269,
    pinColor: '#ef4444',
  },
];

const PRIMARY_DISTRICTS: CustomDistrictSpec[] = [
  ...BASE_PRIMARY_DISTRICTS.map(enlargePrimaryDistrict),
  ...EXTRA_PRIMARY_DISTRICTS,
];

// Repeat ALL enlarged user GLBs & architectural districts across 4 Giant Outer Satellite Metropolises
// (North Fierro, East Liberty, South Ventura, West Canyon) — zero extra network fetches!
const SATELLITE_HUB_OFFSETS: ReadonlyArray<{
  tag: string;
  title: string;
  ox: number;
  oz: number;
}> = [
  { tag: 'sat_n', title: 'North Fierro', ox: -2550, oz: -6950 },
  { tag: 'sat_e', title: 'East Liberty', ox: 7250, oz: -1750 },
  { tag: 'sat_s', title: 'South Ventura', ox: 1950, oz: 6950 },
  { tag: 'sat_w', title: 'West Canyon', ox: -2150, oz: 6950 },
];

const SATELLITE_EXCLUDED_KEYS = new Set([
  'arizona_driving',
  'bahrain_circuit',
  'spa_circuit',
  'army_menu_map',
  'ribbon_valley',
  'cpm_garage',
]);

const SATELLITE_DISTRICTS: CustomDistrictSpec[] = [];
const satHubBuckets: CustomDistrictSpec[][] = SATELLITE_HUB_OFFSETS.map(() => []);
PRIMARY_DISTRICTS.filter((src) => !SATELLITE_EXCLUDED_KEYS.has(src.dedupeKey)).forEach(
  (src, idx) => {
    const hubIdx = idx % SATELLITE_HUB_OFFSETS.length;
    satHubBuckets[hubIdx].push(src);
  },
);

satHubBuckets.forEach((items, hubIdx) => {
  const hub = SATELLITE_HUB_OFFSETS[hubIdx];
  const rowsCount = 3;
  const colsPerRow = Math.ceil(items.length / rowsCount);
  // Precompute row depths and total widths to center neatly around (hub.ox, hub.oz)
  const rowWidths: number[] = [];
  const rowDepths: number[] = [];
  const gap = 95;
  for (let r = 0; r < rowsCount; r++) {
    const slice = items.slice(r * colsPerRow, (r + 1) * colsPerRow);
    let sumW = 0;
    let maxD = 0;
    for (const s of slice) {
      const w = Math.max(240, s.clearMaxX - s.clearMinX);
      const d = Math.max(240, s.clearMaxZ - s.clearMinZ);
      sumW += w;
      if (d > maxD) maxD = d;
    }
    sumW += Math.max(0, slice.length - 1) * gap;
    rowWidths.push(sumW);
    rowDepths.push(maxD);
  }
  const totalDepth = rowDepths.reduce((a, b) => a + b, 0) + Math.max(0, rowsCount - 1) * gap;
  let curZ = hub.oz - totalDepth * 0.5;

  for (let r = 0; r < rowsCount; r++) {
    const slice = items.slice(r * colsPerRow, (r + 1) * colsPerRow);
    const czBase = curZ + rowDepths[r] * 0.5;
    let curX = hub.ox - rowWidths[r] * 0.5;
    slice.forEach((src, cIdx) => {
      const halfW = Math.max(120, (src.clearMaxX - src.clearMinX) * 0.5);
      const halfD = Math.max(120, (src.clearMaxZ - src.clearMinZ) * 0.5);
      const cx = Math.round(curX + halfW);
      const cz = Math.round(czBase);
      curX += halfW * 2 + gap;
      SATELLITE_DISTRICTS.push({
        ...src,
        id: `${hub.tag}_${src.id}`,
        label: `${hub.title} · ${src.label}`,
        centerX: cx,
        centerZ: cz,
        rotY: (src.rotY + ((cIdx % 4) * Math.PI) / 2) % (Math.PI * 2),
        clearMinX: Math.round(cx - halfW),
        clearMaxX: Math.round(cx + halfW),
        clearMinZ: Math.round(cz - halfD),
        clearMaxZ: Math.round(cz + halfD),
        isSatellite: true,
      });
    });
    curZ += rowDepths[r] + gap;
  }
});

export const CUSTOM_DISTRICTS: readonly CustomDistrictSpec[] = [
  ...PRIMARY_DISTRICTS,
  ...SATELLITE_DISTRICTS,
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
    position: new THREE.Vector3(-216, 15.0, 88),
    target: new THREE.Vector3(-172, 13.5, 184),
  },
  {
    label: 'Right Corner View',
    position: new THREE.Vector3(-142, 15.5, 94),
    target: new THREE.Vector3(-184, 13.5, 184),
  },
  {
    label: 'Front Bay Overview',
    position: new THREE.Vector3(-180, 17.5, 78),
    target: new THREE.Vector3(-180, 13.5, 186),
  },
];

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'cpm_garage',
    label: 'CPM Tuning Garage',
    position: new THREE.Vector3(-216, 15.0, 88),
    target: new THREE.Vector3(-172, 13.5, 184),
  },
  {
    id: 'diner',
    label: 'Los Santos Boulevard',
    position: new THREE.Vector3(-1960, 8.8, 16),
    target: new THREE.Vector3(-1480, 7.2, -32),
  },
  {
    id: 'oil_refinery',
    label: 'San Andreas Oil Refinery',
    position: new THREE.Vector3(5750, 145, 5880),
    target: new THREE.Vector3(6400, 24, 5200),
  },
  {
    id: 'deep_forest',
    label: 'Redwood Deep Forest',
    position: new THREE.Vector3(-5650, 78, 6950),
    target: new THREE.Vector3(-6200, 12, 6400),
  },
  {
    id: 'river_valley',
    label: 'San Andreas River Bridge',
    position: new THREE.Vector3(2420, 120, 320),
    target: new THREE.Vector3(2840, 10, 0),
  },
  {
    id: 'glacier_state',
    label: 'Frostpeak Ice State',
    position: new THREE.Vector3(5650, 185, -5500),
    target: new THREE.Vector3(6600, 26, -6400),
  },
  {
    id: 'desert_state',
    label: 'Bone County Sand Desert',
    position: new THREE.Vector3(-6250, 130, 850),
    target: new THREE.Vector3(-6800, 16, 250),
  },
  {
    id: 'harbor_state',
    label: 'East Harbor Island',
    position: new THREE.Vector3(7650, 145, 2420),
    target: new THREE.Vector3(8450, 20, 1850),
  },
  {
    id: 'red_bridge',
    label: 'Glacier Suspension Bridge',
    position: new THREE.Vector3(3550, 110, -4820),
    target: new THREE.Vector3(4100, 20, -5200),
  },
  {
    id: 'north_metro',
    label: 'North Fierro Metro',
    position: new THREE.Vector3(-2950, 195, -6250),
    target: new THREE.Vector3(-2550, 30, -6950),
  },
  {
    id: 'east_metro',
    label: 'East Liberty Metro',
    position: new THREE.Vector3(6550, 185, -1080),
    target: new THREE.Vector3(7250, 30, -1750),
  },
  {
    id: 'south_metro',
    label: 'South Ventura Metro',
    position: new THREE.Vector3(1350, 185, 7600),
    target: new THREE.Vector3(1950, 30, 6950),
  },
  {
    id: 'west_metro',
    label: 'South Canyon Metro',
    position: new THREE.Vector3(-2750, 175, 7600),
    target: new THREE.Vector3(-2150, 30, 6950),
  },
  {
    id: 'san_francisco',
    label: 'San Francisco Bay',
    position: new THREE.Vector3(-1900, 220, -1900),
    target: new THREE.Vector3(-2398, 36, -2486),
  },
  {
    id: 'new_york_city',
    label: 'New York City',
    position: new THREE.Vector3(-140, 210, 2860),
    target: new THREE.Vector3(-533, 45, 2516),
  },
  {
    id: 'london_city',
    label: 'London City',
    position: new THREE.Vector3(620, 215, -2260),
    target: new THREE.Vector3(1095, 42, -2753),
  },
  {
    id: 'hongkong',
    label: 'Hong Kong Metro',
    position: new THREE.Vector3(2350, 165, 1380),
    target: new THREE.Vector3(2753, 42, 1095),
  },
  {
    id: 'city_scene',
    label: 'Downtown Metro',
    position: new THREE.Vector3(1380, 120, 580),
    target: new THREE.Vector3(1658, 28, 340),
  },
  {
    id: 'beautiful_city',
    label: 'Emerald Metro',
    position: new THREE.Vector3(1960, 128, 620),
    target: new THREE.Vector3(2279, 32, 363),
  },
  {
    id: 'asian_city',
    label: 'Neon Asian City',
    position: new THREE.Vector3(-1140, 110, -1460),
    target: new THREE.Vector3(-1391, 24, -1746),
  },
  {
    id: 'island',
    label: 'Blue Island',
    position: new THREE.Vector3(3880, 82, -1980),
    target: new THREE.Vector3(4400, 6, -2200),
  },
  {
    id: 'vespucci',
    label: 'Vespucci Coast',
    position: new THREE.Vector3(-2420, 42, 480),
    target: new THREE.Vector3(-2620, 10, 0),
  },
  {
    id: 'vinewood',
    label: 'Vinewood Hills',
    position: new THREE.Vector3(-980, 105, -1750),
    target: new THREE.Vector3(-620, 24, -2200),
  },
  {
    id: 'old_highway_cpm',
    label: 'Old Highway CPM',
    position: new THREE.Vector3(-2320, 72, -140),
    target: new THREE.Vector3(-2650, 12, -390),
  },
  {
    id: 'old_parking_cpm',
    label: 'Old Parking Level CPM',
    position: new THREE.Vector3(-3080, 88, 690),
    target: new THREE.Vector3(-3420, 14, 420),
  },
  {
    id: 'gas_station_lowpoly',
    label: 'Los Santos Gas Station',
    position: new THREE.Vector3(-2240, 24, -45),
    target: new THREE.Vector3(-2350, 8, -110),
  },
  {
    id: 'arizona_driving',
    label: 'Arizona Driving School',
    position: new THREE.Vector3(-3960, 110, -340),
    target: new THREE.Vector3(-4250, 16, -680),
  },
  {
    id: 'bahrain_circuit',
    label: 'Bahrain Grand Prix Circuit',
    position: new THREE.Vector3(-3550, 145, 2650),
    target: new THREE.Vector3(-3950, 18, 2250),
  },
  {
    id: 'spa_circuit',
    label: 'Spa-Francorchamps Circuit',
    position: new THREE.Vector3(1880, 145, 2720),
    target: new THREE.Vector3(2320, 18, 2280),
  },
  {
    id: 'rawlings_conservatory',
    label: 'Rawlings Glass Conservatory',
    position: new THREE.Vector3(1240, 68, -1440),
    target: new THREE.Vector3(1480, 14, -1620),
  },
];

export function sanAndreasCoastRadius(x: number, z: number): number {
  const ang = Math.atan2(z, x);
  return (
    10850 +
    Math.sin(ang * 3 + 0.5) * 620 +
    Math.cos(ang * 5 - 1.1) * 410 +
    Math.sin(ang * 2 + 2.2) * 480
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
    z <= DESERT_STATE.maxZ
  );
}

export function isInDeepForestState(x: number, z: number): boolean {
  return (
    Math.hypot(x - DEEP_FOREST_STATE.centerX, z - DEEP_FOREST_STATE.centerZ) <=
    DEEP_FOREST_STATE.radius
  );
}

export function isInOilRefineryState(x: number, z: number): boolean {
  return (
    x >= OIL_REFINERY_STATE.minX &&
    x <= OIL_REFINERY_STATE.maxX &&
    z >= OIL_REFINERY_STATE.minZ &&
    z <= OIL_REFINERY_STATE.maxZ
  );
}

export function distanceToRiver(x: number, z: number): number {
  return distanceToCurveSamples(x, z, RIVER_CURVE_SAMPLES);
}

export function terrainHeightAt(x: number, z: number): number {
  const distBlueOcean = Math.hypot(x - BLUE_ISLAND.oceanCenterX, z - BLUE_ISLAND.oceanCenterZ);
  if (distBlueOcean < BLUE_ISLAND.oceanRadius) {
    const distIsland = Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ);
    if (distIsland < BLUE_ISLAND.islandRadius) {
      const shoreT = THREE.MathUtils.clamp((BLUE_ISLAND.islandRadius - distIsland) / 68, 0, 1);
      const interiorBump =
        Math.sin(x * 0.018) * Math.cos(z * 0.018) * 1.8 * Math.max(0, 1 - distIsland / 300);
      return THREE.MathUtils.lerp(-4.0, 2.2 + Math.max(0, interiorBump), shoreT);
    }
    const basinT = THREE.MathUtils.clamp((BLUE_ISLAND.oceanRadius - distBlueOcean) / 140, 0, 1);
    return THREE.MathUtils.lerp(0, -9.5, basinT);
  }

  // East Harbor Bay & Island
  const distHarborOcean = Math.hypot(x - HARBOR_STATE.oceanCenterX, z - HARBOR_STATE.oceanCenterZ);
  if (distHarborOcean < HARBOR_STATE.oceanRadius) {
    const distHarborIsland = Math.hypot(
      x - HARBOR_STATE.islandCenterX,
      z - HARBOR_STATE.islandCenterZ,
    );
    if (distHarborIsland < HARBOR_STATE.islandRadius) {
      const shoreT = THREE.MathUtils.clamp((HARBOR_STATE.islandRadius - distHarborIsland) / 85, 0, 1);
      return THREE.MathUtils.lerp(-4.5, 2.0, shoreT);
    }
    const basinT = THREE.MathUtils.clamp((HARBOR_STATE.oceanRadius - distHarborOcean) / 150, 0, 1);
    return THREE.MathUtils.lerp(0, -11.0, basinT);
  }

  // Glacial Bay Channel separating NE Glacier State from mainland
  const distGlacierBay = Math.hypot(
    x - GLACIER_STATE.channelCenterX,
    z - GLACIER_STATE.channelCenterZ,
  );
  if (distGlacierBay < 640) {
    const t = THREE.MathUtils.clamp((640 - distGlacierBay) / 160, 0, 1);
    return THREE.MathUtils.lerp(0, -8.5, t);
  }

  const radial = Math.hypot(x, z);
  const coastR = sanAndreasCoastRadius(x, z);
  if (radial > coastR - 140) {
    const coastDepth = THREE.MathUtils.clamp((radial - (coastR - 140)) / 360, 0, 1);
    return THREE.MathUtils.lerp(0, -15.0, coastDepth);
  }

  // San Andreas Winding River Channel (150m wide carved riverbed)
  const dRiver = distanceToRiver(x, z);
  if (dRiver < 115) {
    const bankT = THREE.MathUtils.clamp((115 - dRiver) / 55, 0, 1);
    return THREE.MathUtils.lerp(0, -5.8, bankT);
  }

  // Keep Regional Expressway Corridors, Satellite Hubs & All GLB Districts Flat
  const inMainEW = x >= -10100 && x <= 10100 && Math.abs(z) <= 220;
  const inMainNS = z >= -10100 && z <= 10100 && Math.abs(x) <= 220;
  const inRegionalRing =
    (Math.abs(x - 5200) <= 180 && z >= -7500 && z <= 7500) ||
    (Math.abs(x - -5200) <= 180 && z >= -7500 && z <= 7500) ||
    (Math.abs(z - 5200) <= 180 && x >= -7500 && x <= 7500) ||
    (Math.abs(z - -5200) <= 180 && x >= -7500 && x <= 7500);

  if (inMainEW || inMainNS || inRegionalRing || isInCustomDistrict(x, z, 65)) {
    return 0;
  }

  // Satellite Hub Flat Basins & Oil Refinery Flat Industrial Pad
  if (
    isInOilRefineryState(x, z) ||
    Math.hypot(x - -2550, z - -6950) < 2250 ||
    Math.hypot(x - 7250, z - -1750) < 2150 ||
    Math.hypot(x - 1950, z - 6950) < 2150 ||
    Math.hypot(x - -2150, z - 6950) < 2150
  ) {
    return 0;
  }

  // Central Metro Urban Basin Flat Floor (all enlarged primary cities & suburbs)
  if (Math.abs(x) < 2850 && Math.abs(z) < 2850) {
    return 0;
  }

  // Flat Glacier Town Core & Desert Oasis Town Core
  const distGlacierTown = Math.hypot(x - GLACIER_STATE.centerX, z - GLACIER_STATE.centerZ);
  if (distGlacierTown < 1550) return 0;

  if (isInDesertState(x, z)) {
    if (Math.abs(z) < 620 || Math.abs(x - -6800) < 520) return 0;
  }

  // Flat Deep Forest clearing trails so users can walk inside forest & bushes comfortably
  const distForest = Math.hypot(x - DEEP_FOREST_STATE.centerX, z - DEEP_FOREST_STATE.centerZ);
  if (distForest < 1300) {
    const gentleTrail =
      Math.sin(x * 0.004) * Math.cos(z * 0.004) * 3.5 *
      THREE.MathUtils.clamp((distForest - 400) / 900, 0, 1);
    return Math.max(0, gentleTrail);
  }

  let minCurveDist = Infinity;
  for (const cr of ALL_CURVED_ROADS) {
    const d = distanceToCurveSamples(x, z, cr.samples);
    if (d < minCurveDist) minCurveDist = d;
  }
  if (minCurveDist < 55) return 0;

  const coastTaper = THREE.MathUtils.clamp((coastR - 180 - radial) / 480, 0, 1);
  const riverTaper = THREE.MathUtils.clamp((dRiver - 115) / 140, 0, 1);

  // Bone County Desert Sand Dunes
  if (isInDesertState(x, z)) {
    const dune =
      Math.sin(x * 0.0032 + z * 0.0018) * 22 +
      Math.cos(z * 0.0042 - x * 0.0014) * 14 +
      24;
    return Math.max(0, dune * coastTaper * riverTaper);
  }

  // Frostpeak Giant Glacier Mountains
  if (isInGlacierState(x, z)) {
    const glacierBlend = THREE.MathUtils.clamp((distGlacierTown - 1550) / 450, 0, 1);
    const icePeaks =
      (Math.abs(Math.sin(x * 0.0038) * Math.cos(z * 0.0036)) * 115 +
        Math.sin(x * 0.009) * 24 +
        36) *
      glacierBlend;
    return Math.max(0, icePeaks * coastTaper * riverTaper);
  }

  // Rolling Foothills & Outer Mountain Ranges across the 26.4 km Continent
  const hills =
    Math.sin(x * 0.0022) * Math.cos(z * 0.0025) * 62 +
    Math.sin(x * 0.0065 + 1.4) * Math.sin(z * 0.006) * 26 +
    46;

  return Math.max(0, hills * coastTaper * riverTaper);
}

export function isOnPavedSurface(x: number, z: number, margin = 0): boolean {
  const radial = Math.hypot(x, z);
  const coastR = sanAndreasCoastRadius(x, z);
  if (radial > coastR - 140 - margin) {
    return true;
  }

  // River Channel Water
  if (distanceToRiver(x, z) < 92 + margin) {
    return true;
  }

  // Blue Island Ocean & Island Ring
  const distOcean = Math.hypot(x - BLUE_ISLAND.oceanCenterX, z - BLUE_ISLAND.oceanCenterZ);
  const distIsland = Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ);
  if (distOcean < BLUE_ISLAND.oceanRadius && distIsland > BLUE_ISLAND.islandRadius - 30) {
    return true;
  }
  if (Math.abs(distIsland - 220) < 20 + margin) return true;
  if (
    z >= BLUE_ISLAND.bridgeZ - 22 - margin &&
    z <= BLUE_ISLAND.bridgeZ + 22 + margin &&
    x >= 2950 &&
    x <= 4420
  ) {
    return true;
  }

  // East Harbor Bay & Bridge
  const distHarborOcean = Math.hypot(x - HARBOR_STATE.oceanCenterX, z - HARBOR_STATE.oceanCenterZ);
  const distHarborIsland = Math.hypot(
    x - HARBOR_STATE.islandCenterX,
    z - HARBOR_STATE.islandCenterZ,
  );
  if (
    distHarborOcean < HARBOR_STATE.oceanRadius &&
    distHarborIsland > HARBOR_STATE.islandRadius - 32
  ) {
    return true;
  }
  if (
    z >= HARBOR_STATE.bridgeZ - 24 - margin &&
    z <= HARBOR_STATE.bridgeZ + 24 + margin &&
    x >= 5200 &&
    x <= 9100
  ) {
    return true;
  }

  // Glacial Bay & Suspension Bridge
  if (
    Math.hypot(x - GLACIER_STATE.channelCenterX, z - GLACIER_STATE.channelCenterZ) <
    640 + margin
  ) {
    return true;
  }
  if (
    z >= GLACIER_STATE.bridgeZ - 24 - margin &&
    z <= GLACIER_STATE.bridgeZ + 24 + margin &&
    x >= 0 &&
    x <= 7200
  ) {
    return true;
  }
  if (
    Math.abs(x - GLACIER_STATE.centerX) <= 24 + margin &&
    z >= -7800 &&
    z <= -4800
  ) {
    return true;
  }

  for (const cr of ALL_CURVED_ROADS) {
    const roadHalf = cr.width * 0.5 + cr.sidewalk + margin;
    if (distanceToCurveSamples(x, z, cr.samples) <= roadHalf) {
      return true;
    }
  }

  // Main Cross-Continent Expressways ([-10000, 10000])
  const hwHalf = HIGHWAY_WIDTH * 0.5 + SIDEWALK_WIDTH + margin;
  if (x >= -10000 && x <= 10000 && Math.abs(z) <= hwHalf) return true;
  if (z >= -10000 && z <= 10000 && Math.abs(x) <= hwHalf) return true;

  // Regional Ring Highways (x = ±5200, z = ±5200)
  if (x >= -7800 && x <= 7800 && (Math.abs(z - 5200) <= hwHalf || Math.abs(z - -5200) <= hwHalf)) {
    return true;
  }
  if (z >= -7800 && z <= 7800 && (Math.abs(x - 5200) <= hwHalf || Math.abs(x - -5200) <= hwHalf)) {
    return true;
  }

  // Desert N-S Boulevard (-6800) & Deep Forest Trails (-6200, 6400)
  if (Math.abs(x - -6800) <= 24 + margin && z >= -2400 && z <= 3600) return true;
  if (Math.abs(x - DEEP_FOREST_STATE.centerX) <= 20 + margin && z >= 4600 && z <= 7900) return true;
  if (Math.abs(z - DEEP_FOREST_STATE.centerZ) <= 20 + margin && x >= -7800 && x <= -4800) return true;

  // Oil Refinery Internal Perimeter & Spine Roads
  if (Math.abs(x - OIL_REFINERY_STATE.centerX) <= 22 + margin && z >= 4050 && z <= 6350) return true;
  if (Math.abs(z - OIL_REFINERY_STATE.centerZ) <= 22 + margin && x >= 5200 && x <= 7750) return true;

  // Connector roads linking new districts directly to the expressways
  if (Math.abs(z - -190) <= 22 + margin && x >= -3100 && x <= -2200) return true;
  if (Math.abs(x - -3040) <= 22 + margin && z >= -1500 && z <= 1550) return true;
  if (Math.abs(x - -4250) <= 22 + margin && z >= -1120 && z <= 40) return true;
  if (Math.abs(z - 1650) <= 22 + margin && x >= -1600 && x <= -950) return true;
  if (Math.abs(x - 1620) <= 22 + margin && z >= -2650 && z <= -1400) return true;
  if (Math.abs(z - 2280) <= 22 + margin && x >= 1750 && x <= 2650) return true;
  if (Math.abs(z - 2250) <= 22 + margin && x >= -4300 && x <= -3550) return true;

  if (isInCustomDistrict(x, z, margin + 12)) {
    return true;
  }

  return false;
}

export function describeCameraContext(x: number, z: number): string {
  if (Math.hypot(x - BLUE_ISLAND.islandCenterX, z - BLUE_ISLAND.islandCenterZ) < 620) {
    return 'Blue Island';
  }
  if (isInOilRefineryState(x, z)) {
    return 'San Andreas Oil Refinery';
  }
  if (isInDeepForestState(x, z)) {
    return 'Redwood Deep Forest';
  }
  if (isInGlacierState(x, z)) {
    return 'Frostpeak Ice State';
  }
  if (Math.hypot(x - HARBOR_STATE.islandCenterX, z - HARBOR_STATE.islandCenterZ) < 1200) {
    return 'East Harbor Island';
  }
  if (isInDesertState(x, z)) {
    return 'Bone County Sand Desert';
  }
  if (distanceToRiver(x, z) < 190) {
    return 'San Andreas River';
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
  if (Math.hypot(x - -2550, z - -6950) < 2250) return 'North Fierro Metro';
  if (Math.hypot(x - 7250, z - -1750) < 2150) return 'East Liberty Metro';
  if (Math.hypot(x - 1950, z - 6950) < 2150) return 'South Ventura Metro';
  if (Math.hypot(x - -2150, z - 6950) < 2150) return 'South Canyon Metro';
  if (x < -1900 && Math.abs(z) < 950) return 'Vespucci Coast';
  if (z < -1600 && Math.abs(x) < 1200) return 'Vinewood Hills';
  return 'San Andreas Expressway';
}
