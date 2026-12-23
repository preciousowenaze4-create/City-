import * as THREE from 'three';

export type AvatarGender = 'male' | 'female';

export type AvatarPresetIcon = 'shirt' | 'sparkles' | 'compass' | 'sun' | 'zap' | 'star';

export interface DriverAvatarPreset {
  id: string;
  label: string;
  role: string;
  gender: AvatarGender;
  icon: AvatarPresetIcon;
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

export const DRIVER_AVATAR_PRESETS: readonly DriverAvatarPreset[] = [
  {
    id: 'modular_male_01',
    label: 'MALE DRIVER',
    role: 'Modular · 53 Bones',
    gender: 'male',
    icon: 'shirt',
    thumbnailUrl: getPedThumbnailDataUri('modular_male_01'),
  },
  {
    id: 'modular_female_01',
    label: 'FEMALE DRIVER',
    role: 'Modular · 53 Bones',
    gender: 'female',
    icon: 'sparkles',
    thumbnailUrl: getPedThumbnailDataUri('modular_female_01'),
  },
] as const;

export const DEFAULT_AVATAR_ID = DRIVER_AVATAR_PRESETS[0].id;

export function normalizeAvatarId(id: string | null | undefined): string {
  if (!id || typeof id !== 'string') return DEFAULT_AVATAR_ID;
  const trimmed = id.trim();
  if (!trimmed) return DEFAULT_AVATAR_ID;
  return /female/i.test(trimmed) ? 'modular_female_01' : 'modular_male_01';
}

export interface DriverProfileState {
  avatarId: string;
  displayName: string;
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
};
let profileHydrated = false;
const profileListeners = new Set<(state: DriverProfileState) => void>();

export function getAvatarPresetById(id: string | null | undefined): DriverAvatarPreset {
  const normalized = normalizeAvatarId(id);
  const found = DRIVER_AVATAR_PRESETS.find((p) => p.id === normalized);
  return found ?? DRIVER_AVATAR_PRESETS[0];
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
    profileState = { avatarId: validAvatar, displayName: validName };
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

export function setDriverProfile(
  patch: Partial<DriverProfileState>,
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
  if (
    nextAvatar === profileState.avatarId &&
    nextName === profileState.displayName
  ) {
    return profileState;
  }
  profileState = { avatarId: nextAvatar, displayName: nextName };
  persistProfile();
  if (!silent) {
    profileListeners.forEach((cb) => cb(profileState));
  }
  return profileState;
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
  /^(Animate_Steering_Wheel(_\d+)?|SteeringWheel_Spin(_\d+)?|steering_wheel(_\d+)?|Steering_Wheel(_\d+)?|STEER_BASE)$/i;

/**
 * Converts front-wheel steering angle (+right, -left) into visual steering-wheel spin angle
 * around the forward-pointing column axis (0, -sinT, -cosT).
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

  const tiltRad = Math.max(
    0.18,
    Math.min(0.62, Math.asin(Math.max(0.1, Math.min(0.72, -columnAxisChassis.y)))),
  );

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
// Cabin seat & wheel layout solver (shared across modular driver mounts)
// ---------------------------------------------------------------------------
export interface CabinSeatSpec {
  hipPos: THREE.Vector3;
  wheelCenter: THREE.Vector3;
  avatarScale: number;
  wheelRadiusAvatar: number;
  wheelTiltRad: number;
  floorYAvatar: number;
  footForwardMaxZAvatar: number;
  isRhd: boolean;
}

export interface ComputeCabinSeatInput {
  vehicleId: string;
  carUnitScale: number;
  chassisMin: THREE.Vector3;
  chassisMax: THREE.Vector3;
  frontAxleZ: number;
  rearAxleZ: number;
  steeringWheelLocalPos?: THREE.Vector3 | null;
  wheelRadiusChassis?: number;
  steeringWheelTiltRad?: number;
}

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

  const isF1Cockpit = /librecorsa|lc26|f12026/i.test(input.vehicleId);
  if (isF1Cockpit) {
    swX = centerX;
  }

  const isRhd = !isF1Cockpit && swX - centerX > 0.05 * s;

  // 0.85x scale gives authentic sports-car human proportions; F1 monocoque uses 0.74x to clear halo & airbox
  const avatarScale = isF1Cockpit ? s * 0.74 : s * 0.85;
  const maxHipYForRoof = roofY - 0.79 * avatarScale - 0.09 * s;
  const idealHipY = isF1Cockpit ? floorY + 0.08 * s : Math.max(floorY + 0.16 * s, swY - 0.31 * s);
  const hipY = Math.max(floorY + (isF1Cockpit ? 0.06 * s : 0.14 * s), Math.min(idealHipY, maxHipYForRoof));
  const hipZ = isF1Cockpit ? swZ + 0.38 * s : Math.min(input.rearAxleZ - 0.34 * s, swZ + 0.30 * s);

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
  gearLabel?: string;
  rimGripLeftChassis?: THREE.Vector3 | null;
  rimGripRightChassis?: THREE.Vector3 | null;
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
