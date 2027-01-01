import * as THREE from 'three';
import { carAudioEngine } from './carAudioEngine';
import { computeSynchronizedDriveRpm } from './engineAudioController';
import { glideWallVelocity } from './cityLayoutMath';
import {
  DEFAULT_FINAL_DRIVE,
  DEFAULT_GEAR_RATIOS,
  ENGINE_SOUND_PACKS,
  getEffectiveVehicleSpecs,
  getEngineAggressionTier,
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
import { loadSavedModularConfig, subscribeModularConfig } from './modularCatalog';
import { loadModularBaseBundle } from './modularCharacterLoader';
import { mountModularCharacter, type ModularCharacterHandle } from './modularCharacterRig';
import {
  computeCarObbFromBounds,
  resolveCarVsCarCollision,
  resolveCircleVsCarObb,
} from './knockableRoadProps';
import { resolveGarageCarCollision } from './garageDriverBrain';
import { onlineMultiplayer } from './onlineMultiplayer';
import {
  computeDirtGainPerSec,
  computeFuelDrainPerSec,
  FUEL_FILL_RATE_PCT_PER_SEC,
  FUEL_PRICE_PER_LITER,
  FUEL_TANK_LITERS,
  readCarDirtLevel,
  readCarFuelLevel,
  writeCarDirtLevel,
  writeCarFuelLevel,
} from './gasStationSites';

export type PlayerMode =
  | 'driving'
  | 'on_foot'
  | 'passenger'
  | 'exiting_driver'
  | 'exiting_passenger'
  | 'entering_driver'
  | 'entering_passenger';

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
  bounceMode?: boolean;
  aeroWingDeployed?: boolean;
  roofOpen?: boolean;
  flyMode?: boolean;
  sirenOn?: boolean;
  exhaustValveOpen?: boolean;
  onePedalEv?: boolean;
  vtecBoost?: boolean;
  sprint: boolean;
  jump: boolean;
}

export interface PlayerActorStatus {
  inVehicle: boolean;
  nearVehicle: boolean;
  playerMode: PlayerMode;
  nearDriverDoor: boolean;
  nearPassengerDoor: boolean;
  nearHood: boolean;
  nearTrunk: boolean;
  hoodOpen: boolean;
  bootOpen: boolean;
  vehicleLabel: string;
  vehicleHealth: number;
  engineState: EngineIgnitionState;
  capabilities: VehicleCapabilities;
  speedKmh: number;
  rpm: number;
  redlineRpm: number;
  throttle: number;
  braking: boolean;
  gearLabel: string;
  maxGears: number;
  isFlipped: boolean;
  wheelSteerRad: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  bodyPitch: number;
  bodyRoll: number;
  exhaustFlame: number;
  tireSmoke: number;
  doorsOpen: boolean;
  onFoot: boolean;
  footX: number;
  footY: number;
  footZ: number;
  footYaw: number;
  footSpeed: number;
  hitSeq: number;
  hitSeverity: number;
  fuelLevel: number;
  isRefueling: boolean;
  fuelLitersSession: number;
  fuelCostSession: number;
  fuelNotice: string | null;
  dirtLevel: number;
  isWashing: boolean;
  carWashLocked: boolean;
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
      carYaw?: number;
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
  unflipVehicle: () => void;
  setImpactCallback?: (
    cb: ((hitX: number, hitZ: number, impX: number, impZ: number) => void) | null,
  ) => void;
  enterOrExitVehicle: () => void;
  enterPassengerSeat: () => void;
  setOnFootMove: (x: number, y: number, run: boolean) => void;
  orbitOnFootCamera: (dx: number, dy: number) => void;
  toggleHood: () => void;
  toggleBoot: () => void;
  getFuelPortWorld: (
    outPos: THREE.Vector3,
    outNormal?: THREE.Vector3,
    towardWorld?: THREE.Vector3,
  ) => boolean;
  setFuelCapOpen: (open: boolean) => void;
  setRefuelingActive: (active: boolean) => void;
  buyEmergencyFuel: () => number;
  setCarWashLocked: (locked: boolean, progress01?: number, cleanComplete?: boolean) => void;
  summonCarNearPlayer: () => void;
  teleportPlayer: (x: number, z: number, yaw?: number, preserveSpeedMs?: number) => void;
  resetDriveCamera: (camera: THREE.PerspectiveCamera) => void;
  getPlayerStatus: () => PlayerActorStatus;
  getTrafficPositions: () => readonly TrafficDotInfo[];
  getParktronicDistances: () => { front: number; rear: number } | null;
  getFocusPoint: () => { x: number; z: number };
  dispose: () => void;
}

const computeGearTopSpeedMs = (
  ratio: number,
  finalDrive: number,
  redlineRpm: number,
  tireRadiusM: number,
): number => {
  const wheelRps = redlineRpm / 60 / Math.max(0.25, ratio * finalDrive);
  return wheelRps * 2 * Math.PI * tireRadiusM;
};

const computeWheelCoupledRpm = (
  speedMs: number,
  ratio: number,
  finalDrive: number,
  tireRadiusM: number,
): number => {
  const wheelRpm = (Math.abs(speedMs) / (2 * Math.PI * tireRadiusM)) * 60;
  return wheelRpm * Math.max(0.25, ratio * finalDrive);
};

// Normalized factory torque curves: twin-turbo plateau (S58) vs naturally aspirated i-VTEC (K20A)
const computeTorqueCurveFactor = (
  rpm: number,
  idleRpm: number,
  redlineRpm: number,
  peakTorqueRpm: number,
  isHondaNa: boolean,
): number => {
  const safeIdle = Math.max(500, idleRpm);
  const safeRed = Math.max(safeIdle + 2000, redlineRpm);
  if (isHondaNa) {
    if (rpm <= safeIdle) return 0.60;
    if (rpm < 4500) {
      const t = (rpm - safeIdle) / Math.max(500, 4500 - safeIdle);
      return 0.60 + t * 0.25;
    }
    if (rpm < 5800) {
      const t = (rpm - 4500) / 1300;
      return 0.85 + t * 0.04;
    }
    if (rpm < Math.max(6100, peakTorqueRpm)) {
      const t = (rpm - 5800) / Math.max(200, Math.max(6100, peakTorqueRpm) - 5800);
      return 0.89 + t * 0.11; // i-VTEC cam crossover
    }
    if (rpm <= 8000) return 1.0 - ((rpm - 6100) / 1900) * 0.04;
    const t = clamp((rpm - 8000) / Math.max(200, safeRed - 8000), 0, 1);
    return 0.96 - t * 0.08;
  }
  if (redlineRpm >= 11000 || idleRpm >= 2800) {
    if (rpm <= safeIdle) return 0.65;
    const peak = peakTorqueRpm > safeIdle ? peakTorqueRpm : 9200;
    if (rpm < peak) {
      const t = (rpm - safeIdle) / Math.max(800, peak - safeIdle);
      return 0.65 + Math.pow(t, 0.75) * 0.35;
    }
    const t = clamp((rpm - peak) / Math.max(500, safeRed - peak), 0, 1);
    return 1.0 - t * 0.08;
  }
  // Twin-turbo inline-6 (S58): soft spool below 2750 rpm, broad flat plateau 2750–5730 rpm, gentle taper
  if (rpm <= safeIdle) return 0.56;
  if (rpm < 2750) {
    const t = (rpm - safeIdle) / Math.max(400, 2750 - safeIdle);
    return 0.56 + Math.pow(t, 0.82) * 0.40;
  }
  if (rpm <= 5730) return 0.96 + Math.sin(((rpm - 2750) / 2980) * Math.PI) * 0.04;
  const t = clamp((rpm - 5730) / Math.max(300, safeRed - 5730), 0, 1);
  return 0.96 - t * 0.20;
};

