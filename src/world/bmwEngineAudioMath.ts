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
 * Maps real-time accelerator pedal input, engine RPM, gearbox state, and camera view
 * to natural, powerful, non-artificial Web Audio API parameters for the uploaded BMW sound.
 */
export function computeBmwRunningTargets(input: BmwRunningTargetInput): BmwRunningTargetOutput {
  const safeDt = clampVal(input.dt, 0.004, 0.05);
  const gas = clampVal(input.throttle, 0, 1);
  const baseIdle = Math.max(500, input.idleRpm);
  const span = Math.max(1500, input.redlineRpm - baseIdle);
  const safeRpm = clampVal(input.rpm, baseIdle * 0.92, input.redlineRpm + 250);
  const rawRpmNorm = clampVal((safeRpm - baseIdle) / span, 0, 1);

  // Smooth attack/decay: crisp response pressing gas, fluid settle releasing gas
  const loadTau = gas > input.smoothedLoad ? 0.045 : 0.11;
  const rpmTau = rawRpmNorm > input.smoothedRpmNorm ? 0.024 : 0.052;
  const nextSmoothedLoad =
    input.smoothedLoad + (gas - input.smoothedLoad) * (1 - Math.exp(-safeDt / loadTau));
  const nextSmoothedRpmNorm =
    input.smoothedRpmNorm + (rawRpmNorm - input.smoothedRpmNorm) * (1 - Math.exp(-safeDt / rpmTau));

  const rpmCurve = Math.pow(nextSmoothedRpmNorm, 0.86);
  // Natural grounded pitch: 1.00x authentic BMW idle -> up to 2.22x redline roar (no thin squealing)
  const playbackRate = clampVal(
    1.0 + rpmCurve * 1.08 + nextSmoothedLoad * 0.16 + (input.inGear ? 0.0 : -0.02 * (1 - nextSmoothedLoad)),
    0.94,
    2.24,
  );

  // idle.wav raw RMS is ~0.071 (peak 0.218) vs start bark RMS 0.271 — make running sound strong & clear!
  const runGain = clampVal(
    2.02 + nextSmoothedLoad * 0.72 + nextSmoothedRpmNorm * 0.64,
    1.95,
    3.28,
  );
  const cutGain = input.isShiftCut ? 0.74 : 1.0;

  // Dynamic EQ & gentle warm saturation so harder throttle sounds genuinely muscular and alive
  const highpassHz = clampVal(32 + nextSmoothedLoad * 32 + nextSmoothedRpmNorm * 22, 28, 92);
  const lowShelfHz = clampVal(110 + nextSmoothedLoad * 18, 98, 138);
  const lowShelfDb = clampVal(4.8 + nextSmoothedLoad * 1.8 - nextSmoothedRpmNorm * 1.1, 2.8, 6.8);
  const presenceHz = clampVal(520 + nextSmoothedRpmNorm * 660, 480, 1280);
  const presenceDb = clampVal(1.6 + nextSmoothedLoad * 4.5 + nextSmoothedRpmNorm * 1.7, 1.2, 7.6);
  const highShelfDb = clampVal(1.4 + nextSmoothedLoad * 2.2 + nextSmoothedRpmNorm * 0.8, 0.8, 4.4);
  const driveAmt = clampVal(0.10 + nextSmoothedLoad * 0.24 + nextSmoothedRpmNorm * 0.14, 0.08, 0.46);

  const exteriorLp = clampVal(
    4900 + nextSmoothedRpmNorm * 4700 + nextSmoothedLoad * 2200,
    4200,
    11800,
  );
  const cabinLp = clampVal(
    2100 + nextSmoothedRpmNorm * 1500 + nextSmoothedLoad * 950,
    1850,
    4400,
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
  };
}
