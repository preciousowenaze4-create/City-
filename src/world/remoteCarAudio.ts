import { getGameSettings } from './gameSettings';
import { getCatalogVehicles, type GarageVehicleSpec } from './garageVehicles';
import type { RemotePlayerRecord } from './onlineMultiplayer';

interface DecodedCarClips {
  idle: AudioBuffer | null;
  high: AudioBuffer | null;
  supercharger: AudioBuffer | null;
}

interface RemoteVoice {
  playerId: string;
  carId: string;
  masterGain: GainNode;
  panner: StereoPannerNode | null;
  idleSrc: AudioBufferSourceNode | null;
  idleGain: GainNode;
  highSrc: AudioBufferSourceNode | null;
  highGain: GainNode;
  scSrc: AudioBufferSourceNode | null;
  scGain: GainNode | null;
  smoothRpm: number;
  smoothThr: number;
  disposed: boolean;
}

const MAX_ACTIVE_VOICES = 4;
const FULL_VOL_DIST_M = 5.5;
const SILENT_DIST_M = 85;

function findSpec(carId: string): GarageVehicleSpec {
  const catalog = getCatalogVehicles();
  return catalog.find((c) => c.id === carId) ?? catalog[0];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Lightweight 3D spatial Web Audio engine for nearby online multiplayer cars.
 * Plays each friend's real engine idle + load loops pitch-shifted by live RPM
 * and crossfaded by live throttle (including revving in Park/Neutral).
 */
export class RemoteCarAudioEngine {
  private ctx: AudioContext | null = null;
  private clipCache = new Map<string, Promise<DecodedCarClips>>();
  private decodedClips = new Map<string, DecodedCarClips>();
  private voices = new Map<string, RemoteVoice>();
  private disposed = false;

  public unlock(): void {
    if (this.disposed || typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  private async fetchBuffer(url: string): Promise<AudioBuffer | null> {
    if (!this.ctx || !url || typeof fetch !== 'function') return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      return await this.ctx.decodeAudioData(arr);
    } catch {
      return null;
    }
  }

  private ensureClips(carId: string): DecodedCarClips | null {
    const cached = this.decodedClips.get(carId);
    if (cached) return cached;
    if (!this.ctx) return null;
    if (!this.clipCache.has(carId)) {
      const spec = findSpec(carId);
      const idleUrl = spec.physics?.audioClips?.idle ?? '';
      const highUrl = spec.physics?.audioClips?.onHigh || spec.physics?.audioClips?.onLow || '';
      const scUrl = spec.physics?.audioClips?.supercharger ?? '';
      const task = Promise.all([
        this.fetchBuffer(idleUrl),
        this.fetchBuffer(highUrl),
        scUrl ? this.fetchBuffer(scUrl) : Promise.resolve(null),
      ]).then(([idle, high, supercharger]) => {
        const pack: DecodedCarClips = { idle, high, supercharger };
        this.decodedClips.set(carId, pack);
        return pack;
      });
      this.clipCache.set(carId, task);
    }
    return null;
  }

  private disposeVoice(voice: RemoteVoice): void {
    voice.disposed = true;
    try {
      voice.idleSrc?.stop();
    } catch {
      // Already stopped
    }
    try {
      voice.highSrc?.stop();
    } catch {
      // Already stopped
    }
    try {
      voice.scSrc?.stop();
    } catch {
      // Already stopped
    }
    try {
      voice.idleSrc?.disconnect();
      voice.highSrc?.disconnect();
      voice.scSrc?.disconnect();
      voice.idleGain.disconnect();
      voice.highGain.disconnect();
      voice.scGain?.disconnect();
      voice.panner?.disconnect();
      voice.masterGain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }

  private createVoice(playerId: string, carId: string, clips: DecodedCarClips): RemoteVoice | null {
    if (!this.ctx || this.ctx.state !== 'running') return null;
    const masterGain = this.ctx.createGain();
    masterGain.gain.value = 0;

    const panner =
      typeof this.ctx.createStereoPanner === 'function' ? this.ctx.createStereoPanner() : null;
    if (panner) {
      masterGain.connect(panner);
      panner.connect(this.ctx.destination);
    } else {
      masterGain.connect(this.ctx.destination);
    }

    const idleGain = this.ctx.createGain();
    idleGain.gain.value = 0;
    idleGain.connect(masterGain);

    const highGain = this.ctx.createGain();
    highGain.gain.value = 0;
    highGain.connect(masterGain);

    let idleSrc: AudioBufferSourceNode | null = null;
    if (clips.idle) {
      idleSrc = this.ctx.createBufferSource();
      idleSrc.buffer = clips.idle;
      idleSrc.loop = true;
      idleSrc.connect(idleGain);
      idleSrc.start();
    }

    let highSrc: AudioBufferSourceNode | null = null;
    if (clips.high) {
      highSrc = this.ctx.createBufferSource();
      highSrc.buffer = clips.high;
      highSrc.loop = true;
      highSrc.connect(highGain);
      highSrc.start();
    }

    let scSrc: AudioBufferSourceNode | null = null;
    let scGain: GainNode | null = null;
    if (clips.supercharger) {
      scGain = this.ctx.createGain();
      scGain.gain.value = 0;
      const scFilter = this.ctx.createBiquadFilter();
      scFilter.type = 'highpass';
      scFilter.frequency.value = 220;
      const scBody = this.ctx.createBiquadFilter();
      scBody.type = 'peaking';
      scBody.frequency.value = 920;
      scBody.Q.value = 0.72;
      scBody.gain.value = 2.2;
      const scLp = this.ctx.createBiquadFilter();
      scLp.type = 'lowpass';
      scLp.frequency.value = 2800;
      scSrc = this.ctx.createBufferSource();
      scSrc.buffer = clips.supercharger;
      scSrc.loop = true;
      scSrc.connect(scFilter);
      scFilter.connect(scBody);
      scBody.connect(scLp);
      scLp.connect(scGain);
      scGain.connect(masterGain);
      scSrc.start();
    }

    return {
      playerId,
      carId,
      masterGain,
      panner,
      idleSrc,
      idleGain,
      highSrc,
      highGain,
      scSrc,
      scGain,
      smoothRpm: 900,
      smoothThr: 0,
      disposed: false,
    };
  }

  public clearAll(): void {
    for (const v of this.voices.values()) {
      this.disposeVoice(v);
    }
    this.voices.clear();
  }

  public update(
    dt: number,
    remoteMap: ReadonlyMap<string, RemotePlayerRecord>,
    listenerX: number,
    listenerZ: number,
    listenerYaw: number,
  ): void {
    if (this.disposed || !this.ctx || this.ctx.state !== 'running') return;

    const settings = getGameSettings();
    const userVol = clamp((settings.other.soundVolume / 100) * (settings.other.carVolume / 100), 0, 1);
    if (userVol <= 0.01) {
      for (const v of this.voices.values()) {
        v.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
      }
      return;
    }

    // Pick closest active remote cars within hearing distance
    const candidates: Array<{ rec: RemotePlayerRecord; dist: number }> = [];
    for (const rec of remoteMap.values()) {
      if (rec.state.ign === 0) continue;
      const dist = Math.hypot(rec.state.x - listenerX, rec.state.z - listenerZ);
      if (dist <= SILENT_DIST_M) {
        candidates.push({ rec, dist });
      }
    }
    candidates.sort((a, b) => a.dist - b.dist);
    const active = candidates.slice(0, MAX_ACTIVE_VOICES);
    const activeIds = new Set(active.map((c) => c.rec.playerId));

    // Tear down voices for cars that moved away, turned off ignition, or left
    for (const [pid, voice] of Array.from(this.voices.entries())) {
      if (!activeIds.has(pid)) {
        this.disposeVoice(voice);
        this.voices.delete(pid);
      }
    }

    const now = this.ctx.currentTime;
    const rightX = Math.cos(listenerYaw);
    const rightZ = -Math.sin(listenerYaw);
    const lerp = clamp(1 - Math.exp(-10 * dt), 0.05, 1);

    for (const { rec, dist } of active) {
      const pid = rec.playerId;
      const st = rec.state;
      let voice = this.voices.get(pid);
      if (voice && voice.carId !== rec.carId) {
        this.disposeVoice(voice);
        this.voices.delete(pid);
        voice = undefined;
      }

      if (!voice) {
        const clips = this.ensureClips(rec.carId);
        if (!clips || (!clips.idle && !clips.high)) continue;
        const created = this.createVoice(pid, rec.carId, clips);
        if (!created) continue;
        voice = created;
        this.voices.set(pid, voice);
      }

      const spec = findSpec(rec.carId);
      const idleRpm = spec.physics?.idleRpm || 820;
      const redlineRpm = spec.physics?.redlineRpm || 7200;
      const impliedRpm = idleRpm + clamp(Math.abs(st.spd) / 180, 0, 1) * (redlineRpm - idleRpm) * 0.85;
      const targetRpm =
        typeof st.rpm === 'number' && Number.isFinite(st.rpm) && st.rpm > 100
          ? clamp(st.rpm, idleRpm * 0.7, redlineRpm * 1.05)
          : impliedRpm;
      const targetThr =
        typeof st.thr === 'number' && Number.isFinite(st.thr)
          ? clamp(st.thr, 0, 1)
          : Math.abs(st.spd) > 1.5
            ? 0.45
            : 0;

      voice.smoothRpm += (targetRpm - voice.smoothRpm) * lerp;
      voice.smoothThr += (targetThr - voice.smoothThr) * lerp;

      const rpmNorm = clamp((voice.smoothRpm - idleRpm) / Math.max(1200, redlineRpm - idleRpm), 0, 1);
      const distNorm = clamp((dist - FULL_VOL_DIST_M) / (SILENT_DIST_M - FULL_VOL_DIST_M), 0, 1);
      // Smooth inverse-quadratic attenuation so nearby revs feel punchy & distant cars fade cleanly
      const atten = (1 - distNorm) * (1 - distNorm);
      const baseVol = userVol * 0.58 * atten * (0.62 + 0.38 * Math.max(voice.smoothThr, rpmNorm));

      voice.masterGain.gain.setTargetAtTime(baseVol, now, 0.05);

      if (voice.panner) {
        const dx = st.x - listenerX;
        const dz = st.z - listenerZ;
        const inv = dist > 0.5 ? 1 / dist : 0;
        const pan = clamp((dx * rightX + dz * rightZ) * inv, -1, 1);
        voice.panner.pan.setTargetAtTime(pan, now, 0.06);
      }

      if (voice.idleSrc) {
        voice.idleSrc.playbackRate.setTargetAtTime(0.88 + rpmNorm * 0.9, now, 0.06);
      }
      if (voice.highSrc) {
        // High loop recorded around ~4500 RPM equivalent
        voice.highSrc.playbackRate.setTargetAtTime(0.55 + rpmNorm * 1.15, now, 0.06);
      }

      const highMix = clamp(rpmNorm * 0.78 + voice.smoothThr * 0.65, 0, 1);
      const idleMix = clamp(1 - highMix * 0.72, 0.12, 1);
      voice.idleGain.gain.setTargetAtTime(idleMix, now, 0.05);
      voice.highGain.gain.setTargetAtTime(highMix * 0.95, now, 0.05);

      if (voice.scSrc && voice.scGain) {
        voice.scSrc.playbackRate.setTargetAtTime(0.52 + rpmNorm * 0.58, now, 0.06);
        const scIdle = voice.smoothThr < 0.04 && rpmNorm < 0.14;
        const scLoad = clamp(voice.smoothThr * 0.90 + (rpmNorm > 0.14 ? rpmNorm * 0.15 : 0), 0, 1);
        const scMix = scIdle ? 0 : clamp(Math.pow(rpmNorm, 0.65) * scLoad * 0.48, 0, 0.52);
        voice.scGain.gain.setTargetAtTime(scMix, now, 0.05);
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.clearAll();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
