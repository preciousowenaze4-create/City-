import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Droplets,
  Fuel,
  Mic,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { carAudioEngine } from '../world/carAudioEngine';
import {
  DEFAULT_HUD_LAYOUT,
  getGameSettings,
  subscribeGameSettings,
  updateGameSettings,
  type GameSettings,
  type HudWidgetKey,
} from '../world/gameSettings';
import { onlineMultiplayer, type OnlineSnapshot } from '../world/onlineMultiplayer';
import { onlineSocial, type OnlineSocialSnapshot } from '../world/onlineSocial';
import { proximityVoice, type ProximityVoiceSnapshot } from '../world/proximityVoice';
import type { OpenWorldEngine, WorldStats } from '../world/OpenWorldEngine';
import type { TouchControlInput } from '../world/openWorldActors';
import {
  vehicleHornAudio,
  type DriveTrainMode,
  type GearMode,
  type VehicleCapabilities,
} from '../world/vehicleCapabilities';
import { GearShifterWidget } from './GearShifterWidget';
import { InGameSettingsModal } from './InGameSettingsModal';
import { OnlinePlayersPhoneOverlay } from './OnlinePlayersPhoneOverlay';
import { ReusableLoadingOverlay } from './ReusableLoadingOverlay';

interface TouchDriveHudProps {
  engineRef: React.RefObject<OpenWorldEngine | null>;
  stats: WorldStats;
  capabilities: VehicleCapabilities;
  onTouchChange: (next: Partial<TouchControlInput>) => void;
  onToggleIgnition: () => void;
  onRepairVehicle: () => void;
  onToggleFreeCam: () => void;
  onToggleVoices: () => void;
  onReturnToGarage: () => void;
  onTeleportToFriend?: (friendId: string) => void;
}

const HUD_WIDGET_LABELS: Record<HudWidgetKey, string> = {
  steer: 'STEERING',
  cluster: 'CLUSTER',
  actions: 'UTILITY BAR',
  pedals: 'PEDALS',
  shifter: 'GEAR SHIFTER',
};

const TACH_CX = 82;
const TACH_CY = 82;
const TACH_R = 66;
const TACH_START_DEG = -132; // 0 RPM (~7:30 o'clock)
const TACH_REDLINE_DEG = 55.5; // ~7.4k RPM
const TACH_END_DEG = 96; // 9000 RPM (~3:15 o'clock)

