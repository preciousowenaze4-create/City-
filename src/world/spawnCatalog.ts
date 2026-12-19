import type { CityId } from '../all_world/mountAllWorld';
import { SAVED_GARAGE_CONFIG, type WorldZoneId } from './worldLayout';

export type GameModeId = 'levels' | 'single' | 'online';

export type SpawnDestination =
  | { kind: 'zone'; zoneId: WorldZoneId; cityId?: CityId; areaLabel?: string }
  | {
      kind: 'coords';
      x: number;
      z: number;
      yaw?: number;
      areaLabel: string;
      cityId?: CityId;
    };

export interface SpawnLocationSpec {
  id: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  category: 'single' | 'levels' | 'both';
  /** Pre-captured real in-engine 3D screenshot of this exact spot/building. */
  previewImage: string;
  destination: SpawnDestination;
  previewCam: {
    x: number;
    y: number;
    z: number;
    tx: number;
    ty: number;
    tz: number;
    fov?: number;
    zoneId?: WorldZoneId;
  };
}

export interface ModeCardPreviewSpec {
  id: GameModeId;
  previewImage: string;
  cityId: CityId;
  previewCam: {
    x: number;
    y: number;
    z: number;
    tx: number;
    ty: number;
    tz: number;
    fov?: number;
  };
}

export interface LevelChallengeSpec {
  id: string;
  index: number;
  title: string;
  objective: string;
  spawnId: string;
  previewImage: string;
  destination: SpawnDestination;
}

/**
 * Real in-engine 3D shots of distinct iconic locations for the 3-card
 * SELECT GAME MODE screen (never reused reference screenshots or fake SVGs).
 */
export const MODE_CARD_PREVIEWS: Record<GameModeId, ModeCardPreviewSpec> = {
  levels: {
    id: 'levels',
    previewImage: '/assets/previews/mode_levels.jpg',
    cityId: 'garage',
    previewCam: {
      x: -162,
      y: 6.5,
      z: 92,
      tx: -182,
      ty: 4.5,
      tz: 178,
      fov: 50,
    },
  },
  single: {
    id: 'single',
    previewImage: '/assets/previews/mode_single.jpg',
    cityId: 'nyc',
    previewCam: {
      x: 478,
      y: 8.5,
      z: 315,
      tx: 693,
      ty: 135,
      tz: 370,
      fov: 54,
    },
  },
  online: {
    id: 'online',
    previewImage: '/assets/previews/mode_online.jpg',
    cityId: 'ocean-drive',
    previewCam: {
      x: 10,
      y: 8.5,
      z: 56,
      tx: -24,
      ty: 7.5,
      tz: -18,
      fov: 50,
    },
  },
};

