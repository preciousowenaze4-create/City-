import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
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
  // Photorealistic Poly Haven 3D Scans & PBR Architecture
  phBoulder: THREE.Group;
  phRockFace: THREE.Group;
  phRockMoss: THREE.Group;
  phStone: THREE.Group;
  phDesertRock: THREE.Group;
  phRock07: THREE.Group;
  phFern: THREE.Group;
  phDeadLog: THREE.Group;
  phStump: THREE.Group;
  phQuiverTree: THREE.Group;
  phOilBarrel: THREE.Group;
  phPropaneTank: THREE.Group;
  phLpgTank: THREE.Group;
  phOilPipes: THREE.Group;
  phCrane: THREE.Group;
  phGenerator: THREE.Group;
  phFactoryFacade: THREE.Group;
  phApartmentFacade: THREE.Group;
  phBarrier: THREE.Group;
  phSofa: THREE.Group;
  phArmchair: THREE.Group;
  phTable: THREE.Group;
  phShelf: THREE.Group;
  // Architectural Houses & Multi-Story Urban Buildings
  building3Story: THREE.Group;
  building4Story: THREE.Group;
  building6Story: THREE.Group;
  houseBalcony: THREE.Group;
  houseGable: THREE.Group;
  houseSide: THREE.Group;
  storeSign2Story: THREE.Group;
  villageHouse1: THREE.Group;
  villageHouse2: THREE.Group;
  // Binary FBX Assets
  fbxOilDrum: THREE.Group;
  fbxWoodenCrate: THREE.Group;
  dispose: () => void;
}

const NEUTRAL_1PX_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

/**
 * Scales a loaded GLB/FBX/OBJ group so its height matches targetHeightMeters and sits flush on y = 0.
 * Grounded matte roughness prevents plastic/cartoonish sheen.
 */
