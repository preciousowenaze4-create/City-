import * as THREE from 'three';
import {
  getBodyBuildPreset,
  getSkinTonePreset,
  getWardrobeItem,
  type WardrobeCategory,
  type WardrobeConfig,
  type WardrobeItem,
} from './wardrobeCatalog';
import {
  buildAlignedWearableFromGltf,
  disposeWearableBranch,
  loadWearableGltfCached,
  type AlignedWearableInstance,
  type WearableModelSpec,
} from './wearableAssetLoader';
import {
  loadPedGltfCached,
  loadPedIndex,
  loadPedMaterialCached,
  type PedGender,
} from './pedAssetLibrary';

export interface FootAnchorBox {
  center: THREE.Vector3;
  size: THREE.Vector3;
  minY: number;
  yawRad: number;
}

export interface MeasuredPedAnchors {
  headPivotY: number;
  headCenter: THREE.Vector3;
  headRadius: THREE.Vector3;
  skullCenterX: number;
  skullCenterZ: number;
  skullWidth: number;
  crownY: number;
  eyeY: number;
  noseTipZ: number;
  neckY: number;
  torsoTopY: number;
  torsoMidY: number;
  waistY: number;
  kneeY: number;
  ankleY: number;
  chestHalfW: number;
  chestBackZ: number;
  chestFrontZ: number;
  footLen: number;
  footWidth: number;
  lFootBox: FootAnchorBox;
  rFootBox: FootAnchorBox;
  lWristPos: THREE.Vector3;
  lArmDir: THREE.Vector3;
}

export interface AppliedWardrobeHandle {
  updateConfig: (next: WardrobeConfig) => void;
  setHoverPreview: (patch: Partial<WardrobeConfig> | null) => void;
  dispose: () => void;
}

// ---------------------------------------------------------------------------
// Exact Bind-Space Bone Mounts (mount local coords === bind-pose Model coords)
// ---------------------------------------------------------------------------
const _mBind = new THREE.Matrix4();
const _mInv = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scl = new THREE.Vector3();

function findSkinnedMeshAndBones(root: THREE.Object3D): {
  lod0Mesh: THREE.SkinnedMesh | null;
  bonesByName: Map<string, THREE.Object3D>;
} {
  let lod0Mesh: THREE.SkinnedMesh | null = null;
  const bonesByName = new Map<string, THREE.Object3D>();
  root.traverse((obj) => {
    if (obj.name) {
      bonesByName.set(obj.name, obj);
      bonesByName.set(THREE.PropertyBinding.sanitizeNodeName(obj.name), obj);
    }
    const sm = obj as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh && !lod0Mesh) {
      const n = sm.name || '';
      if (!/LOD[12]/i.test(n)) {
        lod0Mesh = sm;
      }
    }
  });
  return { lod0Mesh, bonesByName };
}

function getBindBonePos(mesh: THREE.SkinnedMesh, idx: number, out: THREE.Vector3): boolean {
  if (idx < 0 || !mesh.skeleton || idx >= mesh.skeleton.boneInverses.length) return false;
  _mInv.copy(mesh.skeleton.boneInverses[idx]).invert();
  out.setFromMatrixPosition(_mInv);
  return true;
}

/**
 * Mounts inside `bone` with local matrix = `boneInverse * bindMatrix`, so child coordinates
 * inside `mount` match bind-pose Model space `(x, y, z)` millimeter-accurately while animating
 * rigidly alongside vertex skinning on that bone.
 */
function createNormalizedBoneMount(
  mesh: THREE.SkinnedMesh,
  boneName: string,
  bonesByName: Map<string, THREE.Object3D>,
  mountName: string,
): THREE.Group | null {
  const san = THREE.PropertyBinding.sanitizeNodeName(boneName);
  const bone = bonesByName.get(boneName) ?? bonesByName.get(san);
  if (!bone || !mesh.skeleton) return null;

  const prev = bone.getObjectByName(mountName);
  if (prev) bone.remove(prev);

  const idx = mesh.skeleton.bones.findIndex(
    (b) => b === bone || THREE.PropertyBinding.sanitizeNodeName(b.name) === san,
  );
  const mount = new THREE.Group();
  mount.name = mountName;
  if (idx >= 0 && idx < mesh.skeleton.boneInverses.length) {
    mount.matrixAutoUpdate = false;
    mount.matrix.copy(mesh.skeleton.boneInverses[idx]).multiply(mesh.bindMatrix);
  }
  bone.add(mount);
  return mount;
}

// ---------------------------------------------------------------------------
// Vertex Landmark Measurement & Shader Region Classification
// ---------------------------------------------------------------------------
const classifiedGeomCache = new WeakMap<THREE.BufferGeometry, MeasuredPedAnchors>();

