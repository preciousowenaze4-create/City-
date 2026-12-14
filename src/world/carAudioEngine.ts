import { computeEngineStemMix } from './carAudioMath';
import type {
  EngineIgnitionState,
  EngineSoundProfile,
  VehicleAudioClips,
} from './vehicleCapabilities';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export interface EngineWorkletConfig {
  seed: number;
  redlineRpm: number;
  smoothing: {
    rpmTauS: number;
    loadTauS: number;
    cutTauS: number;
    combustionTauS: number;
    starterTauS: number;
  };
  firingOrder: number[];
  firingIntervalsDeg?: number[];
  bankBFirstCylinder: number;
  imbalance: { timingDeg: number; gainLo: number; gainHi: number };
  bankB: { gain: number; timingDeg: number };
  jitter: { timingDegLo: number; timingDegHi: number; gainLo: number; gainHi: number };
  lump: { rho: number; sigmaLo: number; sigmaHi: number; fadeRpm: [number, number] };
  pulse: {
    attackS: number;
    decayFracLo: number;
    decayFracHi: number;
    decayMinS: number;
    decayMaxS: number;
    rarefaction: number;
    rarefactionTauMul: number;
    turbulence: number;
    turbulenceOffLoad: number;
    turbulenceLpHz: number;
    loadExponent: number;
    minLoad: number;
    idleLoad: number;
    idleLoadFadeRpm: [number, number];
    rpmGainLo: number;
    rpmGainHi: number;
  };
  support: {
    order3Lo: number;
    order3Hi: number;
    order6: number;
    order1_5: number;
    followerPeriods: number;
    followerMinS: number;
  };
  exhaust: {
    headerA: { delayS: number; feedback: number; lpHz: number };
    headerB: { delayS: number; feedback: number; lpHz: number };
    headerWet: number;
    main: { delayS: number; feedback: number; lpHz: number };
    mainWet: number;
    muffler1: { delayS: number; feedback: number; lpHz: number };
    muffler2: { delayS: number; feedback: number; lpHz: number };
    flapMixClosed: number;
    flapMixOpen: number;
    flapOpenRpm: [number, number];
    tail: { delayS: number; feedback: number; lpHz: number };
    tail2: { delayS: number; feedback: number; lpHz: number };
    stereo: { tailSide: number; bankSide: number };
    gasTemp: { amount: number; tauS: number };
    lowpass: { baseHz: number; perRpmHz: number; loadMin: number; maxHz: number; q: number };
    hollow: number;
    hollowRpm: [number, number];
    gain: number;
  };
  rasp: {
    startRpm: number;
    fullRpm: number;
    hpHz: number;
    drive: number;
    level: number;
    loadMin: number;
    lpHz: number;
    cutGain: number;
  };
  intake: {
    decayMul: number;
    attackS: number;
    presenceRpm: [number, number];
    tonal: number;
    noise: number;
    plenum: { hz: number; q: number; gain: number };
    runner: { hzLo: number; hzHi: number; q: number; gain: number };
    howl: { hzLo: number; hzHi: number; q: number; gain: number };
    direct: number;
    directLpHz: number;
    side: { hz: number; q: number; level: number };
    levelBase: number;
    levelRange: number;
    levelExp: number;
    flapBumps: Array<{ rpm: number; width: number; gain: number }>;
    gain: number;
  };
  mech: {
    orders: number[];
    ampLo: number[];
    ampHi: number[];
    ampRpmExp: number;
    presenceRpm: number;
    tick: {
      levelLo: number;
      levelHi: number;
      decayS: number;
      attackS: number;
      bpHz: number;
      q: number;
      secondTickDeg: number;
    };
    gain: number;
  };
  overrun: {
    armLoad: number;
    liftLoad: number;
    minRpm: number;
    fullRpm: number;
    probBase: number;
    probPerRpm: number;
    windowS: number;
    gainMin: number;
    gainMax: number;
    attackS: number;
    decayMinS: number;
    decayMaxS: number;
    noiseMix: number;
    delayMinS: number;
    delayMaxS: number;
    burstProb: number;
    burstGapMinS: number;
    burstGapMaxS: number;
    minBurstSpacingS: number;
  };
  cut: {
    blatProb: number;
    blatGain: number;
    blatAttackS: number;
    blatDecayS: number;
    blatNoise: number;
  };
  twoStep: {
    blatProb: number;
    blatGain: number;
    bangProb: number;
    bangGain: number;
    burstProb: number;
    delayMinS: number;
    delayMaxS: number;
    minBangSpacingS: number;
  };
  starter: {
    whineOrder: number;
    whineHarmonic2: number;
    whineLevel: number;
    whineNoise: number;
    wobble: number;
    thumpGain: number;
    thumpDecayS: number;
    thumpAttackS: number;
  };
  turbo: {
    spoolRpm: [number, number];
    spoolTauS: number;
    dumpTauS: number;
    cutDump: number;
    torqueLag: number;
    shaftIdle: number;
    shaftUpTauS: number;
    shaftDownTauS: number;
    whine: { hzLo: number; hzHi: number; h2: number; level: number; loadMin: number };
    whoosh: { hzLo: number; hzHi: number; q: number; level: number };
    bov: {
      armLoad: number;
      armBoost: number;
      liftLoad: number;
      shiftGain: number;
      minIntervalS: number;
      dump: number;
      level: number;
      hzStart: number;
      hzEnd: number;
      q: number;
      attackS: number;
      decayS: number;
      flutter: number;
      flutterHz: number;
    };
  } | null;
  supercharger?: {
    hzLo: number;
    hzHi: number;
    level: number;
    loadMin: number;
  } | null;
  dcR: number;
  pulseDcR: number;
}

interface MixerProfileSpec {
  exhaust: number;
  intake: number;
  mech: number;
  drive: number;
  width: number;
  bodyHz: number;
  bodyGainDb: number;
  lowShelf: { hz: number; gainDb: number };
  highShelf: { hz: number; gainDb: number };
  lowpassHz: number;
  outputGain: number;
}

