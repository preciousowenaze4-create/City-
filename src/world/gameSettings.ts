export type SteerMode = 'arrow' | 'wheel' | 'tilt';
export type SpeedUnit = 'kph' | 'mph';
export type GraphicsQualityPreset = 'fast' | 'low' | 'medium' | 'high' | 'ultra';
export type ShadowQualityLevel = 'off' | 'low' | 'medium' | 'high';
export type FrameRateLimit = 30 | 45 | 60 | 90 | 120;
export type TimeLightingPreset = 'night' | 'evening' | 'day' | 'cycle';
export type CarDrivetrainOption = 'AWD' | 'RWD' | 'FWD';
export type IncomingCallsPolicy = 'everyone' | 'friends' | 'nobody';
export type ColorFilterPreset = 'default' | 'vivid' | 'warm' | 'cool' | 'noir';
export type AppLanguage = 'en' | 'es' | 'fr' | 'pt' | 'de' | 'ar';

export const APP_LANGUAGE_OPTIONS: ReadonlyArray<{
  code: AppLanguage;
  label: string;
  tag: string;
}> = [
  { code: 'en', label: 'English', tag: 'EN' },
  { code: 'es', label: 'Español', tag: 'ES' },
  { code: 'fr', label: 'Français', tag: 'FR' },
  { code: 'pt', label: 'Português', tag: 'PT' },
  { code: 'de', label: 'Deutsch', tag: 'DE' },
  { code: 'ar', label: 'العربية', tag: 'AR' },
];

export interface HudWidgetLayout {
  x: number; // px offset from default anchor
  y: number; // px offset from default anchor
  scale: number; // 0.75 .. 1.35
}

export type HudWidgetKey = 'steer' | 'cluster' | 'actions' | 'pedals' | 'shifter';

export interface GameSettings {
  interface: {
    steerMode: SteerMode;
    language: AppLanguage;
    steeringSensitivity: number; // 10 .. 150 (%)
    showFps: boolean;
    darkButtons: boolean;
    speedUnit: SpeedUnit;
    analogAccelerator: boolean;
    analogClutch: boolean;
    analogBrake: boolean;
    hudLayout: Record<HudWidgetKey, HudWidgetLayout>;
  };
  graphics: {
    quality: GraphicsQualityPreset;
    resolution: number; // 20 .. 100 (%)
    renderDistance: number; // 100 .. 2000
    propsDistance: number; // 20 .. 400
    carDetailsDistance: number; // 10 .. 200
    frameRate: FrameRateLimit;
    shadows: ShadowQualityLevel;
    shadowDistance: number; // 20 .. 200
    cameraEffects: number; // 0 .. 100 (%)
    timePreset: TimeLightingPreset;
    antiAliasing: boolean;
    ambientOcclusion: boolean;
    bloom: boolean;
    showMirrors: boolean;
    hideSkidmarks: boolean;
    motionBlur: boolean;
    vignette: boolean;
    hideSmoke: boolean;
    vfx: boolean;
    colorCorrection: {
      enabled: boolean;
      preset: ColorFilterPreset;
      brightness: number; // 70 .. 130 (%)
      contrast: number; // 70 .. 130 (%)
      saturation: number; // 0 .. 160 (%)
    };
  };
  car: {
    abs: boolean;
    tcs: boolean;
    esp: boolean;
    stabilization: boolean;
    automatic: boolean;
    speedAdaptiveSteering: boolean;
    drivetrain: CarDrivetrainOption;
    parktronic: boolean;
    driftMode: boolean;
  };
  other: {
    pedestrianDensity: number; // 0 .. 100 (%)
    trafficCarDensity: number; // 0 .. 100 (%)
    soundVolume: number; // 0 .. 100 (%)
    ambienceVolume: number; // 0 .. 100 (%)
    carVolume: number; // 0 .. 100 (%)
    uiVolume: number; // 0 .. 100 (%)
    sfxVolume: number; // 0 .. 100 (%)
    tiresVolume: number; // 0 .. 100 (%)
    musicVolume: number; // 0 .. 100 (%)
    ignoreFriendRequest: boolean;
    ignoreRacingRequest: boolean;
    ignoreCarSaleTrade: boolean;
    hideChat: boolean;
    hidePlayersNicknames: boolean;
    voiceChat: boolean;
    voiceReduction: boolean;
    incomingCalls: IncomingCallsPolicy;
    gamepad: boolean;
    pairAnimations: boolean;
  };
}