export function measureAndTagPedGeometry(
  mesh: THREE.SkinnedMesh,
  gender: PedGender,
): MeasuredPedAnchors {
  const geom = mesh.geometry;
  const cached = classifiedGeomCache.get(geom);
  if (cached && geom.getAttribute('aPedMask0')) {
    return cached;
  }

  const posAttr = geom.getAttribute('position') as THREE.BufferAttribute;
  const jntAttr = geom.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
  const wgtAttr = geom.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
  const count = posAttr.count;

  const skeletonBones = mesh.skeleton?.bones ?? [];
  const boneIdxBySan = new Map<string, number>();
  skeletonBones.forEach((b, i) => {
    boneIdxBySan.set(THREE.PropertyBinding.sanitizeNodeName(b.name), i);
  });

  const idxHead = boneIdxBySan.get('Bip01_Head') ?? -1;
  const idxNeck = boneIdxBySan.get('Bip01_Neck') ?? -1;
  const idxPelvis = boneIdxBySan.get('Bip01_Pelvis') ?? -1;
  const idxSpine = boneIdxBySan.get('Bip01_Spine') ?? -1;
  const idxSpine1 = boneIdxBySan.get('Bip01_Spine1') ?? -1;
  const idxSpine2 = boneIdxBySan.get('Bip01_Spine2') ?? -1;
  const idxLClav = boneIdxBySan.get('Bip01_L_Clavicle') ?? -1;
  const idxRClav = boneIdxBySan.get('Bip01_R_Clavicle') ?? -1;
  const idxLUArm = boneIdxBySan.get('Bip01_L_UpperArm') ?? -1;
  const idxRUArm = boneIdxBySan.get('Bip01_R_UpperArm') ?? -1;
  const idxLFArm = boneIdxBySan.get('Bip01_L_Forearm') ?? -1;
  const idxRFArm = boneIdxBySan.get('Bip01_R_Forearm') ?? -1;
  const idxLHand = boneIdxBySan.get('Bip01_L_Hand') ?? -1;
  const idxRHand = boneIdxBySan.get('Bip01_R_Hand') ?? -1;
  const idxLThigh = boneIdxBySan.get('Bip01_L_Thigh') ?? -1;
  const idxRThigh = boneIdxBySan.get('Bip01_R_Thigh') ?? -1;
  const idxLCalf = boneIdxBySan.get('Bip01_L_Calf') ?? -1;
  const idxRCalf = boneIdxBySan.get('Bip01_R_Calf') ?? -1;
  const idxLFoot = boneIdxBySan.get('Bip01_L_Foot') ?? -1;
  const idxRFoot = boneIdxBySan.get('Bip01_R_Foot') ?? -1;
  const idxLToe = boneIdxBySan.get('Bip01_L_Toe0') ?? -1;
  const idxRToe = boneIdxBySan.get('Bip01_R_Toe0') ?? -1;

  const isArmBone = (bi: number) =>
    bi === idxLFArm || bi === idxRFArm || bi === idxLHand || bi === idxRHand || bi >= 24;
  const isUpperArmBone = (bi: number) => bi === idxLUArm || bi === idxRUArm;
  const isTorsoBone = (bi: number) =>
    bi === idxSpine || bi === idxSpine1 || bi === idxSpine2 || bi === idxLClav || bi === idxRClav;
  const isLegBone = (bi: number) =>
    bi === idxPelvis || bi === idxLThigh || bi === idxRThigh || bi === idxLCalf || bi === idxRCalf;
  const isFootBone = (bi: number) =>
    bi === idxLFoot || bi === idxRFoot || bi === idxLToe || bi === idxRToe;

  const getBoneWeight = (vIdx: number, pred: (bi: number) => boolean): number => {
    if (!jntAttr || !wgtAttr) return 0;
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const bi = jntAttr.getComponent(vIdx, k);
      const w = wgtAttr.getComponent(vIdx, k);
      if (w > 0 && pred(bi)) sum += w;
    }
    return sum;
  };

  let headBoneY = gender === 'f' ? 1.527 : 1.588;
  const headBonePos = new THREE.Vector3();
  if (getBindBonePos(mesh, idxHead, headBonePos)) {
    headBoneY = headBonePos.y;
  }

  let headMinX = 9, headMaxX = -9;
  let headMinY = 9, headMaxY = -9;
  let headMinZ = 9, headMaxZ = -9;
  let torsoMinX = 9, torsoMaxX = -9;
  let torsoMinZ = 9, torsoMaxZ = -9;
  let lfMinX = 9, lfMaxX = -9, lfMinY = 9, lfMaxY = -9, lfMinZ = 9, lfMaxZ = -9;
  let rfMinX = 9, rfMaxX = -9, rfMinY = 9, rfMaxY = -9, rfMinZ = 9, rfMaxZ = -9;
  let maxArmY = 0;
  let minY = 9, maxY = -9;

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);

    if (getBoneWeight(i, (b) => b === idxHead) > 0.55) {
      headMinX = Math.min(headMinX, x);
      headMaxX = Math.max(headMaxX, x);
      headMinY = Math.min(headMinY, y);
      headMaxY = Math.max(headMaxY, y);
      headMinZ = Math.min(headMinZ, z);
      headMaxZ = Math.max(headMaxZ, z);
    }

    // Measure torso strictly in the spine/ribcage band so hanging hair/ponytails never push chestBackZ backward
    if (getBoneWeight(i, isTorsoBone) > 0.65 && Math.abs(x) < 0.24 && y < headBoneY - 0.14) {
      torsoMinX = Math.min(torsoMinX, x);
      torsoMaxX = Math.max(torsoMaxX, x);
      torsoMinZ = Math.min(torsoMinZ, z);
      torsoMaxZ = Math.max(torsoMaxZ, z);
    }

    if (getBoneWeight(i, isUpperArmBone) > 0.5) maxArmY = Math.max(maxArmY, y);

    if (getBoneWeight(i, (b) => b === idxLFoot || b === idxLToe) > 0.55) {
      lfMinX = Math.min(lfMinX, x); lfMaxX = Math.max(lfMaxX, x);
      lfMinY = Math.min(lfMinY, y); lfMaxY = Math.max(lfMaxY, y);
      lfMinZ = Math.min(lfMinZ, z); lfMaxZ = Math.max(lfMaxZ, z);
    }
    if (getBoneWeight(i, (b) => b === idxRFoot || b === idxRToe) > 0.55) {
      rfMinX = Math.min(rfMinX, x); rfMaxX = Math.max(rfMaxX, x);
      rfMinY = Math.min(rfMinY, y); rfMaxY = Math.max(rfMaxY, y);
      rfMinZ = Math.min(rfMinZ, z); rfMaxZ = Math.max(rfMaxZ, z);
    }
  }

  if (headMaxY < 1.0) {
    headMinX = -0.095; headMaxX = 0.095;
    headMinY = headBoneY - 0.04; headMaxY = headBoneY + 0.21;
    headMinZ = -0.135; headMaxZ = 0.11;
  }
  if (torsoMaxX < 0.05) {
    torsoMinX = -0.19; torsoMaxX = 0.19;
    torsoMinZ = -0.13; torsoMaxZ = 0.11;
  }
  if (lfMaxZ < -0.5 || lfMinZ > 1.0) {
    lfMinX = -0.19; lfMaxX = -0.06; lfMinY = 0; lfMaxY = 0.12; lfMinZ = -0.16; lfMaxZ = 0.12;
  }
  if (rfMaxZ < -0.5 || rfMinZ > 1.0) {
    rfMinX = 0.06; rfMaxX = 0.19; rfMinY = 0; rfMaxY = 0.12; rfMinZ = -0.16; rfMaxZ = 0.12;
  }

  const headCenter = new THREE.Vector3(
    (headMinX + headMaxX) * 0.5,
    (headMinY + headMaxY) * 0.5,
    (headMinZ + headMaxZ) * 0.5,
  );
  const headRadius = new THREE.Vector3(
    Math.max(0.076, (headMaxX - headMinX) * 0.5),
    Math.max(0.095, (headMaxY - headMinY) * 0.5),
    Math.max(0.090, (headMaxZ - headMinZ) * 0.5),
  );

  const eyeY = headBoneY + (headMaxY - headBoneY) * 0.34;

  // Pass 1b: measure exact front nose bridge Z & cranium core (excluding rear ponytails/buns)
  let noseBandMinZ = 9;
  let skullMinX = 9, skullMaxX = -9, skullMinZ = 9, skullMaxZ = -9;
  for (let i = 0; i < count; i++) {
    if (getBoneWeight(i, (b) => b === idxHead) <= 0.55) continue;
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    if (Math.abs(y - eyeY) <= 0.036 && Math.abs(x - headCenter.x) <= 0.042) {
      noseBandMinZ = Math.min(noseBandMinZ, z);
    }
    if (y >= eyeY + 0.015) {
      skullMinX = Math.min(skullMinX, x);
      skullMaxX = Math.max(skullMaxX, x);
      skullMinZ = Math.min(skullMinZ, z);
      skullMaxZ = Math.max(skullMaxZ, z);
    }
  }
  const noseTipZ = noseBandMinZ < 5 ? noseBandMinZ : headMinZ;
  // Clamp posterior skull depth to ~0.21m from forehead so rear ponytails do not slide hats backward
  const cappedSkullMaxZ = skullMinZ < 5 ? Math.min(skullMaxZ, skullMinZ + 0.215) : headMaxZ;
  const skullCenterX = skullMaxX > skullMinX ? (skullMinX + skullMaxX) * 0.5 : headCenter.x;
  const skullCenterZ = skullMinZ < 5 ? (skullMinZ + cappedSkullMaxZ) * 0.5 : headCenter.z;
  const skullWidth = skullMaxX > skullMinX
    ? Math.max(0.16, Math.min(0.22, skullMaxX - skullMinX))
    : Math.max(0.16, headRadius.x * 2);

  // Measure left/right natural foot splay yaw angle from bone pivot -> toe tip
  const computeFootYaw = (footIdx: number, toeIdx: number, fallback: number) => {
    const fPos = new THREE.Vector3();
    const tPos = new THREE.Vector3();
    if (!getBindBonePos(mesh, footIdx, fPos) || !getBindBonePos(mesh, toeIdx, tPos)) return fallback;
    const dx = tPos.x - fPos.x;
    const dz = tPos.z - fPos.z;
    if (dx * dx + dz * dz < 1e-4) return fallback;
    // Aligned sneaker toe points -Z. Rotating by yawRad around +Y sends (0, 0, -1) -> (-sin(yaw), 0, -cos(yaw))
    return Math.atan2(-dx, -dz);
  };

  const torsoTopY = Math.max(headBoneY - 0.08, maxArmY > 1.0 ? maxArmY + 0.04 : headBoneY - 0.11);
  const waistY = minY + (maxY - minY) * 0.52;
  const kneeY = minY + (maxY - minY) * 0.27;
  const ankleY = minY + (maxY - minY) * 0.078;

  const lWristPos = new THREE.Vector3(-0.58, 1.04, -0.08);
  const lForePos = new THREE.Vector3(-0.42, 1.23, 0.02);
  getBindBonePos(mesh, idxLHand, lWristPos);
  getBindBonePos(mesh, idxLFArm, lForePos);
  const lArmDir = new THREE.Vector3().subVectors(lWristPos, lForePos);
  if (lArmDir.lengthSq() < 1e-5) lArmDir.set(-0.6, -0.7, -0.35);
  lArmDir.normalize();

  const anchors: MeasuredPedAnchors = {
    headPivotY: headBoneY,
    headCenter,
    headRadius,
    skullCenterX,
    skullCenterZ,
    skullWidth,
    crownY: headMaxY,
    eyeY,
    noseTipZ,
    neckY: headBoneY - 0.055,
    torsoTopY,
    torsoMidY: (torsoTopY + waistY) * 0.52,
    waistY,
    kneeY,
    ankleY,
    chestHalfW: Math.max(0.14, (torsoMaxX - torsoMinX) * 0.5),
    chestFrontZ: Math.max(-0.16, torsoMinZ),
    chestBackZ: Math.min(0.145, Math.max(0.08, torsoMaxZ)),
    footLen: Math.max(0.22, lfMaxZ - lfMinZ),
    footWidth: Math.max(0.095, lfMaxX - lfMinX),
    lFootBox: {
      center: new THREE.Vector3((lfMinX + lfMaxX) * 0.5, (lfMinY + lfMaxY) * 0.5, (lfMinZ + lfMaxZ) * 0.5),
      size: new THREE.Vector3(Math.max(0.09, lfMaxX - lfMinX), Math.max(0.08, lfMaxY - lfMinY), Math.max(0.22, lfMaxZ - lfMinZ)),
      minY: lfMinY,
      yawRad: computeFootYaw(idxLFoot, idxLToe, 0.22),
    },
    rFootBox: {
      center: new THREE.Vector3((rfMinX + rfMaxX) * 0.5, (rfMinY + rfMaxY) * 0.5, (rfMinZ + rfMaxZ) * 0.5),
      size: new THREE.Vector3(Math.max(0.09, rfMaxX - rfMinX), Math.max(0.08, rfMaxY - rfMinY), Math.max(0.22, rfMaxZ - rfMinZ)),
      minY: rfMinY,
      yawRad: computeFootYaw(idxRFoot, idxRToe, -0.22),
    },
    lWristPos,
    lArmDir,
  };

  // Pass 2: Build packed vertex attributes for real-time garment/skin/hair/head-swap/shoe shader
  const mask0 = new Float32Array(count * 4);
  const mask1 = new Float32Array(count * 4);
  const meta = new Float32Array(count * 4);
  const heightSpan = Math.max(1.2, maxY - minY);

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);

    const wHead = getBoneWeight(i, (b) => b === idxHead);
    const wNeck = getBoneWeight(i, (b) => b === idxNeck);
    const wTorso = getBoneWeight(i, isTorsoBone);
    const wUArm = getBoneWeight(i, isUpperArmBone);
    const wArm = getBoneWeight(i, isArmBone);
    const wLeg = getBoneWeight(i, isLegBone);
    const wFoot = getBoneWeight(i, isFootBone);

    const isHeadGeo = wHead + wNeck * 0.65 > 0.52 || y > headBoneY - 0.03;

    const onCrown = y > anchors.eyeY + 0.055;
    const onBackSkull = z > headCenter.z - 0.01 && y > headBoneY - 0.01;
    const onSideBurn = Math.abs(x) > headRadius.x * 0.72 && y > anchors.eyeY - 0.015;
    const hairW = isHeadGeo && (onCrown || onBackSkull || onSideBurn) ? Math.min(1, wHead + wNeck * 0.3) : 0;

    const headSkinW = isHeadGeo ? Math.max(0, 1 - hairW) * Math.min(1, wHead + wNeck) : 0;

    const nearFrontFace = isHeadGeo && z < headCenter.z - headRadius.z * 0.35;
    const nearEyeBand =
      nearFrontFace && Math.abs(y - anchors.eyeY) < 0.032 && Math.abs(x) < headRadius.x * 0.62;
    const eyeKeep = nearEyeBand ? 1.0 : 0.0;

    const bodySkinW = wArm > 0.45 ? 1.0 : 0.0;
    const legSkinCandidate = wLeg > 0.5 && y < kneeY + 0.03 && y > ankleY ? 1.0 : 0.0;

    let shirtW = 0;
    let pantsW = 0;
    let shoeW = 0;
    let armFlag = 0;

    if (!isHeadGeo) {
      if (wFoot > 0.45 || y < ankleY) {
        shoeW = 1.0;
      } else if (y < waistY && wLeg > 0.35) {
        pantsW = 1.0;
      } else if (wTorso + wUArm > 0.42 && y >= waistY) {
        shirtW = 1.0;
        if (wUArm > 0.4) armFlag = 1.0;
      } else if (wArm > 0.45 && y >= waistY - 0.15) {
        armFlag = 0.5;
      }
    }

    const i4 = i * 4;
    mask0[i4] = headSkinW;
    mask0[i4 + 1] = Math.max(bodySkinW, legSkinCandidate * 0.5);
    mask0[i4 + 2] = hairW;
    mask0[i4 + 3] = eyeKeep;

    mask1[i4] = shirtW;
    mask1[i4 + 1] = pantsW;
    mask1[i4 + 2] = shoeW;
    mask1[i4 + 3] = armFlag;

    meta[i4] = x;
    meta[i4 + 1] = (y - minY) / heightSpan;
    meta[i4 + 2] = z;
    meta[i4 + 3] = isHeadGeo ? 1.0 : 0.0;
  }

  geom.setAttribute('aPedMask0', new THREE.BufferAttribute(mask0, 4));
  geom.setAttribute('aPedMask1', new THREE.BufferAttribute(mask1, 4));
  geom.setAttribute('aPedMeta', new THREE.BufferAttribute(meta, 4));

  classifiedGeomCache.set(geom, anchors);
  return anchors;
}

