import * as CANNON from 'cannon-es';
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

  // ---------------------------------------------------------------------------
  // Real 4-Wheel Rigid-Body + Suspension Physics World (cannon-es RaycastVehicle)
  // ---------------------------------------------------------------------------
  const physicsWorld = new CANNON.World({
    gravity: new CANNON.Vec3(0, -9.82, 0),
  });
  physicsWorld.broadphase = new CANNON.SAPBroadphase(physicsWorld);
  physicsWorld.defaultContactMaterial.friction = 0.05;
  physicsWorld.defaultContactMaterial.restitution = 0.08;

  // Shared static ground body representing the continuous procedural open-world surface
  const groundBody = new CANNON.Body({ mass: 0 });
  physicsWorld.addBody(groundBody);

  const SUSPENSION_REST = 0.38;
  const SUSPENSION_STIFFNESS = 38;
  const CHASSIS_CONN_Y = -0.04;
  // Static compression at rest = (9.82 / 4) / 38 = ~0.0646 m
  const STATIC_SAG = 9.82 / (4 * SUSPENSION_STIFFNESS);
  const REST_WHEEL_LEN = SUSPENSION_REST - STATIC_SAG;

  let chassisBody: CANNON.Body | null = null;
  let raycastVehicle: CANNON.RaycastVehicle | null = null;
  let activeWheelRadius = 0.36;
  let activeWheelbase = 2.79;
  let activeTrackWidth = 1.52;

  const carState = {
    x: outsidePt.x as number,
    y: worldState.groundAt(outsidePt.x, outsidePt.z),
    z: outsidePt.z as number,
    yaw: 0,
    speed: 0, // signed forward m/s (+ forward, - reverse)
    lateralSpeed: 0, // m/s side slip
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
    lastImpactAt: -10,
    doorsOpen: false,
    hoodOpen: false,
    bootOpen: false,
    camYaw: 0,
    camPitch: DEFAULT_CHASE_PITCH_RAD,
    camDist: 7.4,
  };

  const _rayTarget = new CANNON.Vec3();
  const _rayDir = new CANNON.Vec3();
  const _contactVel = new CANNON.Vec3();
  const _hitNormal = new THREE.Vector3();

  const buildPhysicsVehicle = (
    spec: GarageVehicleSpec,
    instance: PlayerVehicleInstance | null,
  ) => {
    if (raycastVehicle) {
      raycastVehicle.removeFromWorld(physicsWorld);
      raycastVehicle = null;
    }

    activeWheelRadius = instance?.wheelRadius ?? 0.36;
    activeWheelbase = instance?.wheelbase ?? 2.79;
    activeTrackWidth = instance?.trackWidth ?? 1.52;

    const restCenterOffsetY = activeWheelRadius + REST_WHEEL_LEN - CHASSIS_CONN_Y;
    const mass = spec.physics.weightKg || 1700;

    const body = new CANNON.Body({
      mass,
      position: new CANNON.Vec3(
        carState.x,
        worldState.groundAt(carState.x, carState.z) + restCenterOffsetY,
        carState.z,
      ),
      linearDamping: 0.012,
      angularDamping: 0.22,
    });
    // Low-CG sports coupe chassis collision box
    body.addShape(
      new CANNON.Box(
        new CANNON.Vec3(
          activeTrackWidth * 0.56,
          0.34,
          activeWheelbase * 0.78,
        ),
      ),
      new CANNON.Vec3(0, 0.24, 0),
    );
    body.quaternion.setFromEuler(0, carState.yaw, 0);
    // Spawn cleanly held in X/Z/Yaw while vertical suspension settles onto the real ground
    body.linearFactor.set(0, 1, 0);
    body.angularFactor.set(0.35, 0, 0.35);

    const vehicle = new CANNON.RaycastVehicle({
      chassisBody: body,
      indexRightAxis: 0,
      indexUpAxis: 1,
      indexForwardAxis: 2,
    });

    const frontZ = instance?.wheels.fl?.basePos.z ?? -activeWheelbase * 0.5;
    const rearZ = instance?.wheels.rl?.basePos.z ?? activeWheelbase * 0.5;
    const leftX = instance?.wheels.fl?.basePos.x ?? -activeTrackWidth * 0.5;
    const rightX = instance?.wheels.fr?.basePos.x ?? activeTrackWidth * 0.5;

    const baseWheelOpts = {
      radius: activeWheelRadius,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      suspensionStiffness: SUSPENSION_STIFFNESS,
      suspensionRestLength: SUSPENSION_REST,
      frictionSlip: 3.85,
      dampingRelaxation: 4.6,
      dampingCompression: 5.0,
      maxSuspensionForce: mass * 46,
      rollInfluence: 0.14,
      axleLocal: new CANNON.Vec3(1, 0, 0),
      maxSuspensionTravel: 0.24,
      customSlidingRotationalSpeed: 24,
      useCustomSlidingRotationalSpeed: false,
    };

    // Wheel 0: FL, Wheel 1: FR, Wheel 2: RL, Wheel 3: RR
    vehicle.addWheel({
      ...baseWheelOpts,
      isFrontWheel: true,
      chassisConnectionPointLocal: new CANNON.Vec3(leftX, CHASSIS_CONN_Y, frontZ),
    });
    vehicle.addWheel({
      ...baseWheelOpts,
      isFrontWheel: true,
      chassisConnectionPointLocal: new CANNON.Vec3(rightX, CHASSIS_CONN_Y, frontZ),
    });
    vehicle.addWheel({
      ...baseWheelOpts,
      isFrontWheel: false,
      frictionSlip: 3.45,
      chassisConnectionPointLocal: new CANNON.Vec3(leftX, CHASSIS_CONN_Y, rearZ),
    });
    vehicle.addWheel({
      ...baseWheelOpts,
      isFrontWheel: false,
      frictionSlip: 3.45,
      chassisConnectionPointLocal: new CANNON.Vec3(rightX, CHASSIS_CONN_Y, rearZ),
    });

    // Override castRay so every tire queries the streaming open-world heightfield directly
    // (works across all cities, ramps, bridges, hills, and unlimited procedural roads).
    vehicle.castRay = (wheel: CANNON.WheelInfo): number => {
      vehicle.updateWheelTransformWorld(wheel);
      const raylen = wheel.suspensionRestLength + wheel.radius;
      wheel.directionWorld.scale(raylen, _rayDir);
      const source = wheel.chassisConnectionPointWorld;
      source.vadd(_rayDir, _rayTarget);

      const rr = wheel.raycastResult as CANNON.RaycastResult & {
        groundObject: number;
      };
      rr.reset();

      // Approximate ground intersection beneath the wheel contact point
      const wx = _rayTarget.x;
      const wz = _rayTarget.z;
      const gy = worldState.groundAt(wx, wz);

      // Smooth contact-patch terrain normal (0.85m prevents micro-curb hooking spikes)
      const sampleStep = 0.85;
      const hL = worldState.groundAt(wx - sampleStep, wz);
      const hR = worldState.groundAt(wx + sampleStep, wz);
      const hB = worldState.groundAt(wx, wz - sampleStep);
      const hF = worldState.groundAt(wx, wz + sampleStep);
      // Flatten tiny curb/seam micro-steps (< 0.04m over 1.7m span) so parked wheels never pull sideways
      const dxH = Math.abs(hL - hR) < 0.03 ? 0 : hL - hR;
      const dzH = Math.abs(hB - hF) < 0.03 ? 0 : hB - hF;
      _hitNormal.set(dxH, 2 * sampleStep, dzH).normalize();

      const dySourceToGround = source.y - gy;
      // Check if wheel ray reaches the terrain surface
      const dirY = wheel.directionWorld.y;
      const dist = dirY < -0.05 ? dySourceToGround / -dirY : dySourceToGround;

      if (dist <= raylen) {
        rr.hasHit = true;
        rr.body = groundBody;
        rr.distance = dist;
        rr.hitPointWorld.set(wx, gy, wz);
        rr.hitNormalWorld.set(_hitNormal.x, _hitNormal.y, _hitNormal.z);
        rr.groundObject = 0;

        wheel.isInContact = true;
        const minLen = wheel.suspensionRestLength - wheel.maxSuspensionTravel;
        const maxLen = wheel.suspensionRestLength + wheel.maxSuspensionTravel;
        wheel.suspensionLength = clamp(dist - wheel.radius, minLen, maxLen);

        const denominator = rr.hitNormalWorld.dot(wheel.directionWorld);
        body.getVelocityAtWorldPoint(rr.hitPointWorld, _contactVel);
        const projVel = rr.hitNormalWorld.dot(_contactVel);

        if (denominator >= -0.1) {
          wheel.suspensionRelativeVelocity = 0;
          wheel.clippedInvContactDotSuspension = 10;
        } else {
          const inv = -1 / denominator;
          wheel.suspensionRelativeVelocity = projVel * inv;
          wheel.clippedInvContactDotSuspension = inv;
        }
        return dist;
      }

      wheel.isInContact = false;
      wheel.suspensionLength = wheel.suspensionRestLength;
      wheel.suspensionRelativeVelocity = 0;
      wheel.directionWorld.scale(-1, rr.hitNormalWorld);
      wheel.clippedInvContactDotSuspension = 1.0;
      return -1;
    };

    vehicle.addToWorld(physicsWorld);
    chassisBody = body;
    raycastVehicle = vehicle;
  };

  // Initialize physics immediately so vehicle exists even before GLB resolves
  buildPhysicsVehicle(activeSpec, null);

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
      buildPhysicsVehicle(spec, instance);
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
    if (
      currentMode !== 'play' ||
      lookPointerId !== null ||
      !e.isPrimary ||
      e.target !== domElement
    ) {
      return;
    }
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
    // Keep pitch strictly above horizon (>= 0.08) so chase camera never tilts up into the sky
    carState.camPitch = clamp(carState.camPitch + dy * 0.0045, 0.08, 0.72);
  };

  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerId === lookPointerId) {
      lookPointerId = null;
    }
  };

  const onWheel = (e: WheelEvent) => {
    if (currentMode !== 'play') return;
    carState.camDist = clamp(carState.camDist + e.deltaY * 0.006, 4.8, 16.0);
  };

  domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  domElement.addEventListener('wheel', onWheel, { passive: true });

  const _lookVec = new THREE.Vector3();
  const _camTargetPos = new THREE.Vector3();
  const _chassisQuat = new THREE.Quaternion();
  const _chassisEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _localFwd = new THREE.Vector3();
  const _localRight = new THREE.Vector3();

  const toggleIgnition = () => {
    void carAudioEngine.unlock();
    if (carState.health <= 5) {
      carState.health = 100;
      activeVehicle?.setDamageVisual(0);
    }
    if (carState.engineState === 'off') {
      carState.engineState = 'cranking';
      // Aligned cleanly with 1.50s start.wav (bark + smooth settle into 780 RPM idle)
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

  const resolvePhysicsHullCollisions = (elapsed: number): void => {
    if (!chassisBody) return;

    const hullOffsets = [1.65, 0.0, -1.65];
    const hullRadius = 1.22;
    const fwdX = -Math.sin(carState.yaw);
    const fwdZ = -Math.cos(carState.yaw);

    let totalPushX = 0;
    let totalPushZ = 0;
    let maxPush = 0;

    for (let iter = 0; iter < 2; iter++) {
      for (const offset of hullOffsets) {
        const px = chassisBody.position.x + fwdX * offset;
        const pz = chassisBody.position.z + fwdZ * offset;
        const [rx, rz] = worldState.resolveCircle(px, pz, hullRadius);
        const dx = rx - px;
        const dz = rz - pz;
        const pushLen = Math.hypot(dx, dz);
        if (pushLen > 0.0005) {
          chassisBody.position.x += dx;
          chassisBody.position.z += dz;
          totalPushX += dx;
          totalPushZ += dz;
          maxPush = Math.max(maxPush, pushLen);

          if (offset !== 0 && Math.abs(carState.speed) > 1.5) {
            const cross = fwdX * dz - fwdZ * dx;
            chassisBody.angularVelocity.y += clamp(
              cross * Math.sign(offset) * 1.4,
              -2.2,
              2.2,
            );
          }
        }
      }
    }

    if (maxPush > 0.001) {
      const pushMag = Math.hypot(totalPushX, totalPushZ) || 1;
      const nx = totalPushX / pushMag;
      const nz = totalPushZ / pushMag;
      // Inward velocity into wall (negative dot with outward normal)
      const vn = chassisBody.velocity.x * nx + chassisBody.velocity.z * nz;
      if (vn < -0.5) {
        const impactSpeed = -vn;
        // Reflect velocity out of obstacle with realistic restitution + scrub
        const bounce = 1.24 * impactSpeed;
        chassisBody.velocity.x += nx * bounce;
        chassisBody.velocity.z += nz * bounce;
        chassisBody.velocity.x *= 0.78;
        chassisBody.velocity.z *= 0.78;

        if (impactSpeed > 5.5 && elapsed - carState.lastImpactAt > 0.4) {
          carState.lastImpactAt = elapsed;
          const severity = clamp((impactSpeed - 5.0) / 36.0, 0.18, 1.0);
          carState.health = Math.max(0, Math.round(carState.health - severity * 34));
          carAudioEngine.triggerImpact(severity);
          activeVehicle?.setDamageVisual(1 - carState.health / 100);
          if (carState.health <= 0) {
            setIgnitionOff();
          }
        }
      } else {
        chassisBody.velocity.x *= 0.92;
        chassisBody.velocity.z *= 0.92;
      }
    }
  };

  const updateCarPhysics = (
    dt: number,
    elapsed: number,
    keys: Record<string, boolean>,
    touch: TouchControlInput,
  ) => {
    if (!chassisBody || !raycastVehicle) return;

    const phys = activeSpec.physics;
    const maxSteerRad = (phys.maxSteerDeg * Math.PI) / 180;

    // 1. Speed-sensitive steering angle (responsive low-speed lock, progressive high-speed drift angle)
    const keySteer =
      (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) -
      (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
    const rawSteerInput = clamp(touch.steer + keySteer + touch.moveX * 0.9, -1, 1);

    const absSpeed = Math.abs(carState.speed);
    // Keep plenty of steering angle at drift speeds so turning hard throws the rear out naturally
    const speedSteerLimit = clamp(1.0 - absSpeed / 128, 0.36, 1.0);
    carState.wheelSteerRad = damp(
      carState.wheelSteerRad,
      rawSteerInput * maxSteerRad * speedSteerLimit,
      19,
      dt,
    );

    // Cannon-es wheel steering: positive around +Y points left, so negate for +right steer
    raycastVehicle.setSteeringValue(-carState.wheelSteerRad, 0);
    raycastVehicle.setSteeringValue(-carState.wheelSteerRad, 1);

    // 2. Ignition State Machine (Wait briefly up to 0.30s only if start clip is decoding -> single clean bark -> calm idle)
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
        // Hand off directly at calm idle RPM (zero second cry/rev spike!)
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

    // 3. Gear Mode & CPM Rules (NO automatic creep! Car stays still in D/R until gas is pressed!)
    const activeGear = touch.gear;
    if (activeGear !== carState.prevGearLabel) {
      if (
        engineRunning &&
        (carState.prevGearLabel === 'P' || carState.prevGearLabel === 'N') &&
        (activeGear === 'D' || activeGear === 'M' || activeGear === 'R')
      ) {
        // Subtle driveline engagement dip when shifting from P/N into gear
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

    // Determine effective gear number + ratio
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

    // Compute engine drive force & braking per wheel
    const sportMul = touch.sportMode ? 1.14 : 1.0;
    const boostMul = touch.boost ? 1.32 : 1.0;
    const lowRangeMul = touch.driveTrain === '4L' ? 1.65 : 1.0;
    const ratioIdx = clamp(activeGearNum - 1, 0, AUTO_GEAR_RATIOS.length - 1);
    const gearRatio = AUTO_GEAR_RATIOS[ratioIdx];
    // Peak force calibrated to 523hp / 1700kg BMW M2 CS (~0-100 in ~3.7s, instant throttle punch)
    const baseMaxForce = phys.horsepower * 21.5 * sportMul * boostMul * lowRangeMul;
    const speedRatio = clamp(absSpeed / Math.max(10, topForwardSpeedMs), 0, 1);

    let totalEngineForce = 0;
    let frontBrake = 0;
    let rearBrake = 0;
    let coastingFree = false;

    if (handbrakeInput) {
      // Handbrake locks rear wheels sharply so rear swings out cleanly when steering
      rearBrake = 150;
      frontBrake = 4;
      carState.cruiseTargetSpeed = 0;
    } else if (activeGear === 'P') {
      // Park pawl locks wheels firmly
      frontBrake = 120;
      rearBrake = 120;
      carState.cruiseTargetSpeed = 0;
    } else if (!engineRunning || activeGear === 'N') {
      // Neutral or engine off: roll 100% freely unless brake pedal is pressed!
      frontBrake = brakeInput ? 110 : 0;
      rearBrake = brakeInput ? 110 : 0;
      coastingFree = !brakeInput;
      carState.cruiseTargetSpeed = 0;
    } else if (activeGear === 'R') {
      if (brakeInput) {
        frontBrake = 115;
        rearBrake = 115;
      } else if (throttleInput > 0.02) {
        const revFrac = clamp(Math.max(0, -carState.speed) / topReverseSpeedMs, 0, 1);
        totalEngineForce = -baseMaxForce * 0.78 * throttleInput * (1 - revFrac * 0.76);
      } else {
        // Zero creep & zero brake lock in Reverse: coast naturally by weight
        coastingFree = true;
      }
    } else {
      // D or M forward gears
      const manualTopMs =
        activeGear === 'M'
          ? topForwardSpeedMs *
            clamp(0.2 + (activeGearNum - 1) * (0.82 / Math.max(1, phys.gears - 1)), 0.2, 1.02)
          : topForwardSpeedMs;

      if (brakeInput) {
        carState.cruiseTargetSpeed = 0;
        frontBrake = 125;
        rearBrake = 100;
      } else if (throttleInput > 0.02) {
        const gearSpeedFrac = clamp(Math.max(0, carState.speed) / Math.max(8, manualTopMs), 0, 1);
        const gearPowerCurve = clamp(0.55 + gearRatio * 0.26, 0.5, 1.38);
        const aeroTaper = Math.max(0, 1 - Math.pow(gearSpeedFrac, 1.7));
        totalEngineForce = baseMaxForce * gearPowerCurve * throttleInput * aeroTaper;
        if (touch.cruiseControl) {
          carState.cruiseTargetSpeed = Math.max(0, carState.speed);
        }
      } else if (touch.cruiseControl && carState.speed > 3.0) {
        if (carState.cruiseTargetSpeed < 3.0) {
          carState.cruiseTargetSpeed = carState.speed;
        }
        const err = carState.cruiseTargetSpeed - carState.speed;
        if (err > 0.15) {
          totalEngineForce = clamp(err * 1500, 0, baseMaxForce * 0.48);
        } else {
          coastingFree = true;
        }
      } else {
        // ZERO creep & ZERO brake lock when off gas:
        // tires keep rolling freely and car coasts smoothly according to its 1700 kg momentum!
        carState.cruiseTargetSpeed = 0;
        coastingFree = true;
      }
    }

    // Distribute drive force according to drivetrain mode (2H RWD / 4H / 4L / AWD)
    const isAllWheel = touch.driveTrain !== '2H';
    if (isAllWheel) {
      const fForce = totalEngineForce * 0.38 * 0.5;
      const rForce = totalEngineForce * 0.62 * 0.5;
      raycastVehicle.applyEngineForce(fForce, 0);
      raycastVehicle.applyEngineForce(fForce, 1);
      raycastVehicle.applyEngineForce(rForce, 2);
      raycastVehicle.applyEngineForce(rForce, 3);
    } else {
      raycastVehicle.applyEngineForce(0, 0);
      raycastVehicle.applyEngineForce(0, 1);
      raycastVehicle.applyEngineForce(totalEngineForce * 0.5, 2);
      raycastVehicle.applyEngineForce(totalEngineForce * 0.5, 3);
    }

    raycastVehicle.setBrake(frontBrake, 0);
    raycastVehicle.setBrake(frontBrake, 1);
    raycastVehicle.setBrake(rearBrake, 2);
    raycastVehicle.setBrake(rearBrake, 3);

    // 4. Real Drift Physics: crisp high grip for normal acceleration, dynamic oversteer on steer + throttle/handbrake
    const steerMag = Math.abs(rawSteerInput);
    const speedFactor = clamp((absSpeed - 6.5) / 22, 0, 1);
    const powerOversteer =
      !isAllWheel && throttleInput > 0.5 && steerMag > 0.35 ? throttleInput * 0.72 : 0;
    const sportSlide = touch.sportMode ? 0.16 : 0;
    const frontSlip = handbrakeInput ? 2.9 : 3.85 - speedFactor * 0.2;
    const rearSlip = handbrakeInput
      ? 0.65
      : clamp(
          3.45 - speedFactor * steerMag * 0.95 - powerOversteer * speedFactor - sportSlide,
          1.45,
          3.45,
        );

    raycastVehicle.wheelInfos[0].frictionSlip = frontSlip;
    raycastVehicle.wheelInfos[1].frictionSlip = frontSlip;
    raycastVehicle.wheelInfos[2].frictionSlip = rearSlip;
    raycastVehicle.wheelInfos[3].frictionSlip = rearSlip;

    // Real aerodynamic drag + natural rolling resistance (only gentle coast slowdown by car weight)
    const vx = chassisBody.velocity.x;
    const vz = chassisBody.velocity.z;
    const horizSpeed = Math.hypot(vx, vz);
    if (horizSpeed > 0.001) {
      const dragScale = 0.00038 * (1 + speedRatio * 0.6) * chassisBody.mass;
      // Gentle rolling + drivetrain drag when coasting (~0.35 m/s² in gear, ~0.18 m/s² in Neutral)
      const rollingCoeff = coastingFree
        ? activeGear === 'N' || !engineRunning
          ? 0.18
          : 0.38
        : 0.06;
      const rollForce = rollingCoeff * chassisBody.mass;
      const invH = 1 / horizSpeed;
      chassisBody.applyForce(
        new CANNON.Vec3(
          -vx * horizSpeed * dragScale - vx * invH * rollForce,
          0,
          -vz * horizSpeed * dragScale - vz * invH * rollForce,
        ),
        chassisBody.position,
      );
    }

    // Prevent endless micro-creep < 0.06 m/s when sitting stationary on a flat surface
    if (coastingFree && horizSpeed < 0.07) {
      chassisBody.velocity.x *= 0.75;
      chassisBody.velocity.z *= 0.75;
    }

    // Drift kick when turning sharply under throttle at speed
    const localRightX = Math.cos(carState.yaw);
    const localRightZ = -Math.sin(carState.yaw);
    const latVelNow = vx * localRightX + vz * localRightZ;

    if (
      engineRunning &&
      !handbrakeInput &&
      steerMag > 0.42 &&
      throttleInput > 0.55 &&
      carState.speed > 8.0 &&
      Math.abs(latVelNow) < 11
    ) {
      const oversteerTorque =
        -rawSteerInput *
        throttleInput *
        speedFactor *
        (isAllWheel ? 1400 : 3100) *
        (touch.sportMode ? 1.22 : 1.0);
      chassisBody.torque.y += oversteerTorque;
    }

    // Estimate road slope under the car footprint to distinguish flat parking from real hills
    const wheelsNow = raycastVehicle.wheelInfos;
    let avgNormalX = 0;
    let avgNormalY = 0;
    let avgNormalZ = 0;
    let hitCount = 0;
    for (let i = 0; i < 4; i++) {
      if (wheelsNow[i].raycastResult.hasHit) {
        avgNormalX += wheelsNow[i].raycastResult.hitNormalWorld.x;
        avgNormalY += wheelsNow[i].raycastResult.hitNormalWorld.y;
        avgNormalZ += wheelsNow[i].raycastResult.hitNormalWorld.z;
        hitCount++;
      }
    }
    const slopeTan =
      hitCount > 0 && avgNormalY > 0.1
        ? Math.hypot(avgNormalX, avgNormalZ) / avgNormalY
        : 0;

    const standstillHold = shouldHoldVehicleStandstill({
      engineState: carState.engineState,
      gear: activeGear,
      throttle: throttleInput,
      brake: brakeInput,
      handbrake: handbrakeInput,
      horizSpeedMs: horizSpeed,
      yawRateRadS: chassisBody.angularVelocity.y,
      slopeTan,
    });

    if (standstillHold) {
      // Lock horizontal X/Z and all rotational flutter at rest (zero Cannon-ES tire solver yaw spin)
      chassisBody.linearFactor.set(0, 1, 0);
      chassisBody.angularFactor.set(0, 0, 0);
      chassisBody.velocity.x = 0;
      chassisBody.velocity.z = 0;
      chassisBody.angularVelocity.setZero();
      chassisBody.force.x = 0;
      chassisBody.force.z = 0;
      chassisBody.torque.setZero();
      for (let i = 0; i < 4; i++) {
        raycastVehicle.setBrake(160, i);
        raycastVehicle.applyEngineForce(0, i);
      }
    } else {
      chassisBody.linearFactor.set(1, 1, 1);
      chassisBody.angularFactor.set(1, 1, 1);
    }

    // 5. Step Cannon-ES exactly synchronized to render frame dt (2 equal substeps -> zero jitter/lag)
    const stepDt = clamp(dt, 0.001, 0.04);
    physicsWorld.step(stepDt * 0.5);
    physicsWorld.step(stepDt * 0.5);

    // Hard ground surface floor clamp so chassis can NEVER physically penetrate below the ground
    const currentGroundY = worldState.groundAt(chassisBody.position.x, chassisBody.position.z);
    const minCenterY = currentGroundY + activeWheelRadius * 0.92;
    if (chassisBody.position.y < minCenterY) {
      chassisBody.position.y = minCenterY;
      if (chassisBody.velocity.y < 0) {
        chassisBody.velocity.y = 0;
      }
    }

    if (standstillHold) {
      chassisBody.velocity.x = 0;
      chassisBody.velocity.z = 0;
      chassisBody.angularVelocity.setZero();
      chassisBody.torque.setZero();
      // Settle residual micro-bounce once weight rests cleanly on springs
      if (Math.abs(chassisBody.velocity.y) < 0.05) {
        chassisBody.velocity.y *= 0.45;
      }
    } else {
      // Keep vehicle upright & resolve obstacle collisions
      resolvePhysicsHullCollisions(elapsed);
    }


    // Read real rigid-body state back into carState
    _chassisQuat.set(
      chassisBody.quaternion.x,
      chassisBody.quaternion.y,
      chassisBody.quaternion.z,
      chassisBody.quaternion.w,
    );
    _chassisEuler.setFromQuaternion(_chassisQuat, 'YXZ');

    // Clamp extreme pitch/roll only against wild curbs, keeping real body suspension motion
    if (Math.abs(_chassisEuler.x) > 0.45 || Math.abs(_chassisEuler.z) > 0.45) {
      _chassisEuler.x = clamp(_chassisEuler.x, -0.45, 0.45);
      _chassisEuler.z = clamp(_chassisEuler.z, -0.45, 0.45);
      _chassisQuat.setFromEuler(_chassisEuler);
      chassisBody.quaternion.set(
        _chassisQuat.x,
        _chassisQuat.y,
        _chassisQuat.z,
        _chassisQuat.w,
      );
      chassisBody.angularVelocity.x *= 0.4;
      chassisBody.angularVelocity.z *= 0.4;
    }

    carState.x = chassisBody.position.x;
    carState.z = chassisBody.position.z;
    carState.yaw = _chassisEuler.y;

    if (standstillHold) {
      carState.speed = 0;
      carState.lateralSpeed = 0;
    } else {
      _localFwd.set(0, 0, -1).applyQuaternion(_chassisQuat);
      _localRight.set(1, 0, 0).applyQuaternion(_chassisQuat);
      carState.speed =
        chassisBody.velocity.x * _localFwd.x +
        chassisBody.velocity.y * _localFwd.y +
        chassisBody.velocity.z * _localFwd.z;
      carState.lateralSpeed =
        chassisBody.velocity.x * _localRight.x +
        chassisBody.velocity.y * _localRight.y +
        chassisBody.velocity.z * _localRight.z;
    }

    // Smooth chase camera follow behind car heading & auto-level vertical pitch when driving
    if (lookPointerId === null) {
      if (Math.abs(carState.speed) > 0.7) {
        const velYaw = Math.atan2(-chassisBody.velocity.x, -chassisBody.velocity.z);
        const followYaw =
          carState.speed > 1.0
            ? carState.yaw + angleDelta(carState.yaw, velYaw) * 0.42
            : carState.yaw;
        carState.camYaw += angleDelta(carState.camYaw, followYaw) * (1 - Math.exp(-5.5 * dt));
      }
      if (Math.abs(carState.speed) > 1.2) {
        carState.camPitch = damp(carState.camPitch, DEFAULT_CHASE_PITCH_RAD, 2.2, dt);
      }
    }

    // 6. Couple Engine RPM Strictly to Real Road Speed + Active Gear Ratio + Genuine Wheelspin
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

    // 7. Sync Visual 3D Car + Real Rolling Tires (direct ground distance so tires never freeze)
    const wheelR = activeWheelRadius || 0.36;
    const spinDelta = handbrakeInput ? 0 : clamp((carState.speed * stepDt) / wheelR, -0.3, 0.3);
    carState.wheelRollAngle = (carState.wheelRollAngle + spinDelta) % (Math.PI * 200);

    if (activeVehicle) {
      const wheels = raycastVehicle.wheelInfos;
      const groundHeights = [
        wheels[0].raycastResult.hasHit
          ? wheels[0].raycastResult.hitPointWorld.y
          : worldState.groundAt(wheels[0].chassisConnectionPointWorld.x, wheels[0].chassisConnectionPointWorld.z),
        wheels[1].raycastResult.hasHit
          ? wheels[1].raycastResult.hitPointWorld.y
          : worldState.groundAt(wheels[1].chassisConnectionPointWorld.x, wheels[1].chassisConnectionPointWorld.z),
        wheels[2].raycastResult.hasHit
          ? wheels[2].raycastResult.hitPointWorld.y
          : worldState.groundAt(wheels[2].chassisConnectionPointWorld.x, wheels[2].chassisConnectionPointWorld.z),
        wheels[3].raycastResult.hasHit
          ? wheels[3].raycastResult.hitPointWorld.y
          : worldState.groundAt(wheels[3].chassisConnectionPointWorld.x, wheels[3].chassisConnectionPointWorld.z),
      ];
      const avgGroundY =
        (groundHeights[0] + groundHeights[1] + groundHeights[2] + groundHeights[3]) * 0.25;
      carState.y = avgGroundY;

      const restCenterY = avgGroundY + activeWheelRadius + REST_WHEEL_LEN - CHASSIS_CONN_Y;
      const realBounceY = clamp(chassisBody.position.y - restCenterY, -0.05, 0.08);

      carState.chassisBounceY = damp(carState.chassisBounceY, realBounceY, 24, dt);
      carState.chassisPitch = damp(carState.chassisPitch, _chassisEuler.x, 22, dt);
      carState.chassisRoll = damp(carState.chassisRoll, _chassisEuler.z, 22, dt);

      activeVehicle.root.position.set(carState.x, avgGroundY, carState.z);
      activeVehicle.root.rotation.set(0, carState.yaw, 0);

      const shockOffsets: [number, number, number, number] = [0, 0, 0, 0];
      const idleVibration = engineRunning ? Math.sin(elapsed * 48) * 0.0018 : 0;
      activeVehicle.applyDynamics({
        steerRad: carState.wheelSteerRad,
        wheelRollAngle: carState.wheelRollAngle,
        chassisPitch: carState.chassisPitch,
        chassisRoll: carState.chassisRoll,
        chassisBounceY: carState.chassisBounceY,
        idleVibration,
        shockOffsets,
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

    // 8. Drive Multi-Band Real Audio Engine (with real slip telemetry from cannon-es tires)
    const slidingWheels = raycastVehicle.wheelInfos.filter((w) => w.sliding).length;
    const slipRatio =
      liveSpeedKmh > 14 && (lateralSlideActive || handbrakeInput)
        ? clamp(
            Math.max(
              slidingWheels * 0.22,
              Math.abs(carState.lateralSpeed) / Math.max(6, absSpeed * 0.55),
            ),
            0,
            1,
          )
        : 0;

    carAudioEngine.update({
      ignition: carState.engineState,
      rpm: carState.rpm,
      throttle: throttleInput,
      speedKmh: liveSpeedKmh,
      slip: slipRatio,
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
    // Average across wheel footprint so teleported vehicle rests evenly on the real ground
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
    carState.speed = 0;
    carState.lateralSpeed = 0;
    carState.wheelSteerRad = 0;
    carState.yaw = ny;
    carState.camYaw = ny;
    carState.camPitch = DEFAULT_CHASE_PITCH_RAD;
    carState.chassisBounceY = 0;
    carState.chassisPitch = 0;
    carState.chassisRoll = 0;

    if (chassisBody && raycastVehicle) {
      const restCenterOffsetY = activeWheelRadius + REST_WHEEL_LEN - CHASSIS_CONN_Y;
      chassisBody.position.set(rx, ry + restCenterOffsetY, rz);
      chassisBody.velocity.setZero();
      chassisBody.angularVelocity.setZero();
      chassisBody.force.setZero();
      chassisBody.torque.setZero();
      chassisBody.quaternion.setFromEuler(0, ny, 0);
      chassisBody.linearFactor.set(0, 1, 0);
      chassisBody.angularFactor.set(0.35, 0, 0.35);
      for (let i = 0; i < 4; i++) {
        raycastVehicle.applyEngineForce(0, i);
        raycastVehicle.setBrake(0, i);
        raycastVehicle.setSteeringValue(0, i);
        const wi = raycastVehicle.wheelInfos[i];
        wi.suspensionLength = REST_WHEEL_LEN;
        wi.suspensionRelativeVelocity = 0;
        wi.deltaRotation = 0;
      }
    }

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
    lookPointerId = null;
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
      if (raycastVehicle) {
        raycastVehicle.removeFromWorld(physicsWorld);
        raycastVehicle = null;
      }
      activeVehicle?.dispose();
      carAudioEngine.dispose();
    },
  };
}