export async function createOpenWorldActors(options: {
  worldState: OpenWorldStateHandle | null;
  maxAnisotropy: number;
  isIOS: boolean;
  isMobile: boolean;
  isSoftwareGl: boolean;
  isSmartTv?: boolean;
  domElement: HTMLElement;
  deferInitialMount?: boolean;
}): Promise<OpenWorldActorsHandle> {
  const { domElement } = options;
  let worldState: OpenWorldStateHandle | null = options.worldState;
  const isSmartTv = Boolean(options.isSmartTv);
  const isLowMemDevice = options.isMobile || options.isIOS || isSmartTv;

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
    carY?: number,
  ): [number, number] => {
    if (worldState) return worldState.resolveCircle(x, z, r, ignore, carY);
    return [x, z];
  };

  const root = new THREE.Group();
  root.name = 'OpenWorldPlayerVehicleController';

  const _audExhaustPos = new THREE.Vector3();
  const _audEnginePos = new THREE.Vector3();
  const _audCenterPos = new THREE.Vector3();
  const _audExhaustDir = new THREE.Vector3();
  const _audCamRight = new THREE.Vector3();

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
    velY: 0,
    velZ: 0,
    yaw: 0,
    yawRate: 0,
    bodyPitch: 0,
    bodyRoll: 0,
    bodyPitchVel: 0,
    bodyRollVel: 0,
    airborne: false,
    airTime: 0,
    flippedTime: 0,
    isFlipped: false,
    wheelGrounded: [true, true, true, true] as [boolean, boolean, boolean, boolean],
    camShake: 0,
    lastGroundSlamAt: -10,
    speed: 0, // signed forward m/s (+ forward, - reverse)
    lateralSpeed: 0, // m/s side slip (+ right, - left)
    rpm: 0,
    gearLabel: 'D',
    prevGearLabel: 'D',
    prevGearNum: 1,
    autoGear: 1,
    lastAutoShiftAt: -10,
    lastAutoUpshiftAt: -10,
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
    exhaustPopSeq: 0,
    atLimiter: false,
    prevLimiterCutOn: false,
    wallReflection01: 0,
    enclosure01: 0,
    chassisPitch: 0,
    chassisPitchVel: 0,
    chassisRoll: 0,
    chassisRollVel: 0,
    chassisBounceY: 0,
    chassisBounceVel: 0,
    wheelShocks: [0, 0, 0, 0] as [number, number, number, number],
    wheelShockVels: [0, 0, 0, 0] as [number, number, number, number],
    lastWheelGrounds: [0, 0, 0, 0] as [number, number, number, number],
    hasPrevWheelGrounds: false,
    slipRatio: 0,
    lastImpactAt: -10,
    hitSeq: 0,
    lastHitSeverity: 0,
    lastWallContactAt: -10,
    lastScrapeSparkAt: -10,
    doorsOpen: false,
    hoodOpen: false,
    bootOpen: false,
    aeroWingDeployed: false,
    roofOpen: false,
    camYaw: 0,
    camPitch: DEFAULT_CHASE_PITCH_RAD,
    camDist: -1,
    camLagDist: 0,
    camLagDistVel: 0,
    camLatLag: 0,
    lastCameraTouchAt: -10,
    fuelLevel: readCarFuelLevel(activeSpec.id),
    isRefueling: false,
    fuelCapHoldTimer: 0,
    fuelLitersSession: 0,
    fuelCostSession: 0,
    fuelNotice: null as string | null,
    fuelNoticeTimer: 0,
    lastFuelPersistAt: -10,
    dirtLevel: readCarDirtLevel(activeSpec.id),
    lastDirtPersistAt: -10,
    lastAppliedDirtVis: -1,
    isWashing: false,
    carWashLocked: false,
  };
  let onWorldImpact: ((hitX: number, hitZ: number, impX: number, impZ: number) => void) | null = null;

  // Procedural multi-lobe billowing tire smoke CanvasTexture (dense ground-hugging CPM drift smoke)
  const createSmokePuffTexture = (): THREE.CanvasTexture => {
    const size = isSmartTv ? 64 : 192;
    const scale = size / 192;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, size, size);
      const lobes = [
        { x: 96 * scale, y: 96 * scale, r: 86 * scale, a: 0.48 },
        { x: 72 * scale, y: 84 * scale, r: 62 * scale, a: 0.38 },
        { x: 118 * scale, y: 86 * scale, r: 60 * scale, a: 0.36 },
        { x: 88 * scale, y: 118 * scale, r: 58 * scale, a: 0.34 },
        { x: 108 * scale, y: 66 * scale, r: 52 * scale, a: 0.30 },
        { x: 64 * scale, y: 112 * scale, r: 46 * scale, a: 0.26 },
        { x: 126 * scale, y: 112 * scale, r: 44 * scale, a: 0.24 },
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
    if (isSmartTv) {
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
    }
    tex.needsUpdate = true;
    return tex;
  };
  const smokePuffTex = createSmokePuffTexture();

  // Soft-feathered dual-tread rubber tire skidmark CanvasTexture (zero blocky black rectangles)
  const createTireSkidTexture = (): THREE.CanvasTexture => {
    const w = isSmartTv ? 32 : 64;
    const h = isSmartTv ? 64 : 128;
    const sx = w / 64;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, w, h);
      const gradV = ctx.createLinearGradient(0, 0, 0, h);
      // Draw white mask so per-surface MeshBasicMaterial colors tint accurately (rubber, mud/grass, sand)
      gradV.addColorStop(0, 'rgba(255, 255, 255, 0)');
      gradV.addColorStop(0.22, 'rgba(255, 255, 255, 0.78)');
      gradV.addColorStop(0.78, 'rgba(255, 255, 255, 0.78)');
      gradV.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = gradV;
      ctx.fillRect(8 * sx, 0, 48 * sx, h);

      // Subtle tire tread rib channels
      ctx.clearRect(20 * sx, 0, 4 * sx, h);
      ctx.clearRect(40 * sx, 0, 4 * sx, h);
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
    if (isSmartTv) {
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
    }
    tex.needsUpdate = true;
    return tex;
  };
  const tireSkidTex = createTireSkidTexture();

  // Pooled soft billboard sprite system for tire drift smoke, gravel/grass kick-up, damage smoke & explosion
  const MAX_PARTICLES = isSmartTv ? 20 : isLowMemDevice ? 80 : 240;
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
    floorY: number;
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
      floorY: 0,
      spinVel: 0,
      startScale: 0.4,
      endScale: 2.2,
      startOpacity: 0.45,
    });
  }

  // Pooled 3D surface-tinted tire track / skidmark ring buffer (road, sidewalk, grass, gravel)
  const MAX_SKIDMARKS = isSmartTv ? 24 : isLowMemDevice ? 100 : 280;
  const skidGeo = new THREE.PlaneGeometry(0.32, 1.05);
  skidGeo.rotateX(-Math.PI * 0.5);
  type TrackSurface = 'road' | 'sidewalk' | 'grass' | 'gravel';
  const makeSkidMat = (color: number, opacity: number) =>
    new THREE.MeshBasicMaterial({
      map: tireSkidTex,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
  const skidMats: Record<TrackSurface, THREE.MeshBasicMaterial> = {
    road: makeSkidMat(0x16181d, 0.58),
    sidewalk: makeSkidMat(0x3b3f46, 0.38),
    grass: makeSkidMat(0x3b331b, 0.48),
    gravel: makeSkidMat(0x8c7656, 0.46),
  };
  const skidPool: THREE.Mesh[] = [];
  for (let i = 0; i < MAX_SKIDMARKS; i++) {
    const m = new THREE.Mesh(skidGeo, skidMats.road);
    m.visible = false;
    m.frustumCulled = false;
    root.add(m);
    skidPool.push(m);
  }
  let skidCursor = 0;
  let skidSpawnAccum = 0;

  const spawnSkidmark = (
    x: number,
    y: number,
    z: number,
    yaw: number,
    surface: TrackSurface = 'road',
  ) => {
    const m = skidPool[skidCursor];
    skidCursor = (skidCursor + 1) % MAX_SKIDMARKS;
    m.material = skidMats[surface];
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
    floorY?: number;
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
    p.floorY = opts.floorY ?? opts.y - 0.12;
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
    carAudioEngine.setProfile(eff.swapSoundProfile, eff.swapAudioClips, {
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
    carAudioEngine.updateSpatialAudio(null);
    currentMountPromise = Promise.resolve();
  };

  const mountVehicleSpec = async (spec: GarageVehicleSpec) => {
    // Save outgoing car's own fuel & dirt before loading the newly selected car
    if (activeSpec.id && activeSpec.id !== spec.id) {
      writeCarFuelLevel(activeSpec.id, carState.fuelLevel);
      writeCarDirtLevel(activeSpec.id, carState.dirtLevel);
    }
    const seq = ++vehicleLoadSeq;
    activeSpec = spec;
    carState.fuelLevel = readCarFuelLevel(spec.id);
    carState.dirtLevel = readCarDirtLevel(spec.id);
    carState.lastAppliedDirtVis = -1;
    carState.isWashing = false;
    carState.carWashLocked = false;
    carState.isRefueling = false;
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
      activeVehicle.setDirtLevel?.(carState.dirtLevel / 100);
      carState.lastAppliedDirtVis = Math.round(carState.dirtLevel);
      cachedEffSpecs = getEffectiveVehicleSpecs(spec);
      activeVehicle.applyTuningVisuals(cachedEffSpecs.upgrade);
      applyVehicleGeometryMetrics(instance);
      const sample = sampleWheelGrounds(carState.x, carState.z, carState.yaw, carState.y);
      const pose = computeGroundedPose(sample.gH, 0.24);
      carState.y = pose.baseY;
      carState.velY = 0;
      const mFrontY = (sample.gH[0] + sample.gH[1]) * 0.5;
      const mRearY = (sample.gH[2] + sample.gH[3]) * 0.5;
      const mLeftY = (sample.gH[0] + sample.gH[2]) * 0.5;
      const mRightY = (sample.gH[1] + sample.gH[3]) * 0.5;
      carState.bodyPitch = Math.atan2(mFrontY - mRearY, Math.max(1.5, activeWheelbase || 2.79));
      carState.bodyRoll = -Math.atan2(mLeftY - mRightY, Math.max(1.0, activeTrackWidth || 1.52));
      carState.bodyPitchVel = 0;
      carState.bodyRollVel = 0;
      carState.airborne = false;
      carState.airTime = 0;
      carState.isFlipped = false;
      carState.flippedTime = 0;
      carState.wheelGrounded = [true, true, true, true];
      carState.chassisPitch = 0;
      carState.chassisRoll = 0;
      carState.wheelShocks = [...pose.shocks] as [number, number, number, number];
      carState.wheelShockVels = [0, 0, 0, 0];
      activeVehicle.root.rotation.order = 'YXZ';
      activeVehicle.root.position.set(carState.x, carState.y, carState.z);
      activeVehicle.root.rotation.set(carState.bodyPitch, carState.yaw, carState.bodyRoll);
      activeVehicle.applyDynamics({
        steerRad: 0,
        wheelRollAngle: carState.wheelRollAngle,
        rearWheelRollAngle: carState.rearWheelRollAngle,
        chassisPitch: 0,
        chassisRoll: 0,
        chassisBounceY: 0,
        idleVibration: 0,
        shockOffsets: carState.wheelShocks,
        wheelGrounded: carState.wheelGrounded,
        airHeightM: 0,
        isFlipped: false,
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
    if (currentMode !== 'play' || e.target !== domElement || playerMode !== 'driving' && playerMode !== 'passenger') {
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
        const baseFallback = domElement.clientHeight > domElement.clientWidth ? 7.4 : 6.4;
        const curDist = carState.camDist > 0 ? carState.camDist : baseFallback;
        carState.camDist = clamp(curDist - delta * 0.022, 3.6, 15.5);
      }
      prevPinchDist = nextDist;
    } else if (activePointers.size === 1) {
      carState.camYaw -= dx * 0.0058;
      carState.camPitch = clamp(carState.camPitch + dy * 0.0044, 0.10, 0.85);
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
    const baseFallback = domElement.clientHeight > domElement.clientWidth ? 7.4 : 6.4;
    const curDist = carState.camDist > 0 ? carState.camDist : baseFallback;
    carState.camDist = clamp(curDist + e.deltaY * 0.006, 3.6, 15.5);
    carState.lastCameraTouchAt = performance.now() * 0.001;
  };

  domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  domElement.addEventListener('wheel', onWheel, { passive: true });

  const _lookVec = new THREE.Vector3();
  const _camTargetPos = new THREE.Vector3();
  const _bodyEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _bodyQuat = new THREE.Quaternion();
  const _invBodyQuat = new THREE.Quaternion();
  const _upVec = new THREE.Vector3();
  const _localUp = new THREE.Vector3();
  const _tmpOff = new THREE.Vector3();
  const _defLocalPt = new THREE.Vector3();
  const _defLocalDir = new THREE.Vector3();
  // 14-point full-body hull envelope (bumper corners/centers, rockers, hood/trunk, roof corners/center)
  // so no part of the car ever sinks into the road or sidewalk while tumbling upside down.
  const _chassisCorners: ReadonlyArray<[number, number, number]> = [
    [-0.88, 0.14, -2.14],
    [0.88, 0.14, -2.14],
    [0.0, 0.14, -2.22],
    [-0.88, 0.14, 2.14],
    [0.88, 0.14, 2.14],
    [0.0, 0.14, 2.22],
    [-0.92, 0.16, 0.0],
    [0.92, 0.16, 0.0],
    [0.0, 0.88, -1.85],
    [0.0, 0.90, 1.85],
    [-0.74, 1.36, -1.16],
    [0.74, 1.36, -1.16],
    [-0.74, 1.36, 1.16],
    [0.74, 1.36, 1.16],
  ];

  const toggleIgnition = () => {
    carAudioEngine.resumeContextSync();
    void carAudioEngine.unlock();
    if (carState.health <= 5 || carState.wrecked) {
      carState.health = 100;
      carState.wrecked = false;
      activeVehicle?.setDamageVisual(0);
    }
    if (carState.engineState === 'off') {
      if (carState.fuelLevel <= 0.1) {
        carState.fuelNotice = 'Tank Empty — pull into a Red Bay or tap Fuel';
        carState.fuelNoticeTimer = 3.0;
      }
      const isEv = Boolean(
        activeSpec.physics.isElectric || activeSpec.physics.engineProfile === 'polestar_4_ev',
      );
      carState.engineState = 'cranking';
      carState.crankTimer = isEv ? 0.14 : 0.36;
      carState.crankWaitSec = 0;
      carState.flareTimer = 0;
      carState.rpm = isEv ? activeSpec.physics.idleRpm || 780 : 220;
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
    if (carState.fuelLevel <= 0.1) {
      carState.engineState = 'off';
      carState.rpm = 0;
      carState.fuelNotice = `${activeSpec.name} is Out of Fuel — switch cars or refuel!`;
      carState.fuelNoticeTimer = 3.2;
      return;
    }
    const baseIdle = activeSpec.physics.idleRpm || 780;
    carState.engineState = 'running';
    carState.crankTimer = 0;
    carState.crankWaitSec = 0;
    carState.flareTimer = 0;
    carState.rpm = Math.max(carState.rpm, baseIdle);
  };

  const unflipVehicle = () => {
    let targetX = carState.x;
    let targetZ = carState.z;
    let targetYaw = carState.yaw;
    if (worldState?.snapToRoad) {
      const roadPose = worldState.snapToRoad(carState.x, carState.z, carState.yaw, 140);
      if (roadPose) {
        targetX = roadPose.x;
        targetZ = roadPose.z;
        targetYaw = roadPose.yaw;
      }
    }
    const gNow = groundAtSafe(targetX, targetZ, Math.max(carState.y, 0) + 2.5);
    carState.x = targetX;
    carState.z = targetZ;
    carState.yaw = targetYaw;
    carState.y = gNow + 0.08;
    carState.velX = 0;
    carState.velZ = 0;
    carState.velY = 0;
    carState.speed = 0;
    carState.lateralSpeed = 0;
    carState.bodyPitch = 0;
    carState.bodyRoll = 0;
    carState.bodyPitchVel = 0;
    carState.bodyRollVel = 0;
    carState.yawRate = 0;
    carState.flippedTime = 0;
    carState.isFlipped = false;
    carState.airborne = false;
    carState.airTime = 0;
    carState.wheelGrounded = [true, true, true, true];
    carState.chassisPitch = 0;
    carState.chassisRoll = 0;
    carState.chassisPitchVel = 0;
    carState.chassisRollVel = 0;
    carState.chassisBounceY = 0;
    carState.chassisBounceVel = 0;
    if (activeVehicle) {
      activeVehicle.root.position.set(carState.x, carState.y, carState.z);
      activeVehicle.root.rotation.set(0, carState.yaw, 0);
    }
  };

  const repairVehicle = () => {
    carState.health = 100;
    carState.wrecked = false;
    activeVehicle?.setDamageVisual(0);
    if (
      carState.isFlipped ||
      Math.abs(carState.bodyPitch) > 0.55 ||
      Math.abs(carState.bodyRoll) > 0.55
    ) {
      unflipVehicle();
    }
  };

  const spawnImpactSparks = (
    hx: number,
    hy: number,
    hz: number,
    nx: number,
    ny: number,
    nz: number,
    severity: number,
    floorY: number,
  ) => {
    if (!getGameSettings().graphics.vfx) return;
    const count = isLowMemDevice
      ? Math.round(5 + severity * 7)
      : Math.round(10 + severity * 14);
    for (let i = 0; i < count; i++) {
      const isSpark = i < count * 0.72;
      const spd = (isSpark ? 3.5 : 1.4) + Math.random() * (isSpark ? 7.5 : 3.2) * (0.5 + severity);
      spawnFxParticle({
        x: hx + (Math.random() - 0.5) * 0.25,
        y: hy + (Math.random() - 0.5) * 0.2,
        z: hz + (Math.random() - 0.5) * 0.25,
        vx: nx * spd * 0.65 + (Math.random() - 0.5) * spd + carState.velX * 0.25,
        vy: Math.abs(ny) * spd * 0.45 + 1.5 + Math.random() * 4.2,
        vz: nz * spd * 0.65 + (Math.random() - 0.5) * spd + carState.velZ * 0.25,
        gravity: isSpark ? 11.5 : 3.6,
        floorY,
        color: isSpark ? (i % 2 === 0 ? 0xfde047 : 0xf97316) : 0x475569,
        life: isSpark ? 0.22 + Math.random() * 0.20 : 0.45 + Math.random() * 0.35,
        startScale: isSpark ? 0.11 + Math.random() * 0.08 : 0.28,
        endScale: isSpark ? 0.04 : 0.95,
        opacity: isSpark ? 0.95 : 0.52,
      });
    }
  };

  const resolveHullCollisions = (elapsed: number): void => {
    // 8-point full-bumper & corner collision envelope matching real car length/width (prevents corner/nose wall clipping)
    const halfLen = clamp((activeWheelbase || 2.79) * 0.72, 1.85, 2.55);
    const halfWidth = clamp((activeTrackWidth || 1.52) * 0.56, 0.84, 1.04);
    const cornerR = 0.44;
    const endR = 0.48;
    const sideR = 0.46;
    const fwdCorner = halfLen - cornerR;
    const latCorner = halfWidth - cornerR;
    const endFwd = halfLen - endR;
    const sideLat = halfWidth - sideR;
    const hullPoints: ReadonlyArray<[number, number, number]> = [
      [endFwd, 0, endR],             // front bumper center
      [-endFwd, 0, endR],            // rear bumper center
      [fwdCorner, -latCorner, cornerR], // front-left corner
      [fwdCorner, latCorner, cornerR],  // front-right corner
      [-fwdCorner, -latCorner, cornerR],// rear-left corner
      [-fwdCorner, latCorner, cornerR], // rear-right corner
      [0, -sideLat, sideR],          // left door mid
      [0, sideLat, sideR],           // right door mid
    ];
    const fwdX = -Math.sin(carState.yaw);
    const fwdZ = -Math.cos(carState.yaw);
    const rightX = Math.cos(carState.yaw);
    const rightZ = -Math.sin(carState.yaw);

    // Check breakable road poles / lamp posts / bollards / hydrants BEFORE solid wall pushout
    if (worldState?.tryKnockPropAt) {
      const carSpd = Math.hypot(carState.velX, carState.velZ);
      if (carSpd >= 2.2) {
        for (let i = 0; i < hullPoints.length; i++) {
          const [fOff, rOff, pRad] = hullPoints[i];
          const px = carState.x + fwdX * fOff + rightX * rOff;
          const pz = carState.z + fwdZ * fOff + rightZ * rOff;
          const knocked = worldState.tryKnockPropAt(
            px,
            pz,
            pRad + 0.04,
            carState.velX,
            carState.velZ,
            carState.y,
          );
          if (knocked) {
            const mass = activeSpec.physics.weightKg || 1700;
            const sev = clamp(((carSpd - 1.8) / 22.0) * (mass / 1700), 0.18, 0.92);
            const isMetal =
              knocked.isMetallic !== undefined
                ? knocked.isMetallic
                : knocked.kind === 'pole' || knocked.kind === 'hydrant' || knocked.kind === 'bollard';
            carState.velX *= 1 - knocked.dragRatio;
            carState.velZ *= 1 - knocked.dragRatio;
            carState.camShake = Math.max(carState.camShake, sev * (isMetal ? 0.36 : 0.14));
            carState.chassisPitchVel -= sev * (isMetal ? 0.45 : 0.16);
            carAudioEngine.triggerPropImpact(knocked.kind, sev, mass);

            // Real-time metallic sparks & body dent ONLY on iron/steel poles & hydrants (never foam/rubber cones)
            if (isMetal) {
              const nx = -carState.velX / (carSpd || 1);
              const nz = -carState.velZ / (carSpd || 1);
              spawnImpactSparks(
                knocked.hitX,
                knocked.hitY,
                knocked.hitZ,
                nx,
                0.42,
                nz,
                Math.max(0.45, sev),
                carState.y - 0.1,
              );
              _bodyEuler.set(carState.bodyPitch, carState.yaw, carState.bodyRoll, 'YXZ');
              _bodyQuat.setFromEuler(_bodyEuler);
              _invBodyQuat.copy(_bodyQuat).invert();
              _defLocalPt
                .set(knocked.hitX - carState.x, knocked.hitY - carState.y, knocked.hitZ - carState.z)
                .applyQuaternion(_invBodyQuat);
              _defLocalDir.set(nx, 0.06, nz).applyQuaternion(_invBodyQuat).normalize();
              activeVehicle?.applyImpactDeformation(_defLocalPt, _defLocalDir, sev * 0.65);
              carState.health = Math.max(0, Math.round(carState.health - sev * 6));
              activeVehicle?.setDamageVisual(1 - carState.health / 100);
            }
          }
        }
      }
    }

    let totalPushX = 0;
    let totalPushZ = 0;
    let maxPush = 0;
    let hitWeightSum = 0;
    let hitSumX = 0;
    let hitSumZ = 0;
    let hitOffsetSum = 0;

    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < hullPoints.length; i++) {
        const [fOff, rOff, pRad] = hullPoints[i];
        const px = carState.x + fwdX * fOff + rightX * rOff;
        const pz = carState.z + fwdZ * fOff + rightZ * rOff;
        const [rx, rz] = resolveCircleSafe(px, pz, pRad, null, carState.y);
        const dx = rx - px;
        const dz = rz - pz;
        const pushLen = Math.hypot(dx, dz);
        if (pushLen > 0.0005) {
          carState.x += dx;
          carState.z += dz;
          totalPushX += dx;
          totalPushZ += dz;
          maxPush = Math.max(maxPush, pushLen);
          const w = pushLen;
          hitWeightSum += w;
          hitSumX += (px - (dx / pushLen) * pRad) * w;
          hitSumZ += (pz - (dz / pushLen) * pRad) * w;
          hitOffsetSum += fOff * w;
        }
      }
    }

    // Solid garage walls, divider pillars & interior iron posts (cpm_garage skips auto GLB wall colliders)
    if (
      carState.x >= -215 &&
      carState.x <= -145 &&
      carState.z >= 182 &&
      carState.z <= 236
    ) {
      const gCol = resolveGarageCarCollision(
        carState.x,
        carState.z,
        carState.yaw,
        halfWidth,
        halfLen,
      );
      if (gCol.hit) {
        const dx = gCol.x - carState.x;
        const dz = gCol.z - carState.z;
        const pushLen = Math.hypot(dx, dz);
        if (pushLen > 0.0005) {
          carState.x = gCol.x;
          carState.z = gCol.z;
          totalPushX += dx;
          totalPushZ += dz;
          maxPush = Math.max(maxPush, pushLen);
          hitWeightSum += pushLen;
          hitSumX += (carState.x - gCol.nx * halfWidth) * pushLen;
          hitSumZ += (carState.z - gCol.nz * halfLen) * pushLen;
        }
      }
    }

    if (maxPush > 0.0004) {
      carState.lastWallContactAt = elapsed;
    }

    if (maxPush > 0.001) {
      const pushMag = Math.hypot(totalPushX, totalPushZ) || 1;
      const nx = totalPushX / pushMag;
      const nz = totalPushZ / pushMag;
      const hitX = hitWeightSum > 0 ? hitSumX / hitWeightSum : carState.x - nx * 1.1;
      const hitZ = hitWeightSum > 0 ? hitSumZ / hitWeightSum : carState.z - nz * 1.1;
      const avgOffset = hitWeightSum > 0 ? hitOffsetSum / hitWeightSum : 0;
      const vn = carState.velX * nx + carState.velZ * nz;
      if (vn < -0.5) {
        const impactSpeed = -vn;
        const mass = activeSpec.physics.weightKg || 1700;
        // Zero inward velocity cleanly on gentle wall-push burnouts; bounce realistically on true crashes
        const cancelVn = impactSpeed <= 1.35 ? impactSpeed : 1.16 * impactSpeed;
        carState.velX += nx * cancelVn;
        carState.velZ += nz * cancelVn;
        if (impactSpeed > 1.35) {
          carState.velX *= 0.86;
          carState.velZ *= 0.86;
        } else {
          carState.velX *= 0.96;
          carState.velZ *= 0.96;
        }

        onWorldImpact?.(hitX, hitZ, -nx * impactSpeed, -nz * impactSpeed);

        // Real-time angular impulse from offset lever arm (allows glancing spinouts & heavy-hit rolls)
        const rightX = Math.cos(carState.yaw);
        const rightZ = -Math.sin(carState.yaw);
        const nFwd = nx * fwdX + nz * fwdZ;
        const nRight = nx * rightX + nz * rightZ;
        const massInv = clamp(1500 / mass, 0.72, 1.35);
        const cross = fwdX * nz - fwdZ * nx;
        carState.yawRate = clamp(
          carState.yawRate + cross * avgOffset * impactSpeed * 0.14 * massInv,
          -6.5,
          6.5,
        );
        // Side hits kick roll; front/rear hits kick pitch & upward launch pop so high-speed wrecks tumble freely
        carState.bodyRollVel = clamp(
          carState.bodyRollVel - nRight * impactSpeed * 0.24 * massInv,
          -8.2,
          8.2,
        );
        carState.bodyPitchVel = clamp(
          carState.bodyPitchVel + nFwd * impactSpeed * 0.16 * massInv,
          -7.4,
          7.4,
        );
        if (impactSpeed > 8.5) {
          carState.velY += clamp((impactSpeed - 8.0) * 0.22 * massInv, 0, 5.2);
        }

        if (impactSpeed > 2.4 && elapsed - carState.lastImpactAt > 0.20) {
          carState.lastImpactAt = elapsed;
          const weightFactor = clamp(mass / 1700, 0.85, 1.3);
          const severity = clamp(((impactSpeed - 2.0) / 22.0) * weightFactor, 0.18, 1.0);
          carState.hitSeq = (carState.hitSeq + 1) % 1_000_000;
          carState.lastHitSeverity = severity;
          carState.health = Math.max(0, Math.round(carState.health - severity * 30));
          carState.camShake = Math.max(carState.camShake, severity * 0.62);
          carAudioEngine.triggerImpact(severity, mass);
          carState.chassisPitchVel -= severity * 0.42;
          carState.chassisBounceVel += severity * 0.36;

          // Real-time local-space vertex denting at the exact wall contact point & inward bend direction
          _bodyEuler.set(carState.bodyPitch, carState.yaw, carState.bodyRoll, 'YXZ');
          _bodyQuat.setFromEuler(_bodyEuler);
          _invBodyQuat.copy(_bodyQuat).invert();
          const hitY = carState.y + 0.62;
          _defLocalPt
            .set(hitX - carState.x, hitY - carState.y, hitZ - carState.z)
            .applyQuaternion(_invBodyQuat);
          _defLocalDir.set(nx, 0.08, nz).applyQuaternion(_invBodyQuat).normalize();
          activeVehicle?.applyImpactDeformation(_defLocalPt, _defLocalDir, severity);

          spawnImpactSparks(hitX, hitY, hitZ, nx, 0.35, nz, severity, carState.y - 0.1);
          activeVehicle?.setDamageVisual(1 - carState.health / 100);
          if (carState.health <= 0 && !carState.wrecked) {
            carState.wrecked = true;
            setIgnitionOff();
            triggerBodyExplosionFx(carState.x, carState.y, carState.z, mass);
          }
        }
      } else {
        [carState.velX, carState.velZ] = glideWallVelocity(carState.velX, carState.velZ, nx, nz);
      }

      // Continuous wall/barrier scrape sparks & grinding sound when brushing walls at speed
      const scrapeSpd = Math.hypot(carState.velX, carState.velZ);
      if (scrapeSpd > 2.2 && elapsed - carState.lastScrapeSparkAt > 0.055) {
        carState.lastScrapeSparkAt = elapsed;
        const scrapeIntensity = clamp((scrapeSpd - 1.8) / 22, 0.2, 1.0);
        spawnImpactSparks(hitX, carState.y + 0.45, hitZ, nx, 0.30, nz, scrapeIntensity * 0.72, carState.y - 0.08);
        carAudioEngine.triggerScrapeSparkSound(scrapeIntensity);
      }
    }

    // Solid car-vs-car collision against nearby online multiplayer vehicles ("never pass skin to skin")
    const remotes = onlineMultiplayer.getRemotePlayersMap();
    if (remotes.size > 0) {
      const nowMs = performance.now();
      const myHalfLen = clamp((activeWheelbase || 2.79) * 0.76, 1.95, 2.70);
      const myHalfWid = clamp((activeTrackWidth || 1.52) * 0.58, 0.88, 1.12);
      for (const rec of remotes.values()) {
        const st = rec.state;
        const ageSec = Math.max(0, Math.min(0.22, (nowMs - rec.receivedAtMs) / 1000));
        const rx = st.x + rec.vx * ageSec;
        const rz = st.z + rec.vz * ageSec;
        const dSq = (carState.x - rx) * (carState.x - rx) + (carState.z - rz) * (carState.z - rz);
        if (dSq > 10 * 10) continue;
        // Skip if cars are on completely different vertical decks (highway overpass vs underpass)
        if (Math.abs(carState.y - st.y) > 2.6) continue;

        const hit = resolveCarVsCarCollision(
          {
            x: carState.x,
            z: carState.z,
            yaw: carState.yaw,
            halfWidth: myHalfWid,
            halfLength: myHalfLen,
          },
          {
            x: rx,
            z: rz,
            yaw: st.yaw,
            halfWidth: 0.98,
            halfLength: 2.28,
          },
        );
        if (!hit) continue;

        carState.x += hit.pushX;
        carState.z += hit.pushZ;

        const relVx = carState.velX - rec.vx;
        const relVz = carState.velZ - rec.vz;
        const vn = relVx * hit.nx + relVz * hit.nz;
        if (vn < -0.35) {
          const impactSpeed = -vn;
          const mass = activeSpec.physics.weightKg || 1700;
          const otherMass = 1450;
          const massRatioHit = clamp((otherMass * 2) / (mass + otherMass), 0.72, 1.42);
          const cancelVn = impactSpeed <= 1.2 ? impactSpeed : 1.26 * impactSpeed * massRatioHit;
          carState.velX += hit.nx * cancelVn;
          carState.velZ += hit.nz * cancelVn;
          if (impactSpeed > 1.2) {
            carState.velX *= 0.86;
            carState.velZ *= 0.86;
          }

          // GTA-style offset momentum flip: fast glancing/corner hits pitch, roll & launch the car
          const offX = hit.hitX - carState.x;
          const offZ = hit.hitZ - carState.z;
          const fLever = offX * fwdX + offZ * fwdZ;
          const rLever = offX * rightX + offZ * rightZ;
          const nFwd = hit.nx * fwdX + hit.nz * fwdZ;
          const nRight = hit.nx * rightX + hit.nz * rightZ;
          const cross = fwdX * hit.nz - fwdZ * hit.nx;
          carState.yawRate = clamp(
            carState.yawRate + cross * fLever * impactSpeed * 0.16 * massRatioHit,
            -7.5,
            7.5,
          );
          carState.bodyRollVel = clamp(
            carState.bodyRollVel - (nRight * 0.28 + Math.sign(rLever) * 0.08) * impactSpeed * massRatioHit,
            -8.5,
            8.5,
          );
          carState.bodyPitchVel = clamp(
            carState.bodyPitchVel + nFwd * impactSpeed * 0.20 * massRatioHit,
            -7.8,
            7.8,
          );
          if (impactSpeed > 7.5) {
            carState.velY += clamp((impactSpeed - 7.0) * 0.28 * massRatioHit, 0, 6.2);
          }

          const severity = clamp((impactSpeed - 1.2) / 18.0, 0.16, 1.0);
          carState.camShake = Math.max(carState.camShake, severity * 0.62);
          carState.chassisBounceVel += severity * 0.28;
          if (impactSpeed > 1.8 && elapsed - carState.lastImpactAt > 0.22) {
            carState.lastImpactAt = elapsed;
            carState.hitSeq = (carState.hitSeq + 1) % 1_000_000;
            carState.lastHitSeverity = severity;
            carAudioEngine.triggerImpact(severity, mass);
            spawnImpactSparks(
              hit.hitX,
              carState.y + 0.62,
              hit.hitZ,
              hit.nx,
              0.38,
              hit.nz,
              Math.max(0.45, severity),
              carState.y - 0.1,
            );
          }
        } else {
          [carState.velX, carState.velZ] = glideWallVelocity(carState.velX, carState.velZ, hit.nx, hit.nz);
        }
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
  let prevGearForCam: GearMode = 'P';

  const updateCarPhysics = (
    dt: number,
    elapsed: number,
    keys: Record<string, boolean>,
    touch: TouchControlInput,
  ) => {
    const settings = getGameSettings();
    const gearChangedForCam = touch.gear !== prevGearForCam;
    if (
      gearChangedForCam &&
      (touch.gear === 'R' || prevGearForCam === 'R') &&
      activePointers.size === 0
    ) {
      carState.lastCameraTouchAt = -10;
    }
    prevGearForCam = touch.gear;
    lastGearModeSeen = touch.gear;
    const phys = activeSpec.physics;
    const eff = cachedEffSpecs;
    const upg = eff.upgrade;
    const mass = phys.weightKg || 1700;
    const maxSteerDegLive = clamp(upg.steeringMaxAngle || phys.maxSteerDeg || 33, 20, 58);
    const maxSteerRad = (maxSteerDegLive * Math.PI) / 180;
    const isElectric = Boolean(
      phys.isElectric || phys.engineProfile === 'polestar_4_ev',
    );
    const liveGears = isElectric
      ? 1
      : clamp(upg.gearCount || phys.gears || 8, 5, 8);
    const factoryFinalDrive = phys.finalDrive || DEFAULT_FINAL_DRIVE;
    const liveFinalDrive = clamp(upg.finalDrive || factoryFinalDrive, 1.8, 6.5);
    const liveTireRadius = clamp(phys.tireRadiusM ?? activeWheelRadius ?? 0.34, 0.25, 0.55);
    const liveRedlineRpm = eff.maxRpm || phys.redlineRpm;
    const livePeakTorqueNm = eff.torqueNm || activeSpec.torqueNm || 400;
    const liveDragCoeff = activeSpec.dragCoeff ?? 0.34;
    const liveFrontalArea = phys.frontalAreaM2 ?? 2.22;
    const isHondaNa =
      activeSpec.id.includes('honda') || phys.engineProfile === 'honda_k20a_i4';
    const hasAggressiveExhaust =
      !isElectric &&
      (upg.exhaustTier >= 1 ||
        upg.exhaustBurble ||
        upg.exhaustShot ||
        upg.ecuStage >= 2 ||
        upg.engineId !== 'stock');
    const getGearRatio = (idx0: number): number => {
      const factoryArr = phys.gearRatios ?? DEFAULT_GEAR_RATIOS;
      const fallback = factoryArr[idx0] ?? DEFAULT_GEAR_RATIOS[idx0] ?? 0.72;
      return clamp(upg.gearRatios[idx0] ?? fallback, 0.35, 6.2);
    };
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

    // 2. Ignition State Machine & Real-Time Fuel Burn / Station Pumping
    if (carState.fuelNoticeTimer > 0) {
      carState.fuelNoticeTimer = Math.max(0, carState.fuelNoticeTimer - dt);
      if (carState.fuelNoticeTimer <= 0) carState.fuelNotice = null;
    }
    if (carState.engineState === 'cranking') {
      carState.crankTimer -= dt;
      carState.rpm = damp(carState.rpm, isElectric ? phys.idleRpm : 228, isElectric ? 18 : 16, dt);
      if (carState.crankTimer <= 0) {
        if (carState.fuelLevel <= 0.1) {
          carState.engineState = 'off';
          carState.rpm = 0;
          carState.fuelNotice = 'Out of Fuel — tap Fuel icon or coast into a Red Gas Bay';
          carState.fuelNoticeTimer = 3.2;
        } else {
          carState.engineState = 'running';
          carState.flareTimer = 0;
        }
      }
    } else if (carState.engineState === 'running' && carState.flareTimer > 0) {
      carState.flareTimer = Math.max(0, carState.flareTimer - dt);
    }

    const engineRunningNow = carState.engineState === 'running' && carState.fuelLevel > 0;
    const keyThrottleRaw = keys['KeyW'] || keys['ArrowUp'] ? 1 : 0;
    const throttleForFuel = engineRunningNow
      ? clamp(Math.max(touch.throttle, Math.max(0, touch.moveY), keyThrottleRaw, gp.throttle), 0, 1)
      : 0;

    if (carState.isRefueling) {
      if (Math.abs(carState.speed) * 3.6 > 8 || carState.fuelLevel >= 100) {
        carState.fuelLevel = Math.min(100, carState.fuelLevel);
        carState.isRefueling = false;
        carState.fuelCapHoldTimer = 1.6;
        writeCarFuelLevel(activeSpec.id, carState.fuelLevel);
        if (carState.fuelLevel >= 99.9) {
          carState.fuelNotice = `Full Tank (${Math.round(FUEL_TANK_LITERS)}L · $${carState.fuelCostSession})`;
          carState.fuelNoticeTimer = 2.8;
        }
      } else {
        const prevPct = carState.fuelLevel;
        carState.fuelLevel = Math.min(100, prevPct + FUEL_FILL_RATE_PCT_PER_SEC * dt);
        const gainedPct = carState.fuelLevel - prevPct;
        carState.fuelLitersSession += (gainedPct / 100) * FUEL_TANK_LITERS;
        carState.fuelCostSession = Math.round(carState.fuelLitersSession * FUEL_PRICE_PER_LITER);
        carState.fuelCapHoldTimer = 1.8;
        if (carState.fuelLevel >= 100) {
          carState.isRefueling = false;
          writeCarFuelLevel(activeSpec.id, 100);
          carState.fuelNotice = `Tank Full! ${carState.fuelLitersSession.toFixed(1)}L · $${carState.fuelCostSession}`;
          carState.fuelNoticeTimer = 2.8;
        }
      }
    } else if (engineRunningNow) {
      const burnPerSec = computeFuelDrainPerSec({
        engineRunning: true,
        isElectric,
        throttle: throttleForFuel,
        speedMs: carState.speed,
        boost: touch.boost,
      });
      carState.fuelLevel = Math.max(0, carState.fuelLevel - burnPerSec * dt);
      if (carState.fuelLevel <= 0) {
        carState.fuelLevel = 0;
        carState.engineState = 'off';
        carState.rpm = 0;
        writeCarFuelLevel(activeSpec.id, 0);
        carState.fuelNotice = 'Out of Fuel — switch cars in Garage or tap Fuel icon';
        carState.fuelNoticeTimer = 3.5;
      } else if (elapsed - carState.lastFuelPersistAt >= 3.0) {
        carState.lastFuelPersistAt = elapsed;
        writeCarFuelLevel(activeSpec.id, carState.fuelLevel);
      }
    }

    // Keep the player's chosen permanent body color untouched across all cities (no automatic mud/dirt repaint)
    if (carState.dirtLevel !== 0) {
      carState.dirtLevel = 0;
      carState.lastAppliedDirtVis = 0;
      activeVehicle?.setDirtLevel?.(0);
    }

    if (carState.fuelCapHoldTimer > 0 && !carState.isRefueling) {
      carState.fuelCapHoldTimer = Math.max(0, carState.fuelCapHoldTimer - dt);
    }

    const engineRunning =
      carState.engineState === 'running' && carState.fuelLevel > 0 && !carState.carWashLocked;
    const keyThrottle = keys['KeyW'] || keys['ArrowUp'] ? 1 : 0;
    const keyBrake = Boolean(keys['KeyS'] || keys['ArrowDown']);
    const throttleInput = engineRunning
      ? clamp(Math.max(touch.throttle, Math.max(0, touch.moveY), keyThrottle, gp.throttle), 0, 1)
      : 0;
    const brakeInput = carState.carWashLocked
      ? true
      : touch.brake || touch.moveY < -0.15 || keyBrake || gp.brake > 0.12;
    if (carState.carWashLocked) {
      carState.speed = 0;
    }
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
      (touch.sportMode ? 1.04 : 1.0) *
      (touch.boost ? 1.14 : 1.0);
    const topReverseSpeedMs = 19.0;
    const rpmNormLive = clamp(
      (carState.rpm - phys.idleRpm) / Math.max(1200, liveRedlineRpm - phys.idleRpm),
      0,
      1,
    );

    let activeGearNum = 1;
    let targetGearLabel = activeGear === 'M' ? String(touch.manualGear) : activeGear;
    if (isElectric && (activeGear === 'D' || activeGear === 'M')) {
      carState.autoGear = 1;
      activeGearNum = 1;
      targetGearLabel = 'D';
    } else if (activeGear === 'M') {
      activeGearNum = clamp(touch.manualGear, 1, liveGears);
      targetGearLabel = String(activeGearNum);
      if (engineRunning && activeGearNum !== carState.prevGearNum) {
        if (activeGearNum > carState.prevGearNum) {
          carState.gearEngageDipTimer = 0.22;
          carState.rearWheelSpeedKmh = speedKmh;
          carAudioEngine.triggerUpshiftBreath(68);
          if (throttleInput > 0.28 && rpmNormLive > 0.38) {
            carState.chassisPitchVel -= 0.14;
            if (
              hasAggressiveExhaust ||
              touch.boost ||
              phys.engineProfile === 'bmw_m2_cs_s58_i6' ||
              phys.engineProfile === 'bmw_m2_competition_s55_i6' ||
              phys.engineProfile === 'bmw_x6_m_competition_s63_v8' ||
              phys.engineProfile === 'dodge_hellcat_v8'
            ) {
              carState.exhaustPopSeq = (carState.exhaustPopSeq + 1) % 1_000_000;
              carAudioEngine.triggerShiftPop(
                clamp(0.45 + throttleInput * 0.34, 0.45, 0.85),
                upg.exhaustShot,
                false,
                'upshift',
              );
            }
          }
        } else if (activeGearNum < carState.prevGearNum && speedKmh > 14 && rpmNormLive > 0.28) {
          if (
            hasAggressiveExhaust ||
            touch.boost ||
            phys.engineProfile === 'bmw_m2_cs_s58_i6' ||
            phys.engineProfile === 'bmw_m2_competition_s55_i6' ||
            phys.engineProfile === 'bmw_x6_m_competition_s63_v8' ||
            phys.engineProfile === 'dodge_hellcat_v8'
          ) {
            carState.exhaustPopSeq = (carState.exhaustPopSeq + 1) % 1_000_000;
            carAudioEngine.triggerShiftPop(
              clamp(0.68 + rpmNormLive * 0.30, 0.68, 1.0),
              upg.exhaustShot || rpmNormLive > 0.45,
              false,
              'downshift',
            );
          }
        }
        carState.prevGearNum = activeGearNum;
      }
    } else if (activeGear === 'D') {
      const shiftCooldown = clamp((eff.shiftTimeSec || upg.shiftTimeSec || 0.16) * 2.4, 0.36, 0.62);
      const shiftUpRpm =
        phys.idleRpm +
        (liveRedlineRpm - phys.idleRpm) *
          clamp(0.38 + throttleInput * 0.50 + (touch.sportMode ? 0.05 : 0), 0.38, 0.91);
      const shiftDownRpm =
        phys.idleRpm +
        (liveRedlineRpm - phys.idleRpm) *
          clamp(0.14 + throttleInput * 0.16 + (touch.sportMode ? 0.04 : 0), 0.14, 0.34);
      let g = clamp(carState.autoGear, 1, liveGears);
      if (elapsed - carState.lastAutoShiftAt > shiftCooldown && !carState.airborne) {
        const curWheelRpm = computeWheelCoupledRpm(
          Math.max(0, carState.speed),
          getGearRatio(g - 1),
          liveFinalDrive,
          liveTireRadius,
        );
        // Upshift strictly off real wheel speed (never wheelspin/launch-flare spikes) so gears never bounce back
        if (g < liveGears && curWheelRpm >= shiftUpRpm && throttleInput > 0.06) {
          g++;
          carState.lastAutoUpshiftAt = elapsed;
        } else if (g > 1) {
          const lowerGearRpm = computeWheelCoupledRpm(
            Math.max(0, carState.speed),
            getGearRatio(g - 2),
            liveFinalDrive,
            liveTireRadius,
          );
          const isCoastingOffGas = throttleInput <= 0.05 && !brakeInput;
          const coastDownThreshold = isCoastingOffGas
            ? phys.idleRpm + (liveRedlineRpm - phys.idleRpm) * 0.28
            : shiftDownRpm;
          const coastLowerGearCap = isCoastingOffGas
            ? phys.idleRpm + (liveRedlineRpm - phys.idleRpm) * 0.42
            : shiftUpRpm * 0.78;
          const upshiftHoldElapsed = elapsed - carState.lastAutoUpshiftAt;
          const allowDownshift = isCoastingOffGas
            ? upshiftHoldElapsed >= 0.75 && lowerGearRpm < liveRedlineRpm * 0.80
            : brakeInput || upshiftHoldElapsed >= 0.75;
          if (
            curWheelRpm < coastDownThreshold &&
            lowerGearRpm < coastLowerGearCap &&
            lowerGearRpm < liveRedlineRpm * 0.84 &&
            allowDownshift
          ) {
            g--;
          }
        }
        if (g !== carState.autoGear) {
          carState.lastAutoShiftAt = elapsed;
        }
      }
      carState.autoGear = g;
      activeGearNum = g;
      targetGearLabel = `D${g}`;
      if (engineRunning && g !== carState.prevGearNum) {
        if (g > carState.prevGearNum) {
          carState.gearEngageDipTimer = 0.22;
          carState.rearWheelSpeedKmh = speedKmh;
          carAudioEngine.triggerUpshiftBreath(68);
          if (throttleInput > 0.34 && rpmNormLive > 0.45) {
            carState.chassisPitchVel -= 0.12;
            if (
              hasAggressiveExhaust ||
              touch.boost ||
              phys.engineProfile === 'bmw_m2_cs_s58_i6' ||
              phys.engineProfile === 'bmw_m2_competition_s55_i6' ||
              phys.engineProfile === 'bmw_x6_m_competition_s63_v8' ||
              phys.engineProfile === 'dodge_hellcat_v8'
            ) {
              carState.exhaustPopSeq = (carState.exhaustPopSeq + 1) % 1_000_000;
              carAudioEngine.triggerShiftPop(
                clamp(0.44 + throttleInput * 0.34, 0.44, 0.84),
                upg.exhaustShot,
                false,
                'upshift',
              );
            }
          }
        } else if (g < carState.prevGearNum && speedKmh > 14 && rpmNormLive > 0.28) {
          if (
            hasAggressiveExhaust ||
            touch.boost ||
            phys.engineProfile === 'bmw_m2_cs_s58_i6' ||
            phys.engineProfile === 'bmw_m2_competition_s55_i6' ||
            phys.engineProfile === 'bmw_x6_m_competition_s63_v8' ||
            phys.engineProfile === 'dodge_hellcat_v8'
          ) {
            carState.exhaustPopSeq = (carState.exhaustPopSeq + 1) % 1_000_000;
            carAudioEngine.triggerShiftPop(
              clamp(0.68 + rpmNormLive * 0.30, 0.68, 1.0),
              upg.exhaustShot || rpmNormLive > 0.45,
              false,
              'downshift',
            );
          }
        }
        carState.prevGearNum = g;
      }
    } else {
      carState.autoGear = 1;
    }

    // 4. Real Torque-Curve & Gear-Ratio Longitudinal Drive + Progressive Hydraulic Braking
    const sportMul = touch.sportMode ? 1.06 : 1.0;
    const boostMul = touch.boost ? 1.28 : 1.0;
    const lowRangeMul = touch.driveTrain === '4L' ? 1.55 : 1.0;
    const ratioIdx = clamp(activeGearNum - 1, 0, liveGears - 1);
    const activeRatio = getGearRatio(ratioIdx);
    const gearRatio = activeRatio * (liveFinalDrive / DEFAULT_FINAL_DRIVE);
    const evSpeedFrac = clamp(speedKmh / Math.max(120, eff.topSpeedKmh || 200), 0, 1);
    const torqueFactor = isElectric
      ? evSpeedFrac < 0.52
        ? 1.0
        : Math.max(0.46, 1.0 - (evSpeedFrac - 0.52) * 1.1)
      : computeTorqueCurveFactor(
          Math.max(carState.rpm, phys.idleRpm + throttleInput * 1400),
          phys.idleRpm,
          liveRedlineRpm,
          phys.peakTorqueRpm ?? (isHondaNa ? 6100 : 4250),
          isHondaNa,
        );
    const drivetrainEff = isElectric ? 0.94 : isHondaNa ? 0.90 : 0.88;
    const rawWheelForceN =
      (livePeakTorqueNm * torqueFactor * activeRatio * liveFinalDrive * drivetrainEff * sportMul * boostMul * lowRangeMul) /
      liveTireRadius;
    const isOffroadTyreEarly = upg.tyreCompound === 'OFFROAD';
    const tyreGripEarly =
      upg.tyreCompound === 'SEMI-SLICK'
        ? 1.14
        : upg.tyreCompound === 'SPORT'
          ? 1.03
          : isOffroadTyreEarly
            ? 0.94
            : 0.92;
    const frontStaticFrac = clamp(upg.cogLongitudinal || phys.weightDistributionFront || 0.52, 0.35, 0.68);
    const isAwdEarly =
      !settings.car.driftMode &&
      (settings.car.drivetrain === 'AWD' || touch.driveTrain === '4L' || touch.driveTrain === '4H');
    const isFwdEarly = !settings.car.driftMode && !isAwdEarly && settings.car.drivetrain === 'FWD';
    const driveAxleFrac = isAwdEarly
      ? 1.0
      : isFwdEarly
        ? clamp(frontStaticFrac - 0.08, 0.38, 0.60)
        : clamp(1 - frontStaticFrac + 0.14, 0.50, 0.68);
    const tractionLimitAccel =
      (isAwdEarly ? 1.48 : isFwdEarly ? 1.28 : 1.38) *
      9.82 *
      driveAxleFrac *
      tyreGripEarly *
      (touch.boost ? 1.12 : 1.0);
    const rawAccel = rawWheelForceN / mass;
    const torqueSurplusRatio = rawAccel / Math.max(4.5, tractionLimitAccel);
    const effectiveSurplusMul =
      torqueSurplusRatio > 1.0
        ? 1.0 + Math.min(1.75, (torqueSurplusRatio - 1.0) * 0.68)
        : torqueSurplusRatio;
    const baseMaxAccel =
      torqueSurplusRatio > 1.0 ? tractionLimitAccel * effectiveSurplusMul : rawAccel;

    const massBrakeFactor = clamp(Math.sqrt(1700 / mass), 0.80, 1.18);
    const brakeUpgradeMul = clamp((eff.brakeForce || upg.brakeForce || 1400) / 1400, 0.72, 1.80);
    const maxFootBrakeDecel = 9.8 * massBrakeFactor * brakeUpgradeMul;
    const isOpposingShift =
      ((activeGear === 'D' || activeGear === 'M') && carState.speed < -0.35) ||
      (activeGear === 'R' && carState.speed > 0.35);
    const clutchEngage = isOpposingShift
      ? clamp(0.92 + absSpeed * 0.08, 0.92, 1.18)
      : clamp(0.64 + absSpeed / 2.2, 0.64, 1.0);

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
        const reversePullMul = isOpposingShift ? 1.28 : 0.88;
        driveAccel = -baseMaxAccel * reversePullMul * clutchEngage * throttleInput * (1 - revFrac * 0.85);
      } else {
        coastingFree = true;
      }
    } else {
      // D or M forward gears
      const gearTopMs = computeGearTopSpeedMs(
        activeRatio,
        liveFinalDrive,
        liveRedlineRpm,
        liveTireRadius,
      );
      const effectiveTopMs = isElectric
        ? topForwardSpeedMs
        : activeGear === 'M'
          ? gearTopMs
          : Math.min(topForwardSpeedMs, gearTopMs);

      let limiterCutActiveNow = false;
      if (carState.brakePressure > 0.02) {
        carState.cruiseTargetSpeed = 0;
        brakeDecel = maxFootBrakeDecel * carState.brakePressure;
      } else if (throttleInput > 0.02 && clutchDriveScale > 0.04) {
        const overSpeed = Math.max(0, carState.speed) - effectiveTopMs;
        const speedCutoff =
          overSpeed > 0 ? Math.max(0.22, 1 - overSpeed / 3.4) : 1.0;
        const forwardPullMul = isOpposingShift ? 1.24 : 1.0;
        driveAccel =
          baseMaxAccel * forwardPullMul * clutchEngage * clutchDriveScale * throttleInput * speedCutoff;

        // Realistic rev-limiter fuel-cut pulses & genuine speed/chassis jerking in Manual (inc. M1) / top gear
        if (
          !isElectric &&
          engineRunning &&
          (activeGear === 'M' || (activeGear === 'D' && activeGearNum >= liveGears)) &&
          carState.atLimiter &&
          throttleInput > 0.80
        ) {
          const engineTierDrive = getEngineAggressionTier(upg.engineId);
          const isHellcatLimDrive = phys.engineProfile === 'dodge_hellcat_v8';
          const limHzDrive = (isHellcatLimDrive ? 9.8 : 9.2) + engineTierDrive * 1.1;
          limiterCutActiveNow = ((elapsed * limHzDrive) % 1) < 0.36;
          if (limiterCutActiveNow && !carState.prevLimiterCutOn) {
            carState.chassisPitchVel -= (isHellcatLimDrive ? 0.26 : 0.20) + engineTierDrive * 0.03;
            if (isHellcatLimDrive) {
              carState.chassisRollVel += (elapsed % 0.36 < 0.18 ? 1 : -1) * 0.12;
            }
          } else if (!limiterCutActiveNow && carState.prevLimiterCutOn) {
            carState.chassisPitchVel += (isHellcatLimDrive ? 0.18 : 0.14) + engineTierDrive * 0.02;
          }
          if (limiterCutActiveNow) {
            driveAccel = 0;
            // Real ignition/fuel-cut engine braking pulse so speedometer & speed physically jerk at redline
            brakeDecel = Math.max(
              brakeDecel,
              (isHellcatLimDrive ? 2.8 : 2.2) + engineTierDrive * 0.24,
            );
          } else if (overSpeed > 2.4) {
            driveAccel = 0;
          }
        }

        if (touch.cruiseControl) {
          carState.cruiseTargetSpeed = Math.max(0, carState.speed);
        }
      } else if (touch.cruiseControl && carState.speed > 3.0) {
        if (carState.cruiseTargetSpeed < 3.0) {
          carState.cruiseTargetSpeed = carState.speed;
        }
        const err = carState.cruiseTargetSpeed - carState.speed;
        if (err > 0.15) {
          driveAccel = clamp(err * 1.4, 0, baseMaxAccel * 0.55);
        } else {
          coastingFree = true;
        }
      } else {
        carState.cruiseTargetSpeed = 0;
        coastingFree = true;
      }
      carState.prevLimiterCutOn = limiterCutActiveNow;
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

    const standstillHold =
      !carState.airborne &&
      !carState.isFlipped &&
      Math.abs(carState.y - avgGroundY) < 0.08 &&
      Math.abs(carState.bodyPitch) < 0.35 &&
      Math.abs(carState.bodyRoll) < 0.35 &&
      Math.abs(carState.velY) < 0.15 &&
      Math.abs(carState.bodyPitchVel) < 0.15 &&
      Math.abs(carState.bodyRollVel) < 0.15 &&
      shouldHoldVehicleStandstill({
        engineState: carState.engineState,
        gear: activeGear,
        throttle: throttleInput,
        brake: brakeInput,
        handbrake: handbrakeInput,
        horizSpeedMs: horizSpeedNow,
        yawRateRadS: carState.yawRate,
        slopeTan,
      });

    // 6. 240Hz (120Hz mobile) Deterministic 4-Wheel Bicycle + Real Ground Surface Physics + Drivetrain
    let groundSurface = surfaceAtSafe(carState.x, carState.z, carState.y);
    const frameDt = clamp(dt, 0.001, 0.045);
    const SUBSTEPS = isLowMemDevice ? 2 : 4;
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

    const gearTorqueSpin = clamp(gearRatio / 1.85, 0.48, 1.45);
    const inForwardOrRevGear = activeGear === 'D' || activeGear === 'M' || activeGear === 'R';
    const steerMagInput = Math.abs(rawSteerInput);
    const lateralSlideNow = Math.abs(carState.lateralSpeed) > 1.25 && absSpeed > 2.2;
    const cornerPowerSlide = steerMagInput > 0.20 && throttleInput > 0.42 && absSpeed > 2.6;
    const pushingAgainstWall =
      elapsed - carState.lastWallContactAt < 0.16 &&
      absSpeed < 2.2 &&
      throttleInput > 0.14 &&
      !brakeInput &&
      !handbrakeInput;
    const torqueSlipPotential = clamp(0.84 + (torqueSurplusRatio - 0.75) * 0.56, 0.65, 1.52);
    const isRwdOnly = !isFwdOnly && !isAllWheel;
    const tcsActive = settings.car.tcs && !driftRwdMode;
    const powerLaunchSpin =
      absSpeed < (tcsActive ? 5.0 : isRwdOnly || driftRwdMode ? 12.0 : 9.0) &&
      throttleInput > (tcsActive ? 0.55 : isRwdOnly || driftRwdMode ? 0.36 : 0.48) &&
      (isRwdOnly || driftRwdMode || torqueSurplusRatio > 0.96 || !settings.car.tcs) &&
      !brakeInput &&
      !handbrakeInput;
    const rawWheelSpinTarget =
      engineRunning &&
      inForwardOrRevGear &&
      throttleInput > 0.14 &&
      clutchDriveScale > 0.15 &&
      !handbrakeInput &&
      !brakeInput &&
      carState.gearEngageDipTimer <= 0
        ? pushingAgainstWall
          ? clamp(throttleInput * 0.72 * torqueSlipPotential, 0.32, 0.84)
          : isOpposingShift
            ? clamp(throttleInput * 0.76 * torqueSlipPotential, 0.36, 0.86)
            : driftRwdMode
              ? lateralSlideNow || cornerPowerSlide
                ? clamp(throttleInput * (0.58 + 0.30 * gearTorqueSpin), 0, 0.88)
                : powerLaunchSpin
                  ? clamp((1 - absSpeed / 12.0) * 0.58 * torqueSlipPotential, 0, 0.72)
                  : 0
              : isRwdOnly
                ? lateralSlideNow || (cornerPowerSlide && throttleInput > 0.55 && !tcsActive)
                  ? clamp(throttleInput * 0.68 * gearTorqueSpin * torqueSlipPotential, 0, 0.82)
                  : powerLaunchSpin
                    ? clamp(
                        (1 - absSpeed / (tcsActive ? 5.0 : 11.5)) *
                          throttleInput *
                          (tcsActive ? 0.18 : 0.56) *
                          torqueSlipPotential,
                        0,
                        tcsActive ? 0.18 : 0.68,
                      )
                    : 0
                : isFwdOnly
                  ? powerLaunchSpin
                    ? clamp((1 - absSpeed / (tcsActive ? 4.5 : 8.5)) * throttleInput * (tcsActive ? 0.15 : 0.46) * torqueSlipPotential, 0, tcsActive ? 0.16 : 0.58)
                    : cornerPowerSlide && !settings.car.tcs
                      ? clamp(throttleInput * 0.38, 0, 0.50)
                      : 0
                  : powerLaunchSpin && !settings.car.tcs && torqueSurplusRatio > 1.05
                    ? clamp((1 - absSpeed / 8.0) * throttleInput * 0.42 * torqueSlipPotential, 0, 0.56)
                    : lateralSlideNow && throttleInput > 0.5 && !tcsActive
                      ? clamp(throttleInput * 0.46, 0, 0.60)
                      : 0
        : 0;
    carState.rearWheelSpinSlip = damp(
      carState.rearWheelSpinSlip,
      rawWheelSpinTarget,
      rawWheelSpinTarget > carState.rearWheelSpinSlip ? 12.0 : 8.5,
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

    const frontStiffScale = clamp(upg.suspensionStiffnessFront / 40000, 0.45, 2.0);
    const rearStiffScale = clamp(upg.suspensionStiffnessRear / 40000, 0.45, 2.0);
    const stiffnessScale = clamp(avgSuspStiffness / 40000, 0.45, 2.0);
    const travelMax = clamp((upg.suspensionTravelFront + upg.suspensionTravelRear) * 0.5, 0.10, 0.38);
    const safeDt = clamp(dt, 0.001, 0.033);
    const prevGroundedCount =
      (carState.wheelGrounded[0] ? 1 : 0) +
      (carState.wheelGrounded[1] ? 1 : 0) +
      (carState.wheelGrounded[2] ? 1 : 0) +
      (carState.wheelGrounded[3] ? 1 : 0);
    const wheelLocalCoords: ReadonlyArray<[number, number, number]> = [
      [-halfTrack, 0, -halfWB],
      [halfTrack, 0, -halfWB],
      [-halfTrack, 0, halfWB],
      [halfTrack, 0, halfWB],
    ];
    const massRatio = clamp(mass / 1650, 0.62, 1.85);
    const Ipitch = ((activeWheelbase * activeWheelbase + 1.44) / 10) * massRatio;
    const Iroll = ((activeTrackWidth * activeTrackWidth + 1.44) / 10) * massRatio;
    const Iyaw = ((activeWheelbase * activeWheelbase + activeTrackWidth * activeTrackWidth) / 10) * massRatio;
    const cgY = clamp(eff.cgHeightM ?? upg.cogHeight ?? 0.52, 0.32, 0.78);
    const wheelStaticLoadN = mass * 9.82 * 0.25;
    const effSag = clamp(wheelStaticLoadN / Math.max(18000, avgSuspStiffness), 0.042, 0.115);
    const kWheel = (10.8 * 0.25) / effSag;
    // Critically damped shocks (~0.88-0.96 ratio) so the car stays heavy & planted with zero pogo bounce
    const cWheel = (1.38 + 0.14 * Math.sqrt(massRatio)) * Math.sqrt(kWheel);
    const maxCompress = clamp(travelMax * 0.82, 0.085, 0.22);
    const maxDroop = clamp(travelMax * 0.72, 0.075, 0.18);

    if (standstillHold) {
      carState.velX = 0;
      carState.velY = 0;
      carState.velZ = 0;
      carState.yawRate = 0;
      carState.speed = 0;
      carState.lateralSpeed = 0;
      carState.bodyPitchVel = 0;
      carState.bodyRollVel = 0;
      carState.y = avgGroundY;
      const frontY = (gH[0] + gH[1]) * 0.5;
      const rearY = (gH[2] + gH[3]) * 0.5;
      const leftY = (gH[0] + gH[2]) * 0.5;
      const rightY = (gH[1] + gH[3]) * 0.5;
      carState.bodyPitch = damp(
        carState.bodyPitch,
        Math.atan2(frontY - rearY, Math.max(1.5, activeWheelbase)),
        14,
        safeDt,
      );
      carState.bodyRoll = damp(
        carState.bodyRoll,
        -Math.atan2(leftY - rightY, Math.max(1.0, activeTrackWidth)),
        14,
        safeDt,
      );
      carState.airborne = false;
      carState.airTime = 0;
      carState.isFlipped = false;
      carState.flippedTime = 0;
      carState.wheelGrounded = [true, true, true, true];
    } else {
      const tractionFrac = prevGroundedCount / 4;
      const canDriveOnWheels = prevGroundedCount > 0 && !carState.isFlipped;

      for (let s = 0; s < SUBSTEPS; s++) {
        if (canDriveOnWheels) {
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
            driveAccel: driveAccel * tractionFrac,
            brakeDecel: brakeDecel * tractionFrac,
            coastingFree,
            engineRunning,
            activeGear,
            fwdSlope: clamp(Math.sin(carState.bodyPitch), -0.65, 0.65),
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
            frontWeightFrac: frontStaticFrac,
            frontCamberDeg: upg.camberFront,
            rearCamberDeg: upg.camberRear,
            frontOffsetM: upg.offsetFront,
            rearOffsetM: upg.offsetRear,
            suspStiffnessAvg: avgSuspStiffness,
            tyreGripMul,
            isOffroadTyre,
            surface: groundSurface,
            dragCoeff: liveDragCoeff,
            frontalAreaM2: liveFrontalArea,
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
        } else {
          // Ballistic horizontal integration while airborne or sliding on side/roof
          carState.x += carState.velX * subDt;
          carState.z += carState.velZ * subDt;
          carState.yaw += carState.yawRate * subDt;
          const dragDecay = Math.exp((-0.075 / Math.sqrt(massRatio)) * subDt);
          carState.velX *= dragDecay;
          carState.velZ *= dragDecay;
          carState.yawRate *= Math.exp((-0.22 / Math.sqrt(massRatio)) * subDt);
        }

        // Heavy realistic gravity (10.8 m/s²) so airborne flips fall with real GTA weight
        carState.velY -= 10.8 * subDt;
        carState.y += carState.velY * subDt;

        _bodyEuler.set(carState.bodyPitch, carState.yaw, carState.bodyRoll, 'YXZ');
        _bodyQuat.setFromEuler(_bodyEuler);
        _invBodyQuat.copy(_bodyQuat).invert();
        _upVec.set(0, 1, 0).applyQuaternion(_bodyQuat);
        _localUp.set(0, 1, 0).applyQuaternion(_invBodyQuat);
        const uprightness = _upVec.y;

        let vertAcc = 0;
        let pitchAcc = 0;
        let rollAcc = 0;
        let subGrounded = 0;
        let maxBumpPen = 0;

        const resampleWheelGrounds = true;

        for (let i = 0; i < 4; i++) {
          const [lx, ly, lz] = wheelLocalCoords[i];
          _tmpOff.set(lx, ly, lz).applyQuaternion(_bodyQuat);
          const wx = carState.x + _tmpOff.x;
          const wz = carState.z + _tmpOff.z;
          const wg = resampleWheelGrounds
            ? groundAtSafe(wx, wz, carState.y)
            : gH[i];
          gH[i] = wg;
          wheelWorldCoords[i][0] = wx;
          wheelWorldCoords[i][1] = wz;

          if (uprightness > 0.35) {
            const wheelRestY = carState.y + _tmpOff.y;
            const pen = wg - wheelRestY;
            if (pen >= -effSag) {
              subGrounded++;
              carState.wheelGrounded[i] = true;
              const vPtY =
                carState.velY +
                (-lz * _localUp.y - (ly - cgY) * _localUp.z) * carState.bodyPitchVel +
                (lx * _localUp.y - (ly - cgY) * _localUp.x) * carState.bodyRollVel;
              const effPen = Math.min(pen, maxCompress * 1.45);
              const springF = Math.max(0, (effPen + effSag) * kWheel - vPtY * cWheel);
              vertAcc += springF;
              // Torque = r x (localUp * springF)
              pitchAcc += ((ly - cgY) * _localUp.z - lz * _localUp.y) * (springF / Ipitch);
              rollAcc += (lx * _localUp.y - (ly - cgY) * _localUp.x) * (springF / Iroll);
              if (pen > maxCompress) {
                maxBumpPen = Math.max(maxBumpPen, pen - maxCompress);
              }
            } else {
              carState.wheelGrounded[i] = false;
            }
          } else {
            carState.wheelGrounded[i] = false;
          }
        }

        carState.velY += vertAcc * subDt;
        carState.bodyPitchVel += pitchAcc * subDt;
        carState.bodyRollVel += rollAcc * subDt;

        // Hard wheel bumpstop prevents sinking into sharp curbs, ramps, or landings
        if (maxBumpPen > 0) {
          carState.y += maxBumpPen;
          if (carState.velY < 0) {
            const slamSpeed = -carState.velY;
            carState.velY = slamSpeed * clamp(0.08 / Math.sqrt(massRatio), 0.04, 0.11);
            if (slamSpeed > 2.2 && elapsed - carState.lastGroundSlamAt > 0.16) {
              carAudioEngine.triggerSuspensionThud(clamp(slamSpeed / 7.5, 0.28, 1.0));
            }
            if (slamSpeed > 2.8 && elapsed - carState.lastGroundSlamAt > 0.22) {
              carState.lastGroundSlamAt = elapsed;
              const sev = clamp(((slamSpeed - 2.4) / 10.5) * Math.sqrt(massRatio), 0.24, 1.0);
              carState.camShake = Math.max(carState.camShake, sev * 1.15);
              carState.chassisBounceVel -= sev * 0.62;
              spawnImpactSparks(carState.x, carState.y + 0.12, carState.z, 0, 1, 0, sev * 0.88, carState.y - 0.08);
              carAudioEngine.triggerScrapeSparkSound(sev * 0.85);
              if (slamSpeed > 6.5) {
                carAudioEngine.triggerImpact(sev * 0.85, mass);
              }
              if (slamSpeed > 10.5) {
                carState.health = Math.max(0, Math.round(carState.health - sev * 18));
                _defLocalPt.set(0, 0.25, -1.6);
                _defLocalDir.set(0, 1, 0);
                activeVehicle?.applyImpactDeformation(_defLocalPt, _defLocalDir, sev * 0.7);
                activeVehicle?.setDamageVisual(1 - carState.health / 100);
              }
            }
          }
        }

        // Substep hard floor safety clamp prevents sinking underground on sharp steps
        const centerFloorY = groundAtSafe(carState.x, carState.z, carState.y);
        const floorClampY = uprightness > 0.35 ? centerFloorY : centerFloorY - 0.12;
        if (carState.y < floorClampY) {
          carState.y = floorClampY;
          if (carState.velY < 0) carState.velY = 0;
        }

        // 8-point lower-bumper & roof rigid-body ground contact (skip when upright & cleanly suspended)
        let maxCornerPen = 0;
        let cornerHits = 0;
        let deepestIdx = -1;
        let sumCx = 0;
        let sumCy = 0;
        let sumCz = 0;
        const avgG = (gH[0] + gH[1] + gH[2] + gH[3]) * 0.25;
        const needsCornerProbes =
          uprightness < 0.78 ||
          carState.airborne ||
          carState.isFlipped ||
          Math.abs(carState.velY) > 1.5 ||
          carState.y < avgG - 0.14;
        if (needsCornerProbes) {
          for (let c = 0; c < _chassisCorners.length; c++) {
            const [clx, cly, clz] = _chassisCorners[c];
            _tmpOff.set(clx, cly, clz).applyQuaternion(_bodyQuat);
            const wx = carState.x + _tmpOff.x;
            const wy = carState.y + _tmpOff.y;
            const wz = carState.z + _tmpOff.z;
            const cg = groundAtSafe(wx, wz, carState.y);
            const pen = cg - wy;
            if (pen > 0) {
              cornerHits++;
              sumCx += clx;
              sumCy += cly;
              sumCz += clz;
              if (pen > maxCornerPen) {
                maxCornerPen = pen;
                deepestIdx = c;
              }
            }
          }
        }
        if (cornerHits > 0 && deepestIdx >= 0) {
          carState.y += maxCornerPen;
          const rx = sumCx / cornerHits;
          const ry = sumCy / cornerHits - cgY;
          const rz = sumCz / cornerHits;
          const vCornerY =
            carState.velY +
            (ry * _localUp.z - rz * _localUp.y) * carState.bodyPitchVel +
            (rx * _localUp.y - ry * _localUp.x) * carState.bodyRollVel;
          const vDown = -vCornerY;
          if (vDown > 0.12) {
            const restitution = vDown > 2.0 ? 0.18 : 0.0;
            const tx = ry * _localUp.z - rz * _localUp.y;
            const ty = rz * _localUp.x - rx * _localUp.z;
            const tz = rx * _localUp.y - ry * _localUp.x;
            const effMassInv = 1 + (tx * tx) / Ipitch + (ty * ty) / Iyaw + (tz * tz) / Iroll;
            const impulse = ((1 + restitution) * vDown) / effMassInv;
            carState.velY += impulse;
            carState.bodyPitchVel += (tx * impulse) / Ipitch;
            carState.bodyRollVel += (tz * impulse) / Iroll;
            carState.yawRate += (ty * impulse) / Iyaw;

            if (vDown > 2.6 && elapsed - carState.lastGroundSlamAt > 0.22) {
              carState.lastGroundSlamAt = elapsed;
              const sev = clamp((vDown - 2.0) / 13.0, 0.24, 1.0);
              carState.health = Math.max(0, Math.round(carState.health - sev * 26));
              carState.camShake = Math.max(carState.camShake, sev * 1.35);
              carAudioEngine.triggerImpact(sev, mass);
              const [dlx, dly, dlz] = _chassisCorners[deepestIdx];
              _defLocalPt.set(dlx, dly, dlz);
              _defLocalDir.copy(_localUp).normalize();
              activeVehicle?.applyImpactDeformation(_defLocalPt, _defLocalDir, sev * 0.85);
              _tmpOff.set(dlx, dly, dlz).applyQuaternion(_bodyQuat);
              spawnImpactSparks(
                carState.x + _tmpOff.x,
                carState.y + _tmpOff.y,
                carState.z + _tmpOff.z,
                0,
                1,
                0,
                sev,
                carState.y + _tmpOff.y - 0.1,
              );
              activeVehicle?.setDamageVisual(1 - carState.health / 100);
              if (carState.health <= 0 && !carState.wrecked) {
                carState.wrecked = true;
                setIgnitionOff();
                triggerBodyExplosionFx(carState.x, carState.y, carState.z, mass);
              }
            }
          }
          // Real gravity tipping torque around ground contact so nose-down/tail-down cars always
          // fall naturally onto their side/roof instead of balancing vertically in mid-air (IMG_6652)
          if (uprightness < 0.86) {
            const gravPitchTorque = (ry * _localUp.z - rz * _localUp.y) * (-10.8);
            const gravRollTorque = (rx * _localUp.y - ry * _localUp.x) * (-10.8);
            carState.bodyPitchVel += (gravPitchTorque / Ipitch) * subDt;
            carState.bodyRollVel += (gravRollTorque / Iroll) * subDt;
            // Break unstable dead-vertical nose-stand balance cleanly
            if (Math.abs(uprightness) < 0.30 && Math.abs(carState.bodyPitchVel) < 0.55) {
              const tipSign = carState.bodyPitch >= 0 ? 1 : -1;
              carState.bodyPitchVel += tipSign * 2.2 * subDt;
            }
            if (Math.abs(uprightness) < 0.30 && Math.abs(carState.bodyRollVel) < 0.45 && Math.abs(carState.bodyRoll) > 0.12) {
              carState.bodyRollVel += Math.sign(carState.bodyRoll) * 1.8 * subDt;
            }
          }

          // Body/roof scraping friction on ground contact (looser angular damping while tipping!)
          const scrapeDecay = Math.exp(-3.4 * subDt);
          carState.velX *= scrapeDecay;
          carState.velZ *= scrapeDecay;
          const tipAngDamp = uprightness < 0.45 ? 1.15 : 3.2;
          carState.bodyPitchVel *= Math.exp(-tipAngDamp * subDt);
          carState.bodyRollVel *= Math.exp(-tipAngDamp * subDt);
          carState.yawRate *= Math.exp(-2.8 * subDt);
        }

        // Light angular air damping when airborne; real lateral rollover torque & tipping on sharp G-loads / ledges
        if (subGrounded === 0 && cornerHits === 0) {
          const airAng = Math.exp(-0.18 * subDt);
          carState.bodyPitchVel *= airAng;
          carState.bodyRollVel *= airAng;
        } else if (subGrounded > 0) {
          const rollLimitAccel = 9.82 * (halfTrack / Math.max(0.28, cgY)) * 1.06;
          const excessLatAccel = Math.abs(stepLatAccel) - rollLimitAccel;
          if (excessLatAccel > 0) {
            const tripBoost = maxBumpPen > 0.02 ? 1.85 : 1.0;
            const rollTorque =
              Math.sign(stepLatAccel) *
              clamp((excessLatAccel * cgY * tripBoost) / Math.max(0.35, Iroll), 0, 8.5);
            carState.bodyRollVel += rollTorque * subDt;
          }
          // Less damping when fewer than 4 wheels touch so the car naturally tips and falls off ledges
          const angDecay = subGrounded < 4 ? Math.exp(-0.24 * subDt) : Math.exp(-0.62 * subDt);
          carState.bodyPitchVel *= angDecay;
          carState.bodyRollVel *= angDecay;
        }

        carState.bodyPitchVel = clamp(carState.bodyPitchVel, -8.5, 8.5);
        carState.bodyRollVel = clamp(carState.bodyRollVel, -8.5, 8.5);
        carState.bodyPitch = angleDelta(0, carState.bodyPitch + carState.bodyPitchVel * subDt);
        carState.bodyRoll = angleDelta(0, carState.bodyRoll + carState.bodyRollVel * subDt);
        carState.velY = clamp(carState.velY, -55, 40);
        // Sweep 8-point vehicle hull collision inside every physics substep to prevent high-speed tunneling
        resolveHullCollisions(elapsed);
      }

      // Final orientation & surface check
      _bodyEuler.set(carState.bodyPitch, carState.yaw, carState.bodyRoll, 'YXZ');
      _bodyQuat.setFromEuler(_bodyEuler);
      _upVec.set(0, 1, 0).applyQuaternion(_bodyQuat);
      cosY = Math.cos(carState.yaw);
      sinY = Math.sin(carState.yaw);
      let groundedCount = 0;
      for (let i = 0; i < 4; i++) {
        if (carState.wheelGrounded[i]) groundedCount++;
      }
      avgGroundY = (gH[0] + gH[1] + gH[2] + gH[3]) * 0.25;
      fwdSlope = clamp(Math.sin(carState.bodyPitch), -0.65, 0.65);
      sideSlope = clamp(-Math.sin(carState.bodyRoll), -0.65, 0.65);
      groundSurface = surfaceAtSafe(carState.x, carState.z, carState.y);

      carState.airborne = groundedCount === 0;
      carState.airTime = carState.airborne ? carState.airTime + frameDt : 0;
      carState.isFlipped = _upVec.y < 0.25;
      // Do NOT auto-unflip: car tumbles & rests freely until player taps the Road Reset button next to minimap!
      carState.flippedTime = carState.isFlipped ? carState.flippedTime + frameDt : 0;

      carState.speed = carState.velX * -sinY + carState.velZ * -cosY;
      carState.lateralSpeed = carState.velX * cosY + carState.velZ * -sinY;
    }

    carState.lonAccelSmoothed = damp(carState.lonAccelSmoothed, stepLonAccel, 12, dt);
    carState.latAccelSmoothed = damp(carState.latAccelSmoothed, stepLatAccel, 12, dt);

    const surfaceMultiplier = groundSurface === 'grass' || groundSurface === 'gravel' ? 1.25 : 1.0;
    const driftSlipFromLat =
      !carState.airborne && absSpeed > 2.8
        ? clamp((Math.abs(carState.lateralSpeed) - 0.95) / 6.2, 0, 1)
        : 0;
    carState.slipRatio = damp(
      carState.slipRatio,
      carState.airborne || carState.isFlipped
        ? 0
        : clamp(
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

    // 7. Real-life Squat/Dive/Roll Chassis Offset (soft front drag springs allow natural launch lift; stiff track springs stay planted)
    const suspSoftness = clamp(mass / 1650, 0.85, 1.35) / Math.pow(stiffnessScale, 0.55);
    const pitchStiffMix =
      carState.lonAccelSmoothed >= 0
        ? frontStiffScale * 0.58 + rearStiffScale * 0.42
        : frontStiffScale * 0.68 + rearStiffScale * 0.32;
    const pitchSoftness = clamp(mass / 1650, 0.85, 1.35) / Math.pow(pitchStiffMix, 0.62);
    const cogHeightNorm = clamp(((upg.cogHeight ?? 0.42) - 0.15) / 0.7, 0, 1);
    const cogHeightPitchMul = 0.75 + cogHeightNorm * 0.85;
    const cogRearBias = clamp((0.52 - frontStaticFrac) / 0.22, -0.8, 1.0);
    const cogPitchMul = cogHeightPitchMul * (1 + Math.max(0, cogRearBias) * 0.55);
    const localDynamicsActive = !carState.airborne && !carState.isFlipped;
    // Kick visible suspension impulses when wheels step sharply over curbs / speed bumps
    if (localDynamicsActive && carState.hasPrevWheelGrounds && horizSpeedNow > 1.8) {
      let maxStep = 0;
      for (let i = 0; i < 4; i++) {
        const deltaG = gH[i] - carState.lastWheelGrounds[i];
        const absDelta = Math.abs(deltaG);
        if (absDelta > 0.032 && absDelta < 0.65) {
          const isFront = i < 2;
          const isLeft = i === 0 || i === 2;
          const kick = clamp(deltaG * 1.15, -0.22, 0.22);
          carState.chassisBounceVel += kick * 0.38;
          carState.chassisPitchVel += (isFront ? 1 : -1) * kick * 0.32;
          carState.chassisRollVel += (isLeft ? -1 : 1) * kick * 0.28;
          if (absDelta > maxStep) maxStep = absDelta;
        }
      }
      if (maxStep > 0.055) {
        carAudioEngine.triggerSuspensionThud(clamp(maxStep / 0.22, 0.25, 0.92));
        if (maxStep > 0.11 && horizSpeedNow > 7.5 && elapsed - carState.lastScrapeSparkAt > 0.09) {
          carState.lastScrapeSparkAt = elapsed;
          spawnImpactSparks(carState.x, carState.y + 0.10, carState.z, 0, 1, 0, 0.58, carState.y - 0.06);
          carAudioEngine.triggerScrapeSparkSound(0.55);
        }
      }
    }
    for (let i = 0; i < 4; i++) {
      carState.lastWheelGrounds[i] = gH[i];
    }
    carState.hasPrevWheelGrounds = true;

    const roughnessScale =
      localDynamicsActive && (groundSurface === 'gravel' || groundSurface === 'grass')
        ? (groundSurface === 'gravel' ? 0.012 : 0.009) * clamp(horizSpeedNow / 14, 0, 1)
        : 0;
    const bounceActive = Boolean(
      touch.bounceMode && activeVehicle?.capabilities?.hasBounceSuspension && !carState.isFlipped,
    );
    const bounceWave = bounceActive ? Math.sin(elapsed * 3.1) : 0;
    const bouncePitchWave = bounceActive ? bounceWave : 0;
    const bounceRollWave = bounceActive ? Math.sin(elapsed * 1.55) : 0;

    // Extra rear-squat nose lift when RWD back tires hook up aggressively under launch
    const rwdLaunchSquat =
      localDynamicsActive && isRwdOnly && throttleInput > 0.28 && absSpeed < 18
        ? throttleInput * clamp(torqueSurplusRatio, 0.4, 1.2) * 0.014
        : 0;
    const targetLocalPitch = localDynamicsActive
      ? clamp(
          carState.lonAccelSmoothed * 0.0032 * pitchSoftness * cogPitchMul +
            rwdLaunchSquat +
            (bounceActive ? bouncePitchWave * 0.004 : 0),
          bounceActive ? -0.048 : -0.044,
          bounceActive ? 0.056 : 0.052,
        )
      : 0;
    const targetLocalRoll = localDynamicsActive
      ? clamp(
          carState.latAccelSmoothed * 0.0036 * suspSoftness * cogHeightPitchMul +
            (bounceActive ? bounceRollWave * 0.004 : 0),
          bounceActive ? -0.044 : -0.042,
          bounceActive ? 0.044 : 0.042,
        )
      : 0;
    // Classic heavy V8 engine torque twist/rock when stabbing throttle (both in P/N and hard launch!)
    const throttleJumpNow = Math.max(0, throttleInput - carState.prevThrottleInput);
    const isHeavyV8 =
      phys.engineProfile === 'american_v8_muscle' ||
      phys.engineProfile === 'dodge_hellcat_v8' ||
      upg.engineId !== 'stock';
    const powerRockScale = clamp((eff.horsepower || 500) / 700, 0.55, 1.85);
    if (!isElectric && engineRunning && throttleJumpNow > 0.14) {
      carState.chassisRollVel +=
        (isHeavyV8 ? 0.58 : 0.24) * throttleJumpNow * powerRockScale;
      carState.chassisPitchVel +=
        (isHeavyV8 ? 0.34 : 0.14) * throttleJumpNow * powerRockScale;
    }
    const pitchK = bounceActive ? 105 : 112 * stiffnessScale;
    const pitchD = bounceActive ? 13.0 : 19.2 * Math.sqrt(stiffnessScale);
    carState.chassisPitchVel +=
      ((targetLocalPitch - carState.chassisPitch) * pitchK - carState.chassisPitchVel * pitchD) *
      safeDt;
    carState.chassisPitch = clamp(
      carState.chassisPitch + carState.chassisPitchVel * safeDt,
      bounceActive ? -0.058 : -0.056,
      bounceActive ? 0.068 : 0.068,
    );
    const rollK = bounceActive ? 105 : 116 * stiffnessScale;
    const rollD = bounceActive ? 13.0 : 19.6 * Math.sqrt(stiffnessScale);
    carState.chassisRollVel +=
      ((targetLocalRoll - carState.chassisRoll) * rollK - carState.chassisRollVel * rollD) *
      safeDt;
    carState.chassisRoll = clamp(
      carState.chassisRoll + carState.chassisRollVel * safeDt,
      bounceActive ? -0.056 : -0.056,
      bounceActive ? 0.056 : 0.056,
    );

    const targetBounce = localDynamicsActive
      ? bounceActive
        ? 0.052 + bounceWave * 0.052
        : clamp(
            (-Math.abs(carState.lonAccelSmoothed) * 0.00075) / stiffnessScale +
              (roughnessScale > 0 ? Math.sin(elapsed * 22) * roughnessScale * 0.25 : 0),
            -0.022,
            0.022,
          )
      : 0;
    carState.chassisBounceVel +=
      ((targetBounce - carState.chassisBounceY) * (bounceActive ? 84 : 108 * stiffnessScale) -
        carState.chassisBounceVel * (bounceActive ? 10.8 : 19.4 * Math.sqrt(stiffnessScale))) *
      safeDt;
    carState.chassisBounceY = clamp(
      carState.chassisBounceY + carState.chassisBounceVel * safeDt,
      bounceActive ? -0.022 : -0.052,
      bounceActive ? 0.13 : 0.062,
    );

    // Auto-detected Flying / Hover mode (ONLY when the car actually has flying wings/rotors)
    if (touch.flyMode && activeVehicle?.capabilities?.hasFlyingWings) {
      const targetHoverY = avgGroundY + 3.2 + (throttleInput > 0.2 ? 1.8 : 0);
      const liftErr = targetHoverY - carState.y;
      carState.velY += clamp(liftErr * 4.5, -6, 12) * safeDt;
      carState.velY *= Math.exp(-2.8 * safeDt);
      carState.y = Math.max(avgGroundY, carState.y + carState.velY * safeDt);
      carState.airborne = carState.y > avgGroundY + 0.18;
      if (throttleInput > 0.05) {
        const fwdX = -Math.sin(carState.yaw);
        const fwdZ = -Math.cos(carState.yaw);
        carState.velX += fwdX * throttleInput * 14 * safeDt;
        carState.velZ += fwdZ * throttleInput * 14 * safeDt;
      }
    }

    // One-Pedal EV regen deceleration when lifting throttle on EVs
    if (
      touch.onePedalEv &&
      isElectric &&
      !carState.airborne &&
      throttleInput < 0.04 &&
      !brakeInput &&
      Math.abs(carState.speed) > 0.35
    ) {
      const regenDrag = Math.exp(-1.9 * safeDt);
      carState.velX *= regenDrag;
      carState.velZ *= regenDrag;
      carState.speed *= regenDrag;
    }

    // Per-wheel independent shock offsets (kisses ground when grounded; droops when airborne)
    _bodyEuler.set(carState.bodyPitch, carState.yaw, carState.bodyRoll, 'YXZ');
    _bodyQuat.setFromEuler(_bodyEuler);
    for (let i = 0; i < 4; i++) {
      const [lx, ly, lz] = wheelLocalCoords[i];
      _tmpOff.set(lx, ly, lz).applyQuaternion(_bodyQuat);
      const wheelRestY = carState.y + _tmpOff.y;
      const wheelBump =
        roughnessScale > 0 && carState.wheelGrounded[i]
          ? Math.sin(carState.wheelRollAngle * 3.4 + i * 2.09) * roughnessScale
          : 0;
      // Keep tires firmly planted on the ground/sand while the chassis body dances on its shocks above them
      const targetShock = carState.wheelGrounded[i]
        ? clamp(gH[i] - wheelRestY + wheelBump, -maxDroop, maxCompress)
        : -maxDroop;
      carState.wheelShocks[i] = damp(carState.wheelShocks[i], targetShock, 22, safeDt);
      carState.wheelShockVels[i] = 0;
    }

    // 8. Tight CPM Chase Camera Follow + Auto Front-Looking Reverse (R) View
    const nowSec = performance.now() * 0.001;
    const isReversingGear = touch.gear === 'R';
    const recentlyTouched =
      activePointers.size > 0 || nowSec - carState.lastCameraTouchAt < 2.8;
    if (!recentlyTouched) {
      if (isReversingGear) {
        // In Reverse (R), smoothly place the camera at the front looking back toward where you're reversing
        const revFollowYaw = carState.yaw + Math.PI;
        carState.camYaw += angleDelta(carState.camYaw, revFollowYaw) * (1 - Math.exp(-5.5 * dt));
        carState.camPitch = damp(carState.camPitch, DEFAULT_CHASE_PITCH_RAD + 0.03, 3.2, dt);
      } else if (Math.abs(carState.speed) > 0.5) {
        const velYaw = Math.atan2(-carState.velX, -carState.velZ);
        const driftCamBlend = clamp(0.32 + carState.slipRatio * 0.36, 0.32, 0.68);
        const followYaw =
          carState.speed > 1.0
            ? carState.yaw + angleDelta(carState.yaw, velYaw) * driftCamBlend
            : carState.yaw;
        carState.camYaw += angleDelta(carState.camYaw, followYaw) * (1 - Math.exp(-5.2 * dt));
        carState.camPitch = damp(carState.camPitch, DEFAULT_CHASE_PITCH_RAD, 2.5, dt);
      } else {
        carState.camYaw += angleDelta(carState.camYaw, carState.yaw) * (1 - Math.exp(-2.8 * dt));
      }
    }
    const camFxScale = clamp(settings.graphics.cameraEffects / 100, 0, 1.2);
    // Keep longitudinal acceleration kick small & tightly bounded so the car NEVER pulls far away from camera
    const targetCamLag = clamp(carState.lonAccelSmoothed * 0.018 * camFxScale, -0.22, 0.32);
    const camLagForce = (targetCamLag - carState.camLagDist) * 26.0 - carState.camLagDistVel * 10.5;
    carState.camLagDistVel += camLagForce * safeDt;
    carState.camLagDist = clamp(carState.camLagDist + carState.camLagDistVel * safeDt, -0.25, 0.35);
    carState.camLatLag = damp(
      carState.camLatLag,
      clamp(carState.lateralSpeed * 0.02 * camFxScale, -0.3, 0.3),
      6.0,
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
      carState.recentThrottlePeak = Math.max(0, carState.recentThrottlePeak - dt * 1.45);
    }

    if (carState.engineState === 'off') {
      carState.rpm = damp(carState.rpm, 0, 8, dt);
      carState.gearLabel = targetGearLabel;
      carState.exhaustTemp = Math.max(0, carState.exhaustTemp - (0.04 + liveSpeedKmh * 0.0005) * dt);
      carState.exhaustFlame = damp(carState.exhaustFlame, 0, 18, dt);
      carState.flameHoldTimer = 0;
      carState.atLimiter = false;
      carState.rearWheelSpeedKmh = damp(carState.rearWheelSpeedKmh, liveSpeedKmh, 8, dt);
      carAudioEngine.setTelemetrySyncState({
        activeCarId: activeSpec.id,
        targetRpm: 0,
        coupledWheelRpm: 0,
        rearWheelSpeedKmh: carState.rearWheelSpeedKmh,
        gearLabel: carState.gearLabel,
        activeGearNum,
        flameLevel: carState.exhaustFlame,
      });
    } else if (carState.engineState === 'running') {
      const engineTierNow = getEngineAggressionTier(upg.engineId);
      const isHellcatProfDrive = phys.engineProfile === 'dodge_hellcat_v8';
      const isBmwBannerDrive =
        phys.engineProfile === 'bmw_m2_competition_s55_i6' ||
        phys.engineProfile === 'bmw_x6_m_competition_s63_v8';
      const limiterDip = isBmwBannerDrive
        ? -195 - engineTierNow * 38
        : isHellcatProfDrive
          ? -215 - engineTierNow * 42
          : -185 - engineTierNow * 45;
      const torquePowerFactor = clamp((livePeakTorqueNm / Math.max(950, mass)) / 0.34, 0.72, 1.35);

      const syncRes = computeSynchronizedDriveRpm({
        gearMode: activeGear,
        activeGearNum,
        liveGears,
        currentRpm: carState.rpm,
        speedMs: Math.abs(carState.speed),
        rearWheelSpeedKmh: carState.rearWheelSpeedKmh,
        throttle: throttleInput,
        brake: brakeInput || handbrakeInput,
        clutchDisengaged,
        idleRpm: phys.idleRpm,
        redlineRpm: liveRedlineRpm,
        activeRatio,
        finalDrive: liveFinalDrive,
        tireRadiusM: liveTireRadius,
        rearWheelSpinSlip: carState.rearWheelSpinSlip,
        torquePowerFactor,
        gearEngageDipTimer: carState.gearEngageDipTimer,
        airborne: carState.airborne,
        driftMode: driftRwdMode,
        isElectric,
        topSpeedKmh: eff.topSpeedKmh || 250,
        engineTier: engineTierNow,
        elapsedSec: elapsed,
        dt,
        lateralSlideActive,
        cornerDriftFlareActive,
        limiterAggressionDip: limiterDip,
        hasAggressiveExhaust,
      });

      carState.rearWheelSpeedKmh = syncRes.nextRearWheelSpeedKmh;
      carState.atLimiter = syncRes.atLimiter;
      carState.rpm = syncRes.nextRpm;
      carState.gearLabel = targetGearLabel;

      const flameEmitter = carAudioEngine.getFlameEmitter();
      const rpmNorm = clamp(
        (carState.rpm - phys.idleRpm) / Math.max(1200, liveRedlineRpm - phys.idleRpm),
        0,
        1,
      );

      const isBmwFlameNative =
        phys.engineProfile === 'bmw_m2_cs_s58_i6' ||
        phys.engineProfile === 'bmw_m2_competition_s55_i6' ||
        phys.engineProfile === 'bmw_x6_m_competition_s63_v8' ||
        phys.engineProfile === 'dodge_hellcat_v8';
      if (!isElectric) {
        const limCooldown = Math.max(
          0.145,
          (upg.exhaustShot ? 0.155 : hasAggressiveExhaust || isBmwFlameNative ? 0.170 : 0.25) - engineTierNow * 0.012,
        );
        if (syncRes.atLimiter && elapsed - carState.lastLimiterPopAt > limCooldown) {
          carState.lastLimiterPopAt = elapsed;
          // Physical V8 torque-rock kick on Neutral / Park redline bounce
          if (activeGear === 'N' || activeGear === 'P') {
            carState.chassisPitchVel -= isHellcatProfDrive ? 0.09 : 0.05;
            if (isHellcatProfDrive) {
              carState.chassisRollVel += (elapsed % 0.4 < 0.2 ? 1 : -1) * 0.10;
            }
          }
          carState.exhaustPopSeq = (carState.exhaustPopSeq + 1) % 1_000_000;
          if (hasAggressiveExhaust || isBmwFlameNative) {
            carAudioEngine.triggerShiftPop(
              Math.min(0.96, 0.78 + engineTierNow * 0.04),
              upg.exhaustShot,
              false,
              'limiter',
            );
          } else {
            // Never shoot silent exhaust fire — always route through triggerShiftPop (audio + flame burst synced)
            carAudioEngine.triggerShiftPop(0.58, false, false, 'limiter');
          }
        }
      }

      // Real-time Exhaust Pipe Heating + Crisp Overrun Pops Synced to Audio Decay
      const heatRate =
        (rpmNorm * 0.62 + throttleInput * 0.45) *
        (throttleInput > 0.45 || touch.boost || driftRwdMode || hasAggressiveExhaust || isBmwFlameNative ? 0.36 : 0.12) +
        (touch.boost && throttleInput > 0.3 ? 0.30 : 0);
      const coolRate = (0.042 + liveSpeedKmh * 0.0005) * carState.exhaustTemp;
      carState.exhaustTemp = clamp(carState.exhaustTemp + (heatRate - coolRate) * dt, 0, 1);

      const baseOverrunCooldown = upg.exhaustShot ? 0.28 : upg.exhaustTier >= 2 || upg.exhaustBurble ? 0.34 : 0.42;
      const overrunCooldown = Math.max(0.26, baseOverrunCooldown + (1 - rpmNorm) * 0.18);
      const justLiftedOff =
        carState.prevThrottleInput > (isBmwFlameNative ? 0.22 : 0.28) &&
        throttleInput <= 0.06;
      const trailingOverrun =
        throttleInput <= 0.06 &&
        carState.recentThrottlePeak > (isBmwFlameNative ? 0.38 : 0.48) &&
        rpmNorm > (isBmwFlameNative ? 0.42 : 0.48);
      if (
        !isElectric &&
        (hasAggressiveExhaust || isBmwFlameNative) &&
        (justLiftedOff || trailingOverrun) &&
        rpmNorm > (isBmwFlameNative ? 0.28 : 0.36) &&
        elapsed - carState.lastOverrunPopAt > overrunCooldown
      ) {
        carState.lastOverrunPopAt = elapsed;
        const popPower = upg.exhaustShot
          ? clamp(0.68 + rpmNorm * 0.32, 0.68, 1.0)
          : clamp(0.50 + rpmNorm * 0.42 + carState.exhaustTemp * 0.08, 0.50, 0.96);
        carState.exhaustPopSeq = (carState.exhaustPopSeq + 1) % 1_000_000;
        if (justLiftedOff) {
          if ((upg.exhaustBurble || isBmwFlameNative) && !upg.exhaustShot) {
            carAudioEngine.triggerOverrunBurble(popPower);
          } else {
            carAudioEngine.triggerShiftPop(popPower, upg.exhaustShot, false, 'overrun');
          }
        } else {
          // Single spaced pop as RPM falls cleanly — never loops
          carAudioEngine.triggerShiftPop(popPower * 0.85, false, false, 'overrun');
        }
      }

      carState.flameHoldTimer = 0;
      if (isElectric) {
        carState.exhaustTemp = 0;
        carState.exhaustFlame = 0;
      } else {
        // Only continuous flame during active Nitrous boost — never pouring constantly while accelerating
        const continuousNitroFlame =
          touch.boost && throttleInput > 0.75 && rpmNorm > 0.55
            ? 0.66 + Math.sin(elapsed * 48) * 0.12
            : 0;
        carState.exhaustFlame = flameEmitter.update(dt, continuousNitroFlame);
      }

      carAudioEngine.setTelemetrySyncState({
        activeCarId: activeSpec.id,
        targetRpm: syncRes.targetRpm,
        coupledWheelRpm: syncRes.coupledWheelRpm,
        rearWheelSpeedKmh: carState.rearWheelSpeedKmh,
        gearLabel: carState.gearLabel,
        activeGearNum,
        flameLevel: carState.exhaustFlame,
      });
    }
    carState.prevThrottleInput = throttleInput;

    // 10. Sync Visual 3D Car + Independent Front/Rear Rolling Tires (exact FWD/RWD/AWD spin!) + Smoke/FX
    const wheelR = activeWheelRadius || 0.36;
    const spinDir = activeGear === 'R' ? -1 : 1;
    const drivenSpinActive =
      engineRunning &&
      throttleInput > 0.12 &&
      !handbrakeInput &&
      !brakeInput &&
      carState.rearWheelSpinSlip > 0.08 &&
      (activeGear === 'D' || activeGear === 'M' || activeGear === 'R');
    const burnoutSpeedMs = drivenSpinActive
      ? Math.max(
          absSpeed,
          (Math.max(28, carState.rearWheelSpeedKmh) / 3.6) * clamp(carState.rearWheelSpinSlip * 1.15, 0.32, 1.25),
        )
      : absSpeed;
    const drivenFront = isFwdOnly || isAllWheel;
    const drivenRear = !isFwdOnly || isAllWheel;
    const frontVisualSpeedMs =
      drivenFront && drivenSpinActive && burnoutSpeedMs > absSpeed + 0.35
        ? burnoutSpeedMs * spinDir
        : carState.speed;
    const rearVisualSpeedMs = handbrakeInput
      ? 0
      : drivenRear && drivenSpinActive && burnoutSpeedMs > absSpeed + 0.35
        ? burnoutSpeedMs * spinDir
        : carState.speed;

    const frontSpinDelta = clamp((frontVisualSpeedMs * frameDt) / wheelR, -1.35, 1.35);
    const rearSpinDelta = handbrakeInput
      ? 0
      : clamp((rearVisualSpeedMs * frameDt) / wheelR, -1.35, 1.35);
    carState.wheelRollAngle = (carState.wheelRollAngle + frontSpinDelta) % (Math.PI * 200);
    carState.rearWheelRollAngle = (carState.rearWheelRollAngle + rearSpinDelta) % (Math.PI * 200);

    if (activeVehicle) {
      activeVehicle.root.rotation.order = 'YXZ';
      activeVehicle.root.position.set(carState.x, carState.y, carState.z);
      activeVehicle.root.rotation.set(carState.bodyPitch, carState.yaw, carState.bodyRoll);

      const revFactor = clamp((carState.rpm - phys.idleRpm) / Math.max(1000, eff.maxRpm - phys.idleRpm), 0, 1);
      const isMuscleCar =
        phys.engineProfile === 'american_v8_muscle' ||
        phys.engineProfile === 'dodge_hellcat_v8' ||
        upg.engineId !== 'stock';
      const camRumbleAmp = isMuscleCar
        ? 0.0007 + revFactor * 0.0008 + upg.exhaustTier * 0.00015
        : 0.0004 + revFactor * 0.0005;
      const tireRumbleAmp = carState.rearWheelSpinSlip > 0.08 ? Math.min(0.0022, carState.rearWheelSpinSlip * 0.0025) : 0;
      const idleVibration =
        engineRunning && !isElectric
          ? (Math.sin(elapsed * 48) * 0.65 + Math.sin(elapsed * 23.5) * 0.35) * camRumbleAmp +
            Math.sin(elapsed * 67) * tireRumbleAmp
          : Math.sin(elapsed * 67) * tireRumbleAmp;
      const signalPulse = Math.floor(elapsed / 0.42) % 2 === 0;
      const leftBlink = (touch.leftSignal || touch.hazard) && signalPulse;
      const rightBlink = (touch.rightSignal || touch.hazard) && signalPulse;

      activeVehicle.applyDynamics({
        steerRad: carState.wheelSteerRad,
        wheelRollAngle: carState.wheelRollAngle,
        rearWheelRollAngle: carState.rearWheelRollAngle,
        chassisPitch: carState.chassisPitch,
        chassisRoll: carState.chassisRoll,
        chassisBounceY: carState.chassisBounceY,
        idleVibration,
        shockOffsets: carState.wheelShocks,
        wheelGrounded: carState.wheelGrounded,
        airHeightM: Math.max(0, carState.y - avgGroundY),
        isFlipped: carState.isFlipped,
        isReversing: touch.gear === 'R',
        lonAccel: carState.lonAccelSmoothed,
        latAccel: carState.latAccelSmoothed,
        speedMs: carState.speed,
        speedKmh: liveSpeedKmh,
        throttle: throttleInput,
        isBraking: brakeInput || handbrakeInput,
        rpm01: clamp((carState.rpm - phys.idleRpm) / Math.max(1000, eff.maxRpm - phys.idleRpm), 0, 1),
        gearLabel: carState.gearLabel,
        leftSignal: leftBlink,
        rightSignal: rightBlink,
        handbrake: handbrakeInput,
        lowBeam: touch.lowBeam,
        dt: frameDt,
      });

      const rpm01Now = clamp((carState.rpm - phys.idleRpm) / Math.max(1000, eff.maxRpm - phys.idleRpm), 0, 1);
      const airflow01Now =
        settings.graphics.vfx && engineRunning && !isElectric
          ? clamp(0.24 + throttleInput * 0.44 + rpm01Now * 0.36 + carState.exhaustFlame * 0.25, 0.20, 1.0)
          : 0;
      activeVehicle.setExhaustFx(
        settings.graphics.vfx ? carState.exhaustTemp : 0,
        settings.graphics.vfx ? carState.exhaustFlame : 0,
        elapsed,
        eff.exhaustFlameIntensity,
        settings.graphics.vfx,
        carState.exhaustPopSeq,
        rpm01Now,
        airflow01Now,
      );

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
        carAudioEngine.triggerDoorSound(touch.doorsOpen ? 'open' : 'close');
      }
      if (playerMode === 'driving' || playerMode === 'passenger') {
        if (touch.hoodOpen !== carState.hoodOpen) {
          carState.hoodOpen = touch.hoodOpen;
          activeVehicle.setHoodOpen(touch.hoodOpen);
        }
        if (touch.bootOpen !== carState.bootOpen) {
          carState.bootOpen = touch.bootOpen;
          activeVehicle.setBootOpen(touch.bootOpen);
        }
      }
      const nextWing = Boolean(touch.aeroWingDeployed);
      if (nextWing !== carState.aeroWingDeployed) {
        carState.aeroWingDeployed = nextWing;
        activeVehicle.setAeroWingDeployed?.(nextWing);
      }
      const nextRoof = Boolean(touch.roofOpen);
      if (nextRoof !== carState.roofOpen) {
        carState.roofOpen = nextRoof;
        activeVehicle.setRoofOpen?.(nextRoof);
      }
      activeVehicle.setFuelCapOpen?.(carState.isRefueling || carState.fuelCapHoldTimer > 0);
      activeVehicle.updateAnimation(dt);
    }

    // Surface-tinted tire tracks & skidmarks (never while airborne, flipped, or in water)
    if (settings.graphics.hideSkidmarks) {
      for (let i = 0; i < MAX_SKIDMARKS; i++) {
        skidPool[i].visible = false;
      }
    } else if (!carState.airborne && !carState.isFlipped && groundSurface !== 'water') {
      skidSpawnAccum += dt;
      const isLooseSurface = groundSurface === 'grass' || groundSurface === 'gravel';
      const shouldLeaveSkid = isLooseSurface
        ? carState.slipRatio > 0.08 || liveSpeedKmh > 10
        : (carState.slipRatio > 0.14 && (liveSpeedKmh > 3 || carState.rearWheelSpinSlip > 0.18)) ||
          (!settings.car.abs && brakeDecel > 6.5 && liveSpeedKmh > 12);
      const trackInterval = isLooseSurface ? 0.028 : 0.018;
      if (shouldLeaveSkid && skidSpawnAccum >= trackInterval) {
        skidSpawnAccum = 0;
        const velTrackYaw = Math.atan2(-carState.velX, -carState.velZ);
        const trackYaw = liveSpeedKmh > 4 ? velTrackYaw : carState.yaw;
        const skidWheels = isLooseSurface
          ? [0, 1, 2, 3]
          : handbrakeInput || driftRwdMode
            ? [2, 3]
            : isFwdOnly
              ? [0, 1]
              : isAllWheel
                ? [0, 1, 2, 3]
                : [2, 3];
        for (const idx of skidWheels) {
          if (!carState.wheelGrounded[idx]) continue;
          const [wx, wz] = wheelWorldCoords[idx];
          spawnSkidmark(wx, gH[idx], wz, trackYaw, groundSurface);
        }
      }
    }

    // Distinct per-surface particles: road tire smoke, grass olive/mud dust + turf flecks, gravel sand, water spray, sidewalk dust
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
      if (smokeSpawnAccum >= 0.024) {
        smokeSpawnAccum = 0;
        const fwdDirX = -sinY;
        const fwdDirZ = -cosY;
        if (!carState.airborne && !carState.isFlipped) {
          if (
            groundSurface === 'road' &&
            carState.slipRatio > 0.14 &&
            (liveSpeedKmh > 4 || carState.rearWheelSpinSlip > 0.18)
          ) {
            const smokeWheels =
              handbrakeInput || driftRwdMode
                ? [2, 3]
                : isFwdOnly
                  ? [0, 1]
                  : isAllWheel
                    ? [0, 1, 2, 3]
                    : [2, 3];
            const smokeAmt = clamp(Math.max(carState.slipRatio, carState.rearWheelSpinSlip), 0.22, 1);
            const ejectSpeed = 1.4 + carState.rearWheelSpinSlip * 2.4;
            for (const idx of smokeWheels) {
              if (!carState.wheelGrounded[idx]) continue;
              const [wx, wz] = wheelWorldCoords[idx];
              const sideSign = idx === 0 || idx === 2 ? -1 : 1;
              const rightDirX = cosY * sideSign;
              const rightDirZ = -sinY * sideSign;
              for (let puff = 0; puff < 2; puff++) {
                spawnFxParticle({
                  x: wx + (Math.random() - 0.5) * 0.26,
                  y: gH[idx] + 0.08 + puff * 0.05,
                  z: wz + (Math.random() - 0.5) * 0.26,
                  vx: -fwdDirX * ejectSpeed * (0.6 + Math.random() * 0.5) + rightDirX * (0.5 + Math.random() * 0.8) - carState.velX * 0.10,
                  vy: 0.42 + Math.random() * 0.55 + smokeAmt * 0.42,
                  vz: -fwdDirZ * ejectSpeed * (0.6 + Math.random() * 0.5) + rightDirZ * (0.5 + Math.random() * 0.8) - carState.velZ * 0.10,
                  gravity: -0.36,
                  floorY: gH[idx] + 0.02,
                  color: 0xf1f5f9,
                  life: 1.05 + Math.random() * 0.45,
                  startScale: 0.46 + smokeAmt * 0.22,
                  endScale: 3.1 + smokeAmt * 1.1,
                  opacity: clamp(smokeAmt * 0.72, 0.18, 0.80),
                });
              }
            }
          } else if (groundSurface === 'grass' && (liveSpeedKmh > 7 || carState.slipRatio > 0.12)) {
            const grassAmt = clamp(Math.max(liveSpeedKmh / 55, carState.slipRatio * 1.1), 0.2, 1);
            const grassPalette = [0x6b7c3a, 0x5c4b2c, 0x8c7a4b];
            for (const idx of [2, 3, 0, 1]) {
              if (!carState.wheelGrounded[idx]) continue;
              if (idx < 2 && liveSpeedKmh < 24) continue;
              const [wx, wz] = wheelWorldCoords[idx];
              const sideSign = idx === 0 || idx === 2 ? -1 : 1;
              spawnFxParticle({
                x: wx + (Math.random() - 0.5) * 0.28,
                y: gH[idx] + 0.09,
                z: wz + (Math.random() - 0.5) * 0.28,
                vx: -fwdDirX * (1.2 + grassAmt * 2.4) + cosY * sideSign * (0.3 + Math.random() * 0.8) - carState.velX * 0.12,
                vy: 0.55 + Math.random() * 0.75 * grassAmt,
                vz: -fwdDirZ * (1.2 + grassAmt * 2.4) - sinY * sideSign * (0.3 + Math.random() * 0.8) - carState.velZ * 0.12,
                gravity: 1.4,
                floorY: gH[idx] + 0.02,
                color: grassPalette[Math.floor(Math.random() * grassPalette.length)],
                life: 0.58 + Math.random() * 0.34,
                startScale: 0.32 + grassAmt * 0.18,
                endScale: 1.45 + grassAmt * 0.75,
                opacity: clamp(grassAmt * 0.58, 0.18, 0.62),
              });
              // Dark turf/grass blade flecks thrown up by rear tires
              if (idx >= 2) {
                spawnFxParticle({
                  x: wx + (Math.random() - 0.5) * 0.22,
                  y: gH[idx] + 0.10,
                  z: wz + (Math.random() - 0.5) * 0.22,
                  vx: -fwdDirX * (2.2 + grassAmt * 3.8) + (Math.random() - 0.5) * 2.2,
                  vy: 1.4 + Math.random() * 2.2 * grassAmt,
                  vz: -fwdDirZ * (2.2 + grassAmt * 3.8) + (Math.random() - 0.5) * 2.2,
                  gravity: 8.5,
                  floorY: gH[idx] + 0.01,
                  color: 0x2f4f1f,
                  life: 0.32 + Math.random() * 0.22,
                  startScale: 0.12,
                  endScale: 0.18,
                  opacity: 0.82,
                });
              }
            }
          } else if (groundSurface === 'gravel' && (liveSpeedKmh > 6 || carState.slipRatio > 0.10)) {
            const sandAmt = clamp(Math.max(liveSpeedKmh / 48, carState.slipRatio * 1.15), 0.2, 1);
            for (const idx of [2, 3]) {
              if (!carState.wheelGrounded[idx]) continue;
              const [wx, wz] = wheelWorldCoords[idx];
              const sideSign = idx === 2 ? -1 : 1;
              spawnFxParticle({
                x: wx + (Math.random() - 0.5) * 0.3,
                y: gH[idx] + 0.10,
                z: wz + (Math.random() - 0.5) * 0.3,
                vx: -fwdDirX * (1.5 + sandAmt * 2.6) + cosY * sideSign * (0.4 + Math.random() * 0.9) - carState.velX * 0.12,
                vy: 0.65 + Math.random() * 0.9 * sandAmt,
                vz: -fwdDirZ * (1.5 + sandAmt * 2.6) - sinY * sideSign * (0.4 + Math.random() * 0.9) - carState.velZ * 0.12,
                gravity: 0.65,
                floorY: gH[idx] + 0.02,
                color: Math.random() < 0.55 ? 0xd2ba94 : 0xb89b72,
                life: 0.72 + Math.random() * 0.42,
                startScale: 0.40 + sandAmt * 0.22,
                endScale: 2.2 + sandAmt * 1.0,
                opacity: clamp(sandAmt * 0.66, 0.20, 0.70),
              });
            }
          } else if (groundSurface === 'water' && liveSpeedKmh > 4) {
            const splashAmt = clamp(liveSpeedKmh / 45, 0.25, 1);
            for (const idx of [0, 1, 2, 3]) {
              if (!carState.wheelGrounded[idx]) continue;
              const [wx, wz] = wheelWorldCoords[idx];
              const sideSign = idx === 0 || idx === 2 ? -1 : 1;
              spawnFxParticle({
                x: wx + (Math.random() - 0.5) * 0.24,
                y: gH[idx] + 0.10,
                z: wz + (Math.random() - 0.5) * 0.24,
                vx: cosY * sideSign * (1.6 + splashAmt * 3.0) - fwdDirX * (0.8 + splashAmt * 1.6),
                vy: 1.5 + Math.random() * 2.4 * splashAmt,
                vz: -sinY * sideSign * (1.6 + splashAmt * 3.0) - fwdDirZ * (0.8 + splashAmt * 1.6),
                gravity: 7.5,
                floorY: gH[idx] + 0.01,
                color: Math.random() < 0.6 ? 0xe0f2fe : 0x7dd3fc,
                life: 0.36 + Math.random() * 0.22,
                startScale: 0.24 + splashAmt * 0.14,
                endScale: 0.85 + splashAmt * 0.45,
                opacity: 0.72,
              });
            }
          } else if (groundSurface === 'sidewalk' && carState.slipRatio > 0.22 && liveSpeedKmh > 8) {
            for (const idx of [2, 3]) {
              if (!carState.wheelGrounded[idx]) continue;
              const [wx, wz] = wheelWorldCoords[idx];
              spawnFxParticle({
                x: wx + (Math.random() - 0.5) * 0.24,
                y: gH[idx] + 0.08,
                z: wz + (Math.random() - 0.5) * 0.24,
                vx: -fwdDirX * 1.2 + (Math.random() - 0.5) * 0.9,
                vy: 0.35 + Math.random() * 0.4,
                vz: -fwdDirZ * 1.2 + (Math.random() - 0.5) * 0.9,
                gravity: 0.2,
                floorY: gH[idx] + 0.02,
                color: 0xd1d5db,
                life: 0.55 + Math.random() * 0.28,
                startScale: 0.30,
                endScale: 1.25,
                opacity: 0.34,
              });
            }
          }
        }
        if (carState.health < 45) {
          const hoodX = carState.x - sinY * 1.45;
          const hoodZ = carState.z - cosY * 1.45;
          spawnFxParticle({
            x: hoodX + (Math.random() - 0.5) * 0.4,
            y: carState.y + 1.05,
            z: hoodZ + (Math.random() - 0.5) * 0.4,
            vx: (Math.random() - 0.5) * 0.6,
            vy: 1.4 + Math.random() * 0.9,
            vz: (Math.random() - 0.5) * 0.6,
            gravity: -0.5,
            floorY: avgGroundY + 0.05,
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
      p.sprite.position.y = Math.max(p.floorY, p.sprite.position.y + p.vy * dt);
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

    // 11. Drive Multi-Band Real-Recording Car Audio Engine + Exterior/Cabin Contrast + Ambience
    const camModeAudio = ((touch.driveCameraIdx % 3) + 3) % 3;
    const isOutsideView =
      (playerMode !== 'driving' && playerMode !== 'passenger') ||
      camModeAudio !== 2 ||
      carState.doorsOpen ||
      Boolean(touch.roofOpen);
    const audioGearNumber =
      activeGear === 'P' || activeGear === 'N' || clutchDisengaged > 0.72
        ? 0
        : activeGear === 'R'
          ? 1
          : activeGearNum;
    carAudioEngine.update({
      ignition: carState.engineState,
      rpm: carState.rpm,
      throttle: throttleInput,
      speedKmh: liveSpeedKmh,
      slip: carState.slipRatio,
      garageSoftMode: false,
      inGear: audioGearNumber > 0,
      gearNumber: audioGearNumber,
      sportMode: touch.sportMode,
      atLimiter: carState.atLimiter,
      surface: groundSurface,
      brake: brakeInput || handbrakeInput,
      airborne: carState.airborne,
      outsideView: isOutsideView,
      ambienceVol: settings.other.ambienceVolume / 100,
      dt: safeDt,
    });
  };

  const updateCamera = (
    dt: number,
    camera: THREE.PerspectiveCamera,
    touch: TouchControlInput,
  ) => {
    camera.up.set(0, 1, 0);
    if (carState.camShake > 0.001) {
      carState.camShake = Math.max(0, carState.camShake * Math.exp(-4.6 * dt) - 0.002 * dt);
    } else {
      carState.camShake = 0;
    }
    const camFxScale = clamp(getGameSettings().graphics.cameraEffects / 100, 0, 1.2);
    const shakeAmt = carState.camShake * camFxScale;
    const shakeX = shakeAmt > 0 ? (Math.random() - 0.5) * shakeAmt : 0;
    const shakeY = shakeAmt > 0 ? (Math.random() - 0.5) * shakeAmt * 0.8 : 0;
    const shakeZ = shakeAmt > 0 ? (Math.random() - 0.5) * shakeAmt : 0;

    const camMode = ((touch.driveCameraIdx % 3) + 3) % 3;
    const showSeatedDriver =
      playerMode === 'driving' ||
      (playerMode === 'entering_driver' && doorAnimT > 0.90);
    const hideDriverForCockpit = camMode === 2 && playerMode === 'driving' && !carState.isFlipped;
    activeVehicle?.setDriverVisible?.(showSeatedDriver && !hideDriverForCockpit);

    const showSeatedPassenger =
      playerMode === 'passenger' ||
      (playerMode === 'entering_passenger' && doorAnimT > 0.90);
    const hidePassForCockpit = camMode === 2 && playerMode === 'passenger' && !carState.isFlipped;
    activeVehicle?.setPassengerVisible?.(showSeatedPassenger && !hidePassForCockpit);

    if (playerMode === 'on_foot' || playerMode === 'exiting_driver' || playerMode === 'exiting_passenger' || playerMode === 'entering_driver' || playerMode === 'entering_passenger') {
      const camDistFoot = 4.2;
      const pitchFoot = footState.camPitch;
      const sinYawF = Math.sin(footState.camYaw);
      const cosYawF = Math.cos(footState.camYaw);
      const horizF = Math.cos(pitchFoot) * camDistFoot;
      let desiredX = footState.x + sinYawF * horizF;
      let desiredZ = footState.z + cosYawF * horizF;
      // Raymarch walking camera against building colliders so it never clips into dark interiors
      const camRaySteps = 8;
      let safeT = 1.0;
      for (let i = 1; i <= camRaySteps; i++) {
        const t = i / camRaySteps;
        const sx = footState.x + (desiredX - footState.x) * t;
        const sz = footState.z + (desiredZ - footState.z) * t;
        const [rx, rz] = resolveCircleSafe(sx, sz, 0.34, null, footState.y);
        if ((rx - sx) * (rx - sx) + (rz - sz) * (rz - sz) > 0.002) {
          safeT = Math.max(0.24, (i - 0.5) / camRaySteps);
          break;
        }
      }
      desiredX = footState.x + (desiredX - footState.x) * safeT;
      desiredZ = footState.z + (desiredZ - footState.z) * safeT;
      const desiredY = Math.max(
        groundAtSafe(desiredX, desiredZ, footState.y) + 0.35,
        footState.y + 1.48 + Math.sin(pitchFoot) * camDistFoot * safeT,
      );
      _camTargetPos.set(desiredX + shakeX * 0.25, desiredY + shakeY * 0.25, desiredZ + shakeZ * 0.25);
      camera.position.lerp(_camTargetPos, 1 - Math.exp(-12 * dt));
      _lookVec.set(footState.x, footState.y + 1.18, footState.z);
      camera.lookAt(_lookVec);
      return;
    }

    if (camMode === 2 && !carState.isFlipped) {
      const seatKey = playerMode === 'passenger' ? 'passenger' : 'driver';
      const seatEye = activeVehicle?.getSeatEyeLocal?.(seatKey);
      if (seatEye && activeVehicle) {
        activeVehicle.root.updateMatrixWorld(true);
        _camTargetPos.copy(seatEye.eye).applyMatrix4(activeVehicle.root.matrixWorld);
        _lookVec.copy(seatEye.lookAt).applyMatrix4(activeVehicle.root.matrixWorld);
        camera.position.lerp(_camTargetPos, 1 - Math.exp(-20 * dt));
        camera.lookAt(_lookVec);
        return;
      }
      const fwdX = -Math.sin(carState.yaw);
      const fwdZ = -Math.cos(carState.yaw);
      _camTargetPos.set(
        carState.x + fwdX * 0.18 + shakeX * 0.3,
        carState.y + 1.32 + shakeY * 0.3,
        carState.z + fwdZ * 0.18 + shakeZ * 0.3,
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
      (carState.camDist > 0 ? carState.camDist : baseDist) + carState.camLagDist,
      3.4,
      16.0,
    );
    const { lookTarget, camPos } = computeChaseCameraFraming({
      carX: carState.x,
      carY: carState.isFlipped ? carState.y + 0.5 : carState.y,
      carZ: carState.z,
      camYaw: carState.camYaw,
      camPitch: carState.camPitch,
      camDist: dynamicDist,
      camMode: camMode === 2 ? 0 : camMode,
      aspect,
      groundAt: (x, z) => groundAtSafe(x, z, carState.y + 1.8),
      resolveObstacle: (x, z, r) => resolveCircleSafe(x, z, r, null, carState.y),
    });

    // Subtle speed-based FOV kick scaled by CAMERA EFFECTS
    const baseFov = aspect >= 1 ? 58 : 64;
    const speedNorm = clamp(Math.abs(carState.speed) / 72, 0, 1);
    const targetFov =
      baseFov + (speedNorm * 4.5 + clamp(carState.camLagDist * 1.4, -0.8, 1.2)) * camFxScale;
    if (Math.abs(camera.fov - targetFov) > 0.04) {
      camera.fov = damp(camera.fov, targetFov, 7.5, dt);
      camera.updateProjectionMatrix();
    }

    _lookVec.set(lookTarget.x + shakeX * 0.5, lookTarget.y + shakeY * 0.5, lookTarget.z + shakeZ * 0.5);
    // Lock camera tightly to the car frame (zero world-space lerp runaway at high speed!)
    camera.position.set(camPos.x + shakeX, camPos.y + shakeY, camPos.z + shakeZ);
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

  const teleportPlayer = (x: number, z: number, yaw?: number, preserveSpeedMs = 0) => {
    const [rx, rz] = resolveCircleSafe(x, z, 2.5, null);
    const ny = typeof yaw === 'number' && Number.isFinite(yaw) ? yaw : carState.yaw;
    // Anchor at street level in cities so spawning beneath an overpass stays on the road,
    // but let elevated RISE Circuit segments use their natural track height.
    const inRiseZone = rz >= 1000 && rx >= -650 && rx <= 900;
    const centerGround = groundAtSafe(rx, rz, inRiseZone ? undefined : 0);
    const sample = sampleWheelGrounds(rx, rz, ny, centerGround);
    const pose = computeGroundedPose(sample.gH, 0.24);
    const ry = pose.baseY;
    const spd = Math.max(0, Number.isFinite(preserveSpeedMs) ? preserveSpeedMs : 0);

    carState.x = rx;
    carState.y = ry;
    carState.z = rz;
    carState.velX = spd > 0.1 ? -Math.sin(ny) * spd : 0;
    carState.velY = 0;
    carState.velZ = spd > 0.1 ? -Math.cos(ny) * spd : 0;
    carState.yawRate = 0;
    carState.speed = spd;
    carState.lateralSpeed = 0;
    carState.wheelSteerRad = 0;
    carState.yaw = ny;
    const tFrontY = (sample.gH[0] + sample.gH[1]) * 0.5;
    const tRearY = (sample.gH[2] + sample.gH[3]) * 0.5;
    const tLeftY = (sample.gH[0] + sample.gH[2]) * 0.5;
    const tRightY = (sample.gH[1] + sample.gH[3]) * 0.5;
    carState.bodyPitch = Math.atan2(tFrontY - tRearY, Math.max(1.5, activeWheelbase || 2.79));
    carState.bodyRoll = -Math.atan2(tLeftY - tRightY, Math.max(1.0, activeTrackWidth || 1.52));
    carState.bodyPitchVel = 0;
    carState.bodyRollVel = 0;
    carState.airborne = false;
    carState.airTime = 0;
    carState.isFlipped = false;
    carState.flippedTime = 0;
    carState.wheelGrounded = [true, true, true, true];
    carState.camShake = 0;
    carState.camYaw = ny;
    carState.camPitch = DEFAULT_CHASE_PITCH_RAD;
    carState.chassisBounceY = 0;
    carState.chassisBounceVel = 0;
    carState.chassisPitch = 0;
    carState.chassisPitchVel = 0;
    carState.chassisRoll = 0;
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
    carState.autoGear = spd > 28 ? 3 : spd > 14 ? 2 : 1;

    if (activeVehicle) {
      activeVehicle.root.rotation.order = 'YXZ';
      activeVehicle.root.position.set(rx, ry, rz);
      activeVehicle.root.rotation.set(carState.bodyPitch, ny, carState.bodyRoll);
      activeVehicle.applyDynamics({
        steerRad: 0,
        wheelRollAngle: carState.wheelRollAngle,
        rearWheelRollAngle: carState.rearWheelRollAngle,
        chassisPitch: 0,
        chassisRoll: 0,
        chassisBounceY: 0,
        idleVibration: 0,
        shockOffsets: carState.wheelShocks,
        wheelGrounded: carState.wheelGrounded,
        airHeightM: 0,
        isFlipped: false,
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
    carState.camDist = -1;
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

  // --- Real Customized 53-Bone Modular On-Foot Player + Single-Door Exit/Enter + Proximity Actions ---
  let playerMode: PlayerMode = 'driving';
  let doorAnimT = 0;
  let doorAnimStartMs = 0;
  let doorAnimSide: 'left' | 'right' = 'left';
  let doorCloseDelay = 0;
  const DOOR_TRANSITION_SEC = 1.85;
  let doorOpenedForEntry = false;
  let doorClosedOnExit = false;
  const footState = {
    x: carState.x,
    y: carState.y,
    z: carState.z,
    yaw: carState.yaw,
    camYaw: carState.yaw,
    camPitch: 0.22,
    moveX: 0,
    moveY: 0,
    run: false,
    isRunning: false,
    speed: 0,
  };
  let nearDriverDoor = false;
  let nearPassengerDoor = false;
  let nearHood = false;
  let nearTrunk = false;

  const footGroup = new THREE.Group();
  footGroup.name = 'OnFootPlayerAvatar';
  footGroup.visible = false;
  root.add(footGroup);

  let footHandle: ModularCharacterHandle | null = null;
  let footLoading = false;
  let footPreloadAttempted = false;
  let actorsDisposed = false;
  const _ptWorld = new THREE.Vector3();
  const _doorStartPos = new THREE.Vector3();
  const _doorEndPos = new THREE.Vector3();

  const ensureFootPedLoaded = () => {
    const cfg = loadSavedModularConfig();
    if (footHandle) {
      footHandle.updateConfig(cfg);
      return;
    }
    if (footLoading) return;
    footLoading = true;
    void (async () => {
      try {
        const bundle = await loadModularBaseBundle();
        if (actorsDisposed) return;
        const mounted = mountModularCharacter(
          bundle,
          loadSavedModularConfig(),
          getGameSettings().graphics.shadows !== 'off',
          undefined,
          () => {
            if (actorsDisposed) return;
            mounted.root.rotation.y = Math.PI;
            mounted.setLocomotionPose('idle', 0, 0);
          },
        );
        // Avatar mesh faces +Z; rotate PI around Y so footGroup forward matches -Z movement yaw
        mounted.root.rotation.y = Math.PI;
        footHandle = mounted;
        footGroup.add(mounted.root);
        mounted.setLocomotionPose('idle', 0, 0);
      } catch (err) {
        console.error('[OnFootPlayer] Failed to load real modular character:', err);
      } finally {
        footLoading = false;
      }
    })();
  };

  const unsubExhaustCrack = carAudioEngine.onExhaustCrack(() => {
    if (actorsDisposed) return;
    const isEvNow = Boolean(
      activeSpec.physics.isElectric || activeSpec.physics.engineProfile === 'polestar_4_ev',
    );
    if (isEvNow) return;
    carState.exhaustPopSeq = (carState.exhaustPopSeq + 1) % 1_000_000;
  });

  const unsubProfile = subscribeModularConfig((nextCfg) => {
    if (footHandle) {
      footHandle.updateConfig(nextCfg);
    }
  });

  const getDoorWorldPoints = () => {
    if (!activeVehicle || !activeVehicle.getInteractionPointsLocal) {
      const sideX = Math.cos(carState.yaw) * 1.45;
      const sideZ = -Math.sin(carState.yaw) * 1.45;
      const fwdX = -Math.sin(carState.yaw);
      const fwdZ = -Math.cos(carState.yaw);
      return {
        driverDoor: new THREE.Vector3(carState.x - sideX, carState.y, carState.z - sideZ),
        passengerDoor: new THREE.Vector3(carState.x + sideX, carState.y, carState.z + sideZ),
        hood: new THREE.Vector3(carState.x + fwdX * 2.9, carState.y, carState.z + fwdZ * 2.9),
        trunk: new THREE.Vector3(carState.x - fwdX * 2.9, carState.y, carState.z - fwdZ * 2.9),
      };
    }
    activeVehicle.root.updateMatrixWorld(true);
    const pts = activeVehicle.getInteractionPointsLocal();
    return {
      driverDoor: pts.driverDoor.clone().applyMatrix4(activeVehicle.root.matrixWorld),
      passengerDoor: pts.passengerDoor.clone().applyMatrix4(activeVehicle.root.matrixWorld),
      hood: pts.hood.clone().applyMatrix4(activeVehicle.root.matrixWorld),
      trunk: pts.trunk.clone().applyMatrix4(activeVehicle.root.matrixWorld),
    };
  };

  const getDoorSide = (seat: 'driver' | 'passenger'): 'left' | 'right' => {
    const isRhd = activeVehicle?.isRhd ?? false;
    if (seat === 'driver') return isRhd ? 'right' : 'left';
    return isRhd ? 'left' : 'right';
  };

  const _doorHandleWorldTmp = new THREE.Vector3();

  const startSingleDoorTransition = (nextMode: PlayerMode, seat: 'driver' | 'passenger', exiting: boolean) => {
    ensureFootPedLoaded();
    const pts = getDoorWorldPoints();
    const outsidePtDoor = seat === 'driver' ? pts.driverDoor : pts.passengerDoor;
    const carObb = computeCarObbFromBounds(
      carState.x,
      carState.z,
      carState.yaw,
      activeVehicle?.getBodyBoundsLocal?.() ?? null,
      activeWheelbase,
      activeTrackWidth,
    );
    const [safeOutX, safeOutZ] = resolveCircleVsCarObb(outsidePtDoor.x, outsidePtDoor.z, 0.48, carObb);
    const insideX = THREE.MathUtils.lerp(carState.x, safeOutX, 0.72);
    const insideZ = THREE.MathUtils.lerp(carState.z, safeOutZ, 0.72);
    doorAnimSide = getDoorSide(seat);
    doorOpenedForEntry = exiting;
    doorClosedOnExit = false;
    if (exiting) {
      // Door opens calmly as occupant steps outer leg out first
      activeVehicle?.setDoorOpen?.(doorAnimSide, true);
      carAudioEngine.triggerDoorSound('open');
    }
    doorCloseDelay = 0;
    doorAnimT = 0;
    doorAnimStartMs = typeof performance !== 'undefined' ? performance.now() : 0;
    playerMode = nextMode;
    if (exiting) {
      _doorStartPos.set(insideX, groundAtSafe(insideX, insideZ, carState.y), insideZ);
      _doorEndPos.set(safeOutX, groundAtSafe(safeOutX, safeOutZ, carState.y), safeOutZ);
      footState.x = _doorStartPos.x;
      footState.y = _doorStartPos.y;
      footState.z = _doorStartPos.z;
      footState.yaw = Math.atan2(-(safeOutX - carState.x), -(safeOutZ - carState.z));
      footState.camYaw = carState.yaw + (doorAnimSide === 'left' ? 0.95 : -0.95);
      footState.camPitch = 0.24;
    } else {
      _doorStartPos.set(footState.x, footState.y, footState.z);
      _doorEndPos.set(insideX, groundAtSafe(insideX, insideZ, carState.y), insideZ);
      footState.yaw = Math.atan2(-(carState.x - footState.x), -(carState.z - footState.z));
    }
    footGroup.visible = true;
    footGroup.position.set(footState.x, footState.y, footState.z);
    footGroup.rotation.set(0, footState.yaw, 0);
  };

  const updateOnFootAndTransitions = (
    dt: number,
    elapsed: number,
    keys: Record<string, boolean>,
  ) => {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);

    if (doorCloseDelay > 0) {
      doorCloseDelay = Math.max(0, doorCloseDelay - safeDt);
      if (doorCloseDelay <= 0) {
        activeVehicle?.setDoorOpen?.(doorAnimSide, false);
        carAudioEngine.triggerDoorSound('close');
      }
    }

    if (
      playerMode === 'exiting_driver' ||
      playerMode === 'exiting_passenger' ||
      playerMode === 'entering_driver' ||
      playerMode === 'entering_passenger'
    ) {
      const isExiting =
        playerMode === 'exiting_driver' || playerMode === 'exiting_passenger';
      const wallT =
        doorAnimStartMs > 0 && typeof performance !== 'undefined'
          ? (performance.now() - doorAnimStartMs) / (DOOR_TRANSITION_SEC * 1000)
          : 0;
      doorAnimT = Math.min(1, Math.max(doorAnimT + safeDt / DOOR_TRANSITION_SEC, wallT));

      // Calm multi-phase root movement:
      // - Exiting: step smoothly out (0 -> 0.62), then stand calmly closing door with hand (0.62 -> 1.0)
      // - Entering: stand holding handle & pulling open (0 -> 0.60), then step leg inside cabin (0.60 -> 1.0)
      const moveFrac = isExiting
        ? Math.min(1, doorAnimT / 0.62)
        : Math.max(0, (doorAnimT - 0.56) / 0.44);
      const u = moveFrac * moveFrac * (3 - 2 * moveFrac);
      footState.x = THREE.MathUtils.lerp(_doorStartPos.x, _doorEndPos.x, u);
      footState.z = THREE.MathUtils.lerp(_doorStartPos.z, _doorEndPos.z, u);
      footState.y = groundAtSafe(footState.x, footState.z, carState.y);
      footGroup.visible = true;
      footGroup.position.set(footState.x, footState.y, footState.z);

      // On entry, keep door latched until hand holds the handle/pin calmly (t >= 0.24)
      if (!isExiting && !doorOpenedForEntry && doorAnimT >= 0.24) {
        doorOpenedForEntry = true;
        activeVehicle?.setDoorOpen?.(doorAnimSide, true);
        carAudioEngine.triggerDoorSound('open');
      }
      // On exit, pull/push door shut calmly with hand during final phase (t >= 0.72)
      if (isExiting && !doorClosedOnExit && doorAnimT >= 0.72) {
        doorClosedOnExit = true;
        activeVehicle?.setDoorOpen?.(doorAnimSide, false);
        carAudioEngine.triggerDoorSound('close');
      }

      const liveHandle = activeVehicle?.getDoorHandleWorld?.(doorAnimSide, _doorHandleWorldTmp) ?? null;
      if (liveHandle && ((isExiting && doorAnimT >= 0.62) || (!isExiting && doorAnimT < 0.60))) {
        // Stand within natural arm's reach (~0.52m outside handle, slightly rearward so door swings in front)
        const outSign = doorAnimSide === 'left' ? -1 : 1;
        const sideNx = Math.cos(carState.yaw) * outSign;
        const sideNz = -Math.sin(carState.yaw) * outSign;
        const rearX = Math.sin(carState.yaw);
        const rearZ = Math.cos(carState.yaw);
        const reachDist = isExiting ? 0.56 : 0.50;
        const targetX = liveHandle.x + sideNx * reachDist + rearX * 0.22;
        const targetZ = liveHandle.z + sideNz * reachDist + rearZ * 0.22;
        const reachObb = computeCarObbFromBounds(
          carState.x,
          carState.z,
          carState.yaw,
          activeVehicle?.getBodyBoundsLocal?.() ?? null,
          activeWheelbase,
          activeTrackWidth,
        );
        const [safeX, safeZ] = resolveCircleVsCarObb(targetX, targetZ, 0.42, reachObb);
        const blend = 1 - Math.exp(-10 * safeDt);
        footState.x = THREE.MathUtils.lerp(footState.x, safeX, blend);
        footState.z = THREE.MathUtils.lerp(footState.z, safeZ, blend);
        footState.y = groundAtSafe(footState.x, footState.z, carState.y);
        footGroup.position.set(footState.x, footState.y, footState.z);
      }
      if (liveHandle) {
        const targetYaw = Math.atan2(-(liveHandle.x - footState.x), -(liveHandle.z - footState.z));
        footState.yaw += angleDelta(footState.yaw, targetYaw) * (1 - Math.exp(-10 * safeDt));
      }
      footGroup.rotation.set(0, footState.yaw, 0);
      footGroup.updateMatrixWorld(true);

      if (footHandle) {
        if (isExiting) {
          if (doorAnimT < 0.62) {
            footHandle.setLocomotionPose(
              'door_pull',
              1,
              elapsed,
              doorAnimSide,
              doorAnimT / 0.62,
              liveHandle,
              'step_out',
            );
          } else {
            footHandle.setLocomotionPose(
              'door_pull',
              1,
              elapsed,
              doorAnimSide,
              (doorAnimT - 0.62) / 0.38,
              liveHandle,
              'close',
            );
          }
        } else {
          if (doorAnimT < 0.60) {
            footHandle.setLocomotionPose(
              'door_pull',
              1,
              elapsed,
              doorAnimSide,
              doorAnimT / 0.60,
              liveHandle,
              'reach_open',
            );
          } else {
            footHandle.setLocomotionPose(
              'door_pull',
              1,
              elapsed,
              doorAnimSide,
              (doorAnimT - 0.60) / 0.40,
              liveHandle,
              'step_in',
            );
          }
        }
        footHandle.update(elapsed, safeDt);
      }

      if (doorAnimT >= 1) {
        if (playerMode === 'exiting_driver' || playerMode === 'exiting_passenger') {
          playerMode = 'on_foot';
          doorCloseDelay = 0;
        } else if (playerMode === 'entering_driver') {
          playerMode = 'driving';
          footGroup.visible = false;
          doorCloseDelay = 0.24;
        } else {
          playerMode = 'passenger';
          footGroup.visible = false;
          doorCloseDelay = 0.24;
        }
      }
      return;
    }

    if (playerMode !== 'on_foot') {
      footGroup.visible = false;
      nearDriverDoor = false;
      nearPassengerDoor = false;
      nearHood = false;
      nearTrunk = false;
      return;
    }

    footGroup.visible = true;
    // Combine touch joystick + desktop WASD/Arrow keys
    let ix = footState.moveX;
    let iy = footState.moveY;
    if (keys['KeyA'] || keys['ArrowLeft']) ix -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) ix += 1;
    if (keys['KeyW'] || keys['ArrowUp']) iy -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) iy += 1;
    const len = Math.hypot(ix, iy);
    if (len > 1) {
      ix /= len;
      iy /= len;
    }
    const wantRun = footState.run || Boolean(keys['ShiftLeft'] || keys['ShiftRight']);
    const moving = len > 0.08;
    const maxSpeed = wantRun ? 4.6 : 1.75;
    const targetSpeed = moving ? maxSpeed * Math.min(1, len) : 0;
    footState.speed = damp(footState.speed, targetSpeed, 10, safeDt);

    if (moving) {
      // Camera-relative movement in XZ (camYaw = 0 looks down -Z)
      const fwdX = -Math.sin(footState.camYaw);
      const fwdZ = -Math.cos(footState.camYaw);
      const rightX = Math.cos(footState.camYaw);
      const rightZ = -Math.sin(footState.camYaw);
      const dirX = rightX * ix + fwdX * (-iy);
      const dirZ = rightZ * ix + fwdZ * (-iy);
      const dirLen = Math.hypot(dirX, dirZ) || 1;
      const nx = dirX / dirLen;
      const nz = dirZ / dirLen;

      const candX = footState.x + nx * footState.speed * safeDt;
      const candZ = footState.z + nz * footState.speed * safeDt;
      const [worldRx, worldRz] = resolveCircleSafe(candX, candZ, 0.46, null, footState.y);
      // Solid Human-vs-Car OBB collision using measured bumper-to-bumper bounds so human NEVER clips into body/wing/bumpers
      const ownCarObb = computeCarObbFromBounds(
        carState.x,
        carState.z,
        carState.yaw,
        activeVehicle?.getBodyBoundsLocal?.() ?? null,
        activeWheelbase,
        activeTrackWidth,
      );
      let [rx, rz] = resolveCircleVsCarObb(worldRx, worldRz, 0.46, ownCarObb);
      // Solid Human-vs-Remote-Car OBB collision so players cannot walk through friends' cars
      const footRemotes = onlineMultiplayer.getRemotePlayersMap();
      if (footRemotes.size > 0) {
        const nowMs = performance.now();
        for (const rec of footRemotes.values()) {
          const st = rec.state;
          const ageSec = Math.max(0, Math.min(0.22, (nowMs - rec.receivedAtMs) / 1000));
          const cx = st.x + rec.vx * ageSec;
          const cz = st.z + rec.vz * ageSec;
          if ((rx - cx) * (rx - cx) + (rz - cz) * (rz - cz) > 8 * 8) continue;
          if (Math.abs(footState.y - st.y) > 2.2) continue;
          [rx, rz] = resolveCircleVsCarObb(rx, rz, 0.46, {
            x: cx,
            z: cz,
            yaw: st.yaw,
            halfWidth: 1.02,
            halfLength: 2.38,
          });
        }
      }
      footState.x = rx;
      footState.z = rz;

      const targetYaw = Math.atan2(-nx, -nz);
      footState.yaw += angleDelta(footState.yaw, targetYaw) * (1 - Math.exp(-12 * safeDt));
    }

    // Keep human continuously balanced solidly on the ground (even when standing still or on ramps/sidewalks)
    const liveFootGround = groundAtSafe(footState.x, footState.z, footState.y);
    if (Number.isFinite(liveFootGround)) {
      const gap = Math.abs(liveFootGround - footState.y);
      footState.y =
        gap > 1.2
          ? liveFootGround
          : damp(footState.y, liveFootGround, 18, safeDt);
    }

    footGroup.position.set(footState.x, footState.y, footState.z);
    footGroup.rotation.set(0, footState.yaw, 0);

    // Hysteresis prevents rapid flickering between walk and run animation at joystick edge
    if (footState.isRunning) {
      if (footState.speed < 2.25) footState.isRunning = false;
    } else if (footState.speed > 2.85) {
      footState.isRunning = true;
    }

    if (footHandle) {
      let stepRes: { stepStrike: boolean } | undefined;
      if (footState.isRunning) {
        stepRes = footHandle.setLocomotionPose('run', clamp(footState.speed / 4.2, 0.55, 1.0), elapsed);
      } else if (footState.speed > 0.14) {
        stepRes = footHandle.setLocomotionPose('walk', clamp(footState.speed / 1.7, 0.35, 1.0), elapsed);
      } else {
        footHandle.setLocomotionPose('idle', 0, elapsed);
      }
      if (stepRes?.stepStrike) {
        carAudioEngine.triggerFootstep(
          surfaceAtSafe(footState.x, footState.z, footState.y),
          footState.isRunning,
        );
      }
      footHandle.update(elapsed, safeDt);
    }

    // Update proximity flags around the parked car
    const pts = getDoorWorldPoints();
    nearDriverDoor = Math.hypot(footState.x - pts.driverDoor.x, footState.z - pts.driverDoor.z) <= 2.15;
    nearPassengerDoor = Math.hypot(footState.x - pts.passengerDoor.x, footState.z - pts.passengerDoor.z) <= 2.15;
    nearHood = Math.hypot(footState.x - pts.hood.x, footState.z - pts.hood.z) <= 2.25;
    nearTrunk = Math.hypot(footState.x - pts.trunk.x, footState.z - pts.trunk.z) <= 2.25;
  };

  const syncSpatialAudio = (
    camera: THREE.PerspectiveCamera,
    touch: TouchControlInput,
    allowInsideCabin: boolean,
  ) => {
    camera.updateMatrixWorld();
    _audCamRight.set(1, 0, 0).transformDirection(camera.matrixWorld).normalize();
    if (activeVehicle?.getAudioAnchorsWorld) {
      activeVehicle.getAudioAnchorsWorld(
        _audExhaustPos,
        _audEnginePos,
        _audCenterPos,
        _audExhaustDir,
      );
    } else {
      const fwdX = -Math.sin(carState.yaw);
      const fwdZ = -Math.cos(carState.yaw);
      _audExhaustDir.set(-fwdX, 0, -fwdZ);
      _audExhaustPos.set(carState.x - fwdX * 2.2, carState.y + 0.36, carState.z - fwdZ * 2.2);
      _audEnginePos.set(carState.x + fwdX * 1.45, carState.y + 0.72, carState.z + fwdZ * 1.45);
      _audCenterPos.set(carState.x, carState.y + 0.65, carState.z);
    }
    const camModeAudio = ((touch.driveCameraIdx % 3) + 3) % 3;
    const insideCabin =
      allowInsideCabin &&
      (playerMode === 'driving' || playerMode === 'passenger') &&
      camModeAudio === 2 &&
      !carState.doorsOpen &&
      !Boolean(touch.roofOpen);
    // Lightweight acoustic probe: detect nearby walls, tight alleys, or inside garage bay
    const inGarageInterior =
      carState.x >= -215 &&
      carState.x <= -145 &&
      carState.z >= 182 &&
      carState.z <= 236;
    let wallHits = 0;
    const probeR = 2.6;
    const probeDist = 5.4;
    const dirsX = [1, -1, 0, 0, 0.707, -0.707];
    const dirsZ = [0, 0, 1, -1, 0.707, -0.707];
    if (worldState) {
      for (let d = 0; d < 6; d++) {
        const px = carState.x + dirsX[d] * probeDist;
        const pz = carState.z + dirsZ[d] * probeDist;
        const [rx, rz] = resolveCircleSafe(px, pz, probeR, null, carState.y);
        if (Math.hypot(rx - px, rz - pz) > 0.12) {
          wallHits++;
        }
      }
    }
    const targetWallRefl = inGarageInterior ? 0.85 : clamp(wallHits / 3.5, 0, 1);
    const targetEnclosure = inGarageInterior ? 0.90 : clamp((wallHits - 2) / 3.0, 0, 0.85);
    carState.wallReflection01 = damp(carState.wallReflection01, targetWallRefl, 6.0, 0.016);
    carState.enclosure01 = damp(carState.enclosure01, targetEnclosure, 5.0, 0.016);

    carAudioEngine.updateSpatialAudio({
      listenerPos: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
      listenerRight: { x: _audCamRight.x, y: _audCamRight.y, z: _audCamRight.z },
      exhaustPos: { x: _audExhaustPos.x, y: _audExhaustPos.y, z: _audExhaustPos.z },
      enginePos: { x: _audEnginePos.x, y: _audEnginePos.y, z: _audEnginePos.z },
      centerPos: { x: _audCenterPos.x, y: _audCenterPos.y, z: _audCenterPos.z },
      exhaustOutDir: { x: _audExhaustDir.x, y: _audExhaustDir.y, z: _audExhaustDir.z },
      insideCabin,
      wallReflection01: carState.wallReflection01,
      enclosure01: carState.enclosure01,
    });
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
        footGroup.visible = false;
        carAudioEngine.updateSpatialAudio(null);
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
          inGear: false,
          gearNumber: 0,
          dt: Math.min(Math.max(dt, 0.004), 0.05),
        });
        syncSpatialAudio(camera, touch, false);
        return;
      }

      if (!footPreloadAttempted) {
        footPreloadAttempted = true;
        ensureFootPedLoaded();
      }

      // When on foot or in door transition, hold car safely still (neutral/parked) while still updating doors/audio/hood/trunk
      if (playerMode === 'driving' || playerMode === 'passenger') {
        const effectiveTouch =
          playerMode === 'passenger'
            ? { ...touch, throttle: 0, brake: true, handbrake: true, steer: 0, boost: false }
            : touch;
        updateCarPhysics(dt, elapsed, playerMode === 'passenger' ? {} : keys, effectiveTouch);
      } else {
        carState.speed = 0;
        carState.velX = 0;
        carState.velZ = 0;
        activeVehicle?.updateAnimation(dt);
        carAudioEngine.update({
          ignition: carState.engineState,
          rpm: carState.engineState === 'running' ? activeSpec.physics.idleRpm || 780 : 0,
          throttle: 0,
          speedKmh: 0,
          slip: 0,
          garageSoftMode: false,
          inGear: false,
          gearNumber: 0,
          outsideView: true,
          ambienceVol: settings.other.ambienceVolume / 100,
          dt: Math.min(Math.max(dt, 0.004), 0.05),
        });
      }

      updateOnFootAndTransitions(dt, elapsed, keys);
      updateCamera(dt, camera, touch);
      syncSpatialAudio(camera, touch, true);
    },
    setActiveCameraPose: (out, camera) => {
      if (currentMode === 'play') {
        const onFootNow = playerMode === 'on_foot' || playerMode === 'exiting_driver' || playerMode === 'exiting_passenger' || playerMode === 'entering_driver' || playerMode === 'entering_passenger';
        out.x = onFootNow ? footState.x : carState.x;
        out.z = onFootNow ? footState.z : carState.z;
        out.camX = camera.position.x;
        out.camZ = camera.position.z;
        out.yaw = onFootNow ? footState.camYaw : carState.camYaw;
        out.carYaw = onFootNow ? footState.yaw : carState.yaw;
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
    unflipVehicle,
    setImpactCallback: (cb) => {
      onWorldImpact = cb;
    },
    enterOrExitVehicle: () => {
      const spdKmh = Math.abs(carState.speed) * 3.6;
      if (playerMode === 'driving') {
        if (spdKmh <= 1.5) {
          startSingleDoorTransition('exiting_driver', 'driver', true);
        }
      } else if (playerMode === 'passenger') {
        if (spdKmh <= 1.5) {
          startSingleDoorTransition('exiting_passenger', 'passenger', true);
        }
      } else if (playerMode === 'on_foot' && nearDriverDoor) {
        startSingleDoorTransition('entering_driver', 'driver', false);
      }
    },
    enterPassengerSeat: () => {
      if (playerMode === 'on_foot' && nearPassengerDoor) {
        startSingleDoorTransition('entering_passenger', 'passenger', false);
      }
    },
    setOnFootMove: (x, y, run) => {
      footState.moveX = clamp(x, -1, 1);
      footState.moveY = clamp(y, -1, 1);
      footState.run = Boolean(run);
    },
    orbitOnFootCamera: (dx, dy) => {
      footState.camYaw -= dx * 0.0055;
      footState.camPitch = clamp(footState.camPitch + dy * 0.0042, 0.06, 0.72);
    },
    toggleHood: () => {
      carState.hoodOpen = !carState.hoodOpen;
      activeVehicle?.setHoodOpen(carState.hoodOpen);
    },
    toggleBoot: () => {
      carState.bootOpen = !carState.bootOpen;
      activeVehicle?.setBootOpen(carState.bootOpen);
    },
    getFuelPortWorld: (
      outPos: THREE.Vector3,
      outNormal?: THREE.Vector3,
      towardWorld?: THREE.Vector3,
    ): boolean => {
      if (activeVehicle?.getFuelPortWorld) {
        return activeVehicle.getFuelPortWorld(outPos, outNormal, towardWorld);
      }
      const sinY = Math.sin(carState.yaw);
      const cosY = Math.cos(carState.yaw);
      const pickRight = (() => {
        if (!towardWorld) return false;
        const lWx = carState.x - 0.92 * cosY + 1.45 * sinY;
        const lWz = carState.z + 0.92 * sinY + 1.45 * cosY;
        const rWx = carState.x + 0.92 * cosY + 1.45 * sinY;
        const rWz = carState.z - 0.92 * sinY + 1.45 * cosY;
        return (
          (rWx - towardWorld.x) ** 2 + (rWz - towardWorld.z) ** 2 <
          (lWx - towardWorld.x) ** 2 + (lWz - towardWorld.z) ** 2
        );
      })();
      const lx = pickRight ? 0.92 : -0.92;
      const lz = 1.45;
      outPos.set(
        carState.x + lx * cosY + lz * sinY,
        carState.y + 0.85,
        carState.z - lx * sinY + lz * cosY,
      );
      if (outNormal) {
        const s = pickRight ? 1 : -1;
        outNormal.set(s * cosY, 0, -s * sinY).normalize();
      }
      return true;
    },
    setFuelCapOpen: (open: boolean) => {
      carState.fuelCapHoldTimer = open ? Math.max(carState.fuelCapHoldTimer, 1.5) : 0;
      activeVehicle?.setFuelCapOpen?.(open);
    },
    setRefuelingActive: (active: boolean) => {
      if (active && carState.fuelLevel >= 99.9) {
        carState.isRefueling = false;
        carState.fuelNotice = 'Tank is already full (100%)';
        carState.fuelNoticeTimer = 2.2;
        return;
      }
      if (active && !carState.isRefueling) {
        carState.fuelLitersSession = 0;
        carState.fuelCostSession = 0;
        carState.fuelCapHoldTimer = 2.0;
        activeVehicle?.setFuelCapOpen?.(true);
      } else if (!active && carState.isRefueling) {
        carState.fuelCapHoldTimer = 1.6;
        writeCarFuelLevel(activeSpec.id, carState.fuelLevel);
      }
      carState.isRefueling = active;
    },
    buyEmergencyFuel: (): number => {
      if (carState.fuelLevel >= 99.5) return 0;
      const before = carState.fuelLevel;
      carState.fuelLevel = Math.min(100, before + 30);
      writeCarFuelLevel(activeSpec.id, carState.fuelLevel);
      const added = Math.round(carState.fuelLevel - before);
      carState.fuelNotice = `Emergency Canister +${added}% Fuel`;
      carState.fuelNoticeTimer = 2.5;
      return added;
    },
    setCarWashLocked: (locked: boolean, progress01 = 0, cleanComplete = false) => {
      carState.isWashing = locked;
      carState.carWashLocked = locked;
      if (locked) {
        carState.speed = 0;
        carState.engineState = 'off';
        carState.rpm = 0;
        // Smoothly wash dirt off toward 0% during the animated cycle
        const nextDirt = Math.max(0, carState.dirtLevel * (1 - Math.min(1, progress01)));
        carState.dirtLevel = nextDirt;
        activeVehicle?.setDirtLevel?.(nextDirt / 100);
        carState.lastAppliedDirtVis = Math.round(nextDirt);
      } else if (cleanComplete) {
        carState.dirtLevel = 0;
        carState.lastAppliedDirtVis = 0;
        activeVehicle?.setDirtLevel?.(0);
        writeCarDirtLevel(activeSpec.id, 0);
        carState.fuelNotice = 'Car Wash Complete! Start engine & drive out';
        carState.fuelNoticeTimer = 3.2;
      }
    },
    summonCarNearPlayer: () => {
      if (playerMode === 'on_foot') {
        _ptWorld.set(footState.x - Math.sin(footState.yaw) * 3.4, 0, footState.z - Math.cos(footState.yaw) * 3.4);
        teleportPlayer(_ptWorld.x, _ptWorld.z, footState.yaw);
      }
    },
    teleportPlayer,
    resetDriveCamera,
    getPlayerStatus: () => {
      const onFootNow = playerMode === 'on_foot' || playerMode === 'exiting_driver' || playerMode === 'exiting_passenger' || playerMode === 'entering_driver' || playerMode === 'entering_passenger';
      return {
        inVehicle: playerMode === 'driving' || playerMode === 'passenger',
        nearVehicle: Math.hypot(footState.x - carState.x, footState.z - carState.z) <= 4.5,
        playerMode,
        nearDriverDoor,
        nearPassengerDoor,
        nearHood,
        nearTrunk,
        hoodOpen: carState.hoodOpen,
        bootOpen: carState.bootOpen,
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
          hasActiveAeroWing: false,
          hasConvertibleRoof: false,
          hasFlyingWings: false,
          hasBounceSuspension: false,
          hasValvedExhaust: false,
          hasOnePedalEv: false,
          hasVtecBoost: false,
          hasDriftMode: false,
        },
        speedKmh: Math.round(Math.abs(carState.speed) * 3.6),
        rpm: Math.round(carState.rpm),
        redlineRpm: Math.round(cachedEffSpecs.maxRpm || activeSpec.physics.redlineRpm || 7200),
        throttle: clamp(carState.prevThrottleInput, 0, 1),
        braking: carState.brakePressure > 0.08,
        gearLabel: carState.gearLabel,
        maxGears:
          activeSpec.physics.isElectric || activeSpec.physics.engineProfile === 'polestar_4_ev'
            ? 1
            : clamp(cachedEffSpecs.upgrade.gearCount || activeSpec.physics.gears || 8, 5, 8),
        isFlipped: carState.isFlipped,
        wheelSteerRad: carState.wheelSteerRad,
        // Always broadcast the CAR's true pose so stepping outside never makes the car walk like a human!
        x: carState.x,
        y: carState.y,
        z: carState.z,
        yaw: carState.yaw,
        bodyPitch: carState.bodyPitch,
        bodyRoll: carState.bodyRoll,
        exhaustFlame: clamp(carState.exhaustFlame, 0, 1),
        tireSmoke: clamp(Math.max(carState.slipRatio, carState.rearWheelSpinSlip), 0, 1),
        doorsOpen: carState.doorsOpen,
        onFoot: onFootNow,
        footX: footState.x,
        footY: footState.y,
        footZ: footState.z,
        footYaw: footState.yaw,
        footSpeed: footState.speed,
        hitSeq: carState.hitSeq,
        hitSeverity: carState.lastHitSeverity,
        fuelLevel: carState.fuelLevel,
        isRefueling: carState.isRefueling,
        fuelLitersSession: carState.fuelLitersSession,
        fuelCostSession: carState.fuelCostSession,
        fuelNotice: carState.fuelNotice,
        dirtLevel: carState.dirtLevel,
        isWashing: carState.isWashing,
        carWashLocked: carState.carWashLocked,
      };
    },
    getTrafficPositions: () => [],
    getParktronicDistances,
    getFocusPoint: () => {
      const onFootNow = playerMode === 'on_foot' || playerMode === 'exiting_driver' || playerMode === 'exiting_passenger' || playerMode === 'entering_driver' || playerMode === 'entering_passenger';
      return { x: onFootNow ? footState.x : carState.x, z: onFootNow ? footState.z : carState.z };
    },
    dispose: () => {
      actorsDisposed = true;
      unsubExhaustCrack();
      unsubProfile();
      if (footHandle) {
        footGroup.remove(footHandle.root);
        footHandle.dispose();
        footHandle = null;
      }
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
      skidMats.road.dispose();
      skidMats.sidewalk.dispose();
      skidMats.grass.dispose();
      skidMats.gravel.dispose();
      activeVehicle?.dispose();
      carAudioEngine.updateSpatialAudio(null);
      carAudioEngine.dispose();
    },
  };
  return actorsHandle;
}