// ---------------------------------------------------------------------------
// Real-Time PBR Shader Material (Clothing, Skin-to-Black, Hair, Head-Swap, Shoe-Tuck)
// ---------------------------------------------------------------------------
interface PedShaderUniforms {
  uSkinColor: { value: THREE.Color };
  uSkinActive: { value: number };
  uSkinLuma: { value: number };
  uHairColor: { value: THREE.Color };
  uHairActive: { value: number };
  uShirtColor: { value: THREE.Color };
  uShirtSec: { value: THREE.Color };
  uShirtAcc: { value: THREE.Color };
  uShirtPattern: { value: number };
  uShirtLongSleeve: { value: number };
  uShirtActive: { value: number };
  uPantsColor: { value: THREE.Color };
  uPantsSec: { value: THREE.Color };
  uPantsAcc: { value: THREE.Color };
  uPantsPattern: { value: number };
  uPantsCutY: { value: number };
  uPantsActive: { value: number };
  uShoeHidden: { value: number };
  uHatTuck: { value: number };
  uSkullCenter: { value: THREE.Vector3 };
  uEyeY: { value: number };
  uGloveColor: { value: THREE.Color };
  uGloveActive: { value: number };
  uHeadClipMode: { value: number };
}

function createUniformSet(): PedShaderUniforms {
  return {
    uSkinColor: { value: new THREE.Color('#d8b094') },
    uSkinActive: { value: 0 },
    uSkinLuma: { value: 0.65 },
    uHairColor: { value: new THREE.Color('#141418') },
    uHairActive: { value: 0 },
    uShirtColor: { value: new THREE.Color('#181a1f') },
    uShirtSec: { value: new THREE.Color('#2c3038') },
    uShirtAcc: { value: new THREE.Color('#ffffff') },
    uShirtPattern: { value: 0 },
    uShirtLongSleeve: { value: 0 },
    uShirtActive: { value: 0 },
    uPantsColor: { value: new THREE.Color('#1d4da8') },
    uPantsSec: { value: new THREE.Color('#15274e') },
    uPantsAcc: { value: new THREE.Color('#ffffff') },
    uPantsPattern: { value: 0 },
    uPantsCutY: { value: 0 },
    uPantsActive: { value: 0 },
    uShoeHidden: { value: 0 },
    uHatTuck: { value: 0 },
    uSkullCenter: { value: new THREE.Vector3(0, 1.62, 0.04) },
    uEyeY: { value: 1.59 },
    uGloveColor: { value: new THREE.Color('#181a1f') },
    uGloveActive: { value: 0 },
    uHeadClipMode: { value: 0 },
  };
}

