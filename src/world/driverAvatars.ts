import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  REMOTE_PEDS_BASE,
  applyPedLod0AndMaterial,
  loadPedGltfCached,
  loadPedIndex,
  loadPedMaterialCached,
} from './pedAssetLibrary';
import {
  createDefaultWardrobeConfig,
  normalizeWardrobeConfig,
  type WardrobeConfig,
} from './wardrobeCatalog';
import { attachWardrobeRig, type AppliedWardrobeHandle } from './wardrobeRig';

export type AvatarGender = 'male' | 'female';

export type AvatarPresetIcon = 'shirt' | 'sparkles' | 'compass' | 'sun' | 'zap' | 'star';

export interface DriverAvatarPreset {
  id: string;
  label: string;
  role: string;
  gender: AvatarGender;
  icon: AvatarPresetIcon;
  modelUrl: string;
  thumbnailUrl: string;
}

function makeInitialsAvatarSvg(initials: string, bg: string, accent: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="${bg}"/><circle cx="48" cy="34" r="16" fill="${accent}" opacity="0.9"/><path d="M18 88c2-20 14-30 30-30s28 10 30 30" fill="${accent}" opacity="0.82"/><text x="48" y="84" font-family="system-ui,sans-serif" font-size="18" font-weight="700" text-anchor="middle" fill="${bg}">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function formatPedLabel(id: string): string {
  return id.replace(/_/g, ' ').toUpperCase();
}

export function inferPedGenderFromId(id: string): AvatarGender {
  return /female/i.test(id) ? 'female' : 'male';
}

export function getPedThumbnailDataUri(id: string): string {
  const gender = inferPedGenderFromId(id);
  const parts = id.split('_').filter(Boolean);
  const num = parts[parts.length - 1] ?? '';
  const tag = `${gender === 'female' ? 'F' : 'M'}${/^\d+$/.test(num) ? num : ''}`;
  return gender === 'female'
    ? makeInitialsAvatarSvg(tag, '#2c1d24', '#f4c6d7')
    : makeInitialsAvatarSvg(tag, '#1b2330', '#c9dcf5');
}

/**
 * Default 6-person lineup metadata (3 men + 3 women) referencing real /assets/peds/ IDs
 * present in https://raw.githubusercontent.com/Aarymanv/hillbomb-sf/main/public/assets/peds/index.json.
 * Runtime lineup resolution prioritizes requested IDs (sports_male_01, sports_male_02,
 * male_adult_08, sports_female_02, female_adult_12, female_adult_16) and skips any missing files.
 */
export const DRIVER_AVATAR_PRESETS: readonly DriverAvatarPreset[] = [
  {
    id: 'male_adult_08',
    label: 'MALE ADULT 08',
    role: 'Real Ped · LOD0',
    gender: 'male',
    icon: 'shirt',
    modelUrl: `${REMOTE_PEDS_BASE}male_adult_08.glb`,
    thumbnailUrl: getPedThumbnailDataUri('male_adult_08'),
  },
  {
    id: 'sports_male_04',
    label: 'SPORTS MALE 04',
    role: 'Real Ped · LOD0',
    gender: 'male',
    icon: 'zap',
    modelUrl: `${REMOTE_PEDS_BASE}sports_male_04.glb`,
    thumbnailUrl: getPedThumbnailDataUri('sports_male_04'),
  },
  {
    id: 'male_adult_01',
    label: 'MALE ADULT 01',
    role: 'Real Ped · LOD0',
    gender: 'male',
    icon: 'compass',
    modelUrl: `${REMOTE_PEDS_BASE}male_adult_01.glb`,
    thumbnailUrl: getPedThumbnailDataUri('male_adult_01'),
  },
  {
    id: 'sports_female_02',
    label: 'SPORTS FEMALE 02',
    role: 'Real Ped · LOD0',
    gender: 'female',
    icon: 'sparkles',
    modelUrl: `${REMOTE_PEDS_BASE}sports_female_02.glb`,
    thumbnailUrl: getPedThumbnailDataUri('sports_female_02'),
  },
  {
    id: 'female_adult_12',
    label: 'FEMALE ADULT 12',
    role: 'Real Ped · LOD0',
    gender: 'female',
    icon: 'sun',
    modelUrl: `${REMOTE_PEDS_BASE}female_adult_12.glb`,
    thumbnailUrl: getPedThumbnailDataUri('female_adult_12'),
  },
  {
    id: 'female_adult_01',
    label: 'FEMALE ADULT 01',
    role: 'Real Ped · LOD0',
    gender: 'female',
    icon: 'star',
    modelUrl: `${REMOTE_PEDS_BASE}female_adult_01.glb`,
    thumbnailUrl: getPedThumbnailDataUri('female_adult_01'),
  },
] as const;

export const DEFAULT_AVATAR_ID = DRIVER_AVATAR_PRESETS[0].id;

/** Maps earlier saved avatar IDs seamlessly to real /assets/peds/ IDs. */
const LEGACY_AVATAR_ID_MAP: Readonly<Record<string, string>> = {
  driver_m1: 'male_adult_08',
  driver_m2: 'sports_male_04',
  driver_m3: 'male_adult_01',
  driver_f1: 'sports_female_02',
  driver_f2: 'female_adult_12',
  driver_f3: 'female_adult_01',
  exec_male: 'male_adult_08',
  exec_female: 'sports_female_02',
  street_male: 'sports_male_04',
  street_female: 'female_adult_12',
  mech_male: 'male_adult_01',
  pro_female: 'female_adult_01',
};

const VALID_PED_ID_RE = /^[a-z]+_[a-z0-9_]+$/i;

export function normalizeAvatarId(id: string | null | undefined): string {
  if (!id || typeof id !== 'string') return DEFAULT_AVATAR_ID;
  const trimmed = id.trim();
  if (!trimmed) return DEFAULT_AVATAR_ID;
  const mapped = LEGACY_AVATAR_ID_MAP[trimmed] ?? trimmed;
  if (DRIVER_AVATAR_PRESETS.some((p) => p.id === mapped)) return mapped;
  // Allow real ped IDs from index.json (e.g. swapped males or locally hosted requested IDs)
  if (VALID_PED_ID_RE.test(mapped) && !/^(driver_|exec_|street_|mech_|pro_)/i.test(mapped)) {
    return mapped;
  }
  return DEFAULT_AVATAR_ID;
}

export interface DriverProfileState {
  avatarId: string;
  displayName: string;
  wardrobe: WardrobeConfig;
}

const PROFILE_STORAGE_KEY = 'cpm_garage_driver_profile_v1';
const ONBOARDING_DONE_KEY = 'cpm_garage_onboarding_done_v1';

/**
 * Returns true once the player has either signed in or tapped Continue (guest)
 * at least once, or already holds a persisted Supabase session token on this device.
 */
export function hasCompletedOnboarding(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.localStorage.getItem(ONBOARDING_DONE_KEY) === '1') return true;
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !/^sb-[a-z0-9-]+-auth-token$/i.test(key)) continue;
      const raw = window.localStorage.getItem(key);
      if (raw && raw.length > 20 && raw.includes('access_token')) {
        return true;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return false;
}

export function markOnboardingCompleted(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ONBOARDING_DONE_KEY, '1');
  } catch {
    // Ignore storage write errors
  }
}

let profileState: DriverProfileState = {
  avatarId: DEFAULT_AVATAR_ID,
  displayName: 'Driver',
  wardrobe: createDefaultWardrobeConfig(),
};
let profileHydrated = false;
const profileListeners = new Set<(state: DriverProfileState) => void>();

export function getAvatarPresetById(id: string | null | undefined): DriverAvatarPreset {
  const normalized = normalizeAvatarId(id);
  const found = DRIVER_AVATAR_PRESETS.find((p) => p.id === normalized);
  if (found) return found;
  const gender = inferPedGenderFromId(normalized);
  return {
    id: normalized,
    label: formatPedLabel(normalized),
    role: 'Real Ped · LOD0',
    gender,
    icon: gender === 'female' ? 'sparkles' : 'shirt',
    modelUrl: `${REMOTE_PEDS_BASE}${normalized}.glb`,
    thumbnailUrl: getPedThumbnailDataUri(normalized),
  };
}

function hydrateProfile(): void {
  if (profileHydrated || typeof window === 'undefined') return;
  profileHydrated = true;
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<DriverProfileState>;
    const validAvatar = normalizeAvatarId(parsed.avatarId);
    const validName =
      typeof parsed.displayName === 'string' && parsed.displayName.trim().length > 0
        ? parsed.displayName.trim().slice(0, 28)
        : 'Driver';
    const validWardrobe = normalizeWardrobeConfig(parsed.wardrobe);
    profileState = { avatarId: validAvatar, displayName: validName, wardrobe: validWardrobe };
    if (parsed.avatarId !== validAvatar) {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profileState));
    }
  } catch {
    // Ignore storage read errors
  }
}

function persistProfile(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profileState));
  } catch {
    // Ignore storage quota errors
  }
}

export function getDriverProfile(): DriverProfileState {
  hydrateProfile();
  return profileState;
}

export function getDriverWardrobe(): WardrobeConfig {
  hydrateProfile();
  return profileState.wardrobe;
}

export function setDriverProfile(
  patch: Partial<Omit<DriverProfileState, 'wardrobe'>> & { wardrobe?: Partial<WardrobeConfig> },
  silent = false,
): DriverProfileState {
  hydrateProfile();
  const nextAvatar =
    typeof patch.avatarId === 'string' && patch.avatarId.length > 0
      ? normalizeAvatarId(patch.avatarId)
      : profileState.avatarId;
  const nextName =
    typeof patch.displayName === 'string'
      ? (patch.displayName.trim().slice(0, 28) || 'Driver')
      : profileState.displayName;
  const nextWardrobe = patch.wardrobe
    ? normalizeWardrobeConfig({ ...profileState.wardrobe, ...patch.wardrobe })
    : profileState.wardrobe;
  if (
    nextAvatar === profileState.avatarId &&
    nextName === profileState.displayName &&
    nextWardrobe === profileState.wardrobe
  ) {
    return profileState;
  }
  profileState = { avatarId: nextAvatar, displayName: nextName, wardrobe: nextWardrobe };
  persistProfile();
  if (!silent) {
    profileListeners.forEach((cb) => cb(profileState));
  }
  return profileState;
}

export function setDriverWardrobe(
  patch: Partial<WardrobeConfig>,
  silent = false,
): WardrobeConfig {
  return setDriverProfile({ wardrobe: patch }, silent).wardrobe;
}

export function resetDriverWardrobe(): WardrobeConfig {
  hydrateProfile();
  profileState = { ...profileState, wardrobe: createDefaultWardrobeConfig() };
  persistProfile();
  profileListeners.forEach((cb) => cb(profileState));
  return profileState.wardrobe;
}

export function subscribeDriverProfile(cb: (state: DriverProfileState) => void): () => void {
  profileListeners.add(cb);
  return () => {
    profileListeners.delete(cb);
  };
}

// ---------------------------------------------------------------------------
// Shared steering-wheel rig matching, spin curve & live rim grip anchors
// ---------------------------------------------------------------------------
/** Matches BMW `Animate_Steering_Wheel_21`, Honda `SteeringWheel_Spin`, and generic GLB names. */
export const STEERING_WHEEL_BONE_REGEX =
  /^(Animate_Steering_Wheel(_\d+)?|SteeringWheel_Spin(_\d+)?|steering_wheel(_\d+)?|Steering_Wheel(_\d+)?)$/i;

