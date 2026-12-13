import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Car,
  ChevronDown,
  ChevronUp,
  Footprints,
  List,
  Lock,
  LockOpen,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Smartphone,
  Smile,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import type { OpenWorldEngine, WorldStats } from '../world/OpenWorldEngine';
import type { TouchControlInput } from '../world/openWorldActors';
import {
  vehicleHornAudio,
  type DriveTrainMode,
  type GearMode,
  type VehicleCapabilities,
} from '../world/vehicleCapabilities';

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
}

const GEAR_ORDER: readonly GearMode[] = ['P', 'R', 'N', 'D'];
const DRIVE_TRAIN_MODES: readonly DriveTrainMode[] = ['2H', '4H', '4L', 'AWD'];

export const TouchDriveHud: React.FC<TouchDriveHudProps> = ({
  engineRef,
  stats,
  capabilities,
  onTouchChange,
  onToggleIgnition,
  onRepairVehicle,
  onToggleFreeCam,
  onToggleVoices,
  onReturnToGarage,
}) => {
  // Lighting & Signals
  const [lowBeam, setLowBeam] = useState(false);
  const [highBeam, setHighBeam] = useState(false);
  const [leftSignal, setLeftSignal] = useState(false);
  const [rightSignal, setRightSignal] = useState(false);
  const [hazardOn, setHazardOn] = useState(false);
  const [blinkPhase, setBlinkPhase] = useState(false);
  const [hornActive, setHornActive] = useState(false);

  // Transmission & Driving
  const [gear, setGear] = useState<GearMode>('P');
  const [sportActive, setSportActive] = useState(true);
  const [gearRailOpen, setGearRailOpen] = useState(false);
  const [driveTrain, setDriveTrain] = useState<DriveTrainMode>('4H');
  const [handbrakeOn, setHandbrakeOn] = useState(false);
  const [cruiseControl, setCruiseControl] = useState(false);
  const [driftAssist, setDriftAssist] = useState(false);
  const [raceMode, setRaceMode] = useState(false);
  const [driveCameraIdx, setDriveCameraIdx] = useState(0);

  // Special Features
  const [doorsOpen, setDoorsOpen] = useState(false);
  const [doorsLocked, setDoorsLocked] = useState(false);

  // Modals & Notices
  const [hudModal, setHudModal] = useState<'menu' | 'settings' | 'pause' | 'phone' | null>(null);
  const [hudNotice, setHudNotice] = useState<string | null>(null);
  const [throttlePressed, setThrottlePressed] = useState(false);
  const [brakePressed, setBrakePressed] = useState(false);

  // Steering Wheel drag & spring tracking
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const wheelInnerRef = useRef<HTMLDivElement | null>(null);
  const steerPointerIdRef = useRef<number | null>(null);
  const steerStartXRef = useRef(0);
  const steerStartValRef = useRef(0);
  const steerValueRef = useRef(0);

  // Direct DOM refs for 60fps gauge updates (0ms frame lag, no React re-renders)
  const needleRef = useRef<SVGLineElement | null>(null);
  const speedTextRef = useRef<HTMLSpanElement | null>(null);
  const gearTextRef = useRef<HTMLSpanElement | null>(null);
  const centerGearBadgeRef = useRef<SVGTextElement | null>(null);
  const keySteerRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false });

  const showNotice = (text: string) => {
    setHudNotice(text);
  };

  useEffect(() => {
    if (!hudNotice) return;
    const id = window.setTimeout(() => setHudNotice(null), 2000);
    return () => window.clearTimeout(id);
  }, [hudNotice]);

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

  // Keyboard steer listeners for A/D/Arrows
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') keySteerRef.current.left = true;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keySteerRef.current.right = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') keySteerRef.current.left = false;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keySteerRef.current.right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // 60fps Loop: Smooth spring return for steering wheel + Live Tachometer needle & speed
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      // Spring steering return when touch released
      if (steerPointerIdRef.current === null && Math.abs(steerValueRef.current) > 0.002) {
        steerValueRef.current *= Math.exp(-9.5 * dt);
        if (Math.abs(steerValueRef.current) < 0.004) {
          steerValueRef.current = 0;
        }
        onTouchChange({ steer: steerValueRef.current });
      }

      // Visual steering wheel rotation (-1..+1 mapped to -145deg .. +145deg)
      const keyDelta =
        (keySteerRef.current.right ? 1 : 0) - (keySteerRef.current.left ? 1 : 0);
      const visualSteer = Math.max(-1, Math.min(1, steerValueRef.current + keyDelta * 0.75));
      if (wheelInnerRef.current) {
        wheelInnerRef.current.style.transform = `rotate(${(visualSteer * 145).toFixed(1)}deg)`;
      }

      // Update Analog Tachometer needle & Digital Speedometer display
      const telemetry = engineRef.current?.getDriveTelemetry();
      if (telemetry) {
        const rpmNorm = Math.max(0, Math.min(1, telemetry.rpm / 8500));
        // Dial sweeps from -215° (0 RPM) to +15° (8500 RPM)
        const angleDeg = -215 + rpmNorm * 230;
        if (needleRef.current) {
          needleRef.current.setAttribute('transform', `rotate(${angleDeg.toFixed(1)} 90 90)`);
        }
        if (speedTextRef.current) {
          const spd = Math.round(telemetry.speedKmh);
          speedTextRef.current.textContent = String(spd).padStart(3, '0');
        }
        if (gearTextRef.current) {
          gearTextRef.current.textContent = telemetry.gearLabel;
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [engineRef, onTouchChange]);

  // Steering Wheel drag handlers
  const handleWheelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    steerPointerIdRef.current = e.pointerId;
    steerStartXRef.current = e.clientX;
    steerStartValRef.current = steerValueRef.current;
  };

  const handleWheelPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (steerPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    const el = wheelRef.current;
    const width = el ? el.getBoundingClientRect().width : 150;
    const sensitivity = Math.max(50, width * 0.42);
    const next = Math.max(
      -1,
      Math.min(1, steerStartValRef.current + (e.clientX - steerStartXRef.current) / sensitivity),
    );
    steerValueRef.current = next;
    onTouchChange({ steer: next });
  };

  const handleWheelPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (steerPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    steerPointerIdRef.current = null;
  };

  // Gear Shift handler
  const handleSelectGear = (target: GearMode) => {
    setGear(target);
    setGearRailOpen(false);
    onTouchChange({
      gear: target,
      handbrake: target === 'P' ? true : handbrakeOn,
    });
    showNotice(`Gear: ${target}`);
  };

  const handleToggleSportMode = () => {
    const next = !sportActive;
    setSportActive(next);
    onTouchChange({ sportMode: next });
    showNotice(next ? 'Sport Mode Active (S)' : 'Drive Mode (D)');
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
    const curIdx = DRIVE_TRAIN_MODES.indexOf(driveTrain);
    const next = DRIVE_TRAIN_MODES[(curIdx + 1) % DRIVE_TRAIN_MODES.length];
    setDriveTrain(next);
    showNotice(`Drivetrain: ${next}`);
  };

  const handleToggleDoors = () => {
    const next = !doorsOpen;
    setDoorsOpen(next);
    onTouchChange({ doorsOpen: next });
    showNotice(next ? 'Doors Opened' : 'Doors Closed');
  };

  const handleToggleLock = () => {
    const next = !doorsLocked;
    setDoorsLocked(next);
    showNotice(next ? 'Vehicle Locked' : 'Vehicle Unlocked');
  };

  const leftLampLit = (leftSignal || hazardOn) && blinkPhase;
  const rightLampLit = (rightSignal || hazardOn) && blinkPhase;
  const hazardLampLit = hazardOn && blinkPhase;

  // Active gear label to display on floating (S) button
  const displayGearBadge = sportActive && gear === 'D' ? 'S' : gear;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden font-sans">
      {/* =========================================================================
          TOP-LEFT ICONS (Beside Radar Minimap): 3 Rows exactly per screenshot
         ========================================================================= */}
      <div className="pointer-events-auto fixed top-3 left-[122px] sm:top-4 sm:left-[144px] pt-safe flex flex-col gap-2.5 sm:gap-3">
        {/* Row 1: Lane Assist | Crossed Checkered Flags | List Menu */}
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            aria-label="Lane assist"
            title="Lane Assist"
            onClick={() => {
              const next = !cruiseControl;
              setCruiseControl(next);
              onTouchChange({ cruiseControl: next });
              showNotice(next ? 'Lane Assist On' : 'Lane Assist Off');
            }}
            className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${
              cruiseControl ? 'text-sky-300 drop-shadow-[0_0_8px_rgba(56,189,248,0.7)]' : 'text-white/85 hover:text-white'
            }`}
          >
            {/* Exact Road Lane Icon with center dashed line */}
            <svg viewBox="0 0 32 32" className="h-full w-full" fill="none">
              <path d="M6 27L11 5M26 27L21 5" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
              <path d="M16 6V11M16 14V19M16 22V27" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
            </svg>
          </button>

          <button
            type="button"
            aria-label="Race mode"
            title="Race Mode"
            onClick={() => {
              const next = !raceMode;
              setRaceMode(next);
              showNotice(next ? 'Race Timing Ready' : 'Free Roam');
            }}
            className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${
              raceMode ? 'text-amber-300 drop-shadow-[0_0_8px_rgba(245,158,11,0.7)]' : 'text-white/85 hover:text-white'
            }`}
          >
            {/* Crossed Checkered Flags Icon */}
            <svg viewBox="0 0 32 32" className="h-full w-full" fill="currentColor">
              <path d="M6 26L14 8M26 26L18 8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
              {/* Left Flag */}
              <path d="M13.5 9L6 11V18L14 15.5Z" fill="currentColor" fillOpacity="0.85" />
              <path d="M6 11H9.5V14.5H6ZM9.5 14.5H13.5V18H9.5Z" fill="#000000" />
              {/* Right Flag */}
              <path d="M18.5 9L26 11V18L18 15.5Z" fill="currentColor" fillOpacity="0.85" />
              <path d="M18.5 11H22V14.5H18.5ZM22 14.5H26V18H22Z" fill="#000000" />
            </svg>
          </button>

          <button
            type="button"
            aria-label="Session menu"
            title="Menu"
            onClick={() => setHudModal((m) => (m === 'menu' ? null : 'menu'))}
            className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center text-white/85 transition-transform active:scale-90 hover:text-white"
          >
            {/* 3 Bullet Dots & Bars List Menu */}
            <svg viewBox="0 0 32 32" className="h-full w-full" fill="currentColor">
              <circle cx="7" cy="8" r="2.2" />
              <rect x="13" y="6.6" width="14" height="2.8" rx="1.4" />
              <circle cx="7" cy="16" r="2.2" />
              <rect x="13" y="14.6" width="14" height="2.8" rx="1.4" />
              <circle cx="7" cy="24" r="2.2" />
              <rect x="13" y="22.6" width="14" height="2.8" rx="1.4" />
            </svg>
          </button>
        </div>

        {/* Row 2: Low Beam Light | Drift Assist Road */}
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            aria-label="Low beam headlight"
            title="Low Beams"
            onClick={handleToggleLowBeam}
            className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${
              lowBeam ? 'text-emerald-300 drop-shadow-[0_0_8px_rgba(52,211,153,0.7)]' : 'text-white/85 hover:text-white'
            }`}
          >
            {/* Headlamp with angled light beams */}
            <svg viewBox="0 0 32 32" className="h-full w-full" fill="currentColor">
              <path d="M14 6C8 6 5 10 5 16C5 22 8 26 14 26V6Z" />
              <rect x="17" y="8" width="10" height="2.6" rx="1.3" transform="rotate(18 17 8)" />
              <rect x="17" y="15" width="10" height="2.6" rx="1.3" transform="rotate(18 17 15)" />
              <rect x="17" y="22" width="10" height="2.6" rx="1.3" transform="rotate(18 17 22)" />
            </svg>
          </button>

          <button
            type="button"
            aria-label="Drift assist"
            title="Drift Assist"
            onClick={() => {
              const next = !driftAssist;
              setDriftAssist(next);
              showNotice(next ? 'Drift Assist On' : 'Traction Control On');
            }}
            className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${
              driftAssist ? 'text-amber-300 drop-shadow-[0_0_8px_rgba(245,158,11,0.7)]' : 'text-white/85 hover:text-white'
            }`}
          >
            {/* Road with converging inward arrows */}
            <svg viewBox="0 0 32 32" className="h-full w-full" fill="none">
              <path d="M5 26L11 6M27 26L21 6" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
              <path d="M16 8V12M16 15V19M16 22V26" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M6 13L10.5 16L6 19Z" fill="currentColor" />
              <path d="M26 13L21.5 16L26 19Z" fill="currentColor" />
            </svg>
          </button>
        </div>

        {/* Row 3: Cruise Dial / Speedometer icon */}
        <div className="flex items-center">
          <button
            type="button"
            aria-label="Cruise control dial"
            title="Cruise Speed"
            onClick={() => {
              const next = !cruiseControl;
              setCruiseControl(next);
              onTouchChange({ cruiseControl: next });
            }}
            className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${
              cruiseControl ? 'text-sky-300 drop-shadow-[0_0_8px_rgba(56,189,248,0.7)]' : 'text-white/85 hover:text-white'
            }`}
          >
            {/* Speed dial with needle and ticks */}
            <svg viewBox="0 0 32 32" className="h-full w-full" fill="none">
              <circle cx="16" cy="16" r="11" stroke="currentColor" strokeWidth="2.2" />
              <path d="M16 16L10 10" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
              <circle cx="16" cy="16" r="2.2" fill="currentColor" />
              {/* Peripheral Speed Ticks */}
              <line x1="16" y1="7" x2="16" y2="9" stroke="currentColor" strokeWidth="1.8" />
              <line x1="22.5" y1="9.5" x2="21" y2="11" stroke="currentColor" strokeWidth="1.8" />
              <line x1="25" y1="16" x2="23" y2="16" stroke="currentColor" strokeWidth="1.8" />
              <line x1="22.5" y1="22.5" x2="21" y2="21" stroke="currentColor" strokeWidth="1.8" />
              <line x1="16" y1="25" x2="16" y2="23" stroke="currentColor" strokeWidth="1.8" />
              <line x1="9.5" y1="22.5" x2="11" y2="21" stroke="currentColor" strokeWidth="1.8" />
              <line x1="7" y1="16" x2="9" y2="16" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </button>
        </div>
      </div>

      {/* =========================================================================
          TOP-RIGHT CONTROLS: Emoji | Settings | Camera | Phone | Chat bubble
         ========================================================================= */}
      <div className="pointer-events-auto fixed top-3 right-3 sm:top-4 sm:right-4 pt-safe flex flex-col items-end gap-2.5 sm:gap-3">
        {/* Row 1: Emoji Face | Settings Gear | Camera */}
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            aria-label="Emotes and reactions"
            onClick={() => showNotice('Emoji Reactions Ready')}
            className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center text-white/85 transition-transform active:scale-90 hover:text-white"
          >
            {/* Exact smiling face speech bubble */}
            <svg viewBox="0 0 32 32" className="h-full w-full" fill="none">
              <circle cx="16" cy="14" r="10.5" stroke="currentColor" strokeWidth="2.2" />
              <circle cx="12" cy="12" r="1.4" fill="currentColor" />
              <circle cx="20" cy="12" r="1.4" fill="currentColor" />
              <path d="M11.5 16C12.5 18.5 19.5 18.5 20.5 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <path d="M22 21L26 25V20" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
            </svg>
          </button>

          <button
            type="button"
            aria-label="Drive settings"
            onClick={() => setHudModal((m) => (m === 'settings' ? null : 'settings'))}
            className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center text-white/85 transition-transform active:scale-90 hover:text-white"
          >
            {/* Clean 6-tooth gear */}
            <svg viewBox="0 0 32 32" className="h-full w-full" fill="none">
              <path
                d="M16 11C13.2 11 11 13.2 11 16C11 18.8 13.2 21 16 21C18.8 21 21 18.8 21 16C21 13.2 18.8 11 16 11Z"
                stroke="currentColor"
                strokeWidth="2.2"
              />
              <path
                d="M14.5 4H17.5L18.2 7.5L20.8 8.6L23.8 6.5L26 8.7L23.9 11.7L25 14.3L28.5 15V18L25 18.7L23.9 21.3L26 24.3L23.8 26.5L20.8 24.4L18.2 25.5L17.5 29H14.5L13.8 25.5L11.2 24.4L8.2 26.5L6 24.3L8.1 21.3L7 18.7L3.5 18V15L7 14.3L8.1 11.7L6 8.7L8.2 6.5L11.2 8.6L13.8 7.5L14.5 4Z"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <button
            type="button"
            aria-label="Switch camera view"
            onClick={() => {
              const next = (driveCameraIdx + 1) % 3;
              setDriveCameraIdx(next);
              onTouchChange({ driveCameraIdx: next });
              showNotice(next === 0 ? 'Chase Camera' : next === 1 ? 'Far Chase' : 'Driver POV');
            }}
            className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center text-white/85 transition-transform active:scale-90 hover:text-white"
          >
            {/* Video camera icon with dual top reels */}
            <svg viewBox="0 0 32 32" className="h-full w-full" fill="none">
              <rect x="5" y="11" width="16" height="13" rx="3" stroke="currentColor" strokeWidth="2.2" />
              <path d="M21 15L27 11V24L21 20V15Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
              <circle cx="9" cy="8" r="3.2" stroke="currentColor" strokeWidth="2" />
              <circle cx="16" cy="8" r="3.2" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        </div>

        {/* Row 2: Smartphone Icon */}
        <div className="flex items-center">
          <button
            type="button"
            aria-label="Smartphone"
            onClick={() => setHudModal((m) => (m === 'phone' ? null : 'phone'))}
            className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center text-white/85 transition-transform active:scale-90 hover:text-white"
          >
            {/* Vertical phone outline with home button */}
            <svg viewBox="0 0 32 32" className="h-full w-full" fill="none">
              <rect x="9" y="4" width="14" height="24" rx="3.5" stroke="currentColor" strokeWidth="2.2" />
              <line x1="13" y1="7" x2="19" y2="7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              <circle cx="16" cy="24" r="1.4" fill="currentColor" />
            </svg>
          </button>
        </div>

        {/* Row 3: Circular Chat Speech Bubble */}
        <div className="flex items-center pt-2 sm:pt-3">
          <button
            type="button"
            aria-label="Toggle chat"
            onClick={onToggleVoices}
            className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-2 border-white/85 bg-black/25 text-white/90 transition-transform active:scale-90 hover:bg-black/45"
          >
            {/* Overlapping speech bubbles with dots */}
            <svg viewBox="0 0 32 32" className="h-5 w-5 sm:h-6 sm:w-6" fill="currentColor">
              <path d="M7 16C7 11.6 11 8 16 8C21 8 25 11.6 25 16C25 20.4 21 24 16 24C14.5 24 13.1 23.7 11.8 23.1L7 24.5L8.5 20.2C7.5 19 7 17.5 7 16Z" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
              <circle cx="12" cy="16" r="1.3" />
              <circle cx="16" cy="16" r="1.3" />
              <circle cx="20" cy="16" r="1.3" />
            </svg>
          </button>
        </div>
      </div>

      {/* Transient notice banner */}
      {hudNotice && (
        <div className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 rounded border border-white/20 bg-black/75 px-3 py-1 text-xs font-semibold tracking-wide text-white shadow">
          {hudNotice}
        </div>
      )}

      {/* =========================================================================
          BOTTOM CPM CLUSTER: Steering Wheel + Tachometer + Keys + Pedals + (S)
         ========================================================================= */}
      {!stats.freeCam && (
        <div className="pointer-events-none fixed inset-x-0 bottom-2 sm:bottom-3 pb-safe flex items-end justify-between px-2 sm:px-4">
          {/* BOTTOM-LEFT: STEERING WHEEL + FLANKING BUTTONS (<, >, Low, High, Pill) */}
          <div className="pointer-events-auto flex flex-col items-center">
            <div className="relative flex items-center justify-center">
              {/* Top-Left (<) Steer Left Arrow Button */}
              <button
                type="button"
                aria-label="Steer Left"
                onPointerDown={() => onTouchChange({ steer: -0.85 })}
                onPointerUp={() => onTouchChange({ steer: 0 })}
                className="absolute -top-1.5 -left-1.5 sm:-top-2 sm:-left-2 z-10 flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border-2 border-white/80 bg-black/30 text-white transition-transform active:scale-90"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                  <path d="M14 6L8 12L14 18V14.5H19V9.5H14V6Z" />
                </svg>
              </button>

              {/* Top-Right (>) Steer Right Arrow Button */}
              <button
                type="button"
                aria-label="Steer Right"
                onPointerDown={() => onTouchChange({ steer: 0.85 })}
                onPointerUp={() => onTouchChange({ steer: 0 })}
                className="absolute -top-1.5 -right-1.5 sm:-top-2 sm:-right-2 z-10 flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border-2 border-white/80 bg-black/30 text-white transition-transform active:scale-90"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                  <path d="M10 6L16 12L10 18V14.5H5V9.5H10V6Z" />
                </svg>
              </button>

              {/* Exact Sporty CPM Steering Wheel (Interactive Drag) */}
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
                className="relative h-[126px] w-[126px] sm:h-[154px] sm:w-[154px] md:h-[168px] md:w-[168px] cursor-grab active:cursor-grabbing touch-none select-none"
              >
                <div ref={wheelInnerRef} className="h-full w-full will-change-transform">
                  <svg viewBox="0 0 180 180" className="h-full w-full" fill="none">
                    {/* Outer thick rim */}
                    <circle
                      cx="90"
                      cy="90"
                      r="76"
                      stroke="rgba(255,255,255,0.92)"
                      strokeWidth="12"
                    />
                    <circle
                      cx="90"
                      cy="90"
                      r="76"
                      stroke="rgba(12,16,24,0.65)"
                      strokeWidth="9"
                    />
                    {/* Top 12-o'clock twin racing stripes */}
                    <line x1="86" y1="14" x2="88" y2="26" stroke="rgba(255,255,255,0.95)" strokeWidth="2" strokeLinecap="round" />
                    <line x1="94" y1="14" x2="92" y2="26" stroke="rgba(255,255,255,0.95)" strokeWidth="2" strokeLinecap="round" />

                    {/* Left & Right Grip Bolsters */}
                    <path d="M19 68C14 81 14 99 19 112" stroke="rgba(255,255,255,0.55)" strokeWidth="2.4" strokeLinecap="round" />
                    <path d="M161 68C166 81 166 99 161 112" stroke="rgba(255,255,255,0.55)" strokeWidth="2.4" strokeLinecap="round" />

                    {/* Horizontal Spoke connecting hub to outer rim */}
                    <path
                      d="M21 76L64 82L64 102L22 104Z"
                      fill="rgba(15,23,42,0.85)"
                      stroke="rgba(255,255,255,0.85)"
                      strokeWidth="2"
                    />
                    <path
                      d="M159 76L116 82L116 102L158 104Z"
                      fill="rgba(15,23,42,0.85)"
                      stroke="rgba(255,255,255,0.85)"
                      strokeWidth="2"
                    />

                    {/* Dual spoke buttons: [ ] [ ] */}
                    <rect x="30" y="85" width="12" height="10" rx="2.5" stroke="rgba(255,255,255,0.8)" strokeWidth="1.6" />
                    <rect x="46" y="85" width="12" height="10" rx="2.5" stroke="rgba(255,255,255,0.8)" strokeWidth="1.6" />
                    <rect x="122" y="85" width="12" height="10" rx="2.5" stroke="rgba(255,255,255,0.8)" strokeWidth="1.6" />
                    <rect x="138" y="85" width="12" height="10" rx="2.5" stroke="rgba(255,255,255,0.8)" strokeWidth="1.6" />

                    {/* Bottom vertical spoke strut */}
                    <path
                      d="M74 114L67 160H113L106 114Z"
                      fill="rgba(15,23,42,0.85)"
                      stroke="rgba(255,255,255,0.85)"
                      strokeWidth="2"
                    />
                    <path d="M79 122L76 154H104L101 122Z" stroke="rgba(255,255,255,0.5)" strokeWidth="1.6" />

                    {/* Center Hub & BMW/M sport emblem */}
                    <circle cx="90" cy="93" r="28" fill="rgba(12,16,24,0.92)" stroke="rgba(255,255,255,0.92)" strokeWidth="2.4" />
                    <circle cx="90" cy="93" r="18" stroke="rgba(255,255,255,0.6)" strokeWidth="1.8" />
                    {/* Inner steering wheel 3-spoke graphic */}
                    <path d="M90 77V88M75 99L86 93M105 99L94 93" stroke="rgba(255,255,255,0.85)" strokeWidth="2.2" strokeLinecap="round" />
                    <circle cx="90" cy="93" r="4.2" stroke="rgba(255,255,255,0.9)" strokeWidth="1.8" />
                  </svg>
                </div>
              </div>

              {/* Bottom-Left Low Beam Headlight Button */}
              <button
                type="button"
                aria-label="Low Beam"
                onClick={handleToggleLowBeam}
                className={`absolute -bottom-1 -left-1 sm:-bottom-1.5 sm:-left-1.5 z-10 flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border-2 border-white/80 bg-black/30 text-white transition-transform active:scale-90 ${
                  lowBeam ? 'text-emerald-300 ring-2 ring-emerald-400' : ''
                }`}
              >
                {/* Low Beam angled stripes */}
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                  <path d="M13 5C9 5 7 8 7 12C7 16 9 19 13 19V5Z" />
                  <line x1="2" y1="8" x2="6" y2="9.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  <line x1="2" y1="12" x2="6" y2="13.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  <line x1="2" y1="16" x2="6" y2="17.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>

              {/* Bottom-Right High Beam Headlight Button */}
              <button
                type="button"
                aria-label="High Beam"
                onClick={handleToggleHighBeam}
                className={`absolute -bottom-1 -right-1 sm:-bottom-1.5 sm:-right-1.5 z-10 flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border-2 border-white/80 bg-black/30 text-white transition-transform active:scale-90 ${
                  highBeam ? 'text-sky-300 ring-2 ring-sky-400' : ''
                }`}
              >
                {/* High Beam straight stripes */}
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                  <path d="M13 5C9 5 7 8 7 12C7 16 9 19 13 19V5Z" />
                  <line x1="2" y1="7" x2="6" y2="7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  <line x1="2" y1="10.5" x2="6" y2="10.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  <line x1="2" y1="14" x2="6" y2="14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  <line x1="2" y1="17.5" x2="6" y2="17.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            {/* Under-Wheel Pill: Left Arrow ◁ | Hazard △ | Right Arrow ▷ */}
            <div className="mt-1 flex h-7 sm:h-8 items-center overflow-hidden rounded-full border-2 border-white/80 bg-black/35 text-white shadow-lg">
              <button
                type="button"
                aria-label="Signal Left"
                onClick={() => {
                  setLeftSignal((v) => !v);
                  setRightSignal(false);
                }}
                className={`flex h-full w-9 sm:w-10 items-center justify-center transition-colors ${
                  leftLampLit ? 'bg-amber-500/50 text-amber-300' : 'hover:bg-white/10'
                }`}
              >
                {/* ◁ Left triangle */}
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none">
                  <path d="M13 5L6 10L13 15Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
                </svg>
              </button>

              <button
                type="button"
                aria-label="Hazard Lights"
                onClick={() => setHazardOn((v) => !v)}
                className={`flex h-full w-9 sm:w-10 items-center justify-center border-x-2 border-white/50 transition-colors ${
                  hazardLampLit ? 'bg-amber-500/50 text-amber-300' : 'hover:bg-white/10'
                }`}
              >
                {/* △ Warning hazard triangle */}
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none">
                  <path d="M10 4L4 16H16L10 4Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
                </svg>
              </button>

              <button
                type="button"
                aria-label="Signal Right"
                onClick={() => {
                  setRightSignal((v) => !v);
                  setLeftSignal(false);
                }}
                className={`flex h-full w-9 sm:w-10 items-center justify-center transition-colors ${
                  rightLampLit ? 'bg-amber-500/50 text-amber-300' : 'hover:bg-white/10'
                }`}
              >
                {/* ▷ Right triangle */}
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none">
                  <path d="M7 5L14 10L7 15Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
          </div>

          {/* =========================================================================
              BOTTOM CENTER-LEFT: TACHOMETER, SPEEDOMETER, 4H & CHASSIS (NO BLACK BOX!)
             ========================================================================= */}
          <div className="pointer-events-auto flex items-end gap-1.5 sm:gap-2.5">
            {/* Transparent Floating Analog Tachometer 0..9 */}
            <div className="relative flex items-end">
              <div className="relative h-[98px] w-[98px] sm:h-[122px] sm:w-[122px] md:h-[136px] md:w-[136px]">
                <svg viewBox="0 0 180 180" className="h-full w-full" fill="none">
                  {/* Outer White Arc (0 .. 7.5) */}
                  <path
                    d="M 28 136 A 74 74 0 1 1 154 78"
                    stroke="rgba(255,255,255,0.85)"
                    strokeWidth="3.6"
                    strokeLinecap="round"
                  />
                  {/* Redline Zone Arc (7.5 .. 9) */}
                  <path
                    d="M 154 78 A 74 74 0 0 1 160 114"
                    stroke="#ef4444"
                    strokeWidth="4.2"
                    strokeLinecap="round"
                  />

                  {/* Tick Numbers 0..9 placed around the dial perimeter */}
                  {[
                    { n: 0, a: -215 },
                    { n: 1, a: -188 },
                    { n: 2, a: -160 },
                    { n: 3, a: -133 },
                    { n: 4, a: -106 },
                    { n: 5, a: -79 },
                    { n: 6, a: -52 },
                    { n: 7, a: -25 },
                    { n: 8, a: -2, red: true },
                    { n: 9, a: 16, red: true },
                  ].map((tick) => {
                    const rad = (tick.a * Math.PI) / 180;
                    const tx = 90 + Math.cos(rad) * 58;
                    const ty = 90 + Math.sin(rad) * 58;
                    return (
                      <text
                        key={tick.n}
                        x={tx}
                        y={ty + 4}
                        textAnchor="middle"
                        fontSize="13"
                        fontWeight="800"
                        fill={tick.red ? '#ef4444' : '#ffffff'}
                      >
                        {tick.n}
                      </text>
                    );
                  })}

                  {/* Rotating Live RPM Needle */}
                  <line
                    ref={needleRef}
                    x1="90"
                    y1="90"
                    x2="90"
                    y2="24"
                    stroke="#ffffff"
                    strokeWidth="3.6"
                    strokeLinecap="round"
                    transform="rotate(-215 90 90)"
                  />
                  {/* Center Badge: ( S ) or Gear Mode */}
                  <circle cx="90" cy="90" r="14" fill="#0c1018" stroke="#ffffff" strokeWidth="2.2" />
                  <text
                    ref={centerGearBadgeRef}
                    x="90"
                    y="95"
                    textAnchor="middle"
                    fontSize="13"
                    fontWeight="800"
                    fill="#ffffff"
                  >
                    {displayGearBadge}
                  </text>
                </svg>

                {/* Digital Speedometer [ 888 ] Box directly below center needle */}
                <div className="absolute inset-x-0 bottom-2.5 flex flex-col items-center">
                  <div className="flex items-center rounded-sm border border-white/60 bg-black/60 px-1.5 py-0.5 shadow">
                    <span
                      ref={speedTextRef}
                      className="font-mono text-xs sm:text-sm font-extrabold tracking-widest text-white tabular-nums"
                    >
                      000
                    </span>
                  </div>
                </div>
              </div>

              {/* Big Gear Number (e.g. 7 or D1) + Temperature Bar */}
              <div className="mb-3.5 flex flex-col items-center">
                <span
                  ref={gearTextRef}
                  className="font-display text-lg sm:text-2xl font-black text-white leading-none"
                >
                  {stats.gearLabel}
                </span>
                {/* Vertical tick lines with 70 */}
                <div className="mt-1 flex flex-col items-center gap-[2px]">
                  <div className="h-[2px] w-3 bg-white/70" />
                  <div className="h-[2px] w-3 bg-white/70" />
                  <div className="h-[2px] w-3 bg-white/70" />
                  <div className="h-[2px] w-3 bg-white/40" />
                  <span className="text-[8px] font-bold text-white/70">70</span>
                </div>
              </div>

              {/* Drivetrain Transfer Case (4H) & 4-Wheel Chassis Diagram */}
              <div className="mb-2 flex flex-col items-center gap-1.5 pl-1 sm:pl-2">
                {/* 4H Circular Button */}
                <button
                  type="button"
                  onClick={handleCycleDriveTrain}
                  aria-label={`Drivetrain ${driveTrain}`}
                  className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border-2 border-white/80 bg-black/35 font-display text-[11px] font-black text-white transition-transform active:scale-90"
                >
                  {driveTrain}
                </button>

                {/* 4-Wheel Chassis Diagram */}
                <div className="flex flex-col items-center">
                  <svg viewBox="0 0 32 44" className="h-9 w-7 sm:h-11 sm:w-8" fill="none">
                    {/* Car Body Capsule Outline */}
                    <rect x="7" y="4" width="18" height="36" rx="9" stroke="white" strokeWidth="1.8" />
                    {/* Front Axle & Wheels */}
                    <rect x="2" y="8" width="5" height="9" rx="1.5" fill="white" />
                    <rect x="25" y="8" width="5" height="9" rx="1.5" fill="white" />
                    <line x1="7" y1="12.5" x2="25" y2="12.5" stroke="white" strokeWidth="1.5" />
                    {/* Rear Axle & Wheels */}
                    <rect x="2" y="27" width="5" height="9" rx="1.5" fill="white" />
                    <rect x="25" y="27" width="5" height="9" rx="1.5" fill="white" />
                    <line x1="7" y1="31.5" x2="25" y2="31.5" stroke="white" strokeWidth="1.5" />
                    {/* Center Driveshaft & Diffs */}
                    <line x1="16" y1="12.5" x2="16" y2="31.5" stroke="white" strokeWidth="1.5" />
                    <circle cx="16" cy="22" r="2.2" stroke="white" strokeWidth="1.4" fill="#000" />
                  </svg>
                </div>
              </div>
            </div>
          </div>

          {/* =========================================================================
              BOTTOM CENTER-RIGHT: HUMAN | KEY (IGNITION) | HORN | DOOR LOCK
             ========================================================================= */}
          <div className="pointer-events-auto flex items-end gap-3 sm:gap-4 pb-2 sm:pb-3">
            {/* Human Avatar Icon (Clickable status indicator) */}
            <button
              type="button"
              aria-label="Player profile"
              onClick={() => showNotice(`${stats.vehicleLabel} · Driver Ready`)}
              className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center text-white/90 transition-transform active:scale-90 hover:text-white"
            >
              <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none">
                <circle cx="16" cy="11" r="5" stroke="white" strokeWidth="2.4" />
                <path d="M7 26C7 20.8 11 18.5 16 18.5C21 18.5 25 20.8 25 26" stroke="white" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            </button>

            {/* Car Ignition Key: EXACT Key Icon from screenshot to start/stop engine! */}
            <button
              type="button"
              aria-label={stats.engineState === 'running' ? 'Turn Off Engine' : 'Start Engine (Key)'}
              onClick={onToggleIgnition}
              className={`flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center transition-transform active:scale-90 ${
                stats.engineState === 'running'
                  ? 'text-emerald-400 drop-shadow-[0_0_10px_rgba(52,211,153,0.85)]'
                  : stats.engineState === 'cranking'
                    ? 'animate-pulse text-amber-400 drop-shadow-[0_0_10px_rgba(245,158,11,0.85)]'
                    : 'text-white/85 hover:text-white'
              }`}
            >
              <svg viewBox="0 0 36 36" className="h-8 w-8 sm:h-9 sm:w-9" fill="none">
                {/* Key blade angled down-left with teeth */}
                <path
                  d="M20 7C17 4 13 4 10 7L6 11C3 14 3 18 6 21L12 27L16 23L13 20L17 16L15 14L20 9C22 7 22 7 20 7Z"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                />
                {/* Key Fob head with rounded square cutout */}
                <rect
                  x="15"
                  y="9"
                  width="11"
                  height="11"
                  rx="3"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  transform="rotate(45 20.5 14.5)"
                />
              </svg>
            </button>

            {/* Horn Speaker Icon */}
            <button
              type="button"
              aria-label="Car Horn"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                handleToggleHorn(true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                handleToggleHorn(false);
              }}
              className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center transition-transform active:scale-90 ${
                hornActive ? 'text-amber-300 drop-shadow-[0_0_8px_rgba(245,158,11,0.8)]' : 'text-white/85 hover:text-white'
              }`}
            >
              <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none">
                <rect x="6" y="11" width="6" height="10" rx="1.5" stroke="currentColor" strokeWidth="2.4" />
                <path d="M12 11L21 6V26L12 21" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
                <path d="M25 10C27 12 27 20 25 22" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </button>

            {/* Door Lock / Unlock Padlock Icon (positioned slightly higher above horn/pedals) */}
            <div className="mb-5 sm:mb-6">
              <button
                type="button"
                aria-label={doorsLocked ? 'Unlock doors' : 'Lock doors'}
                onClick={handleToggleLock}
                className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${
                  doorsLocked ? 'text-red-400' : 'text-white/85 hover:text-white'
                }`}
              >
                <svg viewBox="0 0 32 32" className="h-6 w-6" fill="none">
                  {/* Open padlock shackle */}
                  <rect x="7" y="14" width="18" height="13" rx="3" stroke="currentColor" strokeWidth="2.4" />
                  <path d="M12 14V9C12 6.8 13.8 5 16 5C18.2 5 20 6.8 20 9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <circle cx="16" cy="20.5" r="1.8" fill="currentColor" />
                </svg>
              </button>
            </div>
          </div>

          {/* =========================================================================
              BOTTOM-RIGHT: HANDBRAKE, WIDE BRAKE PEDAL, CONTOURED GAS PEDAL & (S)
             ========================================================================= */}
          <div className="pointer-events-auto relative flex items-end gap-2.5 sm:gap-3.5">
            {/* Handbrake Lever & Wide Horizontal Brake Pedal */}
            <div className="flex flex-col items-center gap-2">
              {/* Emergency Handbrake Lever Icon */}
              <button
                type="button"
                aria-label="Handbrake"
                onClick={handleToggleHandbrake}
                className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${
                  handbrakeOn ? 'text-red-400 drop-shadow-[0_0_10px_rgba(239,68,68,0.85)]' : 'text-white/85 hover:text-white'
                }`}
              >
                <svg viewBox="0 0 36 36" className="h-6 w-6 sm:h-7 sm:w-7" fill="none">
                  <rect x="7" y="24" width="18" height="5" rx="1.5" stroke="currentColor" strokeWidth="2.4" />
                  <path d="M13 24C13 21 16 19 18 19L28 9L31 12L21 22C19 23 17 24 13 24Z" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
                  <path d="M27 10L30 13" stroke="currentColor" strokeWidth="2.2" />
                </svg>
              </button>

              {/* Wide Horizontal Rounded Rectangular Brake Pedal */}
              <button
                type="button"
                aria-label="Brake pedal"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setBrakePressed(true);
                  onTouchChange({ brake: true });
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  setBrakePressed(false);
                  onTouchChange({ brake: false });
                }}
                onPointerCancel={() => {
                  setBrakePressed(false);
                  onTouchChange({ brake: false });
                }}
                onLostPointerCapture={() => {
                  setBrakePressed(false);
                  onTouchChange({ brake: false });
                }}
                className={`flex h-12 w-20 sm:h-14 sm:w-24 items-center justify-center rounded-xl transition-transform active:scale-95 touch-none ${
                  brakePressed ? 'scale-95 text-red-400 drop-shadow-[0_0_12px_rgba(239,68,68,0.6)]' : 'text-white/85 hover:text-white'
                }`}
              >
                <svg viewBox="0 0 88 56" className="h-full w-full" fill="none">
                  <rect
                    x="4"
                    y="4"
                    width="80"
                    height="48"
                    rx="12"
                    stroke="currentColor"
                    strokeWidth="4.5"
                    fill={brakePressed ? 'rgba(239,68,68,0.25)' : 'rgba(12,16,24,0.35)'}
                  />
                </svg>
              </button>
            </div>

            {/* Tall Vertical Contoured Gas Pedal & Floating (S) Gear Button */}
            <div className="relative flex flex-col items-center">
              {/* Floating (S) / (D) / (P) / (R) Gear Selector Button (upper right above gas pedal) */}
              <div className="absolute -top-12 sm:-top-14 right-2 z-20 flex flex-col items-center">
                {/* Expandable Gear Rail (P, R, N, D, S) */}
                {gearRailOpen && (
                  <div className="mb-1 flex flex-col items-center rounded-xl border-2 border-white/85 bg-black/85 p-1 shadow-2xl backdrop-blur-sm animate-in fade-in slide-in-from-bottom-2">
                    {(['P', 'R', 'N', 'D'] as const).map((g) => {
                      const isCur = gear === g && (!sportActive || g !== 'D');
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => {
                            if (g === 'D') setSportActive(false);
                            handleSelectGear(g);
                          }}
                          className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg font-display text-sm font-black transition-colors ${
                            isCur
                              ? 'bg-red-500 text-white'
                              : 'text-white/80 hover:bg-white/20'
                          }`}
                        >
                          {g}
                        </button>
                      );
                    })}
                    {/* Sport (S) Option on Gear Rail */}
                    <button
                      type="button"
                      onClick={() => {
                        setSportActive(true);
                        handleSelectGear('D');
                      }}
                      className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg font-display text-sm font-black transition-colors ${
                        gear === 'D' && sportActive
                          ? 'bg-amber-500 text-black'
                          : 'text-white/80 hover:bg-white/20'
                      }`}
                    >
                      S
                    </button>
                  </div>
                )}

                {/* Floating Circular Gear Button: (S) / (D) / (P) / (R) */}
                <button
                  type="button"
                  aria-label="Gear Selector"
                  onClick={() => setGearRailOpen((v) => !v)}
                  className={`flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-full border-[3px] border-white/90 bg-black/40 font-display text-base sm:text-lg font-black text-white shadow-lg transition-transform active:scale-90 ${
                    gearRailOpen ? 'ring-2 ring-sky-400' : ''
                  }`}
                >
                  {displayGearBadge}
                </button>
              </div>

              {/* Tall Ergonomic Gas Accelerator Pedal with sculpted heel cutout */}
              <button
                type="button"
                aria-label="Accelerator pedal"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  engineRef.current?.unlockAudioOnGesture();
                  if (stats.engineState === 'off') {
                    showNotice('Tap KEY icon to start engine');
                  } else if (gear === 'P') {
                    showNotice('In PARK (P) — Tap (S)/(D) to drive');
                  }
                  setThrottlePressed(true);
                  onTouchChange({ throttle: 1 });
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  setThrottlePressed(false);
                  onTouchChange({ throttle: 0 });
                }}
                onPointerCancel={() => {
                  setThrottlePressed(false);
                  onTouchChange({ throttle: 0 });
                }}
                onLostPointerCapture={() => {
                  setThrottlePressed(false);
                  onTouchChange({ throttle: 0 });
                }}
                className={`flex h-24 w-14 sm:h-28 sm:w-16 items-center justify-center rounded-xl transition-transform active:scale-95 touch-none ${
                  throttlePressed ? 'scale-95 text-emerald-400 drop-shadow-[0_0_12px_rgba(52,211,153,0.6)]' : 'text-white/85 hover:text-white'
                }`}
              >
                <svg viewBox="0 0 68 116" className="h-full w-full" fill="none">
                  <path
                    d="M22 6C20 6 18 7.5 18 10V42C18 46 14 50 10 54L8 56C5 60 4 64 4 69V102C4 107 8 110 13 110H55C60 110 64 107 64 102V14C64 9 60 6 55 6H22Z"
                    stroke="currentColor"
                    strokeWidth="4.5"
                    strokeLinejoin="round"
                    fill={throttlePressed ? 'rgba(52,211,153,0.25)' : 'rgba(12,16,24,0.35)'}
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

      {/* Settings / Menu Modal */}
      {hudModal && (
        <div
          className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setHudModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-white/20 bg-slate-900/95 p-5 text-white shadow-2xl backdrop-blur-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-display text-base font-extrabold uppercase tracking-wider">
                {hudModal === 'settings'
                  ? 'Drive Settings'
                  : hudModal === 'phone'
                    ? 'Player Smartphone'
                    : 'Session Menu'}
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
                <p className="mt-0.5 text-[11px] text-slate-400">Hull Health: {stats.vehicleHealth}%</p>
              </div>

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
                onClick={onToggleVoices}
                className="flex w-full items-center justify-between rounded border border-white/15 bg-white/5 px-3 py-2.5 hover:bg-white/10"
              >
                <span className="flex items-center gap-2">
                  {stats.voicesEnabled ? (
                    <Volume2 className="h-4 w-4 text-sky-400" />
                  ) : (
                    <VolumeX className="h-4 w-4 text-slate-400" />
                  )}
                  Ambient Audio
                </span>
                <span className="font-display text-xs font-bold uppercase text-sky-300">
                  {stats.voicesEnabled ? 'On' : 'Off'}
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
    </div>
  );
};
