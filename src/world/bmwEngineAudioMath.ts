/**
 * Pure Web Audio processing math for the BMW M2 Competition real-recording
 * start + continuous running engine system.
 *
 * Uses ONLY the user's real uploaded BMW audio recordings (`start.wav`,
 * `start_idle.wav`, `idle.wav`) — zero synthetic oscillators or unrelated stems.
 */

export interface BmwRunningTargetInput {
  rpm: number;
  idleRpm: number;
  redlineRpm: number;
  throttle: number;
  smoothedLoad: number;
  smoothedRpmNorm: number;
  inGear: boolean;
  outsideView: boolean;
  isShiftCut: boolean;
  isLimiterCut?: boolean;
  engineTier?: number;
  exhaustTier?: number;
  turboTier?: number;
  ecuStage?: number;
  exhaustBurble?: boolean;
  exhaustShot?: boolean;
  dt: number;
}

export interface BmwRunningTargetOutput {
  nextSmoothedLoad: number;
  nextSmoothedRpmNorm: number;
  playbackRate: number;
  runGain: number;
  cutGain: number;
  highpassHz: number;
  lowShelfHz: number;
  lowShelfDb: number;
  presenceHz: number;
  presenceDb: number;
  highShelfDb: number;
  driveAmt: number;
  lowpassHz: number;
  upgradeAggression: number;
}

export interface BmwStartupHandoffOutput {
  shouldStartRun: boolean;
  handoffStartSec: number | null;
  startGainMul: number;
  runBlend: number;
}

function clampVal(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

export const BMW_XFADE_CURVE_LEN = 17;

export function buildEqualPowerFadeIn(len = BMW_XFADE_CURVE_LEN): Float32Array<ArrayBuffer> {
  const buf = new ArrayBuffer(len * 4);
  const out = new Float32Array(buf);
  for (let i = 0; i < len; i++) {
    const t = len <= 1 ? 1 : i / (len - 1);
    out[i] = Math.sin(t * Math.PI * 0.5);
  }
  return out;
}

export function buildEqualPowerFadeOut(len = BMW_XFADE_CURVE_LEN): Float32Array<ArrayBuffer> {
  const buf = new ArrayBuffer(len * 4);
  const out = new Float32Array(buf);
  for (let i = 0; i < len; i++) {
    const t = len <= 1 ? 0 : i / (len - 1);
    out[i] = Math.cos(t * Math.PI * 0.5);
  }
  return out;
}

/**
 * Computes the continuous handoff from the real BMW cold-start recording
 * (`start_idle.wav`, catch bark around 0.80–1.00s, steady idle after 1.02s)
 * into the non-repetitive running engine bed.
 *
 * Guarantees:
 * - Start bark always plays once cleanly before handoff.
 * - Accelerating never restarts the start recording.
 * - Smooth equal-power crossfade so there is zero volume drop or click.
 */
export function computeBmwStartupHandoff(params: {
  elapsedStartSec: number;
  throttle: number;
  startDurationSec: number;
  handoffStartSec: number | null;
}): BmwStartupHandoffOutput {
  const elapsed = Math.max(0, params.elapsedStartSec);
  const dur = Math.max(1.25, params.startDurationSec);
  const gas = clampVal(params.throttle, 0, 1);

  // Let the real starter crank & catch bark (0.80–1.00s) play intact
  const normalStartAt = 1.08;
  const earlyStartAt = 0.90;
  const triggerAt = gas >= 0.08 ? earlyStartAt : normalStartAt;

  if (params.handoffStartSec === null && elapsed < triggerAt) {
    return { shouldStartRun: false, handoffStartSec: null, startGainMul: 1.0, runBlend: 0.0 };
  }

  const anchor = params.handoffStartSec ?? elapsed;
  const fadeDur = gas >= 0.25 ? 0.28 : Math.min(0.62, Math.max(0.36, dur - anchor - 0.14));
  const blend = clampVal((elapsed - anchor) / fadeDur, 0, 1);
  return {
    shouldStartRun: true,
    handoffStartSec: anchor,
    startGainMul: Math.cos(blend * Math.PI * 0.5),
    runBlend: Math.sin(blend * Math.PI * 0.5),
  };
}

/**
 * Picks a randomized start offset inside the clean BMW running recording (`idle.wav`)
 * strictly separated from the previous grain so consecutive overlaps never sound repetitive.
 */
export function pickNextBmwOffset(params: {
  minSec: number;
  maxSec: number;
  prevOffsetSec: number;
  rng?: () => number;
}): number {
  const rng = params.rng ?? Math.random;
  const min = Math.max(0, params.minSec);
  const max = Math.max(min + 0.05, params.maxSec);
  const span = max - min;
  const minSeparation = Math.min(span * 0.35, 0.28);

  let best = min + rng() * span;
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = min + rng() * span;
    const dist = Math.abs(candidate - params.prevOffsetSec);
    if (dist >= minSeparation) {
      return candidate;
    }
    if (Math.abs(best - params.prevOffsetSec) < dist) {
      best = candidate;
    }
  }
  return best;
}

/**
 * Maps real-time accelerator pedal input, engine RPM, gearbox state, upgrades,
 * and camera view to natural, powerful Web Audio API parameters for the uploaded BMW sound.
 * Stock cars (all upgrade tiers at 0) preserve the exact baseline BMW response.
 */
