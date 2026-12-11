import * as THREE from 'three';
import { angleDelta, clamp, damp } from './openWorldGeo';
import type { OpenWorldStateHandle } from './openWorldState';
import { SAVED_GARAGE_CONFIG } from './worldLayout';

export interface TouchControlInput {
  moveX: number; // -1..1 (strafe/turn)
  moveY: number; // -1..1 (+1 forward, -1 backward)
  sprint: boolean;
  jump: boolean;
  brake: boolean;
  boost: boolean;
}

export interface PlayerActorStatus {
  inVehicle: boolean;
  nearVehicle: boolean;
  vehicleLabel: string;
  speedKmh: number;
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
    speed: 0,
    grounded: true,
    camYaw: Math.PI,
    camPitch: 0.2,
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
    explorerState.camPitch = clamp(explorerState.camPitch + dy * 0.0045, -0.18, 1.15);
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
    let inX = touch.moveX;
    let inY = touch.moveY;
    if (keys['KeyW'] || keys['ArrowUp']) inY += 1;
    if (keys['KeyS'] || keys['ArrowDown']) inY -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) inX += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) inX -= 1;

    const mag = Math.hypot(inX, inY);
    if (mag > 1) {
      inX /= mag;
      inY /= mag;
    }

    const sprinting =
      touch.sprint || Boolean(keys['ShiftLeft'] || keys['ShiftRight']) || mag > 0.85;
    const maxSpeed = sprinting ? 14.0 : 6.4;

    const sinC = Math.sin(explorerState.camYaw);
    const cosC = Math.cos(explorerState.camYaw);
    const fwdX = -sinC;
    const fwdZ = -cosC;
    const rightX = cosC;
    const rightZ = -sinC;

    const wishX = fwdX * inY + rightX * inX;
    const wishZ = fwdZ * inY + rightZ * inX;
    const wishLen = Math.hypot(wishX, wishZ);

    if (wishLen > 0.05) {
      const targetYaw = Math.atan2(-wishX, -wishZ);
      explorerState.yaw +=
        angleDelta(explorerState.yaw, targetYaw) * (1 - Math.exp(-12 * dt));
      explorerState.speed = damp(
        explorerState.speed,
        maxSpeed * Math.min(1, wishLen),
        10,
        dt,
      );
    } else {
      explorerState.speed = damp(explorerState.speed, 0, 12, dt);
    }

    const moveX = -Math.sin(explorerState.yaw) * explorerState.speed * dt;
    const moveZ = -Math.cos(explorerState.yaw) * explorerState.speed * dt;
    const [rx, rz] = worldState.resolveCircle(
      explorerState.x + moveX,
      explorerState.z + moveZ,
      0.4,
    );
    explorerState.x = rx;
    explorerState.z = rz;

    const groundY = worldState.groundAt(explorerState.x, explorerState.z);
    if ((touch.jump || keys['Space']) && explorerState.grounded) {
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

  const updateCamera = (dt: number, camera: THREE.PerspectiveCamera) => {
    _lookVec.set(explorerState.x, explorerState.y + 1.65, explorerState.z);

    const dist = explorerState.camDist;
    const cp = Math.cos(explorerState.camPitch);
    const sp = Math.sin(explorerState.camPitch);
    const camX = _lookVec.x + Math.sin(explorerState.camYaw) * cp * dist;
    const camZ = _lookVec.z + Math.cos(explorerState.camYaw) * cp * dist;
    const camY = Math.max(
      _lookVec.y + sp * dist,
      worldState.groundAt(camX, camZ) + 0.7,
    );

    _camTargetPos.set(camX, camY, camZ);
    camera.position.lerp(_camTargetPos, 1 - Math.exp(-14 * dt));
    camera.lookAt(_lookVec);
  };

  const teleportPlayer = (x: number, z: number, yaw?: number) => {
    const [rx, rz] = worldState.resolveCircle(x, z, 0.4, null);
    const ry = worldState.groundAt(rx, rz);
    const ny = typeof yaw === 'number' ? yaw : explorerState.yaw;
    explorerState.x = rx;
    explorerState.y = ry;
    explorerState.z = rz;
    explorerState.vy = 0;
    explorerState.speed = 0;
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
      updateCamera(dt, camera);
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
      speedKmh: Math.round(explorerState.speed * 3.6),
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
