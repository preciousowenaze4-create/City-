import * as THREE from 'three';
import {
  getBodyBuildPreset,
  getFacialStylePreset,
  getSkinTonePreset,
  getWardrobeItem,
  HAIR_STYLE_RECIPES,
  type WardrobeConfig,
  type WardrobeItem,
} from './wardrobeCatalog';
import {
  loadPedGltfCached,
  loadPedIndex,
  loadPedMaterialCached,
  type PedGender,
} from './pedAssetLibrary';

export interface MeasuredPedAnchors {
  headPivotY: number;
  headCenter: THREE.Vector3;
  headRadius: THREE.Vector3;
  crownY: number;
  faceFrontZ: number;
  eyeY: number;
  noseY: number;
  mouthY: number;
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
}

export interface AppliedWardrobeHandle {
  updateConfig: (next: WardrobeConfig) => void;
  setHoverPreview: (patch: Partial<WardrobeConfig> | null) => void;
  dispose: () => void;
}

// ---------------------------------------------------------------------------
// Bind-Normalized Bone Mounts (+X right, +Y up, -Z face-forward in ped space)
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

function createNormalizedBoneMount(
  mesh: THREE.SkinnedMesh,
  boneName: string,
  bonesByName: Map<string, THREE.Object3D>,
  mountName: string,
): { mount: THREE.Group; bindOriginModel: THREE.Vector3 } | null {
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

  const bindOriginModel = new THREE.Vector3();
  if (idx >= 0 && idx < mesh.skeleton.boneInverses.length) {
    _mBind.copy(mesh.skeleton.boneInverses[idx]).invert();
    _mBind.decompose(_pos, _quat, _scl);
    bindOriginModel.copy(_pos);
    // Align mount inside bone so mount's local axes = (+X right, +Y up, +Z back / -Z forward)
    mount.quaternion.copy(_quat).invert();
  }
  bone.add(mount);
  return { mount, bindOriginModel };
}

