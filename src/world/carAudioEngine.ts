import type {
  EngineIgnitionState,
  EngineSoundProfile,
  VehicleAudioClips,
} from './vehicleCapabilities';

interface DecodedClipBank {
  start: AudioBuffer | null;
  idle: AudioBuffer | null;
  rev: AudioBuffer | null;
  pop: AudioBuffer | null;
}

const DEFAULT_BMW_M2_CLIPS: VehicleAudioClips = {
  start: '/audio/vehicles/bmw_m2_cs/start.mp3',
  idle: '/audio/vehicles/bmw_m2_cs/idle.mp3',
  rev: '/audio/vehicles/bmw_m2_cs/rev.mp3',
  pop: '/audio/vehicles/bmw_m2_cs/pop.mp3',
};

export class CarAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  private idleGain: GainNode | null = null;
  private revGain: GainNode | null = null;
  private idleSrc: AudioBufferSourceNode | null = null;
  private revSrc: AudioBufferSourceNode | null = null;
  private crankSrc: AudioBufferSourceNode | null = null;

  private clips: VehicleAudioClips = DEFAULT_BMW_M2_CLIPS;
  private profile: EngineSoundProfile = 'bmw_m2_cs_s58_i6';
  private idleRpm = 780;
  private redlineRpm = 7200;

  private decodedBank: DecodedClipBank = {
    start: null,
    idle: null,
    rev: null,
    pop: null,
  };
  private bufferCache = new Map<string, Promise<AudioBuffer | null>>();
  private loadSeq = 0;

  private prevIgnition: EngineIgnitionState = 'off';
  private crankStartedForCycle = false;
  private prevThrottle = 0;
  private lastPopMs = 0;
  private initialized = false;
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

    if (!this.initialized) {
      this.initialized = true;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.85;
      this.masterGain.connect(this.ctx.destination);

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 3200;
      this.engineFilter.Q.value = 0.7;
      this.engineFilter.connect(this.masterGain);

      this.idleGain = this.ctx.createGain();
      this.idleGain.gain.value = 0;
      this.idleGain.connect(this.engineFilter);

      this.revGain = this.ctx.createGain();
      this.revGain.gain.value = 0;
      this.revGain.connect(this.engineFilter);
    }

    await this.loadClipBank(this.clips);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : 0.85,
        this.ctx.currentTime,
        0.04,
      );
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
      const changed =
        clips.start !== this.clips.start ||
        clips.idle !== this.clips.idle ||
        clips.rev !== this.clips.rev ||
        clips.pop !== this.clips.pop;
      this.clips = clips;
      if (changed && this.ctx) {
        this.stopLoops();
        void this.loadClipBank(clips);
      }
    }
  }

  private async fetchDecode(url: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return null;
    const cached = this.bufferCache.get(url);
    if (cached) return cached;

    const ctx = this.ctx;
    const p = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        return await ctx.decodeAudioData(arr);
      } catch (err) {
        console.warn('[CarAudioEngine] Failed loading real audio clip:', url, err);
        return null;
      }
    })();
    this.bufferCache.set(url, p);
    return p;
  }

  private async loadClipBank(clips: VehicleAudioClips): Promise<void> {
    if (!this.ctx) return;
    const seq = ++this.loadSeq;
    const [start, idle, rev, pop] = await Promise.all([
      this.fetchDecode(clips.start),
      this.fetchDecode(clips.idle),
      this.fetchDecode(clips.rev),
      clips.pop ? this.fetchDecode(clips.pop) : Promise.resolve(null),
    ]);
    if (seq !== this.loadSeq) return;
    this.decodedBank = { start, idle, rev, pop };
  }

  private ensureLoopsRunning(): void {
    if (!this.ctx || !this.idleGain || !this.revGain) return;

    if (!this.idleSrc && this.decodedBank.idle) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.decodedBank.idle;
      src.loop = true;
      src.connect(this.idleGain);
      src.start();
      this.idleSrc = src;
    }

    if (!this.revSrc && this.decodedBank.rev) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.decodedBank.rev;
      src.loop = true;
      src.connect(this.revGain);
      src.start();
      this.revSrc = src;
    }
  }

  private stopLoops(): void {
    try {
      this.idleSrc?.stop();
      this.idleSrc?.disconnect();
    } catch {
      // Ignore already stopped
    }
    try {
      this.revSrc?.stop();
      this.revSrc?.disconnect();
    } catch {
      // Ignore already stopped
    }
    try {
      this.crankSrc?.stop();
      this.crankSrc?.disconnect();
    } catch {
      // Ignore already stopped
    }
    this.idleSrc = null;
    this.revSrc = null;
    this.crankSrc = null;
  }

  private triggerCrankSound(): void {
    if (!this.ctx || !this.masterGain || !this.decodedBank.start) return;
    try {
      this.crankSrc?.stop();
      this.crankSrc?.disconnect();
    } catch {
      // Ignore
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.decodedBank.start;
    src.loop = false;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.95, this.ctx.currentTime);
    src.connect(g);
    g.connect(this.masterGain);
    src.start();
    src.onended = () => {
      if (this.crankSrc === src) {
        this.crankSrc = null;
      }
      g.disconnect();
    };
    this.crankSrc = src;
  }

  public update(params: {
    ignition: EngineIgnitionState;
    rpm: number;
    throttle: number;
    speedKmh: number;
    slip: number;
    garageSoftMode: boolean;
  }): void {
    if (!this.ctx || !this.initialized || !this.idleGain || !this.revGain || !this.engineFilter) {
      return;
    }

    const now = this.ctx.currentTime;
    const { ignition, rpm, throttle } = params;

    if (ignition === 'off') {
      this.idleGain.gain.setTargetAtTime(0, now, 0.06);
      this.revGain.gain.setTargetAtTime(0, now, 0.06);
      if (this.prevIgnition !== 'off') {
        try {
          this.crankSrc?.stop();
          this.crankSrc?.disconnect();
        } catch {
          // Ignore
        }
        this.crankSrc = null;
      }
      this.prevIgnition = 'off';
      this.crankStartedForCycle = false;
      this.prevThrottle = 0;
      return;
    }

    // Play the real recorded starter crank + exhaust catch bark ONCE on crank start
    if (ignition === 'cranking' && !this.crankStartedForCycle && this.decodedBank.start) {
      this.crankStartedForCycle = true;
      this.triggerCrankSound();
    }

    this.ensureLoopsRunning();

    if (ignition === 'cranking') {
      // Let starter cranking recording play cleanly, then softly warm up idle near end of crank
      this.idleGain.gain.setTargetAtTime(0.04, now, 0.35);
      this.revGain.gain.setTargetAtTime(0, now, 0.05);
      if (this.idleSrc) {
        this.idleSrc.playbackRate.setTargetAtTime(1.0, now, 0.08);
      }
      this.prevIgnition = 'cranking';
      return;
    }

    // Running: keep steady BMW M Inline-6 idle purr at idle; blend rev loop strictly by RPM & throttle
    const rpmNorm = Math.min(
      1,
      Math.max(0, (rpm - this.idleRpm) / Math.max(1200, this.redlineRpm - this.idleRpm)),
    );
    const load = Math.min(1, Math.max(0, throttle));

    // Overrun crackle pop only when lifting off higher RPM throttle
    if (this.prevThrottle > 0.55 && load < 0.08 && rpm > this.idleRpm + 2300) {
      this.triggerShiftPop();
    }
    this.prevThrottle = this.prevThrottle * 0.8 + load * 0.2;

    // Zero rev bleed at idle so car never raises its voice by itself
    const revActivation = Math.min(
      1,
      Math.max(0, (rpmNorm - 0.08) * 1.15 + load * 0.28),
    );
    const idleVol = (1 - revActivation * 0.88) * (0.46 + load * 0.12);
    const revVol = Math.pow(revActivation, 1.35) * (0.46 + load * 0.42);

    this.idleGain.gain.setTargetAtTime(idleVol, now, 0.06);
    this.revGain.gain.setTargetAtTime(revVol, now, 0.06);

    const idleRate = 0.98 + rpmNorm * 0.36;
    const revRate = 0.72 + rpmNorm * 0.62;
    if (this.idleSrc) {
      this.idleSrc.playbackRate.setTargetAtTime(idleRate, now, 0.06);
    }
    if (this.revSrc) {
      this.revSrc.playbackRate.setTargetAtTime(revRate, now, 0.06);
    }

    // Open exhaust resonance brightness as throttle & RPM rise
    const cutoffHz =
      this.profile === 'bmw_m2_cs_s58_i6'
        ? 1300 + rpmNorm * 4400 + load * 1600
        : 1500 + rpmNorm * 4800 + load * 1800;
    this.engineFilter.frequency.setTargetAtTime(cutoffHz, now, 0.06);

    this.prevIgnition = 'running';
  }

  public triggerShiftPop(): void {
    if (!this.ctx || !this.masterGain || this.muted || !this.decodedBank.pop) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastPopMs < 320) return;
    this.lastPopMs = nowMs;

    const src = this.ctx.createBufferSource();
    src.buffer = this.decodedBank.pop;
    src.playbackRate.value = 0.92 + Math.random() * 0.18;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45, this.ctx.currentTime);
    src.connect(g);
    g.connect(this.masterGain);
    src.start();
    src.onended = () => {
      g.disconnect();
    };
  }

  public triggerImpact(severity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const s = Math.min(1, Math.max(0.15, severity));
    const now = this.ctx.currentTime;

    // Short filtered noise + low chassis thud for wall/building bumps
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
    this.stopLoops();
    try {
      this.idleGain?.disconnect();
      this.revGain?.disconnect();
      this.engineFilter?.disconnect();
      this.masterGain?.disconnect();
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close();
      }
    } catch {
      // Ignore cleanup failures
    }
    this.idleGain = null;
    this.revGain = null;
    this.engineFilter = null;
    this.masterGain = null;
    this.ctx = null;
    this.initialized = false;
  }
}

export const carAudioEngine = new CarAudioEngine();
