import { clampNumber, computeWheelCoupledRpm } from './carAudioMath';

export type FlameEventKind = 'overrun' | 'upshift' | 'downshift' | 'blip' | 'limiter';

export interface FlameBurstEvent {
  kind: FlameEventKind;
  intensity: number;
  decayMs: number;
  popIndex: number;
  timestampMs: number;
  rpm: number;
  speedKmh: number;
  gearLabel: string;
}

export interface ThrottleLoadOutput {
  rawThrottle: number;
  smoothedLoad: number;
  throttleDelta: number;
  recentPeakThrottle: number;
  onThrottleBark: number;
  overrunAmount: number;
  blipSnapActive: boolean;
  liftOffOverrun: boolean;
  liftOffStrength: number;
}

/**
 * Maps raw pedal input (0..1) into responsive engine load, snap-blip detection,
 * and lift-off overrun triggers without flat-pinning or synthetic oscillation.
 */
export class ThrottleLoadController {
  private smoothedLoad = 0;
  private prevThrottle = 0;
  private recentPeakThrottle = 0;
  private blipSnapTimer = 0;
  private lastLiftOffMs = -10_000;

  public reset(): void {
    this.smoothedLoad = 0;
    this.prevThrottle = 0;
    this.recentPeakThrottle = 0;
    this.blipSnapTimer = 0;
    this.lastLiftOffMs = -10_000;
  }

  public getSmoothedLoad(): number {
    return this.smoothedLoad;
  }

  public getRecentPeakThrottle(): number {
    return this.recentPeakThrottle;
  }

  public update(params: {
    throttle: number;
    rpmNorm: number;
    engineTier?: number;
    inGear?: boolean;
    dt: number;
    nowMs?: number;
    overrunCooldownMs?: number;
  }): ThrottleLoadOutput {
    const safeDt = clampNumber(params.dt, 0.001, 0.05);
    const rawThrottle = clampNumber(params.throttle, 0, 1);
    const rpmNorm = clampNumber(params.rpmNorm, 0, 1);
    const engineTier = clampNumber(params.engineTier ?? 0, 0, 9);
    const nowMs =
      params.nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const cooldownMs = params.overrunCooldownMs ?? 210;

    const throttleDelta = (rawThrottle - this.prevThrottle) / safeDt;

    // Sharp blip snap (~30-45ms attack) and clean immediate collapse on pedal release (~50-75ms release)
    const loadRate =
      rawThrottle > this.smoothedLoad
        ? 30.0 + engineTier * 3.5
        : params.inGear
          ? 18.0 + engineTier * 2.0
          : 22.0 + engineTier * 2.5;
    this.smoothedLoad +=
      (rawThrottle - this.smoothedLoad) * (1 - Math.exp(-loadRate * safeDt));

    if (rawThrottle > 0.14) {
      this.recentPeakThrottle = Math.max(this.recentPeakThrottle, rawThrottle);
    } else {
      this.recentPeakThrottle = Math.max(0, this.recentPeakThrottle - safeDt * 1.45);
    }

    if (throttleDelta > 3.2 && rawThrottle > 0.28) {
      this.blipSnapTimer = 0.16;
    } else {
      this.blipSnapTimer = Math.max(0, this.blipSnapTimer - safeDt);
    }

    const onThrottleBark = clampNumber(
      this.smoothedLoad * (0.62 + 0.38 * rpmNorm),
      0,
      1,
    );
    const overrunAmount = clampNumber(
      rpmNorm * (1 - clampNumber(this.smoothedLoad * 1.25, 0, 1)),
      0,
      1,
    );

    const sharpRelease =
      this.prevThrottle > 0.10 &&
      rawThrottle <= 0.08 &&
      this.recentPeakThrottle >= 0.32 &&
      rpmNorm >= 0.24 &&
      nowMs - this.lastLiftOffMs >= cooldownMs;

    let liftOffStrength = 0;
    if (sharpRelease) {
      this.lastLiftOffMs = nowMs;
      liftOffStrength = clampNumber(
        0.38 + this.recentPeakThrottle * 0.32 + rpmNorm * 0.30,
        0.38,
        1.0,
      );
      this.recentPeakThrottle = 0;
    }

    this.prevThrottle = rawThrottle;

    return {
      rawThrottle,
      smoothedLoad: this.smoothedLoad,
      throttleDelta,
      recentPeakThrottle: this.recentPeakThrottle,
      onThrottleBark,
      overrunAmount,
      blipSnapActive: this.blipSnapTimer > 0,
      liftOffOverrun: sharpRelease,
      liftOffStrength,
    };
  }
}

