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
  variant?: 'm2_s55' | 'x6m_s63';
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
  variant?: 'm2_s55' | 'x6m_s63';
}): BmwStartupHandoffOutput {
  const elapsed = Math.max(0, params.elapsedStartSec);
  const dur = Math.max(1.25, params.startDurationSec);
  const gas = clampVal(params.throttle, 0, 1);

  if (params.variant === 'x6m_s63') {
    // Let X6 M crank (0..0.72s) + cold-start V8 roar (0.72..1.48s) always finish cleanly.
    // On idle start, let the full natural settle into balanced boiling idle finish before melting into idle.wav.
    const triggerAt = gas >= 0.08 ? 1.54 : 4.65;
    if (params.handoffStartSec === null && elapsed < triggerAt) {
      return { shouldStartRun: false, handoffStartSec: null, startGainMul: 1.0, runBlend: 0.0 };
    }
    const anchor = params.handoffStartSec ?? elapsed;
    const fadeDur = gas >= 0.20 ? 0.32 : Math.min(1.10, Math.max(0.55, dur - anchor - 0.16));
    const blend = clampVal((elapsed - anchor) / fadeDur, 0, 1);
    return {
      shouldStartRun: true,
      handoffStartSec: anchor,
      startGainMul: Math.cos(blend * Math.PI * 0.5),
      runBlend: Math.sin(blend * Math.PI * 0.5),
    };
  }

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

  const prevNorm = clampVal((params.prevOffsetSec - min) / span, 0, 1);
  let best = min + rng() * span;
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = min + rng() * span;
    const dist = Math.abs(candidate - params.prevOffsetSec);
    if (dist >= minSeparation) {
      return candidate;
    }
    if (Math.abs(best - params.prevOffsetSec) < dist) {
      best = candidate;
    }
  }
  const shifted = (prevNorm + 0.44 + rng() * 0.14) % 1;
  const wrapped = min + shifted * span;
  if (Math.abs(wrapped - params.prevOffsetSec) >= minSeparation) {
    return wrapped;
  }
  // Guaranteed farthest opposite end if prevOffsetSec sat near the edge or center
  const lowEnd = min + rng() * Math.min(span * 0.15, 0.04);
  const highEnd = max - rng() * Math.min(span * 0.15, 0.04);
  return Math.abs(highEnd - params.prevOffsetSec) >= Math.abs(lowEnd - params.prevOffsetSec)
    ? highEnd
    : lowEnd;
}

export interface ZeroWrapGrainWindow {
  safeMinSec: number;
  safeMaxSec: number;
  dwellSec: number;
  xfadeDurSec: number;
}

/**
 * Computes safe start-offset bounds, dwell duration, and crossfade duration scaled
 * by the active playbackRate so an active grain finishes crossfading out BEFORE
 * ever reaching `endSec` and wrapping back to `loopStart`.
 */
