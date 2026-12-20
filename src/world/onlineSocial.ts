import {
  buildVehicleExchangePayload,
  getCatalogVehicles,
  getSelectedVehicleSpec,
  receiveExchangedVehicle,
  sanitizeVehicleExchangePayload,
  type GarageVehicleSpec,
  type VehicleExchangePayload,
} from './garageVehicles';
import {
  onlineMultiplayer,
  type CallSignalPayload,
  type SocialEventPayload,
} from './onlineMultiplayer';
import { proximityVoice } from './proximityVoice';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export interface IncomingFriendRequest {
  id: string;
  from: string;
  fromName: string;
  sentAt: number;
}

export interface DirectMessageItem {
  id: string;
  from: string;
  fromName: string;
  text: string;
  sentAt: number;
  mine: boolean;
}

export interface CarExchangeOffer {
  id: string;
  direction: 'incoming' | 'outgoing';
  peerId: string;
  peerName: string;
  offeredCar: VehicleExchangePayload; // sender's car
  targetCar: VehicleExchangePayload | null; // receiver's car at offer time (if known)
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  createdAt: number;
}

export type DirectCallPhase = 'idle' | 'calling' | 'ringing' | 'connected';

export interface DirectCallSnapshot {
  phase: DirectCallPhase;
  peerId: string | null;
  peerName: string;
  muted: boolean;
  startedAt: number | null;
  error: string | null;
}

export interface OnlineSocialSnapshot {
  incomingFriendRequests: IncomingFriendRequest[];
  outgoingFriendReqIds: string[];
  dmThreads: Record<string, DirectMessageItem[]>;
  unreadByPlayer: Record<string, number>;
  carExchanges: CarExchangeOffer[];
  peerCarInfo: Record<string, VehicleExchangePayload>;
  mutedPlayerIds: string[];
  call: DirectCallSnapshot;
  toast: { id: number; text: string } | null;
}

function makeEventId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function buildFallbackCarInfoForId(carId: string): VehicleExchangePayload | null {
  try {
    const match = getCatalogVehicles().find((c) => c.id === carId);
    if (!match) return null;
    return buildVehicleExchangePayload(match);
  } catch {
    return null;
  }
}

class OnlineSocialService {
  private listeners = new Set<(snap: OnlineSocialSnapshot) => void>();
  private started = false;
  private unsubSocial: (() => void) | null = null;
  private unsubCall: (() => void) | null = null;
  private unsubLeave: (() => void) | null = null;
  private onCarSwapped: ((spec: GarageVehicleSpec, peerName: string) => void) | null = null;

  private incomingFriendRequests: IncomingFriendRequest[] = [];
  private outgoingFriendReqIds = new Set<string>();
  private dmThreads: Record<string, DirectMessageItem[]> = {};
  private unreadByPlayer: Record<string, number> = {};
  private activeChatPeerId: string | null = null;
  private carExchanges: CarExchangeOffer[] = [];
  private peerCarInfo: Record<string, VehicleExchangePayload> = {};
  private mutedPlayerIds = new Set<string>();
  private toast: { id: number; text: string } | null = null;
  private toastSeq = 0;

  // WebRTC 1-on-1 call state
  private callPhase: DirectCallPhase = 'idle';
  private callPeerId: string | null = null;
  private callPeerName = '';
  private callMuted = false;
  private callStartedAt: number | null = null;
  private callError: string | null = null;
  private callPc: RTCPeerConnection | null = null;
  private callLocalStream: MediaStream | null = null;
  private callAudioEl: HTMLAudioElement | null = null;
  private callPendingIce: RTCIceCandidateInit[] = [];
  private callRemoteDescSet = false;

  public start(onCarSwapped?: (spec: GarageVehicleSpec, peerName: string) => void): void {
    if (onCarSwapped) {
      this.onCarSwapped = onCarSwapped;
    }
    if (this.started || typeof window === 'undefined') return;
    this.started = true;

    this.unsubSocial = onlineMultiplayer.onSocialEvent((msg) => {
      this.handleSocialEvent(msg);
    });
    this.unsubCall = onlineMultiplayer.onCallSignal((msg) => {
      void this.handleCallSignal(msg);
    });
    this.unsubLeave = onlineMultiplayer.onRoomLeave(() => {
      this.resetOnRoomLeave();
    });
  }

