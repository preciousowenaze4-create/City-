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
  ghHouse2Story: THREE.Group;
  ghTownhouse: THREE.Group;
  ghApartment: THREE.Group;
  ghSkyscraper: THREE.Group;
  ghModernHouse: THREE.Group;
  ghVilla: THREE.Group;
  ghMall: THREE.Group;
  ghChalet: THREE.Group;
  ghDesertVilla: THREE.Group;
  ghSnowPine: THREE.Group;
  ghIceberg: THREE.Group;
  ghCactus: THREE.Group;
  ghDesertRock: THREE.Group;
  ghBush: THREE.Group;
  ghBridge: THREE.Group;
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
  draco.setDecoderPath('/draco/');
  draco.preload();

  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);

  const totalAssets = 32;
  let completedAssets = 0;
  const loadOne = async (url: string) => {
    while (true) {
      try {
        const gltf = await loader.loadAsync(url);
        onConnectionStateChange?.(false);
        completedAssets += 1;
        onProgress?.(completedAssets, totalAssets);
        return gltf;
      } catch {
        // Try CacheStorage directly in case SW was bypassed or offline
        if (typeof caches !== 'undefined') {
          try {
            const match = await caches.match(url);
            if (match && match.ok) {
              const buf = await match.arrayBuffer();
              const gltf = await loader.parseAsync(buf, '');
              onConnectionStateChange?.(false);
              completedAssets += 1;
              onProgress?.(completedAssets, totalAssets);
              return gltf;
            }
          } catch {
            // Fall through to silent retry
          }
        }
        await waitForConnectionRestore();
        await new Promise<void>((r) => window.setTimeout(r, 450));
      }
    }
  };

  const [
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
    ghHouse2StoryGltf,
    ghTownhouseGltf,
    ghApartmentGltf,
    ghSkyscraperGltf,
    ghModernHouseGltf,
    ghVillaGltf,
    ghMallGltf,
    ghChaletGltf,
    ghDesertVillaGltf,
    ghSnowPineGltf,
    ghIcebergGltf,
    ghCactusGltf,
    ghDesertRockGltf,
    ghBushGltf,
    ghBridgeGltf,
  ] = await Promise.all([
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
    loadOne('/models/gh_house_2story.glb'),
    loadOne('/models/gh_townhouse.glb'),
    loadOne('/models/gh_apartment.glb'),
    loadOne('/models/gh_skyscraper.glb'),
    loadOne('/models/gh_modern_house.glb'),
    loadOne('/models/gh_villa.glb'),
    loadOne('/models/gh_mall.glb'),
    loadOne('/models/gh_chalet.glb'),
    loadOne('/models/gh_desert_villa.glb'),
    loadOne('/models/gh_snow_pine.glb'),
    loadOne('/models/gh_iceberg.glb'),
    loadOne('/models/gh_cactus.glb'),
    loadOne('/models/gh_desert_rock.glb'),
    loadOne('/models/gh_bush.glb'),
    loadOne('/models/gh_bridge.glb'),
  ]);

  draco.dispose();

  const trees = [
    normalizeStaticModel(treeCommon.scene, 19.5, 0.14),
    normalizeStaticModel(treeOak.scene, 21.0, 0.14),
    normalizeStaticModel(treeBirch.scene, 22.5, 0.14),
  ];

  const normPalm = normalizeStaticModel(palmTree.scene, 19.0, 0.16);

  const bushes = [
    normalizeStaticModel(bushGreen.scene, 2.2, 0.14),
    normalizeStaticModel(bushBerries.scene, 2.3, 0.14),
  ];

  const normFenceUrban = normalizeStaticModel(fenceUrban.scene, 2.3, 0.25);
  const normFenceWood = normalizeStaticModel(fenceWood.scene, 1.4, 0.16);
  const normRockBoulder = normalizeStaticModel(rockBoulder.scene, 2.8, 0.16);
  const normStreetlight = normalizeStaticModel(streetlight.scene, 8.2, 0.35);
  const normTrafficLight = normalizeStaticModel(trafficLight.scene, 6.2, 0.35);
  const normSignStop = normalizeStaticModel(signStop.scene, 3.4, 0.3);
  const normGasCan = normalizeStaticModel(gasCan.scene, 0.65, 0.25);
  const normTrashcan = normalizeStaticModel(trashcan.scene, 1.05, 0.25);

  // Normalized Real CC0 GitHub GLB Models at CPM Scale
  const ghHouse2Story = normalizeStaticModel(ghHouse2StoryGltf.scene, 14.5, 0.26);
  const ghTownhouse = normalizeStaticModel(ghTownhouseGltf.scene, 18.5, 0.26);
  const ghApartment = normalizeStaticModel(ghApartmentGltf.scene, 38.0, 0.28);
  const ghSkyscraper = normalizeStaticModel(ghSkyscraperGltf.scene, 86.0, 0.34);
  const ghModernHouse = normalizeStaticModel(ghModernHouseGltf.scene, 12.5, 0.26);
  const ghVilla = normalizeStaticModel(ghVillaGltf.scene, 13.5, 0.26);
  const ghMall = normalizeStaticModel(ghMallGltf.scene, 22.0, 0.28);
  const ghChalet = normalizeStaticModel(ghChaletGltf.scene, 15.5, 0.24);
  const ghDesertVilla = normalizeStaticModel(ghDesertVillaGltf.scene, 14.5, 0.24);
  const ghSnowPine = normalizeStaticModel(ghSnowPineGltf.scene, 22.0, 0.18);
  const ghIceberg = normalizeStaticModel(ghIcebergGltf.scene, 28.0, 0.28);
  const ghCactus = normalizeStaticModel(ghCactusGltf.scene, 8.5, 0.16);
  const ghDesertRock = normalizeStaticModel(ghDesertRockGltf.scene, 7.5, 0.18);
  const ghBush = normalizeStaticModel(ghBushGltf.scene, 2.8, 0.14);
  const ghBridge = normalizeStaticModel(ghBridgeGltf.scene, 42.0, 0.3);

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
    ghHouse2Story,
    ghTownhouse,
    ghApartment,
    ghSkyscraper,
    ghModernHouse,
    ghVilla,
    ghMall,
    ghChalet,
    ghDesertVilla,
    ghSnowPine,
    ghIceberg,
    ghCactus,
    ghDesertRock,
    ghBush,
    ghBridge,
    dispose: () => {
      [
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
        ghHouse2Story,
        ghTownhouse,
        ghApartment,
        ghSkyscraper,
        ghModernHouse,
        ghVilla,
        ghMall,
        ghChalet,
        ghDesertVilla,
        ghSnowPine,
        ghIceberg,
        ghCactus,
        ghDesertRock,
        ghBush,
        ghBridge,
      ].forEach(disposeHierarchy);
    },
  };
}
