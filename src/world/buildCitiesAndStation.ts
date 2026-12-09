import * as THREE from 'three';
import type { WorldAssetBundle } from './glbAssetPool';
import { buildInstancedFromGroup, type ModelTransform } from './instancingUtils';
import { buildLosSantosAssetKit } from './losSantosArchitecture';
import type { WorldTextureSet } from './proceduralTextures';
import {
  ALL_CURVED_ROADS,
  BLUE_ISLAND,
  CUSTOM_DISTRICTS,
  DEEP_FOREST_STATE,
  DESERT_STATE,
  distanceToRiver,
  GLACIER_STATE,
  HARBOR_STATE,
  HIGHWAY_WIDTH,
  isInCustomDistrict,
  isInDeepForestState,
  isInDesertState,
  isInGlacierState,
  isInOilRefineryState,
  isOnPavedSurface,
  OIL_REFINERY_STATE,
  RIVER_CURVE_SAMPLES,
  sanAndreasCoastRadius,
  terrainHeightAt,
  VESPUCCI_CURVE_SAMPLES,
  VINEWOOD_CURVE_SAMPLES,
} from './worldLayout';

export interface CitiesAndNatureHandle {
  root: THREE.Group;
  towerMaterial: THREE.MeshStandardMaterial;
  streetLampGlowMaterial: THREE.MeshStandardMaterial;
  stationGlowMaterial: THREE.MeshStandardMaterial;
  windowGlowMaterial: THREE.MeshStandardMaterial;
  updateDynamic: (dt: number, elapsed: number, camX: number, camZ: number) => void;
  dispose: () => void;
}

const SECTOR_SIZE = 2400;

interface SectorEntry {
  group: THREE.Group;
  centerX: number;
  centerZ: number;
}

function buildProceduralRealTree(textures: WorldTextureSet): {
  trunkGeo: THREE.BufferGeometry;
  trunkMat: THREE.MeshStandardMaterial;
  crownGeo: THREE.BufferGeometry;
  crownMat: THREE.MeshStandardMaterial;
} {
  const trunkPoints = [
    new THREE.Vector2(0.75, 0),
    new THREE.Vector2(0.52, 2.2),
    new THREE.Vector2(0.38, 6.2),
    new THREE.Vector2(0.26, 10.5),
    new THREE.Vector2(0.11, 14.2),
  ];
  const trunkGeo = new THREE.LatheGeometry(trunkPoints, 9);
  const trunkMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.12,
  });

  const clusterSpecs = [
    { x: 0, y: 15.8, z: 0, rx: 4.5, ry: 3.6, rz: 4.5 },
    { x: -2.6, y: 13.0, z: 1.5, rx: 3.1, ry: 2.7, rz: 3.1 },
    { x: 2.7, y: 13.2, z: -1.4, rx: 3.2, ry: 2.8, rz: 3.2 },
    { x: 0.6, y: 12.4, z: 2.7, rx: 2.8, ry: 2.5, rz: 2.8 },
    { x: -0.9, y: 13.4, z: -2.5, rx: 2.9, ry: 2.6, rz: 2.9 },
    { x: 0.15, y: 18.6, z: 0.15, rx: 2.9, ry: 2.7, rz: 2.9 },
  ];

  const baseSphere = new THREE.DodecahedronGeometry(1, 1);
  const posList: number[] = [];
  const normList: number[] = [];
  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();

  const nonIdx = baseSphere.toNonIndexed();
  const srcPos = nonIdx.attributes.position;
  const srcNorm = nonIdx.attributes.normal;

  for (const c of clusterSpecs) {
    for (let i = 0; i < srcPos.count; i++) {
      tmpPos.fromBufferAttribute(srcPos, i);
      const bump =
        1 +
        0.16 * Math.sin(tmpPos.x * 5.2 + c.x) * Math.cos(tmpPos.z * 4.7 + c.z);
      posList.push(
        tmpPos.x * c.rx * bump + c.x,
        tmpPos.y * c.ry * bump + c.y,
        tmpPos.z * c.rz * bump + c.z,
      );
      tmpNorm.fromBufferAttribute(srcNorm, i);
      normList.push(tmpNorm.x, tmpNorm.y, tmpNorm.z);
    }
  }
  baseSphere.dispose();
  nonIdx.dispose();

  const crownGeo = new THREE.BufferGeometry();
  crownGeo.setAttribute('position', new THREE.Float32BufferAttribute(posList, 3));
  crownGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normList, 3));
  crownGeo.computeVertexNormals();
  crownGeo.computeBoundingSphere();

  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.15,
  });

  return { trunkGeo, trunkMat, crownGeo, crownMat };
}

function createSoftParticleSprite(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.42, 'rgba(255, 255, 255, 0.72)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function hash01(a: number, b: number, salt: number): number {
  const v = Math.sin(a * 12.9898 + b * 78.233 + salt * 45.164) * 43758.5453;
  return Math.abs(v) % 1;
}

