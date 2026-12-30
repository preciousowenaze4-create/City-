import { carAudioEngine } from './carAudioEngine';
import { clampNumber, computeMultiBandWeights } from './carAudioMath';
import {
  type DodgeDemonBuffers,
  DodgeDemonEngineVoice,
  preloadDodgeDemonBuffers,
} from './dodgeDemonSound';
import { getGameSettings } from './gameSettings';
import { getCatalogVehicles, type GarageVehicleSpec } from './garageVehicles';
import type { RemotePlayerRecord } from './onlineMultiplayer';

interface DecodedLoopBand {
  rpm: number;
  url: string;
  buffer: AudioBuffer;
}

interface DecodedCarClips {
  isDodge?: boolean;
  dodgeBuffers?: DodgeDemonBuffers | null;
  start: AudioBuffer | null;
  idle: AudioBuffer | null;
  onLoops: DecodedLoopBand[];
  supercharger: AudioBuffer | null;
  pop: AudioBuffer | null;
}

interface LoopVoiceBand {
  rpm: number;
  src: AudioBufferSourceNode;
  gain: GainNode;
}

interface RemoteVoice {
  playerId: string;
  carId: string;
  isDodge?: boolean;
  dodgeVoice?: DodgeDemonEngineVoice;
  masterGain: GainNode;
  panner: StereoPannerNode | null;
  idleSrc: AudioBufferSourceNode | null;
  idleGain: GainNode;
  bands: LoopVoiceBand[];
  scSrc: AudioBufferSourceNode | null;
  scGain: GainNode | null;
  scFilterNodes: BiquadFilterNode[];
  screechSrc: AudioBufferSourceNode | null;
  screechGain: GainNode | null;
  screechBand: BiquadFilterNode | null;
  popBuffer: AudioBuffer | null;
  startBuffer: AudioBuffer | null;
  smoothRpm: number;
  smoothThr: number;
  smoothSmk: number;
  prevRawThr: number;
  prevIgn: 0 | 1 | 2;
  lastPopAtMs: number;
  lastStartAtMs: number;
  lastHitAtMs: number;
  lastPopSeq?: number;
  lastHitSeq?: number;
  disposed: boolean;
}

const MAX_ACTIVE_VOICES_DESKTOP = 4;
const MAX_ACTIVE_VOICES_MOBILE = 2;
const FULL_VOL_DIST_M = 8;
const SILENT_DIST_M = 85;

function findSpec(carId: string): GarageVehicleSpec {
  const catalog = getCatalogVehicles();
  return catalog.find((c) => c.id === carId) ?? catalog[0];
}

function resolveLoopSpecs(spec: GarageVehicleSpec): Array<{ rpm: number; url: string }> {
  const clips = spec.physics?.audioClips;
  if (!clips) return [];
  if (clips.onLoops && clips.onLoops.length > 0) {
    return [...clips.onLoops]
      .filter((l) => Boolean(l?.url) && Number.isFinite(l.rpm) && l.rpm > 0)
      .sort((a, b) => a.rpm - b.rpm);
  }
  const fallback: Array<{ rpm: number; url: string }> = [];
  if (clips.onLow) {
    fallback.push({ rpm: clips.stemRpms?.onLow ?? 2400, url: clips.onLow });
  }
  if (clips.onHigh && clips.onHigh !== clips.onLow) {
    fallback.push({ rpm: clips.stemRpms?.onHigh ?? 4800, url: clips.onHigh });
  }
  fallback.sort((a, b) => a.rpm - b.rpm);
  return fallback;
}

/**
 * Lightweight 3D spatial Web Audio engine for nearby online multiplayer cars.
 * Reuses the local CarAudioEngine's unlocked AudioContext & decoded WAV cache
 * (zero duplicate contexts, downloads, or decodes) and plays real starter crank,
 * idle, multi-RPM engine bands, supercharger whine, and lift-off exhaust pops
 * matching each remote player's live ignition, RPM, and throttle.
 */
