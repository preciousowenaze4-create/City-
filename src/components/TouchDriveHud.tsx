import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Play,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { carAudioEngine } from '../world/carAudioEngine';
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

const DRIVE_TRAIN_MODES: readonly DriveTrainMode[] = ['4H', '4L', '2H', 'AWD'];

type DriveStep =
  | { kind: 'mode'; gear: GearMode; sport: boolean; label: string }
  | { kind: 'seq'; manualGear: number; label: string };

const DRIVE_STEPS: readonly DriveStep[] = [
  { kind: 'mode', gear: 'P', sport: false, label: 'P' },
  { kind: 'mode', gear: 'R', sport: false, label: 'R' },
  { kind: 'mode', gear: 'N', sport: false, label: 'N' },
  { kind: 'mode', gear: 'D', sport: false, label: 'D' },
  { kind: 'mode', gear: 'D', sport: true, label: 'S' },
  { kind: 'seq', manualGear: 1, label: '1' },
  { kind: 'seq', manualGear: 2, label: '2' },
  { kind: 'seq', manualGear: 3, label: '3' },
  { kind: 'seq', manualGear: 4, label: '4' },
  { kind: 'seq', manualGear: 5, label: '5' },
  { kind: 'seq', manualGear: 6, label: '6' },
  { kind: 'seq', manualGear: 7, label: '7' },
  { kind: 'seq', manualGear: 8, label: '8' },
];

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

  // Transmission & Driving Modes
  const [gear, setGear] = useState<GearMode>('P');
  const [manualGear, setManualGear] = useState(1);
  const [sportActive, setSportActive] = useState(true);
  const [gearRailOpen, setGearRailOpen] = useState(false);
  const [driveTrain, setDriveTrain] = useState<DriveTrainMode>(stats.driveTrain);
  const [handbrakeOn, setHandbrakeOn] = useState(false);
  const [cruiseControl, setCruiseControl] = useState(false);
  const [driftAssist, setDriftAssist] = useState(true);
  const [raceMode, setRaceMode] = useState(false);
  const [driveCameraIdx, setDriveCameraIdx] = useState(0);

  // Doors & Lock
  const [doorsLocked, setDoorsLocked] = useState(false);
  const [doorsOpen, setDoorsOpen] = useState(false);

  // Modals & Interactive Presses
  const [hudModal, setHudModal] = useState<'menu' | 'settings' | 'phone' | null>(null);
  const [hudNotice, setHudNotice] = useState<string | null>(null);
  const [throttlePressed, setThrottlePressed] = useState(false);
  const [brakePressed, setBrakePressed] = useState(false);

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

  // Gear hold-and-swipe refs
  const gearRailRef = useRef<HTMLDivElement | null>(null);
  const gearPointerIdRef = useRef<number | null>(null);
  const gearDragStartYRef = useRef(0);
  const gearDragMovedRef = useRef(false);
  const gearWasOpenOnDownRef = useRef(false);
  const gearLastSwipeLabelRef = useRef<string | null>(null);

  // Direct DOM refs for 60fps gauge updates
  const needleRef = useRef<SVGGElement | null>(null);
  const speedTextRef = useRef<SVGTextElement | null>(null);
  const gearTextRef = useRef<SVGTextElement | null>(null);
  const centerGearBadgeRef = useRef<SVGTextElement | null>(null);
  const centerGearTextRef = useRef<string>('P');
  const keySteerRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false });

  centerGearTextRef.current =
    gear === 'M' ? String(manualGear) : sportActive && gear === 'D' ? 'S' : gear;

  const showNotice = (text: string) => {
    setHudNotice(text);
  };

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

  // Keyboard steer listeners (A/D/Arrows) + Horn (H)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') keySteerRef.current.left = true;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keySteerRef.current.right = true;
      if (e.code === 'KeyH' && !e.repeat) {
        setHornActive(true);
        vehicleHornAudio.setActive(true);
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

      // Visual steering wheel rotation (matches full ±165° CPM lock-to-lock)
      const keyDelta =
        (keySteerRef.current.right ? 1 : 0) - (keySteerRef.current.left ? 1 : 0);
      const visualSteer = Math.max(-1, Math.min(1, steerValueRef.current + keyDelta * 0.75));
      if (wheelInnerRef.current) {
        wheelInnerRef.current.style.transform = `rotate(${(visualSteer * MAX_STEER_WHEEL_DEG).toFixed(1)}deg)`;
      }

      // Update Analog Tachometer needle & Digital Speedometer display
      const telemetry = engineRef.current?.getDriveTelemetry();
      if (telemetry) {
        const rpmNorm = Math.max(0, Math.min(1, telemetry.rpm / 9000));
        const angleDeg = TACH_START_DEG + rpmNorm * (TACH_END_DEG - TACH_START_DEG);
        if (needleRef.current) {
          needleRef.current.setAttribute(
            'transform',
            `rotate(${angleDeg.toFixed(1)} ${TACH_CX} ${TACH_CY})`,
          );
        }
        if (speedTextRef.current) {
          const spd = Math.round(telemetry.speedKmh);
          speedTextRef.current.textContent = String(spd).padStart(3, '0');
        }
        if (gearTextRef.current) {
          const shortGear = telemetry.gearLabel.startsWith('D')
            ? telemetry.gearLabel.slice(1)
            : telemetry.gearLabel;
          gearTextRef.current.textContent = shortGear;
        }
        if (centerGearBadgeRef.current) {
          centerGearBadgeRef.current.textContent = centerGearTextRef.current;
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [engineRef, onTouchChange]);

  // CPM Circular Steering Wheel drag handlers (clockwise around center = right, CCW = left)
  const handleWheelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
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
          Math.min(1, steerValueRef.current + deltaRad / maxWheelRad),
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
        Math.min(1, steerValueRef.current + moveX / Math.max(45, radius * 1.15)),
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

  // Drive Mode / Gear Shift Handlers
  const applyDriveStep = (step: DriveStep, keepOpen = false) => {
    if (step.kind === 'seq') {
      setGear('M');
      setManualGear(step.manualGear);
      setSportActive(true);
      onTouchChange({
        gear: 'M',
        manualGear: step.manualGear,
        sportMode: true,
        handbrake: false,
      });
      if (!keepOpen) setGearRailOpen(false);
      showNotice(`Gear: M${step.manualGear}`);
      return;
    }

    setGear(step.gear);
    setSportActive(step.sport);
    onTouchChange({
      gear: step.gear,
      sportMode: step.sport,
      handbrake: step.gear === 'P' ? true : handbrakeOn,
    });
    if (!keepOpen) setGearRailOpen(false);
    showNotice(
      step.sport ? 'Sport Drive (S)' : `Gear: ${step.gear}`,
    );
  };

  const currentStepIndex = DRIVE_STEPS.findIndex((step) => {
    if (gear === 'M') {
      return step.kind === 'seq' && step.manualGear === manualGear;
    }
    if (gear === 'D') {
      return step.kind === 'mode' && step.gear === 'D' && step.sport === sportActive;
    }
    return step.kind === 'mode' && step.gear === gear;
  });

  const handleStepGear = (delta: 1 | -1) => {
    const idx = currentStepIndex >= 0 ? currentStepIndex : 4;
    const nextIdx = Math.max(0, Math.min(DRIVE_STEPS.length - 1, idx + delta));
    applyDriveStep(DRIVE_STEPS[nextIdx], true);
  };

  const SWIPE_GEAR_SLOTS: readonly Extract<DriveStep, { kind: 'mode' }>[] = [
    { kind: 'mode', gear: 'D', sport: true, label: 'S' },
    { kind: 'mode', gear: 'D', sport: false, label: 'D' },
    { kind: 'mode', gear: 'N', sport: false, label: 'N' },
    { kind: 'mode', gear: 'R', sport: false, label: 'R' },
    { kind: 'mode', gear: 'P', sport: false, label: 'P' },
  ];

  const handleGearPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    gearPointerIdRef.current = e.pointerId;
    gearDragStartYRef.current = e.clientY;
    gearDragMovedRef.current = false;
    gearWasOpenOnDownRef.current = gearRailOpen;
    gearLastSwipeLabelRef.current = null;
    if (!gearRailOpen) {
      setGearRailOpen(true);
    }
  };

  const handleGearPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (gearPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    const dyFromStart = gearDragStartYRef.current - e.clientY;
    if (Math.abs(dyFromStart) > 6) {
      gearDragMovedRef.current = true;
    }
    if (!gearDragMovedRef.current) return;

    const railEl = gearRailRef.current;
    let slotIdx = 4;
    if (railEl) {
      const rect = railEl.getBoundingClientRect();
      if (rect.height > 8) {
        const rel = Math.max(0, Math.min(0.999, (e.clientY - rect.top) / rect.height));
        slotIdx = Math.floor(rel * SWIPE_GEAR_SLOTS.length);
      }
    } else {
      // Fallback upward swipe step spacing if rail hasn't measured yet
      slotIdx = Math.max(0, Math.min(4, 4 - Math.floor(Math.max(0, dyFromStart) / 26)));
    }

    const chosen = SWIPE_GEAR_SLOTS[slotIdx];
    if (chosen && gearLastSwipeLabelRef.current !== chosen.label) {
      gearLastSwipeLabelRef.current = chosen.label;
      applyDriveStep(chosen, true);
    }
  };

  const handleGearPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (gearPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    gearPointerIdRef.current = null;
    if (gearDragMovedRef.current) {
      setGearRailOpen(false);
    } else if (gearWasOpenOnDownRef.current) {
      setGearRailOpen(false);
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
    const curIdx = DRIVE_TRAIN_MODES.indexOf(driveTrain);
    const next = DRIVE_TRAIN_MODES[(curIdx + 1) % DRIVE_TRAIN_MODES.length];
    setDriveTrain(next);
    onTouchChange({ driveTrain: next });
    showNotice(`Drivetrain: ${next}`);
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

  const isRearDriven = driveTrain === '2H' || driveTrain === '4H' || driveTrain === '4L' || driveTrain === 'AWD';
  const isFrontDriven = driveTrain === '4H' || driveTrain === '4L' || driveTrain === 'AWD';

  const iconBtnShadow = 'drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden font-sans">
      {/* =========================================================================
          TOP-LEFT UTILITY ICONS (Beside Compact Circular Mini-Map)
         ========================================================================= */}
      <div className="pointer-events-auto fixed top-[max(env(safe-area-inset-top),6px)] left-[calc(max(env(safe-area-inset-left),10px)+70px)] sm:left-[calc(max(env(safe-area-inset-left),10px)+78px)] md:left-[calc(max(env(safe-area-inset-left),10px)+90px)] flex flex-col gap-1.5 sm:gap-2">
        {/* Row 1: Road/Lane View | Racing Flags | Menu */}
        <div className="flex items-center gap-2.5 sm:gap-3.5">
          <button
            type="button"
            aria-label="Road and lane assist"
            onClick={() => {
              const next = !cruiseControl;
              setCruiseControl(next);
              onTouchChange({ cruiseControl: next });
              showNotice(next ? 'Lane / Cruise Assist On' : 'Lane / Cruise Assist Off');
            }}
            className={`flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center transition-transform active:scale-90 ${iconBtnShadow} ${
              cruiseControl ? 'text-sky-300' : 'text-white/90 hover:text-white'
            }`}
          >
            {/* / A \ Highway lane icon */}
            <svg viewBox="0 0 28 24" className="h-5 w-5" fill="none">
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
              setRaceMode(next);
              if (next) {
                setSportActive(true);
                onTouchChange({ sportMode: true });
              }
              showNotice(next ? 'Race Mode Active' : 'Street Mode');
            }}
            className={`flex h-6 w-7 sm:h-7 sm:w-8 items-center justify-center transition-transform active:scale-90 ${iconBtnShadow} ${
              raceMode ? 'text-amber-300' : 'text-white/90 hover:text-white'
            }`}
          >
            {/* Crossed checkered racing flags */}
            <svg viewBox="0 0 32 24" className="h-5 w-6" fill="none">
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
            aria-label="Session menu"
            onClick={() => setHudModal((m) => (m === 'menu' ? null : 'menu'))}
            className={`flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center text-white/90 transition-transform active:scale-90 hover:text-white ${iconBtnShadow}`}
          >
            {/* 3-dot list menu */}
            <svg viewBox="0 0 26 22" className="h-5 w-5" fill="none">
              <circle cx="4.5" cy="5" r="1.7" fill="currentColor" />
              <line x1="9" y1="5" x2="22.5" y2="5" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
              <circle cx="4.5" cy="11" r="1.7" fill="currentColor" />
              <line x1="9" y1="11" x2="22.5" y2="11" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
              <circle cx="4.5" cy="17" r="1.7" fill="currentColor" />
              <line x1="9" y1="17" x2="22.5" y2="17" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Row 2: Headlight / Beam Toggle | Lane / Drift Assist */}
        <div className="flex items-center gap-2.5 sm:gap-3.5">
          <button
            type="button"
            aria-label="Toggle headlights"
            onClick={handleToggleLowBeam}
            className={`flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center transition-transform active:scale-90 ${iconBtnShadow} ${
              lowBeam ? 'text-emerald-300' : 'text-white/90 hover:text-white'
            }`}
          >
            <svg viewBox="0 0 28 24" className="h-5 w-5" fill="none">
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
            className={`flex h-6 w-7 sm:h-7 sm:w-8 items-center justify-center transition-transform active:scale-90 ${iconBtnShadow} ${
              driftAssist ? 'text-amber-300' : 'text-white/90 hover:text-white'
            }`}
          >
            <svg viewBox="0 0 30 24" className="h-5 w-6" fill="none">
              <path d="M10.5 4.5L5.5 19.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <path d="M19.5 4.5L24.5 19.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <path d="M15 4.8V8.5M15 11.5V15.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
              <path d="M4.5 7.5L8.2 9.5M25.5 7.5L21.8 9.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Row 3: Circular Speed / Timer Gauge Icon */}
        <div className="flex items-center">
          <button
            type="button"
            aria-label="Speed gauge and cruise"
            onClick={() => {
              const next = !cruiseControl;
              setCruiseControl(next);
              onTouchChange({ cruiseControl: next });
              showNotice(next ? 'Cruise Speed Lock On' : 'Cruise Speed Lock Off');
            }}
            className={`flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center transition-transform active:scale-90 ${iconBtnShadow} ${
              cruiseControl ? 'text-sky-300' : 'text-white/90 hover:text-white'
            }`}
          >
            <svg viewBox="0 0 26 26" className="h-5 w-5" fill="none">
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
        </div>
      </div>

      {/* =========================================================================
          TOP-RIGHT UTILITY ICONS (Avatar | Settings | Camera | Phone — NO CHAT)
         ========================================================================= */}
      <div className="pointer-events-auto fixed top-[max(env(safe-area-inset-top),6px)] right-[max(env(safe-area-inset-right),10px)] flex flex-col items-end gap-1.5 sm:gap-2">
        {/* Row 1: Character/Avatar | Settings Gear | Camera View */}
        <div className="flex items-center gap-2.5 sm:gap-3.5">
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

        {/* Row 2: Phone / Device Icon directly under camera */}
        <div className="flex items-center">
          <button
            type="button"
            aria-label="Player smartphone"
            onClick={() => setHudModal((m) => (m === 'phone' ? null : 'phone'))}
            className={`flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center text-white/90 transition-transform active:scale-90 hover:text-white ${iconBtnShadow}`}
          >
            <svg viewBox="0 0 22 28" className="h-5 w-5" fill="none">
              <rect x="4.5" y="2.5" width="13" height="23" rx="2.4" stroke="currentColor" strokeWidth="1.8" />
              <line x1="9" y1="5.2" x2="13" y2="5.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="8.2" y1="22.5" x2="13.8" y2="22.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      {/* Transient HUD notice pill */}
      {hudNotice && (
        <div className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 rounded border border-white/25 bg-black/65 px-3 py-1 text-xs font-semibold tracking-wide text-white shadow backdrop-blur-sm">
          {hudNotice}
        </div>
      )}

      {/* =========================================================================
          BOTTOM TRANSPARENT DRIVING HUD OVERLAY
         ========================================================================= */}
      {!stats.freeCam && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0.5 sm:bottom-1 pb-[max(calc(env(safe-area-inset-bottom)*0.3),2px)] pl-[max(env(safe-area-inset-left),8px)] pr-[max(env(safe-area-inset-right),8px)] flex items-end justify-between gap-1 sm:gap-2">
          {/* ---------------------------------------------------------------------
              BOTTOM-LEFT: STEERING WHEEL + TURN SIGNALS + HEADLIGHTS + BOTTOM PILL
             --------------------------------------------------------------------- */}
          <div className="pointer-events-auto flex flex-col items-center shrink-0">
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
                      : 'border-white/55 bg-black/25 text-white/90 hover:border-white/85'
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
                      : 'border-white/55 bg-black/25 text-white/90 hover:border-white/85'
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

              {/* Crisp Transparent Metallic Vector Steering Wheel (Preserved Size) */}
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
                    className="h-full w-full pointer-events-none drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]"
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

              {/* Bottom-Left Low Beam Headlight Button */}
              <button
                type="button"
                aria-label="Low beam headlights"
                aria-pressed={lowBeam}
                onClick={handleToggleLowBeam}
                className={`absolute -bottom-0.5 -left-1 sm:-bottom-1 sm:-left-1.5 z-10 flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full border transition-all active:scale-90 ${iconBtnShadow} ${
                  lowBeam
                    ? 'border-emerald-400 bg-emerald-500/25 text-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.8)]'
                    : 'border-white/50 bg-black/25 text-white/90 hover:border-white/85'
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
                    : 'border-white/50 bg-black/25 text-white/90 hover:border-white/85'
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
            <div className="mt-1 flex h-6 sm:h-6.5 w-26 sm:w-30 items-center justify-between rounded-full border border-white/55 bg-black/25 px-1.5 backdrop-blur-[1px] shadow-[0_2px_10px_rgba(0,0,0,0.45)]">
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
              BOTTOM CENTER-LEFT: COMPACT TRANSPARENT INSTRUMENT CLUSTER & 4H
             --------------------------------------------------------------------- */}
          <div className="pointer-events-auto flex items-end shrink-0">
            <div className="relative h-[66px] w-[120px] sm:h-[86px] sm:w-[156px] md:h-[106px] md:w-[192px]">
              <svg
                viewBox="0 0 280 156"
                className="h-full w-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.82)]"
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

                {/* Digital Speed Box [ 000 ] */}
                <rect
                  x="61"
                  y="108"
                  width="42"
                  height="15"
                  rx="2.5"
                  fill="rgba(148,163,184,0.28)"
                  stroke="rgba(226,232,240,0.45)"
                  strokeWidth="0.9"
                />
                <text
                  ref={speedTextRef}
                  x="82"
                  y="119.5"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="11.5"
                  fontWeight="800"
                  letterSpacing="1.6"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  000
                </text>

                {/* Compact Bottom Fuel / Temp Micro Arc & 70 readout */}
                <path
                  d={describeArc(82, 144, 15.5, -75, 42)}
                  stroke="rgba(226,232,240,0.75)"
                  strokeWidth="1.8"
                  strokeDasharray="1.8 1.8"
                />
                <path
                  d={describeArc(82, 144, 15.5, 45, 76)}
                  stroke="#ef4444"
                  strokeWidth="2.1"
                />
                <path
                  d="M79 144V136.5H84.5V144M80.5 138.2H83"
                  stroke="rgba(241,245,249,0.85)"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                />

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
                    stroke={handbrakeOn ? '#ef4444' : 'rgba(226,232,240,0.65)'}
                    strokeWidth="1.6"
                  />
                  <rect
                    x="22.5"
                    y="27"
                    width="9"
                    height="10"
                    rx="1.5"
                    fill={driveTrain === '4L' || driveTrain === 'AWD' ? 'rgba(239,68,68,0.5)' : 'rgba(239,68,68,0.28)'}
                    stroke="#ef4444"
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

              {/* Interactive (4H) Drivetrain Selector Badge */}
              <button
                type="button"
                aria-label={`Drivetrain mode ${driveTrain}`}
                onClick={handleCycleDriveTrain}
                className={`absolute right-0 top-[27%] flex h-6 w-6 sm:h-7 sm:w-7 md:h-8 md:w-8 items-center justify-center rounded-full border border-white/65 bg-black/25 font-display text-[8px] sm:text-[9px] md:text-[10px] font-extrabold tracking-tight text-white shadow-[0_2px_6px_rgba(0,0,0,0.6)] transition-transform active:scale-90 hover:border-white ${iconBtnShadow}`}
              >
                {driveTrain}
              </button>
            </div>
          </div>

          {/* ---------------------------------------------------------------------
              BOTTOM CENTER-RIGHT: PROFILE | IGNITION KEY | SOUND AUDIO | DOOR LOCK
             --------------------------------------------------------------------- */}
          <div className="pointer-events-auto flex items-end gap-2 sm:gap-3 pb-1 shrink-0">
            {/* Driver / Profile Toggle */}
            <button
              type="button"
              aria-label="Driver profile and door toggle"
              onClick={handleToggleDoors}
              className={`flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center transition-transform active:scale-90 ${iconBtnShadow} ${
                doorsOpen ? 'text-sky-300' : 'text-white/90 hover:text-white'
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
              className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-all active:scale-90 ${iconBtnShadow} ${
                stats.engineState === 'running'
                  ? 'text-emerald-300 drop-shadow-[0_0_12px_rgba(52,211,153,0.95)]'
                  : stats.engineState === 'cranking'
                    ? 'animate-pulse text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.95)]'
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
          </div>

          {/* ---------------------------------------------------------------------
              BOTTOM-RIGHT: SHIFTER/HANDBRAKE, BRAKE PEDAL, GAS PEDAL & SWIPE GEAR
             --------------------------------------------------------------------- */}
          <div className="pointer-events-auto relative flex items-end gap-1.5 sm:gap-2.5 shrink-0">
            {/* Handbrake / Shifter Lever + Wide Horizontal Brake Pedal */}
            <div className="flex flex-col items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                aria-label="Handbrake and parking lever"
                aria-pressed={handbrakeOn}
                onClick={handleToggleHandbrake}
                className={`flex h-5.5 w-5.5 sm:h-6.5 sm:w-6.5 items-center justify-center transition-all active:scale-90 ${iconBtnShadow} ${
                  handbrakeOn
                    ? 'text-red-400 drop-shadow-[0_0_10px_rgba(248,113,113,0.95)]'
                    : 'text-white/90 hover:text-white'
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

              {/* Wide Horizontal Brake Pedal Outline */}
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
                className={`flex h-8 w-[48px] sm:h-10 sm:w-[66px] md:h-12 md:w-[78px] items-center justify-center transition-transform touch-none ${iconBtnShadow} ${
                  brakePressed
                    ? 'scale-95 text-red-400 drop-shadow-[0_0_14px_rgba(248,113,113,0.85)]'
                    : 'text-slate-200/90 hover:text-white'
                }`}
              >
                <svg viewBox="0 0 96 58" className="h-full w-full pointer-events-none" fill="none">
                  <path
                    d="M10 10C10 6.7 12.7 4 16 4H80C83.3 4 86 6.7 86 10L82 46C81.6 49.8 78.4 53 74.5 53H21.5C17.6 53 14.4 49.8 14 46L10 10Z"
                    fill={brakePressed ? 'rgba(239,68,68,0.22)' : 'rgba(20,24,32,0.22)'}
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

            {/* Tall Contoured Accelerator Pedal + Hold & Swipe (S)/(D)/(P)/(R) Gear Knob */}
            <div className="relative flex flex-col items-center">
              {/* Circular (S) Gear / Drive Mode Knob (Hold & Swipe Up/Down or Tap) */}
              <div className="absolute -top-10 sm:-top-11 right-0 z-20 flex flex-col items-end">
                {gearRailOpen && (
                  <div className="mb-1 flex flex-col items-center gap-0.5 rounded-xl border border-white/45 bg-slate-950/85 p-1 shadow-2xl backdrop-blur-md">
                    {/* Sequential +/- Step Strip at top so P sits directly above the knob */}
                    <div className="mb-0.5 flex w-full items-center justify-between gap-0.5 border-b border-white/15 pb-0.5">
                      <button
                        type="button"
                        aria-label="Shift gear up"
                        onClick={() => handleStepGear(1)}
                        className="flex h-5 flex-1 items-center justify-center rounded bg-white/10 text-white hover:bg-white/20"
                      >
                        <ChevronUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Shift gear down"
                        onClick={() => handleStepGear(-1)}
                        className="flex h-5 flex-1 items-center justify-center rounded bg-white/10 text-white hover:bg-white/20"
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div ref={gearRailRef} className="flex flex-col items-center gap-0.5">
                      {SWIPE_GEAR_SLOTS.map((item) => {
                        const isCur =
                          gear === item.gear &&
                          (item.gear !== 'D' || sportActive === item.sport);
                        return (
                          <button
                            key={item.label}
                            type="button"
                            onClick={() => applyDriveStep(item)}
                            className={`flex h-6 w-9 items-center justify-center rounded-lg font-display text-xs font-black transition-colors ${
                              isCur
                                ? item.sport
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'bg-red-500 text-white'
                                : 'text-white/85 hover:bg-white/15'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  aria-label="Hold and swipe gear selector"
                  aria-expanded={gearRailOpen}
                  onPointerDown={handleGearPointerDown}
                  onPointerMove={handleGearPointerMove}
                  onPointerUp={handleGearPointerUp}
                  onPointerCancel={handleGearPointerUp}
                  onLostPointerCapture={handleGearPointerUp}
                  className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border-2 font-display text-xs sm:text-sm font-bold transition-all touch-none ${iconBtnShadow} ${
                    gearRailOpen
                      ? 'scale-105 border-sky-300 bg-sky-500/25 text-white shadow-[0_0_12px_rgba(56,189,248,0.85)]'
                      : sportActive && gear === 'D'
                        ? 'border-white/85 bg-black/25 text-white hover:border-white'
                        : 'border-amber-300/85 bg-black/25 text-amber-200 hover:border-white'
                  }`}
                >
                  {displayGearBadge}
                </button>
              </div>

              {/* Tall Contoured Gas / Accelerator Pedal Outline */}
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
                    showNotice('Hold (P) and swipe UP to D');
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
                className={`flex h-[66px] w-[35px] sm:h-[82px] sm:w-[44px] md:h-[98px] md:w-[52px] items-center justify-center transition-transform touch-none ${iconBtnShadow} ${
                  throttlePressed
                    ? 'scale-95 text-emerald-300 drop-shadow-[0_0_14px_rgba(52,211,153,0.85)]'
                    : 'text-slate-200/90 hover:text-white'
                }`}
              >
                <svg viewBox="0 0 64 114" className="h-full w-full pointer-events-none" fill="none">
                  <path
                    d="M21 6C21 4 22.8 3 25 3H51C55.4 3 59 6.6 59 11V103C59 107.4 55.4 111 51 111H13C8.6 111 5 107.4 5 103V44C5 40 7.2 35.5 11.5 31.8C16.2 27.6 19.5 23.5 20.5 18L21 6Z"
                    fill={throttlePressed ? 'rgba(52,211,153,0.22)' : 'rgba(20,24,32,0.22)'}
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

      {/* Settings / Menu / Smartphone Modal */}
      {hudModal && (
        <div
          className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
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
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Hull Health: {stats.vehicleHealth}% · Drivetrain: {driveTrain}
                </p>
              </div>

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

              {hudModal === 'settings' && (
                <div className="rounded border border-white/15 bg-white/5 px-3 py-2.5">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <Sun className="h-3.5 w-3.5 text-amber-300" />
                    <span>Sun &amp; Sky</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: 'morning', label: 'Morning' },
                        { id: 'day', label: 'Day' },
                        { id: 'golden', label: 'Golden' },
                        { id: 'night', label: 'Night' },
                      ] as const
                    ).map((preset) => {
                      const active =
                        preset.id === 'morning'
                          ? stats.timeMode !== 'auto' && stats.timeOfDay >= 7 && stats.timeOfDay <= 10.5
                          : stats.timeMode === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            if (preset.id === 'morning') {
                              engineRef.current?.setTimeMode('day');
                              engineRef.current?.setTimeOfDay(8.8);
                            } else {
                              engineRef.current?.setTimeMode(preset.id);
                            }
                          }}
                          className={`rounded py-1.5 font-display text-[10px] font-bold uppercase tracking-wide transition-colors ${
                            active
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-white/10 text-slate-200 hover:bg-white/20'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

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