// ---------------------------------------------------------------------------
// Vertex Region Classifier & Model Measurement (runs once per unique geometry)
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

  // Pass 1: measure true skull, torso, and foot extremes
  let headMinX = 9, headMaxX = -9;
  let headMinY = 9, headMaxY = -9;
  let headMinZ = 9, headMaxZ = -9;
  let torsoMinX = 9, torsoMaxX = -9;
  let torsoMinZ = 9, torsoMaxZ = -9;
  let footMinX = 9, footMaxX = -9;
  let footMinZ = 9, footMaxZ = -9;
  let maxArmY = 0;
  let minY = 9, maxY = -9;

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);

    const wHead = getBoneWeight(i, (b) => b === idxHead);
    if (wHead > 0.55) {
      headMinX = Math.min(headMinX, x);
      headMaxX = Math.max(headMaxX, x);
      headMinY = Math.min(headMinY, y);
      headMaxY = Math.max(headMaxY, y);
      headMinZ = Math.min(headMinZ, z);
      headMaxZ = Math.max(headMaxZ, z);
    }

    const wTorso = getBoneWeight(i, isTorsoBone);
    if (wTorso > 0.55 && Math.abs(x) < 0.25) {
      torsoMinX = Math.min(torsoMinX, x);
      torsoMaxX = Math.max(torsoMaxX, x);
      torsoMinZ = Math.min(torsoMinZ, z);
      torsoMaxZ = Math.max(torsoMaxZ, z);
    }

    const wUpper = getBoneWeight(i, isUpperArmBone);
    if (wUpper > 0.5) maxArmY = Math.max(maxArmY, y);

    const wFoot = getBoneWeight(i, (b) => b === idxLFoot || b === idxLToe);
    if (wFoot > 0.55) {
      footMinX = Math.min(footMinX, x);
      footMaxX = Math.max(footMaxX, x);
      footMinZ = Math.min(footMinZ, z);
      footMaxZ = Math.max(footMaxZ, z);
    }
  }

  let headBoneY = gender === 'f' ? 1.527 : 1.588;
  if (idxHead >= 0 && mesh.skeleton.boneInverses[idxHead]) {
    _mInv.copy(mesh.skeleton.boneInverses[idxHead]).invert();
    _mInv.decompose(_pos, _quat, _scl);
    headBoneY = _pos.y;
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
  if (footMaxZ < -0.5 || footMinZ > 1.0) {
    footMinX = -0.18; footMaxX = -0.06;
    footMinZ = -0.15; footMaxZ = 0.12;
  }

  const headCenter = new THREE.Vector3(
    (headMinX + headMaxX) * 0.5,
    (headMinY + headMaxY) * 0.5,
    (headMinZ + headMaxZ) * 0.5,
  );
  const headRadius = new THREE.Vector3(
    Math.max(0.078, (headMaxX - headMinX) * 0.5),
    Math.max(0.10, (headMaxY - headMinY) * 0.5),
    Math.max(0.095, (headMaxZ - headMinZ) * 0.5),
  );

  const torsoTopY = Math.max(headBoneY - 0.08, maxArmY > 1.0 ? maxArmY + 0.04 : headBoneY - 0.11);
  const waistY = minY + (maxY - minY) * 0.52;
  const kneeY = minY + (maxY - minY) * 0.27;
  const ankleY = minY + (maxY - minY) * 0.078;

  const anchors: MeasuredPedAnchors = {
    headPivotY: headBoneY,
    headCenter,
    headRadius,
    crownY: headMaxY,
    faceFrontZ: headMinZ,
    eyeY: headBoneY + (headMaxY - headBoneY) * 0.34,
    noseY: headBoneY + (headMaxY - headBoneY) * 0.22,
    mouthY: headBoneY + (headMaxY - headBoneY) * 0.06,
    neckY: headBoneY - 0.055,
    torsoTopY,
    torsoMidY: (torsoTopY + waistY) * 0.52,
    waistY,
    kneeY,
    ankleY,
    chestHalfW: Math.max(0.16, (torsoMaxX - torsoMinX) * 0.5),
    chestFrontZ: torsoMinZ,
    chestBackZ: torsoMaxZ,
    footLen: Math.max(0.22, footMaxZ - footMinZ),
    footWidth: Math.max(0.095, footMaxX - footMinX),
  };

  // Pass 2: Build packed vertex attributes for real-time clothing/skin/hair/head-swap shader
  // aPedMask0: (headFaceSkin, bodyExposedSkin, hairMask, eyeKeepMask)
  // aPedMask1: (shirtMask, pantsMask, shoeMask, sleeveArmFlag)
  // aPedMeta : (x, y_norm, z, isHeadRegion)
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

    // Detect hair vertices on head: crown, back of head, sides above ear
    const onCrown = y > anchors.eyeY + 0.055;
    const onBackSkull = z > headCenter.z - 0.01 && y > headBoneY - 0.01;
    const onSideBurn = Math.abs(x) > headRadius.x * 0.72 && y > anchors.eyeY - 0.015;
    const hairW = isHeadGeo && (onCrown || onBackSkull || onSideBurn) ? Math.min(1, wHead + wNeck * 0.3) : 0;

    // Face / Neck skin region
    const headSkinW = isHeadGeo ? Math.max(0, 1 - hairW) * Math.min(1, wHead + wNeck) : 0;

    // Eye & lip protection box (front face near nose/eyes/mouth)
    const nearFrontFace = isHeadGeo && z < headCenter.z - headRadius.z * 0.35;
    const nearEyeBand =
      nearFrontFace && Math.abs(y - anchors.eyeY) < 0.032 && Math.abs(x) < headRadius.x * 0.62;
    const eyeKeep = nearEyeBand ? 1.0 : 0.0;

    // Exposed hands/forearms + lower calves (for shorts/knickers skin conversion)
    const bodySkinW = wArm > 0.45 ? 1.0 : 0.0;
    const legSkinCandidate = wLeg > 0.5 && y < kneeY + 0.03 && y > ankleY ? 1.0 : 0.0;

    // Garment assignments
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
        // Forearms: tagged so long-sleeve hoodies/jackets cover forearm, tees leave skin!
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
// Real-Time PBR Shader Material for Clothing, Skin-to-Black, Hair & Head Cut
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
  uPantsCutY: { value: number }; // 0=full pants, 0.28=knee knickers, 0.37=shorts
  uPantsActive: { value: number };
  uShoeColor: { value: THREE.Color };
  uShoeSec: { value: THREE.Color };
  uShoeActive: { value: number };
  uGloveColor: { value: THREE.Color };
  uGloveActive: { value: number };
  uHeadClipMode: { value: number }; // 0 = show all, 1 = hide head (body), 2 = show ONLY head (swapped head)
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
    uShoeColor: { value: new THREE.Color('#181a1f') },
    uShoeSec: { value: new THREE.Color('#eceef2') },
    uShoeActive: { value: 0 },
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
  mat.customProgramCacheKey = () => 'ped_wardrobe_shader_v1';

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
        varying vec4 vPedMeta;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPedMask0 = aPedMask0;
        vPedMask1 = aPedMask1;
        vPedMeta = aPedMeta;`,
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
        uniform vec3 uShoeColor;
        uniform vec3 uShoeSec;
        uniform float uShoeActive;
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

        // Preserve whites of eyes & dark iris/lashes cleanly on face skin
        float isEyeDetail = vPedMask0.w * (step(0.68, texLuma) * (1.0 - smoothstep(0.05, 0.22, sat)) + (1.0 - smoothstep(0.06, 0.18, texLuma)));

        // Skin tone detection: warm skin hue in head/arms/shorts calves
        float isWarmSkinHue = step(diffuseColor.b, diffuseColor.r + 0.02) * smoothstep(0.03, 0.14, diffuseColor.r - diffuseColor.b * 0.85);
        float isSkinTexel = max(vPedMask0.x * (1.0 - isEyeDetail), vPedMask0.y * isWarmSkinHue);

        // Hair pigment transform
        if (uHairActive > 0.5 && vPedMask0.z > 0.25) {
          float hShade = clamp(texLuma * 1.45 + 0.25, 0.25, 1.35);
          diffuseColor.rgb = mix(diffuseColor.rgb, uHairColor * hShade, vPedMask0.z);
        }

        // Skin tone transform (including deep ebony/onyx black!) preserving shadows & lips
        if (uSkinActive > 0.5 && isSkinTexel > 0.2) {
          float relShade = clamp(texLuma / 0.56, 0.28, 1.32);
          // Darker tones get richer warm specular roll-off without washing out
          vec3 recoloredSkin = uSkinColor * pow(relShade, mix(1.05, 0.72, 1.0 - uSkinLuma));
          diffuseColor.rgb = mix(diffuseColor.rgb, recoloredSkin, clamp(isSkinTexel, 0.0, 1.0));
        }

        // Forearm gloves / wristwear
        if (uGloveActive > 0.5 && vPedMask1.w > 0.35 && vPedMask1.w < 0.75 && vPedMeta.y < 0.58) {
          float gShade = clamp(texLuma * 1.1 + 0.25, 0.35, 1.15);
          diffuseColor.rgb = mix(diffuseColor.rgb, uGloveColor * gShade, 0.88);
        }

        // Shirt / Jacket / Hoodie / Raglan / Plaid / Hi-Vis
        float effectiveShirt = vPedMask1.x;
        if (uShirtLongSleeve > 0.5 && vPedMask1.w > 0.35 && vPedMask1.w < 0.75 && vPedMeta.y >= 0.54) {
          effectiveShirt = max(effectiveShirt, 0.92);
        }
        if (uShirtActive > 0.5 && effectiveShirt > 0.25) {
          float cShade = clamp(texLuma * 1.18 + 0.30, 0.38, 1.25);
          vec3 garment = uShirtColor;
          if (uShirtPattern > 0.5 && uShirtPattern < 1.5) {
            // Raglan sleeves
            if (vPedMask1.w > 0.35 || abs(vPedMeta.x) > 0.145) garment = uShirtSec;
          } else if (uShirtPattern > 1.5 && uShirtPattern < 2.5) {
            // Center racing stripes
            float stripe = step(abs(vPedMeta.x), 0.032) * step(vPedMeta.z, 0.04);
            garment = mix(uShirtColor, uShirtAcc, stripe * 0.9);
          } else if (uShirtPattern > 2.5 && uShirtPattern < 3.5) {
            // Drift King chest emblem band
            float emblem = step(abs(vPedMeta.x), 0.09) * step(0.69, vPedMeta.y) * step(vPedMeta.y, 0.76) * step(vPedMeta.z, 0.02);
            float chk = step(0.5, fract(vPedMeta.x * 26.0 + floor(vPedMeta.y * 42.0) * 0.5));
            garment = mix(uShirtColor, uShirtAcc, emblem * (0.45 + 0.55 * chk));
          } else if (uShirtPattern > 3.5 && uShirtPattern < 4.5) {
            // Plaid weave
            float gx = step(0.65, fract(vPedMeta.x * 18.0));
            float gy = step(0.65, fract(vPedMeta.y * 28.0));
            garment = mix(uShirtColor, uShirtSec, max(gx, gy) * 0.7);
            garment = mix(garment, uShirtAcc, gx * gy * 0.65);
          } else if (uShirtPattern > 4.5 && uShirtPattern < 5.5) {
            // Camo
            float n = fract(sin(dot(floor(vPedMeta.xy * vec2(22.0, 28.0)), vec2(12.9898, 78.233))) * 43758.5453);
            garment = n > 0.64 ? uShirtSec : (n < 0.25 ? uShirtAcc * 0.65 : uShirtColor);
          } else if (uShirtPattern > 5.5 && uShirtPattern < 6.5) {
            // Hi-Vis reflective bands
            float band = step(abs(vPedMeta.y - 0.64), 0.018) + step(abs(vPedMeta.y - 0.74), 0.016);
            garment = mix(uShirtColor, vec3(0.92, 0.96, 1.0), clamp(band, 0.0, 1.0));
          } else if (uShirtPattern > 8.5 && uShirtPattern < 9.5) {
            // Carbon moto weave + chest rib accent
            float weave = fract(vPedMeta.x * 42.0 + vPedMeta.y * 42.0);
            garment = mix(uShirtColor, uShirtSec, step(0.5, weave) * 0.45);
            float pad = step(abs(vPedMeta.x), 0.12) * step(0.76, vPedMeta.y) * step(abs(vPedMeta.x) - 0.09, 0.025);
            garment = mix(garment, uShirtAcc, pad * 0.55);
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, garment * cShade, effectiveShirt);
        }

        // Pants / Joggers #22 / Cargo / Ripped Denim / Shorts & Knickers
        if (uPantsActive > 0.5 && vPedMask1.y > 0.35) {
          float pShade = clamp(texLuma * 1.15 + 0.30, 0.36, 1.25);
          if (uPantsCutY > 0.01 && vPedMeta.y < uPantsCutY) {
            // Lower legs revealed for knickers / shorts / skirts!
            vec3 bareLeg = uSkinActive > 0.5 ? uSkinColor : vec3(0.76, 0.58, 0.46);
            float hem = 1.0 - smoothstep(0.0, 0.014, uPantsCutY - vPedMeta.y);
            diffuseColor.rgb = mix(bareLeg * clamp(texLuma * 1.3 + 0.25, 0.35, 1.15), uPantsColor * 0.45, hem * 0.65);
          } else {
            vec3 legCol = uPantsColor;
            if (uPantsPattern > 1.5 && uPantsPattern < 2.5) {
              // Side track stripe
              float sideStripe = step(0.11, abs(vPedMeta.x)) * step(abs(vPedMeta.z), 0.025);
              legCol = mix(legCol, uPantsAcc, sideStripe);
            } else if (uPantsPattern > 4.5 && uPantsPattern < 5.5) {
              float n = fract(sin(dot(floor(vPedMeta.xy * vec2(18.0, 24.0)), vec2(19.1, 71.7))) * 19381.1);
              legCol = n > 0.62 ? uPantsSec : uPantsColor;
            } else if (uPantsPattern > 6.5 && uPantsPattern < 7.5) {
              // Ripped denim slashes near knees & thighs
              vec3 kneeSkin = uSkinActive > 0.5 ? uSkinColor : vec3(0.78, 0.60, 0.48);
              float slash = (step(abs(vPedMeta.y - 0.29), 0.016) + step(abs(vPedMeta.y - 0.38), 0.012)) * step(vPedMeta.z, 0.0) * step(0.035, abs(vPedMeta.x));
              legCol = mix(legCol, kneeSkin, clamp(slash, 0.0, 1.0));
            } else if (uPantsPattern > 7.5 && uPantsPattern < 8.5) {
              // #22 Joggers white stripe + thigh patch
              float patch22 = step(0.04, -vPedMeta.x) * step(-vPedMeta.x, 0.13) * step(0.36, vPedMeta.y) * step(vPedMeta.y, 0.40) * step(vPedMeta.z, 0.0);
              float side = step(0.125, abs(vPedMeta.x)) * step(abs(vPedMeta.z), 0.018);
              legCol = mix(legCol, uPantsAcc, clamp(patch22 + side * 0.7, 0.0, 1.0));
            }
            diffuseColor.rgb = mix(diffuseColor.rgb, legCol * pShade, vPedMask1.y);
          }
        }

        // Base Shoes tint (paired with smooth 3D shoe/boot/slipper overlays)
        if (uShoeActive > 0.5 && vPedMask1.z > 0.35) {
          float sShade = clamp(texLuma * 1.15 + 0.28, 0.35, 1.2);
          vec3 sCol = vPedMeta.y < 0.018 ? uShoeSec : uShoeColor;
          diffuseColor.rgb = mix(diffuseColor.rgb, sCol * sShade, vPedMask1.z);
        }`,
      );
  };
  return { material: mat, uniforms };
}