/**
 * Converts front-wheel steering angle (+right, -left) into visual steering-wheel spin angle
 * around the forward-pointing column axis (0, -sinT, -cosT).
 *
 * By the right-hand rule around a forward axis pointing away from the driver,
 * POSITIVE spin moves 9-o'clock (driver left, -X) UP toward 12-o'clock (clockwise / RIGHT),
 * matching the driver's input and front-wheel direction. Clamped to ±85° so fixed 9-and-3
 * hands stay locked tightly on the rim without twisting forearms inside-out.
 */
export function computeSteeringWheelSpinRad(steerRad: number): number {
  if (!Number.isFinite(steerRad)) return 0;
  return Math.max(-1.48, Math.min(1.48, steerRad * 2.85));
}

export interface SteeringWheelGripAnchors {
  /** 9-o'clock (driver left) grip position in `steeringWheelBone` local space */
  gripLeftInBone: THREE.Vector3;
  /** 3-o'clock (driver right) grip position in `steeringWheelBone` local space */
  gripRightInBone: THREE.Vector3;
  /** Writes the live rotated 9- and 3-o'clock rim positions in `chassisGroup` local space */
  computeChassisGrips: (
    chassisGroup: THREE.Object3D,
    outLeft: THREE.Vector3,
    outRight: THREE.Vector3,
  ) => void;
}

export interface SteeringWheelRigInfo {
  centerChassis: THREE.Vector3;
  rimRadiusChassis: number;
  tiltRad: number;
  anchors: SteeringWheelGripAnchors;
}

const _swChassisInv = new THREE.Matrix4();

export function createSteeringWheelGripAnchors(options: {
  steeringWheelBone: THREE.Object3D;
  chassisGroup: THREE.Object3D;
  wheelCenterChassis: THREE.Vector3;
  columnAxisChassis: THREE.Vector3;
  rimRadiusChassis: number;
}): SteeringWheelGripAnchors {
  const {
    steeringWheelBone,
    chassisGroup,
    wheelCenterChassis,
    columnAxisChassis,
    rimRadiusChassis,
  } = options;

  chassisGroup.updateMatrixWorld(true);
  steeringWheelBone.updateMatrixWorld(true);

  const colFwd = columnAxisChassis.clone().normalize();
  if (colFwd.z > 0) colFwd.negate();

  // (0, 1, 0) x (0, -sinT, -cosT) = (-cosT, 0, 0) -> car LEFT (-X, 9 o'clock)
  const wheelLeftChassis = new THREE.Vector3(0, 1, 0).cross(colFwd);
  if (wheelLeftChassis.lengthSq() < 1e-5) {
    wheelLeftChassis.set(-1, 0, 0);
  } else {
    wheelLeftChassis.normalize();
  }

  const leftWorld = wheelCenterChassis
    .clone()
    .addScaledVector(wheelLeftChassis, rimRadiusChassis)
    .applyMatrix4(chassisGroup.matrixWorld);
  const rightWorld = wheelCenterChassis
    .clone()
    .addScaledVector(wheelLeftChassis, -rimRadiusChassis)
    .applyMatrix4(chassisGroup.matrixWorld);

  const boneInv = steeringWheelBone.matrixWorld.clone().invert();
  const gripLeftInBone = leftWorld.applyMatrix4(boneInv);
  const gripRightInBone = rightWorld.applyMatrix4(boneInv);

  return {
    gripLeftInBone,
    gripRightInBone,
    computeChassisGrips: (
      targetChassis: THREE.Object3D,
      outLeft: THREE.Vector3,
      outRight: THREE.Vector3,
    ) => {
      _swChassisInv.copy(targetChassis.matrixWorld).invert();
      outLeft
        .copy(gripLeftInBone)
        .applyMatrix4(steeringWheelBone.matrixWorld)
        .applyMatrix4(_swChassisInv);
      outRight
        .copy(gripRightInBone)
        .applyMatrix4(steeringWheelBone.matrixWorld)
        .applyMatrix4(_swChassisInv);
    },
  };
}

/**
 * Measures the real steering-wheel pivot, rim radius, tilt angle, and 9-and-3 grip anchors
 * in `chassisGroup` local space (car facing -Z, +Y up, +X right).
 * Works identically for rigid mesh wheels (Honda) and skinned-mesh bones (BMW).
 */
export function inspectSteeringWheelRig(options: {
  steeringWheelBone: THREE.Object3D;
  steeringWheelAxis: THREE.Vector3;
  chassisGroup: THREE.Object3D;
  carUnitScale: number;
}): SteeringWheelRigInfo {
  const { steeringWheelBone, steeringWheelAxis, chassisGroup, carUnitScale } = options;
  const s = Math.max(0.8, Math.min(2.0, carUnitScale));

  chassisGroup.updateMatrixWorld(true);
  steeringWheelBone.updateMatrixWorld(true);

  const chassisInv = chassisGroup.matrixWorld.clone().invert();
  const pivotWorld = steeringWheelBone.getWorldPosition(new THREE.Vector3());
  const centerChassis = pivotWorld.clone().applyMatrix4(chassisInv);

  const axisTipWorld = steeringWheelAxis
    .clone()
    .applyMatrix4(steeringWheelBone.matrixWorld);
  const columnAxisChassis = axisTipWorld
    .applyMatrix4(chassisInv)
    .sub(centerChassis);
  if (columnAxisChassis.lengthSq() < 1e-6) {
    columnAxisChassis.set(0, -0.35, -0.94);
  } else {
    columnAxisChassis.normalize();
  }
  if (columnAxisChassis.z > 0) {
    columnAxisChassis.negate();
  }

  const tiltRad = Math.max(0.18, Math.min(0.62, Math.asin(Math.max(0.1, Math.min(0.72, -columnAxisChassis.y)))));

  let rimRadiusChassis = 0.172 * s;
  let hasRigidMesh = false;
  const childBoxWorld = new THREE.Box3();
  const meshBoxTmp = new THREE.Box3();
  steeringWheelBone.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (!mesh.geometry) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox) return;
    meshBoxTmp.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
    if (!hasRigidMesh) {
      childBoxWorld.copy(meshBoxTmp);
      hasRigidMesh = true;
    } else {
      childBoxWorld.union(meshBoxTmp);
    }
  });

  if (hasRigidMesh && !childBoxWorld.isEmpty()) {
    const boxChassis = childBoxWorld.clone().applyMatrix4(chassisInv);
    const size = boxChassis.getSize(new THREE.Vector3());
    const measuredRadius = Math.max(size.x, size.y) * 0.5;
    if (measuredRadius >= 0.12 * s && measuredRadius <= 0.24 * s) {
      rimRadiusChassis = Math.max(0.145 * s, Math.min(0.195 * s, measuredRadius));
    }
    // Keep grip center on the spin axis while aligning axial depth to the actual rim plane
    const meshCenterChassis = boxChassis.getCenter(new THREE.Vector3());
    const axialShift = meshCenterChassis.clone().sub(centerChassis).dot(columnAxisChassis);
    if (Math.abs(axialShift) <= 0.12 * s) {
      centerChassis.addScaledVector(columnAxisChassis, axialShift);
    }
  }

  const anchors = createSteeringWheelGripAnchors({
    steeringWheelBone,
    chassisGroup,
    wheelCenterChassis: centerChassis,
    columnAxisChassis,
    rimRadiusChassis,
  });

  return {
    centerChassis,
    rimRadiusChassis,
    tiltRad,
    anchors,
  };
}

// ---------------------------------------------------------------------------
// Cached real ped GLB loader (local /assets/peds/ with GitHub raw fallback)
// ---------------------------------------------------------------------------
export async function loadAvatarGltfCached(avatarId: string): Promise<GLTF> {
  const preset = getAvatarPresetById(avatarId);
  const src = await loadPedIndex();
  const targetId = src.byId.has(preset.id)
    ? preset.id
    : (src.malePool[0] ?? src.femalePool[0] ?? preset.id);
  const [gltf, mat] = await Promise.all([
    loadPedGltfCached(targetId, src.baseUrl),
    loadPedMaterialCached(targetId, src.baseUrl),
  ]);
  applyPedLod0AndMaterial(gltf.scene, mat, false, false);
  return gltf;
}

/** Wraps a cloned Bip01 ped so its native -Z forward aligns with standard +Z avatar space. */
export function wrapPedForDriverRig(clonedPed: THREE.Object3D): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.name = 'PedDriverWrapper';
  let hasBip01 = false;
  clonedPed.traverse((obj) => {
    if (!hasBip01 && obj.name && /^Bip01(\b|_|\s)/i.test(obj.name)) {
      hasBip01 = true;
    }
  });
  if (hasBip01) {
    clonedPed.rotation.y = Math.PI;
  }
  wrapper.add(clonedPed);
  return wrapper;
}

// ---------------------------------------------------------------------------
// Pre-allocated math helpers (zero GC in per-frame render loops)
// ---------------------------------------------------------------------------
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vDir1 = new THREE.Vector3();
const _vDir2 = new THREE.Vector3();
const _vPerp = new THREE.Vector3();
const _vPoleDir = new THREE.Vector3();
const _vRoot = new THREE.Vector3();
const _vRootL = new THREE.Vector3();
const _vRootR = new THREE.Vector3();
const _vTarget = new THREE.Vector3();
const _vPole = new THREE.Vector3();
const _vGripL = new THREE.Vector3();
const _vGripR = new THREE.Vector3();
const _vWristL = new THREE.Vector3();
const _vWristR = new THREE.Vector3();
const _vInward = new THREE.Vector3();
const _vColFwd = new THREE.Vector3();
const _vHandFwdL = new THREE.Vector3();
const _vHandFwdR = new THREE.Vector3();
const _vPalmDesL = new THREE.Vector3();
const _vPalmDesR = new THREE.Vector3();
const _vPalmCur = new THREE.Vector3();
const _vCross = new THREE.Vector3();
const _vFootL = new THREE.Vector3();
const _vFootR = new THREE.Vector3();

const _qParent = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qSwing = new THREE.Quaternion();
const _qTwist = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _qTargetWorld = new THREE.Quaternion();
const _qRootInv = new THREE.Quaternion();
const _mRootInv = new THREE.Matrix4();

const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);

const _eulerTmp = new THREE.Euler(0, 0, 0, 'YXZ');

interface BoneRestInfo {
  bone: THREE.Object3D;
  restLocalPos: THREE.Vector3;
  restLocalQuat: THREE.Quaternion;
  restWorldQuat: THREE.Quaternion;
  restWorldPos: THREE.Vector3;
  restDirWorld: THREE.Vector3;
  length: number;
}

export interface SeatedDrivePoseOptions {
  /** Live 9-o'clock (driver left) rim grip in avatar model space */
  gripLeftAvatar?: THREE.Vector3 | null;
  /** Live 3-o'clock (driver right) rim grip in avatar model space */
  gripRightAvatar?: THREE.Vector3 | null;
  /** Steering wheel tilt toward driver in radians (~0.36 rad) */
  wheelTiltRad?: number;
  /** Right-hand drive flag (reverse glance looks toward cabin center) */
  isRhd?: boolean;
  /** Vertical secondary-motion hip bounce in avatar meters */
  bounceY?: number;
  /** Longitudinal secondary-motion torso pitch (+forward brake, -backward accel) */
  torsoPitch?: number;
  /** Lateral secondary-motion torso roll (-left outward on right turn, +right) */
  torsoRoll?: number;
  /** Delayed head pitch offset (radians) */
  headPitch?: number;
  /** Delayed head roll offset (radians) */
  headRoll?: number;
  /** Subtle extra head yaw offset (radians) */
  headYaw?: number;
  /** Throttle pedal press 0..1 */
  throttle?: number;
  /** Brake pedal active */
  isBraking?: boolean;
  /** Engine idle/rev micro-vibration 0..1 */
  revVibe?: number;
  /** 0..1 bell-curve progress while cabin-side hand reaches down to shift gears */
  shiftProgress?: number;
  /** Optional target knob position in avatar model space */
  shiftTargetAvatar?: THREE.Vector3 | null;
}

