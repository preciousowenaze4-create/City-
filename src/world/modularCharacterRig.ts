import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import {
  loadModularAnimationClip,
  loadModularGarmentGltf,
  loadModularHairGltf,
  type ModularAnimationClipData,
  type ModularBaseBundle,
  type ModularClothingCatalog,
  type ModularClothingCatalogItem,
} from './modularCharacterLoader';
import {
  MODULAR_ANIMS,
  MODULAR_BUILD_PRESETS,
  MODULAR_FACE_PRESETS,
  getModularAccessory,
  getModularGarment,
  type ModularAccessoryOption,
  type ModularCharacterConfig,
  type ModularFaceValues,
  type ModularGarmentOption,
} from './modularCatalog';
import {
  buildAlignedWearableFromGltf,
  disposeWearableBranch,
  loadWearableGltfCached,
} from './wearableAssetLoader';

// ---------------------------------------------------------------------------
// Exact MakeHuman Slider / Corrective Math (from kblood/CharacterCreator)
// ---------------------------------------------------------------------------
interface SliderDef {
  id: string;
  group: 'body' | 'face' | 'breast';
  neg: string;
  pos: string;
  scale?: number | { neg?: number; pos?: number };
}

const SLIDERS: readonly SliderDef[] = [
  { id: 'gender', group: 'body', neg: 'gender_female', pos: 'gender_male' },
  { id: 'age', group: 'body', neg: 'age_child', pos: 'age_old' },
  { id: 'height', group: 'body', neg: 'height_short', pos: 'height_tall', scale: { pos: 0.45 } },
  { id: 'weight', group: 'body', neg: 'weight_min', pos: 'weight_max' },
  { id: 'muscle', group: 'body', neg: 'muscle_min', pos: 'muscle_max' },
  { id: 'proportions', group: 'body', neg: 'proportions_uncommon', pos: 'proportions_ideal' },
  { id: 'noseWidth', group: 'face', neg: 'face_nose_width_decr', pos: 'face_nose_width_incr' },
  { id: 'noseLength', group: 'face', neg: 'face_nose_length_decr', pos: 'face_nose_length_incr' },
  { id: 'noseHeight', group: 'face', neg: 'face_nose_height_decr', pos: 'face_nose_height_incr' },
  { id: 'jawWidth', group: 'face', neg: 'face_jaw_width_decr', pos: 'face_jaw_width_incr' },
  { id: 'chin', group: 'face', neg: 'face_chin_decr', pos: 'face_chin_incr' },
  { id: 'cheekbones', group: 'face', neg: 'face_cheekbones_decr', pos: 'face_cheekbones_incr' },
  { id: 'eyeSize', group: 'face', neg: 'face_eye_size_decr', pos: 'face_eye_size_incr', scale: 0.7 },
  { id: 'eyeSpacing', group: 'face', neg: 'face_eye_spacing_decr', pos: 'face_eye_spacing_incr' },
  { id: 'eyeTilt', group: 'face', neg: 'face_eye_tilt_decr', pos: 'face_eye_tilt_incr' },
  { id: 'lips', group: 'face', neg: 'face_lips_decr', pos: 'face_lips_incr' },
  { id: 'mouthWidth', group: 'face', neg: 'face_mouth_width_decr', pos: 'face_mouth_width_incr' },
  { id: 'earSize', group: 'face', neg: 'face_ear_size_decr', pos: 'face_ear_size_incr' },
  { id: 'forehead', group: 'face', neg: 'face_forehead_decr', pos: 'face_forehead_incr', scale: 0.6 },
  { id: 'breastSize', group: 'breast', neg: 'breast_cup_min', pos: 'breast_cup_max' },
  { id: 'breastFirmness', group: 'breast', neg: 'breast_firm_min', pos: 'breast_firm_max' },
];

const SLIDER_BY_ID = new Map(SLIDERS.map((s) => [s.id, s]));
const CORR_AXES: ReadonlyArray<[string, string]> = [
  ['gender', 'age'],
  ['weight', 'muscle'],
  ['gender', 'muscle'],
  ['gender', 'weight'],
  ['breastSize', 'breastFirmness'],
  ['breastSize', 'age'],
  ['breastSize', 'muscle'],
  ['breastFirmness', 'age'],
];

const CORRECTIVES = CORR_AXES.flatMap(([a, b]) => {
  const A = SLIDER_BY_ID.get(a)!;
  const B = SLIDER_BY_ID.get(b)!;
  return [A.neg, A.pos].flatMap((ma) =>
    [B.neg, B.pos].map((mb) => ({ name: `corr_${ma}__${mb}`, a: ma, b: mb })),
  );
});

const sanitizeName = (n: string): string =>
  String(n).replace(/\s/g, '_').replace(/[\[\]\.:\/]/g, '');

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function sideScale(s: SliderDef, side: 'neg' | 'pos'): number {
  if (s.scale == null) return 1;
  if (typeof s.scale === 'number') return s.scale;
  return s.scale[side] ?? 1;
}

export function computeSliderInfluences(values: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  const g = clamp(Number(values.gender) || 0, -1, 1);
  const a = clamp(Number(values.age) || 0, -1, 1);
  const breastGate = Math.max(0, -g) * clamp(1 + a, 0, 1);
  for (const s of SLIDERS) {
    const v = clamp(Number(values[s.id]) || 0, -1, 1);
    const gate = s.group === 'breast' ? breastGate : 1;
    out[s.neg] = v < 0 ? -v * sideScale(s, 'neg') * gate : 0;
    out[s.pos] = v > 0 ? v * sideScale(s, 'pos') * gate : 0;
  }
  for (const c of CORRECTIVES) {
    out[c.name] = (out[c.a] || 0) * (out[c.b] || 0);
  }
  return out;
}

function buildValuesFromConfig(cfg: ModularCharacterConfig): Record<string, number> {
  const build =
    MODULAR_BUILD_PRESETS.find((b) => b.id === cfg.buildId) ?? MODULAR_BUILD_PRESETS[0];
  const face =
    MODULAR_FACE_PRESETS.find((f) => f.id === cfg.facePresetId) ?? MODULAR_FACE_PRESETS[0];
  const fv: ModularFaceValues = face.values;
  return {
    gender: cfg.sex === 'female' ? -1 : 1,
    age: build.age, // young adult (-0.26 .. -0.16)
    height: build.height,
    weight: build.weight,
    muscle: build.muscle,
    proportions: build.proportions,
    breastSize: cfg.sex === 'female' ? (build.breastSize ?? 0.3) : 0,
    breastFirmness: cfg.sex === 'female' ? (build.breastFirmness ?? 0.65) : 0,
    noseWidth: fv.noseWidth ?? 0,
    noseLength: fv.noseLength ?? 0,
    noseHeight: fv.noseHeight ?? 0,
    jawWidth: fv.jawWidth ?? 0,
    chin: fv.chin ?? 0,
    cheekbones: fv.cheekbones ?? 0,
    eyeSize: fv.eyeSize ?? 0,
    eyeSpacing: fv.eyeSpacing ?? 0,
    eyeTilt: fv.eyeTilt ?? 0,
    lips: fv.lips ?? 0,
    mouthWidth: fv.mouthWidth ?? 0,
    earSize: fv.earSize ?? 0,
    forehead: fv.forehead ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Material Tint + Dual-Color Cloth Helpers
// ---------------------------------------------------------------------------
function materialRole(name: string): 'skin' | 'hair' | 'brows' | 'lashes' | 'eyes' | null {
  if (name === 'Skin') return 'skin';
  if (name.startsWith('Hair')) return 'hair';
  if (name === 'Eyebrow') return 'brows';
  if (name === 'Eyelash') return 'lashes';
  if (name === 'Iris') return 'eyes';
  return null;
}

function applyMaterialTint(material: THREE.Material, hex: string): void {
  const std = material as THREE.MeshStandardMaterial;
  if (!std?.color) return;
  std.color.set(hex);
  const g = Number((std.userData as { tint?: { gain?: number } })?.tint?.gain);
  if (g > 0 && g !== 1) std.color.multiplyScalar(g);
}

function upgradeClothMaterial(mat: THREE.MeshStandardMaterial, maskTex: THREE.Texture | null): THREE.MeshStandardMaterial {
  const lining = Math.min(1, Math.max(0, Number((mat.userData as { tint?: { lining?: number } })?.tint?.lining) || 0));
  const u = {
    ccSecondary: { value: new THREE.Color(1, 1, 1) },
    ccMask: { value: maskTex },
    ccLining: { value: lining },
  };
  mat.userData.ccUniforms = u;
  if (maskTex) {
    maskTex.colorSpace = THREE.NoColorSpace;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.fragmentShader =
        'uniform vec3 ccSecondary;\nuniform sampler2D ccMask;\nuniform float ccLining;\n' +
        sh.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
#ifdef USE_MAP
  float ccM = texture2D( ccMask, vMapUv ).r;
  if ( ! gl_FrontFacing ) ccM = max( ccM, ccLining );
  diffuseColor.rgb = mix( diffuseColor.rgb, sampledDiffuseColor.rgb * ccSecondary, ccM );
#endif`,
        );
    };
    mat.customProgramCacheKey = () => 'ccClothMaskModular';
  }
  mat.side = THREE.DoubleSide;
  if (mat.roughness < 0.35) mat.roughness = 0.58;
  mat.needsUpdate = true;
  return mat;
}

function setClothTint(mat: THREE.MeshStandardMaterial, hex: string, which: 'primary' | 'secondary'): void {
  const g = Number((mat.userData as { tint?: { gain?: number } })?.tint?.gain);
  const gain = g > 0 ? g : 1;
  if (which === 'primary') {
    mat.color.set(hex).multiplyScalar(gain);
  } else {
    mat.userData.ccUniforms?.ccSecondary?.value?.set(hex)?.multiplyScalar(gain);
  }
}

// ---------------------------------------------------------------------------
// Clothing Zone & Rule Helpers
// ---------------------------------------------------------------------------
function getCcItem(cat: ModularClothingCatalog, id: string): ModularClothingCatalogItem | undefined {
  return cat.items.find((x) => x.id === id);
}

function wearRules(cat: ModularClothingCatalog, worn: string[], id: string): string[] {
  const it = getCcItem(cat, id);
  if (!it) return worn;
  const occ = new Set(it.occupies ?? [it.slot]);
  const keep = worn.filter((w) => {
    const o = getCcItem(cat, w);
    if (!o || w === id) return false;
    if ((o.occupies ?? [o.slot]).some((s) => occ.has(s))) return false;
    if ((it.conflicts ?? []).includes(w) || (o.conflicts ?? []).includes(id)) return false;
    return true;
  });
  return [...keep, id];
}

function resolveOutfit(cat: ModularClothingCatalog, ids: string[]): string[] {
  let out: string[] = [];
  for (const id of ids) out = wearRules(cat, out, id);
  return out;
}

function hiddenZoneMask(cat: ModularClothingCatalog, ids: string[]): number {
  let mask = 0;
  for (const id of ids) {
    const it = getCcItem(cat, id);
    for (const z of it?.hidesBodyZones ?? []) mask |= cat.bodyZones[z] ?? 0;
  }
  return mask;
}

function coveringZoneMask(cat: ModularClothingCatalog, worn: string[], id: string): number {
  const layer = getCcItem(cat, id)?.layer ?? 0;
  return hiddenZoneMask(
    cat,
    worn.filter((w) => (getCcItem(cat, w)?.layer ?? 0) > layer),
  );
}

function filterZoneIndex(
  fullIndex: THREE.TypedArray,
  zoneAttr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  mask: number,
): THREE.TypedArray {
  if (!mask) return fullIndex;
  const z = zoneAttr.array;
  const ctor = fullIndex.constructor as new (len: number) => THREE.TypedArray;
  const out = new ctor(fullIndex.length);
  let n = 0;
  for (let i = 0; i < fullIndex.length; i += 3) {
    const a = fullIndex[i];
    const b = fullIndex[i + 1];
    const c = fullIndex[i + 2];
    if ((z[a] & mask) && (z[b] & mask) && (z[c] & mask)) continue;
    out[n++] = a;
    out[n++] = b;
    out[n++] = c;
  }
  return out.slice(0, n);
}

