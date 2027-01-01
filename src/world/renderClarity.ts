export interface FogDensityParams {
  storm: number;
  daylight: number;
  renderDistance: number;
}

/**
 * Computes exponential scene fog density.
 * Daytime clear weather uses 0 density across all cities so skylines, streets,
 * and vehicles remain razor-sharp with zero early-morning dew or grey haze.
 */
export function computeAtmosphereFogDensity({
  storm,
  daylight,
  renderDistance,
}: FogDensityParams): number {
  const clampedDist = Math.max(100, Math.min(2000, renderDistance));
  const distNorm = Math.max(0, Math.min(1, (2000 - clampedDist) / 1900));
  if (storm > 0.05) {
    return 0.00006 + Math.pow(distNorm, 2.0) * 0.00006;
  }
  if (daylight > 0.25) {
    return 0;
  }
  return 0.00001;
}

export interface DeviceDrawDistanceProfile {
  cameraFar: number;
  fogNear: number;
  fogFar: number;
}

/**
 * Per-platform view distance and smooth CPM-style atmospheric fog fade
 * so distant districts stream cleanly within a responsive horizon instead of
 * rendering 3-6 km offscreen city geometry that causes lag on phones and Smart TVs.
 */
export function getDeviceDrawDistanceProfile(opts: {
  isSmartTv?: boolean;
  isIOS?: boolean;
  isAndroid?: boolean;
}): DeviceDrawDistanceProfile {
  if (opts.isSmartTv) {
    return { cameraFar: 400, fogNear: 150, fogFar: 380 };
  }
  if (opts.isIOS) {
    return { cameraFar: 820, fogNear: 330, fogFar: 780 };
  }
  if (opts.isAndroid) {
    return { cameraFar: 940, fogNear: 390, fogFar: 900 };
  }
  return { cameraFar: 1380, fogNear: 580, fogFar: 1320 };
}

/**
 * Computes the runtime camera far plane and matching fog distances from both
 * the device cap and user graphics slider, while ensuring the 220m garage dome stays unclipped.
 */
export function computeEffectiveDrawDistance(opts: {
  profile: DeviceDrawDistanceProfile;
  renderDistanceSetting: number;
  garageLocked: boolean;
  storm?: number;
}): DeviceDrawDistanceProfile {
  const sliderDist = Math.max(
    180,
    Math.min(2000, Number.isFinite(opts.renderDistanceSetting) ? opts.renderDistanceSetting : 1000),
  );
  const cameraFar = opts.garageLocked
    ? Math.max(480, opts.profile.cameraFar)
    : Math.max(
        340,
        Math.min(
          opts.profile.cameraFar,
          Math.max(opts.profile.cameraFar * 0.56, sliderDist * 0.92),
        ),
      );
  const stormScale = (opts.storm ?? 0) > 0.05 ? 0.72 : 1.0;
  const fogFar = Math.min(opts.profile.fogFar, cameraFar * 0.95) * stormScale;
  const fogNear = Math.min(opts.profile.fogNear, fogFar * 0.62) * stormScale;
  return {
    cameraFar: Math.round(cameraFar),
    fogNear: Math.round(fogNear),
    fogFar: Math.round(fogFar),
  };
}

export interface TargetPixelRatioParams {
  isSoftwareGl: boolean;
  isIOS: boolean;
  isMobile: boolean;
  isSmartTv?: boolean;
  garageLocked: boolean;
  devicePixelRatio: number;
  resolutionPercent: number;
  viewportWidth?: number;
  viewportHeight?: number;
}

/**
 * Computes a crisp yet mobile-safe WebGL pixel ratio.
 * Smart TVs strictly cap the actual WebGL backbuffer to <= 720x405 (0.375x on 1080p,
 * 0.1875x on 4K) so low-VRAM TV GPUs like LG webOS never run out of memory.
 */
export function computeTargetRenderPixelRatio({
  isSoftwareGl,
  isIOS,
  isMobile,
  isSmartTv = false,
  garageLocked,
  devicePixelRatio,
  resolutionPercent,
  viewportWidth = 0,
  viewportHeight = 0,
}: TargetPixelRatioParams): number {
  if (isSmartTv) {
    const resScale = Math.max(0.35, Math.min(0.75, resolutionPercent / 100));
    let tvCap = Math.min(0.75, resScale);
    if (viewportWidth > 0 && viewportHeight > 0) {
      const capW = 720 / viewportWidth;
      const capH = 405 / viewportHeight;
      tvCap = Math.min(tvCap, capW, capH);
    }
    return Math.max(0.15, Math.min(0.75, tvCap));
  }
  if (isSoftwareGl) return 1;
  const dpr = Math.max(1, Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1);
  const maxDpr = garageLocked
    ? isIOS
      ? 1.45
      : isMobile
        ? 1.5
        : 2.0
    : isIOS
      ? 1.4
      : isMobile
        ? 1.45
        : 1.9;
  const baseDpr = Math.min(dpr, maxDpr);
  const resScale = Math.max(0.65, Math.min(1, resolutionPercent / 100));
  const minDpr = isIOS || isMobile ? Math.min(dpr, 1.25) : 1.0;
  return Math.max(minDpr, Math.min(maxDpr, baseDpr * resScale));
}

export interface CityVegetationBudget {
  maxShrubs: number;
  maxGrass: number;
  nearMax: number;
  atlasSize: number;
}

export function getCityVegetationBudget(opts: {
  desk: boolean;
  isIOS: boolean;
  isSmartTv?: boolean;
}): CityVegetationBudget {
  if (opts.isSmartTv) {
    return {
      maxShrubs: 16,
      maxGrass: 16,
      nearMax: 4,
      atlasSize: 128,
    };
  }
  if (opts.desk) {
    return {
      maxShrubs: 6000,
      maxGrass: 24000,
      nearMax: 420,
      atlasSize: 2048,
    };
  }
  if (opts.isIOS) {
    return {
      maxShrubs: 220,
      maxGrass: 350,
      nearMax: 24,
      atlasSize: 512,
    };
  }
  return {
    maxShrubs: 400,
    maxGrass: 700,
    nearMax: 36,
    atlasSize: 1024,
  };
}