export interface AvatarRigController {
  root: THREE.Object3D;
  heightM: number;
  hipsHeightM: number;
  armReachM: number;
  applyStandingIdle: (elapsed: number) => void;
  applySeatedPassenger: (
    elapsed: number,
    floorYInAvatar: number,
    footForwardMaxZ: number,
    opts?: {
      bounceY?: number;
      torsoPitch?: number;
      torsoRoll?: number;
      headPitch?: number;
      headRoll?: number;
    },
  ) => void;
  applySeatedDrive: (
    steerRad: number,
    elapsed: number,
    wheelCenterInAvatar: THREE.Vector3,
    wheelRadius: number,
    floorYInAvatar: number,
    footForwardMaxZ: number,
    isReversing?: boolean,
    opts?: SeatedDrivePoseOptions,
  ) => void;
  getBoneModelPosition: (name: string, out: THREE.Vector3) => boolean;
  getPalmModelPosition: (side: 'left' | 'right', out: THREE.Vector3) => boolean;
}

function captureBone(
  byName: Map<string, THREE.Object3D>,
  name: string,
  childName?: string,
): BoneRestInfo | null {
  const bone = byName.get(name);
  if (!bone) return null;
  const restWorldPos = new THREE.Vector3();
  const restWorldQuat = new THREE.Quaternion();
  bone.getWorldPosition(restWorldPos);
  bone.getWorldQuaternion(restWorldQuat);
  const restDirWorld = new THREE.Vector3(0, 1, 0);
  let length = 0.088;
  if (childName) {
    const child = byName.get(childName);
    if (child) {
      const childPos = new THREE.Vector3();
      child.getWorldPosition(childPos);
      const diff = childPos.sub(restWorldPos);
      if (diff.lengthSq() > 1e-6) {
        length = diff.length();
        restDirWorld.copy(diff).normalize();
      }
    }
  }
  return {
    bone,
    restLocalPos: bone.position.clone(),
    restLocalQuat: bone.quaternion.clone(),
    restWorldQuat,
    restWorldPos,
    restDirWorld,
    length,
  };
}

/**
 * Pure two-bone analytical IK solver (Law of Cosines) in model space.
 * Writes the solved elbow/knee position into `outMid`.
 */
export function solveTwoBoneMidpoint(
  rootPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  polePos: THREE.Vector3,
  len1: number,
  len2: number,
  outMid: THREE.Vector3,
  outClampedTarget?: THREE.Vector3,
): void {
  _vA.subVectors(targetPos, rootPos);
  const rawDist = _vA.length();
  const minDist = Math.abs(len1 - len2) + 0.012;
  const maxDist = Math.max(minDist + 0.01, len1 + len2 - 0.004);
  const dist = Math.min(maxDist, Math.max(minDist, rawDist));

  if (rawDist > 1e-5) {
    _vDir1.copy(_vA).multiplyScalar(1 / rawDist);
  } else {
    _vDir1.set(0, -1, 0);
  }
  if (outClampedTarget) {
    outClampedTarget.copy(rootPos).addScaledVector(_vDir1, dist);
  }

  // Distance along root->target from root to projection of mid joint
  const along = (len1 * len1 - len2 * len2 + dist * dist) / (2 * dist);
  const hSq = Math.max(0, len1 * len1 - along * along);
  const height = Math.sqrt(hSq);

  // Bend plane perpendicular to root->target pointing toward polePos
  _vPoleDir.subVectors(polePos, rootPos);
  const proj = _vPoleDir.dot(_vDir1);
  _vPerp.copy(_vPoleDir).addScaledVector(_vDir1, -proj);
  if (_vPerp.lengthSq() < 1e-6) {
    _vPerp.crossVectors(_vDir1, Math.abs(_vDir1.y) > 0.9 ? _axisX : _axisY);
  }
  _vPerp.normalize();

  outMid
    .copy(rootPos)
    .addScaledVector(_vDir1, along)
    .addScaledVector(_vPerp, height);
}

/**
 * Creates a bone-frame-independent controller for both 34-bone Bip01 real ped rigs
 * (via sanitized names) and Mixamo-style rigs facing +Z with +Y up and +X left.
 */
