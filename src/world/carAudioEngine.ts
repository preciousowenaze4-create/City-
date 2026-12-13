import type {
  EngineIgnitionState,
  EngineSoundProfile,
  VehicleAudioClips,
} from './vehicleCapabilities';

type StemKey = 'idle' | 'onLow' | 'onHigh' | 'offLow' | 'offHigh' | 'limiter';

interface LoopVoice {
  src: AudioBufferSourceNode;
  gain: GainNode;
  refRpm: number;
}

const DEFAULT_CLIPS: VehicleAudioClips = {
  start: '/audio/vehicles/bmw_m2_cs/start.wav',
  idle: '/audio/vehicles/bmw_m2_cs/idle.wav',
  onLow: '/audio/vehicles/bmw_m2_cs/on_low.wav',
  onHigh: '/audio/vehicles/bmw_m2_cs/on_high.wav',
  offLow: '/audio/vehicles/bmw_m2_cs/off_low.wav',
  offHigh: '/audio/vehicles/bmw_m2_cs/off_high.wav',
  limiter: '/audio/vehicles/bmw_m2_cs/limiter.wav',
  pop: '/audio/vehicles/bmw_m2_cs/pop.wav',
  stemRpms: {
    idle: 780,
    onLow: 2850,
    onHigh: 5900,
    offLow: 3000,
    offHigh: 6100,
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Equal-power crossfade helper (0..1 across [start, end]).
 * Returns [highGain, lowGain] summing in power to 1.0.
 */
function equalPowerFade(value: number, start: number, end: number): [number, number] {
  const x = clamp((value - start) / Math.max(1e-5, end - start), 0, 1);
  return [
    Math.cos((1 - x) * 0.5 * Math.PI),
    Math.cos(x * 0.5 * Math.PI),
  ];
}

/**
 * Real Multi-Band Recorded Car Audio Engine.
 *
 * - Plays authentic recorded `.wav` vehicle stems (zero synthetic engine oscillators).
 * - Zero fake background/garage loops: 100% silent when ignition === 'off', in garage, or hidden.
 * - Clean startup handoff: plays recorded `start` clip once with zero overlapping idle underneath,
 *   then crossfades smoothly into recorded `idle` as the cold-start bark settles.
 * - Real load & RPM crossfading across Idle <-> On-Throttle (Low/High) <-> Off-Throttle Decel (Low/High)
 *   plus real rev-limiter clip, real exhaust fire pops, and real tire-slip scrub during drifts.
 */
export class CarAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private engineBus: GainNode | null = null;
  private exhaustFilter: BiquadFilterNode | null = null;

  private profile: EngineSoundProfile = 'bmw_m2_cs_s58_i6';
  private clips: VehicleAudioClips = DEFAULT_CLIPS;
  private clipSetKey = '';
  private idleRpm = 780;
  private redlineRpm = 7200;

  private buffers = new Map<string, AudioBuffer>();
  private loadingUrls = new Set<string>();

  // Continuous loop voices (active ONLY while running)
  private loopVoices: Partial<Record<StemKey, LoopVoice>> = {};
  private activeStartSrc: AudioBufferSourceNode | null = null;
  private activeStartGain: GainNode | null = null;

  // Tire screech noise buffer (only active when sliding/drifting)
  private tireNoiseBuffer: AudioBuffer | null = null;
  private tireSrc: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  private prevIgnition: EngineIgnitionState = 'off';
  private runningStartedAt = 0;
  private prevThrottle = 0;
  private smoothedLoad = 0;
  private boostEnergy = 0;
  private lastPopMs = 0;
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
      this.compressor.threshold.value = -9;
      this.compressor.knee.value = 10;
      this.compressor.ratio.value = 4.5;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.14;
      this.compressor.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.96;
      this.masterGain.connect(this.compressor);

      this.exhaustFilter = this.ctx.createBiquadFilter();
      this.exhaustFilter.type = 'lowpass';
      this.exhaustFilter.frequency.value = 6400;
      this.exhaustFilter.Q.value = 0.6;
      this.exhaustFilter.connect(this.masterGain);

      this.engineBus = this.ctx.createGain();
      this.engineBus.gain.value = 0.0001;
      this.engineBus.connect(this.exhaustFilter);

      this.tireNoiseBuffer = this.buildTireNoiseBuffer(this.ctx);
    }

    void this.preloadClips(this.clips);
  }

  private buildTireNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28;
      data[i] = last;
    }
    const fade = 1024;
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * t + data[len - fade + i] * (1 - t);
    }
    return buf;
  }

  private async preloadClips(clips: VehicleAudioClips): Promise<void> {
    if (!this.ctx) return;
    const key = JSON.stringify(clips);
    this.clipSetKey = key;

    const urls = [
      clips.start,
      clips.idle,
      clips.onLow,
      clips.onHigh,
      clips.offLow,
      clips.offHigh,
      clips.limiter,
      clips.pop,
    ].filter((u): u is string => Boolean(u));

    await Promise.all(urls.map((u) => this.loadBuffer(u)));
  }

  private async loadBuffer(url: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return null;
    const cached = this.buffers.get(url);
    if (cached) return cached;
    if (this.loadingUrls.has(url)) return null;

    this.loadingUrls.add(url);
    try {
      const resp = await fetch(url);
      if (!resp.ok) return null;
      const arr = await resp.arrayBuffer();
      const decoded = await this.ctx.decodeAudioData(arr);
      this.buffers.set(url, decoded);
      return decoded;
    } catch {
      return null;
    } finally {
      this.loadingUrls.delete(url);
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : 0.96,
        this.ctx.currentTime,
        0.025,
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
    clips?: VehicleAudioClips,
    rpmRange?: { idleRpm: number; redlineRpm: number },
  ): void {
    this.profile = profile;
    if (rpmRange) {
      this.idleRpm = rpmRange.idleRpm;
      this.redlineRpm = rpmRange.redlineRpm;
    }
    if (clips) {
      const nextKey = JSON.stringify(clips);
      if (nextKey !== this.clipSetKey) {
        this.clips = clips;
        this.stopAllAudio(true);
        if (this.ctx) {
          void this.preloadClips(clips);
        }
      }
    }
  }

  private playStartClip(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.stopStartClip(true);

    const startUrl = this.clips.start;
    const buf = this.buffers.get(startUrl);
    if (!buf) {
      void this.loadBuffer(startUrl).then((loaded) => {
        if (loaded && this.prevIgnition === 'cranking') {
          this.playStartClip();
        }
      });
      return;
    }

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = false;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.95, now + 0.03);

    src.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);

    src.onended = () => {
      try {
        src.disconnect();
        gain.disconnect();
      } catch {
        // Ignore cleanup
      }
      if (this.activeStartSrc === src) {
        this.activeStartSrc = null;
        this.activeStartGain = null;
      }
    };

    this.activeStartSrc = src;
    this.activeStartGain = gain;
  }

  private stopStartClip(immediate = false): void {
    const src = this.activeStartSrc;
    const gain = this.activeStartGain;
    if (!src || !gain) return;
    this.activeStartSrc = null;
    this.activeStartGain = null;

    if (!this.ctx || immediate) {
      try {
        src.stop();
        src.disconnect();
        gain.disconnect();
      } catch {
        // Ignore
      }
      return;
    }

    const now = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0.0001, now, 0.055);
    window.setTimeout(() => {
      try {
        src.stop();
        src.disconnect();
        gain.disconnect();
      } catch {
        // Ignore
      }
    }, 240);
  }

  private ensureRunningVoices(): boolean {
    if (!this.ctx || !this.engineBus || !this.masterGain) return false;

    const stemMap: { key: StemKey; url?: string; refRpm: number }[] = [
      {
        key: 'idle',
        url: this.clips.idle,
        refRpm: this.clips.stemRpms?.idle ?? this.idleRpm,
      },
      {
        key: 'onLow',
        url: this.clips.onLow,
        refRpm: this.clips.stemRpms?.onLow ?? 2850,
      },
      {
        key: 'onHigh',
        url: this.clips.onHigh,
        refRpm: this.clips.stemRpms?.onHigh ?? 5900,
      },
      {
        key: 'offLow',
        url: this.clips.offLow,
        refRpm: this.clips.stemRpms?.offLow ?? 3000,
      },
      {
        key: 'offHigh',
        url: this.clips.offHigh,
        refRpm: this.clips.stemRpms?.offHigh ?? 6100,
      },
      {
        key: 'limiter',
        url: this.clips.limiter,
        refRpm: this.redlineRpm,
      },
    ];

    const now = this.ctx.currentTime;
    let readyCount = 0;

    for (const item of stemMap) {
      if (!item.url) continue;
      if (this.loopVoices[item.key]) {
        readyCount++;
        continue;
      }
      const buf = this.buffers.get(item.url);
      if (!buf) {
        void this.loadBuffer(item.url);
        continue;
      }

      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0, now);

      src.connect(gain);
      gain.connect(this.engineBus);
      // Slight staggered offset avoids phase flanging if stems share start points
      src.start(now, (readyCount * 0.13) % Math.max(0.1, buf.duration * 0.5));

      this.loopVoices[item.key] = {
        src,
        gain,
        refRpm: item.refRpm,
      };
      readyCount++;
    }

    if (!this.tireSrc && this.tireNoiseBuffer) {
      const tireFilter = this.ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.setValueAtTime(1450, now);
      tireFilter.Q.setValueAtTime(2.6, now);

      const tireGain = this.ctx.createGain();
      tireGain.gain.setValueAtTime(0, now);

      const tireSrc = this.ctx.createBufferSource();
      tireSrc.buffer = this.tireNoiseBuffer;
      tireSrc.loop = true;
      tireSrc.connect(tireFilter);
      tireFilter.connect(tireGain);
      tireGain.connect(this.masterGain);
      tireSrc.start(now);

      this.tireSrc = tireSrc;
      this.tireFilter = tireFilter;
      this.tireGain = tireGain;
    }

    return readyCount > 0;
  }

  private stopAllAudio(immediate = false): void {
    this.stopStartClip(immediate);

    const voices = Object.values(this.loopVoices);
    this.loopVoices = {};
    const tireSrc = this.tireSrc;
    const tireFilter = this.tireFilter;
    const tireGain = this.tireGain;
    this.tireSrc = null;
    this.tireFilter = null;
    this.tireGain = null;

    if (!this.ctx || immediate) {
      for (const v of voices) {
        if (!v) continue;
        try {
          v.src.stop();
          v.src.disconnect();
          v.gain.disconnect();
        } catch {
          // Ignore
        }
      }
      try {
        tireSrc?.stop();
        tireSrc?.disconnect();
        tireFilter?.disconnect();
        tireGain?.disconnect();
      } catch {
        // Ignore
      }
      if (this.engineBus && this.ctx) {
        this.engineBus.gain.setValueAtTime(0.0001, this.ctx.currentTime);
      }
      return;
    }

    const now = this.ctx.currentTime;
    if (this.engineBus) {
      this.engineBus.gain.cancelScheduledValues(now);
      this.engineBus.gain.setTargetAtTime(0.0001, now, 0.035);
    }
    if (tireGain) {
      tireGain.gain.cancelScheduledValues(now);
      tireGain.gain.setTargetAtTime(0, now, 0.03);
    }

    window.setTimeout(() => {
      for (const v of voices) {
        if (!v) continue;
        try {
          v.src.stop();
          v.src.disconnect();
          v.gain.disconnect();
        } catch {
          // Ignore
        }
      }
      try {
        tireSrc?.stop();
        tireSrc?.disconnect();
        tireFilter?.disconnect();
        tireGain?.disconnect();
      } catch {
        // Ignore
      }
    }, 180);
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

    // 100% silent in garage or when ignition is OFF (zero fake idle loops)
    if (ignition === 'off' || garageSoftMode) {
      if (this.prevIgnition !== 'off') {
        this.stopAllAudio(false);
      }
      this.prevIgnition = 'off';
      this.prevThrottle = 0;
      this.smoothedLoad = 0;
      this.boostEnergy = 0;
      return;
    }

    // Cranking stage: play real recorded cold-start clip cleanly ONCE without overlapping idle
    if (ignition === 'cranking') {
      if (this.prevIgnition !== 'cranking') {
        // Stop any running loops first, then fire recorded startup clip
        this.stopAllAudio(true);
        this.playStartClip();
      }
      this.prevIgnition = 'cranking';
      return;
    }

    // Running stage: ensure continuous multi-band real WAV loops are running
    if (this.prevIgnition === 'cranking') {
      this.runningStartedAt = now;
      // Gently let the final ~180ms tail of start.wav hand off into idle.wav
      this.stopStartClip(false);
    }
    this.ensureRunningVoices();
    this.prevIgnition = 'running';

    if (!this.engineBus || !this.exhaustFilter) return;

    const safeRpm = clamp(rpm, this.idleRpm * 0.85, this.redlineRpm + 250);
    const loadInput = clamp(throttle, 0, 1);
    this.smoothedLoad += (loadInput - this.smoothedLoad) * (loadInput > this.smoothedLoad ? 0.25 : 0.14);

    // Track turbo/load energy for overrun exhaust pops when snapping off throttle
    const targetBoost =
      loadInput > 0.25 && safeRpm > this.idleRpm + 900
        ? clamp(loadInput * (inGear ? 1.0 : 0.72), 0, 1)
        : 0;
    this.boostEnergy += (targetBoost - this.boostEnergy) * 0.12;

    if (this.prevThrottle > 0.48 && loadInput < 0.08 && safeRpm > this.idleRpm + 1550) {
      this.triggerShiftPop(sportMode ? 1.0 : 0.76);
    }
    this.prevThrottle = this.prevThrottle * 0.72 + loadInput * 0.28;

    // Smooth entry gain over first 180ms after startup bark finishes so handoff has zero bump
    const handoffFade = this.runningStartedAt > 0
      ? clamp((now - this.runningStartedAt) / 0.18, 0.12, 1.0)
      : 1.0;

    // Crossfade curves across real BMW Inline-6 RPM bands:
    // 1) Idle -> Drive stems (crossfades smoothly from 980 -> 2050 RPM)
    const [driveWeight, idleWeight] = equalPowerFade(safeRpm, 980, 2050);

    // 2) Low RPM stem -> High RPM stem (crossfades smoothly from 2800 -> 5400 RPM)
    const [highWeight, lowWeight] = equalPowerFade(safeRpm, 2800, 5400);

    // 3) On-Throttle Load -> Off-Throttle Engine Braking Decel
    // When idle or lightly loaded in gear, bias toward rich low/off rumble; pressing gas opens On-Load
    const onMixTarget = clamp(this.smoothedLoad * 1.18, 0, 1);
    const [onWeight, offWeight] = equalPowerFade(onMixTarget, 0.04, 0.42);

    // 4) Redline limiter blend near rev limit
    const limiterWeight =
      safeRpm >= this.redlineRpm - 260 && loadInput > 0.4
        ? clamp((safeRpm - (this.redlineRpm - 260)) / 240, 0, 1)
        : 0;

    const gearLoadBoost = inGear ? 1.12 : 0.96;
    const sportPresence = sportMode ? 1.08 : 1.0;
    const masterEngineGain =
      handoffFade *
      (0.76 + clamp((safeRpm - this.idleRpm) / 6400, 0, 1) * 0.22 + this.smoothedLoad * 0.14) *
      gearLoadBoost *
      sportPresence;

    this.engineBus.gain.setTargetAtTime(masterEngineGain, now, 0.03);

    // Subtle acoustic filter opening as RPM and throttle rise
    const rpmNorm = clamp((safeRpm - this.idleRpm) / Math.max(1200, this.redlineRpm - this.idleRpm), 0, 1);
    const filterHz = 2800 + rpmNorm * 4600 + this.smoothedLoad * 1400 + (sportMode ? 700 : 0);
    this.exhaustFilter.frequency.setTargetAtTime(filterHz, now, 0.04);

    // Apply playback rates + gains per real recorded stem
    const idleVoice = this.loopVoices.idle;
    if (idleVoice) {
      const rate = clamp(Math.pow(safeRpm / idleVoice.refRpm, 0.65), 0.85, 1.55);
      idleVoice.src.playbackRate.setTargetAtTime(rate, now, 0.03);
      // Keep tiny idle warmth in gear at low RPM so entering D/S/R sounds loaded
      const idleHold = inGear && safeRpm < 1400 ? Math.max(idleWeight, 0.35) : idleWeight;
      idleVoice.gain.gain.setTargetAtTime(idleHold * 0.98, now, 0.035);
    }

    const onLowVoice = this.loopVoices.onLow;
    if (onLowVoice) {
      const rate = clamp(Math.pow(safeRpm / onLowVoice.refRpm, 0.72), 0.56, 1.55);
      onLowVoice.src.playbackRate.setTargetAtTime(rate, now, 0.03);
      onLowVoice.gain.gain.setTargetAtTime(driveWeight * lowWeight * onWeight * 0.95, now, 0.03);
    }

    const onHighVoice = this.loopVoices.onHigh;
    if (onHighVoice) {
      const rate = clamp(Math.pow(safeRpm / onHighVoice.refRpm, 0.74), 0.54, 1.28);
      onHighVoice.src.playbackRate.setTargetAtTime(rate, now, 0.03);
      onHighVoice.gain.gain.setTargetAtTime(driveWeight * highWeight * onWeight * 1.02, now, 0.03);
    }

    const offLowVoice = this.loopVoices.offLow;
    if (offLowVoice) {
      const rate = clamp(Math.pow(safeRpm / offLowVoice.refRpm, 0.72), 0.54, 1.48);
      offLowVoice.src.playbackRate.setTargetAtTime(rate, now, 0.03);
      offLowVoice.gain.gain.setTargetAtTime(driveWeight * lowWeight * offWeight * 0.86, now, 0.035);
    }

    const offHighVoice = this.loopVoices.offHigh;
    if (offHighVoice) {
      const rate = clamp(Math.pow(safeRpm / offHighVoice.refRpm, 0.74), 0.52, 1.25);
      offHighVoice.src.playbackRate.setTargetAtTime(rate, now, 0.03);
      offHighVoice.gain.gain.setTargetAtTime(driveWeight * highWeight * offWeight * 0.92, now, 0.035);
    }

    const limiterVoice = this.loopVoices.limiter;
    if (limiterVoice) {
      limiterVoice.gain.gain.setTargetAtTime(limiterWeight * 0.65, now, 0.02);
    }

    // Real drift / tire slip screech (silent when rolling cleanly)
    if (this.tireGain && this.tireFilter) {
      const slipAmt = speedKmh > 14 ? clamp((slip - 0.16) / 0.84, 0, 1) : 0;
      const tireVol = slipAmt * clamp(speedKmh / 55, 0.25, 1.0) * 0.28;
      this.tireGain.gain.setTargetAtTime(tireVol, now, 0.04);
      this.tireFilter.frequency.setTargetAtTime(1250 + slipAmt * 950, now, 0.05);
    }
  }

  /**
   * Real recorded BMW S58 exhaust fire pop / crackle on shifts & overrun.
   */
  public triggerShiftPop(intensity = 0.85): void {
    if (!this.ctx || !this.masterGain || this.muted || this.suspendedByVisibility) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastPopMs < 180) return;
    this.lastPopMs = nowMs;

    const popUrl = this.clips.pop;
    if (!popUrl) return;
    const buf = this.buffers.get(popUrl);
    if (!buf) {
      void this.loadBuffer(popUrl);
      return;
    }

    const now = this.ctx.currentTime;
    const amp = clamp(intensity, 0.35, 1.15);

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    // Slight natural pitch variation across consecutive pops
    src.playbackRate.setValueAtTime(0.94 + Math.random() * 0.14, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.75 * amp, now);

    src.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.onended = () => {
      try {
        src.disconnect();
        g.disconnect();
      } catch {
        // Ignore
      }
    };
  }

  public triggerImpact(severity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const s = clamp(severity, 0.15, 1);
    const now = this.ctx.currentTime;

    const dur = 0.22;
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
    filter.frequency.setValueAtTime(240 + s * 220, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.55 * s, now);
    noiseSrc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    noiseSrc.start(now);
    noiseSrc.onended = () => {
      noiseSrc.disconnect();
      filter.disconnect();
      g.disconnect();
    };
  }

  public dispose(): void {
    this.stopAllAudio(true);
    try {
      this.engineBus?.disconnect();
      this.exhaustFilter?.disconnect();
      this.masterGain?.disconnect();
      this.compressor?.disconnect();
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close();
      }
    } catch {
      // Ignore cleanup failures
    }
    this.buffers.clear();
    this.engineBus = null;
    this.exhaustFilter = null;
    this.masterGain = null;
    this.compressor = null;
    this.ctx = null;
    this.initialized = false;
  }
}

export const carAudioEngine = new CarAudioEngine();
