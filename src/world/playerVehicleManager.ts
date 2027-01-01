import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import {
  isUltraLowMemoryTvMode,
  TV_MAX_TEXTURE_COLOR_DIM,
  TV_MAX_TEXTURE_DATA_DIM,
} from './tvGraphicsProfile';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  DEFAULT_STIFFNESS,
  DEFAULT_TRAVEL_M,
  getFactorySuspensionDefaults,
  type EngineSwapId,
  type GarageVehicleSpec,
  type TyreCompound,
  type VehicleUpgradeConfig,
  type VehicleVinylLayer,
} from './garageVehicles';
import { fetchGlbWithProgress, getCachedGlb } from './glbCache';
import {
  discoverBuiltInBodyKitsFromNodeNames,
  resolveBodyKitNodeStates,
  type BuiltInBodyKitCatalog,
} from './bodyKitSwaps';
import { renderVinylAtlasCanvas } from './vinylDecalLibrary';
import {
  buildCustom3DWheelGroup,
  getCompoundTireTextures,
  getDefaultWheelIdForVehicle,
  getSharedTireSidewallTextGeometry,
  getWheelSpecById,
  renderTireSidewallTextCanvas,
  type Custom3DWheelHandle,
  type WheelSpec,
} from './wheelCatalog';
import { inspectModelCapabilities, type VehicleCapabilities } from './vehicleCapabilities';
import { computeWheelGroundShock } from './vehicleStability';
import {
  STEERING_WHEEL_BONE_REGEX,
  computeCabinSeatSpec,
  computeSteeringWheelSpinRad,
  inspectSteeringWheelRig,
  type CabinSeatSpec,
  type DriverDynamicsState,
  type SeatedDriverMount,
} from './driverAvatars';
import { createModularSeatedDriverMount } from './modularWorldDriver';
import { loadSavedModularConfig } from './modularCatalog';
import { loadModularBaseBundle } from './modularCharacterLoader';
import { mountModularCharacter, type ModularCharacterHandle } from './modularCharacterRig';
import { computeDoorHandleLocalPoint } from './knockableRoadProps';

export interface ExhaustPipeTip {
  x: number;
  y: number;
  zInner: number;
  zRim: number;
  radius: number;
}

export function clusterExhaustBins(
  points: Array<{ x: number; y: number; z: number }>,
  binSize = 0.014,
): ExhaustPipeTip[] {
  if (points.length < 10) return [];
  interface BinStat {
    b: number;
    count: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  }
  const buckets = new Map<number, BinStat>();
  let minBin = Infinity;
  let maxBin = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const b = Math.round(p.x / binSize);
    if (b < minBin) minBin = b;
    if (b > maxBin) maxBin = b;
    let stat = buckets.get(b);
    if (!stat) {
      stat = {
        b,
        count: 0,
        minX: Infinity,
        maxX: -Infinity,
        minY: Infinity,
        maxY: -Infinity,
        minZ: Infinity,
        maxZ: -Infinity,
      };
      buckets.set(b, stat);
    }
    stat.count++;
    if (p.x < stat.minX) stat.minX = p.x;
    if (p.x > stat.maxX) stat.maxX = p.x;
    if (p.y < stat.minY) stat.minY = p.y;
    if (p.y > stat.maxY) stat.maxY = p.y;
    if (p.z < stat.minZ) stat.minZ = p.z;
    if (p.z > stat.maxZ) stat.maxZ = p.z;
  }

  const tips: ExhaustPipeTip[] = [];
  const emitSlice = (slice: BinStat[], allowSplit = true) => {
    if (slice.length === 0) return;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let count = 0;
    let maxBinCount = 0;
    for (let i = 0; i < slice.length; i++) {
      const s = slice[i];
      if (s.minX < minX) minX = s.minX;
      if (s.maxX > maxX) maxX = s.maxX;
      if (s.minY < minY) minY = s.minY;
      if (s.maxY > maxY) maxY = s.maxY;
      if (s.minZ < minZ) minZ = s.minZ;
      if (s.maxZ > maxZ) maxZ = s.maxZ;
      count += s.count;
      if (s.count > maxBinCount) maxBinCount = s.count;
    }

    const w = maxX - minX;
    const h = maxY - minY;
    const depth = maxZ - minZ;

    // Split touching dual tailpipes (e.g., BMW quad M-tips: two pipes side-by-side forming a wide cluster with an interior saddle)
    if (allowSplit && slice.length >= 6 && w > 0.175 && w / Math.max(0.02, h) > 1.42) {
      let bestSplit = -1;
      let bestScore = Infinity;
      for (let i = 2; i <= slice.length - 3; i++) {
        const prev = slice[i - 1];
        const cur = slice[i];
        const next = slice[i + 1];
        // Penalize missing/narrow height saddle OR vertex density dip between twin pipes
        const gapFactor = (cur.b - prev.b > 1 || next.b - cur.b > 1) ? 0.55 : 1.0;
        const yRatio = (cur.maxY - cur.minY) / Math.max(0.02, h);
        const cRatio = cur.count / Math.max(1, maxBinCount);
        const score = (yRatio * 0.65 + cRatio * 0.35) * gapFactor;
        if (score < bestScore) {
          bestScore = score;
          bestSplit = i;
        }
      }
      if (bestSplit > 0 && bestScore < 0.66) {
        emitSlice(slice.slice(0, bestSplit), false);
        emitSlice(slice.slice(bestSplit + 1), false);
        return;
      }
    }

    const aspect = h / Math.max(0.01, w);
    if (
      count >= 10 &&
      w >= 0.05 &&
      w <= 0.30 &&
      h >= 0.036 &&
      h <= 0.24 &&
      depth >= 0.02 &&
      aspect >= 0.26 &&
      aspect <= 2.35
    ) {
      const radius = Math.min(0.082, Math.max(0.036, (w + h) * 0.25));
      tips.push({
        x: (minX + maxX) * 0.5,
        y: (minY + maxY) * 0.5,
        zInner: minZ + depth * 0.30,
        zRim: maxZ,
        radius,
      });
    }
  };

  let b = minBin;
  while (b <= maxBin) {
    if (!buckets.has(b)) {
      b++;
      continue;
    }
    const groupSlice: BinStat[] = [];
    let groupMinX = Infinity;
    let groupMaxX = -Infinity;
    while (b <= maxBin) {
      const stat = buckets.get(b);
      if (stat) {
        groupSlice.push(stat);
        if (stat.minX < groupMinX) groupMinX = stat.minX;
        if (stat.maxX > groupMaxX) groupMaxX = stat.maxX;
        b++;
      } else if (buckets.has(b + 1) && groupMaxX - groupMinX < 0.22) {
        b++;
      } else {
        break;
      }
    }
    emitSlice(groupSlice, true);
  }
  return tips;
}

export interface ExtraSpinTarget {
  obj: THREE.Object3D;
  baseQuat: THREE.Quaternion;
  localSpinAxis: THREE.Vector3;
}

export interface WheelRigUnit {
  label: 'fl' | 'fr' | 'rl' | 'rr';
  steerPivot: THREE.Object3D;
  spinPivot: THREE.Object3D;
  basePos: THREE.Vector3;
  radius: number;
  shockOffset: number;
  shockVel: number;
  isBoneRig?: boolean;
  isRightSide?: boolean;
  baseSteerQuat?: THREE.Quaternion;
  baseSpinQuat?: THREE.Quaternion;
  baseLocalPos?: THREE.Vector3;
  localUpPerMeter?: THREE.Vector3;
  localRightPerMeter?: THREE.Vector3;
  localUpAxis?: THREE.Vector3;
  localFwdAxis?: THREE.Vector3;
  localSpinAxis?: THREE.Vector3;
  extraSpinTargets?: ExtraSpinTarget[];
  halfWidth?: number;
  restBottomOffset?: number;
}

export interface ChassisDynamicsInput {
  steerRad: number;
  wheelRollAngle: number;
  rearWheelRollAngle?: number;
  chassisPitch: number;
  chassisRoll: number;
  chassisBounceY: number;
  idleVibration: number;
  shockOffsets: [number, number, number, number];
  wheelGrounded?: [boolean, boolean, boolean, boolean];
  airHeightM?: number;
  isFlipped?: boolean;
  isReversing?: boolean;
  lonAccel?: number;
  latAccel?: number;
  speedMs?: number;
  throttle?: number;
  isBraking?: boolean;
  rpm01?: number;
  gearLabel?: string;
  speedKmh?: number;
  leftSignal?: boolean;
  rightSignal?: boolean;
  handbrake?: boolean;
  lowBeam?: boolean;
  dt?: number;
}

export const VEHICLE_WORLD_SCALE = 1.78;

export interface PlayerVehicleInstance {
  spec: GarageVehicleSpec;
  capabilities: VehicleCapabilities;
  root: THREE.Group;
  chassisGroup: THREE.Group;
  wheels: {
    fl: WheelRigUnit | null;
    fr: WheelRigUnit | null;
    rl: WheelRigUnit | null;
    rr: WheelRigUnit | null;
  };
  wheelRadius: number;
  wheelbase: number;
  trackWidth: number;
  headlightLeft: THREE.SpotLight;
  headlightRight: THREE.SpotLight;
  headlightTargetL: THREE.Object3D;
  headlightTargetR: THREE.Object3D;
  setLights: (
    lowBeam: boolean,
    highBeam: boolean,
    braking: boolean,
    engineRunning?: boolean,
    reversing?: boolean,
    leftSignalBlink?: boolean,
    rightSignalBlink?: boolean,
  ) => void;
  setExhaustFx: (
    heat01: number,
    flame01: number,
    elapsed: number,
    flameScale?: number,
    allowVfx?: boolean,
    popSeq?: number,
    rpm01?: number,
    airflow01?: number,
  ) => void;
  setRenderOptions: (opts: {
    ambientOcclusion: boolean;
    showFineDetails: boolean;
    showHeadlightBeams: boolean;
    allowVfx: boolean;
  }) => void;
  setDoorsOpen: (open: boolean) => void;
  setDoorOpen?: (side: 'left' | 'right', open: boolean) => void;
  setHoodOpen: (open: boolean) => void;
  setBootOpen: (open: boolean) => void;
  setAeroWingDeployed?: (deployed: boolean) => void;
  setRoofOpen?: (open: boolean) => void;
  setFuelCapOpen?: (open: boolean) => void;
  getFuelPortWorld?: (
    outPos: THREE.Vector3,
    outNormal?: THREE.Vector3,
    towardWorld?: THREE.Vector3,
  ) => boolean;
  setDamageVisual: (damage01: number) => void;
  setDirtLevel?: (dirt01: number) => void;
  applyImpactDeformation: (localPoint: THREE.Vector3, localDir: THREE.Vector3, intensity01: number) => void;
  resetDeformation: () => void;
  applyTuningVisuals: (upgrade: VehicleUpgradeConfig) => void;
  applyDynamics: (input: ChassisDynamicsInput) => void;
  updateAnimation: (dt: number) => void;
  setDriverVisible?: (visible: boolean) => void;
  setPassengerVisible?: (visible: boolean) => void;
  isRhd?: boolean;
  getBodyBoundsLocal?: () => { min: THREE.Vector3; max: THREE.Vector3 } | null;
  getInteractionPointsLocal?: () => {
    driverDoor: THREE.Vector3;
    passengerDoor: THREE.Vector3;
    hood: THREE.Vector3;
    trunk: THREE.Vector3;
  };
  getSeatEyeLocal?: (seat: 'driver' | 'passenger') => {
    eye: THREE.Vector3;
    lookAt: THREE.Vector3;
  };
  getDoorHandleWorld?: (side: 'left' | 'right', out?: THREE.Vector3) => THREE.Vector3;
  getDoorOpenFrac?: (side: 'left' | 'right') => number;
  getAudioAnchorsWorld?: (
    outExhaust: THREE.Vector3,
    outEngine: THREE.Vector3,
    outCenter: THREE.Vector3,
    outExhaustDir: THREE.Vector3,
  ) => void;
  dispose: () => void;
}

const cachedGltfPromises = new Map<string, Promise<GLTF>>();
let sharedDraco: DRACOLoader | null = null;

function getLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  if (!sharedDraco) {
    sharedDraco = new DRACOLoader();
    sharedDraco.setDecoderPath('/draco/');
  }
  loader.setDRACOLoader(sharedDraco);
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

export const DODGE_HELLCAT_REMOTE_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/Dodge_Challenger_Hellcat_2015.glb';
export const DODGE_HELLCAT_LOCAL_URL = '/models/vehicles/dodge_challenger_hellcat_2015.glb';
export const BMW_M2_CS_REMOTE_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/2026_bmw_m2_cs.glb';
export const BMW_M2_CS_LOCAL_URL = '/models/vehicles/bmw_m2_cs.glb';
export const BMW_M2_COMPETITION_2018_REMOTE_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/BMW_M2_Competition_2018%20(1).glb';
export const BMW_M2_COMPETITION_2018_LOCAL_URL = '/models/vehicles/bmw_m2_competition_2018.glb';
export const HONDA_CIVIC_TYPE_R_REMOTE_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/honda_civic_type_r_animated.glb';
export const HONDA_CIVIC_TYPE_R_LOCAL_URL = '/models/vehicles/honda_civic_type_r.glb';

export function loadVehicleGltfCached(url: string): Promise<GLTF> {
  const existing = cachedGltfPromises.get(url);
  if (existing) return existing;
  const loader = getLoader();

  const isHellcat = url.includes('dodge_challenger_hellcat') || url.includes('Dodge_Challenger_Hellcat');
  const isBmwM2Comp = url.includes('bmw_m2_competition') || url.includes('BMW_M2_Competition');
  const isBmwM2 = url.includes('bmw_m2_cs');
  const isHondaTypeR = url.includes('honda_civic_type_r');
  const fallbackUrl = isHellcat
    ? url === DODGE_HELLCAT_LOCAL_URL
      ? DODGE_HELLCAT_REMOTE_URL
      : DODGE_HELLCAT_LOCAL_URL
    : isBmwM2Comp
      ? url === BMW_M2_COMPETITION_2018_LOCAL_URL
        ? BMW_M2_COMPETITION_2018_REMOTE_URL
        : BMW_M2_COMPETITION_2018_LOCAL_URL
      : isBmwM2
        ? url === BMW_M2_CS_LOCAL_URL
          ? BMW_M2_CS_REMOTE_URL
          : BMW_M2_CS_LOCAL_URL
        : isHondaTypeR
          ? url === HONDA_CIVIC_TYPE_R_LOCAL_URL
            ? HONDA_CIVIC_TYPE_R_REMOTE_URL
            : HONDA_CIVIC_TYPE_R_LOCAL_URL
          : null;

  const isOffline =
    typeof navigator !== 'undefined' && navigator.onLine === false;

  const promise = (async () => {
    try {
      return await loader.loadAsync(url);
    } catch (primaryErr) {
      const cached = await getCachedGlb(url).catch(() => null);
      if (cached) {
        return await loader.parseAsync(cached, '');
      }
      if (fallbackUrl && (!isOffline || fallbackUrl.startsWith('/'))) {
        try {
          return await loader.loadAsync(fallbackUrl);
        } catch {
          const fallbackCached = await getCachedGlb(fallbackUrl).catch(() => null);
          if (fallbackCached) {
            return await loader.parseAsync(fallbackCached, '');
          }
        }
      }
      throw primaryErr;
    }
  })().catch((err) => {
    cachedGltfPromises.delete(url);
    throw err;
  });

  cachedGltfPromises.set(url, promise);
  return promise;
}

const VEHICLE_TEX_SLOTS = [
  'map',
  'emissiveMap',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'bumpMap',
  'alphaMap',
  'lightMap',
  'displacementMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
  'specularMap',
  'specularColorMap',
  'transmissionMap',
  'thicknessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
] as const;

function disposeGltfResources(gltf: GLTF): void {
  const disposedGeo = new Set<THREE.BufferGeometry>();
  const disposedMat = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();
  const roots = gltf.scenes && gltf.scenes.length > 0 ? gltf.scenes : [gltf.scene];
  for (const r of roots) {
    if (!r) continue;
    r.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry && !disposedGeo.has(mesh.geometry)) {
        disposedGeo.add(mesh.geometry);
        try {
          mesh.geometry.dispose();
        } catch {
          // Ignore
        }
      }
      const mats = mesh.material
        ? Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material]
        : [];
      for (const m of mats) {
        if (!m || disposedMat.has(m)) continue;
        disposedMat.add(m);
        const rec = m as unknown as Record<string, unknown>;
        for (const slot of VEHICLE_TEX_SLOTS) {
          const tex = rec[slot];
          if (tex && tex instanceof THREE.Texture && !disposedTex.has(tex)) {
            disposedTex.add(tex);
            const img = tex.image as { close?: () => void } | undefined;
            try {
              tex.dispose();
              if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
                img.close();
              }
            } catch {
              // Ignore
            }
          }
        }
        try {
          m.dispose();
        } catch {
          // Ignore
        }
      }
    });
  }
}

const activeGltfLeaseCounts = new Map<string, number>();
const pendingEvictUrls = new Set<string>();

export function retainVehicleGltfUse(url: string): void {
  if (!url) return;
  activeGltfLeaseCounts.set(url, (activeGltfLeaseCounts.get(url) ?? 0) + 1);
  pendingEvictUrls.delete(url);
}

export function releaseVehicleGltfUse(url: string, evictIfUnused = false): void {
  if (!url) return;
  const prev = activeGltfLeaseCounts.get(url) ?? 0;
  const next = prev - 1;
  if (next > 0) {
    activeGltfLeaseCounts.set(url, next);
    return;
  }
  activeGltfLeaseCounts.delete(url);
  if (evictIfUnused || pendingEvictUrls.has(url)) {
    pendingEvictUrls.delete(url);
    evictVehicleGltfCache(url, true);
  }
}

export function evictVehicleGltfCache(url: string, disposeResources = true): void {
  if ((activeGltfLeaseCounts.get(url) ?? 0) > 0) {
    if (disposeResources) {
      pendingEvictUrls.add(url);
    }
    return;
  }
  pendingEvictUrls.delete(url);
  const existing = cachedGltfPromises.get(url);
  if (!existing) return;
  cachedGltfPromises.delete(url);
  if (disposeResources) {
    void existing
      .then((gltf) => {
        // Only dispose if no new cache entry or active lease was created for this URL
        if (cachedGltfPromises.get(url) !== existing && (activeGltfLeaseCounts.get(url) ?? 0) === 0) {
          disposeGltfResources(gltf);
        }
      })
      .catch(() => {
        // Ignore rejected loads
      });
  }
}

export function clearAllVehicleGltfCache(keepUrl?: string | null): void {
  const urls = Array.from(cachedGltfPromises.keys());
  for (const url of urls) {
    if (keepUrl && url === keepUrl) continue;
    evictVehicleGltfCache(url, true);
  }
}

/**
 * Loads the Modern Garage Workshop GLB strictly on demand when entering EXTERIOR mode:
 * reads from IndexedDB cache when available (near-instant on repeat opens) or streams once
 * over CORS and stores the binary in IndexedDB, parsing directly without retaining a permanent
 * Three.js scene copy in memory when unloaded during driving, cities, and races.
 */
export async function loadWorkshopGlbFast(url: string): Promise<GLTF | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const cached = await fetchGlbWithProgress(url, {
      expectedBytes: 14_800_000,
      allowOfflineSkip: true,
    }).catch(() => null);
    if (!cached) return null;
    return await getLoader().parseAsync(cached, '');
  }
  const loader = getLoader();
  try {
    const buffer = await fetchGlbWithProgress(url, {
      expectedBytes: 14_800_000,
      allowOfflineSkip: true,
    });
    if (!buffer) return null;
    return await loader.parseAsync(buffer, '');
  } catch {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return null;
    }
    try {
      return await loader.loadAsync(url);
    } catch {
      return null;
    }
  }
}

/**
 * Strips heavy GPU passes (KHR_materials_transmission double world pass, redundant clearcoat,
 * and interior micro-mesh shadow casters) so uploaded vehicles run at solid 60fps.
 */
const processedVehicleTextures = new WeakSet<THREE.Texture>();

function downscaleVehicleTextureIfOversized(tex: THREE.Texture, maxDim: number): void {
  if (processedVehicleTextures.has(tex)) return;
  processedVehicleTextures.add(tex);
  if (typeof document === 'undefined') return;
  const img = tex.image as
    | { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number }
    | null
    | undefined;
  if (!img || typeof img !== 'object') return;
  const w = img.naturalWidth || img.width || 0;
  const h = img.naturalHeight || img.height || 0;
  const peak = Math.max(w, h);
  if (w <= 0 || h <= 0 || peak <= maxDim) return;

  const scale = maxDim / peak;
  const targetW = Math.max(1, Math.round(w * scale));
  const targetH = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  try {
    ctx.drawImage(tex.image as CanvasImageSource, 0, 0, targetW, targetH);
    const prevImg = tex.image as { close?: () => void } | null;
    if (prevImg && typeof ImageBitmap !== 'undefined' && prevImg instanceof ImageBitmap) {
      prevImg.close();
    }
    tex.image = canvas;
    tex.needsUpdate = true;
  } catch {
    // Keep original image if offscreen draw fails
  }
}

export function sanitizeVehicleMaterial(
  mat: THREE.Material,
  maxAnisotropy = 4,
  isMobile = false,
): void {
  mat.visible = true;
  mat.side = THREE.DoubleSide;
  const std = mat as THREE.MeshPhysicalMaterial & {
    specularColorMap?: THREE.Texture | null;
    clearcoatMap?: THREE.Texture | null;
    clearcoatRoughnessMap?: THREE.Texture | null;
  };
  if ('transmission' in std && typeof std.transmission === 'number' && std.transmission > 0) {
    std.transmission = 0;
    std.transparent = true;
    std.opacity = Math.min(std.opacity || 1, 0.38);
    std.roughness = Math.min(std.roughness ?? 0.08, 0.1);
    std.metalness = Math.max(std.metalness ?? 0.12, 0.15);
    std.depthWrite = false;
  }
  const matN = (mat.name || '').toLowerCase();
  const isTireOrMatte =
    /tire|tyre|rubber|sidewall|tread|interior|int_color|tilling|leather|alcantara|carpet|fabric|seat|dash|plastic|matte|grille|mesh|under|chassis|brake_pad|exhaust_in/.test(
      matN,
    );
  const isChromeOrRim =
    !isTireOrMatte &&
    /chrome|mirror|silver|alloy|rim|wheel_metal|caliper|badge|logo|emblem/.test(matN);
  const isBodyPaint =
    !isTireOrMatte &&
    !std.transparent &&
    (/paint|body|carpaint|exterior|hood|bonnet|door|fender|bumper|roof|trunk|spoiler|chassis_ext|primary/.test(
      matN,
    ) ||
      (typeof std.clearcoat === 'number' && std.clearcoat > 0.25));

  const isTvLowMem = isUltraLowMemoryTvMode();
  const lowMemTex = isMobile || isTvLowMem;

  if (
    !std.transparent &&
    'clearcoat' in std &&
    typeof std.clearcoat === 'number'
  ) {
    if (isTvLowMem) {
      std.clearcoat = 0;
    } else if (isBodyPaint && std.clearcoat > 0.25) {
      // Respect the GLB's authored clearcoat rather than forcing ultra-gloss glaze onto untextured paint
      std.clearcoat = Math.min(std.clearcoat, 0.72);
      std.clearcoatRoughness = Math.max(std.clearcoatRoughness ?? 0.08, 0.065);
    } else if (isTireOrMatte) {
      std.clearcoat = 0;
    } else if (isMobile) {
      std.clearcoat = 0;
    }
  }
  if (lowMemTex && 'sheen' in std && typeof std.sheen === 'number') {
    std.sheen = 0;
  }
  if (isTireOrMatte && /interior|int_color|tilling/.test(matN) && typeof std.metalness === 'number') {
    std.metalness = Math.min(std.metalness, 0.22);
    if (typeof std.roughness === 'number') {
      std.roughness = Math.max(std.roughness, 0.56);
    }
  }
  if ('envMapIntensity' in std && typeof std.envMapIntensity === 'number') {
    if (std.transparent && !isTireOrMatte) {
      std.envMapIntensity = 1.05;
    } else if (isTireOrMatte) {
      std.envMapIntensity = 0.28;
    } else if (isChromeOrRim) {
      std.envMapIntensity = 1.1;
    } else if (isBodyPaint) {
      // Keep GLB paint color rich & saturated without blowing out low-roughness paint under sky reflections
      std.envMapIntensity = std.map ? 0.96 : 0.78;
    } else {
      std.envMapIntensity = 0.58;
    }
  }
  const texAniso = isTvLowMem ? 1 : Math.min(maxAnisotropy, isMobile ? 8 : 16);
  const maxColorDim = isTvLowMem
    ? TV_MAX_TEXTURE_COLOR_DIM
    : isMobile
      ? isBodyPaint
        ? 1024
        : 512
      : 2048;
  const maxSecondaryDim = isTvLowMem
    ? TV_MAX_TEXTURE_DATA_DIM
    : isMobile
      ? 256
      : 1024;
  const rec = std as unknown as Record<string, THREE.Texture | null | undefined>;

  if (lowMemTex) {
    // Strip heavy auxiliary PBR maps on mobile/TV; on Smart TVs also drop normalMap/aoMap/roughnessMap/metalnessMap
    // everywhere so 80+ material cars (e.g. Civic with 102 textures) stay tiny inside LG webOS / Smart TV VRAM.
    const stripSlots = [
      'bumpMap',
      'clearcoatMap',
      'clearcoatRoughnessMap',
      'clearcoatNormalMap',
      'specularColorMap',
      'transmissionMap',
      'thicknessMap',
      'sheenColorMap',
      'sheenRoughnessMap',
      ...(!isTvLowMem && (isBodyPaint || isChromeOrRim)
        ? ([] as const)
        : (['normalMap', 'aoMap', 'roughnessMap', 'metalnessMap'] as const)),
    ];
    let stripped = false;
    for (const slot of stripSlots) {
      if (rec[slot]) {
        const old = rec[slot];
        if (isTvLowMem && old && typeof old.dispose === 'function') {
          old.dispose();
        }
        rec[slot] = null;
        stripped = true;
      }
    }
    if (stripped) {
      mat.needsUpdate = true;
    }
  }

  for (const slot of ['map', 'emissiveMap'] as const) {
    const tex = rec[slot];
    if (tex && tex instanceof THREE.Texture) {
      tex.anisotropy = texAniso;
      if (isTvLowMem) {
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
      } else {
        tex.minFilter = THREE.LinearMipmapLinearFilter;
      }
      tex.magFilter = THREE.LinearFilter;
      downscaleVehicleTextureIfOversized(tex, maxColorDim);
    }
  }
  for (const slot of [
    'roughnessMap',
    'metalnessMap',
    'alphaMap',
    'specularMap',
    'normalMap',
    'bumpMap',
    'aoMap',
    'clearcoatMap',
    'clearcoatRoughnessMap',
    'clearcoatNormalMap',
    'specularColorMap',
    'transmissionMap',
  ] as const) {
    const tex = rec[slot];
    if (tex && tex instanceof THREE.Texture) {
      tex.anisotropy = texAniso;
      if (isTvLowMem) {
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
      } else {
        tex.minFilter = THREE.LinearMipmapLinearFilter;
      }
      tex.magFilter = THREE.LinearFilter;
      downscaleVehicleTextureIfOversized(tex, maxSecondaryDim);
    }
  }
}

function isExteriorShadowMesh(mesh: THREE.Mesh): boolean {
  const name = (mesh.name || '').toLowerCase();
  if (
    /int_|interior|steering|seat|cockpit|pedal|glass|window|light_glass|emiss_g|badge|trigger_|fire_|flame_/.test(
      name,
    )
  ) {
    return false;
  }
  return true;
}

/**
 * Clones a GLTF vehicle scene using SkeletonUtils.clone so SkinnedMesh skeletons remain
 * properly bound to the cloned bone hierarchy, while cloning materials uniquely per instance.
 */
export function cloneVehicleSceneWithUniqueMaterials(
  src: THREE.Object3D,
  maxAnisotropy = 4,
  isMobile = false,
  isSoftwareGl = false,
): THREE.Group {
  const cloned = SkeletonUtils.clone(src) as THREE.Group;
  cloned.visible = true;
  // Strip duplicate _L1 LOD hierarchies while preserving built-in GLB exhaust FirePoint_*/Flame_*/Fire_GroundGlow nodes
  const lodRemovals: THREE.Object3D[] = [];
  cloned.traverse((node) => {
    if (node.name && /_L1$/i.test(node.name)) {
      lodRemovals.push(node);
    } else if (node.name && /^Wheel(Front|Rear)(L|R)$/i.test(node.name)) {
      // Clear baked showcase steer/roll pose so runtime driving & showroom steering start aligned
      node.quaternion.identity();
    }
  });
  for (const rem of lodRemovals) {
    rem.parent?.remove(rem);
  }
  cloned.updateMatrixWorld(true);
  const updatedSkeletons = new Set<THREE.Skeleton>();
  const clonedMats = new Map<THREE.Material, THREE.Material>();
  cloned.traverse((node) => {
    // Hide invisible helper/trigger bones or planes if any
    if (node.name && /^trigger_/i.test(node.name)) {
      node.visible = false;
    }
    const isBuiltInFireNode = Boolean(
      node.name && /^(Fire_puff|Fire_GroundGlow|Flame_)/i.test(node.name),
    );
    const isScaleToggledLightNode = Boolean(
      node.name && /^(head_ON|tail_ON|ind_ON)$/i.test(node.name),
    );
    if (isBuiltInFireNode || isScaleToggledLightNode) {
      node.visible = false;
      if (isScaleToggledLightNode) {
        node.scale.setScalar(0.0001);
      }
    }
    const skinned = node as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton && !updatedSkeletons.has(skinned.skeleton)) {
      updatedSkeletons.add(skinned.skeleton);
      skinned.skeleton.update();
    }
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (isBuiltInFireNode || isScaleToggledLightNode) {
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.visible = false;
      if (!isScaleToggledLightNode) return;
    }
    const isExtCaster = !isSoftwareGl && !isMobile && !isUltraLowMemoryTvMode() && isExteriorShadowMesh(mesh);
    mesh.castShadow = isExtCaster;
    mesh.receiveShadow = isExtCaster;
    mesh.frustumCulled = !(mesh as THREE.SkinnedMesh).isSkinnedMesh;
    mesh.visible = true;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => {
        let copy = clonedMats.get(m);
        if (!copy) {
          copy = m.clone();
          sanitizeVehicleMaterial(copy, maxAnisotropy, isMobile);
          clonedMats.set(m, copy);
        }
        return copy;
      });
    } else if (mesh.material) {
      let copy = clonedMats.get(mesh.material);
      if (!copy) {
        copy = mesh.material.clone();
        sanitizeVehicleMaterial(copy, maxAnisotropy, isMobile);
        clonedMats.set(mesh.material, copy);
      }
      mesh.material = copy;
    }
  });
  return cloned;
}

function disposeObjectTree(root: THREE.Object3D): void {
  const disposedMats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.material) {
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of list) {
        if (!disposedMats.has(mat)) {
          disposedMats.add(mat);
          mat.dispose();
        }
      }
    }
  });
}

function findNodeMatching(root: THREE.Object3D, pattern: RegExp): THREE.Object3D | null {
  let match: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (!match && obj.name && pattern.test(obj.name)) {
      match = obj;
    }
  });
  return match;
}

function hasAncestorNamed(obj: THREE.Object3D | null, pattern: RegExp, maxDepth = 4): boolean {
  let cur: THREE.Object3D | null = obj;
  for (let i = 0; i < maxDepth && cur; i++) {
    if (cur.name && pattern.test(cur.name)) return true;
    cur = cur.parent;
  }
  return false;
}

function isDescendantOf(node: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = node.parent;
  while (cur) {
    if (cur === ancestor) return true;
    cur = cur.parent;
  }
  return false;
}

function computeLocalSpinAxisLeft(obj: THREE.Object3D): THREE.Vector3 {
  const inv = obj.matrixWorld.clone().invert();
  const origin = new THREE.Vector3(0, 0, 0).applyMatrix4(inv);
  const left = new THREE.Vector3(-1, 0, 0).applyMatrix4(inv);
  const axis = left.sub(origin);
  if (axis.lengthSq() < 1e-6) return new THREE.Vector3(1, 0, 0);
  return axis.normalize();
}

export interface ArticulatedDoorUnit {
  bone: THREE.Object3D;
  baseQuat: THREE.Quaternion;
  localAxis: THREE.Vector3;
  angleRad: number;
  sideHint: -1 | 1;
  isFront: boolean;
}

export interface RiggedVehicleParts {
  wheels: {
    fl: WheelRigUnit | null;
    fr: WheelRigUnit | null;
    rl: WheelRigUnit | null;
    rr: WheelRigUnit | null;
  };
  minWheelRadius: number;
  globalWheelBottomY: number;
  usesBoneRig: boolean;
  steeringWheelBone: THREE.Object3D | null;
  steeringWheelBaseQuat: THREE.Quaternion | null;
  steeringWheelAxis: THREE.Vector3;
  bodyBone: THREE.Object3D | null;
  bodyBoneBasePos: THREE.Vector3 | null;
  bodyBoneBaseQuat: THREE.Quaternion | null;
  doorLeftBone: THREE.Object3D | null;
  doorLeftBaseQuat: THREE.Quaternion | null;
  doorRightBone: THREE.Object3D | null;
  doorRightBaseQuat: THREE.Quaternion | null;
  extraDoors: ArticulatedDoorUnit[];
  hoodBone: THREE.Object3D | null;
  hoodBaseQuat: THREE.Quaternion | null;
  hoodLocalAxis: THREE.Vector3;
  hoodAngleSign: number;
  trunkBone: THREE.Object3D | null;
  trunkBaseQuat: THREE.Quaternion | null;
  wingBone: THREE.Object3D | null;
  wingBasePos: THREE.Vector3 | null;
  wingBaseQuat: THREE.Quaternion | null;
  roofBone: THREE.Object3D | null;
  roofBaseScale: THREE.Vector3 | null;
}

/**
 * Rigs wheels, brake rotors/calipers, steering wheel, doors, hood, and trunk across:
 * - BMW M2 CS skeletal hierarchy (`Calliper Front L` / `Wheel Front L`, `Animate_*`)
 * - Honda Civic Type R (FD2) hierarchical rig (`Steer_FrontLeft` / `Wheel_FrontLeft_Spin`, `Brake_Rear*`, `BrakeDisc_*`, 4 doors)
 * - Generic node-based custom vehicles
 */
export function rigVehicleWheelsAndParts(
  root: THREE.Object3D,
  model: THREE.Object3D,
): RiggedVehicleParts {
  root.updateMatrixWorld(true);
  model.traverse((node) => {
    const sk = node as THREE.SkinnedMesh;
    if (sk.isSkinnedMesh && sk.skeleton) {
      sk.skeleton.update();
    }
  });

  const _tmpV = new THREE.Vector3();
  const _tmpIdx = new THREE.Vector4();
  const _tmpW = new THREE.Vector4();
  const _rootInv = root.matrixWorld.clone().invert();
  const isBrakeOnlyMesh = (m: THREE.Mesh): boolean => {
    if (hasAncestorNamed(m, /^brake_|caliper|calliper|brakepad|brakedisc|disc|rotor/i, 3)) {
      return true;
    }
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    return mats.length > 0 && mats.every((mat) => /caliper|calliper|disc|rotor|ext_disc/i.test(mat?.name || ''));
  };

  /**
   * Computes an exact vertex-level bounding box in `root` local space (supporting SkinnedMesh
   * deformation via getVertexPosition) while excluding brake calipers and rotors.
   */
  const computeExactVertexBox = (target: THREE.Object3D): THREE.Box3 => {
    const box = new THREE.Box3();
    target.updateMatrixWorld(true);
    target.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || !m.visible || !m.geometry) return;
      if (isBrakeOnlyMesh(m)) return;
      const pos = m.geometry.getAttribute('position');
      if (!pos || pos.count === 0) return;
      const sk = m as unknown as THREE.SkinnedMesh;
      const isSkinned = Boolean(sk.isSkinnedMesh && sk.skeleton);
      const stride = pos.count > 3600 ? Math.max(1, Math.floor(pos.count / 1800)) : 1;
      for (let i = 0; i < pos.count; i += stride) {
        if (isSkinned) {
          sk.getVertexPosition(i, _tmpV);
        } else {
          _tmpV.fromBufferAttribute(pos, i);
        }
        _tmpV.applyMatrix4(m.matrixWorld).applyMatrix4(_rootInv);
        box.expandByPoint(_tmpV);
      }
    });
    return box;
  };

  /**
   * Measures a single BMW M2 CS wheel/tire from shared SkinnedMesh buffers by filtering
   * vertices whose dominant bone is the wheel or caliper bone (or falling back to a tight XZ radius).
   */
  const computeSkinnedBoneWheelBox = (
    wheelBone: THREE.Object3D,
    caliperBone: THREE.Object3D,
    hubRootPos: THREE.Vector3,
  ): THREE.Box3 | null => {
    const box = new THREE.Box3();
    model.traverse((obj) => {
      const sk = obj as THREE.SkinnedMesh;
      if (!sk.isSkinnedMesh || !sk.visible || !sk.skeleton || !sk.geometry) return;
      if (isBrakeOnlyMesh(sk)) return;
      const mats = Array.isArray(sk.material) ? sk.material : [sk.material];
      const isWheelMat = mats.some((mat) =>
        /wheel1a|tire|tyre|wheel|rubber|rim|opona/i.test(mat?.name || ''),
      );
      if (!isWheelMat) return;
      const pos = sk.geometry.getAttribute('position');
      const skinIndex = sk.geometry.getAttribute('skinIndex');
      const skinWeight = sk.geometry.getAttribute('skinWeight');
      if (!pos || pos.count === 0) return;

      const wIdx = sk.skeleton.bones.indexOf(wheelBone as THREE.Bone);
      const cIdx = sk.skeleton.bones.indexOf(caliperBone as THREE.Bone);
      const hasBoneIds = wIdx >= 0 || cIdx >= 0;
      const stride = pos.count > 4800 ? Math.max(1, Math.floor(pos.count / 2400)) : 1;

      for (let i = 0; i < pos.count; i += stride) {
        if (hasBoneIds && skinIndex && skinWeight) {
          _tmpIdx.set(skinIndex.getX(i), skinIndex.getY(i), skinIndex.getZ(i), skinIndex.getW(i));
          _tmpW.set(skinWeight.getX(i), skinWeight.getY(i), skinWeight.getZ(i), skinWeight.getW(i));
          let bestB = _tmpIdx.x;
          let bestW = _tmpW.x;
          if (_tmpW.y > bestW) { bestB = _tmpIdx.y; bestW = _tmpW.y; }
          if (_tmpW.z > bestW) { bestB = _tmpIdx.z; bestW = _tmpW.z; }
          if (_tmpW.w > bestW) { bestB = _tmpIdx.w; bestW = _tmpW.w; }
          if (bestW < 0.25 || (bestB !== wIdx && bestB !== cIdx)) continue;
          sk.getVertexPosition(i, _tmpV);
          _tmpV.applyMatrix4(sk.matrixWorld).applyMatrix4(_rootInv);
          box.expandByPoint(_tmpV);
        } else {
          sk.getVertexPosition(i, _tmpV);
          _tmpV.applyMatrix4(sk.matrixWorld).applyMatrix4(_rootInv);
          if (Math.hypot(_tmpV.x - hubRootPos.x, _tmpV.z - hubRootPos.z) <= 0.55) {
            box.expandByPoint(_tmpV);
          }
        }
      }
    });
    return box.isEmpty() ? null : box;
  };

  // Collect all wheel/tire meshes while explicitly excluding brake calipers & discs
  const wheelMeshes: Array<{ mesh: THREE.Mesh; center: THREE.Vector3; box: THREE.Box3 }> = [];
  model.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    if (isBrakeOnlyMesh(m)) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const hasWheelMat =
      mats.some((mat) => /wheel1a|tire|tyre|wheel|rubber|rim|opona/i.test(mat?.name || '')) ||
      hasAncestorNamed(m, /^(wheel_.*_spin|rim_|tire_|vol_te37)/i, 3);
    if (hasWheelMat) {
      const box = computeExactVertexBox(m);
      if (!box.isEmpty()) {
        wheelMeshes.push({ mesh: m, center: box.getCenter(new THREE.Vector3()), box });
      }
    }
  });

  const wheels: RiggedVehicleParts['wheels'] = {
    fl: null,
    fr: null,
    rl: null,
    rr: null,
  };

  let minWheelRadius = Infinity;
  let globalWheelBottomY = Infinity;
  let usesBoneRig = false;

  const bmwBoneDefs: Array<{
    label: 'fl' | 'fr' | 'rl' | 'rr';
    caliperPattern: RegExp;
    wheelPattern: RegExp;
    meshPattern: RegExp;
    isRightSide: boolean;
  }> = [
    {
      label: 'fl',
      caliperPattern: /^Calliper[\s_]+Front[\s_]+L/i,
      wheelPattern: /^Wheel[\s_]+Front[\s_]+L/i,
      meshPattern: /Wheel1A_LF/i,
      isRightSide: false,
    },
    {
      label: 'fr',
      caliperPattern: /^Calliper[\s_]+Front[\s_]+R/i,
      wheelPattern: /^Wheel[\s_]+Front[\s_]+R/i,
      meshPattern: /Wheel1A_RF/i,
      isRightSide: true,
    },
    {
      label: 'rl',
      caliperPattern: /^Calliper[\s_]+Rear[\s_]+L/i,
      wheelPattern: /^Wheel[\s_]+Rear[\s_]+L/i,
      meshPattern: /Wheel1A_LR/i,
      isRightSide: false,
    },
    {
      label: 'rr',
      caliperPattern: /^Calliper[\s_]+Rear[\s_]+R/i,
      wheelPattern: /^Wheel[\s_]+Rear[\s_]+R/i,
      meshPattern: /Wheel1A_RR/i,
      isRightSide: true,
    },
  ];

  const hondaWheelDefs: Array<{
    label: 'fl' | 'fr' | 'rl' | 'rr';
    steerPattern: RegExp;
    spinPattern: RegExp;
    brakePattern: RegExp;
    discPattern: RegExp;
    meshPattern: RegExp;
    isFront: boolean;
    isRightSide: boolean;
  }> = [
    {
      label: 'fl',
      steerPattern: /^Steer_FrontLeft$/i,
      spinPattern: /^Wheel_FrontLeft_Spin$/i,
      brakePattern: /^Brake_FrontLeft$/i,
      discPattern: /^BrakeDisc_FrontLeft$/i,
      meshPattern: /^TIRE_LF/i,
      isFront: true,
      isRightSide: false,
    },
    {
      label: 'fr',
      steerPattern: /^Steer_FrontRight$/i,
      spinPattern: /^Wheel_FrontRight_Spin$/i,
      brakePattern: /^Brake_FrontRight$/i,
      discPattern: /^BrakeDisc_FrontRight$/i,
      meshPattern: /^TIRE_RF/i,
      isFront: true,
      isRightSide: true,
    },
    {
      label: 'rl',
      steerPattern: /^Wheel_RearLeft$/i,
      spinPattern: /^Wheel_RearLeft_Spin$/i,
      brakePattern: /^Brake_RearLeft$/i,
      discPattern: /^BrakeDisc_RearLeft$/i,
      meshPattern: /^TIRE_LR/i,
      isFront: false,
      isRightSide: false,
    },
    {
      label: 'rr',
      steerPattern: /^Wheel_RearRight$/i,
      spinPattern: /^Wheel_RearRight_Spin$/i,
      brakePattern: /^Brake_RearRight$/i,
      discPattern: /^BrakeDisc_RearRight$/i,
      meshPattern: /^TIRE_RR/i,
      isFront: false,
      isRightSide: true,
    },
  ];

  const computeCornerLocalFrames = (
    steerPivot: THREE.Object3D,
    spinPivot: THREE.Object3D,
  ) => {
    let localUpPerMeter = new THREE.Vector3(0, 1, 0);
    let localRightPerMeter = new THREE.Vector3(1, 0, 0);
    if (steerPivot.parent) {
      const parentWorldInv = steerPivot.parent.matrixWorld.clone().invert();
      const originW = new THREE.Vector3(0, 0, 0).applyMatrix4(parentWorldInv);
      const upW = new THREE.Vector3(0, 1, 0).applyMatrix4(parentWorldInv);
      const rightW = new THREE.Vector3(1, 0, 0).applyMatrix4(parentWorldInv);
      localUpPerMeter = upW.sub(originW);
      localRightPerMeter = rightW.sub(originW);
    }

    const boneInv = steerPivot.matrixWorld.clone().invert();
    const bOrigin = new THREE.Vector3(0, 0, 0).applyMatrix4(boneInv);
    const bUp = new THREE.Vector3(0, 1, 0).applyMatrix4(boneInv);
    const bFwd = new THREE.Vector3(0, 0, 1).applyMatrix4(boneInv);
    const localUpAxis = bUp.sub(bOrigin).normalize();
    const localFwdAxis = bFwd.sub(bOrigin).normalize();
    const localSpinAxis = computeLocalSpinAxisLeft(spinPivot);

    return {
      localUpPerMeter,
      localRightPerMeter,
      localUpAxis,
      localFwdAxis,
      localSpinAxis,
    };
  };

  const matchWheelBox = (worldPos: THREE.Vector3, meshPattern: RegExp): THREE.Box3 | null => {
    const wheelMeshNode = findNodeMatching(model, meshPattern);
    if (wheelMeshNode) {
      const b = new THREE.Box3().setFromObject(wheelMeshNode);
      if (!b.isEmpty()) return b;
    }
    if (wheelMeshes.length > 0) {
      let bestDist = Infinity;
      let matchedBox: THREE.Box3 | null = null;
      for (const wm of wheelMeshes) {
        const d = Math.hypot(wm.center.x - worldPos.x, wm.center.z - worldPos.z);
        if (d < bestDist) {
          bestDist = d;
          matchedBox = wm.box;
        }
      }
      return matchedBox;
    }
    return null;
  };

  const polestarWheelDefs: Array<{
    label: 'fl' | 'fr' | 'rl' | 'rr';
    anchorPattern: RegExp;
    isFront: boolean;
    isRightSide: boolean;
  }> = [
    { label: 'fl', anchorPattern: /^ANCHOR_Wheel1_0$/i, isFront: true, isRightSide: false },
    { label: 'fr', anchorPattern: /^ANCHOR_Wheel3_2$/i, isFront: true, isRightSide: true },
    { label: 'rl', anchorPattern: /^ANCHOR_Wheel2_1$/i, isFront: false, isRightSide: false },
    { label: 'rr', anchorPattern: /^ANCHOR_Wheel4_3$/i, isFront: false, isRightSide: true },
  ];

  const bmwFlCheck = findNodeMatching(model, bmwBoneDefs[0].wheelPattern);
  const hondaFlCheck = !bmwFlCheck
    ? findNodeMatching(model, hondaWheelDefs[0].spinPattern)
    : null;
  const polestarFlCheck =
    !bmwFlCheck && !hondaFlCheck
      ? findNodeMatching(model, polestarWheelDefs[0].anchorPattern)
      : null;

  const wheelBottoms: Partial<Record<'fl' | 'fr' | 'rl' | 'rr', number>> = {};
  const clampHalfWidth = (box: THREE.Box3 | null): number => {
    if (!box || box.isEmpty()) return 0.145;
    return Math.max(0.085, Math.min(0.24, (box.max.x - box.min.x) * 0.5));
  };

  if (bmwFlCheck) {
    usesBoneRig = true;
    const worldPos = new THREE.Vector3();
    for (const def of bmwBoneDefs) {
      const steerBone = findNodeMatching(model, def.caliperPattern);
      const spinBone = findNodeMatching(model, def.wheelPattern);
      if (!steerBone || !spinBone) continue;

      steerBone.getWorldPosition(worldPos).applyMatrix4(_rootInv);
      const matchedBox =
        computeSkinnedBoneWheelBox(spinBone, steerBone, worldPos) ??
        matchWheelBox(worldPos, def.meshPattern);
      let radius = Math.max(0.28, worldPos.y);
      let bottomY = 0;
      if (matchedBox && !matchedBox.isEmpty()) {
        radius = Math.max(0.28, (matchedBox.max.y - matchedBox.min.y) * 0.5);
        bottomY = matchedBox.min.y;
      }
      minWheelRadius = Math.min(minWheelRadius, radius);
      globalWheelBottomY = Math.min(globalWheelBottomY, bottomY);
      wheelBottoms[def.label] = bottomY;

      const frames = computeCornerLocalFrames(steerBone, spinBone);
      wheels[def.label] = {
        label: def.label,
        steerPivot: steerBone,
        spinPivot: spinBone,
        basePos: worldPos.clone(),
        radius,
        halfWidth: clampHalfWidth(matchedBox),
        shockOffset: 0,
        shockVel: 0,
        isBoneRig: true,
        isRightSide: def.isRightSide,
        baseSteerQuat: steerBone.quaternion.clone(),
        baseSpinQuat: spinBone.quaternion.clone(),
        baseLocalPos: steerBone.position.clone(),
        ...frames,
      };
    }
  } else if (hondaFlCheck) {
    usesBoneRig = true;
    const worldPos = new THREE.Vector3();
    for (const def of hondaWheelDefs) {
      const steerPivot = findNodeMatching(model, def.steerPattern);
      const spinPivot = findNodeMatching(model, def.spinPattern);
      if (!steerPivot || !spinPivot) continue;

      // Attach rear brake assembly (Brake_RearLeft/Right) to Wheel_RearLeft/Right so
      // calipers & slotted brake rotors track real-time suspension travel, camber & wheel offset!
      const brakeObj = findNodeMatching(model, def.brakePattern);
      if (brakeObj && !isDescendantOf(brakeObj, steerPivot)) {
        root.updateMatrixWorld(true);
        steerPivot.attach(brakeObj);
      }

      root.updateMatrixWorld(true);
      spinPivot.getWorldPosition(worldPos).applyMatrix4(_rootInv);
      // Measure spinPivot directly first (Honda names all 4 tires TIRE_LF* so regex misses FR/RL/RR)
      const directBox = computeExactVertexBox(spinPivot);
      let matchedBox: THREE.Box3 | null = !directBox.isEmpty() ? directBox : null;
      const nearbyBox = matchWheelBox(worldPos, def.meshPattern);
      if (nearbyBox && !nearbyBox.isEmpty()) {
        const nc = nearbyBox.getCenter(new THREE.Vector3());
        if (Math.hypot(nc.x - worldPos.x, nc.z - worldPos.z) <= 0.35) {
          matchedBox = matchedBox ? matchedBox.union(nearbyBox) : nearbyBox;
        } else if (!matchedBox) {
          matchedBox = nearbyBox;
        }
      }
      let radius = Math.max(0.26, worldPos.y);
      let bottomY = 0;
      if (matchedBox && !matchedBox.isEmpty()) {
        radius = Math.max(0.26, (matchedBox.max.y - matchedBox.min.y) * 0.5);
        bottomY = matchedBox.min.y;
      }
      minWheelRadius = Math.min(minWheelRadius, radius);
      globalWheelBottomY = Math.min(globalWheelBottomY, bottomY);
      wheelBottoms[def.label] = bottomY;

      const frames = computeCornerLocalFrames(steerPivot, spinPivot);
      const extraSpinTargets: ExtraSpinTarget[] = [];
      const discObj = findNodeMatching(model, def.discPattern);
      if (discObj) {
        discObj.updateMatrixWorld(true);
        extraSpinTargets.push({
          obj: discObj,
          baseQuat: discObj.quaternion.clone(),
          localSpinAxis: computeLocalSpinAxisLeft(discObj),
        });
      }

      wheels[def.label] = {
        label: def.label,
        steerPivot,
        spinPivot,
        basePos: worldPos.clone(),
        radius,
        halfWidth: clampHalfWidth(matchedBox),
        shockOffset: 0,
        shockVel: 0,
        isBoneRig: true,
        isRightSide: def.isRightSide,
        baseSteerQuat: steerPivot.quaternion.clone(),
        baseSpinQuat: spinPivot.quaternion.clone(),
        baseLocalPos: steerPivot.position.clone(),
        ...frames,
        extraSpinTargets,
      };
    }
  } else if (polestarFlCheck) {
    usesBoneRig = false;
    for (const def of polestarWheelDefs) {
      const anchor = findNodeMatching(model, def.anchorPattern);
      if (!anchor) continue;
      root.updateMatrixWorld(true);
      const wBox = computeExactVertexBox(anchor);
      const wCenter = !wBox.isEmpty()
        ? wBox.getCenter(new THREE.Vector3())
        : anchor.getWorldPosition(new THREE.Vector3()).applyMatrix4(_rootInv);
      const radius = !wBox.isEmpty()
        ? Math.max(0.28, (wBox.max.y - wBox.min.y) * 0.5)
        : Math.max(0.32, wCenter.y);
      const bottomY = !wBox.isEmpty() ? wBox.min.y : 0;
      minWheelRadius = Math.min(minWheelRadius, radius);
      globalWheelBottomY = Math.min(globalWheelBottomY, bottomY);
      wheelBottoms[def.label] = bottomY;

      const steerPivot = new THREE.Group();
      steerPivot.name = `WheelSteerPivot_${def.label}`;
      steerPivot.position.copy(wCenter);

      const spinPivot = new THREE.Group();
      spinPivot.name = `WheelSpinPivot_${def.label}`;
      steerPivot.add(spinPivot);

      root.add(steerPivot);
      root.updateMatrixWorld(true);
      spinPivot.attach(anchor);

      wheels[def.label] = {
        label: def.label,
        steerPivot,
        spinPivot,
        basePos: wCenter.clone(),
        radius,
        halfWidth: clampHalfWidth(wBox),
        shockOffset: 0,
        shockVel: 0,
        isBoneRig: false,
        isRightSide: def.isRightSide,
      };
    }
  } else {
    // Non-skeletal rigid-node wheel fallback
    const nodeWheelDefs: Array<{
      label: 'fl' | 'fr' | 'rl' | 'rr';
      wheelPattern: RegExp;
      caliperPattern: RegExp;
    }> = [
      {
        label: 'fl',
        wheelPattern: /^(wheel_front_left|wheel_fl|fl_wheel|WheelFrontL|spin_FL|WHEEL_LF)$/i,
        caliperPattern: /^(brake_caliper_front_left|WheelFrontLBrakePad|Calliper Front L.*|SUSP_LF)$/i,
      },
      {
        label: 'fr',
        wheelPattern: /^(wheel_front_right|wheel_fr|fr_wheel|WheelFrontR|spin_FR|WHEEL_RF)$/i,
        caliperPattern: /^(brake_caliper_front_right|WheelFrontRBrakePad|Calliper Front R.*|SUSP_RF)$/i,
      },
      {
        label: 'rl',
        wheelPattern: /^(wheel_rear_left|wheel_rl|rl_wheel|WheelRearL|spin_RL|WHEEL_LR)$/i,
        caliperPattern: /^(brake_caliper_rear_left|WheelRearLBrakePad|Calliper Rear L.*|SUSP_LR)$/i,
      },
      {
        label: 'rr',
        wheelPattern: /^(wheel_rear_right|wheel_rr|rr_wheel|WheelRearR|spin_RR|WHEEL_RR)$/i,
        caliperPattern: /^(brake_caliper_rear_right|WheelRearRBrakePad|Calliper Rear R.*|SUSP_RR)$/i,
      },
    ];

    for (const def of nodeWheelDefs) {
      const wheelObj = findNodeMatching(model, def.wheelPattern);
      if (!wheelObj) continue;
      const caliperObj = findNodeMatching(model, def.caliperPattern);
      const caliperObjs: THREE.Object3D[] = [];
      if (caliperObj) caliperObjs.push(caliperObj);
      // Also capture sibling caliper meshes inside WHEEL_FL/FR/RL/RR alongside SPIN_* (e.g. BMW M2 Competition 2018)
      const searchParent = wheelObj.parent;
      if (searchParent && /^wheel_(fl|fr|rl|rr)$/i.test(searchParent.name || '')) {
        for (const sib of searchParent.children) {
          if (
            sib !== wheelObj &&
            /caliper|calliper|brake/i.test(sib.name || '') &&
            !caliperObjs.includes(sib)
          ) {
            caliperObjs.push(sib);
          }
        }
      }
      // Detach caliper(s) before computing tire/wheel center & attaching wheelObj to spinPivot
      for (const cal of caliperObjs) {
        if (isDescendantOf(cal, wheelObj) && wheelObj.parent) {
          root.updateMatrixWorld(true);
          wheelObj.parent.attach(cal);
        }
      }

      root.updateMatrixWorld(true);
      const isSpinNode = /^spin_(fl|fr|rl|rr)$/i.test(wheelObj.name || '');
      let wCenter = new THREE.Vector3();
      let radius = 0.36;
      let wBox = computeExactVertexBox(wheelObj);

      if (isSpinNode) {
        // Use the GLB's authored axle pivot directly so shifted child meshes never induce eccentric wobble
        const axleWorld = new THREE.Vector3();
        wheelObj.getWorldPosition(axleWorld);
        wCenter = root.worldToLocal(axleWorld.clone());
      } else {
        wCenter = wBox.getCenter(new THREE.Vector3());
      }

      // Straighten any baked camber/toe rotation buried inside spin_* / 3DWheel* / tire sub-nodes
      // so all wheel components spin strictly around horizontal lateral ±X with zero conical wobble/bending.
      root.updateMatrixWorld(true);
      const rootWorldQuat = root.getWorldQuaternion(new THREE.Quaternion());
      const rootWorldQuatInv = rootWorldQuat.clone().invert();
      const tmpNodeWorldQuat = new THREE.Quaternion();
      const tmpParentWorldQuat = new THREE.Quaternion();
      const tmpFixRootQuat = new THREE.Quaternion();
      const tmpNewWorldQuat = new THREE.Quaternion();
      const tmpUXRoot = new THREE.Vector3();
      const tmpTargetXRoot = new THREE.Vector3();

      const bfsQueue: THREE.Object3D[] = [wheelObj];
      for (let qIdx = 0; qIdx < bfsQueue.length; qIdx++) {
        const curNode = bfsQueue[qIdx];
        if (!curNode.visible) continue;
        // Never alter caliper transforms if any remain nearby
        if (/caliper|calliper|brake/i.test(curNode.name || '')) continue;
        curNode.updateMatrixWorld(true);
        curNode.getWorldQuaternion(tmpNodeWorldQuat);
        tmpUXRoot
          .set(1, 0, 0)
          .applyQuaternion(tmpNodeWorldQuat)
          .applyQuaternion(rootWorldQuatInv)
          .normalize();
        if (Math.abs(tmpUXRoot.x) > 0.85 && Math.hypot(tmpUXRoot.y, tmpUXRoot.z) > 1e-4) {
          tmpTargetXRoot.set(Math.sign(tmpUXRoot.x) || 1, 0, 0);
          tmpFixRootQuat.setFromUnitVectors(tmpUXRoot, tmpTargetXRoot);
          tmpNewWorldQuat
            .copy(rootWorldQuat)
            .multiply(tmpFixRootQuat)
            .multiply(rootWorldQuatInv)
            .multiply(tmpNodeWorldQuat);
          if (curNode.parent) {
            curNode.parent.getWorldQuaternion(tmpParentWorldQuat);
            curNode.quaternion.copy(tmpParentWorldQuat.invert()).multiply(tmpNewWorldQuat);
          } else {
            curNode.quaternion.copy(tmpNewWorldQuat);
          }
          curNode.updateMatrixWorld(true);
        }
        for (let cIdx = 0; cIdx < curNode.children.length; cIdx++) {
          bfsQueue.push(curNode.children[cIdx]);
        }
      }

      root.updateMatrixWorld(true);

      // Straighten any baked camber/toe stored directly inside raw wheel vertex buffers
      // (even when every node quaternion is identity, e.g. ±2.30°/±3.00° Hellcat & ±3.00° BMW M2 Comp).
      // Measure the true rotational symmetry axis on circular tire/outer-ring meshes via 3x3 covariance PCA,
      // verify radial roundness strictly improves, then rotate the rigid wheelObj onto exact ±X.
      {
        const wheelMeshes: THREE.Mesh[] = [];
        wheelObj.traverse((child) => {
          const cm = child as THREE.Mesh;
          if (!cm.isMesh || !cm.visible || !cm.geometry?.attributes?.position) return;
          if (/caliper|calliper|brake/i.test(cm.name || '')) return;
          wheelMeshes.push(cm);
        });

        const symEig3Smallest = (C: number[][]): [number, number, number] => {
          const A = [
            [C[0][0], C[0][1], C[0][2]],
            [C[1][0], C[1][1], C[1][2]],
            [C[2][0], C[2][1], C[2][2]],
          ];
          const V = [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ];
          for (let iter = 0; iter < 40; iter++) {
            let p = 0;
            let q = 1;
            let max = Math.abs(A[0][1]);
            if (Math.abs(A[0][2]) > max) {
              max = Math.abs(A[0][2]);
              p = 0;
              q = 2;
            }
            if (Math.abs(A[1][2]) > max) {
              max = Math.abs(A[1][2]);
              p = 1;
              q = 2;
            }
            if (max < 1e-12) break;
            const diff = A[q][q] - A[p][p];
            const t =
              Math.abs(diff) < 1e-12
                ? A[p][q] >= 0
                  ? 1
                  : -1
                : Math.sign(A[p][q]) /
                  (Math.abs(diff) / (2 * Math.abs(A[p][q])) +
                    Math.sqrt(1 + Math.pow(diff / (2 * Math.abs(A[p][q])), 2)));
            const c = 1 / Math.sqrt(1 + t * t);
            const s = t * c;
            const App = A[p][p];
            const Aqq = A[q][q];
            const Apq = A[p][q];
            A[p][p] = c * c * App - 2 * s * c * Apq + s * s * Aqq;
            A[q][q] = s * s * App + 2 * s * c * Apq + c * c * Aqq;
            A[p][q] = 0;
            A[q][p] = 0;
            for (let r = 0; r < 3; r++) {
              if (r !== p && r !== q) {
                const Arp = A[r][p];
                const Arq = A[r][q];
                A[r][p] = A[p][r] = c * Arp - s * Arq;
                A[r][q] = A[q][r] = s * Arp + c * Arq;
              }
              const Vrp = V[r][p];
              const Vrq = V[r][q];
              V[r][p] = c * Vrp - s * Vrq;
              V[r][q] = s * Vrp + c * Vrq;
            }
          }
          let minIdx = 0;
          if (A[1][1] < A[minIdx][minIdx]) minIdx = 1;
          if (A[2][2] < A[minIdx][minIdx]) minIdx = 2;
          return [V[0][minIdx], V[1][minIdx], V[2][minIdx]];
        };

        const tmpMatToRoot = new THREE.Matrix4();
        const tmpV = new THREE.Vector3();
        const measureSectorSpread = (
          pts: Float32Array,
          count: number,
          mx: number,
          my: number,
          mz: number,
          qRot: THREE.Quaternion | null,
        ): number => {
          const bins = new Float64Array(36);
          const v = new THREE.Vector3();
          for (let i = 0; i < count; i++) {
            v.set(pts[i * 3] - mx, pts[i * 3 + 1] - my, pts[i * 3 + 2] - mz);
            if (qRot) v.applyQuaternion(qRot);
            const r = Math.hypot(v.y, v.z);
            const bi = Math.min(
              35,
              Math.max(0, Math.floor(((Math.atan2(v.z, v.y) + Math.PI) / (2 * Math.PI)) * 36)),
            );
            if (r > bins[bi]) bins[bi] = r;
          }
          let minB = Infinity;
          let maxB = -Infinity;
          let filled = 0;
          for (let b = 0; b < 36; b++) {
            if (bins[b] > 0) {
              filled++;
              if (bins[b] < minB) minB = bins[b];
              if (bins[b] > maxB) maxB = bins[b];
            }
          }
          return filled >= 24 ? maxB - minB : Infinity;
        };

        let bestAxis: THREE.Vector3 | null = null;
        let bestScore = -Infinity;
        let bestTireCenter: THREE.Vector3 | null = null;
        let bestTireRadius = 0;

        for (const cm of wheelMeshes) {
          const posAttr = cm.geometry.attributes.position as THREE.BufferAttribute;
          const n = posAttr.count;
          if (n < 48) continue;
          const mName = cm.name || '';
          const step = Math.max(1, Math.floor(n / 2000));
          const sampleCount = Math.ceil(n / step);
          const pts = new Float32Array(sampleCount * 3);
          tmpMatToRoot.multiplyMatrices(_rootInv, cm.matrixWorld);

          let mx = 0;
          let my = 0;
          let mz = 0;
          let sIdx = 0;
          for (let i = 0; i < n; i += step) {
            tmpV.fromBufferAttribute(posAttr, i).applyMatrix4(tmpMatToRoot);
            pts[sIdx * 3] = tmpV.x;
            pts[sIdx * 3 + 1] = tmpV.y;
            pts[sIdx * 3 + 2] = tmpV.z;
            mx += tmpV.x;
            my += tmpV.y;
            mz += tmpV.z;
            sIdx++;
          }
          if (sIdx < 48) continue;
          mx /= sIdx;
          my /= sIdx;
          mz /= sIdx;

          const C = [
            [0, 0, 0],
            [0, 0, 0],
            [0, 0, 0],
          ];
          let minY = Infinity;
          let maxY = -Infinity;
          let minZ = Infinity;
          let maxZ = -Infinity;
          for (let i = 0; i < sIdx; i++) {
            const x = pts[i * 3];
            const y = pts[i * 3 + 1];
            const z = pts[i * 3 + 2];
            const dx = x - mx;
            const dy = y - my;
            const dz = z - mz;
            C[0][0] += dx * dx;
            C[0][1] += dx * dy;
            C[0][2] += dx * dz;
            C[1][1] += dy * dy;
            C[1][2] += dy * dz;
            C[2][2] += dz * dz;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            if (z < minZ) minZ = z;
            if (z > maxZ) maxZ = z;
          }
          C[1][0] = C[0][1];
          C[2][0] = C[0][2];
          C[2][1] = C[1][2];

          const wY = maxY - minY;
          const wZ = maxZ - minZ;
          const approxR = Math.max(wY, wZ) * 0.5;
          if (approxR < 0.14 || Math.abs(wY - wZ) > approxR * 0.25) continue;

          const [ex, ey, ez] = symEig3Smallest(C);
          const ax = new THREE.Vector3(ex, ey, ez).normalize();
          if (ax.x < 0) ax.negate();
          const angDeg = Math.acos(Math.min(1, Math.max(-1, ax.x))) * (180 / Math.PI);
          if (angDeg < 0.35 || angDeg > 12.0 || ax.x < 0.94) continue;

          const targetAxis = new THREE.Vector3(1, 0, 0);
          const qTest = new THREE.Quaternion().setFromUnitVectors(ax, targetAxis);
          const spreadBefore = measureSectorSpread(pts, sIdx, mx, my, mz, null);
          const spreadAfter = measureSectorSpread(pts, sIdx, mx, my, mz, qTest);

          const isNamedTire = /^(tire_tread|tire_stripe)$/i.test(mName);
          const improvesRoundness =
            Number.isFinite(spreadAfter) &&
            (spreadAfter < spreadBefore * 0.96 || (isNamedTire && spreadAfter <= 0.004 * approxR));
          if (!improvesRoundness) continue;

          const relRoundness = 1 - Math.min(1, spreadAfter / Math.max(1e-4, approxR));
          const improvement = Math.max(0, spreadBefore - spreadAfter) / Math.max(1e-4, approxR);
          const score =
            (isNamedTire ? 10 : 0) +
            relRoundness * 6 +
            improvement * 20 +
            (approxR > 0.25 ? 2 : 0) +
            Math.min(2, sIdx / 1000);
          if (score > bestScore) {
            bestScore = score;
            bestAxis = ax.clone();
            if (approxR > bestTireRadius) {
              bestTireRadius = approxR;
              bestTireCenter = new THREE.Vector3(mx, my, mz);
            }
          }
        }

        if (bestAxis) {
          const targetAxis = new THREE.Vector3(Math.sign(bestAxis.x) || 1, 0, 0);
          tmpFixRootQuat.setFromUnitVectors(bestAxis, targetAxis);
          wheelObj.updateMatrixWorld(true);
          wheelObj.getWorldQuaternion(tmpNodeWorldQuat);
          tmpNewWorldQuat
            .copy(rootWorldQuat)
            .multiply(tmpFixRootQuat)
            .multiply(rootWorldQuatInv)
            .multiply(tmpNodeWorldQuat);
          if (wheelObj.parent) {
            wheelObj.parent.getWorldQuaternion(tmpParentWorldQuat);
            wheelObj.quaternion.copy(tmpParentWorldQuat.invert()).multiply(tmpNewWorldQuat);
          } else {
            wheelObj.quaternion.copy(tmpNewWorldQuat);
          }
          wheelObj.updateMatrixWorld(true);
          if (isSpinNode && bestTireCenter) {
            const newAxleWorld = new THREE.Vector3();
            wheelObj.getWorldPosition(newAxleWorld);
            wCenter = root.worldToLocal(newAxleWorld);
          }
        }
      }

      root.updateMatrixWorld(true);
      wBox = computeExactVertexBox(wheelObj);

      if (isSpinNode) {
        const invWheelInRoot = new THREE.Matrix4()
          .multiplyMatrices(_rootInv, wheelObj.matrixWorld)
          .invert();
        const wheelWorldScale = wheelObj.getWorldScale(new THREE.Vector3());
        const avgScaleY = Math.max(0.01, Math.abs(wheelWorldScale.y));
        const avgScaleZ = Math.max(0.01, Math.abs(wheelWorldScale.z));
        // Scale tire/rim detection thresholds by world scale (e.g. VEHICLE_WORLD_SCALE = 1.78
        // turns a 0.372m Challenger tire into a 0.661m wheel, which previously failed a 0.65m cap
        // and fell back to the 0.356m brake disc radius — sinking the car ~33cm underground!).
        const scaleMul = Math.max(1.0, Math.max(avgScaleY, avgScaleZ));
        const minTireR = 0.28 * scaleMul;
        const minPartR = 0.14 * scaleMul;
        const maxTireR = 0.68 * scaleMul;
        const maxRimDiff = 0.08 * scaleMul;

        // Re-center ALL off-axis wheel/rim/tire sub-meshes (e.g. Hellcat front rim/tire shifted by (0, +0.40, -0.37)
        // or millimeter rim/tire offsets) strictly in root space onto wCenter's Y/Z axle centerline.
        let bestRadius = 0;
        let tireOuterLocalX = 0;
        const candidateMeshes: THREE.Mesh[] = [];
        wheelObj.traverse((child) => {
          const cm = child as THREE.Mesh;
          if (!cm.isMesh || !cm.geometry) return;
          candidateMeshes.push(cm);
        });

        const tmpParentInRootInv = new THREE.Matrix4();
        for (const cm of candidateMeshes) {
          const mBoxR = computeExactVertexBox(cm);
          if (mBoxR.isEmpty()) continue;
          const mCenterR = mBoxR.getCenter(new THREE.Vector3());
          const mCenterLocal = mCenterR.clone().applyMatrix4(invWheelInRoot);
          const mSizeR = mBoxR.getSize(new THREE.Vector3());
          const rY = mSizeR.y * 0.5;
          const rZ = mSizeR.z * 0.5;
          const maxR = Math.max(rY, rZ);
          const radialOffset = Math.hypot(
            (mCenterR.y - wCenter.y),
            (mCenterR.z - wCenter.z),
          );
          const looksLikeRimOrTire =
            Math.abs(rY - rZ) < maxRimDiff && maxR >= minPartR && maxR <= maxTireR;
          const looksLikeFullTire =
            Math.abs(rY - rZ) < maxRimDiff && maxR >= minTireR && maxR <= maxTireR;

          // Only re-center genuinely detached/mis-exported sub-meshes far off the axle centerline
          // (e.g. un-offset outer rims > 8cm off-axis). Never shift concentric rim spokes/discs/rings
          // by a few millimeters, which pushes asymmetric spoke geometry off-axis and creates wobble!
          if (looksLikeRimOrTire && radialOffset > 0.08 * scaleMul) {
            const shiftTarget: THREE.Object3D =
              cm.parent && cm.parent !== wheelObj && cm.parent.children.length === 1 ? cm.parent : cm;
            const shiftParent = shiftTarget.parent ?? wheelObj;
            shiftParent.updateMatrixWorld(true);
            tmpParentInRootInv.multiplyMatrices(_rootInv, shiftParent.matrixWorld).invert();
            const originP = wCenter.clone().applyMatrix4(tmpParentInRootInv);
            const centerP = mCenterR.clone().applyMatrix4(tmpParentInRootInv);
            shiftTarget.position.y -= centerP.y - originP.y;
            shiftTarget.position.z -= centerP.z - originP.z;
            shiftTarget.updateMatrixWorld(true);
          }

          if (looksLikeFullTire && maxR > bestRadius) {
            bestRadius = maxR;
          }
          void mCenterLocal;
          const mName = cm.name || '';
          if (looksLikeFullTire && !/^(tire_stripe|tire_tread)$/i.test(mName)) {
            const lBox = new THREE.Box3().setFromBufferAttribute(
              cm.geometry.attributes.position as THREE.BufferAttribute,
            );
            const absX = Math.max(Math.abs(lBox.min.x), Math.abs(lBox.max.x));
            if (absX > tireOuterLocalX) {
              tireOuterLocalX = absX;
            }
          }
        }

        // Align thin sidewall stripe flush onto actual tire outer sidewall & center tread symmetrically.
        // Determine whether wheelObj local +X faces outward from chassis centerline in root space.
        const wheelLocalPlusXRoot = new THREE.Vector3(1, 0, 0)
          .applyQuaternion(wheelObj.getWorldQuaternion(new THREE.Quaternion()))
          .applyQuaternion(rootWorldQuatInv);
        const wheelLocalPlusXFacesOutward =
          Math.abs(wCenter.x) > 0.05
            ? wheelLocalPlusXRoot.x * Math.sign(wCenter.x) >= 0
            : def.label === 'fl' || def.label === 'rl';

        for (const cm of candidateMeshes) {
          const mName = cm.name || '';
          if (/^tire_stripe$/i.test(mName) && cm.geometry?.attributes?.position) {
            const posAttr = cm.geometry.attributes.position as THREE.BufferAttribute;
            const sBox = new THREE.Box3().setFromBufferAttribute(posAttr);
            const stripeLocalX = Math.max(Math.abs(sBox.min.x), Math.abs(sBox.max.x));
            if (stripeLocalX > 0.05 && tireOuterLocalX > 0.05) {
              const targetX = tireOuterLocalX - 0.0015;
              cm.scale.x = Math.abs(cm.scale.x || 1) * (targetX / stripeLocalX);
            } else {
              cm.scale.x = Math.abs(cm.scale.x || 1);
            }
            cm.rotation.y = wheelLocalPlusXFacesOutward ? 0 : Math.PI;
            cm.updateMatrixWorld(true);
          } else if (/^tire_tread$/i.test(mName) && cm.geometry?.attributes?.position) {
            const posAttr = cm.geometry.attributes.position as THREE.BufferAttribute;
            const tBox = new THREE.Box3().setFromBufferAttribute(posAttr);
            const treadCenterX = (tBox.min.x + tBox.max.x) * 0.5;
            if (!wheelLocalPlusXFacesOutward) {
              cm.rotation.y = Math.PI;
              cm.position.x = treadCenterX;
            } else {
              cm.rotation.y = 0;
              cm.position.x = -treadCenterX;
            }
            cm.updateMatrixWorld(true);
          }
        }

        // Recompute bounds after any sub-mesh re-centering & sidewall alignment
        root.updateMatrixWorld(true);
        wBox = computeExactVertexBox(wheelObj);
        if (bestRadius >= 0.24 * scaleMul) {
          radius = bestRadius;
        } else {
          radius = Math.max(0.24 * scaleMul, Math.min(wBox.max.y - wBox.min.y, wBox.max.z - wBox.min.z) * 0.5);
        }
        void avgScaleZ;
        globalWheelBottomY = Math.min(globalWheelBottomY, wCenter.y - radius);
        wheelBottoms[def.label] = wCenter.y - radius;
      } else {
        wCenter = wBox.getCenter(new THREE.Vector3());
        radius = Math.max(0.24, (wBox.max.y - wBox.min.y) * 0.5);
        globalWheelBottomY = Math.min(globalWheelBottomY, wBox.min.y);
        wheelBottoms[def.label] = wBox.min.y;
      }

      minWheelRadius = Math.min(minWheelRadius, radius);

      const steerPivot = new THREE.Group();
      steerPivot.name = `WheelSteerPivot_${def.label}`;
      steerPivot.position.copy(wCenter);
      steerPivot.rotation.set(0, 0, 0, 'YXZ');

      const spinPivot = new THREE.Group();
      spinPivot.name = `WheelSpinPivot_${def.label}`;
      spinPivot.rotation.set(0, 0, 0, 'XYZ');
      spinPivot.scale.setScalar(1);
      steerPivot.add(spinPivot);

      root.add(steerPivot);
      root.updateMatrixWorld(true);

      spinPivot.attach(wheelObj);
      for (const cal of caliperObjs) {
        steerPivot.attach(cal);
      }

      wheels[def.label] = {
        label: def.label,
        steerPivot,
        spinPivot,
        basePos: wCenter.clone(),
        radius,
        halfWidth: clampHalfWidth(wBox),
        shockOffset: 0,
        shockVel: 0,
        isBoneRig: false,
      };
    }
  }

  // Level minor per-wheel GLB export height discrepancies so all 4 tires touch y = 0 evenly
  if (Number.isFinite(globalWheelBottomY)) {
    const levelClamp = 0.04 * Math.max(1, VEHICLE_WORLD_SCALE);
    for (const key of ['fl', 'fr', 'rl', 'rr'] as const) {
      const unit = wheels[key];
      const by = wheelBottoms[key];
      if (unit && typeof by === 'number' && Number.isFinite(by)) {
        unit.restBottomOffset = Math.max(-levelClamp, Math.min(levelClamp, globalWheelBottomY - by));
      }
    }
  }

  root.updateMatrixWorld(true);
  const steeringWheelBone = findNodeMatching(model, STEERING_WHEEL_BONE_REGEX);
  const steeringWheelBaseQuat = steeringWheelBone?.quaternion.clone() ?? null;
  const steeringWheelAxis = new THREE.Vector3(0, 0, 1);
  if (steeringWheelBone) {
    const swInv = steeringWheelBone.matrixWorld.clone().invert();
    const swOrigin = new THREE.Vector3(0, 0, 0).applyMatrix4(swInv);
    const swFwd = new THREE.Vector3(0, 0, -1).applyMatrix4(swInv).sub(swOrigin).normalize();
    const ax = Math.abs(swFwd.x);
    const ay = Math.abs(swFwd.y);
    const az = Math.abs(swFwd.z);
    if (ax >= ay && ax >= az) {
      steeringWheelAxis.set(Math.sign(swFwd.x) || 1, 0, 0);
    } else if (ay >= ax && ay >= az) {
      steeringWheelAxis.set(0, Math.sign(swFwd.y) || 1, 0);
    } else {
      steeringWheelAxis.set(0, 0, Math.sign(swFwd.z) || 1);
    }
  }

  const bodyBone = findNodeMatching(model, /^Animate_Body_33$/i);
  const bodyBoneBasePos = bodyBone?.position.clone() ?? null;
  const bodyBoneBaseQuat = bodyBone?.quaternion.clone() ?? null;

  const doorLeftBone = findNodeMatching(model, /^Animate_Door_FrontLeft_1/i);
  const doorLeftBaseQuat = doorLeftBone?.quaternion.clone() ?? null;
  const doorRightBone = findNodeMatching(model, /^Animate_Door_FrontRight_1/i);
  const doorRightBaseQuat = doorRightBone?.quaternion.clone() ?? null;

  const extraDoors: ArticulatedDoorUnit[] = [];
  if (!doorLeftBone && !doorRightBone) {
    const doorDefs: Array<{ pat: RegExp; openAngle: number; sideHint: -1 | 1 }> = [
      { pat: /^Door_FrontLeft$/i, openAngle: -1.05, sideHint: -1 },
      { pat: /^Door_RearLeft$/i, openAngle: -0.96, sideHint: -1 },
      { pat: /^Door_FrontRight$/i, openAngle: 1.05, sideHint: 1 },
      { pat: /^Door_RearRight$/i, openAngle: 0.96, sideHint: 1 },
      // Polestar 4 2026 door dummy pivots
      { pat: /^Dummy_Front_Left/i, openAngle: -0.98, sideHint: -1 },
      { pat: /^Dummy_Rear_Left/i, openAngle: -0.90, sideHint: -1 },
      { pat: /^Dummy_Front_Right/i, openAngle: 0.98, sideHint: 1 },
      { pat: /^Dummy_Rear_Right/i, openAngle: 0.90, sideHint: 1 },
      // 2018 Dodge Challenger SRT Demon & BMW M2 Competition native door pivots (exact GLB keyframe signs)
      { pat: /^pivot_doorL$/i, openAngle: 1.12, sideHint: -1 },
      { pat: /^pivot_doorR$/i, openAngle: -1.12, sideHint: 1 },
      { pat: /^DOOR_L$/i, openAngle: 1.05, sideHint: -1 },
      { pat: /^DOOR_R$/i, openAngle: -1.05, sideHint: 1 },
      // Generic custom uploaded GLBs
      { pat: /^(door_fl|fl_door|door_front_left|front_left_door|left_door|driver_door)$/i, openAngle: -1.0, sideHint: -1 },
      { pat: /^(door_fr|fr_door|door_front_right|front_right_door|right_door|passenger_door)$/i, openAngle: 1.0, sideHint: 1 },
      { pat: /^(door_rl|rl_door|door_rear_left|rear_left_door)$/i, openAngle: -0.92, sideHint: -1 },
      { pat: /^(door_rr|rr_door|door_rear_right|rear_right_door)$/i, openAngle: 0.92, sideHint: 1 },
    ];
    const seenDoorObjs = new Set<THREE.Object3D>();
    const rootInvMat = root.matrixWorld.clone().invert();
    const doorRootPos = new THREE.Vector3();
    for (const dd of doorDefs) {
      const doorObj = findNodeMatching(model, dd.pat);
      if (!doorObj || seenDoorObjs.has(doorObj)) continue;
      seenDoorObjs.add(doorObj);
      const dInv = doorObj.matrixWorld.clone().invert();
      const dO = new THREE.Vector3(0, 0, 0).applyMatrix4(dInv);
      const dU = new THREE.Vector3(0, 1, 0).applyMatrix4(dInv);
      const localAxis = dU.sub(dO).normalize();
      // Compute actual physical door side in root local space so +Z-forward GLBs rotated PI never swap L/R doors
      doorObj.getWorldPosition(doorRootPos).applyMatrix4(rootInvMat);
      const physicalSideHint: -1 | 1 =
        Math.abs(doorRootPos.x) > 0.15 ? (doorRootPos.x < 0 ? -1 : 1) : dd.sideHint;
      const isFront = !/rear|rl|rr/i.test(dd.pat.source);
      extraDoors.push({
        bone: doorObj,
        baseQuat: doorObj.quaternion.clone(),
        localAxis: localAxis.lengthSq() > 0.01 ? localAxis : new THREE.Vector3(0, 1, 0),
        angleRad: dd.openAngle,
        sideHint: physicalSideHint,
        isFront,
      });
    }
  }

  let hoodBone =
    findNodeMatching(model, /^Animate_Hood_1_/i) ??
    findNodeMatching(model, /^pivot_hood$/i);
  let hoodBaseQuat: THREE.Quaternion | null = hoodBone?.quaternion.clone() ?? null;
  const hoodLocalAxis = new THREE.Vector3(1, 0, 0);
  let hoodAngleSign = -1;

  if (!hoodBone) {
    const bonnetNode = findNodeMatching(model, /^(bonnet|hood|frunk)(_.*)?$/i);
    if (bonnetNode && bonnetNode.parent && !/hood_rock|hood_rod|hood_piston|object_\d+_hood/i.test(bonnetNode.name || '')) {
      root.updateMatrixWorld(true);
      const bBox = new THREE.Box3().setFromObject(bonnetNode);
      if (!bBox.isEmpty()) {
        const centerW = bBox.getCenter(new THREE.Vector3());
        // Rear windshield edge (+Z in root space) acts as hinge so the front nose (-Z) pivots upward (+Y)
        const hingeW = new THREE.Vector3(centerW.x, bBox.max.y - 0.015, bBox.max.z);
        const parentNode = bonnetNode.parent;
        const hingeLocal = parentNode.worldToLocal(hingeW.clone());
        const hingeGroup = new THREE.Group();
        hingeGroup.name = 'ProceduralHoodHinge';
        hingeGroup.position.copy(hingeLocal);
        parentNode.add(hingeGroup);
        root.updateMatrixWorld(true);
        hingeGroup.attach(bonnetNode);
        root.updateMatrixWorld(true);

        const hingeInv = hingeGroup.matrixWorld.clone().invert();
        const oLoc = new THREE.Vector3(0, 0, 0).applyMatrix4(root.matrixWorld).applyMatrix4(hingeInv);
        const rLoc = new THREE.Vector3(1, 0, 0).applyMatrix4(root.matrixWorld).applyMatrix4(hingeInv);
        const rightAxis = rLoc.sub(oLoc);
        if (rightAxis.lengthSq() > 1e-6) {
          hoodLocalAxis.copy(rightAxis.normalize());
        }
        hoodAngleSign = 1;
        hoodBone = hingeGroup;
        hoodBaseQuat = hingeGroup.quaternion.clone();
      }
    }
  }

  const trunkBone =
    findNodeMatching(model, /^Animate_Trunk_Hinge_1/i) ??
    findNodeMatching(model, /^BootDoor_dummy006/i) ??
    findNodeMatching(model, /^pivot_trunk$/i) ??
    findNodeMatching(model, /^(trunk|boot|tailgate)(_hinge|_door)?$/i);
  const trunkBaseQuat = trunkBone?.quaternion.clone() ?? null;

  const wingBone = findNodeMatching(model, /(active_spoiler|aero_wing|rear_wing|spoiler_blade|WING_REAR_2|WING_REAR_1)/i);
  const wingBasePos = wingBone?.position.clone() ?? null;
  const wingBaseQuat = wingBone?.quaternion.clone() ?? null;

  const roofBone = findNodeMatching(model, /(convertible_roof|soft_top|roof_open|hardtop_roof)/i);
  const roofBaseScale = roofBone?.scale.clone() ?? null;

  return {
    wheels,
    minWheelRadius,
    globalWheelBottomY,
    usesBoneRig,
    steeringWheelBone,
    steeringWheelBaseQuat,
    steeringWheelAxis,
    bodyBone,
    bodyBoneBasePos,
    bodyBoneBaseQuat,
    doorLeftBone,
    doorLeftBaseQuat,
    doorRightBone,
    doorRightBaseQuat,
    extraDoors,
    hoodBone,
    hoodBaseQuat,
    hoodLocalAxis,
    hoodAngleSign,
    trunkBone,
    trunkBaseQuat,
    wingBone,
    wingBasePos,
    wingBaseQuat,
    roofBone,
    roofBaseScale,
  };
}

export interface VehicleLightsController {
  apply: (
    lowBeam: boolean,
    highBeam: boolean,
    braking: boolean,
    engineRunning: boolean,
    reversing: boolean,
    leftSignalBlink: boolean,
    rightSignalBlink: boolean,
  ) => void;
}

/**
 * Shared light controller handling both BMW M2 CS split-shader `LightA`/`GlassRed`
 * and Honda Civic Type R (FD2) discrete `Light_*` scale-toggled emissive nodes.
 */
export function setupVehicleLightsController(root: THREE.Object3D): VehicleLightsController {
  root.updateMatrixWorld(true);
  const carRootInv = root.matrixWorld.clone().invert();
  const rootInvUniform = { value: carRootInv };
  const frontLightUniform = { value: new THREE.Color(0x000000) };
  const rearLightUniform = { value: new THREE.Color(0x000000) };
  const leftTurnUniform = { value: 0 };
  const rightTurnUniform = { value: 0 };
  const polestarHeadUniform = { value: new THREE.Color(0x000000) };
  const polestarRearUniform = { value: new THREE.Color(0x000000) };

  const frontLightMats: THREE.MeshStandardMaterial[] = [];
  const trunkRearMats: THREE.MeshStandardMaterial[] = [];
  const brakeLightMats: THREE.MeshStandardMaterial[] = [];
  const tailGlassMats: THREE.MeshStandardMaterial[] = [];
  const leftTurnMats: THREE.MeshStandardMaterial[] = [];
  const rightTurnMats: THREE.MeshStandardMaterial[] = [];
  const reverseLightMats: THREE.MeshStandardMaterial[] = [];

  const hondaHeadNodes: THREE.Object3D[] = [];
  const hondaHeadMats: THREE.MeshStandardMaterial[] = [];
  const hondaBrakeNodes: THREE.Object3D[] = [];
  const hondaBrakeMats: THREE.MeshStandardMaterial[] = [];
  const hondaReverseNodes: THREE.Object3D[] = [];
  const hondaReverseMats: THREE.MeshStandardMaterial[] = [];
  const hondaLeftTurnNodes: THREE.Object3D[] = [];
  const hondaRightTurnNodes: THREE.Object3D[] = [];
  const hondaTurnMats: THREE.MeshStandardMaterial[] = [];

  // Dodge Challenger SRT Hellcat scale-toggled built-in light overlays (head_ON, tail_ON, ind_ON)
  const dodgeHeadOnFrontNodes: THREE.Object3D[] = [];
  const dodgeHeadOnFrontMats: THREE.MeshStandardMaterial[] = [];
  const dodgeHeadOnRearNodes: THREE.Object3D[] = [];
  const dodgeHeadOnRearMats: THREE.MeshStandardMaterial[] = [];
  const dodgeTailOnNodes: THREE.Object3D[] = [];
  const dodgeTailOnMats: THREE.MeshStandardMaterial[] = [];
  const dodgeIndOnNodes: THREE.Object3D[] = [];
  const dodgeIndOnMats: THREE.MeshStandardMaterial[] = [];

  const polestarSideLightMats: THREE.MeshStandardMaterial[] = [];
  const polestarHeadFallbackMats: THREE.MeshStandardMaterial[] = [];
  const polestarRearFallbackMats: THREE.MeshStandardMaterial[] = [];
  const polestarSplitMatCache = new WeakMap<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();

  const pushUniqueMat = (
    list: THREE.MeshStandardMaterial[],
    mat: THREE.MeshStandardMaterial,
    linkDiffuseMap = false,
  ) => {
    if (linkDiffuseMap && mat.map && !mat.emissiveMap) {
      mat.emissiveMap = mat.map;
    }
    if (!list.includes(mat)) list.push(mat);
  };

  // Wraps any front or rear light material with root-space X side-splitting so Left/Right/Hazard
  // blink amber natively inside the car's REAL light assemblies (no fake boxes/spheres).
  const getSplitRootXLightMat = (
    std: THREE.MeshStandardMaterial,
    zone: 'front' | 'rear',
  ): THREE.MeshStandardMaterial => {
    const cached = polestarSplitMatCache.get(std);
    if (cached) return cached;
    const splitMat = std.clone();
    splitMat.emissive.setHex(0xffffff);
    splitMat.emissiveIntensity = 1.0;
    const isFront = zone === 'front';
    splitMat.onBeforeCompile = (shader) => {
      shader.uniforms.uCarRootInv = rootInvUniform;
      shader.uniforms.uZoneGlow = isFront ? polestarHeadUniform : polestarRearUniform;
      shader.uniforms.uLeftTurn = leftTurnUniform;
      shader.uniforms.uRightTurn = rightTurnUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform mat4 uCarRootInv;\nvarying float vRootCarX;\nvarying float vRootCarZ;',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvec4 _rcp = uCarRootInv * modelMatrix * vec4(transformed, 1.0);\nvRootCarX = _rcp.x;\nvRootCarZ = _rcp.z;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying float vRootCarX;\nvarying float vRootCarZ;\nuniform vec3 uZoneGlow;\nuniform float uLeftTurn;\nuniform float uRightTurn;',
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#ifdef USE_EMISSIVEMAP
            vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
            totalEmissiveRadiance *= max(emissiveColor.rgb, vec3(0.45));
          #endif
          float _outerMask = smoothstep(0.36, 0.56, abs(vRootCarX));
          float _turnAmt = vRootCarX < -0.32 ? uLeftTurn : (vRootCarX > 0.32 ? uRightTurn : 0.0);
          float _turnOn = _turnAmt * _outerMask;
          vec3 _baseCol = uZoneGlow * (1.0 - 0.85 * _turnOn);
          vec3 _amberCol = vec3(4.2, 1.75, 0.06) * _turnOn;
          totalEmissiveRadiance = _baseCol + _amberCol;`,
        );
    };
    splitMat.customProgramCacheKey = () => `car_rootx_light_split_${zone}_v1`;
    polestarSplitMatCache.set(std, splitMat);
    return splitMat;
  };

  root.traverse((obj) => {
    const rawName = obj.name || '';
    const nodeName = rawName.toLowerCase();

    // Check Honda FD2 discrete light nodes (`Light_Head_L/R`, `Light_Brake_L/R`, `Light_Reverse_L/R`, `Light_Turn*_L/R`)
    const isHondaHeadNode = /^light_head_(l|r)$/i.test(rawName);
    const isHondaBrakeNode = /^light_brake_(l|r)$/i.test(rawName);
    const isHondaReverseNode = /^light_reverse_(l|r)$/i.test(rawName);
    const isHondaTurnLeftNode = /^light_turn(front|rear|side)_l$/i.test(rawName);
    const isHondaTurnRightNode = /^light_turn(front|rear|side)_r$/i.test(rawName);

    if (isHondaHeadNode) hondaHeadNodes.push(obj);
    if (isHondaBrakeNode) hondaBrakeNodes.push(obj);
    if (isHondaReverseNode) hondaReverseNodes.push(obj);
    if (isHondaTurnLeftNode) hondaLeftTurnNodes.push(obj);
    if (isHondaTurnRightNode) hondaRightTurnNodes.push(obj);

    const isDodgeHeadOn = /^head_on$/i.test(rawName);
    const isDodgeTailOn = /^tail_on$/i.test(rawName);
    const isDodgeIndOn = /^ind_on$/i.test(rawName);

    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const isAnyDodgeOverlay = isDodgeHeadOn || isDodgeTailOn || isDodgeIndOn;
    const isAnyHondaLight =
      isHondaHeadNode ||
      isHondaBrakeNode ||
      isHondaReverseNode ||
      isHondaTurnLeftNode ||
      isHondaTurnRightNode;
    if (!mesh.visible && !isAnyHondaLight && !isAnyDodgeOverlay) return;

    if (isAnyDodgeOverlay) {
      mesh.visible = false;
      mesh.scale.setScalar(0.0001);
      const dMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (let idx = 0; idx < dMats.length; idx++) {
        const std = dMats[idx] as THREE.MeshStandardMaterial;
        if (!std || !('emissive' in std)) continue;
        if (isDodgeIndOn) {
          // Split left/right amber pointers in car root space so ONLY the active side blinks
          const splitIndMat = std.clone();
          splitIndMat.emissive.setHex(0xffffff);
          splitIndMat.emissiveIntensity = 1.0;
          splitIndMat.onBeforeCompile = (shader) => {
            shader.uniforms.uCarRootInv = rootInvUniform;
            shader.uniforms.uLeftTurn = leftTurnUniform;
            shader.uniforms.uRightTurn = rightTurnUniform;
            shader.vertexShader = shader.vertexShader
              .replace(
                '#include <common>',
                '#include <common>\nuniform mat4 uCarRootInv;\nvarying float vSigCarX;',
              )
              .replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nvec4 _icp = uCarRootInv * modelMatrix * vec4(transformed, 1.0);\nvSigCarX = _icp.x;',
              );
            shader.fragmentShader = shader.fragmentShader
              .replace(
                '#include <common>',
                '#include <common>\nvarying float vSigCarX;\nuniform float uLeftTurn;\nuniform float uRightTurn;',
              )
              .replace(
                '#include <emissivemap_fragment>',
                'float _indOn = vSigCarX < -0.15 ? uLeftTurn : (vSigCarX > 0.15 ? uRightTurn : 0.0);\ntotalEmissiveRadiance = vec3(5.2, 2.2, 0.08) * _indOn;',
              );
          };
          splitIndMat.customProgramCacheKey = () => 'dodge_ind_on_split_v1';
          if (Array.isArray(mesh.material)) {
            mesh.material[idx] = splitIndMat;
          } else {
            mesh.material = splitIndMat;
          }
          dodgeIndOnNodes.push(mesh);
          pushUniqueMat(dodgeIndOnMats, splitIndMat);
        } else if (isDodgeTailOn) {
          std.emissive.setHex(0x000000);
          std.emissiveIntensity = 0;
          dodgeTailOnNodes.push(mesh);
          pushUniqueMat(dodgeTailOnMats, std);
        } else if (isDodgeHeadOn) {
          // Node [132] is red rear overlay (emissive g < 0.25), node [133] is warm white front overlay
          const isRedOverlay = std.emissive.r > 0.4 && std.emissive.g < 0.25;
          const zoneMat = std.clone();
          zoneMat.emissive.setHex(0x000000);
          zoneMat.emissiveIntensity = 0;
          zoneMat.onBeforeCompile = (shader) => {
            shader.uniforms.uCarRootInv = rootInvUniform;
            shader.uniforms.uZoneGlow = isRedOverlay ? rearLightUniform : frontLightUniform;
            shader.vertexShader = shader.vertexShader
              .replace(
                '#include <common>',
                '#include <common>\nuniform mat4 uCarRootInv;\nvarying float vHeadCarZ;',
              )
              .replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nvec4 _hcp = uCarRootInv * modelMatrix * vec4(transformed, 1.0);\nvHeadCarZ = _hcp.z;',
              );
            shader.fragmentShader = shader.fragmentShader
              .replace(
                '#include <common>',
                '#include <common>\nvarying float vHeadCarZ;\nuniform vec3 uZoneGlow;',
              )
              .replace(
                '#include <emissivemap_fragment>',
                isRedOverlay
                  ? 'float _zMask = step(0.45, vHeadCarZ);\ntotalEmissiveRadiance = uZoneGlow * _zMask;'
                  : 'float _zMask = step(0.45, -vHeadCarZ);\ntotalEmissiveRadiance = uZoneGlow * _zMask;',
              );
          };
          zoneMat.customProgramCacheKey = () => (isRedOverlay ? 'dodge_head_on_rear_v1' : 'dodge_head_on_front_v1');
          if (Array.isArray(mesh.material)) {
            mesh.material[idx] = zoneMat;
          } else {
            mesh.material = zoneMat;
          }
          if (isRedOverlay) {
            dodgeHeadOnRearNodes.push(mesh);
            pushUniqueMat(dodgeHeadOnRearMats, zoneMat);
          } else {
            dodgeHeadOnFrontNodes.push(mesh);
            pushUniqueMat(dodgeHeadOnFrontMats, zoneMat);
          }
        }
      }
      return;
    }

    const box = new THREE.Box3().setFromObject(mesh);
    const centerX = box.isEmpty() ? 0 : (box.min.x + box.max.x) * 0.5;
    const centerZ = box.isEmpty() ? 0 : (box.min.z + box.max.z) * 0.5;
    const spanX = box.isEmpty() ? 0 : box.max.x - box.min.x;
    const spanZ = box.isEmpty() ? 0 : box.max.z - box.min.z;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (let idx = 0; idx < mats.length; idx++) {
      const m = mats[idx];
      const std = m as THREE.MeshStandardMaterial;
      if (!std || !('emissive' in std)) continue;
      const matName = (std.name || '').toLowerCase();

      // CRITICAL: Never allow body paint, carbon, metal, interior, wheel, tire, grille, badge,
      // or window materials to be hijacked into headlight/taillight/signal emissive arrays.
      // (Fixes Hellcat Upgrade_Headlight_Brows sharing Paint_Material1 and turning the whole car white!)
      const isDefinitelyNonLightMat =
        /paint|bodycolor|exterior|carpaint|carbon|steel|exhaust|metal|chrome|caliper|calliper|wheel|tire|tyre|rubber|interior|leather|alcantara|carpet|fabric|seat|dash|grille|badge|plate|window|tilling|base_material|fire_|flame_/i.test(
          matName,
        );
      if (isDefinitelyNonLightMat) continue;

      const isInsideUpgradePart = hasAncestorNamed(mesh, /^(Upgrade_|SWAP_|WIDEBODY)/i, 4);
      const isExplicitLightMat = /light|lamp|drl|head|tail|brake|reverse|blinker|indicator|signal|led|glow|emiss|glassred|red_glass|orange_glass|amber/i.test(
        matName,
      );
      if (isInsideUpgradePart && !isExplicitLightMat) continue;

      const isPaintedTrimNode =
        /brow|eyebrow|eyelid|housing|bezel|surround|frame|trim|cover|bucket|shroud|mask|spoiler|bumper|fender|skirt|hood|trunk|door/i.test(
          nodeName,
        );
      const allowNodeNameLightMatch = !isPaintedTrimNode && !isInsideUpgradePart;

      if (isHondaHeadNode || matName === 'light_head_on') {
        pushUniqueMat(hondaHeadMats, std, true);
        continue;
      }
      if (isHondaBrakeNode || matName === 'light_brake_on') {
        pushUniqueMat(hondaBrakeMats, std, true);
        continue;
      }
      if (isHondaReverseNode || matName === 'light_reverse_on') {
        pushUniqueMat(hondaReverseMats, std, true);
        continue;
      }
      if (isHondaTurnLeftNode || isHondaTurnRightNode || matName === 'light_turn_on') {
        pushUniqueMat(hondaTurnMats, std, true);
        continue;
      }

      // Polestar 4 discrete front Dual-Blade lights, rear full-width lightbar & side/door ambient lights
      const isPolestarDoorLight =
        allowNodeNameLightMatch &&
        (/^doorlights\d+/i.test(rawName) || /mirrorlight|sidelight|doorlight/.test(nodeName));
      const isPolestarHeadGlow =
        matName === 'whiteglowfx' ||
        matName === 'clearglassglowfx_friendly' ||
        (allowNodeNameLightMatch && /^headlightglow/i.test(rawName));
      const isPolestarRearWhite = matName === 'whitetaillightglassemissive';
      const isPolestarRearGlow =
        matName === 'polestar_rendermaterial_redlight' ||
        matName === 'material_166__tinted' ||
        matName === 'material_2798__tinted' ||
        matName === 'redbumpplasticlightcase' ||
        (allowNodeNameLightMatch && /^rearlightglows/i.test(rawName)) ||
        (allowNodeNameLightMatch && /^rearredreflectivebreaklight/i.test(rawName));

      if (isPolestarDoorLight) {
        pushUniqueMat(polestarSideLightMats, std);
        continue;
      }
      if (isPolestarHeadGlow) {
        const splitMat = getSplitRootXLightMat(std, 'front');
        if (Array.isArray(mesh.material)) {
          mesh.material[idx] = splitMat;
        } else {
          mesh.material = splitMat;
        }
        continue;
      }
      if (isPolestarRearWhite) {
        pushUniqueMat(reverseLightMats, std);
        pushUniqueMat(polestarHeadFallbackMats, std);
        continue;
      }
      if (isPolestarRearGlow) {
        const splitMat = getSplitRootXLightMat(std, 'rear');
        if (Array.isArray(mesh.material)) {
          mesh.material[idx] = splitMat;
        } else {
          mesh.material = splitMat;
        }
        pushUniqueMat(polestarRearFallbackMats, std);
        continue;
      }

      // Discrete left/right indicator materials (e.g. BMW M2 Competition LIGHT_Indicator_L / LIGHT_Indicator_R)
      if (matName === 'light_indicator_l') {
        std.emissive.setHex(0x000000);
        std.emissiveIntensity = 0;
        pushUniqueMat(leftTurnMats, std, true);
        continue;
      }
      if (matName === 'light_indicator_r') {
        std.emissive.setHex(0x000000);
        std.emissiveIntensity = 0;
        pushUniqueMat(rightTurnMats, std, true);
        continue;
      }

      // Generic custom GLB turn signal / blinker / amber materials (incl. Dodge orange_glass)
      if (
        matName === 'signallight' ||
        matName === 'amber' ||
        matName === 'orange_glass' ||
        matName.includes('blinker') ||
        matName.includes('indicator') ||
        matName.includes('turn_signal') ||
        (allowNodeNameLightMatch &&
          (nodeName.includes('blinker') ||
            nodeName.includes('turn_signal') ||
            nodeName.includes('indicator_')))
      ) {
        if (spanX > 0.6) {
          const splitSigMat = std.clone();
          if (splitSigMat.map && !splitSigMat.emissiveMap) {
            splitSigMat.emissiveMap = splitSigMat.map;
          }
          splitSigMat.emissive.setHex(0xffffff);
          splitSigMat.emissiveIntensity = 1.0;
          splitSigMat.onBeforeCompile = (shader) => {
            shader.uniforms.uCarRootInv = rootInvUniform;
            shader.uniforms.uLeftTurn = leftTurnUniform;
            shader.uniforms.uRightTurn = rightTurnUniform;
            shader.vertexShader = shader.vertexShader
              .replace(
                '#include <common>',
                '#include <common>\nuniform mat4 uCarRootInv;\nvarying float vSigCarX;',
              )
              .replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nvec4 _scp = uCarRootInv * modelMatrix * vec4(transformed, 1.0);\nvSigCarX = _scp.x;',
              );
            shader.fragmentShader = shader.fragmentShader
              .replace(
                '#include <common>',
                '#include <common>\nvarying float vSigCarX;\nuniform float uLeftTurn;\nuniform float uRightTurn;',
              )
              .replace(
                '#include <emissivemap_fragment>',
                `#ifdef USE_EMISSIVEMAP
                  vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
                  totalEmissiveRadiance *= max(emissiveColor.rgb, vec3(0.45));
                #endif
                float sigActive = vSigCarX < -0.2 ? uLeftTurn : (vSigCarX > 0.2 ? uRightTurn : 0.0);
                totalEmissiveRadiance = vec3(4.2, 1.75, 0.06) * sigActive;`,
              );
          };
          splitSigMat.customProgramCacheKey = () => 'car_signal_split_rootx_v2';
          if (Array.isArray(mesh.material)) {
            mesh.material[idx] = splitSigMat;
          } else {
            mesh.material = splitSigMat;
          }
        } else {
          if (centerX < 0) {
            pushUniqueMat(leftTurnMats, std);
          } else {
            pushUniqueMat(rightTurnMats, std);
          }
        }
        continue;
      }

      if (matName === 'lighta') {
        if (
          nodeName === 'object_81' ||
          nodeName === 'object_105' ||
          (spanZ < 0.45 && Math.abs(centerZ) < 0.8)
        ) {
          std.emissive.setHex(0x000000);
          std.emissiveIntensity = 0;
          if (centerX < 0) {
            pushUniqueMat(leftTurnMats, std);
          } else {
            pushUniqueMat(rightTurnMats, std);
          }
          continue;
        }
        if (spanZ > 2.0) {
          const splitMat = std.clone();
          if (splitMat.map && !splitMat.emissiveMap) {
            splitMat.emissiveMap = splitMat.map;
          }
          splitMat.emissive.setHex(0xffffff);
          splitMat.emissiveIntensity = 1.0;
          splitMat.onBeforeCompile = (shader) => {
            shader.uniforms.uFrontLightGlow = frontLightUniform;
            shader.uniforms.uRearLightGlow = rearLightUniform;
            shader.uniforms.uLeftTurn = leftTurnUniform;
            shader.uniforms.uRightTurn = rightTurnUniform;
            shader.vertexShader = shader.vertexShader
              .replace(
                '#include <common>',
                '#include <common>\nvarying float vLightCarZ;\nvarying float vLightCarX;',
              )
              .replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nvLightCarZ = position.z;\nvLightCarX = position.x;',
              );
            shader.fragmentShader = shader.fragmentShader
              .replace(
                '#include <common>',
                '#include <common>\nvarying float vLightCarZ;\nvarying float vLightCarX;\nuniform vec3 uFrontLightGlow;\nuniform vec3 uRearLightGlow;\nuniform float uLeftTurn;\nuniform float uRightTurn;',
              )
              .replace(
                '#include <emissivemap_fragment>',
                `#ifdef USE_EMISSIVEMAP
                  vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
                  totalEmissiveRadiance *= max(emissiveColor.rgb, vec3(0.42));
                #endif
                vec3 zoneGlow = vLightCarZ > 0.45 ? uFrontLightGlow : (vLightCarZ < -0.45 ? uRearLightGlow : vec3(0.0));
                float isOuterEdge = step(0.50, abs(vLightCarX));
                float turnSide = vLightCarX > 0.50 ? uLeftTurn : (vLightCarX < -0.50 ? uRightTurn : 0.0);
                vec3 turnGlow = vec3(4.2, 1.75, 0.06) * (turnSide * isOuterEdge);
                totalEmissiveRadiance = totalEmissiveRadiance * zoneGlow + turnGlow;`,
              );
          };
          splitMat.customProgramCacheKey = () => 'bmw_lighta_split_v3';
          if (Array.isArray(mesh.material)) {
            mesh.material[idx] = splitMat;
          } else {
            mesh.material = splitMat;
          }
        } else {
          pushUniqueMat(trunkRearMats, std, true);
        }
      } else if (
        matName.includes('material_23') ||
        matName === 'light_glass' ||
        matName.includes('lighta_material') ||
        matName === 'headlight' ||
        matName === 'headlamp' ||
        matName === 'light_head' ||
        matName === 'light_drl' ||
        matName === 'drl' ||
        matName === 'lens' ||
        (allowNodeNameLightMatch &&
          (nodeName.includes('headlight') ||
            nodeName.includes('headlamp') ||
            nodeName.includes('drl') ||
            nodeName.includes('chassislight')))
      ) {
        // Clear any baked GLB emissive immediately so headlights/DRLs stay OFF until user toggles them
        std.emissive.setHex(0x000000);
        std.emissiveIntensity = 0;
        pushUniqueMat(frontLightMats, std, true);
      } else if (
        matName.includes('reverse') ||
        (allowNodeNameLightMatch && nodeName.includes('reverse_light'))
      ) {
        pushUniqueMat(reverseLightMats, std, true);
      } else if (
        matName === 'glassred' ||
        matName === 'red_glass' ||
        matName === 'brakelight' ||
        matName === 'tail' ||
        matName === 'taillamp' ||
        matName === 'light_tail' ||
        matName === 'light_tail_strip' ||
        matName === 'light_tail_lens' ||
        matName.includes('emiss_g')
      ) {
        pushUniqueMat(brakeLightMats, std);
      } else if (
        matName.includes('light_glass1') ||
        (allowNodeNameLightMatch &&
          (nodeName.includes('taillight') || nodeName.includes('taillamp')))
      ) {
        pushUniqueMat(tailGlassMats, std);
      }
    }
  });

  return {
    apply: (
      lowBeam,
      highBeam,
      braking,
      engineRunning,
      reversing,
      leftSignalBlink,
      rightSignalBlink,
    ) => {
      // Keep root inverse fresh when the car moves/rotates in the world!
      root.updateMatrixWorld();
      rootInvUniform.value.copy(root.matrixWorld).invert();

      const headlightsOn = lowBeam || highBeam;
      const frontMult = highBeam ? 6.8 : lowBeam ? 4.4 : 0;
      frontLightUniform.value.setHex(frontMult > 0 ? 0xfff8eb : 0x000000).multiplyScalar(frontMult);
      polestarHeadUniform.value
        .setHex(frontMult > 0 ? 0xf8fbff : 0x000000)
        .multiplyScalar(highBeam ? 6.2 : lowBeam ? 4.2 : 0);

      const rearMult = braking ? 5.2 : reversing ? 3.4 : headlightsOn ? 2.4 : 0;
      const rearHex = reversing && !braking ? 0xf8fafc : 0xff1a1a;
      rearLightUniform.value.setHex(rearMult > 0 ? rearHex : 0x000000).multiplyScalar(rearMult);

      const psRearOn = braking || headlightsOn;
      polestarRearUniform.value
        .setHex(psRearOn ? 0xff1616 : 0x1a0000)
        .multiplyScalar(braking ? 5.8 : headlightsOn ? 2.8 : 0.15);

      leftTurnUniform.value = leftSignalBlink ? 1 : 0;
      rightTurnUniform.value = rightSignalBlink ? 1 : 0;

      for (const mat of leftTurnMats) {
        mat.emissive.setHex(leftSignalBlink ? 0xff9500 : 0x000000);
        mat.emissiveIntensity = leftSignalBlink ? 4.8 : 0;
      }
      for (const mat of rightTurnMats) {
        mat.emissive.setHex(rightSignalBlink ? 0xff9500 : 0x000000);
        mat.emissiveIntensity = rightSignalBlink ? 4.8 : 0;
      }
      for (const mat of frontLightMats) {
        mat.emissive.setHex(frontMult > 0 ? 0xfff8eb : 0x000000);
        mat.emissiveIntensity = frontMult;
      }
      for (const mat of reverseLightMats) {
        mat.emissive.setHex(reversing ? 0xf8fafc : headlightsOn ? 0xfff1f2 : 0x000000);
        mat.emissiveIntensity = reversing ? 4.6 : headlightsOn ? 0.55 : 0;
      }
      for (const mat of trunkRearMats) {
        mat.emissive.setHex(
          reversing ? 0xf8fafc : braking ? 0xff1212 : headlightsOn ? 0xff1e1e : 0x000000,
        );
        mat.emissiveIntensity = reversing ? 3.8 : braking ? 4.8 : headlightsOn ? 2.0 : 0;
      }
      for (const mat of tailGlassMats) {
        mat.emissive.setHex(headlightsOn || braking ? 0xdc2626 : 0x000000);
        mat.emissiveIntensity = braking ? 4.2 : headlightsOn ? 2.1 : 0;
      }
      for (const mat of brakeLightMats) {
        mat.emissive.setHex(braking || headlightsOn ? 0xff1a1a : 0x1a0000);
        mat.emissiveIntensity = braking ? 5.6 : headlightsOn ? 2.4 : 0.15;
      }

      // Honda Civic Type R discrete Light_* meshes (manual headlight switch only, never auto-on at engine start)
      const hondaHeadOn = headlightsOn;
      for (const n of hondaHeadNodes) {
        n.visible = hondaHeadOn;
        n.scale.setScalar(hondaHeadOn ? 1 : 0.0001);
      }
      for (const mat of hondaHeadMats) {
        mat.emissive.setHex(hondaHeadOn ? 0xfff8eb : 0x000000);
        mat.emissiveIntensity = highBeam ? 5.8 : lowBeam ? 4.0 : 0;
      }
      const hondaBrakeOn = braking || headlightsOn;
      for (const n of hondaBrakeNodes) {
        n.visible = hondaBrakeOn;
        n.scale.setScalar(hondaBrakeOn ? 1 : 0.0001);
      }
      for (const mat of hondaBrakeMats) {
        mat.emissive.setHex(hondaBrakeOn ? 0xff1a1a : 0x000000);
        mat.emissiveIntensity = braking ? 5.6 : headlightsOn ? 2.4 : 0;
      }
      for (const n of hondaReverseNodes) {
        n.visible = reversing;
        n.scale.setScalar(reversing ? 1 : 0.0001);
      }
      for (const mat of hondaReverseMats) {
        mat.emissive.setHex(reversing ? 0xf8fafc : 0x000000);
        mat.emissiveIntensity = reversing ? 4.8 : 0;
      }
      for (const n of hondaLeftTurnNodes) {
        n.visible = leftSignalBlink;
        n.scale.setScalar(leftSignalBlink ? 1 : 0.0001);
      }
      for (const n of hondaRightTurnNodes) {
        n.visible = rightSignalBlink;
        n.scale.setScalar(rightSignalBlink ? 1 : 0.0001);
      }
      const anyHondaTurn = leftSignalBlink || rightSignalBlink;
      for (const mat of hondaTurnMats) {
        mat.emissive.setHex(anyHondaTurn ? 0xff9500 : 0x000000);
        mat.emissiveIntensity = anyHondaTurn ? 5.0 : 0;
      }

      // Dodge Challenger SRT Hellcat built-in scale-toggled overlays (head_ON, tail_ON, ind_ON)
      // Strictly driven by user controls — NEVER auto-on from engineRunning!
      for (const n of dodgeHeadOnFrontNodes) {
        n.visible = headlightsOn;
        n.scale.setScalar(headlightsOn ? 1 : 0.0001);
      }
      for (const mat of dodgeHeadOnFrontMats) {
        mat.emissive.setHex(headlightsOn ? 0xffffff : 0x000000);
        mat.emissiveIntensity = highBeam ? 1.15 : lowBeam ? 0.95 : 0;
      }
      const dodgeRearOn = headlightsOn || braking;
      for (const n of dodgeHeadOnRearNodes) {
        n.visible = dodgeRearOn;
        n.scale.setScalar(dodgeRearOn ? 1 : 0.0001);
      }
      for (const mat of dodgeHeadOnRearMats) {
        mat.emissive.setHex(dodgeRearOn ? 0xffffff : 0x000000);
        mat.emissiveIntensity = braking ? 1.15 : headlightsOn ? 0.85 : 0;
      }
      for (const n of dodgeTailOnNodes) {
        n.visible = dodgeRearOn;
        n.scale.setScalar(dodgeRearOn ? 1 : 0.0001);
      }
      for (const mat of dodgeTailOnMats) {
        mat.emissive.setHex(dodgeRearOn ? 0xff1414 : 0x000000);
        mat.emissiveIntensity = braking ? 5.6 : headlightsOn ? 2.4 : 0;
      }
      for (const n of dodgeIndOnNodes) {
        n.visible = anyHondaTurn;
        n.scale.setScalar(anyHondaTurn ? 1 : 0.0001);
      }
      for (const mat of dodgeIndOnMats) {
        mat.emissive.setHex(anyHondaTurn ? 0xffffff : 0x000000);
        mat.emissiveIntensity = anyHondaTurn ? 1.0 : 0;
      }

      // Polestar 4 side/door ambient lights & fallback non-split mats
      for (const mat of polestarHeadFallbackMats) {
        if (!reverseLightMats.includes(mat)) {
          mat.emissive.setHex(frontMult > 0 ? 0xf8fbff : 0x000000);
          mat.emissiveIntensity = highBeam ? 5.8 : lowBeam ? 3.8 : 0;
        }
      }
      for (const mat of polestarRearFallbackMats) {
        mat.emissive.setHex(psRearOn ? 0xff1616 : 0x1a0000);
        mat.emissiveIntensity = braking ? 5.8 : headlightsOn ? 2.8 : 0.15;
      }
      for (const mat of polestarSideLightMats) {
        mat.emissive.setHex(headlightsOn ? 0xdbeafe : 0x000000);
        mat.emissiveIntensity = highBeam ? 2.6 : lowBeam ? 2.0 : 0;
      }
      void engineRunning;
    },
  };
}

export interface ExteriorPaintEntry {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  origMap: THREE.Texture | null;
  baseRoughness: number;
  baseMetalness: number;
  baseClearcoat: number;
  baseClearcoatRoughness: number;
  baseEnvMapIntensity: number;
}

export interface WindowGlassEntry {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseOpacity: number;
  baseRoughness: number;
  baseMetalness: number;
  baseTransmission: number;
  baseEnvMapIntensity: number;
}

export interface VehicleExteriorMaterialSet {
  exteriorPaintMats: ExteriorPaintEntry[];
  wheelPaintMats: ExteriorPaintEntry[];
  caliperPaintMats: ExteriorPaintEntry[];
  windowGlassMats: WindowGlassEntry[];
  tireRubberMats: THREE.MeshStandardMaterial[];
  paintBoundsMin: THREE.Vector3;
  paintBoundsSize: THREE.Vector3;
}

/**
 * Collects unique body-paint, wheel-rim, brake-caliper, tire-rubber, and window-glass materials plus
 * paint rest-pose bounds so both Showroom/Workshop and Open-World cars share identical customization.
 */
export function collectVehicleExteriorMaterials(model: THREE.Object3D): VehicleExteriorMaterialSet {
  const exteriorPaintMats: ExteriorPaintEntry[] = [];
  const wheelPaintMats: ExteriorPaintEntry[] = [];
  const caliperPaintMats: ExteriorPaintEntry[] = [];
  const windowGlassMats: WindowGlassEntry[] = [];
  const tireRubberMats: THREE.MeshStandardMaterial[] = [];
  const paintBox = new THREE.Box3();

  const pushEntry = (list: ExteriorPaintEntry[], std: THREE.MeshStandardMaterial) => {
    if (list.some((e) => e.mat === std)) return;
    const physMat = std as THREE.MeshPhysicalMaterial;
    list.push({
      mat: std,
      baseColor: std.color.clone(),
      origMap: std.map ?? null,
      baseRoughness: std.roughness ?? 0.2,
      baseMetalness: std.metalness ?? 0.5,
      baseClearcoat: typeof physMat.clearcoat === 'number' ? physMat.clearcoat : 0,
      baseClearcoatRoughness:
        typeof physMat.clearcoatRoughness === 'number' ? physMat.clearcoatRoughness : 0.08,
      baseEnvMapIntensity:
        typeof std.envMapIntensity === 'number' ? std.envMapIntensity : 0.85,
    });
  };

  model.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (!std || !('color' in std)) continue;
      const mn = (std.name || '').toLowerCase();

      // Collect cabin/windshield glass (explicitly excluding taillights GlassRed, headlight lenses & opaque reflective backing `glassyy`)
      if (
        (std.transparent || /solid_glass|^glass$|window|windshield|tint/.test(mn)) &&
        /glass|window|windshield|tint/.test(mn) &&
        !/glassred|red|tail|brake|light|lamp|emiss|mirror|glassyy/.test(mn)
      ) {
        if (!windowGlassMats.some((w) => w.mat === std)) {
          std.transparent = true;
          const physGlass = std as THREE.MeshPhysicalMaterial;
          windowGlassMats.push({
            mat: std,
            baseColor: std.color.clone(),
            baseOpacity: typeof std.opacity === 'number' ? std.opacity : 0.28,
            baseRoughness: std.roughness ?? 0.08,
            baseMetalness: std.metalness ?? 0.12,
            baseTransmission: typeof physGlass.transmission === 'number' ? physGlass.transmission : 0,
            baseEnvMapIntensity: typeof std.envMapIntensity === 'number' ? std.envMapIntensity : 1,
          });
        }
        continue;
      }

      if (std.transparent) continue;
      const isBrakeCaliperNode =
        hasAncestorNamed(m, /^(brake_(front|rear)|wheel.*brakepad|calliper|caliper)/i, 4) &&
        !hasAncestorNamed(m, /disc|rotor|brakedisc/i, 2) &&
        !/disc|rotor|ext_disc/.test(mn);
      if ((/caliper|calliper/.test(mn) && /paint|zone|body|yellow|colour|glos/.test(mn)) || /caliperpaint|brakecaliper_yellow/.test(mn) || isBrakeCaliperNode) {
        pushEntry(caliperPaintMats, std);
      } else if (/paint|bodycolor|exterior|carpaint|^body$|^goldmatte$/i.test(mn) || (/body/.test(mn) && !/hotversion_|_body_n|seat|interior|wheel|brake|disc|tire/.test(mn))) {
        pushEntry(exteriorPaintMats, std);
        if (m.geometry) {
          if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
          if (m.geometry.boundingBox && !m.geometry.boundingBox.isEmpty()) {
            paintBox.union(m.geometry.boundingBox);
          }
        }
      } else if (
        (/tire|tyre|opona|polestartyre/i.test(mn) ||
          (/rubber/i.test(mn) && hasAncestorNamed(m, /^wheel/i, 3)) ||
          hasAncestorNamed(m, /^(tire_|tyre_)/i, 2)) &&
        !/^rim|chrome_rim|alloy|disc|rotor|caliper|calliper|interior/i.test(mn)
      ) {
        if (!tireRubberMats.includes(std)) {
          tireRubberMats.push(std);
        }
      } else if (
        /wheel1a|^rim|chrome_rim|wheel_paint|alloy/i.test(mn) ||
        (/^chrome$/i.test(mn) && hasAncestorNamed(m, /^wheel_/i, 2)) ||
        (hasAncestorNamed(m, /^(rim_|vol_te37_wheel|wheel.*rim|spin_)/i, 3) &&
          !/wheel_emblem|opona|tire|tyre|disc|rotor|ext_disc|caliper|calliper/.test(mn) &&
          !/tire|tyre|disc|rotor|caliper|calliper/i.test(m.name || ''))
      ) {
        pushEntry(wheelPaintMats, std);
      }
    }
  });

  if (paintBox.isEmpty()) {
    paintBox.min.set(-0.95, 0.12, -2.35);
    paintBox.max.set(0.95, 1.40, 2.25);
  }
  const paintBoundsMin = paintBox.min.clone();
  const paintBoundsSize = paintBox.getSize(new THREE.Vector3());
  paintBoundsSize.x = Math.max(0.4, paintBoundsSize.x);
  paintBoundsSize.y = Math.max(0.4, paintBoundsSize.y);
  paintBoundsSize.z = Math.max(1.0, paintBoundsSize.z);

  return {
    exteriorPaintMats,
    wheelPaintMats,
    caliperPaintMats,
    windowGlassMats,
    tireRubberMats,
    paintBoundsMin,
    paintBoundsSize,
  };
}

export interface ExhaustVisualSpec {
  stage: 0 | 1 | 2;
  extensionZ: number;
  radiusScale: number;
}

export function getExhaustVisualSpec(
  upgrade: Pick<VehicleUpgradeConfig, 'exhaustTier' | 'exhaustBurble' | 'exhaustShot'>,
): ExhaustVisualSpec {
  if ((upgrade.exhaustTier ?? 0) >= 2 || upgrade.exhaustShot) {
    return { stage: 2, extensionZ: 0.105, radiusScale: 1.28 };
  }
  if ((upgrade.exhaustTier ?? 0) >= 1 || upgrade.exhaustBurble) {
    return { stage: 1, extensionZ: 0.065, radiusScale: 1.12 };
  }
  return { stage: 0, extensionZ: 0, radiusScale: 1.0 };
}

export interface VehicleTuningController {
  applyUpgrade: (upgrade: VehicleUpgradeConfig) => void;
  applyPaintFast: (opts: {
    exteriorFinish?: string;
    exteriorPaintHex?: string;
    windowPaintHex?: string;
    wheelPaintHex?: string;
    caliperPaintHex?: string;
    bodyKitPaintHex?: string;
  }) => void;
  applyVinylsFast: (vinyls: readonly VehicleVinylLayer[]) => void;
  applyBodyKitFast: (selections: Record<string, string>, instant?: boolean) => void;
  updateBodyKitAnimation: (dt: number) => void;
  getBuiltInBodyKits: () => BuiltInBodyKitCatalog | null;
  getBodyKitNodeMap: () => Map<string, THREE.Object3D[]>;
  updateStruts: (shockOffsets?: readonly number[]) => void;
  getRideHeightOffset: () => number;
  getWheelRadiusAvgDelta: () => number;
  getWheelRadiusCornerDelta: (label: 'fl' | 'fr' | 'rl' | 'rr') => number;
  getRakePitchOffset: () => number;
  getCornerTuning: (
    label: 'fl' | 'fr' | 'rl' | 'rr',
  ) => { camberDeg: number; offsetM: number; travelM: number; stiffness: number };
  getBodyBoundsLocal: () => { min: THREE.Vector3; size: THREE.Vector3 };
  getPaintMeshes: () => THREE.Mesh[];
  applyFinish: (finish: string, charFactor?: number, customHex?: string, dirt01?: number) => void;
  dispose: () => void;
}

const EXTERIOR_FINISH_PRESETS: Record<
  string,
  { hex?: number; roughness?: number; metalness?: number; clearcoat?: number; clearcoatRoughness?: number }
> = {
  Original: {},
  Main: { roughness: 0.14, metalness: 0.25, clearcoat: 0.95, clearcoatRoughness: 0.07 },
  Gloss: { roughness: 0.12, metalness: 0.22, clearcoat: 0.98, clearcoatRoughness: 0.06 },
  Metallic: { roughness: 0.20, metalness: 0.72, clearcoat: 0.92, clearcoatRoughness: 0.10 },
  Matte: { roughness: 0.64, metalness: 0.18, clearcoat: 0.08, clearcoatRoughness: 0.55 },
  Satin: { roughness: 0.36, metalness: 0.42, clearcoat: 0.38, clearcoatRoughness: 0.34 },
  Chrome: { roughness: 0.06, metalness: 0.96, clearcoat: 1.0, clearcoatRoughness: 0.04 },
  'Frozen Portimao': { hex: 0x1e4d8c, roughness: 0.36, metalness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.38 },
  'Carbon Black': { hex: 0x131720, roughness: 0.16, metalness: 0.55, clearcoat: 0.94, clearcoatRoughness: 0.08 },
  'Signal Yellow': { hex: 0xeab308, roughness: 0.16, metalness: 0.25, clearcoat: 0.92, clearcoatRoughness: 0.1 },
  'Alpine White': { hex: 0xf1f5f9, roughness: 0.16, metalness: 0.15, clearcoat: 0.92, clearcoatRoughness: 0.1 },
};

let sharedEmptyVinylTex: THREE.DataTexture | null = null;
let sharedWhitePaintMap: THREE.DataTexture | null = null;

export function getWhitePaintMap(): THREE.DataTexture {
  if (!sharedWhitePaintMap) {
    const data = new Uint8Array([255, 255, 255, 255]);
    sharedWhitePaintMap = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    sharedWhitePaintMap.colorSpace = THREE.SRGBColorSpace;
    sharedWhitePaintMap.needsUpdate = true;
  }
  return sharedWhitePaintMap;
}

function getEmptyVinylAtlasTexture(): THREE.DataTexture {
  if (!sharedEmptyVinylTex) {
    const data = new Uint8Array([0, 0, 0, 0]);
    sharedEmptyVinylTex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    sharedEmptyVinylTex.colorSpace = THREE.SRGBColorSpace;
    sharedEmptyVinylTex.needsUpdate = true;
  }
  return sharedEmptyVinylTex;
}

interface DonorWheelMeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseRoughness: number;
  baseMetalness: number;
  isRubber: boolean;
}

interface DonorWheelTemplate {
  parts: DonorWheelMeshPart[];
}

const donorWheelTemplateCache = new Map<string, DonorWheelTemplate>();
const donorWheelLoadPromises = new Map<string, Promise<DonorWheelTemplate | null>>();

function getOrExtractDonorWheelTemplate(spec: WheelSpec): Promise<DonorWheelTemplate | null> {
  const cached = donorWheelTemplateCache.get(spec.id);
  if (cached) return Promise.resolve(cached);
  const inflight = donorWheelLoadPromises.get(spec.id);
  if (inflight) return inflight;

  const task = (async (): Promise<DonorWheelTemplate | null> => {
    try {
      const gltf = await loadVehicleGltfCached(spec.modelUrl);
      const donorModel = SkeletonUtils.clone(gltf.scene);
      const tempRoot = new THREE.Group();
      tempRoot.add(donorModel);

      const rawBox = new THREE.Box3().setFromObject(donorModel);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
      const normScale = maxDim < 2.2 ? 4.4 / maxDim : maxDim > 10 ? 4.4 / maxDim : 1;
      if (Math.abs(normScale - 1) > 0.05) {
        donorModel.scale.multiplyScalar(normScale);
      }
      tempRoot.updateMatrixWorld(true);
      const rigged = rigVehicleWheelsAndParts(tempRoot, donorModel);
      const unit = rigged.wheels.fl ?? rigged.wheels.fr ?? rigged.wheels.rl ?? rigged.wheels.rr;
      if (!unit) return null;

      tempRoot.updateMatrixWorld(true);
      const sideSign = unit.basePos.x >= 0 ? 1 : -1;
      const rotToPlusZ = new THREE.Matrix4().makeRotationY(
        sideSign < 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
      );

      const boneSet = new Set<THREE.Object3D>();
      unit.spinPivot.traverse((o) => boneSet.add(o));

      const rawSlices: Array<{
        pos: Float32Array;
        norm: Float32Array | null;
        uv: Float32Array | null;
        mat: THREE.MeshStandardMaterial;
        isRubber: boolean;
      }> = [];

      const vTmp = new THREE.Vector3();
      const nTmp = new THREE.Vector3();
      const nMat = new THREE.Matrix3();
      const mWorldBox = new THREE.Box3();
      const mWorldSize = new THREE.Vector3();
      const mWorldCenter = new THREE.Vector3();

      donorModel.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh || !m.geometry?.attributes?.position) return;
        if (hasAncestorNamed(m, /^brake_|caliper|calliper|disc|rotor/i, 4)) return;
        if (/caliper|calliper|disc|rotor|ext_disc/i.test(m.name || '')) return;

        const geo = m.geometry;
        const posAttr = geo.attributes.position as THREE.BufferAttribute;
        const normAttr = geo.attributes.normal as THREE.BufferAttribute | undefined;
        const uvAttr = geo.attributes.uv as THREE.BufferAttribute | undefined;
        const indexAttr = geo.index;

        const mats = Array.isArray(m.material) ? m.material : [m.material];
        const groups =
          geo.groups && geo.groups.length > 0
            ? geo.groups
            : [{ start: 0, count: indexAttr ? indexAttr.count : posAttr.count, materialIndex: 0 }];

        mWorldBox.setFromObject(m);
        mWorldBox.getSize(mWorldSize);
        mWorldBox.getCenter(mWorldCenter);
        const isSmallCornerMesh = Math.max(mWorldSize.x, mWorldSize.y, mWorldSize.z) < 1.25;
        const isNearUnit =
          Math.hypot(mWorldCenter.x - unit.basePos.x, mWorldCenter.z - unit.basePos.z) < 0.55;
        const isUnderSpin = boneSet.has(m) || (isSmallCornerMesh && isNearUnit);

        const skinned = m as unknown as THREE.SkinnedMesh;
        const isSkinned = Boolean(skinned.isSkinnedMesh && skinned.skeleton);
        if (!isUnderSpin && !isSkinned) return;

        const matchingBoneIndices = new Set<number>();
        if (isSkinned) {
          skinned.skeleton.bones.forEach((b, bi) => {
            if (boneSet.has(b)) matchingBoneIndices.add(bi);
          });
          if (!isUnderSpin && matchingBoneIndices.size === 0) return;
        }

        const skinIdxAttr = geo.attributes.skinIndex as THREE.BufferAttribute | undefined;
        const skinWAttr = geo.attributes.skinWeight as THREE.BufferAttribute | undefined;

        nMat.getNormalMatrix(m.matrixWorld);
        const hubRef = unit.basePos;
        const maxRadDist = Math.max(0.45, (unit.radius || 0.36) * 1.45);

        for (const grp of groups) {
          const mat = (mats[grp.materialIndex ?? 0] ?? mats[0]) as THREE.MeshStandardMaterial;
          if (!mat || !('color' in mat)) continue;
          const mName = mat.name || '';
          if (/caliper|calliper|disc|rotor|ext_disc|body|paint|glass|window|interior/i.test(mName)) {
            continue;
          }
          if (!isUnderSpin && !/wheel|tire|tyre|rubber|rim|opona|alloy/i.test(mName)) {
            continue;
          }

          const outPos: number[] = [];
          const outNorm: number[] = [];
          const outUv: number[] = [];

          const vertexMatchesCorner = (vi: number): boolean => {
            if (isSkinned && matchingBoneIndices.size > 0 && skinIdxAttr && skinWAttr) {
              let bestW = 0;
              let bestIdx = 0;
              for (let k = 0; k < 4; k++) {
                const w = skinWAttr.getComponent(vi, k);
                if (w > bestW) {
                  bestW = w;
                  bestIdx = skinIdxAttr.getComponent(vi, k);
                }
              }
              return matchingBoneIndices.has(bestIdx) && bestW > 0.2;
            }
            if (isUnderSpin) return true;
            vTmp.fromBufferAttribute(posAttr, vi).applyMatrix4(m.matrixWorld);
            return (
              Math.hypot(vTmp.x - hubRef.x, vTmp.z - hubRef.z) <= maxRadDist &&
              Math.abs(vTmp.y - hubRef.y) <= maxRadDist
            );
          };

          const end = grp.start + grp.count;
          for (let t = grp.start; t + 2 < end; t += 3) {
            const i0 = indexAttr ? indexAttr.getX(t) : t;
            const i1 = indexAttr ? indexAttr.getX(t + 1) : t + 1;
            const i2 = indexAttr ? indexAttr.getX(t + 2) : t + 2;
            if (!vertexMatchesCorner(i0) && !vertexMatchesCorner(i1) && !vertexMatchesCorner(i2)) {
              continue;
            }
            for (const vi of [i0, i1, i2]) {
              vTmp.fromBufferAttribute(posAttr, vi);
              if (isSkinned) {
                skinned.applyBoneTransform(vi, vTmp);
              }
              vTmp.applyMatrix4(m.matrixWorld);
              outPos.push(vTmp.x, vTmp.y, vTmp.z);

              if (normAttr) {
                nTmp.fromBufferAttribute(normAttr, vi).applyMatrix3(nMat).normalize();
                outNorm.push(nTmp.x, nTmp.y, nTmp.z);
              }
              if (uvAttr) {
                outUv.push(uvAttr.getX(vi), uvAttr.getY(vi));
              }
            }
          }

          if (outPos.length < 9) continue;
          const isRubber = /tire|tyre|rubber|opona|tread/i.test(mName) &&
            !/rim|alloy|spoke/i.test(mName);
          const clonedMat = mat.clone();
          clonedMat.name = `DonorWheelMat_${spec.id}_${rawSlices.length}`;
          rawSlices.push({
            pos: new Float32Array(outPos),
            norm: outNorm.length === outPos.length ? new Float32Array(outNorm) : null,
            uv: outUv.length === (outPos.length / 3) * 2 ? new Float32Array(outUv) : null,
            mat: clonedMat,
            isRubber,
          });
        }
      });

      if (rawSlices.length === 0) return null;

      // Compute unified bounding center in tempRoot space, then rotate outward face to +Z and normalize
      const totalBox = new THREE.Box3();
      for (const s of rawSlices) {
        for (let i = 0; i < s.pos.length; i += 3) {
          vTmp.set(s.pos[i], s.pos[i + 1], s.pos[i + 2]);
          totalBox.expandByPoint(vTmp);
        }
      }
      const center = totalBox.getCenter(new THREE.Vector3());

      // Transform slices to hub-centered +Z outward orientation to measure exact radius & width
      const rotBox = new THREE.Box3();
      for (const s of rawSlices) {
        for (let i = 0; i < s.pos.length; i += 3) {
          vTmp.set(s.pos[i] - center.x, s.pos[i + 1] - center.y, s.pos[i + 2] - center.z);
          vTmp.applyMatrix4(rotToPlusZ);
          s.pos[i] = vTmp.x;
          s.pos[i + 1] = vTmp.y;
          s.pos[i + 2] = vTmp.z;
          rotBox.expandByPoint(vTmp);

          if (s.norm) {
            nTmp.set(s.norm[i], s.norm[i + 1], s.norm[i + 2]).applyMatrix4(rotToPlusZ).normalize();
            s.norm[i] = nTmp.x;
            s.norm[i + 1] = nTmp.y;
            s.norm[i + 2] = nTmp.z;
          }
        }
      }

      const rotSize = rotBox.getSize(new THREE.Vector3());
      const normRad = Math.max(0.15, Math.max(rotSize.x, rotSize.y) * 0.5);
      const normWidth = Math.max(0.10, rotSize.z);

      const parts: DonorWheelMeshPart[] = rawSlices.map((s) => {
        const polarArr = new Float32Array((s.pos.length / 3) * 4);
        for (let i = 0; i < s.pos.length; i += 3) {
          const xN = s.pos[i] / normRad;
          const yN = s.pos[i + 1] / normRad;
          const zN = s.pos[i + 2] / normWidth;
          s.pos[i] = xN;
          s.pos[i + 1] = yN;
          s.pos[i + 2] = zN;
          const vIdx = (i / 3) * 4;
          const rNorm = Math.hypot(xN, yN);
          polarArr[vIdx] = xN;
          polarArr[vIdx + 1] = yN;
          polarArr[vIdx + 2] = zN * 2.0;
          polarArr[vIdx + 3] = rNorm;
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
        if (s.norm) {
          g.setAttribute('normal', new THREE.BufferAttribute(s.norm, 3));
        } else {
          g.computeVertexNormals();
        }
        if (s.uv) {
          g.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2));
        }
        g.setAttribute('aTirePolar', new THREE.BufferAttribute(polarArr, 4));
        g.computeBoundingBox();
        g.computeBoundingSphere();

        return {
          geometry: g,
          material: s.mat,
          baseColor: s.mat.color.clone(),
          baseRoughness: s.mat.roughness ?? 0.35,
          baseMetalness: s.mat.metalness ?? 0.65,
          isRubber: s.isRubber,
        };
      });

      const template: DonorWheelTemplate = { parts };
      donorWheelTemplateCache.set(spec.id, template);
      return template;
    } catch {
      return null;
    } finally {
      donorWheelLoadPromises.delete(spec.id);
    }
  })();

  donorWheelLoadPromises.set(spec.id, task);
  return task;
}

function instantiateDonorWheelHandle(
  template: DonorWheelTemplate,
  spec: WheelSpec,
  baseTireRadius: number,
  baseTireWidth: number,
  initialCompound: TyreCompound,
): Custom3DWheelHandle {
  const group = new THREE.Group();
  group.name = `DonorCarWheel_${spec.id}`;
  const matsToDispose: THREE.Material[] = [];
  const rimScaleUniform = { value: 1.0 };
  const compoundUniform = {
    value: initialCompound === 'OFFROAD' ? 1 : initialCompound === 'SPORT' ? 2 : initialCompound === 'SEMI-SLICK' ? 3 : 0,
  };

  const partMats: Array<{
    mat: THREE.MeshStandardMaterial;
    baseColor: THREE.Color;
    baseRoughness: number;
    isRubber: boolean;
  }> = [];

  for (let i = 0; i < template.parts.length; i++) {
    const p = template.parts[i];
    const mat = p.material.clone();
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) prevCompile.call(mat, shader, renderer);
      shader.uniforms.uDonorRimScale = rimScaleUniform;
      shader.uniforms.uDonorCompound = compoundUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aTirePolar;\nuniform float uDonorRimScale;\nvarying vec4 vTirePolar;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vTirePolar = aTirePolar;
          float rNormD = aTirePolar.w;
          if (rNormD > 0.0001) {
            float rScaleD = mix(1.0, uDonorRimScale, smoothstep(0.95, 0.68, rNormD));
            transformed.xy *= rScaleD;
          }`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vTirePolar;\nuniform float uDonorCompound;')
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (vTirePolar.w > 0.74) {
            if (uDonorCompound > 2.5) roughnessFactor = clamp(roughnessFactor * 0.72, 0.42, 0.66);
            else if (uDonorCompound > 0.5 && uDonorCompound < 1.5) roughnessFactor = clamp(roughnessFactor * 1.15, 0.75, 0.96);
          }`,
        );
    };
    mat.customProgramCacheKey = () => 'donor_wheel_rim_scale_v1';
    mat.needsUpdate = true;
    matsToDispose.push(mat);

    const mesh = new THREE.Mesh(p.geometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    partMats.push({
      mat,
      baseColor: p.baseColor,
      baseRoughness: p.baseRoughness,
      isRubber: p.isRubber,
    });
  }

  const applyScale = (wheelSize: number, rimSize: number, widthScale: number) => {
    const clampedWheel = Math.max(0.74, Math.min(1.30, wheelSize || 1));
    const clampedRim = Math.max(0.72, Math.min(1.28, rimSize || 1));
    const clampedWidth = Math.max(0.70, Math.min(1.50, widthScale || 1));
    const effR = baseTireRadius * clampedWheel;
    const effW = baseTireWidth * clampedWidth;
    group.scale.set(effR, effR, effW);
    rimScaleUniform.value = clampedRim;
  };

  const applyTint = (hex: string) => {
    const hasHex = /^#[0-9a-fA-F]{6}$/.test(hex);
    for (const pm of partMats) {
      if (pm.isRubber) continue;
      if (hasHex) {
        pm.mat.color.set(hex);
      } else {
        pm.mat.color.copy(pm.baseColor);
      }
    }
  };

  const applyTyreCompound = (compound: TyreCompound) => {
    compoundUniform.value =
      compound === 'OFFROAD' ? 1 : compound === 'SPORT' ? 2 : compound === 'SEMI-SLICK' ? 3 : 0;
  };

  applyScale(1, 1, 1);

  return {
    group,
    applyScale,
    applyTint,
    applyTyreCompound,
    dispose: () => {
      for (const m of matsToDispose) m.dispose();
    },
  };
}

/**
 * Shared real-time 3D M2 CS tuning rig used by both the drivable world car and
 * the garage / middle upgrade bay / workshop car:
 * - Procedural 3D coilover struts (compress/stiffen, track offset, toggle visibility)
 * - Live S58 EngineA vertex-shader lift for skinned engine geometry
 * - Real-time 3D aftermarket exhaust tailpipes synced with flame tips
 * - Real-time suspension travel ride-height & rake + exterior paint, wheels, calipers & tri-planar vinyl decals
 */
export function createVehicleTuningController(params: {
  root: THREE.Object3D;
  chassisGroup: THREE.Object3D;
  model: THREE.Object3D;
  bottomOffsetY: number;
  wheels: {
    fl: WheelRigUnit | null;
    fr: WheelRigUnit | null;
    rl: WheelRigUnit | null;
    rr: WheelRigUnit | null;
  };
  exteriorPaintMats: ExteriorPaintEntry[];
  wheelPaintMats?: ExteriorPaintEntry[];
  caliperPaintMats?: ExteriorPaintEntry[];
  windowGlassMats?: WindowGlassEntry[];
  paintBoundsMin?: THREE.Vector3;
  paintBoundsSize?: THREE.Vector3;
  tireRubberMats?: THREE.MeshStandardMaterial[];
  exhaustTips?: ExhaustPipeTip[];
  onExhaustExtensionChange?: (extensionZ: number) => void;
  onBodyKitChanged?: () => void;
  vehicleSpec?: GarageVehicleSpec | null;
  remoteLightweight?: boolean;
}): VehicleTuningController {
  const {
    root,
    chassisGroup,
    model,
    bottomOffsetY,
    wheels,
    exteriorPaintMats,
    wheelPaintMats = [],
    caliperPaintMats = [],
    windowGlassMats = [],
    paintBoundsMin = new THREE.Vector3(-0.95, 0.12, -2.35),
    paintBoundsSize = new THREE.Vector3(1.90, 1.28, 4.60),
    tireRubberMats = [],
    exhaustTips = [],
    onExhaustExtensionChange,
    onBodyKitChanged,
    remoteLightweight = false,
  } = params;
  root.updateMatrixWorld(true);

  // 0. Discover built-in GLB body swap slots (Slot_* / Upgrade_* / Stock_*)
  const bodyKitNodeNames: string[] = [];
  const bodyKitNodeMap = new Map<string, THREE.Object3D[]>();
  model.traverse((obj) => {
    if (!obj.name) return;
    bodyKitNodeNames.push(obj.name);
    const list = bodyKitNodeMap.get(obj.name);
    if (list) list.push(obj);
    else bodyKitNodeMap.set(obj.name, [obj]);
  });
  const builtInBodyKits =
    discoverBuiltInBodyKitsFromNodeNames(bodyKitNodeNames) ??
    params.vehicleSpec?.builtInBodyKits ??
    null;

  interface BodyKitAnimState {
    obj: THREE.Object3D;
    baseScale: THREE.Vector3;
    current: number;
    target: number;
  }
  const bodyKitAnimNodes: BodyKitAnimState[] = [];
  const bodyKitPaintEntries: ExteriorPaintEntry[] = [];
  if (builtInBodyKits) {
    const tracked = new Set<string>();
    for (const slot of builtInBodyKits.slots) {
      for (const opt of slot.options) {
        for (const n of opt.showNodes) tracked.add(n);
        for (const n of opt.hideNodes) tracked.add(n);
      }
    }
    const basePaintSet = new Set<THREE.Material>(exteriorPaintMats.map((e) => e.mat));
    const clonedBodyKitMatMap = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
    const initStates = resolveBodyKitNodeStates(builtInBodyKits, {});
    for (const nodeName of tracked) {
      const objs = bodyKitNodeMap.get(nodeName);
      if (!objs) continue;
      const shouldShow = initStates.show.has(nodeName);
      const isUpgradePart =
        /^(Upgrade_|SWAP_|WIDEBODY_PARTS)/i.test(nodeName) && !/_0_Normal$/i.test(nodeName);
      for (const obj of objs) {
        if (isUpgradePart) {
          // Clone paint materials on aftermarket body-kit parts so users can tint BODY KIT independently
          // while preserving the exact GLB paint color by default.
          obj.traverse((sub) => {
            const m = sub as THREE.Mesh;
            if (!m.isMesh || !m.material) return;
            const remapMat = (raw: THREE.Material): THREE.Material => {
              if (!basePaintSet.has(raw)) return raw;
              const std = raw as THREE.MeshStandardMaterial;
              let cloned = clonedBodyKitMatMap.get(std);
              if (!cloned) {
                cloned = std.clone();
                clonedBodyKitMatMap.set(std, cloned);
                const physCloned = cloned as THREE.MeshPhysicalMaterial;
                const srcEntry = exteriorPaintMats.find((e) => e.mat === std);
                bodyKitPaintEntries.push({
                  mat: cloned,
                  baseColor: srcEntry ? srcEntry.baseColor.clone() : cloned.color.clone(),
                  origMap: srcEntry ? srcEntry.origMap : (cloned.map ?? null),
                  baseRoughness: srcEntry ? srcEntry.baseRoughness : (cloned.roughness ?? 0.2),
                  baseMetalness: srcEntry ? srcEntry.baseMetalness : (cloned.metalness ?? 0.5),
                  baseClearcoat: srcEntry
                    ? srcEntry.baseClearcoat
                    : (typeof physCloned.clearcoat === 'number' ? physCloned.clearcoat : 0),
                  baseClearcoatRoughness: srcEntry
                    ? srcEntry.baseClearcoatRoughness
                    : (typeof physCloned.clearcoatRoughness === 'number' ? physCloned.clearcoatRoughness : 0.08),
                  baseEnvMapIntensity: srcEntry
                    ? srcEntry.baseEnvMapIntensity
                    : (typeof cloned.envMapIntensity === 'number' ? cloned.envMapIntensity : 0.85),
                });
              }
              return cloned;
            };
            m.material = Array.isArray(m.material) ? m.material.map(remapMat) : remapMat(m.material);
          });
        }
        const s = obj.scale;
        const looksHidden = Math.abs(s.x) < 0.01 && Math.abs(s.y) < 0.01 && Math.abs(s.z) < 0.01;
        const baseScale = looksHidden ? new THREE.Vector3(1, 1, 1) : s.clone();
        const cur = shouldShow ? 1 : 0;
        obj.scale.copy(baseScale).multiplyScalar(shouldShow ? 1 : 0.0001);
        obj.visible = shouldShow;
        bodyKitAnimNodes.push({ obj, baseScale, current: cur, target: cur });
      }
    }
  }

  // Widebody fender/bumper/skirt group width & wheel track widening (e.g. BMW M2 Competition 2018)
  const widebodyFrontGroups = bodyKitNodeMap.get('FRONT_GROUP') ?? [];
  const widebodyRearGroups = bodyKitNodeMap.get('REAR_GROUP') ?? [];
  const widebodySideGroups = bodyKitNodeMap.get('SIDE_GROUP') ?? [];
  const hasWidebodyTrackRig =
    Boolean(bodyKitNodeMap.get('WIDEBODY_PARTS')?.length) &&
    (widebodyFrontGroups.length > 0 || widebodyRearGroups.length > 0);
  const widebodyOutwardTrackM = (() => {
    if (!hasWidebodyTrackRig) return 0;
    const offNode = bodyKitNodeMap.get('OFFSET_FL')?.[0];
    const rawOffsetX = offNode ? Math.abs(offNode.position.x) : 0.075;
    const modelScaleX = Math.max(0.1, Math.abs(model.scale.x || 1));
    return (rawOffsetX > 0.005 ? rawOffsetX : 0.075) * modelScaleX;
  })();
  let widebodyMix = 0;
  let widebodyTarget = 0;
  const syncWidebodyGroupScales = (mix: number) => {
    if (!hasWidebodyTrackRig) return;
    const frScaleX = 0.93 + 0.07 * mix;
    const sideScaleX = 1.0 + 0.08 * mix;
    for (let i = 0; i < widebodyFrontGroups.length; i++) {
      widebodyFrontGroups[i].scale.set(frScaleX, 1, 1);
    }
    for (let i = 0; i < widebodyRearGroups.length; i++) {
      widebodyRearGroups[i].scale.set(frScaleX, 1, 1);
    }
    for (let i = 0; i < widebodySideGroups.length; i++) {
      widebodySideGroups[i].scale.set(sideScaleX, 1, 1);
    }
  };

  let lastBodyKitSig = '';
  const applyBodyKitFast = (selections: Record<string, string>, instant = false) => {
    if (!builtInBodyKits || bodyKitAnimNodes.length === 0) return;
    lastBodyKitSig = JSON.stringify(selections ?? {});
    const states = resolveBodyKitNodeStates(builtInBodyKits, selections);
    widebodyTarget = states.show.has('WIDEBODY_PARTS') ? 1 : 0;
    if (instant) {
      widebodyMix = widebodyTarget;
      syncWidebodyGroupScales(widebodyMix);
    }
    for (let i = 0; i < bodyKitAnimNodes.length; i++) {
      const entry = bodyKitAnimNodes[i];
      const nextTarget = states.show.has(entry.obj.name) ? 1 : 0;
      entry.target = nextTarget;
      if (instant) {
        entry.current = nextTarget;
        entry.obj.scale.copy(entry.baseScale).multiplyScalar(nextTarget > 0.5 ? 1 : 0.0001);
        entry.obj.visible = nextTarget > 0.5;
      } else if (nextTarget > 0.5) {
        entry.obj.visible = true;
      }
    }
    bodyKitAnimDirty = true;
    onBodyKitChanged?.();
  };
  let bodyKitAnimDirty = false;
  const updateBodyKitAnimation = (dt: number) => {
    if (bodyKitAnimNodes.length === 0) return;
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    if (safeDt <= 0) return;
    const k = 1 - Math.exp(-14 * safeDt);
    let anyMoving = false;
    if (hasWidebodyTrackRig) {
      const wbDiff = widebodyTarget - widebodyMix;
      if (Math.abs(wbDiff) < 0.003) {
        widebodyMix = widebodyTarget;
      } else {
        widebodyMix += wbDiff * k;
        anyMoving = true;
      }
      syncWidebodyGroupScales(widebodyMix);
    }
    for (let i = 0; i < bodyKitAnimNodes.length; i++) {
      const entry = bodyKitAnimNodes[i];
      const diff = entry.target - entry.current;
      if (Math.abs(diff) < 0.003) {
        entry.current = entry.target;
      } else {
        entry.current += diff * k;
        anyMoving = true;
      }
      const s = entry.current <= 0.005 ? 0.0001 : entry.current;
      entry.obj.scale.copy(entry.baseScale).multiplyScalar(s);
      entry.obj.visible = entry.current > 0.015;
    }
    if (bodyKitAnimDirty && !anyMoving) {
      bodyKitAnimDirty = false;
      onBodyKitChanged?.();
    }
  };

  // 1. Live EngineA lift/hide via vertex shader + visibility toggle for standalone engine meshes
  const engineEntries: Array<{
    uniform: { value: THREE.Vector3 };
    hideUniform: { value: number };
    localUpPerMeter: THREE.Vector3;
    mat: THREE.Material;
  }> = [];
  const engineOnlyMeshes = new Set<THREE.Mesh>();

  const originChassisW = new THREE.Vector3(0, 0, 0).applyMatrix4(chassisGroup.matrixWorld);
  const upChassisW = new THREE.Vector3(0, 1, 0).applyMatrix4(chassisGroup.matrixWorld);
  const meshInv = new THREE.Matrix4();
  const vO = new THREE.Vector3();
  const vU = new THREE.Vector3();

  if (!remoteLightweight) {
    model.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const nodeMatch = /engine/i.test(mesh.name || '');
      const allEngineMats = mats.every((mm) => /engine/i.test(mm?.name || ''));
      if ((nodeMatch || allEngineMats) && !/chassis|body|paint|exterior/i.test(mesh.name || '')) {
        engineOnlyMeshes.add(mesh);
      }

      for (let idx = 0; idx < mats.length; idx++) {
        const m = mats[idx];
        if (!m) continue;
        const matMatch = /engine/i.test(m.name || '');
        if (!matMatch && !nodeMatch) continue;

        const cloned = m.clone();
        meshInv.copy(mesh.matrixWorld).invert();
        vO.copy(originChassisW).applyMatrix4(meshInv);
        vU.copy(upChassisW).applyMatrix4(meshInv);
        const localUpPerMeter = vU.sub(vO).clone();

        const liftUniform = { value: new THREE.Vector3(0, 0, 0) };
        const hideUniform = { value: 0 };
        const prevCompile = cloned.onBeforeCompile;
        cloned.onBeforeCompile = (shader, renderer) => {
          if (prevCompile) prevCompile.call(cloned, shader, renderer);
          shader.uniforms.uEngineLiftLocal = liftUniform;
          shader.uniforms.uEngineSwapHide = hideUniform;
          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              '#include <common>\nuniform vec3 uEngineLiftLocal;\nuniform float uEngineSwapHide;',
            )
            .replace(
              '#include <project_vertex>',
              'transformed += uEngineLiftLocal;\ntransformed *= (1.0 - uEngineSwapHide * 0.999);\n#include <project_vertex>',
            );
        };
        cloned.customProgramCacheKey = () => 'bmw_engine_lift_v1';
        cloned.needsUpdate = true;

        if (Array.isArray(mesh.material)) {
          mesh.material[idx] = cloned;
        } else {
          mesh.material = cloned;
        }
        engineEntries.push({ uniform: liftUniform, hideUniform, localUpPerMeter, mat: cloned });
      }
    });
  }

  // 1B. Detailed 3D Swapped Under-Hood Engine Bay Rig (revealed under open hood whenever engineId !== 'stock')
  const frontR = wheels.fl?.radius ?? wheels.fr?.radius ?? 0.36;
  const frontAxleLocalY = (wheels.fl?.basePos.y ?? 0.36) - bottomOffsetY;
  const engineBayBaseY = frontAxleLocalY + frontR * 0.44;
  const frontBayZ = wheels.fl?.basePos.z ?? -1.42;
  const engineScale = THREE.MathUtils.clamp(frontR / 0.36, 0.76, 1.12);

  const bayGeos: THREE.BufferGeometry[] = [];
  const bayMats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    bayGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    bayMats.push(m);
    return m;
  };

  const alloyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xaab4c2, roughness: 0.26, metalness: 0.84 }));
  const darkIronMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x161a22, roughness: 0.58, metalness: 0.62 }));
  const chromeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdce4ee, roughness: 0.16, metalness: 0.92 }));
  const headCoverMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb8380b, roughness: 0.26, metalness: 0.72 }));
  const carbonCoverMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1b2028, roughness: 0.36, metalness: 0.42 }));
  const stripeAccentMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd94e14, roughness: 0.28, metalness: 0.64 }));
  const headerPipeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb8c4d4, roughness: 0.24, metalness: 0.86 }));
  const butterflyRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.26, metalness: 0.52 }));
  const filterRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.72, metalness: 0.14 }));

  const engineBayGroup = new THREE.Group();
  engineBayGroup.name = 'UnderHoodEngineBayRig';
  engineBayGroup.position.set(0, engineBayBaseY, frontBayZ - 0.02);
  engineBayGroup.scale.setScalar(engineScale);
  engineBayGroup.visible = false;
  chassisGroup.add(engineBayGroup);

  // Dark bay sump, engine tray, front radiator shroud & brushed strut tower brace
  const lowerBlock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.18, 0.52)), darkIronMat);
  lowerBlock.position.set(0, 0.05, 0);
  const valleyPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.04, 0.46)), alloyMat);
  valleyPlate.position.set(0, 0.15, 0);
  const strutBar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.86, 10)), alloyMat);
  strutBar.rotation.z = Math.PI * 0.5;
  strutBar.position.set(0, 0.24, 0.16);
  engineBayGroup.add(lowerBlock, valleyPlate, strutBar);

  for (const sgn of [-1, 1]) {
    const towerCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.048, 0.055, 0.025, 12)), darkIronMat);
    towerCap.position.set(sgn * 0.42, 0.23, 0.16);
    // Angled cold-air intake tube + pleated red cone filter
    const intakePipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.22, 10)), chromeMat);
    intakePipe.rotation.set(0.45, 0, sgn * 0.42);
    intakePipe.position.set(sgn * 0.22, 0.19, -0.22);
    const coneFilter = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.046, 0.10, 14)), filterRedMat);
    coneFilter.rotation.x = Math.PI * 0.5;
    coneFilter.position.set(sgn * 0.28, 0.16, -0.32);
    engineBayGroup.add(towerCap, intakePipe, coneFilter);
  }

  // Serpentine belt & multi-pulley front accessory assembly
  const crankPulley = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.032, 16)), darkIronMat);
  crankPulley.rotation.x = Math.PI * 0.5;
  crankPulley.position.set(0, 0.05, -0.28);
  const altPulley = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.03, 14)), butterflyRedMat);
  altPulley.rotation.x = Math.PI * 0.5;
  altPulley.position.set(0.09, 0.14, -0.28);
  const waterPulley = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 14)), alloyMat);
  waterPulley.rotation.x = Math.PI * 0.5;
  waterPulley.position.set(-0.08, 0.15, -0.28);
  engineBayGroup.add(crankPulley, altPulley, waterPulley);

  // V-Bank sculpted cylinder heads with machined cooling fins, coil rails & headers
  const vBankGroup = new THREE.Group();
  for (const sgn of [-1, 1]) {
    const headBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.085, 0.50)), alloyMat);
    headBase.position.set(sgn * 0.17, 0.13, 0.02);
    headBase.rotation.z = -sgn * 0.55;
    const valveCover = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.055, 0.48)), headCoverMat);
    valveCover.position.set(sgn * 0.19, 0.18, 0.02);
    valveCover.rotation.z = -sgn * 0.55;
    const coilRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.035, 0.022, 0.44)), darkIronMat);
    coilRail.position.set(sgn * 0.21, 0.215, 0.02);
    coilRail.rotation.z = -sgn * 0.55;
    vBankGroup.add(headBase, valveCover, coilRail);

    for (let fin = -2; fin <= 2; fin++) {
      const rib = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.145, 0.010, 0.018)), chromeMat);
      rib.position.set(sgn * 0.195, 0.205, 0.02 + fin * 0.09);
      rib.rotation.z = -sgn * 0.55;
      vBankGroup.add(rib);
    }

    for (let p = 0; p < 4; p++) {
      const pipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 8)), headerPipeMat);
      pipe.position.set(sgn * 0.28, 0.09, -0.15 + p * 0.105);
      pipe.rotation.z = sgn * 0.72;
      vBankGroup.add(pipe);
    }
  }
  engineBayGroup.add(vBankGroup);

  // Sculpted Inline-4 / Inline-6 DOHC valve cover + ribbed cam gear cover + long-runner manifold
  const inlineGroup = new THREE.Group();
  const inlineHead = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.20, 0.09, 0.56)), alloyMat);
  inlineHead.position.set(0, 0.14, 0);
  const inlineCover = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.17, 0.065, 0.54)), headCoverMat);
  inlineCover.position.set(0, 0.21, 0);
  const camGearCover = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.04, 14)), darkIronMat);
  camGearCover.rotation.x = Math.PI * 0.5;
  camGearCover.position.set(0, 0.20, -0.27);
  inlineGroup.add(inlineHead, inlineCover, camGearCover);
  for (let p = 0; p < 4; p++) {
    const pipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.019, 0.019, 0.22, 8)), headerPipeMat);
    pipe.position.set(0.16, 0.13, -0.15 + p * 0.105);
    pipe.rotation.z = 0.75;
    inlineGroup.add(pipe);
  }
  engineBayGroup.add(inlineGroup);

  // Induction 1: Compact ribbed HEMI Roots blower + pulley snout + rounded 3-barrel shotgun scoop
  const hemiBlowerGroup = new THREE.Group();
  const blowerBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.21, 0.095, 0.36)), alloyMat);
  blowerBody.position.set(0, 0.215, 0.01);
  const blowerSnout = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.036, 0.13, 12)), chromeMat);
  blowerSnout.rotation.x = Math.PI * 0.5;
  blowerSnout.position.set(0, 0.215, -0.23);
  const blowerPulley = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.025, 16)), darkIronMat);
  blowerPulley.rotation.x = Math.PI * 0.5;
  blowerPulley.position.set(0, 0.215, -0.29);
  const scoopHousing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.072, 0.078, 0.22, 14)), chromeMat);
  scoopHousing.rotation.x = Math.PI * 0.5;
  scoopHousing.scale.set(1.25, 1, 0.72);
  scoopHousing.position.set(0, 0.29, -0.01);
  const scoopCavity = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.15, 0.055, 0.02)), darkIronMat);
  scoopCavity.position.set(0, 0.29, -0.115);
  hemiBlowerGroup.add(blowerBody, blowerSnout, blowerPulley, scoopHousing, scoopCavity);
  for (let rib = -3; rib <= 3; rib++) {
    const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.012, 0.016)), chromeMat);
    fin.position.set(0, 0.22, 0.01 + rib * 0.046);
    hemiBlowerGroup.add(fin);
  }
  for (const bx of [-0.044, 0, 0.044]) {
    const butterfly = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.018, 12)), butterflyRedMat);
    butterfly.rotation.x = Math.PI * 0.5;
    butterfly.position.set(bx, 0.29, -0.125);
    hemiBlowerGroup.add(butterfly);
  }
  engineBayGroup.add(hemiBlowerGroup);

  // Induction 2: Silver ribbed Roots supercharger
  const superchargerGroup = new THREE.Group();
  const scHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.23, 0.105, 0.42)), alloyMat);
  scHousing.position.set(0, 0.22, 0);
  const scSnout = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.13, 12)), chromeMat);
  scSnout.rotation.x = Math.PI * 0.5;
  scSnout.position.set(0, 0.22, -0.25);
  superchargerGroup.add(scHousing, scSnout);
  for (let rib = -3; rib <= 3; rib++) {
    const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.014, 0.016)), chromeMat);
    fin.position.set(0, 0.275, rib * 0.052);
    superchargerGroup.add(fin);
  }
  engineBayGroup.add(superchargerGroup);

  // Induction 3: Modern carbon-fiber Bi-Turbo / V12 twin-plenum cover
  const modernPlenumGroup = new THREE.Group();
  const carbonCover = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.075, 0.46)), carbonCoverMat);
  carbonCover.position.set(0, 0.215, 0.02);
  modernPlenumGroup.add(carbonCover);
  for (const sgn of [-1, 1]) {
    const stripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.016, 0.38)), stripeAccentMat);
    stripe.position.set(sgn * 0.09, 0.255, 0.02);
    modernPlenumGroup.add(stripe);
  }
  engineBayGroup.add(modernPlenumGroup);

  // Induction 4: V10 10-trumpet Individual Throttle Bodies
  const itbGroup = new THREE.Group();
  const trumpetGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.016, 0.10, 12));
  for (let row = 0; row < 5; row++) {
    for (const sgn of [-1, 1]) {
      const trumpet = new THREE.Mesh(trumpetGeo, chromeMat);
      trumpet.position.set(sgn * 0.065, 0.235, -0.17 + row * 0.085);
      trumpet.rotation.z = -sgn * 0.22;
      itbGroup.add(trumpet);
    }
  }
  engineBayGroup.add(itbGroup);

  // Twin front-mounted silver Turbo Snails + charge pipes
  const turboGroup = new THREE.Group();
  const snailGeo = trackGeo(new THREE.TorusGeometry(0.062, 0.028, 10, 18));
  const throatGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.042, 14));
  throatGeo.rotateX(Math.PI * 0.5);
  for (const sgn of [-1, 1]) {
    const snail = new THREE.Mesh(snailGeo, chromeMat);
    snail.position.set(sgn * 0.21, 0.14, -0.30);
    const throat = new THREE.Mesh(throatGeo, darkIronMat);
    throat.position.set(sgn * 0.21, 0.14, -0.32);
    turboGroup.add(snail, throat);
  }
  engineBayGroup.add(turboGroup);

  let lastEngineBayKey = '';
  const syncEngineBayVisuals = (_engineId: EngineSwapId, _turboTier: number, _liftMeters: number) => {
    const key = 'stock_bay_only';
    if (key === lastEngineBayKey) return;
    lastEngineBayKey = key;

    // Always keep the vehicle's authentic engine bay visible when the bonnet opens.
    // Engine upgrades still drive real sound profiles, HP/torque/RPM, turbo, and exhaust tuning.
    for (const m of engineOnlyMeshes) {
      m.visible = true;
    }
    for (let i = 0; i < engineEntries.length; i++) {
      engineEntries[i].hideUniform.value = 0;
    }
    engineBayGroup.visible = false;
  };

  // 1C. Preserve every car's exact factory 3D exhaust pipes — NEVER attach fake floating cylinder tips!
  // Upgrades strictly drive authentic exhaust audio, crackles/burbles, and flames straight out of the real pipes.
  const exhaustPipesGroup = new THREE.Group();
  exhaustPipesGroup.name = 'RealExhaustAnchor';
  exhaustPipesGroup.visible = false;
  chassisGroup.add(exhaustPipesGroup);

  const exhaustPipeGeos: THREE.BufferGeometry[] = [];
  const exhaustPipeMats: THREE.Material[] = [];
  const exhaustPipeTexs: THREE.Texture[] = [];

  let lastExhaustKey = '';
  const syncExhaustPipesVisual = (upgrade: VehicleUpgradeConfig) => {
    const spec = getExhaustVisualSpec(upgrade);
    const key = `${spec.stage}`;
    if (key === lastExhaustKey) return;
    lastExhaustKey = key;

    // Always keep fake rig hidden and anchor flames strictly inside the real factory tailpipe mouth
    exhaustPipesGroup.visible = false;
    onExhaustExtensionChange?.(0);
  };

  // 2. Real-life factory suspension baseline (no fake procedural cylinder struts inside wheel arches)
  const factorySusp = params.vehicleSpec
    ? getFactorySuspensionDefaults(params.vehicleSpec)
    : null;
  const factoryTravelFront = factorySusp?.travelFront ?? DEFAULT_TRAVEL_M;
  const factoryTravelRear = factorySusp?.travelRear ?? DEFAULT_TRAVEL_M;
  const factoryAvgTravel = (factoryTravelFront + factoryTravelRear) * 0.5;
  const factoryTravelRake = factoryTravelRear - factoryTravelFront;
  const factoryStiffFront = factorySusp?.stiffnessFront ?? DEFAULT_STIFFNESS;
  const factoryStiffRear = factorySusp?.stiffnessRear ?? DEFAULT_STIFFNESS;

  // 2B. Real-time tri-planar vinyl decal projection (lazy 2D atlas allocated only when vinyls > 0)
  const isMobileEnv =
    typeof navigator !== 'undefined' &&
    (/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  let vinylCanvas: HTMLCanvasElement | null = null;
  let vinylTexture: THREE.CanvasTexture | null = null;
  const vinylAtlasUniform: { value: THREE.Texture } = {
    value: getEmptyVinylAtlasTexture(),
  };
  const ensureVinylTexture = () => {
    if (vinylCanvas && vinylTexture) return;
    if (typeof document === 'undefined') return;
    const dim = isMobileEnv ? 512 : 1024;
    vinylCanvas = document.createElement('canvas');
    vinylCanvas.width = dim;
    vinylCanvas.height = dim;
    vinylTexture = new THREE.CanvasTexture(vinylCanvas);
    vinylTexture.colorSpace = THREE.SRGBColorSpace;
    vinylTexture.minFilter = THREE.LinearFilter;
    vinylTexture.magFilter = THREE.LinearFilter;
    vinylTexture.generateMipmaps = false;
    vinylAtlasUniform.value = vinylTexture;
  };
  const vinylEnabledUniform = { value: 0 };
  const decalMinUniform = { value: paintBoundsMin.clone() };
  const decalSizeUniform = { value: paintBoundsSize.clone() };

  if (!remoteLightweight) {
    for (let i = 0; i < exteriorPaintMats.length; i++) {
      const mat = exteriorPaintMats[i].mat;
      const prevCompile = mat.onBeforeCompile;
      mat.onBeforeCompile = (shader, renderer) => {
        if (prevCompile) prevCompile.call(mat, shader, renderer);
        shader.uniforms.uVinylAtlas = vinylAtlasUniform;
        shader.uniforms.uVinylEnabled = vinylEnabledUniform;
        shader.uniforms.uDecalMin = decalMinUniform;
        shader.uniforms.uDecalSize = decalSizeUniform;
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            '#include <common>\nvarying vec3 vDecalPos;\nvarying vec3 vDecalNormal;',
          )
          .replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvDecalPos = position;\nvDecalNormal = normal;',
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            varying vec3 vDecalPos;
            varying vec3 vDecalNormal;
            uniform sampler2D uVinylAtlas;
            uniform float uVinylEnabled;
            uniform vec3 uDecalMin;
            uniform vec3 uDecalSize;`,
          )
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            if (uVinylEnabled > 0.5) {
              vec3 pNorm = clamp((vDecalPos - uDecalMin) / max(uDecalSize, vec3(0.01)), 0.0, 1.0);
              vec3 nDir = normalize(vDecalNormal);
              vec3 nAbs = abs(nDir);

              float sideU = nDir.x >= 0.0 ? (1.0 - pNorm.z) : pNorm.z;
              vec2 uvSide = vec2(clamp(sideU, 0.01, 0.99) * 0.5, 0.5 + clamp(pNorm.y, 0.01, 0.99) * 0.5);
              vec4 colSide = texture2D(uVinylAtlas, uvSide);
              float wSide = smoothstep(0.32, 0.68, nAbs.x) * (1.0 - smoothstep(0.55, 0.85, nAbs.y));
              diffuseColor.rgb = mix(diffuseColor.rgb, colSide.rgb, colSide.a * wSide);

              vec2 uvTop = vec2(0.5 + clamp(1.0 - pNorm.x, 0.01, 0.99) * 0.5, 0.5 + clamp(pNorm.z, 0.01, 0.99) * 0.5);
              vec4 colTop = texture2D(uVinylAtlas, uvTop);
              float wTop = smoothstep(0.38, 0.72, nDir.y);
              diffuseColor.rgb = mix(diffuseColor.rgb, colTop.rgb, colTop.a * wTop);

              vec2 uvFront = vec2(clamp(1.0 - pNorm.x, 0.01, 0.99) * 0.5, clamp(pNorm.y, 0.01, 0.99) * 0.5);
              vec4 colFront = texture2D(uVinylAtlas, uvFront);
              float wFront = smoothstep(0.38, 0.72, nDir.z);
              diffuseColor.rgb = mix(diffuseColor.rgb, colFront.rgb, colFront.a * wFront);

              vec2 uvRear = vec2(0.5 + clamp(pNorm.x, 0.01, 0.99) * 0.5, clamp(pNorm.y, 0.01, 0.99) * 0.5);
              vec4 colRear = texture2D(uVinylAtlas, uvRear);
              float wRear = smoothstep(0.38, 0.72, -nDir.z);
              diffuseColor.rgb = mix(diffuseColor.rgb, colRear.rgb, colRear.a * wRear);
            }`,
          );
      };
      mat.customProgramCacheKey = () => 'car_paint_vinyl_v1';
      mat.needsUpdate = true;
    }
  }

  const wheelTintUniform = { value: new THREE.Vector4(1, 1, 1, 0) };
  const frontWheelDimsUniform = { value: new THREE.Vector2(1, 1) }; // x = rimScale, y = widthScale
  const rearWheelDimsUniform = { value: new THREE.Vector2(1, 1) };
  const tyreCompoundUniform = { value: 0 };
  const tyreRepeatUniform = { value: 6.0 };
  const tyreTreadMapUniform: { value: THREE.Texture } = {
    value: getCompoundTireTextures('TOURING')?.map ?? getWhitePaintMap(),
  };
  const tyreBumpMapUniform: { value: THREE.Texture } = {
    value: getCompoundTireTextures('TOURING')?.bumpMap ?? getWhitePaintMap(),
  };

  interface CornerWheelMount {
    label: 'fl' | 'fr' | 'rl' | 'rr';
    unit: WheelRigUnit;
    mountGroup: THREE.Group;
    originalMeshes: THREE.Mesh[];
    baseRadius: number;
    baseWidth: number;
    handle: Custom3DWheelHandle | null;
    sidewallTextMesh: THREE.Mesh;
  }

  const spinChildMeshSet = new Set<THREE.Mesh>();
  for (const k of ['fl', 'fr', 'rl', 'rr'] as const) {
    const u = wheels[k];
    if (!u || u.isBoneRig) continue;
    u.spinPivot.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !hasAncestorNamed(m, /^brake_|caliper|calliper|disc|rotor/i, 3)) {
        spinChildMeshSet.add(m);
      }
    });
  }

  const detectedWheelMeshes: Array<{
    mesh: THREE.Mesh;
    centerWorld: THREE.Vector3;
    radius: number;
    width: number;
  }> = [];
  const detectedWheelMeshSet = new Set<THREE.Mesh>();
  const tmpWheelBox = new THREE.Box3();
  const tmpWheelSize = new THREE.Vector3();
  model.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    if (hasAncestorNamed(m, /^brake_|caliper|calliper|disc|rotor/i, 3)) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const hasWheelMat =
      mats.some((mat) => /wheel1a|tire|tyre|wheel|rubber|rim|opona|blackalloy|perfwheel/i.test(mat?.name || '')) ||
      hasAncestorNamed(m, /^(wheel_.*_spin|rim_|tire_|vol_te37|anchor_wheel)/i, 4) ||
      spinChildMeshSet.has(m);
    const hasNonWheelMat = mats.every((mat) =>
      /caliper|calliper|disc|rotor|ext_disc/i.test(mat?.name || ''),
    );
    if (!hasWheelMat || hasNonWheelMat) return;
    tmpWheelBox.setFromObject(m);
    if (!tmpWheelBox.isEmpty()) {
      tmpWheelBox.getSize(tmpWheelSize);
      const radius = Math.max(0.24, tmpWheelSize.y * 0.5);
      const width = Math.max(0.18, Math.min(0.45, tmpWheelSize.x));
      detectedWheelMeshes.push({
        mesh: m,
        centerWorld: tmpWheelBox.getCenter(new THREE.Vector3()),
        radius,
        width,
      });
      detectedWheelMeshSet.add(m);
    }
  });

  const modelMidZ =
    ((wheels.fl?.basePos.z ?? -1.35) + (wheels.rl?.basePos.z ?? 1.35)) * 0.5;
  const cornerCentersLocalForMulti = (['fl', 'fr', 'rl', 'rr'] as const)
    .map((k) => {
      const u = wheels[k];
      if (!u) return null;
      const worldCenter = u.basePos.clone().applyMatrix4(root.matrixWorld);
      return {
        isFront: k === 'fl' || k === 'fr',
        radius: Math.max(0.22, u.radius || 0.36),
        worldCenter,
        localCenter: new THREE.Vector3(),
      };
    })
    .filter((v): v is NonNullable<typeof v> => Boolean(v));

  // Stamp rest-pose cylindrical tire coordinates & radial/axial deformation vectors onto each wheel geometry
  // so WHEEL SIZE, RIM SIZE, WIDTH, and tread patterns work at 60fps with zero oval wobble!
  const stampedTireGeos = new Set<THREE.BufferGeometry>();
  const _tBox = new THREE.Box3();
  const _tCenter = new THREE.Vector3();
  const _tSize = new THREE.Vector3();
  const _tAxis = new THREE.Vector3();
  const _tRef = new THREE.Vector3();
  const _tOrtho = new THREE.Vector3();
  const _tVert = new THREE.Vector3();
  const _tRel = new THREE.Vector3();
  const _meshInv = new THREE.Matrix4();

  for (const dw of detectedWheelMeshes) {
    if (remoteLightweight) break;
    const mesh = dw.mesh;
    const geo = mesh.geometry;
    if (!geo?.attributes?.position) continue;
    if (geo.attributes.aTirePolar && geo.attributes.aWheelRadial && stampedTireGeos.has(geo)) {
      stampedTireGeos.add(geo);
      continue;
    }

    if (!geo.boundingBox) geo.computeBoundingBox();
    _tBox.copy(geo.boundingBox!);
    _tBox.getCenter(_tCenter);
    _tBox.getSize(_tSize);

    const posAttr = geo.attributes.position;
    const count = posAttr.count;
    const polarArr = new Float32Array(count * 4);
    const radialArr = new Float32Array(count * 3);
    const axialArr = new Float32Array(count * 3);
    const axleFlagArr = new Float32Array(count);

    // Check if this geometry holds multiple wheels merged together in mesh space
    const spansMultipleWheels = Math.max(_tSize.x, _tSize.y, _tSize.z) > 1.25;
    if (spansMultipleWheels && cornerCentersLocalForMulti.length > 0) {
      mesh.updateMatrixWorld(true);
      _meshInv.copy(mesh.matrixWorld).invert();
      const xAxisLocal = new THREE.Vector3(1, 0, 0)
        .applyMatrix4(root.matrixWorld)
        .sub(new THREE.Vector3(0, 0, 0).applyMatrix4(root.matrixWorld));
      const meshLocalX = xAxisLocal.transformDirection(_meshInv).normalize();
      const meshLocalY = new THREE.Vector3(0, 1, 0).transformDirection(
        new THREE.Matrix4().multiplyMatrices(_meshInv, root.matrixWorld),
      ).normalize();
      const meshLocalZ = new THREE.Vector3().crossVectors(meshLocalX, meshLocalY).normalize();
      for (const cc of cornerCentersLocalForMulti) {
        cc.localCenter.copy(cc.worldCenter).applyMatrix4(_meshInv);
      }

      for (let i = 0; i < count; i++) {
        _tVert.fromBufferAttribute(posAttr, i);
        let bestCorner = cornerCentersLocalForMulti[0];
        let bestD2 = Infinity;
        for (let c = 0; c < cornerCentersLocalForMulti.length; c++) {
          const d2 = _tVert.distanceToSquared(cornerCentersLocalForMulti[c].localCenter);
          if (d2 < bestD2) {
            bestD2 = d2;
            bestCorner = cornerCentersLocalForMulti[c];
          }
        }
        _tRel.subVectors(_tVert, bestCorner.localCenter);
        const axial = _tRel.dot(meshLocalX);
        const uRad = _tRel.dot(meshLocalY);
        const vRad = _tRel.dot(meshLocalZ);
        const rLen = Math.hypot(uRad, vRad);
        const outerR = Math.max(0.18, bestCorner.radius);
        const halfW = outerR * 0.42;
        if (rLen <= outerR * 1.45 && Math.abs(axial) <= halfW * 1.65) {
          const idx4 = i * 4;
          const idx3 = i * 3;
          polarArr[idx4] = uRad / outerR;
          polarArr[idx4 + 1] = vRad / outerR;
          polarArr[idx4 + 2] = axial / halfW;
          polarArr[idx4 + 3] = rLen / outerR;
          radialArr[idx3] = meshLocalY.x * uRad + meshLocalZ.x * vRad;
          radialArr[idx3 + 1] = meshLocalY.y * uRad + meshLocalZ.y * vRad;
          radialArr[idx3 + 2] = meshLocalY.z * uRad + meshLocalZ.z * vRad;
          axialArr[idx3] = meshLocalX.x * axial;
          axialArr[idx3 + 1] = meshLocalX.y * axial;
          axialArr[idx3 + 2] = meshLocalX.z * axial;
        }
        axleFlagArr[i] = bestCorner.isFront ? 1.0 : 0.0;
      }
    } else {
      // Single-wheel geometry: thinnest bounding dimension in local space is exact spin axis
      if (_tSize.x <= _tSize.y && _tSize.x <= _tSize.z) {
        _tAxis.set(1, 0, 0);
        _tRef.set(0, 1, 0);
      } else if (_tSize.y <= _tSize.x && _tSize.y <= _tSize.z) {
        _tAxis.set(0, 1, 0);
        _tRef.set(1, 0, 0);
      } else {
        _tAxis.set(0, 0, 1);
        _tRef.set(1, 0, 0);
      }
      _tOrtho.crossVectors(_tAxis, _tRef).normalize();

      const halfW = Math.max(0.04, (_tSize.x * _tAxis.x + _tSize.y * _tAxis.y + _tSize.z * _tAxis.z) * 0.5);
      const outerR = Math.max(
        0.12,
        Math.max(
          _tAxis.x > 0.5 ? 0 : _tSize.x,
          _tAxis.y > 0.5 ? 0 : _tSize.y,
          _tAxis.z > 0.5 ? 0 : _tSize.z,
        ) * 0.5,
      );
      const meshCenterInRoot = dw.centerWorld.clone().applyMatrix4(
        new THREE.Matrix4().copy(root.matrixWorld).invert(),
      );
      const isFrontMesh = meshCenterInRoot.z <= modelMidZ;

      for (let i = 0; i < count; i++) {
        _tVert.fromBufferAttribute(posAttr, i);
        _tRel.subVectors(_tVert, _tCenter);
        const axial = _tRel.dot(_tAxis);
        const uRad = _tRel.dot(_tRef);
        const vRad = _tRel.dot(_tOrtho);
        const rLen = Math.hypot(uRad, vRad);
        const idx4 = i * 4;
        const idx3 = i * 3;
        polarArr[idx4] = uRad / outerR;
        polarArr[idx4 + 1] = vRad / outerR;
        polarArr[idx4 + 2] = axial / halfW;
        polarArr[idx4 + 3] = rLen / outerR;
        radialArr[idx3] = _tRef.x * uRad + _tOrtho.x * vRad;
        radialArr[idx3 + 1] = _tRef.y * uRad + _tOrtho.y * vRad;
        radialArr[idx3 + 2] = _tRef.z * uRad + _tOrtho.z * vRad;
        axialArr[idx3] = _tAxis.x * axial;
        axialArr[idx3 + 1] = _tAxis.y * axial;
        axialArr[idx3 + 2] = _tAxis.z * axial;
        axleFlagArr[i] = isFrontMesh ? 1.0 : 0.0;
      }
    }

    geo.setAttribute('aTirePolar', new THREE.BufferAttribute(polarArr, 4));
    geo.setAttribute('aWheelRadial', new THREE.BufferAttribute(radialArr, 3));
    geo.setAttribute('aWheelAxial', new THREE.BufferAttribute(axialArr, 3));
    geo.setAttribute('aWheelAxleFlag', new THREE.BufferAttribute(axleFlagArr, 1));
    stampedTireGeos.add(geo);
  }

  // Ensure any fallback wheel-mesh material (including uploaded GLBs with generic tire material names) gets hooked
  const tireMatSet = new Set<THREE.MeshStandardMaterial>(tireRubberMats);
  const wheelMatSet = new Set<THREE.MeshStandardMaterial>(wheelPaintMats.map((e) => e.mat));
  for (const dw of detectedWheelMeshes) {
    const mats = Array.isArray(dw.mesh.material) ? dw.mesh.material : [dw.mesh.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std || !('color' in std)) continue;
      if (!tireMatSet.has(std) && !wheelMatSet.has(std)) {
        tireMatSet.add(std);
      }
    }
  }

  // Ensure any non-wheel mesh sharing a hooked material gets zeroed deformation attributes
  const allHookedMats = new Set<THREE.Material>([...wheelMatSet, ...tireMatSet]);
  model.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.geometry?.attributes?.position) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    if (!mats.some((mat) => allHookedMats.has(mat))) return;
    const cnt = m.geometry.attributes.position.count;
    if (!m.geometry.attributes.aTirePolar) {
      m.geometry.setAttribute('aTirePolar', new THREE.BufferAttribute(new Float32Array(cnt * 4), 4));
    }
    if (!m.geometry.attributes.aWheelRadial) {
      m.geometry.setAttribute('aWheelRadial', new THREE.BufferAttribute(new Float32Array(cnt * 3), 3));
    }
    if (!m.geometry.attributes.aWheelAxial) {
      m.geometry.setAttribute('aWheelAxial', new THREE.BufferAttribute(new Float32Array(cnt * 3), 3));
    }
    if (!m.geometry.attributes.aWheelAxleFlag) {
      m.geometry.setAttribute('aWheelAxleFlag', new THREE.BufferAttribute(new Float32Array(cnt), 1));
    }
  });

  const injectTireTreadShader = (
    mat: THREE.MeshStandardMaterial,
    includeWheelTint: boolean,
    isWheelCombinedMat: boolean,
    _idx: number,
  ) => {
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) prevCompile.call(mat, shader, renderer);
      if (includeWheelTint) {
        shader.uniforms.uWheelTint = wheelTintUniform;
      }
      shader.uniforms.uFrontWheelDims = frontWheelDimsUniform;
      shader.uniforms.uRearWheelDims = rearWheelDimsUniform;
      shader.uniforms.uTyreCompound = tyreCompoundUniform;
      shader.uniforms.uTyreRepeat = tyreRepeatUniform;
      shader.uniforms.uTyreTreadMap = tyreTreadMapUniform;
      shader.uniforms.uTyreBumpMap = tyreBumpMapUniform;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec4 aTirePolar;
          attribute vec3 aWheelRadial;
          attribute vec3 aWheelAxial;
          attribute float aWheelAxleFlag;
          uniform vec2 uFrontWheelDims;
          uniform vec2 uRearWheelDims;
          varying vec4 vTirePolar;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vTirePolar = aTirePolar;
          vec2 wDims = mix(uRearWheelDims, uFrontWheelDims, clamp(aWheelAxleFlag, 0.0, 1.0));
          float rNormW = aTirePolar.w;
          if (rNormW > 0.0001) {
            float rimRadFactor = mix(1.0, wDims.x, smoothstep(0.95, 0.68, rNormW));
            transformed += aWheelRadial * (rimRadFactor - 1.0) + aWheelAxial * (wDims.y - 1.0);
          } else {
            transformed += aWheelAxial * (wDims.y - 1.0);
          }`,
        );

      const tintFrag = includeWheelTint
        ? `
          if (uWheelTint.a > 0.5) {
            float maxChTint = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
            float minChTint = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
            float isSpokeTint = smoothstep(0.11, 0.24, maxChTint) * (1.0 - smoothstep(0.06, 0.14, minChTint * (1.0 - maxChTint)));
            float lumTint = max(0.32, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)) * 1.35);
            diffuseColor.rgb = mix(diffuseColor.rgb, uWheelTint.rgb * lumTint, isSpokeTint);
          }`
        : '';

      const rubberMaskExpr = isWheelCombinedMat
        ? 'float maxChRub = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)); float isRub = 1.0 - smoothstep(0.15, 0.28, maxChRub);'
        : 'float isRub = 1.0;';

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec4 vTirePolar;
          ${includeWheelTint ? 'uniform vec4 uWheelTint;' : ''}
          uniform float uTyreCompound;
          uniform float uTyreRepeat;
          uniform sampler2D uTyreTreadMap;
          uniform sampler2D uTyreBumpMap;`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          ${tintFrag}
          float treadMaskVal = 0.0;
          float treadHeightVal = 0.85;
          if (vTirePolar.w > 0.72) {
            ${rubberMaskExpr}
            float crownMask = smoothstep(0.86, 0.945, vTirePolar.w) * (1.0 - smoothstep(0.88, 0.99, abs(vTirePolar.z)));
            float sideMask = smoothstep(0.72, 0.88, vTirePolar.w) * isRub;
            treadMaskVal = crownMask * isRub;
            float uAng = atan(vTirePolar.y, vTirePolar.x) / 6.2831853 + 0.5;
            vec2 tUv = vec2(fract(uAng * uTyreRepeat), clamp(vTirePolar.z * 0.52 + 0.5, 0.02, 0.98));
            vec3 tCol = texture2D(uTyreTreadMap, tUv).rgb;
            treadHeightVal = texture2D(uTyreBumpMap, tUv).r;
            // Subtle finite-difference bevel highlight along tread groove edges (branch-cut safe)
            float hU = texture2D(uTyreBumpMap, vec2(fract(tUv.x + 0.008), tUv.y)).r;
            float hV = texture2D(uTyreBumpMap, vec2(tUv.x, clamp(tUv.y + 0.012, 0.02, 0.98))).r;
            float grooveEdge = clamp((treadHeightVal - hU) * 0.65 + (treadHeightVal - hV) * 0.55, -0.45, 0.45);
            vec3 compoundAlbedo = tCol * (1.0 + grooveEdge * 0.68);
            vec3 offroadSideTint = vec3(0.145, 0.155, 0.175);
            vec3 touringSideTint = vec3(0.088, 0.095, 0.112);
            vec3 sportSideTint = vec3(0.058, 0.064, 0.078);
            vec3 slickSideTint = vec3(0.036, 0.040, 0.048);
            vec3 sidewallTint = uTyreCompound < 0.5 ? touringSideTint : (uTyreCompound < 1.5 ? offroadSideTint : (uTyreCompound < 2.5 ? sportSideTint : slickSideTint));
            diffuseColor.rgb = mix(diffuseColor.rgb, sidewallTint, sideMask * 0.72);
            diffuseColor.rgb = mix(diffuseColor.rgb, compoundAlbedo, treadMaskVal * 0.92);
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (vTirePolar.w > 0.72) {
            if (uTyreCompound > 2.5) {
              roughnessFactor = clamp(roughnessFactor * 0.68, 0.40, 0.64);
            } else if (uTyreCompound > 0.5 && uTyreCompound < 1.5) {
              roughnessFactor = clamp(roughnessFactor * 1.15, 0.74, 0.96);
            }
            roughnessFactor = mix(roughnessFactor, mix(0.95, roughnessFactor, smoothstep(0.20, 0.75, treadHeightVal)), treadMaskVal);
          }`,
        );
    };
    mat.customProgramCacheKey = () =>
      includeWheelTint
        ? 'wheel_spoke_tint_tread_v3'
        : isWheelCombinedMat
          ? 'wheel_combined_tread_v3'
          : 'tire_compound_tread_v3';
    mat.needsUpdate = true;
  };

  if (!remoteLightweight) {
    let matHookIdx = 0;
    for (const wMat of wheelMatSet) {
      injectTireTreadShader(wMat, Boolean(wMat.map), true, matHookIdx++);
    }
    for (const tMat of tireMatSet) {
      injectTireTreadShader(tMat, false, false, matHookIdx++);
    }
  }

  // Shared lazy tire sidewall lettering canvas/texture (allocated only when user writes text)
  let sidewallCanvas: HTMLCanvasElement | null = null;
  let sidewallTexture: THREE.CanvasTexture | null = null;
  const sidewallTextMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const ensureSidewallTexture = () => {
    if (sidewallCanvas && sidewallTexture) return;
    if (typeof document === 'undefined') return;
    sidewallCanvas = document.createElement('canvas');
    sidewallCanvas.width = 512;
    sidewallCanvas.height = 512;
    sidewallTexture = new THREE.CanvasTexture(sidewallCanvas);
    sidewallTexture.colorSpace = THREE.SRGBColorSpace;
    sidewallTexture.anisotropy = 4;
    sidewallTextMat.map = sidewallTexture;
    sidewallTextMat.needsUpdate = true;
  };
  const sidewallRingGeo = getSharedTireSidewallTextGeometry();

  // Collect exact paint meshes using exteriorPaintMats so raycast & decal projection match shader space 1:1
  const paintMatSet = new Set<THREE.Material>(exteriorPaintMats.map((e) => e.mat));
  const paintMeshes: THREE.Mesh[] = [];
  model.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    if (mats.some((mat) => paintMatSet.has(mat))) {
      paintMeshes.push(m);
    }
  });

  const cornerMounts: CornerWheelMount[] = [];
  const wheelKeys = ['fl', 'fr', 'rl', 'rr'] as const;
  for (const key of wheelKeys) {
    const unit = wheels[key];
    if (!unit) continue;

    // Unit base position in world space
    const unitWorldPos = unit.basePos.clone().applyMatrix4(root.matrixWorld);
    const matchedMeshes: THREE.Mesh[] = [];
    let bestCenterWorld = unitWorldPos.clone();
    let bestDist = 0.65;
    let baseRadius = unit.radius || 0.36;
    let baseWidth = 0.29;

    for (const dw of detectedWheelMeshes) {
      const dist = Math.hypot(dw.centerWorld.x - unitWorldPos.x, dw.centerWorld.z - unitWorldPos.z);
      if (dist < 0.45) {
        matchedMeshes.push(dw.mesh);
      }
      if (dist < bestDist) {
        bestDist = dist;
        bestCenterWorld = dw.centerWorld.clone();
        baseRadius = dw.radius;
        baseWidth = dw.width;
      }
    }

    root.updateMatrixWorld(true);
    const rootToSpin = new THREE.Matrix4()
      .copy(unit.spinPivot.matrixWorld)
      .invert()
      .multiply(root.matrixWorld);
    const hubLocalPos = bestCenterWorld.clone().applyMatrix4(rootToSpin);
    hubLocalPos.y = 0;
    hubLocalPos.z = 0;
    const sideSignRoot = unit.basePos.x >= 0 ? 1 : -1;
    const pOrig = new THREE.Vector3(0, 0, 0).applyMatrix4(rootToSpin);
    const pOut = new THREE.Vector3(sideSignRoot, 0, 0).applyMatrix4(rootToSpin);
    const localOutVec = pOut.sub(pOrig);
    const localScalePerWorldMeter = Math.max(0.01, localOutVec.length());
    const localOutDir = localOutVec.clone().normalize();

    const mountGroup = new THREE.Group();
    mountGroup.name = `CustomWheelMount_${key}`;
    mountGroup.position.copy(hubLocalPos);
    mountGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), localOutDir);
    mountGroup.scale.setScalar(localScalePerWorldMeter);
    unit.spinPivot.add(mountGroup);

    const sidewallTextMesh = new THREE.Mesh(sidewallRingGeo, sidewallTextMat);
    sidewallTextMesh.name = `TireSidewallText_${key}`;
    sidewallTextMesh.visible = false;
    sidewallTextMesh.renderOrder = 3;
    mountGroup.add(sidewallTextMesh);

    cornerMounts.push({
      label: key,
      unit,
      mountGroup,
      originalMeshes: matchedMeshes,
      baseRadius,
      baseWidth,
      handle: null,
      sidewallTextMesh,
    });
  }

  // Visible articulated colored coilover shocks inside each wheel well (connecting chassis strut tower to wheel upright)
  interface WheelWellShockRig {
    label: 'fl' | 'fr' | 'rl' | 'rr';
    unit: WheelRigUnit;
    sideSign: number;
    inboardOffset: number;
    baseRadius: number;
    upperChassisLocal: THREE.Vector3;
    restLen: number;
    upperGroup: THREE.Group;
    lowerGroup: THREE.Group;
    coilMesh: THREE.Mesh;
    lowerPerch: THREE.Mesh;
    springTopY: number;
    lowerSeatClearance: number;
  }

  const shockGeos: THREE.BufferGeometry[] = [];
  const shockMats: THREE.Material[] = [];
  const shockRigs: WheelWellShockRig[] = [];

  const getCoilHelixGeo = (): THREE.BufferGeometry => {
    const turns = 7.5;
    const radius = 0.044;
    const pts: THREE.Vector3[] = [];
    const steps = 64;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const ang = t * turns * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(ang) * radius, t, Math.sin(ang) * radius));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const g = new THREE.TubeGeometry(curve, 72, 0.0085, 7, false);
    shockGeos.push(g);
    return g;
  };

  const coilSpringMat = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    roughness: 0.24,
    metalness: 0.62,
  });
  const shockBodyMat = new THREE.MeshStandardMaterial({
    color: 0x2a303b,
    roughness: 0.30,
    metalness: 0.80,
  });
  const shockGoldMat = new THREE.MeshStandardMaterial({
    color: 0xd4a024,
    roughness: 0.22,
    metalness: 0.86,
  });
  const shockChromeMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.12,
    metalness: 0.94,
  });
  const shockMountMat = new THREE.MeshStandardMaterial({
    color: 0x161a22,
    roughness: 0.50,
    metalness: 0.55,
  });
  shockMats.push(coilSpringMat, shockBodyMat, shockGoldMat, shockChromeMat, shockMountMat);

  if (!remoteLightweight && cornerMounts.length > 0) {
    const sharedHelixGeo = getCoilHelixGeo();
    for (const cm of cornerMounts) {
      const sideSign = cm.unit.basePos.x >= 0 ? 1 : -1;
      const inboardOffset = Math.min(0.24, Math.max(0.145, cm.baseWidth * 0.56));
      const isFront = cm.label === 'fl' || cm.label === 'fr';
      const upperChassisLocal = new THREE.Vector3(
        cm.unit.basePos.x - sideSign * inboardOffset,
        cm.unit.basePos.y + cm.baseRadius * 0.96 - bottomOffsetY,
        cm.unit.basePos.z + (isFront ? 0.025 : -0.025),
      );
      const lowerRest = new THREE.Vector3(
        cm.unit.basePos.x - sideSign * (inboardOffset * 0.86),
        cm.unit.basePos.y + cm.baseRadius * 0.16,
        cm.unit.basePos.z,
      );
      const upperRestRoot = upperChassisLocal
        .clone()
        .add(new THREE.Vector3(0, bottomOffsetY, 0));
      const restLen = Math.max(0.22, upperRestRoot.distanceTo(lowerRest));

      const upperGroup = new THREE.Group();
      upperGroup.name = `WheelWellShockRig_${cm.label}_upper`;
      const lowerGroup = new THREE.Group();
      lowerGroup.name = `WheelWellShockRig_${cm.label}_lower`;

      const topHat = new THREE.Mesh(
        (() => {
          const g = new THREE.CylinderGeometry(0.036, 0.044, 0.026, 12);
          g.translate(0, 0.013, 0);
          shockGeos.push(g);
          return g;
        })(),
        shockMountMat,
      );
      const bodyLen = restLen * 0.44;
      const upperBody = new THREE.Mesh(
        (() => {
          const g = new THREE.CylinderGeometry(0.024, 0.024, bodyLen, 12);
          g.translate(0, bodyLen * 0.5 + 0.02, 0);
          shockGeos.push(g);
          return g;
        })(),
        shockBodyMat,
      );
      const springTopY = bodyLen * 0.20 + 0.02;
      const upperPerch = new THREE.Mesh(
        (() => {
          const g = new THREE.CylinderGeometry(0.052, 0.046, 0.018, 14);
          shockGeos.push(g);
          return g;
        })(),
        shockGoldMat,
      );
      upperPerch.position.y = springTopY;

      const lowerSeatClearance = restLen * 0.15;
      const lowerPerch = new THREE.Mesh(
        (() => {
          const g = new THREE.CylinderGeometry(0.048, 0.052, 0.018, 14);
          shockGeos.push(g);
          return g;
        })(),
        shockGoldMat,
      );
      const initSpringLen = Math.max(0.08, restLen - springTopY - lowerSeatClearance);
      lowerPerch.position.y = springTopY + initSpringLen;

      const coilMesh = new THREE.Mesh(sharedHelixGeo, coilSpringMat);
      coilMesh.name = `WheelWellShockSpring_${cm.label}`;
      coilMesh.position.y = springTopY;
      coilMesh.scale.set(1, initSpringLen, 1);

      upperGroup.add(topHat, upperBody, upperPerch, lowerPerch, coilMesh);

      const lowerClevis = new THREE.Mesh(
        (() => {
          const g = new THREE.CylinderGeometry(0.024, 0.028, 0.045, 10);
          g.translate(0, 0.022, 0);
          shockGeos.push(g);
          return g;
        })(),
        shockMountMat,
      );
      const rodLen = restLen * 0.64;
      const pistonRod = new THREE.Mesh(
        (() => {
          const g = new THREE.CylinderGeometry(0.013, 0.013, rodLen, 10);
          g.translate(0, rodLen * 0.5 + 0.03, 0);
          shockGeos.push(g);
          return g;
        })(),
        shockChromeMat,
      );
      lowerGroup.add(lowerClevis, pistonRod);

      root.add(upperGroup, lowerGroup);
      shockRigs.push({
        label: cm.label,
        unit: cm.unit,
        sideSign,
        inboardOffset,
        baseRadius: cm.baseRadius,
        upperChassisLocal,
        restLen,
        upperGroup,
        lowerGroup,
        coilMesh,
        lowerPerch,
        springTopY,
        lowerSeatClearance,
      });
    }
  }

  let currentUpgrade: VehicleUpgradeConfig | null = null;
  let lastFinishKey = '';
  let lastWheelStyleId = 'stock';
  let lastWheelSizeKey = '';
  let lastTyreCompound: TyreCompound | '' = '';
  let lastVinylSignature = '';
  let lastTireTextSignature = '';
  let lastCharApplied = 1;
  let lastDirtApplied = 0;
  let lastBodyKitHexApplied = '';
  const _tmpCol = new THREE.Color();
  const _dirtColor = new THREE.Color(0x6e5a42);

  const applyFinish = (
    finish: string,
    charFactor = 1,
    customHex = '',
    dirt01 = lastDirtApplied,
    bodyKitHex = lastBodyKitHexApplied,
  ) => {
    lastCharApplied = charFactor;
    lastDirtApplied = Math.max(0, Math.min(1, dirt01));
    lastBodyKitHexApplied = bodyKitHex;
    const dirtAmt = lastDirtApplied;
    const preset = EXTERIOR_FINISH_PRESETS[finish] ?? EXTERIOR_FINISH_PRESETS.Original;
    const hasHex = /^#[0-9a-fA-F]{6}$/.test(customHex);
    const isOriginalUntouched = finish === 'Original' && !hasHex;
    const envIntensity =
      finish === 'Chrome'
        ? 1.85
        : finish === 'Metallic'
          ? 1.45
          : finish === 'Gloss' || finish === 'Main'
            ? 1.25
            : finish === 'Satin'
              ? 1.15
              : finish === 'Matte'
                ? 0.9
                : 0.85;
    const whiteMap = getWhitePaintMap();

    const applyEntryPaint = (entry: ExteriorPaintEntry, overrideHex = '') => {
      const useOverrideHex = /^#[0-9a-fA-F]{6}$/.test(overrideHex);
      if (useOverrideHex) {
        // Swap to cached 1x1 white map instead of null so USE_MAP stays unchanged (zero shader recompile/black flash)
        entry.mat.map = entry.origMap ? whiteMap : null;
        _tmpCol.set(overrideHex).multiplyScalar(charFactor);
      } else if (hasHex) {
        entry.mat.map = entry.origMap ? whiteMap : null;
        _tmpCol.set(customHex).multiplyScalar(charFactor);
      } else if (typeof preset.hex === 'number') {
        entry.mat.map = entry.origMap ? whiteMap : null;
        _tmpCol.setHex(preset.hex).multiplyScalar(charFactor);
      } else if (finish === 'Chrome') {
        entry.mat.map = entry.origMap ? whiteMap : null;
        _tmpCol.setHex(0xdce4ef).multiplyScalar(charFactor);
      } else {
        entry.mat.map = entry.origMap;
        _tmpCol.copy(entry.baseColor).multiplyScalar(charFactor);
      }
      // Keep the user's chosen permanent body color and finish 100% locked across every city
      // (never lerp paint toward brown dirt or dull gloss/clearcoat automatically while driving).
      void dirtAmt;
      entry.mat.color.copy(_tmpCol);
      const targetEnv =
        isOriginalUntouched && !useOverrideHex ? entry.baseEnvMapIntensity : envIntensity;
      entry.mat.envMapIntensity = targetEnv;
      entry.mat.roughness = Math.min(
        1,
        isOriginalUntouched && !useOverrideHex
          ? entry.baseRoughness
          : (preset.roughness ?? entry.baseRoughness),
      );
      entry.mat.metalness =
        isOriginalUntouched && !useOverrideHex
          ? entry.baseMetalness
          : (preset.metalness ?? entry.baseMetalness);
      const physMat = entry.mat as THREE.MeshPhysicalMaterial;
      if ('clearcoat' in physMat && typeof physMat.clearcoat === 'number') {
        physMat.clearcoat =
          isOriginalUntouched && !useOverrideHex
            ? entry.baseClearcoat
            : (preset.clearcoat ?? entry.baseClearcoat);
        physMat.clearcoatRoughness = Math.min(
          1,
          isOriginalUntouched && !useOverrideHex
            ? entry.baseClearcoatRoughness
            : (preset.clearcoatRoughness ?? entry.baseClearcoatRoughness),
        );
      }
    };

    for (const entry of exteriorPaintMats) {
      applyEntryPaint(entry);
    }
    for (const entry of bodyKitPaintEntries) {
      applyEntryPaint(entry, bodyKitHex);
    }
  };

  const applyPaintColorsOnly = (
    finish: string,
    paintHex: string,
    windowHex: string,
    wheelHex: string,
    caliperHex: string,
    bodyKitHex = '',
  ) => {
    applyFinish(finish, lastCharApplied, paintHex, lastDirtApplied, bodyKitHex);

    // Window / Glass Tint & Color (always keep transmission=0 & transparent=true to avoid expensive shader recompiles)
    const hasWindowHex = /^#[0-9a-fA-F]{6}$/.test(windowHex);
    for (const gEntry of windowGlassMats) {
      const physGlass = gEntry.mat as THREE.MeshPhysicalMaterial;
      gEntry.mat.transparent = true;
      if ('transmission' in physGlass) physGlass.transmission = 0;
      if (hasWindowHex) {
        _tmpCol.set(windowHex);
        gEntry.mat.color.copy(_tmpCol);
        gEntry.mat.envMapIntensity = 0.25;
        const lum = 0.299 * _tmpCol.r + 0.587 * _tmpCol.g + 0.114 * _tmpCol.b;
        gEntry.mat.opacity = Math.max(0.55, Math.min(0.95, 0.92 - lum * 0.36));
        gEntry.mat.roughness = 0.10;
        gEntry.mat.metalness = 0.12;
      } else {
        gEntry.mat.color.copy(gEntry.baseColor);
        gEntry.mat.opacity = gEntry.baseOpacity;
        gEntry.mat.roughness = gEntry.baseRoughness;
        gEntry.mat.metalness = gEntry.baseMetalness;
        gEntry.mat.envMapIntensity = gEntry.baseEnvMapIntensity;
      }
    }

    // Calipers & matching anodized coilover spring accent color
    const hasCaliperHex = /^#[0-9a-fA-F]{6}$/.test(caliperHex);
    for (const cEntry of caliperPaintMats) {
      if (hasCaliperHex) {
        cEntry.mat.color.set(caliperHex);
      } else {
        cEntry.mat.color.copy(cEntry.baseColor);
      }
    }
    if (hasCaliperHex) {
      coilSpringMat.color.set(caliperHex);
    } else {
      coilSpringMat.color.setHex(0xe11d48);
    }

    // Stock Wheels / Rims tint + Custom 3D rims
    const hasWheelHex = /^#[0-9a-fA-F]{6}$/.test(wheelHex);
    if (hasWheelHex) {
      _tmpCol.set(wheelHex);
      wheelTintUniform.value.set(_tmpCol.r, _tmpCol.g, _tmpCol.b, 1);
    } else {
      wheelTintUniform.value.set(1, 1, 1, 0);
    }
    for (const wEntry of wheelPaintMats) {
      if (!wEntry.mat.map) {
        if (hasWheelHex) wEntry.mat.color.set(wheelHex);
        else wEntry.mat.color.copy(wEntry.baseColor);
      }
    }
    for (const cm of cornerMounts) {
      cm.handle?.applyTint(wheelHex);
    }
  };

  const applyPaintFast: VehicleTuningController['applyPaintFast'] = (opts) => {
    const finish = opts.exteriorFinish ?? currentUpgrade?.exteriorFinish ?? 'Original';
    const paintHex = opts.exteriorPaintHex ?? currentUpgrade?.exteriorPaintHex ?? '';
    const windowHex = opts.windowPaintHex ?? currentUpgrade?.windowPaintHex ?? '';
    const wheelHex = opts.wheelPaintHex ?? currentUpgrade?.wheelPaintHex ?? '';
    const caliperHex = opts.caliperPaintHex ?? currentUpgrade?.caliperPaintHex ?? '';
    const bodyKitHex = opts.bodyKitPaintHex ?? currentUpgrade?.bodyKitPaintHex ?? '';
    const wheelStyleId = currentUpgrade?.wheelStyleId || 'stock';
    lastFinishKey = `${finish}|${paintHex}|${windowHex}|${wheelHex}|${caliperHex}|${bodyKitHex}|${wheelStyleId}`;
    applyPaintColorsOnly(finish, paintHex, windowHex, wheelHex, caliperHex, bodyKitHex);
  };

  const applyVinylsFast: VehicleTuningController['applyVinylsFast'] = (vinyls) => {
    if (remoteLightweight) return;
    const list = vinyls || [];
    const vinylSig = list.length === 0 ? 'empty' : JSON.stringify(list);
    if (vinylSig === lastVinylSignature) return;
    lastVinylSignature = vinylSig;
    vinylEnabledUniform.value = list.length > 0 ? 1 : 0;
    if (list.length > 0) {
      ensureVinylTexture();
    }
    if (vinylCanvas && vinylTexture) {
      renderVinylAtlasCanvas(vinylCanvas, list);
      vinylTexture.needsUpdate = true;
    }
  };

  const _shockUpperPos = new THREE.Vector3();
  const _shockLowerPos = new THREE.Vector3();
  const _shockDirDown = new THREE.Vector3();
  const _shockDirUp = new THREE.Vector3();
  const _shockUnitY = new THREE.Vector3(0, 1, 0);
  const lastShockOffsets: [number, number, number, number] = [0, 0, 0, 0];

  const updateStruts = (shockOffsets?: readonly number[]) => {
    if (shockRigs.length === 0) return;
    if (shockOffsets) {
      for (let k = 0; k < 4; k++) {
        if (typeof shockOffsets[k] === 'number') {
          lastShockOffsets[k] = shockOffsets[k];
        }
      }
    }
    chassisGroup.updateMatrix();
    const rideOff =
      currentUpgrade
        ? Math.max(
            -0.09,
            Math.min(
              0.11,
              (((currentUpgrade.suspensionTravelFront + currentUpgrade.suspensionTravelRear) * 0.5) -
                factoryAvgTravel) *
                0.58,
            ),
          )
        : 0;
    const wbOff = widebodyMix * widebodyOutwardTrackM;

    for (let i = 0; i < shockRigs.length; i++) {
      const rig = shockRigs[i];
      const isFront = rig.label === 'fl' || rig.label === 'fr';
      const offsetM =
        (currentUpgrade
          ? isFront
            ? currentUpgrade.offsetFront
            : currentUpgrade.offsetRear
          : 0) + wbOff;
      const latShift = rig.sideSign * offsetM;

      _shockUpperPos.copy(rig.upperChassisLocal).applyMatrix4(chassisGroup.matrix);
      _shockUpperPos.x += latShift * 0.32;

      if (rig.unit.isBoneRig) {
        const idx =
          rig.label === 'fl' ? 0 : rig.label === 'fr' ? 1 : rig.label === 'rl' ? 2 : 3;
        const rawShock = (lastShockOffsets[idx] ?? 0) + rideOff;
        _shockLowerPos
          .set(
            rig.unit.basePos.x + latShift - rig.sideSign * (rig.inboardOffset * 0.86),
            rig.unit.basePos.y + rig.baseRadius * 0.16 + rawShock - bottomOffsetY,
            rig.unit.basePos.z,
          )
          .applyMatrix4(chassisGroup.matrix);
      } else {
        _shockLowerPos.set(
          rig.unit.steerPivot.position.x - rig.sideSign * (rig.inboardOffset * 0.86),
          rig.unit.steerPivot.position.y + rig.baseRadius * 0.16,
          rig.unit.steerPivot.position.z,
        );
      }

      _shockDirDown.subVectors(_shockLowerPos, _shockUpperPos);
      const dist = Math.max(0.14, _shockDirDown.length());
      _shockDirDown.divideScalar(dist);
      _shockDirUp.copy(_shockDirDown).negate();

      rig.upperGroup.position.copy(_shockUpperPos);
      rig.upperGroup.quaternion.setFromUnitVectors(_shockUnitY, _shockDirDown);

      const springLen = Math.max(
        0.045,
        dist - rig.springTopY - rig.lowerSeatClearance,
      );
      rig.coilMesh.scale.y = springLen;
      rig.lowerPerch.position.y = rig.springTopY + springLen;

      rig.lowerGroup.position.copy(_shockLowerPos);
      rig.lowerGroup.quaternion.setFromUnitVectors(_shockUnitY, _shockDirUp);
    }
  };

  const ownWheelId = getDefaultWheelIdForVehicle(params.vehicleSpec ?? null);
  let wheelSwapToken = 0;

  const mountDonorOrFallbackWheels = (spec: WheelSpec, tyreCompound: TyreCompound) => {
    const token = ++wheelSwapToken;
    const attachHandles = (builder: (cm: CornerWheelMount) => Custom3DWheelHandle) => {
      for (const cm of cornerMounts) {
        if (cm.handle) {
          cm.mountGroup.remove(cm.handle.group);
          cm.handle.dispose();
          cm.handle = null;
        }
        const handle = builder(cm);
        cm.mountGroup.add(handle.group);
        cm.handle = handle;
      }
      lastWheelSizeKey = '';
      lastTyreCompound = '';
    };

    const cachedTemplate = donorWheelTemplateCache.get(spec.id);
    if (cachedTemplate) {
      attachHandles((cm) =>
        instantiateDonorWheelHandle(cachedTemplate, spec, cm.baseRadius, cm.baseWidth, tyreCompound),
      );
      return;
    }

    // Brief immediate fallback while donor car GLB streams in, then replace cleanly with real car wheel
    attachHandles((cm) =>
      buildCustom3DWheelGroup(spec, cm.baseRadius, cm.baseWidth, tyreCompound),
    );
    void getOrExtractDonorWheelTemplate(spec)
      .then((template) => {
        if (token !== wheelSwapToken || !template) return;
        const activeCompound = currentUpgrade?.tyreCompound || tyreCompound;
        attachHandles((cm) =>
          instantiateDonorWheelHandle(template, spec, cm.baseRadius, cm.baseWidth, activeCompound),
        );
        if (currentUpgrade) {
          applyUpgrade(currentUpgrade);
        }
      })
      .catch(() => {
        // Keep lightweight fallback if network offline
      });
  };

  const applyUpgrade = (upgrade: VehicleUpgradeConfig) => {
    currentUpgrade = upgrade;

    // Update Engine lift height & swap 3D engine bay inside engine bay in real time
    const engineMeters = Math.max(-0.04, Math.min(0.08, (upgrade.engineHeightMm || 0) * 0.001));
    for (let i = 0; i < engineEntries.length; i++) {
      const entry = engineEntries[i];
      entry.uniform.value.copy(entry.localUpPerMeter).multiplyScalar(engineMeters);
    }
    syncEngineBayVisuals(upgrade.engineId || 'stock', upgrade.turboTier || 0, engineMeters);
    syncExhaustPipesVisual(upgrade);

    const paintHex = upgrade.exteriorPaintHex || '';
    const windowHex = upgrade.windowPaintHex || '';
    const wheelHex = upgrade.wheelPaintHex || '';
    const caliperHex = upgrade.caliperPaintHex || '';
    const bodyKitHex = upgrade.bodyKitPaintHex || '';
    const rawWheelStyleId = upgrade.wheelStyleId || 'stock';
    const wheelStyleId =
      rawWheelStyleId === 'stock' || (ownWheelId && rawWheelStyleId === ownWheelId)
        ? 'stock'
        : rawWheelStyleId;
    const tyreCompound = upgrade.tyreCompound || 'TOURING';
    const finishKey = `${upgrade.exteriorFinish}|${paintHex}|${windowHex}|${wheelHex}|${caliperHex}|${bodyKitHex}|${wheelStyleId}`;

    // Real-time 3D Wheel / Tire swap between the 3 cars across all 4 hubs
    if (wheelStyleId !== lastWheelStyleId) {
      lastWheelStyleId = wheelStyleId;
      const useCustom = wheelStyleId !== 'stock';
      const spec = useCustom ? getWheelSpecById(wheelStyleId) : null;

      for (const cm of cornerMounts) {
        for (const orig of cm.originalMeshes) {
          orig.visible = !useCustom;
        }
        if (!useCustom && cm.handle) {
          cm.mountGroup.remove(cm.handle.group);
          cm.handle.dispose();
          cm.handle = null;
        }
      }
      if (useCustom && spec) {
        mountDonorOrFallbackWheels(spec, tyreCompound);
      } else {
        wheelSwapToken++;
      }
      lastWheelSizeKey = '';
      lastTyreCompound = '';
    }

    // Real-time Tyre Compound tread shader & custom wheel texture sync
    if (tyreCompound !== lastTyreCompound) {
      lastTyreCompound = tyreCompound;
      tyreCompoundUniform.value =
        tyreCompound === 'OFFROAD' ? 1 : tyreCompound === 'SPORT' ? 2 : tyreCompound === 'SEMI-SLICK' ? 3 : 0;
      tyreRepeatUniform.value = tyreCompound === 'OFFROAD' ? 5.0 : 6.0;
      const maps = getCompoundTireTextures(tyreCompound);
      if (maps) {
        tyreTreadMapUniform.value = maps.map;
        tyreBumpMapUniform.value = maps.bumpMap;
      }

      for (const cm of cornerMounts) {
        if (cm.handle) {
          cm.handle.applyTyreCompound(tyreCompound);
        }
      }
    }

    // Real-time Wheel Size / Rim Size / Width updates (works identically on BOTH stock & donor car wheels)
    const wheelSizeKey = `${wheelStyleId}|${tyreCompound}|${upgrade.wheelSizeFront}|${upgrade.wheelSizeRear}|${upgrade.rimSizeFront}|${upgrade.rimSizeRear}|${upgrade.wheelWidthFront}|${upgrade.wheelWidthRear}|${wheelHex}`;
    if (wheelSizeKey !== lastWheelSizeKey) {
      lastWheelSizeKey = wheelSizeKey;
      const fRim = Math.max(0.72, Math.min(1.28, upgrade.rimSizeFront || 1));
      const rRim = Math.max(0.72, Math.min(1.28, upgrade.rimSizeRear || 1));
      const fWidth = Math.max(0.70, Math.min(1.50, upgrade.wheelWidthFront || 1));
      const rWidth = Math.max(0.70, Math.min(1.50, upgrade.wheelWidthRear || 1));
      frontWheelDimsUniform.value.set(fRim, fWidth);
      rearWheelDimsUniform.value.set(rRim, rWidth);

      for (const cm of cornerMounts) {
        const isFront = cm.label === 'fl' || cm.label === 'fr';
        const wSize = Math.max(0.74, Math.min(1.30, isFront ? (upgrade.wheelSizeFront || 1) : (upgrade.wheelSizeRear || 1)));
        const rSize = isFront ? fRim : rRim;
        const wWidth = isFront ? fWidth : rWidth;
        const compRadiusMul =
          wheelStyleId === 'stock' && tyreCompound === 'OFFROAD' ? 1.04 : 1.0;

        // Uniform overall scale on spinPivot keeps wheel roundness exact while scaling ground clearance cleanly
        cm.unit.spinPivot.scale.setScalar(wSize * compRadiusMul);

        if (cm.handle) {
          cm.handle.applyScale(1, rSize, wWidth);
          cm.handle.applyTint(wheelHex);
          cm.sidewallTextMesh.position.set(0, 0, cm.baseWidth * wWidth * 0.48 + 0.005);
          cm.sidewallTextMesh.scale.set(cm.baseRadius * 0.99, cm.baseRadius * 0.99, cm.baseWidth * wWidth * 0.55);
        } else {
          cm.sidewallTextMesh.position.set(0, 0, cm.baseWidth * wWidth * 0.495 + 0.005);
          cm.sidewallTextMesh.scale.set(cm.baseRadius * 0.99, cm.baseRadius * 0.99, 0.25 * wWidth);
        }
      }
    }

    // Real-time Tire Sidewall Lettering ("tire flesh" writing) on all 4 wheels
    const tireTextClean = (upgrade.tireText || '').trim();
    const tireTextSig = tireTextClean
      ? `${tireTextClean}|${upgrade.tireTextFont}|${upgrade.tireTextBold}|${upgrade.tireTextItalic}|${upgrade.tireTextColorHex}|${upgrade.tireTextSize}`
      : 'empty';
    if (tireTextSig !== lastTireTextSignature) {
      lastTireTextSignature = tireTextSig;
      if (tireTextClean) {
        ensureSidewallTexture();
        if (sidewallCanvas && sidewallTexture) {
          renderTireSidewallTextCanvas(sidewallCanvas, {
            text: tireTextClean,
            fontFamily: upgrade.tireTextFont,
            bold: upgrade.tireTextBold,
            italic: upgrade.tireTextItalic,
            colorHex: upgrade.tireTextColorHex,
            sizeScale: upgrade.tireTextSize,
          });
          sidewallTexture.needsUpdate = true;
        }
        for (const cm of cornerMounts) cm.sidewallTextMesh.visible = true;
      } else {
        for (const cm of cornerMounts) cm.sidewallTextMesh.visible = false;
      }
    }

    if (finishKey !== lastFinishKey) {
      lastFinishKey = finishKey;
      applyPaintColorsOnly(upgrade.exteriorFinish, paintHex, windowHex, wheelHex, caliperHex, bodyKitHex);
    }

    // Vinyl decal compositor update (lazy canvas allocation only when vinyls are present)
    const vinyls = upgrade.vinyls || [];
    const vinylSig = vinyls.length === 0 ? 'empty' : JSON.stringify(vinyls);
    if (vinylSig !== lastVinylSignature) {
      lastVinylSignature = vinylSig;
      vinylEnabledUniform.value = vinyls.length > 0 ? 1 : 0;
      if (vinyls.length > 0) {
        ensureVinylTexture();
      }
      if (vinylCanvas && vinylTexture) {
        renderVinylAtlasCanvas(vinylCanvas, vinyls);
        vinylTexture.needsUpdate = true;
      }
    }

    // Built-in animated body swaps (e.g. Dodge Challenger SRT Hellcat Upgrade_* nodes)
    if (builtInBodyKits) {
      const bkSlots = upgrade.bodyKitSlots ?? {};
      const bkSig = JSON.stringify(bkSlots);
      if (bkSig !== lastBodyKitSig) {
        const isFirstApply = lastBodyKitSig === '';
        lastBodyKitSig = bkSig;
        applyBodyKitFast(bkSlots, isFirstApply);
      }
    }

    updateStruts();
  };

  const getWheelRadiusCornerDelta = (label: 'fl' | 'fr' | 'rl' | 'rr'): number => {
    if (!currentUpgrade) return 0;
    const isFront = label === 'fl' || label === 'fr';
    const wSize = isFront
      ? (currentUpgrade.wheelSizeFront || 1)
      : (currentUpgrade.wheelSizeRear || 1);
    const isStockWheel = !currentUpgrade.wheelStyleId || currentUpgrade.wheelStyleId === 'stock';
    const compRadiusMul =
      isStockWheel && currentUpgrade.tyreCompound === 'OFFROAD' ? 1.04 : 1.0;
    const baseR = wheels[label]?.radius ?? 0.36;
    return baseR * (wSize * compRadiusMul - 1);
  };

  const getWheelRadiusAvgDelta = (): number => {
    return (
      (getWheelRadiusCornerDelta('fl') +
        getWheelRadiusCornerDelta('fr') +
        getWheelRadiusCornerDelta('rl') +
        getWheelRadiusCornerDelta('rr')) *
      0.25
    );
  };

  return {
    applyUpgrade,
    applyPaintFast,
    applyVinylsFast,
    applyBodyKitFast,
    updateBodyKitAnimation,
    getBuiltInBodyKits: () => builtInBodyKits,
    getBodyKitNodeMap: () => bodyKitNodeMap,
    updateStruts,
    getWheelRadiusAvgDelta,
    getWheelRadiusCornerDelta,
    getRideHeightOffset: () => {
      if (!currentUpgrade) return 0;
      const avgTravel =
        (currentUpgrade.suspensionTravelFront + currentUpgrade.suspensionTravelRear) * 0.5;
      return Math.max(-0.09, Math.min(0.11, (avgTravel - factoryAvgTravel) * 0.58));
    },
    getRakePitchOffset: () => {
      if (!currentUpgrade) return 0;
      const travelRake = Math.max(
        -0.035,
        Math.min(
          0.035,
          ((currentUpgrade.suspensionTravelRear - currentUpgrade.suspensionTravelFront) - factoryTravelRake) * 0.10,
        ),
      );
      const wheelSizeRake =
        ((currentUpgrade.wheelSizeFront || 1) - (currentUpgrade.wheelSizeRear || 1)) * 0.04;
      // Shifting COG weight rearward (< 0.52) raises the nose (+X rotation lifts -Z front);
      // shifting COG higher amplifies nose raise/weight bias noticeably.
      const cogLong = typeof currentUpgrade.cogLongitudinal === 'number' ? currentUpgrade.cogLongitudinal : 0.52;
      const cogH = typeof currentUpgrade.cogHeight === 'number' ? currentUpgrade.cogHeight : 0.42;
      const heightBoost = 0.78 + Math.max(0, Math.min(1, (cogH - 0.15) / 0.7)) * 0.75;
      const cogPitch = Math.max(-0.042, Math.min(0.068, (0.52 - cogLong) * 0.21 * heightBoost));
      return travelRake + wheelSizeRake + cogPitch;
    },
    getCornerTuning: (label) => {
      const isFront = label === 'fl' || label === 'fr';
      const wbOffset = widebodyMix * widebodyOutwardTrackM;
      if (!currentUpgrade) {
        return {
          camberDeg: 0,
          offsetM: wbOffset,
          travelM: isFront ? factoryTravelFront : factoryTravelRear,
          stiffness: isFront ? factoryStiffFront : factoryStiffRear,
        };
      }
      return {
        camberDeg: isFront ? currentUpgrade.camberFront : currentUpgrade.camberRear,
        offsetM: (isFront ? currentUpgrade.offsetFront : currentUpgrade.offsetRear) + wbOffset,
        travelM: isFront
          ? currentUpgrade.suspensionTravelFront
          : currentUpgrade.suspensionTravelRear,
        stiffness: isFront
          ? currentUpgrade.suspensionStiffnessFront
          : currentUpgrade.suspensionStiffnessRear,
      };
    },
    getBodyBoundsLocal: () => ({
      min: paintBoundsMin.clone(),
      size: paintBoundsSize.clone(),
    }),
    getPaintMeshes: () => paintMeshes,
    applyFinish,
    dispose: () => {
      wheelSwapToken++;
      for (const cm of cornerMounts) {
        if (cm.handle) {
          cm.mountGroup.remove(cm.handle.group);
          cm.handle.dispose();
          cm.handle = null;
        }
        cm.mountGroup.remove(cm.sidewallTextMesh);
        cm.unit.spinPivot.remove(cm.mountGroup);
      }
      for (const rig of shockRigs) {
        root.remove(rig.upperGroup, rig.lowerGroup);
      }
      for (const g of shockGeos) g.dispose();
      for (const m of shockMats) m.dispose();
      sidewallTexture?.dispose();
      sidewallTextMat.dispose();
      chassisGroup.remove(exhaustPipesGroup);
      for (const g of exhaustPipeGeos) g.dispose();
      for (const m of exhaustPipeMats) m.dispose();
      for (const t of exhaustPipeTexs) t.dispose();
      vinylTexture?.dispose();
      for (const g of bayGeos) g.dispose();
      for (const m of bayMats) m.dispose();
      for (const e of engineEntries) {
        e.mat.dispose();
      }
    },
  };
}

interface CachedChassisExhaustMetrics {
  chassisMinZ: number;
  chassisRearZ: number;
  exhaustTips: ExhaustPipeTip[];
}

const cachedChassisMetricsByUrl = new Map<string, CachedChassisExhaustMetrics>();

export interface ExhaustFlameRig {
  chassisMinZ: number;
  chassisRearZ: number;
  exhaustTips: ExhaustPipeTip[];
  setTipExtension: (extensionZ: number) => void;
  setExhaustFx: (
    heat01: number,
    flame01: number,
    elapsed: number,
    flameScale?: number,
    allowVfx?: boolean,
    popSeq?: number,
    rpm01?: number,
    airflow01?: number,
  ) => void;
  dispose: () => void;
}

/**
 * Shared real tailpipe flame rig used by both the driving player car and the garage showroom car.
 * Automatically scans real GLB exhaust tips and renders waving 3D combustion plumes from inside the pipe barrels.
 */
export function createExhaustFlameRig(
  model: THREE.Object3D,
  chassisGroup: THREE.Group,
  modelUrl: string,
  trackWidth: number,
  isElectric = false,
  animations?: readonly THREE.AnimationClip[],
): ExhaustFlameRig {
  const rawModelScale = Math.abs(model.scale.x) || 1;
  const normScale = rawModelScale > 10 ? rawModelScale / 100 : Math.max(0.5, rawModelScale);

  // Use the vehicle's own built-in GLB animated exhaust fire (e.g. Dodge Hellcat 2015 FirePoint_*/Flame_*/Exhaust_Fire_*)
  const fireNodes: THREE.Object3D[] = [];
  const fireGroundGlowNodes: THREE.Object3D[] = [];
  const firePointNodes: THREE.Object3D[] = [];
  model.traverse((obj) => {
    if (!obj.name) return;
    if (/^FirePoint_/i.test(obj.name)) firePointNodes.push(obj);
    else if (/^Fire_GroundGlow$/i.test(obj.name)) fireGroundGlowNodes.push(obj);
    else if (/^(Flame_|Fire_puff)/i.test(obj.name)) fireNodes.push(obj);
  });
  const clipByName = (pat: RegExp) => animations?.find((a) => pat.test(a.name)) ?? null;
  const fireBurstClip = clipByName(/^Exhaust_Fire_Burst$/i);
  const firePopClip = clipByName(/^Exhaust_Fire_Pop$/i);
  const fireLoopClip = clipByName(/^Exhaust_Fire_Loop$/i);
  const fireIdleClip = clipByName(/^Exhaust_Fire_Idle$/i);
  const fireOffClip = clipByName(/^Exhaust_Fire_Off$/i);
  const hasNativeGlbFire =
    fireNodes.length > 0 &&
    Boolean(fireBurstClip || firePopClip || fireLoopClip || fireIdleClip || fireOffClip);

  if (hasNativeGlbFire) {
    // Measure chassis bounds excluding hidden flame helper nodes
    const nativeBox = new THREE.Box3();
    const _nv = new THREE.Vector3();
    model.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || !m.geometry?.attributes?.position) return;
      if (/^(Flame_|Fire_puff|Fire_GroundGlow)/i.test(m.name || '')) return;
      const posAttr = m.geometry.attributes.position;
      const isSkinned = (m as THREE.SkinnedMesh).isSkinnedMesh;
      const step = posAttr.count > 6000 ? 4 : 1;
      for (let i = 0; i < posAttr.count; i += step) {
        if (isSkinned) (m as THREE.SkinnedMesh).getVertexPosition(i, _nv);
        else _nv.fromBufferAttribute(posAttr, i);
        _nv.applyMatrix4(m.matrixWorld);
        chassisGroup.worldToLocal(_nv);
        nativeBox.expandByPoint(_nv);
      }
    });
    const chassisMinZ = Number.isFinite(nativeBox.min.z) ? nativeBox.min.z : -2.6 * normScale;
    const chassisRearZ = Number.isFinite(nativeBox.max.z) ? nativeBox.max.z : 2.6 * normScale;
    const isNodeChainActive = (node: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = node;
      while (cur && cur !== model) {
        if (!cur.visible || Math.abs(cur.scale.x) < 0.01 || Math.abs(cur.scale.y) < 0.01 || Math.abs(cur.scale.z) < 0.01) {
          return false;
        }
        cur = cur.parent;
      }
      return true;
    };
    const buildActiveNativeTips = (): ExhaustPipeTip[] => {
      chassisGroup.updateMatrixWorld(true);
      const visiblePoints = firePointNodes.filter(isNodeChainActive);
      const activeList = (visiblePoints.length > 0 ? visiblePoints : firePointNodes).slice(0, 8);
      return activeList.map((fp) => {
        fp.getWorldPosition(_nv);
        chassisGroup.worldToLocal(_nv);
        return {
          x: _nv.x,
          y: _nv.y,
          zInner: _nv.z - 0.12 * normScale,
          zRim: _nv.z,
          radius: 0.06 * normScale,
        };
      });
    };
    const nativeTips: ExhaustPipeTip[] = buildActiveNativeTips();

    const fireMixer = new THREE.AnimationMixer(model);
    const makeAction = (clip: THREE.AnimationClip | null, loop: boolean) => {
      if (!clip) return null;
      const act = fireMixer.clipAction(clip);
      act.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      act.clampWhenFinished = !loop;
      return act;
    };
    const actBurst = makeAction(fireBurstClip, false);
    const actPop = makeAction(firePopClip, false);
    const actLoop = makeAction(fireLoopClip, true);
    const actIdle = makeAction(fireIdleClip, true);
    const actOff = makeAction(fireOffClip, false);
    let activeFireAction: THREE.AnimationAction | null = null;
    let activeFireMode: 'off' | 'idle' | 'pop' | 'burst' | 'loop' = 'off';
    let lastElapsed = -1;
    let prevFlame = 0;
    let oneShotTimer = 0;
    let lastPopSeq = -1;

    const fireNodeLongAxis: Array<'x' | 'y' | 'z'> = fireNodes.map((node) => {
      const m = node as THREE.Mesh;
      if (m.isMesh && m.geometry?.attributes?.position) {
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        const bb = m.geometry.boundingBox;
        if (bb) {
          const dx = bb.max.x - bb.min.x;
          const dy = bb.max.y - bb.min.y;
          const dz = bb.max.z - bb.min.z;
          if (dx >= dy && dx >= dz) return 'x';
          if (dy >= dx && dy >= dz) return 'y';
        }
      }
      return 'z';
    });

    const setFireNodesVisible = (visible: boolean) => {
      for (let i = 0; i < fireNodes.length; i++) {
        fireNodes[i].visible = visible;
      }
      // Keep ground fire glow strictly disabled so no heavy orange color spills onto the road
      for (let i = 0; i < fireGroundGlowNodes.length; i++) {
        const g = fireGroundGlowNodes[i];
        g.visible = false;
        g.scale.setScalar(0.0001);
      }
    };

    const switchFireAction = (
      mode: 'off' | 'idle' | 'pop' | 'burst' | 'loop',
      next: THREE.AnimationAction | null,
      restart = false,
    ) => {
      if (!next) return;
      if (activeFireAction === next && !restart) return;
      if (activeFireAction && activeFireAction !== next) {
        activeFireAction.stop();
      }
      next.reset();
      next.enabled = true;
      next.setEffectiveWeight(1);
      next.play();
      activeFireAction = next;
      activeFireMode = mode;
    };

    setFireNodesVisible(false);
    if (actOff) {
      switchFireAction('off', actOff, true);
      fireMixer.update(0.05);
    }

    return {
      chassisMinZ,
      chassisRearZ,
      exhaustTips: nativeTips,
      setTipExtension: () => {
        const refreshed = buildActiveNativeTips();
        nativeTips.splice(0, nativeTips.length, ...refreshed);
      },
      setExhaustFx: (_heat01, flame01, elapsed, flameScale = 1.0, allowVfx = true, popSeq, rpm01 = 0.55) => {
        const dt = lastElapsed < 0 ? 0.016 : Math.min(0.05, Math.max(0.001, elapsed - lastElapsed));
        lastElapsed = elapsed;
        const f = allowVfx && !isElectric ? Math.min(1.35, Math.max(0, flame01)) : 0;
        const r01 = Math.min(1, Math.max(0, rpm01));
        const seqTriggered =
          typeof popSeq === 'number' && lastPopSeq >= 0 && popSeq !== lastPopSeq;
        if (typeof popSeq === 'number') {
          lastPopSeq = popSeq;
        }
        const flameJumped = f > 0.40 && f - prevFlame > 0.24;
        prevFlame = f;
        oneShotTimer = Math.max(0, oneShotTimer - dt);

        if (f <= 0.04 && !seqTriggered) {
          if (activeFireMode !== 'off' && oneShotTimer <= 0) {
            switchFireAction('off', actOff, true);
            fireMixer.update(0.05);
            setFireNodesVisible(false);
          } else if (activeFireMode === 'off') {
            setFireNodesVisible(false);
          } else {
            fireMixer.update(dt);
          }
          return;
        }

        const effectiveF = Math.max(f, seqTriggered ? (0.55 + r01 * 0.52) : 0);
        const rpmLenMul = (0.38 + r01 * 1.45) * Math.min(1.25, Math.max(0.80, flameScale));
        const rpmWidthMul = 0.62 + r01 * 0.40;
        setFireNodesVisible(true);

        if ((seqTriggered || flameJumped) && actBurst && actPop) {
          // Small crisp pop at low RPM, long roaring burst flame at high RPM
          if (r01 < 0.52 && effectiveF < 0.92) {
            oneShotTimer = Math.min(0.14, firePopClip?.duration ?? 0.14);
            switchFireAction('pop', actPop, true);
          } else {
            oneShotTimer = Math.min(0.26, fireBurstClip?.duration ?? 0.26);
            switchFireAction('burst', actBurst, true);
          }
        } else if ((seqTriggered || flameJumped) && actBurst) {
          oneShotTimer = Math.min(0.26, fireBurstClip?.duration ?? 0.26);
          switchFireAction('burst', actBurst, true);
        } else if ((seqTriggered || flameJumped) && actPop) {
          oneShotTimer = Math.min(0.14, firePopClip?.duration ?? 0.14);
          switchFireAction('pop', actPop, true);
        } else if (oneShotTimer <= 0) {
          if (effectiveF >= 0.42 && actLoop) {
            switchFireAction('loop', actLoop, false);
          } else if (effectiveF >= 0.12 && actIdle) {
            switchFireAction('idle', actIdle, false);
          } else if (actPop) {
            switchFireAction('pop', actPop, false);
          }
        }
        fireMixer.update(dt);
        // Scale flame length straight out of the pipe dynamically by live RPM + burst intensity
        const flickerLen = 0.90 + 0.14 * Math.sin(elapsed * 58.0);
        const lenScale = Math.max(0.28, rpmLenMul * (0.65 + effectiveF * 0.48) * flickerLen);
        const widthScale = Math.max(0.42, rpmWidthMul * (0.72 + effectiveF * 0.30));
        for (let i = 0; i < fireNodes.length; i++) {
          const fn = fireNodes[i];
          if (!fn.visible) continue;
          const axis = fireNodeLongAxis[i];
          if (axis === 'x') {
            fn.scale.x *= lenScale;
            fn.scale.y *= widthScale;
            fn.scale.z *= widthScale;
          } else if (axis === 'y') {
            fn.scale.x *= widthScale;
            fn.scale.y *= lenScale;
            fn.scale.z *= widthScale;
          } else {
            fn.scale.x *= widthScale;
            fn.scale.y *= widthScale;
            fn.scale.z *= lenScale;
          }
        }
      },
      dispose: () => {
        fireMixer.stopAllAction();
        fireMixer.uncacheRoot(model);
        setFireNodesVisible(false);
      },
    };
  }

  const cacheKey = `v4:${modelUrl}:${normScale.toFixed(3)}:${isElectric ? 'ev' : 'ice'}`;
  let cachedMetrics = cachedChassisMetricsByUrl.get(cacheKey);
  if (!cachedMetrics) {
    const chassisLocalBox = new THREE.Box3();
    const _scanV = new THREE.Vector3();
    model.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || !m.geometry?.attributes?.position) return;
      const posAttr = m.geometry.attributes.position;
      const isSkinned = (m as THREE.SkinnedMesh).isSkinnedMesh;
      const step = posAttr.count > 6000 ? 4 : 1;
      for (let i = 0; i < posAttr.count; i += step) {
        if (isSkinned) {
          (m as THREE.SkinnedMesh).getVertexPosition(i, _scanV);
        } else {
          _scanV.fromBufferAttribute(posAttr, i);
        }
        _scanV.applyMatrix4(m.matrixWorld);
        chassisGroup.worldToLocal(_scanV);
        chassisLocalBox.expandByPoint(_scanV);
      }
    });
    const chassisRearZ = Number.isFinite(chassisLocalBox.max.z)
      ? chassisLocalBox.max.z
      : 2.86 * normScale;
    const chassisMinZ = Number.isFinite(chassisLocalBox.min.z)
      ? chassisLocalBox.min.z
      : -2.6 * normScale;

    const detectedNamedTips: ExhaustPipeTip[] = [];
    const detectedGeoTips: ExhaustPipeTip[] = [];
    const maxPipeOffsetX = Math.min(
      0.76 * normScale,
      Math.max(0.45 * normScale, trackWidth * 0.46),
    );
    const isBmwM2Cs = /bmw_m2_cs/i.test(modelUrl);

    if (isBmwM2Cs && !isElectric) {
      // BMW M2 CS quad M-tips are baked inside skinned mesh Object_31 (material: Coloured) with no exhaust node name.
      // Measure the exact inner & outer right-side circular barrel rims dynamically in chassis local space and mirror symmetrically.
      const bmwCandidates: Array<{ x: number; y: number; z: number }> = [];
      let barrelMaxZ = -Infinity;
      model.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh || !m.geometry?.attributes?.position) return;
        const mName = (m.name || '').toLowerCase();
        if (mName !== 'object_31') return;
        const posAttr = m.geometry.attributes.position;
        const isSkinned = (m as THREE.SkinnedMesh).isSkinnedMesh;
        for (let i = 0; i < posAttr.count; i++) {
          if (isSkinned) {
            (m as THREE.SkinnedMesh).getVertexPosition(i, _scanV);
          } else {
            _scanV.fromBufferAttribute(posAttr, i);
          }
          _scanV.applyMatrix4(m.matrixWorld);
          chassisGroup.worldToLocal(_scanV);
          if (
            _scanV.z >= chassisRearZ - 0.35 * normScale &&
            _scanV.z <= chassisRearZ + 0.04 * normScale &&
            _scanV.y >= 0.232 * normScale &&
            _scanV.y <= 0.380 * normScale &&
            Math.abs(_scanV.x) >= 0.21 * normScale &&
            Math.abs(_scanV.x) <= 0.46 * normScale
          ) {
            bmwCandidates.push({ x: _scanV.x, y: _scanV.y, z: _scanV.z });
            if (_scanV.z > barrelMaxZ) barrelMaxZ = _scanV.z;
          }
        }
      });

      const sliceZMin = barrelMaxZ - 0.085 * normScale;
      const splitX = 0.33 * normScale;
      const measureGroup = (pts: Array<{ x: number; y: number; z: number }>): ExhaustPipeTip | null => {
        if (pts.length < 12) return null;
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        let maxZ = -Infinity;
        for (const p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
          if (p.z > maxZ) maxZ = p.z;
        }
        const radius = Math.min(0.068 * normScale, Math.max(0.036 * normScale, (maxX - minX + maxY - minY) * 0.25));
        return {
          x: (minX + maxX) * 0.5,
          y: (minY + maxY) * 0.5,
          zInner: maxZ - Math.min(0.048, radius * 0.62),
          zRim: maxZ,
          radius,
        };
      };

      const innerRightPts = bmwCandidates.filter((p) => p.z >= sliceZMin && p.x > 0 && p.x < splitX);
      const outerRightPts = bmwCandidates.filter((p) => p.z >= sliceZMin && p.x >= splitX);
      const innerR = measureGroup(innerRightPts);
      const outerR = measureGroup(outerRightPts);
      if (innerR) {
        detectedNamedTips.push(innerR, { ...innerR, x: -innerR.x });
      }
      if (outerR) {
        detectedNamedTips.push(outerR, { ...outerR, x: -outerR.x });
      }
    }

    if (detectedNamedTips.length === 0) {
      model.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh || !m.geometry?.attributes?.position) return;
        const matNames = (Array.isArray(m.material) ? m.material : [m.material])
          .map((mm) => (mm?.name || '').toLowerCase())
          .join(' ');
        const parentName = (m.parent?.name || '').toLowerCase();
        const grandParentName = (m.parent?.parent?.name || '').toLowerCase();
        const fullLabel = `${(m.name || '').toLowerCase()} ${parentName} ${grandParentName} ${matNames}`;
        const isExplicitExhaust = /exhaust|muffler|tailpipe|pipe_end/.test(fullLabel);
        const isExcludedMesh =
          !isExplicitExhaust &&
          /glass|window|light|lamp|emiss|wheel|tire|tyre|rim|brake|caliper|paint|carpaint|carbon|mirror|seat|interior|steering|badge|trigger_/.test(
            fullLabel,
          );
        if (isExcludedMesh) return;

        const posAttr = m.geometry.attributes.position;
        const isSkinned = (m as THREE.SkinnedMesh).isSkinnedMesh;
        const rawRearPts: Array<{ x: number; y: number; z: number }> = [];
        let meshMaxZ = -Infinity;

        const minZBound = isExplicitExhaust
          ? chassisRearZ - 0.58 * normScale
          : chassisRearZ - 0.24 * normScale;
        const minYBound = 0.08 * normScale;
        // Explicit exhaust meshes can sit higher on supercars/coupes (e.g. LibreCorsa center tip ~0.52 * normScale).
        const maxYBound = isExplicitExhaust ? 0.68 * normScale : 0.48 * normScale;

        for (let i = 0; i < posAttr.count; i++) {
          if (isSkinned) {
            (m as THREE.SkinnedMesh).getVertexPosition(i, _scanV);
          } else {
            _scanV.fromBufferAttribute(posAttr, i);
          }
          _scanV.applyMatrix4(m.matrixWorld);
          chassisGroup.worldToLocal(_scanV);
          if (
            _scanV.z >= minZBound &&
            _scanV.z <= chassisRearZ + 0.04 * normScale &&
            _scanV.y >= minYBound &&
            _scanV.y <= maxYBound &&
            Math.abs(_scanV.x) <= maxPipeOffsetX
          ) {
            rawRearPts.push({ x: _scanV.x, y: _scanV.y, z: _scanV.z });
            if (_scanV.z > meshMaxZ) meshMaxZ = _scanV.z;
          }
        }

        if (rawRearPts.length === 0) return;

        // Slice strictly to the rear mouth so underbody muffler barrels do not smear or lower the pipe center.
        const slicePts = isExplicitExhaust
          ? rawRearPts.filter((p) => p.z >= meshMaxZ - 0.14 * normScale)
          : rawRearPts.filter(
              (p) => p.z >= chassisRearZ - 0.19 * normScale && p.y <= 0.44 * normScale,
            );

        // Normalize into unscaled car units before clusterExhaustBins, then scale detected tips back up.
        const invScale = 1 / normScale;
        const unscaledSlice = slicePts.map((p) => ({
          x: p.x * invScale,
          y: p.y * invScale,
          z: p.z * invScale,
        }));
        const minRimZ = isExplicitExhaust
          ? chassisRearZ - 0.50 * normScale
          : chassisRearZ - 0.22 * normScale;
        const clusters = clusterExhaustBins(unscaledSlice, 0.014)
          .map((c) => {
            const radius = c.radius * normScale;
            const zRim = c.zRim * normScale;
            return {
              x: c.x * normScale,
              y: c.y * normScale,
              zRim,
              zInner: zRim - Math.min(0.048, radius * 0.62),
              radius,
            };
          })
          .filter((c) => c.zRim >= minRimZ);

        if (clusters.length > 0) {
          if (isExplicitExhaust) {
            detectedNamedTips.push(...clusters);
          } else {
            detectedGeoTips.push(...clusters);
          }
        }
      });
    }

    const rawTips: ExhaustPipeTip[] =
      detectedNamedTips.length > 0 ? detectedNamedTips : detectedGeoTips;
    const dedupedTips: ExhaustPipeTip[] = [];
    for (const cand of rawTips.slice().sort((a, b) => b.zRim - a.zRim)) {
      if (!dedupedTips.some((e) => Math.hypot(e.x - cand.x, e.y - cand.y) < 0.05 * normScale)) {
        dedupedTips.push(cand);
      }
    }
    let scannedTips = dedupedTips;
    if (scannedTips.length > 4) {
      scannedTips = scannedTips.slice(0, 4);
    }
    scannedTips.sort((a, b) => a.x - b.x);

    if (isElectric) {
      scannedTips = [];
    }

    cachedMetrics = {
      chassisMinZ,
      chassisRearZ,
      exhaustTips: scannedTips,
    };
    cachedChassisMetricsByUrl.set(cacheKey, cachedMetrics);
  }

  const exhaustTips = cachedMetrics.exhaustTips;
  const getPipeStartZ = (tip: ExhaustPipeTip) =>
    tip.zRim - Math.min(0.048, tip.radius * 0.62);

  // Soft procedural fire-puff texture for volumetric glow tightly aligned along the pipe centerline
  const makeFlamePuffTexture = (): THREE.CanvasTexture | null => {
    if (typeof document === 'undefined') return null;
    const size = 96;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const c = size * 0.5;
    const grad = ctx.createRadialGradient(c, c, size * 0.04, c, c, c);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.28, 'rgba(255, 220, 170, 0.92)');
    grad.addColorStop(0.58, 'rgba(255, 110, 28, 0.52)');
    grad.addColorStop(0.84, 'rgba(180, 32, 4, 0.18)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };
  const flamePuffTex = makeFlamePuffTexture();

  // Subtle translucent vapor/air-motion texture for directional exhaust breeze streaming out of each tailpipe
  const makeAirflowTexture = (): THREE.CanvasTexture | null => {
    if (typeof document === 'undefined') return null;
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const c = size * 0.5;
    const grad = ctx.createRadialGradient(c, c, size * 0.06, c, c, c);
    grad.addColorStop(0.0, 'rgba(241, 245, 249, 0.72)');
    grad.addColorStop(0.45, 'rgba(226, 232, 240, 0.36)');
    grad.addColorStop(0.80, 'rgba(203, 213, 225, 0.10)');
    grad.addColorStop(1.0, 'rgba(203, 213, 225, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };
  const airflowTex = exhaustTips.length > 0 ? makeAirflowTexture() : null;

  const buildCrossedFlameGeo = (
    width: number,
    length: number,
    seedOffset: number,
  ): THREE.BufferGeometry => {
    const segW = 10;
    const segL = 24;
    const positions: number[] = [];
    const uvs: number[] = [];
    const seeds: number[] = [];
    const indices: number[] = [];
    const angles = [0, Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75];
    let vertOffset = 0;

    for (let f = 0; f < angles.length; f++) {
      const ang = angles[f];
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const seed = seedOffset + f * 3.13;
      for (let iy = 0; iy <= segL; iy++) {
        const v = iy / segL;
        const z = v * length;
        for (let ix = 0; ix <= segW; ix++) {
          const u = ix / segW;
          const xLocal = (u - 0.5) * width;
          positions.push(xLocal * cosA, xLocal * sinA, z);
          uvs.push(u, v);
          seeds.push(seed);
        }
      }
      const rowStride = segW + 1;
      for (let iy = 0; iy < segL; iy++) {
        for (let ix = 0; ix < segW; ix++) {
          const a = vertOffset + iy * rowStride + ix;
          const b = a + 1;
          const c = a + rowStride;
          const d = c + 1;
          indices.push(a, b, d, a, d, c);
        }
      }
      vertOffset += (segL + 1) * (segW + 1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
    geo.setIndex(indices);
    return geo;
  };

  const flameUniforms = {
    uTime: { value: 0 },
    uFlame: { value: 0 },
    uHeat: { value: 0 },
    uFlameScale: { value: 1.0 },
    uRpm01: { value: 0.55 },
  };

  const flameShaderMat = new THREE.ShaderMaterial({
    uniforms: flameUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      uniform float uFlame;
      uniform float uFlameScale;
      uniform float uRpm01;
      varying vec2 vUv;
      varying float vAlong;
      varying float vSeed;
      void main() {
        vUv = uv;
        vSeed = aSeed;
        vec3 pos = position;
        float along = clamp(uv.y, 0.0, 1.0);
        vAlong = along;

        // Seated inside the real pipe opening with a crisp tapering shooting tongue scaled by live RPM.
        float expand = mix(0.76, 1.04, smoothstep(0.0, 0.20, along));
        float taper = 1.0 - smoothstep(0.20, 1.0, along) * 0.90;
        float rpmWidth = mix(0.66, 1.22, clamp(uRpm01, 0.0, 1.0));
        float widthScale = expand * taper * rpmWidth * mix(0.62, 1.02, clamp(uFlame, 0.0, 1.05)) * mix(0.90, 1.12, clamp((uFlameScale - 0.65) / 1.4, 0.0, 1.0));
        pos.x *= widthScale;
        pos.y *= widthScale;

        // Small tight flash at low RPM, long aggressive shooting flame jet at high RPM / redline.
        float rpmLen = mix(0.42, 2.35, clamp(uRpm01, 0.0, 1.0));
        float lengthPulse =
          mix(0.38, 1.15, clamp(uFlame, 0.0, 1.05)) *
          rpmLen *
          mix(0.84, 1.26, clamp((uFlameScale - 0.65) / 1.4, 0.0, 1.0)) *
          (0.88 + 0.14 * sin(uTime * 52.0 + aSeed * 1.7));
        pos.z *= lengthPulse;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uFlame;
      uniform float uHeat;
      varying vec2 vUv;
      varying float vAlong;
      varying float vSeed;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.45);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.56;
        for (int i = 0; i < 4; i++) {
          v += a * noise2D(p);
          p = p * 2.18 + vec2(2.4, -3.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 flowUv = vec2(vUv.x * 5.2 + vSeed * 0.61, vAlong * 3.8 - uTime * 15.0);
        float turb = fbm(flowUv);
        float fineFlicker = noise2D(vec2(vUv.x * 14.5 - uTime * 4.2, vAlong * 9.5 - uTime * 22.0));
        float sparkCell = noise2D(vec2(vUv.x * 24.0 + vSeed, vAlong * 16.0 - uTime * 30.0));

        float centeredX = (vUv.x - 0.5) * 2.0;
        float edgeWarp = (turb - 0.48) * 0.55 * (0.15 + vAlong * 0.65);
        float radialDist = abs(centeredX + edgeWarp * 0.42);
        float widthMask = 1.0 - smoothstep(0.16, 0.96, radialDist + vAlong * 0.14);

        float startFade = smoothstep(0.0, 0.04, vAlong);
        float tongueCutoff = 0.96 - (1.0 - turb) * 0.42 - (1.0 - fineFlicker) * 0.18;
        float tipMask = 1.0 - smoothstep(tongueCutoff * 0.34, tongueCutoff, vAlong);

        float embers = smoothstep(0.84, 0.98, sparkCell) * smoothstep(0.30, 0.88, vAlong) * (1.0 - vAlong * 0.72);
        float fireDensity = widthMask * startFade * tipMask * (0.62 + turb * 0.78) + embers * 0.55;
        float alpha = clamp(fireDensity * uFlame * 1.28, 0.0, 0.96);
        if (alpha < 0.03) discard;

        // Crisp real-world tailpipe fireball: white-gold hot core at the pipe mouth -> fiery orange/amber tip
        vec3 deepBlue = vec3(0.42, 0.72, 1.35);
        vec3 cyanCore = vec3(1.55, 1.30, 0.85);
        vec3 richOrange = vec3(2.05, 0.66, 0.08);
        vec3 moltenAmber = vec3(2.15, 0.98, 0.18);
        vec3 deepCrimson = vec3(1.25, 0.18, 0.03);

        float flameZone = vAlong + (turb - 0.46) * 0.18;
        vec3 col = mix(richOrange, moltenAmber, smoothstep(0.14, 0.56, (1.0 - radialDist) * (1.0 - vAlong * 0.35)));
        col = mix(col, deepCrimson, smoothstep(0.60, 0.96, flameZone));
        float blueMask = (1.0 - smoothstep(0.02, 0.20, flameZone)) * clamp(0.42 + uFlame * 0.22, 0.0, 0.64);
        col = mix(col, mix(deepBlue, cyanCore, clamp(1.0 - radialDist * 0.85, 0.0, 1.0)), blueMask);
        col += vec3(1.75, 0.68, 0.10) * embers;
        col *= (0.90 + 0.38 * fineFlicker + uHeat * 0.18);

        gl_FragColor = vec4(col, alpha * 0.92);
      }
    `,
  });

  const FLAME_LEN = (exhaustTips.length >= 4 ? 0.22 : 0.26) * normScale;
  const exhaustGeos: THREE.BufferGeometry[] = [];
  const exhaustMeshes: THREE.Mesh[] = [];
  const puffSprites: Array<{
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    tipIdx: number;
    phaseOffset: number;
    baseRadius: number;
  }> = [];
  const mouthGlowSprites: Array<{
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    tipIdx: number;
    baseRadius: number;
  }> = [];
  const PUFFS_PER_TIP = 2;
  const AIR_PUFFS_PER_TIP = 3;
  const airflowSprites: Array<{
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    tipIdx: number;
    phaseOffset: number;
    baseRadius: number;
    driftDirX: number;
  }> = [];

  for (let i = 0; i < exhaustTips.length; i++) {
    const tip = exhaustTips[i];
    // Fit cleanly inside the actual metal pipe opening so fire never clips through the bumper or body.
    const plumeWidth = tip.radius * 1.45;
    const geo = buildCrossedFlameGeo(plumeWidth, FLAME_LEN, i * 4.23);
    exhaustGeos.push(geo);

    const flameMesh = new THREE.Mesh(geo, flameShaderMat);
    flameMesh.position.set(tip.x, tip.y, getPipeStartZ(tip));
    flameMesh.rotation.set(0, 0, 0);
    flameMesh.visible = false;
    flameMesh.frustumCulled = false;

    chassisGroup.add(flameMesh);
    exhaustMeshes.push(flameMesh);

    if (airflowTex) {
      for (let a = 0; a < AIR_PUFFS_PER_TIP; a++) {
        const aMat = new THREE.SpriteMaterial({
          map: airflowTex,
          color: 0xdbe4ee,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.NormalBlending,
        });
        const aSprite = new THREE.Sprite(aMat);
        aSprite.visible = false;
        aSprite.frustumCulled = false;
        chassisGroup.add(aSprite);
        airflowSprites.push({
          sprite: aSprite,
          mat: aMat,
          tipIdx: i,
          phaseOffset: (a / AIR_PUFFS_PER_TIP) + i * 0.27,
          baseRadius: Math.max(0.036 * normScale, tip.radius),
          driftDirX: (tip.x >= 0 ? 1 : -1) * (0.35 + a * 0.22) * ((i % 2 === 0 ? 1 : -1) * 0.4 + 0.6),
        });
      }
    }

    if (flamePuffTex) {
      // Soft radial core seated inside the circular tailpipe opening to hide cross-plane spokes when viewed straight-on.
      const mMat = new THREE.SpriteMaterial({
        map: flamePuffTex,
        color: 0xffb347,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mSprite = new THREE.Sprite(mMat);
      mSprite.position.set(tip.x, tip.y, tip.zRim - Math.min(0.014, tip.radius * 0.22));
      const mSize = tip.radius * 1.85;
      mSprite.scale.set(mSize, mSize, 1);
      mSprite.visible = false;
      mSprite.frustumCulled = false;
      chassisGroup.add(mSprite);
      mouthGlowSprites.push({
        sprite: mSprite,
        mat: mMat,
        tipIdx: i,
        baseRadius: Math.max(0.035 * normScale, tip.radius),
      });

      for (let p = 0; p < PUFFS_PER_TIP; p++) {
        const sMat = new THREE.SpriteMaterial({
          map: flamePuffTex,
          color: 0xff7722,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const sprite = new THREE.Sprite(sMat);
        sprite.visible = false;
        sprite.frustumCulled = false;
        chassisGroup.add(sprite);
        puffSprites.push({
          sprite,
          mat: sMat,
          tipIdx: i,
          phaseOffset: (p / PUFFS_PER_TIP) + i * 0.19,
          baseRadius: Math.max(0.035 * normScale, tip.radius),
        });
      }
    }
  }

  const _colBlue = new THREE.Color(0xffc966);
  const _colOrange = new THREE.Color(0xff5210);
  const _colTmp = new THREE.Color();
  let tipExtZ = 0;

  return {
    chassisMinZ: cachedMetrics.chassisMinZ,
    chassisRearZ: cachedMetrics.chassisRearZ,
    exhaustTips,
    setTipExtension: (extensionZ: number) => {
      tipExtZ = extensionZ;
      for (let i = 0; i < exhaustMeshes.length; i++) {
        exhaustMeshes[i].position.z = getPipeStartZ(exhaustTips[i]) + extensionZ;
      }
      for (let i = 0; i < mouthGlowSprites.length; i++) {
        const mg = mouthGlowSprites[i];
        const tip = exhaustTips[mg.tipIdx];
        mg.sprite.position.z = tip.zRim - Math.min(0.014, tip.radius * 0.22) + extensionZ;
      }
    },
    setExhaustFx: (
      heat01,
      flame01,
      elapsed,
      flameScale = 1.0,
      allowVfx = true,
      _popSeq,
      rpm01 = 0.55,
      airflow01,
    ) => {
      const h = allowVfx ? Math.min(1, Math.max(0, heat01)) : 0;
      const f = allowVfx ? Math.min(1.15, Math.max(0, flame01)) : 0;
      const r01 = Math.min(1, Math.max(0, rpm01));
      const sc = Math.min(1.38, Math.max(0.65, flameScale));
      const airDrive = allowVfx
        ? Math.min(1.1, Math.max(0, airflow01 ?? Math.max(h * 0.85, f)))
        : 0;
      flameUniforms.uTime.value = elapsed;
      flameUniforms.uHeat.value = h;
      flameUniforms.uFlame.value = f;
      flameUniforms.uFlameScale.value = sc;
      flameUniforms.uRpm01.value = r01;

      const showFlame = allowVfx && f > 0.04;
      for (let i = 0; i < exhaustMeshes.length; i++) {
        exhaustMeshes[i].visible = showFlame;
      }

      // Smooth radial core right inside each circular pipe mouth.
      for (let i = 0; i < mouthGlowSprites.length; i++) {
        const mg = mouthGlowSprites[i];
        if (!showFlame) {
          mg.sprite.visible = false;
          continue;
        }
        const mPulse = 0.90 + 0.12 * Math.sin(elapsed * 52.0 + i * 2.1);
        const mSize = mg.baseRadius * (1.28 + r01 * 0.55) * mPulse;
        mg.sprite.scale.set(mSize, mSize, 1);
        mg.mat.opacity = Math.min(0.92, f * (0.68 + r01 * 0.28));
        mg.sprite.visible = true;
      }

      // Shooting glow puffs extending farther out at high RPM.
      const rpmReach = 0.55 + r01 * 1.65;
      for (let i = 0; i < puffSprites.length; i++) {
        const pf = puffSprites[i];
        if (!showFlame) {
          pf.sprite.visible = false;
          continue;
        }
        const tip = exhaustTips[pf.tipIdx];
        const age = (elapsed * (9.5 + r01 * 5.0) + pf.phaseOffset) % 1.0;
        const outDist = (0.01 + age * 0.22 * sc * rpmReach) * normScale * (0.68 + f * 0.36);
        pf.sprite.position.set(
          tip.x,
          tip.y,
          tip.zRim + tipExtZ + outDist,
        );
        const puffSize = pf.baseRadius * (0.85 + r01 * 0.45 + age * 0.55) * sc * (0.72 + f * 0.28);
        pf.sprite.scale.set(puffSize, puffSize, 1);
        _colTmp.copy(_colBlue).lerp(_colOrange, Math.min(1, Math.max(0, (age - 0.14) / 0.34)));
        pf.mat.color.copy(_colTmp);
        const fade = Math.sin(age * Math.PI) * (1.0 - age * 0.38);
        pf.mat.opacity = Math.min(0.76, fade * f * (0.58 + r01 * 0.26));
        pf.sprite.visible = pf.mat.opacity > 0.03;
      }

      // Physical exhaust breeze / heat-vapor motion streaming backward out of every tailpipe
      const showAirflow = allowVfx && airDrive > 0.04;
      const flowSpeed = 2.4 + airDrive * 5.6 + f * 3.4;
      const flowReach = (0.28 + airDrive * 0.68 + f * 0.38) * normScale;
      for (let i = 0; i < airflowSprites.length; i++) {
        const af = airflowSprites[i];
        if (!showAirflow) {
          af.sprite.visible = false;
          continue;
        }
        const tip = exhaustTips[af.tipIdx];
        const age = (elapsed * flowSpeed + af.phaseOffset) % 1.0;
        const outZ = (0.03 + age * flowReach);
        const riseY = Math.pow(age, 1.35) * (0.09 + (1 - airDrive) * 0.07) * normScale;
        const swayX =
          af.driftDirX * age * 0.055 * normScale +
          Math.sin(elapsed * 14.0 + i * 2.3 + age * 5.0) * 0.016 * normScale;
        af.sprite.position.set(
          tip.x + swayX,
          tip.y + riseY,
          tip.zRim + tipExtZ + outZ,
        );
        const sz = af.baseRadius * (1.25 + age * (2.25 + airDrive * 1.15));
        af.sprite.scale.set(sz * (1 + age * 0.22), sz, 1);
        const env = Math.sin(age * Math.PI) * (1.0 - age * 0.45);
        af.mat.opacity = Math.min(0.24, env * (0.09 + airDrive * 0.14 + f * 0.09));
        af.sprite.visible = af.mat.opacity > 0.012;
      }

    },
    dispose: () => {
      for (const geo of exhaustGeos) {
        geo.dispose();
      }
      for (const af of airflowSprites) {
        af.mat.dispose();
      }
      for (const mg of mouthGlowSprites) {
        mg.mat.dispose();
      }
      for (const pf of puffSprites) {
        pf.mat.dispose();
      }
      airflowTex?.dispose();
      flamePuffTex?.dispose();
      flameShaderMat.dispose();
    },
  };
}

export async function createPlayerVehicleInstance(
  spec: GarageVehicleSpec,
  options?: {
    maxAnisotropy?: number;
    isMobile?: boolean;
    isSoftwareGl?: boolean;
    remoteLightweight?: boolean;
  },
): Promise<PlayerVehicleInstance> {
  const remoteLightweight = Boolean(options?.remoteLightweight);
  const gltf = await loadVehicleGltfCached(spec.modelUrl);
  retainVehicleGltfUse(spec.modelUrl);
  const root = new THREE.Group();
  root.name = `VehicleRoot_${spec.id}`;

  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'VehicleSprungChassis';
  root.add(chassisGroup);

  const model = cloneVehicleSceneWithUniqueMaterials(
    gltf.scene,
    options?.maxAnisotropy ?? 4,
    options?.isMobile ?? false,
    options?.isSoftwareGl ?? false,
  );
  // Standard Sketchfab/Blender cars point +Z forward; rotate PI so -Z points forward along yaw.
  model.rotation.y = Math.PI;
  chassisGroup.add(model);
  root.updateMatrixWorld(true);
  model.traverse((node) => {
    const skinned = node as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton) {
      skinned.skeleton.update();
    }
  });

  const initialBox = new THREE.Box3().setFromObject(model);
  const initialSize = initialBox.getSize(new THREE.Vector3());
  let appliedScale = VEHICLE_WORLD_SCALE;
  if (initialSize.length() > 0.01 && initialSize.length() < 1.0) {
    appliedScale *= 100;
  }
  model.scale.setScalar(appliedScale);
  root.updateMatrixWorld(true);
  model.traverse((node) => {
    const skinned = node as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton) {
      skinned.skeleton.update();
    }
  });

  const detectedCaps = inspectModelCapabilities(
    model,
    gltf.animations.map((a) => a.name),
    spec.capabilities,
    {
      name: spec.name,
      brand: spec.brand,
      modelUrl: spec.modelUrl,
      isElectric: Boolean(spec.physics.isElectric || spec.physics.engineProfile === 'polestar_4_ev'),
      drivetrain: spec.drivetrain,
    },
  );

  const rigged = rigVehicleWheelsAndParts(root, model);
  const {
    wheels,
    minWheelRadius,
    globalWheelBottomY,
    steeringWheelBone,
    steeringWheelBaseQuat,
    steeringWheelAxis,
    bodyBone,
    bodyBoneBasePos,
    bodyBoneBaseQuat,
    doorLeftBone,
    doorLeftBaseQuat,
    doorRightBone,
    doorRightBaseQuat,
    extraDoors,
    hoodBone,
    hoodBaseQuat,
    hoodLocalAxis,
    hoodAngleSign,
    trunkBone,
    trunkBaseQuat,
    wingBone,
    wingBasePos,
    wingBaseQuat,
    roofBone,
    roofBaseScale,
  } = rigged;

  // Ensure exact flush ground alignment so tires sit right at y = 0 in root local space
  const fullBox = new THREE.Box3().setFromObject(root);
  const bottomOffsetY = Number.isFinite(globalWheelBottomY)
    ? -globalWheelBottomY
    : -fullBox.min.y;

  if (Math.abs(bottomOffsetY) > 0.0005) {
    chassisGroup.position.y += bottomOffsetY;
    for (const key of ['fl', 'fr', 'rl', 'rr'] as const) {
      const unit = wheels[key];
      if (unit) {
        unit.basePos.y += bottomOffsetY;
        if (!unit.isBoneRig) {
          unit.steerPivot.position.y = unit.basePos.y;
        }
      }
    }
  }

  const effectiveRadius = Number.isFinite(minWheelRadius) ? minWheelRadius : 0.34;
  const frontZ = wheels.fl?.basePos.z ?? -1.396;
  const rearZ = wheels.rl?.basePos.z ?? 1.352;
  const wheelbase = Math.max(2.0, Math.abs(rearZ - frontZ));
  const leftX = wheels.fl?.basePos.x ?? -0.73;
  const rightX = wheels.fr?.basePos.x ?? 0.73;
  const trackWidth = Math.max(1.2, Math.abs(rightX - leftX));

  let driverMount: SeatedDriverMount | null = null;
  const _driverGripL = new THREE.Vector3();
  const _driverGripR = new THREE.Vector3();
  const driverDynState: DriverDynamicsState = {
    steerRad: 0,
    elapsed: 0,
    isReversing: false,
    rimGripLeftChassis: null,
    rimGripRightChassis: null,
  };
  let swRigInfo: ReturnType<typeof inspectSteeringWheelRig> | null = null;
  let driverElapsed = 0;
  let driverUpdatedByDynamics = false;

  let driverSeatSpec: CabinSeatSpec | null = null;
  let driverBoxMin: THREE.Vector3 | null = null;
  let driverBoxMax: THREE.Vector3 | null = null;
  const passengerGroup = new THREE.Group();
  passengerGroup.name = 'SeatedPassengerMount';
  passengerGroup.rotation.y = Math.PI;
  passengerGroup.visible = false;
  let passengerHandle: ModularCharacterHandle | null = null;
  let passengerVisible = false;
  let passengerLoading = false;
  let vehicleDisposed = false;

  const skipDriverShadows = Boolean(options?.isMobile || options?.isSoftwareGl);

  const ensurePassengerLoaded = () => {
    if (passengerHandle || passengerLoading || !driverSeatSpec || remoteLightweight) return;
    passengerLoading = true;
    const seatSpec = driverSeatSpec;
    const pScale = Math.min(0.95, Math.max(0.76, seatSpec.avatarScale));
    void (async () => {
      try {
        const bundle = await loadModularBaseBundle();
        if (vehicleDisposed) return;
        const mounted = mountModularCharacter(
          bundle,
          loadSavedModularConfig(),
          false,
          undefined,
          () => {
            if (vehicleDisposed) return;
            mounted.root.visible = passengerVisible;
            mounted.setSeatedPassengerPose(driverElapsed);
            const hM = mounted.getHipsHeightM();
            passengerGroup.position.set(
              -seatSpec.hipPos.x,
              seatSpec.hipPos.y - hM * pScale,
              seatSpec.hipPos.z + 0.04,
            );
          },
        );
        passengerHandle = mounted;
        mounted.root.visible = false;
        passengerGroup.add(mounted.root);
        passengerGroup.scale.setScalar(pScale);
        mounted.setSeatedPassengerPose(driverElapsed);
        const hM = mounted.getHipsHeightM();
        passengerGroup.position.set(
          -seatSpec.hipPos.x,
          seatSpec.hipPos.y - hM * pScale,
          seatSpec.hipPos.z + 0.04,
        );
        passengerGroup.visible = passengerVisible;
      } catch (err) {
        console.warn('[SeatedPassengerMount] Could not load modular passenger:', err);
      } finally {
        passengerLoading = false;
      }
    })();
  };

  if (!remoteLightweight) {
    root.updateMatrixWorld(true);
    const driverChassisBox = new THREE.Box3().setFromObject(model);
    const driverInvMat = chassisGroup.matrixWorld.clone().invert();
    driverChassisBox.applyMatrix4(driverInvMat);
    driverBoxMin = driverChassisBox.min.clone();
    driverBoxMax = driverChassisBox.max.clone();
    const driverCarUnitScale = appliedScale >= 50 ? appliedScale / 100 : appliedScale;
    swRigInfo = steeringWheelBone
      ? inspectSteeringWheelRig({
          steeringWheelBone,
          steeringWheelAxis,
          chassisGroup,
          carUnitScale: driverCarUnitScale,
        })
      : null;
    driverSeatSpec = computeCabinSeatSpec({
      vehicleId: spec.id,
      carUnitScale: driverCarUnitScale,
      chassisMin: driverChassisBox.min,
      chassisMax: driverChassisBox.max,
      steeringWheelLocalPos: swRigInfo?.centerChassis ?? null,
      wheelRadiusChassis: swRigInfo?.rimRadiusChassis,
      steeringWheelTiltRad: swRigInfo?.tiltRad,
      frontAxleZ: frontZ,
      rearAxleZ: rearZ,
    });
    if (!remoteLightweight && !isUltraLowMemoryTvMode()) {
      driverMount = createModularSeatedDriverMount({
        chassisGroup,
        seatSpec: driverSeatSpec,
        castShadow: !skipDriverShadows,
      });
      chassisGroup.add(passengerGroup);
    }
    driverDynState.rimGripLeftChassis = swRigInfo ? _driverGripL : null;
    driverDynState.rimGripRightChassis = swRigInfo ? _driverGripR : null;
  }

  // Real animated interior upgrade for BMW M2 CS (brightened leather/trim, live curved iDrive 8.5 gauge cluster, M ambient glow, animated shifter & pedals)
  const isBmwM2Interior =
    !remoteLightweight && /bmw_m2_cs/i.test(spec.id);
  let bmwDashCanvas: HTMLCanvasElement | null = null;
  let bmwDashCtx: CanvasRenderingContext2D | null = null;
  let bmwDashTex: THREE.CanvasTexture | null = null;
  let bmwDashGroup: THREE.Group | null = null;
  let bmwDashLastDraw = -1;
  let bmwShifterBone: THREE.Object3D | null = null;
  let bmwShifterBaseQuat: THREE.Quaternion | null = null;
  let bmwGasPedalBone: THREE.Object3D | null = null;
  let bmwGasPedalBaseQuat: THREE.Quaternion | null = null;
  let bmwBrakePedalBone: THREE.Object3D | null = null;
  let bmwBrakePedalBaseQuat: THREE.Quaternion | null = null;
  let bmwLastGear = 'P';
  let bmwShiftPulse = 0;

  if (isBmwM2Interior && driverSeatSpec) {
    // 1. Gently brighten InteriorA so real leather seats, console, and doors read clearly inside the cabin
    model.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || !m.material) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const rawMat of mats) {
        if (rawMat instanceof THREE.MeshStandardMaterial && /interior/i.test(rawMat.name || '')) {
          rawMat.roughness = 0.62;
          rawMat.metalness = 0.08;
          rawMat.envMapIntensity = 0.92;
          if (rawMat.color.r + rawMat.color.g + rawMat.color.b < 0.75) {
            rawMat.color.setRGB(0.68, 0.70, 0.74);
          }
          rawMat.needsUpdate = true;
        }
      }
    });

    // 2. Rig real moving shifter & pedals from 2026_bmw_m2_cs.glb
    bmwShifterBone = findNodeMatching(model, /^ShifterInterior_108$/i);
    bmwShifterBaseQuat = bmwShifterBone?.quaternion.clone() ?? null;
    bmwGasPedalBone = findNodeMatching(model, /^GasPedalInterior_99$/i);
    bmwGasPedalBaseQuat = bmwGasPedalBone?.quaternion.clone() ?? null;
    bmwBrakePedalBone = findNodeMatching(model, /^BrakePedalInterior_48$/i);
    bmwBrakePedalBaseQuat = bmwBrakePedalBone?.quaternion.clone() ?? null;

    // 3. Curved BMW iDrive 8.5 Digital Instrument + Infotainment Display directly behind the steering wheel
    bmwDashCanvas = document.createElement('canvas');
    bmwDashCanvas.width = 512;
    bmwDashCanvas.height = 128;
    bmwDashCtx = bmwDashCanvas.getContext('2d');
    bmwDashTex = new THREE.CanvasTexture(bmwDashCanvas);
    bmwDashTex.colorSpace = THREE.SRGBColorSpace;
    bmwDashTex.anisotropy = 4;

    const sIn = VEHICLE_WORLD_SCALE;
    const screenW = 0.78 * sIn;
    const screenH = 0.145 * sIn;
    const screenGeo = new THREE.CylinderGeometry(1.75 * sIn, 1.75 * sIn, screenH, 20, 1, true, -screenW / (3.5 * sIn), screenW / (1.75 * sIn));
    screenGeo.scale(1, 1, -1);
    const screenMat = new THREE.MeshBasicMaterial({
      map: bmwDashTex,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.set(0, 0, 1.75 * sIn);

    // Subtle M tri-color ambient light strips flanking the lower dash
    const ambientGroup = new THREE.Group();
    const mColors = [0x00a3e0, 0x1e40af, 0xe01b24];
    for (let i = 0; i < 3; i++) {
      const stripGeo = new THREE.BoxGeometry(0.11 * sIn, 0.009 * sIn, 0.012 * sIn);
      const stripMat = new THREE.MeshBasicMaterial({
        color: mColors[i],
        toneMapped: false,
      });
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set((0.18 + i * 0.112) * sIn, -screenH * 0.62, 0.04 * sIn);
      ambientGroup.add(strip);
    }

    bmwDashGroup = new THREE.Group();
    bmwDashGroup.name = 'BmwIdrive85CurvedDisplay';
    bmwDashGroup.add(screenMesh);
    bmwDashGroup.add(ambientGroup);
    // Position squarely in front of the driver's wheel (spanning right toward center console)
    bmwDashGroup.position.set(
      driverSeatSpec.wheelCenter.x + 0.23 * sIn,
      driverSeatSpec.wheelCenter.y + 0.115 * sIn,
      driverSeatSpec.wheelCenter.z - 0.19 * sIn,
    );
    bmwDashGroup.rotation.x = -0.10;
    chassisGroup.add(bmwDashGroup);
  }

  const drawBmwIdriveDash = (
    speedKmh: number,
    rpm01: number,
    gearLabel: string,
    throttle01: number,
    braking: boolean,
    leftSignal: boolean,
    rightSignal: boolean,
    lowBeam: boolean,
    handbrake: boolean,
  ) => {
    if (!bmwDashCtx || !bmwDashTex || !bmwDashCanvas) return;
    const ctx = bmwDashCtx;
    const w = bmwDashCanvas.width;
    const h = bmwDashCanvas.height;

    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, w, h);

    // Subtle M tri-color header accent
    ctx.fillStyle = '#00a3e0';
    ctx.fillRect(0, 0, 120, 4);
    ctx.fillStyle = '#1e40af';
    ctx.fillRect(120, 0, 80, 4);
    ctx.fillStyle = '#e01b24';
    ctx.fillRect(200, 0, 100, 4);

    // Left cluster: speed & RPM curved bars
    const clampedRpm = Math.max(0, Math.min(1, rpm01));
    const rpmGrad = ctx.createLinearGradient(16, 0, 240, 0);
    rpmGrad.addColorStop(0, '#38bdf8');
    rpmGrad.addColorStop(0.65, '#facc15');
    rpmGrad.addColorStop(1, '#ef4444');
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(18, 22, 220, 10);
    ctx.fillStyle = rpmGrad;
    ctx.fillRect(18, 22, 220 * clampedRpm, 10);

    // Shift lights
    for (let i = 0; i < 8; i++) {
      const active = clampedRpm > 0.55 + i * 0.055;
      ctx.fillStyle = active ? (i < 4 ? '#22c55e' : i < 6 ? '#facc15' : '#ef4444') : 'rgba(255,255,255,0.12)';
      ctx.fillRect(18 + i * 16, 10, 12, 6);
    }

    // Turn signals
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillStyle = leftSignal ? '#22c55e' : 'rgba(255,255,255,0.15)';
    ctx.fillText('◀', 155, 18);
    ctx.fillStyle = rightSignal ? '#22c55e' : 'rgba(255,255,255,0.15)';
    ctx.fillText('▶', 218, 18);
    if (lowBeam) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(182, 9, 14, 7);
    }

    // Speed readout
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(Math.round(speedKmh)).padStart(3, '0'), 18, 92);
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('KM/H', 20, 112);

    // Gear badge
    ctx.fillStyle = handbrake ? '#ef4444' : '#38bdf8';
    ctx.fillRect(156, 48, 66, 48);
    ctx.fillStyle = '#020617';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(gearLabel || 'D', 189, 84);

    // Divider
    ctx.fillStyle = 'rgba(148,163,184,0.35)';
    ctx.fillRect(256, 10, 2, h - 20);

    // Right iDrive 8.5 M Live Telemetry card
    ctx.textAlign = 'left';
    ctx.fillStyle = '#00a3e0';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText('M2 CS · M SPORT LIVE', 274, 28);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('THROTTLE', 274, 58);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(344, 48, 148, 12);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(344, 48, 148 * Math.max(0, Math.min(1, throttle01)), 12);

    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('BRAKE', 274, 84);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(344, 74, 148, 12);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(344, 74, braking ? 148 : 0, 12);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(`S58 · ${Math.round(clampedRpm * 7200)} RPM`, 274, 110);

    bmwDashTex.needsUpdate = true;
  };
  if (isBmwM2Interior) {
    drawBmwIdriveDash(0, 0.11, 'P', 0, false, false, false, false, true);
  }

  // Real-time Dodge Challenger SRT Hellcat interior dual-dial speedometer & tachometer cluster
  const isHellcatInterior =
    !remoteLightweight && /hellcat|challenger/i.test(`${spec.id} ${spec.name}`);
  let srtDashCanvas: HTMLCanvasElement | null = null;
  let srtDashCtx: CanvasRenderingContext2D | null = null;
  let srtDashTex: THREE.CanvasTexture | null = null;
  let srtDashGroup: THREE.Group | null = null;
  let srtDashLastDraw = -1;

  if (isHellcatInterior) {
    // Tone down baked pure-white dashboard emissive so the live SRT cluster reads crisply
    model.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || !m.material) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const rawMat of mats) {
        if (
          rawMat instanceof THREE.MeshStandardMaterial &&
          /interiora_material/i.test(rawMat.name || '')
        ) {
          rawMat.emissiveIntensity = Math.min(rawMat.emissiveIntensity || 1, 0.22);
          rawMat.needsUpdate = true;
        }
      }
    });

    srtDashCanvas = document.createElement('canvas');
    srtDashCanvas.width = 512;
    srtDashCanvas.height = 192;
    srtDashCtx = srtDashCanvas.getContext('2d');
    srtDashTex = new THREE.CanvasTexture(srtDashCanvas);
    srtDashTex.colorSpace = THREE.SRGBColorSpace;
    srtDashTex.anisotropy = 4;

    const clusterW = 0.295 * appliedScale;
    const clusterH = 0.112 * appliedScale;
    const clusterGeo = new THREE.PlaneGeometry(clusterW, clusterH);
    const clusterMat = new THREE.MeshBasicMaterial({
      map: srtDashTex,
      toneMapped: false,
      side: THREE.FrontSide,
    });
    const clusterMesh = new THREE.Mesh(clusterGeo, clusterMat);

    srtDashGroup = new THREE.Group();
    srtDashGroup.name = 'HellcatSrtInstrumentCluster';
    srtDashGroup.add(clusterMesh);
    // Exact recessed gauge binnacle center measured from dodge_challenger_hellcat_2015.glb
    // (raw GLB x=[0.221,0.540] y=[0.780,0.913] z=0.530, rotated PI around Y -> -X, -Z)
    srtDashGroup.position.set(
      -0.382 * appliedScale,
      0.842 * appliedScale,
      -0.518 * appliedScale,
    );
    srtDashGroup.rotation.set(-0.08, 0, 0);
    chassisGroup.add(srtDashGroup);
  }

  const drawSrtCluster = (
    speedKmh: number,
    rpm01: number,
    gearStr: string,
    throttle01: number,
    braking: boolean,
    leftSig: boolean,
    rightSig: boolean,
    lowBeam: boolean,
    handbrake: boolean,
  ) => {
    if (!srtDashCtx || !srtDashTex || !srtDashCanvas) return;
    const ctx = srtDashCtx;
    const w = srtDashCanvas.width;
    const h = srtDashCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Deep obsidian SRT background
    ctx.fillStyle = '#07080b';
    ctx.fillRect(0, 0, w, h);

    // Subtle red outer bezel framing the twin pods
    ctx.strokeStyle = 'rgba(220, 38, 38, 0.42)';
    ctx.lineWidth = 3;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    const drawDial = (
      cx: number,
      cy: number,
      r: number,
      maxVal: number,
      curVal: number,
      ticks: number,
      redStartFrac: number,
      label: string,
      fmtTick: (v: number) => string,
    ) => {
      const startA = Math.PI * 0.78;
      const endA = Math.PI * 2.22;
      const span = endA - startA;

      const bg = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
      bg.addColorStop(0, '#14171f');
      bg.addColorStop(1, '#050608');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Chrome/red ring
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 2, startA, endA);
      ctx.stroke();

      // Redline arc
      if (redStartFrac < 1) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(cx, cy, r - 9, startA + span * redStartFrac, endA);
        ctx.stroke();
      }

      // Tick marks & numbers
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i <= ticks; i++) {
        const f = i / ticks;
        const a = startA + f * span;
        const isRed = f >= redStartFrac;
        ctx.strokeStyle = isRed ? '#ef4444' : '#f1f5f9';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (r - 17), cy + Math.sin(a) * (r - 17));
        ctx.lineTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
        ctx.stroke();

        const tx = cx + Math.cos(a) * (r - 30);
        const ty = cy + Math.sin(a) * (r - 30);
        ctx.fillStyle = isRed ? '#f87171' : '#e2e8f0';
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.fillText(fmtTick(f * maxVal), tx, ty);
      }

      // Dial label
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillText(label, cx, cy + r * 0.44);

      // Sweeping SRT red pointer needle
      const frac = Math.max(0, Math.min(1, curVal / maxVal));
      const na = startA + frac * span;
      ctx.save();
      ctx.strokeStyle = '#ff2a1f';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.shadowColor = '#ff2a1f';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(na) * 14, cy - Math.sin(na) * 14);
      ctx.lineTo(cx + Math.cos(na) * (r - 12), cy + Math.sin(na) * (r - 12));
      ctx.stroke();
      ctx.restore();

      // Center needle cap
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      ctx.fill();
    };

    const clampedRpm = Math.max(0, Math.min(1, rpm01));
    const rpmVal = clampedRpm * 7.0;
    const clampedKmh = Math.max(0, Math.min(340, speedKmh));

    // Left: Tachometer (0–7 x1000 RPM)
    drawDial(98, 102, 82, 7.0, rpmVal, 7, 6.0 / 7.0, 'RPM ×1000', (v) => `${Math.round(v)}`);
    // Right: Speedometer (0–320 KM/H)
    drawDial(414, 102, 82, 320, clampedKmh, 8, 0.88, 'KM/H', (v) => `${Math.round(v)}`);

    // Center digital SRT display
    ctx.fillStyle = '#10131a';
    ctx.fillRect(194, 24, 124, 144);
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(194, 24, 124, 144);

    // Top left/right blinking turn pointer arrows
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = leftSig ? '#22c55e' : 'rgba(148,163,184,0.18)';
    ctx.fillText('◀', 214, 42);
    ctx.fillStyle = rightSig ? '#22c55e' : 'rgba(148,163,184,0.18)';
    ctx.fillText('▶', 298, 42);

    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('SRT', 256, 42);

    // Large digital speed readout
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 42px system-ui, sans-serif';
    ctx.fillText(`${Math.round(clampedKmh)}`, 256, 86);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.fillText('KM/H', 256, 110);

    // Live gear badge
    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(gearStr || 'P', 256, 134);

    // Live throttle bar
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(208, 152, 96, 6);
    ctx.fillStyle = braking ? '#ef4444' : '#22c55e';
    ctx.fillRect(208, 152, 96 * (braking ? 1 : Math.max(0, Math.min(1, throttle01))), 6);

    // Headlight & brake warning pills
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.fillStyle = lowBeam ? '#22c55e' : 'rgba(148,163,184,0.22)';
    ctx.fillText('LIGHTS', 224, 180);
    ctx.fillStyle = handbrake || braking ? '#ef4444' : 'rgba(148,163,184,0.22)';
    ctx.fillText(handbrake ? 'PARK' : 'BRAKE', 288, 180);

    srtDashTex.needsUpdate = true;
  };
  if (isHellcatInterior) {
    drawSrtCluster(0, 0.11, 'P', 0, false, false, false, false, true);
  }

  let doorLeftTarget = 0;
  let doorLeftCurrent = 0;
  let doorRightTarget = 0;
  let doorRightCurrent = 0;
  let doorRearLeftTarget = 0;
  let doorRearLeftCurrent = 0;
  let doorRearRightTarget = 0;
  let doorRearRightCurrent = 0;
  let hoodTarget = 0;
  let hoodCurrent = 0;
  let bootTarget = 0;
  let bootCurrent = 0;

  const lightsController = setupVehicleLightsController(root);

  // Real directional road headlight beams projected from the car's front headlight lenses
  const s = VEHICLE_WORLD_SCALE;
  const headlightLeft = new THREE.SpotLight(0xf8fafc, 0, 72, Math.PI * 0.24, 0.55, 1.2);
  headlightLeft.castShadow = false;
  headlightLeft.visible = false;
  headlightLeft.position.set(-0.68 * s, 0.72 * s, -2.02 * s);

  const headlightRight = new THREE.SpotLight(0xf8fafc, 0, 72, Math.PI * 0.24, 0.55, 1.2);
  headlightRight.castShadow = false;
  headlightRight.visible = false;
  headlightRight.position.set(0.68 * s, 0.72 * s, -2.02 * s);

  const headlightTargetL = new THREE.Object3D();
  headlightTargetL.position.set(-0.85 * s, 0.05, -26 * s);
  const headlightTargetR = new THREE.Object3D();
  headlightTargetR.position.set(0.85 * s, 0.05, -26 * s);

  if (!remoteLightweight) {
    chassisGroup.add(
      headlightLeft,
      headlightRight,
      headlightTargetL,
      headlightTargetR,
    );
    headlightLeft.target = headlightTargetL;
    headlightRight.target = headlightTargetR;
  }

  root.updateMatrixWorld(true);
  model.traverse((node) => {
    const skinned = node as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton) {
      skinned.skeleton.update();
    }
  });

  const isElectricModel = Boolean(
    spec.physics.isElectric || spec.physics.engineProfile === 'polestar_4_ev',
  );
  const exhaustRig: ExhaustFlameRig = remoteLightweight
    ? {
        chassisMinZ: -2.4,
        chassisRearZ: 2.4,
        exhaustTips: [],
        setTipExtension: () => {},
        setExhaustFx: () => {},
        dispose: () => {},
      }
    : createExhaustFlameRig(
        model,
        chassisGroup,
        spec.modelUrl,
        trackWidth,
        isElectricModel,
        gltf.animations,
      );
  const chassisRearZ = exhaustRig.chassisRearZ;
  if (!remoteLightweight && Number.isFinite(exhaustRig.chassisMinZ)) {
    const frontBumpZ = exhaustRig.chassisMinZ + 0.14;
    const beamX = Math.min(0.68 * s, Math.max(0.54, trackWidth * 0.38));
    headlightLeft.position.set(-beamX, 0.72 * s, frontBumpZ);
    headlightRight.position.set(beamX, 0.72 * s, frontBumpZ);
  }

  // Crisp CPM-style rounded-rect underbody & 4-wheel contact AO shadow (always visible, deeper with AO ON)
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = 256;
  aoCanvas.height = 512;
  const aoCtx = aoCanvas.getContext('2d');
  if (aoCtx) {
    aoCtx.clearRect(0, 0, 256, 512);
    // Soft outer ambient skirt shadow around the car perimeter
    const bodyGrad = aoCtx.createRadialGradient(128, 256, 48, 128, 256, 226);
    bodyGrad.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
    bodyGrad.addColorStop(0.62, 'rgba(0, 0, 0, 0.62)');
    bodyGrad.addColorStop(0.84, 'rgba(0, 0, 0, 0.24)');
    bodyGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    aoCtx.fillStyle = bodyGrad;
    aoCtx.beginPath();
    aoCtx.roundRect(22, 24, 212, 464, 58);
    aoCtx.fill();

    // Dense dark under-chassis occlusion core directly beneath the body
    aoCtx.fillStyle = 'rgba(0, 0, 0, 0.78)';
    aoCtx.beginPath();
    aoCtx.roundRect(46, 58, 164, 396, 42);
    aoCtx.fill();

    // 4 sharp tire contact patch shadows right under FL/FR/RL/RR
    const pads = [
      [56, 118],
      [200, 118],
      [56, 394],
      [200, 394],
    ];
    for (const [px, py] of pads) {
      const pg = aoCtx.createRadialGradient(px, py, 6, px, py, 34);
      pg.addColorStop(0, 'rgba(0, 0, 0, 0.96)');
      pg.addColorStop(0.55, 'rgba(0, 0, 0, 0.62)');
      pg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      aoCtx.fillStyle = pg;
      aoCtx.beginPath();
      aoCtx.ellipse(px, py, 24, 42, 0, 0, Math.PI * 2);
      aoCtx.fill();
    }
  }
  const aoTex = new THREE.CanvasTexture(aoCanvas);
  aoTex.colorSpace = THREE.SRGBColorSpace;
  const aoGeo = new THREE.PlaneGeometry(
    Math.max(2.35, trackWidth * 1.48),
    Math.max(4.65, wheelbase * 1.72),
  );
  aoGeo.rotateX(-Math.PI * 0.5);
  const aoMat = new THREE.MeshBasicMaterial({
    map: aoTex,
    transparent: true,
    opacity: 0.90,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const aoShadowMesh = new THREE.Mesh(aoGeo, aoMat);
  aoShadowMesh.position.set(0, 0.015, 0);
  aoShadowMesh.renderOrder = 1;
  root.add(aoShadowMesh);

  // Collect fine detail meshes (badges, calipers, mirrors, vents, exhaust tips) for CAR DETAILS DISTANCE LOD
  const fineDetailMeshes: THREE.Object3D[] = [];
  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const n = (obj.name || '').toLowerCase();
    if (/caliper|badge|logo|emblem|exhaust|muffler|antenna|mirror|wiper|grille/.test(n)) {
      fineDetailMeshes.push(obj);
    }
  });

  let aoEnabledState = true;
  let allowVfxState = true;
  let showHeadlightBeamsState = true;
  let showFineDetailsState = true;

  const setRenderOptions = (opts: {
    ambientOcclusion: boolean;
    showFineDetails: boolean;
    showHeadlightBeams: boolean;
    allowVfx: boolean;
  }) => {
    aoEnabledState = opts.ambientOcclusion;
    aoShadowMesh.visible = true;
    aoMat.opacity = opts.ambientOcclusion ? 0.90 : 0.72;
    allowVfxState = opts.allowVfx;
    showHeadlightBeamsState = opts.showHeadlightBeams;
    if (!opts.allowVfx) {
      exhaustRig.setExhaustFx(0, 0, 0, 1, false);
    }
    if (!opts.showHeadlightBeams) {
      headlightLeft.intensity = 0;
      headlightRight.intensity = 0;
      headlightLeft.visible = false;
      headlightRight.visible = false;
    }
    if (showFineDetailsState !== opts.showFineDetails) {
      showFineDetailsState = opts.showFineDetails;
      for (let i = 0; i < fineDetailMeshes.length; i++) {
        fineDetailMeshes[i].visible = opts.showFineDetails;
      }
    }
  };

  const setExhaustFx = (
    heat01: number,
    flame01: number,
    elapsed: number,
    flameScale = 1.0,
    allowVfx = allowVfxState,
    popSeq?: number,
    rpm01?: number,
    airflow01?: number,
  ) => {
    exhaustRig.setExhaustFx(
      heat01,
      flame01,
      elapsed,
      flameScale,
      allowVfx && allowVfxState,
      popSeq,
      rpm01,
      airflow01,
    );
  };

  const setLights = (
    lowBeam: boolean,
    highBeam: boolean,
    braking: boolean,
    engineRunning = false,
    reversing = false,
    leftSignalBlink = false,
    rightSignalBlink = false,
  ) => {
    const beamIntensity = showHeadlightBeamsState ? (highBeam ? 125 : lowBeam ? 60 : 0) : 0;
    const beamDistance = highBeam ? 85 : 52;
    const beamAngle = highBeam ? Math.PI * 0.28 : Math.PI * 0.23;

    const beamsOn = beamIntensity > 0.01;
    headlightLeft.visible = beamsOn;
    headlightRight.visible = beamsOn;
    headlightLeft.intensity = beamIntensity;
    headlightRight.intensity = beamIntensity;
    headlightLeft.distance = beamDistance;
    headlightRight.distance = beamDistance;
    headlightLeft.angle = beamAngle;
    headlightRight.angle = beamAngle;

    lightsController.apply(
      lowBeam,
      highBeam,
      braking,
      engineRunning,
      reversing,
      leftSignalBlink,
      rightSignalBlink,
    );
  };

  setLights(false, false, false, false, false, false, false);

  const _qDelta = new THREE.Quaternion();
  const _qCamber = new THREE.Quaternion();
  const _axisX = new THREE.Vector3(1, 0, 0);
  const _axisY = new THREE.Vector3(0, 1, 0);
  const _axisZ = new THREE.Vector3(0, 0, 1);

  const extMatSet = collectVehicleExteriorMaterials(model);

  // =========================================================================
  // Animated Fuel Cap / Flap & Recessed Filler Neck (synced to car paint)
  // =========================================================================
  const nativeFuelDoorNode = findNodeMatching(
    model,
    /(fuel.*(cap|door|flap|lid|hatch|cover)|petrol.*(cap|door)|charge.*(port|door|flap)|gas.*cap)/i,
  );
  const nativeFuelBaseQuat = nativeFuelDoorNode?.quaternion.clone() ?? null;
  let fuelDoorHinge: THREE.Group | null = null;
  let fuelDoorHingeRight: THREE.Group | null = null;
  let fuelPortTarget: THREE.Object3D | null = null;
  let fuelPortTargetRight: THREE.Object3D | null = null;
  let activeFuelSide: 'left' | 'right' = 'left';
  let fuelDoorPaintMat: THREE.MeshPhysicalMaterial | null = null;
  const fuelAssemblyGeos: THREE.BufferGeometry[] = [];
  const fuelAssemblyMats: THREE.Material[] = [];

  if (!remoteLightweight) {
    root.updateMatrixWorld(true);
    const invChassis = chassisGroup.matrixWorld.clone().invert();
    const minYBound = driverBoxMin?.y ?? 0.18;
    const maxYBound = driverBoxMax?.y ?? 1.38;
    const maxZBound = driverBoxMax?.z ?? rearZ + 0.85;
    const minXBound = driverBoxMin?.x ?? leftX - 0.16;
    const maxXBound = driverBoxMax?.x ?? Math.abs(leftX) + 0.16;

    const fuelY = Math.min(maxYBound - 0.28, Math.max(minYBound + 0.56, effectiveRadius * 1.48));
    // Strictly position fuel port on the REAR quarter panel behind rear wheel centerline (+Z)
    const fuelZ = Math.min(
      maxZBound - 0.30,
      Math.max(rearZ + 0.14, rearZ + Math.max(0.22, effectiveRadius * 0.58)),
    );

    // Measure BOTH left (-X) and right (+X) rear quarter-panel skin X so either side facing the pump docks flush
    let surfaceLeftX = Infinity;
    let leftSkinHits = 0;
    let surfaceRightX = -Infinity;
    let rightSkinHits = 0;
    const vTmp = new THREE.Vector3();
    model.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      const mn = (m.name || '').toLowerCase();
      if (/wheel|tire|tyre|brake|disc|rotor|caliper|glass|window|interior|seat|dash/i.test(mn)) {
        return;
      }
      const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!pos || pos.count === 0) return;
      const sk = m as unknown as THREE.SkinnedMesh;
      const isSkinned = Boolean(sk.isSkinnedMesh && sk.skeleton);
      const stride = pos.count > 2400 ? Math.max(1, Math.floor(pos.count / 1200)) : 1;
      for (let i = 0; i < pos.count; i += stride) {
        if (isSkinned) {
          sk.getVertexPosition(i, vTmp);
        } else {
          vTmp.fromBufferAttribute(pos, i);
        }
        vTmp.applyMatrix4(m.matrixWorld).applyMatrix4(invChassis);
        if (
          Math.abs(vTmp.z - fuelZ) <= 0.18 &&
          Math.abs(vTmp.y - fuelY) <= 0.14
        ) {
          if (vTmp.x < -0.25) {
            if (vTmp.x < surfaceLeftX) surfaceLeftX = vTmp.x;
            leftSkinHits++;
          } else if (vTmp.x > 0.25) {
            if (vTmp.x > surfaceRightX) surfaceRightX = vTmp.x;
            rightSkinHits++;
          }
        }
      }
    });

    const mountLeftX =
      leftSkinHits >= 2 && Number.isFinite(surfaceLeftX)
        ? surfaceLeftX
        : Math.min(minXBound * 0.92, leftX - 0.12);
    const mountRightX =
      rightSkinHits >= 2 && Number.isFinite(surfaceRightX)
        ? surfaceRightX
        : Math.max(maxXBound * 0.92, Math.abs(leftX) + 0.12);

    const recessMat = new THREE.MeshStandardMaterial({
      color: 0x101318,
      roughness: 0.82,
      metalness: 0.15,
    });
    const neckMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.28,
      metalness: 0.85,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x1e242c,
      roughness: 0.55,
      metalness: 0.25,
    });
    const firstPaint = extMatSet.exteriorPaintMats[0]?.mat;
    fuelDoorPaintMat = new THREE.MeshPhysicalMaterial({
      color: firstPaint ? firstPaint.color.clone() : new THREE.Color(0x2d3748),
      roughness: firstPaint ? firstPaint.roughness : 0.18,
      metalness: firstPaint ? firstPaint.metalness : 0.45,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    });
    fuelAssemblyMats.push(recessMat, neckMat, capMat, fuelDoorPaintMat);

    const recessGeo = new THREE.BoxGeometry(0.022, 0.112, 0.132);
    const neckGeo = new THREE.TorusGeometry(0.032, 0.0055, 8, 16);
    neckGeo.rotateY(Math.PI / 2);
    const capPlugGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.014, 14);
    capPlugGeo.rotateZ(Math.PI / 2);
    const doorGeo = new THREE.BoxGeometry(0.007, 0.122, 0.142);
    fuelAssemblyGeos.push(recessGeo, neckGeo, capPlugGeo, doorGeo);

    const buildSideFuelPort = (side: 'left' | 'right', mountX: number) => {
      const outSign = side === 'left' ? -1 : 1;
      const grp = new THREE.Group();
      grp.name = side === 'left' ? 'VehicleFuelPortAssemblyLeft' : 'VehicleFuelPortAssemblyRight';
      grp.position.set(mountX, fuelY, fuelZ);
      chassisGroup.add(grp);

      const recessMesh = new THREE.Mesh(recessGeo, recessMat);
      recessMesh.position.set(-outSign * 0.009, 0, 0);
      const neckMesh = new THREE.Mesh(neckGeo, neckMat);
      neckMesh.position.set(outSign * 0.003, 0, 0);
      const capPlugMesh = new THREE.Mesh(capPlugGeo, capMat);
      capPlugMesh.position.set(outSign * 0.005, 0, 0);
      grp.add(recessMesh, neckMesh, capPlugMesh);

      const target = new THREE.Object3D();
      target.name = side === 'left' ? 'FuelPortDockTargetLeft' : 'FuelPortDockTargetRight';
      target.position.set(outSign * 0.02, 0, 0);
      grp.add(target);

      let hinge: THREE.Group | null = null;
      if (!nativeFuelDoorNode || side === 'right') {
        hinge = new THREE.Group();
        hinge.name = side === 'left' ? 'VehicleFuelDoorHingeLeft' : 'VehicleFuelDoorHingeRight';
        hinge.position.set(outSign * 0.007, 0, -0.071);
        const doorPlate = new THREE.Mesh(doorGeo, fuelDoorPaintMat!);
        doorPlate.position.set(0, 0, 0.071);
        hinge.add(doorPlate);
        grp.add(hinge);
      }
      return { target, hinge };
    };

    const leftBuilt = buildSideFuelPort('left', mountLeftX);
    const rightBuilt = buildSideFuelPort('right', mountRightX);
    fuelPortTarget = leftBuilt.target;
    fuelDoorHinge = leftBuilt.hinge;
    fuelPortTargetRight = rightBuilt.target;
    fuelDoorHingeRight = rightBuilt.hinge;
  }

  const syncFuelDoorPaint = () => {
    if (!fuelDoorPaintMat) return;
    const primary = extMatSet.exteriorPaintMats[0]?.mat;
    if (!primary) return;
    fuelDoorPaintMat.color.copy(primary.color);
    fuelDoorPaintMat.roughness = primary.roughness;
    fuelDoorPaintMat.metalness = primary.metalness;
    const phys = primary as THREE.MeshPhysicalMaterial;
    if (typeof phys.clearcoat === 'number') {
      fuelDoorPaintMat.clearcoat = phys.clearcoat;
    }
  };

  // Fast cached lowest-body/upgrade contact points in chassisGroup local space so neither the body
  // nor any installed body kit can EVER sink below the asphalt surface during driving, braking, turning,
  // lowering ride height, or hitting bumps (rebuilt only on load and kit swaps, zero per-frame traversal!).
  type FloorPoint = { x: number; y: number; z: number };
  let chassisFloorPoints: FloorPoint[] = [];
  const _fpCorner = new THREE.Vector3();
  const _fpMat = new THREE.Matrix4();
  const _fpChassisInv = new THREE.Matrix4();
  const rebuildChassisFloorPoints = () => {
    chassisGroup.updateMatrixWorld(true);
    _fpChassisInv.copy(chassisGroup.matrixWorld).invert();
    // 3x3 spatial buckets across width (-X..+X) and length (-Z..+Z) keeping the lowest Y point in each
    const buckets = new Map<string, FloorPoint>();
    model.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || !m.geometry || !m.visible) return;
      const nm = (m.name || '').toLowerCase();
      if (/fire_|flame_|head_on|tail_on|ind_on|trigger_|wheel|tire|tyre|caliper|rim/.test(nm)) return;
      // Skip anything parented outside chassisGroup (e.g., wheels moved to root steerPivots)
      let anc: THREE.Object3D | null = m.parent;
      let underChassis = false;
      while (anc) {
        if (anc === chassisGroup) {
          underChassis = true;
          break;
        }
        anc = anc.parent;
      }
      if (!underChassis) return;
      // Skip scaled-down hidden upgrade slots (scale <= 0.01)
      let sAnc: THREE.Object3D | null = m;
      let hiddenByScale = false;
      while (sAnc && sAnc !== chassisGroup) {
        if (!sAnc.visible || sAnc.scale.x < 0.02 || sAnc.scale.y < 0.02 || sAnc.scale.z < 0.02) {
          hiddenByScale = true;
          break;
        }
        sAnc = sAnc.parent;
      }
      if (hiddenByScale) return;

      if (!m.geometry.boundingBox) {
        m.geometry.computeBoundingBox();
      }
      const bb = m.geometry.boundingBox;
      if (!bb || bb.isEmpty()) return;
      _fpMat.multiplyMatrices(_fpChassisInv, m.matrixWorld);
      for (let xi = 0; xi < 2; xi++) {
        for (let zi = 0; zi < 2; zi++) {
          _fpCorner.set(xi === 0 ? bb.min.x : bb.max.x, bb.min.y, zi === 0 ? bb.min.z : bb.max.z);
          _fpCorner.applyMatrix4(_fpMat);
          // Ignore tiny overhead roof/spoiler meshes that can never hit the road
          if (_fpCorner.y > 0.75 * appliedScale) continue;
          const bx = _fpCorner.x < -0.45 * appliedScale ? -1 : _fpCorner.x > 0.45 * appliedScale ? 1 : 0;
          const bz = _fpCorner.z < -0.85 * appliedScale ? -1 : _fpCorner.z > 0.85 * appliedScale ? 1 : 0;
          const key = `${bx},${bz}`;
          const prev = buckets.get(key);
          if (!prev || _fpCorner.y < prev.y) {
            buckets.set(key, { x: _fpCorner.x, y: _fpCorner.y, z: _fpCorner.z });
          }
        }
      }
    });
    chassisFloorPoints = Array.from(buckets.values());
  };

  let latestExhaustExtZ = 0;
  const tuningController = createVehicleTuningController({
    root,
    chassisGroup,
    model,
    bottomOffsetY,
    wheels,
    exteriorPaintMats: extMatSet.exteriorPaintMats,
    wheelPaintMats: extMatSet.wheelPaintMats,
    caliperPaintMats: extMatSet.caliperPaintMats,
    windowGlassMats: extMatSet.windowGlassMats,
    tireRubberMats: extMatSet.tireRubberMats,
    paintBoundsMin: extMatSet.paintBoundsMin,
    paintBoundsSize: extMatSet.paintBoundsSize,
    exhaustTips: exhaustRig.exhaustTips,
    onExhaustExtensionChange: (extZ) => {
      latestExhaustExtZ = extZ;
      exhaustRig.setTipExtension(extZ);
    },
    onBodyKitChanged: () => {
      rebuildChassisFloorPoints();
      exhaustRig.setTipExtension(latestExhaustExtZ);
    },
    vehicleSpec: spec,
    remoteLightweight,
  });
  rebuildChassisFloorPoints();

  let lastAppliedUpgrade: VehicleUpgradeConfig | null = null;
  let lastCharFactor = 1;
  const liveShockOffsets: [number, number, number, number] = [0, 0, 0, 0];

  // Real-time soft-body sheet-metal vertex deformation (lazily cloned on first impact to keep mobile RAM low)
  interface DeformableMeshEntry {
    mesh: THREE.Mesh;
    origPositions: Float32Array;
    origNormals: Float32Array | null;
    rootToMesh: THREE.Matrix4;
    dirToMesh: THREE.Matrix3;
    invScale: number;
    dirty: boolean;
  }
  let deformEntries: DeformableMeshEntry[] | null = null;
  const clonedDeformGeos: THREE.BufferGeometry[] = [];
  const _defInvMesh = new THREE.Matrix4();
  const _defPt = new THREE.Vector3();
  const _defDir = new THREE.Vector3();
  const _defScale = new THREE.Vector3();
  const wheelNodeSet = new Set<THREE.Object3D>();
  for (const w of [wheels.fl, wheels.fr, wheels.rl, wheels.rr]) {
    if (!w || w.isBoneRig) continue;
    w.steerPivot.traverse((o) => wheelNodeSet.add(o));
  }

  const ensureDeformEntries = (): DeformableMeshEntry[] => {
    if (deformEntries) return deformEntries;
    deformEntries = [];
    root.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const skipPattern = /wheel|tire|tyre|rim|brake|disc|rotor|caliper|shadow|ao_|flame|glow|strut|spring|shock|exhaust_fx/i;
    model.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      if (wheelNodeSet.has(mesh)) return;
      if (hasAncestorNamed(mesh, skipPattern, 3)) return;
      const posAttr = mesh.geometry.getAttribute('position');
      if (!posAttr || posAttr.count < 8) return;
      // Clone geometry once so cached GLTF buffer & other clones are never mutated
      const clonedGeo = mesh.geometry.clone();
      mesh.geometry = clonedGeo;
      clonedDeformGeos.push(clonedGeo);
      const pos = clonedGeo.getAttribute('position') as THREE.BufferAttribute;
      const origPositions = new Float32Array(pos.array as Float32Array);
      const normAttr = clonedGeo.getAttribute('normal') as THREE.BufferAttribute | undefined;
      const origNormals = normAttr ? new Float32Array(normAttr.array as Float32Array) : null;

      _defInvMesh.copy(mesh.matrixWorld).invert();
      // rootToMesh converts a point from chassisGroup/root rest-pose into mesh local space
      const rootToMesh = new THREE.Matrix4().multiplyMatrices(_defInvMesh, root.matrixWorld);
      const meshToRoot = new THREE.Matrix4().multiplyMatrices(invRoot, mesh.matrixWorld);
      _defScale.setFromMatrixScale(meshToRoot);
      const avgScale = Math.max(1e-4, (Math.abs(_defScale.x) + Math.abs(_defScale.y) + Math.abs(_defScale.z)) / 3);
      const dirToMesh = new THREE.Matrix3().setFromMatrix4(rootToMesh);
      deformEntries!.push({
        mesh,
        origPositions,
        origNormals,
        rootToMesh,
        dirToMesh,
        invScale: 1 / avgScale,
        dirty: false,
      });
    });
    return deformEntries;
  };

  const applyImpactDeformation = (
    localPoint: THREE.Vector3,
    localDir: THREE.Vector3,
    intensity01: number,
  ) => {
    const intensity = Math.min(1, Math.max(0.08, intensity01));
    const entries = ensureDeformEntries();
    if (entries.length === 0) return;

    const dirLen = localDir.length();
    if (dirLen < 1e-4) return;
    const radiusRoot = 0.68 + intensity * 1.05;
    const stepDepthRoot = 0.11 + intensity * 0.28;
    const maxDepthRoot = 0.44;

    for (let e = 0; e < entries.length; e++) {
      const entry = entries[e];
      const pos = entry.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      if (!pos) continue;
      _defPt.copy(localPoint).applyMatrix4(entry.rootToMesh);
      _defDir.copy(localDir).divideScalar(dirLen).applyMatrix3(entry.dirToMesh);
      const ldLen = _defDir.length();
      if (ldLen < 1e-5) continue;
      _defDir.divideScalar(ldLen);

      const radius = radiusRoot * entry.invScale;
      const radiusSq = radius * radius;
      const stepDepth = stepDepthRoot * entry.invScale;
      const maxDepth = maxDepthRoot * entry.invScale;
      const maxDepthSq = maxDepth * maxDepth;
      const arr = pos.array as Float32Array;
      const orig = entry.origPositions;
      const px = _defPt.x;
      const py = _defPt.y;
      const pz = _defPt.z;
      const dx = _defDir.x;
      const dy = _defDir.y;
      const dz = _defDir.z;
      let movedAny = false;

      for (let i = 0; i < arr.length; i += 3) {
        const vx = arr[i];
        const vy = arr[i + 1];
        const vz = arr[i + 2];
        const rx = vx - px;
        const ry = vy - py;
        const rz = vz - pz;
        const distSq = rx * rx + ry * ry + rz * rz;
        if (distSq >= radiusSq) continue;
        const dist = Math.sqrt(distSq);
        const u = 1 - dist / radius;
        const falloff = u * u * (3 - 2 * u);
        // Subtle deterministic sheet-metal crease crinkle based on original vertex coords
        const ox = orig[i];
        const oy = orig[i + 1];
        const oz = orig[i + 2];
        const crinkle = 0.84 + 0.16 * Math.sin(ox * 17.3 + oy * 23.1 + oz * 19.7);
        const push = stepDepth * falloff * crinkle;

        let nx = vx + dx * push;
        let ny = vy + dy * push;
        let nz = vz + dz * push;
        const tx = nx - ox;
        const ty = ny - oy;
        const tz = nz - oz;
        const totalSq = tx * tx + ty * ty + tz * tz;
        if (totalSq > maxDepthSq) {
          const s = maxDepth / Math.sqrt(totalSq);
          nx = ox + tx * s;
          ny = oy + ty * s;
          nz = oz + tz * s;
        }
        arr[i] = nx;
        arr[i + 1] = ny;
        arr[i + 2] = nz;
        movedAny = true;
      }

      if (movedAny) {
        pos.needsUpdate = true;
        entry.mesh.geometry.computeVertexNormals();
        entry.dirty = true;
      }
    }
  };

  const resetDeformation = () => {
    if (!deformEntries) return;
    for (let e = 0; e < deformEntries.length; e++) {
      const entry = deformEntries[e];
      if (!entry.dirty) continue;
      const pos = entry.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      if (pos) {
        (pos.array as Float32Array).set(entry.origPositions);
        pos.needsUpdate = true;
      }
      if (entry.origNormals) {
        const norm = entry.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
        if (norm) {
          (norm.array as Float32Array).set(entry.origNormals);
          norm.needsUpdate = true;
        }
      } else {
        entry.mesh.geometry.computeVertexNormals();
      }
      entry.dirty = false;
    }
  };

  const applyDynamics = (input: ChassisDynamicsInput) => {
    const {
      steerRad,
      wheelRollAngle,
      rearWheelRollAngle,
      chassisPitch,
      chassisRoll,
      chassisBounceY,
      idleVibration,
      shockOffsets,
      wheelGrounded,
      airHeightM = 0,
      isFlipped = false,
    } = input;

    if (aoEnabledState) {
      if (isFlipped || airHeightM > 2.8) {
        aoShadowMesh.visible = false;
      } else {
        aoShadowMesh.visible = true;
        aoMat.opacity = 0.78 * Math.max(0, 1 - Math.max(0, airHeightM) / 2.8);
      }
    }

    const rideOffset = tuningController.getRideHeightOffset();
    const wheelAvgDelta = tuningController.getWheelRadiusAvgDelta();
    const rakePitch = tuningController.getRakePitchOffset();
    const effBounceY = chassisBounceY + rideOffset;
    const effPitch = chassisPitch + rakePitch;

    // 1. Sprung chassis pitch, roll, and vertical bounce applied directly to chassisGroup
    let candidateY = bottomOffsetY + effBounceY + wheelAvgDelta + idleVibration;

    // Real physics ground-contact clamp: prevent ANY tire, bumper, splitter, diffuser, or body kit
    // from sinking past the asphalt road surface. If a body upgrade hangs lower than the tires,
    // the chassis lifts so the lowest body part rests/scrapes ON TOP of the road.
    if (!isFlipped && airHeightM < 0.25 && chassisFloorPoints.length > 0) {
      const cosP = Math.cos(effPitch);
      const sinP = Math.sin(effPitch);
      const cosR = Math.cos(chassisRoll);
      const sinR = Math.sin(chassisRoll);
      const gFL = shockOffsets[0] || 0;
      const gFR = shockOffsets[1] || 0;
      const gRL = shockOffsets[2] || 0;
      const gRR = shockOffsets[3] || 0;
      const halfWBInv = 1 / Math.max(1.2, wheelbase);
      const halfTrInv = 1 / Math.max(0.8, trackWidth);
      const minTireClear = 0.004;
      let maxPenetration = 0;

      for (let i = 0; i < chassisFloorPoints.length; i++) {
        const pt = chassisFloorPoints[i];
        // Match Three.js XYZ Euler: Rz(roll) then Rx(pitch) applied to (pt.x, pt.y, pt.z)
        const x1 = pt.x * cosR - pt.y * sinR;
        const y1 = pt.x * sinR + pt.y * cosR;
        const worldLocalY = y1 * cosP - pt.z * sinP + candidateY;
        // Bilinear estimate of local road height under (x1, pt.z)
        const u = Math.max(0, Math.min(1, (x1 + trackWidth * 0.5) * halfTrInv));
        const v = Math.max(0, Math.min(1, (pt.z - frontZ) * halfWBInv));
        const frontG = gFL + (gFR - gFL) * u;
        const rearG = gRL + (gRR - gRL) * u;
        const localGroundY = frontG + (rearG - frontG) * v;
        const pen = localGroundY + minTireClear - worldLocalY;
        if (pen > maxPenetration) {
          maxPenetration = pen;
        }
      }
      if (maxPenetration > 0) {
        candidateY += maxPenetration;
      }
    }

    chassisGroup.position.y = candidateY;
    chassisGroup.rotation.set(effPitch, 0, chassisRoll);

    if (bodyBone && bodyBoneBasePos && bodyBoneBaseQuat) {
      bodyBone.position.copy(bodyBoneBasePos);
      bodyBone.quaternion.copy(bodyBoneBaseQuat);
    }

    // 2. Interior steering wheel bone (+spin around forward axis turns clockwise when steering right)
    if (steeringWheelBone && steeringWheelBaseQuat) {
      _qDelta.setFromAxisAngle(steeringWheelAxis, computeSteeringWheelSpinRad(steerRad));
      steeringWheelBone.quaternion.copy(steeringWheelBaseQuat).multiply(_qDelta);
    }

    if (driverMount) {
      if (typeof input.dt === 'number' && Number.isFinite(input.dt) && input.dt > 0) {
        driverElapsed += Math.min(input.dt, 0.05);
      }
      if (swRigInfo) {
        chassisGroup.updateMatrixWorld(true);
        swRigInfo.anchors.computeChassisGrips(chassisGroup, _driverGripL, _driverGripR);
        driverDynState.rimGripLeftChassis = _driverGripL;
        driverDynState.rimGripRightChassis = _driverGripR;
      } else {
        driverDynState.rimGripLeftChassis = null;
        driverDynState.rimGripRightChassis = null;
      }
      driverDynState.steerRad = steerRad;
      driverDynState.elapsed = driverElapsed;
      driverDynState.dt = input.dt;
      driverDynState.chassisPitch = effPitch;
      driverDynState.chassisRoll = chassisRoll;
      driverDynState.chassisBounceY = effBounceY;
      driverDynState.shockOffsets = shockOffsets;
      driverDynState.lonAccel = input.lonAccel;
      driverDynState.latAccel = input.latAccel;
      driverDynState.speedMs = input.speedMs;
      driverDynState.throttle = input.throttle;
      driverDynState.isBraking = input.isBraking;
      driverDynState.idleVibration = idleVibration;
      driverDynState.rpm01 = input.rpm01;
      driverDynState.gearLabel = input.gearLabel;
      driverDynState.airHeightM = airHeightM;
      driverDynState.isReversing = Boolean(input.isReversing);
      driverDynState.isFlipped = isFlipped;
      driverMount.update(driverDynState);
      driverUpdatedByDynamics = true;
    }

    if (passengerHandle && passengerVisible) {
      passengerHandle.setSeatedPassengerPose(driverElapsed);
    }

    // Real animated BMW M2 CS interior (shifter tilt/pulse, gas/brake pedal press, live curved iDrive 8.5 gauge cluster)
    if (isBmwM2Interior) {
      const safeDtIn = Math.min(Math.max(input.dt ?? 0.016, 0), 0.05);
      const gearStr = input.gearLabel ?? bmwLastGear;
      if (gearStr !== bmwLastGear) {
        bmwLastGear = gearStr;
        bmwShiftPulse = 1.0;
      } else if (bmwShiftPulse > 0) {
        bmwShiftPulse = Math.max(0, bmwShiftPulse - safeDtIn * 2.8);
      }
      if (bmwShifterBone && bmwShifterBaseQuat) {
        const gearTilt =
          gearStr === 'R' ? -0.16 : gearStr === 'P' ? -0.22 : gearStr === 'N' ? 0 : 0.14;
        const pulseTilt = Math.sin(bmwShiftPulse * Math.PI) * 0.18;
        _qDelta.setFromAxisAngle(_axisX, gearTilt + pulseTilt);
        bmwShifterBone.quaternion.copy(bmwShifterBaseQuat).multiply(_qDelta);
      }
      if (bmwGasPedalBone && bmwGasPedalBaseQuat) {
        _qDelta.setFromAxisAngle(_axisX, Math.max(0, Math.min(1, input.throttle ?? 0)) * 0.28);
        bmwGasPedalBone.quaternion.copy(bmwGasPedalBaseQuat).multiply(_qDelta);
      }
      if (bmwBrakePedalBone && bmwBrakePedalBaseQuat) {
        _qDelta.setFromAxisAngle(_axisX, input.isBraking ? 0.24 : 0);
        bmwBrakePedalBone.quaternion.copy(bmwBrakePedalBaseQuat).multiply(_qDelta);
      }
      if (driverElapsed - bmwDashLastDraw >= 0.065 || bmwDashLastDraw < 0) {
        bmwDashLastDraw = driverElapsed;
        drawBmwIdriveDash(
          input.speedKmh ?? Math.abs(input.speedMs ?? 0) * 3.6,
          input.rpm01 ?? 0.11,
          gearStr,
          input.throttle ?? 0,
          Boolean(input.isBraking),
          Boolean(input.leftSignal),
          Boolean(input.rightSignal),
          Boolean(input.lowBeam),
          Boolean(input.handbrake),
        );
      }
    }

    // Real-time Dodge Challenger SRT Hellcat interior dual-dial speedometer & tachometer cluster
    if (isHellcatInterior) {
      if (driverElapsed - srtDashLastDraw >= 0.05 || srtDashLastDraw < 0) {
        srtDashLastDraw = driverElapsed;
        drawSrtCluster(
          input.speedKmh ?? Math.abs(input.speedMs ?? 0) * 3.6,
          input.rpm01 ?? 0.11,
          input.gearLabel ?? 'P',
          input.throttle ?? 0,
          Boolean(input.isBraking),
          Boolean(input.leftSignal),
          Boolean(input.rightSignal),
          Boolean(input.lowBeam),
          Boolean(input.handbrake),
        );
      }
    }

    // 3. All 4 wheels: steering, real-time camber/offset, ground-planted shock travel, axle spin & brake discs
    const unitList = [wheels.fl, wheels.fr, wheels.rl, wheels.rr];
    for (let i = 0; i < unitList.length; i++) {
      const unit = unitList[i];
      if (!unit) continue;
      const corner = tuningController.getCornerTuning(unit.label);
      // Wheels always roll strictly straight upright around their horizontal axle (zero camber bending/tilt).
      const camberGroundLift = 0;
      const cornerRadiusDelta = tuningController.getWheelRadiusCornerDelta(unit.label);
      const cornerRadiusDiff = cornerRadiusDelta - wheelAvgDelta;
      const restOffset = unit.restBottomOffset ?? 0;
      const terrainDeltaY = shockOffsets[i] || 0;
      const cornerChassisY =
        effBounceY +
        idleVibration -
        unit.basePos.z * Math.sin(effPitch) +
        unit.basePos.x * Math.sin(chassisRoll);
      const rawBoneShock =
        computeWheelGroundShock({
          terrainDeltaY,
          chassisBounceY: effBounceY,
          idleVibration,
          chassisPitch: effPitch,
          chassisRoll,
          wheelX: unit.basePos.x,
          wheelZ: unit.basePos.z,
          maxTravel: Math.max(0.34, corner.travelM * 1.5),
        }) +
        camberGroundLift +
        cornerRadiusDiff +
        restOffset;
      const isGrounded = wheelGrounded ? wheelGrounded[i] !== false : true;
      const maxDroop = Math.min(0.24, Math.max(0.10, corner.travelM * 1.05));
      // When grounded, never let travel clamping push a bone-rigged tire below the contact surface;
      // when airborne, let the tire droop naturally without stretching down toward distant ground.
      const minContactBoneShock =
        terrainDeltaY - cornerChassisY + camberGroundLift + cornerRadiusDiff + restOffset;
      const shock = isGrounded
        ? Math.max(rawBoneShock, minContactBoneShock)
        : Math.max(-maxDroop, Math.min(maxDroop, rawBoneShock));
      liveShockOffsets[i] = shock - rideOffset;

      const isFront = unit.label === 'fl' || unit.label === 'fr';
      const spinAngle = isFront ? wheelRollAngle : (rearWheelRollAngle ?? wheelRollAngle);
      const sideSign = unit.basePos.x >= 0 ? 1 : -1;
      const lateralShift = sideSign * corner.offsetM;

      if (unit.isBoneRig && unit.baseSteerQuat && unit.baseSpinQuat && unit.baseLocalPos) {
        unit.steerPivot.position.copy(unit.baseLocalPos);
        if (unit.localUpPerMeter && Math.abs(shock) > 0.0001) {
          unit.steerPivot.position.addScaledVector(unit.localUpPerMeter, shock);
        }
        if (unit.localRightPerMeter && Math.abs(lateralShift) > 0.0001) {
          unit.steerPivot.position.addScaledVector(unit.localRightPerMeter, lateralShift);
        }

        unit.steerPivot.quaternion.copy(unit.baseSteerQuat);
        if (isFront) {
          _qDelta.setFromAxisAngle(unit.localUpAxis ?? _axisY, -steerRad);
          unit.steerPivot.quaternion.multiply(_qDelta);
        }

        if (unit.localSpinAxis) {
          _qDelta.setFromAxisAngle(unit.localSpinAxis, spinAngle);
        } else {
          const rollDir = unit.isRightSide ? -1 : 1;
          _qDelta.setFromAxisAngle(_axisX, spinAngle * rollDir);
        }
        unit.spinPivot.quaternion.copy(unit.baseSpinQuat).multiply(_qDelta);

        if (unit.extraSpinTargets) {
          for (let d = 0; d < unit.extraSpinTargets.length; d++) {
            const disc = unit.extraSpinTargets[d];
            _qDelta.setFromAxisAngle(disc.localSpinAxis, spinAngle);
            disc.obj.quaternion.copy(disc.baseQuat).multiply(_qDelta);
          }
        }
      } else {
        // Non-bone wheels are parented directly to `root` (NOT `chassisGroup`), so they must NOT
        // subtract chassis pitch/roll/bounce — only follow terrain, wheel radius, and rest offset.
        const clampedTerrainDelta = isGrounded
          ? terrainDeltaY
          : Math.max(-maxDroop, Math.min(maxDroop, terrainDeltaY));
        const effScaleY = Math.max(0.5, Math.abs(unit.spinPivot.scale.y || 1));
        const effScaleZ = Math.max(0.5, Math.abs(unit.spinPivot.scale.z || 1));
        const effR = unit.radius * Math.max(effScaleY, effScaleZ);
        const minRequiredAxleY = clampedTerrainDelta + effR;
        unit.steerPivot.position.x = unit.basePos.x + lateralShift;
        unit.steerPivot.position.y = Math.max(
          unit.basePos.y + clampedTerrainDelta + cornerRadiusDelta + restOffset,
          minRequiredAxleY,
        );
        unit.steerPivot.rotation.set(0, isFront ? -steerRad : 0, 0, 'YXZ');
        unit.spinPivot.rotation.x = -spinAngle;
      }
    }

    tuningController.updateStruts(liveShockOffsets);
  };

  const mixer = new THREE.AnimationMixer(model);

  // Auto-discover native GLB open/close animation clips (e.g. Polestar 4 door_open / door_close / trunk_open / trunk_close)
  const findClip = (pat: RegExp) => gltf.animations.find((a) => pat.test(a.name)) ?? null;
  const doorOpenClip = findClip(/^(door_open|doors_open_all|open_doors?)$/i);
  const doorCloseClip = findClip(/^(door_close|doors_close_all|close_doors?)$/i);
  const doorLeftOpenClip = findClip(/^(door_left_open|door_fl_open|open_door_left)$/i);
  const doorLeftCloseClip = findClip(/^(door_left_close|door_fl_close|close_door_left)$/i);
  const doorRightOpenClip = findClip(/^(door_right_open|door_fr_open|open_door_right)$/i);
  const doorRightCloseClip = findClip(/^(door_right_close|door_fr_close|close_door_right)$/i);
  const trunkOpenClip = findClip(/^(trunk_open|boot_open|tailgate_open)$/i);
  const trunkCloseClip = findClip(/^(trunk_close|boot_close|tailgate_close)$/i);
  const hoodOpenClip = findClip(/^(hood_open|bonnet_open)$/i);
  const hoodCloseClip = findClip(/^(hood_close|bonnet_close)$/i);
  const fuelOpenClip = findClip(/^(fuel_open|fuel_cap_open|fuelcap_open|charge_open)$/i);
  const fuelCloseClip = findClip(/^(fuel_close|fuel_cap_close|fuelcap_close|charge_close)$/i);

  const playOneShot = (
    openClip: THREE.AnimationClip | null,
    closeClip: THREE.AnimationClip | null,
    open: boolean,
  ): boolean => {
    const targetClip = open ? openClip : closeClip;
    if (!targetClip) return false;
    const otherClip = open ? closeClip : openClip;
    if (otherClip) mixer.clipAction(otherClip).stop();
    const action = mixer.clipAction(targetClip);
    action.reset();
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    return true;
  };
  const usesNativeDoorClips = Boolean(doorOpenClip && doorCloseClip);
  const usesNativeLeftDoorClips = Boolean(doorLeftOpenClip && doorLeftCloseClip);
  const usesNativeRightDoorClips = Boolean(doorRightOpenClip && doorRightCloseClip);
  const usesNativeTrunkClips = Boolean(trunkOpenClip && trunkCloseClip);
  const usesNativeHoodClips = Boolean(hoodOpenClip && hoodCloseClip);
  const usesNativeFuelClips = Boolean(fuelOpenClip && fuelCloseClip);

  // Also support single-direction native open clips (e.g. Dodge Hellcat 2015 / BMW M2 Competition Door_Left_Open / Door_Right_Open / Hood_Open / Trunk_Open)
  // played forward/reverse via timeScale, mapped strictly by physical door side in root local space!
  const doorLeftUnitX = extraDoors.find((d) => /(doorL|DOOR_L|door_fl)/i.test(d.bone.name))?.sideHint ?? -1;
  const doorsAreSwappedInRoot = doorLeftUnitX > 0;
  const playReversibleClip = (clip: THREE.AnimationClip | null, open: boolean): boolean => {
    if (!clip) return false;
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.enabled = true;
    action.paused = false;
    action.timeScale = open ? 1.15 : -1.25;
    if (open && action.time >= clip.duration - 0.01) action.time = 0;
    if (!open && action.time <= 0.01) action.time = clip.duration;
    action.play();
    return true;
  };
  const singleDoorLeftClip = !usesNativeLeftDoorClips
    ? doorsAreSwappedInRoot
      ? doorRightOpenClip
      : doorLeftOpenClip
    : null;
  const singleDoorRightClip = !usesNativeRightDoorClips
    ? doorsAreSwappedInRoot
      ? doorLeftOpenClip
      : doorRightOpenClip
    : null;
  const singleHoodClip = !usesNativeHoodClips ? hoodOpenClip : null;
  const singleTrunkClip = !usesNativeTrunkClips ? trunkOpenClip : null;

  let wingTarget = 0;
  let wingCurrent = 0;
  let roofTarget = 0;
  let roofCurrent = 0;
  let fuelCapTarget = 0;
  let fuelCapCurrent = 0;
  const _fuelOriginW = new THREE.Vector3();
  const _fuelOutW = new THREE.Vector3();
  const _fuelLeftW = new THREE.Vector3();
  const _fuelRightW = new THREE.Vector3();

  return {
    spec,
    capabilities: detectedCaps,
    root,
    chassisGroup,
    wheels,
    wheelRadius: effectiveRadius,
    wheelbase,
    trackWidth,
    headlightLeft,
    headlightRight,
    headlightTargetL,
    headlightTargetR,
    setLights,
    setExhaustFx,
    setRenderOptions,
    setDoorsOpen: (open: boolean) => {
      const next = open ? 1 : 0;
      doorLeftTarget = next;
      doorRightTarget = next;
      doorRearLeftTarget = next;
      doorRearRightTarget = next;
      if (usesNativeDoorClips) {
        playOneShot(doorOpenClip, doorCloseClip, open);
      } else {
        if (singleDoorLeftClip) playReversibleClip(singleDoorLeftClip, open);
        if (singleDoorRightClip) playReversibleClip(singleDoorRightClip, open);
      }
    },
    setDoorOpen: (side: 'left' | 'right', open: boolean) => {
      // Strictly open ONLY the front door on the human's physical side — NEVER open all doors at once
      if (side === 'left') {
        doorLeftTarget = open ? 1 : 0;
        if (usesNativeLeftDoorClips) {
          playOneShot(doorLeftOpenClip, doorLeftCloseClip, open);
        } else if (singleDoorLeftClip) {
          playReversibleClip(singleDoorLeftClip, open);
        }
      } else {
        doorRightTarget = open ? 1 : 0;
        if (usesNativeRightDoorClips) {
          playOneShot(doorRightOpenClip, doorRightCloseClip, open);
        } else if (singleDoorRightClip) {
          playReversibleClip(singleDoorRightClip, open);
        }
      }
    },
    setHoodOpen: (open: boolean) => {
      hoodTarget = open ? 1 : 0;
      if (usesNativeHoodClips) {
        playOneShot(hoodOpenClip, hoodCloseClip, open);
      } else if (singleHoodClip) {
        playReversibleClip(singleHoodClip, open);
      }
    },
    setBootOpen: (open: boolean) => {
      bootTarget = open ? 1 : 0;
      if (usesNativeTrunkClips) {
        playOneShot(trunkOpenClip, trunkCloseClip, open);
      } else if (singleTrunkClip) {
        playReversibleClip(singleTrunkClip, open);
      }
    },
    setAeroWingDeployed: (deployed: boolean) => {
      wingTarget = deployed ? 1 : 0;
    },
    setRoofOpen: (open: boolean) => {
      roofTarget = open ? 1 : 0;
    },
    setFuelCapOpen: (open: boolean) => {
      const next = open ? 1 : 0;
      if (next !== fuelCapTarget && usesNativeFuelClips) {
        playOneShot(fuelOpenClip, fuelCloseClip, open);
      }
      fuelCapTarget = next;
    },
    getFuelPortWorld: (
      outPos: THREE.Vector3,
      outNormal?: THREE.Vector3,
      towardWorld?: THREE.Vector3,
    ): boolean => {
      if (!fuelPortTarget) return false;
      root.updateMatrixWorld(true);
      let chosenSide: 'left' | 'right' = activeFuelSide;
      if (towardWorld && fuelPortTargetRight) {
        fuelPortTarget.getWorldPosition(_fuelLeftW);
        fuelPortTargetRight.getWorldPosition(_fuelRightW);
        chosenSide =
          _fuelRightW.distanceToSquared(towardWorld) < _fuelLeftW.distanceToSquared(towardWorld)
            ? 'right'
            : 'left';
        activeFuelSide = chosenSide;
      }
      const targetNode =
        chosenSide === 'right' && fuelPortTargetRight ? fuelPortTargetRight : fuelPortTarget;
      targetNode.getWorldPosition(outPos);
      if (outNormal) {
        const outSign = chosenSide === 'right' ? 1 : -1;
        _fuelOriginW.set(0, 0, 0).applyMatrix4(chassisGroup.matrixWorld);
        _fuelOutW.set(outSign, 0, 0).applyMatrix4(chassisGroup.matrixWorld);
        outNormal.copy(_fuelOutW).sub(_fuelOriginW).normalize();
      }
      return true;
    },
    setDamageVisual: (damage01: number) => {
      const d = Math.min(1, Math.max(0, damage01));
      if (d <= 0.001) {
        resetDeformation();
      }
      if (hoodBone && hoodBaseQuat) {
        _qDelta.setFromAxisAngle(hoodLocalAxis, d * hoodAngleSign * (d >= 0.99 ? 0.24 : 0.08));
        hoodBone.quaternion.copy(hoodBaseQuat).multiply(_qDelta);
      }
      // Never darken or mutate the user's chosen permanent exterior paint color on collisions or city driving.
      lastCharFactor = 1;
      tuningController.applyFinish(
        lastAppliedUpgrade?.exteriorFinish ?? 'Original',
        1,
        lastAppliedUpgrade?.exteriorPaintHex ?? '',
        0,
      );
      syncFuelDoorPaint();
    },
    setDirtLevel: (_dirt01: number) => {
      // Keep the user's chosen permanent exterior paint color 100% locked across all cities.
      tuningController.applyFinish(
        lastAppliedUpgrade?.exteriorFinish ?? 'Original',
        1,
        lastAppliedUpgrade?.exteriorPaintHex ?? '',
        0,
      );
      syncFuelDoorPaint();
    },
    applyImpactDeformation,
    resetDeformation,
    applyTuningVisuals: (upgrade: VehicleUpgradeConfig) => {
      lastAppliedUpgrade = upgrade;
      tuningController.applyUpgrade(upgrade);
      syncFuelDoorPaint();
    },
    applyDynamics,
    setDriverVisible: (visible: boolean) => {
      driverMount?.setVisible(visible);
    },
    setPassengerVisible: (visible: boolean) => {
      passengerVisible = visible;
      if (visible) {
        ensurePassengerLoaded();
      }
      passengerGroup.visible = visible && Boolean(passengerHandle);
      if (passengerHandle) {
        passengerHandle.root.visible = visible;
      }
    },
    isRhd: driverSeatSpec?.isRhd ?? false,
    getBodyBoundsLocal: () =>
      driverBoxMin && driverBoxMax
        ? { min: driverBoxMin.clone(), max: driverBoxMax.clone() }
        : null,
    getInteractionPointsLocal: () => {
      const sLoc = VEHICLE_WORLD_SCALE;
      const halfW = Math.max(0.95 * sLoc, trackWidth * 0.62);
      const minZ = driverBoxMin ? driverBoxMin.z : -2.2 * sLoc;
      const maxZ = driverBoxMax ? driverBoxMax.z : 2.2 * sLoc;
      const doorZ = driverSeatSpec ? driverSeatSpec.hipPos.z + 0.28 * sLoc : 0.28;
      const isRhd = driverSeatSpec?.isRhd ?? false;
      const driverSideX = (isRhd ? 1 : -1) * (halfW + 0.96);
      const passSideX = -driverSideX;
      return {
        driverDoor: new THREE.Vector3(driverSideX, 0, doorZ),
        passengerDoor: new THREE.Vector3(passSideX, 0, doorZ),
        hood: new THREE.Vector3(0, 0, minZ - 0.45),
        trunk: new THREE.Vector3(0, 0, maxZ + 0.45),
      };
    },
    getSeatEyeLocal: (seat: 'driver' | 'passenger') => {
      const sLoc = VEHICLE_WORLD_SCALE;
      if (!driverSeatSpec) {
        const sx = (seat === 'driver' ? -0.36 : 0.36) * sLoc;
        return {
          eye: new THREE.Vector3(sx, 1.24, 0.12),
          lookAt: new THREE.Vector3(sx * 0.65, 1.08, -14),
        };
      }
      const seatX = seat === 'driver' ? driverSeatSpec.hipPos.x : -driverSeatSpec.hipPos.x;
      const eyeY = driverSeatSpec.hipPos.y + 0.63 * driverSeatSpec.avatarScale;
      const eyeZ = driverSeatSpec.hipPos.z + 0.05 * sLoc;
      return {
        eye: new THREE.Vector3(seatX, eyeY, eyeZ),
        lookAt: new THREE.Vector3(seatX * 0.72, eyeY - 0.18, eyeZ - 14),
      };
    },
    getDoorHandleWorld: (side: 'left' | 'right', out?: THREE.Vector3) => {
      const sLoc = VEHICLE_WORLD_SCALE;
      const halfW = Math.max(0.92 * sLoc, trackWidth * 0.62);
      const doorZ = driverSeatSpec ? driverSeatSpec.hipPos.z + 0.12 * sLoc : 0.12;
      const openFrac = side === 'left' ? doorLeftCurrent : doorRightCurrent;
      const local = computeDoorHandleLocalPoint({
        side,
        halfWidth: halfW,
        hipZLocal: doorZ,
        openFrac,
        handleHeightY: 1.0,
      });
      root.updateMatrixWorld(true);
      const target = out ?? new THREE.Vector3();
      return target.set(local.x, local.y, local.z).applyMatrix4(root.matrixWorld);
    },
    getDoorOpenFrac: (side: 'left' | 'right') =>
      side === 'left' ? doorLeftCurrent : doorRightCurrent,
    getAudioAnchorsWorld: (outExhaust, outEngine, outCenter, outExhaustDir) => {
      root.updateMatrixWorld(true);
      const tips = exhaustRig.exhaustTips;
      if (tips.length > 0) {
        let sx = 0;
        let sy = 0;
        let sz = 0;
        for (let i = 0; i < tips.length; i++) {
          sx += tips[i].x;
          sy += tips[i].y;
          sz += tips[i].zRim;
        }
        const invN = 1 / tips.length;
        outExhaust.set(sx * invN, sy * invN, sz * invN + latestExhaustExtZ);
      } else {
        outExhaust.set(0, 0.36 * s, chassisRearZ + latestExhaustExtZ);
      }
      outExhaust.applyMatrix4(chassisGroup.matrixWorld);

      const engineZ = Number.isFinite(exhaustRig.chassisMinZ)
        ? Math.min(frontZ, exhaustRig.chassisMinZ + 0.58 * s)
        : frontZ;
      outEngine.set(0, 0.72 * s, engineZ).applyMatrix4(chassisGroup.matrixWorld);
      outCenter.set(0, 0.65 * s, (frontZ + rearZ) * 0.5).applyMatrix4(root.matrixWorld);
      outExhaustDir
        .set(0, 0, 1)
        .transformDirection(root.matrixWorld)
        .normalize();
    },
    updateAnimation: (dt: number) => {
      mixer.update(dt);
      const safeDt = Math.min(Math.max(dt, 0), 0.05);
      tuningController.updateBodyKitAnimation(safeDt);
      if (driverMount && !driverUpdatedByDynamics) {
        driverElapsed += safeDt;
        driverDynState.elapsed = driverElapsed;
        driverDynState.dt = safeDt;
        driverMount.update(driverDynState);
      }
      driverUpdatedByDynamics = false;
      const alpha = 1 - Math.exp(-8.5 * Math.min(dt, 0.05));
      doorLeftCurrent += (doorLeftTarget - doorLeftCurrent) * alpha;
      doorRightCurrent += (doorRightTarget - doorRightCurrent) * alpha;
      doorRearLeftCurrent += (doorRearLeftTarget - doorRearLeftCurrent) * alpha;
      doorRearRightCurrent += (doorRearRightTarget - doorRearRightCurrent) * alpha;
      hoodCurrent += (hoodTarget - hoodCurrent) * alpha;
      bootCurrent += (bootTarget - bootCurrent) * alpha;
      wingCurrent += (wingTarget - wingCurrent) * alpha;
      roofCurrent += (roofTarget - roofCurrent) * alpha;
      fuelCapCurrent += (fuelCapTarget - fuelCapCurrent) * alpha;

      // Only skip procedural single-door swings when the vehicle has dedicated per-side native clips
      if (!usesNativeLeftDoorClips && doorLeftBone && doorLeftBaseQuat) {
        _qDelta.setFromAxisAngle(_axisY, -doorLeftCurrent * 1.02);
        doorLeftBone.quaternion.copy(doorLeftBaseQuat).multiply(_qDelta);
      }
      if (!usesNativeRightDoorClips && doorRightBone && doorRightBaseQuat) {
        _qDelta.setFromAxisAngle(_axisY, doorRightCurrent * 1.02);
        doorRightBone.quaternion.copy(doorRightBaseQuat).multiply(_qDelta);
      }
      for (let i = 0; i < extraDoors.length; i++) {
        const ed = extraDoors[i];
        const isLeft = ed.sideHint < 0;
        if (isLeft && (usesNativeLeftDoorClips || singleDoorLeftClip) && ed.isFront) continue;
        if (!isLeft && (usesNativeRightDoorClips || singleDoorRightClip) && ed.isFront) continue;
        // Single-door exit/entry swings ONLY the front door; rear doors follow setDoorsOpen (all-doors button)
        const cur = isLeft
          ? ed.isFront
            ? doorLeftCurrent
            : doorRearLeftCurrent
          : ed.isFront
            ? doorRightCurrent
            : doorRearRightCurrent;
        _qDelta.setFromAxisAngle(ed.localAxis, cur * ed.angleRad);
        ed.bone.quaternion.copy(ed.baseQuat).multiply(_qDelta);
      }
      if (!usesNativeHoodClips && !singleHoodClip && hoodBone && hoodBaseQuat) {
        _qDelta.setFromAxisAngle(hoodLocalAxis, hoodAngleSign * hoodCurrent * 0.78);
        hoodBone.quaternion.copy(hoodBaseQuat).multiply(_qDelta);
      }
      if (!usesNativeTrunkClips && !singleTrunkClip && trunkBone && trunkBaseQuat) {
        _qDelta.setFromAxisAngle(_axisX, bootCurrent * 0.88);
        trunkBone.quaternion.copy(trunkBaseQuat).multiply(_qDelta);
      }
      if (wingBone && wingBasePos && wingBaseQuat) {
        wingBone.position.y = wingBasePos.y + wingCurrent * 0.14;
        _qDelta.setFromAxisAngle(_axisX, -wingCurrent * 0.22);
        wingBone.quaternion.copy(wingBaseQuat).multiply(_qDelta);
      }
      if (roofBone && roofBaseScale) {
        const s = 1 - roofCurrent * 0.999;
        roofBone.scale.set(roofBaseScale.x, roofBaseScale.y * Math.max(0.001, s), roofBaseScale.z);
        roofBone.visible = roofCurrent < 0.96;
      }
      const leftFlap = activeFuelSide === 'left' ? fuelCapCurrent : 0;
      const rightFlap = activeFuelSide === 'right' ? fuelCapCurrent : 0;
      if (fuelDoorHinge) {
        fuelDoorHinge.rotation.y = -leftFlap * 1.18;
      } else if (!usesNativeFuelClips && nativeFuelDoorNode && nativeFuelBaseQuat) {
        _qDelta.setFromAxisAngle(_axisY, -leftFlap * 1.15);
        nativeFuelDoorNode.quaternion.copy(nativeFuelBaseQuat).multiply(_qDelta);
      }
      if (fuelDoorHingeRight) {
        fuelDoorHingeRight.rotation.y = rightFlap * 1.18;
      }
    },
    dispose: () => {
      vehicleDisposed = true;
      driverMount?.dispose();
      if (passengerHandle) {
        passengerGroup.remove(passengerHandle.root);
        passengerHandle.dispose();
        passengerHandle = null;
      }
      if (bmwDashTex) {
        bmwDashTex.dispose();
        bmwDashTex = null;
      }
      if (bmwDashGroup) {
        bmwDashGroup.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.geometry?.dispose();
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) m?.dispose();
          }
        });
        bmwDashGroup = null;
      }
      if (srtDashTex) {
        srtDashTex.dispose();
        srtDashTex = null;
      }
      if (srtDashGroup) {
        srtDashGroup.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.geometry?.dispose();
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) m?.dispose();
          }
        });
        srtDashGroup = null;
      }
      for (const fg of fuelAssemblyGeos) {
        fg.dispose();
      }
      for (const fm of fuelAssemblyMats) {
        fm.dispose();
      }
      mixer.stopAllAction();
      tuningController.dispose();
      aoGeo.dispose();
      aoMat.dispose();
      aoTex.dispose();
      exhaustRig.dispose();
      for (const g of clonedDeformGeos) {
        try {
          g.dispose();
        } catch {
          // Ignore
        }
      }
      clonedDeformGeos.length = 0;
      deformEntries = null;
      disposeObjectTree(root);
      releaseVehicleGltfUse(spec.modelUrl, Boolean(options?.isMobile));
    },
  };
}