const BASE_WORKLET_TEMPLATE: Omit<EngineWorkletConfig, 'seed' | 'redlineRpm' | 'firingOrder' | 'bankBFirstCylinder' | 'turbo'> = {
  smoothing: { rpmTauS: 0.008, loadTauS: 0.022, cutTauS: 0.002, combustionTauS: 0.015, starterTauS: 0.02 },
  imbalance: { timingDeg: 2.0, gainLo: 0.14, gainHi: 0.06 },
  bankB: { gain: 0.88, timingDeg: 2.2 },
  jitter: { timingDegLo: 0.6, timingDegHi: 0.12, gainLo: 0.08, gainHi: 0.02 },
  lump: { rho: 0.85, sigmaLo: 0.09, sigmaHi: 0.018, fadeRpm: [1100, 3200] },
  pulse: {
    attackS: 0.00024,
    decayFracLo: 0.34,
    decayFracHi: 0.22,
    decayMinS: 0.00038,
    decayMaxS: 0.0045,
    rarefaction: 0.34,
    rarefactionTauMul: 2.4,
    turbulence: 0.28,
    turbulenceOffLoad: 0.26,
    turbulenceLpHz: 2600,
    loadExponent: 0.72,
    minLoad: 0.06,
    idleLoad: 0.18,
    idleLoadFadeRpm: [1400, 2200],
    rpmGainLo: 0.68,
    rpmGainHi: 1.0,
  },
  support: {
    order3Lo: 0.44,
    order3Hi: 0.30,
    order6: 0.32,
    order1_5: 0.18,
    followerPeriods: 0.8,
    followerMinS: 0.003,
  },
  exhaust: {
    headerA: { delayS: 0.0026, feedback: 0.38, lpHz: 4600 },
    headerB: { delayS: 0.00285, feedback: 0.38, lpHz: 4600 },
    headerWet: 0.48,
    main: { delayS: 0.0066, feedback: 0.32, lpHz: 2300 },
    mainWet: 0.52,
    muffler1: { delayS: 0.0011, feedback: -0.35, lpHz: 2800 },
    muffler2: { delayS: 0.00145, feedback: 0.3, lpHz: 2800 },
    flapMixClosed: 0.78,
    flapMixOpen: 0.24,
    flapOpenRpm: [2800, 5000],
    tail: { delayS: 0.00085, feedback: 0.2, lpHz: 7200 },
    tail2: { delayS: 0.00118, feedback: 0.22, lpHz: 6600 },
    stereo: { tailSide: 0.9, bankSide: 0.22 },
    gasTemp: { amount: 0.15, tauS: 0.25 },
    lowpass: { baseHz: 620, perRpmHz: 0.52, loadMin: 0.38, maxHz: 6800, q: 0.7 },
    hollow: 0.016,
    hollowRpm: [1400, 2900],
    gain: 1.0,
  },
  rasp: {
    startRpm: 4600,
    fullRpm: 7200,
    hpHz: 1200,
    drive: 4.5,
    level: 0.24,
    loadMin: 0.38,
    lpHz: 6800,
    cutGain: -0.6,
  },
  intake: {
    decayMul: 1.55,
    attackS: 0.0009,
    presenceRpm: [160, 580],
    tonal: 0.95,
    noise: 0.32,
    plenum: { hz: 380, q: 2.8, gain: 0.95 },
    runner: { hzLo: 1500, hzHi: 1950, q: 2.4, gain: 0.5 },
    howl: { hzLo: 850, hzHi: 1180, q: 2.0, gain: 0.6 },
    direct: 0.24,
    directLpHz: 2300,
    side: { hz: 1150, q: 0.8, level: 0.45 },
    levelBase: 0.10,
    levelRange: 0.82,
    levelExp: 1.2,
    flapBumps: [
      { rpm: 2800, width: 320, gain: 0.22 },
      { rpm: 5000, width: 340, gain: 0.30 },
    ],
    gain: 0.52,
  },
  mech: {
    orders: [6, 9, 12, 18],
    ampLo: [0.005, 0.0035, 0.0025, 0.0012],
    ampHi: [0.016, 0.014, 0.010, 0.008],
    ampRpmExp: 1.5,
    presenceRpm: 150,
    tick: { levelLo: 0.022, levelHi: 0.04, decayS: 0.0004, attackS: 0.0001, bpHz: 5600, q: 2.4, secondTickDeg: 60 },
    gain: 0.88,
  },
  overrun: {
    armLoad: 0.34,
    liftLoad: 0.08,
    minRpm: 3600,
    fullRpm: 5400,
    probBase: 0.006,
    probPerRpm: 0.018,
    windowS: 1.6,
    gainMin: 0.42,
    gainMax: 0.85,
    attackS: 0.00035,
    decayMinS: 0.005,
    decayMaxS: 0.014,
    noiseMix: 0.78,
    delayMinS: 0.002,
    delayMaxS: 0.014,
    burstProb: 0.22,
    burstGapMinS: 0.009,
    burstGapMaxS: 0.022,
    minBurstSpacingS: 0.14,
  },
  cut: { blatProb: 0.38, blatGain: 0.46, blatAttackS: 0.0008, blatDecayS: 0.0045, blatNoise: 0.48 },
  twoStep: {
    blatProb: 0.78,
    blatGain: 0.85,
    bangProb: 0.36,
    bangGain: 1.15,
    burstProb: 0.32,
    delayMinS: 0.004,
    delayMaxS: 0.028,
    minBangSpacingS: 0.055,
  },
  starter: {
    whineOrder: 110,
    whineHarmonic2: 0.38,
    whineLevel: 0.048,
    whineNoise: 0.01,
    wobble: 0.18,
    thumpGain: 0.48,
    thumpDecayS: 0.014,
    thumpAttackS: 0.0018,
  },
  supercharger: null,
  dcR: 0.999,
  pulseDcR: 0.998,
};

function makeTwinTurbo(overrides?: Partial<NonNullable<EngineWorkletConfig['turbo']>>): NonNullable<EngineWorkletConfig['turbo']> {
  return {
    spoolRpm: [2100, 4400],
    spoolTauS: 0.16,
    dumpTauS: 0.12,
    cutDump: 0.35,
    torqueLag: 0.14,
    shaftIdle: 0.14,
    shaftUpTauS: 0.24,
    shaftDownTauS: 0.55,
    whine: { hzLo: 2200, hzHi: 5200, h2: 0.25, level: 0.012, loadMin: 0.25 },
    whoosh: { hzLo: 950, hzHi: 1850, q: 0.7, level: 0.022 },
    bov: {
      armLoad: 0.45,
      armBoost: 0.32,
      liftLoad: 0.12,
      shiftGain: 0.72,
      minIntervalS: 0.28,
      dump: 0.42,
      level: 0.022,
      hzStart: 2500,
      hzEnd: 920,
      q: 2.4,
      attackS: 0.004,
      decayS: 0.045,
      flutter: 0.72,
      flutterHz: 26,
    },
    ...overrides,
  };
}

