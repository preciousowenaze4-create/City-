import type {
  VehicleCapabilities,
  VehiclePhysicsProfile,
} from './vehicleCapabilities';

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
  physics: VehiclePhysicsProfile;
  capabilities: Partial<VehicleCapabilities>;
  thumbnailUrl?: string;
}

export const BMW_M2_CS_REMOTE_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/2026_bmw_m2_cs.glb';
export const BMW_M2_CS_LOCAL_URL = '/models/vehicles/bmw_m2_cs.glb';
export const BMW_M2_CS_MODEL_URL = BMW_M2_CS_LOCAL_URL;

/**
 * Uploaded user vehicles catalog.
 * 2026 BMW M2 CS calibrated to real 3.0L Twin-Turbo Inline-6 (S58) specs (523 hp, 8-speed M Steptronic).
 */
export const UPLOADED_GARAGE_CARS: readonly GarageVehicleSpec[] = [
  {
    id: 'bmw_m2_cs_2026',
    name: 'M2 CS (2026)',
    brand: 'BMW',
    modelUrl: BMW_M2_CS_MODEL_URL,
    priceCash: 0,
    priceCoins: 0,
    horsepower: 523,
    weightKg: 1700,
    drivetrain: 'RWD',
    physics: {
      engineProfile: 'bmw_m2_cs_s58_i6',
      audioClips: {
        start: '/audio/vehicles/bmw_m2_cs/start.wav',
        idle: '/audio/vehicles/bmw_m2_cs/idle.wav',
        onLow: '/audio/vehicles/bmw_m2_cs/on_low.wav',
        onHigh: '/audio/vehicles/bmw_m2_cs/on_high.wav',
        offLow: '/audio/vehicles/bmw_m2_cs/off_low.wav',
        offHigh: '/audio/vehicles/bmw_m2_cs/off_high.wav',
        limiter: '/audio/vehicles/bmw_m2_cs/limiter.wav',
        pop: '/audio/vehicles/bmw_m2_cs/pop.wav',
        stemRpms: {
          idle: 780,
          onLow: 2850,
          onHigh: 5900,
          offLow: 3000,
          offHigh: 6100,
        },
      },
      horsepower: 523,
      weightKg: 1700,
      topSpeedKmh: 302,
      zeroToHundredSec: 3.7,
      redlineRpm: 7200,
      idleRpm: 780,
      drivetrain: 'RWD',
      maxSteerDeg: 34,
      gears: 8,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: false,
      hasHazardLights: false,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDrivetrainSwitch: false,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: true,
      hasTractionControl: true,
      hasOpeningDoors: true,
      hasOpeningHood: true,
      hasOpeningTrunk: true,
    },
  },
];

interface PersistedGarageCarsState {
  ownedIds: string[];
  favoriteIds: string[];
  selectedOwnedId: string | null;
}

const STORAGE_KEY = 'city_online_garage_vehicles_v3';

let state: PersistedGarageCarsState = {
  ownedIds: ['bmw_m2_cs_2026'],
  favoriteIds: [],
  selectedOwnedId: 'bmw_m2_cs_2026',
};
let hydrated = false;
const listeners = new Set<() => void>();

function hydrateState(): void {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  try {
    window.localStorage.removeItem('city_online_garage_vehicles_v2');
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<PersistedGarageCarsState>;
    const validIds = new Set(UPLOADED_GARAGE_CARS.map((c) => c.id));
    const ownedIds = Array.isArray(parsed.ownedIds)
      ? parsed.ownedIds.filter((id) => validIds.has(id))
      : [];
    const safeOwned =
      ownedIds.length > 0 ? ownedIds : [UPLOADED_GARAGE_CARS[0].id];
    const favoriteIds = Array.isArray(parsed.favoriteIds)
      ? parsed.favoriteIds.filter((id) => safeOwned.includes(id))
      : [];
    const selectedOwnedId =
      typeof parsed.selectedOwnedId === 'string' &&
      safeOwned.includes(parsed.selectedOwnedId)
        ? parsed.selectedOwnedId
        : (safeOwned[0] ?? null);
    state = { ownedIds: safeOwned, favoriteIds, selectedOwnedId };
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

export function getSelectedVehicleSpec(): GarageVehicleSpec {
  hydrateState();
  const owned = getOwnedVehicles();
  return (
    owned.find((c) => c.id === state.selectedOwnedId) ??
    owned[0] ??
    UPLOADED_GARAGE_CARS[0]
  );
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
