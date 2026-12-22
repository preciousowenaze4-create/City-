import { carAudioEngine } from './carAudioEngine';
import { onlineMultiplayer, type VoiceSignalPayload } from './onlineMultiplayer';

export const VOICE_MAX_DISTANCE_M = 32;
export const VOICE_FULL_VOLUME_M = 10;
const VOICE_DISCONNECT_DISTANCE_M = 46;
const IDLE_PEER_TIMEOUT_MS = 12_000;
const SYNC_INTERVAL_MS = 220;

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export interface ProximityVoiceSnapshot {
  talking: boolean;
  remoteSpeakingIds: string[];
  nearbyCount: number;
  micError: string | null;
}

interface PeerEntry {
  peerId: string;
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  remoteStream: MediaStream | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  gainNode: GainNode | null;
  pannerNode: StereoPannerNode | null;
  pendingIce: RTCIceCandidateInit[];
  remoteDescriptionSet: boolean;
  remoteTalking: boolean;
  hasLocalTrack: boolean;
  lastActiveAtMs: number;
}

export function computeProximityVoiceVolume(distanceMeters: number | null): number {
  if (distanceMeters === null || !Number.isFinite(distanceMeters)) return 0;
  if (distanceMeters <= VOICE_FULL_VOLUME_M) return 1;
  if (distanceMeters >= VOICE_MAX_DISTANCE_M) return 0;
  const t =
    (distanceMeters - VOICE_FULL_VOLUME_M) /
    (VOICE_MAX_DISTANCE_M - VOICE_FULL_VOLUME_M);
  // Smooth natural curve so close friends stay clear and distant cars fade cleanly to silence
  const clamped = Math.max(0, Math.min(1, t));
  return Number(((1 - clamped) * (1 - clamped)).toFixed(3));
}

export function computeProximityPan(
  dx: number,
  dz: number,
  rightX: number,
  rightZ: number,
  dist: number,
): number {
  if (!Number.isFinite(dist) || dist <= 0.5) return 0;
  const raw = (dx * rightX + dz * rightZ) / dist;
  return Math.max(-1, Math.min(1, Number.isFinite(raw) ? raw : 0));
}

class ProximityVoiceService {
  private listeners = new Set<(snap: ProximityVoiceSnapshot) => void>();
  private peers = new Map<string, PeerEntry>();
  private localStream: MediaStream | null = null;
  private micRequestPromise: Promise<MediaStream | null> | null = null;
  private talking = false;
  private micError: string | null = null;
  private syncTimerId: number | null = null;
  private unsubSignal: (() => void) | null = null;
  private unsubLeave: (() => void) | null = null;
  private unsubOnline: (() => void) | null = null;
  private started = false;
  private lastNearbyCount = 0;
  private lastSpeakingKey = '';
  private mutedPeerIds = new Set<string>();

  public setMutedPeer(peerId: string, muted: boolean): void {
    if (muted) {
      this.mutedPeerIds.add(peerId);
    } else {
      this.mutedPeerIds.delete(peerId);
    }
    const entry = this.peers.get(peerId);
    if (entry && muted) {
      this.applyPeerAudio(entry, 0, 0);
    }
  }

  private ensureWebAudioRoute(entry: PeerEntry): boolean {
    if (entry.gainNode && entry.sourceNode) {
      return true;
    }
    if (!entry.remoteStream) return false;
    const ctx = carAudioEngine.getSharedAudioContext();
    if (!ctx || ctx.state !== 'running' || typeof ctx.createMediaStreamSource !== 'function') {
      return false;
    }
    try {
      const sourceNode = ctx.createMediaStreamSource(entry.remoteStream);
      const gainNode = ctx.createGain();
      gainNode.gain.value = 0;
      const pannerNode =
        typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
      sourceNode.connect(gainNode);
      if (pannerNode) {
        gainNode.connect(pannerNode);
        pannerNode.connect(ctx.destination);
      } else {
        gainNode.connect(ctx.destination);
      }
      entry.sourceNode = sourceNode;
      entry.gainNode = gainNode;
      entry.pannerNode = pannerNode;
      // Mute hidden <audio> so Web Audio GainNode+StereoPannerNode controls volume cleanly on iOS Safari
      entry.audioEl.muted = true;
      return true;
    } catch {
      return false;
    }
  }

  private applyPeerAudio(entry: PeerEntry, targetVol: number, targetPan: number): void {
    const safeVol = Math.max(0, Math.min(1, targetVol));
    if (entry.gainNode) {
      const ctx = carAudioEngine.getSharedAudioContext();
      if (ctx) {
        entry.gainNode.gain.setTargetAtTime(safeVol, ctx.currentTime, 0.04);
        if (entry.pannerNode) {
          entry.pannerNode.pan.setTargetAtTime(targetPan, ctx.currentTime, 0.05);
        }
        return;
      }
    }
    // Keep audioEl muted until Web Audio is unlocked (prevents iOS Safari blasting at 1.0 volume across the map)
    entry.audioEl.muted = true;
    entry.audioEl.volume = safeVol;
  }