// ---------------------------------------------------------------------------
// High-Detail Smooth Curved 3D Accessories (Never blocky low-poly)
// ---------------------------------------------------------------------------
function makeArtworkCanvasTex(
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  w = 256,
  h = 256,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function addLocalDisposable(group: THREE.Object3D, disp: { dispose: () => void }) {
  const arr = (group.userData._disposables as Array<{ dispose: () => void }> | undefined) ?? [];
  arr.push(disp);
  group.userData._disposables = arr;
}

export function disposeAccessoryGroup(group: THREE.Object3D | null | undefined) {
  if (!group) return;
  group.traverse((obj) => {
    const arr = obj.userData?._disposables as Array<{ dispose: () => void }> | undefined;
    if (arr) {
      for (const d of arr) {
        try { d.dispose(); } catch { /* ignore */ }
      }
      arr.length = 0;
    }
    const m = obj as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    if (m.material) {
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mt of mats) mt.dispose();
    }
  });
}

function buildHatMesh(item: WardrobeItem, a: MeasuredPedAnchors): THREE.Group {
  const g = new THREE.Group();
  const rX = a.headRadius.x * 1.12;
  const rY = a.headRadius.y * 0.62;
  const rZ = a.headRadius.z * 1.12;
  const crownTop = a.crownY - a.headPivotY;

  const pMat = new THREE.MeshStandardMaterial({
    color: item.primaryColor,
    roughness: item.pattern === 'carbon' ? 0.3 : 0.62,
    metalness: item.pattern === 'carbon' ? 0.35 : 0.04,
  });
  const sMat = new THREE.MeshStandardMaterial({
    color: item.secondaryColor,
    roughness: 0.58,
    metalness: 0.06,
  });
  const accMat = new THREE.MeshStandardMaterial({
    color: item.accentColor,
    roughness: 0.35,
    metalness: 0.45,
  });

  if (item.style === 'full_helmet' || item.style === 'mx_open') {
    const isFull = item.style === 'full_helmet';
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.132, 32, 24),
      new THREE.MeshStandardMaterial({
        color: item.primaryColor,
        roughness: 0.16,
        metalness: 0.42,
        clearcoat: 1.0,
      } as THREE.MeshStandardMaterialParameters),
    );
    shell.scale.set(0.95, isFull ? 1.14 : 0.92, 1.08);
    shell.position.set(0, crownTop - 0.085, 0.005);
    g.add(shell);

    // Visor shield
    const visorGeo = new THREE.SphereGeometry(0.136, 28, 16, -0.92, 1.84, 0.95, 0.72);
    const visorMat = new THREE.MeshStandardMaterial({
      color: isFull ? '#0f1624' : '#182436',
      roughness: 0.08,
      metalness: 0.85,
      transparent: true,
      opacity: isFull ? 0.92 : 0.72,
    });
    const visor = new THREE.Mesh(visorGeo, visorMat);
    visor.rotation.y = Math.PI * 0.5;
    visor.scale.set(1.02, 1.02, 1.05);
    visor.position.set(0, crownTop - 0.082, -0.005);
    g.add(visor);

    // Racing center stripe
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.131, 0.011, 10, 32, Math.PI * 1.15), accMat);
    stripe.rotation.y = Math.PI * 0.5;
    stripe.rotation.z = -0.15;
    stripe.position.set(0, crownTop - 0.085, 0.005);
    g.add(stripe);
  } else if (item.style === 'hardhat') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.125, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.54), pMat);
    dome.scale.set(0.96, 1.0, 1.08);
    dome.position.set(0, crownTop - 0.068, 0);
    g.add(dome);
    const ridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.14, 8, 16), pMat);
    ridge.rotation.x = Math.PI * 0.5;
    ridge.position.set(0, crownTop - 0.005, 0);
    g.add(ridge);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.132, 0.138, 0.012, 32), pMat);
    brim.scale.set(1.0, 1, 1.2);
    brim.position.set(0, crownTop - 0.068, -0.02);
    g.add(brim);
  } else if (item.style === 'cowboy') {
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.112, 0.11, 28), pMat);
    crown.position.set(0, crownTop - 0.015, 0.004);
    g.add(crown);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.106, 0.009, 10, 32), accMat);
    band.rotation.x = Math.PI * 0.5;
    band.position.set(0, crownTop - 0.06, 0.004);
    g.add(band);
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.048, 12, 36), pMat);
    brim.rotation.x = Math.PI * 0.5;
    brim.scale.set(1.02, 1.18, 0.22);
    brim.position.set(0, crownTop - 0.066, -0.004);
    g.add(brim);
  } else if (item.style === 'keffiyeh') {
    // Draped desert keffiyeh + black agal cord
    const tex = makeArtworkCanvasTex((ctx, w, h) => {
      ctx.fillStyle = '#f3f1ed';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = item.primaryColor;
      for (let y = 0; y < h; y += 16) {
        for (let x = 0; x < w; x += 16) {
          if (((x + y) / 16) % 2 === 0) ctx.fillRect(x, y, 8, 8);
        }
      }
    });
    addLocalDisposable(g, tex);
    const kMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78 });
    const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.165, 0.28, 28, 1, false, -0.5, Math.PI + 1.0), kMat);
    drape.rotation.y = Math.PI;
    drape.position.set(0, crownTop - 0.145, 0.015);
    g.add(drape);
    const topCap = new THREE.Mesh(new THREE.SphereGeometry(0.116, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), kMat);
    topCap.position.set(0, crownTop - 0.06, 0.005);
    g.add(topCap);
    const agal = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.013, 12, 32), new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.4 }));
    agal.rotation.x = Math.PI * 0.5 + 0.08;
    agal.position.set(0, crownTop - 0.025, 0.004);
    g.add(agal);
  } else if (item.style === 'beanie') {
    const knit = new THREE.Mesh(new THREE.SphereGeometry(0.116, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.58), pMat);
    knit.scale.set(0.95, 1.15, 1.08);
    knit.position.set(0, crownTop - 0.068, 0.008);
    g.add(knit);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.022, 12, 32), sMat);
    cuff.rotation.x = Math.PI * 0.5 + 0.12;
    cuff.scale.set(0.96, 1.1, 1.25);
    cuff.position.set(0, crownTop - 0.068, 0.006);
    g.add(cuff);
  } else {
    // Baseball / Trucker / Backwards / Police Cap
    const isBack = item.style === 'cap_back';
    const isPolice = item.style === 'police_cap';
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(rX, 0.108), 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.54),
      pMat,
    );
    crown.scale.set(0.96, Math.max(0.92, rY / 0.095), Math.max(1.06, rZ / 0.105));
    crown.position.set(0, crownTop - 0.066, 0.006);
    g.add(crown);

    const visorShape = new THREE.Shape();
    visorShape.absarc(0, 0, 0.104, 0, Math.PI, false);
    visorShape.absarc(0, -0.02, 0.088, Math.PI, 0, true);
    const visorGeo = new THREE.ExtrudeGeometry(visorShape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 3,
      curveSegments: 24,
    });
    const visor = new THREE.Mesh(visorGeo, isPolice ? accMat : sMat);
    visor.rotation.x = Math.PI * 0.5 + 0.12;
    visor.rotation.z = isBack ? Math.PI : 0;
    visor.position.set(0, crownTop - 0.068, isBack ? 0.075 : -0.068);
    g.add(visor);

    if (item.badgeText) {
      const badge = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.028, 0.01), accMat);
      badge.position.set(0, crownTop - 0.028, isBack ? 0.108 : -0.106);
      g.add(badge);
    }
  }
  return g;
}

