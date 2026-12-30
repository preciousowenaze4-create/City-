export const DODGE_SOUNDS_DATA_URL = '/assets/aistudio/sounds-data_0921f761.js';
export const DODGE_ENGINE_SCRIPT_URL = '/assets/aistudio/engine-sound_1320f181.js';

export const DODGE_ENGINE_CFG = {
  idleRpm: 800,
  redlineRpm: 6600,
  catchAt: 4.0,
  refRpm: 900,
  minRate: 0.8,
  maxRate: 2.4,
} as const;

export interface DodgeEmbeddedSounds {
  start: string;
  idle: string;
  load: string;
}

export interface DodgeDemonBuffers {
  start: AudioBuffer;
  idle: AudioBuffer;
  load: AudioBuffer;
  popNoise: AudioBuffer;
}

export interface DodgeRpmStepResult {
  rpm: number;
  popStrength: number;
  flameLevel: number;
}

export interface DodgeMixAndPitch {
  frac: number;
  loadMix: number;
  vol: number;
  idleGain: number;
  loadGain: number;
  pitch: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function stepDodgeRpmModel(params: {
  prevRpm: number;
  prevThrottle: number;
  throttle: number;
  gear: number;
  dt: number;
  hasActiveNodes: boolean;
}): DodgeRpmStepResult {
  const throttle = clamp(params.throttle, 0, 1);
  const inGear = params.gear > 0;
  const safeDt = clamp(params.dt, 0.001, 0.08);

  const ceiling =
    params.prevRpm >= DODGE_ENGINE_CFG.redlineRpm - 50
      ? DODGE_ENGINE_CFG.redlineRpm - 300
      : DODGE_ENGINE_CFG.redlineRpm;
  const target = DODGE_ENGINE_CFG.idleRpm + throttle * (ceiling - DODGE_ENGINE_CFG.idleRpm);
  const rampRate = target > params.prevRpm ? (inGear ? 2.2 : 5.5) : (inGear ? 3.0 : 2.5);
  let rpm =
    params.prevRpm + (target - params.prevRpm) * (1 - Math.exp(-rampRate * safeDt));
  rpm = clamp(rpm, DODGE_ENGINE_CFG.idleRpm * 0.95, DODGE_ENGINE_CFG.redlineRpm);

  const liftOff = params.prevThrottle > 0.6 && throttle < 0.15;
  let popStrength = 0;
  if (liftOff && params.hasActiveNodes && rpm > DODGE_ENGINE_CFG.idleRpm + 2500) {
    popStrength = clamp(
      (rpm - 2500) / (DODGE_ENGINE_CFG.redlineRpm - 2500),
      0.2,
      1,
    );
  }

  const nearRedline = clamp(
    (rpm - DODGE_ENGINE_CFG.redlineRpm * 0.85) / (DODGE_ENGINE_CFG.redlineRpm * 0.15),
    0,
    1,
  );
  const flameLevel = nearRedline * clamp((throttle - 0.7) / 0.3, 0, 1);

  return { rpm, popStrength, flameLevel };
}

export function computeDodgeMixAndPitch(rpm: number, throttle: number): DodgeMixAndPitch {
  const thr = clamp(throttle, 0, 1);
  const frac = clamp(
    (rpm - DODGE_ENGINE_CFG.idleRpm) / (DODGE_ENGINE_CFG.redlineRpm - DODGE_ENGINE_CFG.idleRpm),
    0,
    1,
  );
  const loadMix = clamp(frac * 1.1 + thr * 0.3, 0, 1);
  const vol = 0.6 + 0.4 * thr;
  const idleGain = (1 - loadMix) * 0.9 * vol;
  const loadGain = (0.12 + loadMix * 0.88) * vol;
  const pitch = clamp(
    Math.sqrt(Math.max(1, rpm) / DODGE_ENGINE_CFG.refRpm),
    DODGE_ENGINE_CFG.minRate,
    DODGE_ENGINE_CFG.maxRate,
  );
  return { frac, loadMix, vol, idleGain, loadGain, pitch };
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes.buffer;
  }
  const buf = Buffer.from(b64, 'base64');
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

let cachedSoundsPromise: Promise<DodgeEmbeddedSounds | null> | null = null;

export function loadDodgeSoundsData(): Promise<DodgeEmbeddedSounds | null> {
  if (!cachedSoundsPromise) {
    cachedSoundsPromise = (async () => {
      try {
        const modUrl =
          typeof window !== 'undefined'
            ? DODGE_SOUNDS_DATA_URL
            : new URL(`../../public${DODGE_SOUNDS_DATA_URL}`, import.meta.url).href;
        const mod = (await import(/* @vite-ignore */ modUrl)) as {
          SOUNDS?: Partial<DodgeEmbeddedSounds>;
        };
        const sounds = mod?.SOUNDS;
        if (
          sounds &&
          typeof sounds.start === 'string' &&
          typeof sounds.idle === 'string' &&
          typeof sounds.load === 'string'
        ) {
          return {
            start: sounds.start,
            idle: sounds.idle,
            load: sounds.load,
          };
        }
        return null;
      } catch {
        cachedSoundsPromise = null;
        return null;
      }
    })();
  }
  return cachedSoundsPromise;
}

const ctxBufferPromises = new WeakMap<AudioContext, Promise<DodgeDemonBuffers | null>>();
const ctxDecodedCache = new WeakMap<AudioContext, DodgeDemonBuffers>();

function createPopNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * 0.3));
  const popBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = popBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) {
    d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.04));
  }
  return popBuf;
}