export function createAvatarRigController(avatarRoot: THREE.Object3D): AvatarRigController {
  // Temporarily sample at origin/identity so captured rest poses are strictly in avatarRoot space
  const savedPos = avatarRoot.position.clone();
  const savedQuat = avatarRoot.quaternion.clone();
  const savedScale = avatarRoot.scale.clone();
  const savedParent = avatarRoot.parent;
  if (savedParent) savedParent.remove(avatarRoot);
  avatarRoot.position.set(0, 0, 0);
  avatarRoot.quaternion.identity();
  avatarRoot.scale.set(1, 1, 1);
  avatarRoot.updateMatrixWorld(true);

  const byName = new Map<string, THREE.Object3D>();
  const skinnedMeshes: THREE.SkinnedMesh[] = [];
  avatarRoot.traverse((obj) => {
    if (obj.name) {
      byName.set(obj.name, obj);
      const san = THREE.PropertyBinding.sanitizeNodeName(obj.name);
      if (san && !byName.has(san)) {
        byName.set(san, obj);
      }
      const stripped = obj.name.replace(/^mixamorig:?/i, '');
      if (stripped && !byName.has(stripped)) {
        byName.set(stripped, obj);
      }
    }
    const sm = obj as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh) {
      sm.frustumCulled = false;
      skinnedMeshes.push(sm);
    }
  });

  // Alias Bip01 sanitized names to canonical bone names so IK and queries work seamlessly
  const isBip01 =
    byName.has('Bip01_Pelvis') || byName.has('Bip01 Pelvis');
  if (isBip01) {
    const bipAliases: ReadonlyArray<readonly [string, string]> = [
      ['Hips', 'Bip01_Pelvis'],
      ['Spine', 'Bip01_Spine'],
      ['Spine1', 'Bip01_Spine1'],
      ['Spine2', 'Bip01_Spine2'],
      ['Neck', 'Bip01_Neck'],
      ['Head', 'Bip01_Head'],
      ['LeftShoulder', 'Bip01_L_Clavicle'],
      ['LeftArm', 'Bip01_L_UpperArm'],
      ['LeftForeArm', 'Bip01_L_Forearm'],
      ['LeftHand', 'Bip01_L_Hand'],
      ['LeftHandMiddle1', 'Bip01_L_Finger1'],
      ['RightShoulder', 'Bip01_R_Clavicle'],
      ['RightArm', 'Bip01_R_UpperArm'],
      ['RightForeArm', 'Bip01_R_Forearm'],
      ['RightHand', 'Bip01_R_Hand'],
      ['RightHandMiddle1', 'Bip01_R_Finger1'],
      ['LeftUpLeg', 'Bip01_L_Thigh'],
      ['LeftLeg', 'Bip01_L_Calf'],
      ['LeftFoot', 'Bip01_L_Foot'],
      ['LeftToeEnd', 'Bip01_L_Toe0'],
      ['RightUpLeg', 'Bip01_R_Thigh'],
      ['RightLeg', 'Bip01_R_Calf'],
      ['RightFoot', 'Bip01_R_Foot'],
      ['RightToeEnd', 'Bip01_R_Toe0'],
    ];
    for (const [canon, bip] of bipAliases) {
      const node = byName.get(bip);
      if (node && !byName.has(canon)) {
        byName.set(canon, node);
      }
    }
  }

  const hips = captureBone(byName, 'Hips', 'Spine');
  const spine = captureBone(byName, 'Spine', 'Spine1');
  const spine1 = captureBone(byName, 'Spine1', 'Spine2');
  const spine2 = captureBone(byName, 'Spine2', 'Neck');
  const neck = captureBone(byName, 'Neck', 'Head');
  const head = captureBone(byName, 'Head', 'HeadEnd');
  const headEnd = captureBone(byName, 'HeadEnd');

  const lShoulder = captureBone(byName, 'LeftShoulder', 'LeftArm');
  const lArm = captureBone(byName, 'LeftArm', 'LeftForeArm');
  const lForeArm = captureBone(byName, 'LeftForeArm', 'LeftHand');
  const lHand = captureBone(byName, 'LeftHand', 'LeftHandMiddle1');
  const lMid1 = byName.get('LeftHandMiddle1') ?? null;

  const rShoulder = captureBone(byName, 'RightShoulder', 'RightArm');
  const rArm = captureBone(byName, 'RightArm', 'RightForeArm');
  const rForeArm = captureBone(byName, 'RightForeArm', 'RightHand');
  const rHand = captureBone(byName, 'RightHand', 'RightHandMiddle1');
  const rMid1 = byName.get('RightHandMiddle1') ?? null;

  const lUpLeg = captureBone(byName, 'LeftUpLeg', 'LeftLeg');
  const lLeg = captureBone(byName, 'LeftLeg', 'LeftFoot');
  const lFoot = captureBone(byName, 'LeftFoot', 'LeftToeEnd');

  const rUpLeg = captureBone(byName, 'RightUpLeg', 'RightLeg');
  const rLeg = captureBone(byName, 'RightLeg', 'RightFoot');
  const rFoot = captureBone(byName, 'RightFoot', 'RightToeEnd');

  // Rest palm normal in model space
  const lHandRestPalm = new THREE.Vector3(0, -1, 0);
  const rHandRestPalm = new THREE.Vector3(0, -1, 0);
  if (lHand) {
    if (isBip01) {
      // In Bip01 A-pose (+Z wrapper), left hand is on +X so palm faces inward (-X, slight -Y)
      lHandRestPalm.set(-1, -0.25, 0).normalize();
    } else {
      lHandRestPalm.set(0, 0, 1).applyQuaternion(lHand.restWorldQuat).normalize();
    }
  }
  if (rHand) {
    if (isBip01) {
      rHandRestPalm.set(1, -0.25, 0).normalize();
    } else {
      rHandRestPalm.set(0, 0, 1).applyQuaternion(rHand.restWorldQuat).normalize();
    }
  }

  const lPalmOffset = (lHand?.length ?? 0.088) * 0.55;
  const rPalmOffset = (rHand?.length ?? 0.088) * 0.55;
  const lArmLen = (lArm?.length ?? 0.255) + (lForeArm?.length ?? 0.235);
  const rArmLen = (rArm?.length ?? 0.255) + (rForeArm?.length ?? 0.235);
  const armReachM = Math.min(lArmLen, rArmLen);

  // Finger bones for rim wrap (supports both Bip01 Finger0..21 and Mixamo Index..Pinky)
  const proximalNames = isBip01
    ? ['Bip01_L_Finger1', 'Bip01_L_Finger2']
    : ['LeftHandIndex1', 'LeftHandMiddle1', 'LeftHandRing1', 'LeftHandPinky1'];
  const distalNames = isBip01
    ? ['Bip01_L_Finger11', 'Bip01_L_Finger21']
    : [
        'LeftHandIndex2',
        'LeftHandMiddle2',
        'LeftHandRing2',
        'LeftHandPinky2',
        'LeftHandIndex3',
        'LeftHandMiddle3',
        'LeftHandRing3',
        'LeftHandPinky3',
      ];
  const rProxNames = isBip01
    ? ['Bip01_R_Finger1', 'Bip01_R_Finger2']
    : ['RightHandIndex1', 'RightHandMiddle1', 'RightHandRing1', 'RightHandPinky1'];
  const rDistNames = isBip01
    ? ['Bip01_R_Finger11', 'Bip01_R_Finger21']
    : [
        'RightHandIndex2',
        'RightHandMiddle2',
        'RightHandRing2',
        'RightHandPinky2',
        'RightHandIndex3',
        'RightHandMiddle3',
        'RightHandRing3',
        'RightHandPinky3',
      ];

  const leftProx = proximalNames
    .map((f) => captureBone(byName, f))
    .filter((b): b is BoneRestInfo => Boolean(b));
  const leftDist = distalNames
    .map((f) => captureBone(byName, f))
    .filter((b): b is BoneRestInfo => Boolean(b));
  const rightProx = rProxNames
    .map((f) => captureBone(byName, f))
    .filter((b): b is BoneRestInfo => Boolean(b));
  const rightDist = rDistNames
    .map((f) => captureBone(byName, f))
    .filter((b): b is BoneRestInfo => Boolean(b));

  const leftThumbs = (isBip01 ? ['Bip01_L_Finger01'] : ['LeftHandThumb2', 'LeftHandThumb3'])
    .map((f) => captureBone(byName, f))
    .filter((b): b is BoneRestInfo => Boolean(b));
  const rightThumbs = (isBip01 ? ['Bip01_R_Finger01'] : ['RightHandThumb2', 'RightHandThumb3'])
    .map((f) => captureBone(byName, f))
    .filter((b): b is BoneRestInfo => Boolean(b));

  const heightM = headEnd?.restWorldPos.y ?? (head ? head.restWorldPos.y + 0.22 : 1.76);
  const hipsHeightM = hips?.restWorldPos.y ?? 0.92;

  // Restore original parent/transform
  avatarRoot.position.copy(savedPos);
  avatarRoot.quaternion.copy(savedQuat);
  avatarRoot.scale.copy(savedScale);
  if (savedParent) savedParent.add(avatarRoot);
  avatarRoot.updateMatrixWorld(true);

  const beginPoseSolve = () => {
    avatarRoot.updateMatrixWorld(true);
    _mRootInv.copy(avatarRoot.matrixWorld).invert();
    avatarRoot.getWorldQuaternion(_qRootInv).invert();
  };

  const getParentModelQuat = (bone: THREE.Object3D, out: THREE.Quaternion) => {
    if (bone.parent) {
      bone.parent.updateMatrixWorld(false);
      bone.parent.getWorldQuaternion(out);
      out.premultiply(_qRootInv);
    } else {
      out.identity();
    }
  };

  const getModelPos = (bone: THREE.Object3D, out: THREE.Vector3) => {
    bone.updateMatrixWorld(true);
    bone.getWorldPosition(out).applyMatrix4(_mRootInv);
  };

  /** Sets a bone's orientation in avatarRoot space to `modelDelta * restWorldQuat`. */
  const setBoneModelDelta = (info: BoneRestInfo | null, modelDelta: THREE.Quaternion) => {
    if (!info) return;
    getParentModelQuat(info.bone, _qParent);
    _qParentInv.copy(_qParent).invert();
    _qTargetWorld.copy(modelDelta).multiply(info.restWorldQuat);
    info.bone.quaternion.copy(_qParentInv).multiply(_qTargetWorld);
    info.bone.updateMatrixWorld(true);
  };

  /** Aims a bone's rest limb axis along `targetDirModel`, with optional axial twist. */
  const aimBoneInModelSpace = (
    info: BoneRestInfo,
    targetDirModel: THREE.Vector3,
    twistRad = 0,
  ) => {
    getParentModelQuat(info.bone, _qParent);
    _qParentInv.copy(_qParent).invert();
    _qSwing.setFromUnitVectors(info.restDirWorld, targetDirModel);
    if (Math.abs(twistRad) > 1e-4) {
      _qTwist.setFromAxisAngle(targetDirModel, twistRad);
      _qSwing.premultiply(_qTwist);
    }
    _qTargetWorld.copy(_qSwing).multiply(info.restWorldQuat);
    info.bone.quaternion.copy(_qParentInv).multiply(_qTargetWorld);
    info.bone.updateMatrixWorld(true);
  };

  /**
   * Orients a hand so its finger axis points along `forwardDir` and its palm normal
   * faces `desiredPalmDir` (toward the steering wheel rim center).
   */
  const orientHandWithPalm = (
    info: BoneRestInfo | null,
    restPalmWorld: THREE.Vector3,
    forwardDir: THREE.Vector3,
    desiredPalmDir: THREE.Vector3,
  ) => {
    if (!info) return;
    getParentModelQuat(info.bone, _qParent);
    _qParentInv.copy(_qParent).invert();
    _qSwing.setFromUnitVectors(info.restDirWorld, forwardDir);

    _vPalmCur.copy(restPalmWorld).applyQuaternion(_qSwing);
    _vPalmCur.addScaledVector(forwardDir, -_vPalmCur.dot(forwardDir));
    _vPerp.copy(desiredPalmDir).addScaledVector(forwardDir, -desiredPalmDir.dot(forwardDir));

    if (_vPalmCur.lengthSq() > 1e-5 && _vPerp.lengthSq() > 1e-5) {
      _vPalmCur.normalize();
      _vPerp.normalize();
      _vCross.crossVectors(_vPalmCur, _vPerp);
      const rawTwist = Math.atan2(_vCross.dot(forwardDir), _vPalmCur.dot(_vPerp));
      // Permanently clamp axial wrist twist so hands can NEVER flip backward
      const twist = Math.max(-1.55, Math.min(1.55, rawTwist));
      _qTwist.setFromAxisAngle(forwardDir, twist);
      _qSwing.premultiply(_qTwist);
    }

    _qTargetWorld.copy(_qSwing).multiply(info.restWorldQuat);
    info.bone.quaternion.copy(_qParentInv).multiply(_qTargetWorld);
    info.bone.updateMatrixWorld(true);
  };

  const solveLimb = (
    upper: BoneRestInfo | null,
    lower: BoneRestInfo | null,
    target: THREE.Vector3,
    pole: THREE.Vector3,
    upperTwist = 0,
    lowerTwist = 0,
  ) => {
    if (!upper || !lower) return;
    getModelPos(upper.bone, _vRoot);
    solveTwoBoneMidpoint(_vRoot, target, pole, upper.length, lower.length, _vMid, _vB);
    _vDir1.subVectors(_vMid, _vRoot).normalize();
    aimBoneInModelSpace(upper, _vDir1, upperTwist);
    getModelPos(lower.bone, _vC);
    _vDir2.subVectors(_vB, _vC);
    if (_vDir2.lengthSq() > 1e-6) {
      _vDir2.normalize();
      aimBoneInModelSpace(lower, _vDir2, lowerTwist);
    }
  };

  /**
   * On VALID skeletons, both Left and Right finger bones have +Y along the finger,
   * +Z pointing toward the palm (-Y in T-pose), and +X such that X x Y = Z.
   * Positive rotation around local +X curls all fingers cleanly inward toward the palm.
   */
  const curlAxis = isBip01 ? _axisY : _axisX;
  const setFingerCurl = (
    prox: BoneRestInfo[],
    dist: BoneRestInfo[],
    thumbs: BoneRestInfo[],
    proxRad: number,
    distRad: number,
    thumbRad: number,
  ) => {
    const sign = isBip01 ? 0.6 : 1;
    if (prox.length > 0) {
      _qDelta.setFromAxisAngle(curlAxis, proxRad * sign);
      for (let i = 0; i < prox.length; i++) {
        prox[i].bone.quaternion.copy(prox[i].restLocalQuat).multiply(_qDelta);
      }
    }
    if (dist.length > 0) {
      _qDelta.setFromAxisAngle(curlAxis, distRad * sign);
      for (let i = 0; i < dist.length; i++) {
        dist[i].bone.quaternion.copy(dist[i].restLocalQuat).multiply(_qDelta);
      }
    }
    if (thumbs.length > 0) {
      _qDelta.setFromAxisAngle(curlAxis, thumbRad * sign);
      for (let i = 0; i < thumbs.length; i++) {
        thumbs[i].bone.quaternion.copy(thumbs[i].restLocalQuat).multiply(_qDelta);
      }
    }
  };

  const refreshSkeletons = () => {
    avatarRoot.updateMatrixWorld(true);
    for (let i = 0; i < skinnedMeshes.length; i++) {
      skinnedMeshes[i].skeleton?.update();
    }
  };

  const applyStandingIdle = (elapsed: number) => {
    beginPoseSolve();
    const breath = Math.sin(elapsed * 1.85);
    const sway = Math.sin(elapsed * 0.72);
    const lookY = Math.sin(elapsed * 0.55) * 0.14;
    const lookX = Math.sin(elapsed * 0.9 + 1.1) * 0.03;

    if (hips) {
      hips.bone.position.set(
        hips.restLocalPos.x + sway * 0.012,
        hips.restLocalPos.y - 0.01 + breath * 0.004,
        hips.restLocalPos.z,
      );
      _eulerTmp.set(0.01, -0.04 + sway * 0.025, sway * 0.02);
      _qDelta.setFromEuler(_eulerTmp);
      setBoneModelDelta(hips, _qDelta);
    }

    _eulerTmp.set(-0.01 + breath * 0.012, 0.02, -sway * 0.01);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(spine, _qDelta);

    _eulerTmp.set(-0.015 + breath * 0.018, 0.02, -sway * 0.012);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(spine1, _qDelta);

    _eulerTmp.set(-0.01 + breath * 0.02, 0.03, -sway * 0.008);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(spine2, _qDelta);

    _qDelta.setFromAxisAngle(_axisZ, -0.10 + breath * 0.015);
    setBoneModelDelta(lShoulder, _qDelta);
    _qDelta.setFromAxisAngle(_axisZ, 0.10 - breath * 0.015);
    setBoneModelDelta(rShoulder, _qDelta);

    _eulerTmp.set(lookX * 0.4, lookY * 0.45, 0);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(neck, _qDelta);

    _eulerTmp.set(lookX, lookY, Math.sin(elapsed * 0.42) * 0.025);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(head, _qDelta);

    const hipY = hipsHeightM;
    _vTarget.set(0.24 + sway * 0.01, hipY - 0.06 + breath * 0.008, 0.07);
    _vPole.set(0.42, hipY + 0.24, -0.22);
    solveLimb(lArm, lForeArm, _vTarget, _vPole, 0.18, 0.12);
    if (lHand) {
      _vDir1.set(-0.08, -0.96, 0.24).normalize();
      _vPalmDesL.set(-0.95, 0.05, 0.25).normalize();
      orientHandWithPalm(lHand, lHandRestPalm, _vDir1, _vPalmDesL);
    }

    _vTarget.set(-0.24 + sway * 0.01, hipY - 0.06 + breath * 0.008, 0.07);
    _vPole.set(-0.42, hipY + 0.24, -0.22);
    solveLimb(rArm, rForeArm, _vTarget, _vPole, -0.18, -0.12);
    if (rHand) {
      _vDir1.set(0.08, -0.96, 0.24).normalize();
      _vPalmDesR.set(0.95, 0.05, 0.25).normalize();
      orientHandWithPalm(rHand, rHandRestPalm, _vDir1, _vPalmDesR);
    }

    setFingerCurl(leftProx, leftDist, leftThumbs, 0.22, 0.30, 0.12);
    setFingerCurl(rightProx, rightDist, rightThumbs, 0.22, 0.30, 0.12);

    _vTarget.set(0.115, 0.095, 0.045);
    _vPole.set(0.14, 0.52, 0.55);
    solveLimb(lUpLeg, lLeg, _vTarget, _vPole, 0, 0);
    if (lFoot) {
      _qDelta.setFromEuler(_eulerTmp.set(0, 0.10, 0));
      setBoneModelDelta(lFoot, _qDelta);
    }

    _vTarget.set(-0.115, 0.095, -0.025);
    _vPole.set(-0.14, 0.52, 0.55);
    solveLimb(rUpLeg, rLeg, _vTarget, _vPole, 0, 0);
    if (rFoot) {
      _qDelta.setFromEuler(_eulerTmp.set(0, -0.12, 0));
      setBoneModelDelta(rFoot, _qDelta);
    }

    refreshSkeletons();
  };

  const applyTorsoChain = (
    bounceY: number,
    breath: number,
    steerNorm: number,
    torsoPitch: number,
    torsoRoll: number,
    headPitch: number,
    headRoll: number,
    headYawExtra: number,
    revShiverX: number,
    revShiverZ: number,
    isReversing: boolean,
    isRhd: boolean,
    clampedSteer: number,
    reachLeanFwd: number,
  ) => {
    // Progressive wave from pelvis -> lower spine -> chest -> upper torso -> neck -> head
    // Note: setBoneModelDelta sets absolute model-space orientation (not cumulative).
    const p = torsoPitch + reachLeanFwd;
    const r = torsoRoll;
    // Turning right (steerNorm > 0): upper chest yaws gently right (-Y) so left arm reaches 12 o'clock easily
    const chestYaw = -steerNorm * 0.13;

    if (hips) {
      hips.bone.position.set(
        r * -0.028,
        hipsHeightM + bounceY,
        reachLeanFwd * 0.04,
      );
      _eulerTmp.set(-0.04 + p * 0.18 + revShiverX * 0.25, chestYaw * 0.15, r * 0.22 + revShiverZ * 0.2);
      _qDelta.setFromEuler(_eulerTmp);
      setBoneModelDelta(hips, _qDelta);
    }

    _eulerTmp.set(
      -0.06 + p * 0.48 + breath * 0.008 + revShiverX * 0.45,
      chestYaw * 0.4,
      r * 0.52 + revShiverZ * 0.45,
    );
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(spine, _qDelta);

    _eulerTmp.set(
      -0.06 + p * 0.78 + breath * 0.012 + revShiverX * 0.7,
      chestYaw * 0.72,
      r * 0.80 + revShiverZ * 0.7,
    );
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(spine1, _qDelta);

    _eulerTmp.set(
      -0.04 + p * 1.0 + breath * 0.015 + revShiverX,
      chestYaw,
      r * 1.0 + revShiverZ,
    );
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(spine2, _qDelta);

    // Reverse glance looks toward cabin center (+X for RHD, -X for LHD)
    const targetHeadYaw = isReversing
      ? (isRhd ? 0.54 : -0.54) - clampedSteer * 0.22
      : -clampedSteer * 0.46 + headYawExtra;

    _eulerTmp.set(
      -0.02 + p * 0.45 + headPitch * 0.52 + revShiverX * 0.85,
      chestYaw * 0.4 + targetHeadYaw * 0.48,
      r * 0.55 + headRoll * 0.48 + revShiverZ * 0.85,
    );
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(neck, _qDelta);

    _eulerTmp.set(
      0.02 + headPitch + revShiverX * 1.15,
      targetHeadYaw,
      headRoll - clampedSteer * 0.05 + revShiverZ * 1.15,
    );
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(head, _qDelta);

    // Forward shoulder protraction + dynamic steering reach (outer shoulder pushes slightly forward/up)
    const lReach = Math.max(0, steerNorm);
    const rReach = Math.max(0, -steerNorm);
    _eulerTmp.set(
      0.05 + p * 0.22,
      -0.22 - lReach * 0.14 + rReach * 0.04,
      -0.05 + lReach * 0.06 + r * 0.35,
    );
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(lShoulder, _qDelta);

    _eulerTmp.set(
      0.05 + p * 0.22,
      0.22 + rReach * 0.14 - lReach * 0.04,
      0.05 - rReach * 0.06 + r * 0.35,
    );
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(rShoulder, _qDelta);
  };

  const applySeatedDrive = (
    steerRad: number,
    elapsed: number,
    wheelCenterInAvatar: THREE.Vector3,
    wheelRadius: number,
    floorYInAvatar: number,
    footForwardMaxZ: number,
    isReversing = false,
    opts?: SeatedDrivePoseOptions,
  ) => {
    beginPoseSolve();
    const clampedSteer = Math.max(-0.75, Math.min(0.75, steerRad));
    const wheelSpin = computeSteeringWheelSpinRad(clampedSteer);
    const steerNorm = Math.max(-1, Math.min(1, wheelSpin / 1.48));
    const wheelTilt = opts?.wheelTiltRad ?? 0.36;
    const isRhd = opts?.isRhd ?? false;

    const bounceY = opts?.bounceY ?? 0;
    const torsoPitch = opts?.torsoPitch ?? 0;
    const torsoRoll = opts?.torsoRoll ?? -clampedSteer * 0.06;
    const headPitch = opts?.headPitch ?? 0;
    const headRoll = opts?.headRoll ?? -clampedSteer * 0.04;
    const headYawExtra = opts?.headYaw ?? 0;
    const throttle = opts?.throttle ?? 0;
    const isBraking = opts?.isBraking ?? false;
    const revVibe = opts?.revVibe ?? 0;

    const breath = Math.sin(elapsed * 2.1);
    const revShiverX = revVibe > 0.001 ? Math.sin(elapsed * 38.0) * 0.012 * revVibe : 0;
    const revShiverZ = revVibe > 0.001 ? Math.cos(elapsed * 31.0) * 0.010 * revVibe : 0;

    // 1. Apply torso + head + shoulder pose
    applyTorsoChain(
      bounceY,
      breath,
      steerNorm,
      torsoPitch,
      torsoRoll,
      headPitch,
      headRoll,
      headYawExtra,
      revShiverX,
      revShiverZ,
      isReversing,
      isRhd,
      clampedSteer,
      0,
    );

    // 2. Resolve exact 9-o'clock (left) and 3-o'clock (right) steering-wheel rim targets
    const cosT = Math.cos(wheelTilt);
    const sinT = Math.sin(wheelTilt);
    const cosS = Math.cos(wheelSpin);
    const sinS = Math.sin(wheelSpin);
    _vColFwd.set(0, -sinT, cosT).normalize();

    if (opts?.gripLeftAvatar && opts?.gripRightAvatar) {
      _vGripL.copy(opts.gripLeftAvatar);
      _vGripR.copy(opts.gripRightAvatar);
    } else {
      // Avatar faces +Z, +X left, -X right.
      // Steer RIGHT (wheelSpin > 0): left grip (+r, 0) rotates UP (+Y) and slightly forward (+Z).
      const lx = wheelRadius * cosS;
      const ly = wheelRadius * sinS;
      _vGripL.set(
        wheelCenterInAvatar.x + lx,
        wheelCenterInAvatar.y + ly * cosT,
        wheelCenterInAvatar.z + ly * sinT,
      );
      _vGripR.set(
        wheelCenterInAvatar.x - lx,
        wheelCenterInAvatar.y - ly * cosT,
        wheelCenterInAvatar.z - ly * sinT,
      );
    }

    // 3. Compute hand forward & wrist target so PALM center lands squarely on the steering rim
    const computeHandTargets = () => {
      if (lArm) getModelPos(lArm.bone, _vRootL);
      else _vRootL.set(0.17, hipsHeightM + 0.43, 0.02);
      if (rArm) getModelPos(rArm.bone, _vRootR);
      else _vRootR.set(-0.17, hipsHeightM + 0.43, 0.02);

      // Permanently clamp steering rim targets strictly IN FRONT of shoulder plane
      const minFrontZL = _vRootL.z + 0.14;
      const minFrontZR = _vRootR.z + 0.14;
      if (_vGripL.z < minFrontZL) _vGripL.z = minFrontZL;
      if (_vGripR.z < minFrontZR) _vGripR.z = minFrontZR;
      _vGripL.x = Math.max(-0.42, Math.min(0.46, _vGripL.x));
      _vGripR.x = Math.max(-0.46, Math.min(0.42, _vGripR.x));

      // Blend cabin-side hand onto the center console gear shifter during gear changes
      const shiftAmt = Math.max(0, Math.min(1, opts?.shiftProgress ?? 0));
      if (shiftAmt > 0.01) {
        const shiftX = opts?.shiftTargetAvatar?.x ?? (isRhd ? 0.30 : -0.30);
        const shiftY = opts?.shiftTargetAvatar?.y ?? hipsHeightM + 0.08;
        const shiftZ = Math.max(
          (isRhd ? _vRootL.z : _vRootR.z) + 0.22,
          opts?.shiftTargetAvatar?.z ?? 0.29,
        );
        if (isRhd) {
          _vGripL.set(
            THREE.MathUtils.lerp(_vGripL.x, shiftX, shiftAmt),
            THREE.MathUtils.lerp(_vGripL.y, shiftY, shiftAmt),
            THREE.MathUtils.lerp(_vGripL.z, shiftZ, shiftAmt),
          );
        } else {
          _vGripR.set(
            THREE.MathUtils.lerp(_vGripR.x, shiftX, shiftAmt),
            THREE.MathUtils.lerp(_vGripR.y, shiftY, shiftAmt),
            THREE.MathUtils.lerp(_vGripR.z, shiftZ, shiftAmt),
          );
        }
      }

      // Left hand
      _vDir1.subVectors(_vGripL, _vRootL);
      if (_vDir1.lengthSq() > 1e-6) _vDir1.normalize();
      else _vDir1.set(0, 0, 1);
      _vInward.subVectors(wheelCenterInAvatar, _vGripL);
      if (_vInward.lengthSq() > 1e-6) _vInward.normalize();
      else _vInward.set(-1, 0, 0);
      _vHandFwdL
        .copy(_vDir1)
        .multiplyScalar(0.68)
        .addScaledVector(_vColFwd, 0.32)
        .normalize();
      _vPalmDesL
        .copy(_vInward)
        .multiplyScalar(0.88)
        .addScaledVector(_vColFwd, -0.12)
        .normalize();
      _vWristL.copy(_vGripL).addScaledVector(_vHandFwdL, -lPalmOffset);
      if (_vWristL.z < minFrontZL) _vWristL.z = minFrontZL;

      // Right hand
      _vDir1.subVectors(_vGripR, _vRootR);
      if (_vDir1.lengthSq() > 1e-6) _vDir1.normalize();
      else _vDir1.set(0, 0, 1);
      _vInward.subVectors(wheelCenterInAvatar, _vGripR);
      if (_vInward.lengthSq() > 1e-6) _vInward.normalize();
      else _vInward.set(1, 0, 0);
      _vHandFwdR
        .copy(_vDir1)
        .multiplyScalar(0.68)
        .addScaledVector(_vColFwd, 0.32)
        .normalize();
      _vPalmDesR
        .copy(_vInward)
        .multiplyScalar(0.88)
        .addScaledVector(_vColFwd, -0.12)
        .normalize();
      _vWristR.copy(_vGripR).addScaledVector(_vHandFwdR, -rPalmOffset);
      if (_vWristR.z < minFrontZR) _vWristR.z = minFrontZR;
    };

    computeHandTargets();

    // 4. Reach-assist: during extreme hard launch/bump + full steering lock, lean chest slightly
    //    forward so BOTH palms remain mathematically locked onto the rim (never pulled short).
    const needL = _vRootL.distanceTo(_vWristL) - (lArmLen - 0.018);
    const needR = _vRootR.distanceTo(_vWristR) - (rArmLen - 0.018);
    const shortfall = Math.max(needL, needR);
    if (shortfall > 0.002) {
      const reachLean = Math.min(0.42, shortfall * 2.35);
      applyTorsoChain(
        bounceY,
        breath,
        steerNorm,
        torsoPitch,
        torsoRoll,
        headPitch,
        headRoll,
        headYawExtra,
        revShiverX,
        revShiverZ,
        isReversing,
        isRhd,
        clampedSteer,
        reachLean,
      );
      computeHandTargets();
    }

    // 5. Solve both arms via 2-bone IK with natural downward-outward-forward elbows inside the cabin
    _vPole.set(
      0.40 + Math.max(0, -steerNorm) * 0.06,
      hipsHeightM + 0.14 + Math.max(0, steerNorm) * 0.08 + bounceY * 0.5,
      Math.max(_vRootL.z + 0.10, 0.16),
    );
    solveLimb(lArm, lForeArm, _vWristL, _vPole, 0.14, 0.08);
    orientHandWithPalm(lHand, lHandRestPalm, _vHandFwdL, _vPalmDesL);

    _vPole.set(
      -0.40 - Math.max(0, steerNorm) * 0.06,
      hipsHeightM + 0.14 + Math.max(0, -steerNorm) * 0.08 + bounceY * 0.5,
      Math.max(_vRootR.z + 0.10, 0.16),
    );
    solveLimb(rArm, rForeArm, _vWristR, _vPole, -0.14, -0.08);
    orientHandWithPalm(rHand, rHandRestPalm, _vHandFwdR, _vPalmDesR);

    // 6. Firm inward finger wrap around the steering wheel rim (relaxed palm on shifter during gear change)
    const shiftCup = Math.max(0, Math.min(1, opts?.shiftProgress ?? 0));
    setFingerCurl(
      leftProx,
      leftDist,
      leftThumbs,
      isRhd ? THREE.MathUtils.lerp(0.92, 0.58, shiftCup) : 0.92,
      isRhd ? THREE.MathUtils.lerp(1.08, 0.72, shiftCup) : 1.08,
      0.42,
    );
    setFingerCurl(
      rightProx,
      rightDist,
      rightThumbs,
      !isRhd ? THREE.MathUtils.lerp(0.92, 0.58, shiftCup) : 0.92,
      !isRhd ? THREE.MathUtils.lerp(1.08, 0.72, shiftCup) : 1.08,
      0.42,
    );

    // 7. Legs folded cleanly on seat cushion & feet on pedals behind firewall
    const maxFootZ = Math.min(0.60, Math.max(0.32, footForwardMaxZ));
    const footY = Math.max(floorYInAvatar + 0.05, hipsHeightM - 0.34);

    _vFootL.set(0.11, footY, maxFootZ - 0.02);
    _vPole.set(0.16, hipsHeightM + 0.24, 0.56);
    solveLimb(lUpLeg, lLeg, _vFootL, _vPole, 0, 0);
    if (lFoot) {
      _eulerTmp.set(-0.34, 0.04, 0);
      _qDelta.setFromEuler(_eulerTmp);
      setBoneModelDelta(lFoot, _qDelta);
    }

    const rFootX = isBraking ? -0.045 : -0.115;
    const rFootZ = maxFootZ + (isBraking ? 0.028 : throttle * 0.032);
    const rAnklePitch = isBraking ? -0.14 : -0.32 + throttle * 0.22;
    _vFootR.set(rFootX, footY + (isBraking ? 0.015 : 0), Math.min(0.62, rFootZ));
    _vPole.set(isBraking ? -0.09 : -0.15, hipsHeightM + 0.24, 0.56);
    solveLimb(rUpLeg, rLeg, _vFootR, _vPole, 0, 0);
    if (rFoot) {
      _eulerTmp.set(rAnklePitch, isBraking ? 0.04 : -0.04, 0);
      _qDelta.setFromEuler(_eulerTmp);
      setBoneModelDelta(rFoot, _qDelta);
    }

    refreshSkeletons();
  };

  const getBoneModelPosition = (name: string, out: THREE.Vector3): boolean => {
    const bone = byName.get(name);
    if (!bone) return false;
    avatarRoot.updateMatrixWorld(true);
    _mRootInv.copy(avatarRoot.matrixWorld).invert();
    bone.getWorldPosition(out).applyMatrix4(_mRootInv);
    return true;
  };

  const getPalmModelPosition = (side: 'left' | 'right', out: THREE.Vector3): boolean => {
    const hand = side === 'left' ? lHand?.bone : rHand?.bone;
    const mid = side === 'left' ? lMid1 : rMid1;
    if (!hand) return false;
    avatarRoot.updateMatrixWorld(true);
    _mRootInv.copy(avatarRoot.matrixWorld).invert();
    hand.getWorldPosition(out).applyMatrix4(_mRootInv);
    if (mid) {
      mid.getWorldPosition(_vA).applyMatrix4(_mRootInv);
      out.lerp(_vA, 0.55);
    }
    return true;
  };

  const applySeatedPassenger = (
    elapsed: number,
    floorYInAvatar: number,
    footForwardMaxZ: number,
    opts?: {
      bounceY?: number;
      torsoPitch?: number;
      torsoRoll?: number;
      headPitch?: number;
      headRoll?: number;
    },
  ) => {
    beginPoseSolve();
    const breath = Math.sin(elapsed * 1.9);
    const bounceY = opts?.bounceY ?? 0;
    const p = opts?.torsoPitch ?? 0;
    const r = opts?.torsoRoll ?? 0;

    if (hips) {
      hips.bone.position.set(0, hipsHeightM + bounceY, 0);
      setBoneModelDelta(hips, _qDelta.setFromEuler(_eulerTmp.set(-0.04 + p * 0.2, 0, r * 0.2)));
    }
    setBoneModelDelta(spine, _qDelta.setFromEuler(_eulerTmp.set(-0.05 + p * 0.5 + breath * 0.01, 0, r * 0.5)));
    setBoneModelDelta(spine1, _qDelta.setFromEuler(_eulerTmp.set(-0.04 + p * 0.8 + breath * 0.015, 0, r * 0.8)));
    setBoneModelDelta(spine2, _qDelta.setFromEuler(_eulerTmp.set(-0.03 + p + breath * 0.018, 0, r)));
    setBoneModelDelta(neck, _qDelta.setFromEuler(_eulerTmp.set(0, Math.sin(elapsed * 0.45) * 0.08, 0)));
    setBoneModelDelta(head, _qDelta.setFromEuler(_eulerTmp.set(0.02 + (opts?.headPitch ?? 0), Math.sin(elapsed * 0.45) * 0.14, opts?.headRoll ?? 0)));

    setBoneModelDelta(lShoulder, _qDelta.setFromEuler(_eulerTmp.set(0.03, -0.1, -0.06)));
    setBoneModelDelta(rShoulder, _qDelta.setFromEuler(_eulerTmp.set(0.03, 0.1, 0.06)));

    // Hands resting naturally on thighs/lap
    _vTarget.set(0.16, hipsHeightM + 0.08 + bounceY, 0.28);
    _vPole.set(0.32, hipsHeightM + 0.14, 0.08);
    solveLimb(lArm, lForeArm, _vTarget, _vPole, 0.1, 0.05);
    orientHandWithPalm(lHand, lHandRestPalm, _vDir1.set(-0.15, -0.35, 0.92).normalize(), _vPalmDesL.set(0, -1, 0.1).normalize());

    _vTarget.set(-0.16, hipsHeightM + 0.08 + bounceY, 0.28);
    _vPole.set(-0.32, hipsHeightM + 0.14, 0.08);
    solveLimb(rArm, rForeArm, _vTarget, _vPole, -0.1, -0.05);
    orientHandWithPalm(rHand, rHandRestPalm, _vDir1.set(0.15, -0.35, 0.92).normalize(), _vPalmDesR.set(0, -1, 0.1).normalize());

    setFingerCurl(leftProx, leftDist, leftThumbs, 0.35, 0.45, 0.18);
    setFingerCurl(rightProx, rightDist, rightThumbs, 0.35, 0.45, 0.18);

    const maxFootZ = Math.min(0.58, Math.max(0.32, footForwardMaxZ));
    const footY = Math.max(floorYInAvatar + 0.05, hipsHeightM - 0.34);
    _vFootL.set(0.11, footY, maxFootZ - 0.02);
    _vPole.set(0.15, hipsHeightM + 0.24, 0.56);
    solveLimb(lUpLeg, lLeg, _vFootL, _vPole, 0, 0);
    if (lFoot) setBoneModelDelta(lFoot, _qDelta.setFromEuler(_eulerTmp.set(-0.25, 0.06, 0)));

    _vFootR.set(-0.11, footY, maxFootZ - 0.02);
    _vPole.set(-0.15, hipsHeightM + 0.24, 0.56);
    solveLimb(rUpLeg, rLeg, _vFootR, _vPole, 0, 0);
    if (rFoot) setBoneModelDelta(rFoot, _qDelta.setFromEuler(_eulerTmp.set(-0.25, -0.06, 0)));

    refreshSkeletons();
  };

  // Start in natural standing idle immediately (never leaves a T-pose frame)
  applyStandingIdle(0);

  return {
    root: avatarRoot,
    heightM,
    hipsHeightM,
    armReachM,
    applyStandingIdle,
    applySeatedPassenger,
    applySeatedDrive,
    getBoneModelPosition,
    getPalmModelPosition,
  };
}

