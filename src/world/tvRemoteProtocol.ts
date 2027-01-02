import type { CityId } from './spawnCatalog';
import type { AuthProviderKind } from './supabaseAuth';
import type { DriveTrainMode, EngineIgnitionState, GearMode } from './vehicleCapabilities';
import { sanitizeVehicleExchangePayload, type VehicleExchangePayload } from './garageVehicles';

export const TV_PAIRING_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const TV_PAIRING_CODE_LEN = 6;

export type DeviceSessionRole = 'standalone' | 'tv_host' | 'phone_controller';
export type TvSteerStyle = 'arc' | 'arrows';
export type TvScreenMode = 'menu' | 'view3d' | 'driving';
export type TvConsoleTab = 'home' | 'cars' | 'world' | 'friends' | 'drive';
export type TvMenuNavCommand = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'l1' | 'r1';

export interface TvControllerInputPacket {
  seq: number;
  ts: number;
  steer: number; // -1..1
  throttle: number; // 0..1
  brake: boolean;
  brakePressure: number; // 0..1
  handbrake: boolean;
  boost: boolean;
  gear: GearMode;
  manualGear: number;
  lowBeam: boolean;
  highBeam: boolean;
  leftSignal: boolean;
  rightSignal: boolean;
  hazard: boolean;
  horn: boolean;
  sportMode: boolean;
  driftAssist: boolean;
  driveTrain: DriveTrainMode;
  doorsOpen: boolean;
  hoodOpen: boolean;
  bootOpen: boolean;
  driveCameraIdx: number;
}

export interface TvOwnedCarSummary {
  carId: string;
  name: string;
  brand: string;
  horsepower: number;
  drivetrain: 'RWD' | 'FWD' | 'AWD';
  paintHex: string;
  vehicle: VehicleExchangePayload;
}

export interface TvCatalogCarSummary extends TvOwnedCarSummary {
  priceNaira: number;
  priceCoins: number;
  owned: boolean;
}

export interface TvProfileSyncPayload {
  displayName: string;
  avatarId: string;
  playerId: string;
  signedInEmail: string | null;
  authProvider: AuthProviderKind | null;
  selectedCarId: string;
  ownedCars: TvOwnedCarSummary[];
  catalogCars?: TvCatalogCarSummary[];
  cash: number;
  coins: number;
}

export type TvControllerAction =
  | { type: 'toggle_ignition'; ts: number }
  | { type: 'repair_vehicle'; ts: number }
  | { type: 'unflip_vehicle'; ts: number }
  | { type: 'launch_city'; cityId: string; ts: number }
  | {
      type: 'launch_online_tv';
      country: string;
      cityId: string;
      cityLabel: string;
      friendsOnly: boolean;
      followFriendId?: string;
      ts: number;
    }
  | { type: 'return_garage'; ts: number }
  | { type: 'sync_vehicle'; vehicle: VehicleExchangePayload; cityId?: string; ts: number }
  | { type: 'sync_profile'; profile: TvProfileSyncPayload; ts: number }
  | { type: 'select_garage_car'; vehicle: VehicleExchangePayload; ts: number }
  | { type: 'cycle_garage_camera'; ts: number }
  | { type: 'reset_garage_camera'; ts: number }
  | { type: 'set_garage_time'; mode: 'day' | 'golden' | 'sunset' | 'night'; ts: number }
  | { type: 'menu_nav'; cmd: TvMenuNavCommand; ts: number }
  | { type: 'menu_set_tab'; tab: TvConsoleTab; ts: number }
  | { type: 'tv_request_text_submit'; field: 'friend_id'; value: string; ts: number }
  | { type: 'tv_view_3d'; ts: number }
  | { type: 'tv_start_drive'; ts: number }
  | { type: 'tv_return_console_home'; ts: number }
  | { type: 'trigger_car_wash'; ts: number }
  | { type: 'buy_car'; carId: string; ts: number }
  | { type: 'remove_friend'; friendId: string; ts: number }
  | { type: 'toggle_enter_exit_car'; ts: number }
  | { type: 'toggle_hood'; ts: number }
  | { type: 'toggle_boot'; ts: number }
  | { type: 'on_foot_move'; x: number; y: number; run: boolean; ts: number }
  | { type: 'on_foot_orbit'; dx: number; dy: number; ts: number }
  | { type: 'ping'; clientSentMs: number }
  | { type: 'pong'; clientSentMs: number; serverRxMs: number }
  | { type: 'disconnect'; reason?: string };