export function buildWorkletConfigForProfile(profile: EngineSoundProfile): {
  worklet: EngineWorkletConfig;
  mixer: MixerProfileSpec;
} {
  switch (profile) {
    case 'bmw_m2_cs_s58_i6':
      return {
        worklet: {
          ...BASE_WORKLET_TEMPLATE,
          seed: 0x5802,
          redlineRpm: 7200,
          firingOrder: [1, 5, 3, 6, 2, 4],
          bankBFirstCylinder: 4, // twin-scroll 3+3 divided manifold
          bankB: { gain: 0.92, timingDeg: 1.6 },
          exhaust: {
            ...BASE_WORKLET_TEMPLATE.exhaust,
            headerA: { delayS: 0.00255, feedback: 0.38, lpHz: 4800 },
            headerB: { delayS: 0.00278, feedback: 0.38, lpHz: 4800 },
            main: { delayS: 0.0069, feedback: 0.34, lpHz: 2400 },
            flapOpenRpm: [2600, 4800],
            lowpass: { baseHz: 620, perRpmHz: 0.56, loadMin: 0.36, maxHz: 6800, q: 0.72 },
          },
          rasp: { ...BASE_WORKLET_TEMPLATE.rasp, startRpm: 4200, fullRpm: 7000, level: 0.28 },
          mech: { ...BASE_WORKLET_TEMPLATE.mech, orders: [6, 9, 12, 18] },
          turbo: makeTwinTurbo({
            spoolRpm: [2000, 4200],
            whine: { hzLo: 2300, hzHi: 5200, h2: 0.22, level: 0.011, loadMin: 0.25 },
            bov: { ...makeTwinTurbo().bov, level: 0.018 },
          }),
        },
        mixer: {
          exhaust: 1.15,
          intake: 0.78,
          mech: 0.75,
          drive: 1.15,
          width: 1.0,
          bodyHz: 132,
          bodyGainDb: 3.4,
          lowShelf: { hz: 115, gainDb: 2.5 },
          highShelf: { hz: 3600, gainDb: 0.5 },
          lowpassHz: 11500,
          outputGain: 1.05,
        },
      };

    case 'v8_amg':
      return {
        worklet: {
          ...BASE_WORKLET_TEMPLATE,
          seed: 0x4008,
          redlineRpm: 7000,
          firingOrder: [1, 5, 4, 8, 6, 3, 7, 2],
          bankBFirstCylinder: 5,
          imbalance: { timingDeg: 3.2, gainLo: 0.18, gainHi: 0.08 },
          bankB: { gain: 0.84, timingDeg: 4.5 },
          lump: { rho: 0.87, sigmaLo: 0.14, sigmaHi: 0.025, fadeRpm: [1100, 3100] },
          exhaust: {
            ...BASE_WORKLET_TEMPLATE.exhaust,
            headerA: { delayS: 0.0032, feedback: 0.42, lpHz: 4200 },
            headerB: { delayS: 0.00365, feedback: 0.42, lpHz: 4200 },
            main: { delayS: 0.0078, feedback: 0.36, lpHz: 2100 },
            flapOpenRpm: [2200, 4400],
            lowpass: { baseHz: 520, perRpmHz: 0.48, loadMin: 0.38, maxHz: 5800, q: 0.72 },
          },
          rasp: { ...BASE_WORKLET_TEMPLATE.rasp, startRpm: 4600, fullRpm: 6900, level: 0.22 },
          mech: { ...BASE_WORKLET_TEMPLATE.mech, orders: [8, 12, 16] },
          turbo: makeTwinTurbo({
            spoolRpm: [1900, 4000],
            whine: { hzLo: 2000, hzHi: 4600, h2: 0.2, level: 0.009, loadMin: 0.25 },
          }),
        },
        mixer: {
          exhaust: 1.24,
          intake: 0.72,
          mech: 0.72,
          drive: 1.28,
          width: 1.05,
          bodyHz: 105,
          bodyGainDb: 4.2,
          lowShelf: { hz: 98, gainDb: 3.6 },
          highShelf: { hz: 3200, gainDb: -0.5 },
          lowpassHz: 10500,
          outputGain: 1.08,
        },
      };

    case 'v10_huracan':
      return {
        worklet: {
          ...BASE_WORKLET_TEMPLATE,
          seed: 0x5210,
          redlineRpm: 8500,
          firingOrder: [1, 6, 5, 10, 2, 7, 3, 8, 4, 9],
          firingIntervalsDeg: [54, 90, 54, 90, 54, 90, 54, 90, 54, 90],
          bankBFirstCylinder: 6,
          imbalance: { timingDeg: 1.8, gainLo: 0.12, gainHi: 0.05 },
          bankB: { gain: 0.90, timingDeg: 1.8 },
          lump: { rho: 0.84, sigmaLo: 0.075, sigmaHi: 0.015, fadeRpm: [1300, 3400] },
          pulse: {
            ...BASE_WORKLET_TEMPLATE.pulse,
            decayFracLo: 0.28,
            decayFracHi: 0.18,
            decayMinS: 0.00030,
          },
          exhaust: {
            ...BASE_WORKLET_TEMPLATE.exhaust,
            headerA: { delayS: 0.00215, feedback: 0.42, lpHz: 5600 },
            headerB: { delayS: 0.00232, feedback: 0.42, lpHz: 5600 },
            main: { delayS: 0.0054, feedback: 0.32, lpHz: 2900 },
            flapOpenRpm: [3200, 5600],
            lowpass: { baseHz: 780, perRpmHz: 0.62, loadMin: 0.35, maxHz: 8200, q: 0.7 },
          },
          rasp: { ...BASE_WORKLET_TEMPLATE.rasp, startRpm: 5400, fullRpm: 8300, drive: 5.2, level: 0.36, lpHz: 8200 },
          intake: {
            ...BASE_WORKLET_TEMPLATE.intake,
            howl: { hzLo: 1050, hzHi: 1420, q: 2.1, gain: 0.78 },
            gain: 0.62,
          },
          mech: { ...BASE_WORKLET_TEMPLATE.mech, orders: [5, 10, 15] },
          turbo: null,
        },
        mixer: {
          exhaust: 1.12,
          intake: 0.92,
          mech: 0.86,
          drive: 1.18,
          width: 1.1,
          bodyHz: 158,
          bodyGainDb: 2.8,
          lowShelf: { hz: 130, gainDb: 1.6 },
          highShelf: { hz: 3800, gainDb: 1.8 },
          lowpassHz: 14500,
          outputGain: 1.04,
        },
      };

    case 'v6_gtr':
      return {
        worklet: {
          ...BASE_WORKLET_TEMPLATE,
          seed: 0x3806,
          redlineRpm: 7100,
          firingOrder: [1, 2, 3, 4, 5, 6],
          bankBFirstCylinder: 4,
          bankB: { gain: 0.88, timingDeg: 2.2 },
          exhaust: {
            ...BASE_WORKLET_TEMPLATE.exhaust,
            headerA: { delayS: 0.0027, feedback: 0.40, lpHz: 4600 },
            headerB: { delayS: 0.00295, feedback: 0.40, lpHz: 4600 },
            main: { delayS: 0.0068, feedback: 0.34, lpHz: 2300 },
            flapOpenRpm: [2800, 5000],
            lowpass: { baseHz: 590, perRpmHz: 0.52, loadMin: 0.38, maxHz: 6500, q: 0.7 },
          },
          mech: { ...BASE_WORKLET_TEMPLATE.mech, orders: [6, 9, 12, 18] },
          turbo: makeTwinTurbo({
            spoolRpm: [2100, 4300],
            whine: { hzLo: 2400, hzHi: 5800, h2: 0.28, level: 0.017, loadMin: 0.22 },
            bov: { ...makeTwinTurbo().bov, level: 0.030, flutterHz: 28 },
          }),
        },
        mixer: {
          exhaust: 1.14,
          intake: 0.88,
          mech: 0.78,
          drive: 1.18,
          width: 1.0,
          bodyHz: 122,
          bodyGainDb: 3.5,
          lowShelf: { hz: 112, gainDb: 2.5 },
          highShelf: { hz: 3400, gainDb: 0.4 },
          lowpassHz: 11200,
          outputGain: 1.05,
        },
      };

    case 'i4_turbo':
      return {
        worklet: {
          ...BASE_WORKLET_TEMPLATE,
          seed: 0x2004,
          redlineRpm: 6800,
          firingOrder: [1, 3, 4, 2],
          bankBFirstCylinder: 3,
          bankB: { gain: 0.96, timingDeg: 0.8 },
          exhaust: {
            ...BASE_WORKLET_TEMPLATE.exhaust,
            headerA: { delayS: 0.0024, feedback: 0.35, lpHz: 4400 },
            headerB: { delayS: 0.00255, feedback: 0.35, lpHz: 4400 },
            main: { delayS: 0.0061, feedback: 0.32, lpHz: 2350 },
            flapOpenRpm: [2900, 5000],
            lowpass: { baseHz: 610, perRpmHz: 0.50, loadMin: 0.38, maxHz: 6200, q: 0.7 },
          },
          mech: { ...BASE_WORKLET_TEMPLATE.mech, orders: [4, 6, 8, 12] },
          turbo: makeTwinTurbo({
            spoolRpm: [1900, 4100],
            whine: { hzLo: 2300, hzHi: 5500, h2: 0.25, level: 0.016, loadMin: 0.22 },
            bov: { ...makeTwinTurbo().bov, level: 0.028 },
          }),
        },
        mixer: {
          exhaust: 1.12,
          intake: 0.86,
          mech: 0.76,
          drive: 1.1,
          width: 0.95,
          bodyHz: 138,
          bodyGainDb: 3.2,
          lowShelf: { hz: 120, gainDb: 2.2 },
          highShelf: { hz: 3400, gainDb: 0 },
          lowpassHz: 10800,
          outputGain: 1.05,
        },
      };

    case 'flat6_gt':
      return {
        worklet: {
          ...BASE_WORKLET_TEMPLATE,
          seed: 0x0911,
          redlineRpm: 7400,
          firingOrder: [1, 6, 2, 4, 3, 5],
          bankBFirstCylinder: 4,
          imbalance: { timingDeg: 2.5, gainLo: 0.15, gainHi: 0.08 },
          bankB: { gain: 0.86, timingDeg: 3.0 },
          exhaust: {
            ...BASE_WORKLET_TEMPLATE.exhaust,
            headerA: { delayS: 0.0024, feedback: 0.40, lpHz: 5000 },
            headerB: { delayS: 0.0026, feedback: 0.40, lpHz: 5000 },
            main: { delayS: 0.0062, feedback: 0.30, lpHz: 2500 },
            flapOpenRpm: [3000, 5500],
            lowpass: { baseHz: 700, perRpmHz: 0.56, loadMin: 0.35, maxHz: 7500, q: 0.7 },
          },
          rasp: { ...BASE_WORKLET_TEMPLATE.rasp, startRpm: 5000, fullRpm: 7350, drive: 5.0, level: 0.32, lpHz: 7800 },
          mech: { ...BASE_WORKLET_TEMPLATE.mech, orders: [6, 9, 12, 18] },
          turbo: null,
        },
        mixer: {
          exhaust: 1.14,
          intake: 0.88,
          mech: 0.84,
          drive: 1.15,
          width: 1.05,
          bodyHz: 148,
          bodyGainDb: 3.0,
          lowShelf: { hz: 120, gainDb: 2.0 },
          highShelf: { hz: 3500, gainDb: 1.0 },
          lowpassHz: 13200,
          outputGain: 1.04,
        },
      };

    case 'v8_supercharged':
      return {
        worklet: {
          ...BASE_WORKLET_TEMPLATE,
          seed: 0x6208,
          redlineRpm: 6500,
          firingOrder: [1, 8, 4, 3, 6, 5, 7, 2],
          bankBFirstCylinder: 5,
          imbalance: { timingDeg: 3.6, gainLo: 0.22, gainHi: 0.09 },
          bankB: { gain: 0.82, timingDeg: 4.8 },
          lump: { rho: 0.88, sigmaLo: 0.17, sigmaHi: 0.03, fadeRpm: [1050, 2900] },
          exhaust: {
            ...BASE_WORKLET_TEMPLATE.exhaust,
            headerA: { delayS: 0.0034, feedback: 0.42, lpHz: 4000 },
            headerB: { delayS: 0.00385, feedback: 0.42, lpHz: 4000 },
            main: { delayS: 0.0082, feedback: 0.38, lpHz: 1950 },
            flapOpenRpm: [2100, 4200],
            lowpass: { baseHz: 490, perRpmHz: 0.46, loadMin: 0.40, maxHz: 5500, q: 0.72 },
          },
          rasp: { ...BASE_WORKLET_TEMPLATE.rasp, startRpm: 4500, fullRpm: 6450, level: 0.22 },
          mech: { ...BASE_WORKLET_TEMPLATE.mech, orders: [8, 12, 16] },
          turbo: null,
          supercharger: {
            hzLo: 1100,
            hzHi: 5400,
            level: 0.022,
            loadMin: 0.28,
          },
        },
        mixer: {
          exhaust: 1.24,
          intake: 0.75,
          mech: 0.92,
          drive: 1.32,
          width: 1.05,
          bodyHz: 98,
          bodyGainDb: 4.5,
          lowShelf: { hz: 92, gainDb: 4.0 },
          highShelf: { hz: 3200, gainDb: 0.6 },
          lowpassHz: 10800,
          outputGain: 1.08,
        },
      };
  }
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function applyFades(data: Float32Array, sr: number, fadeInS = 0.0005, fadeOutS = 0.005): void {
  const nIn = Math.max(1, Math.round(fadeInS * sr));
  const nOut = Math.max(1, Math.round(fadeOutS * sr));
  for (let i = 0; i < nIn && i < data.length; i++) {
    data[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / nIn);
  }
  for (let i = 0; i < nOut && i < data.length; i++) {
    data[data.length - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / nOut);
  }
}

function bandpassInPlace(data: Float32Array, sr: number, hz: number, q: number): void {
  const w = (2 * Math.PI * hz) / sr;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const b2 = -alpha / a0;
  const a1 = (-2 * Math.cos(w)) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    data[i] = y;
  }
}

