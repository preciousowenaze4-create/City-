import {
  bboxOf,
  clipPolyline,
  ensureCCW,
  GeoFrame,
  hash01,
  polyArea,
  type Rect2D,
  type Vec2Tuple,
} from './openWorldGeo';
import type {
  ProjectedArea,
  ProjectedBuilding,
  ProjectedRoad,
  ProjectedTree,
} from './openWorldState';

// ============================================================================
// OPENGEOWORLD WORLDWIDE REAL-TIME VECTOR TILE ENGINE & GLOBAL CITY DIRECTORY
// Ports OpenFreeMap / CARTO Mapbox Vector Tile streaming + Nominatim city search
// ============================================================================

export interface OpenGeoWorldCityEntry {
  id: string;
  name: string;
  country: string;
  region: string;
  lat: number;
  lon: number;
  color: string;
  sectorId?: string;
  worldX?: number;
  worldZ?: number;
}

export interface StreamedOpenGeoWorldSector {
  sectorId: string;
  cityId: string;
  cityName: string;
  country: string;
  lat: number;
  lon: number;
  offsetX: number;
  offsetZ: number;
  radiusM: number;
  rect: Rect2D;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
  buildings: ProjectedBuilding[];
  roads: ProjectedRoad[];
  areas: ProjectedArea[];
  trees: ProjectedTree[];
}

export interface AdjacentSectorAnchor {
  sectorId: string;
  defaultCity: OpenGeoWorldCityEntry;
  offsetX: number;
  offsetZ: number;
  radiusM: number;
  color: string;
}

// Adjacent Real-World OpenGeoWorld City Sectors (US, Nigeria, Europe, Asia) placed cleanly
// on open dry land around Davis City & GTA district grid, linked via highway boulevards.
export const ADJACENT_OGW_SECTORS: readonly AdjacentSectorAnchor[] = [
  {
    sectorId: 'ogw_east',
    offsetX: 1950,
    offsetZ: -3950,
    radiusM: 540,
    color: '#0ea5e9',
    defaultCity: {
      id: 'sacramento_us',
      name: 'Sacramento Downtown',
      country: 'United States',
      region: 'Americas',
      lat: 38.5816,
      lon: -121.4944,
      color: '#0ea5e9',
      sectorId: 'ogw_east',
      worldX: 1950,
      worldZ: -3950,
    },
  },
  {
    sectorId: 'ogw_nw',
    offsetX: -3650,
    offsetZ: -3450,
    radiusM: 540,
    color: '#2563eb',
    defaultCity: {
      id: 'nyc_us',
      name: 'New York Midtown',
      country: 'United States',
      region: 'Americas',
      lat: 40.7549,
      lon: -73.984,
      color: '#2563eb',
      sectorId: 'ogw_nw',
      worldX: -3650,
      worldZ: -3450,
    },
  },
  {
    sectorId: 'ogw_global',
    offsetX: 2450,
    offsetZ: 3950,
    radiusM: 540,
    color: '#f59e0b',
    defaultCity: {
      id: 'lagos_ng',
      name: 'Lagos Victoria Island',
      country: 'Nigeria',
      region: 'Africa',
      lat: 6.4281,
      lon: 3.4219,
      color: '#f59e0b',
      sectorId: 'ogw_global',
      worldX: 2450,
      worldZ: 3950,
    },
  },
  {
    sectorId: 'ogw_sw',
    offsetX: -2050,
    offsetZ: 3950,
    radiusM: 540,
    color: '#d97706',
    defaultCity: {
      id: 'abuja_ng',
      name: 'Abuja Central',
      country: 'Nigeria',
      region: 'Africa',
      lat: 9.0765,
      lon: 7.3986,
      color: '#d97706',
      sectorId: 'ogw_sw',
      worldX: -2050,
      worldZ: 3950,
    },
  },
  {
    sectorId: 'ogw_north',
    offsetX: 180,
    offsetZ: -4350,
    radiusM: 540,
    color: '#8b5cf6',
    defaultCity: {
      id: 'paris_fr',
      name: 'Paris Central',
      country: 'France',
      region: 'Europe',
      lat: 48.8566,
      lon: 2.3522,
      color: '#8b5cf6',
      sectorId: 'ogw_north',
      worldX: 180,
      worldZ: -4350,
    },
  },
  {
    sectorId: 'ogw_south',
    offsetX: 180,
    offsetZ: 4350,
    radiusM: 540,
    color: '#ec4899',
    defaultCity: {
      id: 'tokyo_jp',
      name: 'Tokyo Shinjuku',
      country: 'Japan',
      region: 'Asia',
      lat: 35.6895,
      lon: 139.6917,
      color: '#ec4899',
      sectorId: 'ogw_south',
      worldX: 180,
      worldZ: 4350,
    },
  },
  {
    sectorId: 'ogw_ne',
    offsetX: -1850,
    offsetZ: -3950,
    radiusM: 540,
    color: '#10b981',
    defaultCity: {
      id: 'london_uk',
      name: 'London Westminster',
      country: 'United Kingdom',
      region: 'Europe',
      lat: 51.5072,
      lon: -0.1276,
      color: '#10b981',
      sectorId: 'ogw_ne',
      worldX: -1850,
      worldZ: -3950,
    },
  },
];

