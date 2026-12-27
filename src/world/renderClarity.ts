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

export interface TargetPixelRatioParams {
  isSoftwareGl: boolean;
  isIOS: boolean;
  isMobile: boolean;
  isSmartTv?: boolean;
  garageLocked: boolean;
  devicePixelRatio: number;
  resolutionPercent: number;
}

/**
 * Computes a crisp yet mobile-safe WebGL pixel ratio.
 * Smart TVs strictly stay at 1.0x DPR (so 1080p/4K TVs never exhaust GPU memory),
 * while phones use crisp Retina DPR without MSAA framebuffer OOM.
 */
export function computeTargetRenderPixelRatio({
  isSoftwareGl,
  isIOS,
  isMobile,
  isSmartTv = false,
  garageLocked,
  devicePixelRatio,
  resolutionPercent,
}: TargetPixelRatioParams): number {
  if (isSoftwareGl) return 1;
  if (isSmartTv) {
    const resScale = Math.max(0.65, Math.min(1, resolutionPercent / 100));
    return Math.max(0.75, Math.min(1, resScale));
  }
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
      maxShrubs: 160,
      maxGrass: 240,
      nearMax: 18,
      atlasSize: 512,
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