  public start(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    this.unsubSignal = onlineMultiplayer.onVoiceSignal((msg) => {
      void this.handleSignal(msg);
    });
    this.unsubLeave = onlineMultiplayer.onRoomLeave(() => {
      this.teardownAll(true);
    });
    this.unsubOnline = onlineMultiplayer.subscribe((snap) => {
      const online = snap.activeRoom !== null && snap.roomConnected && snap.status !== 'offline';
      if (!online && (this.peers.size > 0 || this.talking)) {
        this.teardownAll(true);
      }
    });
    this.syncTimerId = window.setInterval(() => {
      this.syncProximity();
    }, SYNC_INTERVAL_MS);
  }

  public stop(): void {
    if (!this.started) return;
    this.started = false;
    this.unsubSignal?.();
    this.unsubSignal = null;
    this.unsubLeave?.();
    this.unsubLeave = null;
    this.unsubOnline?.();
    this.unsubOnline = null;
    if (this.syncTimerId !== null) {
      window.clearInterval(this.syncTimerId);
      this.syncTimerId = null;
    }
    this.teardownAll(true);
  }

  public subscribe(listener: (snap: ProximityVoiceSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): ProximityVoiceSnapshot {
    const remoteSpeakingIds: string[] = [];
    for (const [peerId, entry] of this.peers.entries()) {
      if (!entry.remoteTalking) continue;
      const dist = onlineMultiplayer.getRemotePlayerDistanceMeters(peerId);
      if (dist !== null && dist <= VOICE_MAX_DISTANCE_M) {
        remoteSpeakingIds.push(peerId);
      }
    }
    return {
      talking: this.talking,
      remoteSpeakingIds,
      nearbyCount: this.lastNearbyCount,
      micError: this.micError,
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  private isRoomOnline(): boolean {
    const s = onlineMultiplayer.getSnapshot();
    return s.activeRoom !== null && s.roomConnected && s.status !== 'offline';
  }

  private async ensureLocalStream(): Promise<MediaStream | null> {
    if (this.localStream) return this.localStream;
    if (this.micRequestPromise) return this.micRequestPromise;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.micError = 'Microphone not available on this device.';
      this.emit();
      return null;
    }

    this.micRequestPromise = navigator.mediaDevices
      .getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      })
      .then((stream) => {
        this.localStream = stream;
        this.micError = null;
        // Apply current talking state right away (in case user released button before permission dialog resolved)
        for (const track of stream.getAudioTracks()) {
          track.enabled = this.talking;
        }
        // Attach the live mic track to any existing peer connections
        for (const entry of this.peers.values()) {
          this.attachLocalTrack(entry);
        }
        this.emit();
        return stream;
      })
      .catch(() => {
        this.micError = 'Allow microphone access to talk to nearby friends.';
        this.talking = false;
        this.emit();
        return null;
      })
      .finally(() => {
        this.micRequestPromise = null;
      });

    return this.micRequestPromise;
  }

  private attachLocalTrack(entry: PeerEntry): void {
    if (!this.localStream || entry.hasLocalTrack) return;
    const track = this.localStream.getAudioTracks()[0];
    if (!track) return;
    const alreadyAdded = entry.pc.getSenders().some((s) => s.track && s.track.id === track.id);
    if (!alreadyAdded) {
      try {
        entry.pc.addTrack(track, this.localStream);
        entry.hasLocalTrack = true;
      } catch {
        // Ignore if peer closed during attach
      }
    }
  }

  public async setTalking(active: boolean): Promise<void> {
    if (!this.isRoomOnline()) {
      if (this.talking) {
        this.talking = false;
        this.emit();
      }
      return;
    }

    this.talking = active;
    this.micError = null;

    if (active) {
      // Unlock shared Web Audio context + hidden remote audio elements on this user gesture
      void carAudioEngine.unlock();
      for (const entry of this.peers.values()) {
        entry.lastActiveAtMs = performance.now();
        this.ensureWebAudioRoute(entry);
        if (entry.audioEl.paused) {
          void entry.audioEl.play().catch(() => {});
        }
      }
      const stream = await this.ensureLocalStream();
      if (!stream || !this.talking) {
        if (stream) {
          for (const t of stream.getAudioTracks()) t.enabled = false;
        }
        this.emit();
        return;
      }
      for (const t of stream.getAudioTracks()) t.enabled = true;
      this.syncProximity();
      onlineMultiplayer.sendVoiceSignal({ to: '*', kind: 'talk', talking: true });
      this.emit();
    } else {
      if (this.localStream) {
        for (const t of this.localStream.getAudioTracks()) t.enabled = false;
      }
      onlineMultiplayer.sendVoiceSignal({ to: '*', kind: 'talk', talking: false });
      this.emit();
    }
  }

