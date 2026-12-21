import * as THREE from 'three';

export type WorldZoneId =
  | 'cpm_garage'
  | 'tower_building'
  | 'gas_station_lowpoly'
  | 'diner'
  | 'tacos'
  | 'laundry'
  | 'laundry_props'
  | 'model_pack'
  | 'basalt_house'
  | 'canopy_conservatory'
  | 'onyx_gallery'
  | 'walnut_gallery'
  | 'rawlings_conservatory'
  | 'copperleaf_cottage'
  | 'ribbon_valley'
  | 'ronan_sketchup'
  | 'burgerpiz'
  | 'trailer_park'
  | 'old_parking_cpm'
  | 'army_menu_map'
  | 'miami_saints_city'
  | 'old_highway_cpm'
  | 'nurburgring_gp'
  | 'bahrain_circuit'
  | 'spa_circuit'
  | 'arizona_driving'
  | (string & {});

export interface CameraPreset {
  id: WorldZoneId;
  label: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
}

// 48 km x 48 km Urban Continent enclosing Midtown NYC + Garage + All 25 Expanded City Districts
export const WORLD_HALF_EXTENT = 24000;

export const SF_OFFSET_X = -12400;
export const SF_OFFSET_Z = 0;
export const SF_WORLD_BOUNDS = {
  minX: -10240 + SF_OFFSET_X,
  maxX: 6144 + SF_OFFSET_X,
  minZ: -8192 + SF_OFFSET_Z,
  maxZ: 8704 + SF_OFFSET_Z,
} as const;

export const METRO_GP_CIRCUIT = {
  centerX: 2580,
  centerZ: 0,
  halfSpan: 780,
} as const;

