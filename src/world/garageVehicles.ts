import type {
  EngineSoundProfile,
  VehicleAudioClips,
  VehicleCapabilities,
  VehiclePhysicsProfile,
} from './vehicleCapabilities';

export type VehicleOrigin = 'EUROPE' | 'JAPAN' | 'USA';
export type VehicleBodyType = 'SEDAN' | 'SPORT' | 'OFFROAD';
export type TyreCompound = 'TOURING' | 'SPORT' | 'SEMI-SLICK';

export type VinylPlacementSide = 'side_both' | 'top' | 'front' | 'rear';
export type DecalFontFamily = 'Arial' | 'Impact' | 'Oswald' | 'Racing' | 'Monospace';

export interface VehicleVinylLayer {
  id: string;
  shapeId: string;
  side: VinylPlacementSide;
  x: number;
  y: number;
  scale: number;
  scaleX?: number;
  scaleY?: number;
  rotationDeg: number;
  colorHex: string;
  opacity: number;
  locked?: boolean;
  text?: string;
  fontFamily?: DecalFontFamily;
  bold?: boolean;
  italic?: boolean;
}

export interface VehicleUpgradeConfig {
  engineStage: 0 | 1 | 2 | 3;
  engineHeightMm: number;
  gearCount: number;
  shiftTimeSec: number;
  finalDrive: number;
  gearRatios: number[];
  brakeForce: number;
  suspensionTravelFront: number;
  suspensionTravelRear: number;
  suspensionStiffnessFront: number;
  suspensionStiffnessRear: number;
  camberFront: number;
  camberRear: number;
  offsetFront: number;
  offsetRear: number;
  steeringMaxAngle: number;
  showSuspensionStruts: boolean;
  cogLongitudinal: number;
  cogHeight: number;
  tyreCompound: TyreCompound;
  exteriorFinish: string;
  exteriorPaintHex: string;
  windowPaintHex: string;
  wheelStyleId: string;
  wheelSizeFront: number;
  wheelSizeRear: number;
  rimSizeFront: number;
  rimSizeRear: number;
  wheelWidthFront: number;
  wheelWidthRear: number;
  wheelPaintHex: string;
  caliperPaintHex: string;
  vinyls: VehicleVinylLayer[];
}