  public stop(): void {
    if (!this.started) return;
    this.started = false;
    this.unsubSocial?.();
    this.unsubSocial = null;
    this.unsubCall?.();
    this.unsubCall = null;
    this.unsubLeave?.();
    this.unsubLeave = null;
    this.teardownCall('idle');
  }

  public subscribe(cb: (snap: OnlineSocialSnapshot) => void): () => void {
    this.listeners.add(cb);
    cb(this.getSnapshot());
    return () => {
      this.listeners.delete(cb);
    };
  }

  public getSnapshot(): OnlineSocialSnapshot {
    return {
      incomingFriendRequests: this.incomingFriendRequests,
      outgoingFriendReqIds: Array.from(this.outgoingFriendReqIds),
      dmThreads: this.dmThreads,
      unreadByPlayer: this.unreadByPlayer,
      carExchanges: this.carExchanges,
      peerCarInfo: this.peerCarInfo,
      mutedPlayerIds: Array.from(this.mutedPlayerIds),
      call: {
        phase: this.callPhase,
        peerId: this.callPeerId,
        peerName: this.callPeerName,
        muted: this.callMuted,
        startedAt: this.callStartedAt,
        error: this.callError,
      },
      toast: this.toast,
    };
  }

  public getTotalBadgeCount(): number {
    const unread = Object.values(this.unreadByPlayer).reduce((a, b) => a + b, 0);
    const pendingCars = this.carExchanges.filter(
      (c) => c.direction === 'incoming' && c.status === 'pending',
    ).length;
    const incomingCall = this.callPhase === 'ringing' ? 1 : 0;
    return this.incomingFriendRequests.length + unread + pendingCars + incomingCall;
  }

  private pushToast(text: string): void {
    this.toastSeq += 1;
    this.toast = { id: this.toastSeq, text };
    this.emit();
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((cb) => cb(snap));
  }

  private resetOnRoomLeave(): void {
    this.incomingFriendRequests = [];
    this.outgoingFriendReqIds.clear();
    this.carExchanges = [];
    this.peerCarInfo = {};
    this.unreadByPlayer = {};
    this.activeChatPeerId = null;
    this.teardownCall('idle');
    this.emit();
  }

  // ---------- Mute ----------
  public toggleMutePlayer(playerId: string): boolean {
    const willMute = !this.mutedPlayerIds.has(playerId);
    if (willMute) {
      this.mutedPlayerIds.add(playerId);
    } else {
      this.mutedPlayerIds.delete(playerId);
    }
    proximityVoice.setMutedPeer(playerId, willMute);
    if (this.callPeerId === playerId && this.callAudioEl) {
      this.callAudioEl.volume = willMute ? 0 : 1;
    }
    this.emit();
    return willMute;
  }

  // ---------- Car Info Request ----------
  public requestPeerCarInfo(peerId: string): void {
    if (!peerId) return;
    onlineMultiplayer.sendSocialEvent({
      id: makeEventId('ci'),
      to: peerId,
      kind: 'car_info_req',
    });
  }

  // ---------- Friend Requests ----------
  public sendFriendRequest(peerId: string, peerName: string): boolean {
    if (!peerId || this.outgoingFriendReqIds.has(peerId)) return false;
    const ok = onlineMultiplayer.sendSocialEvent({
      id: makeEventId('fr'),
      to: peerId,
      kind: 'friend_req',
    });
    if (!ok) {
      this.pushToast('Not connected to online room');
      return false;
    }
    this.outgoingFriendReqIds.add(peerId);
    this.pushToast(`Friend request sent to ${peerName}`);
    this.emit();
    return true;
  }

  public respondFriendRequest(reqId: string, accept: boolean): void {
    const req = this.incomingFriendRequests.find((r) => r.id === reqId);
    if (!req) return;
    this.incomingFriendRequests = this.incomingFriendRequests.filter((r) => r.id !== reqId);
    if (accept) {
      onlineMultiplayer.addFriendById(req.from);
      this.pushToast(`You and ${req.fromName} are now friends`);
    }
    onlineMultiplayer.sendSocialEvent({
      id: makeEventId('fres'),
      reqId: req.id,
      to: req.from,
      kind: 'friend_res',
      accepted: accept,
    });
    this.emit();
  }

