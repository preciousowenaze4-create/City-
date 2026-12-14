import * as THREE from 'three';
import { carAudioEngine } from './carAudioEngine';
import { getSelectedVehicleSpec, type GarageVehicleSpec } from './garageVehicles';
import { angleDelta, clamp, damp } from './openWorldGeo';
import type { OpenWorldStateHandle } from './openWorldState';
import {
  createPlayerVehicleInstance,
  type PlayerVehicleInstance,
} from './playerVehicleManager';
import type {
  DriveTrainMode,
  EngineIgnitionState,
  GearMode,
  VehicleCapabilities,
} from './vehicleCapabilities';
import {
  computeChaseCameraFraming,
  DEFAULT_CHASE_PITCH_RAD,
  getDefaultChaseDistance,
} from './cameraFraming';
import { shouldHoldVehicleStandstill } from './vehicleStability';
import { SAVED_GARAGE_CONFIG } from './worldLayout';

export interface TouchControlInput {
  moveX: number; // -1..1
  moveY: number; // -1..1
  steer: number; // -1..1 (-1 full left, +1 full right)
  throttle: number; // 0..1 accelerator pedal
  brake: boolean; // brake pedal
  handbrake: boolean; // handbrake latch
  boost: boolean; // nitrous / sport burst
  sportMode: boolean; // sport gear tuning
  cruiseControl: boolean; // hold cruise speed
  gear: GearMode; // P, R, N, D, M
  manualGear: number; // 1..8 when gear === 'M'
  driveCameraIdx: number; // 0 chase, 1 far chase, 2 hood view
  lowBeam: boolean;
  highBeam: boolean;
  leftSignal: boolean;
  rightSignal: boolean;
  hazard: boolean;
  driveTrain: DriveTrainMode;
  doorsOpen: boolean;
  hoodOpen: boolean;
  bootOpen: boolean;
  sprint: boolean;
  jump: boolean;
}

export interface PlayerActorStatus {
  inVehicle: boolean;
  nearVehicle: boolean;
  vehicleLabel: string;
  vehicleHealth: number;
  engineState: EngineIgnitionState;
  capabilities: VehicleCapabilities;
  speedKmh: number;
  rpm: number;
  gearLabel: string;
  wheelSteerRad: number;
  x: number;
  z: number;
  yaw: number;
}

export interface TrafficDotInfo {
  x: number;
  z: number;
  yaw: number;
  isPolice: boolean;
}

export interface OpenWorldActorsHandle {
  root: THREE.Group;
  peopleCount: number;
  update: (
    dt: number,
    elapsed: number,
    mode: 'garage' | 'play' | 'freecam',
    camera: THREE.PerspectiveCamera,
    keys: Record<string, boolean>,
    touch: TouchControlInput,
    hasShowroomCar?: boolean,
  ) => void;
  setActiveCameraPose: (
    out: {
      x: number;
      z: number;
      camX: number;
      camZ: number;
      yaw: number;
    },
    camera: THREE.PerspectiveCamera,
  ) => void;
  setActiveVehicle: (spec: GarageVehicleSpec) => Promise<void>;
  whenVehicleReady: () => Promise<void>;
  toggleIgnition: () => void;
  setIgnitionOff: () => void;
  repairVehicle: () => void;
  enterOrExitVehicle: () => void;
  summonCarNearPlayer: () => void;
  teleportPlayer: (x: number, z: number, yaw?: number) => void;
  resetDriveCamera: (camera: THREE.PerspectiveCamera) => void;
  getPlayerStatus: () => PlayerActorStatus;
  getTrafficPositions: () => readonly TrafficDotInfo[];
  getFocusPoint: () => { x: number; z: number };
  dispose: () => void;
}

const EMPTY_TRAFFIC: readonly TrafficDotInfo[] = [];

// 8-speed transmission ratios + final drive
const AUTO_GEAR_RATIOS = [3.65, 2.42, 1.72, 1.32, 1.05, 0.86, 0.72, 0.62];
const AUTO_SHIFT_UP_KMH = [38, 72, 110, 152, 196, 238, 274];

