import type { OpenGeoWorldCityEntry } from './openGeoWorldTiles';
import {
  ADJACENT_OGW_SECTORS,
  WORLD_CITY_DIRECTORY,
} from './openGeoWorldTiles';
import {
  METRO_GP_CIRCUIT,
  SAVED_GARAGE_CONFIG,
  SF_OFFSET_X,
  SF_OFFSET_Z,
  type WorldZoneId,
} from './worldLayout';

export type GameModeId = 'levels' | 'single' | 'online';

export type SpawnDestination =
  | { kind: 'zone'; zoneId: WorldZoneId }
  | { kind: 'coords'; x: number; z: number; areaLabel: string }
  | { kind: 'ogw'; city: OpenGeoWorldCityEntry };

export type StreetPreviewTheme =
  | 'city'
  | 'metro'
  | 'bridge'
  | 'coast'
  | 'desert'
  | 'mountain'
  | 'forest'
  | 'racing'
  | 'highway'
  | 'parking'
  | 'sunset_city'
  | 'world_city';

export interface SpawnLocationSpec {
  id: string;
  title: string;
  subtitle: string;
  category: 'single' | 'levels' | 'both';
  theme: StreetPreviewTheme;
  destination: SpawnDestination;
  previewCam: {
    x: number;
    y: number;
    z: number;
    tx: number;
    ty: number;
    tz: number;
    zoneId?: WorldZoneId;
  };
  /** True when the area's 3D geometry is booted/always present or locally rendered around Davis. */
  supportsLiveCapture?: boolean;
}

function findOwgCity(id: string): OpenGeoWorldCityEntry {
  const sectorMatch = ADJACENT_OGW_SECTORS.find((s) => s.defaultCity.id === id);
  if (sectorMatch) return sectorMatch.defaultCity;
  const dirMatch = WORLD_CITY_DIRECTORY.find((c) => c.id === id);
  if (dirMatch) return dirMatch;
  return ADJACENT_OGW_SECTORS[0].defaultCity;
}