export const EXPANDED_WORLD_FOOTPRINT = {
  minX: -3900,
  maxX: 3480,
  minZ: -3100,
  maxZ: 3600,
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
  fallbackUrl?: string;
  dedupeKey: string;
  centerX: number;
  centerY: number;
  centerZ: number;
  rotY: number;
  scale: number;
  centerMode: CenterMode;
  groundY?: number;
  autoTargetSpan?: number;
  minBuildHeight?: number;
  stripSkyDomes?: boolean;
  isCircuitOrHighway?: boolean;
  skipAutoWallColliders?: boolean;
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

import {
  eastBayCoastX,
  EMERALD_ISLAND_CENTER,
  EMERALD_ISLAND_RADIUS,
  emeraldIslandRadiusAt,
  isOnEmeraldIsland,
  sanAndreasCoastRadius,
  sandMixAtMath,
  terrainHeightAtMath,
} from './cityLayoutMath';

export {
  eastBayCoastX,
  EMERALD_ISLAND_CENTER,
  EMERALD_ISLAND_RADIUS,
  emeraldIslandRadiusAt,
  isOnEmeraldIsland,
  sanAndreasCoastRadius,
};

const SUPABASE_CITY_BASE =
  'https://lyslhrbdfgghgpwfmtsh.supabase.co/storage/v1/object/public/City%20online/';

export const CUSTOM_DISTRICTS: readonly CustomDistrictSpec[] = [
  // 0. Core Hero Garage inside Midtown NYC
  {
    id: 'cpm_garage',
    label: 'Garage',
    url: '/models/districts/cpm_garage_v2.glb',
    dedupeKey: 'cpm_garage',
    centerX: -180,
    centerY: 0.24,
    centerZ: 189,
    rotY: Math.PI,
    scale: 1.15,
    centerMode: 'none',
    skipAutoWallColliders: true,
    clearMinX: -248,
    clearMaxX: -112,
    clearMinZ: 112,
    clearMaxZ: 234,
    pinColor: '#ef4444',
  },

  // =========================================================================
  // NORTH BOULEVARD ROW (z ≈ -980, connected between North Ave z=-820 & Outer Belt z=-1160)
  // =========================================================================
  {
    id: 'tower_building',
    label: 'North Brick Tower',
    url: '/models/districts/dist_04_building.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}building.glb`,
    dedupeKey: 'tower_building',
    centerX: -640,
    centerY: 0,
    centerZ: -980,
    rotY: 0,
    scale: 1.9,
    centerMode: 'bboxMinY',
    stripSkyDomes: true,
    clearMinX: -700,
    clearMaxX: -580,
    clearMinZ: -1040,
    clearMaxZ: -920,
    pinColor: '#f97316',
  },
  {
    id: 'gas_station_lowpoly',
    label: 'Highway Fuel Station',
    url: '/models/districts/user_gas_station.glb',
    dedupeKey: 'gas_station_lowpoly',
    centerX: -460,
    centerY: 0,
    centerZ: -980,
    rotY: 0,
    scale: 1.45,
    centerMode: 'bboxZeroY',
    groundY: -0.1,
    stripSkyDomes: true,
    clearMinX: -520,
    clearMaxX: -400,
    clearMinZ: -1040,
    clearMaxZ: -920,
    pinColor: '#eab308',
  },
  {
    id: 'diner',
    label: 'Route 66 Diner',
    url: '/models/districts/base_diner.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}diner.glb`,
    dedupeKey: 'diner',
    centerX: -240,
    centerY: 0,
    centerZ: -980,
    rotY: 0,
    scale: 1.4,
    centerMode: 'bboxZeroY',
    groundY: -0.15,
    stripSkyDomes: true,
    clearMinX: -325,
    clearMaxX: -155,
    clearMinZ: -1065,
    clearMaxZ: -895,
    pinColor: '#f43f5e',
  },
  {
    id: 'tacos',
    label: 'Taco Plaza',
    url: '/models/districts/base_tacos.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}tacos.glb`,
    dedupeKey: 'tacos',
    centerX: 40,
    centerY: 0,
    centerZ: -980,
    rotY: 0,
    scale: 1.0,
    centerMode: 'bboxZeroY',
    groundY: -0.05,
    stripSkyDomes: true,
    clearMinX: -90,
    clearMaxX: 170,
    clearMinZ: -1110,
    clearMaxZ: -850,
    pinColor: '#fb923c',
  },
  {
    id: 'laundry',
    label: 'Laundromat District',
    url: '/models/districts/base_laundry_main.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}laundry.glb`,
    dedupeKey: 'laundry_main',
    centerX: 400,
    centerY: 0,
    centerZ: -980,
    rotY: 0,
    scale: 1.0,
    centerMode: 'bboxZeroY',
    groundY: -0.1,
    stripSkyDomes: true,
    clearMinX: 215,
    clearMaxX: 585,
    clearMinZ: -1120,
    clearMaxZ: -840,
    pinColor: '#38bdf8',
  },
  {
    id: 'laundry_props',
    label: 'Laundry Annex',
    url: '/models/districts/base_laundry_props.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}laundry_props.glb`,
    dedupeKey: 'laundry_props',
    centerX: 700,
    centerY: 0,
    centerZ: -980,
    rotY: 0,
    scale: 1.25,
    centerMode: 'bboxZeroY',
    groundY: -0.1,
    stripSkyDomes: true,
    clearMinX: 615,
    clearMaxX: 785,
    clearMinZ: -1065,
    clearMaxZ: -895,
    pinColor: '#0ea5e9',
  },
  {
    id: 'model_pack',
    label: 'Signal Crossing Strip',
    url: '/models/districts/user_model_pack.glb',
    dedupeKey: 'model_pack',
    centerX: 900,
    centerY: 0,
    centerZ: -980,
    rotY: 0,
    scale: 1.65,
    centerMode: 'bboxZeroY',
    groundY: -0.15,
    stripSkyDomes: true,
    isCircuitOrHighway: true,
    clearMinX: 815,
    clearMaxX: 985,
    clearMinZ: -1045,
    clearMaxZ: -915,
    pinColor: '#a855f7',
  },

  // =========================================================================
  // EAST ARCHITECTURAL ESTATES & GALLERIES (x ≈ 1060 & 1480)
  // =========================================================================
  {
    id: 'basalt_house',
    label: 'Basalt Residence',
    url: '/models/districts/dist_03_basalt_house.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}basalt_house.glb`,
    dedupeKey: 'basalt_house',
    centerX: 1060,
    centerY: 0,
    centerZ: -560,
    rotY: 0,
    scale: 1.25,
    centerMode: 'bboxZeroY',
    groundY: -0.1,
    stripSkyDomes: true,
    clearMinX: 890,
    clearMaxX: 1230,
    clearMinZ: -730,
    clearMaxZ: -390,
    pinColor: '#64748b',
  },
  {
    id: 'canopy_conservatory',
    label: 'Canopy Conservatory',
    url: '/models/districts/dist_05_canopy_conservatory.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}canopy_conservatory_-_baked.glb`,
    dedupeKey: 'canopy_conservatory',
    centerX: 1060,
    centerY: 0,
    centerZ: -240,
    rotY: 0,
    scale: 1.45,
    centerMode: 'bboxZeroY',
    groundY: -0.08,
    stripSkyDomes: true,
    clearMinX: 990,
    clearMaxX: 1130,
    clearMinZ: -310,
    clearMaxZ: -170,
    pinColor: '#22c55e',
  },
  {
    id: 'onyx_gallery',
    label: 'Onyx Gallery House',
    url: '/models/districts/dist_14_onyx_gallery.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}onyx_gallery_house_-_baked.glb`,
    dedupeKey: 'onyx_gallery',
    centerX: 1060,
    centerY: 0,
    centerZ: -40,
    rotY: 0,
    scale: 1.45,
    centerMode: 'bboxZeroY',
    groundY: -0.12,
    stripSkyDomes: true,
    clearMinX: 985,
    clearMaxX: 1135,
    clearMinZ: -115,
    clearMaxZ: 35,
    pinColor: '#14b8a6',
  },
  {
    id: 'walnut_gallery',
    label: 'Walnut Gallery',
    url: '/models/districts/dist_19_walnut_gallery.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}walnut_gallery.glb`,
    dedupeKey: 'walnut_gallery',
    centerX: 1060,
    centerY: 0,
    centerZ: 160,
    rotY: 0,
    scale: 1.3,
    centerMode: 'bboxZeroY',
    groundY: -0.05,
    stripSkyDomes: true,
    clearMinX: 980,
    clearMaxX: 1140,
    clearMinZ: 85,
    clearMaxZ: 235,
    pinColor: '#d97706',
  },
  {
    id: 'rawlings_conservatory',
    label: 'Rawlings Conservatory',
    url: '/models/districts/dist_09_rawlings_conservatory.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}howard_peter_rawlings_conservatory.glb`,
    dedupeKey: 'rawlings_conservatory',
    centerX: 1060,
    centerY: 0,
    centerZ: 380,
    rotY: 0,
    scale: 1.25,
    centerMode: 'bboxMinY',
    stripSkyDomes: true,
    clearMinX: 990,
    clearMaxX: 1130,
    clearMinZ: 290,
    clearMaxZ: 470,
    pinColor: '#10b981',
  },
  {
    id: 'copperleaf_cottage',
    label: 'Copperleaf Cottage',
    url: '/models/districts/dist_07_copperleaf_cottage.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}copperleaf_cottage_-_baked.glb`,
    dedupeKey: 'copperleaf_cottage',
    centerX: 1480,
    centerY: 0,
    centerZ: -520,
    rotY: 0,
    scale: 1.25,
    centerMode: 'bboxZeroY',
    groundY: -0.5,
    stripSkyDomes: true,
    clearMinX: 1340,
    clearMaxX: 1620,
    clearMinZ: -660,
    clearMaxZ: -380,
    pinColor: '#f59e0b',
  },
  {
    id: 'ribbon_valley',
    label: 'Ribbon Valley Pavilion',
    url: '/models/districts/dist_15_ribbon_valley.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}ribbon_valley_pavilion_-_baked.glb`,
    dedupeKey: 'ribbon_valley',
    centerX: 1480,
    centerY: 0,
    centerZ: -80,
    rotY: 0,
    scale: 1.25,
    centerMode: 'bboxZeroY',
    groundY: -0.2,
    stripSkyDomes: true,
    clearMinX: 1285,
    clearMaxX: 1675,
    clearMinZ: -275,
    clearMaxZ: 115,
    pinColor: '#84cc16',
  },
  {
    id: 'ronan_sketchup',
    label: 'Ronan Estates',
    url: '/models/districts/user_ronan_building.glb',
    dedupeKey: 'ronan_sketchup',
    centerX: 1480,
    centerY: 0,
    centerZ: 360,
    rotY: 0,
    scale: 1.0,
    centerMode: 'bboxMinY',
    stripSkyDomes: true,
    clearMinX: 1325,
    clearMaxX: 1635,
    clearMinZ: 215,
    clearMaxZ: 505,
    pinColor: '#6366f1',
  },

  // =========================================================================
  // SOUTH & SOUTHEAST PLAZA, PARKING, ARMY & CRIME LORDS CITY (z ≈ 1040..1120)
  // =========================================================================
  {
    id: 'burgerpiz',
    label: 'Burger & Pizza Strip',
    url: '/models/districts/base_burgerpiz.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}burgerpiz.glb`,
    dedupeKey: 'burgerpiz',
    centerX: -500,
    centerY: 0,
    centerZ: 1040,
    rotY: 0,
    scale: 1.0,
    centerMode: 'bboxZeroY',
    groundY: -0.18,
    stripSkyDomes: true,
    clearMinX: -720,
    clearMaxX: -280,
    clearMinZ: 890,
    clearMaxZ: 1190,
    pinColor: '#ec4899',
  },
  {
    id: 'trailer_park',
    label: 'Trailer Park',
    url: '/models/districts/base_trailer_park.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}trailer_park.glb`,
    dedupeKey: 'trailer_park',
    centerX: -80,
    centerY: 0,
    centerZ: 1040,
    rotY: 0,
    scale: 1.15,
    centerMode: 'bboxZeroY',
    groundY: -0.75,
    stripSkyDomes: true,
    clearMinX: -205,
    clearMaxX: 45,
    clearMinZ: 915,
    clearMaxZ: 1165,
    pinColor: '#f59e0b',
  },
  {
    id: 'old_parking_cpm',
    label: 'Classic Parking Plaza',
    url: '/models/districts/dist_13_old_parking_cpm.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}old_parking_level_-_cpm.glb`,
    dedupeKey: 'old_parking_cpm',
    centerX: 320,
    centerY: 0,
    centerZ: 1080,
    rotY: 0,
    scale: 1.0,
    centerMode: 'bboxZeroY',
    groundY: 0.39,
    stripSkyDomes: true,
    clearMinX: 150,
    clearMaxX: 490,
    clearMinZ: 885,
    clearMaxZ: 1275,
    pinColor: '#3b82f6',
  },
  {
    id: 'army_menu_map',
    label: 'Army Motor Compound',
    url: '/models/districts/dist_10_army_menu_map.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}menu_map_-_army_extreme_car_driving_3d.glb`,
    dedupeKey: 'army_menu_map',
    centerX: 840,
    centerY: 0,
    centerZ: 1120,
    rotY: 0,
    scale: 1.0,
    centerMode: 'bboxZeroY',
    groundY: 0,
    stripSkyDomes: true,
    clearMinX: 610,
    clearMaxX: 1070,
    clearMinZ: 890,
    clearMaxZ: 1350,
    pinColor: '#65a30d',
  },
  {
    id: 'miami_saints_city',
    label: 'Miami Saints District',
    url: `${SUPABASE_CITY_BASE}city_-_miami_saints__crime_lords.glb`,
    dedupeKey: 'miami_saints_city',
    centerX: 1480,
    centerY: 0,
    centerZ: 1080,
    rotY: 0,
    scale: 1.0,
    centerMode: 'bboxMinY',
    autoTargetSpan: 460,
    minBuildHeight: 28,
    stripSkyDomes: true,
    clearMinX: 1220,
    clearMaxX: 1740,
    clearMinZ: 820,
    clearMaxZ: 1340,
    pinColor: '#06b6d4',
  },

  // =========================================================================
  // OUTER EXPRESSWAYS & INTERNATIONAL DRIVING / RACING CIRCUITS
  // =========================================================================
  {
    id: 'old_highway_cpm',
    label: 'Old Highway CPM',
    url: '/models/districts/dist_12_old_highway_cpm.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}old_highway_-_car_parking_multiplayer.glb`,
    dedupeKey: 'old_highway_cpm',
    centerX: -350,
    centerY: 0,
    centerZ: -1720,
    rotY: 0,
    scale: 1.0,
    centerMode: 'bboxZeroY',
    groundY: -0.9,
    stripSkyDomes: true,
    isCircuitOrHighway: true,
    skipAutoWallColliders: true,
    clearMinX: -1240,
    clearMaxX: 540,
    clearMinZ: -2090,
    clearMaxZ: -1350,
    pinColor: '#8b5cf6',
  },
  {
    id: 'nurburgring_gp',
    label: 'Nurburgring GP Circuit',
    url: `${SUPABASE_CITY_BASE}nurburgring_gp_2016_layout_small.glb`,
    fallbackUrl: `${SUPABASE_CITY_BASE}nurburgring_gp_2016_layout.glb`,
    dedupeKey: 'nurburgring_gp',
    centerX: 1750,
    centerY: 0,
    centerZ: -2080,
    rotY: 0,
    scale: 1.0,
    centerMode: 'bboxMinY',
    autoTargetSpan: 1460,
    stripSkyDomes: true,
    isCircuitOrHighway: true,
    skipAutoWallColliders: true,
    clearMinX: 970,
    clearMaxX: 2530,
    clearMinZ: -2860,
    clearMaxZ: -1300,
    pinColor: '#dc2626',
  },
  {
    id: 'bahrain_circuit',
    label: 'Bahrain GP Circuit',
    url: '/models/districts/dist_02_bahrain.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}bahrain_international_circuit_small.glb`,
    dedupeKey: 'bahrain_circuit',
    centerX: 2580,
    centerY: 0,
    centerZ: 0,
    rotY: 0,
    scale: 0.85,
    centerMode: 'bboxMinY',
    stripSkyDomes: true,
    isCircuitOrHighway: true,
    skipAutoWallColliders: true,
    clearMinX: 1800,
    clearMaxX: 3360,
    clearMinZ: -780,
    clearMaxZ: 780,
    pinColor: '#e11d48',
  },
  {
    id: 'spa_circuit',
    label: 'Spa-Francorchamps GP',
    url: '/models/districts/dist_06_spa_circuit.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}circuit_de_spa-francorchamps_2022_layout_small.glb`,
    dedupeKey: 'spa_circuit',
    centerX: 200,
    centerY: 0,
    centerZ: 2480,
    rotY: Math.PI * 0.5,
    scale: 0.55,
    centerMode: 'bboxMinY',
    stripSkyDomes: true,
    isCircuitOrHighway: true,
    skipAutoWallColliders: true,
    clearMinX: -1480,
    clearMaxX: 1880,
    clearMinZ: 1560,
    clearMaxZ: 3400,
    pinColor: '#be123c',
  },
  {
    id: 'arizona_driving',
    label: 'Arizona Driving Valley',
    url: '/models/districts/dist_01_arizona.glb',
    fallbackUrl: `${SUPABASE_CITY_BASE}arizona_map_-_driving_school_2016.glb`,
    dedupeKey: 'arizona_driving',
    centerX: -2850,
    centerY: 0,
    centerZ: -350,
    rotY: 0,
    scale: 0.78,
    centerMode: 'bboxZeroY',
    groundY: -0.5,
    stripSkyDomes: true,
    isCircuitOrHighway: true,
    skipAutoWallColliders: true,
    clearMinX: -3710,
    clearMaxX: -1990,
    clearMinZ: -2730,
    clearMaxZ: 2030,
    pinColor: '#ea580c',
  },
];

export interface ConnectingRoadSegmentSpec {
  name: string;
  roadClass: 'primary' | 'secondary';
  lanes: number;
  points: ReadonlyArray<readonly [number, number]>;
}

/**
 * Multi-lane paved arterial roads connecting Midtown NYC border streets directly
 * into every expanded residential, commercial, skyscraper, and race circuit plot.
 */
export const DISTRICT_CONNECTING_ROADS: readonly ConnectingRoadSegmentSpec[] = [
  // Inner Ring Perimeter around Midtown NYC (-750..750 -> ±820)
  {
    name: 'North Midtown Perimeter Ave',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [-1990, -820],
      [-820, -820],
      [-485, -820],
      [-155, -820],
      [333, -820],
      [840, -820],
      [1260, -820],
      [1720, -820],
      [1800, -820],
    ],
  },
  {
    name: 'South Midtown Perimeter Ave',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [-1990, 820],
      [-820, 820],
      [-98, 820],
      [245, 820],
      [589, 820],
      [840, 820],
      [1260, 820],
      [1720, 820],
    ],
  },
  {
    name: 'West Midtown Expressway',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [-820, -1160],
      [-820, -820],
      [-820, 0],
      [-820, 820],
      [-820, 1480],
      [-820, 1560],
    ],
  },
  {
    name: 'East Midtown Ring Boulevard',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [840, -1160],
      [840, -820],
      [840, -350],
      [840, 0],
      [840, 380],
      [840, 820],
    ],
  },
  // Links straight from Midtown NYC border roads into the Perimeter Ring
  {
    name: 'West 50th Connector',
    roadClass: 'primary',
    lanes: 2,
    points: [
      [-155, -750],
      [-155, -820],
    ],
  },
  {
    name: 'West 48th Connector',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [-485, -750],
      [-485, -820],
    ],
  },
  {
    name: 'West 53rd Connector',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [333, -750],
      [333, -820],
    ],
  },
  {
    name: 'Park Ave South Connector',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [589, 750],
      [589, 820],
    ],
  },
  {
    name: 'Fifth Ave South Connector',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [245, 750],
      [245, 820],
    ],
  },
  {
    name: 'West 34th Connector',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [-98, 750],
      [-98, 820],
    ],
  },
  {
    name: 'East 48th St Connector',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [750, -63],
      [840, -63],
    ],
  },
  {
    name: 'East 46th St Connector',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [750, 118],
      [840, 118],
    ],
  },
  {
    name: 'PABT West Parkway Link',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [-750, -46],
      [-820, 0],
      [-1990, 0],
    ],
  },

  // North Row Outer Boulevard + Spurs (serving all 7 North Row shops & towers)
  {
    name: 'North Outer Boulevard',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [-1990, -1160],
      [-1240, -1160],
      [-640, -1160],
      [-240, -1160],
      [40, -1160],
      [400, -1160],
      [840, -1160],
      [1260, -1160],
      [1720, -1160],
    ],
  },
  {
    name: 'North Tower Lane',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [-640, -820],
      [-640, -915],
    ],
  },
  {
    name: 'Fuel & Diner Service Way',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [-460, -820],
      [-460, -915],
    ],
  },
  {
    name: 'Diner Drive-In Access',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [-240, -820],
      [-240, -892],
    ],
  },
  {
    name: 'Taco Plaza Street',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [40, -820],
      [40, -848],
    ],
  },
  {
    name: 'Laundry Main Way',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [400, -820],
      [400, -842],
    ],
  },
  {
    name: 'Laundromat Drive',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [700, -820],
      [700, -892],
    ],
  },

  // East Estates Boulevard & Cross Streets (serving all 8 East architectural estates)
  {
    name: 'East Estates Central Ave',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [1260, -1160],
      [1260, -820],
      [1260, -560],
      [1260, -520],
      [1260, -350],
      [1260, -240],
      [1260, -135],
      [1260, -80],
      [1260, 60],
      [1260, 260],
      [1260, 360],
      [1260, 820],
    ],
  },
  {
    name: 'East Grand Outer Ave',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [1720, -1300],
      [1720, -1160],
      [1720, -820],
      [1720, -350],
      [1720, 0],
      [1720, 360],
      [1720, 820],
      [1720, 1480],
    ],
  },
  {
    name: 'Gallery Crossway North',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [840, -350],
      [1260, -350],
      [1720, -350],
    ],
  },
  {
    name: 'Basalt Residence Drive',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [1260, -560],
      [1228, -560],
    ],
  },
  {
    name: 'Copperleaf Cottage Way',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [1260, -520],
      [1342, -520],
    ],
  },
  {
    name: 'Canopy Conservatory Drive',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [1260, -240],
      [1128, -240],
    ],
  },
  {
    name: 'Gallery Crossway Mid',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [840, -135],
      [1060, -135],
      [1260, -135],
    ],
  },
  {
    name: 'Onyx Gallery Access',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [1060, -135],
      [1060, -112],
    ],
  },
  {
    name: 'Ribbon Valley Access',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [1260, -80],
      [1288, -80],
    ],
  },
  {
    name: 'Walnut Gallery Way',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [840, 60],
      [1060, 60],
      [1260, 60],
    ],
  },
  {
    name: 'Walnut Gallery Spur',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [1060, 60],
      [1060, 88],
    ],
  },
  {
    name: 'Conservatory Drive',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [840, 260],
      [1060, 260],
      [1260, 260],
    ],
  },
  {
    name: 'Rawlings Conservatory Spur',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [1060, 260],
      [1060, 292],
    ],
  },
  {
    name: 'Ronan Estates Lane',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [1260, 360],
      [1328, 360],
    ],
  },
  {
    name: 'Ronan East Access',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [1720, 360],
      [1632, 360],
    ],
  },

  // South Commercial, Parking, Army & Miami Saints Crime Lords Avenues
  {
    name: 'South Outer Boulevard',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [-1990, 1480],
      [-820, 1480],
      [-500, 1480],
      [0, 1480],
      [540, 1480],
      [1180, 1480],
      [1720, 1480],
    ],
  },
  {
    name: 'Burger Plaza Spur',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [-500, 820],
      [-500, 888],
    ],
  },
  {
    name: 'Trailer Park Lane',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [-80, 820],
      [-80, 912],
    ],
  },
  {
    name: 'Parking Deck Access',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [320, 820],
      [320, 882],
    ],
  },
  {
    name: 'Army Base Approach',
    roadClass: 'secondary',
    lanes: 2,
    points: [
      [840, 820],
      [840, 888],
    ],
  },
  {
    name: 'Miami Saints Grand Spur',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [1200, 820],
      [1200, 1480],
    ],
  },

  // Outer Highways & GP Race Track Interchanges
  {
    name: 'Old Highway CPM Link',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [0, -1160],
      [0, -1350],
    ],
  },
  {
    name: 'Old Highway West Link',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [-1260, -1160],
      [-1260, -1720],
      [-1240, -1720],
    ],
  },
  {
    name: 'Nurburgring North Freeway',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [1720, -1160],
      [1720, -1300],
    ],
  },
  {
    name: 'Nurburgring West Interchange',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [540, -1720],
      [970, -1720],
    ],
  },
  {
    name: 'Bahrain GP Expressway',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [1720, 0],
      [1800, 0],
    ],
  },
  {
    name: 'Spa-Francorchamps South Spur',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [0, 1480],
      [0, 1560],
    ],
  },
  {
    name: 'Spa West Connector',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [-820, 1480],
      [-820, 1560],
    ],
  },
  {
    name: 'Arizona Desert Highway',
    roadClass: 'primary',
    lanes: 4,
    points: [
      [-1990, -820],
      [-1990, 0],
      [-1990, 820],
    ],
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
    position: new THREE.Vector3(-196.4, 1.38, 174.5),
    target: new THREE.Vector3(-197.8, 0.95, 181.2),
  },
  {
    label: 'Front Quarter Bay',
    position: new THREE.Vector3(-191.8, 1.4, 175.2),
    target: new THREE.Vector3(-197.8, 0.92, 181.2),
  },
  {
    label: 'Rear Quarter View',
    position: new THREE.Vector3(-203.8, 1.4, 175.2),
    target: new THREE.Vector3(-197.8, 0.92, 181.2),
  },
];

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'cpm_garage',
    label: 'Garage',
    position: new THREE.Vector3(-196.4, 1.38, 174.5),
    target: new THREE.Vector3(-197.8, 0.95, 181.2),
  },
  ...CUSTOM_DISTRICTS.filter((d) => d.id !== 'cpm_garage').map((d) => {
    const span = Math.max(d.clearMaxX - d.clearMinX, d.clearMaxZ - d.clearMinZ, 90);
    return {
      id: d.id,
      label: d.label,
      position: new THREE.Vector3(
        d.centerX - span * 0.42,
        Math.min(180, Math.max(24, span * 0.22)),
        d.centerZ + span * 0.52,
      ),
      target: new THREE.Vector3(d.centerX, 6, d.centerZ),
    };
  }),
];

export function terrainHeightAt(x: number, z: number): number {
  return terrainHeightAtMath(x, z, SF_WORLD_BOUNDS);
}

export function sandMixAt(x: number, z: number): number {
  return sandMixAtMath(x, z, SF_WORLD_BOUNDS);
}

export function describeCameraContext(x: number, z: number): string {
  for (let i = 0; i < CUSTOM_DISTRICTS.length; i++) {
    const d = CUSTOM_DISTRICTS[i];
    if (
      x >= d.clearMinX - 8 &&
      x <= d.clearMaxX + 8 &&
      z >= d.clearMinZ - 8 &&
      z <= d.clearMaxZ + 8
    ) {
      return d.label;
    }
  }
  return '';
}
