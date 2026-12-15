import type {
  EngineSoundProfile,
  VehicleAudioClips,
  VehicleCapabilities,
  VehiclePhysicsProfile,
} from './vehicleCapabilities';

export type VehicleOrigin = 'EUROPE' | 'JAPAN' | 'USA';
export type VehicleBodyType = 'SEDAN' | 'SPORT' | 'OFFROAD';
export type TyreCompound = 'TOURING' | 'SPORT' | 'SEMI-SLICK';

export interface VehicleUpgradeConfig {
  engineStage: 0 | 1 | 2 | 3;
  gearCount: number;
  shiftTimeSec: number;
  brakeForce: number;
  suspensionHeightMm: number;
  suspensionStiffness: number;
  cogBias: number;
  tyreCompound: TyreCompound;
  exteriorFinish: string;
}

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
  origin?: VehicleOrigin;
  bodyType?: VehicleBodyType;
  vehicleClass?: string;
  isNew?: boolean;
  isPremium?: boolean;
  torqueNm?: number;
  dragCoeff?: number;
  aspiration?: string;
  brakeForce?: number;
  shiftTimeSec?: number;
  tyreType?: TyreCompound;
  mileageKm?: number;
  physics: VehiclePhysicsProfile;
  capabilities: Partial<VehicleCapabilities>;
  thumbnailUrl?: string;
  isCustomLink?: boolean;
}

export interface EngineSoundPackMeta {
  id: EngineSoundProfile;
  label: string;
  shortDesc: string;
  idleRpm: number;
  redlineRpm: number;
  clips: VehicleAudioClips;
}

function makeClipSet(
  folder: string,
  stemRpms: VehicleAudioClips['stemRpms'],
  onRpms: readonly number[],
  offRpms: readonly number[],
): VehicleAudioClips {
  const base = `/audio/vehicles/${folder}`;
  return {
    start: `${base}/start.wav`,
    idle: `${base}/idle.wav`,
    onLow: `${base}/on_low.wav`,
    onHigh: `${base}/on_high.wav`,
    offLow: `${base}/off_low.wav`,
    offHigh: `${base}/off_high.wav`,
    limiter: `${base}/limiter.wav`,
    pop: `${base}/pop.wav`,
    onLoops: onRpms.map((rpm) => ({ rpm, url: `${base}/on_${rpm}.wav` })),
    offLoops: offRpms.map((rpm) => ({ rpm, url: `${base}/off_${rpm}.wav` })),
    stemRpms,
  };
}

