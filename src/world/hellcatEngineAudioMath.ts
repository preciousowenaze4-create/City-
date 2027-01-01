/**
 * Pure Web Audio processing math for the Dodge Challenger SRT Hellcat
 * (6.2L Supercharged HEMI V8) real-recording non-restarting start + continuous running engine.
 *
 * Uses ONLY the real Dodge Hellcat recordings in `public/audio/vehicles/dodge_challenger_srt_hellcat/`
 * (`start.wav`, `idle.wav`, `on_1500..on_6600.wav`, `supercharger.wav`, `pop.wav`).
 */

export interface HellcatRunningTargetInput {
  rpm: number;
  idleRpm: number;
  redlineRpm: number;
  throttle: number;
  smoothedLoad: number;
  smoothedRpmNorm: number;
  inGear: boolean;
  outsideView: boolean;
  isShiftCut: boolean;
  isLimiterCut: boolean;
  engineTier?: number;
  exhaustTier?: number;
  turboTier?: number;
  ecuStage?: number;
  exhaustBurble?: boolean;
  exhaustShot?: boolean;
  superchargerAggression?: number;
  bandRpms: number[];
  currentBandIndex: number;
  dt: number;
}

export interface HellcatRunningTargetOutput {
  nextSmoothedLoad: number;
  nextSmoothedRpmNorm: number;
  idleGain: number;
  idleRate: number;
  driveGain: number;
  targetBandIndex: number;
  bandRate: number;
  cutGain: number;
  superchargerGain: number;
  superchargerRate: number;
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

export interface HellcatStartupHandoffOutput {
  shouldStartRun: boolean;
  handoffStartSec: number | null;
  startGainMul: number;
  runBlend: number;
}

function clampVal(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Seamless equal-power handoff from the real Hellcat cold-start recording
 * (`start.wav`: crank 0.00–0.35s, catch bark 0.35–0.85s, idle settle 0.85–1.35s)
 * into the continuous non-restarting dual-phase V8 running bed.
 *
 * Guarantees:
 * - Starter crank & V8 catch bark play ONCE cleanly per ignition cycle.
 * - Pressing the accelerator or revving never restarts `start.wav`.
 * - Smooth equal-power crossfade prevents gaps, dips, or sudden restarts.
 */
export function computeHellcatStartupHandoff(params: {
  elapsedStartSec: number;
  throttle: number;
  startDurationSec: number;
  handoffStartSec: number | null;
}): HellcatStartupHandoffOutput {
  const elapsed = Math.max(0, params.elapsedStartSec);
  const dur = Math.max(1.20, params.startDurationSec);
  const gas = clampVal(params.throttle, 0, 1);

  const normalStartAt = Math.min(0.94, Math.max(0.76, dur - 0.50));
  const earlyStartAt = Math.min(0.78, normalStartAt);
  const triggerAt = gas >= 0.14 ? earlyStartAt : normalStartAt;

  if (params.handoffStartSec === null && elapsed < triggerAt) {
    return { shouldStartRun: false, handoffStartSec: null, startGainMul: 1.0, runBlend: 0.0 };
  }

  const anchor = params.handoffStartSec ?? elapsed;
  const fadeDur = gas >= 0.25 ? 0.26 : Math.min(0.42, Math.max(0.28, dur - anchor - 0.08));
  const blend = clampVal((elapsed - anchor) / fadeDur, 0, 1);
  return {
    shouldStartRun: true,
    handoffStartSec: anchor,
    startGainMul: Math.cos(blend * Math.PI * 0.5),
    runBlend: Math.sin(blend * Math.PI * 0.5),
  };
}

/**
 * Picks a randomized start offset inside a short Hellcat loop clip (`0.52s–0.79s`)
 * separated from the previous grain so consecutive crossfades never sound repetitive.
 */
export function pickNextHellcatOffset(params: {
  minSec: number;
  maxSec: number;
  prevOffsetSec: number;
  rng?: () => number;
}): number {
  const rng = params.rng ?? Math.random;
  const min = Math.max(0, params.minSec);
  const max = Math.max(min + 0.04, params.maxSec);
  const span = max - min;
  const minSeparation = Math.min(span * 0.40, 0.18);

  const prevNorm = clampVal((params.prevOffsetSec - min) / span, 0, 1);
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
  const shifted = (prevNorm + 0.42 + rng() * 0.16) % 1;
  const wrapped = min + shifted * span;
  if (Math.abs(wrapped - params.prevOffsetSec) >= minSeparation) {
    return wrapped;
  }
  const lowEnd = min + rng() * Math.min(span * 0.12, 0.03);
  const highEnd = max - rng() * Math.min(span * 0.12, 0.03);
  const farthest =
    Math.abs(highEnd - params.prevOffsetSec) >= Math.abs(lowEnd - params.prevOffsetSec)
      ? highEnd
      : lowEnd;
  return Math.abs(farthest - params.prevOffsetSec) >= Math.abs(best - params.prevOffsetSec)
    ? farthest
    : best;
}

/**
 * Selects the closest real Hellcat RPM stem with hysteresis so transitions
 * between `on_1500..on_6600.wav` stay smooth and never chatter.
 */
export function selectHellcatBandIndex(
  rpm: number,
  bandRpms: number[],
  currentIdx: number,
  hysteresisRpm = 170,
): number {
  if (bandRpms.length === 0) return 0;
  const safeIdx = Math.max(0, Math.min(bandRpms.length - 1, currentIdx));
  let bestIdx = 0;
  let bestDist = Math.abs(rpm - bandRpms[0]);
  for (let i = 1; i < bandRpms.length; i++) {
    const d = Math.abs(rpm - bandRpms[i]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  if (bestIdx === safeIdx) return safeIdx;
  const curDist = Math.abs(rpm - bandRpms[safeIdx]);
  return curDist - bestDist >= hysteresisRpm ? bestIdx : safeIdx;
}

/**
 * Maps real-time throttle, RPM, gear state, limiter cut, and performance upgrades
 * to muscular, non-restarting Web Audio targets for the Dodge Challenger SRT Hellcat.
 */
export function computeHellcatRunningTargets(
  input: HellcatRunningTargetInput,
): HellcatRunningTargetOutput {
  const safeDt = clampVal(input.dt, 0.004, 0.05);
  const gas = clampVal(input.throttle, 0, 1);
  const baseIdle = Math.max(500, input.idleRpm);
  const span = Math.max(1200, input.redlineRpm - baseIdle);
  const safeRpm = clampVal(input.rpm, baseIdle * 0.92, input.redlineRpm + 260);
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

  // Snappy throttle attack, instant closed-throttle drop straight back down on pedal release
  const loadTau = (gas > input.smoothedLoad ? 0.028 : 0.028) * (1 - upgradeAggression * 0.20);
  const rpmTau = (rawRpmNorm > input.smoothedRpmNorm ? 0.018 : 0.022) * (1 - upgradeAggression * 0.18);
  const nextSmoothedLoad =
    input.smoothedLoad + (gas - input.smoothedLoad) * (1 - Math.exp(-safeDt / loadTau));
  const nextSmoothedRpmNorm =
    input.smoothedRpmNorm + (rawRpmNorm - input.smoothedRpmNorm) * (1 - Math.exp(-safeDt / rpmTau));

  // Equal-power crossfade from steady boiling V8 idle into escalating real on-throttle V8 stems
  const rpmBlend = clampVal((safeRpm - (baseIdle + 130)) / 920, 0, 1);
  const pedalBark = clampVal(nextSmoothedLoad * 0.72, 0, 0.72);
  const driveBlend = clampVal(Math.max(rpmBlend, pedalBark), 0, 1);
  const idleCurve = Math.cos(driveBlend * Math.PI * 0.5);
  const driveCurve = Math.sin(driveBlend * Math.PI * 0.5);

  const idleRate = clampVal(1.0 + Math.max(0, (safeRpm - baseIdle) / baseIdle) * 0.16, 0.98, 1.14);
  const targetBandIndex = selectHellcatBandIndex(
    safeRpm,
    input.bandRpms,
    input.currentBandIndex,
    170,
  );
  const bandRpm = input.bandRpms[targetBandIndex] ?? 2100;
  const bandRate = clampVal(Math.pow(safeRpm / Math.max(900, bandRpm), 0.84), 0.74, 1.24);

  // Full, aggressive HEMI V8 presence on gas — drops immediately to a calm coast when lifting off
  const idleGain = clampVal(
    idleCurve * (1.06 + upgradeAggression * 0.08 + nextSmoothedLoad * 0.04),
    0,
    1.18,
  );
  const loadPower =
    0.32 +
    nextSmoothedLoad * (0.72 + upgradeAggression * 0.16) +
    nextSmoothedRpmNorm * (0.08 + 0.19 * nextSmoothedLoad + upgradeAggression * 0.10);
  const driveGain = clampVal(
    driveCurve * loadPower * (input.inGear && nextSmoothedLoad > 0.08 ? 1.06 : 1.0),
    0,
    1.49,
  );

  // Hard, aggressive rev-limiter chop (stock Hellcat gets real chop too, upgraded gets brutal 2-step)
  const cutGain = input.isLimiterCut
    ? clampVal(0.36 - upgradeAggression * 0.12, 0.22, 0.36)
    : input.isShiftCut
      ? 0.58
      : 1.0;

  // Authentic twin-screw supercharger whine — strictly silent at quiet idle
  const scAgg = clampVal(input.superchargerAggression ?? 1.0, 0, 2.2);
  const quietIdle = gas < 0.05 || nextSmoothedLoad < 0.04 || nextSmoothedRpmNorm < 0.15;
  let superchargerGain = 0;
  let superchargerRate = 0.68;
  if (!quietIdle && scAgg > 0) {
    const boostRpm = clampVal((nextSmoothedRpmNorm - 0.15) / 0.85, 0, 1);
    const blowerLoad = clampVal(nextSmoothedLoad * (0.35 + 0.65 * gas), 0, 1);
    const pulleyScale = 0.96 + clampVal((scAgg - 0.85) * 0.14, 0, 0.22);
    superchargerRate = clampVal((0.64 + nextSmoothedRpmNorm * 0.58) * pulleyScale, 0.60, 1.34);
    superchargerGain = clampVal(
      Math.pow(boostRpm, 1.02) * Math.pow(blowerLoad, 0.95) * (0.18 + upgradeAggression * 0.08) * (0.85 + scAgg * 0.16),
      0,
      0.28,
    );
  }

  // Phone-speaker punchy HEMI V8 EQ (152-176 Hz chest rumble + rich harmonic bite)
  const highpassHz = clampVal(38 + nextSmoothedLoad * 18 + nextSmoothedRpmNorm * 10, 34, 72);
  const lowShelfHz = clampVal(152 + nextSmoothedLoad * 18 + upgradeAggression * 6, 146, 184);
  const lowShelfDb = clampVal(
    4.6 + nextSmoothedLoad * 2.4 - nextSmoothedRpmNorm * 0.6 + upgradeAggression * (1.2 + nextSmoothedLoad * 0.8),
    3.6,
    8.6,
  );
  const presenceHz = clampVal(660 + nextSmoothedRpmNorm * 360 + upgradeAggression * 60, 600, 1140);
  const presenceDb = clampVal(
    1.4 + nextSmoothedLoad * 2.2 + nextSmoothedRpmNorm * (0.2 + 0.5 * nextSmoothedLoad) + upgradeAggression * (0.4 + nextSmoothedLoad * 0.7),
    1.2,
    4.6,
  );
  const highShelfDb = clampVal(
    0.8 + nextSmoothedLoad * 2.0 + nextSmoothedRpmNorm * (0.2 + 0.6 * nextSmoothedLoad) + upgradeAggression * 0.8,
    0.6,
    4.2,
  );
  const driveAmt = clampVal(
    0.09 + nextSmoothedLoad * 0.12 + nextSmoothedRpmNorm * (0.01 + 0.03 * nextSmoothedLoad) + upgradeAggression * (0.02 + nextSmoothedLoad * 0.04),
    0.08,
    0.28,
  );

  // Instant throttle-butterfly filter shutoff on lift-off (no stuck screaming while coasting)
  const exteriorLp = clampVal(
    2600 +
      nextSmoothedRpmNorm * (1200 + 5000 * nextSmoothedLoad) +
      nextSmoothedLoad * 5200 +
      upgradeAggression * 1400,
    2400,
    15200,
  );
  const cabinLp = clampVal(
    1550 +
      nextSmoothedRpmNorm * (550 + 1000 * nextSmoothedLoad) +
      nextSmoothedLoad * 1050 +
      upgradeAggression * 500,
    1450,
    4200,
  );
  const lowpassHz = input.outsideView ? exteriorLp : cabinLp;

  return {
    nextSmoothedLoad,
    nextSmoothedRpmNorm,
    idleGain,
    idleRate,
    driveGain,
    targetBandIndex,
    bandRate,
    cutGain,
    superchargerGain,
    superchargerRate,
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