// Comprehensive curated catalog of real-world cities across every continent;
// paired with live OpenStreetMap Nominatim global search for all cities on Earth.
export const WORLD_CITY_DIRECTORY: readonly OpenGeoWorldCityEntry[] = [
  ...ADJACENT_OGW_SECTORS.map((s) => s.defaultCity),
  // Africa
  { id: 'ikeja_ng', name: 'Lagos Mainland', country: 'Nigeria', region: 'Africa', lat: 6.6018, lon: 3.3515, color: '#f59e0b' },
  { id: 'lekki_ng', name: 'Lekki Phase 1', country: 'Nigeria', region: 'Africa', lat: 6.4474, lon: 3.4723, color: '#f59e0b' },
  { id: 'port_harcourt_ng', name: 'Port Harcourt', country: 'Nigeria', region: 'Africa', lat: 4.8156, lon: 7.0498, color: '#f59e0b' },
  { id: 'ibadan_ng', name: 'Ibadan', country: 'Nigeria', region: 'Africa', lat: 7.3775, lon: 3.947, color: '#f59e0b' },
  { id: 'kano_ng', name: 'Kano', country: 'Nigeria', region: 'Africa', lat: 12.0022, lon: 8.592, color: '#f59e0b' },
  { id: 'accra_gh', name: 'Accra', country: 'Ghana', region: 'Africa', lat: 5.6037, lon: -0.187, color: '#f59e0b' },
  { id: 'nairobi_ke', name: 'Nairobi', country: 'Kenya', region: 'Africa', lat: -1.2864, lon: 36.8172, color: '#f59e0b' },
  { id: 'cairo_eg', name: 'Cairo', country: 'Egypt', region: 'Africa', lat: 30.0444, lon: 31.2357, color: '#f59e0b' },
  { id: 'casablanca_ma', name: 'Casablanca', country: 'Morocco', region: 'Africa', lat: 33.5731, lon: -7.5898, color: '#f59e0b' },
  { id: 'marrakech_ma', name: 'Marrakech', country: 'Morocco', region: 'Africa', lat: 31.6295, lon: -7.9811, color: '#f59e0b' },
  { id: 'johannesburg_za', name: 'Johannesburg', country: 'South Africa', region: 'Africa', lat: -26.2041, lon: 28.0473, color: '#f59e0b' },
  { id: 'capetown_za', name: 'Cape Town', country: 'South Africa', region: 'Africa', lat: -33.9249, lon: 18.4241, color: '#f59e0b' },
  { id: 'addis_et', name: 'Addis Ababa', country: 'Ethiopia', region: 'Africa', lat: 9.03, lon: 38.74, color: '#f59e0b' },
  { id: 'dakar_sn', name: 'Dakar', country: 'Senegal', region: 'Africa', lat: 14.7167, lon: -17.4677, color: '#f59e0b' },
  { id: 'abidjan_ci', name: 'Abidjan', country: 'Ivory Coast', region: 'Africa', lat: 5.36, lon: -4.0083, color: '#f59e0b' },
  { id: 'kigali_rw', name: 'Kigali', country: 'Rwanda', region: 'Africa', lat: -1.9441, lon: 30.0619, color: '#f59e0b' },
  { id: 'tunis_tn', name: 'Tunis', country: 'Tunisia', region: 'Africa', lat: 36.8065, lon: 10.1815, color: '#f59e0b' },
  { id: 'algiers_dz', name: 'Algiers', country: 'Algeria', region: 'Africa', lat: 36.7538, lon: 3.0588, color: '#f59e0b' },
  // North & South America
  { id: 'los_angeles_us', name: 'Los Angeles Downtown', country: 'United States', region: 'Americas', lat: 34.0522, lon: -118.2437, color: '#2563eb' },
  { id: 'san_francisco_us', name: 'San Francisco Market St', country: 'United States', region: 'Americas', lat: 37.7897, lon: -122.4014, color: '#2563eb' },
  { id: 'chicago_us', name: 'Chicago Loop', country: 'United States', region: 'Americas', lat: 41.8781, lon: -87.6298, color: '#2563eb' },
  { id: 'miami_us', name: 'Miami Brickell', country: 'United States', region: 'Americas', lat: 25.7617, lon: -80.1918, color: '#2563eb' },
  { id: 'las_vegas_us', name: 'Las Vegas Strip', country: 'United States', region: 'Americas', lat: 36.1147, lon: -115.1728, color: '#2563eb' },
  { id: 'houston_us', name: 'Houston Downtown', country: 'United States', region: 'Americas', lat: 29.7604, lon: -95.3698, color: '#2563eb' },
  { id: 'dallas_us', name: 'Dallas Downtown', country: 'United States', region: 'Americas', lat: 32.7767, lon: -96.797, color: '#2563eb' },
  { id: 'seattle_us', name: 'Seattle Downtown', country: 'United States', region: 'Americas', lat: 47.6062, lon: -122.3321, color: '#2563eb' },
  { id: 'boston_us', name: 'Boston Back Bay', country: 'United States', region: 'Americas', lat: 42.3505, lon: -71.0765, color: '#2563eb' },
  { id: 'atlanta_us', name: 'Atlanta Midtown', country: 'United States', region: 'Americas', lat: 33.7838, lon: -84.3831, color: '#2563eb' },
  { id: 'washington_us', name: 'Washington D.C.', country: 'United States', region: 'Americas', lat: 38.8977, lon: -77.0365, color: '#2563eb' },
  { id: 'toronto_ca', name: 'Toronto Downtown', country: 'Canada', region: 'Americas', lat: 43.6532, lon: -79.3832, color: '#2563eb' },
  { id: 'vancouver_ca', name: 'Vancouver', country: 'Canada', region: 'Americas', lat: 49.2827, lon: -123.1207, color: '#2563eb' },
  { id: 'montreal_ca', name: 'Montreal', country: 'Canada', region: 'Americas', lat: 45.5017, lon: -73.5673, color: '#2563eb' },
  { id: 'mexico_city_mx', name: 'Mexico City', country: 'Mexico', region: 'Americas', lat: 19.4326, lon: -99.1332, color: '#2563eb' },
  { id: 'bogota_co', name: 'Bogota', country: 'Colombia', region: 'Americas', lat: 4.711, lon: -74.0721, color: '#2563eb' },
  { id: 'sao_paulo_br', name: 'Sao Paulo', country: 'Brazil', region: 'Americas', lat: -23.5505, lon: -46.6333, color: '#2563eb' },
  { id: 'rio_br', name: 'Rio de Janeiro', country: 'Brazil', region: 'Americas', lat: -22.9068, lon: -43.1729, color: '#2563eb' },
  { id: 'buenos_aires_ar', name: 'Buenos Aires', country: 'Argentina', region: 'Americas', lat: -34.6037, lon: -58.3816, color: '#2563eb' },
  { id: 'santiago_cl', name: 'Santiago', country: 'Chile', region: 'Americas', lat: -33.4489, lon: -70.6693, color: '#2563eb' },
  { id: 'lima_pe', name: 'Lima', country: 'Peru', region: 'Americas', lat: -12.0464, lon: -77.0428, color: '#2563eb' },
  // Europe
  { id: 'madrid_es', name: 'Madrid', country: 'Spain', region: 'Europe', lat: 40.4168, lon: -3.7038, color: '#10b981' },
  { id: 'barcelona_es', name: 'Barcelona', country: 'Spain', region: 'Europe', lat: 41.3874, lon: 2.1686, color: '#10b981' },
  { id: 'rome_it', name: 'Rome', country: 'Italy', region: 'Europe', lat: 41.9028, lon: 12.4964, color: '#10b981' },
  { id: 'milan_it', name: 'Milan', country: 'Italy', region: 'Europe', lat: 45.4642, lon: 9.19, color: '#10b981' },
  { id: 'berlin_de', name: 'Berlin Mitte', country: 'Germany', region: 'Europe', lat: 52.52, lon: 13.405, color: '#10b981' },
  { id: 'munich_de', name: 'Munich', country: 'Germany', region: 'Europe', lat: 48.1351, lon: 11.582, color: '#10b981' },
  { id: 'frankfurt_de', name: 'Frankfurt', country: 'Germany', region: 'Europe', lat: 50.1109, lon: 8.6821, color: '#10b981' },
  { id: 'amsterdam_nl', name: 'Amsterdam', country: 'Netherlands', region: 'Europe', lat: 52.3676, lon: 4.9041, color: '#10b981' },
  { id: 'brussels_be', name: 'Brussels', country: 'Belgium', region: 'Europe', lat: 50.8503, lon: 4.3517, color: '#10b981' },
  { id: 'vienna_at', name: 'Vienna', country: 'Austria', region: 'Europe', lat: 48.2082, lon: 16.3738, color: '#10b981' },
  { id: 'zurich_ch', name: 'Zurich', country: 'Switzerland', region: 'Europe', lat: 47.3769, lon: 8.5417, color: '#10b981' },
  { id: 'lisbon_pt', name: 'Lisbon', country: 'Portugal', region: 'Europe', lat: 38.7223, lon: -9.1393, color: '#10b981' },
  { id: 'prague_cz', name: 'Prague', country: 'Czechia', region: 'Europe', lat: 50.0755, lon: 14.4378, color: '#10b981' },
  { id: 'warsaw_pl', name: 'Warsaw', country: 'Poland', region: 'Europe', lat: 52.2297, lon: 21.0122, color: '#10b981' },
  { id: 'stockholm_se', name: 'Stockholm', country: 'Sweden', region: 'Europe', lat: 59.3293, lon: 18.0686, color: '#10b981' },
  { id: 'oslo_no', name: 'Oslo', country: 'Norway', region: 'Europe', lat: 59.9139, lon: 10.7522, color: '#10b981' },
  { id: 'copenhagen_dk', name: 'Copenhagen', country: 'Denmark', region: 'Europe', lat: 55.6761, lon: 12.5683, color: '#10b981' },
  { id: 'athens_gr', name: 'Athens', country: 'Greece', region: 'Europe', lat: 37.9838, lon: 23.7275, color: '#10b981' },
  { id: 'istanbul_tr', name: 'Istanbul', country: 'Turkey', region: 'Europe', lat: 41.0082, lon: 28.9784, color: '#10b981' },
  { id: 'manchester_uk', name: 'Manchester', country: 'United Kingdom', region: 'Europe', lat: 53.4808, lon: -2.2426, color: '#10b981' },
  { id: 'lyon_fr', name: 'Lyon', country: 'France', region: 'Europe', lat: 45.764, lon: 4.8357, color: '#10b981' },
  { id: 'moscow_ru', name: 'Moscow', country: 'Russia', region: 'Europe', lat: 55.7558, lon: 37.6173, color: '#10b981' },
  // Asia & Middle East
  { id: 'dubai_ae', name: 'Dubai Downtown', country: 'UAE', region: 'Asia', lat: 25.1972, lon: 55.2744, color: '#ec4899' },
  { id: 'abu_dhabi_ae', name: 'Abu Dhabi', country: 'UAE', region: 'Asia', lat: 24.4539, lon: 54.3773, color: '#ec4899' },
  { id: 'riyadh_sa', name: 'Riyadh', country: 'Saudi Arabia', region: 'Asia', lat: 24.7136, lon: 46.6753, color: '#ec4899' },
  { id: 'doha_qa', name: 'Doha', country: 'Qatar', region: 'Asia', lat: 25.2854, lon: 51.531, color: '#ec4899' },
  { id: 'mumbai_in', name: 'Mumbai', country: 'India', region: 'Asia', lat: 19.076, lon: 72.8777, color: '#ec4899' },
  { id: 'delhi_in', name: 'New Delhi', country: 'India', region: 'Asia', lat: 28.6139, lon: 77.209, color: '#ec4899' },
  { id: 'bengaluru_in', name: 'Bengaluru', country: 'India', region: 'Asia', lat: 12.9716, lon: 77.5946, color: '#ec4899' },
  { id: 'karachi_pk', name: 'Karachi', country: 'Pakistan', region: 'Asia', lat: 24.8607, lon: 67.0011, color: '#ec4899' },
  { id: 'lahore_pk', name: 'Lahore', country: 'Pakistan', region: 'Asia', lat: 31.5204, lon: 74.3587, color: '#ec4899' },
  { id: 'dhaka_bd', name: 'Dhaka', country: 'Bangladesh', region: 'Asia', lat: 23.8103, lon: 90.4125, color: '#ec4899' },
  { id: 'bangkok_th', name: 'Bangkok', country: 'Thailand', region: 'Asia', lat: 13.7563, lon: 100.5018, color: '#ec4899' },
  { id: 'singapore_sg', name: 'Singapore', country: 'Singapore', region: 'Asia', lat: 1.3521, lon: 103.8198, color: '#ec4899' },
  { id: 'kuala_lumpur_my', name: 'Kuala Lumpur', country: 'Malaysia', region: 'Asia', lat: 3.139, lon: 101.6869, color: '#ec4899' },
  { id: 'jakarta_id', name: 'Jakarta', country: 'Indonesia', region: 'Asia', lat: -6.2088, lon: 106.8456, color: '#ec4899' },
  { id: 'manila_ph', name: 'Manila', country: 'Philippines', region: 'Asia', lat: 14.5995, lon: 120.9842, color: '#ec4899' },
  { id: 'ho_chi_minh_vn', name: 'Ho Chi Minh City', country: 'Vietnam', region: 'Asia', lat: 10.8231, lon: 106.6297, color: '#ec4899' },
  { id: 'osaka_jp', name: 'Osaka', country: 'Japan', region: 'Asia', lat: 34.6937, lon: 135.5023, color: '#ec4899' },
  { id: 'seoul_kr', name: 'Seoul Gangnam', country: 'South Korea', region: 'Asia', lat: 37.5172, lon: 127.0473, color: '#ec4899' },
  { id: 'shanghai_cn', name: 'Shanghai Pudong', country: 'China', region: 'Asia', lat: 31.2304, lon: 121.4737, color: '#ec4899' },
  { id: 'beijing_cn', name: 'Beijing', country: 'China', region: 'Asia', lat: 39.9042, lon: 116.4074, color: '#ec4899' },
  { id: 'hong_kong_hk', name: 'Hong Kong Central', country: 'Hong Kong', region: 'Asia', lat: 22.2819, lon: 114.1583, color: '#ec4899' },
  { id: 'taipei_tw', name: 'Taipei', country: 'Taiwan', region: 'Asia', lat: 25.033, lon: 121.5654, color: '#ec4899' },
  // Oceania
  { id: 'sydney_au', name: 'Sydney CBD', country: 'Australia', region: 'Oceania', lat: -33.8688, lon: 151.2093, color: '#06b6d4' },
  { id: 'melbourne_au', name: 'Melbourne', country: 'Australia', region: 'Oceania', lat: -37.8136, lon: 144.9631, color: '#06b6d4' },
  { id: 'brisbane_au', name: 'Brisbane', country: 'Australia', region: 'Oceania', lat: -27.4698, lon: 153.0251, color: '#06b6d4' },
  { id: 'auckland_nz', name: 'Auckland', country: 'New Zealand', region: 'Oceania', lat: -36.8485, lon: 174.7633, color: '#06b6d4' },
];

