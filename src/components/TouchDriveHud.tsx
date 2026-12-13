import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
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
  Power,
  RotateCcw,
  Settings,
  Siren,
  Unlock,
  Video,
  Volume2,
  VolumeX,
  Wind,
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

const GEAR_MODES: readonly GearMode[] = ['P', 'R', 'N', 'D', 'M'];
const DRIVE_TRAINS: readonly DriveTrainMode[] = ['2H', '4H', '4L', 'AWD'];

function CpmCircleBtn({
  active = false,
  blinkActive = false,
  danger = false,
  label,
  onClick,
  onPointerDown,
  onPointerUp,
  className = 'h-9 w-9 sm:h-10 sm:w-10',
  children,
}: {
  active?: boolean;
  blinkActive?: boolean;
  danger?: boolean;
  label: string;
  onClick?: () => void;
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerUp?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={onPointerUp}
      className={`flex shrink-0 items-center justify-center rounded-full border transition-transform active:scale-90 touch-none ${className} ${
        blinkActive
          ? 'border-amber-400 bg-amber-500/35 text-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.45)]'
          : danger && active
            ? 'border-red-400 bg-red-600/35 text-red-200 shadow-[0_0_10px_rgba(239,68,68,0.45)]'
            : active
              ? 'border-sky-300 bg-sky-500/35 text-sky-200 shadow-[0_0_10px_rgba(56,189,248,0.4)]'
              : 'border-white/30 bg-black/45 text-white/90 hover:bg-black/65'
      }`}
    >
      {children}
    </button>
  );
}

