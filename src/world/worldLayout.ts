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

// 48 km x 48 km Urban Continent enclosing Open-World Davis + All User GLB Districts + 1:1 San Francisco Peninsula
export const WORLD_HALF_EXTENT = 24000;

// 1:1 San Francisco Peninsula / Bay Metropolis spatial placement (strictly west of West Districts -5140, zero overlap)
export const SF_OFFSET_X = -12400;
export const SF_OFFSET_Z = 0;
export const SF_WORLD_BOUNDS = {
  minX: -10240 + SF_OFFSET_X,
  maxX: 6144 + SF_OFFSET_X,
  minZ: -8192 + SF_OFFSET_Z,
  maxZ: 8704 + SF_OFFSET_Z,
} as const;

export const METRO_GP_CIRCUIT = {
  centerX: 2700,
  centerZ: -1700,
  halfSpan: 340,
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

// ============================================================================
// ALL REAL-TIME SUPABASE GLB DISTRICTS — CLEAN NON-OVERLAPPING GTA GRID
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

export const SAVED_GARAGE_CONFIG = {
  id: 'cpm_garage' as const,
  modelUrl: '/models/districts/cpm_garage_v2.glb',
  center: { x: -180, y: 0.24, z: 189 },
  rotY: Math.PI,
  scale: 1.15,
  bayEntry: { x: -197.8, y: 0.256, z: 181.2 },
  spawnOutside: { x: -179, z: 62 },
  clearBounds: { minX: -248, maxX: -112, minZ: 112, maxZ: 234 },
} as const;

export const CUSTOM_DISTRICTS: readonly CustomDistrictSpec[] = [
  // ==========================================================================
  // SAVED GARAGE HUB (INSIDE DAVIS CITY, CARVED CLEANLY FROM OSM TILES)
  // ==========================================================================
  {
    id: 'cpm_garage',
    label: 'CPM Tuning Garage',
    url: '/models/districts/cpm_garage_v2.glb',
    dedupeKey: 'cpm_garage',
    centerX: -180,
    centerY: 0.24,
    centerZ: 189,
    rotY: Math.PI,
    scale: 1.15,
    centerMode: 'none',
    clearMinX: -248,
    clearMaxX: -112,
    clearMinZ: 112,
    clearMaxZ: 234,
    pinColor: '#ef4444',
  },

  // ==========================================================================
  // WEST GTA CORRIDOR (x: -5140 .. -890, strictly west of Davis x = -680)
  // ==========================================================================
  {
    id: 'diner',
    label: 'Route 66 Diner',
    url: '/models/districts/base_diner.glb',
    dedupeKey: 'diner',
    centerX: -960,
    centerY: 0,
    centerZ: -180,
    rotY: 0,
    scale: 1.5,
    centerMode: 'bboxZeroY',
    groundY: -0.18,
    clearMinX: -1027,
    clearMaxX: -893,
    clearMinZ: -247,
    clearMaxZ: -113,
    pinColor: '#ef4444',
  },
  {
    id: 'nfs_garage',
    label: 'NFS No Limits Garage',
    url: '/models/districts/base_nfs_garage.glb',
    dedupeKey: 'nfs_garage',
    centerX: -960,
    centerY: 0,
    centerZ: 40,
    rotY: 0,
    scale: 280,
    centerMode: 'bboxMinY',
    clearMinX: -1015,
    clearMaxX: -905,
    clearMinZ: -12,
    clearMaxZ: 92,
    pinColor: '#f43f5e',
  },
  {
    id: 'cobalt_loft',
    label: 'Cobalt Loft Showroom',
    url: '/models/districts/base_cobalt_loft.glb',
    dedupeKey: 'cobalt_loft',
    centerX: -960,
    centerY: 0,
    centerZ: 240,
    rotY: 0,
    scale: 5.8,
    centerMode: 'bboxMinY',
    clearMinX: -1008,
    clearMaxX: -912,
    clearMinZ: 185,
    clearMaxZ: 295,
    pinColor: '#0284c7',
  },
  {
    id: 'detective_office',
    label: 'Private Detective Office',
    url: '/models/districts/base_detective_office.glb',
    dedupeKey: 'detective_office',
    centerX: -960,
    centerY: 0,
    centerZ: 440,
    rotY: 0,
    scale: 12.0,
    centerMode: 'bboxMinY',
    clearMinX: -1015,
    clearMaxX: -905,
    clearMinZ: 398,
    clearMaxZ: 482,
    pinColor: '#f59e0b',
  },
  {
    id: 'gas_station_lowpoly',
    label: 'Los Santos Gas Station',
    url: '/models/districts/user_gas_station.glb',
    dedupeKey: 'gas_station_lowpoly',
    centerX: -1180,
    centerY: 0,
    centerZ: -180,
    rotY: 0,
    scale: 3.4,
    centerMode: 'bboxMinY',
    clearMinX: -1227,
    clearMaxX: -1133,
    clearMinZ: -230,
    clearMaxZ: -130,
    pinColor: '#f59e0b',
  },
  {
    id: 'street_city_buildings_8',
    label: 'Westside Commercial Row',
    url: '/models/districts/base_street_city_8.glb',
    dedupeKey: 'street_city_8',
    centerX: -1200,
    centerY: 0,
    centerZ: 120,
    rotY: 0,
    scale: 8.6,
    centerMode: 'bboxMinY',
    clearMinX: -1282,
    clearMaxX: -1118,
    clearMinZ: 13,
    clearMaxZ: 227,
    pinColor: '#3b82f6',
  },
  {
    id: 'loft_interior',
    label: 'Westside Modern Loft',
    url: '/models/districts/base_loft_interior.glb',
    dedupeKey: 'loft_interior',
    centerX: -1200,
    centerY: 0,
    centerZ: 440,
    rotY: 0,
    scale: 3.6,
    centerMode: 'bboxMinY',
    clearMinX: -1272,
    clearMaxX: -1128,
    clearMinZ: 368,
    clearMaxZ: 512,
    pinColor: '#14b8a6',
  },
  {
    id: 'model_pack',
    label: 'Boulevard Pavilion Row',
    url: '/models/districts/user_model_pack.glb',
    dedupeKey: 'model_pack',
    centerX: -1480,
    centerY: 0,
    centerZ: -280,
    rotY: 0,
    scale: 3.8,
    centerMode: 'bboxMinY',
    clearMinX: -1615,
    clearMaxX: -1345,
    clearMinZ: -301,
    clearMaxZ: -259,
    pinColor: '#ec4899',
  },
  {
    id: 'courtyard_house',
    label: 'Vespucci Courtyard Estate',
    url: '/models/districts/base_courtyard_house.glb',
    dedupeKey: 'courtyard_house',
    centerX: -1480,
    centerY: 0,
    centerZ: -80,
    rotY: Math.PI / 2,
    scale: 3.8,
    centerMode: 'bboxMinY',
    clearMinX: -1580,
    clearMaxX: -1380,
    clearMinZ: -150,
    clearMaxZ: -10,
    pinColor: '#a855f7',
  },
  {
    id: 'laundry_props',
    label: 'Westside Laundry & Props',
    url: '/models/districts/base_laundry_props.glb',
    dedupeKey: 'laundry_props',
    centerX: -1480,
    centerY: 0,
    centerZ: 180,
    rotY: 0,
    scale: 1.4,
    centerMode: 'bboxZeroY',
    groundY: -0.13,
    clearMinX: -1557,
    clearMaxX: -1403,
    clearMinZ: 105,
    clearMaxZ: 255,
    pinColor: '#06b6d4',
  },
  {
    id: 'russian_apartment',
    label: 'Northside Apartments',
    url: '/models/districts/base_russian_apt.glb',
    dedupeKey: 'russian_apt',
    centerX: -1540,
    centerY: 0,
    centerZ: 360,
    rotY: 0,
    scale: 2.8,
    centerMode: 'russianCore',
    clearMinX: -1755,
    clearMaxX: -1325,
    clearMinZ: 318,
    clearMaxZ: 402,
    pinColor: '#0ea5e9',
  },
  {
    id: 'burgerpiz',
    label: 'Burger & Pizza Plaza',
    url: '/models/districts/base_burgerpiz.glb',
    dedupeKey: 'burgerpiz',
    centerX: -1950,
    centerY: 0,
    centerZ: -180,
    rotY: 0,
    scale: 1.15,
    centerMode: 'bboxZeroY',
    groundY: -0.25,
    clearMinX: -2190,
    clearMaxX: -1710,
    clearMinZ: -340,
    clearMaxZ: -20,
    pinColor: '#f97316',
  },
  {
    id: 'trailer_park',
    label: 'San Andreas Trailer Park',
    url: '/models/districts/base_trailer_park.glb',
    dedupeKey: 'trailer_park',
    centerX: -1950,
    centerY: 0,
    centerZ: 300,
    rotY: 0,
    scale: 1.6,
    centerMode: 'bboxZeroY',
    groundY: -1.1,
    clearMinX: -2085,
    clearMaxX: -1815,
    clearMinZ: 135,
    clearMaxZ: 465,
    pinColor: '#22c55e',
  },
  {
    id: 'old_highway_cpm',
    label: 'Old Highway CPM',
    url: '/models/districts/dist_12_old_highway_cpm.glb',
    dedupeKey: 'old_highway_cpm',
    centerX: -2750,
    centerY: 0,
    centerZ: -260,
    rotY: 0,
    scale: 0.48,
    centerMode: 'bboxZeroY',
    groundY: -2.8,
    clearMinX: -3170,
    clearMaxX: -2330,
    clearMinZ: -430,
    clearMaxZ: -90,
    pinColor: '#0284c7',
  },
  {
    id: 'old_parking_cpm',
    label: 'Old Parking Level CPM',
    url: '/models/districts/dist_13_old_parking_cpm.glb',
    dedupeKey: 'old_parking_cpm',
    centerX: -2750,
    centerY: 0,
    centerZ: 320,
    rotY: 0,
    scale: 1.55,
    centerMode: 'bboxZeroY',
    groundY: -4.5,
    clearMinX: -2992,
    clearMaxX: -2508,
    clearMinZ: 38,
    clearMaxZ: 602,
    pinColor: '#0ea5e9',
  },
  {
    id: 'basalt_house',
    label: 'Basalt Modern House',
    url: '/models/districts/dist_03_basalt_house.glb',
    dedupeKey: 'basalt_house',
    centerX: -3450,
    centerY: 0,
    centerZ: 120,
    rotY: 0,
    scale: 1.6,
    centerMode: 'bboxZeroY',
    groundY: -2.6,
    clearMinX: -3655,
    clearMaxX: -3245,
    clearMinZ: -85,
    clearMaxZ: 325,
    pinColor: '#10b981',
  },
  {
    id: 'copperleaf_cottage',
    label: 'Copperleaf Estate',
    url: '/models/districts/dist_07_copperleaf_cottage.glb',
    dedupeKey: 'copperleaf_cottage',
    centerX: -3450,
    centerY: 0,
    centerZ: 620,
    rotY: 0,
    scale: 1.8,
    centerMode: 'bboxZeroY',
    groundY: 0,
    clearMinX: -3630,
    clearMaxX: -3270,
    clearMinZ: 440,
    clearMaxZ: 800,
    pinColor: '#d97706',
  },
  {
    id: 'ribbon_valley',
    label: 'Ribbon Valley Park',
    url: '/models/districts/dist_15_ribbon_valley.glb',
    dedupeKey: 'ribbon_valley',
    centerX: -2950,
    centerY: 0,
    centerZ: -1100,
    rotY: 0,
    scale: 1.25,
    centerMode: 'bboxZeroY',
    groundY: -1.0,
    clearMinX: -3135,
    clearMaxX: -2765,
    clearMinZ: -1285,
    clearMaxZ: -915,
    pinColor: '#22c55e',
  },
  {
    id: 'arizona_driving',
    label: 'Arizona Driving School',
    url: '/models/districts/dist_01_arizona.glb',
    dedupeKey: 'arizona_driving',
    centerX: -4050,
    centerY: 0,
    centerZ: -450,
    rotY: 0,
    scale: 0.14,
    centerMode: 'bboxZeroY',
    groundY: 0,
    clearMinX: -4205,
    clearMaxX: -3895,
    clearMinZ: -880,
    clearMaxZ: -20,
    pinColor: '#f97316',
  },
  {
    id: 'army_menu_map',
    label: 'Desert Proving Ground',
    url: '/models/districts/dist_10_army_menu_map.glb',
    dedupeKey: 'army_menu_map',
    centerX: -4850,
    centerY: 0,
    centerZ: -250,
    rotY: 0,
    scale: 0.36,
    centerMode: 'bboxZeroY',
    groundY: -0.03,
    clearMinX: -5140,
    clearMaxX: -4560,
    clearMinZ: -457,
    clearMaxZ: -43,
    pinColor: '#eab308',
  },
  {
    id: 'bahrain_circuit',
    label: 'Bahrain Grand Prix Circuit',
    url: '/models/districts/dist_02_bahrain.glb',
    dedupeKey: 'bahrain_circuit',
    centerX: -3950,
    centerY: 0,
    centerZ: 1350,
    rotY: 0,
    scale: 0.34,
    centerMode: 'bboxZeroY',
    groundY: 98.0,
    clearMinX: -4250,
    clearMaxX: -3650,
    clearMinZ: 1050,
    clearMaxZ: 1650,
    pinColor: '#ef4444',
  },
  {
    id: 'forest_mountains',
    label: 'Southwest Forest Valley',
    url: '/models/districts/base_forest_mountains.glb',
    dedupeKey: 'forest_mountains',
    centerX: -1250,
    centerY: 0,
    centerZ: 880,
    rotY: 0,
    scale: 9.2,
    centerMode: 'bboxMinY',
    clearMinX: -1415,
    clearMaxX: -1085,
    clearMinZ: 765,
    clearMaxZ: 995,
    pinColor: '#16a34a',
  },
  {
    id: 'forest_road_1',
    label: 'Night Forest Parkway',
    url: '/models/districts/base_forest_night_road.glb',
    dedupeKey: 'forest_night_road',
    centerX: -1250,
    centerY: 0,
    centerZ: 1220,
    rotY: 0,
    scale: 10.0,
    centerMode: 'bboxZeroY',
    groundY: -0.05,
    clearMinX: -1352,
    clearMaxX: -1148,
    clearMinZ: 1165,
    clearMaxZ: 1275,
    pinColor: '#15803d',
  },
  {
    id: 'forest_road_2',
    label: 'Pine Forest Mid',
    url: '/models/districts/base_forest_night_road.glb',
    dedupeKey: 'forest_night_road',
    centerX: -1520,
    centerY: 0,
    centerZ: 1220,
    rotY: 0,
    scale: 10.0,
    centerMode: 'bboxZeroY',
    groundY: -0.05,
    clearMinX: -1622,
    clearMaxX: -1418,
    clearMinZ: 1165,
    clearMaxZ: 1275,
    pinColor: '#15803d',
  },
  {
    id: 'forest_road_3',
    label: 'Pine Forest East',
    url: '/models/districts/base_forest_night_road.glb',
    dedupeKey: 'forest_night_road',
    centerX: -1790,
    centerY: 0,
    centerZ: 1220,
    rotY: 0,
    scale: 10.0,
    centerMode: 'bboxZeroY',
    groundY: -0.05,
    clearMinX: -1892,
    clearMaxX: -1688,
    clearMinZ: 1165,
    clearMaxZ: 1275,
    pinColor: '#15803d',
  },

  // ==========================================================================
  // NORTH GTA METRO (z: -2600 .. -750, strictly north of Davis z = -520)
  // ==========================================================================
  {
    id: 'tower_building',
    label: 'Downtown Highrise Tower',
    url: '/models/districts/dist_04_building.glb',
    dedupeKey: 'tower_building',
    centerX: -220,
    centerY: 0,
    centerZ: -780,
    rotY: 0,
    scale: 4.5,
    centerMode: 'bboxMinY',
    clearMinX: -250,
    clearMaxX: -190,
    clearMinZ: -810,
    clearMaxZ: -750,
    pinColor: '#6366f1',
  },
  {
    id: 'city_building_c3',
    label: 'North Skyline Tower',
    url: '/models/districts/base_city_building.glb',
    dedupeKey: 'city_building',
    centerX: -40,
    centerY: 0,
    centerZ: -780,
    rotY: Math.PI / 2,
    scale: 1.15,
    centerMode: 'bboxMinY',
    clearMinX: -63,
    clearMaxX: -17,
    clearMinZ: -825,
    clearMaxZ: -735,
    pinColor: '#8b5cf6',
  },
  {
    id: 'pine_garden',
    label: 'Pine Garden Washitsu',
    url: '/models/districts/base_pine_garden.glb',
    dedupeKey: 'pine_garden',
    centerX: 160,
    centerY: 0,
    centerZ: -780,
    rotY: 0,
    scale: 11.0,
    centerMode: 'bboxMinY',
    clearMinX: 102,
    clearMaxX: 218,
    clearMinZ: -838,
    clearMaxZ: -722,
    pinColor: '#10b981',
  },
  {
    id: 'cider_house',
    label: 'Northside Cider House',
    url: '/models/districts/base_cider_house.glb',
    dedupeKey: 'cider_house',
    centerX: 360,
    centerY: 0,
    centerZ: -780,
    rotY: 0,
    scale: 11.0,
    centerMode: 'bboxMinY',
    clearMinX: 321,
    clearMaxX: 399,
    clearMinZ: -814,
    clearMaxZ: -746,
    pinColor: '#d97706',
  },
  {
    id: 'city_road_hub',
    label: 'Central City Road Network',
    url: '/models/districts/base_road_hub.glb',
    dedupeKey: 'road_hub',
    centerX: 0,
    centerY: 0,
    centerZ: -1080,
    rotY: 0,
    scale: 0.72,
    centerMode: 'bboxMinY',
    clearMinX: -230,
    clearMaxX: 230,
    clearMinZ: -1245,
    clearMaxZ: -915,
    pinColor: '#64748b',
  },
  {
    id: 'asian_city',
    label: 'Neon Asian City',
    url: '/models/districts/base_asian_city.glb',
    dedupeKey: 'asian_city',
    centerX: -450,
    centerY: 0,
    centerZ: -1100,
    rotY: 0.14,
    scale: 18.0,
    centerMode: 'bboxMinY',
    clearMinX: -620,
    clearMaxX: -280,
    clearMinZ: -1198,
    clearMaxZ: -1002,
    pinColor: '#ec4899',
  },
  {
    id: 'procedural_city_5',
    label: 'North Metro District',
    url: '/models/districts/base_proc_city_5.glb',
    dedupeKey: 'proc_city_5',
    centerX: 580,
    centerY: 0,
    centerZ: -1150,
    rotY: 0,
    scale: 1.9,
    centerMode: 'bboxMinY',
    clearMinX: 322,
    clearMaxX: 838,
    clearMinZ: -1398,
    clearMaxZ: -902,
    pinColor: '#ef4444',
  },
  {
    id: 'american_road_1',
    label: 'American Hill Highway',
    url: '/models/districts/base_american_road.glb',
    dedupeKey: 'american_road',
    centerX: 1150,
    centerY: 0,
    centerZ: -1150,
    rotY: 0,
    scale: 0.068,
    centerMode: 'bboxMinY',
    clearMinX: 975,
    clearMaxX: 1325,
    clearMinZ: -1490,
    clearMaxZ: -810,
    pinColor: '#0284c7',
  },
  {
    id: 'maple_lantern',
    label: 'Vinewood Maple Estate',
    url: '/models/districts/base_maple_lantern.glb',
    dedupeKey: 'maple_lantern',
    centerX: -450,
    centerY: 0,
    centerZ: -1580,
    rotY: 0,
    scale: 1.9,
    centerMode: 'bboxMinY',
    clearMinX: -598,
    clearMaxX: -302,
    clearMinZ: -1718,
    clearMaxZ: -1442,
    pinColor: '#f59e0b',
  },
  {
    id: 'london_city',
    label: 'London City',
    url: '/models/districts/base_london_city.glb',
    dedupeKey: 'london_city',
    centerX: 100,
    centerY: 0,
    centerZ: -1850,
    rotY: 0,
    scale: 0.65,
    centerMode: 'londonCore',
    groundY: -7.5,
    clearMinX: -162,
    clearMaxX: 362,
    clearMinZ: -2268,
    clearMaxZ: -1432,
    pinColor: '#059669',
  },
  {
    id: 'canopy_conservatory',
    label: 'Canopy Conservatory',
    url: '/models/districts/dist_05_canopy_conservatory.glb',
    dedupeKey: 'canopy_conservatory',
    centerX: 820,
    centerY: 0,
    centerZ: -1720,
    rotY: 0,
    scale: 3.2,
    centerMode: 'bboxMinY',
    clearMinX: 718,
    clearMaxX: 922,
    clearMinZ: -1822,
    clearMaxZ: -1618,
    pinColor: '#14b8a6',
  },
  {
    id: 'rawlings_conservatory',
    label: 'Rawlings Glass Conservatory',
    url: '/models/districts/dist_09_rawlings_conservatory.glb',
    dedupeKey: 'rawlings_conservatory',
    centerX: 1100,
    centerY: 0,
    centerZ: -1720,
    rotY: 0,
    scale: 2.4,
    centerMode: 'bboxZeroY',
    groundY: -8.5,
    clearMinX: 1040,
    clearMaxX: 1160,
    clearMinZ: -1868,
    clearMaxZ: -1572,
    pinColor: '#06b6d4',
  },
  {
    id: 'ronan_sketchup',
    label: 'Ronan Architectural Complex',
    url: '/models/districts/user_ronan_building.glb',
    dedupeKey: 'ronan_sketchup',
    centerX: 1550,
    centerY: 0,
    centerZ: -2100,
    rotY: 0,
    scale: 1.3,
    centerMode: 'bboxMinY',
    clearMinX: 1362,
    clearMaxX: 1738,
    clearMinZ: -2270,
    clearMaxZ: -1930,
    pinColor: '#3b82f6',
  },
  {
    id: 'scenic_terrain',
    label: 'Northwest Mountain Ridge',
    url: '/models/districts/base_terrain.glb',
    dedupeKey: 'terrain',
    centerX: -980,
    centerY: 0,
    centerZ: -1950,
    rotY: 0,
    scale: 205,
    centerMode: 'bboxMinY',
    clearMinX: -1190,
    clearMaxX: -770,
    clearMinZ: -2160,
    clearMaxZ: -1740,
    pinColor: '#65a30d',
  },
  {
    id: 'san_francisco',
    label: 'San Francisco Bay',
    url: '/models/districts/base_san_francisco.glb',
    dedupeKey: 'san_francisco',
    centerX: -1950,
    centerY: 0,
    centerZ: -2050,
    rotY: 0,
    scale: 0.45,
    centerMode: 'sfCore',
    groundY: 42.0,
    clearMinX: -2595,
    clearMaxX: -1305,
    clearMinZ: -2585,
    clearMaxZ: -1515,
    pinColor: '#f43f5e',
  },
  {
    id: 'american_road_3',
    label: 'Vinewood Outer Highway',
    url: '/models/districts/base_american_road.glb',
    dedupeKey: 'american_road',
    centerX: 1750,
    centerY: 0,
    centerZ: -1350,
    rotY: 0,
    scale: 0.068,
    centerMode: 'bboxMinY',
    clearMinX: 1575,
    clearMaxX: 1925,
    clearMinZ: -1690,
    clearMaxZ: -1010,
    pinColor: '#0284c7',
  },
  {
    id: 'city_road_hub_2',
    label: 'Eastside Road Hub',
    url: '/models/districts/base_road_hub.glb',
    dedupeKey: 'road_hub',
    centerX: 1790,
    centerY: 0,
    centerZ: -760,
    rotY: Math.PI / 2,
    scale: 0.72,
    centerMode: 'bboxMinY',
    clearMinX: 1625,
    clearMaxX: 1955,
    clearMinZ: -990,
    clearMaxZ: -530,
    pinColor: '#64748b',
  },
  {
    id: 'american_road_4',
    label: 'Westside Canyon Highway',
    url: '/models/districts/base_american_road.glb',
    dedupeKey: 'american_road',
    centerX: -1550,
    centerY: 0,
    centerZ: -1100,
    rotY: 0,
    scale: 0.068,
    centerMode: 'bboxMinY',
    clearMinX: -1725,
    clearMaxX: -1375,
    clearMinZ: -1440,
    clearMaxZ: -760,
    pinColor: '#0284c7',
  },

  // ==========================================================================
  // EAST GTA SKYLINE (x: 1630 .. 2950, strictly east of Davis x = 1420)
  // ==========================================================================
  {
    id: 'art_gallery',
    label: 'Civic Art Gallery',
    url: '/models/districts/base_art_gallery.glb',
    dedupeKey: 'art_gallery',
    centerX: 1720,
    centerY: 0,
    centerZ: -260,
    rotY: 0,
    scale: 5.4,
    centerMode: 'bboxZeroY',
    groundY: -2.2,
    clearMinX: 1632,
    clearMaxX: 1808,
    clearMinZ: -308,
    clearMaxZ: -212,
    pinColor: '#f59e0b',
  },
  {
    id: 'detective_office_east',
    label: 'East Detective Bureau',
    url: '/models/districts/base_detective_office_1.glb',
    dedupeKey: 'detective_office_1',
    centerX: 1720,
    centerY: 0,
    centerZ: -80,
    rotY: Math.PI,
    scale: 12.0,
    centerMode: 'bboxMinY',
    clearMinX: 1665,
    clearMaxX: 1775,
    clearMinZ: -122,
    clearMaxZ: -38,
    pinColor: '#d97706',
  },
  {
    id: 'warhammer_studio',
    label: 'Warhammer Studio Loft',
    url: '/models/districts/base_warhammer.glb',
    dedupeKey: 'warhammer',
    centerX: 1720,
    centerY: 0,
    centerZ: 80,
    rotY: 0,
    scale: 13.0,
    centerMode: 'bboxMinY',
    clearMinX: 1668,
    clearMaxX: 1772,
    clearMinZ: 32,
    clearMaxZ: 128,
    pinColor: '#6366f1',
  },
  {
    id: 'city_building_s4',
    label: 'South Skyline Tower',
    url: '/models/districts/base_city_building.glb',
    dedupeKey: 'city_building',
    centerX: 1720,
    centerY: 0,
    centerZ: 260,
    rotY: -Math.PI / 2,
    scale: 1.15,
    centerMode: 'bboxMinY',
    clearMinX: 1697,
    clearMaxX: 1743,
    clearMinZ: 215,
    clearMaxZ: 305,
    pinColor: '#8b5cf6',
  },
  {
    id: 'free_london_skyscraper',
    label: 'London Shard Skyscraper',
    url: '/models/districts/base_free_london_skyscraper.glb',
    dedupeKey: 'free_london_skyscraper',
    centerX: 1720,
    centerY: 0,
    centerZ: 440,
    rotY: 0,
    scale: 2.1,
    centerMode: 'bboxMinY',
    clearMinX: 1675,
    clearMaxX: 1765,
    clearMinZ: 380,
    clearMaxZ: 500,
    pinColor: '#6366f1',
  },
  {
    id: 'city_building_c2',
    label: 'East Skyline Tower',
    url: '/models/districts/base_city_building.glb',
    dedupeKey: 'city_building',
    centerX: 1720,
    centerY: 0,
    centerZ: 600,
    rotY: 0,
    scale: 1.15,
    centerMode: 'bboxMinY',
    clearMinX: 1675,
    clearMaxX: 1765,
    clearMinZ: 577,
    clearMaxZ: 623,
    pinColor: '#8b5cf6',
  },
  {
    id: 'laundry',
    label: 'City 2 Laundromat',
    url: '/models/districts/base_laundry_main.glb',
    dedupeKey: 'laundry_main',
    centerX: 2150,
    centerY: 0,
    centerZ: -220,
    rotY: 0,
    scale: 1.25,
    centerMode: 'bboxZeroY',
    groundY: -0.13,
    clearMinX: 1942,
    clearMaxX: 2358,
    clearMinZ: -372,
    clearMaxZ: -68,
    pinColor: '#0ea5e9',
  },
  {
    id: 'city_scene',
    label: 'Downtown Metro',
    url: '/models/districts/base_city_scene.glb',
    dedupeKey: 'city_scene',
    centerX: 2150,
    centerY: 0,
    centerZ: 240,
    rotY: 0,
    scale: 2.3,
    centerMode: 'bboxMinY',
    clearMinX: 2025,
    clearMaxX: 2275,
    clearMinZ: 70,
    clearMaxZ: 410,
    pinColor: '#6366f1',
  },
  {
    id: 'beautiful_city',
    label: 'Emerald Metro',
    url: '/models/districts/base_beautiful_city.glb',
    dedupeKey: 'beautiful_city',
    centerX: 2650,
    centerY: 0,
    centerZ: -150,
    rotY: -Math.PI / 2,
    scale: 18.0,
    centerMode: 'bboxMinY',
    clearMinX: 2490,
    clearMaxX: 2810,
    clearMinZ: -262,
    clearMaxZ: -38,
    pinColor: '#10b981',
  },
  {
    id: 'hongkong',
    label: 'Hong Kong Metro',
    url: '/models/districts/base_hongkong.glb',
    dedupeKey: 'hongkong',
    centerX: 2650,
    centerY: 0,
    centerZ: 250,
    rotY: 0,
    scale: 2.8,
    centerMode: 'bboxMinY',
    clearMinX: 2502,
    clearMaxX: 2798,
    clearMinZ: 110,
    clearMaxZ: 390,
    pinColor: '#e11d48',
  },
  {
    id: 'american_intersection',
    label: 'American Crossroads',
    url: '/models/districts/base_american_intersection.glb',
    dedupeKey: 'american_intersection',
    centerX: 2250,
    centerY: 0,
    centerZ: 750,
    rotY: 0,
    scale: 0.085,
    centerMode: 'bboxZeroY',
    groundY: 0.45,
    clearMinX: 2062,
    clearMaxX: 2438,
    clearMinZ: 562,
    clearMaxZ: 938,
    pinColor: '#3b82f6',
  },
  {
    id: 'american_road_2',
    label: 'East Harbor Highway',
    url: '/models/districts/base_american_road.glb',
    dedupeKey: 'american_road',
    centerX: 2750,
    centerY: 0,
    centerZ: 850,
    rotY: 0,
    scale: 0.068,
    centerMode: 'bboxMinY',
    clearMinX: 2575,
    clearMaxX: 2925,
    clearMinZ: 510,
    clearMaxZ: 1190,
    pinColor: '#0284c7',
  },
  {
    id: 'spa_circuit',
    label: 'Spa-Francorchamps Circuit',
    url: '/models/districts/dist_06_spa_circuit.glb',
    dedupeKey: 'spa_circuit',
    centerX: 2350,
    centerY: 0,
    centerZ: 2050,
    rotY: 0,
    scale: 0.18,
    centerMode: 'bboxZeroY',
    groundY: -12.0,
    clearMinX: 2055,
    clearMaxX: 2645,
    clearMinZ: 1515,
    clearMaxZ: 2585,
    pinColor: '#dc2626',
  },

  // ==========================================================================
  // SOUTH GTA BOULEVARD (z: 1650 .. 2700, strictly south of Davis z = 1520)
  // ==========================================================================
  {
    id: 'tunnel_road_1',
    label: 'La Puerta Tunnel 1',
    url: '/models/districts/base_tunnel_road.glb',
    dedupeKey: 'tunnel_road',
    centerX: -460,
    centerY: 0,
    centerZ: 1690,
    rotY: 0,
    scale: 28,
    centerMode: 'bboxMinY',
    clearMinX: -535,
    clearMaxX: -385,
    clearMinZ: 1672,
    clearMaxZ: 1708,
    pinColor: '#334155',
  },
  {
    id: 'tunnel_road_2',
    label: 'La Puerta Tunnel 2',
    url: '/models/districts/base_tunnel_road.glb',
    dedupeKey: 'tunnel_road',
    centerX: -300,
    centerY: 0,
    centerZ: 1690,
    rotY: 0,
    scale: 28,
    centerMode: 'bboxMinY',
    clearMinX: -375,
    clearMaxX: -225,
    clearMinZ: 1672,
    clearMaxZ: 1708,
    pinColor: '#334155',
  },
  {
    id: 'tunnel_road_3',
    label: 'La Puerta Tunnel 3',
    url: '/models/districts/base_tunnel_road.glb',
    dedupeKey: 'tunnel_road',
    centerX: -140,
    centerY: 0,
    centerZ: 1690,
    rotY: 0,
    scale: 28,
    centerMode: 'bboxMinY',
    clearMinX: -215,
    clearMaxX: -65,
    clearMinZ: 1672,
    clearMaxZ: 1708,
    pinColor: '#334155',
  },
  {
    id: 'tunnel_road_4',
    label: 'La Puerta Tunnel 4',
    url: '/models/districts/base_tunnel_road.glb',
    dedupeKey: 'tunnel_road',
    centerX: 20,
    centerY: 0,
    centerZ: 1690,
    rotY: 0,
    scale: 28,
    centerMode: 'bboxMinY',
    clearMinX: -55,
    clearMaxX: 95,
    clearMinZ: 1672,
    clearMaxZ: 1708,
    pinColor: '#334155',
  },
  {
    id: 'tunnel_road_5',
    label: 'La Puerta Tunnel 5',
    url: '/models/districts/base_tunnel_road.glb',
    dedupeKey: 'tunnel_road',
    centerX: 180,
    centerY: 0,
    centerZ: 1690,
    rotY: 0,
    scale: 28,
    centerMode: 'bboxMinY',
    clearMinX: 105,
    clearMaxX: 255,
    clearMinZ: 1672,
    clearMaxZ: 1708,
    pinColor: '#334155',
  },
  {
    id: 'grand_road_boulevard',
    label: 'Grand Highway Boulevard 1',
    url: '/models/districts/base_road_1.glb',
    dedupeKey: 'road_1',
    centerX: -440,
    centerY: 0,
    centerZ: 1820,
    rotY: 0,
    scale: 0.038,
    centerMode: 'bboxMinY',
    clearMinX: -545,
    clearMaxX: -335,
    clearMinZ: 1798,
    clearMaxZ: 1842,
    pinColor: '#475569',
  },
  {
    id: 'grand_road_boulevard_2',
    label: 'Grand Highway Boulevard 2',
    url: '/models/districts/base_road_1.glb',
    dedupeKey: 'road_1',
    centerX: -220,
    centerY: 0,
    centerZ: 1820,
    rotY: 0,
    scale: 0.038,
    centerMode: 'bboxMinY',
    clearMinX: -325,
    clearMaxX: -115,
    clearMinZ: 1798,
    clearMaxZ: 1842,
    pinColor: '#475569',
  },
  {
    id: 'grand_road_boulevard_3',
    label: 'Grand Highway Boulevard 3',
    url: '/models/districts/base_road_1.glb',
    dedupeKey: 'road_1',
    centerX: 0,
    centerY: 0,
    centerZ: 1820,
    rotY: 0,
    scale: 0.038,
    centerMode: 'bboxMinY',
    clearMinX: -105,
    clearMaxX: 105,
    clearMinZ: 1798,
    clearMaxZ: 1842,
    pinColor: '#475569',
  },
  {
    id: 'grand_road_boulevard_4',
    label: 'Grand Highway Boulevard 4',
    url: '/models/districts/base_road_1.glb',
    dedupeKey: 'road_1',
    centerX: 220,
    centerY: 0,
    centerZ: 1820,
    rotY: 0,
    scale: 0.038,
    centerMode: 'bboxMinY',
    clearMinX: 115,
    clearMaxX: 325,
    clearMinZ: 1798,
    clearMaxZ: 1842,
    pinColor: '#475569',
  },
  {
    id: 'grand_road_boulevard_5',
    label: 'Grand Highway Boulevard 5',
    url: '/models/districts/base_road_1.glb',
    dedupeKey: 'road_1',
    centerX: 440,
    centerY: 0,
    centerZ: 1820,
    rotY: 0,
    scale: 0.038,
    centerMode: 'bboxMinY',
    clearMinX: 335,
    clearMaxX: 545,
    clearMinZ: 1798,
    clearMaxZ: 1842,
    pinColor: '#475569',
  },
  {
    id: 'procedural_city_3',
    label: 'Southside Metro',
    url: '/models/districts/base_proc_city_3.glb',
    dedupeKey: 'proc_city_3',
    centerX: 120,
    centerY: 0,
    centerZ: 2240,
    rotY: 0,
    scale: 2.4,
    centerMode: 'bboxMinY',
    clearMinX: -72,
    clearMaxX: 312,
    clearMinZ: 2035,
    clearMaxZ: 2445,
    pinColor: '#f97316',
  },
  {
    id: 'tacos',
    label: 'Taco Crossroads',
    url: '/models/districts/base_tacos.glb',
    dedupeKey: 'tacos',
    centerX: 650,
    centerY: 0,
    centerZ: 2180,
    rotY: 0,
    scale: 1.1,
    centerMode: 'bboxZeroY',
    groundY: -0.14,
    clearMinX: 522,
    clearMaxX: 778,
    clearMinZ: 2052,
    clearMaxZ: 2308,
    pinColor: '#eab308',
  },
  {
    id: 'industrial_study',
    label: 'Southside Industrial Works',
    url: '/models/districts/base_industrial_study.glb',
    dedupeKey: 'industrial_study',
    centerX: 1050,
    centerY: 0,
    centerZ: 2180,
    rotY: 0,
    scale: 3.4,
    centerMode: 'bboxMinY',
    clearMinX: 930,
    clearMaxX: 1170,
    clearMinZ: 2132,
    clearMaxZ: 2228,
    pinColor: '#78716c',
  },
  {
    id: 'laundry_copy',
    label: 'State 4 Laundromat',
    url: '/models/districts/base_laundry_main.glb',
    dedupeKey: 'laundry_main',
    centerX: 1050,
    centerY: 0,
    centerZ: 2520,
    rotY: 0,
    scale: 1.25,
    centerMode: 'bboxZeroY',
    groundY: -0.13,
    clearMinX: 842,
    clearMaxX: 1258,
    clearMinZ: 2368,
    clearMaxZ: 2672,
    pinColor: '#38bdf8',
  },
  {
    id: 'new_york_city',
    label: 'New York City',
    url: '/models/districts/base_new_york_city.glb',
    dedupeKey: 'new_york_city',
    centerX: -450,
    centerY: 0,
    centerZ: 2450,
    rotY: 0,
    scale: 2.1,
    centerMode: 'bboxMinY',
    clearMinX: -718,
    clearMaxX: -182,
    clearMinZ: 2238,
    clearMaxZ: 2662,
    pinColor: '#2563eb',
  },
  {
    id: 'onyx_gallery',
    label: 'Onyx Cultural Gallery',
    url: '/models/districts/dist_14_onyx_gallery.glb',
    dedupeKey: 'onyx_gallery',
    centerX: -1050,
    centerY: 0,
    centerZ: 1950,
    rotY: 0,
    scale: 2.4,
    centerMode: 'bboxZeroY',
    groundY: -0.2,
    clearMinX: -1152,
    clearMaxX: -948,
    clearMinZ: 1848,
    clearMaxZ: 2052,
    pinColor: '#8b5cf6',
  },
  {
    id: 'walnut_gallery',
    label: 'Walnut Grand Gallery',
    url: '/models/districts/dist_19_walnut_gallery.glb',
    dedupeKey: 'walnut_gallery',
    centerX: -1050,
    centerY: 0,
    centerZ: 2300,
    rotY: 0,
    scale: 2.3,
    centerMode: 'bboxMinY',
    clearMinX: -1165,
    clearMaxX: -935,
    clearMinZ: 2195,
    clearMaxZ: 2405,
    pinColor: '#f43f5e',
  },
  {
    id: 'american_road_5',
    label: 'Vespucci South Connector',
    url: '/models/districts/base_american_road.glb',
    dedupeKey: 'american_road',
    centerX: -1650,
    centerY: 0,
    centerZ: 2250,
    rotY: 0,
    scale: 0.068,
    centerMode: 'bboxMinY',
    clearMinX: -1825,
    clearMaxX: -1475,
    clearMinZ: 1910,
    clearMaxZ: 2590,
    pinColor: '#0284c7',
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
    position: new THREE.Vector3(-195.8, 1.72, 172.8),
    target: new THREE.Vector3(-197.8, 1.98, 181.2),
  },
  {
    label: 'Front Quarter Bay',
    position: new THREE.Vector3(-192.2, 1.88, 174.8),
    target: new THREE.Vector3(-197.8, 1.48, 181.2),
  },
  {
    label: 'Rear Quarter View',
    position: new THREE.Vector3(-203.2, 1.88, 174.6),
    target: new THREE.Vector3(-197.8, 1.48, 181.2),
  },
];

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'cpm_garage',
    label: 'CPM Tuning Garage',
    position: new THREE.Vector3(-195.8, 1.72, 172.8),
    target: new THREE.Vector3(-197.8, 1.98, 181.2),
  },
  {
    id: 'diner',
    label: 'Route 66 Diner',
    position: new THREE.Vector3(-1060, 24, -100),
    target: new THREE.Vector3(-960, 4, -180),
  },
  {
    id: 'san_francisco',
    label: 'San Francisco Bay',
    position: new THREE.Vector3(-1480, 150, -1550),
    target: new THREE.Vector3(-1950, 22, -2050),
  },
  {
    id: 'new_york_city',
    label: 'New York City',
    position: new THREE.Vector3(-180, 145, 2740),
    target: new THREE.Vector3(-450, 28, 2450),
  },
  {
    id: 'london_city',
    label: 'London City',
    position: new THREE.Vector3(-180, 165, -1420),
    target: new THREE.Vector3(100, 28, -1850),
  },
  {
    id: 'hongkong',
    label: 'Hong Kong Metro',
    position: new THREE.Vector3(2420, 110, 520),
    target: new THREE.Vector3(2650, 26, 250),
  },
  {
    id: 'city_scene',
    label: 'Downtown Metro',
    position: new THREE.Vector3(1920, 95, 500),
    target: new THREE.Vector3(2150, 22, 240),
  },
  {
    id: 'beautiful_city',
    label: 'Emerald Metro',
    position: new THREE.Vector3(2440, 95, 80),
    target: new THREE.Vector3(2650, 22, -150),
  },
  {
    id: 'asian_city',
    label: 'Neon Asian City',
    position: new THREE.Vector3(-250, 95, -880),
    target: new THREE.Vector3(-450, 20, -1100),
  },
  {
    id: 'old_highway_cpm',
    label: 'Old Highway CPM',
    position: new THREE.Vector3(-2420, 68, -40),
    target: new THREE.Vector3(-2750, 10, -260),
  },
  {
    id: 'old_parking_cpm',
    label: 'Old Parking Level CPM',
    position: new THREE.Vector3(-2450, 82, 580),
    target: new THREE.Vector3(-2750, 12, 320),
  },
  {
    id: 'gas_station_lowpoly',
    label: 'Los Santos Gas Station',
    position: new THREE.Vector3(-1100, 22, -110),
    target: new THREE.Vector3(-1180, 6, -180),
  },
  {
    id: 'arizona_driving',
    label: 'Arizona Driving School',
    position: new THREE.Vector3(-3780, 105, -140),
    target: new THREE.Vector3(-4050, 14, -450),
  },
  {
    id: 'bahrain_circuit',
    label: 'Bahrain Grand Prix Circuit',
    position: new THREE.Vector3(-3600, 135, 1700),
    target: new THREE.Vector3(-3950, 16, 1350),
  },
  {
    id: 'spa_circuit',
    label: 'Spa-Francorchamps Circuit',
    position: new THREE.Vector3(1950, 135, 2450),
    target: new THREE.Vector3(2350, 16, 2050),
  },
  {
    id: 'rawlings_conservatory',
    label: 'Rawlings Glass Conservatory',
    position: new THREE.Vector3(920, 62, -1540),
    target: new THREE.Vector3(1100, 12, -1720),
  },
  {
    id: 'metro_gp_circuit',
    label: 'Metro Grand Prix Speedway',
    position: new THREE.Vector3(2440, 62, -1420),
    target: new THREE.Vector3(2700, 4, -1700),
  },
  {
    id: 'sf_downtown',
    label: 'San Francisco Market & Towers',
    position: new THREE.Vector3(-10780, 95, -2060),
    target: new THREE.Vector3(-10936, 18, -2249),
  },
  {
    id: 'sf_golden_gate',
    label: 'Golden Gate Bridge',
    position: new THREE.Vector3(-16950, 125, -3150),
    target: new THREE.Vector3(-17142, 42, -3520),
  },
];