export async function createOpenWorldActors(options: {
  worldState: OpenWorldStateHandle;
  maxAnisotropy: number;
  isIOS: boolean;
  isMobile: boolean;
  isSoftwareGl: boolean;
  domElement: HTMLElement;
}): Promise<OpenWorldActorsHandle> {
  const { worldState, domElement } = options;
  const root = new THREE.Group();
  root.name = 'OpenWorldPlayerVehicleController';

  const outsidePt = SAVED_GARAGE_CONFIG.spawnOutside;
  let activeSpec: GarageVehicleSpec = getSelectedVehicleSpec();
  let activeVehicle: PlayerVehicleInstance | null = null;
  let vehicleLoadSeq = 0;

  let activeWheelRadius = 0.36;
  let activeWheelbase = 2.79;
  let activeTrackWidth = 1.52;

  const carState = {
    x: outsidePt.x as number,
    y: worldState.groundAt(outsidePt.x, outsidePt.z),
    z: outsidePt.z as number,
    velX: 0,
    velZ: 0,
    yaw: 0,
    yawRate: 0,
    speed: 0, // signed forward m/s (+ forward, - reverse)
    lateralSpeed: 0, // m/s side slip (+ right, - left)
    rpm: 0,
    gearLabel: 'P',
    prevGearLabel: 'P',
    prevGearNum: 1,
    wheelSteerRad: 0,
    wheelRollAngle: 0,
    cruiseTargetSpeed: 0,
    health: 100,
    engineState: 'off' as EngineIgnitionState,
    crankTimer: 0,
    crankWaitSec: 0,
    flareTimer: 0,
    gearEngageDipTimer: 0,
    chassisPitch: 0,
    chassisRoll: 0,
    chassisBounceY: 0,
    chassisBounceVel: 0,
    wheelShocks: [0, 0, 0, 0] as [number, number, number, number],
    wheelShockVels: [0, 0, 0, 0] as [number, number, number, number],
    slipRatio: 0,
    lastImpactAt: -10,
    doorsOpen: false,
    hoodOpen: false,
    bootOpen: false,
    camYaw: 0,
    camPitch: DEFAULT_CHASE_PITCH_RAD,
    camDist: 7.4,
    lastCameraTouchAt: -10,
  };

  const applyVehicleGeometryMetrics = (instance: PlayerVehicleInstance | null) => {
    activeWheelRadius = instance?.wheelRadius ?? 0.36;
    activeWheelbase = instance?.wheelbase ?? 2.79;
    activeTrackWidth = instance?.trackWidth ?? 1.52;
  };

  const mountVehicleSpec = async (spec: GarageVehicleSpec) => {
    const seq = ++vehicleLoadSeq;
    activeSpec = spec;
    carAudioEngine.setProfile(spec.physics.engineProfile, spec.physics.audioClips, {
      idleRpm: spec.physics.idleRpm,
      redlineRpm: spec.physics.redlineRpm,
    });
    try {
      const instance = await createPlayerVehicleInstance(spec, {
        maxAnisotropy: options.maxAnisotropy,
        isMobile: options.isMobile || options.isIOS,
        isSoftwareGl: options.isSoftwareGl,
      });
      if (seq !== vehicleLoadSeq) {
        instance.dispose();
        return;
      }
      if (activeVehicle) {
        root.remove(activeVehicle.root);
        activeVehicle.dispose();
      }
      activeVehicle = instance;
      activeVehicle.root.visible = currentMode !== 'garage';
      activeVehicle.setDamageVisual(1 - carState.health / 100);
      root.add(activeVehicle.root);
      applyVehicleGeometryMetrics(instance);
    } catch (err) {
      console.error('[openWorldActors] Failed to mount player vehicle:', err);
    }
  };

  // Multi-touch camera orbit (1 finger) + pinch-to-zoom (2 fingers) + mouse wheel zoom
  const activePointers = new Map<number, { x: number; y: number }>();
  let prevPinchDist = 0;
  let currentMode: 'garage' | 'play' | 'freecam' = 'garage';

  const initialMountPromise = mountVehicleSpec(activeSpec);

  const computePinchDistance = (): number => {
    const pts = Array.from(activePointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (currentMode !== 'play' || e.target !== domElement) {
      return;
    }
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    carState.lastCameraTouchAt = performance.now() * 0.001;
    if (activePointers.size === 2) {
      prevPinchDist = computePinchDistance();
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (currentMode !== 'play') return;
    const prev = activePointers.get(e.pointerId);
    if (!prev) return;

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;
    carState.lastCameraTouchAt = performance.now() * 0.001;

    if (activePointers.size >= 2) {
      const nextDist = computePinchDistance();
      if (prevPinchDist > 8 && nextDist > 8) {
        const delta = nextDist - prevPinchDist;
        // Pinch out (fingers spread apart) zooms closer to the car; pinch in zooms out
        carState.camDist = clamp(carState.camDist - delta * 0.024, 3.2, 16.0);
      }
      prevPinchDist = nextDist;
    } else if (activePointers.size === 1) {
      carState.camYaw -= dx * 0.0058;
      carState.camPitch = clamp(carState.camPitch + dy * 0.0046, 0.12, 0.76);
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (activePointers.delete(e.pointerId)) {
      if (activePointers.size < 2) {
        prevPinchDist = 0;
      }
    }
  };

  const onWheel = (e: WheelEvent) => {
    if (currentMode !== 'play') return;
    carState.camDist = clamp(carState.camDist + e.deltaY * 0.006, 3.2, 16.0);
    carState.lastCameraTouchAt = performance.now() * 0.001;
  };

  domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  domElement.addEventListener('wheel', onWheel, { passive: true });

  const _lookVec = new THREE.Vector3();
  const _camTargetPos = new THREE.Vector3();

  const toggleIgnition = () => {
    void carAudioEngine.unlock();
    if (carState.health <= 5) {
      carState.health = 100;
      activeVehicle?.setDamageVisual(0);
    }
    if (carState.engineState === 'off') {
      carState.engineState = 'cranking';
      carState.crankTimer = 1.28;
      carState.crankWaitSec = 0;
      carState.flareTimer = 0;
      carState.rpm = 340;
    } else {
      carState.engineState = 'off';
      carState.crankTimer = 0;
      carState.crankWaitSec = 0;
      carState.flareTimer = 0;
    }
  };

  const setIgnitionOff = () => {
    carState.engineState = 'off';
    carState.crankTimer = 0;
    carState.crankWaitSec = 0;
    carState.flareTimer = 0;
    carState.rpm = 0;
  };

  const repairVehicle = () => {
    carState.health = 100;
    activeVehicle?.setDamageVisual(0);
  };

  const resolveHullCollisions = (elapsed: number): void => {
    const hullOffsets = [1.62, 0.0, -1.62];
    const hullRadius = 1.18;
    const fwdX = -Math.sin(carState.yaw);
    const fwdZ = -Math.cos(carState.yaw);

    let totalPushX = 0;
    let totalPushZ = 0;
    let maxPush = 0;

    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < hullOffsets.length; i++) {
        const offset = hullOffsets[i];
        const px = carState.x + fwdX * offset;
        const pz = carState.z + fwdZ * offset;
        const [rx, rz] = worldState.resolveCircle(px, pz, hullRadius);
        const dx = rx - px;
        const dz = rz - pz;
        const pushLen = Math.hypot(dx, dz);
        if (pushLen > 0.0005) {
          carState.x += dx;
          carState.z += dz;
          totalPushX += dx;
          totalPushZ += dz;
          maxPush = Math.max(maxPush, pushLen);

          // Gentle wall deflection yaw without spinning out
          if (offset !== 0 && Math.abs(carState.speed) > 2.5) {
            const cross = fwdX * dz - fwdZ * dx;
            carState.yawRate += clamp(cross * Math.sign(offset) * 0.45, -0.8, 0.8);
          }
        }
      }
    }

    if (maxPush > 0.001) {
      const pushMag = Math.hypot(totalPushX, totalPushZ) || 1;
      const nx = totalPushX / pushMag;
      const nz = totalPushZ / pushMag;
      const vn = carState.velX * nx + carState.velZ * nz;
      if (vn < -0.5) {
        const impactSpeed = -vn;
        // Slide smoothly along obstacle wall with light restitution bounce
        const cancelVn = 1.12 * impactSpeed;
        carState.velX += nx * cancelVn;
        carState.velZ += nz * cancelVn;
        carState.velX *= 0.84;
        carState.velZ *= 0.84;

        if (impactSpeed > 6.0 && elapsed - carState.lastImpactAt > 0.42) {
          carState.lastImpactAt = elapsed;
          const severity = clamp((impactSpeed - 5.5) / 36.0, 0.18, 1.0);
          carState.health = Math.max(0, Math.round(carState.health - severity * 32));
          carAudioEngine.triggerImpact(severity);
          activeVehicle?.setDamageVisual(1 - carState.health / 100);
          if (carState.health <= 0) {
            setIgnitionOff();
          }
        }
      } else {
        carState.velX *= 0.94;
        carState.velZ *= 0.94;
      }
    }
  };

  const updateCarPhysics = (
    dt: number,
    elapsed: number,
    keys: Record<string, boolean>,
    touch: TouchControlInput,
  ) => {
    const phys = activeSpec.physics;
    const mass = phys.weightKg || 1700;
    const maxSteerRad = (phys.maxSteerDeg * Math.PI) / 180;
    const halfWB = activeWheelbase * 0.5;
    const halfTrack = activeTrackWidth * 0.5;

    // 1. Speed-sensitive steering (predictable left/right turning at all speeds, zero spin-out)
    const keySteer =
      (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) -
      (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
    const rawSteerInput = clamp(touch.steer + keySteer + touch.moveX * 0.9, -1, 1);

    const absSpeed = Math.abs(carState.speed);
    const speedSteerLimit = clamp(1.0 - absSpeed / 120, 0.32, 1.0);
    carState.wheelSteerRad = damp(
      carState.wheelSteerRad,
      rawSteerInput * maxSteerRad * speedSteerLimit,
      16,
      dt,
    );

    // 2. Ignition State Machine
    if (carState.engineState === 'cranking') {
      if (carAudioEngine.isStartReady() || carState.crankWaitSec >= 0.3) {
        carState.crankTimer -= dt;
      } else {
        carState.crankWaitSec += dt;
      }
      carState.rpm = damp(carState.rpm, 360 + Math.sin(elapsed * 22) * 28, 12, dt);
      if (carState.crankTimer <= 0) {
        carState.engineState = 'running';
        carState.flareTimer = 0;
        carState.rpm = phys.idleRpm;
      }
    } else if (carState.engineState === 'running' && carState.flareTimer > 0) {
      carState.flareTimer = Math.max(0, carState.flareTimer - dt);
    }

    const engineRunning = carState.engineState === 'running';
    const keyThrottle = keys['KeyW'] || keys['ArrowUp'] ? 1 : 0;
    const keyBrake = Boolean(keys['KeyS'] || keys['ArrowDown']);
    const throttleInput = engineRunning
      ? clamp(Math.max(touch.throttle, Math.max(0, touch.moveY), keyThrottle), 0, 1)
      : 0;
    const brakeInput = touch.brake || touch.moveY < -0.15 || keyBrake;
    const handbrakeInput = touch.handbrake || Boolean(keys['Space']);

    // 3. Transmission & Gear Shifting
    const activeGear = touch.gear;
    if (activeGear !== carState.prevGearLabel) {
      if (
        engineRunning &&
        (carState.prevGearLabel === 'P' || carState.prevGearLabel === 'N') &&
        (activeGear === 'D' || activeGear === 'M' || activeGear === 'R')
      ) {
        carState.gearEngageDipTimer = 0.24;
      }
      carState.prevGearLabel = activeGear;
    }
    if (carState.gearEngageDipTimer > 0) {
      carState.gearEngageDipTimer = Math.max(0, carState.gearEngageDipTimer - dt);
    }

    const speedKmh = absSpeed * 3.6;
    const topForwardSpeedMs =
      (phys.topSpeedKmh / 3.6) *
      (touch.sportMode ? 1.05 : 1.0) *
      (touch.boost ? 1.14 : 1.0);
    const topReverseSpeedMs = 19.0;

    let activeGearNum = 1;
    let targetGearLabel = activeGear === 'M' ? String(touch.manualGear) : activeGear;
    if (activeGear === 'M') {
      activeGearNum = clamp(touch.manualGear, 1, phys.gears);
      targetGearLabel = String(activeGearNum);
      if (engineRunning && activeGearNum !== carState.prevGearNum) {
        if (activeGearNum > carState.prevGearNum && speedKmh > 12) {
          carAudioEngine.triggerShiftPop();
        }
        carState.prevGearNum = activeGearNum;
      }
    } else if (activeGear === 'D') {
      const shiftUpBoost = touch.sportMode ? 1.12 : 1.0;
      let g = 1;
      while (g < phys.gears && speedKmh > AUTO_SHIFT_UP_KMH[g - 1] * shiftUpBoost) {
        g++;
      }
      activeGearNum = g;
      targetGearLabel = `D${g}`;
      if (engineRunning && g !== carState.prevGearNum) {
        if (g > carState.prevGearNum && speedKmh > 16) {
          carAudioEngine.triggerShiftPop();
        }
        carState.prevGearNum = g;
      }
    }

    // 4. Longitudinal Engine Drive & Progressive Braking Forces
    const sportMul = touch.sportMode ? 1.12 : 1.0;
    const boostMul = touch.boost ? 1.32 : 1.0;
    const lowRangeMul = touch.driveTrain === '4L' ? 1.55 : 1.0;
    const ratioIdx = clamp(activeGearNum - 1, 0, AUTO_GEAR_RATIOS.length - 1);
    const gearRatio = AUTO_GEAR_RATIOS[ratioIdx];
    // Peak longitudinal acceleration ~7.8 m/s² on launch (0-100 in ~3.7s for 523hp / 1700kg)
    const baseMaxAccel = ((phys.horsepower * 25.5) / mass) * sportMul * boostMul * lowRangeMul;

    let driveAccel = 0; // signed along car forward (-Z)
    let brakeDecel = 0; // magnitude opposing current velocity
    let coastingFree = false;

    if (handbrakeInput) {
      carState.cruiseTargetSpeed = 0;
      brakeDecel = 5.4; // progressive rear-locked handbrake slide deceleration
    } else if (activeGear === 'P') {
      carState.cruiseTargetSpeed = 0;
      brakeDecel = 14.0;
    } else if (!engineRunning || activeGear === 'N') {
      carState.cruiseTargetSpeed = 0;
      if (brakeInput) {
        brakeDecel = 10.6;
      } else {
        coastingFree = true;
      }
    } else if (activeGear === 'R') {
      if (brakeInput) {
        brakeDecel = 10.6;
      } else if (throttleInput > 0.02) {
        const revFrac = clamp(Math.max(0, -carState.speed) / topReverseSpeedMs, 0, 1);
        driveAccel = -baseMaxAccel * 0.74 * throttleInput * (1 - revFrac * 0.85);
      } else {
        coastingFree = true;
      }
    } else {
      // D or M forward gears
      const manualTopMs =
        activeGear === 'M'
          ? topForwardSpeedMs *
            clamp(0.22 + (activeGearNum - 1) * (0.80 / Math.max(1, phys.gears - 1)), 0.22, 1.02)
          : topForwardSpeedMs;

      if (brakeInput) {
        carState.cruiseTargetSpeed = 0;
        // Progressive real hydraulic brake deceleration (~10.8 m/s² -> ~3.1s from 120 km/h to 0)
        brakeDecel = 10.8;
      } else if (throttleInput > 0.02) {
        const gearSpeedFrac = clamp(Math.max(0, carState.speed) / Math.max(8, manualTopMs), 0, 1);
        const gearPowerCurve = clamp(0.58 + gearRatio * 0.24, 0.52, 1.32);
        const aeroTaper = Math.max(0, 1 - Math.pow(gearSpeedFrac, 1.75));
        driveAccel = baseMaxAccel * gearPowerCurve * throttleInput * aeroTaper;
        if (touch.cruiseControl) {
          carState.cruiseTargetSpeed = Math.max(0, carState.speed);
        }
      } else if (touch.cruiseControl && carState.speed > 3.0) {
        if (carState.cruiseTargetSpeed < 3.0) {
          carState.cruiseTargetSpeed = carState.speed;
        }
        const err = carState.cruiseTargetSpeed - carState.speed;
        if (err > 0.15) {
          driveAccel = clamp(err * 1.4, 0, baseMaxAccel * 0.45);
        } else {
          coastingFree = true;
        }
      } else {
        carState.cruiseTargetSpeed = 0;
        coastingFree = true;
      }
    }

    // 5. Sample Terrain Slope Under Wheel Footprint
    const cosY = Math.cos(carState.yaw);
    const sinY = Math.sin(carState.yaw);
    const wheelWorldCoords: Array<[number, number]> = [
      [carState.x - halfTrack * cosY - halfWB * sinY, carState.z + halfTrack * sinY - halfWB * cosY], // FL
      [carState.x + halfTrack * cosY - halfWB * sinY, carState.z - halfTrack * sinY - halfWB * cosY], // FR
      [carState.x - halfTrack * cosY + halfWB * sinY, carState.z + halfTrack * sinY + halfWB * cosY], // RL
      [carState.x + halfTrack * cosY + halfWB * sinY, carState.z - halfTrack * sinY + halfWB * cosY], // RR
    ];
    const gH = [
      worldState.groundAt(wheelWorldCoords[0][0], wheelWorldCoords[0][1]),
      worldState.groundAt(wheelWorldCoords[1][0], wheelWorldCoords[1][1]),
      worldState.groundAt(wheelWorldCoords[2][0], wheelWorldCoords[2][1]),
      worldState.groundAt(wheelWorldCoords[3][0], wheelWorldCoords[3][1]),
    ];
    const frontGroundY = (gH[0] + gH[1]) * 0.5;
    const rearGroundY = (gH[2] + gH[3]) * 0.5;
    const leftGroundY = (gH[0] + gH[2]) * 0.5;
    const rightGroundY = (gH[1] + gH[3]) * 0.5;
    const avgGroundY = (gH[0] + gH[1] + gH[2] + gH[3]) * 0.25;

    const fwdSlope = clamp((frontGroundY - rearGroundY) / Math.max(1.5, activeWheelbase), -0.45, 0.45);
    const sideSlope = clamp((leftGroundY - rightGroundY) / Math.max(1.0, activeTrackWidth), -0.45, 0.45);
    const slopeTan = Math.hypot(fwdSlope, sideSlope);
    const horizSpeedNow = Math.hypot(carState.velX, carState.velZ);

    const standstillHold = shouldHoldVehicleStandstill({
      engineState: carState.engineState,
      gear: activeGear,
      throttle: throttleInput,
      brake: brakeInput,
      handbrake: handbrakeInput,
      horizSpeedMs: horizSpeedNow,
      yawRateRadS: carState.yawRate,
      slopeTan,
    });

    // 6. 240Hz Deterministic 4-Wheel Bicycle + Pacejka Slip Physics Substeps
    const frameDt = clamp(dt, 0.001, 0.045);
    const SUBSTEPS = 4;
    const subDt = frameDt / SUBSTEPS;

    const isAllWheel = touch.driveTrain !== '2H';
    const steerAngle = carState.wheelSteerRad; // +right, -left
    const steerMag = Math.abs(rawSteerInput);

    let stepLonAccel = 0;
    let stepLatAccel = 0;
    let maxSlipObserved = 0;

    if (standstillHold) {
      carState.velX = 0;
      carState.velZ = 0;
      carState.yawRate = 0;
      carState.speed = 0;
      carState.lateralSpeed = 0;
    } else {
      for (let s = 0; s < SUBSTEPS; s++) {
        // Local forward (-Z) and right (+X) unit vectors in world XZ:
        // fwd = (-sin(yaw), -cos(yaw)), right = (cos(yaw), -sin(yaw))
        const sy = Math.sin(carState.yaw);
        const cy = Math.cos(carState.yaw);
        const fwdX = -sy;
        const fwdZ = -cy;
        const rightX = cy;
        const rightZ = -sy;

        const vFwd = carState.velX * fwdX + carState.velZ * fwdZ;
        const vLat = carState.velX * rightX + carState.velZ * rightZ;
        const speedMag = Math.hypot(vFwd, vLat);

        // Gravity slope acceleration along chassis forward
        const gravSlopeAccel = -9.82 * fwdSlope;

        // Longitudinal acceleration: engine drive - brake - coast drag - aero drag
        let lonAccel = driveAccel + gravSlopeAccel;
        if (brakeDecel > 0) {
          if (Math.abs(vFwd) > 0.05) {
            lonAccel -= Math.sign(vFwd) * brakeDecel;
          } else {
            // Smooth stop without reversing when holding brake
            carState.velX *= 0.65;
            carState.velZ *= 0.65;
          }
        } else if (coastingFree && speedMag > 0.01) {
          const coastDrag = activeGear === 'N' || !engineRunning ? 0.18 : 0.36;
          lonAccel -= Math.sign(vFwd) * coastDrag;
        }
        // Aerodynamic drag (~0.00042 * v^2)
        lonAccel -= vFwd * Math.abs(vFwd) * 0.00042;

        // Tire lateral grip & bicycle slip-angle dynamics
        const absFwd = Math.abs(vFwd);
        // Axle grip coefficients (front muF stays high, rear muR drops cleanly on handbrake)
        const muF = handbrakeInput ? 1.05 : 1.18;
        const powerSlideDrop =
          !isAllWheel && throttleInput > 0.55 && steerMag > 0.35 && absFwd > 9.0
            ? throttleInput * 0.24 * (touch.sportMode ? 1.25 : 1.0)
            : 0;
        const muR = handbrakeInput
          ? 0.38
          : clamp(1.16 - powerSlideDrop, 0.72, 1.18);

        let latForceNorm = 0;
        let yawAccel = 0;

        if (absFwd < 4.5 && !handbrakeInput) {
          // Low-speed Ackermann steering blend: 100% crisp, zero spinning in place!
          // Right steer (steerAngle > 0) when moving forward (vFwd > 0) decreases yaw (clockwise turn)
          const targetYawRate = -(vFwd / activeWheelbase) * Math.tan(steerAngle);
          const lowBlend = clamp(absFwd / 4.5, 0, 1);
          // Smoothly track Ackermann target yaw rate
          const ackYawRate = damp(carState.yawRate, targetYawRate, 16, subDt);
          carState.yawRate = ackYawRate * (1 - lowBlend * 0.35) + carState.yawRate * (lowBlend * 0.35);
          // Eliminate sideways scrubbing at parking speeds
          latForceNorm = -vLat * 14.0;
          yawAccel = (targetYawRate - carState.yawRate) * 10.0;
        } else {
          // High-speed 4-wheel Bicycle + Pacejka Tire Slip Model
          const safeV = Math.max(3.5, absFwd);
          const signFwd = vFwd >= 0 ? 1 : -1;

          // Slip angles at front and rear axles (right = +steerAngle => front tire velocity angle)
          const vLatF = vLat + carState.yawRate * halfWB;
          const vLatR = vLat - carState.yawRate * halfWB;

          // Steering changes tire heading clockwise for +steerAngle when driving forward
          const wheelAngleF = steerAngle * signFwd;
          const alphaF = Math.atan2(vLatF, safeV) - wheelAngleF;
          const alphaR = Math.atan2(vLatR, safeV);

          // Cornering stiffness & smooth Pacejka saturation
          const stiffnessF = 9.5;
          const stiffnessR = handbrakeInput ? 4.2 : 9.2;
          const maxLatF = 9.82 * 0.52 * muF;
          const maxLatR = 9.82 * 0.48 * muR;

          const FyF = -maxLatF * Math.tanh(alphaF * stiffnessF * 0.28);
          const FyR = -maxLatR * Math.tanh(alphaR * stiffnessR * 0.28);

          // Total lateral acceleration
          latForceNorm = FyF + FyR;

          // Yaw torque around CG (note: positive right lateral force at front axle pulls nose RIGHT => negative yaw)
          // In right-handed Three.js Y-up with -Z forward & +X right:
          // Force +X at front (-Z) creates torque around Y: r x F = (0,0,-a) x (Fx,0,0) = (0, -a*Fx, 0)
          const yawInertiaFactor = 1.15;
          const selfAlignTorque = (-(FyF * halfWB) + FyR * halfWB) / yawInertiaFactor;
          // Natural yaw damping keeps car rock-stable and stops spin-outs
          const yawDamping = -carState.yawRate * (handbrakeInput ? 2.4 : 4.2);
          yawAccel = selfAlignTorque + yawDamping;

          const avgAlpha = Math.max(Math.abs(alphaF), Math.abs(alphaR));
          maxSlipObserved = Math.max(maxSlipObserved, clamp((avgAlpha - 0.08) / 0.35, 0, 1));
        }

        // Update yaw rate & heading
        carState.yawRate = clamp(carState.yawRate + yawAccel * subDt, -2.6, 2.6);
        carState.yaw += carState.yawRate * subDt;

        // Recompute local axes after yaw step
        const sy2 = Math.sin(carState.yaw);
        const cy2 = Math.cos(carState.yaw);
        const fwdX2 = -sy2;
        const fwdZ2 = -cy2;
        const rightX2 = cy2;
        const rightZ2 = -sy2;

        // Update local velocities
        let nextVFwd = vFwd + lonAccel * subDt;
        let nextVLat = vLat + latForceNorm * subDt;

        // If braking near zero speed, cleanly arrest forward speed without rolling backwards
        if (brakeDecel > 0 && Math.sign(nextVFwd) !== Math.sign(vFwd) && Math.abs(vFwd) < 1.5) {
          nextVFwd = 0;
        }
        // Clamp very small drift creep
        if (Math.abs(nextVLat) < 0.03 && Math.abs(rawSteerInput) < 0.04) {
          nextVLat *= 0.8;
        }

        carState.velX = fwdX2 * nextVFwd + rightX2 * nextVLat;
        carState.velZ = fwdZ2 * nextVFwd + rightZ2 * nextVLat;
        carState.x += carState.velX * subDt;
        carState.z += carState.velZ * subDt;

        stepLonAccel = lonAccel;
        stepLatAccel = latForceNorm;
      }

      resolveHullCollisions(elapsed);

      const syFinal = Math.sin(carState.yaw);
      const cyFinal = Math.cos(carState.yaw);
      carState.speed = carState.velX * -syFinal + carState.velZ * -cyFinal;
      carState.lateralSpeed = carState.velX * cyFinal + carState.velZ * -syFinal;
    }

    carState.slipRatio = damp(
      carState.slipRatio,
      handbrakeInput && absSpeed > 4 ? Math.max(0.55, maxSlipObserved) : maxSlipObserved,
      10,
      dt,
    );

    // 7. Real 4-Corner Suspension Spring-Damper + Pitch (Dive/Squat) + Body Roll
    const targetPitch = clamp(
      -stepLonAccel * 0.0038 + fwdSlope * 0.92,
      -0.09,
      0.09,
    );
    const targetRoll = clamp(
      stepLatAccel * 0.0046 + sideSlope * 0.85,
      -0.08,
      0.08,
    );
    carState.chassisPitch = damp(carState.chassisPitch, targetPitch, 11, dt);
    carState.chassisRoll = damp(carState.chassisRoll, targetRoll, 11, dt);

    // Subtle chassis spring-damper bounce over terrain elevation changes
    const targetBounce = clamp(-Math.abs(stepLonAccel) * 0.0012, -0.025, 0.025);
    const bounceForce = (targetBounce - carState.chassisBounceY) * 68 - carState.chassisBounceVel * 11;
    carState.chassisBounceVel += bounceForce * clamp(dt, 0.001, 0.033);
    carState.chassisBounceY = clamp(
      carState.chassisBounceY + carState.chassisBounceVel * clamp(dt, 0.001, 0.033),
      -0.05,
      0.05,
    );

    // Per-wheel independent shock travel relative to chassis plane
    for (let i = 0; i < 4; i++) {
      const targetShock = clamp(gH[i] - avgGroundY, -0.12, 0.12);
      const springF = (targetShock - carState.wheelShocks[i]) * 110 - carState.wheelShockVels[i] * 14;
      carState.wheelShockVels[i] += springF * clamp(dt, 0.001, 0.033);
      carState.wheelShocks[i] = clamp(
        carState.wheelShocks[i] + carState.wheelShockVels[i] * clamp(dt, 0.001, 0.033),
        -0.13,
        0.13,
      );
    }

    carState.y = avgGroundY;

    // 8. Smooth Chase Camera Follow (pauses briefly while user touches/pinch-zooms camera)
    const nowSec = performance.now() * 0.001;
    const recentlyTouched =
      activePointers.size > 0 || nowSec - carState.lastCameraTouchAt < 1.65;
    if (!recentlyTouched) {
      if (Math.abs(carState.speed) > 0.7) {
        const velYaw = Math.atan2(-carState.velX, -carState.velZ);
        const followYaw =
          carState.speed > 1.0
            ? carState.yaw + angleDelta(carState.yaw, velYaw) * 0.35
            : carState.yaw;
        carState.camYaw += angleDelta(carState.camYaw, followYaw) * (1 - Math.exp(-5.0 * dt));
      }
      if (Math.abs(carState.speed) > 1.2) {
        carState.camPitch = damp(carState.camPitch, DEFAULT_CHASE_PITCH_RAD, 2.0, dt);
      }
    }

    // 9. Engine RPM coupled strictly to road speed + gear ratio + wheelspin
    const liveSpeedKmh = Math.abs(carState.speed) * 3.6;
    const lateralSlideActive = Math.abs(carState.lateralSpeed) > 3.2 && liveSpeedKmh > 16;

    if (carState.engineState === 'off') {
      carState.rpm = damp(carState.rpm, 0, 8, dt);
      carState.gearLabel = targetGearLabel;
    } else if (carState.engineState === 'running') {
      const flareProgress = carState.flareTimer > 0 ? 1 - carState.flareTimer / 0.55 : 1;
      const flareBoost =
        carState.flareTimer > 0 ? Math.pow(Math.max(0, 1 - flareProgress), 1.4) * 520 : 0;
      const engageDip = carState.gearEngageDipTimer > 0 ? -85 : 0;
      let targetRpm = phys.idleRpm + flareBoost + engageDip;

      if (activeGear === 'P' || activeGear === 'N') {
        const atLimiter = throttleInput > 0.85 && carState.rpm > phys.redlineRpm - 260;
        const limiterBounce = atLimiter ? Math.sin(elapsed * 44) * 145 : 0;
        if (atLimiter && Math.sin(elapsed * 44) > 0.92) {
          carAudioEngine.triggerShiftPop(0.95);
        }
        targetRpm =
          phys.idleRpm +
          flareBoost +
          throttleInput * (phys.redlineRpm - phys.idleRpm - 180) +
          limiterBounce;
      } else if (activeGear === 'R') {
        const launchSlip = throttleInput * (1 - clamp(liveSpeedKmh / 14, 0, 1)) * 420;
        targetRpm =
          phys.idleRpm +
          flareBoost +
          (liveSpeedKmh / 65) * 4800 +
          launchSlip;
      } else if (activeGear === 'M') {
        const gearTopKmh = (phys.topSpeedKmh / phys.gears) * activeGearNum;
        const frac = clamp(liveSpeedKmh / Math.max(24, gearTopKmh), 0, 1.04);
        const launchSlip = throttleInput * (1 - clamp(liveSpeedKmh / 18, 0, 1)) * 420;
        const driftFlare = lateralSlideActive && throttleInput > 0.4 ? throttleInput * 750 : 0;
        targetRpm =
          phys.idleRpm +
          flareBoost +
          frac * (phys.redlineRpm - phys.idleRpm) +
          launchSlip +
          driftFlare;
      } else {
        const lowK = activeGearNum === 1 ? 0 : AUTO_SHIFT_UP_KMH[activeGearNum - 2] * 0.64;
        const highK =
          activeGearNum <= AUTO_SHIFT_UP_KMH.length
            ? AUTO_SHIFT_UP_KMH[activeGearNum - 1]
            : phys.topSpeedKmh;
        const frac = clamp((liveSpeedKmh - lowK) / Math.max(20, highK - lowK), 0, 1);
        const launchSlip =
          activeGearNum === 1
            ? throttleInput * (1 - clamp(liveSpeedKmh / 18, 0, 1)) * 460
            : throttleInput * 140;
        const driftFlare = lateralSlideActive && throttleInput > 0.4 ? throttleInput * 750 : 0;
        targetRpm =
          phys.idleRpm +
          flareBoost +
          engageDip +
          frac * (phys.redlineRpm - phys.idleRpm - 480) +
          launchSlip +
          driftFlare +
          (touch.sportMode && liveSpeedKmh > 6 ? 260 : 0);
      }

      const rpmDampRate = targetRpm >= carState.rpm ? 12 : 6.0;
      carState.rpm = damp(
        carState.rpm,
        clamp(targetRpm, phys.idleRpm * 0.9, phys.redlineRpm),
        rpmDampRate,
        dt,
      );
      carState.gearLabel = targetGearLabel;
    }

    // 10. Sync Visual 3D Car + Rolling Tires + Suspension
    const wheelR = activeWheelRadius || 0.36;
    const spinDelta = handbrakeInput ? 0 : clamp((carState.speed * frameDt) / wheelR, -0.35, 0.35);
    carState.wheelRollAngle = (carState.wheelRollAngle + spinDelta) % (Math.PI * 200);

    if (activeVehicle) {
      activeVehicle.root.position.set(carState.x, avgGroundY, carState.z);
      activeVehicle.root.rotation.set(0, carState.yaw, 0);

      const idleVibration = engineRunning ? Math.sin(elapsed * 48) * 0.0018 : 0;
      activeVehicle.applyDynamics({
        steerRad: carState.wheelSteerRad,
        wheelRollAngle: carState.wheelRollAngle,
        chassisPitch: carState.chassisPitch,
        chassisRoll: carState.chassisRoll,
        chassisBounceY: carState.chassisBounceY,
        idleVibration,
        shockOffsets: carState.wheelShocks,
      });

      const signalPulse = Math.floor(elapsed / 0.42) % 2 === 0;
      const leftBlink = (touch.leftSignal || touch.hazard) && signalPulse;
      const rightBlink = (touch.rightSignal || touch.hazard) && signalPulse;
      activeVehicle.setLights(
        touch.lowBeam,
        touch.highBeam,
        brakeInput || handbrakeInput,
        engineRunning,
        activeGear === 'R',
        leftBlink,
        rightBlink,
      );

      if (touch.doorsOpen !== carState.doorsOpen) {
        carState.doorsOpen = touch.doorsOpen;
        activeVehicle.setDoorsOpen(touch.doorsOpen);
      }
      if (touch.hoodOpen !== carState.hoodOpen) {
        carState.hoodOpen = touch.hoodOpen;
        activeVehicle.setHoodOpen(touch.hoodOpen);
      }
      if (touch.bootOpen !== carState.bootOpen) {
        carState.bootOpen = touch.bootOpen;
        activeVehicle.setBootOpen(touch.bootOpen);
      }
      activeVehicle.updateAnimation(dt);
    }

    // 11. Drive Multi-Band Real Audio Engine
    carAudioEngine.update({
      ignition: carState.engineState,
      rpm: carState.rpm,
      throttle: throttleInput,
      speedKmh: liveSpeedKmh,
      slip: carState.slipRatio,
      garageSoftMode: false,
      inGear: activeGear !== 'P' && activeGear !== 'N',
      sportMode: touch.sportMode,
    });
  };

  const updateCamera = (
    dt: number,
    camera: THREE.PerspectiveCamera,
    touch: TouchControlInput,
  ) => {
    const camMode = ((touch.driveCameraIdx % 3) + 3) % 3;

    if (camMode === 2) {
      const fwdX = -Math.sin(carState.yaw);
      const fwdZ = -Math.cos(carState.yaw);
      _camTargetPos.set(
        carState.x + fwdX * 0.18,
        carState.y + 1.32,
        carState.z + fwdZ * 0.18,
      );
      camera.position.lerp(_camTargetPos, 1 - Math.exp(-20 * dt));
      camera.lookAt(
        carState.x + fwdX * 22,
        carState.y + 1.0,
        carState.z + fwdZ * 22,
      );
      return;
    }

    const aspect = camera.aspect || 16 / 9;
    const { lookTarget, camPos } = computeChaseCameraFraming({
      carX: carState.x,
      carY: carState.y,
      carZ: carState.z,
      camYaw: carState.camYaw,
      camPitch: carState.camPitch,
      camDist: carState.camDist,
      camMode,
      aspect,
      groundAt: (x, z) => worldState.groundAt(x, z),
    });

    _lookVec.set(lookTarget.x, lookTarget.y, lookTarget.z);
    _camTargetPos.set(camPos.x, camPos.y, camPos.z);
    camera.position.lerp(_camTargetPos, 1 - Math.exp(-14 * dt));
    camera.lookAt(_lookVec);
  };

  const teleportPlayer = (x: number, z: number, yaw?: number) => {
    const [rx, rz] = worldState.resolveCircle(x, z, 2.2, null);
    const ny = typeof yaw === 'number' ? yaw : carState.yaw;
    const cosY = Math.cos(ny);
    const sinY = Math.sin(ny);
    const hw = (activeTrackWidth || 1.52) * 0.5;
    const hb = (activeWheelbase || 2.79) * 0.5;
    const gy0 = worldState.groundAt(rx - hw * cosY - hb * sinY, rz + hw * sinY - hb * cosY);
    const gy1 = worldState.groundAt(rx + hw * cosY - hb * sinY, rz - hw * sinY - hb * cosY);
    const gy2 = worldState.groundAt(rx - hw * cosY + hb * sinY, rz + hw * sinY + hb * cosY);
    const gy3 = worldState.groundAt(rx + hw * cosY + hb * sinY, rz - hw * sinY + hb * cosY);
    const ry = (gy0 + gy1 + gy2 + gy3) * 0.25;

    carState.x = rx;
    carState.y = ry;
    carState.z = rz;
    carState.velX = 0;
    carState.velZ = 0;
    carState.yawRate = 0;
    carState.speed = 0;
    carState.lateralSpeed = 0;
    carState.wheelSteerRad = 0;
    carState.yaw = ny;
    carState.camYaw = ny;
    carState.camPitch = DEFAULT_CHASE_PITCH_RAD;
    carState.chassisBounceY = 0;
    carState.chassisBounceVel = 0;
    carState.chassisPitch = 0;
    carState.chassisRoll = 0;
    carState.wheelShocks = [0, 0, 0, 0];
    carState.wheelShockVels = [0, 0, 0, 0];
    carState.slipRatio = 0;

    if (activeVehicle) {
      activeVehicle.root.position.set(rx, ry, rz);
      activeVehicle.root.rotation.set(0, ny, 0);
      activeVehicle.applyDynamics({
        steerRad: 0,
        wheelRollAngle: carState.wheelRollAngle,
        chassisPitch: 0,
        chassisRoll: 0,
        chassisBounceY: 0,
        idleVibration: 0,
        shockOffsets: [0, 0, 0, 0],
      });
    }
  };

  const resetDriveCamera = (camera: THREE.PerspectiveCamera) => {
    activePointers.clear();
    prevPinchDist = 0;
    const aspect = camera.aspect || 16 / 9;
    carState.camYaw = carState.yaw;
    carState.camPitch = DEFAULT_CHASE_PITCH_RAD;
    carState.camDist = getDefaultChaseDistance(aspect, false);

    const { lookTarget, camPos } = computeChaseCameraFraming({
      carX: carState.x,
      carY: carState.y,
      carZ: carState.z,
      camYaw: carState.camYaw,
      camPitch: carState.camPitch,
      camDist: carState.camDist,
      camMode: 0,
      aspect,
      groundAt: (x, z) => worldState.groundAt(x, z),
    });
    _lookVec.set(lookTarget.x, lookTarget.y, lookTarget.z);
    camera.position.set(camPos.x, camPos.y, camPos.z);
    camera.lookAt(_lookVec);
  };

  return {
    root,
    peopleCount: 0,
    update: (dt, elapsed, mode, camera, keys, touch) => {
      currentMode = mode;

      if (activeVehicle) {
        activeVehicle.root.visible = mode !== 'garage';
      }

      if (mode === 'garage') {
        carAudioEngine.update({
          ignition: 'off',
          rpm: 0,
          throttle: 0,
          speedKmh: 0,
          slip: 0,
          garageSoftMode: true,
        });
        return;
      }

      if (mode !== 'play') {
        carAudioEngine.update({
          ignition: carState.engineState,
          rpm: carState.engineState === 'running' ? activeSpec.physics.idleRpm || 780 : 0,
          throttle: 0,
          speedKmh: 0,
          slip: 0,
          garageSoftMode: false,
        });
        return;
      }

      updateCarPhysics(dt, elapsed, keys, touch);
      updateCamera(dt, camera, touch);
    },
    setActiveCameraPose: (out, camera) => {
      if (currentMode === 'play') {
        out.x = carState.x;
        out.z = carState.z;
        out.camX = camera.position.x;
        out.camZ = camera.position.z;
        out.yaw = carState.camYaw;
      }
    },
    setActiveVehicle: mountVehicleSpec,
    whenVehicleReady: () => initialMountPromise,
    toggleIgnition,
    setIgnitionOff,
    repairVehicle,
    enterOrExitVehicle: () => {},
    summonCarNearPlayer: () => {},
    teleportPlayer,
    resetDriveCamera,
    getPlayerStatus: () => ({
      inVehicle: true,
      nearVehicle: true,
      vehicleLabel: `${activeSpec.brand} ${activeSpec.name}`,
      vehicleHealth: carState.health,
      engineState: carState.engineState,
      capabilities: activeVehicle?.capabilities ?? {
        ...activeSpec.capabilities,
        hasSteerableFrontWheels: true,
        hasLowBeamLights: true,
        hasHighBeamLights: true,
        hasTurnSignals: false,
        hasHazardLights: false,
        hasHorn: true,
        hasHandbrake: true,
        hasParkingBrake: true,
        hasSportMode: true,
        hasNitrous: true,
        hasDrivetrainSwitch: false,
        hasDoorLocks: true,
        hasManualShifter: true,
        hasCruiseControl: true,
        hasTractionControl: true,
        hasOpeningDoors: true,
        hasOpeningHood: true,
        hasOpeningTrunk: true,
        hasSiren: false,
        hasSpoilerWing: false,
        hasConvertibleRoof: false,
        hasFlyingWings: false,
      },
      speedKmh: Math.round(Math.abs(carState.speed) * 3.6),
      rpm: Math.round(carState.rpm),
      gearLabel: carState.gearLabel,
      wheelSteerRad: carState.wheelSteerRad,
      x: carState.x,
      z: carState.z,
      yaw: carState.yaw,
    }),
    getTrafficPositions: () => EMPTY_TRAFFIC,
    getFocusPoint: () => ({ x: carState.x, z: carState.z }),
    dispose: () => {
      domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      domElement.removeEventListener('wheel', onWheel);
      activeVehicle?.dispose();
      carAudioEngine.dispose();
    },
  };
}