  private createPeer(peerId: string): PeerEntry | null {
    if (typeof RTCPeerConnection === 'undefined') return null;
    const existing = this.peers.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.muted = true; // Kept muted; Web Audio GainNode+StereoPannerNode renders spatialized voice on iOS & Android
    audioEl.setAttribute('playsinline', 'true');
    audioEl.volume = 0;
    audioEl.style.display = 'none';
    document.body.appendChild(audioEl);

    const entry: PeerEntry = {
      peerId,
      pc,
      audioEl,
      remoteStream: null,
      sourceNode: null,
      gainNode: null,
      pannerNode: null,
      pendingIce: [],
      remoteDescriptionSet: false,
      remoteTalking: false,
      hasLocalTrack: false,
      lastActiveAtMs: performance.now(),
    };

    pc.onicecandidate = (ev) => {
      if (!ev.candidate) return;
      onlineMultiplayer.sendVoiceSignal({
        to: peerId,
        kind: 'ice',
        candidate: ev.candidate.toJSON(),
      });
    };

    pc.ontrack = (ev) => {
      const stream = ev.streams[0] ?? new MediaStream([ev.track]);
      entry.remoteStream = stream;
      entry.lastActiveAtMs = performance.now();
      if (audioEl.srcObject !== stream) {
        audioEl.srcObject = stream;
      }
      this.ensureWebAudioRoute(entry);
      const dist = onlineMultiplayer.getRemotePlayerDistanceMeters(peerId);
      const vol = entry.remoteTalking && !this.mutedPeerIds.has(peerId) ? computeProximityVoiceVolume(dist) : 0;
      this.applyPeerAudio(entry, vol, 0);
      void audioEl.play().catch(() => {});
    };

    pc.onnegotiationneeded = () => {
      const myId = onlineMultiplayer.getSnapshot().myPlayerId;
      // Deterministic offerer selection prevents WebRTC glare when two players meet
      if (myId < peerId || !entry.remoteDescriptionSet) {
        void this.sendOffer(entry);
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.closePeer(peerId);
      }
    };

    this.attachLocalTrack(entry);
    this.peers.set(peerId, entry);
    return entry;
  }