export interface DriveRpmSyncInput {
  gearMode: 'P' | 'N' | 'D' | 'M' | 'R';
  activeGearNum: number;
  liveGears: number;
  currentRpm: number;
  speedMs: number;
  rearWheelSpeedKmh: number;
  throttle: number;
  brake: boolean;
  clutchDisengaged: number;
  idleRpm: number;
  redlineRpm: number;
  activeRatio: number;
  finalDrive: number;
  tireRadiusM: number;
  rearWheelSpinSlip: number;
  torquePowerFactor: number;
  gearEngageDipTimer: number;
  airborne: boolean;
  driftMode: boolean;
  isElectric: boolean;
  topSpeedKmh: number;
  engineTier: number;
  elapsedSec: number;
  dt: number;
  lateralSlideActive?: boolean;
  cornerDriftFlareActive?: boolean;
  limiterAggressionDip?: number;
  hasAggressiveExhaust?: boolean;
}

export interface DriveRpmSyncResult {
  targetRpm: number;
  nextRpm: number;
  coupledWheelRpm: number;
  nextRearWheelSpeedKmh: number;
  atLimiter: boolean;
  limiterRippleRpm: number;
  rpmDampRate: number;
}

/**
 * Computes tightly synchronized engine RPM from road speed, active gear ratio,
 * throttle input, and gear-shift state so tachometer, speedometer, and engine
 * pitch stay locked in sync instead of pinning at redline from rest.
 */