export const SPAWN_LOCATIONS: readonly SpawnLocationSpec[] = [
  {
    id: 'nyc',
    title: 'Midtown NYC',
    shortTitle: 'CITY',
    subtitle: 'West 42nd St · Bank of America Tower',
    category: 'both',
    previewImage: '/assets/previews/spawn_nyc.jpg',
    destination: {
      kind: 'coords',
      x: 6.3,
      z: 50.9,
      yaw: -2.072,
      areaLabel: 'Midtown NYC',
      cityId: 'nyc',
    },
    previewCam: {
      x: 6.3,
      y: 12,
      z: 50.9,
      tx: 182,
      ty: 128,
      tz: 105,
      fov: 58,
    },
  },
  {
    id: 'garage',
    title: 'Garage',
    shortTitle: 'GARAGE',
    subtitle: 'Workshop & Driveway',
    category: 'both',
    previewImage: '/assets/previews/spawn_garage.jpg',
    destination: {
      kind: 'coords',
      x: SAVED_GARAGE_CONFIG.spawnOutside.x,
      z: SAVED_GARAGE_CONFIG.spawnOutside.z,
      yaw: 0,
      areaLabel: 'Garage',
      cityId: 'garage',
    },
    previewCam: {
      x: -172,
      y: 8.5,
      z: 96,
      tx: -181,
      ty: 4.5,
      tz: 178,
      fov: 52,
    },
  },
  {
    id: 'ocean-drive',
    title: 'Ocean Drive',
    shortTitle: 'OCEAN DR',
    subtitle: 'Art Deco Hotels & Promenade',
    category: 'both',
    previewImage: '/assets/previews/spawn_ocean-drive.jpg',
    destination: {
      kind: 'coords',
      x: -18,
      z: 24,
      yaw: 0,
      areaLabel: 'Ocean Drive',
      cityId: 'ocean-drive',
    },
    previewCam: {
      x: 6,
      y: 7.5,
      z: 48,
      tx: -26,
      ty: 7.5,
      tz: -22,
      fov: 54,
    },
  },
  {
    id: 'vanderbilt',
    title: 'One Vanderbilt',
    shortTitle: 'VANDERBILT',
    subtitle: 'East 42nd St · 400m Spire',
    category: 'both',
    previewImage: '/assets/previews/spawn_vanderbilt.jpg',
    destination: {
      kind: 'coords',
      x: 513.1,
      z: 332.2,
      yaw: -2.074,
      areaLabel: 'One Vanderbilt',
      cityId: 'nyc',
    },
    previewCam: {
      x: 513.1,
      y: 12,
      z: 332.2,
      tx: 693,
      ty: 148,
      tz: 370,
      fov: 58,
    },
  },
  {
    id: 'miami',
    title: 'Miami Beach',
    shortTitle: 'MIAMI',
    subtitle: 'Collins Ave & South Beach',
    category: 'both',
    previewImage: '/assets/previews/spawn_miami.jpg',
    destination: {
      kind: 'coords',
      x: 666.6,
      z: -157.8,
      yaw: 2.948,
      areaLabel: 'Miami Beach',
      cityId: 'miami',
    },
    previewCam: {
      x: 666.6,
      y: 11,
      z: -157.8,
      tx: 718,
      ty: 30,
      tz: -22,
      fov: 54,
    },
  },
  {
    id: 'rock-plaza',
    title: 'Rockefeller Plaza',
    shortTitle: 'ROCK PLAZA',
    subtitle: 'West 49th St · 30 Rock',
    category: 'both',
    previewImage: '/assets/previews/spawn_rock-plaza.jpg',
    destination: {
      kind: 'coords',
      x: 435.0,
      z: -355.3,
      yaw: -2.078,
      areaLabel: 'Rockefeller Plaza',
      cityId: 'nyc',
    },
    previewCam: {
      x: 435.0,
      y: 12,
      z: -355.3,
      tx: 620,
      ty: 108,
      tz: -297,
      fov: 56,
    },
  },
  {
    id: 'the-torch',
    title: 'The Torch',
    shortTitle: 'THE TORCH',
    subtitle: 'West 46th St · 325m Tower',
    category: 'both',
    previewImage: '/assets/previews/spawn_the-torch.jpg',
    destination: {
      kind: 'coords',
      x: -240.2,
      z: -457.8,
      yaw: -2.079,
      areaLabel: 'The Torch',
      cityId: 'nyc',
    },
    previewCam: {
      x: -240.2,
      y: 12,
      z: -457.8,
      tx: -102,
      ty: 118,
      tz: -329,
      fov: 56,
    },
  },
  {
    id: 'portofino',
    title: 'Portofino Tower',
    shortTitle: 'PORTOFINO',
    subtitle: 'South Pointe Waterfront',
    category: 'both',
    previewImage: '/assets/previews/spawn_portofino.jpg',
    destination: {
      kind: 'coords',
      x: 174.8,
      z: 1150.9,
      yaw: -1.795,
      areaLabel: 'Portofino Tower',
      cityId: 'miami',
    },
    previewCam: {
      x: 174.8,
      y: 12,
      z: 1150.9,
      tx: 353,
      ty: 68,
      tz: 1205,
      fov: 56,
    },
  },
  {
    id: 'penn-plaza',
    title: 'Penn Plaza',
    shortTitle: 'PENN PLAZA',
    subtitle: 'West 34th St · PENN 1',
    category: 'both',
    previewImage: '/assets/previews/spawn_penn-plaza.jpg',
    destination: {
      kind: 'coords',
      x: -601.5,
      z: 446.0,
      yaw: -2.066,
      areaLabel: 'Penn Plaza',
      cityId: 'nyc',
    },
    previewCam: {
      x: -601.5,
      y: 12,
      z: 446.0,
      tx: -496,
      ty: 96,
      tz: 557,
      fov: 56,
    },
  },
  {
    id: 'icon-bay',
    title: 'ICON Bay',
    shortTitle: 'ICON BAY',
    subtitle: '5th St · South Beach Towers',
    category: 'both',
    previewImage: '/assets/previews/spawn_icon-bay.jpg',
    destination: {
      kind: 'coords',
      x: -110.2,
      z: 475.5,
      yaw: 1.606,
      areaLabel: 'ICON Bay',
      cityId: 'miami',
    },
    previewCam: {
      x: -110.2,
      y: 12,
      z: 475.5,
      tx: -256,
      ty: 62,
      tz: 528,
      fov: 56,
    },
  },
];