// ---------------------------------------------------------------------------
// Automatic cabin seat computation & live suspension-driven seated driver mount
// ---------------------------------------------------------------------------
export interface CabinSeatSpec {
  /** Driver hip position in chassisGroup local space (car faces -Z) */
  hipPos: THREE.Vector3;
  /** Steering wheel rim center in chassisGroup local space */
  wheelCenter: THREE.Vector3;
  /** Uniform avatar scale in chassisGroup local space */
  avatarScale: number;
  /** Steering wheel rim radius in avatar-local meters (1.0x human scale) */
  wheelRadiusAvatar: number;
  /** Steering wheel column tilt toward driver (radians) */
  wheelTiltRad: number;
  /** Floor Y in avatar-local meters */
  floorYAvatar: number;
  /** Max forward foot Z in avatar-local meters (behind firewall / engine bay) */
  footForwardMaxZAvatar: number;
  /** Right-hand drive flag (e.g. JDM Honda Civic Type R FD2) */
  isRhd: boolean;
}

export interface ComputeCabinSeatInput {
  vehicleId: string;
  carUnitScale: number;
  chassisMin: THREE.Vector3;
  chassisMax: THREE.Vector3;
  steeringWheelLocalPos?: THREE.Vector3 | null;
  wheelRadiusChassis?: number;
  steeringWheelTiltRad?: number;
  frontAxleZ: number;
  rearAxleZ: number;
}

