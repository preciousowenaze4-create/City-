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
    onLow: 2100,
    onHigh: 4900,
    offLow: 2150,
    offHigh: 5000,
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function equalPowerFade(value: number, start: number, end: number): [number, number] {
  const x = clamp((value - start) / Math.max(1e-5, end - start), 0, 1);
  return [
    Math.cos((1 - x) * 0.5 * Math.PI),
    Math.cos(x * 0.5 * Math.PI),
  ];
}

/**
 * Real Multi-Band Recorded BMW S58 Audio Engine.
 *
 * - 100% genuine recorded BMW S58 stems (startup, calm boiling idle, low/high throttle, decel, pops).
 * - Zero fake background/garage loops: completely silent when ignition === 'off', in garage, or hidden.
 * - Seamless Start -> Calm Boiling Idle handoff (start clip settles right into idle with zero silence gap).
 * - Tight RPM-locked crossfade so engine pitch & load track real wheel/road speed 1:1.
 */
export class CarAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private engineBus: GainNode | null = null;
  private exhaustFilter: BiquadFilterNode | null = null;

  private clips: VehicleAudioClips = DEFAULT_CLIPS;
  private clipSetKey = '';
  private idleRpm = 780;
  private redlineRpm = 7200;

  private buffers = new Map<string, AudioBuffer>();
  private rawPromises = new Map<string, Promise<ArrayBuffer | null>>();
  private decodingUrls = new Set<string>();

  private loopVoices: Partial<Record<StemKey, LoopVoice>> = {};
  private activeStartSrc: AudioBufferSourceNode | null = null;
  private activeStartGain: GainNode | null = null;
  private arrivalNodes: Array<{ src: AudioBufferSourceNode; gain: GainNode }> = [];

  private tireNoiseBuffer: AudioBuffer | null = null;
  private tireSrc: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  private prevIgnition: EngineIgnitionState = 'off';
  private prevThrottle = 0;
  private smoothedLoad = 0;
  private lastPopMs = 0;
  private initialized = false;
  private muted = false;
  private suspendedByVisibility = false;

  constructor() {
    // Prefetch raw WAV bytes early so hitting Start triggers instant zero-lag playback
    if (typeof window !== 'undefined') {
      this.prefetchRawClips(this.clips);
    }
  }

  private prefetchRawClips(clips: VehicleAudioClips): void {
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

    for (const url of urls) {
      if (!this.rawPromises.has(url)) {
        const p = fetch(url)
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .catch(() => null);
        this.rawPromises.set(url, p);
      }
    }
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
      this.compressor.threshold.value = -10;
      this.compressor.knee.value = 10;
      this.compressor.ratio.value = 4.2;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.14;
      this.compressor.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.98;
      this.masterGain.connect(this.compressor);

      this.exhaustFilter = this.ctx.createBiquadFilter();
      this.exhaustFilter.type = 'lowpass';
      this.exhaustFilter.frequency.value = 6200;
      this.exhaustFilter.Q.value = 0.55;
      this.exhaustFilter.connect(this.masterGain);

      this.engineBus = this.ctx.createGain();
      this.engineBus.gain.value = 0.0001;
      this.engineBus.connect(this.exhaustFilter);

      this.tireNoiseBuffer = this.buildTireNoiseBuffer(this.ctx);
    }

    await this.preloadClips(this.clips);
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
    this.clipSetKey = JSON.stringify(clips);
    this.prefetchRawClips(clips);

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
    if (this.decodingUrls.has(url)) return null;

    this.decodingUrls.add(url);
    try {
      let rawPromise = this.rawPromises.get(url);
      if (!rawPromise) {
        rawPromise = fetch(url)
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .catch(() => null);
        this.rawPromises.set(url, rawPromise);
      }
      const arr = await rawPromise;
      if (!arr) return null;
      // Clone slice because decodeAudioData detaches the ArrayBuffer
      const decoded = await this.ctx.decodeAudioData(arr.slice(0));
      this.buffers.set(url, decoded);
      return decoded;
    } catch {
      return null;
    } finally {
      this.decodingUrls.delete(url);
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : 0.98,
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
    _profile: EngineSoundProfile,
    clips?: VehicleAudioClips,
    rpmRange?: { idleRpm: number; redlineRpm: number },
  ): void {
    if (rpmRange) {
      this.idleRpm = rpmRange.idleRpm;
      this.redlineRpm = rpmRange.redlineRpm;
    }
    if (clips) {
      const nextKey = JSON.stringify(clips);
      if (nextKey !== this.clipSetKey) {
        this.clips = clips;
        this.stopAllAudio(true);
        this.prefetchRawClips(clips);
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
    gain.gain.linearRampToValueAtTime(1.0, now + 0.025);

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

    // Smooth 320ms tail fade so start.wav overlaps cleanly into idle.wav without any volume drop
    const now = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0.0001, now, 0.11);
    window.setTimeout(() => {
      try {
        src.stop();
        src.disconnect();
        gain.disconnect();
      } catch {
        // Ignore
      }
    }, 360);
  }

  private ensureRunningVoices(): void {
    if (!this.ctx || !this.engineBus || !this.masterGain) return;

    const stemMap: { key: StemKey; url?: string; refRpm: number }[] = [
      {
        key: 'idle',
        url: this.clips.idle,
        refRpm: this.clips.stemRpms?.idle ?? this.idleRpm,
      },
      {
        key: 'onLow',
        url: this.clips.onLow,
        refRpm: this.clips.stemRpms?.onLow ?? 2100,
      },
      {
        key: 'onHigh',
        url: this.clips.onHigh,
        refRpm: this.clips.stemRpms?.onHigh ?? 4900,
      },
      {
        key: 'offLow',
        url: this.clips.offLow,
        refRpm: this.clips.stemRpms?.offLow ?? 2150,
      },
      {
        key: 'offHigh',
        url: this.clips.offHigh,
        refRpm: this.clips.stemRpms?.offHigh ?? 5000,
      },
      {
        key: 'limiter',
        url: this.clips.limiter,
        refRpm: this.redlineRpm,
      },
    ];

    const now = this.ctx.currentTime;
    let idx = 0;

    for (const item of stemMap) {
      idx++;
      if (!item.url) continue;
      if (this.loopVoices[item.key]) continue;

      const buf = this.buffers.get(item.url);
      if (!buf) {
        void this.loadBuffer(item.url);
        continue;
      }

      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const gain = this.ctx.createGain();
      // Start idle immediately audible at calm idle volume so zero silence gap occurs
      gain.gain.setValueAtTime(item.key === 'idle' ? 0.92 : 0, now);

      src.connect(gain);
      gain.connect(this.engineBus);
      src.start(now, (idx * 0.17) % Math.max(0.1, buf.duration * 0.5));

      this.loopVoices[item.key] = {
        src,
        gain,
        refRpm: item.refRpm,
      };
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
  }

  private stopAllAudio(immediate = false): void {
    this.stopStartClip(immediate);
    this.cancelGarageArrivalSound(immediate);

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

    // 100% silent in garage or when ignition is OFF
    if (ignition === 'off' || garageSoftMode) {
      if (this.prevIgnition !== 'off') {
        this.stopAllAudio(false);
      }
      this.prevIgnition = 'off';
      this.prevThrottle = 0;
      this.smoothedLoad = 0;
      return;
    }

    // Cranking stage: play real recorded start.wav cleanly once
    if (ignition === 'cranking') {
      if (this.prevIgnition !== 'cranking') {
        this.stopAllAudio(true);
        this.playStartClip();
      }
      this.prevIgnition = 'cranking';
      return;
    }

    // Running stage: keep idle & RPM stems alive cleanly
    if (this.prevIgnition === 'cranking') {
      // Fade tail of start.wav slowly into already-active calm idle.wav
      this.stopStartClip(false);
    }
    this.ensureRunningVoices();
    this.prevIgnition = 'running';

    if (!this.engineBus || !this.exhaustFilter) return;

    const safeRpm = clamp(rpm, this.idleRpm * 0.85, this.redlineRpm + 250);
    const loadInput = clamp(throttle, 0, 1);
    this.smoothedLoad +=
      (loadInput - this.smoothedLoad) * (loadInput > this.smoothedLoad ? 0.24 : 0.14);

    if (this.prevThrottle > 0.48 && loadInput < 0.08 && safeRpm > this.idleRpm + 1600) {
      this.triggerShiftPop(sportMode ? 1.0 : 0.78);
    }
    this.prevThrottle = this.prevThrottle * 0.72 + loadInput * 0.28;

    // Smooth crossfade bands calibrated to genuine BMW S58 RPM range:
    // 1) Calm Boiling Idle (780..1150) -> Low Pull (1150..2400)
    const [driveWeight, idleWeight] = equalPowerFade(safeRpm, 1050, 2250);

    // 2) Low Pull (2100) -> High Pull (4900)
    const [highWeight, lowWeight] = equalPowerFade(safeRpm, 2400, 4950);

    // 3) On-Throttle vs Off-Throttle Engine Braking Decel
    const onMixTarget = clamp(this.smoothedLoad * 1.2, 0, 1);
    const [onWeight, offWeight] = equalPowerFade(onMixTarget, 0.04, 0.4);

    // 4) Redline limiter blend
    const limiterWeight =
      safeRpm >= this.redlineRpm - 250 && loadInput > 0.4
        ? clamp((safeRpm - (this.redlineRpm - 250)) / 240, 0, 1)
        : 0;

    // Audible calm idle presence right after starting, swelling steadily with load & RPM
    const rpmNorm = clamp(
      (safeRpm - this.idleRpm) / Math.max(1200, this.redlineRpm - this.idleRpm),
      0,
      1,
    );
    const gearPresence = inGear ? 1.06 : 1.0;
    const sportPresence = sportMode ? 1.06 : 1.0;
    const busLevel =
      (0.86 + rpmNorm * 0.24 + this.smoothedLoad * 0.14) *
      gearPresence *
      sportPresence;

    this.engineBus.gain.setTargetAtTime(busLevel, now, 0.035);

    const filterHz =
      2600 + rpmNorm * 4400 + this.smoothedLoad * 1200 + (sportMode ? 600 : 0);
    this.exhaustFilter.frequency.setTargetAtTime(filterHz, now, 0.04);

    // Pitch tracks RPM tightly so engine note NEVER runs ahead of actual speed
    const idleVoice = this.loopVoices.idle;
    if (idleVoice) {
      const rate = clamp(Math.pow(safeRpm / idleVoice.refRpm, 0.58), 0.88, 1.48);
      idleVoice.src.playbackRate.setTargetAtTime(rate, now, 0.03);
      idleVoice.gain.gain.setTargetAtTime(idleWeight * 1.02, now, 0.035);
    }

    const onLowVoice = this.loopVoices.onLow;
    if (onLowVoice) {
      const rate = clamp(Math.pow(safeRpm / onLowVoice.refRpm, 0.68), 0.64, 1.48);
      onLowVoice.src.playbackRate.setTargetAtTime(rate, now, 0.03);
      onLowVoice.gain.gain.setTargetAtTime(
        driveWeight * lowWeight * onWeight * 0.96,
        now,
        0.03,
      );
    }

    const onHighVoice = this.loopVoices.onHigh;
    if (onHighVoice) {
      const rate = clamp(Math.pow(safeRpm / onHighVoice.refRpm, 0.7), 0.58, 1.32);
      onHighVoice.src.playbackRate.setTargetAtTime(rate, now, 0.03);
      onHighVoice.gain.gain.setTargetAtTime(
        driveWeight * highWeight * onWeight * 1.0,
        now,
        0.03,
      );
    }

    const offLowVoice = this.loopVoices.offLow;
    if (offLowVoice) {
      const rate = clamp(Math.pow(safeRpm / offLowVoice.refRpm, 0.68), 0.62, 1.42);
      offLowVoice.src.playbackRate.setTargetAtTime(rate, now, 0.03);
      offLowVoice.gain.gain.setTargetAtTime(
        driveWeight * lowWeight * offWeight * 0.85,
        now,
        0.035,
      );
    }

    const offHighVoice = this.loopVoices.offHigh;
    if (offHighVoice) {
      const rate = clamp(Math.pow(safeRpm / offHighVoice.refRpm, 0.7), 0.56, 1.28);
      offHighVoice.src.playbackRate.setTargetAtTime(rate, now, 0.03);
      offHighVoice.gain.gain.setTargetAtTime(
        driveWeight * highWeight * offWeight * 0.88,
        now,
        0.035,
      );
    }

    const limiterVoice = this.loopVoices.limiter;
    if (limiterVoice) {
      limiterVoice.gain.gain.setTargetAtTime(limiterWeight * 0.55, now, 0.02);
    }

    // Tire screech strictly during real cornering/drift slip
    if (this.tireGain && this.tireFilter) {
      const slipAmt = speedKmh > 16 ? clamp((slip - 0.22) / 0.78, 0, 1) : 0;
      const tireVol = slipAmt * clamp(speedKmh / 60, 0.22, 1.0) * 0.25;
      this.tireGain.gain.setTargetAtTime(tireVol, now, 0.04);
      this.tireFilter.frequency.setTargetAtTime(1250 + slipAmt * 900, now, 0.05);
    }
  }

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

  /**
   * Non-looping one-shot garage drive-in pull sound:
   * gentle roll-in throttle (onLow) crossfading into coast-down (offLow) and brief idle settle,
   * strictly finite and auto-stopped once the car parks (zero lingering loop).
   */
  public playGarageArrivalSound(durationSec = 2.85): boolean {
    if (
      !this.ctx ||
      !this.masterGain ||
      !this.initialized ||
      this.muted ||
      this.suspendedByVisibility ||
      this.ctx.state !== 'running'
    ) {
      return false;
    }

    this.cancelGarageArrivalSound(true);

    const onLowBuf = this.buffers.get(this.clips.onLow);
    const offLowBuf = this.clips.offLow ? this.buffers.get(this.clips.offLow) : undefined;
    const idleBuf = this.buffers.get(this.clips.idle);
    if (!onLowBuf && !offLowBuf && !idleBuf) {
      return false;
    }

    const now = this.ctx.currentTime;
    const dur = clamp(durationSec, 1.8, 4.2);

    const spawnStage = (
      buf: AudioBuffer | undefined,
      startOffset: number,
      stopOffset: number,
      rateStart: number,
      rateEnd: number,
      peakGain: number,
      fadeInDur: number,
      fadeOutDur: number,
    ) => {
      if (!buf || !this.ctx || !this.masterGain) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const t0 = now + startOffset;
      const t1 = now + stopOffset;
      src.playbackRate.setValueAtTime(rateStart, t0);
      src.playbackRate.linearRampToValueAtTime(rateEnd, Math.max(t0 + 0.05, t1));

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peakGain, t0 + fadeInDur);
      const fadeOutStart = Math.max(t0 + fadeInDur, t1 - fadeOutDur);
      g.gain.setValueAtTime(peakGain, fadeOutStart);
      g.gain.exponentialRampToValueAtTime(0.0001, t1);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3400, t0);
      filter.frequency.linearRampToValueAtTime(1600, t1);

      src.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);

      const entry = { src, gain: g };
      this.arrivalNodes.push(entry);

      src.onended = () => {
        try {
          src.disconnect();
          filter.disconnect();
          g.disconnect();
        } catch {
          // Ignore cleanup
        }
        const idx = this.arrivalNodes.indexOf(entry);
        if (idx >= 0) this.arrivalNodes.splice(idx, 1);
      };

      src.start(t0, Math.min(0.18, buf.duration * 0.2));
      src.stop(t1 + 0.04);
    };

    // Subtle arrival pull: moderate brisk approach -> gentle brake coast -> quiet park settle
    spawnStage(onLowBuf, 0.0, dur * 0.44, 0.92, 1.04, 0.34, 0.14, 0.35);
    spawnStage(offLowBuf ?? onLowBuf, dur * 0.28, dur * 0.86, 1.02, 0.72, 0.28, 0.28, 0.42);
    spawnStage(idleBuf, dur * 0.68, dur + 0.25, 1.04, 0.95, 0.26, 0.25, 0.55);
    return true;
  }

  public cancelGarageArrivalSound(immediate = true): void {
    if (this.arrivalNodes.length === 0) return;
    const nodes = this.arrivalNodes.splice(0, this.arrivalNodes.length);
    const now = this.ctx?.currentTime ?? 0;

    for (const entry of nodes) {
      try {
        if (!this.ctx || immediate) {
          entry.src.stop();
          entry.src.disconnect();
          entry.gain.disconnect();
        } else {
          entry.gain.gain.cancelScheduledValues(now);
          entry.gain.gain.setTargetAtTime(0.0001, now, 0.04);
          entry.src.stop(now + 0.16);
        }
      } catch {
        // Ignore cleanup errors
      }
    }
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
    this.rawPromises.clear();
    this.engineBus = null;
    this.exhaustFilter = null;
    this.masterGain = null;
    this.compressor = null;
    this.ctx = null;
    this.initialized = false;
  }
}

export const carAudioEngine = new CarAudioEngine();