function patternToCode(pattern: WardrobeItem['pattern']): number {
  switch (pattern) {
    case 'raglan': return 1;
    case 'stripe': return 2;
    case 'drift': return 3;
    case 'plaid': return 4;
    case 'camo': return 5;
    case 'hivis': return 6;
    case 'ripped': return 7;
    case 'number22': return 8;
    case 'carbon': return 9;
    default: return 0;
  }
}

export function createCustomizedPedMaterial(
  baseMat: THREE.MeshStandardMaterial,
  cacheSuffix: string,
): { material: THREE.MeshStandardMaterial; uniforms: PedShaderUniforms } {
  const mat = baseMat.clone();
  mat.name = `${baseMat.name || 'ped'}_wardrobe_${cacheSuffix}`;
  const uniforms = createUniformSet();
  (mat.userData as { pedUniforms?: PedShaderUniforms }).pedUniforms = uniforms;
  mat.customProgramCacheKey = () => 'ped_wardrobe_shader_v3';

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aPedMask0;
        attribute vec4 aPedMask1;
        attribute vec4 aPedMeta;
        varying vec4 vPedMask0;
        varying vec4 vPedMask1;
        varying vec4 vPedMeta;
        uniform float uShoeHidden;
        uniform float uHatTuck;
        uniform vec3 uSkullCenter;
        uniform float uEyeY;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPedMask0 = aPedMask0;
        vPedMask1 = aPedMask1;
        vPedMeta = aPedMeta;
        if (uShoeHidden > 0.5 && aPedMask1.z > 0.5 && aPedMeta.y < 0.068) {
          // Tuck painted model shoes cleanly inside 3D sneaker meshes to eliminate toe/heel poke-through
          vec3 footCore = vec3(sign(aPedMeta.x) * 0.132, 0.055, -0.025);
          transformed = mix(transformed, footCore, 0.42);
        }
        if (uHatTuck > 0.5 && aPedMeta.w > 0.5) {
          if (uHatTuck < 1.5) {
            // Full/open/flight/tactical helmet: smoothly tuck upper skull & rear hair volume inside shell
            float aboveBrow = smoothstep(uEyeY - 0.004, uEyeY + 0.048, aPedMeta.z > -0.02 ? aPedMeta.z + uEyeY + 0.03 : transformed.y);
            float crownH = smoothstep(uEyeY + 0.004, uEyeY + 0.052, transformed.y);
            float rearHair = smoothstep(0.055, 0.115, transformed.z - uSkullCenter.z) * smoothstep(uEyeY - 0.095, uEyeY - 0.015, transformed.y);
            float tuck = max(crownH * 0.85, rearHair * 0.72) * (1.0 - aPedMask0.w * 0.95);
            vec3 core = vec3(uSkullCenter.x, uEyeY + 0.038, uSkullCenter.z - 0.012);
            transformed = mix(transformed, core, clamp(tuck * 0.42, 0.0, 0.42));
            // Pull far-back buns/ponytails straight inside helmet dome
            if (transformed.z > uSkullCenter.z + 0.088 && transformed.y > uEyeY - 0.04) {
              transformed.z = mix(transformed.z, uSkullCenter.z + 0.072, 0.85);
            }
          } else if (uHatTuck < 2.5) {
            // Caps, fedoras, straw hats: gently tuck tall crown hair/buns so nothing pokes through top
            float topTuck = smoothstep(uEyeY + 0.058, uEyeY + 0.112, transformed.y);
            vec3 topCore = vec3(uSkullCenter.x, uEyeY + 0.068, uSkullCenter.z - 0.008);
            transformed = mix(transformed, topCore, topTuck * 0.36);
          } else {
            // Full-face mask: slight front nose/cheek recess so zero skin pokes through mask surface
            float faceMaskBand = smoothstep(0.01, -0.05, transformed.z - uSkullCenter.z) * smoothstep(uEyeY - 0.11, uEyeY - 0.06, transformed.y) * (1.0 - smoothstep(uEyeY + 0.06, uEyeY + 0.11, transformed.y));
            transformed.z = mix(transformed.z, uSkullCenter.z - 0.05, faceMaskBand * 0.25);
          }
        }`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vPedMask0;
        varying vec4 vPedMask1;
        varying vec4 vPedMeta;
        uniform vec3 uSkinColor;
        uniform float uSkinActive;
        uniform float uSkinLuma;
        uniform vec3 uHairColor;
        uniform float uHairActive;
        uniform vec3 uShirtColor;
        uniform vec3 uShirtSec;
        uniform vec3 uShirtAcc;
        uniform float uShirtPattern;
        uniform float uShirtLongSleeve;
        uniform float uShirtActive;
        uniform vec3 uPantsColor;
        uniform vec3 uPantsSec;
        uniform vec3 uPantsAcc;
        uniform float uPantsPattern;
        uniform float uPantsCutY;
        uniform float uPantsActive;
        uniform float uShoeHidden;
        uniform vec3 uGloveColor;
        uniform float uGloveActive;
        uniform float uHeadClipMode;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        if (uHeadClipMode > 0.5 && uHeadClipMode < 1.5 && vPedMeta.w > 0.5) discard;
        if (uHeadClipMode > 1.5 && vPedMeta.w < 0.5) discard;

        float texLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        float sat = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b) - min(min(diffuseColor.r, diffuseColor.g), diffuseColor.b);

        float isEyeDetail = vPedMask0.w * (step(0.68, texLuma) * (1.0 - smoothstep(0.05, 0.22, sat)) + (1.0 - smoothstep(0.06, 0.18, texLuma)));
        float isWarmSkinHue = step(diffuseColor.b, diffuseColor.r + 0.02) * smoothstep(0.03, 0.14, diffuseColor.r - diffuseColor.b * 0.85);
        float isSkinTexel = max(vPedMask0.x * (1.0 - isEyeDetail), vPedMask0.y * isWarmSkinHue);

        if (uHairActive > 0.5 && vPedMask0.z > 0.25) {
          float hairProtect = 1.0 - smoothstep(0.08, 0.18, diffuseColor.r - diffuseColor.b) * step(0.32, texLuma) * step(vPedMeta.y, 0.90) * step(-0.04, -vPedMeta.z);
          float hShade = clamp(texLuma * 1.45 + 0.25, 0.25, 1.35);
          diffuseColor.rgb = mix(diffuseColor.rgb, uHairColor * hShade, vPedMask0.z * hairProtect);
        }

        if (uSkinActive > 0.5 && isSkinTexel > 0.2) {
          float relShade = clamp(texLuma / 0.56, 0.28, 1.32);
          vec3 recoloredSkin = uSkinColor * pow(relShade, mix(1.05, 0.72, 1.0 - uSkinLuma));
          diffuseColor.rgb = mix(diffuseColor.rgb, recoloredSkin, clamp(isSkinTexel, 0.0, 1.0));
        }

        if (uGloveActive > 0.5 && vPedMask1.w > 0.35 && vPedMask1.w < 0.75 && vPedMeta.y < 0.58) {
          float gShade = clamp(texLuma * 1.1 + 0.25, 0.35, 1.15);
          diffuseColor.rgb = mix(diffuseColor.rgb, uGloveColor * gShade, 0.88);
        }

        float effectiveShirt = vPedMask1.x;
        if (uShirtLongSleeve > 0.5 && vPedMask1.w > 0.35 && vPedMask1.w < 0.75 && vPedMeta.y >= 0.54) {
          effectiveShirt = max(effectiveShirt, 0.92);
        }
        if (uShirtActive > 0.5 && effectiveShirt > 0.25) {
          float cShade = clamp(texLuma * 1.18 + 0.30, 0.38, 1.25);
          vec3 garment = uShirtColor;
          if (uShirtPattern > 0.5 && uShirtPattern < 1.5) {
            if (vPedMask1.w > 0.35 || abs(vPedMeta.x) > 0.145) garment = uShirtSec;
          } else if (uShirtPattern > 1.5 && uShirtPattern < 2.5) {
            float stripe = step(abs(vPedMeta.x), 0.032) * step(vPedMeta.z, 0.04);
            garment = mix(uShirtColor, uShirtAcc, stripe * 0.9);
          } else if (uShirtPattern > 2.5 && uShirtPattern < 3.5) {
            float emblem = step(abs(vPedMeta.x), 0.09) * step(0.69, vPedMeta.y) * step(vPedMeta.y, 0.76) * step(vPedMeta.z, 0.02);
            float chk = step(0.5, fract(vPedMeta.x * 26.0 + floor(vPedMeta.y * 42.0) * 0.5));
            garment = mix(uShirtColor, uShirtAcc, emblem * (0.45 + 0.55 * chk));
          } else if (uShirtPattern > 3.5 && uShirtPattern < 4.5) {
            float gx = step(0.65, fract(vPedMeta.x * 18.0));
            float gy = step(0.65, fract(vPedMeta.y * 28.0));
            garment = mix(uShirtColor, uShirtSec, max(gx, gy) * 0.7);
            garment = mix(garment, uShirtAcc, gx * gy * 0.65);
          } else if (uShirtPattern > 4.5 && uShirtPattern < 5.5) {
            float n = fract(sin(dot(floor(vPedMeta.xy * vec2(22.0, 28.0)), vec2(12.9898, 78.233))) * 43758.5453);
            garment = n > 0.64 ? uShirtSec : (n < 0.25 ? uShirtAcc * 0.65 : uShirtColor);
          } else if (uShirtPattern > 5.5 && uShirtPattern < 6.5) {
            float band = step(abs(vPedMeta.y - 0.64), 0.018) + step(abs(vPedMeta.y - 0.74), 0.016);
            garment = mix(uShirtColor, vec3(0.92, 0.96, 1.0), clamp(band, 0.0, 1.0));
          } else if (uShirtPattern > 8.5 && uShirtPattern < 9.5) {
            float weave = fract(vPedMeta.x * 42.0 + vPedMeta.y * 42.0);
            garment = mix(uShirtColor, uShirtSec, step(0.5, weave) * 0.45);
            float pad = step(abs(vPedMeta.x), 0.12) * step(0.76, vPedMeta.y) * step(abs(vPedMeta.x) - 0.09, 0.025);
            garment = mix(garment, uShirtAcc, pad * 0.55);
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, garment * cShade, effectiveShirt);
        }

        if (uPantsActive > 0.5 && vPedMask1.y > 0.35) {
          float pShade = clamp(texLuma * 1.15 + 0.30, 0.36, 1.25);
          if (uPantsCutY > 0.01 && vPedMeta.y < uPantsCutY) {
            vec3 bareLeg = uSkinActive > 0.5 ? uSkinColor : vec3(0.76, 0.58, 0.46);
            float hem = 1.0 - smoothstep(0.0, 0.014, uPantsCutY - vPedMeta.y);
            diffuseColor.rgb = mix(bareLeg * clamp(texLuma * 1.3 + 0.25, 0.35, 1.15), uPantsColor * 0.45, hem * 0.65);
          } else {
            vec3 legCol = uPantsColor;
            if (uPantsPattern > 1.5 && uPantsPattern < 2.5) {
              float sideStripe = step(0.11, abs(vPedMeta.x)) * step(abs(vPedMeta.z), 0.025);
              legCol = mix(legCol, uPantsAcc, sideStripe);
            } else if (uPantsPattern > 4.5 && uPantsPattern < 5.5) {
              float n = fract(sin(dot(floor(vPedMeta.xy * vec2(18.0, 24.0)), vec2(19.1, 71.7))) * 19381.1);
              legCol = n > 0.62 ? uPantsSec : uPantsColor;
            } else if (uPantsPattern > 6.5 && uPantsPattern < 7.5) {
              vec3 kneeSkin = uSkinActive > 0.5 ? uSkinColor : vec3(0.78, 0.60, 0.48);
              float slash = (step(abs(vPedMeta.y - 0.29), 0.016) + step(abs(vPedMeta.y - 0.38), 0.012)) * step(vPedMeta.z, 0.0) * step(0.035, abs(vPedMeta.x));
              legCol = mix(legCol, kneeSkin, clamp(slash, 0.0, 1.0));
            } else if (uPantsPattern > 7.5 && uPantsPattern < 8.5) {
              float patch22 = step(0.04, -vPedMeta.x) * step(-vPedMeta.x, 0.13) * step(0.36, vPedMeta.y) * step(vPedMeta.y, 0.40) * step(vPedMeta.z, 0.0);
              float side = step(0.125, abs(vPedMeta.x)) * step(abs(vPedMeta.z), 0.018);
              legCol = mix(legCol, uPantsAcc, clamp(patch22 + side * 0.7, 0.0, 1.0));
            }
            diffuseColor.rgb = mix(diffuseColor.rgb, legCol * pShade, vPedMask1.y);
          }
        }

        if (uShoeHidden > 0.5 && vPedMask1.z > 0.5) {
          diffuseColor.rgb = vec3(0.10, 0.11, 0.13);
        }`,
      );
  };
  return { material: mat, uniforms };
}