// ============================================================================
// OPENFREEMAP + CARTO MVT TILE SOURCE PROBE
// ============================================================================

const OFM_TILEJSON = 'https://tiles.openfreemap.org/planet';
const CARTO_TILES =
  'https://tiles.basemaps.cartocdn.com/vectortiles/carto.streets/v1/{z}/{x}/{y}.mvt';
const MVT_ZOOM = 14;

let tileTemplatePromise: Promise<string> | null = null;
const memoryTileCache = new Map<string, ArrayBuffer | null>();

async function resolveTileUrlTemplate(): Promise<string> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return CARTO_TILES;
  }
  if (!tileTemplatePromise) {
    tileTemplatePromise = fetch(OFM_TILEJSON, { signal: AbortSignal.timeout(3500) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((tj: { tiles?: string[] }) => {
        if (tj?.tiles?.[0]) return tj.tiles[0];
        return CARTO_TILES;
      })
      .catch(() => CARTO_TILES);
  }
  return tileTemplatePromise;
}

// ============================================================================
// MVT PROTOBUF DECODER (PORTED DIRECTLY FROM OPENGEOWORLD vectortiles.js)
// ============================================================================

function pbfReader(buf: ArrayBuffer | Uint8Array) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let pos = 0;
  const varint = (): number => {
    let v = 0;
    let mul = 1;
    let byte = 0;
    do {
      byte = b[pos++];
      v += (byte & 0x7f) * mul;
      mul *= 128;
    } while (byte & 0x80 && pos < b.length);
    return v;
  };
  return {
    get pos() {
      return pos;
    },
    end: b.length,
    varint,
    skip(wire: number) {
      if (wire === 0) varint();
      else if (wire === 1) pos += 8;
      else if (wire === 2) pos += varint();
      else if (wire === 5) pos += 4;
      else pos = b.length;
    },
    bytes(): Uint8Array {
      const n = varint();
      const s = b.subarray(pos, pos + n);
      pos += n;
      return s;
    },
    fixed32f(): number {
      const v = new DataView(b.buffer, b.byteOffset + pos, 4).getFloat32(0, true);
      pos += 4;
      return v;
    },
    fixed64f(): number {
      const v = new DataView(b.buffer, b.byteOffset + pos, 8).getFloat64(0, true);
      pos += 8;
      return v;
    },
  };
}

