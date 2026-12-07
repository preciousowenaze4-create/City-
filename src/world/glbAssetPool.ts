import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { waitForConnectionRestore } from './glbCache';

export interface AnimatedPersonTemplate {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
}

export interface WorldAssetBundle {
  houses: THREE.Group[];
  buildings: THREE.Group[];
  villageHouses: THREE.Group[];
  trees: THREE.Group[];
  palmTree: THREE.Group;
  bushes: THREE.Group[];
  fenceUrban: THREE.Group;
  fenceWood: THREE.Group;
  rockBoulder: THREE.Group;
  streetlight: THREE.Group;
  trafficLight: THREE.Group;
  signStop: THREE.Group;
  gasCan: THREE.Group;
  trashcan: THREE.Group;
  walkerPerson: AnimatedPersonTemplate;
  workerPerson: AnimatedPersonTemplate;
  casualPerson: AnimatedPersonTemplate;
  dispose: () => void;
}

/**
 * Scales a loaded GLB scene so its height matches targetHeightMeters and sits flush on y = 0.
 * Grounded matte roughness prevents plastic/cartoonish sheen.
 */
function normalizeStaticModel(
  rawScene: THREE.Group,
  targetHeightMeters: number,
  envIntensity = 0.22,
): THREE.Group {
  const wrapper = new THREE.Group();
  const clone = rawScene.clone(true);

  clone.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (m && 'roughness' in m) {
          const std = m as THREE.MeshStandardMaterial;
          std.envMapIntensity = envIntensity;
          std.roughness = Math.max(std.roughness ?? 0.68, 0.62);
          std.needsUpdate = true;
        }
      });
    }
  });

  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  const size = box.getSize(new THREE.Vector3());
  const scale = targetHeightMeters / Math.max(size.y, 0.0001);

  clone.scale.multiplyScalar(scale);
  clone.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(clone);
  const center = scaledBox.getCenter(new THREE.Vector3());
  clone.position.x -= center.x;
  clone.position.z -= center.z;
  clone.position.y -= scaledBox.min.y;

  wrapper.add(clone);
  wrapper.updateMatrixWorld(true);
  return wrapper;
}

function normalizeSkinnedTemplate(
  rawScene: THREE.Group,
  clips: THREE.AnimationClip[],
  targetHeightMeters: number,
): AnimatedPersonTemplate {
  rawScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (m && 'roughness' in m) {
          const std = m as THREE.MeshStandardMaterial;
          std.envMapIntensity = 0.25;
          std.roughness = Math.max(std.roughness ?? 0.65, 0.62);
        }
      });
    }
  });

  rawScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rawScene);
  const size = box.getSize(new THREE.Vector3());
  const scale = targetHeightMeters / Math.max(size.y, 0.0001);
  rawScene.scale.multiplyScalar(scale);
  rawScene.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(rawScene);
  rawScene.position.y -= scaledBox.min.y;
  rawScene.updateMatrixWorld(true);

  return { scene: rawScene, clips };
}

export function spawnSkinnedPerson(template: AnimatedPersonTemplate): {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
} {
  const root = cloneSkinned(template.scene) as THREE.Group;
  const mixer = new THREE.AnimationMixer(root);
  const actions: Record<string, THREE.AnimationAction> = {};

  template.clips.forEach((clip, idx) => {
    const key = clip.name || `anim_${idx}`;
    actions[key] = mixer.clipAction(clip);
  });

  return { root, mixer, actions };
}

function disposeHierarchy(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mat) => mat?.dispose());
    }
  });
}

