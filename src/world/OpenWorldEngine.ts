import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getGaragePadFloorY, type CityId } from '../all_world/mountAllWorld';
import { AmbientVoicesEngine, type VoiceCaption } from './ambientVoices';
import { buildAtmosphere, type AtmosphereHandle, type WeatherMode } from './buildAtmosphere';
import {
  buildGarageSurroundings,
  GARAGE_LEFT_BAY_START,
  sampleGarageArrivalPath,
  type GarageSurroundingsHandle,
} from './buildGarageSurroundings';
import { GarageAiDriver, resolveGarageCarCollision } from './garageDriverBrain';
import {
  streamCustomDistricts,
  type CustomDistrictsHandle,
} from './customDistrictAssets';
import {
  buildHighwayPortalGantries,
  detectCityIdAt,
  findNearbyHighwaySign,
  type HighwayGantryGroupHandle,
} from './cityHighwayNetwork';
import {
  computeEffectiveDrawDistance,
  computeTargetRenderPixelRatio,
  getDeviceDrawDistanceProfile,
} from './renderClarity';
import { isSmartTvEnvironment } from './tvRemoteProtocol';
import {
  detectSoftwareGlRendererString,
  formatTvGraphicsError,
  getWebGLInitAttempts,
  hasWebGL2Support,
  setForcedSmartTvMode,
  TV_MAX_FRAMEBUFFER_WIDTH,
  TV_MAX_FRAMEBUFFER_HEIGHT,
} from './tvGraphicsProfile';
import {
  isChunkVisibleFromCamera,
  isDistrictVisibleFromCamera,
} from './districtGeometryHelpers';
import {
  computeTargetCameraFov,
  computeWorkshopSideCameraDistance,
  getGarageShowcaseView,
  getUpgradeBayCameraPreset,
  shouldReapplyGarageFraming,
} from './cameraFraming';
import { carAudioEngine } from './carAudioEngine';
import { computeSolarState } from './cityLayoutMath';
import {
  getGameSettings,
  subscribeGameSettings,
  updateGameSettings,
  type GameSettings,
  type TimeLightingPreset,
} from './gameSettings';
import {
  getCatalogVehicles,
  getEffectiveVehicleSpecs,
  getOwnedVehicles,
  getSelectedVehicleSpec,
  resolveEngineProfileForVehicle,
  ENGINE_SOUND_PACKS,
  SILENT_VEHICLE_AUDIO_CLIPS,
  subscribeGarageVehicles,
  type GarageVehicleSpec,
  type VehicleVinylLayer,
} from './garageVehicles';
import {
  createOpenWorldActors,
  type OpenWorldActorsHandle,
  type PlayerMode,
  type TouchControlInput,
  type TrafficDotInfo,
} from './openWorldActors';
import type { OpenGeoWorldCityEntry } from './openGeoWorldTiles';
import {
  createOpenWorldState,
  type OpenWorldMapData,
  type OpenWorldStateHandle,
} from './openWorldState';
import {
  cloneVehicleSceneWithUniqueMaterials,
  collectVehicleExteriorMaterials,
  createExhaustFlameRig,
  createVehicleTuningController,
  evictVehicleGltfCache,
  loadVehicleGltfCached,
  releaseVehicleGltfUse,
  retainVehicleGltfUse,
  rigVehicleWheelsAndParts,
  setupVehicleLightsController,
  type ExhaustFlameRig,
  type VehicleTuningController,
} from './playerVehicleManager';
import { computeWheelGroundShock } from './vehicleStability';
import {
  computeCabinSeatSpec,
  computeSteeringWheelSpinRad,
  inspectSteeringWheelRig,
  type DriverDynamicsState,
  type SeatedDriverMount,
} from './driverAvatars';
import { createModularSeatedDriverMount } from './modularWorldDriver';
import { createWorldTextures, type WorldTextureSet } from './proceduralTextures';
import { installCascadeShadowChunk } from './shadowCascade';
import { onlineMultiplayer } from './onlineMultiplayer';
import { RemotePlayersManager } from './remotePlayersManager';
import { clearWorldMapCache } from './worldMapRenderer';
import {
  getStoredVehicleThumbnail,
  setStoredVehicleThumbnail,
} from './vehicleThumbnails';
import {
  DEFAULT_DRIVE_CAPABILITIES,
  type DriveTrainMode,
  type EngineIgnitionState,
  type VehicleCapabilities,
} from './vehicleCapabilities';
import {
  CAMERA_PRESETS,
  CUSTOM_DISTRICTS,
  describeCameraContext,
  GARAGE_SHOWCASE_VIEWS,
  SAVED_GARAGE_CONFIG,
  terrainHeightAt,
  type WorldZoneId,
} from './worldLayout';

export type TimeMode = 'auto' | 'golden' | 'day' | 'sunset' | 'night';
export type CarUpgradePhase = 'idle' | 'opening_door' | 'driving_in' | 'closing_door' | 'ready';

export interface WorldStats {
  loaded: boolean;
  loadProgress: number;
  connectionPaused: boolean;
  districtsLoaded: number;
  districtsTotal: number;
  peopleCount: number;
  timeOfDay: number;
  timeMode: TimeMode;
  weather: WeatherMode;
  voicesEnabled: boolean;
  voicesDesired: boolean;
  caption: VoiceCaption | null;
  currentArea: string;
  activeZone: WorldZoneId;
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
  gearLabel: string;
  maxGears?: number;
  isFlipped?: boolean;
  driveTrain: DriveTrainMode;
  wheelSteerRad: number;
  freeCam: boolean;
  mapRevision: number;
  carUpgradePhase: CarUpgradePhase;
  fuelLevel: number;
  isRefueling: boolean;
  nearGasBay: boolean;
  nearGasStationName: string;
  nearestGasStationDistM: number;
  nozzleConnected: boolean;
  fuelLitersSession: number;
  fuelCostSession: number;
  fuelNotice: string | null;
  gasParkHint?: string | null;
  dirtLevel?: number;
  nearCarWash?: boolean;
  isWashing?: boolean;
  carWashProgress?: number;
  carWashLabel?: string;
  nearestCarWashDistM?: number;
  carWashCanStart?: boolean;
}

export interface CameraPose {
  x: number;
  z: number;
  camX: number;
  camZ: number;
  yaw: number;
  carYaw?: number;
}

export interface OpenWorldListeners {
  onStatsChange: (stats: WorldStats) => void;
  onContextLost: (lost: boolean) => void;
  onError: (msg: string) => void;
  forceSmartTv?: boolean;
  skipInitialShowroom?: boolean;
}

const _camFlyPos = new THREE.Vector3();
const _camFlyTarget = new THREE.Vector3();
const _forwardXZ = new THREE.Vector3();
const _rightXZ = new THREE.Vector3();
const _tmpHoodQuat = new THREE.Quaternion();
const _tmpAxisX = new THREE.Vector3(1, 0, 0);
const _fuelPortPos = new THREE.Vector3();
const _fuelPortNormal = new THREE.Vector3();

interface CachedShowroomRig {
  modelUrl: string;
  wrapper: THREE.Group;
  tuning: VehicleTuningController;
  exhaustRig: ExhaustFlameRig;
  driverMount: SeatedDriverMount;
  updateDriver: (steerRad: number, elapsed: number, dt: number) => void;
  exhaustTipCount: number;
  hoodBone: THREE.Object3D | null;
  hoodBaseQuat: THREE.Quaternion | null;
  hoodLocalAxis: THREE.Vector3;
  hoodAngleSign: number;
  arrival: {
    active: boolean;
    elapsed: number;
    duration: number;
    lastX: number;
    lastZ: number;
    lastYaw: number;
    wheelRollAngle: number;
    steerRad: number;
    applyPose: (u: number, speedMs: number, rollAngle: number, steerRad: number, brakePitch: number, braking: boolean, parked: boolean, reversing?: boolean) => void;
    setWorldPose: (px: number, pz: number, yaw: number, rollAngle: number, steerRad: number, brakePitch: number, braking: boolean, py?: number, reversing?: boolean) => void;
  };
  refreshPose: () => void;
  setCustomPose: (px: number, py: number, pz: number, yaw: number) => void;
  updateSkeletons: () => void;
}

const LINEAR_TO_SRGB_LUT = (() => {
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const lin = i / 255;
    const srgb =
      lin <= 0.0031308
        ? lin * 12.92
        : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055;
    lut[i] = Math.min(255, Math.max(0, Math.round(srgb * 255)));
  }
  return lut;
})();

export class OpenWorldEngine {
  private container: HTMLElement;
  private listeners: OpenWorldListeners;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  private textures: WorldTextureSet;
  private atmosphere: AtmosphereHandle;
  private garageSurroundings: GarageSurroundingsHandle;
  private showroomGroundY: number = SAVED_GARAGE_CONFIG.bayEntry.y;
  private voices: AmbientVoicesEngine;
  private maxAnisotropy: number;
  private customDistricts: CustomDistrictsHandle | null = null;
  private lastGarageMountRetryAt = 0;
  private openWorldState: OpenWorldStateHandle | null = null;
  private openWorldActors: OpenWorldActorsHandle | null = null;
  private remotePlayers: RemotePlayersManager | null = null;
  private onlineRoomActive = false;
  private activeCityId: CityId | null = null;
  private mountCitySeq = 0;
  private highwayGantries: HighwayGantryGroupHandle | null = null;
  private readonly fallbackAtmoMat = new THREE.MeshStandardMaterial();
  private carWashFrame = {
    nearCarWash: false,
    insideCarWash: false,
    canWash: false,
    isWashing: false,
    washProgress01: 0,
    washLocked: false,
    nearestSiteId: 'nyc_wash',
    nearestSiteLabel: 'Midtown Wash',
    nearestSiteDistM: 9999,
    washCompletedJustNow: false,
  };
  private gasStationFrame = {
    nearestStationName: 'I-95 Fuel Plaza',
    nearestStationDistM: 1000,
    nearBay: null as null | {
      stationId: string;
      stationName: string;
      bayIndex: number;
      bayX: number;
      bayZ: number;
      distM: number;
      nozzleConnected: boolean;
    },
    parkHint: null as string | null | undefined,
  } as {
    nearestStationName: string;
    nearestStationDistM: number;
    nearBay: null | {
      stationId: string;
      stationName: string;
      bayIndex: number;
      bayX: number;
      bayZ: number;
      distM: number;
      nozzleConnected: boolean;
    };
    parkHint?: string | null;
  };

  private isIOS =
    typeof navigator !== 'undefined' &&
    (/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  private isAndroid =
    !this.isIOS && typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
  private isSmartTv = isSmartTvEnvironment();
  private isMobile =
    this.isIOS ||
    this.isAndroid ||
    this.isSmartTv ||
    (typeof navigator !== 'undefined' && /Mobi/i.test(navigator.userAgent));
  private timeMode: TimeMode = 'day';
  private timeOfDay = 12.5;
  private weather: WeatherMode = 'clear';
  private activeZone: WorldZoneId;
  private currentArea: string;
  private peopleCount = 0;
  private loadProgress = 1;
  private connectionPaused = false;
  private isLoaded = false;
  private districtsLoaded = 0;
  private overlayVisible = true;
  private menuPaused = false;
  private bgResumeTimerId: number | null = null;
  private isPageHidden = typeof document !== 'undefined' ? document.hidden : false;
  private isContextLost = false;
  private mapRevision = 0;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private outdoorEnvRT: THREE.WebGLRenderTarget | null = null;
  private previewRT: THREE.WebGLRenderTarget | null = null;
  private previewCam: THREE.PerspectiveCamera | null = null;
  private previewPixels: Uint8Array | null = null;
  private previewCanvas: HTMLCanvasElement | null = null;
  private thumbInFlight = new Map<string, Promise<string | null>>();

  private voicesDesired = false;
  private voicesUnlocked = true;
  private caption: VoiceCaption | null = null;

  private isFlying = false;
  private isUserInteracting = false;
  private garageLocked = true;
  private freeCam = false;
  private garageViewIdx = 0;
  private keys: Record<string, boolean> = {};
  private touchControl: TouchControlInput = {
    moveX: 0,
    moveY: 0,
    steer: 0,
    throttle: 0,
    brake: false,
    handbrake: false,
    boost: false,
    sportMode: true,
    driftAssist: true,
    cruiseControl: false,
    gear: getGameSettings().car.automatic ? 'D' : 'N',
    manualGear: 1,
    driveCameraIdx: 0,
    lowBeam: false,
    highBeam: false,
    leftSignal: false,
    rightSignal: false,
    hazard: false,
    driveTrain: getSelectedVehicleSpec().drivetrain === 'AWD' ? 'AWD' : '2H',
    doorsOpen: false,
    hoodOpen: false,
    bootOpen: false,
    sprint: false,
    jump: false,
  };

  private showroomGroup: THREE.Group | null = null;
  private showroomCurrentUrl: string | null = null;
  private showroomVehicleId: string | null = null;
  private lastShowroomPoseSig = '';
  private lastShowroomAudioSig = '';
  private lastActiveVehicleId: string | null = null;
  private showroomExhaustTipCount: number | null = null;
  private showroomRigCache = new Map<string, CachedShowroomRig>();
  private showroomBuildInFlight = new Map<string, Promise<CachedShowroomRig>>();
  private sideThumbCache = new Map<string, string>();
  private pendingActiveVehicleSpec: GarageVehicleSpec | null = null;
  private bgPrewarmStarted = false;
  private showroomLoadSeq = 0;
  private pendingShowroomArrival = true;
  private arrivalSoundPlayed = false;
  private garageArrivalStage:
    | 'opening_door'
    | 'starting_engine'
    | 'driving_out'
    | 'closing_door'
    | 'parked' = 'opening_door';
  private garageArrivalStageTimer = 0;
  private garageDoorCloseStarted = false;
  private showroomArrival: CachedShowroomRig['arrival'] | null = null;
  private carUpgradePhase: CarUpgradePhase = 'idle';
  private upgradeSeq: {
    elapsed: number;
    duration: number;
    doorWaitElapsed: number;
    lastX: number;
    lastZ: number;
    lastYaw: number;
    wheelRollAngle: number;
    steerRad: number;
    startCamPos: THREE.Vector3;
    startCamTarget: THREE.Vector3;
  } | null = null;
  private upgradeBayLight: THREE.PointLight | null = null;
  private upgradeBayKeyLight: THREE.DirectionalLight | null = null;
  private upgradeBayKeyTarget: THREE.Object3D | null = null;
  private showroomTuning: VehicleTuningController | null = null;
  private showroomBodyKitThumbsCache = new Map<string, Record<string, string>>();
  private showroomExhaustRig: ExhaustFlameRig | null = null;
  private showroomDriverMount: SeatedDriverMount | null = null;
  private showroomDriverTick: ((steerRad: number, elapsed: number, dt: number) => void) | null = null;
  private showroomLastSteerRad = 0;
  private showroomRevHeld = false;
  private showroomEquipRevRemaining = 0;
  private showroomRevRpm = 780;
  private showroomRevPrevThrottle = 0;
  private showroomRevFlame = 0;
  private showroomRevHeat = 0;
  private showroomRevFlameHold = 0;
  private showroomRevLastPopAt = 0;
  private showroomRevPopSeq = 0;
  private showroomHoodState: {
    bone: THREE.Object3D | null;
    baseQuat: THREE.Quaternion | null;
    localAxis: THREE.Vector3;
    angleSign: number;
    target: number;
    current: number;
  } = {
    bone: null,
    baseQuat: null,
    localAxis: new THREE.Vector3(1, 0, 0),
    angleSign: -1,
    target: 0,
    current: 0,
  };
  private showroomSteerPreviewTarget = 0;
  private showroomSteerPreviewCurrent = 0;
  private showroomUpgradeTab: string | null = null;
  private showroomRefreshPose: (() => void) | null = null;
  private showroomSetCustomPose: ((px: number, py: number, pz: number, yaw: number) => void) | null = null;

  private inExteriorWorkshop = false;
  private workshopScene: THREE.Scene | null = null;
  private workshopGroup: THREE.Group | null = null;
  private workshopEnvRT: THREE.WebGLRenderTarget | null = null;
  private workshopFloorY = 0.01;
  private workshopCarPos = new THREE.Vector3(0, 0.01, 4.65);
  private workshopSavedCamPos = new THREE.Vector3();
  private workshopSavedCamTarget = new THREE.Vector3();
  private workshopExitToken = 0;
  private workshopEnterPromise: Promise<boolean> | null = null;
  private workshopViewMode: 'side_both' | 'top' | 'front' | 'rear' = 'side_both';
  private garageAiDriver: GarageAiDriver | null = null;
  private lastGarageDistrictCullAt = -1;
  private lastGarageAtmoSyncAt = -1;

  private clock = new THREE.Clock();
  private frameId = 0;
  private lastUiEmit = 0;
  private lastEnvCheck = 0;
  private lastResizeAspect = 0;
  private lastViewportW = 0;
  private lastViewportH = 0;
  private lastGarageWorldSyncAt = -1;
  private resizeRafId = 0;
  private resizeTimerIds: number[] = [];
  private disposed = false;

  private currentSettings: GameSettings = getGameSettings();
  private lastAppliedTimePreset: TimeLightingPreset = this.currentSettings.graphics.timePreset;
  private lastAppliedPixelRatio = -1;
  private lastStatsSig = '';
  private unsubscribeSettings: (() => void) | null = null;
  private unsubscribeGarage: (() => void) | null = null;
  private unsubscribeExhaustCrack: (() => void) | null = null;
  private measuredFps = 60;
  private fpsAccumMs = 0;
  private fpsFrames = 0;
  private lastLoopTickMs = 0;
  private lastFrameRenderedMs = 0;

  constructor(container: HTMLElement, listeners: OpenWorldListeners) {
    this.container = container;
    this.listeners = listeners;
    this.isSmartTv = Boolean(listeners.forceSmartTv || isSmartTvEnvironment());
    if (this.isSmartTv) {
      this.isMobile = true;
    }
    setForcedSmartTvMode(this.isSmartTv);
    this.unsubscribeExhaustCrack = carAudioEngine.onExhaustCrack((intensity) => {
      if (this.disposed || !this.showroomUpgradeTab?.startsWith('tuning')) return;
      this.showroomRevFlame = Math.max(
        this.showroomRevFlame,
        Math.min(1.0, 0.55 + intensity * 0.42),
      );
      this.showroomRevFlameHold = Math.max(
        this.showroomRevFlameHold,
        0.045 + intensity * 0.035,
      );
    });

    // Clean any prior children in container to prevent duplicate canvas leaks
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    const initialViewportW =
      container.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 800) || 800;
    const initialViewportH =
      container.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 600) || 600;
    this.lastViewportW = initialViewportW;
    this.lastViewportH = initialViewportH;

    // Create WebGLRenderer using safe fallback tiers (pre-acquire WebGL2 context so TV drivers never reject context attributes).
    let createdRenderer: THREE.WebGLRenderer | null = null;
    let lastInitError: unknown = null;
    const initAttempts = getWebGLInitAttempts({
      isSmartTv: this.isSmartTv,
      isMobile: this.isMobile,
      isIOS: this.isIOS,
    });
    for (const attempt of initAttempts) {
      let canvas: HTMLCanvasElement | null = null;
      let acquiredGl: WebGL2RenderingContext | null = null;
      let creationStatusMsg = '';
      const onCreateError = (e: Event) => {
        const msg = (e as WebGLContextEvent).statusMessage;
        if (msg) creationStatusMsg = msg;
      };
      try {
        canvas = document.createElement('canvas');
        canvas.addEventListener('webglcontextcreationerror', onCreateError, false);
        if (attempt.initialSize) {
          canvas.width = attempt.initialSize[0];
          canvas.height = attempt.initialSize[1];
        } else if (this.isSmartTv) {
          canvas.width = TV_MAX_FRAMEBUFFER_WIDTH;
          canvas.height = TV_MAX_FRAMEBUFFER_HEIGHT;
        } else {
          canvas.width = Math.min(1920, initialViewportW);
          canvas.height = Math.min(1080, initialViewportH);
        }

        if (attempt.attachToDomFirst) {
          canvas.style.width = '100%';
          canvas.style.height = '100%';
          container.appendChild(canvas);
        }

        if (attempt.rawContext || attempt.contextAttributes) {
          acquiredGl = (
            attempt.rawContext
              ? canvas.getContext('webgl2')
              : canvas.getContext('webgl2', attempt.contextAttributes)
          ) as WebGL2RenderingContext | null;
          if (!acquiredGl || acquiredGl.isContextLost()) {
            throw new Error(
              creationStatusMsg || `WebGL2 context rejected (${attempt.label})`,
            );
          }
        }

        const candidate = new THREE.WebGLRenderer({
          canvas,
          context: acquiredGl ?? undefined,
          ...attempt.options,
        });
        const testGl = candidate.getContext();
        if (!testGl || testGl.isContextLost()) {
          candidate.dispose();
          throw new Error(creationStatusMsg || 'WebGL context unavailable');
        }
        canvas.removeEventListener('webglcontextcreationerror', onCreateError, false);
        createdRenderer = candidate;
        break;
      } catch (err) {
        lastInitError = err;
        if (acquiredGl) {
          try {
            acquiredGl.getExtension('WEBGL_lose_context')?.loseContext();
          } catch {
            // Ignore context loss error
          }
        }
        if (canvas) {
          canvas.removeEventListener('webglcontextcreationerror', onCreateError, false);
          canvas.width = 0;
          canvas.height = 0;
          if (canvas.parentNode === container) {
            container.removeChild(canvas);
          }
        }
      }
    }
    if (!createdRenderer) {
      throw new Error(
        formatTvGraphicsError({
          err: lastInitError,
          isSmartTv: this.isSmartTv,
          hasWebGL2: hasWebGL2Support(),
        }),
      );
    }
    this.renderer = createdRenderer;