/**
 * Computes seated driver placement in `chassisGroup` local space (car faces -Z) so the
 * driver sits comfortably close enough for both palms to stay locked on the steering rim
 * at full 85° turn while keeping the head safely below the roof and feet behind the firewall.
 */
export function computeCabinSeatSpec(input: ComputeCabinSeatInput): CabinSeatSpec {
  const s = Math.max(0.8, Math.min(2.0, input.carUnitScale));
  const width = Math.max(1.4 * s, Math.min(2.45 * s, input.chassisMax.x - input.chassisMin.x));
  const height = Math.max(1.22 * s, Math.min(1.85 * s, input.chassisMax.y - input.chassisMin.y));
  const length = Math.max(3.4 * s, Math.min(6.2 * s, input.chassisMax.z - input.chassisMin.z));
  const centerX = (input.chassisMin.x + input.chassisMax.x) * 0.5;
  const centerZ = (input.chassisMin.z + input.chassisMax.z) * 0.5;
  const roofY = input.chassisMax.y;
  const floorY = input.chassisMin.y + 0.14 * s;
  const firewallZ = Math.min(input.frontAxleZ + 0.60 * s, centerZ - 0.18 * length);

  let swX = centerX - 0.21 * width;
  let swY = input.chassisMin.y + 0.60 * height;
  let swZ = centerZ - 0.08 * length;

  if (input.steeringWheelLocalPos) {
    swX = input.steeringWheelLocalPos.x;
    swY = input.steeringWheelLocalPos.y;
    swZ = input.steeringWheelLocalPos.z;
    const maxLat = width * 0.34;
    if (Math.abs(swX - centerX) > maxLat) {
      swX = centerX + Math.sign(swX - centerX) * (width * 0.21);
    }
    if (swY < floorY + 0.35 * s || swY > roofY - 0.20 * s) {
      swY = input.chassisMin.y + 0.60 * height;
    }
  } else if (input.vehicleId.includes('dodge_challenger')) {
    swX = centerX - 0.39 * s;
    swY = input.chassisMin.y + 0.86 * s;
    swZ = centerZ - 0.27 * s;
  } else if (input.vehicleId.includes('honda_civic')) {
    swX = centerX + 0.355 * s;
    swY = input.chassisMin.y + 0.82 * s;
    swZ = centerZ - 0.42 * s;
  } else if (input.vehicleId.includes('bmw_m2')) {
    swX = centerX - 0.375 * s;
    swY = input.chassisMin.y + 0.879 * s;
    swZ = centerZ - 0.188 * s;
  }

  const isRhd = swX - centerX > 0.05 * s;

  // 0.85x scale gives authentic sports-car human proportions while clearing low rooflines
  const avatarScale = s * 0.85;
  // Upper body from hips to crown is ~0.79m on tallest male avatar; keep ~9cm headroom for bounce
  const maxHipYForRoof = roofY - 0.79 * avatarScale - 0.09 * s;
  const idealHipY = Math.max(floorY + 0.16 * s, swY - 0.31 * s);
  const hipY = Math.max(floorY + 0.14 * s, Math.min(idealHipY, maxHipYForRoof));

  // Seat close enough that both hands comfortably reach 9-and-3 and 12-o'clock at full 85° turn
  const hipZ = Math.min(input.rearAxleZ - 0.34 * s, swZ + 0.30 * s);

  const hipPos = new THREE.Vector3(swX, hipY, hipZ);
  const wheelCenter = new THREE.Vector3(swX, swY, swZ);

  const wheelRadiusChassis = input.wheelRadiusChassis ?? 0.172 * s;
  const wheelRadiusAvatar = Math.max(0.16, Math.min(0.24, wheelRadiusChassis / avatarScale));
  const wheelTiltRad = Math.max(0.18, Math.min(0.62, input.steeringWheelTiltRad ?? 0.36));

  const footForwardDistChassis = Math.max(0.28 * s, hipZ - firewallZ);
  const footForwardMaxZAvatar = Math.min(0.58, footForwardDistChassis / avatarScale);
  const floorYAvatar = 0.96 - Math.max(0.18 * s, hipY - floorY) / avatarScale;

  return {
    hipPos,
    wheelCenter,
    avatarScale,
    wheelRadiusAvatar,
    wheelTiltRad,
    floorYAvatar,
    footForwardMaxZAvatar,
    isRhd,
  };
}