function normalizeStaticModel(
  rawScene: THREE.Group,
  targetHeightMeters: number,
  envIntensity = 0.22,
  fallbackHex?: number,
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
        if (!m) return;
        const std = m as THREE.MeshStandardMaterial & THREE.MeshPhongMaterial;
        if ('envMapIntensity' in std) {
          std.envMapIntensity = envIntensity;
        }
        if ('roughness' in std && typeof std.roughness === 'number') {
          std.roughness = Math.max(std.roughness, 0.58);
        }
        if ('shininess' in std && typeof std.shininess === 'number') {
          std.shininess = Math.min(std.shininess, 18);
        }
        if (fallbackHex !== undefined && !std.map && 'color' in std && std.color) {
          std.color.setHex(fallbackHex);
        }
        std.needsUpdate = true;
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
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    // Intercept unbundled .exr sidecar references inside FBX files with a tiny valid 1x1 PNG
    if (/\.exr(?:$|\?)/i.test(url)) {
      return NEUTRAL_1PX_PNG;
    }
    return url;
  });

  const draco = new DRACOLoader();
  draco.setDecoderPath('/draco/');
  draco.preload();

  const gltfLoader = new GLTFLoader(manager);
  gltfLoader.setDRACOLoader(draco);
  const fbxLoader = new FBXLoader(manager);
  fbxLoader.setResourcePath('/models/');
  const objLoader = new OBJLoader(manager);

  const totalAssets = 66;
  let completedAssets = 0;

  const markDone = () => {
    onConnectionStateChange?.(false);
    completedAssets += 1;
    onProgress?.(completedAssets, totalAssets);
  };

  const loadGltfOne = async (url: string) => {
    while (true) {
      try {
        const gltf = await gltfLoader.loadAsync(url);
        markDone();
        return gltf;
      } catch {
        if (typeof caches !== 'undefined') {
          try {
            const match = await caches.match(url);
            if (match && match.ok) {
              const buf = await match.arrayBuffer();
              const gltf = await gltfLoader.parseAsync(buf, '');
              markDone();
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

  const loadFbxOne = async (url: string): Promise<THREE.Group> => {
    while (true) {
      try {
        const grp = await fbxLoader.loadAsync(url);
        markDone();
        return grp;
      } catch {
        if (typeof caches !== 'undefined') {
          try {
            const match = await caches.match(url);
            if (match && match.ok) {
              const buf = await match.arrayBuffer();
              const grp = fbxLoader.parse(buf, '/models/');
              markDone();
              return grp;
            }
          } catch {
            // Fall through to retry
          }
        }
        await waitForConnectionRestore();
        await new Promise<void>((r) => window.setTimeout(r, 450));
      }
    }
  };

  // Preserve reference to objLoader for external OBJ parsing helpers when needed
  void objLoader;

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
    phBoulderGltf,
    phRockFaceGltf,
    phRockMossGltf,
    phStoneGltf,
    phDesertRockGltf,
    phRock07Gltf,
    phFernGltf,
    phDeadLogGltf,
    phStumpGltf,
    phQuiverTreeGltf,
    phOilBarrelGltf,
    phPropaneTankGltf,
    phLpgTankGltf,
    phOilPipesGltf,
    phCraneGltf,
    phGeneratorGltf,
    phFactoryFacadeGltf,
    phApartmentFacadeGltf,
    phBarrierGltf,
    phSofaGltf,
    phArmchairGltf,
    phTableGltf,
    phShelfGltf,
    building3StoryGltf,
    building4StoryGltf,
    building6StoryGltf,
    houseBalconyGltf,
    houseGableGltf,
    houseSideGltf,
    storeSign2StoryGltf,
    villageHouse1Gltf,
    villageHouse2Gltf,
    fbxOilDrumGroup,
    fbxWoodenCrateGroup,
  ] = await Promise.all([
    loadGltfOne('/models/tree_common.glb'),
    loadGltfOne('/models/tree_oak.glb'),
    loadGltfOne('/models/tree_birch.glb'),
    loadGltfOne('/models/palm_tree.glb'),
    loadGltfOne('/models/bush_green.glb'),
    loadGltfOne('/models/bush_berries.glb'),
    loadGltfOne('/models/fence_urban.glb'),
    loadGltfOne('/models/fence_wood.glb'),
    loadGltfOne('/models/rock_boulder.glb'),
    loadGltfOne('/models/streetlight_double.glb'),
    loadGltfOne('/models/traffic_light.glb'),
    loadGltfOne('/models/sign_stop.glb'),
    loadGltfOne('/models/gas_can.glb'),
    loadGltfOne('/models/trashcan.glb'),
    loadGltfOne('/models/person_walk.glb'),
    loadGltfOne('/models/person_worker.glb'),
    loadGltfOne('/models/person_casual.glb'),
    loadGltfOne('/models/gh_house_2story.glb'),
    loadGltfOne('/models/gh_townhouse.glb'),
    loadGltfOne('/models/gh_apartment.glb'),
    loadGltfOne('/models/gh_skyscraper.glb'),
    loadGltfOne('/models/gh_modern_house.glb'),
    loadGltfOne('/models/gh_villa.glb'),
    loadGltfOne('/models/gh_mall.glb'),
    loadGltfOne('/models/gh_chalet.glb'),
    loadGltfOne('/models/gh_desert_villa.glb'),
    loadGltfOne('/models/gh_snow_pine.glb'),
    loadGltfOne('/models/gh_iceberg.glb'),
    loadGltfOne('/models/gh_cactus.glb'),
    loadGltfOne('/models/gh_desert_rock.glb'),
    loadGltfOne('/models/gh_bush.glb'),
    loadGltfOne('/models/gh_bridge.glb'),
    loadGltfOne('/models/ph_boulder.glb'),
    loadGltfOne('/models/ph_rock_face.glb'),
    loadGltfOne('/models/ph_rock_moss.glb'),
    loadGltfOne('/models/ph_stone.glb'),
    loadGltfOne('/models/ph_desert_rock.glb'),
    loadGltfOne('/models/ph_rock_07.glb'),
    loadGltfOne('/models/ph_fern.glb'),
    loadGltfOne('/models/ph_dead_log.glb'),
    loadGltfOne('/models/ph_stump.glb'),
    loadGltfOne('/models/ph_quiver_tree.glb'),
    loadGltfOne('/models/ph_oil_barrel.glb'),
    loadGltfOne('/models/ph_propane_tank.glb'),
    loadGltfOne('/models/ph_lpg_tank.glb'),
    loadGltfOne('/models/ph_oil_pipes.glb'),
    loadGltfOne('/models/ph_crane.glb'),
    loadGltfOne('/models/ph_generator.glb'),
    loadGltfOne('/models/ph_factory_facade.glb'),
    loadGltfOne('/models/ph_apartment_facade.glb'),
    loadGltfOne('/models/ph_barrier.glb'),
    loadGltfOne('/models/ph_sofa.glb'),
    loadGltfOne('/models/ph_armchair.glb'),
    loadGltfOne('/models/ph_table.glb'),
    loadGltfOne('/models/ph_shelf.glb'),
    loadGltfOne('/models/building_3story.glb'),
    loadGltfOne('/models/building_4story.glb'),
    loadGltfOne('/models/building_6story.glb'),
    loadGltfOne('/models/house_balcony.glb'),
    loadGltfOne('/models/house_gable.glb'),
    loadGltfOne('/models/house_side.glb'),
    loadGltfOne('/models/store_sign_2story.glb'),
    loadGltfOne('/models/village_house_1.glb'),
    loadGltfOne('/models/village_house_2.glb'),
    loadFbxOne('/models/fbx_oil_drum.fbx'),
    loadFbxOne('/models/fbx_wooden_crate.fbx'),
  ]);

  draco.dispose();

  const trees = [
    normalizeStaticModel(treeCommon.scene, 21.0, 0.14),
    normalizeStaticModel(treeOak.scene, 23.0, 0.14),
    normalizeStaticModel(treeBirch.scene, 24.5, 0.14),
  ];

  const normPalm = normalizeStaticModel(palmTree.scene, 20.5, 0.16);

  // Larger, fuller roadside and yard bushes
  const bushes = [
    normalizeStaticModel(bushGreen.scene, 4.6, 0.16),
    normalizeStaticModel(bushBerries.scene, 4.8, 0.16),
  ];

  const normFenceUrban = normalizeStaticModel(fenceUrban.scene, 2.3, 0.25);
  const normFenceWood = normalizeStaticModel(fenceWood.scene, 1.4, 0.16);
  const normRockBoulder = normalizeStaticModel(rockBoulder.scene, 3.2, 0.16);
  const normStreetlight = normalizeStaticModel(streetlight.scene, 8.2, 0.35);
  const normTrafficLight = normalizeStaticModel(trafficLight.scene, 6.2, 0.35);
  const normSignStop = normalizeStaticModel(signStop.scene, 3.4, 0.3);
  const normGasCan = normalizeStaticModel(gasCan.scene, 0.65, 0.25);
  const normTrashcan = normalizeStaticModel(trashcan.scene, 1.05, 0.25);

  // Normalized Real CC0 GitHub GLB Models at Grand CPM+ Scale
  const ghHouse2Story = normalizeStaticModel(ghHouse2StoryGltf.scene, 19.5, 0.26);
  const ghTownhouse = normalizeStaticModel(ghTownhouseGltf.scene, 25.0, 0.26);
  const ghApartment = normalizeStaticModel(ghApartmentGltf.scene, 52.0, 0.28);
  const ghSkyscraper = normalizeStaticModel(ghSkyscraperGltf.scene, 112.0, 0.34);
  const ghModernHouse = normalizeStaticModel(ghModernHouseGltf.scene, 18.0, 0.26);
  const ghVilla = normalizeStaticModel(ghVillaGltf.scene, 18.5, 0.26);
  const ghMall = normalizeStaticModel(ghMallGltf.scene, 28.0, 0.28);
  const ghChalet = normalizeStaticModel(ghChaletGltf.scene, 19.5, 0.24);
  const ghDesertVilla = normalizeStaticModel(ghDesertVillaGltf.scene, 18.5, 0.24);
  const ghSnowPine = normalizeStaticModel(ghSnowPineGltf.scene, 24.0, 0.18);
  const ghIceberg = normalizeStaticModel(ghIcebergGltf.scene, 32.0, 0.28);
  const ghCactus = normalizeStaticModel(ghCactusGltf.scene, 9.2, 0.16);
  const ghDesertRock = normalizeStaticModel(ghDesertRockGltf.scene, 8.2, 0.18);
  const ghBush = normalizeStaticModel(ghBushGltf.scene, 5.6, 0.16);
  const ghBridge = normalizeStaticModel(ghBridgeGltf.scene, 42.0, 0.3);

  // Normalized Photorealistic Poly Haven GLB & Binary FBX Models
  const phBoulder = normalizeStaticModel(phBoulderGltf.scene, 5.5, 0.18);
  const phRockFace = normalizeStaticModel(phRockFaceGltf.scene, 14.0, 0.18);
  const phRockMoss = normalizeStaticModel(phRockMossGltf.scene, 7.5, 0.16);
  const phStone = normalizeStaticModel(phStoneGltf.scene, 2.2, 0.18);
  const phDesertRock = normalizeStaticModel(phDesertRockGltf.scene, 6.5, 0.18);
  const phRock07 = normalizeStaticModel(phRock07Gltf.scene, 3.2, 0.18);
  const phFern = normalizeStaticModel(phFernGltf.scene, 3.2, 0.15);
  const phDeadLog = normalizeStaticModel(phDeadLogGltf.scene, 2.6, 0.14);
  const phStump = normalizeStaticModel(phStumpGltf.scene, 2.2, 0.14);
  const phQuiverTree = normalizeStaticModel(phQuiverTreeGltf.scene, 9.5, 0.16);
  const phOilBarrel = normalizeStaticModel(phOilBarrelGltf.scene, 1.45, 0.3);
  const phPropaneTank = normalizeStaticModel(phPropaneTankGltf.scene, 2.2, 0.32);
  const phLpgTank = normalizeStaticModel(phLpgTankGltf.scene, 1.8, 0.32);
  const phOilPipes = normalizeStaticModel(phOilPipesGltf.scene, 4.5, 0.28);
  const phCrane = normalizeStaticModel(phCraneGltf.scene, 14.0, 0.26);
  const phGenerator = normalizeStaticModel(phGeneratorGltf.scene, 2.4, 0.26);
  const phFactoryFacade = normalizeStaticModel(phFactoryFacadeGltf.scene, 32.0, 0.24);
  const phApartmentFacade = normalizeStaticModel(phApartmentFacadeGltf.scene, 34.0, 0.26);
  const phBarrier = normalizeStaticModel(phBarrierGltf.scene, 1.35, 0.22);
  const phSofa = normalizeStaticModel(phSofaGltf.scene, 0.95, 0.22);
  const phArmchair = normalizeStaticModel(phArmchairGltf.scene, 1.05, 0.22);
  const phTable = normalizeStaticModel(phTableGltf.scene, 0.85, 0.22);
  const phShelf = normalizeStaticModel(phShelfGltf.scene, 2.2, 0.22);

  // Architectural Multi-Story Urban & Residential GLBs
  const building3Story = normalizeStaticModel(building3StoryGltf.scene, 24.0, 0.26);
  const building4Story = normalizeStaticModel(building4StoryGltf.scene, 30.0, 0.28);
  const building6Story = normalizeStaticModel(building6StoryGltf.scene, 46.0, 0.3);
  const houseBalcony = normalizeStaticModel(houseBalconyGltf.scene, 18.5, 0.25);
  const houseGable = normalizeStaticModel(houseGableGltf.scene, 15.5, 0.25);
  const houseSide = normalizeStaticModel(houseSideGltf.scene, 18.0, 0.25);
  const storeSign2Story = normalizeStaticModel(storeSign2StoryGltf.scene, 20.0, 0.26);
  const villageHouse1 = normalizeStaticModel(villageHouse1Gltf.scene, 20.0, 0.25);
  const villageHouse2 = normalizeStaticModel(villageHouse2Gltf.scene, 21.0, 0.25);

  const fbxOilDrum = normalizeStaticModel(fbxOilDrumGroup, 1.45, 0.3, 0xb91c1c);
  const fbxWoodenCrate = normalizeStaticModel(fbxWoodenCrateGroup, 1.6, 0.2);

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

  const allStatic = [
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
    phBoulder,
    phRockFace,
    phRockMoss,
    phStone,
    phDesertRock,
    phRock07,
    phFern,
    phDeadLog,
    phStump,
    phQuiverTree,
    phOilBarrel,
    phPropaneTank,
    phLpgTank,
    phOilPipes,
    phCrane,
    phGenerator,
    phFactoryFacade,
    phApartmentFacade,
    phBarrier,
    phSofa,
    phArmchair,
    phTable,
    phShelf,
    building3Story,
    building4Story,
    building6Story,
    houseBalcony,
    houseGable,
    houseSide,
    storeSign2Story,
    villageHouse1,
    villageHouse2,
    fbxOilDrum,
    fbxWoodenCrate,
  ];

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
    phBoulder,
    phRockFace,
    phRockMoss,
    phStone,
    phDesertRock,
    phRock07,
    phFern,
    phDeadLog,
    phStump,
    phQuiverTree,
    phOilBarrel,
    phPropaneTank,
    phLpgTank,
    phOilPipes,
    phCrane,
    phGenerator,
    phFactoryFacade,
    phApartmentFacade,
    phBarrier,
    phSofa,
    phArmchair,
    phTable,
    phShelf,
    building3Story,
    building4Story,
    building6Story,
    houseBalcony,
    houseGable,
    houseSide,
    storeSign2Story,
    villageHouse1,
    villageHouse2,
    fbxOilDrum,
    fbxWoodenCrate,
    dispose: () => {
      [...allStatic, walkerPerson.scene, workerPerson.scene, casualPerson.scene].forEach(
        disposeHierarchy,
      );
    },
  };
}