export function sanAndreasCoastRadius(x: number, z: number): number {
  const ang = Math.atan2(z, x);
  return (
    6350 +
    Math.sin(ang * 3 + 0.5) * 320 +
    Math.cos(ang * 5 - 1.1) * 210 +
    Math.sin(ang * 2 + 2.2) * 240
  );
}

export function terrainHeightAt(x: number, z: number): number {
  // Inside San Francisco 1:1 bounds, drop the fallback coarse plane well below Bay seabed so 4m terrain + water shine cleanly
  if (isInsideSanFranciscoBounds(x, z, 220)) {
    return -35;
  }
  const radial = Math.hypot(x, z);
  const coastR = sanAndreasCoastRadius(x, z);
  if (radial > coastR - 140) {
    const coastDepth = THREE.MathUtils.clamp((radial - (coastR - 140)) / 360, 0, 1);
    return THREE.MathUtils.lerp(0, -15.0, coastDepth);
  }
  return 0;
}

export function describeCameraContext(x: number, z: number): string {
  if (
    Math.abs(x - METRO_GP_CIRCUIT.centerX) <= METRO_GP_CIRCUIT.halfSpan &&
    Math.abs(z - METRO_GP_CIRCUIT.centerZ) <= METRO_GP_CIRCUIT.halfSpan
  ) {
    return 'Metro Grand Prix Speedway';
  }
  if (x >= -9950 && x <= -5140 && Math.abs(z + 40) <= 65) {
    return 'Pacific Bay Expressway Bridge';
  }
  if (isInsideSanFranciscoBounds(x, z)) {
    return 'San Francisco Bay Metropolis';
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
  if (x >= -680 && x <= 1420 && z >= -520 && z <= 1520) return 'Davis City';
  return 'Open World City';
}