export interface DriverDynamicsState {
  steerRad: number;
  elapsed: number;
  dt?: number;
  chassisPitch?: number;
  chassisRoll?: number;
  chassisBounceY?: number;
  shockOffsets?: readonly [number, number, number, number] | null;
  lonAccel?: number;
  latAccel?: number;
  speedMs?: number;
  throttle?: number;
  isBraking?: boolean;
  idleVibration?: number;
  rpm01?: number;
  airHeightM?: number;
  isReversing?: boolean;
  isFlipped?: boolean;
  /** Current gear label (changes trigger the real gear-shift hand reach animation) */
  gearLabel?: string;
  /** Live 9-o'clock (driver left) rim grip in chassisGroup local space */
  rimGripLeftChassis?: THREE.Vector3 | null;
  /** Live 3-o'clock (driver right) rim grip in chassisGroup local space */
  rimGripRightChassis?: THREE.Vector3 | null;
}

export interface DriverSecondaryMotionSnapshot {
  bounceY: number;
  torsoPitch: number;
  torsoRoll: number;
  headPitch: number;
  headRoll: number;
  revVibe: number;
}

/**
 * Pure spring-damper secondary-motion solver that translates live car suspension,
 * bumps, landings, bounce mode, acceleration/braking, cornering G-forces, and engine
 * revving into a lively pelvis -> chest -> head wave with progressive phase lag.
 */
export interface DriverSecondaryMotionState {
  bouncePos: number;
  bounceVel: number;
  pitchPos: number;
  pitchVel: number;
  rollPos: number;
  rollVel: number;
  headPitchPos: number;
  headPitchVel: number;
  headRollPos: number;
  headRollVel: number;
  prevBounceY: number;
  prevShockAvg: number;
  prevAirHeightM: number;
  prevRpm01: number;
  initialized: boolean;
}

export function createDriverSecondaryMotionState(): DriverSecondaryMotionState {
  return {
    bouncePos: 0,
    bounceVel: 0,
    pitchPos: 0,
    pitchVel: 0,
    rollPos: 0,
    rollVel: 0,
    headPitchPos: 0,
    headPitchVel: 0,
    headRollPos: 0,
    headRollVel: 0,
    prevBounceY: 0,
    prevShockAvg: 0,
    prevAirHeightM: 0,
    prevRpm01: 0,
    initialized: false,
  };
}