export const DEFAULT_HUD_LAYOUT: Record<HudWidgetKey, HudWidgetLayout> = {
  steer: { x: 0, y: 0, scale: 1 },
  cluster: { x: 0, y: 0, scale: 1 },
  actions: { x: 0, y: 0, scale: 1 },
  pedals: { x: 0, y: 0, scale: 1 },
  shifter: { x: 0, y: 0, scale: 1 },
};

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  interface: {
    steerMode: 'wheel',
    language: 'en',
    steeringSensitivity: 50,
    showFps: false,
    darkButtons: false,
    speedUnit: 'kph',
    analogAccelerator: false,
    analogClutch: false,
    analogBrake: false,
    hudLayout: {
      steer: { ...DEFAULT_HUD_LAYOUT.steer },
      cluster: { ...DEFAULT_HUD_LAYOUT.cluster },
      actions: { ...DEFAULT_HUD_LAYOUT.actions },
      pedals: { ...DEFAULT_HUD_LAYOUT.pedals },
      shifter: { ...DEFAULT_HUD_LAYOUT.shifter },
    },
  },
  graphics: {
    quality: 'high',
    resolution: 100,
    renderDistance: 1200,
    propsDistance: 220,
    carDetailsDistance: 120,
    frameRate: 60,
    shadows: 'high',
    shadowDistance: 72,
    cameraEffects: 100,
    timePreset: 'day',
    antiAliasing: true,
    ambientOcclusion: true,
    bloom: false,
    showMirrors: false,
    hideSkidmarks: false,
    motionBlur: false,
    vignette: false,
    hideSmoke: false,
    vfx: true,
    colorCorrection: {
      enabled: false,
      preset: 'default',
      brightness: 100,
      contrast: 100,
      saturation: 100,
    },
  },
  car: {
    abs: true,
    tcs: true,
    esp: true,
    stabilization: true,
    automatic: true,
    speedAdaptiveSteering: true,
    drivetrain: 'RWD',
    parktronic: true,
    driftMode: false,
  },
  other: {
    pedestrianDensity: 50,
    trafficCarDensity: 70,
    soundVolume: 90,
    ambienceVolume: 75,
    carVolume: 88,
    uiVolume: 80,
    sfxVolume: 92,
    tiresVolume: 90,
    musicVolume: 70,
    ignoreFriendRequest: false,
    ignoreRacingRequest: false,
    ignoreCarSaleTrade: false,
    hideChat: false,
    hidePlayersNicknames: false,
    voiceChat: true,
    voiceReduction: true,
    incomingCalls: 'everyone',
    gamepad: false,
    pairAnimations: true,
  },
};

const STORAGE_KEY = 'city_online_game_settings_v1';
const SETTINGS_SCHEMA_VERSION = 12;

export function isMobileUserAgent(
  ua = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  platform = typeof navigator !== 'undefined' ? navigator.platform : '',
  maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
): boolean {
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1);
  return isIOS || /Mobi|Android/i.test(ua);
}

