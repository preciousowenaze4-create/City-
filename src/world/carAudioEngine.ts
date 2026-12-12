import type {
  EngineIgnitionState,
  EngineSoundProfile,
} from './vehicleCapabilities';

interface ProfileAcousticParams {
  cylinders: number;
  pulsesPerRev: number;
  /** Asymmetric firing jitter giving cross-plane V8 lope vs smooth V10/V12 scream */
  lopeJitter: number;
  subBassMix: number;
  midGrowlMix: number;
  headerRaspMix: number;
  whineGain: number;
  toneBrightHz: number;
  resonanceQ: number;
}

const ENGINE_PROFILES: Record<EngineSoundProfile, ProfileAcousticParams> = {
  // 2011 Nissan GT-R GT1: Nismo 5.6L Naturally Aspirated VK56DE 90° V8
  gtr_gt1_vk56_v8: {
    cylinders: 8,
    pulsesPerRev: 4,
    lopeJitter: 0.14,
    subBassMix: 0.92,
    midGrowlMix: 0.85,
    headerRaspMix: 0.52,
    whineGain: 0.24,
    toneBrightHz: 2150,
    resonanceQ: 2.1,
  },
  // Street R35 VR38DETT 3.8L Twin-Turbo V6
  gtr_r35_vr38_v6: {
    cylinders: 6,
    pulsesPerRev: 3,
    lopeJitter: 0.06,
    subBassMix: 0.72,
    midGrowlMix: 0.78,
    headerRaspMix: 0.44,
    whineGain: 0.12,
    toneBrightHz: 2450,
    resonanceQ: 2.4,
  },
  // Lamborghini Huracan / Gallardo 5.2L V10 (ready for next upload)
  lamborghini_v10: {
    cylinders: 10,
    pulsesPerRev: 5,
    lopeJitter: 0.03,
    subBassMix: 0.46,
    midGrowlMix: 0.74,
    headerRaspMix: 0.96,
    whineGain: 0.16,
    toneBrightHz: 3400,
    resonanceQ: 2.9,
  },
  // Lamborghini Aventador / Murcielago 6.5L V12 (ready for next upload)
  lamborghini_v12: {
    cylinders: 12,
    pulsesPerRev: 6,
    lopeJitter: 0.02,
    subBassMix: 0.42,
    midGrowlMix: 0.68,
    headerRaspMix: 1.05,
    whineGain: 0.19,
    toneBrightHz: 3900,
    resonanceQ: 3.1,
  },
  inline_4_sport: {
    cylinders: 4,
    pulsesPerRev: 2,
    lopeJitter: 0.05,
    subBassMix: 0.55,
    midGrowlMix: 0.8,
    headerRaspMix: 0.58,
    whineGain: 0.08,
    toneBrightHz: 2200,
    resonanceQ: 1.9,
  },
};

