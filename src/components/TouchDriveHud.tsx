import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Play,
  RotateCcw,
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

export const CPM_HUD_IMAGE_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/IMG_6196.jpeg';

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

export const TouchDriveHud: React.FC<TouchDriveHudProps> = ({
  engineRef,
  stats,
  capabilities: _capabilities,
  onTouchChange,
  onToggleIgnition,
  onRepairVehicle,
  onToggleFreeCam,
  onToggleVoices,
  onReturnToGarage,
}) => {
  // Lights & Signals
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

  // Doors & Lock
  const [doorsLocked, setDoorsLocked] = useState(false);
  const [doorsOpen, setDoorsOpen] = useState(false);

  // Modals & UI States
  const [hudModal, setHudModal] = useState<'menu' | 'settings' | 'phone' | null>(null);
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

  // Direct DOM refs for 60fps gauge updates
  const needleRef = useRef<SVGLineElement | null>(null);
  const speedTextRef = useRef<HTMLSpanElement | null>(null);
  const gearTextRef = useRef<HTMLSpanElement | null>(null);
  const centerGearBadgeRef = useRef<HTMLSpanElement | null>(null);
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

      // Visual steering wheel rotation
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
          needleRef.current.setAttribute('transform', `rotate(${angleDeg.toFixed(1)} 80 86)`);
        }
        if (speedTextRef.current) {
          const spd = Math.round(telemetry.speedKmh);
          speedTextRef.current.textContent = String(spd).padStart(3, '0');
        }
        if (gearTextRef.current) {
          gearTextRef.current.textContent = telemetry.gearLabel;
        }
        if (centerGearBadgeRef.current) {
          centerGearBadgeRef.current.textContent = sportActive && gear === 'D' ? 'S' : gear;
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [engineRef, onTouchChange, sportActive, gear]);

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
    const width = el ? el.getBoundingClientRect().width : 160;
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

  // Active gear label on floating (S) button
  const displayGearBadge = sportActive && gear === 'D' ? 'S' : gear;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden font-sans">
      {/* =========================================================================
          TOP-LEFT ICONS (Beside Radar Minimap): 3 Rows from Supabase image
         ========================================================================= */}
      <div className="pointer-events-auto fixed top-3 left-[118px] sm:top-4 sm:left-[138px] pt-safe flex flex-col gap-2.5 sm:gap-3">
        {/* Row 1: Lane Assist | Crossed Checkered Flags | List Menu */}
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            aria-label="Lane assist"
            onClick={() => {
              const next = !cruiseControl;
              setCruiseControl(next);
              onTouchChange({ cruiseControl: next });
              showNotice(next ? 'Lane Assist On' : 'Lane Assist Off');
            }}
            className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${
              cruiseControl ? 'brightness-125 drop-shadow-[0_0_8px_rgba(56,189,248,0.8)]' : 'opacity-85 hover:opacity-100'
            }`}
          >
            <img src="/hud/cpm_top_lane_assist.png" alt="Lane Assist" className="h-full w-full object-contain pointer-events-none" />
          </button>

          <button
            type="button"
            aria-label="Race mode"
            onClick={() => {
              const next = !raceMode;
              setRaceMode(next);
              showNotice(next ? 'Race Mode Ready' : 'Free Roam');
            }}
            className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center transition-transform active:scale-90 ${
              raceMode ? 'brightness-125 drop-shadow-[0_0_8px_rgba(245,158,11,0.8)]' : 'opacity-85 hover:opacity-100'
            }`}
          >
            <img src="/hud/cpm_top_flags.png" alt="Race Flags" className="h-full w-full object-contain pointer-events-none" />
          </button>

          <button
            type="button"
            aria-label="Session menu"
            onClick={() => setHudModal((m) => (m === 'menu' ? null : 'menu'))}
            className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center opacity-85 transition-transform active:scale-90 hover:opacity-100"
          >
            <img src="/hud/cpm_top_menu.png" alt="Menu" className="h-full w-full object-contain pointer-events-none" />
          </button>
        </div>

        {/* Row 2: Low Beam Light | Drift Assist Road */}
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            aria-label="Low beam headlight"
            onClick={handleToggleLowBeam}
            className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${
              lowBeam ? 'brightness-125 drop-shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'opacity-85 hover:opacity-100'
            }`}
          >
            <img src="/hud/cpm_top_low_beam.png" alt="Low Beam" className="h-full w-full object-contain pointer-events-none" />
          </button>

          <button
            type="button"
            aria-label="Drift assist"
            onClick={() => {
              const next = !driftAssist;
              setDriftAssist(next);
              showNotice(next ? 'Drift Mode On' : 'Traction Control On');
            }}
            className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center transition-transform active:scale-90 ${
              driftAssist ? 'brightness-125 drop-shadow-[0_0_8px_rgba(245,158,11,0.8)]' : 'opacity-85 hover:opacity-100'
            }`}
          >
            <img src="/hud/cpm_top_drift.png" alt="Drift Assist" className="h-full w-full object-contain pointer-events-none" />
          </button>
        </div>

        {/* Row 3: Cruise Dial / Speedometer icon */}
        <div className="flex items-center">
          <button
            type="button"
            aria-label="Cruise control dial"
            onClick={() => {
              const next = !cruiseControl;
              setCruiseControl(next);
              onTouchChange({ cruiseControl: next });
            }}
            className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${
              cruiseControl ? 'brightness-125 drop-shadow-[0_0_8px_rgba(56,189,248,0.8)]' : 'opacity-85 hover:opacity-100'
            }`}
          >
            <img src="/hud/cpm_top_dial.png" alt="Cruise Dial" className="h-full w-full object-contain pointer-events-none" />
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
            onClick={() => showNotice('Emotes Ready')}
            className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center opacity-85 transition-transform active:scale-90 hover:opacity-100"
          >
            <img src="/hud/cpm_top_emoji.png" alt="Emoji" className="h-full w-full object-contain pointer-events-none" />
          </button>

          <button
            type="button"
            aria-label="Drive settings"
            onClick={() => setHudModal((m) => (m === 'settings' ? null : 'settings'))}
            className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center opacity-85 transition-transform active:scale-90 hover:opacity-100"
          >
            <img src="/hud/cpm_top_settings.png" alt="Settings" className="h-full w-full object-contain pointer-events-none" />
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
            className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center opacity-85 transition-transform active:scale-90 hover:opacity-100"
          >
            <img src="/hud/cpm_top_camera.png" alt="Camera" className="h-full w-full object-contain pointer-events-none" />
          </button>
        </div>

        {/* Row 2: Smartphone Icon */}
        <div className="flex items-center">
          <button
            type="button"
            aria-label="Smartphone"
            onClick={() => setHudModal((m) => (m === 'phone' ? null : 'phone'))}
            className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center opacity-85 transition-transform active:scale-90 hover:opacity-100"
          >
            <img src="/hud/cpm_top_phone.png" alt="Phone" className="h-full w-full object-contain pointer-events-none" />
          </button>
        </div>

        {/* Row 3: Circular Chat Speech Bubble */}
        <div className="flex items-center pt-2 sm:pt-3">
          <button
            type="button"
            aria-label="Toggle chat"
            onClick={onToggleVoices}
            className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center opacity-90 transition-transform active:scale-90 hover:opacity-100"
          >
            <img src="/hud/cpm_top_chat.png" alt="Chat" className="h-full w-full object-contain pointer-events-none" />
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
          BOTTOM CPM CLUSTER: Exact Steer Wheel + Tachometer + Keys + Pedals + (S)
         ========================================================================= */}
      {!stats.freeCam && (
        <div className="pointer-events-none fixed inset-x-0 bottom-2 sm:bottom-3 pb-safe flex items-end justify-between px-2 sm:px-4">
          {/* BOTTOM-LEFT: STEERING WHEEL + FLANKING BUTTONS (<, >, Low, High, Pill) */}
          <div className="pointer-events-auto flex flex-col items-center">
            <div className="relative flex items-center justify-center">
              {/* Top-Left (<) Steer Left Button */}
              <button
                type="button"
                aria-label="Steer Left"
                onPointerDown={() => onTouchChange({ steer: -0.85 })}
                onPointerUp={() => onTouchChange({ steer: 0 })}
                className="absolute -top-1.5 -left-1.5 sm:-top-2 sm:-left-2 z-10 flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center transition-transform active:scale-90"
              >
                <img src="/hud/cpm_btn_steer_left.png" alt="Steer Left" className="h-full w-full object-contain pointer-events-none" />
              </button>

              {/* Top-Right (>) Steer Right Button */}
              <button
                type="button"
                aria-label="Steer Right"
                onPointerDown={() => onTouchChange({ steer: 0.85 })}
                onPointerUp={() => onTouchChange({ steer: 0 })}
                className="absolute -top-1.5 -right-1.5 sm:-top-2 sm:-right-2 z-10 flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center transition-transform active:scale-90"
              >
                <img src="/hud/cpm_btn_steer_right.png" alt="Steer Right" className="h-full w-full object-contain pointer-events-none" />
              </button>

              {/* Exact Rotatable CPM Steering Wheel from Supabase Image */}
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
                <div ref={wheelInnerRef} className="h-full w-full will-change-transform flex items-center justify-center">
                  <img
                    src="/hud/cpm_wheel.png"
                    alt="Steering Wheel"
                    className="h-full w-full object-contain pointer-events-none drop-shadow-[0_0_10px_rgba(255,255,255,0.45)]"
                  />
                </div>
              </div>

              {/* Bottom-Left Low Beam Headlight Button */}
              <button
                type="button"
                aria-label="Low Beam"
                onClick={handleToggleLowBeam}
                className={`absolute -bottom-1 -left-1 sm:-bottom-1.5 sm:-left-1.5 z-10 flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center transition-transform active:scale-90 ${
                  lowBeam ? 'brightness-125 drop-shadow-[0_0_8px_rgba(52,211,153,0.85)]' : ''
                }`}
              >
                <img src="/hud/cpm_btn_low_beam.png" alt="Low Beam" className="h-full w-full object-contain pointer-events-none" />
              </button>

              {/* Bottom-Right High Beam Headlight Button */}
              <button
                type="button"
                aria-label="High Beam"
                onClick={handleToggleHighBeam}
                className={`absolute -bottom-1 -right-1 sm:-bottom-1.5 sm:-right-1.5 z-10 flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center transition-transform active:scale-90 ${
                  highBeam ? 'brightness-125 drop-shadow-[0_0_8px_rgba(56,189,248,0.85)]' : ''
                }`}
              >
                <img src="/hud/cpm_btn_high_beam.png" alt="High Beam" className="h-full w-full object-contain pointer-events-none" />
              </button>
            </div>

            {/* Under-Wheel Pill: Left Arrow ◁ | Hazard △ | Right Arrow ▷ */}
            <div className="relative mt-1 flex h-7 sm:h-8 w-28 sm:w-36 items-center justify-center">
              <img src="/hud/cpm_bottom_pill.png" alt="Signals Pill" className="h-full w-full object-contain pointer-events-none" />
              {/* Transparent Overlay touch buttons matching the 3 zones */}
              <div className="absolute inset-0 flex">
                <button
                  type="button"
                  aria-label="Signal Left"
                  onClick={() => {
                    setLeftSignal((v) => !v);
                    setRightSignal(false);
                  }}
                  className={`flex-1 rounded-l-full transition-colors ${
                    leftLampLit ? 'bg-amber-400/40' : 'hover:bg-white/10'
                  }`}
                />
                <button
                  type="button"
                  aria-label="Hazard Lights"
                  onClick={() => setHazardOn((v) => !v)}
                  className={`flex-1 transition-colors ${
                    hazardLampLit ? 'bg-amber-400/40' : 'hover:bg-white/10'
                  }`}
                />
                <button
                  type="button"
                  aria-label="Signal Right"
                  onClick={() => {
                    setRightSignal((v) => !v);
                    setLeftSignal(false);
                  }}
                  className={`flex-1 rounded-r-full transition-colors ${
                    rightLampLit ? 'bg-amber-400/40' : 'hover:bg-white/10'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* =========================================================================
              BOTTOM CENTER-LEFT: TACHOMETER, SPEEDOMETER, 4H & CHASSIS (NO BLACK BOX!)
             ========================================================================= */}
          <div className="pointer-events-auto flex items-end">
            <div className="relative h-[98px] w-[160px] sm:h-[122px] sm:w-[196px] md:h-[136px] md:w-[220px]">
              {/* Clean Transparent Tachometer, 4H & Chassis graphic directly from user's Supabase image */}
              <img
                src="/hud/cpm_tachometer_clean.png"
                alt="Tachometer Cluster"
                className="h-full w-full object-contain pointer-events-none"
              />

              {/* Dynamic Live RPM Needle rotating on top of the dial */}
              <svg viewBox="0 0 280 174" className="absolute inset-0 h-full w-full pointer-events-none" fill="none">
                <line
                  ref={needleRef}
                  x1="80"
                  y1="86"
                  x2="80"
                  y2="28"
                  stroke="#ffffff"
                  strokeWidth="3.4"
                  strokeLinecap="round"
                  transform="rotate(-215 80 86)"
                />
              </svg>

              {/* Center Gear Badge (S) / (D) / (P) / (R) */}
              <div className="pointer-events-none absolute left-[24%] sm:left-[25%] top-[45%] -translate-x-1/2 -translate-y-1/2 flex items-center justify-center">
                <span ref={centerGearBadgeRef} className="font-display text-[11px] sm:text-xs font-black text-white">
                  {displayGearBadge}
                </span>
              </div>

              {/* Live Digital Speed in [ 888 ] box */}
              <div className="pointer-events-none absolute left-[27%] bottom-[22%] sm:bottom-[23%] flex items-center">
                <span
                  ref={speedTextRef}
                  className="font-mono text-[9px] sm:text-[11px] font-extrabold tracking-widest text-white tabular-nums"
                >
                  000
                </span>
              </div>

              {/* Live Gear Indicator Number next to speed box */}
              <div className="pointer-events-none absolute left-[48%] bottom-[20%] sm:bottom-[21%] flex items-center">
                <span
                  ref={gearTextRef}
                  className="font-display text-sm sm:text-base font-black text-white leading-none"
                >
                  {stats.gearLabel}
                </span>
              </div>

              {/* Interactive Transfer Case (4H) Button over the 4H graphic */}
              <button
                type="button"
                aria-label={`Drivetrain ${driveTrain}`}
                onClick={handleCycleDriveTrain}
                className="absolute right-[3%] top-[30%] h-8 w-8 sm:h-9 sm:w-9 rounded-full transition-transform active:scale-90"
              />
            </div>
          </div>

          {/* =========================================================================
              BOTTOM CENTER-RIGHT: HUMAN | KEY (IGNITION) | HORN | DOOR LOCK
             ========================================================================= */}
          <div className="pointer-events-auto flex items-end gap-3 sm:gap-4 pb-2 sm:pb-3">
            {/* Human Avatar Icon */}
            <button
              type="button"
              aria-label="Player profile"
              onClick={() => showNotice(`${stats.vehicleLabel} · Driver Ready`)}
              className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center opacity-85 transition-transform active:scale-90 hover:opacity-100"
            >
              <img src="/hud/cpm_btn_human.png" alt="Driver" className="h-full w-full object-contain pointer-events-none" />
            </button>

            {/* Ignition Car Key Button: EXACT Key Icon from Supabase link to start/stop engine! */}
            <button
              type="button"
              aria-label={stats.engineState === 'running' ? 'Turn Off Engine' : 'Start Engine (Key)'}
              onClick={onToggleIgnition}
              className={`flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center transition-transform active:scale-90 ${
                stats.engineState === 'running'
                  ? 'brightness-125 drop-shadow-[0_0_12px_rgba(52,211,153,0.9)]'
                  : stats.engineState === 'cranking'
                    ? 'animate-pulse brightness-125 drop-shadow-[0_0_12px_rgba(245,158,11,0.9)]'
                    : 'opacity-85 hover:opacity-100'
              }`}
            >
              <img src="/hud/cpm_btn_key.png" alt="Car Key" className="h-full w-full object-contain pointer-events-none" />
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
                hornActive ? 'brightness-125 drop-shadow-[0_0_8px_rgba(245,158,11,0.9)]' : 'opacity-85 hover:opacity-100'
              }`}
            >
              <img src="/hud/cpm_btn_horn.png" alt="Horn" className="h-full w-full object-contain pointer-events-none" />
            </button>

            {/* Door Lock / Unlock Icon */}
            <div className="mb-5 sm:mb-6">
              <button
                type="button"
                aria-label={doorsLocked ? 'Unlock doors' : 'Lock doors'}
                onClick={handleToggleLock}
                className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${
                  doorsLocked ? 'drop-shadow-[0_0_8px_rgba(239,68,68,0.9)]' : 'opacity-85 hover:opacity-100'
                }`}
              >
                <img src="/hud/cpm_btn_lock.png" alt="Lock" className="h-full w-full object-contain pointer-events-none" />
              </button>
            </div>
          </div>

          {/* =========================================================================
              BOTTOM-RIGHT: HANDBRAKE, WIDE BRAKE PEDAL, CONTOURED GAS PEDAL & (S)
             ========================================================================= */}
          <div className="pointer-events-auto relative flex items-end gap-2 sm:gap-3">
            {/* Handbrake Lever & Wide Horizontal Brake Pedal */}
            <div className="flex flex-col items-center gap-2">
              {/* Emergency Handbrake Lever Icon */}
              <button
                type="button"
                aria-label="Handbrake"
                onClick={handleToggleHandbrake}
                className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center transition-transform active:scale-90 ${
                  handbrakeOn ? 'brightness-125 drop-shadow-[0_0_10px_rgba(239,68,68,0.9)]' : 'opacity-85 hover:opacity-100'
                }`}
              >
                <img src="/hud/cpm_btn_handbrake.png" alt="Handbrake" className="h-full w-full object-contain pointer-events-none" />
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
                className={`flex h-12 w-20 sm:h-14 sm:w-24 items-center justify-center transition-transform active:scale-95 touch-none ${
                  brakePressed ? 'scale-95 brightness-125 drop-shadow-[0_0_12px_rgba(239,68,68,0.7)]' : 'opacity-85 hover:opacity-100'
                }`}
              >
                <img src="/hud/cpm_pedal_brake.png" alt="Brake Pedal" className="h-full w-full object-contain pointer-events-none" />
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

                {/* Floating Circular Gear Button directly from Supabase image */}
                <button
                  type="button"
                  aria-label="Gear Selector"
                  onClick={() => setGearRailOpen((v) => !v)}
                  className={`flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center transition-transform active:scale-90 ${
                    gearRailOpen ? 'scale-110 drop-shadow-[0_0_10px_rgba(56,189,248,0.9)]' : 'opacity-90 hover:opacity-100'
                  }`}
                >
                  <img src="/hud/cpm_btn_gear_s.png" alt="Gear S" className="h-full w-full object-contain pointer-events-none" />
                </button>
              </div>

              {/* Tall Ergonomic Gas Accelerator Pedal directly from Supabase image */}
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
                className={`flex h-24 w-14 sm:h-28 sm:w-16 items-center justify-center transition-transform active:scale-95 touch-none ${
                  throttlePressed ? 'scale-95 brightness-125 drop-shadow-[0_0_12px_rgba(52,211,153,0.7)]' : 'opacity-85 hover:opacity-100'
                }`}
              >
                <img src="/hud/cpm_pedal_gas.png" alt="Gas Pedal" className="h-full w-full object-contain pointer-events-none" />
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