export const DEFAULT_GEAR_RATIOS: readonly number[] = [5.35, 3.24, 2.25, 1.64, 1.21, 1.00, 0.87, 0.72];
export const DEFAULT_FINAL_DRIVE = 3.27;
export const DEFAULT_TRAVEL_M = 0.22;
export const DEFAULT_STIFFNESS = 40000;
export const DEFAULT_STEER_DEG = 33;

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
    label: 'BMW M2 CS (S58 Twin-Turbo I6)',
    shortDesc: 'Authentic 3.0L S58 Inline-6 Exhaust & Valvetronic',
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
  honda_k20a_i4: {
    id: 'honda_k20a_i4',
    label: 'Honda Civic Type R (K20A i-VTEC I4)',
    shortDesc: 'High-Revving 2.0L K20A DOHC i-VTEC & Titanium Exhaust',
    idleRpm: 880,
    redlineRpm: 8600,
    clips: makeClipSet(
      'honda_civic_type_r',
      {
        idle: 880,
        onLow: 2400,
        onHigh: 5800,
        offLow: 1800,
        offHigh: 5400,
      },
      [1600, 2400, 3400, 4600, 5800, 7000, 8200],
      [1800, 2800, 4000, 5400, 6800],
    ),
  },
  turbo_i4_sport: {
    id: 'turbo_i4_sport',
    label: '2.0T Sport I4 (Modern Turbo)',
    shortDesc: 'Modern 2020+ Turbocharged 4-Cylinder & Crisp Anti-Lag Pops',
    idleRpm: 820,
    redlineRpm: 7200,
    clips: makeClipSet(
      'turbo_i4_sport',
      {
        idle: 820,
        onLow: 2200,
        onHigh: 5000,
        offLow: 1800,
        offHigh: 4800,
      },
      [1600, 2200, 3000, 4000, 5000, 6000, 7000],
      [1800, 2600, 3600, 4800, 6000],
    ),
  },
  american_v8_muscle: {
    id: 'american_v8_muscle',
    label: 'Cross-Plane V8 Muscle',
    shortDesc: 'Deep American V8 Rumble, Supercharged Bite & Shotgun Pops',
    idleRpm: 680,
    redlineRpm: 6800,
    clips: makeClipSet(
      'american_v8_muscle',
      {
        idle: 680,
        onLow: 2100,
        onHigh: 4800,
        offLow: 1600,
        offHigh: 4600,
      },
      [1500, 2100, 2900, 3800, 4800, 5800, 6600],
      [1600, 2400, 3400, 4600, 5800],
    ),
  },
  exotic_v10_supercar: {
    id: 'exotic_v10_supercar',
    label: 'Exotic V10 / V12 Supercar',
    shortDesc: 'High-Revving Naturally Aspirated Exotic Scream (8,800 RPM)',
    idleRpm: 920,
    redlineRpm: 8800,
    clips: makeClipSet(
      'exotic_v10_supercar',
      {
        idle: 920,
        onLow: 2400,
        onHigh: 5800,
        offLow: 1800,
        offHigh: 5400,
      },
      [1600, 2400, 3400, 4600, 5800, 7000, 8200],
      [1800, 2800, 4000, 5400, 6800],
    ),
  },
  modern_gt_v6: {
    id: 'modern_gt_v6',
    label: 'Twin-Turbo V6 / GT Coupe (2020+)',
    shortDesc: 'Modern Performance Twin-Turbo V6 & Valved Sports Exhaust',
    idleRpm: 760,
    redlineRpm: 7400,
    clips: makeClipSet(
      'modern_gt_v6',
      {
        idle: 760,
        onLow: 2200,
        onHigh: 5000,
        offLow: 1800,
        offHigh: 4800,
      },
      [1600, 2200, 3000, 4000, 5000, 6000, 7200],
      [1800, 2600, 3600, 4800, 6200],
    ),
  },
};

export function resolveEngineProfileForVehicle(input?: {
  name?: string;
  brand?: string;
  modelUrl?: string;
  horsepower?: number;
  engineProfile?: EngineSoundProfile;
}): EngineSoundProfile {
  const haystack = `${input?.brand ?? ''} ${input?.name ?? ''} ${input?.modelUrl ?? ''}`.toLowerCase();

  // Respect explicit non-default profile override when already specialized
  if (
    input?.engineProfile &&
    ENGINE_SOUND_PACKS[input.engineProfile] &&
    input.engineProfile !== 'bmw_m2_cs_s58_i6'
  ) {
    return input.engineProfile;
  }

  // Only genuine BMW models use the BMW M2 CS S58 inline-6 sound
  if (/\bbmw\b|m2[_\s-]*cs|\bm3\b|\bm4\b|\bm5\b|\bm8\b|s58|s55|g87|g80|g82|f80|f82/.test(haystack)) {
    return 'bmw_m2_cs_s58_i6';
  }

  // Exotic V10 / V12 / flat-plane supercars (including NSX)
  if (/nsx|ferrari|lambo|lamborghini|huracan|aventador|gallardo|mclaren|porsche|gt3|gt2|carrera|audi[\s_-]*r8|\br8\b|\blfa\b|pagani|bugatti|koenigsegg|aston|laferrari|458|720s|v10|v12/.test(haystack)) {
    return 'exotic_v10_supercar';
  }

  // American V8 muscle cars, trucks & AMG V8s
  if (/mustang|camaro|corvette|challenger|charger|hellcat|demon|zl1|gt350|gt500|shelby|chevy|chevrolet|dodge|ram[\s_-]|ford[\s_-]*f|pickup|ls3|hemi|viper|cts-?v|trackhawk|\bv8\b/.test(haystack)) {
    return 'american_v8_muscle';
  }

  // Honda cars: authentic high-revving Honda Civic / Type R / VTEC I4 sound (including 2020-2023+ models)
  if (/honda|civic|type[_\s-]*r|fd2|ek9|ep3|eg6|dc2|dc5|fk8|fl5|k20|vtec|integra|s2000|accord|crx|prelude/.test(haystack)) {
    return 'honda_k20a_i4';
  }

  // Sport 4-cyl turbo hot hatches & JDM 4-bangers
  if (/golf|gti|focus[\s_-]*rs|veloster|wrx|sti|subaru|evo|lancer|brz|gt86|toyota[\s_-]*86|fr-?s|miata|mx-?5|\bi4\b|2\.0t/.test(haystack)) {
    return 'turbo_i4_sport';
  }

  // High-power 2020+ custom/uploaded cars without explicit brand match
  if ((input?.horsepower ?? 0) >= 620) {
    return 'exotic_v10_supercar';
  }

  // Default for all 2020+ / uploaded / non-BMW cars: modern Twin-Turbo V6 GT (never BMW)
  return 'modern_gt_v6';
}