export class RemoteCarAudioEngine {
  private clipTasks = new Map<string, Promise<DecodedCarClips>>();
  private decodedClips = new Map<string, DecodedCarClips>();
  private voices = new Map<string, RemoteVoice>();
  private lastKnownIgn = new Map<string, 0 | 1 | 2>();
  private noiseBuffer: AudioBuffer | null = null;
  private disposed = false;

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.noiseBuffer) return this.noiseBuffer;
    try {
      const len = Math.floor(ctx.sampleRate * 1.4);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let s = 22222;
      for (let i = 0; i < len; i++) {
        s = (s * 1664525 + 1013904223) >>> 0;
        data[i] = (s / 0xffffffff) * 2 - 1;
      }
      this.noiseBuffer = buf;
      return buf;
    } catch {
      return null;
    }
  }

  private playRemoteImpact(
    ctx: AudioContext,
    voice: RemoteVoice,
    severity: number,
  ): void {
    if (ctx.state !== 'running' || voice.disposed) return;
    const sev = clampNumber(severity, 0.16, 1.0);
    const now = ctx.currentTime;
    try {
      // Deep heavy sub-bass body slam
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(106 + sev * 42, now);
      osc.frequency.exponentialRampToValueAtTime(28, now + 0.22 + sev * 0.16);
      oscGain.gain.setValueAtTime(0.62 * sev, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28 + sev * 0.18);
      osc.connect(oscGain);
      oscGain.connect(voice.masterGain);
      osc.start(now);
      osc.stop(now + 0.48);

      // Metallic crunch burst from shared noise buffer
      const noise = this.ensureNoiseBuffer(ctx);
      if (noise) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(860 + sev * 900, now);
        bp.Q.value = 1.25;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.46 * sev, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18 + sev * 0.18);
        src.connect(bp);
        bp.connect(nGain);
        nGain.connect(voice.masterGain);
        src.start(now, Math.random() * 0.5, 0.38);
      }

      // Secondary heavy concrete body-bounce thud on big hits
      if (sev > 0.52) {
        const t2 = now + 0.105;
        const osc2 = ctx.createOscillator();
        const g2 = ctx.createGain();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(88, t2);
        osc2.frequency.exponentialRampToValueAtTime(26, t2 + 0.16);
        g2.gain.setValueAtTime(0.32 * sev, t2);
        g2.gain.exponentialRampToValueAtTime(0.001, t2 + 0.20);
        osc2.connect(g2);
        g2.connect(voice.masterGain);
        osc2.start(t2);
        osc2.stop(t2 + 0.22);
      }
    } catch {
      // Ignore transient Web Audio scheduling errors
    }
  }

  public unlock(): void {
    if (this.disposed || typeof window === 'undefined') return;
    void carAudioEngine.unlock();
  }

  private getOrLoadUrl(url: string): Promise<AudioBuffer | null> {
    if (!url) return Promise.resolve(null);
    const cached = carAudioEngine.getSharedBuffer(url);
    if (cached) return Promise.resolve(cached);
    return carAudioEngine.loadSharedBuffer(url);
  }

  private ensureClips(carId: string): DecodedCarClips | null {
    const cached = this.decodedClips.get(carId);
    if (cached) return cached;

    const ctx = carAudioEngine.getSharedAudioContext();
    if (!ctx) return null;

    if (!this.clipTasks.has(carId)) {
      const spec = findSpec(carId);
      if (spec.physics?.engineProfile === 'dodge_hellcat_v8') {
        const task = preloadDodgeDemonBuffers(ctx)
          .then((dodgeBuffers): DecodedCarClips => {
            const pack: DecodedCarClips = {
              isDodge: true,
              dodgeBuffers,
              start: null,
              idle: null,
              onLoops: [],
              supercharger: null,
              pop: null,
            };
            if (dodgeBuffers) {
              this.decodedClips.set(carId, pack);
            } else {
              this.clipTasks.delete(carId);
            }
            return pack;
          })
          .catch(() => {
            this.clipTasks.delete(carId);
            return {
              isDodge: true,
              dodgeBuffers: null,
              start: null,
              idle: null,
              onLoops: [],
              supercharger: null,
              pop: null,
            };
          });
        this.clipTasks.set(carId, task);
        return null;
      }

      const clips = spec.physics?.audioClips;
      const startUrl = clips?.start ?? '';
      const idleUrl = clips?.idle ?? '';
      const scUrl = clips?.supercharger ?? '';
      const popUrl = clips?.pop ?? '';
      const loopSpecs = resolveLoopSpecs(spec);

      const task = Promise.all([
        this.getOrLoadUrl(startUrl),
        this.getOrLoadUrl(idleUrl),
        Promise.all(
          loopSpecs.map(async (ls) => {
            const buffer = await this.getOrLoadUrl(ls.url);
            return buffer ? { rpm: ls.rpm, url: ls.url, buffer } : null;
          }),
        ),
        this.getOrLoadUrl(scUrl),
        this.getOrLoadUrl(popUrl),
      ])
        .then(([start, idle, rawBands, supercharger, pop]) => {
          const onLoops = rawBands.filter((b): b is DecodedLoopBand => b !== null);
          const pack: DecodedCarClips = { start, idle, onLoops, supercharger, pop };
          // Only permanently cache if at least one audible clip decoded successfully
          if (start || idle || onLoops.length > 0) {
            this.decodedClips.set(carId, pack);
          } else {
            this.clipTasks.delete(carId);
          }
          return pack;
        })
        .catch(() => {
          this.clipTasks.delete(carId);
          return { start: null, idle: null, onLoops: [], supercharger: null, pop: null };
        });

      this.clipTasks.set(carId, task);
    }
    return null;
  }

  private playOneShot(
    ctx: AudioContext,
    voice: RemoteVoice,
    buffer: AudioBuffer | null,
    gainLevel: number,
    playbackRate: number,
  ): void {
    if (!buffer || ctx.state !== 'running' || voice.disposed) return;
    try {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      src.buffer = buffer;
      src.playbackRate.value = clampNumber(playbackRate, 0.72, 1.38);
      g.gain.value = clampNumber(gainLevel, 0, 1.2);
      src.connect(g);
      g.connect(voice.masterGain);
      src.onended = () => {
        try {
          src.disconnect();
          g.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      };
      src.start();
    } catch {
      // Ignore transient one-shot errors
    }
  }

  private disposeVoice(voice: RemoteVoice): void {
    voice.disposed = true;
    voice.dodgeVoice?.dispose();
    try {
      voice.idleSrc?.stop();
    } catch {
      // Already stopped
    }
    for (const band of voice.bands) {
      try {
        band.src.stop();
      } catch {
        // Already stopped
      }
      try {
        band.src.disconnect();
        band.gain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
    try {
      voice.scSrc?.stop();
    } catch {
      // Already stopped
    }
    try {
      voice.screechSrc?.stop();
    } catch {
      // Already stopped
    }
    try {
      voice.idleSrc?.disconnect();
      voice.idleGain.disconnect();
      voice.scSrc?.disconnect();
      for (const f of voice.scFilterNodes) f.disconnect();
      voice.scGain?.disconnect();
      voice.screechSrc?.disconnect();
      voice.screechBand?.disconnect();
      voice.screechGain?.disconnect();
      voice.panner?.disconnect();
      voice.masterGain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }

  private createVoice(
    ctx: AudioContext,
    playerId: string,
    carId: string,
    clips: DecodedCarClips,
    initialIgn: 0 | 1 | 2,
  ): RemoteVoice | null {
    if (ctx.state !== 'running') return null;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    const panner =
      typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      masterGain.connect(panner);
      panner.connect(ctx.destination);
    } else {
      masterGain.connect(ctx.destination);
    }

    const idleGain = ctx.createGain();
    idleGain.gain.value = 0;
    idleGain.connect(masterGain);

    let dodgeVoice: DodgeDemonEngineVoice | undefined;
    if (clips.isDodge && clips.dodgeBuffers) {
      dodgeVoice = new DodgeDemonEngineVoice(ctx, masterGain, clips.dodgeBuffers);
      if (initialIgn === 1) {
        dodgeVoice.startImmediateRunning();
      }
    }

    let idleSrc: AudioBufferSourceNode | null = null;
    if (!dodgeVoice && clips.idle) {
      idleSrc = ctx.createBufferSource();
      idleSrc.buffer = clips.idle;
      idleSrc.loop = true;
      idleSrc.connect(idleGain);
      idleSrc.start();
    }

    const bands: LoopVoiceBand[] = [];
    if (!dodgeVoice) {
      for (const band of clips.onLoops) {
        const gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(masterGain);
        const src = ctx.createBufferSource();
        src.buffer = band.buffer;
        src.loop = true;
        src.connect(gain);
        src.start();
        bands.push({ rpm: band.rpm, src, gain });
      }
    }

    let scSrc: AudioBufferSourceNode | null = null;
    let scGain: GainNode | null = null;
    const scFilterNodes: BiquadFilterNode[] = [];
    if (!dodgeVoice && clips.supercharger) {
      scGain = ctx.createGain();
      scGain.gain.value = 0;

      const scHp = ctx.createBiquadFilter();
      scHp.type = 'highpass';
      scHp.frequency.value = 520;
      scHp.Q.value = 0.78;

      const scBody = ctx.createBiquadFilter();
      scBody.type = 'peaking';
      scBody.frequency.value = 960;
      scBody.Q.value = 1.1;
      scBody.gain.value = 2.6;

      const scLp = ctx.createBiquadFilter();
      scLp.type = 'lowpass';
      scLp.frequency.value = 1950;
      scLp.Q.value = 0.78;

      scSrc = ctx.createBufferSource();
      scSrc.buffer = clips.supercharger;
      scSrc.loop = true;
      scSrc.connect(scHp);
      scHp.connect(scBody);
      scBody.connect(scLp);
      scLp.connect(scGain);
      scGain.connect(masterGain);
      scFilterNodes.push(scHp, scBody, scLp);
      scSrc.start();
    }

    // Shared noise-based spatial tire screech loop (gain stays 0 unless remote car actually drifts/slides)
    let screechSrc: AudioBufferSourceNode | null = null;
    let screechGain: GainNode | null = null;
    let screechBand: BiquadFilterNode | null = null;
    const noiseBuf = this.ensureNoiseBuffer(ctx);
    if (noiseBuf) {
      screechGain = ctx.createGain();
      screechGain.gain.value = 0;
      screechBand = ctx.createBiquadFilter();
      screechBand.type = 'bandpass';
      screechBand.frequency.value = 1480;
      screechBand.Q.value = 4.2;
      screechSrc = ctx.createBufferSource();
      screechSrc.buffer = noiseBuf;
      screechSrc.loop = true;
      screechSrc.connect(screechBand);
      screechBand.connect(screechGain);
      screechGain.connect(masterGain);
      screechSrc.start();
    }

    return {
      playerId,
      carId,
      isDodge: Boolean(dodgeVoice),
      dodgeVoice,
      masterGain,
      panner,
      idleSrc,
      idleGain,
      bands,
      scSrc,
      scGain,
      scFilterNodes,
      screechSrc,
      screechGain,
      screechBand,
      popBuffer: clips.pop,
      startBuffer: clips.start,
      smoothRpm: 800,
      smoothThr: 0,
      smoothSmk: 0,
      prevRawThr: 0,
      prevIgn: initialIgn,
      lastPopAtMs: 0,
      lastStartAtMs: 0,
      lastHitAtMs: 0,
      disposed: false,
    };
  }

  public clearAll(): void {
    for (const v of this.voices.values()) {
      this.disposeVoice(v);
    }
    this.voices.clear();
    this.lastKnownIgn.clear();
  }

  public update(
    dt: number,
    remoteMap: ReadonlyMap<string, RemotePlayerRecord>,
    listenerX: number,
    listenerZ: number,
    listenerYaw: number,
    isMobile = false,
  ): void {
    if (this.disposed) return;
    const ctx = carAudioEngine.getSharedAudioContext();
    if (!ctx || ctx.state !== 'running') return;

    const settings = getGameSettings();
    const userVol = clampNumber(
      (settings.other.soundVolume / 100) * (settings.other.carVolume / 100),
      0,
      1,
    );

    if (userVol <= 0.01) {
      for (const v of this.voices.values()) {
        v.masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
      }
      return;
    }

    // Track closest active remote cars within hearing radius (including cranking cars)
    const candidates: Array<{ rec: RemotePlayerRecord; dist: number }> = [];
    const seenPids = new Set<string>();
    for (const rec of remoteMap.values()) {
      seenPids.add(rec.playerId);
      const dist = Math.hypot(rec.state.x - listenerX, rec.state.z - listenerZ);
      if (rec.state.ign === 0 && (rec.state.smk ?? 0) < 0.14 && (rec.state.hit ?? 0) === 0) {
        this.lastKnownIgn.set(rec.playerId, 0);
        continue;
      }
      if (dist <= SILENT_DIST_M) {
        candidates.push({ rec, dist });
      } else {
        this.lastKnownIgn.set(rec.playerId, rec.state.ign === 2 ? 2 : 1);
      }
    }

    for (const pid of Array.from(this.lastKnownIgn.keys())) {
      if (!seenPids.has(pid)) this.lastKnownIgn.delete(pid);
    }

    candidates.sort((a, b) => a.dist - b.dist);
    const maxVoices = isMobile ? MAX_ACTIVE_VOICES_MOBILE : MAX_ACTIVE_VOICES_DESKTOP;
    const active = candidates.slice(0, maxVoices);
    const activeIds = new Set(active.map((c) => c.rec.playerId));

    // Dispose voices for players who left, moved far away, or switched ignition off
    for (const [pid, voice] of Array.from(this.voices.entries())) {
      if (!activeIds.has(pid)) {
        this.disposeVoice(voice);
        this.voices.delete(pid);
      }
    }

    const now = ctx.currentTime;
    const nowMs = performance.now();
    const rightX = Math.cos(listenerYaw);
    const rightZ = -Math.sin(listenerYaw);
    const rpmLerp = clampNumber(1 - Math.exp(-12 * dt), 0.06, 1);
    const thrLerp = clampNumber(1 - Math.exp(-14 * dt), 0.08, 1);

    for (const { rec, dist } of active) {
      const pid = rec.playerId;
      const st = rec.state;
      const ign: 0 | 1 | 2 = st.ign === 2 ? 2 : st.ign === 1 ? 1 : 0;
      const prevGlobalIgn = this.lastKnownIgn.get(pid) ?? 0;

      let voice = this.voices.get(pid);
      if (voice && voice.carId !== rec.carId) {
        this.disposeVoice(voice);
        this.voices.delete(pid);
        voice = undefined;
      }

      if (!voice) {
        const clips = this.ensureClips(rec.carId);
        if (
          !clips ||
          (!(clips.isDodge && clips.dodgeBuffers) && !clips.idle && clips.onLoops.length === 0 && !clips.start)
        ) {
          continue;
        }
        const created = this.createVoice(ctx, pid, rec.carId, clips, prevGlobalIgn);
        if (!created) continue;
        voice = created;
        this.voices.set(pid, voice);
      }

      const spec = findSpec(rec.carId);
      const idleRpm = spec.physics?.idleRpm || 820;
      const redlineRpm = spec.physics?.redlineRpm || 7200;
      const impliedRpm =
        idleRpm + clampNumber(Math.abs(st.spd) / 180, 0, 1) * (redlineRpm - idleRpm) * 0.85;
      const targetRpm =
        typeof st.rpm === 'number' && Number.isFinite(st.rpm) && st.rpm > 100
          ? clampNumber(st.rpm, idleRpm * 0.65, redlineRpm * 1.06)
          : impliedRpm;
      const rawThr =
        typeof st.thr === 'number' && Number.isFinite(st.thr)
          ? clampNumber(st.thr, 0, 1)
          : Math.abs(st.spd) > 1.5
            ? 0.45
            : 0;

      const distNorm = clampNumber(
        (dist - FULL_VOL_DIST_M) / (SILENT_DIST_M - FULL_VOL_DIST_M),
        0,
        1,
      );
      const atten = (1 - distNorm) * (1 - distNorm);

      // Update stereo pan first so starter crank & pops are spatialized immediately
      if (voice.panner) {
        const dx = st.x - listenerX;
        const dz = st.z - listenerZ;
        const inv = dist > 0.5 ? 1 / dist : 0;
        const pan = clampNumber((dx * rightX + dz * rightZ) * inv, -1, 1);
        voice.panner.pan.setTargetAtTime(pan, now, 0.05);
      }

      if (voice.isDodge && voice.dodgeVoice) {
        const dv = voice.dodgeVoice;
        const baseVol = clampNumber(userVol * 0.96 * atten, 0, 1.0);
        voice.masterGain.gain.setTargetAtTime(baseVol, now, 0.05);

        if (
          (ign === 2 && voice.prevIgn !== 2) ||
          (ign === 1 && prevGlobalIgn === 0 && voice.prevIgn === 0)
        ) {
          if (nowMs - voice.lastStartAtMs > 1800) {
            voice.lastStartAtMs = nowMs;
            dv.start();
          }
        } else if (ign === 1 && !dv.isActive()) {
          dv.startImmediateRunning();
        } else if (ign === 0 && dv.isActive()) {
          dv.stop(false);
        }

        const gear = Math.abs(st.spd) > 1.0 ? 1 : 0;
        dv.setInput({ throttle: ign === 2 ? 0 : rawThr, gear });
        dv.update(dt);
      } else {
        // Play real starter crank when friend cranks or switches ignition from off -> running
        if (
          (ign === 2 && voice.prevIgn !== 2) ||
          (ign === 1 && prevGlobalIgn === 0 && voice.prevIgn === 0)
        ) {
          if (nowMs - voice.lastStartAtMs > 1800) {
            voice.lastStartAtMs = nowMs;
            this.playOneShot(ctx, voice, voice.startBuffer, 0.78, 1.0);
          }
        }

        voice.smoothRpm += (targetRpm - voice.smoothRpm) * rpmLerp;
        voice.smoothThr += (rawThr - voice.smoothThr) * thrLerp;

        const rpmNorm = clampNumber(
          (voice.smoothRpm - idleRpm) / Math.max(1200, redlineRpm - idleRpm),
          0,
          1,
        );

        // Distance attenuation + clear mobile speaker presence
        const baseVol = clampNumber(
          userVol *
            0.96 *
            atten *
            (ign === 2 ? 0.92 : 0.72 + 0.28 * Math.max(voice.smoothThr, rpmNorm)),
          0,
          1.0,
        );
        voice.masterGain.gain.setTargetAtTime(baseVol, now, 0.05);

        if (ign === 2) {
          // While cranking, keep idle/load loops tucked so starter clip dominates cleanly
          voice.idleGain.gain.setTargetAtTime(0, now, 0.04);
          for (const band of voice.bands) {
            band.gain.gain.setTargetAtTime(0, now, 0.04);
          }
          if (voice.scGain) {
            voice.scGain.gain.setTargetAtTime(0, now, 0.04);
          }
        } else {
          // Real multi-band equal-power crossfade across ascending RPM-tagged engine loops
          const loadPresence = 0.68 + 0.32 * voice.smoothThr;
          const driveMix = clampNumber(rpmNorm * 1.15 + voice.smoothThr * 0.55, 0, 1);
          const idleMix =
            voice.bands.length > 0 ? clampNumber(1 - driveMix * 0.86, 0.08, 1.0) : 1.0;

          if (voice.idleSrc) {
            voice.idleSrc.playbackRate.setTargetAtTime(0.94 + rpmNorm * 0.42, now, 0.05);
            voice.idleGain.gain.setTargetAtTime(idleMix * 0.92, now, 0.05);
          }

          if (voice.bands.length > 0) {
            // Exact equal-power multi-band crossfade across real RPM-tagged recordings for every car
            const weights = computeMultiBandWeights(voice.smoothRpm, voice.bands);
            for (let i = 0; i < voice.bands.length; i++) {
              const band = voice.bands[i];
              const w = weights[i] * driveMix * loadPresence;
              const rate = clampNumber(voice.smoothRpm / Math.max(600, band.rpm), 0.55, 2.05);
              band.src.playbackRate.setTargetAtTime(rate, now, 0.04);
              band.gain.gain.setTargetAtTime(w * 0.98, now, 0.04);
            }
          }

          if (voice.scSrc && voice.scGain) {
            const scIdle = voice.smoothThr < 0.05 || rpmNorm < 0.18;
            if (scIdle) {
              voice.scGain.gain.setTargetAtTime(0, now, 0.05);
            } else {
              const boostRpm = clampNumber((rpmNorm - 0.16) / 0.84, 0, 1);
              const scLoad = clampNumber(
                voice.smoothThr * 0.92 + (boostRpm > 0.25 ? boostRpm * 0.14 : 0),
                0,
                1,
              );
              const scMix = clampNumber(
                Math.pow(boostRpm, 0.92) * Math.pow(scLoad, 1.05) * 0.44,
                0,
                0.52,
              );
              voice.scSrc.playbackRate.setTargetAtTime(0.56 + rpmNorm * 0.64, now, 0.05);
              voice.scGain.gain.setTargetAtTime(scMix, now, 0.05);
            }
          }

          // Exact real-time exhaust pop sync when remote driver fires a pop/burble
          if (typeof st.pop === 'number' && Number.isFinite(st.pop)) {
            if (voice.lastPopSeq === undefined) {
              voice.lastPopSeq = st.pop;
            } else if (st.pop !== voice.lastPopSeq) {
              voice.lastPopSeq = st.pop;
              if (voice.popBuffer && nowMs - voice.lastPopAtMs > 120) {
                voice.lastPopAtMs = nowMs;
                this.playOneShot(
                  ctx,
                  voice,
                  voice.popBuffer,
                  0.76 + rpmNorm * 0.28,
                  0.88 + Math.random() * 0.20,
                );
              }
            }
          } else if (
            voice.popBuffer &&
            voice.prevRawThr > 0.5 &&
            rawThr < 0.16 &&
            rpmNorm > 0.5 &&
            nowMs - voice.lastPopAtMs > 280
          ) {
            // Legacy fallback for packets without a pop sequence counter
            voice.lastPopAtMs = nowMs;
            this.playOneShot(ctx, voice, voice.popBuffer, 0.66 + rpmNorm * 0.28, 0.92 + Math.random() * 0.16);
          }
        }
      }

      // Real-time spatial tire screech roar synced with friend's drift/burnout smoke intensity
      const rawSmk =
        typeof st.smk === 'number' && Number.isFinite(st.smk)
          ? clampNumber(st.smk, 0, 1)
          : 0;
      voice.smoothSmk += (rawSmk - voice.smoothSmk) * clampNumber(1 - Math.exp(-10 * dt), 0.08, 1);
      if (voice.screechGain && voice.screechBand) {
        if (voice.smoothSmk > 0.14) {
          const sAmt = clampNumber((voice.smoothSmk - 0.14) / 0.86, 0, 1);
          const speedBoost = clampNumber(Math.abs(st.spd) / 60, 0.35, 1.0);
          voice.screechBand.frequency.setTargetAtTime(1280 + sAmt * 620 + speedBoost * 240, now, 0.05);
          voice.screechGain.gain.setTargetAtTime(0.32 * sAmt * speedBoost, now, 0.04);
        } else {
          voice.screechGain.gain.setTargetAtTime(0, now, 0.05);
        }
      }

      // Real-time collision crash/iron thud when friend hits a wall, pole, or car
      if (typeof st.hit === 'number' && Number.isFinite(st.hit)) {
        if (voice.lastHitSeq === undefined) {
          voice.lastHitSeq = st.hit;
        } else if (st.hit !== voice.lastHitSeq) {
          voice.lastHitSeq = st.hit;
          if (nowMs - voice.lastHitAtMs > 180) {
            voice.lastHitAtMs = nowMs;
            this.playRemoteImpact(ctx, voice, st.hsev ?? 0.55);
          }
        }
      }

      voice.prevRawThr = rawThr;
      voice.prevIgn = ign;
      this.lastKnownIgn.set(pid, ign);
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.clearAll();
    // Never close carAudioEngine's shared AudioContext here.
  }
}