export interface TvTelemetryPacket {
  ts: number;
  speedKmh: number;
  rpm: number;
  redlineRpm: number;
  gearLabel: string;
  engineState: EngineIgnitionState;
  vehicleLabel: string;
  currentArea: string;
  cityId: string;
  inGarage: boolean;
  boostReserve: number; // 0..1
  fuelLevel: number; // 0..100
  isFlipped: boolean;
  driveCameraIdx: number;
  inOnlineRoom?: boolean;
  onlineRoomCount?: number;
  onlineRoomLabel?: string;
  launchError?: string;
  tvScreenMode?: TvScreenMode;
  tvMenuTab?: TvConsoleTab;
  tvMenuPrompt?: 'friend_id';
  tvNotice?: string;
  dirtLevel?: number;
  nearCarWash?: boolean;
  isWashing?: boolean;
  carWashProgress?: number;
  onFoot?: boolean;
  nearDriverDoor?: boolean;
  playerMode?: string;
  doorsOpen?: boolean;
  hoodOpen?: boolean;
  bootOpen?: boolean;
}

export interface TvSignalPayload {
  from: 'tv' | 'phone';
  kind: 'offer' | 'answer' | 'ice';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export type TvTransportStatus =
  | 'idle'
  | 'waiting'
  | 'connecting'
  | 'paired_relay'
  | 'paired_p2p'
  | 'disconnected'
  | 'error';

export const SMART_TV_UA_PATTERN =
  /SmartTV|SMART-TV|Linux\/SmartTV|Tizen|TizenBrowser|Web0S|WEBOS|webOSTV|NetCast|LGE|LG[\s/-]?Browser|HbbTV|VIDAA|BRAVIA|GoogleTV|Google[\s_-]?TV|Android[\s_-]?TV|\bAFT[A-Z0-9]+\b|FireTV|\bSilk\b|CrKey|Roku|Viera|Hisense|Philips|PhilipsTV|Toshiba|MiTV|MIBOX|SHIELD|TCL|Skyworth|Leanback|Large Screen|NetTV|CE-HTML|Opera TV|Vewd|InettvBrowser|NetRange|AppleTV|tvOS|Xbox|PlayStation|Maple|Espial|Cobalt|Bada|Dolfin|WhaleTV|WhaleOS|TitanOS|TV[\s_-]?Bro|BrowseHere|Odin|Puffin[\s_-]?TV|Jio(?:Pages|STB)|Zeasn|Seraphic|Sraf|KreaTV|Foxxum|OpenBrowser|NetGem|Fuchsia|\bDTV\b|SetTop|\bSTB\b|X11;\s*Linux\s*(?:armv7l|armv8l|aarch64|mips)/i;

export function isSmartTvUserAgent(ua: string): boolean {
  if (!ua) return false;
  if (/iPhone|iPad|iPod/i.test(ua)) return false;
  if (/Android/i.test(ua) && /Mobile/i.test(ua)) return false;
  return SMART_TV_UA_PATTERN.test(ua);
}

/**
 * Checks real TV firmware browser globals injected by LG webOS, NetCast,
 * Samsung Tizen, and Hisense TVs even when the browser spoofs a generic Chrome UA.
 */
export function hasSmartTvBrowserGlobal(win: unknown = typeof window !== 'undefined' ? window : undefined): boolean {
  if (!win || typeof win !== 'object') return false;
  const w = win as Record<string, unknown>;
  return Boolean(
    w.PalmSystem ||
      w.webOS ||
      w.webOSDev ||
      w.NetCastSystem ||
      w.lgSystem ||
      w.tizen ||
      w.webapis ||
      w.Hisense ||
      w.Vidaa,
  );
}

export const TV_DEVICE_PREF_KEY = 'cpm_is_tv_device_v1';

export function getRememberedTvDevice(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(TV_DEVICE_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function setRememberedTvDevice(isTv: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (isTv) localStorage.setItem(TV_DEVICE_PREF_KEY, '1');
    else localStorage.removeItem(TV_DEVICE_PREF_KEY);
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export type AppPlatformClass = 'tv' | 'ios' | 'android' | 'desktop';

export function detectPlatformClass(
  ua: string = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  search: string = typeof window !== 'undefined' ? window.location.search : '',
): AppPlatformClass {
  if (isSmartTvEnvironment(ua, search)) return 'tv';
  if (
    /iPhone|iPad|iPod/i.test(ua) ||
    (typeof navigator !== 'undefined' &&
      navigator.platform === 'MacIntel' &&
      navigator.maxTouchPoints > 1)
  ) {
    return 'ios';
  }
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

export function isSmartTvEnvironment(
  ua: string = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  search: string = typeof window !== 'undefined' ? (window.location?.search ?? '') : '',
): boolean {
  if (search) {
    try {
      const params = new URLSearchParams(search);
      if (params.get('notv') === '1') {
        return false;
      }
      if (params.get('tv') === '1' || params.get('tvlow') === '1') {
        return true;
      }
    } catch {
      // Ignore malformed query strings
    }
  }
  if (getRememberedTvDevice()) return true;
  if (isSmartTvUserAgent(ua)) return true;
  if (hasSmartTvBrowserGlobal()) return true;
  // Remote-only / no-touch / air-mouse TV browsers (e.g. TV Bro, BrowseHere, Linux TV Chromium, LG webOS spoofing desktop UA)
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    !/iPhone|iPad|iPod|Windows|Macintosh|CrOS/i.test(ua) &&
    !(/Android/i.test(ua) && /Mobile/i.test(ua))
  ) {
    const hasNoPointer = window.matchMedia('(pointer: none)').matches;
    const hasNoHover = window.matchMedia('(hover: none)').matches;
    const hasNoAnyHover = window.matchMedia('(any-hover: none)').matches;
    const noTouch = typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) === 0;
    const isAndroidWithoutMobile = /Android/i.test(ua) && !/Mobile/i.test(ua);
    const isLandscapeTvViewport =
      (window.screen?.width || window.innerWidth || 0) >= 960 &&
      (window.screen?.height || window.innerHeight || 0) >= 540;
    if (
      isLandscapeTvViewport &&
      noTouch &&
      (hasNoPointer || hasNoHover || hasNoAnyHover || isAndroidWithoutMobile)
    ) {
      return true;
    }
  }
  return false;
}

export function normalizeTvPairingCode(raw: string): string {
  const cleaned = (raw ?? '')
    .toUpperCase()
    .replace(/0/g, 'O')
    .replace(/1/g, 'I')
    .replace(/[^A-Z0-9]/g, '');
  let out = '';
  for (let i = 0; i < cleaned.length && out.length < TV_PAIRING_CODE_LEN; i++) {
    const ch = cleaned[i];
    if (TV_PAIRING_ALPHABET.includes(ch)) {
      out += ch;
    } else if (ch === 'O') {
      out += 'Q';
    } else if (ch === 'I') {
      out += 'J';
    }
  }
  return out;
}

export function isValidTvPairingCode(code: string): boolean {
  if (!code || code.length !== TV_PAIRING_CODE_LEN) return false;
  for (let i = 0; i < code.length; i++) {
    if (!TV_PAIRING_ALPHABET.includes(code[i])) return false;
  }
  return true;
}

export function generateTvPairingCode(randomFn: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < TV_PAIRING_CODE_LEN; i++) {
    const idx = Math.min(
      TV_PAIRING_ALPHABET.length - 1,
      Math.max(0, Math.floor(randomFn() * TV_PAIRING_ALPHABET.length)),
    );
    code += TV_PAIRING_ALPHABET[idx];
  }
  return code;
}

export function parseTvUrlIntent(
  search: string,
  userAgent: string,
  isTvGlobal = false,
): {
  isTvDevice: boolean;
  startInTvHost: boolean;
  pairCodeFromUrl: string | null;
} {
  const params = new URLSearchParams(search || '');
  const noTvFlag = params.get('notv');
  const tvFlag = params.get('tv');
  const tvLowFlag = params.get('tvlow');
  const pairRaw = params.get('tvpair') ?? params.get('pair') ?? '';
  const normalizedPair = normalizeTvPairingCode(pairRaw);
  const validPair = isValidTvPairingCode(normalizedPair) ? normalizedPair : null;
  if (noTvFlag === '1') {
    return {
      isTvDevice: false,
      startInTvHost: false,
      pairCodeFromUrl: validPair,
    };
  }
  const detectedTv = isTvGlobal || isSmartTvUserAgent(userAgent);
  const isTvDevice = detectedTv || tvFlag === '1' || tvLowFlag === '1';
  const startInTvHost = isTvDevice && normalizedPair.length === 0;
  return {
    isTvDevice,
    startInTvHost,
    pairCodeFromUrl: validPair,
  };
}

export function buildTvPairingDeepLink(origin: string, code: string): string {
  const cleanOrigin = (origin || '').replace(/\/+$/, '');
  const cleanCode = normalizeTvPairingCode(code);
  return `${cleanOrigin}/?tvpair=${cleanCode}`;
}

export function extractTvPairingCodeFromScan(scannedText: string): string | null {
  const trimmed = (scannedText ?? '').trim();
  if (!trimmed) return null;

  // 1. Check URL or query string (?tvpair=XXXXXX or ?pair=XXXXXX)
  try {
    const asUrl = /^https?:\/\//i.test(trimmed)
      ? new URL(trimmed)
      : trimmed.startsWith('/') || trimmed.startsWith('?')
        ? new URL(trimmed, 'https://localhost')
        : null;
    if (asUrl) {
      const fromQuery = asUrl.searchParams.get('tvpair') ?? asUrl.searchParams.get('pair');
      if (fromQuery) {
        const norm = normalizeTvPairingCode(fromQuery);
        if (isValidTvPairingCode(norm)) return norm;
      }
      if (asUrl.hash) {
        const hashMatch = asUrl.hash.match(/(?:tvpair|pair)=([A-Za-z0-9\- ]{6,10})/i);
        if (hashMatch?.[1]) {
          const norm = normalizeTvPairingCode(hashMatch[1]);
          if (isValidTvPairingCode(norm)) return norm;
        }
      }
    }
  } catch {
    // Fall back to direct query/text matching
  }

  const queryMatch = trimmed.match(/(?:tvpair|pair)=([A-Za-z0-9\- ]{6,10})/i);
  if (queryMatch?.[1]) {
    const norm = normalizeTvPairingCode(queryMatch[1]);
    if (isValidTvPairingCode(norm)) return norm;
  }

  // 2. Direct 6-character code text (e.g. "74V8MN" or "74V 8MN")
  const normDirect = normalizeTvPairingCode(trimmed);
  if (isValidTvPairingCode(normDirect) && trimmed.replace(/[^A-Za-z0-9]/g, '').length <= 8) {
    return normDirect;
  }

  return null;
}

export function formatTvPairingCodeDisplay(code: string): string {
  const norm = normalizeTvPairingCode(code);
  if (norm.length <= 3) return norm;
  return `${norm.slice(0, 3)} ${norm.slice(3)}`;
}

export function clampNumber(v: unknown, lo: number, hi: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(lo, Math.min(hi, v));
}

export function sanitizeTvInputPacket(raw: unknown): TvControllerInputPacket | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const gearRaw = o.gear;
  const gear: GearMode =
    gearRaw === 'P' || gearRaw === 'R' || gearRaw === 'N' || gearRaw === 'D' || gearRaw === 'M'
      ? gearRaw
      : 'D';
  const dtRaw = o.driveTrain;
  const driveTrain: DriveTrainMode =
    dtRaw === '2H' || dtRaw === '4H' || dtRaw === '4L' || dtRaw === 'AWD' ? dtRaw : '2H';

  return {
    seq: Math.max(0, Math.round(clampNumber(o.seq, 0, 1_000_000_000, 0))),
    ts: clampNumber(o.ts, 0, Number.MAX_SAFE_INTEGER, Date.now()),
    steer: clampNumber(o.steer, -1, 1, 0),
    throttle: clampNumber(o.throttle, 0, 1, 0),
    brake: Boolean(o.brake),
    brakePressure: clampNumber(o.brakePressure, 0, 1, o.brake ? 1 : 0),
    handbrake: Boolean(o.handbrake),
    boost: Boolean(o.boost),
    gear,
    manualGear: Math.round(clampNumber(o.manualGear, 1, 8, 1)),
    lowBeam: Boolean(o.lowBeam),
    highBeam: Boolean(o.highBeam),
    leftSignal: Boolean(o.leftSignal),
    rightSignal: Boolean(o.rightSignal),
    hazard: Boolean(o.hazard),
    horn: Boolean(o.horn),
    sportMode: Boolean(o.sportMode),
    driftAssist: Boolean(o.driftAssist),
    driveTrain,
    doorsOpen: Boolean(o.doorsOpen),
    hoodOpen: Boolean(o.hoodOpen),
    bootOpen: Boolean(o.bootOpen),
    driveCameraIdx: Math.round(clampNumber(o.driveCameraIdx, 0, 2, 0)),
  };
}

export function sanitizeTvTelemetryPacket(raw: unknown): TvTelemetryPacket | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const eng = o.engineState;
  const engineState: EngineIgnitionState =
    eng === 'running' || eng === 'cranking' || eng === 'off' ? eng : 'off';
  return {
    ts: clampNumber(o.ts, 0, Number.MAX_SAFE_INTEGER, Date.now()),
    speedKmh: Math.round(clampNumber(o.speedKmh, 0, 500, 0)),
    rpm: Math.round(clampNumber(o.rpm, 0, 16000, 0)),
    redlineRpm: Math.round(clampNumber(o.redlineRpm, 4000, 14000, 7600)),
    gearLabel: typeof o.gearLabel === 'string' && o.gearLabel.trim() ? o.gearLabel.trim().slice(0, 6) : 'P',
    engineState,
    vehicleLabel:
      typeof o.vehicleLabel === 'string' && o.vehicleLabel.trim()
        ? o.vehicleLabel.trim().slice(0, 48)
        : 'Car',
    currentArea:
      typeof o.currentArea === 'string' && o.currentArea.trim()
        ? o.currentArea.trim().slice(0, 48)
        : 'Midtown NYC',
    cityId: typeof o.cityId === 'string' && o.cityId.trim() ? o.cityId.trim().slice(0, 24) : 'nyc',
    inGarage: Boolean(o.inGarage),
    boostReserve: clampNumber(o.boostReserve, 0, 1, 1),
    fuelLevel: Math.round(clampNumber(o.fuelLevel, 0, 100, 78)),
    dirtLevel: Math.round(clampNumber(o.dirtLevel, 0, 100, 0)),
    nearCarWash: Boolean(o.nearCarWash),
    isWashing: Boolean(o.isWashing),
    carWashProgress: clampNumber(o.carWashProgress, 0, 1, 0),
    isFlipped: Boolean(o.isFlipped),
    driveCameraIdx: Math.round(clampNumber(o.driveCameraIdx, 0, 2, 0)),
    inOnlineRoom: Boolean(o.inOnlineRoom),
    onlineRoomCount:
      typeof o.onlineRoomCount === 'number' && Number.isFinite(o.onlineRoomCount)
        ? Math.max(0, Math.round(o.onlineRoomCount))
        : 0,
    onlineRoomLabel:
      typeof o.onlineRoomLabel === 'string' && o.onlineRoomLabel.trim()
        ? o.onlineRoomLabel.trim().slice(0, 48)
        : undefined,
    launchError:
      typeof o.launchError === 'string' && o.launchError.trim()
        ? o.launchError.trim().slice(0, 140)
        : undefined,
    tvScreenMode:
      o.tvScreenMode === 'menu' || o.tvScreenMode === 'view3d' || o.tvScreenMode === 'driving'
        ? o.tvScreenMode
        : undefined,
    tvMenuTab:
      o.tvMenuTab === 'home' ||
      o.tvMenuTab === 'cars' ||
      o.tvMenuTab === 'world' ||
      o.tvMenuTab === 'friends' ||
      o.tvMenuTab === 'drive'
        ? o.tvMenuTab
        : undefined,
    tvMenuPrompt: o.tvMenuPrompt === 'friend_id' ? 'friend_id' : undefined,
    tvNotice:
      typeof o.tvNotice === 'string' && o.tvNotice.trim()
        ? o.tvNotice.trim().slice(0, 120)
        : undefined,
    onFoot: Boolean(o.onFoot),
    nearDriverDoor: Boolean(o.nearDriverDoor),
    playerMode:
      typeof o.playerMode === 'string' && o.playerMode.trim()
        ? o.playerMode.trim().slice(0, 24)
        : undefined,
    doorsOpen: Boolean(o.doorsOpen),
    hoodOpen: Boolean(o.hoodOpen),
    bootOpen: Boolean(o.bootOpen),
  };
}