function polarPoint(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [cx + Math.cos(rad) * r, cy + Math.sin(rad) * r];
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const [sx, sy] = polarPoint(cx, cy, r, startDeg);
  const [ex, ey] = polarPoint(cx, cy, r, endDeg);
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

const TACH_TICKS = Array.from({ length: 19 }, (_, idx) => {
  const value = idx * 0.5;
  const frac = value / 9;
  const angle = TACH_START_DEG + frac * (TACH_END_DEG - TACH_START_DEG);
  const isMajor = idx % 2 === 0;
  const isRed = value >= 7.5;
  const [x1, y1] = polarPoint(TACH_CX, TACH_CY, TACH_R, angle);
  const [x2, y2] = polarPoint(TACH_CX, TACH_CY, isMajor ? TACH_R - 7 : TACH_R - 4, angle);
  const [lx, ly] = polarPoint(TACH_CX, TACH_CY, TACH_R - 15.5, angle);
  return {
    key: idx,
    label: isMajor ? String(Math.round(value)) : null,
    isMajor,
    isRed,
    x1,
    y1,
    x2,
    y2,
    lx,
    ly,
  };
});

export const TouchDriveHud: React.FC<TouchDriveHudProps> = ({
  engineRef,
  stats,
  capabilities: _capabilities,
  onTouchChange,
  onToggleIgnition,
  onRepairVehicle,
  onToggleFreeCam,
  onToggleVoices: _onToggleVoices,
  onReturnToGarage,
  onTeleportToFriend,
}) => {
  // Lights & Turn Indicators
  const [lowBeam, setLowBeam] = useState(false);
  const [highBeam, setHighBeam] = useState(false);
  const [leftSignal, setLeftSignal] = useState(false);
  const [rightSignal, setRightSignal] = useState(false);
  const [hazardOn, setHazardOn] = useState(false);
  const [blinkPhase, setBlinkPhase] = useState(false);
  const [hornActive, setHornActive] = useState(false);

  // Audio Mute State
  const [audioMuted, setAudioMuted] = useState(() => carAudioEngine.isMuted());

  // Persisted Game Settings
  const [settings, setSettings] = useState<GameSettings>(() => getGameSettings());
  const prevAutomaticRef = useRef(settings.car.automatic);

  // Transmission & Driving Modes
  const [gear, setGear] = useState<GearMode>(() =>
    settings.car.automatic ? 'D' : 'N',
  );
  const [manualGear, setManualGear] = useState(1);
  const [sportActive, setSportActive] = useState(true);
  const [driveTrain, setDriveTrain] = useState<DriveTrainMode>(stats.driveTrain);
  const [handbrakeOn, setHandbrakeOn] = useState(false);
  const [cruiseControl, setCruiseControl] = useState(false);
  const [driftAssist, setDriftAssist] = useState(true);
  const [raceMode, setRaceMode] = useState(false);
  const [raceLoading, setRaceLoading] = useState(false);
  const [driveCameraIdx, setDriveCameraIdx] = useState(0);

  // Doors & Lock
  const [doorsLocked, setDoorsLocked] = useState(false);
  const [doorsOpen, setDoorsOpen] = useState(false);
  // Dynamic auto-detected car features (only rendered when current car actually has them)
  const [hoodOpen, setHoodOpen] = useState(false);
  const [bootOpen, setBootOpen] = useState(false);
  const [bounceMode, setBounceMode] = useState(false);
  const [aeroWingDeployed, setAeroWingDeployed] = useState(false);
  const [roofOpen, setRoofOpen] = useState(false);
  const [flyMode, setFlyMode] = useState(false);
  const [sirenOn, setSirenOn] = useState(false);
  const [exhaustValveOpen, setExhaustValveOpen] = useState(false);
  const [onePedalEv, setOnePedalEv] = useState(false);
  const [vtecBoost, setVtecBoost] = useState(false);

  // Reset per-car toggles automatically whenever the player switches vehicles
  useEffect(() => {
    setDoorsOpen(false);
    setHoodOpen(false);
    setBootOpen(false);
    setBounceMode(false);
    setAeroWingDeployed(false);
    setRoofOpen(false);
    setFlyMode(false);
    setSirenOn(false);
    setExhaustValveOpen(false);
    setOnePedalEv(false);
    setVtecBoost(false);
    onTouchChange({
      doorsOpen: false,
      hoodOpen: false,
      bootOpen: false,
      bounceMode: false,
      aeroWingDeployed: false,
      roofOpen: false,
      flyMode: false,
      sirenOn: false,
      exhaustValveOpen: false,
      onePedalEv: false,
      vtecBoost: false,
    });
  }, [stats.vehicleLabel]);

  // Modals, Edit HUD & Interactive Presses
  const [hudModal, setHudModal] = useState<'menu' | 'players' | 'settings' | 'phone' | null>(null);
  const [phonePeerId, setPhonePeerId] = useState<string | null>(null);
  const [onlineSnap, setOnlineSnap] = useState<OnlineSnapshot>(() =>
    onlineMultiplayer.getSnapshot(),
  );
  const [voiceSnap, setVoiceSnap] = useState<ProximityVoiceSnapshot>(() =>
    proximityVoice.getSnapshot(),
  );
  const [socialSnap, setSocialSnap] = useState<OnlineSocialSnapshot>(() =>
    onlineSocial.getSnapshot(),
  );
  const voicePointerIdRef = useRef<number | null>(null);
  const lastSocialToastIdRef = useRef(0);

  // On-foot split-screen touch controls: left half drag to walk/run, right half drag to orbit camera
  const isOnFoot =
    stats.playerMode === 'on_foot' ||
    stats.playerMode === 'exiting_driver' ||
    stats.playerMode === 'exiting_passenger' ||
    stats.playerMode === 'entering_driver' ||
    stats.playerMode === 'entering_passenger';
  const isPassenger = stats.playerMode === 'passenger';
  const isDriving = !isOnFoot && !isPassenger;
  const isCarStopped = stats.speedKmh <= 1.5;

  const footWalkPtrRef = useRef<number | null>(null);
  const footWalkOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [footStickUi, setFootStickUi] = useState<{
    ox: number;
    oy: number;
    cx: number;
    cy: number;
    running: boolean;
  } | null>(null);
  const footCamPtrRef = useRef<number | null>(null);
  const footCamLastRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    if (!isOnFoot) {
      footWalkPtrRef.current = null;
      footCamPtrRef.current = null;
      setFootStickUi(null);
      engineRef.current?.setOnFootMove(0, 0, false);
    }
  }, [isOnFoot, engineRef]);

  useEffect(() => {
    proximityVoice.start();
    onlineSocial.start((swappedSpec, peerName) => {
      void engineRef.current?.setActiveGarageVehicle(swappedSpec);
      setHudNotice(`Swapped! Now driving ${swappedSpec.name} (${peerName})`);
      window.setTimeout(() => setHudNotice(null), 2600);
    });
    const unsubOnline = onlineMultiplayer.subscribe(setOnlineSnap);
    const unsubVoice = proximityVoice.subscribe(setVoiceSnap);
    const unsubSocial = onlineSocial.subscribe((next) => {
      setSocialSnap(next);
      if (next.toast && next.toast.id !== lastSocialToastIdRef.current) {
        lastSocialToastIdRef.current = next.toast.id;
        setHudNotice(next.toast.text);
        window.setTimeout(() => setHudNotice(null), 2400);
      }
    });
    return () => {
      unsubOnline();
      unsubVoice();
      unsubSocial();
      void proximityVoice.setTalking(false);
    };
  }, [engineRef]);

  const isOnlineInRoom =
    onlineSnap.activeRoom !== null &&
    onlineSnap.roomConnected &&
    onlineSnap.status !== 'offline';
  const socialBadgeCount =
    socialSnap.incomingFriendRequests.length +
    Object.values(socialSnap.unreadByPlayer).reduce((a, b) => a + b, 0) +
    socialSnap.carExchanges.filter(
      (c) => c.direction === 'incoming' && c.status === 'pending',
    ).length +
    (socialSnap.call.phase === 'ringing' ? 1 : 0);
  const [editHudMode, setEditHudMode] = useState(false);
  const [selectedHudWidget, setSelectedHudWidget] = useState<HudWidgetKey>('steer');
  const [hudNotice, setHudNotice] = useState<string | null>(null);
  const [fuelCardOpen, setFuelCardOpen] = useState(false);

  // Pedal press & analog levels (0..1)
  const [throttleLevel, setThrottleLevel] = useState(0);
  const [brakeLevel, setBrakeLevel] = useState(0);
  const [clutchLevel, setClutchLevel] = useState(0);
  const throttlePointerIdRef = useRef<number | null>(null);
  const brakePointerIdRef = useRef<number | null>(null);
  const clutchPointerIdRef = useRef<number | null>(null);

  // Arrow & Tilt steer tracking
  const [arrowSteerDir, setArrowSteerDir] = useState<-1 | 0 | 1>(0);
  const [tiltAngleDeg, setTiltAngleDeg] = useState(0);
  const [tiltSupported, setTiltSupported] = useState(true);

  // Live FPS, Mirror heading & Parktronic & Speed Unit telemetry
  const [fpsReadout, setFpsReadout] = useState(60);
  const [mirrorHeadingDeg, setMirrorHeadingDeg] = useState(0);
  const [parktronicDist, setParktronicDist] = useState<{ front: number; rear: number } | null>(null);
  const speedUnitRef = useRef(settings.interface.speedUnit);
  speedUnitRef.current = settings.interface.speedUnit;

  // Steering Wheel drag & spring tracking (true CPM circular rim rotation around center)
  const MAX_STEER_WHEEL_DEG = 165;
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const wheelInnerRef = useRef<HTMLDivElement | null>(null);
  const steerPointerIdRef = useRef<number | null>(null);
  const steerWheelCenterRef = useRef<{ cx: number; cy: number; radius: number }>({
    cx: 0,
    cy: 0,
    radius: 75,
  });
  const steerPrevAngleRef = useRef<number | null>(null);
  const steerPrevXRef = useRef(0);
  const steerValueRef = useRef(0);

  // Edit HUD Dragging ref
  const hudDragRef = useRef<{
    widget: HudWidgetKey;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // Direct DOM refs for 60fps gauge & motion-blur updates (zero React re-renders)
  const needleRef = useRef<SVGGElement | null>(null);
  const speedTextRef = useRef<SVGTextElement | null>(null);
  const gearTextRef = useRef<SVGTextElement | null>(null);
  const centerGearBadgeRef = useRef<SVGTextElement | null>(null);
  const motionBlurOverlayRef = useRef<HTMLDivElement | null>(null);
  const motionBlurEnabledRef = useRef(settings.graphics.motionBlur);
  motionBlurEnabledRef.current = settings.graphics.motionBlur;
  const steerSensRef = useRef(settings.interface.steeringSensitivity);
  steerSensRef.current = settings.interface.steeringSensitivity;
  const centerGearTextRef = useRef<string>(settings.car.automatic ? 'D' : 'N');
  const keySteerRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false });

  centerGearTextRef.current =
    gear === 'M' ? String(manualGear) : sportActive && gear === 'D' ? 'S' : gear;

  const showNotice = (text: string) => {
    setHudNotice(text);
  };

  useEffect(() => {
    return subscribeGameSettings((next) => {
      setSettings(next);
      if (prevAutomaticRef.current !== next.car.automatic) {
        prevAutomaticRef.current = next.car.automatic;
        if (!next.car.automatic) {
          setGear('N');
          onTouchChange({ gear: 'N', handbrake: false });
          showNotice('Manual H-Gate (Neutral)');
        } else {
          setGear('D');
          onTouchChange({ gear: 'D' });
          showNotice('Automatic Transmission');
        }
      }
    });
  }, [onTouchChange]);

  // Sync initial gear mode on mount
  useEffect(() => {
    onTouchChange({ gear: settings.car.automatic ? 'D' : 'N' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setDriveTrain(stats.driveTrain);
  }, [stats.driveTrain]);

  const prevHealthRef = useRef(stats.vehicleHealth);
  useEffect(() => {
    if (prevHealthRef.current > 0 && stats.vehicleHealth <= 0) {
      setHudNotice('Vehicle Wrecked! Tap KEY to repair');
    }
    prevHealthRef.current = stats.vehicleHealth;
  }, [stats.vehicleHealth]);

  useEffect(() => {
    if (!hudNotice) return;
    const id = window.setTimeout(() => setHudNotice(null), 2000);
    return () => window.clearTimeout(id);
  }, [hudNotice]);

  useEffect(() => {
    if (!fuelCardOpen) return;
    const id = window.setTimeout(() => setFuelCardOpen(false), 4000);
    return () => window.clearTimeout(id);
  }, [fuelCardOpen]);

  // Turn signal & hazard blinker timer
  useEffect(() => {
    if (!leftSignal && !rightSignal && !hazardOn) {
      setBlinkPhase(false);
      return;
    }
    setBlinkPhase(true);
    const id = window.setInterval(() => setBlinkPhase((p) => !p), 420);
    return () => window.clearInterval(id);
  }, [leftSignal, rightSignal, hazardOn]);

  useEffect(() => {
    return () => {
      vehicleHornAudio.setActive(false);
    };
  }, []);

  // Keyboard steer listeners (A/D/Arrows), Horn (H), & Quick Gear Shift (E/Q or 1..maxGears) without lifting off gas
  const activeMaxGears = Math.max(5, Math.min(8, stats.maxGears ?? 8));
  const gearStateRef = useRef({ gear, manualGear, automatic: settings.car.automatic, maxGears: activeMaxGears });
  gearStateRef.current = { gear, manualGear, automatic: settings.car.automatic, maxGears: activeMaxGears };
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') keySteerRef.current.left = true;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keySteerRef.current.right = true;
      if (e.code === 'KeyH' && !e.repeat) {
        setHornActive(true);
        vehicleHornAudio.setActive(true);
      }
      if (e.repeat) return;
      const cur = gearStateRef.current;
      if (e.code === 'KeyE' || e.code === 'BracketRight') {
        const nextNum = cur.gear === 'M' ? Math.min(cur.maxGears, cur.manualGear + 1) : 1;
        setGear('M');
        setManualGear(nextNum);
        setSportActive(true);
        onTouchChange({ gear: 'M', manualGear: nextNum, sportMode: true, handbrake: false });
        showNotice(`Manual Gear ${nextNum}`);
      } else if (e.code === 'KeyQ' || e.code === 'BracketLeft') {
        if (cur.gear === 'M' && cur.manualGear > 1) {
          const nextNum = cur.manualGear - 1;
          setManualGear(nextNum);
          onTouchChange({ gear: 'M', manualGear: nextNum });
          showNotice(`Manual Gear ${nextNum}`);
        } else if (cur.gear === 'M') {
          setGear('N');
          onTouchChange({ gear: 'N' });
          showNotice('Neutral (N)');
        } else if (cur.gear === 'N' || cur.gear === 'P' || cur.gear === 'D') {
          setGear('R');
          onTouchChange({ gear: 'R', handbrake: false });
          showNotice('Reverse (R)');
        }
      } else if (!cur.automatic && /^Digit[1-8]$/.test(e.code)) {
        const num = Number(e.code.slice(5));
        if (num <= cur.maxGears) {
          setGear('M');
          setManualGear(num);
          setSportActive(true);
          onTouchChange({ gear: 'M', manualGear: num, sportMode: true, handbrake: false });
          showNotice(`Manual Gear ${num}`);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') keySteerRef.current.left = false;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keySteerRef.current.right = false;
      if (e.code === 'KeyH') {
        setHornActive(false);
        vehicleHornAudio.setActive(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [onTouchChange]);

  // Periodic FPS & Parktronic distance readout (every 200ms when active)
  useEffect(() => {
    if (
      !settings.interface.showFps &&
      !settings.car.parktronic &&
      !settings.graphics.showMirrors
    ) {
      setParktronicDist(null);
      return;
    }
    const poseBuf: { x: number; z: number; camX: number; camZ: number; yaw: number; carYaw?: number } = {
      x: 0,
      z: 0,
      camX: 0,
      camZ: 0,
      yaw: 0,
    };
    const id = window.setInterval(() => {
      if (settings.interface.showFps && engineRef.current) {
        setFpsReadout(engineRef.current.getFps());
      }
      if (settings.graphics.showMirrors && engineRef.current) {
        engineRef.current.getCameraPose(poseBuf);
        const headingYaw = poseBuf.carYaw ?? poseBuf.yaw;
        setMirrorHeadingDeg(
          Math.round(((((-headingYaw * 180) / Math.PI) % 360) + 360) % 360),
        );
      }
      if (settings.car.parktronic && engineRef.current) {
        setParktronicDist(engineRef.current.getParktronicDistances());
      } else {
        setParktronicDist(null);
      }
    }, 180);
    return () => window.clearInterval(id);
  }, [
    engineRef,
    settings.interface.showFps,
    settings.car.parktronic,
    settings.graphics.showMirrors,
  ]);

  // Device Orientation listener when steerMode === 'tilt'
  useEffect(() => {
    if (settings.interface.steerMode !== 'tilt') return;
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      setTiltSupported(false);
      return;
    }

    const onOrientation = (e: DeviceOrientationEvent) => {
      const isLandscape = window.innerWidth > window.innerHeight;
      const rawDeg = isLandscape ? (e.beta ?? 0) : (e.gamma ?? 0);
      if (e.gamma === null && e.beta === null) return;
      setTiltSupported(true);
      const clampedDeg = Math.max(-35, Math.min(35, rawDeg));
      setTiltAngleDeg(clampedDeg);
      const sensScale = 0.45 + (steerSensRef.current / 100) * 1.1;
      const normalized = Math.abs(clampedDeg) < 2.2 ? 0 : (clampedDeg / 32) * sensScale;
      const steerVal = Math.max(-1, Math.min(1, normalized));
      steerValueRef.current = steerVal;
      onTouchChange({ steer: steerVal });
    };

    window.addEventListener('deviceorientation', onOrientation);
    return () => {
      window.removeEventListener('deviceorientation', onOrientation);
      steerValueRef.current = 0;
      onTouchChange({ steer: 0 });
    };
  }, [settings.interface.steerMode, onTouchChange]);

  // Smooth Loop: spring return for steering wheel + throttled dirty-checked Tachometer/Speedometer DOM updates
  useEffect(() => {
    if (!isDriving) {
      if (motionBlurOverlayRef.current) {
        motionBlurOverlayRef.current.style.opacity = '0';
      }
      return;
    }

    const isTouchDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches ||
        /iPhone|iPad|iPod|Android/i.test(navigator.userAgent));

    let rafId = 0;
    let lastTs = performance.now();
    let lastHudWriteMs = 0;
    let lastWheelStr = '';
    let lastNeedleStr = '';
    let lastSpeedStr = '';
    let lastGearStr = '';
    let lastCenterGearStr = '';
    let lastBlurStr = '';

    const step = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      // Spring steering return when wheel touch released (skip while arrow/tilt actively holding)
      if (
        steerPointerIdRef.current === null &&
        arrowSteerDir === 0 &&
        settings.interface.steerMode !== 'tilt' &&
        Math.abs(steerValueRef.current) > 0.002
      ) {
        steerValueRef.current *= Math.exp(-9.5 * dt);
        if (Math.abs(steerValueRef.current) < 0.004) {
          steerValueRef.current = 0;
        }
        onTouchChange({ steer: steerValueRef.current });
      }

      // Visual steering wheel rotation (only write style when angle changes)
      const keyDelta =
        (keySteerRef.current.right ? 1 : 0) - (keySteerRef.current.left ? 1 : 0);
      const visualSteer = Math.max(-1, Math.min(1, steerValueRef.current + keyDelta * 0.75));
      if (wheelInnerRef.current) {
        const degStr = (visualSteer * MAX_STEER_WHEEL_DEG).toFixed(1);
        if (degStr !== lastWheelStr) {
          lastWheelStr = degStr;
          wheelInnerRef.current.style.transform = `rotate(${degStr}deg)`;
        }
      }

      // Throttle telemetry DOM mutations (~20-30 Hz moving / ~5-8 Hz stopped) and skip unchanged strings
      const telemetry = engineRef.current?.getDriveTelemetry();
      if (telemetry) {
        const isMoving = telemetry.speedKmh > 0.5 || telemetry.rpm > 1100;
        const minInterval = isMoving ? (isTouchDevice ? 50 : 33) : (isTouchDevice ? 180 : 120);
        if (now - lastHudWriteMs >= minInterval) {
          lastHudWriteMs = now;
          const maxScaleRpm = Math.max(6000, telemetry.redlineRpm || 7200);
          const rpmNorm = Math.max(0, Math.min(1, telemetry.rpm / maxScaleRpm));
          const angleStr = (TACH_START_DEG + rpmNorm * (TACH_END_DEG - TACH_START_DEG)).toFixed(1);
          if (needleRef.current && angleStr !== lastNeedleStr) {
            lastNeedleStr = angleStr;
            needleRef.current.setAttribute(
              'transform',
              `rotate(${angleStr} ${TACH_CX} ${TACH_CY})`,
            );
          }
          if (speedTextRef.current) {
            const rawKmh = telemetry.speedKmh;
            const spd = Math.round(
              speedUnitRef.current === 'mph' ? rawKmh * 0.621371 : rawKmh,
            );
            const spdStr = String(spd).padStart(3, '0');
            if (spdStr !== lastSpeedStr) {
              lastSpeedStr = spdStr;
              speedTextRef.current.textContent = spdStr;
            }
          }
          if (gearTextRef.current) {
            const shortGear = telemetry.gearLabel.startsWith('D')
              ? telemetry.gearLabel.slice(1)
              : telemetry.gearLabel;
            if (shortGear !== lastGearStr) {
              lastGearStr = shortGear;
              gearTextRef.current.textContent = shortGear;
            }
          }
          if (centerGearBadgeRef.current) {
            const cg = centerGearTextRef.current;
            if (cg !== lastCenterGearStr) {
              lastCenterGearStr = cg;
              centerGearBadgeRef.current.textContent = cg;
            }
          }
          if (motionBlurOverlayRef.current) {
            const mbOpacity =
              motionBlurEnabledRef.current && telemetry.speedKmh > 55
                ? Math.min(0.68, (telemetry.speedKmh - 55) / 145)
                : 0;
            const mbStr = mbOpacity > 0.02 ? mbOpacity.toFixed(2) : '0';
            if (mbStr !== lastBlurStr) {
              lastBlurStr = mbStr;
              motionBlurOverlayRef.current.style.opacity = mbStr;
            }
          }
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [engineRef, onTouchChange, arrowSteerDir, settings.interface.steerMode, isDriving]);

  // CPM Circular Steering Wheel drag handlers (clockwise around center = right, CCW = left)
  const handleWheelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    engineRef.current?.unlockAudioOnGesture();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore on browsers where pointer capture is unavailable
    }
    steerPointerIdRef.current = e.pointerId;
    const el = wheelRef.current ?? e.currentTarget;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const radius = Math.max(40, rect.width * 0.5);
    steerWheelCenterRef.current = { cx, cy, radius };

    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    steerPrevAngleRef.current = Math.hypot(dx, dy) >= radius * 0.16 ? Math.atan2(dy, dx) : null;
    steerPrevXRef.current = e.clientX;
  };

  const handleWheelPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (steerPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    const { cx, cy, radius } = steerWheelCenterRef.current;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy);
    const moveX = e.clientX - steerPrevXRef.current;
    steerPrevXRef.current = e.clientX;

    const wheelSensScale = 0.55 + (steerSensRef.current / 100) * 0.9;
    if (dist >= radius * 0.16) {
      const angle = Math.atan2(dy, dx);
      if (steerPrevAngleRef.current !== null) {
        let deltaRad = angle - steerPrevAngleRef.current;
        while (deltaRad > Math.PI) deltaRad -= Math.PI * 2;
        while (deltaRad < -Math.PI) deltaRad += Math.PI * 2;
        // Clamp per-event step so fast passes near center cannot flip sign
        deltaRad = Math.max(-0.55, Math.min(0.55, deltaRad));
        const maxWheelRad = (MAX_STEER_WHEEL_DEG * Math.PI) / 180;
        const next = Math.max(
          -1,
          Math.min(1, steerValueRef.current + (deltaRad * wheelSensScale) / maxWheelRad),
        );
        steerValueRef.current = next;
        onTouchChange({ steer: next });
      }
      steerPrevAngleRef.current = angle;
    } else {
      // Near dead-center hub: fall back to clean horizontal slide without angle reversal
      steerPrevAngleRef.current = null;
      const next = Math.max(
        -1,
        Math.min(
          1,
          steerValueRef.current + (moveX * wheelSensScale) / Math.max(45, radius * 1.15),
        ),
      );
      steerValueRef.current = next;
      onTouchChange({ steer: next });
    }
  };

  const handleWheelPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (steerPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    steerPointerIdRef.current = null;
    steerPrevAngleRef.current = null;
  };

  // Turn signal toggles (update both HUD blink state & 3D vehicle turn indicators)
  const handleToggleLeftSignal = () => {
    const next = !leftSignal;
    setLeftSignal(next);
    setRightSignal(false);
    onTouchChange({ leftSignal: next, rightSignal: false });
    showNotice(next ? 'Left Turn Signal On' : 'Left Turn Signal Off');
  };

  const handleToggleRightSignal = () => {
    const next = !rightSignal;
    setRightSignal(next);
    setLeftSignal(false);
    onTouchChange({ rightSignal: next, leftSignal: false });
    showNotice(next ? 'Right Turn Signal On' : 'Right Turn Signal Off');
  };

  const handleToggleHazard = () => {
    const next = !hazardOn;
    setHazardOn(next);
    onTouchChange({ hazard: next });
    showNotice(next ? 'Hazard Lights On' : 'Hazard Lights Off');
  };

  // Unified Gear Shifter Callback (Automatic P-R-N-D / M +/- & H-Pattern Gate)
  const handleSelectShifterGear = (
    nextGear: GearMode,
    nextManualGear?: number,
    noticeText?: string,
  ) => {
    engineRef.current?.unlockAudioOnGesture();
    setGear(nextGear);
    if (typeof nextManualGear === 'number') {
      setManualGear(nextManualGear);
    }
    if (nextGear === 'M') {
      setSportActive(true);
      onTouchChange({
        gear: 'M',
        manualGear: nextManualGear ?? manualGear,
        sportMode: true,
        handbrake: false,
      });
    } else {
      onTouchChange({
        gear: nextGear,
      });
    }
    if (noticeText) {
      showNotice(noticeText);
    }
  };

  // Edit HUD drag & layout helpers
  const startHudWidgetDrag = (
    widget: HudWidgetKey,
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (!editHudMode) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedHudWidget(widget);
    const cur = settings.interface.hudLayout[widget] ?? DEFAULT_HUD_LAYOUT[widget];
    hudDragRef.current = {
      widget,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: cur.x,
      origY: cur.y,
    };
  };

  const moveHudWidgetDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = hudDragRef.current;
    if (!editHudMode || !drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    const nextX = Math.max(-240, Math.min(240, Math.round(drag.origX + dx)));
    const nextY = Math.max(-240, Math.min(180, Math.round(drag.origY + dy)));
    updateGameSettings((s) => ({
      ...s,
      interface: {
        ...s.interface,
        hudLayout: {
          ...s.interface.hudLayout,
          [drag.widget]: {
            ...s.interface.hudLayout[drag.widget],
            x: nextX,
            y: nextY,
          },
        },
      },
    }));
  };

  const endHudWidgetDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (hudDragRef.current && hudDragRef.current.pointerId === e.pointerId) {
      e.stopPropagation();
      hudDragRef.current = null;
    }
  };

  const getWidgetStyle = (widget: HudWidgetKey): React.CSSProperties => {
    const l = settings.interface.hudLayout[widget] ?? DEFAULT_HUD_LAYOUT[widget];
    return {
      transform: `translate(${l.x}px, ${l.y}px) scale(${l.scale})`,
      transformOrigin: 'center center',
    };
  };

  const adjustSelectedWidgetScale = (delta: number) => {
    updateGameSettings((s) => {
      const cur = s.interface.hudLayout[selectedHudWidget] ?? DEFAULT_HUD_LAYOUT[selectedHudWidget];
      const nextScale = Math.max(0.75, Math.min(1.35, Number((cur.scale + delta).toFixed(2))));
      return {
        ...s,
        interface: {
          ...s.interface,
          hudLayout: {
            ...s.interface.hudLayout,
            [selectedHudWidget]: { ...cur, scale: nextScale },
          },
        },
      };
    });
  };

  const computeAnalogLevel = (
    clientY: number,
    el: HTMLElement,
    analogEnabled: boolean,
  ): number => {
    if (!analogEnabled) return 1;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 4) return 1;
    const frac = 1 - (clientY - rect.top) / rect.height;
    return Math.max(0.14, Math.min(1, frac));
  };

  const requestTiltPermission = () => {
    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (DevOrient && typeof DevOrient.requestPermission === 'function') {
      void DevOrient.requestPermission().then((res) => {
        showNotice(res === 'granted' ? 'Tilt Steering Enabled' : 'Tilt Permission Denied');
      });
    } else {
      showNotice('Tilt device left/right to steer');
    }
  };

  const handleToggleHandbrake = () => {
    const next = !handbrakeOn;
    setHandbrakeOn(next);
    onTouchChange({ handbrake: next });
    showNotice(next ? 'Handbrake Engaged' : 'Handbrake Released');
  };

  const handleToggleHorn = (active: boolean) => {
    setHornActive(active);
    vehicleHornAudio.setActive(active);
  };

  const handleToggleSoundAudio = () => {
    engineRef.current?.unlockAudioOnGesture();
    const nextMuted = !audioMuted;
    setAudioMuted(nextMuted);
    carAudioEngine.setMuted(nextMuted);
    if (nextMuted) {
      vehicleHornAudio.setActive(false);
    }
    showNotice(nextMuted ? 'Car Audio Muted' : 'Car Audio On');
  };

  const handleToggleLowBeam = () => {
    const next = !lowBeam;
    setLowBeam(next);
    onTouchChange({ lowBeam: next });
    showNotice(next ? 'Low Beam On' : 'Low Beam Off');
  };

  const handleToggleHighBeam = () => {
    const next = !highBeam;
    setHighBeam(next);
    onTouchChange({ highBeam: next });
    showNotice(next ? 'High Beam On' : 'High Beam Off');
  };

  const handleCycleDriveTrain = () => {
    const curMode: 'RWD' | 'FWD' | 'AWD' | '4L' =
      driveTrain === '4L' ? '4L' : settings.car.drivetrain;
    const cycleOrder: ReadonlyArray<'RWD' | 'FWD' | 'AWD' | '4L'> = ['RWD', 'FWD', 'AWD', '4L'];
    const nextMode = cycleOrder[(cycleOrder.indexOf(curMode) + 1) % cycleOrder.length];
    const nextTouchDrive: DriveTrainMode =
      nextMode === '4L' ? '4L' : nextMode === 'AWD' ? 'AWD' : '2H';
    const nextCarDrivetrain = nextMode === '4L' ? 'AWD' : nextMode;
    setDriveTrain(nextTouchDrive);
    onTouchChange({ driveTrain: nextTouchDrive });
    updateGameSettings((s) => ({
      ...s,
      car: { ...s.car, drivetrain: nextCarDrivetrain },
    }));
    showNotice(`Drivetrain: ${nextMode}`);
  };

  const handleToggleDoors = () => {
    if (doorsLocked) {
      showNotice('Unlock doors first');
      return;
    }
    const next = !doorsOpen;
    setDoorsOpen(next);
    onTouchChange({ doorsOpen: next });
    showNotice(next ? 'Doors Opened' : 'Doors Closed');
  };

  const handleToggleLock = () => {
    const next = !doorsLocked;
    setDoorsLocked(next);
    if (next && doorsOpen) {
      setDoorsOpen(false);
      onTouchChange({ doorsOpen: false });
    }
    showNotice(next ? 'Vehicle Locked' : 'Vehicle Unlocked');
  };

  const leftLampLit = (leftSignal || hazardOn) && blinkPhase;
  const rightLampLit = (rightSignal || hazardOn) && blinkPhase;
  const hazardLampLit = hazardOn && blinkPhase;

  const displayGearBadge =
    gear === 'M' ? String(manualGear) : sportActive && gear === 'D' ? 'S' : gear;

  const driftRwdActive = settings.car.driftMode;
  const activeDrivetrainSetting = driftRwdActive ? 'RWD' : settings.car.drivetrain;
  const isAllAxles =
    !driftRwdActive &&
    (driveTrain === '4L' ||
      driveTrain === '4H' ||
      driveTrain === 'AWD' ||
      activeDrivetrainSetting === 'AWD');
  const isFrontDriven = !driftRwdActive && (isAllAxles || activeDrivetrainSetting === 'FWD');
  const isRearDriven = driftRwdActive || isAllAxles || activeDrivetrainSetting === 'RWD';
  const isCenterLocked = isAllAxles;
  const drivetrainBadgeLabel = driftRwdActive
    ? 'DRIFT'
    : driveTrain === '4L'
      ? '4L'
      : driveTrain === '4H'
        ? '4H'
        : activeDrivetrainSetting;

  const darkButtons = settings.interface.darkButtons;
  const circleFillClass = darkButtons ? 'bg-black/55' : 'bg-transparent';
  const iconBtnShadow = 'drop-shadow-[0_1px_4px_rgba(0,0,0,0.88)]';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden font-sans">
      {/* Graphics: Vignette Overlay */}
      {settings.graphics.vignette && (
        <div
          className="pointer-events-none fixed inset-0 z-0"
          style={{
            background:
              'radial-gradient(circle at center, transparent 54%, rgba(0,0,0,0.58) 100%)',
          }}
        />
      )}

      {/* Graphics: High-Speed Peripheral Motion Blur (GPU-free gradient updated via DOM ref) */}
      <div
        ref={motionBlurOverlayRef}
        className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-75"
        style={{
          opacity: 0,
          background:
            'radial-gradient(ellipse at center, transparent 48%, rgba(226,232,240,0.08) 78%, rgba(15,23,42,0.44) 100%)',
        }}
      />

      {/* Graphics: Show Mirrors (Compact Top-Center Rear-View Mirror Strip, stacked cleanly below Online bar) */}
      {settings.graphics.showMirrors && !stats.freeCam && (
        <div
          className={`pointer-events-none fixed left-1/2 -translate-x-1/2 flex items-center gap-2.5 rounded-xl border border-white/75 bg-slate-950/85 px-3 py-0.5 text-white shadow-lg ${
            isOnlineInRoom
              ? 'top-[calc(max(env(safe-area-inset-top),8px)+34px)]'
              : 'top-[max(env(safe-area-inset-top),8px)]'
          }`}
        >
          <span className="font-display text-[9.5px] font-bold uppercase tracking-widest text-sky-300">
            MIRROR
          </span>
          <span className="h-2.5 w-[1px] bg-white/25" />
          <span className="font-mono text-[10.5px] font-bold">
            HDG {mirrorHeadingDeg}°
          </span>
          <span className="h-2.5 w-[1px] bg-white/25" />
          <span className="font-mono text-[9.5px] font-bold text-slate-300">
            {parktronicDist && parktronicDist.rear < 4.5
              ? `REAR ${parktronicDist.rear.toFixed(1)}m`
              : 'REAR CLEAR'}
          </span>
        </div>
      )}

      {/* Interface: SHOW FPS Badge */}
      {settings.interface.showFps && (
        <div
          className={`pointer-events-none fixed left-1/2 -translate-x-1/2 rounded-md border border-white/30 bg-black/55 px-2 py-0.5 font-mono text-[10.5px] font-extrabold text-emerald-300 shadow ${
            isOnlineInRoom && settings.graphics.showMirrors && !stats.freeCam
              ? 'top-[calc(max(env(safe-area-inset-top),8px)+62px)]'
              : isOnlineInRoom || (settings.graphics.showMirrors && !stats.freeCam)
                ? 'top-[calc(max(env(safe-area-inset-top),8px)+34px)]'
                : 'top-[max(env(safe-area-inset-top),8px)]'
          }`}
        >
          FPS: {fpsReadout}
        </div>
      )}

      {/* Interface: EDIT HUD Top Control Banner */}
      {editHudMode && (
        <div className="pointer-events-auto fixed top-14 left-1/2 z-40 -translate-x-1/2 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-sky-400/75 bg-slate-950/95 px-4 py-2 text-white shadow-2xl">
          <span className="font-sans text-[11px] font-extrabold uppercase tracking-wider text-sky-300">
            EDIT HUD · {HUD_WIDGET_LABELS[selectedHudWidget]}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => adjustSelectedWidgetScale(-0.08)}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/25 bg-white/10 font-bold hover:bg-white/20"
            >
              -
            </button>
            <span className="w-10 text-center font-mono text-[11px] font-bold">
              {Math.round(
                (settings.interface.hudLayout[selectedHudWidget]?.scale ?? 1) * 100,
              )}
              %
            </span>
            <button
              type="button"
              onClick={() => adjustSelectedWidgetScale(0.08)}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/25 bg-white/10 font-bold hover:bg-white/20"
            >
              +
            </button>
          </div>
          <button
            type="button"
            onClick={() =>
              updateGameSettings((s) => ({
                ...s,
                interface: {
                  ...s.interface,
                  hudLayout: structuredClone(DEFAULT_HUD_LAYOUT),
                },
              }))
            }
            className="rounded-lg border border-white/25 bg-white/10 px-2.5 py-1 font-sans text-[10px] font-extrabold uppercase hover:bg-white/20"
          >
            RESET
          </button>
          <button
            type="button"
            onClick={() => setEditHudMode(false)}
            className="rounded-lg bg-gradient-to-b from-[#2bc8ff] to-[#0094d8] px-3 py-1 font-sans text-[10px] font-extrabold uppercase text-white shadow"
          >
            SAVE
          </button>
        </div>
      )}
      {/* =========================================================================
          ON-FOOT FULL-SCREEN SPLIT TOUCH SURFACE (Left: Walk/Run | Right: Orbit)
         ========================================================================= */}
      {isOnFoot && !hudModal && !stats.freeCam && (
        <div
          className="pointer-events-auto fixed inset-0 z-10 touch-none"
          onPointerDown={(e) => {
            const halfW = window.innerWidth * 0.5;
            if (e.clientX < halfW) {
              if (footWalkPtrRef.current !== null) return;
              footWalkPtrRef.current = e.pointerId;
              footWalkOriginRef.current = { x: e.clientX, y: e.clientY };
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              setFootStickUi({
                ox: e.clientX,
                oy: e.clientY,
                cx: e.clientX,
                cy: e.clientY,
                running: false,
              });
            } else {
              if (footCamPtrRef.current !== null) return;
              footCamPtrRef.current = e.pointerId;
              footCamLastRef.current = { x: e.clientX, y: e.clientY };
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
            }
          }}
          onPointerMove={(e) => {
            if (e.pointerId === footWalkPtrRef.current) {
              const o = footWalkOriginRef.current;
              const maxR = 62;
              const dx = e.clientX - o.x;
              const dy = e.clientY - o.y;
              const dist = Math.hypot(dx, dy);
              const clamped = Math.min(dist, maxR);
              const scale = dist > 0.001 ? clamped / dist : 0;
              const nx = (dx * scale) / maxR;
              const ny = (dy * scale) / maxR;
              const running = dist > maxR * 0.68 && ny < 0.25;
              engineRef.current?.setOnFootMove(nx, ny, running);
              setFootStickUi({
                ox: o.x,
                oy: o.y,
                cx: o.x + dx * scale,
                cy: o.y + dy * scale,
                running,
              });
            } else if (e.pointerId === footCamPtrRef.current) {
              const dx = e.clientX - footCamLastRef.current.x;
              const dy = e.clientY - footCamLastRef.current.y;
              footCamLastRef.current = { x: e.clientX, y: e.clientY };
              engineRef.current?.orbitOnFootCamera(dx, dy);
            }
          }}
          onPointerUp={(e) => {
            if (e.pointerId === footWalkPtrRef.current) {
              footWalkPtrRef.current = null;
              setFootStickUi(null);
              engineRef.current?.setOnFootMove(0, 0, false);
            }
            if (e.pointerId === footCamPtrRef.current) {
              footCamPtrRef.current = null;
            }
          }}
          onPointerCancel={(e) => {
            if (e.pointerId === footWalkPtrRef.current) {
              footWalkPtrRef.current = null;
              setFootStickUi(null);
              engineRef.current?.setOnFootMove(0, 0, false);
            }
            if (e.pointerId === footCamPtrRef.current) {
              footCamPtrRef.current = null;
            }
          }}
        >
          {footStickUi && (
            <>
              <div
                className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-24 w-24 rounded-full border-2 ${
                  footStickUi.running ? 'border-amber-300/65 bg-amber-400/10' : 'border-white/35 bg-white/5'
                }`}
                style={{ left: footStickUi.ox, top: footStickUi.oy }}
              />
              <div
                className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-10 w-10 rounded-full border ${
                  footStickUi.running ? 'border-amber-200 bg-amber-300/40' : 'border-white/75 bg-white/30'
                }`}
                style={{ left: footStickUi.cx, top: footStickUi.cy }}
              />
            </>
          )}
        </div>
      )}

      {/* =========================================================================
          ON-FOOT CONTEXTUAL PROXIMITY BUTTONS (Driver Door | Passenger | Hood | Trunk)
         ========================================================================= */}
      {stats.playerMode === 'on_foot' && !hudModal && !stats.freeCam && (
        <div className="pointer-events-auto fixed bottom-8 right-[max(env(safe-area-inset-right),20px)] z-20 flex items-center gap-3">
          {stats.nearHood && (
            <button
              type="button"
              aria-label="Open or close hood"
              onClick={() => engineRef.current?.toggleHood()}
              className={`flex h-11 items-center justify-center rounded-full border px-4 text-xs font-extrabold tracking-wider transition-transform active:scale-90 ${iconBtnShadow} ${
                stats.hoodOpen
                  ? 'border-sky-300 bg-sky-500/35 text-sky-100'
                  : 'border-white/75 bg-slate-950/65 text-white'
              }`}
            >
              HOOD
            </button>
          )}
          {stats.nearTrunk && (
            <button
              type="button"
              aria-label="Open or close trunk"
              onClick={() => engineRef.current?.toggleBoot()}
              className={`flex h-11 items-center justify-center rounded-full border px-4 text-xs font-extrabold tracking-wider transition-transform active:scale-90 ${iconBtnShadow} ${
                stats.bootOpen
                  ? 'border-sky-300 bg-sky-500/35 text-sky-100'
                  : 'border-white/75 bg-slate-950/65 text-white'
              }`}
            >
              TRUNK
            </button>
          )}
          {stats.nearPassengerDoor && (
            <button
              type="button"
              aria-label="Enter passenger seat"
              onClick={() => engineRef.current?.enterPassengerSeat()}
              className={`flex h-12 w-12 items-center justify-center rounded-full border border-white/80 bg-slate-950/65 text-white transition-transform active:scale-90 ${iconBtnShadow}`}
            >
              {/* Two-human-head passenger icon */}
              <svg viewBox="0 0 28 24" className="h-6 w-6" fill="none">
                <circle cx="9.5" cy="8.5" r="3.4" stroke="currentColor" strokeWidth="1.9" />
                <path d="M3.5 19.5C3.5 16.2 6.2 14 9.5 14C12.8 14 15.5 16.2 15.5 19.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
                <circle cx="19" cy="9.2" r="3" stroke="currentColor" strokeWidth="1.8" />
                <path d="M15.8 19.5C16.2 16.8 17.5 14.8 19.4 14.5C21.8 14.2 24 16.2 24.5 19.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          )}
          {stats.nearDriverDoor && (
            <button
              type="button"
              aria-label="Enter driver seat"
              onClick={() => engineRef.current?.enterOrExitVehicle()}
              className={`flex h-12 w-12 items-center justify-center rounded-full border border-emerald-300/90 bg-slate-950/70 text-emerald-300 transition-transform active:scale-90 ${iconBtnShadow}`}
            >
              {/* Small steering wheel icon */}
              <svg viewBox="0 0 28 28" className="h-6.5 w-6.5" fill="none">
                <circle cx="14" cy="14" r="9.5" stroke="currentColor" strokeWidth="2.1" />
                <circle cx="14" cy="14" r="2.2" fill="currentColor" />
                <line x1="4.8" y1="12.5" x2="23.2" y2="12.5" stroke="currentColor" strokeWidth="2" />
                <line x1="14" y1="16.2" x2="14" y2="23.2" stroke="currentColor" strokeWidth="2.1" />
              </svg>
            </button>
          )}
        </div>
      )}

      {/* =========================================================================
          PASSENGER EXIT BUTTON (Stopped Only)
         ========================================================================= */}
      {isPassenger && isCarStopped && !stats.freeCam && (
        <div className="pointer-events-auto fixed bottom-8 right-[max(env(safe-area-inset-right),20px)] z-20">
          <button
            type="button"
            aria-label="Exit passenger seat"
            onClick={() => engineRef.current?.enterOrExitVehicle()}
            className={`flex h-12 w-12 items-center justify-center rounded-full border border-white/80 bg-slate-950/65 text-white transition-transform active:scale-90 ${iconBtnShadow}`}
          >
            <svg viewBox="0 0 26 28" className="h-6 w-6" fill="none">
              <circle cx="13" cy="8.5" r="4.6" stroke="currentColor" strokeWidth="2.1" />
              <path
                d="M4.5 24.5C4.5 19.6 8.3 16.5 13 16.5C17.7 16.5 21.5 19.6 21.5 24.5H4.5Z"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      )}

      {/* =========================================================================
          TOP-LEFT UTILITY ICONS (Beside Shifted Circular Mini-Map + Online PTT Voice)
         ========================================================================= */}
      {isDriving && (
      <div className="pointer-events-auto fixed top-[max(env(safe-area-inset-top),6px)] left-[calc(max(calc(env(safe-area-inset-left)*0.18),4px)+66px)] sm:left-[calc(max(calc(env(safe-area-inset-left)*0.18),4px)+76px)] md:left-[calc(max(calc(env(safe-area-inset-left)*0.18),4px)+88px)] flex flex-col gap-2 sm:gap-2.5">
        {/* Row 1: Road/Lane View | Racing Flags | Menu */}
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            aria-label="Reset car upright on road"
            onClick={() => {
              engineRef.current?.unflipVehicle();
              showNotice(stats.isFlipped ? 'Car Reset Upright' : 'Car Reset on Road');
            }}
            className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${iconBtnShadow} ${
              stats.isFlipped
                ? 'text-amber-300 animate-pulse drop-shadow-[0_0_8px_rgba(251,191,36,0.95)]'
                : 'text-white/95 hover:text-white'
            }`}
          >
            {/* / | \ Road Reset icon matching CPM */}
            <svg viewBox="0 0 28 24" className="h-[22px] w-[22px] sm:h-6 sm:w-6" fill="none">
              <path d="M7.5 3.5L3 20.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
              <path d="M20.5 3.5L25 20.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
              <path d="M14 4.5V7.5M14 10.5V13.8M14 16.8V20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>

          <button
            type="button"
            aria-label="Racing mode"
            onClick={() => {
              const next = !raceMode;
              if (next) {
                setRaceLoading(true);
                engineRef.current?.ensureWorkshopHidden();
                setRaceMode(true);
                setSportActive(true);
                onTouchChange({ sportMode: true });
                window.setTimeout(() => {
                  setRaceLoading(false);
                  showNotice('Race Mode Active');
                }, 240);
              } else {
                setRaceMode(false);
                showNotice('Street Mode');
              }
            }}
            className={`flex h-7 w-8 sm:h-8 sm:w-9 items-center justify-center transition-transform active:scale-90 ${iconBtnShadow} ${
              raceMode ? 'text-amber-300' : 'text-white/90 hover:text-white'
            }`}
          >
            {/* Crossed checkered racing flags */}
            <svg viewBox="0 0 32 24" className="h-[22px] w-[26px] sm:h-6 sm:w-7" fill="none">
              <path d="M12.5 21L17.5 4.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
              <path d="M19.5 21L14.5 4.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
              <path
                d="M17.3 5.2C20.5 4 23.5 6.8 27 5.5L25.2 12.2C21.8 13.4 18.8 10.8 15.6 11.8Z"
                stroke="currentColor"
                strokeWidth="1.5"
                fill="currentColor"
                fillOpacity="0.28"
              />
              <path
                d="M14.7 5.2C11.5 4 8.5 6.8 5 5.5L6.8 12.2C10.2 13.4 13.2 10.8 16.4 11.8Z"
                stroke="currentColor"
                strokeWidth="1.5"
                fill="currentColor"
                fillOpacity="0.28"
              />
              <rect x="18.2" y="6.2" width="2.4" height="2.2" fill="currentColor" />
              <rect x="22.4" y="7.1" width="2.4" height="2.2" fill="currentColor" />
              <rect x="11.4" y="6.2" width="2.4" height="2.2" fill="currentColor" />
              <rect x="7.2" y="7.1" width="2.4" height="2.2" fill="currentColor" />
            </svg>
          </button>

          <button
            type="button"
            aria-label={
              stats.isFlipped
                ? 'Stand car upright on road'
                : isOnlineInRoom
                  ? 'Online players menu'
                  : 'Session menu'
            }
            onClick={() => {
              if (stats.isFlipped) {
                engineRef.current?.unflipVehicle();
                showNotice('Car Back on Road');
                return;
              }
              if (isOnlineInRoom) {
                setHudModal((m) => (m === 'players' ? null : 'players'));
              } else {
                setHudModal((m) => (m === 'menu' ? null : 'menu'));
              }
            }}
            className={`relative flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${iconBtnShadow} ${
              stats.isFlipped
                ? 'text-amber-300 animate-pulse drop-shadow-[0_0_8px_rgba(251,191,36,0.95)]'
                : 'text-white/90 hover:text-white'
            }`}
          >
            {/* 3-dot list menu */}
            <svg viewBox="0 0 26 22" className="h-[22px] w-[22px] sm:h-6 sm:w-6" fill="none">
              <circle cx="4.5" cy="5" r="1.7" fill="currentColor" />
              <line x1="9" y1="5" x2="22.5" y2="5" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
              <circle cx="4.5" cy="11" r="1.7" fill="currentColor" />
              <line x1="9" y1="11" x2="22.5" y2="11" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
              <circle cx="4.5" cy="17" r="1.7" fill="currentColor" />
              <line x1="9" y1="17" x2="22.5" y2="17" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
            </svg>
            {isOnlineInRoom && socialBadgeCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 border border-slate-950" />
            )}
          </button>
        </div>

        {/* Row 2: Headlight / Beam Toggle | Lane / Drift Assist */}
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            aria-label="Toggle headlights"
            onClick={handleToggleLowBeam}
            className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${iconBtnShadow} ${
              lowBeam ? 'text-emerald-300' : 'text-white/90 hover:text-white'
            }`}
          >
            <svg viewBox="0 0 28 24" className="h-[22px] w-[22px] sm:h-6 sm:w-6" fill="none">
              <path
                d="M12 6C7.5 6 5 8.5 5 12C5 15.5 7.5 18 12 18V6Z"
                fill="currentColor"
                fillOpacity={lowBeam ? '0.92' : '0.82'}
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              <line x1="15" y1="7.2" x2="22.5" y2="5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <line x1="15.5" y1="12" x2="23.5" y2="12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <line x1="15" y1="16.8" x2="22.5" y2="18.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>

          <button
            type="button"
            aria-label="Lane and drift assist view"
            onClick={() => {
              const next = !driftAssist;
              setDriftAssist(next);
              onTouchChange({ driftAssist: next });
              showNotice(next ? 'Drift Assist On' : 'Raw Unassisted Drift');
            }}
            className={`flex h-7 w-8 sm:h-8 sm:w-9 items-center justify-center transition-transform active:scale-90 ${iconBtnShadow} ${
              driftAssist ? 'text-amber-300' : 'text-white/90 hover:text-white'
            }`}
          >
            <svg viewBox="0 0 30 24" className="h-[22px] w-[26px] sm:h-6 sm:w-7" fill="none">
              <path d="M10.5 4.5L5.5 19.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <path d="M19.5 4.5L24.5 19.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <path d="M15 4.8V8.5M15 11.5V15.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
              <path d="M4.5 7.5L8.2 9.5M25.5 7.5L21.8 9.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Row 3: Circular Speed / Timer Gauge Icon | Online-Only Proximity Voice Push-to-Talk */}
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            aria-label="Speed gauge and cruise"
            onClick={() => {
              const next = !cruiseControl;
              setCruiseControl(next);
              onTouchChange({ cruiseControl: next });
              showNotice(next ? 'Cruise Speed Lock On' : 'Cruise Speed Lock Off');
            }}
            className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${iconBtnShadow} ${
              cruiseControl ? 'text-sky-300' : 'text-white/90 hover:text-white'
            }`}
          >
            <svg viewBox="0 0 26 26" className="h-[22px] w-[22px] sm:h-6 sm:w-6" fill="none">
              <circle cx="13" cy="13" r="10" stroke="currentColor" strokeWidth="1.7" />
              <path
                d="M7.2 17.6A7 7 0 1 1 18.8 17.6"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeDasharray="1.8 2"
                strokeLinecap="round"
              />
              <path d="M13 13L17.2 8.8" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
              <circle cx="13" cy="13" r="1.7" fill="currentColor" />
            </svg>
          </button>

          {isOnlineInRoom && (
            <button
              type="button"
              aria-label="Hold to talk to nearby online friends"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore if unsupported
                }
                voicePointerIdRef.current = e.pointerId;
                void proximityVoice.setTalking(true).then(() => {
                  const err = proximityVoice.getSnapshot().micError;
                  if (err) showNotice(err);
                });
              }}
              onPointerUp={(e) => {
                if (voicePointerIdRef.current !== e.pointerId) return;
                e.stopPropagation();
                voicePointerIdRef.current = null;
                void proximityVoice.setTalking(false);
              }}
              onPointerCancel={(e) => {
                if (voicePointerIdRef.current !== e.pointerId) return;
                voicePointerIdRef.current = null;
                void proximityVoice.setTalking(false);
              }}
              onLostPointerCapture={(e) => {
                if (voicePointerIdRef.current !== e.pointerId) return;
                voicePointerIdRef.current = null;
                void proximityVoice.setTalking(false);
              }}
              className={`relative flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full touch-none select-none transition-transform active:scale-95 ${iconBtnShadow} ${
                voiceSnap.talking
                  ? 'text-white'
                  : voiceSnap.remoteSpeakingIds.length > 0
                    ? 'text-sky-300'
                    : 'text-white/90 hover:text-white'
              }`}
            >
              {/* Compact blue & red active ring when holding to talk */}
              {voiceSnap.talking && (
                <svg
                  viewBox="0 0 36 36"
                  className="pointer-events-none absolute -inset-1 h-[calc(100%+8px)] w-[calc(100%+8px)]"
                  fill="none"
                >
                  <path
                    d="M18 3 A15 15 0 0 1 18 33"
                    stroke="#38bdf8"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                  <path
                    d="M18 33 A15 15 0 0 1 18 3"
                    stroke="#ef4444"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                </svg>
              )}
              {/* Subtle pulsing blue ring when a nearby friend is talking */}
              {!voiceSnap.talking && voiceSnap.remoteSpeakingIds.length > 0 && (
                <span className="pointer-events-none absolute -inset-0.5 rounded-full border-2 border-sky-400 animate-pulse" />
              )}
              <Mic className="h-[19px] w-[19px] sm:h-[21px] sm:w-[21px]" strokeWidth={2.2} />
            </button>
          )}
        </div>
      </div>
      )}

      {/* =========================================================================
          TOP-RIGHT UTILITY ICONS (Avatar | Settings | Camera | Phone — NO CHAT)
          On foot: ONLY the small phone icon stays visible!
         ========================================================================= */}
      <div className="pointer-events-auto fixed top-[max(env(safe-area-inset-top),6px)] right-[max(env(safe-area-inset-right),10px)] z-20 flex flex-col items-end gap-1.5 sm:gap-2">
        {/* Row 1: Character/Avatar | Settings Gear | Camera View */}
        {!isOnFoot && (
        <div className="flex items-center gap-2.5 sm:gap-3.5">
          {isDriving && (
          <>
          <button
            type="button"
            aria-label="Driver avatar status"
            onClick={() => showNotice(`${stats.vehicleLabel} · Driver Active`)}
            className={`flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center text-white/90 transition-transform active:scale-90 hover:text-white ${iconBtnShadow}`}
          >
            <svg viewBox="0 0 26 26" className="h-5 w-5" fill="none">
              <circle cx="13" cy="12.5" r="9" stroke="currentColor" strokeWidth="1.7" />
              <circle cx="10.2" cy="10.8" r="1.1" fill="currentColor" />
              <circle cx="15.8" cy="10.8" r="1.1" fill="currentColor" />
              <path d="M9.7 14.7C10.8 16.2 15.2 16.2 16.3 14.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <rect x="4.5" y="18.2" width="4.2" height="3.2" rx="0.8" stroke="currentColor" strokeWidth="1.3" fill="rgba(15,23,42,0.45)" />
            </svg>
          </button>

          <button
            type="button"
            aria-label="Drive settings"
            onClick={() => setHudModal((m) => (m === 'settings' ? null : 'settings'))}
            className={`flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center text-white/90 transition-transform active:scale-90 hover:text-white ${iconBtnShadow}`}
          >
            <svg viewBox="0 0 26 26" className="h-5 w-5" fill="none">
              <circle cx="13" cy="13" r="3.4" stroke="currentColor" strokeWidth="1.8" />
              <path
                d="M11.6 3.5H14.4L15 6.1C15.7 6.3 16.4 6.6 17 7L19.3 5.5L21.3 7.5L19.8 9.8C20.2 10.4 20.5 11.1 20.7 11.8L23.3 12.4V15.2L20.7 15.8C20.5 16.5 20.2 17.2 19.8 17.8L21.3 20.1L19.3 22.1L17 20.6C16.4 21 15.7 21.3 15 21.5L14.4 24.1H11.6L11 21.5C10.3 21.3 9.6 21 9 20.6L6.7 22.1L4.7 20.1L6.2 17.8C5.8 17.2 5.5 16.5 5.3 15.8L2.7 15.2V12.4L5.3 11.8C5.5 11.1 5.8 10.4 6.2 9.8L4.7 7.5L6.7 5.5L9 7C9.6 6.6 10.3 6.3 11 6.1L11.6 3.5Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          </>
          )}

          <button
            type="button"
            aria-label="Switch camera view"
            onClick={() => {
              const next = (driveCameraIdx + 1) % 3;
              setDriveCameraIdx(next);
              onTouchChange({ driveCameraIdx: next });
              showNotice(next === 0 ? 'Chase Camera' : next === 1 ? 'Far Chase' : 'Driver POV');
            }}
            className={`flex h-6 w-7 sm:h-7 sm:w-7 items-center justify-center text-white/90 transition-transform active:scale-90 hover:text-white ${iconBtnShadow}`}
          >
            <svg viewBox="0 0 28 24" className="h-5 w-6" fill="none">
              <circle cx="8.5" cy="7.5" r="3.1" stroke="currentColor" strokeWidth="1.6" />
              <circle cx="15.5" cy="7.5" r="3.1" stroke="currentColor" strokeWidth="1.6" />
              <rect x="4.5" y="10.8" width="14.5" height="9.2" rx="2.2" stroke="currentColor" strokeWidth="1.7" />
              <path d="M19 13.2L24.5 10.8V19.6L19 17.2Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        )}

        {/* Row 2: Phone / Device Icon directly under camera */}
        <div className="flex items-center">
          <button
            type="button"
            aria-label="Player smartphone"
            onClick={() => {
              setPhonePeerId(null);
              setHudModal((m) => (m === 'phone' ? null : 'phone'));
            }}
            className={`relative flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center text-white/90 transition-transform active:scale-90 hover:text-white ${iconBtnShadow}`}
          >
            <svg viewBox="0 0 22 28" className="h-5 w-5" fill="none">
              <rect x="4.5" y="2.5" width="13" height="23" rx="2.4" stroke="currentColor" strokeWidth="1.8" />
              <line x1="9" y1="5.2" x2="13" y2="5.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="8.2" y1="22.5" x2="13.8" y2="22.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            {isOnlineInRoom && socialBadgeCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-rose-500 px-0.5 font-mono text-[8px] font-bold text-white border border-slate-950">
                {socialBadgeCount > 9 ? '9+' : socialBadgeCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Transient HUD notice pill */}
      {hudNotice && (
        <div className="pointer-events-none fixed top-[calc(max(env(safe-area-inset-top),8px)+86px)] left-1/2 -translate-x-1/2 rounded border border-white/25 bg-black/80 px-3 py-1 text-xs font-semibold tracking-wide text-white shadow">
          {hudNotice}
        </div>
      )}

      {/* Car: Parktronic Proximity Sensor Bars (when obstacle < 4.4m at low speed/reverse) */}
      {parktronicDist &&
        (parktronicDist.front < 4.5 || parktronicDist.rear < 4.5) &&
        !stats.freeCam && (
          <div className="pointer-events-none fixed bottom-28 left-1/2 -translate-x-1/2 flex items-center gap-3 rounded-xl border border-white/30 bg-black/75 px-3 py-1 text-white">
            {parktronicDist.front < 4.5 && (
              <span
                className={`font-mono text-[11px] font-extrabold ${
                  parktronicDist.front < 1.2
                    ? 'text-red-400 animate-pulse'
                    : parktronicDist.front < 2.4
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                }`}
              >
                FRONT {parktronicDist.front.toFixed(1)}m
              </span>
            )}
            {parktronicDist.rear < 4.5 && (
              <span
                className={`font-mono text-[11px] font-extrabold ${
                  parktronicDist.rear < 1.2
                    ? 'text-red-400 animate-pulse'
                    : parktronicDist.rear < 2.4
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                }`}
              >
                REAR {parktronicDist.rear.toFixed(1)}m
              </span>
            )}
          </div>
        )}

      {/* =========================================================================
          BOTTOM TRANSPARENT DRIVING HUD OVERLAY
         ========================================================================= */}
      {isDriving && !stats.freeCam && (
        <div className="pointer-events-none touch-none fixed inset-x-0 bottom-0 h-0">
          {/* ---------------------------------------------------------------------
              BOTTOM-LEFT: STEERING (WHEEL / ARROW / TILT) + SIGNALS + HEADLIGHTS
             --------------------------------------------------------------------- */}
          <div
            style={getWidgetStyle('steer')}
            onPointerDownCapture={(e) => startHudWidgetDrag('steer', e)}
            onPointerMoveCapture={moveHudWidgetDrag}
            onPointerUpCapture={endHudWidgetDrag}
            className={`pointer-events-auto absolute bottom-[max(calc(env(safe-area-inset-bottom)*0.45),6px)] left-[max(env(safe-area-inset-left),14px)] flex flex-col items-center shrink-0 ${
              editHudMode
                ? `cursor-move rounded-xl border-2 border-dashed p-1 ${
                    selectedHudWidget === 'steer' ? 'border-sky-400 bg-sky-500/15' : 'border-white/45'
                  }`
                : ''
            }`}
          >
            <div className="relative flex items-center justify-center">
              {/* Top-Left Turn Signal Arrow Button (<=) */}
              <button
                type="button"
                aria-label="Left turn signal"
                aria-pressed={leftSignal || hazardOn}
                onClick={handleToggleLeftSignal}
                className={`absolute -top-0.5 -left-1 sm:-top-1 sm:-left-1.5 z-10 flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full border transition-all active:scale-90 ${iconBtnShadow} ${
                  leftLampLit
                    ? 'border-amber-400 bg-amber-500/35 text-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.9)]'
                    : leftSignal
                      ? 'border-amber-400/75 bg-amber-500/15 text-amber-200'
                      : `border-white/65 ${circleFillClass} text-white/95 hover:border-white`
                }`}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4 sm:h-4.5 sm:w-4.5" fill="none">
                  <path
                    d="M11 6.5L5.2 12L11 17.5V14.2H18.5V9.8H11V6.5Z"
                    fill="currentColor"
                    fillOpacity={leftLampLit ? '0.95' : '0.35'}
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>

              {/* Top-Right Turn Signal Arrow Button (=>) */}
              <button
                type="button"
                aria-label="Right turn signal"
                aria-pressed={rightSignal || hazardOn}
                onClick={handleToggleRightSignal}
                className={`absolute -top-0.5 -right-1 sm:-top-1 sm:-right-1.5 z-10 flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full border transition-all active:scale-90 ${iconBtnShadow} ${
                  rightLampLit
                    ? 'border-amber-400 bg-amber-500/35 text-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.9)]'
                    : rightSignal
                      ? 'border-amber-400/75 bg-amber-500/15 text-amber-200'
                      : `border-white/65 ${circleFillClass} text-white/95 hover:border-white`
                }`}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4 sm:h-4.5 sm:w-4.5" fill="none">
                  <path
                    d="M13 6.5L18.8 12L13 17.5V14.2H5.5V9.8H13V6.5Z"
                    fill="currentColor"
                    fillOpacity={rightLampLit ? '0.95' : '0.35'}
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>

              {/* STEER MODE 1: ARROW BUTTONS */}
              {settings.interface.steerMode === 'arrow' && (
                <div className="flex h-[116px] w-[144px] sm:h-[132px] sm:w-[162px] items-center justify-center gap-3 px-1">
                  <button
                    type="button"
                    aria-label="Steer Left"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      engineRef.current?.unlockAudioOnGesture();
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {
                        // Ignore
                      }
                      setArrowSteerDir(-1);
                      steerValueRef.current = -1;
                      onTouchChange({ steer: -1 });
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      setArrowSteerDir(0);
                      steerValueRef.current = 0;
                      onTouchChange({ steer: 0 });
                    }}
                    onPointerCancel={() => {
                      setArrowSteerDir(0);
                      steerValueRef.current = 0;
                      onTouchChange({ steer: 0 });
                    }}
                    onLostPointerCapture={() => {
                      setArrowSteerDir(0);
                      steerValueRef.current = 0;
                      onTouchChange({ steer: 0 });
                    }}
                    className={`flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-full border-2 transition-all touch-none ${iconBtnShadow} ${
                      arrowSteerDir === -1
                        ? 'scale-95 border-sky-300 bg-sky-500/25 text-sky-200 shadow-[0_0_16px_rgba(56,189,248,0.85)]'
                        : `border-white/85 ${circleFillClass} text-white`
                    }`}
                  >
                    <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none">
                      <path
                        d="M15 5L8 12L15 19"
                        stroke="currentColor"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>

                  <button
                    type="button"
                    aria-label="Steer Right"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      engineRef.current?.unlockAudioOnGesture();
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {
                        // Ignore
                      }
                      setArrowSteerDir(1);
                      steerValueRef.current = 1;
                      onTouchChange({ steer: 1 });
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      setArrowSteerDir(0);
                      steerValueRef.current = 0;
                      onTouchChange({ steer: 0 });
                    }}
                    onPointerCancel={() => {
                      setArrowSteerDir(0);
                      steerValueRef.current = 0;
                      onTouchChange({ steer: 0 });
                    }}
                    onLostPointerCapture={() => {
                      setArrowSteerDir(0);
                      steerValueRef.current = 0;
                      onTouchChange({ steer: 0 });
                    }}
                    className={`flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-full border-2 transition-all touch-none ${iconBtnShadow} ${
                      arrowSteerDir === 1
                        ? 'scale-95 border-sky-300 bg-sky-500/25 text-sky-200 shadow-[0_0_16px_rgba(56,189,248,0.85)]'
                        : `border-white/85 ${circleFillClass} text-white`
                    }`}
                  >
                    <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none">
                      <path
                        d="M9 5L16 12L9 19"
                        stroke="currentColor"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                </div>
              )}

              {/* STEER MODE 2: TILT INDICATOR */}
              {settings.interface.steerMode === 'tilt' && (
                <div className="flex h-[116px] w-[144px] sm:h-[132px] sm:w-[162px] flex-col items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={requestTiltPermission}
                    className={`flex h-16 w-16 sm:h-20 sm:w-20 flex-col items-center justify-center rounded-full border-2 border-white/85 ${circleFillClass} text-white transition-transform active:scale-95 ${iconBtnShadow}`}
                    style={{ transform: `rotate(${tiltAngleDeg.toFixed(1)}deg)` }}
                  >
                    <span className="font-display text-[10px] font-black tracking-wider text-sky-300">
                      TILT
                    </span>
                    <span className="h-[2px] w-9 rounded-full bg-white/90 my-1" />
                    <span className="font-mono text-[9px] font-bold text-white/85">
                      {tiltSupported ? `${Math.round(tiltAngleDeg)}°` : 'TAP'}
                    </span>
                  </button>
                </div>
              )}

              {/* STEER MODE 3: CIRCULAR STEERING WHEEL */}
              {settings.interface.steerMode === 'wheel' && (
                <div
                  ref={wheelRef}
                  role="slider"
                  aria-label="Steering Wheel"
                  aria-valuemin={-100}
                  aria-valuemax={100}
                  onPointerDown={handleWheelPointerDown}
                  onPointerMove={handleWheelPointerMove}
                  onPointerUp={handleWheelPointerUp}
                  onPointerCancel={handleWheelPointerUp}
                  onLostPointerCapture={handleWheelPointerUp}
                  className="relative h-[120px] w-[120px] sm:h-[138px] sm:w-[138px] md:h-[164px] md:w-[164px] cursor-grab active:cursor-grabbing touch-none select-none"
                >
                <div
                  ref={wheelInnerRef}
                  className="h-full w-full will-change-transform flex items-center justify-center"
                >
                  <svg
                    viewBox="0 0 200 200"
                    className="h-full w-full pointer-events-none"
                    fill="none"
                  >
                    <defs>
                      <linearGradient id="hudWheelRim" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
                        <stop offset="50%" stopColor="rgba(160,168,180,0.14)" />
                        <stop offset="100%" stopColor="rgba(255,255,255,0.22)" />
                      </linearGradient>
                    </defs>

                    {/* Outer & inner rim circles */}
                    <circle
                      cx="100"
                      cy="100"
                      r="82"
                      stroke="url(#hudWheelRim)"
                      strokeWidth="16"
                    />
                    <circle
                      cx="100"
                      cy="100"
                      r="90"
                      stroke="rgba(241,245,249,0.9)"
                      strokeWidth="2.2"
                    />
                    <circle
                      cx="100"
                      cy="100"
                      r="74"
                      stroke="rgba(226,232,240,0.72)"
                      strokeWidth="1.7"
                    />

                    {/* Subtle 12-o'clock double alignment stripe & grip seam markings */}
                    <line x1="96" y1="10" x2="96" y2="26" stroke="rgba(255,255,255,0.85)" strokeWidth="1.6" />
                    <line x1="104" y1="10" x2="104" y2="26" stroke="rgba(255,255,255,0.85)" strokeWidth="1.6" />
                    {/* 2 & 10 o'clock grip seams */}
                    <line x1="34" y1="45" x2="46" y2="55" stroke="rgba(226,232,240,0.75)" strokeWidth="1.6" />
                    <line x1="166" y1="45" x2="154" y2="55" stroke="rgba(226,232,240,0.75)" strokeWidth="1.6" />
                    {/* 4 & 8 o'clock grip seams */}
                    <line x1="31" y1="149" x2="44" y2="139" stroke="rgba(226,232,240,0.75)" strokeWidth="1.6" />
                    <line x1="169" y1="149" x2="156" y2="139" stroke="rgba(226,232,240,0.75)" strokeWidth="1.6" />

                    {/* Left & Right horizontal spokes + multi-function thumb button pads */}
                    <path
                      d="M 27 83 C 44 83 60 85 72 88 L 72 112 C 58 115 43 116 26 113"
                      fill="rgba(24,28,36,0.28)"
                      stroke="rgba(241,245,249,0.88)"
                      strokeWidth="1.9"
                      strokeLinejoin="round"
                    />
                    <rect
                      x="36"
                      y="91"
                      width="11"
                      height="16"
                      rx="2.5"
                      stroke="rgba(226,232,240,0.8)"
                      strokeWidth="1.5"
                      fill="rgba(255,255,255,0.08)"
                    />
                    <rect
                      x="51"
                      y="91"
                      width="11"
                      height="16"
                      rx="2.5"
                      stroke="rgba(226,232,240,0.8)"
                      strokeWidth="1.5"
                      fill="rgba(255,255,255,0.08)"
                    />

                    <path
                      d="M 173 83 C 156 83 140 85 128 88 L 128 112 C 142 115 157 116 174 113"
                      fill="rgba(24,28,36,0.28)"
                      stroke="rgba(241,245,249,0.88)"
                      strokeWidth="1.9"
                      strokeLinejoin="round"
                    />
                    <rect
                      x="138"
                      y="91"
                      width="11"
                      height="16"
                      rx="2.5"
                      stroke="rgba(226,232,240,0.8)"
                      strokeWidth="1.5"
                      fill="rgba(255,255,255,0.08)"
                    />
                    <rect
                      x="153"
                      y="91"
                      width="11"
                      height="16"
                      rx="2.5"
                      stroke="rgba(226,232,240,0.8)"
                      strokeWidth="1.5"
                      fill="rgba(255,255,255,0.08)"
                    />

                    {/* Bottom V-Spoke */}
                    <path
                      d="M 80 123 L 86 172 M 120 123 L 114 172"
                      stroke="rgba(241,245,249,0.88)"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                    />
                    <path
                      d="M 89 127 L 93 166 L 107 166 L 111 127"
                      stroke="rgba(226,232,240,0.7)"
                      strokeWidth="1.5"
                      strokeLinejoin="round"
                    />

                    {/* Center Horn Hub & Emblem */}
                    <circle
                      cx="100"
                      cy="100"
                      r="31"
                      fill="rgba(24,28,36,0.34)"
                      stroke="rgba(248,250,252,0.92)"
                      strokeWidth="2.1"
                    />
                    <circle
                      cx="100"
                      cy="100"
                      r="20"
                      stroke="rgba(226,232,240,0.82)"
                      strokeWidth="1.6"
                    />
                    <circle
                      cx="100"
                      cy="100"
                      r="4.5"
                      stroke="rgba(241,245,249,0.9)"
                      strokeWidth="1.5"
                      fill="rgba(255,255,255,0.18)"
                    />
                    <path
                      d="M 83 96 L 96 98 M 117 96 L 104 98 M 100 105 L 100 119"
                      stroke="rgba(241,245,249,0.85)"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
              </div>
              )}

              {/* Bottom-Left Low Beam Headlight Button */}
              <button
                type="button"
                aria-label="Low beam headlights"
                aria-pressed={lowBeam}
                onClick={handleToggleLowBeam}
                className={`absolute -bottom-0.5 -left-1 sm:-bottom-1 sm:-left-1.5 z-10 flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full border transition-all active:scale-90 ${iconBtnShadow} ${
                  lowBeam
                    ? 'border-emerald-400 bg-emerald-500/25 text-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.8)]'
                    : `border-white/65 ${circleFillClass} text-white/95 hover:border-white`
                }`}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none">
                  <path
                    d="M12.5 7.5C15.8 7.5 17.5 9.3 17.5 12C17.5 14.7 15.8 16.5 12.5 16.5V7.5Z"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    fill="currentColor"
                    fillOpacity={lowBeam ? '0.35' : '0.1'}
                  />
                  <line x1="10" y1="8.8" x2="5.5" y2="10.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  <line x1="10" y1="12" x2="5.5" y2="13.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  <line x1="10" y1="15.2" x2="5.5" y2="16.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>

              {/* Bottom-Right High Beam Headlight Button */}
              <button
                type="button"
                aria-label="High beam headlights"
                aria-pressed={highBeam}
                onClick={handleToggleHighBeam}
                className={`absolute -bottom-0.5 -right-1 sm:-bottom-1 sm:-right-1.5 z-10 flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full border transition-all active:scale-90 ${iconBtnShadow} ${
                  highBeam
                    ? 'border-sky-400 bg-sky-500/25 text-sky-300 shadow-[0_0_12px_rgba(56,189,248,0.85)]'
                    : `border-white/65 ${circleFillClass} text-white/95 hover:border-white`
                }`}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none">
                  <path
                    d="M12.5 7.5C15.8 7.5 17.5 9.3 17.5 12C17.5 14.7 15.8 16.5 12.5 16.5V7.5Z"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    fill="currentColor"
                    fillOpacity={highBeam ? '0.35' : '0.1'}
                  />
                  <line x1="10" y1="8.8" x2="5.2" y2="8.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  <line x1="10" y1="12" x2="5.2" y2="12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  <line x1="10" y1="15.2" x2="5.2" y2="15.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            {/* Bottom Signal & Hazard Pill: Left Arrow | Hazard Triangle | Right Arrow */}
            <div className={`mt-1 flex h-6 sm:h-6.5 w-26 sm:w-30 items-center justify-between rounded-full border border-white/65 ${circleFillClass} px-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.45)]`}>
              <button
                type="button"
                aria-label="Signal Left"
                onClick={handleToggleLeftSignal}
                className={`flex h-5 flex-1 items-center justify-center rounded-l-full transition-colors ${
                  leftLampLit
                    ? 'text-amber-300 drop-shadow-[0_0_8px_rgba(251,191,36,0.95)]'
                    : leftSignal
                      ? 'text-amber-200/80'
                      : 'text-white/85 hover:text-white'
                }`}
              >
                <svg viewBox="0 0 20 18" className="h-3 w-3.5" fill="none">
                  <path
                    d="M13.5 3L5.5 9L13.5 15V3Z"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                    fill={leftLampLit ? 'currentColor' : 'none'}
                    fillOpacity="0.45"
                  />
                </svg>
              </button>

              <button
                type="button"
                aria-label="Hazard Lights"
                onClick={handleToggleHazard}
                className={`flex h-5 flex-1 items-center justify-center transition-colors ${
                  hazardLampLit
                    ? 'text-red-400 drop-shadow-[0_0_10px_rgba(248,113,113,0.95)]'
                    : hazardOn
                      ? 'text-red-300/80'
                      : 'text-white/85 hover:text-white'
                }`}
              >
                <svg viewBox="0 0 22 20" className="h-3.5 w-4" fill="none">
                  <path
                    d="M11 2.5L20 17.5H2L11 2.5Z"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                    fill={hazardLampLit ? 'currentColor' : 'none'}
                    fillOpacity="0.3"
                  />
                  <path d="M11 7.2L15.8 15H6.2L11 7.2Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                </svg>
              </button>

              <button
                type="button"
                aria-label="Signal Right"
                onClick={handleToggleRightSignal}
                className={`flex h-5 flex-1 items-center justify-center rounded-r-full transition-colors ${
                  rightLampLit
                    ? 'text-amber-300 drop-shadow-[0_0_8px_rgba(251,191,36,0.95)]'
                    : rightSignal
                      ? 'text-amber-200/80'
                      : 'text-white/85 hover:text-white'
                }`}
              >
                <svg viewBox="0 0 20 18" className="h-3 w-3.5" fill="none">
                  <path
                    d="M6.5 3L14.5 9L6.5 15V3Z"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                    fill={rightLampLit ? 'currentColor' : 'none'}
                    fillOpacity="0.45"
                  />
                </svg>
              </button>
            </div>
          </div>

          {/* ---------------------------------------------------------------------
              BOTTOM CENTER: INSTRUMENT CLUSTER, FUEL & CAR ACTIONS (decoupled from edges)
             --------------------------------------------------------------------- */}
          <div className="pointer-events-none absolute bottom-[max(calc(env(safe-area-inset-bottom)*0.45),6px)] max-[560px]:bottom-[156px] inset-x-0 flex items-end justify-center gap-2 md:gap-3">
          {/* ---------------------------------------------------------------------
              BOTTOM CENTER-LEFT: COMPACT TRANSPARENT INSTRUMENT CLUSTER & 4H
             --------------------------------------------------------------------- */}
          <div
            style={getWidgetStyle('cluster')}
            onPointerDownCapture={(e) => startHudWidgetDrag('cluster', e)}
            onPointerMoveCapture={moveHudWidgetDrag}
            onPointerUpCapture={endHudWidgetDrag}
            className={`pointer-events-auto flex items-end shrink-0 ${
              editHudMode
                ? `cursor-move rounded-xl border-2 border-dashed p-1 ${
                    selectedHudWidget === 'cluster' ? 'border-sky-400 bg-sky-500/15' : 'border-white/45'
                  }`
                : ''
            }`}
          >
            <div className="relative h-[66px] w-[120px] sm:h-[78px] sm:w-[140px] md:h-[96px] md:w-[172px]">
              <svg
                viewBox="0 0 280 156"
                className="h-full w-full"
                fill="none"
              >
                {/* Main Tachometer White/Silver Arc (0 .. 7.4) */}
                <path
                  d={describeArc(TACH_CX, TACH_CY, TACH_R, TACH_START_DEG, TACH_REDLINE_DEG)}
                  stroke="rgba(226,232,240,0.88)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                {/* Redline Arc (7.4 .. 9) */}
                <path
                  d={describeArc(TACH_CX, TACH_CY, TACH_R, TACH_REDLINE_DEG, TACH_END_DEG)}
                  stroke="#ef4444"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />

                {/* Ticks & Numerals 0..9 */}
                {TACH_TICKS.map((t) => (
                  <g key={t.key}>
                    <line
                      x1={t.x1}
                      y1={t.y1}
                      x2={t.x2}
                      y2={t.y2}
                      stroke={t.isRed ? '#ef4444' : 'rgba(241,245,249,0.9)'}
                      strokeWidth={t.isMajor ? '2.1' : '1.2'}
                      strokeLinecap="round"
                    />
                    {t.label !== null && (
                      <text
                        x={t.lx}
                        y={t.ly + 3.2}
                        textAnchor="middle"
                        fill={t.isRed ? '#f87171' : '#f8fafc'}
                        fontSize="10.5"
                        fontWeight="700"
                        fontFamily="system-ui, sans-serif"
                      >
                        {t.label}
                      </text>
                    )}
                  </g>
                ))}

                {/* Live Animated Needle (rotates cleanly around TACH_CX, TACH_CY) */}
                <g ref={needleRef} transform={`rotate(${TACH_START_DEG} ${TACH_CX} ${TACH_CY})`}>
                  <line
                    x1={TACH_CX}
                    y1={TACH_CY - 14}
                    x2={TACH_CX}
                    y2={TACH_CY - TACH_R + 7}
                    stroke="#ffffff"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                  />
                </g>

                {/* Center Circular Mode Badge (S / D / P / R / N) */}
                <circle
                  cx={TACH_CX}
                  cy={TACH_CY}
                  r="13.5"
                  fill="rgba(15,23,42,0.45)"
                  stroke="rgba(241,245,249,0.9)"
                  strokeWidth="1.9"
                />
                <circle
                  cx={TACH_CX}
                  cy={TACH_CY}
                  r="10.5"
                  stroke="rgba(203,213,225,0.45)"
                  strokeWidth="1"
                />
                <text
                  ref={centerGearBadgeRef}
                  x={TACH_CX}
                  y={TACH_CY + 4.5}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="12.5"
                  fontWeight="800"
                  fontFamily="system-ui, sans-serif"
                >
                  {displayGearBadge}
                </text>

                {/* Digital Speed Box [ 000 KPH/MPH ] */}
                <rect
                  x="52"
                  y="108"
                  width="60"
                  height="15"
                  rx="2.5"
                  fill="rgba(148,163,184,0.28)"
                  stroke="rgba(226,232,240,0.45)"
                  strokeWidth="0.9"
                />
                <text
                  ref={speedTextRef}
                  x="73"
                  y="119.5"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="11.5"
                  fontWeight="800"
                  letterSpacing="1.3"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  000
                </text>
                <text
                  x="100"
                  y="119"
                  textAnchor="middle"
                  fill="rgba(186,230,253,0.95)"
                  fontSize="6.5"
                  fontWeight="800"
                  fontFamily="system-ui, sans-serif"
                >
                  {settings.interface.speedUnit === 'mph' ? 'MPH' : 'KPH'}
                </text>

                {/* Live Bottom Fuel Micro Arc & Pump Glyph */}
                {(() => {
                  const fuelPct = Math.max(0, Math.min(100, stats.fuelLevel));
                  const fuelEndDeg = -75 + (fuelPct / 100) * 151;
                  const arcColor = stats.isRefueling
                    ? '#22c55e'
                    : fuelPct <= 18
                      ? '#ef4444'
                      : fuelPct <= 32
                        ? '#f59e0b'
                        : 'rgba(241,245,249,0.9)';
                  return (
                    <>
                      <path
                        d={describeArc(82, 144, 15.5, -75, 76)}
                        stroke="rgba(148,163,184,0.28)"
                        strokeWidth="1.8"
                        strokeDasharray="1.8 1.8"
                      />
                      <path
                        d={describeArc(82, 144, 15.5, -75, Math.max(-72, fuelEndDeg))}
                        stroke={arcColor}
                        strokeWidth="2.1"
                        strokeLinecap="round"
                      />
                      <path
                        d="M79 144V136.5H84.5V144M80.5 138.2H83"
                        stroke={fuelPct <= 18 ? '#ef4444' : stats.isRefueling ? '#4ade80' : 'rgba(241,245,249,0.88)'}
                        strokeWidth="1.2"
                        strokeLinecap="round"
                      />
                    </>
                  );
                })()}

                {/* Large Gear Indicator + Ladder Ticks */}
                <text
                  ref={gearTextRef}
                  x="133"
                  y="129"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="24"
                  fontWeight="800"
                  fontFamily="system-ui, sans-serif"
                >
                  {stats.gearLabel.startsWith('D') ? stats.gearLabel.slice(1) : stats.gearLabel}
                </text>
                <text
                  x="133"
                  y="143"
                  textAnchor="middle"
                  fill="rgba(203,213,225,0.75)"
                  fontSize="8.5"
                  fontWeight="700"
                  fontFamily="system-ui, sans-serif"
                >
                  {Math.round(stats.vehicleHealth)}%
                </text>
                {[0, 1, 2, 3, 4, 5, 6].map((tickIdx) => (
                  <line
                    key={tickIdx}
                    x1="150"
                    y1={108 + tickIdx * 4.5}
                    x2={tickIdx === 0 || tickIdx === 6 ? '157' : '155'}
                    y2={108 + tickIdx * 4.5}
                    stroke={tickIdx === 0 ? '#ef4444' : 'rgba(203,213,225,0.6)'}
                    strokeWidth="1.2"
                  />
                ))}

                {/* Transfer-Case Pattern Diagram (Upper Right of Tachometer) */}
                <g transform="translate(166, 12)">
                  <path
                    d="M 10 34 A 24 24 0 1 1 56 34"
                    stroke="rgba(226,232,240,0.7)"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                  <circle cx="33" cy="31" r="6.5" fill="rgba(226,232,240,0.85)" />
                  <path
                    d="M 24 27 C 21 30 22 35 26 37 M 42 35 C 45 32 44 27 40 25"
                    stroke="rgba(241,245,249,0.88)"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                  <text x="33" y="8" textAnchor="middle" fill="rgba(241,245,249,0.85)" fontSize="8" fontWeight="700">
                    H
                  </text>
                  <text x="4" y="37" textAnchor="middle" fill="rgba(241,245,249,0.85)" fontSize="7.5" fontWeight="700">
                    U
                  </text>
                  <text x="61" y="37" textAnchor="middle" fill="rgba(241,245,249,0.85)" fontSize="7.5" fontWeight="700">
                    H
                  </text>
                  <text x="33" y="54" textAnchor="middle" fill="rgba(203,213,225,0.75)" fontSize="7.5" fontWeight="700">
                    L
                  </text>
                  <rect x="44" y="42" width="11" height="5" rx="1.2" fill="rgba(203,213,225,0.55)" />
                  <rect x="44" y="50" width="11" height="5" rx="1.2" fill="rgba(203,213,225,0.55)" />
                </g>

                {/* Top-Down Vehicle Drivetrain & Turn Signal Status Diagram */}
                <g transform="translate(174, 82)">
                  {/* Outer Chassis Silhouette */}
                  <rect
                    x="10"
                    y="2"
                    width="34"
                    height="62"
                    rx="11"
                    fill="rgba(15,23,42,0.28)"
                    stroke="rgba(241,245,249,0.88)"
                    strokeWidth="1.9"
                  />
                  {/* Four Corner Wheels */}
                  <rect
                    x="5"
                    y="9"
                    width="6"
                    height="14"
                    rx="2"
                    fill="rgba(15,23,42,0.6)"
                    stroke={isFrontDriven ? '#ef4444' : 'rgba(226,232,240,0.85)'}
                    strokeWidth="1.5"
                  />
                  <rect
                    x="43"
                    y="9"
                    width="6"
                    height="14"
                    rx="2"
                    fill="rgba(15,23,42,0.6)"
                    stroke={isFrontDriven ? '#ef4444' : 'rgba(226,232,240,0.85)'}
                    strokeWidth="1.5"
                  />
                  <rect
                    x="5"
                    y="41"
                    width="6"
                    height="14"
                    rx="2"
                    fill="rgba(15,23,42,0.6)"
                    stroke={isRearDriven ? '#ef4444' : 'rgba(226,232,240,0.85)'}
                    strokeWidth="1.5"
                  />
                  <rect
                    x="43"
                    y="41"
                    width="6"
                    height="14"
                    rx="2"
                    fill="rgba(15,23,42,0.6)"
                    stroke={isRearDriven ? '#ef4444' : 'rgba(226,232,240,0.85)'}
                    strokeWidth="1.5"
                  />

                  {/* Front Axle + Differential */}
                  <line
                    x1="12"
                    y1="16"
                    x2="42"
                    y2="16"
                    stroke={isFrontDriven ? '#ef4444' : 'rgba(226,232,240,0.6)'}
                    strokeWidth="1.6"
                  />
                  <rect
                    x="23.5"
                    y="12"
                    width="7"
                    height="8"
                    rx="1.5"
                    fill={isFrontDriven ? 'rgba(239,68,68,0.45)' : 'rgba(255,255,255,0.12)'}
                    stroke={isFrontDriven ? '#ef4444' : 'rgba(226,232,240,0.7)'}
                    strokeWidth="1.2"
                  />

                  {/* Center Driveshaft + Transfer Case */}
                  <line
                    x1="27"
                    y1="20"
                    x2="27"
                    y2="44"
                    stroke={isCenterLocked || handbrakeOn ? '#ef4444' : 'rgba(226,232,240,0.45)'}
                    strokeWidth="1.6"
                  />
                  <rect
                    x="22.5"
                    y="27"
                    width="9"
                    height="10"
                    rx="1.5"
                    fill={isCenterLocked ? 'rgba(239,68,68,0.48)' : 'rgba(255,255,255,0.12)'}
                    stroke={isCenterLocked ? '#ef4444' : 'rgba(226,232,240,0.65)'}
                    strokeWidth="1.3"
                  />

                  {/* Rear Axle + Differential */}
                  <line
                    x1="12"
                    y1="48"
                    x2="42"
                    y2="48"
                    stroke={isRearDriven ? '#ef4444' : 'rgba(226,232,240,0.6)'}
                    strokeWidth="1.6"
                  />
                  <rect
                    x="23.5"
                    y="44"
                    width="7"
                    height="8"
                    rx="1.5"
                    fill={isRearDriven ? 'rgba(239,68,68,0.45)' : 'rgba(255,255,255,0.12)'}
                    stroke={isRearDriven ? '#ef4444' : 'rgba(226,232,240,0.7)'}
                    strokeWidth="1.2"
                  />

                  {/* Blinking Left / Right Amber Corner Dots on Car Status Diagram */}
                  {leftLampLit && (
                    <>
                      <circle cx="11" cy="5" r="2.2" fill="#fbbf24" />
                      <circle cx="11" cy="59" r="2.2" fill="#fbbf24" />
                    </>
                  )}
                  {rightLampLit && (
                    <>
                      <circle cx="43" cy="5" r="2.2" fill="#fbbf24" />
                      <circle cx="43" cy="59" r="2.2" fill="#fbbf24" />
                    </>
                  )}
                </g>
              </svg>

              {/* Interactive Drivetrain Selector Badge (RWD / FWD / AWD / 4L) */}
              <button
                type="button"
                aria-label={`Drivetrain mode ${drivetrainBadgeLabel}`}
                onClick={handleCycleDriveTrain}
                className={`absolute right-0 top-[27%] flex h-6 w-6 sm:h-7 sm:w-7 md:h-8 md:w-8 items-center justify-center rounded-full border border-white/75 ${circleFillClass} font-display text-[8px] sm:text-[9px] md:text-[10px] font-extrabold tracking-tight text-white shadow-[0_2px_6px_rgba(0,0,0,0.6)] transition-transform active:scale-90 hover:border-white ${iconBtnShadow}`}
              >
                {drivetrainBadgeLabel}
              </button>
            </div>

            {/* Compact CPM Fuel Pump Icon Button Beside Speedometer */}
            {(() => {
              const fuelPct = Math.round(Math.max(0, Math.min(100, stats.fuelLevel)));
              const canBayRefuel = stats.nearGasBay && (stats.speedKmh <= 3 || stats.isRefueling);
              const canCanisterRefuel = !stats.nearGasBay && !stats.gasParkHint && stats.fuelLevel <= 20 && stats.speedKmh <= 8;
              const isLowFuel = fuelPct <= 18;
              const showFuelStrip =
                Boolean(stats.fuelNotice) ||
                stats.isRefueling ||
                canBayRefuel ||
                Boolean(stats.gasParkHint) ||
                fuelCardOpen;

              return (
                <div className="relative ml-1 mb-1 flex flex-col items-start gap-1">
                  {showFuelStrip && (
                    <div className="pointer-events-auto absolute bottom-full left-0 mb-1.5 w-max max-w-[205px] rounded-lg border border-white/20 bg-slate-950/90 px-2 py-1 text-[9px] font-semibold tracking-wide text-slate-100 shadow-lg">
                      {stats.isRefueling ? (
                        <div className="flex items-center gap-1.5 text-emerald-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          <span>
                            PUMPING {stats.fuelLitersSession.toFixed(1)}L · ${stats.fuelCostSession}
                          </span>
                        </div>
                      ) : stats.fuelNotice ? (
                        <div className="text-amber-200">{stats.fuelNotice}</div>
                      ) : canBayRefuel ? (
                        <div className="text-emerald-300">
                          {stats.nearGasStationName ?? 'Gas Bay'} · Tap to Buy Fuel
                        </div>
                      ) : stats.gasParkHint ? (
                        <div className="text-amber-300">{stats.gasParkHint}</div>
                      ) : (
                        <div className="flex flex-col gap-0.5">
                          <span className="text-slate-200">
                            {stats.nearGasStationName ?? 'Gas Station'} · {stats.nearestGasStationDistM}m
                          </span>
                          {canCanisterRefuel && (
                            <button
                              type="button"
                              onClick={() => engineRef.current?.buyEmergencyFuel()}
                              className="mt-0.5 rounded bg-amber-500/90 px-1.5 py-0.5 text-[8px] font-extrabold text-slate-950 active:scale-95"
                            >
                              BUY CAN (+30% FUEL)
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    aria-label={
                      stats.isRefueling
                        ? 'Stop refueling'
                        : canBayRefuel
                          ? 'Buy fuel at gas pump'
                          : canCanisterRefuel
                            ? 'Buy emergency fuel canister'
                            : 'Check fuel & nearest gas station'
                    }
                    onClick={() => {
                      if (stats.isRefueling || canBayRefuel || canCanisterRefuel) {
                        engineRef.current?.toggleRefuel();
                        setFuelCardOpen(true);
                      } else {
                        setFuelCardOpen((prev) => !prev);
                      }
                    }}
                    className={`flex h-[34px] w-[40px] sm:h-[38px] sm:w-[42px] md:h-[40px] md:w-[46px] flex-col items-center justify-center rounded-xl border px-1 shadow-[0_2px_8px_rgba(0,0,0,0.65)] transition-colors active:scale-90 ${
                      stats.isRefueling
                        ? 'border-emerald-400 bg-emerald-600/85 text-white'
                        : canBayRefuel
                          ? 'border-emerald-300 bg-emerald-500/85 text-slate-950'
                          : isLowFuel
                            ? 'border-red-400 bg-red-600/80 text-white'
                            : 'border-white/25 bg-slate-950/75 text-slate-100 hover:border-white/60'
                    }`}
                  >
                    <Fuel className="h-3.5 w-3.5 sm:h-4 sm:w-4 stroke-[2.2]" />
                    <span className="mt-0.5 font-mono text-[8px] sm:text-[9px] font-extrabold leading-none tabular-nums">
                      {stats.isRefueling ? 'STOP' : canBayRefuel ? 'BUY' : `${fuelPct}%`}
                    </span>
                  </button>
                </div>
              );
            })()}

            {/* Compact Car Wash Button & Real-Time Dirt Indicator */}
            {(() => {
              const dirtPct = Math.round(Math.max(0, Math.min(100, stats.dirtLevel ?? 0)));
              const isWashing = Boolean(stats.isWashing);
              const nearWash = Boolean(stats.nearCarWash);
              const canWash = Boolean(stats.carWashCanStart);
              const washPct = Math.round((stats.carWashProgress ?? 0) * 100);
              if (!isWashing && !nearWash && dirtPct < 20) return null;
              return (
                <div className="relative ml-1 mb-1 flex flex-col items-start gap-1">
                  {isWashing && (
                    <div className="pointer-events-none absolute bottom-full left-0 mb-1.5 w-max rounded-lg border border-sky-400/50 bg-slate-950/92 px-2 py-1 text-[9px] font-bold tracking-wide text-sky-200 shadow-lg">
                      Doors Locked · Washing {washPct}%
                    </div>
                  )}
                  <button
                    type="button"
                    data-testid="hud-car-wash-btn"
                    aria-label={isWashing ? `Washing car ${washPct}%` : nearWash ? 'Start car wash' : `Car dirt ${dirtPct}%`}
                    onClick={() => {
                      if (!isWashing && (nearWash || canWash)) {
                        engineRef.current?.triggerCarWash();
                      }
                    }}
                    className={`flex h-[34px] w-[44px] sm:h-[38px] sm:w-[48px] md:h-[40px] md:w-[50px] flex-col items-center justify-center rounded-xl border px-1 shadow-[0_2px_8px_rgba(0,0,0,0.65)] transition-colors active:scale-90 ${
                      isWashing
                        ? 'border-cyan-300 bg-sky-600/90 text-white animate-pulse'
                        : nearWash
                          ? 'border-cyan-300 bg-cyan-500/90 text-slate-950'
                          : 'border-amber-400/60 bg-amber-950/80 text-amber-200'
                    }`}
                  >
                    <Droplets className="h-3.5 w-3.5 sm:h-4 sm:w-4 stroke-[2.2]" />
                    <span className="mt-0.5 font-mono text-[8px] sm:text-[9px] font-extrabold leading-none tabular-nums">
                      {isWashing ? `${washPct}%` : nearWash ? 'WASH' : `${dirtPct}%`}
                    </span>
                  </button>
                </div>
              );
            })()}
          </div>

          {/* ---------------------------------------------------------------------
              BOTTOM CENTER-RIGHT: PROFILE | IGNITION KEY | HORN | DOOR LOCK
             --------------------------------------------------------------------- */}
          <div
            style={getWidgetStyle('actions')}
            onPointerDownCapture={(e) => startHudWidgetDrag('actions', e)}
            onPointerMoveCapture={moveHudWidgetDrag}
            onPointerUpCapture={endHudWidgetDrag}
            className={`pointer-events-auto relative flex flex-col items-center gap-1.5 pb-1 shrink-0 ${
              editHudMode
                ? `cursor-move rounded-xl border-2 border-dashed px-2 py-1 ${
                    selectedHudWidget === 'actions' ? 'border-sky-400 bg-sky-500/15' : 'border-white/45'
                  }`
                : ''
            }`}
          >
            {/* Dynamic Auto-Detected Car Feature Buttons (strictly read from this car's GLB & real specs) */}
            {stats.capabilities && (
              stats.capabilities.hasOpeningHood ||
              stats.capabilities.hasOpeningTrunk ||
              stats.capabilities.hasActiveAeroWing ||
              stats.capabilities.hasConvertibleRoof ||
              stats.capabilities.hasFlyingWings ||
              stats.capabilities.hasSiren ||
              stats.capabilities.hasValvedExhaust ||
              stats.capabilities.hasOnePedalEv ||
              stats.capabilities.hasVtecBoost
            ) && (
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 flex w-max max-w-[180px] md:max-w-[230px] flex-wrap items-center justify-center gap-1">
                {stats.capabilities.hasOpeningHood && (
                  <button
                    type="button"
                    aria-label="Toggle hood"
                    aria-pressed={hoodOpen}
                    onClick={() => {
                      const next = !hoodOpen;
                      setHoodOpen(next);
                      onTouchChange({ hoodOpen: next });
                      showNotice(next ? 'Hood Opened' : 'Hood Closed');
                    }}
                    className={`rounded-md border px-1.5 py-0.5 font-display text-[9px] font-extrabold uppercase tracking-wider transition-all active:scale-90 ${
                      hoodOpen
                        ? 'border-emerald-300 bg-emerald-500/35 text-emerald-100 shadow-[0_0_10px_rgba(52,211,153,0.7)]'
                        : 'border-white/45 bg-black/45 text-white/90 hover:border-white'
                    }`}
                  >
                    HOOD
                  </button>
                )}
                {stats.capabilities.hasOpeningTrunk && (
                  <button
                    type="button"
                    aria-label="Toggle trunk"
                    aria-pressed={bootOpen}
                    onClick={() => {
                      const next = !bootOpen;
                      setBootOpen(next);
                      onTouchChange({ bootOpen: next });
                      showNotice(next ? 'Trunk Opened' : 'Trunk Closed');
                    }}
                    className={`rounded-md border px-1.5 py-0.5 font-display text-[9px] font-extrabold uppercase tracking-wider transition-all active:scale-90 ${
                      bootOpen
                        ? 'border-sky-300 bg-sky-500/35 text-sky-100 shadow-[0_0_10px_rgba(56,189,248,0.7)]'
                        : 'border-white/45 bg-black/45 text-white/90 hover:border-white'
                    }`}
                  >
                    TRUNK
                  </button>
                )}
                {stats.capabilities.hasActiveAeroWing && (
                  <button
                    type="button"
                    aria-label="Toggle active rear wing"
                    aria-pressed={aeroWingDeployed}
                    onClick={() => {
                      const next = !aeroWingDeployed;
                      setAeroWingDeployed(next);
                      onTouchChange({ aeroWingDeployed: next });
                      showNotice(next ? 'Aero Wing Deployed' : 'Aero Wing Stowed');
                    }}
                    className={`rounded-md border px-1.5 py-0.5 font-display text-[9px] font-extrabold uppercase tracking-wider transition-all active:scale-90 ${
                      aeroWingDeployed
                        ? 'border-cyan-300 bg-cyan-500/35 text-cyan-100 shadow-[0_0_10px_rgba(34,211,238,0.7)]'
                        : 'border-white/45 bg-black/45 text-white/90 hover:border-white'
                    }`}
                  >
                    WING
                  </button>
                )}
                {stats.capabilities.hasConvertibleRoof && (
                  <button
                    type="button"
                    aria-label="Toggle convertible roof"
                    aria-pressed={roofOpen}
                    onClick={() => {
                      const next = !roofOpen;
                      setRoofOpen(next);
                      onTouchChange({ roofOpen: next });
                      showNotice(next ? 'Roof Opened' : 'Roof Closed');
                    }}
                    className={`rounded-md border px-1.5 py-0.5 font-display text-[9px] font-extrabold uppercase tracking-wider transition-all active:scale-90 ${
                      roofOpen
                        ? 'border-sky-300 bg-sky-500/35 text-sky-100 shadow-[0_0_10px_rgba(56,189,248,0.7)]'
                        : 'border-white/45 bg-black/45 text-white/90 hover:border-white'
                    }`}
                  >
                    ROOF
                  </button>
                )}
                {stats.capabilities.hasFlyingWings && (
                  <button
                    type="button"
                    aria-label="Toggle fly mode"
                    aria-pressed={flyMode}
                    onClick={() => {
                      const next = !flyMode;
                      setFlyMode(next);
                      onTouchChange({ flyMode: next });
                      showNotice(next ? 'Flight Mode Active' : 'Landing Mode');
                    }}
                    className={`rounded-md border px-1.5 py-0.5 font-display text-[9px] font-extrabold uppercase tracking-wider transition-all active:scale-90 ${
                      flyMode
                        ? 'border-indigo-300 bg-indigo-500/45 text-white shadow-[0_0_12px_rgba(129,140,248,0.85)]'
                        : 'border-indigo-300/60 bg-black/45 text-indigo-200 hover:border-indigo-300'
                    }`}
                  >
                    FLY
                  </button>
                )}
                {stats.capabilities.hasSiren && (
                  <button
                    type="button"
                    aria-label="Toggle siren"
                    aria-pressed={sirenOn}
                    onClick={() => {
                      const next = !sirenOn;
                      setSirenOn(next);
                      onTouchChange({ sirenOn: next });
                      showNotice(next ? 'Siren ON' : 'Siren OFF');
                    }}
                    className={`rounded-md border px-1.5 py-0.5 font-display text-[9px] font-extrabold uppercase tracking-wider transition-colors active:scale-90 ${
                      sirenOn
                        ? 'border-red-300 bg-red-500/45 text-white shadow-[0_0_12px_rgba(248,113,113,0.9)]'
                        : 'border-red-300/60 bg-black/45 text-red-200 hover:border-red-300'
                    }`}
                  >
                    SIREN
                  </button>
                )}
                {stats.capabilities.hasValvedExhaust && (
                  <button
                    type="button"
                    aria-label="Toggle valved exhaust"
                    aria-pressed={exhaustValveOpen}
                    onClick={() => {
                      const next = !exhaustValveOpen;
                      setExhaustValveOpen(next);
                      onTouchChange({ exhaustValveOpen: next });
                      showNotice(next ? 'Exhaust Valve Open' : 'Exhaust Valve Quiet');
                    }}
                    className={`rounded-md border px-1.5 py-0.5 font-display text-[9px] font-extrabold uppercase tracking-wider transition-all active:scale-90 ${
                      exhaustValveOpen
                        ? 'border-orange-300 bg-orange-500/40 text-orange-100 shadow-[0_0_10px_rgba(251,146,60,0.8)]'
                        : 'border-white/45 bg-black/45 text-white/90 hover:border-white'
                    }`}
                  >
                    VALVE
                  </button>
                )}
                {stats.capabilities.hasOnePedalEv && (
                  <button
                    type="button"
                    aria-label="Toggle one-pedal EV regen"
                    aria-pressed={onePedalEv}
                    onClick={() => {
                      const next = !onePedalEv;
                      setOnePedalEv(next);
                      onTouchChange({ onePedalEv: next });
                      showNotice(next ? 'One-Pedal Regen ON' : 'One-Pedal Regen OFF');
                    }}
                    className={`rounded-md border px-1.5 py-0.5 font-display text-[9px] font-extrabold uppercase tracking-wider transition-all active:scale-90 ${
                      onePedalEv
                        ? 'border-emerald-300 bg-emerald-500/40 text-emerald-100 shadow-[0_0_10px_rgba(52,211,153,0.8)]'
                        : 'border-white/45 bg-black/45 text-white/90 hover:border-white'
                    }`}
                  >
                    REGEN
                  </button>
                )}
                {stats.capabilities.hasVtecBoost && (
                  <button
                    type="button"
                    aria-label="Toggle +R VTEC mode"
                    aria-pressed={vtecBoost}
                    onClick={() => {
                      const next = !vtecBoost;
                      setVtecBoost(next);
                      onTouchChange({ vtecBoost: next, sportMode: next ? true : sportActive });
                      showNotice(next ? '+R VTEC Mode ON' : '+R VTEC Mode OFF');
                    }}
                    className={`rounded-md border px-1.5 py-0.5 font-display text-[9px] font-extrabold uppercase tracking-wider transition-all active:scale-90 ${
                      vtecBoost
                        ? 'border-red-300 bg-red-600/45 text-white shadow-[0_0_10px_rgba(239,68,68,0.85)]'
                        : 'border-white/45 bg-black/45 text-white/90 hover:border-white'
                    }`}
                  >
                    +R
                  </button>
                )}
              </div>
            )}

            <div className="flex items-end gap-2 md:gap-2.5">
            {/* Real Driver Exit Icon — slot stays reserved so Key/Horn/Lock never shift sideways */}
            <button
              type="button"
              aria-label="Exit car"
              aria-hidden={!isCarStopped}
              tabIndex={isCarStopped ? 0 : -1}
              disabled={!isCarStopped}
              onClick={() => engineRef.current?.enterOrExitVehicle()}
              className={`flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center transition-opacity active:scale-90 text-white/95 hover:text-sky-200 ${iconBtnShadow} ${
                isCarStopped ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
              }`}
            >
              <svg viewBox="0 0 26 28" className="h-5.5 w-5.5 sm:h-6 sm:w-6" fill="none">
                <circle cx="13" cy="8.5" r="4.6" stroke="currentColor" strokeWidth="2.1" />
                <path
                  d="M4.5 24.5C4.5 19.6 8.3 16.5 13 16.5C17.7 16.5 21.5 19.6 21.5 24.5H4.5Z"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            {/* Ignition Key Toggle (Start / Stop Engine) */}
            <button
              type="button"
              aria-label={stats.engineState === 'running' ? 'Turn off ignition' : 'Start engine with key'}
              aria-pressed={stats.engineState !== 'off'}
              onClick={onToggleIgnition}
              className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-colors active:scale-90 ${iconBtnShadow} ${
                stats.engineState === 'running'
                  ? 'text-emerald-300 drop-shadow-[0_0_12px_rgba(52,211,153,0.95)]'
                  : stats.engineState === 'cranking'
                    ? 'text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.95)]'
                    : 'text-white/90 hover:text-white'
              }`}
            >
              <svg viewBox="0 0 28 28" className="h-6 w-6 sm:h-6.5 sm:w-6.5" fill="none">
                <path
                  d="M17.2 4.5C20.5 4.5 23.2 7.2 23.2 10.5C23.2 13.8 20.5 16.5 17.2 16.5C15.9 16.5 14.7 16.1 13.8 15.4L6.8 22.4H4V19.6L11.2 12.4C10.9 11.8 10.8 11.2 10.8 10.5C10.8 7.2 13.7 4.5 17.2 4.5Z"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <circle cx="18.2" cy="9.5" r="1.8" stroke="currentColor" strokeWidth="1.6" />
                <path d="M8.5 20.7L10 22.2M10.8 18.4L12.3 19.9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
            </button>

            {/* Car Horn Button (Hold to honk — never mutes engine!) */}
            <button
              type="button"
              aria-label="Car horn"
              aria-pressed={hornActive}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                engineRef.current?.unlockAudioOnGesture();
                handleToggleHorn(true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                handleToggleHorn(false);
              }}
              onPointerCancel={() => handleToggleHorn(false)}
              onLostPointerCapture={() => handleToggleHorn(false)}
              className={`flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center transition-all touch-none active:scale-90 ${iconBtnShadow} ${
                hornActive
                  ? 'text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.95)]'
                  : 'text-white/90 hover:text-white'
              }`}
            >
              <svg viewBox="0 0 28 26" className="h-5.5 w-5.5 sm:h-6 sm:w-6 pointer-events-none" fill="none">
                <path
                  d="M4.5 11.5H9.5L17.5 6.2V19.8L9.5 14.5H4.5V11.5Z"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  fill="currentColor"
                  fillOpacity={hornActive ? '0.45' : '0.16'}
                />
                <path d="M5.5 14.5V18C5.5 19.2 6.5 20 7.7 20H9.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <path
                  d="M20.5 9.6C21.8 11.2 21.8 14.8 20.5 16.4"
                  stroke="currentColor"
                  strokeWidth={hornActive ? '2.2' : '1.7'}
                  strokeLinecap="round"
                />
                {hornActive && (
                  <path d="M23.2 7.2C25 9.8 25 16.2 23.2 18.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                )}
              </svg>
            </button>

            {/* Door Lock Toggle (Slightly raised right of Sound) */}
            <div className="mb-3.5 sm:mb-4">
              <button
                type="button"
                aria-label={doorsLocked ? 'Unlock doors' : 'Lock doors'}
                aria-pressed={doorsLocked}
                onClick={handleToggleLock}
                className={`flex h-5.5 w-5.5 sm:h-6.5 sm:w-6.5 items-center justify-center transition-all active:scale-90 ${iconBtnShadow} ${
                  doorsLocked
                    ? 'text-amber-300 drop-shadow-[0_0_10px_rgba(251,191,36,0.9)]'
                    : 'text-white/90 hover:text-white'
                }`}
              >
                <svg viewBox="0 0 24 26" className="h-5 w-5" fill="none">
                  {doorsLocked ? (
                    <path
                      d="M7.5 11.5V8.2C7.5 5.6 9.5 3.6 12 3.6C14.5 3.6 16.5 5.6 16.5 8.2V11.5"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  ) : (
                    <path
                      d="M7.5 11.5V8C7.5 5.4 9.5 3.4 12 3.4C14.1 3.4 15.8 4.8 16.3 6.7"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  )}
                  <rect
                    x="5.2"
                    y="11.5"
                    width="13.6"
                    height="10.8"
                    rx="2.2"
                    stroke="currentColor"
                    strokeWidth="2"
                    fill="currentColor"
                    fillOpacity={doorsLocked ? '0.25' : '0.08'}
                  />
                  <circle cx="12" cy="16.9" r="1.4" fill="currentColor" />
                </svg>
              </button>
            </div>

            {/* Speedometer-Style Hydraulic Bounce Dial (ONLY on BMW X6 M Competition / bounce-capable SUVs) */}
            {stats.capabilities?.hasBounceSuspension && (
              <div className="mb-1 sm:mb-1.5">
                <button
                  type="button"
                  data-testid="hud-bounce-dial-btn"
                  aria-label="Toggle bouncing suspension"
                  aria-pressed={bounceMode}
                  onClick={() => {
                    const next = !bounceMode;
                    setBounceMode(next);
                    onTouchChange({ bounceMode: next });
                    showNotice(next ? 'Bounce Mode ON' : 'Bounce Mode OFF');
                  }}
                  className={`relative flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-[1.75px] backdrop-blur-sm transition-all active:scale-90 ${
                    bounceMode
                      ? 'border-amber-300 bg-amber-500/30 text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.85)]'
                      : 'border-white/55 bg-black/50 text-white/90 hover:border-amber-300/80 hover:text-amber-100'
                  }`}
                >
                  <svg
                    viewBox="0 0 36 36"
                    className={`h-7 w-7 sm:h-8 sm:w-8 ${bounceMode ? 'animate-bounce' : ''}`}
                    fill="none"
                  >
                    {/* Speedometer dial outer arc & tick marks */}
                    <path
                      d="M7.5 25.5 A13 13 0 1 1 28.5 25.5"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      opacity="0.88"
                    />
                    <path
                      d="M9.5 23.2 A10 10 0 1 1 26.5 23.2"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeDasharray="1.8 2.8"
                      strokeLinecap="round"
                      opacity="0.65"
                    />
                    {/* Active coil/shock arrows moving up & down */}
                    <path
                      d="M18 10.5V22.5M14.2 14L18 10.2L21.8 14M14.2 19L18 22.8L21.8 19"
                      stroke={bounceMode ? '#fde047' : 'currentColor'}
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {/* Ground wheel baseline */}
                    <path
                      d="M11 28H25"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      opacity="0.85"
                    />
                  </svg>
                </button>
              </div>
            )}
            </div>
          </div>
          </div>

          {/* ---------------------------------------------------------------------
              BOTTOM-RIGHT: CLUTCH (IF ANALOG CLUTCH), HANDBRAKE, BRAKE, GAS & SHIFTER
             --------------------------------------------------------------------- */}
          <div className="pointer-events-auto absolute bottom-[max(calc(env(safe-area-inset-bottom)*0.45),6px)] right-[max(env(safe-area-inset-right),12px)] flex flex-col items-end gap-1.5 sm:gap-2 shrink-0">
            {/* Gesture-Based Gear Shifter anchored strictly on the RIGHT side above pedals */}
            <div
              style={getWidgetStyle('shifter')}
              onPointerDownCapture={(e) => startHudWidgetDrag('shifter', e)}
              onPointerMoveCapture={moveHudWidgetDrag}
              onPointerUpCapture={endHudWidgetDrag}
              className={`flex justify-end ${
                editHudMode
                  ? `cursor-move rounded-xl border-2 border-dashed p-1.5 ${
                      selectedHudWidget === 'shifter'
                        ? 'border-sky-400 bg-sky-500/15'
                        : 'border-white/45'
                    }`
                  : ''
              }`}
            >
              <GearShifterWidget
                automatic={settings.car.automatic}
                gear={gear}
                manualGear={Math.min(manualGear, activeMaxGears)}
                maxGears={activeMaxGears}
                darkButtons={darkButtons}
                onSelectGear={handleSelectShifterGear}
              />
            </div>

            {/* Pedals Row (Clutch when enabled + Handbrake + Brake + Accelerator) */}
            <div
              style={getWidgetStyle('pedals')}
              onPointerDownCapture={(e) => startHudWidgetDrag('pedals', e)}
              onPointerMoveCapture={moveHudWidgetDrag}
              onPointerUpCapture={endHudWidgetDrag}
              className={`flex items-end gap-1.5 sm:gap-2.5 ${
                editHudMode
                  ? `cursor-move rounded-xl border-2 border-dashed p-1 ${
                      selectedHudWidget === 'pedals'
                        ? 'border-sky-400 bg-sky-500/15'
                        : 'border-white/45'
                    }`
                  : ''
              }`}
            >
              {/* Optional Analog Clutch Pedal (when ANALOG CLUTCH enabled) */}
              {settings.interface.analogClutch && (
                <button
                  type="button"
                  aria-label="Analog clutch pedal"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    engineRef.current?.unlockAudioOnGesture();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // Ignore
                    }
                    clutchPointerIdRef.current = e.pointerId;
                    const lvl = computeAnalogLevel(e.clientY, e.currentTarget, true);
                    setClutchLevel(lvl);
                    onTouchChange({ clutch: lvl });
                  }}
                  onPointerMove={(e) => {
                    if (clutchPointerIdRef.current !== e.pointerId) return;
                    e.stopPropagation();
                    const lvl = computeAnalogLevel(e.clientY, e.currentTarget, true);
                    setClutchLevel(lvl);
                    onTouchChange({ clutch: lvl });
                  }}
                  onPointerUp={(e) => {
                    if (clutchPointerIdRef.current !== e.pointerId) return;
                    e.stopPropagation();
                    clutchPointerIdRef.current = null;
                    setClutchLevel(0);
                    onTouchChange({ clutch: 0 });
                  }}
                  onPointerCancel={(e) => {
                    if (clutchPointerIdRef.current !== e.pointerId) return;
                    clutchPointerIdRef.current = null;
                    setClutchLevel(0);
                    onTouchChange({ clutch: 0 });
                  }}
                  onLostPointerCapture={(e) => {
                    if (clutchPointerIdRef.current !== e.pointerId) return;
                    clutchPointerIdRef.current = null;
                    setClutchLevel(0);
                    onTouchChange({ clutch: 0 });
                  }}
                  className={`relative flex h-11 w-8 sm:h-12 sm:w-9 md:h-14 md:w-10 items-end justify-center overflow-hidden rounded-lg border-2 font-display text-xs font-black transition-transform touch-none ${iconBtnShadow} ${
                    clutchLevel > 0.05
                      ? 'scale-95 border-amber-300 text-amber-200'
                      : `border-white/85 ${circleFillClass} text-white`
                  }`}
                >
                  {clutchLevel > 0.02 && (
                    <div
                      className="pointer-events-none absolute inset-x-0 bottom-0 bg-amber-400/35"
                      style={{ height: `${Math.round(clutchLevel * 100)}%` }}
                    />
                  )}
                  <span className="relative z-10 pb-1">C</span>
                </button>
              )}

              {/* Handbrake Lever + Brake Pedal */}
              <div className="flex flex-col items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  aria-label="Handbrake and parking lever"
                  aria-pressed={handbrakeOn}
                  onClick={handleToggleHandbrake}
                  className={`flex h-5.5 w-5.5 sm:h-6.5 sm:w-6.5 items-center justify-center transition-all active:scale-90 ${iconBtnShadow} ${
                    handbrakeOn
                      ? 'text-red-400 drop-shadow-[0_0_10px_rgba(248,113,113,0.95)]'
                      : 'text-white/95 hover:text-white'
                  }`}
                >
                  <svg viewBox="0 0 28 28" className="h-5.5 w-5.5" fill="none">
                    <path
                      d="M7 22H17.5L15.8 17.5H8.8L7 22Z"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                      fill="currentColor"
                      fillOpacity="0.25"
                    />
                    <path
                      d="M12.8 17.5L21 7.2C21.6 6.4 22.8 6.4 23.5 7.1L24.5 8.1C25.2 8.8 25.1 10 24.4 10.6L15.2 18.2"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinejoin="round"
                    />
                    <circle cx="12.2" cy="19.8" r="1.2" fill="currentColor" />
                  </svg>
                </button>

                {/* Wide Horizontal Brake Pedal Outline (supports Analog Brake slide) */}
                <button
                  type="button"
                  aria-label="Brake pedal"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    engineRef.current?.unlockAudioOnGesture();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // Ignore
                    }
                    brakePointerIdRef.current = e.pointerId;
                    const lvl = computeAnalogLevel(
                      e.clientY,
                      e.currentTarget,
                      settings.interface.analogBrake,
                    );
                    setBrakeLevel(lvl);
                    onTouchChange({ brake: true, brakePressure: lvl });
                  }}
                  onPointerMove={(e) => {
                    if (
                      brakePointerIdRef.current !== e.pointerId ||
                      !settings.interface.analogBrake
                    ) {
                      return;
                    }
                    e.stopPropagation();
                    const lvl = computeAnalogLevel(e.clientY, e.currentTarget, true);
                    setBrakeLevel(lvl);
                    onTouchChange({ brake: true, brakePressure: lvl });
                  }}
                  onPointerUp={(e) => {
                    if (brakePointerIdRef.current !== e.pointerId) return;
                    e.stopPropagation();
                    brakePointerIdRef.current = null;
                    setBrakeLevel(0);
                    onTouchChange({ brake: false, brakePressure: 0 });
                  }}
                  onPointerCancel={(e) => {
                    if (brakePointerIdRef.current !== e.pointerId) return;
                    brakePointerIdRef.current = null;
                    setBrakeLevel(0);
                    onTouchChange({ brake: false, brakePressure: 0 });
                  }}
                  onLostPointerCapture={(e) => {
                    if (brakePointerIdRef.current !== e.pointerId) return;
                    brakePointerIdRef.current = null;
                    setBrakeLevel(0);
                    onTouchChange({ brake: false, brakePressure: 0 });
                  }}
                  className={`relative flex h-8 w-[46px] sm:h-9 sm:w-[58px] md:h-12 md:w-[74px] items-center justify-center overflow-hidden transition-transform touch-none ${iconBtnShadow} ${
                    brakeLevel > 0.05
                      ? 'scale-95 text-red-400 drop-shadow-[0_0_14px_rgba(248,113,113,0.85)]'
                      : 'text-white/95 hover:text-white'
                  }`}
                >
                  <svg viewBox="0 0 96 58" className="h-full w-full pointer-events-none" fill="none">
                    <path
                      d="M10 10C10 6.7 12.7 4 16 4H80C83.3 4 86 6.7 86 10L82 46C81.6 49.8 78.4 53 74.5 53H21.5C17.6 53 14.4 49.8 14 46L10 10Z"
                      fill={
                        brakeLevel > 0.05
                          ? `rgba(239,68,68,${(0.15 + brakeLevel * 0.3).toFixed(2)})`
                          : darkButtons
                            ? 'rgba(0,0,0,0.45)'
                            : 'transparent'
                      }
                      stroke="currentColor"
                      strokeWidth="4.2"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M18 12H78L75 45H21L18 12Z"
                      stroke="currentColor"
                      strokeOpacity="0.45"
                      strokeWidth="1.4"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              </div>

              {/* Tall Contoured Gas / Accelerator Pedal Outline (supports Analog Accelerator slide) */}
              <button
                type="button"
                aria-label="Accelerator pedal"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore
                  }
                  throttlePointerIdRef.current = e.pointerId;
                  engineRef.current?.unlockAudioOnGesture();
                  if (stats.engineState === 'off') {
                    showNotice('Tap KEY icon to start engine');
                  } else if (gear === 'P' || gear === 'N') {
                    showNotice(
                      settings.car.automatic
                        ? 'Drag shifter to D to drive'
                        : 'Drag into gear 1–6 or R',
                    );
                  }
                  const lvl = computeAnalogLevel(
                    e.clientY,
                    e.currentTarget,
                    settings.interface.analogAccelerator,
                  );
                  setThrottleLevel(lvl);
                  onTouchChange({ throttle: lvl });
                }}
                onPointerMove={(e) => {
                  if (
                    throttlePointerIdRef.current !== e.pointerId ||
                    !settings.interface.analogAccelerator
                  ) {
                    return;
                  }
                  e.stopPropagation();
                  const lvl = computeAnalogLevel(e.clientY, e.currentTarget, true);
                  setThrottleLevel(lvl);
                  onTouchChange({ throttle: lvl });
                }}
                onPointerUp={(e) => {
                  if (throttlePointerIdRef.current !== e.pointerId) return;
                  e.stopPropagation();
                  throttlePointerIdRef.current = null;
                  setThrottleLevel(0);
                  onTouchChange({ throttle: 0 });
                }}
                onPointerCancel={(e) => {
                  if (throttlePointerIdRef.current !== e.pointerId) return;
                  throttlePointerIdRef.current = null;
                  setThrottleLevel(0);
                  onTouchChange({ throttle: 0 });
                }}
                onLostPointerCapture={(e) => {
                  if (throttlePointerIdRef.current !== e.pointerId) return;
                  throttlePointerIdRef.current = null;
                  setThrottleLevel(0);
                  onTouchChange({ throttle: 0 });
                }}
                className={`relative flex h-[64px] w-[34px] sm:h-[78px] sm:w-[42px] md:h-[96px] md:w-[50px] items-center justify-center transition-transform touch-none ${iconBtnShadow} ${
                  throttleLevel > 0.05
                    ? 'scale-95 text-emerald-300 drop-shadow-[0_0_14px_rgba(52,211,153,0.85)]'
                    : 'text-white/95 hover:text-white'
                }`}
              >
                <svg viewBox="0 0 64 114" className="h-full w-full pointer-events-none" fill="none">
                  <path
                    d="M21 6C21 4 22.8 3 25 3H51C55.4 3 59 6.6 59 11V103C59 107.4 55.4 111 51 111H13C8.6 111 5 107.4 5 103V44C5 40 7.2 35.5 11.5 31.8C16.2 27.6 19.5 23.5 20.5 18L21 6Z"
                    fill={
                      throttleLevel > 0.05
                        ? `rgba(52,211,153,${(0.14 + throttleLevel * 0.28).toFixed(2)})`
                        : darkButtons
                          ? 'rgba(0,0,0,0.45)'
                          : 'transparent'
                    }
                    stroke="currentColor"
                    strokeWidth="4.2"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M27 11H51V102H13V45C13 42 15 39 19 35.5C23.8 31.5 26.5 26 27 19V11Z"
                    stroke="currentColor"
                    strokeOpacity="0.4"
                    strokeWidth="1.4"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Free Cam Return Bar */}
      {stats.freeCam && (
        <div className="pointer-events-auto fixed bottom-4 right-4 pb-safe flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleFreeCam}
            className="flex items-center gap-1.5 rounded-full border border-sky-400 bg-sky-500 px-4 py-2 font-display text-xs font-bold uppercase tracking-wide text-slate-950 shadow-lg"
          >
            <Camera className="h-4 w-4" />
            <span>Driver View</span>
          </button>
          <button
            type="button"
            onClick={onReturnToGarage}
            className="flex items-center gap-1.5 rounded-full border border-white/25 bg-black/75 px-4 py-2 font-display text-xs font-bold uppercase tracking-wide text-white shadow-lg"
          >
            <Wrench className="h-4 w-4 text-amber-400" />
            <span>Garage</span>
          </button>
        </div>
      )}

      {/* Full In-Game 4-Tab Settings Overlay (Top-Right Gear Button) */}
      {hudModal === 'settings' && (
        <InGameSettingsModal
          settings={settings}
          onResume={() => setHudModal(null)}
          onReturnToMenu={() => {
            setHudModal(null);
            onReturnToGarage();
          }}
          onOpenEditHud={() => {
            setHudModal(null);
            setEditHudMode(true);
          }}
        />
      )}

      {/* Online Real-Time Players List & Compact Right-Side Smartphone */}
      {isOnlineInRoom && (hudModal === 'players' || hudModal === 'phone') && (
        <OnlinePlayersPhoneOverlay
          mode={hudModal}
          onlineSnap={onlineSnap}
          socialSnap={socialSnap}
          initialPeerId={phonePeerId}
          onClose={() => {
            setHudModal(null);
            setPhonePeerId(null);
          }}
          onOpenPhone={(peerId) => {
            setPhonePeerId(peerId);
            setHudModal('phone');
          }}
          onOpenPlayersList={() => {
            setHudModal('players');
          }}
          onOpenSessionMenu={() => {
            setHudModal('menu');
          }}
          onTeleportToFriend={(friendId) => {
            onTeleportToFriend?.(friendId);
          }}
          onShowNotice={showNotice}
        />
      )}

      {/* Session Menu / Offline Smartphone Modal */}
      {(hudModal === 'menu' || (!isOnlineInRoom && hudModal === 'phone')) && (
        <div
          className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setHudModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-white/20 bg-slate-900/95 p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-display text-base font-extrabold uppercase tracking-wider">
                {hudModal === 'phone' ? 'Player Smartphone' : 'Session Menu'}
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setHudModal(null)}
                className="flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 text-sm">
              <div className="rounded border border-white/10 bg-white/5 px-3 py-2">
                <p className="text-[11px] uppercase tracking-wider text-slate-400">Current Vehicle</p>
                <p className="font-display font-bold text-white">{stats.vehicleLabel}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Hull Health: {stats.vehicleHealth}% · Drivetrain: {driveTrain}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  engineRef.current?.unflipVehicle();
                  setHudModal(null);
                  showNotice('Car Back on Road');
                }}
                className="flex w-full items-center justify-between rounded border border-sky-400/45 bg-sky-500/20 px-3 py-2.5 text-sky-100 transition-colors hover:bg-sky-500/30 active:scale-[0.98]"
              >
                <span className="font-bold">Stand Car on Road</span>
                <span className="font-display text-[11px] font-black uppercase text-sky-300">
                  Reset
                </span>
              </button>

              {hudModal === 'phone' && (
                <button
                  type="button"
                  onPointerDown={() => handleToggleHorn(true)}
                  onPointerUp={() => handleToggleHorn(false)}
                  onPointerCancel={() => handleToggleHorn(false)}
                  onPointerLeave={() => handleToggleHorn(false)}
                  className={`flex w-full items-center justify-between rounded border px-3 py-2.5 transition-colors ${
                    hornActive
                      ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                      : 'border-white/15 bg-white/5 hover:bg-white/10'
                  }`}
                >
                  <span>Hold for Car Horn</span>
                  <span className="font-display text-xs font-bold uppercase text-amber-300">
                    {hornActive ? 'Beep!' : 'Horn'}
                  </span>
                </button>
              )}

              {stats.vehicleHealth < 100 && (
                <button
                  type="button"
                  onClick={() => {
                    onRepairVehicle();
                    showNotice('Vehicle Fully Repaired');
                  }}
                  className="flex w-full items-center justify-between rounded border border-amber-400/30 bg-amber-500/15 px-3 py-2 text-amber-200 hover:bg-amber-500/25"
                >
                  <span className="flex items-center gap-2">
                    <Wrench className="h-4 w-4" />
                    Repair Bodywork
                  </span>
                  <span className="font-bold">100% Fix</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleToggleSoundAudio}
                className="flex w-full items-center justify-between rounded border border-white/15 bg-white/5 px-3 py-2.5 hover:bg-white/10"
              >
                <span className="flex items-center gap-2">
                  {!audioMuted ? (
                    <Volume2 className="h-4 w-4 text-sky-400" />
                  ) : (
                    <VolumeX className="h-4 w-4 text-slate-400" />
                  )}
                  Car Engine Audio
                </span>
                <span className="font-display text-xs font-bold uppercase text-sky-300">
                  {!audioMuted ? 'On' : 'Muted'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onToggleFreeCam();
                  setHudModal(null);
                }}
                className="flex w-full items-center justify-between rounded border border-white/15 bg-white/5 px-3 py-2.5 hover:bg-white/10"
              >
                <span className="flex items-center gap-2">
                  <Camera className="h-4 w-4 text-emerald-400" />
                  {stats.freeCam ? 'Return to Controls' : 'Free Orbit Camera'}
                </span>
                <RotateCcw className="h-3.5 w-3.5 text-slate-300" />
              </button>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setHudModal(null)}
                  className="flex items-center justify-center gap-1.5 rounded bg-sky-600 py-2 font-display text-xs font-bold uppercase tracking-wide text-white hover:bg-sky-500"
                >
                  <Play className="h-3.5 w-3.5" />
                  Resume
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHudModal(null);
                    onReturnToGarage();
                  }}
                  className="flex items-center justify-center gap-1.5 rounded border border-amber-400/40 bg-amber-500/20 py-2 font-display text-xs font-bold uppercase tracking-wide text-amber-200 hover:bg-amber-500/30"
                >
                  <Wrench className="h-3.5 w-3.5" />
                  Garage
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <ReusableLoadingOverlay visible={raceLoading} label="Loading race mode" />
    </div>
  );
};