const utf8Decoder = new TextDecoder();
const zigzag = (n: number): number => (n % 2 ? -(n + 1) / 2 : n / 2);

type MvtPropVal = string | number | boolean | null;

function readMvtValue(bytes: Uint8Array): MvtPropVal {
  const r = pbfReader(bytes);
  let v: MvtPropVal = null;
  while (r.pos < r.end) {
    const tag = r.varint();
    const f = tag >> 3;
    const w = tag & 7;
    if (f === 1) v = utf8Decoder.decode(r.bytes());
    else if (f === 2) v = r.fixed32f();
    else if (f === 3) v = r.fixed64f();
    else if (f === 4 || f === 5) v = r.varint();
    else if (f === 6) v = zigzag(r.varint());
    else if (f === 7) v = Boolean(r.varint());
    else r.skip(w);
  }
  return v;
}

function readPacked(bytes: Uint8Array): number[] {
  const r = pbfReader(bytes);
  const out: number[] = [];
  while (r.pos < r.end) out.push(r.varint());
  return out;
}

function decodeMvtGeometry(cmds: number[]): Vec2Tuple[][] {
  const lines: Vec2Tuple[][] = [];
  let x = 0;
  let y = 0;
  let line: Vec2Tuple[] | null = null;
  for (let i = 0; i < cmds.length; ) {
    const c = cmds[i++];
    const id = c & 7;
    const count = c >> 3;
    if (id === 1 || id === 2) {
      for (let k = 0; k < count; k++) {
        x += zigzag(cmds[i++]);
        y += zigzag(cmds[i++]);
        if (id === 1) {
          line = [];
          lines.push(line);
        }
        line?.push([x, y]);
      }
    }
  }
  return lines;
}

interface MvtFeature {
  type: number;
  props: Record<string, MvtPropVal>;
  geom: Vec2Tuple[][];
}

interface MvtLayer {
  extent: number;
  features: MvtFeature[];
}

function decodeMvtTile(buf: ArrayBuffer, wanted: ReadonlySet<string>): Record<string, MvtLayer> {
  const layers: Record<string, MvtLayer> = {};
  const r = pbfReader(buf);
  while (r.pos < r.end) {
    const tag = r.varint();
    if (tag >> 3 !== 3) {
      r.skip(tag & 7);
      continue;
    }
    const lb = r.bytes();
    const lr = pbfReader(lb);
    let name = '';
    let extent = 4096;
    const keys: string[] = [];
    const values: MvtPropVal[] = [];
    const raw: Uint8Array[] = [];
    while (lr.pos < lr.end) {
      const t = lr.varint();
      const f = t >> 3;
      if (f === 1) name = utf8Decoder.decode(lr.bytes());
      else if (f === 2) raw.push(lr.bytes());
      else if (f === 3) keys.push(utf8Decoder.decode(lr.bytes()));
      else if (f === 4) values.push(readMvtValue(lr.bytes()));
      else if (f === 5) extent = lr.varint();
      else lr.skip(t & 7);
    }
    if (!wanted.has(name)) continue;

    const features: MvtFeature[] = [];
    for (let fi = 0; fi < raw.length; fi++) {
      const fb = raw[fi];
      const fr = pbfReader(fb);
      let type = 0;
      let tags: number[] = [];
      let geometry: number[] = [];
      while (fr.pos < fr.end) {
        const t = fr.varint();
        const f = t >> 3;
        if (f === 2) tags = readPacked(fr.bytes());
        else if (f === 3) type = fr.varint();
        else if (f === 4) geometry = readPacked(fr.bytes());
        else fr.skip(t & 7);
      }
      const props: Record<string, MvtPropVal> = {};
      for (let i = 0; i + 1 < tags.length; i += 2) {
        const key = keys[tags[i]];
        if (key !== undefined) props[key] = values[tags[i + 1]];
      }
      features.push({ type, props, geom: decodeMvtGeometry(geometry) });
    }
    layers[name] = { extent, features };
  }
  return layers;
}