function lowpass1InPlace(data: Float32Array, sr: number, hz: number): void {
  const c = 1 - Math.exp((-2 * Math.PI * hz) / sr);
  let y = 0;
  for (let i = 0; i < data.length; i++) {
    y += c * (data[i] - y);
    data[i] = y;
  }
}

function normalizeInPlace(data: Float32Array, level: number): void {
  let peak = 0;
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  if (peak > 0) {
    for (let i = 0; i < data.length; i++) data[i] *= level / peak;
  }
}

function saturator(u: number, asym: number): number {
  const t = Math.tanh(asym);
  return (Math.tanh(u + asym) - t) / (1 - t * t);
}

function makeDriveCurve(range = 6, asymmetry = 0.12, n = 4096): Float32Array<ArrayBuffer> {
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = saturator(x * range, asymmetry) / range;
  }
  return curve;
}

function makeCeilingCurve(ceiling = 0.891, knee = 0.75, n = 4096): Float32Array<ArrayBuffer> {
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  const k = knee * ceiling;
  const span = ceiling - k;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= k ? a : k + span * Math.tanh((a - k) / span);
    curve[i] = Math.sign(x) * Math.min(y, ceiling);
  }
  return curve;
}

/**
 * Physical Real-Time Multi-Cylinder Car Audio Engine.
 *
 * Driven by `/audio/engine-worklet.js` (crank-angle physical combustion + headers +
 * muffler flap + twin stereo tailpipes + intake formants + turbo/supercharger + starter).
 * - Zero fake WAV loops or organ-like static oscillators.
 * - Pre-warmed on first gesture so starter solenoid -> cranking -> single catch bark -> idle plays instantly.
 * - Distinct cylinder firing order & acoustic signature per vehicle profile.
 */
