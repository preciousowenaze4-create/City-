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

export const CUSTOM_DISTRICTS: readonly CustomDistrictSpec[] = [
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
  {
    id: 'gas_station_lowpoly',
    label: 'Metro Pitstop Fuel Plaza',
    url: '/models/districts/user_gas_station.glb',
    dedupeKey: 'gas_station_lowpoly',
    centerX: 40,
    centerY: 0.08,
    centerZ: 180,
    rotY: Math.PI,
    scale: 1.45,
    centerMode: 'bboxMinY',
    clearMinX: -12,
    clearMaxX: 92,
    clearMinZ: 132,
    clearMaxZ: 228,
    pinColor: '#f59e0b',
  },
  {
    id: 'nfs_garage',
    label: 'Westside Customs Workshop',
    url: '/models/districts/base_nfs_garage.glb',
    dedupeKey: 'nfs_garage',
    centerX: -480,
    centerY: 0.08,
    centerZ: 240,
    rotY: Math.PI,
    scale: 120,
    centerMode: 'bboxMinY',
    clearMinX: -545,
    clearMaxX: -415,
    clearMinZ: 175,
    clearMaxZ: 305,
    pinColor: '#f97316',
  },
  {
    id: 'old_parking_cpm',
    label: 'CPM Downtown Parking Deck',
    url: '/models/districts/dist_13_old_parking_cpm.glb',
    dedupeKey: 'old_parking_cpm',
    centerX: -480,
    centerY: 0.08,
    centerZ: -160,
    rotY: 0,
    scale: 1.0,
    centerMode: 'bboxMinY',
    clearMinX: -565,
    clearMaxX: -395,
    clearMinZ: -235,
    clearMaxZ: -85,
    pinColor: '#38bdf8',
  },
  {
    id: 'old_highway_cpm',
    label: 'CPM Highway Interchange Plaza',
    url: '/models/districts/dist_12_old_highway_cpm.glb',
    dedupeKey: 'old_highway_cpm',
    centerX: 360,
    centerY: 0.08,
    centerZ: -160,
    rotY: 0,
    scale: 1.0,
    centerMode: 'bboxMinY',
    clearMinX: 270,
    clearMaxX: 450,
    clearMinZ: -235,
    clearMaxZ: -85,
    pinColor: '#22c55e',
  },
  {
    id: 'hongkong',
    label: 'Harbor Neon Commercial Quarter',
    url: '/models/districts/base_hongkong.glb',
    dedupeKey: 'hongkong',
    centerX: 730,
    centerY: 0.08,
    centerZ: 240,
    rotY: 0,
    scale: 1.25,
    centerMode: 'bboxMinY',
    clearMinX: 640,
    clearMaxX: 820,
    clearMinZ: 155,
    clearMaxZ: 325,
    pinColor: '#ec4899',
  },
  {
    id: 'free_london_skyscraper',
    label: 'Crown Financial Spire',
    url: '/models/districts/base_free_london_skyscraper.glb',
    dedupeKey: 'free_london_skyscraper',
    centerX: -790,
    centerY: 0.08,
    centerZ: -1040,
    rotY: 0,
    scale: 1.2,
    centerMode: 'bboxMinY',
    clearMinX: -860,
    clearMaxX: -720,
    clearMinZ: -1110,
    clearMaxZ: -970,
    pinColor: '#0ea5e9',
  },
  {
    id: 'beautiful_city',
    label: 'Emerald Palms Island Resort Hub',
    url: '/models/districts/base_beautiful_city.glb',
    dedupeKey: 'beautiful_city',
    centerX: 5650,
    centerY: 0.08,
    centerZ: 240,
    rotY: 0,
    scale: 8.5,
    centerMode: 'bboxMinY',
    clearMinX: 5540,
    clearMaxX: 5760,
    clearMinZ: 140,
    clearMaxZ: 340,
    pinColor: '#14b8a6',
    isSatellite: true,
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
    position: new THREE.Vector3(-191.8, 1.40, 175.2),
    target: new THREE.Vector3(-197.8, 0.92, 181.2),
  },
  {
    label: 'Rear Quarter View',
    position: new THREE.Vector3(-203.8, 1.40, 175.2),
    target: new THREE.Vector3(-197.8, 0.92, 181.2),
  },
];

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'cpm_garage',
    label: 'CPM Tuning Garage',
    position: new THREE.Vector3(-196.4, 1.38, 174.5),
    target: new THREE.Vector3(-197.8, 0.95, 181.2),
  },
  {
    id: 'gta_downtown',
    label: 'Downtown Financial Core',
    position: new THREE.Vector3(-320, 145, -360),
    target: new THREE.Vector3(-120, 48, -960),
  },
  {
    id: 'gta_grand_hotel',
    label: 'Grand Metro Hotel & Marina',
    position: new THREE.Vector3(-2380, 62, 65),
    target: new THREE.Vector3(-2380, 26, 360),
  },
  {
    id: 'gta_east_canal',
    label: 'Emerald Bay Hotel & Canal',
    position: new THREE.Vector3(2350, 58, 70),
    target: new THREE.Vector3(2350, 22, 360),
  },
  {
    id: 'emerald_palms_island',
    label: 'Emerald Palms Island',
    position: new THREE.Vector3(4980, 68, -40),
    target: new THREE.Vector3(5650, 12, 240),
  },
  {
    id: 'gta_vinewood_estates',
    label: 'Vinewood Modern Estates',
    position: new THREE.Vector3(-2250, 52, -1120),
    target: new THREE.Vector3(-2380, 8, -1260),
  },
  {
    id: 'metro_gp_circuit',
    label: 'Metro Grand Prix Speedway',
    position: new THREE.Vector3(2440, 62, -1420),
    target: new THREE.Vector3(2700, 4, -1700),
  },
  {
    id: 'sf_downtown',
    label: 'San Francisco Bay Roads',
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

export function terrainHeightAt(x: number, z: number): number {
  return terrainHeightAtMath(x, z, SF_WORLD_BOUNDS);
}

export function sandMixAt(x: number, z: number): number {
  return sandMixAtMath(x, z, SF_WORLD_BOUNDS);
}

export function describeCameraContext(x: number, z: number): string {
  if (
    Math.abs(x - METRO_GP_CIRCUIT.centerX) <= METRO_GP_CIRCUIT.halfSpan &&
    Math.abs(z - METRO_GP_CIRCUIT.centerZ) <= METRO_GP_CIRCUIT.halfSpan
  ) {
    return 'Metro Grand Prix Speedway';
  }
  if (x >= 3350 && x <= 4970 && (Math.abs(z + 40) <= 50 || Math.abs(z - 720) <= 50)) {
    return 'Emerald Strait Island Bridge';
  }
  if (isOnEmeraldIsland(x, z, 80)) {
    return 'Emerald Palms Island';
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
  if (x >= -1240 && x <= 2220 && z >= -1840 && z <= -460) return 'Downtown Financial Core';
  if (x >= -640 && x <= 1380 && z >= -520 && z <= 420) return 'Downtown Garage Boulevard';
  if (x >= -3550 && x <= -1280 && z >= 20 && z <= 2180) return 'Grand Metro Hotel & Marina';
  if (x >= 1400 && x <= 3240 && z >= 20 && z <= 2180) return 'Emerald Bay Hotel & Canal';
  if (x >= -3550 && x <= -1280 && z >= -2980 && z <= -580) return 'Vinewood Modern Estates';
  if (x >= -1220 && x <= 2220 && z >= -2980 && z <= -1880) return 'North Hills Villas';
  if (x >= -3200 && x <= 3180 && z >= 2280 && z <= 3250) return 'South Bay Palms & Residences';
  if (x >= -680 && x <= 1420 && z >= 420 && z <= 1520) return 'Davis City';
  return 'Los Metro Open World';
}