  // ---------- Direct Messaging ----------
  public setActiveChatPeer(peerId: string | null): void {
    this.activeChatPeerId = peerId;
    if (peerId && this.unreadByPlayer[peerId]) {
      this.unreadByPlayer = { ...this.unreadByPlayer, [peerId]: 0 };
      this.emit();
    }
  }

  public sendDirectMessage(peerId: string, rawText: string): boolean {
    const text = rawText.trim().slice(0, 260);
    if (!peerId || !text) return false;
    const id = makeEventId('dm');
    const ok = onlineMultiplayer.sendSocialEvent({
      id,
      to: peerId,
      kind: 'dm',
      text,
    });
    if (!ok) {
      this.pushToast('Offline — message not sent');
      return false;
    }
    const myId = onlineMultiplayer.getSnapshot().myPlayerId;
    const prev = this.dmThreads[peerId] ?? [];
    const nextItem: DirectMessageItem = {
      id,
      from: myId,
      fromName: 'You',
      text,
      sentAt: Date.now(),
      mine: true,
    };
    this.dmThreads = {
      ...this.dmThreads,
      [peerId]: [...prev, nextItem].slice(-60),
    };
    this.emit();
    return true;
  }

  // ---------- Car Exchange ----------
  public sendCarExchangeOffer(
    peerId: string,
    peerName: string,
    targetCarFallback?: VehicleExchangePayload | null,
  ): CarExchangeOffer | null {
    const myCar = buildVehicleExchangePayload(getSelectedVehicleSpec());
    const id = makeEventId('cx');
    const ok = onlineMultiplayer.sendSocialEvent({
      id,
      to: peerId,
      kind: 'car_req',
      car: myCar as unknown as Record<string, unknown>,
    });
    if (!ok) {
      this.pushToast('Not connected to online room');
      return null;
    }
    const offer: CarExchangeOffer = {
      id,
      direction: 'outgoing',
      peerId,
      peerName,
      offeredCar: myCar,
      targetCar: this.peerCarInfo[peerId] ?? targetCarFallback ?? null,
      status: 'pending',
      createdAt: Date.now(),
    };
    this.carExchanges = [
      offer,
      ...this.carExchanges.filter((c) => !(c.peerId === peerId && c.status === 'pending')),
    ].slice(0, 20);
    this.pushToast(`Exchange offer sent to ${peerName}`);
    this.emit();
    return offer;
  }

  public cancelCarExchange(offerId: string): void {
    const offer = this.carExchanges.find((c) => c.id === offerId && c.status === 'pending');
    if (!offer) return;
    this.carExchanges = this.carExchanges.map((c) =>
      c.id === offerId ? { ...c, status: 'cancelled' } : c,
    );
    onlineMultiplayer.sendSocialEvent({
      id: makeEventId('cxc'),
      reqId: offer.id,
      to: offer.peerId,
      kind: 'car_res',
      status: 'cancelled',
    });
    this.emit();
  }

  public respondCarExchange(offerId: string, accept: boolean): void {
    const offer = this.carExchanges.find(
      (c) => c.id === offerId && c.direction === 'incoming' && c.status === 'pending',
    );
    if (!offer) return;
    const myCarToGive = buildVehicleExchangePayload(getSelectedVehicleSpec());

    if (accept) {
      const applied = receiveExchangedVehicle(offer.offeredCar);
      if (!applied) {
        this.pushToast('Could not swap this vehicle');
        return;
      }
      this.carExchanges = this.carExchanges.map((c) =>
        c.id === offerId ? { ...c, status: 'accepted', targetCar: myCarToGive } : c,
      );
      onlineMultiplayer.sendSocialEvent({
        id: makeEventId('cxa'),
        reqId: offer.id,
        to: offer.peerId,
        kind: 'car_res',
        status: 'accepted',
        car: myCarToGive as unknown as Record<string, unknown>,
      });
      this.pushToast(`Swapped cars with ${offer.peerName}!`);
      this.onCarSwapped?.(applied, offer.peerName);
    } else {
      this.carExchanges = this.carExchanges.map((c) =>
        c.id === offerId ? { ...c, status: 'declined' } : c,
      );
      onlineMultiplayer.sendSocialEvent({
        id: makeEventId('cxd'),
        reqId: offer.id,
        to: offer.peerId,
        kind: 'car_res',
        status: 'declined',
      });
      this.pushToast(`Declined ${offer.peerName}'s car offer`);
    }
    this.emit();
  }