export function getDecodedDodgeBuffersSync(ctx: AudioContext): DodgeDemonBuffers | null {
  return ctxDecodedCache.get(ctx) ?? null;
}

export function preloadDodgeDemonBuffers(
  ctx: AudioContext,
): Promise<DodgeDemonBuffers | null> {
  const existing = ctxDecodedCache.get(ctx);
  if (existing) return Promise.resolve(existing);

  const pending = ctxBufferPromises.get(ctx);
  if (pending) return pending;

  const task = (async (): Promise<DodgeDemonBuffers | null> => {
    try {
      const sounds = await loadDodgeSoundsData();
      if (!sounds || (ctx.state as string) === 'closed') return null;

      const [start, idle, load] = await Promise.all([
        ctx.decodeAudioData(base64ToArrayBuffer(sounds.start)),
        ctx.decodeAudioData(base64ToArrayBuffer(sounds.idle)),
        ctx.decodeAudioData(base64ToArrayBuffer(sounds.load)),
      ]);
      if ((ctx.state as string) === 'closed') return null;

      const bundle: DodgeDemonBuffers = {
        start,
        idle,
        load,
        popNoise: createPopNoiseBuffer(ctx),
      };
      ctxDecodedCache.set(ctx, bundle);
      return bundle;
    } catch {
      ctxBufferPromises.delete(ctx);
      return null;
    }
  })();

  ctxBufferPromises.set(ctx, task);
  return task;
}

interface LoopPair {
  src: AudioBufferSourceNode;
  g: GainNode;
}

interface ActiveDodgeNodes {
  startSrc: AudioBufferSourceNode | null;
  startGain: GainNode | null;
  catchTime: number;
  idle: LoopPair;
  load: LoopPair;
}

/**
 * Exact Web Audio engine implementation matching `/assets/aistudio/engine-sound_1320f181.js`
 * and `/assets/aistudio/sounds-data_0921f761.js`, routed into the provided AudioContext destination node.
 */
export class DodgeDemonEngineVoice {
  public readonly output: GainNode;
  public onPop: ((strength: number) => void) | null = null;
  public onFlame: ((level: number) => void) | null = null;

  private readonly ctx: AudioContext;
  private readonly buffers: DodgeDemonBuffers;
  private nodes: ActiveDodgeNodes | null = null;
  private currentRpm: number = DODGE_ENGINE_CFG.idleRpm;
  private prevThrottle = 0;
  private readonly input = { throttle: 0, gear: 0 };

  constructor(
    ctx: AudioContext,
    destination: AudioNode,
    buffers: DodgeDemonBuffers,
  ) {
    this.ctx = ctx;
    this.buffers = buffers;
    this.output = ctx.createGain();
    this.output.gain.value = 0.9;
    this.output.connect(destination);
  }

  public rpm(): number {
    return this.currentRpm;
  }

  public isActive(): boolean {
    return this.nodes !== null;
  }

  public isWaitingForCatch(): boolean {
    return this.nodes !== null && this.ctx.currentTime < this.nodes.catchTime;
  }

  private makeLoop(buffer: AudioBuffer, when: number): LoopPair {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    src.connect(g).connect(this.output);
    src.start(when);
    return { src, g };
  }