export const SPAWN_LOCATIONS: readonly SpawnLocationSpec[] = [
  {
    id: 'davis_city',
    title: 'CITY',
    subtitle: 'Davis Downtown & Garage',
    category: 'single',
    theme: 'city',
    destination: {
      kind: 'coords',
      x: SAVED_GARAGE_CONFIG.spawnOutside.x,
      z: SAVED_GARAGE_CONFIG.spawnOutside.z,
      areaLabel: 'Davis City · Garage Blvd',
    },
    previewCam: {
      x: -179,
      y: 7.5,
      z: 36,
      tx: -179,
      ty: 4.5,
      tz: 145,
      zoneId: 'cpm_garage',
    },
    supportsLiveCapture: true,
  },
  {
    id: 'city_2_metro',
    title: 'CITY 2',
    subtitle: 'Downtown Metro Towers',
    category: 'single',
    theme: 'metro',
    destination: { kind: 'zone', zoneId: 'city_scene' },
    previewCam: {
      x: 2010,
      y: 18,
      z: 390,
      tx: 2150,
      ty: 14,
      tz: 240,
      zoneId: 'city_scene',
    },
  },
  {
    id: 'san_francisco_bay',
    title: 'SAN FRANCISCO',
    subtitle: 'Market St & Transamerica',
    category: 'single',
    theme: 'sunset_city',
    destination: {
      kind: 'coords',
      x: 1980 + SF_OFFSET_X,
      z: -1650 + SF_OFFSET_Z,
      areaLabel: 'San Francisco Bay Metropolis',
    },
    previewCam: {
      x: 1840 + SF_OFFSET_X,
      y: 26,
      z: -1510 + SF_OFFSET_Z,
      tx: 1980 + SF_OFFSET_X,
      ty: 16,
      tz: -1650 + SF_OFFSET_Z,
      zoneId: 'san_francisco',
    },
  },
  {
    id: 'golden_gate_sf',
    title: 'GOLDEN GATE',
    subtitle: 'SF Strait Suspension Span',
    category: 'single',
    theme: 'bridge',
    destination: {
      kind: 'coords',
      x: -4742 + SF_OFFSET_X,
      z: -3520 + SF_OFFSET_Z,
      areaLabel: 'Golden Gate Bridge',
    },
    previewCam: {
      x: -4742 + SF_OFFSET_X,
      y: 36,
      z: -3320 + SF_OFFSET_Z,
      tx: -4742 + SF_OFFSET_X,
      ty: 24,
      tz: -3560 + SF_OFFSET_Z,
    },
  },
  {
    id: 'pacific_bay_bridge',
    title: 'PACIFIC BRIDGE',
    subtitle: 'Bay Expressway Crossing',
    category: 'single',
    theme: 'bridge',
    destination: {
      kind: 'coords',
      x: -7550,
      z: -40,
      areaLabel: 'Pacific Bay Expressway Bridge',
    },
    previewCam: {
      x: -7260,
      y: 26,
      z: -14,
      tx: -7620,
      ty: 14,
      tz: -40,
    },
    supportsLiveCapture: true,
  },
  {
    id: 'metro_gp_speedway',
    title: 'RACING GP',
    subtitle: 'Metro Grand Prix Speedway',
    category: 'both',
    theme: 'racing',
    destination: {
      kind: 'coords',
      x: METRO_GP_CIRCUIT.centerX,
      z: METRO_GP_CIRCUIT.centerZ + 120,
      areaLabel: 'Metro Grand Prix Speedway',
    },
    previewCam: {
      x: METRO_GP_CIRCUIT.centerX - 110,
      y: 16,
      z: METRO_GP_CIRCUIT.centerZ + 220,
      tx: METRO_GP_CIRCUIT.centerX + 40,
      ty: 4,
      tz: METRO_GP_CIRCUIT.centerZ - 40,
    },
    supportsLiveCapture: true,
  },
  {
    id: 'old_highway_cpm',
    title: 'HIGHWAY',
    subtitle: 'Old Highway CPM',
    category: 'both',
    theme: 'highway',
    destination: { kind: 'zone', zoneId: 'old_highway_cpm' },
    previewCam: {
      x: -2630,
      y: 18,
      z: -160,
      tx: -2750,
      ty: 6,
      tz: -260,
      zoneId: 'old_highway_cpm',
    },
    supportsLiveCapture: true,
  },
  {
    id: 'old_parking_cpm',
    title: 'PARKING CPM',
    subtitle: 'Multi-Deck Parking Arena',
    category: 'both',
    theme: 'parking',
    destination: { kind: 'zone', zoneId: 'old_parking_cpm' },
    previewCam: {
      x: -2640,
      y: 20,
      z: 420,
      tx: -2750,
      ty: 6,
      tz: 320,
      zoneId: 'old_parking_cpm',
    },
    supportsLiveCapture: true,
  },
  {
    id: 'arizona_driving',
    title: 'DRIVING SCHOOL',
    subtitle: 'Arizona Practice Course',
    category: 'both',
    theme: 'desert',
    destination: { kind: 'zone', zoneId: 'arizona_driving' },
    previewCam: {
      x: -3910,
      y: 22,
      z: -310,
      tx: -4050,
      ty: 8,
      tz: -450,
      zoneId: 'arizona_driving',
    },
  },
  {
    id: 'spa_circuit',
    title: 'SPA CIRCUIT',
    subtitle: 'Spa-Francorchamps Track',
    category: 'levels',
    theme: 'racing',
    destination: { kind: 'zone', zoneId: 'spa_circuit' },
    previewCam: {
      x: 2180,
      y: 24,
      z: 2220,
      tx: 2350,
      ty: 8,
      tz: 2050,
      zoneId: 'spa_circuit',
    },
  },
  {
    id: 'bahrain_circuit',
    title: 'BAHRAIN GP',
    subtitle: 'Bahrain Desert Circuit',
    category: 'levels',
    theme: 'racing',
    destination: { kind: 'zone', zoneId: 'bahrain_circuit' },
    previewCam: {
      x: -3780,
      y: 26,
      z: 1520,
      tx: -3950,
      ty: 10,
      tz: 1350,
      zoneId: 'bahrain_circuit',
    },
  },
  {
    id: 'army_proving',
    title: 'PROVING GROUND',
    subtitle: 'Desert Offroad Course',
    category: 'both',
    theme: 'desert',
    destination: { kind: 'zone', zoneId: 'army_menu_map' },
    previewCam: {
      x: -4710,
      y: 22,
      z: -120,
      tx: -4850,
      ty: 6,
      tz: -250,
      zoneId: 'army_menu_map',
    },
  },
  {
    id: 'new_york_city',
    title: 'NEW YORK',
    subtitle: 'Midtown Street Grid',
    category: 'single',
    theme: 'metro',
    destination: { kind: 'zone', zoneId: 'new_york_city' },
    previewCam: {
      x: -310,
      y: 28,
      z: 2590,
      tx: -450,
      ty: 18,
      tz: 2450,
      zoneId: 'new_york_city',
    },
  },
  {
    id: 'london_city',
    title: 'LONDON',
    subtitle: 'Thames & Shard District',
    category: 'single',
    theme: 'city',
    destination: { kind: 'zone', zoneId: 'london_city' },
    previewCam: {
      x: -40,
      y: 26,
      z: -1690,
      tx: 100,
      ty: 14,
      tz: -1850,
      zoneId: 'london_city',
    },
  },
  {
    id: 'hong_kong',
    title: 'HONG KONG',
    subtitle: 'Victoria Harbor Towers',
    category: 'single',
    theme: 'sunset_city',
    destination: { kind: 'zone', zoneId: 'hongkong' },
    previewCam: {
      x: 2510,
      y: 26,
      z: 390,
      tx: 2650,
      ty: 16,
      tz: 250,
      zoneId: 'hongkong',
    },
  },
  {
    id: 'lagos_vi',
    title: 'LAGOS VI',
    subtitle: 'Victoria Island Streets',
    category: 'single',
    theme: 'world_city',
    destination: { kind: 'ogw', city: findOwgCity('lagos_ng') },
    previewCam: {
      x: 3750,
      y: 20,
      z: 2330,
      tx: 3750,
      ty: 6,
      tz: 2210,
    },
  },
  {
    id: 'abuja_central',
    title: 'ABUJA',
    subtitle: 'Abuja Central District',
    category: 'single',
    theme: 'world_city',
    destination: { kind: 'ogw', city: findOwgCity('abuja_ng') },
    previewCam: {
      x: -2050,
      y: 20,
      z: 4030,
      tx: -2050,
      ty: 6,
      tz: 3910,
    },
  },
  {
    id: 'paris_central',
    title: 'PARIS',
    subtitle: 'Champs & Seine Boulevards',
    category: 'single',
    theme: 'world_city',
    destination: { kind: 'ogw', city: findOwgCity('paris_fr') },
    previewCam: {
      x: 180,
      y: 20,
      z: -4270,
      tx: 180,
      ty: 6,
      tz: -4390,
    },
  },
  {
    id: 'tokyo_shinjuku',
    title: 'TOKYO',
    subtitle: 'Shinjuku Tower Avenue',
    category: 'single',
    theme: 'sunset_city',
    destination: { kind: 'ogw', city: findOwgCity('tokyo_jp') },
    previewCam: {
      x: 180,
      y: 20,
      z: 4430,
      tx: 180,
      ty: 6,
      tz: 4310,
    },
  },
  {
    id: 'sacramento_ca',
    title: 'SACRAMENTO',
    subtitle: 'Capitol Mall & J Street',
    category: 'single',
    theme: 'city',
    destination: { kind: 'ogw', city: findOwgCity('sacramento_us') },
    previewCam: {
      x: 4350,
      y: 20,
      z: -20,
      tx: 4350,
      ty: 6,
      tz: -140,
    },
  },
  {
    id: 'neon_asian_city',
    title: 'ASIAN CITY',
    subtitle: 'Neon Urban Blocks',
    category: 'single',
    theme: 'sunset_city',
    destination: { kind: 'zone', zoneId: 'asian_city' },
    previewCam: {
      x: -330,
      y: 22,
      z: -980,
      tx: -450,
      ty: 10,
      tz: -1100,
      zoneId: 'asian_city',
    },
  },
  {
    id: 'emerald_metro',
    title: 'EMERALD CITY',
    subtitle: 'Greenline Boulevard',
    category: 'single',
    theme: 'city',
    destination: { kind: 'zone', zoneId: 'beautiful_city' },
    previewCam: {
      x: 2520,
      y: 22,
      z: -20,
      tx: 2650,
      ty: 12,
      tz: -150,
      zoneId: 'beautiful_city',
    },
  },
  {
    id: 'mountain_ridge',
    title: 'MOUNTAIN',
    subtitle: 'Northwest Mountain Ridge',
    category: 'single',
    theme: 'mountain',
    destination: { kind: 'zone', zoneId: 'scenic_terrain' },
    previewCam: {
      x: -840,
      y: 28,
      z: -1810,
      tx: -980,
      ty: 12,
      tz: -1950,
      zoneId: 'scenic_terrain',
    },
  },
  {
    id: 'forest_valley',
    title: 'FOREST',
    subtitle: 'Southwest Pine Valley',
    category: 'single',
    theme: 'forest',
    destination: { kind: 'zone', zoneId: 'forest_mountains' },
    previewCam: {
      x: -1110,
      y: 20,
      z: 1020,
      tx: -1250,
      ty: 8,
      tz: 880,
      zoneId: 'forest_mountains',
    },
  },
  {
    id: 'tropics_coast',
    title: 'TROPICS BAY',
    subtitle: 'Twin Peaks & Bay Coast',
    category: 'single',
    theme: 'coast',
    destination: {
      kind: 'coords',
      x: -2947 + SF_OFFSET_X,
      z: 2182 + SF_OFFSET_Z,
      areaLabel: 'Twin Peaks & Coastal Bay',
    },
    previewCam: {
      x: -2820 + SF_OFFSET_X,
      y: 34,
      z: 2310 + SF_OFFSET_Z,
      tx: -2947 + SF_OFFSET_X,
      ty: 16,
      tz: 2182 + SF_OFFSET_Z,
    },
  },
  {
    id: 'route_66_diner',
    title: 'ROUTE 66 DINER',
    subtitle: 'Westside Diner Strip',
    category: 'single',
    theme: 'highway',
    destination: { kind: 'zone', zoneId: 'diner' },
    previewCam: {
      x: -1020,
      y: 11,
      z: -120,
      tx: -960,
      ty: 4,
      tz: -180,
      zoneId: 'diner',
    },
    supportsLiveCapture: true,
  },
  {
    id: 'westside_row',
    title: 'COMMERCIAL ROW',
    subtitle: 'Westside Street Blocks',
    category: 'single',
    theme: 'city',
    destination: { kind: 'zone', zoneId: 'street_city_buildings_8' },
    previewCam: {
      x: -1120,
      y: 16,
      z: 205,
      tx: -1200,
      ty: 8,
      tz: 120,
      zoneId: 'street_city_buildings_8',
    },
    supportsLiveCapture: true,
  },
  {
    id: 'trailer_park_offroad',
    title: 'OFFROAD PARK',
    subtitle: 'San Andreas Canyon Trail',
    category: 'both',
    theme: 'desert',
    destination: { kind: 'zone', zoneId: 'trailer_park' },
    previewCam: {
      x: -1820,
      y: 16,
      z: 420,
      tx: -1950,
      ty: 6,
      tz: 300,
      zoneId: 'trailer_park',
    },
  },
  {
    id: 'ribbon_valley',
    title: 'VALLEY PARK',
    subtitle: 'Ribbon Valley Parkland',
    category: 'single',
    theme: 'forest',
    destination: { kind: 'zone', zoneId: 'ribbon_valley' },
    previewCam: {
      x: -2810,
      y: 18,
      z: -960,
      tx: -2950,
      ty: 6,
      tz: -1100,
      zoneId: 'ribbon_valley',
    },
  },
];

