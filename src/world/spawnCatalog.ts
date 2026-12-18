import { SAVED_GARAGE_CONFIG, type WorldZoneId } from './worldLayout';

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

export const SPAWN_LOCATIONS: readonly SpawnLocationSpec[] = [
  {
    id: 'garage_exit',
    title: 'START',
    subtitle: '',
    category: 'single',
    destination: {
      kind: 'coords',
      x: SAVED_GARAGE_CONFIG.spawnOutside.x,
      z: SAVED_GARAGE_CONFIG.spawnOutside.z,
      areaLabel: '',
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