export function computeSynchronizedDriveRpm(input: DriveRpmSyncInput): DriveRpmSyncResult {
  const safeDt = clampNumber(input.dt, 0.001, 0.05);
  const throttle = clampNumber(input.throttle, 0, 1);
  const idleRpm = Math.max(450, input.idleRpm || 780);
  const redlineRpm = Math.max(idleRpm + 1200, input.redlineRpm || 7200);
  const liveSpeedKmh = Math.max(0, Math.abs(input.speedMs) * 3.6);
  const engageDip =
    !input.isElectric && input.gearEngageDipTimer > 0
      ? liveSpeedKmh < 4
        ? -95
        : -65
      : 0;

  // Electric vehicles: direct single-speed motor curve tied cleanly to wheel speed
  if (input.isElectric) {
    if (input.gearMode === 'P' || input.gearMode === 'N' || input.clutchDisengaged > 0.72) {
      const nextWheel =
        input.rearWheelSpeedKmh +
        (liveSpeedKmh - input.rearWheelSpeedKmh) * (1 - Math.exp(-10 * safeDt));
      const nextRpm =
        input.currentRpm + (idleRpm - input.currentRpm) * (1 - Math.exp(-12 * safeDt));
      return {
        targetRpm: idleRpm,
        nextRpm: clampNumber(nextRpm, idleRpm * 0.92, redlineRpm),
        coupledWheelRpm: idleRpm,
        nextRearWheelSpeedKmh: nextWheel,
        atLimiter: false,
        limiterRippleRpm: 0,
        rpmDampRate: 12,
      };
    }

    const evBurnoutKmh =
      throttle > 0.14 && input.rearWheelSpinSlip > 0.22
        ? 64 * throttle * clampNumber((input.rearWheelSpinSlip - 0.22) / 0.78, 0, 1)
        : 0;
    const nextWheel =
      input.rearWheelSpeedKmh +
      (Math.max(liveSpeedKmh, evBurnoutKmh) - input.rearWheelSpeedKmh) *
        (1 - Math.exp(-12 * safeDt));
    const evFrac = clampNumber(
      Math.max(liveSpeedKmh, nextWheel) / Math.max(120, input.topSpeedKmh || 200),
      0,
      1,
    );
    const targetRpm = clampNumber(
      idleRpm + evFrac * (redlineRpm - idleRpm) * 0.94,
      idleRpm * 0.92,
      redlineRpm,
    );
    const nextRpm =
      input.currentRpm + (targetRpm - input.currentRpm) * (1 - Math.exp(-16 * safeDt));
    return {
      targetRpm,
      nextRpm,
      coupledWheelRpm: targetRpm,
      nextRearWheelSpeedKmh: nextWheel,
      atLimiter: false,
      limiterRippleRpm: 0,
      rpmDampRate: 16,
    };
  }

  // Park / Neutral / Clutch disengaged: aggressive, snappy free-rev blips with natural inertia drop
  if (input.gearMode === 'P' || input.gearMode === 'N' || input.clutchDisengaged > 0.72) {
    const nextWheel =
      input.rearWheelSpeedKmh +
      (liveSpeedKmh - input.rearWheelSpeedKmh) * (1 - Math.exp(-8 * safeDt));
    const atNeutralLimiter = throttle > 0.80 && input.currentRpm > redlineRpm - 360;
    const limHz = 9.4 + input.engineTier * 1.1;
    const limCyc = (input.elapsedSec * limHz) % 1;
    const dip = input.limiterAggressionDip ?? (-280 - input.engineTier * 45);
    const limiterRippleRpm = atNeutralLimiter ? (limCyc < 0.36 ? dip : 42) : 0;

    // Throttle climb rate & span proportional to pedal depression (blips snap cleanly)
    const targetRpm = clampNumber(
      idleRpm + throttle * (redlineRpm - idleRpm) * 0.99 + limiterRippleRpm,
      idleRpm * 0.92,
      redlineRpm,
    );

    let nextRpm = input.currentRpm;
    let rpmDampRate = 24;
    if (throttle <= 0.04 && input.currentRpm > targetRpm) {
      const aboveTarget = input.currentRpm - targetRpm;
      const approach = clampNumber(aboveTarget / 400, 0.32, 1.0);
      const decelRpmPerSec =
        (4350 + 1.32 * Math.max(0, input.currentRpm - idleRpm)) * approach;
      nextRpm = Math.max(targetRpm, input.currentRpm - decelRpmPerSec * safeDt);
      rpmDampRate = 24;
    } else {
      rpmDampRate =
        targetRpm >= input.currentRpm
          ? 22.5 + throttle * 10.5 + input.engineTier * 3.2
          : 11.5 + input.engineTier * 1.6;
      nextRpm =
        input.currentRpm +
        (targetRpm - input.currentRpm) * (1 - Math.exp(-rpmDampRate * safeDt));
    }

    return {
      targetRpm,
      nextRpm: clampNumber(nextRpm, idleRpm * 0.92, redlineRpm),
      coupledWheelRpm: idleRpm,
      nextRearWheelSpeedKmh: nextWheel,
      atLimiter: atNeutralLimiter,
      limiterRippleRpm,
      rpmDampRate,
    };
  }

  // Reverse gear
  if (input.gearMode === 'R') {
    const revSpinExcess =
      throttle > 0.16 && input.rearWheelSpinSlip > 0.24
        ? 36 * throttle * clampNumber((input.rearWheelSpinSlip - 0.24) / 0.76, 0, 1)
        : 0;
    const nextWheel =
      input.rearWheelSpeedKmh +
      (Math.max(liveSpeedKmh, revSpinExcess) - input.rearWheelSpeedKmh) *
        (1 - Math.exp(-10 * safeDt));
    const revFrac = clampNumber(Math.max(liveSpeedKmh, nextWheel) / 62, 0, 1);
    const launchSlip =
      throttle * (1 - clampNumber(liveSpeedKmh / 14, 0, 1)) * 520;
    const targetRpm = clampNumber(
      idleRpm + revFrac * 4600 + launchSlip,
      idleRpm * 0.92,
      redlineRpm,
    );
    const rate = targetRpm >= input.currentRpm ? 18 : 10;
    const nextRpm =
      input.currentRpm + (targetRpm - input.currentRpm) * (1 - Math.exp(-rate * safeDt));
    return {
      targetRpm,
      nextRpm: clampNumber(nextRpm, idleRpm * 0.92, redlineRpm),
      coupledWheelRpm: idleRpm + revFrac * 4600,
      nextRearWheelSpeedKmh: nextWheel,
      atLimiter: false,
      limiterRippleRpm: 0,
      rpmDampRate: rate,
    };
  }

  // Forward gears (D or M): speed & gear-ratio locked RPM
  const gearTopMs = Math.max(
    10,
    (redlineRpm * Math.PI * input.tireRadiusM) /
      (30 * Math.max(0.25, input.activeRatio * input.finalDrive)),
  );
  const gearTopKmh = gearTopMs * 3.6;
  const freeAirRevKmh =
    input.airborne && throttle > 0.08 ? gearTopKmh * clampNumber(throttle, 0, 1) : 0;

  // Only allow meaningful wheelspin overspeed during real drift/burnout/TCS-off slip (> 0.24),
  // never pinning 1st gear straight to redline from 0 km/h during normal driving!
  const effectiveSpinFraction = clampNumber(
    (input.rearWheelSpinSlip - 0.24) / 0.76,
    0,
    1,
  );
  const wheelSpinTargetKmh =
    !input.airborne &&
    throttle > 0.16 &&
    input.clutchDisengaged < 0.72 &&
    effectiveSpinFraction > 0.01
      ? gearTopKmh *
        clampNumber(throttle * (input.driftMode ? 0.78 : 0.46), 0, 0.82) *
        effectiveSpinFraction
      : 0;

  // During an upshift dip, snap driven wheel speed target toward road speed so pitch drops crisply
  const targetWheelKmh =
    input.gearEngageDipTimer > 0
      ? liveSpeedKmh
      : Math.max(liveSpeedKmh, wheelSpinTargetKmh, freeAirRevKmh);
  const wheelRate = throttle > 0.12 && input.gearEngageDipTimer <= 0 ? 11.5 : 8.5;
  const nextWheel =
    input.rearWheelSpeedKmh +
    (targetWheelKmh - input.rearWheelSpeedKmh) * (1 - Math.exp(-wheelRate * safeDt));

  const effectiveWheelMs = Math.max(liveSpeedKmh, nextWheel) / 3.6;
  const coupledWheelRpm = computeWheelCoupledRpm(
    effectiveWheelMs,
    input.activeRatio,
    input.finalDrive,
    input.tireRadiusM,
  );

  // Realistic clutch / torque-converter launch stall flare from 0..16 km/h only in 1st gear,
  // suppressed cleanly during upshifts and fading monotonically as road speed builds.
  const speedCreepFade = 1 - clampNumber(liveSpeedKmh / 16, 0, 1);
  const torqueScale = clampNumber(input.torquePowerFactor, 0.72, 1.35);
  const launchFlareRpm =
    input.gearEngageDipTimer > 0
      ? 0
      : input.activeGearNum === 1
        ? throttle * speedCreepFade * 620 * torqueScale
        : throttle * speedCreepFade * 120;

  const driftFlareRpm =
    !input.airborne &&
    input.gearEngageDipTimer <= 0 &&
    (input.lateralSlideActive || input.cornerDriftFlareActive) &&
    throttle > 0.35
      ? throttle * 520
      : 0;

  const freeRevBlend =
    input.gearMode === 'M'
      ? input.clutchDisengaged * throttle * (redlineRpm - idleRpm) * 0.75
      : 0;

  const baseDriveRpm = Math.max(idleRpm + engageDip, coupledWheelRpm);
  const atSpeedoLimit =
    liveSpeedKmh >= Math.max(120, (input.topSpeedKmh || 250) - 4) && throttle > 0.85;
  const atLimiter =
    atSpeedoLimit ||
    ((input.gearMode === 'M' ||
      input.activeGearNum >= input.liveGears ||
      input.airborne) &&
      throttle > 0.82 &&
      (coupledWheelRpm >= redlineRpm - 180 || input.currentRpm > redlineRpm - 210));

  const limHzDrive = 9.2 + input.engineTier * 1.1;
  const limCyc = (input.elapsedSec * limHzDrive) % 1;
  const driveDip = input.limiterAggressionDip ?? (-280 - input.engineTier * 45);
  const limiterRippleRpm = atLimiter ? (limCyc < 0.36 ? driveDip : 38) : 0;

  // Allow negative limiter cut ripple to dip RPM cleanly even when wheels are at gearTopMs
  const preLimiterRpm = Math.min(
    redlineRpm,
    baseDriveRpm + launchFlareRpm + driftFlareRpm + freeRevBlend,
  );
  const targetRpm = clampNumber(
    preLimiterRpm + limiterRippleRpm,
    idleRpm * 0.92,
    redlineRpm,
  );

  let nextRpm = input.currentRpm;
  let rpmDampRate = 18;
  if (throttle <= 0.03 && input.currentRpm > targetRpm) {
    const aboveTarget = input.currentRpm - targetRpm;
    const approach = clampNumber(aboveTarget / 400, 0.32, 1.0);
    const decelRpmPerSec =
      (3100 + 1.25 * Math.max(0, input.currentRpm - idleRpm)) * approach;
    nextRpm = Math.max(targetRpm, input.currentRpm - decelRpmPerSec * safeDt);
    rpmDampRate = 21;
  } else {
    const isUpshiftDrop = input.gearEngageDipTimer > 0 && targetRpm < input.currentRpm;
    rpmDampRate = isUpshiftDrop
      ? 42
      : atLimiter
        ? 30 + input.engineTier * 2.5
        : targetRpm >= input.currentRpm
          ? throttle > 0.25
            ? 22.5 + input.engineTier * 2.8
            : 14.5 + input.engineTier * 1.6
          : 10.5 + input.engineTier * 1.4;
    nextRpm =
      input.currentRpm + (targetRpm - input.currentRpm) * (1 - Math.exp(-rpmDampRate * safeDt));
  }

  return {
    targetRpm,
    nextRpm: clampNumber(nextRpm, idleRpm * 0.92, redlineRpm),
    coupledWheelRpm,
    nextRearWheelSpeedKmh: nextWheel,
    atLimiter,
    limiterRippleRpm,
    rpmDampRate,
  };
}