function buildGlassesMesh(item: WardrobeItem, a: MeasuredPedAnchors): THREE.Group {
  const g = new THREE.Group();
  const eyeLocalY = a.eyeY - a.headPivotY;
  const frontZ = a.faceFrontZ - 0.012;
  const eyeSep = Math.max(0.031, a.headRadius.x * 0.34);

  const frameMat = new THREE.MeshStandardMaterial({
    color: item.accentColor,
    roughness: 0.25,
    metalness: 0.85,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: item.primaryColor,
    roughness: 0.06,
    metalness: 0.65,
    transparent: true,
    opacity: 0.84,
  });

  const makeLens = (side: -1 | 1) => {
    let geo: THREE.BufferGeometry;
    if (item.style === 'round') {
      geo = new THREE.CylinderGeometry(0.023, 0.023, 0.005, 24);
      geo.rotateX(Math.PI * 0.5);
    } else if (item.style === 'goggles') {
      geo = new THREE.BoxGeometry(0.068, 0.036, 0.014);
    } else {
      geo = new THREE.BoxGeometry(0.046, 0.032, 0.005);
    }
    const lens = new THREE.Mesh(geo, lensMat);
    if (item.style === 'goggles' && side === -1) {
      lens.position.set(0, eyeLocalY, frontZ - 0.008);
      return lens;
    }
    if (item.style === 'goggles') return null;
    lens.position.set(side * eyeSep, eyeLocalY, frontZ);
    lens.rotation.y = side * -0.14;
    return lens;
  };

  const l1 = makeLens(-1);
  const l2 = makeLens(1);
  if (l1) g.add(l1);
  if (l2) g.add(l2);

  // Nose bridge
  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, eyeSep * 1.4, 10), frameMat);
  bridge.rotation.z = Math.PI * 0.5;
  bridge.position.set(0, eyeLocalY + 0.006, frontZ - 0.002);
  g.add(bridge);

  // Smooth curved side temples back to ears
  for (const side of [-1, 1] as const) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * (eyeSep + 0.024), eyeLocalY + 0.004, frontZ),
      new THREE.Vector3(side * (a.headRadius.x + 0.006), eyeLocalY + 0.005, frontZ + 0.05),
      new THREE.Vector3(side * (a.headRadius.x + 0.004), eyeLocalY - 0.008, 0.015),
    ]);
    const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.0026, 8, false), frameMat);
    g.add(arm);
  }
  return g;
}

