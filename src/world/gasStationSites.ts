export interface GasStationSiteSpec {
  id: 'hwy95_plaza' | 'ocean_causeway' | 'metropolis_hub';
  label: string;
  shortLabel: string;
  localUrl: string;
  remoteUrl: string;
  x: number;
  z: number;
  rotY: number;
  /** Offset from station root to forecourt tarmac (ParkZone_1 local Y) before alignment. */
  forecourtLocalY: number;
  bayCount: number;
  groundColor: number;
  groundWidth: number;
  groundDepth: number;
}

export const GAS_STATION_SITES: readonly GasStationSiteSpec[] = [
  {
    id: 'hwy95_plaza',
    label: 'I-95 Travel Plaza · Gas Station',
    shortLabel: 'I-95 Fuel Plaza',
    localUrl: '/models/gas/gas_station.glb',
    remoteUrl:
      'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/gas%20station/gas-station_animated.glb',
    x: 185,
    z: -1000,
    rotY: 0,
    forecourtLocalY: 0,
    bayCount: 6,
    groundColor: 0x343a44,
    groundWidth: 162,
    groundDepth: 118,
  },
  {
    id: 'ocean_causeway',
    label: 'Ocean Causeway · Gas Station',
    shortLabel: 'Causeway Fuel',
    localUrl: '/models/gas/gas_station2.glb',
    remoteUrl:
      'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/gas%20station/gas-station2_animated.glb',
    x: -1220,
    z: -42,
    rotY: 0,
    forecourtLocalY: 0.118,
    bayCount: 4,
    groundColor: 0x343a44,
    groundWidth: 124,
    groundDepth: 126,
  },
  {
    id: 'metropolis_hub',
    label: 'Metropolis Super Hub · Gas Station',
    shortLabel: 'Super Hub Fuel',
    localUrl: '/models/gas/gas_tanks.glb',
    remoteUrl:
      'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/gas%20station/gas_s_tanks_animated.glb',
    x: 975,
    z: -1380,
    rotY: 0,
    forecourtLocalY: 0.981,
    bayCount: 8,
    groundColor: 0x323842,
    groundWidth: 176,
    groundDepth: 148,
  },
] as const;

export function findNearestGasStationSite(
  x: number,
  z: number,
): { site: GasStationSiteSpec; distanceM: number } {
  let best = GAS_STATION_SITES[0];
  let bestDist = Infinity;
  for (let i = 0; i < GAS_STATION_SITES.length; i++) {
    const s = GAS_STATION_SITES[i];
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  return { site: best, distanceM: bestDist };
}

export const FUEL_TANK_LITERS = 55;
export const FUEL_PRICE_PER_LITER = 2;
export const FUEL_FILL_RATE_PCT_PER_SEC = 16.5;
export const FUEL_STORAGE_KEY = 'cpm_fuel_level_v1';

export function readStoredFuelLevel(): number {
  if (typeof window === 'undefined' || !window.localStorage) return 78;
  try {
    const raw = window.localStorage.getItem(FUEL_STORAGE_KEY);
    if (raw === null) return 78;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return 78;
    // Never load at 0% on fresh session spawn so a new drive always has starter reserve
    return Math.min(100, Math.max(8, parsed));
  } catch {
    return 78;
  }
}

export function writeStoredFuelLevel(level: number): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(FUEL_STORAGE_KEY, String(Math.round(level * 10) / 10));
  } catch {
    // Ignore quota errors
  }
}

export const FUEL_BY_CAR_STORAGE_KEY = 'cpm_fuel_by_car_v2';
export const DIRT_BY_CAR_STORAGE_KEY = 'cpm_dirt_by_car_v1';