// ---------------------------------------------------------------------------
// Exact Anatomical Alignment Math (in bind-pose Model space inside bone mounts)
// ---------------------------------------------------------------------------
export interface PlacementTransform {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
}

/**
 * Computes exact position, orientation, and uniform/proportional scale so that
 * any oriented real 3D wearable asset (-Z front, +Z back, +Y up) fits tightly on
 * a measured Bip01 skeleton without floating, shrinking, rotating backwards, or clipping.
 */
export function computeWearablePlacement(
  category: WardrobeCategory,
  item: WardrobeItem,
  bounds: THREE.Box3,
  size: THREE.Vector3,
  center: THREE.Vector3,
  anchors: MeasuredPedAnchors,
  isLeft = true,
): PlacementTransform {
  const spec = (isLeft ? item.shoeLeftModel : item.shoeRightModel) ?? item.model;
  const fit = spec?.fitScale ?? 1.0;
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);

  const safeW = Math.max(1e-5, size.x);
  const safeH = Math.max(1e-5, size.y);
  const safeD = Math.max(1e-5, size.z);

  if (category === 'glasses') {
    // Scale width cleanly across skull ear-to-ear width (~0.172m)
    const s = (anchors.skullWidth * fit) / safeW;
    scale.setScalar(s);
    const frontTargetZ = anchors.noseTipZ - 0.011 + (spec?.seatBiasZ ?? 0);
    pos.set(
      anchors.skullCenterX - center.x * s,
      anchors.eyeY - center.y * s + 0.004,
      frontTargetZ - bounds.min.z * s,
    );
    return { position: pos, quaternion: quat, scale };
  }

  if (category === 'hats') {
    let targetW = anchors.skullWidth * 1.24 * fit;
    if (item.style === 'full_helmet') {
      targetW = anchors.skullWidth * 1.44 * fit;
    } else if (item.style === 'flight_helmet') {
      targetW = anchors.skullWidth * 1.38 * fit;
    } else if (item.style === 'open_helmet' || item.style === 'tactical_helmet') {
      targetW = anchors.skullWidth * 1.36 * fit;
    } else if (item.style === 'fedora' || item.style === 'straw') {
      targetW = anchors.skullWidth * 1.94 * fit;
    } else if (item.style === 'crown') {
      targetW = anchors.skullWidth * 0.94 * fit;
    }

    const s = targetW / safeW;
    scale.setScalar(s);
    const scaledH = safeH * s;
    const sinkFrac = spec?.seatBiasY ?? 0.34;
    const targetTopY = anchors.crownY + scaledH * (1 - sinkFrac);
    pos.set(
      anchors.skullCenterX - center.x * s,
      targetTopY - bounds.max.y * s,
      anchors.skullCenterZ - center.z * s + (spec?.seatBiasZ ?? 0),
    );
    return { position: pos, quaternion: quat, scale };
  }

  if (category === 'masks') {
    if (item.style === 'necklace') {
      // Collarbone necklace mounted on torsoMount
      const targetW = anchors.chestHalfW * 1.06 * fit;
      const s = targetW / safeW;
      scale.setScalar(s);
      const targetTopY = anchors.neckY - 0.008;
      pos.set(
        -center.x * s,
        targetTopY - bounds.max.y * s,
        anchors.chestFrontZ * 0.42 - center.z * s - 0.012,
      );
      return { position: pos, quaternion: quat, scale };
    }
    if (item.style === 'face_mask') {
      // Sculpted full-face mask aligned snugly over nose, cheeks, and eyes
      const s = (anchors.skullWidth * 1.16 * fit) / safeW;
      scale.setScalar(s);
      const frontTargetZ = anchors.noseTipZ - 0.022;
      pos.set(
        anchors.skullCenterX - center.x * s,
        anchors.eyeY - 0.026 - center.y * s,
        frontTargetZ - bounds.min.z * s,
      );
      return { position: pos, quaternion: quat, scale };
    }
    // Over-ear studio headphones hugging crown + ears cleanly
    const s = (anchors.skullWidth * 1.24 * fit) / safeW;
    scale.setScalar(s);
    const targetTopY = anchors.crownY + 0.026;
    pos.set(
      anchors.skullCenterX - center.x * s,
      targetTopY - bounds.max.y * s,
      anchors.skullCenterZ - center.z * s,
    );
    return { position: pos, quaternion: quat, scale };
  }

  if (category === 'bags') {
    // True ergonomic school backpack / daypack (~29-33cm wide × 42-46cm tall) hugging spine closely
    const targetW = (item.style === 'duffel' ? anchors.chestHalfW * 2.05 : anchors.chestHalfW * 1.62) * fit;
    const sW = targetW / safeW;
    const maxPackH = Math.max(0.38, (anchors.torsoTopY - anchors.waistY) * 0.94);
    const s = Math.min(sW, maxPackH / safeH);
    scale.setScalar(s);

    const targetTopY = anchors.torsoTopY - (item.style === 'satchel' ? 0.14 : 0.015);
    // School packs include shoulder straps in front (-Z), so seat deeper so straps wrap torso cleanly
    const tuckIn = item.style === 'school_bag' ? 0.115 : (item.style === 'jetpack' ? 0.032 : 0.048);
    const targetFrontZ = anchors.chestBackZ - tuckIn;
    pos.set(
      -center.x * s,
      targetTopY - bounds.max.y * s,
      targetFrontZ - bounds.min.z * s,
    );
    return { position: pos, quaternion: quat, scale };
  }

  if (category === 'shoes') {
    const footBox = isLeft ? anchors.lFootBox : anchors.rFootBox;
    const targetLen = footBox.size.z * fit;
    const sLen = targetLen / safeD;
    // Preserve realistic shoe width while preventing giant clown-shoe horizontal inflation
    const maxSWidth = (Math.max(0.11, footBox.size.x) * 1.15) / safeW;
    const s = Math.min(sLen, maxSWidth * 1.06);
    scale.setScalar(s);

    quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), footBox.yawRad);

    // Compute center & min.y offset after rotating around Y by footBox.yawRad
    const rotatedCenter = center.clone().multiplyScalar(s).applyQuaternion(quat);
    const floorY = Math.max(0, footBox.minY);
    pos.set(
      footBox.center.x - rotatedCenter.x,
      floorY - bounds.min.y * s,
      footBox.center.z - rotatedCenter.z,
    );
    return { position: pos, quaternion: quat, scale };
  }

  if (category === 'gloves') {
    // Wristwatch aligned perpendicular to left forearm axis right at wrist joint
    const wristDiameter = 0.072 * fit;
    const s = wristDiameter / Math.max(safeW, safeH);
    scale.setScalar(s);

    // Rotate X axis (band loop axis) onto forearm direction
    const xAxis = new THREE.Vector3(1, 0, 0);
    quat.setFromUnitVectors(xAxis, anchors.lArmDir);
    const shiftedCenter = center.clone().multiplyScalar(s).applyQuaternion(quat);
    const wristPos = anchors.lWristPos.clone().addScaledVector(anchors.lArmDir, -0.025);
    pos.copy(wristPos).sub(shiftedCenter);
    return { position: pos, quaternion: quat, scale };
  }

  return { position: pos, quaternion: quat, scale };
}

