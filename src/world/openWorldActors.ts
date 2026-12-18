import * as THREE from 'three';
import { carAudioEngine } from './carAudioEngine';
import { glideWallVelocity } from './cityLayoutMath';
import {
  DEFAULT_FINAL_DRIVE,
  DEFAULT_GEAR_RATIOS,
  DEFAULT_TRAVEL_M,
  ENGINE_SOUND_PACKS,
  getEffectiveVehicleSpecs,
  getSelectedVehicleSpec,
  type GarageVehicleSpec,
} from './garageVehicles';
import { getGaragePadFloorY } from '../all_world/mountAllWorld';
import { angleDelta, clamp, damp } from './openWorldGeo';
import type { OpenWorldStateHandle } from './openWorldState';
import {
  createPlayerVehicleInstance,
  evictVehicleGltfCache,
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
import { getGameSettings } from './gameSettings';
import { shouldHoldVehicleStandstill, stepBicycleSubstep } from './vehicleStability';
import { parktronicAudio } from './vehicleCapabilities';
import { SAVED_GARAGE_CONFIG } from './worldLayout';

export interface TouchControlInput {
  moveX: number; // -1..1
  moveY: number; // -1..1
  steer: number; // -1..1 (-1 full left, +1 full right)
  throttle: number; // 0..1 accelerator pedal
  brake: boolean; // brake pedal
  brakePressure?: number; // 0..1 progressive analog brake pressure
  clutch?: number; // 0..1 progressive analog clutch (1 = depressed/disengaged)
  handbrake: boolean; // handbrake latch
  boost: boolean; // nitrous / sport burst
  sportMode: boolean; // sport gear tuning
  driftAssist?: boolean; // counter-steer drift balance assist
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
  y: number;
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
  setWorldState: (next: OpenWorldStateHandle | null) => void;
  setActiveVehicle: (spec: GarageVehicleSpec) => Promise<void>;
  unloadVehicle: (evictGltf?: boolean) => void;
  hasActiveVehicle: () => boolean;
  whenVehicleReady: () => Promise<void>;
  refreshTuning: () => void;
  toggleIgnition: () => void;
  setIgnitionOff: () => void;
  setIgnitionRunningInstant: () => void;
  repairVehicle: () => void;
  enterOrExitVehicle: () => void;
  summonCarNearPlayer: () => void;
  teleportPlayer: (x: number, z: number, yaw?: number) => void;
  resetDriveCamera: (camera: THREE.PerspectiveCamera) => void;
  getPlayerStatus: () => PlayerActorStatus;
  getTrafficPositions: () => readonly TrafficDotInfo[];
  getParktronicDistances: () => { front: number; rear: number } | null;
  getFocusPoint: () => { x: number; z: number };
  dispose: () => void;
}

// Baseline 8-speed transmission ratios + upshift thresholds (scaled dynamically by live M2 CS gear ratio & final drive tuning)
const AUTO_GEAR_RATIOS = [3.65, 2.42, 1.72, 1.32, 1.05, 0.86, 0.72, 0.62];
const AUTO_SHIFT_UP_KMH = [42, 65, 92, 124, 162, 205, 252];
const BASE_GEAR_SPAN_KMH = [54, 92, 134, 178, 224, 270, 310, 350];

export async function createOpenWorldActors(options: {
  worldState: OpenWorldStateHandle | null;
  maxAnisotropy: number;
  isIOS: boolean;
  isMobile: boolean;
  isSoftwareGl: boolean;
  domElement: HTMLElement;
  deferInitialMount?: boolean;
}): Promise<OpenWorldActorsHandle> {
  const { domElement } = options;
  let worldState: OpenWorldStateHandle | null = options.worldState;
  const isLowMemDevice = options.isMobile || options.isIOS;

  const groundAtSafe = (x: number, z: number, hintY?: number): number => {
    if (worldState) return worldState.groundAt(x, z, hintY);
    return getGaragePadFloorY(x, z, 2) ?? 0;
  };
  const surfaceAtSafe = (x: number, z: number, hintY?: number) => {
    if (worldState) return worldState.surfaceAt(x, z, hintY);
    return getGaragePadFloorY(x, z, 12) !== null ? ('road' as const) : ('grass' as const);
  };
  const resolveCircleSafe = (
    x: number,
    z: number,
    r: number,
    ignore?: Parameters<OpenWorldStateHandle['resolveCircle']>[3],
  ): [number, number] => {
    if (worldState) return worldState.resolveCircle(x, z, r, ignore);
    return [x, z];
  };

  const root = new THREE.Group();
  root.name = 'OpenWorldPlayerVehicleController';

  const outsidePt = SAVED_GARAGE_CONFIG.spawnOutside;
  let activeSpec: GarageVehicleSpec = getSelectedVehicleSpec();
  let cachedEffSpecs = getEffectiveVehicleSpecs(activeSpec);
  let activeVehicle: PlayerVehicleInstance | null = null;
  let vehicleLoadSeq = 0;

  let activeWheelRadius = 0.36;
  let activeWheelbase = 2.79;
  let activeTrackWidth = 1.52;

  const sampleWheelGrounds = (
    x: number,
    z: number,
    yaw: number,
    hintY?: number,
  ): {
    cosY: number;
    sinY: number;
    coords: Array<[number, number]>;
    gH: [number, number, number, number];
  } => {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const hw = (activeTrackWidth || 1.52) * 0.5;
    const hb = (activeWheelbase || 2.79) * 0.5;
    const coords: Array<[number, number]> = [
      [x - hw * cosY - hb * sinY, z + hw * sinY - hb * cosY], // FL
      [x + hw * cosY - hb * sinY, z - hw * sinY - hb * cosY], // FR
      [x - hw * cosY + hb * sinY, z + hw * sinY + hb * cosY], // RL
      [x + hw * cosY + hb * sinY, z - hw * sinY + hb * cosY], // RR
    ];
    const gH: [number, number, number, number] = [
      groundAtSafe(coords[0][0], coords[0][1], hintY),
      groundAtSafe(coords[1][0], coords[1][1], hintY),
      groundAtSafe(coords[2][0], coords[2][1], hintY),
      groundAtSafe(coords[3][0], coords[3][1], hintY),
    ];
    return { cosY, sinY, coords, gH };
  };

  const computeGroundedPose = (
    gH: readonly [number, number, number, number],
    maxUpTravel = 0.22,
  ) => {
    const frontY = (gH[0] + gH[1]) * 0.5;
    const rearY = (gH[2] + gH[3]) * 0.5;
    const leftY = (gH[0] + gH[2]) * 0.5;
    const rightY = (gH[1] + gH[3]) * 0.5;
    const avgY = (gH[0] + gH[1] + gH[2] + gH[3]) * 0.25;
    const maxH = Math.max(gH[0], gH[1], gH[2], gH[3]);
    // Lift root when a tire steps onto a curb higher than available compression travel
    const baseY = maxH - avgY > maxUpTravel ? maxH - maxUpTravel : avgY;
    const fwdSlope = clamp((frontY - rearY) / Math.max(1.5, activeWheelbase || 2.79), -0.45, 0.45);
    const sideSlope = clamp((leftY - rightY) / Math.max(1.0, activeTrackWidth || 1.52), -0.45, 0.45);
    const shocks: [number, number, number, number] = [
      gH[0] - baseY,
      gH[1] - baseY,
      gH[2] - baseY,
      gH[3] - baseY,
    ];
    return { baseY, avgY, fwdSlope, sideSlope, shocks };
  };

  const carState = {
    x: outsidePt.x as number,
    y: groundAtSafe(outsidePt.x, outsidePt.z),
    z: outsidePt.z as number,
    velX: 0,
    velZ: 0,
    yaw: 0,
    yawRate: 0,
    speed: 0, // signed forward m/s (+ forward, - reverse)
    lateralSpeed: 0, // m/s side slip (+ right, - left)
    rpm: 0,
    gearLabel: 'D',
    prevGearLabel: 'D',
    prevGearNum: 1,
    autoGear: 1,
    lastAutoShiftAt: -10,
    wheelSteerRad: 0,
    wheelRollAngle: 0,
    rearWheelRollAngle: 0,
    cruiseTargetSpeed: 0,
    health: 100,
    wrecked: false,
    engineState: 'off' as EngineIgnitionState,
    crankTimer: 0,
    crankWaitSec: 0,
    flareTimer: 0,
    gearEngageDipTimer: 0,
    brakePressure: 0,
    lonAccelSmoothed: 0,
    latAccelSmoothed: 0,
    exhaustTemp: 0,
    exhaustFlame: 0,
    flameHoldTimer: 0,
    recentThrottlePeak: 0,
    rearWheelSpinSlip: 0,
    rearWheelSpeedKmh: 0,
    prevThrottleInput: 0,
    lastOverrunPopAt: -10,
    lastLimiterPopAt: -10,
    chassisPitch: 0,
    chassisPitchVel: 0,
    chassisRoll: 0,
    chassisRollVel: 0,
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
    camLagDist: 0,
    camLagDistVel: 0,
    camLatLag: 0,
    lastCameraTouchAt: -10,
  };

  // Procedural multi-lobe billowing tire smoke CanvasTexture (dense ground-hugging CPM drift smoke)
  const createSmokePuffTexture = (): THREE.CanvasTexture => {
    const size = 192;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, size, size);
      const lobes = [
        { x: 96, y: 96, r: 86, a: 0.48 },
        { x: 72, y: 84, r: 62, a: 0.38 },
        { x: 118, y: 86, r: 60, a: 0.36 },
        { x: 88, y: 118, r: 58, a: 0.34 },
        { x: 108, y: 66, r: 52, a: 0.30 },
        { x: 64, y: 112, r: 46, a: 0.26 },
        { x: 126, y: 112, r: 44, a: 0.24 },
      ];
      for (const l of lobes) {
        const g = ctx.createRadialGradient(l.x, l.y, l.r * 0.06, l.x, l.y, l.r);
        g.addColorStop(0, `rgba(255, 255, 255, ${l.a})`);
        g.addColorStop(0.42, `rgba(244, 247, 252, ${l.a * 0.64})`);
        g.addColorStop(0.75, `rgba(232, 238, 245, ${l.a * 0.22})`);
        g.addColorStop(1, 'rgba(226, 232, 240, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };
  const smokePuffTex = createSmokePuffTexture();

  // Soft-feathered dual-tread rubber tire skidmark CanvasTexture (zero blocky black rectangles)
  const createTireSkidTexture = (): THREE.CanvasTexture => {
    const w = 64;
    const h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, w, h);
      const gradV = ctx.createLinearGradient(0, 0, 0, h);
      gradV.addColorStop(0, 'rgba(18, 20, 24, 0)');
      gradV.addColorStop(0.22, 'rgba(18, 20, 24, 0.72)');
      gradV.addColorStop(0.78, 'rgba(18, 20, 24, 0.72)');
      gradV.addColorStop(1, 'rgba(18, 20, 24, 0)');
      ctx.fillStyle = gradV;
      ctx.fillRect(8, 0, 48, h);

      // Subtle tire tread rib channels
      ctx.clearRect(20, 0, 4, h);
      ctx.clearRect(40, 0, 4, h);
      // Soft side feathering
      ctx.globalCompositeOperation = 'destination-in';
      const gradH = ctx.createLinearGradient(0, 0, w, 0);
      gradH.addColorStop(0, 'rgba(0,0,0,0)');
      gradH.addColorStop(0.2, 'rgba(0,0,0,1)');
      gradH.addColorStop(0.8, 'rgba(0,0,0,1)');
      gradH.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gradH;
      ctx.fillRect(0, 0, w, h);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };
  const tireSkidTex = createTireSkidTexture();

  // Pooled soft billboard sprite system for tire drift smoke, gravel/grass kick-up, damage smoke & explosion
  const MAX_PARTICLES = isLowMemDevice ? 80 : 240;
  interface FxParticle {
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    active: boolean;
    age: number;
    life: number;
    vx: number;
    vy: number;
    vz: number;
    gravity: number;
    spinVel: number;
    startScale: number;
    endScale: number;
    startOpacity: number;
  }
  const fxPool: FxParticle[] = [];
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const mat = new THREE.SpriteMaterial({
      map: smokePuffTex,
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.frustumCulled = false;
    root.add(sprite);
    fxPool.push({
      sprite,
      mat,
      active: false,
      age: 0,
      life: 1,
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: 0,
      spinVel: 0,
      startScale: 0.4,
      endScale: 2.2,
      startOpacity: 0.45,
    });
  }

  // Pooled 3D blended rubber tire skidmark ring buffer
  const MAX_SKIDMARKS = isLowMemDevice ? 100 : 280;
  const skidGeo = new THREE.PlaneGeometry(0.32, 1.05);
  skidGeo.rotateX(-Math.PI * 0.5);
  const skidMat = new THREE.MeshBasicMaterial({
    map: tireSkidTex,
    color: 0x16181d,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const skidPool: THREE.Mesh[] = [];
  for (let i = 0; i < MAX_SKIDMARKS; i++) {
    const m = new THREE.Mesh(skidGeo, skidMat);
    m.visible = false;
    m.frustumCulled = false;
    root.add(m);
    skidPool.push(m);
  }
  let skidCursor = 0;
  let skidSpawnAccum = 0;

  const spawnSkidmark = (x: number, y: number, z: number, yaw: number) => {
    const m = skidPool[skidCursor];
    skidCursor = (skidCursor + 1) % MAX_SKIDMARKS;
    m.position.set(x, y + 0.024, z);
    m.rotation.set(0, yaw, 0);
    m.visible = true;
  };

  let fxCursor = 0;
  let smokeSpawnAccum = 0;

  const spawnFxParticle = (opts: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    gravity?: number;
    color: number;
    life: number;
    startScale: number;
    endScale: number;
    opacity: number;
  }) => {
    const p = fxPool[fxCursor];
    fxCursor = (fxCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.age = 0;
    p.life = opts.life;
    p.vx = opts.vx;
    p.vy = opts.vy;
    p.vz = opts.vz;
    p.gravity = opts.gravity ?? -0.32;
    p.spinVel = (Math.random() - 0.5) * 1.6;
    p.startScale = opts.startScale;
    p.endScale = opts.endScale;
    p.startOpacity = opts.opacity;
    p.mat.color.setHex(opts.color);
    p.mat.opacity = opts.opacity;
    p.mat.rotation = Math.random() * Math.PI * 2;
    p.sprite.position.set(opts.x, opts.y, opts.z);
    p.sprite.scale.setScalar(opts.startScale);
    p.sprite.visible = true;
  };

  const triggerBodyExplosionFx = (x: number, y: number, z: number, weightKg: number) => {
    const settings = getGameSettings();
    if (settings.graphics.vfx) {
      const count = 28;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + Math.random() * 0.4;
        const spd = 2.5 + Math.random() * 6.5;
        const isFire = i < 14;
        spawnFxParticle({
          x: x + (Math.random() - 0.5) * 1.4,
          y: y + 0.55 + Math.random() * 0.6,
          z: z + (Math.random() - 0.5) * 2.0,
          vx: Math.cos(ang) * spd,
          vy: (isFire ? 3.2 : 2.2) + Math.random() * 4.5,
          vz: Math.sin(ang) * spd,
          color: isFire ? (i % 2 === 0 ? 0xff5a1f : 0xfacc15) : 0x1e293b,
          life: isFire ? 0.55 + Math.random() * 0.35 : 1.15 + Math.random() * 0.55,
          startScale: isFire ? 0.9 : 1.1,
          endScale: isFire ? 2.8 : 4.2,
          opacity: isFire ? 0.92 : 0.72,
        });
      }
    }
    carState.chassisBounceVel = Math.max(carState.chassisBounceVel, 4.2);
    carState.chassisPitchVel -= 1.35;
    carAudioEngine.triggerExplosion(weightKg);
  };

  const applyVehicleGeometryMetrics = (instance: PlayerVehicleInstance | null) => {
    activeWheelRadius = instance?.wheelRadius ?? 0.36;
    activeWheelbase = instance?.wheelbase ?? 2.79;
    activeTrackWidth = instance?.trackWidth ?? 1.52;
  };

  const syncActiveVehicleAudio = (
    spec: GarageVehicleSpec,
    eff: ReturnType<typeof getEffectiveVehicleSpecs>,
  ) => {
    carAudioEngine.setProfile(spec.physics.engineProfile, spec.physics.audioClips, {
      idleRpm: spec.physics.idleRpm,
      redlineRpm: eff.maxRpm || spec.physics.redlineRpm,
    });
    carAudioEngine.setTuningCharacteristics({
      engineId: eff.upgrade.engineId,
      exhaustTier: eff.upgrade.exhaustTier,
      turboTier: eff.upgrade.turboTier,
      ecuStage: eff.upgrade.ecuStage,
      exhaustBurble: eff.upgrade.exhaustBurble,
      exhaustShot: eff.upgrade.exhaustShot,
    });
  };

  const unloadVehicle = (evictGltf = false) => {
    vehicleLoadSeq += 1;
    if (activeVehicle) {
      const prevUrl = activeVehicle.spec.modelUrl;
      root.remove(activeVehicle.root);
      activeVehicle.dispose();
      activeVehicle = null;
      if (evictGltf) {
        evictVehicleGltfCache(prevUrl, true);
      }
    }
    for (const p of fxPool) {
      p.active = false;
      p.sprite.visible = false;
    }
    currentMountPromise = Promise.resolve();
  };

  const mountVehicleSpec = async (spec: GarageVehicleSpec) => {
    const seq = ++vehicleLoadSeq;
    activeSpec = spec;
    cachedEffSpecs = getEffectiveVehicleSpecs(spec);
    syncActiveVehicleAudio(spec, cachedEffSpecs);
    // On mobile/iOS, free the previous car & its GLTF before loading a new one so 2 cars never coexist
    if (isLowMemDevice && activeVehicle && activeVehicle.spec.modelUrl !== spec.modelUrl) {
      const prevUrl = activeVehicle.spec.modelUrl;
      root.remove(activeVehicle.root);
      activeVehicle.dispose();
      activeVehicle = null;
      evictVehicleGltfCache(prevUrl, true);
    }
    try {
      const instance = await createPlayerVehicleInstance(spec, {
        maxAnisotropy: options.maxAnisotropy,
        isMobile: isLowMemDevice,
        isSoftwareGl: options.isSoftwareGl,
      });
      if (seq !== vehicleLoadSeq) {
        instance.dispose();
        return;
      }
      if (activeVehicle) {
        const prevUrl = activeVehicle.spec.modelUrl;
        root.remove(activeVehicle.root);
        activeVehicle.dispose();
        if (isLowMemDevice && prevUrl !== spec.modelUrl) {
          evictVehicleGltfCache(prevUrl, true);
        }
      }
      carState.health = 100;
      carState.wrecked = false;
      for (const p of fxPool) {
        p.active = false;
        p.sprite.visible = false;
      }
      activeVehicle = instance;
      activeVehicle.root.visible = currentMode !== 'garage';
      activeVehicle.setDamageVisual(0);
      cachedEffSpecs = getEffectiveVehicleSpecs(spec);
      activeVehicle.applyTuningVisuals(cachedEffSpecs.upgrade);
      applyVehicleGeometryMetrics(instance);
      const sample = sampleWheelGrounds(carState.x, carState.z, carState.yaw, carState.y);
      const pose = computeGroundedPose(sample.gH, 0.24);
      carState.y = pose.baseY;
      carState.chassisPitch = clamp(pose.fwdSlope * 0.92, -0.125, 0.125);
      carState.chassisRoll = clamp(-pose.sideSlope * 0.85, -0.125, 0.125);
      carState.wheelShocks = [...pose.shocks] as [number, number, number, number];
      carState.wheelShockVels = [0, 0, 0, 0];
      activeVehicle.root.position.set(carState.x, carState.y, carState.z);
      activeVehicle.root.rotation.set(0, carState.yaw, 0);
      activeVehicle.applyDynamics({
        steerRad: 0,
        wheelRollAngle: carState.wheelRollAngle,
        rearWheelRollAngle: carState.rearWheelRollAngle,
        chassisPitch: carState.chassisPitch,
        chassisRoll: carState.chassisRoll,
        chassisBounceY: 0,
        idleVibration: 0,
        shockOffsets: carState.wheelShocks,
      });
      root.add(activeVehicle.root);
    } catch (err) {
      console.error('[openWorldActors] Failed to mount player vehicle:', err);
    }
  };

  // Multi-touch camera orbit (1 finger) + pinch-to-zoom (2 fingers) + mouse wheel zoom
  const activePointers = new Map<number, { x: number; y: number }>();
  let prevPinchDist = 0;
  let currentMode: 'garage' | 'play' | 'freecam' = 'garage';

  let currentMountPromise: Promise<void> = Promise.resolve();
  const mountVehicleSpecTracked = (spec: GarageVehicleSpec): Promise<void> => {
    const p = mountVehicleSpec(spec);
    currentMountPromise = p;
    return p;
  };
  if (!options.deferInitialMount) {
    void mountVehicleSpecTracked(activeSpec);
  }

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
    if (carState.health <= 5 || carState.wrecked) {
      carState.health = 100;
      carState.wrecked = false;
      activeVehicle?.setDamageVisual(0);
    }
    if (carState.engineState === 'off') {
      carState.engineState = 'cranking';
      carState.crankTimer = 0.36;
      carState.crankWaitSec = 0;
      carState.flareTimer = 0;
      carState.rpm = 220;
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

  const setIgnitionRunningInstant = () => {
    if (carState.health <= 5 || carState.wrecked) {
      carState.health = 100;
      carState.wrecked = false;
      activeVehicle?.setDamageVisual(0);
    }
    const baseIdle = activeSpec.physics.idleRpm || 780;
    carState.engineState = 'running';
    carState.crankTimer = 0;
    carState.crankWaitSec = 0;
    carState.flareTimer = 0;
    carState.rpm = Math.max(carState.rpm, baseIdle);
  };

  const repairVehicle = () => {
    carState.health = 100;
    carState.wrecked = false;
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
        const [rx, rz] = resolveCircleSafe(px, pz, hullRadius);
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
          const weightFactor = clamp((activeSpec.physics.weightKg || 1700) / 1700, 0.85, 1.3);
          const severity = clamp(((impactSpeed - 5.5) / 34.0) * weightFactor, 0.18, 1.0);
          carState.health = Math.max(0, Math.round(carState.health - severity * 34));
          carAudioEngine.triggerImpact(severity);
          // Physical collision jolt on suspension
          carState.chassisPitchVel -= severity * 1.1;
          carState.chassisBounceVel += severity * 1.4;
          activeVehicle?.setDamageVisual(1 - carState.health / 100);
          if (carState.health <= 0 && !carState.wrecked) {
            carState.wrecked = true;
            setIgnitionOff();
            triggerBodyExplosionFx(
              carState.x,
              carState.y,
              carState.z,
              activeSpec.physics.weightKg || 1700,
            );
          }
        }
      } else {
        [carState.velX, carState.velZ] = glideWallVelocity(carState.velX, carState.velZ, nx, nz);
      }
    }
  };

  const readGamepadInput = () => {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return { steer: 0, throttle: 0, brake: 0, handbrake: false };
    }
    const pads = navigator.getGamepads();
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (!pad || !pad.connected) continue;
      const rawAxis = Math.abs(pad.axes[0] ?? 0) > 0.08 ? (pad.axes[0] ?? 0) : 0;
      const throttle = pad.buttons[7]?.value ?? 0;
      const brake = pad.buttons[6]?.value ?? 0;
      const handbrake = Boolean(pad.buttons[0]?.pressed || pad.buttons[1]?.pressed);
      return { steer: rawAxis, throttle, brake, handbrake };
    }
    return { steer: 0, throttle: 0, brake: 0, handbrake: false };
  };

  let lastGearModeSeen: GearMode = 'P';

  const updateCarPhysics = (
    dt: number,
    elapsed: number,
    keys: Record<string, boolean>,
    touch: TouchControlInput,
  ) => {
    const settings = getGameSettings();
    lastGearModeSeen = touch.gear;
    const phys = activeSpec.physics;
    const eff = cachedEffSpecs;
    const upg = eff.upgrade;
    const mass = phys.weightKg || 1700;
    const maxSteerDegLive = clamp(upg.steeringMaxAngle || phys.maxSteerDeg || 33, 20, 58);
    const maxSteerRad = (maxSteerDegLive * Math.PI) / 180;
    const liveGears = clamp(upg.gearCount || phys.gears || 8, 5, 8);
    const finalDriveScale = clamp(upg.finalDrive / DEFAULT_FINAL_DRIVE, 0.65, 1.5);
    const liveRedlineRpm = eff.maxRpm || phys.redlineRpm;
    const liveHorsepower = eff.horsepower || phys.horsepower;
    const halfWB = activeWheelbase * 0.5;
    const halfTrack = activeTrackWidth * 0.5;

    const gp = settings.other.gamepad
      ? readGamepadInput()
      : { steer: 0, throttle: 0, brake: 0, handbrake: false };

    // 1. Speed-sensitive steering scaled by Steering Sensitivity
    const keySteer =
      (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) -
      (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
    const steerSens = 0.35 + (settings.interface.steeringSensitivity / 100) * 1.3;
    const rawSteerInput = clamp(
      (touch.steer + keySteer + touch.moveX * 0.9 + gp.steer) * steerSens,
      -1,
      1,
    );

    const absSpeed = Math.abs(carState.speed);
    const speedSteerLimit = settings.car.speedAdaptiveSteering
      ? clamp(1.0 - absSpeed / 120, 0.32, 1.0)
      : 1.0;
    const steerDampRate = 10 + (settings.interface.steeringSensitivity / 100) * 14;
    carState.wheelSteerRad = damp(
      carState.wheelSteerRad,
      rawSteerInput * maxSteerRad * speedSteerLimit,
      steerDampRate,
      dt,
    );

    // 2. Ignition State Machine (matches real start.wav: 0.46s crank -> single catch bark -> balanced idle)
    if (carState.engineState === 'cranking') {
      carState.crankTimer -= dt;
      carState.rpm = damp(carState.rpm, 228, 16, dt);
      if (carState.crankTimer <= 0) {
        carState.engineState = 'running';
        carState.flareTimer = 0.42;
      }
    } else if (carState.engineState === 'running' && carState.flareTimer > 0) {
      carState.flareTimer = Math.max(0, carState.flareTimer - dt);
    }

    const engineRunning = carState.engineState === 'running';
    const keyThrottle = keys['KeyW'] || keys['ArrowUp'] ? 1 : 0;
    const keyBrake = Boolean(keys['KeyS'] || keys['ArrowDown']);
    const throttleInput = engineRunning
      ? clamp(Math.max(touch.throttle, Math.max(0, touch.moveY), keyThrottle, gp.throttle), 0, 1)
      : 0;
    const brakeInput = touch.brake || touch.moveY < -0.15 || keyBrake || gp.brake > 0.12;
    const handbrakeInput = touch.handbrake || Boolean(keys['Space']) || gp.handbrake;

    // Progressive hydraulic brake pressure builds smoothly (honors Analog Brake when enabled)
    const analogBrakeLevel =
      settings.interface.analogBrake && typeof touch.brakePressure === 'number'
        ? clamp(touch.brakePressure, 0.08, 1)
        : gp.brake > 0.12
          ? clamp(gp.brake, 0.08, 1)
          : 1;
    const brakeTarget = brakeInput ? analogBrakeLevel : 0;
    carState.brakePressure = damp(
      carState.brakePressure,
      brakeTarget,
      brakeInput ? 5.6 : 14.0,
      dt,
    );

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
      ((eff.topSpeedKmh || phys.topSpeedKmh) / 3.6) *
      clamp(1 / Math.pow(finalDriveScale, 0.35), 0.78, 1.18) *
      (touch.sportMode ? 1.05 : 1.0) *
      (touch.boost ? 1.14 : 1.0);
    const topReverseSpeedMs = 19.0;

    const getGearRatioFactor = (idx0: number): number => {
      const def = DEFAULT_GEAR_RATIOS[idx0] ?? 1.0;
      const cur = upg.gearRatios[idx0] ?? def;
      return clamp(def / Math.max(0.25, cur), 0.45, 2.2);
    };
    const getLiveShiftUpKmh = (idx0: number): number => {
      const base = AUTO_SHIFT_UP_KMH[idx0] ?? 252;
      return clamp((base * getGearRatioFactor(idx0)) / finalDriveScale, 20, 340);
    };

    let activeGearNum = 1;
    let targetGearLabel = activeGear === 'M' ? String(touch.manualGear) : activeGear;
    if (activeGear === 'M') {
      activeGearNum = clamp(touch.manualGear, 1, liveGears);
      targetGearLabel = String(activeGearNum);
      if (engineRunning && activeGearNum !== carState.prevGearNum) {
        if (activeGearNum > carState.prevGearNum && (speedKmh > 6 || throttleInput > 0.25)) {
          carState.chassisPitchVel -= 0.18;
          carState.flameHoldTimer = Math.max(carState.flameHoldTimer, 0.22);
          carState.exhaustFlame = Math.max(carState.exhaustFlame, 0.92);
          carAudioEngine.triggerShiftPop(0.88);
        } else if (activeGearNum < carState.prevGearNum && speedKmh > 18) {
          carState.flameHoldTimer = Math.max(carState.flameHoldTimer, 0.24);
          carState.exhaustFlame = Math.max(carState.exhaustFlame, 0.90);
          carAudioEngine.triggerShiftPop(0.86);
        }
        carState.prevGearNum = activeGearNum;
      }
    } else if (activeGear === 'D') {
      const shiftUpBoost = touch.sportMode ? 1.12 : 1.0;
      const shiftCooldown = clamp((eff.shiftTimeSec || upg.shiftTimeSec) * 1.8, 0.11, 0.55);
      let g = clamp(carState.autoGear, 1, liveGears);
      if (elapsed - carState.lastAutoShiftAt > shiftCooldown) {
        while (
          g < liveGears &&
          g - 1 < AUTO_SHIFT_UP_KMH.length &&
          speedKmh > getLiveShiftUpKmh(g - 1) * shiftUpBoost &&
          throttleInput > 0.04
        ) {
          g++;
        }
        while (
          g > 1 &&
          g - 2 < AUTO_SHIFT_UP_KMH.length &&
          speedKmh < getLiveShiftUpKmh(g - 2) * shiftUpBoost * 0.78
        ) {
          g--;
        }
        if (g !== carState.autoGear) {
          carState.lastAutoShiftAt = elapsed;
        }
      }
      carState.autoGear = g;
      activeGearNum = g;
      targetGearLabel = `D${g}`;
      if (engineRunning && g !== carState.prevGearNum) {
        if (g > carState.prevGearNum && speedKmh > 12 && throttleInput > 0.2) {
          carState.chassisPitchVel -= 0.15;
          carState.flameHoldTimer = Math.max(carState.flameHoldTimer, 0.20);
          carState.exhaustFlame = Math.max(carState.exhaustFlame, 0.85);
          carAudioEngine.triggerShiftPop(0.84);
        } else if (g < carState.prevGearNum && speedKmh > 22) {
          carState.flameHoldTimer = Math.max(carState.flameHoldTimer, 0.20);
          carState.exhaustFlame = Math.max(carState.exhaustFlame, 0.82);
          carAudioEngine.triggerShiftPop(0.80);
        }
        carState.prevGearNum = g;
      }
    } else {
      carState.autoGear = 1;
    }

    // 4. Longitudinal Engine Drive & Progressive Hydraulic Braking Forces
    const sportMul = touch.sportMode ? 1.12 : 1.0;
    const boostMul = touch.boost ? 1.32 : 1.0;
    const lowRangeMul = touch.driveTrain === '4L' ? 1.55 : 1.0;
    const ratioIdx = clamp(activeGearNum - 1, 0, AUTO_GEAR_RATIOS.length - 1);
    const liveGearNorm =
      (upg.gearRatios[ratioIdx] ?? DEFAULT_GEAR_RATIOS[ratioIdx]) /
      (DEFAULT_GEAR_RATIOS[ratioIdx] || 1);
    const gearRatio = AUTO_GEAR_RATIOS[ratioIdx] * liveGearNorm * finalDriveScale;
    const baseMaxAccel = ((liveHorsepower * 25.0) / mass) * sportMul * boostMul * lowRangeMul;
    // Weight-calibrated hydraulic brake power (lighter sports cars stop crisper, heavy cars carry momentum)
    const massBrakeFactor = clamp(Math.sqrt(1700 / mass), 0.80, 1.16);
    const brakeUpgradeMul = clamp((eff.brakeForce || upg.brakeForce || 1400) / 1400, 0.72, 1.80);
    const maxFootBrakeDecel = 9.2 * massBrakeFactor * brakeUpgradeMul;
    const clutchEngage = clamp(0.45 + absSpeed / 2.2, 0.45, 1.0);

    const clutchDisengaged =
      settings.interface.analogClutch && activeGear === 'M'
        ? clamp(touch.clutch ?? 0, 0, 1)
        : 0;
    const clutchDriveScale = 1 - clutchDisengaged;

    let driveAccel = 0; // signed along car forward (-Z)
    let brakeDecel = 0; // magnitude opposing current velocity
    let coastingFree = false;

    if (handbrakeInput) {
      carState.cruiseTargetSpeed = 0;
      // Rear-axle-only handbrake: lets front roll & carry drift momentum around corners
      brakeDecel = 3.2 * massBrakeFactor;
    } else if (activeGear === 'P') {
      carState.cruiseTargetSpeed = 0;
      brakeDecel = 12.5 * massBrakeFactor;
    } else if (!engineRunning || activeGear === 'N') {
      carState.cruiseTargetSpeed = 0;
      if (carState.brakePressure > 0.02) {
        brakeDecel = maxFootBrakeDecel * carState.brakePressure;
      } else {
        coastingFree = true;
      }
    } else if (activeGear === 'R') {
      if (carState.brakePressure > 0.02) {
        brakeDecel = maxFootBrakeDecel * carState.brakePressure;
      } else if (throttleInput > 0.02) {
        const revFrac = clamp(Math.max(0, -carState.speed) / topReverseSpeedMs, 0, 1);
        driveAccel = -baseMaxAccel * 0.72 * clutchEngage * throttleInput * (1 - revFrac * 0.85);
      } else {
        coastingFree = true;
      }
    } else {
      // D or M forward gears
      const manualTopMs =
        activeGear === 'M'
          ? (clamp((BASE_GEAR_SPAN_KMH[ratioIdx] * getGearRatioFactor(ratioIdx)) / finalDriveScale, 32, 390) / 3.6) *
            (1 + upg.engineStage * 0.04)
          : topForwardSpeedMs;

      if (carState.brakePressure > 0.02) {
        carState.cruiseTargetSpeed = 0;
        brakeDecel = maxFootBrakeDecel * carState.brakePressure;
      } else if (throttleInput > 0.02 && clutchDriveScale > 0.04) {
        const gearSpeedFrac = clamp(Math.max(0, carState.speed) / Math.max(8, manualTopMs), 0, 1);
        const gearPowerCurve = clamp(0.58 + gearRatio * 0.24, 0.52, 1.32);
        const aeroTaper = Math.max(0, 1 - Math.pow(gearSpeedFrac, 1.75));
        driveAccel =
          baseMaxAccel *
          gearPowerCurve *
          clutchEngage *
          clutchDriveScale *
          throttleInput *
          aeroTaper;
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
    let { cosY, sinY, coords: wheelWorldCoords, gH } = sampleWheelGrounds(
      carState.x,
      carState.z,
      carState.yaw,
      carState.y,
    );
    const initialPose = computeGroundedPose(gH, 0.24);
    let avgGroundY = initialPose.baseY;
    let fwdSlope = initialPose.fwdSlope;
    let sideSlope = initialPose.sideSlope;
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

    // 6. 240Hz Deterministic 4-Wheel Bicycle + Real Ground Surface Physics + Drivetrain
    let groundSurface = surfaceAtSafe(carState.x, carState.z, carState.y);
    const frameDt = clamp(dt, 0.001, 0.045);
    const SUBSTEPS = 4;
    const subDt = frameDt / SUBSTEPS;

    // Drift Mode ALWAYS places power & slide strictly on rear tires (never front tires!)
    const driftRwdMode = settings.car.driftMode;
    const isAllWheel =
      !driftRwdMode &&
      (settings.car.drivetrain === 'AWD' ||
        touch.driveTrain === '4L' ||
        touch.driveTrain === '4H');
    const isFwdOnly = !driftRwdMode && !isAllWheel && settings.car.drivetrain === 'FWD';
    const steerAngle = carState.wheelSteerRad; // +right, -left

    const gearTorqueSpin = clamp(gearRatio / 1.85, 0.42, 1.38);
    const inForwardOrRevGear = activeGear === 'D' || activeGear === 'M' || activeGear === 'R';
    const steerMagInput = Math.abs(rawSteerInput);
    const lateralSlideNow = Math.abs(carState.lateralSpeed) > 1.25 && absSpeed > 2.2;
    const cornerPowerSlide = steerMagInput > 0.20 && throttleInput > 0.42 && absSpeed > 2.6;
    const hardLaunchChirp =
      absSpeed < 5.0 &&
      throttleInput > 0.90 &&
      (!settings.car.tcs || driftRwdMode) &&
      !brakeInput &&
      !handbrakeInput;
    const rawWheelSpinTarget =
      engineRunning &&
      inForwardOrRevGear &&
      throttleInput > 0.14 &&
      clutchDriveScale > 0.15 &&
      !handbrakeInput
        ? driftRwdMode
          ? lateralSlideNow || cornerPowerSlide
            ? clamp(throttleInput * (0.58 + 0.38 * gearTorqueSpin), 0, 1)
            : hardLaunchChirp
              ? clamp((1 - absSpeed / 5.0) * 0.46, 0, 0.46)
              : 0
          : !isFwdOnly && !isAllWheel
            ? lateralSlideNow || (cornerPowerSlide && !settings.car.tcs && throttleInput > 0.70)
              ? clamp(throttleInput * 0.72 * clamp(gearTorqueSpin, 0.45, 1.1), 0, 0.82)
              : hardLaunchChirp && !settings.car.tcs
                ? clamp((1 - absSpeed / 4.5) * 0.40, 0, 0.40)
                : 0
            : isFwdOnly && hardLaunchChirp && !settings.car.tcs
              ? clamp((1 - absSpeed / 4.5) * 0.44, 0, 0.44)
              : 0
        : 0;
    carState.rearWheelSpinSlip = damp(
      carState.rearWheelSpinSlip,
      rawWheelSpinTarget,
      rawWheelSpinTarget > carState.rearWheelSpinSlip ? 9.5 : 7.0,
      dt,
    );

    let stepLonAccel = 0;
    let stepLatAccel = 0;
    let maxSlipObserved = 0;

    const avgSuspStiffness = (upg.suspensionStiffnessFront + upg.suspensionStiffnessRear) * 0.5;
    const isOffroadTyre = upg.tyreCompound === 'OFFROAD';
    const tyreGripMul =
      upg.tyreCompound === 'SEMI-SLICK'
        ? 1.14
        : upg.tyreCompound === 'SPORT'
          ? 1.03
          : isOffroadTyre
            ? 0.94
            : 0.92;

    if (standstillHold) {
      carState.velX = 0;
      carState.velZ = 0;
      carState.yawRate = 0;
      carState.speed = 0;
      carState.lateralSpeed = 0;
    } else {
      for (let s = 0; s < SUBSTEPS; s++) {
        const res = stepBicycleSubstep({
          x: carState.x,
          z: carState.z,
          velX: carState.velX,
          velZ: carState.velZ,
          yaw: carState.yaw,
          yawRate: carState.yawRate,
          subDt,
          wheelbase: activeWheelbase,
          massKg: mass,
          steerAngleRad: steerAngle,
          rawSteerInput,
          throttleInput,
          driveAccel,
          brakeDecel,
          coastingFree,
          engineRunning,
          activeGear,
          fwdSlope,
          handbrakeInput,
          isAllWheel,
          isFwdOnly,
          sportMode: touch.sportMode,
          driftAssist: touch.driftAssist !== false,
          abs: settings.car.abs,
          tcs: settings.car.tcs,
          esp: settings.car.esp,
          stabilization: settings.car.stabilization,
          driftMode: driftRwdMode,
          rearWheelSpinFrac: carState.rearWheelSpinSlip,
          cgHeightM: eff.cgHeightM,
          frontWeightFrac: upg.cogLongitudinal,
          frontCamberDeg: upg.camberFront,
          rearCamberDeg: upg.camberRear,
          frontOffsetM: upg.offsetFront,
          rearOffsetM: upg.offsetRear,
          suspStiffnessAvg: avgSuspStiffness,
          tyreGripMul,
          isOffroadTyre,
          surface: groundSurface,
        });
        carState.x = res.x;
        carState.z = res.z;
        carState.velX = res.velX;
        carState.velZ = res.velZ;
        carState.yaw = res.yaw;
        carState.yawRate = res.yawRate;
        stepLonAccel = res.lonAccel;
        stepLatAccel = res.latAccel;
        maxSlipObserved = Math.max(maxSlipObserved, res.slipObserved);
      }

      resolveHullCollisions(elapsed);

      // Re-sample wheel contact heights at the final post-step / post-collision pose so tires never lag on curbs or slopes
      const postSample = sampleWheelGrounds(carState.x, carState.z, carState.yaw, carState.y);
      cosY = postSample.cosY;
      sinY = postSample.sinY;
      wheelWorldCoords = postSample.coords;
      gH = postSample.gH;
      const postPose = computeGroundedPose(
        gH,
        clamp(Math.max(upg.suspensionTravelFront, upg.suspensionTravelRear) * 0.9, 0.14, 0.30),
      );
      fwdSlope = postPose.fwdSlope;
      sideSlope = postPose.sideSlope;
      avgGroundY = postPose.baseY;
      groundSurface = surfaceAtSafe(carState.x, carState.z, carState.y);

      const syFinal = Math.sin(carState.yaw);
      const cyFinal = Math.cos(carState.yaw);
      carState.speed = carState.velX * -syFinal + carState.velZ * -cyFinal;
      carState.lateralSpeed = carState.velX * cyFinal + carState.velZ * -syFinal;
    }

    carState.lonAccelSmoothed = damp(carState.lonAccelSmoothed, stepLonAccel, 12, dt);
    carState.latAccelSmoothed = damp(carState.latAccelSmoothed, stepLatAccel, 12, dt);

    const surfaceMultiplier = groundSurface === 'grass' || groundSurface === 'gravel' ? 1.25 : 1.0;
    const driftSlipFromLat =
      absSpeed > 2.8 ? clamp((Math.abs(carState.lateralSpeed) - 0.95) / 6.2, 0, 1) : 0;
    carState.slipRatio = damp(
      carState.slipRatio,
      clamp(
        Math.max(
          maxSlipObserved * surfaceMultiplier,
          driftSlipFromLat,
          carState.rearWheelSpinSlip,
          handbrakeInput && absSpeed > 2.5 ? 0.85 : 0,
        ),
        0,
        1,
      ),
      11,
      dt,
    );

    // 7. Real-Time M2 CS Suspension Spring-Damper + Pitch (Squat/Dive) + Body Roll Heave
    const stiffnessScale = clamp(avgSuspStiffness / 40000, 0.45, 2.0);
    const travelMax = clamp((upg.suspensionTravelFront + upg.suspensionTravelRear) * 0.5, 0.08, 0.38);
    const travelNorm = travelMax / DEFAULT_TRAVEL_M;
    const suspSoftness = clamp(mass / 1650, 0.85, 1.35) / Math.pow(stiffnessScale, 0.55);
    const weightFlingRoll = clamp(
      carState.latAccelSmoothed * 0.0065 * suspSoftness - sideSlope * 0.85,
      -0.105 * travelNorm,
      0.105 * travelNorm,
    );
    const targetPitch = clamp(
      carState.lonAccelSmoothed * 0.0058 * suspSoftness + fwdSlope * 0.92,
      -0.095 * travelNorm,
      0.095 * travelNorm,
    );
    const targetRoll = weightFlingRoll;

    const safeDt = clamp(dt, 0.001, 0.033);
    const pitchStiff = 96 * stiffnessScale;
    const pitchDamp = 9.8 * Math.sqrt(stiffnessScale);
    const pitchAcc = (targetPitch - carState.chassisPitch) * pitchStiff - carState.chassisPitchVel * pitchDamp;
    carState.chassisPitchVel += pitchAcc * safeDt;
    carState.chassisPitch = clamp(carState.chassisPitch + carState.chassisPitchVel * safeDt, -0.125, 0.125);

    const rollStiff = 90 * stiffnessScale;
    const rollDamp = 9.2 * Math.sqrt(stiffnessScale);
    const rollAcc = (targetRoll - carState.chassisRoll) * rollStiff - carState.chassisRollVel * rollDamp;
    carState.chassisRollVel += rollAcc * safeDt;
    carState.chassisRoll = clamp(carState.chassisRoll + carState.chassisRollVel * safeDt, -0.125, 0.125);

    const roughnessScale =
      (groundSurface === 'gravel' ? 0.020 : groundSurface === 'grass' ? 0.015 : 0) *
      clamp(horizSpeedNow / 14, 0, 1);
    const targetBounce = clamp(
      -Math.abs(carState.lonAccelSmoothed) * 0.0016 / stiffnessScale +
        (roughnessScale > 0 ? Math.sin(elapsed * 22) * roughnessScale * 0.35 : 0),
      -0.045 * travelNorm,
      0.045 * travelNorm,
    );
    const bounceForce =
      (targetBounce - carState.chassisBounceY) * (64 * stiffnessScale) -
      carState.chassisBounceVel * (9.5 * Math.sqrt(stiffnessScale));
    carState.chassisBounceVel += bounceForce * safeDt;
    carState.chassisBounceY = clamp(
      carState.chassisBounceY + carState.chassisBounceVel * safeDt,
      -0.09,
      0.20,
    );

    // Per-wheel independent shock travel with hard floor non-penetration so tires always rest ON TOP of roads/curbs
    const maxUpTravel = clamp(
      Math.max(upg.suspensionTravelFront, upg.suspensionTravelRear) * 0.9,
      0.14,
      0.30,
    );
    const groundedPose = computeGroundedPose(gH, maxUpTravel);
    avgGroundY = groundedPose.baseY;
    carState.y = groundedPose.baseY;

    for (let i = 0; i < 4; i++) {
      const isFrontCorner = i < 2;
      const cornerTravel = isFrontCorner ? upg.suspensionTravelFront : upg.suspensionTravelRear;
      const cornerStiffNorm = clamp(
        (isFrontCorner ? upg.suspensionStiffnessFront : upg.suspensionStiffnessRear) / 40000,
        0.45,
        2.0,
      );
      const wheelBump =
        roughnessScale > 0
          ? Math.sin(carState.wheelRollAngle * 3.4 + i * 2.09) * roughnessScale
          : 0;
      const contactShock = gH[i] - carState.y;
      const maxDownShock = clamp(cornerTravel * 0.85, 0.08, 0.30);
      const maxUpShock = Math.max(clamp(cornerTravel * 0.9, 0.12, 0.32), contactShock);
      const targetShock = clamp(contactShock + wheelBump, -maxDownShock, maxUpShock);
      const springF =
        (targetShock - carState.wheelShocks[i]) * (115 * cornerStiffNorm) -
        carState.wheelShockVels[i] * (14.5 * Math.sqrt(cornerStiffNorm));
      carState.wheelShockVels[i] += springF * safeDt;
      carState.wheelShockVels[i] = clamp(carState.wheelShockVels[i], -5, 5);
      let nextShock = carState.wheelShocks[i] + carState.wheelShockVels[i] * safeDt;
      // Hard unilateral contact constraint: unsprung tire cannot sink below gH[i]
      if (nextShock < contactShock) {
        nextShock = contactShock;
        if (carState.wheelShockVels[i] < 0) carState.wheelShockVels[i] = 0;
      }
      carState.wheelShocks[i] = clamp(nextShock, -maxDownShock, maxUpShock);
    }

    // 8. G-Force Decoupled Chase Camera Follow (zero harsh brake-hooking!)
    const nowSec = performance.now() * 0.001;
    const recentlyTouched =
      activePointers.size > 0 || nowSec - carState.lastCameraTouchAt < 1.65;
    if (!recentlyTouched) {
      if (Math.abs(carState.speed) > 0.7) {
        const velYaw = Math.atan2(-carState.velX, -carState.velZ);
        const driftCamBlend = clamp(0.32 + carState.slipRatio * 0.38, 0.32, 0.70);
        const followYaw =
          carState.speed > 1.0
            ? carState.yaw + angleDelta(carState.yaw, velYaw) * driftCamBlend
            : carState.yaw;
        carState.camYaw += angleDelta(carState.camYaw, followYaw) * (1 - Math.exp(-3.8 * dt));
      }
      if (Math.abs(carState.speed) > 1.2) {
        carState.camPitch = damp(carState.camPitch, DEFAULT_CHASE_PITCH_RAD, 2.0, dt);
      }
    }
    const camFxScale = clamp(settings.graphics.cameraEffects / 100, 0, 1.2);
    const targetCamLag = clamp(carState.lonAccelSmoothed * 0.032 * camFxScale, -0.32, 0.38);
    const camLagForce = (targetCamLag - carState.camLagDist) * 18.0 - carState.camLagDistVel * 8.5;
    carState.camLagDistVel += camLagForce * safeDt;
    carState.camLagDist = clamp(carState.camLagDist + carState.camLagDistVel * safeDt, -0.36, 0.42);
    carState.camLatLag = damp(
      carState.camLatLag,
      clamp(carState.lateralSpeed * 0.035 * camFxScale, -0.55, 0.55),
      4.5,
      dt,
    );

    // 9. Engine RPM coupled to road speed + live gear ratio + final drive + rear-wheelspin
    const liveSpeedKmh = Math.abs(carState.speed) * 3.6;
    const lateralSlideActive = Math.abs(carState.lateralSpeed) > 1.45 && liveSpeedKmh > 10;
    const cornerDriftFlareActive =
      driftRwdMode && steerMagInput > 0.22 && liveSpeedKmh > 12;

    if (throttleInput > 0.14) {
      carState.recentThrottlePeak = Math.max(carState.recentThrottlePeak, throttleInput);
    } else {
      carState.recentThrottlePeak = Math.max(0, carState.recentThrottlePeak - dt * 1.4);
    }

    if (carState.engineState === 'off') {
      carState.rpm = damp(carState.rpm, 0, 8, dt);
      carState.gearLabel = targetGearLabel;
      carState.exhaustTemp = Math.max(0, carState.exhaustTemp - (0.04 + liveSpeedKmh * 0.0005) * dt);
      carState.exhaustFlame = damp(carState.exhaustFlame, 0, 12, dt);
      carState.flameHoldTimer = 0;
      carState.rearWheelSpeedKmh = damp(carState.rearWheelSpeedKmh, liveSpeedKmh, 8, dt);
    } else if (carState.engineState === 'running') {
      const flareFrac = carState.flareTimer > 0 ? clamp(carState.flareTimer / 0.42, 0, 1) : 0;
      const inCatchSurge = carState.flareTimer > 0.30;
      const flarePeak = Math.min(220, phys.idleRpm * 0.28);
      const flareBoost = flarePeak * Math.pow(flareFrac, 1.35);
      const engageDip = carState.gearEngageDipTimer > 0 ? -85 : 0;
      let targetRpm = phys.idleRpm + flareBoost + engageDip;

      if (activeGear === 'P' || activeGear === 'N' || clutchDisengaged > 0.72) {
        carState.rearWheelSpeedKmh = damp(carState.rearWheelSpeedKmh, liveSpeedKmh, 7, dt);
        const atLimiter = throttleInput > 0.88 && carState.rpm > liveRedlineRpm - 210;
        const limiterBounce = atLimiter ? Math.sin(elapsed * 32) * 95 : 0;
        if (atLimiter && elapsed - carState.lastLimiterPopAt > 0.20) {
          carState.lastLimiterPopAt = elapsed;
          carState.flameHoldTimer = Math.max(carState.flameHoldTimer, 0.20);
          carState.exhaustFlame = Math.max(carState.exhaustFlame, 0.96);
          carAudioEngine.triggerShiftPop(0.95);
        }
        targetRpm =
          phys.idleRpm +
          flareBoost +
          throttleInput * (liveRedlineRpm - phys.idleRpm - 180) +
          limiterBounce;
      } else if (activeGear === 'R') {
        const revSpinKmh = throttleInput > 0.15 ? 42 * throttleInput * carState.rearWheelSpinSlip : 0;
        carState.rearWheelSpeedKmh = damp(carState.rearWheelSpeedKmh, Math.max(liveSpeedKmh, revSpinKmh), 8.5, dt);
        const launchSlip = throttleInput * 520;
        const revFrac = clamp(Math.max(liveSpeedKmh, carState.rearWheelSpeedKmh) / 62, 0, 1);
        const revCalmTarget =
          throttleInput > 0.03 ? revFrac * 4600 + launchSlip : revFrac * 2600;
        targetRpm = phys.idleRpm + flareBoost + revCalmTarget;
      } else if (activeGear === 'M') {
        const gearIdx = clamp(activeGearNum - 1, 0, BASE_GEAR_SPAN_KMH.length - 1);
        const gearSpanScaled = clamp(
          (BASE_GEAR_SPAN_KMH[gearIdx] * getGearRatioFactor(gearIdx)) / finalDriveScale,
          26,
          420,
        );
        const gearTopKmh = Math.min(topForwardSpeedMs * 3.6 * 1.05, gearSpanScaled);
        const wheelSpinTargetKmh =
          throttleInput > 0.12 && clutchDriveScale > 0.15 && carState.rearWheelSpinSlip > 0.08
            ? gearTopKmh *
              clamp(throttleInput * (driftRwdMode ? 0.98 : 0.78), 0, 0.99) *
              carState.rearWheelSpinSlip
            : 0;
        const targetRearWheelKmh = Math.max(liveSpeedKmh, wheelSpinTargetKmh);
        carState.rearWheelSpeedKmh = damp(
          carState.rearWheelSpeedKmh,
          targetRearWheelKmh,
          throttleInput > 0.12 ? 9.8 : 5.8,
          dt,
        );
        const effectiveWheelKmh = Math.max(liveSpeedKmh, carState.rearWheelSpeedKmh);
        const frac = clamp(effectiveWheelKmh / Math.max(24, gearTopKmh), 0, 1.02);
        const launchSlip = throttleInput * (1 - clamp(liveSpeedKmh / 18, 0, 1)) * 520;
        const driftFlare =
          (lateralSlideActive || cornerDriftFlareActive) && throttleInput > 0.35
            ? throttleInput * 860
            : 0;
        const freeRevBlend = clutchDisengaged * throttleInput * (liveRedlineRpm - phys.idleRpm) * 0.7;
        const manualSpan = (liveRedlineRpm - phys.idleRpm) * (throttleInput > 0.03 ? 1.0 : 0.86);
        targetRpm =
          phys.idleRpm +
          flareBoost +
          frac * manualSpan +
          launchSlip +
          driftFlare +
          freeRevBlend;
        if (
          throttleInput > 0.88 &&
          carState.rpm > liveRedlineRpm - 200 &&
          elapsed - carState.lastLimiterPopAt > 0.22
        ) {
          carState.lastLimiterPopAt = elapsed;
          carState.flameHoldTimer = Math.max(carState.flameHoldTimer, 0.20);
          carState.exhaustFlame = Math.max(carState.exhaustFlame, 0.94);
          carAudioEngine.triggerShiftPop(0.92);
        }
      } else {
        const gearIdx = clamp(activeGearNum - 1, 0, BASE_GEAR_SPAN_KMH.length - 1);
        const gearTopKmh =
          (activeGearNum < liveGears && activeGearNum <= AUTO_SHIFT_UP_KMH.length
            ? getLiveShiftUpKmh(activeGearNum - 1)
            : topForwardSpeedMs * 3.6) * (touch.sportMode ? 1.12 : 1.0);
        const gearSpanScaled = clamp(
          (BASE_GEAR_SPAN_KMH[gearIdx] * getGearRatioFactor(gearIdx)) / finalDriveScale,
          26,
          420,
        );
        const wheelSpinSpanKmh = Math.min(gearTopKmh, gearSpanScaled);
        const wheelSpinTargetKmh =
          throttleInput > 0.12 && carState.rearWheelSpinSlip > 0.08
            ? wheelSpinSpanKmh *
              clamp(throttleInput * (driftRwdMode ? 0.98 : 0.74), 0, 0.98) *
              carState.rearWheelSpinSlip
            : 0;
        carState.rearWheelSpeedKmh = damp(
          carState.rearWheelSpeedKmh,
          Math.max(liveSpeedKmh, wheelSpinTargetKmh),
          throttleInput > 0.12 ? 9.5 : 5.8,
          dt,
        );
        const effectiveWheelKmh = Math.max(liveSpeedKmh, carState.rearWheelSpeedKmh);
        const frac = clamp(effectiveWheelKmh / Math.max(24, gearTopKmh), 0, 1);
        const launchSlip =
          activeGearNum === 1
            ? throttleInput * (1 - clamp(liveSpeedKmh / 20, 0, 1)) * 520
            : throttleInput * 140;
        const driftFlare =
          (lateralSlideActive || cornerDriftFlareActive) && throttleInput > 0.35
            ? throttleInput * 820
            : 0;
        const driveSpan = liveRedlineRpm - phys.idleRpm - 420;
        const coastConverterScale =
          throttleInput <= 0.03 ? clamp(0.42 + (liveSpeedKmh / 140) * 0.36, 0.38, 0.78) : 1.0;
        targetRpm =
          phys.idleRpm +
          flareBoost +
          engageDip +
          frac * driveSpan * coastConverterScale +
          launchSlip +
          driftFlare +
          (touch.sportMode && throttleInput > 0.05 && liveSpeedKmh > 6 ? 220 : 0);
      }

      const clampedTarget = clamp(
        targetRpm,
        inCatchSurge ? 200 : phys.idleRpm * 0.92,
        liveRedlineRpm,
      );

      if (throttleInput <= 0.03 && carState.rpm > clampedTarget && !inCatchSurge) {
        const aboveTarget = carState.rpm - clampedTarget;
        const approach = clamp(aboveTarget / 520, 0.28, 1.0);
        const isFreeDecel = activeGear === 'P' || activeGear === 'N';
        const baseDecel = isFreeDecel ? 1550 : 1250;
        const decelRpmPerSec = (baseDecel + 0.52 * Math.max(0, carState.rpm - phys.idleRpm)) * approach;
        carState.rpm = Math.max(clampedTarget, carState.rpm - decelRpmPerSec * dt);
      } else {
        const rpmDampRate = inCatchSurge
          ? 24
          : clampedTarget >= carState.rpm
            ? (activeGear === 'P' || activeGear === 'N' ? 13.5 : 11.5)
            : 5.5;
        carState.rpm = damp(carState.rpm, clampedTarget, rpmDampRate, dt);
      }
      carState.gearLabel = targetGearLabel;

      // Real-time Exhaust Pipe Heating + Immediate Pedal-Release Backfire Waving Flames
      const rpmNorm = clamp(
        (carState.rpm - phys.idleRpm) / Math.max(1200, liveRedlineRpm - phys.idleRpm),
        0,
        1,
      );
      const hasAggressiveExhaust =
        upg.exhaustTier >= 1 ||
        upg.exhaustBurble ||
        upg.exhaustShot ||
        upg.ecuStage >= 2 ||
        upg.engineId !== 'stock';
      const heatRate =
        (rpmNorm * 0.62 + throttleInput * 0.45) *
        (throttleInput > 0.45 || touch.boost || driftRwdMode || hasAggressiveExhaust ? 0.36 : 0.12) +
        (touch.boost && throttleInput > 0.3 ? 0.30 : 0);
      const coolRate = (0.042 + liveSpeedKmh * 0.0005) * carState.exhaustTemp;
      carState.exhaustTemp = clamp(carState.exhaustTemp + (heatRate - coolRate) * dt, 0, 1);

      // Immediately shoot real-time waving CPM exhaust fire from engine combustion pushes:
      // 1) Foot lifted off gas pedal (overrun backfire), 2) Hard WOT stomp push at mid/high RPM, 3) Boost surge
      const overrunMinRpm = hasAggressiveExhaust ? 0.09 : 0.12;
      const overrunCooldown = upg.exhaustShot ? 0.11 : upg.exhaustTier >= 2 || upg.exhaustBurble ? 0.13 : 0.16;
      if (
        carState.prevThrottleInput > 0.14 &&
        throttleInput <= 0.06 &&
        (rpmNorm > overrunMinRpm || carState.recentThrottlePeak > 0.20) &&
        elapsed - carState.lastOverrunPopAt > overrunCooldown
      ) {
        carState.lastOverrunPopAt = elapsed;
        const popPower = upg.exhaustShot
          ? 1.0
          : clamp(0.72 + rpmNorm * 0.25 + carState.exhaustTemp * 0.15, 0.76, 1.0);
        carState.flameHoldTimer = upg.exhaustShot
          ? 0.42
          : upg.exhaustBurble
            ? 0.38
            : hasAggressiveExhaust
              ? 0.34
              : 0.26;
        carState.exhaustFlame = Math.max(carState.exhaustFlame, popPower);
        carState.recentThrottlePeak = 0;
        if (upg.exhaustBurble && !upg.exhaustShot) {
          carAudioEngine.triggerOverrunBurble(popPower);
        } else {
          carAudioEngine.triggerShiftPop(popPower, upg.exhaustShot);
        }
      } else if (
        carState.prevThrottleInput < 0.28 &&
        throttleInput >= 0.75 &&
        rpmNorm > (hasAggressiveExhaust ? 0.36 : 0.44) &&
        elapsed - carState.lastOverrunPopAt > 0.24
      ) {
        carState.lastOverrunPopAt = elapsed;
        const pushPower = upg.exhaustShot ? 1.0 : clamp(0.68 + rpmNorm * 0.26, 0.72, 0.98);
        carState.flameHoldTimer = upg.exhaustShot ? 0.36 : hasAggressiveExhaust ? 0.28 : 0.22;
        carState.exhaustFlame = Math.max(carState.exhaustFlame, pushPower);
        carAudioEngine.triggerShiftPop(pushPower, upg.exhaustShot);
      }

      if (carState.flameHoldTimer > 0) {
        carState.flameHoldTimer = Math.max(0, carState.flameHoldTimer - dt);
        const burnPulse = 0.84 + 0.16 * Math.sin(elapsed * 44);
        carState.exhaustFlame = Math.max(carState.exhaustFlame, burnPulse);
      }

      const continuousBoostFlame =
        (touch.boost || upg.exhaustTier >= 2 || upg.exhaustShot) && throttleInput > 0.78 && rpmNorm > 0.72
          ? 0.68 + Math.sin(elapsed * 42) * 0.18
          : 0;
      carState.exhaustFlame = Math.max(
        continuousBoostFlame,
        damp(carState.exhaustFlame, 0, 6.2, dt),
      );
    }
    carState.prevThrottleInput = throttleInput;

    // 10. Sync Visual 3D Car + Independent Front/Rear Rolling Tires + Exhaust Heat/Flames + Smoke/Stone/Grass FX
    const wheelR = activeWheelRadius || 0.36;
    const rearVisualSpeedMs =
      !isFwdOnly && carState.rearWheelSpeedKmh > liveSpeedKmh + 2
        ? (carState.rearWheelSpeedKmh / 3.6) * (activeGear === 'R' ? -1 : 1)
        : carState.speed;
    const isForwardLaunchSpin =
      throttleInput > 0.45 && (carState.slipRatio > 0.20 || absSpeed < 10) && activeGear !== 'P' && activeGear !== 'N';
    const fwdSpinFactor =
      isFwdOnly && isForwardLaunchSpin ? 1.0 + throttleInput * 0.95 : 1.0;

    const frontSpinDelta = clamp(((carState.speed * fwdSpinFactor) * frameDt) / wheelR, -0.65, 0.65);
    const rearSpinDelta = handbrakeInput
      ? 0
      : clamp((rearVisualSpeedMs * frameDt) / wheelR, -0.85, 0.85);
    carState.wheelRollAngle = (carState.wheelRollAngle + frontSpinDelta) % (Math.PI * 200);
    carState.rearWheelRollAngle = (carState.rearWheelRollAngle + rearSpinDelta) % (Math.PI * 200);

    if (activeVehicle) {
      activeVehicle.root.position.set(carState.x, carState.y, carState.z);
      activeVehicle.root.rotation.set(0, carState.yaw, 0);

      const idleVibration = engineRunning ? Math.sin(elapsed * 48) * 0.0018 : 0;
      activeVehicle.applyDynamics({
        steerRad: carState.wheelSteerRad,
        wheelRollAngle: carState.wheelRollAngle,
        rearWheelRollAngle: carState.rearWheelRollAngle,
        chassisPitch: carState.chassisPitch,
        chassisRoll: carState.chassisRoll,
        chassisBounceY: carState.chassisBounceY,
        idleVibration,
        shockOffsets: carState.wheelShocks,
      });

      activeVehicle.setExhaustFx(
        settings.graphics.vfx ? carState.exhaustTemp : 0,
        settings.graphics.vfx ? carState.exhaustFlame : 0,
        elapsed,
        eff.exhaustFlameIntensity,
      );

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

    // Hide skidmarks immediately when toggled off; leave blended rubber tread tracks under slipping/locked tires
    if (settings.graphics.hideSkidmarks) {
      for (let i = 0; i < MAX_SKIDMARKS; i++) {
        skidPool[i].visible = false;
      }
    } else {
      skidSpawnAccum += dt;
      const shouldLeaveSkid =
        (carState.slipRatio > 0.18 && (liveSpeedKmh > 3 || carState.rearWheelSpinSlip > 0.35)) ||
        (!settings.car.abs && brakeDecel > 6.5 && liveSpeedKmh > 12);
      if (shouldLeaveSkid && skidSpawnAccum >= 0.018) {
        skidSpawnAccum = 0;
        const velTrackYaw = Math.atan2(-carState.velX, -carState.velZ);
        const trackYaw = liveSpeedKmh > 4 ? velTrackYaw : carState.yaw;
        const skidWheels = handbrakeInput || driftRwdMode
          ? [2, 3]
          : isFwdOnly
            ? [0, 1]
            : isAllWheel
              ? [0, 1, 2, 3]
              : [2, 3];
        for (const idx of skidWheels) {
          const [wx, wz] = wheelWorldCoords[idx];
          spawnSkidmark(wx, gH[idx], wz, trackYaw);
        }
      }
    }

    // Authentic dense billowing ground tire smoke, grass turf mist, and gravel/stone spray (even when engine is OFF if rolling/sliding!)
    const smokeDisabled = settings.graphics.hideSmoke || !settings.graphics.vfx;
    if (smokeDisabled) {
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = fxPool[i];
        if (p.active) {
          p.active = false;
          p.sprite.visible = false;
        }
      }
    } else {
      smokeSpawnAccum += dt;
      if (smokeSpawnAccum >= 0.022) {
        smokeSpawnAccum = 0;
      const smokeWheels = handbrakeInput || driftRwdMode
        ? [2, 3]
        : isFwdOnly
          ? [0, 1]
          : isAllWheel
            ? [0, 1, 2, 3]
            : [2, 3];
      const tireSmoking =
        groundSurface === 'road' &&
        carState.slipRatio > 0.18 &&
        (liveSpeedKmh > 4 || carState.rearWheelSpinSlip > 0.25);

      if (tireSmoking) {
        const smokeCol = 0xf1f5f9;
        const smokeAmt = clamp(
          Math.max(carState.slipRatio, carState.rearWheelSpinSlip),
          0.22,
          1,
        );
        const fwdDirX = -sinY;
        const fwdDirZ = -cosY;
        const ejectSpeed = 1.4 + carState.rearWheelSpinSlip * 2.4;

        for (const idx of smokeWheels) {
          const [wx, wz] = wheelWorldCoords[idx];
          const sideSign = idx === 0 || idx === 2 ? -1 : 1;
          const rightDirX = cosY * sideSign;
          const rightDirZ = -sinY * sideSign;
          for (let puff = 0; puff < 2; puff++) {
            spawnFxParticle({
              x: wx + (Math.random() - 0.5) * 0.26,
              y: gH[idx] + 0.08 + puff * 0.05,
              z: wz + (Math.random() - 0.5) * 0.26,
              vx:
                -fwdDirX * ejectSpeed * (0.6 + Math.random() * 0.5) +
                rightDirX * (0.5 + Math.random() * 0.8) -
                carState.velX * 0.10,
              vy: 0.42 + Math.random() * 0.55 + smokeAmt * 0.42,
              vz:
                -fwdDirZ * ejectSpeed * (0.6 + Math.random() * 0.5) +
                rightDirZ * (0.5 + Math.random() * 0.8) -
                carState.velZ * 0.10,
              gravity: -0.36,
              color: smokeCol,
              life: 1.08 + Math.random() * 0.48,
              startScale: 0.48 + smokeAmt * 0.22,
              endScale: 3.2 + smokeAmt * 1.15,
              opacity: clamp(smokeAmt * 0.74, 0.18, 0.82),
            });
          }
        }
      }
      if (carState.health < 45) {
        const hoodX = carState.x - sinY * 1.45;
        const hoodZ = carState.z - cosY * 1.45;
        spawnFxParticle({
          x: hoodX + (Math.random() - 0.5) * 0.4,
          y: avgGroundY + 1.05,
          z: hoodZ + (Math.random() - 0.5) * 0.4,
          vx: (Math.random() - 0.5) * 0.6,
          vy: 1.4 + Math.random() * 0.9,
          vz: (Math.random() - 0.5) * 0.6,
          gravity: -0.5,
          color: carState.health <= 0 ? 0x1e293b : 0x64748b,
          life: 0.95,
          startScale: 0.45,
          endScale: 2.3,
          opacity: carState.health <= 0 ? 0.62 : 0.34,
        });
      }
      }
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = fxPool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const t = p.age / p.life;
      p.vy -= p.gravity * dt;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y = Math.max(carState.y + 0.04, p.sprite.position.y + p.vy * dt);
      p.sprite.position.z += p.vz * dt;
      p.vx *= Math.exp(-1.8 * dt);
      p.vz *= Math.exp(-1.8 * dt);
      p.mat.rotation += p.spinVel * dt;
      const scale = p.startScale + (p.endScale - p.startScale) * Math.sqrt(t);
      p.sprite.scale.setScalar(scale);
      const fadeIn = t < 0.14 ? t / 0.14 : 1;
      const fadeOut = (1 - t) * (1 - t);
      p.mat.opacity = p.startOpacity * fadeIn * fadeOut;
    }

    // 11. Drive Multi-Band Real-Recording Car Audio Engine + Real Ground Rolling/Stone/Grass Audio (even when OFF!)
    carAudioEngine.update({
      ignition: carState.engineState,
      rpm: carState.rpm,
      throttle: throttleInput,
      speedKmh: liveSpeedKmh,
      slip: carState.slipRatio,
      garageSoftMode: false,
      inGear: activeGear !== 'P' && activeGear !== 'N',
      sportMode: touch.sportMode,
      surface: groundSurface,
      brake: brakeInput || handbrakeInput,
      dt: safeDt,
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
      camera.position.lerp(_camTargetPos, 1 - Math.exp(-18 * dt));
      camera.lookAt(
        carState.x + fwdX * 22,
        carState.y + 1.0,
        carState.z + fwdZ * 22,
      );
      return;
    }

    const aspect = camera.aspect || 16 / 9;
    const baseDist = getDefaultChaseDistance(aspect, camMode === 1);
    const dynamicDist = clamp(
      (carState.camDist === 7.4 ? baseDist : carState.camDist) + carState.camLagDist,
      3.0,
      16.5,
    );
    const { lookTarget, camPos } = computeChaseCameraFraming({
      carX: carState.x,
      carY: carState.y,
      carZ: carState.z,
      camYaw: carState.camYaw,
      camPitch: carState.camPitch,
      camDist: dynamicDist,
      camMode,
      aspect,
      groundAt: (x, z) => groundAtSafe(x, z),
    });

    // Subtle speed-based FOV kick scaled by CAMERA EFFECTS
    const camFxScale = clamp(getGameSettings().graphics.cameraEffects / 100, 0, 1.2);
    const baseFov = aspect >= 1 ? 58 : 64;
    const speedNorm = clamp(Math.abs(carState.speed) / 72, 0, 1);
    const targetFov =
      baseFov + (speedNorm * 5.2 + clamp(carState.camLagDist * 1.6, -1.2, 1.5)) * camFxScale;
    if (Math.abs(camera.fov - targetFov) > 0.04) {
      camera.fov = damp(camera.fov, targetFov, 6.5, dt);
      camera.updateProjectionMatrix();
    }

    _lookVec.set(lookTarget.x, lookTarget.y, lookTarget.z);
    _camTargetPos.set(camPos.x, camPos.y, camPos.z);
    // Smooth speed-adaptive camera follow (cushioned under heavy braking instead of hooking!)
    camera.position.lerp(_camTargetPos, 1 - Math.exp(-9.5 * dt));
    camera.lookAt(_lookVec);
  };

  const probeBumperDistance = (dirSign: 1 | -1): number => {
    const fwdX = -Math.sin(carState.yaw) * dirSign;
    const fwdZ = -Math.cos(carState.yaw) * dirSign;
    const bumperStart = 2.4;
    for (let d = 0.4; d <= 4.4; d += 0.5) {
      const px = carState.x + fwdX * (bumperStart + d);
      const pz = carState.z + fwdZ * (bumperStart + d);
      const [rx, rz] = resolveCircleSafe(px, pz, 0.72);
      if (Math.hypot(rx - px, rz - pz) > 0.06) {
        return d;
      }
    }
    return 9.9;
  };

  const getParktronicDistances = (): { front: number; rear: number } | null => {
    const settings = getGameSettings();
    if (!settings.car.parktronic || currentMode !== 'play') return null;
    const spdKmh = Math.abs(carState.speed) * 3.6;
    if (spdKmh > 22 && lastGearModeSeen !== 'R') return null;
    const front = probeBumperDistance(1);
    const rear = probeBumperDistance(-1);
    if (lastGearModeSeen === 'R' && rear < 4.2) {
      parktronicAudio.tick(rear);
    } else if (lastGearModeSeen !== 'P' && lastGearModeSeen !== 'N' && front < 3.6 && spdKmh > 1.5) {
      parktronicAudio.tick(front);
    }
    return { front, rear };
  };

  const teleportPlayer = (x: number, z: number, yaw?: number) => {
    const [rx, rz] = resolveCircleSafe(x, z, 2.2, null);
    const ny = typeof yaw === 'number' ? yaw : carState.yaw;
    const sample = sampleWheelGrounds(rx, rz, ny);
    const pose = computeGroundedPose(sample.gH, 0.24);
    const ry = pose.baseY;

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
    carState.chassisPitch = clamp(pose.fwdSlope * 0.92, -0.125, 0.125);
    carState.chassisPitchVel = 0;
    carState.chassisRoll = clamp(-pose.sideSlope * 0.85, -0.125, 0.125);
    carState.chassisRollVel = 0;
    carState.brakePressure = 0;
    carState.lonAccelSmoothed = 0;
    carState.latAccelSmoothed = 0;
    carState.camLagDist = 0;
    carState.camLagDistVel = 0;
    carState.camLatLag = 0;
    carState.rearWheelRollAngle = carState.wheelRollAngle;
    carState.wheelShocks = [...pose.shocks] as [number, number, number, number];
    carState.wheelShockVels = [0, 0, 0, 0];
    carState.slipRatio = 0;
    carState.exhaustTemp = 0;
    carState.exhaustFlame = 0;
    carState.autoGear = 1;

    if (activeVehicle) {
      activeVehicle.root.position.set(rx, ry, rz);
      activeVehicle.root.rotation.set(0, ny, 0);
      activeVehicle.applyDynamics({
        steerRad: 0,
        wheelRollAngle: carState.wheelRollAngle,
        rearWheelRollAngle: carState.rearWheelRollAngle,
        chassisPitch: carState.chassisPitch,
        chassisRoll: carState.chassisRoll,
        chassisBounceY: 0,
        idleVibration: 0,
        shockOffsets: carState.wheelShocks,
      });
      activeVehicle.setExhaustFx(0, 0, 0);
    }
  };

  const resetDriveCamera = (camera: THREE.PerspectiveCamera) => {
    activePointers.clear();
    prevPinchDist = 0;
    const aspect = camera.aspect || 16 / 9;
    carState.camYaw = carState.yaw;
    carState.camPitch = DEFAULT_CHASE_PITCH_RAD;
    carState.camDist = getDefaultChaseDistance(aspect, false);
    carState.camLagDist = 0;
    carState.camLagDistVel = 0;
    carState.camLatLag = 0;
    camera.fov = aspect >= 1 ? 58 : 64;
    camera.updateProjectionMatrix();

    const { lookTarget, camPos } = computeChaseCameraFraming({
      carX: carState.x,
      carY: carState.y,
      carZ: carState.z,
      camYaw: carState.camYaw,
      camPitch: carState.camPitch,
      camDist: carState.camDist,
      camMode: 0,
      aspect,
      groundAt: (x, z) => groundAtSafe(x, z),
    });
    _lookVec.set(lookTarget.x, lookTarget.y, lookTarget.z);
    camera.position.set(camPos.x, camPos.y, camPos.z);
    camera.lookAt(_lookVec);
  };

  const actorsHandle: OpenWorldActorsHandle = {
    root,
    peopleCount: 0,
    update: (dt, elapsed, mode, camera, keys, touch) => {
      currentMode = mode;

      if (activeVehicle) {
        activeVehicle.root.visible = mode !== 'garage';
      }

      if (mode === 'garage') {
        return;
      }

      const settings = getGameSettings();
      actorsHandle.peopleCount = 0;

      if (activeVehicle) {
        const camDistToCar = Math.hypot(
          camera.position.x - carState.x,
          camera.position.z - carState.z,
        );
        activeVehicle.setRenderOptions({
          ambientOcclusion: settings.graphics.ambientOcclusion,
          showFineDetails: camDistToCar <= settings.graphics.carDetailsDistance,
          showHeadlightBeams: camDistToCar <= Math.max(40, settings.graphics.carDetailsDistance),
          allowVfx: settings.graphics.vfx,
        });
      }

      if (mode !== 'play') {
        carAudioEngine.update({
          ignition: carState.engineState,
          rpm: carState.engineState === 'running' ? activeSpec.physics.idleRpm || 780 : 0,
          throttle: 0,
          speedKmh: 0,
          slip: 0,
          garageSoftMode: false,
          dt: Math.min(Math.max(dt, 0.004), 0.05),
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
    setWorldState: (next) => {
      worldState = next;
    },
    setActiveVehicle: mountVehicleSpecTracked,
    unloadVehicle,
    hasActiveVehicle: () => activeVehicle !== null,
    whenVehicleReady: () => currentMountPromise,
    refreshTuning: () => {
      cachedEffSpecs = getEffectiveVehicleSpecs(activeSpec);
      activeVehicle?.applyTuningVisuals(cachedEffSpecs.upgrade);
      syncActiveVehicleAudio(activeSpec, cachedEffSpecs);
    },
    toggleIgnition,
    setIgnitionOff,
    setIgnitionRunningInstant,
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
      y: carState.y,
      z: carState.z,
      yaw: carState.yaw,
    }),
    getTrafficPositions: () => [],
    getParktronicDistances,
    getFocusPoint: () => ({ x: carState.x, z: carState.z }),
    dispose: () => {
      domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      domElement.removeEventListener('wheel', onWheel);
      for (const p of fxPool) {
        p.mat.dispose();
      }
      smokePuffTex.dispose();
      tireSkidTex.dispose();
      skidGeo.dispose();
      skidMat.dispose();
      activeVehicle?.dispose();
      carAudioEngine.dispose();
    },
  };
  return actorsHandle;
}
