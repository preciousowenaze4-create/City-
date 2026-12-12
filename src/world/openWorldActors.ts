import * as THREE from 'three';
import { angleDelta, clamp, damp } from './openWorldGeo';
import type { OpenWorldStateHandle } from './openWorldState';
import type { GearMode } from './vehicleCapabilities';
import { SAVED_GARAGE_CONFIG } from './worldLayout';

export interface TouchControlInput {
  moveX: number; // -1..1
  moveY: number; // -1..1 (+1 forward, -1 backward)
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
  sprint: boolean;
  jump: boolean;
}

export interface PlayerActorStatus {
  inVehicle: boolean;
  nearVehicle: boolean;
  vehicleLabel: string;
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
  enterOrExitVehicle: () => void;
  summonCarNearPlayer: () => void;
  teleportPlayer: (x: number, z: number, yaw?: number) => void;
  getPlayerStatus: () => PlayerActorStatus;
  getTrafficPositions: () => readonly TrafficDotInfo[];
  getFocusPoint: () => { x: number; z: number };
  dispose: () => void;
}

const EMPTY_TRAFFIC: readonly TrafficDotInfo[] = [];

const MAX_FRONT_STEER_RAD = (32 * Math.PI) / 180;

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
  root.name = 'OpenWorldExplorerController';

  const outsidePt = SAVED_GARAGE_CONFIG.spawnOutside;

  const explorerState = {
    x: outsidePt.x as number,
    y: worldState.groundAt(outsidePt.x, outsidePt.z),
    z: outsidePt.z as number,
    vy: 0,
    yaw: Math.PI,
    speed: 0, // signed m/s (+ forward, - reverse)
    rpm: 850,
    gearLabel: 'D1',
    wheelSteerRad: 0,
    cruiseTargetSpeed: 0,
    grounded: true,
    camYaw: Math.PI,
    camPitch: 0.16,
    camDist: 6.4,
  };

  let lookPointerId: number | null = null;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let currentMode: 'garage' | 'play' | 'freecam' = 'garage';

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
    explorerState.camYaw -= dx * 0.0055;
    explorerState.camPitch = clamp(explorerState.camPitch + dy * 0.0045, -0.14, 1.15);
  };

  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerId === lookPointerId) {
      lookPointerId = null;
    }
  };

  const onWheel = (e: WheelEvent) => {
    if (currentMode !== 'play') return;
    explorerState.camDist = clamp(explorerState.camDist + e.deltaY * 0.006, 2.8, 22.0);
  };

  domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  domElement.addEventListener('wheel', onWheel, { passive: true });

  const _lookVec = new THREE.Vector3();
  const _camTargetPos = new THREE.Vector3();

  const updateExplorerMotion = (
    dt: number,
    keys: Record<string, boolean>,
    touch: TouchControlInput,
  ) => {
    // Keyboard + Steering Wheel combined directly with ZERO lag
    const keySteer =
      (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) -
      (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
    const steerInput = clamp(touch.steer + keySteer + touch.moveX * 0.9, -1, 1);

    // Front wheel physical angle follows steering wheel instantaneously (0ms lag)
    explorerState.wheelSteerRad = steerInput * MAX_FRONT_STEER_RAD;

    const keyThrottle = keys['KeyW'] || keys['ArrowUp'] ? 1 : 0;
    const keyBrake = Boolean(keys['KeyS'] || keys['ArrowDown']);
    const throttleInput = clamp(
      Math.max(touch.throttle, Math.max(0, touch.moveY), keyThrottle),
      0,
      1,
    );
    const brakeInput = touch.brake || touch.moveY < -0.15 || keyBrake;
    const handbrakeInput = touch.handbrake || Boolean(keys['Space']);

    const sportFactor = touch.sportMode ? 1.25 : 1.0;
    const boostFactor = touch.boost ? 1.55 : 1.0;
    const topForwardSpeed = 58 * sportFactor * (touch.boost ? 1.22 : 1.0); // ~208–260 km/h scaled open world
    const topReverseSpeed = 16;

    // Speed-sensitive steering yaw rate
    const absSpeed = Math.abs(explorerState.speed);
    if (Math.abs(steerInput) > 0.01) {
      const forwardSign = explorerState.speed >= -0.25 ? 1 : -1;
      const moveScale = absSpeed > 0.25 ? clamp(absSpeed / 4.5, 0.35, 1.35) : 0.72;
      const steerRate = 1.95 * moveScale * forwardSign;
      // Right (+1) turns yaw clockwise (-), Left (-1) turns yaw counter-clockwise (+)
      const deltaYaw = -steerInput * steerRate * dt;
      explorerState.yaw += deltaYaw;
      if (lookPointerId === null) {
        explorerState.camYaw += deltaYaw;
      }
    }

    // Re-center chase camera gently behind heading when not dragging look
    if (lookPointerId === null && (absSpeed > 0.8 || Math.abs(steerInput) > 0.02)) {
      explorerState.camYaw +=
        angleDelta(explorerState.camYaw, explorerState.yaw) * (1 - Math.exp(-7.5 * dt));
    }

    // Drivetrain / Gear simulation (P, R, N, D, M)
    const activeGear = touch.gear;
    let targetGearLabel = activeGear === 'M' ? String(touch.manualGear) : activeGear;

    if (handbrakeInput) {
      explorerState.speed = damp(explorerState.speed, 0, 9.5, dt);
      explorerState.cruiseTargetSpeed = 0;
    } else if (activeGear === 'P' || activeGear === 'N') {
      explorerState.speed = damp(explorerState.speed, 0, 2.2, dt);
      explorerState.cruiseTargetSpeed = 0;
    } else if (activeGear === 'R') {
      if (brakeInput) {
        explorerState.speed = damp(explorerState.speed, 0, 10.5, dt);
      } else if (throttleInput > 0.02) {
        explorerState.speed = Math.max(
          -topReverseSpeed,
          explorerState.speed - 24 * throttleInput * dt,
        );
      } else {
        explorerState.speed = damp(explorerState.speed, 0, 2.0, dt);
      }
    } else {
      // D (Automatic) or M (Manual 1..6)
      const manualTopRatio =
        activeGear === 'M' ? clamp(0.24 + (touch.manualGear - 1) * 0.16, 0.24, 1.05) : 1.0;
      const gearMaxSpeed = topForwardSpeed * manualTopRatio;

      if (brakeInput) {
        explorerState.cruiseTargetSpeed = 0;
        if (explorerState.speed > 0.2) {
          explorerState.speed = Math.max(0, explorerState.speed - 36 * dt);
        } else {
          // Slight creep brake hold at 0
          explorerState.speed = damp(explorerState.speed, 0, 12, dt);
        }
      } else if (throttleInput > 0.02) {
        const accel = 22 * sportFactor * boostFactor * throttleInput;
        explorerState.speed = Math.min(gearMaxSpeed, explorerState.speed + accel * dt);
        if (touch.cruiseControl) {
          explorerState.cruiseTargetSpeed = explorerState.speed;
        }
      } else if (touch.cruiseControl && explorerState.speed > 2.5) {
        if (explorerState.cruiseTargetSpeed < 2.5) {
          explorerState.cruiseTargetSpeed = explorerState.speed;
        }
        explorerState.speed = damp(
          explorerState.speed,
          explorerState.cruiseTargetSpeed,
          2.5,
          dt,
        );
      } else {
        explorerState.cruiseTargetSpeed = 0;
        explorerState.speed = damp(explorerState.speed, 0, 1.4, dt);
      }
    }

    // Live Speedometer km/h + Analog Tachometer RPM calculation
    const speedKmh = Math.abs(explorerState.speed) * 3.6;
    let targetRpm = 850;
    if (activeGear === 'P' || activeGear === 'N') {
      targetRpm = 850 + throttleInput * 6400 + (touch.boost ? 500 : 0);
    } else if (activeGear === 'R') {
      targetRpm = 900 + (speedKmh / 55) * 4800 + throttleInput * 1100;
    } else if (activeGear === 'M') {
      const g = clamp(touch.manualGear, 1, 6);
      const gearSpeedBand = g * 34;
      const ratio = clamp(speedKmh / gearSpeedBand, 0, 1.12);
      targetRpm = 950 + ratio * 6500 + throttleInput * 450;
      targetGearLabel = String(g);
    } else {
      // Automatic 6-speed shift curve
      const autoGear =
        speedKmh < 24
          ? 1
          : speedKmh < 54
            ? 2
            : speedKmh < 92
              ? 3
              : speedKmh < 136
                ? 4
                : speedKmh < 184
                  ? 5
                  : 6;
      const bandTop = autoGear * 36;
      const bandLow = (autoGear - 1) * 24;
      const bandFrac = clamp((speedKmh - bandLow) / Math.max(18, bandTop - bandLow), 0, 1);
      targetRpm = 920 + bandFrac * 5600 + throttleInput * 950 + (touch.sportMode ? 480 : 0);
      targetGearLabel = `D${autoGear}`;
    }

    explorerState.rpm = damp(explorerState.rpm, clamp(targetRpm, 820, 7950), 14, dt);
    explorerState.gearLabel = targetGearLabel;

    // Move along world heading with collision resolution
    const moveX = -Math.sin(explorerState.yaw) * explorerState.speed * dt;
    const moveZ = -Math.cos(explorerState.yaw) * explorerState.speed * dt;
    const [rx, rz] = worldState.resolveCircle(
      explorerState.x + moveX,
      explorerState.z + moveZ,
      0.7,
    );
    if (Math.hypot(rx - (explorerState.x + moveX), rz - (explorerState.z + moveZ)) > 0.22) {
      explorerState.speed *= 0.45;
    }
    explorerState.x = rx;
    explorerState.z = rz;

    const groundY = worldState.groundAt(explorerState.x, explorerState.z);
    if (touch.jump && explorerState.grounded) {
      explorerState.vy = 6.2;
      explorerState.grounded = false;
    }
    explorerState.vy -= 16.5 * dt;
    explorerState.y += explorerState.vy * dt;
    if (explorerState.y <= groundY) {
      explorerState.y = groundY;
      explorerState.vy = 0;
      explorerState.grounded = true;
    }
  };

  const updateCamera = (
    dt: number,
    camera: THREE.PerspectiveCamera,
    touch: TouchControlInput,
  ) => {
    const camMode = ((touch.driveCameraIdx % 3) + 3) % 3;
    const eyeHeight = camMode === 2 ? 1.32 : 1.7;
    const targetDist = camMode === 2 ? 0.35 : camMode === 1 ? 10.5 : explorerState.camDist;

    _lookVec.set(explorerState.x, explorerState.y + eyeHeight, explorerState.z);

    if (camMode === 2) {
      // Hood / windshield driver view
      const aheadX = _lookVec.x - Math.sin(explorerState.camYaw) * 14;
      const aheadZ = _lookVec.z - Math.cos(explorerState.camYaw) * 14;
      _camTargetPos.set(_lookVec.x, _lookVec.y, _lookVec.z);
      camera.position.lerp(_camTargetPos, 1 - Math.exp(-18 * dt));
      camera.lookAt(aheadX, _lookVec.y - 0.35, aheadZ);
      return;
    }

    const cp = Math.cos(explorerState.camPitch);
    const sp = Math.sin(explorerState.camPitch);
    const camX = _lookVec.x + Math.sin(explorerState.camYaw) * cp * targetDist;
    const camZ = _lookVec.z + Math.cos(explorerState.camYaw) * cp * targetDist;
    const camY = Math.max(
      _lookVec.y + sp * targetDist,
      worldState.groundAt(camX, camZ) + 0.8,
    );

    _camTargetPos.set(camX, camY, camZ);
    camera.position.lerp(_camTargetPos, 1 - Math.exp(-14 * dt));
    camera.lookAt(_lookVec);
  };

  const teleportPlayer = (x: number, z: number, yaw?: number) => {
    const [rx, rz] = worldState.resolveCircle(x, z, 0.7, null);
    const ry = worldState.groundAt(rx, rz);
    const ny = typeof yaw === 'number' ? yaw : explorerState.yaw;
    explorerState.x = rx;
    explorerState.y = ry;
    explorerState.z = rz;
    explorerState.vy = 0;
    explorerState.speed = 0;
    explorerState.rpm = 850;
    explorerState.yaw = ny;
    explorerState.camYaw = ny;
  };

  return {
    root,
    peopleCount: 0,
    update: (dt, _elapsed, mode, camera, keys, touch) => {
      currentMode = mode;
      if (mode !== 'play') return;
      updateExplorerMotion(dt, keys, touch);
      updateCamera(dt, camera, touch);
    },
    setActiveCameraPose: (out, camera) => {
      if (currentMode === 'play') {
        out.x = explorerState.x;
        out.z = explorerState.z;
        out.camX = camera.position.x;
        out.camZ = camera.position.z;
        out.yaw = explorerState.camYaw;
      }
    },
    enterOrExitVehicle: () => {},
    summonCarNearPlayer: () => {},
    teleportPlayer,
    getPlayerStatus: () => ({
      inVehicle: false,
      nearVehicle: false,
      vehicleLabel: '',
      speedKmh: Math.round(Math.abs(explorerState.speed) * 3.6),
      rpm: Math.round(explorerState.rpm),
      gearLabel: explorerState.gearLabel,
      wheelSteerRad: explorerState.wheelSteerRad,
      x: explorerState.x,
      z: explorerState.z,
      yaw: explorerState.yaw,
    }),
    getTrafficPositions: () => EMPTY_TRAFFIC,
    getFocusPoint: () => ({ x: explorerState.x, z: explorerState.z }),
    dispose: () => {
      domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      domElement.removeEventListener('wheel', onWheel);
    },
  };
}