function RoadLaneIcon({ className = 'h-4 w-4 sm:h-5 sm:w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <path d="M9 5L4 23M19 5L24 23" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M14 6V10M14 13V17M14 20V23" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

function CrossedFlagsIcon({ className = 'h-4 w-4 sm:h-5 sm:w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <path d="M6 22L13 7M22 22L15 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M12.5 8L6 9.5L8 14L14 12.5" stroke="currentColor" strokeWidth="1.5" fill="currentColor" fillOpacity="0.25" />
      <path d="M15.5 8L22 9.5L20 14L14 12.5" stroke="currentColor" strokeWidth="1.5" fill="currentColor" fillOpacity="0.25" />
    </svg>
  );
}

function HeadlightBeamIcon({
  highBeam = false,
  className = 'h-4 w-4 sm:h-5 sm:w-5',
}: {
  highBeam?: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <path
        d="M15 8C19.5 8 22 10.6 22 14C22 17.4 19.5 20 15 20C13.8 20 13 18.8 13 14C13 9.2 13.8 8 15 8Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      {highBeam ? (
        <>
          <path d="M5 10H10.5M4.5 14H10.5M5 18H10.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d="M5 12L10.5 10.5M5 15.5L10.5 14M5 19L10.5 17.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

function DriftAssistIcon({ className = 'h-4 w-4 sm:h-5 sm:w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <path d="M9.5 6L5 22M18.5 6L23 22" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M14 7V11M14 14V18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M9 12L6.5 9.5M19 12L21.5 9.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function CruiseDialIcon({ className = 'h-4 w-4 sm:h-5 sm:w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <circle cx="14" cy="14" r="8.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M14 14L18.5 10.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="14" cy="14" r="1.4" fill="currentColor" />
      <path d="M8.5 18.5C9.8 20 11.8 20.8 14 20.8C16.2 20.8 18.2 20 19.5 18.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function DriverFaceCamIcon({ className = 'h-4 w-4 sm:h-5 sm:w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <circle cx="15" cy="13" r="7.5" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="12.6" cy="11.4" r="1" fill="currentColor" />
      <circle cx="17.4" cy="11.4" r="1" fill="currentColor" />
      <path d="M12.2 15.2C13.1 16.5 16.9 16.5 17.8 15.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="4" y="16.5" width="7" height="5" rx="1" fill="currentColor" />
      <circle cx="7.5" cy="19" r="1.2" fill="#0b1220" />
    </svg>
  );
}

function HornBugleIcon({ className = 'h-4 w-4 sm:h-5 sm:w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <path
        d="M5.5 14C5.5 12.2 7 11 9 11H14.5L21.5 7.5V20.5L14.5 17H9C7 17 5.5 15.8 5.5 14Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M23.5 11.5C24.5 12.8 24.5 15.2 23.5 16.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function SignalSwapIcon({ className = 'h-4 w-4 sm:h-5 sm:w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <path d="M12 9L6 14L12 19V15.5H16V19L22 14L16 9V12.5H12V9Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

function NitroBottleIcon({ className = 'h-4 w-4 sm:h-5 sm:w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <g transform="rotate(32 14 14)">
        <rect x="10.5" y="7.5" width="7" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
        <path d="M12.5 7.5V4.5H15.5V7.5" stroke="currentColor" strokeWidth="1.6" />
        <path d="M10.5 18.5H17.5" stroke="currentColor" strokeWidth="1.5" />
      </g>
    </svg>
  );
}

function SteeringWheelGraphic({ className = 'h-full w-full' }: { className?: string }) {
  return (
    <svg viewBox="0 0 180 180" fill="none" className={className} aria-hidden="true">
      {/* Outer leather rim */}
      <circle
        cx="90"
        cy="90"
        r="76"
        stroke="rgba(255,255,255,0.88)"
        strokeWidth="15"
      />
      <circle
        cx="90"
        cy="90"
        r="76"
        stroke="rgba(18,22,30,0.88)"
        strokeWidth="12.5"
      />
      {/* Top 12-o'clock racing center stripe (helps player track wheel angle immediately!) */}
      <path
        d="M84 14L85.5 26M96 14L94.5 26"
        stroke="rgba(255,255,255,0.9)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <rect x="87" y="13.5" width="6" height="11" rx="1.5" fill="#38bdf8" />

      {/* Left & Right Grip Bolsters */}
      <path
        d="M19 68C14.5 81 14.5 99 19 112"
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M161 68C165.5 81 165.5 99 161 112"
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Horizontal & Lower Y-Spokes */}
      <path
        d="M21 76L63 82L63 102L22 104"
        fill="rgba(15,23,42,0.78)"
        stroke="rgba(255,255,255,0.78)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M159 76L117 82L117 102L158 104"
        fill="rgba(15,23,42,0.78)"
        stroke="rgba(255,255,255,0.78)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M72 114L65 162H115L108 114"
        fill="rgba(15,23,42,0.78)"
        stroke="rgba(255,255,255,0.78)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M78 122L74 156H106L102 122Z"
        stroke="rgba(255,255,255,0.42)"
        strokeWidth="1.5"
      />

      {/* Left & Right Multi-function Button Pods */}
      <rect x="33" y="83" width="18" height="12" rx="3" stroke="rgba(255,255,255,0.6)" strokeWidth="1.4" />
      <rect x="129" y="83" width="18" height="12" rx="3" stroke="rgba(255,255,255,0.6)" strokeWidth="1.4" />

      {/* Center Hub Horn Boss */}
      <circle
        cx="90"
        cy="93"
        r="27"
        fill="rgba(15,23,42,0.88)"
        stroke="rgba(255,255,255,0.85)"
        strokeWidth="2.4"
      />
      <circle
        cx="90"
        cy="93"
        r="17"
        stroke="rgba(255,255,255,0.55)"
        strokeWidth="1.7"
      />
      <path
        d="M90 77V88M75.5 99L86 93M104.5 99L94 93"
        stroke="rgba(255,255,255,0.75)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="90" cy="93" r="4.5" stroke="rgba(255,255,255,0.85)" strokeWidth="1.6" />
    </svg>
  );
}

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
  // Interactive driving control state
  const [lowBeam, setLowBeam] = useState(false);
  const [highBeam, setHighBeam] = useState(false);
  const [leftSignal, setLeftSignal] = useState(false);
  const [rightSignal, setRightSignal] = useState(false);
  const [hazardOn, setHazardOn] = useState(false);
  const [blinkPhase, setBlinkPhase] = useState(false);
  const [hornActive, setHornActive] = useState(false);

  const [gear, setGear] = useState<GearMode>('P');
  const [manualGear, setManualGear] = useState<number>(1);
  const [driveTrain, setDriveTrain] = useState<DriveTrainMode>('4H');
  const [handbrakeOn, setHandbrakeOn] = useState(false);
  const [parkingBrakeOn, setParkingBrakeOn] = useState(false);
  const [sportMode, setSportMode] = useState(false);
  const [boostActive, setBoostActive] = useState(false);
  const [cruiseControl, setCruiseControl] = useState(false);
  const [tractionAssist, setTractionAssist] = useState(true);
  const [doorsLocked, setDoorsLocked] = useState(true);
  const [driveCameraIdx, setDriveCameraIdx] = useState(0);
  const [raceMode, setRaceMode] = useState(false);

  // Special car feature toggles (automatically visible only when active vehicle has them)
  const [sirenOn, setSirenOn] = useState(false);
  const [doorsOpen, setDoorsOpen] = useState(false);
  const [hoodOpen, setHoodOpen] = useState(false);
  const [trunkOpen, setTrunkOpen] = useState(false);
  const [wingsDeployed, setWingsDeployed] = useState(false);

  const [hudModal, setHudModal] = useState<'menu' | 'settings' | 'pause' | null>(null);
  const [hudNotice, setHudNotice] = useState<string | null>(null);
  const [throttlePressed, setThrottlePressed] = useState(false);
  const [brakePressed, setBrakePressed] = useState(false);

  // Steering wheel angle (-1..+1) synced visually and physically with 0ms lag
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const wheelInnerRef = useRef<HTMLDivElement | null>(null);
  const steerPointerIdRef = useRef<number | null>(null);
  const steerStartXRef = useRef(0);
  const steerStartValRef = useRef(0);
  const steerValueRef = useRef(0);

  // 60fps direct DOM gauge refs for zero-lag Tachometer + Digital Speedometer
  const needleRef = useRef<SVGLineElement | null>(null);
  const speedTextRef = useRef<HTMLSpanElement | null>(null);
  const gearBadgeRef = useRef<HTMLSpanElement | null>(null);
  const keySteerRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false });

  const showNotice = (text: string) => {
    setHudNotice(text);
  };

  useEffect(() => {
    if (!hudNotice) return;
    const id = window.setTimeout(() => setHudNotice(null), 2200);
    return () => window.clearTimeout(id);
  }, [hudNotice]);

  // Turn signal & hazard flash timer
  useEffect(() => {
    if (!leftSignal && !rightSignal && !hazardOn) {
      setBlinkPhase(false);
      return;
    }
    setBlinkPhase(true);
    const id = window.setInterval(() => setBlinkPhase((p) => !p), 420);
    return () => window.clearInterval(id);
  }, [leftSignal, rightSignal, hazardOn]);

  // Cleanup horn audio on unmount
  useEffect(() => {
    return () => {
      vehicleHornAudio.setActive(false);
    };
  }, []);

  // Track keyboard A/D/Arrows so the visual steering wheel tracks keyboard steering smoothly too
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

  // 60fps Loop: Steering spring return + Live Analog Tachometer & Speedometer update
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      // Smooth spring return when finger is lifted off the steering wheel
      if (steerPointerIdRef.current === null && Math.abs(steerValueRef.current) > 0.002) {
        steerValueRef.current *= Math.exp(-9.5 * dt);
        if (Math.abs(steerValueRef.current) < 0.005) {
          steerValueRef.current = 0;
        }
        onTouchChange({ steer: steerValueRef.current });
      }

      // Compute display wheel angle combining touch wheel + keyboard steer
      const keyDelta =
        (keySteerRef.current.right ? 1 : 0) - (keySteerRef.current.left ? 1 : 0);
      const visualSteer = Math.max(-1, Math.min(1, steerValueRef.current + keyDelta * 0.75));
      if (wheelInnerRef.current) {
        wheelInnerRef.current.style.transform = `rotate(${(visualSteer * 145).toFixed(1)}deg)`;
      }

      // Update Real-Time Speedometer & RPM Needle
      const telemetry = engineRef.current?.getDriveTelemetry();
      if (telemetry) {
        const rpmNorm = Math.max(0, Math.min(1, telemetry.rpm / 8000));
        // Gauge arc sweeps from -130deg (0 RPM) to +110deg (8000 RPM)
        const angleDeg = -130 + rpmNorm * 240;
        if (needleRef.current) {
          needleRef.current.setAttribute('transform', `rotate(${angleDeg.toFixed(1)} 50 50)`);
        }
        if (speedTextRef.current) {
          speedTextRef.current.textContent = String(telemetry.speedKmh);
        }
        if (gearBadgeRef.current) {
          gearBadgeRef.current.textContent = telemetry.gearLabel;
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [engineRef, onTouchChange]);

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
    const width = el ? el.getBoundingClientRect().width : 140;
    const sensitivity = Math.max(48, width * 0.42);
    const next = Math.max(
      -1,
      Math.min(1, steerStartValRef.current + (e.clientX - steerStartXRef.current) / sensitivity),
    );
    steerValueRef.current = next;
    // Direct instant push — 0ms frame lag to front tires & vehicle yaw
    onTouchChange({ steer: next });
  };

  const handleWheelPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (steerPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    steerPointerIdRef.current = null;
  };

  const handleCycleGear = (nextGear?: GearMode) => {
    const target =
      nextGear ?? GEAR_MODES[(GEAR_MODES.indexOf(gear) + 1) % GEAR_MODES.length];
    setGear(target);
    const nextParking = target !== 'P' ? false : parkingBrakeOn;
    if (nextParking !== parkingBrakeOn) {
      setParkingBrakeOn(nextParking);
    }
    onTouchChange({
      gear: target,
      handbrake: handbrakeOn || nextParking,
    });
  };

  const handleToggleHandbrake = () => {
    const next = !handbrakeOn;
    setHandbrakeOn(next);
    onTouchChange({ handbrake: next });
  };

  const handleToggleParkingBrake = () => {
    const next = !parkingBrakeOn;
    setParkingBrakeOn(next);
    onTouchChange({ handbrake: next || handbrakeOn });
  };

  const handleToggleHorn = (active: boolean) => {
    setHornActive(active);
    vehicleHornAudio.setActive(active);
  };

  const handleToggleLowBeam = () => {
    const next = !lowBeam;
    setLowBeam(next);
    onTouchChange({ lowBeam: next });
    showNotice(next ? 'Headlights: Low Beam On' : 'Headlights Off');
  };

  const handleToggleHighBeam = () => {
    const next = !highBeam;
    setHighBeam(next);
    onTouchChange({ highBeam: next });
    showNotice(next ? 'High Beams On' : 'High Beams Off');
  };

  const handleToggleDoors = () => {
    const next = !doorsOpen;
    setDoorsOpen(next);
    onTouchChange({ doorsOpen: next });
    showNotice(next ? 'Doors Opened' : 'Doors Closed');
  };

  const handleToggleHood = () => {
    const next = !hoodOpen;
    setHoodOpen(next);
    onTouchChange({ hoodOpen: next });
    showNotice(next ? 'Hood Opened' : 'Hood Closed');
  };

  const handleToggleTrunk = () => {
    const next = !trunkOpen;
    setTrunkOpen(next);
    onTouchChange({ bootOpen: next });
    showNotice(next ? 'Rear Boot Opened' : 'Rear Boot Closed');
  };

  const leftLampLit = (leftSignal || hazardOn) && blinkPhase;
  const rightLampLit = (rightSignal || hazardOn) && blinkPhase;
  const hazardLampLit = hazardOn && blinkPhase;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* TOP-LEFT CPM Driving Icons (positioned cleanly beside the circular Radar Minimap) */}
      <div className="pointer-events-auto fixed top-3 left-[118px] sm:top-4 sm:left-[144px] pt-safe flex flex-col gap-1.5 sm:gap-2">
        {/* Row 1 */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {capabilities.hasCruiseControl && (
            <CpmCircleBtn
              label="Lane / Cruise Assist"
              active={cruiseControl}
              onClick={() => {
                const next = !cruiseControl;
                setCruiseControl(next);
                onTouchChange({ cruiseControl: next });
                showNotice(next ? 'Cruise Hold On' : 'Cruise Hold Off');
              }}
            >
              <RoadLaneIcon />
            </CpmCircleBtn>
          )}
          <CpmCircleBtn
            label="Race Mode"
            active={raceMode}
            onClick={() => {
              const next = !raceMode;
              setRaceMode(next);
              showNotice(next ? 'Race HUD Timing Ready' : 'Free Roam Mode');
            }}
          >
            <CrossedFlagsIcon />
          </CpmCircleBtn>
          <CpmCircleBtn
            label="Drive Menu"
            active={hudModal === 'menu'}
            onClick={() => setHudModal((m) => (m === 'menu' ? null : 'menu'))}
          >
            <List className="h-4 w-4 sm:h-5 sm:w-5" />
          </CpmCircleBtn>
        </div>

        {/* Row 2 */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {capabilities.hasLowBeamLights && (
            <CpmCircleBtn
              label="Low Beam Headlights"
              active={lowBeam}
              onClick={handleToggleLowBeam}
            >
              <HeadlightBeamIcon highBeam={false} />
            </CpmCircleBtn>
          )}
          {capabilities.hasTractionControl && (
            <CpmCircleBtn
              label="Traction Assist"
              active={tractionAssist}
              onClick={() => {
                const next = !tractionAssist;
                setTractionAssist(next);
                showNotice(next ? 'Traction Control On' : 'Drift Mode (TC Off)');
              }}
            >
              <DriftAssistIcon />
            </CpmCircleBtn>
          )}
        </div>

        {/* Row 3 */}
        {capabilities.hasCruiseControl && (
          <div className="flex items-center">
            <CpmCircleBtn
              label="Speed Limiter / Cruise"
              active={cruiseControl}
              onClick={() => {
                const next = !cruiseControl;
                setCruiseControl(next);
                onTouchChange({ cruiseControl: next });
              }}
            >
              <CruiseDialIcon />
            </CpmCircleBtn>
          </div>
        )}
      </div>

      {/* TOP-CENTER Location Pill */}
      <div className="pointer-events-none fixed top-3 left-1/2 -translate-x-1/2 pt-safe hidden md:flex items-center gap-2 rounded-full border border-white/20 bg-black/55 px-3.5 py-1 text-xs font-semibold tracking-wide text-white shadow">
        <span className="max-w-[200px] truncate">{stats.currentArea}</span>
      </div>

      {/* TOP-RIGHT CPM Action Icons: Cam / Settings / Pause + Headlight / Signal / Hazard + Horn */}
      <div className="pointer-events-auto fixed top-3 right-3 sm:top-4 sm:right-4 pt-safe flex flex-col items-end gap-1.5 sm:gap-2">
        {/* Row 1 */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <CpmCircleBtn
            label={stats.freeCam ? 'Driver View' : 'Free Camera'}
            active={stats.freeCam}
            onClick={onToggleFreeCam}
          >
            {stats.freeCam ? (
              <Footprints className="h-4 w-4 sm:h-5 sm:w-5" />
            ) : (
              <DriverFaceCamIcon />
            )}
          </CpmCircleBtn>

          <CpmCircleBtn
            label="Drive Settings"
            active={hudModal === 'settings'}
            onClick={() => setHudModal((m) => (m === 'settings' ? null : 'settings'))}
          >
            <Settings className="h-4 w-4 sm:h-5 sm:w-5" />
          </CpmCircleBtn>

          <CpmCircleBtn
            label="Pause Menu"
            active={hudModal === 'pause'}
            onClick={() => setHudModal((m) => (m === 'pause' ? null : 'pause'))}
          >
            <Pause className="h-4 w-4 sm:h-5 sm:w-5" />
          </CpmCircleBtn>
        </div>

        {/* Row 2 */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {capabilities.hasHighBeamLights && (
            <CpmCircleBtn
              label="High Beam Headlights"
              active={highBeam}
              onClick={handleToggleHighBeam}
            >
              <HeadlightBeamIcon highBeam />
            </CpmCircleBtn>
          )}
          {capabilities.hasTurnSignals && (
            <CpmCircleBtn
              label="Toggle Indicators"
              blinkActive={leftLampLit || rightLampLit}
              onClick={() => {
                const anyOn = leftSignal || rightSignal;
                setLeftSignal(!anyOn);
                setRightSignal(!anyOn);
              }}
            >
              <SignalSwapIcon />
            </CpmCircleBtn>
          )}
          {capabilities.hasHazardLights && (
            <CpmCircleBtn
              label="Hazard Lights"
              blinkActive={hazardLampLit}
              active={hazardOn}
              onClick={() => setHazardOn((v) => !v)}
            >
              <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5" />
            </CpmCircleBtn>
          )}
        </div>

        {/* Row 3 */}
        {capabilities.hasHorn && (
          <div className="flex items-center">
            <CpmCircleBtn
              label="Horn"
              active={hornActive}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                handleToggleHorn(true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                handleToggleHorn(false);
              }}
            >
              <HornBugleIcon />
            </CpmCircleBtn>
          </div>
        )}
      </div>

      {/* Subtle transient status notice */}
      {hudNotice && (
        <div className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 rounded border border-white/20 bg-black/75 px-3 py-1 text-[11px] font-semibold tracking-wide text-white shadow">
          {hudNotice}
        </div>
      )}

      {/* BOTTOM CPM DRIVING CLUSTER (shown when not in Free Cam) */}
      {!stats.freeCam && (
        <div className="pointer-events-none fixed inset-x-0 bottom-1.5 sm:bottom-3 pb-safe flex items-end justify-between px-2 sm:px-5 gap-1">
          {/* BOTTOM-LEFT: Turn Arrows + Interactive Rotatable Steering Wheel + Headlights & Signal Bar */}
          {capabilities.hasSteerableFrontWheels && (
            <div className="pointer-events-auto flex flex-col items-center gap-1 sm:gap-1.5">
              {/* Top Flanking Left / Right Indicator Buttons + Wheel */}
              <div className="relative flex items-center justify-center">
                {capabilities.hasTurnSignals && (
                  <CpmCircleBtn
                    label="Left Turn Signal"
                    blinkActive={leftLampLit}
                    active={leftSignal}
                    onClick={() => {
                      setLeftSignal((v) => !v);
                      setRightSignal(false);
                    }}
                    className="absolute -top-1 -left-1 z-10 h-7 w-7 sm:h-9 sm:w-9"
                  >
                    <ArrowLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  </CpmCircleBtn>
                )}

                {capabilities.hasTurnSignals && (
                  <CpmCircleBtn
                    label="Right Turn Signal"
                    blinkActive={rightLampLit}
                    active={rightSignal}
                    onClick={() => {
                      setRightSignal((v) => !v);
                      setLeftSignal(false);
                    }}
                    className="absolute -top-1 -right-1 z-10 h-7 w-7 sm:h-9 sm:w-9"
                  >
                    <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  </CpmCircleBtn>
                )}

                {/* Interactive Steering Wheel (Drag left/right -> Zero-lag tire steer) */}
                <div
                  ref={wheelRef}
                  role="slider"
                  aria-label="Steering wheel"
                  aria-valuemin={-100}
                  aria-valuemax={100}
                  onPointerDown={handleWheelPointerDown}
                  onPointerMove={handleWheelPointerMove}
                  onPointerUp={handleWheelPointerUp}
                  onPointerCancel={handleWheelPointerUp}
                  onLostPointerCapture={handleWheelPointerUp}
                  className="relative h-[108px] w-[108px] sm:h-[138px] sm:w-[138px] md:h-[154px] md:w-[154px] cursor-grab active:cursor-grabbing touch-none"
                >
                  <div ref={wheelInnerRef} className="h-full w-full will-change-transform">
                    <SteeringWheelGraphic />
                  </div>
                </div>
              </div>

              {/* Under-Wheel Lights & Turn-Signal Bar */}
              <div className="flex items-center gap-1.5 sm:gap-2">
                {capabilities.hasLowBeamLights && (
                  <CpmCircleBtn
                    label="Toggle Low Beams"
                    active={lowBeam}
                    onClick={handleToggleLowBeam}
                    className="h-7 w-7 sm:h-8 sm:w-8"
                  >
                    <HeadlightBeamIcon highBeam={false} className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  </CpmCircleBtn>
                )}

                {(capabilities.hasTurnSignals || capabilities.hasHazardLights) && (
                  <div className="flex h-7 sm:h-8 items-center overflow-hidden rounded-full border border-white/30 bg-black/50 text-white">
                    {capabilities.hasTurnSignals && (
                      <button
                        type="button"
                        aria-label="Signal Left"
                        onClick={() => {
                          setLeftSignal((v) => !v);
                          setRightSignal(false);
                        }}
                        className={`flex h-full w-7 sm:w-8 items-center justify-center transition-colors ${
                          leftLampLit ? 'bg-amber-500/40 text-amber-300' : 'hover:bg-white/10'
                        }`}
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {capabilities.hasHazardLights && (
                      <button
                        type="button"
                        aria-label="Hazards"
                        onClick={() => setHazardOn((v) => !v)}
                        className={`flex h-full w-7 sm:w-8 items-center justify-center border-x border-white/20 transition-colors ${
                          hazardLampLit ? 'bg-amber-500/40 text-amber-300' : 'hover:bg-white/10'
                        }`}
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {capabilities.hasTurnSignals && (
                      <button
                        type="button"
                        aria-label="Signal Right"
                        onClick={() => {
                          setRightSignal((v) => !v);
                          setLeftSignal(false);
                        }}
                        className={`flex h-full w-7 sm:w-8 items-center justify-center transition-colors ${
                          rightLampLit ? 'bg-amber-500/40 text-amber-300' : 'hover:bg-white/10'
                        }`}
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {capabilities.hasHighBeamLights && (
                  <CpmCircleBtn
                    label="Toggle High Beams"
                    active={highBeam}
                    onClick={handleToggleHighBeam}
                    className="h-7 w-7 sm:h-8 sm:w-8"
                  >
                    <HeadlightBeamIcon highBeam className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  </CpmCircleBtn>
                )}
              </div>
            </div>
          )}

          {/* BOTTOM-CENTER: ENGINE START, Real-Time Tachometer + Speedometer, Damage/Repair, Mini Pedals, Handbrake, Shifter & Car Doors/Hood/Boot */}
          <div className="pointer-events-auto flex items-end gap-1.5 sm:gap-2.5">
            {/* CPM Engine Start / Stop Push-Button */}
            <div className="flex flex-col items-center gap-1">
              {stats.vehicleHealth < 100 && (
                <button
                  type="button"
                  onClick={() => {
                    onRepairVehicle();
                    showNotice('Vehicle Repaired (100%)');
                  }}
                  aria-label="Repair vehicle damage"
                  className="flex items-center gap-1 rounded-full border border-amber-400/70 bg-amber-950/85 px-2 py-0.5 font-display text-[10px] font-bold uppercase text-amber-200 shadow hover:bg-amber-900"
                >
                  <Wrench className="h-3 w-3" />
                  <span>{stats.vehicleHealth}% Fix</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onToggleIgnition();
                }}
                aria-label={
                  stats.engineState === 'running'
                    ? 'Stop Engine'
                    : stats.engineState === 'cranking'
                      ? 'Engine Cranking'
                      : 'Start Engine'
                }
                className={`flex h-12 w-12 sm:h-14 sm:w-14 flex-col items-center justify-center rounded-full border-2 font-display transition-all active:scale-95 ${
                  stats.engineState === 'running'
                    ? 'border-emerald-400 bg-emerald-950/75 text-emerald-200 shadow-[0_0_14px_rgba(16,185,129,0.5)]'
                    : stats.engineState === 'cranking'
                      ? 'animate-pulse border-amber-400 bg-amber-950/80 text-amber-200 shadow-[0_0_14px_rgba(245,158,11,0.5)]'
                      : 'animate-pulse border-rose-400 bg-black/80 text-white shadow-[0_0_14px_rgba(244,63,94,0.45)] hover:border-emerald-400'
                }`}
              >
                <Power className="h-4 w-4 sm:h-5 sm:w-5" />
                <span className="mt-0.5 text-[7px] sm:text-[8px] font-extrabold tracking-wider uppercase leading-none">
                  {stats.engineState === 'running'
                    ? 'STOP'
                    : stats.engineState === 'cranking'
                      ? 'CRANK'
                      : 'START'}
                </span>
              </button>
            </div>

            {/* Analog Tachometer (0-8) + Digital KM/H Speedometer + PRND + Chassis Health Bar */}
            <div className="relative flex flex-col gap-1 rounded-xl border border-white/15 bg-black/75 px-2 py-1.5">
              <div className="flex items-end gap-1">
                <div className="relative h-[86px] w-[86px] sm:h-[108px] sm:w-[108px]">
                  <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
                    {/* Outer gauge track */}
                    <path
                      d="M 18 78 A 42 42 0 1 1 82 78"
                      fill="none"
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                    />
                    {/* Redline zone 7-8 */}
                    <path
                      d="M 88 45 A 42 42 0 0 1 82 78"
                      fill="none"
                      stroke="#ef4444"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                    />
                    {/* Tick numbers 0..8 */}
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
                      const deg = -220 + (n / 8) * 240;
                      const rad = (deg * Math.PI) / 180;
                      const tx = 50 + Math.cos(rad) * 32;
                      const ty = 50 + Math.sin(rad) * 32;
                      return (
                        <text
                          key={n}
                          x={tx}
                          y={ty + 2.5}
                          textAnchor="middle"
                          fontSize="7.5"
                          fontWeight="700"
                          fill={n >= 7 ? '#f87171' : '#e2e8f0'}
                        >
                          {n}
                        </text>
                      );
                    })}
                    {/* Rotating live RPM needle */}
                    <line
                      ref={needleRef}
                      x1="50"
                      y1="54"
                      x2="50"
                      y2="16"
                      stroke="#ffffff"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      transform="rotate(-130 50 50)"
                    />
                    <circle cx="50" cy="50" r="4" fill="#e2e8f0" />
                  </svg>

                  {/* Digital KM/H Speedometer readout + Gear indicator */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-1.5 flex flex-col items-center leading-none">
                    <div className="flex items-baseline gap-1">
                      <span
                        ref={speedTextRef}
                        className="font-display text-sm sm:text-base font-extrabold tabular-nums text-white"
                      >
                        {stats.speedKmh}
                      </span>
                      <span className="text-[7px] sm:text-[8px] font-bold text-slate-300 uppercase">
                        KM/H
                      </span>
                    </div>
                    <span
                      ref={gearBadgeRef}
                      className="mt-0.5 rounded bg-white/15 px-1.5 py-[1px] font-display text-[9px] font-bold tabular-nums text-sky-300"
                    >
                      {stats.gearLabel}
                    </span>
                  </div>
                </div>

                {/* PRND Strip beside Dial (visible on all screen sizes so user can tap D immediately) */}
                <div className="flex flex-col items-center justify-between gap-0.5 rounded border border-white/25 bg-black/65 px-1 py-1 font-display text-[11px] font-extrabold leading-tight">
                  {(['P', 'R', 'N', 'D'] as const).map((g) => {
                    const isCur = gear === g || (g === 'D' && gear === 'M');
                    const cueDrive =
                      g === 'D' && gear === 'P' && stats.engineState === 'running';
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => handleCycleGear(g)}
                        className={`min-w-[22px] rounded px-1 py-0.5 transition-colors ${
                          isCur
                            ? 'bg-red-500/25 text-red-400 scale-105'
                            : cueDrive
                              ? 'animate-pulse bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/70'
                              : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {g}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Thin live chassis integrity bar */}
              <div className="h-1 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className={`h-full transition-all ${
                    stats.vehicleHealth > 60
                      ? 'bg-emerald-400'
                      : stats.vehicleHealth > 30
                        ? 'bg-amber-400'
                        : 'bg-rose-500'
                  }`}
                  style={{ width: `${stats.vehicleHealth}%` }}
                />
              </div>
            </div>

            {/* 4WD / 2H Transfer Case Dial */}
            {capabilities.hasDrivetrainSwitch && (
              <div className="hidden md:flex flex-col items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const next =
                      DRIVE_TRAINS[
                        (DRIVE_TRAINS.indexOf(driveTrain) + 1) % DRIVE_TRAINS.length
                      ];
                    setDriveTrain(next);
                    showNotice(`Drivetrain: ${next}`);
                  }}
                  aria-label={`Drivetrain ${driveTrain}`}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/35 bg-black/55 font-display text-xs font-extrabold text-white hover:bg-black/75 active:scale-95"
                >
                  {driveTrain}
                </button>
              </div>
            )}

            {/* Mini Live Pedal Travel Pair (hidden on smallest phones to preserve space) */}
            <div className="hidden lg:flex items-end gap-1.5 pb-1 opacity-85" aria-hidden="true">
              <div className="flex h-9 w-4 flex-col justify-end overflow-hidden rounded-sm border border-white/35 bg-black/45 p-0.5">
                <div
                  className={`w-full rounded-[1px] transition-colors ${
                    brakePressed ? 'h-full bg-red-400' : 'h-2 bg-white/40'
                  }`}
                />
              </div>
              <div className="flex h-10 w-3.5 flex-col justify-end overflow-hidden rounded-sm border border-white/35 bg-black/45 p-0.5">
                <div
                  className={`w-full rounded-[1px] transition-colors ${
                    throttlePressed ? 'h-full bg-emerald-400' : 'h-2 bg-white/40'
                  }`}
                />
              </div>
            </div>

            {/* Interactive Handbrake Lever */}
            {capabilities.hasHandbrake && (
              <button
                type="button"
                onClick={handleToggleHandbrake}
                aria-label="Handbrake"
                title="Handbrake"
                className={`flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-lg border transition-all active:scale-95 ${
                  handbrakeOn
                    ? 'border-red-400 bg-red-500/30 text-red-200'
                    : 'border-white/25 bg-black/45 text-white/90 hover:bg-black/65'
                }`}
              >
                <svg
                  viewBox="0 0 36 28"
                  fill="none"
                  className={`h-7 w-8 transition-transform ${handbrakeOn ? '-rotate-12' : 'rotate-6'}`}
                  aria-hidden="true"
                >
                  <path d="M5 23H29" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                  <path d="M8 18L24 9L26 12L10 21Z" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
                </svg>
              </button>
            )}

            {/* H-Gate / (+/- R / N / D) Interactive Shifter */}
            {capabilities.hasManualShifter && (
              <div className="flex items-center gap-1 rounded-lg border border-white/30 bg-black/55 p-1 text-white">
                <div className="flex flex-col gap-0.5">
                  <button
                    type="button"
                    aria-label="Shift up"
                    onClick={() => {
                      if (gear !== 'M') {
                        handleCycleGear('M');
                      } else {
                        const next = Math.min(8, manualGear + 1);
                        setManualGear(next);
                        onTouchChange({ manualGear: next });
                      }
                    }}
                    className="flex h-5 w-5 items-center justify-center rounded bg-white/10 text-[10px] font-bold hover:bg-white/20"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Shift down"
                    onClick={() => {
                      if (gear !== 'M') {
                        handleCycleGear('R');
                      } else {
                        const next = Math.max(1, manualGear - 1);
                        setManualGear(next);
                        onTouchChange({ manualGear: next });
                      }
                    }}
                    className="flex h-5 w-5 items-center justify-center rounded bg-white/10 text-[10px] font-bold hover:bg-white/20"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleCycleGear()}
                  aria-label={`Gear selector (${gear})`}
                  className="flex h-10 w-8 sm:w-9 flex-col items-center justify-center rounded border border-white/20 bg-white/10 font-display text-xs font-extrabold hover:bg-white/20"
                >
                  <span>{gear === 'M' ? `M${manualGear}` : gear}</span>
                </button>
              </div>
            )}

            {/* Door Lock Toggle */}
            {capabilities.hasDoorLocks && (
              <CpmCircleBtn
                label={doorsLocked ? 'Unlock Doors' : 'Lock Doors'}
                active={!doorsLocked}
                onClick={() => {
                  const next = !doorsLocked;
                  setDoorsLocked(next);
                  showNotice(next ? 'Doors Locked' : 'Doors Unlocked');
                }}
                className="hidden sm:flex h-9 w-9"
              >
                {doorsLocked ? <Lock className="h-4 w-4" /> : <LockOpen className="h-4 w-4" />}
              </CpmCircleBtn>
            )}

            {/* Dynamic Per-Car Feature Buttons (rendered automatically when uploaded car possesses them!) */}
            {capabilities.hasSiren && (
              <CpmCircleBtn
                label="Police Siren"
                active={sirenOn}
                onClick={() => setSirenOn((v) => !v)}
                className="h-9 w-9"
              >
                <Siren className="h-4 w-4" />
              </CpmCircleBtn>
            )}
            {capabilities.hasOpeningHood && (
              <CpmCircleBtn
                label="Open / Close Hood"
                active={hoodOpen}
                onClick={handleToggleHood}
                className="hidden sm:flex h-9 w-9"
              >
                <span className="font-display text-[9px] font-extrabold">HOOD</span>
              </CpmCircleBtn>
            )}
            {capabilities.hasOpeningTrunk && (
              <CpmCircleBtn
                label="Open / Close Boot"
                active={trunkOpen}
                onClick={handleToggleTrunk}
                className="hidden sm:flex h-9 w-9"
              >
                <Unlock className="h-4 w-4" />
              </CpmCircleBtn>
            )}
            {capabilities.hasFlyingWings && (
              <CpmCircleBtn
                label="Deploy Flight Wings"
                active={wingsDeployed}
                onClick={() => setWingsDeployed((v) => !v)}
                className="h-9 w-9"
              >
                <Wind className="h-4 w-4" />
              </CpmCircleBtn>
            )}
          </div>

          {/* BOTTOM-RIGHT: Camera / Car / Sport + Parking Brake (P) / Nitrous + Brake & Accelerator Pedals */}
          <div className="pointer-events-auto flex items-end gap-1.5 sm:gap-2.5">
            {/* Left helper stack next to Brake Pedal: (P) + Nitrous */}
            <div className="flex flex-col items-end gap-1.5 sm:gap-2">
              <div className="flex items-center gap-1.5">
                {capabilities.hasParkingBrake && (
                  <CpmCircleBtn
                    label="Parking Brake (P)"
                    danger
                    active={parkingBrakeOn}
                    onClick={handleToggleParkingBrake}
                    className="h-8 w-8 sm:h-9 sm:w-9"
                  >
                    <span className="font-display text-[11px] font-extrabold">(P)</span>
                  </CpmCircleBtn>
                )}

                {capabilities.hasNitrous && (
                  <CpmCircleBtn
                    label="Nitrous Boost"
                    active={boostActive}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setBoostActive(true);
                      onTouchChange({ boost: true });
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      setBoostActive(false);
                      onTouchChange({ boost: false });
                    }}
                    className="h-8 w-8 sm:h-9 sm:w-9"
                  >
                    <NitroBottleIcon className="h-4 w-4" />
                  </CpmCircleBtn>
                )}
              </div>

              {/* Wide Horizontal Brake Pedal */}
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
                className={`flex h-12 w-16 sm:h-14 sm:w-20 items-center justify-center rounded-lg border-2 transition-transform touch-none ${
                  brakePressed
                    ? 'scale-95 border-red-400 bg-red-950/60 shadow-inner'
                    : 'border-white/65 bg-black/50 hover:bg-black/65 shadow-lg'
                }`}
              >
                <svg viewBox="0 0 64 40" className="h-8 w-12 text-white/85" aria-hidden="true">
                  <rect x="3" y="3" width="58" height="34" rx="5" fill="none" stroke="currentColor" strokeWidth="2.4" />
                  <path d="M14 10L11 30M23 10L20 30M32 10L29 30M41 10L38 30M50 10L47 30" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            {/* Right Stack above Gas Pedal: Camera Switch, Car Doors, Sport (S) + Tall Gas Pedal */}
            <div className="flex flex-col items-end gap-1.5">
              <div className="flex flex-col items-end gap-1">
                <CpmCircleBtn
                  label="Switch Camera View"
                  active={driveCameraIdx !== 0}
                  onClick={() => {
                    const next = (driveCameraIdx + 1) % 3;
                    setDriveCameraIdx(next);
                    onTouchChange({ driveCameraIdx: next });
                    showNotice(
                      next === 0 ? 'Chase Camera' : next === 1 ? 'Wide Chase' : 'Driver Hood View',
                    );
                  }}
                  className="h-8 w-8 sm:h-9 sm:w-9"
                >
                  <Video className="h-4 w-4" />
                </CpmCircleBtn>

                <div className="flex items-center gap-1">
                  <CpmCircleBtn
                    label={capabilities.hasOpeningDoors ? 'Open / Close Doors' : 'Vehicle Status'}
                    active={doorsOpen}
                    onClick={() => {
                      if (capabilities.hasOpeningDoors) {
                        handleToggleDoors();
                      } else {
                        showNotice(`${stats.vehicleLabel} · ${stats.vehicleHealth}% Hull`);
                      }
                    }}
                    className="h-8 w-8 sm:h-9 sm:w-9"
                  >
                    <Car className="h-4 w-4" />
                  </CpmCircleBtn>

                  {capabilities.hasSportMode && (
                    <CpmCircleBtn
                      label="Sport Mode"
                      active={sportMode}
                      onClick={() => {
                        const next = !sportMode;
                        setSportMode(next);
                        onTouchChange({ sportMode: next });
                        showNotice(next ? 'Sport Calibration Active' : 'Normal Calibration');
                      }}
                      className="h-8 w-8 sm:h-9 sm:w-9"
                    >
                      <span className="font-display text-xs font-extrabold">S</span>
                    </CpmCircleBtn>
                  )}
                </div>
              </div>

              {/* Tall Vertical Accelerator / Gas Pedal */}
              <button
                type="button"
                aria-label="Accelerator pedal"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  engineRef.current?.unlockAudioOnGesture();
                  if (stats.engineState === 'off') {
                    showNotice('Tap START to crank engine');
                  } else if (gear === 'P') {
                    showNotice('In PARK (P) — Tap D to drive');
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
                className={`flex h-20 w-12 sm:h-24 sm:w-14 items-center justify-center rounded-lg border-2 transition-transform touch-none ${
                  throttlePressed
                    ? 'scale-95 border-emerald-400 bg-emerald-950/55 shadow-inner'
                    : 'border-white/70 bg-black/50 hover:bg-black/65 shadow-lg'
                }`}
              >
                <svg viewBox="0 0 42 74" className="h-16 w-10 text-white/90" aria-hidden="true">
                  <path
                    d="M6 6C6 4.3 7.3 3 9 3H33C34.7 3 36 4.3 36 6V68C36 69.7 34.7 71 33 71H11C8.2 71 6 68.8 6 66V38L10 34V18L6 14V6Z"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.3"
                  />
                  <path d="M14 11L12 29M21 11L19 29M28 11L26 29" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M14 42L12 63M21 42L19 63M28 42L26 63" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Free Cam Quick Bar so user can return to Driver Controls or Garage */}
      {stats.freeCam && (
        <div className="pointer-events-auto fixed bottom-4 right-4 pb-safe flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleFreeCam}
            className="flex items-center gap-1.5 rounded border border-sky-400 bg-sky-500 px-3.5 py-2 font-display text-xs font-bold uppercase tracking-wide text-slate-950 shadow-lg"
          >
            <Camera className="h-4 w-4" />
            <span>Back to Controls</span>
          </button>
          <button
            type="button"
            onClick={onReturnToGarage}
            className="flex items-center gap-1.5 rounded border border-white/25 bg-black/75 px-3.5 py-2 font-display text-xs font-bold uppercase tracking-wide text-white shadow-lg"
          >
            <Wrench className="h-4 w-4 text-amber-400" />
            <span>Garage</span>
          </button>
        </div>
      )}

      {/* Pause / Menu / Settings Modal */}
      {hudModal && (
        <div
          className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setHudModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-lg border border-white/20 bg-slate-900/95 p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-display text-base font-extrabold uppercase tracking-wider">
                {hudModal === 'pause'
                  ? 'Paused'
                  : hudModal === 'settings'
                    ? 'Drive Settings'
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
                <p className="text-[11px] uppercase tracking-wider text-slate-400">Location</p>
                <p className="font-display font-bold text-white">{stats.currentArea}</p>
              </div>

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
                  {stats.freeCam ? 'Return to Driving Controls' : 'Free Orbit Camera'}
                </span>
                <RotateCcw className="h-3.5 w-3.5 text-slate-300" />
              </button>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setHudModal(null)}
                  className="flex items-center justify-center gap-1.5 rounded bg-[#135b8d] py-2 font-display text-xs font-bold uppercase tracking-wide text-white hover:bg-[#1972b0]"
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