export const ENGINE_SOUND_PACKS: Record<EngineSoundProfile, EngineSoundPackMeta> = {
  bmw_m2_cs_s58_i6: {
    id: 'bmw_m2_cs_s58_i6',
    label: 'BMW M Twin-Turbo I6',
    shortDesc: '3.0L S58/S55 Inline-6 Exhaust',
    idleRpm: 780,
    redlineRpm: 7200,
    clips: makeClipSet(
      'bmw_m2_cs',
      {
        idle: 780,
        onLow: 2200,
        onHigh: 5000,
        offLow: 1800,
        offHigh: 4800,
      },
      [1600, 2200, 3000, 4000, 5000, 6000, 7000],
      [1800, 2600, 3600, 4800, 6200],
    ),
  },
  v8_amg: {
    id: 'v8_amg',
    label: 'AMG Biturbo V8',
    shortDesc: '4.0L Twin-Turbo V8 Bark',
    idleRpm: 720,
    redlineRpm: 7000,
    clips: makeClipSet(
      'v8_amg',
      {
        idle: 720,
        onLow: 2300,
        onHigh: 5000,
        offLow: 1700,
        offHigh: 4800,
      },
      [1600, 2300, 3100, 4000, 5000, 6000, 6900],
      [1700, 2600, 3600, 4800, 6200],
    ),
  },
  v10_huracan: {
    id: 'v10_huracan',
    label: 'Exotic 5.2L V10',
    shortDesc: 'High-Revving Naturally Aspirated V10',
    idleRpm: 880,
    redlineRpm: 8500,
    clips: makeClipSet(
      'v10_huracan',
      {
        idle: 880,
        onLow: 3000,
        onHigh: 6000,
        offLow: 2600,
        offHigh: 6200,
      },
      [2000, 3000, 4000, 5000, 6000, 7000, 8100],
      [2600, 3600, 4800, 6200, 7400],
    ),
  },
  v6_gtr: {
    id: 'v6_gtr',
    label: 'GT-R Twin-Turbo V6',
    shortDesc: '3.8L VR38DETT Turbo V6',
    idleRpm: 800,
    redlineRpm: 7100,
    clips: makeClipSet(
      'v6_gtr',
      {
        idle: 800,
        onLow: 2300,
        onHigh: 5000,
        offLow: 1700,
        offHigh: 4800,
      },
      [1600, 2300, 3100, 4000, 5000, 6000, 6800],
      [1700, 2600, 3600, 4800, 6200],
    ),
  },
  i4_turbo: {
    id: 'i4_turbo',
    label: 'Sport Turbo Inline-4',
    shortDesc: '2.0L Turbocharged Hatchback/Sedan',
    idleRpm: 820,
    redlineRpm: 6800,
    clips: makeClipSet(
      'i4_turbo',
      {
        idle: 820,
        onLow: 2200,
        onHigh: 5000,
        offLow: 1700,
        offHigh: 4800,
      },
      [1500, 2200, 3000, 4000, 5000, 6000, 6700],
      [1700, 2600, 3600, 4800, 6200],
    ),
  },
  flat6_gt: {
    id: 'flat6_gt',
    label: 'Porsche GT Flat-6',
    shortDesc: '3.8L Twin-Turbo Boxer-6',
    idleRpm: 820,
    redlineRpm: 7400,
    clips: makeClipSet(
      'flat6_gt',
      {
        idle: 820,
        onLow: 3000,
        onHigh: 6000,
        offLow: 2000,
        offHigh: 6000,
      },
      [2000, 3000, 4000, 5000, 6000, 7000],
      [2000, 3000, 4000, 5000, 6000, 7000],
    ),
  },
  v8_supercharged: {
    id: 'v8_supercharged',
    label: 'Supercharged Muscle V8',
    shortDesc: '6.2L Hellcat Supercharged V8',
    idleRpm: 700,
    redlineRpm: 6500,
    clips: makeClipSet(
      'v8_supercharged',
      {
        idle: 700,
        onLow: 2100,
        onHigh: 4800,
        offLow: 1800,
        offHigh: 3600,
      },
      [1400, 2100, 2900, 3800, 4800, 5800, 6400],
      [1800, 2700, 3600, 4600],
    ),
  },
};

export function resolveEngineProfileForVehicle(input: {
  name?: string;
  brand?: string;
  modelUrl?: string;
  engineProfile?: EngineSoundProfile;
}): EngineSoundProfile {
  if (input.engineProfile && ENGINE_SOUND_PACKS[input.engineProfile]) {
    return input.engineProfile;
  }
  const text = `${input.brand ?? ''} ${input.name ?? ''} ${input.modelUrl ?? ''}`.toLowerCase();

  if (/hellcat|demon|charger|challenger|srt|hemi|supercharg|muscle|zl1|trx|shelby/.test(text)) {
    return 'v8_supercharged';
  }
  if (/huracan|gallardo|aventador|revuelto|lamborghini|lambo|r8|viper|v10|v12|lfa|svj/.test(text)) {
    return 'v10_huracan';
  }
  if (/porsche|911|gt2|gt3|gt4|cayman|boxster|flat6|ruf|carrera/.test(text)) {
    return 'flat6_gt';
  }
  if (/gtr|gt-r|nissan|r35|r34|r33|skyline|370z|350z|infiniti|q50|v6|nsx/.test(text)) {
    return 'v6_gtr';
  }
  if (/amg|c63|g63|e63|mercedes|benz|mustang|camaro|corvette|c8|z06|ferrari|458|488|f8|sf90|mclaren|720s|765|aston|v8|m5|m8|bugatti|koenigsegg/.test(text)) {
    return 'v8_amg';
  }
  if (/golf|gti|civic|type_r|typer|subaru|wrx|sti|evo|focus|miata|honda|toyota|corolla|i4|hatch|polo/.test(text)) {
    return 'i4_turbo';
  }
  if (/bmw|m2|m3|m4|s58|s55|b58|supra|i6/.test(text)) {
    return 'bmw_m2_cs_s58_i6';
  }
  // Distinct non-BMW default for unrecognized generic cars
  return 'v8_amg';
}