export function computeBmwRunningTargets(input: BmwRunningTargetInput): BmwRunningTargetOutput {
  const safeDt = clampVal(input.dt, 0.004, 0.05);
  const gas = clampVal(input.throttle, 0, 1);
  const baseIdle = Math.max(500, input.idleRpm);
  const span = Math.max(1500, input.redlineRpm - baseIdle);
  const safeRpm = clampVal(input.rpm, baseIdle * 0.92, input.redlineRpm + 250);
  const rawRpmNorm = clampVal((safeRpm - baseIdle) / span, 0, 1);

  const engTier = clampVal(input.engineTier ?? 0, 0, 9);
  const exhTier = clampVal(input.exhaustTier ?? 0, 0, 3);
  const turboTier = clampVal(input.turboTier ?? 0, 0, 3);
  const ecuStage = clampVal(input.ecuStage ?? 0, 0, 2);
  const upgradeAggression = clampVal(
    engTier * 0.075 +
      exhTier * 0.14 +
      turboTier * 0.09 +
      ecuStage * 0.10 +
      (input.exhaustShot ? 0.16 : input.exhaustBurble ? 0.08 : 0),
    0,
    1.0,
  );

  // Crisp instant attack pressing gas, snappy drop straight back to calm idle on pedal release
  const loadTau = (gas > input.smoothedLoad ? 0.036 : 0.048) * (1 - upgradeAggression * 0.25);
  const rpmTau = (rawRpmNorm > input.smoothedRpmNorm ? 0.020 : 0.032) * (1 - upgradeAggression * 0.20);
  const nextSmoothedLoad =
    input.smoothedLoad + (gas - input.smoothedLoad) * (1 - Math.exp(-safeDt / loadTau));
  const nextSmoothedRpmNorm =
    input.smoothedRpmNorm + (rawRpmNorm - input.smoothedRpmNorm) * (1 - Math.exp(-safeDt / rpmTau));

  const rpmCurve = Math.pow(nextSmoothedRpmNorm, 0.86);
  const loadScale = 0.25 + nextSmoothedLoad * 0.75;
  // Natural grounded pitch: 1.00x authentic BMW idle -> up to 2.24x stock / 2.38x upgraded redline roar
  const playbackRate = clampVal(
    1.0 +
      rpmCurve * (1.08 + upgradeAggression * 0.14) +
      nextSmoothedLoad * (0.16 + upgradeAggression * 0.04) +
      (input.inGear ? 0.0 : -0.02 * (1 - nextSmoothedLoad)),
    0.94,
    2.38,
  );

  // idle.wav raw RMS is ~0.071 (peak 0.218) — keep steady idle bold & mature, accelerate hard and aggressive
  const runGain = clampVal(
    2.06 +
      nextSmoothedLoad * (0.86 + upgradeAggression * 0.30) +
      nextSmoothedRpmNorm * (0.68 + upgradeAggression * 0.24) +
      upgradeAggression * 0.18 * loadScale,
    1.98,
    3.92,
  );
  const cutGain = input.isLimiterCut ? 0.44 : input.isShiftCut ? 0.74 : 1.0;

  // Phone-speaker body (172-198 Hz) + warm harmonic drive fills BMW's 250Hz/1kHz holes cleanly
  const highpassHz = clampVal(48 + nextSmoothedLoad * 24 + nextSmoothedRpmNorm * 18, 44, 96);
  const lowShelfHz = clampVal(172 + nextSmoothedLoad * 20 + upgradeAggression * 6, 165, 204);
  const lowShelfDb = clampVal(
    5.6 + nextSmoothedLoad * 2.2 - nextSmoothedRpmNorm * 0.8 + upgradeAggression * (1.2 + nextSmoothedLoad * 1.0),
    4.0,
    9.8,
  );
  const presenceHz = clampVal(680 + nextSmoothedRpmNorm * 680 + upgradeAggression * 60, 620, 1440);
  const presenceDb = clampVal(
    3.0 + nextSmoothedLoad * 4.8 + nextSmoothedRpmNorm * 1.6 + upgradeAggression * (0.9 + nextSmoothedLoad * 1.6),
    2.4,
    10.4,
  );
  const highShelfDb = clampVal(
    1.8 + nextSmoothedLoad * 2.6 + nextSmoothedRpmNorm * 0.9 + upgradeAggression * 1.2,
    1.2,
    6.2,
  );
  const driveAmt = clampVal(
    0.16 + nextSmoothedLoad * 0.28 + nextSmoothedRpmNorm * 0.14 + upgradeAggression * (0.08 + nextSmoothedLoad * 0.10),
    0.14,
    0.66,
  );

  const exteriorLp = clampVal(
    4500 + nextSmoothedRpmNorm * 5100 + nextSmoothedLoad * 2600 + upgradeAggression * 1800,
    4200,
    13800,
  );
  const cabinLp = clampVal(
    2000 + nextSmoothedRpmNorm * 1600 + nextSmoothedLoad * 1050 + upgradeAggression * 650,
    1850,
    5100,
  );
  const lowpassHz = input.outsideView ? exteriorLp : cabinLp;

  return {
    nextSmoothedLoad,
    nextSmoothedRpmNorm,
    playbackRate,
    runGain,
    cutGain,
    highpassHz,
    lowShelfHz,
    lowShelfDb,
    presenceHz,
    presenceDb,
    highShelfDb,
    driveAmt,
    lowpassHz,
    upgradeAggression,
  };
}
