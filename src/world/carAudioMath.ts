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

export function computeWheelCoupledRpm(
  speedMs: number,
  ratio: number,
  finalDrive: number,
  tireRadiusM: number,
): number {
  const safeRadius = Math.max(0.18, tireRadiusM || 0.34);
  const wheelRpm = (Math.abs(speedMs) / (2 * Math.PI * safeRadius)) * 60;
  return wheelRpm * Math.max(0.25, ratio * finalDrive);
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

export interface SpatialVec3 {
  x: number;
  y: number;
  z: number;
}

export interface SpatialCarAudioInput {
  listenerPos: SpatialVec3;
  listenerRight: SpatialVec3;
  exhaustPos: SpatialVec3;
  enginePos: SpatialVec3;
  centerPos: SpatialVec3;
  exhaustOutDir: SpatialVec3;
  insideCabin: boolean;
  wallReflection01?: number;
  enclosure01?: number;
}

export interface SpatialCarAudioMix {
  engineGain: number;
  exhaustPopGain: number;
  superchargerMul: number;
  bodySfxGain: number;
  airLowpassHz: number;
  exhaustLowpassHz: number;
  enginePan: number;
  exhaustPan: number;
  bodyPan: number;
  frontPresenceDb: number;
  rearBassDb: number;
  reverbWetGain: number;
  reverbCutoffHz: number;
}

function dist3(a: SpatialVec3, b: SpatialVec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function computeDistanceRolloff(d: number, refDist = 4.4, halfDropSpan = 8.8): number {
  if (!Number.isFinite(d) || d <= 0) return 1.16;
  const closeBoost = 1 + 0.16 * clampNumber(1 - Math.max(0, d - 0.8) / 3.0, 0, 1);
  const tailFade = clampNumber(1 - Math.max(0, d - 105) / 50, 0, 1);
  const inv = 1 / (1 + Math.pow(Math.max(0, d - refDist) / halfDropSpan, 1.38));
  return clampNumber(closeBoost * inv * tailFade, 0, 1.16);
}

function computeStereoPan(
  srcPos: SpatialVec3,
  listenerPos: SpatialVec3,
  listenerRight: SpatialVec3,
  distance: number,
): number {
  if (distance < 0.35) return 0;
  const dx = srcPos.x - listenerPos.x;
  const dy = srcPos.y - listenerPos.y;
  const dz = srcPos.z - listenerPos.z;
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (len < 1e-4) return 0;
  const rightDot = (dx * listenerRight.x + dy * listenerRight.y + dz * listenerRight.z) / len;
  const distBlend = clampNumber((distance - 0.55) / 2.2, 0, 1);
  return clampNumber(rightDot * 0.72 * distBlend, -0.75, 0.75);
}

/**
 * Computes real-time 3D positional audio gains, stereo pans, directional rear-exhaust
 * vs front-hood radiation, wall/enclosure acoustic reflection, and air-absorption filtering.
 */
export function computeSpatialCarAudio(input: SpatialCarAudioInput): SpatialCarAudioMix {
  const {
    listenerPos,
    listenerRight,
    exhaustPos,
    enginePos,
    centerPos,
    exhaustOutDir,
    insideCabin,
  } = input;

  const wall = clampNumber(input.wallReflection01 ?? 0, 0, 1);
  const enclosure = clampNumber(input.enclosure01 ?? 0, 0, 1);

  if (insideCabin) {
    return {
      engineGain: clampNumber(0.94 * (1 + wall * 0.06 + enclosure * 0.08), 0.9, 1.1),
      exhaustPopGain: clampNumber(0.72 * (1 + wall * 0.12 + enclosure * 0.18), 0.7, 1.0),
      superchargerMul: 0.92,
      bodySfxGain: 0.86,
      airLowpassHz: 20000,
      exhaustLowpassHz: 4200 + enclosure * 1200,
      enginePan: 0,
      exhaustPan: 0,
      bodyPan: 0,
      frontPresenceDb: 1.0,
      rearBassDb: clampNumber(1.2 + wall * 1.1 + enclosure * 1.8, 0, 4.5),
      reverbWetGain: clampNumber(0.04 + wall * 0.12 + enclosure * 0.20, 0, 0.36),
      reverbCutoffHz: 2200 + enclosure * 900,
    };
  }

  const dExh = dist3(listenerPos, exhaustPos);
  const dEng = dist3(listenerPos, enginePos);
  const dCar = dist3(listenerPos, centerPos);
  const dEff = Math.min(dExh, dEng * 1.08, dCar * 1.04);

  // Exhaust rear-cone directionality: +1 directly behind tailpipes, -1 directly in front of hood
  const exDx = listenerPos.x - exhaustPos.x;
  const exDy = listenerPos.y - exhaustPos.y;
  const exDz = listenerPos.z - exhaustPos.z;
  const exLen = Math.max(1e-4, Math.sqrt(exDx * exDx + exDy * exDy + exDz * exDz));
  const outLen = Math.max(
    1e-4,
    Math.sqrt(
      exhaustOutDir.x * exhaustOutDir.x +
        exhaustOutDir.y * exhaustOutDir.y +
        exhaustOutDir.z * exhaustOutDir.z,
    ),
  );
  const rearCos = clampNumber(
    (exDx * exhaustOutDir.x + exDy * exhaustOutDir.y + exDz * exhaustOutDir.z) / (exLen * outLen),
    -1,
    1,
  );
  const rearFactor01 = (rearCos + 1) * 0.5;
  const frontFactor01 = 1 - rearFactor01;

  const exhRolloff = computeDistanceRolloff(dExh, 4.4, 8.8);
  const engRolloff = computeDistanceRolloff(dEng, 4.4, 8.8);
  const bodyRolloff = computeDistanceRolloff(dCar, 4.8, 9.2);

  // Wall/enclosure bounces sound back bolder & deeper like CPM alleys/garages/walls
  const spaceEnergyBoost = 1 + wall * 0.11 + enclosure * 0.15;

  // Main engine/exhaust blend responds closely to tailpipe proximity behind & engine proximity ahead
  const exhComponent = exhRolloff * (0.76 + 0.30 * rearFactor01);
  const engComponent = engRolloff * (0.90 - 0.16 * rearFactor01);
  const engineGain = clampNumber(Math.max(exhComponent, engComponent) * spaceEnergyBoost, 0, 1.32);

  // Exhaust crackles / pops radiate most crisply out the tailpipes and crack louder against nearby walls
  const popDirWeight = 0.72 + 0.38 * rearFactor01;
  const exhaustPopGain = clampNumber(
    exhRolloff * popDirWeight * (1 + wall * 0.16 + enclosure * 0.24),
    0,
    1.45,
  );

  // Supercharger / front mechanical engine bark stands out clearly when walking in front of hood
  const blowerFrontBoost = 0.88 + 0.42 * frontFactor01;
  const superchargerMul = clampNumber(
    (engRolloff / Math.max(0.05, Math.max(engineGain, 0.05))) * blowerFrontBoost,
    0.72,
    1.36,
  );

  // Spectral split: front-of-hood gets crisp mechanical/intake bite, rear-of-exhaust gets deep bass rumble
  const frontPresenceDb = clampNumber((frontFactor01 - 0.38) * 6.4, -1.6, 4.2);
  const rearBassDb = clampNumber(
    (rearFactor01 - 0.25) * 5.2 + wall * 1.5 + enclosure * 2.4,
    -1.2,
    7.8,
  );

  const nearbyFactor = Math.max(exhRolloff, engRolloff);
  const reverbWetGain = clampNumber(
    (0.04 + wall * 0.26 + enclosure * 0.28) * nearbyFactor,
    0,
    0.58,
  );
  const reverbCutoffHz = clampNumber(2600 + enclosure * 1600 + wall * 950, 2200, 5600);

  // Air absorption lowpass rolls off highs smoothly as listener moves far away
  const distNorm = clampNumber(Math.max(0, dEff - 4.5) / 72, 0, 1);
  const farAirCutoff = 19500 * Math.pow(850 / 19500, Math.pow(distNorm, 0.82));
  const frontOcclusionScale = 0.56 + 0.44 * rearFactor01;
  const airLowpassHz = clampNumber(farAirCutoff * (0.64 + 0.36 * rearFactor01), 780, 20000);
  const exhaustLowpassHz = clampNumber(farAirCutoff * frontOcclusionScale, 680, 20000);

  const enginePan = computeStereoPan(
    dExh <= dEng * 1.05 ? exhaustPos : enginePos,
    listenerPos,
    listenerRight,
    Math.min(dExh, dEng),
  );
  const exhaustPan = computeStereoPan(exhaustPos, listenerPos, listenerRight, dExh);
  const bodyPan = computeStereoPan(centerPos, listenerPos, listenerRight, dCar);

  return {
    engineGain,
    exhaustPopGain,
    superchargerMul,
    bodySfxGain: clampNumber(bodyRolloff * (1 + wall * 0.08 + enclosure * 0.12), 0, 1.25),
    airLowpassHz,
    exhaustLowpassHz,
    enginePan,
    exhaustPan,
    bodyPan,
    frontPresenceDb,
    rearBassDb,
    reverbWetGain,
    reverbCutoffHz,
  };
}