function buildMaskOrNeckwearMesh(item: WardrobeItem, a: MeasuredPedAnchors): THREE.Group {
  const g = new THREE.Group();
  const mouthY = a.mouthY - a.headPivotY;
  const neckY = a.neckY - a.headPivotY;
  const frontZ = a.faceFrontZ - 0.008;

  const mat = new THREE.MeshStandardMaterial({
    color: item.primaryColor,
    roughness: item.style === 'chain' ? 0.18 : 0.72,
    metalness: item.style === 'chain' ? 0.92 : 0.05,
  });

  if (item.style === 'chain') {
    const chain = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.011, 12, 36), mat);
    chain.rotation.x = Math.PI * 0.42;
    chain.position.set(0, neckY - 0.025, -0.02);
    g.add(chain);
  } else if (item.style === 'neck_phones') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.01, 10, 28, Math.PI * 1.25), mat);
    band.rotation.x = Math.PI * 0.48;
    band.rotation.z = -Math.PI * 0.12;
    band.position.set(0, neckY - 0.01, 0);
    g.add(band);
    for (const s of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.022, 18), mat);
      cup.rotation.z = Math.PI * 0.5;
      cup.position.set(s * 0.088, neckY - 0.015, -0.045);
      g.add(cup);
    }
  } else if (item.style === 'bandana' || item.style === 'scarf') {
    const tex = makeArtworkCanvasTex((ctx, w, h) => {
      ctx.fillStyle = item.primaryColor;
      ctx.fillRect(0, 0, w, h);
      if (item.pattern === 'paisley') {
        ctx.fillStyle = item.accentColor;
        for (let y = 16; y < h; y += 36) {
          for (let x = 16; x < w; x += 36) {
            ctx.beginPath();
            ctx.arc(x, y, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    });
    addLocalDisposable(g, tex);
    const bMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78 });
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.105, 0.09, 24), bMat);
    collar.position.set(0, neckY + 0.005, -0.005);
    g.add(collar);
    const bib = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.145, 4), bMat);
    bib.rotation.x = Math.PI;
    bib.rotation.y = Math.PI * 0.25;
    bib.scale.set(1.1, 1.0, 0.45);
    bib.position.set(0, neckY - 0.055, -0.052);
    g.add(bib);
  } else if (item.style === 'balaclava') {
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.118, 28, 20), mat);
    hood.scale.set(0.95, 1.15, 1.04);
    hood.position.set(0, mouthY + 0.045, 0.002);
    g.add(hood);
  } else {
    // Surgical mask / carbon respirator
    const curve = new THREE.CylinderGeometry(0.085, 0.072, 0.072, 20, 1, false, -0.95, 1.9);
    const mask = new THREE.Mesh(curve, mat);
    mask.rotation.y = Math.PI;
    mask.position.set(0, mouthY + 0.008, frontZ + 0.058);
    g.add(mask);
    if (item.style === 'respirator') {
      for (const s of [-1, 1]) {
        const pod = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.022, 0.02, 16),
          new THREE.MeshStandardMaterial({ color: item.accentColor, roughness: 0.3, metalness: 0.6 }),
        );
        pod.rotation.x = Math.PI * 0.5;
        pod.position.set(s * 0.045, mouthY - 0.002, frontZ - 0.015);
        g.add(pod);
      }
    }
  }
  return g;
}