/**
 * Mounts an aligned 3D wearable onto a bind-pose mount Group with exact anatomical fit.
 */
export function placeWearableIntoMount(
  mount: THREE.Group,
  aligned: AlignedWearableInstance,
  category: WardrobeCategory,
  item: WardrobeItem,
  anchors: MeasuredPedAnchors,
  isLeft = true,
): THREE.Group {
  const xform = computeWearablePlacement(
    category,
    item,
    aligned.bounds,
    aligned.size,
    aligned.center,
    anchors,
    isLeft,
  );
  aligned.root.position.copy(xform.position);
  aligned.root.quaternion.copy(xform.quaternion);
  aligned.root.scale.copy(xform.scale);
  mount.add(aligned.root);
  return aligned.root;
}

// ---------------------------------------------------------------------------
// Unified Async-Safe Wardrobe Rig Controller
// ---------------------------------------------------------------------------
export function attachWardrobeRig(
  pedRoot: THREE.Object3D,
  bodyAvatarId: string,
  gender: PedGender,
  initialConfig: WardrobeConfig,
): AppliedWardrobeHandle {
  const { lod0Mesh, bonesByName } = findSkinnedMeshAndBones(pedRoot);
  if (!lod0Mesh) {
    return { updateConfig: () => {}, setHoverPreview: () => {}, dispose: () => {} };
  }

  const anchors = measureAndTagPedGeometry(lod0Mesh, gender);
  const { material: customMat, uniforms } = createCustomizedPedMaterial(
    lod0Mesh.material as THREE.MeshStandardMaterial,
    `${bodyAvatarId}_${Math.random().toString(36).slice(2, 6)}`,
  );
  lod0Mesh.material = customMat;

  const headMount = createNormalizedBoneMount(lod0Mesh, 'Bip01 Head', bonesByName, 'WardrobeHeadMount');
  const torsoMount = createNormalizedBoneMount(lod0Mesh, 'Bip01 Spine2', bonesByName, 'WardrobeTorsoMount');
  const lFootMount = createNormalizedBoneMount(lod0Mesh, 'Bip01 L Foot', bonesByName, 'WardrobeLFootMount');
  const rFootMount = createNormalizedBoneMount(lod0Mesh, 'Bip01 R Foot', bonesByName, 'WardrobeRFootMount');
  const lHandMount = createNormalizedBoneMount(lod0Mesh, 'Bip01 L Hand', bonesByName, 'WardrobeLHandMount');

  let activeCfg = initialConfig;
  let hoverPatch: Partial<WardrobeConfig> | null = null;
  let swappedHeadMesh: THREE.SkinnedMesh | null = null;
  let swappedHeadUniforms: PedShaderUniforms | null = null;
  let activeHeadId = '__match__';
  let headSwapSeq = 0;
  let disposed = false;

  // Slot sequence guards prevent stale async GLB fetches from colliding with quick taps
  const slotSeq: Record<string, number> = {};
  const activeWearables: Partial<Record<string, THREE.Group>> = {};

  const clearSlot = (slotKey: string) => {
    const existing = activeWearables[slotKey];
    if (existing) {
      existing.parent?.remove(existing);
      disposeWearableBranch(existing);
      delete activeWearables[slotKey];
    }
  };

  const syncWearableSlot = (
    slotKey: string,
    mount: THREE.Group | null,
    category: WardrobeCategory,
    item: WardrobeItem,
    modelSpec: WearableModelSpec | undefined,
    isLeft = true,
  ) => {
    const seq = (slotSeq[slotKey] = (slotSeq[slotKey] ?? 0) + 1);
    if (!mount || item.id === 'none' || !modelSpec) {
      clearSlot(slotKey);
      return;
    }

    const currentGroup = activeWearables[slotKey];
    if (currentGroup && currentGroup.userData._itemId === item.id && currentGroup.userData._url === modelSpec.url) {
      return;
    }

    void (async () => {
      try {
        const gltf = await loadWearableGltfCached(modelSpec.url);
        if (disposed || slotSeq[slotKey] !== seq) return;

        clearSlot(slotKey);
        const aligned = buildAlignedWearableFromGltf(gltf, modelSpec);
        aligned.root.userData._itemId = item.id;
        aligned.root.userData._url = modelSpec.url;
        placeWearableIntoMount(mount, aligned, category, item, anchors, isLeft);
        activeWearables[slotKey] = aligned.root;
      } catch {
        if (!disposed && slotSeq[slotKey] === seq) {
          clearSlot(slotKey);
        }
      }
    })();
  };

  const applyUniformSync = (cfg: WardrobeConfig, targetU: PedShaderUniforms) => {
    const skin = getSkinTonePreset(cfg.skinToneId);
    targetU.uSkinActive.value = skin.id === '__original__' ? 0 : 1;
    targetU.uSkinColor.value.set(skin.hex);
    targetU.uSkinLuma.value = skin.targetLuma;

    const hairCustom = cfg.hairStyleId !== '__original__';
    targetU.uHairActive.value = hairCustom ? 1 : 0;
    targetU.uHairColor.value.set(cfg.hairColor);

    const shirt = getWardrobeItem('shirts', cfg.shirtId);
    targetU.uShirtActive.value = shirt.id === 'none' ? 0 : 1;
    targetU.uShirtColor.value.set(shirt.primaryColor);
    targetU.uShirtSec.value.set(shirt.secondaryColor);
    targetU.uShirtAcc.value.set(shirt.accentColor);
    targetU.uShirtPattern.value = patternToCode(shirt.pattern);
    targetU.uShirtLongSleeve.value =
      ['raglan', 'hoodie', 'leather', 'varsity', 'flannel', 'blazer', 'race_suit'].includes(shirt.style) ? 1 : 0;

    const pants = getWardrobeItem('pants', cfg.pantsId);
    targetU.uPantsActive.value = pants.id === 'none' ? 0 : 1;
    targetU.uPantsColor.value.set(pants.primaryColor);
    targetU.uPantsSec.value.set(pants.secondaryColor);
    targetU.uPantsAcc.value.set(pants.accentColor);
    targetU.uPantsPattern.value = patternToCode(pants.pattern);
    targetU.uPantsCutY.value =
      pants.style === 'shorts' || pants.style === 'skirt'
        ? 0.365
        : pants.style === 'cargo_shorts'
          ? 0.275
          : 0.0;

    const shoes = getWardrobeItem('shoes', cfg.shoesId);
    targetU.uShoeHidden.value = shoes.id !== 'none' && Boolean(shoes.model) ? 1 : 0;

    const hat = getWardrobeItem('hats', cfg.hatId);
    const mask = getWardrobeItem('masks', cfg.maskId);
    let hatTuckMode = 0;
    if (hat.id !== 'none' && hat.model) {
      if (['full_helmet', 'open_helmet', 'tactical_helmet', 'flight_helmet'].includes(hat.style)) {
        hatTuckMode = 1;
      } else if (['fedora', 'straw', 'cap'].includes(hat.style)) {
        hatTuckMode = 2;
      }
    } else if (mask.id !== 'none' && mask.style === 'face_mask') {
      hatTuckMode = 3;
    }
    targetU.uHatTuck.value = hatTuckMode;
    targetU.uSkullCenter.value.set(anchors.skullCenterX, anchors.eyeY + 0.04, anchors.skullCenterZ);
    targetU.uEyeY.value = anchors.eyeY;

    const gloves = getWardrobeItem('gloves', cfg.glovesId);
    targetU.uGloveActive.value = gloves.id !== 'none' && !gloves.model ? 1 : 0;
    targetU.uGloveColor.value.set(gloves.primaryColor);
  };

  const syncHeadSwap = (wantHeadId: string, effectiveCfg: WardrobeConfig) => {
    const resolvedHead = wantHeadId === '__match__' || wantHeadId === bodyAvatarId ? '__match__' : wantHeadId;
    if (resolvedHead === activeHeadId) {
      if (swappedHeadUniforms) applyUniformSync(effectiveCfg, swappedHeadUniforms);
      return;
    }
    activeHeadId = resolvedHead;
    const seq = ++headSwapSeq;

    if (swappedHeadMesh) {
      swappedHeadMesh.parent?.remove(swappedHeadMesh);
      swappedHeadMesh.geometry.dispose();
      (swappedHeadMesh.material as THREE.Material).dispose();
      swappedHeadMesh = null;
      swappedHeadUniforms = null;
    }

    if (resolvedHead === '__match__') {
      uniforms.uHeadClipMode.value = 0;
      return;
    }

    void (async () => {
      try {
        const src = await loadPedIndex();
        const headMeta = src.byId.get(resolvedHead);
        if (!headMeta || disposed || seq !== headSwapSeq) return;

        const [gltf, headBaseMat] = await Promise.all([
          loadPedGltfCached(resolvedHead, src.baseUrl),
          loadPedMaterialCached(resolvedHead, src.baseUrl),
        ]);
        if (disposed || seq !== headSwapSeq) return;

        let srcSkinned: THREE.SkinnedMesh | null = null;
        gltf.scene.traverse((obj) => {
          const sm = obj as THREE.SkinnedMesh;
          if (sm.isSkinnedMesh && !srcSkinned && !/LOD[12]/i.test(sm.name || '')) {
            srcSkinned = sm;
          }
        });
        if (!srcSkinned) return;

        const clonedGeom = (srcSkinned as THREE.SkinnedMesh).geometry.clone();
        const headMesh = new THREE.SkinnedMesh(clonedGeom, headBaseMat);
        headMesh.name = `SwappedHead_${resolvedHead}`;
        headMesh.frustumCulled = false;
        headMesh.castShadow = lod0Mesh.castShadow;
        headMesh.receiveShadow = lod0Mesh.receiveShadow;

        headMesh.bind((srcSkinned as THREE.SkinnedMesh).skeleton, lod0Mesh.bindMatrix);
        const headAnchors = measureAndTagPedGeometry(headMesh, headMeta.g);

        const dy = anchors.headPivotY - headAnchors.headPivotY;
        const dz = anchors.skullCenterZ - headAnchors.skullCenterZ;
        if (Math.abs(dy) > 0.002 || Math.abs(dz) > 0.002) {
          clonedGeom.translate(0, dy, dz * 0.65);
        }

        headMesh.bind(lod0Mesh.skeleton, lod0Mesh.bindMatrix);

        const { material: hMat, uniforms: hUniforms } = createCustomizedPedMaterial(headBaseMat, `swap_${resolvedHead}`);
        hUniforms.uHeadClipMode.value = 2;
        applyUniformSync(effectiveCfg, hUniforms);
        headMesh.material = hMat;

        lod0Mesh.parent?.add(headMesh);
        swappedHeadMesh = headMesh;
        swappedHeadUniforms = hUniforms;
        uniforms.uHeadClipMode.value = 1;
      } catch {
        uniforms.uHeadClipMode.value = 0;
      }
    })();
  };

  const applyEffective = (cfg: WardrobeConfig) => {
    if (disposed) return;

    const build = getBodyBuildPreset(cfg.bodyBuildId);
    pedRoot.scale.set(build.shoulderScale, build.heightScale, build.chestDepth);

    applyUniformSync(cfg, uniforms);
    syncHeadSwap(cfg.headId, cfg);

    const hat = getWardrobeItem('hats', cfg.hatId);
    syncWearableSlot('hat', headMount, 'hats', hat, hat.model);

    const glasses = getWardrobeItem('glasses', cfg.glassesId);
    syncWearableSlot('glasses', headMount, 'glasses', glasses, glasses.model);

    const mask = getWardrobeItem('masks', cfg.maskId);
    const maskMount = mask.style === 'necklace' ? torsoMount : headMount;
    syncWearableSlot('mask', maskMount, 'masks', mask, mask.model);

    const bag = getWardrobeItem('bags', cfg.bagId);
    syncWearableSlot('bag', torsoMount, 'bags', bag, bag.model);

    const shoes = getWardrobeItem('shoes', cfg.shoesId);
    syncWearableSlot('shoeL', lFootMount, 'shoes', shoes, shoes.shoeLeftModel ?? shoes.model, true);
    syncWearableSlot('shoeR', rFootMount, 'shoes', shoes, shoes.shoeRightModel ?? shoes.model, false);

    const gloves = getWardrobeItem('gloves', cfg.glovesId);
    syncWearableSlot('watch', lHandMount, 'gloves', gloves, gloves.model, true);
  };

  applyEffective(activeCfg);

  return {
    updateConfig: (next) => {
      activeCfg = next;
      applyEffective(hoverPatch ? { ...activeCfg, ...hoverPatch } : activeCfg);
    },
    setHoverPreview: (patch) => {
      hoverPatch = patch;
      applyEffective(hoverPatch ? { ...activeCfg, ...hoverPatch } : activeCfg);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      headSwapSeq++;
      Object.keys(slotSeq).forEach((k) => { slotSeq[k]++; });
      Object.keys(activeWearables).forEach(clearSlot);
      if (swappedHeadMesh) {
        swappedHeadMesh.parent?.remove(swappedHeadMesh);
        swappedHeadMesh.geometry.dispose();
        (swappedHeadMesh.material as THREE.Material).dispose();
        swappedHeadMesh = null;
      }
      customMat.dispose();
    },
  };
}
