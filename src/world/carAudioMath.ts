import type { VehicleAudioClips } from './vehicleCapabilities';

export type EngineStemKey =
  | 'idle'
  | 'onLow'
  | 'onHigh'
  | 'offLow'
  | 'offHigh'
  | 'limiter';

export interface StemMixResult {
  safeRpm: number;
  idleWeight: number;
  onLowWeight: number;
  onHighWeight: number;
  offLowWeight: number;
  offHighWeight: number;
  limiterWeight: number;
  rates: Record<EngineStemKey, number>;
  busGain: number;
  filterHz: number;
}

export function clampNumber(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function equalPowerCrossfade(
  value: number,
  start: number,
  end: number,
): [number, number] {
  const x = clampNumber((value - start) / Math.max(1e-5, end - start), 0, 1);
  const a = Math.cos((1 - x) * 0.5 * Math.PI);
  const b = Math.cos(x * 0.5 * Math.PI);
  return [a < 1e-6 ? 0 : a, b < 1e-6 ? 0 : b];
}

/**
 * Equal-power crossfade weights across ascending RPM-tagged real engine loops.
 * At most two adjacent loops have non-zero weight and w_i^2 + w_{i+1}^2 = 1.
 */
export function computeMultiBandWeights(
  rpm: number,
  loops: readonly { rpm: number }[],
): number[] {
  const n = loops.length;
  const weights = new Array<number>(n).fill(0);
  if (n === 0) return weights;
  if (n === 1 || !(rpm > loops[0].rpm)) {
    weights[0] = 1;
    return weights;
  }
  if (rpm >= loops[n - 1].rpm) {
    weights[n - 1] = 1;
    return weights;
  }
  let i = 0;
  while (i < n - 2 && rpm >= loops[i + 1].rpm) i++;
  const span = Math.max(1e-3, loops[i + 1].rpm - loops[i].rpm);
  const t = clampNumber((rpm - loops[i].rpm) / span, 0, 1);
  weights[i] = Math.cos(t * 0.5 * Math.PI);
  weights[i + 1] = Math.sin(t * 0.5 * Math.PI);
  return weights;
}

/**
 * Equal-power on-throttle vs off-throttle layer weights from smoothed engine load (0..1).
 */
export function computeLoadWeights(load: number): { on: number; off: number } {
  const l = clampNumber(Number.isFinite(load) ? load : 0, 0, 1);
  return {
    on: Math.sin(l * 0.5 * Math.PI),
    off: Math.cos(l * 0.5 * Math.PI),
  };
}

/**
 * Computes strictly-calibrated playback rates and equal-power crossfade weights
 * for each engine stem given RPM, throttle load, and measured stem reference RPMs.
 */
export function computeEngineStemMix(params: {
  rpm: number;
  throttle: number;
  smoothedLoad: number;
  idleRpm: number;
  redlineRpm: number;
  stemRpms?: VehicleAudioClips['stemRpms'];
  inGear?: boolean;
  sportMode?: boolean;
}): StemMixResult {
  const {
    rpm,
    throttle,
    smoothedLoad,
    idleRpm,
    redlineRpm,
    stemRpms,
    inGear = false,
    sportMode = false,
  } = params;

  const refIdle = stemRpms?.idle ?? idleRpm;
  const refOnLow = stemRpms?.onLow ?? 2400;
  const refOnHigh = stemRpms?.onHigh;
  const refOffLow = stemRpms?.offLow ?? refOnLow;
  const refOffHigh = stemRpms?.offHigh ?? refOnHigh ?? 4760;

  const safeRpm = clampNumber(rpm, idleRpm * 0.88, redlineRpm + 250);
  const loadInput = clampNumber(throttle, 0, 1);

  const rpmNorm = clampNumber(
    (safeRpm - idleRpm) / Math.max(1200, redlineRpm - idleRpm),
    0,
    1,
  );
  const busGain =
    (0.84 + rpmNorm * 0.24 + smoothedLoad * 0.14) *
    (inGear ? 1.05 : 1.0) *
    (sportMode ? 1.06 : 1.0);

  if (refOnHigh == null) {
    // Single-voice CPM architecture: calm idle crossfading cleanly into single signature engine voice
    const [driveWeight, idleWeight] = equalPowerCrossfade(
      safeRpm,
      idleRpm + 70,
      idleRpm + 480,
    );
    const engineRate = clampNumber(Math.pow(safeRpm / refOnLow, 0.84), 0.44, 3.4);
    const idleRate = clampNumber(1.0 + Math.max(0, (safeRpm - idleRpm) / idleRpm) * 0.24, 1.0, 1.18);
    const loadPresence = 0.74 + smoothedLoad * 0.26 + (inGear ? 0.03 : 0) + (sportMode ? 0.04 : 0);
    const filterHz = 3600 + rpmNorm * 6200 + smoothedLoad * 7200 + (sportMode ? 600 : 0);
    return {
      safeRpm,
      idleWeight: idleWeight * 0.96,
      onLowWeight: driveWeight * clampNumber(loadPresence, 0.72, 1.06),
      onHighWeight: 0,
      offLowWeight: 0,
      offHighWeight: 0,
      limiterWeight: 0,
      rates: {
        idle: safeRpm <= idleRpm + 1 ? 1.0 : idleRate,
        onLow: engineRate,
        onHigh: engineRate,
        offLow: engineRate,
        offHigh: engineRate,
        limiter: 1.0,
      },
      busGain,
      filterHz,
    };
  }

  // Legacy multi-stem compatibility path
  const [driveWeight, idleWeight] = equalPowerCrossfade(
    safeRpm,
    idleRpm + 340,
    Math.max(idleRpm + 1350, refOnLow - 80),
  );
  const [highWeight, lowWeight] = equalPowerCrossfade(
    safeRpm,
    refOnLow + 240,
    refOnHigh - 80,
  );
  const onMixTarget = clampNumber(smoothedLoad * 1.25, 0, 1);
  const [onWeight, offWeight] = equalPowerCrossfade(onMixTarget, 0.04, 0.36);
  const limiterWeight =
    safeRpm >= redlineRpm - 250 && loadInput > 0.4
      ? clampNumber((safeRpm - (redlineRpm - 250)) / 240, 0, 1) * 0.52
      : 0;
  const filterHz =
    2500 + rpmNorm * 4400 + smoothedLoad * 1200 + (sportMode ? 550 : 0);

  return {
    safeRpm,
    idleWeight: idleWeight * 0.98,
    onLowWeight: driveWeight * lowWeight * onWeight * 0.96,
    onHighWeight: driveWeight * highWeight * onWeight * 1.0,
    offLowWeight: driveWeight * lowWeight * offWeight * 0.86,
    offHighWeight: driveWeight * highWeight * offWeight * 0.9,
    limiterWeight,
    rates: {
      idle: clampNumber(Math.pow(safeRpm / refIdle, 0.60), 0.9, 1.55),
      onLow: clampNumber(Math.pow(safeRpm / refOnLow, 0.88), 0.56, 2.8),
      onHigh: clampNumber(Math.pow(safeRpm / refOnHigh, 0.92), 0.52, 2.4),
      offLow: clampNumber(Math.pow(safeRpm / refOffLow, 0.88), 0.56, 2.6),
      offHigh: clampNumber(Math.pow(safeRpm / refOffHigh, 0.92), 0.52, 2.4),
      limiter: clampNumber(safeRpm / Math.max(5000, redlineRpm - 100), 0.92, 1.08),
    },
    busGain,
    filterHz,
  };
}

/**
 * Estimates dominant audible engine firing frequency in Hz for a given mix state,
 * used by automated tests to assert strictly monotonic pitch climb across RPM.
 */
export function estimateEffectivePitchHz(
  mix: StemMixResult,
  baseHz: {
    idle: number;
    onLow: number;
    onHigh: number;
  },
): number {
  const totalW = mix.idleWeight + mix.onLowWeight + mix.onHighWeight;
  if (totalW <= 1e-6) return baseHz.idle;
  const weighted =
    mix.idleWeight * (baseHz.idle * mix.rates.idle) +
    mix.onLowWeight * (baseHz.onLow * mix.rates.onLow) +
    mix.onHighWeight * (baseHz.onHigh * mix.rates.onHigh);
  return weighted / totalW;
}
