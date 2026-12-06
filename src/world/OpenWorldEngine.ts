import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AmbientVoicesEngine, type VoiceCaption } from './ambientVoices';
import { buildAtmosphere, type AtmosphereHandle, type WeatherMode } from './buildAtmosphere';
import {
  buildCitiesAndStation,
  type CitiesAndNatureHandle,
} from './buildCitiesAndStation';
import { buildCrowdSystem, type CrowdSystemHandle } from './buildCrowdSystem';
import {
  buildRoadAndTerrain,
  type RoadAndTerrainHandle,
} from './buildRoadAndTerrain';
import {
  streamCustomDistricts,
  type CustomDistrictsHandle,
} from './customDistrictAssets';
import { loadWorldAssets, type WorldAssetBundle } from './glbAssetPool';
import {
  loadLondonSkyscrapers,
  type LondonSkyscrapersHandle,
} from './londonSkyscrapers';
import { createWorldTextures, type WorldTextureSet } from './proceduralTextures';
import {
  loadSeattleCircuit,
  type SeattleCircuitHandle,
  type WorldCollisionSystem,
} from './seattleCircuit';
import {
  CAMERA_PRESETS,
  CUSTOM_DISTRICTS,
  describeCameraContext,
  SEATTLE_CIRCUIT_BOUNDS,
  terrainHeightAt,
  type WorldZoneId,
} from './worldLayout';

export type TimeMode = 'auto' | 'golden' | 'day' | 'sunset' | 'night';

export interface WorldStats {
  loaded: boolean;
  loadProgress: number;
  circuitLoaded: boolean;
  skyscrapersLoaded: boolean;
  districtsLoaded: number;
  districtsTotal: number;
  peopleCount: number;
  customModelCount: number;
  timeOfDay: number;
  timeMode: TimeMode;
  weather: WeatherMode;
  voicesEnabled: boolean;
  voicesDesired: boolean;
  caption: VoiceCaption | null;
  currentArea: string;
  activeZone: WorldZoneId;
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
  private assets: WorldAssetBundle | null = null;
  private cities: CitiesAndNatureHandle | null = null;
  private crowd: CrowdSystemHandle | null = null;
  private seattle: SeattleCircuitHandle | null = null;
  private london: LondonSkyscrapersHandle | null = null;
  private customDistricts: CustomDistrictsHandle | null = null;

  private timeMode: TimeMode = 'golden';
  private timeOfDay = 16.85;
  private weather: WeatherMode = 'clear';
  private activeZone: WorldZoneId = 'vespucci';
  private currentArea = 'Vespucci Coast';
  private peopleCount = 0;
  private customModelsGroup = new THREE.Group();
  private customModelCount = 0;
  private loadProgress = 5;
  private isLoaded = false;
  private circuitLoaded = false;
  private skyscrapersLoaded = false;
  private districtsLoaded = 0;
  private overlayVisible = true;

  // Voices start desired=true and unlock cleanly on user's first hand swipe/tap
  private voicesDesired = true;
  private voicesUnlocked = false;
  private caption: VoiceCaption | null = null;

  private isFlying = false;
  private isUserInteracting = false;
  private keys: Record<string, boolean> = {};

  private clock = new THREE.Clock();
  private frameId = 0;
  private lastUiEmit = 0;
  private lastEnvCheck = 0;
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

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.16;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.maxAnisotropy = maxAnisotropy;