function buildHairMesh(styleId: string, colorHex: string, a: MeasuredPedAnchors): THREE.Group {
  const g = new THREE.Group();
  const crownTop = a.crownY - a.headPivotY;
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.62,
    metalness: 0.05,
  });

  // Base skull cap covering scalp cleanly
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.104, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
    mat,
  );
  cap.scale.set(0.92, 1.0, 1.04);
  cap.position.set(0, crownTop - 0.072, 0.006);
  g.add(cap);

  if (styleId === 'ponytail') {
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.14, 10, 18), mat);
    tail.rotation.x = 0.52;
    tail.position.set(0, crownTop - 0.025, 0.105);
    g.add(tail);
  } else if (styleId === 'afro') {
    const fro = new THREE.Mesh(new THREE.SphereGeometry(0.142, 30, 22), mat);
    fro.scale.set(1.06, 0.96, 1.04);
    fro.position.set(0, crownTop - 0.055, 0.015);
    g.add(fro);
  } else if (styleId === 'twins') {
    for (const s of [-1, 1]) {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.052, 20, 16), mat);
      bun.position.set(s * 0.088, crownTop - 0.005, 0.025);
      g.add(bun);
    }
  } else if (styleId === 'pompadour') {
    const puff = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.095, 10, 18), mat);
    puff.rotation.x = Math.PI * 0.44;
    puff.position.set(0, crownTop - 0.015, -0.028);
    g.add(puff);
  } else if (styleId === 'mohawk') {
    for (let i = 0; i < 6; i++) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.07, 12), mat);
      fin.rotation.x = -0.3 + i * 0.24;
      fin.position.set(0, crownTop - 0.005 - i * 0.012, -0.05 + i * 0.032);
      g.add(fin);
    }
  } else if (styleId === 'dreads' || styleId === 'waves' || styleId === 'wolf' || styleId === 'bob') {
    const len = styleId === 'bob' ? 0.14 : 0.22;
    const strands = styleId === 'dreads' ? 12 : 9;
    for (let i = 0; i < strands; i++) {
      const ang = -0.55 + (i / Math.max(1, strands - 1)) * (Math.PI + 1.1);
      const r = 0.096;
      const sx = Math.sin(ang) * r;
      const sz = Math.cos(ang) * r + 0.012;
      if (sz < -0.04) continue;
      const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, len, 6, 10), mat);
      lock.position.set(sx, crownTop - 0.07 - len * 0.42, sz);
      lock.rotation.z = -sx * 0.55;
      g.add(lock);
    }
  }
  return g;
}

function buildFacialHairMesh(kind: string, colorHex: string, a: MeasuredPedAnchors): THREE.Group {
  const g = new THREE.Group();
  const mouthY = a.mouthY - a.headPivotY;
  const frontZ = a.faceFrontZ - 0.002;
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.85 });

  if (kind === 'beard' || kind === 'stubble') {
    const jaw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.05, 0.068, 20, 1, false, -1.0, 2.0),
      mat,
    );
    jaw.rotation.y = Math.PI;
    jaw.position.set(0, mouthY - 0.015, frontZ + 0.055);
    g.add(jaw);
  }
  if (kind === 'goatee' || kind === 'beard') {
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.028, 16, 12), mat);
    chin.scale.set(1.0, 1.35, 0.7);
    chin.position.set(0, mouthY - 0.032, frontZ + 0.005);
    g.add(chin);
  }
  if (kind === 'mustache' || kind === 'beard' || kind === 'goatee') {
    const stache = new THREE.Mesh(new THREE.CapsuleGeometry(0.0065, 0.036, 6, 12), mat);
    stache.rotation.z = Math.PI * 0.5;
    stache.position.set(0, mouthY + 0.011, frontZ - 0.002);
    g.add(stache);
  }
  return g;
}