function clampVal(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function stepDriverSecondaryMotion(
  st: DriverSecondaryMotionState,
  input: DriverDynamicsState,
  dt: number,
  out: DriverSecondaryMotionSnapshot,
): void {
  const safeDt = clampVal(dt, 0, 0.05);
  const bounceY = input.chassisBounceY ?? 0;
  const shocks = input.shockOffsets;
  const shockAvg = shocks ? (shocks[0] + shocks[1] + shocks[2] + shocks[3]) * 0.25 : 0;
  const shockRollDiff = shocks ? (shocks[0] + shocks[2] - (shocks[1] + shocks[3])) * 0.5 : 0;
  const shockPitchDiff = shocks ? (shocks[0] + shocks[1] - (shocks[2] + shocks[3])) * 0.5 : 0;
  const airHeightM = input.airHeightM ?? 0;
  const rpm01 = clampVal(input.rpm01 ?? 0, 0, 1);

  if (!st.initialized) {
    st.initialized = true;
    st.prevBounceY = bounceY;
    st.prevShockAvg = shockAvg;
    st.prevAirHeightM = airHeightM;
    st.prevRpm01 = rpm01;
  }

  if (safeDt > 1e-4) {
    const dBounce = bounceY - st.prevBounceY;
    const dShock = shockAvg - st.prevShockAvg;
    const dAir = airHeightM - st.prevAirHeightM;
    const dRpm = rpm01 - st.prevRpm01;

    // Upward chassis heave/bump compresses the driver downward into the seat, then rebounds
    const vertJolt = clampVal(dBounce * 1.15 + dShock * 0.85, -0.22, 0.22);
    st.bounceVel -= vertJolt * 18.0;
    st.pitchVel += vertJolt * 2.4;

    // Landing from a jump triggers a crisp compression dip & forward head nod
    if (st.prevAirHeightM > 0.14 && dAir < -0.02) {
      const impact = clampVal(-dAir / safeDt, 0, 14);
      st.bounceVel -= impact * 0.14;
      st.pitchVel += impact * 0.22;
      st.headPitchVel += impact * 0.34;
    }

    // Sharp throttle/rev blip kicks torso gently back into seat & gives subtle engine torque rock
    if (dRpm > 0.015) {
      const kick = clampVal(dRpm * 6.5, 0, 1.4);
      st.pitchVel -= kick * 0.55;
      st.rollVel -= kick * 0.28;
    }

    // Target longitudinal pitch: accel -> lean back (-X), braking -> pitch forward (+X)
    const lonAccel = input.lonAccel ?? 0;
    const chassisPitch = input.chassisPitch ?? 0;
    const targetPitch = clampVal(
      -lonAccel * 0.015 -
        chassisPitch * 1.65 -
        shockPitchDiff * 0.48 +
        (input.isBraking ? 0.065 : 0) -
        (input.throttle ?? 0) * 0.022,
      -0.22,
      0.24,
    );

    // Target lateral roll: turning right (latAccel > 0, steerRad > 0) leans torso outward LEFT (-Z in avatar)
    const latAccel = input.latAccel ?? 0;
    const chassisRoll = input.chassisRoll ?? 0;
    const speedFactor = clampVal(Math.abs(input.speedMs ?? 0) / 8.5, 0.22, 1.35);
    const targetRoll = clampVal(
      -latAccel * 0.019 -
        chassisRoll * 2.35 -
        input.steerRad * 0.16 * speedFactor -
        shockRollDiff * 0.68,
      -0.24,
      0.24,
    );

    // Gentle speed-linked road micro-heave so cruising feels alive
    const absSpeed = Math.abs(input.speedMs ?? 0);
    const roadWave =
      absSpeed > 1.2 && airHeightM < 0.05
        ? Math.sin(input.elapsed * (8.5 + absSpeed * 0.42)) *
          Math.min(0.009, absSpeed * 0.00035)
        : 0;
    const targetBounce = clampVal(
      -bounceY * 0.26 + (airHeightM > 0.12 ? 0.028 : 0) + roadWave,
      -0.068,
      0.048,
    );

    // Under-damped springs so the driver visibly waves & settles after bumps/turns
    st.bounceVel += ((targetBounce - st.bouncePos) * 58 - st.bounceVel * 5.6) * safeDt;
    st.bouncePos = clampVal(st.bouncePos + st.bounceVel * safeDt, -0.075, 0.048);

    st.pitchVel += ((targetPitch - st.pitchPos) * 44 - st.pitchVel * 5.2) * safeDt;
    st.pitchPos = clampVal(st.pitchPos + st.pitchVel * safeDt, -0.24, 0.26);

    st.rollVel += ((targetRoll - st.rollPos) * 42 - st.rollVel * 4.9) * safeDt;
    st.rollPos = clampVal(st.rollPos + st.rollVel * safeDt, -0.26, 0.26);

    // Head chases chest with slightly softer spring & vertical coupling for unmistakable wave lag
    const headPitchTarget = st.pitchPos * 0.55 - st.bounceVel * 0.34;
    const headRollTarget = st.rollPos * 0.52;
    st.headPitchVel += ((headPitchTarget - st.headPitchPos) * 32 - st.headPitchVel * 4.6) * safeDt;
    st.headPitchPos = clampVal(st.headPitchPos + st.headPitchVel * safeDt, -0.22, 0.24);

    st.headRollVel += ((headRollTarget - st.headRollPos) * 30 - st.headRollVel * 4.4) * safeDt;
    st.headRollPos = clampVal(st.headRollPos + st.headRollVel * safeDt, -0.22, 0.22);

    st.prevBounceY = bounceY;
    st.prevShockAvg = shockAvg;
    st.prevAirHeightM = airHeightM;
    st.prevRpm01 = rpm01;
  }

  const idleAmp = Math.abs(input.idleVibration ?? 0) * 160;
  out.bounceY = st.bouncePos;
  out.torsoPitch = st.pitchPos;
  out.torsoRoll = st.rollPos;
  out.headPitch = st.headPitchPos;
  out.headRoll = st.headRollPos;
  out.revVibe = clampVal(idleAmp + rpm01 * 0.72, 0, 1.0);
}

export interface SeatedDriverMount {
  group: THREE.Group;
  update: (
    inputOrSteerRad: DriverDynamicsState | number,
    elapsed?: number,
    isReversing?: boolean,
  ) => void;
  setVisible: (visible: boolean) => void;
  setAvatarId: (avatarId: string) => void;
  dispose: () => void;
}

export function createSeatedDriverMount(options: {
  chassisGroup: THREE.Group;
  seatSpec: CabinSeatSpec;
  castShadow?: boolean;
}): SeatedDriverMount {
  const { chassisGroup, seatSpec, castShadow = false } = options;
  const group = new THREE.Group();
  group.name = 'SeatedDriverMount';
  // Avatar faces +Z; car faces -Z, so rotate PI around Y
  group.rotation.y = Math.PI;
  group.scale.setScalar(seatSpec.avatarScale);
  chassisGroup.add(group);

  let activeAvatarId = getDriverProfile().avatarId;
  let activeRig: AvatarRigController | null = null;
  let activeClone: THREE.Object3D | null = null;
  let activeWardrobe: AppliedWardrobeHandle | null = null;
  let loadSeq = 0;
  let disposed = false;
  let lastSteppedElapsed = -1;

  const motionState = createDriverSecondaryMotionState();
  const motionSnap: DriverSecondaryMotionSnapshot = {
    bounceY: 0,
    torsoPitch: 0,
    torsoRoll: 0,
    headPitch: 0,
    headRoll: 0,
    revVibe: 0,
  };

  const wheelInAvatar = new THREE.Vector3();
  const gripLeftAvatar = new THREE.Vector3();
  const gripRightAvatar = new THREE.Vector3();
  let hasLiveGrips = false;

  const lastDyn: DriverDynamicsState = {
    steerRad: 0,
    elapsed: 0,
    isReversing: false,
  };
  const lastGripLeftChassis = new THREE.Vector3();
  const lastGripRightChassis = new THREE.Vector3();

  const poseOpts: SeatedDrivePoseOptions = {
    gripLeftAvatar: null,
    gripRightAvatar: null,
    wheelTiltRad: seatSpec.wheelTiltRad,
    isRhd: seatSpec.isRhd,
  };

  const chassisToAvatar = (
    src: THREE.Vector3,
    rig: AvatarRigController,
    out: THREE.Vector3,
  ) => {
    const invS = 1 / seatSpec.avatarScale;
    out.set(
      -(src.x - seatSpec.hipPos.x) * invS,
      (src.y - seatSpec.hipPos.y) * invS + rig.hipsHeightM,
      -(src.z - seatSpec.hipPos.z) * invS,
    );
  };

  let lastGearLabel = '';
  let shiftAnimTimer = 0;
  const SHIFT_ANIM_DUR = 0.62;

  const applyCurrentPose = () => {
    if (!activeRig) return;
    group.position.set(
      seatSpec.hipPos.x,
      seatSpec.hipPos.y - activeRig.hipsHeightM * seatSpec.avatarScale,
      seatSpec.hipPos.z,
    );
    chassisToAvatar(seatSpec.wheelCenter, activeRig, wheelInAvatar);

    if (hasLiveGrips) {
      chassisToAvatar(lastGripLeftChassis, activeRig, gripLeftAvatar);
      chassisToAvatar(lastGripRightChassis, activeRig, gripRightAvatar);
      poseOpts.gripLeftAvatar = gripLeftAvatar;
      poseOpts.gripRightAvatar = gripRightAvatar;
    } else {
      poseOpts.gripLeftAvatar = null;
      poseOpts.gripRightAvatar = null;
    }

    poseOpts.wheelTiltRad = seatSpec.wheelTiltRad;
    poseOpts.isRhd = seatSpec.isRhd;
    poseOpts.bounceY = motionSnap.bounceY;
    poseOpts.torsoPitch = motionSnap.torsoPitch;
    poseOpts.torsoRoll = motionSnap.torsoRoll;
    poseOpts.headPitch = motionSnap.headPitch;
    poseOpts.headRoll = motionSnap.headRoll;
    poseOpts.throttle = lastDyn.throttle ?? 0;
    poseOpts.isBraking = Boolean(lastDyn.isBraking);
    poseOpts.revVibe = motionSnap.revVibe;
    poseOpts.shiftProgress =
      shiftAnimTimer > 0
        ? Math.sin((1 - shiftAnimTimer / SHIFT_ANIM_DUR) * Math.PI)
        : 0;

    const floorYAvatar =
      activeRig.hipsHeightM - Math.max(0.18, 0.96 - seatSpec.floorYAvatar);
    activeRig.applySeatedDrive(
      lastDyn.steerRad,
      lastDyn.elapsed,
      wheelInAvatar,
      seatSpec.wheelRadiusAvatar,
      floorYAvatar,
      seatSpec.footForwardMaxZAvatar,
      Boolean(lastDyn.isReversing),
      poseOpts,
    );
  };

  const mountAvatar = (avatarId: string) => {
    const preset = getAvatarPresetById(avatarId);
    activeAvatarId = preset.id;
    const seq = ++loadSeq;
    void (async () => {
      try {
        const src = await loadPedIndex();
        const resolvedId = src.byId.has(preset.id)
          ? preset.id
          : (src.malePool[0] ?? src.femalePool[0] ?? null);
        if (!resolvedId) return; // Never fake missing characters
        const [gltf, mat] = await Promise.all([
          loadPedGltfCached(resolvedId, src.baseUrl),
          loadPedMaterialCached(resolvedId, src.baseUrl),
        ]);
        if (disposed || seq !== loadSeq) return;
        if (activeWardrobe) {
          activeWardrobe.dispose();
          activeWardrobe = null;
        }
        if (activeClone) {
          group.remove(activeClone);
          activeClone = null;
          activeRig = null;
        }
        const clone = SkeletonUtils.clone(gltf.scene);
        applyPedLod0AndMaterial(clone, mat, castShadow, false);
        const wrapper = wrapPedForDriverRig(clone);
        const pedMeta = src.byId.get(resolvedId);
        activeWardrobe = attachWardrobeRig(
          clone,
          resolvedId,
          pedMeta?.g ?? (preset.gender === 'female' ? 'f' : 'm'),
          getDriverWardrobe(),
        );
        group.add(wrapper);
        activeClone = wrapper;
        activeRig = createAvatarRigController(wrapper);
        applyCurrentPose();
      } catch (err) {
        console.warn('[SeatedDriverMount] Could not load avatar:', preset.id, err);
      }
    })();
  };

  mountAvatar(activeAvatarId);

  const unsubscribe = subscribeDriverProfile((next) => {
    if (disposed) return;
    if (next.avatarId !== activeAvatarId) {
      mountAvatar(next.avatarId);
    } else if (activeWardrobe) {
      activeWardrobe.updateConfig(next.wardrobe);
    }
  });

  return {
    group,
    update: (
      inputOrSteerRad: DriverDynamicsState | number,
      elapsed = 0,
      isReversing = false,
    ) => {
      if (disposed) return;
      if (typeof inputOrSteerRad === 'number') {
        lastDyn.steerRad = inputOrSteerRad;
        lastDyn.elapsed = elapsed;
        lastDyn.isReversing = isReversing;
        lastDyn.dt = undefined;
      } else {
        lastDyn.steerRad = inputOrSteerRad.steerRad;
        lastDyn.elapsed = inputOrSteerRad.elapsed;
        lastDyn.dt = inputOrSteerRad.dt;
        lastDyn.chassisPitch = inputOrSteerRad.chassisPitch;
        lastDyn.chassisRoll = inputOrSteerRad.chassisRoll;
        lastDyn.chassisBounceY = inputOrSteerRad.chassisBounceY;
        lastDyn.shockOffsets = inputOrSteerRad.shockOffsets;
        lastDyn.lonAccel = inputOrSteerRad.lonAccel;
        lastDyn.latAccel = inputOrSteerRad.latAccel;
        lastDyn.speedMs = inputOrSteerRad.speedMs;
        lastDyn.throttle = inputOrSteerRad.throttle;
        lastDyn.isBraking = inputOrSteerRad.isBraking;
        lastDyn.idleVibration = inputOrSteerRad.idleVibration;
        lastDyn.rpm01 = inputOrSteerRad.rpm01;
        lastDyn.airHeightM = inputOrSteerRad.airHeightM;
        lastDyn.isReversing = inputOrSteerRad.isReversing;
        lastDyn.isFlipped = inputOrSteerRad.isFlipped;
        if (inputOrSteerRad.gearLabel && inputOrSteerRad.gearLabel !== lastGearLabel) {
          if (lastGearLabel !== '') {
            shiftAnimTimer = SHIFT_ANIM_DUR;
          }
          lastGearLabel = inputOrSteerRad.gearLabel;
        }
        if (inputOrSteerRad.rimGripLeftChassis && inputOrSteerRad.rimGripRightChassis) {
          lastGripLeftChassis.copy(inputOrSteerRad.rimGripLeftChassis);
          lastGripRightChassis.copy(inputOrSteerRad.rimGripRightChassis);
          hasLiveGrips = true;
        }
      }
      if (shiftAnimTimer > 0) {
        const dtStep = typeof lastDyn.dt === 'number' && lastDyn.dt > 0 ? Math.min(lastDyn.dt, 0.05) : 0.016;
        shiftAnimTimer = Math.max(0, shiftAnimTimer - dtStep);
      }

      const explicitDt = lastDyn.dt;
      const stepDt =
        typeof explicitDt === 'number' && Number.isFinite(explicitDt)
          ? explicitDt
          : lastSteppedElapsed >= 0
            ? Math.max(0, lastDyn.elapsed - lastSteppedElapsed)
            : 0;
      if (lastDyn.elapsed > lastSteppedElapsed || (typeof explicitDt === 'number' && explicitDt > 0)) {
        stepDriverSecondaryMotion(motionState, lastDyn, stepDt, motionSnap);
        lastSteppedElapsed = Math.max(lastSteppedElapsed, lastDyn.elapsed);
      }

      if (!activeRig || !group.visible) return;
      applyCurrentPose();
    },
    setVisible: (visible: boolean) => {
      group.visible = visible;
    },
    setAvatarId: (avatarId: string) => {
      const normalized = normalizeAvatarId(avatarId);
      if (normalized !== activeAvatarId) {
        mountAvatar(normalized);
      }
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      loadSeq++;
      unsubscribe();
      if (activeWardrobe) {
        activeWardrobe.dispose();
        activeWardrobe = null;
      }
      if (activeClone) {
        group.remove(activeClone);
        activeClone = null;
      }
      activeRig = null;
      // Detach BEFORE parent car disposal so shared avatar geometries/textures stay intact
      if (group.parent) {
        group.parent.remove(group);
      }
    },
  };
}
