import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AmbientVoicesEngine, type VoiceCaption } from './ambientVoices';
import { buildAtmosphere, type AtmosphereHandle, type WeatherMode } from './buildAtmosphere';
import {
  buildCitiesAndStation,
  type CitiesAndNatureHandle,
} from './buildCitiesAndStation';
import {
  buildRoadAndTerrain,
  type RoadAndTerrainHandle,
} from './buildRoadAndTerrain';
import {
  streamCustomDistricts,
  type CustomDistrictsHandle,
} from './customDistrictAssets';
import {
  computeTargetCameraFov,
  getGarageShowcaseView,
  shouldReapplyGarageFraming,
} from './cameraFraming';
import { carAudioEngine } from './carAudioEngine';
import { getSelectedVehicleSpec, type GarageVehicleSpec } from './garageVehicles';
import {
  createOpenWorldActors,
  type OpenWorldActorsHandle,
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
  loadVehicleGltfCached,
} from './playerVehicleManager';
import { createWorldTextures, type WorldTextureSet } from './proceduralTextures';
import { installCascadeShadowChunk } from './shadowCascade';
import {
  getStoredStreetPreview,
  setStoredStreetPreview,
  SPAWN_LOCATIONS,
} from './spawnCatalog';
import {
  DEFAULT_DRIVE_CAPABILITIES,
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
  vehicleLabel: string;
  vehicleHealth: number;
  engineState: EngineIgnitionState;
  capabilities: VehicleCapabilities;
  speedKmh: number;
  rpm: number;
  gearLabel: string;
  wheelSteerRad: number;
  freeCam: boolean;
  mapRevision: number;
}

export interface CameraPose {
  x: number;
  z: number;
  camX: number;
  camZ: number;
  yaw: number;
}

export interface OpenWorldListeners {
  onStatsChange: (stats: WorldStats) => void;
  onContextLost: (lost: boolean) => void;
  onError: (msg: string) => void;
}

