import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  DEFAULT_TRAVEL_M,
  type EngineSwapId,
  type GarageVehicleSpec,
  type TyreCompound,
  type VehicleUpgradeConfig,
} from './garageVehicles';
import { fetchGlbWithProgress, getCachedGlb } from './glbCache';
import { renderVinylAtlasCanvas } from './vinylDecalLibrary';
import {
  buildCustom3DWheelGroup,
  getCompoundTireTextures,
  getSharedOffroadLugGeometry,
  getWheelSpecById,
  type Custom3DWheelHandle,
} from './wheelCatalog';
import { inspectModelCapabilities, type VehicleCapabilities } from './vehicleCapabilities';
import { computeWheelGroundShock } from './vehicleStability';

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
  if (points.length < 12) return [];
  const buckets = new Map<number, Array<{ x: number; y: number; z: number }>>();
  let minBin = Infinity;
  let maxBin = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const b = Math.round(p.x / binSize);
    if (b < minBin) minBin = b;
    if (b > maxBin) maxBin = b;
    let arr = buckets.get(b);
    if (!arr) {
      arr = [];
      buckets.set(b, arr);
    }
    arr.push(p);
  }

  const tips: ExhaustPipeTip[] = [];
  let b = minBin;
  while (b <= maxBin) {
    if (!buckets.has(b)) {
      b++;
      continue;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let count = 0;

    // Merge contiguous occupied bins (allow max 1 empty sub-bin due to vertex tessellation)
    while (b <= maxBin) {
      const arr = buckets.get(b);
      if (arr) {
        for (let i = 0; i < arr.length; i++) {
          const p = arr[i];
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
          if (p.z < minZ) minZ = p.z;
          if (p.z > maxZ) maxZ = p.z;
          count++;
        }
        b++;
      } else if (buckets.has(b + 1) && maxX - minX < 0.16) {
        b++;
      } else {
        break;
      }
    }

    const w = maxX - minX;
    const h = maxY - minY;
    const depth = maxZ - minZ;
    const aspect = h / Math.max(0.01, w);
    if (
      count >= 12 &&
      w >= 0.055 &&
      w <= 0.24 &&
      h >= 0.045 &&
      h <= 0.24 &&
      depth >= 0.025 &&
      aspect >= 0.42 &&
      aspect <= 2.2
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
}

export const VEHICLE_WORLD_SCALE = 1.24;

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
  ) => void;
  setRenderOptions: (opts: {
    ambientOcclusion: boolean;
    showFineDetails: boolean;
    showHeadlightBeams: boolean;
    allowVfx: boolean;
  }) => void;
  setDoorsOpen: (open: boolean) => void;
  setHoodOpen: (open: boolean) => void;
  setBootOpen: (open: boolean) => void;
  setDamageVisual: (damage01: number) => void;
  applyTuningVisuals: (upgrade: VehicleUpgradeConfig) => void;
  applyDynamics: (input: ChassisDynamicsInput) => void;
  updateAnimation: (dt: number) => void;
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
  return loader;
}

export const BMW_M2_CS_REMOTE_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/2026_bmw_m2_cs.glb';
export const BMW_M2_CS_LOCAL_URL = '/models/vehicles/bmw_m2_cs.glb';
export const HONDA_CIVIC_TYPE_R_REMOTE_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/honda_civic_type_r_animated.glb';
export const HONDA_CIVIC_TYPE_R_LOCAL_URL = '/models/vehicles/honda_civic_type_r.glb';

