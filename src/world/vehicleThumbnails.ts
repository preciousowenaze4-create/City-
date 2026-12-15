const THUMB_STORAGE_KEY = 'city_online_car_thumbs_v1';
const thumbMap = new Map<string, string>();
const listeners = new Set<() => void>();
let hydrated = false;

function hydrateFromStorage(): void {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(THUMB_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.startsWith('data:image/')) {
        thumbMap.set(k, v);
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
    thumbMap.forEach((v, k) => {
      obj[k] = v;
    });
    window.localStorage.setItem(THUMB_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore quota limits cleanly
  }
}

export function getStoredVehicleThumbnail(modelUrl: string): string | null {
  hydrateFromStorage();
  return thumbMap.get(modelUrl) ?? null;
}

export function getAllStoredVehicleThumbnails(): Record<string, string> {
  hydrateFromStorage();
  const out: Record<string, string> = {};
  thumbMap.forEach((v, k) => {
    out[k] = v;
  });
  return out;
}

export function setStoredVehicleThumbnail(modelUrl: string, dataUrl: string): void {
  hydrateFromStorage();
  if (!modelUrl || !dataUrl.startsWith('data:image/')) return;
  thumbMap.set(modelUrl, dataUrl);
  persistToStorage();
  listeners.forEach((cb) => cb());
}

export function subscribeVehicleThumbnails(cb: () => void): () => void {
  hydrateFromStorage();
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