/**
 * Emits crisp, proportional exhaust flame burst events synchronized with
 * real pop/overrun/shift audio decay rather than constant flame sheets.
 */
export class EngineFlameEmitter {
  private listeners = new Set<(event: FlameBurstEvent) => void>();
  private flameLevel = 0;
  private activeDecaySec = 0.065;
  private lastEvent: FlameBurstEvent | null = null;
  private popSeq = 0;

  public onFlameBurst(listener: (event: FlameBurstEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public emitBurst(params: {
    kind: FlameEventKind;
    intensity: number;
    decayMs?: number;
    rpm?: number;
    speedKmh?: number;
    gearLabel?: string;
    timestampMs?: number;
  }): FlameBurstEvent {
    const intensity = clampNumber(params.intensity, 0.15, 1.0);
    const defaultDecay =
      params.kind === 'blip'
        ? 54
        : params.kind === 'upshift'
          ? 64
          : params.kind === 'downshift'
            ? 72
            : params.kind === 'limiter'
              ? 56
              : 78;
    const decayMs = clampNumber(params.decayMs ?? defaultDecay, 35, 160);
    this.popSeq = (this.popSeq + 1) % 1_000_000;
    const event: FlameBurstEvent = {
      kind: params.kind,
      intensity,
      decayMs,
      popIndex: this.popSeq,
      timestampMs:
        params.timestampMs ??
        (typeof performance !== 'undefined' ? performance.now() : Date.now()),
      rpm: Math.round(params.rpm ?? 0),
      speedKmh: Math.round((params.speedKmh ?? 0) * 10) / 10,
      gearLabel: params.gearLabel ?? 'N',
    };
    this.activeDecaySec = decayMs / 1000;
    this.flameLevel = Math.max(this.flameLevel, intensity);
    this.lastEvent = event;
    for (const fn of this.listeners) {
      try {
        fn(event);
      } catch {
        // Ignore listener faults
      }
    }
    return event;
  }

  public update(dt: number, nitroFlameLevel = 0): number {
    const safeDt = clampNumber(dt, 0.001, 0.05);
    const tau = Math.max(0.032, this.activeDecaySec * 0.52);
    this.flameLevel *= Math.exp(-safeDt / tau);
    if (this.flameLevel < 0.012) {
      this.flameLevel = 0;
    }
    if (nitroFlameLevel > 0) {
      this.flameLevel = Math.max(this.flameLevel, clampNumber(nitroFlameLevel, 0, 1.0));
    }
    return this.flameLevel;
  }

  public reset(): void {
    this.flameLevel = 0;
    this.lastEvent = null;
  }

  public getFlameLevel(): number {
    return this.flameLevel;
  }

  public getLastEvent(): FlameBurstEvent | null {
    return this.lastEvent;
  }

  public getPopSeq(): number {
    return this.popSeq;
  }
}

export interface AudioDebugSnapshot {
  profile: string;
  activeCarId: string;
  ignition: 'off' | 'cranking' | 'running';
  throttle: number;
  smoothedLoad: number;
  rpm: number;
  targetRpm: number;
  coupledWheelRpm: number;
  speedKmh: number;
  rearWheelSpeedKmh: number;
  gearLabel: string;
  activeGearNum: number;
  inGear: boolean;
  stemWeights: {
    idle: number;
    bands: Array<{ rpm: number; weight: number; rate: number }>;
  };
  lowpassHz: number;
  flameLevel: number;
  lastFlameEvent: FlameBurstEvent | null;
  lastPopMs: number;
  timestampMs: number;
}

export interface EngineAudioDebugApi {
  getState: () => AudioDebugSnapshot;
  onFlameEvent: (cb: (event: FlameBurstEvent) => void) => () => void;
  triggerTestBlip: (throttle?: number, durationMs?: number) => { scheduled: boolean; throttle: number; durationMs: number };
  triggerTestPop: (intensity?: number, kind?: FlameEventKind) => boolean;
  runSyncSweep: () => Array<{
    speedKmh: number;
    gear: number;
    ratio: number;
    coupledRpm: number;
    nextRpm: number;
  }>;
}

declare global {
  interface Window {
    __cityAudioDebug?: EngineAudioDebugApi;
  }
}

export function runDefaultSyncSweep(params?: {
  ratios?: readonly number[];
  finalDrive?: number;
  tireRadiusM?: number;
  idleRpm?: number;
  redlineRpm?: number;
}): Array<{
  speedKmh: number;
  gear: number;
  ratio: number;
  coupledRpm: number;
  nextRpm: number;
}> {
  const ratios = params?.ratios ?? [4.81, 2.59, 1.70, 1.28, 1.00, 0.84, 0.67];
  const finalDrive = params?.finalDrive ?? 3.46;
  const tireRadiusM = params?.tireRadiusM ?? 0.333;
  const idleRpm = params?.idleRpm ?? 780;
  const redlineRpm = params?.redlineRpm ?? 7600;
  const out: Array<{
    speedKmh: number;
    gear: number;
    ratio: number;
    coupledRpm: number;
    nextRpm: number;
  }> = [];

  let gear = 1;
  let rpm = idleRpm;
  let rearWheelKmh = 0;
  let dipTimer = 0;
  for (let speedKmh = 0; speedKmh <= 190; speedKmh += 10) {
    const ratio = ratios[Math.min(gear - 1, ratios.length - 1)];
    const res = computeSynchronizedDriveRpm({
      gearMode: 'D',
      activeGearNum: gear,
      liveGears: ratios.length,
      currentRpm: rpm,
      speedMs: speedKmh / 3.6,
      rearWheelSpeedKmh: rearWheelKmh,
      throttle: 1.0,
      brake: false,
      clutchDisengaged: 0,
      idleRpm,
      redlineRpm,
      activeRatio: ratio,
      finalDrive,
      tireRadiusM,
      rearWheelSpinSlip: 0.08,
      torquePowerFactor: 1.0,
      gearEngageDipTimer: dipTimer,
      airborne: false,
      driftMode: false,
      isElectric: false,
      topSpeedKmh: 280,
      engineTier: 0,
      elapsedSec: speedKmh * 0.1,
      dt: 0.12,
    });
    rpm = res.nextRpm;
    rearWheelKmh = res.nextRearWheelSpeedKmh;
    out.push({
      speedKmh,
      gear,
      ratio,
      coupledRpm: Math.round(res.coupledWheelRpm),
      nextRpm: Math.round(res.nextRpm),
    });
    if (gear < ratios.length && res.coupledWheelRpm >= redlineRpm * 0.88) {
      gear++;
      dipTimer = 0.22;
    } else {
      dipTimer = Math.max(0, dipTimer - 0.12);
    }
  }
  return out;
}