export function sanitizeTvProfileSyncPayload(raw: unknown): TvProfileSyncPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const displayName =
    typeof o.displayName === 'string' && o.displayName.trim()
      ? o.displayName.trim().slice(0, 28)
      : 'Driver';
  const avatarId =
    typeof o.avatarId === 'string' && o.avatarId.trim()
      ? o.avatarId.trim().slice(0, 48)
      : 'modular_male_01';
  const rawPid = typeof o.playerId === 'string' ? o.playerId.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
  const playerId = rawPid.slice(0, 12) || 'DRIVER';
  const signedInEmail =
    typeof o.signedInEmail === 'string' && o.signedInEmail.trim()
      ? o.signedInEmail.trim().slice(0, 96)
      : null;
  const authProvider: AuthProviderKind | null =
    o.authProvider === 'google' || o.authProvider === 'email' || o.authProvider === 'both'
      ? o.authProvider
      : null;

  const ownedCars: TvOwnedCarSummary[] = [];
  if (Array.isArray(o.ownedCars)) {
    for (const item of o.ownedCars.slice(0, 32)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const safeVeh = sanitizeVehicleExchangePayload(rec.vehicle);
      if (!safeVeh) continue;
      ownedCars.push({
        carId: safeVeh.carId,
        name: safeVeh.name,
        brand: safeVeh.brand,
        horsepower: safeVeh.horsepower,
        drivetrain: safeVeh.drivetrain,
        paintHex: safeVeh.paintHex,
        vehicle: safeVeh,
      });
    }
  }

  const catalogCars: TvCatalogCarSummary[] = [];
  if (Array.isArray(o.catalogCars)) {
    for (const item of o.catalogCars.slice(0, 48)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const safeVeh = sanitizeVehicleExchangePayload(rec.vehicle);
      if (!safeVeh) continue;
      catalogCars.push({
        carId: safeVeh.carId,
        name: safeVeh.name,
        brand: safeVeh.brand,
        horsepower: safeVeh.horsepower,
        drivetrain: safeVeh.drivetrain,
        paintHex: safeVeh.paintHex,
        priceNaira:
          typeof rec.priceNaira === 'number' && Number.isFinite(rec.priceNaira)
            ? Math.max(0, Math.round(rec.priceNaira))
            : 0,
        priceCoins:
          typeof rec.priceCoins === 'number' && Number.isFinite(rec.priceCoins)
            ? Math.max(0, Math.round(rec.priceCoins))
            : 0,
        owned: Boolean(rec.owned),
        vehicle: safeVeh,
      });
    }
  }

  const selectedCarId =
    typeof o.selectedCarId === 'string' && o.selectedCarId.trim()
      ? o.selectedCarId.trim().slice(0, 64)
      : ownedCars[0]?.carId || '';

  return {
    displayName,
    avatarId,
    playerId,
    signedInEmail,
    authProvider,
    selectedCarId,
    ownedCars,
    catalogCars: catalogCars.length > 0 ? catalogCars : undefined,
    cash: typeof o.cash === 'number' && Number.isFinite(o.cash) ? Math.max(0, Math.round(o.cash)) : 0,
    coins: typeof o.coins === 'number' && Number.isFinite(o.coins) ? Math.max(0, Math.round(o.coins)) : 0,
  };
}

