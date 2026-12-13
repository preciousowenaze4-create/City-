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
  manualGear: number; // 1..6 when gear === 'M'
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
  getPlayerStatus: () => PlayerActorStatus;
  getTrafficPositions: () => readonly TrafficDotInfo[];
  getFocusPoint: () => { x: number; z: number };
  dispose: () => void;
}

const EMPTY_TRAFFIC: readonly TrafficDotInfo[] = [];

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

  const carState = {
    x: outsidePt.x as number,
    y: worldState.groundAt(outsidePt.x, outsidePt.z),
    z: outsidePt.z as number,
    yaw: 0,
    speed: 0, // signed m/s (+ forward, - reverse)
    prevSpeed: 0,
    rpm: 0,
    gearLabel: 'P',
    prevGearNum: 1,
    wheelSteerRad: 0,
    wheelRollAngle: 0,
    cruiseTargetSpeed: 0,
    health: 100,
    engineState: 'off' as EngineIgnitionState,
    crankTimer: 0,
    flareTimer: 0,
    chassisPitch: 0,
    chassisRoll: 0,
    chassisBounceY: 0,
    chassisBounceVel: 0,
    lastImpactAt: -10,
    doorsOpen: false,
    hoodOpen: false,
    bootOpen: false,
    camYaw: 0,
    camPitch: 0.14,
    camDist: 4.9,
  };

  // Start loading the user's selected car immediately and track completion for boot await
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
    } catch (err) {
      console.error('[openWorldActors] Failed to mount player vehicle:', err);
    }
  };

  let lookPointerId: number | null = null;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let currentMode: 'garage' | 'play' | 'freecam' = 'garage';

  const initialMountPromise = mountVehicleSpec(activeSpec);

  const onPointerDown = (e: PointerEvent) => {
    if (currentMode !== 'play' || lookPointerId !== null) return;
    lookPointerId = e.pointerId;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  };

  const onPointerMove = (e: PointerEvent) => {
    if (currentMode !== 'play' || e.pointerId !== lookPointerId) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    carState.camYaw -= dx * 0.0055;
    carState.camPitch = clamp(carState.camPitch + dy * 0.0045, -0.06, 0.95);
  };

  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerId === lookPointerId) {
      lookPointerId = null;
    }
  };

  const onWheel = (e: WheelEvent) => {
    if (currentMode !== 'play') return;
    carState.camDist = clamp(carState.camDist + e.deltaY * 0.006, 3.6, 18.0);
  };

  domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  domElement.addEventListener('wheel', onWheel, { passive: true });

  const _lookVec = new THREE.Vector3();
  const _camTargetPos = new THREE.Vector3();
  const _wheelWorld = new THREE.Vector3();

  const toggleIgnition = () => {
    void carAudioEngine.unlock();
    if (carState.health <= 5) {
      carState.health = 100;
      activeVehicle?.setDamageVisual(0);
    }
    if (carState.engineState === 'off') {
      carState.engineState = 'cranking';
      carState.crankTimer = 0.54;
      carState.flareTimer = 0;
      carState.rpm = 300;
    } else {
      carState.engineState = 'off';
      carState.crankTimer = 0;
      carState.flareTimer = 0;
    }
  };

  const setIgnitionOff = () => {
    carState.engineState = 'off';
    carState.crankTimer = 0;
    carState.flareTimer = 0;
    carState.rpm = 0;
  };

  const repairVehicle = () => {
    carState.health = 100;
    activeVehicle?.setDamageVisual(0);
  };

  const resolveCarHullCollisions = (elapsed: number): number => {
    // 3 overlapping hull circles along centerline scaled to 1.24x chassis so nose/rear never clip into houses
    const fwdX = -Math.sin(carState.yaw);
    const fwdZ = -Math.cos(carState.yaw);
    const hullOffsets = [1.65, 0.0, -1.65];
    const hullRadius = 1.22;
    let totalPushX = 0;
    let totalPushZ = 0;
    let maxPush = 0;

    for (let iter = 0; iter < 2; iter++) {
      for (const offset of hullOffsets) {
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
          // Slight glancing yaw deflection when nose or tail strikes wall
          if (offset !== 0 && Math.abs(carState.speed) > 1.5) {
            const cross = fwdX * dz - fwdZ * dx;
            carState.yaw += clamp(cross * Math.sign(offset) * 0.25, -0.14, 0.14);
          }
        }
      }
    }

    if (maxPush > 0.001) {
      const pushMag = Math.hypot(totalPushX, totalPushZ) || 1;
      const nx = totalPushX / pushMag;
      const nz = totalPushZ / pushMag;
      const intoWallSpeed = -(fwdX * carState.speed * nx + fwdZ * carState.speed * nz);
      if (intoWallSpeed > 1.0) {
        // Rebound slightly & scrub speed sharply
        carState.speed = -carState.speed * 0.22;
        if (intoWallSpeed > 5.5 && elapsed - carState.lastImpactAt > 0.4) {
          carState.lastImpactAt = elapsed;
          const severity = clamp((intoWallSpeed - 5.0) / 36.0, 0.18, 1.0);
          carState.health = Math.max(0, Math.round(carState.health - severity * 34));
          carState.chassisBounceVel -= 1.8 * severity;
          carState.chassisPitch -= 0.06 * severity;
          carAudioEngine.triggerImpact(severity);
          activeVehicle?.setDamageVisual(1 - carState.health / 100);
          if (carState.health <= 0) {
            setIgnitionOff();
          }
        }
      } else {
        // Wall slide friction
        carState.speed *= 0.88;
      }
    }
    return maxPush;
  };

  const updateCarPhysics = (
    dt: number,
    elapsed: number,
    keys: Record<string, boolean>,
    touch: TouchControlInput,
  ) => {
    const phys = activeSpec.physics;
    const maxSteerRad = (phys.maxSteerDeg * Math.PI) / 180;

    // 1. Responsive smoothed Front Wheel Steering (zero jitter, crisp wheel turn)
    const keySteer =
      (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) -
      (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
    const steerInput = clamp(touch.steer + keySteer + touch.moveX * 0.9, -1, 1);
    carState.wheelSteerRad = damp(carState.wheelSteerRad, steerInput * maxSteerRad, 22, dt);

    // 2. Ignition Crank -> Cold-Start Fire Bark -> Clean Cut to Boiling Idle
    if (carState.engineState === 'cranking') {
      carState.crankTimer -= dt;
      carState.rpm = damp(carState.rpm, 310 + Math.sin(elapsed * 26) * 28, 14, dt);
      if (carState.crankTimer <= 0) {
        carState.engineState = 'running';
        carState.flareTimer = 0.92;
        carState.rpm = phys.idleRpm + 900;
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

    // 3. Real 2026 BMW M2 CS Acceleration, 1700 kg Weight & Creep (~302 km/h, 0-100 in ~3.7s)
    const topForwardSpeed =
      (phys.topSpeedKmh / 3.6) * (touch.sportMode ? 1.05 : 1.0) * (touch.boost ? 1.15 : 1.0);
    const topReverseSpeed = 18.5; // ~67 km/h reverse
    const sportMul = touch.sportMode ? 1.15 : 1.0;
    const boostMul = touch.boost ? 1.32 : 1.0;
    const powerRatio = (phys.horsepower / phys.weightKg) * 19.5;

    carState.prevSpeed = carState.speed;
    const activeGear = touch.gear;
    let targetGearLabel = activeGear === 'M' ? String(touch.manualGear) : activeGear;

    if (handbrakeInput) {
      carState.speed = damp(carState.speed, 0, 7.5, dt);
      carState.cruiseTargetSpeed = 0;
    } else if (!engineRunning || activeGear === 'P' || activeGear === 'N') {
      // Park locks wheels firmly; Neutral / engine-off coasts cleanly
      carState.speed = damp(carState.speed, 0, activeGear === 'P' ? 9.0 : 0.7, dt);
      carState.cruiseTargetSpeed = 0;
    } else if (activeGear === 'R') {
      if (brakeInput) {
        carState.speed = damp(carState.speed, 0, 9.5, dt);
      } else if (throttleInput > 0.02) {
        carState.speed = Math.max(
          -topReverseSpeed,
          carState.speed - 9.2 * throttleInput * dt,
        );
      } else if (carState.speed > -1.65) {
        // Automatic reverse creep (~6 km/h) when brake released
        carState.speed = damp(carState.speed, -1.65, 2.2, dt);
      } else {
        carState.speed = damp(carState.speed, -1.65, 0.85, dt);
      }
    } else {
      const manualCap =
        activeGear === 'M'
          ? clamp(0.18 + (touch.manualGear - 1) * (0.86 / Math.max(1, phys.gears - 1)), 0.18, 1.04)
          : 1.0;
      const gearMax = topForwardSpeed * manualCap;

      if (brakeInput) {
        carState.cruiseTargetSpeed = 0;
        if (carState.speed > 0.25) {
          carState.speed = Math.max(0, carState.speed - 28.0 * dt);
        } else {
          carState.speed = damp(carState.speed, 0, 12, dt);
        }
      } else if (throttleInput > 0.02) {
        // Torque taper as speed approaches aerodynamic drag top speed
        const speedFrac = clamp(Math.abs(carState.speed) / Math.max(10, gearMax), 0, 1);
        const dragCurve = Math.max(0.18, 1.0 - speedFrac * 0.76);
        const accel = powerRatio * sportMul * boostMul * dragCurve * throttleInput;
        carState.speed = Math.min(gearMax, carState.speed + accel * dt);
        if (touch.cruiseControl) {
          carState.cruiseTargetSpeed = carState.speed;
        }
      } else if (touch.cruiseControl && carState.speed > 3.0) {
        if (carState.cruiseTargetSpeed < 3.0) {
          carState.cruiseTargetSpeed = carState.speed;
        }
        carState.speed = damp(carState.speed, carState.cruiseTargetSpeed, 2.2, dt);
      } else if (carState.speed < 1.85) {
        // Authentic 8-speed automatic forward creep (~6.7 km/h) when brake is released
        carState.cruiseTargetSpeed = 0;
        carState.speed = damp(carState.speed, 1.85, 2.2, dt);
      } else {
        carState.cruiseTargetSpeed = 0;
        // Natural aerodynamic + engine braking coastdown toward idle creep
        carState.speed = damp(carState.speed, 1.85, 0.55, dt);
      }
    }

    // 4. Ackermann Bicycle-Model Turning (only steers heading while moving — front tires steer even stationary!)
    const wheelbase = activeVehicle?.wheelbase ?? 2.79;
    const absSpeed = Math.abs(carState.speed);
    if (Math.abs(carState.wheelSteerRad) > 0.002 && absSpeed > 0.15) {
      // High-speed understeer damping so corners feel planted and smooth
      const highSpeedDamp = clamp(1.0 - absSpeed / 120, 0.34, 1.0);
      const effectiveAngle = carState.wheelSteerRad * highSpeedDamp;
      const curvature = Math.tan(effectiveAngle) / wheelbase;
      const deltaYaw = -carState.speed * curvature * dt;
      carState.yaw += deltaYaw;
      if (lookPointerId === null) {
        carState.camYaw += deltaYaw * 0.85;
      }
    }

    // Smooth camera follow behind car heading
    if (lookPointerId === null && absSpeed > 0.8) {
      carState.camYaw +=
        angleDelta(carState.camYaw, carState.yaw) * (1 - Math.exp(-5.8 * dt));
    }

    // 5. Advance Position + Resolve 3-Circle Building Collisions
    const stepX = -Math.sin(carState.yaw) * carState.speed * dt;
    const stepZ = -Math.cos(carState.yaw) * carState.speed * dt;
    carState.x += stepX;
    carState.z += stepZ;
    resolveCarHullCollisions(elapsed);

    // 6. Real-Time Engine RPM & 8-Speed M Steptronic Shift Calculation
    const speedKmh = Math.abs(carState.speed) * 3.6;
    if (carState.engineState === 'off') {
      carState.rpm = damp(carState.rpm, 0, 8, dt);
      carState.gearLabel = activeGear === 'M' ? String(touch.manualGear) : activeGear;
    } else if (carState.engineState === 'running') {
      let targetRpm = phys.idleRpm;
      // Cold-start bark flare: rapid sweep up to ~2,460 RPM, then clean cut down to boiling idle
      const flareProgress = carState.flareTimer > 0 ? 1 - carState.flareTimer / 0.92 : 1;
      const flareBoost =
        carState.flareTimer > 0
          ? flareProgress < 0.22
            ? (flareProgress / 0.22) * 1680
            : Math.pow(Math.max(0, 1 - (flareProgress - 0.22) / 0.78), 1.65) * 1680
          : 0;

      if (activeGear === 'P' || activeGear === 'N') {
        const atLimiter = throttleInput > 0.88 && carState.rpm > phys.redlineRpm - 280;
        const limiterBounce = atLimiter ? Math.sin(elapsed * 46) * 140 : 0;
        if (atLimiter && Math.sin(elapsed * 46) > 0.92) {
          carAudioEngine.triggerShiftPop(0.95);
        }
        targetRpm =
          phys.idleRpm +
          flareBoost +
          throttleInput * (phys.redlineRpm - phys.idleRpm - 200) +
          limiterBounce;
      } else if (activeGear === 'R') {
        targetRpm = phys.idleRpm + (speedKmh / 65) * 4800 + throttleInput * 950;
      } else if (activeGear === 'M') {
        const g = clamp(touch.manualGear, 1, phys.gears);
        const gearTopKmh = (phys.topSpeedKmh / phys.gears) * g;
        const frac = clamp(speedKmh / Math.max(24, gearTopKmh), 0, 1.05);
        targetRpm =
          phys.idleRpm + flareBoost + frac * (phys.redlineRpm - phys.idleRpm) + throttleInput * 380;
        targetGearLabel = String(g);
        if (g !== carState.prevGearNum) {
          if (g > carState.prevGearNum) {
            carAudioEngine.triggerShiftPop();
          }
          carState.prevGearNum = g;
        }
      } else {
        // 8-Speed BMW M Steptronic Auto Shift Schedule (crisp city & highway shifts)
        const thresholds = [0, 34, 68, 106, 148, 192, 236, 274, 310];
        let g = 1;
        while (g < phys.gears && speedKmh > thresholds[g]) {
          g++;
        }
        if (g !== carState.prevGearNum) {
          if (g > carState.prevGearNum && speedKmh > 14) {
            carAudioEngine.triggerShiftPop();
          }
          carState.prevGearNum = g;
        }
        const lowK = Math.max(0, thresholds[g - 1] * 0.7);
        const highK = thresholds[g];
        const frac = clamp((speedKmh - lowK) / Math.max(18, highK - lowK), 0, 1);
        targetRpm =
          phys.idleRpm +
          flareBoost +
          frac * (phys.redlineRpm - phys.idleRpm - 550) +
          throttleInput * 820 +
          (touch.sportMode ? 450 : 0);
        targetGearLabel = `D${g}`;
      }

      const rpmDampRate = targetRpm >= carState.rpm ? 12 : 4.5;
      carState.rpm = damp(
        carState.rpm,
        clamp(targetRpm, phys.idleRpm, phys.redlineRpm),
        rpmDampRate,
        dt,
      );
      carState.gearLabel = targetGearLabel;
    }

    // 7. Wheel Rolling (anti-aliased for 10-spoke rims) + 4-Corner Terrain Contact
    const wheelR = activeVehicle?.wheelRadius ?? 0.42;
    const rawRollDelta = (carState.speed * dt) / Math.max(0.2, wheelR);
    const maxVisDelta = 0.29;
    const visRollDelta =
      Math.abs(rawRollDelta) > maxVisDelta
        ? Math.sign(rawRollDelta) * maxVisDelta
        : rawRollDelta;
    carState.wheelRollAngle = (carState.wheelRollAngle + visRollDelta) % (Math.PI * 200);

    const longAccel = clamp((carState.speed - carState.prevSpeed) / Math.max(dt, 0.008), -24, 24);
    const latAccel = clamp(
      carState.speed * (Math.tan(carState.wheelSteerRad) / Math.max(2.0, wheelbase)) * 0.55,
      -12,
      12,
    );

    if (activeVehicle) {
      const { fl, fr, rl, rr } = activeVehicle.wheels;
      const units = [fl, fr, rl, rr];
      const groundSamples: number[] = [];

      // Sample ground directly beneath each tire contact patch
      for (const unit of units) {
        if (!unit) {
          groundSamples.push(carState.y);
          continue;
        }
        const cosY = Math.cos(carState.yaw);
        const sinY = Math.sin(carState.yaw);
        const wx = carState.x + unit.basePos.x * cosY + unit.basePos.z * sinY;
        const wz = carState.z - unit.basePos.x * sinY + unit.basePos.z * cosY;
        const gy = worldState.groundAt(wx, wz);
        groundSamples.push(gy);
      }

      const yFL = groundSamples[0];
      const yFR = groundSamples[1];
      const yRL = groundSamples[2];
      const yRR = groundSamples[3];
      const avgGroundY = (yFL + yFR + yRL + yRR) * 0.25;
      carState.y = avgGroundY;

      // Damped 1700 kg suspension spring bounce from curbs / bumps / longitudinal G
      const roadChatter =
        absSpeed > 1.2
          ? Math.sin(elapsed * 20 + carState.x * 0.65) * clamp(absSpeed / 70, 0, 1) * 0.008
          : 0;
      const springForce = -78 * carState.chassisBounceY - 9.5 * carState.chassisBounceVel;
      carState.chassisBounceVel += springForce * dt;
      carState.chassisBounceY = clamp(
        carState.chassisBounceY + carState.chassisBounceVel * dt + roadChatter,
        -0.075,
        0.075,
      );

      // Pitch (+nose up on acceleration, -nose down under hard braking) + terrain incline
      const frontAvg = (yFL + yFR) * 0.5;
      const rearAvg = (yRL + yRR) * 0.5;
      const terrainPitch = Math.atan2(frontAvg - rearAvg, activeVehicle.wheelbase);
      const accelPitch = clamp(longAccel * 0.0042, -0.055, 0.055);
      carState.chassisPitch = damp(
        carState.chassisPitch,
        terrainPitch + accelPitch,
        9.5,
        dt,
      );

      // Roll from cross-slope + cornering lateral G
      const leftAvg = (yFL + yRL) * 0.5;
      const rightAvg = (yFR + yRR) * 0.5;
      const terrainRoll = Math.atan2(rightAvg - leftAvg, activeVehicle.trackWidth);
      const cornerRoll = clamp(-latAccel * 0.0068, -0.072, 0.072);
      carState.chassisRoll = damp(
        carState.chassisRoll,
        terrainRoll + cornerRoll,
        9.5,
        dt,
      );

      // Mount root cleanly on ground plane
      activeVehicle.root.position.set(carState.x, avgGroundY, carState.z);
      activeVehicle.root.rotation.set(0, carState.yaw, 0);

      // Compute 4-corner suspension shock travel so tires stay flush to terrain without clipping
      const shockOffsets: [number, number, number, number] = [0, 0, 0, 0];
      for (let i = 0; i < units.length; i++) {
        const unit = units[i];
        if (!unit) continue;
        const deltaGround = clamp(groundSamples[i] - avgGroundY, -0.22, 0.24);
        unit.shockOffset = damp(unit.shockOffset, deltaGround, 18, dt);
        shockOffsets[i] = unit.shockOffset;
      }

      // Apply sprung chassis pitch/roll/bounce + wheel steering/spin + interior steering wheel
      const idleVibration =
        engineRunning && absSpeed < 1.5 ? Math.sin(elapsed * 54) * 0.0012 : 0;
      activeVehicle.applyDynamics({
        steerRad: carState.wheelSteerRad,
        wheelRollAngle: carState.wheelRollAngle,
        chassisPitch: carState.chassisPitch,
        chassisRoll: carState.chassisRoll,
        chassisBounceY: carState.chassisBounceY,
        idleVibration,
        shockOffsets,
      });

      // Update real Headlights + Taillights + Brake Lights + Reverse Lights + Turn Signals + Doors/Hood/Boot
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

    // 8. Drive Live Audio Engine (unified S58 Inline-6 voice)
    const slip =
      absSpeed > 7 && Math.abs(carState.wheelSteerRad) > 0.28
        ? clamp((absSpeed / 45) * (Math.abs(carState.wheelSteerRad) / 0.58), 0, 1)
        : 0;
    carAudioEngine.update({
      ignition: carState.engineState,
      rpm: carState.rpm,
      throttle: throttleInput,
      speedKmh,
      slip,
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
      // Driver windshield / hood POV looking ahead over BMW M2 CS hood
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

    _lookVec.set(carState.x, carState.y + 1.15, carState.z);
    const targetDist = camMode === 1 ? 7.2 : carState.camDist;
    const cp = Math.cos(carState.camPitch);
    const sp = Math.sin(carState.camPitch);
    const camX = _lookVec.x + Math.sin(carState.camYaw) * cp * targetDist;
    const camZ = _lookVec.z + Math.cos(carState.camYaw) * cp * targetDist;
    const camY = Math.max(
      _lookVec.y + sp * targetDist,
      worldState.groundAt(camX, camZ) + 0.75,
    );

    _camTargetPos.set(camX, camY, camZ);
    camera.position.lerp(_camTargetPos, 1 - Math.exp(-14 * dt));
    camera.lookAt(_lookVec);
  };

  const teleportPlayer = (x: number, z: number, yaw?: number) => {
    const [rx, rz] = worldState.resolveCircle(x, z, 2.2, null);
    const ry = worldState.groundAt(rx, rz);
    const ny = typeof yaw === 'number' ? yaw : carState.yaw;
    carState.x = rx;
    carState.y = ry;
    carState.z = rz;
    carState.speed = 0;
    carState.prevSpeed = 0;
    carState.yaw = ny;
    carState.camYaw = ny;
    carState.chassisBounceY = 0;
    carState.chassisBounceVel = 0;
    if (activeVehicle) {
      activeVehicle.root.position.set(rx, ry, rz);
      activeVehicle.root.rotation.set(0, ny, 0);
      _wheelWorld.set(rx, ry, rz);
    }
  };

  return {
    root,
    peopleCount: 0,
    update: (dt, elapsed, mode, camera, keys, touch, hasShowroomCar = true) => {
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
          garageSoftMode: false,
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