function mvtPolygons(rings: Vec2Tuple[][]): Array<{ outer: Vec2Tuple[]; holes: Vec2Tuple[][] }> {
  const out: Array<{ outer: Vec2Tuple[]; holes: Vec2Tuple[][] }> = [];
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    if (r.length < 3) continue;
    const a = polyArea(r);
    if (a > 0) out.push({ outer: r, holes: [] });
    else if (a < 0 && out.length > 0) out[out.length - 1].holes.push(r);
  }
  return out;
}

function clipRingRect(ring: Vec2Tuple[], E: number): Vec2Tuple[] {
  let out: Vec2Tuple[] = ring.map((p) => [p[0], p[1]]);
  const planes: Array<[0 | 1, number, number]> = [
    [0, 0, 1],
    [0, E, -1],
    [1, 0, 1],
    [1, E, -1],
  ];
  for (let pi = 0; pi < planes.length; pi++) {
    const [ax, v, keep] = planes[pi];
    const inp = out;
    out = [];
    if (!inp.length) break;
    for (let i = 0; i < inp.length; i++) {
      const a = inp[i];
      const b = inp[(i + 1) % inp.length];
      const ina = (a[ax] - v) * keep >= 0;
      const inb = (b[ax] - v) * keep >= 0;
      if (ina) out.push(a);
      if (ina !== inb) {
        const denom = b[ax] - a[ax];
        const t = denom !== 0 ? (v - a[ax]) / denom : 0;
        const p: Vec2Tuple = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
        p[ax] = v;
        out.push(p);
      }
    }
  }
  return out;
}

function dedupeRing(pts: Vec2Tuple[], minStep = 0.08): Vec2Tuple[] {
  const clean: Vec2Tuple[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > minStep) {
      clean.push(p);
    }
  }
  if (clean.length > 1) {
    const first = clean[0];
    const last = clean[clean.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < minStep) {
      clean.pop();
    }
  }
  return clean;
}

function simplifyRing(pts: Vec2Tuple[], minStep = 1.1, maxPts = 32): Vec2Tuple[] {
  let simplified = dedupeRing(pts, minStep);
  if (simplified.length > maxPts) {
    const stride = Math.ceil(simplified.length / maxPts);
    const decimated: Vec2Tuple[] = [];
    for (let i = 0; i < simplified.length; i += stride) {
      decimated.push(simplified[i]);
    }
    simplified = decimated;
  }
  return simplified;
}

async function fetchMvtFromTemplate(
  tpl: string,
  z: number,
  x: number,
  y: number,
  timeoutMs: number,
): Promise<{ status: number; buf: ArrayBuffer | null }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { status: 0, buf: null };
  }
  const url = tpl
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (res.status === 204 || res.status === 404) {
      return { status: res.status, buf: null };
    }
    if (!res.ok) return { status: res.status, buf: null };
    let buf = await res.arrayBuffer();
    const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
    if (head[0] === 0x1f && head[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
      buf = await new Response(
        new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')),
      ).arrayBuffer();
    }
    return { status: res.status, buf };
  } catch {
    return { status: 0, buf: null };
  }
}

async function fetchTileBytes(z: number, x: number, y: number): Promise<ArrayBuffer | null> {
  const key = `${z}/${x}/${y}`;
  if (memoryTileCache.has(key)) {
    return memoryTileCache.get(key) ?? null;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return null;
  }

  const tpl = await resolveTileUrlTemplate();
  const primary = await fetchMvtFromTemplate(tpl, z, x, y, 3800);
  if (primary.buf) {
    memoryTileCache.set(key, primary.buf);
    return primary.buf;
  }

  if (tpl !== CARTO_TILES) {
    const backup = await fetchMvtFromTemplate(CARTO_TILES, z, x, y, 3800);
    if (backup.buf) {
      memoryTileCache.set(key, backup.buf);
      return backup.buf;
    }
  }

  if (primary.status === 204 || primary.status === 404) {
    memoryTileCache.set(key, null);
  }
  return null;
}