/**
 * Computes steering (-1 full left .. +1 full right) along a curved vertical thumb arc
 * matching the phone landscape controller reference (sliding thumb up steers left,
 * sliding down steers right, or pulling horizontally also sweeps naturally).
 */
export function computeSteerFromArcPointer(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  deadzone = 0.08,
): number {
  const h = Math.max(40, rect.height);
  const w = Math.max(40, rect.width);
  const relY = (clientY - (rect.top + h * 0.5)) / (h * 0.42);
  const relX = (clientX - (rect.left + w * 0.5)) / (w * 0.45);
  // Upward thumb travel (-relY < 0 -> negative steer = left), downward = right
  // Slight horizontal assist when dragging along the curved outer arc
  const raw = clampNumber(relY + relX * 0.16, -1, 1, 0);
  if (Math.abs(raw) <= deadzone) return 0;
  const sign = Math.sign(raw);
  return sign * ((Math.abs(raw) - deadzone) / (1 - deadzone));
}

export function createDefaultTvControllerInput(): TvControllerInputPacket {
  return {
    seq: 0,
    ts: Date.now(),
    steer: 0,
    throttle: 0,
    brake: false,
    brakePressure: 0,
    handbrake: false,
    boost: false,
    gear: 'D',
    manualGear: 1,
    lowBeam: false,
    highBeam: false,
    leftSignal: false,
    rightSignal: false,
    hazard: false,
    horn: false,
    sportMode: false,
    driftAssist: false,
    driveTrain: '2H',
    doorsOpen: false,
    hoodOpen: false,
    bootOpen: false,
    driveCameraIdx: 0,
  };
}

export const TV_CITY_SHORTCUTS: ReadonlyArray<{ id: CityId; label: string }> = [
  { id: 'nyc', label: 'Midtown NYC' },
  { id: 'miami', label: 'Miami Beach' },
  { id: 'ocean-drive', label: 'Ocean Drive' },
  { id: 'metropolis', label: 'Metropolis' },
  { id: 'rise-circuit', label: 'RISE Circuit' },
];
