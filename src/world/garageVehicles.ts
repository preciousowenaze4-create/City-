export interface GarageVehicleSpec {
  id: string;
  name: string;
  brand: string;
  modelUrl: string;
  priceCash: number;
  priceCoins: number;
  horsepower: number;
  weightKg: number;
  drivetrain: 'RWD' | 'FWD' | 'AWD';
  thumbnailUrl?: string;
}

/**
 * Populated automatically when user uploads car models later.
 * Kept strictly empty until real vehicles are uploaded.
 */
export const UPLOADED_GARAGE_CARS: readonly GarageVehicleSpec[] = [];

interface PersistedGarageCarsState {
  ownedIds: string[];
  favoriteIds: string[];
  selectedOwnedId: string | null;
}

const STORAGE_KEY = 'city_online_garage_vehicles_v1';

let state: PersistedGarageCarsState = {
  ownedIds: [],
  favoriteIds: [],
  selectedOwnedId: null,
};
let hydrated = false;
const listeners = new Set<() => void>();

function hydrateState(): void {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<PersistedGarageCarsState>;
    const validIds = new Set(UPLOADED_GARAGE_CARS.map((c) => c.id));
    const ownedIds = Array.isArray(parsed.ownedIds)
      ? parsed.ownedIds.filter((id) => validIds.has(id))
      : [];
    const favoriteIds = Array.isArray(parsed.favoriteIds)
      ? parsed.favoriteIds.filter((id) => ownedIds.includes(id))
      : [];
    const selectedOwnedId =
      typeof parsed.selectedOwnedId === 'string' &&
      ownedIds.includes(parsed.selectedOwnedId)
        ? parsed.selectedOwnedId
        : (ownedIds[0] ?? null);
    state = { ownedIds, favoriteIds, selectedOwnedId };
  } catch {
    // Ignore storage access failures cleanly
  }
}

function persistState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function emit(): void {
  listeners.forEach((cb) => cb());
}

export function getCatalogVehicles(): readonly GarageVehicleSpec[] {
  return UPLOADED_GARAGE_CARS;
}

export function getGarageInventoryState(): PersistedGarageCarsState {
  hydrateState();
  return state;
}

export function getOwnedVehicles(): GarageVehicleSpec[] {
  hydrateState();
  const byId = new Map(UPLOADED_GARAGE_CARS.map((c) => [c.id, c]));
  return state.ownedIds
    .map((id) => byId.get(id))
    .filter((c): c is GarageVehicleSpec => Boolean(c));
}

export function isVehicleOwned(id: string): boolean {
  hydrateState();
  return state.ownedIds.includes(id);
}

export function isVehicleFavorite(id: string): boolean {
  hydrateState();
  return state.favoriteIds.includes(id);
}

export function acquireGarageVehicle(id: string): boolean {
  hydrateState();
  const exists = UPLOADED_GARAGE_CARS.some((c) => c.id === id);
  if (!exists) return false;
  if (!state.ownedIds.includes(id)) {
    state = {
      ...state,
      ownedIds: [...state.ownedIds, id],
      selectedOwnedId: id,
    };
  } else {
    state = { ...state, selectedOwnedId: id };
  }
  persistState();
  emit();
  return true;
}

export function selectOwnedVehicle(id: string): void {
  hydrateState();
  if (!state.ownedIds.includes(id)) return;
  state = { ...state, selectedOwnedId: id };
  persistState();
  emit();
}

export function toggleFavoriteVehicle(id: string): void {
  hydrateState();
  if (!state.ownedIds.includes(id)) return;
  const has = state.favoriteIds.includes(id);
  state = {
    ...state,
    favoriteIds: has
      ? state.favoriteIds.filter((f) => f !== id)
      : [...state.favoriteIds, id],
  };
  persistState();
  emit();
}

export function removeOwnedVehicle(id: string): void {
  hydrateState();
  if (!state.ownedIds.includes(id)) return;
  const nextOwned = state.ownedIds.filter((o) => o !== id);
  const nextFav = state.favoriteIds.filter((f) => f !== id);
  const nextSel =
    state.selectedOwnedId === id
      ? (nextOwned[0] ?? null)
      : state.selectedOwnedId;
  state = {
    ownedIds: nextOwned,
    favoriteIds: nextFav,
    selectedOwnedId: nextSel,
  };
  persistState();
  emit();
}

export function subscribeGarageVehicles(cb: () => void): () => void {
  hydrateState();
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