export function computeZeroWrapGrainWindow(params: {
  startSec: number;
  endSec: number;
  xfadeDurSec: number;
  playbackRate: number;
  targetDwellSec: number;
  minDwellSec?: number;
}): ZeroWrapGrainWindow {
  const startSec = Math.max(0, params.startSec);
  const endSec = Math.max(startSec + 0.12, params.endSec);
  const availSpan = endSec - startSec;
  const rate = clampVal(params.playbackRate, 0.65, 2.55);

  // Reserve a comfortable interior slice for randomizing start offsets without wrapping
  const minRoomRatio = availSpan >= 1.8 ? 0.50 : 0.36;
  const maxUsableBufferSec = Math.max(0.14, availSpan * (1 - minRoomRatio));
  const maxWallWindowSec = Math.max(0.10, (maxUsableBufferSec - 0.025) / rate);

  const xfadeDurSec = clampVal(
    Math.min(params.xfadeDurSec, maxWallWindowSec * 0.38),
    0.075,
    0.32,
  );
  const minDwell = clampVal(params.minDwellSec ?? 0.14, 0.10, maxWallWindowSec);
  const dwellSec = clampVal(
    Math.min(params.targetDwellSec, Math.max(minDwell, maxWallWindowSec - xfadeDurSec)),
    minDwell,
    1.60,
  );

  // Total buffer audio consumed by this grain before the outgoing fade hits 0
  const bufferConsumed = (dwellSec + xfadeDurSec + 0.025) * rate;
  const safeMaxSec = Math.max(startSec + 0.06, endSec - bufferConsumed);

  return {
    safeMinSec: startSec,
    safeMaxSec: Math.min(endSec - 0.05, safeMaxSec),
    dwellSec,
    xfadeDurSec,
  };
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

  // Crisp instant attack pressing gas, instant closed-throttle drop on pedal release
  const loadTau = (gas > input.smoothedLoad ? 0.030 : 0.028) * (1 - upgradeAggression * 0.22);
  const rpmTau = (rawRpmNorm > input.smoothedRpmNorm ? 0.018 : 0.022) * (1 - upgradeAggression * 0.18);
  const nextSmoothedLoad =
    input.smoothedLoad + (gas - input.smoothedLoad) * (1 - Math.exp(-safeDt / loadTau));
  const nextSmoothedRpmNorm =
    input.smoothedRpmNorm + (rawRpmNorm - input.smoothedRpmNorm) * (1 - Math.exp(-safeDt / rpmTau));

  const isX6mV8 = input.variant === 'x6m_s63';
  const rpmCurve = Math.pow(nextSmoothedRpmNorm, isX6mV8 ? 0.88 : 0.86);
  const loadScale = 0.25 + nextSmoothedLoad * 0.75;
  // Natural grounded pitch: X6 M 4.4L V8 stays deeper & heavier than the M2 S55 inline-6
  const playbackRate = isX6mV8
    ? clampVal(
        1.0 +
          rpmCurve * (0.88 + upgradeAggression * 0.13) +
          nextSmoothedLoad * (0.22 + upgradeAggression * 0.04) +
          (input.inGear ? 0.0 : -0.02 * (1 - nextSmoothedLoad)),
        0.94,
        2.26,
      )
    : clampVal(
        1.0 +
          rpmCurve * (0.98 + upgradeAggression * 0.14) +
          nextSmoothedLoad * (0.24 + upgradeAggression * 0.04) +
          (input.inGear ? 0.0 : -0.02 * (1 - nextSmoothedLoad)),
        0.94,
        2.38,
      );

  // idle.wav raw RMS is ~0.071 (M2) / ~0.072 (X6 M) — bold calm idle, huge aggressive WOT, instant drop on gas release
  const runGain = isX6mV8
    ? clampVal(
        2.08 +
          nextSmoothedLoad * (1.10 + upgradeAggression * 0.26) +
          nextSmoothedRpmNorm * (0.22 + 0.44 * nextSmoothedLoad + upgradeAggression * 0.15) +
          upgradeAggression * 0.16 * loadScale,
        2.00,
        3.95,
      )
    : clampVal(
        2.04 +
          nextSmoothedLoad * (1.12 + upgradeAggression * 0.28) +
          nextSmoothedRpmNorm * (0.26 + 0.48 * nextSmoothedLoad + upgradeAggression * 0.16) +
          upgradeAggression * 0.18 * loadScale,
        1.98,
        4.02,
      );
  const cutGain = input.isLimiterCut ? 0.44 : input.isShiftCut ? 0.74 : 1.0;

  // EQ: X6 M 4.4L V8 has richer natural mid/low balance; M2 needs stronger presence lift
  const highpassHz = isX6mV8
    ? clampVal(42 + nextSmoothedLoad * 20 + nextSmoothedRpmNorm * 12, 38, 86)
    : clampVal(48 + nextSmoothedLoad * 24 + nextSmoothedRpmNorm * 14, 44, 96);
  const lowShelfHz = isX6mV8
    ? clampVal(148 + nextSmoothedLoad * 18 + upgradeAggression * 6, 140, 178)
    : clampVal(172 + nextSmoothedLoad * 20 + upgradeAggression * 6, 165, 204);
  const lowShelfDb = isX6mV8
    ? clampVal(
        4.8 + nextSmoothedLoad * 2.0 - nextSmoothedRpmNorm * 0.6 + upgradeAggression * (1.0 + nextSmoothedLoad * 0.8),
        3.8,
        8.6,
      )
    : clampVal(
        5.4 + nextSmoothedLoad * 2.4 - nextSmoothedRpmNorm * 0.8 + upgradeAggression * (1.2 + nextSmoothedLoad * 1.0),
        4.0,
        9.8,
      );
  const presenceHz = isX6mV8
    ? clampVal(520 + nextSmoothedRpmNorm * 540 + upgradeAggression * 55, 490, 1140)
    : clampVal(660 + nextSmoothedRpmNorm * 680 + upgradeAggression * 60, 620, 1440);
  const presenceDb = isX6mV8
    ? clampVal(
        1.6 + nextSmoothedLoad * 4.4 + nextSmoothedRpmNorm * (0.4 + 1.0 * nextSmoothedLoad) + upgradeAggression * (0.7 + nextSmoothedLoad * 1.3),
        1.4,
        8.2,
      )
    : clampVal(
        2.4 + nextSmoothedLoad * 5.6 + nextSmoothedRpmNorm * (0.5 + 1.4 * nextSmoothedLoad) + upgradeAggression * (0.8 + nextSmoothedLoad * 1.6),
        2.0,
        10.4,
      );
  const highShelfDb = isX6mV8
    ? clampVal(
        1.0 + nextSmoothedLoad * 2.4 + nextSmoothedRpmNorm * (0.2 + 0.6 * nextSmoothedLoad) + upgradeAggression * 1.0,
        0.8,
        5.0,
      )
    : clampVal(
        1.4 + nextSmoothedLoad * 3.0 + nextSmoothedRpmNorm * (0.3 + 0.8 * nextSmoothedLoad) + upgradeAggression * 1.2,
        1.0,
        6.2,
      );
  const driveAmt = isX6mV8
    ? clampVal(
        0.14 + nextSmoothedLoad * 0.28 + nextSmoothedRpmNorm * (0.04 + 0.10 * nextSmoothedLoad) + upgradeAggression * (0.05 + nextSmoothedLoad * 0.08),
        0.12,
        0.58,
      )
    : clampVal(
        0.12 + nextSmoothedLoad * 0.34 + nextSmoothedRpmNorm * (0.04 + 0.12 * nextSmoothedLoad) + upgradeAggression * (0.06 + nextSmoothedLoad * 0.10),
        0.10,
        0.66,
      );

  // Instant throttle-butterfly filter shutoff when releasing the gas pedal (no stuck screaming at speed)
  const exteriorLp = isX6mV8
    ? clampVal(
        2900 +
          nextSmoothedRpmNorm * (1200 + 3400 * nextSmoothedLoad) +
          nextSmoothedLoad * 3000 +
          upgradeAggression * 1600,
        2600,
        12800,
      )
    : clampVal(
        3100 +
          nextSmoothedRpmNorm * (1400 + 3800 * nextSmoothedLoad) +
          nextSmoothedLoad * 3200 +
          upgradeAggression * 1800,
        2800,
        14200,
      );
  const cabinLp = isX6mV8
    ? clampVal(
        1550 +
          nextSmoothedRpmNorm * (580 + 1000 * nextSmoothedLoad) +
          nextSmoothedLoad * 1100 +
          upgradeAggression * 550,
        1450,
        4700,
      )
    : clampVal(
        1700 +
          nextSmoothedRpmNorm * (650 + 1150 * nextSmoothedLoad) +
          nextSmoothedLoad * 1200 +
          upgradeAggression * 650,
        1550,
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