export const BMW_M2_CS_REMOTE_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/2026_bmw_m2_cs.glb';
export const BMW_M2_CS_LOCAL_URL = '/models/vehicles/bmw_m2_cs.glb';
export const BMW_M2_CS_MODEL_URL = BMW_M2_CS_LOCAL_URL;

export const HONDA_CIVIC_TYPE_R_REMOTE_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/honda_civic_type_r_animated.glb';
export const HONDA_CIVIC_TYPE_R_LOCAL_URL = '/models/vehicles/honda_civic_type_r.glb';
export const HONDA_CIVIC_TYPE_R_MODEL_URL = HONDA_CIVIC_TYPE_R_LOCAL_URL;

/**
 * Built-in uploaded user vehicles catalog.
 * Each vehicle has its own authentic specs, capabilities, and dedicated real recorded engine audio pack.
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
      maxSteerDeg: DEFAULT_STEER_DEG,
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
  {
    id: 'honda_civic_type_r_fd2',
    name: 'Civic Type R (FD2)',
    brand: 'Honda',
    modelUrl: HONDA_CIVIC_TYPE_R_MODEL_URL,
    priceCash: 0,
    priceCoins: 0,
    horsepower: 255,
    weightKg: 1270,
    drivetrain: 'FWD',
    origin: 'JAPAN',
    bodyType: 'SPORT',
    vehicleClass: 'T2',
    isNew: true,
    isPremium: false,
    torqueNm: 235,
    dragCoeff: 0.32,
    aspiration: 'NA i-VTEC',
    brakeForce: 1350,
    shiftTimeSec: 0.16,
    tyreType: 'SPORT',
    mileageKm: 0.0,
    physics: {
      engineProfile: 'honda_k20a_i4',
      audioClips: ENGINE_SOUND_PACKS.honda_k20a_i4.clips,
      horsepower: 255,
      weightKg: 1270,
      topSpeedKmh: 262,
      zeroToHundredSec: 5.5,
      redlineRpm: 8600,
      idleRpm: 880,
      drivetrain: 'FWD',
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: 6,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: true,
      hasHazardLights: true,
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
      hasOpeningHood: false,
      hasOpeningTrunk: false,
    },
  },
];

interface PersistedGarageCarsState {
  ownedIds: string[];
  seededBuiltInIds?: string[];
  favoriteIds: string[];
  favoriteVinylIds: string[];
  selectedOwnedId: string | null;
  customCars: GarageVehicleSpec[];
  upgradeOverrides: Record<string, Partial<VehicleUpgradeConfig>>;
}

const STORAGE_KEY = 'city_online_garage_vehicles_v3';

let state: PersistedGarageCarsState = {
  ownedIds: UPLOADED_GARAGE_CARS.map((c) => c.id),
  seededBuiltInIds: UPLOADED_GARAGE_CARS.map((c) => c.id),
  favoriteIds: [],
  favoriteVinylIds: [],
  selectedOwnedId: UPLOADED_GARAGE_CARS[0].id,
  customCars: [],
  upgradeOverrides: {},
};
let hydrated = false;
const listeners = new Set<() => void>();

function applySoundProfileToSpec(car: GarageVehicleSpec): GarageVehicleSpec {
  const profile = resolveEngineProfileForVehicle({
    name: car.name,
    brand: car.brand,
    modelUrl: car.modelUrl,
    horsepower: car.horsepower,
    engineProfile: car.physics?.engineProfile,
  });
  const pack = ENGINE_SOUND_PACKS[profile];
  return {
    ...car,
    physics: {
      ...car.physics,
      engineProfile: profile,
      audioClips: pack.clips,
      idleRpm: car.physics?.idleRpm || pack.idleRpm,
      redlineRpm: car.physics?.redlineRpm || pack.redlineRpm,
    },
  };
}

function getAllCatalogRaw(): GarageVehicleSpec[] {
  const builtIn = UPLOADED_GARAGE_CARS.map((c) => applySoundProfileToSpec(c));
  const custom = (state.customCars || []).map((c) => applySoundProfileToSpec(c));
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
          .map((c) => applySoundProfileToSpec(c))
      : [];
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
    const prevSeeded = new Set(
      Array.isArray(parsed.seededBuiltInIds)
        ? parsed.seededBuiltInIds.filter((id): id is string => typeof id === 'string')
        : ['bmw_m2_cs_2026'],
    );
    const mergedOwned = [...ownedIds];
    let seededUpdated = !Array.isArray(parsed.seededBuiltInIds);
    for (const builtIn of UPLOADED_GARAGE_CARS) {
      if (!prevSeeded.has(builtIn.id)) {
        prevSeeded.add(builtIn.id);
        seededUpdated = true;
        if (!mergedOwned.includes(builtIn.id)) {
          mergedOwned.push(builtIn.id);
        }
      }
    }
    const safeOwned =
      mergedOwned.length > 0 ? mergedOwned : [UPLOADED_GARAGE_CARS[0].id];
    const favoriteIds = Array.isArray(parsed.favoriteIds)
      ? parsed.favoriteIds.filter((id) => safeOwned.includes(id))
      : [];
    const favoriteVinylIds = Array.isArray(parsed.favoriteVinylIds)
      ? parsed.favoriteVinylIds.filter((id): id is string => typeof id === 'string')
      : [];
    const selectedOwnedId =
      typeof parsed.selectedOwnedId === 'string' &&
      safeOwned.includes(parsed.selectedOwnedId)
        ? parsed.selectedOwnedId
        : (safeOwned[0] ?? null);
    state = {
      ownedIds: safeOwned,
      seededBuiltInIds: Array.from(prevSeeded),
      favoriteIds,
      favoriteVinylIds,
      selectedOwnedId,
      customCars,
      upgradeOverrides,
    };
    if (seededUpdated) {
      persistState();
    }
  } catch {
    // Ignore storage access failures cleanly
  }
}

let persistTimer: number | null = null;

function flushPersistState(): void {
  if (typeof window === 'undefined') return;
  if (persistTimer !== null) {
    window.clearTimeout(persistTimer);
    persistTimer = null;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushPersistState);
  window.addEventListener('beforeunload', flushPersistState);
}

function persistState(immediate = false): void {
  if (typeof window === 'undefined') return;
  if (immediate) {
    flushPersistState();
    return;
  }
  if (persistTimer !== null) {
    window.clearTimeout(persistTimer);
  }
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    flushPersistState();
  }, 220);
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
  const resolvedProfile = resolveEngineProfileForVehicle({
    name,
    brand: input.brand,
    modelUrl: trimmedUrl,
    horsepower: input.horsepower,
    engineProfile: input.engineProfile,
  });
  const isHonda =
    resolvedProfile === 'honda_k20a_i4' ||
    /honda|civic|type[_\s-]*r|integra|s2000/.test(`${name} ${input.brand ?? ''} ${trimmedUrl}`.toLowerCase());
  const isTurboI4 = resolvedProfile === 'turbo_i4_sport';
  const isV8 = resolvedProfile === 'american_v8_muscle';
  const isExotic = resolvedProfile === 'exotic_v10_supercar';
  const brand =
    input.brand?.trim() ||
    (isHonda
      ? 'Honda'
      : isV8
        ? 'V8 Muscle'
        : isExotic
          ? 'Supercar'
          : isTurboI4
            ? 'Sport'
            : 'GT');
  const pack = ENGINE_SOUND_PACKS[resolvedProfile];
  const drivetrain = input.drivetrain ?? (isHonda ? 'FWD' : isExotic ? 'AWD' : 'RWD');
  const hp =
    input.horsepower && input.horsepower > 60
      ? input.horsepower
      : isHonda && !isTurboI4
        ? (/fk8|fl5|turbo|202[0-9]|2030/.test(`${name} ${input.brand ?? ''} ${trimmedUrl}`.toLowerCase()) ? 315 : 255)
        : isTurboI4
          ? 320
          : isV8
            ? 560
            : isExotic
              ? 680
              : 480;
  const weightKg =
    input.weightKg && input.weightKg > 600
      ? input.weightKg
      : isHonda
        ? 1290
        : isV8
          ? 1760
          : isExotic
            ? 1450
            : 1620;
  const topSpeedKmh = hp >= 620 ? 332 : hp >= 500 ? 302 : hp >= 360 ? 284 : 262;
  const zeroToHundredSec = hp >= 600 ? 3.1 : hp >= 500 ? 3.7 : hp >= 360 ? 4.3 : 5.4;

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
      engineProfile: resolvedProfile,
      audioClips: pack.clips,
      horsepower: hp,
      weightKg,
      topSpeedKmh,
      zeroToHundredSec,
      redlineRpm: pack.redlineRpm,
      idleRpm: pack.idleRpm,
      drivetrain,
      maxSteerDeg: DEFAULT_STEER_DEG,
      gears: isHonda && !isTurboI4 ? 6 : 8,
    },
    capabilities: {
      hasSteerableFrontWheels: true,
      hasLowBeamLights: true,
      hasHighBeamLights: true,
      hasTurnSignals: isHonda,
      hasHazardLights: isHonda,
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
  };
  persistState(true);
  emit();
  return spec;
}

export function setVehicleEngineProfile(
  vehicleId: string,
  profile: EngineSoundProfile = 'modern_gt_v6',
): GarageVehicleSpec | null {
  hydrateState();
  const pack = ENGINE_SOUND_PACKS[profile];
  const idx = state.customCars.findIndex((c) => c.id === vehicleId);
  if (idx >= 0) {
    const updated = {
      ...state.customCars[idx],
      physics: {
        ...state.customCars[idx].physics,
        engineProfile: profile,
        audioClips: pack.clips,
        idleRpm: pack.idleRpm,
        redlineRpm: pack.redlineRpm,
      },
    };
    const nextCustom = [...state.customCars];
    nextCustom[idx] = updated;
    state = { ...state, customCars: nextCustom };
    persistState();
    emit();
    return updated;
  }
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

export function createDefaultVehicleUpgradeConfig(car: GarageVehicleSpec): VehicleUpgradeConfig {
  return {
    engineStage: 0,
    engineHeightMm: 0,
    gearCount: car.physics.gears ?? 8,
    shiftTimeSec: car.shiftTimeSec ?? 0.18,
    finalDrive: DEFAULT_FINAL_DRIVE,
    gearRatios: [...DEFAULT_GEAR_RATIOS],
    brakeForce: car.brakeForce ?? 1400,
    suspensionTravelFront: DEFAULT_TRAVEL_M,
    suspensionTravelRear: DEFAULT_TRAVEL_M,
    suspensionStiffnessFront: DEFAULT_STIFFNESS,
    suspensionStiffnessRear: DEFAULT_STIFFNESS,
    camberFront: 0,
    camberRear: 0,
    offsetFront: 0,
    offsetRear: 0,
    steeringMaxAngle: car.physics.maxSteerDeg ?? DEFAULT_STEER_DEG,
    showSuspensionStruts: true,
    cogLongitudinal: 0.52,
    cogHeight: 0.42,
    tyreCompound: car.tyreType ?? 'SPORT',
    exteriorFinish: 'Original',
    exteriorPaintHex: '',
    windowPaintHex: '',
    wheelStyleId: 'stock',
    wheelSizeFront: 1,
    wheelSizeRear: 1,
    rimSizeFront: 1,
    rimSizeRear: 1,
    wheelWidthFront: 1,
    wheelWidthRear: 1,
    wheelPaintHex: '',
    caliperPaintHex: '',
    vinyls: [],
  };
}

export function getVehicleUpgradeConfig(car: GarageVehicleSpec): VehicleUpgradeConfig {
  hydrateState();
  const defaults = createDefaultVehicleUpgradeConfig(car);
  const saved = state.upgradeOverrides?.[car.id] ?? {};
  const savedRatios = Array.isArray(saved.gearRatios) && saved.gearRatios.length === 8
    ? saved.gearRatios.map((r, i) => (typeof r === 'number' && Number.isFinite(r) ? r : defaults.gearRatios[i]))
    : defaults.gearRatios;
  const savedVinyls = Array.isArray(saved.vinyls)
    ? saved.vinyls
        .filter((v): v is VehicleVinylLayer => Boolean(v && typeof v.id === 'string' && typeof v.shapeId === 'string'))
        .slice(0, 10)
    : defaults.vinyls;
  const safeNum = (v: unknown, fallback: number, lo: number, hi: number) =>
    typeof v === 'number' && Number.isFinite(v) ? clampNum(v, lo, hi) : fallback;
  return {
    ...defaults,
    ...saved,
    gearRatios: savedRatios,
    vinyls: savedVinyls,
    exteriorPaintHex: typeof saved.exteriorPaintHex === 'string' ? saved.exteriorPaintHex : '',
    windowPaintHex: typeof saved.windowPaintHex === 'string' ? saved.windowPaintHex : '',
    wheelStyleId:
      typeof saved.wheelStyleId === 'string' && saved.wheelStyleId.trim()
        ? saved.wheelStyleId
        : 'stock',
    wheelSizeFront: safeNum(saved.wheelSizeFront, 1, 0.74, 1.30),
    wheelSizeRear: safeNum(saved.wheelSizeRear, 1, 0.74, 1.30),
    rimSizeFront: safeNum(saved.rimSizeFront, 1, 0.72, 1.28),
    rimSizeRear: safeNum(saved.rimSizeRear, 1, 0.72, 1.28),
    wheelWidthFront: safeNum(saved.wheelWidthFront, 1, 0.70, 1.50),
    wheelWidthRear: safeNum(saved.wheelWidthRear, 1, 0.70, 1.50),
    wheelPaintHex: typeof saved.wheelPaintHex === 'string' ? saved.wheelPaintHex : '',
    caliperPaintHex: typeof saved.caliperPaintHex === 'string' ? saved.caliperPaintHex : '',
    showSuspensionStruts:
      typeof saved.showSuspensionStruts === 'boolean'
        ? saved.showSuspensionStruts
        : defaults.showSuspensionStruts,
  };
}

export function getEffectiveVehicleSpecs(car: GarageVehicleSpec) {
  const upg = getVehicleUpgradeConfig(car);
  const stageBonusHp = upg.engineStage * 55;
  const stageBonusNm = upg.engineStage * 72;
  const baseTorque = car.torqueNm ?? 650;
  const hp = car.horsepower + stageBonusHp;
  const torqueNm = baseTorque + stageBonusNm;
  const maxRpm = car.physics.redlineRpm + upg.engineStage * 200;
  const avgTravelDelta =
    ((upg.suspensionTravelFront + upg.suspensionTravelRear) * 0.5 - DEFAULT_TRAVEL_M);
  const dragCoeff = Number(
    clampNum((car.dragCoeff ?? 0.34) + avgTravelDelta * 0.08, 0.28, 0.42).toFixed(4),
  );
  const tyreGripBonus =
    upg.tyreCompound === 'SEMI-SLICK' ? 100 : upg.tyreCompound === 'SPORT' ? 100 : 94;
  const camberFrontPenalty = Math.max(0, Math.abs(upg.camberFront) - 3.5) * 0.9;
  const camberRearPenalty = Math.max(0, Math.abs(upg.camberRear) - 3.5) * 0.9;
  const frontBiasPct = Math.round(upg.cogLongitudinal * 100);
  const frontGrip = Math.max(
    80,
    Math.min(100, Math.round(tyreGripBonus - Math.max(0, 50 - frontBiasPct) * 0.2 - camberFrontPenalty)),
  );
  const rearGrip = Math.max(
    80,
    Math.min(100, Math.round(tyreGripBonus - Math.max(0, frontBiasPct - 52) * 0.2 - camberRearPenalty)),
  );
  const vehicleClass =
    hp >= 650 ? 'S+' : hp >= 500 ? (car.vehicleClass ?? 'S') : hp >= 320 ? 'T3' : 'T2';
  const cgHeightM = clampNum(
    0.34 + upg.cogHeight * 0.32 + upg.engineHeightMm * 0.0005,
    0.32,
    0.72,
  );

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
      upg.engineStage >= 2 ? 'HIGH BOOST TURBO' : (car.aspiration ?? 'TWIN TURBO'),
    vehicleClass,
    mileageKm: car.mileageKm ?? 0.0,
    frontGrip,
    rearGrip,
    cgHeightM,
  };
}

function clampNum(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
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

export function resetVehicleUpgradeCategory(
  car: GarageVehicleSpec,
  category: 'suspension' | 'cog' | 'gearbox' | 'tuning' | 'exterior' | 'wheel_size',
): void {
  const d = createDefaultVehicleUpgradeConfig(car);
  if (category === 'suspension') {
    updateVehicleUpgrade(car.id, {
      suspensionTravelFront: d.suspensionTravelFront,
      suspensionTravelRear: d.suspensionTravelRear,
      suspensionStiffnessFront: d.suspensionStiffnessFront,
      suspensionStiffnessRear: d.suspensionStiffnessRear,
      camberFront: d.camberFront,
      camberRear: d.camberRear,
      offsetFront: d.offsetFront,
      offsetRear: d.offsetRear,
      steeringMaxAngle: d.steeringMaxAngle,
      showSuspensionStruts: d.showSuspensionStruts,
    });
  } else if (category === 'cog') {
    updateVehicleUpgrade(car.id, {
      cogLongitudinal: d.cogLongitudinal,
      cogHeight: d.cogHeight,
    });
  } else if (category === 'gearbox') {
    updateVehicleUpgrade(car.id, {
      gearCount: d.gearCount,
      shiftTimeSec: d.shiftTimeSec,
      finalDrive: d.finalDrive,
      gearRatios: [...d.gearRatios],
    });
  } else if (category === 'tuning') {
    updateVehicleUpgrade(car.id, {
      engineStage: d.engineStage,
      engineHeightMm: d.engineHeightMm,
    });
  } else if (category === 'wheel_size') {
    updateVehicleUpgrade(car.id, {
      wheelSizeFront: 1,
      wheelSizeRear: 1,
      rimSizeFront: 1,
      rimSizeRear: 1,
      wheelWidthFront: 1,
      wheelWidthRear: 1,
    });
  } else if (category === 'exterior') {
    updateVehicleUpgrade(car.id, {
      exteriorFinish: d.exteriorFinish,
      exteriorPaintHex: '',
      windowPaintHex: '',
      wheelStyleId: 'stock',
      wheelSizeFront: 1,
      wheelSizeRear: 1,
      rimSizeFront: 1,
      rimSizeRear: 1,
      wheelWidthFront: 1,
      wheelWidthRear: 1,
      wheelPaintHex: '',
      caliperPaintHex: '',
      vinyls: [],
    });
  }
}

export function toggleFavoriteVinylShape(shapeId: string): void {
  hydrateState();
  const cur = state.favoriteVinylIds || [];
  const next = cur.includes(shapeId)
    ? cur.filter((id) => id !== shapeId)
    : [...cur, shapeId];
  state = {
    ...state,
    favoriteVinylIds: next,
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