const byId = new Map<string, SpawnLocationSpec>(SPAWN_LOCATIONS.map((s) => [s.id, s]));

function makeLevel(
  index: number,
  id: string,
  title: string,
  objective: string,
  spawnId: string,
): LevelChallengeSpec {
  const loc = byId.get(spawnId) ?? SPAWN_LOCATIONS[0];
  return {
    id,
    index,
    title,
    objective,
    spawnId,
    previewImage: loc.previewImage,
    destination: {
      ...loc.destination,
      areaLabel: `${loc.title} · Lv.${index}`,
    },
  };
}

export const LEVEL_CHALLENGES: readonly LevelChallengeSpec[] = [
  makeLevel(1, 'lv_garage', 'Garage Rollout', 'Pull onto the avenue cleanly', 'garage'),
  makeLevel(2, 'lv_midtown', '42nd St Cruise', 'Run Midtown toward the tower', 'nyc'),
  makeLevel(3, 'lv_ocean', 'Deco Strip', 'Cruise past the Ocean Drive hotels', 'ocean-drive'),
  makeLevel(4, 'lv_vanderbilt', 'Vanderbilt Spire', 'Navigate the skyscraper canyon', 'vanderbilt'),
  makeLevel(5, 'lv_miami', 'Collins Avenue', 'Line up on South Beach palm lane', 'miami'),
  makeLevel(6, 'lv_rock', 'Rockefeller Run', 'Sweep through West 49th Street', 'rock-plaza'),
  makeLevel(7, 'lv_portofino', 'South Pointe', 'Reach the waterfront high-rises', 'portofino'),
  makeLevel(8, 'lv_icon', 'ICON Approach', 'Master the 5th Street boulevard', 'icon-bay'),
];

const COMPLETED_LEVELS_KEY = 'garage_drive_completed_levels_v1';

export function getCompletedLevelIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(COMPLETED_LEVELS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = new Set(LEVEL_CHALLENGES.map((l) => l.id));
    return parsed.filter((id): id is string => typeof id === 'string' && valid.has(id));
  } catch {
    return [];
  }
}

const completedLevelListeners = new Set<() => void>();

export function markLevelCompleted(levelId: string): string[] {
  const prev = getCompletedLevelIds();
  if (prev.includes(levelId)) return prev;
  const next = [...prev, levelId];
  try {
    window.localStorage.setItem(COMPLETED_LEVELS_KEY, JSON.stringify(next));
  } catch {
    // Ignore restricted storage
  }
  completedLevelListeners.forEach((cb) => cb());
  return next;
}

export function setCompletedLevelIds(ids: unknown): string[] {
  if (typeof window === 'undefined') return [];
  const valid = new Set(LEVEL_CHALLENGES.map((l) => l.id));
  const clean = Array.isArray(ids)
    ? Array.from(new Set(ids.filter((id): id is string => typeof id === 'string' && valid.has(id))))
    : [];
  try {
    window.localStorage.setItem(COMPLETED_LEVELS_KEY, JSON.stringify(clean));
  } catch {
    // Ignore restricted storage
  }
  completedLevelListeners.forEach((cb) => cb());
  return clean;
}

export function subscribeCompletedLevels(cb: () => void): () => void {
  completedLevelListeners.add(cb);
  return () => {
    completedLevelListeners.delete(cb);
  };
}

const PREVIEW_STORAGE_KEY = 'garage_drive_previews_v2';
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
  return previewMap.get(id) ?? byId.get(id)?.previewImage ?? null;
}

export function getAllStoredStreetPreviews(): Record<string, string> {
  hydrateFromStorage();
  const out: Record<string, string> = {};
  for (const loc of SPAWN_LOCATIONS) {
    out[loc.id] = loc.previewImage;
  }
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