export class CarAudioEngine {
  private ctx: AudioContext | null = null;
  private workletModulePromise: Promise<void> | null = null;
  private workletModuleReady = false;

  // Master mixer graph
  private splitter: ChannelSplitterNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private voiceExhaust: GainNode | null = null;
  private voiceExhaustSide: GainNode | null = null;
  private voiceIntake: GainNode | null = null;
  private voiceIntakeSide: GainNode | null = null;
  private voiceMech: GainNode | null = null;
  private widthL: GainNode | null = null;
  private widthR: GainNode | null = null;
  private preDrive: GainNode | null = null;
  private postDrive: GainNode | null = null;
  private bodyFilter: BiquadFilterNode | null = null;
  private lowShelf: BiquadFilterNode | null = null;
  private highShelf: BiquadFilterNode | null = null;
  private mixLowpass: BiquadFilterNode | null = null;
  private presetOut: GainNode | null = null;
  private eventsBus: GainNode | null = null;
  private masterVolume: GainNode | null = null;
  private mixerNodes: AudioNode[] = [];

  // One-shot mechanical buffers (solenoid click, catch bark, shift crack, shutdown click/thud)
  private oneShots: {
    solenoid: AudioBuffer;
    catchBark: AudioBuffer;
    shiftCrack: AudioBuffer;
    shutdownClick: AudioBuffer;
    shutdownThud: AudioBuffer;
  } | null = null;

  // Tire screech dual-resonant noise layer
  private tireNoiseBuffer: AudioBuffer | null = null;
  private tireSrc: AudioBufferSourceNode | null = null;
  private tireFilterA: BiquadFilterNode | null = null;
  private tireFilterB: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  private profile: EngineSoundProfile = 'bmw_m2_cs_s58_i6';
  private idleRpm = 780;
  private redlineRpm = 7200;

  private prevIgnition: EngineIgnitionState = 'off';
  private smoothedLoad = 0;
  private shiftCutUntilMs = 0;
  private lastPopMs = 0;
  private pendingStartSeq: 'none' | 'crank' | 'run' = 'none';
  private mountingNode = false;