const instantPreviewCache = new Map<string, string>();

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/**
 * Generates an instant architectural street-perspective preview tailored to each
 * world location's biome, road geometry, and skyline palette (strictly zero cars/humans)
 * until a live 3D WebGL street snapshot replaces it.
 */
export function getInstantStreetPreview(spec: SpawnLocationSpec): string {
  const existing = instantPreviewCache.get(spec.id);
  if (existing) return existing;

  const w = 220;
  const h = 308;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const seed = hashSeed(spec.id);
  const horizonY = Math.round(h * 0.43);

  // 1. Sky backdrop matching OpenWorld midday/coast/desert atmosphere
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
  if (spec.theme === 'sunset_city') {
    skyGrad.addColorStop(0, '#1e3a6e');
    skyGrad.addColorStop(0.65, '#6495c9');
    skyGrad.addColorStop(1, '#f3c18f');
  } else if (spec.theme === 'desert') {
    skyGrad.addColorStop(0, '#2563ab');
    skyGrad.addColorStop(1, '#dcebf7');
  } else if (spec.theme === 'mountain' || spec.theme === 'forest') {
    skyGrad.addColorStop(0, '#1a56b0');
    skyGrad.addColorStop(1, '#b6daf5');
  } else {
    skyGrad.addColorStop(0, '#1854ba');
    skyGrad.addColorStop(1, '#badcf6');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, horizonY + 4);

  // Subtle clouds
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  for (let c = 0; c < 4; c++) {
    const cx = ((c * 68 + seed * 90) % (w + 40)) - 20;
    const cy = 22 + ((c * 23) % 58);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 34 + (c % 2) * 14, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Ground terrain base below horizon
  const groundGrad = ctx.createLinearGradient(0, horizonY, 0, h);
  if (spec.theme === 'desert') {
    groundGrad.addColorStop(0, '#c89b6e');
    groundGrad.addColorStop(1, '#9d7249');
  } else if (spec.theme === 'coast') {
    groundGrad.addColorStop(0, '#2e7ba6');
    groundGrad.addColorStop(0.45, '#e2cfa8');
    groundGrad.addColorStop(1, '#68854c');
  } else if (spec.theme === 'racing' || spec.theme === 'parking') {
    groundGrad.addColorStop(0, '#5a6352');
    groundGrad.addColorStop(1, '#394037');
  } else {
    groundGrad.addColorStop(0, '#728658');
    groundGrad.addColorStop(1, '#4f5d42');
  }
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, horizonY, w, h - horizonY);

  // 3. Horizon landmarks (skyscrapers / mountains / suspension towers / trees)
  if (spec.theme === 'mountain' || spec.theme === 'desert') {
    ctx.fillStyle = spec.theme === 'desert' ? '#9e623d' : '#4d6152';
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 2);
    for (let x = 0; x <= w; x += 18) {
      const peak =
        Math.sin(x * 0.032 + seed * 6) * 26 +
        Math.cos(x * 0.07 + seed * 3) * 14;
      ctx.lineTo(x, horizonY - 12 - Math.abs(peak));
    }
    ctx.lineTo(w, horizonY + 2);
    ctx.closePath();
    ctx.fill();
  } else if (spec.theme === 'bridge') {
    // Twin red/steel suspension bridge towers
    const towerCol = spec.id === 'golden_gate_sf' ? '#b83b28' : '#d97706';
    [w * 0.36, w * 0.64].forEach((tx, idx) => {
      const tw = idx === 0 ? 7 : 5;
      const th = idx === 0 ? 76 : 52;
      ctx.fillStyle = towerCol;
      ctx.fillRect(tx - tw, horizonY - th, tw * 2, th + 12);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(tx - tw + 2, horizonY - th + 8, tw * 2 - 4, th * 0.35);
    });
    ctx.strokeStyle = towerCol;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, horizonY - 22);
    ctx.quadraticCurveTo(w * 0.36, horizonY - 76, w * 0.5, horizonY - 24);
    ctx.quadraticCurveTo(w * 0.64, horizonY - 52, w, horizonY - 16);
    ctx.stroke();
  } else if (spec.theme !== 'forest') {
    // Crisp urban skyscraper horizon
    for (let i = 0; i < 14; i++) {
      const bx = i * 17 - 4;
      const bw = 14 + ((i * 7) % 10);
      const bh = 24 + ((i * 19 + Math.round(seed * 40)) % 68);
      ctx.fillStyle =
        i % 3 === 0 ? '#475f78' : i % 3 === 1 ? '#64798f' : '#334155';
      ctx.fillRect(bx, horizonY - bh, bw, bh + 2);
      // sunlit facade strip
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(bx + 1, horizonY - bh + 2, 3, bh - 2);
    }
  }

  // 4. Perspective 3D Asphalt Street / Boulevard / Track (clean, zero cars, zero humans)
  const vpX = Math.round(w * (0.48 + (seed - 0.5) * 0.08));
  const roadTopW = spec.theme === 'racing' ? 30 : 18;
  const roadBotW = spec.theme === 'highway' || spec.theme === 'racing' ? 168 : 146;

  // Concrete sidewalks on left and right
  if (spec.theme !== 'desert' && spec.theme !== 'mountain' && spec.theme !== 'forest') {
    ctx.fillStyle = spec.theme === 'racing' ? '#b91c1c' : '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(vpX - roadTopW * 0.72, horizonY);
    ctx.lineTo(vpX + roadTopW * 0.72, horizonY);
    ctx.lineTo(vpX + roadBotW * 0.62, h);
    ctx.lineTo(vpX - roadBotW * 0.62, h);
    ctx.closePath();
    ctx.fill();
  }

  // Asphalt deck
  const asphaltGrad = ctx.createLinearGradient(0, horizonY, 0, h);
  asphaltGrad.addColorStop(0, '#475569');
  asphaltGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = asphaltGrad;
  ctx.beginPath();
  ctx.moveTo(vpX - roadTopW * 0.5, horizonY);
  ctx.lineTo(vpX + roadTopW * 0.5, horizonY);
  ctx.lineTo(vpX + roadBotW * 0.5, h);
  ctx.lineTo(vpX - roadBotW * 0.5, h);
  ctx.closePath();
  ctx.fill();

  // Perspective street lane stripes (yellow double center + dashed lanes)
  ctx.fillStyle = spec.theme === 'racing' ? '#f8fafc' : '#facc15';
  const dashes = 8;
  for (let d = 0; d < dashes; d++) {
    const t0 = Math.pow(d / dashes, 1.45);
    const t1 = Math.pow((d + 0.58) / dashes, 1.45);
    const y0 = horizonY + t0 * (h - horizonY);
    const y1 = horizonY + t1 * (h - horizonY);
    const lw0 = 0.8 + t0 * 2.4;
    const lw1 = 0.8 + t1 * 2.4;
    ctx.beginPath();
    ctx.moveTo(vpX - lw0, y0);
    ctx.lineTo(vpX + lw0, y0);
    ctx.lineTo(vpX + lw1, y1);
    ctx.lineTo(vpX - lw1, y1);
    ctx.closePath();
    ctx.fill();
  }

  // 5. Flanking perspective architectural blocks / trees matching our OSM / GLB districts
  const drawSideBlock = (side: -1 | 1, depthIdx: number) => {
    const t0 = 0.14 + depthIdx * 0.24;
    const t1 = t0 + 0.19;
    const yBase0 = horizonY + t0 * (h - horizonY);
    const yBase1 = horizonY + t1 * (h - horizonY);
    const xInner0 = vpX + side * (roadTopW * 0.72 + t0 * (roadBotW * 0.62 - roadTopW * 0.72));
    const xInner1 = vpX + side * (roadTopW * 0.72 + t1 * (roadBotW * 0.62 - roadTopW * 0.72));

    if (spec.theme === 'forest' || spec.theme === 'mountain' || spec.theme === 'desert') {
      const tx = (xInner0 + xInner1) * 0.5 + side * (16 + depthIdx * 10);
      const ty = (yBase0 + yBase1) * 0.5;
      const tr = 12 + depthIdx * 9;
      ctx.fillStyle = spec.theme === 'desert' ? '#925c3a' : '#2d5a34';
      ctx.beginPath();
      ctx.arc(tx, ty - tr, tr, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    const wallH0 = 26 + depthIdx * 28;
    const wallH1 = wallH0 + 20;
    const xOuter0 = side < 0 ? 0 : w;
    const xOuter1 = side < 0 ? 0 : w;
    const palette =
      spec.theme === 'sunset_city'
        ? ['#64748b', '#94a3b8', '#475569']
        : ['#e2d5c3', '#c87c6a', '#dce4e8', '#8ea3b5'];
    const faceCol = palette[(depthIdx + Math.round(seed * 10)) % palette.length];

    ctx.fillStyle = faceCol;
    ctx.beginPath();
    ctx.moveTo(xInner0, yBase0);
    ctx.lineTo(xInner1, yBase1);
    ctx.lineTo(xInner1, yBase1 - wallH1);
    ctx.lineTo(xInner0, yBase0 - wallH0);
    ctx.closePath();
    ctx.fill();

    // Window grid bands
    ctx.fillStyle = 'rgba(30, 58, 92, 0.55)';
    for (let row = 0; row < 3; row++) {
      const wy0 = yBase0 - wallH0 * (0.25 + row * 0.24);
      const wy1 = yBase1 - wallH1 * (0.25 + row * 0.24);
      ctx.beginPath();
      ctx.moveTo(xInner0 + side * 4, wy0);
      ctx.lineTo(xInner1 - side * 4, wy1);
      ctx.lineTo(xInner1 - side * 4, wy1 - 5);
      ctx.lineTo(xInner0 + side * 4, wy0 - 4);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = side < 0 ? 'rgba(15,23,42,0.22)' : 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(xOuter0, yBase0);
    ctx.lineTo(xInner0, yBase0);
    ctx.lineTo(xInner0, yBase0 - wallH0);
    ctx.lineTo(xOuter1, yBase0 - wallH0 * 0.9);
    ctx.closePath();
    ctx.fill();
  };

  for (let d = 0; d < 3; d++) {
    drawSideBlock(-1, d);
    drawSideBlock(1, d);
  }

  // 6. Parking bay stripes for parking / driving school cards
  if (spec.theme === 'parking') {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    for (let s = -2; s <= 2; s++) {
      const bx = vpX + s * 22;
      ctx.strokeRect(bx - 8, h - 72, 16, 46);
    }
  }

  const url = canvas.toDataURL('image/jpeg', 0.85);
  instantPreviewCache.set(spec.id, url);
  return url;
}
