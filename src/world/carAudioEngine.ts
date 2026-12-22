import {
  clampNumber,
  computeMultiBandWeights,
  equalPowerCrossfade,
} from './carAudioMath';
import {
  computeSuperchargerAggression,
  DODGE_SUPERCHARGER_CLIP_URL,
  ENGINE_SOUND_PACKS,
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
  if (profile === 'dodge_demon_hemi_v8') {
    return {
      worklet: {
        ...BASE_WORKLET_TEMPLATE,
        seed: 0x6262,
        redlineRpm: 6500,
        firingOrder: [1, 8, 4, 3, 6, 5, 7, 2],
        bankBFirstCylinder: 2,
        bankB: { gain: 0.96, timingDeg: 2.5 },
        exhaust: {
          ...BASE_WORKLET_TEMPLATE.exhaust,
          headerA: { delayS: 0.0033, feedback: 0.25, lpHz: 3400 },
          headerB: { delayS: 0.0036, feedback: 0.25, lpHz: 3400 },
          main: { delayS: 0.0082, feedback: 0.24, lpHz: 1850 },
          flapOpenRpm: [2100, 3900],
          lowpass: { baseHz: 520, perRpmHz: 0.50, loadMin: 0.52, maxHz: 6200, q: 0.74 },
        },
        rasp: { ...BASE_WORKLET_TEMPLATE.rasp, startRpm: 3400, fullRpm: 6400, level: 0.19 },
        mech: { ...BASE_WORKLET_TEMPLATE.mech, orders: [4, 8, 12, 16] },
        turbo: null,
        supercharger: null,
      },
      mixer: {
        exhaust: 1.18,
        intake: 0.82,
        mech: 0.48,
        drive: 0.96,
        width: 0.92,
        bodyHz: 112,
        bodyGainDb: 2.6,
        lowShelf: { hz: 92, gainDb: 1.8 },
        highShelf: { hz: 3400, gainDb: 0.8 },
        lowpassHz: 11500,
        outputGain: 1.05,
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
  const k = 1 + driveAmount * 2.2;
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
  return `${profile}|${clips.start}|${clips.idle}|${onUrls}|${clips.supercharger ?? ''}`;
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
  private eventsBus: GainNode | null = null;
  private masterVolume: GainNode | null = null;
  private mixerNodes: AudioNode[] = [];

  // Active tuning state
  private tuningEngineId: EngineSwapId = 'stock';
  private tuningExhaustTier = 0;
  private tuningTurboTier = 0;
  private tuningEcuStage = 0;
  private tuningExhaustBurble = false;
  private tuningExhaustShot = false;

  // Active vehicle loop voices & one-shot start clip
  private voiceSet: ActiveLoopVoiceSet | null = null;
  private startSource: AudioBufferSourceNode | null = null;
  private startGain: GainNode | null = null;

  // Tire screech & ground surface rolling/gravel-stone noise layers (non-engine FX)
  private tireNoiseBuffer: AudioBuffer | null = null;
  private tireSrc: AudioBufferSourceNode | null = null;
  private tireScrubFilter: BiquadFilterNode | null = null;
  private tireScrubGain: GainNode | null = null;
  private tireSquealFilter1: BiquadFilterNode | null = null;
  private tireSquealFilter2: BiquadFilterNode | null = null;
  private tireSquealGain: GainNode | null = null;
  private tireLfo: OscillatorNode | null = null;
  private tireLfoGain: GainNode | null = null;
  private tireGain: GainNode | null = null;

  private gravelNoiseBuffer: AudioBuffer | null = null;
  private gravelSrc: AudioBufferSourceNode | null = null;
  private gravelFilter: BiquadFilterNode | null = null;
  private gravelGain: GainNode | null = null;

  private ambienceNoiseBuffer: AudioBuffer | null = null;
  private ambienceSrc: AudioBufferSourceNode | null = null;
  private ambienceFilter: BiquadFilterNode | null = null;
  private ambienceGain: GainNode | null = null;

  private profile: EngineSoundProfile = 'bmw_m2_cs_s58_i6';
  private clips: VehicleAudioClips = ENGINE_SOUND_PACKS.bmw_m2_cs_s58_i6.clips;
  private idleRpm = ENGINE_SOUND_PACKS.bmw_m2_cs_s58_i6.idleRpm;
  private redlineRpm = ENGINE_SOUND_PACKS.bmw_m2_cs_s58_i6.redlineRpm;
  private activeClipKey = buildClipKey(
    'bmw_m2_cs_s58_i6',
    ENGINE_SOUND_PACKS.bmw_m2_cs_s58_i6.clips,
  );
  private profileLoadSeq = 0;

  private prevIgnition: EngineIgnitionState = 'off';
  private smoothedLoad = 0;
  private shiftCutUntilMs = 0;
  private lastPopMs = 0;
  private lastScrapeSoundMs = 0;
  private lastSuspensionThudMs = 0;

  // Startup sequencing state (crisp starter crank+catch -> immediate steady idle)
  private startSeqStartedAt = -1;
  private pendingStartPlay = false;
  private pendingStartRequestedMs = 0;
  private startupComplete = false;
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
    }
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
    // User's pure 2015 Dodge recording plays clean with zero separate overlay clip fighting it
    if (this.profile === 'dodge_demon_hemi_v8') return null;
    if (this.clips.supercharger) return this.clips.supercharger;
    if (this.getSuperchargerAggression() > 0.25) return DODGE_SUPERCHARGER_CLIP_URL;
    return null;
  }

  private getActiveClipUrls(): string[] {
    const clipsSnapshot = this.clips;
    const urls = new Set<string>([clipsSnapshot.start, clipsSnapshot.idle]);
    for (const band of resolveOnBands(clipsSnapshot)) {
      urls.add(band.url);
    }
    if (clipsSnapshot.pop) urls.add(clipsSnapshot.pop);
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

    // Build mixer graph and tire/surface voices synchronously BEFORE awaiting resume()
    // so the very first tap (e.g. ignition key or gas pedal) never misses update() or startup!
    if (!this.initialized) {
      this.initialized = true;
      this.buildMixerGraph(this.ctx);
      this.tireNoiseBuffer = this.buildTireNoiseBuffer(this.ctx);
      this.gravelNoiseBuffer = this.buildGravelNoiseBuffer(this.ctx);
      this.ambienceNoiseBuffer = this.buildAmbienceNoiseBuffer(this.ctx);
      this.ensureTireVoice(this.ctx);
      this.applyExhaustToneProfile();
    }

    if (this.ctx.state === 'suspended' && !this.suspendedByVisibility) {
      await this.ctx.resume().catch(() => {});
    }

    await this.preloadActiveProfileBuffers(this.profileLoadSeq);
  }

  public isStartReady(): boolean {
    return Boolean(
      this.initialized &&
        this.ctx &&
        this.ctx.state === 'running' &&
        this.bufferCache.has(this.clips.start),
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
    if (!this.ctx) return;
    const clipsSnapshot = this.clips;
    const keySnapshot = this.activeClipKey;
    const urls = this.getActiveClipUrls();

    // Phase 1: Decode start + idle immediately so ignition crank & first catch never wait
    const bootUrls = new Set<string>([clipsSnapshot.start, clipsSnapshot.idle]);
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

    if (this.mountRequested || this.prevIgnition !== 'off' || this.garageEngineActive) {
      this.mountLoopVoices();
    }

    // Phase 2: Decode remaining RPM stems sequentially with micro-yields so tapping buttons never freezes or spikes RAM
    const remaining = urls.filter((u) => !bootUrls.has(u) && !this.bufferCache.has(u));
    for (let i = 0; i < remaining.length; i++) {
      if (seq !== this.profileLoadSeq || keySnapshot !== this.activeClipKey) {
        return;
      }
      await this.fetchAndDecode(remaining[i]);
      if (this.mountRequested || this.prevIgnition !== 'off' || this.garageEngineActive) {
        this.mountLoopVoices();
      }
      if (typeof window !== 'undefined') {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 24));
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

    superchargerFilter
      .connect(superchargerPresence)
      .connect(superchargerLowpass)
      .connect(superchargerBusGain)
      .connect(engineOutGain);

    engineBus
      .connect(engineCutGain)
      .connect(engineHighpass)
      .connect(engineLowShelf)
      .connect(engineBarkPeak)
      .connect(engineExhDrive)
      .connect(engineLowpass)
      .connect(engineOutGain);

    startGain.connect(engineOutGain);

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

    engineOutGain.connect(comp);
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
    this.startGain = startGain;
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
      startGain,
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
    const presenceScale = 1.26 + engineTier * 0.042 + effectiveExh * 0.055;
    return clamp(this.carVolScale * presenceScale, 0, 1.65);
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
      this.profile === 'dodge_demon_hemi_v8' ||
      this.tuningEngineId === 'v8_50_hemi' ||
      this.tuningEngineId === 'v8_40_biturbo' ||
      this.tuningEngineId === 'v12_60_twinturbo';
    const isExotic =
      this.profile === 'exotic_v10_supercar' ||
      this.tuningEngineId === 'v10_50_racing' ||
      this.tuningEngineId === 'v10_52_exotic';

    // Richer low-end punch & distinct mid-upper roar as player buys higher engine/exhaust upgrades
    const shelfHz = isMuscleOrBig ? 94 : 108 + engineAgg * 12;
    const shelfDb =
      engineTier * 0.28 +
      effectiveExh * 0.85 +
      (this.tuningEcuStage >= 1 ? 0.5 : 0) +
      (this.tuningExhaustShot ? 0.55 : 0);
    const barkHz = isMuscleOrBig ? 710 : isExotic ? 980 : 580 + engineAgg * 65;
    const barkDb =
      engineTier * 0.26 +
      effectiveExh * 0.82 +
      (this.tuningEcuStage >= 2 ? 0.55 : 0) +
      (this.tuningExhaustBurble ? 0.45 : 0);
    const barkQ = 0.72 + engineAgg * 0.16;
    const driveAmt = clamp(
      engineTier * 0.024 +
        effectiveExh * 0.075 +
        (this.tuningEcuStage >= 2 ? 0.05 : 0) +
        (this.tuningExhaustShot ? 0.06 : 0),
      0,
      0.38,
    );

    this.engineLowShelf.frequency.setTargetAtTime(shelfHz, now, 0.04);
    this.engineLowShelf.gain.setTargetAtTime(clamp(shelfDb, 0, 4.8), now, 0.04);
    this.engineBarkPeak.frequency.setTargetAtTime(barkHz, now, 0.04);
    this.engineBarkPeak.Q.setTargetAtTime(barkQ, now, 0.04);
    this.engineBarkPeak.gain.setTargetAtTime(clamp(barkDb, 0, 4.2), now, 0.04);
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
    this.superchargerFilter.frequency.setTargetAtTime(
      clamp(650 - extraAgg * 30, 580, 680),
      now,
      0.04,
    );
    this.superchargerPresence.frequency.setTargetAtTime(
      clamp(1100 + extraAgg * 160, 1050, 1320),
      now,
      0.04,
    );
    this.superchargerPresence.gain.setTargetAtTime(
      clamp(1.8 + extraAgg * 2.0, 1.5, 4.2),
      now,
      0.04,
    );
    this.superchargerLowpass.frequency.setTargetAtTime(
      clamp(2250 + extraAgg * 340, 2100, 2700),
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

  private buildAmbienceNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Warm pink/brown outdoor air & distant urban murmur bed
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.996 * b0 + white * 0.055;
      b1 = 0.985 * b1 + white * 0.075;
      b2 = 0.92 * b2 + white * 0.095;
      const breeze = 0.72 + 0.28 * Math.sin((i / ctx.sampleRate) * Math.PI * 2 * 0.33);
      data[i] = clampNumber((b0 * 0.55 + b1 * 0.3 + b2 * 0.15) * breeze * 1.4, -1, 1);
    }
    const fade = 1536;
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * t + data[len - fade + i] * (1 - t);
    }
    return buf;
  }

  private ensureTireVoice(ctx: AudioContext): void {
    if (!this.eventsBus) return;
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

      tireGain.connect(this.eventsBus);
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
      gravelGain.connect(this.eventsBus);
      gravelSrc.start(now);

      this.gravelSrc = gravelSrc;
      this.gravelFilter = gravelFilter;
      this.gravelGain = gravelGain;
    }

    if (!this.ambienceSrc && this.ambienceNoiseBuffer && this.masterVolume) {
      const ambienceFilter = ctx.createBiquadFilter();
      ambienceFilter.type = 'lowpass';
      ambienceFilter.frequency.setValueAtTime(720, now);
      ambienceFilter.Q.setValueAtTime(0.65, now);

      const ambienceGain = ctx.createGain();
      ambienceGain.gain.setValueAtTime(0, now);

      const ambienceSrc = ctx.createBufferSource();
      ambienceSrc.buffer = this.ambienceNoiseBuffer;
      ambienceSrc.loop = true;
      ambienceSrc.connect(ambienceFilter);
      ambienceFilter.connect(ambienceGain);
      ambienceGain.connect(this.masterVolume);
      ambienceSrc.start(now);

      this.ambienceSrc = ambienceSrc;
      this.ambienceFilter = ambienceFilter;
      this.ambienceGain = ambienceGain;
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
    const onBands = resolveOnBands(this.clips);
    const idleRpm = this.clips.stemRpms?.idle ?? this.idleRpm;
    const scUrl = this.getSuperchargerClipUrl();

    // Only tear down voices when switching to a different vehicle sound pack
    if (this.voiceSet && this.voiceSet.clipKey !== this.activeClipKey) {
      this.disposeLoopVoices();
    }

    if (this.voiceSet && this.voiceSet.clipKey === this.activeClipKey) {
      if (!this.voiceSet.idle && this.clips.idle) {
        this.voiceSet.idle = this.createLoopVoice(this.clips.idle, idleRpm, 0);
      }
      onBands.forEach((band, idx) => {
        if (!this.voiceSet) return;
        const alreadyMounted = this.voiceSet.on.some((v) => v.url === band.url && v.rpm === band.rpm);
        if (!alreadyMounted) {
          const voice = this.createLoopVoice(band.url, band.rpm, (0.17 + idx * 0.13) % 1);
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

    const idle = this.createLoopVoice(this.clips.idle, idleRpm, 0);
    const on: LoopVoice[] = [];
    onBands.forEach((band, idx) => {
      const voice = this.createLoopVoice(band.url, band.rpm, (0.17 + idx * 0.13) % 1);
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
    const buf = this.bufferCache.get(this.clips.start);
    if (!buf) return;

    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const elapsedSec = Math.max(0, (nowPerf - this.pendingStartRequestedMs) / 1000);
    if (elapsedSec > 1.6) {
      this.pendingStartPlay = false;
      this.startupComplete = true;
      return;
    }

    const offset = clampNumber(elapsedSec, 0, Math.max(0, buf.duration - 0.35));
    this.playStartBuffer(buf, offset);
    this.pendingStartPlay = false;
  }

  private playStartBuffer(buf: AudioBuffer, offsetSec = 0): void {
    if (!this.ctx || !this.startGain) return;
    this.stopStartClip(true);

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = false;
    src.connect(this.startGain);

    this.startGain.gain.cancelScheduledValues(now);
    const startLevel = this.profile === 'polestar_4_ev' ? 0.55 : 1.0;
    this.startGain.gain.setValueAtTime(startLevel, now);

    const safeOffset = clampNumber(offsetSec, 0, Math.max(0, buf.duration - 0.05));
    const remainingSec = Math.max(0.05, buf.duration - safeOffset);
    if (remainingSec > 0.16) {
      const fadeAt = now + remainingSec - 0.12;
      this.startGain.gain.setValueAtTime(startLevel, fadeAt);
      this.startGain.gain.linearRampToValueAtTime(0, fadeAt + 0.11);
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
    this.startupComplete = false;
    this.smoothedLoad = 0;
    this.silenceAllVoices(0.015);

    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.pendingStartRequestedMs = nowPerf;
    const startBuf = this.bufferCache.get(this.clips.start);
    if (startBuf) {
      this.pendingStartPlay = false;
      this.playStartBuffer(startBuf, 0);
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
    if (this.ambienceGain) {
      this.ambienceGain.gain.setTargetAtTime(0, now, 0.03);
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
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (
      this.ctx.state === 'suspended' &&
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
    const resolvedClips = clips ?? ENGINE_SOUND_PACKS[profile].clips;
    const nextKey = buildClipKey(profile, resolvedClips);
    const changed = nextKey !== this.activeClipKey || this.profile !== profile;

    this.profile = profile;
    this.clips = resolvedClips;
    const packMeta = ENGINE_SOUND_PACKS[profile];
    this.idleRpm = rpmRange?.idleRpm ?? packMeta.idleRpm;
    this.redlineRpm = rpmRange?.redlineRpm ?? packMeta.redlineRpm;

    if (changed) {
      this.activeClipKey = nextKey;
      this.profileLoadSeq += 1;
      this.stopStartClip(true);
      this.prefetchRawStemsForActiveProfile();
      if (this.ctx) {
        // Mount immediately if stems are already cached; otherwise keep smoothly crossfading until decode finishes
        if (this.bufferCache.has(resolvedClips.idle)) {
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
    sportMode?: boolean;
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
      sportMode = false,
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

    // Outside open-world air/urban bed & speed-wind contrast (open outside / doors open vs closed cabin)
    const ambScale = typeof ambienceVol === 'number' ? clamp(ambienceVol, 0, 1) : this.ambienceVolScale;
    if (this.ambienceGain && this.ambienceFilter) {
      const speedWind = clamp(Math.abs(speedKmh) / 140, 0, 1);
      const envGain = outsideView
        ? (0.042 + speedWind * 0.095) * ambScale
        : (0.010 + speedWind * 0.025) * ambScale;
      const envHz = outsideView ? 580 + speedWind * 980 : 240 + speedWind * 220;
      this.ambienceGain.gain.setTargetAtTime(this.muted ? 0 : envGain, now, 0.08);
      this.ambienceFilter.frequency.setTargetAtTime(envHz, now, 0.08);
    }

    // Ground rolling, grass rustle, tire screech, and stone/gravel crunch always run in real time,
    // even when engine ignition is OFF and the car coasts or slides!
    this.updateSurfaceAndTireAudio(now, speedKmh, slip, surface, brake, airborne);

    if (ignition === 'off') {
      if (this.prevIgnition !== 'off') {
        this.stopStartClip(false);
        this.silenceEngineLoopsOnly(0.045);
      }
      this.prevIgnition = 'off';
      this.pendingStartPlay = false;
      this.startupComplete = false;
      this.smoothedLoad = 0;
      return;
    }

    this.mountRequested = true;
    this.mountLoopVoices();

    const isEv = this.profile === 'polestar_4_ev';
    const isDodgeDemon = this.profile === 'dodge_demon_hemi_v8';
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
      // Let start.wav's real crank & catch phase play cleanly before softly pre-warming built-in idle
      const crankElapsed =
        this.startSeqStartedAt >= 0 ? Math.max(0, now - this.startSeqStartedAt) : 0;
      const preWarmStart = isDodgeDemon ? 1.20 : 0.36;
      if (this.startSource && crankElapsed < preWarmStart) {
        this.silenceEngineLoopsOnly(0.012);
      } else if (this.voiceSet?.idle) {
        const preWarm = clampNumber((crankElapsed - preWarmStart) / 0.24, 0, 1);
        this.applyVoiceTarget(this.voiceSet.idle, preWarm * (isDodgeDemon ? 0.96 : 0.62), isDodgeDemon ? 1.0 : 0.96, now, 0.03);
      }
      return;
    }

    // Running state
    if (this.prevIgnition === 'off') {
      this.startupComplete = true;
    }
    this.prevIgnition = 'running';

    const loadInput = clampNumber(throttle, 0, 1);
    const elapsedStart =
      this.startSeqStartedAt >= 0 ? Math.max(0, now - this.startSeqStartedAt) : 10;

    // Seamless startup handoff: pressing gas immediately fires live RPM revving
    if (!this.startupComplete) {
      const earlyHandoff = isEv ? absSpeedKmh > 1.2 : loadInput >= 0.03;
      const handoffSec = isDodgeDemon ? 1.48 : isEv ? 0.65 : 0.78;
      if (
        earlyHandoff ||
        elapsedStart >= handoffSec ||
        (!this.startSource && !this.pendingStartPlay)
      ) {
        this.startupComplete = true;
        if (earlyHandoff && this.startGain) {
          this.startGain.gain.setTargetAtTime(0, now, isEv ? 0.09 : 0.045);
        }
      } else {
        const fadeStart = isDodgeDemon ? 1.20 : 0.24;
        const fadeDur = isDodgeDemon ? 0.28 : 0.54;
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
          } else if (isDodgeDemon) {
            this.applyVoiceTarget(
              this.voiceSet.idle,
              idleFade * 1.0,
              1.0,
              now,
              0.035,
            );
          } else {
            this.applyVoiceTarget(
              this.voiceSet.idle,
              Math.max(0.34, idleFade) * 0.98,
              1.0,
              now,
              0.032,
            );
          }
          for (const v of this.voiceSet.on) {
            this.applyVoiceTarget(v, 0, 1, now);
          }
          this.applyVoiceTarget(this.voiceSet.supercharger, 0, 1, now);
        }
        if (this.engineLowpass) {
          const startupLp = outsideView ? (isEv ? 5200 : 12500) : 2600;
          this.engineLowpass.frequency.setTargetAtTime(startupLp, now, 0.06);
        }
        return;
      }
    }

    if (!this.voiceSet) return;

    const safeDt = clampNumber(dt, 0.004, 0.05);
    const baseIdle = Math.max(500, this.idleRpm);
    const safeRpm = clampNumber(rpm, baseIdle * 0.94, this.redlineRpm + 250);
    // Snap upward load response immediately when pressing gas so the engine fires at once
    const loadRate = isEv ? 6.0 : loadInput > this.smoothedLoad ? 28.0 : 16.5;
    this.smoothedLoad +=
      (loadInput - this.smoothedLoad) * (1 - Math.exp(-loadRate * safeDt));

    const rpmNorm = clampNumber(
      (safeRpm - baseIdle * 0.96) / Math.max(1200, this.redlineRpm - baseIdle),
      0,
      1,
    );
    const evIdleScale = isEv
      ? 0.10 + clampNumber((absSpeedKmh - 0.8) / 14, 0, 1) * 0.70
      : 1.0;
    const evDriveScale = isEv
      ? clampNumber((absSpeedKmh - 0.5) / 10, 0, 1) * 0.85
      : 1.0;
    const voiceTau = isEv ? 0.055 : 0.018;

    // Multi-band real engine sweep across all recorded RPM stems
    if (this.voiceSet.on.length === 0) {
      this.applyVoiceTarget(this.voiceSet.idle, 1.0 * evIdleScale, 1.0, now, 0.032);
    } else {
      const firstBandRpm = this.voiceSet.on[0].rpm || 1600;
      const [driveWeight, idleWeight] = equalPowerCrossfade(
        safeRpm,
        baseIdle + 140,
        Math.max(baseIdle + 620, firstBandRpm - 140),
      );
      const idleRate = isEv
        ? 1.0
        : clampNumber(1.0 + Math.max(0, (safeRpm - baseIdle) / baseIdle) * 0.24, 1.0, 1.18);
      this.applyVoiceTarget(
        this.voiceSet.idle,
        idleWeight * 0.98 * evIdleScale,
        idleRate,
        now,
        isEv ? 0.065 : 0.028,
      );

      const onWeights = computeMultiBandWeights(safeRpm, this.voiceSet.on);
      const loadPresence =
        0.44 +
        this.smoothedLoad * 0.68 +
        (inGear ? 0.04 : 0) +
        (sportMode ? 0.05 : 0);
      const drivePresence = driveWeight * clampNumber(loadPresence, 0.42, 1.18) * evDriveScale;

      for (let i = 0; i < this.voiceSet.on.length; i++) {
        const band = this.voiceSet.on[i];
        const w = onWeights[i];
        const bandGain = w > 1e-4 ? drivePresence * w : 0;
        const bandRate = isEv
          ? clampNumber(Math.pow(safeRpm / band.rpm, 0.85), 0.55, 1.65)
          : clampNumber(Math.pow(safeRpm / band.rpm, 0.88), 0.56, 1.48);
        this.applyVoiceTarget(band, bandGain, bandRate, now, voiceTau);
      }
    }

    // Twin-screw supercharger whine on equipped vehicles
    if (this.voiceSet.supercharger) {
      const scAgg = isEv ? 0 : this.getSuperchargerAggression();
      const atQuietIdle = loadInput < 0.05 || rpmNorm < 0.18;
      if (scAgg <= 0 || atQuietIdle) {
        this.applyVoiceTarget(this.voiceSet.supercharger, 0, 1, now, 0.022);
      } else {
        const pulleyPitchScale =
          0.96 + clampNumber((scAgg - 0.85) * 0.16, 0, 0.24);
        const scRate = clampNumber((0.62 + rpmNorm * 0.72) * pulleyPitchScale, 0.56, 1.42);
        const boostRpm = clampNumber((rpmNorm - 0.14) / 0.86, 0, 1);
        const blowerLoad = clampNumber(
          this.smoothedLoad * (0.35 + 0.65 * loadInput),
          0,
          1,
        );
        const aggScale = 0.94 + (scAgg - 1.0) * 0.48;
        const scGain = clampNumber(
          Math.pow(boostRpm, 0.86) *
            Math.pow(blowerLoad, 1.02) *
            0.66 *
            aggScale *
            (sportMode ? 1.08 : 1.0),
          0,
          0.85,
        );
        this.applyVoiceTarget(this.voiceSet.supercharger, scGain, scRate, now, 0.024);
      }
    }

    // Brief smooth ignition-cut dip strictly on actual upshifts
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const isShiftCut = !isEv && nowMs < this.shiftCutUntilMs;
    const targetCutGain = isShiftCut ? 0.58 : 1.0;
    if (this.engineCutGain) {
      this.engineCutGain.gain.setTargetAtTime(targetCutGain, now, 0.012);
    }

    // Exterior vs closed-cabin acoustic filter: full open exhaust roar outside, warm insulated tone inside closed cockpit
    if (this.engineLowpass) {
      const rawLpHz = isEv
        ? 5800 + rpmNorm * 5200
        : isDodgeDemon
          ? 2900 + rpmNorm * 5800 + this.smoothedLoad * 9200 + (sportMode ? 850 : 0)
          : 2950 + rpmNorm * 5800 + this.smoothedLoad * 8800 + (sportMode ? 750 : 0);
      const lpHz = outsideView
        ? Math.min(18500, rawLpHz)
        : clampNumber(rawLpHz * 0.38, 1450, 3400);
      this.engineLowpass.frequency.setTargetAtTime(lpHz, now, isEv ? 0.07 : 0.032);
    }
  }

  /**
   * Real recorded exhaust shift crack / overrun pop (`pop.wav`) with natural pitch variation,
   * multi-crack burble when `EXHAUST BURBLE` or ECU/exhaust is equipped, and heavier lower-pitched
   * recorded crack when `EXHAUST SHOT` is equipped (zero synthetic oscillator thump).
   */
  public triggerShiftPop(intensity = 0.85, forceShotgun = false, cutEngine = true): boolean {
    if (this.profile === 'polestar_4_ev') return false;
    if (!this.ctx || !this.eventsBus || this.muted || this.suspendedByVisibility) return false;
    if (this.sfxVolScale <= 0.01) return false;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastPopMs < 115) return false;
    this.lastPopMs = nowMs;
    if (cutEngine) {
      this.shiftCutUntilMs = nowMs + 52;
    }

    if (this.smoothedLoad > 0.10 || this.prevIgnition === 'running' || this.garageEngineActive) {
      const popBuf = this.clips.pop ? this.bufferCache.get(this.clips.pop) : null;
      if (!popBuf) return false;

      const isShotgun = forceShotgun || this.tuningExhaustShot;
      const isBurble = this.tuningExhaustBurble || this.tuningExhaustTier >= 1 || this.tuningEcuStage >= 2;
      const exhaustMul =
        1 +
        this.tuningExhaustTier * 0.16 +
        (this.tuningEcuStage >= 2 ? 0.10 : 0) +
        (isShotgun ? 0.22 : 0);

      const fireSingleCrack = (delaySec: number, gainScale: number, rateBias = 0) => {
        if (!this.ctx || !this.eventsBus) return;
        const t0 = this.ctx.currentTime + delaySec;
        const src = this.ctx.createBufferSource();
        src.buffer = popBuf;
        src.playbackRate.setValueAtTime(
          clampNumber(0.86 + rateBias + Math.random() * 0.22, 0.65, 1.25),
          t0,
        );

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(
          clampNumber(intensity * 0.78 * exhaustMul * gainScale, 0.18, 1.18) * this.sfxVolScale,
          t0,
        );

        src.connect(g);
        g.connect(this.eventsBus);
        src.onended = () => {
          try {
            src.disconnect();
            g.disconnect();
          } catch {
            // Ignore
          }
        };
        src.start(t0);
      };

      fireSingleCrack(0, 1.0, isShotgun ? -0.14 : 0);
      if (isShotgun) {
        fireSingleCrack(0.068 + Math.random() * 0.03, 0.86, -0.10);
        fireSingleCrack(0.165 + Math.random() * 0.04, 0.62, -0.02);
      } else if (isBurble) {
        fireSingleCrack(0.075 + Math.random() * 0.035, 0.70, 0.04);
        if (this.tuningExhaustTier >= 2 || this.tuningExhaustBurble) {
          fireSingleCrack(0.155 + Math.random() * 0.045, 0.54, 0.06);
          fireSingleCrack(0.24 + Math.random() * 0.05, 0.40, 0.02);
        }
      }
      return true;
    }
    return false;
  }

  public triggerOverrunBurble(intensity = 0.85): boolean {
    if (this.profile === 'polestar_4_ev') return false;
    if (!this.ctx || !this.eventsBus || this.muted || this.suspendedByVisibility) return false;
    if (this.sfxVolScale <= 0.01) return false;
    if (this.tuningExhaustShot) {
      return this.triggerShiftPop(Math.min(1, intensity + 0.12), true, false);
    }
    const popBuf = this.clips.pop ? this.bufferCache.get(this.clips.pop) : null;
    if (!popBuf) return false;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastPopMs < 140) return false;
    this.lastPopMs = nowMs;

    const cracks = this.tuningExhaustBurble ? 5 : this.tuningExhaustTier >= 2 ? 4 : 2;
    let cursorSec = 0;
    for (let i = 0; i < cracks; i++) {
      const t0 = this.ctx.currentTime + cursorSec;
      const src = this.ctx.createBufferSource();
      src.buffer = popBuf;
      src.playbackRate.setValueAtTime(0.84 + Math.random() * 0.28, t0);

      const g = this.ctx.createGain();
      const falloff = Math.pow(0.78, i);
      g.gain.setValueAtTime(
        clampNumber(intensity * 0.72 * falloff, 0.18, 0.95) * this.sfxVolScale,
        t0,
      );

      src.connect(g);
      g.connect(this.eventsBus);
      src.onended = () => {
        try {
          src.disconnect();
          g.disconnect();
        } catch {
          // Ignore
        }
      };
      src.start(t0);
      cursorSec += 0.068 + Math.random() * 0.048;
    }
    return true;
  }

  public triggerImpact(severity: number, weightKg = 1700): void {
    if (!this.ctx || !this.eventsBus || this.muted || this.sfxVolScale <= 0.01) return;
    const s = clamp(severity, 0.15, 1);
    const weightScale = clamp(weightKg / 1700, 0.75, 1.35);
    const now = this.ctx.currentTime;

    const dur = 0.34;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.exp(-i / (len * 0.22));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime((420 + s * 620) / Math.sqrt(weightScale), now);
    filter.Q.setValueAtTime(0.85, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.66 * s * this.sfxVolScale, now);
    noiseSrc.connect(filter);
    filter.connect(g);
    g.connect(this.eventsBus);
    noiseSrc.start(now);

    // Metallic sheet-metal crunch harmonic ring
    const metal = this.ctx.createOscillator();
    metal.type = 'triangle';
    metal.frequency.setValueAtTime((240 + s * 180) / Math.sqrt(weightScale), now);
    metal.frequency.exponentialRampToValueAtTime(88, now + 0.14);
    const metalG = this.ctx.createGain();
    metalG.gain.setValueAtTime(0.24 * s * this.sfxVolScale, now);
    metalG.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    metal.connect(metalG);
    metalG.connect(this.eventsBus);
    metal.start(now);
    metal.stop(now + 0.18);

    // Weight-scaled low-frequency body thud
    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime((108 + s * 32) / Math.sqrt(weightScale), now);
    thud.frequency.exponentialRampToValueAtTime(28, now + 0.21);
    const thudG = this.ctx.createGain();
    thudG.gain.setValueAtTime(0.56 * s * this.sfxVolScale, now);
    thudG.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);
    thud.connect(thudG);
    thudG.connect(this.eventsBus);
    thud.start(now);
    thud.stop(now + 0.24);

    noiseSrc.onended = () => {
      try {
        noiseSrc.disconnect();
        filter.disconnect();
        g.disconnect();
        metal.disconnect();
        metalG.disconnect();
        thud.disconnect();
        thudG.disconnect();
      } catch {
        // Ignore
      }
    };
  }

  /**
   * Authentic metallic iron/steel clang synthesizer for knocking over street poles,
   * lamp posts, bollards, signs, and delayed asphalt clatter bounce.
   */
  public triggerIronImpact(
    severity: number,
    kind: 'pole' | 'bollard' | 'hydrant' | 'clang' = 'pole',
    weightKg = 1700,
  ): void {
    if (!this.ctx || !this.eventsBus || this.muted || this.sfxVolScale <= 0.01) return;
    const s = clamp(severity, 0.14, 1.0);
    const now = this.ctx.currentTime;
    const vol = this.sfxVolScale * (kind === 'clang' ? 0.34 : 0.56) * (0.45 + 0.55 * s);
    const weightScale = clamp(weightKg / 1700, 0.8, 1.3);

    // Inharmonic hollow iron/steel pipe partials (authentic metallic ringing!)
    const baseFreqs =
      kind === 'bollard'
        ? [368, 795, 1420, 2240, 3380]
        : kind === 'hydrant'
          ? [232, 514, 965, 1580, 2410]
          : kind === 'clang'
            ? [312, 684, 1290, 2080, 3190]
            : [274, 598, 1126, 1790, 2760];
    const decaySec = kind === 'clang' ? 0.42 : kind === 'bollard' ? 0.58 : 0.82;
    const jitter = 0.94 + Math.random() * 0.12;

    const partials: OscillatorNode[] = [];
    const gains: GainNode[] = [];
    baseFreqs.forEach((f, idx) => {
      if (!this.ctx || !this.eventsBus) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      const pitch = f * jitter;
      osc.frequency.setValueAtTime(pitch, now);
      // Slight pitch bend downward as the hollow steel pole vibrates/bends on impact
      osc.frequency.exponentialRampToValueAtTime(pitch * (kind === 'clang' ? 0.985 : 0.955), now + decaySec);

      const g = this.ctx.createGain();
      const partialAmp = vol * (0.42 / (1 + idx * 0.55));
      g.gain.setValueAtTime(partialAmp, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + decaySec * (1 - idx * 0.11));

      osc.connect(g);
      g.connect(this.eventsBus);
      osc.start(now);
      osc.stop(now + decaySec + 0.04);
      partials.push(osc);
      gains.push(g);
    });

    // Crisp metal-on-bumper bolt-snap & scrape transient
    const dur = kind === 'clang' ? 0.11 : 0.18;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.exp(-i / (len * 0.18));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = buf;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(kind === 'clang' ? 1850 : 1240, now);
    hp.Q.setValueAtTime(1.6, now);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(vol * (kind === 'clang' ? 0.45 : 0.72), now);
    nSrc.connect(hp);
    hp.connect(nGain);
    nGain.connect(this.eventsBus);
    nSrc.start(now);

    // Base bolt-shear thud (heavier for primary pole impact, lighter for bounce)
    if (kind !== 'clang') {
      const thud = this.ctx.createOscillator();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(125 / Math.sqrt(weightScale), now);
      thud.frequency.exponentialRampToValueAtTime(34, now + 0.15);
      const tGain = this.ctx.createGain();
      tGain.gain.setValueAtTime(vol * 0.75, now);
      tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
      thud.connect(tGain);
      tGain.connect(this.eventsBus);
      thud.start(now);
      thud.stop(now + 0.18);
    }

    nSrc.onended = () => {
      try {
        nSrc.disconnect();
        hp.disconnect();
        nGain.disconnect();
        for (const o of partials) o.disconnect();
        for (const gn of gains) gn.disconnect();
      } catch {
        // Ignore
      }
    };
  }

  public triggerExplosion(weightKg = 1700): void {
    if (!this.ctx || !this.eventsBus || this.muted || this.sfxVolScale <= 0.01) return;
    const now = this.ctx.currentTime;
    const weightScale = clamp(weightKg / 1700, 0.8, 1.35);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115 / Math.sqrt(weightScale), now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.65);

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.85 * this.sfxVolScale, now);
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
    nGain.gain.setValueAtTime(0.7 * this.sfxVolScale, now);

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

  /**
   * Realistic mechanical car door open latch & heavy steel cushioned slam close.
   */
  public triggerDoorSound(action: 'open' | 'close'): void {
    if (!this.ctx || !this.eventsBus || this.muted || this.sfxVolScale <= 0.01) return;
    const now = this.ctx.currentTime;
    const vol = this.sfxVolScale;

    if (action === 'open') {
      // Crisp handle spring & metallic striker unlatch click + seal pop
      const click = this.ctx.createOscillator();
      click.type = 'triangle';
      click.frequency.setValueAtTime(1650 + Math.random() * 140, now);
      click.frequency.exponentialRampToValueAtTime(420, now + 0.045);
      const clickG = this.ctx.createGain();
      clickG.gain.setValueAtTime(0.32 * vol, now);
      clickG.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      click.connect(clickG);
      clickG.connect(this.eventsBus);
      click.start(now);
      click.stop(now + 0.06);

      const seal = this.ctx.createOscillator();
      seal.type = 'sine';
      seal.frequency.setValueAtTime(175, now + 0.025);
      seal.frequency.exponentialRampToValueAtTime(62, now + 0.11);
      const sealG = this.ctx.createGain();
      sealG.gain.setValueAtTime(0.24 * vol, now + 0.025);
      sealG.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      seal.connect(sealG);
      sealG.connect(this.eventsBus);
      seal.start(now + 0.02);
      seal.stop(now + 0.13);

      seal.onended = () => {
        try {
          click.disconnect();
          clickG.disconnect();
          seal.disconnect();
          sealG.disconnect();
        } catch {
          // Ignore
        }
      };
      return;
    }

    // Heavy insulated car door slam: deep body thud + double-stage striker catch
    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(118, now);
    thud.frequency.exponentialRampToValueAtTime(34, now + 0.13);
    const thudG = this.ctx.createGain();
    thudG.gain.setValueAtTime(0.68 * vol, now);
    thudG.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    thud.connect(thudG);
    thudG.connect(this.eventsBus);
    thud.start(now);
    thud.stop(now + 0.16);

    const latch = this.ctx.createOscillator();
    latch.type = 'triangle';
    latch.frequency.setValueAtTime(1920, now);
    latch.frequency.exponentialRampToValueAtTime(520, now + 0.036);
    const latchG = this.ctx.createGain();
    latchG.gain.setValueAtTime(0.28 * vol, now);
    latchG.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    latch.connect(latchG);
    latchG.connect(this.eventsBus);
    latch.start(now);
    latch.stop(now + 0.05);

    const len = Math.floor(this.ctx.sampleRate * 0.12);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.18));
    }
    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = buf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(540, now);
    const nG = this.ctx.createGain();
    nG.gain.setValueAtTime(0.45 * vol, now);
    nSrc.connect(lp);
    lp.connect(nG);
    nG.connect(this.eventsBus);
    nSrc.start(now);
    nSrc.onended = () => {
      try {
        thud.disconnect();
        thudG.disconnect();
        latch.disconnect();
        latchG.disconnect();
        nSrc.disconnect();
        lp.disconnect();
        nG.disconnect();
      } catch {
        // Ignore
      }
    };
  }

  /**
   * Surface-matched human walking/running footstep sole tap.
   */
  public triggerFootstep(
    surface: 'road' | 'sidewalk' | 'grass' | 'gravel' | 'water',
    running = false,
  ): void {
    if (!this.ctx || !this.eventsBus || this.muted || this.sfxVolScale <= 0.01) return;
    const now = this.ctx.currentTime;
    const strideScale = (running ? 1.0 : 0.68) * this.sfxVolScale;
    const pitchVar = 0.90 + Math.random() * 0.22;

    const thump = this.ctx.createOscillator();
    thump.type = 'sine';
    const baseHz = surface === 'grass' ? 92 : surface === 'gravel' ? 128 : 148;
    thump.frequency.setValueAtTime(baseHz * pitchVar, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.055);
    const thumpG = this.ctx.createGain();
    thumpG.gain.setValueAtTime((surface === 'grass' ? 0.14 : 0.28) * strideScale, now);
    thumpG.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    thump.connect(thumpG);
    thumpG.connect(this.eventsBus);
    thump.start(now);
    thump.stop(now + 0.075);

    const dur = surface === 'water' ? 0.12 : surface === 'grass' || surface === 'gravel' ? 0.085 : 0.045;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.24));
    }
    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(
      (surface === 'grass' ? 1950 : surface === 'gravel' ? 2450 : surface === 'water' ? 1400 : 880) * pitchVar,
      now,
    );
    bp.Q.setValueAtTime(surface === 'grass' ? 0.7 : 1.35, now);
    const nG = this.ctx.createGain();
    const nGainVal =
      surface === 'grass' ? 0.26 : surface === 'gravel' ? 0.34 : surface === 'water' ? 0.36 : 0.20;
    nG.gain.setValueAtTime(nGainVal * strideScale, now);
    nSrc.connect(bp);
    bp.connect(nG);
    nG.connect(this.eventsBus);
    nSrc.start(now);
    nSrc.onended = () => {
      try {
        thump.disconnect();
        thumpG.disconnect();
        nSrc.disconnect();
        bp.disconnect();
        nG.disconnect();
      } catch {
        // Ignore
      }
    };
  }

  /**
   * Breakable prop impact sound across rubber cones, plastic highway barriers, and metal bollards/poles.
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
    if (!this.ctx || !this.eventsBus || this.muted || this.sfxVolScale <= 0.01) return;
    const s = clamp(severity, 0.16, 1.0);
    const now = this.ctx.currentTime;
    const vol = this.sfxVolScale * (0.45 + 0.55 * s);
    const isBarrier = kind === 'barrier';

    // Hollow rubber/plastic shell thump
    const shell = this.ctx.createOscillator();
    shell.type = 'triangle';
    const startHz = (isBarrier ? 205 : 265) * (0.92 + Math.random() * 0.16);
    shell.frequency.setValueAtTime(startHz, now);
    shell.frequency.exponentialRampToValueAtTime(isBarrier ? 78 : 118, now + (isBarrier ? 0.14 : 0.09));
    const shellG = this.ctx.createGain();
    shellG.gain.setValueAtTime((isBarrier ? 0.44 : 0.34) * vol, now);
    shellG.gain.exponentialRampToValueAtTime(0.0001, now + (isBarrier ? 0.16 : 0.105));
    shell.connect(shellG);
    shellG.connect(this.eventsBus);
    shell.start(now);
    shell.stop(now + 0.17);

    // Crisp plastic/rubber slap transient
    const dur = isBarrier ? 0.12 : 0.075;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.22));
    }
    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isBarrier ? 760 : 540, now);
    bp.Q.setValueAtTime(1.5, now);
    const nG = this.ctx.createGain();
    nG.gain.setValueAtTime((isBarrier ? 0.48 : 0.32) * vol, now);
    nSrc.connect(bp);
    bp.connect(nG);
    nG.connect(this.eventsBus);
    nSrc.start(now);
    nSrc.onended = () => {
      try {
        shell.disconnect();
        shellG.disconnect();
        nSrc.disconnect();
        bp.disconnect();
        nG.disconnect();
      } catch {
        // Ignore
      }
    };
  }

  /**
   * Deep coilover shock compression thump when hitting curbs, speed bumps, or landing drops.
   */
  public triggerSuspensionThud(severity: number): void {
    if (!this.ctx || !this.eventsBus || this.muted || this.sfxVolScale <= 0.01) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastSuspensionThudMs < 95) return;
    this.lastSuspensionThudMs = nowMs;

    const s = clamp(severity, 0.12, 1.0);
    const now = this.ctx.currentTime;
    const vol = this.sfxVolScale * (0.32 + 0.52 * s);

    const coil = this.ctx.createOscillator();
    coil.type = 'sine';
    coil.frequency.setValueAtTime(88 + s * 22, now);
    coil.frequency.exponentialRampToValueAtTime(29, now + 0.125);
    const coilG = this.ctx.createGain();
    coilG.gain.setValueAtTime(vol, now);
    coilG.gain.exponentialRampToValueAtTime(0.0001, now + 0.135);
    coil.connect(coilG);
    coilG.connect(this.eventsBus);
    coil.start(now);
    coil.stop(now + 0.145);
    coil.onended = () => {
      try {
        coil.disconnect();
        coilG.disconnect();
      } catch {
        // Ignore
      }
    };
  }

  /**
   * Metallic asphalt/wall scrape sizzle & spark crackle (throttled cleanly).
   */
  public triggerScrapeSparkSound(intensity: number): void {
    if (!this.ctx || !this.eventsBus || this.muted || this.sfxVolScale <= 0.01) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastScrapeSoundMs < 65) return;
    this.lastScrapeSoundMs = nowMs;

    const s = clamp(intensity, 0.15, 1.0);
    const now = this.ctx.currentTime;
    const dur = 0.095;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const crackle = Math.random() < 0.08 ? 1.5 : 0.7;
      d[i] = clampNumber((Math.random() * 2 - 1) * crackle * Math.exp(-i / (len * 0.45)), -1, 1);
    }
    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = buf;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2900 + Math.random() * 1400, now);
    bp.Q.setValueAtTime(1.8, now);

    const nG = this.ctx.createGain();
    nG.gain.setValueAtTime(0.32 * s * this.sfxVolScale, now);
    nSrc.connect(bp);
    bp.connect(nG);
    nG.connect(this.eventsBus);
    nSrc.start(now);
    nSrc.onended = () => {
      try {
        nSrc.disconnect();
        bp.disconnect();
        nG.disconnect();
      } catch {
        // Ignore
      }
    };
  }

  public isGarageEngineActive(): boolean {
    return this.garageEngineActive;
  }

  public startGarageEngineOnGesture(): boolean {
    this.garageEngineActive = true;
    this.mountRequested = true;
    void this.unlock();
    if (!this.ctx || !this.initialized) return false;
    this.mountLoopVoices();
    if (this.prevIgnition === 'off') {
      this.prevIgnition = 'running';
      this.beginStartupSequence();
    }
    return this.ctx.state === 'running';
  }

  public triggerEquipEngineVoice(): void {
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
    dt?: number;
  }): void {
    if (!this.garageEngineActive) return;
    this.update({
      ignition: 'running',
      rpm: params.rpm,
      throttle: params.throttle,
      speedKmh: params.speedKmh,
      slip: params.slip ?? 0,
      garageSoftMode: false,
      inGear: params.speedKmh > 1.2,
      sportMode: false,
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
    try {
      this.ambienceSrc?.stop();
      this.ambienceSrc?.disconnect();
      this.ambienceFilter?.disconnect();
      this.ambienceGain?.disconnect();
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
    this.ambienceSrc = null;
    this.ambienceFilter = null;
    this.ambienceGain = null;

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
    this.startGain = null;
    this.masterVolume = null;
    this.eventsBus = null;

    this.rawBytesCache.clear();
    this.pendingRawFetches.clear();
    this.bufferCache.clear();
    this.pendingFetches.clear();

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