  private playPop(strength: number): void {
    if (this.ctx.state !== 'running') return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers.popNoise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900 + 600 * strength;
    filter.Q.value = 0.8;
    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    g.gain.setValueAtTime(0.15 + 0.5 * strength, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    src.connect(filter).connect(g).connect(this.output);
    src.onended = () => {
      try {
        src.disconnect();
        filter.disconnect();
        g.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };
    src.start(now);
  }

  public start(): void {
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (this.nodes) {
      this.stop(true);
    }

    const t0 = this.ctx.currentTime + 0.02;
    const catchTime = t0 + DODGE_ENGINE_CFG.catchAt;

    const startSrc = this.ctx.createBufferSource();
    startSrc.buffer = this.buffers.start;
    const startGain = this.ctx.createGain();
    startGain.gain.setValueAtTime(1, t0);
    startGain.gain.setValueAtTime(1, catchTime + 0.1);
    startGain.gain.linearRampToValueAtTime(0, catchTime + 0.6);
    startSrc.connect(startGain).connect(this.output);
    startSrc.onended = () => {
      try {
        startSrc.disconnect();
        startGain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };
    startSrc.start(t0);

    this.nodes = {
      startSrc,
      startGain,
      catchTime,
      idle: this.makeLoop(this.buffers.idle, catchTime),
      load: this.makeLoop(this.buffers.load, catchTime),
    };
    this.currentRpm = DODGE_ENGINE_CFG.idleRpm;
    this.prevThrottle = 0;
  }

  /**
   * Used only when entering running state without a fresh key turn (e.g. seamless
   * Garage -> Play transfer if not started yet, or upgrading in place). Never restarts an active start sequence.
   */
  public startImmediateRunning(): void {
    if (this.nodes) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime;
    this.nodes = {
      startSrc: null,
      startGain: null,
      catchTime: now,
      idle: this.makeLoop(this.buffers.idle, now),
      load: this.makeLoop(this.buffers.load, now),
    };
    this.currentRpm = DODGE_ENGINE_CFG.idleRpm;
    this.prevThrottle = 0;
  }

  public setInput({ throttle, gear }: { throttle?: number; gear?: number }): void {
    if (throttle !== undefined) {
      this.input.throttle = clamp(throttle, 0, 1);
    }
    if (gear !== undefined) {
      this.input.gear = gear;
    }
  }

  public triggerManualPop(strength = 0.7): void {
    if (!this.nodes) return;
    const s = clamp(strength, 0.2, 1);
    this.playPop(s);
    this.onPop?.(s);
  }

  public update(dt: number): void {
    const throttle = this.input.throttle;
    const step = stepDodgeRpmModel({
      prevRpm: this.currentRpm,
      prevThrottle: this.prevThrottle,
      throttle,
      gear: this.input.gear,
      dt,
      hasActiveNodes: this.nodes !== null,
    });
    this.currentRpm = step.rpm;

    if (step.popStrength > 0) {
      this.playPop(step.popStrength);
      this.onPop?.(step.popStrength);
    }
    this.prevThrottle = throttle;
    this.onFlame?.(step.flameLevel);

    if (!this.nodes) return;
    const now = this.ctx.currentTime;
    if (now < this.nodes.catchTime) return;

    const { idleGain, loadGain, pitch } = computeDodgeMixAndPitch(this.currentRpm, throttle);
    const tc = 0.06;
    this.nodes.idle.g.gain.setTargetAtTime(idleGain, now, tc);
    this.nodes.load.g.gain.setTargetAtTime(loadGain, now, tc);
    this.nodes.idle.src.playbackRate.setTargetAtTime(pitch, now, tc);
    this.nodes.load.src.playbackRate.setTargetAtTime(pitch, now, tc);
  }

  public stop(instant = false): void {
    if (!this.nodes) return;
    const n = this.nodes;
    this.nodes = null;
    this.onFlame?.(0);

    const now = this.ctx.currentTime;
    const fade = instant ? 0.01 : 0.4;
    for (const layer of [n.idle, n.load]) {
      layer.g.gain.cancelScheduledValues(now);
      layer.g.gain.setTargetAtTime(0, now, fade / 3);
      layer.src.stop(now + fade + 0.05);
      layer.src.onended = () => {
        try {
          layer.src.disconnect();
          layer.g.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      };
    }
    if (n.startGain) {
      n.startGain.gain.cancelScheduledValues(now);
      n.startGain.gain.setTargetAtTime(0, now, fade / 3);
    }
    if (n.startSrc) {
      try {
        n.startSrc.stop(now + fade + 0.05);
      } catch {
        // Already ended
      }
    }
  }

  public dispose(): void {
    this.stop(true);
    try {
      this.output.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }
}
