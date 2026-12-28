export interface LoadingWallpaperItem {
  id: string;
  city: string;
  url: string;
}

/**
 * 6 full-bleed real-city wallpapers matching our 6 playable cities
 * (Midtown NYC, Metropolis, Ocean Drive, Miami Beach, Portofino Tower, RISE GP Circuit).
 */
export const LOADING_WALLPAPERS: readonly LoadingWallpaperItem[] = [
  {
    id: 'nyc',
    city: 'Midtown NYC',
    url: '/src/assets/images/wallpaper_midtown_nyc_1798483808749.jpg',
  },
  {
    id: 'metropolis',
    city: 'Metropolis',
    url: '/src/assets/images/wallpaper_metropolis_1798483809703.jpg',
  },
  {
    id: 'ocean-drive',
    city: 'Ocean Drive',
    url: '/src/assets/images/wallpaper_ocean_drive_1798483810603.jpg',
  },
  {
    id: 'miami',
    city: 'Miami Beach',
    url: '/src/assets/images/wallpaper_miami_beach_1798483811035.jpg',
  },
  {
    id: 'portofino',
    city: 'Portofino Tower',
    url: '/src/assets/images/wallpaper_portofino_tower_1798483811160.jpg',
  },
  {
    id: 'rise-circuit',
    city: 'RISE GP Circuit',
    url: '/src/assets/images/wallpaper_rise_circuit_1798483811443.jpg',
  },
] as const;

const LAST_WALLPAPER_KEY = 'cpm_last_loading_wallpaper_idx_v1';

/**
 * Picks a rotating wallpaper index across launches so opening the app feels fresh every time.
 */
export function pickInitialWallpaperIndex(): number {
  const count = LOADING_WALLPAPERS.length;
  if (count === 0) return 0;
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return Math.floor(Math.random() * count);
    }
    const raw = window.localStorage.getItem(LAST_WALLPAPER_KEY);
    const prev = raw !== null ? Number.parseInt(raw, 10) : -1;
    const next = Number.isFinite(prev) && prev >= 0 && prev < count
      ? (prev + 1) % count
      : Math.floor(Math.random() * count);
    window.localStorage.setItem(LAST_WALLPAPER_KEY, String(next));
    return next;
  } catch {
    return Math.floor(Math.random() * count);
  }
}

export function getLoadingWallpaperUrl(index: number): string {
  const count = LOADING_WALLPAPERS.length;
  if (count === 0) return '';
  const safe = ((Math.floor(index) % count) + count) % count;
  return LOADING_WALLPAPERS[safe].url;
}