export async function loadWorldAssets(
  onProgress?: (completed: number, total: number) => void,
  onConnectionStateChange?: (paused: boolean) => void,
): Promise<WorldAssetBundle> {
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');

  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);

  const totalAssets = 26;
  let completedAssets = 0;
  const loadOne = async (url: string) => {
    while (true) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        onConnectionStateChange?.(true);
        await waitForConnectionRestore();
        await new Promise<void>((r) => window.setTimeout(r, 400));
        continue;
      }
      try {
        const gltf = await loader.loadAsync(url);
        onConnectionStateChange?.(false);
        completedAssets += 1;
        onProgress?.(completedAssets, totalAssets);
        return gltf;
      } catch {
        onConnectionStateChange?.(true);
        await waitForConnectionRestore();
        await new Promise<void>((r) => window.setTimeout(r, 550));
      }
    }
  };

  const [
    houseGable,
    houseBalcony,
    houseSide,
    bldg3,
    bldg4,
    bldg6,
    storeSign2,
    vilHouse1,
    vilHouse2,
    treeCommon,
    treeOak,
    treeBirch,
    palmTree,
    bushGreen,
    bushBerries,
    fenceUrban,
    fenceWood,
    rockBoulder,
    streetlight,
    trafficLight,
    signStop,
    gasCan,
    trashcan,
    walkerGltf,
    workerGltf,
    casualGltf,
  ] = await Promise.all([
    loadOne('/models/house_gable.glb'),
    loadOne('/models/house_balcony.glb'),
    loadOne('/models/house_side.glb'),
    loadOne('/models/building_3story.glb'),
    loadOne('/models/building_4story.glb'),
    loadOne('/models/building_6story.glb'),
    loadOne('/models/store_sign_2story.glb'),
    loadOne('/models/village_house_1.glb'),
    loadOne('/models/village_house_2.glb'),
    loadOne('/models/tree_common.glb'),
    loadOne('/models/tree_oak.glb'),
    loadOne('/models/tree_birch.glb'),
    loadOne('/models/palm_tree.glb'),
    loadOne('/models/bush_green.glb'),
    loadOne('/models/bush_berries.glb'),
    loadOne('/models/fence_urban.glb'),
    loadOne('/models/fence_wood.glb'),
    loadOne('/models/rock_boulder.glb'),
    loadOne('/models/streetlight_double.glb'),
    loadOne('/models/traffic_light.glb'),
    loadOne('/models/sign_stop.glb'),
    loadOne('/models/gas_can.glb'),
    loadOne('/models/trashcan.glb'),
    loadOne('/models/person_walk.glb'),
    loadOne('/models/person_worker.glb'),
    loadOne('/models/person_casual.glb'),
  ]);

  draco.dispose();

  const houses = [
    normalizeStaticModel(houseGable.scene, 8.6),
    normalizeStaticModel(houseBalcony.scene, 11.8),
    normalizeStaticModel(houseSide.scene, 12.2),
  ];

  const buildings = [
    normalizeStaticModel(bldg3.scene, 16.5),
    normalizeStaticModel(bldg4.scene, 22.5),
    normalizeStaticModel(bldg6.scene, 29.0),
    normalizeStaticModel(storeSign2.scene, 12.4),
  ];

  const villageHouses = [
    normalizeStaticModel(vilHouse1.scene, 7.6),
    normalizeStaticModel(vilHouse2.scene, 8.2),
  ];

  const trees = [
    normalizeStaticModel(treeCommon.scene, 10.6, 0.14),
    normalizeStaticModel(treeOak.scene, 11.4, 0.14),
    normalizeStaticModel(treeBirch.scene, 12.0, 0.14),
  ];

  const normPalm = normalizeStaticModel(palmTree.scene, 10.5, 0.16);

  const bushes = [
    normalizeStaticModel(bushGreen.scene, 1.55, 0.14),
    normalizeStaticModel(bushBerries.scene, 1.65, 0.14),
  ];

  const normFenceUrban = normalizeStaticModel(fenceUrban.scene, 2.3, 0.25);
  const normFenceWood = normalizeStaticModel(fenceWood.scene, 1.4, 0.16);
  const normRockBoulder = normalizeStaticModel(rockBoulder.scene, 2.4, 0.16);
  const normStreetlight = normalizeStaticModel(streetlight.scene, 7.2, 0.35);
  const normTrafficLight = normalizeStaticModel(trafficLight.scene, 5.8, 0.35);
  const normSignStop = normalizeStaticModel(signStop.scene, 3.2, 0.3);
  const normGasCan = normalizeStaticModel(gasCan.scene, 0.65, 0.25);
  const normTrashcan = normalizeStaticModel(trashcan.scene, 1.05, 0.25);

  const walkerPerson = normalizeSkinnedTemplate(
    walkerGltf.scene,
    walkerGltf.animations,
    1.76,
  );
  const workerPerson = normalizeSkinnedTemplate(
    workerGltf.scene,
    workerGltf.animations,
    1.78,
  );
  const casualPerson = normalizeSkinnedTemplate(
    casualGltf.scene,
    casualGltf.animations,
    1.72,
  );

  return {
    houses,
    buildings,
    villageHouses,
    trees,
    palmTree: normPalm,
    bushes,
    fenceUrban: normFenceUrban,
    fenceWood: normFenceWood,
    rockBoulder: normRockBoulder,
    streetlight: normStreetlight,
    trafficLight: normTrafficLight,
    signStop: normSignStop,
    gasCan: normGasCan,
    trashcan: normTrashcan,
    walkerPerson,
    workerPerson,
    casualPerson,
    dispose: () => {
      [
        ...houses,
        ...buildings,
        ...villageHouses,
        ...trees,
        normPalm,
        ...bushes,
        normFenceUrban,
        normFenceWood,
        normRockBoulder,
        normStreetlight,
        normTrafficLight,
        normSignStop,
        normGasCan,
        normTrashcan,
        walkerPerson.scene,
        workerPerson.scene,
        casualPerson.scene,
      ].forEach(disposeHierarchy);
    },
  };
}