const WORKLET_CODE = `
class CombustionEngineProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.phase = 0;
    this.crankPhase = 0;
    this.starterPhase = 0;
    this.whinePhase = 0;
    this.noiseState = 0.271828;
    this.lp1 = 0;
    this.lp2 = 0;
    this.exhaustEnv = 0;
    this.crackleTimer = 0;
    this.shiftPopEnv = 0;
    this.prevThrottle = 0;

    this.rpm = 850;
    this.throttle = 0;
    this.speedKmh = 0;
    this.slip = 0;
    this.stateMode = 0; // 0=off, 1=cranking, 2=running
    this.garageSoft = 0;
    this.masterVol = 0.42;

    this.pulsesPerRev = 4;
    this.lopeJitter = 0.14;
    this.subBassMix = 0.92;
    this.midGrowlMix = 0.85;
    this.headerRaspMix = 0.52;
    this.whineGain = 0.24;

    this.port.onmessage = (ev) => {
      const d = ev.data;
      if (!d) return;
      if (d.type === 'params') {
        this.rpm = d.rpm;
        this.throttle = d.throttle;
        this.speedKmh = d.speedKmh;
        this.slip = d.slip;
        this.stateMode = d.stateMode;
        this.garageSoft = d.garageSoft;
        this.masterVol = d.masterVol;
      } else if (d.type === 'profile') {
        this.pulsesPerRev = d.pulsesPerRev;
        this.lopeJitter = d.lopeJitter;
        this.subBassMix = d.subBassMix;
        this.midGrowlMix = d.midGrowlMix;
        this.headerRaspMix = d.headerRaspMix;
        this.whineGain = d.whineGain;
      } else if (d.type === 'shiftPop') {
        this.shiftPopEnv = 1.0;
      }
    };
  }

  rand() {
    this.noiseState = (this.noiseState * 1664525 + 1013904223) % 4294967296;
    return (this.noiseState / 4294967296) * 2 - 1;
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const chL = out[0];
    const chR = out[1] || out[0];
    const sr = sampleRate;
    const n = chL.length;

    if (this.stateMode === 0) {
      for (let i = 0; i < n; i++) {
        chL[i] = 0;
        if (chR !== chL) chR[i] = 0;
      }
      return true;
    }

    const rpmClamped = Math.max(180, Math.min(9200, this.rpm));
    const revFreq = rpmClamped / 60;
    const firingFreq = revFreq * this.pulsesPerRev;
    const load = Math.min(1, Math.max(0, this.throttle));

    // Overrun exhaust pops when lifting throttle at high RPM
    if (this.prevThrottle > 0.45 && load < 0.12 && rpmClamped > 3400 && this.crackleTimer <= 0) {
      this.crackleTimer = 0.08 + Math.abs(this.rand()) * 0.25;
      this.exhaustEnv = 0.85;
    }
    this.prevThrottle = this.prevThrottle * 0.85 + load * 0.15;

    for (let i = 0; i < n; i++) {
      const white = this.rand();

      if (this.stateMode === 1) {
        // Real Starter Motor + Cylinder Compression Cranking
        this.starterPhase = (this.starterPhase + 430 / sr) % 1;
        this.crankPhase = (this.crankPhase + 5.2 / sr) % 1;
        const compPulse = Math.exp(-this.crankPhase * 6.5) * 0.85;
        const pinion = Math.sin(this.starterPhase * Math.PI * 2) * 0.22 +
          Math.sin(this.starterPhase * Math.PI * 4) * 0.14;
        const starterSample = (compPulse * (0.65 + white * 0.25) + pinion * (0.45 + 0.55 * compPulse)) * 0.65;
        const s = Math.tanh(starterSample * 1.4) * this.masterVol;
        chL[i] = s;
        if (chR !== chL) chR[i] = s;
        continue;
      }

      // Running combustion synthesis
      const jitter = 1 + Math.sin(this.crankPhase * Math.PI * 6.283) * this.lopeJitter * (1 - load * 0.45);
      this.phase = (this.phase + (firingFreq * jitter) / sr) % 1;
      this.crankPhase = (this.crankPhase + revFreq / sr) % 1;

      // Cylinder combustion pressure wave (sharp ignition rise + exponential exhaust decay)
      const cylPulse = Math.exp(-this.phase * (3.6 - load * 1.1)) * Math.sin(this.phase * Math.PI);
      const subPulse = Math.sin(this.crankPhase * Math.PI * 2) * 0.55 + Math.sin(this.crankPhase * Math.PI * 4) * 0.45;
      const harmonic2 = Math.sin(this.phase * Math.PI * 4) * 0.42 + Math.sin(this.phase * Math.PI * 6) * 0.24;

      const bodySig =
        subPulse * this.subBassMix * (0.55 + 0.45 * load) +
        cylPulse * this.midGrowlMix * (0.6 + 0.95 * load) +
        harmonic2 * this.headerRaspMix * (0.25 + 0.85 * load);

      // Intake & exhaust air turbulence modulated by combustion pulse
      const airNoise = white * (0.14 + 0.36 * load) * (0.4 + 0.6 * cylPulse);

      // Straight-cut FIA GT1 sequential gearbox whine
      let gearWhine = 0;
      if (this.speedKmh > 6 && this.garageSoft < 0.5) {
        const wf = 180 + this.speedKmh * 11.5;
        this.whinePhase = (this.whinePhase + wf / sr) % 1;
        gearWhine = Math.sin(this.whinePhase * Math.PI * 2) * this.whineGain * Math.min(1, this.speedKmh / 140) * (0.35 + 0.65 * load);
      }

      // Overrun crackles & gearshift exhaust bark
      let pops = 0;
      if (this.crackleTimer > 0) {
        this.crackleTimer -= 1 / sr;
        if (Math.abs(white) > 0.945 && this.exhaustEnv < 0.2) {
          this.exhaustEnv = 0.75;
        }
      }
      if (this.exhaustEnv > 0.005 || this.shiftPopEnv > 0.005) {
        const e = Math.max(this.exhaustEnv, this.shiftPopEnv);
        pops = (white * 0.65 + Math.sin(this.phase * Math.PI * 2) * 0.55) * e * 0.9;
        this.exhaustEnv *= Math.exp(-38 / sr);
        this.shiftPopEnv *= Math.exp(-26 / sr);
      }

      // Tire drift / scrub squeal
      let tireSq = 0;
      if (this.slip > 0.05 && this.garageSoft < 0.5) {
        this.starterPhase = (this.starterPhase + (720 + this.slip * 480) / sr) % 1;
        tireSq = (Math.sin(this.starterPhase * Math.PI * 2) * 0.6 + white * 0.4) * this.slip * 0.22;
      }

      const rawMix = bodySig + airNoise + gearWhine + pops + tireSq;

      // Dynamic exhaust lowpass filter tracks throttle + RPM smoothly
      const cutoffNorm = this.garageSoft > 0.5
        ? 0.065
        : Math.min(0.42, 0.055 + (rpmClamped / 8000) * 0.18 + load * 0.16);
      this.lp1 += (rawMix - this.lp1) * cutoffNorm;
      this.lp2 += (this.lp1 - this.lp2) * (cutoffNorm * 1.15);

      const shaped = Math.tanh(this.lp2 * (1.25 + load * 0.85)) * this.masterVol;
      chL[i] = shaped;
      if (chR !== chL) chR[i] = shaped;
    }

    return true;
  }
}
registerProcessor('combustion-engine-proc', CombustionEngineProcessor);
`;