    this.isSoftwareGl = (() => {
      if (this.isIOS) return false;
      try {
        const gl = this.renderer.getContext();
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) ?? '');
        return detectSoftwareGlRendererString(gpu);
      } catch {
        return false;
      }
    })();

    if (!this.isSoftwareGl && !this.isMobile) {
      installCascadeShadowChunk(2);
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && !this.isSmartTv;
    this.renderer.shadowMap.type =
      this.isMobile || this.isIOS ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.lastViewportW = width;
    this.lastViewportH = height;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.imageRendering = 'auto';
    container.appendChild(this.renderer.domElement);

    const maxAnisotropy = this.isSmartTv
      ? 1
      : Math.min(this.renderer.capabilities.getMaxAnisotropy(), 8);
    this.maxAnisotropy = maxAnisotropy;

    this.scene = new THREE.Scene();
    if (this.isSmartTv) {
      // Skip PMREMGenerator cubemap render targets on Smart TVs (saves huge GPU VRAM on LG webOS / TV browsers).
      // Bright neutral fill lights keep cars and garage readable without floating-point env cubemaps.
      this.envRT = null;
      this.outdoorEnvRT = null;
      this.scene.environment = null;
      const tvAmbient = new THREE.AmbientLight(0xf3f7fc, 0.88);
      const tvHemi = new THREE.HemisphereLight(0xf8fbff, 0x4b5563, 0.92);
      this.scene.add(tvAmbient, tvHemi);
    } else {
      try {
        const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
        pmremGenerator.compileEquirectangularShader();
        const envScene = new RoomEnvironment();
        this.envRT = pmremGenerator.fromScene(envScene, 0.015);
        envScene.dispose();

        // High-contrast sunlit sky + bright cloud strips + crisp city skyline reflection band
        // baked ONCE at startup into PMREM (zero per-frame GPU cost) so car paint gleams cleanly
        const outdoorEnvScene = new THREE.Scene();
        const outdoorSkyGeo = new THREE.SphereGeometry(20, 32, 20);
        const outdoorSkyMat = new THREE.ShaderMaterial({
          side: THREE.BackSide,
          depthWrite: false,
          vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
          fragmentShader: `
          varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            float y = d.y;
            float az = atan(d.z, d.x);
            vec3 zenith = vec3(0.14, 0.42, 0.92);
            vec3 horizon = vec3(0.86, 0.93, 1.0);
            vec3 ground = vec3(0.22, 0.24, 0.28);
            vec3 col = y >= 0.0
              ? mix(horizon, zenith, pow(clamp(y, 1e-4, 1.0), 0.48))
              : mix(vec3(0.55, 0.58, 0.62), ground, smoothstep(0.0, -0.32, y));
            float cloudBand = smoothstep(0.12, 0.22, y) * (1.0 - smoothstep(0.32, 0.56, y));
            float cloudWave = sin(az * 3.0 + 0.4) * 0.5 + 0.5;
            float cloudWave2 = sin(az * 7.0 - 1.1) * 0.5 + 0.5;
            col = mix(col, vec3(0.95, 0.97, 1.0), cloudBand * smoothstep(0.35, 0.8, cloudWave * 0.65 + cloudWave2 * 0.35) * 0.72);
            float skylineH = 0.025 + 0.075 * step(0.18, fract(sin(floor(az * 10.0) * 12.9898) * 43758.5453)) * (0.4 + 0.6 * abs(sin(floor(az * 10.0) * 2.1)));
            if (y > -0.02 && y < skylineH) {
              float towerTone = 0.20 + 0.16 * fract(sin(floor(az * 10.0) * 78.233) * 43758.5453);
              col = vec3(towerTone, towerTone * 1.08, towerTone * 1.22);
            }
            float sunDot = max(dot(d, normalize(vec3(0.55, 0.68, 0.48))), 0.0);
            col += vec3(1.15, 1.08, 0.96) * pow(max(sunDot, 1e-4), 28.0) * 1.15;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        });
        const outdoorSkyMesh = new THREE.Mesh(outdoorSkyGeo, outdoorSkyMat);
        outdoorEnvScene.add(outdoorSkyMesh);
        this.outdoorEnvRT = pmremGenerator.fromScene(outdoorEnvScene, 0.008);
        outdoorSkyGeo.dispose();
        outdoorSkyMat.dispose();

        this.scene.environment = this.envRT.texture;
        this.scene.environmentIntensity = this.isMobile || this.isIOS ? 0.82 : 0.68;
        pmremGenerator.dispose();
      } catch (envErr) {
        console.warn('[OpenWorldEngine] Skipping PMREM environment baking on constrained GPU:', envErr);
        this.envRT = null;
        this.outdoorEnvRT = null;
      }
    }

    const startAspect = width / Math.max(height, 1);
    this.lastResizeAspect = startAspect;
    const startFov = this.computeTargetFov(startAspect);
    const drawProfile = getDeviceDrawDistanceProfile({
      isSmartTv: this.isSmartTv,
      isIOS: this.isIOS,
      isAndroid: this.isAndroid,
    });
    this.camera = new THREE.PerspectiveCamera(startFov, startAspect, 0.6, drawProfile.cameraFar);
    const startPreset = CAMERA_PRESETS[0];
    const startView = getGarageShowcaseView(0, startAspect);
    this.activeZone = startPreset.id;
    this.currentArea = startPreset.label;
    this.camera.position.set(startView.position.x, startView.position.y, startView.position.z);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(startView.target.x, startView.target.y, startView.target.z);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.075;
    this.controls.rotateSpeed = 0.85;
    this.controls.panSpeed = 1.1;
    this.controls.zoomSpeed = 1.15;
    this.controls.screenSpacePanning = false;
    this.applyCameraControlConstraints();
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.isFlying = false;
      this.isUserInteracting = true;
      this.unlockAudioOnGesture();
    });
    this.controls.addEventListener('end', () => {
      this.isUserInteracting = false;
    });

    this.voices = new AmbientVoicesEngine((caption) => {
      if (this.disposed) return;
      this.caption = caption;
      this.emitStats(true);
    });

    this.textures = createWorldTextures(maxAnisotropy, this.isSmartTv);
    this.atmosphere = buildAtmosphere(this.scene, this.isSoftwareGl);

    if (listeners.skipInitialShowroom && this.isSmartTv) {
      const emptyRoot = new THREE.Group();
      emptyRoot.visible = false;
      this.garageSurroundings = { root: emptyRoot, dispose: () => {} };
    } else {
      this.garageSurroundings = buildGarageSurroundings(
        this.maxAnisotropy,
        this.isMobile || this.isIOS || this.isSoftwareGl,
      );
      this.scene.add(this.garageSurroundings.root);
    }

    this.bindEvents();
    this.applyGameSettings(this.currentSettings, true);
    this.unsubscribeSettings = subscribeGameSettings((next) => {
      this.applyGameSettings(next, false);
    });
    this.unsubscribeGarage = subscribeGarageVehicles(() => {
      this.syncShowroomTuning();
      if (!this.garageLocked) {
        this.openWorldActors?.refreshTuning();
      }
    });
    if (typeof window !== 'undefined') {
      (window as unknown as { __engine?: unknown }).__engine = this;
    }
    this.emitStats(true);
    void this.initAsyncAssets();
  }

  private getTargetPixelRatio(): number {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const viewportWidth =
      this.lastViewportW ||
      this.container?.clientWidth ||
      (typeof window !== 'undefined' ? window.innerWidth : 0);
    const viewportHeight =
      this.lastViewportH ||
      this.container?.clientHeight ||
      (typeof window !== 'undefined' ? window.innerHeight : 0);
    return computeTargetRenderPixelRatio({
      devicePixelRatio: dpr,
      isSoftwareGl: this.isSoftwareGl,
      isIOS: this.isIOS,
      isMobile: this.isMobile,
      isSmartTv: this.isSmartTv,
      garageLocked: this.garageLocked,
      resolutionPercent: this.currentSettings.graphics.resolution,
      viewportWidth,
      viewportHeight,
    });
  }

  private shadowFrameCount = 0;
  private lastMobileShadowCamX = Infinity;
  private lastMobileShadowCamZ = Infinity;

  private updateGarageShadowMode(dirty = false): void {
    this.renderer.shadowMap.autoUpdate = false;
    if (this.isSoftwareGl || !this.renderer.shadowMap.enabled) {
      return;
    }
    const isMobileLike = this.isMobile || this.isIOS;
    const isMovingInGarage =
      !isMobileLike &&
      !this.inExteriorWorkshop &&
      this.garageLocked &&
      (Boolean(this.showroomArrival?.active) ||
        this.garageArrivalStage === 'opening_door' ||
        this.garageArrivalStage === 'closing_door' ||
        this.carUpgradePhase === 'opening_door' ||
        this.carUpgradePhase === 'driving_in' ||
        this.carUpgradePhase === 'closing_door');
    const shouldUpdate = !this.garageLocked || isMovingInGarage;
    if (shouldUpdate) {
      this.shadowFrameCount++;
      const cadence = isMobileLike ? 30 : 3;
      if (dirty) {
        this.renderer.shadowMap.needsUpdate = true;
        this.lastMobileShadowCamX = this.camera.position.x;
        this.lastMobileShadowCamZ = this.camera.position.z;
      } else if (this.shadowFrameCount % cadence === 0) {
        if (isMobileLike) {
          const dx = this.camera.position.x - this.lastMobileShadowCamX;
          const dz = this.camera.position.z - this.lastMobileShadowCamZ;
          if (dx * dx + dz * dz < 2.25) return;
          this.lastMobileShadowCamX = this.camera.position.x;
          this.lastMobileShadowCamZ = this.camera.position.z;
        }
        this.renderer.shadowMap.needsUpdate = true;
      }
    } else if (dirty && !isMobileLike) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private syncRendererShadows(): void {
    const g = this.currentSettings.graphics;
    const isMobileLike = this.isMobile || this.isIOS;
    const effectiveShadows = g.shadows;
    const wantShadows = !this.isSoftwareGl && !this.isSmartTv && effectiveShadows !== 'off';
    const nextShadowType =
      effectiveShadows === 'low'
        ? THREE.BasicShadowMap
        : effectiveShadows === 'medium' || isMobileLike
          ? THREE.PCFShadowMap
          : THREE.PCFSoftShadowMap;
    if (
      this.renderer.shadowMap.enabled !== wantShadows ||
      this.renderer.shadowMap.type !== nextShadowType
    ) {
      this.renderer.shadowMap.enabled = wantShadows;
      this.renderer.shadowMap.type = nextShadowType;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.atmosphere.applyGraphicsSettings({
      shadows: effectiveShadows,
      shadowDistance: g.shadowDistance,
      renderDistance: g.renderDistance,
      ambientOcclusion: g.ambientOcclusion,
      vfx: g.vfx,
    });
    this.syncCameraDrawDistance();
  }

  private syncCameraDrawDistance(): void {
    const drawProfile = getDeviceDrawDistanceProfile({
      isSmartTv: this.isSmartTv,
      isIOS: this.isIOS,
      isAndroid: this.isAndroid,
    });
    const eff = computeEffectiveDrawDistance({
      profile: drawProfile,
      renderDistanceSetting: this.currentSettings.graphics.renderDistance,
      garageLocked: this.garageLocked,
      storm: this.weather === 'rainy' ? 0.68 : 0,
    });
    if (Math.abs(this.camera.far - eff.cameraFar) > 1) {
      this.camera.far = eff.cameraFar;
      this.camera.updateProjectionMatrix();
    }
  }

  private applyGameSettings(settings: GameSettings, initial = false): void {
    this.currentSettings = settings;

    const nextPr = this.getTargetPixelRatio();
    if (Math.abs(nextPr - this.lastAppliedPixelRatio) > 0.01) {
      this.lastAppliedPixelRatio = nextPr;
      this.renderer.setPixelRatio(nextPr);
    }

    const inUpgradeBay = this.carUpgradePhase !== 'idle';
    this.renderer.toneMappingExposure = 0.94;

    this.syncRendererShadows();

    if (initial || settings.graphics.timePreset !== this.lastAppliedTimePreset) {
      this.lastAppliedTimePreset = settings.graphics.timePreset;
      if (settings.graphics.timePreset === 'night') {
        this.timeMode = 'night';
        this.timeOfDay = 22.5;
      } else if (settings.graphics.timePreset === 'evening') {
        this.timeMode = 'sunset';
        this.timeOfDay = 18.4;
      } else if (settings.graphics.timePreset === 'day') {
        this.timeMode = 'day';
        this.timeOfDay = 12.5;
      } else {
        this.timeMode = 'auto';
      }
    }

    carAudioEngine.setVolumeLevels({
      master: settings.other.soundVolume / 100,
      car: settings.other.carVolume / 100,
      sfx: settings.other.sfxVolume / 100,
      tires: settings.other.tiresVolume / 100,
      ambience: settings.other.ambienceVolume / 100,
      music: settings.other.musicVolume / 100,
    });

    this.voices.setEnabled(settings.other.voiceChat && this.voicesDesired);

    if (settings.car.drivetrain === 'AWD') {
      this.touchControl.driveTrain = this.touchControl.driveTrain === '4L' ? '4L' : 'AWD';
    } else {
      this.touchControl.driveTrain = '2H';
    }
    this.emitStats(true);
  }

  public handleLoadingTap = (): void => {
    this.unlockAudioOnGesture();
    carAudioEngine.startGarageEngineOnGesture();
  };

  public unlockAudioOnGesture = (): void => {
    this.remotePlayers?.unlockAudio();
    carAudioEngine.resumeContextSync();
    void carAudioEngine.unlock().then(() => {
      if (
        !this.disposed &&
        this.garageLocked &&
        !this.overlayVisible &&
        this.showroomArrival?.active &&
        (this.garageArrivalStage === 'starting_engine' ||
          this.garageArrivalStage === 'driving_out') &&
        !this.arrivalSoundPlayed
      ) {
        carAudioEngine.startGarageEngineOnGesture();
        this.arrivalSoundPlayed = carAudioEngine.playGarageArrivalSound(
          Math.max(1.2, this.showroomArrival.duration - this.showroomArrival.elapsed),
        );
      }
    });
  };

  private computeTargetFov(aspect: number): number {
    return computeTargetCameraFov(this.garageLocked, aspect);
  }

  private updateCameraFov(): void {
    const nextFov = this.computeTargetFov(this.camera.aspect);
    if (this.camera.fov !== nextFov) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private applyGarageViewForCurrentAspect(index: number, immediate: boolean): void {
    const len = GARAGE_SHOWCASE_VIEWS.length;
    this.garageViewIdx = ((index % len) + len) % len;
    const view = getGarageShowcaseView(this.garageViewIdx, this.camera.aspect);
    _camFlyPos.set(view.position.x, view.position.y, view.position.z);
    _camFlyTarget.set(view.target.x, view.target.y, view.target.z);
    if (immediate) {
      this.camera.position.copy(_camFlyPos);
      this.controls.target.copy(_camFlyTarget);
      this.isFlying = false;
      this.applyCameraControlConstraints();
      this.controls.update();
    } else {
      this.applyCameraControlConstraints();
      this.isFlying = true;
    }
  }

  private applyCameraControlConstraints(): void {
    if (this.inExteriorWorkshop) {
      this.controls.enabled = true;
      this.controls.enablePan = false;
      this.controls.rotateSpeed = 0.85;
      this.controls.zoomSpeed = 0.9;
      this.controls.minDistance = 3.0;
      this.controls.maxDistance = 10.2;
      this.controls.minAzimuthAngle = -Infinity;
      this.controls.maxAzimuthAngle = Infinity;
      this.controls.minPolarAngle = 0.42;
      this.controls.maxPolarAngle = 1.50;
    } else if (this.garageLocked) {
      this.controls.enabled = true;
      this.controls.enablePan = false;
      this.controls.rotateSpeed = 0.9;
      this.controls.zoomSpeed = 0.95;
      this.controls.minDistance = 2.8;
      this.controls.maxDistance = 22.0;
      this.controls.minAzimuthAngle = -Infinity;
      this.controls.maxAzimuthAngle = Infinity;
      // Allow swiping up high (~18 deg) and down to wheel/rim ground level (~89.7 deg)
      this.controls.minPolarAngle = 0.32;
      this.controls.maxPolarAngle = 1.565;
    } else if (this.freeCam) {
      this.controls.enabled = true;
      this.controls.enablePan = true;
      this.controls.rotateSpeed = 0.85;
      this.controls.zoomSpeed = 1.15;
      this.controls.minDistance = 4;
      this.controls.maxDistance = 5200;
      this.controls.minAzimuthAngle = -Infinity;
      this.controls.maxAzimuthAngle = Infinity;
      this.controls.minPolarAngle = 0;
      this.controls.maxPolarAngle = Math.PI * 0.488;
    } else {
      // Third-person Play Mode: openWorldActors drives chase camera cleanly
      this.controls.enabled = false;
    }
  }

  private syncAtmosphereImmediate(
    dt = 0.016,
    camPos: THREE.Vector3 = this.camera.position,
  ): void {
    this.atmosphere.update(this.timeOfDay, this.weather, dt, camPos, {
      towerMaterial: this.fallbackAtmoMat,
      streetLampGlowMaterial: this.fallbackAtmoMat,
      stationGlowMaterial: this.fallbackAtmoMat,
      windowGlowMaterial: this.fallbackAtmoMat,
      raceFloodMaterials: [],
      onAtmosphereUpdate: (daylight) => {
        if (!this.garageLocked && !this.inExteriorWorkshop) {
          if (this.outdoorEnvRT && this.scene.environment !== this.outdoorEnvRT.texture) {
            this.scene.environment = this.outdoorEnvRT.texture;
          }
          const baseEnv = this.isMobile || this.isIOS ? 0.58 : 0.55;
          this.scene.environmentIntensity = baseEnv * (0.28 + daylight * 0.72);
        } else if (this.envRT && this.scene.environment !== this.envRT.texture) {
          this.scene.environment = this.envRT.texture;
        }
      },
    });
    this.openWorldState?.syncTimeOfDay?.(this.timeOfDay);
  }

  private updateCustomDistrictVisibility(): void {
    const showGarage = this.garageLocked || this.activeCityId === 'garage';
    const showMetro = !this.garageLocked && this.activeCityId !== 'garage';
    const showDistricts = showGarage || showMetro;
    if (this.customDistricts) {
      this.customDistricts.root.visible = showDistricts;
      this.customDistricts.setZoneAllowed('cpm_garage', showGarage);
      this.customDistricts.setZoneVisible('cpm_garage', showGarage);
      this.customDistricts.setZoneAllowed('metropolis', showMetro);
      this.customDistricts.setZoneVisible('metropolis', showMetro);
    }
    if (showGarage && this.garageSurroundings.root.parent !== this.scene) {
      this.garageSurroundings.dispose();
      this.garageSurroundings = buildGarageSurroundings(
        this.maxAnisotropy,
        this.isMobile || this.isIOS || this.isSoftwareGl,
      );
      this.scene.add(this.garageSurroundings.root);
    }
    this.garageSurroundings.root.visible = showGarage;
  }

  private disposeHighwayGantries(): void {
    if (this.highwayGantries) {
      this.scene.remove(this.highwayGantries.group);
      this.highwayGantries.dispose();
      this.highwayGantries = null;
    }
  }

  public unloadCity(): void {
    this.mountCitySeq += 1;
    this.disposeHighwayGantries();
    this.openWorldActors?.setImpactCallback?.(null);
    if (this.openWorldState) {
      this.scene.remove(this.openWorldState.root);
      this.openWorldState.dispose();
      this.openWorldState = null;
    }
    this.activeCityId = null;
    clearWorldMapCache();
    this.openWorldActors?.setWorldState(null);
    try {
      this.renderer.renderLists.dispose();
    } catch {
      // Ignore renderList reset errors
    }
    this.mapRevision += 1;
    this.updateCustomDistrictVisibility();
  }

  public async mountCity(
    cityId: CityId,
    onProgress?: (fraction: number, label?: string) => void,
    initialSpawn?: { x: number; z: number; yaw?: number },
  ): Promise<void> {
    if (this.disposed) return;
    if (this.openWorldState && this.activeCityId === cityId) {
      this.updateCustomDistrictVisibility();
      onProgress?.(
        1,
        cityId === 'miami'
          ? 'Miami Beach ready'
          : cityId === 'ocean-drive'
            ? 'Ocean Drive ready'
            : cityId === 'metropolis'
              ? 'Metropolis ready'
              : cityId === 'rise-circuit'
                ? 'RISE Circuit ready'
                : 'City ready',
      );
      return;
    }

    if (
      this.openWorldState &&
      this.activeCityId &&
      this.activeCityId !== 'garage' &&
      cityId !== 'garage'
    ) {
      await this.openWorldState.ensureRegionReady?.(cityId, onProgress);
      if (this.disposed) return;
      this.activeCityId = cityId;
      this.updateCustomDistrictVisibility();
      this.mapRevision += 1;
      this.emitStats(true);
      return;
    }

    this.unloadCity();
    const seq = ++this.mountCitySeq;
    // Yield one macrotask so the browser can reclaim the previous city's GPU/JS memory before allocating the next
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    if (this.disposed || seq !== this.mountCitySeq) return;

    const openState = await createOpenWorldState({
      scene: this.scene,
      renderer: this.renderer,
      camera: this.camera,
      maxAnisotropy: this.maxAnisotropy,
      isIOS: this.isIOS,
      isMobile: this.isMobile,
      isSoftwareGl: this.isSoftwareGl,
      isSmartTv: this.isSmartTv,
      initialTimeOfDay: this.timeOfDay,
      cityId,
      initialSpawn,
      onProgress,
      onMapDataUpdated: () => {
        if (this.disposed) return;
        this.mapRevision += 1;
        this.emitStats(true);
      },
    });
    if (this.disposed || seq !== this.mountCitySeq) {
      openState.dispose();
      return;
    }

    openState.setExtraTerrainProvider({
      groundAt: (x, z, hintY) => {
        const districts = this.customDistricts;
        if (districts && districts.root.visible) {
          return districts.groundAt(x, z, hintY);
        }
        return null;
      },
      surfaceAt: (x, z, hintY) => {
        const districts = this.customDistricts;
        if (districts && districts.root.visible) {
          return districts.surfaceAt(x, z, hintY);
        }
        return null;
      },
      resolveCircle: (x, z, r, carY) => {
        const districts = this.customDistricts;
        if (districts && districts.root.visible) {
          return districts.resolveCircle(x, z, r, carY);
        }
        return [x, z];
      },
    });

    this.openWorldState = openState;
    this.activeCityId = cityId;
    openState.setVisible?.(true);
    this.scene.add(openState.root);
    this.disposeHighwayGantries();
    this.highwayGantries = buildHighwayPortalGantries(cityId === 'garage' ? 'garage' : 'all');
    this.scene.add(this.highwayGantries.group);
    this.openWorldActors?.setWorldState(openState);
    this.updateCustomDistrictVisibility();
    this.mapRevision += 1;
    this.emitStats(true);
  }

  public setGarageLocked(
    locked: boolean,
    opts?: { skipVehicleMount?: boolean; skipShowroomMount?: boolean },
  ): void {
    this.garageLocked = locked;
    this.syncRendererShadows();
    if (locked && this.envRT) {
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = this.isMobile || this.isIOS ? 0.82 : 0.68;
    } else if (!locked && this.outdoorEnvRT) {
      this.scene.environment = this.outdoorEnvRT.texture;
      this.scene.environmentIntensity = this.isMobile || this.isIOS ? 0.58 : 0.55;
    }
    this.syncViewportDimensions(false);
    this.updateCameraFov();
    this.applyCameraControlConstraints();
    this.updateCustomDistrictVisibility();

    if (locked) {
      this.freeCam = false;
      this.carUpgradePhase = 'idle';
      this.upgradeSeq = null;
      this.applyUpgradeBayLighting(false);
      // Keep GarageDoor closed while parked outside so clicking Car Upgrade visibly opens it first
      this.customDistricts?.setMiddleGarageDoorClosed(true, true);
      carAudioEngine.cancelGarageArrivalSound(false);
      this.garageArrivalStage = 'driving_out';
      this.garageArrivalStageTimer = 0;
      this.garageDoorCloseStarted = false;
      this.activeZone = 'cpm_garage';
      this.currentArea = 'Garage';
      this.applyGarageViewForCurrentAspect(0, true);
      if (!this.customDistricts) {
        this.ensureCustomDistricts(null);
      }
      this.customDistricts?.prioritizeZone('cpm_garage');
      void this.customDistricts?.ensureZoneMounted('cpm_garage', 15000);
      this.pendingShowroomArrival = true;
      this.updateCustomDistrictVisibility();
      if (!opts?.skipShowroomMount) {
        const selected = getSelectedVehicleSpec();
        void this.previewShowroomCar(selected.modelUrl, selected.id);
      }
      this.maybeBeginShowroomArrival();
      this.updateGarageShadowMode(true);
    } else {
      if (!opts?.skipVehicleMount) {
        if (this.pendingActiveVehicleSpec && this.openWorldActors) {
          const pendingSpec = this.pendingActiveVehicleSpec;
          this.pendingActiveVehicleSpec = null;
          void this.openWorldActors.setActiveVehicle(pendingSpec);
        } else {
          this.openWorldActors?.refreshTuning();
        }
      }
      // Keep Exterior Workshop studio cached so re-entering paint/vinyl is instant
      if (this.inExteriorWorkshop) {
        this.workshopExitToken += 1;
        this.inExteriorWorkshop = false;
        if (this.showroomGroup && this.workshopScene && this.showroomGroup.parent === this.workshopScene) {
          this.workshopScene.remove(this.showroomGroup);
        }
      }
      this.isFlying = false;
      this.pendingShowroomArrival = false;
      this.carUpgradePhase = 'idle';
      this.upgradeSeq = null;
      this.applyUpgradeBayLighting(false);
      this.customDistricts?.setMiddleGarageDoorClosed(false, true);
      this.showroomArrival = null;
      carAudioEngine.cancelGarageArrivalSound(false);
      this.clearShowroomCar();
      this.touchControl.gear = getGameSettings().car.automatic ? 'D' : 'N';
      this.touchControl.handbrake = false;
      this.touchControl.throttle = 0;
      this.touchControl.brake = false;
      this.touchControl.leftSignal = false;
      this.touchControl.rightSignal = false;
      this.touchControl.hazard = false;
      this.touchControl.driveTrain =
        getGameSettings().car.drivetrain === 'AWD' ? 'AWD' : '2H';
      // If car was already started in garage, keep it running smoothly with zero delay
      if (carAudioEngine.isGarageEngineActive()) {
        this.openWorldActors?.setIgnitionRunningInstant();
      } else {
        this.openWorldActors?.setIgnitionOff();
      }
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
      const focus = this.openWorldActors?.getFocusPoint() ?? SAVED_GARAGE_CONFIG.spawnOutside;
      this.openWorldState?.update(0.016, this.clock.getElapsedTime(), focus.x, focus.z);
      if (this.customDistricts?.root.visible) {
        this.customDistricts.updateStreaming(focus.x, focus.z);
      }
      this.openWorldActors?.resetDriveCamera(this.camera);
      this.openWorldActors?.update(
        0.016,
        this.clock.getElapsedTime(),
        this.freeCam ? 'freecam' : 'play',
        this.camera,
        this.keys,
        this.touchControl,
        false,
      );
      this.syncAtmosphereImmediate(0.016);
    }
    this.emitStats(true);
  }

  public async returnToGarage(): Promise<void> {
    if (this.disposed) return;
    this.unlockAudioOnGesture();
    this.ensureWorkshopHidden();

    const selected = getSelectedVehicleSpec();
    // Leave any active remote player rigs behind before returning to the garage
    this.remotePlayers?.setActive(false);
    this.onlineRoomActive = false;
    // Unload street vehicle first while keeping the LRU showroom rig cache warm for instant swaps
    this.openWorldActors?.unloadVehicle(false);
    this.clearShowroomCar();
    this.unloadCity();
    if (!this.customDistricts) {
      this.ensureCustomDistricts(null);
    }
    if (this.customDistricts) {
      this.customDistricts.root.visible = true;
    }

    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    if (this.disposed) return;

    this.setGarageLocked(true, { skipShowroomMount: true });
    await Promise.all([
      this.customDistricts?.ensureZoneMounted('cpm_garage', 8000),
      selected?.modelUrl
        ? this.previewShowroomCar(selected.modelUrl, selected.id)
        : Promise.resolve(),
    ]);
    if (this.disposed) return;

    this.updateCustomDistrictVisibility();
    this.customDistricts?.setMiddleGarageDoorClosed(true, true);
    this.customDistricts?.updateStreaming(
      SAVED_GARAGE_CONFIG.center.x,
      SAVED_GARAGE_CONFIG.center.z,
    );
    this.maybeBeginShowroomArrival();
    this.updateGarageShadowMode(true);
    this.syncAtmosphereImmediate(0.016);
    if (!this.isSoftwareGl && !this.isSmartTv && !this.isContextLost) {
      await Promise.race([
        this.renderer.compileAsync(this.scene, this.camera).catch(() => {}),
        new Promise<void>((resolve) => window.setTimeout(resolve, 300)),
      ]);
    }
    if (this.disposed) return;
    this.renderImmediateFrame();
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    this.emitStats(true);
  }

  public async warmWorldAt(
    x: number,
    z: number,
    maxMs = this.isMobile || this.isIOS || this.isSoftwareGl ? 260 : 520,
    budgetPerSliceMs = this.isMobile || this.isIOS || this.isSoftwareGl ? 14 : 36,
  ): Promise<{ pending: number; building: number }> {
    const ws = this.openWorldState;
    if (!ws?.warmAt || this.disposed) return { pending: 0, building: 0 };
    const start = performance.now();
    let status = ws.warmAt(x, z, budgetPerSliceMs);
    let slices = 0;
    while (
      !this.disposed &&
      (status.pending > 0 || status.building > 0) &&
      performance.now() - start < maxMs &&
      slices < 48
    ) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      if (this.disposed || this.openWorldState !== ws) break;
      status = ws.warmAt(x, z, budgetPerSliceMs);
      slices += 1;
    }
    return status;
  }

  public async prepareWorldSpawn(
    dest?:
      | { kind: 'zone'; zoneId: WorldZoneId; cityId?: CityId; areaLabel?: string }
      | { kind: 'coords'; x: number; z: number; yaw?: number; cityId?: CityId; areaLabel?: string },
    onProgress?: (fraction: number, label?: string) => void,
  ): Promise<void> {
    if (this.disposed) return;
    this.unlockAudioOnGesture();
    this.ensureWorkshopHidden();

    const destLabel =
      dest?.areaLabel?.trim() ||
      (dest?.kind === 'zone'
        ? CUSTOM_DISTRICTS.find((d) => d.id === dest.zoneId)?.label
        : undefined) ||
      (dest?.cityId === 'miami'
        ? 'Miami Beach'
        : dest?.cityId === 'ocean-drive'
          ? 'Ocean Drive'
          : dest?.cityId === 'metropolis'
            ? 'Metropolis'
            : dest?.cityId === 'rise-circuit'
              ? 'RISE Circuit'
              : dest?.cityId === 'garage'
                ? 'Garage'
                : 'Midtown NYC');

    onProgress?.(0.06, `Loading ${destLabel}...`);

    // Pause competing background district downloads/parses so the selected city loads cleanly & fast
    if (this.bgResumeTimerId !== null) {
      window.clearTimeout(this.bgResumeTimerId);
      this.bgResumeTimerId = null;
    }
    this.menuPaused = false;
    this.customDistricts?.setBackgroundPaused(true);

    try {
      const pendingSpec = this.pendingActiveVehicleSpec;
      this.pendingActiveVehicleSpec = null;
      const targetSpec = pendingSpec ?? getSelectedVehicleSpec();

      // Detach active showroom car; on mobile & Smart TV free showroom rigs & unused GLTFs immediately before spawning a city
      if (this.isMobile || this.isIOS || this.isSmartTv) {
        this.clearAllShowroomRigs(true, targetSpec?.modelUrl ?? null);
      } else {
        this.clearShowroomCar();
      }

      const targetCityId: CityId =
        dest?.cityId ??
        (dest?.kind === 'zone'
          ? dest.zoneId === 'metropolis'
            ? 'metropolis'
            : 'garage'
          : (this.activeCityId ?? 'garage'));

      const zoneSpec =
        dest?.kind === 'zone' ? CUSTOM_DISTRICTS.find((d) => d.id === dest.zoneId) : undefined;
      const initialSpawn =
        dest?.kind === 'zone'
          ? {
              x:
                dest.zoneId === 'cpm_garage'
                  ? SAVED_GARAGE_CONFIG.spawnOutside.x
                  : zoneSpec
                    ? zoneSpec.centerX
                    : SAVED_GARAGE_CONFIG.spawnOutside.x,
              z:
                dest.zoneId === 'cpm_garage'
                  ? SAVED_GARAGE_CONFIG.spawnOutside.z
                  : zoneSpec
                    ? zoneSpec.centerZ
                    : SAVED_GARAGE_CONFIG.spawnOutside.z,
              yaw: 0,
            }
          : targetCityId === 'garage'
            ? { x: SAVED_GARAGE_CONFIG.spawnOutside.x, z: SAVED_GARAGE_CONFIG.spawnOutside.z, yaw: 0 }
            : dest?.kind === 'coords' &&
                Number.isFinite(dest.x) &&
                Number.isFinite(dest.z) &&
                (Math.abs(dest.x) >= 0.01 || Math.abs(dest.z) >= 0.01)
              ? { x: dest.x, z: dest.z, yaw: dest.yaw }
              : undefined;

      const mountP = this.mountCity(
        targetCityId,
        (f, label) => {
          onProgress?.(0.08 + f * 0.56, label ? `${label}...` : `Loading ${destLabel}...`);
        },
        initialSpawn,
      );
      const preloadZoneId: WorldZoneId | null =
        dest?.kind === 'zone'
          ? dest.zoneId
          : targetCityId === 'metropolis'
            ? 'metropolis'
            : targetCityId === 'garage'
              ? 'cpm_garage'
              : null;
      if (preloadZoneId && !this.customDistricts) {
        this.ensureCustomDistricts(null);
      }
      if (preloadZoneId === 'metropolis' && this.customDistricts) {
        this.customDistricts.setZoneAllowed('metropolis', true);
        this.customDistricts.setZoneVisible('metropolis', true);
      }
      const zonePreloadP =
        preloadZoneId && this.customDistricts
          ? this.customDistricts.ensureZoneMounted(preloadZoneId, 30_000)
          : Promise.resolve(true);

      await Promise.all([mountP, zonePreloadP]);
      if (this.disposed) return;

      onProgress?.(0.68, 'Preparing vehicle...');
      this.setGarageLocked(false, { skipVehicleMount: true });

      if (this.openWorldActors) {
        if (pendingSpec || (!this.openWorldActors.hasActiveVehicle() && targetSpec)) {
          await this.openWorldActors.setActiveVehicle(targetSpec);
        } else {
          await this.openWorldActors.whenVehicleReady();
        }
      }
      if (this.disposed) return;

      if (dest?.kind === 'zone') {
        const spec = zoneSpec;
        let tx = initialSpawn ? initialSpawn.x : SAVED_GARAGE_CONFIG.spawnOutside.x;
        let tz = initialSpawn ? initialSpawn.z : SAVED_GARAGE_CONFIG.spawnOutside.z;
        if (this.customDistricts) {
          const probes: ReadonlyArray<readonly [number, number]> = [
            [0, 0],
            [0, 28],
            [0, -28],
            [28, 0],
            [-28, 0],
            [48, 48],
            [-48, 48],
            [48, -48],
            [-48, -48],
            [0, 80],
            [80, 0],
            [-80, 0],
            [0, -80],
          ];
          let fallbackClear: [number, number] | null = null;
          for (let i = 0; i < probes.length; i++) {
            const px = tx + probes[i][0];
            const pz = tz + probes[i][1];
            const [rx, rz] = this.customDistricts.resolveCircle(px, pz, 2.8, 0.2);
            if (Math.hypot(rx - px, rz - pz) >= 0.15) continue;
            if (!fallbackClear) fallbackClear = [px, pz];
            if (this.customDistricts.surfaceAt(px, pz, 0.2) === 'road') {
              tx = px;
              tz = pz;
              fallbackClear = null;
              break;
            }
          }
          if (fallbackClear) {
            tx = fallbackClear[0];
            tz = fallbackClear[1];
          }
        }

        onProgress?.(0.88, `Connecting roads to ${spec?.label ?? destLabel}...`);
        await this.warmWorldAt(
          tx,
          tz,
          this.isSmartTv ? 600 : this.isMobile || this.isIOS ? 1800 : 2400,
          this.isSmartTv ? 16 : this.isMobile || this.isIOS ? 24 : 45,
        );
        if (this.disposed) return;

        this.activeZone = dest.zoneId;
        this.currentArea = spec?.label ?? destLabel;
        this.openWorldState?.update(0.016, this.clock.getElapsedTime(), tx, tz);
        this.openWorldActors?.teleportPlayer(tx, tz, 0);
        this.openWorldActors?.resetDriveCamera(this.camera);
        this.customDistricts?.prioritizeZone(dest.zoneId);
        this.customDistricts?.updateStreaming(tx, tz);
      } else if (dest?.cityId === 'garage') {
        const gx = SAVED_GARAGE_CONFIG.spawnOutside.x;
        const gz = SAVED_GARAGE_CONFIG.spawnOutside.z;
        onProgress?.(0.84, 'Connecting Garage driveway...');
        await this.warmWorldAt(
          gx,
          gz,
          this.isSmartTv ? 600 : this.isMobile || this.isIOS ? 1800 : 2400,
          this.isSmartTv ? 16 : this.isMobile || this.isIOS ? 24 : 45,
        );
        if (this.disposed) return;
        this.teleportPlayer(gx, gz, 0, true);
        this.openWorldState?.update(0.016, this.clock.getElapsedTime(), gx, gz);
        if (this.customDistricts?.root.visible) {
          this.customDistricts.updateStreaming(gx, gz);
        }
      } else {
        const fallbackSp = this.openWorldState?.getSpawnPoint();
        let rawX = fallbackSp?.x ?? 0;
        let rawZ = fallbackSp?.z ?? 0;
        let rawYaw: number | undefined = fallbackSp?.yaw ?? 0;

        if (dest?.kind === 'coords' && Number.isFinite(dest.x) && Number.isFinite(dest.z)) {
          const isGenericOrigin =
            Math.abs(dest.x) < 0.01 &&
            Math.abs(dest.z) < 0.01 &&
            typeof dest.yaw !== 'number' &&
            fallbackSp &&
            !(dest.cityId === 'nyc' && this.openWorldState?.cityId === 'garage');
          if (!isGenericOrigin) {
            rawX = dest.x;
            rawZ = dest.z;
            rawYaw = typeof dest.yaw === 'number' && Number.isFinite(dest.yaw) ? dest.yaw : undefined;
          }
        }

        // Snap onto the nearest wide, obstacle-free road segment facing along the chosen heading
        const snapped = this.openWorldState?.snapToRoad?.(rawX, rawZ, rawYaw, 140) ?? null;
        const finalX = snapped ? snapped.x : rawX;
        const finalZ = snapped ? snapped.z : rawZ;
        const finalYaw =
          typeof rawYaw === 'number' && Number.isFinite(rawYaw)
            ? snapped
              ? snapped.yaw
              : rawYaw
            : snapped
              ? snapped.yaw
              : 0;

        onProgress?.(0.84, `Streaming ${destLabel}...`);
        await this.warmWorldAt(
          finalX,
          finalZ,
          this.isSmartTv ? 700 : this.isMobile || this.isIOS ? 2400 : 3000,
          this.isSmartTv ? 16 : this.isMobile || this.isIOS ? 24 : 45,
        );
        if (this.disposed) return;

        this.teleportPlayer(finalX, finalZ, finalYaw, true);
        this.openWorldState?.update(0.016, this.clock.getElapsedTime(), finalX, finalZ);
        if (this.customDistricts?.root.visible) {
          this.customDistricts.updateStreaming(finalX, finalZ);
        }
      }

      if (dest?.areaLabel && dest.areaLabel.trim()) {
        this.currentArea = dest.areaLabel.trim();
      }

      // Keep the city bright daylight unless the user explicitly selected night lighting
      if (this.currentSettings.graphics.timePreset !== 'night' && this.timeMode === 'auto') {
        this.timeMode = 'day';
        this.timeOfDay = 12.5;
      }
      onProgress?.(0.94, 'Preparing world lighting...');
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
      this.openWorldActors?.resetDriveCamera(this.camera);
      this.openWorldActors?.update(
        0.016,
        this.clock.getElapsedTime(),
        this.freeCam ? 'freecam' : 'play',
        this.camera,
        this.keys,
        this.touchControl,
        false,
      );
      this.syncAtmosphereImmediate(0.016);

      if (!this.isSoftwareGl && !this.isSmartTv && !this.isContextLost) {
        await Promise.race([
          this.renderer.compileAsync(this.scene, this.camera).catch(() => {}),
          new Promise<void>((resolve) => window.setTimeout(resolve, 350)),
        ]);
      }
      if (!this.disposed) {
        this.renderImmediateFrame();
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
        this.emitStats(true);
      }
      onProgress?.(1, `${destLabel} ready`);
    } finally {
      if (this.bgResumeTimerId !== null) {
        window.clearTimeout(this.bgResumeTimerId);
        this.bgResumeTimerId = null;
      }
      // Stream custom Metropolis district whenever driving in the connected 6-city open world (skipped on low-VRAM Smart TVs)
      const needsDistrictStreaming =
        !this.isSmartTv && Boolean(this.activeCityId && this.activeCityId !== 'garage');
      if (needsDistrictStreaming && !this.disposed) {
        const delayMs = this.isMobile || this.isIOS ? 1800 : 800;
        this.bgResumeTimerId = window.setTimeout(() => {
          this.bgResumeTimerId = null;
          if (!this.disposed && !this.garageLocked && this.activeCityId !== 'garage') {
            this.customDistricts?.setBackgroundPaused(false);
          }
        }, delayMs);
      }
    }
  }

  public toggleFreeCam(): void {
    if (this.garageLocked) return;
    this.freeCam = !this.freeCam;
    if (this.freeCam) {
      const p = this.openWorldActors?.getFocusPoint() ?? SAVED_GARAGE_CONFIG.spawnOutside;
      const gy = Math.max(0, this.openWorldState?.groundAt(p.x, p.z) ?? 0);
      this.controls.target.set(p.x, gy + 1.8, p.z);
      this.camera.position.set(p.x - 16, gy + 14, p.z + 22);
      this.controls.update();
    }
    this.applyCameraControlConstraints();
    this.emitStats(true);
  }

  public setTouchControl(next: Partial<TouchControlInput>): void {
    Object.assign(this.touchControl, next);
  }

  public setOnlineRoomActive(active: boolean, showCustomBody = true): void {
    this.onlineRoomActive = active;
    if (!this.remotePlayers && active) {
      this.remotePlayers = new RemotePlayersManager({
        isMobile: this.isMobile || this.isIOS,
        isSoftwareGl: this.isSoftwareGl,
      });
      this.scene.add(this.remotePlayers.root);
    }
    this.remotePlayers?.setActive(active, showCustomBody);
  }

  public getLocalPlayerCoords(): { x: number; y: number; z: number; yaw: number } | null {
    const p = this.openWorldActors?.getPlayerStatus();
    if (!p) return null;
    return { x: p.x, y: p.y, z: p.z, yaw: p.yaw };
  }

  public toggleVehicleIgnition(): void {
    this.unlockAudioOnGesture();
    this.openWorldActors?.toggleIgnition();
    this.emitStats(true);
  }

  public repairPlayerVehicle(): void {
    this.unlockAudioOnGesture();
    this.openWorldActors?.repairVehicle();
    this.emitStats(true);
  }

  public unflipVehicle(): void {
    this.unlockAudioOnGesture();
    this.openWorldActors?.unflipVehicle();
    this.emitStats(true);
  }

  public async setActiveGarageVehicle(spec: GarageVehicleSpec): Promise<void> {
    if (
      this.lastActiveVehicleId === spec.id &&
      (this.garageLocked ? this.pendingActiveVehicleSpec?.id === spec.id : this.openWorldActors?.hasActiveVehicle())
    ) {
      return;
    }
    this.lastActiveVehicleId = spec.id;
    this.touchControl.driveTrain = spec.drivetrain === 'AWD' ? 'AWD' : '2H';
    const eff = getEffectiveVehicleSpecs(spec);
    this.touchControl.manualGear = Math.min(
      this.touchControl.manualGear,
      eff.gears || spec.physics.gears || 6,
    );
    const audioSig = `${spec.id}|${eff.swapSoundProfile}|${spec.physics.idleRpm}|${eff.maxRpm || spec.physics.redlineRpm}|${eff.swapAudioClips?.idle ?? ''}`;
    if (audioSig !== this.lastShowroomAudioSig) {
      this.lastShowroomAudioSig = audioSig;
      carAudioEngine.setProfile(
        eff.swapSoundProfile,
        eff.swapAudioClips,
        {
          idleRpm: spec.physics.idleRpm,
          redlineRpm: eff.maxRpm || spec.physics.redlineRpm,
        },
      );
    }
    carAudioEngine.setTuningCharacteristics({
      engineId: eff.upgrade.engineId,
      exhaustTier: eff.upgrade.exhaustTier,
      turboTier: eff.upgrade.turboTier,
      ecuStage: eff.upgrade.ecuStage,
      exhaustBurble: eff.upgrade.exhaustBurble,
      exhaustShot: eff.upgrade.exhaustShot,
    });
    updateGameSettings((s) =>
      s.car.drivetrain === spec.drivetrain
        ? s
        : { ...s, car: { ...s.car, drivetrain: spec.drivetrain } },
    );
    if (!this.openWorldActors) return;

    // While inside the garage, defer rebuilding the hidden open-world player car
    // until leaving the garage so switching garage cars stays completely instant.
    if (this.garageLocked) {
      this.pendingActiveVehicleSpec = spec;
      this.emitStats(true);
      return;
    }

    this.pendingActiveVehicleSpec = null;
    await this.openWorldActors.setActiveVehicle(spec);
    this.emitStats(true);
  }

  public getDriveTelemetry(): {
    speedKmh: number;
    rpm: number;
    redlineRpm: number;
    gearLabel: string;
    wheelSteerRad: number;
    vehicleHealth: number;
    engineState: EngineIgnitionState;
    fuelLevel: number;
    isRefueling: boolean;
    onFoot: boolean;
    nearDriverDoor: boolean;
    playerMode: string;
    doorsOpen: boolean;
    hoodOpen: boolean;
    bootOpen: boolean;
  } {
    const pStatus = this.openWorldActors?.getPlayerStatus();
    return {
      speedKmh: pStatus?.speedKmh ?? 0,
      rpm: pStatus?.rpm ?? 0,
      redlineRpm: pStatus?.redlineRpm ?? 7200,
      gearLabel: pStatus?.gearLabel ?? (this.currentSettings.car.automatic ? 'D' : 'N'),
      wheelSteerRad: pStatus?.wheelSteerRad ?? 0,
      vehicleHealth: pStatus?.vehicleHealth ?? 100,
      engineState: pStatus?.engineState ?? 'off',
      fuelLevel: pStatus?.fuelLevel ?? 78,
      isRefueling: Boolean(pStatus?.isRefueling),
      onFoot: Boolean(pStatus?.onFoot),
      nearDriverDoor: Boolean(pStatus?.nearDriverDoor),
      playerMode: pStatus?.playerMode ?? 'driving',
      doorsOpen: Boolean(pStatus?.doorsOpen),
      hoodOpen: Boolean(pStatus?.hoodOpen),
      bootOpen: Boolean(pStatus?.bootOpen),
    };
  }

  public getActiveCityId(): CityId | null {
    return this.activeCityId;
  }

  public isBoostHeld(): boolean {
    return Boolean(this.touchControl.boost);
  }

  public getDriveCameraIdx(): number {
    return this.touchControl.driveCameraIdx;
  }

  public toggleRefuel(): void {
    this.unlockAudioOnGesture();
    if (!this.openWorldActors) return;
    const p = this.openWorldActors.getPlayerStatus();
    if (p.isRefueling) {
      this.openWorldActors.setRefuelingActive(false);
    } else if (this.gasStationFrame.nearBay && p.speedKmh <= 3.0) {
      this.openWorldActors.setRefuelingActive(true);
    } else if (p.fuelLevel <= 20 && p.speedKmh <= 8) {
      this.openWorldActors.buyEmergencyFuel();
    }
    this.emitStats(true);
  }

  public buyEmergencyFuel(): number {
    this.unlockAudioOnGesture();
    const added = this.openWorldActors?.buyEmergencyFuel() ?? 0;
    this.emitStats(true);
    return added;
  }

  public triggerCarWash(): boolean {
    this.unlockAudioOnGesture();
    if (!this.openWorldActors || !this.openWorldState?.startCarWash) return false;
    const p = this.openWorldActors.getPlayerStatus();
    if (p.isWashing) return false;
    const ok = this.openWorldState.startCarWash(p.x, p.z);
    if (ok) {
      this.openWorldActors.setCarWashLocked(true, 0, false);
      this.emitStats(true);
    }
    return ok;
  }

  public enterOrExitVehicle(): void {
    this.unlockAudioOnGesture();
    this.openWorldActors?.enterOrExitVehicle();
    this.emitStats(true);
  }

  public enterPassengerSeat(): void {
    this.unlockAudioOnGesture();
    this.openWorldActors?.enterPassengerSeat();
    this.emitStats(true);
  }

  public setOnFootMove(x: number, y: number, run: boolean): void {
    this.openWorldActors?.setOnFootMove(x, y, run);
  }

  public orbitOnFootCamera(dx: number, dy: number): void {
    this.openWorldActors?.orbitOnFootCamera(dx, dy);
  }

  public toggleHood(): void {
    this.openWorldActors?.toggleHood();
    this.emitStats(true);
  }

  public toggleBoot(): void {
    this.openWorldActors?.toggleBoot();
    this.emitStats(true);
  }

  public summonCarNearPlayer(): void {
    this.unlockAudioOnGesture();
    this.openWorldActors?.summonCarNearPlayer();
    this.emitStats(true);
  }

  public getOpenWorldMapData(): OpenWorldMapData | null {
    return this.openWorldState?.getMapRenderData() ?? null;
  }

  public getTrafficPositions(): readonly TrafficDotInfo[] {
    return this.openWorldActors?.getTrafficPositions() ?? [];
  }

  public getParktronicDistances(): { front: number; rear: number } | null {
    return this.openWorldActors?.getParktronicDistances() ?? null;
  }

  public getFps(): number {
    return this.measuredFps;
  }

  public getShowroomExhaustTipCount(): number | null {
    return this.showroomExhaustTipCount;
  }

  public getDebugSnapshot() {
    const pStatus = this.openWorldActors?.getPlayerStatus();
    const solar = computeSolarState(this.timeOfDay);
    return {
      loaded: this.isLoaded,
      mode: this.garageLocked ? 'garage' : this.freeCam ? 'freecam' : 'play',
      currentArea: this.currentArea,
      activeZone: this.activeZone,
      districtsLoaded: this.districtsLoaded,
      timeMode: this.timeMode,
      timeOfDay: Number(this.timeOfDay.toFixed(2)),
      sun: solar,
      car: pStatus
        ? {
            x: Number(pStatus.x.toFixed(2)),
            y: Number(pStatus.y.toFixed(2)),
            z: Number(pStatus.z.toFixed(2)),
            yaw: Number(pStatus.yaw.toFixed(3)),
            speedKmh: pStatus.speedKmh,
            health: pStatus.vehicleHealth,
            engineState: pStatus.engineState,
            gearLabel: pStatus.gearLabel,
          }
        : null,
    };
  }

  public cycleGarageCornerView(): void {
    this.unlockAudioOnGesture();
    this.applyGarageViewForCurrentAspect(this.garageViewIdx + 1, this.isSoftwareGl);
    if (this.isSoftwareGl) {
      this.renderImmediateFrame();
    }
  }

  public focusGarageView(index: number): void {
    this.unlockAudioOnGesture();
    this.garageLocked = true;
    this.updateCameraFov();
    this.applyGarageViewForCurrentAspect(index, false);
  }

  public resetGarageShowcase(): void {
    this.exitExteriorWorkshop(false);
    this.exitCarUpgradeBay();
    this.focusGarageView(0);
  }

  public snapShowroomToShowcase(): void {
    this.garageLocked = true;
    this.freeCam = false;
    this.carUpgradePhase = 'idle';
    this.upgradeSeq = null;
    this.pendingShowroomArrival = false;
    this.garageArrivalStage = 'parked';
    this.isFlying = false;
    this.syncViewportDimensions(true);
    this.updateCameraFov();
    this.updateCustomDistrictVisibility();
    this.customDistricts?.setMiddleGarageDoorClosed(true, true);
    if (this.showroomArrival) {
      this.showroomArrival.active = false;
      this.showroomArrival.applyPose(1, 0, 0, 0, 0, false, true);
    }
    this.applyGarageViewForCurrentAspect(0, true);
    this.updateGarageShadowMode(true);
    this.syncAtmosphereImmediate(0.016);
    this.renderImmediateFrame();
  }

  private applyUpgradeBayLighting(active: boolean): void {
    const upgBay = SAVED_GARAGE_CONFIG.upgradeBay;
    if (active) {
      if (!this.upgradeBayLight) {
        this.upgradeBayLight = new THREE.PointLight(0xfffaf2, 0, 28, 1.35);
        this.scene.add(this.upgradeBayLight);
      }
      this.upgradeBayLight.position.set(upgBay.x, 4.9, upgBay.z);
      this.upgradeBayLight.intensity = 2.85;

      if (!this.upgradeBayKeyLight) {
        this.upgradeBayKeyLight = new THREE.DirectionalLight(0xfffdf8, 0);
        this.upgradeBayKeyTarget = new THREE.Object3D();
        this.scene.add(this.upgradeBayKeyTarget);
        this.upgradeBayKeyLight.target = this.upgradeBayKeyTarget;
        const mapDim = this.isMobile || this.isIOS ? 1024 : 2048;
        this.upgradeBayKeyLight.shadow.mapSize.set(mapDim, mapDim);
        this.upgradeBayKeyLight.shadow.camera.left = -5.2;
        this.upgradeBayKeyLight.shadow.camera.right = 5.2;
        this.upgradeBayKeyLight.shadow.camera.top = 5.2;
        this.upgradeBayKeyLight.shadow.camera.bottom = -5.2;
        this.upgradeBayKeyLight.shadow.camera.near = 1.5;
        this.upgradeBayKeyLight.shadow.camera.far = 18.0;
        this.upgradeBayKeyLight.shadow.bias = -0.0004;
        this.upgradeBayKeyLight.shadow.normalBias = 0.025;
        this.upgradeBayKeyLight.shadow.camera.updateProjectionMatrix();
        this.scene.add(this.upgradeBayKeyLight);
      }
      this.upgradeBayKeyLight.position.set(upgBay.x - 2.8, 6.4, upgBay.z + 2.8);
      if (this.upgradeBayKeyTarget) {
        this.upgradeBayKeyTarget.position.set(upgBay.x, upgBay.y, upgBay.z);
      }
      this.upgradeBayKeyLight.intensity = 2.75;
      this.upgradeBayKeyLight.castShadow =
        !this.isSoftwareGl && this.currentSettings.graphics.shadows !== 'off';

      this.renderer.toneMappingExposure = 1.08;
      this.scene.environmentIntensity = 0.82;
    } else {
      if (this.upgradeBayLight) {
        this.upgradeBayLight.intensity = 0;
      }
      if (this.upgradeBayKeyLight) {
        this.upgradeBayKeyLight.intensity = 0;
        this.upgradeBayKeyLight.castShadow = false;
      }
      this.renderer.toneMappingExposure = 1.06;
      this.scene.environmentIntensity = this.isMobile || this.isIOS ? 0.76 : 0.74;
    }
  }

  public enterCarUpgradeBay(): void {
    this.exitExteriorWorkshop(false);
    this.unlockAudioOnGesture();
    this.garageLocked = true;
    this.syncViewportDimensions(false);
    this.isFlying = false;
    this.pendingShowroomArrival = false;
    if (this.showroomArrival) {
      this.showroomArrival.active = false;
    }
    this.customDistricts?.prioritizeZone('cpm_garage');
    // Keep GarageDoor closed initially and animate it OPEN first before driving the car inside!
    this.customDistricts?.setMiddleGarageDoorClosed(true, true);
    this.customDistricts?.setMiddleGarageDoorClosed(false, false);

    this.applyUpgradeBayLighting(true);

    const bay = SAVED_GARAGE_CONFIG.bayEntry;
    this.carUpgradePhase = 'opening_door';
    this.upgradeSeq = {
      elapsed: 0,
      duration: 2.95,
      doorWaitElapsed: 0,
      lastX: bay.x,
      lastZ: bay.z,
      lastYaw: -Math.PI * 0.5,
      wheelRollAngle: 0,
      steerRad: 0,
      startCamPos: this.camera.position.clone(),
      startCamTarget: this.controls.target.clone(),
    };
    this.showroomArrival?.setWorldPose(bay.x, bay.z, -Math.PI * 0.5, 0, 0, 0, false);
    this.updateGarageShadowMode(true);
    this.emitStats(true);
  }

  public exitCarUpgradeBay(): void {
    this.exitExteriorWorkshop(false);
    this.showroomUpgradeTab = null;
    this.showroomRevHeld = false;
    this.showroomRevFlame = 0;
    this.showroomRevFlameHold = 0;
    this.showroomExhaustRig?.setExhaustFx(0, 0, 0, 1, false);
    this.showroomHoodState.target = 0;
    this.showroomSteerPreviewTarget = 0;
    if (this.carUpgradePhase === 'idle' && !this.upgradeSeq) return;
    this.carUpgradePhase = 'idle';
    this.upgradeSeq = null;
    this.applyUpgradeBayLighting(false);
    this.updateCustomDistrictVisibility();
    this.syncViewportDimensions(false);
    this.customDistricts?.setMiddleGarageDoorClosed(true, false);
    const bay = SAVED_GARAGE_CONFIG.bayEntry;
    this.showroomArrival?.setWorldPose(bay.x, bay.z, -Math.PI * 0.5, 0, 0, 0, false);
    this.updateGarageShadowMode(true);
    this.focusGarageView(0);
    this.emitStats(true);
  }

  public setShowroomUpgradeTab(tab: string | null): void {
    this.showroomUpgradeTab = tab;
    this.showroomHoodState.target = tab === 'tuning' || tab === 'tuning_engine' ? 1 : 0;
    if (!tab || !tab.startsWith('tuning')) {
      this.showroomRevHeld = false;
      this.showroomRevFlame = 0;
      this.showroomRevFlameHold = 0;
      this.showroomExhaustRig?.setExhaustFx(0, 0, 0, 1, false);
    }
    if (
      !this.inExteriorWorkshop &&
      (this.carUpgradePhase === 'ready' || this.carUpgradePhase === 'closing_door')
    ) {
      const preset = getUpgradeBayCameraPreset(tab, this.camera.aspect);
      _camFlyPos.set(preset.position.x, preset.position.y, preset.position.z);
      _camFlyTarget.set(preset.target.x, preset.target.y, preset.target.z);
      this.isFlying = true;
    }
    this.syncShowroomTuning();
  }

  public setShowroomRevHeld(held: boolean): void {
    if (held) {
      this.unlockAudioOnGesture();
      carAudioEngine.startGarageEngineOnGesture();
    }
    this.showroomRevHeld = held;
  }

  public previewShowroomPaintDirect(opts: {
    exteriorFinish?: string;
    exteriorPaintHex?: string;
    windowPaintHex?: string;
    wheelPaintHex?: string;
    caliperPaintHex?: string;
    bodyKitPaintHex?: string;
  }): void {
    this.showroomTuning?.applyPaintFast(opts);
  }

  public previewShowroomVinylsDirect(vinyls: readonly VehicleVinylLayer[]): void {
    this.showroomTuning?.applyVinylsFast(vinyls);
  }

  public previewShowroomBodyKitDirect(selections: Record<string, string>, instant = false): void {
    this.showroomTuning?.applyBodyKitFast(selections, instant);
  }

  public getActiveBodyKitCatalog() {
    return this.showroomTuning?.getBuiltInBodyKits() ?? null;
  }

  /**
   * Renders real 3D offscreen thumbnails directly from the loaded showroom GLB's actual
   * Stock_* and Upgrade_* body swap nodes (zero fake SVGs). Cached per model URL.
   */
  public getShowroomBodyKitPartThumbnails(): Record<string, string> {
    const modelUrl = this.showroomCurrentUrl;
    const tuning = this.showroomTuning;
    if (!modelUrl || !tuning || !this.renderer) return {};
    const cached = this.showroomBodyKitThumbsCache.get(modelUrl);
    if (cached) return cached;

    const catalog = tuning.getBuiltInBodyKits();
    const nodeMap = tuning.getBodyKitNodeMap();
    if (!catalog || nodeMap.size === 0) return {};

    // Ensure world matrices are fresh on the active showroom car before cloning parts
    this.showroomGroup?.updateMatrixWorld(true);
    const rootInv = new THREE.Matrix4();
    if (this.showroomGroup) {
      rootInv.copy(this.showroomGroup.matrixWorld).invert();
    }

    const w = 144;
    const h = 108;
    const rt = new THREE.WebGLRenderTarget(w, h, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
    });
    const pixels = new Uint8Array(w * h * 4);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = w;
    outCanvas.height = h;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) {
      rt.dispose();
      return {};
    }

    const partScene = new THREE.Scene();
    partScene.environment = this.scene.environment;
    const hemi = new THREE.HemisphereLight(0xffffff, 0x9fb0c6, 2.15);
    const key = new THREE.DirectionalLight(0xffffff, 2.65);
    key.position.set(4, 5, 6);
    const fill = new THREE.DirectionalLight(0xdcebff, 1.65);
    fill.position.set(-5, 3, -4);
    const rim = new THREE.DirectionalLight(0xffffff, 1.35);
    rim.position.set(0, 4, -6);
    partScene.add(hemi, key, fill, rim);

    const cam = new THREE.PerspectiveCamera(32, w / h, 0.05, 50);
    const partHolder = new THREE.Group();
    partScene.add(partHolder);

    const prevRT = this.renderer.getRenderTarget();
    const prevClearColor = new THREE.Color();
    this.renderer.getClearColor(prevClearColor);
    const prevClearAlpha = this.renderer.getClearAlpha();
    const prevAutoClear = this.renderer.autoClear;
    const lut = LINEAR_TO_SRGB_LUT;

    // Detect front direction in showroomGroup local space from front/rear bumper nodes
    const getNodeLocalZ = (slotId: string): number | null => {
      const slot = catalog.slots.find((s) => s.id === slotId);
      if (!slot) return null;
      const optWithNodes = slot.options.find((o) => o.showNodes.length > 0);
      if (!optWithNodes) return null;
      const objs = nodeMap.get(optWithNodes.showNodes[0]);
      if (!objs || objs.length === 0) return null;
      const p = new THREE.Vector3();
      objs[0].getWorldPosition(p).applyMatrix4(rootInv);
      return p.z;
    };
    const fZ = getNodeLocalZ('front_bumper');
    const rZ = getNodeLocalZ('rear_bumper');
    const frontSignZ = fZ !== null && rZ !== null ? (fZ >= rZ ? 1 : -1) : 1;

    const results: Record<string, string> = {};
    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();
    const parentWorld = new THREE.Matrix4();
    const localUnscaled = new THREE.Matrix4();
    const finalMat = new THREE.Matrix4();

    try {
      this.renderer.setRenderTarget(rt);
      this.renderer.autoClear = true;
      this.renderer.setClearColor(0x000000, 0);

      for (const slot of catalog.slots) {
        for (const opt of slot.options) {
          if (opt.showNodes.length === 0) continue;

          while (partHolder.children.length > 0) {
            partHolder.remove(partHolder.children[0]);
          }

          let added = 0;
          for (const nodeName of opt.showNodes) {
            const objs = nodeMap.get(nodeName);
            if (!objs) continue;
            for (const src of objs) {
              const clone = src.clone(true);
              const stripRemovals: THREE.Object3D[] = [];
              clone.visible = true;
              clone.traverse((sub) => {
                if (sub.name && /^(Fire_puff|Fire_GroundGlow|FirePoint_|Flame_)/i.test(sub.name)) {
                  stripRemovals.push(sub);
                  return;
                }
                sub.visible = true;
              });
              for (const rem of stripRemovals) {
                rem.parent?.remove(rem);
              }
              // Compose transform relative to showroomGroup with src's own scale restored to (1,1,1)
              // so Upgrade_* parts hidden at scale 0.0001 render at full true 3D size and angle.
              if (src.parent) {
                parentWorld.copy(src.parent.matrixWorld);
              } else {
                parentWorld.identity();
              }
              localUnscaled.compose(src.position, src.quaternion, tmpScale.set(1, 1, 1));
              finalMat.copy(rootInv).multiply(parentWorld).multiply(localUnscaled);
              finalMat.decompose(tmpPos, tmpQuat, tmpScale);
              clone.position.copy(tmpPos);
              clone.quaternion.copy(tmpQuat);
              clone.scale.copy(tmpScale);
              clone.updateMatrixWorld(true);
              partHolder.add(clone);
              added++;
            }
          }

          if (added === 0) continue;
          partHolder.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(partHolder);
          if (box.isEmpty()) continue;

          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          // Center every part neatly at origin
          for (const child of partHolder.children) {
            child.position.sub(center);
          }
          partHolder.updateMatrixWorld(true);

          const maxDim = Math.max(size.x, size.y, size.z, 0.2);
          const dist = maxDim * 1.32;
          const sid = slot.id;
          if (sid === 'rear_bumper' || sid === 'spoiler' || sid === 'exhaust') {
            cam.position.set(dist * 0.56, dist * 0.38, -frontSignZ * dist * 0.92);
          } else if (sid === 'fenders' || sid === 'side_skirts' || sid === 'widebody') {
            cam.position.set(dist * 0.96, dist * 0.34, frontSignZ * dist * 0.45);
          } else if (sid === 'roof') {
            cam.position.set(dist * 0.52, dist * 0.55, frontSignZ * dist * 0.92);
          } else if (sid === 'hood') {
            cam.position.set(dist * 0.48, dist * 0.72, frontSignZ * dist * 0.78);
          } else {
            cam.position.set(dist * 0.52, dist * 0.34, frontSignZ * dist * 0.96);
          }
          cam.lookAt(0, 0, 0);
          cam.updateMatrixWorld(true);

          this.renderer.clear(true, true, true);
          this.renderer.render(partScene, cam);
          this.renderer.readRenderTargetPixels(rt, 0, 0, w, h, pixels);

          const imgData = ctx.createImageData(w, h);
          const dst = imgData.data;
          const rowBytes = w * 4;
          for (let y = 0; y < h; y++) {
            const srcOffset = (h - 1 - y) * rowBytes;
            const dstOffset = y * rowBytes;
            for (let i = 0; i < rowBytes; i += 4) {
              const a = pixels[srcOffset + i + 3];
              if (a === 0) {
                dst[dstOffset + i] = 0;
                dst[dstOffset + i + 1] = 0;
                dst[dstOffset + i + 2] = 0;
                dst[dstOffset + i + 3] = 0;
              } else if (a === 255) {
                dst[dstOffset + i] = lut[pixels[srcOffset + i]];
                dst[dstOffset + i + 1] = lut[pixels[srcOffset + i + 1]];
                dst[dstOffset + i + 2] = lut[pixels[srcOffset + i + 2]];
                dst[dstOffset + i + 3] = 255;
              } else {
                const invA = 255 / a;
                dst[dstOffset + i] = lut[Math.min(255, Math.round(pixels[srcOffset + i] * invA))];
                dst[dstOffset + i + 1] = lut[Math.min(255, Math.round(pixels[srcOffset + i + 1] * invA))];
                dst[dstOffset + i + 2] = lut[Math.min(255, Math.round(pixels[srcOffset + i + 2] * invA))];
                dst[dstOffset + i + 3] = a;
              }
            }
          }
          ctx.putImageData(imgData, 0, 0);
          results[`${slot.id}:${opt.id}`] = outCanvas.toDataURL('image/png');
        }
      }
    } finally {
      this.renderer.setClearColor(prevClearColor, prevClearAlpha);
      this.renderer.autoClear = prevAutoClear;
      this.renderer.setRenderTarget(prevRT);
      rt.dispose();
    }

    if (Object.keys(results).length > 0) {
      this.showroomBodyKitThumbsCache.set(modelUrl, results);
    }
    return results;
  }

  public setShowroomOrbitEnabled(enabled: boolean): void {
    this.controls.enabled = enabled;
  }

  public raycastShowroomCarBody(
    clientX: number,
    clientY: number,
  ): {
    side: 'side_both' | 'top' | 'front' | 'rear';
    x: number;
    y: number;
    screenX: number;
    screenY: number;
  } | null {
    const tuning = this.showroomTuning;
    if (!tuning || !this.showroomGroup) return null;
    const paintMeshes = tuning.getPaintMeshes();
    if (!paintMeshes.length) return null;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, this.camera);
    const hits = raycaster.intersectObjects(paintMeshes, false);
    if (!hits.length) return null;

    const hit = hits[0];
    const hitMesh = hit.object as THREE.Mesh;
    const { min, size } = tuning.getBodyBoundsLocal();
    const safeSizeX = Math.max(0.01, size.x);
    const safeSizeY = Math.max(0.01, size.y);
    const safeSizeZ = Math.max(0.01, size.z);

    // Transform hit point & normal into exact mesh-local shader space (matching vDecalPos / vDecalNormal)
    const pLocal = hitMesh.worldToLocal(hit.point.clone());
    const pNormX = Math.max(0, Math.min(1, (pLocal.x - min.x) / safeSizeX));
    const pNormY = Math.max(0, Math.min(1, (pLocal.y - min.y) / safeSizeY));
    const pNormZ = Math.max(0, Math.min(1, (pLocal.z - min.z) / safeSizeZ));

    const nDir = hit.face ? hit.face.normal.clone().normalize() : new THREE.Vector3(1, 0, 0);
    const absX = Math.abs(nDir.x);
    const absY = Math.abs(nDir.y);
    const absZ = Math.abs(nDir.z);

    let side: 'side_both' | 'top' | 'front' | 'rear';
    let uLocal: number;
    let vLocal: number;

    if (absX >= absY && absX >= absZ) {
      side = 'side_both';
      uLocal = nDir.x >= 0 ? 1 - pNormZ : pNormZ;
      vLocal = pNormY;
    } else if (nDir.y >= absZ) {
      side = 'top';
      uLocal = 1 - pNormX;
      vLocal = pNormZ;
    } else if (nDir.z >= 0) {
      side = 'front';
      uLocal = 1 - pNormX;
      vLocal = pNormY;
    } else {
      side = 'rear';
      uLocal = pNormX;
      vLocal = pNormY;
    }

    const clampCoord = (v: number) => Math.max(-0.95, Math.min(0.95, Number(((v - 0.5) * 2).toFixed(3))));
    return {
      side,
      x: clampCoord(uLocal),
      y: clampCoord(vLocal),
      screenX: clientX,
      screenY: clientY,
    };
  }

  public projectShowroomDecalToScreen(layer: {
    side: 'side_both' | 'top' | 'front' | 'rear';
    x: number;
    y: number;
  }): { x: number; y: number; visible: boolean } | null {
    const tuning = this.showroomTuning;
    if (!tuning || !this.showroomGroup) return null;
    const paintMeshes = tuning.getPaintMeshes();
    if (!paintMeshes.length) return null;

    // Pick largest paint mesh as stable reference frame matching decalBounds
    let refMesh = paintMeshes[0];
    let bestSpan = 0;
    for (let i = 0; i < paintMeshes.length; i++) {
      const m = paintMeshes[i];
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox;
      if (!bb) continue;
      const span = bb.max.distanceToSquared(bb.min);
      if (span > bestSpan) {
        bestSpan = span;
        refMesh = m;
      }
    }

    const { min, size } = tuning.getBodyBoundsLocal();
    const uLocal = Math.max(0.02, Math.min(0.98, layer.x * 0.5 + 0.5));
    const vLocal = Math.max(0.02, Math.min(0.98, layer.y * 0.5 + 0.5));

    const camLocal = refMesh.worldToLocal(this.camera.position.clone());
    const midX = min.x + size.x * 0.5;
    const midY = min.y + size.y * 0.5;
    const midZ = min.z + size.z * 0.5;

    const pSurfaceLocal = new THREE.Vector3(midX, midY, midZ);
    const rayStartLocal = new THREE.Vector3(midX, midY, midZ);
    const rayEndLocal = new THREE.Vector3(midX, midY, midZ);

    if (layer.side === 'side_both') {
      const rightSide = camLocal.x >= midX;
      const pNormZ = rightSide ? 1 - uLocal : uLocal;
      const py = min.y + vLocal * size.y;
      const pz = min.z + pNormZ * size.z;
      pSurfaceLocal.set(rightSide ? min.x + size.x : min.x, py, pz);
      rayStartLocal.set(rightSide ? min.x + size.x + 1.2 : min.x - 1.2, py, pz);
      rayEndLocal.set(midX, py, pz);
    } else if (layer.side === 'top') {
      const px = min.x + (1 - uLocal) * size.x;
      const pz = min.z + vLocal * size.z;
      pSurfaceLocal.set(px, min.y + size.y, pz);
      rayStartLocal.set(px, min.y + size.y + 1.2, pz);
      rayEndLocal.set(px, min.y, pz);
    } else if (layer.side === 'front') {
      const px = min.x + (1 - uLocal) * size.x;
      const py = min.y + vLocal * size.y;
      pSurfaceLocal.set(px, py, min.z + size.z);
      rayStartLocal.set(px, py, min.z + size.z + 1.2);
      rayEndLocal.set(px, py, midZ);
    } else {
      const px = min.x + uLocal * size.x;
      const py = min.y + vLocal * size.y;
      pSurfaceLocal.set(px, py, min.z);
      rayStartLocal.set(px, py, min.z - 1.2);
      rayEndLocal.set(px, py, midZ);
    }

    refMesh.updateWorldMatrix(true, false);
    let worldPoint = refMesh.localToWorld(pSurfaceLocal.clone());
    const worldStart = refMesh.localToWorld(rayStartLocal.clone());
    const worldEnd = refMesh.localToWorld(rayEndLocal.clone());
    const dir = worldEnd.sub(worldStart).normalize();

    const raycaster = new THREE.Raycaster(worldStart, dir, 0.05, 5.0);
    const hits = raycaster.intersectObjects(paintMeshes, false);
    if (hits.length > 0) {
      worldPoint = hits[0].point;
    }

    const projected = worldPoint.clone().project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const sx = rect.left + (projected.x * 0.5 + 0.5) * rect.width;
    const sy = rect.top + (-projected.y * 0.5 + 0.5) * rect.height;
    const visible =
      projected.z >= -1 &&
      projected.z <= 1 &&
      sx >= rect.left - 40 &&
      sx <= rect.right + 40 &&
      sy >= rect.top - 40 &&
      sy <= rect.bottom + 40;

    return { x: sx, y: sy, visible };
  }

  public triggerShowroomEquipRev(opts?: {
    engineSwapped?: boolean;
    exhaustUpgraded?: boolean;
  }): void {
    this.unlockAudioOnGesture();
    carAudioEngine.triggerEquipEngineVoice();
    this.showroomEquipRevRemaining = opts?.engineSwapped ? 0.50 : 0.42;
    if (opts?.exhaustUpgraded) {
      this.triggerShowroomPopBurst();
    }
  }

  public triggerShowroomPopBurst(): void {
    this.unlockAudioOnGesture();
    carAudioEngine.startGarageEngineOnGesture();
    const spec =
      this.resolveShowroomVehicleSpec(this.showroomCurrentUrl, this.showroomVehicleId) ??
      null;
    const eff = spec ? getEffectiveVehicleSpecs(spec) : null;
    this.showroomRevFlame = 0.96;
    this.showroomRevFlameHold = Math.max(
      this.showroomRevFlameHold,
      eff?.upgrade.exhaustShot ? 0.14 : eff?.upgrade.exhaustBurble ? 0.10 : 0.08,
    );
    this.showroomRevPopSeq = (this.showroomRevPopSeq + 1) % 1_000_000;
    if (eff?.upgrade.exhaustBurble && !eff.upgrade.exhaustShot) {
      carAudioEngine.triggerOverrunBurble(0.95);
    } else {
      carAudioEngine.triggerShiftPop(0.98, Boolean(eff?.upgrade.exhaustShot));
    }
  }

  private unloadWorkshopScene(): void {
    this.workshopExitToken += 1;
    this.inExteriorWorkshop = false;

    const wScene = this.workshopScene;
    if (wScene) {
      if (this.showroomGroup && this.showroomGroup.parent === wScene) {
        wScene.remove(this.showroomGroup);
      }

      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      const disposedTex = new Set<THREE.Texture>();

      wScene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
          disposedGeos.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (!mat || disposedMats.has(mat)) continue;
          disposedMats.add(mat);
          const rec = mat as unknown as Record<string, unknown>;
          for (const key of Object.keys(rec)) {
            const val = rec[key];
            if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
              const tex = val as THREE.Texture;
              if (!disposedTex.has(tex)) {
                disposedTex.add(tex);
                tex.dispose();
              }
            }
          }
          mat.dispose();
        }
      });

      wScene.environment = null;
      wScene.clear();
      this.workshopScene = null;
      this.workshopGroup = null;
    }

    if (this.workshopEnvRT) {
      this.workshopEnvRT.dispose();
      this.workshopEnvRT = null;
    }
  }

  private buildWorkshopStudioEnvTexture(): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x4b5563);

    const floorGeo = new THREE.PlaneGeometry(24, 24);
    const floorMat = new THREE.MeshBasicMaterial({ color: 0x2f3640 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI * 0.5;
    floor.position.y = -2.2;
    envScene.add(floor);

    const barGeo = new THREE.BoxGeometry(0.24, 4.6, 0.14);
    const barMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (let i = -2; i <= 2; i++) {
      const strip = new THREE.Mesh(barGeo, barMat);
      strip.position.set(-5.0, 2.2, i * 2.5);
      strip.rotation.x = -0.58;
      envScene.add(strip);
    }

    // Balanced studio softbox panels for crisp clearcoat highlights without milky white wash
    const softboxGeo = new THREE.PlaneGeometry(9.0, 3.2);
    const softboxMat = new THREE.MeshBasicMaterial({ color: 0xd8e2ed, side: THREE.DoubleSide });
    const frontPanel = new THREE.Mesh(softboxGeo, softboxMat);
    frontPanel.position.set(5.4, 2.1, 0);
    frontPanel.rotation.y = Math.PI * 0.5;
    const endPanelA = new THREE.Mesh(softboxGeo, softboxMat);
    endPanelA.position.set(0, 2.1, -5.8);
    const endPanelB = new THREE.Mesh(softboxGeo, softboxMat);
    endPanelB.position.set(0, 2.1, 5.8);
    envScene.add(frontPanel, endPanelA, endPanelB);

    const ceilGeo = new THREE.BoxGeometry(0.45, 0.08, 12.0);
    const ceilLeft = new THREE.Mesh(ceilGeo, barMat);
    ceilLeft.position.set(-1.6, 4.8, 0);
    const ceilRight = new THREE.Mesh(ceilGeo, barMat);
    ceilRight.position.set(1.8, 4.8, 0);
    envScene.add(ceilLeft, ceilRight);

    const rt = pmrem.fromScene(envScene, 0.015);
    floorGeo.dispose();
    floorMat.dispose();
    barGeo.dispose();
    barMat.dispose();
    softboxGeo.dispose();
    softboxMat.dispose();
    ceilGeo.dispose();
    pmrem.dispose();
    return rt;
  }

  private buildWorkshopSprayBoothBackdrop(floorY: number): THREE.Group {
    const booth = new THREE.Group();
    booth.name = 'Studio_Spray_Booth';

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x67707b,
      roughness: 0.72,
      metalness: 0.14,
    });
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x222831,
      roughness: 0.55,
      metalness: 0.35,
    });
    const ledMat = new THREE.MeshBasicMaterial({
      color: 0xf8fbff,
      toneMapped: false,
    });
    const ledHousingMat = new THREE.MeshStandardMaterial({
      color: 0x3b424d,
      roughness: 0.45,
      metalness: 0.45,
    });

    // Smooth rear booth wall behind car (-X side)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 5.4, 20.0), wallMat);
    backWall.position.set(-5.15, floorY + 2.7, 4.5);
    backWall.receiveShadow = true;
    booth.add(backWall);

    // Lower baseboard trim on rear booth wall
    const baseTrim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 20.0), darkTrimMat);
    baseTrim.position.set(-5.12, floorY + 0.12, 4.5);
    booth.add(baseTrim);

    // 5 crisp diagonal studio LED light strips along rear booth wall (matching Image 4)
    const stripZCenters = [7.8, 5.25, 2.7, 0.15, -2.4];
    for (const sz of stripZCenters) {
      const fixture = new THREE.Group();
      fixture.position.set(-5.04, floorY + 2.55, sz);
      fixture.rotation.x = -0.58;

      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.06, 4.65, 0.14), ledHousingMat);
      const emitter = new THREE.Mesh(new THREE.BoxGeometry(0.04, 4.58, 0.085), ledMat);
      emitter.position.x = 0.03;
      fixture.add(housing, emitter);
      booth.add(fixture);
    }

    // Overhead studio LED light bars for crisp roof & hood reflections
    for (const ox of [-2.2, 0.1, 2.4]) {
      const ceilBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 13.0), ledMat);
      ceilBar.position.set(ox, floorY + 4.95, 4.5);
      booth.add(ceilBar);
    }

    // Far-right booth wall (-Z side, out past car nose cone area)
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(16.0, 5.4, 0.16), wallMat);
    rightWall.position.set(2.8, floorY + 2.7, -5.2);
    booth.add(rightWall);

    // Left spray-booth double doors (+Z side, visible cleanly on screen left behind car)
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(15.6, 5.4, 0.18), darkTrimMat);
    doorFrame.position.set(2.6, floorY + 2.7, 10.25);
    booth.add(doorFrame);

    const doorPanelMat = new THREE.MeshStandardMaterial({
      color: 0x9aa2ac,
      roughness: 0.42,
      metalness: 0.25,
    });
    const doorGlassMat = new THREE.MeshStandardMaterial({
      color: 0x11161e,
      roughness: 0.12,
      metalness: 0.65,
    });
    const orangeAccentMat = new THREE.MeshStandardMaterial({
      color: 0xd96b1f,
      roughness: 0.48,
      metalness: 0.12,
    });

    for (const dx of [-3.45, -1.65]) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.66, 3.65, 0.08), doorPanelMat);
      leaf.position.set(dx, floorY + 1.84, 10.14);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.95, 0.09), doorGlassMat);
      pane.position.set(dx, floorY + 2.15, 10.12);
      booth.add(leaf, pane);
    }
    const jambStripe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.7, 0.12), orangeAccentMat);
    jambStripe.position.set(-4.35, floorY + 1.85, 10.11);
    booth.add(jambStripe);

    // Clean light-grey satin epoxy floor & crisp orange bay boundary lines
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x868e97,
      roughness: 0.48,
      metalness: 0.08,
    });
    const epoxyFloor = new THREE.Mesh(new THREE.PlaneGeometry(16.2, 16.0), floorMat);
    epoxyFloor.rotation.x = -Math.PI * 0.5;
    epoxyFloor.position.set(2.8, floorY + 0.002, 2.5);
    epoxyFloor.receiveShadow = true;
    booth.add(epoxyFloor);

    const bayLineMat = new THREE.MeshBasicMaterial({ color: 0xe07a24 });
    const lineLeft = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 0.045), bayLineMat);
    lineLeft.rotation.x = -Math.PI * 0.5;
    lineLeft.position.set(0, floorY + 0.005, 8.2);
    const lineRight = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 0.045), bayLineMat);
    lineRight.rotation.x = -Math.PI * 0.5;
    lineRight.position.set(0, floorY + 0.005, 1.1);
    const lineBack = new THREE.Mesh(new THREE.PlaneGeometry(0.045, 7.1), bayLineMat);
    lineBack.rotation.x = -Math.PI * 0.5;
    lineBack.position.set(-2.38, floorY + 0.005, 4.65);
    booth.add(lineLeft, lineRight, lineBack);

    // Minimal far-corner accents (well behind and to right of car nose, clear of camera)
    const coneBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.32), darkTrimMat);
    coneBase.position.set(-4.35, floorY + 0.015, -1.5);
    const coneBody = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.44, 14), orangeAccentMat);
    coneBody.position.set(-4.35, floorY + 0.24, -1.5);
    const blowerBox = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.95, 0.65), doorPanelMat);
    blowerBox.position.set(-4.45, floorY + 0.48, -3.5);
    booth.add(coneBase, coneBody, blowerBox);

    booth.updateMatrixWorld(true);
    booth.traverse((o) => {
      o.matrixAutoUpdate = false;
    });
    return booth;
  }

  private ensureWorkshopSceneLoaded(): void {
    if (this.workshopScene && this.workshopGroup) return;

    // Reuse the already-compiled garage PMREM environment map on mobile/iOS to eliminate blinks,
    // shader recompile stalls, and memory spikes when opening the Exterior Workshop.
    if (!this.isMobile && !this.isIOS && !this.workshopEnvRT && !this.isContextLost) {
      try {
        this.workshopEnvRT = this.buildWorkshopStudioEnvTexture();
      } catch {
        this.workshopEnvRT = null;
      }
    }

    const wScene = new THREE.Scene();
    wScene.background = new THREE.Color(0x4a5360);
    wScene.environment = this.workshopEnvRT?.texture ?? this.scene.environment ?? null;
    wScene.environmentIntensity = 0.72;

    const floorY = 0.01;
    this.workshopFloorY = floorY;
    this.workshopCarPos.set(0, floorY, 4.65);

    const studioBooth = this.buildWorkshopSprayBoothBackdrop(floorY);
    wScene.add(studioBooth);

    // Crisp studio spray-booth lighting: rich shadow contrast with clean paint highlights
    const ambient = new THREE.AmbientLight(0xeef4fb, 0.42);
    const hemi = new THREE.HemisphereLight(0xeef6ff, 0x3b4450, 0.68);
    const key = new THREE.DirectionalLight(0xffffff, 2.05);
    key.position.set(3.2, 5.8, 2.4);
    key.target.position.set(0, floorY + 0.5, 4.65);
    if (!this.isSoftwareGl && !this.isSmartTv) {
      key.castShadow = true;
      key.shadow.mapSize.set(this.isMobile ? 1024 : 2048, this.isMobile ? 1024 : 2048);
      key.shadow.camera.near = 0.5;
      key.shadow.camera.far = 18;
      key.shadow.camera.left = -4.5;
      key.shadow.camera.right = 4.5;
      key.shadow.camera.top = 4.5;
      key.shadow.camera.bottom = -4.5;
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.015;
    }
    const fill = new THREE.PointLight(0xeaf3ff, 7.5, 18, 1.45);
    fill.position.set(4.5, 2.2, 4.65);
    const rim = new THREE.PointLight(0xfff5e8, 6.0, 18, 1.45);
    rim.position.set(-3.4, 2.8, 6.2);

    wScene.add(ambient, hemi, key, key.target, fill, rim);

    this.workshopScene = wScene;
    this.workshopGroup = studioBooth;
  }

  private applyWorkshopCameraFraming(immediate: boolean, sideTarget?: 'side_both' | 'top' | 'front' | 'rear'): void {
    const viewMode = sideTarget ?? this.workshopViewMode;
    this.workshopViewMode = viewMode;
    const cx = this.workshopCarPos.x;
    const cy = this.workshopFloorY;
    const cz = this.workshopCarPos.z;
    const dist = computeWorkshopSideCameraDistance(this.camera.aspect, this.camera.fov);
    const portrait = this.camera.aspect < 1;
    const distScale = portrait ? 1.18 : 1.0;

    let pos: THREE.Vector3;
    let target: THREE.Vector3;

    if (viewMode === 'top') {
      pos = new THREE.Vector3(cx + 2.2 * distScale, cy + 4.15 * distScale, cz - 0.85);
      target = new THREE.Vector3(cx, cy + 0.62, cz);
    } else if (viewMode === 'front') {
      pos = new THREE.Vector3(cx + 1.85 * distScale, cy + 1.15, cz - 4.15 * distScale);
      target = new THREE.Vector3(cx, cy + 0.5, cz - 0.35);
    } else if (viewMode === 'rear') {
      pos = new THREE.Vector3(cx + 1.85 * distScale, cy + 1.2, cz + 4.25 * distScale);
      target = new THREE.Vector3(cx, cy + 0.54, cz + 0.25);
    } else {
      // Clean side profile facing right (yaw = 0 -> nose at -Z = screen right)
      pos = new THREE.Vector3(cx + dist, cy + 0.94, cz);
      target = new THREE.Vector3(cx, cy + 0.44, cz);
    }

    if (immediate) {
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.isFlying = false;
      this.isUserInteracting = false;
      // Clear stale OrbitControls damping momentum so portrait <-> landscape rotation locks dead-on the car
      const prevDamp = this.controls.enableDamping;
      this.controls.enableDamping = false;
      this.controls.update();
      this.controls.enableDamping = prevDamp;
    } else {
      _camFlyPos.copy(pos);
      _camFlyTarget.copy(target);
      this.isFlying = true;
    }
  }

  public focusWorkshopView(sideTarget: 'side_both' | 'top' | 'front' | 'rear'): void {
    if (!this.inExteriorWorkshop) return;
    this.applyWorkshopCameraFraming(false, sideTarget);
  }

  public async enterExteriorWorkshop(): Promise<boolean> {
    if (this.disposed) return false;
    if (this.workshopEnterPromise) {
      return this.workshopEnterPromise;
    }

    const exitToken = this.workshopExitToken;
    const task = (async (): Promise<boolean> => {
      try {
        this.ensureWorkshopSceneLoaded();
        if (this.disposed || exitToken !== this.workshopExitToken || !this.workshopScene) {
          return false;
        }

        const selected = getSelectedVehicleSpec();
        if (selected?.modelUrl && (!this.showroomGroup || this.showroomCurrentUrl !== selected.modelUrl)) {
          try {
            await this.previewShowroomCar(selected.modelUrl, selected.id);
          } catch {
            // Keep existing showroom car if preview swap failed
          }
        }
        if (this.disposed || exitToken !== this.workshopExitToken || !this.workshopScene) {
          return false;
        }

        if (!this.inExteriorWorkshop) {
          this.workshopSavedCamPos.copy(this.camera.position);
          this.workshopSavedCamTarget.copy(this.controls.target);
        }
        this.inExteriorWorkshop = true;
        this.isFlying = false;
        if (
          this.carUpgradePhase === 'opening_door' ||
          this.carUpgradePhase === 'driving_in' ||
          this.carUpgradePhase === 'closing_door'
        ) {
          this.carUpgradePhase = 'ready';
          this.upgradeSeq = null;
          this.customDistricts?.setMiddleGarageDoorClosed(true, true);
        }
        if (this.showroomArrival) {
          this.showroomArrival.active = false;
        }
        this.showroomHoodState.target = 0;
        this.showroomSteerPreviewTarget = 0;

        if (this.showroomGroup) {
          this.workshopScene.add(this.showroomGroup);
          this.showroomSetCustomPose?.(
            this.workshopCarPos.x,
            this.workshopFloorY,
            this.workshopCarPos.z,
            0,
          );
          this.showroomGroup.updateMatrixWorld(true);
        }

        this.workshopViewMode = 'side_both';
        this.syncShowroomTuning();
        this.updateCameraFov();
        this.applyCameraControlConstraints();
        this.applyWorkshopCameraFraming(true, 'side_both');
        this.updateGarageShadowMode(true);

        // Warm shaders safely behind the solid LOADING... screen (non-fatal on slow mobile GPUs)
        if (!this.isSoftwareGl && !this.isContextLost) {
          try {
            await Promise.race([
              this.renderer.compileAsync(this.workshopScene, this.camera).catch(() => {
                this.renderer.compile(this.workshopScene!, this.camera);
              }),
              new Promise<void>((resolve) => window.setTimeout(resolve, 650)),
            ]);
            if (this.disposed || exitToken !== this.workshopExitToken || !this.workshopScene) {
              return false;
            }
            this.controls.update();
            this.renderer.render(this.workshopScene, this.camera);
          } catch {
            // Do not bounce back to Car Upgrade on non-fatal shader warm-up warning
          }
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }
        if (this.disposed || exitToken !== this.workshopExitToken) {
          return false;
        }
        this.emitStats(true);
        return true;
      } catch (err) {
        console.error('[OpenWorldEngine] Failed to enter exterior workshop:', err);
        return Boolean(this.inExteriorWorkshop && this.workshopScene);
      }
    })();

    this.workshopEnterPromise = task.finally(() => {
      if (this.workshopEnterPromise === task) {
        this.workshopEnterPromise = null;
      }
    });
    return this.workshopEnterPromise;
  }

  public exitExteriorWorkshop(restoreCamera = true): void {
    const wasInWorkshop = this.inExteriorWorkshop;
    this.workshopExitToken += 1;

    if (wasInWorkshop && this.showroomGroup) {
      this.scene.add(this.showroomGroup);
      if (this.carUpgradePhase === 'ready' || this.carUpgradePhase === 'closing_door') {
        const upgBay = SAVED_GARAGE_CONFIG.upgradeBay;
        this.showroomArrival?.setWorldPose(upgBay.x, upgBay.z, Math.PI, 0, 0, 0, false);
      } else {
        const bay = SAVED_GARAGE_CONFIG.bayEntry;
        this.showroomArrival?.setWorldPose(bay.x, bay.z, -Math.PI * 0.5, 0, 0, 0, false);
      }
    }

    // Keep workshopScene and workshopEnvRT cached in GPU memory for instant re-entry
    this.inExteriorWorkshop = false;
    if (this.showroomGroup && this.workshopScene && this.showroomGroup.parent === this.workshopScene) {
      this.workshopScene.remove(this.showroomGroup);
    }
    this.applyCameraControlConstraints();
    if (wasInWorkshop && restoreCamera && this.workshopSavedCamPos.lengthSq() > 0) {
      this.camera.position.copy(this.workshopSavedCamPos);
      this.controls.target.copy(this.workshopSavedCamTarget);
      this.controls.update();
    }
    this.syncShowroomTuning();
    this.updateGarageShadowMode(true);
    if (wasInWorkshop) {
      this.renderImmediateFrame();
      this.emitStats(true);
    }
  }

  public renderImmediateFrame(): void {
    if (this.disposed || this.isContextLost) return;
    const activeScene =
      this.inExteriorWorkshop && this.workshopScene ? this.workshopScene : this.scene;
    if (!this.overlayVisible) {
      this.stepSimulation(0.016, this.clock.getElapsedTime(), 0.016);
    }
    if (this.inExteriorWorkshop || this.garageLocked || this.freeCam) {
      this.controls.update();
    }
    this.renderer.render(activeScene, this.camera);
  }

  public ensureWorkshopHidden(): void {
    if (this.inExteriorWorkshop) {
      this.exitExteriorWorkshop(false);
    }
  }

  private syncShowroomTuning(): void {
    if (!this.showroomCurrentUrl || !this.showroomTuning) return;
    const targetSpec = this.resolveShowroomVehicleSpec(
      this.showroomCurrentUrl,
      this.showroomVehicleId,
    );
    if (!targetSpec) return;
    const eff = getEffectiveVehicleSpecs(targetSpec);
    const upg = eff.upgrade;
    this.showroomTuning.applyUpgrade(upg);

    const audioSig = `${targetSpec.id}|${eff.swapSoundProfile}|${targetSpec.physics.idleRpm}|${eff.maxRpm || targetSpec.physics.redlineRpm}|${eff.swapAudioClips?.idle ?? ''}`;
    if (audioSig !== this.lastShowroomAudioSig) {
      this.lastShowroomAudioSig = audioSig;
      carAudioEngine.setProfile(
        eff.swapSoundProfile,
        eff.swapAudioClips,
        {
          idleRpm: targetSpec.physics.idleRpm,
          redlineRpm: eff.maxRpm || targetSpec.physics.redlineRpm,
        },
      );
    }
    carAudioEngine.setTuningCharacteristics({
      engineId: upg.engineId,
      exhaustTier: upg.exhaustTier,
      turboTier: upg.turboTier,
      ecuStage: upg.ecuStage,
      exhaustBurble: upg.exhaustBurble,
      exhaustShot: upg.exhaustShot,
    });

    if (
      (this.carUpgradePhase === 'ready' || this.carUpgradePhase === 'closing_door') &&
      this.showroomUpgradeTab === 'suspension'
    ) {
      this.showroomSteerPreviewTarget = ((upg.steeringMaxAngle * Math.PI) / 180) * 0.72;
    } else {
      this.showroomSteerPreviewTarget = 0;
    }

    // Only refresh wheel pose & rebuild shadows when geometry, wheels, stance, or exhaust hardware actually changed.
    // Paint, window tint, vinyls, ECU, gear ratios, and audio tweaks never invalidate shadows!
    const poseSig = [
      targetSpec.id,
      upg.wheelStyleId,
      upg.wheelSizeFront,
      upg.wheelSizeRear,
      upg.rimSizeFront,
      upg.rimSizeRear,
      upg.wheelWidthFront,
      upg.wheelWidthRear,
      upg.camberFront,
      upg.camberRear,
      upg.offsetFront,
      upg.offsetRear,
      upg.suspensionTravelFront,
      upg.suspensionTravelRear,
      upg.cogLongitudinal,
      upg.cogHeight,
      upg.engineHeightMm,
      upg.exhaustTier,
      upg.exhaustBurble ? 1 : 0,
      upg.exhaustShot ? 1 : 0,
      this.showroomSteerPreviewTarget.toFixed(3),
    ].join('|');

    if (poseSig !== this.lastShowroomPoseSig) {
      this.lastShowroomPoseSig = poseSig;
      this.showroomRefreshPose?.();
      if (this.garageLocked || this.inExteriorWorkshop) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
  }

  private stepCarUpgradeSequence(dt: number): void {
    const seq = this.upgradeSeq;
    if (!seq || this.carUpgradePhase === 'idle') return;

    if (this.carUpgradePhase === 'opening_door') {
      seq.doorWaitElapsed += dt;
      const showroomSpec =
        this.resolveShowroomVehicleSpec(this.showroomCurrentUrl, this.showroomVehicleId) ??
        getSelectedVehicleSpec();
      carAudioEngine.updateGarageEngine({
        rpm: showroomSpec?.physics.idleRpm || 780,
        throttle: 0.04,
        speedKmh: 0,
        slip: 0,
        brake: true,
        dt,
      });
      // Smoothly frame the parked car and the rolling GarageDoor opening upward before pulling inside
      const doorBlend = THREE.MathUtils.smoothstep(seq.doorWaitElapsed, 0.0, 0.85);
      this.camera.position.set(
        THREE.MathUtils.lerp(seq.startCamPos.x, -174.4, doorBlend),
        THREE.MathUtils.lerp(seq.startCamPos.y, 2.08, doorBlend),
        THREE.MathUtils.lerp(seq.startCamPos.z, 169.4, doorBlend),
      );
      this.controls.target.set(
        THREE.MathUtils.lerp(seq.startCamTarget.x, -179.6, doorBlend),
        THREE.MathUtils.lerp(seq.startCamTarget.y, 1.9, doorBlend),
        THREE.MathUtils.lerp(seq.startCamTarget.z, 185.0, doorBlend),
      );
      this.controls.update();

      const isOpen = this.customDistricts?.isMiddleGarageDoorOpen() ?? false;
      if (isOpen || seq.doorWaitElapsed >= 2.45) {
        this.carUpgradePhase = 'driving_in';
        seq.elapsed = 0;
        seq.startCamPos.copy(this.camera.position);
        seq.startCamTarget.copy(this.controls.target);
        carAudioEngine.playGarageArrivalSound(seq.duration);
        this.updateGarageShadowMode(true);
        this.emitStats(true);
      }
      return;
    }

    if (this.carUpgradePhase === 'driving_in') {
      seq.elapsed += dt;
      const rawS = THREE.MathUtils.clamp(seq.elapsed / seq.duration, 0, 1);
      // Smoothstep velocity curve: clean roll-off from quarter-right bayEntry -> straight through GarageDoor -> brake on checkered floor
      const u = rawS * rawS * (3 - 2 * rawS);

      const bay = SAVED_GARAGE_CONFIG.bayEntry;
      const upgBay = SAVED_GARAGE_CONFIG.upgradeBay;
      const p0x = bay.x;
      const p0z = bay.z;
      const p1x = upgBay.x;
      const p1z = bay.z;
      const p2x = upgBay.x;
      const p2z = 188.0;
      const p3x = upgBay.x;
      const p3z = upgBay.z;

      const inv = 1 - u;
      const x =
        inv * inv * inv * p0x +
        3 * inv * inv * u * p1x +
        3 * inv * u * u * p2x +
        u * u * u * p3x;
      const z =
        inv * inv * inv * p0z +
        3 * inv * inv * u * p1z +
        3 * inv * u * u * p2z +
        u * u * u * p3z;

      const tx =
        3 * inv * inv * (p1x - p0x) +
        6 * inv * u * (p2x - p1x) +
        3 * u * u * (p3x - p2x);
      const tz =
        3 * inv * inv * (p1z - p0z) +
        6 * inv * u * (p2z - p1z) +
        3 * u * u * (p3z - p2z);

      const yaw = rawS >= 0.995 ? Math.PI : Math.atan2(-tx, -tz);
      const stepDist = Math.hypot(x - seq.lastX, z - seq.lastZ);
      const speedMs = dt > 0.0001 ? stepDist / dt : 0;
      seq.wheelRollAngle += stepDist / 0.36;

      const yawDiff = Math.atan2(Math.sin(yaw - seq.lastYaw), Math.cos(yaw - seq.lastYaw));
      const targetSteer =
        rawS > 0.88
          ? 0
          : THREE.MathUtils.clamp((yawDiff / Math.max(dt, 0.01)) * 0.55, -0.38, 0.38);
      seq.steerRad = THREE.MathUtils.damp(seq.steerRad, targetSteer, 12, dt);

      seq.lastX = x;
      seq.lastZ = z;
      seq.lastYaw = yaw;

      const braking = rawS >= 0.66 && rawS < 0.985;
      let brakePitch = 0;
      if (rawS >= 0.66 && rawS < 1.0) {
        const bp = (rawS - 0.66) / 0.34;
        brakePitch = Math.sin(bp * Math.PI) * 0.022;
      }

      const finished = rawS >= 1;
      this.showroomArrival?.setWorldPose(
        x,
        z,
        yaw,
        seq.wheelRollAngle,
        finished ? 0 : seq.steerRad,
        finished ? 0 : brakePitch,
        braking,
      );

      // Smoothly follow the moving car from outside around the left front aisle into the Front-3/4 (+Z) Upgrade Bay view
      const preset = getUpgradeBayCameraPreset(
        this.showroomUpgradeTab ?? 'overview',
        this.camera.aspect,
      );
      const followBlend = THREE.MathUtils.smoothstep(rawS, 0.0, 0.96);
      const settleToPreset = THREE.MathUtils.smoothstep(rawS, 0.68, 1.0);
      const arcOffsetX = Math.sin(followBlend * Math.PI) * -1.4;
      const targetX = THREE.MathUtils.lerp(x, preset.target.x, settleToPreset);
      const targetY = THREE.MathUtils.lerp(0.62, preset.target.y, settleToPreset);
      const targetZ = THREE.MathUtils.lerp(z, preset.target.z, settleToPreset);
      this.camera.position.set(
        THREE.MathUtils.lerp(seq.startCamPos.x, preset.position.x, followBlend) + arcOffsetX,
        THREE.MathUtils.lerp(seq.startCamPos.y, preset.position.y, followBlend),
        THREE.MathUtils.lerp(seq.startCamPos.z, preset.position.z, followBlend),
      );
      this.controls.target.set(
        THREE.MathUtils.lerp(seq.startCamTarget.x, targetX, Math.min(1, followBlend * 1.35)),
        THREE.MathUtils.lerp(seq.startCamTarget.y, targetY, Math.min(1, followBlend * 1.35)),
        THREE.MathUtils.lerp(seq.startCamTarget.z, targetZ, Math.min(1, followBlend * 1.35)),
      );
      this.controls.update();

      const speedKmh = Math.abs(speedMs * 3.6);
      const showroomSpec =
        this.resolveShowroomVehicleSpec(this.showroomCurrentUrl, this.showroomVehicleId) ??
        getSelectedVehicleSpec();
      const idleRpm = showroomSpec?.physics.idleRpm || 780;
      const rpm = finished ? idleRpm : Math.round(idleRpm + 40 + Math.min(1, speedKmh / 24) * 1250);
      const throttle = finished || braking ? 0 : 0.34;
      const slip = Math.min(0.42, Math.abs(seq.steerRad) * 0.85 + (braking ? 0.14 : 0));
      carAudioEngine.updateGarageEngine({
        rpm,
        throttle,
        speedKmh,
        slip,
        brake: braking,
        dt,
      });

      if (finished) {
        this.carUpgradePhase = 'closing_door';
        seq.doorWaitElapsed = 0;
        this.customDistricts?.setMiddleGarageDoorClosed(true, false);
        this.updateGarageShadowMode(true);
        this.emitStats(true);
      }
      return;
    }

    if (this.carUpgradePhase === 'closing_door') {
      seq.doorWaitElapsed += dt;
      const showroomSpec =
        this.resolveShowroomVehicleSpec(this.showroomCurrentUrl, this.showroomVehicleId) ??
        getSelectedVehicleSpec();
      carAudioEngine.updateGarageEngine({
        rpm: showroomSpec?.physics.idleRpm || 780,
        throttle: 0,
        speedKmh: 0,
        slip: 0,
        brake: false,
        dt,
      });
      const doorLocked = this.customDistricts?.isMiddleGarageDoorClosed() ?? false;
      if (doorLocked || seq.doorWaitElapsed >= 2.65) {
        this.carUpgradePhase = 'ready';
        this.updateCustomDistrictVisibility();
        this.updateGarageShadowMode(true);
        this.emitStats(true);
      }
      return;
    }

    if (this.carUpgradePhase === 'ready') {
      const showroomSpec =
        this.resolveShowroomVehicleSpec(this.showroomCurrentUrl, this.showroomVehicleId) ??
        getSelectedVehicleSpec();
      const eff = getEffectiveVehicleSpecs(showroomSpec);
      const idleRpm = showroomSpec?.physics.idleRpm || 780;
      const redlineRpm = eff.maxRpm || showroomSpec?.physics.redlineRpm || 7200;
      const elapsedNow = this.clock.getElapsedTime();
      if (this.showroomEquipRevRemaining > 0) {
        this.showroomEquipRevRemaining = Math.max(0, this.showroomEquipRevRemaining - dt);
      }
      const equipThrottle = this.showroomEquipRevRemaining > 0.16 ? 0.58 : 0;
      const revThrottle = this.showroomRevHeld ? 1.0 : equipThrottle;
      const isTuningTab = Boolean(this.showroomUpgradeTab?.startsWith('tuning'));

      if (isTuningTab) {
        const isElectricCar = Boolean(
          showroomSpec?.physics.isElectric || showroomSpec?.physics.engineProfile === 'polestar_4_ev',
        );
        const hasShowroomPopExhaust =
          !isElectricCar &&
          (eff.upgrade.exhaustTier >= 1 ||
            eff.upgrade.exhaustBurble ||
            eff.upgrade.exhaustShot ||
            eff.upgrade.ecuStage >= 2 ||
            eff.upgrade.engineId !== 'stock');

        const atLimiter = !isElectricCar && revThrottle > 0.85 && this.showroomRevRpm > redlineRpm - 260;
        const limCyc = (elapsedNow * 7.2) % 1;
        const limiterBounce = atLimiter ? (limCyc < 0.30 ? -150 : 38) : 0;
        const targetRpm =
          idleRpm +
          revThrottle * (redlineRpm - idleRpm) +
          limiterBounce;
        const rate = targetRpm >= this.showroomRevRpm ? 26.0 : 6.4;
        this.showroomRevRpm = THREE.MathUtils.damp(this.showroomRevRpm, targetRpm, rate, dt);

        // Fire crisp blue-orange limiter pop bursts with dark gaps between pops (never continuous pouring fire)
        if (
          atLimiter &&
          elapsedNow - this.showroomRevLastPopAt > (eff.upgrade.exhaustShot ? 0.24 : hasShowroomPopExhaust ? 0.28 : 0.34)
        ) {
          this.showroomRevLastPopAt = elapsedNow;
          const limIntensity = eff.upgrade.exhaustShot ? 0.96 : hasShowroomPopExhaust ? 0.82 : 0.68;
          this.showroomRevFlame = limIntensity;
          this.showroomRevFlameHold = Math.max(
            this.showroomRevFlameHold,
            eff.upgrade.exhaustShot ? 0.065 : hasShowroomPopExhaust ? 0.05 : 0.04,
          );
          this.showroomRevPopSeq = (this.showroomRevPopSeq + 1) % 1_000_000;
          carAudioEngine.triggerShiftPop(hasShowroomPopExhaust ? 0.90 : 0.52, eff.upgrade.exhaustShot, false);
        }
        if (
          hasShowroomPopExhaust &&
          this.showroomRevPrevThrottle > 0.28 &&
          revThrottle <= 0.05 &&
          this.showroomRevRpm > idleRpm + 1400
        ) {
          this.showroomRevFlame = eff.upgrade.exhaustShot ? 0.98 : 0.80;
          this.showroomRevFlameHold = Math.max(
            this.showroomRevFlameHold,
            eff.upgrade.exhaustShot ? 0.085 : eff.upgrade.exhaustBurble ? 0.07 : 0.055,
          );
          this.showroomRevPopSeq = (this.showroomRevPopSeq + 1) % 1_000_000;
          if (eff.upgrade.exhaustBurble && !eff.upgrade.exhaustShot) {
            carAudioEngine.triggerOverrunBurble(0.95);
          } else {
            carAudioEngine.triggerShiftPop(0.96, eff.upgrade.exhaustShot, false);
          }
        }
        this.showroomRevPrevThrottle = revThrottle;

        carAudioEngine.updateGarageEngine({
          rpm: Math.round(this.showroomRevRpm),
          throttle: revThrottle,
          speedKmh: 0,
          slip: 0,
          brake: false,
          atLimiter,
          dt,
        });

        this.showroomRevHeat = THREE.MathUtils.clamp(
          this.showroomRevHeat + ((revThrottle > 0.1 ? 0.65 : -0.18) * dt),
          0,
          1,
        );
        if (this.showroomRevFlameHold > 0) {
          this.showroomRevFlameHold = Math.max(0, this.showroomRevFlameHold - dt);
        } else {
          this.showroomRevFlame = THREE.MathUtils.damp(this.showroomRevFlame, 0, 24.0, dt);
        }

        this.showroomExhaustRig?.setExhaustFx(
          this.showroomRevHeat,
          this.showroomRevFlame,
          elapsedNow,
          eff.exhaustFlameIntensity,
          this.currentSettings.graphics.vfx,
          this.showroomRevPopSeq,
          THREE.MathUtils.clamp(
            (this.showroomRevRpm - idleRpm) / Math.max(1000, (eff.maxRpm || 7200) - idleRpm),
            0,
            1,
          ),
        );
        // Keep vehicle rock-solid steady ON TOP of the active floor (never damp down to y=0 inside the checkered floor!)
        if (this.showroomGroup) {
          const targetGroundY = this.inExteriorWorkshop ? this.workshopFloorY : this.showroomGroundY;
          this.showroomGroup.rotation.z = THREE.MathUtils.damp(this.showroomGroup.rotation.z, 0, 14, dt);
          this.showroomGroup.position.y = THREE.MathUtils.damp(this.showroomGroup.position.y, targetGroundY, 14, dt);
        }
      } else {
        this.showroomRevRpm = THREE.MathUtils.damp(this.showroomRevRpm, idleRpm, 8, dt);
        this.showroomRevFlame = 0;
        this.showroomRevHeat = 0;
        this.showroomRevPrevThrottle = 0;
        if (this.showroomGroup) {
          const targetGroundY = this.inExteriorWorkshop ? this.workshopFloorY : this.showroomGroundY;
          this.showroomGroup.rotation.z = THREE.MathUtils.damp(this.showroomGroup.rotation.z, 0, 12, dt);
          this.showroomGroup.position.y = THREE.MathUtils.damp(this.showroomGroup.position.y, targetGroundY, 12, dt);
        }
        this.showroomExhaustRig?.setExhaustFx(0, 0, elapsedNow, 1, false);
        carAudioEngine.updateGarageEngine({
          rpm: idleRpm,
          throttle: 0,
          speedKmh: 0,
          slip: 0,
          brake: false,
          dt,
        });
      }
      this.showroomTuning?.updateBodyKitAnimation(dt);
    }
  }

  private disposeShowroomClonedMats(root: THREE.Object3D): void {
    const disposedMats = new Set<THREE.Material>();
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (!disposedMats.has(mat)) {
            disposedMats.add(mat);
            mat.dispose();
          }
        }
      }
    });
  }

  private detachShowroomCar(): void {
    if (this.showroomGroup) {
      this.scene.remove(this.showroomGroup);
      this.workshopScene?.remove(this.showroomGroup);
      this.showroomGroup = null;
    }
    this.showroomCurrentUrl = null;
    this.showroomVehicleId = null;
    this.showroomArrival = null;
    this.showroomRefreshPose = null;
    this.showroomSetCustomPose = null;
    this.showroomExhaustRig = null;
    this.showroomDriverMount = null;
    this.showroomDriverTick = null;
    this.showroomLastSteerRad = 0;
    this.showroomRevHeld = false;
    this.showroomRevFlame = 0;
    this.showroomRevFlameHold = 0;
    this.showroomHoodState = {
      bone: null,
      baseQuat: null,
      localAxis: new THREE.Vector3(1, 0, 0),
      angleSign: -1,
      target: 0,
      current: 0,
    };
    this.showroomTuning = null;
  }

  private disposeCachedShowroomRig(entry: CachedShowroomRig): void {
    this.scene.remove(entry.wrapper);
    this.workshopScene?.remove(entry.wrapper);
    if (this.showroomDriverMount === entry.driverMount) {
      this.showroomDriverMount = null;
      this.showroomDriverTick = null;
    }
    entry.driverMount.dispose();
    entry.exhaustRig.dispose();
    entry.tuning.dispose();
    this.disposeShowroomClonedMats(entry.wrapper);
    releaseVehicleGltfUse(entry.modelUrl, this.isMobile || this.isIOS);
  }

  private pruneShowroomCache(keepUrl?: string | null, evictGltf = false): void {
    for (const [url, entry] of this.showroomRigCache.entries()) {
      if (keepUrl && url === keepUrl) continue;
      if (this.showroomGroup === entry.wrapper) continue;
      this.disposeCachedShowroomRig(entry);
      this.showroomRigCache.delete(url);
      if (evictGltf) {
        evictVehicleGltfCache(url, true);
      }
    }
  }

  private clearAllShowroomRigs(evictGltf = false, keepGltfUrl?: string | null): void {
    const prevUrl = this.showroomCurrentUrl;
    this.detachShowroomCar();
    for (const [url, entry] of this.showroomRigCache.entries()) {
      this.disposeCachedShowroomRig(entry);
      if (evictGltf && url !== keepGltfUrl) {
        evictVehicleGltfCache(url, true);
      }
    }
    this.showroomRigCache.clear();
    if (evictGltf && prevUrl && prevUrl !== keepGltfUrl) {
      evictVehicleGltfCache(prevUrl, true);
    }
    try {
      this.renderer.renderLists.dispose();
    } catch {
      // Ignore renderList reset errors
    }
  }

  public clearShowroomCar(): void {
    this.showroomLoadSeq += 1;
    const prevGroup = this.showroomGroup;
    const prevTuning = this.showroomTuning;
    const prevUrl = this.showroomCurrentUrl;
    const isCached = prevUrl ? this.showroomRigCache.get(prevUrl)?.wrapper === prevGroup : false;
    this.detachShowroomCar();
    if (!isCached && prevGroup) {
      prevTuning?.dispose();
      this.disposeShowroomClonedMats(prevGroup);
    }
  }

  private maybeBeginShowroomArrival(): void {
    if (
      !this.pendingShowroomArrival ||
      this.overlayVisible ||
      !this.garageLocked ||
      !this.showroomArrival
    ) {
      return;
    }
    this.pendingShowroomArrival = false;
    this.arrivalSoundPlayed = false;
    this.garageArrivalStage = 'driving_out';
    this.garageArrivalStageTimer = 0;
    this.garageDoorCloseStarted = false;
    this.showroomArrival.active = true;
    this.showroomArrival.elapsed = 0;
    this.showroomArrival.wheelRollAngle = 0;
    this.showroomArrival.steerRad = 0;
    const startSample = sampleGarageArrivalPath(0);
    this.showroomArrival.lastX = startSample.x;
    this.showroomArrival.lastZ = startSample.z;
    this.showroomArrival.lastYaw = startSample.yaw;
    this.garageAiDriver = null;
    // Place car at the RIGHT side corner facing forward (+X) toward the quarter-right parking spot
    this.showroomArrival.setWorldPose(
      startSample.x,
      startSample.z,
      startSample.yaw,
      0,
      0,
      0,
      false,
      undefined,
      false,
    );
    if (carAudioEngine.isGarageEngineActive() && carAudioEngine.isGarageAudioReady()) {
      this.arrivalSoundPlayed = true;
    } else {
      carAudioEngine.cancelGarageArrivalSound(false);
    }
    // Keep GarageDoor closed while parked outside so Car Upgrade visibly opens it first
    this.customDistricts?.setMiddleGarageDoorClosed(true, true);
    // Start camera on the LEFT side (+X) pointing toward the RIGHT side (-X) corner where the car arrives
    if (!this.isUserInteracting) {
      this.camera.position.set(-169.2, 2.05, 170.2);
      this.controls.target.set(-191.0, 1.05, 176.8);
      this.controls.update();
    }
    this.updateGarageShadowMode(true);
  }

  private stepShowroomArrival(dt: number): void {
    const arr = this.showroomArrival;
    if (!arr || !arr.active) return;

    const arrivalDuration = 4.2;
    const prevElapsed = arr.elapsed;
    arr.elapsed += Math.min(0.08, Math.max(0.004, dt));

    if (!this.arrivalSoundPlayed && arr.elapsed >= 0.05 && prevElapsed < 0.05) {
      carAudioEngine.startGarageEngineOnGesture();
      this.arrivalSoundPlayed = carAudioEngine.playGarageArrivalSound(arrivalDuration);
    }

    const rawT = THREE.MathUtils.clamp(arr.elapsed / arrivalDuration, 0, 1);
    const u = rawT * rawT * (3 - 2 * rawT);
    const sample = sampleGarageArrivalPath(u);

    const stepDist = Math.hypot(sample.x - arr.lastX, sample.z - arr.lastZ);
    const speedMs = dt > 0.0001 ? stepDist / dt : 0;
    arr.wheelRollAngle += stepDist / 0.36;

    const yawDiff = Math.atan2(Math.sin(sample.yaw - arr.lastYaw), Math.cos(sample.yaw - arr.lastYaw));
    const targetSteer =
      rawT > 0.88
        ? 0
        : THREE.MathUtils.clamp((yawDiff / Math.max(dt, 0.01)) * 0.52, -0.35, 0.35);
    arr.steerRad = THREE.MathUtils.damp(arr.steerRad, targetSteer, 12, dt);

    arr.lastX = sample.x;
    arr.lastZ = sample.z;
    arr.lastYaw = sample.yaw;

    const braking = rawT >= 0.68 && rawT < 0.985;
    let brakePitch = 0;
    if (rawT >= 0.68 && rawT < 1.0) {
      const bp = (rawT - 0.68) / 0.32;
      brakePitch = Math.sin(bp * Math.PI) * 0.018;
    }

    const finished = rawT >= 1;
    arr.setWorldPose(
      sample.x,
      sample.z,
      sample.yaw,
      arr.wheelRollAngle,
      finished ? 0 : arr.steerRad,
      finished ? 0 : brakePitch,
      braking,
      undefined,
      false,
    );

    // Camera begins on the LEFT side pointed RIGHT, then smoothly pans to meet the car at the showcase angle
    if (!this.isUserInteracting) {
      const finalView = getGarageShowcaseView(0, this.camera.aspect);
      const camBlend = THREE.MathUtils.smoothstep(rawT, 0.14, 1.0);
      const lookBlend = THREE.MathUtils.smoothstep(rawT, 0.08, 1.0);

      const startCamX = -169.2;
      const startCamY = 2.05;
      const startCamZ = 170.2;
      const startLookX = -191.0;
      const startLookY = 1.05;
      const startLookZ = 176.8;

      this.camera.position.set(
        THREE.MathUtils.lerp(startCamX, finalView.position.x, camBlend),
        THREE.MathUtils.lerp(startCamY, finalView.position.y, camBlend),
        THREE.MathUtils.lerp(startCamZ, finalView.position.z, camBlend),
      );
      this.controls.target.set(
        THREE.MathUtils.lerp(startLookX, finalView.target.x, lookBlend),
        THREE.MathUtils.lerp(startLookY, finalView.target.y, lookBlend),
        THREE.MathUtils.lerp(startLookZ, finalView.target.z, lookBlend),
      );
      this.controls.update();
    }

    const speedKmh = Math.abs(speedMs * 3.6);
    const showroomSpec =
      this.resolveShowroomVehicleSpec(this.showroomCurrentUrl, this.showroomVehicleId) ??
      getSelectedVehicleSpec();
    const idleRpm = showroomSpec?.physics.idleRpm || 780;
    const arrivalRpm = finished ? idleRpm : Math.round(idleRpm + Math.min(1, speedKmh / 24) * 980);
    const arrivalThrottle = finished || braking ? 0 : 0.36;
    carAudioEngine.updateGarageEngine({
      rpm: arrivalRpm,
      throttle: arrivalThrottle,
      speedKmh,
      dt,
    });

    if (finished) {
      this.garageArrivalStage = 'parked';
      arr.active = false;
      this.updateGarageShadowMode(true);
    }
  }

  private resolveShowroomVehicleSpec(
    modelUrl: string | null,
    vehicleId?: string | null,
  ): GarageVehicleSpec | null {
    if (!modelUrl) return null;
    const owned = getOwnedVehicles();
    const catalog = getCatalogVehicles();
    if (vehicleId) {
      const exact =
        owned.find((c) => c.id === vehicleId && c.modelUrl === modelUrl) ??
        catalog.find((c) => c.id === vehicleId && c.modelUrl === modelUrl);
      if (exact) return exact;
    }
    const selected = getSelectedVehicleSpec();
    if (selected?.modelUrl === modelUrl && (!vehicleId || selected.id === vehicleId)) {
      return selected;
    }
    const ownedMatch = owned.find((c) => c.modelUrl === modelUrl);
    if (ownedMatch) return ownedMatch;
    const catalogMatch = catalog.find((c) => c.modelUrl === modelUrl);
    return catalogMatch ?? null;
  }

  private mountCachedShowroomRig(
    entry: CachedShowroomRig,
    previewSpec: GarageVehicleSpec | null,
  ): void {
    if (this.showroomGroup && this.showroomGroup !== entry.wrapper) {
      this.scene.remove(this.showroomGroup);
      this.workshopScene?.remove(this.showroomGroup);
    }

    // Refresh LRU order
    this.showroomRigCache.delete(entry.modelUrl);
    this.showroomRigCache.set(entry.modelUrl, entry);

    this.showroomCurrentUrl = entry.modelUrl;
    this.showroomVehicleId = previewSpec?.id ?? null;
    this.showroomTuning = entry.tuning;
    this.showroomExhaustRig = entry.exhaustRig;
    this.showroomDriverMount = entry.driverMount;
    this.showroomDriverTick = entry.updateDriver;
    this.showroomLastSteerRad = 0;
    this.showroomExhaustTipCount = entry.exhaustTipCount;
    this.showroomArrival = entry.arrival;
    this.showroomRefreshPose = entry.refreshPose;
    this.showroomSetCustomPose = entry.setCustomPose;
    const hoodOpenNow =
      this.showroomUpgradeTab === 'tuning' || this.showroomUpgradeTab === 'tuning_engine';
    this.showroomHoodState = {
      bone: entry.hoodBone,
      baseQuat: entry.hoodBaseQuat,
      localAxis: entry.hoodLocalAxis,
      angleSign: entry.hoodAngleSign,
      target: hoodOpenNow ? 1 : 0,
      current: hoodOpenNow ? 1 : 0,
    };

    const tuningSpec = previewSpec ?? this.resolveShowroomVehicleSpec(entry.modelUrl);
    if (tuningSpec) {
      const eff = getEffectiveVehicleSpecs(tuningSpec);
      entry.tuning.applyUpgrade(eff.upgrade);
      carAudioEngine.setTuningCharacteristics({
        engineId: eff.upgrade.engineId,
        exhaustTier: eff.upgrade.exhaustTier,
        turboTier: eff.upgrade.turboTier,
        ecuStage: eff.upgrade.ecuStage,
        exhaustBurble: eff.upgrade.exhaustBurble,
        exhaustShot: eff.upgrade.exhaustShot,
      });
    }

    entry.arrival.active = false;
    if (this.inExteriorWorkshop && this.workshopScene) {
      this.workshopScene.add(entry.wrapper);
      this.showroomGroup = entry.wrapper;
      entry.arrival.setWorldPose(
        this.workshopCarPos.x,
        this.workshopCarPos.z,
        0,
        0,
        0,
        0,
        false,
        this.workshopFloorY,
      );
    } else {
      this.scene.add(entry.wrapper);
      this.showroomGroup = entry.wrapper;
      if (this.carUpgradePhase === 'ready' || this.carUpgradePhase === 'closing_door') {
        const upgBay = SAVED_GARAGE_CONFIG.upgradeBay;
        entry.arrival.setWorldPose(upgBay.x, upgBay.z, Math.PI, 0, 0, 0, false);
      } else if (this.pendingShowroomArrival) {
        entry.arrival.applyPose(0, 0, 0, 0, 0, false, false);
        this.maybeBeginShowroomArrival();
      } else {
        entry.arrival.applyPose(1, 0, 0, 0, 0, false, true);
      }
    }
    entry.wrapper.updateMatrixWorld(true);
    entry.updateSkeletons();
    // On mobile/iOS, free the previous car immediately after the swap so repeated car switches never overheat or reload Safari
    if (this.isMobile || this.isIOS) {
      this.pruneShowroomCache(entry.modelUrl, true);
      try {
        this.renderer.renderLists.dispose();
      } catch {
        // Ignore renderList reset errors
      }
    }
    this.updateGarageShadowMode(true);
  }

  public async previewShowroomCar(
    modelUrl: string | null,
    vehicleId?: string | null,
  ): Promise<void> {
    if (this.disposed) return;
    if (!modelUrl || !modelUrl.trim()) {
      this.clearShowroomCar();
      return;
    }

    // Sync real engine audio pack immediately when previewing car (deduped)
    const previewSpec = this.resolveShowroomVehicleSpec(modelUrl, vehicleId);
    if (previewSpec) {
      const eff = getEffectiveVehicleSpecs(previewSpec);
      const audioSig = `${previewSpec.id}|${eff.swapSoundProfile}|${previewSpec.physics.idleRpm}|${eff.maxRpm || previewSpec.physics.redlineRpm}|${eff.swapAudioClips?.idle ?? ''}`;
      if (audioSig !== this.lastShowroomAudioSig) {
        this.lastShowroomAudioSig = audioSig;
        carAudioEngine.setProfile(
          eff.swapSoundProfile,
          eff.swapAudioClips,
          {
            idleRpm: previewSpec.physics.idleRpm,
            redlineRpm: eff.maxRpm || previewSpec.physics.redlineRpm,
          },
        );
      }
      carAudioEngine.setTuningCharacteristics({
        engineId: eff.upgrade.engineId,
        exhaustTier: eff.upgrade.exhaustTier,
        turboTier: eff.upgrade.turboTier,
        ecuStage: eff.upgrade.ecuStage,
        exhaustBurble: eff.upgrade.exhaustBurble,
        exhaustShot: eff.upgrade.exhaustShot,
      });
    } else {
      const resolvedProfile = resolveEngineProfileForVehicle({ modelUrl });
      const pack = resolvedProfile === 'no_audio' ? undefined : ENGINE_SOUND_PACKS[resolvedProfile];
      const idleRpm = pack?.idleRpm ?? 780;
      const redlineRpm = pack?.redlineRpm ?? 7600;
      const audioSig = `fallback|${resolvedProfile}|${idleRpm}|${redlineRpm}`;
      if (audioSig !== this.lastShowroomAudioSig) {
        this.lastShowroomAudioSig = audioSig;
        carAudioEngine.setProfile(
          resolvedProfile,
          pack ? pack.clips : SILENT_VEHICLE_AUDIO_CLIPS,
          { idleRpm, redlineRpm },
        );
      }
      carAudioEngine.setTuningCharacteristics({
        engineId: 'stock',
        exhaustTier: 0,
        turboTier: 0,
        ecuStage: 0,
        exhaustBurble: false,
        exhaustShot: false,
      });
    }

    // Same car already displayed -> re-sync tuning if vehicleId changed, zero reload
    if (this.showroomCurrentUrl === modelUrl && this.showroomGroup) {
      this.showroomVehicleId = previewSpec?.id ?? this.showroomVehicleId;
      this.syncShowroomTuning();
      this.maybeBeginShowroomArrival();
      return;
    }

    // Instant cached swap (< 0.5 ms, zero GC, zero black screen, zero lag)
    const cached = this.showroomRigCache.get(modelUrl);
    if (cached) {
      this.showroomLoadSeq += 1;
      this.mountCachedShowroomRig(cached, previewSpec);
      return;
    }

    const seq = ++this.showroomLoadSeq;
    // On mobile/iOS, tear down and release the previous showroom car BEFORE loading & decoding the next car
    // so two full cars + GLTF caches never overlap in Safari VRAM
    if ((this.isMobile || this.isIOS) && this.showroomCurrentUrl !== modelUrl) {
      this.clearAllShowroomRigs(true, modelUrl);
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (this.disposed || seq !== this.showroomLoadSeq) {
        return;
      }
    }
    try {
      const entry = await this.buildShowroomRigEntry(modelUrl);
      if (this.disposed || seq !== this.showroomLoadSeq) {
        return;
      }
      this.lastShowroomPoseSig = '';
      this.mountCachedShowroomRig(entry, previewSpec);
      if (!this.isSoftwareGl && !this.isContextLost && !this.isMobile && !this.isIOS) {
        const activeScene =
          this.inExteriorWorkshop && this.workshopScene ? this.workshopScene : this.scene;
        void this.renderer.compileAsync(entry.wrapper, this.camera, activeScene).catch(() => {});
      }
    } catch (err) {
      console.error('[OpenWorldEngine] Failed to load showroom car:', err);
    }
  }

  private buildShowroomRigEntry(modelUrl: string): Promise<CachedShowroomRig> {
    const existing = this.showroomRigCache.get(modelUrl);
    if (existing) return Promise.resolve(existing);

    const inflight = this.showroomBuildInFlight.get(modelUrl);
    if (inflight) return inflight;

    const promise = (async (): Promise<CachedShowroomRig> => {
      const gltf = await loadVehicleGltfCached(modelUrl);
      const cachedNow = this.showroomRigCache.get(modelUrl);
      if (cachedNow) return cachedNow;
      retainVehicleGltfUse(modelUrl);
      let entryCommitted = false;
      try {

      const wrapper = new THREE.Group();
      wrapper.name = 'ShowroomCarWrapper';
      wrapper.visible = true;

      const chassisGroup = new THREE.Group();
      chassisGroup.name = 'ShowroomSprungChassis';
      wrapper.add(chassisGroup);

      const model = cloneVehicleSceneWithUniqueMaterials(
        gltf.scene,
        this.maxAnisotropy,
        this.isMobile || this.isIOS,
        this.isSoftwareGl,
      );
      model.visible = true;
      // Rotate PI inside wrapper so -Z points forward along wrapper.rotation.y (matches player rig)
      model.rotation.y = Math.PI;
      chassisGroup.add(model);

      const updateShowroomSkeletons = () => {
        const seen = new Set<THREE.Skeleton>();
        model.traverse((node) => {
          const skinned = node as THREE.SkinnedMesh;
          if (skinned.isSkinnedMesh && skinned.skeleton && !seen.has(skinned.skeleton)) {
            seen.add(skinned.skeleton);
            skinned.skeleton.update();
          }
        });
      };
      wrapper.updateMatrixWorld(true);
      updateShowroomSkeletons();

      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());

      // Match big muscular CPM stance (and 100x safeguard if model was 0.01 scale)
      let showroomScale = 1.56;
      if (size.length() > 0.01 && size.length() < 1.0) {
        showroomScale *= 100;
      }
      model.scale.setScalar(showroomScale);
      wrapper.updateMatrixWorld(true);
      box.min.multiplyScalar(showroomScale);
      box.max.multiplyScalar(showroomScale);

      // Center model bottom-center at wrapper/chassisGroup local (0, 0, 0) so steering/yaw rotation pivots cleanly
      const center = box.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -box.min.y, -center.z);
      wrapper.updateMatrixWorld(true);
      updateShowroomSkeletons();

      // Shared real-time wheel, brake rotor/caliper, steering wheel & hood rigging across BMW M2 CS & Honda FD2
      const rigged = rigVehicleWheelsAndParts(wrapper, model);
      const showroomWheels = rigged.wheels;
      // Align exact lowest tire vertex (NOT whole-body box.min.y) flush to wrapper y = 0
      const wheelBottomOffset = Number.isFinite(rigged.globalWheelBottomY)
        ? -rigged.globalWheelBottomY
        : 0;
      if (Math.abs(wheelBottomOffset) > 0.0005) {
        model.position.y += wheelBottomOffset;
        for (const key of ['fl', 'fr', 'rl', 'rr'] as const) {
          const w = showroomWheels[key];
          if (w) {
            w.basePos.y += wheelBottomOffset;
            if (!w.isBoneRig) {
              w.steerPivot.position.y = w.basePos.y;
            }
          }
        }
        wrapper.updateMatrixWorld(true);
        updateShowroomSkeletons();
      }
      const {
        steeringWheelBone,
        steeringWheelBaseQuat,
        steeringWheelAxis,
        hoodBone,
        hoodBaseQuat,
        hoodLocalAxis,
        hoodAngleSign,
      } = rigged;

      const showroomLightsCtrl = setupVehicleLightsController(wrapper);
      showroomLightsCtrl.apply(true, false, false, true, false, false, false);

      const extMatSet = collectVehicleExteriorMaterials(model);
      const trackWidth =
        showroomWheels.fl && showroomWheels.fr
          ? Math.abs(showroomWheels.fr.basePos.x - showroomWheels.fl.basePos.x)
          : 1.54;
      const showroomSpecForExhaust =
        this.resolveShowroomVehicleSpec(modelUrl, this.showroomVehicleId) ?? getSelectedVehicleSpec();
      const isElectricShowroom = Boolean(
        showroomSpecForExhaust?.physics.isElectric ||
          showroomSpecForExhaust?.physics.engineProfile === 'polestar_4_ev',
      );
      const exhaustRig = createExhaustFlameRig(
        model,
        chassisGroup,
        modelUrl,
        trackWidth,
        isElectricShowroom,
        gltf.animations,
      );
      this.showroomExhaustTipCount = exhaustRig.exhaustTips.length;
      const tuningCtrl = createVehicleTuningController({
        root: wrapper,
        chassisGroup,
        model,
        bottomOffsetY: 0,
        wheels: showroomWheels,
        exteriorPaintMats: extMatSet.exteriorPaintMats,
        wheelPaintMats: extMatSet.wheelPaintMats,
        caliperPaintMats: extMatSet.caliperPaintMats,
        windowGlassMats: extMatSet.windowGlassMats,
        tireRubberMats: extMatSet.tireRubberMats,
        paintBoundsMin: extMatSet.paintBoundsMin,
        paintBoundsSize: extMatSet.paintBoundsSize,
        exhaustTips: exhaustRig.exhaustTips,
        onExhaustExtensionChange: (extZ) => exhaustRig.setTipExtension(extZ),
        vehicleSpec: showroomSpecForExhaust ?? null,
      });

      wrapper.updateMatrixWorld(true);
      const showroomChassisBox = new THREE.Box3().setFromObject(model);
      const showroomInvMat = chassisGroup.matrixWorld.clone().invert();
      showroomChassisBox.applyMatrix4(showroomInvMat);
      const showroomUnitScale = showroomScale >= 50 ? showroomScale / 100 : showroomScale;
      const showroomSwRig = steeringWheelBone
        ? inspectSteeringWheelRig({
            steeringWheelBone,
            steeringWheelAxis,
            chassisGroup,
            carUnitScale: showroomUnitScale,
          })
        : null;
      const showroomSeatSpec = computeCabinSeatSpec({
        vehicleId: showroomSpecForExhaust?.id ?? modelUrl,
        carUnitScale: showroomUnitScale,
        chassisMin: showroomChassisBox.min,
        chassisMax: showroomChassisBox.max,
        steeringWheelLocalPos: showroomSwRig?.centerChassis ?? null,
        wheelRadiusChassis: showroomSwRig?.rimRadiusChassis,
        steeringWheelTiltRad: showroomSwRig?.tiltRad,
        frontAxleZ: showroomWheels.fl?.basePos.z ?? -1.35 * showroomUnitScale,
        rearAxleZ: showroomWheels.rl?.basePos.z ?? 1.32 * showroomUnitScale,
      });
      const driverMount: SeatedDriverMount =
        this.isMobile || this.isIOS
          ? {
              group: new THREE.Group(),
              update: () => {},
              setVisible: () => {},
              setAvatarId: () => {},
              dispose: () => {},
            }
          : createModularSeatedDriverMount({
              chassisGroup,
              seatSpec: showroomSeatSpec,
              castShadow: !this.isSoftwareGl,
            });
      const _swGripL = new THREE.Vector3();
      const _swGripR = new THREE.Vector3();
      const showroomDriverDyn: DriverDynamicsState = {
        steerRad: 0,
        elapsed: 0,
        isReversing: false,
        rimGripLeftChassis: showroomSwRig ? _swGripL : null,
        rimGripRightChassis: showroomSwRig ? _swGripR : null,
      };
      let showroomDriverElapsed = 0;

      // Crisp showroom overhead & fill lights on desktop; mobile relies on boosted RoomEnvironment + hemi/sun lights
      if (!this.isMobile && !this.isIOS && !this.isSoftwareGl) {
        const showroomSpot = new THREE.SpotLight(0xfff8ee, 5.2, 32, Math.PI * 0.34, 0.45, 1.15);
        showroomSpot.position.set(-2.2, 5.8, -0.4);
        showroomSpot.target.position.set(0, 0.7, 0);
        wrapper.add(showroomSpot);
        wrapper.add(showroomSpot.target);

        const showroomFill = new THREE.PointLight(0xbad7ff, 2.5, 22);
        showroomFill.position.set(-3.6, 2.3, -1.6);
        wrapper.add(showroomFill);
      }

      const bay = SAVED_GARAGE_CONFIG.bayEntry;
      const arrivalStart = sampleGarageArrivalPath(0);

      const _qDelta = new THREE.Quaternion();
      const _qCamber = new THREE.Quaternion();
      const _axisX = new THREE.Vector3(1, 0, 0);
      const _axisY = new THREE.Vector3(0, 1, 0);
      const _axisZ = new THREE.Vector3(0, 0, 1);
      const wheelList = [showroomWheels.fl, showroomWheels.fr, showroomWheels.rl, showroomWheels.rr];
      const liveShocks: [number, number, number, number] = [0, 0, 0, 0];

      let lastPx: number = bay.x;
      let lastPyExplicit: number | undefined = undefined;
      let lastPz: number = bay.z;
      let lastYaw = -Math.PI * 0.5;
      let lastRoll = 0;
      let lastSteer = 0;
      let lastPitch = 0;
      let lastBraking = false;

      const setWorldPose = (
        px: number,
        pz: number,
        yaw: number,
        rollAngle: number,
        steerRad: number,
        brakePitch: number,
        braking: boolean,
        py?: number,
        reversing = false,
      ) => {
        let safePx = px;
        let safePz = pz;
        if (!this.inExteriorWorkshop) {
          const col = resolveGarageCarCollision(px, pz, yaw, 1.48, 3.65);
          if (col.hit) {
            safePx = col.x;
            safePz = col.z;
          }
        }
        const resolvedPy =
          typeof py === 'number' && Number.isFinite(py)
            ? py
            : (getGaragePadFloorY(safePx, safePz, 2) ?? bay.y);
        lastPx = safePx;
        lastPyExplicit = typeof py === 'number' && Number.isFinite(py) ? py : undefined;
        lastPz = safePz;
        lastYaw = yaw;
        lastRoll = rollAngle;
        lastSteer = steerRad;
        lastPitch = brakePitch;
        lastBraking = braking;
        this.showroomGroundY = resolvedPy;

        wrapper.position.set(safePx, resolvedPy, safePz);
        wrapper.rotation.set(0, yaw, 0);

        const activeTuning = tuningCtrl;
        const rideOffset = activeTuning.getRideHeightOffset();
        const wheelAvgDelta = activeTuning.getWheelRadiusAvgDelta();
        const rakePitch = activeTuning.getRakePitchOffset();
        const effPitch = brakePitch + rakePitch;
        chassisGroup.position.y = rideOffset + wheelAvgDelta;
        chassisGroup.rotation.set(effPitch, 0, 0);

        const steerPreview =
          this.carUpgradePhase === 'ready' || this.carUpgradePhase === 'closing_door'
            ? this.showroomSteerPreviewCurrent
            : 0;
        const appliedSteer = Math.abs(steerRad) > 0.0001 ? steerRad : steerPreview;

        if (steeringWheelBone && steeringWheelBaseQuat) {
          _qDelta.setFromAxisAngle(steeringWheelAxis, computeSteeringWheelSpinRad(appliedSteer));
          steeringWheelBone.quaternion.copy(steeringWheelBaseQuat).multiply(_qDelta);
        }

        if (this.showroomDriverMount === driverMount) {
          this.showroomLastSteerRad = appliedSteer;
        }
        const nowElapsed = this.clock.getElapsedTime();
        const revRpm01 = Math.max(0, Math.min(1, (this.showroomRevRpm - 780) / 6500));
        if (showroomSwRig) {
          const isDynamicPose =
            Math.abs(appliedSteer) > 0.0001 ||
            Math.abs(effPitch) > 0.0001 ||
            Math.abs(rideOffset) > 0.0001 ||
            this.showroomArrival?.active ||
            this.carUpgradePhase !== 'idle' ||
            !showroomDriverDyn.rimGripLeftChassis;
          if (isDynamicPose) {
            chassisGroup.updateMatrixWorld(true);
            showroomSwRig.anchors.computeChassisGrips(chassisGroup, _swGripL, _swGripR);
            showroomDriverDyn.rimGripLeftChassis = _swGripL;
            showroomDriverDyn.rimGripRightChassis = _swGripR;
          }
        }
        showroomDriverDyn.steerRad = appliedSteer;
        showroomDriverDyn.elapsed = nowElapsed;
        showroomDriverDyn.dt = Math.min(0.05, Math.max(0, nowElapsed - showroomDriverElapsed));
        showroomDriverElapsed = nowElapsed;
        showroomDriverDyn.chassisPitch = effPitch;
        showroomDriverDyn.chassisRoll = 0;
        showroomDriverDyn.chassisBounceY = rideOffset + wheelAvgDelta;
        showroomDriverDyn.shockOffsets = liveShocks;
        showroomDriverDyn.isBraking = braking;
        showroomDriverDyn.throttle = this.showroomRevHeld || this.showroomEquipRevRemaining > 0 ? 1 : 0;
        showroomDriverDyn.rpm01 = revRpm01;
        showroomDriverDyn.idleVibration = 0.0012;
        driverMount.update(showroomDriverDyn);

        for (let i = 0; i < wheelList.length; i++) {
          const w = wheelList[i];
          if (!w) continue;
          const corner = activeTuning.getCornerTuning(w.label);
          // Showroom wheels always roll strictly straight upright (zero camber bending/tilt).
          const cornerRadiusDelta = activeTuning.getWheelRadiusCornerDelta(w.label);
          const cornerRadiusDiff = cornerRadiusDelta - wheelAvgDelta;
          const restOffset = w.restBottomOffset ?? 0;
          const cornerChassisY = rideOffset - w.basePos.z * Math.sin(effPitch);
          const rawShock =
            computeWheelGroundShock({
              terrainDeltaY: 0,
              chassisBounceY: rideOffset,
              idleVibration: 0,
              chassisPitch: effPitch,
              chassisRoll: 0,
              wheelX: w.basePos.x,
              wheelZ: w.basePos.z,
              maxTravel: Math.max(0.34, corner.travelM * 1.5),
            }) +
            cornerRadiusDiff +
            restOffset;
          const shock = Math.max(
            rawShock,
            -cornerChassisY + cornerRadiusDiff + restOffset,
          );
          liveShocks[i] = shock - rideOffset;

          const isFront = w.label === 'fl' || w.label === 'fr';
          const sideSign = w.basePos.x >= 0 ? 1 : -1;
          const lateralShift = sideSign * corner.offsetM;

          if (w.isBoneRig && w.baseSteerQuat && w.baseSpinQuat && w.baseLocalPos) {
            w.steerPivot.position.copy(w.baseLocalPos);
            if (w.localUpPerMeter && Math.abs(shock) > 0.0001) {
              w.steerPivot.position.addScaledVector(w.localUpPerMeter, shock);
            }
            if (w.localRightPerMeter && Math.abs(lateralShift) > 0.0001) {
              w.steerPivot.position.addScaledVector(w.localRightPerMeter, lateralShift);
            }

            w.steerPivot.quaternion.copy(w.baseSteerQuat);
            if (isFront && Math.abs(appliedSteer) > 0.0001) {
              _qDelta.setFromAxisAngle(w.localUpAxis ?? _axisY, -appliedSteer);
              w.steerPivot.quaternion.multiply(_qDelta);
            }

            if (w.localSpinAxis) {
              _qDelta.setFromAxisAngle(w.localSpinAxis, rollAngle);
            } else {
              const rollDir = w.isRightSide ? -1 : 1;
              _qDelta.setFromAxisAngle(_axisX, rollAngle * rollDir);
            }
            w.spinPivot.quaternion.copy(w.baseSpinQuat).multiply(_qDelta);

            if (w.extraSpinTargets) {
              for (let d = 0; d < w.extraSpinTargets.length; d++) {
                const disc = w.extraSpinTargets[d];
                _qDelta.setFromAxisAngle(disc.localSpinAxis, rollAngle);
                disc.obj.quaternion.copy(disc.baseQuat).multiply(_qDelta);
              }
            }
          } else {
            // Non-bone wheels sit directly under `wrapper`, NOT `chassisGroup`
            const effScaleY = Math.max(0.5, Math.abs(w.spinPivot.scale.y || 1));
            const effScaleZ = Math.max(0.5, Math.abs(w.spinPivot.scale.z || 1));
            const effR = w.radius * Math.max(effScaleY, effScaleZ);
            w.steerPivot.position.x = w.basePos.x + lateralShift;
            w.steerPivot.position.y = Math.max(
              w.basePos.y + cornerRadiusDelta + restOffset,
              effR,
            );
            w.steerPivot.rotation.set(0, isFront ? -appliedSteer : 0, 0, 'YXZ');
            w.spinPivot.rotation.x = -rollAngle;
          }
        }

        activeTuning.updateStruts(liveShocks);
        showroomLightsCtrl.apply(true, false, braking, true, reversing, false, false);
      };

      const refreshPose = () => {
        setWorldPose(lastPx, lastPz, lastYaw, lastRoll, lastSteer, lastPitch, lastBraking, lastPyExplicit);
      };
      const setCustomPose = (px: number, py: number, pz: number, yaw: number) => {
        setWorldPose(px, pz, yaw, 0, 0, 0, false, py);
      };
      const updateDriver = (steerRad: number, elapsed: number, dt: number) => {
        const revRpm01 = Math.max(0, Math.min(1, (this.showroomRevRpm - 780) / 6500));
        if (Math.abs(steerRad - showroomDriverDyn.steerRad) > 0.0005 && steeringWheelBone && steeringWheelBaseQuat) {
          _qDelta.setFromAxisAngle(steeringWheelAxis, computeSteeringWheelSpinRad(steerRad));
          steeringWheelBone.quaternion.copy(steeringWheelBaseQuat).multiply(_qDelta);
          if (showroomSwRig) {
            chassisGroup.updateMatrixWorld(true);
            showroomSwRig.anchors.computeChassisGrips(chassisGroup, _swGripL, _swGripR);
            showroomDriverDyn.rimGripLeftChassis = _swGripL;
            showroomDriverDyn.rimGripRightChassis = _swGripR;
          }
        }
        const safeDt = Math.min(0.05, Math.max(0, elapsed > showroomDriverElapsed ? elapsed - showroomDriverElapsed : dt));
        if (elapsed > showroomDriverElapsed) {
          showroomDriverElapsed = elapsed;
        }
        showroomDriverDyn.steerRad = steerRad;
        showroomDriverDyn.elapsed = Math.max(elapsed, showroomDriverElapsed);
        showroomDriverDyn.dt = safeDt;
        showroomDriverDyn.throttle = this.showroomRevHeld || this.showroomEquipRevRemaining > 0 ? 1 : 0;
        showroomDriverDyn.rpm01 = revRpm01;
        showroomDriverDyn.idleVibration = 0.0012;
        driverMount.update(showroomDriverDyn);
      };

      const applyArrivalPose = (
        u: number,
        _speedMs: number,
        rollAngle: number,
        steerRad: number,
        brakePitch: number,
        braking: boolean,
        _parked: boolean,
        reversing = false,
      ) => {
        const s = sampleGarageArrivalPath(u);
        const yaw = u >= 0.999 ? -Math.PI * 0.5 : s.yaw;
        setWorldPose(s.x, s.z, yaw, rollAngle, steerRad, brakePitch, braking, undefined, reversing);
      };

      const arrivalObj: CachedShowroomRig['arrival'] = {
        active: false,
        elapsed: 0,
        duration: 5.8,
        lastX: arrivalStart.x,
        lastZ: arrivalStart.z,
        lastYaw: arrivalStart.yaw,
        wheelRollAngle: 0,
        steerRad: 0,
        applyPose: applyArrivalPose,
        setWorldPose,
      };

      const entry: CachedShowroomRig = {
        modelUrl,
        wrapper,
        tuning: tuningCtrl,
        exhaustRig,
        driverMount,
        updateDriver,
        exhaustTipCount: exhaustRig.exhaustTips.length,
        hoodBone,
        hoodBaseQuat,
        hoodLocalAxis,
        hoodAngleSign,
        arrival: arrivalObj,
        refreshPose,
        setCustomPose,
        updateSkeletons: updateShowroomSkeletons,
      };

      const maxCached = this.isMobile || this.isIOS ? 1 : 2;
      while (this.showroomRigCache.size >= maxCached) {
        let removed = false;
        for (const oldKey of this.showroomRigCache.keys()) {
          if (oldKey === modelUrl) continue;
          const oldEntry = this.showroomRigCache.get(oldKey);
          if (oldEntry && this.showroomGroup !== oldEntry.wrapper) {
            this.disposeCachedShowroomRig(oldEntry);
            this.showroomRigCache.delete(oldKey);
            // Actually free the underlying GLTF geometry & textures so car switching never piles up RAM on iPhone
            evictVehicleGltfCache(oldKey, true);
            removed = true;
            break;
          }
        }
        if (!removed) break;
      }
      this.showroomRigCache.set(modelUrl, entry);
      entryCommitted = true;
      return entry;
      } finally {
        if (!entryCommitted) {
          releaseVehicleGltfUse(modelUrl, this.isMobile || this.isIOS);
        }
      }
    })().finally(() => {
      this.showroomBuildInFlight.delete(modelUrl);
    });

    this.showroomBuildInFlight.set(modelUrl, promise);
    return promise;
  }

  public setMenuPaused(paused: boolean): void {
    this.menuPaused = paused;
    if (paused) {
      this.stopLoop();
    } else if (!this.disposed && !this.isPageHidden && !this.isContextLost && !this.overlayVisible) {
      this.clock.getDelta();
      if (!this.frameId) {
        this.startLoop();
      }
    }
  }

  public setOverlayVisible(visible: boolean): void {
    this.overlayVisible = visible;
    this.renderer.domElement.style.visibility = visible ? 'hidden' : 'visible';
    if (visible) {
      this.stopLoop();
    } else {
      this.syncViewportDimensions(this.garageLocked);
      this.clock.getDelta();
      this.maybeBeginShowroomArrival();
      if (!this.frameId && !this.menuPaused) {
        this.startLoop();
      }
    }
  }

  public canCaptureLivePreview(zoneId?: WorldZoneId): boolean {
    if (
      this.disposed ||
      this.isContextLost ||
      !this.isLoaded ||
      !this.garageLocked ||
      this.inExteriorWorkshop
    ) {
      return false;
    }
    if (!zoneId) return true;
    return Boolean(this.customDistricts);
  }

  public captureStreetPreview(
    camPos: { x: number; y: number; z: number },
    targetPos: { x: number; y: number; z: number },
    zoneId?: WorldZoneId,
    allowDuringBoot = false,
  ): string | null {
    if (this.disposed || this.isContextLost || this.inExteriorWorkshop) return null;
    if (!allowDuringBoot && (!this.isLoaded || !this.garageLocked)) return null;

    const w = 220;
    const h = 308;
    if (!this.previewRT) {
      this.previewRT = new THREE.WebGLRenderTarget(w, h, {
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: true,
      });
      this.previewCam = new THREE.PerspectiveCamera(56, w / h, 0.6, 5000);
      this.previewPixels = new Uint8Array(w * h * 4);
      this.previewCanvas = document.createElement('canvas');
      this.previewCanvas.width = w;
      this.previewCanvas.height = h;
    }

    const cam = this.previewCam!;
    const rt = this.previewRT;
    const pixels = this.previewPixels!;
    const outCanvas = this.previewCanvas!;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return null;

    cam.position.set(camPos.x, camPos.y, camPos.z);
    cam.lookAt(targetPos.x, targetPos.y, targetPos.z);
    cam.updateMatrixWorld();

    const runRender = () => {
      const savedVis: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
      if (this.customDistricts) {
        const children = this.customDistricts.root.children;
        const maxLodDistSq = 18500 * 18500;
        const maxFullDistSq = 2800 * 2800;
        for (let i = 0; i < children.length; i++) {
          const child = children[i];
          savedVis.push({ obj: child, vis: child.visible });
          if (child.name.startsWith('lod_')) {
            if (child.userData.hiddenByFullGlb) {
              child.visible = false;
            } else {
              const dx = child.position.x - camPos.x;
              const dz = child.position.z - camPos.z;
              child.visible = dx * dx + dz * dz <= maxLodDistSq;
            }
          } else if (child.name.startsWith('district_')) {
            const dx = child.position.x - camPos.x;
            const dz = child.position.z - camPos.z;
            child.visible = dx * dx + dz * dz <= maxFullDistSq;
          }
        }
      }

      this.syncAtmosphereImmediate(0, cam.position);

      const prevRT = this.renderer.getRenderTarget();
      try {
        this.renderer.setRenderTarget(rt);
        this.renderer.clear();
        this.renderer.render(this.scene, cam);
        this.renderer.readRenderTargetPixels(rt, 0, 0, w, h, pixels);
      } finally {
        this.renderer.setRenderTarget(prevRT);
        for (let i = 0; i < savedVis.length; i++) {
          savedVis[i].obj.visible = savedVis[i].vis;
        }
        this.syncAtmosphereImmediate(0, this.camera.position);
      }
    };

    try {
      if (zoneId && this.customDistricts) {
        const mounted = this.customDistricts.withZoneMountedForSnapshot(zoneId, runRender);
        if (!mounted) {
          runRender();
        }
      } else {
        runRender();
      }
    } catch {
      return null;
    }

    // Flip WebGL bottom-up pixels onto top-down Canvas2D with linear -> sRGB gamma
    const lut = LINEAR_TO_SRGB_LUT;
    const imgData = ctx.createImageData(w, h);
    const dst = imgData.data;
    const rowBytes = w * 4;
    for (let y = 0; y < h; y++) {
      const srcOffset = (h - 1 - y) * rowBytes;
      const dstOffset = y * rowBytes;
      for (let i = 0; i < rowBytes; i += 4) {
        dst[dstOffset + i] = lut[pixels[srcOffset + i]];
        dst[dstOffset + i + 1] = lut[pixels[srcOffset + i + 1]];
        dst[dstOffset + i + 2] = lut[pixels[srcOffset + i + 2]];
        dst[dstOffset + i + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return outCanvas.toDataURL('image/jpeg', 0.84);
  }

  /**
   * Renders a full ACESFilmic + sRGB snapshot directly from the active 3D world
   * at an arbitrary portrait/landscape aspect ratio and returns a compressed JPEG data URL.
   */
  public async captureHighQualitySnapshot(
    camPos: { x: number; y: number; z: number },
    targetPos: { x: number; y: number; z: number },
    opts?: {
      width?: number;
      height?: number;
      fov?: number;
      warmMs?: number;
      quality?: number;
      timeOfDay?: number;
    },
  ): Promise<string | null> {
    if (this.disposed || this.isContextLost) return null;
    const w = Math.max(120, Math.min(960, Math.round(opts?.width ?? 360)));
    const h = Math.max(160, Math.min(1200, Math.round(opts?.height ?? 560)));
    const fov = opts?.fov ?? 54;
    const quality = opts?.quality ?? 0.86;
    const warmMs = opts?.warmMs ?? 1200;

    if (warmMs > 0 && this.openWorldState?.warmAt) {
      const midX = camPos.x + (targetPos.x - camPos.x) * 0.4;
      const midZ = camPos.z + (targetPos.z - camPos.z) * 0.4;
      await this.warmWorldAt(midX, midZ, warmMs * 0.6, 55);
      await this.warmWorldAt(camPos.x, camPos.z, warmMs * 0.4, 55);
      if (this.disposed) return null;
    }

    const snapCam = new THREE.PerspectiveCamera(fov, w / h, 0.4, 16000);
    snapCam.position.set(camPos.x, camPos.y, camPos.z);
    snapCam.lookAt(targetPos.x, targetPos.y, targetPos.z);
    snapCam.updateMatrixWorld();

    const prevTime = this.timeOfDay;
    const prevSize = new THREE.Vector2();
    this.renderer.getSize(prevSize);
    const prevPR = this.renderer.getPixelRatio();
    const prevRT = this.renderer.getRenderTarget();
    const prevAutoUpdate = this.renderer.shadowMap.autoUpdate;

    const prevCamPos = this.camera.position.clone();
    const prevCamQuat = this.camera.quaternion.clone();
    const prevCamFov = this.camera.fov;
    const prevCamAspect = this.camera.aspect;

    try {
      if (typeof opts?.timeOfDay === 'number' && Number.isFinite(opts.timeOfDay)) {
        this.timeOfDay = opts.timeOfDay;
      }
      this.camera.position.copy(snapCam.position);
      this.camera.quaternion.copy(snapCam.quaternion);
      this.camera.fov = snapCam.fov;
      this.camera.aspect = snapCam.aspect;
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();

      this.openWorldState?.update(0.016, this.clock.getElapsedTime(), camPos.x, camPos.z);
      if (this.customDistricts?.root.visible) {
        this.customDistricts.updateStreaming(camPos.x, camPos.z);
      }
      this.syncAtmosphereImmediate(0, snapCam.position);

      this.renderer.setRenderTarget(null);
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(w, h, false);
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
      this.renderer.clear();
      this.renderer.render(this.scene, snapCam);

      const outCanvas = document.createElement('canvas');
      outCanvas.width = w;
      outCanvas.height = h;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(this.renderer.domElement, 0, 0, w, h);
      return outCanvas.toDataURL('image/jpeg', quality);
    } catch {
      return null;
    } finally {
      this.timeOfDay = prevTime;
      this.camera.position.copy(prevCamPos);
      this.camera.quaternion.copy(prevCamQuat);
      this.camera.fov = prevCamFov;
      this.camera.aspect = prevCamAspect;
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
      this.renderer.setRenderTarget(prevRT);
      this.renderer.setPixelRatio(prevPR);
      this.renderer.setSize(prevSize.x, prevSize.y, false);
      this.renderer.shadowMap.autoUpdate = prevAutoUpdate;
      this.syncAtmosphereImmediate(0, this.camera.position);
      this.renderer.render(this.scene, this.camera);
    }
  }

  public getSpawnPoseDebug(): {
    x: number;
    z: number;
    groundY: number;
    surface: string;
    currentArea: string;
    activeCityId: CityId | null;
    garageLocked: boolean;
  } {
    const p = this.openWorldActors?.getFocusPoint() ?? { x: 0, z: 0 };
    const groundY = this.openWorldState?.groundAt(p.x, p.z, 0) ?? 0;
    const surface = this.openWorldState?.surfaceAt(p.x, p.z, groundY) ?? 'unknown';
    return {
      x: p.x,
      z: p.z,
      groundY,
      surface,
      currentArea: this.currentArea,
      activeCityId: this.activeCityId,
      garageLocked: this.garageLocked,
    };
  }

  public async ensureVehicleThumbnail(modelUrl: string): Promise<string | null> {
    if (this.disposed || this.isContextLost || !modelUrl || !modelUrl.trim()) {
      return null;
    }
    const existing = getStoredVehicleThumbnail(modelUrl);
    if (existing) return existing;

    const pending = this.thumbInFlight.get(modelUrl);
    if (pending) return pending;

    const task = this.captureVehicleThumbnail(modelUrl).finally(() => {
      this.thumbInFlight.delete(modelUrl);
    });
    this.thumbInFlight.set(modelUrl, task);
    return task;
  }

  /**
   * Captures a crisp transparent right-facing side profile of the currently mounted
   * showroom car (preserving live paint, finish, wheels, tint, and vinyls) for the COG drag pad.
   * Only runs on demand when opening the COG tab and caches per appearance signature.
   */
  public captureShowroomSideProfile(cacheKey: string): string | null {
    if (this.disposed || this.isContextLost || !this.showroomGroup) return null;
    const cached = this.sideThumbCache.get(cacheKey);
    if (cached) return cached;

    const w = 320;
    const h = 136;
    const group = this.showroomGroup;
    group.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(group);
    if (box.isEmpty()) return null;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    // Car in upgrade bay faces world +Z (local -Z nose rotated by PI around Y).
    // Camera on -X looking +X puts world +Z (nose) on the RIGHT and rear on the LEFT.
    const cam = new THREE.PerspectiveCamera(18, w / h, 0.5, 45);
    const halfTanY = Math.tan((cam.fov * 0.5 * Math.PI) / 180);
    const halfTanX = halfTanY * cam.aspect;
    const spanLen = Math.max(size.z, 3.2) * 1.12;
    const spanH = Math.max(size.y, 1.15) * 1.28;
    const dist = Math.max((spanLen * 0.5) / halfTanX, (spanH * 0.5) / halfTanY, 8.5);
    cam.position.set(center.x - dist, center.y + size.y * 0.04, center.z);
    cam.up.set(0, 1, 0);
    cam.lookAt(center.x, center.y - size.y * 0.02, center.z);
    cam.updateMatrixWorld(true);

    const rt = new THREE.WebGLRenderTarget(w, h, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
    });
    const pixels = new Uint8Array(w * h * 4);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = w;
    outCanvas.height = h;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) {
      rt.dispose();
      return null;
    }

    const savedVis: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
    for (let i = 0; i < this.scene.children.length; i++) {
      const child = this.scene.children[i];
      if (child === group) continue;
      if ((child as THREE.Light).isLight) continue;
      // Keep directional light target nodes untouched
      if (child === this.upgradeBayKeyTarget) continue;
      savedVis.push({ obj: child, vis: child.visible });
      child.visible = false;
    }

    const chassisNode =
      group.getObjectByName('ShowroomSprungChassis') ??
      group.getObjectByName('VehicleSprungChassis');
    const prevChassisRotX = chassisNode ? chassisNode.rotation.x : 0;
    if (chassisNode) {
      chassisNode.rotation.x = 0;
      group.updateMatrixWorld(true);
    }

    const prevBg = this.scene.background;
    const prevFog = this.scene.fog;
    const prevEnvInt = this.scene.environmentIntensity;
    const prevExposure = this.renderer.toneMappingExposure;
    const prevRT = this.renderer.getRenderTarget();
    const prevClearColor = new THREE.Color();
    this.renderer.getClearColor(prevClearColor);
    const prevClearAlpha = this.renderer.getClearAlpha();
    const prevAutoClear = this.renderer.autoClear;

    try {
      this.scene.background = null;
      this.scene.fog = null;
      this.scene.environmentIntensity = 0.65;
      this.renderer.toneMappingExposure = 0.96;
      this.renderer.setRenderTarget(rt);
      this.renderer.autoClear = true;
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.clear(true, true, true);
      this.renderer.render(this.scene, cam);
      this.renderer.readRenderTargetPixels(rt, 0, 0, w, h, pixels);
    } catch {
      return null;
    } finally {
      this.renderer.setClearColor(prevClearColor, prevClearAlpha);
      this.renderer.autoClear = prevAutoClear;
      this.renderer.setRenderTarget(prevRT);
      this.renderer.toneMappingExposure = prevExposure;
      this.scene.environmentIntensity = prevEnvInt;
      this.scene.background = prevBg;
      this.scene.fog = prevFog;
      if (chassisNode) {
        chassisNode.rotation.x = prevChassisRotX;
        group.updateMatrixWorld(true);
      }
      for (let i = 0; i < savedVis.length; i++) {
        savedVis[i].obj.visible = savedVis[i].vis;
      }
      rt.dispose();
    }

    const lut = LINEAR_TO_SRGB_LUT;
    const imgData = ctx.createImageData(w, h);
    const dst = imgData.data;
    const rowBytes = w * 4;
    for (let y = 0; y < h; y++) {
      const srcOffset = (h - 1 - y) * rowBytes;
      const dstOffset = y * rowBytes;
      for (let i = 0; i < rowBytes; i += 4) {
        const a = pixels[srcOffset + i + 3];
        if (a === 0) {
          dst[dstOffset + i] = 0;
          dst[dstOffset + i + 1] = 0;
          dst[dstOffset + i + 2] = 0;
          dst[dstOffset + i + 3] = 0;
        } else if (a === 255) {
          dst[dstOffset + i] = lut[pixels[srcOffset + i]];
          dst[dstOffset + i + 1] = lut[pixels[srcOffset + i + 1]];
          dst[dstOffset + i + 2] = lut[pixels[srcOffset + i + 2]];
          dst[dstOffset + i + 3] = 255;
        } else {
          const invA = 255 / a;
          dst[dstOffset + i] = lut[Math.min(255, Math.round(pixels[srcOffset + i] * invA))];
          dst[dstOffset + i + 1] = lut[Math.min(255, Math.round(pixels[srcOffset + i + 1] * invA))];
          dst[dstOffset + i + 2] = lut[Math.min(255, Math.round(pixels[srcOffset + i + 2] * invA))];
          dst[dstOffset + i + 3] = a;
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
    const dataUrl = outCanvas.toDataURL('image/png');
    if (this.sideThumbCache.size > 16) {
      const firstKey = this.sideThumbCache.keys().next().value;
      if (firstKey) this.sideThumbCache.delete(firstKey);
    }
    this.sideThumbCache.set(cacheKey, dataUrl);
    return dataUrl;
  }

  private async captureVehicleThumbnail(modelUrl: string): Promise<string | null> {
    if (this.disposed || this.isContextLost) return null;
    let model: THREE.Group | null = null;
    let rt: THREE.WebGLRenderTarget | null = null;
    let leasedGltf = false;
    try {
      const gltf = await loadVehicleGltfCached(modelUrl);
      if (this.disposed || this.isContextLost) return null;
      retainVehicleGltfUse(modelUrl);
      leasedGltf = true;

      model = cloneVehicleSceneWithUniqueMaterials(
        gltf.scene,
        this.maxAnisotropy,
        this.isMobile || this.isIOS,
        true,
      );
      model.visible = true;
      model.rotation.y = Math.PI;
      // Show only clean stock factory trim when capturing card thumbnails (avoid stacking Upgrade_* / SWAP_* parts)
      model.traverse((node) => {
        if (
          /^Upgrade_/i.test(node.name) ||
          /^WIDEBODY_PARTS$/i.test(node.name) ||
          /^SWAP_[A-Z0-9]+_[1-9][0-9]*_/i.test(node.name) ||
          /^(FirePoint_|Flame_)/i.test(node.name)
        ) {
          node.visible = false;
        } else if (/^Stock_/i.test(node.name) || /^SWAP_[A-Z0-9]+_0_/i.test(node.name)) {
          node.visible = true;
        }
      });

      const wrapper = new THREE.Group();
      wrapper.add(model);

      const updateSkeletons = () => {
        const seen = new Set<THREE.Skeleton>();
        model?.traverse((node) => {
          const skinned = node as THREE.SkinnedMesh;
          if (skinned.isSkinnedMesh && skinned.skeleton && !seen.has(skinned.skeleton)) {
            seen.add(skinned.skeleton);
            skinned.skeleton.update();
          }
        });
      };
      const computeVisibleBox = (root: THREE.Object3D): THREE.Box3 => {
        const out = new THREE.Box3();
        root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh || !mesh.geometry) return;
          if (/^(Fire_puff|Fire_GroundGlow|FirePoint_|Flame_)/i.test(mesh.name || '')) return;
          let cur: THREE.Object3D | null = mesh;
          while (cur) {
            if (!cur.visible) return;
            cur = cur.parent;
          }
          out.expandByObject(mesh);
        });
        return out;
      };
      wrapper.updateMatrixWorld(true);
      updateSkeletons();

      let box = computeVisibleBox(model);
      if (box.isEmpty()) box = new THREE.Box3().setFromObject(model);
      const rawSize = box.getSize(new THREE.Vector3());
      if (rawSize.length() > 0.01 && rawSize.length() < 1.0) {
        model.scale.setScalar(100);
        wrapper.updateMatrixWorld(true);
        updateSkeletons();
        box = computeVisibleBox(model);
        if (box.isEmpty()) box = new THREE.Box3().setFromObject(model);
      }

      const center = box.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -box.min.y, -center.z);
      wrapper.updateMatrixWorld(true);
      updateSkeletons();

      let sizeBox = computeVisibleBox(wrapper);
      if (sizeBox.isEmpty()) sizeBox = new THREE.Box3().setFromObject(wrapper);
      const size = sizeBox.getSize(new THREE.Vector3());

      // Illuminate front DRL headlights & rear tails subtly so car looks alive in card preview
      const thumbLightsCtrl = setupVehicleLightsController(wrapper);
      thumbLightsCtrl.apply(false, false, false, true, false, false, false);

      const thumbScene = new THREE.Scene();
      thumbScene.environment = this.scene.environment;
      thumbScene.add(wrapper);

      // Balanced daylight showroom studio lighting (preserves rich GLB paint & dark interior without glare)
      const hemi = new THREE.HemisphereLight(0xf4f8ff, 0x9aa8b8, 1.25);
      const key = new THREE.DirectionalLight(0xffffff, 1.9);
      key.position.set(-6, 7.5, -8);
      const fill = new THREE.DirectionalLight(0xdceaff, 1.0);
      fill.position.set(7, 4.5, -5);
      const rim = new THREE.DirectionalLight(0xffffff, 0.85);
      rim.position.set(2, 5.5, 8);
      thumbScene.add(hemi, key, fill, rim);

      const w = 360;
      const h = 200;
      const cam = new THREE.PerspectiveCamera(27, w / h, 0.1, 200);
      const fitExtent = Math.max(size.z * 0.96, size.x * 1.42, size.y * 1.65);
      const dist = Math.max(3.6, fitExtent * 1.38);
      // Front-3/4 studio camera: grille on left, side & wheels prominent, true paint color clear
      cam.position.set(-dist * 0.64, size.y * 0.56 + dist * 0.21, -dist * 0.78);
      cam.lookAt(0, size.y * 0.42, 0);
      cam.updateMatrixWorld();

      rt = new THREE.WebGLRenderTarget(w, h, {
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: true,
      });
      const pixels = new Uint8Array(w * h * 4);
      const outCanvas = document.createElement('canvas');
      outCanvas.width = w;
      outCanvas.height = h;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) return null;

      const prevRT = this.renderer.getRenderTarget();
      const prevClearColor = new THREE.Color();
      this.renderer.getClearColor(prevClearColor);
      const prevClearAlpha = this.renderer.getClearAlpha();
      const prevAutoClear = this.renderer.autoClear;

      try {
        this.renderer.setRenderTarget(rt);
        this.renderer.autoClear = true;
        this.renderer.setClearColor(0x000000, 0);
        this.renderer.clear(true, true, true);
        this.renderer.render(thumbScene, cam);
        this.renderer.readRenderTargetPixels(rt, 0, 0, w, h, pixels);
      } finally {
        this.renderer.setClearColor(prevClearColor, prevClearAlpha);
        this.renderer.autoClear = prevAutoClear;
        this.renderer.setRenderTarget(prevRT);
      }

      const lut = LINEAR_TO_SRGB_LUT;
      const imgData = ctx.createImageData(w, h);
      const dst = imgData.data;
      const rowBytes = w * 4;
      for (let y = 0; y < h; y++) {
        const srcOffset = (h - 1 - y) * rowBytes;
        const dstOffset = y * rowBytes;
        for (let i = 0; i < rowBytes; i += 4) {
          const a = pixels[srcOffset + i + 3];
          if (a === 0) {
            dst[dstOffset + i] = 0;
            dst[dstOffset + i + 1] = 0;
            dst[dstOffset + i + 2] = 0;
            dst[dstOffset + i + 3] = 0;
          } else if (a === 255) {
            dst[dstOffset + i] = lut[pixels[srcOffset + i]];
            dst[dstOffset + i + 1] = lut[pixels[srcOffset + i + 1]];
            dst[dstOffset + i + 2] = lut[pixels[srcOffset + i + 2]];
            dst[dstOffset + i + 3] = 255;
          } else {
            const invA = 255 / a;
            const rLin = Math.min(255, Math.round(pixels[srcOffset + i] * invA));
            const gLin = Math.min(255, Math.round(pixels[srcOffset + i + 1] * invA));
            const bLin = Math.min(255, Math.round(pixels[srcOffset + i + 2] * invA));
            dst[dstOffset + i] = lut[rLin];
            dst[dstOffset + i + 1] = lut[gLin];
            dst[dstOffset + i + 2] = lut[bLin];
            dst[dstOffset + i + 3] = a;
          }
        }
      }
      ctx.putImageData(imgData, 0, 0);
      const dataUrl = outCanvas.toDataURL('image/png');
      setStoredVehicleThumbnail(modelUrl, dataUrl);
      return dataUrl;
    } catch {
      return null;
    } finally {
      rt?.dispose();
      if (model) {
        const disposedMats = new Set<THREE.Material>();
        model.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.material) return;
          const list = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of list) {
            if (!disposedMats.has(mat)) {
              disposedMats.add(mat);
              mat.dispose();
            }
          }
        });
      }
      if (leasedGltf) {
        releaseVehicleGltfUse(modelUrl, this.isMobile || this.isIOS);
      }
    }
  }

  private scheduleBackgroundPrewarm(): void {
    // Disabled eager background prewarming of all vehicles & synchronous readRenderTargetPixels thumbnails
    // to prevent GPU memory exhaustion, frame freezes ("hooking"), and browser crash-reloads.
    // Vehicles and thumbnails load cleanly on demand when selected or opened.
    this.bgPrewarmStarted = true;
  }

  private async prewarmBackgroundAssets(): Promise<void> {
    return;
  }

  private async compileSceneSafe(): Promise<void> {
    if (this.isSoftwareGl || this.isSmartTv) return;
    try {
      await Promise.race([
        this.renderer.compileAsync(this.scene, this.camera).catch(() => {}),
        new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
      ]);
    } catch {
      // Non-blocking compilation
    }
  }

  private ensureCustomDistricts(
    onByteProgress?: ((loadedBytes: number, totalBytes: number) => void) | null,
  ): CustomDistrictsHandle {
    if (this.customDistricts) return this.customDistricts;
    this.customDistricts = streamCustomDistricts({
      initialFocusX: this.controls.target.x,
      initialFocusZ: this.controls.target.z,
      maxAnisotropy: this.maxAnisotropy,
      isSoftwareGl: this.isSoftwareGl,
      textures: this.textures,
      onDistrictReady: (id) => {
        if (!id || id === 'cpm_garage') {
          if (this.garageLocked && this.carUpgradePhase === 'opening_door') {
            this.customDistricts?.setMiddleGarageDoorClosed(false, false);
          } else if (this.garageLocked && this.carUpgradePhase === 'idle') {
            this.customDistricts?.setMiddleGarageDoorClosed(true, true);
            if (this.garageArrivalStage === 'parked') {
              this.applyGarageViewForCurrentAspect(this.garageViewIdx, true);
            }
          }
          this.showroomRefreshPose?.();
          if (this.garageLocked && this.garageArrivalStage === 'parked') {
            this.renderImmediateFrame();
          }
        }
      },
      onProgress: (loadedCount) => {
        if (this.disposed) return;
        this.districtsLoaded = loadedCount;
        this.emitStats(true);
      },
      onByteProgress: (loadedBytes, totalBytes) => {
        if (this.disposed) return;
        onByteProgress?.(loadedBytes, totalBytes);
      },
      onConnectionStateChange: () => {},
      onDistrictError: () => {},
    });
    this.scene.add(this.customDistricts.root);
    return this.customDistricts;
  }

  private async initAsyncAssets(): Promise<void> {
    let progressTimer: number | null = null;
    try {
      if (this.listeners.skipInitialShowroom) {
        const actors = await createOpenWorldActors({
          worldState: null,
          maxAnisotropy: this.maxAnisotropy,
          isIOS: this.isIOS,
          isMobile: this.isMobile,
          isSoftwareGl: this.isSoftwareGl,
          isSmartTv: this.isSmartTv,
          domElement: this.renderer.domElement,
          deferInitialMount: true,
        });
        if (this.disposed) {
          actors.dispose();
          return;
        }
        this.openWorldActors = actors;
        actors.root.visible = true;
        this.scene.add(actors.root);
        this.peopleCount = actors.peopleCount;
        this.connectionPaused = false;
        this.loadProgress = 100;
        this.isLoaded = true;
        this.emitStats(true);
        return;
      }

      let stateRatio = 0;
      let actorsRatio = 0;
      let districtByteRatio = 0;
      const updateCombinedProgress = () => {
        if (this.disposed || this.isLoaded) return;
        const pct = Math.min(
          96,
          Math.max(
            this.loadProgress,
            2 + Math.round(stateRatio * 20 + actorsRatio * 18 + districtByteRatio * 56),
          ),
        );
        if (pct > this.loadProgress) {
          this.loadProgress = pct;
          this.emitStats(true);
        }
      };

      // Ticker to guarantee smooth numeric progress 1 -> 94% without spamming React re-renders during GLB decode
      progressTimer = window.setInterval(() => {
        if (this.disposed || this.isLoaded) {
          if (progressTimer !== null) {
            window.clearInterval(progressTimer);
            progressTimer = null;
          }
          return;
        }
        if (this.loadProgress < 94) {
          this.loadProgress += Math.max(2, Math.round((94 - this.loadProgress) * 0.16));
          this.emitStats(true);
        }
      }, 350);

      // 1. Stream lightweight cpm_garage building (no cities loaded during Garage boot!)
      const districts = this.ensureCustomDistricts((loadedBytes, totalBytes) => {
        districtByteRatio = Math.min(1, loadedBytes / Math.max(totalBytes, 1));
        updateCombinedProgress();
      });

      // 2. Keep openWorldState deferred (null) until the player picks a city from START -> Single Player
      stateRatio = 1;
      updateCombinedProgress();

      const selected = getSelectedVehicleSpec();
      const [actors] = await Promise.all([
        createOpenWorldActors({
          worldState: null,
          maxAnisotropy: this.maxAnisotropy,
          isIOS: this.isIOS,
          isMobile: this.isMobile,
          isSoftwareGl: this.isSoftwareGl,
          isSmartTv: this.isSmartTv,
          domElement: this.renderer.domElement,
          deferInitialMount: true,
        }),
        Promise.race([
          districts.waitUntilReady,
          new Promise<void>((resolve) => window.setTimeout(resolve, 18000)),
        ]),
        this.garageLocked && selected?.modelUrl
          ? Promise.race([
              this.previewShowroomCar(selected.modelUrl, selected.id),
              new Promise<void>((resolve) => window.setTimeout(resolve, 14000)),
            ])
          : Promise.resolve(),
      ]);
      if (this.disposed) {
        actors.dispose();
        return;
      }

      this.openWorldActors = actors;
      actors.root.visible = true;
      this.scene.add(actors.root);
      this.peopleCount = actors.peopleCount;
      actorsRatio = 1;
      if (progressTimer !== null) {
        window.clearInterval(progressTimer);
        progressTimer = null;
      }
      this.loadProgress = 98;
      this.emitStats(true);

      this.syncAtmosphereImmediate(0.016);

      // Compile initial Garage + Car shaders only on desktop WebGL (mobile compiles lazily to avoid VRAM spikes)
      if (!this.isMobile && !this.isIOS && !this.isSoftwareGl) {
        await this.compileSceneSafe();
      }
      if (this.disposed) return;

      if (!this.isPageHidden && !this.isContextLost) {
        this.controls.update();
        this.renderer.render(this.scene, this.camera);
      }

      this.connectionPaused = false;
      this.loadProgress = 100;
      this.isLoaded = true;
      // Legacy garage video dome is intentionally unused with City_Online_Garage.glb (zero video decode overhead).
      this.updateGarageShadowMode(true);
      this.emitStats(true);
      this.scheduleBackgroundPrewarm();
    } catch (err) {
      if (progressTimer !== null) {
        window.clearInterval(progressTimer);
        progressTimer = null;
      }
      if (this.disposed) return;
      const msg =
        err instanceof Error ? err.message : 'Failed to load open-world state assets.';
      this.listeners.onError(msg);
    }
  }

  public getCameraPose(out: CameraPose): CameraPose {
    if (!this.garageLocked && !this.freeCam && this.openWorldActors) {
      this.openWorldActors.setActiveCameraPose(out, this.camera);
      return out;
    }

    const dx = this.controls.target.x - this.camera.position.x;
    const dz = this.controls.target.z - this.camera.position.z;
    const lenSq = dx * dx + dz * dz;
    let yaw = 0;
    if (lenSq > 1e-4) {
      yaw = Math.atan2(-dx, -dz);
    } else {
      _forwardXZ.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
      yaw = Math.atan2(-_forwardXZ.x, -_forwardXZ.z);
    }
    out.x = this.controls.target.x;
    out.z = this.controls.target.z;
    out.camX = this.camera.position.x;
    out.camZ = this.camera.position.z;
    out.yaw = yaw;
    out.carYaw = yaw;
    return out;
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleOrientationChange);
    window.visualViewport?.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('pagehide', this.handlePageHide);
    window.addEventListener('pageshow', this.handlePageShow);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    window.addEventListener('pointerdown', this.unlockAudioOnGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', this.unlockAudioOnGesture, { capture: true, passive: true });
    window.addEventListener('touchend', this.unlockAudioOnGesture, { capture: true, passive: true });
    window.addEventListener('click', this.unlockAudioOnGesture, { capture: true, passive: true });
    window.addEventListener('keydown', this.unlockAudioOnGesture, { capture: true, passive: true });
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.unlockAudioOnGesture);
    dom.addEventListener('touchstart', this.unlockAudioOnGesture, { passive: true });
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private handleVisibilityChange = (): void => {
    if (this.disposed) return;
    this.isPageHidden = document.hidden;
    carAudioEngine.setHidden(this.isPageHidden);
    if (this.isPageHidden) {
      this.stopLoop();
    } else if (!this.isContextLost) {
      this.clock.getDelta();
      if (!this.frameId) {
        this.startLoop();
      }
    }
  };

  private handlePageHide = (): void => {
    if (this.disposed) return;
    this.isPageHidden = true;
    carAudioEngine.setHidden(true);
    this.stopLoop();
  };

  private handlePageShow = (): void => {
    if (this.disposed) return;
    this.isPageHidden = typeof document !== 'undefined' ? document.hidden : false;
    carAudioEngine.setHidden(this.isPageHidden);
    if (!this.isPageHidden && !this.isContextLost) {
      this.clock.getDelta();
      if (!this.frameId) {
        this.startLoop();
      }
    }
  };

  private syncViewportDimensions(forceGarageSnap = false): void {
    if (this.disposed) return;
    const w = Math.round(this.container.clientWidth || window.innerWidth);
    const h = Math.round(Math.max(this.container.clientHeight || window.innerHeight, 1));
    const nextPr = this.getTargetPixelRatio();
    const sizeDeltaW = Math.abs(w - this.lastViewportW);
    const sizeDeltaH = Math.abs(h - this.lastViewportH);
    const sizeChanged =
      this.lastViewportW === 0 || this.lastViewportH === 0
        ? w !== this.lastViewportW || h !== this.lastViewportH
        : this.isIOS
          ? sizeDeltaW >= 4 || sizeDeltaH >= 4
          : w !== this.lastViewportW || h !== this.lastViewportH;
    const prChanged = Math.abs(nextPr - this.lastAppliedPixelRatio) > 0.01;
    if (!sizeChanged && !prChanged && !forceGarageSnap) {
      return;
    }

    const nextAspect = w / h;
    const prevAspect = this.lastResizeAspect || this.camera.aspect || nextAspect;
    const majorAspectShift = shouldReapplyGarageFraming(prevAspect, nextAspect);

    if (sizeChanged) {
      this.lastViewportW = w;
      this.lastViewportH = h;
      this.camera.aspect = nextAspect;
      this.camera.fov = this.computeTargetFov(nextAspect);
      this.camera.updateProjectionMatrix();
      this.lastResizeAspect = nextAspect;
    }
    if (prChanged) {
      this.lastAppliedPixelRatio = nextPr;
      this.renderer.setPixelRatio(nextPr);
    }
    if (sizeChanged || prChanged) {
      this.renderer.setSize(w, h);
      this.openWorldState?.setSize?.(w, h, nextPr);
    }

    if (
      this.inExteriorWorkshop &&
      (majorAspectShift || forceGarageSnap || sizeChanged)
    ) {
      this.applyWorkshopCameraFraming(true, this.workshopViewMode);
    } else if (
      this.carUpgradePhase !== 'idle' &&
      this.carUpgradePhase !== 'opening_door' &&
      this.carUpgradePhase !== 'driving_in' &&
      (majorAspectShift || forceGarageSnap || sizeChanged)
    ) {
      const preset = getUpgradeBayCameraPreset(this.showroomUpgradeTab, nextAspect);
      this.camera.position.set(preset.position.x, preset.position.y, preset.position.z);
      this.controls.target.set(preset.target.x, preset.target.y, preset.target.z);
      this.isFlying = false;
      this.isUserInteracting = false;
      const prevDamp = this.controls.enableDamping;
      this.controls.enableDamping = false;
      this.controls.update();
      this.controls.enableDamping = prevDamp;
    } else if (
      this.garageLocked &&
      this.carUpgradePhase !== 'opening_door' &&
      this.carUpgradePhase !== 'driving_in' &&
      !this.isUserInteracting &&
      (majorAspectShift || forceGarageSnap)
    ) {
      const prevDamp = this.controls.enableDamping;
      this.controls.enableDamping = false;
      this.applyGarageViewForCurrentAspect(this.garageViewIdx, true);
      this.controls.enableDamping = prevDamp;
    } else if (
      !this.garageLocked &&
      !this.freeCam &&
      this.openWorldActors &&
      majorAspectShift
    ) {
      this.openWorldActors.resetDriveCamera(this.camera);
    }

    // Never call renderImmediateFrame() synchronously inside resize (prevents iOS Safari GPU stalls);
    // simply ensure the normal rAF loop is active so the next frame draws at the new size cleanly.
    if (
      sizeChanged &&
      !this.isContextLost &&
      !this.isPageHidden &&
      !this.menuPaused &&
      !this.overlayVisible &&
      !this.frameId
    ) {
      this.startLoop();
    }
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    if (this.resizeRafId) {
      return;
    }
    this.resizeRafId = requestAnimationFrame(() => {
      this.resizeRafId = 0;
      this.syncViewportDimensions(false);
    });
  };

  private handleOrientationChange = (): void => {
    if (this.disposed) return;
    this.handleResize();
    // iOS Safari updates visualViewport asynchronously after rotating portrait <-> landscape
    for (const tid of this.resizeTimerIds) {
      window.clearTimeout(tid);
    }
    this.resizeTimerIds.length = 0;
    for (const delayMs of [160, 380]) {
      const tid = window.setTimeout(() => {
        if (!this.disposed) {
          this.syncViewportDimensions(
            this.inExteriorWorkshop || this.carUpgradePhase !== 'idle' || this.garageLocked,
          );
        }
      }, delayMs);
      this.resizeTimerIds.push(tid);
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    if (!e.repeat && !this.garageLocked) {
      if (e.code === 'KeyC') {
        this.toggleFreeCam();
      } else if (e.code === 'KeyR') {
        this.openWorldActors?.unflipVehicle();
      }
    }
    this.keys[e.code] = true;
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.isContextLost = true;
    this.stopLoop();
    this.listeners.onContextLost(true);
  };

  public resumeFromContextLoss(): boolean {
    if (this.disposed) return false;
    const gl = this.renderer.getContext();
    if (!gl || gl.isContextLost()) {
      return false;
    }
    this.isContextLost = false;
    this.listeners.onContextLost(false);
    // Drop non-active showroom cars to free GPU memory on recovery
    this.pruneShowroomCache(this.showroomCurrentUrl, true);
    this.updateCustomDistrictVisibility();
    if (this.garageLocked) {
      this.customDistricts?.prioritizeZone('cpm_garage');
      void this.customDistricts?.ensureZoneMounted('cpm_garage', 15000);
      if (this.garageArrivalStage === 'parked') {
        this.applyGarageViewForCurrentAspect(this.garageViewIdx, true);
      }
      if (!this.showroomGroup) {
        const selected = getSelectedVehicleSpec();
        if (selected?.modelUrl) {
          void this.previewShowroomCar(selected.modelUrl, selected.id);
        }
      }
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.syncViewportDimensions(this.garageLocked);
    this.syncAtmosphereImmediate(0.016);
    this.renderImmediateFrame();
    if (!this.isPageHidden && !this.frameId) {
      this.clock.getDelta();
      this.startLoop();
    }
    return true;
  }

  private handleContextRestored = (): void => {
    this.resumeFromContextLoss();
  };

  public flyToZone(zoneId: WorldZoneId): void {
    this.unloadWorkshopScene();
    this.unlockAudioOnGesture();
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    const spec = CUSTOM_DISTRICTS.find((d) => d.id === zoneId);
    const preset = CAMERA_PRESETS.find((p) => p.id === zoneId);

    if (!this.garageLocked && !this.freeCam && this.openWorldActors) {
      const tx = spec
        ? spec.centerX
        : preset
          ? preset.target.x
          : SAVED_GARAGE_CONFIG.spawnOutside.x;
      const tz = spec
        ? spec.centerZ
        : preset
          ? preset.target.z
          : SAVED_GARAGE_CONFIG.spawnOutside.z;
      const safeX = zoneId === 'cpm_garage' ? SAVED_GARAGE_CONFIG.spawnOutside.x : tx;
      const safeZ = zoneId === 'cpm_garage' ? SAVED_GARAGE_CONFIG.spawnOutside.z : tz;
      this.activeZone = zoneId;
      this.currentArea = spec?.label ?? preset?.label ?? describeCameraContext(safeX, safeZ);
      this.openWorldState?.update(0.016, this.clock.getElapsedTime(), safeX, safeZ);
      this.openWorldActors.teleportPlayer(safeX, safeZ);
      this.openWorldActors.resetDriveCamera(this.camera);
      if (this.customDistricts?.root.visible) {
        this.customDistricts.prioritizeZone(zoneId);
        this.customDistricts.updateStreaming(safeX, safeZ);
      }
      this.syncAtmosphereImmediate(0.016);
      this.renderImmediateFrame();
      this.emitStats(true);
      return;
    }

    if (preset) {
      this.activeZone = zoneId;
      this.currentArea = preset.label;
      _camFlyPos.copy(preset.position);
      _camFlyTarget.copy(preset.target);
      this.isFlying = true;
      this.customDistricts?.prioritizeZone(zoneId);
      this.syncAtmosphereImmediate(0.016);
      this.renderImmediateFrame();
      this.emitStats(true);
      return;
    }
    if (spec) {
      this.activeZone = zoneId;
      this.currentArea = spec.label;
      const groundY = Math.max(0, terrainHeightAt(spec.centerX, spec.centerZ));
      const span = Math.max(spec.clearMaxX - spec.clearMinX, spec.clearMaxZ - spec.clearMinZ, 220);
      _camFlyTarget.set(spec.centerX, groundY + 12, spec.centerZ);
      _camFlyPos.set(
        spec.centerX - span * 0.45,
        groundY + Math.min(180, Math.max(55, span * 0.25)),
        spec.centerZ + span * 0.6,
      );
      this.isFlying = true;
      this.customDistricts?.prioritizeZone(zoneId);
      this.syncAtmosphereImmediate(0.016);
      this.renderImmediateFrame();
      this.emitStats(true);
    }
  }

  public teleportPlayer(x: number, z: number, yaw = 0, skipRender = false): void {
    this.unloadWorkshopScene();
    this.unlockAudioOnGesture();
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    if (this.openWorldActors) {
      if (!skipRender) {
        this.openWorldState?.warmAt?.(
          x,
          z,
          this.isMobile || this.isIOS || this.isSoftwareGl ? 8 : 20,
        );
      }
      if (this.customDistricts?.root.visible) {
        this.customDistricts.updateStreaming(x, z);
      }
      this.openWorldActors.teleportPlayer(x, z, yaw);
      this.openWorldActors.resetDriveCamera(this.camera);
      this.openWorldState?.update(0.016, this.clock.getElapsedTime(), x, z);
      this.currentArea = this.openWorldState?.describeLocation(x, z) ?? describeCameraContext(x, z);
      this.syncAtmosphereImmediate(0.016);
      if (!skipRender) {
        this.renderImmediateFrame();
        this.emitStats(true);
      }
    }
  }

  public flyToCoordinates(x: number, z: number, heightOffset = 38, distOffset = 68): void {
    this.unloadWorkshopScene();
    this.unlockAudioOnGesture();
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    if (!this.garageLocked && !this.freeCam && this.openWorldActors) {
      this.teleportPlayer(x, z);
      return;
    }

    const groundY = Math.max(
      0,
      this.openWorldState?.groundAt(x, z) ?? terrainHeightAt(x, z),
    );
    _camFlyTarget.set(x, groundY + 4, z);
    _camFlyPos.set(x - distOffset * 0.55, groundY + heightOffset, z + distOffset * 0.85);
    this.isFlying = true;
    if (this.customDistricts?.root.visible) {
      this.customDistricts.updateStreaming(x, z);
    }
    this.currentArea = this.openWorldState?.describeLocation(x, z) ?? describeCameraContext(x, z);
    this.syncAtmosphereImmediate(0.016);
    this.renderImmediateFrame();
    this.emitStats(true);
  }

  public async travelToOpenGeoWorldCity(city: OpenGeoWorldCityEntry): Promise<{
    x: number;
    z: number;
    cityName: string;
  } | null> {
    this.unloadWorkshopScene();
    this.unlockAudioOnGesture();
    if (!this.openWorldState) return null;
    const prevArea = this.currentArea;
    this.currentArea = `${city.name}, ${city.country}`;
    this.emitStats(true);

    try {
      const sector = await this.openWorldState.loadOpenGeoWorldCity(city, city.sectorId);
      if (this.disposed) return null;
      this.currentArea = sector.cityName;
      this.openWorldState.update(0.016, this.clock.getElapsedTime(), sector.spawnX, sector.spawnZ);
      this.customDistricts?.updateStreaming(sector.spawnX, sector.spawnZ);

      if (!this.garageLocked && !this.freeCam && this.openWorldActors) {
        this.openWorldActors.teleportPlayer(sector.spawnX, sector.spawnZ, sector.spawnYaw);
        this.openWorldActors.resetDriveCamera(this.camera);
      } else {
        _camFlyTarget.set(sector.spawnX, 8, sector.spawnZ);
        _camFlyPos.set(sector.spawnX - 75, 68, sector.spawnZ + 95);
        this.isFlying = true;
      }
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
      this.mapRevision += 1;
      this.syncAtmosphereImmediate(0.016);
      this.renderImmediateFrame();
      this.emitStats(true);
      return { x: sector.spawnX, z: sector.spawnZ, cityName: sector.cityName };
    } catch {
      this.currentArea = prevArea;
      this.emitStats(true);
      return null;
    }
  }

  public setTimeMode(mode: TimeMode): void {
    this.unlockAudioOnGesture();
    this.timeMode = mode;
    if (mode === 'day') {
      this.timeOfDay = 12.5;
    } else if (mode === 'golden') {
      this.timeOfDay = 17.6;
    } else if (mode === 'sunset') {
      this.timeOfDay = 18.6;
    } else if (mode === 'night') {
      this.timeOfDay = 22.5;
    }
    this.emitStats(true);
  }

  public setTimeOfDay(hours: number): void {
    this.unlockAudioOnGesture();
    this.timeOfDay = ((hours % 24) + 24) % 24;
    if (this.timeMode !== 'auto') {
      this.timeMode = 'day';
    }
    this.emitStats(true);
  }

  public setWeather(mode: WeatherMode): void {
    this.unlockAudioOnGesture();
    this.weather = mode;
    this.syncCameraDrawDistance();
    this.emitStats(true);
  }

  public toggleVoices(): void {
    this.voicesDesired = false;
    this.voices.setEnabled(false);
    this.emitStats(true);
  }

  private stepSimulation(dt: number, elapsed: number, arrivalDt = dt): void {
    if (this.timeMode === 'auto') {
      // Sweep smoothly across crisp morning -> noon -> warm golden hour without going pitch black
      this.timeOfDay += dt * 0.08;
      if (this.timeOfDay > 18.2 || this.timeOfDay < 7.2) {
        this.timeOfDay = 7.2;
      }
    }

    const mode: 'garage' | 'play' | 'freecam' = this.garageLocked
      ? 'garage'
      : this.freeCam
        ? 'freecam'
        : 'play';

    const playerPt = this.openWorldActors?.getFocusPoint();
    const focusX =
      mode === 'play' && playerPt
        ? playerPt.x
        : this.isFlying
          ? _camFlyTarget.x
          : this.controls.target.x;
    const focusZ =
      mode === 'play' && playerPt
        ? playerPt.z
        : this.isFlying
          ? _camFlyTarget.z
          : this.controls.target.z;

    // Legacy garage video dome disabled for City_Online_Garage.glb (keeps frame pacing smooth)

    if (!this.inExteriorWorkshop && mode === 'garage' && this.carUpgradePhase !== 'idle') {
      this.stepCarUpgradeSequence(arrivalDt);
    } else if (!this.inExteriorWorkshop && mode === 'garage' && this.showroomArrival?.active) {
      this.stepShowroomArrival(arrivalDt);
    }

    if (mode === 'garage' && this.showroomGroup) {
      this.showroomHoodState.current = THREE.MathUtils.damp(
        this.showroomHoodState.current,
        this.showroomHoodState.target,
        10.0,
        arrivalDt,
      );
      if (Math.abs(this.showroomHoodState.current - this.showroomHoodState.target) < 0.002) {
        this.showroomHoodState.current = this.showroomHoodState.target;
      }
      if (this.showroomHoodState.bone && this.showroomHoodState.baseQuat) {
        _tmpHoodQuat.setFromAxisAngle(
          this.showroomHoodState.localAxis,
          this.showroomHoodState.angleSign * this.showroomHoodState.current * 0.84,
        );
        this.showroomHoodState.bone.quaternion
          .copy(this.showroomHoodState.baseQuat)
          .multiply(_tmpHoodQuat);
      }
      const prevSteer = this.showroomSteerPreviewCurrent;
      this.showroomSteerPreviewCurrent = THREE.MathUtils.damp(
        this.showroomSteerPreviewCurrent,
        this.showroomSteerPreviewTarget,
        10,
        dt,
      );
      if (
        !this.showroomArrival?.active &&
        this.carUpgradePhase !== 'opening_door' &&
        this.carUpgradePhase !== 'driving_in' &&
        Math.abs(this.showroomSteerPreviewCurrent - prevSteer) > 0.0002
      ) {
        this.showroomRefreshPose?.();
      }
      if (this.showroomDriverTick) {
        const isGarageDriverActive =
          Boolean(this.showroomArrival?.active) ||
          this.carUpgradePhase !== 'idle' ||
          this.showroomRevHeld ||
          this.showroomEquipRevRemaining > 0 ||
          Math.abs(this.showroomSteerPreviewCurrent) > 0.001 ||
          (!this.isMobile && !this.isIOS);
        if (isGarageDriverActive) {
          const liveSteer =
            this.showroomArrival?.active ||
            this.carUpgradePhase === 'opening_door' ||
            this.carUpgradePhase === 'driving_in'
              ? this.showroomLastSteerRad
              : this.carUpgradePhase === 'ready' || this.carUpgradePhase === 'closing_door'
                ? this.showroomSteerPreviewCurrent
                : 0;
          this.showroomDriverTick(liveSteer, elapsed, dt);
        }
      }
    }

    this.updateGarageShadowMode(false);

    if (!this.inExteriorWorkshop) {
      if (mode !== 'garage' || elapsed - this.lastGarageWorldSyncAt > 0.35) {
        this.lastGarageWorldSyncAt = elapsed;
        this.openWorldState?.syncTimeOfDay?.(this.timeOfDay);
        this.openWorldState?.update(
          dt,
          elapsed,
          focusX,
          focusZ,
          mode === 'garage',
          this.currentSettings.graphics.renderDistance,
          this.currentSettings.graphics.propsDistance,
        );
      }
      this.openWorldActors?.update(
        dt,
        elapsed,
        mode,
        this.camera,
        this.keys,
        this.touchControl,
        Boolean(this.showroomGroup),
      );
      if (mode === 'play' && this.openWorldActors && this.openWorldState?.updateGasStations) {
        const pFuel = this.openWorldActors.getPlayerStatus();
        const hasPort = this.openWorldActors.getFuelPortWorld(_fuelPortPos, _fuelPortNormal);
        this.gasStationFrame = this.openWorldState.updateGasStations(
          dt,
          pFuel.x,
          pFuel.z,
          pFuel.speedKmh,
          hasPort ? _fuelPortPos : null,
          hasPort ? _fuelPortNormal : null,
          pFuel.isRefueling,
          pFuel.yaw,
          (pumpWorld, outPos, outNormal) =>
            this.openWorldActors
              ? this.openWorldActors.getFuelPortWorld(outPos, outNormal, pumpWorld)
              : false,
        );
        if (pFuel.isRefueling && !this.gasStationFrame.nearBay) {
          this.openWorldActors.setRefuelingActive(false);
        }
      }
      if (mode === 'play' && this.openWorldActors && this.openWorldState?.updateCarWashes) {
        const pWash = this.openWorldActors.getPlayerStatus();
        const prevFrame = this.carWashFrame;
        this.carWashFrame = this.openWorldState.updateCarWashes(
          dt,
          elapsed,
          pWash.x,
          pWash.z,
          pWash.speedKmh,
          pWash.dirtLevel ?? 0,
          carAudioEngine.isMuted(),
        );
        if (this.carWashFrame.isWashing) {
          this.openWorldActors.setCarWashLocked(true, this.carWashFrame.washProgress01, false);
        } else if (this.carWashFrame.washCompletedJustNow || prevFrame.isWashing) {
          this.openWorldActors.setCarWashLocked(false, 1, this.carWashFrame.washCompletedJustNow);
        }
      }
      if (mode !== 'garage') {
        if (this.onlineRoomActive && this.openWorldActors) {
          const p = this.openWorldActors.getPlayerStatus();
          const sig: -1 | 0 | 1 | 2 = this.touchControl.hazard
            ? 2
            : this.touchControl.leftSignal
              ? -1
              : this.touchControl.rightSignal
                ? 1
                : 0;
          onlineMultiplayer.publishLocalCarState({
            x: p.x,
            y: p.y,
            z: p.z,
            yaw: p.yaw,
            bodyPitch: p.bodyPitch,
            bodyRoll: p.bodyRoll,
            speedKmh: p.speedKmh,
            wheelSteerRad: p.wheelSteerRad,
            rpm: p.rpm,
            throttle: p.throttle,
            ignitionOn: p.engineState !== 'off',
            ignitionState: p.engineState,
            popSeq: carAudioEngine.getExhaustPopSeq(),
            braking: p.braking,
            headlights: Boolean(this.touchControl.lowBeam || this.touchControl.highBeam),
            reversing: p.gearLabel === 'R',
            signal: sig,
            flame: p.exhaustFlame,
            smoke: p.tireSmoke,
            doorsOpen: p.doorsOpen,
            hoodOpen: p.hoodOpen,
            bootOpen: p.bootOpen,
            onFoot: p.onFoot,
            footX: p.footX,
            footY: p.footY,
            footZ: p.footZ,
            footYaw: p.footYaw,
            footSpeed: p.footSpeed,
            hitSeq: p.hitSeq,
            hitSeverity: p.hitSeverity,
          });
          this.remotePlayers?.update(
            dt,
            onlineMultiplayer.getRemotePlayersMap(),
            p.x,
            p.z,
            p.yaw,
            (rx, rz) => this.openWorldState?.groundAt(rx, rz) ?? terrainHeightAt(rx, rz),
            elapsed,
          );
        }
        if (mode === 'play' && playerPt && this.activeCityId && this.activeCityId !== 'garage') {
          const detectedCity = detectCityIdAt(playerPt.x, playerPt.z);
          if (detectedCity !== this.activeCityId) {
            this.activeCityId = detectedCity;
            this.mapRevision += 1;
            this.emitStats(false);
          }
        }
      }

      if (elapsed - this.lastEnvCheck > 0.35) {
        this.lastEnvCheck = elapsed;
        if (mode !== 'garage') {
          this.customDistricts?.setBackgroundPaused(this.garageLocked || this.activeCityId === 'garage');
          if (this.customDistricts?.root.visible) {
            this.customDistricts.updateStreaming(focusX, focusZ);
          }
          this.voices.updateEnvironment(focusX, focusZ, this.weather);
        }
        let nextArea =
          this.openWorldState?.describeLocation(focusX, focusZ) ??
          describeCameraContext(focusX, focusZ);
        if (mode === 'play') {
          const nearbySign = findNearbyHighwaySign(
            this.activeCityId === 'garage' ? 'garage' : 'all',
            focusX,
            focusZ,
          );
          if (nearbySign) {
            nextArea = `${nextArea}  ·  ${nearbySign.portal.toLabel} →`;
          }
        }
        if (nextArea !== this.currentArea) {
          this.currentArea = nextArea;
        }
        if (mode === 'play') {
          this.emitStats(false);
        }
      }

      if (mode !== 'garage') {
        this.syncAtmosphereImmediate(dt, this.camera.position);
      } else if (elapsed - this.lastGarageAtmoSyncAt > 0.5) {
        this.lastGarageAtmoSyncAt = elapsed;
        this.syncAtmosphereImmediate(dt, this.camera.position);
      }

      if (
        mode !== 'garage' ||
        this.carUpgradePhase !== 'idle' ||
        Boolean(this.showroomArrival?.active) ||
        this.garageArrivalStage !== 'parked'
      ) {
        this.customDistricts?.updateAnimations(mode === 'garage' ? arrivalDt : dt);
      }
      this.peopleCount = this.openWorldActors?.peopleCount ?? this.peopleCount;

      if (
        this.isLoaded &&
        this.customDistricts &&
        (mode !== 'garage' ||
          this.isFlying ||
          this.isUserInteracting ||
          elapsed - this.lastGarageDistrictCullAt > 0.5)
      ) {
        this.lastGarageDistrictCullAt = elapsed;
        const cx = this.camera.position.x;
        const cz = this.camera.position.z;
        const children = this.customDistricts.root.children;
        const renderDist = Math.max(250, this.currentSettings.graphics.renderDistance);
        const effectiveFar = Math.max(340, this.camera.far);
        const maxLodDist = Math.min(effectiveFar * 1.12, Math.max(440, renderDist * 1.25));
        const maxFullDist = Math.min(effectiveFar * 1.0, Math.max(320, renderDist * 0.98));
        let hasMountedGarage = false;
        for (let i = 0; i < children.length; i++) {
          const child = children[i];
          if (child.name === 'district_cpm_garage' || child.name === 'lod_cpm_garage') {
            if (mode !== 'garage' && this.activeCityId !== 'garage') {
              child.visible = false;
              continue;
            }
            if (child.name === 'district_cpm_garage') {
              hasMountedGarage = true;
              child.visible = true;
              continue;
            }
            if (child.name === 'lod_cpm_garage') {
              child.visible = !child.userData.hiddenByFullGlb;
              continue;
            }
          }
          let kind = child.userData.__districtKind as number | undefined;
          if (kind === undefined) {
            kind = child.name.startsWith('lod_') ? 1 : child.name.startsWith('district_') ? 2 : 0;
            child.userData.__districtKind = kind;
            if (kind === 1 || kind === 2) {
              const id = child.name.slice(kind === 1 ? 4 : 9);
              child.userData.__districtBounds = CUSTOM_DISTRICTS.find((d) => d.id === id) ?? null;
            }
          }
          const bounds = child.userData.__districtBounds as
            | { clearMinX: number; clearMaxX: number; clearMinZ: number; clearMaxZ: number }
            | null
            | undefined;
          if (kind === 1) {
            if (child.userData.hiddenByFullGlb) {
              child.visible = false;
            } else if (bounds) {
              child.visible = isDistrictVisibleFromCamera(bounds, cx, cz, maxLodDist);
            } else {
              const dx = child.position.x - cx;
              const dz = child.position.z - cz;
              child.visible = dx * dx + dz * dz <= maxLodDist * maxLodDist;
            }
          } else if (kind === 2) {
            const visible = bounds
              ? isDistrictVisibleFromCamera(bounds, cx, cz, maxFullDist)
              : (child.position.x - cx) ** 2 + (child.position.z - cz) ** 2 <= maxFullDist * maxFullDist;
            child.visible = visible;
            if (visible && child.children.length > 0) {
              for (let c = 0; c < child.children.length; c++) {
                const part = child.children[c];
                const chunkX = part.userData.__chunkWorldX as number | undefined;
                if (typeof chunkX === 'number') {
                  part.visible = isChunkVisibleFromCamera(
                    chunkX,
                    part.userData.__chunkWorldZ as number,
                    part.userData.__chunkHalfSpan as number,
                    cx,
                    cz,
                    renderDist,
                    Boolean(part.userData.__isGroundChunk),
                  );
                }
              }
            }
          }
        }
        if (
          !hasMountedGarage &&
          (mode === 'garage' || this.activeCityId === 'garage') &&
          elapsed - this.lastGarageMountRetryAt > 4.0
        ) {
          this.lastGarageMountRetryAt = elapsed;
          this.customDistricts.prioritizeZone('cpm_garage');
          void this.customDistricts.ensureZoneMounted('cpm_garage', 20_000);
        }
      }
    }

    if (mode !== 'play') {
      const flySpeed = 120 * dt;
      let moved = false;
      if (!this.garageLocked) {
        _forwardXZ.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
        _forwardXZ.y = 0;
        if (_forwardXZ.lengthSq() > 0.0001) _forwardXZ.normalize();
        _rightXZ.crossVectors(_forwardXZ, THREE.Object3D.DEFAULT_UP).normalize();

        if (this.keys['KeyW'] || this.keys['ArrowUp']) {
          this.camera.position.addScaledVector(_forwardXZ, flySpeed);
          this.controls.target.addScaledVector(_forwardXZ, flySpeed);
          moved = true;
        }
        if (this.keys['KeyS'] || this.keys['ArrowDown']) {
          this.camera.position.addScaledVector(_forwardXZ, -flySpeed);
          this.controls.target.addScaledVector(_forwardXZ, -flySpeed);
          moved = true;
        }
        if (this.keys['KeyA'] || this.keys['ArrowLeft']) {
          this.camera.position.addScaledVector(_rightXZ, -flySpeed);
          this.controls.target.addScaledVector(_rightXZ, -flySpeed);
          moved = true;
        }
        if (this.keys['KeyD'] || this.keys['ArrowRight']) {
          this.camera.position.addScaledVector(_rightXZ, flySpeed);
          this.controls.target.addScaledVector(_rightXZ, flySpeed);
          moved = true;
        }
        if (moved) {
          this.isFlying = false;
        }
      }
      this.customDistricts?.setCameraMoving(this.isFlying || this.isUserInteracting || moved);

      if (this.isFlying) {
        this.camera.position.x = THREE.MathUtils.damp(
          this.camera.position.x,
          _camFlyPos.x,
          5.5,
          dt,
        );
        this.camera.position.y = THREE.MathUtils.damp(
          this.camera.position.y,
          _camFlyPos.y,
          5.5,
          dt,
        );
        this.camera.position.z = THREE.MathUtils.damp(
          this.camera.position.z,
          _camFlyPos.z,
          5.5,
          dt,
        );
        this.controls.target.x = THREE.MathUtils.damp(
          this.controls.target.x,
          _camFlyTarget.x,
          6.5,
          dt,
        );
        this.controls.target.y = THREE.MathUtils.damp(
          this.controls.target.y,
          _camFlyTarget.y,
          6.5,
          dt,
        );
        this.controls.target.z = THREE.MathUtils.damp(
          this.controls.target.z,
          _camFlyTarget.z,
          6.5,
          dt,
        );

        if (
          this.camera.position.distanceTo(_camFlyPos) < 0.4 &&
          this.controls.target.distanceTo(_camFlyTarget) < 0.3
        ) {
          this.isFlying = false;
        }
      }

      this.controls.update();

      if (this.inExteriorWorkshop) {
        const minCamY = this.workshopFloorY + 0.32;
        if (this.camera.position.y < minCamY) {
          this.camera.position.y = minCamY;
        }
        this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, -4.6, 10.4);
        this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, -4.2, 9.6);
      } else {
        const groundY = Math.max(
          0,
          this.openWorldState?.groundAt(this.camera.position.x, this.camera.position.z) ??
            terrainHeightAt(this.camera.position.x, this.camera.position.z),
        );
        const minCamClearance = this.garageLocked ? 0.38 : 1.6;
        if (this.camera.position.y < groundY + minCamClearance) {
          this.camera.position.y = groundY + minCamClearance;
        }
      }
    } else {
      this.customDistricts?.setCameraMoving(true);
    }

    if (!this.isUserInteracting && elapsed - this.lastUiEmit > (mode === 'play' ? 0.12 : 0.25)) {
      this.lastUiEmit = elapsed;
      this.emitStats(false);
    }
  }

  private stopLoop(): void {
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.frameId = 0;
  }

  private startLoop(): void {
    if (this.disposed || this.isPageHidden || this.isContextLost || this.overlayVisible || this.menuPaused) return;
    this.lastLoopTickMs = performance.now();
    this.lastFrameRenderedMs = 0;

    const tick = () => {
      this.frameId = 0;
      if (this.disposed || this.isPageHidden || this.isContextLost || this.overlayVisible || this.menuPaused) return;

      const nowMs = performance.now();
      const baseTargetFps = this.currentSettings.graphics.frameRate || 60;
      const isMobileGarage = (this.isMobile || this.isIOS) && this.garageLocked && !this.inExteriorWorkshop;
      const isIdleGarageMobile =
        isMobileGarage &&
        !this.showroomArrival?.active &&
        this.carUpgradePhase === 'idle' &&
        !this.isUserInteracting;
      const isDoorOrArrivalMobile =
        isMobileGarage &&
        (Boolean(this.showroomArrival?.active) || this.carUpgradePhase !== 'idle') &&
        !this.isUserInteracting;
      const targetFps = isIdleGarageMobile
        ? Math.min(baseTargetFps, 30)
        : isDoorOrArrivalMobile
          ? Math.min(baseTargetFps, 45)
          : baseTargetFps;
      const minIntervalMs = targetFps >= 120 ? 0 : 1000 / targetFps;

      if (
        !this.isSoftwareGl &&
        minIntervalMs > 0 &&
        this.lastFrameRenderedMs > 0 &&
        nowMs - this.lastFrameRenderedMs < minIntervalMs - 1.5
      ) {
        this.frameId = requestAnimationFrame(tick);
        return;
      }

      const deltaLoopMs = this.lastLoopTickMs > 0 ? nowMs - this.lastLoopTickMs : 16.7;
      this.lastLoopTickMs = nowMs;
      this.lastFrameRenderedMs = nowMs;
      this.fpsAccumMs += deltaLoopMs;
      this.fpsFrames += 1;
      if (this.fpsAccumMs >= 400) {
        this.measuredFps = Math.max(1, Math.round((this.fpsFrames * 1000) / this.fpsAccumMs));
        this.fpsAccumMs = 0;
        this.fpsFrames = 0;
      }

      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const elapsed = this.clock.getElapsedTime();

      if (!this.overlayVisible) {
        try {
          this.stepSimulation(dt, elapsed, Math.min(rawDt, 0.38));
          const activeScene =
            this.inExteriorWorkshop && this.workshopScene ? this.workshopScene : this.scene;
          this.renderer.render(activeScene, this.camera);
        } catch (err) {
          console.warn('[OpenWorldEngine] Recoverable frame error:', err);
        }
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      if (!this.overlayVisible) {
        const activeScene =
          this.inExteriorWorkshop && this.workshopScene ? this.workshopScene : this.scene;
        this.renderer.render(activeScene, this.camera);
      }
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private emitStats(force: boolean): void {
    if (!force && this.disposed) return;
    const pStatus = this.openWorldActors?.getPlayerStatus();
    const gearLbl =
      pStatus?.gearLabel ?? (this.currentSettings.car.automatic ? 'D' : 'N');
    const engineState = pStatus?.engineState ?? 'off';
    const healthRounded = Math.round(pStatus?.vehicleHealth ?? 100);
    const maxGears = pStatus?.maxGears ?? getSelectedVehicleSpec().physics.gears;
    const isFlipped = Boolean(pStatus?.isFlipped);
    const pMode = pStatus?.playerMode ?? 'driving';
    const nearDrv = Boolean(pStatus?.nearDriverDoor);
    const nearPass = Boolean(pStatus?.nearPassengerDoor);
    const nearHd = Boolean(pStatus?.nearHood);
    const nearTrk = Boolean(pStatus?.nearTrunk);
    const hoodOp = Boolean(pStatus?.hoodOpen);
    const bootOp = Boolean(pStatus?.bootOpen);
    const isStopped = (pStatus?.speedKmh ?? 0) <= 1.5;
    const fuelPctRounded = Math.round(pStatus?.fuelLevel ?? 78);
    const isRefuelingNow = Boolean(pStatus?.isRefueling);
    const nearGasBayNow = Boolean(this.gasStationFrame.nearBay);
    const nozzleConn = Boolean(this.gasStationFrame.nearBay?.nozzleConnected);
    const fuelCostNow = Math.round(pStatus?.fuelCostSession ?? 0);
    const fuelNoteNow = pStatus?.fuelNotice ?? '';
    const gasParkHintNow = this.gasStationFrame.parkHint ?? '';
    const dirtRounded = Math.round(pStatus?.dirtLevel ?? 0);
    const isWashingNow = Boolean(this.carWashFrame.isWashing);
    const nearWashNow = Boolean(this.carWashFrame.nearCarWash);
    const canWashNow = Boolean(this.carWashFrame.canWash);
    const washPctNow = Math.round(this.carWashFrame.washProgress01 * 100);
    const sig = `${this.isLoaded}|${Math.round(this.loadProgress * 100)}|${this.connectionPaused}|${this.districtsLoaded}|${this.peopleCount}|${this.timeMode}|${Math.round(this.timeOfDay * 10)}|${this.weather}|${this.currentArea}|${this.activeZone}|${pStatus?.vehicleLabel ?? ''}|${healthRounded}|${engineState}|${gearLbl}|${maxGears}|${isFlipped}|${this.touchControl.driveTrain}|${this.freeCam}|${this.mapRevision}|${this.carUpgradePhase}|${pMode}|${nearDrv ? 1 : 0}|${nearPass ? 1 : 0}|${nearHd ? 1 : 0}|${nearTrk ? 1 : 0}|${hoodOp ? 1 : 0}|${bootOp ? 1 : 0}|${isStopped ? 1 : 0}|${fuelPctRounded}|${isRefuelingNow ? 1 : 0}|${nearGasBayNow ? 1 : 0}|${nozzleConn ? 1 : 0}|${fuelCostNow}|${this.gasStationFrame.nearestStationDistM}|${fuelNoteNow}|${gasParkHintNow}|${dirtRounded}|${isWashingNow ? 1 : 0}|${nearWashNow ? 1 : 0}|${canWashNow ? 1 : 0}|${washPctNow}`;
    if (!force && sig === this.lastStatsSig) {
      return;
    }
    this.lastStatsSig = sig;
    this.listeners.onStatsChange({
      loaded: this.isLoaded,
      loadProgress: this.loadProgress,
      connectionPaused: this.connectionPaused,
      districtsLoaded: this.districtsLoaded,
      districtsTotal: CUSTOM_DISTRICTS.length,
      peopleCount: this.peopleCount,
      timeOfDay: this.timeOfDay,
      timeMode: this.timeMode,
      weather: this.weather,
      voicesEnabled: this.voices.isEnabled(),
      voicesDesired: this.voicesDesired,
      caption: this.caption,
      currentArea: this.currentArea,
      activeZone: this.activeZone,
      inVehicle: pStatus?.inVehicle ?? true,
      nearVehicle: pStatus?.nearVehicle ?? true,
      playerMode: pMode,
      nearDriverDoor: nearDrv,
      nearPassengerDoor: nearPass,
      nearHood: nearHd,
      nearTrunk: nearTrk,
      hoodOpen: hoodOp,
      bootOpen: bootOp,
      vehicleLabel: pStatus?.vehicleLabel ?? 'BMW M2 CS (2026)',
      vehicleHealth: pStatus?.vehicleHealth ?? 100,
      engineState,
      capabilities: pStatus?.capabilities ?? DEFAULT_DRIVE_CAPABILITIES,
      speedKmh: pStatus?.speedKmh ?? 0,
      rpm: pStatus?.rpm ?? 0,
      gearLabel: gearLbl,
      maxGears,
      isFlipped,
      driveTrain: this.touchControl.driveTrain,
      wheelSteerRad: pStatus?.wheelSteerRad ?? 0,
      freeCam: this.freeCam,
      mapRevision: this.mapRevision,
      carUpgradePhase: this.carUpgradePhase,
      fuelLevel: pStatus?.fuelLevel ?? 78,
      isRefueling: isRefuelingNow,
      nearGasBay: nearGasBayNow,
      nearGasStationName:
        this.gasStationFrame.nearBay?.stationName ?? this.gasStationFrame.nearestStationName,
      nearestGasStationDistM: this.gasStationFrame.nearestStationDistM,
      nozzleConnected: nozzleConn,
      fuelLitersSession: pStatus?.fuelLitersSession ?? 0,
      fuelCostSession: fuelCostNow,
      fuelNotice: pStatus?.fuelNotice ?? null,
      gasParkHint: this.gasStationFrame.parkHint ?? null,
      dirtLevel: dirtRounded,
      nearCarWash: nearWashNow,
      isWashing: isWashingNow,
      carWashProgress: this.carWashFrame.washProgress01,
      carWashLabel: this.carWashFrame.nearestSiteLabel,
      nearestCarWashDistM: this.carWashFrame.nearestSiteDistM,
      carWashCanStart: canWashNow,
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.unsubscribeSettings?.();
    this.unsubscribeSettings = null;
    this.unsubscribeGarage?.();
    this.unsubscribeGarage = null;
    this.unsubscribeExhaustCrack?.();
    this.unsubscribeExhaustCrack = null;
    this.stopLoop();
    if (this.resizeRafId) {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = 0;
    }
    for (const tid of this.resizeTimerIds) {
      window.clearTimeout(tid);
    }
    this.resizeTimerIds.length = 0;
    if (this.bgResumeTimerId !== null) {
      window.clearTimeout(this.bgResumeTimerId);
      this.bgResumeTimerId = null;
    }

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pagehide', this.handlePageHide);
    window.removeEventListener('pageshow', this.handlePageShow);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    window.removeEventListener('pointerdown', this.unlockAudioOnGesture, true);
    window.removeEventListener('touchstart', this.unlockAudioOnGesture, true);
    window.removeEventListener('touchend', this.unlockAudioOnGesture, true);
    window.removeEventListener('click', this.unlockAudioOnGesture, true);
    window.removeEventListener('keydown', this.unlockAudioOnGesture, true);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.unlockAudioOnGesture);
    dom.removeEventListener('touchstart', this.unlockAudioOnGesture);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.disposeHighwayGantries();
    this.clearAllShowroomRigs(true);
    clearWorldMapCache();
    this.unloadWorkshopScene();

    this.voices.dispose();
    this.controls.dispose();
    this.atmosphere.dispose();
    this.fallbackAtmoMat.dispose();
    this.garageSurroundings.dispose();
    this.remotePlayers?.dispose();
    this.remotePlayers = null;
    this.openWorldActors?.dispose();
    this.openWorldState?.dispose();
    this.customDistricts?.dispose();
    this.textures.dispose();
    this.envRT?.dispose();
    this.outdoorEnvRT?.dispose();
    this.previewRT?.dispose();
    this.previewRT = null;
    this.previewPixels = null;
    this.previewCanvas = null;
    if (this.upgradeBayKeyLight) {
      this.upgradeBayKeyLight.shadow.map?.dispose();
      this.scene.remove(this.upgradeBayKeyLight);
      this.upgradeBayKeyLight = null;
    }
    if (this.upgradeBayKeyTarget) {
      this.scene.remove(this.upgradeBayKeyTarget);
      this.upgradeBayKeyTarget = null;
    }
    this.scene.environment = null;

    this.renderer.dispose();
    try {
      const gl = this.renderer.getContext();
      if (gl && !gl.isContextLost()) {
        this.renderer.forceContextLoss();
      }
    } catch {
      // Ignore context loss teardown errors on TV browsers
    }
    dom.width = 0;
    dom.height = 0;
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
