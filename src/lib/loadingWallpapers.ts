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
    url: '/wallpapers/nyc.jpg',
  },
  {
    id: 'metropolis',
    city: 'Metropolis',
    url: '/wallpapers/metropolis.jpg',
  },
  {
    id: 'ocean-drive',
    city: 'Ocean Drive',
    url: '/wallpapers/ocean-drive.jpg',
  },
  {
    id: 'miami',
    city: 'Miami Beach',
    url: '/wallpapers/miami.jpg',
  },
  {
    id: 'portofino',
    city: 'Portofino Tower',
    url: '/wallpapers/portofino.jpg',
  },
  {
    id: 'rise-circuit',
    city: 'RISE GP Circuit',
    url: '/wallpapers/rise-circuit.jpg',
  },
] as const;

const LAST_WALLPAPER_KEY = 'cpm_last_loading_wallpaper_idx_v1';

interface BootSplashWindow extends Window {
  __BOOT_WALLPAPER_IDX?: number;
}

/**
 * Picks a rotating wallpaper index across launches so opening the app feels fresh every time.
 * If #instant-splash already picked an index during HTML boot, consumes that exact index first
 * so React mounts the identical wallpaper with zero visual flash or double-skip.
 */
export function pickInitialWallpaperIndex(): number {
  const count = LOADING_WALLPAPERS.length;
  if (count === 0) return 0;
  try {
    if (typeof window !== 'undefined') {
      const w = window as BootSplashWindow;
      if (
        typeof w.__BOOT_WALLPAPER_IDX === 'number' &&
        Number.isFinite(w.__BOOT_WALLPAPER_IDX) &&
        w.__BOOT_WALLPAPER_IDX >= 0 &&
        w.__BOOT_WALLPAPER_IDX < count
      ) {
        const chosen = w.__BOOT_WALLPAPER_IDX;
        delete w.__BOOT_WALLPAPER_IDX;
        return chosen;
      }
    }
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