function bindToSharedSkeleton(
  mesh: THREE.SkinnedMesh,
  srcSkeleton: THREE.Skeleton,
  skeleton: THREE.Skeleton,
  bindMatrix: THREE.Matrix4,
): boolean {
  if (!srcSkeleton?.bones?.length || !skeleton?.bones?.length) return false;
  if (srcSkeleton === skeleton) {
    mesh.bind(skeleton, bindMatrix);
    return true;
  }
  const idx = new Map<string, number>();
  skeleton.bones.forEach((b, i) => {
    if (!b) return;
    idx.set(b.name, i);
    const san = sanitizeName(b.name);
    if (!idx.has(san)) idx.set(san, i);
  });
  const map = srcSkeleton.bones.map((b) =>
    b ? (idx.get(b.name) ?? idx.get(sanitizeName(b.name))) : undefined,
  );
  if (map.some((v) => v === undefined)) return false;
  if (map.some((v, i) => v !== i)) {
    const attr = mesh.geometry.attributes.skinIndex as THREE.BufferAttribute;
    for (let i = 0; i < attr.array.length; i++) {
      attr.array[i] = map[attr.array[i]]!;
    }
    attr.needsUpdate = true;
  }
  mesh.bind(skeleton, bindMatrix);
  return true;
}

// ---------------------------------------------------------------------------
// Quaternion Helpers (Canonical +X left, +Y up, +Z forward parent-relative)
// ---------------------------------------------------------------------------
const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();
const _qC = new THREE.Quaternion();
const _eTmp = new THREE.Euler(0, 0, 0, 'XYZ');

function qFromEulerXYZ(rx: number, ry: number, rz: number): THREE.Quaternion {
  _eTmp.set(rx, ry, rz, 'XYZ');
  return new THREE.Quaternion().setFromEuler(_eTmp);
}

// qToLocal = restLocal * restWorld^-1 * delta * restWorld
function writeCanonicalBoneDelta(
  bone: THREE.Object3D,
  restLocal: THREE.Quaternion,
  restWorld: THREE.Quaternion,
  delta: THREE.Quaternion,
): void {
  _qA.copy(restWorld).invert();
  _qB.copy(restLocal).multiply(_qA).multiply(delta).multiply(restWorld).normalize();
  bone.quaternion.copy(_qB);
}

// Canonical bone name map for MPFB game_engine 53-bone rig
const CANON_TO_MPFB: Readonly<Record<string, string>> = {
  hips: 'pelvis',
  spine: 'spine_01',
  chest: 'spine_02',
  upperChest: 'spine_03',
  neck: 'neck_01',
  head: 'head',
  leftShoulder: 'clavicle_l',
  leftUpperArm: 'upperarm_l',
  leftLowerArm: 'lowerarm_l',
  leftHand: 'hand_l',
  leftUpperLeg: 'thigh_l',
  leftLowerLeg: 'calf_l',
  leftFoot: 'foot_l',
  leftToes: 'ball_l',
  rightShoulder: 'clavicle_r',
  rightUpperArm: 'upperarm_r',
  rightLowerArm: 'lowerarm_r',
  rightHand: 'hand_r',
  rightUpperLeg: 'thigh_r',
  rightLowerLeg: 'calf_r',
  rightFoot: 'foot_r',
  rightToes: 'ball_r',
};

// ---------------------------------------------------------------------------
// Head/Body Landmark Measurement (in bone local space for exact GLB fitting!)
// ---------------------------------------------------------------------------
interface BodyLandmarks {
  headWidth: number;
  headHeight: number;
  eyeLocalY: number;
  crownLocalY: number;
  faceFrontZ: number;
  torsoBackZ: number;
  torsoWidth: number;
  torsoCenterY: number;
  footLen: number;
  footWidth: number;
  footSoleY: number;
}

function measureBodyLandmarks(
  root: THREE.Object3D,
  body: THREE.SkinnedMesh,
  byName: Map<string, THREE.Object3D>,
): BodyLandmarks {
  // Compute current morphed vertex positions in root space cleanly (at rest pose)
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const headBone = byName.get('head');
  const neckBone = byName.get('neck_01');
  const spine3 = byName.get('spine_03');
  const footL = byName.get('foot_l');
  const ballL = byName.get('ball_l');

  const headWorld = headBone ? headBone.getWorldPosition(new THREE.Vector3()).applyMatrix4(rootInv) : new THREE.Vector3(0, 1.52, 0.03);
  const neckWorld = neckBone ? neckBone.getWorldPosition(new THREE.Vector3()).applyMatrix4(rootInv) : new THREE.Vector3(0, 1.41, 0.0);
  const spine3World = spine3 ? spine3.getWorldPosition(new THREE.Vector3()).applyMatrix4(rootInv) : new THREE.Vector3(0, 1.15, 0.0);
  const footPos = footL ? footL.getWorldPosition(new THREE.Vector3()).applyMatrix4(rootInv) : new THREE.Vector3(0.16, 0.07, 0.02);
  const ballPos = ballL ? ballL.getWorldPosition(new THREE.Vector3()).applyMatrix4(rootInv) : new THREE.Vector3(0.17, 0.01, 0.14);

  const pos = body.geometry.attributes.position as THREE.BufferAttribute;
  const morphPos = body.geometry.morphAttributes.position as THREE.BufferAttribute[] | undefined;
  const inf = body.morphTargetInfluences ?? [];

  const getMorphedVertex = (i: number, out: THREE.Vector3) => {
    out.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    if (morphPos) {
      for (let m = 0; m < morphPos.length; m++) {
        const w = inf[m];
        if (!w) continue;
        const mp = morphPos[m];
        out.x += w * mp.getX(i);
        out.y += w * mp.getY(i);
        out.z += w * mp.getZ(i);
      }
    }
    out.applyMatrix4(body.matrixWorld).applyMatrix4(rootInv);
  };

  let minHX = Infinity, maxHX = -Infinity;
  let minHY = Infinity, maxHY = -Infinity;
  let maxFaceZ = -Infinity;
  let minTorsoZ = Infinity;
  let minTorsoX = Infinity, maxTorsoX = -Infinity;
  let minFootY = Infinity, maxFootZ = -Infinity, minFootZ = Infinity;
  let minFootX = Infinity, maxFootX = -Infinity;

  const v = new THREE.Vector3();
  const neckCutY = neckWorld.y + 0.055;
  const chestLoY = spine3World.y + 0.02;
  const chestHiY = neckWorld.y - 0.06;

  // Sample full head/torso/left-foot regions accurately
  for (let i = 0; i < pos.count; i++) {
    getMorphedVertex(i, v);
    if (v.y >= neckCutY) {
      if (Math.abs(v.x - headWorld.x) < 0.14) {
        if (v.x < minHX) minHX = v.x;
        if (v.x > maxHX) maxHX = v.x;
        if (v.y < minHY) minHY = v.y;
        if (v.y > maxHY) maxHY = v.y;
        if (v.y > neckCutY + 0.04 && v.z > maxFaceZ) maxFaceZ = v.z;
      }
    } else if (v.y >= chestLoY && v.y <= chestHiY && Math.abs(v.x) < 0.17) {
      if (v.z < minTorsoZ) minTorsoZ = v.z;
      if (v.x < minTorsoX) minTorsoX = v.x;
      if (v.x > maxTorsoX) maxTorsoX = v.x;
    } else if (v.y < 0.12 && v.x > 0.04) {
      if (v.y < minFootY) minFootY = v.y;
      if (v.z < minFootZ) minFootZ = v.z;
      if (v.z > maxFootZ) maxFootZ = v.z;
      if (v.x < minFootX) minFootX = v.x;
      if (v.x > maxFootX) maxFootX = v.x;
    }
  }

  const headWidth = Number.isFinite(maxHX - minHX) ? Math.max(0.145, Math.min(0.20, maxHX - minHX)) : 0.165;
  const crownWorldY = Number.isFinite(maxHY) ? maxHY : headWorld.y + 0.165;
  const chinWorldY = Number.isFinite(minHY) ? minHY : headWorld.y - 0.055;
  const headHeight = Math.max(0.20, Math.min(0.27, crownWorldY - chinWorldY));
  const faceFrontZWorld = Number.isFinite(maxFaceZ) ? maxFaceZ : headWorld.z + 0.115;

  const headInv = headBone ? new THREE.Matrix4().copy(headBone.matrixWorld).invert() : new THREE.Matrix4();
  const crownLocal = new THREE.Vector3(headWorld.x, crownWorldY, headWorld.z).applyMatrix4(root.matrixWorld).applyMatrix4(headInv);
  const eyeWorldY = chinWorldY + headHeight * 0.48;
  const eyeLocal = new THREE.Vector3(headWorld.x, eyeWorldY, headWorld.z).applyMatrix4(root.matrixWorld).applyMatrix4(headInv);
  const frontLocal = new THREE.Vector3(headWorld.x, eyeWorldY, faceFrontZWorld).applyMatrix4(root.matrixWorld).applyMatrix4(headInv);

  const spineInv = spine3 ? new THREE.Matrix4().copy(spine3.matrixWorld).invert() : new THREE.Matrix4();
  const torsoBackLocal = new THREE.Vector3(0, (chestLoY + chestHiY) * 0.5, Number.isFinite(minTorsoZ) ? minTorsoZ : -0.105)
    .applyMatrix4(root.matrixWorld)
    .applyMatrix4(spineInv);

  return {
    headWidth,
    headHeight,
    eyeLocalY: eyeLocal.y,
    crownLocalY: crownLocal.y,
    faceFrontZ: frontLocal.z,
    torsoBackZ: torsoBackLocal.z,
    torsoWidth: Number.isFinite(maxTorsoX - minTorsoX) ? Math.max(0.26, Math.min(0.42, maxTorsoX - minTorsoX)) : 0.32,
    torsoCenterY: torsoBackLocal.y,
    footLen: Number.isFinite(maxFootZ - minFootZ) ? Math.max(0.21, Math.min(0.30, maxFootZ - minFootZ)) : Math.max(0.23, (ballPos.z - footPos.z) * 1.9),
    footWidth: Number.isFinite(maxFootX - minFootX) ? Math.max(0.085, Math.min(0.125, maxFootX - minFootX)) : 0.10,
    footSoleY: Number.isFinite(minFootY) ? minFootY : 0,
  };
}

// ---------------------------------------------------------------------------
// Modular Character Rig Controller
// ---------------------------------------------------------------------------
export interface ModularSeatedDriveOptions {
  steerRad: number;
  elapsed: number;
  gripLeftLocal?: THREE.Vector3 | null;
  gripRightLocal?: THREE.Vector3 | null;
  throttle?: number;
  isBraking?: boolean;
  torsoPitch?: number;
  torsoRoll?: number;
  headPitch?: number;
  headRoll?: number;
  isReversing?: boolean;
  isRhd?: boolean;
}

export interface ModularCharacterHandle {
  root: THREE.Group;
  bodyMesh: THREE.SkinnedMesh;
  getHipsHeightM: () => number;
  isSeatVisible: () => boolean;
  updateConfig: (cfg: ModularCharacterConfig) => void;
  setSeatedDrivePose: (opts: ModularSeatedDriveOptions) => void;
  setSeatedPassengerPose: (elapsed: number) => void;
  setLocomotionPose: (
    mode: 'idle' | 'walk' | 'run' | 'door_pull',
    speed01: number,
    elapsed: number,
    doorSide?: 'left' | 'right',
    pullProgress?: number,
    doorHandleWorld?: THREE.Vector3 | null,
    doorPhase?: 'reach_open' | 'step_in' | 'step_out' | 'close',
  ) => { stepStrike: boolean };
  clearExternalPose: () => void;
  update: (elapsed: number, dt: number) => void;
  dispose: () => void;
}

