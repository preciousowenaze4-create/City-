import type { CityId } from '../all_world/mountAllWorld';
import { SAVED_GARAGE_CONFIG, type WorldZoneId } from './worldLayout';

export type GameModeId = 'levels' | 'single' | 'online';

export type SpawnDestination =
  | { kind: 'zone'; zoneId: WorldZoneId; cityId?: CityId }
  | { kind: 'coords'; x: number; z: number; areaLabel: string; cityId?: CityId };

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

export const SPAWN_LOCATIONS: readonly SpawnLocationSpec[] = [
  {
    id: 'garage',
    title: 'Garage',
    subtitle: 'Workshop & Driveway',
    category: 'both',
    destination: {
      kind: 'coords',
      x: SAVED_GARAGE_CONFIG.spawnOutside.x,
      z: SAVED_GARAGE_CONFIG.spawnOutside.z,
      areaLabel: 'Garage',
      cityId: 'garage',
    },
    previewCam: {
      x: -178,
      y: 9.5,
      z: 66,
      tx: -180,
      ty: 2.0,
      tz: 180,
    },
  },
  {
    id: 'nyc',
    title: 'Midtown NYC',
    subtitle: 'Manhattan Avenues',
    category: 'both',
    destination: {
      kind: 'coords',
      x: 0,
      z: 0,
      areaLabel: 'Midtown NYC',
      cityId: 'nyc',
    },
    previewCam: {
      x: -60,
      y: 42,
      z: 110,
      tx: 0,
      ty: 18,
      tz: 0,
    },
  },
  {
    id: 'miami',
    title: 'Miami Beach',
    subtitle: 'Coastal Streets & Palms',
    category: 'both',
    destination: {
      kind: 'coords',
      x: 0,
      z: 0,
      areaLabel: 'Miami Beach',
      cityId: 'miami',
    },
    previewCam: {
      x: -60,
      y: 34,
      z: 95,
      tx: 0,
      ty: 10,
      tz: 0,
    },
  },
  {
    id: 'ocean-drive',
    title: 'Ocean Drive',
    subtitle: 'Art Deco Promenade & Beach',
    category: 'both',
    destination: {
      kind: 'coords',
      x: -18,
      z: 24,
      areaLabel: 'Ocean Drive',
      cityId: 'ocean-drive',
    },
    previewCam: {
      x: 20,
      y: 18,
      z: 70,
      tx: -18,
      ty: 6,
      tz: -10,
    },
  },
];

const PREVIEW_STORAGE_KEY = 'garage_drive_previews_v1';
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