function buildBagMesh(item: WardrobeItem, a: MeasuredPedAnchors): THREE.Group {
  const g = new THREE.Group();
  const backZ = a.chestBackZ + 0.045;
  const mat = new THREE.MeshStandardMaterial({
    color: item.primaryColor,
    roughness: item.pattern === 'carbon' ? 0.28 : 0.74,
    metalness: item.pattern === 'carbon' ? 0.3 : 0.05,
  });
  const accMat = new THREE.MeshStandardMaterial({ color: item.accentColor, roughness: 0.45 });

  if (item.style === 'chest_rig') {
    const rig = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.042), mat);
    rig.position.set(0, -0.06, a.chestFrontZ - 0.025);
    g.add(rig);
    return g;
  }

  // Smooth rounded hardshell / daypack contour on back
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.17, 10, 20), mat);
  body.scale.set(1.12, 1.0, 0.55);
  body.position.set(0, -0.08, backZ + 0.03);
  g.add(body);

  const pocket = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.09, 8, 16), accMat);
  pocket.scale.set(1.0, 0.8, 0.4);
  pocket.position.set(0, -0.12, backZ + 0.072);
  g.add(pocket);

  // Straps over shoulders
  for (const s of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.015, 8, 22, Math.PI * 1.1), mat);
    strap.rotation.y = Math.PI * 0.5;
    strap.position.set(s * 0.092, -0.05, 0.02);
    g.add(strap);
  }
  return g;
}

function buildFootwearMesh(item: WardrobeItem, isLeft: boolean, a: MeasuredPedAnchors): THREE.Group {
  const g = new THREE.Group();
  const sign = isLeft ? -1 : 1;
  const upperMat = new THREE.MeshStandardMaterial({
    color: item.primaryColor,
    roughness: item.pattern === 'timberland' ? 0.82 : item.pattern === 'carbon' ? 0.35 : 0.62,
    metalness: item.pattern === 'carbon' ? 0.25 : 0.04,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: item.secondaryColor,
    roughness: 0.78,
  });
  const accMat = new THREE.MeshStandardMaterial({
    color: item.accentColor,
    roughness: 0.6,
  });

  if (item.style === 'slides' || item.style === 'sandals') {
    // Open cushioned slide slipper / sandal base + top strap
    const footbed = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.145, 8, 16), soleMat);
    footbed.rotation.x = Math.PI * 0.5;
    footbed.scale.set(1.0, 1.0, 0.34);
    footbed.position.set(sign * 0.004, -0.082, -0.045);
    g.add(footbed);
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.05, 0.068, 18, 1, true, -Math.PI * 0.48, Math.PI * 0.96), upperMat);
    strap.rotation.x = Math.PI * 0.5;
    strap.position.set(sign * 0.004, -0.062, -0.058);
    g.add(strap);
    return g;
  }

  const isBoot = item.style === 'timb' || item.style === 'platform_boot' || item.style === 'race_boot';
  const shaftH = isBoot ? 0.13 : item.style === 'hightop' || item.style === 'canvas_hi' ? 0.095 : 0.055;

  // Lugged sole
  const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.049, 0.155, 8, 18), soleMat);
  sole.rotation.x = Math.PI * 0.5;
  sole.scale.set(1.02, 1.0, 0.42);
  sole.position.set(sign * 0.004, -0.082, -0.046);
  g.add(sole);

  // Vamp toe box
  const vamp = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.13, 10, 18), upperMat);
  vamp.rotation.x = Math.PI * 0.5;
  vamp.scale.set(1.0, 1.0, 0.72);
  vamp.position.set(sign * 0.004, -0.056, -0.048);
  g.add(vamp);

  // Ankle collar shaft
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.049, shaftH, 20), upperMat);
  shaft.position.set(sign * 0.004, -0.056 + shaftH * 0.45, 0.015);
  g.add(shaft);

  // Padded dark Timberland collar ring
  if (isBoot) {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.013, 10, 22), accMat);
    collar.rotation.x = Math.PI * 0.5;
    collar.position.set(sign * 0.004, -0.056 + shaftH * 0.9, 0.015);
    g.add(collar);
  }
  return g;
}

function buildHandGearMesh(item: WardrobeItem, isLeft: boolean): THREE.Group {
  const g = new THREE.Group();
  const s = isLeft ? -1 : 1;
  const hasWatch = item.style.includes('watch');
  const hasGlove = !item.style.startsWith('watch_');

  if (hasWatch && isLeft) {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.036, 0.0055, 8, 22),
      new THREE.MeshStandardMaterial({ color: item.secondaryColor, metalness: 0.7, roughness: 0.25 }),
    );
    band.rotation.x = Math.PI * 0.5;
    band.position.set(0, 0.025, 0);
    g.add(band);
    const dial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.009, 20),
      new THREE.MeshStandardMaterial({ color: item.accentColor, metalness: 0.85, roughness: 0.18 }),
    );
    dial.rotation.z = Math.PI * 0.5;
    dial.position.set(-0.036, 0.025, 0);
    g.add(dial);
  }

  if (hasGlove) {
    const gMat = new THREE.MeshStandardMaterial({
      color: item.primaryColor,
      roughness: item.pattern === 'carbon' ? 0.35 : 0.72,
      metalness: item.pattern === 'carbon' ? 0.25 : 0.05,
    });
    const wrap = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.048, 8, 16), gMat);
    wrap.scale.set(0.65, 1.0, 1.15);
    wrap.position.set(s * 0.004, -0.04, 0);
    g.add(wrap);
  }
  return g;
}