export function buildCitiesAndStation(
  assets: WorldAssetBundle,
  textures: WorldTextureSet,
  isSoftwareGl: boolean,
): CitiesAndNatureHandle {
  const isIOS =
    typeof navigator !== 'undefined' &&
    (/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const isMobile =
    isIOS ||
    (typeof navigator !== 'undefined' && /Mobi|Android/i.test(navigator.userAgent));

  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const lsKit = buildLosSantosAssetKit(textures);
  disposables.push(lsKit);

  const windTimeUniform = { value: 0 };
  const windPatchedMats = new Set<string>();
  const applyWindBreezeShader = (
    mat: THREE.Material | null | undefined,
    swayAmp: number,
    heightFloor: number,
  ) => {
    if (!mat || windPatchedMats.has(mat.uuid)) return;
    windPatchedMats.add(mat.uuid);
    const cacheTag = `wind-breeze-${swayAmp.toFixed(3)}-${heightFloor.toFixed(2)}`;
    mat.customProgramCacheKey = () => cacheTag;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uWindTime;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float windMask = clamp((transformed.y - ${heightFloor.toFixed(2)}) * 0.48, 0.0, 2.4);
          vec3 wBase = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          #ifdef USE_INSTANCING
            wBase = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          #endif
          float windGust = sin(uWindTime * 1.9 + wBase.x * 0.075 + wBase.z * 0.055 + transformed.y * 0.38);
          float crossGust = cos(uWindTime * 1.35 + wBase.z * 0.085 - wBase.x * 0.045);
          transformed.x += (windGust * 0.72 + crossGust * 0.28) * ${swayAmp.toFixed(4)} * windMask;
          transformed.z += (crossGust * 0.68 + windGust * 0.24) * ${swayAmp.toFixed(4)} * windMask;`,
        );
    };
    mat.needsUpdate = true;
  };

  // Breeze sway on California palm fronds, bushes, ferns & tree foliage
  applyWindBreezeShader(lsKit.palmFrondMaterial, 0.095, 0.25);
  const attachGroupWind = (grp: THREE.Group, swayAmp: number, heightFloor: number, foliageOnly: boolean) => {
    grp.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const m = obj as THREE.Mesh;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mat) => {
        if (!mat) return;
        if (foliageOnly) {
          const nameHint = `${m.name} ${mat.name}`.toLowerCase();
          if (/trunk|bark|wood|stem|pot/.test(nameHint)) return;
        }
        applyWindBreezeShader(mat, swayAmp, heightFloor);
      });
    });
  };
  assets.trees.forEach((t) => attachGroupWind(t, 0.065, 5.8, true));
  assets.bushes.forEach((b) => attachGroupWind(b, 0.085, 0.25, false));
  attachGroupWind(assets.ghBush, 0.085, 0.28, false);
  attachGroupWind(assets.phFern, 0.095, 0.16, false);

  const towerMaterial = new THREE.MeshStandardMaterial({
    map: textures.towerFacadeMap,
    emissiveMap: textures.towerWindowEmissive,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.08,
    roughness: 0.34,
    metalness: 0.45,
    envMapIntensity: 0.42,
  });
  const streetLampGlowMaterial = lsKit.streetBulbGlowMaterial;
  const stationGlowMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffedd5,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  });
  disposables.push(towerMaterial, stationGlowMaterial);

  // Spatial Sector Grid (2400m x 2400m) for instant frustum + distance culling across 26.4 km!
  const sectors = new Map<string, SectorEntry>();
  const getSectorGroup = (x: number, z: number): THREE.Group => {
    const sx = Math.floor(x / SECTOR_SIZE);
    const sz = Math.floor(z / SECTOR_SIZE);
    const key = `${sx}_${sz}`;
    let entry = sectors.get(key);
    if (!entry) {
      const group = new THREE.Group();
      group.name = `sector_${key}`;
      const centerX = (sx + 0.5) * SECTOR_SIZE;
      const centerZ = (sz + 0.5) * SECTOR_SIZE;
      root.add(group);
      entry = { group, centerX, centerZ };
      sectors.set(key, entry);
    }
    return entry.group;
  };

  const sectorLists = new Map<string, Map<string, ModelTransform[]>>();
  const pushToSectorQueue = (
    bucketId: string,
    t: ModelTransform,
  ) => {
    const sx = Math.floor(t.x / SECTOR_SIZE);
    const sz = Math.floor(t.z / SECTOR_SIZE);
    const sKey = `${sx}_${sz}`;
    // Ensure sector group exists
    getSectorGroup(t.x, t.z);
    let bucketMap = sectorLists.get(sKey);
    if (!bucketMap) {
      bucketMap = new Map();
      sectorLists.set(sKey, bucketMap);
    }
    let arr = bucketMap.get(bucketId);
    if (!arr) {
      arr = [];
      bucketMap.set(bucketId, arr);
    }
    arr.push(t);
  };

  const pushInst = (id: string, t: ModelTransform) => pushToSectorQueue(id, t);

  // Register template lookup for emitting all chunked GPU InstancedMeshes cleanly
  const templateRegistry: Record<
    string,
    { template: THREE.Group; castShadow: boolean; receiveShadow: boolean }
  > = {
    tree_0: { template: assets.trees[0], castShadow: false, receiveShadow: false },
    tree_1: { template: assets.trees[1], castShadow: false, receiveShadow: false },
    tree_2: { template: assets.trees[2], castShadow: false, receiveShadow: false },
    bush_0: { template: assets.bushes[0], castShadow: false, receiveShadow: false },
    bush_1: { template: assets.bushes[1], castShadow: false, receiveShadow: false },
    palm: { template: lsKit.californiaPalm, castShadow: !isSoftwareGl, receiveShadow: true },
    pole: { template: lsKit.flutedStreetPole, castShadow: !isSoftwareGl, receiveShadow: true },
    doubleLight: { template: assets.streetlight, castShadow: !isSoftwareGl, receiveShadow: false },
    wireNet: { template: lsKit.streetWireNet, castShadow: false, receiveShadow: true },
    gantry: { template: lsKit.highwayGantry, castShadow: !isSoftwareGl, receiveShadow: true },
    hydrant: { template: lsKit.fireHydrant, castShadow: false, receiveShadow: true },
    utilPole: { template: lsKit.utilityPole, castShadow: !isSoftwareGl, receiveShadow: true },
    rockBoulder: { template: assets.rockBoulder, castShadow: false, receiveShadow: true },
    fenceUrban: { template: assets.fenceUrban, castShadow: false, receiveShadow: false },
    fenceWood: { template: assets.fenceWood, castShadow: false, receiveShadow: true },
    trafficLight: { template: assets.trafficLight, castShadow: false, receiveShadow: false },
    signStop: { template: assets.signStop, castShadow: false, receiveShadow: false },
    trashcan: { template: assets.trashcan, castShadow: false, receiveShadow: false },
    ghHouse2Story: { template: assets.ghHouse2Story, castShadow: !isSoftwareGl, receiveShadow: true },
    ghTownhouse: { template: assets.ghTownhouse, castShadow: !isSoftwareGl, receiveShadow: true },
    ghApartment: { template: assets.ghApartment, castShadow: !isSoftwareGl, receiveShadow: true },
    ghSkyscraper: { template: assets.ghSkyscraper, castShadow: !isSoftwareGl, receiveShadow: true },
    ghModernHouse: { template: assets.ghModernHouse, castShadow: !isSoftwareGl, receiveShadow: true },
    ghVilla: { template: assets.ghVilla, castShadow: !isSoftwareGl, receiveShadow: true },
    ghMall: { template: assets.ghMall, castShadow: !isSoftwareGl, receiveShadow: true },
    ghChalet: { template: assets.ghChalet, castShadow: !isSoftwareGl, receiveShadow: true },
    ghDesertVilla: { template: assets.ghDesertVilla, castShadow: !isSoftwareGl, receiveShadow: true },
    ghSnowPine: { template: assets.ghSnowPine, castShadow: false, receiveShadow: true },
    ghIceberg: { template: assets.ghIceberg, castShadow: !isSoftwareGl, receiveShadow: true },
    ghCactus: { template: assets.ghCactus, castShadow: false, receiveShadow: true },
    ghDesertRock: { template: assets.ghDesertRock, castShadow: false, receiveShadow: true },
    ghBush: { template: assets.ghBush, castShadow: false, receiveShadow: false },
    ghBridge: { template: assets.ghBridge, castShadow: !isSoftwareGl, receiveShadow: true },
    // High-Quality Photorealistic Poly Haven & FBX Models
    phBoulder: { template: assets.phBoulder, castShadow: !isSoftwareGl, receiveShadow: true },
    phRockFace: { template: assets.phRockFace, castShadow: !isSoftwareGl, receiveShadow: true },
    phRockMoss: { template: assets.phRockMoss, castShadow: !isSoftwareGl, receiveShadow: true },
    phStone: { template: assets.phStone, castShadow: false, receiveShadow: true },
    phDesertRock: { template: assets.phDesertRock, castShadow: !isSoftwareGl, receiveShadow: true },
    phRock07: { template: assets.phRock07, castShadow: false, receiveShadow: true },
    phFern: { template: assets.phFern, castShadow: false, receiveShadow: true },
    phDeadLog: { template: assets.phDeadLog, castShadow: !isSoftwareGl, receiveShadow: true },
    phStump: { template: assets.phStump, castShadow: !isSoftwareGl, receiveShadow: true },
    phQuiverTree: { template: assets.phQuiverTree, castShadow: false, receiveShadow: true },
    phOilBarrel: { template: assets.phOilBarrel, castShadow: !isSoftwareGl, receiveShadow: true },
    phPropaneTank: { template: assets.phPropaneTank, castShadow: !isSoftwareGl, receiveShadow: true },
    phLpgTank: { template: assets.phLpgTank, castShadow: !isSoftwareGl, receiveShadow: true },
    phOilPipes: { template: assets.phOilPipes, castShadow: !isSoftwareGl, receiveShadow: true },
    phCrane: { template: assets.phCrane, castShadow: !isSoftwareGl, receiveShadow: true },
    phGenerator: { template: assets.phGenerator, castShadow: !isSoftwareGl, receiveShadow: true },
    phFactoryFacade: { template: assets.phFactoryFacade, castShadow: !isSoftwareGl, receiveShadow: true },
    phApartmentFacade: { template: assets.phApartmentFacade, castShadow: !isSoftwareGl, receiveShadow: true },
    phBarrier: { template: assets.phBarrier, castShadow: false, receiveShadow: true },
    phSofa: { template: assets.phSofa, castShadow: false, receiveShadow: true },
    phArmchair: { template: assets.phArmchair, castShadow: false, receiveShadow: true },
    phTable: { template: assets.phTable, castShadow: false, receiveShadow: true },
    phShelf: { template: assets.phShelf, castShadow: false, receiveShadow: true },
    building3Story: { template: assets.building3Story, castShadow: !isSoftwareGl, receiveShadow: true },
    building4Story: { template: assets.building4Story, castShadow: !isSoftwareGl, receiveShadow: true },
    building6Story: { template: assets.building6Story, castShadow: !isSoftwareGl, receiveShadow: true },
    houseBalcony: { template: assets.houseBalcony, castShadow: !isSoftwareGl, receiveShadow: true },
    houseGable: { template: assets.houseGable, castShadow: !isSoftwareGl, receiveShadow: true },
    houseSide: { template: assets.houseSide, castShadow: !isSoftwareGl, receiveShadow: true },
    storeSign2Story: { template: assets.storeSign2Story, castShadow: !isSoftwareGl, receiveShadow: true },
    villageHouse1: { template: assets.villageHouse1, castShadow: !isSoftwareGl, receiveShadow: true },
    villageHouse2: { template: assets.villageHouse2, castShadow: !isSoftwareGl, receiveShadow: true },
    lsHouse0: { template: lsKit.coastalHouses[0], castShadow: !isSoftwareGl, receiveShadow: true },
    lsHouse1: { template: lsKit.coastalHouses[1], castShadow: !isSoftwareGl, receiveShadow: true },
    lsHouse2: { template: lsKit.coastalHouses[2], castShadow: !isSoftwareGl, receiveShadow: true },
    lsHouse3: { template: lsKit.coastalHouses[3], castShadow: !isSoftwareGl, receiveShadow: true },
    fbxOilDrum: { template: assets.fbxOilDrum, castShadow: !isSoftwareGl, receiveShadow: true },
    fbxWoodenCrate: { template: assets.fbxWoodenCrate, castShadow: !isSoftwareGl, receiveShadow: true },
    gtaStore: { template: lsKit.gtaCornerStorefront, castShadow: !isSoftwareGl, receiveShadow: true },
    tireStack: { template: lsKit.tireStackBarrier, castShadow: false, receiveShadow: true },
    yellowCrossSign: { template: lsKit.yellowCrossSign, castShadow: false, receiveShadow: false },
  };

  const powerLinePolylines: Array<Array<[number, number, number]>> = [];
  const procTrunkTransforms: ModelTransform[] = [];
  const procCrownTransforms: ModelTransform[] = [];
  const foliagePalette = [0x3b6324, 0x4b742b, 0x2f531e, 0x597d31, 0x436827];

  // ============================================================================
  // 1. STREETLIGHTS, WIRE NETS, GANTRIES & ARRANGED EXPRESSWAY / RING TREES
  // ============================================================================
  const hwHalf = HIGHWAY_WIDTH * 0.5; // 28m
  const poleOff = hwHalf + 2.8; // 30.8m
  const netOff = hwHalf + 4.4; // 32.4m
  const fenceOff = hwHalf + 5.2; // 33.2m
  const treeOff = hwHalf + 9.4; // 37.4m

  // Vespucci Coastal Boulevard palms, fluted poles, hydrants & power lines
  const vespucciWirePts: Array<[number, number, number]> = [];
  for (let i = 4; i < VESPUCCI_CURVE_SAMPLES.length - 4; i += 3) {
    const s = VESPUCCI_CURVE_SAMPLES[i];
    const len = Math.hypot(s.tx, s.tz) || 1;
    const nx = -s.tz / len;
    const nz = s.tx / len;
    const roadYaw = Math.atan2(s.tx, s.tz);

    if (i % 6 === 0) {
      const px = s.x + nx * 18.2;
      const pz = s.z + nz * 18.2;
      const py = 0.42;
      pushInst('pole', { x: px, y: py, z: pz, rotY: roadYaw - Math.PI / 2, scale: 1.0 });
      pushInst('hydrant', { x: px + s.tx * 1.1, y: py, z: pz + s.tz * 1.1, rotY: 0, scale: 1.0 });

      const palmX = s.x - nx * 21.5;
      const palmZ = s.z - nz * 21.5;
      if (!isInCustomDistrict(palmX, palmZ, 4)) {
        pushInst('palm', { x: palmX, y: 0.42, z: palmZ, rotY: i * 0.7, scale: 1.0 + (i % 3) * 0.12 });
      }

      const upX = s.x - nx * 23.0;
      const upZ = s.z - nz * 23.0;
      if (!isInCustomDistrict(upX, upZ, 4)) {
        pushInst('utilPole', { x: upX, y: 0.42, z: upZ, rotY: roadYaw, scale: 1.0 });
        vespucciWirePts.push([upX, 0.42, upZ]);
      }
    }
  }
  if (vespucciWirePts.length > 1) powerLinePolylines.push(vespucciWirePts);

  for (let i = 4; i < VINEWOOD_CURVE_SAMPLES.length - 4; i += 4) {
    const s = VINEWOOD_CURVE_SAMPLES[i];
    const len = Math.hypot(s.tx, s.tz) || 1;
    const nx = -s.tz / len;
    const nz = s.tx / len;
    const px = s.x - nx * 19.5;
    const pz = s.z - nz * 19.5;
    if (!isInCustomDistrict(px, pz, 4)) {
      pushInst('palm', { x: px, y: 0.4, z: pz, rotY: i * 1.1, scale: 1.08 });
    }
  }

  ALL_CURVED_ROADS.forEach((cr, crIdx) => {
    for (let i = 0; i < cr.samples.length; i += 8) {
      const s = cr.samples[i];
      const len = Math.hypot(s.tx, s.tz) || 1;
      const nx = -s.tz / len;
      const nz = s.tx / len;
      const roadYaw = Math.atan2(s.tx, s.tz);
      const bx = s.x - nx * (cr.width * 0.5 + cr.sidewalk + 2.4);
      const bz = s.z - nz * (cr.width * 0.5 + cr.sidewalk + 2.4);
      if ((i + crIdx) % 2 === 0 && !isInCustomDistrict(bx, bz, 4)) {
        pushInst('palm', { x: bx, y: 0.36, z: bz, rotY: i * 0.6, scale: 1.02 + (i % 3) * 0.1 });
      }
      const lx = s.x + nx * (cr.width * 0.5 + 1.8);
      const lz = s.z + nz * (cr.width * 0.5 + 1.8);
      if (!isInCustomDistrict(lx, lz, 4)) {
        pushInst('pole', { x: lx, y: 0.36, z: lz, rotY: roadYaw - Math.PI / 2, scale: 1.0 });
      }
    }
  });

  // Main Cross-Continent E-W Expressway ([-9800, 9800], 56m wide)
  const ewNorthWires: Array<[number, number, number]> = [];
  const ewSouthWires: Array<[number, number, number]> = [];
  for (let hx = -9800; hx <= 9800; hx += 96) {
    if (Math.abs(hx) < 190) continue;
    const dRiv = distanceToRiver(hx, 0);
    if (dRiv < 260) continue; // Overpass/River Bridge zone
    const crossesRoad = isOnPavedSurface(hx, -44, 0) || isOnPavedSurface(hx, 44, 0);

    if (!crossesRoad && !isInCustomDistrict(hx, -poleOff, 4)) {
      pushInst('pole', { x: hx, y: 0.24, z: -poleOff, rotY: -Math.PI / 2, scale: 1.08 });
    }
    if (!crossesRoad && !isInCustomDistrict(hx, poleOff, 4)) {
      pushInst('pole', { x: hx, y: 0.24, z: poleOff, rotY: Math.PI / 2, scale: 1.08 });
    }
    if (!crossesRoad && !isInCustomDistrict(hx, 0, 6)) {
      pushInst('doubleLight', { x: hx, y: 0.55, z: 0, rotY: Math.PI / 2, scale: 1.15 });
    }
    if (Math.abs(hx) <= 2800 && !crossesRoad) {
      if (!isInCustomDistrict(hx, -35.8, 3)) {
        pushInst('utilPole', { x: hx, y: 0.24, z: -35.8, rotY: Math.PI / 2, scale: 1.06 });
        ewNorthWires.push([hx, 0.24, -35.8]);
      }
      if (!isInCustomDistrict(hx, 35.8, 3)) {
        pushInst('utilPole', { x: hx, y: 0.24, z: 35.8, rotY: Math.PI / 2, scale: 1.06 });
        ewSouthWires.push([hx, 0.24, 35.8]);
      }
      if (Math.abs(hx) % 288 < 96) {
        pushInst('yellowCrossSign', { x: hx + 18, y: 0.42, z: -29.2, rotY: -Math.PI / 2, scale: 1.08 });
        pushInst('yellowCrossSign', { x: hx - 18, y: 0.42, z: 29.2, rotY: Math.PI / 2, scale: 1.08 });
      }
    }
    if (Math.abs(hx) < 3600 && !crossesRoad && !isInCustomDistrict(hx, -fenceOff, 4)) {
      pushInst('fenceUrban', { x: hx, y: 0.2, z: -fenceOff, rotY: 0, scale: 1.35 });
      pushInst('fenceUrban', { x: hx, y: 0.2, z: fenceOff, rotY: 0, scale: 1.35 });
    }

    if (Math.abs(hx) % 192 < 96) {
      [-treeOff, treeOff].forEach((tz, sIdx) => {
        if (
          !isOnPavedSurface(hx, tz, 4) &&
          !isInCustomDistrict(hx, tz, 10) &&
          Math.abs(terrainHeightAt(hx, tz)) < 1.5
        ) {
          if (isInDesertState(hx, tz) || Math.abs(hx) % 384 < 192) {
            pushInst('palm', { x: hx, y: 0, z: tz, rotY: hx * 0.12 + sIdx, scale: 1.14 });
          } else {
            pushInst(`tree_${(Math.abs(hx) + sIdx) % 3}`, {
              x: hx,
              y: 0,
              z: tz,
              rotY: hx * 0.18,
              scale: 1.08,
            });
          }
        }
      });
    }
  }
  if (ewNorthWires.length > 1) powerLinePolylines.push(ewNorthWires);
  if (ewSouthWires.length > 1) powerLinePolylines.push(ewSouthWires);

  // Chain-link steel wire street safety nets along central expressway
  for (let wx = -3600; wx <= 3600; wx += 18) {
    if (Math.abs(wx) < 190 || distanceToRiver(wx, 0) < 260) continue;
    if (!isOnPavedSurface(wx, -44, 0) && !isInCustomDistrict(wx, -netOff, 4)) {
      pushInst('wireNet', { x: wx, y: 0.28, z: -netOff, rotY: 0, scale: 1.0 });
    }
    if (!isOnPavedSurface(wx, 44, 0) && !isInCustomDistrict(wx, netOff, 4)) {
      pushInst('wireNet', { x: wx, y: 0.28, z: netOff, rotY: 0, scale: 1.0 });
    }
  }

  // Main Cross-Continent N-S Expressway ([-9800, 9800], 56m wide)
  const nsWestWires: Array<[number, number, number]> = [];
  const nsEastWires: Array<[number, number, number]> = [];
  for (let hz = -9800; hz <= 9800; hz += 96) {
    if (Math.abs(hz) < 150) continue;
    const crossesRoad = isOnPavedSurface(-44, hz, 0) || isOnPavedSurface(44, hz, 0);

    if (!crossesRoad && !isInCustomDistrict(-poleOff, hz, 4)) {
      pushInst('pole', { x: -poleOff, y: 0.24, z: hz, rotY: 0, scale: 1.08 });
    }
    if (!crossesRoad && !isInCustomDistrict(poleOff, hz, 4)) {
      pushInst('pole', { x: poleOff, y: 0.24, z: hz, rotY: Math.PI, scale: 1.08 });
    }
    if (!crossesRoad && !isInCustomDistrict(0, hz, 6)) {
      pushInst('doubleLight', { x: 0, y: 0.26, z: hz, rotY: 0, scale: 1.15 });
    }
    if (Math.abs(hz) <= 2200 && !crossesRoad) {
      if (!isInCustomDistrict(-35.8, hz, 3)) {
        pushInst('utilPole', { x: -35.8, y: 0.24, z: hz, rotY: 0, scale: 1.06 });
        nsWestWires.push([-35.8, 0.24, hz]);
      }
      if (!isInCustomDistrict(35.8, hz, 3)) {
        pushInst('utilPole', { x: 35.8, y: 0.24, z: hz, rotY: 0, scale: 1.06 });
        nsEastWires.push([35.8, 0.24, hz]);
      }
    }
    if (Math.abs(hz) > 220 && Math.abs(hz) < 2200 && !crossesRoad && !isInCustomDistrict(0, hz, 6)) {
      pushInst('wireNet', { x: -netOff, y: 0.26, z: hz, rotY: Math.PI / 2, scale: 1.0 });
      pushInst('wireNet', { x: netOff, y: 0.26, z: hz, rotY: Math.PI / 2, scale: 1.0 });
    }
    if (Math.abs(hz) % 192 < 96) {
      [-treeOff, treeOff].forEach((sideX, sIdx) => {
        if (
          !isOnPavedSurface(sideX, hz, 4) &&
          !isInCustomDistrict(sideX, hz, 10) &&
          Math.abs(terrainHeightAt(sideX, hz)) < 1.5
        ) {
          if (Math.abs(hz) % 384 < 192) {
            pushInst('palm', { x: sideX, y: 0, z: hz, rotY: hz * 0.14 + sIdx, scale: 1.14 });
          } else {
            pushInst(`tree_${(Math.abs(hz) + sIdx) % 3}`, {
              x: sideX,
              y: 0,
              z: hz,
              rotY: hz * 0.18,
              scale: 1.08,
            });
          }
        }
      });
    }
  }

  if (nsWestWires.length > 1) powerLinePolylines.push(nsWestWires);
  if (nsEastWires.length > 1) powerLinePolylines.push(nsEastWires);

  // Regional Ring Highway Streetlights & Trees (x = ±5200, z = ±5200)
  [-5200, 5200].forEach((ringCoord) => {
    for (let pos = -7400; pos <= 7400; pos += 160) {
      if (Math.abs(pos) < 80) continue;
      // E-W ring road at z = ringCoord
      if (distanceToRiver(pos, ringCoord) > 240 && !isInCustomDistrict(pos, ringCoord, 10)) {
        pushInst('doubleLight', { x: pos, y: 0.26, z: ringCoord, rotY: Math.PI / 2, scale: 1.12 });
        if (pos % 320 === 0 && !isOnPavedSurface(pos, ringCoord - 36, 4)) {
          if (isInGlacierState(pos, ringCoord)) {
            pushInst('ghSnowPine', { x: pos, y: 0, z: ringCoord - 36, rotY: pos * 0.1, scale: 1.0 });
          } else if (!isInOilRefineryState(pos, ringCoord)) {
            pushInst('palm', { x: pos, y: 0, z: ringCoord - 36, rotY: pos * 0.1, scale: 1.1 });
          }
        }
      }
      // N-S ring road at x = ringCoord
      if (distanceToRiver(ringCoord, pos) > 240 && !isInCustomDistrict(ringCoord, pos, 10)) {
        pushInst('doubleLight', { x: ringCoord, y: 0.26, z: pos, rotY: 0, scale: 1.12 });
      }
    }
  });

  // Overhead Steel Truss Highway Sign Gantries across main & regional gateways (56m+ wide)
  [
    { x: -6400, z: 0, rotY: Math.PI / 2 },
    { x: -2980, z: 0, rotY: Math.PI / 2 },
    { x: -490, z: 0, rotY: Math.PI / 2 },
    { x: 490, z: 0, rotY: Math.PI / 2 },
    { x: 2450, z: 0, rotY: Math.PI / 2 },
    { x: 5450, z: 0, rotY: Math.PI / 2 },
    { x: 0, z: -4800, rotY: 0 },
    { x: 0, z: -2600, rotY: 0 },
    { x: 0, z: -830, rotY: 0 },
    { x: 0, z: 920, rotY: 0 },
    { x: 0, z: 2450, rotY: 0 },
    { x: 0, z: 4800, rotY: 0 },
    { x: -2550, z: -5200, rotY: Math.PI / 2 },
    { x: 1950, z: 5200, rotY: Math.PI / 2 },
    { x: 5200, z: 5200, rotY: 0 },
  ].forEach((g) => {
    if (!isInCustomDistrict(g.x, g.z, 10)) {
      pushInst('gantry', { x: g.x, y: 0.24, z: g.z, rotY: g.rotY, scale: 1.22 });
    }
  });

  // Key Intersections (with signals + yellow diamond crossing signs)
  const keySignals: Array<[number, number]> = [
    [-6800, 0],
    [-5200, 0],
    [-2550, -5200],
    [1950, 5200],
    [-2150, 5200],
    [5200, 5200],
    [5200, 0],
    [-1440, 0],
    [1440, 0],
    [0, -1480],
    [0, 1420],
  ];
  keySignals.forEach(([sx, sz]) => {
    pushInst('trafficLight', { x: sx - 31, y: 0.28, z: sz - 31, rotY: 0, scale: 1.1 });
    pushInst('trafficLight', { x: sx + 31, y: 0.28, z: sz + 31, rotY: Math.PI, scale: 1.1 });
    pushInst('signStop', { x: sx + 31, y: 0.28, z: sz - 31, rotY: -Math.PI / 2, scale: 1.1 });
    pushInst('yellowCrossSign', { x: sx - 31, y: 0.28, z: sz + 31, rotY: Math.PI / 2, scale: 1.1 });
  });

  // ============================================================================
  // 1B. GTA V TEAL CORNER STOREFRONTS, ROADSIDE TIRE STACKS & BOULEVARD BUSHES
  // ============================================================================
  // Teal GTA V commercial storefronts along central Los Santos E-W & N-S avenues
  for (let bx = -2450; bx <= 2350; bx += 145) {
    if (Math.abs(bx) < 180 || distanceToRiver(bx, 0) < 280) continue;
    [
      { z: -47.5, rotY: 0 },
      { z: 47.5, rotY: Math.PI },
    ].forEach(({ z, rotY }, sIdx) => {
      if (
        !isOnPavedSurface(bx, z, 8) &&
        !isInCustomDistrict(bx, z, 11) &&
        Math.abs(terrainHeightAt(bx, z)) < 0.6
      ) {
        if ((Math.abs(bx) + sIdx) % 2 === 0) {
          pushInst('gtaStore', { x: bx, y: 0.2, z, rotY, scale: 1.25 });
        }
        // Curbside 5-tire barriers & large lush boulevard bushes
        pushInst('tireStack', { x: bx + 12.5, y: 0.24, z: z > 0 ? 31.8 : -31.8, rotY: bx * 0.2, scale: 1.18 });
        pushInst(sIdx === 0 ? 'ghBush' : 'bush_0', {
          x: bx - 12.0,
          y: 0.22,
          z: z > 0 ? 35.8 : -35.8,
          rotY: bx * 0.3,
          scale: 1.28,
        });
      }
    });
  }
  for (let bz = -1800; bz <= 1800; bz += 165) {
    if (Math.abs(bz) < 190) continue;
    [
      { x: -47.5, rotY: Math.PI / 2 },
      { x: 47.5, rotY: -Math.PI / 2 },
    ].forEach(({ x, rotY }, sIdx) => {
      if (
        !isOnPavedSurface(x, bz, 8) &&
        !isInCustomDistrict(x, bz, 11) &&
        Math.abs(terrainHeightAt(x, bz)) < 0.6
      ) {
        pushInst('gtaStore', { x, y: 0.2, z: bz, rotY, scale: 1.22 });
        pushInst('tireStack', { x: x > 0 ? 31.8 : -31.8, y: 0.24, z: bz + 12, rotY: bz * 0.2, scale: 1.15 });
        pushInst(sIdx === 0 ? 'bush_1' : 'ghBush', {
          x: x > 0 ? 35.8 : -35.8,
          y: 0.22,
          z: bz - 11,
          rotY: bz * 0.25,
          scale: 1.25,
        });
      }
    });
  }

  // Five-tire roadside safety barriers & lush boulevard median bushes along expressways
  for (let tx = -2700; tx <= 2500; tx += 155) {
    if (Math.abs(tx) < 185 || distanceToRiver(tx, 0) < 260) continue;
    const crossN = isOnPavedSurface(tx, -42, 0);
    const crossS = isOnPavedSurface(tx, 42, 0);
    if (!crossN) {
      pushInst('tireStack', { x: tx, y: 0.26, z: -27.2, rotY: 0, scale: 1.15 });
      pushInst(tx % 2 === 0 ? 'ghBush' : 'bush_0', { x: tx + 32, y: 0.22, z: -34.2, rotY: tx * 0.17, scale: 1.35 });
    }
    if (!crossS) {
      pushInst('tireStack', { x: tx + 18, y: 0.26, z: 27.2, rotY: Math.PI, scale: 1.15 });
      pushInst(tx % 2 === 0 ? 'bush_1' : 'ghBush', { x: tx - 26, y: 0.22, z: 34.2, rotY: tx * 0.23, scale: 1.35 });
    }
  }

  // ============================================================================
  // 2. GRAND BRIDGES (GLACIER BAY, EAST HARBOR, BLUE ISLAND & 2 RIVER BRIDGES)
  // ============================================================================
  [3720, 3860, 4000, 4140, 4280, 4420].forEach((bx) => {
    pushInst('ghBridge', { x: bx, y: -2.0, z: GLACIER_STATE.bridgeZ, rotY: 0, scale: 1.15 });
  });
  [6220, 6360, 6500, 6640, 6780, 6920, 7060, 7200].forEach((bx) => {
    pushInst('ghBridge', { x: bx, y: -2.0, z: HARBOR_STATE.bridgeZ, rotY: 0, scale: 1.15 });
  });
  [2680, 2820, 2960].forEach((bx) => {
    pushInst('ghBridge', { x: bx, y: -2.0, z: 0, rotY: 0, scale: 1.15 });
  });
  [4620, 4760, 4900].forEach((bx) => {
    pushInst('ghBridge', { x: bx, y: -2.0, z: 5200, rotY: 0, scale: 1.15 });
  });

  // Framing corner props around GLB districts
  const SKIP_PERIMETER_KEYS = new Set([
    'american_road',
    'american_intersection',
    'road_hub',
    'road_1',
    'tunnel_road',
    'terrain',
    'forest_mountains',
    'arizona_driving',
    'bahrain_circuit',
    'spa_circuit',
    'army_menu_map',
    'old_highway_cpm',
    'old_parking_cpm',
    'ribbon_valley',
  ]);
  CUSTOM_DISTRICTS.forEach((d, dIdx) => {
    if (SKIP_PERIMETER_KEYS.has(d.dedupeKey)) return;
    const minX = d.clearMinX + 6;
    const maxX = d.clearMaxX - 6;
    const minZ = d.clearMinZ + 6;
    const maxZ = d.clearMaxZ - 6;
    const corners: Array<[number, number, number]> = [
      [minX, minZ, 0],
      [maxX, minZ, -Math.PI / 2],
      [minX, maxZ, Math.PI / 2],
      [maxX, maxZ, Math.PI],
    ];
    corners.forEach(([px, pz, rot], cIdx) => {
      if (isOnPavedSurface(px, pz, -2)) return;
      if ((dIdx + cIdx) % 2 === 0) {
        pushInst('pole', { x: px, y: 0.2, z: pz, rotY: rot, scale: 1.0 });
      }
      if (cIdx === 0) {
        pushInst('trashcan', { x: px + 2, y: 0.2, z: pz + 2, rotY: 0.4, scale: 1.0 });
        pushInst('ghBush', { x: px + 5, y: 0.2, z: pz + 5, rotY: dIdx * 0.7, scale: 1.25 });
      }
      if (cIdx === 1 && dIdx % 2 === 0) {
        pushInst('hydrant', { x: px - 2, y: 0.2, z: pz + 2, rotY: 0, scale: 1.0 });
      }
    });
  });

  // ============================================================================
  // 3. MASSIVE TALL, LONG & VIBRANT BUILDINGS + BUSHES ACROSS CENTRAL & SATELLITES
  // ============================================================================
  const VIBRANT_FACADE_PALETTE = [
    0xffffff,
    0xffe4b5, // Warm apricot stucco
    0xfca5a5, // Sunset coral terracotta
    0xfde047, // Sunny California gold
    0x93c5fd, // Sky coastal blue
    0x6ee7b7, // Mint emerald facade
    0xfdba74, // Vibrant tangerine
    0xd8b4fe, // Soft twilight lavender
    0xfef08a, // Bright cream yellow
    0x67e8f9, // Coastal cyan
  ];

  const placedBuildings: Array<{ x: number; z: number }> = [];
  const canPlaceBuilding = (bx: number, bz: number, minDist = 54): boolean => {
    for (let i = placedBuildings.length - 1; i >= Math.max(0, placedBuildings.length - 200); i--) {
      const dx = bx - placedBuildings[i].x;
      const dz = bz - placedBuildings[i].z;
      if (dx * dx + dz * dz < minDist * minDist) return false;
    }
    return true;
  };

  const populateUrbanRegion = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    step: number,
    centerX: number,
    centerZ: number,
    downtownRadius: number,
  ) => {
    for (let gx = minX; gx <= maxX; gx += step) {
      for (let gz = minZ; gz <= maxZ; gz += step) {
        const r1 = hash01(gx, gz, 1.3);
        const r2 = hash01(gx, gz, 2.7);
        const r3 = hash01(gx, gz, 4.1);
        const r4 = hash01(gx, gz, 5.9);
        const bx = gx + (r1 - 0.5) * 14;
        const bz = gz + (r2 - 0.5) * 14;

        if (isInDesertState(bx, bz) || isInGlacierState(bx, bz)) continue;
        if (isInDeepForestState(bx, bz) || isInOilRefineryState(bx, bz)) continue;
        if (isOnPavedSurface(bx, bz, 26) || isInCustomDistrict(bx, bz, 28)) continue;
        const by = terrainHeightAt(bx, bz);
        if (Math.abs(by) > 0.35) continue;
        if (!canPlaceBuilding(bx, bz, 54)) continue;

        placedBuildings.push({ x: bx, z: bz });
        const rotCardinal = Math.floor(r3 * 4) * (Math.PI / 2);
        const distCenter = Math.hypot(bx - centerX, bz - centerZ);
        const nearCorridor =
          Math.abs(bx) < 420 ||
          Math.abs(bz) < 420 ||
          Math.abs(Math.abs(bx) - 5200) < 340 ||
          Math.abs(Math.abs(bz) - 5200) < 340;
        const tintHex = VIBRANT_FACADE_PALETTE[Math.floor(r4 * VIBRANT_FACADE_PALETTE.length)];
        const stretchX = 1.05 + r2 * 0.65; // Make buildings longer & wider
        const stretchZ = 1.05 + r3 * 0.48;

        if (distCenter < downtownRadius || (nearCorridor && r3 < 0.64)) {
          if (r1 < 0.18) {
            pushInst('ghSkyscraper', {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.05 + r2 * 0.42,
              scaleX: stretchX,
              scaleZ: stretchZ,
              tintHex,
            });
          } else if (r1 < 0.36) {
            pushInst('building6Story', {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.1 + r2 * 0.36,
              scaleX: 1.15 + r4 * 0.55,
              scaleZ: 1.08 + r3 * 0.42,
              tintHex,
            });
          } else if (r1 < 0.54) {
            pushInst('ghApartment', {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.08 + r2 * 0.34,
              scaleX: stretchX,
              scaleZ: stretchZ,
              tintHex,
            });
          } else if (r1 < 0.68) {
            pushInst('building4Story', {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.12 + r2 * 0.32,
              scaleX: 1.0 + r4 * 0.4,
              scaleZ: 1.1 + r3 * 0.45,
              tintHex,
            });
          } else if (r1 < 0.80) {
            pushInst('phApartmentFacade', {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.08 + r2 * 0.28,
              scaleX: stretchX,
              scaleZ: stretchZ,
              tintHex,
            });
          } else if (r1 < 0.91) {
            pushInst('ghMall', {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.08 + r2 * 0.28,
              scaleX: stretchX,
              scaleZ: stretchZ,
              tintHex,
            });
          } else {
            pushInst('building3Story', {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.12 + r2 * 0.3,
              scaleX: 1.1 + r4 * 0.5,
              scaleZ: 1.08 + r3 * 0.4,
              tintHex,
            });
          }
        } else {
          const yardHousePick = r1;
          if (yardHousePick < 0.14) {
            pushInst('houseBalcony', {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.12 + r2 * 0.28,
              scaleX: stretchX,
              scaleZ: stretchZ,
              tintHex,
            });
          } else if (yardHousePick < 0.27) {
            pushInst('houseSide', {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.14 + r2 * 0.26,
              scaleX: 1.12 + r4 * 0.5,
              scaleZ: 1.08 + r3 * 0.4,
              tintHex,
            });
          } else if (yardHousePick < 0.40) {
            pushInst('storeSign2Story', {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.12 + r2 * 0.26,
              scaleX: stretchX,
              scaleZ: stretchZ,
              tintHex,
            });
          } else if (yardHousePick < 0.52) {
            pushInst('villageHouse1', {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.15 + r2 * 0.28,
              scaleX: stretchX,
              scaleZ: stretchZ,
              tintHex,
            });
          } else if (yardHousePick < 0.64) {
            pushInst('villageHouse2', {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.15 + r2 * 0.26,
              scaleX: stretchX,
              scaleZ: stretchZ,
              tintHex,
            });
          } else if (yardHousePick < 0.74) {
            pushInst('ghHouse2Story', {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.14 + r2 * 0.28,
              scaleX: stretchX,
              scaleZ: stretchZ,
              tintHex,
            });
          } else if (yardHousePick < 0.84) {
            pushInst('ghModernHouse', {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.14 + r2 * 0.26,
              scaleX: stretchX,
              scaleZ: stretchZ,
              tintHex,
            });
          } else if (yardHousePick < 0.92) {
            pushInst('houseGable', {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.16 + r2 * 0.26,
              scaleX: stretchX,
              scaleZ: stretchZ,
              tintHex,
            });
          } else {
            const lsIdx = Math.floor(r4 * 4) % 4;
            pushInst(`lsHouse${lsIdx}`, {
              x: bx,
              y: by,
              z: bz,
              rotY: rotCardinal,
              scale: 1.2 + r2 * 0.3,
              scaleX: 1.05 + r4 * 0.35,
              scaleZ: 1.05 + r3 * 0.3,
            });
          }
        }

        // Dense lush large yard & sidewalk bushes around every block
        const yardX = bx + 22;
        const yardZ = bz + 18;
        if (!isOnPavedSurface(yardX, yardZ, 6) && !isInCustomDistrict(yardX, yardZ, 8)) {
          const bushKey = r4 < 0.45 ? 'ghBush' : r4 < 0.75 ? 'bush_0' : 'bush_1';
          pushInst(bushKey, {
            x: yardX,
            y: by,
            z: yardZ,
            rotY: r2 * 6.28,
            scale: 1.15 + r3 * 0.65,
          });
          if (r2 > 0.35 && !isOnPavedSurface(bx - 22, bz - 16, 6)) {
            pushInst(r1 > 0.5 ? 'bush_1' : 'phFern', {
              x: bx - 22,
              y: by,
              z: bz - 16,
              rotY: r1 * 6.28,
              scale: 1.2 + r4 * 0.55,
            });
          }
          if (r2 > 0.48 && !isOnPavedSurface(bx - 24, bz + 18, 6)) {
            pushInst(`tree_${Math.floor(r1 * 10) % 3}`, {
              x: bx - 24,
              y: by,
              z: bz + 18,
              rotY: r1 * 6.28,
              scale: 1.05 + r3 * 0.28,
            });
          }
        }
      }
    }
  };

  // Populate Central Metro + 4 Satellite Cities cleanly & densely with tall colorful buildings
  populateUrbanRegion(-2850, 2850, -2850, 2850, 88, 0, 0, 1280);
  populateUrbanRegion(-4450, -650, -8600, -5350, 92, -2550, -6950, 1020); // North Fierro Metro
  populateUrbanRegion(5500, 9100, -3500, -150, 94, 7250, -1750, 1020); // East Liberty Metro
  populateUrbanRegion(300, 3900, 5400, 8600, 92, 1950, 6950, 1020); // South Ventura Metro
  populateUrbanRegion(-3650, -350, 5400, 8600, 92, -2150, 6950, 1020); // South Canyon Metro

  // Roadside Suburban Developments & Large Bushes along Regional Ring Boulevards
  for (let rx = -4600; rx <= 4600; rx += 118) {
    [-5310, -5090, 5090, 5310].forEach((rz) => {
      if (isInGlacierState(rx, rz) || isInDeepForestState(rx, rz) || isInOilRefineryState(rx, rz)) return;
      if (isOnPavedSurface(rx, rz, 26) || isInCustomDistrict(rx, rz, 30)) return;
      if (Math.abs(terrainHeightAt(rx, rz)) > 0.4) return;
      const r = hash01(rx, rz, 9.4);
      const cTint = VIBRANT_FACADE_PALETTE[Math.floor(r * 10) % VIBRANT_FACADE_PALETTE.length];
      const id =
        r < 0.25
          ? 'houseBalcony'
          : r < 0.5
            ? 'building3Story'
            : r < 0.75
              ? 'ghHouse2Story'
              : 'storeSign2Story';
      pushInst(id, {
        x: rx,
        y: 0,
        z: rz,
        rotY: rz > 0 ? 0 : Math.PI,
        scale: 1.15,
        scaleX: 1.25,
        scaleZ: 1.15,
        tintHex: cTint,
      });
      pushInst(r > 0.5 ? 'ghBush' : 'bush_0', {
        x: rx + 26,
        y: 0,
        z: rz > 0 ? rz - 24 : rz + 24,
        rotY: r * 6.28,
        scale: 1.35,
      });
    });
  }

  // East Harbor Island Town
  for (
    let hx = HARBOR_STATE.islandCenterX - 960;
    hx <= HARBOR_STATE.islandCenterX + 960;
    hx += 96
  ) {
    for (
      let hz = HARBOR_STATE.islandCenterZ - 960;
      hz <= HARBOR_STATE.islandCenterZ + 960;
      hz += 96
    ) {
      const r1 = hash01(hx, hz, 6.4);
      const r2 = hash01(hx, hz, 7.1);
      const bx = hx + (r1 - 0.5) * 16;
      const bz = hz + (r2 - 0.5) * 16;
      if (
        Math.hypot(bx - HARBOR_STATE.islandCenterX, bz - HARBOR_STATE.islandCenterZ) >
        HARBOR_STATE.islandRadius - 95
      ) {
        continue;
      }
      if (isOnPavedSurface(bx, bz, 28) || isInCustomDistrict(bx, bz, 28)) continue;
      const by = terrainHeightAt(bx, bz);
      if (by < 1.1) continue;
      if (!canPlaceBuilding(bx, bz, 62)) continue;
      placedBuildings.push({ x: bx, z: bz });

      const rotCardinal = Math.floor(r2 * 4) * (Math.PI / 2);
      const id = r1 < 0.35 ? 'ghVilla' : r1 < 0.65 ? 'ghModernHouse' : r1 < 0.85 ? 'ghHouse2Story' : 'ghMall';
      pushInst(id, { x: bx, y: by, z: bz, rotY: rotCardinal, scale: 1.0 + r2 * 0.16 });
    }
  }

  // Blue Island Tropical Palms & Coastal Rocks
  for (let i = 0; i < 64; i++) {
    const ang = (i / 64) * Math.PI * 2;
    const r = 265 + (i % 3) * 28;
    const px = BLUE_ISLAND.islandCenterX + Math.cos(ang) * r;
    const pz = BLUE_ISLAND.islandCenterZ + Math.sin(ang) * r;
    const py = Math.max(0, terrainHeightAt(px, pz));
    pushInst('palm', { x: px, y: py, z: pz, rotY: ang * 2.1, scale: 1.0 + (i % 4) * 0.14 });
    if (i % 2 === 0) {
      const rx = BLUE_ISLAND.islandCenterX + Math.cos(ang + 0.08) * (BLUE_ISLAND.islandRadius - 32);
      const rz = BLUE_ISLAND.islandCenterZ + Math.sin(ang + 0.08) * (BLUE_ISLAND.islandRadius - 32);
      pushInst(i % 4 === 0 ? 'phBoulder' : 'phRock07', {
        x: rx,
        y: Math.max(-0.5, terrainHeightAt(rx, rz)),
        z: rz,
        rotY: ang,
        scale: 1.0 + (i % 3) * 0.45,
      });
    }
  }

  // ============================================================================
  // 4. SAN ANDREAS OIL COMPANY & REFINERY STATE (PUMPJACKS, TANKS, PIPES, CRANES)
  // ============================================================================
  const refinerySector = getSectorGroup(OIL_REFINERY_STATE.centerX, OIL_REFINERY_STATE.centerZ);
  const pumpjackBeams: Array<{ pivot: THREE.Group; phase: number; speed: number }> = [];

  // Shared PBR Materials for Industrial Oil Refinery Complex
  const oilTankMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.44,
    metalness: 0.56,
    envMapIntensity: 0.36,
  });
  const oilOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    roughness: 0.46,
    metalness: 0.48,
    envMapIntensity: 0.32,
  });
  const oilDarkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.48,
    metalness: 0.68,
    envMapIntensity: 0.38,
  });
  const oilPadMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.86,
    metalness: 0.06,
  });
  const flameGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfb923c,
    emissive: 0xf97316,
    emissiveIntensity: 1.25,
    roughness: 0.3,
  });
  disposables.push(oilTankMat, oilOrangeMat, oilDarkSteelMat, oilPadMat, flameGlowMat);

  // Cylindrical Crude Storage Tank Geometry & Parts
  const tankBodyGeo = new THREE.CylinderGeometry(24, 24, 26, 28);
  const tankDomeGeo = new THREE.SphereGeometry(24, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.25);
  const tankStripeGeo = new THREE.CylinderGeometry(24.3, 24.3, 2.2, 28);
  const tankBundGeo = new THREE.CylinderGeometry(32, 33, 2.4, 28, 1, true);
  disposables.push(tankBodyGeo, tankDomeGeo, tankStripeGeo, tankBundGeo);

  for (let tx = 0; tx < 4; tx++) {
    for (let tz = 0; tz < 3; tz++) {
      const cx = OIL_REFINERY_STATE.centerX - 880 + tx * 110;
      const cz = OIL_REFINERY_STATE.centerZ - 760 + tz * 110;
      const tankGroup = new THREE.Group();
      tankGroup.position.set(cx, 0.2, cz);

      const body = new THREE.Mesh(tankBodyGeo, oilTankMat);
      body.position.y = 13;
      body.castShadow = !isSoftwareGl;
      body.receiveShadow = true;

      const dome = new THREE.Mesh(tankDomeGeo, oilTankMat);
      dome.position.y = 4.6;

      const stripe = new THREE.Mesh(tankStripeGeo, oilOrangeMat);
      stripe.position.y = 22.5;

      const bund = new THREE.Mesh(tankBundGeo, oilPadMat);
      bund.position.y = 1.2;

      tankGroup.add(body, dome, stripe, bund);
      refinerySector.add(tankGroup);
    }
  }

  // Towering Cracking / Distillation Towers & Flare Stacks
  const towerColGeo = new THREE.CylinderGeometry(6.5, 8.2, 64, 18);
  const towerRingGeo = new THREE.TorusGeometry(9.4, 0.75, 8, 24);
  towerRingGeo.rotateX(Math.PI / 2);
  const flareStackGeo = new THREE.CylinderGeometry(1.1, 2.6, 56, 12);
  const flareTipGeo = new THREE.ConeGeometry(3.2, 7.5, 10);
  disposables.push(towerColGeo, towerRingGeo, flareStackGeo, flareTipGeo);

  [
    { x: OIL_REFINERY_STATE.centerX + 340, z: OIL_REFINERY_STATE.centerZ - 420 },
    { x: OIL_REFINERY_STATE.centerX + 440, z: OIL_REFINERY_STATE.centerZ - 420 },
    { x: OIL_REFINERY_STATE.centerX + 340, z: OIL_REFINERY_STATE.centerZ - 260 },
    { x: OIL_REFINERY_STATE.centerX + 440, z: OIL_REFINERY_STATE.centerZ - 260 },
  ].forEach((pos, idx) => {
    const g = new THREE.Group();
    g.position.set(pos.x, 0.2, pos.z);
    const colMesh = new THREE.Mesh(towerColGeo, idx % 2 === 0 ? oilDarkSteelMat : oilTankMat);
    colMesh.position.y = 32;
    colMesh.castShadow = !isSoftwareGl;
    colMesh.receiveShadow = true;
    g.add(colMesh);

    [18, 34, 50].forEach((ry) => {
      const catwalk = new THREE.Mesh(towerRingGeo, oilOrangeMat);
      catwalk.position.y = ry;
      g.add(catwalk);
    });
    refinerySector.add(g);
  });

  // Flare stacks with warm combustion glow
  [
    { x: OIL_REFINERY_STATE.centerX + 780, z: OIL_REFINERY_STATE.centerZ - 640 },
    { x: OIL_REFINERY_STATE.centerX + 780, z: OIL_REFINERY_STATE.centerZ + 640 },
  ].forEach((pos) => {
    const stack = new THREE.Mesh(flareStackGeo, oilDarkSteelMat);
    stack.position.set(pos.x, 28, pos.z);
    const flame = new THREE.Mesh(flareTipGeo, flameGlowMat);
    flame.position.set(pos.x, 59, pos.z);
    refinerySector.add(stack, flame);
  });

  // 10 Animated Nodding Oil Well Pumpjacks ("Grasshopper" Walking Beams)
  const pjPadGeo = new THREE.BoxGeometry(16, 0.9, 9);
  const pjPostGeo = new THREE.CylinderGeometry(0.45, 0.8, 12.5, 8);
  const pjBeamGeo = new THREE.BoxGeometry(15.5, 1.3, 1.1);
  const pjHeadGeo = new THREE.CylinderGeometry(2.6, 2.6, 1.3, 12, 1, false, 0, Math.PI);
  pjHeadGeo.rotateX(Math.PI / 2);
  const pjRodGeo = new THREE.CylinderGeometry(0.18, 0.18, 10.5, 6);
  const pjCounterGeo = new THREE.BoxGeometry(3.2, 3.8, 2.2);
  disposables.push(pjPadGeo, pjPostGeo, pjBeamGeo, pjHeadGeo, pjRodGeo, pjCounterGeo);

  for (let i = 0; i < 10; i++) {
    const row = Math.floor(i / 5);
    const col = i % 5;
    const px = OIL_REFINERY_STATE.centerX - 880 + col * 420;
    const pz = OIL_REFINERY_STATE.centerZ + (row === 0 ? 480 : 880);
    if (isOnPavedSurface(px, pz, 12)) continue;

    const pj = new THREE.Group();
    pj.position.set(px, 0.2, pz);
    pj.rotation.y = (i % 2) * 0.45;

    const pad = new THREE.Mesh(pjPadGeo, oilPadMat);
    pad.position.y = 0.45;
    pad.receiveShadow = true;
    pj.add(pad);

    [-1.2, 1.2].forEach((sz) => {
      const postL = new THREE.Mesh(pjPostGeo, oilDarkSteelMat);
      postL.position.set(-1.1, 6.2, sz);
      postL.rotation.z = -0.18;
      const postR = new THREE.Mesh(pjPostGeo, oilDarkSteelMat);
      postR.position.set(1.1, 6.2, sz);
      postR.rotation.z = 0.18;
      pj.add(postL, postR);
    });

    const wellHeadRod = new THREE.Mesh(pjRodGeo, oilTankMat);
    wellHeadRod.position.set(7.4, 5.2, 0);
    pj.add(wellHeadRod);

    const beamPivot = new THREE.Group();
    beamPivot.position.set(0, 12.2, 0);
    const beam = new THREE.Mesh(pjBeamGeo, oilOrangeMat);
    beam.castShadow = !isSoftwareGl;
    const horseHead = new THREE.Mesh(pjHeadGeo, oilOrangeMat);
    horseHead.position.set(7.4, -0.5, 0);
    horseHead.rotation.z = -Math.PI / 2;
    const weight = new THREE.Mesh(pjCounterGeo, oilDarkSteelMat);
    weight.position.set(-7.1, -1.6, 0);
    beamPivot.add(beam, horseHead, weight);
    pj.add(beamPivot);

    refinerySector.add(pj);
    pumpjackBeams.push({ pivot: beamPivot, phase: i * 1.15, speed: 1.5 + (i % 3) * 0.25 });
  }

  // Distribute Poly Haven & Binary FBX Industrial Assets across Oil Refinery Yards
  [
    { x: OIL_REFINERY_STATE.centerX + 360, z: OIL_REFINERY_STATE.centerZ + 440, r: 0 },
    { x: OIL_REFINERY_STATE.centerX + 580, z: OIL_REFINERY_STATE.centerZ + 440, r: Math.PI / 2 },
    { x: OIL_REFINERY_STATE.centerX - 380, z: OIL_REFINERY_STATE.centerZ + 380, r: Math.PI },
    { x: OIL_REFINERY_STATE.centerX - 620, z: OIL_REFINERY_STATE.centerZ - 260, r: 0 },
  ].forEach((f) => {
    pushInst('phFactoryFacade', { x: f.x, y: 0.2, z: f.z, rotY: f.r, scale: 1.4 });
  });

  for (let i = 0; i < 65; i++) {
    const r1 = hash01(i, 3.3, 61.1);
    const r2 = hash01(i, 7.1, 67.3);
    const ox = OIL_REFINERY_STATE.minX + 120 + r1 * (OIL_REFINERY_STATE.maxX - OIL_REFINERY_STATE.minX - 240);
    const oz = OIL_REFINERY_STATE.minZ + 120 + r2 * (OIL_REFINERY_STATE.maxZ - OIL_REFINERY_STATE.minZ - 240);
    if (isOnPavedSurface(ox, oz, 12)) continue;
    const rot = r1 * Math.PI * 2;
    if (i % 6 === 0) {
      pushInst('phCrane', { x: ox, y: 0.2, z: oz, rotY: rot, scale: 1.35 });
    } else if (i % 5 === 0) {
      pushInst('phOilPipes', { x: ox, y: 0.2, z: oz, rotY: rot, scale: 1.8 });
    } else if (i % 4 === 0) {
      pushInst('phGenerator', { x: ox, y: 0.2, z: oz, rotY: rot, scale: 1.4 });
    } else if (i % 3 === 0) {
      pushInst('phPropaneTank', { x: ox, y: 0.2, z: oz, rotY: rot, scale: 1.6 });
      pushInst('phLpgTank', { x: ox + 4.5, y: 0.2, z: oz + 2.5, rotY: rot + 0.5, scale: 1.6 });
    } else {
      pushInst(i % 2 === 0 ? 'phOilBarrel' : 'fbxOilDrum', { x: ox, y: 0.2, z: oz, rotY: rot, scale: 1.25 });
      pushInst('fbxWoodenCrate', { x: ox + 3.2, y: 0.2, z: oz - 2.1, rotY: rot, scale: 1.15 });
    }
    if (i % 7 === 0) {
      pushInst('phBarrier', { x: ox - 6, y: 0.2, z: oz + 6, rotY: 0, scale: 1.3 });
    }
  }

  // ============================================================================
  // 5. REDWOOD WALKABLE DEEP FOREST STATE (THICK FOREST, BUSHES, FERNS, LOGS)
  // ============================================================================
  for (let i = 0; i < 950; i++) {
    const r1 = hash01(i, 2.1, 101.3);
    const r2 = hash01(i, 4.7, 107.9);
    const r3 = hash01(i, 8.3, 113.7);
    const ang = r1 * Math.PI * 2;
    const dist = 60 + Math.sqrt(r2) * (DEEP_FOREST_STATE.radius - 120);
    const fx = DEEP_FOREST_STATE.centerX + Math.cos(ang) * dist;
    const fz = DEEP_FOREST_STATE.centerZ + Math.sin(ang) * dist;
    if (isOnPavedSurface(fx, fz, 12) || isInCustomDistrict(fx, fz, 18)) continue;
    const fy = terrainHeightAt(fx, fz);
    if (fy < -0.2) continue;

    const rotY = r3 * Math.PI * 2;
    const sc = 1.0 + r1 * 0.75;

    if (i % 3 === 0) {
      procTrunkTransforms.push({ x: fx, y: fy, z: fz, rotY, scale: sc });
      procCrownTransforms.push({
        x: fx,
        y: fy,
        z: fz,
        rotY,
        scale: sc,
        tintHex: foliagePalette[i % foliagePalette.length],
      });
    } else {
      pushInst(`tree_${i % 3}`, { x: fx, y: fy, z: fz, rotY, scale: sc * 1.12 });
    }

    // Thick enterable forest undergrowth: Poly Haven Ferns + Bushes + Fallen Logs + Stumps + Mossy Rocks!
    if (i % 2 === 0) {
      pushInst(i % 4 === 0 ? 'phFern' : 'ghBush', {
        x: fx + (r2 - 0.5) * 9,
        y: fy,
        z: fz + (r3 - 0.5) * 9,
        rotY: rotY * 1.3,
        scale: 1.0 + r3 * 0.55,
      });
    }
    if (i % 5 === 0) {
      pushInst(`bush_${i % 2}`, {
        x: fx - (r3 - 0.5) * 8,
        y: fy,
        z: fz + (r1 - 0.5) * 8,
        rotY,
        scale: 1.2 + r2 * 0.5,
      });
    }
    if (i % 9 === 0) {
      pushInst(i % 18 === 0 ? 'phDeadLog' : 'phStump', {
        x: fx + 4.5,
        y: fy,
        z: fz - 3.5,
        rotY: rotY + 0.8,
        scale: 1.1 + r3 * 0.4,
      });
    }
    if (i % 8 === 0) {
      pushInst('phRockMoss', {
        x: fx - 5,
        y: fy - 0.2,
        z: fz + 4,
        rotY,
        scale: 0.9 + r1 * 0.7,
      });
    }
  }

  // Wooden trailhead fences along Deep Forest cross trails
  for (let t = -900; t <= 900; t += 45) {
    if (Math.abs(t) < 35) continue;
    pushInst('fenceWood', { x: DEEP_FOREST_STATE.centerX - 15, y: 0.16, z: DEEP_FOREST_STATE.centerZ + t, rotY: Math.PI / 2, scale: 1.25 });
    pushInst('fenceWood', { x: DEEP_FOREST_STATE.centerX + 15, y: 0.16, z: DEEP_FOREST_STATE.centerZ + t, rotY: Math.PI / 2, scale: 1.25 });
  }

  // ============================================================================
  // 6. FROSTPEAK GLACIER ICE STATE + BONE COUNTY DRY SAND DESERT STATE
  // ============================================================================
  for (let gx = GLACIER_STATE.centerX - 1350; gx <= GLACIER_STATE.centerX + 1350; gx += 96) {
    for (let gz = GLACIER_STATE.centerZ - 1350; gz <= GLACIER_STATE.centerZ + 1350; gz += 96) {
      const r1 = hash01(gx, gz, 11.2);
      const r2 = hash01(gx, gz, 13.7);
      const bx = gx + (r1 - 0.5) * 18;
      const bz = gz + (r2 - 0.5) * 18;
      if (Math.hypot(bx - GLACIER_STATE.centerX, bz - GLACIER_STATE.centerZ) > 1420) continue;
      if (isOnPavedSurface(bx, bz, 26) || isInCustomDistrict(bx, bz, 28)) continue;
      const by = terrainHeightAt(bx, bz);
      if (Math.abs(by) > 0.35) continue;

      pushInst('ghChalet', {
        x: bx,
        y: by,
        z: bz,
        rotY: Math.floor(r1 * 4) * (Math.PI / 2),
        scale: 1.0 + r2 * 0.32,
      });
      if (!isOnPavedSurface(bx + 24, bz + 18, 8)) {
        pushInst('ghSnowPine', {
          x: bx + 24,
          y: Math.max(0, terrainHeightAt(bx + 24, bz + 18)),
          z: bz + 18,
          rotY: r2 * 6.28,
          scale: 1.0 + r1 * 0.4,
        });
      }
    }
  }

  for (let i = 0; i < 650; i++) {
    const r1 = hash01(i, 3.1, 17.5);
    const r2 = hash01(i, 7.4, 23.1);
    const r3 = hash01(i, 9.2, 29.8);
    const gx = GLACIER_STATE.centerX + (r1 * 2 - 1) * 2650;
    const gz = GLACIER_STATE.centerZ + (r2 * 2 - 1) * 2650;
    if (!isInGlacierState(gx, gz)) continue;
    if (isOnPavedSurface(gx, gz, 14) || isInCustomDistrict(gx, gz, 24)) continue;
    const gy = terrainHeightAt(gx, gz);
    if (gy < 0) continue;

    if (gy > 22 && i % 5 === 0) {
      pushInst('ghIceberg', { x: gx, y: gy - 1.5, z: gz, rotY: r3 * Math.PI * 2, scale: 1.0 + r1 * 0.9 });
    } else {
      pushInst('ghSnowPine', { x: gx, y: gy, z: gz, rotY: r3 * Math.PI * 2, scale: 0.9 + r1 * 0.7 });
    }
  }

  // Bone County Desert Boulevard Villas, Cacti, Quiver Trees & Sandstone Rocks
  for (let z = -2200; z <= 3400; z += 110) {
    if (Math.abs(z) < 85) continue;
    [-6885, -6715].forEach((vx, sideIdx) => {
      if (isOnPavedSurface(vx, z, 24) || isInCustomDistrict(vx, z, 28)) return;
      const vy = terrainHeightAt(vx, z);
      if (Math.abs(vy) > 0.4) return;
      pushInst('ghDesertVilla', {
        x: vx,
        y: vy,
        z,
        rotY: sideIdx === 0 ? Math.PI / 2 : -Math.PI / 2,
        scale: 1.05 + hash01(vx, z, 2.2) * 0.25,
      });
    });
  }

  for (let i = 0; i < 950; i++) {
    const r1 = hash01(i, 4.3, 41.7);
    const r2 = hash01(i, 6.8, 43.9);
    const r3 = hash01(i, 9.1, 47.3);
    const dx = DESERT_STATE.minX + 120 + r1 * (DESERT_STATE.maxX - DESERT_STATE.minX - 240);
    const dz = DESERT_STATE.minZ + 120 + r2 * (DESERT_STATE.maxZ - DESERT_STATE.minZ - 240);
    if (isOnPavedSurface(dx, dz, 16) || isInCustomDistrict(dx, dz, 24)) continue;
    const dy = terrainHeightAt(dx, dz);
    if (dy < 0) continue;

    if (i % 4 === 0) {
      pushInst(i % 8 === 0 ? 'phDesertRock' : 'ghDesertRock', {
        x: dx,
        y: dy - 0.3,
        z: dz,
        rotY: r3 * Math.PI * 2,
        scale: 0.9 + r1 * 1.25,
      });
    } else if (i % 7 === 0) {
      pushInst('phQuiverTree', { x: dx, y: dy, z: dz, rotY: r2 * Math.PI * 2, scale: 0.95 + r3 * 0.5 });
    } else if (i % 6 === 0) {
      pushInst('ghBush', { x: dx, y: dy, z: dz, rotY: r2 * Math.PI * 2, scale: 0.8 + r3 * 0.45, tintHex: 0xa39252 });
    } else {
      pushInst('ghCactus', { x: dx, y: dy, z: dz, rotY: r3 * Math.PI * 2, scale: 0.9 + r2 * 0.7 });
    }
  }

  // ============================================================================
  // 7. 1,250+ PHOTOREALISTIC RIVERBANK, MOUNTAIN & COASTAL ROCKS & CLIFFS
  // ============================================================================
  // 7A. San Andreas Winding River Rocks, Mossy Boulders & Riverside Trees
  for (let i = 0; i < RIVER_CURVE_SAMPLES.length; i += 2) {
    const s = RIVER_CURVE_SAMPLES[i];
    const len = Math.hypot(s.tx, s.tz) || 1;
    const nx = -s.tz / len;
    const nz = s.tx / len;

    [-1, 1].forEach((side, sIdx) => {
      const r1 = hash01(i, sIdx, 121.3);
      const r2 = hash01(i, sIdx, 131.7);
      const bankOffset = 104 + r1 * 56;
      const rx = s.x + nx * side * bankOffset;
      const rz = s.z + nz * side * bankOffset;
      if (isOnPavedSurface(rx, rz, 10) || isInCustomDistrict(rx, rz, 14)) return;
      const ry = terrainHeightAt(rx, rz);
      const rockId =
        i % 6 === 0
          ? 'phRockFace'
          : i % 4 === 0
            ? 'phRockMoss'
            : i % 2 === 0
              ? 'phBoulder'
              : 'phStone';
      pushInst(rockId, {
        x: rx,
        y: ry - 0.35,
        z: rz,
        rotY: r2 * Math.PI * 2,
        scale: rockId === 'phRockFace' ? 0.85 + r1 * 0.65 : 1.0 + r1 * 1.15,
      });

      if (i % 4 === 0) {
        const tx = s.x + nx * side * (162 + r2 * 45);
        const tz = s.z + nz * side * (162 + r2 * 45);
        if (!isOnPavedSurface(tx, tz, 12) && !isInCustomDistrict(tx, tz, 16)) {
          pushInst(isInGlacierState(tx, tz) ? 'ghSnowPine' : `tree_${i % 3}`, {
            x: tx,
            y: Math.max(0, terrainHeightAt(tx, tz)),
            z: tz,
            rotY: r1 * Math.PI * 2,
            scale: 1.05 + r2 * 0.45,
          });
        }
      }
    });
  }

  // 7B. Continent-Wide Mountain Forests & 650+ Extra High-Detail Boulders/Stones
  for (let i = 0; i < 3600; i++) {
    const r1 = hash01(i, 1.1, 51.4);
    const r2 = hash01(i, 2.3, 53.7);
    const r3 = hash01(i, 3.7, 59.2);

    const tx = (r1 * 2 - 1) * 9600;
    const tz = (r2 * 2 - 1) * 9600;

    if (
      Math.hypot(tx, tz) > sanAndreasCoastRadius(tx, tz) - 180 ||
      isInDesertState(tx, tz) ||
      isInGlacierState(tx, tz) ||
      isInDeepForestState(tx, tz) ||
      isInOilRefineryState(tx, tz)
    ) {
      continue;
    }
    if (isOnPavedSurface(tx, tz, 12) || isInCustomDistrict(tx, tz, 26)) continue;

    const ty = terrainHeightAt(tx, tz);
    if (ty < 8.5) continue;

    const scale = 1.05 + r3 * 0.78;
    const rotY = r1 * Math.PI * 2;

    if (i % 5 === 0) {
      pushInst('palm', { x: tx, y: ty, z: tz, rotY, scale: 0.95 + r3 * 0.35 });
    } else if (i % 3 === 0) {
      procTrunkTransforms.push({ x: tx, y: ty, z: tz, rotY, scale });
      procCrownTransforms.push({
        x: tx,
        y: ty,
        z: tz,
        rotY,
        scale,
        tintHex: foliagePalette[i % foliagePalette.length],
      });
    } else {
      pushInst(`tree_${i % 3}`, { x: tx, y: ty, z: tz, rotY, scale: scale * 1.1 });
    }

    if (i % 4 === 0 && ty > 11.5) {
      pushInst(i % 8 === 0 ? 'phFern' : `bush_${i % 2}`, {
        x: tx + (r3 - 0.5) * 6,
        y: ty,
        z: tz + (r1 - 0.5) * 6,
        rotY: rotY * 1.3,
        scale: 1.1 + r3 * 0.6,
      });
    }

    // Photorealistic Rocks, Boulders & Cliff Faces across hills (yields ~600+ mountain rocks)
    if (i % 4 === 0) {
      const rKey =
        i % 16 === 0
          ? 'phRockFace'
          : i % 12 === 0
            ? 'phRockMoss'
            : i % 8 === 0
              ? 'phBoulder'
              : 'phRock07';
      pushInst(rKey, {
        x: tx + 4.5,
        y: ty - 0.35,
        z: tz - 3.5,
        rotY,
        scale: rKey === 'phRockFace' ? 0.9 + r3 * 0.8 : 0.95 + r3 * 1.1,
      });
    }
  }

  // ============================================================================
  // 8. WALKABLE FURNISHED GLASS BUILDING INTERIORS (SHOWROOMS, LOUNGES, CONTROL HUB)
  // ============================================================================
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xd6d3d1,
    roughness: 0.68,
    metalness: 0.08,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.55,
    metalness: 0.25,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.5,
    metalness: 0.35,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const ceilingStripMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfef3c7,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });
  disposables.push(floorMat, wallMat, roofMat, glassMat, ceilingStripMat);

  const pFloorGeo = new THREE.BoxGeometry(36, 0.5, 28);
  const pBackWallGeo = new THREE.BoxGeometry(36, 10, 0.8);
  const pGlassSideGeo = new THREE.BoxGeometry(0.4, 9.6, 27);
  const pRoofGeo = new THREE.BoxGeometry(38, 0.8, 30);
  const pLightStripGeo = new THREE.BoxGeometry(28, 0.28, 1.8);
  disposables.push(pFloorGeo, pBackWallGeo, pGlassSideGeo, pRoofGeo, pLightStripGeo);

  const interiorCandidates: Array<{ x: number; z: number; rotY: number; isShowroom: boolean }> = [
    { x: -1620, z: -135, rotY: 0, isShowroom: true },
    { x: -720, z: 140, rotY: Math.PI, isShowroom: false },
    { x: 740, z: -145, rotY: 0, isShowroom: true },
    { x: 1480, z: 145, rotY: Math.PI, isShowroom: false },
    { x: -2550, z: -5330, rotY: 0, isShowroom: true }, // North Fierro Showroom
    { x: 5330, z: -1750, rotY: -Math.PI / 2, isShowroom: true }, // East Liberty Showroom
    { x: 1950, z: 5330, rotY: Math.PI, isShowroom: false }, // South Ventura Lounge
    { x: -2150, z: 5330, rotY: Math.PI, isShowroom: true }, // South Canyon Showroom
    { x: OIL_REFINERY_STATE.centerX - 180, z: OIL_REFINERY_STATE.centerZ - 140, rotY: 0, isShowroom: false }, // Refinery Control Lounge
    { x: GLACIER_STATE.centerX + 120, z: GLACIER_STATE.bridgeZ - 140, rotY: 0, isShowroom: false }, // Glacier Alpine Lounge
  ];

  interiorCandidates.forEach((loc) => {
    if (isOnPavedSurface(loc.x, loc.z, 18) || isInCustomDistrict(loc.x, loc.z, 20)) return;
    const ly = terrainHeightAt(loc.x, loc.z);
    if (Math.abs(ly) > 1.0) return;
    const sec = getSectorGroup(loc.x, loc.z);

    const pav = new THREE.Group();
    pav.position.set(loc.x, ly, loc.z);
    pav.rotation.y = loc.rotY;

    const flr = new THREE.Mesh(pFloorGeo, floorMat);
    flr.position.y = 0.25;
    flr.receiveShadow = true;
    const backW = new THREE.Mesh(pBackWallGeo, wallMat);
    backW.position.set(0, 5.2, -13.6);
    backW.castShadow = !isSoftwareGl;
    backW.receiveShadow = true;
    const leftG = new THREE.Mesh(pGlassSideGeo, glassMat);
    leftG.position.set(-17.8, 5.0, 0);
    const rightG = new THREE.Mesh(pGlassSideGeo, glassMat);
    rightG.position.set(17.8, 5.0, 0);
    const roofM = new THREE.Mesh(pRoofGeo, roofMat);
    roofM.position.set(0, 10.4, 0);
    roofM.castShadow = !isSoftwareGl;
    const strip = new THREE.Mesh(pLightStripGeo, ceilingStripMat);
    strip.position.set(0, 9.85, 0);

    pav.add(flr, backW, leftG, rightG, roofM, strip);
    sec.add(pav);

    // Furnish inside with photorealistic Poly Haven GLBs + FBX crates!
    const cosR = Math.cos(loc.rotY);
    const sinR = Math.sin(loc.rotY);
    const toWorld = (lx: number, lz: number): [number, number] => [
      loc.x + lx * cosR + lz * sinR,
      loc.z - lx * sinR + lz * cosR,
    ];

    const [s1x, s1z] = toWorld(-9, -6);
    pushInst('phSofa', { x: s1x, y: ly + 0.5, z: s1z, rotY: loc.rotY, scale: 1.9 });
    const [a1x, a1z] = toWorld(-4, -3);
    pushInst('phArmchair', { x: a1x, y: ly + 0.5, z: a1z, rotY: loc.rotY - 0.6, scale: 1.8 });
    const [t1x, t1z] = toWorld(-9, -2);
    pushInst('phTable', { x: t1x, y: ly + 0.5, z: t1z, rotY: loc.rotY, scale: 1.8 });
    const [shx, shz] = toWorld(12, -11);
    pushInst('phShelf', { x: shx, y: ly + 0.5, z: shz, rotY: loc.rotY, scale: 1.7 });

    if (loc.isShowroom) {
      const [crX, crZ] = toWorld(6, 2);
      pushInst('phTable', { x: crX, y: ly + 0.5, z: crZ, rotY: loc.rotY + 0.4, scale: 2.1 });
    } else {
      const [crX, crZ] = toWorld(9, -3);
      pushInst('fbxWoodenCrate', { x: crX, y: ly + 0.5, z: crZ, rotY: loc.rotY + 0.3, scale: 1.4 });
    }
  });

  // ============================================================================
  // 9. EMIT CHUNKED GPU INSTANCED MESHES PER 2.4 KM SPATIAL SECTOR
  // ============================================================================
  const castShadows = !isSoftwareGl;
  sectorLists.forEach((bucketMap, sKey) => {
    const sector = sectors.get(sKey);
    if (!sector) return;
    bucketMap.forEach((transforms, bucketId) => {
      const reg = templateRegistry[bucketId];
      if (!reg || transforms.length === 0) return;
      buildInstancedFromGroup(
        sector.group,
        reg.template,
        transforms,
        reg.castShadow && castShadows,
        reg.receiveShadow,
        disposables,
      );
    });
  });

  // ============================================================================
  // 10. SAGGING OVERHEAD POWER LINES & PROCEDURAL BROADLEAF TREES
  // ============================================================================
  if (powerLinePolylines.length > 0) {
    const wireVerts: number[] = [];
    const sagSubDivs = 6;
    for (const polyline of powerLinePolylines) {
      for (let i = 0; i < polyline.length - 1; i++) {
        const [ax, ay, az] = polyline[i];
        const [bx, by, bz] = polyline[i + 1];
        if (Math.hypot(bx - ax, bz - az) > 140) continue;
        [-1.1, 0, 1.1].forEach((wireOff) => {
          const dx = bx - ax;
          const dz = bz - az;
          const l = Math.hypot(dx, dz) || 1;
          const px = (-dz / l) * wireOff;
          const pz = (dx / l) * wireOff;
          for (let s = 0; s < sagSubDivs; s++) {
            const t0 = s / sagSubDivs;
            const t1 = (s + 1) / sagSubDivs;
            const sag0 = Math.sin(t0 * Math.PI) * 1.15;
            const sag1 = Math.sin(t1 * Math.PI) * 1.15;
            wireVerts.push(
              THREE.MathUtils.lerp(ax, bx, t0) + px,
              THREE.MathUtils.lerp(ay, by, t0) + 11.95 - sag0,
              THREE.MathUtils.lerp(az, bz, t0) + pz,
              THREE.MathUtils.lerp(ax, bx, t1) + px,
              THREE.MathUtils.lerp(ay, by, t1) + 11.95 - sag1,
              THREE.MathUtils.lerp(az, bz, t1) + pz,
            );
          }
        });
      }
    }
    if (wireVerts.length > 0) {
      const wireGeo = new THREE.BufferGeometry();
      wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
      const wireMat = new THREE.LineBasicMaterial({ color: 0x16191f, transparent: true, opacity: 0.85 });
      root.add(new THREE.LineSegments(wireGeo, wireMat));
      disposables.push(wireGeo, wireMat);
    }
  }

  // Emit Chunked Procedural Trees per Sector (with gentle wind sway on leaf crowns)
  if (procTrunkTransforms.length > 0) {
    const procTree = buildProceduralRealTree(textures);
    applyWindBreezeShader(procTree.crownMat, 0.12, 9.5);
    disposables.push(procTree.trunkGeo, procTree.trunkMat, procTree.crownGeo, procTree.crownMat);

    const bySector = new Map<string, number[]>();
    for (let i = 0; i < procTrunkTransforms.length; i++) {
      const t = procTrunkTransforms[i];
      const sKey = `${Math.floor(t.x / SECTOR_SIZE)}_${Math.floor(t.z / SECTOR_SIZE)}`;
      let idxs = bySector.get(sKey);
      if (!idxs) {
        idxs = [];
        bySector.set(sKey, idxs);
      }
      idxs.push(i);
    }

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    bySector.forEach((idxs, sKey) => {
      const sec = sectors.get(sKey);
      if (!sec) return;
      const trunkInst = new THREE.InstancedMesh(procTree.trunkGeo, procTree.trunkMat, idxs.length);
      const crownInst = new THREE.InstancedMesh(procTree.crownGeo, procTree.crownMat, idxs.length);
      trunkInst.castShadow = false;
      crownInst.castShadow = false;
      idxs.forEach((srcIdx, j) => {
        const t = procTrunkTransforms[srcIdx];
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, t.rotY, 0);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(j, dummy.matrix);
        crownInst.setMatrixAt(j, dummy.matrix);
        col.setHex(procCrownTransforms[srcIdx].tintHex ?? 0x3b6324);
        crownInst.setColorAt(j, col);
      });
      trunkInst.instanceMatrix.needsUpdate = true;
      crownInst.instanceMatrix.needsUpdate = true;
      if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
      trunkInst.computeBoundingSphere();
      crownInst.computeBoundingSphere();
      sec.group.add(trunkInst, crownInst);
      disposables.push(trunkInst, crownInst);
    });
  }

  // ============================================================================
  // 11. ZERO-CPU GPU SHADER DUST & GLACIER SNOW FLURRIES
  // ============================================================================
  const particleSprite = createSoftParticleSprite();
  disposables.push(particleSprite);

  const particleTimeUniform = { value: 0 };

  const dustCount = isSoftwareGl || isIOS ? 450 : isMobile ? 750 : 1400;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustSeeds = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    const r1 = hash01(i, 1.7, 71.1);
    const r2 = hash01(i, 3.9, 73.3);
    const r3 = hash01(i, 5.2, 79.7);
    const inDesertBias = i % 2 === 0;
    dustPositions[i * 3] = inDesertBias
      ? DESERT_STATE.minX + r1 * (DESERT_STATE.maxX - DESERT_STATE.minX)
      : (r1 * 2 - 1) * 7800;
    dustPositions[i * 3 + 1] = 2.0 + r3 * 48.0;
    dustPositions[i * 3 + 2] = inDesertBias
      ? DESERT_STATE.minZ + r2 * (DESERT_STATE.maxZ - DESERT_STATE.minZ)
      : (r2 * 2 - 1) * 7800;
    dustSeeds[i] = i * 0.73;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dustSeeds, 1));
  const dustMat = new THREE.PointsMaterial({
    map: particleSprite,
    color: 0xf7e4b4,
    size: 4.2,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });
  dustMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = particleTimeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aSeed;
        uniform float uTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.x += sin(uTime * 0.35 + aSeed) * 18.0;
        transformed.y += sin(uTime * 0.8 + aSeed * 1.4) * 3.2;
        transformed.z += cos(uTime * 0.3 + aSeed * 0.9) * 14.0;`,
      );
  };
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  root.add(dustPoints);
  disposables.push(dustGeo, dustMat);

  const snowCount = isSoftwareGl || isIOS ? 350 : isMobile ? 600 : 1100;
  const snowPositions = new Float32Array(snowCount * 3);
  const snowSeeds = new Float32Array(snowCount);
  for (let i = 0; i < snowCount; i++) {
    const r1 = hash01(i, 2.4, 83.1);
    const r2 = hash01(i, 4.8, 89.3);
    const r3 = hash01(i, 6.1, 97.7);
    snowPositions[i * 3] = GLACIER_STATE.centerX + (r1 * 2 - 1) * 2400;
    snowPositions[i * 3 + 1] = 2.0 + r3 * 92.0;
    snowPositions[i * 3 + 2] = GLACIER_STATE.centerZ + (r2 * 2 - 1) * 2400;
    snowSeeds[i] = i * 1.13;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  snowGeo.setAttribute('aSeed', new THREE.BufferAttribute(snowSeeds, 1));
  const snowMat = new THREE.PointsMaterial({
    map: particleSprite,
    color: 0xf0f8ff,
    size: 3.6,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  snowMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = particleTimeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aSeed;
        uniform float uTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.x += sin(uTime * 0.7 + aSeed) * 8.0;
        transformed.y = 2.0 + mod(transformed.y - uTime * 6.5 + 90.0, 92.0);
        transformed.z += cos(uTime * 0.6 + aSeed) * 7.0;`,
      );
  };
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;
  root.add(snowPoints);
  disposables.push(snowGeo, snowMat);

  const SECTOR_CULL_RADIUS_SQ = (
    isIOS ? 4200 : isMobile ? 5600 : isSoftwareGl ? 6200 : 10800
  ) ** 2;

  const updateDynamic = (_dt: number, elapsed: number, camX: number, camZ: number) => {
    particleTimeUniform.value = elapsed;
    windTimeUniform.value = elapsed;

    // Smoothly animate Oil Well Pumpjacks when near Refinery State
    const dRefSq = (camX - OIL_REFINERY_STATE.centerX) ** 2 + (camZ - OIL_REFINERY_STATE.centerZ) ** 2;
    if (dRefSq < 3600 * 3600) {
      for (let i = 0; i < pumpjackBeams.length; i++) {
        const b = pumpjackBeams[i];
        b.pivot.rotation.z = Math.sin(elapsed * b.speed + b.phase) * 0.24;
      }
    }

    // Distance + Sector visibility culling across the 26.4 km continent
    sectors.forEach((sec) => {
      const dx = sec.centerX - camX;
      const dz = sec.centerZ - camZ;
      sec.group.visible = dx * dx + dz * dz <= SECTOR_CULL_RADIUS_SQ;
    });
  };

  return {
    root,
    towerMaterial,
    streetLampGlowMaterial,
    stationGlowMaterial,
    windowGlowMaterial: lsKit.windowGlowMaterial,
    updateDynamic,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
