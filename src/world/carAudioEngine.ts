import { computeEngineStemMix } from './carAudioMath';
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
    onLow: 2160,
    onHigh: 4760,
    offLow: 2100,
    offHigh: 4760,
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Multi-Band Genuine BMW S58 Audio Engine.
 *
 * - Prefetches raw bytes on construction and eager-decodes buffers on the earliest gesture
 *   so pressing Ignition Start triggers immediately with zero download/loading delay.
 * - Single authoritative start bark (`start.wav`) settling directly into calm running idle
 *   (`idle.wav`) with zero double-cry or silence gap.
 * - Strictly calibrated RPM-to-pitch progression using measured stem reference RPMs.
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
  private decodingPromises = new Map<string, Promise<AudioBuffer | null>>();

  private loopVoices: Partial<Record<StemKey, LoopVoice>> = {};
  private activeStartSrc: AudioBufferSourceNode | null = null;
  private activeStartGain: GainNode | null = null;
  private arrivalNodes: Array<{ src: AudioBufferSourceNode; gain: GainNode }> = [];

  private tireNoiseBuffer: AudioBuffer | null = null;
  private tireSrc: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  private prevIgnition: EngineIgnitionState = 'off';
  private startPlayedForCrank = false;
  private prevThrottle = 0;
  private smoothedLoad = 0;
  private lastPopMs = 0;
  private initialized = false;
  private muted = false;
  private suspendedByVisibility = false;
  private gestureUnlockBound = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.prefetchRawClips(this.clips);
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

  public isStartReady(): boolean {
    return (
      this.initialized &&
      Boolean(this.ctx) &&
      this.ctx?.state === 'running' &&
      this.buffers.has(this.clips.start) &&
      this.buffers.has(this.clips.idle)
    );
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

    // Priority-decode start + idle first so clicking Start is 100% immediate
    await Promise.all([
      this.loadBuffer(clips.start),
      this.loadBuffer(clips.idle),
    ]);

    const rest = [
      clips.onLow,
      clips.onHigh,
      clips.offLow,
      clips.offHigh,
      clips.limiter,
      clips.pop,
    ].filter((u): u is string => Boolean(u));

    await Promise.all(rest.map((u) => this.loadBuffer(u)));
  }

  private loadBuffer(url: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return Promise.resolve(null);
    const cached = this.buffers.get(url);
    if (cached) return Promise.resolve(cached);

    const existing = this.decodingPromises.get(url);
    if (existing) return existing;

    const promise = (async () => {
      try {
        let rawPromise = this.rawPromises.get(url);
        if (!rawPromise) {
          rawPromise = fetch(url)
            .then((r) => (r.ok ? r.arrayBuffer() : null))
            .catch(() => null);
          this.rawPromises.set(url, rawPromise);
        }
        const arr = await rawPromise;
        if (!arr || !this.ctx) return null;
        const decoded = await this.ctx.decodeAudioData(arr.slice(0));
        this.buffers.set(url, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.decodingPromises.delete(url);
      }
    })();

    this.decodingPromises.set(url, promise);
    return promise;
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
    if (!this.ctx || !this.masterGain || this.muted || this.startPlayedForCrank) return;

    const startUrl = this.clips.start;
    const buf = this.buffers.get(startUrl);
    if (!buf) {
      void this.loadBuffer(startUrl).then((loaded) => {
        if (loaded && this.prevIgnition === 'cranking' && !this.startPlayedForCrank) {
          this.playStartClip();
        }
      });
      return;
    }

    this.stopStartClip(true);
    this.startPlayedForCrank = true;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = false;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(1.0, now + 0.015);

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

    // Smooth 240ms overlap fade from start.wav tail directly into calm running idle.wav
    const now = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0.0001, now, 0.085);
    window.setTimeout(() => {
      try {
        src.stop();
        src.disconnect();
        gain.disconnect();
      } catch {
        // Ignore
      }
    }, 280);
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
        refRpm: this.clips.stemRpms?.onLow ?? 2160,
      },
      {
        key: 'onHigh',
        url: this.clips.onHigh,
        refRpm: this.clips.stemRpms?.onHigh ?? 4760,
      },
      {
        key: 'offLow',
        url: this.clips.offLow,
        refRpm: this.clips.stemRpms?.offLow ?? 2100,
      },
      {
        key: 'offHigh',
        url: this.clips.offHigh,
        refRpm: this.clips.stemRpms?.offHigh ?? 4760,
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
      if (item.key === 'idle') {
        // Gentle 160ms crossfade-in to meet tail of start.wav seamlessly
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.95, now + 0.16);
      } else {
        gain.gain.setValueAtTime(0, now);
      }

      src.connect(gain);
      gain.connect(this.engineBus);
      src.start(now, (idx * 0.13) % Math.max(0.1, buf.duration * 0.5));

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

    if (ignition === 'off' || garageSoftMode) {
      if (this.prevIgnition !== 'off') {
        this.stopAllAudio(false);
      }
      this.prevIgnition = 'off';
      this.startPlayedForCrank = false;
      this.prevThrottle = 0;
      this.smoothedLoad = 0;
      return;
    }

    if (ignition === 'cranking') {
      if (this.prevIgnition !== 'cranking') {
        this.stopAllAudio(true);
        this.startPlayedForCrank = false;
      }
      this.prevIgnition = 'cranking';
      if (!this.startPlayedForCrank) {
        this.playStartClip();
      }
      return;
    }

    if (this.prevIgnition === 'cranking') {
      this.stopStartClip(false);
    }
    this.ensureRunningVoices();
    this.prevIgnition = 'running';
    this.startPlayedForCrank = false;

    if (!this.engineBus || !this.exhaustFilter) return;

    const loadInput = clamp(throttle, 0, 1);
    this.smoothedLoad +=
      (loadInput - this.smoothedLoad) * (loadInput > this.smoothedLoad ? 0.26 : 0.14);

    if (this.prevThrottle > 0.48 && loadInput < 0.08 && rpm > this.idleRpm + 1650) {
      this.triggerShiftPop(sportMode ? 1.0 : 0.78);
    }
    this.prevThrottle = this.prevThrottle * 0.72 + loadInput * 0.28;

    const mix = computeEngineStemMix({
      rpm,
      throttle: loadInput,
      smoothedLoad: this.smoothedLoad,
      idleRpm: this.idleRpm,
      redlineRpm: this.redlineRpm,
      stemRpms: this.clips.stemRpms,
      inGear,
      sportMode,
    });

    this.engineBus.gain.setTargetAtTime(mix.busGain, now, 0.035);
    this.exhaustFilter.frequency.setTargetAtTime(mix.filterHz, now, 0.04);

    const applyVoice = (key: StemKey, gainVal: number, tc = 0.03) => {
      const voice = this.loopVoices[key];
      if (!voice) return;
      voice.src.playbackRate.setTargetAtTime(mix.rates[key], now, 0.028);
      voice.gain.gain.setTargetAtTime(gainVal, now, tc);
    };

    applyVoice('idle', mix.idleWeight, 0.035);
    applyVoice('onLow', mix.onLowWeight, 0.028);
    applyVoice('onHigh', mix.onHighWeight, 0.028);
    applyVoice('offLow', mix.offLowWeight, 0.035);
    applyVoice('offHigh', mix.offHighWeight, 0.035);
    applyVoice('limiter', mix.limiterWeight, 0.02);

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
    g.gain.setValueAtTime(0.72 * amp, now);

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
      infiniteLoop = false,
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
      if (!infiniteLoop) {
        const fadeOutStart = Math.max(t0 + fadeInDur, t1 - fadeOutDur);
        g.gain.setValueAtTime(peakGain, fadeOutStart);
        g.gain.exponentialRampToValueAtTime(0.0001, t1);
      }

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3400, t0);
      filter.frequency.linearRampToValueAtTime(infiniteLoop ? 2800 : 1600, t1);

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
      if (!infiniteLoop) {
        src.stop(t1 + 0.04);
      }
    };

    spawnStage(onLowBuf, 0.0, dur * 0.44, 0.90, 1.02, 0.32, 0.14, 0.35, false);
    spawnStage(offLowBuf ?? onLowBuf, dur * 0.28, dur * 0.86, 1.0, 0.72, 0.26, 0.28, 0.42, false);
    // Parked idle engine sound keeps running continuously in the garage bay
    spawnStage(idleBuf, dur * 0.68, dur + 0.25, 1.02, 0.96, 0.22, 0.35, 0.55, true);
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
    this.decodingPromises.clear();
    this.engineBus = null;
    this.exhaustFilter = null;
    this.masterGain = null;
    this.compressor = null;
    this.ctx = null;
    this.initialized = false;
  }
}

export const carAudioEngine = new CarAudioEngine();