// ---------------------------------------------------------------------------
// Unified Wardrobe Rig Controller (Dressing Room + Seated Driver + On-Foot)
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

  const headMountInfo = createNormalizedBoneMount(lod0Mesh, 'Bip01 Head', bonesByName, 'WardrobeHeadMount');
  const torsoMountInfo = createNormalizedBoneMount(lod0Mesh, 'Bip01 Spine2', bonesByName, 'WardrobeTorsoMount');
  const lFootMountInfo = createNormalizedBoneMount(lod0Mesh, 'Bip01 L Foot', bonesByName, 'WardrobeLFootMount');
  const rFootMountInfo = createNormalizedBoneMount(lod0Mesh, 'Bip01 R Foot', bonesByName, 'WardrobeRFootMount');
  const lHandMountInfo = createNormalizedBoneMount(lod0Mesh, 'Bip01 L Hand', bonesByName, 'WardrobeLHandMount');
  const rHandMountInfo = createNormalizedBoneMount(lod0Mesh, 'Bip01 R Hand', bonesByName, 'WardrobeRHandMount');

  let activeCfg = initialConfig;
  let hoverPatch: Partial<WardrobeConfig> | null = null;
  let swappedHeadMesh: THREE.SkinnedMesh | null = null;
  let swappedHeadUniforms: PedShaderUniforms | null = null;
  let activeHeadId = '__match__';
  let headSwapSeq = 0;
  let disposed = false;

  const clearChildren = (group?: THREE.Group) => {
    if (!group) return;
    while (group.children.length > 0) {
      const c = group.children[0];
      group.remove(c);
      disposeAccessoryGroup(c);
    }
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
    targetU.uShoeActive.value = shoes.id === 'none' ? 0 : 1;
    targetU.uShoeColor.value.set(shoes.primaryColor);
    targetU.uShoeSec.value.set(shoes.secondaryColor);

    const gloves = getWardrobeItem('gloves', cfg.glovesId);
    targetU.uGloveActive.value = gloves.id !== 'none' && !gloves.style.startsWith('watch_') ? 1 : 0;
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

        // Tag head geometry using head's skeleton, then bind directly to active body skeleton
        // so all 34 Bip01 bones (Bip01 Head, Neck) animate the swapped head seamlessly!
        headMesh.bind((srcSkinned as THREE.SkinnedMesh).skeleton, lod0Mesh.bindMatrix);
        const headAnchors = measureAndTagPedGeometry(headMesh, headMeta.g);

        // Compensate cross-gender neck height offset cleanly in cloned vertices
        const dy = anchors.headPivotY - headAnchors.headPivotY;
        if (Math.abs(dy) > 0.002) {
          clonedGeom.translate(0, dy, 0);
        }

        headMesh.bind(lod0Mesh.skeleton, lod0Mesh.bindMatrix);

        const { material: hMat, uniforms: hUniforms } = createCustomizedPedMaterial(headBaseMat, `swap_${resolvedHead}`);
        hUniforms.uHeadClipMode.value = 2; // Render ONLY head region of swapped mesh
        applyUniformSync(effectiveCfg, hUniforms);
        headMesh.material = hMat;

        lod0Mesh.parent?.add(headMesh);
        swappedHeadMesh = headMesh;
        swappedHeadUniforms = hUniforms;
        uniforms.uHeadClipMode.value = 1; // Hide body's native head
      } catch {
        uniforms.uHeadClipMode.value = 0;
      }
    })();
  };

  const applyEffective = (cfg: WardrobeConfig) => {
    if (disposed) return;

    // Body build scaling safely around Bip01 Pelvis/Spine
    const build = getBodyBuildPreset(cfg.bodyBuildId);
    pedRoot.scale.set(build.shoulderScale, build.heightScale, build.chestDepth);

    applyUniformSync(cfg, uniforms);
    syncHeadSwap(cfg.headId, cfg);

    // Rebuild 3D attachments cleanly
    clearChildren(headMountInfo?.mount);
    if (headMountInfo) {
      if (cfg.hairStyleId !== '__original__' && cfg.hatId === 'none') {
        const recipe = HAIR_STYLE_RECIPES.find((h) => h.id === cfg.hairStyleId);
        if (recipe && recipe.silhouette !== 'original') {
          headMountInfo.mount.add(buildHairMesh(recipe.silhouette, cfg.hairColor, anchors));
        }
      }
      const facial = getFacialStylePreset(cfg.facialStyleId);
      if (facial.kind !== 'none') {
        headMountInfo.mount.add(buildFacialHairMesh(facial.kind, facial.color, anchors));
      }
      if (cfg.hatId !== 'none') {
        headMountInfo.mount.add(buildHatMesh(getWardrobeItem('hats', cfg.hatId), anchors));
      }
      if (cfg.glassesId !== 'none') {
        headMountInfo.mount.add(buildGlassesMesh(getWardrobeItem('glasses', cfg.glassesId), anchors));
      }
      if (cfg.maskId !== 'none') {
        headMountInfo.mount.add(buildMaskOrNeckwearMesh(getWardrobeItem('masks', cfg.maskId), anchors));
      }
    }

    clearChildren(torsoMountInfo?.mount);
    if (torsoMountInfo && cfg.bagId !== 'none') {
      torsoMountInfo.mount.add(buildBagMesh(getWardrobeItem('bags', cfg.bagId), anchors));
    }

    clearChildren(lFootMountInfo?.mount);
    clearChildren(rFootMountInfo?.mount);
    if (cfg.shoesId !== 'none') {
      const shoes = getWardrobeItem('shoes', cfg.shoesId);
      if (lFootMountInfo) lFootMountInfo.mount.add(buildFootwearMesh(shoes, true, anchors));
      if (rFootMountInfo) rFootMountInfo.mount.add(buildFootwearMesh(shoes, false, anchors));
    }

    clearChildren(lHandMountInfo?.mount);
    clearChildren(rHandMountInfo?.mount);
    if (cfg.glovesId !== 'none') {
      const gloves = getWardrobeItem('gloves', cfg.glovesId);
      if (lHandMountInfo) lHandMountInfo.mount.add(buildHandGearMesh(gloves, true));
      if (rHandMountInfo) rHandMountInfo.mount.add(buildHandGearMesh(gloves, false));
    }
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
      clearChildren(headMountInfo?.mount);
      clearChildren(torsoMountInfo?.mount);
      clearChildren(lFootMountInfo?.mount);
      clearChildren(rFootMountInfo?.mount);
      clearChildren(lHandMountInfo?.mount);
      clearChildren(rHandMountInfo?.mount);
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