export function mountModularCharacter(
  bundle: ModularBaseBundle,
  initialConfig: ModularCharacterConfig,
  useShadows: boolean,
  onBusyChange?: (busy: boolean) => void,
  onInitialReady?: () => void,
): ModularCharacterHandle {
  const root = new THREE.Group();
  root.name = 'ModularCharacterRoot';
  // Stay hidden until the first complete outfit, hair, and morphs are bound (zero bare/skeleton flash!)
  root.visible = false;

  const clonedScene = cloneSkeleton(bundle.bodyGltf.scene);
  root.add(clonedScene);

  // Gather base skinned meshes (Body, Eyes, Eyebrows, Eyelashes, Teeth, Tongue)
  const baseMeshes: THREE.SkinnedMesh[] = [];
  let bodyMesh: THREE.SkinnedMesh | null = null;
  clonedScene.traverse((o) => {
    const sm = o as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh) {
      sm.frustumCulled = false;
      sm.castShadow = useShadows;
      sm.receiveShadow = useShadows;
      // Clone materials so multiple instances never fight each other
      if (Array.isArray(sm.material)) {
        sm.material = sm.material.map((m) => m.clone());
      } else if (sm.material) {
        sm.material = sm.material.clone();
      }
      baseMeshes.push(sm);
      if (sm.name === 'Body' || (!bodyMesh && sm.geometry.attributes.position.count > 10000)) {
        bodyMesh = sm;
      }
    }
  });

  if (!bodyMesh) throw new Error('Base body SkinnedMesh not found in base_body.glb');
  const body = bodyMesh as THREE.SkinnedMesh;
  const fullBodyIndex = body.geometry.index ? body.geometry.index.array.slice() : null;
  const skeleton = body.skeleton;
  const bones = skeleton.bones;

  // Keep skin softly lit (no harsh black self-shadow cutouts)
  const bodyMats = Array.isArray(body.material) ? body.material : [body.material];
  bodyMats.forEach((bm) => {
    const std = bm as THREE.MeshStandardMaterial;
    if (std?.name === 'Skin') {
      std.roughness = 0.62;
      std.metalness = 0.0;
      std.envMapIntensity = 1.05;
    }
  });

  // Map bones by raw + sanitized name
  const byName = new Map<string, THREE.Object3D>();
  bones.forEach((b) => {
    byName.set(b.name, b);
    const s = sanitizeName(b.name);
    if (!byName.has(s)) byName.set(s, b);
  });

  // Snapshot rest pose for applySkeleton() AND canonical animation playback
  root.updateMatrixWorld(true);
  const rootInv0 = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const restBonePos = bones.map((b) => b.position.clone());
  const restBoneWorld = bones.map((b) => new THREE.Matrix4().multiplyMatrices(rootInv0, b.matrixWorld));
  const restBoneWorldInv = restBoneWorld.map((m) => m.clone().invert());
  const restBoneInverses = skeleton.boneInverses.map((m) => m.clone());
  const restToParent = bones.map((b) => {
    if (!b.parent) return new THREE.Matrix4();
    const rel = new THREE.Matrix4().multiplyMatrices(rootInv0, b.parent.matrixWorld);
    rel.setPosition(0, 0, 0);
    return rel.invert();
  });
  const boneIndexByObj = new Map<THREE.Object3D, number>();
  bones.forEach((b, i) => boneIndexByObj.set(b, i));

  // Snapshot canonical rest local/world rotations (before any animation plays)
  const canonBones: Record<string, THREE.Object3D> = {};
  const canonRestLocal: Record<string, THREE.Quaternion> = {};
  const canonRestWorld: Record<string, THREE.Quaternion> = {};
  for (const [cj, mpfbName] of Object.entries(CANON_TO_MPFB)) {
    const b = byName.get(mpfbName);
    if (!b) continue;
    canonBones[cj] = b;
    canonRestLocal[cj] = b.quaternion.clone();
    const chain: THREE.Object3D[] = [];
    for (let o: THREE.Object3D | null = b; o && o !== root; o = o.parent) chain.unshift(o);
    const wq = new THREE.Quaternion();
    for (const o of chain) wq.multiply(o.quaternion);
    canonRestWorld[cj] = wq.normalize();
  }

  // Discover all finger/thumb joints under hand_l and hand_r for live door-handle & steering grip curl
  interface FingerJointRec {
    bone: THREE.Object3D;
    restLocal: THREE.Quaternion;
    restWorld: THREE.Quaternion;
    isThumb: boolean;
    curlRadMax: number;
  }
  const leftFingerJoints: FingerJointRec[] = [];
  const rightFingerJoints: FingerJointRec[] = [];
  const collectHandFingers = (handBoneName: string, out: FingerJointRec[]) => {
    const hand = byName.get(handBoneName);
    if (!hand) return;
    const walkFinger = (obj: THREE.Object3D, depth: number) => {
      if (obj !== hand) {
        const nm = obj.name.toLowerCase();
        const isFinger = /thumb|index|middle|ring|pinky|f_/.test(nm) || obj.type === 'Bone';
        if (isFinger) {
          const chain: THREE.Object3D[] = [];
          for (let o: THREE.Object3D | null = obj; o && o !== root; o = o.parent) chain.unshift(o);
          const wq = new THREE.Quaternion();
          for (const o of chain) wq.multiply(o.quaternion);
          const isThumb = /thumb/.test(nm);
          out.push({
            bone: obj,
            restLocal: obj.quaternion.clone(),
            restWorld: wq.normalize(),
            isThumb,
            curlRadMax: isThumb ? (depth === 1 ? 0.52 : 0.65) : depth === 1 ? 0.92 : 1.05,
          });
        }
      }
      for (let i = 0; i < obj.children.length; i++) {
        walkFinger(obj.children[i], obj === hand ? 1 : depth + 1);
      }
    };
    walkFinger(hand, 0);
  };
  collectHandFingers('hand_l', leftFingerJoints);
  collectHandFingers('hand_r', rightFingerJoints);

  const resetFingersToRest = () => {
    for (let i = 0; i < leftFingerJoints.length; i++) {
      leftFingerJoints[i].bone.quaternion.copy(leftFingerJoints[i].restLocal);
    }
    for (let i = 0; i < rightFingerJoints.length; i++) {
      rightFingerJoints[i].bone.quaternion.copy(rightFingerJoints[i].restLocal);
    }
  };

  const applyFingerGrip = (side: 'left' | 'right', curl01: number) => {
    const list = side === 'left' ? leftFingerJoints : rightFingerJoints;
    const c = clamp(curl01, 0, 1);
    const sideSign = side === 'left' ? 1 : -1;
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (c <= 0.001) {
        f.bone.quaternion.copy(f.restLocal);
        continue;
      }
      const ang = f.curlRadMax * c;
      // Canonical root-aligned curl: left fingers curl inward (-Z roll) toward palm; thumbs oppose forward/inward
      const qDelta = f.isThumb
        ? qFromEulerXYZ(-ang * 0.65, -sideSign * ang * 0.45, -sideSign * ang * 0.55)
        : qFromEulerXYZ(ang * 0.36, 0, -sideSign * ang);
      writeCanonicalBoneDelta(f.bone, f.restLocal, f.restWorld, qDelta);
    }
  };

  // Accessory mount groups attached straight to bone objects (re-aligned on morph change!)
  // NOTE: Bones themselves may carry Blender bone roll — mount wrapper resets rotation to root-aligned rest!
  const _mountRootQ = new THREE.Quaternion();
  const _mountBoneQ = new THREE.Quaternion();
  const computeRootRelativeMountQuat = (mount: THREE.Group, b: THREE.Object3D) => {
    // Keep accessory mount strictly upright in character root space (+Y up, +Z forward)
    // regardless of whether root is rotated PI (on-foot) or inside a turning car cabin!
    root.getWorldQuaternion(_mountRootQ);
    b.getWorldQuaternion(_mountBoneQ);
    mount.quaternion.copy(_mountRootQ).invert().multiply(_mountBoneQ).invert();
  };

  const createBoneMount = (boneName: string): THREE.Group => {
    const b = byName.get(boneName);
    const g = new THREE.Group();
    g.name = `Mount_${boneName}`;
    if (b) {
      computeRootRelativeMountQuat(g, b);
      b.add(g);
    } else {
      root.add(g);
    }
    return g;
  };

  const headMount = createBoneMount('head');
  const torsoMount = createBoneMount('spine_03');
  const wristLMount = createBoneMount('hand_l');
  const footLMount = createBoneMount('foot_l');
  const footRMount = createBoneMount('foot_r');

  // Cached loaded garments & hairs (attached to body.parent & bound to shared skeleton)
  interface LoadedGarmentRec {
    ccId: string;
    meshes: THREE.SkinnedMesh[];
    materials: THREE.MeshStandardMaterial[];
  }
  const garmentCache = new Map<string, LoadedGarmentRec>();
  const hairCache = new Map<string, THREE.SkinnedMesh[]>();
  const clipCache = new Map<string, ModularAnimationClipData>();
  // Real kblood/CharacterCreator mocap clips for on-foot idle, walk, and run (loaded after disposed init)
  const locoClips: {
    idle: ModularAnimationClipData | null;
    walk: ModularAnimationClipData | null;
    run: ModularAnimationClipData | null;
  } = { idle: null, walk: null, run: null };

  // Accessory slot objects
  const accObjects: Record<'hats' | 'glasses' | 'masks' | 'bags' | 'watches' | 'shoesL' | 'shoesR', THREE.Object3D | null> = {
    hats: null,
    glasses: null,
    masks: null,
    bags: null,
    watches: null,
    shoesL: null,
    shoesR: null,
  };
  const accSpecs: Partial<Record<'hats' | 'glasses' | 'masks' | 'bags' | 'watches' | 'shoes', ModularAccessoryOption | ModularGarmentOption>> = {};

  let currentConfig: ModularCharacterConfig = { ...initialConfig };
  let currentInfluences: Record<string, number> = {};
  let activeWornCcIds: string[] = [];
  let activeClipData: ModularAnimationClipData | null = null;
  let activeAnimTime = 0;
  let syncSeq = 0;
  let initialReadyFired = false;
  let disposed = false;
  (['idle', 'walk', 'run'] as const).forEach((name) => {
    void loadModularAnimationClip(name)
      .then((c) => {
        if (disposed) return;
        clipCache.set(name, c);
        locoClips[name] = c;
      })
      .catch(() => {
        // Keep safe fallback pose if clip fails offline
      });
  });

  // Blink state
  let nextBlinkAt = 2.4;
  let blinkElapsed = -1;

  // Restore exact rest pose rotations temporarily for accurate landmark & bone offset measurements
  const savePose = () => {
    const saved = new Map<THREE.Object3D, THREE.Quaternion>();
    for (const [cj, b] of Object.entries(canonBones)) {
      saved.set(b, b.quaternion.clone());
      b.quaternion.copy(canonRestLocal[cj]);
    }
    return saved;
  };
  const restorePose = (saved: Map<THREE.Object3D, THREE.Quaternion>) => {
    saved.forEach((q, b) => b.quaternion.copy(q));
  };

  let cachedLandmarks: BodyLandmarks = measureBodyLandmarks(root, body, byName);

  const applyAllMorphsAndSkeleton = (cfg: ModularCharacterConfig) => {
    const values = buildValuesFromConfig(cfg);
    currentInfluences = computeSliderInfluences(values);

    const allParts: THREE.SkinnedMesh[] = [...baseMeshes];
    garmentCache.forEach((rec) => allParts.push(...rec.meshes));
    hairCache.forEach((list) => allParts.push(...list));

    for (const m of allParts) {
      const dict = m.morphTargetDictionary;
      const inf = m.morphTargetInfluences;
      if (!dict || !inf) continue;
      for (const [name, w] of Object.entries(currentInfluences)) {
        const i = dict[name];
        if (i !== undefined) inf[i] = w;
      }
    }

    // Offset skeleton bones cleanly using base_body.joints.json
    const morphs = bundle.joints.morphs;
    const deltas = bones.map(() => new THREE.Vector3());
    for (const [morphName, w] of Object.entries(currentInfluences)) {
      if (!w) continue;
      const offs = morphs[morphName];
      if (!offs) continue;
      for (const [bn, d] of Object.entries(offs)) {
        const i = bones.findIndex((x) => x.name === bn || sanitizeName(x.name) === sanitizeName(bn));
        if (i >= 0) {
          deltas[i].x += w * d[0];
          deltas[i].y += w * d[1];
          deltas[i].z += w * d[2];
        }
      }
    }
    const savedPose = savePose();
    const tmp = new THREE.Vector3();
    bones.forEach((b, i) => {
      const pi = b.parent ? boneIndexByObj.get(b.parent) : undefined;
      tmp.copy(deltas[i]);
      if (pi !== undefined) tmp.sub(deltas[pi]);
      tmp.applyMatrix4(restToParent[i]);
      b.position.copy(restBonePos[i]).add(tmp);
    });
    root.updateMatrixWorld(true);
    const m4 = new THREE.Matrix4();
    const tr = new THREE.Matrix4();
    bones.forEach((_, i) => {
      const d = deltas[i];
      tr.makeTranslation(-d.x, -d.y, -d.z);
      m4.copy(restBoneWorldInv[i]).multiply(tr).multiply(restBoneWorld[i]).multiply(restBoneInverses[i]);
      skeleton.boneInverses[i].copy(m4);
    });

    // Update bone-mount counter-rotations relative to character root (never world!)
    // so hats, glasses, masks, bags, watches, and shoes NEVER flip 180° backward on-foot or in cars.
    const updateMountRot = (mount: THREE.Group, boneName: string) => {
      const b = byName.get(boneName);
      if (!b) return;
      computeRootRelativeMountQuat(mount, b);
    };
    updateMountRot(headMount, 'head');
    updateMountRot(torsoMount, 'spine_03');
    updateMountRot(wristLMount, 'hand_l');
    updateMountRot(footLMount, 'foot_l');
    updateMountRot(footRMount, 'foot_r');

    // Measure fresh head/torso/foot vertices at rest pose for exact accessory fitting
    cachedLandmarks = measureBodyLandmarks(root, body, byName);

    // Re-seat any currently mounted accessories
    refitAccessories();

    restorePose(savedPose);
    root.updateMatrixWorld(true);
  };

  const applyAllTints = (cfg: ModularCharacterConfig) => {
    const tints: Record<string, string> = {
      skin: cfg.skinHex,
      hair: cfg.hairColor,
      brows: cfg.hairColor,
      lashes: '#161210',
      eyes: cfg.eyeHex,
    };
    const seen = new Set<THREE.Material>();
    root.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (!m) return;
      for (const mat of Array.isArray(m) ? m : [m]) {
        if (!mat || seen.has(mat)) continue;
        seen.add(mat);
        const role = materialRole(mat.name);
        if (role && tints[role]) applyMaterialTint(mat, tints[role]);
      }
    });
  };

  const ensureGarmentLoaded = async (ccId: string): Promise<LoadedGarmentRec | null> => {
    if (garmentCache.has(ccId)) return garmentCache.get(ccId)!;
    const catItem = getCcItem(bundle.clothingCatalog, ccId);
    if (!catItem) return null;
    const gltf = await loadModularGarmentGltf(catItem.file, catItem.bytes ?? 650_000);
    const meshes: THREE.SkinnedMesh[] = [];
    const materials: THREE.MeshStandardMaterial[] = [];
    const parent = body.parent ?? clonedScene;
    const found: THREE.SkinnedMesh[] = [];
    gltf.scene.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) found.push(o as THREE.SkinnedMesh);
    });
    for (const src of found) {
      const m = new THREE.SkinnedMesh(
        src.geometry.clone(),
        Array.isArray(src.material) ? src.material.slice() : src.material,
      );
      m.name = src.name;
      // CRITICAL: new THREE.SkinnedMesh() resets morphTargetDictionary to numeric keys ('0','1'...)
      // because GLTFLoader puts morph names on the mesh, not BufferAttribute.name. Restore them so
      // every garment morphs identically to Body for gender, age, height, build, and breast shape!
      if (src.morphTargetDictionary) {
        m.morphTargetDictionary = { ...src.morphTargetDictionary };
      }
      if (src.morphTargetInfluences) {
        m.morphTargetInfluences = src.morphTargetInfluences.slice();
      }
      m.position.copy(body.position);
      m.quaternion.copy(body.quaternion);
      m.scale.copy(body.scale);
      parent.add(m);
      if (!bindToSharedSkeleton(m, src.skeleton, skeleton, body.bindMatrix)) {
        parent.remove(m);
        continue;
      }
      m.frustumCulled = false;
      m.castShadow = useShadows;
      m.receiveShadow = useShadows;
      m.visible = false;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const clonedMats: THREE.MeshStandardMaterial[] = [];
      for (const rawMat of mats) {
        const cm = rawMat.clone() as THREE.MeshStandardMaterial;
        const mi = (cm.userData as { ccMask?: { index?: number } })?.ccMask?.index;
        const tex =
          mi !== undefined
            ? ((await gltf.parser.getDependency('texture', mi).catch(() => null)) as THREE.Texture | null)
            : null;
        upgradeClothMaterial(cm, tex);
        clonedMats.push(cm);
        materials.push(cm);
      }
      m.material = clonedMats.length === 1 ? clonedMats[0] : clonedMats;
      // Save original full index for zone filtering
      if (m.geometry.index) {
        m.userData.ccFullIndex = m.geometry.index.array.slice();
      }
      meshes.push(m);
    }
    const rec: LoadedGarmentRec = { ccId, meshes, materials };
    garmentCache.set(ccId, rec);
    return rec;
  };

  const ensureHairLoaded = async (hairFileId: string): Promise<THREE.SkinnedMesh[] | null> => {
    if (hairCache.has(hairFileId)) return hairCache.get(hairFileId)!;
    const entry = bundle.hairCatalog.styles.find((h) => h.id === hairFileId);
    if (!entry) return null;
    const gltf = await loadModularHairGltf(entry.file, entry.bytes ?? 1_500_000);
    const parent = body.parent ?? clonedScene;
    const found: THREE.SkinnedMesh[] = [];
    gltf.scene.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) found.push(o as THREE.SkinnedMesh);
    });
    const out: THREE.SkinnedMesh[] = [];
    for (const src of found) {
      const m = new THREE.SkinnedMesh(
        src.geometry.clone(),
        Array.isArray(src.material) ? src.material.slice() : src.material,
      );
      m.name = src.name;
      // CRITICAL: preserve morphTargetDictionary names so hair tracks head height, gender, age & face morphs!
      if (src.morphTargetDictionary) {
        m.morphTargetDictionary = { ...src.morphTargetDictionary };
      }
      if (src.morphTargetInfluences) {
        m.morphTargetInfluences = src.morphTargetInfluences.slice();
      }
      m.position.copy(body.position);
      m.quaternion.copy(body.quaternion);
      m.scale.copy(body.scale);
      parent.add(m);
      if (!bindToSharedSkeleton(m, src.skeleton, skeleton, body.bindMatrix)) {
        parent.remove(m);
        continue;
      }
      m.frustumCulled = false;
      m.castShadow = useShadows;
      m.receiveShadow = useShadows;
      m.visible = false;
      if (Array.isArray(m.material)) {
        m.material = m.material.map((mat) => mat.clone());
      } else if (m.material) {
        m.material = m.material.clone();
      }
      out.push(m);
    }
    hairCache.set(hairFileId, out);
    return out;
  };

  const filterExternalShoeTriangles = (
    idxArray: THREE.TypedArray,
    zoneAttr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
    feetBit: number,
  ): THREE.TypedArray => {
    const pos = body.geometry.attributes.position as THREE.BufferAttribute;
    const z = zoneAttr.array;
    const ctor = idxArray.constructor as new (len: number) => THREE.TypedArray;
    const out = new ctor(idxArray.length);
    let n = 0;
    // Only hide the lower foot inside the low-top sneaker cavity (y < 0.088m unmorphed -> ankle stays solid!)
    const footCutY = 0.088;
    for (let i = 0; i < idxArray.length; i += 3) {
      const a = idxArray[i];
      const b = idxArray[i + 1];
      const c = idxArray[i + 2];
      const inFeet = (z[a] & feetBit) && (z[b] & feetBit) && (z[c] & feetBit);
      if (inFeet && pos.getY(a) < footCutY && pos.getY(b) < footCutY && pos.getY(c) < footCutY) {
        continue;
      }
      out[n++] = a;
      out[n++] = b;
      out[n++] = c;
    }
    return out.slice(0, n);
  };

  const applyGarmentZones = (wornIds: string[], hideFeetForExternalShoes: boolean) => {
    const cat = bundle.clothingCatalog;
    if (fullBodyIndex && body.geometry.attributes._cczone) {
      const mask = hiddenZoneMask(cat, wornIds);
      const zoneAttr = body.geometry.attributes._cczone as THREE.BufferAttribute;
      let filtered = filterZoneIndex(fullBodyIndex, zoneAttr, mask);
      if (hideFeetForExternalShoes) {
        filtered = filterExternalShoeTriangles(filtered, zoneAttr, cat.bodyZones.feet ?? 1);
      }
      body.geometry.setIndex(new THREE.BufferAttribute(filtered, 1));
    }
    for (const [id, rec] of garmentCache) {
      const on = wornIds.includes(id);
      const coverMask = on ? coveringZoneMask(cat, wornIds, id) : 0;
      for (const m of rec.meshes) {
        if (!on) {
          m.visible = false;
          continue;
        }
        const fullIdx = m.userData.ccFullIndex as THREE.TypedArray | undefined;
        const za = m.geometry.attributes._cczone as THREE.BufferAttribute | undefined;
        if (fullIdx && za) {
          const nextIdx = filterZoneIndex(fullIdx, za, coverMask);
          m.geometry.setIndex(new THREE.BufferAttribute(nextIdx, 1));
          m.visible = nextIdx.length > 0;
        } else {
          m.visible = true;
        }
      }
    }
  };

  const _localInvMat = new THREE.Matrix4();
  const _localVertMat = new THREE.Matrix4();
  const _localVert = new THREE.Vector3();

  const computeLocalVertexBounds = (target: THREE.Object3D, spaceObj: THREE.Object3D): THREE.Box3 => {
    spaceObj.updateMatrixWorld(true);
    _localInvMat.copy(spaceObj.matrixWorld).invert();
    const box = new THREE.Box3();
    target.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible) return;
      const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined;
      if (!pos) return;
      _localVertMat.multiplyMatrices(_localInvMat, m.matrixWorld);
      for (let i = 0; i < pos.count; i++) {
        _localVert.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(_localVertMat);
        box.expandByPoint(_localVert);
      }
    });
    return box;
  };

  // Exact accessory positioning onto measured MPFB 53-bone landmarks (+Z forward, +Y up)
  const positionAccessoryObject = (
    slot: 'hats' | 'glasses' | 'masks' | 'bags' | 'watches' | 'shoesL' | 'shoesR',
    obj: THREE.Object3D,
    spec: ModularAccessoryOption | ModularGarmentOption,
  ) => {
    const lm = cachedLandmarks;
    const inner = obj.userData.ccInner as THREE.Object3D | undefined;
    if (!inner) return;

    // Reset both wrapper and inner transform before measuring so repeated refits are exact & rotation-independent
    obj.position.set(0, 0, 0);
    obj.rotation.set(0, 0, 0);
    inner.scale.setScalar(1);
    inner.position.set(0, 0, 0);
    const b0 = computeLocalVertexBounds(inner, obj);
    if (b0.isEmpty()) return;
    const s0 = b0.getSize(new THREE.Vector3());
    const c0 = b0.getCenter(new THREE.Vector3());
    const fitMul = (spec as ModularAccessoryOption).model?.fitScale ?? 1.0;
    const style = (spec as ModularAccessoryOption).style ?? '';
    const seatY = (spec as ModularAccessoryOption).model?.seatBiasY ?? 0.35;
    const seatZ = (spec as ModularAccessoryOption).model?.seatBiasZ ?? 0;

    if (slot === 'glasses') {
      const targetW = lm.headWidth * 0.99 * fitMul;
      const sc = targetW / Math.max(0.01, s0.x);
      inner.scale.setScalar(sc);
      // Glasses aligned front = -Z in buildAlignedWearableFromGltf -> flip PI to face +Z.
      // Anchor the lens front (b0.min.z) right ahead of faceFrontZ so ear stems run back to the ears.
      obj.rotation.set(0, Math.PI, 0);
      inner.position.set(-c0.x * sc, -c0.y * sc, -b0.min.z * sc);
      obj.position.set(0, lm.eyeLocalY, lm.faceFrontZ + 0.014);
    } else if (slot === 'hats') {
      obj.rotation.set(0, Math.PI, 0);
      let targetW = lm.headWidth * 1.18 * fitMul;
      if (style === 'full_helmet') {
        targetW = lm.headWidth * 1.48 * fitMul;
      } else if (style === 'flight_helmet') {
        // Flight helmet leather shell includes side earcups; scale by width cleanly!
        targetW = lm.headWidth * 1.38 * fitMul;
      } else if (style === 'fedora') {
        targetW = lm.headWidth * 2.15 * fitMul;
      } else if (style === 'straw') {
        targetW = lm.headWidth * 2.35 * fitMul;
      } else if (style === 'crown') {
        targetW = lm.headWidth * 1.08 * fitMul;
      }
      const sc = targetW / Math.max(0.01, s0.x);
      inner.scale.setScalar(sc);
      inner.position.set(-c0.x * sc, -c0.y * sc, -c0.z * sc);
      const halfH = s0.y * sc * 0.5;
      // Seat snug against crown/brow without floating high above head!
      const topTarget =
        style === 'full_helmet' ? lm.crownLocalY + 0.025
        : style === 'flight_helmet' ? lm.crownLocalY + 0.018
        : style === 'crown' ? lm.crownLocalY + 0.02
        : lm.crownLocalY + 0.012;
      const yOffset =
        style === 'full_helmet' ? topTarget - halfH * 0.85
        : style === 'flight_helmet' ? topTarget - halfH * 0.82
        : topTarget - halfH * seatY;
      obj.position.set(0, yOffset, -0.012 + seatZ * lm.headWidth);
    } else if (slot === 'masks') {
      obj.rotation.set(0, Math.PI, 0);
      if (style === 'headphones') {
        const sc = (lm.headWidth * 1.34 * fitMul) / Math.max(0.01, s0.x);
        inner.scale.setScalar(sc);
        inner.position.set(-c0.x * sc, -c0.y * sc, -c0.z * sc);
        obj.position.set(0, lm.crownLocalY - s0.y * sc * 0.42, -0.008);
      } else if (style === 'necklace') {
        const sc = (lm.torsoWidth * 0.52 * fitMul) / Math.max(0.01, s0.x);
        inner.scale.setScalar(sc);
        inner.position.set(-c0.x * sc, -c0.y * sc, -c0.z * sc);
        obj.position.set(0, lm.torsoCenterY + 0.14, 0.095);
      } else {
        // Face mask covers eyes/nose/mouth cleanly
        const sc = (lm.headWidth * 1.08 * fitMul) / Math.max(0.01, s0.x);
        inner.scale.setScalar(sc);
        inner.position.set(-c0.x * sc, -c0.y * sc, -c0.z * sc);
        obj.position.set(0, lm.eyeLocalY - 0.02, lm.faceFrontZ - 0.045);
      }
    } else if (slot === 'bags') {
      obj.rotation.set(0, Math.PI, 0);
      const targetH = style === 'duffel' ? 0.24 : style === 'satchel' ? 0.26 : 0.36;
      const sc = (targetH * fitMul) / Math.max(0.01, s0.y);
      inner.scale.setScalar(sc);
      inner.position.set(-c0.x * sc, -c0.y * sc, -c0.z * sc);
      const halfD = s0.z * sc * 0.5;
      obj.position.set(0, lm.torsoCenterY + 0.06, lm.torsoBackZ - halfD * 0.65);
    } else if (slot === 'watches') {
      const sc = 0.056 / Math.max(0.005, Math.max(s0.x, s0.y, s0.z));
      inner.scale.setScalar(sc);
      inner.position.set(-c0.x * sc, -c0.y * sc, -c0.z * sc);
      obj.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.5);
      obj.position.set(0, 0.01, 0.015);
    } else if (slot === 'shoesL' || slot === 'shoesR') {
      obj.rotation.set(0, Math.PI, 0);
      const sc = (lm.footLen * 1.12) / Math.max(0.01, s0.z);
      inner.scale.setScalar(sc);
      inner.position.set(-c0.x * sc, -b0.min.y * sc, -c0.z * sc);
      // Plant sneaker sole right at y = 0 in root space (foot_l bone sits ~0.068m above floor)
      const footBone = slot === 'shoesL' ? byName.get('foot_l') : byName.get('foot_r');
      const soleDrop = footBone ? -(footBone.getWorldPosition(_localVert).y - root.position.y) : -0.068;
      obj.position.set(0, Math.max(-0.085, Math.min(-0.052, soleDrop)), 0.062);
    }
  };

  const refitAccessories = () => {
    (Object.keys(accObjects) as Array<keyof typeof accObjects>).forEach((slot) => {
      const obj = accObjects[slot];
      if (!obj) return;
      const specKey = slot === 'shoesL' || slot === 'shoesR' ? 'shoes' : slot;
      const spec = accSpecs[specKey];
      if (spec) positionAccessoryObject(slot, obj, spec);
    });
  };

  const setAccessorySlot = async (
    slot: 'hats' | 'glasses' | 'masks' | 'bags' | 'watches' | 'shoesL' | 'shoesR',
    parentMount: THREE.Group,
    spec: ModularAccessoryOption | ModularGarmentOption | null,
    modelSpec: import('./wearableAssetLoader').WearableModelSpec | undefined,
    seq: number,
  ) => {
    const prev = accObjects[slot];
    if (!spec || spec.id === 'none' || !modelSpec) {
      if (prev) {
        parentMount.remove(prev);
        disposeWearableBranch(prev);
        accObjects[slot] = null;
      }
      return;
    }
    const cacheTag = `${spec.id}:${modelSpec.url}:${modelSpec.tintPrimary ?? ''}:${modelSpec.meshIncludePattern ?? ''}`;
    if (prev && prev.userData.ccCacheTag === cacheTag) {
      positionAccessoryObject(slot, prev, spec);
      return;
    }
    try {
      const gltf = await loadWearableGltfCached(modelSpec.url);
      if (disposed || seq !== syncSeq) return;
      if (accObjects[slot]) {
        parentMount.remove(accObjects[slot]!);
        disposeWearableBranch(accObjects[slot]!);
        accObjects[slot] = null;
      }
      const aligned = buildAlignedWearableFromGltf(gltf, modelSpec);
      aligned.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = useShadows;
          m.receiveShadow = useShadows;
        }
      });
      const wrap = new THREE.Group();
      wrap.userData.ccCacheTag = cacheTag;
      wrap.userData.ccInner = aligned.root;
      wrap.add(aligned.root);
      parentMount.add(wrap);
      accObjects[slot] = wrap;
      const specKey = slot === 'shoesL' || slot === 'shoesR' ? 'shoes' : slot;
      accSpecs[specKey] = spec;
      positionAccessoryObject(slot, wrap, spec);
    } catch {
      // Non-fatal if an external GLB fails
    }
  };

  const syncConfig = async (cfg: ModularCharacterConfig) => {
    const seq = ++syncSeq;
    currentConfig = { ...cfg };
    onBusyChange?.(true);

    try {
      const cat = bundle.clothingCatalog;

      // 1. Resolve logical CC outfit list
      const rawIds: string[] = [];
      if (cfg.underwearOn) {
        const defUw = cat.defaultUnderwear?.[cfg.sex] ?? (cfg.sex === 'female' ? ['panties', 'bra'] : ['briefs']);
        rawIds.push(...defUw);
      }
      const topOpt = getModularGarment('tops', cfg.topId);
      const botOpt = getModularGarment('bottoms', cfg.bottomId);
      const outOpt = getModularGarment('outerwear', cfg.outerwearId);
      const shoeOpt = getModularGarment('shoes', cfg.footwearId);

      if (botOpt.kind === 'cc' && botOpt.ccId) rawIds.push(botOpt.ccId);
      if (topOpt.kind === 'cc' && topOpt.ccId) rawIds.push(topOpt.ccId);
      if (outOpt.kind === 'cc' && outOpt.ccId) rawIds.push(outOpt.ccId);
      if (shoeOpt.kind === 'cc' && shoeOpt.ccId) rawIds.push(shoeOpt.ccId);

      const resolved = resolveOutfit(cat, rawIds);
      activeWornCcIds = resolved;

      // Load needed garment GLBs + hair GLB + animation JSON in parallel
      const animMeta = MODULAR_ANIMS.find((a) => a.id === cfg.animId) ?? MODULAR_ANIMS[0];
      const hatOpt = getModularAccessory('hats', cfg.hatId);
      const hideHairForHelmet =
        hatOpt.id !== 'none' && (hatOpt.style === 'full_helmet' || hatOpt.style === 'flight_helmet');
      const wantHair = cfg.hairStyleId !== 'none' && !hideHairForHelmet ? cfg.hairStyleId : null;

      await Promise.all([
        ...resolved.map((id) =>
          ensureGarmentLoaded(id).catch((err) => {
            console.warn(`[ModularCharacterRig] Could not load garment "${id}":`, err);
            return null;
          }),
        ),
        wantHair
          ? ensureHairLoaded(wantHair).catch((err) => {
              console.warn(`[ModularCharacterRig] Could not load hair "${wantHair}":`, err);
              return null;
            })
          : Promise.resolve(null),
        animMeta.kind === 'cc' && !clipCache.has(animMeta.clipName)
          ? loadModularAnimationClip(animMeta.clipName)
              .then((c) => { clipCache.set(animMeta.clipName, c); })
              .catch(() => {})
          : Promise.resolve(),
      ]);
      if (disposed || seq !== syncSeq) return;

      // Apply garment dual colors
      const colorByCcId = new Map<string, { p: string; s?: string }>();
      for (const opt of [topOpt, botOpt, outOpt, shoeOpt]) {
        if (opt.kind === 'cc' && opt.ccId) {
          colorByCcId.set(opt.ccId, { p: opt.primaryColor, s: opt.secondaryColor });
        }
      }
      for (const id of resolved) {
        const rec = garmentCache.get(id);
        const ccItem = getCcItem(cat, id);
        if (!rec || !ccItem) continue;
        const picked = colorByCcId.get(id);
        const primary = picked?.p ?? ccItem.colors.primary;
        const secondary = picked?.s ?? ccItem.colors.secondary;
        for (const m of rec.materials) {
          setClothTint(m, primary, 'primary');
          if (secondary) setClothTint(m, secondary, 'secondary');
        }
      }

      // Toggle hair meshes cleanly (hidden under full/aviator helmets!)
      hairCache.forEach((meshes, hid) => {
        const vis = hid === wantHair;
        for (const m of meshes) m.visible = vis;
      });

      // Apply morphs + skeleton bone offsets + tint + body/garment zone hiding
      applyAllMorphsAndSkeleton(cfg);
      applyAllTints(cfg);
      applyGarmentZones(resolved, shoeOpt.kind === 'glb');

      // Select active animation clip
      if (animMeta.kind === 'cc') {
        activeClipData = clipCache.get(animMeta.clipName) ?? null;
      } else {
        activeClipData = null;
      }
      activeAnimTime = 0;

      // Show the real character immediately once body, outfit, hair, and tints are ready
      // instead of leaving the room/car empty while optional accessories download.
      if (!initialReadyFired) {
        initialReadyFired = true;
        root.visible = true;
        onInitialReady?.();
      }

      // Load/seat external GLB accessories in parallel (non-blocking feel)
      const glsOpt = getModularAccessory('glasses', cfg.glassesId);
      const maskOpt = getModularAccessory('masks', cfg.maskId);
      const bagOpt = getModularAccessory('bags', cfg.bagId);
      const watchOpt = getModularAccessory('watches', cfg.watchId);

      const maskMount = maskOpt.style === 'necklace' ? torsoMount : headMount;
      // If mask changed mount between head & neck/torso, remove old
      if (accObjects.masks && accObjects.masks.parent && accObjects.masks.parent !== maskMount) {
        accObjects.masks.parent.remove(accObjects.masks);
        disposeWearableBranch(accObjects.masks);
        accObjects.masks = null;
      }

      await Promise.all([
        setAccessorySlot('hats', headMount, hatOpt, hatOpt.model, seq),
        setAccessorySlot('glasses', headMount, glsOpt, glsOpt.model, seq),
        setAccessorySlot('masks', maskMount, maskOpt, maskOpt.model, seq),
        setAccessorySlot('bags', torsoMount, bagOpt, bagOpt.model, seq),
        setAccessorySlot('watches', wristLMount, watchOpt, watchOpt.model, seq),
        setAccessorySlot('shoesL', footLMount, shoeOpt.kind === 'glb' ? shoeOpt : null, shoeOpt.shoeLeftModel ?? shoeOpt.model, seq),
        setAccessorySlot('shoesR', footRMount, shoeOpt.kind === 'glb' ? shoeOpt : null, shoeOpt.shoeRightModel ?? shoeOpt.model, seq),
      ]);
      if (disposed || seq !== syncSeq) return;
      refitAccessories();
    } finally {
      if (!disposed && seq === syncSeq) {
        onBusyChange?.(false);
      }
    }
  };

  // Apply natural procedural poses (including realistic SIT DOWN matching IMG_6483!)
  const applyProceduralPose = (poseName: string, elapsed: number) => {
    // Start from rest rotations
    for (const [cj, b] of Object.entries(canonBones)) {
      b.quaternion.copy(canonRestLocal[cj]);
    }
    const breath = Math.sin(elapsed * 2.0);
    const sway = Math.sin(elapsed * 0.9);
    const set = (cj: string, rx: number, ry: number, rz: number) => {
      const b = canonBones[cj];
      if (!b) return;
      writeCanonicalBoneDelta(b, canonRestLocal[cj], canonRestWorld[cj], qFromEulerXYZ(rx, ry, rz));
    };

    // Reset root height cleanly
    root.position.y = 0;
    root.position.z = 0;

    if (poseName === 'sit' || poseName === 'sit_relax' || poseName === 'sit_lean') {
      // Lower pelvis onto ~0.41m studio stool seat; level thighs forward, vertical shins, feet flat at y=0
      const lean = poseName === 'sit_lean' ? 0.22 : poseName === 'sit_relax' ? -0.12 : 0.04;
      root.position.y = -0.395;
      root.position.z = 0.03;
      set('hips', -0.02 + lean * 0.3, 0, 0);
      set('spine', lean * 0.4 + breath * 0.015, sway * 0.02, 0);
      set('chest', lean * 0.35 + breath * 0.02, 0, 0);
      set('neck', -lean * 0.3, Math.sin(elapsed * 0.65) * 0.08, 0);
      set('head', -lean * 0.2 + Math.sin(elapsed * 0.8) * 0.03, Math.sin(elapsed * 0.5) * 0.14, 0);

      // Thighs level/slightly sloped forward, calves straight down, feet flat on floor
      const spread = poseName === 'sit_relax' ? 0.14 : 0.08;
      set('leftUpperLeg', -1.44, -spread, 0.04);
      set('leftLowerLeg', 1.44, 0, 0);
      set('leftFoot', 0.02, 0, 0);
      set('rightUpperLeg', -1.44, spread, -0.04);
      set('rightLowerLeg', 1.44, 0, 0);
      set('rightFoot', 0.02, 0, 0);

      // Hands resting naturally on thighs / knees
      if (poseName === 'sit_lean') {
        set('leftUpperArm', -0.45, 0, 0.38);
        set('leftLowerArm', -0.95, 0.12, 0);
        set('rightUpperArm', -0.45, 0, -0.38);
        set('rightLowerArm', -0.95, -0.12, 0);
      } else {
        set('leftUpperArm', -0.26, 0, 0.44);
        set('leftLowerArm', -0.82, 0.15, 0);
        set('rightUpperArm', -0.26, 0, -0.44);
        set('rightLowerArm', -0.82, -0.15, 0);
      }
      // Dynamically plant the soles flat at y = 0 for any gender / height build
      root.updateMatrixWorld(true);
      const bL = canonBones.leftToes;
      const bR = canonBones.rightToes;
      if (bL || bR) {
        let minY = Infinity;
        if (bL) minY = Math.min(minY, bL.getWorldPosition(_localVert).y);
        if (bR) minY = Math.min(minY, bR.getWorldPosition(_localVert).y);
        if (Number.isFinite(minY)) {
          root.position.y += 0.008 - minY;
        }
      }
      return;
    }

    // Subtle relaxed legs for standing poses
    set('leftUpperLeg', -0.03, -0.04, 0.02);
    set('leftLowerLeg', 0.04, 0, 0);
    set('rightUpperLeg', 0.02, 0.06, -0.02);
    set('rightLowerLeg', 0.03, 0, 0);
    set('spine', breath * 0.015, sway * 0.025, sway * 0.01);
    set('chest', breath * 0.02, sway * 0.02, 0);
    set('head', Math.sin(elapsed * 0.7) * 0.025, Math.sin(elapsed * 0.5) * 0.1, 0);

    if (poseName === 'wave') {
      const w = Math.sin(elapsed * 6.5) * 0.32;
      set('leftUpperArm', 0.05, 0, 0.52);
      set('leftLowerArm', -0.22, 0, 0);
      set('rightUpperArm', -0.25, 0, -1.85);
      set('rightLowerArm', -0.15, 0, -1.15 + w);
      set('rightHand', 0, 0, w * 0.5);
    } else if (poseName === 'cheer') {
      const bounce = Math.sin(elapsed * 5.2) * 0.12;
      root.position.y = Math.max(0, Math.sin(elapsed * 5.2) * 0.035);
      set('spine', -0.08 + bounce * 0.25, 0, 0);
      set('leftUpperArm', -0.2, 0, 2.0 + bounce);
      set('leftLowerArm', -0.2, 0, 0.2);
      set('rightUpperArm', -0.2, 0, -2.0 - bounce);
      set('rightLowerArm', -0.2, 0, -0.2);
    } else if (poseName === 'arms_crossed') {
      set('leftUpperArm', -0.68, 0.32, 0.28);
      set('leftLowerArm', -1.55, 0.48, 0);
      set('rightUpperArm', -0.74, -0.32, -0.28);
      set('rightLowerArm', -1.48, -0.45, 0);
    } else if (poseName === 'hands_on_hips') {
      set('leftUpperArm', 0.08, -0.15, 0.85);
      set('leftLowerArm', -1.25, 0.35, 0.18);
      set('rightUpperArm', 0.08, 0.15, -0.85);
      set('rightLowerArm', -1.25, -0.35, -0.18);
    } else if (poseName === 'think') {
      set('leftUpperArm', -0.3, 0.2, 0.4);
      set('leftLowerArm', -1.25, 0.35, 0);
      set('rightUpperArm', -1.05, -0.18, -0.25);
      set('rightLowerArm', -1.95, 0.12, 0);
      set('head', 0.18, -0.15, 0.08);
    } else if (poseName === 'salute') {
      set('leftUpperArm', 0.02, 0, 0.55);
      set('rightUpperArm', -0.95, -0.35, -0.78);
      set('rightLowerArm', -1.92, -0.28, -0.2);
      set('head', -0.02, 0.08, 0);
    } else if (poseName === 'phone_call') {
      set('leftUpperArm', 0.06, 0, 0.52);
      set('leftLowerArm', -0.24, 0, 0);
      set('rightUpperArm', -1.12, -0.15, -0.58);
      set('rightLowerArm', -2.08, 0.12, -0.18);
      set('head', 0.05, -0.06, -0.14);
    } else if (poseName === 'phone_text') {
      set('leftUpperArm', -0.78, 0.22, 0.26);
      set('leftLowerArm', -1.35, 0.35, 0);
      set('rightUpperArm', -0.82, -0.22, -0.26);
      set('rightLowerArm', -1.35, -0.35, 0);
      set('head', 0.36, 0, 0);
    } else {
      // Relaxed standing default arms hanging straight down cleanly beside hips (CC frame: -Z drops left, +Z drops right)
      set('leftUpperArm', 0.02, 0, -0.32);
      set('leftLowerArm', -0.10, 0, 0);
      set('rightUpperArm', 0.02, 0, 0.32);
      set('rightLowerArm', -0.10, 0, 0);
      applyFingerGrip('left', 0.16);
      applyFingerGrip('right', 0.16);
    }
  };

  // Sample real kblood/CharacterCreator animation clip JSON
  const applyCcClipFrame = (
    clip: ModularAnimationClipData,
    timeSec: number,
    opts?: { softenWalkFeet?: boolean },
  ) => {
    const dur = Math.max(0.05, clip.duration || 1);
    const localT = clip.loop ? ((timeSec % dur) + dur) % dur : Math.min(dur, timeSec);
    const fFloat = (localT / dur) * Math.max(1, clip.frames - 1);
    const i0 = Math.floor(fFloat);
    const i1 = Math.min(clip.frames - 1, i0 + 1);
    const frac = fFloat - i0;

    if (clip.root && clip.root[i0] && clip.root[i1]) {
      const r0 = clip.root[i0];
      const r1 = clip.root[i1];
      root.position.y = r0[1] + (r1[1] - r0[1]) * frac;
      root.position.z = 0; // keep centered in dressing room
    } else {
      root.position.y = 0;
      root.position.z = 0;
    }

    const softenFeet = Boolean(opts?.softenWalkFeet);
    for (const [cj, samples] of Object.entries(clip.joints)) {
      const b = canonBones[cj];
      if (!b || !samples || !samples[i0]) continue;
      const s0 = samples[i0];
      const s1 = samples[i1] ?? s0;
      _qC.set(s0[0], s0[1], s0[2], s0[3]);
      if (frac > 0.001 && s1 !== s0) {
        _qA.set(s1[0], s1[1], s1[2], s1[3]);
        _qC.slerp(_qA, frac);
      }
      if (softenFeet) {
        // Keep shoes flat & natural during walk/run instead of crumpling toes -48 deg or snapping ankles -40 deg
        if (cj === 'leftToes' || cj === 'rightToes') {
          _qC.x = THREE.MathUtils.clamp(_qC.x * 0.25, -0.075, 0.02);
          _qC.y *= 0.25;
          _qC.z *= 0.25;
          _qC.normalize();
        } else if (cj === 'leftFoot' || cj === 'rightFoot') {
          _qC.x = THREE.MathUtils.clamp(_qC.x * 0.65, -0.14, 0.13);
          _qC.y *= 0.45;
          _qC.z *= 0.45;
          _qC.normalize();
        }
      }
      writeCanonicalBoneDelta(b, canonRestLocal[cj], canonRestWorld[cj], _qC);
    }
  };

  const updateBlink = (elapsed: number) => {
    if (elapsed >= nextBlinkAt) {
      blinkElapsed = 0;
      nextBlinkAt = elapsed + 2.4 + Math.random() * 2.8;
    }
    let w = 0;
    if (blinkElapsed >= 0) {
      const d = 0.16;
      if (blinkElapsed < d * 0.45) w = blinkElapsed / (d * 0.45);
      else if (blinkElapsed < d) w = 1 - (blinkElapsed - d * 0.45) / (d * 0.55);
      else blinkElapsed = -1;
    }
    for (const m of baseMeshes) {
      const dict = m.morphTargetDictionary;
      const inf = m.morphTargetInfluences;
      if (!dict || !inf) continue;
      if (dict.blink_left !== undefined) inf[dict.blink_left] = w;
      if (dict.blink_right !== undefined) inf[dict.blink_right] = w;
    }
  };

  // Reusable scratch vectors/quats for zero-GC real-time arm IK & driving/walk poses
  const _ikRootInv = new THREE.Matrix4();
  const _ikS = new THREE.Vector3();
  const _ikE = new THREE.Vector3();
  const _ikW = new THREE.Vector3();
  const _ikT = new THREE.Vector3();
  const _ikDir = new THREE.Vector3();
  const _ikCurDir = new THREE.Vector3();
  const _ikDesDir = new THREE.Vector3();
  const _ikBendDir = new THREE.Vector3();
  const _ikParentWQ = new THREE.Quaternion();
  const _ikBoneWQ = new THREE.Quaternion();
  const _ikRot = new THREE.Quaternion();
  const _ikTargetW = new THREE.Vector3();
  const _ikPole = new THREE.Vector3();
  const _ikElbowPos = new THREE.Vector3();
  const _footPosL = new THREE.Vector3();
  const _footPosR = new THREE.Vector3();

  let externalPoseActive = false;
  let lastHipsHeightM = 0.92;

  const measureHipsHeight = () => {
    const pelvis = canonBones.hips;
    if (!pelvis) return 0.92;
    root.updateMatrixWorld(true);
    pelvis.getWorldPosition(_ikS);
    _ikRootInv.copy(root.matrixWorld).invert();
    _ikS.applyMatrix4(_ikRootInv);
    if (Number.isFinite(_ikS.y) && _ikS.y > 0.45 && _ikS.y < 1.35) {
      lastHipsHeightM = _ikS.y;
    }
    return lastHipsHeightM;
  };

  // Rotate a bone in world space so its vector to `childBone` aims along `desiredWorldDir`
  const aimBoneSegment = (
    bone: THREE.Object3D,
    childBone: THREE.Object3D,
    desiredWorldDir: THREE.Vector3,
    blend = 1,
  ) => {
    bone.updateWorldMatrix(true, false);
    childBone.updateWorldMatrix(true, false);
    bone.getWorldPosition(_ikS);
    childBone.getWorldPosition(_ikE);
    _ikCurDir.subVectors(_ikE, _ikS);
    if (_ikCurDir.lengthSq() < 1e-8) return;
    _ikCurDir.normalize();
    _ikDesDir.copy(desiredWorldDir).normalize();
    _ikRot.setFromUnitVectors(_ikCurDir, _ikDesDir);
    bone.getWorldQuaternion(_ikBoneWQ);
    _ikBoneWQ.premultiply(_ikRot).normalize();
    if (bone.parent) {
      bone.parent.getWorldQuaternion(_ikParentWQ);
      _ikParentWQ.invert().multiply(_ikBoneWQ).normalize();
      if (blend < 1) bone.quaternion.slerp(_ikParentWQ, blend);
      else bone.quaternion.copy(_ikParentWQ);
    } else {
      if (blend < 1) bone.quaternion.slerp(_ikBoneWQ, blend);
      else bone.quaternion.copy(_ikBoneWQ);
    }
    bone.updateMatrixWorld(true);
  };

  // Analytic 2-bone limb IK locking wrist (`hand`) onto a root-local target point
  const solveTwoBoneArmIK = (
    side: 'left' | 'right',
    targetRootLocal: THREE.Vector3,
    poleRootLocal: THREE.Vector3,
  ) => {
    const upper = canonBones[side === 'left' ? 'leftUpperArm' : 'rightUpperArm'];
    const lower = canonBones[side === 'left' ? 'leftLowerArm' : 'rightLowerArm'];
    const hand = canonBones[side === 'left' ? 'leftHand' : 'rightHand'];
    if (!upper || !lower || !hand) return;

    root.updateMatrixWorld(true);
    upper.getWorldPosition(_ikS);
    lower.getWorldPosition(_ikE);
    hand.getWorldPosition(_ikW);

    const len1 = Math.max(0.16, _ikS.distanceTo(_ikE));
    const len2 = Math.max(0.16, _ikE.distanceTo(_ikW));

    _ikTargetW.copy(targetRootLocal).applyMatrix4(root.matrixWorld);
    _ikDir.subVectors(_ikTargetW, _ikS);
    const maxReach = (len1 + len2) * 0.985;
    const minReach = Math.max(0.08, Math.abs(len1 - len2) + 0.02);
    const dist = THREE.MathUtils.clamp(_ikDir.length(), minReach, maxReach);
    if (_ikDir.lengthSq() < 1e-8) return;
    _ikDir.normalize();

    // Law of cosines for shoulder angle toward elbow bend plane
    const cosA = THREE.MathUtils.clamp(
      (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist),
      -1,
      1,
    );
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

    // Orthogonalize elbow pole hint in world space
    _ikPole.copy(poleRootLocal).applyMatrix4(root.matrixWorld).sub(_ikS);
    _ikBendDir.copy(_ikPole).addScaledVector(_ikDir, -_ikPole.dot(_ikDir));
    if (_ikBendDir.lengthSq() < 1e-6) {
      _ikBendDir.set(side === 'left' ? 1 : -1, -0.7, -0.3);
      _ikBendDir.addScaledVector(_ikDir, -_ikBendDir.dot(_ikDir));
    }
    _ikBendDir.normalize();

    // Desired elbow world position -> aim upperarm at elbow, then lowerarm at target!
    _ikElbowPos
      .copy(_ikS)
      .addScaledVector(_ikDir, cosA * len1)
      .addScaledVector(_ikBendDir, sinA * len1);

    _ikT.subVectors(_ikElbowPos, _ikS);
    aimBoneSegment(upper, lower, _ikT, 1);

    lower.getWorldPosition(_ikE);
    _ikT.subVectors(_ikTargetW, _ikE);
    aimBoneSegment(lower, hand, _ikT, 1);
  };

  const resetCanonBonesToRest = () => {
    for (const [cj, b] of Object.entries(canonBones)) {
      b.quaternion.copy(canonRestLocal[cj]);
    }
  };

  const setCanonDelta = (cj: string, rx: number, ry: number, rz: number) => {
    const b = canonBones[cj];
    if (!b) return;
    writeCanonicalBoneDelta(b, canonRestLocal[cj], canonRestWorld[cj], qFromEulerXYZ(rx, ry, rz));
  };

  const applySeatedDrivePose = (opts: ModularSeatedDriveOptions) => {
    externalPoseActive = true;
    resetCanonBonesToRest();
    root.position.set(0, 0, 0);

    const steer = THREE.MathUtils.clamp(opts.steerRad, -0.75, 0.75);
    const breath = Math.sin(opts.elapsed * 1.9) * 0.012;
    const tPitch = THREE.MathUtils.clamp(opts.torsoPitch ?? 0, -0.14, 0.14);
    const tRoll = THREE.MathUtils.clamp(opts.torsoRoll ?? 0, -0.16, 0.16);
    const hPitch = THREE.MathUtils.clamp(opts.headPitch ?? 0, -0.16, 0.16);
    const hRoll = THREE.MathUtils.clamp(opts.headRoll ?? 0, -0.18, 0.18);
    const throttle = THREE.MathUtils.clamp(opts.throttle ?? 0, 0, 1);
    const braking = Boolean(opts.isBraking);

    // Subtle seated posture tucked cleanly inside the bucket seat (zero head/back clipping)
    setCanonDelta('hips', -0.06, 0, 0);
    setCanonDelta('spine', -0.08 + tPitch * 0.45 + breath, -steer * 0.06, tRoll * 0.45);
    setCanonDelta('chest', -0.04 + tPitch * 0.35 + breath * 0.8, -steer * 0.08, tRoll * 0.35);
    setCanonDelta('neck', 0.06 + hPitch * 0.35, -steer * 0.14 + (opts.isReversing ? (opts.isRhd ? -0.45 : 0.45) : 0), hRoll * 0.35);
    setCanonDelta('head', 0.04 + hPitch * 0.45, -steer * 0.18 + (opts.isReversing ? (opts.isRhd ? -0.35 : 0.35) : 0), hRoll * 0.45);

    // Legs bent inside footwell: thighs forward, calves down to pedals (never piercing floor!)
    setCanonDelta('leftUpperLeg', -1.42, -0.10, 0.04);
    setCanonDelta('leftLowerLeg', 1.24, 0, 0);
    setCanonDelta('leftFoot', 0.18, 0, 0);

    // Right foot moves naturally between gas & brake pedals
    const rPedalFlex = braking ? -0.22 : throttle * 0.24;
    setCanonDelta('rightUpperLeg', -1.40, braking ? 0.06 : 0.12, -0.04);
    setCanonDelta('rightLowerLeg', braking ? 1.16 : 1.10, 0, 0);
    setCanonDelta('rightFoot', 0.16 + rPedalFlex, 0, 0);

    // Pre-pose arms forward in front of chest before exact IK locks hands onto steering rim
    setCanonDelta('leftUpperArm', -0.78, 0.18, 0.32);
    setCanonDelta('leftLowerArm', -0.72, 0.12, 0);
    setCanonDelta('rightUpperArm', -0.78, -0.18, -0.32);
    setCanonDelta('rightLowerArm', -0.72, -0.12, 0);

    root.updateMatrixWorld(true);

    // Lock hands tightly onto the steering wheel rim via 2-bone IK!
    const hipsY = measureHipsHeight();
    const fallbackWheelZ = 0.44;
    const fallbackWheelY = hipsY + 0.32;
    const wheelSpin = steer * 1.45;
    const r = 0.165;
    const defaultL = new THREE.Vector3(
      Math.cos(Math.PI - 0.32 - wheelSpin) * r,
      fallbackWheelY + Math.sin(Math.PI - 0.32 - wheelSpin) * r,
      fallbackWheelZ,
    );
    const defaultR = new THREE.Vector3(
      Math.cos(0.32 - wheelSpin) * r,
      fallbackWheelY + Math.sin(0.32 - wheelSpin) * r,
      fallbackWheelZ,
    );
    const targetL = opts.gripLeftLocal ?? defaultL;
    const targetR = opts.gripRightLocal ?? defaultR;

    // Hand bone is the WRIST joint — NOT the palm! Pull wrist IK target ~0.072m back toward
    // the driver's shoulder so the PALM & curled fingers pinch cleanly around the OUTER rim
    // instead of plunging inside the steering wheel!
    const _rimBackL = new THREE.Vector3();
    const _rimBackR = new THREE.Vector3();
    const _wristL = new THREE.Vector3();
    const _wristR = new THREE.Vector3();
    const shL = canonBones.leftUpperArm;
    const shR = canonBones.rightUpperArm;
    _ikRootInv.copy(root.matrixWorld).invert();
    if (shL) {
      shL.getWorldPosition(_ikS).applyMatrix4(_ikRootInv);
      _rimBackL.subVectors(_ikS, targetL);
      if (_rimBackL.lengthSq() > 1e-6) {
        _rimBackL.normalize();
        _wristL.copy(targetL).addScaledVector(_rimBackL, 0.072);
      } else {
        _wristL.copy(targetL);
      }
    } else {
      _wristL.copy(targetL);
    }
    if (shR) {
      shR.getWorldPosition(_ikS).applyMatrix4(_ikRootInv);
      _rimBackR.subVectors(_ikS, targetR);
      if (_rimBackR.lengthSq() > 1e-6) {
        _rimBackR.normalize();
        _wristR.copy(targetR).addScaledVector(_rimBackR, 0.072);
      } else {
        _wristR.copy(targetR);
      }
    } else {
      _wristR.copy(targetR);
    }

    // Elbows point slightly outward & downward (never inward through chest or upward through roof)
    solveTwoBoneArmIK('left', _wristL, new THREE.Vector3(0.46, hipsY + 0.08, 0.16));
    solveTwoBoneArmIK('right', _wristR, new THREE.Vector3(-0.46, hipsY + 0.08, 0.16));
    // Firm thumb+finger pinch around steering rim
    applyFingerGrip('left', 0.88);
    applyFingerGrip('right', 0.88);
    root.updateMatrixWorld(true);
  };

  const applySeatedPassengerPose = (elapsed: number) => {
    externalPoseActive = true;
    resetCanonBonesToRest();
    root.position.set(0, 0, 0);
    const breath = Math.sin(elapsed * 1.8) * 0.015;
    setCanonDelta('hips', -0.04, 0, 0);
    setCanonDelta('spine', -0.08 + breath, 0, 0);
    setCanonDelta('chest', -0.05 + breath, 0, 0);
    setCanonDelta('head', 0.04, Math.sin(elapsed * 0.45) * 0.12, 0);
    setCanonDelta('leftUpperLeg', -1.42, -0.08, 0.04);
    setCanonDelta('leftLowerLeg', 1.32, 0, 0);
    setCanonDelta('leftFoot', 0.12, 0, 0);
    setCanonDelta('rightUpperLeg', -1.42, 0.08, -0.04);
    setCanonDelta('rightLowerLeg', 1.32, 0, 0);
    setCanonDelta('rightFoot', 0.12, 0, 0);
    setCanonDelta('leftUpperArm', -0.34, 0.12, 0.36);
    setCanonDelta('leftLowerArm', -0.85, 0.18, 0);
    setCanonDelta('rightUpperArm', -0.34, -0.12, -0.36);
    setCanonDelta('rightLowerArm', -0.85, -0.18, 0);
    root.updateMatrixWorld(true);
  };

  const _doorHandleLocal = new THREE.Vector3();
  const _doorPoleLocal = new THREE.Vector3();
  let prevWalkHalfCycle = 0;
  let walkPhaseSec = 0;
  let lastLocoElapsed = -1;

  const _doorWristTarget = new THREE.Vector3();
  const _doorToShoulder = new THREE.Vector3();

  const applyLocomotionPose = (
    mode: 'idle' | 'walk' | 'run' | 'door_pull',
    speed01: number,
    elapsed: number,
    doorSide: 'left' | 'right' = 'left',
    pullProgress = 0.5,
    doorHandleWorld?: THREE.Vector3 | null,
    doorPhase: 'reach_open' | 'step_in' | 'step_out' | 'close' = 'reach_open',
  ): { stepStrike: boolean } => {
    externalPoseActive = true;
    resetCanonBonesToRest();
    resetFingersToRest();
    root.position.set(0, 0, 0);
    const breath = Math.sin(elapsed * 2.0);
    let stepStrike = false;

    const groundSoles = () => {
      root.updateMatrixWorld(true);
      _ikRootInv.copy(root.matrixWorld).invert();
      let minAnkleY = Infinity;
      const bLF = canonBones.leftFoot;
      const bRF = canonBones.rightFoot;
      if (bLF) {
        bLF.getWorldPosition(_footPosL).applyMatrix4(_ikRootInv);
        if (_footPosL.y < minAnkleY) minAnkleY = _footPosL.y;
      }
      if (bRF) {
        bRF.getWorldPosition(_footPosR).applyMatrix4(_ikRootInv);
        if (_footPosR.y < minAnkleY) minAnkleY = _footPosR.y;
      }
      if (Number.isFinite(minAnkleY)) {
        // Anchor steady height from ankles (ignoring bent toes) so shoes stay firmly planted on the road
        const soleBelowAnkle = 0.072;
        root.position.y += soleBelowAnkle - minAnkleY;
      }
      root.updateMatrixWorld(true);
    };

    if (mode === 'door_pull') {
      const p = THREE.MathUtils.clamp(pullProgress, 0, 1);
      const sideSign = doorSide === 'left' ? 1 : -1;
      // Start from real natural standing mocap posture so legs/feet/off-arm look 100% human
      if (locoClips.idle) {
        applyCcClipFrame(locoClips.idle, elapsed * 0.4);
      } else {
        setCanonDelta('leftUpperArm', 0.02, 0, -0.32);
        setCanonDelta('rightUpperArm', 0.02, 0, 0.32);
      }

      if (doorPhase === 'step_in' || doorPhase === 'step_out') {
        // Unrushed single-leg step: lift leading leg cleanly toward doorway/ground while shifting weight
        const stepWave = Math.sin(p * Math.PI);
        const leadIsRight = doorPhase === 'step_in' ? doorSide === 'left' : doorSide === 'right';
        const crouch = doorPhase === 'step_in' ? p * 0.42 : (1 - p) * 0.36;
        setCanonDelta('hips', 0.08 * crouch, -0.18 * sideSign * stepWave, 0);
        setCanonDelta('spine', 0.14 * crouch + 0.06 * stepWave, -0.16 * sideSign * stepWave, 0);
        setCanonDelta('chest', 0.08 * crouch, -0.10 * sideSign * stepWave, 0);
        setCanonDelta('head', 0.08 * stepWave, -0.12 * sideSign * stepWave, 0);

        if (leadIsRight) {
          setCanonDelta('rightUpperLeg', -0.92 * stepWave - 0.55 * crouch, 0.06, -0.02);
          setCanonDelta('rightLowerLeg', 1.12 * stepWave + 0.65 * crouch, 0, 0);
          setCanonDelta('rightFoot', -0.18 * stepWave, 0, 0);
          setCanonDelta('leftUpperLeg', 0.08 * stepWave - 0.25 * crouch, -0.02, 0);
          setCanonDelta('leftLowerLeg', 0.10 * stepWave + 0.35 * crouch, 0, 0);
        } else {
          setCanonDelta('leftUpperLeg', -0.92 * stepWave - 0.55 * crouch, -0.06, 0.02);
          setCanonDelta('leftLowerLeg', 1.12 * stepWave + 0.65 * crouch, 0, 0);
          setCanonDelta('leftFoot', -0.18 * stepWave, 0, 0);
          setCanonDelta('rightUpperLeg', 0.08 * stepWave - 0.25 * crouch, 0.02, 0);
          setCanonDelta('rightLowerLeg', 0.10 * stepWave + 0.35 * crouch, 0, 0);
        }
        // Track handle gently with near hand during entry/exit
        root.updateMatrixWorld(true);
        if (doorHandleWorld) {
          _ikRootInv.copy(root.matrixWorld).invert();
          _doorHandleLocal.copy(doorHandleWorld).applyMatrix4(_ikRootInv);
          const hipsY = measureHipsHeight();
          // Clamp strictly in front of chest so the arm never twists backward behind the back/hip
          _doorHandleLocal.x = clamp(_doorHandleLocal.x, -0.44, 0.44);
          _doorHandleLocal.y = clamp(_doorHandleLocal.y, hipsY - 0.04, hipsY + 0.50);
          _doorHandleLocal.z = clamp(_doorHandleLocal.z, 0.24, 0.62);
          _doorPoleLocal.set(sideSign * 0.42, hipsY - 0.10, 0.08);
          const sh = doorSide === 'left' ? canonBones.leftUpperArm : canonBones.rightUpperArm;
          if (sh) {
            sh.getWorldPosition(_ikS).applyMatrix4(_ikRootInv);
            _doorToShoulder.subVectors(_ikS, _doorHandleLocal);
            if (_doorToShoulder.lengthSq() > 1e-6) {
              _doorToShoulder.normalize();
              _doorWristTarget.copy(_doorHandleLocal).addScaledVector(_doorToShoulder, 0.068);
            } else {
              _doorWristTarget.copy(_doorHandleLocal);
            }
          } else {
            _doorWristTarget.copy(_doorHandleLocal);
          }
          solveTwoBoneArmIK(doorSide, _doorWristTarget, _doorPoleLocal);
          applyFingerGrip(doorSide, clamp(0.45 + 0.42 * stepWave, 0.35, 0.92));
        }
        groundSoles();
        return { stepStrike: false };
      }

      // reach_open / close: calm stance outside doorway, holding & pinching the exterior handle cleanly
      const holdWeight =
        doorPhase === 'close'
          ? Math.sin(Math.min(1, p * 1.1) * Math.PI * 0.85)
          : clamp(p * 2.2, 0, 1);
      const lean = doorPhase === 'close' ? 0.14 * holdWeight : -0.06 * holdWeight;
      setCanonDelta('spine', lean + breath * 0.01, -0.20 * sideSign * holdWeight, 0);
      setCanonDelta('chest', lean * 0.6, -0.14 * sideSign * holdWeight, 0);
      setCanonDelta('head', 0.06 * holdWeight, -0.16 * sideSign * holdWeight, 0);

      root.updateMatrixWorld(true);
      if (doorHandleWorld) {
        _ikRootInv.copy(root.matrixWorld).invert();
        _doorHandleLocal.copy(doorHandleWorld).applyMatrix4(_ikRootInv);
        const hipsY = measureHipsHeight();
        // Clamp strictly in front of chest so hand grips handle pin naturally without elbow flip
        _doorHandleLocal.x = clamp(_doorHandleLocal.x, -0.44, 0.44);
        _doorHandleLocal.y = clamp(_doorHandleLocal.y, hipsY - 0.04, hipsY + 0.52);
        _doorHandleLocal.z = clamp(_doorHandleLocal.z, 0.24, 0.62);
        // Pull wrist back ~0.072m toward shoulder so PALM & curled fingers grip the handle pin cleanly!
        const sh = doorSide === 'left' ? canonBones.leftUpperArm : canonBones.rightUpperArm;
        if (sh) {
          sh.getWorldPosition(_ikS).applyMatrix4(_ikRootInv);
          _doorToShoulder.subVectors(_ikS, _doorHandleLocal);
          if (_doorToShoulder.lengthSq() > 1e-6) {
            _doorToShoulder.normalize();
            _doorWristTarget.copy(_doorHandleLocal).addScaledVector(_doorToShoulder, 0.072);
          } else {
            _doorWristTarget.copy(_doorHandleLocal);
          }
        } else {
          _doorWristTarget.copy(_doorHandleLocal);
        }
        _doorPoleLocal.set(sideSign * 0.42, hipsY - 0.10, 0.08);
        solveTwoBoneArmIK(doorSide, _doorWristTarget, _doorPoleLocal);
        const gripStrength = clamp(0.32 + holdWeight * 0.64, 0.25, 0.96);
        applyFingerGrip(doorSide, gripStrength);
      } else {
        const gripArm = doorSide === 'left' ? 'leftUpperArm' : 'rightUpperArm';
        const gripFore = doorSide === 'left' ? 'leftLowerArm' : 'rightLowerArm';
        setCanonDelta(gripArm, -0.82 * holdWeight, -0.18 * sideSign * holdWeight, 0.22 * sideSign);
        setCanonDelta(gripFore, -0.45 * holdWeight - 0.22, 0, 0);
        applyFingerGrip(doorSide, clamp(holdWeight * 0.92, 0.2, 0.94));
      }

      groundSoles();
      return { stepStrike: false };
    }

    if (mode === 'idle' || speed01 < 0.04) {
      prevWalkHalfCycle = 0;
      if (locoClips.idle) {
        // Real kblood/CharacterCreator mocap idle: straight front-facing legs, natural hanging arms!
        applyCcClipFrame(locoClips.idle, elapsed);
        groundSoles();
        return { stepStrike: false };
      }
      // Safe fallback matching rig's own standing poses while idle.json loads
      setCanonDelta('spine', breath * 0.012, Math.sin(elapsed * 0.55) * 0.015, 0);
      setCanonDelta('chest', breath * 0.015, 0, 0);
      setCanonDelta('head', Math.sin(elapsed * 0.5) * 0.02, Math.sin(elapsed * 0.35) * 0.06, 0);
      setCanonDelta('leftUpperArm', 0.02, 0, -0.32);
      setCanonDelta('leftLowerArm', -0.10, 0, 0);
      setCanonDelta('rightUpperArm', 0.02, 0, 0.32);
      setCanonDelta('rightLowerArm', -0.10, 0, 0);
      groundSoles();
      return { stepStrike: false };
    }

    const isRun = mode === 'run';
    const amp = THREE.MathUtils.clamp(speed01, 0.30, 1.0);
    const clip = isRun ? locoClips.run : locoClips.walk;
    if (clip) {
      // Real kblood/CharacterCreator motion-captured human walk/run cycle with flat, natural shoe soles!
      // Integrate monotonic stride phase so changing joystick speed never makes the legs jump/teleport.
      const speedMul = isRun ? 0.88 + amp * 0.36 : 0.76 + amp * 0.44;
      const frameDt =
        lastLocoElapsed < 0 ? 0.016 : Math.min(0.05, Math.max(0, elapsed - lastLocoElapsed));
      lastLocoElapsed = elapsed;
      walkPhaseSec += frameDt * speedMul;
      const dur = Math.max(0.15, clip.duration || 1);
      const halfStep = Math.floor((walkPhaseSec / dur) * 2);
      if (halfStep !== prevWalkHalfCycle) {
        prevWalkHalfCycle = halfStep;
        stepStrike = true;
      }
      applyCcClipFrame(clip, walkPhaseSec, { softenWalkFeet: true });
      // Lock stance sole cleanly to ground so feet never sink or float
      groundSoles();
      return { stepStrike };
    }

    // Minimal clean fallback only during the first ~100ms while walk.json/run.json download
    const freq = isRun ? 9.5 : 5.6;
    const phase = elapsed * freq;
    const halfCycle = Math.floor(phase / Math.PI);
    if (halfCycle !== prevWalkHalfCycle) {
      prevWalkHalfCycle = halfCycle;
      stepStrike = true;
    }
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const legSwing = (isRun ? 0.58 : 0.32) * amp;
    const kneeMax = (isRun ? 0.88 : 0.44) * amp;
    const lThigh = -s * legSwing;
    const rThigh = s * legSwing;
    setCanonDelta('leftUpperLeg', lThigh, 0, 0);
    setCanonDelta('leftLowerLeg', Math.max(0, c) * kneeMax, 0, 0);
    setCanonDelta('rightUpperLeg', rThigh, 0, 0);
    setCanonDelta('rightLowerLeg', Math.max(0, -c) * kneeMax, 0, 0);
    setCanonDelta('leftUpperArm', rThigh * 0.72, 0, -0.32);
    setCanonDelta('leftLowerArm', isRun ? -1.0 : -0.12, 0, 0);
    setCanonDelta('rightUpperArm', lThigh * 0.72, 0, 0.32);
    setCanonDelta('rightLowerArm', isRun ? -1.0 : -0.12, 0, 0);
    groundSoles();
    return { stepStrike };
  };

  // Start initial build
  void syncConfig(initialConfig);

  return {
    root,
    bodyMesh: body,
    getHipsHeightM: () => lastHipsHeightM,
    isSeatVisible: () => {
      const anim = MODULAR_ANIMS.find((a) => a.id === currentConfig.animId);
      return Boolean(anim?.seatVisible);
    },
    updateConfig: (cfg: ModularCharacterConfig) => {
      void syncConfig(cfg);
    },
    setSeatedDrivePose: applySeatedDrivePose,
    setSeatedPassengerPose: applySeatedPassengerPose,
    setLocomotionPose: applyLocomotionPose,
    clearExternalPose: () => {
      externalPoseActive = false;
    },
    update: (elapsed: number, dt: number) => {
      activeAnimTime += dt;
      if (blinkElapsed >= 0) blinkElapsed += dt;
      updateBlink(elapsed);

      if (externalPoseActive) {
        root.updateMatrixWorld(true);
        return;
      }

      const anim = MODULAR_ANIMS.find((a) => a.id === currentConfig.animId) ?? MODULAR_ANIMS[0];
      if (anim.kind === 'cc' && activeClipData) {
        const isLoco = anim.clipName === 'walk' || anim.clipName === 'run';
        applyCcClipFrame(activeClipData, activeAnimTime, isLoco ? { softenWalkFeet: true } : undefined);
      } else {
        applyProceduralPose(anim.clipName, elapsed);
      }
      root.updateMatrixWorld(true);
    },
    dispose: () => {
      disposed = true;
      syncSeq++;
      garmentCache.forEach((rec) => {
        rec.meshes.forEach((m) => {
          m.removeFromParent();
          m.geometry.dispose();
        });
        rec.materials.forEach((mat) => mat.dispose());
      });
      garmentCache.clear();
      hairCache.forEach((list) => {
        list.forEach((m) => {
          m.removeFromParent();
          m.geometry.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => mat.dispose());
        });
      });
      hairCache.clear();
      (Object.keys(accObjects) as Array<keyof typeof accObjects>).forEach((slot) => {
        const obj = accObjects[slot];
        if (obj) {
          obj.removeFromParent();
          disposeWearableBranch(obj);
          accObjects[slot] = null;
        }
      });
      baseMeshes.forEach((m) => {
        m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => mat.dispose());
      });
      void activeWornCcIds;
    },
  };
}
