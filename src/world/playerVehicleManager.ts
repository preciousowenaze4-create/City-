import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { GarageVehicleSpec } from './garageVehicles';
import { inspectModelCapabilities, type VehicleCapabilities } from './vehicleCapabilities';
import { computeWheelGroundShock } from './vehicleStability';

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
  setExhaustFx: (heat01: number, flame01: number, elapsed: number) => void;
  setDoorsOpen: (open: boolean) => void;
  setHoodOpen: (open: boolean) => void;
  setBootOpen: (open: boolean) => void;
  setDamageVisual: (damage01: number) => void;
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

export function loadVehicleGltfCached(url: string): Promise<GLTF> {
  const existing = cachedGltfPromises.get(url);
  if (existing) return existing;
  const loader = getLoader();

  const isBmwM2 = url.includes('bmw_m2_cs');
  const fallbackUrl = isBmwM2
    ? url === BMW_M2_CS_LOCAL_URL
      ? BMW_M2_CS_REMOTE_URL
      : BMW_M2_CS_LOCAL_URL
    : null;

  const promise = (async () => {
    try {
      return await loader.loadAsync(url);
    } catch (primaryErr) {
      if (fallbackUrl) {
        return await loader.loadAsync(fallbackUrl);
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

/**
 * Strips heavy GPU passes (KHR_materials_transmission double world pass, redundant clearcoat,
 * and interior micro-mesh shadow casters) so uploaded vehicles run at solid 60fps.
 */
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
  const texList = [std.map, std.emissiveMap, std.normalMap, std.roughnessMap];
  for (let i = 0; i < texList.length; i++) {
    const tex = texList[i];
    if (tex) {
      tex.anisotropy = texAniso;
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
    mesh.frustumCulled = false;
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

  // Collect all Wheel1A meshes so we can measure exact wheel radius & ground offset
  const wheelMeshes: Array<{ mesh: THREE.Mesh; center: THREE.Vector3; box: THREE.Box3 }> = [];
  model.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const hasWheelMat = mats.some((mat) => /wheel1a|tire|tyre|wheel|rubber|rim/i.test(mat?.name || ''));
    if (hasWheelMat) {
      const box = new THREE.Box3().setFromObject(m);
      if (!box.isEmpty()) {
        wheelMeshes.push({ mesh: m, center: box.getCenter(new THREE.Vector3()), box });
      }
    }
  });

  // Detect whether this vehicle uses skeletal Bone wheels (e.g. 2026 BMW M2 CS)
  const boneWheelDefs: Array<{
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

  const wheels: PlayerVehicleInstance['wheels'] = {
    fl: null,
    fr: null,
    rl: null,
    rr: null,
  };

  let minWheelRadius = Infinity;
  let globalWheelBottomY = Infinity;
  let usesBoneRig = false;

  const flBoneCheck = findNodeMatching(model, boneWheelDefs[0].wheelPattern);
  if (flBoneCheck) {
    usesBoneRig = true;
    const worldPos = new THREE.Vector3();
    for (const def of boneWheelDefs) {
      const steerBone = findNodeMatching(model, def.caliperPattern);
      const spinBone = findNodeMatching(model, def.wheelPattern);
      if (!steerBone || !spinBone) continue;

      steerBone.getWorldPosition(worldPos);
      // Match closest wheel mesh by XZ position (works even if mesh nodes were renamed Object_*)
      let matchedBox: THREE.Box3 | null = null;
      const wheelMeshNode = findNodeMatching(model, def.meshPattern);
      if (wheelMeshNode) {
        const b = new THREE.Box3().setFromObject(wheelMeshNode);
        if (!b.isEmpty()) matchedBox = b;
      } else if (wheelMeshes.length > 0) {
        let bestDist = Infinity;
        for (const wm of wheelMeshes) {
          const d = Math.hypot(wm.center.x - worldPos.x, wm.center.z - worldPos.z);
          if (d < bestDist) {
            bestDist = d;
            matchedBox = wm.box;
          }
        }
      }

      let radius = Math.max(0.28, worldPos.y);
      let bottomY = 0;
      if (matchedBox && !matchedBox.isEmpty()) {
        radius = Math.max(0.28, (matchedBox.max.y - matchedBox.min.y) * 0.5);
        bottomY = matchedBox.min.y;
      }
      minWheelRadius = Math.min(minWheelRadius, radius);
      globalWheelBottomY = Math.min(globalWheelBottomY, bottomY);

      // Compute how 1 meter along root +Y maps into steerBone.parent local coordinates
      let localUpPerMeter = new THREE.Vector3(0, 1, 0);
      if (steerBone.parent) {
        const parentWorldInv = steerBone.parent.matrixWorld.clone().invert();
        const originW = new THREE.Vector3(0, 0, 0);
        const upW = new THREE.Vector3(0, 1, 0);
        originW.applyMatrix4(parentWorldInv);
        upW.applyMatrix4(parentWorldInv);
        localUpPerMeter = upW.sub(originW);
      }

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
        localUpPerMeter,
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

  // Skeletal animation bones for steering wheel, chassis suspension, doors, hood, and trunk
  const steeringWheelBone = findNodeMatching(model, /^Animate_Steering_Wheel/i);
  const steeringWheelBaseQuat = steeringWheelBone?.quaternion.clone() ?? null;

  const bodyBone = findNodeMatching(model, /^Animate_Body_33$/i);
  const bodyBoneBasePos = bodyBone?.position.clone() ?? null;
  const bodyBoneBaseQuat = bodyBone?.quaternion.clone() ?? null;

  const doorLeftBone = findNodeMatching(model, /^Animate_Door_FrontLeft_1/i);
  const doorLeftBaseQuat = doorLeftBone?.quaternion.clone() ?? null;

  const doorRightBone = findNodeMatching(model, /^Animate_Door_FrontRight_1/i);
  const doorRightBaseQuat = doorRightBone?.quaternion.clone() ?? null;

  const hoodBone = findNodeMatching(model, /^Animate_Hood_1_/i);
  const hoodBaseQuat = hoodBone?.quaternion.clone() ?? null;

  const trunkBone = findNodeMatching(model, /^Animate_Trunk_Hinge_1/i);
  const trunkBaseQuat = trunkBone?.quaternion.clone() ?? null;

  let doorsTarget = 0;
  let doorsCurrent = 0;
  let hoodTarget = 0;
  let hoodCurrent = 0;
  let bootTarget = 0;
  let bootCurrent = 0;

  // Collect real car lens materials (no fake floating light spheres!)
  // Side-mirror & corner turn indicators stay dark unless left/right/hazard blinker pulses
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

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const nodeName = (obj.name || '').toLowerCase();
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

      if (matName === 'lighta') {
        // Side mirror indicators (Object_81 / Object_105, small span near doors) stay OFF until blinking
        if (nodeName === 'object_81' || nodeName === 'object_105' || (spanZ < 0.45 && Math.abs(centerZ) < 0.8)) {
          std.emissive.setHex(0x000000);
          std.emissiveIntensity = 0;
          if (centerX < 0) {
            if (!leftTurnMats.includes(std)) leftTurnMats.push(std);
          } else {
            if (!rightTurnMats.includes(std)) rightTurnMats.push(std);
          }
          continue;
        }
        // Object_57 holds BOTH front headlights (model local z > 0.5) & rear LED blades (local z < -0.5)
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
          // Rear trunk lamp (e.g. Object_153)
          if (std.map && !std.emissiveMap) std.emissiveMap = std.map;
          if (!trunkRearMats.includes(std)) trunkRearMats.push(std);
        }
      } else if (
        matName.includes('material_23') ||
        matName === 'light_glass' ||
        nodeName.includes('headlight') ||
        nodeName.includes('chassislight')
      ) {
        if (std.map && !std.emissiveMap) {
          std.emissiveMap = std.map;
        }
        if (!frontLightMats.includes(std)) frontLightMats.push(std);
      } else if (matName === 'glassred' || matName.includes('emiss_g')) {
        if (!brakeLightMats.includes(std)) brakeLightMats.push(std);
      } else if (matName.includes('light_glass1') || nodeName.includes('taillight')) {
        if (!tailGlassMats.includes(std)) tailGlassMats.push(std);
      }
    }
  });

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

  // Real-Time Exhaust Thermal Glow + Twin Volumetric GLSL Flame Plumes
  const exhaustTips: Array<{ x: number; y: number; z: number }> = [];
  const exhaustMats: Array<{ mat: THREE.MeshStandardMaterial; baseEmissive: THREE.Color }> = [];
  root.updateMatrixWorld(true);
  const rearBox = new THREE.Box3().setFromObject(root);
  const measuredRearZ = Number.isFinite(rearBox.max.z) ? rearBox.max.z : 2.35;
  const exhaustCandidates: Array<{ x: number; y: number; z: number }> = [];
  model.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    const name = `${m.name || ''} ${(Array.isArray(m.material) ? m.material.map((mm) => mm?.name || '').join(' ') : m.material?.name || '')}`.toLowerCase();
    if (/exhaust|muffler|tailpipe|pipe_end/.test(name)) {
      const mb = new THREE.Box3().setFromObject(m);
      if (!mb.isEmpty() && mb.max.z > measuredRearZ - 0.55) {
        exhaustCandidates.push({
          x: (mb.min.x + mb.max.x) * 0.5,
          y: Math.max(0.18, (mb.min.y + mb.max.y) * 0.5),
          z: mb.max.z,
        });
      }
      const mList = Array.isArray(m.material) ? m.material : [m.material];
      for (const mm of mList) {
        const std = mm as THREE.MeshStandardMaterial;
        if (std && 'emissive' in std && !exhaustMats.some((e) => e.mat === std)) {
          exhaustMats.push({ mat: std, baseEmissive: std.emissive.clone() });
        }
      }
    }
  });
  if (exhaustCandidates.length > 0) {
    const leftTip = exhaustCandidates.reduce((a, b) => (a.x < b.x ? a : b));
    const rightTip = exhaustCandidates.reduce((a, b) => (a.x > b.x ? a : b));
    if (Math.abs(rightTip.x - leftTip.x) > 0.25) {
      exhaustTips.push(leftTip, rightTip);
    } else {
      exhaustTips.push(leftTip);
    }
  } else {
    const tipX = Math.min(0.62, Math.max(0.36, trackWidth * 0.33));
    const tipY = 0.28;
    const tipZ = measuredRearZ - 0.04;
    exhaustTips.push({ x: -tipX, y: tipY, z: tipZ }, { x: tipX, y: tipY, z: tipZ });
  }

  // Crossed-card + tapered-cone geometry oriented along +Z (z = 0 at pipe exit -> +0.85 rear)
  const flameConeGeo = new THREE.CylinderGeometry(0.125, 0.042, 0.88, 16, 8, true);
  flameConeGeo.rotateX(Math.PI * 0.5);
  flameConeGeo.translate(0, 0, 0.44);

  const flameCoreGeo = new THREE.CylinderGeometry(0.068, 0.025, 0.56, 12, 6, true);
  flameCoreGeo.rotateX(Math.PI * 0.5);
  flameCoreGeo.translate(0, 0, 0.28);

  const pipeGlowGeo = new THREE.CircleGeometry(0.056, 16);

  const flameUniforms = {
    uTime: { value: 0 },
    uFlame: { value: 0 },
    uHeat: { value: 0 },
  };

  const flameShaderMat = new THREE.ShaderMaterial({
    uniforms: flameUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime;
      uniform float uFlame;
      varying vec2 vUv;
      varying float vAlong;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float along = clamp(pos.z / 0.88, 0.0, 1.0);
        vAlong = along;
        float flicker = sin(uTime * 52.0 - along * 11.0 + pos.x * 24.0) * 0.018 * along * uFlame;
        float radialGrow = mix(0.65, 0.92 + uFlame * 0.58, along);
        pos.x = pos.x * radialGrow + flicker;
        pos.y = pos.y * radialGrow + cos(uTime * 46.0 - along * 9.0) * 0.014 * along * uFlame;
        pos.z *= mix(0.45, 1.18, clamp(uFlame, 0.0, 1.0));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uFlame;
      uniform float uHeat;
      varying vec2 vUv;
      varying float vAlong;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        float turb = sin(vUv.x * 18.84 + uTime * 34.0) * 0.5 + 0.5;
        float axialNoise = sin(vAlong * 16.0 - uTime * 68.0 + turb * 3.1) * 0.5 + 0.5;
        float envelope = (1.0 - smoothstep(0.18, 1.0, vAlong)) * smoothstep(0.0, 0.06, vAlong);
        float tipFade = smoothstep(0.95, 0.35, vAlong - axialNoise * 0.22);
        float alpha = envelope * tipFade * clamp(uFlame * 1.15, 0.0, 1.0);
        if (alpha < 0.01) discard;

        // Shock diamonds near nozzle: hot blue-white inner core transitioning to orange-amber flame
        float shock = pow(max(0.0, cos(vAlong * 22.0 - uTime * 42.0)), 6.0) * (1.0 - vAlong);
        vec3 blueCore = vec3(0.48, 0.78, 1.45);
        vec3 whiteHot = vec3(1.5, 1.35, 1.05);
        vec3 orangeFlame = vec3(1.35, 0.42, 0.06);
        vec3 deepRed = vec3(0.85, 0.14, 0.02);

        vec3 col = mix(blueCore, whiteHot, smoothstep(0.04, 0.25, vAlong) + shock * 0.55);
        col = mix(col, orangeFlame, smoothstep(0.18, 0.62, vAlong));
        col = mix(col, deepRed, smoothstep(0.62, 0.96, vAlong));
        col *= (0.75 + 0.55 * axialNoise + uHeat * 0.25);

        gl_FragColor = vec4(col, alpha * 0.92);
      }
    `,
  });

  const pipeGlowMat = new THREE.MeshBasicMaterial({
    color: 0xff3b00,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const exhaustMeshes: THREE.Mesh[] = [];
  for (const tip of exhaustTips) {
    const localY = tip.y - bottomOffsetY;
    const outerFlame = new THREE.Mesh(flameConeGeo, flameShaderMat);
    outerFlame.position.set(tip.x, localY, tip.z);
    outerFlame.visible = false;
    outerFlame.frustumCulled = false;

    const innerFlame = new THREE.Mesh(flameCoreGeo, flameShaderMat);
    innerFlame.position.set(tip.x, localY, tip.z);
    innerFlame.visible = false;
    innerFlame.frustumCulled = false;

    const pipeGlow = new THREE.Mesh(pipeGlowGeo, pipeGlowMat);
    pipeGlow.position.set(tip.x, localY, tip.z - 0.01);
    pipeGlow.visible = false;
    pipeGlow.frustumCulled = false;

    chassisGroup.add(outerFlame, innerFlame, pipeGlow);
    exhaustMeshes.push(outerFlame, innerFlame, pipeGlow);
  }

  const exhaustFlameLight = new THREE.PointLight(0xff6b1a, 0, 8.5, 2.0);
  const avgTipX = exhaustTips.reduce((acc, t) => acc + t.x, 0) / exhaustTips.length;
  const avgTipY = exhaustTips.reduce((acc, t) => acc + t.y, 0) / exhaustTips.length - bottomOffsetY;
  const avgTipZ = exhaustTips.reduce((acc, t) => acc + t.z, 0) / exhaustTips.length;
  exhaustFlameLight.position.set(avgTipX, avgTipY + 0.06, avgTipZ + 0.35);
  chassisGroup.add(exhaustFlameLight);

  const _heatColorA = new THREE.Color(0x991b1b);
  const _heatColorB = new THREE.Color(0xff6b1a);
  const _heatColorCur = new THREE.Color();

  const setExhaustFx = (heat01: number, flame01: number, elapsed: number) => {
    const h = Math.min(1, Math.max(0, heat01));
    const f = Math.min(1, Math.max(0, flame01));
    flameUniforms.uTime.value = elapsed;
    flameUniforms.uHeat.value = h;
    flameUniforms.uFlame.value = f;

    const showFlame = f > 0.03;
    const showHeat = h > 0.22 || f > 0.05;
    for (let i = 0; i < exhaustMeshes.length; i += 3) {
      exhaustMeshes[i].visible = showFlame;
      exhaustMeshes[i + 1].visible = showFlame;
      exhaustMeshes[i + 2].visible = showHeat;
    }

    if (showHeat) {
      const glowAlpha = Math.min(0.88, Math.max(0, (h - 0.22) * 0.92) + f * 0.45);
      _heatColorCur.copy(_heatColorA).lerp(_heatColorB, Math.min(1, h * 1.15 + f * 0.4));
      pipeGlowMat.color.copy(_heatColorCur);
      pipeGlowMat.opacity = glowAlpha;
    }

    for (let i = 0; i < exhaustMats.length; i++) {
      const entry = exhaustMats[i];
      if (h > 0.25) {
        const tHeat = (h - 0.25) / 0.75;
        entry.mat.emissive.copy(_heatColorA).lerp(_heatColorB, tHeat);
        entry.mat.emissiveIntensity = tHeat * 2.4 + f * 1.6;
      } else {
        entry.mat.emissive.copy(entry.baseEmissive);
        entry.mat.emissiveIntensity = 0;
      }
    }

    exhaustFlameLight.intensity = f * 9.5 + Math.max(0, h - 0.45) * 0.75;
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
    const headlightsOn = lowBeam || highBeam;
    const beamIntensity = highBeam ? 125 : lowBeam ? 60 : 0;
    const beamDistance = highBeam ? 85 : 52;
    const beamAngle = highBeam ? Math.PI * 0.28 : Math.PI * 0.23;

    headlightLeft.intensity = beamIntensity;
    headlightRight.intensity = beamIntensity;
    headlightLeft.distance = beamDistance;
    headlightRight.distance = beamDistance;
    headlightLeft.angle = beamAngle;
    headlightRight.angle = beamAngle;

    // Front angel-eyes & projectors directly on the real BMW LightA mesh
    const frontMult = highBeam ? 6.5 : lowBeam ? 4.0 : engineRunning ? 1.4 : 0;
    frontLightUniform.value.setHex(frontMult > 0 ? 0xfff8eb : 0x000000).multiplyScalar(frontMult);

    // Rear taillight blades & brake/reverse lamps on the real BMW mesh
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
      mat.emissive.setHex(reversing ? 0xf8fafc : headlightsOn || engineRunning ? 0xff1e1e : 0x000000);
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
  };

  setLights(false, false, false, false, false, false, false);

  const _qDelta = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _axisX = new THREE.Vector3(1, 0, 0);
  const _axisY = new THREE.Vector3(0, 1, 0);
  const _axisZ = new THREE.Vector3(0, 0, 1);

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

    // 1. Sprung chassis pitch, roll, and vertical bounce applied directly to chassisGroup
    // (ensures entire car body, interior, bumpers, calipers, and wheels move as one unified vehicle)
    chassisGroup.position.y = bottomOffsetY + chassisBounceY + idleVibration;
    chassisGroup.rotation.set(chassisPitch, 0, chassisRoll);

    if (bodyBone && bodyBoneBasePos && bodyBoneBaseQuat) {
      bodyBone.position.copy(bodyBoneBasePos);
      bodyBone.quaternion.copy(bodyBoneBaseQuat);
    }

    // 2. Interior steering wheel bone (-steerRad turns clockwise when steering right)
    if (steeringWheelBone && steeringWheelBaseQuat) {
      _qDelta.setFromAxisAngle(_axisZ, -steerRad * 4.5);
      steeringWheelBone.quaternion.copy(steeringWheelBaseQuat).multiply(_qDelta);
    }

    // 3. All 4 wheels: true upright steering, exact ground-planted suspension travel, and independent axle spin
    const unitList = [wheels.fl, wheels.fr, wheels.rl, wheels.rr];
    for (let i = 0; i < unitList.length; i++) {
      const unit = unitList[i];
      if (!unit) continue;
      const shock = computeWheelGroundShock({
        terrainDeltaY: shockOffsets[i] || 0,
        chassisBounceY,
        idleVibration,
        chassisPitch,
        chassisRoll,
        wheelX: unit.basePos.x,
        wheelZ: unit.basePos.z,
      });
      const isFront = unit.label === 'fl' || unit.label === 'fr';
      const spinAngle = isFront ? wheelRollAngle : (rearWheelRollAngle ?? wheelRollAngle);

      if (unit.isBoneRig && unit.baseSteerQuat && unit.baseSpinQuat && unit.baseLocalPos) {
        // Apply per-wheel suspension travel along calibrated parent-space +Y axis
        unit.steerPivot.position.copy(unit.baseLocalPos);
        if (unit.localUpPerMeter && Math.abs(shock) > 0.0001) {
          unit.steerPivot.position.addScaledVector(unit.localUpPerMeter, shock);
        }

        if (isFront) {
          _qDelta.setFromAxisAngle(_axisY, -steerRad);
          unit.steerPivot.quaternion.copy(unit.baseSteerQuat).multiply(_qDelta);
        } else {
          unit.steerPivot.quaternion.copy(unit.baseSteerQuat);
        }
        const rollDir = unit.isRightSide ? -1 : 1;
        _qDelta.setFromAxisAngle(_axisX, spinAngle * rollDir);
        unit.spinPivot.quaternion.copy(unit.baseSpinQuat).multiply(_qDelta);
      } else {
        unit.steerPivot.position.y = unit.basePos.y + shock;
        if (isFront) {
          unit.steerPivot.rotation.y = -steerRad;
        }
        unit.spinPivot.rotation.x = -spinAngle;
      }
    }
  };

  // Capture base exterior material colors so heavy wreck / explosion charring can be applied & repaired cleanly
  const exteriorPaintMats: Array<{ mat: THREE.MeshStandardMaterial; baseColor: THREE.Color }> = [];
  model.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (!std || !('color' in std) || std.transparent) continue;
      const mn = (std.name || '').toLowerCase();
      if (/paint|body|exterior|carpaint/.test(mn) && !exteriorPaintMats.some((e) => e.mat === std)) {
        exteriorPaintMats.push({ mat: std, baseColor: std.color.clone() });
      }
    }
  });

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
        // Progressive hood buckle; pops noticeably if wrecked (body explosion)
        _qDelta.setFromAxisAngle(_axisX, -d * (d >= 0.99 ? 0.24 : 0.08));
        hoodBone.quaternion.copy(hoodBaseQuat).multiply(_qDelta);
      }
      const charFactor = d >= 0.99 ? 0.38 : 1 - d * 0.22;
      for (const entry of exteriorPaintMats) {
        entry.mat.color.copy(entry.baseColor).multiplyScalar(charFactor);
      }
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
      if (hoodBone && hoodBaseQuat && hoodCurrent > 0.002) {
        _qDelta.setFromAxisAngle(_axisX, -hoodCurrent * 0.78);
        hoodBone.quaternion.copy(hoodBaseQuat).multiply(_qDelta);
      }
      if (trunkBone && trunkBaseQuat) {
        _qDelta.setFromAxisAngle(_axisX, bootCurrent * 0.88);
        trunkBone.quaternion.copy(trunkBaseQuat).multiply(_qDelta);
      }
    },
    dispose: () => {
      mixer.stopAllAction();
      flameConeGeo.dispose();
      flameCoreGeo.dispose();
      pipeGlowGeo.dispose();
      flameShaderMat.dispose();
      pipeGlowMat.dispose();
      disposeObjectTree(root);
    },
  };
}