export function detectDefaultGameSettings(
  isMobile = isMobileUserAgent(),
  isSmartTv = typeof navigator !== 'undefined' &&
    !/iPhone|iPad|iPod/i.test(navigator.userAgent) &&
    !(/Android/i.test(navigator.userAgent) && /Mobile/i.test(navigator.userAgent)) &&
    /SmartTV|SMART-TV|Tizen|Web0S|WEBOS|NetCast|HbbTV|VIDAA|BRAVIA|GoogleTV|Android TV|\bAFT[A-Z0-9]+\b|CrKey|Roku|Viera|Hisense|Philips|PhilipsTV|Toshiba|MiTV|MIBOX|SHIELD|TCL|Skyworth|Leanback|Large Screen|NetTV|CE-HTML|Opera TV|Vewd|InettvBrowser|NetRange|AppleTV|Xbox|PlayStation/i.test(
      navigator.userAgent,
    ),
): GameSettings {
  const base: GameSettings =
    typeof structuredClone === 'function'
      ? structuredClone(DEFAULT_GAME_SETTINGS)
      : (JSON.parse(JSON.stringify(DEFAULT_GAME_SETTINGS)) as GameSettings);
  if (isSmartTv) {
    return {
      ...base,
      graphics: {
        ...base.graphics,
        quality: 'low',
        resolution: 85,
        renderDistance: 460,
        propsDistance: 80,
        carDetailsDistance: 65,
        frameRate: 30,
        shadows: 'off',
        shadowDistance: 32,
        antiAliasing: false,
        ambientOcclusion: false,
        bloom: false,
        motionBlur: false,
        vignette: false,
        vfx: false,
      },
      other: {
        ...base.other,
        pedestrianDensity: 6,
        trafficCarDensity: 12,
      },
    };
  }
  if (!isMobile) return base;
  return {
    ...base,
    graphics: {
      ...base.graphics,
      quality: 'medium',
      resolution: 100,
      renderDistance: 560,
      propsDistance: 100,
      carDetailsDistance: 85,
      frameRate: 60,
      shadows: 'off',
      shadowDistance: 48,
      antiAliasing: false,
      ambientOcclusion: false,
      bloom: false,
      motionBlur: false,
      vignette: false,
    },
    other: {
      ...base.other,
      pedestrianDensity: 10,
      trafficCarDensity: 24,
    },
  };
}

type PersistedSettingsPayload = Partial<GameSettings> & { __version?: number };

function mergeSettings(raw: Partial<GameSettings> | null | undefined): GameSettings {
  if (!raw) return detectDefaultGameSettings();
  return {
    interface: {
      ...DEFAULT_GAME_SETTINGS.interface,
      ...(raw.interface ?? {}),
      hudLayout: {
        steer: { ...DEFAULT_HUD_LAYOUT.steer, ...(raw.interface?.hudLayout?.steer ?? {}) },
        cluster: { ...DEFAULT_HUD_LAYOUT.cluster, ...(raw.interface?.hudLayout?.cluster ?? {}) },
        actions: { ...DEFAULT_HUD_LAYOUT.actions, ...(raw.interface?.hudLayout?.actions ?? {}) },
        pedals: { ...DEFAULT_HUD_LAYOUT.pedals, ...(raw.interface?.hudLayout?.pedals ?? {}) },
        shifter: { ...DEFAULT_HUD_LAYOUT.shifter, ...(raw.interface?.hudLayout?.shifter ?? {}) },
      },
    },
    graphics: {
      ...DEFAULT_GAME_SETTINGS.graphics,
      ...(raw.graphics ?? {}),
      colorCorrection: {
        ...DEFAULT_GAME_SETTINGS.graphics.colorCorrection,
        ...(raw.graphics?.colorCorrection ?? {}),
      },
    },
    car: {
      ...DEFAULT_GAME_SETTINGS.car,
      ...(raw.car ?? {}),
    },
    other: {
      ...DEFAULT_GAME_SETTINGS.other,
      ...(raw.other ?? {}),
    },
  };
}

let cachedSettings: GameSettings | null = null;
const listeners = new Set<(settings: GameSettings) => void>();
let persistTimerId: number | null = null;
let flushListenersBound = false;

