import { computeEngineStemMix } from './carAudioMath';
import type {
  EngineIgnitionState,
  EngineSoundProfile,
  VehicleAudioClips,
} from './vehicleCapabilities';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

interface EngineAcousticSpec {
  cylinders: number; // 4, 6, 8, 10
  subOrderWeight: number; // 0.5x/1x crank thrum (higher on cross-plane V8 / lumpy idle)
  primaryWeight: number; // Main cylinder firing harmonic wave
  overtoneWeight: number; // 2x firing harmonic rasp/scream
  idleLopeDepth: number; // Organic idle roughness
  exhaustBodyHz: number; // Primary Helmholtz muffler resonance
  exhaustBiteHz: number; // Secondary mid-pipe rasp/scream formant
  exhaustBiteQ: number;
  filterBaseHz: number; // Closed-throttle lowpass cutoff
  filterTopHz: number; // WOT redline lowpass cutoff
  driveAmount: number; // Asymmetric exhaust compression saturation
  turboSpoolGain: number; // Twin-turbo whistle intensity (0 if NA)
  superchargerGain: number; // Roots supercharger whine intensity (0 if none)
  crankSpeedHz: number; // Starter motor compression pulse rate
  crankWhineHz: number; // Starter gear pitch
  barkPeakGain: number; // Ignition catch bark punch
  popBassHz: number; // Exhaust overrun pop resonance
}

const ENGINE_ACOUSTIC_SPECS: Record<EngineSoundProfile, EngineAcousticSpec> = {
  // 2026 BMW M2 CS — 3.0L S58 Twin-Turbo Inline-6: velvety idle, metallic raspy midrange, twin-turbo spool
  bmw_m2_cs_s58_i6: {
    cylinders: 6,
    subOrderWeight: 0.26,
    primaryWeight: 0.92,
    overtoneWeight: 0.44,
    idleLopeDepth: 0.012,
    exhaustBodyHz: 128,
    exhaustBiteHz: 560,
    exhaustBiteQ: 1.45,
    filterBaseHz: 680,
    filterTopHz: 4600,
    driveAmount: 3.2,
    turboSpoolGain: 0.085,
    superchargerGain: 0,
    crankSpeedHz: 5.2,
    crankWhineHz: 1180,
    barkPeakGain: 1.15,
    popBassHz: 165,
  },
  // 4.0L Biturbo AMG V8 — deep cross-plane burble, chesty low-end growl, thunderous mid bark
  v8_amg: {
    cylinders: 8,
    subOrderWeight: 0.48,
    primaryWeight: 0.88,
    overtoneWeight: 0.36,
    idleLopeDepth: 0.022,
    exhaustBodyHz: 102,
    exhaustBiteHz: 410,
    exhaustBiteQ: 1.35,
    filterBaseHz: 560,
    filterTopHz: 3900,
    driveAmount: 3.8,
    turboSpoolGain: 0.055,
    superchargerGain: 0,
    crankSpeedHz: 4.6,
    crankWhineHz: 1020,
    barkPeakGain: 1.24,
    popBassHz: 135,
  },
  // 5.2L Naturally Aspirated V10 (Lamborghini Huracan / R8) — razor-sharp high-order exotic shriek
  v10_huracan: {
    cylinders: 10,
    subOrderWeight: 0.18,
    primaryWeight: 0.94,
    overtoneWeight: 0.62,
    idleLopeDepth: 0.008,
    exhaustBodyHz: 158,
    exhaustBiteHz: 860,
    exhaustBiteQ: 1.7,
    filterBaseHz: 920,
    filterTopHz: 6400,
    driveAmount: 2.8,
    turboSpoolGain: 0,
    superchargerGain: 0,
    crankSpeedHz: 6.2,
    crankWhineHz: 1340,
    barkPeakGain: 1.22,
    popBassHz: 210,
  },
  // 3.8L VR38DETT Twin-Turbo V6 (Nissan GT-R) — throaty V6 growl + pronounced turbo spool
  v6_gtr: {
    cylinders: 6,
    subOrderWeight: 0.34,
    primaryWeight: 0.88,
    overtoneWeight: 0.42,
    idleLopeDepth: 0.015,
    exhaustBodyHz: 118,
    exhaustBiteHz: 490,
    exhaustBiteQ: 1.4,
    filterBaseHz: 620,
    filterTopHz: 4300,
    driveAmount: 3.4,
    turboSpoolGain: 0.12,
    superchargerGain: 0,
    crankSpeedHz: 5.0,
    crankWhineHz: 1120,
    barkPeakGain: 1.16,
    popBassHz: 155,
  },
  // 2.0L Sport Turbo Inline-4 — punchy 4-cylinder thrum + crisp turbo induction
  i4_turbo: {
    cylinders: 4,
    subOrderWeight: 0.30,
    primaryWeight: 0.90,
    overtoneWeight: 0.40,
    idleLopeDepth: 0.016,
    exhaustBodyHz: 135,
    exhaustBiteHz: 520,
    exhaustBiteQ: 1.35,
    filterBaseHz: 640,
    filterTopHz: 4100,
    driveAmount: 3.0,
    turboSpoolGain: 0.11,
    superchargerGain: 0,
    crankSpeedHz: 4.8,
    crankWhineHz: 1160,
    barkPeakGain: 1.05,
    popBassHz: 175,
  },
  // Porsche GT Flat-6 — metallic boxer resonance + dry mechanical upper-RPM wail
  flat6_gt: {
    cylinders: 6,
    subOrderWeight: 0.24,
    primaryWeight: 0.90,
    overtoneWeight: 0.56,
    idleLopeDepth: 0.014,
    exhaustBodyHz: 138,
    exhaustBiteHz: 710,
    exhaustBiteQ: 1.65,
    filterBaseHz: 780,
    filterTopHz: 5400,
    driveAmount: 3.1,
    turboSpoolGain: 0.04,
    superchargerGain: 0,
    crankSpeedHz: 5.5,
    crankWhineHz: 1250,
    barkPeakGain: 1.18,
    popBassHz: 185,
  },
  // 6.2L Hellcat Supercharged V8 — heavy cammed idle chop + Eaton supercharger whine
  v8_supercharged: {
    cylinders: 8,
    subOrderWeight: 0.56,
    primaryWeight: 0.86,
    overtoneWeight: 0.32,
    idleLopeDepth: 0.028,
    exhaustBodyHz: 96,
    exhaustBiteHz: 375,
    exhaustBiteQ: 1.3,
    filterBaseHz: 510,
    filterTopHz: 3650,
    driveAmount: 4.1,
    turboSpoolGain: 0,
    superchargerGain: 0.145,
    crankSpeedHz: 4.2,
    crankWhineHz: 940,
    barkPeakGain: 1.28,
    popBassHz: 125,
  },
};

