import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { getInitializedSupabaseClientAsync } from './supabaseAuth';
import {
  isValidTvPairingCode,
  normalizeTvPairingCode,
  sanitizeTvInputPacket,
  sanitizeTvTelemetryPacket,
  type TvControllerAction,
  type TvControllerInputPacket,
  type TvSignalPayload,
  type TvTelemetryPacket,
  type TvTransportStatus,
} from './tvRemoteProtocol';

export interface TvRemoteState {
  role: 'none' | 'tv' | 'phone';
  code: string;
  status: TvTransportStatus;
  peerConnected: boolean;
  p2pActive: boolean;
  latencyMs: number | null;
  errorMessage: string | null;
}

export interface TvHostCallbacks {
  onPeerConnected?: () => void;
  onPeerDisconnected?: () => void;
  onInput?: (packet: TvControllerInputPacket) => void;
  onAction?: (action: TvControllerAction) => void;
}

export interface PhoneControllerCallbacks {
  onConnected?: () => void;
  onDisconnected?: () => void;
  onTelemetry?: (telemetry: TvTelemetryPacket) => void;
  onError?: (message: string) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

class TvRemoteSessionManager {
  private state: TvRemoteState = {
    role: 'none',
    code: '',
    status: 'idle',
    peerConnected: false,
    p2pActive: false,
    latencyMs: null,
    errorMessage: null,
  };

  private listeners = new Set<(next: TvRemoteState) => void>();
  private clientId = `tv_${Math.random().toString(36).slice(2, 10)}`;
  private sessionSeq = 0;

  // Transports
  private supabaseClient: SupabaseClient | null = null;
  private supabaseChannel: RealtimeChannel | null = null;
  private relaySource: EventSource | null = null;
  private relayAvailable = false;

  // WebRTC P2P direct Wi-Fi transport
  private peerConnection: RTCPeerConnection | null = null;
  private ctrlChannel: RTCDataChannel | null = null;
  private cmdChannel: RTCDataChannel | null = null;

  // Callbacks & sequence/rate guards
  private tvCallbacks: TvHostCallbacks = {};
  private phoneCallbacks: PhoneControllerCallbacks = {};
  private lastInputSeq = -1;
  private lastRelayInputSentAt = 0;
  private lastTelemetrySentAt = 0;
  private lastPeerSeenAt = 0;
  private pingTimer: number | null = null;
  private watchdogTimer: number | null = null;
  private helloTimer: number | null = null;
  private connectTimeoutTimer: number | null = null;

  public getState(): TvRemoteState {
    return this.state;
  }

  public subscribe(cb: (next: TvRemoteState) => void): () => void {
    this.listeners.add(cb);
    cb(this.state);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private emit(patch: Partial<TvRemoteState>): void {
    const next: TvRemoteState = { ...this.state, ...patch };
    if (
      next.role === this.state.role &&
      next.code === this.state.code &&
      next.status === this.state.status &&
      next.peerConnected === this.state.peerConnected &&
      next.p2pActive === this.state.p2pActive &&
      next.latencyMs === this.state.latencyMs &&
      next.errorMessage === this.state.errorMessage
    ) {
      return;
    }
    this.state = next;
    this.listeners.forEach((cb) => cb(this.state));
  }

  private teardownInternals(): void {
    this.sessionSeq += 1;

    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.watchdogTimer !== null) {
      window.clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.helloTimer !== null) {
      window.clearInterval(this.helloTimer);
      this.helloTimer = null;
    }
    if (this.connectTimeoutTimer !== null) {
      window.clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }

    try {
      this.ctrlChannel?.close();
    } catch {
      // Ignore
    }
    try {
      this.cmdChannel?.close();
    } catch {
      // Ignore
    }
    try {
      this.peerConnection?.close();
    } catch {
      // Ignore
    }
    this.ctrlChannel = null;
    this.cmdChannel = null;
    this.peerConnection = null;

    if (this.relaySource) {
      try {
        this.relaySource.close();
      } catch {
        // Ignore
      }
      this.relaySource = null;
    }
    this.relayAvailable = false;

    if (this.supabaseChannel && this.supabaseClient) {
      const ch = this.supabaseChannel;
      const client = this.supabaseClient;
      this.supabaseChannel = null;
      void client.removeChannel(ch).catch(() => {});
    }
    this.supabaseChannel = null;

    this.lastInputSeq = -1;
    this.lastPeerSeenAt = 0;
  }