function populateDeterministicCityFallback(options: {
  cityName: string;
  offsetX: number;
  offsetZ: number;
  radiusM: number;
  seedBase: number;
  buildings: ProjectedBuilding[];
  roads: ProjectedRoad[];
  areas: ProjectedArea[];
  trees: ProjectedTree[];
}): void {
  const { cityName, offsetX, offsetZ, radiusM, seedBase, buildings, roads, areas, trees } = options;
  const span = Math.min(radiusM * 0.85, 420);
  const step = 105;
  let id = seedBase + 500000;

  // Central green park + avenue grid
  const parkRect: Vec2Tuple[] = [
    [offsetX - 75, offsetZ - 75],
    [offsetX + 75, offsetZ - 75],
    [offsetX + 75, offsetZ + 75],
    [offsetX - 75, offsetZ + 75],
  ];
  areas.push({
    k: 'grass',
    o: ensureCCW(parkRect),
    i: [],
    bbox: bboxOf(parkRect),
    n: `${cityName} Central Park`,
  });

  for (let gx = -3; gx <= 3; gx++) {
    const x = offsetX + gx * step;
    const isPrimary = gx === 0 || Math.abs(gx) === 2;
    roads.push({
      id: id++,
      t: isPrimary ? 'primary' : 'residential',
      kind: 'car',
      p: [
        [x, offsetZ - span],
        [x, offsetZ + span],
      ],
      bbox: { minX: x - 6, maxX: x + 6, minZ: offsetZ - span, maxZ: offsetZ + span },
      hw: isPrimary ? 5.2 : 3.6,
      n: gx === 0 ? `${cityName} Boulevard` : `${cityName} Cross St ${gx + 4}`,
      ow: false,
      lanes: isPrimary ? 2 : 1,
      sw: 'yes',
      br: false,
    });
  }

  for (let gz = -3; gz <= 3; gz++) {
    const z = offsetZ + gz * step;
    const isPrimary = gz === 0 || Math.abs(gz) === 2;
    roads.push({
      id: id++,
      t: isPrimary ? 'primary' : 'residential',
      kind: 'car',
      p: [
        [offsetX - span, z],
        [offsetX + span, z],
      ],
      bbox: { minX: offsetX - span, maxX: offsetX + span, minZ: z - 6, maxZ: z + 6 },
      hw: isPrimary ? 5.2 : 3.6,
      n: gz === 0 ? `${cityName} Central Ave` : `${cityName} Ave ${gz + 4}`,
      ow: false,
      lanes: isPrimary ? 2 : 1,
      sw: 'yes',
      br: false,
    });
  }

  for (let bx = -3; bx < 3; bx++) {
    for (let bz = -3; bz < 3; bz++) {
      const cellCx = offsetX + (bx + 0.5) * step;
      const cellCz = offsetZ + (bz + 0.5) * step;
      if (Math.hypot(cellCx - offsetX, cellCz - offsetZ) < 82) {
        trees.push({
          x: cellCx,
          z: cellCz,
          conifer: hash01(id++) < 0.35,
          scale: 0.95,
        });
        continue;
      }
      for (const ox of [-22, 22]) {
        for (const oz of [-22, 22]) {
          const s = hash01(id * 37 + bx * 13 + bz * 29);
          const w = 13 + s * 11;
          const d = 13 + hash01(id * 19 + 3) * 11;
          const bCx = cellCx + ox;
          const bCz = cellCz + oz;
          const outer = ensureCCW([
            [bCx - w, bCz - d],
            [bCx + w, bCz - d],
            [bCx + w, bCz + d],
            [bCx - w, bCz + d],
          ]);
          const nearCore = Math.hypot(bCx - offsetX, bCz - offsetZ) < 210;
          const levels = nearCore ? 4 + Math.floor(s * 9) : 1 + Math.floor(s * 3);
          buildings.push({
            id: id++,
            outer,
            holes: [],
            bbox: bboxOf(outer),
            cx: bCx,
            cz: bCz,
            area: w * d * 4,
            type: nearCore ? 'apartments' : s > 0.5 ? 'commercial' : 'house',
            tagLevels: levels,
          });
        }
      }
    }
  }
}

// ============================================================================
// OPENMAPTILES CLASS -> PROJECTED BUILDINGS / ROADS / AREAS / TREES
// ============================================================================

const OGW_ROAD_WIDTH: Record<string, number> = {
  motorway: 11.2,
  trunk: 10.2,
  primary: 9.4,
  secondary: 8.4,
  tertiary: 7.4,
  minor: 6.2,
  service: 4.2,
  busway: 6.0,
  track: 3.2,
  path: 1.9,
};

const OGW_CAR_CLASSES = new Set([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'minor',
  'busway',
]);

const OGW_TYPE_MAP: Record<string, string> = {
  minor: 'residential',
  path: 'footway',
};

const lon2tileX = (lon: number): number => ((lon + 180) / 360) * 2 ** MVT_ZOOM;
const lat2tileY = (lat: number): number => {
  const rad = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** MVT_ZOOM;
};