    this.scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04,
    ).texture;
    pmremGenerator.dispose();

    // Near=1.0, Far=6500 covers the 5.6km San Andreas island + Pacific Ocean horizon cleanly
    this.camera = new THREE.PerspectiveCamera(55, width / height, 1.0, 6500);
    const startPreset = CAMERA_PRESETS[0];
    this.camera.position.copy(startPreset.position);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(startPreset.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.075;
    this.controls.rotateSpeed = 0.85;
    this.controls.panSpeed = 1.1;
    this.controls.zoomSpeed = 1.15;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 950;
    this.controls.maxPolarAngle = Math.PI * 0.488;
    this.controls.screenSpacePanning = false;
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
    this.roads = buildRoadAndTerrain(this.textures, this.isSoftwareGl);
    this.scene.add(this.roads.root);
    this.scene.add(this.customModelsGroup);

    this.bindEvents();
    this.emitStats(true);
    this.initAsyncAssets();
    this.startLoop();
  }

  public unlockAudioOnGesture = (): void => {
    if (this.voicesUnlocked) return;
    this.voicesUnlocked = true;
    if (this.voicesDesired) {
      this.voices.setEnabled(true);
      this.emitStats(true);
    }
  };

  public setOverlayVisible(visible: boolean): void {
    this.overlayVisible = visible;
    if (!visible) {
      this.clock.getDelta();
    }
  }

  private async compileSceneSafe(): Promise<void> {
    if (this.isSoftwareGl) return;
    await Promise.race([
      this.renderer.compileAsync(this.scene, this.camera).catch(() => {
        this.renderer.compile(this.scene, this.camera);
      }),
      new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
    ]);
  }

  private async initAsyncAssets(): Promise<void> {
    try {
      // Begin downloading & merging all 7 Supabase district GLBs immediately at app open
      this.customDistricts = streamCustomDistricts({
        maxAnisotropy: this.maxAnisotropy,
        isSoftwareGl: this.isSoftwareGl,
        onDistrictReady: () => {
          if (this.disposed) return;
          void this.compileSceneSafe();
        },
        onProgress: (loadedCount) => {
          if (this.disposed) return;
          this.districtsLoaded = loadedCount;
          this.emitStats(true);
        },
      });
      this.scene.add(this.customDistricts.root);

      // 1. Load fast local world GLBs first with real-time per-asset progress (5% -> 90%)
      const assets = await loadWorldAssets((completed, total) => {
        if (this.disposed) return;
        this.loadProgress = 6 + Math.round((completed / total) * 84);
        this.emitStats(true);
      });
      if (this.disposed) {
        assets.dispose();
        return;
      }

      this.assets = assets;
      this.loadProgress = 93;
      this.emitStats(true);

      this.cities = buildCitiesAndStation(assets, this.textures, this.isSoftwareGl);
      this.scene.add(this.cities.root);

      this.crowd = buildCrowdSystem(assets, this.isSoftwareGl);
      this.scene.add(this.crowd.root);

      this.peopleCount = this.crowd.totalPeopleCount;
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
          onAtmosphereUpdate: this.seattle?.updateLighting,
        },
      );

      await this.compileSceneSafe();

      if (this.disposed) return;
      // Pre-warm GPU textures & buffers with 1 hidden frame so open-world entry starts at 60fps
      this.renderer.render(this.scene, this.camera);

      this.loadProgress = 100;
      this.isLoaded = true;
      this.emitStats(true);

      // 2. Stream large remote Seattle Circuit & London Skyscrapers cleanly without blocking world entry or causing lag
      const seattlePromise = loadSeattleCircuit(this.maxAnisotropy, this.isSoftwareGl)
        .then(async (circuit) => {
          if (this.disposed) {
            circuit.dispose();
            return;
          }
          this.seattle = circuit;
          this.scene.add(circuit.root);
          await this.compileSceneSafe();
          if (this.disposed) return;
          this.circuitLoaded = true;
          this.emitStats(true);
        })
        .catch((err) => {
          if (this.disposed) return;
          const msg =
            err instanceof Error
              ? `Seattle Circuit failed to load: ${err.message}`
              : 'Seattle Circuit GLB failed to load.';
          this.listeners.onError(msg);
        });

      const londonPromise = loadLondonSkyscrapers(this.maxAnisotropy, this.isSoftwareGl)
        .then(async (skyscrapers) => {
          if (this.disposed) {
            skyscrapers.dispose();
            return;
          }
          this.london = skyscrapers;
          this.scene.add(skyscrapers.root);
          await this.compileSceneSafe();
          if (this.disposed) return;
          this.skyscrapersLoaded = true;
          this.emitStats(true);
        })
        .catch((err) => {
          if (this.disposed) return;
          const msg =
            err instanceof Error
              ? `London Skyscraper failed to load: ${err.message}`
              : 'London Skyscraper GLB failed to load.';
          this.listeners.onError(msg);
        });

      await Promise.all([seattlePromise, londonPromise]);
    } catch (err) {
      if (this.disposed) return;
      const msg =
        err instanceof Error ? err.message : 'Failed to load open-world GLB assets.';
      this.listeners.onError(msg);
    }
  }

  private combinedCollider: WorldCollisionSystem = {
    isReady: () =>
      Boolean(this.seattle?.collider.isReady() || this.london?.collider.isReady()),
    isInsideCircuit: (x: number, z: number, margin = 0) =>
      this.seattle
        ? this.seattle.collider.isInsideCircuit(x, z, margin)
        : x >= SEATTLE_CIRCUIT_BOUNDS.minX - margin &&
          x <= SEATTLE_CIRCUIT_BOUNDS.maxX + margin &&
          z >= SEATTLE_CIRCUIT_BOUNDS.minZ - margin &&
          z <= SEATTLE_CIRCUIT_BOUNDS.maxZ + margin,
    getCircuitBounds: () => SEATTLE_CIRCUIT_BOUNDS,
    sampleGroundHeight: (x: number, z: number, referenceY = 100) => {
      if (this.seattle && this.seattle.collider.isInsideCircuit(x, z, 18)) {
        return this.seattle.collider.sampleGroundHeight(x, z, referenceY);
      }
      if (this.london) {
        const londonGround = this.london.collider.sampleGroundHeight(x, z, referenceY);
        if (londonGround.hit) return londonGround;
      }
      return {
        hit: false,
        y: terrainHeightAt(x, z),
        normalY: 1,
        surface: 'terrain',
      };
    },
    resolveSphereCollision: (
      position: THREE.Vector3,
      radius: number,
      height = 1.6,
      velocity?: THREE.Vector3,
    ) => {
      const seattleRes = this.seattle?.collider.resolveSphereCollision(
        position,
        radius,
        height,
        velocity,
      );
      const londonRes = this.london?.collider.resolveSphereCollision(
        position,
        radius,
        height,
        velocity,
      );
      const ground = this.combinedCollider.sampleGroundHeight(
        position.x,
        position.z,
        position.y + 1.2,
      );
      return {
        collided: Boolean(seattleRes?.collided || londonRes?.collided),
        hitCount: (seattleRes?.hitCount ?? 0) + (londonRes?.hitCount ?? 0),
        groundY: ground.y,
        pushX: (seattleRes?.pushX ?? 0) + (londonRes?.pushX ?? 0),
        pushZ: (seattleRes?.pushZ ?? 0) + (londonRes?.pushZ ?? 0),
      };
    },
    raycastCircuit: (
      origin: THREE.Vector3,
      direction: THREE.Vector3,
      maxDistance = 300,
    ) => {
      const sHit = this.seattle?.collider.raycastCircuit(origin, direction, maxDistance) ?? null;
      const lHit = this.london?.collider.raycastCircuit(origin, direction, maxDistance) ?? null;
      if (!sHit) return lHit;
      if (!lHit) return sHit;
      return sHit.distance <= lHit.distance ? sHit : lHit;
    },
    getStats: () => {
      const s = this.seattle?.collider.getStats();
      const l = this.london?.collider.getStats();
      return {
        roadTriangles: (s?.roadTriangles ?? 0) + (l?.roadTriangles ?? 0),
        wallTriangles: (s?.wallTriangles ?? 0) + (l?.wallTriangles ?? 0),
        gridCells: (s?.gridCells ?? 0) + (l?.gridCells ?? 0),
      };
    },
  };

  public getCollisionSystem(): WorldCollisionSystem {
    return this.combinedCollider;
  }

  public getCameraPose(out: CameraPose): CameraPose {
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

  public getCircuitMapData(): {
    roadTris: Float32Array;
    wallTris: Float32Array;
    triStride: number;
  } | null {
    return this.seattle ? this.seattle.getMapTriangles() : null;
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.unlockAudioOnGesture);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5),
    );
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
    this.keys[e.code] = true;
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.listeners.onContextLost(true);
  };

  private handleContextRestored = (): void => {
    this.listeners.onContextLost(false);
  };

  public flyToZone(zoneId: WorldZoneId): void {
    this.unlockAudioOnGesture();
    const preset = CAMERA_PRESETS.find((p) => p.id === zoneId);
    if (!preset) return;
    this.activeZone = zoneId;
    _camFlyPos.copy(preset.position);
    _camFlyTarget.copy(preset.target);
    this.isFlying = true;
    if (zoneId === 'village') {
      this.weather = 'rainy';
    }
    this.emitStats(true);
  }

  public flyToCoordinates(x: number, z: number, heightOffset = 38, distOffset = 68): void {
    this.unlockAudioOnGesture();
    const groundY = Math.max(0, terrainHeightAt(x, z));
    _camFlyTarget.set(x, groundY + 4, z);
    _camFlyPos.set(x - distOffset * 0.55, groundY + heightOffset, z + distOffset * 0.85);
    this.isFlying = true;
    this.currentArea = describeCameraContext(x, z);
    this.emitStats(true);
  }

  public setTimeMode(mode: TimeMode): void {
    this.unlockAudioOnGesture();
    this.timeMode = mode;
    if (mode === 'golden') this.timeOfDay = 16.85;
    else if (mode === 'day') this.timeOfDay = 12.5;
    else if (mode === 'sunset') this.timeOfDay = 17.85;
    else if (mode === 'night') this.timeOfDay = 22.5;
    this.emitStats(true);
  }

  public setTimeOfDay(hours: number): void {
    this.timeMode = 'auto';
    this.timeOfDay = ((hours % 24) + 24) % 24;
    this.emitStats(true);
  }

  public setWeather(mode: WeatherMode): void {
    this.unlockAudioOnGesture();
    this.weather = mode;
    this.emitStats(true);
  }

  public toggleVoices(): void {
    this.voicesDesired = !this.voicesDesired;
    this.voicesUnlocked = true;
    this.voices.setEnabled(this.voicesDesired);
    this.emitStats(true);
  }

  public normalizeGithubGlbUrl(rawUrl: string): string {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      throw new Error('Paste a GitHub .glb or .gltf file URL first.');
    }
    if (trimmed.startsWith('/models/')) {
      return trimmed;
    }
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error('Enter a valid https:// GitHub or raw model URL.');
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Only http(s) URLs or local /models/ paths are supported.');
    }
    // Convert github.com/<owner>/<repo>/blob/<branch>/<path> -> raw.githubusercontent.com/<owner>/<repo>/<branch>/<path>
    if (parsed.hostname === 'github.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 5 && (parts[2] === 'blob' || parts[2] === 'raw')) {
        const owner = parts[0];
        const repo = parts[1];
        const branchAndPath = parts.slice(3).join('/');
        return `https://raw.githubusercontent.com/${owner}/${repo}/${branchAndPath}`;
      }
    }
    return parsed.toString();
  }

  public async importGithubGlbAtView(
    rawUrl: string,
    targetHeightMeters = 10,
  ): Promise<{ name: string; x: number; z: number }> {
    const resolvedUrl = this.normalizeGithubGlbUrl(rawUrl);
    const draco = new DRACOLoader();
    draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    loader.setCrossOrigin('anonymous');

    try {
      const gltf = await loader.loadAsync(resolvedUrl);
      if (this.disposed) {
        return { name: 'Disposed', x: 0, z: 0 };
      }
      const root = gltf.scene;
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = !this.isSoftwareGl;
          mesh.receiveShadow = true;
        }
      });

      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      const clampedHeight = Math.max(2, Math.min(70, targetHeightMeters));
      const scale = clampedHeight / Math.max(size.y, 0.05);
      root.scale.multiplyScalar(scale);
      root.updateMatrixWorld(true);

      const scaledBox = new THREE.Box3().setFromObject(root);
      const center = scaledBox.getCenter(new THREE.Vector3());
      const wrapper = new THREE.Group();
      root.position.x -= center.x;
      root.position.z -= center.z;
      root.position.y -= scaledBox.min.y;
      wrapper.add(root);

      const spawnX = this.controls.target.x;
      const spawnZ = this.controls.target.z;
      const groundY = Math.max(0.05, terrainHeightAt(spawnX, spawnZ));
      wrapper.position.set(spawnX, groundY, spawnZ);

      const faceYaw = Math.atan2(
        this.camera.position.x - spawnX,
        this.camera.position.z - spawnZ,
      );
      wrapper.rotation.y = faceYaw;

      this.customModelsGroup.add(wrapper);
      this.customModelCount += 1;
      await this.compileSceneSafe();
      this.emitStats(true);

      const fileName =
        resolvedUrl.split('/').pop()?.split('?')[0] || 'Custom Model';
      return { name: fileName, x: Math.round(spawnX), z: Math.round(spawnZ) };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load GLB.';
      throw new Error(
        `Could not load GLB (${msg}). Make sure it points directly to a public .glb file.`,
      );
    } finally {
      draco.dispose();
    }
  }

  public clearCustomModels(): void {
    const disposeObject = (obj: THREE.Object3D) => {
      obj.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => {
            if (!mat) return;
            const std = mat as THREE.MeshStandardMaterial;
            std.map?.dispose();
            std.normalMap?.dispose();
            std.roughnessMap?.dispose();
            mat.dispose();
          });
        }
      });
    };
    while (this.customModelsGroup.children.length > 0) {
      const child = this.customModelsGroup.children[0];
      this.customModelsGroup.remove(child);
      disposeObject(child);
    }
    this.customModelCount = 0;
    this.emitStats(true);
  }

  private stepSimulation(dt: number, elapsed: number): void {
    if (this.timeMode === 'auto') {
      this.timeOfDay = (this.timeOfDay + dt * 0.25) % 24;
    }

    this.roads.updateWater(elapsed);
    if (elapsed - this.lastEnvCheck > 0.45) {
      this.lastEnvCheck = elapsed;
      this.voices.updateEnvironment(
        this.controls.target.x,
        this.controls.target.z,
        this.weather,
      );
      const nextArea = describeCameraContext(
        this.controls.target.x,
        this.controls.target.z,
      );
      if (nextArea !== this.currentArea) {
        this.currentArea = nextArea;
        if (this.isUserInteracting) {
          this.emitStats(false);
        }
      }
    }

    if (this.cities) {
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
          onAtmosphereUpdate: this.seattle?.updateLighting,
        },
      );
    }

    if (this.crowd) {
      this.crowd.update(dt, elapsed, this.camera.position.x, this.camera.position.z);
    }

    const flySpeed = 58 * dt;
    let moved = false;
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

    if (this.seattle || this.london) {
      const ground = this.combinedCollider.sampleGroundHeight(
        this.camera.position.x,
        this.camera.position.z,
        this.camera.position.y + 1.5,
      );
      if (this.camera.position.y < ground.y + 1.6) {
        this.camera.position.y = ground.y + 1.6;
      }
    }

    if (!this.isUserInteracting && elapsed - this.lastUiEmit > 0.85) {
      this.lastUiEmit = elapsed;
      this.emitStats(false);
    }
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const dt = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.getElapsedTime();

      if (!this.overlayVisible) {
        this.stepSimulation(dt, elapsed);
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
    this.listeners.onStatsChange({
      loaded: this.isLoaded,
      loadProgress: this.loadProgress,
      circuitLoaded: this.circuitLoaded,
      skyscrapersLoaded: this.skyscrapersLoaded,
      districtsLoaded: this.districtsLoaded,
      districtsTotal: CUSTOM_DISTRICTS.length,
      peopleCount: this.peopleCount,
      customModelCount: this.customModelCount,
      timeOfDay: this.timeOfDay,
      timeMode: this.timeMode,
      weather: this.weather,
      voicesEnabled: this.voices.isEnabled(),
      voicesDesired: this.voicesDesired,
      caption: this.caption,
      currentArea: this.currentArea,
      activeZone: this.activeZone,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.unlockAudioOnGesture);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.clearCustomModels();
    this.voices.dispose();
    this.controls.dispose();
    this.atmosphere.dispose();
    this.roads.dispose();
    this.cities?.dispose();
    this.crowd?.dispose();
    this.seattle?.dispose();
    this.london?.dispose();
    this.customDistricts?.dispose();
    this.assets?.dispose();
    this.textures.dispose();

    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
