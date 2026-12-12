import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { GarageVehicleSpec } from './garageVehicles';
import { inspectModelCapabilities, type VehicleCapabilities } from './vehicleCapabilities';

export interface WheelRigUnit {
  label: 'fl' | 'fr' | 'rl' | 'rr';
  steerPivot: THREE.Group;
  spinPivot: THREE.Group;
  basePos: THREE.Vector3;
  radius: number;
  shockOffset: number;
  shockVel: number;
}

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
  setLights: (lowBeam: boolean, highBeam: boolean, braking: boolean) => void;
  setDoorsOpen: (open: boolean) => void;
  setHoodOpen: (open: boolean) => void;
  setBootOpen: (open: boolean) => void;
  setDamageVisual: (damage01: number) => void;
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

export const GTR_SUPABASE_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/2011_nissan_gt-r_gt1_jr_motorsports_22_animated.glb';
export const GTR_LOCAL_URL = '/models/vehicles/nissan_gtr_gt1.glb';

export function loadVehicleGltfCached(url: string): Promise<GLTF> {
  const existing = cachedGltfPromises.get(url);
  if (existing) return existing;
  const loader = getLoader();

  const isGtr =
    url.includes('nissan_gt-r') ||
    url.includes('nissan_gtr') ||
    url.includes('2011_nissan');
  const fallbackUrl = isGtr
    ? url === GTR_SUPABASE_URL
      ? GTR_LOCAL_URL
      : GTR_SUPABASE_URL
    : null;

  const promise = (async () => {
    console.log('[loadVehicleGltfCached] Loading vehicle model from:', url);
    try {
      const gltf = await loader.loadAsync(url);
      console.log('[loadVehicleGltfCached] Successfully loaded vehicle from:', url);
      return gltf;
    } catch (primaryErr) {
      console.warn('[loadVehicleGltfCached] Primary URL failed:', url, primaryErr);
      if (fallbackUrl) {
        console.log('[loadVehicleGltfCached] Trying fallback URL:', fallbackUrl);
        try {
          const gltfFallback = await loader.loadAsync(fallbackUrl);
          console.log('[loadVehicleGltfCached] Fallback load succeeded from:', fallbackUrl);
          return gltfFallback;
        } catch (fallbackErr) {
          console.error('[loadVehicleGltfCached] Fallback URL failed as well:', fallbackErr);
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
    std.opacity = Math.min(std.opacity || 1, 0.42);
    std.roughness = Math.min(std.roughness ?? 0.08, 0.1);
    std.metalness = Math.max(std.metalness ?? 0.12, 0.15);
    std.depthWrite = false;
  }
  if (isMobile) {
    if ('clearcoat' in std && typeof std.clearcoat === 'number') std.clearcoat = 0;
    if ('sheen' in std && typeof std.sheen === 'number') std.sheen = 0;
  }
  if ('envMapIntensity' in std && typeof std.envMapIntensity === 'number') {
    std.envMapIntensity = Math.min(std.envMapIntensity || 0.85, 0.9);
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
    /int_|interior|steering|seat|cockpit|pedal|glass|window|light_glass|emiss_g|badge/.test(
      name,
    )
  ) {
    return false;
  }
  return true;
}

export function cloneVehicleSceneWithUniqueMaterials(
  src: THREE.Object3D,
  maxAnisotropy = 4,
  isMobile = false,
  isSoftwareGl = false,
): THREE.Group {
  const cloned = src.clone(true) as THREE.Group;
  cloned.visible = true;
  const clonedMats = new Map<THREE.Material, THREE.Material>();
  cloned.traverse((node) => {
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
  // GT-R / Sketchfab standard cars point +Z forward; rotate PI so -Z points forward along yaw
  model.rotation.y = Math.PI;
  chassisGroup.add(model);
  root.updateMatrixWorld(true);

  const initialBox = new THREE.Box3().setFromObject(model);
  const initialSize = initialBox.getSize(new THREE.Vector3());
  if (initialSize.length() < 1.0) {
    model.scale.setScalar(100);
    root.updateMatrixWorld(true);
  }

  const detectedCaps = inspectModelCapabilities(
    model,
    gltf.animations.map((a) => a.name),
    spec.capabilities,
  );

  // Locate front & rear wheels + calipers and re-anchor them cleanly as unsprung hubs in `root` space
  const wheelDefs: Array<{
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

  const wheels: PlayerVehicleInstance['wheels'] = {
    fl: null,
    fr: null,
    rl: null,
    rr: null,
  };

  let minWheelRadius = Infinity;
  let globalWheelBottomY = Infinity;

  for (const def of wheelDefs) {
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

    // Attach wheel to spinPivot so rolling uses unflipped -Z-forward root X-axis
    spinPivot.attach(wheelObj);
    // Attach brake caliper to steerPivot so it steers with front wheels without spinning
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
    };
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
        unit.steerPivot.position.y = unit.basePos.y;
      }
    }
  }

  const effectiveRadius = Number.isFinite(minWheelRadius) ? minWheelRadius : 0.38;
  const frontZ = wheels.fl?.basePos.z ?? -1.38;
  const rearZ = wheels.rl?.basePos.z ?? 1.41;
  const wheelbase = Math.max(2.0, Math.abs(rearZ - frontZ));
  const leftX = wheels.fl?.basePos.x ?? -0.86;
  const rightX = wheels.fr?.basePos.x ?? 0.86;
  const trackWidth = Math.max(1.2, Math.abs(rightX - leftX));

  // Collect headlight & taillight materials + add real 3D SpotLight beams ahead of the GT-R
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
        matName.includes('material_23') ||
        matName === 'light_glass' ||
        nodeName.includes('headlight') ||
        nodeName.includes('body_mm_lights') ||
        nodeName.includes('frontbumper_mm_lights')
      ) {
        if (!frontLightMats.includes(std)) frontLightMats.push(std);
      } else if (matName.includes('emiss_g') || nodeName.includes('brakes_rearbumper')) {
        if (!brakeLightMats.includes(std)) brakeLightMats.push(std);
      } else if (matName.includes('light_glass1') || nodeName.includes('taillight_lens')) {
        if (!tailGlassMats.includes(std)) tailGlassMats.push(std);
      }
    }
  });

  const headlightLeft = new THREE.SpotLight(0xf8fafc, 0, 52, Math.PI * 0.24, 0.55, 1.35);
  headlightLeft.castShadow = false;
  headlightLeft.position.set(-0.7, 0.66, -2.05);

  const headlightRight = new THREE.SpotLight(0xf8fafc, 0, 52, Math.PI * 0.24, 0.55, 1.35);
  headlightRight.castShadow = false;
  headlightRight.position.set(0.7, 0.66, -2.05);

  const headlightTargetL = new THREE.Object3D();
  headlightTargetL.position.set(-0.85, 0.05, -24);
  const headlightTargetR = new THREE.Object3D();
  headlightTargetR.position.set(0.85, 0.05, -24);

  chassisGroup.add(headlightLeft, headlightRight, headlightTargetL, headlightTargetR);
  headlightLeft.target = headlightTargetL;
  headlightRight.target = headlightTargetR;

  // Built-in AnimationMixer for doors, hood, and boot
  const mixer = new THREE.AnimationMixer(model);
  const clipActions = new Map<string, THREE.AnimationAction>();
  for (const clip of gltf.animations) {
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    clipActions.set(clip.name.toLowerCase(), action);
  }

  const playPair = (openName: string, closeName: string, open: boolean) => {
    const openAct = clipActions.get(openName.toLowerCase());
    const closeAct = clipActions.get(closeName.toLowerCase());
    if (open) {
      closeAct?.stop();
      openAct?.reset().play();
    } else {
      openAct?.stop();
      closeAct?.reset().play();
    }
  };

  // Optional hood/bumper reference for subtle CPM crash damage deformation
  const hoodNode = findNodeMatching(model, /^hood$/i);
  const hoodBaseY = hoodNode ? hoodNode.position.y : 0;
  const frontBumperNode = findNodeMatching(model, /frontbumper_mm_ext/i);
  const bumperBaseY = frontBumperNode ? frontBumperNode.position.y : 0;

  const setLights = (lowBeam: boolean, highBeam: boolean, braking: boolean) => {
    const headlightsOn = lowBeam || highBeam;
    const beamIntensity = highBeam ? 44 : lowBeam ? 22 : 0;
    const beamDistance = highBeam ? 68 : 38;
    const beamAngle = highBeam ? Math.PI * 0.3 : Math.PI * 0.22;

    headlightLeft.intensity = beamIntensity;
    headlightRight.intensity = beamIntensity;
    headlightLeft.distance = beamDistance;
    headlightRight.distance = beamDistance;
    headlightLeft.angle = beamAngle;
    headlightRight.angle = beamAngle;

    for (const mat of frontLightMats) {
      mat.emissive.setHex(headlightsOn ? 0xfff8e7 : 0x000000);
      mat.emissiveIntensity = highBeam ? 4.2 : lowBeam ? 2.4 : 0;
    }
    for (const mat of tailGlassMats) {
      mat.emissive.setHex(headlightsOn || braking ? 0xdc2626 : 0x000000);
      mat.emissiveIntensity = braking ? 2.2 : headlightsOn ? 0.9 : 0;
    }
    for (const mat of brakeLightMats) {
      mat.emissive.setHex(braking || headlightsOn ? 0xff1e1e : 0x330000);
      mat.emissiveIntensity = braking ? 4.5 : headlightsOn ? 1.2 : 0.2;
    }
  };

  setLights(false, false, false);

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
      playPair('Door_Left_Open', 'Door_Left_Close', open);
      playPair('Door_Right_Open', 'Door_Right_Close', open);
    },
    setHoodOpen: (open: boolean) => {
      playPair('Hood_Open', 'Hood_Close', open);
    },
    setBootOpen: (open: boolean) => {
      playPair('Boot_Open', 'Boot_Close', open);
    },
    setDamageVisual: (damage01: number) => {
      const d = Math.min(1, Math.max(0, damage01));
      if (hoodNode) {
        hoodNode.position.y = hoodBaseY + d * 0.04;
        hoodNode.rotation.x = d * 0.06;
      }
      if (frontBumperNode) {
        frontBumperNode.position.y = bumperBaseY - d * 0.035;
        frontBumperNode.rotation.x = -d * 0.05;
      }
    },
    updateAnimation: (dt: number) => {
      mixer.update(dt);
    },
    dispose: () => {
      mixer.stopAllAction();
      disposeObjectTree(root);
    },
  };
}