  private async sendOffer(entry: PeerEntry): Promise<void> {
    if (entry.pc.signalingState !== 'stable') return;
    try {
      const offer = await entry.pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: false,
      });
      await entry.pc.setLocalDescription(offer);
      onlineMultiplayer.sendVoiceSignal({
        to: entry.peerId,
        kind: 'offer',
        sdp: offer,
      });
    } catch {
      // Ignore negotiation race errors
    }
  }

  private async handleSignal(msg: VoiceSignalPayload): Promise<void> {
    if (!this.isRoomOnline()) return;

    if (msg.kind === 'talk') {
      const nowMs = performance.now();
      const existing = this.peers.get(msg.from);
      if (existing) {
        existing.remoteTalking = Boolean(msg.talking);
        existing.lastActiveAtMs = nowMs;
        this.ensureWebAudioRoute(existing);
        const dist = onlineMultiplayer.getRemotePlayerDistanceMeters(msg.from);
        const isMuted = this.mutedPeerIds.has(msg.from);
        this.applyPeerAudio(existing, msg.talking && !isMuted ? computeProximityVoiceVolume(dist) : 0, 0);
        if (msg.talking && existing.audioEl.paused) {
          void existing.audioEl.play().catch(() => {});
        }
      } else if (msg.talking) {
        const dist = onlineMultiplayer.getRemotePlayerDistanceMeters(msg.from);
        if (dist !== null && dist <= VOICE_MAX_DISTANCE_M) {
          const created = this.createPeer(msg.from);
          if (created) {
            created.remoteTalking = true;
            created.lastActiveAtMs = nowMs;
          }
        }
      }
      this.emit();
      return;
    }

    const entry = this.createPeer(msg.from);
    if (!entry) return;
    entry.lastActiveAtMs = performance.now();

    if (msg.kind === 'offer' && msg.sdp) {
      try {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        entry.remoteDescriptionSet = true;
        this.attachLocalTrack(entry);
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        onlineMultiplayer.sendVoiceSignal({
          to: msg.from,
          kind: 'answer',
          sdp: answer,
        });
        await this.flushIce(entry);
      } catch {
        // Ignore stale offer race
      }
      return;
    }

    if (msg.kind === 'answer' && msg.sdp) {
      try {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        entry.remoteDescriptionSet = true;
        await this.flushIce(entry);
      } catch {
        // Ignore stale answer race
      }
      return;
    }

    if (msg.kind === 'ice' && msg.candidate) {
      if (entry.remoteDescriptionSet) {
        try {
          await entry.pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
        } catch {
          // Ignore malformed candidate
        }
      } else {
        entry.pendingIce.push(msg.candidate);
      }
    }
  }

  private async flushIce(entry: PeerEntry): Promise<void> {
    while (entry.pendingIce.length > 0) {
      const next = entry.pendingIce.shift();
      if (!next) continue;
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(next));
      } catch {
        // Ignore
      }
    }
  }

  private closePeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    this.peers.delete(peerId);
    try {
      entry.sourceNode?.disconnect();
      entry.gainNode?.disconnect();
      entry.pannerNode?.disconnect();
    } catch {
      // Ignore Web Audio teardown errors
    }
    try {
      entry.pc.close();
    } catch {
      // Ignore
    }
    try {
      entry.audioEl.pause();
      entry.audioEl.srcObject = null;
      entry.audioEl.remove();
    } catch {
      // Ignore
    }
  }

  private teardownAll(stopMic: boolean): void {
    if (this.talking) {
      this.talking = false;
      onlineMultiplayer.sendVoiceSignal({ to: '*', kind: 'talk', talking: false });
    }
    for (const peerId of Array.from(this.peers.keys())) {
      this.closePeer(peerId);
    }
    if (stopMic && this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }
    this.lastNearbyCount = 0;
    this.lastSpeakingKey = '';
    this.emit();
  }

  private syncProximity(): void {
    if (!this.isRoomOnline()) return;
    const myId = onlineMultiplayer.getSnapshot().myPlayerId;
    const myPos = onlineMultiplayer.getLocalPlayerPosition();
    const rightX = myPos ? Math.cos(myPos.yaw) : 1;
    const rightZ = myPos ? -Math.sin(myPos.yaw) : 0;
    const remotes = onlineMultiplayer.getRemotePlayersMap();
    const nowMs = performance.now();
    let nearby = 0;
    const speakingIds: string[] = [];

    for (const [peerId, rec] of remotes.entries()) {
      const dist = onlineMultiplayer.getRemotePlayerDistanceMeters(peerId);
      if (dist === null) continue;
      if (dist <= VOICE_MAX_DISTANCE_M) {
        nearby++;
        let entry = this.peers.get(peerId);
        // Only open WebRTC peer connections when we are actively talking (saves RAM/battery/heat on phones)
        if (!entry && this.talking) {
          entry = this.createPeer(peerId) ?? undefined;
          if (entry && myId < peerId) {
            void this.sendOffer(entry);
          }
        }
        if (entry) {
          this.ensureWebAudioRoute(entry);
          const isMuted = this.mutedPeerIds.has(peerId);
          const targetVol =
            entry.remoteTalking && !isMuted ? computeProximityVoiceVolume(dist) : 0;
          const pan = myPos
            ? computeProximityPan(
                rec.state.x - myPos.x,
                rec.state.z - myPos.z,
                rightX,
                rightZ,
                dist,
              )
            : 0;
          this.applyPeerAudio(entry, targetVol, pan);
          if (entry.remoteTalking) {
            entry.lastActiveAtMs = nowMs;
            if (!isMuted) speakingIds.push(peerId);
          } else if (this.talking) {
            entry.lastActiveAtMs = nowMs;
          } else if (nowMs - entry.lastActiveAtMs > IDLE_PEER_TIMEOUT_MS) {
            this.closePeer(peerId);
          }
        }
      } else if (dist > VOICE_DISCONNECT_DISTANCE_M) {
        this.closePeer(peerId);
      } else {
        const entry = this.peers.get(peerId);
        if (entry) {
          this.applyPeerAudio(entry, 0, 0);
          if (!this.talking && !entry.remoteTalking && nowMs - entry.lastActiveAtMs > IDLE_PEER_TIMEOUT_MS) {
            this.closePeer(peerId);
          }
        }
      }
    }

    // Close peers who left the room
    for (const peerId of Array.from(this.peers.keys())) {
      if (!remotes.has(peerId)) {
        this.closePeer(peerId);
      }
    }

    const speakingKey = speakingIds.sort().join(',');
    if (nearby !== this.lastNearbyCount || speakingKey !== this.lastSpeakingKey) {
      this.lastNearbyCount = nearby;
      this.lastSpeakingKey = speakingKey;
      this.emit();
    }
  }
}

export const proximityVoice = new ProximityVoiceService();