export function loadVehicleGltfCached(url: string): Promise<GLTF> {
  const existing = cachedGltfPromises.get(url);
  if (existing) return existing;
  const loader = getLoader();

  const isBmwM2 = url.includes('bmw_m2_cs');
  const isHondaTypeR = url.includes('honda_civic_type_r');
  const fallbackUrl = isBmwM2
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

export function evictVehicleGltfCache(url: string): void {
  cachedGltfPromises.delete(url);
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
  if (
    !std.transparent &&
    'clearcoat' in std &&
    typeof std.clearcoat === 'number'
  ) {
    const matN = (mat.name || '').toLowerCase();
    const isBodyPaint =
      matN.includes('paint') ||
      matN.includes('body') ||
      matN.includes('carpaint') ||
      matN.includes('exterior') ||
      std.clearcoat > 0.1;
    if (isBodyPaint) {
      std.clearcoat = Math.max(std.clearcoat || 0, 0.85);
      std.clearcoatRoughness = Math.min(std.clearcoatRoughness ?? 0.12, 0.14);
    } else if (isMobile) {
      std.clearcoat = 0;
    }
  }
  if (isMobile && 'sheen' in std && typeof std.sheen === 'number') {
    std.sheen = 0;
  }
  if ('envMapIntensity' in std && typeof std.envMapIntensity === 'number') {
    std.envMapIntensity = std.transparent
      ? Math.max(std.envMapIntensity || 1.1, 1.25)
      : Math.max(Math.min(std.envMapIntensity || 1.2, 1.55), 1.35);
  }
  const texAniso = isMobile ? 1 : Math.min(maxAnisotropy, 4);
  const maxTexDim = isMobile ? 512 : 1024;
  const texList = [std.map, std.emissiveMap, std.normalMap, std.roughnessMap];
  for (let i = 0; i < texList.length; i++) {
    const tex = texList[i];
    if (tex) {
      tex.anisotropy = texAniso;
      downscaleVehicleTextureIfOversized(tex, maxTexDim);
    }
  }
}

function isExteriorShadowMesh(mesh: THREE.Mesh): boolean {
  const name = (mesh.name || '').toLowerCase();
  if (
    /int_|interior|steering|seat|cockpit|pedal|glass|window|light_glass|emiss_g|badge|trigger_/.test(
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
  cloned.updateMatrixWorld(true);
  const updatedSkeletons = new Set<THREE.Skeleton>();
  const clonedMats = new Map<THREE.Material, THREE.Material>();
  cloned.traverse((node) => {
    // Hide invisible helper/trigger bones or planes if any
    if (node.name && /^trigger_/i.test(node.name)) {
      node.visible = false;
    }
    const skinned = node as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton && !updatedSkeletons.has(skinned.skeleton)) {
      updatedSkeletons.add(skinned.skeleton);
      skinned.skeleton.update();
    }
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const isExtCaster = !isSoftwareGl && isExteriorShadowMesh(mesh);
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

  // Collect all wheel/tire meshes while explicitly excluding brake calipers & discs
  const wheelMeshes: Array<{ mesh: THREE.Mesh; center: THREE.Vector3; box: THREE.Box3 }> = [];
  model.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    if (hasAncestorNamed(m, /^brake_|caliper|calliper|disc|rotor/i, 3)) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const hasNonWheelMat = mats.every((mat) =>
      /caliper|calliper|disc|rotor|ext_disc/i.test(mat?.name || ''),
    );
    if (hasNonWheelMat) return;
    const hasWheelMat =
      mats.some((mat) => /wheel1a|tire|tyre|wheel|rubber|rim|opona/i.test(mat?.name || '')) ||
      hasAncestorNamed(m, /^(wheel_.*_spin|rim_|tire_|vol_te37)/i, 3);
    if (hasWheelMat) {
      const box = new THREE.Box3().setFromObject(m);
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

  const bmwFlCheck = findNodeMatching(model, bmwBoneDefs[0].wheelPattern);
  const hondaFlCheck = !bmwFlCheck
    ? findNodeMatching(model, hondaWheelDefs[0].spinPattern)
    : null;

  if (bmwFlCheck) {
    usesBoneRig = true;
    const worldPos = new THREE.Vector3();
    for (const def of bmwBoneDefs) {
      const steerBone = findNodeMatching(model, def.caliperPattern);
      const spinBone = findNodeMatching(model, def.wheelPattern);
      if (!steerBone || !spinBone) continue;

      steerBone.getWorldPosition(worldPos);
      const matchedBox = matchWheelBox(worldPos, def.meshPattern);
      let radius = Math.max(0.28, worldPos.y);
      let bottomY = 0;
      if (matchedBox && !matchedBox.isEmpty()) {
        radius = Math.max(0.28, (matchedBox.max.y - matchedBox.min.y) * 0.5);
        bottomY = matchedBox.min.y;
      }
      minWheelRadius = Math.min(minWheelRadius, radius);
      globalWheelBottomY = Math.min(globalWheelBottomY, bottomY);

      const frames = computeCornerLocalFrames(steerBone, spinBone);
      wheels[def.label] = {
        label: def.label,
        steerPivot: steerBone,
        spinPivot: spinBone,
        basePos: worldPos.clone(),
        radius,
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
      spinPivot.getWorldPosition(worldPos);
      const matchedBox = matchWheelBox(worldPos, def.meshPattern);
      let radius = Math.max(0.26, worldPos.y);
      let bottomY = 0;
      if (matchedBox && !matchedBox.isEmpty()) {
        radius = Math.max(0.26, (matchedBox.max.y - matchedBox.min.y) * 0.5);
        bottomY = matchedBox.min.y;
      }
      minWheelRadius = Math.min(minWheelRadius, radius);
      globalWheelBottomY = Math.min(globalWheelBottomY, bottomY);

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
  } else {
    // Non-skeletal rigid-node wheel fallback
    const nodeWheelDefs: Array<{
      label: 'fl' | 'fr' | 'rl' | 'rr';
      wheelPattern: RegExp;
      caliperPattern: RegExp;
    }> = [
      {
        label: 'fl',
        wheelPattern: /^(wheel_front_left|wheel_fl|fl_wheel)$/i,
        caliperPattern: /brake_caliper_front_left/i,
      },
      {
        label: 'fr',
        wheelPattern: /^(wheel_front_right|wheel_fr|fr_wheel)$/i,
        caliperPattern: /brake_caliper_front_right/i,
      },
      {
        label: 'rl',
        wheelPattern: /^(wheel_rear_left|wheel_rl|rl_wheel)$/i,
        caliperPattern: /brake_caliper_rear_left/i,
      },
      {
        label: 'rr',
        wheelPattern: /^(wheel_rear_right|wheel_rr|rr_wheel)$/i,
        caliperPattern: /brake_caliper_rear_right/i,
      },
    ];

    for (const def of nodeWheelDefs) {
      const wheelObj = findNodeMatching(model, def.wheelPattern);
      if (!wheelObj) continue;
      const caliperObj = findNodeMatching(model, def.caliperPattern);

      const wBox = new THREE.Box3().setFromObject(wheelObj);
      const wCenter = wBox.getCenter(new THREE.Vector3());
      const radius = Math.max(0.24, (wBox.max.y - wBox.min.y) * 0.5);
      minWheelRadius = Math.min(minWheelRadius, radius);
      globalWheelBottomY = Math.min(globalWheelBottomY, wBox.min.y);

      const steerPivot = new THREE.Group();
      steerPivot.name = `WheelSteerPivot_${def.label}`;
      steerPivot.position.copy(wCenter);

      const spinPivot = new THREE.Group();
      spinPivot.name = `WheelSpinPivot_${def.label}`;
      steerPivot.add(spinPivot);

      root.add(steerPivot);
      root.updateMatrixWorld(true);

      spinPivot.attach(wheelObj);
      if (caliperObj) {
        steerPivot.attach(caliperObj);
      }

      wheels[def.label] = {
        label: def.label,
        steerPivot,
        spinPivot,
        basePos: wCenter.clone(),
        radius,
        shockOffset: 0,
        shockVel: 0,
        isBoneRig: false,
      };
    }
  }

  root.updateMatrixWorld(true);
  const steeringWheelBone = findNodeMatching(
    model,
    /^(Animate_Steering_Wheel|SteeringWheel_Spin)/i,
  );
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
    const doorDefs: Array<{ pat: RegExp; openAngle: number }> = [
      { pat: /^Door_FrontLeft$/i, openAngle: -1.05 },
      { pat: /^Door_RearLeft$/i, openAngle: -0.96 },
      { pat: /^Door_FrontRight$/i, openAngle: 1.05 },
      { pat: /^Door_RearRight$/i, openAngle: 0.96 },
    ];
    for (const dd of doorDefs) {
      const doorObj = findNodeMatching(model, dd.pat);
      if (!doorObj) continue;
      const dInv = doorObj.matrixWorld.clone().invert();
      const dO = new THREE.Vector3(0, 0, 0).applyMatrix4(dInv);
      const dU = new THREE.Vector3(0, 1, 0).applyMatrix4(dInv);
      const localAxis = dU.sub(dO).normalize();
      extraDoors.push({
        bone: doorObj,
        baseQuat: doorObj.quaternion.clone(),
        localAxis: localAxis.lengthSq() > 0.01 ? localAxis : new THREE.Vector3(0, 1, 0),
        angleRad: dd.openAngle,
      });
    }
  }

  let hoodBone = findNodeMatching(model, /^Animate_Hood_1_/i);
  let hoodBaseQuat: THREE.Quaternion | null = hoodBone?.quaternion.clone() ?? null;
  const hoodLocalAxis = new THREE.Vector3(1, 0, 0);
  let hoodAngleSign = -1;

  if (!hoodBone) {
    const bonnetNode = findNodeMatching(model, /^bonnet/i);
    if (bonnetNode && bonnetNode.parent) {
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

  const trunkBone = findNodeMatching(model, /^Animate_Trunk_Hinge_1/i);
  const trunkBaseQuat = trunkBone?.quaternion.clone() ?? null;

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
  const frontLightUniform = { value: new THREE.Color(0x000000) };
  const rearLightUniform = { value: new THREE.Color(0x000000) };
  const leftTurnUniform = { value: 0 };
  const rightTurnUniform = { value: 0 };

  const frontLightMats: THREE.MeshStandardMaterial[] = [];
  const trunkRearMats: THREE.MeshStandardMaterial[] = [];
  const brakeLightMats: THREE.MeshStandardMaterial[] = [];
  const tailGlassMats: THREE.MeshStandardMaterial[] = [];
  const leftTurnMats: THREE.MeshStandardMaterial[] = [];
  const rightTurnMats: THREE.MeshStandardMaterial[] = [];

  const hondaHeadNodes: THREE.Object3D[] = [];
  const hondaHeadMats: THREE.MeshStandardMaterial[] = [];
  const hondaBrakeNodes: THREE.Object3D[] = [];
  const hondaBrakeMats: THREE.MeshStandardMaterial[] = [];
  const hondaReverseNodes: THREE.Object3D[] = [];
  const hondaReverseMats: THREE.MeshStandardMaterial[] = [];
  const hondaLeftTurnNodes: THREE.Object3D[] = [];
  const hondaRightTurnNodes: THREE.Object3D[] = [];
  const hondaTurnMats: THREE.MeshStandardMaterial[] = [];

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

    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const box = new THREE.Box3().setFromObject(mesh);
    const centerX = box.isEmpty() ? 0 : (box.min.x + box.max.x) * 0.5;
    const centerZ = box.isEmpty() ? 0 : (box.min.z + box.max.z) * 0.5;
    const spanZ = box.isEmpty() ? 0 : box.max.z - box.min.z;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (let idx = 0; idx < mats.length; idx++) {
      const m = mats[idx];
      const std = m as THREE.MeshStandardMaterial;
      if (!std || !('emissive' in std)) continue;
      const matName = (std.name || '').toLowerCase();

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
                  totalEmissiveRadiance *= emissiveColor.rgb;
                #endif
                vec3 zoneGlow = vLightCarZ > 0.45 ? uFrontLightGlow : (vLightCarZ < -0.45 ? uRearLightGlow : vec3(0.0));
                float isOuterEdge = step(0.55, abs(vLightCarX));
                float turnSide = vLightCarX > 0.55 ? uLeftTurn : (vLightCarX < -0.55 ? uRightTurn : 0.0);
                vec3 turnGlow = vec3(3.6, 1.55, 0.08) * (turnSide * isOuterEdge);
                totalEmissiveRadiance = totalEmissiveRadiance * zoneGlow + turnGlow;`,
              );
          };
          splitMat.customProgramCacheKey = () => 'bmw_lighta_split_v2';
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
        nodeName.includes('headlight') ||
        nodeName.includes('chassislight')
      ) {
        pushUniqueMat(frontLightMats, std, true);
      } else if (matName === 'glassred' || matName.includes('emiss_g')) {
        pushUniqueMat(brakeLightMats, std);
      } else if (matName.includes('light_glass1') || nodeName.includes('taillight')) {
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
      const headlightsOn = lowBeam || highBeam;
      const frontMult = highBeam ? 6.5 : lowBeam ? 4.0 : engineRunning ? 1.4 : 0;
      frontLightUniform.value.setHex(frontMult > 0 ? 0xfff8eb : 0x000000).multiplyScalar(frontMult);

      const rearMult = braking ? 4.8 : reversing ? 3.2 : headlightsOn ? 2.2 : engineRunning ? 1.1 : 0;
      const rearHex = reversing && !braking ? 0xf8fafc : 0xff1a1a;
      rearLightUniform.value.setHex(rearMult > 0 ? rearHex : 0x000000).multiplyScalar(rearMult);

      leftTurnUniform.value = leftSignalBlink ? 1 : 0;
      rightTurnUniform.value = rightSignalBlink ? 1 : 0;

      for (const mat of leftTurnMats) {
        mat.emissive.setHex(leftSignalBlink ? 0xff9500 : 0x000000);
        mat.emissiveIntensity = leftSignalBlink ? 4.2 : 0;
      }
      for (const mat of rightTurnMats) {
        mat.emissive.setHex(rightSignalBlink ? 0xff9500 : 0x000000);
        mat.emissiveIntensity = rightSignalBlink ? 4.2 : 0;
      }
      for (const mat of frontLightMats) {
        mat.emissive.setHex(frontMult > 0 ? 0xfff8eb : 0x000000);
        mat.emissiveIntensity = frontMult;
      }
      for (const mat of trunkRearMats) {
        mat.emissive.setHex(
          reversing ? 0xf8fafc : headlightsOn || engineRunning ? 0xff1e1e : 0x000000,
        );
        mat.emissiveIntensity = reversing ? 3.2 : headlightsOn ? 1.8 : engineRunning ? 0.8 : 0;
      }
      for (const mat of tailGlassMats) {
        mat.emissive.setHex(headlightsOn || braking || engineRunning ? 0xdc2626 : 0x000000);
        mat.emissiveIntensity = braking ? 3.8 : headlightsOn ? 1.9 : engineRunning ? 0.9 : 0;
      }
      for (const mat of brakeLightMats) {
        mat.emissive.setHex(braking || headlightsOn || engineRunning ? 0xff1a1a : 0x1a0000);
        mat.emissiveIntensity = braking ? 5.2 : headlightsOn ? 2.2 : engineRunning ? 1.0 : 0.15;
      }

      // Honda Civic Type R discrete Light_* meshes
      const hondaHeadOn = headlightsOn || engineRunning;
      for (const n of hondaHeadNodes) {
        n.visible = hondaHeadOn;
        n.scale.setScalar(hondaHeadOn ? 1 : 0.0001);
      }
      for (const mat of hondaHeadMats) {
        mat.emissive.setHex(hondaHeadOn ? 0xfff8eb : 0x000000);
        mat.emissiveIntensity = highBeam ? 5.4 : lowBeam ? 3.6 : engineRunning ? 1.5 : 0;
      }
      const hondaBrakeOn = braking || headlightsOn || engineRunning;
      for (const n of hondaBrakeNodes) {
        n.visible = hondaBrakeOn;
        n.scale.setScalar(hondaBrakeOn ? 1 : 0.0001);
      }
      for (const mat of hondaBrakeMats) {
        mat.emissive.setHex(hondaBrakeOn ? 0xff1a1a : 0x000000);
        mat.emissiveIntensity = braking ? 5.2 : headlightsOn ? 2.2 : engineRunning ? 1.1 : 0;
      }
      for (const n of hondaReverseNodes) {
        n.visible = reversing;
        n.scale.setScalar(reversing ? 1 : 0.0001);
      }
      for (const mat of hondaReverseMats) {
        mat.emissive.setHex(reversing ? 0xf8fafc : 0x000000);
        mat.emissiveIntensity = reversing ? 4.4 : 0;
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
        mat.emissiveIntensity = anyHondaTurn ? 4.6 : 0;
      }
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
      baseClearcoat: typeof physMat.clearcoat === 'number' ? physMat.clearcoat : 0.85,
      baseClearcoatRoughness:
        typeof physMat.clearcoatRoughness === 'number' ? physMat.clearcoatRoughness : 0.12,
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
        hasAncestorNamed(m, /^brake_(front|rear)/i, 3) &&
        !hasAncestorNamed(m, /disc|rotor/i, 2) &&
        !/disc|rotor|ext_disc/.test(mn);
      if ((/caliper|calliper/.test(mn) && /paint|zone|body/.test(mn)) || /caliperpaint/.test(mn) || isBrakeCaliperNode) {
        pushEntry(caliperPaintMats, std);
      } else if (/paint|bodycolor|exterior|carpaint|^body$/i.test(mn) || (/body/.test(mn) && !/hotversion_|_body_n|seat|interior|wheel|brake|disc|tire/.test(mn))) {
        pushEntry(exteriorPaintMats, std);
        if (m.geometry) {
          if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
          if (m.geometry.boundingBox && !m.geometry.boundingBox.isEmpty()) {
            paintBox.union(m.geometry.boundingBox);
          }
        }
      } else if (
        (/tire|tyre|opona|rubber/i.test(mn) || hasAncestorNamed(m, /^(tire_|tyre_)/i, 2)) &&
        !/^rim|chrome_rim|alloy|disc|rotor|caliper|interior/i.test(mn)
      ) {
        if (!tireRubberMats.includes(std)) {
          tireRubberMats.push(std);
        }
      } else if (
        /wheel1a|^rim|chrome_rim|wheel_paint|alloy/i.test(mn) ||
        (hasAncestorNamed(m, /^(rim_|vol_te37_wheel)/i, 3) &&
          !/wheel_emblem|opona|tire|tyre|disc|rotor|ext_disc/.test(mn))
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
  }) => void;
  updateStruts: (shockOffsets?: readonly number[]) => void;
  getRideHeightOffset: () => number;
  getWheelRadiusAvgDelta: () => number;
  getWheelRadiusCornerDelta: (label: 'fl' | 'fr' | 'rl' | 'rr') => number;
  getRakePitchOffset: () => number;
  getCornerTuning: (
    label: 'fl' | 'fr' | 'rl' | 'rr',
  ) => { camberDeg: number; offsetM: number; travelM: number; stiffness: number };
  applyFinish: (finish: string, charFactor?: number, customHex?: string) => void;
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

interface SharedCoiloverGeometries {
  springGeo: THREE.TubeGeometry;
  topCapGeo: THREE.CylinderGeometry;
  damperTubeGeo: THREE.CylinderGeometry;
  pistonRodGeo: THREE.CylinderGeometry;
  clevisGeo: THREE.CylinderGeometry;
}

let sharedCoiloverGeos: SharedCoiloverGeometries | null = null;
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

function getSharedCoiloverGeometries(): SharedCoiloverGeometries {
  if (!sharedCoiloverGeos) {
    const pts: THREE.Vector3[] = [];
    const turns = 6.5;
    const steps = 64;
    const radius = 0.044;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ang = t * turns * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(ang) * radius, t, Math.sin(ang) * radius));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    sharedCoiloverGeos = {
      springGeo: new THREE.TubeGeometry(curve, 64, 0.0085, 7, false),
      topCapGeo: new THREE.CylinderGeometry(0.062, 0.068, 0.024, 12),
      damperTubeGeo: new THREE.CylinderGeometry(0.024, 0.024, 0.22, 10),
      pistonRodGeo: new THREE.CylinderGeometry(0.013, 0.013, 0.22, 8),
      clevisGeo: new THREE.CylinderGeometry(0.030, 0.034, 0.036, 10),
    };
  }
  return sharedCoiloverGeos;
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
  } = params;
  root.updateMatrixWorld(true);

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
      cloned.customProgramCacheKey = () => `bmw_engine_lift_${engineEntries.length}`;
      cloned.needsUpdate = true;

      if (Array.isArray(mesh.material)) {
        mesh.material[idx] = cloned;
      } else {
        mesh.material = cloned;
      }
      engineEntries.push({ uniform: liftUniform, hideUniform, localUpPerMeter, mat: cloned });
    }
  });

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
  const syncEngineBayVisuals = (engineId: EngineSwapId, turboTier: number, liftMeters: number) => {
    const key = `${engineId}|${turboTier}|${liftMeters.toFixed(4)}`;
    if (key === lastEngineBayKey) return;
    lastEngineBayKey = key;

    const swapped = engineId !== 'stock';
    for (const m of engineOnlyMeshes) {
      m.visible = !swapped;
    }
    for (let i = 0; i < engineEntries.length; i++) {
      engineEntries[i].hideUniform.value = swapped ? 1 : 0;
    }
    engineBayGroup.visible = swapped;
    if (!swapped) return;

    engineBayGroup.position.y = engineBayBaseY + liftMeters * 0.5;
    const isInline = engineId === 'i4_20_turbo' || engineId === 'i6_25_twincam';
    vBankGroup.visible = !isInline;
    inlineGroup.visible = isInline;

    hemiBlowerGroup.visible = engineId === 'v8_50_hemi';
    superchargerGroup.visible = engineId === 'v6_38_supercharged';
    itbGroup.visible = engineId === 'v10_50_racing';
    modernPlenumGroup.visible =
      engineId === 'v8_40_biturbo' ||
      engineId === 'v6_30_twinturbo' ||
      engineId === 'v10_52_exotic' ||
      engineId === 'v12_60_twinturbo';
    turboGroup.visible =
      turboTier >= 1 ||
      engineId === 'i4_20_turbo' ||
      engineId === 'v6_30_twinturbo' ||
      engineId === 'v8_40_biturbo' ||
      engineId === 'v12_60_twinturbo';

    if (engineId === 'v8_50_hemi') {
      headCoverMat.color.setHex(0xb8380b);
      stripeAccentMat.color.setHex(0xb91c1c);
    } else if (engineId === 'v6_30_twinturbo' || engineId === 'i4_20_turbo') {
      headCoverMat.color.setHex(0x991b1b);
      stripeAccentMat.color.setHex(0xdc2626);
    } else if (engineId === 'v10_52_exotic' || engineId === 'v12_60_twinturbo') {
      headCoverMat.color.setHex(0xb48212);
      stripeAccentMat.color.setHex(0xeab308);
    } else if (engineId === 'v8_40_biturbo') {
      headCoverMat.color.setHex(0x28303d);
      stripeAccentMat.color.setHex(0xd94e14);
    } else {
      headCoverMat.color.setHex(0x7c8798);
      stripeAccentMat.color.setHex(0xcbd5e1);
    }
  };

  // 1C. 3D Aftermarket Rear Exhaust Tailpipes (Chrome Sport Tips / Burnt-Titanium Race Cannons)
  const exhaustPipesGroup = new THREE.Group();
  exhaustPipesGroup.name = 'AftermarketExhaustPipesRig';
  exhaustPipesGroup.visible = false;
  chassisGroup.add(exhaustPipesGroup);

  const exhaustPipeGeos: THREE.BufferGeometry[] = [];
  const exhaustPipeMats: THREE.Material[] = [];
  const trackExGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    exhaustPipeGeos.push(g);
    return g;
  };
  const trackExMat = <T extends THREE.Material>(m: T): T => {
    exhaustPipeMats.push(m);
    return m;
  };

  const pipeStainlessMat = trackExMat(
    new THREE.MeshStandardMaterial({ color: 0xdbe3ee, roughness: 0.14, metalness: 0.94 }),
  );
  const pipeTitaniumCollarMat = trackExMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.28,
      roughness: 0.16,
      metalness: 0.92,
    }),
  );
  const pipeBoreDarkMat = trackExMat(
    new THREE.MeshStandardMaterial({ color: 0x090b0f, roughness: 0.85, metalness: 0.2 }),
  );
  const mufflerDrumMat = trackExMat(
    new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.28, metalness: 0.84 }),
  );

  interface AftermarketTipNode {
    group: THREE.Group;
    collar: THREE.Mesh;
    baseRadius: number;
    baseZ: number;
  }
  const aftermarketTipNodes: AftermarketTipNode[] = [];
  const effectiveTips: ExhaustPipeTip[] =
    exhaustTips.length > 0
      ? exhaustTips
      : [
          { x: -0.36, y: 0.34, zInner: 2.38, zRim: 2.46, radius: 0.055 },
          { x: 0.36, y: 0.34, zInner: 2.38, zRim: 2.46, radius: 0.055 },
        ];

  const pipeShellGeo = trackExGeo(new THREE.CylinderGeometry(1, 0.96, 1, 18, 1, true));
  pipeShellGeo.rotateX(Math.PI * 0.5);
  const pipeCollarGeo = trackExGeo(new THREE.CylinderGeometry(1.03, 1.01, 0.28, 18, 1, true));
  pipeCollarGeo.rotateX(Math.PI * 0.5);
  const pipeBoreGeo = trackExGeo(new THREE.CylinderGeometry(0.86, 0.86, 0.96, 14));
  pipeBoreGeo.rotateX(Math.PI * 0.5);
  const mufflerCanGeo = trackExGeo(new THREE.CylinderGeometry(1.38, 1.38, 0.92, 16));
  mufflerCanGeo.rotateX(Math.PI * 0.5);

  for (let i = 0; i < effectiveTips.length; i++) {
    const tip = effectiveTips[i];
    const r = Math.max(0.042, tip.radius);
    const grp = new THREE.Group();
    grp.position.set(tip.x, tip.y, tip.zRim);

    const outerLen = 0.22;
    const shell = new THREE.Mesh(pipeShellGeo, pipeStainlessMat);
    shell.scale.set(r, r, outerLen);
    shell.position.z = -outerLen * 0.25;

    const collar = new THREE.Mesh(pipeCollarGeo, pipeTitaniumCollarMat);
    collar.scale.set(r, r, 0.14);
    collar.position.z = outerLen * 0.18;

    const bore = new THREE.Mesh(pipeBoreGeo, pipeBoreDarkMat);
    bore.scale.set(r, r, outerLen * 0.96);
    bore.position.z = -outerLen * 0.26;

    const muffler = new THREE.Mesh(mufflerCanGeo, mufflerDrumMat);
    muffler.scale.set(r, r, 0.26);
    muffler.position.z = -outerLen * 0.72;

    grp.add(shell, collar, bore, muffler);
    exhaustPipesGroup.add(grp);
    aftermarketTipNodes.push({
      group: grp,
      collar,
      baseRadius: r,
      baseZ: tip.zRim,
    });
  }

  let lastExhaustKey = '';
  const syncExhaustPipesVisual = (upgrade: VehicleUpgradeConfig) => {
    const spec = getExhaustVisualSpec(upgrade);
    const key = `${spec.stage}|${spec.extensionZ}|${spec.radiusScale}`;
    if (key === lastExhaustKey) return;
    lastExhaustKey = key;

    exhaustPipesGroup.visible = spec.stage > 0;
    onExhaustExtensionChange?.(spec.extensionZ);
    if (spec.stage === 0) return;

    const isTi = spec.stage >= 2;
    pipeStainlessMat.color.setHex(isTi ? 0xcad6e6 : 0xe4ebf5);
    pipeStainlessMat.roughness = isTi ? 0.18 : 0.11;
    for (let i = 0; i < aftermarketTipNodes.length; i++) {
      const node = aftermarketTipNodes[i];
      node.collar.visible = isTi;
      node.group.position.z = node.baseZ + spec.extensionZ * 0.55;
      node.group.scale.set(spec.radiusScale, spec.radiusScale, isTi ? 1.18 : 1.0);
    }
  };

  // 2. Procedural 4-corner 3D coilover strut assemblies inside chassisGroup wheel arches (shared geometry)
  const { springGeo, topCapGeo, damperTubeGeo, pistonRodGeo, clevisGeo } =
    getSharedCoiloverGeometries();

  const strutCapMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.35,
    metalness: 0.78,
  });
  const strutChromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.14,
    metalness: 0.94,
  });
  const strutSpringFrontMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.26,
    metalness: 0.68,
  });
  const strutSpringRearMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.26,
    metalness: 0.68,
  });

  interface StrutRig {
    label: 'fl' | 'fr' | 'rl' | 'rr';
    group: THREE.Group;
    springMesh: THREE.Mesh;
    damperMesh: THREE.Mesh;
    pistonMesh: THREE.Mesh;
    clevisMesh: THREE.Mesh;
    topX: number;
    topY: number;
    topZ: number;
    sideSign: number;
  }

  const struts: StrutRig[] = [];
  const wheelKeys: Array<'fl' | 'fr' | 'rl' | 'rr'> = ['fl', 'fr', 'rl', 'rr'];
  for (const key of wheelKeys) {
    const unit = wheels[key];
    if (!unit) continue;
    const isFront = key === 'fl' || key === 'fr';
    const sideSign = unit.basePos.x >= 0 ? 1 : -1;
    const hubChassisY = unit.basePos.y - bottomOffsetY;
    const topX = unit.basePos.x * 0.84;
    const topY = hubChassisY + 0.42;
    const topZ = unit.basePos.z;

    const grp = new THREE.Group();
    grp.name = `CoiloverStrut_${key}`;
    grp.position.set(topX, topY, topZ);

    const cap = new THREE.Mesh(topCapGeo, strutCapMat);
    cap.position.set(0, -0.012, 0);
    grp.add(cap);

    const damperMesh = new THREE.Mesh(damperTubeGeo, strutCapMat);
    damperMesh.position.set(0, -0.12, 0);
    grp.add(damperMesh);

    const pistonMesh = new THREE.Mesh(pistonRodGeo, strutChromeMat);
    pistonMesh.position.set(0, -0.22, 0);
    grp.add(pistonMesh);

    const springMesh = new THREE.Mesh(
      springGeo,
      isFront ? strutSpringFrontMat : strutSpringRearMat,
    );
    springMesh.position.set(0, -0.03, 0);
    grp.add(springMesh);

    const clevisMesh = new THREE.Mesh(clevisGeo, strutCapMat);
    clevisMesh.position.set(0, -0.32, 0);
    grp.add(clevisMesh);

    chassisGroup.add(grp);
    struts.push({
      label: key,
      group: grp,
      springMesh,
      damperMesh,
      pistonMesh,
      clevisMesh,
      topX,
      topY,
      topZ,
      sideSign,
    });
  }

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
    mat.customProgramCacheKey = () => `car_paint_vinyl_v1_${i}`;
    mat.needsUpdate = true;
  }

  const wheelTintUniform = { value: new THREE.Vector4(1, 1, 1, 0) };
  for (let i = 0; i < wheelPaintMats.length; i++) {
    const mat = wheelPaintMats[i].mat;
    if (mat.map) {
      const prevCompile = mat.onBeforeCompile;
      mat.onBeforeCompile = (shader, renderer) => {
        if (prevCompile) prevCompile.call(mat, shader, renderer);
        shader.uniforms.uWheelTint = wheelTintUniform;
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec4 uWheelTint;')
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            if (uWheelTint.a > 0.5) {
              float maxCh = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
              float minCh = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
              // Paint metallic alloy spokes cleanly while preserving black rubber tire tread & sidewall
              float isSpoke = smoothstep(0.11, 0.24, maxCh) * (1.0 - smoothstep(0.06, 0.14, minCh * (1.0 - maxCh)));
              float lum = max(0.32, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)) * 1.35);
              diffuseColor.rgb = mix(diffuseColor.rgb, uWheelTint.rgb * lum, isSpoke);
            }`,
          );
      };
      mat.customProgramCacheKey = () => `wheel_spoke_tint_v1_${i}`;
      mat.needsUpdate = true;
    }
  }

  // 2C. Original Wheel Mesh Detection & Real-Time Custom 3D Wheel + Tyre Compound Mounts
  const stockLugMat = new THREE.MeshStandardMaterial({
    color: 0x262b33,
    roughness: 0.78,
    metalness: 0.06,
  });
  const stockTreadBandGeo = new THREE.CylinderGeometry(1.006, 1.006, 0.78, 40, 1, true);
  stockTreadBandGeo.rotateX(Math.PI * 0.5);
  const stockTreadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.04,
    transparent: false,
  });

  const tyreCompoundUniform = { value: 0 };
  for (let i = 0; i < tireRubberMats.length; i++) {
    const tMat = tireRubberMats[i];
    const prevCompile = tMat.onBeforeCompile;
    tMat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) prevCompile.call(tMat, shader, renderer);
      shader.uniforms.uTyreCompound = tyreCompoundUniform;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uTyreCompound;')
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (uTyreCompound > 2.5) {
            roughnessFactor = clamp(roughnessFactor * 0.68, 0.42, 0.65);
          } else if (uTyreCompound > 0.5 && uTyreCompound < 1.5) {
            roughnessFactor = clamp(roughnessFactor * 1.15, 0.75, 0.96);
          }`,
        );
    };
    tMat.customProgramCacheKey = () => `tire_compound_v1_${i}`;
    tMat.needsUpdate = true;
  }

  interface CornerWheelMount {
    label: 'fl' | 'fr' | 'rl' | 'rr';
    unit: WheelRigUnit;
    mountGroup: THREE.Group;
    originalMeshes: THREE.Mesh[];
    stockOffroadLugMesh: THREE.Mesh;
    stockTreadBandMesh: THREE.Mesh;
    baseRadius: number;
    baseWidth: number;
    handle: Custom3DWheelHandle | null;
  }

  const detectedWheelMeshes: Array<{
    mesh: THREE.Mesh;
    centerWorld: THREE.Vector3;
    radius: number;
    width: number;
  }> = [];
  const tmpWheelBox = new THREE.Box3();
  const tmpWheelSize = new THREE.Vector3();
  model.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    if (hasAncestorNamed(m, /^brake_|caliper|calliper|disc|rotor/i, 3)) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const hasWheelMat =
      mats.some((mat) => /wheel1a|tire|tyre|wheel|rubber|rim|opona/i.test(mat?.name || '')) ||
      hasAncestorNamed(m, /^(wheel_.*_spin|rim_|tire_|vol_te37)/i, 3);
    const hasNonWheelMat = mats.every((mat) =>
      /caliper|calliper|disc|rotor|ext_disc/i.test(mat?.name || ''),
    );
    if (!hasWheelMat || hasNonWheelMat) return;
    tmpWheelBox.setFromObject(m);
    if (!tmpWheelBox.isEmpty()) {
      tmpWheelBox.getSize(tmpWheelSize);
      const radius = Math.max(0.24, tmpWheelSize.y * 0.5);
      const width = Math.max(0.18, Math.min(0.42, tmpWheelSize.x));
      detectedWheelMeshes.push({
        mesh: m,
        centerWorld: tmpWheelBox.getCenter(new THREE.Vector3()),
        radius,
        width,
      });
    }
  });

  const cornerMounts: CornerWheelMount[] = [];
  const rootOriginWorld = new THREE.Vector3(0, 0, 0).applyMatrix4(root.matrixWorld);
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

    const spinWorldInv = unit.spinPivot.matrixWorld.clone().invert();
    const hubLocalPos = bestCenterWorld.clone().applyMatrix4(spinWorldInv);
    const sideSignRoot = unit.basePos.x >= 0 ? 1 : -1;
    const outRootW = new THREE.Vector3(sideSignRoot, 0, 0).applyMatrix4(root.matrixWorld);
    const pOrig = rootOriginWorld.clone().applyMatrix4(spinWorldInv);
    const pOut = outRootW.clone().applyMatrix4(spinWorldInv);
    const localOutVec = pOut.sub(pOrig);
    const localScalePerWorldMeter = Math.max(0.01, localOutVec.length());
    const localOutDir = localOutVec.clone().normalize();

    const mountGroup = new THREE.Group();
    mountGroup.name = `CustomWheelMount_${key}`;
    mountGroup.position.copy(hubLocalPos);
    mountGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), localOutDir);
    mountGroup.scale.setScalar(localScalePerWorldMeter);
    unit.spinPivot.add(mountGroup);

    const stockOffroadLugMesh = new THREE.Mesh(getSharedOffroadLugGeometry(), stockLugMat);
    stockOffroadLugMesh.visible = false;
    mountGroup.add(stockOffroadLugMesh);

    const stockTreadBandMesh = new THREE.Mesh(stockTreadBandGeo, stockTreadMat);
    stockTreadBandMesh.visible = false;
    mountGroup.add(stockTreadBandMesh);

    cornerMounts.push({
      label: key,
      unit,
      mountGroup,
      originalMeshes: matchedMeshes,
      stockOffroadLugMesh,
      stockTreadBandMesh,
      baseRadius,
      baseWidth,
      handle: null,
    });
  }

  let currentUpgrade: VehicleUpgradeConfig | null = null;
  let lastFinishKey = '';
  let lastWheelStyleId = 'stock';
  let lastWheelSizeKey = '';
  let lastTyreCompound: TyreCompound | '' = '';
  let lastVinylSignature = '';
  let lastCharApplied = 1;
  const _softCol = new THREE.Color(0x06b6d4);
  const _midCol = new THREE.Color(0x2563eb);
  const _stiffCol = new THREE.Color(0xf59e0b);
  const _tmpCol = new THREE.Color();

  const applyStiffnessColor = (mat: THREE.MeshStandardMaterial, stiffness: number) => {
    const t = Math.max(0, Math.min(1, (stiffness - 15000) / (80000 - 15000)));
    if (t < 0.5) {
      mat.color.copy(_softCol).lerp(_midCol, t * 2);
    } else {
      mat.color.copy(_midCol).lerp(_stiffCol, (t - 0.5) * 2);
    }
  };

  const applyFinish = (finish: string, charFactor = 1, customHex = '') => {
    lastCharApplied = charFactor;
    const preset = EXTERIOR_FINISH_PRESETS[finish] ?? EXTERIOR_FINISH_PRESETS.Original;
    const hasHex = /^#[0-9a-fA-F]{6}$/.test(customHex);
    const envIntensity =
      finish === 'Chrome'
        ? 2.0
        : finish === 'Metallic'
          ? 1.65
          : finish === 'Gloss' || finish === 'Main'
            ? 1.45
            : finish === 'Satin'
              ? 1.35
              : finish === 'Matte'
                ? 1.1
                : 1.4;
    const whiteMap = getWhitePaintMap();

    for (const entry of exteriorPaintMats) {
      if (hasHex) {
        // Swap to cached 1x1 white map instead of null so USE_MAP stays unchanged (zero shader recompile/black flash)
        entry.mat.map = entry.origMap ? whiteMap : null;
        entry.mat.color.set(customHex).multiplyScalar(charFactor);
      } else if (typeof preset.hex === 'number') {
        entry.mat.map = entry.origMap ? whiteMap : null;
        entry.mat.color.setHex(preset.hex).multiplyScalar(charFactor);
      } else if (finish === 'Chrome') {
        entry.mat.map = entry.origMap ? whiteMap : null;
        entry.mat.color.setHex(0xdce4ef).multiplyScalar(charFactor);
      } else {
        entry.mat.map = entry.origMap;
        entry.mat.color.copy(entry.baseColor).multiplyScalar(charFactor);
      }
      entry.mat.envMapIntensity = envIntensity;
      entry.mat.roughness = preset.roughness ?? entry.baseRoughness;
      entry.mat.metalness = preset.metalness ?? entry.baseMetalness;
      const physMat = entry.mat as THREE.MeshPhysicalMaterial;
      if ('clearcoat' in physMat && typeof physMat.clearcoat === 'number') {
        physMat.clearcoat = preset.clearcoat ?? entry.baseClearcoat;
        physMat.clearcoatRoughness =
          preset.clearcoatRoughness ?? entry.baseClearcoatRoughness;
      }
    }
  };

  const applyPaintColorsOnly = (
    finish: string,
    paintHex: string,
    windowHex: string,
    wheelHex: string,
    caliperHex: string,
  ) => {
    applyFinish(finish, lastCharApplied, paintHex);

    // Window / Glass Tint & Color
    const hasWindowHex = /^#[0-9a-fA-F]{6}$/.test(windowHex);
    for (const gEntry of windowGlassMats) {
      const physGlass = gEntry.mat as THREE.MeshPhysicalMaterial;
      const prevTransparent = gEntry.mat.transparent;
      const prevHasTransmission =
        'transmission' in physGlass && (physGlass.transmission ?? 0) > 0;
      if (hasWindowHex) {
        _tmpCol.set(windowHex);
        gEntry.mat.transparent = true;
        gEntry.mat.color.copy(_tmpCol);
        if ('transmission' in physGlass) physGlass.transmission = 0;
        gEntry.mat.envMapIntensity = 0.25;
        const lum = 0.299 * _tmpCol.r + 0.587 * _tmpCol.g + 0.114 * _tmpCol.b;
        gEntry.mat.opacity = Math.max(0.55, Math.min(0.95, 0.92 - lum * 0.36));
        gEntry.mat.roughness = 0.10;
        gEntry.mat.metalness = 0.12;
      } else {
        gEntry.mat.transparent = true;
        gEntry.mat.color.copy(gEntry.baseColor);
        gEntry.mat.opacity = gEntry.baseOpacity;
        gEntry.mat.roughness = gEntry.baseRoughness;
        gEntry.mat.metalness = gEntry.baseMetalness;
        gEntry.mat.envMapIntensity = gEntry.baseEnvMapIntensity;
        if ('transmission' in physGlass) physGlass.transmission = gEntry.baseTransmission;
      }
      const nextHasTransmission =
        'transmission' in physGlass && (physGlass.transmission ?? 0) > 0;
      if (prevTransparent !== gEntry.mat.transparent || prevHasTransmission !== nextHasTransmission) {
        gEntry.mat.needsUpdate = true;
      }
    }

    // Calipers
    const hasCaliperHex = /^#[0-9a-fA-F]{6}$/.test(caliperHex);
    for (const cEntry of caliperPaintMats) {
      if (hasCaliperHex) {
        cEntry.mat.color.set(caliperHex);
      } else {
        cEntry.mat.color.copy(cEntry.baseColor);
      }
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
    const wheelStyleId = currentUpgrade?.wheelStyleId || 'stock';
    lastFinishKey = `${finish}|${paintHex}|${windowHex}|${wheelHex}|${caliperHex}|${wheelStyleId}`;
    applyPaintColorsOnly(finish, paintHex, windowHex, wheelHex, caliperHex);
  };

  const updateStruts = (shockOffsets?: readonly number[]) => {
    const upg = currentUpgrade;
    const visible = upg ? upg.showSuspensionStruts : true;
    const frontTravel = upg?.suspensionTravelFront ?? DEFAULT_TRAVEL_M;
    const rearTravel = upg?.suspensionTravelRear ?? DEFAULT_TRAVEL_M;
    const frontStiff = upg?.suspensionStiffnessFront ?? 40000;
    const rearStiff = upg?.suspensionStiffnessRear ?? 40000;
    const frontOffset = upg?.offsetFront ?? 0;
    const rearOffset = upg?.offsetRear ?? 0;

    applyStiffnessColor(strutSpringFrontMat, frontStiff);
    applyStiffnessColor(strutSpringRearMat, rearStiff);

    for (let i = 0; i < struts.length; i++) {
      const s = struts[i];
      s.group.visible = visible;
      if (!visible) continue;

      const isFront = s.label === 'fl' || s.label === 'fr';
      const travel = isFront ? frontTravel : rearTravel;
      const stiff = isFront ? frontStiff : rearStiff;
      const offset = isFront ? frontOffset : rearOffset;
      const shock = shockOffsets?.[i] ?? 0;

      // Length tracks ride travel + live dynamic shock compression
      const length = Math.max(
        0.16,
        Math.min(0.56, 0.34 + (travel - DEFAULT_TRAVEL_M) * 0.72 - shock * 0.85),
      );
      const springLen = Math.max(0.11, length - 0.06);
      const coilScaleXZ = 0.88 + Math.max(0, Math.min(1, (stiff - 15000) / 65000)) * 0.28;

      // Shift strut slightly toward wheel hub as offset pushes wheel out/in
      s.group.position.x = s.topX + s.sideSign * offset * 0.55;
      s.group.rotation.z = -s.sideSign * (0.09 + offset * 0.45);

      s.springMesh.position.y = -0.028 - springLen;
      s.springMesh.scale.set(coilScaleXZ, springLen, coilScaleXZ);
      s.damperMesh.position.y = -0.11;
      s.pistonMesh.position.y = -Math.max(0.14, length - 0.11);
      s.clevisMesh.position.y = -length;
    }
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
    const wheelStyleId = upgrade.wheelStyleId || 'stock';
    const tyreCompound = upgrade.tyreCompound || 'TOURING';
    const finishKey = `${upgrade.exteriorFinish}|${paintHex}|${windowHex}|${wheelHex}|${caliperHex}|${wheelStyleId}`;

    // Real-time 3D Wheel / Rim swap across all 4 hubs
    if (wheelStyleId !== lastWheelStyleId) {
      lastWheelStyleId = wheelStyleId;
      const useCustom = wheelStyleId !== 'stock';
      const spec = useCustom ? getWheelSpecById(wheelStyleId) : null;

      for (const cm of cornerMounts) {
        if (cm.handle) {
          cm.mountGroup.remove(cm.handle.group);
          cm.handle.dispose();
          cm.handle = null;
        }
        for (const orig of cm.originalMeshes) {
          orig.visible = !useCustom;
        }
        if (useCustom && spec) {
          const handle = buildCustom3DWheelGroup(
            spec,
            cm.baseRadius,
            cm.baseWidth,
            tyreCompound,
          );
          cm.mountGroup.add(handle.group);
          cm.handle = handle;
        }
      }
      lastWheelSizeKey = '';
      lastTyreCompound = '';
    }

    // Real-time Tyre Compound tread & 3D offroad teeth sync
    if (tyreCompound !== lastTyreCompound) {
      lastTyreCompound = tyreCompound;
      tyreCompoundUniform.value =
        tyreCompound === 'OFFROAD' ? 1 : tyreCompound === 'SPORT' ? 2 : tyreCompound === 'SEMI-SLICK' ? 3 : 0;
      const maps = getCompoundTireTextures(tyreCompound);
      stockTreadMat.map = maps?.map ?? null;
      stockTreadMat.bumpMap = maps?.bumpMap ?? null;
      stockTreadMat.bumpScale = tyreCompound === 'OFFROAD' ? 0.042 : tyreCompound === 'SEMI-SLICK' ? 0.008 : 0.016;
      stockTreadMat.roughness = tyreCompound === 'SEMI-SLICK' ? 0.58 : tyreCompound === 'OFFROAD' ? 0.90 : 0.82;
      stockTreadMat.needsUpdate = true;

      for (const cm of cornerMounts) {
        if (cm.handle) {
          cm.handle.applyTyreCompound(tyreCompound);
          cm.stockOffroadLugMesh.visible = false;
          cm.stockTreadBandMesh.visible = false;
        } else {
          cm.stockOffroadLugMesh.visible = tyreCompound === 'OFFROAD';
          cm.stockTreadBandMesh.visible = tyreCompound === 'OFFROAD' || tyreCompound === 'SEMI-SLICK' || tyreCompound === 'SPORT';
        }
      }
    }

    // Real-time Wheel Size / Rim Size / Width updates (0ms scale update, no rebuild)
    const wheelSizeKey = `${wheelStyleId}|${tyreCompound}|${upgrade.wheelSizeFront}|${upgrade.wheelSizeRear}|${upgrade.rimSizeFront}|${upgrade.rimSizeRear}|${upgrade.wheelWidthFront}|${upgrade.wheelWidthRear}|${wheelHex}`;
    if (wheelSizeKey !== lastWheelSizeKey) {
      lastWheelSizeKey = wheelSizeKey;
      for (const cm of cornerMounts) {
        const isFront = cm.label === 'fl' || cm.label === 'fr';
        const wSize = isFront ? (upgrade.wheelSizeFront || 1) : (upgrade.wheelSizeRear || 1);
        const rSize = isFront ? (upgrade.rimSizeFront || 1) : (upgrade.rimSizeRear || 1);
        const wWidth = isFront ? (upgrade.wheelWidthFront || 1) : (upgrade.wheelWidthRear || 1);

        if (cm.handle) {
          cm.unit.spinPivot.scale.setScalar(1);
          cm.handle.applyScale(wSize, rSize, wWidth);
          cm.handle.applyTint(wheelHex);
        } else {
          // Stock SkinnedMesh wheel scales cleanly around bone pivot; tread/lug overlay matches exact radius & width
          cm.unit.spinPivot.scale.set(wSize, wSize, wSize);
          const effR = cm.baseRadius * 1.005;
          const effW = (cm.baseWidth * wWidth) / Math.max(wSize, 0.5);
          cm.stockOffroadLugMesh.scale.set(effR, effR, effW * 0.98);
          cm.stockTreadBandMesh.scale.set(effR, effR, effW * 0.98);
        }
      }
    }

    if (finishKey !== lastFinishKey) {
      lastFinishKey = finishKey;
      applyPaintColorsOnly(upgrade.exteriorFinish, paintHex, windowHex, wheelHex, caliperHex);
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

    updateStruts();
  };

  const getWheelRadiusCornerDelta = (label: 'fl' | 'fr' | 'rl' | 'rr'): number => {
    if (!currentUpgrade) return 0;
    const isFront = label === 'fl' || label === 'fr';
    const wSize = isFront
      ? (currentUpgrade.wheelSizeFront || 1)
      : (currentUpgrade.wheelSizeRear || 1);
    const baseR = wheels[label]?.radius ?? 0.36;
    return baseR * (wSize - 1);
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
    updateStruts,
    getWheelRadiusAvgDelta,
    getWheelRadiusCornerDelta,
    getRideHeightOffset: () => {
      if (!currentUpgrade) return 0;
      const avgTravel =
        (currentUpgrade.suspensionTravelFront + currentUpgrade.suspensionTravelRear) * 0.5;
      return Math.max(-0.09, Math.min(0.11, (avgTravel - DEFAULT_TRAVEL_M) * 0.58));
    },
    getRakePitchOffset: () => {
      if (!currentUpgrade) return 0;
      const travelRake = Math.max(
        -0.035,
        Math.min(
          0.035,
          (currentUpgrade.suspensionTravelRear - currentUpgrade.suspensionTravelFront) * 0.10,
        ),
      );
      const wheelSizeRake =
        ((currentUpgrade.wheelSizeFront || 1) - (currentUpgrade.wheelSizeRear || 1)) * 0.04;
      return travelRake + wheelSizeRake;
    },
    getCornerTuning: (label) => {
      const isFront = label === 'fl' || label === 'fr';
      if (!currentUpgrade) {
        return { camberDeg: 0, offsetM: 0, travelM: DEFAULT_TRAVEL_M, stiffness: 40000 };
      }
      return {
        camberDeg: isFront ? currentUpgrade.camberFront : currentUpgrade.camberRear,
        offsetM: isFront ? currentUpgrade.offsetFront : currentUpgrade.offsetRear,
        travelM: isFront
          ? currentUpgrade.suspensionTravelFront
          : currentUpgrade.suspensionTravelRear,
        stiffness: isFront
          ? currentUpgrade.suspensionStiffnessFront
          : currentUpgrade.suspensionStiffnessRear,
      };
    },
    applyFinish,
    dispose: () => {
      for (const cm of cornerMounts) {
        if (cm.handle) {
          cm.mountGroup.remove(cm.handle.group);
          cm.handle.dispose();
          cm.handle = null;
        }
        cm.unit.spinPivot.remove(cm.mountGroup);
      }
      chassisGroup.remove(exhaustPipesGroup);
      for (const g of exhaustPipeGeos) g.dispose();
      for (const m of exhaustPipeMats) m.dispose();
      strutCapMat.dispose();
      strutChromeMat.dispose();
      strutSpringFrontMat.dispose();
      strutSpringRearMat.dispose();
      stockLugMat.dispose();
      stockTreadMat.dispose();
      stockTreadBandGeo.dispose();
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
): ExhaustFlameRig {
  let cachedMetrics = cachedChassisMetricsByUrl.get(modelUrl);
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
    const chassisRearZ = Number.isFinite(chassisLocalBox.max.z) ? chassisLocalBox.max.z : 2.86;
    const chassisMinZ = Number.isFinite(chassisLocalBox.min.z) ? chassisLocalBox.min.z : -2.6;

    const detectedNamedTips: ExhaustPipeTip[] = [];
    const detectedGeoTips: ExhaustPipeTip[] = [];
    const maxPipeOffsetX = Math.min(0.72, Math.max(0.45, trackWidth * 0.44));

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
      const pts: Array<{ x: number; y: number; z: number }> = [];
      for (let i = 0; i < posAttr.count; i++) {
        if (isSkinned) {
          (m as THREE.SkinnedMesh).getVertexPosition(i, _scanV);
        } else {
          _scanV.fromBufferAttribute(posAttr, i);
        }
        _scanV.applyMatrix4(m.matrixWorld);
        chassisGroup.worldToLocal(_scanV);
        if (
          _scanV.z >= chassisRearZ - 0.34 &&
          _scanV.z <= chassisRearZ + 0.02 &&
          _scanV.y >= 0.14 &&
          _scanV.y <= 0.56 &&
          Math.abs(_scanV.x) >= 0.06 &&
          Math.abs(_scanV.x) <= maxPipeOffsetX
        ) {
          pts.push({ x: _scanV.x, y: _scanV.y, z: _scanV.z });
        }
      }

      const clusters = clusterExhaustBins(pts, 0.014).filter(
        (c) => c.zRim >= chassisRearZ - 0.24,
      );
      if (clusters.length > 0) {
        if (isExplicitExhaust) {
          detectedNamedTips.push(...clusters);
        } else {
          detectedGeoTips.push(...clusters);
        }
      }
    });

    let scannedTips: ExhaustPipeTip[] =
      detectedNamedTips.length > 0 ? detectedNamedTips : detectedGeoTips;
    if (scannedTips.length > 4) {
      scannedTips = scannedTips
        .slice()
        .sort((a, b) => b.zRim - a.zRim)
        .slice(0, 4);
    }
    scannedTips.sort((a, b) => a.x - b.x);

    if (scannedTips.length === 0) {
      const fallbackX = Math.min(0.42, Math.max(0.28, trackWidth * 0.23));
      scannedTips = [
        {
          x: -fallbackX,
          y: 0.35,
          zInner: chassisRearZ - 0.12,
          zRim: chassisRearZ - 0.03,
          radius: 0.055,
        },
        {
          x: fallbackX,
          y: 0.35,
          zInner: chassisRearZ - 0.12,
          zRim: chassisRearZ - 0.03,
          radius: 0.055,
        },
      ];
    }

    cachedMetrics = {
      chassisMinZ,
      chassisRearZ,
      exhaustTips: scannedTips,
    };
    cachedChassisMetricsByUrl.set(modelUrl, cachedMetrics);
  }

  const exhaustTips = cachedMetrics.exhaustTips;

  const buildCrossedFlameGeo = (
    width: number,
    length: number,
    seedOffset: number,
  ): THREE.BufferGeometry => {
    const segW = 8;
    const segL = 22;
    const positions: number[] = [];
    const uvs: number[] = [];
    const seeds: number[] = [];
    const indices: number[] = [];
    const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
    let vertOffset = 0;

    for (let f = 0; f < angles.length; f++) {
      const ang = angles[f];
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const seed = seedOffset + f * 2.17;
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
      varying vec2 vUv;
      varying float vAlong;
      varying float vSeed;
      void main() {
        vUv = uv;
        vSeed = aSeed;
        vec3 pos = position;
        float along = clamp(uv.y, 0.0, 1.0);
        vAlong = along;

        float profileWidth = 0.42 * (1.0 - smoothstep(0.0, 0.25, along)) + sin(pow(along, 0.62) * 3.14159) * 1.18;
        float widthScale = mix(0.62, 1.18, clamp(uFlame, 0.0, 1.0)) * profileWidth * mix(1.0, uFlameScale, 0.45);
        pos.x *= widthScale;
        pos.y *= widthScale;

        float outsideFactor = smoothstep(0.08, 0.35, along);
        float waveA = sin(uTime * 31.0 - along * 8.2 + aSeed);
        float waveB = sin(uTime * 49.0 - along * 14.0 + aSeed * 1.9);
        float waveC = cos(uTime * 24.0 - along * 6.0 + aSeed * 0.7);
        float swayAmp = (0.055 + 0.075 * uFlame) * outsideFactor * pow(along, 0.9);
        pos.x += (waveA * 0.70 + waveB * 0.36) * swayAmp;
        pos.y += (waveC * 0.56 + waveB * 0.26) * swayAmp + (0.15 * along * along) * outsideFactor * (0.55 + 0.45 * uFlame);

        float lengthPulse = mix(0.48, 1.16, clamp(uFlame, 0.0, 1.0)) * uFlameScale * (0.88 + 0.16 * sin(uTime * 41.0 + aSeed));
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
        float a = 0.55;
        for (int i = 0; i < 3; i++) {
          v += a * noise2D(p);
          p = p * 2.08 + vec2(1.7, -3.1);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 flowUv = vec2(vUv.x * 4.2 + vSeed * 0.41, vAlong * 3.9 - uTime * 12.4);
        float turb = fbm(flowUv);
        float fineFlicker = noise2D(vec2(vUv.x * 11.5 - uTime * 6.5, vAlong * 9.8 - uTime * 20.5));

        float centeredX = (vUv.x - 0.5) * 2.0;
        float sideWobble = (turb - 0.48) * 0.82 * (0.20 + vAlong * 0.92);
        float radialDist = abs(centeredX + sideWobble * 0.42);
        float widthMask = 1.0 - smoothstep(0.16, 0.94, radialDist + vAlong * 0.22);

        float startFade = smoothstep(0.0, 0.05, vAlong);
        float tongueCutoff = 0.92 - (1.0 - turb) * 0.42 - (1.0 - fineFlicker) * 0.16;
        float tipMask = 1.0 - smoothstep(tongueCutoff * 0.42, tongueCutoff, vAlong);

        float fireDensity = widthMask * startFade * tipMask * (0.62 + turb * 0.72);
        float alpha = clamp(fireDensity * uFlame * 1.48, 0.0, 1.0);
        if (alpha < 0.02) discard;

        vec3 blueNozzle = vec3(0.45, 0.82, 1.95);
        vec3 whiteCore = vec3(1.95, 1.68, 0.95);
        vec3 amberFire = vec3(1.72, 0.54, 0.06);
        vec3 redTip = vec3(1.12, 0.15, 0.01);

        float coreHeat = clamp((1.0 - radialDist * 1.32) * (1.0 - vAlong * 0.92) + fineFlicker * 0.2, 0.0, 1.0);
        vec3 col = mix(amberFire, whiteCore, smoothstep(0.32, 0.84, coreHeat));
        col = mix(col, blueNozzle, (1.0 - smoothstep(0.04, 0.24, vAlong)) * (0.50 + 0.35 * uFlame));
        col = mix(col, redTip, smoothstep(0.56, 0.96, vAlong + (1.0 - turb) * 0.15));
        col *= (0.88 + 0.44 * fineFlicker + uHeat * 0.20);

        gl_FragColor = vec4(col, alpha * 0.94);
      }
    `,
  });

  const FLAME_LEN = exhaustTips.length >= 4 ? 0.78 : 0.92;
  const exhaustGeos: THREE.BufferGeometry[] = [];
  const exhaustMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < exhaustTips.length; i++) {
    const tip = exhaustTips[i];
    const plumeWidth = Math.max(0.14, tip.radius * 3.1);
    const geo = buildCrossedFlameGeo(plumeWidth, FLAME_LEN, i * 3.71);
    exhaustGeos.push(geo);

    const flameMesh = new THREE.Mesh(geo, flameShaderMat);
    flameMesh.position.set(tip.x, tip.y, tip.zInner);
    flameMesh.visible = false;
    flameMesh.frustumCulled = false;

    chassisGroup.add(flameMesh);
    exhaustMeshes.push(flameMesh);
  }

  const exhaustFlameLight = new THREE.PointLight(0xff6b1a, 0, 8.5, 2.0);
  const avgTipX = exhaustTips.reduce((acc, t) => acc + t.x, 0) / exhaustTips.length;
  const avgTipY = exhaustTips.reduce((acc, t) => acc + t.y, 0) / exhaustTips.length;
  const avgTipZ = exhaustTips.reduce((acc, t) => acc + t.zRim, 0) / exhaustTips.length;
  exhaustFlameLight.position.set(avgTipX, avgTipY + 0.06, avgTipZ + 0.35);
  chassisGroup.add(exhaustFlameLight);

  return {
    chassisMinZ: cachedMetrics.chassisMinZ,
    chassisRearZ: cachedMetrics.chassisRearZ,
    exhaustTips,
    setTipExtension: (extensionZ: number) => {
      for (let i = 0; i < exhaustMeshes.length; i++) {
        exhaustMeshes[i].position.z = exhaustTips[i].zInner + extensionZ;
      }
      exhaustFlameLight.position.z = avgTipZ + 0.35 + extensionZ;
    },
    setExhaustFx: (heat01, flame01, elapsed, flameScale = 1.0, allowVfx = true) => {
      const h = allowVfx ? Math.min(1, Math.max(0, heat01)) : 0;
      const f = allowVfx ? Math.min(1.25, Math.max(0, flame01)) : 0;
      flameUniforms.uTime.value = elapsed;
      flameUniforms.uHeat.value = h;
      flameUniforms.uFlame.value = f;
      flameUniforms.uFlameScale.value = Math.min(1.85, Math.max(0.75, flameScale));

      const showFlame = allowVfx && f > 0.025;
      for (let i = 0; i < exhaustMeshes.length; i++) {
        exhaustMeshes[i].visible = showFlame;
      }
      if (showFlame) {
        const flickerLight = 0.76 + 0.24 * Math.sin(elapsed * 54);
        exhaustFlameLight.intensity = f * 8.5 * Math.min(1.5, flameScale) * flickerLight;
      } else {
        exhaustFlameLight.intensity = 0;
      }
    },
    dispose: () => {
      for (const geo of exhaustGeos) {
        geo.dispose();
      }
      flameShaderMat.dispose();
    },
  };
}