export async function streamOpenGeoWorldCity(options: {
  sectorId: string;
  city: Pick<OpenGeoWorldCityEntry, 'id' | 'name' | 'country' | 'lat' | 'lon'>;
  offsetX: number;
  offsetZ: number;
  radiusM?: number;
}): Promise<StreamedOpenGeoWorldSector> {
  const { sectorId, city, offsetX, offsetZ, radiusM = 560 } = options;
  const { lat, lon } = city;
  const dLat = (radiusM * 1.1) / 111320;
  const dLon = dLat / Math.max(0.25, Math.cos((lat * Math.PI) / 180));
  const x0 = Math.floor(lon2tileX(lon - dLon));
  const x1 = Math.floor(lon2tileX(lon + dLon));
  const y0 = Math.floor(lat2tileY(lat + dLat));
  const y1 = Math.floor(lat2tileY(lat - dLat));

  const frame = new GeoFrame(lat, lon);
  const sectorRect: Rect2D = {
    minX: offsetX - radiusM,
    maxX: offsetX + radiusM,
    minZ: offsetZ - radiusM,
    maxZ: offsetZ + radiusM,
  };

  const wantedLayers = new Set(['building', 'transportation', 'water', 'landcover', 'park', 'poi']);
  const jobs: Array<Promise<{ tx: number; ty: number; buf: ArrayBuffer | null }>> = [];

  for (let tx = x0; tx <= x1; tx++) {
    for (let ty = y0; ty <= y1; ty++) {
      jobs.push(fetchTileBytes(MVT_ZOOM, tx, ty).then((buf) => ({ tx, ty, buf })));
    }
  }

  const tileResults = await Promise.all(jobs);
  const buildings: ProjectedBuilding[] = [];
  const roads: ProjectedRoad[] = [];
  const areas: ProjectedArea[] = [];
  const trees: ProjectedTree[] = [];
  const heritagePts: Array<{ x: number; z: number; kind: string }> = [];

  const MAX_BUILDINGS = 850;
  const MAX_ROADS = 460;
  const MAX_AREAS = 200;
  let nextId = Math.abs(Math.round(lat * 10000) * 131 + Math.round(lon * 10000)) % 900000 + 100000;
  let yieldStart = performance.now();
  const maybeYield = async () => {
    if (performance.now() - yieldStart >= 8) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      yieldStart = performance.now();
    }
  };

  for (let ti = 0; ti < tileResults.length; ti++) {
    await maybeYield();
    const { tx, ty, buf } = tileResults[ti];
    if (!buf) continue;
    const layers = decodeMvtTile(buf, wantedLayers);

    const projectLayerPt = (extent: number) => {
      const tileProj = frame.tileProjector(MVT_ZOOM, tx, ty, extent);
      return (px: number, py: number): Vec2Tuple => {
        const [lx, lz] = tileProj(px, py);
        return [offsetX + lx, offsetZ + lz];
      };
    };

    // Heritage / worship / landmark POIs
    const poi = layers.poi;
    if (poi) {
      const toWorld = projectLayerPt(poi.extent);
      for (let fi = 0; fi < poi.features.length; fi++) {
        const f = poi.features[fi];
        const c = String(f.props.class || '');
        if (f.type !== 1 || !/^(place_of_worship|castle|monument)$/.test(c)) continue;
        for (let gi = 0; gi < f.geom.length; gi++) {
          for (let pi = 0; pi < f.geom[gi].length; pi++) {
            const [wx, wz] = toWorld(f.geom[gi][pi][0], f.geom[gi][pi][1]);
            heritagePts.push({ x: wx, z: wz, kind: c === 'place_of_worship' ? 'church' : 'civic' });
          }
        }
      }
    }

    // Buildings (simplified & capped so super-dense skylines like Dubai never stall frame budget)
    const bLayer = layers.building;
    if (bLayer && buildings.length < MAX_BUILDINGS) {
      const toWorld = projectLayerPt(bLayer.extent);
      for (let fi = 0; fi < bLayer.features.length && buildings.length < MAX_BUILDINGS; fi++) {
        if (fi % 80 === 79) await maybeYield();
        const f = bLayer.features[fi];
        if (f.type !== 3 || f.props.hide_3d) continue;
        const rawH = Number(f.props.render_height) || 0;
        const minH = Number(f.props.render_min_height) || 0;
        const h = rawH > minH ? rawH - minH : 0;
        const polys = mvtPolygons(f.geom);

        for (let pi = 0; pi < polys.length && buildings.length < MAX_BUILDINGS; pi++) {
          const clippedOuter = clipRingRect(polys[pi].outer, bLayer.extent);
          if (clippedOuter.length < 3 || Math.abs(polyArea(clippedOuter)) < 1) continue;
          const worldOuter = ensureCCW(
            simplifyRing(clippedOuter.map(([px, py]) => toWorld(px, py)), 1.1, 32),
          );
          if (worldOuter.length < 3) continue;
          const area = Math.abs(polyArea(worldOuter));
          if (area < 12) continue;

          const bbox = bboxOf(worldOuter);
          const cx = (bbox.minX + bbox.maxX) * 0.5;
          const cz = (bbox.minZ + bbox.maxZ) * 0.5;
          if (
            cx < sectorRect.minX ||
            cx > sectorRect.maxX ||
            cz < sectorRect.minZ ||
            cz > sectorRect.maxZ
          ) {
            continue;
          }

          const holes = polys[pi].holes
            .map((hr) => simplifyRing(clipRingRect(hr, bLayer.extent).map(([px, py]) => toWorld(px, py)), 1.2, 24))
            .filter((hr) => hr.length >= 3);

          const colour = typeof f.props.colour === 'string' ? f.props.colour : undefined;
          const bId = nextId++;
          const seed = hash01(bId);
          // Give unmapped residential/commercial footprints rich multi-story OpenGeoWorld variety
          const estimatedLevels = h >= 5.5
            ? Math.max(1, Math.round(h / 3.2))
            : area > 650
              ? 3 + Math.floor(seed * 4)
              : area > 250
                ? 2 + Math.floor(seed * 2)
                : 1 + Math.floor(seed * 1.4);

          buildings.push({
            id: bId,
            outer: worldOuter,
            holes,
            bbox,
            cx,
            cz,
            area,
            type: h >= 18 ? 'apartments' : area > 900 ? 'commercial' : 'yes',
            colour,
            tagLevels: estimatedLevels,
            tagH: h > 5.2 ? h : undefined,
          });
        }
      }
    }

    // Areas (water, landcover wood/grass, parks)
    const addAreas = (layerName: string, mapKind: (pr: Record<string, MvtPropVal>) => string | null) => {
      const L = layers[layerName];
      if (!L || areas.length >= MAX_AREAS) return;
      const toWorld = projectLayerPt(L.extent);
      for (let fi = 0; fi < L.features.length && areas.length < MAX_AREAS; fi++) {
        const f = L.features[fi];
        if (f.type !== 3) continue;
        const kind = mapKind(f.props);
        if (!kind) continue;
        const polys = mvtPolygons(f.geom);
        for (let pi = 0; pi < polys.length && areas.length < MAX_AREAS; pi++) {
          const clipped = clipRingRect(polys[pi].outer, L.extent);
          if (clipped.length < 3 || Math.abs(polyArea(clipped)) < 2) continue;
          const worldOuter = ensureCCW(
            simplifyRing(clipped.map(([px, py]) => toWorld(px, py)), 1.8, 36),
          );
          if (worldOuter.length < 3) continue;
          const bbox = bboxOf(worldOuter);
          const acx = (bbox.minX + bbox.maxX) * 0.5;
          const acz = (bbox.minZ + bbox.maxZ) * 0.5;
          if (
            acx < sectorRect.minX - 60 ||
            acx > sectorRect.maxX + 60 ||
            acz < sectorRect.minZ - 60 ||
            acz > sectorRect.maxZ + 60
          ) {
            continue;
          }
          const holes = polys[pi].holes
            .map((hr) => simplifyRing(clipRingRect(hr, L.extent).map(([px, py]) => toWorld(px, py)), 2.0, 24))
            .filter((hr) => hr.length >= 3);

          areas.push({ k: kind, o: worldOuter, i: holes, bbox });

          if (kind === 'wood' || kind === 'grass') {
            const areaM2 = Math.abs(polyArea(worldOuter));
            const treeGoal = Math.min(8, Math.floor(areaM2 / 1500));
            for (let t = 0; t < treeGoal; t++) {
              const sA = hash01(nextId + t * 31);
              const sB = hash01(nextId + t * 73 + 11);
              const px = bbox.minX + (bbox.maxX - bbox.minX) * (0.2 + sA * 0.6);
              const pz = bbox.minZ + (bbox.maxZ - bbox.minZ) * (0.2 + sB * 0.6);
              if (
                px >= sectorRect.minX &&
                px <= sectorRect.maxX &&
                pz >= sectorRect.minZ &&
                pz <= sectorRect.maxZ
              ) {
                trees.push({
                  x: px,
                  z: pz,
                  conifer: kind === 'wood' && sA < 0.45,
                  scale: 0.88 + sB * 0.42,
                });
              }
            }
          }
        }
      }
    };

    addAreas('water', (pr) => (pr.class === 'swimming_pool' ? null : 'water'));
    addAreas('landcover', (pr) =>
      pr.class === 'wood' ? 'wood' : pr.class === 'grass' ? 'grass' : pr.subclass === 'scrub' ? 'grass' : null,
    );
    addAreas('park', () => 'grass');

    // Transportation (roads, paths)
    const T = layers.transportation;
    if (T && roads.length < MAX_ROADS) {
      const toWorld = projectLayerPt(T.extent);
      for (let fi = 0; fi < T.features.length && roads.length < MAX_ROADS; fi++) {
        if (fi % 100 === 99) await maybeYield();
        const f = T.features[fi];
        if (f.type !== 2) continue;
        const pr = f.props;
        const cls = String(pr.class || '');
        const sub = String(pr.subclass || '');
        if (cls === 'rail' || cls === 'transit' || pr.brunnel === 'tunnel' || pr.indoor) continue;
        const baseW = OGW_ROAD_WIDTH[cls];
        if (!baseW) continue;
        if (sub === 'steps' || sub === 'platform') continue;

        const isCar = OGW_CAR_CLASSES.has(cls);
        const mappedType = OGW_TYPE_MAP[cls] || (sub === 'pedestrian' ? 'pedestrian' : cls);
        const kind: 'car' | 'service' | 'path' = isCar
          ? 'car'
          : cls === 'service'
            ? 'service'
            : 'path';
        const roadName = typeof pr.name === 'string' && pr.name ? pr.name : `${city.name} St`;

        for (let gi = 0; gi < f.geom.length && roads.length < MAX_ROADS; gi++) {
          const line = f.geom[gi];
          if (line.length < 2) continue;
          const worldPts = line.map(([px, py]) => toWorld(px, py));
          const pieces = clipPolyline(worldPts, sectorRect);
          for (let pi = 0; pi < pieces.length && roads.length < MAX_ROADS; pi++) {
            const seg = pieces[pi];
            if (seg.length < 2) continue;
            roads.push({
              id: nextId++,
              t: mappedType,
              kind,
              p: seg,
              bbox: bboxOf(seg),
              hw: baseW * 0.5,
              n: roadName,
              ow: pr.oneway === 1,
              lanes: baseW >= 8 ? 2 : 1,
              sw: /primary|secondary|tertiary|minor/.test(cls) ? 'yes' : 'no',
              br: pr.brunnel === 'bridge',
            });
          }
        }
      }
    }
  }

  // Apply heritage building classification
  if (heritagePts.length > 0 && buildings.length > 0) {
    for (let hi = 0; hi < heritagePts.length; hi++) {
      const hp = heritagePts[hi];
      for (let bi = 0; bi < buildings.length; bi++) {
        const b = buildings[bi];
        if (Math.hypot(b.cx - hp.x, b.cz - hp.z) < 28) {
          b.type = hp.kind;
        }
      }
    }
  }

  // Ensure every selected world city / country always renders rich urban blocks + roads even if offline/coastal
  if (roads.length === 0 && buildings.length === 0) {
    populateDeterministicCityFallback({
      cityName: city.name,
      offsetX,
      offsetZ,
      radiusM,
      seedBase: nextId,
      buildings,
      roads,
      areas,
      trees,
    });
  }

  // Pick a crisp center-most car road for instant spawning when teleporting to this city
  let spawnX = offsetX;
  let spawnZ = offsetZ;
  let spawnYaw = 0;
  let bestDist = Infinity;
  for (let ri = 0; ri < roads.length; ri++) {
    const rd = roads[ri];
    if (rd.kind !== 'car' || rd.p.length < 2) continue;
    const mid = Math.floor(rd.p.length * 0.5);
    const a = rd.p[Math.max(0, mid - 1)];
    const b = rd.p[Math.min(rd.p.length - 1, mid)];
    const d = Math.hypot((a[0] + b[0]) * 0.5 - offsetX, (a[1] + b[1]) * 0.5 - offsetZ);
    if (d < bestDist) {
      bestDist = d;
      spawnX = (a[0] + b[0]) * 0.5;
      spawnZ = (a[1] + b[1]) * 0.5;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      if (Math.hypot(dx, dz) > 0.1) {
        spawnYaw = Math.atan2(-dx, -dz);
      }
    }
  }

  return {
    sectorId,
    cityId: city.id,
    cityName: city.name,
    country: city.country,
    lat,
    lon,
    offsetX,
    offsetZ,
    radiusM,
    rect: sectorRect,
    spawnX,
    spawnZ,
    spawnYaw,
    buildings,
    roads,
    areas,
    trees,
  };
}