function readNumericMap(key: string): Record<string, number> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeNumericMap(key: string, map: Record<string, number>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

/** Reads fuel level (0..100) stored specifically for this car ID. */
export function readCarFuelLevel(carId: string): number {
  const cleanId = (carId || 'default').trim();
  const map = readNumericMap(FUEL_BY_CAR_STORAGE_KEY);
  if (Object.prototype.hasOwnProperty.call(map, cleanId)) {
    return Math.min(100, Math.max(0, map[cleanId]));
  }
  return readStoredFuelLevel();
}

/** Persists fuel level (0..100) for a single car without affecting any other car. */
export function writeCarFuelLevel(carId: string, level: number): void {
  const cleanId = (carId || 'default').trim();
  const clamped = Math.round(Math.min(100, Math.max(0, level)) * 10) / 10;
  const map = readNumericMap(FUEL_BY_CAR_STORAGE_KEY);
  map[cleanId] = clamped;
  writeNumericMap(FUEL_BY_CAR_STORAGE_KEY, map);
}

/** Reads real-time dirt level (0..100) stored specifically for this car ID. */
export function readCarDirtLevel(carId: string): number {
  const cleanId = (carId || 'default').trim();
  const map = readNumericMap(DIRT_BY_CAR_STORAGE_KEY);
  if (Object.prototype.hasOwnProperty.call(map, cleanId)) {
    return Math.min(100, Math.max(0, map[cleanId]));
  }
  return 0;
}

/** Persists real-time dirt level (0..100) for a single car. */
export function writeCarDirtLevel(carId: string, level: number): void {
  const cleanId = (carId || 'default').trim();
  const clamped = Math.round(Math.min(100, Math.max(0, level)) * 10) / 10;
  const map = readNumericMap(DIRT_BY_CAR_STORAGE_KEY);
  map[cleanId] = clamped;
  writeNumericMap(DIRT_BY_CAR_STORAGE_KEY, map);
}

/** Real-time dirt buildup (% per second) scaled by speed, off-road surface, and weather. */
export function computeDirtGainPerSec(params: {
  speedMs: number;
  offRoad: boolean;
  wetWeather: boolean;
}): number {
  const speedKmh = Math.abs(params.speedMs) * 3.6;
  if (speedKmh < 3) return 0;
  const speedFactor = Math.min(1.4, speedKmh / 65);
  const baseRate = params.offRoad ? 0.85 : 0.14;
  const weatherMult = params.wetWeather ? 2.1 : 1.0;
  return baseRate * speedFactor * weatherMult;
}

export function computeFuelDrainPerSec(params: {
  engineRunning: boolean;
  isElectric: boolean;
  throttle: number;
  speedMs: number;
  boost: boolean;
}): number {
  if (!params.engineRunning) return 0;
  const throttle = Math.max(0, Math.min(1, params.throttle));
  const speedNorm = Math.max(0, Math.min(1, Math.abs(params.speedMs) / 65));
  const idleDrain = params.isElectric ? 0.015 : 0.055;
  const loadDrain = throttle * (params.isElectric ? 0.24 : 0.36);
  const cruiseDrain = speedNorm * 0.14;
  const boostDrain = params.boost && throttle > 0.2 ? 0.24 : 0;
  return idleDrain + loadDrain + cruiseDrain + boostDrain;
}

export const GAS_BAY_HALF_LENGTH_M = 2.65;
export const GAS_BAY_HALF_WIDTH_M = 1.65;
export const GAS_BAY_MAX_HEADING_ERR_DEG = 32;
export const GAS_BAY_MAX_PARK_SPEED_KMH = 2.8;

export interface GasBayParkingCheck {
  insideRect: boolean;
  aligned: boolean;
  stopped: boolean;
  canRefuel: boolean;
  nearBayHint: boolean;
  distM: number;
  localAlong: number;
  localAcross: number;
}

/**
 * Checks whether a car is cleanly parked inside a gas pump bay rectangle,
 * oriented parallel to the pump lane (either direction), and stopped.
 */
export function evaluateGasBayParking(params: {
  carX: number;
  carZ: number;
  carYaw: number;
  carSpeedKmh: number;
  bayX: number;
  bayZ: number;
  laneDirX: number;
  laneDirZ: number;
  halfLength?: number;
  halfWidth?: number;
  maxHeadingErrDeg?: number;
  maxSpeedKmh?: number;
}): GasBayParkingCheck {
  const laneLen = Math.hypot(params.laneDirX, params.laneDirZ) || 1;
  const lx = params.laneDirX / laneLen;
  const lz = params.laneDirZ / laneLen;
  // Perpendicular across-bay axis (pointing toward/away from pump island)
  const ax = -lz;
  const az = lx;

  const dx = params.carX - params.bayX;
  const dz = params.carZ - params.bayZ;
  const localAlong = dx * lx + dz * lz;
  const localAcross = dx * ax + dz * az;
  const distM = Math.hypot(dx, dz);

  const halfL = params.halfLength ?? GAS_BAY_HALF_LENGTH_M;
  const halfW = params.halfWidth ?? GAS_BAY_HALF_WIDTH_M;
  const insideRect = Math.abs(localAlong) <= halfL && Math.abs(localAcross) <= halfW;

  // Car forward vector matches world convention (-sin(yaw), -cos(yaw))
  const fwdX = -Math.sin(params.carYaw);
  const fwdZ = -Math.cos(params.carYaw);
  const minDot = Math.cos(((params.maxHeadingErrDeg ?? GAS_BAY_MAX_HEADING_ERR_DEG) * Math.PI) / 180);
  const aligned = Math.abs(fwdX * lx + fwdZ * lz) >= minDot;

  const stopped = Math.abs(params.carSpeedKmh) <= (params.maxSpeedKmh ?? GAS_BAY_MAX_PARK_SPEED_KMH);
  const nearBayHint = Math.abs(localAlong) <= halfL + 3.2 && Math.abs(localAcross) <= halfW + 2.6;

  return {
    insideRect,
    aligned,
    stopped,
    canRefuel: insideRect && aligned && stopped,
    nearBayHint,
    distM,
    localAlong,
    localAcross,
  };
}