  public disconnect(notifyPeer = true): void {
    if (notifyPeer && this.state.role !== 'none' && this.state.code) {
      this.sendSignalOrAction('tv_action', { type: 'disconnect', reason: 'user' });
    }
    const prevRole = this.state.role;
    const wasConnected = this.state.peerConnected;
    this.teardownInternals();
    this.emit({
      role: 'none',
      code: '',
      status: 'idle',
      peerConnected: false,
      p2pActive: false,
      latencyMs: null,
      errorMessage: null,
    });
    if (wasConnected) {
      if (prevRole === 'tv') this.tvCallbacks.onPeerDisconnected?.();
      if (prevRole === 'phone') this.phoneCallbacks.onDisconnected?.();
    }
  }

  private async openRoomSignaling(code: string, seq: number): Promise<boolean> {
    let anyReady = false;

    // 1. Primary multi-device transport: Supabase Realtime Broadcast channel (global + Wi-Fi)
    try {
      const client = await getInitializedSupabaseClientAsync();
      if (this.sessionSeq !== seq) return false;
      if (client) {
        this.supabaseClient = client;
        const ch = client.channel(`tv:pair:${code}`, {
          config: { broadcast: { self: false, ack: false } },
        });
        ch.on('broadcast', { event: 'tv_msg' }, ({ payload }) => {
          if (this.sessionSeq !== seq) return;
          if (payload && typeof payload === 'object') {
            const p = payload as { senderId?: string; event?: string; data?: unknown };
            if (p.senderId === this.clientId) return;
            this.handleIncomingMessage(p.event || 'msg', p.data);
          }
        });
        await new Promise<void>((resolve) => {
          let settled = false;
          const t = window.setTimeout(() => {
            if (!settled) {
              settled = true;
              resolve();
            }
          }, 3500);
          ch.subscribe((status) => {
            if (!settled && (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')) {
              settled = true;
              window.clearTimeout(t);
              if (status === 'SUBSCRIBED') anyReady = true;
              resolve();
            }
          });
        });
        if (this.sessionSeq !== seq) {
          void client.removeChannel(ch).catch(() => {});
          return false;
        }
        this.supabaseChannel = ch;
      }
    } catch {
      // Fall back to dev/LAN relay below
    }

    // 2. Local / LAN Vite dev relay fallback (for localhost / preview / LAN testing without Supabase keys)
    if (!anyReady && typeof window !== 'undefined' && typeof EventSource !== 'undefined') {
      try {
        const relayUrl = `/__tv_relay?code=${encodeURIComponent(code)}&clientId=${encodeURIComponent(this.clientId)}`;
        await new Promise<void>((resolve) => {
          let settled = false;
          const es = new EventSource(relayUrl);
          const t = window.setTimeout(() => {
            if (!settled) {
              settled = true;
              try {
                es.close();
              } catch {
                // Ignore
              }
              resolve();
            }
          }, 1800);

          es.onopen = () => {
            if (this.sessionSeq !== seq) {
              es.close();
              return;
            }
            this.relaySource = es;
            this.relayAvailable = true;
            anyReady = true;
            if (!settled) {
              settled = true;
              window.clearTimeout(t);
              resolve();
            }
          };

          es.onmessage = (ev) => {
            if (this.sessionSeq !== seq) return;
            try {
              const parsed = JSON.parse(ev.data) as { event?: string; payload?: unknown };
              this.handleIncomingMessage(parsed.event || 'msg', parsed.payload);
            } catch {
              // Ignore malformed relay chunk
            }
          };

          es.onerror = () => {
            if (!settled) {
              settled = true;
              window.clearTimeout(t);
              try {
                es.close();
              } catch {
                // Ignore
              }
              resolve();
            }
          };
        });
      } catch {
        // Relay unavailable in static prod build without Supabase
      }
    }

    return anyReady;
  }

  private emitRelayMessage(event: string, data: unknown): void {
    const code = this.state.code;
    if (!code) return;

    if (this.supabaseChannel) {
      void this.supabaseChannel.send({
        type: 'broadcast',
        event: 'tv_msg',
        payload: {
          senderId: this.clientId,
          event,
          data,
        },
      });
    }

    if (this.relayAvailable) {
      void fetch(`/__tv_relay?code=${encodeURIComponent(code)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderId: this.clientId,
          event,
          payload: data,
        }),
      }).catch(() => {});
    }
  }

  private sendSignalOrAction(event: string, data: unknown): void {
    if (this.cmdChannel && this.cmdChannel.readyState === 'open') {
      try {
        this.cmdChannel.send(JSON.stringify({ event, data }));
        return;
      } catch {
        // Fall through to relay
      }
    }
    this.emitRelayMessage(event, data);
  }

  private setupPeerConnection(isInitiator: boolean, seq: number): void {
    if (typeof RTCPeerConnection === 'undefined') return;
    if (this.peerConnection) {
      try {
        this.peerConnection.close();
      } catch {
        // Ignore
      }
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.peerConnection = pc;

    const attachCtrlChannel = (ch: RTCDataChannel) => {
      this.ctrlChannel = ch;
      ch.onopen = () => {
        if (this.sessionSeq !== seq) return;
        this.emit({ p2pActive: true, status: 'paired_p2p' });
      };
      ch.onclose = () => {
        if (this.sessionSeq !== seq) return;
        if (this.state.peerConnected) {
          this.emit({ p2pActive: false, status: 'paired_relay' });
        }
      };
      ch.onmessage = (ev) => {
        if (this.sessionSeq !== seq) return;
        try {
          const msg = JSON.parse(String(ev.data)) as { event?: string; data?: unknown };
          this.handleIncomingMessage(msg.event || 'tv_input', msg.data);
        } catch {
          // Ignore malformed frame
        }
      };
    };

    const attachCmdChannel = (ch: RTCDataChannel) => {
      this.cmdChannel = ch;
      ch.onopen = () => {
        if (this.sessionSeq !== seq) return;
        this.emit({ p2pActive: true, status: 'paired_p2p' });
      };
      ch.onmessage = (ev) => {
        if (this.sessionSeq !== seq) return;
        try {
          const msg = JSON.parse(String(ev.data)) as { event?: string; data?: unknown };
          this.handleIncomingMessage(msg.event || 'tv_action', msg.data);
        } catch {
          // Ignore malformed frame
        }
      };
    };

    pc.onicecandidate = (ev) => {
      if (this.sessionSeq !== seq || !ev.candidate) return;
      const sig: TvSignalPayload = {
        from: isInitiator ? 'phone' : 'tv',
        kind: 'ice',
        candidate: ev.candidate.toJSON(),
      };
      this.emitRelayMessage('rtc_signal', sig);
    };

    pc.onconnectionstatechange = () => {
      if (this.sessionSeq !== seq) return;
      if (pc.connectionState === 'connected') {
        this.emit({ p2pActive: true, status: 'paired_p2p' });
      } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        if (this.state.peerConnected) {
          this.emit({ p2pActive: false, status: 'paired_relay' });
        }
      }
    };

    if (isInitiator) {
      attachCtrlChannel(pc.createDataChannel('tv_ctrl', { ordered: false, maxRetransmits: 0 }));
      attachCmdChannel(pc.createDataChannel('tv_cmd', { ordered: true }));
      void (async () => {
        try {
          const offer = await pc.createOffer();
          if (this.sessionSeq !== seq) return;
          await pc.setLocalDescription(offer);
          const sig: TvSignalPayload = {
            from: 'phone',
            kind: 'offer',
            sdp: pc.localDescription ?? offer,
          };
          this.emitRelayMessage('rtc_signal', sig);
        } catch {
          // Relay remains active even if WebRTC offer fails
        }
      })();
    } else {
      pc.ondatachannel = (ev) => {
        if (ev.channel.label === 'tv_ctrl') attachCtrlChannel(ev.channel);
        else attachCmdChannel(ev.channel);
      };
    }
  }

  private async handleRtcSignal(sig: TvSignalPayload, seq: number): Promise<void> {
    if (this.sessionSeq !== seq) return;
    if (sig.from === 'phone' && this.state.role === 'tv') {
      if (sig.kind === 'offer' && sig.sdp) {
        this.setupPeerConnection(false, seq);
        const pc = this.peerConnection;
        if (!pc) return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
          const answer = await pc.createAnswer();
          if (this.sessionSeq !== seq) return;
          await pc.setLocalDescription(answer);
          this.emitRelayMessage('rtc_signal', {
            from: 'tv',
            kind: 'answer',
            sdp: pc.localDescription ?? answer,
          } satisfies TvSignalPayload);
        } catch {
          // Fallback relay stays active
        }
      } else if (sig.kind === 'ice' && sig.candidate && this.peerConnection) {
        try {
          await this.peerConnection.addIceCandidate(new RTCIceCandidate(sig.candidate));
        } catch {
          // Ignore stale ICE
        }
      }
    } else if (sig.from === 'tv' && this.state.role === 'phone') {
      if (sig.kind === 'answer' && sig.sdp && this.peerConnection) {
        try {
          await this.peerConnection.setRemoteDescription(new RTCSessionDescription(sig.sdp));
        } catch {
          // Ignore
        }
      } else if (sig.kind === 'ice' && sig.candidate && this.peerConnection) {
        try {
          await this.peerConnection.addIceCandidate(new RTCIceCandidate(sig.candidate));
        } catch {
          // Ignore
        }
      }
    }
  }

  private handleIncomingMessage(event: string, data: unknown): void {
    this.lastPeerSeenAt = performance.now();

    if (event === 'rtc_signal' && data && typeof data === 'object') {
      void this.handleRtcSignal(data as TvSignalPayload, this.sessionSeq);
      return;
    }

    if (this.state.role === 'tv') {
      if (event === 'phone_join') {
        const wasConnected = this.state.peerConnected;
        this.lastInputSeq = -1;
        this.emit({
          peerConnected: true,
          status: this.state.p2pActive ? 'paired_p2p' : 'paired_relay',
          errorMessage: null,
        });
        this.emitRelayMessage('tv_ready', { ts: Date.now() });
        if (!wasConnected) {
          this.tvCallbacks.onPeerConnected?.();
        }
        return;
      }

      if (event === 'tv_input') {
        const pkt = sanitizeTvInputPacket(data);
        if (!pkt) return;
        if (pkt.seq > 0 && pkt.seq < this.lastInputSeq && this.lastInputSeq - pkt.seq < 500) {
          return; // Drop stale out-of-order UDP packet
        }
        this.lastInputSeq = pkt.seq;
        if (!this.state.peerConnected) {
          this.emit({
            peerConnected: true,
            status: this.state.p2pActive ? 'paired_p2p' : 'paired_relay',
          });
          this.tvCallbacks.onPeerConnected?.();
        }
        this.tvCallbacks.onInput?.(pkt);
        return;
      }

      if (event === 'tv_action' && data && typeof data === 'object') {
        const act = data as TvControllerAction;
        if (act.type === 'ping') {
          this.sendSignalOrAction('tv_action', {
            type: 'pong',
            clientSentMs: act.clientSentMs,
            serverRxMs: Date.now(),
          } satisfies TvControllerAction);
          return;
        }
        if (act.type === 'disconnect') {
          const was = this.state.peerConnected;
          this.lastInputSeq = -1;
          this.emit({ peerConnected: false, p2pActive: false, status: 'waiting', latencyMs: null });
          if (was) this.tvCallbacks.onPeerDisconnected?.();
          return;
        }
        this.tvCallbacks.onAction?.(act);
      }
      return;
    }

    if (this.state.role === 'phone') {
      if (event === 'tv_ready') {
        const wasConnected = this.state.peerConnected;
        if (this.connectTimeoutTimer !== null) {
          window.clearTimeout(this.connectTimeoutTimer);
          this.connectTimeoutTimer = null;
        }
        if (this.helloTimer !== null) {
          window.clearInterval(this.helloTimer);
          this.helloTimer = null;
        }
        this.emit({
          peerConnected: true,
          status: this.state.p2pActive ? 'paired_p2p' : 'paired_relay',
          errorMessage: null,
        });
        if (!wasConnected) {
          this.setupPeerConnection(true, this.sessionSeq);
          this.phoneCallbacks.onConnected?.();
        }
        return;
      }

      if (event === 'tv_telemetry') {
        const tel = sanitizeTvTelemetryPacket(data);
        if (tel) {
          if (!this.state.peerConnected) {
            if (this.connectTimeoutTimer !== null) {
              window.clearTimeout(this.connectTimeoutTimer);
              this.connectTimeoutTimer = null;
            }
            this.emit({
              peerConnected: true,
              status: this.state.p2pActive ? 'paired_p2p' : 'paired_relay',
            });
            this.phoneCallbacks.onConnected?.();
          }
          this.phoneCallbacks.onTelemetry?.(tel);
        }
        return;
      }

      if (event === 'tv_action' && data && typeof data === 'object') {
        const act = data as TvControllerAction;
        if (act.type === 'pong') {
          const rtt = Math.max(1, Math.round((performance.now() - act.clientSentMs) * 0.5));
          this.emit({ latencyMs: Math.min(999, rtt) });
          return;
        }
        if (act.type === 'disconnect') {
          this.disconnect(false);
        }
      }
    }
  }

  public async startTvHost(codeRaw: string, callbacks: TvHostCallbacks): Promise<boolean> {
    const code = normalizeTvPairingCode(codeRaw);
    if (!isValidTvPairingCode(code)) {
      this.emit({ status: 'error', errorMessage: 'Invalid TV pairing code' });
      return false;
    }
    this.teardownInternals();
    const seq = this.sessionSeq;
    this.tvCallbacks = callbacks;
    this.emit({
      role: 'tv',
      code,
      status: 'waiting',
      peerConnected: false,
      p2pActive: false,
      latencyMs: null,
      errorMessage: null,
    });

    const ok = await this.openRoomSignaling(code, seq);
    if (this.sessionSeq !== seq) return false;
    if (!ok) {
      this.emit({
        status: 'error',
        errorMessage: 'Network room offline. Check Wi-Fi or Supabase connection.',
      });
      return false;
    }

    let lastWatchdogTickAt = performance.now();
    this.watchdogTimer = window.setInterval(() => {
      const now = performance.now();
      const tickDelta = now - lastWatchdogTickAt;
      lastWatchdogTickAt = now;
      if (this.sessionSeq !== seq || !this.state.peerConnected) return;
      // If the TV main thread was blocked compiling shaders or parsing a city, grant a grace window.
      if (tickDelta > 6_000) {
        this.lastPeerSeenAt = Math.max(this.lastPeerSeenAt, now - 5_000);
        return;
      }
      if (this.lastPeerSeenAt > 0 && now - this.lastPeerSeenAt > 35_000) {
        this.emit({ peerConnected: false, p2pActive: false, status: 'waiting' });
        this.tvCallbacks.onPeerDisconnected?.();
      }
    }, 3000);

    return true;
  }

  public async connectPhone(codeRaw: string, callbacks: PhoneControllerCallbacks): Promise<boolean> {
    const code = normalizeTvPairingCode(codeRaw);
    if (!isValidTvPairingCode(code)) {
      const msg = 'Enter the 6-character code shown on your TV screen.';
      this.emit({ status: 'error', errorMessage: msg });
      callbacks.onError?.(msg);
      return false;
    }

    this.teardownInternals();
    const seq = this.sessionSeq;
    this.phoneCallbacks = callbacks;
    this.emit({
      role: 'phone',
      code,
      status: 'connecting',
      peerConnected: false,
      p2pActive: false,
      latencyMs: null,
      errorMessage: null,
    });

    const ok = await this.openRoomSignaling(code, seq);
    if (this.sessionSeq !== seq) return false;
    if (!ok) {
      const msg = 'Could not reach the TV pairing room. Make sure both devices are online.';
      this.emit({ status: 'error', errorMessage: msg });
      callbacks.onError?.(msg);
      return false;
    }

    // Broadcast phone_join immediately & retry briefly until TV answers tv_ready
    this.emitRelayMessage('phone_join', { ts: Date.now() });
    this.helloTimer = window.setInterval(() => {
      if (this.sessionSeq !== seq || this.state.peerConnected) {
        if (this.helloTimer !== null) {
          window.clearInterval(this.helloTimer);
          this.helloTimer = null;
        }
        return;
      }
      this.emitRelayMessage('phone_join', { ts: Date.now() });
    }, 650);

    this.connectTimeoutTimer = window.setTimeout(() => {
      if (this.sessionSeq !== seq || this.state.peerConnected) return;
      if (this.helloTimer !== null) {
        window.clearInterval(this.helloTimer);
        this.helloTimer = null;
      }
      const msg = `No TV found with code ${code}. Open the game on your TV first and check the code.`;
      this.emit({ status: 'error', errorMessage: msg });
      this.phoneCallbacks.onError?.(msg);
    }, 9500);

    this.pingTimer = window.setInterval(() => {
      if (this.sessionSeq !== seq || !this.state.peerConnected) return;
      this.sendSignalOrAction('tv_action', {
        type: 'ping',
        clientSentMs: performance.now(),
      } satisfies TvControllerAction);
    }, 1800);

    return true;
  }

  public sendInput(packet: TvControllerInputPacket): void {
    if (this.state.role !== 'phone' || !this.state.peerConnected) return;
    if (this.ctrlChannel && this.ctrlChannel.readyState === 'open') {
      try {
        this.ctrlChannel.send(JSON.stringify({ event: 'tv_input', data: packet }));
        return;
      } catch {
        // Fall through to relay
      }
    }
    const now = performance.now();
    if (now - this.lastRelayInputSentAt < 38) return; // ~26Hz over cloud relay
    this.lastRelayInputSentAt = now;
    this.emitRelayMessage('tv_input', packet);
  }

  public sendAction(action: TvControllerAction): void {
    if (this.state.role !== 'phone') return;
    this.sendSignalOrAction('tv_action', action);
  }

  public sendTelemetry(telemetry: TvTelemetryPacket): void {
    if (this.state.role !== 'tv' || !this.state.peerConnected) return;
    const now = performance.now();
    const minGap = this.cmdChannel && this.cmdChannel.readyState === 'open' ? 50 : 100;
    if (now - this.lastTelemetrySentAt < minGap) return;
    this.lastTelemetrySentAt = now;
    if (this.cmdChannel && this.cmdChannel.readyState === 'open') {
      try {
        this.cmdChannel.send(JSON.stringify({ event: 'tv_telemetry', data: telemetry }));
        return;
      } catch {
        // Fall through to relay
      }
    }
    this.emitRelayMessage('tv_telemetry', telemetry);
  }
}

export const tvRemoteSession = new TvRemoteSessionManager();