function writeSettingsToStorage(settings: GameSettings): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: PersistedSettingsPayload = {
      ...settings,
      __version: SETTINGS_SCHEMA_VERSION,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function flushGameSettings(): void {
  if (persistTimerId !== null && typeof window !== 'undefined') {
    window.clearTimeout(persistTimerId);
    persistTimerId = null;
  }
  if (cachedSettings) {
    writeSettingsToStorage(cachedSettings);
  }
}

function schedulePersistSettings(): void {
  if (typeof window === 'undefined') return;
  if (!flushListenersBound) {
    flushListenersBound = true;
    window.addEventListener('pagehide', flushGameSettings);
    window.addEventListener('beforeunload', flushGameSettings);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushGameSettings();
    });
  }
  if (persistTimerId !== null) {
    window.clearTimeout(persistTimerId);
  }
  persistTimerId = window.setTimeout(() => {
    persistTimerId = null;
    if (cachedSettings) {
      writeSettingsToStorage(cachedSettings);
    }
  }, 60);
}

export function getGameSettings(): GameSettings {
  if (cachedSettings) return cachedSettings;
  if (typeof window === 'undefined') {
    cachedSettings = detectDefaultGameSettings(false);
    return cachedSettings;
  }
  const onMobile = isMobileUserAgent();
  try {
    const rawStr = window.localStorage.getItem(STORAGE_KEY);
    if (!rawStr) {
      cachedSettings = detectDefaultGameSettings(onMobile);
      writeSettingsToStorage(cachedSettings);
      return cachedSettings;
    }
    const parsed = JSON.parse(rawStr) as PersistedSettingsPayload;
    const merged = mergeSettings(parsed);
    const prevVersion = parsed.__version ?? 1;
    if (prevVersion < SETTINGS_SCHEMA_VERSION) {
      if (merged.graphics.timePreset === 'cycle') {
        merged.graphics.timePreset = 'day';
      }
      if (onMobile) {
        merged.graphics.quality = 'medium';
        merged.graphics.resolution = 100;
        merged.graphics.renderDistance = Math.min(Math.max(merged.graphics.renderDistance, 560), 680);
        merged.graphics.propsDistance = Math.min(merged.graphics.propsDistance, 110);
        merged.graphics.carDetailsDistance = Math.min(merged.graphics.carDetailsDistance, 85);
        merged.graphics.shadows = 'off';
        merged.graphics.shadowDistance = Math.min(Math.max(merged.graphics.shadowDistance, 42), 54);
        merged.graphics.ambientOcclusion = false;
        merged.graphics.antiAliasing = false;
        merged.other.pedestrianDensity = Math.min(merged.other.pedestrianDensity, 15);
        merged.other.trafficCarDensity = Math.min(merged.other.trafficCarDensity, 35);
      } else if (prevVersion < 4) {
        merged.graphics.resolution = 100;
        if (merged.graphics.shadows === 'off' || merged.graphics.shadows === 'low' || merged.graphics.shadows === 'medium') {
          merged.graphics.shadows = 'high';
        }
        merged.graphics.shadowDistance = Math.min(merged.graphics.shadowDistance, 78);
        merged.graphics.ambientOcclusion = true;
        merged.graphics.antiAliasing = true;
      }
      if (prevVersion < 6) {
        merged.other.soundVolume = Math.max(merged.other.soundVolume, 90);
        merged.other.carVolume = Math.max(merged.other.carVolume, 88);
        merged.other.sfxVolume = Math.max(merged.other.sfxVolume, 92);
        merged.other.tiresVolume = Math.max(merged.other.tiresVolume, 90);
        merged.other.ambienceVolume = Math.max(merged.other.ambienceVolume, 75);
      }
      merged.graphics.bloom = false;
      merged.graphics.vignette = false;
      merged.graphics.motionBlur = false;
      cachedSettings = merged;
      writeSettingsToStorage(merged);
      return cachedSettings;
    }
    cachedSettings = merged;
  } catch {
    cachedSettings = detectDefaultGameSettings(onMobile);
  }
  return cachedSettings;
}

export function updateGameSettings(
  updater: (prev: GameSettings) => GameSettings,
): GameSettings {
  const next = mergeSettings(updater(getGameSettings()));
  cachedSettings = next;
  schedulePersistSettings();
  listeners.forEach((fn) => fn(next));
  return next;
}