  public dismissCarExchange(offerId: string): void {
    this.carExchanges = this.carExchanges.filter((c) => c.id !== offerId);
    this.emit();
  }

  // ---------- Incoming Social Handler ----------
  private handleSocialEvent(msg: SocialEventPayload): void {
    switch (msg.kind) {
      case 'car_info_req': {
        const myCar = buildVehicleExchangePayload(getSelectedVehicleSpec());
        onlineMultiplayer.sendSocialEvent({
          id: makeEventId('cires'),
          reqId: msg.id,
          to: msg.from,
          kind: 'car_info_res',
          car: myCar as unknown as Record<string, unknown>,
        });
        break;
      }
      case 'car_info_res': {
        const safeCar = sanitizeVehicleExchangePayload(msg.car);
        if (safeCar) {
          this.peerCarInfo = { ...this.peerCarInfo, [msg.from]: safeCar };
          this.emit();
        }
        break;
      }
      case 'friend_req': {
        if (this.incomingFriendRequests.some((r) => r.id === msg.id || r.from === msg.from)) {
          return;
        }
        const alreadyFriend = onlineMultiplayer
          .getSnapshot()
          .savedFriends.some((f) => f.id === msg.from);
        if (alreadyFriend) return;
        this.incomingFriendRequests = [
          { id: msg.id, from: msg.from, fromName: msg.fromName, sentAt: msg.sentAt },
          ...this.incomingFriendRequests,
        ].slice(0, 12);
        this.pushToast(`${msg.fromName} sent a friend request`);
        this.emit();
        break;
      }
      case 'friend_res': {
        this.outgoingFriendReqIds.delete(msg.from);
        if (msg.accepted) {
          onlineMultiplayer.addFriendById(msg.from);
          this.pushToast(`${msg.fromName} accepted your friend request!`);
        } else {
          this.pushToast(`${msg.fromName} declined your friend request`);
        }
        this.emit();
        break;
      }
      case 'dm': {
        if (!msg.text) return;
        const prev = this.dmThreads[msg.from] ?? [];
        if (prev.some((m) => m.id === msg.id)) return;
        const item: DirectMessageItem = {
          id: msg.id,
          from: msg.from,
          fromName: msg.fromName,
          text: msg.text,
          sentAt: msg.sentAt,
          mine: false,
        };
        this.dmThreads = {
          ...this.dmThreads,
          [msg.from]: [...prev, item].slice(-60),
        };
        if (this.activeChatPeerId !== msg.from) {
          this.unreadByPlayer = {
            ...this.unreadByPlayer,
            [msg.from]: (this.unreadByPlayer[msg.from] ?? 0) + 1,
          };
          this.pushToast(`${msg.fromName}: ${msg.text.slice(0, 42)}`);
        }
        this.emit();
        break;
      }
      case 'car_req': {
        if (this.carExchanges.some((c) => c.id === msg.id)) return;
        const offered = sanitizeVehicleExchangePayload(msg.car);
        if (!offered) return;
        const myCurrent = buildVehicleExchangePayload(getSelectedVehicleSpec());
        this.peerCarInfo = { ...this.peerCarInfo, [msg.from]: offered };
        const offer: CarExchangeOffer = {
          id: msg.id,
          direction: 'incoming',
          peerId: msg.from,
          peerName: msg.fromName,
          offeredCar: offered,
          targetCar: myCurrent,
          status: 'pending',
          createdAt: msg.sentAt,
        };
        this.carExchanges = [offer, ...this.carExchanges].slice(0, 20);
        this.pushToast(`${msg.fromName} wants to exchange cars!`);
        this.emit();
        break;
      }
      case 'car_res': {
        const targetOffer = this.carExchanges.find((c) => c.id === msg.reqId);
        if (!targetOffer || targetOffer.status !== 'pending') return;
        if (msg.status === 'accepted') {
          const received = sanitizeVehicleExchangePayload(msg.car);
          if (received) {
            const applied = receiveExchangedVehicle(received);
            if (applied) {
              this.onCarSwapped?.(applied, msg.fromName);
            }
          }
          this.carExchanges = this.carExchanges.map((c) =>
            c.id === targetOffer.id
              ? { ...c, status: 'accepted', targetCar: received ?? c.targetCar }
              : c,
          );
          this.pushToast(`${msg.fromName} accepted the car exchange!`);
        } else if (msg.status === 'declined') {
          this.carExchanges = this.carExchanges.map((c) =>
            c.id === targetOffer.id ? { ...c, status: 'declined' } : c,
          );
          this.pushToast(`${msg.fromName} declined the car exchange`);
        } else if (msg.status === 'cancelled') {
          this.carExchanges = this.carExchanges.map((c) =>
            c.id === targetOffer.id ? { ...c, status: 'cancelled' } : c,
          );
          this.pushToast(`${msg.fromName} cancelled the car exchange`);
        }
        this.emit();
        break;
      }
    }
  }