export async function createPlayerVehicleInstance(
  spec: GarageVehicleSpec,
  options?: { maxAnisotropy?: number; isMobile?: boolean; isSoftwareGl?: boolean },
): Promise<PlayerVehicleInstance> {
  const gltf = await loadVehicleGltfCached(spec.modelUrl);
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
  // Standard Sketchfab/Blender cars point +Z forward; rotate PI so -Z points forward along yaw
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

  let doorsTarget = 0;
  let doorsCurrent = 0;
  let hoodTarget = 0;
  let hoodCurrent = 0;
  let bootTarget = 0;
  let bootCurrent = 0;

  const lightsController = setupVehicleLightsController(root);

  // Real directional road headlight beams projected from the car's front headlight lenses
  const s = VEHICLE_WORLD_SCALE;
  const headlightLeft = new THREE.SpotLight(0xf8fafc, 0, 72, Math.PI * 0.24, 0.55, 1.2);
  headlightLeft.castShadow = false;
  headlightLeft.position.set(-0.68 * s, 0.72 * s, -2.02 * s);

  const headlightRight = new THREE.SpotLight(0xf8fafc, 0, 72, Math.PI * 0.24, 0.55, 1.2);
  headlightRight.castShadow = false;
  headlightRight.position.set(0.68 * s, 0.72 * s, -2.02 * s);

  const headlightTargetL = new THREE.Object3D();
  headlightTargetL.position.set(-0.85 * s, 0.05, -26 * s);
  const headlightTargetR = new THREE.Object3D();
  headlightTargetR.position.set(0.85 * s, 0.05, -26 * s);

  chassisGroup.add(
    headlightLeft,
    headlightRight,
    headlightTargetL,
    headlightTargetR,
  );
  headlightLeft.target = headlightTargetL;
  headlightRight.target = headlightTargetR;

  root.updateMatrixWorld(true);
  model.traverse((node) => {
    const skinned = node as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton) {
      skinned.skeleton.update();
    }
  });

  const exhaustRig = createExhaustFlameRig(model, chassisGroup, spec.modelUrl, trackWidth);
  const chassisRearZ = exhaustRig.chassisRearZ;
  if (Number.isFinite(exhaustRig.chassisMinZ)) {
    const frontBumpZ = exhaustRig.chassisMinZ + 0.14;
    const beamX = Math.min(0.68 * s, Math.max(0.54, trackWidth * 0.38));
    headlightLeft.position.set(-beamX, 0.72 * s, frontBumpZ);
    headlightRight.position.set(beamX, 0.72 * s, frontBumpZ);
  }

  // Soft underbody contact AO shadow plane controlled by AMBIENT OCCLUSION setting
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = 128;
  aoCanvas.height = 128;
  const aoCtx = aoCanvas.getContext('2d');
  if (aoCtx) {
    aoCtx.clearRect(0, 0, 128, 128);
    const g = aoCtx.createRadialGradient(64, 64, 14, 64, 64, 62);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    g.addColorStop(0.55, 'rgba(0, 0, 0, 0.42)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    aoCtx.fillStyle = g;
    aoCtx.fillRect(0, 0, 128, 128);
  }
  const aoTex = new THREE.CanvasTexture(aoCanvas);
  aoTex.colorSpace = THREE.SRGBColorSpace;
  const aoGeo = new THREE.PlaneGeometry(
    Math.max(2.2, trackWidth * 1.48),
    Math.max(4.4, wheelbase * 1.68),
  );
  aoGeo.rotateX(-Math.PI * 0.5);
  const aoMat = new THREE.MeshBasicMaterial({
    map: aoTex,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const aoShadowMesh = new THREE.Mesh(aoGeo, aoMat);
  aoShadowMesh.position.set(0, 0.025, 0);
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

  let allowVfxState = true;
  let showHeadlightBeamsState = true;
  let showFineDetailsState = true;

  const setRenderOptions = (opts: {
    ambientOcclusion: boolean;
    showFineDetails: boolean;
    showHeadlightBeams: boolean;
    allowVfx: boolean;
  }) => {
    aoShadowMesh.visible = opts.ambientOcclusion;
    allowVfxState = opts.allowVfx;
    showHeadlightBeamsState = opts.showHeadlightBeams;
    if (!opts.allowVfx) {
      exhaustRig.setExhaustFx(0, 0, 0, 1, false);
    }
    if (!opts.showHeadlightBeams) {
      headlightLeft.intensity = 0;
      headlightRight.intensity = 0;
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
  ) => {
    exhaustRig.setExhaustFx(heat01, flame01, elapsed, flameScale, allowVfxState);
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
    onExhaustExtensionChange: (extZ) => exhaustRig.setTipExtension(extZ),
  });

  let lastAppliedUpgrade: VehicleUpgradeConfig | null = null;
  let lastCharFactor = 1;
  const liveShockOffsets: [number, number, number, number] = [0, 0, 0, 0];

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
    } = input;

    const rideOffset = tuningController.getRideHeightOffset();
    const wheelAvgDelta = tuningController.getWheelRadiusAvgDelta();
    const rakePitch = tuningController.getRakePitchOffset();
    const effBounceY = chassisBounceY + rideOffset;
    const effPitch = chassisPitch + rakePitch;

    // 1. Sprung chassis pitch, roll, and vertical bounce applied directly to chassisGroup
    chassisGroup.position.y = bottomOffsetY + effBounceY + wheelAvgDelta + idleVibration;
    chassisGroup.rotation.set(effPitch, 0, chassisRoll);

    if (bodyBone && bodyBoneBasePos && bodyBoneBaseQuat) {
      bodyBone.position.copy(bodyBoneBasePos);
      bodyBone.quaternion.copy(bodyBoneBaseQuat);
    }

    // 2. Interior steering wheel bone (-steerRad turns clockwise when steering right)
    if (steeringWheelBone && steeringWheelBaseQuat) {
      _qDelta.setFromAxisAngle(steeringWheelAxis, -steerRad * 4.5);
      steeringWheelBone.quaternion.copy(steeringWheelBaseQuat).multiply(_qDelta);
    }

    // 3. All 4 wheels: steering, real-time camber/offset, ground-planted shock travel, axle spin & brake discs
    const unitList = [wheels.fl, wheels.fr, wheels.rl, wheels.rr];
    for (let i = 0; i < unitList.length; i++) {
      const unit = unitList[i];
      if (!unit) continue;
      const corner = tuningController.getCornerTuning(unit.label);
      const camberRadSigned = (corner.camberDeg * Math.PI) / 180;
      const camberGroundLift = Math.sin(Math.abs(camberRadSigned)) * 0.085;
      const cornerRadiusDiff =
        tuningController.getWheelRadiusCornerDelta(unit.label) - wheelAvgDelta;
      const shock =
        computeWheelGroundShock({
          terrainDeltaY: shockOffsets[i] || 0,
          chassisBounceY: effBounceY,
          idleVibration,
          chassisPitch: effPitch,
          chassisRoll,
          wheelX: unit.basePos.x,
          wheelZ: unit.basePos.z,
          maxTravel: Math.max(0.24, corner.travelM * 1.15),
        }) +
        camberGroundLift +
        cornerRadiusDiff;
      liveShockOffsets[i] = shock - rideOffset;

      const isFront = unit.label === 'fl' || unit.label === 'fr';
      const spinAngle = isFront ? wheelRollAngle : (rearWheelRollAngle ?? wheelRollAngle);
      const sideSign = unit.basePos.x >= 0 ? 1 : -1;
      const lateralShift = sideSign * corner.offsetM;
      const inwardCamberAngle = sideSign * -camberRadSigned;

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
        if (Math.abs(inwardCamberAngle) > 0.0001) {
          _qCamber.setFromAxisAngle(unit.localFwdAxis ?? _axisZ, inwardCamberAngle);
          unit.steerPivot.quaternion.multiply(_qCamber);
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
        unit.steerPivot.position.x = unit.basePos.x + lateralShift;
        unit.steerPivot.position.y = unit.basePos.y + shock;
        unit.steerPivot.rotation.set(
          0,
          isFront ? -steerRad : 0,
          inwardCamberAngle,
          'YXZ',
        );
        unit.spinPivot.rotation.x = -spinAngle;
      }
    }

    tuningController.updateStruts(liveShockOffsets);
  };

  const mixer = new THREE.AnimationMixer(model);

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
      doorsTarget = open ? 1 : 0;
    },
    setHoodOpen: (open: boolean) => {
      hoodTarget = open ? 1 : 0;
    },
    setBootOpen: (open: boolean) => {
      bootTarget = open ? 1 : 0;
    },
    setDamageVisual: (damage01: number) => {
      const d = Math.min(1, Math.max(0, damage01));
      if (hoodBone && hoodBaseQuat) {
        _qDelta.setFromAxisAngle(hoodLocalAxis, d * hoodAngleSign * (d >= 0.99 ? 0.24 : 0.08));
        hoodBone.quaternion.copy(hoodBaseQuat).multiply(_qDelta);
      }
      lastCharFactor = d >= 0.99 ? 0.38 : 1 - d * 0.22;
      tuningController.applyFinish(
        lastAppliedUpgrade?.exteriorFinish ?? 'Original',
        lastCharFactor,
        lastAppliedUpgrade?.exteriorPaintHex ?? '',
      );
    },
    applyTuningVisuals: (upgrade: VehicleUpgradeConfig) => {
      lastAppliedUpgrade = upgrade;
      tuningController.applyUpgrade(upgrade);
    },
    applyDynamics,
    updateAnimation: (dt: number) => {
      mixer.update(dt);
      const alpha = 1 - Math.exp(-8.5 * Math.min(dt, 0.05));
      doorsCurrent += (doorsTarget - doorsCurrent) * alpha;
      hoodCurrent += (hoodTarget - hoodCurrent) * alpha;
      bootCurrent += (bootTarget - bootCurrent) * alpha;

      if (doorLeftBone && doorLeftBaseQuat) {
        _qDelta.setFromAxisAngle(_axisY, doorsCurrent * 1.02);
        doorLeftBone.quaternion.copy(doorLeftBaseQuat).multiply(_qDelta);
      }
      if (doorRightBone && doorRightBaseQuat) {
        _qDelta.setFromAxisAngle(_axisY, -doorsCurrent * 1.02);
        doorRightBone.quaternion.copy(doorRightBaseQuat).multiply(_qDelta);
      }
      for (let i = 0; i < extraDoors.length; i++) {
        const ed = extraDoors[i];
        _qDelta.setFromAxisAngle(ed.localAxis, doorsCurrent * ed.angleRad);
        ed.bone.quaternion.copy(ed.baseQuat).multiply(_qDelta);
      }
      if (hoodBone && hoodBaseQuat && hoodCurrent > 0.002) {
        _qDelta.setFromAxisAngle(hoodLocalAxis, hoodAngleSign * hoodCurrent * 0.78);
        hoodBone.quaternion.copy(hoodBaseQuat).multiply(_qDelta);
      }
      if (trunkBone && trunkBaseQuat) {
        _qDelta.setFromAxisAngle(_axisX, bootCurrent * 0.88);
        trunkBone.quaternion.copy(trunkBaseQuat).multiply(_qDelta);
      }
    },
    dispose: () => {
      mixer.stopAllAction();
      tuningController.dispose();
      aoGeo.dispose();
      aoMat.dispose();
      aoTex.dispose();
      exhaustRig.dispose();
      disposeObjectTree(root);
    },
  };
}