export function replaceGameSettingsFromSnapshot(raw: unknown): GameSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return getGameSettings();
  }
  const next = mergeSettings(raw as Partial<GameSettings>);
  cachedSettings = next;
  writeSettingsToStorage(next);
  listeners.forEach((fn) => fn(next));
  return next;
}

export function resetGameSettingsToDefaults(): GameSettings {
  const next = detectDefaultGameSettings();
  cachedSettings = next;
  writeSettingsToStorage(next);
  listeners.forEach((fn) => fn(next));
  return next;
}

export function subscribeGameSettings(
  fn: (settings: GameSettings) => void,
): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function applyGraphicsQualityPreset(
  prev: GameSettings['graphics'],
  preset: GraphicsQualityPreset,
): GameSettings['graphics'] {
  switch (preset) {
    case 'fast':
      return {
        ...prev,
        quality: 'fast',
        resolution: 80,
        renderDistance: 420,
        propsDistance: 70,
        carDetailsDistance: 45,
        frameRate: 30,
        shadows: 'off',
        shadowDistance: 45,
        antiAliasing: false,
        ambientOcclusion: false,
        bloom: false,
        motionBlur: false,
      };
    case 'low':
      return {
        ...prev,
        quality: 'low',
        resolution: 100,
        renderDistance: 600,
        propsDistance: 110,
        carDetailsDistance: 70,
        frameRate: 45,
        shadows: 'low',
        shadowDistance: 50,
        antiAliasing: false,
        ambientOcclusion: false,
        bloom: false,
      };
    case 'medium':
      return {
        ...prev,
        quality: 'medium',
        resolution: 100,
        renderDistance: 900,
        propsDistance: 150,
        carDetailsDistance: 100,
        frameRate: 60,
        shadows: 'medium',
        shadowDistance: 65,
        antiAliasing: true,
        ambientOcclusion: false,
        bloom: false,
      };
    case 'high':
      return {
        ...prev,
        quality: 'high',
        resolution: 100,
        renderDistance: 1450,
        propsDistance: 280,
        carDetailsDistance: 150,
        frameRate: 60,
        shadows: 'high',
        shadowDistance: 140,
        antiAliasing: true,
        ambientOcclusion: true,
        bloom: false,
        vignette: false,
        motionBlur: false,
      };
    case 'ultra':
      return {
        ...prev,
        quality: 'ultra',
        resolution: 100,
        renderDistance: 2000,
        propsDistance: 400,
        carDetailsDistance: 200,
        frameRate: 120,
        shadows: 'high',
        shadowDistance: 200,
        antiAliasing: true,
        ambientOcclusion: true,
        bloom: false,
        vignette: false,
        motionBlur: false,
        showMirrors: true,
      };
  }
}

let uiAudioCtx: AudioContext | null = null;
let lastUiClickAtMs = 0;
export function playUiClickSound(): void {
  if (typeof window === 'undefined') return;
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (nowMs - lastUiClickAtMs < 48) return;
  lastUiClickAtMs = nowMs;
  const s = getGameSettings();
  const vol = (s.other.soundVolume / 100) * (s.other.uiVolume / 100);
  if (vol <= 0.01) return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!uiAudioCtx || uiAudioCtx.state === 'closed') {
      uiAudioCtx = new AudioCtx({ latencyHint: 'playback' });
    }
    if (uiAudioCtx.state === 'suspended') {
      void uiAudioCtx.resume().catch(() => {});
      return;
    }
    if (uiAudioCtx.state !== 'running') return;
    const now = uiAudioCtx.currentTime;
    const osc = uiAudioCtx.createOscillator();
    const gain = uiAudioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.03);
    gain.gain.setValueAtTime(0.065 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.034);
    osc.connect(gain);
    gain.connect(uiAudioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.038);
  } catch {
    // Ignore audio errors
  }
}
