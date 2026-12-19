import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export type AvatarGender = 'male' | 'female';

export interface DriverAvatarPreset {
  id: string;
  label: string;
  role: string;
  gender: AvatarGender;
  icon: 'briefcase' | 'crown' | 'shirt' | 'laptop' | 'wrench' | 'award';
  modelUrl: string;
  thumbnailUrl: string;
}

export const DRIVER_AVATAR_PRESETS: readonly DriverAvatarPreset[] = [
  {
    id: 'exec_male',
    label: 'EXECUTIVE',
    role: 'Business Suit',
    gender: 'male',
    icon: 'briefcase',
    modelUrl: '/models/avatars/exec_male.glb',
    thumbnailUrl: '/models/avatars/exec_male.jpg',
  },
  {
    id: 'exec_female',
    label: 'BOSS LADY',
    role: 'Tailored Blazer',
    gender: 'female',
    icon: 'crown',
    modelUrl: '/models/avatars/exec_female.glb',
    thumbnailUrl: '/models/avatars/exec_female.jpg',
  },
  {
    id: 'street_male',
    label: 'STREET STYLE',
    role: 'Casual Polo',
    gender: 'male',
    icon: 'shirt',
    modelUrl: '/models/avatars/street_male.glb',
    thumbnailUrl: '/models/avatars/street_male.jpg',
  },
  {
    id: 'street_female',
    label: 'IT SPECIALIST',
    role: 'Smart Office',
    gender: 'female',
    icon: 'laptop',
    modelUrl: '/models/avatars/street_female.glb',
    thumbnailUrl: '/models/avatars/street_female.jpg',
  },
  {
    id: 'mech_male',
    label: 'MECHANIC',
    role: 'Garage Crew',
    gender: 'male',
    icon: 'wrench',
    modelUrl: '/models/avatars/mech_male.glb',
    thumbnailUrl: '/models/avatars/mech_male.jpg',
  },
  {
    id: 'pro_female',
    label: 'DIRECTOR',
    role: 'Navy Blazer',
    gender: 'female',
    icon: 'award',
    modelUrl: '/models/avatars/pro_female.glb',
    thumbnailUrl: '/models/avatars/pro_female.jpg',
  },
] as const;

export const DEFAULT_AVATAR_ID = DRIVER_AVATAR_PRESETS[0].id;

export interface DriverProfileState {
  avatarId: string;
  displayName: string;
}

const PROFILE_STORAGE_KEY = 'cpm_garage_driver_profile_v1';

let profileState: DriverProfileState = {
  avatarId: DEFAULT_AVATAR_ID,
  displayName: 'Driver',
};
let profileHydrated = false;
const profileListeners = new Set<(state: DriverProfileState) => void>();

export function getAvatarPresetById(id: string | null | undefined): DriverAvatarPreset {
  return (
    DRIVER_AVATAR_PRESETS.find((p) => p.id === id) ?? DRIVER_AVATAR_PRESETS[0]
  );
}

function hydrateProfile(): void {
  if (profileHydrated || typeof window === 'undefined') return;
  profileHydrated = true;
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<DriverProfileState>;
    const validAvatar = DRIVER_AVATAR_PRESETS.some((p) => p.id === parsed.avatarId)
      ? String(parsed.avatarId)
      : DEFAULT_AVATAR_ID;
    const validName =
      typeof parsed.displayName === 'string' && parsed.displayName.trim().length > 0
        ? parsed.displayName.trim().slice(0, 28)
        : 'Driver';
    profileState = { avatarId: validAvatar, displayName: validName };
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

export function setDriverProfile(patch: Partial<DriverProfileState>, silent = false): DriverProfileState {
  hydrateProfile();
  const nextAvatar =
    patch.avatarId && DRIVER_AVATAR_PRESETS.some((p) => p.id === patch.avatarId)
      ? patch.avatarId
      : profileState.avatarId;
  const nextName =
    typeof patch.displayName === 'string'
      ? (patch.displayName.trim().slice(0, 28) || 'Driver')
      : profileState.displayName;
  if (nextAvatar === profileState.avatarId && nextName === profileState.displayName) {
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
// Cached GLB loader (Meshopt + WebP compatible)
// ---------------------------------------------------------------------------
const avatarGltfCache = new Map<string, Promise<GLTF>>();
let sharedAvatarLoader: GLTFLoader | null = null;

function getAvatarLoader(): GLTFLoader {
  if (!sharedAvatarLoader) {
    sharedAvatarLoader = new GLTFLoader();
    sharedAvatarLoader.setMeshoptDecoder(MeshoptDecoder);
  }
  return sharedAvatarLoader;
}

export function loadAvatarGltfCached(avatarId: string): Promise<GLTF> {
  const preset = getAvatarPresetById(avatarId);
  const existing = avatarGltfCache.get(preset.id);
  if (existing) return existing;
  const loader = getAvatarLoader();
  const promise = loader.loadAsync(preset.modelUrl).then((gltf) => {
    gltf.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          if (std.isMeshStandardMaterial) {
            // Keep natural photorealistic skin & cloth sheen (never shiny plastic)
            std.roughness = Math.max(std.roughness ?? 0.78, 0.74);
            std.metalness = Math.min(std.metalness ?? 0.04, 0.06);
            std.envMapIntensity = 0.55;
            if (std.map) {
              std.map.colorSpace = THREE.SRGBColorSpace;
              std.map.needsUpdate = true;
            }
          }
        }
      }
    });
    return gltf;
  });
  promise.catch(() => {
    avatarGltfCache.delete(preset.id);
  });
  avatarGltfCache.set(preset.id, promise);
  return promise;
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
const _vTarget = new THREE.Vector3();
const _vPole = new THREE.Vector3();
const _vHandL = new THREE.Vector3();
const _vHandR = new THREE.Vector3();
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