// ============================================================================
// NOMINATIM LIVE GLOBAL CITY SEARCH (THOUSANDS OF CITIES WORLDWIDE)
// ============================================================================

export async function searchOpenGeoWorldCities(
  query: string,
  externalSignal?: AbortSignal,
): Promise<OpenGeoWorldCityEntry[]> {
  const trimmed = query.trim();
  if (!trimmed) return [...WORLD_CITY_DIRECTORY];

  const qLower = trimmed.toLowerCase();
  const localMatches = WORLD_CITY_DIRECTORY.filter(
    (c) =>
      c.name.toLowerCase().includes(qLower) ||
      c.country.toLowerCase().includes(qLower) ||
      c.region.toLowerCase().includes(qLower),
  );

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return localMatches;
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=12&q=${encodeURIComponent(trimmed)}`;
    const timeoutSig = AbortSignal.timeout(3500);
    const sig = externalSignal
      ? AbortSignal.any([externalSignal, timeoutSig])
      : timeoutSig;
    const res = await fetch(url, {
      headers: { 'Accept-Language': 'en' },
      signal: sig,
    });
    if (!res.ok) return localMatches;
    const hits = (await res.json()) as Array<{
      place_id?: number;
      lat?: string;
      lon?: string;
      name?: string;
      display_name?: string;
      address?: {
        city?: string;
        town?: string;
        village?: string;
        state?: string;
        country?: string;
      };
    }>;

    const results: OpenGeoWorldCityEntry[] = [];
    const seen = new Set<string>();

    for (const hit of hits) {
      const lat = Number(hit.lat);
      const lon = Number(hit.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const primary =
        hit.name ||
        hit.address?.city ||
        hit.address?.town ||
        hit.address?.village ||
        (hit.display_name ? hit.display_name.split(',')[0] : trimmed);
      const country = hit.address?.country || hit.address?.state || 'World';
      const dedupeKey = `${primary.toLowerCase()}|${country.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      results.push({
        id: `nom_${hit.place_id ?? Math.round(lat * 1000)}_${Math.round(lon * 1000)}`,
        name: primary,
        country,
        region: hit.address?.state || 'World',
        lat,
        lon,
        color: '#38bdf8',
      });
    }

    // Merge local curated matches after any unique Nominatim results
    for (const loc of localMatches) {
      const k = `${loc.name.toLowerCase()}|${loc.country.toLowerCase()}`;
      if (!seen.has(k)) {
        seen.add(k);
        results.push(loc);
      }
    }

    return results.length > 0 ? results : localMatches;
  } catch {
    return localMatches;
  }
}