export const BMW_M2_CS_REMOTE_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/2026_bmw_m2_cs.glb';
export const BMW_M2_CS_LOCAL_URL = '/models/vehicles/bmw_m2_cs.glb';
export const BMW_M2_CS_MODEL_URL = BMW_M2_CS_LOCAL_URL;

/**
 * Built-in uploaded user vehicles catalog.
 * 2026 BMW M2 CS calibrated to real 3.0L Twin-Turbo Inline-6 (S58) specs & real BMW M exhaust audio.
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
    origin: 'EUROPE',
    bodyType: 'SPORT',
    vehicleClass: 'S',
    isNew: true,
    isPremium: false,
    torqueNm: 650,
    dragCoeff: 0.34,
    aspiration: 'TWIN TURBO',
    brakeForce: 1400,
    shiftTimeSec: 0.18,
    tyreType: 'SPORT',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'bmw_m2_cs_s58_i6',
      audioClips: ENGINE_SOUND_PACKS.bmw_m2_cs_s58_i6.clips,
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
  customCars: GarageVehicleSpec[];
  soundOverrides: Record<string, EngineSoundProfile>;
  upgradeOverrides: Record<string, Partial<VehicleUpgradeConfig>>;
}

const STORAGE_KEY = 'city_online_garage_vehicles_v3';

let state: PersistedGarageCarsState = {
  ownedIds: ['bmw_m2_cs_2026'],
  favoriteIds: [],
  selectedOwnedId: 'bmw_m2_cs_2026',
  customCars: [],
  soundOverrides: {},
  upgradeOverrides: {},
};
let hydrated = false;
const listeners = new Set<() => void>();

function applySoundProfileToSpec(
  car: GarageVehicleSpec,
  overrideProfile?: EngineSoundProfile,
): GarageVehicleSpec {
  const profile =
    overrideProfile && ENGINE_SOUND_PACKS[overrideProfile]
      ? overrideProfile
      : resolveEngineProfileForVehicle({
          name: car.name,
          brand: car.brand,
          modelUrl: car.modelUrl,
          engineProfile: car.physics?.engineProfile,
        });
  const pack = ENGINE_SOUND_PACKS[profile];
  return {
    ...car,
    physics: {
      ...car.physics,
      engineProfile: profile,
      audioClips: pack.clips,
      idleRpm: car.physics.idleRpm || pack.idleRpm,
      redlineRpm: car.physics.redlineRpm || pack.redlineRpm,
    },
  };
}

function getAllCatalogRaw(): GarageVehicleSpec[] {
  const overrides = state.soundOverrides || {};
  const builtIn = UPLOADED_GARAGE_CARS.map((c) =>
    applySoundProfileToSpec(c, overrides[c.id]),
  );
  const custom = (state.customCars || []).map((c) =>
    applySoundProfileToSpec(c, overrides[c.id]),
  );
  return [...builtIn, ...custom];
}

function hydrateState(): void {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  try {
    window.localStorage.removeItem('city_online_garage_vehicles_v2');
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<PersistedGarageCarsState>;
    const customCars = Array.isArray(parsed.customCars)
      ? parsed.customCars
          .filter(
            (c): c is GarageVehicleSpec =>
              Boolean(c && typeof c.id === 'string' && typeof c.modelUrl === 'string'),
          )
          .map((c) => applySoundProfileToSpec(c, c.physics?.engineProfile))
      : [];
    const soundOverrides =
      parsed.soundOverrides && typeof parsed.soundOverrides === 'object'
        ? parsed.soundOverrides
        : {};
    const upgradeOverrides =
      parsed.upgradeOverrides && typeof parsed.upgradeOverrides === 'object'
        ? parsed.upgradeOverrides
        : {};
    const validIds = new Set([
      ...UPLOADED_GARAGE_CARS.map((c) => c.id),
      ...customCars.map((c) => c.id),
    ]);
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
    state = {
      ownedIds: safeOwned,
      favoriteIds,
      selectedOwnedId,
      customCars,
      soundOverrides,
      upgradeOverrides,
    };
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
  hydrateState();
  return getAllCatalogRaw();
}

export function getGarageInventoryState(): PersistedGarageCarsState {
  hydrateState();
  return state;
}

export function getOwnedVehicles(): GarageVehicleSpec[] {
  hydrateState();
  const all = getAllCatalogRaw();
  const byId = new Map(all.map((c) => [c.id, c]));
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
    getAllCatalogRaw()[0]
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
  const exists = getAllCatalogRaw().some((c) => c.id === id);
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

export function addCustomVehicleByUrl(input: {
  modelUrl: string;
  name?: string;
  brand?: string;
  drivetrain?: 'RWD' | 'FWD' | 'AWD';
  horsepower?: number;
  weightKg?: number;
  engineProfile?: EngineSoundProfile;
}): GarageVehicleSpec {
  hydrateState();
  const trimmedUrl = input.modelUrl.trim();
  const rawSlug =
    trimmedUrl
      .split('/')
      .pop()
      ?.split('?')[0]
      ?.replace(/\.(glb|gltf)$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'Custom Car';
  const name = input.name?.trim() || rawSlug;
  const brand = input.brand?.trim() || 'CUSTOM';
  const profile = resolveEngineProfileForVehicle({
    name,
    brand,
    modelUrl: trimmedUrl,
    engineProfile: input.engineProfile,
  });
  const pack = ENGINE_SOUND_PACKS[profile];
  const fullText = `${brand} ${name} ${trimmedUrl}`.toLowerCase();
  const isSuvOrTruck = /urus|g63|gwagon|g-wagen|suv|truck|ram|trx|escalade|defender|cayenne|rangerover|range_rover/.test(fullText);
  const isHypercar = /aventador|revuelto|svj|bugatti|koenigsegg|sf90|765|p1|laferrari/.test(fullText);
  const drivetrain =
    input.drivetrain ??
    (profile === 'v6_gtr' || profile === 'v10_huracan' || isSuvOrTruck
      ? 'AWD'
      : profile === 'i4_turbo'
        ? 'FWD'
        : 'RWD');
  const defaultHp = isHypercar
    ? 780
    : profile === 'v10_huracan'
      ? 631
      : profile === 'v8_supercharged'
        ? 717
        : profile === 'v8_amg'
          ? 577
          : profile === 'flat6_gt'
            ? 518
            : profile === 'v6_gtr'
              ? 565
              : profile === 'i4_turbo'
                ? 315
                : 523;
  const hp = input.horsepower && input.horsepower > 60 ? input.horsepower : defaultHp;
  const defaultWeight = isSuvOrTruck
    ? 2380
    : profile === 'v8_supercharged'
      ? 2015
      : profile === 'v10_huracan'
        ? isHypercar
          ? 1575
          : 1422
        : profile === 'flat6_gt'
          ? 1435
          : profile === 'i4_turbo'
            ? 1380
            : profile === 'v6_gtr'
              ? 1752
              : profile === 'v8_amg'
                ? 1765
                : 1700;
  const weightKg = input.weightKg && input.weightKg > 600 ? input.weightKg : defaultWeight;
  const topSpeedKmh = isHypercar ? 350 : hp >= 620 ? 328 : hp >= 500 ? 305 : 265;
  const zeroToHundredSec = hp >= 700 ? 2.8 : hp >= 600 ? 3.0 : hp >= 500 ? 3.6 : 4.8;

  const id = `custom_${Date.now().toString(36)}`;
  const spec: GarageVehicleSpec = {
    id,
    name,
    brand,
    modelUrl: trimmedUrl,
    priceCash: 0,
    priceCoins: 0,
    horsepower: hp,
    weightKg,
    drivetrain,
    isCustomLink: true,
    physics: {
      engineProfile: profile,
      audioClips: pack.clips,
      horsepower: hp,
      weightKg,
      topSpeedKmh,
      zeroToHundredSec,
      redlineRpm: pack.redlineRpm,
      idleRpm: pack.idleRpm,
      drivetrain,
      maxSteerDeg: 36,
      gears: 7,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasHorn: true,
      hasHandbrake: true,
      hasParkingBrake: true,
      hasSportMode: true,
      hasNitrous: true,
      hasDoorLocks: true,
      hasManualShifter: true,
      hasCruiseControl: true,
      hasTractionControl: true,
    },
  };

  state = {
    ...state,
    customCars: [...state.customCars, spec],
    ownedIds: [...state.ownedIds, id],
    selectedOwnedId: id,
    soundOverrides: {
      ...state.soundOverrides,
      [id]: profile,
    },
  };
  persistState();
  emit();
  return spec;
}

export function setVehicleEngineProfile(
  vehicleId: string,
  profile: EngineSoundProfile,
): GarageVehicleSpec | null {
  hydrateState();
  if (!ENGINE_SOUND_PACKS[profile]) return null;
  state = {
    ...state,
    soundOverrides: {
      ...state.soundOverrides,
      [vehicleId]: profile,
    },
  };
  persistState();
  emit();
  return getAllCatalogRaw().find((c) => c.id === vehicleId) ?? null;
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
  const nextCustom = state.customCars.filter((c) => c.id !== id);
  const nextSel =
    state.selectedOwnedId === id
      ? (nextOwned[0] ?? null)
      : state.selectedOwnedId;
  state = {
    ...state,
    ownedIds: nextOwned,
    favoriteIds: nextFav,
    customCars: nextCustom,
    selectedOwnedId: nextSel,
  };
  persistState();
  emit();
}

export function getVehicleUpgradeConfig(car: GarageVehicleSpec): VehicleUpgradeConfig {
  hydrateState();
  const saved = state.upgradeOverrides?.[car.id] ?? {};
  return {
    engineStage: saved.engineStage ?? 0,
    gearCount: saved.gearCount ?? car.physics.gears ?? 6,
    shiftTimeSec: saved.shiftTimeSec ?? car.shiftTimeSec ?? 0.22,
    brakeForce: saved.brakeForce ?? car.brakeForce ?? 1250,
    suspensionHeightMm: saved.suspensionHeightMm ?? 0,
    suspensionStiffness: saved.suspensionStiffness ?? 50,
    cogBias: saved.cogBias ?? 50,
    tyreCompound: saved.tyreCompound ?? car.tyreType ?? 'SPORT',
    exteriorFinish: saved.exteriorFinish ?? 'Original',
  };
}

export function getEffectiveVehicleSpecs(car: GarageVehicleSpec) {
  const upg = getVehicleUpgradeConfig(car);
  const stageBonusHp = upg.engineStage * 55;
  const stageBonusNm = upg.engineStage * 72;
  const baseTorque = car.torqueNm ?? Math.round(car.horsepower * 1.18);
  const hp = car.horsepower + stageBonusHp;
  const torqueNm = baseTorque + stageBonusNm;
  const maxRpm = car.physics.redlineRpm + upg.engineStage * 200;
  const dragCoeff = Number(
    ((car.dragCoeff ?? 0.34) + (upg.suspensionHeightMm > 0 ? 0.008 : upg.suspensionHeightMm < 0 ? -0.008 : 0)).toFixed(4),
  );
  const tyreGripBonus =
    upg.tyreCompound === 'SEMI-SLICK' ? 100 : upg.tyreCompound === 'SPORT' ? 100 : 94;
  const frontGrip = Math.max(85, Math.min(100, Math.round(tyreGripBonus - Math.max(0, 50 - upg.cogBias) * 0.15)));
  const rearGrip = Math.max(85, Math.min(100, Math.round(tyreGripBonus - Math.max(0, upg.cogBias - 50) * 0.15)));
  const vehicleClass =
    hp >= 650 ? 'S+' : hp >= 500 ? (car.vehicleClass ?? 'S') : hp >= 320 ? 'T3' : 'T2';

  return {
    upgrade: upg,
    horsepower: hp,
    torqueNm,
    maxRpm,
    tyreType: upg.tyreCompound,
    gears: upg.gearCount,
    dragCoeff,
    drivetrain: car.drivetrain,
    brakeForce: upg.brakeForce,
    shiftTimeSec: upg.shiftTimeSec,
    aspiration:
      upg.engineStage >= 2
        ? 'HIGH BOOST TURBO'
        : car.aspiration ?? (car.physics.engineProfile === 'v10_huracan' ? 'NO TURBO' : 'TURBO'),
    vehicleClass,
    mileageKm: car.mileageKm ?? 0.0,
    frontGrip,
    rearGrip,
  };
}

export function updateVehicleUpgrade(
  vehicleId: string,
  patch: Partial<VehicleUpgradeConfig>,
): GarageVehicleSpec | null {
  hydrateState();
  const prev = state.upgradeOverrides?.[vehicleId] ?? {};
  state = {
    ...state,
    upgradeOverrides: {
      ...state.upgradeOverrides,
      [vehicleId]: {
        ...prev,
        ...patch,
      },
    },
  };
  persistState();
  emit();
  return getAllCatalogRaw().find((c) => c.id === vehicleId) ?? null;
}

export function subscribeGarageVehicles(cb: () => void): () => void {
  hydrateState();
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