  // ---------- Direct 1-on-1 WebRTC Voice Call ----------
  private async ensureCallMic(): Promise<MediaStream | null> {
    if (this.callLocalStream) return this.callLocalStream;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.callError = 'Microphone not supported on this device.';
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      this.callLocalStream = stream;
      this.callError = null;
      return stream;
    } catch {
      this.callError = 'Allow microphone access to place a voice call.';
      return null;
    }
  }

  private ensureCallPeerConnection(peerId: string): RTCPeerConnection | null {
    if (this.callPc) return this.callPc;
    if (typeof RTCPeerConnection === 'undefined') return null;
    const pc = new RTCPeerConnection(RTC_CONFIG);
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.setAttribute('playsinline', 'true');
    audioEl.volume = this.mutedPlayerIds.has(peerId) ? 0 : 1;
    audioEl.style.display = 'none';
    document.body.appendChild(audioEl);
    this.callAudioEl = audioEl;
    this.callRemoteDescSet = false;
    this.callPendingIce = [];

    if (this.callLocalStream) {
      for (const track of this.callLocalStream.getAudioTracks()) {
        track.enabled = !this.callMuted;
        pc.addTrack(track, this.callLocalStream);
      }
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        onlineMultiplayer.sendCallSignal({
          to: peerId,
          kind: 'ice',
          candidate: e.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      if (this.callAudioEl) {
        this.callAudioEl.srcObject = stream;
        void this.callAudioEl.play().catch(() => {});
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected' && this.callPhase !== 'connected') {
        this.callPhase = 'connected';
        this.callStartedAt = Date.now();
        this.emit();
      } else if (
        pc.connectionState === 'failed' ||
        pc.connectionState === 'closed'
      ) {
        if (this.callPc === pc) {
          this.teardownCall('idle');
        }
      }
    };

    this.callPc = pc;
    return pc;
  }

  public async startCall(peerId: string, peerName: string): Promise<void> {
    if (!peerId || this.callPhase !== 'idle') return;
    this.callError = null;
    this.callPeerId = peerId;
    this.callPeerName = peerName;
    this.callPhase = 'calling';
    this.callMuted = false;
    this.callStartedAt = null;
    this.emit();

    const stream = await this.ensureCallMic();
    if (!stream || this.callPhase !== 'calling') {
      if (!stream) {
        this.pushToast(this.callError ?? 'Microphone unavailable');
        this.teardownCall('idle');
      }
      return;
    }
    const ok = onlineMultiplayer.sendCallSignal({ to: peerId, kind: 'ring' });
    if (!ok) {
      this.pushToast('Not connected to online room');
      this.teardownCall('idle');
    }
  }

  public async acceptCall(): Promise<void> {
    if (this.callPhase !== 'ringing' || !this.callPeerId) return;
    const peerId = this.callPeerId;
    const stream = await this.ensureCallMic();
    if (!stream) {
      this.pushToast(this.callError ?? 'Microphone unavailable');
      this.declineCall();
      return;
    }
    this.callPhase = 'connected';
    this.callStartedAt = Date.now();
    this.callMuted = false;
    this.ensureCallPeerConnection(peerId);
    onlineMultiplayer.sendCallSignal({ to: peerId, kind: 'accept' });
    this.emit();
  }

  public declineCall(): void {
    if (!this.callPeerId) return;
    onlineMultiplayer.sendCallSignal({ to: this.callPeerId, kind: 'decline' });
    this.teardownCall('idle');
  }

  public hangUpCall(): void {
    if (this.callPeerId) {
      onlineMultiplayer.sendCallSignal({ to: this.callPeerId, kind: 'hangup' });
    }
    this.teardownCall('idle');
  }

  public toggleCallMute(): void {
    this.callMuted = !this.callMuted;
    if (this.callLocalStream) {
      for (const track of this.callLocalStream.getAudioTracks()) {
        track.enabled = !this.callMuted;
      }
    }
    this.emit();
  }

  private teardownCall(nextPhase: DirectCallPhase): void {
    if (this.callPc) {
      try {
        this.callPc.close();
      } catch {
        // Ignore close errors
      }
      this.callPc = null;
    }
    if (this.callAudioEl) {
      this.callAudioEl.srcObject = null;
      this.callAudioEl.remove();
      this.callAudioEl = null;
    }
    if (this.callLocalStream) {
      for (const track of this.callLocalStream.getTracks()) {
        track.stop();
      }
      this.callLocalStream = null;
    }
    this.callPendingIce = [];
    this.callRemoteDescSet = false;
    this.callPhase = nextPhase;
    this.callPeerId = null;
    this.callPeerName = '';
    this.callMuted = false;
    this.callStartedAt = null;
    this.emit();
  }

  private async handleCallSignal(msg: CallSignalPayload): Promise<void> {
    if (msg.kind === 'ring') {
      if (this.callPhase !== 'idle') {
        onlineMultiplayer.sendCallSignal({ to: msg.from, kind: 'decline' });
        return;
      }
      this.callPhase = 'ringing';
      this.callPeerId = msg.from;
      this.callPeerName = msg.fromName;
      this.callError = null;
      this.callMuted = false;
      this.callStartedAt = null;
      this.pushToast(`Incoming call from ${msg.fromName}`);
      this.emit();
      return;
    }

    if (msg.from !== this.callPeerId) return;

    if (msg.kind === 'decline') {
      this.pushToast(`${msg.fromName} declined the call`);
      this.teardownCall('idle');
      return;
    }

    if (msg.kind === 'hangup') {
      this.pushToast(`Call ended`);
      this.teardownCall('idle');
      return;
    }

    if (msg.kind === 'accept' && this.callPhase === 'calling') {
      this.callPhase = 'connected';
      this.callStartedAt = Date.now();
      const pc = this.ensureCallPeerConnection(msg.from);
      if (pc) {
        try {
          const offer = await pc.createOffer({ offerToReceiveAudio: true });
          await pc.setLocalDescription(offer);
          onlineMultiplayer.sendCallSignal({
            to: msg.from,
            kind: 'offer',
            sdp: pc.localDescription?.toJSON() ?? offer,
          });
        } catch {
          this.pushToast('Could not connect voice call');
          this.teardownCall('idle');
        }
      }
      this.emit();
      return;
    }

    if (msg.kind === 'offer' && msg.sdp) {
      const pc = this.ensureCallPeerConnection(msg.from);
      if (!pc) return;
      try {
        await pc.setRemoteDescription(msg.sdp);
        this.callRemoteDescSet = true;
        for (const c of this.callPendingIce) {
          await pc.addIceCandidate(c).catch(() => {});
        }
        this.callPendingIce = [];
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        onlineMultiplayer.sendCallSignal({
          to: msg.from,
          kind: 'answer',
          sdp: pc.localDescription?.toJSON() ?? answer,
        });
      } catch {
        this.teardownCall('idle');
      }
      return;
    }

    if (msg.kind === 'answer' && msg.sdp && this.callPc) {
      try {
        await this.callPc.setRemoteDescription(msg.sdp);
        this.callRemoteDescSet = true;
        for (const c of this.callPendingIce) {
          await this.callPc.addIceCandidate(c).catch(() => {});
        }
        this.callPendingIce = [];
      } catch {
        this.teardownCall('idle');
      }
      return;
    }

    if (msg.kind === 'ice' && msg.candidate) {
      if (this.callPc && this.callRemoteDescSet) {
        await this.callPc.addIceCandidate(msg.candidate).catch(() => {});
      } else {
        this.callPendingIce.push(msg.candidate);
      }
    }
  }
}

export const onlineSocial = new OnlineSocialService();
