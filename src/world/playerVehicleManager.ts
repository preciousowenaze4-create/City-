import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { GarageVehicleSpec } from './garageVehicles';
import { inspectModelCapabilities, type VehicleCapabilities } from './vehicleCapabilities';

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
}

export interface ChassisDynamicsInput {
  steerRad: number;
  wheelRollAngle: number;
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
  ) => void;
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
  if (isMobile) {
    if ('clearcoat' in std && typeof std.clearcoat === 'number') std.clearcoat = 0;
    if ('sheen' in std && typeof std.sheen === 'number') std.sheen = 0;
  }
  if ('envMapIntensity' in std && typeof std.envMapIntensity === 'number') {
    std.envMapIntensity = Math.min(std.envMapIntensity || 0.9, 1.05);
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
    const hasWheelMat = mats.some((mat) => /wheel1a|tire|wheel/i.test(mat?.name || ''));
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
      caliperPattern: /^Calliper Front L/i,
      wheelPattern: /^Wheel Front L/i,
      meshPattern: /Wheel1A_LF/i,
      isRightSide: false,
    },
    {
      label: 'fr',
      caliperPattern: /^Calliper Front R/i,
      wheelPattern: /^Wheel Front R/i,
      meshPattern: /Wheel1A_RF/i,
      isRightSide: true,
    },
    {
      label: 'rl',
      caliperPattern: /^Calliper Rear L/i,
      wheelPattern: /^Wheel Rear L/i,
      meshPattern: /Wheel1A_LR/i,
      isRightSide: false,
    },
    {
      label: 'rr',
      caliperPattern: /^Calliper Rear R/i,
      wheelPattern: /^Wheel Rear R/i,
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

  // Collect headlight & taillight materials + add crisp 3D front/rear light glow & ground SpotLights
  const frontLightMats: THREE.MeshStandardMaterial[] = [];
  const brakeLightMats: THREE.MeshStandardMaterial[] = [];
  const tailGlassMats: THREE.MeshStandardMaterial[] = [];

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const nodeName = (obj.name || '').toLowerCase();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std || !('emissive' in std)) continue;
      const matName = (std.name || '').toLowerCase();
      if (
        matName === 'lighta' ||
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

  const s = VEHICLE_WORLD_SCALE;
  const headlightLeft = new THREE.SpotLight(0xf8fafc, 0, 72, Math.PI * 0.25, 0.5, 1.2);
  headlightLeft.castShadow = false;
  headlightLeft.position.set(-0.68 * s, 0.72 * s, -2.05 * s);

  const headlightRight = new THREE.SpotLight(0xf8fafc, 0, 72, Math.PI * 0.25, 0.5, 1.2);
  headlightRight.castShadow = false;
  headlightRight.position.set(0.68 * s, 0.72 * s, -2.05 * s);

  const headlightTargetL = new THREE.Object3D();
  headlightTargetL.position.set(-0.85 * s, 0.05, -26 * s);
  const headlightTargetR = new THREE.Object3D();
  headlightTargetR.position.set(0.85 * s, 0.05, -26 * s);

  // Real physical lens glow bulbs/halos for front headlights & rear taillights/brake lights
  const haloGeo = new THREE.SphereGeometry(0.085 * s, 12, 10);
  const headHaloMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const headHaloL = new THREE.Mesh(haloGeo, headHaloMat);
  headHaloL.position.set(-0.69 * s, 0.71 * s, -2.04 * s);
  headHaloL.scale.set(1.4, 0.75, 0.5);
  const headHaloR = new THREE.Mesh(haloGeo, headHaloMat);
  headHaloR.position.set(0.69 * s, 0.71 * s, -2.04 * s);
  headHaloR.scale.set(1.4, 0.75, 0.5);

  const tailHaloMat = new THREE.MeshBasicMaterial({
    color: 0xff1a1a,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const tailHaloL = new THREE.Mesh(haloGeo, tailHaloMat);
  tailHaloL.position.set(-0.68 * s, 0.87 * s, 2.08 * s);
  tailHaloL.scale.set(1.9, 0.65, 0.45);
  const tailHaloR = new THREE.Mesh(haloGeo, tailHaloMat);
  tailHaloR.position.set(0.68 * s, 0.87 * s, 2.08 * s);
  tailHaloR.scale.set(1.9, 0.65, 0.45);

  const tailPointGlow = new THREE.PointLight(0xff1e1e, 0, 5.5 * s, 1.8);
  tailPointGlow.position.set(0, 0.86 * s, 2.35 * s);

  chassisGroup.add(
    headlightLeft,
    headlightRight,
    headlightTargetL,
    headlightTargetR,
    headHaloL,
    headHaloR,
    tailHaloL,
    tailHaloR,
    tailPointGlow,
  );
  headlightLeft.target = headlightTargetL;
  headlightRight.target = headlightTargetR;

  const setLights = (
    lowBeam: boolean,
    highBeam: boolean,
    braking: boolean,
    engineRunning = false,
    reversing = false,
  ) => {
    const headlightsOn = lowBeam || highBeam;
    const beamIntensity = highBeam ? 130 : lowBeam ? 65 : 0;
    const beamDistance = highBeam ? 85 : 52;
    const beamAngle = highBeam ? Math.PI * 0.3 : Math.PI * 0.24;

    headlightLeft.intensity = beamIntensity;
    headlightRight.intensity = beamIntensity;
    headlightLeft.distance = beamDistance;
    headlightRight.distance = beamDistance;
    headlightLeft.angle = beamAngle;
    headlightRight.angle = beamAngle;

    headHaloMat.opacity = highBeam ? 0.92 : lowBeam ? 0.72 : engineRunning ? 0.34 : 0;
    headHaloL.visible = headHaloMat.opacity > 0.02;
    headHaloR.visible = headHaloMat.opacity > 0.02;

    const rearIntensity = braking ? 0.92 : reversing ? 0.78 : headlightsOn ? 0.55 : engineRunning ? 0.36 : 0;
    tailHaloMat.color.setHex(reversing && !braking ? 0xf8fafc : 0xff1e1e);
    tailHaloMat.opacity = rearIntensity;
    tailHaloL.visible = rearIntensity > 0.02;
    tailHaloR.visible = rearIntensity > 0.02;
    tailPointGlow.intensity = braking ? 4.2 : headlightsOn ? 1.8 : engineRunning ? 0.75 : 0;

    for (const mat of frontLightMats) {
      mat.emissive.setHex(headlightsOn || engineRunning ? 0xfff8e7 : 0x000000);
      mat.emissiveIntensity = highBeam ? 5.5 : lowBeam ? 3.5 : engineRunning ? 1.5 : 0;
    }
    for (const mat of tailGlassMats) {
      mat.emissive.setHex(headlightsOn || braking || engineRunning ? 0xdc2626 : 0x000000);
      mat.emissiveIntensity = braking ? 3.6 : headlightsOn ? 1.8 : engineRunning ? 0.9 : 0;
    }
    for (const mat of brakeLightMats) {
      mat.emissive.setHex(braking || headlightsOn || engineRunning ? 0xff1e1e : 0x220000);
      mat.emissiveIntensity = braking ? 5.2 : headlightsOn ? 2.1 : engineRunning ? 1.1 : 0.2;
    }
  };

  setLights(false, false, false, false, false);

  const _qDelta = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _axisX = new THREE.Vector3(1, 0, 0);
  const _axisY = new THREE.Vector3(0, 1, 0);
  const _axisZ = new THREE.Vector3(0, 0, 1);

  const applyDynamics = (input: ChassisDynamicsInput) => {
    const {
      steerRad,
      wheelRollAngle,
      chassisPitch,
      chassisRoll,
      chassisBounceY,
      idleVibration,
      shockOffsets,
    } = input;

    // 1. Sprung body pitch, roll, and vertical bounce (normalized by appliedScale for bone positions)
    if (usesBoneRig && bodyBone && bodyBoneBasePos && bodyBoneBaseQuat) {
      chassisGroup.position.y = bottomOffsetY;
      chassisGroup.rotation.set(0, 0, 0);
      bodyBone.position.set(
        bodyBoneBasePos.x,
        bodyBoneBasePos.y + (chassisBounceY + idleVibration) / appliedScale,
        bodyBoneBasePos.z,
      );
      _euler.set(-chassisPitch, 0, -chassisRoll, 'YXZ');
      _qDelta.setFromEuler(_euler);
      bodyBone.quaternion.copy(bodyBoneBaseQuat).multiply(_qDelta);
    } else {
      chassisGroup.position.y = bottomOffsetY + chassisBounceY + idleVibration;
      chassisGroup.rotation.set(chassisPitch, 0, chassisRoll);
    }

    // 2. Interior steering wheel bone (-steerRad turns clockwise when steering right)
    if (steeringWheelBone && steeringWheelBaseQuat) {
      _qDelta.setFromAxisAngle(_axisZ, -steerRad * 4.5);
      steeringWheelBone.quaternion.copy(steeringWheelBaseQuat).multiply(_qDelta);
    }

    // 3. All 4 wheels (terrain suspension travel + front steering + rolling spin)
    const unitList = [wheels.fl, wheels.fr, wheels.rl, wheels.rr];
    for (let i = 0; i < unitList.length; i++) {
      const unit = unitList[i];
      if (!unit) continue;
      const shock = shockOffsets[i];

      if (unit.isBoneRig && unit.baseSteerQuat && unit.baseSpinQuat && unit.baseLocalPos) {
        // Parent GLTF_created_0_rootJoint has local +Z pointing down; divide by appliedScale
        unit.steerPivot.position.set(
          unit.baseLocalPos.x,
          unit.baseLocalPos.y,
          unit.baseLocalPos.z - shock / appliedScale,
        );
        if (unit.label === 'fl' || unit.label === 'fr') {
          _qDelta.setFromAxisAngle(_axisY, -steerRad);
          unit.steerPivot.quaternion.copy(unit.baseSteerQuat).multiply(_qDelta);
        }
        const rollDir = unit.isRightSide ? -1 : 1;
        _qDelta.setFromAxisAngle(_axisX, wheelRollAngle * rollDir);
        unit.spinPivot.quaternion.copy(unit.baseSpinQuat).multiply(_qDelta);
      } else {
        unit.steerPivot.position.y = unit.basePos.y + shock;
        if (unit.label === 'fl' || unit.label === 'fr') {
          unit.steerPivot.rotation.y = -steerRad;
        }
        unit.spinPivot.rotation.x = -wheelRollAngle;
      }
    }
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
        // Subtle hood buckle on heavy impact
        _qDelta.setFromAxisAngle(_axisX, -d * 0.06);
        hoodBone.quaternion.copy(hoodBaseQuat).multiply(_qDelta);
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
      disposeObjectTree(root);
    },
  };
}