function makeExhaustWaveshaperCurve(drive: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    // Slight asymmetry produces even + odd warmth like a real exhaust manifold pulse
    const biased = x + 0.08 * x * x;
    curve[i] = Math.tanh(biased * drive) / Math.tanh(drive);
  }
  return curve;
}

function createCombustionWave(
  ctx: AudioContext,
  profile: EngineSoundProfile,
  variant: 'primary' | 'overtone' | 'sub',
): PeriodicWave {
  const harmonics = 16;
  const real = new Float32Array(harmonics);
  const imag = new Float32Array(harmonics);

  if (variant === 'sub') {
    // Smooth crankshaft / 4-stroke thrum pulse (no piercing highs)
    imag[1] = 1.0;
    imag[2] = profile === 'v8_amg' || profile === 'v8_supercharged' ? 0.62 : 0.42;
    imag[3] = 0.24;
    real[2] = 0.14;
    return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
  }

  if (variant === 'overtone') {
    // Upper exhaust bark / harmonic rasp
    const bright = profile === 'v10_huracan' || profile === 'flat6_gt' ? 1.15 : 0.92;
    for (let k = 1; k < harmonics; k++) {
      const roll = Math.pow(k, -1.45) * bright;
      imag[k] = roll * (k % 2 === 0 ? 0.72 : 1.0);
      real[k] = roll * 0.18 * (k % 3 === 0 ? -1 : 1);
    }
    return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
  }

  // Primary combustion waveform tuned to cylinder bank architecture
  for (let k = 1; k < harmonics; k++) {
    let w = Math.pow(k, -1.28);
    if (profile === 'bmw_m2_cs_s58_i6') {
      // Inline-6: strong 1st, 2nd, 3rd, 6th orders with smooth rounded tail
      if (k === 2 || k === 3 || k === 6) w *= 1.32;
    } else if (profile === 'v8_amg' || profile === 'v8_supercharged') {
      // Cross-plane V8: strong fundamental + 2nd + odd rumble harmonics
      if (k === 1 || k === 2 || k === 5) w *= 1.25;
      if (k > 8) w *= 0.6;
    } else if (profile === 'v10_huracan') {
      // Odd-fire V10: rich 2nd, 3rd, 4th, 5th upper harmonic singing
      if (k >= 2 && k <= 6) w *= 1.35;
    } else if (profile === 'flat6_gt') {
      // Boxer-6: pronounced 2nd & 4th metallic pulse
      if (k === 2 || k === 4) w *= 1.35;
    }
    imag[k] = w;
    real[k] = w * 0.14 * (k % 2 === 0 ? 1 : -1);
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

/**
 * Instant Zero-Latency Multi-Cylinder Physical Car Audio Engine.
 *
 * - Zero download/decode delay: ready immediately on first user gesture.
 * - Single coherent combustion synthesizer per vehicle (zero "two cars crying at once").
 * - Instant starter crank -> crisp ignition catch bark -> unmistakable calm idle.
 * - Distinct acoustic engine architecture per car (BMW S58 I6, V10 Huracan, AMG V8, GT-R V6, Flat-6, Hellcat, Turbo I4).
 */
export class CarAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;

  // Unified running engine graph (single coherent voice)
  private engineBus: GainNode | null = null;
  private shaper: WaveShaperNode | null = null;
  private bodyPeak: BiquadFilterNode | null = null;
  private bitePeak: BiquadFilterNode | null = null;
  private exhaustLowpass: BiquadFilterNode | null = null;

  private subOsc: OscillatorNode | null = null;
  private subGain: GainNode | null = null;
  private primaryOsc: OscillatorNode | null = null;
  private primaryGain: GainNode | null = null;
  private overtoneOsc: OscillatorNode | null = null;
  private overtoneGain: GainNode | null = null;

  // Forced induction (turbo spool / supercharger whine)
  private inductionOsc: OscillatorNode | null = null;
  private inductionGain: GainNode | null = null;

  // Intake / valvetrain air roar
  private intakeNoiseBuffer: AudioBuffer | null = null;
  private intakeSrc: AudioBufferSourceNode | null = null;
  private intakeFilter: BiquadFilterNode | null = null;
  private intakeGain: GainNode | null = null;

  // Tire skid noise
  private tireNoiseBuffer: AudioBuffer | null = null;
  private tireSrc: AudioBufferSourceNode | null = null;
  private tireFilterA: BiquadFilterNode | null = null;
  private tireFilterB: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  // Starter cranking voice (instant, zero latency)
  private crankActive = false;
  private crankTimerNodes: Array<{ stop: () => void; disconnect: () => void }> = [];
  private crankGain: GainNode | null = null;

  // Garage arrival gentle sound
  private arrivalGain: GainNode | null = null;

  private profile: EngineSoundProfile = 'bmw_m2_cs_s58_i6';
  private idleRpm = 780;
  private redlineRpm = 7200;

  private prevIgnition: EngineIgnitionState = 'off';
  private prevThrottle = 0;
  private smoothedLoad = 0;
  private lastPopMs = 0;
  private initialized = false;
  private muted = false;
  private suspendedByVisibility = false;
  private gestureUnlockBound = false;
  private voiceRunning = false;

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
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended' && !this.suspendedByVisibility) {
      await this.ctx.resume().catch(() => {});
    }

    if (!this.initialized) {
      this.initialized = true;

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -12;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 4.0;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.14;
      this.compressor.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.92;
      this.masterGain.connect(this.compressor);

      this.tireNoiseBuffer = this.buildTireNoiseBuffer(this.ctx);
      this.intakeNoiseBuffer = this.buildIntakeNoiseBuffer(this.ctx);
    }
  }

  public isStartReady(): boolean {
    return this.initialized && Boolean(this.ctx) && this.ctx?.state === 'running';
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

  private buildIntakeNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = b0 * 0.88 + w * 0.12;
      b1 = b1 * 0.55 + b0 * 0.45;
      data[i] = b1 * 1.8;
    }
    const fade = 1024;
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * t + data[len - fade + i] * (1 - t);
    }
    return buf;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : 0.92,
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
      this.stopAllAudio(true);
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
    this.profile = ENGINE_ACOUSTIC_SPECS[profile] ? profile : 'bmw_m2_cs_s58_i6';
    if (rpmRange) {
      this.idleRpm = rpmRange.idleRpm;
      this.redlineRpm = rpmRange.redlineRpm;
    }
    if (changed && this.voiceRunning) {
      this.stopAllAudio(true);
    }
  }

  private startCrankingSound(): void {
    if (!this.ctx || !this.masterGain || this.muted || this.crankActive) return;
    this.stopCrankingSound(true);
    this.crankActive = true;

    const spec = ENGINE_ACOUSTIC_SPECS[this.profile];
    const now = this.ctx.currentTime;

    const crankGain = this.ctx.createGain();
    crankGain.gain.setValueAtTime(0.001, now);
    crankGain.gain.linearRampToValueAtTime(0.38, now + 0.025);
    crankGain.connect(this.masterGain);
    this.crankGain = crankGain;

    // 1. Starter motor pinion whine (high-frequency electric gear sound)
    const gearOsc = this.ctx.createOscillator();
    gearOsc.type = 'triangle';
    gearOsc.frequency.setValueAtTime(spec.crankWhineHz, now);

    const gearFilter = this.ctx.createBiquadFilter();
    gearFilter.type = 'bandpass';
    gearFilter.frequency.setValueAtTime(spec.crankWhineHz, now);
    gearFilter.Q.setValueAtTime(3.2, now);

    const gearGain = this.ctx.createGain();
    gearGain.gain.setValueAtTime(0.18, now);

    // 2. Rhythmic cylinder compression pulse (classic starter "chug-chug-chug")
    const compOsc = this.ctx.createOscillator();
    compOsc.type = 'sine';
    compOsc.frequency.setValueAtTime(spec.exhaustBodyHz * 0.85, now);

    const compLfo = this.ctx.createOscillator();
    compLfo.type = 'sine';
    compLfo.frequency.setValueAtTime(spec.crankSpeedHz, now);

    const lfoMod = this.ctx.createGain();
    lfoMod.gain.setValueAtTime(0.45, now);

    const compGain = this.ctx.createGain();
    compGain.gain.setValueAtTime(0.55, now);

    // Modulate both starter whine & compression thump with cranking rhythm
    compLfo.connect(lfoMod);
    lfoMod.connect(compGain.gain);
    lfoMod.connect(gearOsc.frequency);

    gearOsc.connect(gearFilter);
    gearFilter.connect(gearGain);
    gearGain.connect(crankGain);

    compOsc.connect(compGain);
    compGain.connect(crankGain);

    gearOsc.start(now);
    compOsc.start(now);
    compLfo.start(now);

    this.crankTimerNodes = [
      {
        stop: () => {
          gearOsc.stop();
          compOsc.stop();
          compLfo.stop();
        },
        disconnect: () => {
          gearOsc.disconnect();
          gearFilter.disconnect();
          gearGain.disconnect();
          compOsc.disconnect();
          compLfo.disconnect();
          lfoMod.disconnect();
          compGain.disconnect();
          crankGain.disconnect();
        },
      },
    ];
  }

  private stopCrankingSound(immediate = false): void {
    const nodes = this.crankTimerNodes.splice(0, this.crankTimerNodes.length);
    const crankGain = this.crankGain;
    this.crankGain = null;
    this.crankActive = false;
    if (nodes.length === 0) return;

    if (!this.ctx || immediate || !crankGain) {
      for (const n of nodes) {
        try {
          n.stop();
          n.disconnect();
        } catch {
          // Ignore
        }
      }
      return;
    }

    const now = this.ctx.currentTime;
    crankGain.gain.cancelScheduledValues(now);
    crankGain.gain.setTargetAtTime(0.0001, now, 0.025);
    window.setTimeout(() => {
      for (const n of nodes) {
        try {
          n.stop();
          n.disconnect();
        } catch {
          // Ignore
        }
      }
    }, 90);
  }

  private ensureRunningVoice(): void {
    if (!this.ctx || !this.masterGain || this.voiceRunning) return;
    this.voiceRunning = true;

    const spec = ENGINE_ACOUSTIC_SPECS[this.profile];
    const now = this.ctx.currentTime;

    // Unified single-voice exhaust signal path
    const engineBus = this.ctx.createGain();
    engineBus.gain.setValueAtTime(0.001, now);

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = makeExhaustWaveshaperCurve(spec.driveAmount);
    shaper.oversample = '2x';

    const bodyPeak = this.ctx.createBiquadFilter();
    bodyPeak.type = 'peaking';
    bodyPeak.frequency.setValueAtTime(spec.exhaustBodyHz, now);
    bodyPeak.Q.setValueAtTime(1.5, now);
    bodyPeak.gain.setValueAtTime(6.5, now);

    const bitePeak = this.ctx.createBiquadFilter();
    bitePeak.type = 'peaking';
    bitePeak.frequency.setValueAtTime(spec.exhaustBiteHz, now);
    bitePeak.Q.setValueAtTime(spec.exhaustBiteQ, now);
    bitePeak.gain.setValueAtTime(4.2, now);

    const exhaustLowpass = this.ctx.createBiquadFilter();
    exhaustLowpass.type = 'lowpass';
    exhaustLowpass.frequency.setValueAtTime(spec.filterBaseHz, now);
    exhaustLowpass.Q.setValueAtTime(0.7, now);

    engineBus.connect(shaper);
    shaper.connect(bodyPeak);
    bodyPeak.connect(bitePeak);
    bitePeak.connect(exhaustLowpass);
    exhaustLowpass.connect(this.masterGain);

    // 1. Sub-order crankshaft pulse (gives authentic idle thrum & muscle chop)
    const subOsc = this.ctx.createOscillator();
    subOsc.setPeriodicWave(createCombustionWave(this.ctx, this.profile, 'sub'));
    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(spec.subOrderWeight, now);
    subOsc.connect(subGain);
    subGain.connect(engineBus);

    // 2. Primary cylinder firing combustion oscillator
    const primaryOsc = this.ctx.createOscillator();
    primaryOsc.setPeriodicWave(createCombustionWave(this.ctx, this.profile, 'primary'));
    const primaryGain = this.ctx.createGain();
    primaryGain.gain.setValueAtTime(spec.primaryWeight, now);
    primaryOsc.connect(primaryGain);
    primaryGain.connect(engineBus);

    // 3. Upper exhaust harmonic / scream oscillator (phase-coupled 2x firing rate)
    const overtoneOsc = this.ctx.createOscillator();
    overtoneOsc.setPeriodicWave(createCombustionWave(this.ctx, this.profile, 'overtone'));
    const overtoneGain = this.ctx.createGain();
    overtoneGain.gain.setValueAtTime(spec.overtoneWeight * 0.4, now);
    overtoneOsc.connect(overtoneGain);
    overtoneGain.connect(engineBus);

    // 4. Forced induction layer (turbo spool or supercharger whine)
    const inductionOsc = this.ctx.createOscillator();
    inductionOsc.type = 'sine';
    inductionOsc.frequency.setValueAtTime(2200, now);
    const inductionGain = this.ctx.createGain();
    inductionGain.gain.setValueAtTime(0, now);
    inductionOsc.connect(inductionGain);
    inductionGain.connect(this.masterGain);

    // 5. Mechanical intake & valvetrain airflow noise
    if (this.intakeNoiseBuffer) {
      const intakeSrc = this.ctx.createBufferSource();
      intakeSrc.buffer = this.intakeNoiseBuffer;
      intakeSrc.loop = true;

      const intakeFilter = this.ctx.createBiquadFilter();
      intakeFilter.type = 'bandpass';
      intakeFilter.frequency.setValueAtTime(420, now);
      intakeFilter.Q.setValueAtTime(1.1, now);

      const intakeGain = this.ctx.createGain();
      intakeGain.gain.setValueAtTime(0.04, now);

      intakeSrc.connect(intakeFilter);
      intakeFilter.connect(intakeGain);
      intakeGain.connect(engineBus);
      intakeSrc.start(now);

      this.intakeSrc = intakeSrc;
      this.intakeFilter = intakeFilter;
      this.intakeGain = intakeGain;
    }

    // 6. Dual-resonant tire screech
    if (!this.tireSrc && this.tireNoiseBuffer) {
      const tireFilterA = this.ctx.createBiquadFilter();
      tireFilterA.type = 'bandpass';
      tireFilterA.frequency.setValueAtTime(1080, now);
      tireFilterA.Q.setValueAtTime(3.6, now);

      const tireFilterB = this.ctx.createBiquadFilter();
      tireFilterB.type = 'peaking';
      tireFilterB.frequency.setValueAtTime(1920, now);
      tireFilterB.Q.setValueAtTime(4.0, now);
      tireFilterB.gain.setValueAtTime(5.5, now);

      const tireGain = this.ctx.createGain();
      tireGain.gain.setValueAtTime(0, now);

      const tireSrc = this.ctx.createBufferSource();
      tireSrc.buffer = this.tireNoiseBuffer;
      tireSrc.loop = true;
      tireSrc.connect(tireFilterA);
      tireFilterA.connect(tireFilterB);
      tireFilterB.connect(tireGain);
      tireGain.connect(this.masterGain);
      tireSrc.start(now);

      this.tireSrc = tireSrc;
      this.tireFilterA = tireFilterA;
      this.tireFilterB = tireFilterB;
      this.tireGain = tireGain;
    }

    subOsc.start(now);
    primaryOsc.start(now);
    overtoneOsc.start(now);
    inductionOsc.start(now);

    this.engineBus = engineBus;
    this.shaper = shaper;
    this.bodyPeak = bodyPeak;
    this.bitePeak = bitePeak;
    this.exhaustLowpass = exhaustLowpass;
    this.subOsc = subOsc;
    this.subGain = subGain;
    this.primaryOsc = primaryOsc;
    this.primaryGain = primaryGain;
    this.overtoneOsc = overtoneOsc;
    this.overtoneGain = overtoneGain;
    this.inductionOsc = inductionOsc;
    this.inductionGain = inductionGain;
  }

  private stopAllAudio(immediate = false): void {
    this.stopCrankingSound(immediate);
    this.cancelGarageArrivalSound(immediate);

    if (!this.voiceRunning) return;
    this.voiceRunning = false;

    const nodesToStop = [
      this.subOsc,
      this.primaryOsc,
      this.overtoneOsc,
      this.inductionOsc,
      this.intakeSrc,
      this.tireSrc,
    ];
    const nodesToDisconnect = [
      this.subGain,
      this.primaryGain,
      this.overtoneGain,
      this.inductionGain,
      this.intakeFilter,
      this.intakeGain,
      this.tireFilterA,
      this.tireFilterB,
      this.tireGain,
      this.engineBus,
      this.shaper,
      this.bodyPeak,
      this.bitePeak,
      this.exhaustLowpass,
    ];

    const engineBus = this.engineBus;
    const tireGain = this.tireGain;

    this.subOsc = null;
    this.subGain = null;
    this.primaryOsc = null;
    this.primaryGain = null;
    this.overtoneOsc = null;
    this.overtoneGain = null;
    this.inductionOsc = null;
    this.inductionGain = null;
    this.intakeSrc = null;
    this.intakeFilter = null;
    this.intakeGain = null;
    this.tireSrc = null;
    this.tireFilterA = null;
    this.tireFilterB = null;
    this.tireGain = null;
    this.engineBus = null;
    this.shaper = null;
    this.bodyPeak = null;
    this.bitePeak = null;
    this.exhaustLowpass = null;

    const cleanup = () => {
      for (const n of nodesToStop) {
        if (!n) continue;
        try {
          n.stop();
          n.disconnect();
        } catch {
          // Ignore
        }
      }
      for (const d of nodesToDisconnect) {
        if (!d) continue;
        try {
          d.disconnect();
        } catch {
          // Ignore
        }
      }
    };

    if (!this.ctx || immediate) {
      cleanup();
      return;
    }

    const now = this.ctx.currentTime;
    if (engineBus) {
      engineBus.gain.cancelScheduledValues(now);
      engineBus.gain.setTargetAtTime(0.0001, now, 0.035);
    }
    if (tireGain) {
      tireGain.gain.cancelScheduledValues(now);
      tireGain.gain.setTargetAtTime(0, now, 0.03);
    }
    window.setTimeout(cleanup, 150);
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
      if (this.prevIgnition !== 'off') {
        this.stopAllAudio(false);
      }
      this.prevIgnition = 'off';
      this.prevThrottle = 0;
      this.smoothedLoad = 0;
      return;
    }

    if (ignition === 'cranking') {
      if (this.prevIgnition !== 'cranking') {
        this.stopAllAudio(true);
        this.startCrankingSound();
      }
      this.prevIgnition = 'cranking';
      return;
    }

    // Transition from cranking -> running: stop starter motor cleanly and fire up ONE unified engine voice
    if (this.prevIgnition === 'cranking') {
      this.stopCrankingSound(false);
    }

    this.ensureRunningVoice();
    this.prevIgnition = 'running';

    if (
      !this.engineBus ||
      !this.subOsc ||
      !this.primaryOsc ||
      !this.overtoneOsc ||
      !this.exhaustLowpass ||
      !this.subGain ||
      !this.primaryGain ||
      !this.overtoneGain
    ) {
      return;
    }

    const spec = ENGINE_ACOUSTIC_SPECS[this.profile];
    const safeRpm = clamp(rpm, this.idleRpm * 0.85, this.redlineRpm + 250);
    const rpmNorm = clamp(
      (safeRpm - this.idleRpm) / Math.max(1200, this.redlineRpm - this.idleRpm),
      0,
      1,
    );

    const loadInput = clamp(throttle, 0, 1);
    this.smoothedLoad +=
      (loadInput - this.smoothedLoad) * (loadInput > this.smoothedLoad ? 0.30 : 0.14);

    // Exhaust overrun pop/burble ONLY on high-RPM throttle lift (deep exhaust pop, never a snare!)
    if (this.prevThrottle > 0.52 && loadInput < 0.06 && safeRpm > this.idleRpm + 2100) {
      this.triggerShiftPop(sportMode ? 0.95 : 0.65);
    }
    this.prevThrottle = this.prevThrottle * 0.72 + loadInput * 0.28;

    // Exact cylinder firing frequency & crank sub-order (100% locked together, zero dual-engine beat!)
    const lopePhase = Math.sin(now * 28.0) * 0.6 + Math.sin(now * 43.0) * 0.4;
    const idleLope = (1 - rpmNorm) * spec.idleLopeDepth * lopePhase;
    const effRpm = safeRpm * (1 + idleLope);

    const crankHz = effRpm / 60;
    const firingHz = crankHz * (spec.cylinders / 2);

    this.subOsc.frequency.setTargetAtTime(Math.max(16, crankHz), now, 0.014);
    this.primaryOsc.frequency.setTargetAtTime(Math.max(24, firingHz), now, 0.014);
    this.overtoneOsc.frequency.setTargetAtTime(Math.max(48, firingHz * 2.0), now, 0.014);

    // Dynamic acoustic balance:
    // - At idle: warm crank thrum + calm clear firing pulse (clearly running!)
    // - Under load & rising RPM: primary bark + overtone scream open up smoothly
    const subW = spec.subOrderWeight * (1.05 - rpmNorm * 0.52);
    const primW = spec.primaryWeight * (0.78 + rpmNorm * 0.28 + this.smoothedLoad * 0.16);
    const overW = spec.overtoneWeight * (0.28 + rpmNorm * 0.85 + this.smoothedLoad * 0.25);

    this.subGain.gain.setTargetAtTime(subW, now, 0.025);
    this.primaryGain.gain.setTargetAtTime(primW, now, 0.025);
    this.overtoneGain.gain.setTargetAtTime(overW, now, 0.025);

    // Exhaust valve & throttle-load filter sweep
    const cutoffHz =
      spec.filterBaseHz +
      Math.pow(rpmNorm, 0.85) * (spec.filterTopHz - spec.filterBaseHz) +
      this.smoothedLoad * 1150 +
      (sportMode ? 380 : 0);
    this.exhaustLowpass.frequency.setTargetAtTime(clamp(cutoffHz, 380, 7500), now, 0.03);

    // Overall engine bus gain (punchy, clean, clearly audible idle, strong pull under load)
    const busGain =
      (0.28 + rpmNorm * 0.20 + this.smoothedLoad * 0.14) *
      (inGear ? 1.04 : 1.0) *
      (sportMode ? 1.06 : 1.0);
    this.engineBus.gain.setTargetAtTime(busGain, now, 0.025);

    // Forced induction layer (turbo spool or supercharger whine)
    if (this.inductionOsc && this.inductionGain) {
      if (spec.superchargerGain > 0) {
        const scFreq = 680 + rpmNorm * 3400;
        const scGain = spec.superchargerGain * (0.18 + rpmNorm * 0.72 + this.smoothedLoad * 0.38);
        this.inductionOsc.frequency.setTargetAtTime(scFreq, now, 0.02);
        this.inductionGain.gain.setTargetAtTime(scGain, now, 0.03);
      } else if (spec.turboSpoolGain > 0) {
        const boostNorm = clamp((rpmNorm - 0.18) / 0.82, 0, 1) * (0.35 + this.smoothedLoad * 0.65);
        const turboFreq = 2100 + boostNorm * 3600;
        const turboGain = spec.turboSpoolGain * boostNorm;
        this.inductionOsc.frequency.setTargetAtTime(turboFreq, now, 0.03);
        this.inductionGain.gain.setTargetAtTime(turboGain, now, 0.04);
      } else {
        this.inductionGain.gain.setTargetAtTime(0, now, 0.03);
      }
    }

    // Mechanical intake airflow
    if (this.intakeGain && this.intakeFilter) {
      const airGain = 0.025 + rpmNorm * 0.14 + this.smoothedLoad * 0.12;
      this.intakeGain.gain.setTargetAtTime(airGain, now, 0.03);
      this.intakeFilter.frequency.setTargetAtTime(340 + rpmNorm * 1400 + this.smoothedLoad * 500, now, 0.04);
    }

    // Tire screech proportional to real lateral/handbrake slip & road speed
    if (this.tireGain && this.tireFilterA && this.tireFilterB) {
      const slipAmt = speedKmh > 12 ? clamp((slip - 0.18) / 0.72, 0, 1) : 0;
      const tireVol = slipAmt * clamp(speedKmh / 50, 0.25, 1.0) * 0.28;
      this.tireGain.gain.setTargetAtTime(tireVol, now, 0.035);
      this.tireFilterA.frequency.setTargetAtTime(980 + slipAmt * 520, now, 0.04);
      this.tireFilterB.frequency.setTargetAtTime(1750 + slipAmt * 650, now, 0.04);
    }
  }

  /**
   * Deep acoustic exhaust overrun pop / upshift crackle (zero snare hiss!).
   */
  public triggerShiftPop(intensity = 0.85): void {
    if (!this.ctx || !this.masterGain || this.muted || this.suspendedByVisibility) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastPopMs < 220) return;
    this.lastPopMs = nowMs;

    const spec = ENGINE_ACOUSTIC_SPECS[this.profile];
    const now = this.ctx.currentTime;
    const amp = clamp(intensity, 0.3, 1.0);

    // 1. Short low-frequency exhaust pressure thump (no snare high-freq snap)
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const fStart = spec.popBassHz * (0.94 + Math.random() * 0.14);
    osc.frequency.setValueAtTime(fStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(48, fStart * 0.42), now + 0.065);

    const gOsc = this.ctx.createGain();
    gOsc.gain.setValueAtTime(0.26 * amp, now);
    gOsc.gain.exponentialRampToValueAtTime(0.0001, now + 0.072);

    osc.connect(gOsc);
    gOsc.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
    osc.onended = () => {
      try {
        osc.disconnect();
        gOsc.disconnect();
      } catch {
        // Ignore
      }
    };

    // 2. Muffled warm exhaust puff
    const dur = 0.055;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);

    const gNoise = this.ctx.createGain();
    gNoise.gain.setValueAtTime(0.18 * amp, now);

    noise.connect(lp);
    lp.connect(gNoise);
    gNoise.connect(this.masterGain);
    noise.start(now);
    noise.onended = () => {
      try {
        noise.disconnect();
        lp.disconnect();
        gNoise.disconnect();
      } catch {
        // Ignore
      }
    };
  }

  public triggerImpact(severity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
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
    g.connect(this.masterGain);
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

  /**
   * Deep vehicle wreck / body explosion boom when health hits 0%.
   */
  public triggerExplosion(weightKg = 1700): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const weightScale = clamp(weightKg / 1700, 0.8, 1.35);

    // Sub-bass blast wave
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115 / Math.sqrt(weightScale), now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.65);

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.85, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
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

    // Roaring explosion fireball noise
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
    nGain.connect(this.masterGain);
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
   * Brief, subtle single-voice garage roll-in purr (zero overlapping multi-stems!).
   */
  public playGarageArrivalSound(_durationSec = 2.85): boolean {
    // Keep garage arrival clean & quiet without multi-stem loop mud;
    // engine sound activates immediately when player hits Ignition Key.
    return false;
  }

  public cancelGarageArrivalSound(_immediate = true): void {
    if (this.arrivalGain && this.ctx) {
      try {
        this.arrivalGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
        this.arrivalGain.disconnect();
      } catch {
        // Ignore
      }
      this.arrivalGain = null;
    }
  }

  public dispose(): void {
    this.stopAllAudio(true);
    try {
      this.masterGain?.disconnect();
      this.compressor?.disconnect();
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close();
      }
    } catch {
      // Ignore cleanup failures
    }
    this.masterGain = null;
    this.compressor = null;
    this.ctx = null;
    this.initialized = false;
  }
}

// Keep computeEngineStemMix imported so shared math helpers stay wired
void computeEngineStemMix;

export const carAudioEngine = new CarAudioEngine();