const _camFlyPos = new THREE.Vector3();
const _camFlyTarget = new THREE.Vector3();
const _forwardXZ = new THREE.Vector3();
const _rightXZ = new THREE.Vector3();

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
  private roads: RoadAndTerrainHandle;
  private voices: AmbientVoicesEngine;
  private maxAnisotropy: number;
  private cities: CitiesAndNatureHandle | null = null;
  private customDistricts: CustomDistrictsHandle | null = null;
  private openWorldState: OpenWorldStateHandle | null = null;
  private openWorldActors: OpenWorldActorsHandle | null = null;

  private isIOS =
    typeof navigator !== 'undefined' &&
    (/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  private isMobile =
    this.isIOS ||
    (typeof navigator !== 'undefined' &&
      /Mobi|Android/i.test(navigator.userAgent));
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
  private isPageHidden = typeof document !== 'undefined' ? document.hidden : false;
  private isContextLost = false;
  private mapRevision = 0;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private previewRT: THREE.WebGLRenderTarget | null = null;
  private previewCam: THREE.PerspectiveCamera | null = null;
  private previewPixels: Uint8Array | null = null;
  private previewCanvas: HTMLCanvasElement | null = null;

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
    sportMode: false,
    cruiseControl: false,
    gear: 'P',
    manualGear: 1,
    driveCameraIdx: 0,
    lowBeam: false,
    highBeam: false,
    leftSignal: false,
    rightSignal: false,
    hazard: false,
    driveTrain: '4H',
    doorsOpen: false,
    hoodOpen: false,
    bootOpen: false,
    sprint: false,
    jump: false,
  };

  private showroomGroup: THREE.Group | null = null;
  private showroomCurrentUrl: string | null = null;
  private showroomLoadSeq = 0;
  private pendingShowroomArrival = true;
  private arrivalSoundPlayed = false;
  private showroomArrival: {
    active: boolean;
    elapsed: number;
    duration: number;
    lastX: number;
    lastZ: number;
    lastYaw: number;
    wheelRollAngle: number;
    steerRad: number;
    applyPose: (u: number, speedMs: number, rollAngle: number, steerRad: number, brakePitch: number, braking: boolean, parked: boolean) => void;
  } | null = null;

  private clock = new THREE.Clock();
  private frameId = 0;
  private lastUiEmit = 0;
  private lastEnvCheck = 0;
  private lastResizeAspect = 0;
  private resizeRafId = 0;
  private resizeTimerIds: number[] = [];
  private disposed = false;

  constructor(container: HTMLElement, listeners: OpenWorldListeners) {
    this.container = container;
    this.listeners = listeners;

    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    if (!this.isSoftwareGl) {
      installCascadeShadowChunk(2);
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = this.isMobile
      ? THREE.PCFShadowMap
      : THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.maxAnisotropy = maxAnisotropy;

    this.scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const envGeo = new THREE.SphereGeometry(50, 24, 16);
    const envMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uTop: { value: new THREE.Color(0x2568cf) },
        uHorizon: { value: new THREE.Color(0xb8dcf5) },
        uGround: { value: new THREE.Color(0x6d7a55) },
        uSunDir: { value: new THREE.Vector3(0.42, 0.86, 0.32).normalize() },
        uSunColor: { value: new THREE.Color(0xfff4e0) },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        void main() {
          float y = vDir.y;
          vec3 col = y >= 0.0
            ? mix(uHorizon, uTop, pow(y, 0.55))
            : mix(uHorizon, uGround, pow(-y, 0.45));
          float s = max(dot(vDir, uSunDir), 0.0);
          col += uSunColor * (pow(s, 18.0) * 0.52 + pow(s, 160.0) * 1.15);
          float fresnelBand = smoothstep(0.28, 0.0, abs(y));
          col = mix(col, uHorizon * 1.08, fresnelBand * 0.25);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const envSphere = new THREE.Mesh(envGeo, envMat);
    envScene.add(envSphere);
    this.envRT = pmremGenerator.fromScene(envScene, 0.015);
    this.scene.environment = this.envRT.texture;
    envGeo.dispose();
    envMat.dispose();
    pmremGenerator.dispose();

    const startAspect = width / Math.max(height, 1);
    this.lastResizeAspect = startAspect;
    const startFov = this.computeTargetFov(startAspect);
    this.camera = new THREE.PerspectiveCamera(startFov, startAspect, 0.4, 45000);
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

    this.textures = createWorldTextures(maxAnisotropy);
    this.atmosphere = buildAtmosphere(this.scene, this.isSoftwareGl);
    this.roads = buildRoadAndTerrain(this.textures, this.isSoftwareGl, this.maxAnisotropy);
    this.scene.add(this.roads.root);

    this.bindEvents();
    if (typeof window !== 'undefined') {
      (window as unknown as { __engine?: unknown }).__engine = this;
    }
    this.emitStats(true);
    void this.initAsyncAssets();
    this.startLoop();
  }

  private getTargetPixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    if (this.isIOS) return Math.min(dpr, 1.0);
    if (this.isMobile) return Math.min(dpr, 1.25);
    return Math.min(dpr, 1.5);
  }

  public unlockAudioOnGesture = (): void => {
    void carAudioEngine.unlock().then(() => {
      if (
        !this.disposed &&
        this.garageLocked &&
        !this.overlayVisible &&
        this.showroomArrival?.active &&
        !this.arrivalSoundPlayed &&
        this.showroomArrival.elapsed < this.showroomArrival.duration - 0.35
      ) {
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
    if (this.garageLocked) {
      this.controls.enabled = true;
      this.controls.enablePan = false;
      this.controls.rotateSpeed = 0.5;
      this.controls.zoomSpeed = 0.65;
      this.controls.minDistance = 4.2;
      this.controls.maxDistance = 24.0;
      this.controls.minAzimuthAngle = 2.28;
      this.controls.maxAzimuthAngle = -2.28;
      this.controls.minPolarAngle = 1.02;
      this.controls.maxPolarAngle = 1.56;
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

  public setGarageLocked(locked: boolean): void {
    this.garageLocked = locked;
    this.syncViewportDimensions(false);
    this.updateCameraFov();
    this.applyCameraControlConstraints();

    if (locked) {
      this.freeCam = false;
      this.activeZone = 'cpm_garage';
      this.currentArea = 'CPM Tuning Garage';
      this.applyGarageViewForCurrentAspect(0, true);
      this.customDistricts?.prioritizeZone('cpm_garage');
      this.pendingShowroomArrival = true;
      const selected = getSelectedVehicleSpec();
      void this.previewShowroomCar(selected.modelUrl);
      this.maybeBeginShowroomArrival();
    } else {
      this.isFlying = false;
      this.pendingShowroomArrival = false;
      this.showroomArrival = null;
      carAudioEngine.cancelGarageArrivalSound(true);
      this.clearShowroomCar();
      this.touchControl.gear = 'P';
      this.touchControl.handbrake = false;
      this.touchControl.throttle = 0;
      this.touchControl.brake = false;
      this.touchControl.leftSignal = false;
      this.touchControl.rightSignal = false;
      this.touchControl.hazard = false;
      this.openWorldActors?.setIgnitionOff();
      const focus = this.openWorldActors?.getFocusPoint() ?? SAVED_GARAGE_CONFIG.spawnOutside;
      this.openWorldState?.update(0.016, this.clock.getElapsedTime(), focus.x, focus.z);
      this.customDistricts?.updateStreaming(focus.x, focus.z);
      this.openWorldActors?.resetDriveCamera(this.camera);
    }
    this.emitStats(true);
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

  public async setActiveGarageVehicle(spec: GarageVehicleSpec): Promise<void> {
    if (this.openWorldActors) {
      await this.openWorldActors.setActiveVehicle(spec);
      this.emitStats(true);
    }
  }

  public getDriveTelemetry(): {
    speedKmh: number;
    rpm: number;
    gearLabel: string;
    wheelSteerRad: number;
    vehicleHealth: number;
    engineState: EngineIgnitionState;
  } {
    const pStatus = this.openWorldActors?.getPlayerStatus();
    return {
      speedKmh: pStatus?.speedKmh ?? 0,
      rpm: pStatus?.rpm ?? 0,
      gearLabel: pStatus?.gearLabel ?? 'P',
      wheelSteerRad: pStatus?.wheelSteerRad ?? 0,
      vehicleHealth: pStatus?.vehicleHealth ?? 100,
      engineState: pStatus?.engineState ?? 'off',
    };
  }

  public enterOrExitVehicle(): void {
    this.unlockAudioOnGesture();
    this.openWorldActors?.enterOrExitVehicle();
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

  public cycleGarageCornerView(): void {
    this.unlockAudioOnGesture();
    this.applyGarageViewForCurrentAspect(this.garageViewIdx + 1, false);
  }

  public focusGarageView(index: number): void {
    this.unlockAudioOnGesture();
    this.garageLocked = true;
    this.updateCameraFov();
    this.applyGarageViewForCurrentAspect(index, false);
  }

  public resetGarageShowcase(): void {
    this.focusGarageView(0);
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

  public clearShowroomCar(): void {
    this.showroomLoadSeq += 1;
    this.showroomCurrentUrl = null;
    this.showroomArrival = null;
    if (this.showroomGroup) {
      this.scene.remove(this.showroomGroup);
      this.disposeShowroomClonedMats(this.showroomGroup);
      this.showroomGroup = null;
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
    this.showroomArrival.active = true;
    this.showroomArrival.elapsed = 0;
    this.showroomArrival.wheelRollAngle = 0;
    this.showroomArrival.steerRad = 0;
    this.showroomArrival.applyPose(0, 0, 0, 0, 0, false, false);
    this.arrivalSoundPlayed = carAudioEngine.playGarageArrivalSound(
      this.showroomArrival.duration,
    );
    if (!this.arrivalSoundPlayed) {
      this.unlockAudioOnGesture();
    }
  }

  private stepShowroomArrival(dt: number): void {
    const arr = this.showroomArrival;
    if (!arr || !arr.active) return;

    arr.elapsed += dt;
    const rawS = THREE.MathUtils.clamp(arr.elapsed / arr.duration, 0, 1);
    // Smooth CPM drive-in easing: brisk roll-in along right-side road -> smooth brake into bay
    const u = 1 - Math.pow(1 - rawS, 1.9);

    const bay = SAVED_GARAGE_CONFIG.bayEntry;
    const p0x = bay.x - 22.8;
    const p0z = bay.z - 5.2;
    const p1x = bay.x - 14.5;
    const p1z = bay.z - 1.9;
    const p2x = bay.x - 6.8;
    const p2z = bay.z;
    const p3x = bay.x;
    const p3z = bay.z;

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

    // -Z forward in wrapper space: yaw = atan2(-dx, -dz) -> -PI/2 when pointing +X (left)
    const yaw = Math.atan2(-tx, -tz);
    const stepDist = Math.hypot(x - arr.lastX, z - arr.lastZ);
    const speedMs = dt > 0.0001 ? stepDist / dt : 0;
    arr.wheelRollAngle += stepDist / 0.36;

    const yawDiff =
      Math.atan2(Math.sin(yaw - arr.lastYaw), Math.cos(yaw - arr.lastYaw));
    const targetSteer =
      rawS > 0.92 ? 0 : THREE.MathUtils.clamp((yawDiff / Math.max(dt, 0.01)) * 0.65, -0.34, 0.34);
    arr.steerRad = THREE.MathUtils.damp(arr.steerRad, targetSteer, 12, dt);

    arr.lastX = x;
    arr.lastZ = z;
    arr.lastYaw = yaw;

    // Gentle nose dip during braking (0.58 -> 0.97) then smooth suspension settle
    const braking = rawS >= 0.56 && rawS < 0.985;
    let brakePitch = 0;
    if (rawS >= 0.56 && rawS < 1.0) {
      const bp = (rawS - 0.56) / 0.44;
      brakePitch = Math.sin(bp * Math.PI) * 0.024;
    }

    const finished = rawS >= 1;
    arr.applyPose(u, speedMs, arr.wheelRollAngle, finished ? 0 : arr.steerRad, finished ? 0 : brakePitch, braking, finished);
    if (finished) {
      arr.active = false;
    }
  }

  public async previewShowroomCar(modelUrl: string | null): Promise<void> {
    if (this.disposed) return;
    if (!modelUrl || !modelUrl.trim()) {
      this.clearShowroomCar();
      return;
    }
    if (this.showroomCurrentUrl === modelUrl && this.showroomGroup) {
      this.maybeBeginShowroomArrival();
      return;
    }

    const seq = ++this.showroomLoadSeq;
    try {
      console.log('[OpenWorldEngine] Loading showroom car from:', modelUrl);
      const gltf = await loadVehicleGltfCached(modelUrl);
      if (this.disposed || seq !== this.showroomLoadSeq) {
        return;
      }

      this.clearShowroomCar();
      this.showroomLoadSeq = seq;
      this.showroomCurrentUrl = modelUrl;

      const wrapper = new THREE.Group();
      wrapper.name = 'ShowroomCarWrapper';
      wrapper.visible = true;

      const model = cloneVehicleSceneWithUniqueMaterials(
        gltf.scene,
        this.maxAnisotropy,
        this.isMobile || this.isIOS,
        this.isSoftwareGl,
      );
      model.visible = true;
      // Rotate PI inside wrapper so -Z points forward along wrapper.rotation.y (matches player rig)
      model.rotation.y = Math.PI;
      wrapper.add(model);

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
      let showroomScale = 1.28;
      if (size.length() > 0.01 && size.length() < 1.0) {
        showroomScale *= 100;
      }
      model.scale.setScalar(showroomScale);
      wrapper.updateMatrixWorld(true);
      updateShowroomSkeletons();
      box.setFromObject(model);

      // Center model bottom-center at wrapper local (0, 0, 0) so steering/yaw rotation pivots cleanly
      const center = box.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -box.min.y, -center.z);
      wrapper.updateMatrixWorld(true);
      updateShowroomSkeletons();

      // Find wheel + body bones so arrival drive-in spins tires, steers front wheels & dips on braking
      const findNode = (pat: RegExp): THREE.Object3D | null => {
        let hit: THREE.Object3D | null = null;
        model.traverse((n) => {
          if (!hit && n.name && pat.test(n.name)) hit = n;
        });
        return hit;
      };
      const wheelUnits = [
        { steer: findNode(/^Calliper[\s_]+Front[\s_]+L/i), spin: findNode(/^Wheel[\s_]+Front[\s_]+L/i), front: true, right: false },
        { steer: findNode(/^Calliper[\s_]+Front[\s_]+R/i), spin: findNode(/^Wheel[\s_]+Front[\s_]+R/i), front: true, right: true },
        { steer: findNode(/^Calliper[\s_]+Rear[\s_]+L/i), spin: findNode(/^Wheel[\s_]+Rear[\s_]+L/i), front: false, right: false },
        { steer: findNode(/^Calliper[\s_]+Rear[\s_]+R/i), spin: findNode(/^Wheel[\s_]+Rear[\s_]+R/i), front: false, right: true },
      ].map((u) => ({
        ...u,
        baseSteerQ: u.steer?.quaternion.clone() ?? null,
        baseSpinQ: u.spin?.quaternion.clone() ?? null,
      }));
      const bodyBone = findNode(/^Animate_Body_33$/i);
      const bodyBaseQ = bodyBone?.quaternion.clone() ?? null;

      // Illuminate real front headlights & rear red LED taillights in showroom (side mirrors stay OFF)
      const showroomRearGlowUniform = { value: new THREE.Color(1.5, 0.12, 0.12) };
      const showroomBrakeMats: THREE.MeshStandardMaterial[] = [];

      model.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const nodeName = (obj.name || '').toLowerCase();
        const mBox = new THREE.Box3().setFromObject(mesh);
        const spanZ = mBox.isEmpty() ? 0 : mBox.max.z - mBox.min.z;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (let idx = 0; idx < mats.length; idx++) {
          const std = mats[idx] as THREE.MeshStandardMaterial;
          if (!std || !('emissive' in std)) continue;
          const matName = (std.name || '').toLowerCase();
          if (matName === 'lighta') {
            if (nodeName === 'object_81' || nodeName === 'object_105' || spanZ < 0.45) {
              std.emissive.setHex(0x000000);
              std.emissiveIntensity = 0;
              continue;
            }
            if (spanZ > 2.0) {
              const splitMat = std.clone();
              if (splitMat.map && !splitMat.emissiveMap) splitMat.emissiveMap = splitMat.map;
              splitMat.emissive.setHex(0xffffff);
              splitMat.emissiveIntensity = 1.0;
              splitMat.onBeforeCompile = (shader) => {
                shader.uniforms.uRearGlow = showroomRearGlowUniform;
                shader.vertexShader = shader.vertexShader
                  .replace('#include <common>', '#include <common>\nvarying float vLightCarZ;')
                  .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLightCarZ = position.z;');
                shader.fragmentShader = shader.fragmentShader
                  .replace('#include <common>', '#include <common>\nvarying float vLightCarZ;\nuniform vec3 uRearGlow;')
                  .replace(
                    '#include <emissivemap_fragment>',
                    `#include <emissivemap_fragment>
                    vec3 sGlow = vLightCarZ > 0.45 ? vec3(2.2, 2.15, 2.0) : (vLightCarZ < -0.45 ? uRearGlow : vec3(0.0));
                    totalEmissiveRadiance *= sGlow;`,
                  );
              };
              splitMat.customProgramCacheKey = () => 'bmw_showroom_lighta_v2';
              if (Array.isArray(mesh.material)) {
                mesh.material[idx] = splitMat;
              } else {
                mesh.material = splitMat;
              }
            }
          } else if (matName === 'glassred' || matName.includes('emiss_g')) {
            std.emissive.setHex(0xff1e1e);
            std.emissiveIntensity = 1.5;
            showroomBrakeMats.push(std);
          }
        }
      });

      // Crisp showroom overhead & fill lights mounted on camera-facing (-X local) side of wrapper
      const showroomSpot = new THREE.SpotLight(0xfff8ee, 5.2, 32, Math.PI * 0.34, 0.45, 1.15);
      showroomSpot.position.set(-2.2, 5.8, -0.4);
      showroomSpot.target.position.set(0, 0.7, 0);
      wrapper.add(showroomSpot);
      wrapper.add(showroomSpot.target);

      const showroomFill = new THREE.PointLight(0xbad7ff, 2.5, 22);
      showroomFill.position.set(-3.6, 2.3, -1.6);
      wrapper.add(showroomFill);

      const bay = SAVED_GARAGE_CONFIG.bayEntry;
      const p0x = bay.x - 22.8;
      const p0z = bay.z - 5.2;
      const p1x = bay.x - 14.5;
      const p1z = bay.z - 1.9;
      const p2x = bay.x - 6.8;
      const p2z = bay.z;
      const p3x = bay.x;
      const p3z = bay.z;

      const _qDelta = new THREE.Quaternion();
      const _axisX = new THREE.Vector3(1, 0, 0);
      const _axisY = new THREE.Vector3(0, 1, 0);
      const _eulerPitch = new THREE.Euler(0, 0, 0, 'YXZ');

      const applyArrivalPose = (
        u: number,
        _speedMs: number,
        rollAngle: number,
        steerRad: number,
        brakePitch: number,
        braking: boolean,
        _parked: boolean,
      ) => {
        const inv = 1 - u;
        const px =
          inv * inv * inv * p0x +
          3 * inv * inv * u * p1x +
          3 * inv * u * u * p2x +
          u * u * u * p3x;
        const pz =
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
        const yaw = u >= 0.999 ? -Math.PI * 0.5 : Math.atan2(-tx, -tz);

        wrapper.position.set(px, bay.y, pz);
        wrapper.rotation.set(0, yaw, 0);

        for (const w of wheelUnits) {
          if (w.front && w.steer && w.baseSteerQ) {
            _qDelta.setFromAxisAngle(_axisY, -steerRad);
            w.steer.quaternion.copy(w.baseSteerQ).multiply(_qDelta);
          }
          if (w.spin && w.baseSpinQ) {
            const rollDir = w.right ? -1 : 1;
            _qDelta.setFromAxisAngle(_axisX, rollAngle * rollDir);
            w.spin.quaternion.copy(w.baseSpinQ).multiply(_qDelta);
          }
        }
        if (bodyBone && bodyBaseQ) {
          _eulerPitch.set(-brakePitch, 0, 0, 'YXZ');
          _qDelta.setFromEuler(_eulerPitch);
          bodyBone.quaternion.copy(bodyBaseQ).multiply(_qDelta);
        }
        if (braking) {
          showroomRearGlowUniform.value.setRGB(4.4, 0.16, 0.16);
          for (const bm of showroomBrakeMats) bm.emissiveIntensity = 4.6;
        } else {
          showroomRearGlowUniform.value.setRGB(1.5, 0.12, 0.12);
          for (const bm of showroomBrakeMats) bm.emissiveIntensity = 1.5;
        }
      };

      const startYaw = Math.atan2(-(p1x - p0x), -(p1z - p0z));
      this.showroomArrival = {
        active: false,
        elapsed: 0,
        duration: 2.9,
        lastX: p0x,
        lastZ: p0z,
        lastYaw: startYaw,
        wheelRollAngle: 0,
        steerRad: 0,
        applyPose: applyArrivalPose,
      };

      if (this.pendingShowroomArrival) {
        applyArrivalPose(0, 0, 0, 0, 0, false, false);
      } else {
        applyArrivalPose(1, 0, 0, 0, 0, false, true);
      }
      wrapper.updateMatrixWorld(true);
      updateShowroomSkeletons();

      this.scene.add(wrapper);
      this.showroomGroup = wrapper;
      this.maybeBeginShowroomArrival();

      if (this.isLoaded && !this.isSoftwareGl) {
        void this.compileSceneSafe();
      }
    } catch (err) {
      console.error('[OpenWorldEngine] Failed to load showroom car:', err);
    }
  }

  public setOverlayVisible(visible: boolean): void {
    this.overlayVisible = visible;
    if (!visible) {
      this.syncViewportDimensions(this.garageLocked);
      this.clock.getDelta();
      this.maybeBeginShowroomArrival();
    }
  }

  public canCaptureLivePreview(zoneId?: WorldZoneId): boolean {
    if (this.disposed || this.isContextLost || !this.isLoaded) {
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
    if (this.disposed || this.isContextLost) return null;
    if (!allowDuringBoot && !this.isLoaded) return null;

    const w = 220;
    const h = 308;
    if (!this.previewRT) {
      this.previewRT = new THREE.WebGLRenderTarget(w, h, {
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: true,
      });
      this.previewCam = new THREE.PerspectiveCamera(56, w / h, 0.5, 16000);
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

      if (this.cities) {
        this.atmosphere.update(this.timeOfDay, this.weather, 0, cam.position, {
          towerMaterial: this.cities.towerMaterial,
          streetLampGlowMaterial: this.cities.streetLampGlowMaterial,
          stationGlowMaterial: this.cities.stationGlowMaterial,
          windowGlowMaterial: this.cities.windowGlowMaterial,
          raceFloodMaterials: this.roads.raceFloodMaterials,
        });
      }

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
        if (this.cities) {
          this.atmosphere.update(this.timeOfDay, this.weather, 0, this.camera.position, {
            towerMaterial: this.cities.towerMaterial,
            streetLampGlowMaterial: this.cities.streetLampGlowMaterial,
            stationGlowMaterial: this.cities.stationGlowMaterial,
            windowGlowMaterial: this.cities.windowGlowMaterial,
            raceFloodMaterials: this.roads.raceFloodMaterials,
          });
        }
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

  private async prewarmBootSpawnPreviews(): Promise<void> {
    if (this.disposed || this.isContextLost) return;
    const prevAutoUpdate = this.renderer.shadowMap.autoUpdate;
    this.renderer.shadowMap.autoUpdate = false;
    try {
      for (let i = 0; i < SPAWN_LOCATIONS.length; i++) {
        if (this.disposed || this.isContextLost) break;
        const loc = SPAWN_LOCATIONS[i];
        if (getStoredStreetPreview(loc.id)) continue;
        const snap = this.captureStreetPreview(
          { x: loc.previewCam.x, y: loc.previewCam.y, z: loc.previewCam.z },
          { x: loc.previewCam.tx, y: loc.previewCam.ty, z: loc.previewCam.tz },
          loc.previewCam.zoneId,
          true,
        );
        if (snap) {
          setStoredStreetPreview(loc.id, snap);
        }
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      }
    } finally {
      this.renderer.shadowMap.autoUpdate = prevAutoUpdate;
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private async compileSceneSafe(): Promise<void> {
    if (this.isSoftwareGl) return;
    await Promise.race([
      this.renderer.compileAsync(this.scene, this.camera).catch(() => {
        this.renderer.compile(this.scene, this.camera);
      }),
      new Promise<void>((resolve) => window.setTimeout(resolve, 2000)),
    ]);
  }

  private async initAsyncAssets(): Promise<void> {
    try {
      let stateRatio = 0;
      let actorsRatio = 0;
      let districtByteRatio = 0;
      const updateCombinedProgress = () => {
        if (this.disposed || this.isLoaded) return;
        const pct = Math.min(
          96,
          2 + Math.round(stateRatio * 20 + actorsRatio * 18 + districtByteRatio * 56),
        );
        if (pct > this.loadProgress) {
          this.loadProgress = pct;
          this.emitStats(true);
        }
      };

      // 1. Stream all user Supabase district GLBs (with cpm_garage prioritized first)
      this.customDistricts = streamCustomDistricts({
        initialFocusX: this.controls.target.x,
        initialFocusZ: this.controls.target.z,
        maxAnisotropy: this.maxAnisotropy,
        isSoftwareGl: this.isSoftwareGl,
        textures: this.textures,
        onDistrictReady: () => {},
        onProgress: (loadedCount) => {
          if (this.disposed) return;
          this.districtsLoaded = loadedCount;
          this.emitStats(true);
        },
        onByteProgress: (loadedBytes, totalBytes) => {
          if (this.disposed) return;
          districtByteRatio = Math.min(1, loadedBytes / Math.max(totalBytes, 1));
          updateCombinedProgress();
        },
        onConnectionStateChange: () => {},
        onDistrictError: () => {},
      });
      this.scene.add(this.customDistricts.root);

      this.cities = buildCitiesAndStation(
        this.textures,
        this.isSoftwareGl,
        this.maxAnisotropy,
      );
      this.scene.add(this.cities.root);

      // 2. Load real Open-World state geometry (Davis OSM city + real-time OpenGeoWorld cities)
      const statePromise = createOpenWorldState({
        maxAnisotropy: this.maxAnisotropy,
        isIOS: this.isIOS,
        isMobile: this.isMobile,
        isSoftwareGl: this.isSoftwareGl,
        onMapDataUpdated: () => {
          if (this.disposed) return;
          this.mapRevision += 1;
          this.emitStats(true);
        },
      }).then((state) => {
        stateRatio = 1;
        updateCombinedProgress();
        return state;
      });

      const [openState] = await Promise.all([statePromise, this.customDistricts.waitUntilReady]);
      if (this.disposed) {
        openState.dispose();
        return;
      }

      this.openWorldState = openState;
      const roadsProvider = this.roads;
      const citiesProvider = this.cities;
      openState.setExtraTerrainProvider({
        groundAt: (x, z) => {
          const roadH = roadsProvider.groundAt(x, z);
          if (roadH !== null) return roadH;
          return citiesProvider.groundAt(x, z);
        },
        resolveCircle: (x, z, r) => {
          const [rx, rz] = roadsProvider.resolveCircle(x, z, r);
          return citiesProvider.resolveCircle(rx, rz, r);
        },
      });
      this.scene.add(openState.root);

      // 3. Load player drivable vehicle & mount garage showroom car BEFORE reaching 100%
      const selected = getSelectedVehicleSpec();
      const [actors] = await Promise.all([
        createOpenWorldActors({
          worldState: openState,
          maxAnisotropy: this.maxAnisotropy,
          isIOS: this.isIOS,
          isMobile: this.isMobile,
          isSoftwareGl: this.isSoftwareGl,
          domElement: this.renderer.domElement,
        }),
        this.garageLocked && selected?.modelUrl
          ? this.previewShowroomCar(selected.modelUrl)
          : Promise.resolve(),
      ]);
      if (this.disposed) {
        actors.dispose();
        return;
      }

      this.openWorldActors = actors;
      await actors.whenVehicleReady();
      if (this.disposed) return;

      this.scene.add(actors.root);
      this.peopleCount = actors.peopleCount;
      actorsRatio = 1;
      this.loadProgress = 97;
      this.emitStats(true);

      this.atmosphere.update(
        this.timeOfDay,
        this.weather,
        0.016,
        this.camera.position,
        {
          towerMaterial: this.cities.towerMaterial,
          streetLampGlowMaterial: this.cities.streetLampGlowMaterial,
          stationGlowMaterial: this.cities.stationGlowMaterial,
          windowGlowMaterial: this.cities.windowGlowMaterial,
          raceFloodMaterials: this.roads.raceFloodMaterials,
        },
      );

      // Compile all Garage + Car + Open World shaders while behind LoadingScreen
      await this.compileSceneSafe();
      if (this.disposed) return;

      this.loadProgress = 99;
      this.emitStats(true);

      if (!this.isPageHidden && !this.isContextLost) {
        await this.prewarmBootSpawnPreviews();
        if (this.disposed) return;
        // Render 2 full warmed frames so GPU buffers & car shadow maps are hot before reveal
        this.controls.update();
        this.renderer.render(this.scene, this.camera);
        this.renderer.render(this.scene, this.camera);
      }

      this.connectionPaused = false;
      this.loadProgress = 100;
      this.isLoaded = true;
      this.emitStats(true);
    } catch (err) {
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
      yaw = Math.atan2(dx, -dz);
    } else {
      _forwardXZ.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
      yaw = Math.atan2(_forwardXZ.x, -_forwardXZ.z);
    }
    out.x = this.controls.target.x;
    out.z = this.controls.target.z;
    out.camX = this.camera.position.x;
    out.camZ = this.camera.position.z;
    out.yaw = yaw;
    return out;
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    window.visualViewport?.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('pagehide', this.handlePageHide);
    window.addEventListener('pageshow', this.handlePageShow);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    window.addEventListener('pointerdown', this.unlockAudioOnGesture, { passive: true });
    window.addEventListener('keydown', this.unlockAudioOnGesture, { passive: true });
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.unlockAudioOnGesture);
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
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(this.container.clientHeight || window.innerHeight, 1);
    const nextAspect = w / h;
    const prevAspect = this.lastResizeAspect || this.camera.aspect || nextAspect;
    const majorAspectShift = shouldReapplyGarageFraming(prevAspect, nextAspect);

    this.camera.aspect = nextAspect;
    this.camera.fov = this.computeTargetFov(nextAspect);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.lastResizeAspect = nextAspect;

    if (
      this.garageLocked &&
      !this.isUserInteracting &&
      (majorAspectShift || forceGarageSnap)
    ) {
      this.applyGarageViewForCurrentAspect(this.garageViewIdx, true);
    } else if (
      !this.garageLocked &&
      !this.freeCam &&
      this.openWorldActors &&
      majorAspectShift
    ) {
      this.openWorldActors.resetDriveCamera(this.camera);
    }
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    this.syncViewportDimensions(false);
    if (this.resizeRafId) {
      cancelAnimationFrame(this.resizeRafId);
    }
    for (const tid of this.resizeTimerIds) {
      window.clearTimeout(tid);
    }
    this.resizeTimerIds.length = 0;

    this.resizeRafId = requestAnimationFrame(() => {
      this.resizeRafId = 0;
      this.syncViewportDimensions(false);
    });
    for (const delay of [140, 320]) {
      const tid = window.setTimeout(() => {
        this.syncViewportDimensions(false);
      }, delay);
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

  private handleContextRestored = (): void => {
    this.isContextLost = false;
    this.listeners.onContextLost(false);
    if (!this.disposed && !this.isPageHidden && !this.frameId) {
      this.clock.getDelta();
      this.startLoop();
    }
  };

  public flyToZone(zoneId: WorldZoneId): void {
    this.unlockAudioOnGesture();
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
      this.customDistricts?.prioritizeZone(zoneId);
      this.customDistricts?.updateStreaming(safeX, safeZ);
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
      this.emitStats(true);
    }
  }

  public flyToCoordinates(x: number, z: number, heightOffset = 38, distOffset = 68): void {
    this.unlockAudioOnGesture();
    if (!this.garageLocked && !this.freeCam && this.openWorldActors) {
      this.openWorldState?.update(0.016, this.clock.getElapsedTime(), x, z);
      this.openWorldActors.teleportPlayer(x, z);
      this.openWorldActors.resetDriveCamera(this.camera);
      this.customDistricts?.updateStreaming(x, z);
      this.currentArea = this.openWorldState?.describeLocation(x, z) ?? describeCameraContext(x, z);
      this.emitStats(true);
      return;
    }

    const groundY = Math.max(
      0,
      this.openWorldState?.groundAt(x, z) ?? terrainHeightAt(x, z),
    );
    _camFlyTarget.set(x, groundY + 4, z);
    _camFlyPos.set(x - distOffset * 0.55, groundY + heightOffset, z + distOffset * 0.85);
    this.isFlying = true;
    this.customDistricts?.updateStreaming(x, z);
    this.currentArea = this.openWorldState?.describeLocation(x, z) ?? describeCameraContext(x, z);
    this.emitStats(true);
  }

  public async travelToOpenGeoWorldCity(city: OpenGeoWorldCityEntry): Promise<{
    x: number;
    z: number;
    cityName: string;
  } | null> {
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
      this.mapRevision += 1;
      this.emitStats(true);
      return { x: sector.spawnX, z: sector.spawnZ, cityName: sector.cityName };
    } catch {
      this.currentArea = prevArea;
      this.emitStats(true);
      return null;
    }
  }

  public setTimeMode(_mode: TimeMode): void {
    this.unlockAudioOnGesture();
    this.timeMode = 'day';
    this.timeOfDay = 12.5;
    this.emitStats(true);
  }

  public setTimeOfDay(_hours: number): void {
    this.timeMode = 'day';
    this.timeOfDay = 12.5;
    this.emitStats(true);
  }

  public setWeather(_mode: WeatherMode): void {
    this.unlockAudioOnGesture();
    this.weather = 'clear';
    this.emitStats(true);
  }

  public toggleVoices(): void {
    this.voicesDesired = false;
    this.voices.setEnabled(false);
    this.emitStats(true);
  }

  private stepSimulation(dt: number, elapsed: number, arrivalDt = dt): void {
    if (this.timeMode === 'auto') {
      this.timeOfDay = (this.timeOfDay + dt * 0.25) % 24;
    }

    const mode: 'garage' | 'play' | 'freecam' = this.garageLocked
      ? 'garage'
      : this.freeCam
        ? 'freecam'
        : 'play';

    this.roads.updateWater(elapsed);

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

    if (mode === 'garage' && this.showroomArrival?.active) {
      this.stepShowroomArrival(arrivalDt);
    }

    this.openWorldState?.update(dt, elapsed, focusX, focusZ, mode === 'garage');
    this.openWorldActors?.update(
      dt,
      elapsed,
      mode,
      this.camera,
      this.keys,
      this.touchControl,
      Boolean(this.showroomGroup),
    );

    if (elapsed - this.lastEnvCheck > 0.35) {
      this.lastEnvCheck = elapsed;
      if (mode !== 'garage') {
        this.customDistricts?.updateStreaming(focusX, focusZ);
      }
      this.voices.updateEnvironment(focusX, focusZ, this.weather);
      const nextArea =
        this.openWorldState?.describeLocation(focusX, focusZ) ??
        describeCameraContext(focusX, focusZ);
      if (nextArea !== this.currentArea) {
        this.currentArea = nextArea;
      }
      if (mode === 'play') {
        this.emitStats(false);
      }
    }

    if (this.cities) {
      this.cities.updateDynamic(dt, elapsed, this.camera.position.x, this.camera.position.z);
      this.atmosphere.update(
        this.timeOfDay,
        this.weather,
        dt,
        this.camera.position,
        {
          towerMaterial: this.cities.towerMaterial,
          streetLampGlowMaterial: this.cities.streetLampGlowMaterial,
          stationGlowMaterial: this.cities.stationGlowMaterial,
          windowGlowMaterial: this.cities.windowGlowMaterial,
          raceFloodMaterials: this.roads.raceFloodMaterials,
        },
      );
    }

    this.customDistricts?.updateAnimations(dt);

    if (this.isLoaded && this.customDistricts) {
      const cx = this.camera.position.x;
      const cz = this.camera.position.z;
      const children = this.customDistricts.root.children;
      const maxLodDistSq = (this.isIOS ? 12000 : 18500) ** 2;
      const maxFullDistSq = (this.isIOS ? 1350 : this.isMobile ? 1950 : 2800) ** 2;
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (child.name.startsWith('lod_')) {
          if (child.userData.hiddenByFullGlb) {
            child.visible = false;
          } else {
            const dx = child.position.x - cx;
            const dz = child.position.z - cz;
            child.visible = dx * dx + dz * dz <= maxLodDistSq;
          }
        } else if (child.name.startsWith('district_')) {
          const dx = child.position.x - cx;
          const dz = child.position.z - cz;
          child.visible = dx * dx + dz * dz <= maxFullDistSq;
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

      const groundY = Math.max(
        0,
        this.openWorldState?.groundAt(this.camera.position.x, this.camera.position.z) ??
          terrainHeightAt(this.camera.position.x, this.camera.position.z),
      );
      const minCamClearance = this.garageLocked ? 0.9 : 1.6;
      if (this.camera.position.y < groundY + minCamClearance) {
        this.camera.position.y = groundY + minCamClearance;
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
    if (this.disposed || this.isPageHidden || this.isContextLost) return;

    const tick = () => {
      this.frameId = 0;
      if (this.disposed || this.isPageHidden || this.isContextLost) return;
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const elapsed = this.clock.getElapsedTime();

      if (!this.overlayVisible) {
        this.stepSimulation(dt, elapsed, Math.min(rawDt, 0.38));
        this.renderer.render(this.scene, this.camera);
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      if (!this.overlayVisible) {
        this.renderer.render(this.scene, this.camera);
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
      vehicleLabel: pStatus?.vehicleLabel ?? 'BMW M2 CS (2026)',
      vehicleHealth: pStatus?.vehicleHealth ?? 100,
      engineState: pStatus?.engineState ?? 'off',
      capabilities: pStatus?.capabilities ?? DEFAULT_DRIVE_CAPABILITIES,
      speedKmh: pStatus?.speedKmh ?? 0,
      rpm: pStatus?.rpm ?? 0,
      gearLabel: pStatus?.gearLabel ?? 'P',
      wheelSteerRad: pStatus?.wheelSteerRad ?? 0,
      freeCam: this.freeCam,
      mapRevision: this.mapRevision,
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.stopLoop();
    if (this.resizeRafId) {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = 0;
    }
    for (const tid of this.resizeTimerIds) {
      window.clearTimeout(tid);
    }
    this.resizeTimerIds.length = 0;

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pagehide', this.handlePageHide);
    window.removeEventListener('pageshow', this.handlePageShow);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    window.removeEventListener('pointerdown', this.unlockAudioOnGesture);
    window.removeEventListener('keydown', this.unlockAudioOnGesture);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.unlockAudioOnGesture);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.clearShowroomCar();

    this.voices.dispose();
    this.controls.dispose();
    this.atmosphere.dispose();
    this.roads.dispose();
    this.cities?.dispose();
    this.openWorldActors?.dispose();
    this.openWorldState?.dispose();
    this.customDistricts?.dispose();
    this.textures.dispose();
    this.envRT?.dispose();
    this.previewRT?.dispose();
    this.previewRT = null;
    this.previewPixels = null;
    this.previewCanvas = null;
    this.scene.environment = null;

    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
