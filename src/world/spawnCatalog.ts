import {
  METRO_GP_CIRCUIT,
  SAVED_GARAGE_CONFIG,
  type WorldZoneId,
} from './worldLayout';

export type GameModeId = 'levels' | 'single' | 'online';

export type SpawnDestination =
  | { kind: 'zone'; zoneId: WorldZoneId }
  | { kind: 'coords'; x: number; z: number; areaLabel: string };

export interface SpawnLocationSpec {
  id: string;
  title: string;
  subtitle: string;
  category: 'single' | 'levels' | 'both';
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
}

// Strictly capped at 6 iconic interconnected locations with real 3D WebGL geometry ready at boot
export const SPAWN_LOCATIONS: readonly SpawnLocationSpec[] = [
  {
    id: 'davis_city',
    title: 'CITY',
    subtitle: 'Davis Downtown & Streets',
    category: 'single',
    destination: {
      kind: 'coords',
      x: SAVED_GARAGE_CONFIG.spawnOutside.x,
      z: SAVED_GARAGE_CONFIG.spawnOutside.z,
      areaLabel: 'Davis City · Garage Blvd',
    },
    previewCam: {
      x: -178,
      y: 7.2,
      z: 66,
      tx: -115,
      ty: 4.5,
      tz: -85,
    },
  },
  {
    id: 'city_2_commercial',
    title: 'CITY 2',
    subtitle: 'Westside Commercial Row',
    category: 'single',
    destination: { kind: 'zone', zoneId: 'street_city_buildings_8' },
    previewCam: {
      x: -1132,
      y: 13.5,
      z: 196,
      tx: -1200,
      ty: 8.0,
      tz: 120,
      zoneId: 'street_city_buildings_8',
    },
  },
  {
    id: 'old_highway_cpm',
    title: 'HIGHWAY',
    subtitle: 'Old Highway CPM',
    category: 'both',
    destination: { kind: 'zone', zoneId: 'old_highway_cpm' },
    previewCam: {
      x: -2635,
      y: 16.5,
      z: -165,
      tx: -2750,
      ty: 6.0,
      tz: -260,
      zoneId: 'old_highway_cpm',
    },
  },
  {
    id: 'old_parking_cpm',
    title: 'PARKING',
    subtitle: 'Parking Level CPM',
    category: 'both',
    destination: { kind: 'zone', zoneId: 'old_parking_cpm' },
    previewCam: {
      x: -2635,
      y: 18.0,
      z: 425,
      tx: -2750,
      ty: 6.5,
      tz: 320,
      zoneId: 'old_parking_cpm',
    },
  },
  {
    id: 'metro_gp_speedway',
    title: 'RACING GP',
    subtitle: 'Metro GP Speedway',
    category: 'both',
    destination: {
      kind: 'coords',
      x: METRO_GP_CIRCUIT.centerX,
      z: METRO_GP_CIRCUIT.centerZ + 120,
      areaLabel: 'Metro Grand Prix Speedway',
    },
    previewCam: {
      x: METRO_GP_CIRCUIT.centerX - 115,
      y: 15.0,
      z: METRO_GP_CIRCUIT.centerZ + 215,
      tx: METRO_GP_CIRCUIT.centerX + 35,
      ty: 4.0,
      tz: METRO_GP_CIRCUIT.centerZ - 40,
    },
  },
  {
    id: 'pacific_bay_bridge',
    title: 'BAY BRIDGE',
    subtitle: 'Pacific Expressway to SF',
    category: 'single',
    destination: {
      kind: 'coords',
      x: -7550,
      z: -40,
      areaLabel: 'Pacific Bay Expressway Bridge',
    },
    previewCam: {
      x: -7295,
      y: 22.0,
      z: -14,
      tx: -7620,
      ty: 12.0,
      tz: -40,
    },
  },
];

const PREVIEW_STORAGE_KEY = 'city_online_real_previews_v3';
const previewMap = new Map<string, string>();
const listeners = new Set<() => void>();
let hydrated = false;

function hydrateFromStorage(): void {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(PREVIEW_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.startsWith('data:image/')) {
        previewMap.set(k, v);
      }
    }
  } catch {
    // Ignore storage read errors in restricted WebViews
  }
}

function persistToStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const obj: Record<string, string> = {};
    previewMap.forEach((v, k) => {
      obj[k] = v;
    });
    window.localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore quota limits cleanly
  }
}

export function getStoredStreetPreview(id: string): string | null {
  hydrateFromStorage();
  return previewMap.get(id) ?? null;
}

export function getAllStoredStreetPreviews(): Record<string, string> {
  hydrateFromStorage();
  const out: Record<string, string> = {};
  previewMap.forEach((v, k) => {
    out[k] = v;
  });
  return out;
}

export function setStoredStreetPreview(id: string, dataUrl: string): void {
  hydrateFromStorage();
  if (!dataUrl.startsWith('data:image/')) return;
  previewMap.set(id, dataUrl);
  persistToStorage();
  listeners.forEach((cb) => cb());
}

export function subscribeStreetPreviews(cb: () => void): () => void {
  hydrateFromStorage();
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