export class CarAudioEngine {
  private ctx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private fallbackGain: GainNode | null = null;
  private fallbackOscA: OscillatorNode | null = null;
  private fallbackOscB: OscillatorNode | null = null;
  private fallbackFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;

  private profile: EngineSoundProfile = 'gtr_gt1_vk56_v8';
  private initialized = false;
  private workletFailed = false;
  private muted = false;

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
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => {});
    }

    if (this.initialized) return;
    this.initialized = true;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.72;
    this.masterGain.connect(this.ctx.destination);

    if (this.ctx.audioWorklet && !this.workletFailed) {
      try {
        const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        await this.ctx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);

        this.workletNode = new AudioWorkletNode(this.ctx, 'combustion-engine-proc', {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        });
        this.workletNode.connect(this.masterGain);
        this.applyProfile(this.profile);
        return;
      } catch {
        this.workletFailed = true;
      }
    }

    // Fallback harmonic bank if AudioWorklet is blocked in sandboxed environments
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    filter.Q.value = 1.8;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    const oscA = this.ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 58;

    const oscB = this.ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.value = 29;

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    oscA.start();
    oscB.start();

    this.fallbackFilter = filter;
    this.fallbackGain = gain;
    this.fallbackOscA = oscA;
    this.fallbackOscB = oscB;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
  }

  public setProfile(profile: EngineSoundProfile): void {
    this.profile = profile;
    this.applyProfile(profile);
  }

  private applyProfile(profile: EngineSoundProfile): void {
    const p = ENGINE_PROFILES[profile] ?? ENGINE_PROFILES.gtr_gt1_vk56_v8;
    if (this.workletNode) {
      this.workletNode.port.postMessage({
        type: 'profile',
        pulsesPerRev: p.pulsesPerRev,
        lopeJitter: p.lopeJitter,
        subBassMix: p.subBassMix,
        midGrowlMix: p.midGrowlMix,
        headerRaspMix: p.headerRaspMix,
        whineGain: p.whineGain,
      });
    }
  }

  public update(params: {
    ignition: EngineIgnitionState;
    rpm: number;
    throttle: number;
    speedKmh: number;
    slip: number;
    garageSoftMode: boolean;
  }): void {
    if (!this.ctx || !this.initialized) return;

    const stateMode =
      params.ignition === 'off' ? 0 : params.ignition === 'cranking' ? 1 : 2;
    const masterVol = params.garageSoftMode ? 0.14 : 0.44;

    if (this.workletNode) {
      this.workletNode.port.postMessage({
        type: 'params',
        rpm: params.rpm,
        throttle: params.throttle,
        speedKmh: params.speedKmh,
        slip: params.slip,
        stateMode,
        garageSoft: params.garageSoftMode ? 1 : 0,
        masterVol,
      });
      return;
    }

    if (this.fallbackGain && this.fallbackOscA && this.fallbackOscB && this.fallbackFilter) {
      const now = this.ctx.currentTime;
      if (stateMode === 0) {
        this.fallbackGain.gain.setTargetAtTime(0, now, 0.04);
      } else {
        const p = ENGINE_PROFILES[this.profile] ?? ENGINE_PROFILES.gtr_gt1_vk56_v8;
        const fund = (params.rpm / 60) * p.pulsesPerRev;
        this.fallbackOscA.frequency.setTargetAtTime(fund, now, 0.02);
        this.fallbackOscB.frequency.setTargetAtTime(fund * 0.5, now, 0.02);
        this.fallbackFilter.frequency.setTargetAtTime(
          params.garageSoftMode ? 240 : 280 + params.rpm * 0.24 + params.throttle * 600,
          now,
          0.03,
        );
        const vol = params.garageSoftMode ? 0.07 : 0.18 + params.throttle * 0.14;
        this.fallbackGain.gain.setTargetAtTime(vol, now, 0.04);
      }
    }
  }

  public triggerShiftPop(): void {
    if (this.workletNode) {
      this.workletNode.port.postMessage({ type: 'shiftPop' });
    }
  }

  public triggerImpact(severity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const s = Math.min(1, Math.max(0.15, severity));
    const now = this.ctx.currentTime;

    // Punchy low chassis thud + metallic body crunch burst
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45 * s, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public dispose(): void {
    try {
      this.workletNode?.disconnect();
      this.fallbackOscA?.stop();
      this.fallbackOscB?.stop();
      this.fallbackGain?.disconnect();
      this.masterGain?.disconnect();
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close();
      }
    } catch {
      // Ignore cleanup failures
    }
    this.workletNode = null;
    this.fallbackGain = null;
    this.fallbackOscA = null;
    this.fallbackOscB = null;
    this.fallbackFilter = null;
    this.masterGain = null;
    this.ctx = null;
    this.initialized = false;
  }
}

export const carAudioEngine = new CarAudioEngine();
