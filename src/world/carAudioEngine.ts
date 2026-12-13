import type {
  EngineIgnitionState,
  EngineSoundProfile,
  VehicleAudioClips,
} from './vehicleCapabilities';

/**
 * Single-Voice BMW M2 CS (S58 3.0L Twin-Turbo Inline-6) Acoustic Engine.
 *
 * - Zero fake background loops, voices, or music.
 * - Zero conflicting dual-MP3 loops fighting each other.
 * - Completely silent when ignition === 'off' or page is hidden.
 * - Crisp mechanical starter crank -> loud sweet cold-start fire bark ->
 *   clean cut down into a rich, phone-speaker-audible "boiling" idle ->
 *   full-range Inline-6 pull, twin-turbo boost spool, blow-off flutter,
 *   and exhaust fire pops/crackles on shifts & overrun.
 */
export class CarAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private bodyFormant: BiquadFilterNode | null = null;
  private presenceFormant: BiquadFilterNode | null = null;
  private exhaustLowpass: BiquadFilterNode | null = null;
  private exhaustDrive: WaveShaperNode | null = null;

  // Unified continuous engine nodes (active ONLY while cranking/running)
  private nodesActive = false;
  private engineBus: GainNode | null = null;
  private fireOsc: OscillatorNode | null = null;
  private fireGain: GainNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private subGain: GainNode | null = null;
  private octaveOsc: OscillatorNode | null = null;
  private octaveGain: GainNode | null = null;
  private turbSrc: AudioBufferSourceNode | null = null;
  private turbFilter: BiquadFilterNode | null = null;
  private turbGain: GainNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private boilLfo: OscillatorNode | null = null;
  private boilPitchGain: GainNode | null = null;
  private boilAmpGain: GainNode | null = null;

  // Cached procedural buffers & waves
  private i6Wave: PeriodicWave | null = null;
  private octaveWave: PeriodicWave | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private shaperCurve: Float32Array<ArrayBuffer> | null = null;

  private profile: EngineSoundProfile = 'bmw_m2_cs_s58_i6';
  private idleRpm = 780;
  private redlineRpm = 7200;

  private prevIgnition: EngineIgnitionState = 'off';
  private crankStartedAt = 0;
  private lastCrankPulseIdx = -1;
  private prevThrottle = 0;
  private boostPressure = 0;
  private lastPopMs = 0;
  private lastBlowOffMs = 0;
  private initialized = false;
  private muted = false;
  private suspendedByVisibility = false;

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
      this.compressor.threshold.value = -10;
      this.compressor.knee.value = 8;
      this.compressor.ratio.value = 5.5;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.12;
      this.compressor.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.92;
      this.masterGain.connect(this.compressor);

      // Chesty low-mid exhaust body
      this.bodyFormant = this.ctx.createBiquadFilter();
      this.bodyFormant.type = 'peaking';
      this.bodyFormant.frequency.value = 185;
      this.bodyFormant.Q.value = 0.85;
      this.bodyFormant.gain.value = 4.2;
      this.bodyFormant.connect(this.masterGain);

      // Midrange exhaust presence so idle & revs read clearly on phone speakers
      this.presenceFormant = this.ctx.createBiquadFilter();
      this.presenceFormant.type = 'peaking';
      this.presenceFormant.frequency.value = 580;
      this.presenceFormant.Q.value = 0.85;
      this.presenceFormant.gain.value = 4.8;
      this.presenceFormant.connect(this.bodyFormant);

      this.exhaustLowpass = this.ctx.createBiquadFilter();
      this.exhaustLowpass.type = 'lowpass';
      this.exhaustLowpass.frequency.value = 1550;
      this.exhaustLowpass.Q.value = 1.05;
      this.exhaustLowpass.connect(this.presenceFormant);

      this.shaperCurve = this.buildWarmExhaustCurve(1.65);
      this.exhaustDrive = this.ctx.createWaveShaper();
      this.exhaustDrive.curve = this.shaperCurve;
      this.exhaustDrive.oversample = '2x';
      this.exhaustDrive.connect(this.exhaustLowpass);

      this.i6Wave = this.buildInline6Wave(this.ctx, false);
      this.octaveWave = this.buildInline6Wave(this.ctx, true);
      this.noiseBuffer = this.buildExhaustNoiseBuffer(this.ctx);
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : 0.92,
        this.ctx.currentTime,
        0.03,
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
      this.stopEngineNodes(true);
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
    this.profile = profile;
    if (rpmRange) {
      this.idleRpm = rpmRange.idleRpm;
      this.redlineRpm = rpmRange.redlineRpm;
    }
  }

  private buildWarmExhaustCurve(drive: number): Float32Array<ArrayBuffer> {
    const n = 2048;
    const buf = new ArrayBuffer(n * 4);
    const curve = new Float32Array(buf);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      // Subtle asymmetric soft-clip saturation mimics exhaust pulse harmonics
      curve[i] = Math.tanh((x + 0.08 * x * x) * drive);
    }
    return curve;
  }

  private buildInline6Wave(ctx: AudioContext, overtoneFocus: boolean): PeriodicWave {
    // 16 harmonics shaped for smooth, throaty BMW S58 Inline-6 combustion
    const real = new Float32Array(17);
    const imag = new Float32Array(17);
    const weights = overtoneFocus
      ? [0, 0.35, 0.85, 0.65, 0.48, 0.28, 0.36, 0.16, 0.22, 0.11, 0.12, 0.06, 0.07, 0.03, 0.03, 0.015, 0.01]
      : [0, 1.0, 0.78, 0.56, 0.42, 0.22, 0.3, 0.12, 0.18, 0.08, 0.09, 0.04, 0.05, 0.025, 0.02, 0.01, 0.008];
    for (let k = 1; k < weights.length; k++) {
      imag[k] = weights[k];
      real[k] = (k % 2 === 0 ? 0.18 : -0.09) * weights[k];
    }
    return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
  }

  private buildExhaustNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Warm pink/brown exhaust turbulence noise (loop-safe crossfade)
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.996 * b0 + white * 0.055;
      b1 = 0.975 * b1 + white * 0.115;
      b2 = 0.86 * b2 + white * 0.18;
      data[i] = (b0 + b1 + b2) * 0.55;
    }
    // Zero-seam crossfade across last 2048 samples
    const fade = 2048;
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      const tailIdx = len - fade + i;
      data[i] = data[i] * t + data[tailIdx] * (1 - t);
    }
    return buf;
  }

  private startEngineNodes(): void {
    if (!this.ctx || !this.exhaustDrive || this.nodesActive) return;

    const now = this.ctx.currentTime;
    const baseFireHz = (this.idleRpm / 60) * 3;

    const bus = this.ctx.createGain();
    bus.gain.setValueAtTime(0.0001, now);
    bus.connect(this.exhaustDrive);

    const fireGain = this.ctx.createGain();
    fireGain.gain.setValueAtTime(0.55, now);
    fireGain.connect(bus);

    const fireOsc = this.ctx.createOscillator();
    if (this.i6Wave) fireOsc.setPeriodicWave(this.i6Wave);
    fireOsc.frequency.setValueAtTime(baseFireHz, now);
    fireOsc.connect(fireGain);

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.32, now);
    subGain.connect(bus);

    const subOsc = this.ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(baseFireHz * 0.5, now);
    subOsc.connect(subGain);

    const octaveGain = this.ctx.createGain();
    octaveGain.gain.setValueAtTime(0.16, now);
    octaveGain.connect(bus);

    const octaveOsc = this.ctx.createOscillator();
    if (this.octaveWave) octaveOsc.setPeriodicWave(this.octaveWave);
    octaveOsc.frequency.setValueAtTime(baseFireHz * 2, now);
    octaveOsc.connect(octaveGain);

    // Exhaust gas flow turbulence ("boiling" wet burble layer)
    const turbFilter = this.ctx.createBiquadFilter();
    turbFilter.type = 'bandpass';
    turbFilter.frequency.setValueAtTime(240, now);
    turbFilter.Q.setValueAtTime(1.7, now);

    const turbGain = this.ctx.createGain();
    turbGain.gain.setValueAtTime(0.24, now);
    turbFilter.connect(turbGain);
    turbGain.connect(bus);

    const turbSrc = this.ctx.createBufferSource();
    if (this.noiseBuffer) turbSrc.buffer = this.noiseBuffer;
    turbSrc.loop = true;
    turbSrc.connect(turbFilter);

    // Twin-turbo compressor spool whistle (audible under boost)
    const turboGain = this.ctx.createGain();
    turboGain.gain.setValueAtTime(0, now);
    if (this.masterGain) turboGain.connect(this.masterGain);

    const turboOsc = this.ctx.createOscillator();
    turboOsc.type = 'sine';
    turboOsc.frequency.setValueAtTime(1900, now);
    turboOsc.connect(turboGain);

    // Organic cam-chop LFO for realistic boiling idle pulse
    const boilLfo = this.ctx.createOscillator();
    boilLfo.type = 'sine';
    boilLfo.frequency.setValueAtTime(8.2, now);

    const boilPitchGain = this.ctx.createGain();
    boilPitchGain.gain.setValueAtTime(1.15, now);
    boilLfo.connect(boilPitchGain);
    boilPitchGain.connect(fireOsc.frequency);

    const boilAmpGain = this.ctx.createGain();
    boilAmpGain.gain.setValueAtTime(0.08, now);
    boilLfo.connect(boilAmpGain);
    boilAmpGain.connect(turbGain.gain);

    fireOsc.start(now);
    subOsc.start(now);
    octaveOsc.start(now);
    turbSrc.start(now);
    turboOsc.start(now);
    boilLfo.start(now);

    this.engineBus = bus;
    this.fireOsc = fireOsc;
    this.fireGain = fireGain;
    this.subOsc = subOsc;
    this.subGain = subGain;
    this.octaveOsc = octaveOsc;
    this.octaveGain = octaveGain;
    this.turbSrc = turbSrc;
    this.turbFilter = turbFilter;
    this.turbGain = turbGain;
    this.turboOsc = turboOsc;
    this.turboGain = turboGain;
    this.boilLfo = boilLfo;
    this.boilPitchGain = boilPitchGain;
    this.boilAmpGain = boilAmpGain;
    this.nodesActive = true;
  }

  private stopEngineNodes(immediate = false): void {
    if (!this.nodesActive) return;
    this.nodesActive = false;

    const bus = this.engineBus;
    const fireOsc = this.fireOsc;
    const subOsc = this.subOsc;
    const octaveOsc = this.octaveOsc;
    const turbSrc = this.turbSrc;
    const turboOsc = this.turboOsc;
    const boilLfo = this.boilLfo;
    const toDisconnect: (AudioNode | null)[] = [
      this.fireGain,
      this.subGain,
      this.octaveGain,
      this.turbFilter,
      this.turbGain,
      this.turboGain,
      this.boilPitchGain,
      this.boilAmpGain,
      bus,
    ];

    this.engineBus = null;
    this.fireOsc = null;
    this.fireGain = null;
    this.subOsc = null;
    this.subGain = null;
    this.octaveOsc = null;
    this.octaveGain = null;
    this.turbSrc = null;
    this.turbFilter = null;
    this.turbGain = null;
    this.turboOsc = null;
    this.turboGain = null;
    this.boilLfo = null;
    this.boilPitchGain = null;
    this.boilAmpGain = null;

    const stopAt =
      this.ctx && !immediate ? this.ctx.currentTime + 0.09 : this.ctx?.currentTime ?? 0;
    if (bus && this.ctx && !immediate) {
      bus.gain.cancelScheduledValues(this.ctx.currentTime);
      bus.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.025);
    }

    const cleanup = () => {
      for (const osc of [fireOsc, subOsc, octaveOsc, turbSrc, turboOsc, boilLfo]) {
        try {
          osc?.stop();
          osc?.disconnect();
        } catch {
          // Ignore
        }
      }
      for (const node of toDisconnect) {
        try {
          node?.disconnect();
        } catch {
          // Ignore
        }
      }
    };

    if (immediate || !this.ctx) {
      cleanup();
    } else {
      window.setTimeout(cleanup, Math.max(40, (stopAt - this.ctx.currentTime) * 1000 + 35));
    }
  }

  /**
   * Short crisp starter pinion whine + compression pulse ("chug") during cranking.
   */
  private triggerCrankPulse(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Starter pinion electrical/gear whine
    const whine = this.ctx.createOscillator();
    whine.type = 'triangle';
    whine.frequency.setValueAtTime(280, now);
    whine.frequency.linearRampToValueAtTime(360, now + 0.065);
    whine.frequency.linearRampToValueAtTime(295, now + 0.11);

    const whineFilter = this.ctx.createBiquadFilter();
    whineFilter.type = 'bandpass';
    whineFilter.frequency.setValueAtTime(420, now);
    whineFilter.Q.setValueAtTime(2.2, now);

    const whineGain = this.ctx.createGain();
    whineGain.gain.setValueAtTime(0.001, now);
    whineGain.gain.linearRampToValueAtTime(0.28, now + 0.02);
    whineGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    whine.connect(whineFilter);
    whineFilter.connect(whineGain);
    whineGain.connect(this.masterGain);
    whine.start(now);
    whine.stop(now + 0.13);

    // Compression cylinder thump
    const chug = this.ctx.createOscillator();
    chug.type = 'sine';
    chug.frequency.setValueAtTime(115, now);
    chug.frequency.exponentialRampToValueAtTime(52, now + 0.09);

    const chugGain = this.ctx.createGain();
    chugGain.gain.setValueAtTime(0.001, now);
    chugGain.gain.linearRampToValueAtTime(0.42, now + 0.015);
    chugGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    chug.connect(chugGain);
    chugGain.connect(this.masterGain);
    chug.start(now);
    chug.stop(now + 0.11);

    chug.onended = () => {
      whine.disconnect();
      whineFilter.disconnect();
      whineGain.disconnect();
      chug.disconnect();
      chugGain.disconnect();
    };
  }

  /**
   * Sweet cold-start ignition exhaust flare burst right as the engine catches,
   * then decays cleanly into the unified boiling idle (no overlapping loop!).
   */
  private triggerColdStartBark(): void {
    if (!this.ctx || !this.masterGain || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, now);
    bp.frequency.exponentialRampToValueAtTime(760, now + 0.1);
    bp.frequency.exponentialRampToValueAtTime(240, now + 0.42);
    bp.Q.setValueAtTime(1.3, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.46, now + 0.045);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.46);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.48);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      g.disconnect();
    };
  }

  private triggerBlowOff(strength: number): void {
    if (!this.ctx || !this.masterGain || this.muted || !this.noiseBuffer) return;
    const nowMs = performance.now();
    if (nowMs - this.lastBlowOffMs < 480) return;
    this.lastBlowOffMs = nowMs;

    const now = this.ctx.currentTime;
    const amt = Math.min(1, Math.max(0.2, strength));
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3200, now);
    bp.frequency.exponentialRampToValueAtTime(1350, now + 0.22);
    bp.Q.setValueAtTime(3.2, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18 * amt, now + 0.025);
    g.gain.setValueAtTime(0.07 * amt, now + 0.09);
    g.gain.linearRampToValueAtTime(0.13 * amt, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.25);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      g.disconnect();
    };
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
    const { ignition, rpm, throttle, garageSoftMode, inGear = false, sportMode = false } = params;

    // Never run any background loop in garage or when ignition is OFF
    if (ignition === 'off' || garageSoftMode) {
      this.stopEngineNodes(false);
      this.prevIgnition = 'off';
      this.lastCrankPulseIdx = -1;
      this.prevThrottle = 0;
      this.boostPressure = 0;
      return;
    }

    // Cranking stage: crisp starter motor crank pulses ONLY (no clashing idle loop underneath)
    if (ignition === 'cranking') {
      if (this.prevIgnition !== 'cranking') {
        this.crankStartedAt = now;
        this.lastCrankPulseIdx = -1;
      }
      this.stopEngineNodes(true);
      const elapsed = now - this.crankStartedAt;
      const pulseIdx = Math.floor(elapsed / 0.135);
      if (pulseIdx > this.lastCrankPulseIdx && pulseIdx < 4) {
        this.lastCrankPulseIdx = pulseIdx;
        this.triggerCrankPulse();
      }
      this.prevIgnition = 'cranking';
      return;
    }

    // Running stage: single cohesive Inline-6 voice
    this.startEngineNodes();
    if (this.prevIgnition === 'cranking') {
      this.triggerColdStartBark();
    }

    if (
      !this.engineBus ||
      !this.fireOsc ||
      !this.fireGain ||
      !this.subOsc ||
      !this.subGain ||
      !this.octaveOsc ||
      !this.octaveGain ||
      !this.turbFilter ||
      !this.turbGain ||
      !this.turboOsc ||
      !this.turboGain ||
      !this.boilLfo ||
      !this.boilPitchGain ||
      !this.boilAmpGain ||
      !this.exhaustLowpass ||
      !this.presenceFormant
    ) {
      return;
    }

    const safeRpm = Math.max(this.idleRpm * 0.85, Math.min(this.redlineRpm + 250, rpm));
    const rpmNorm = Math.min(
      1,
      Math.max(0, (safeRpm - this.idleRpm) / Math.max(1200, this.redlineRpm - this.idleRpm)),
    );
    const load = Math.min(1, Math.max(0, throttle));

    // Smooth twin-turbo boost spool (stronger when pulling in gear)
    const targetBoost =
      load > 0.25 && rpmNorm > 0.14
        ? Math.min(1, load * (0.45 + rpmNorm * 0.65) * (inGear ? 1.15 : 0.72))
        : 0;
    const prevBoost = this.boostPressure;
    this.boostPressure += (targetBoost - this.boostPressure) * (targetBoost > prevBoost ? 0.12 : 0.08);

    // Diverter blow-off + overrun fire pops when lifting off throttle at high boost/RPM
    if (this.prevThrottle > 0.5 && load < 0.1) {
      if (prevBoost > 0.35) {
        this.triggerBlowOff(prevBoost);
      }
      if (safeRpm > this.idleRpm + 1600) {
        this.triggerShiftPop(sportMode ? 1.0 : 0.75);
      }
    }
    this.prevThrottle = this.prevThrottle * 0.78 + load * 0.22;

    // Inline-6 firing frequency: 3 combustion strokes per crankshaft revolution
    const firingHz = Math.max(28, (safeRpm / 60) * 3);

    this.fireOsc.frequency.setTargetAtTime(firingHz, now, 0.025);
    this.subOsc.frequency.setTargetAtTime(firingHz * 0.5, now, 0.025);
    this.octaveOsc.frequency.setTargetAtTime(firingHz * 2.0, now, 0.025);

    // At idle, "boiling" cam chop (~8Hz) pulses gently; smooths out cleanly as RPM climbs
    const idleMix = Math.max(0, 1 - rpmNorm * 3.2);
    this.boilLfo.frequency.setTargetAtTime(7.6 + rpmNorm * 6.0, now, 0.06);
    this.boilPitchGain.gain.setTargetAtTime(idleMix * 1.35 + 0.25, now, 0.05);
    this.boilAmpGain.gain.setTargetAtTime(idleMix * 0.1 + 0.02, now, 0.05);

    // Voice balance: chesty + boiling at idle, aggressive metallic growl under throttle & RPM
    const loadLift = load * (inGear ? 0.24 : 0.16);
    const overallGain = 0.56 + rpmNorm * 0.28 + loadLift;
    this.engineBus.gain.setTargetAtTime(overallGain, now, 0.03);

    this.fireGain.gain.setTargetAtTime(0.62 - rpmNorm * 0.14, now, 0.04);
    this.subGain.gain.setTargetAtTime(0.38 - rpmNorm * 0.2, now, 0.04);
    this.octaveGain.gain.setTargetAtTime(0.18 + rpmNorm * 0.44 + load * 0.18, now, 0.04);

    // Wet boiling exhaust turbulence tracks firing order
    const turbCenterHz = Math.min(1850, Math.max(195, firingHz * 3.6 + load * 260));
    this.turbFilter.frequency.setTargetAtTime(turbCenterHz, now, 0.04);
    this.turbGain.gain.setTargetAtTime(0.24 + idleMix * 0.08 + load * 0.16, now, 0.04);

    // Twin-turbo compressor whistle
    const turboHz = 1850 + this.boostPressure * 2250 + rpmNorm * 550;
    this.turboOsc.frequency.setTargetAtTime(turboHz, now, 0.05);
    this.turboGain.gain.setTargetAtTime(
      Math.max(0, (this.boostPressure - 0.18) * (inGear ? 0.095 : 0.05)),
      now,
      0.05,
    );

    // Open exhaust resonance & presence as RPM and load increase
    const cutoffHz =
      this.profile === 'bmw_m2_cs_s58_i6'
        ? 1500 + rpmNorm * 3100 + load * 1100
        : 1700 + rpmNorm * 3400 + load * 1200;
    this.exhaustLowpass.frequency.setTargetAtTime(cutoffHz, now, 0.04);
    this.presenceFormant.gain.setTargetAtTime(4.5 + load * 3.0 + rpmNorm * 1.5, now, 0.05);

    this.prevIgnition = 'running';
  }

  /**
   * Exhaust fire crackle / gearshift pop ("the sound of the fire").
   */
  public triggerShiftPop(intensity = 0.85): void {
    if (!this.ctx || !this.masterGain || this.muted || !this.noiseBuffer) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastPopMs < 190) return;
    this.lastPopMs = nowMs;

    const now = this.ctx.currentTime;
    const amp = Math.min(1.15, Math.max(0.35, intensity));

    // Fire 1-2 crisp staggered exhaust pops
    const hits = amp > 0.78 ? [0, 0.075] : [0];
    for (let i = 0; i < hits.length; i++) {
      const t = now + hits[i];
      const decay = i === 0 ? 0.11 : 0.085;
      const hitAmp = (i === 0 ? 0.55 : 0.36) * amp;

      // Sharp exhaust crack
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(820 + Math.random() * 540, t);
      bp.Q.setValueAtTime(1.9, t);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(hitAmp, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + decay);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(t);
      src.stop(t + decay + 0.02);

      // Low exhaust pipe boom
      const boom = this.ctx.createOscillator();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(135, t);
      boom.frequency.exponentialRampToValueAtTime(52, t + 0.085);

      const bg = this.ctx.createGain();
      bg.gain.setValueAtTime(0.38 * amp, t);
      bg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);

      boom.connect(bg);
      bg.connect(this.masterGain);
      boom.start(t);
      boom.stop(t + 0.1);

      boom.onended = () => {
        src.disconnect();
        bp.disconnect();
        g.disconnect();
        boom.disconnect();
        bg.disconnect();
      };
    }
  }

  public triggerImpact(severity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const s = Math.min(1, Math.max(0.15, severity));
    const now = this.ctx.currentTime;

    const dur = 0.2;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.exp(-i / (len * 0.25));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240 + s * 220, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5 * s, now);
    noiseSrc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    noiseSrc.start(now);
    noiseSrc.onended = () => {
      filter.disconnect();
      g.disconnect();
    };
  }

  public dispose(): void {
    this.stopEngineNodes(true);
    try {
      this.exhaustDrive?.disconnect();
      this.exhaustLowpass?.disconnect();
      this.presenceFormant?.disconnect();
      this.bodyFormant?.disconnect();
      this.masterGain?.disconnect();
      this.compressor?.disconnect();
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close();
      }
    } catch {
      // Ignore cleanup failures
    }
    this.exhaustDrive = null;
    this.exhaustLowpass = null;
    this.presenceFormant = null;
    this.bodyFormant = null;
    this.masterGain = null;
    this.compressor = null;
    this.ctx = null;
    this.initialized = false;
  }
}

export const carAudioEngine = new CarAudioEngine();