export interface AvatarRigController {
  root: THREE.Object3D;
  heightM: number;
  hipsHeightM: number;
  applyStandingIdle: (elapsed: number) => void;
  applySeatedDrive: (
    steerRad: number,
    elapsed: number,
    wheelCenterInAvatar: THREE.Vector3,
    wheelRadius: number,
    floorYInAvatar: number,
    footForwardMaxZ: number,
    isReversing?: boolean,
  ) => void;
  getBoneModelPosition: (name: string, out: THREE.Vector3) => boolean;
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
  let length = 0.1;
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
  const maxDist = Math.max(minDist + 0.01, len1 + len2 - 0.008);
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
    // Fallback bend axis perpendicular to limb
    _vPerp.crossVectors(_vDir1, Math.abs(_vDir1.y) > 0.9 ? _axisX : _axisY);
  }
  _vPerp.normalize();

  outMid
    .copy(rootPos)
    .addScaledVector(_vDir1, along)
    .addScaledVector(_vPerp, height);
}

/**
 * Creates a bone-frame-independent controller for any VALID/Mixamo-style
 * rigged human facing +Z with +Y up and +X left (standard glTF coordinates).
 */
export function createAvatarRigController(avatarRoot: THREE.Object3D): AvatarRigController {
  // Temporarily sample at origin/identity rotation so captured rest positions are strictly in avatarRoot space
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
      // Also support mixamorig: prefix fallback
      const stripped = obj.name.replace(/^mixamorig:?/i, '');
      if (stripped && !byName.has(stripped)) {
        byName.set(stripped, obj);
      }
    }
    const sm = obj as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh) {
      // Prevent frustum-culling flicker when bones bend far from T-pose bind bounds
      sm.frustumCulled = false;
      skinnedMeshes.push(sm);
    }
  });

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

  const rShoulder = captureBone(byName, 'RightShoulder', 'RightArm');
  const rArm = captureBone(byName, 'RightArm', 'RightForeArm');
  const rForeArm = captureBone(byName, 'RightForeArm', 'RightHand');
  const rHand = captureBone(byName, 'RightHand', 'RightHandMiddle1');

  const lUpLeg = captureBone(byName, 'LeftUpLeg', 'LeftLeg');
  const lLeg = captureBone(byName, 'LeftLeg', 'LeftFoot');
  const lFoot = captureBone(byName, 'LeftFoot', 'LeftToeEnd');

  const rUpLeg = captureBone(byName, 'RightUpLeg', 'RightLeg');
  const rLeg = captureBone(byName, 'RightLeg', 'RightFoot');
  const rFoot = captureBone(byName, 'RightFoot', 'RightToeEnd');

  const fingerNames = [
    'Index1', 'Index2', 'Middle1', 'Middle2', 'Ring1', 'Ring2', 'Pinky1', 'Pinky2',
  ];
  const leftFingers = fingerNames
    .map((f) => captureBone(byName, `LeftHand${f}`))
    .filter((b): b is BoneRestInfo => Boolean(b));
  const rightFingers = fingerNames
    .map((f) => captureBone(byName, `RightHand${f}`))
    .filter((b): b is BoneRestInfo => Boolean(b));

  const heightM = headEnd?.restWorldPos.y ?? 1.76;
  const hipsHeightM = hips?.restWorldPos.y ?? 0.96;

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

  /**
   * Sets a bone's world orientation (in avatarRoot space) to `modelDelta * restWorldQuat`.
   */
  const setBoneModelDelta = (info: BoneRestInfo | null, modelDelta: THREE.Quaternion) => {
    if (!info) return;
    getParentModelQuat(info.bone, _qParent);
    _qParentInv.copy(_qParent).invert();
    _qTargetWorld.copy(modelDelta).multiply(info.restWorldQuat);
    info.bone.quaternion.copy(_qParentInv).multiply(_qTargetWorld);
    info.bone.updateMatrixWorld(true);
  };

  /**
   * Aims a bone so its rest limb vector points along `targetDirModel` (in avatarRoot space),
   * optionally applying an axial roll twist around `targetDirModel`.
   */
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

  const setFingerCurl = (fingers: BoneRestInfo[], curlRad: number) => {
    if (fingers.length === 0) return;
    _qDelta.setFromAxisAngle(_axisZ, curlRad);
    for (let i = 0; i < fingers.length; i++) {
      const f = fingers[i];
      f.bone.quaternion.copy(f.restLocalQuat).multiply(_qDelta);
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

    // Subtle relaxed weight shift on hips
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

    // Upright relaxed torso with gentle chest breathing
    _eulerTmp.set(-0.01 + breath * 0.012, 0.02, -sway * 0.01);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(spine, _qDelta);

    _eulerTmp.set(-0.015 + breath * 0.018, 0.02, -sway * 0.012);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(spine1, _qDelta);

    _eulerTmp.set(-0.01 + breath * 0.02, 0.03, -sway * 0.008);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(spine2, _qDelta);

    // Subtle drop on shoulders so posture looks relaxed, not stiff T-pose
    _qDelta.setFromAxisAngle(_axisZ, -0.10 + breath * 0.015);
    setBoneModelDelta(lShoulder, _qDelta);
    _qDelta.setFromAxisAngle(_axisZ, 0.10 - breath * 0.015);
    setBoneModelDelta(rShoulder, _qDelta);

    // Natural attentive head gaze
    _eulerTmp.set(lookX * 0.4, lookY * 0.45, 0);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(neck, _qDelta);

    _eulerTmp.set(lookX, lookY, Math.sin(elapsed * 0.42) * 0.025);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(head, _qDelta);

    // Relaxed arms resting naturally beside the thighs with soft elbow bend
    const hipY = hipsHeightM;
    _vTarget.set(0.24 + sway * 0.01, hipY - 0.06 + breath * 0.008, 0.07);
    _vPole.set(0.42, hipY + 0.24, -0.22);
    solveLimb(lArm, lForeArm, _vTarget, _vPole, 0.18, 0.12);
    if (lHand) {
      _vDir1.set(-0.08, -0.96, 0.24).normalize();
      aimBoneInModelSpace(lHand, _vDir1, 0);
    }

    _vTarget.set(-0.24 + sway * 0.01, hipY - 0.06 + breath * 0.008, 0.07);
    _vPole.set(-0.42, hipY + 0.24, -0.22);
    solveLimb(rArm, rForeArm, _vTarget, _vPole, -0.18, -0.12);
    if (rHand) {
      _vDir1.set(0.08, -0.96, 0.24).normalize();
      aimBoneInModelSpace(rHand, _vDir1, 0);
    }

    // Soft relaxed finger curl
    setFingerCurl(leftFingers, -0.28);
    setFingerCurl(rightFingers, -0.28);

    // Confident balanced stance (slightly staggered feet planted on floor)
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

  const applySeatedDrive = (
    steerRad: number,
    elapsed: number,
    wheelCenterInAvatar: THREE.Vector3,
    wheelRadius: number,
    floorYInAvatar: number,
    footForwardMaxZ: number,
    isReversing = false,
  ) => {
    beginPoseSolve();
    const clampedSteer = Math.max(-0.75, Math.min(0.75, steerRad));
    const breath = Math.sin(elapsed * 2.1);

    // Hips anchored at avatar local (0, hipsHeightM * 0.55, 0) -> caller positions avatarRoot
    if (hips) {
      hips.bone.position.set(0, hipsHeightM, 0);
      _eulerTmp.set(-0.12, 0, -clampedSteer * 0.03);
      _qDelta.setFromEuler(_eulerTmp);
      setBoneModelDelta(hips, _qDelta);
    }

    // Natural sport-seat recline (~14 deg) + subtle lean with steering
    _eulerTmp.set(-0.19 + breath * 0.008, clampedSteer * 0.05, -clampedSteer * 0.06);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(spine, _qDelta);

    _eulerTmp.set(-0.22 + breath * 0.012, clampedSteer * 0.08, -clampedSteer * 0.08);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(spine1, _qDelta);

    _eulerTmp.set(-0.20 + breath * 0.015, clampedSteer * 0.10, -clampedSteer * 0.09);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(spine2, _qDelta);

    // Keep head upright looking forward through windshield; glance toward turn or shoulder in reverse
    const targetHeadYaw = isReversing
      ? (wheelCenterInAvatar.x >= 0 ? -0.45 : 0.45) - clampedSteer * 0.25
      : -clampedSteer * 0.42;
    _eulerTmp.set(-0.04, targetHeadYaw * 0.45, 0);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(neck, _qDelta);

    _eulerTmp.set(0.02, targetHeadYaw, -clampedSteer * 0.06);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(head, _qDelta);

    // Bring shoulders slightly forward toward the steering wheel
    _eulerTmp.set(0.08, -0.18, -0.06);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(lShoulder, _qDelta);

    _eulerTmp.set(0.08, 0.18, 0.06);
    _qDelta.setFromEuler(_eulerTmp);
    setBoneModelDelta(rShoulder, _qDelta);

    // Compute exact 9-o'clock (Left) and 3-o'clock (Right) grip points on the tilted steering wheel.
    // Avatar faces +Z, +X is avatar's LEFT, -X is avatar's RIGHT.
    // When steering RIGHT (steerRad > 0), top of wheel rotates clockwise (toward -X),
    // so LEFT hand (+X) goes UP (+Y) and RIGHT hand (-X) goes DOWN (-Y).
    const wheelSpin = Math.max(-1.6, Math.min(1.6, clampedSteer * 2.45));
    const wheelTilt = 0.36; // ~20.6 deg tilted toward driver
    const cosT = Math.cos(wheelTilt);
    const sinT = Math.sin(wheelTilt);
    const cosS = Math.cos(wheelSpin);
    const sinS = Math.sin(wheelSpin);

    // Left grip starts at (+r, 0) in wheel plane; rotate by +wheelSpin toward (+Y)
    const lx = wheelRadius * cosS;
    const ly = wheelRadius * sinS;
    _vHandL.set(
      wheelCenterInAvatar.x + lx,
      wheelCenterInAvatar.y + ly * cosT,
      wheelCenterInAvatar.z + ly * sinT,
    );

    // Right grip starts at (-r, 0) in wheel plane
    const rx = -wheelRadius * cosS;
    const ry = -wheelRadius * sinS;
    _vHandR.set(
      wheelCenterInAvatar.x + rx,
      wheelCenterInAvatar.y + ry * cosT,
      wheelCenterInAvatar.z + ry * sinT,
    );

    // Elbows tucked naturally outward & down inside the cabin (never clipping through door or chest)
    _vPole.set(0.42, hipsHeightM + 0.18, 0.16);
    solveLimb(lArm, lForeArm, _vHandL, _vPole, 0.12, 0.1);
    if (lHand) {
      _vDir1.set(-0.22 * cosS, 0.18, 0.92).normalize();
      aimBoneInModelSpace(lHand, _vDir1, wheelSpin * 0.45);
    }

    _vPole.set(-0.42, hipsHeightM + 0.18, 0.16);
    solveLimb(rArm, rForeArm, _vHandR, _vPole, -0.12, -0.1);
    if (rHand) {
      _vDir1.set(0.22 * cosS, 0.18, 0.92).normalize();
      aimBoneInModelSpace(rHand, _vDir1, wheelSpin * 0.45);
    }

    // Firm natural hand grip curl on rim
    setFingerCurl(leftFingers, -0.82);
    setFingerCurl(rightFingers, -0.82);

    // Legs folded cleanly on seat cushion & feet tucked strictly inside footwell behind firewall
    const maxFootZ = Math.min(0.60, Math.max(0.32, footForwardMaxZ));
    const footY = Math.max(floorYInAvatar + 0.06, hipsHeightM - 0.34);

    _vFootL.set(0.11, footY, maxFootZ - 0.02);
    _vPole.set(0.16, hipsHeightM + 0.24, 0.58);
    solveLimb(lUpLeg, lLeg, _vFootL, _vPole, 0, 0);
    if (lFoot) {
      _eulerTmp.set(-0.35, 0.04, 0);
      _qDelta.setFromEuler(_eulerTmp);
      setBoneModelDelta(lFoot, _qDelta);
    }

    _vFootR.set(-0.10, footY, maxFootZ);
    _vPole.set(-0.15, hipsHeightM + 0.24, 0.58);
    solveLimb(rUpLeg, rLeg, _vFootR, _vPole, 0, 0);
    if (rFoot) {
      _eulerTmp.set(-0.30, -0.04, 0);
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

  // Start in natural standing idle immediately (never leaves a T-pose frame)
  applyStandingIdle(0);

  return {
    root: avatarRoot,
    heightM,
    hipsHeightM,
    applyStandingIdle,
    applySeatedDrive,
    getBoneModelPosition,
  };
}

// ---------------------------------------------------------------------------
// Automatic cabin seat computation & seated driver mount inside any car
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
  frontAxleZ: number;
  rearAxleZ: number;
}

/**
 * Computes exact seated driver geometry in `chassisGroup` local space (car faces -Z)
 * so the driver sits behind the steering wheel with head safely below the roof and
 * feet strictly inside the footwell (never poking into the engine bay or undercarriage).
 */
export function computeCabinSeatSpec(input: ComputeCabinSeatInput): CabinSeatSpec {
  const s = Math.max(0.8, Math.min(2.0, input.carUnitScale));
  const width = Math.max(1.4 * s, input.chassisMax.x - input.chassisMin.x);
  const height = Math.max(1.1 * s, input.chassisMax.y - input.chassisMin.y);
  const length = Math.max(3.4 * s, input.chassisMax.z - input.chassisMin.z);
  const centerX = (input.chassisMin.x + input.chassisMax.x) * 0.5;
  const centerZ = (input.chassisMin.z + input.chassisMax.z) * 0.5;
  const roofY = input.chassisMax.y;
  const floorY = input.chassisMin.y + 0.14 * s;
  // Firewall stays strictly behind front axle so legs never enter the engine bay
  const firewallZ = Math.min(input.frontAxleZ + 0.62 * s, centerZ - 0.18 * length);

  let swX = centerX - 0.21 * width;
  let swY = input.chassisMin.y + 0.60 * height;
  let swZ = centerZ - 0.08 * length;

  if (input.steeringWheelLocalPos) {
    swX = input.steeringWheelLocalPos.x;
    swY = input.steeringWheelLocalPos.y;
    swZ = input.steeringWheelLocalPos.z;
    // Clamp lateral inside cabin envelope in case of odd GLB pivot
    const maxLat = width * 0.34;
    if (Math.abs(swX - centerX) > maxLat) {
      swX = centerX + Math.sign(swX - centerX) * (width * 0.21);
    }
    if (swY < floorY + 0.35 * s || swY > roofY - 0.20 * s) {
      swY = input.chassisMin.y + 0.60 * height;
    }
  } else if (input.vehicleId.includes('dodge_challenger')) {
    swX = centerX - 0.38 * s;
    swY = input.chassisMin.y + 0.61 * height;
    swZ = centerZ - 0.06 * length;
  } else if (input.vehicleId.includes('honda_civic')) {
    // Authentic JDM RHD FD2
    swX = centerX + 0.35 * s;
    swY = input.chassisMin.y + 0.58 * height;
    swZ = centerZ - 0.09 * length;
  } else if (input.vehicleId.includes('bmw_m2')) {
    swX = centerX - 0.37 * s;
    swY = input.chassisMin.y + 0.61 * height;
    swZ = centerZ - 0.05 * length;
  }

  const isRhd = swX - centerX > 0.05 * s;

  // Slightly scale human to fit low sports-car rooflines cleanly without clipping
  const avatarScale = s * 0.80;
  // Upper body from hips (0.97) to crown (1.79) = 0.82m * cos(14°) ≈ 0.79m
  const maxHipYForRoof = roofY - 0.79 * avatarScale - 0.14 * s;
  const idealHipY = Math.max(floorY + 0.18 * s, swY - 0.30 * s);
  const hipY = Math.max(floorY + 0.14 * s, Math.min(idealHipY, maxHipYForRoof));
  const hipZ = Math.min(input.rearAxleZ - 0.38 * s, swZ + 0.44 * s);

  const hipPos = new THREE.Vector3(swX, hipY, hipZ);
  const wheelCenter = new THREE.Vector3(swX, swY, swZ);

  // Max forward reach for feet inside avatar-local coordinates (facing +Z, hips at z=0)
  // Car forward is -Z, so distance from hip to firewall is (hipZ - firewallZ)
  const footForwardDistChassis = Math.max(0.28 * s, hipZ - firewallZ);
  const footForwardMaxZAvatar = Math.min(0.58, footForwardDistChassis / avatarScale);
  const floorYAvatar = 0.96 - Math.max(0.18 * s, hipY - floorY) / avatarScale;

  return {
    hipPos,
    wheelCenter,
    avatarScale,
    wheelRadiusAvatar: 0.165 / 0.80,
    floorYAvatar,
    footForwardMaxZAvatar,
    isRhd,
  };
}

export interface SeatedDriverMount {
  group: THREE.Group;
  update: (steerRad: number, elapsed: number, isReversing?: boolean) => void;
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
  let loadSeq = 0;
  let disposed = false;
  let lastSteer = 0;
  let lastElapsed = 0;
  let lastRev = false;

  const wheelInAvatar = new THREE.Vector3();

  const refreshPositionAndPose = () => {
    if (!activeRig) return;
    // Place avatarRoot so bone Hips (at avatarRoot.y = hipsHeightM) sits right on seatSpec.hipPos
    group.position.set(
      seatSpec.hipPos.x,
      seatSpec.hipPos.y - activeRig.hipsHeightM * seatSpec.avatarScale,
      seatSpec.hipPos.z,
    );
    // Convert steering wheel center into avatarRoot local space (rotated PI around Y: x' = -dx, z' = -dz)
    const invS = 1 / seatSpec.avatarScale;
    wheelInAvatar.set(
      -(seatSpec.wheelCenter.x - seatSpec.hipPos.x) * invS,
      (seatSpec.wheelCenter.y - seatSpec.hipPos.y) * invS + activeRig.hipsHeightM,
      -(seatSpec.wheelCenter.z - seatSpec.hipPos.z) * invS,
    );
    const floorYAvatar =
      activeRig.hipsHeightM - Math.max(0.18, (0.96 - seatSpec.floorYAvatar));
    activeRig.applySeatedDrive(
      lastSteer,
      lastElapsed,
      wheelInAvatar,
      seatSpec.wheelRadiusAvatar,
      floorYAvatar,
      seatSpec.footForwardMaxZAvatar,
      lastRev,
    );
  };

  const mountAvatar = (avatarId: string) => {
    const preset = getAvatarPresetById(avatarId);
    activeAvatarId = preset.id;
    const seq = ++loadSeq;
    void loadAvatarGltfCached(preset.id)
      .then((gltf) => {
        if (disposed || seq !== loadSeq) return;
        if (activeClone) {
          group.remove(activeClone);
          activeClone = null;
          activeRig = null;
        }
        const clone = SkeletonUtils.clone(gltf.scene);
        clone.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = castShadow;
            mesh.receiveShadow = false;
            mesh.frustumCulled = false;
          }
        });
        group.add(clone);
        activeClone = clone;
        activeRig = createAvatarRigController(clone);
        refreshPositionAndPose();
      })
      .catch((err) => {
        console.warn('[SeatedDriverMount] Could not load avatar:', preset.id, err);
      });
  };

  mountAvatar(activeAvatarId);

  const unsubscribe = subscribeDriverProfile((next) => {
    if (disposed) return;
    if (next.avatarId !== activeAvatarId) {
      mountAvatar(next.avatarId);
    }
  });

  return {
    group,
    update: (steerRad: number, elapsed: number, isReversing = false) => {
      if (disposed) return;
      lastSteer = steerRad;
      lastElapsed = elapsed;
      lastRev = isReversing;
      if (!activeRig || !group.visible) return;
      const floorYAvatar =
        activeRig.hipsHeightM - Math.max(0.18, (0.96 - seatSpec.floorYAvatar));
      activeRig.applySeatedDrive(
        steerRad,
        elapsed,
        wheelInAvatar,
        seatSpec.wheelRadiusAvatar,
        floorYAvatar,
        seatSpec.footForwardMaxZAvatar,
        isReversing,
      );
    },
    setVisible: (visible: boolean) => {
      group.visible = visible;
    },
    setAvatarId: (avatarId: string) => {
      if (avatarId !== activeAvatarId) {
        mountAvatar(avatarId);
      }
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      loadSeq++;
      unsubscribe();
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