  private initialized = false;
  private muted = false;
  private suspendedByVisibility = false;
  private gestureUnlockBound = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.bindFirstGesturePreload();
    }
  }

  private bindFirstGesturePreload(): void {
    if (this.gestureUnlockBound || typeof window === 'undefined') return;
    this.gestureUnlockBound = true;
    const onFirstGesture = () => {
      void this.unlock();
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('touchstart', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
    };
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
  }

  public async unlock(): Promise<void> {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
    }
    if (this.ctx.state === 'suspended' && !this.suspendedByVisibility) {
      await this.ctx.resume().catch(() => {});
    }

    if (!this.initialized) {
      this.initialized = true;
      this.buildMixerGraph(this.ctx);
      this.oneShots = this.buildOneShotBuffers(this.ctx);
      this.tireNoiseBuffer = this.buildTireNoiseBuffer(this.ctx);
      this.ensureTireVoice(this.ctx);
    }

    if (this.ctx.audioWorklet && !this.workletModulePromise) {
      this.workletModulePromise = this.ctx.audioWorklet
        .addModule('/audio/engine-worklet.js')
        .then(() => {
          this.workletModuleReady = true;
          // If ignition already started while module loaded (~5ms), mount worklet immediately!
          if (this.prevIgnition !== 'off' && !this.workletNode) {
            this.mountWorkletNode();
          }
        })
        .catch((err) => {
          console.error('[carAudioEngine] Failed to load engine AudioWorklet:', err);
          this.workletModulePromise = null;
        });
    }

    if (this.workletModulePromise && !this.workletModuleReady) {
      await this.workletModulePromise;
    }
  }

  public isStartReady(): boolean {
    return (
      this.initialized &&
      this.workletModuleReady &&
      Boolean(this.ctx) &&
      this.ctx?.state === 'running'
    );
  }

  private buildMixerGraph(ctx: AudioContext): void {
    const { mixer: M } = buildWorkletConfigForProfile(this.profile);

    const splitter = ctx.createChannelSplitter(5);
    const mono = <T extends AudioNode>(n: T): T => {
      n.channelCount = 1;
      n.channelCountMode = 'explicit';
      return n;
    };

    const midBus = mono(ctx.createGain());
    const sideBus = mono(ctx.createGain());
    midBus.gain.value = 0.42;
    sideBus.gain.value = 0.42;

    const voiceExhaust = mono(ctx.createGain());
    const voiceExhaustSide = mono(ctx.createGain());
    const voiceIntake = mono(ctx.createGain());
    const voiceIntakeSide = mono(ctx.createGain());
    const voiceMech = mono(ctx.createGain());

    splitter.connect(voiceExhaust, 0);
    splitter.connect(voiceExhaustSide, 1);
    splitter.connect(voiceIntake, 2);
    splitter.connect(voiceIntakeSide, 3);
    splitter.connect(voiceMech, 4);

    voiceExhaust.connect(midBus);
    voiceIntake.connect(midBus);
    voiceMech.connect(midBus);
    voiceExhaustSide.connect(sideBus);
    voiceIntakeSide.connect(sideBus);

    const widthL = mono(ctx.createGain());
    const widthR = mono(ctx.createGain());
    const busL = mono(ctx.createGain());
    const busR = mono(ctx.createGain());
    sideBus.connect(widthL).connect(busL);
    sideBus.connect(widthR).connect(busR);
    midBus.connect(busL);
    midBus.connect(busR);

    const merger = ctx.createChannelMerger(2);
    busL.connect(merger, 0, 0);
    busR.connect(merger, 0, 1);

    const preDrive = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    shaper.curve = makeDriveCurve(6, 0.12);
    shaper.oversample = '2x';
    const postDrive = ctx.createGain();

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 20;
    hp.Q.value = Math.SQRT1_2;

    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'peaking';
    bodyFilter.frequency.value = M.bodyHz;
    bodyFilter.Q.value = 1.0;
    bodyFilter.gain.value = M.bodyGainDb;

    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    const highShelf = ctx.createBiquadFilter();
    highShelf.type = 'highshelf';
    const mixLowpass = ctx.createBiquadFilter();
    mixLowpass.type = 'lowpass';
    mixLowpass.Q.value = 0.7;

    const presetOut = ctx.createGain();
    merger
      .connect(preDrive)
      .connect(shaper)
      .connect(postDrive)
      .connect(hp)
      .connect(bodyFilter)
      .connect(lowShelf)
      .connect(highShelf)
      .connect(mixLowpass)
      .connect(presetOut);

    const eventsBus = ctx.createGain();
    eventsBus.gain.value = 0.82;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 6;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.15;

    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -4;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 0.001;
    lim.release.value = 0.05;

    const ceiling = ctx.createWaveShaper();
    ceiling.curve = makeCeilingCurve(0.891, 0.75);
    ceiling.oversample = 'none';

    const masterVolume = ctx.createGain();
    masterVolume.gain.value = this.muted ? 0 : 0.85;

    presetOut.connect(comp);
    eventsBus.connect(comp);
    comp.connect(lim).connect(ceiling).connect(masterVolume).connect(ctx.destination);

    this.splitter = splitter;
    this.voiceExhaust = voiceExhaust;
    this.voiceExhaustSide = voiceExhaustSide;
    this.voiceIntake = voiceIntake;
    this.voiceIntakeSide = voiceIntakeSide;
    this.voiceMech = voiceMech;
    this.widthL = widthL;
    this.widthR = widthR;
    this.preDrive = preDrive;
    this.postDrive = postDrive;
    this.bodyFilter = bodyFilter;
    this.lowShelf = lowShelf;
    this.highShelf = highShelf;
    this.mixLowpass = mixLowpass;
    this.presetOut = presetOut;
    this.eventsBus = eventsBus;
    this.masterVolume = masterVolume;

    this.mixerNodes = [
      splitter,
      midBus,
      sideBus,
      voiceExhaust,
      voiceExhaustSide,
      voiceIntake,
      voiceIntakeSide,
      voiceMech,
      widthL,
      widthR,
      busL,
      busR,
      merger,
      preDrive,
      shaper,
      postDrive,
      hp,
      bodyFilter,
      lowShelf,
      highShelf,
      mixLowpass,
      presetOut,
      eventsBus,
      comp,
      lim,
      ceiling,
      masterVolume,
    ];

    this.applyMixerSpec(M, ctx.currentTime, true);
  }

  private applyMixerSpec(M: MixerProfileSpec, when: number, immediate = false): void {
    if (
      !this.ctx ||
      !this.voiceExhaust ||
      !this.voiceExhaustSide ||
      !this.voiceIntake ||
      !this.voiceIntakeSide ||
      !this.voiceMech ||
      !this.widthL ||
      !this.widthR ||
      !this.bodyFilter ||
      !this.lowShelf ||
      !this.highShelf ||
      !this.mixLowpass ||
      !this.presetOut ||
      !this.preDrive ||
      !this.postDrive
    ) {
      return;
    }
    const setParam = (p: AudioParam, val: number, tau = 0.05) => {
      if (immediate) p.setValueAtTime(val, when);
      else p.setTargetAtTime(val, when, tau);
    };
    setParam(this.voiceExhaust.gain, M.exhaust);
    setParam(this.voiceExhaustSide.gain, M.exhaust);
    setParam(this.voiceIntake.gain, M.intake);
    setParam(this.voiceIntakeSide.gain, M.intake);
    setParam(this.voiceMech.gain, M.mech);
    setParam(this.widthL.gain, M.width);
    setParam(this.widthR.gain, -M.width);
    this.bodyFilter.frequency.setValueAtTime(M.bodyHz, when);
    setParam(this.bodyFilter.gain, M.bodyGainDb);
    this.lowShelf.frequency.setValueAtTime(M.lowShelf.hz, when);
    setParam(this.lowShelf.gain, M.lowShelf.gainDb);
    this.highShelf.frequency.setValueAtTime(M.highShelf.hz, when);
    setParam(this.highShelf.gain, M.highShelf.gainDb);
    setParam(this.mixLowpass.frequency, M.lowpassHz);
    setParam(this.presetOut.gain, M.outputGain);
    if (immediate) {
      const ref = 0.3;
      this.preDrive.gain.setValueAtTime(1 / 6, when);
      this.postDrive.gain.setValueAtTime((6 * ref) / saturator(ref, 0.12), when);
    }
  }

  private buildOneShotBuffers(ctx: AudioContext) {
    const sr = ctx.sampleRate;
    const rand = rng(0x911 ^ 0xe7e7);
    const makeBuf = (lengthS: number, fill: (d: Float32Array) => void) => {
      const buf = ctx.createBuffer(1, Math.max(1, Math.round(lengthS * sr)), sr);
      fill(buf.getChannelData(0));
      return buf;
    };
    const noiseBurst = (d: Float32Array, decayS: number) => {
      const k = Math.exp(-1 / (decayS * sr));
      let env = 1;
      for (let i = 0; i < d.length; i++) {
        d[i] = (rand() * 2 - 1) * env;
        env *= k;
      }
    };

    const solenoid = makeBuf(0.035, (d) => {
      noiseBurst(d, 0.006);
      const off = Math.round(0.012 * sr);
      const k = Math.exp(-1 / (0.006 * sr));
      let env = 0.7;
      for (let i = off; i < d.length; i++) {
        d[i] += (rand() * 2 - 1) * env;
        env *= k;
      }
      bandpassInPlace(d, sr, 2500, 2);
      applyFades(d, sr);
      normalizeInPlace(d, 0.24);
    });

    const shutdownClick = makeBuf(0.03, (d) => {
      noiseBurst(d, 0.005);
      bandpassInPlace(d, sr, 1800, 2);
      applyFades(d, sr);
      normalizeInPlace(d, 0.14);
    });

    const shiftCrack = makeBuf(0.055, (d) => {
      noiseBurst(d, 0.012);
      bandpassInPlace(d, sr, 1400, 1.2);
      applyFades(d, sr);
      normalizeInPlace(d, 0.18);
    });

    const catchBark = makeBuf(0.22, (d) => {
      const noise = new Float32Array(d.length);
      noiseBurst(noise, 0.06);
      lowpass1InPlace(noise, sr, 850);
      lowpass1InPlace(noise, sr, 850);
      const k = Math.exp(-1 / (0.06 * sr));
      let env = 1;
      for (let i = 0; i < d.length; i++) {
        d[i] = env * Math.sin((2 * Math.PI * 56 * i) / sr) + 0.6 * 4 * noise[i];
        env *= k;
      }
      applyFades(d, sr);
      normalizeInPlace(d, 0.52);
    });

    const shutdownThud = makeBuf(0.35, (d) => {
      const k = Math.exp(-1 / (0.09 * sr));
      let env = 1;
      for (let i = 0; i < d.length; i++) {
        const f = 38 * (1 - (0.2 * i) / d.length);
        d[i] = env * Math.sin((2 * Math.PI * f * i) / sr);
        env *= k;
      }
      applyFades(d, sr);
      normalizeInPlace(d, 0.32);
    });

    return { solenoid, catchBark, shiftCrack, shutdownClick, shutdownThud };
  }

  private playOneShot(
    kind: 'solenoid' | 'catchBark' | 'shiftCrack' | 'shutdownClick' | 'shutdownThud',
    whenOffsetS = 0,
    gain = 1,
  ): void {
    if (!this.ctx || !this.eventsBus || !this.oneShots || this.muted || this.suspendedByVisibility) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.oneShots[kind];
    let dest: AudioNode = src;
    if (gain !== 1) {
      const g = this.ctx.createGain();
      g.gain.value = gain;
      src.connect(g);
      dest = g;
    }
    dest.connect(this.eventsBus);
    src.onended = () => {
      try {
        src.disconnect();
        if (dest !== src) dest.disconnect();
      } catch {
        // Ignore
      }
    };
    src.start(this.ctx.currentTime + Math.max(0, whenOffsetS));
  }

  private buildTireNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.65 + white * 0.35;
      data[i] = last;
    }
    const fade = 1024;
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * t + data[len - fade + i] * (1 - t);
    }
    return buf;
  }

  private ensureTireVoice(ctx: AudioContext): void {
    if (this.tireSrc || !this.tireNoiseBuffer || !this.eventsBus) return;
    const now = ctx.currentTime;

    const tireFilterA = ctx.createBiquadFilter();
    tireFilterA.type = 'bandpass';
    tireFilterA.frequency.setValueAtTime(1080, now);
    tireFilterA.Q.setValueAtTime(3.6, now);

    const tireFilterB = ctx.createBiquadFilter();
    tireFilterB.type = 'peaking';
    tireFilterB.frequency.setValueAtTime(1920, now);
    tireFilterB.Q.setValueAtTime(4.0, now);
    tireFilterB.gain.setValueAtTime(5.5, now);

    const tireGain = ctx.createGain();
    tireGain.gain.setValueAtTime(0, now);

    const tireSrc = ctx.createBufferSource();
    tireSrc.buffer = this.tireNoiseBuffer;
    tireSrc.loop = true;
    tireSrc.connect(tireFilterA);
    tireFilterA.connect(tireFilterB);
    tireFilterB.connect(tireGain);
    tireGain.connect(this.eventsBus);
    tireSrc.start(now);

    this.tireSrc = tireSrc;
    this.tireFilterA = tireFilterA;
    this.tireFilterB = tireFilterB;
    this.tireGain = tireGain;
  }

  private disposeWorkletNode(): void {
    if (!this.workletNode) return;
    try {
      this.workletNode.disconnect();
    } catch {
      // Ignore
    }
    this.workletNode = null;
  }

  private mountWorkletNode(): void {
    if (!this.ctx || !this.splitter || !this.workletModuleReady || this.mountingNode) return;
    this.mountingNode = true;
    try {
      this.disposeWorkletNode();
      const { worklet, mixer } = buildWorkletConfigForProfile(this.profile);
      const effectiveConfig: EngineWorkletConfig = {
        ...worklet,
        redlineRpm: Math.max(worklet.redlineRpm, this.redlineRpm),
      };
      this.applyMixerSpec(mixer, this.ctx.currentTime, false);

      const node = new AudioWorkletNode(this.ctx, 'car-combustion-engine', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [5],
        processorOptions: {
          config: effectiveConfig,
          seed: effectiveConfig.seed,
        },
      });
      node.connect(this.splitter);
      this.workletNode = node;

      if (this.pendingStartSeq === 'crank') {
        this.pendingStartSeq = 'none';
        this.playOneShot('solenoid', 0);
      } else if (this.pendingStartSeq === 'run') {
        this.pendingStartSeq = 'none';
        this.playOneShot('catchBark', 0);
      }
    } catch (err) {
      console.error('[carAudioEngine] Failed to instantiate AudioWorkletNode:', err);
    } finally {
      this.mountingNode = false;
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterVolume && this.ctx) {
      this.masterVolume.gain.setTargetAtTime(
        muted ? 0 : 0.85,
        this.ctx.currentTime,
        0.02,
      );
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setHidden(hidden: boolean): void {
    this.suspendedByVisibility = hidden;
    if (!this.ctx) return;
    if (hidden) {
      this.silenceEngineParams();
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (this.ctx.state === 'suspended' && this.prevIgnition !== 'off') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public setProfile(
    profile: EngineSoundProfile,
    _clips?: VehicleAudioClips,
    rpmRange?: { idleRpm: number; redlineRpm: number },
  ): void {
    const changed = this.profile !== profile;
    this.profile = profile;
    if (rpmRange) {
      this.idleRpm = rpmRange.idleRpm;
      this.redlineRpm = rpmRange.redlineRpm;
    }
    if (changed) {
      this.disposeWorkletNode();
      if (this.ctx && this.workletModuleReady && this.prevIgnition !== 'off') {
        this.mountWorkletNode();
      }
    }
  }

  private silenceEngineParams(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.workletNode) {
      const p = this.workletNode.parameters;
      p.get('combustion')?.setTargetAtTime(0, now, 0.015);
      p.get('starter')?.setTargetAtTime(0, now, 0.015);
      p.get('load')?.setTargetAtTime(0, now, 0.02);
      p.get('cut')?.setTargetAtTime(0, now, 0.01);
      p.get('rpm')?.setTargetAtTime(0, now, 0.04);
    }
    if (this.tireGain) {
      this.tireGain.gain.setTargetAtTime(0, now, 0.02);
    }
  }

  public update(params: {
    ignition: EngineIgnitionState;
    rpm: number;
    throttle: number;
    speedKmh: number;
    slip: number;
    garageSoftMode: boolean;
    inGear?: boolean;
    sportMode?: boolean;
  }): void {
    if (!this.ctx || !this.initialized || this.suspendedByVisibility) {
      return;
    }

    const now = this.ctx.currentTime;
    const {
      ignition,
      rpm,
      throttle,
      speedKmh,
      slip,
      garageSoftMode,
      inGear = false,
      sportMode = false,
    } = params;

    if (ignition === 'off' || garageSoftMode) {
      if (this.prevIgnition === 'running' && !garageSoftMode) {
        this.playOneShot('shutdownClick', 0);
        this.playOneShot('shutdownThud', 0.42);
      }
      this.silenceEngineParams();
      this.prevIgnition = 'off';
      this.pendingStartSeq = 'none';
      this.smoothedLoad = 0;
      return;
    }

    if (this.workletModuleReady && !this.workletNode) {
      this.mountWorkletNode();
    }

    if (ignition === 'cranking') {
      if (this.prevIgnition !== 'cranking') {
        if (this.workletNode) {
          this.playOneShot('solenoid', 0);
          this.pendingStartSeq = 'none';
        } else {
          this.pendingStartSeq = 'crank';
        }
      }
      this.prevIgnition = 'cranking';
      if (this.workletNode) {
        const p = this.workletNode.parameters;
        p.get('rpm')?.setTargetAtTime(clamp(rpm || 300, 180, 420), now, 0.012);
        p.get('load')?.setTargetAtTime(0.22, now, 0.02);
        p.get('combustion')?.setTargetAtTime(0, now, 0.012);
        p.get('starter')?.setTargetAtTime(1, now, 0.012);
        p.get('cut')?.setTargetAtTime(0, now, 0.004);
      }
      return;
    }

    // Running state (transition from cranking or off fires a single clean catch bark)
    if (this.prevIgnition !== 'running') {
      if (this.workletNode) {
        this.playOneShot('catchBark', 0);
        this.pendingStartSeq = 'none';
      } else {
        this.pendingStartSeq = 'run';
      }
    }
    this.prevIgnition = 'running';

    if (!this.workletNode) return;

    const safeRpm = clamp(rpm, this.idleRpm * 0.85, this.redlineRpm + 200);
    const loadInput = clamp(throttle, 0, 1);
    this.smoothedLoad +=
      (loadInput - this.smoothedLoad) * (loadInput > this.smoothedLoad ? 0.34 : 0.18);

    // Subtle idle engine load so idle sounds full; loaded driving opens up intake & exhaust valve
    const effectiveLoad = clamp(
      this.smoothedLoad * (inGear ? 1.0 : 0.92) + (sportMode ? 0.06 : 0),
      0,
      1,
    );

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const isShiftCut = nowMs < this.shiftCutUntilMs;
    const isLimiter = safeRpm >= this.redlineRpm - 140 && loadInput > 0.72;
    const cutVal = isShiftCut ? 0.92 : isLimiter ? 0.65 : 0;

    const p = this.workletNode.parameters;
    p.get('rpm')?.setTargetAtTime(safeRpm, now, 0.012);
    p.get('load')?.setTargetAtTime(effectiveLoad, now, 0.025);
    p.get('combustion')?.setTargetAtTime(1, now, 0.012);
    p.get('starter')?.setTargetAtTime(0, now, 0.015);
    p.get('cut')?.setTargetAtTime(cutVal, now, 0.004);
    p.get('twoStep')?.setTargetAtTime(isLimiter && sportMode ? 0.35 : 0, now, 0.01);

    // Drive waveshaper harmonic warmth with RPM & load
    if (this.preDrive && this.postDrive && this.mixLowpass) {
      const { mixer: M } = buildWorkletConfigForProfile(this.profile);
      const rNorm = clamp(safeRpm / Math.max(4000, this.redlineRpm), 0, 1.05);
      const d = 1 + 2.8 * M.drive * Math.pow(rNorm, 1.5) * (0.4 + 0.6 * effectiveLoad);
      const ref = 0.3;
      this.preDrive.gain.setTargetAtTime(d / 6, now, 0.03);
      this.postDrive.gain.setTargetAtTime((6 * ref) / saturator(d * ref, 0.12), now, 0.03);
      const lpBoost = sportMode ? M.lowpassHz * 1.15 : M.lowpassHz;
      this.mixLowpass.frequency.setTargetAtTime(Math.min(18000, lpBoost), now, 0.05);
    }

    // Tire screech proportional to real lateral/handbrake slip & speed
    if (this.tireGain && this.tireFilterA && this.tireFilterB) {
      const slipAmt = speedKmh > 12 ? clamp((slip - 0.18) / 0.72, 0, 1) : 0;
      const tireVol = slipAmt * clamp(speedKmh / 50, 0.25, 1.0) * 0.26;
      this.tireGain.gain.setTargetAtTime(tireVol, now, 0.035);
      this.tireFilterA.frequency.setTargetAtTime(980 + slipAmt * 520, now, 0.04);
      this.tireFilterB.frequency.setTargetAtTime(1750 + slipAmt * 650, now, 0.04);
    }
  }

  /**
   * Brief DCT/exhaust shift crack + ignition cut blat (never a snare hiss!).
   */
  public triggerShiftPop(intensity = 0.85): void {
    if (!this.ctx || this.muted || this.suspendedByVisibility) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastPopMs < 200) return;
    this.lastPopMs = nowMs;
    this.shiftCutUntilMs = nowMs + 68;
    if (this.smoothedLoad > 0.35) {
      this.playOneShot('shiftCrack', 0, clamp(intensity, 0.35, 1.0));
    }
  }

  public triggerImpact(severity: number): void {
    if (!this.ctx || !this.eventsBus || this.muted) return;
    const s = clamp(severity, 0.15, 1);
    const now = this.ctx.currentTime;

    const dur = 0.24;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.exp(-i / (len * 0.24));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280 + s * 320, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.55 * s, now);
    noiseSrc.connect(filter);
    filter.connect(g);
    g.connect(this.eventsBus);
    noiseSrc.start(now);
    noiseSrc.onended = () => {
      try {
        noiseSrc.disconnect();
        filter.disconnect();
        g.disconnect();
      } catch {
        // Ignore
      }
    };
  }

  public triggerExplosion(weightKg = 1700): void {
    if (!this.ctx || !this.eventsBus || this.muted) return;
    const now = this.ctx.currentTime;
    const weightScale = clamp(weightKg / 1700, 0.8, 1.35);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115 / Math.sqrt(weightScale), now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.65);

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.85, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
    sub.connect(subGain);
    subGain.connect(this.eventsBus);
    sub.start(now);
    sub.stop(now + 0.75);
    sub.onended = () => {
      try {
        sub.disconnect();
        subGain.disconnect();
      } catch {
        // Ignore
      }
    };

    const dur = 0.85;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.exp(-i / (len * 0.28));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(950, now);
    lp.frequency.exponentialRampToValueAtTime(160, now + dur);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.7, now);

    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(this.eventsBus);
    noise.start(now);
    noise.onended = () => {
      try {
        noise.disconnect();
        lp.disconnect();
        nGain.disconnect();
      } catch {
        // Ignore
      }
    };
  }

  public playGarageArrivalSound(_durationSec = 2.85): boolean {
    return false;
  }

  public cancelGarageArrivalSound(_immediate = true): void {
    // No-op: garage arrival stays quiet until ignition is pressed.
  }

  public dispose(): void {
    this.silenceEngineParams();
    this.disposeWorkletNode();
    try {
      this.tireSrc?.stop();
      this.tireSrc?.disconnect();
    } catch {
      // Ignore
    }
    this.tireSrc = null;
    this.tireFilterA = null;
    this.tireFilterB = null;
    this.tireGain = null;

    for (const n of this.mixerNodes) {
      try {
        n.disconnect();
      } catch {
        // Ignore
      }
    }
    this.mixerNodes = [];
    this.splitter = null;
    this.masterVolume = null;
    this.eventsBus = null;

    try {
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close();
      }
    } catch {
      // Ignore
    }
    this.ctx = null;
    this.initialized = false;
    this.workletModuleReady = false;
    this.workletModulePromise = null;
  }
}

void computeEngineStemMix;

export const carAudioEngine = new CarAudioEngine();
