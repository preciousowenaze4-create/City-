import {
  clampNumber,
  computeMultiBandWeights,
  computeSpatialCarAudio,
  equalPowerCrossfade,
  type SpatialCarAudioInput,
} from './carAudioMath';
import {
  buildEqualPowerFadeIn,
  buildEqualPowerFadeOut,
  computeBmwRunningTargets,
  computeBmwStartupHandoff,
  computeZeroWrapGrainWindow,
  pickNextBmwOffset,
} from './bmwEngineAudioMath';
import {
  computeHellcatRunningTargets,
  computeHellcatStartupHandoff,
  pickNextHellcatOffset,
} from './hellcatEngineAudioMath';
import {
  EngineFlameEmitter,
  ThrottleLoadController,
  runDefaultSyncSweep,
  type AudioDebugSnapshot,
  type FlameBurstEvent,
  type FlameEventKind,
} from './engineAudioController';
import {
  computeSuperchargerAggression,
  ENGINE_SOUND_PACKS,
  SILENT_VEHICLE_AUDIO_CLIPS,
  getEngineAggressionTier,
  type EngineSwapId,
} from './garageVehicles';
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
  smoothing: { rpmTauS: 0.008, loadTauS: 0.022, cutTauS: 0.002, combustionTauS: 0.014, starterTauS: 0.014 },
  imbalance: { timingDeg: 1.8, gainLo: 0.09, gainHi: 0.04 },
  bankB: { gain: 0.90, timingDeg: 1.8 },
  jitter: { timingDegLo: 0.45, timingDegHi: 0.10, gainLo: 0.05, gainHi: 0.015 },
  lump: { rho: 0.86, sigmaLo: 0.042, sigmaHi: 0.012, fadeRpm: [1050, 2900] },
  pulse: {
    attackS: 0.00032,
    decayFracLo: 0.36,
    decayFracHi: 0.24,
    decayMinS: 0.00042,
    decayMaxS: 0.0048,
    rarefaction: 0.32,
    rarefactionTauMul: 2.3,
    turbulence: 0.22,
    turbulenceOffLoad: 0.20,
    turbulenceLpHz: 2300,
    loadExponent: 0.68,
    minLoad: 0.20,
    idleLoad: 0.24,
    idleLoadFadeRpm: [1350, 2200],
    rpmGainLo: 0.65,
    rpmGainHi: 1.18,
  },
  support: {
    order3Lo: 0.40,
    order3Hi: 0.28,
    order6: 0.28,
    order1_5: 0.03,
    followerPeriods: 0.8,
    followerMinS: 0.003,
  },
  exhaust: {
    headerA: { delayS: 0.0026, feedback: 0.22, lpHz: 4200 },
    headerB: { delayS: 0.00285, feedback: 0.22, lpHz: 4200 },
    headerWet: 0.34,
    main: { delayS: 0.0066, feedback: 0.20, lpHz: 2200 },
    mainWet: 0.36,
    muffler1: { delayS: 0.0011, feedback: -0.18, lpHz: 2600 },
    muffler2: { delayS: 0.00145, feedback: 0.16, lpHz: 2600 },
    flapMixClosed: 0.72,
    flapMixOpen: 0.22,
    flapOpenRpm: [2800, 5000],
    tail: { delayS: 0.00085, feedback: 0.12, lpHz: 6800 },
    tail2: { delayS: 0.00118, feedback: 0.12, lpHz: 6400 },
    stereo: { tailSide: 0.45, bankSide: 0.18 },
    gasTemp: { amount: 0.12, tauS: 0.25 },
    lowpass: { baseHz: 680, perRpmHz: 0.54, loadMin: 0.52, maxHz: 6800, q: 0.7 },
    hollow: 0.012,
    hollowRpm: [1400, 2900],
    gain: 1.0,
  },
  rasp: {
    startRpm: 4600,
    fullRpm: 7200,
    hpHz: 1150,
    drive: 2.6,
    level: 0.15,
    loadMin: 0.42,
    lpHz: 6200,
    cutGain: -0.6,
  },
  intake: {
    decayMul: 1.60,
    attackS: 0.0011,
    presenceRpm: [160, 560],
    tonal: 0.90,
    noise: 0.34,
    plenum: { hz: 360, q: 2.5, gain: 0.95 },
    runner: { hzLo: 1450, hzHi: 1850, q: 2.2, gain: 0.45 },
    howl: { hzLo: 820, hzHi: 1120, q: 1.9, gain: 0.55 },
    direct: 0.22,
    directLpHz: 2200,
    side: { hz: 1100, q: 0.8, level: 0.38 },
    levelBase: 0.12,
    levelRange: 0.82,
    levelExp: 1.15,
    flapBumps: [
      { rpm: 2800, width: 320, gain: 0.20 },
      { rpm: 5000, width: 340, gain: 0.26 },
    ],
    gain: 0.54,
  },
  mech: {
    orders: [6, 9, 12, 18],
    ampLo: [0.004, 0.0028, 0.0018, 0.0009],
    ampHi: [0.012, 0.010, 0.007, 0.005],
    ampRpmExp: 1.4,
    presenceRpm: 150,
    tick: { levelLo: 0.008, levelHi: 0.015, decayS: 0.0005, attackS: 0.00015, bpHz: 2900, q: 1.8, secondTickDeg: 60 },
    gain: 0.48,
  },
  overrun: {
    armLoad: 0.34,
    liftLoad: 0.08,
    minRpm: 3600,
    fullRpm: 5400,
    probBase: 0.006,
    probPerRpm: 0.016,
    windowS: 1.5,
    gainMin: 0.38,
    gainMax: 0.72,
    attackS: 0.00045,
    decayMinS: 0.006,
    decayMaxS: 0.015,
    noiseMix: 0.78,
    delayMinS: 0.002,
    delayMaxS: 0.014,
    burstProb: 0.22,
    burstGapMinS: 0.010,
    burstGapMaxS: 0.024,
    minBurstSpacingS: 0.15,
  },
  cut: { blatProb: 0.36, blatGain: 0.40, blatAttackS: 0.0009, blatDecayS: 0.005, blatNoise: 0.48 },
  twoStep: {
    blatProb: 0.74,
    blatGain: 0.78,
    bangProb: 0.34,
    bangGain: 1.0,
    burstProb: 0.30,
    delayMinS: 0.004,
    delayMaxS: 0.028,
    minBangSpacingS: 0.06,
  },
  starter: {
    whineOrder: 96,
    whineHarmonic2: 0.25,
    whineLevel: 0.088,
    whineNoise: 0.12,
    wobble: 0.12,
    thumpGain: 0.25,
    thumpDecayS: 0.022,
    thumpAttackS: 0.005,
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
    whine: { hzLo: 2200, hzHi: 4900, h2: 0.20, level: 0.022, loadMin: 0.25 },
    whoosh: { hzLo: 950, hzHi: 1850, q: 0.85, level: 0.026 },
    bov: {
      armLoad: 0.45,
      armBoost: 0.32,
      liftLoad: 0.12,
      shiftGain: 0.72,
      minIntervalS: 0.28,
      dump: 0.42,
      level: 0.024,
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

export function buildWorkletConfigForProfile(profile: EngineSoundProfile = 'bmw_m2_cs_s58_i6'): {
  worklet: EngineWorkletConfig;
  mixer: MixerProfileSpec;
} {
  if (profile === 'librecorsa_f1_2026') {
    return {
      worklet: {
        ...BASE_WORKLET_TEMPLATE,
        seed: 0x2026,
        redlineRpm: 13000,
        firingOrder: [1, 5, 3, 6, 2, 4],
        bankBFirstCylinder: 4,
        bankB: { gain: 0.95, timingDeg: 1.2 },
        exhaust: {
          ...BASE_WORKLET_TEMPLATE.exhaust,
          headerA: { delayS: 0.0018, feedback: 0.22, lpHz: 8200 },
          headerB: { delayS: 0.0019, feedback: 0.22, lpHz: 8200 },
          main: { delayS: 0.0042, feedback: 0.20, lpHz: 4800 },
          flapOpenRpm: [5000, 7500],
          lowpass: { baseHz: 1200, perRpmHz: 0.85, loadMin: 0.50, maxHz: 16000, q: 0.72 },
        },
        rasp: { ...BASE_WORKLET_TEMPLATE.rasp, startRpm: 6000, fullRpm: 13000, level: 0.20 },
        mech: { ...BASE_WORKLET_TEMPLATE.mech, orders: [6, 12, 18, 24] },
        turbo: null,
      },
      mixer: {
        exhaust: 1.25,
        intake: 0.90,
        mech: 0.52,
        drive: 0.96,
        width: 0.92,
        bodyHz: 180,
        bodyGainDb: 1.8,
        lowShelf: { hz: 120, gainDb: 0 },
        highShelf: { hz: 5200, gainDb: 0 },
        lowpassHz: 19500,
        outputGain: 1.05,
      },
    };
  }
  if (profile === 'polestar_4_ev') {
    return {
      worklet: {
        ...BASE_WORKLET_TEMPLATE,
        seed: 0x4026,
        redlineRpm: 7200,
        firingOrder: [1, 3, 4, 2],
        bankBFirstCylinder: 3,
        turbo: null,
        rasp: { ...BASE_WORKLET_TEMPLATE.rasp, level: 0 },
      },
      mixer: {
        exhaust: 0.45,
        intake: 0.55,
        mech: 0.92,
        drive: 0.5,
        width: 0.72,
        bodyHz: 260,
        bodyGainDb: 0,
        lowShelf: { hz: 140, gainDb: 0 },
        highShelf: { hz: 4200, gainDb: 1.0 },
        lowpassHz: 11000,
        outputGain: 1.0,
      },
    };
  }
  if (profile === 'honda_k20a_i4' || profile === 'turbo_i4_sport') {
    const isTurbo = profile === 'turbo_i4_sport';
    return {
      worklet: {
        ...BASE_WORKLET_TEMPLATE,
        seed: isTurbo ? 0x2020 : 0x20a4,
        redlineRpm: isTurbo ? 7200 : 8600,
        firingOrder: [1, 3, 4, 2],
        bankBFirstCylinder: 3,
        bankB: { gain: 0.96, timingDeg: 1.2 },
        exhaust: {
          ...BASE_WORKLET_TEMPLATE.exhaust,
          headerA: { delayS: 0.0022, feedback: 0.24, lpHz: 5200 },
          headerB: { delayS: 0.00245, feedback: 0.24, lpHz: 5200 },
          main: { delayS: 0.0056, feedback: 0.22, lpHz: 3200 },
          flapOpenRpm: isTurbo ? [3200, 4800] : [5400, 6000],
          lowpass: { baseHz: 760, perRpmHz: 0.62, loadMin: 0.48, maxHz: 8200, q: 0.78 },
        },
        rasp: { ...BASE_WORKLET_TEMPLATE.rasp, startRpm: isTurbo ? 4200 : 5400, fullRpm: isTurbo ? 7000 : 8600, level: 0.21 },
        mech: { ...BASE_WORKLET_TEMPLATE.mech, orders: [4, 8, 12, 16] },
        turbo: isTurbo ? makeTwinTurbo({ spoolRpm: [2200, 4500] }) : null,
      },
      mixer: {
        exhaust: 1.18,
        intake: 0.92,
        mech: 0.56,
        drive: 0.92,
        width: 0.88,
        bodyHz: 158,
        bodyGainDb: 2.8,
        lowShelf: { hz: 120, gainDb: 1.8 },
        highShelf: { hz: 4200, gainDb: 0.9 },
        lowpassHz: 12500,
        outputGain: 1.05,
      },
    };
  }
  if (profile === 'dodge_hellcat_v8') {
    return {
      worklet: {
        ...BASE_WORKLET_TEMPLATE,
        seed: 0x6209,
        redlineRpm: 6200,
        firingOrder: [1, 8, 7, 2, 6, 5, 4, 3],
        bankBFirstCylinder: 5,
        bankB: { gain: 0.96, timingDeg: 2.6 },
        exhaust: {
          ...BASE_WORKLET_TEMPLATE.exhaust,
          headerA: { delayS: 0.0036, feedback: 0.28, lpHz: 2600 },
          headerB: { delayS: 0.0039, feedback: 0.28, lpHz: 2600 },
          main: { delayS: 0.0088, feedback: 0.28, lpHz: 1550 },
          flapOpenRpm: [1800, 3800],
          lowpass: { baseHz: 460, perRpmHz: 0.40, loadMin: 0.62, maxHz: 4600, q: 0.68 },
        },
        rasp: { ...BASE_WORKLET_TEMPLATE.rasp, startRpm: 4200, fullRpm: 6200, level: 0.08 },
        mech: { ...BASE_WORKLET_TEMPLATE.mech, orders: [4, 8, 12] },
        turbo: null,
      },
      mixer: {
        exhaust: 1.32,
        intake: 0.62,
        mech: 0.30,
        drive: 1.05,
        width: 0.96,
        bodyHz: 94,
        bodyGainDb: 3.4,
        lowShelf: { hz: 104, gainDb: 3.0 },
        highShelf: { hz: 4000, gainDb: -2.2 },
        lowpassHz: 7800,
        outputGain: 1.12,
      },
    };
  }
  if (profile === 'american_v8_muscle') {
    return {
      worklet: {
        ...BASE_WORKLET_TEMPLATE,
        seed: 0x6208,
        redlineRpm: 6800,
        firingOrder: [1, 8, 7, 2, 6, 5, 4, 3],
        bankBFirstCylinder: 5,
        bankB: { gain: 0.94, timingDeg: 2.2 },
        exhaust: {
          ...BASE_WORKLET_TEMPLATE.exhaust,
          headerA: { delayS: 0.0031, feedback: 0.24, lpHz: 3600 },
          headerB: { delayS: 0.0034, feedback: 0.24, lpHz: 3600 },
          main: { delayS: 0.0078, feedback: 0.22, lpHz: 1900 },
          flapOpenRpm: [2400, 4400],
          lowpass: { baseHz: 560, perRpmHz: 0.48, loadMin: 0.54, maxHz: 5800, q: 0.72 },
        },
        rasp: { ...BASE_WORKLET_TEMPLATE.rasp, startRpm: 3800, fullRpm: 6600, level: 0.16 },
        mech: { ...BASE_WORKLET_TEMPLATE.mech, orders: [4, 8, 12, 16] },
        turbo: null,
      },
      mixer: {
        exhaust: 1.24,
        intake: 0.78,
        mech: 0.48,
        drive: 1.02,
        width: 0.94,
        bodyHz: 108,
        bodyGainDb: 4.2,
        lowShelf: { hz: 95, gainDb: 3.2 },
        highShelf: { hz: 3200, gainDb: 0.2 },
        lowpassHz: 9800,
        outputGain: 1.06,
      },
    };
  }
  if (profile === 'exotic_v10_supercar') {
    return {
      worklet: {
        ...BASE_WORKLET_TEMPLATE,
        seed: 0x1010,
        redlineRpm: 8800,
        firingOrder: [1, 6, 5, 10, 2, 7, 3, 8, 4, 9],
        bankBFirstCylinder: 6,
        bankB: { gain: 0.95, timingDeg: 1.1 },
        exhaust: {
          ...BASE_WORKLET_TEMPLATE.exhaust,
          headerA: { delayS: 0.0020, feedback: 0.26, lpHz: 6200 },
          headerB: { delayS: 0.00215, feedback: 0.26, lpHz: 6200 },
          main: { delayS: 0.0049, feedback: 0.22, lpHz: 3600 },
          flapOpenRpm: [3600, 5600],
          lowpass: { baseHz: 840, perRpmHz: 0.72, loadMin: 0.46, maxHz: 9600, q: 0.8 },
        },
        rasp: { ...BASE_WORKLET_TEMPLATE.rasp, startRpm: 5200, fullRpm: 8800, level: 0.22 },
        mech: { ...BASE_WORKLET_TEMPLATE.mech, orders: [5, 10, 15, 20] },
        turbo: null,
      },
      mixer: {
        exhaust: 1.20,
        intake: 0.94,
        mech: 0.56,
        drive: 0.94,
        width: 0.92,
        bodyHz: 168,
        bodyGainDb: 2.6,
        lowShelf: { hz: 130, gainDb: 1.5 },
        highShelf: { hz: 4800, gainDb: 1.2 },
        lowpassHz: 13500,
        outputGain: 1.05,
      },
    };
  }
  return {
    worklet: {
      ...BASE_WORKLET_TEMPLATE,
      seed: profile === 'modern_gt_v6' ? 0x3506 : 0x5802,
      redlineRpm: profile === 'modern_gt_v6' ? 7400 : 7200,
      firingOrder: [1, 5, 3, 6, 2, 4],
      bankBFirstCylinder: 4, // twin-scroll 3+3 divided manifold
      bankB: { gain: 0.92, timingDeg: 1.5 },
      exhaust: {
        ...BASE_WORKLET_TEMPLATE.exhaust,
        headerA: { delayS: 0.00255, feedback: 0.22, lpHz: 4400 },
        headerB: { delayS: 0.00278, feedback: 0.22, lpHz: 4400 },
        main: { delayS: 0.0069, feedback: 0.20, lpHz: 2300 },
        flapOpenRpm: [2600, 4800],
        lowpass: { baseHz: 680, perRpmHz: 0.56, loadMin: 0.52, maxHz: 6800, q: 0.72 },
      },
      rasp: { ...BASE_WORKLET_TEMPLATE.rasp, startRpm: 4200, fullRpm: 7000, level: 0.17 },
      mech: { ...BASE_WORKLET_TEMPLATE.mech, orders: [6, 9, 12, 18] },
      turbo: makeTwinTurbo({
        spoolRpm: [2000, 4200],
        whine: { hzLo: 0, hzHi: 0, h2: 0, level: 0, loadMin: 1.0 },
        bov: { ...makeTwinTurbo().bov, level: 0 },
      }),
    },
    mixer: {
      exhaust: 1.15,
      intake: 0.80,
      mech: 0.52,
      drive: 0.95,
      width: 0.92,
      bodyHz: 132,
      bodyGainDb: 3.4,
      lowShelf: { hz: 115, gainDb: 2.5 },
      highShelf: { hz: 3600, gainDb: 0.4 },
      lowpassHz: 11000,
      outputGain: 1.05,
    },
  };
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

function makeWarmDriveCurve(driveAmount = 0, n = 2048): Float32Array<ArrayBuffer> {
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  if (driveAmount <= 0.02) {
    for (let i = 0; i < n; i++) {
      curve[i] = (i / (n - 1)) * 2 - 1;
    }
    return curve;
  }
  const k = 1 + driveAmount * 1.8;
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  return curve;
}

interface LoopVoice {
  rpm: number;
  url: string;
  src: AudioBufferSourceNode;
  gain: GainNode;
  lastGain: number;
  dormant: boolean;
}

interface ActiveLoopVoiceSet {
  clipKey: string;
  idle: LoopVoice | null;
  on: LoopVoice[];
  supercharger: LoopVoice | null;
}

function resolveOnBands(clips: VehicleAudioClips): readonly { rpm: number; url: string }[] {
  if (clips.onLoops && clips.onLoops.length > 0) return clips.onLoops;
  const loRpm = clips.stemRpms?.onLow ?? 1600;
  const hiRpm = clips.stemRpms?.onHigh ?? 5000;
  return clips.onHigh && clips.onHigh !== clips.onLow
    ? [
        { rpm: loRpm, url: clips.onLow },
        { rpm: hiRpm, url: clips.onHigh },
      ]
    : [{ rpm: loRpm, url: clips.onLow }];
}

function buildClipKey(profile: EngineSoundProfile, clips: VehicleAudioClips): string {
  const onUrls = resolveOnBands(clips)
    .map((b) => `${b.rpm}:${b.url}`)
    .join(',');
  return `${profile}|${clips.continuousStartIdle ?? ''}|${clips.start}|${clips.idle}|${onUrls}|${clips.supercharger ?? ''}`;
}

/**
 * Multi-Band Real-Recording Car Audio Engine.
 *
 * Uses each vehicle's full real recorded multi-RPM engine stems (`on_1600`..`on_8200`)
 * with zero cracked/pitch-jumping decel stem switching:
 * - Single-bark real starter crank -> catch -> calm settle (`start.wav`),
 *   cleanly crossfading into steady balanced `idle.wav`.
 * - Full ascending multi-band `onLoops` crossfade on acceleration and smooth
 *   lowpass-warmed glide back down those same clean stems when releasing the pedal.
 * - Throttle-driven twin-screw supercharger roar on supercharged vehicles.
 * - Real exhaust shift crackle/pops (`pop.wav`) when tuned/equipped.
 */
export class CarAudioEngine {
  private ctx: AudioContext | null = null;

  // Audio buffer cache keyed by URL + raw byte cache for zero-wait unlock decode
  private rawBytesCache = new Map<string, ArrayBuffer>();
  private pendingRawFetches = new Map<string, Promise<ArrayBuffer | null>>();
  private bufferCache = new Map<string, AudioBuffer>();
  private pendingFetches = new Map<string, Promise<AudioBuffer | null>>();

  // Master audio bus
  private engineBus: GainNode | null = null;
  private engineCutGain: GainNode | null = null;
  private engineHighpass: BiquadFilterNode | null = null;
  private engineLowShelf: BiquadFilterNode | null = null;
  private engineBarkPeak: BiquadFilterNode | null = null;
  private engineExhDrive: WaveShaperNode | null = null;
  private engineLowpass: BiquadFilterNode | null = null;
  private engineOutGain: GainNode | null = null;
  private superchargerFilter: BiquadFilterNode | null = null;
  private superchargerPresence: BiquadFilterNode | null = null;
  private superchargerLowpass: BiquadFilterNode | null = null;
  private superchargerBusGain: GainNode | null = null;
  private superchargerSpatialGain: GainNode | null = null;
  private carSpatialLowpass: BiquadFilterNode | null = null;
  private carSpatialRearBassEq: BiquadFilterNode | null = null;
  private carSpatialFrontPresenceEq: BiquadFilterNode | null = null;
  private carSpatialGain: GainNode | null = null;
  private carStereoPanner: StereoPannerNode | null = null;
  private carReverbDelayA: DelayNode | null = null;
  private carReverbDelayB: DelayNode | null = null;
  private carReverbFeedbackA: GainNode | null = null;
  private carReverbFeedbackB: GainNode | null = null;
  private carReverbFilter: BiquadFilterNode | null = null;
  private carReverbWetGain: GainNode | null = null;
  private exhaustEventsBus: GainNode | null = null;
  private exhaustSpatialLowpass: BiquadFilterNode | null = null;
  private exhaustSpatialGain: GainNode | null = null;
  private exhaustStereoPanner: StereoPannerNode | null = null;
  private carBodySfxBus: GainNode | null = null;
  private carBodySpatialGain: GainNode | null = null;
  private carBodyStereoPanner: StereoPannerNode | null = null;
  private eventsBus: GainNode | null = null;
  private masterVolume: GainNode | null = null;
  private mixerNodes: AudioNode[] = [];
  private spatialActive = false;

  // Active tuning state
  private tuningEngineId: EngineSwapId = 'stock';
  private tuningExhaustTier = 0;
  private tuningTurboTier = 0;
  private tuningEcuStage = 0;
  private tuningExhaustBurble = false;
  private tuningExhaustShot = false;
  private exhaustCrackListeners = new Set<(intensity: number) => void>();
  private exhaustCrackTimers = new Set<ReturnType<typeof setTimeout>>();
  private throttleController = new ThrottleLoadController();
  private flameEmitter = new EngineFlameEmitter();
  private testBlipUntilMs = 0;
  private testBlipThrottle = 0;
  private debugSnapshot: AudioDebugSnapshot = {
    profile: 'dodge_hellcat_v8',
    activeCarId: 'dodge_challenger_srt_hellcat',
    ignition: 'off',
    throttle: 0,
    smoothedLoad: 0,
    rpm: 0,
    targetRpm: 0,
    coupledWheelRpm: 0,
    speedKmh: 0,
    rearWheelSpeedKmh: 0,
    gearLabel: 'P',
    activeGearNum: 0,
    inGear: false,
    stemWeights: { idle: 1, bands: [] },
    lowpassHz: 18000,
    flameLevel: 0,
    lastFlameEvent: null,
    lastPopMs: 0,
    timestampMs: 0,
  };

  // Active vehicle loop voices & one-shot start clip
  private voiceSet: ActiveLoopVoiceSet | null = null;
  private startSource: AudioBufferSourceNode | null = null;
  private startGain: GainNode | null = null;
  private startHighpass: BiquadFilterNode | null = null;
  private startPresenceEq: BiquadFilterNode | null = null;
  private startHighShelf: BiquadFilterNode | null = null;

  // Dual-phase non-repetitive real-recording BMW running bus (fed exclusively by uploaded idle.wav / start_idle.wav tail)
  private bmwRunHighpass: BiquadFilterNode | null = null;
  private bmwRunLowShelf: BiquadFilterNode | null = null;
  private bmwRunPresenceEq: BiquadFilterNode | null = null;
  private bmwRunHighShelf: BiquadFilterNode | null = null;
  private bmwRunDrive: WaveShaperNode | null = null;
  private bmwRunLowpass: BiquadFilterNode | null = null;
  private bmwRunGain: GainNode | null = null;
  private bmwRunCutGain: GainNode | null = null;
  private bmwVoiceA: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private bmwVoiceB: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private bmwActiveSlot: 'A' | 'B' = 'A';
  private bmwNextSwapAt = 0;
  private bmwRunActive = false;
  private bmwRunBufferKey = '';
  private bmwLastOffsetSec = 0;
  private bmwLastRate = 1.0;
  private bmwStartPlayedForRun = false;
  private bmwHandoffStartSec: number | null = null;
  private bmwLastGearNum = 0;
  private bmwLastDriveAmt = -1;
  private bmwSmoothedLoad = 0;
  private bmwSmoothedRpmNorm = 0;
  private mobileUnlockedPrimeDone = false;
  private static readonly BMW_XFADE_IN = buildEqualPowerFadeIn();
  private static readonly BMW_XFADE_OUT = buildEqualPowerFadeOut();

  // Dedicated dual-phase zero-wrap engine for Dodge Challenger SRT Hellcat
  private hellcatIdleGainNode: GainNode | null = null;
  private hellcatDriveGainNode: GainNode | null = null;
  private hellcatIdleVoiceA: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private hellcatIdleVoiceB: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private hellcatIdleSlot: 'A' | 'B' = 'A';
  private hellcatIdleNextSwapAt = 0;
  private hellcatIdleLastOffsetSec = 0;
  private hellcatBandVoices: {
    rpm: number;
    url: string;
    busGain: GainNode;
    slotA: { src: AudioBufferSourceNode; gain: GainNode } | null;
    slotB: { src: AudioBufferSourceNode; gain: GainNode } | null;
    activeSlot: 'A' | 'B';
    nextSwapAt: number;
    lastOffsetSec: number;
  }[] = [];
  private hellcatIdleActive = false;
  private hellcatDriveBandIdx = -1;
  private hellcatDriveActive = false;
  private hellcatScVoice: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private hellcatLastIdleRate = 1.0;
  private hellcatLastDriveAmt = -1;
  private hellcatStartPlayedForRun = false;
  private hellcatHandoffStartSec: number | null = null;
  private hellcatLastGearNum = 0;
  private hellcatSmoothedLoad = 0;
  private hellcatSmoothedRpmNorm = 0;

  // Tire screech & ground surface rolling/gravel-stone noise layers (non-engine FX)
  private tireNoiseBuffer: AudioBuffer | null = null;
  private tireSrc: AudioBufferSourceNode | null = null;
  private tireScrubFilter: BiquadFilterNode | null = null;
  private tireScrubGain: GainNode | null = null;
  private tireSquealFilter1: BiquadFilterNode | null = null;
  private tireSquealFilter2: BiquadFilterNode | null = null;
  private tireSquealGain: GainNode | null = null;
  private tireLfo: OscillatorNode | null = null;
  private tireLfoGain: AudioNode | null = null;
  private tireGain: GainNode | null = null;

  private gravelNoiseBuffer: AudioBuffer | null = null;
  private gravelSrc: AudioBufferSourceNode | null = null;
  private gravelFilter: BiquadFilterNode | null = null;
  private gravelGain: GainNode | null = null;

  private sfxPreloadStarted = false;
  private sfxCycleIdx = 0;

  private profile: EngineSoundProfile = 'dodge_hellcat_v8';
  private clips: VehicleAudioClips = ENGINE_SOUND_PACKS.dodge_hellcat_v8.clips;
  private idleRpm = ENGINE_SOUND_PACKS.dodge_hellcat_v8.idleRpm;
  private redlineRpm = ENGINE_SOUND_PACKS.dodge_hellcat_v8.redlineRpm;
  private activeClipKey = buildClipKey(
    'dodge_hellcat_v8',
    ENGINE_SOUND_PACKS.dodge_hellcat_v8.clips,
  );
  private profileLoadSeq = 0;

  private prevIgnition: EngineIgnitionState = 'off';
  private smoothedLoad = 0;
  private prevThrottleInput = 0;
  private shiftCutUntilMs = 0;
  private fireDuckUntilMs = 0;
  private lastPopMs = 0;
  private popVariantIdx = 0;
  private exhaustPopSeq = 0;
  private lastScrapeSoundMs = 0;
  private lastSuspensionThudMs = 0;

  // Startup sequencing state (crisp starter crank+catch -> immediate steady idle)
  private startSeqStartedAt = -1;
  private pendingStartPlay = false;
  private pendingStartRequestedMs = 0;
  private startupComplete = false;
  private singleRevBlend = 0;
  private mountRequested = false;
  private garageEngineActive = false;

  private initialized = false;
  private muted = false;
  private suspendedByVisibility = false;
  private gestureUnlockBound = false;
  private masterVolScale = 0.90;
  private carVolScale = 0.88;
  private sfxVolScale = 0.92;
  private tiresVolScale = 0.90;
  private ambienceVolScale = 0.75;

  constructor() {
    if (typeof window !== 'undefined') {
      this.bindFirstGesturePreload();
      this.installDebugHook();
    }
  }

  private installDebugHook(): void {
    if (typeof window === 'undefined') return;
    window.__cityAudioDebug = {
      getState: () => ({ ...this.debugSnapshot }),
      onFlameEvent: (cb) => this.flameEmitter.onFlameBurst(cb),
      triggerTestBlip: (throttle = 0.92, durationMs = 260) => {
        const clampedThr = clampNumber(throttle, 0.1, 1);
        const clampedDur = clampNumber(durationMs, 80, 1500);
        const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        this.testBlipThrottle = clampedThr;
        this.testBlipUntilMs = nowMs + clampedDur;
        this.flameEmitter.emitBurst({
          kind: 'blip',
          intensity: clampNumber(0.35 + clampedThr * 0.32, 0.25, 0.75),
          decayMs: 56,
          rpm: this.debugSnapshot.rpm,
          speedKmh: this.debugSnapshot.speedKmh,
          gearLabel: this.debugSnapshot.gearLabel,
        });
        return { scheduled: true, throttle: clampedThr, durationMs: clampedDur };
      },
      triggerTestPop: (intensity = 0.76, kind: FlameEventKind = 'overrun') => {
        const safeIntensity = clampNumber(intensity, 0.2, 1.0);
        const ok =
          kind === 'overrun'
            ? this.triggerOverrunBurble(safeIntensity)
            : this.triggerShiftPop(safeIntensity, false, kind === 'upshift');
        if (!ok) {
          this.flameEmitter.emitBurst({
            kind,
            intensity: safeIntensity * 0.82,
            decayMs: 68,
            rpm: this.debugSnapshot.rpm,
            speedKmh: this.debugSnapshot.speedKmh,
            gearLabel: this.debugSnapshot.gearLabel,
          });
        }
        return true;
      },
      runSyncSweep: () => runDefaultSyncSweep({
        idleRpm: this.idleRpm,
        redlineRpm: this.redlineRpm,
      }),
    };
  }

  public getFlameEmitter(): EngineFlameEmitter {
    return this.flameEmitter;
  }

  public onFlameBurst(listener: (event: FlameBurstEvent) => void): () => void {
    return this.flameEmitter.onFlameBurst(listener);
  }

  public setTelemetrySyncState(meta: {
    activeCarId?: string;
    targetRpm?: number;
    coupledWheelRpm?: number;
    rearWheelSpeedKmh?: number;
    gearLabel?: string;
    activeGearNum?: number;
    flameLevel?: number;
  }): void {
    if (meta.activeCarId !== undefined) this.debugSnapshot.activeCarId = meta.activeCarId;
    if (meta.targetRpm !== undefined) this.debugSnapshot.targetRpm = Math.round(meta.targetRpm);
    if (meta.coupledWheelRpm !== undefined) {
      this.debugSnapshot.coupledWheelRpm = Math.round(meta.coupledWheelRpm);
    }
    if (meta.rearWheelSpeedKmh !== undefined) {
      this.debugSnapshot.rearWheelSpeedKmh = Math.round(meta.rearWheelSpeedKmh * 10) / 10;
    }
    if (meta.gearLabel !== undefined) this.debugSnapshot.gearLabel = meta.gearLabel;
    if (meta.activeGearNum !== undefined) this.debugSnapshot.activeGearNum = meta.activeGearNum;
    if (meta.flameLevel !== undefined) this.debugSnapshot.flameLevel = meta.flameLevel;
  }

  private getSuperchargerAggression(): number {
    return computeSuperchargerAggression({
      profile: this.profile,
      engineId: this.tuningEngineId,
      turboTier: this.tuningTurboTier,
      ecuStage: this.tuningEcuStage,
    });
  }

  private getSuperchargerClipUrl(): string | null {
    if (this.clips.supercharger) return this.clips.supercharger;
    return null;
  }

  private isSilentProfile(): boolean {
    return this.profile === 'no_audio' || Boolean(this.clips.silent);
  }

  private hasContinuousStartIdle(): boolean {
    return Boolean(
      this.clips.continuousStartIdle &&
        typeof this.clips.idleLoopStartSec === 'number' &&
        typeof this.clips.idleLoopEndSec === 'number' &&
        this.clips.idleLoopEndSec > this.clips.idleLoopStartSec,
    );
  }

  private isStartOnlyProfile(): boolean {
    return Boolean(this.clips.startOnly);
  }

  private isSingleRevProfile(): boolean {
    return Boolean(this.clips.singleRevLoop && this.hasContinuousStartIdle());
  }

  private getActiveClipUrls(): string[] {
    if (this.isSilentProfile()) return [];
    const clipsSnapshot = this.clips;
    const urls = new Set<string>();
    if (clipsSnapshot.continuousStartIdle) urls.add(clipsSnapshot.continuousStartIdle);
    if (clipsSnapshot.start) urls.add(clipsSnapshot.start);
    if (clipsSnapshot.idle) urls.add(clipsSnapshot.idle);
    for (const band of resolveOnBands(clipsSnapshot)) {
      if (band.url) urls.add(band.url);
    }
    if (clipsSnapshot.pop) urls.add(clipsSnapshot.pop);
    if (clipsSnapshot.pops) {
      for (const pUrl of clipsSnapshot.pops) {
        if (pUrl) urls.add(pUrl);
      }
    }
    if (clipsSnapshot.revBlip) urls.add(clipsSnapshot.revBlip);
    const scUrl = this.getSuperchargerClipUrl();
    if (scUrl) urls.add(scUrl);
    return Array.from(urls);
  }

  private async fetchRawBytes(url: string): Promise<ArrayBuffer | null> {
    if (!url || typeof fetch === 'undefined') return null;
    const cached = this.rawBytesCache.get(url);
    if (cached) return cached;
    const inflight = this.pendingRawFetches.get(url);
    if (inflight) return inflight;

    const task = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const ab = await res.arrayBuffer();
        this.rawBytesCache.set(url, ab);
        return ab;
      } catch {
        return null;
      } finally {
        this.pendingRawFetches.delete(url);
      }
    })();

    this.pendingRawFetches.set(url, task);
    return task;
  }

  private prefetchRawStemsForActiveProfile(): void {
    const urls = this.getActiveClipUrls();
    for (const url of urls) {
      void this.fetchRawBytes(url);
    }
  }

  private bindFirstGesturePreload(): void {
    if (this.gestureUnlockBound || typeof window === 'undefined') return;
    this.gestureUnlockBound = true;
    const onFirstGesture = () => {
      this.resumeContextSync();
      void this.unlock();
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('touchstart', onFirstGesture, true);
      window.removeEventListener('touchend', onFirstGesture, true);
      window.removeEventListener('click', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
    };
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchend', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('click', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
  }

  private primeMobileAudioOutput(ctx: AudioContext): void {
    if (this.mobileUnlockedPrimeDone) return;
    try {
      const buf = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
      src.onended = () => {
        try {
          src.disconnect();
        } catch {
          // Ignore
        }
      };
      this.mobileUnlockedPrimeDone = true;
    } catch {
      // Ignore if browser blocks buffer start before gesture
    }
  }

  public resumeContextSync(): boolean {
    if (typeof window === 'undefined') return false;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;
    if (!this.ctx) {
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
    }
    if (!this.initialized) {
      this.initialized = true;
      this.buildMixerGraph(this.ctx);
      this.tireNoiseBuffer = this.buildTireNoiseBuffer(this.ctx);
      this.gravelNoiseBuffer = this.buildGravelNoiseBuffer(this.ctx);
      this.ensureTireVoice(this.ctx);
      this.applyExhaustToneProfile();
    }
    const stateStr = this.ctx.state as string;
    if ((stateStr === 'suspended' || stateStr === 'interrupted') && !this.suspendedByVisibility) {
      void this.ctx.resume().catch(() => {});
    }
    this.primeMobileAudioOutput(this.ctx);
    return this.ctx.state === 'running';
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

    // Build mixer graph and tire/surface voices synchronously BEFORE awaiting resume()
    // so the very first tap (e.g. ignition key or gas pedal) never misses update() or startup!
    if (!this.initialized) {
      this.initialized = true;
      this.buildMixerGraph(this.ctx);
      this.tireNoiseBuffer = this.buildTireNoiseBuffer(this.ctx);
      this.gravelNoiseBuffer = this.buildGravelNoiseBuffer(this.ctx);
      this.ensureTireVoice(this.ctx);
      this.applyExhaustToneProfile();
    }

    const stateStr = this.ctx.state as string;
    const resumePromise =
      (stateStr === 'suspended' || stateStr === 'interrupted') && !this.suspendedByVisibility
        ? this.ctx.resume().catch(() => {})
        : Promise.resolve();
    this.primeMobileAudioOutput(this.ctx);

    void this.preloadRealSfxBuffers();
    await Promise.all([
      resumePromise,
      this.preloadActiveProfileBuffers(this.profileLoadSeq),
    ]);
  }

  public isAudioContextRunning(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  public isGarageAudioReady(): boolean {
    if (this.isSilentProfile() || this.muted || this.masterVolScale <= 0.01 || this.carVolScale <= 0.01) {
      return true;
    }
    const ctxRunning = Boolean(this.initialized && this.ctx && this.ctx.state === 'running');
    if (!ctxRunning || !this.garageEngineActive) {
      return false;
    }
    const hasEngineVoice = Boolean(
      this.voiceSet?.idle ||
        this.startSource ||
        this.bufferCache.has(this.clips.idle) ||
        (this.clips.continuousStartIdle && this.bufferCache.has(this.clips.continuousStartIdle)),
    );
    return hasEngineVoice;
  }

  public isStartReady(): boolean {
    if (this.isSilentProfile()) return false;
    const startKey = this.hasContinuousStartIdle()
      ? this.clips.continuousStartIdle!
      : this.clips.start;
    return Boolean(
      this.initialized &&
        this.ctx &&
        this.ctx.state === 'running' &&
        startKey &&
        this.bufferCache.has(startKey),
    );
  }

  public getSharedAudioContext(): AudioContext | null {
    return this.ctx;
  }

  public getSharedBuffer(url: string): AudioBuffer | null {
    if (!url) return null;
    return this.bufferCache.get(url) ?? null;
  }

  public async loadSharedBuffer(url: string): Promise<AudioBuffer | null> {
    if (!url) return null;
    const cached = this.bufferCache.get(url);
    if (cached) return cached;
    if (!this.ctx) {
      await this.fetchRawBytes(url);
      return null;
    }
    return this.fetchAndDecode(url);
  }

  private async fetchAndDecode(url: string): Promise<AudioBuffer | null> {
    if (!url || !this.ctx) return null;
    const cached = this.bufferCache.get(url);
    if (cached) return cached;

    const inflight = this.pendingFetches.get(url);
    if (inflight) return inflight;

    const task = (async () => {
      try {
        const raw = await this.fetchRawBytes(url);
        if (!raw || !this.ctx || this.ctx.state === 'closed') return null;
        // Pass a copy because decodeAudioData detaches the ArrayBuffer
        const decoded = await this.ctx.decodeAudioData(raw.slice(0));
        this.bufferCache.set(url, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.pendingFetches.delete(url);
      }
    })();

    this.pendingFetches.set(url, task);
    return task;
  }

  private async preloadActiveProfileBuffers(seq: number): Promise<void> {
    if (!this.ctx || this.isSilentProfile()) return;

    const clipsSnapshot = this.clips;
    const keySnapshot = this.activeClipKey;
    const urls = this.getActiveClipUrls();
    if (urls.length === 0) return;

    // Phase 1: Decode start + idle (+ continuous stream, real blip attack & exhaust pops) immediately
    const bootUrls = new Set<string>(
      [
        clipsSnapshot.continuousStartIdle,
        clipsSnapshot.start,
        clipsSnapshot.idle,
        clipsSnapshot.revBlip,
        clipsSnapshot.pop,
        ...(clipsSnapshot.pops ?? []),
      ].filter((u): u is string => Boolean(u)),
    );
    await Promise.all(Array.from(bootUrls).map((u) => this.fetchAndDecode(u)));

    if (seq !== this.profileLoadSeq || keySnapshot !== this.activeClipKey) {
      return;
    }

    if (
      this.pendingStartPlay &&
      (this.prevIgnition !== 'off' || this.garageEngineActive)
    ) {
      this.tryTriggerPendingStart();
    }

    if (
      !this.isStartOnlyProfile() &&
      (this.mountRequested || this.prevIgnition !== 'off' || this.garageEngineActive)
    ) {
      this.mountLoopVoices();
    }

    // Phase 2: Decode all remaining RPM stems in parallel so full multi-band rev/gear range is ready immediately
    const remaining = urls.filter((u) => !bootUrls.has(u) && !this.bufferCache.has(u));
    if (remaining.length > 0) {
      await Promise.all(remaining.map((u) => this.fetchAndDecode(u)));
      if (seq !== this.profileLoadSeq || keySnapshot !== this.activeClipKey) {
        return;
      }
      if (
        !this.isStartOnlyProfile() &&
        (this.mountRequested || this.prevIgnition !== 'off' || this.garageEngineActive)
      ) {
        this.mountLoopVoices();
      }
    }
  }

  private buildMixerGraph(ctx: AudioContext): void {
    const engineBus = ctx.createGain();
    engineBus.gain.value = 1.0;

    const engineCutGain = ctx.createGain();
    engineCutGain.gain.value = 1.0;

    const engineHighpass = ctx.createBiquadFilter();
    engineHighpass.type = 'highpass';
    engineHighpass.frequency.value = 44;
    engineHighpass.Q.value = 0.55;

    const engineLowShelf = ctx.createBiquadFilter();
    engineLowShelf.type = 'lowshelf';
    engineLowShelf.frequency.value = 98;
    engineLowShelf.gain.value = 0;

    const engineBarkPeak = ctx.createBiquadFilter();
    engineBarkPeak.type = 'peaking';
    engineBarkPeak.frequency.value = 620;
    engineBarkPeak.Q.value = 0.72;
    engineBarkPeak.gain.value = 0;

    const engineExhDrive = ctx.createWaveShaper();
    engineExhDrive.curve = makeWarmDriveCurve(0);
    engineExhDrive.oversample = 'none';

    const engineLowpass = ctx.createBiquadFilter();
    engineLowpass.type = 'lowpass';
    engineLowpass.frequency.value = 18000;
    engineLowpass.Q.value = 0.65;

    const engineOutGain = ctx.createGain();
    engineOutGain.gain.value = this.computeEngineOutputGain();

    const startGain = ctx.createGain();
    startGain.gain.value = 1.0;

    // Flat 20 Hz at idle/cold start; tightens up to ~135 Hz on throttle like a real BMW M2 losing sub-boom as bark takes over
    const startHighpass = ctx.createBiquadFilter();
    startHighpass.type = 'highpass';
    startHighpass.frequency.value = 20;
    startHighpass.Q.value = 0.62;

    // Transparent at 0 dB for cold starts & idle; punches 680-1480 Hz on throttle, hollows out on lift-off overrun
    const startPresenceEq = ctx.createBiquadFilter();
    startPresenceEq.type = 'peaking';
    startPresenceEq.frequency.value = 560;
    startPresenceEq.Q.value = 0.78;
    startPresenceEq.gain.value = 0;

    const startHighShelf = ctx.createBiquadFilter();
    startHighShelf.type = 'highshelf';
    startHighShelf.frequency.value = 2100;
    startHighShelf.gain.value = 0;

    // Focused real Hellcat twin-screw blower bus (strips <650Hz V8 mud and >2.4kHz hiss; keeps pure 900-1700Hz scream)
    const superchargerFilter = ctx.createBiquadFilter();
    superchargerFilter.type = 'highpass';
    superchargerFilter.frequency.value = 650;
    superchargerFilter.Q.value = 0.78;

    const superchargerPresence = ctx.createBiquadFilter();
    superchargerPresence.type = 'peaking';
    superchargerPresence.frequency.value = 1120;
    superchargerPresence.Q.value = 1.0;
    superchargerPresence.gain.value = 2.0;

    const superchargerLowpass = ctx.createBiquadFilter();
    superchargerLowpass.type = 'lowpass';
    superchargerLowpass.frequency.value = 2400;
    superchargerLowpass.Q.value = 0.78;

    const superchargerBusGain = ctx.createGain();
    superchargerBusGain.gain.value = 1.0;

    const superchargerSpatialGain = ctx.createGain();
    superchargerSpatialGain.gain.value = 1.0;

    superchargerFilter
      .connect(superchargerPresence)
      .connect(superchargerLowpass)
      .connect(superchargerBusGain)
      .connect(superchargerSpatialGain)
      .connect(engineOutGain);

    engineBus
      .connect(engineCutGain)
      .connect(engineHighpass)
      .connect(engineLowShelf)
      .connect(engineBarkPeak)
      .connect(engineExhDrive)
      .connect(engineLowpass)
      .connect(engineOutGain);

    startGain
      .connect(startHighpass)
      .connect(startPresenceEq)
      .connect(startHighShelf)
      .connect(engineOutGain);

    // Dedicated BMW running engine bus: powerful, warm inline-6 body + smooth throttle/RPM tone shaping
    const bmwRunHighpass = ctx.createBiquadFilter();
    bmwRunHighpass.type = 'highpass';
    bmwRunHighpass.frequency.value = 32;
    bmwRunHighpass.Q.value = 0.62;

    const bmwRunLowShelf = ctx.createBiquadFilter();
    bmwRunLowShelf.type = 'lowshelf';
    bmwRunLowShelf.frequency.value = 108;
    bmwRunLowShelf.gain.value = 4.2;

    const bmwRunPresenceEq = ctx.createBiquadFilter();
    bmwRunPresenceEq.type = 'peaking';
    bmwRunPresenceEq.frequency.value = 540;
    bmwRunPresenceEq.Q.value = 0.72;
    bmwRunPresenceEq.gain.value = 1.6;

    const bmwRunHighShelf = ctx.createBiquadFilter();
    bmwRunHighShelf.type = 'highshelf';
    bmwRunHighShelf.frequency.value = 2350;
    bmwRunHighShelf.gain.value = 1.2;

    const bmwRunDrive = ctx.createWaveShaper();
    bmwRunDrive.curve = makeWarmDriveCurve(0.08);
    bmwRunDrive.oversample = 'none';

    const bmwRunLowpass = ctx.createBiquadFilter();
    bmwRunLowpass.type = 'lowpass';
    bmwRunLowpass.frequency.value = 4200;
    bmwRunLowpass.Q.value = 0.65;

    const bmwRunCutGain = ctx.createGain();
    bmwRunCutGain.gain.value = 1.0;

    const bmwRunGain = ctx.createGain();
    bmwRunGain.gain.value = 0;

    bmwRunHighpass
      .connect(bmwRunLowShelf)
      .connect(bmwRunPresenceEq)
      .connect(bmwRunHighShelf)
      .connect(bmwRunDrive)
      .connect(bmwRunLowpass)
      .connect(bmwRunCutGain)
      .connect(bmwRunGain)
      .connect(engineOutGain);

    const carSpatialLowpass = ctx.createBiquadFilter();
    carSpatialLowpass.type = 'lowpass';
    carSpatialLowpass.frequency.value = 20000;
    carSpatialLowpass.Q.value = 0.65;

    const carSpatialRearBassEq = ctx.createBiquadFilter();
    carSpatialRearBassEq.type = 'lowshelf';
    carSpatialRearBassEq.frequency.value = 138;
    carSpatialRearBassEq.gain.value = 0;

    const carSpatialFrontPresenceEq = ctx.createBiquadFilter();
    carSpatialFrontPresenceEq.type = 'peaking';
    carSpatialFrontPresenceEq.frequency.value = 1850;
    carSpatialFrontPresenceEq.Q.value = 0.85;
    carSpatialFrontPresenceEq.gain.value = 0;

    const carSpatialGain = ctx.createGain();
    carSpatialGain.gain.value = 1.0;

    const carStereoPanner = ctx.createStereoPanner();
    carStereoPanner.pan.value = 0;

    // Lightweight CPM-style wall/enclosure early-reflection reverb network
    const carReverbDelayA = ctx.createDelay(0.25);
    carReverbDelayA.delayTime.value = 0.029;
    const carReverbDelayB = ctx.createDelay(0.25);
    carReverbDelayB.delayTime.value = 0.067;
    const carReverbFeedbackA = ctx.createGain();
    carReverbFeedbackA.gain.value = 0.34;
    const carReverbFeedbackB = ctx.createGain();
    carReverbFeedbackB.gain.value = 0.30;
    const carReverbFilter = ctx.createBiquadFilter();
    carReverbFilter.type = 'lowpass';
    carReverbFilter.frequency.value = 3200;
    carReverbFilter.Q.value = 0.6;
    const carReverbWetGain = ctx.createGain();
    carReverbWetGain.gain.value = 0;

    const exhaustEventsBus = ctx.createGain();
    exhaustEventsBus.gain.value = 2.25 * Math.max(this.carVolScale, this.sfxVolScale);

    const exhaustSpatialLowpass = ctx.createBiquadFilter();
    exhaustSpatialLowpass.type = 'lowpass';
    exhaustSpatialLowpass.frequency.value = 20000;
    exhaustSpatialLowpass.Q.value = 0.65;

    const exhaustSpatialGain = ctx.createGain();
    exhaustSpatialGain.gain.value = 1.0;

    const exhaustStereoPanner = ctx.createStereoPanner();
    exhaustStereoPanner.pan.value = 0;

    const carBodySfxBus = ctx.createGain();
    carBodySfxBus.gain.value = 1.0;

    const carBodySpatialGain = ctx.createGain();
    carBodySpatialGain.gain.value = 1.0;

    const carBodyStereoPanner = ctx.createStereoPanner();
    carBodyStereoPanner.pan.value = 0;

    const eventsBus = ctx.createGain();
    eventsBus.gain.value = 1.08 * this.sfxVolScale;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -4;
    comp.knee.value = 10;
    comp.ratio.value = 1.45;
    comp.attack.value = 0.015;
    comp.release.value = 0.24;

    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -1.5;
    lim.knee.value = 2;
    lim.ratio.value = 12;
    lim.attack.value = 0.002;
    lim.release.value = 0.08;

    const ceiling = ctx.createWaveShaper();
    ceiling.curve = makeCeilingCurve(0.891, 0.78);
    ceiling.oversample = 'none';

    const masterVolume = ctx.createGain();
    masterVolume.gain.value = this.muted ? 0 : 1.0 * this.masterVolScale;

    engineOutGain
      .connect(carSpatialLowpass)
      .connect(carSpatialRearBassEq)
      .connect(carSpatialFrontPresenceEq)
      .connect(carSpatialGain)
      .connect(carStereoPanner)
      .connect(comp);
    const exhaustShotLowShelf = ctx.createBiquadFilter();
    exhaustShotLowShelf.type = 'lowshelf';
    exhaustShotLowShelf.frequency.value = 165;
    exhaustShotLowShelf.gain.value = 5.5;

    const exhaustShotHighShelf = ctx.createBiquadFilter();
    exhaustShotHighShelf.type = 'highshelf';
    exhaustShotHighShelf.frequency.value = 2200;
    exhaustShotHighShelf.gain.value = 6.5;

    exhaustEventsBus
      .connect(exhaustShotLowShelf)
      .connect(exhaustShotHighShelf)
      .connect(exhaustSpatialLowpass)
      .connect(exhaustSpatialGain)
      .connect(exhaustStereoPanner)
      .connect(comp);
    carStereoPanner.connect(carReverbDelayA);
    carStereoPanner.connect(carReverbDelayB);
    exhaustStereoPanner.connect(carReverbDelayA);
    exhaustStereoPanner.connect(carReverbDelayB);
    carReverbDelayA.connect(carReverbFeedbackA).connect(carReverbDelayB);
    carReverbDelayB.connect(carReverbFeedbackB).connect(carReverbDelayA);
    carReverbDelayA.connect(carReverbFilter);
    carReverbDelayB.connect(carReverbFilter);
    carReverbFilter.connect(carReverbWetGain).connect(comp);
    carBodySfxBus
      .connect(carBodySpatialGain)
      .connect(carBodyStereoPanner)
      .connect(comp);
    eventsBus.connect(comp);
    comp.connect(lim).connect(ceiling).connect(masterVolume).connect(ctx.destination);

    this.engineBus = engineBus;
    this.engineCutGain = engineCutGain;
    this.engineHighpass = engineHighpass;
    this.engineLowShelf = engineLowShelf;
    this.engineBarkPeak = engineBarkPeak;
    this.engineExhDrive = engineExhDrive;
    this.engineLowpass = engineLowpass;
    this.engineOutGain = engineOutGain;
    this.superchargerFilter = superchargerFilter;
    this.superchargerPresence = superchargerPresence;
    this.superchargerLowpass = superchargerLowpass;
    this.superchargerBusGain = superchargerBusGain;
    this.superchargerSpatialGain = superchargerSpatialGain;
    this.carSpatialLowpass = carSpatialLowpass;
    this.carSpatialRearBassEq = carSpatialRearBassEq;
    this.carSpatialFrontPresenceEq = carSpatialFrontPresenceEq;
    this.carSpatialGain = carSpatialGain;
    this.carStereoPanner = carStereoPanner;
    this.carReverbDelayA = carReverbDelayA;
    this.carReverbDelayB = carReverbDelayB;
    this.carReverbFeedbackA = carReverbFeedbackA;
    this.carReverbFeedbackB = carReverbFeedbackB;
    this.carReverbFilter = carReverbFilter;
    this.carReverbWetGain = carReverbWetGain;
    this.exhaustEventsBus = exhaustEventsBus;
    this.exhaustSpatialLowpass = exhaustSpatialLowpass;
    this.exhaustSpatialGain = exhaustSpatialGain;
    this.exhaustStereoPanner = exhaustStereoPanner;
    this.carBodySfxBus = carBodySfxBus;
    this.carBodySpatialGain = carBodySpatialGain;
    this.carBodyStereoPanner = carBodyStereoPanner;
    this.startGain = startGain;
    this.startHighpass = startHighpass;
    this.startPresenceEq = startPresenceEq;
    this.startHighShelf = startHighShelf;
    this.bmwRunHighpass = bmwRunHighpass;
    this.bmwRunLowShelf = bmwRunLowShelf;
    this.bmwRunPresenceEq = bmwRunPresenceEq;
    this.bmwRunHighShelf = bmwRunHighShelf;
    this.bmwRunDrive = bmwRunDrive;
    this.bmwRunLowpass = bmwRunLowpass;
    this.bmwRunCutGain = bmwRunCutGain;
    this.bmwRunGain = bmwRunGain;
    this.eventsBus = eventsBus;
    this.masterVolume = masterVolume;

    this.mixerNodes = [
      engineBus,
      engineCutGain,
      engineHighpass,
      engineLowShelf,
      engineBarkPeak,
      engineExhDrive,
      engineLowpass,
      engineOutGain,
      superchargerFilter,
      superchargerPresence,
      superchargerLowpass,
      superchargerBusGain,
      superchargerSpatialGain,
      carSpatialLowpass,
      carSpatialRearBassEq,
      carSpatialFrontPresenceEq,
      carSpatialGain,
      carStereoPanner,
      carReverbDelayA,
      carReverbDelayB,
      carReverbFeedbackA,
      carReverbFeedbackB,
      carReverbFilter,
      carReverbWetGain,
      exhaustEventsBus,
      exhaustShotLowShelf,
      exhaustShotHighShelf,
      exhaustSpatialLowpass,
      exhaustSpatialGain,
      exhaustStereoPanner,
      carBodySfxBus,
      carBodySpatialGain,
      carBodyStereoPanner,
      startGain,
      startHighpass,
      startPresenceEq,
      startHighShelf,
      bmwRunHighpass,
      bmwRunLowShelf,
      bmwRunPresenceEq,
      bmwRunHighShelf,
      bmwRunDrive,
      bmwRunLowpass,
      bmwRunCutGain,
      bmwRunGain,
      eventsBus,
      comp,
      lim,
      ceiling,
      masterVolume,
    ];
  }

  private computeEngineOutputGain(): number {
    const engineTier = getEngineAggressionTier(this.tuningEngineId);
    const effectiveExh = Math.max(
      this.tuningExhaustTier,
      this.tuningExhaustShot ? 2 : this.tuningExhaustBurble ? 1 : 0,
    );
    const isHellcat = this.profile === 'dodge_hellcat_v8';
    const presenceScale =
      (isHellcat ? 1.24 : 1.26) +
      engineTier * 0.095 +
      effectiveExh * 0.10 +
      (this.tuningEcuStage >= 1 ? 0.05 : 0) +
      (this.tuningEcuStage >= 2 ? 0.06 : 0);
    return clamp(this.carVolScale * presenceScale, 0, 2.05);
  }

  private applyExhaustToneProfile(): void {
    if (!this.ctx || !this.engineLowShelf || !this.engineBarkPeak || !this.engineExhDrive) return;
    const now = this.ctx.currentTime;
    const engineTier = getEngineAggressionTier(this.tuningEngineId);
    const effectiveExh = Math.max(
      this.tuningExhaustTier,
      this.tuningExhaustShot ? 2 : this.tuningExhaustBurble ? 1 : 0,
    );

    // Keep stock cars completely transparent/flat so genuine WAV recordings play uncolored
    if (engineTier === 0 && effectiveExh === 0 && this.tuningEcuStage === 0) {
      this.engineLowShelf.frequency.setTargetAtTime(98, now, 0.04);
      this.engineLowShelf.gain.setTargetAtTime(0, now, 0.04);
      this.engineBarkPeak.frequency.setTargetAtTime(620, now, 0.04);
      this.engineBarkPeak.Q.setTargetAtTime(0.72, now, 0.04);
      this.engineBarkPeak.gain.setTargetAtTime(0, now, 0.04);
      this.engineExhDrive.curve = makeWarmDriveCurve(0);
      if (this.engineOutGain) {
        this.engineOutGain.gain.setTargetAtTime(this.computeEngineOutputGain(), now, 0.04);
      }
      return;
    }

    const engineAgg = engineTier / 9;
    const isMuscleOrBig =
      this.profile === 'american_v8_muscle' ||
      this.profile === 'dodge_hellcat_v8' ||
      this.tuningEngineId === 'v8_50_hemi' ||
      this.tuningEngineId === 'v8_40_biturbo' ||
      this.tuningEngineId === 'v12_60_twinturbo';
    const isExotic =
      this.profile === 'exotic_v10_supercar' ||
      this.tuningEngineId === 'v10_50_racing' ||
      this.tuningEngineId === 'v10_52_exotic';

    // Clearly deeper, louder, meaner exhaust roar as player equips engine, exhaust & ECU upgrades
    const shelfHz = isMuscleOrBig ? 88 : 106 + engineAgg * 12;
    const shelfDb =
      engineTier * 0.56 +
      effectiveExh * 1.65 +
      (this.tuningEcuStage >= 1 ? 1.0 : 0) +
      (this.tuningExhaustShot ? 1.1 : 0);
    const barkHz = isMuscleOrBig ? 720 : isExotic ? 1020 : 620 + engineAgg * 80;
    const barkDb =
      engineTier * 0.44 +
      effectiveExh * 1.48 +
      (this.tuningEcuStage >= 2 ? 0.95 : 0) +
      (this.tuningExhaustBurble ? 0.85 : 0);
    const barkQ = 0.76 + engineAgg * 0.20;
    const driveAmt = clamp(
      engineTier * 0.042 +
        effectiveExh * 0.135 +
        (this.tuningEcuStage >= 2 ? 0.08 : 0) +
        (this.tuningExhaustShot ? 0.10 : 0),
      0,
      0.62,
    );

    this.engineLowShelf.frequency.setTargetAtTime(shelfHz, now, 0.04);
    this.engineLowShelf.gain.setTargetAtTime(clamp(shelfDb, 0, 8.6), now, 0.04);
    this.engineBarkPeak.frequency.setTargetAtTime(barkHz, now, 0.04);
    this.engineBarkPeak.Q.setTargetAtTime(barkQ, now, 0.04);
    this.engineBarkPeak.gain.setTargetAtTime(clamp(barkDb, 0, 6.4), now, 0.04);
    this.engineExhDrive.curve = makeWarmDriveCurve(driveAmt);
    if (this.engineOutGain) {
      this.engineOutGain.gain.setTargetAtTime(this.computeEngineOutputGain(), now, 0.04);
    }
    this.applySuperchargerToneProfile(now);
  }

  private applySuperchargerToneProfile(nowOverride?: number): void {
    if (!this.ctx || !this.superchargerPresence || !this.superchargerFilter || !this.superchargerLowpass) return;
    const now = nowOverride ?? this.ctx.currentTime;
    const agg = this.getSuperchargerAggression();
    if (agg <= 0) {
      this.superchargerPresence.gain.setTargetAtTime(0, now, 0.04);
      return;
    }
    const extraAgg = Math.max(0, agg - 0.9);
    const isHellcat = this.profile === 'dodge_hellcat_v8';
    this.superchargerFilter.frequency.setTargetAtTime(
      clamp((isHellcat ? 780 : 650) - extraAgg * 30, 580, 880),
      now,
      0.04,
    );
    this.superchargerPresence.frequency.setTargetAtTime(
      clamp((isHellcat ? 1420 : 1100) + extraAgg * (isHellcat ? 160 : 160), 1050, 2150),
      now,
      0.04,
    );
    this.superchargerPresence.gain.setTargetAtTime(
      clamp((isHellcat ? 0.8 : 1.6) + extraAgg * (isHellcat ? 1.1 : 1.8), 0.6, 3.2),
      now,
      0.04,
    );
    this.superchargerLowpass.frequency.setTargetAtTime(
      clamp((isHellcat ? 2500 : 2250) + extraAgg * (isHellcat ? 320 : 320), 2100, 4000),
      now,
      0.04,
    );
  }

  public setTuningCharacteristics(opts: {
    engineId?: EngineSwapId;
    exhaustTier?: number;
    turboTier?: number;
    ecuStage?: number;
    exhaustBurble?: boolean;
    exhaustShot?: boolean;
  }): void {
    let changed = false;
    if (opts.engineId !== undefined && opts.engineId !== this.tuningEngineId) {
      this.tuningEngineId = opts.engineId;
      changed = true;
    }
    if (opts.exhaustTier !== undefined && opts.exhaustTier !== this.tuningExhaustTier) {
      this.tuningExhaustTier = opts.exhaustTier;
      changed = true;
    }
    if (opts.turboTier !== undefined && opts.turboTier !== this.tuningTurboTier) {
      this.tuningTurboTier = opts.turboTier;
      changed = true;
    }
    if (opts.ecuStage !== undefined && opts.ecuStage !== this.tuningEcuStage) {
      this.tuningEcuStage = opts.ecuStage;
      changed = true;
    }
    if (opts.exhaustBurble !== undefined && opts.exhaustBurble !== this.tuningExhaustBurble) {
      this.tuningExhaustBurble = opts.exhaustBurble;
      changed = true;
    }
    if (opts.exhaustShot !== undefined && opts.exhaustShot !== this.tuningExhaustShot) {
      this.tuningExhaustShot = opts.exhaustShot;
      changed = true;
    }
    if (!changed) return;
    this.applyExhaustToneProfile();
    this.applySuperchargerToneProfile();

    const scUrl = this.getSuperchargerClipUrl();
    if (scUrl) {
      void this.fetchRawBytes(scUrl);
      if (this.ctx) {
        if (this.bufferCache.has(scUrl)) {
          if (this.mountRequested || this.prevIgnition !== 'off' || this.garageEngineActive) {
            this.mountLoopVoices();
          }
        } else {
          void this.fetchAndDecode(scUrl).then((buf) => {
            if (buf && (this.mountRequested || this.prevIgnition !== 'off' || this.garageEngineActive)) {
              this.mountLoopVoices();
            }
          });
        }
      }
    }
  }

  private buildTireNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      // Rich mid/high rubber scrub spectrum so tire screech harmonics resonate clearly
      last = last * 0.34 + white * 0.66;
      const treadMod = 0.88 + 0.12 * Math.sin((i / ctx.sampleRate) * Math.PI * 2 * 38);
      data[i] = clampNumber(last * treadMod, -1, 1);
    }
    const fade = 1024;
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * t + data[len - fade + i] * (1 - t);
    }
    return buf;
  }

  private buildGravelNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let lp = 0;
    let pebbleEnv = 0;
    for (let i = 0; i < len; i++) {
      // Distinct loose pebble/stone impacts mixed with dry grit bed
      if (Math.random() < 0.0065) {
        pebbleEnv = 0.65 + Math.random() * 0.35;
      }
      pebbleEnv *= 0.986;
      const white = Math.random() * 2 - 1;
      lp = lp * 0.42 + white * 0.58;
      data[i] = clampNumber(lp * 0.34 + white * pebbleEnv * 0.95, -1, 1);
    }
    const fade = 1024;
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * t + data[len - fade + i] * (1 - t);
    }
    return buf;
  }

  private static readonly BMW_BACKFIRE_POP_URL = '/audio/vehicles/bmw_m2_cs/pop.wav?v=bmw_s55_real1';
  // Clean single-bang real recorded exhaust shots (peaks -0.1 to -0.6 dB, ZCR 974-1432 Hz; excludes double-bang shot_1.wav)
  private static readonly EXHAUST_FIRE_SHOT_URLS: readonly string[] = [
    '/audio/sfx/exhaust_shots/shot_2.wav?v=real2',
    '/audio/sfx/exhaust_shots/shot_3.wav?v=real2',
    '/audio/sfx/exhaust_shots/shot_4.wav?v=real2',
    '/audio/sfx/exhaust_shots/shot_5.wav?v=real2',
    '/audio/sfx/exhaust_shots/shot_6.wav?v=real2',
  ];

  private static readonly REAL_SFX_URLS: readonly string[] = [
    '/audio/sfx/door_open.mp3',
    '/audio/sfx/door_close_1.mp3',
    '/audio/sfx/door_close_2.mp3',
    '/audio/sfx/footstep_1.mp3',
    '/audio/sfx/footstep_2.mp3',
    '/audio/sfx/footstep_wet_1.mp3',
    '/audio/sfx/footstep_wet_2.mp3',
    '/audio/sfx/metal_hit_1.mp3',
    '/audio/sfx/metal_hit_2.mp3',
    '/audio/sfx/prop_hit_1.mp3',
    '/audio/sfx/prop_hit_2.mp3',
    '/audio/sfx/thud_1.mp3',
    '/audio/sfx/exhaust_shots/shot_2.wav?v=real2',
    '/audio/sfx/exhaust_shots/shot_3.wav?v=real2',
    '/audio/sfx/exhaust_shots/shot_4.wav?v=real2',
    '/audio/sfx/exhaust_shots/shot_5.wav?v=real2',
    '/audio/sfx/exhaust_shots/shot_6.wav?v=real2',
    '/audio/vehicles/bmw_m2_cs/pop.wav?v=bmw_s55_real1',
  ];

  private async preloadRealSfxBuffers(): Promise<void> {
    if (!this.ctx || this.sfxPreloadStarted) return;
    this.sfxPreloadStarted = true;
    await Promise.all(
      CarAudioEngine.REAL_SFX_URLS.map((url) => this.fetchAndDecode(url)),
    );
  }

  private playRealSfx(
    candidates: readonly string[],
    gainValue: number,
    playbackRate = 1.0,
    opts?: {
      lowpassHz?: number;
      highpassHz?: number;
      delaySec?: number;
      carBodySpatial?: boolean;
    },
  ): boolean {
    const destBus = opts?.carBodySpatial
      ? (this.carBodySfxBus ?? this.eventsBus)
      : this.eventsBus;
    if (!this.ctx || !destBus || this.muted || this.suspendedByVisibility) return false;
    if (gainValue <= 0.005 || candidates.length === 0) return false;
    const idx = this.sfxCycleIdx % candidates.length;
    this.sfxCycleIdx = (this.sfxCycleIdx + 1) % 1024;
    const chosenUrl = candidates[idx];
    const buffer = this.bufferCache.get(chosenUrl);
    if (!buffer) {
      void this.fetchAndDecode(chosenUrl);
      return false;
    }

    const now = this.ctx.currentTime + Math.max(0, opts?.delaySec ?? 0);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(clampNumber(playbackRate, 0.5, 1.8), now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(clampNumber(gainValue, 0.01, 1.25), now);

    let tail: AudioNode = src;
    let filterNode: BiquadFilterNode | null = null;
    if (opts?.highpassHz && opts.highpassHz > 40) {
      filterNode = this.ctx.createBiquadFilter();
      filterNode.type = 'highpass';
      filterNode.frequency.setValueAtTime(opts.highpassHz, now);
      filterNode.Q.setValueAtTime(0.7, now);
      tail.connect(filterNode);
      tail = filterNode;
    } else if (opts?.lowpassHz && opts.lowpassHz < 16000) {
      filterNode = this.ctx.createBiquadFilter();
      filterNode.type = 'lowpass';
      filterNode.frequency.setValueAtTime(opts.lowpassHz, now);
      filterNode.Q.setValueAtTime(0.65, now);
      tail.connect(filterNode);
      tail = filterNode;
    }

    tail.connect(g);
    g.connect(destBus);
    src.onended = () => {
      try {
        src.disconnect();
        filterNode?.disconnect();
        g.disconnect();
      } catch {
        // Ignore
      }
    };
    src.start(now);
    return true;
  }

  private ensureTireVoice(ctx: AudioContext): void {
    const tireDest = this.carBodySfxBus ?? this.eventsBus;
    if (!tireDest) return;
    const now = ctx.currentTime;

    if (!this.tireSrc && this.tireNoiseBuffer) {
      const tireGain = ctx.createGain();
      tireGain.gain.setValueAtTime(1.0, now);

      // Parallel Branch 1: Wide asphalt scrub / rolling / grass swish layer
      const tireScrubFilter = ctx.createBiquadFilter();
      tireScrubFilter.type = 'bandpass';
      tireScrubFilter.frequency.setValueAtTime(520, now);
      tireScrubFilter.Q.setValueAtTime(0.95, now);

      const tireScrubGain = ctx.createGain();
      tireScrubGain.gain.setValueAtTime(0, now);

      // Parallel Branch 2: Dual-band resonant tire screech / drift scream + flutter LFO
      const tireSquealFilter1 = ctx.createBiquadFilter();
      tireSquealFilter1.type = 'bandpass';
      tireSquealFilter1.frequency.setValueAtTime(980, now);
      tireSquealFilter1.Q.setValueAtTime(5.2, now);

      const tireSquealFilter2 = ctx.createBiquadFilter();
      tireSquealFilter2.type = 'bandpass';
      tireSquealFilter2.frequency.setValueAtTime(1960, now);
      tireSquealFilter2.Q.setValueAtTime(5.8, now);

      const tireSquealGain = ctx.createGain();
      tireSquealGain.gain.setValueAtTime(0, now);

      const tireLfo = ctx.createOscillator();
      tireLfo.type = 'sine';
      tireLfo.frequency.setValueAtTime(13.5, now);
      const tireLfoGain = ctx.createGain();
      tireLfoGain.gain.setValueAtTime(85, now);
      tireLfo.connect(tireLfoGain);
      tireLfoGain.connect(tireSquealFilter1.frequency);
      tireLfoGain.connect(tireSquealFilter2.frequency);
      tireLfo.start(now);

      const tireSrc = ctx.createBufferSource();
      tireSrc.buffer = this.tireNoiseBuffer;
      tireSrc.loop = true;

      tireSrc.connect(tireScrubFilter);
      tireScrubFilter.connect(tireScrubGain);
      tireScrubGain.connect(tireGain);

      tireSrc.connect(tireSquealFilter1);
      tireSrc.connect(tireSquealFilter2);
      tireSquealFilter1.connect(tireSquealGain);
      tireSquealFilter2.connect(tireSquealGain);
      tireSquealGain.connect(tireGain);

      tireGain.connect(tireDest);
      tireSrc.start(now);

      this.tireSrc = tireSrc;
      this.tireScrubFilter = tireScrubFilter;
      this.tireScrubGain = tireScrubGain;
      this.tireSquealFilter1 = tireSquealFilter1;
      this.tireSquealFilter2 = tireSquealFilter2;
      this.tireSquealGain = tireSquealGain;
      this.tireLfo = tireLfo;
      this.tireLfoGain = tireLfoGain;
      this.tireGain = tireGain;
    }

    if (!this.gravelSrc && this.gravelNoiseBuffer) {
      const gravelFilter = ctx.createBiquadFilter();
      gravelFilter.type = 'bandpass';
      gravelFilter.frequency.setValueAtTime(1750, now);
      gravelFilter.Q.setValueAtTime(1.15, now);

      const gravelGain = ctx.createGain();
      gravelGain.gain.setValueAtTime(0, now);

      const gravelSrc = ctx.createBufferSource();
      gravelSrc.buffer = this.gravelNoiseBuffer;
      gravelSrc.loop = true;
      gravelSrc.connect(gravelFilter);
      gravelFilter.connect(gravelGain);
      gravelGain.connect(tireDest);
      gravelSrc.start(now);

      this.gravelSrc = gravelSrc;
      this.gravelFilter = gravelFilter;
      this.gravelGain = gravelGain;
    }
  }

  private disposeLoopVoices(): void {
    if (!this.voiceSet) return;
    const allVoices: LoopVoice[] = [
      ...(this.voiceSet.idle ? [this.voiceSet.idle] : []),
      ...this.voiceSet.on,
      ...(this.voiceSet.supercharger ? [this.voiceSet.supercharger] : []),
    ];
    for (const v of allVoices) {
      try {
        v.src.stop();
        v.src.disconnect();
        v.gain.disconnect();
      } catch {
        // Ignore
      }
    }
    this.voiceSet = null;
  }

  private stopStartClip(immediate = true): void {
    if (!this.startSource) return;
    const src = this.startSource;
    this.startSource = null;
    if (immediate || !this.ctx || !this.startGain) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore
      }
      return;
    }
    const now = this.ctx.currentTime;
    this.startGain.gain.setTargetAtTime(0, now, 0.04);
    try {
      src.stop(now + 0.2);
    } catch {
      // Ignore
    }
  }

  private createLoopVoice(
    url: string,
    rpm: number,
    offsetFraction: number,
    destination?: AudioNode | null,
  ): LoopVoice | null {
    const dest = destination ?? this.engineBus;
    if (!this.ctx || !dest) return null;
    const buf = this.bufferCache.get(url);
    if (!buf) return null;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, now);

    src.connect(gain);
    gain.connect(dest);

    const startOffset =
      buf.duration > 0.05 ? (offsetFraction * buf.duration) % buf.duration : 0;
    src.start(now, startOffset);

    return {
      rpm,
      url,
      src,
      gain,
      lastGain: 0,
      dormant: true,
    };
  }

  private mountLoopVoices(): void {
    if (!this.ctx || !this.engineBus) return;
    if (this.isSilentProfile() || (this.isStartOnlyProfile() && this.hasContinuousStartIdle())) {
      this.disposeLoopVoices();
      return;
    }
    const useSingleRev = this.isSingleRevProfile();
    const onBands = resolveOnBands(this.clips);
    const idleRpm = this.clips.stemRpms?.idle ?? this.idleRpm;
    const scUrl = this.getSuperchargerClipUrl();

    // Only tear down voices when switching to a different vehicle sound pack
    if (this.voiceSet && this.voiceSet.clipKey !== this.activeClipKey) {
      this.disposeLoopVoices();
    }

    if (this.voiceSet && this.voiceSet.clipKey === this.activeClipKey) {
      if (!useSingleRev && !this.voiceSet.idle && this.clips.idle) {
        this.voiceSet.idle = this.createLoopVoice(this.clips.idle, idleRpm, 0);
      }
      onBands.forEach((band, idx) => {
        if (!this.voiceSet) return;
        if (useSingleRev && idx > 0) return;
        const alreadyMounted = this.voiceSet.on.some((v) => v.url === band.url && v.rpm === band.rpm);
        if (!alreadyMounted) {
          const offset = useSingleRev ? 0 : (0.17 + idx * 0.13) % 1;
          const voice = this.createLoopVoice(band.url, band.rpm, offset);
          if (voice) {
            this.voiceSet.on.push(voice);
            this.voiceSet.on.sort((a, b) => a.rpm - b.rpm);
          }
        }
      });
      if (!this.voiceSet.supercharger && scUrl) {
        this.voiceSet.supercharger = this.createLoopVoice(
          scUrl,
          4000,
          0.07,
          this.superchargerFilter ?? this.engineBus,
        );
      }
      return;
    }

    const idle = useSingleRev ? null : this.createLoopVoice(this.clips.idle, idleRpm, 0);
    const on: LoopVoice[] = [];
    onBands.forEach((band, idx) => {
      if (useSingleRev && idx > 0) return;
      const offset = useSingleRev ? 0 : (0.17 + idx * 0.13) % 1;
      const voice = this.createLoopVoice(band.url, band.rpm, offset);
      if (voice) on.push(voice);
    });
    const supercharger = scUrl
      ? this.createLoopVoice(scUrl, 4000, 0.07, this.superchargerFilter ?? this.engineBus)
      : null;

    if (!idle && on.length === 0) return;

    this.voiceSet = {
      clipKey: this.activeClipKey,
      idle,
      on,
      supercharger,
    };
  }

  private tryTriggerPendingStart(): void {
    if (!this.ctx || !this.startGain || !this.pendingStartPlay) return;
    if (this.isSilentProfile()) {
      this.pendingStartPlay = false;
      this.startupComplete = true;
      return;
    }
    const useContinuousTail = this.hasContinuousStartIdle();
    const startUrl = this.hasContinuousStartIdle()
      ? this.clips.continuousStartIdle!
      : this.clips.start;
    const buf = startUrl ? this.bufferCache.get(startUrl) : null;
    if (!buf) return;

    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const elapsedSec = Math.max(0, (nowPerf - this.pendingStartRequestedMs) / 1000);
    if (!useContinuousTail && elapsedSec > 1.6) {
      this.pendingStartPlay = false;
      this.startupComplete = true;
      return;
    }

    const isHellcatStart = this.profile === 'dodge_hellcat_v8';
    const offset = useContinuousTail
      ? 0
      : isHellcatStart
        ? clampNumber(elapsedSec, 0, Math.min(0.08, Math.max(0, buf.duration - 0.35)))
        : clampNumber(elapsedSec, 0, Math.max(0, buf.duration - 0.35));
    this.playStartBuffer(buf, offset, useContinuousTail);
    this.pendingStartPlay = false;
  }

  private resolveBmwRunBuffer(): { buf: AudioBuffer; startSec: number; endSec: number; key: string } | null {
    if (this.clips.idle) {
      const idleBuf = this.bufferCache.get(this.clips.idle);
      if (idleBuf && idleBuf.duration >= 0.45) {
        return {
          buf: idleBuf,
          startSec: 0.02,
          endSec: Math.max(0.25, idleBuf.duration - 0.02),
          key: this.clips.idle,
        };
      }
    }
    if (this.clips.continuousStartIdle) {
      const startIdleBuf = this.bufferCache.get(this.clips.continuousStartIdle);
      if (startIdleBuf && startIdleBuf.duration >= 1.45) {
        return {
          buf: startIdleBuf,
          startSec: 1.04,
          endSec: Math.max(1.28, startIdleBuf.duration - 0.02),
          key: `${this.clips.continuousStartIdle}#tail`,
        };
      }
    }
    return null;
  }

  private spawnBmwRunVoice(
    buf: AudioBuffer,
    startSec: number,
    endSec: number,
    offsetSec: number,
    rate: number,
    startAt: number,
    initialGain: number,
    targetNode?: AudioNode,
  ): { src: AudioBufferSourceNode; gain: GainNode } | null {
    const dest = targetNode ?? this.bmwRunHighpass;
    if (!this.ctx || !dest) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = startSec;
    src.loopEnd = endSec;
    src.playbackRate.setValueAtTime(clampNumber(rate, 0.70, 2.42), startAt);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(initialGain, startAt);

    src.connect(gain);
    gain.connect(dest);
    src.start(startAt, clampNumber(offsetSec, startSec, Math.max(startSec, endSec - 0.05)));
    return { src, gain };
  }

  private retireBmwVoice(
    voice: { src: AudioBufferSourceNode; gain: GainNode } | null,
    stopAt: number,
    immediate: boolean,
  ): void {
    if (!voice) return;
    try {
      if (immediate) {
        voice.src.stop();
        voice.src.disconnect();
        voice.gain.disconnect();
      } else {
        voice.src.stop(stopAt);
        voice.src.onended = () => {
          try {
            voice.src.disconnect();
            voice.gain.disconnect();
          } catch {
            // Ignore
          }
        };
      }
    } catch {
      try {
        voice.src.disconnect();
        voice.gain.disconnect();
      } catch {
        // Ignore
      }
    }
  }

  private stopBmwRunVoices(immediate = true, tau = 0.045): void {
    this.bmwRunActive = false;
    this.bmwRunBufferKey = '';
    this.bmwNextSwapAt = 0;
    const va = this.bmwVoiceA;
    const vb = this.bmwVoiceB;
    this.bmwVoiceA = null;
    this.bmwVoiceB = null;

    if (!this.ctx || immediate) {
      if (this.bmwRunGain && this.ctx) {
        this.bmwRunGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.bmwRunGain.gain.setValueAtTime(0, this.ctx.currentTime);
      }
      this.retireBmwVoice(va, 0, true);
      this.retireBmwVoice(vb, 0, true);
      return;
    }
    const now = this.ctx.currentTime;
    if (this.bmwRunGain) {
      this.bmwRunGain.gain.cancelScheduledValues(now);
      this.bmwRunGain.gain.setTargetAtTime(0, now, tau);
    }
    const stopAt = now + tau * 4.5 + 0.04;
    this.retireBmwVoice(va, stopAt, false);
    this.retireBmwVoice(vb, stopAt, false);
  }

  private ensureBmwRunBed(now: number, rate: number): boolean {
    const resolved = this.resolveBmwRunBuffer();
    if (!resolved || !this.ctx || !this.bmwRunHighpass) return false;

    const isLongBoilingClip = resolved.buf.duration >= 2.5;
    const desiredDwell = isLongBoilingClip
      ? 0.85 + Math.random() * 0.42
      : 0.42 + Math.random() * 0.22;
    const grainWin = computeZeroWrapGrainWindow({
      startSec: resolved.startSec,
      endSec: resolved.endSec,
      xfadeDurSec: isLongBoilingClip ? 0.26 : 0.18,
      playbackRate: Math.max(rate, this.bmwLastRate),
      targetDwellSec: desiredDwell,
      minDwellSec: isLongBoilingClip ? 0.34 : 0.18,
    });

    if (!this.bmwRunActive || this.bmwRunBufferKey !== resolved.key) {
      this.stopBmwRunVoices(true);
      const firstOffset = pickNextBmwOffset({
        minSec: grainWin.safeMinSec,
        maxSec: grainWin.safeMaxSec,
        prevOffsetSec: this.bmwLastOffsetSec,
      });
      this.bmwLastOffsetSec = firstOffset;
      const vA = this.spawnBmwRunVoice(
        resolved.buf,
        resolved.startSec,
        resolved.endSec,
        firstOffset,
        rate,
        now,
        1.0,
      );
      if (!vA) return false;
      this.bmwVoiceA = vA;
      this.bmwVoiceB = null;
      this.bmwActiveSlot = 'A';
      this.bmwRunBufferKey = resolved.key;
      this.bmwRunActive = true;
      this.bmwNextSwapAt = now + grainWin.dwellSec;
      this.bmwLastRate = rate;
      return true;
    }

    // Lookahead dual-phase equal-power crossfade guaranteeing each grain fades out BEFORE loopEnd
    const xfadeDur = grainWin.xfadeDurSec;
    if (now + 0.08 >= this.bmwNextSwapAt) {
      const swapStart = Math.max(now + 0.008, this.bmwNextSwapAt);
      const outgoing = this.bmwActiveSlot === 'A' ? this.bmwVoiceA : this.bmwVoiceB;
      const nextSlot: 'A' | 'B' = this.bmwActiveSlot === 'A' ? 'B' : 'A';
      const oldNext = nextSlot === 'A' ? this.bmwVoiceA : this.bmwVoiceB;
      if (oldNext) {
        this.retireBmwVoice(oldNext, 0, true);
      }

      const freshOffset = pickNextBmwOffset({
        minSec: grainWin.safeMinSec,
        maxSec: grainWin.safeMaxSec,
        prevOffsetSec: this.bmwLastOffsetSec,
      });
      this.bmwLastOffsetSec = freshOffset;
      const incoming = this.spawnBmwRunVoice(
        resolved.buf,
        resolved.startSec,
        resolved.endSec,
        freshOffset,
        rate,
        swapStart,
        0,
      );
      if (incoming) {
        try {
          incoming.gain.gain.setValueAtTime(0, swapStart);
          incoming.gain.gain.setValueCurveAtTime(
            CarAudioEngine.BMW_XFADE_IN,
            swapStart,
            xfadeDur,
          );
        } catch {
          incoming.gain.gain.setValueAtTime(0, swapStart);
          incoming.gain.gain.linearRampToValueAtTime(1.0, swapStart + xfadeDur);
        }

        if (outgoing) {
          try {
            outgoing.gain.gain.cancelScheduledValues(swapStart);
            outgoing.gain.gain.setValueAtTime(1.0, swapStart);
            outgoing.gain.gain.setValueCurveAtTime(
              CarAudioEngine.BMW_XFADE_OUT,
              swapStart,
              xfadeDur,
            );
          } catch {
            outgoing.gain.gain.setValueAtTime(1.0, swapStart);
            outgoing.gain.gain.linearRampToValueAtTime(0, swapStart + xfadeDur);
          }
          this.retireBmwVoice(outgoing, swapStart + xfadeDur + 0.03, false);
        }

        if (nextSlot === 'A') {
          this.bmwVoiceA = incoming;
        } else {
          this.bmwVoiceB = incoming;
        }
        this.bmwActiveSlot = nextSlot;
      }
      this.bmwNextSwapAt = swapStart + grainWin.dwellSec;
    }

    // Keep both active voices pitch-locked to live RPM & throttle smoothly (instant release drop)
    const rateTau = rate >= this.bmwLastRate ? 0.016 : 0.022;
    if (this.bmwVoiceA) {
      this.bmwVoiceA.src.playbackRate.setTargetAtTime(rate, now, rateTau);
    }
    if (this.bmwVoiceB) {
      this.bmwVoiceB.src.playbackRate.setTargetAtTime(rate, now, rateTau);
    }
    this.bmwLastRate = rate;
    return true;
  }

  private ensureHellcatLoopBuses(): boolean {
    if (!this.ctx || !this.bmwRunHighpass) return false;
    if (!this.hellcatIdleGainNode) {
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, this.ctx.currentTime);
      g.connect(this.bmwRunHighpass);
      this.hellcatIdleGainNode = g;
    }
    if (!this.hellcatDriveGainNode) {
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, this.ctx.currentTime);
      g.connect(this.bmwRunHighpass);
      this.hellcatDriveGainNode = g;
    }
    return true;
  }

  private stopHellcatRunVoices(immediate = true, tau = 0.045): void {
    this.hellcatIdleActive = false;
    this.hellcatDriveActive = false;
    this.hellcatDriveBandIdx = -1;
    this.hellcatIdleNextSwapAt = 0;

    const voices: ({ src: AudioBufferSourceNode; gain: GainNode } | null)[] = [
      this.hellcatIdleVoiceA,
      this.hellcatIdleVoiceB,
      this.hellcatScVoice,
    ];
    for (const band of this.hellcatBandVoices) {
      voices.push(band.slotA, band.slotB);
      if (immediate) {
        try {
          band.busGain.disconnect();
        } catch {
          // Ignore
        }
      }
    }
    this.hellcatIdleVoiceA = null;
    this.hellcatIdleVoiceB = null;
    this.hellcatBandVoices = [];
    this.hellcatScVoice = null;

    if (!this.ctx || immediate) {
      if (this.ctx) {
        const t = this.ctx.currentTime;
        if (this.hellcatIdleGainNode) {
          this.hellcatIdleGainNode.gain.cancelScheduledValues(t);
          this.hellcatIdleGainNode.gain.setValueAtTime(0, t);
        }
        if (this.hellcatDriveGainNode) {
          this.hellcatDriveGainNode.gain.cancelScheduledValues(t);
          this.hellcatDriveGainNode.gain.setValueAtTime(0, t);
        }
      }
      for (const v of voices) {
        this.retireBmwVoice(v, 0, true);
      }
      return;
    }

    const now = this.ctx.currentTime;
    if (this.hellcatIdleGainNode) {
      this.hellcatIdleGainNode.gain.cancelScheduledValues(now);
      this.hellcatIdleGainNode.gain.setTargetAtTime(0, now, tau);
    }
    if (this.hellcatDriveGainNode) {
      this.hellcatDriveGainNode.gain.cancelScheduledValues(now);
      this.hellcatDriveGainNode.gain.setTargetAtTime(0, now, tau);
    }
    const stopAt = now + tau * 4.5 + 0.04;
    for (const v of voices) {
      this.retireBmwVoice(v, stopAt, false);
    }
  }

  private ensureHellcatIdleVoice(now: number, rate: number): boolean {
    if (!this.ctx || !this.ensureHellcatLoopBuses() || !this.hellcatIdleGainNode) return false;
    const idleBuf = this.clips.idle ? this.bufferCache.get(this.clips.idle) : null;
    if (!idleBuf || idleBuf.duration < 0.25) return false;

    const safeRate = clampNumber(rate, 0.82, 1.24);
    const startSec = 0.022;
    const endSec = Math.max(startSec + 0.14, idleBuf.duration - 0.022);
    const grainWin = computeZeroWrapGrainWindow({
      startSec,
      endSec,
      xfadeDurSec: 0.15,
      playbackRate: Math.max(safeRate, this.hellcatLastIdleRate),
      targetDwellSec: 0.26 + Math.random() * 0.12,
      minDwellSec: 0.14,
    });

    if (!this.hellcatIdleVoiceA && !this.hellcatIdleVoiceB) {
      const firstOffset = pickNextHellcatOffset({
        minSec: grainWin.safeMinSec,
        maxSec: grainWin.safeMaxSec,
        prevOffsetSec: this.hellcatIdleLastOffsetSec,
      });
      this.hellcatIdleLastOffsetSec = firstOffset;
      const vA = this.spawnBmwRunVoice(
        idleBuf,
        startSec,
        endSec,
        firstOffset,
        safeRate,
        now,
        1.0,
        this.hellcatIdleGainNode,
      );
      if (!vA) return false;
      this.hellcatIdleVoiceA = vA;
      this.hellcatIdleVoiceB = null;
      this.hellcatIdleSlot = 'A';
      this.hellcatIdleNextSwapAt = now + grainWin.dwellSec;
      this.hellcatIdleActive = true;
      this.hellcatLastIdleRate = safeRate;
      return true;
    }

    if (now + 0.07 >= this.hellcatIdleNextSwapAt) {
      const swapStart = Math.max(now + 0.008, this.hellcatIdleNextSwapAt);
      const outgoing =
        this.hellcatIdleSlot === 'A' ? this.hellcatIdleVoiceA : this.hellcatIdleVoiceB;
      const nextSlot: 'A' | 'B' = this.hellcatIdleSlot === 'A' ? 'B' : 'A';
      const oldNext = nextSlot === 'A' ? this.hellcatIdleVoiceA : this.hellcatIdleVoiceB;
      if (oldNext) {
        this.retireBmwVoice(oldNext, 0, true);
      }

      const freshOffset = pickNextHellcatOffset({
        minSec: grainWin.safeMinSec,
        maxSec: grainWin.safeMaxSec,
        prevOffsetSec: this.hellcatIdleLastOffsetSec,
      });
      this.hellcatIdleLastOffsetSec = freshOffset;
      const incoming = this.spawnBmwRunVoice(
        idleBuf,
        startSec,
        endSec,
        freshOffset,
        safeRate,
        swapStart,
        0,
        this.hellcatIdleGainNode,
      );
      if (incoming) {
        try {
          incoming.gain.gain.setValueAtTime(0, swapStart);
          incoming.gain.gain.setValueCurveAtTime(
            CarAudioEngine.BMW_XFADE_IN,
            swapStart,
            grainWin.xfadeDurSec,
          );
        } catch {
          incoming.gain.gain.setValueAtTime(0, swapStart);
          incoming.gain.gain.linearRampToValueAtTime(1.0, swapStart + grainWin.xfadeDurSec);
        }
        if (outgoing) {
          try {
            outgoing.gain.gain.cancelScheduledValues(swapStart);
            outgoing.gain.gain.setValueAtTime(1.0, swapStart);
            outgoing.gain.gain.setValueCurveAtTime(
              CarAudioEngine.BMW_XFADE_OUT,
              swapStart,
              grainWin.xfadeDurSec,
            );
          } catch {
            outgoing.gain.gain.setValueAtTime(1.0, swapStart);
            outgoing.gain.gain.linearRampToValueAtTime(0, swapStart + grainWin.xfadeDurSec);
          }
          this.retireBmwVoice(outgoing, swapStart + grainWin.xfadeDurSec + 0.025, false);
        }
        if (nextSlot === 'A') {
          this.hellcatIdleVoiceA = incoming;
        } else {
          this.hellcatIdleVoiceB = incoming;
        }
        this.hellcatIdleSlot = nextSlot;
      }
      this.hellcatIdleNextSwapAt = swapStart + grainWin.dwellSec;
    }

    const rTau = safeRate >= this.hellcatLastIdleRate ? 0.022 : 0.036;
    if (this.hellcatIdleVoiceA) {
      this.hellcatIdleVoiceA.src.playbackRate.setTargetAtTime(safeRate, now, rTau);
    }
    if (this.hellcatIdleVoiceB) {
      this.hellcatIdleVoiceB.src.playbackRate.setTargetAtTime(safeRate, now, rTau);
    }
    this.hellcatLastIdleRate = safeRate;
    return true;
  }

  private ensureHellcatBandVoices(
    now: number,
    onBands: readonly { rpm: number; url: string }[],
    rpm: number,
    loadInput: number,
  ): boolean {
    if (!this.ctx || onBands.length === 0 || !this.ensureHellcatLoopBuses() || !this.hellcatDriveGainNode) {
      return false;
    }

    for (const band of onBands) {
      const existing = this.hellcatBandVoices.find((v) => v.url === band.url);
      if (existing) continue;
      const buf = this.bufferCache.get(band.url);
      if (!buf || buf.duration < 0.25) continue;
      const busGain = this.ctx.createGain();
      busGain.gain.setValueAtTime(0, now);
      busGain.connect(this.hellcatDriveGainNode);
      this.hellcatBandVoices.push({
        rpm: band.rpm,
        url: band.url,
        busGain,
        slotA: null,
        slotB: null,
        activeSlot: 'A',
        nextSwapAt: 0,
        lastOffsetSec: 0.04,
      });
    }

    if (this.hellcatBandVoices.length === 0) return false;
    this.hellcatBandVoices.sort((a, b) => a.rpm - b.rpm);
    this.hellcatDriveActive = true;

    const weights = computeMultiBandWeights(Math.max(900, rpm), this.hellcatBandVoices);
    const gainTau = loadInput > 0.08 ? 0.020 : 0.024;
    const rateTau = loadInput > 0.08 ? 0.018 : 0.022;

    for (let i = 0; i < this.hellcatBandVoices.length; i++) {
      const voice = this.hellcatBandVoices[i];
      const w = weights[i] ?? 0;
      const pitch = clampNumber(Math.pow(Math.max(850, rpm) / Math.max(900, voice.rpm), 0.84), 0.72, 1.28);
      voice.busGain.gain.setTargetAtTime(w, now, gainTau);

      // Keep silent bands unallocated; crossfade only the 1–2 active bands seamlessly without loop seams
      if (w <= 0.005) {
        if (voice.slotA || voice.slotB) {
          this.retireBmwVoice(voice.slotA, now + 0.07, false);
          this.retireBmwVoice(voice.slotB, now + 0.07, false);
          voice.slotA = null;
          voice.slotB = null;
          voice.nextSwapAt = 0;
        }
        continue;
      }

      const buf = this.bufferCache.get(voice.url);
      if (!buf || buf.duration < 0.25) continue;
      const startSec = 0.022;
      const endSec = Math.max(startSec + 0.14, buf.duration - 0.022);
      const grainWin = computeZeroWrapGrainWindow({
        startSec,
        endSec,
        xfadeDurSec: 0.13,
        playbackRate: pitch,
        targetDwellSec: 0.22 + Math.random() * 0.10,
        minDwellSec: 0.12,
      });

      if (!voice.slotA && !voice.slotB) {
        const initOff = pickNextHellcatOffset({
          minSec: grainWin.safeMinSec,
          maxSec: grainWin.safeMaxSec,
          prevOffsetSec: voice.lastOffsetSec,
        });
        voice.lastOffsetSec = initOff;
        const vA = this.spawnBmwRunVoice(
          buf,
          startSec,
          endSec,
          initOff,
          pitch,
          now,
          1.0,
          voice.busGain,
        );
        if (vA) {
          voice.slotA = vA;
          voice.activeSlot = 'A';
          voice.nextSwapAt = now + grainWin.dwellSec;
        }
      } else if (now + 0.065 >= voice.nextSwapAt) {
        const swapStart = Math.max(now + 0.008, voice.nextSwapAt);
        const outgoing = voice.activeSlot === 'A' ? voice.slotA : voice.slotB;
        const nextSlot: 'A' | 'B' = voice.activeSlot === 'A' ? 'B' : 'A';
        const oldNext = nextSlot === 'A' ? voice.slotA : voice.slotB;
        if (oldNext) {
          this.retireBmwVoice(oldNext, 0, true);
        }
        const freshOff = pickNextHellcatOffset({
          minSec: grainWin.safeMinSec,
          maxSec: grainWin.safeMaxSec,
          prevOffsetSec: voice.lastOffsetSec,
        });
        voice.lastOffsetSec = freshOff;
        const incoming = this.spawnBmwRunVoice(
          buf,
          startSec,
          endSec,
          freshOff,
          pitch,
          swapStart,
          0,
          voice.busGain,
        );
        if (incoming) {
          try {
            incoming.gain.gain.setValueAtTime(0, swapStart);
            incoming.gain.gain.setValueCurveAtTime(
              CarAudioEngine.BMW_XFADE_IN,
              swapStart,
              grainWin.xfadeDurSec,
            );
          } catch {
            incoming.gain.gain.setValueAtTime(0, swapStart);
            incoming.gain.gain.linearRampToValueAtTime(1.0, swapStart + grainWin.xfadeDurSec);
          }
          if (outgoing) {
            try {
              outgoing.gain.gain.cancelScheduledValues(swapStart);
              outgoing.gain.gain.setValueAtTime(1.0, swapStart);
              outgoing.gain.gain.setValueCurveAtTime(
                CarAudioEngine.BMW_XFADE_OUT,
                swapStart,
                grainWin.xfadeDurSec,
              );
            } catch {
              outgoing.gain.gain.setValueAtTime(1.0, swapStart);
              outgoing.gain.gain.linearRampToValueAtTime(0, swapStart + grainWin.xfadeDurSec);
            }
            this.retireBmwVoice(outgoing, swapStart + grainWin.xfadeDurSec + 0.025, false);
          }
          if (nextSlot === 'A') {
            voice.slotA = incoming;
          } else {
            voice.slotB = incoming;
          }
          voice.activeSlot = nextSlot;
        }
        voice.nextSwapAt = swapStart + grainWin.dwellSec;
      }

      if (voice.slotA) {
        voice.slotA.src.playbackRate.setTargetAtTime(pitch, now, rateTau);
      }
      if (voice.slotB) {
        voice.slotB.src.playbackRate.setTargetAtTime(pitch, now, rateTau);
      }
    }
    return true;
  }

  private ensureHellcatScVoice(now: number, targetGain: number, rate: number): void {
    if (!this.ctx || !this.superchargerFilter) return;
    if (targetGain <= 0.001) {
      if (this.hellcatScVoice) {
        this.hellcatScVoice.gain.gain.setTargetAtTime(0, now, 0.038);
      }
      return;
    }
    if (!this.hellcatScVoice) {
      const scUrl = this.getSuperchargerClipUrl();
      const buf = scUrl ? this.bufferCache.get(scUrl) : null;
      if (!buf) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = 0;
      src.loopEnd = buf.duration;
      src.playbackRate.setValueAtTime(rate, now);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      src.connect(gain);
      gain.connect(this.superchargerFilter);
      src.start(now, 0);
      this.hellcatScVoice = { src, gain };
    }
    this.hellcatScVoice.src.playbackRate.setTargetAtTime(rate, now, 0.022);
    this.hellcatScVoice.gain.gain.setTargetAtTime(targetGain, now, 0.034);
  }

  private playStartBuffer(buf: AudioBuffer, offsetSec = 0, loopIdleTail = false): void {
    if (!this.ctx || !this.startGain) return;
    this.stopStartClip(true);

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const isStartOnlyBanner = this.isStartOnlyProfile() && this.hasContinuousStartIdle();
    if (
      !isStartOnlyBanner &&
      loopIdleTail &&
      typeof this.clips.idleLoopStartSec === 'number' &&
      typeof this.clips.idleLoopEndSec === 'number' &&
      this.clips.idleLoopEndSec > this.clips.idleLoopStartSec
    ) {
      const sr = Math.max(8000, buf.sampleRate || 44100);
      const startFrame = Math.max(
        0,
        Math.min(buf.length - 1, Math.round(this.clips.idleLoopStartSec * sr)),
      );
      const endFrame = Math.max(
        startFrame + 1,
        Math.min(buf.length, Math.round(this.clips.idleLoopEndSec * sr)),
      );
      src.loop = true;
      src.loopStart = startFrame / sr;
      src.loopEnd = endFrame / sr;
    } else {
      src.loop = false;
    }

    src.connect(this.startGain);

    this.startGain.gain.cancelScheduledValues(now);
    const startLevel = this.profile === 'polestar_4_ev' ? 0.55 : 1.0;
    this.startGain.gain.setValueAtTime(startLevel, now);
    if (this.startHighpass) {
      this.startHighpass.frequency.setTargetAtTime(20, now, 0.02);
    }
    if (this.startPresenceEq) {
      this.startPresenceEq.gain.setTargetAtTime(0, now, 0.02);
    }
    if (this.startHighShelf) {
      this.startHighShelf.gain.setTargetAtTime(0, now, 0.02);
    }

    const safeOffset = clampNumber(offsetSec, 0, Math.max(0, buf.duration - 0.05));
    if (!src.loop && !isStartOnlyBanner) {
      const remainingSec = Math.max(0.05, buf.duration - safeOffset);
      if (remainingSec > 0.16) {
        const fadeAt = now + remainingSec - 0.12;
        this.startGain.gain.setValueAtTime(startLevel, fadeAt);
        this.startGain.gain.linearRampToValueAtTime(0, fadeAt + 0.11);
      }
    }

    src.onended = () => {
      if (this.startSource === src) {
        this.startSource = null;
      }
      try {
        src.disconnect();
      } catch {
        // Ignore
      }
    };

    src.start(now, safeOffset);
    this.startSource = src;
    this.startSeqStartedAt = now - safeOffset;
  }

  private beginStartupSequence(): void {
    if (!this.ctx) return;
    if (this.isSilentProfile()) {
      this.stopStartClip(true);
      this.stopBmwRunVoices(true);
      this.silenceEngineLoopsOnly(0.015);
      this.pendingStartPlay = false;
      this.startupComplete = true;
      this.smoothedLoad = 0;
      this.throttleController.reset();
      return;
    }
    const useContinuousTail = this.hasContinuousStartIdle();
    this.startupComplete = false;
    this.singleRevBlend = 0;
    this.smoothedLoad = 0;
    this.bmwHandoffStartSec = null;
    this.bmwSmoothedLoad = 0;
    this.bmwSmoothedRpmNorm = 0;
    this.bmwLastGearNum = 0;
    this.bmwStartPlayedForRun = true;
    this.stopBmwRunVoices(true);
    this.hellcatHandoffStartSec = null;
    this.hellcatSmoothedLoad = 0;
    this.hellcatSmoothedRpmNorm = 0;
    this.hellcatLastGearNum = 0;
    this.hellcatStartPlayedForRun = true;
    this.stopHellcatRunVoices(true);
    this.throttleController.reset();
    this.silenceAllVoices(0.015);

    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.pendingStartRequestedMs = nowPerf;
    const startUrl = this.hasContinuousStartIdle()
      ? this.clips.continuousStartIdle!
      : this.clips.start;
    const startBuf = startUrl ? this.bufferCache.get(startUrl) : null;
    if (startBuf) {
      this.pendingStartPlay = false;
      this.playStartBuffer(startBuf, 0, useContinuousTail);
    } else {
      this.pendingStartPlay = true;
      this.startSeqStartedAt = this.ctx.currentTime;
      void this.preloadActiveProfileBuffers(this.profileLoadSeq);
    }
  }

  private applyVoiceTarget(
    voice: LoopVoice | null,
    targetGain: number,
    playbackRate: number,
    now: number,
    tau = 0.022,
  ): void {
    if (!voice) return;
    if (targetGain <= 0.0003) {
      if (!voice.dormant) {
        voice.gain.gain.setTargetAtTime(0, now, 0.018);
        voice.lastGain = 0;
        voice.dormant = true;
      }
      return;
    }

    if (voice.dormant) {
      voice.src.playbackRate.setValueAtTime(playbackRate, now);
      voice.dormant = false;
    } else {
      voice.src.playbackRate.setTargetAtTime(playbackRate, now, 0.018);
    }

    if (Math.abs(targetGain - voice.lastGain) > 0.0015 || voice.lastGain === 0) {
      voice.gain.gain.setTargetAtTime(targetGain, now, tau);
      voice.lastGain = targetGain;
    }
  }

  private silenceAllVoices(tau = 0.03): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.voiceSet) {
      const all: LoopVoice[] = [
        ...(this.voiceSet.idle ? [this.voiceSet.idle] : []),
        ...this.voiceSet.on,
        ...(this.voiceSet.supercharger ? [this.voiceSet.supercharger] : []),
      ];
      for (const v of all) {
        if (!v.dormant || v.lastGain > 0) {
          v.gain.gain.setTargetAtTime(0, now, tau);
          v.lastGain = 0;
          v.dormant = true;
        }
      }
    }
    if (this.engineCutGain) {
      this.engineCutGain.gain.setTargetAtTime(1.0, now, 0.02);
    }
    if (this.tireScrubGain) {
      this.tireScrubGain.gain.setTargetAtTime(0, now, 0.02);
    }
    if (this.tireSquealGain) {
      this.tireSquealGain.gain.setTargetAtTime(0, now, 0.02);
    }
    if (this.gravelGain) {
      this.gravelGain.gain.setTargetAtTime(0, now, 0.02);
    }
  }

  public setVolumeLevels(levels: {
    master?: number;
    car?: number;
    sfx?: number;
    tires?: number;
    ambience?: number;
    music?: number;
  }): void {
    if (typeof levels.master === 'number') {
      this.masterVolScale = clamp(levels.master, 0, 1);
    }
    if (typeof levels.car === 'number') {
      this.carVolScale = clamp(levels.car, 0, 1);
    }
    if (typeof levels.sfx === 'number') {
      this.sfxVolScale = clamp(levels.sfx, 0, 1);
    }
    if (typeof levels.tires === 'number') {
      this.tiresVolScale = clamp(levels.tires, 0, 1);
    }
    if (typeof levels.ambience === 'number') {
      this.ambienceVolScale = clamp(levels.ambience, 0, 1);
    }
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterVolume) {
      this.masterVolume.gain.setTargetAtTime(
        this.muted ? 0 : 1.0 * this.masterVolScale,
        now,
        0.025,
      );
    }
    if (this.engineOutGain) {
      this.engineOutGain.gain.setTargetAtTime(this.computeEngineOutputGain(), now, 0.025);
    }
    if (this.eventsBus) {
      this.eventsBus.gain.setTargetAtTime(1.08 * this.sfxVolScale, now, 0.025);
    }
    if (this.exhaustEventsBus) {
      this.exhaustEventsBus.gain.setTargetAtTime(
        2.25 * Math.max(this.carVolScale, this.sfxVolScale),
        now,
        0.025,
      );
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterVolume && this.ctx) {
      this.masterVolume.gain.setTargetAtTime(
        muted ? 0 : 0.98 * this.masterVolScale,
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
      this.silenceAllVoices(0.015);
      if (this.bmwRunGain) {
        this.bmwRunGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
      }
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (
      ((this.ctx.state as string) === 'suspended' || (this.ctx.state as string) === 'interrupted') &&
      (this.prevIgnition !== 'off' || this.garageEngineActive)
    ) {
      void this.ctx.resume().catch(() => {});
    }
  }

  public setProfile(
    profile: EngineSoundProfile,
    clips?: VehicleAudioClips,
    rpmRange?: { idleRpm: number; redlineRpm: number },
  ): void {
    const packMeta = profile === 'no_audio' ? undefined : ENGINE_SOUND_PACKS[profile];
    const resolvedClips =
      clips ??
      (profile === 'no_audio' ? SILENT_VEHICLE_AUDIO_CLIPS : packMeta?.clips) ??
      SILENT_VEHICLE_AUDIO_CLIPS;
    const nextKey = buildClipKey(profile, resolvedClips);
    const changed = nextKey !== this.activeClipKey || this.profile !== profile;

    this.profile = profile;
    this.clips = resolvedClips;
    this.idleRpm = rpmRange?.idleRpm ?? packMeta?.idleRpm ?? 780;
    this.redlineRpm = rpmRange?.redlineRpm ?? packMeta?.redlineRpm ?? 7600;

    if (changed) {
      this.activeClipKey = nextKey;
      this.profileLoadSeq += 1;
      this.stopStartClip(true);
      this.stopBmwRunVoices(true);
      this.bmwStartPlayedForRun = false;
      this.bmwHandoffStartSec = null;
      this.bmwLastGearNum = 0;
      this.bmwSmoothedLoad = 0;
      this.bmwSmoothedRpmNorm = 0;
      this.stopHellcatRunVoices(true);
      this.hellcatStartPlayedForRun = false;
      this.hellcatHandoffStartSec = null;
      this.hellcatLastGearNum = 0;
      this.hellcatSmoothedLoad = 0;
      this.hellcatSmoothedRpmNorm = 0;
      this.hellcatLastDriveAmt = -1;
      this.pendingStartPlay = false;
      this.singleRevBlend = 0;

      if (this.isSilentProfile()) {
        this.disposeLoopVoices();
        this.silenceEngineLoopsOnly(0.015);
        this.startupComplete = true;
        return;
      }

      if (this.bufferCache.size > 44 || this.rawBytesCache.size > 44) {
        const keepUrls = new Set<string>(this.getActiveClipUrls());
        for (const k of Array.from(this.bufferCache.keys())) {
          if (!keepUrls.has(k) && !k.includes('/audio/sfx/')) {
            this.bufferCache.delete(k);
          }
        }
        for (const k of Array.from(this.rawBytesCache.keys())) {
          if (!keepUrls.has(k) && !k.includes('/audio/sfx/')) {
            this.rawBytesCache.delete(k);
          }
        }
      }
      this.prefetchRawStemsForActiveProfile();
      if (this.ctx) {
        // Mount immediately if stems are already cached; otherwise keep smoothly crossfading until decode finishes
        if (resolvedClips.idle && this.bufferCache.has(resolvedClips.idle)) {
          this.mountLoopVoices();
        }
        void this.preloadActiveProfileBuffers(this.profileLoadSeq);
      }
    }
  }

  private silenceEngineLoopsOnly(tau = 0.03): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.voiceSet) {
      const all: LoopVoice[] = [
        ...(this.voiceSet.idle ? [this.voiceSet.idle] : []),
        ...this.voiceSet.on,
        ...(this.voiceSet.supercharger ? [this.voiceSet.supercharger] : []),
      ];
      for (const v of all) {
        if (!v.dormant || v.lastGain > 0) {
          v.gain.gain.setTargetAtTime(0, now, tau);
          v.lastGain = 0;
          v.dormant = true;
        }
      }
    }
    if (this.engineCutGain) {
      this.engineCutGain.gain.setTargetAtTime(1.0, now, 0.02);
    }
  }

  private updateSurfaceAndTireAudio(
    now: number,
    speedKmh: number,
    slip: number,
    surface: 'road' | 'sidewalk' | 'grass' | 'gravel' | 'water',
    brake: boolean,
    airborne = false,
  ): void {
    if (airborne) {
      if (this.tireScrubGain) this.tireScrubGain.gain.setTargetAtTime(0, now, 0.03);
      if (this.tireSquealGain) this.tireSquealGain.gain.setTargetAtTime(0, now, 0.03);
      if (this.gravelGain) this.gravelGain.gain.setTargetAtTime(0, now, 0.03);
      return;
    }
    const absSpeed = Math.max(0, speedKmh);
    const speedRoll = clamp((absSpeed - 1.5) / 85, 0, 1);
    const slipClamped = clamp(slip, 0, 1);

    if (
      this.tireScrubGain &&
      this.tireScrubFilter &&
      this.tireSquealGain &&
      this.tireSquealFilter1 &&
      this.tireSquealFilter2 &&
      this.tireSrc
    ) {
      if (surface === 'grass') {
        const grassSwish =
          (speedRoll * 0.62 + slipClamped * 0.58) * 0.28 * this.tiresVolScale;
        this.tireScrubGain.gain.setTargetAtTime(absSpeed > 1.2 ? grassSwish : 0, now, 0.04);
        this.tireScrubFilter.frequency.setTargetAtTime(380 + speedRoll * 320, now, 0.05);
        this.tireScrubFilter.Q.setTargetAtTime(0.85, now, 0.05);
        this.tireSquealGain.gain.setTargetAtTime(0, now, 0.035);
        this.tireSrc.playbackRate.setTargetAtTime(0.68 + speedRoll * 0.48, now, 0.05);
      } else if (surface === 'gravel') {
        const gravelBed =
          (speedRoll * 0.58 + slipClamped * 0.62) * 0.30 * this.tiresVolScale;
        this.tireScrubGain.gain.setTargetAtTime(absSpeed > 1.0 ? gravelBed : 0, now, 0.04);
        this.tireScrubFilter.frequency.setTargetAtTime(620 + speedRoll * 460, now, 0.05);
        this.tireScrubFilter.Q.setTargetAtTime(1.1, now, 0.05);
        this.tireSquealGain.gain.setTargetAtTime(0, now, 0.035);
        this.tireSrc.playbackRate.setTargetAtTime(0.78 + speedRoll * 0.52, now, 0.05);
      } else if (surface === 'water') {
        const splashVol = speedRoll * 0.36 * this.tiresVolScale;
        this.tireScrubGain.gain.setTargetAtTime(absSpeed > 1.2 ? splashVol : 0, now, 0.045);
        this.tireScrubFilter.frequency.setTargetAtTime(840 + speedRoll * 620, now, 0.05);
        this.tireScrubFilter.Q.setTargetAtTime(0.75, now, 0.05);
        this.tireSquealGain.gain.setTargetAtTime(0, now, 0.035);
        this.tireSrc.playbackRate.setTargetAtTime(0.85 + speedRoll * 0.48, now, 0.05);
      } else {
        // Paved road or sidewalk: tire rolling hum + asphalt scrub + sharp dual-band rubber drift screech
        const slipAmt =
          absSpeed > 1.8 || slipClamped > 0.22
            ? clamp((slipClamped - 0.10) / 0.65, 0, 1)
            : 0;
        const brakeScrub = brake && absSpeed > 10 ? clamp(absSpeed / 55, 0.20, 0.45) : 0;
        const slipDrive = Math.max(slipAmt, brakeScrub);
        const speedDrive = clamp(Math.max(absSpeed, slipClamped * 55) / 42, 0.38, 1.0);

        const asphaltRollVol =
          absSpeed > 4 ? clamp((absSpeed - 4) / 95, 0, 1) * 0.028 * this.tiresVolScale : 0;
        const scrubVol = Math.max(asphaltRollVol, slipDrive * speedDrive * 0.36 * this.tiresVolScale);
        const squealVol =
          slipAmt > 0.06
            ? Math.pow(slipAmt, 0.82) * speedDrive * 0.56 * this.tiresVolScale
            : brakeScrub > 0.28
              ? (brakeScrub - 0.22) * 0.42 * this.tiresVolScale
              : 0;

        this.tireScrubGain.gain.setTargetAtTime(scrubVol, now, 0.03);
        this.tireScrubFilter.frequency.setTargetAtTime(
          slipDrive > 0.08 ? 780 + slipDrive * 520 : 460 + speedRoll * 320,
          now,
          0.045,
        );
        this.tireScrubFilter.Q.setTargetAtTime(slipDrive > 0.08 ? 1.1 : 0.72, now, 0.045);

        this.tireSquealGain.gain.setTargetAtTime(squealVol, now, 0.028);
        this.tireSquealFilter1.frequency.setTargetAtTime(920 + slipAmt * 480, now, 0.04);
        this.tireSquealFilter2.frequency.setTargetAtTime(1880 + slipAmt * 760, now, 0.04);
        this.tireSrc.playbackRate.setTargetAtTime(
          slipDrive > 0.08 ? 1.02 + slipAmt * 0.16 : 0.70 + speedRoll * 0.52,
          now,
          0.05,
        );
      }
    }

    if (this.gravelGain && this.gravelFilter && this.gravelSrc) {
      const stoneActive = surface === 'gravel' || surface === 'grass';
      if (stoneActive && absSpeed > 1.2) {
        const stoneBase = surface === 'gravel' ? 0.38 : 0.15;
        const stoneVol =
          (speedRoll * 0.65 + slipClamped * 0.78) * stoneBase * this.tiresVolScale;
        this.gravelGain.gain.setTargetAtTime(Math.min(0.46, stoneVol), now, 0.038);
        this.gravelFilter.frequency.setTargetAtTime(
          surface === 'gravel' ? 1680 + speedRoll * 1150 : 940 + speedRoll * 480,
          now,
          0.05,
        );
        this.gravelSrc.playbackRate.setTargetAtTime(0.72 + speedRoll * 0.75, now, 0.05);
      } else {
        this.gravelGain.gain.setTargetAtTime(0, now, 0.04);
      }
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
    gearNumber?: number;
    sportMode?: boolean;
    atLimiter?: boolean;
    surface?: 'road' | 'sidewalk' | 'grass' | 'gravel' | 'water';
    brake?: boolean;
    airborne?: boolean;
    outsideView?: boolean;
    ambienceVol?: number;
    dt?: number;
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
      gearNumber,
      sportMode = false,
      atLimiter = false,
      surface = 'road',
      brake = false,
      airborne = false,
      outsideView = true,
      ambienceVol,
      dt = 0.016,
    } = params;

    if (garageSoftMode) {
      if (this.prevIgnition !== 'off') {
        this.stopStartClip(false);
        this.silenceAllVoices(0.045);
      }
      this.prevIgnition = 'off';
      this.pendingStartPlay = false;
      this.startupComplete = false;
      this.smoothedLoad = 0;
      return;
    }

    // Track user ambience slider without injecting fake procedural noise beds
    if (typeof ambienceVol === 'number') {
      this.ambienceVolScale = clamp(ambienceVol, 0, 1);
    }

    // Ground rolling, grass rustle, tire screech, and stone/gravel crunch always run in real time,
    // even when engine ignition is OFF and the car coasts or slides!
    this.updateSurfaceAndTireAudio(now, speedKmh, slip, surface, brake, airborne);

    if (this.isSilentProfile()) {
      this.stopStartClip(true);
      this.silenceEngineLoopsOnly(0.02);
      this.prevIgnition = ignition;
      this.pendingStartPlay = false;
      this.startupComplete = true;
      this.smoothedLoad = 0;
      return;
    }

    if (ignition === 'off') {
      if (this.prevIgnition !== 'off') {
        this.stopStartClip(false);
        this.stopBmwRunVoices(false, 0.055);
        this.stopHellcatRunVoices(false, 0.055);
        this.silenceEngineLoopsOnly(0.045);
      }
      this.prevIgnition = 'off';
      this.pendingStartPlay = false;
      this.startupComplete = false;
      this.singleRevBlend = 0;
      this.smoothedLoad = 0;
      this.prevThrottleInput = 0;
      this.bmwStartPlayedForRun = false;
      this.bmwHandoffStartSec = null;
      this.bmwLastGearNum = 0;
      this.bmwSmoothedLoad = 0;
      this.bmwSmoothedRpmNorm = 0;
      this.hellcatStartPlayedForRun = false;
      this.hellcatHandoffStartSec = null;
      this.hellcatLastGearNum = 0;
      this.hellcatSmoothedLoad = 0;
      this.hellcatSmoothedRpmNorm = 0;
      this.hellcatLastDriveAmt = -1;
      this.throttleController.reset();
      this.flameEmitter.reset();
      this.debugSnapshot.ignition = 'off';
      this.debugSnapshot.throttle = 0;
      this.debugSnapshot.smoothedLoad = 0;
      this.debugSnapshot.rpm = 0;
      this.debugSnapshot.flameLevel = 0;
      return;
    }

    // Real uploaded BMW start-once -> non-repetitive dual-phase running engine with full throttle, RPM, and gearbox response
    if (this.isStartOnlyProfile() && this.hasContinuousStartIdle()) {
      const wasOff = this.prevIgnition === 'off';
      this.prevIgnition = ignition;
      this.silenceEngineLoopsOnly(0.02);
      if (wasOff || !this.bmwStartPlayedForRun) {
        this.beginStartupSequence();
      }

      const nowMsBmw = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const loadInput = clampNumber(
        nowMsBmw < this.testBlipUntilMs ? Math.max(throttle, this.testBlipThrottle) : throttle,
        0,
        1,
      );
      const safeDt = clampNumber(dt, 0.004, 0.05);

      // Detect upshift torque-cut breath cleanly when gearbox shifts up under load
      const curGear = inGear && typeof gearNumber === 'number' && gearNumber > 0 ? gearNumber : 0;
      if (curGear > 0 && this.bmwLastGearNum > 0 && curGear > this.bmwLastGearNum) {
        this.shiftCutUntilMs = Math.max(this.shiftCutUntilMs, nowMsBmw + 68);
      }
      this.bmwLastGearNum = curGear;
      const engineTierNow = getEngineAggressionTier(this.tuningEngineId);
      const isLimiterCut =
        atLimiter && loadInput > 0.76 && ((now * (9.2 + engineTierNow * 1.1)) % 1) < 0.36;
      const isShiftCut = nowMsBmw < this.shiftCutUntilMs;

      const bmwVariant = this.profile === 'bmw_x6_m_competition_s63_v8' ? 'x6m_s63' : 'm2_s55';
      const targets = computeBmwRunningTargets({
        rpm,
        idleRpm: this.idleRpm,
        redlineRpm: this.redlineRpm,
        throttle: loadInput,
        smoothedLoad: this.bmwSmoothedLoad,
        smoothedRpmNorm: this.bmwSmoothedRpmNorm,
        inGear: curGear > 0,
        outsideView,
        isShiftCut,
        isLimiterCut,
        engineTier: engineTierNow,
        exhaustTier: this.tuningExhaustTier,
        turboTier: this.tuningTurboTier,
        ecuStage: this.tuningEcuStage,
        exhaustBurble: this.tuningExhaustBurble,
        exhaustShot: this.tuningExhaustShot,
        variant: bmwVariant,
        dt: safeDt,
      });
      this.bmwSmoothedLoad = targets.nextSmoothedLoad;
      this.bmwSmoothedRpmNorm = targets.nextSmoothedRpmNorm;
      this.smoothedLoad = targets.nextSmoothedLoad;
      this.prevThrottleInput = loadInput;

      const elapsedStart =
        this.startSeqStartedAt >= 0 ? Math.max(0, now - this.startSeqStartedAt) : 10;
      const startDur = this.startSource?.buffer?.duration ?? (bmwVariant === 'x6m_s63' ? 6.50 : 2.09);
      const handoff = computeBmwStartupHandoff({
        elapsedStartSec: elapsedStart,
        throttle: loadInput,
        startDurationSec: startDur,
        handoffStartSec: this.bmwHandoffStartSec,
        variant: bmwVariant,
      });

      if (handoff.shouldStartRun) {
        this.bmwHandoffStartSec = handoff.handoffStartSec;
        this.startupComplete = true;
        this.ensureBmwRunBed(now, targets.playbackRate);
      } else if (!this.startSource && !this.pendingStartPlay && this.bmwStartPlayedForRun) {
        // If start finished unexpectedly early (e.g. mobile background hiccup), keep running smoothly without restarting start sound
        this.bmwHandoffStartSec = elapsedStart;
        this.startupComplete = true;
        this.ensureBmwRunBed(now, targets.playbackRate);
      }

      if (this.startSource && this.startGain) {
        this.startSource.playbackRate.setTargetAtTime(1.0, now, 0.025);
        this.startGain.gain.cancelScheduledValues(now);
        const startTarget = this.bmwHandoffStartSec !== null
          ? handoff.startGainMul
          : 1.0;
        this.startGain.gain.setTargetAtTime(startTarget, now, handoff.runBlend >= 0.99 ? 0.04 : 0.032);
        if (this.startHighpass) this.startHighpass.frequency.setTargetAtTime(20, now, 0.025);
        if (this.startPresenceEq) this.startPresenceEq.gain.setTargetAtTime(0, now, 0.025);
        if (this.startHighShelf) this.startHighShelf.gain.setTargetAtTime(0, now, 0.025);
      } else if (this.startGain) {
        this.startGain.gain.setTargetAtTime(0, now, 0.03);
      }

      const runActiveMul = this.bmwRunActive ? (this.startSource ? handoff.runBlend : 1.0) : 0;
      const targetRunGain = targets.runGain * runActiveMul;
      if (this.bmwRunGain) {
        this.bmwRunGain.gain.setTargetAtTime(
          targetRunGain,
          now,
          loadInput > 0.08 ? 0.020 : 0.022,
        );
      }
      if (this.bmwRunCutGain) {
        const fireDuckActive = nowMsBmw < this.fireDuckUntilMs;
        const finalBmwCutGain = fireDuckActive ? Math.min(targets.cutGain, 0.64) : targets.cutGain;
        this.bmwRunCutGain.gain.setTargetAtTime(
          finalBmwCutGain,
          now,
          fireDuckActive ? 0.005 : isLimiterCut ? 0.007 : isShiftCut ? 0.014 : 0.024,
        );
      }
      if (this.bmwRunHighpass) {
        this.bmwRunHighpass.frequency.setTargetAtTime(targets.highpassHz, now, 0.022);
      }
      if (this.bmwRunLowShelf) {
        this.bmwRunLowShelf.frequency.setTargetAtTime(targets.lowShelfHz, now, 0.024);
        this.bmwRunLowShelf.gain.setTargetAtTime(targets.lowShelfDb, now, 0.024);
      }
      if (this.bmwRunPresenceEq) {
        this.bmwRunPresenceEq.frequency.setTargetAtTime(targets.presenceHz, now, 0.022);
        this.bmwRunPresenceEq.gain.setTargetAtTime(targets.presenceDb, now, 0.022);
      }
      if (this.bmwRunHighShelf) {
        this.bmwRunHighShelf.gain.setTargetAtTime(targets.highShelfDb, now, 0.022);
      }
      if (this.bmwRunLowpass) {
        this.bmwRunLowpass.frequency.setTargetAtTime(targets.lowpassHz, now, 0.020);
      }
      if (this.bmwRunDrive && Math.abs(targets.driveAmt - this.bmwLastDriveAmt) >= 0.03) {
        this.bmwRunDrive.curve = makeWarmDriveCurve(targets.driveAmt);
        this.bmwLastDriveAmt = targets.driveAmt;
      }

      this.debugSnapshot.profile = this.profile;
      this.debugSnapshot.ignition = ignition;
      this.debugSnapshot.throttle = loadInput;
      this.debugSnapshot.smoothedLoad = targets.nextSmoothedLoad;
      this.debugSnapshot.rpm = Math.round(rpm);
      this.debugSnapshot.speedKmh = Math.round(Math.max(0, Math.abs(speedKmh)) * 10) / 10;
      this.debugSnapshot.inGear = curGear > 0;
      this.debugSnapshot.lowpassHz = Math.round(targets.lowpassHz);
      this.debugSnapshot.flameLevel = this.flameEmitter.getFlameLevel();
      this.debugSnapshot.lastFlameEvent = this.flameEmitter.getLastEvent();
      this.debugSnapshot.timestampMs = nowMsBmw;
      return;
    }

    // Dodge Challenger SRT Hellcat: start-once -> non-restarting dual-phase randomized-offset V8 engine
    // with seamless band crossfade, twin-screw SC whine, upgrade scaling, and hard rev-limiter chop
    if (this.profile === 'dodge_hellcat_v8') {
      const wasOff = this.prevIgnition === 'off';
      this.prevIgnition = ignition;
      this.silenceEngineLoopsOnly(0.02);
      if (wasOff || !this.hellcatStartPlayedForRun) {
        this.beginStartupSequence();
      }

      const nowMsHc = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const loadInput = clampNumber(
        nowMsHc < this.testBlipUntilMs ? Math.max(throttle, this.testBlipThrottle) : throttle,
        0,
        1,
      );
      const safeDt = clampNumber(dt, 0.004, 0.05);
      const curGear = inGear && typeof gearNumber === 'number' && gearNumber > 0 ? gearNumber : 0;
      if (curGear > 0 && this.hellcatLastGearNum > 0 && curGear > this.hellcatLastGearNum) {
        this.shiftCutUntilMs = Math.max(this.shiftCutUntilMs, nowMsHc + 68);
      }
      this.hellcatLastGearNum = curGear;

      const engineTierNow = getEngineAggressionTier(this.tuningEngineId);
      const isLimiterCut =
        atLimiter && loadInput > 0.72 && ((now * (9.8 + engineTierNow * 1.1)) % 1) < 0.36;
      const isShiftCut = nowMsHc < this.shiftCutUntilMs;

      const onBands = resolveOnBands(this.clips);
      const bandRpms = onBands.map((b) => b.rpm);

      const targets = computeHellcatRunningTargets({
        rpm,
        idleRpm: this.idleRpm,
        redlineRpm: this.redlineRpm,
        throttle: loadInput,
        smoothedLoad: this.hellcatSmoothedLoad,
        smoothedRpmNorm: this.hellcatSmoothedRpmNorm,
        inGear: curGear > 0,
        outsideView,
        isShiftCut,
        isLimiterCut,
        engineTier: engineTierNow,
        exhaustTier: this.tuningExhaustTier,
        turboTier: this.tuningTurboTier,
        ecuStage: this.tuningEcuStage,
        exhaustBurble: this.tuningExhaustBurble,
        exhaustShot: this.tuningExhaustShot,
        superchargerAggression: this.getSuperchargerAggression(),
        bandRpms,
        currentBandIndex: this.hellcatDriveBandIdx < 0 ? 0 : this.hellcatDriveBandIdx,
        dt: safeDt,
      });
      this.hellcatSmoothedLoad = targets.nextSmoothedLoad;
      this.hellcatSmoothedRpmNorm = targets.nextSmoothedRpmNorm;
      this.smoothedLoad = targets.nextSmoothedLoad;
      this.prevThrottleInput = loadInput;

      // Update throttle controller state (openWorldActors owns overrun pop triggers to avoid double-firing loops)
      this.throttleController.update({
        throttle: loadInput,
        rpmNorm: targets.nextSmoothedRpmNorm,
        engineTier: engineTierNow,
        inGear: curGear > 0,
        dt: safeDt,
        nowMs: nowMsHc,
        overrunCooldownMs: 320,
      });

      const elapsedStart =
        this.startSeqStartedAt >= 0 ? Math.max(0, now - this.startSeqStartedAt) : 10;
      const startDur = this.startSource?.buffer?.duration ?? 1.46;
      const handoff = computeHellcatStartupHandoff({
        elapsedStartSec: elapsedStart,
        throttle: loadInput,
        startDurationSec: startDur,
        handoffStartSec: this.hellcatHandoffStartSec,
      });

      if (handoff.shouldStartRun) {
        this.hellcatHandoffStartSec = handoff.handoffStartSec;
        this.startupComplete = true;
        this.ensureHellcatIdleVoice(now, targets.idleRate);
        this.ensureHellcatBandVoices(now, onBands, rpm, loadInput);
      } else if (!this.startSource && !this.pendingStartPlay && this.hellcatStartPlayedForRun) {
        this.hellcatHandoffStartSec = elapsedStart;
        this.startupComplete = true;
        this.ensureHellcatIdleVoice(now, targets.idleRate);
        this.ensureHellcatBandVoices(now, onBands, rpm, loadInput);
      }
      this.hellcatDriveBandIdx = targets.targetBandIndex;

      if (this.startSource && this.startGain) {
        this.startSource.playbackRate.setTargetAtTime(1.0, now, 0.025);
        this.startGain.gain.cancelScheduledValues(now);
        const startTarget = this.hellcatHandoffStartSec !== null ? handoff.startGainMul : 1.0;
        this.startGain.gain.setTargetAtTime(startTarget, now, handoff.runBlend >= 0.99 ? 0.04 : 0.032);
        if (this.startHighpass) this.startHighpass.frequency.setTargetAtTime(20, now, 0.025);
        if (this.startPresenceEq) this.startPresenceEq.gain.setTargetAtTime(0, now, 0.025);
        if (this.startHighShelf) this.startHighShelf.gain.setTargetAtTime(0, now, 0.025);
      } else if (this.startGain) {
        this.startGain.gain.setTargetAtTime(0, now, 0.03);
      }

      const runActiveMul = (this.hellcatIdleActive || this.hellcatDriveActive)
        ? (this.startSource ? handoff.runBlend : 1.0)
        : 0;

      if (this.hellcatIdleGainNode) {
        this.hellcatIdleGainNode.gain.setTargetAtTime(targets.idleGain, now, 0.028);
      }
      if (this.hellcatDriveGainNode) {
        this.hellcatDriveGainNode.gain.setTargetAtTime(
          targets.driveGain,
          now,
          loadInput > 0.08 ? 0.016 : 0.020,
        );
      }
      if (this.bmwRunGain) {
        this.bmwRunGain.gain.setTargetAtTime(runActiveMul, now, 0.022);
      }
      if (this.bmwRunCutGain) {
        const fireDuckActive = nowMsHc < this.fireDuckUntilMs;
        const finalHcCutGain = fireDuckActive ? Math.min(targets.cutGain, 0.64) : targets.cutGain;
        this.bmwRunCutGain.gain.setTargetAtTime(
          finalHcCutGain,
          now,
          fireDuckActive ? 0.005 : isLimiterCut ? 0.006 : isShiftCut ? 0.012 : 0.022,
        );
      }
      if (this.bmwRunHighpass) {
        this.bmwRunHighpass.frequency.setTargetAtTime(targets.highpassHz, now, 0.022);
      }
      if (this.bmwRunLowShelf) {
        this.bmwRunLowShelf.frequency.setTargetAtTime(targets.lowShelfHz, now, 0.024);
        this.bmwRunLowShelf.gain.setTargetAtTime(targets.lowShelfDb, now, 0.024);
      }
      if (this.bmwRunPresenceEq) {
        this.bmwRunPresenceEq.frequency.setTargetAtTime(targets.presenceHz, now, 0.022);
        this.bmwRunPresenceEq.gain.setTargetAtTime(targets.presenceDb, now, 0.022);
      }
      if (this.bmwRunHighShelf) {
        this.bmwRunHighShelf.gain.setTargetAtTime(targets.highShelfDb, now, 0.022);
      }
      if (this.bmwRunLowpass) {
        this.bmwRunLowpass.frequency.setTargetAtTime(targets.lowpassHz, now, 0.018);
      }
      if (this.bmwRunDrive && Math.abs(targets.driveAmt - this.hellcatLastDriveAmt) >= 0.03) {
        this.bmwRunDrive.curve = makeWarmDriveCurve(targets.driveAmt);
        this.hellcatLastDriveAmt = targets.driveAmt;
      }

      this.ensureHellcatScVoice(now, targets.superchargerGain * runActiveMul, targets.superchargerRate);

      this.debugSnapshot.profile = this.profile;
      this.debugSnapshot.ignition = ignition;
      this.debugSnapshot.throttle = Math.round(loadInput * 1000) / 1000;
      this.debugSnapshot.smoothedLoad = Math.round(targets.nextSmoothedLoad * 1000) / 1000;
      this.debugSnapshot.rpm = Math.round(rpm);
      this.debugSnapshot.speedKmh = Math.round(Math.max(0, Math.abs(speedKmh)) * 10) / 10;
      this.debugSnapshot.inGear = curGear > 0;
      this.debugSnapshot.activeGearNum = curGear;
      this.debugSnapshot.lowpassHz = Math.round(targets.lowpassHz);
      this.debugSnapshot.flameLevel = this.flameEmitter.getFlameLevel();
      this.debugSnapshot.lastFlameEvent = this.flameEmitter.getLastEvent();
      this.debugSnapshot.timestampMs = nowMsHc;
      return;
    }

    // Single mature continuous rev loop blended cleanly with unbroken start+idle stream (never restarts, never chops at redline)
    if (this.isSingleRevProfile()) {
      const wasOff = this.prevIgnition === 'off';
      this.prevIgnition = ignition;
      this.startupComplete = true;
      this.mountRequested = true;
      this.mountLoopVoices();
      if (wasOff || (!this.startSource && !this.pendingStartPlay)) {
        this.beginStartupSequence();
      }

      const safeDt = clampNumber(dt, 0.004, 0.05);
      const loadInput = clampNumber(throttle, 0, 1);
      const loadRate = loadInput > this.smoothedLoad ? 24.0 : 12.0;
      this.smoothedLoad +=
        (loadInput - this.smoothedLoad) * (1 - Math.exp(-loadRate * safeDt));
      this.prevThrottleInput = loadInput;

      const baseIdle = Math.max(500, this.idleRpm);
      const safeRpm = clampNumber(rpm, baseIdle * 0.94, this.redlineRpm + 250);
      const rpmNorm = clampNumber(
        (safeRpm - baseIdle * 0.96) / Math.max(1200, this.redlineRpm - baseIdle),
        0,
        1,
      );

      const revDrive = clampNumber(
        Math.max(loadInput * 0.95, (safeRpm - baseIdle - 120) / 1400),
        0,
        1,
      );
      const blendTau = revDrive > this.singleRevBlend ? 0.055 : 0.14;
      this.singleRevBlend +=
        (revDrive - this.singleRevBlend) * (1 - Math.exp(-safeDt / blendTau));
      const blend = clampNumber(this.singleRevBlend, 0, 1);

      const startIdleGain = Math.cos(blend * Math.PI * 0.5);
      const revGain = Math.sin(blend * Math.PI * 0.5) * 1.05;

      if (this.startGain && this.startSource) {
        this.startGain.gain.setTargetAtTime(startIdleGain, now, 0.025);
      }

      const revVoice = this.voiceSet?.on[0] ?? null;
      if (revVoice) {
        // Keep pitch grounded, deep, and mature around 1.0x — never thin/high-pitched
        const revRate = clampNumber(0.84 + Math.pow(rpmNorm, 0.85) * 0.34, 0.84, 1.18);
        this.applyVoiceTarget(revVoice, revGain, revRate, now, 0.028);
      }

      // Smooth hold at top speed/RPM — zero limiter stutter or jerking
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const isShiftCut = nowMs < this.shiftCutUntilMs;
      const fireDuckActiveLegacy = nowMs < this.fireDuckUntilMs;
      if (this.engineCutGain) {
        this.engineCutGain.gain.setTargetAtTime(
          fireDuckActiveLegacy ? 0.64 : isShiftCut ? 0.72 : 1.0,
          now,
          fireDuckActiveLegacy ? 0.005 : 0.024,
        );
      }

      if (this.engineLowpass) {
        const rawLpHz = Math.min(
          13500,
          4200 + rpmNorm * 6200 + this.smoothedLoad * 3100 + (sportMode ? 450 : 0),
        );
        const lpHz = outsideView ? rawLpHz : 2400;
        this.engineLowpass.frequency.setTargetAtTime(lpHz, now, 0.038);
      }
      return;
    }

    this.mountRequested = true;
    this.mountLoopVoices();

    const isEv = this.profile === 'polestar_4_ev';
    const isF1 = this.profile === 'librecorsa_f1_2026';
    const isHellcat = false;
    const absSpeedKmh = Math.max(0, Math.abs(speedKmh));

    if (ignition === 'cranking') {
      if (this.prevIgnition !== 'cranking') {
        this.beginStartupSequence();
      }
      this.prevIgnition = 'cranking';
      if (isEv) {
        if (this.voiceSet?.idle) {
          this.applyVoiceTarget(this.voiceSet.idle, 0.04, 1.0, now, 0.08);
        }
        return;
      }
      // Let start.wav's real crank & catch bark play cleanly before bringing in idle
      const crankElapsed =
        this.startSeqStartedAt >= 0 ? Math.max(0, now - this.startSeqStartedAt) : 0;
      const preWarmStart = isHellcat ? 1.02 : 0.36;
      if (isHellcat || this.hasContinuousStartIdle() || (this.startSource && crankElapsed < preWarmStart)) {
        this.silenceEngineLoopsOnly(0.012);
      } else if (this.voiceSet?.idle) {
        const preWarm = clampNumber((crankElapsed - preWarmStart) / 0.28, 0, 1);
        this.applyVoiceTarget(this.voiceSet.idle, preWarm * 0.56, 0.96, now, 0.035);
      }
      return;
    }

    // Running state
    if (this.prevIgnition === 'off') {
      this.startupComplete = true;
    }
    this.prevIgnition = 'running';

    const nowMsLive = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const loadInput = clampNumber(
      nowMsLive < this.testBlipUntilMs ? Math.max(throttle, this.testBlipThrottle) : throttle,
      0,
      1,
    );
    const elapsedStart =
      this.startSeqStartedAt >= 0 ? Math.max(0, now - this.startSeqStartedAt) : 10;

    // Seamless startup handoff: let crank + cold-start bark finish cleanly before crossfading into idle,
    // while snapping immediately into rev stems the moment the pedal is fired.
    if (!this.startupComplete) {
      const startDur = this.startSource?.buffer?.duration ?? 1.46;
      const isBmwBannerStart = this.hasContinuousStartIdle() && !this.isStartOnlyProfile();
      const earlyHandoff = isEv
        ? absSpeedKmh > 1.2
        : isHellcat
          ? (elapsedStart >= 0.84 && loadInput >= 0.05) || (elapsedStart >= 0.56 && loadInput >= 0.28)
          : isBmwBannerStart
            ? elapsedStart >= 0.24 && loadInput >= 0.04
            : loadInput >= 0.03;
      const handoffSec = isEv
        ? 0.65
        : isF1
          ? 0.55
          : isHellcat
            ? Math.max(1.22, startDur - 0.05)
            : isBmwBannerStart
              ? 1.48
              : 0.78;
      if (
        earlyHandoff ||
        elapsedStart >= handoffSec ||
        (!this.startSource && !this.pendingStartPlay)
      ) {
        this.startupComplete = true;
        if (this.startGain && !isBmwBannerStart && earlyHandoff) {
          this.startGain.gain.setTargetAtTime(0, now, isEv ? 0.09 : 0.042);
        }
      } else {
        const fadeStart = isHellcat
          ? Math.max(0.98, startDur - 0.42)
          : 0.24;
        const fadeDur = isHellcat
          ? Math.max(0.28, handoffSec - fadeStart)
          : 0.54;
        const idleFade = Math.sin(clampNumber((elapsedStart - fadeStart) / fadeDur, 0, 1) * 0.5 * Math.PI);
        if (this.voiceSet) {
          if (isEv) {
            this.applyVoiceTarget(
              this.voiceSet.idle,
              Math.max(0.04, idleFade * 0.10),
              1.0,
              now,
              0.08,
            );
          } else if (isHellcat) {
            this.applyVoiceTarget(
              this.voiceSet.idle,
              idleFade * 0.90,
              1.0,
              now,
              0.036,
            );
          } else if (isBmwBannerStart) {
            // Keep start_idle.wav boiling cleanly on startGain without mixing a second idle voice
            this.applyVoiceTarget(this.voiceSet.idle, 0, 1.0, now, 0.025);
          } else {
            this.applyVoiceTarget(
              this.voiceSet.idle,
              Math.max(0.34, idleFade) * 0.98,
              1.0,
              now,
              0.038,
            );
          }
          for (const v of this.voiceSet.on) {
            this.applyVoiceTarget(v, 0, 1, now);
          }
          this.applyVoiceTarget(this.voiceSet.supercharger, 0, 1, now);
        }
        if (this.engineLowpass) {
          const startupLp = outsideView
            ? isEv
              ? 5200
              : isF1
                ? 19800
                : isHellcat
                  ? 5400
                  : 12500
            : isF1
              ? 18000
              : 2400;
          this.engineLowpass.frequency.setTargetAtTime(startupLp, now, 0.06);
        }
        this.debugSnapshot.profile = this.profile;
        this.debugSnapshot.ignition = ignition;
        this.debugSnapshot.throttle = loadInput;
        this.debugSnapshot.rpm = Math.round(rpm);
        this.debugSnapshot.speedKmh = Math.round(absSpeedKmh * 10) / 10;
        this.debugSnapshot.inGear = inGear;
        this.debugSnapshot.timestampMs = nowMsLive;
        return;
      }
    }

    if (!this.voiceSet) return;

    const safeDt = clampNumber(dt, 0.004, 0.05);
    const baseIdle = Math.max(500, this.idleRpm);
    const safeRpm = clampNumber(rpm, baseIdle * 0.94, this.redlineRpm + 250);
    const engineTierLive = getEngineAggressionTier(this.tuningEngineId);
    const rpmNorm = clampNumber(
      (safeRpm - baseIdle * 0.96) / Math.max(1200, this.redlineRpm - baseIdle),
      0,
      1,
    );

    const tState = this.throttleController.update({
      throttle: loadInput,
      rpmNorm,
      engineTier: engineTierLive,
      inGear,
      dt: safeDt,
      nowMs: nowMsLive,
      overrunCooldownMs: 220,
    });
    this.prevThrottleInput = loadInput;
    if (isEv) {
      const evRate = 6.0;
      this.smoothedLoad += (loadInput - this.smoothedLoad) * (1 - Math.exp(-evRate * safeDt));
    } else {
      this.smoothedLoad = tState.smoothedLoad;
    }

    // Real recorded dyno exhaust crackle & pops on throttle lift-off
    if (!isEv && tState.liftOffOverrun && nowMsLive - this.lastPopMs >= 190) {
      const isBmwInline6 =
        this.profile === 'bmw_m2_competition_s55_i6' ||
        this.profile === 'bmw_x6_m_competition_s63_v8' ||
        this.profile === 'bmw_m2_cs_s58_i6';
      if (isBmwInline6 || this.tuningExhaustTier >= 1 || this.tuningExhaustBurble || this.tuningExhaustShot) {
        const popPower = clampNumber(
          tState.liftOffStrength * (isBmwInline6 ? 0.86 : 0.74),
          0.48,
          0.98,
        );
        if ((this.tuningExhaustBurble || isBmwInline6) && !this.tuningExhaustShot) {
          this.triggerOverrunBurble(popPower);
        } else {
          this.triggerShiftPop(popPower, this.tuningExhaustShot, false);
        }
      }
    }

    const evIdleScale = isEv
      ? 0.10 + clampNumber((absSpeedKmh - 0.8) / 14, 0, 1) * 0.70
      : 1.0;
    const evDriveScale = isEv
      ? clampNumber((absSpeedKmh - 0.5) / 10, 0, 1) * 0.85
      : 1.0;
    const voiceTau = isEv ? 0.055 : loadInput > 0.08 ? 0.011 : 0.022;

    const debugBands: Array<{ rpm: number; weight: number; rate: number }> = [];
    let debugIdleWeight = 1;

    // Multi-band real engine sweep across all recorded RPM stems
    if (this.voiceSet.on.length === 0) {
      this.applyVoiceTarget(this.voiceSet.idle, 1.0 * evIdleScale, 1.0, now, 0.032);
    } else {
      const firstBandRpm = this.voiceSet.on[0].rpm || 1600;
      const [rpmDriveWeight, rawIdleWeight] = equalPowerCrossfade(
        safeRpm,
        baseIdle + (isHellcat ? 110 : 75),
        Math.max(baseIdle + 420, firstBandRpm - 180),
      );
      // Immediate pedal bark handoff so firing the pedal wakes on-throttle stems instantly even from low RPM
      const pedalDriveFloor = isEv ? 0 : clampNumber(this.smoothedLoad * 0.62, 0, 0.62);
      const driveWeight = Math.max(rpmDriveWeight, pedalDriveFloor);
      const idleWeight = clampNumber(rawIdleWeight * (1 - pedalDriveFloor * 0.55), 0, 1);
      debugIdleWeight = Math.round(idleWeight * 1000) / 1000;
      const idleRate = isEv
        ? 1.0
        : clampNumber(1.0 + Math.max(0, (safeRpm - baseIdle) / baseIdle) * 0.22, 1.0, 1.16);
      const useSeamlessStartIdle =
        this.hasContinuousStartIdle() &&
        !this.isStartOnlyProfile() &&
        Boolean(this.startSource) &&
        Boolean(this.startGain);
      if (useSeamlessStartIdle && this.startGain) {
        this.applyVoiceTarget(this.voiceSet.idle, 0, 1.0, now, 0.022);
        this.startGain.gain.setTargetAtTime(idleWeight * 0.98, now, 0.026);
      } else {
        this.applyVoiceTarget(
          this.voiceSet.idle,
          idleWeight * (isHellcat ? 0.90 : 0.98) * evIdleScale,
          idleRate,
          now,
          isEv ? 0.065 : 0.024,
        );
      }

      const onWeights = computeMultiBandWeights(safeRpm, this.voiceSet.on);
      const isHellcatVoice = false;
      const isBmwCompVoice = this.profile === 'bmw_m2_competition_s55_i6';
      // Keep full, deep, non-tiny exhaust body even after releasing or tapping the pedal
      const baseLoadFloor = isBmwCompVoice ? 0.58 : isHellcatVoice ? 0.52 : 0.42;
      const loadSpan = isBmwCompVoice ? 0.56 : isHellcatVoice ? 0.50 : 0.76;
      const loadPresence =
        baseLoadFloor +
        this.smoothedLoad * loadSpan +
        (inGear && this.smoothedLoad > 0.08 ? 0.08 : 0) +
        (sportMode ? 0.04 : 0);
      const drivePresence =
        driveWeight *
        clampNumber(loadPresence, isBmwCompVoice ? 0.56 : isHellcatVoice ? 0.50 : 0.40, isHellcatVoice ? 1.08 : 1.24) *
        evDriveScale;

      for (let i = 0; i < this.voiceSet.on.length; i++) {
        const band = this.voiceSet.on[i];
        const w = onWeights[i];
        const bandGain = w > 1e-4 ? drivePresence * w : 0;
        const bandRate = isEv
          ? clampNumber(Math.pow(safeRpm / band.rpm, 0.85), 0.55, 1.65)
          : isHellcatVoice
            ? clampNumber(Math.pow(safeRpm / band.rpm, 0.80), 0.72, 1.24)
            : clampNumber(Math.pow(safeRpm / band.rpm, 0.88), 0.56, 1.48);
        this.applyVoiceTarget(band, bandGain, bandRate, now, voiceTau);
        if (w > 0.01) {
          debugBands.push({
            rpm: band.rpm,
            weight: Math.round(w * 1000) / 1000,
            rate: Math.round(bandRate * 1000) / 1000,
          });
        }
      }
    }

    // Twin-screw supercharger harmonic sheen fused seamlessly with the core V8 voice
    if (this.voiceSet.supercharger) {
      const scAgg = isEv ? 0 : this.getSuperchargerAggression();
      const atQuietIdle = isHellcat
        ? loadInput < 0.05 || this.smoothedLoad < 0.04 || rpmNorm < 0.16
        : loadInput < 0.04 || rpmNorm < 0.18;
      if (scAgg <= 0 || atQuietIdle) {
        this.applyVoiceTarget(this.voiceSet.supercharger, 0, isHellcat ? 0.72 : 1, now, isHellcat ? 0.045 : 0.022);
      } else {
        const pulleyPitchScale =
          0.96 + clampNumber((scAgg - 0.85) * 0.14, 0, 0.20);
        const scRate = clampNumber(
          (isHellcat ? 0.62 + rpmNorm * 0.56 : 0.62 + rpmNorm * 0.72) * pulleyPitchScale,
          0.58,
          1.32,
        );
        const boostRpm = clampNumber((rpmNorm - 0.16) / 0.84, 0, 1);
        const blowerLoad = clampNumber(
          this.smoothedLoad * (0.35 + 0.65 * loadInput),
          0,
          1,
        );
        const aggScale = 0.90 + (scAgg - 1.0) * 0.30;
        const scGain = clampNumber(
          Math.pow(boostRpm, isHellcat ? 1.05 : 0.86) *
            Math.pow(blowerLoad, 1.02) *
            (isHellcat ? 0.18 : 0.56) *
            aggScale *
            (sportMode ? 1.06 : 1.0),
          0,
          isHellcat ? 0.26 : 0.68,
        );
        this.applyVoiceTarget(this.voiceSet.supercharger, scGain, scRate, now, isHellcat ? 0.036 : 0.024);
      }
    }

    // Crisp ignition-cut dip on upshifts and rhythmic 2-step redline bounce (stronger with upgraded engine/exhaust)
    const nowMs = nowMsLive;
    const engineTierLim = engineTierLive;
    const isShiftCut = !isEv && nowMs < this.shiftCutUntilMs;
    const isLimiterChop = !isEv && atLimiter && loadInput > 0.72;
    const hasCustomExhaust =
      engineTierLim >= 1 ||
      this.tuningExhaustTier >= 1 ||
      this.tuningExhaustBurble ||
      this.tuningExhaustShot ||
      this.tuningEcuStage >= 2;
    const limiterHz = 7.6 + engineTierLim * 1.5;
    const limiterCycle = isLimiterChop ? (now * limiterHz) % 1 : 0;
    const limiterInCut = isLimiterChop && limiterCycle < (hasCustomExhaust ? 0.28 : 0.22);
    const hellcatLimGain = hasCustomExhaust ? Math.max(0.46, 0.62 - engineTierLim * 0.04) : 0.84;
    const fireDuckActiveMain = nowMs < this.fireDuckUntilMs;
    const targetCutGain = fireDuckActiveMain
      ? 0.30
      : isShiftCut
        ? 0.56
        : limiterInCut
          ? isHellcat
            ? hellcatLimGain
            : 0.42
          : 1.0;
    if (this.engineCutGain) {
      this.engineCutGain.gain.setTargetAtTime(
        targetCutGain,
        now,
        fireDuckActiveMain ? 0.005 : isLimiterChop ? (hasCustomExhaust ? 0.005 : 0.012) : 0.026,
      );
    }

    // Dynamic real-stem EQ & lowpass shaping: full-bodied growl on throttle and lift-off (never thin/tiny)
    let activeLpHz = 18000;
    const isBmwCompEq = this.profile === 'bmw_m2_competition_s55_i6';
    if (this.engineBarkPeak && !isEv && !isF1) {
      const baseEqDb =
        engineTierLive * 0.44 +
        this.tuningExhaustTier * 1.35 +
        (this.tuningEcuStage >= 2 ? 0.85 : 0) +
        (this.tuningExhaustBurble ? 0.75 : 0);
      const dynamicBarkDb =
        tState.onThrottleBark * 2.8 -
        tState.overrunAmount * (isBmwCompEq ? 0.35 : 1.1) +
        (inGear && this.smoothedLoad > 0.1 ? 0.6 : 0);
      this.engineBarkPeak.frequency.setTargetAtTime(
        isHellcat ? 700 + rpmNorm * 240 : isBmwCompEq ? 540 + rpmNorm * 520 : 680 + rpmNorm * 580,
        now,
        0.020,
      );
      this.engineBarkPeak.gain.setTargetAtTime(
        clampNumber(baseEqDb + dynamicBarkDb, -0.6, 6.8),
        now,
        loadInput > 0.08 ? 0.014 : 0.028,
      );
    }

    // Exterior vs closed-cabin acoustic filter: open full-bodied roar outside (never tiny/muffled), warm cabin inside
    if (this.engineLowpass) {
      const rawLpHz = isEv
        ? 5800 + rpmNorm * 5200
        : isF1
          ? 20000
          : isHellcat
            ? 4200 + rpmNorm * 5400 + this.smoothedLoad * 5600 + (sportMode ? 600 : 0)
            : isBmwCompEq
              ? 4600 + rpmNorm * 6400 + this.smoothedLoad * 6800 + (sportMode ? 750 : 0)
              : 2800 + rpmNorm * 5200 + this.smoothedLoad * 9200 + (sportMode ? 750 : 0);
      activeLpHz = outsideView || isF1
        ? Math.min(20000, rawLpHz)
        : clampNumber(rawLpHz * 0.42, 1650, 3800);
      this.engineLowpass.frequency.setTargetAtTime(
        activeLpHz,
        now,
        isEv ? 0.07 : loadInput > 0.08 ? 0.014 : 0.026,
      );
    }

    this.debugSnapshot = {
      ...this.debugSnapshot,
      profile: this.profile,
      ignition,
      throttle: Math.round(loadInput * 1000) / 1000,
      smoothedLoad: Math.round(this.smoothedLoad * 1000) / 1000,
      rpm: Math.round(safeRpm),
      speedKmh: Math.round(absSpeedKmh * 10) / 10,
      inGear,
      activeGearNum: gearNumber ?? this.debugSnapshot.activeGearNum,
      stemWeights: { idle: debugIdleWeight, bands: debugBands },
      lowpassHz: Math.round(activeLpHz),
      lastFlameEvent: this.flameEmitter.getLastEvent(),
      lastPopMs: Math.round(this.lastPopMs),
      timestampMs: Math.round(nowMsLive),
    };
  }

  /**
   * Real recorded exhaust shift crack / overrun pop (`pop.wav`) with natural pitch variation,
   * multi-crack burble when `EXHAUST BURBLE` or ECU/exhaust is equipped, and heavier lower-pitched
   * recorded crack when `EXHAUST SHOT` is equipped (zero synthetic oscillator thump).
   */
  public triggerShiftPop(
    intensity = 0.85,
    forceShotgun = false,
    cutEngine = true,
    flameKind?: FlameEventKind,
  ): boolean {
    if (this.isSilentProfile() || this.profile === 'polestar_4_ev') {
      return false;
    }
    if (!this.ctx || !this.eventsBus || this.muted || this.suspendedByVisibility) return false;
    const flameVolScale = Math.max(this.carVolScale, this.sfxVolScale);
    if (flameVolScale <= 0.01) return false;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const eventKind: FlameEventKind = flameKind ?? (cutEngine ? 'upshift' : 'overrun');
    const minGapMs =
      eventKind === 'overrun' || eventKind === 'downshift'
        ? 110
        : eventKind === 'limiter'
          ? 135
          : 190;
    if (nowMs - this.lastPopMs < minGapMs) return false;
    this.lastPopMs = nowMs;
    const isShotgun = forceShotgun || this.tuningExhaustShot;
    this.fireDuckUntilMs = Math.max(this.fireDuckUntilMs, nowMs + 36);
    if (cutEngine) {
      this.shiftCutUntilMs = nowMs + 60;
    } else if (eventKind === 'limiter') {
      this.shiftCutUntilMs = Math.max(this.shiftCutUntilMs, nowMs + 40);
    }

    if (this.smoothedLoad > 0.06 || this.prevIgnition === 'running' || this.garageEngineActive) {
      const pickShotBuf = (): AudioBuffer | null => {
        // Real single-bang recorded exhaust gunshot cracks (shot_2..6.wav, peaks -0.1 to -0.6 dB)
        const shots = CarAudioEngine.EXHAUST_FIRE_SHOT_URLS;
        for (let attempt = 0; attempt < shots.length; attempt++) {
          const url = shots[(this.popVariantIdx + attempt) % shots.length];
          const b = this.bufferCache.get(url);
          if (b) {
            this.popVariantIdx = (this.popVariantIdx + attempt + 1) % shots.length;
            return b;
          }
        }
        for (const url of shots) {
          void this.fetchAndDecode(url);
        }
        const pool = this.clips.pops;
        if (pool && pool.length > 0) {
          for (let attempt = 0; attempt < pool.length; attempt++) {
            const url = pool[(this.popVariantIdx + attempt) % pool.length];
            const b = url ? this.bufferCache.get(url) : null;
            if (b) {
              this.popVariantIdx = (this.popVariantIdx + attempt + 1) % pool.length;
              return b;
            }
          }
        }
        const direct = this.clips.pop ? (this.bufferCache.get(this.clips.pop) ?? null) : null;
        if (direct) return direct;
        const fallback = this.bufferCache.get(CarAudioEngine.BMW_BACKFIRE_POP_URL) ?? null;
        if (!fallback) {
          void this.fetchAndDecode(CarAudioEngine.BMW_BACKFIRE_POP_URL);
        }
        return fallback;
      };
      const firstPopBuf = pickShotBuf();
      const rpmNormPop = clampNumber(
        (this.debugSnapshot.rpm - this.idleRpm) / Math.max(1200, this.redlineRpm - this.idleRpm),
        0,
        1,
      );
      if (!firstPopBuf) {
        this.scheduleFlameBurstEvent(
          0,
          eventKind,
          clampNumber(intensity * (0.55 + rpmNormPop * 0.50), 0.28, 1.0),
          Math.round(68 + rpmNormPop * 58),
        );
        this.exhaustPopSeq = (this.exhaustPopSeq + 1) % 1_000_000;
        return false;
      }

      const exhaustMul =
        1 +
        this.tuningExhaustTier * 0.14 +
        (this.tuningEcuStage >= 2 ? 0.08 : 0) +
        (isShotgun ? 0.22 : 0);

      const fireSingleCrack = (delaySec: number, gainScale: number, rateBias = 0) => {
        const popDest = this.exhaustEventsBus ?? this.eventsBus;
        const crackBuf = delaySec === 0 ? firstPopBuf : (pickShotBuf() ?? firstPopBuf);
        if (!this.ctx || !popDest || !crackBuf) return;
        const t0 = this.ctx.currentTime + delaySec;

        const src = this.ctx.createBufferSource();
        src.buffer = crackBuf;
        // Deeper, heavier punch on V8 Hellcat / X6 M & shotgun; razor-sharp crack on BMW M2
        const profilePitch =
          this.profile === 'dodge_hellcat_v8'
            ? -0.07
            : this.profile === 'bmw_x6_m_competition_s63_v8'
              ? -0.05
              : 0.04;
        const rpmPitch = (rpmNormPop - 0.5) * 0.14;
        src.playbackRate.setValueAtTime(
          clampNumber(0.96 + profilePitch + rpmPitch + rateBias + (Math.random() - 0.5) * 0.12, 0.78, 1.24),
          t0,
        );

        const g = this.ctx.createGain();
        const rpmGainMul = 0.85 + rpmNormPop * 0.35;
        g.gain.setValueAtTime(
          clampNumber(intensity * 1.48 * rpmGainMul * exhaustMul * gainScale, 0.65, 2.05) * flameVolScale,
          t0,
        );

        src.connect(g);
        g.connect(popDest);
        src.onended = () => {
          try {
            src.disconnect();
            g.disconnect();
          } catch {
            // Ignore
          }
        };
        src.start(t0);

        const burstIntensity = clampNumber(intensity * gainScale * (0.70 + rpmNormPop * 0.40), 0.32, 1.0);
        const burstDecayMs = Math.round((isShotgun ? 95 : 74) + rpmNormPop * 66);
        this.emitExhaustCrack(delaySec, burstIntensity);
        this.scheduleFlameBurstEvent(delaySec, eventKind, burstIntensity, burstDecayMs);
      };

      fireSingleCrack(0, 1.0, isShotgun ? -0.06 : 0);
      if (isShotgun && rpmNormPop > 0.50) {
        // One cleanly spaced secondary bang — never an overlapping loop
        fireSingleCrack(0.175 + Math.random() * 0.035, 0.86, 0.05);
      }
      this.exhaustPopSeq = (this.exhaustPopSeq + 1) % 1_000_000;
      return true;
    }
    return false;
  }

  public triggerUpshiftBreath(durationMs = 95): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.shiftCutUntilMs = Math.max(this.shiftCutUntilMs, nowMs + clampNumber(durationMs, 45, 160));
  }

  private scheduleFlameBurstEvent(
    delaySec: number,
    kind: FlameEventKind,
    intensity: number,
    decayMs: number,
  ): void {
    const fire = () => {
      this.flameEmitter.emitBurst({
        kind,
        intensity,
        decayMs,
        rpm: this.debugSnapshot.rpm,
        speedKmh: this.debugSnapshot.speedKmh,
        gearLabel: this.debugSnapshot.gearLabel,
      });
    };
    if (delaySec <= 0.008) {
      fire();
      return;
    }
    const timer = setTimeout(() => {
      this.exhaustCrackTimers.delete(timer);
      if (!this.muted && !this.suspendedByVisibility) fire();
    }, Math.round(delaySec * 1000));
    this.exhaustCrackTimers.add(timer);
  }

  public onExhaustCrack(listener: (intensity: number) => void): () => void {
    this.exhaustCrackListeners.add(listener);
    return () => {
      this.exhaustCrackListeners.delete(listener);
    };
  }

  private emitExhaustCrack(delaySec: number, intensity: number): void {
    if (this.exhaustCrackListeners.size === 0) return;
    const fire = () => {
      for (const fn of this.exhaustCrackListeners) {
        fn(intensity);
      }
    };
    if (delaySec <= 0.008) {
      fire();
      return;
    }
    const timer = setTimeout(() => {
      this.exhaustCrackTimers.delete(timer);
      if (!this.muted && !this.suspendedByVisibility) fire();
    }, Math.round(delaySec * 1000));
    this.exhaustCrackTimers.add(timer);
  }

  public getExhaustPopSeq(): number {
    return this.exhaustPopSeq;
  }

  public triggerOverrunBurble(intensity = 0.85): boolean {
    if (this.isSilentProfile() || this.profile === 'polestar_4_ev') {
      return false;
    }
    if (!this.ctx || !this.eventsBus || this.muted || this.suspendedByVisibility) return false;
    const flameVolScale = Math.max(this.carVolScale, this.sfxVolScale);
    if (flameVolScale <= 0.01) return false;
    if (this.tuningExhaustShot) {
      return this.triggerShiftPop(Math.min(1, intensity + 0.12), true, false, 'overrun');
    }
    const resolveBurbleBuf = (): AudioBuffer | null => {
      const shots = CarAudioEngine.EXHAUST_FIRE_SHOT_URLS;
      for (let attempt = 0; attempt < shots.length; attempt++) {
        const url = shots[(this.popVariantIdx + attempt) % shots.length];
        const b = this.bufferCache.get(url);
        if (b) {
          this.popVariantIdx = (this.popVariantIdx + attempt + 1) % shots.length;
          return b;
        }
      }
      for (const url of shots) {
        void this.fetchAndDecode(url);
      }
      const pool = this.clips.pops;
      if (pool && pool.length > 0) {
        for (let attempt = 0; attempt < pool.length; attempt++) {
          const url = pool[(this.popVariantIdx + attempt) % pool.length];
          const b = url ? this.bufferCache.get(url) : null;
          if (b) {
            this.popVariantIdx = (this.popVariantIdx + attempt + 1) % pool.length;
            return b;
          }
        }
      }
      const direct = this.clips.pop ? (this.bufferCache.get(this.clips.pop) ?? null) : null;
      if (direct) return direct;
      const fallback = this.bufferCache.get(CarAudioEngine.BMW_BACKFIRE_POP_URL) ?? null;
      if (!fallback) {
        void this.fetchAndDecode(CarAudioEngine.BMW_BACKFIRE_POP_URL);
      }
      return fallback;
    };
    const firstBuf = resolveBurbleBuf();
    if (!firstBuf) return false;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastPopMs < 115) return false;
    this.lastPopMs = nowMs;
    this.fireDuckUntilMs = Math.max(this.fireDuckUntilMs, nowMs + 36);

    const rpmNormPop = clampNumber(
      (this.debugSnapshot.rpm - this.idleRpm) / Math.max(1200, this.redlineRpm - this.idleRpm),
      0,
      1,
    );
    const isBmwNative =
      this.profile === 'bmw_m2_competition_s55_i6' ||
      this.profile === 'bmw_x6_m_competition_s63_v8' ||
      this.profile === 'dodge_hellcat_v8';
    // Max 2 loud, well-spaced gunshot cracks on high-RPM lift-off (never a looping machine-gun)
    const cracks = rpmNormPop > 0.58 ? 2 : 1;
    let cursorSec = 0;
    for (let i = 0; i < cracks; i++) {
      const t0 = this.ctx.currentTime + cursorSec;
      const crackBuf = resolveBurbleBuf() ?? firstBuf;
      const src = this.ctx.createBufferSource();
      src.buffer = crackBuf;
      const profilePitch =
        this.profile === 'dodge_hellcat_v8'
          ? -0.07
          : this.profile === 'bmw_x6_m_competition_s63_v8'
            ? -0.05
            : 0.04;
      src.playbackRate.setValueAtTime(
        clampNumber(0.95 + profilePitch + rpmNormPop * 0.12 + (Math.random() - 0.5) * 0.12, 0.80, 1.22),
        t0,
      );

      const g = this.ctx.createGain();
      const falloff = Math.pow(0.84, i);
      const rpmGainMul = 0.84 + rpmNormPop * 0.34;
      g.gain.setValueAtTime(
        clampNumber(intensity * 1.44 * rpmGainMul * falloff, 0.62, 1.92) * flameVolScale,
        t0,
      );

      const popDest = this.exhaustEventsBus ?? this.eventsBus;
      if (!popDest) break;
      src.connect(g);
      g.connect(popDest);
      src.onended = () => {
        try {
          src.disconnect();
          g.disconnect();
        } catch {
          // Ignore
        }
      };
      src.start(t0);

      const burstIntensity = clampNumber(intensity * falloff * (0.68 + rpmNormPop * 0.38), 0.30, 1.0);
      const burstDecayMs = Math.round((isBmwNative ? 80 : 68) + rpmNormPop * 56);
      this.emitExhaustCrack(cursorSec, burstIntensity);
      this.scheduleFlameBurstEvent(cursorSec, 'overrun', burstIntensity, burstDecayMs);
      cursorSec += 0.185 + Math.random() * 0.055;
    }
    this.exhaustPopSeq = (this.exhaustPopSeq + 1) % 1_000_000;
    return true;
  }

  public triggerImpact(severity: number, weightKg = 1700): void {
    if (this.muted || this.sfxVolScale <= 0.01) return;
    const s = clamp(severity, 0.15, 1);
    const weightScale = clamp(weightKg / 1700, 0.8, 1.35);
    const vol = this.sfxVolScale * (0.48 + 0.56 * s);
    // Deep heavy chassis body slam
    this.playRealSfx(['/audio/sfx/thud_1.mp3'], Math.min(1, vol * 1.08), (0.72 + Math.random() * 0.08) / Math.sqrt(weightScale), {
      lowpassHz: 460 + s * 520,
      carBodySpatial: true,
    });
    // Mid-punch impact crack
    this.playRealSfx(['/audio/sfx/thud_1.mp3'], vol * 0.78, (0.98 + Math.random() * 0.10) / Math.sqrt(weightScale), {
      lowpassHz: 1900 + s * 1700,
      carBodySpatial: true,
    });
    // Crisp metallic crunch & secondary body rattle on moderate-to-heavy crashes
    if (s > 0.24) {
      this.playRealSfx(
        ['/audio/sfx/metal_hit_1.mp3', '/audio/sfx/metal_hit_2.mp3'],
        vol * (0.42 + s * 0.34),
        0.82 + Math.random() * 0.18,
        { carBodySpatial: true },
      );
    }
    if (s > 0.52) {
      window.setTimeout(() => {
        if (this.muted || this.sfxVolScale <= 0.01) return;
        this.playRealSfx(
          ['/audio/sfx/thud_1.mp3'],
          vol * 0.42,
          0.66 + Math.random() * 0.08,
          { lowpassHz: 380 + s * 220, carBodySpatial: true },
        );
      }, 95);
    }
  }

  /**
   * Real recorded metal/iron impact clips for knocking over street poles,
   * lamp posts, bollards, signs, and delayed asphalt clatter bounce.
   */
  public triggerIronImpact(
    severity: number,
    kind: 'pole' | 'bollard' | 'hydrant' | 'clang' = 'pole',
    weightKg = 1700,
  ): void {
    if (this.muted || this.sfxVolScale <= 0.01) return;
    const s = clamp(severity, 0.14, 1.0);
    const weightScale = clamp(weightKg / 1700, 0.82, 1.28);
    const baseRate = kind === 'bollard' ? 1.06 : kind === 'hydrant' ? 0.86 : kind === 'clang' ? 1.12 : 0.96;
    const rate = (baseRate + (Math.random() - 0.5) * 0.10) / Math.sqrt(weightScale);
    const vol = this.sfxVolScale * (kind === 'clang' ? 0.42 : 0.78) * (0.45 + 0.55 * s);
    this.playRealSfx(['/audio/sfx/metal_hit_1.mp3', '/audio/sfx/metal_hit_2.mp3'], vol, rate, {
      carBodySpatial: true,
    });
    if (kind !== 'clang') {
      this.playRealSfx(['/audio/sfx/thud_1.mp3'], vol * 0.65, 0.88 + Math.random() * 0.08, {
        lowpassHz: 950,
        carBodySpatial: true,
      });
    }
  }

  public triggerExplosion(weightKg = 1700): void {
    if (this.muted || this.sfxVolScale <= 0.01) return;
    const weightScale = clamp(weightKg / 1700, 0.85, 1.3);
    this.playRealSfx(['/audio/sfx/thud_1.mp3'], 0.95 * this.sfxVolScale, 0.62 / Math.sqrt(weightScale), {
      lowpassHz: 900,
      carBodySpatial: true,
    });
    this.playRealSfx(['/audio/sfx/metal_hit_2.mp3'], 0.7 * this.sfxVolScale, 0.72, {
      carBodySpatial: true,
    });
  }

  /**
   * Real recorded CC0 door latch/open and door slam close sounds (no fake synth beeps).
   */
  public triggerDoorSound(action: 'open' | 'close'): void {
    if (this.muted || this.sfxVolScale <= 0.01) return;
    const vol = this.sfxVolScale;
    if (action === 'open') {
      this.playRealSfx(
        ['/audio/sfx/door_open.mp3'],
        0.78 * vol,
        0.96 + Math.random() * 0.08,
        { carBodySpatial: true },
      );
      return;
    }
    this.playRealSfx(
      ['/audio/sfx/door_close_1.mp3', '/audio/sfx/door_close_2.mp3'],
      0.86 * vol,
      0.95 + Math.random() * 0.10,
      { carBodySpatial: true },
    );
  }

  /**
   * Real recorded CC0 human footsteps matched to road, sidewalk, grass, gravel, or water.
   */
  public triggerFootstep(
    surface: 'road' | 'sidewalk' | 'grass' | 'gravel' | 'water',
    running = false,
  ): void {
    if (this.muted || this.sfxVolScale <= 0.01) return;
    const vol = (running ? 0.82 : 0.56) * this.sfxVolScale;
    const rate = (running ? 1.05 : 0.95) + (Math.random() - 0.5) * 0.12;
    if (surface === 'water') {
      this.playRealSfx(
        ['/audio/sfx/footstep_wet_1.mp3', '/audio/sfx/footstep_wet_2.mp3'],
        vol * 0.95,
        rate,
      );
      return;
    }
    if (surface === 'grass') {
      this.playRealSfx(
        ['/audio/sfx/footstep_wet_1.mp3', '/audio/sfx/footstep_wet_2.mp3'],
        vol * 0.52,
        rate * 0.92,
        { lowpassHz: 1150 },
      );
      return;
    }
    this.playRealSfx(
      ['/audio/sfx/footstep_1.mp3', '/audio/sfx/footstep_2.mp3'],
      vol,
      surface === 'gravel' ? rate * 1.08 : rate,
    );
  }

  /**
   * Real recorded CC0 impact sounds for rubber cones, plastic barriers, and metal bollards/poles.
   */
  public triggerPropImpact(
    kind: 'cone' | 'barrier' | 'bollard' | 'pole' | 'hydrant' | 'clang',
    severity: number,
    weightKg = 1700,
  ): void {
    if (kind === 'bollard' || kind === 'pole' || kind === 'hydrant' || kind === 'clang') {
      this.triggerIronImpact(severity, kind, weightKg);
      return;
    }
    if (this.muted || this.sfxVolScale <= 0.01) return;
    const s = clamp(severity, 0.16, 1.0);
    const isBarrier = kind === 'barrier';
    const vol = this.sfxVolScale * (isBarrier ? 0.72 : 0.52) * (0.45 + 0.55 * s);
    this.playRealSfx(
      ['/audio/sfx/prop_hit_1.mp3', '/audio/sfx/prop_hit_2.mp3'],
      vol,
      (isBarrier ? 0.88 : 1.12) + (Math.random() - 0.5) * 0.10,
    );
  }

  /**
   * Real recorded heavy thud for suspension compression on curbs, speed bumps, and landings.
   */
  public triggerSuspensionThud(severity: number): void {
    if (this.muted || this.sfxVolScale <= 0.01) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastSuspensionThudMs < 110) return;
    this.lastSuspensionThudMs = nowMs;

    const s = clamp(severity, 0.14, 1.0);
    const vol = this.sfxVolScale * (0.42 + 0.56 * s);
    this.playRealSfx(['/audio/sfx/thud_1.mp3'], vol, 0.68 + s * 0.10, {
      lowpassHz: 380 + s * 260,
      carBodySpatial: true,
    });
  }

  /**
   * Real recorded metal scrape transient (throttled cleanly, zero synthetic noise crackle).
   */
  public triggerScrapeSparkSound(intensity: number): void {
    if (this.muted || this.sfxVolScale <= 0.01) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastScrapeSoundMs < 90) return;
    this.lastScrapeSoundMs = nowMs;

    const s = clamp(intensity, 0.15, 1.0);
    this.playRealSfx(
      ['/audio/sfx/metal_hit_1.mp3', '/audio/sfx/metal_hit_2.mp3'],
      0.34 * s * this.sfxVolScale,
      1.35 + Math.random() * 0.25,
      { highpassHz: 1400, carBodySpatial: true },
    );
  }

  public updateSpatialAudio(input: SpatialCarAudioInput | null): void {
    if (!this.ctx || !this.initialized) return;
    const now = this.ctx.currentTime;
    if (!input) {
      if (!this.spatialActive) return;
      this.spatialActive = false;
      this.carSpatialGain?.gain.setTargetAtTime(1.0, now, 0.035);
      this.carSpatialLowpass?.frequency.setTargetAtTime(20000, now, 0.035);
      this.carSpatialRearBassEq?.gain.setTargetAtTime(0, now, 0.035);
      this.carSpatialFrontPresenceEq?.gain.setTargetAtTime(0, now, 0.035);
      this.carStereoPanner?.pan.setTargetAtTime(0, now, 0.035);
      this.carReverbWetGain?.gain.setTargetAtTime(0, now, 0.04);
      this.superchargerSpatialGain?.gain.setTargetAtTime(1.0, now, 0.035);
      this.exhaustSpatialGain?.gain.setTargetAtTime(1.0, now, 0.035);
      this.exhaustSpatialLowpass?.frequency.setTargetAtTime(20000, now, 0.035);
      this.exhaustStereoPanner?.pan.setTargetAtTime(0, now, 0.035);
      this.carBodySpatialGain?.gain.setTargetAtTime(1.0, now, 0.035);
      this.carBodyStereoPanner?.pan.setTargetAtTime(0, now, 0.035);
      return;
    }

    this.spatialActive = true;
    const mix = computeSpatialCarAudio(input);
    const tau = 0.032;
    this.carSpatialGain?.gain.setTargetAtTime(mix.engineGain, now, tau);
    this.carSpatialLowpass?.frequency.setTargetAtTime(mix.airLowpassHz, now, tau);
    this.carSpatialRearBassEq?.gain.setTargetAtTime(mix.rearBassDb, now, tau);
    this.carSpatialFrontPresenceEq?.gain.setTargetAtTime(mix.frontPresenceDb, now, tau);
    this.carStereoPanner?.pan.setTargetAtTime(mix.enginePan, now, tau);
    this.carReverbFilter?.frequency.setTargetAtTime(mix.reverbCutoffHz, now, 0.045);
    this.carReverbWetGain?.gain.setTargetAtTime(mix.reverbWetGain, now, 0.045);
    this.superchargerSpatialGain?.gain.setTargetAtTime(mix.superchargerMul, now, tau);
    this.exhaustSpatialGain?.gain.setTargetAtTime(mix.exhaustPopGain, now, tau);
    this.exhaustSpatialLowpass?.frequency.setTargetAtTime(mix.exhaustLowpassHz, now, tau);
    this.exhaustStereoPanner?.pan.setTargetAtTime(mix.exhaustPan, now, tau);
    this.carBodySpatialGain?.gain.setTargetAtTime(mix.bodySfxGain, now, tau);
    this.carBodyStereoPanner?.pan.setTargetAtTime(mix.bodyPan, now, tau);
  }

  public isGarageEngineActive(): boolean {
    return this.garageEngineActive;
  }

  public startGarageEngineOnGesture(): boolean {
    this.garageEngineActive = true;
    this.mountRequested = true;
    this.resumeContextSync();
    this.updateSpatialAudio(null);

    void this.unlock().then(() => {
      if (!this.garageEngineActive || !this.ctx || !this.initialized) return;
      if (this.ctx.state !== 'running') return;
      this.updateSpatialAudio(null);
      this.mountLoopVoices();
      if (this.prevIgnition === 'off') {
        this.prevIgnition = 'running';
        this.beginStartupSequence();
      }
      this.updateGarageEngine({
        rpm: Math.max(760, this.idleRpm),
        throttle: 0.08,
        speedKmh: 0,
        dt: 0.016,
      });
    });
    if (!this.ctx || !this.initialized || this.ctx.state !== 'running') {
      return false;
    }
    this.mountLoopVoices();
    if (this.prevIgnition === 'off') {
      this.prevIgnition = 'running';
      this.beginStartupSequence();
    }
    return this.ctx.state === 'running';
  }

  public triggerEquipEngineVoice(): void {
    if (this.isSilentProfile()) {
      this.stopStartClip(true);
      this.silenceEngineLoopsOnly(0.015);
      this.startupComplete = true;
      this.pendingStartPlay = false;
      return;
    }
    this.garageEngineActive = true;
    this.mountRequested = true;
    this.startupComplete = true;
    this.pendingStartPlay = false;

    void this.unlock().then(() => {
      if (!this.ctx || !this.initialized) return;
      this.mountLoopVoices();
      this.prevIgnition = 'running';
    });
    if (this.ctx && this.initialized) {
      this.mountLoopVoices();
      this.prevIgnition = 'running';
    }
  }

  public updateGarageEngine(params: {
    rpm: number;
    throttle: number;
    speedKmh: number;
    slip?: number;
    brake?: boolean;
    atLimiter?: boolean;
    dt?: number;
  }): void {
    if (!this.garageEngineActive) return;
    this.updateSpatialAudio(null);
    this.update({
      ignition: 'running',
      rpm: params.rpm,
      throttle: params.throttle,
      speedKmh: params.speedKmh,
      slip: params.slip ?? 0,
      garageSoftMode: false,
      inGear: params.speedKmh > 1.2,
      gearNumber: params.speedKmh > 1.2 ? 1 : 0,
      sportMode: false,
      atLimiter: params.atLimiter ?? false,
      surface: 'road',
      brake: params.brake ?? false,
      dt: params.dt ?? 0.016,
    });
  }

  public playGarageArrivalSound(_durationSec = 2.85): boolean {
    this.garageEngineActive = true;
    this.mountRequested = true;
    if (!this.ctx || !this.initialized || this.ctx.state !== 'running') {
      return false;
    }

    this.mountLoopVoices();
    if (this.prevIgnition === 'off') {
      this.prevIgnition = 'running';
      this.startupComplete = true;
      this.pendingStartPlay = false;
      this.startSeqStartedAt = -1;
    }
    return true;
  }

  public cancelGarageArrivalSound(stopEngine = false): void {
    this.garageEngineActive = false;
    if (stopEngine && this.prevIgnition !== 'off') {
      this.stopStartClip(false);
      this.silenceAllVoices(0.04);
      this.prevIgnition = 'off';
    }
  }

  public dispose(): void {
    this.stopStartClip(true);
    this.stopBmwRunVoices(true);
    this.stopHellcatRunVoices(true);
    this.silenceAllVoices(0.01);
    this.disposeLoopVoices();
    try {
      this.tireSrc?.stop();
      this.tireSrc?.disconnect();
    } catch {
      // Ignore
    }
    try {
      this.tireLfo?.stop();
      this.tireLfo?.disconnect();
      this.tireLfoGain?.disconnect();
      this.tireScrubFilter?.disconnect();
      this.tireScrubGain?.disconnect();
      this.tireSquealFilter1?.disconnect();
      this.tireSquealFilter2?.disconnect();
      this.tireSquealGain?.disconnect();
      this.tireGain?.disconnect();
    } catch {
      // Ignore
    }
    try {
      this.gravelSrc?.stop();
      this.gravelSrc?.disconnect();
      this.gravelFilter?.disconnect();
      this.gravelGain?.disconnect();
    } catch {
      // Ignore
    }
    this.tireSrc = null;
    this.tireScrubFilter = null;
    this.tireScrubGain = null;
    this.tireSquealFilter1 = null;
    this.tireSquealFilter2 = null;
    this.tireSquealGain = null;
    this.tireLfo = null;
    this.tireLfoGain = null;
    this.tireGain = null;
    this.gravelSrc = null;
    this.gravelFilter = null;
    this.gravelGain = null;

    for (const n of this.mixerNodes) {
      try {
        n.disconnect();
      } catch {
        // Ignore
      }
    }
    this.mixerNodes = [];
    this.engineBus = null;
    this.engineCutGain = null;
    this.engineHighpass = null;
    this.engineLowShelf = null;
    this.engineBarkPeak = null;
    this.engineExhDrive = null;
    this.engineLowpass = null;
    this.engineOutGain = null;
    this.superchargerFilter = null;
    this.superchargerPresence = null;
    this.superchargerLowpass = null;
    this.superchargerBusGain = null;
    this.superchargerSpatialGain = null;
    this.carSpatialLowpass = null;
    this.carSpatialRearBassEq = null;
    this.carSpatialFrontPresenceEq = null;
    this.carSpatialGain = null;
    this.carStereoPanner = null;
    this.carReverbDelayA = null;
    this.carReverbDelayB = null;
    this.carReverbFeedbackA = null;
    this.carReverbFeedbackB = null;
    this.carReverbFilter = null;
    this.carReverbWetGain = null;
    this.exhaustEventsBus = null;
    this.exhaustSpatialLowpass = null;
    this.exhaustSpatialGain = null;
    this.exhaustStereoPanner = null;
    this.carBodySfxBus = null;
    this.carBodySpatialGain = null;
    this.carBodyStereoPanner = null;
    this.startGain = null;
    this.startHighpass = null;
    this.startPresenceEq = null;
    this.startHighShelf = null;
    this.bmwRunHighpass = null;
    this.bmwRunLowShelf = null;
    this.bmwRunPresenceEq = null;
    this.bmwRunHighShelf = null;
    this.bmwRunDrive = null;
    this.bmwRunLowpass = null;
    this.bmwRunCutGain = null;
    this.bmwRunGain = null;
    this.throttleController.reset();
    this.flameEmitter.reset();
    this.masterVolume = null;
    this.eventsBus = null;
    this.spatialActive = false;

    this.rawBytesCache.clear();
    this.pendingRawFetches.clear();
    this.bufferCache.clear();
    this.pendingFetches.clear();
    for (const timer of this.exhaustCrackTimers) {
      clearTimeout(timer);
    }
    this.exhaustCrackTimers.clear();
    this.exhaustCrackListeners.clear();

    try {
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close();
      }
    } catch {
      // Ignore
    }
    this.ctx = null;
    this.initialized = false;
  }
}

export const carAudioEngine = new CarAudioEngine();
