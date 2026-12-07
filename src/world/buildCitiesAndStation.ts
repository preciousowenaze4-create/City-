import * as THREE from 'three';
import type { WorldAssetBundle } from './glbAssetPool';
import { buildInstancedFromGroup, type ModelTransform } from './instancingUtils';
import { buildLosSantosAssetKit } from './losSantosArchitecture';
import type { WorldTextureSet } from './proceduralTextures';
import {
  ALL_CURVED_ROADS,
  BLUE_ISLAND,
  CITY1_X_ROADS,
  CITY1_Z_ROADS,
  CITY2_X_ROADS,
  CITY2_Z_ROADS,
  CITY3_X_ROADS,
  CITY3_Z_ROADS,
  CUSTOM_DISTRICTS,
  FOOTBALL_STADIUM_BOUNDS,
  GARAGE_LOCATIONS,
  isInClearedHouseZone,
  isInCustomDistrict,
  isOnPavedSurface,
  PLAYSTATION_BOUNDS,
  RACE_ARENA_BOUNDS,
  RAINY_VILLAGE,
  STATE4_X_ROADS,
  STATE4_Z_ROADS,
  STATION2_BOUNDS,
  STATION_BOUNDS,
  STREET_WIDTH,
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
  dispose: () => void;
}

function buildProceduralRealTree(textures: WorldTextureSet): {
  trunkGeo: THREE.BufferGeometry;
  trunkMat: THREE.MeshStandardMaterial;
  crownGeo: THREE.BufferGeometry;
  crownMat: THREE.MeshStandardMaterial;
} {
  const trunkPoints = [
    new THREE.Vector2(0.58, 0),
    new THREE.Vector2(0.38, 1.0),
    new THREE.Vector2(0.28, 3.0),
    new THREE.Vector2(0.2, 4.9),
    new THREE.Vector2(0.08, 6.5),
  ];
  const trunkGeo = new THREE.LatheGeometry(trunkPoints, 9);
  const trunkMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.12,
  });

  const clusterSpecs = [
    { x: 0, y: 7.6, z: 0, rx: 3.0, ry: 2.4, rz: 3.0 },
    { x: -1.75, y: 6.2, z: 1.0, rx: 2.1, ry: 1.8, rz: 2.1 },
    { x: 1.8, y: 6.3, z: -0.9, rx: 2.2, ry: 1.85, rz: 2.2 },
    { x: 0.4, y: 5.9, z: 1.8, rx: 1.9, ry: 1.65, rz: 1.9 },
    { x: -0.6, y: 6.4, z: -1.7, rx: 1.95, ry: 1.7, rz: 1.95 },
    { x: 0.1, y: 9.4, z: 0.1, rx: 1.9, ry: 1.8, rz: 1.9 },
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

function buildDetailedFillingStation(
  bounds: typeof STATION_BOUNDS,
  facingSouth: boolean,
  textures: WorldTextureSet,
  isSoftwareGl: boolean,
  glowMat: THREE.MeshStandardMaterial,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(bounds.centerX, 0.26, bounds.centerZ);
  if (!facingSouth) group.rotation.y = Math.PI;

  const steelDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.4,
    metalness: 0.72,
    envMapIntensity: 0.38,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    map: textures.concreteWall,
    color: 0xd1d5db,
    roughness: 0.72,
    metalness: 0.06,
  });
  const redAccentMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.45,
    metalness: 0.25,
  });
  const bollardMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.45,
    metalness: 0.2,
  });
  const hoseMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.78,
    metalness: 0.08,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0xfef3c7,
    emissiveIntensity: 0.28,
    roughness: 0.18,
    metalness: 0.35,
  });
  const signMat = new THREE.MeshStandardMaterial({
    map: textures.stationSignMap,
    emissiveMap: textures.stationSignMap,
    emissive: 0xffffff,
    emissiveIntensity: 0.35,
    roughness: 0.35,
  });
  const priceMat = new THREE.MeshStandardMaterial({
    map: textures.stationPriceMap,
    emissiveMap: textures.stationPriceMap,
    emissive: 0xffffff,
    emissiveIntensity: 0.35,
    roughness: 0.35,
  });
  const pumpScreenMat = new THREE.MeshStandardMaterial({
    map: textures.pumpDashboardMap,
    emissiveMap: textures.pumpDashboardMap,
    emissive: 0xffffff,
    emissiveIntensity: 0.4,
    roughness: 0.25,
  });

  disposables.push(
    steelDarkMat,
    wallMat,
    redAccentMat,
    bollardMat,
    hoseMat,
    glassMat,
    signMat,
    priceMat,
    pumpScreenMat,
  );

  const canopyGeo = new THREE.BoxGeometry(38, 1.35, 16);
  const canopy = new THREE.Mesh(canopyGeo, steelDarkMat);
  canopy.position.set(0, 6.5, 13);
  canopy.castShadow = !isSoftwareGl;
  group.add(canopy);

  const fasciaGeo = new THREE.PlaneGeometry(37.2, 1.25);
  const fFront = new THREE.Mesh(fasciaGeo, signMat);
  fFront.position.set(0, 6.5, 21.02);
  const fBack = new THREE.Mesh(fasciaGeo, signMat);
  fBack.position.set(0, 6.5, 4.98);
  fBack.rotation.y = Math.PI;
  group.add(fFront, fBack);

  const ledGeo = new THREE.PlaneGeometry(6.5, 2.5);
  ledGeo.rotateX(Math.PI / 2);
  [-11, 0, 11].forEach((lx) => {
    const led = new THREE.Mesh(ledGeo, glowMat);
    led.position.set(lx, 5.8, 13);
    group.add(led);
  });

  const colGeo = new THREE.CylinderGeometry(0.35, 0.42, 6.0, 10);
  const islandGeo = new THREE.BoxGeometry(7.6, 0.28, 2.0);
  const pumpBodyGeo = new THREE.BoxGeometry(1.25, 2.0, 0.78);
  const pumpCapGeo = new THREE.BoxGeometry(1.38, 0.34, 0.88);
  const dashGeo = new THREE.PlaneGeometry(1.05, 1.05);
  const hoseGeo = new THREE.TorusGeometry(0.32, 0.04, 6, 12, Math.PI * 1.15);
  const bollardGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.05, 8);

  [-11, 0, 11].forEach((ix) => {
    const island = new THREE.Mesh(islandGeo, steelDarkMat);
    island.position.set(ix, 0.14, 13);
    island.receiveShadow = true;
    group.add(island);

    const col = new THREE.Mesh(colGeo, wallMat);
    col.position.set(ix, 3.0, 13);
    col.castShadow = !isSoftwareGl;
    group.add(col);

    [-3.5, 3.5].forEach((bxOff) => {
      [-0.7, 0.7].forEach((bzOff) => {
        const bol = new THREE.Mesh(bollardGeo, bollardMat);
        bol.position.set(ix + bxOff, 0.54, 13 + bzOff);
        group.add(bol);
      });
    });

    [-1.85, 1.85].forEach((pxOff) => {
      const pump = new THREE.Group();
      pump.position.set(ix + pxOff, 0.28, 13);

      const body = new THREE.Mesh(pumpBodyGeo, wallMat);
      body.position.y = 1.0;
      body.castShadow = !isSoftwareGl;
      const cap = new THREE.Mesh(pumpCapGeo, redAccentMat);
      cap.position.y = 2.15;

      const dashF = new THREE.Mesh(dashGeo, pumpScreenMat);
      dashF.position.set(0, 1.32, 0.4);
      const dashB = new THREE.Mesh(dashGeo, pumpScreenMat);
      dashB.position.set(0, 1.32, -0.4);
      dashB.rotation.y = Math.PI;

      const hoseL = new THREE.Mesh(hoseGeo, hoseMat);
      hoseL.position.set(-0.62, 1.1, 0);
      hoseL.rotation.z = Math.PI * 0.45;
      const hoseR = new THREE.Mesh(hoseGeo, hoseMat);
      hoseR.position.set(0.62, 1.1, 0);
      hoseR.rotation.z = -Math.PI * 0.45;

      pump.add(body, cap, dashF, dashB, hoseL, hoseR);
      group.add(pump);
    });
  });

  const storeGeo = new THREE.BoxGeometry(28, 5.8, 11);
  const store = new THREE.Mesh(storeGeo, wallMat);
  store.position.set(0, 2.9, -11);
  store.castShadow = !isSoftwareGl;
  store.receiveShadow = true;
  group.add(store);

  const trimGeo = new THREE.BoxGeometry(28.5, 0.9, 11.6);
  const trim = new THREE.Mesh(trimGeo, redAccentMat);
  trim.position.set(0, 5.75, -11);
  group.add(trim);

  const glassGeo = new THREE.PlaneGeometry(21, 3.4);
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.position.set(0, 2.0, -5.47);
  group.add(glass);

  const drumGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.95, 10);
  [-17, -18.2].forEach((dx, idx) => {
    const drum = new THREE.Mesh(drumGeo, idx === 0 ? redAccentMat : bollardMat);
    drum.position.set(dx, 0.48, -9);
    drum.castShadow = !isSoftwareGl;
    group.add(drum);
  });

  const pylonGeo = new THREE.BoxGeometry(3.4, 9.6, 0.9);
  const pylon = new THREE.Mesh(pylonGeo, steelDarkMat);
  pylon.position.set(-40, 4.8, 25);
  pylon.castShadow = !isSoftwareGl;
  group.add(pylon);

  const priceGeo = new THREE.PlaneGeometry(3.0, 4.8);
  const pF = new THREE.Mesh(priceGeo, priceMat);
  pF.position.set(-40, 6.4, 25.47);
  const pB = new THREE.Mesh(priceGeo, priceMat);
  pB.position.set(-40, 6.4, 24.53);
  pB.rotation.y = Math.PI;
  group.add(pF, pB);

  disposables.push(
    canopyGeo,
    fasciaGeo,
    ledGeo,
    colGeo,
    islandGeo,
    pumpBodyGeo,
    pumpCapGeo,
    dashGeo,
    hoseGeo,
    bollardGeo,
    storeGeo,
    trimGeo,
    glassGeo,
    drumGeo,
    pylonGeo,
    priceGeo,
  );
  return group;
}

function buildGarageCompound(
  x: number,
  z: number,
  rotY: number,
  textures: WorldTextureSet,
  isSoftwareGl: boolean,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, 0.36, z);
  group.rotation.y = rotY;

  const metalMat = new THREE.MeshStandardMaterial({
    map: textures.corrugatedMetal,
    roughness: 0.62,
    metalness: 0.42,
    envMapIntensity: 0.3,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteWall,
    color: 0xa1a1aa,
    roughness: 0.86,
    metalness: 0.05,
  });
  const shutterMat = new THREE.MeshStandardMaterial({
    map: textures.corrugatedMetal,
    color: 0x9ca3af,
    roughness: 0.55,
    metalness: 0.5,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    color: 0x926e4d,
    roughness: 0.88,
    metalness: 0.02,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.85,
    metalness: 0.05,
  });
  const redChestMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.42,
    metalness: 0.35,
  });
  const blueReelMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    roughness: 0.4,
    metalness: 0.35,
  });
  const signMat = new THREE.MeshStandardMaterial({
    map: textures.garageSignMap,
    emissiveMap: textures.garageSignMap,
    emissive: 0xffffff,
    emissiveIntensity: 0.25,
    roughness: 0.4,
  });

  disposables.push(
    metalMat,
    concreteMat,
    shutterMat,
    woodMat,
    tireMat,
    redChestMat,
    blueReelMat,
    signMat,
  );

  const hallGeo = new THREE.BoxGeometry(24, 6.8, 12);
  const hall = new THREE.Mesh(hallGeo, metalMat);
  hall.position.set(2, 3.4, -14);
  hall.castShadow = !isSoftwareGl;
  hall.receiveShadow = true;
  group.add(hall);

  const signGeo = new THREE.PlaneGeometry(18, 2.2);
  const sign = new THREE.Mesh(signGeo, signMat);
  sign.position.set(2, 5.5, -7.95);
  group.add(sign);

  const shutterGeo = new THREE.PlaneGeometry(5.8, 4.2);
  const shL = new THREE.Mesh(shutterGeo, shutterMat);
  shL.position.set(-5.2, 2.1, -7.96);
  const shR = new THREE.Mesh(shutterGeo, shutterMat);
  shR.position.set(9.2, 2.1, -7.96);
  group.add(shL, shR);

  const bayInteriorGeo = new THREE.BoxGeometry(5.8, 4.1, 4.5);
  const bayDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1c1917,
    roughness: 0.9,
  });
  const bayDark = new THREE.Mesh(bayInteriorGeo, bayDarkMat);
  bayDark.position.set(2, 2.05, -10.1);
  group.add(bayDark);

  const chestGeo = new THREE.BoxGeometry(2.2, 1.35, 0.75);
  const chest = new THREE.Mesh(chestGeo, redChestMat);
  chest.position.set(2, 0.68, -8.3);
  group.add(chest);

  const reelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.35, 12);
  reelGeo.rotateZ(Math.PI / 2);
  const reel = new THREE.Mesh(reelGeo, blueReelMat);
  reel.position.set(-1.6, 3.6, -7.75);
  group.add(reel);

  const portRoofGeo = new THREE.BoxGeometry(11, 0.35, 9);
  const portRoof = new THREE.Mesh(portRoofGeo, woodMat);
  portRoof.position.set(-16, 4.2, -13);
  portRoof.rotation.x = 0.08;
  portRoof.castShadow = !isSoftwareGl;
  group.add(portRoof);

  const portPostGeo = new THREE.BoxGeometry(0.32, 4.2, 0.32);
  [-21, -11].forEach((px) => {
    [-17, -9].forEach((pz) => {
      const post = new THREE.Mesh(portPostGeo, woodMat);
      post.position.set(px, 2.1, pz);
      group.add(post);
    });
  });

  const tireGeo = new THREE.TorusGeometry(0.46, 0.19, 8, 16);
  tireGeo.rotateX(Math.PI / 2);
  const stackPositions: Array<[number, number, number]> = [
    [-2.0, 0.18, -6.4],
    [-2.0, 0.54, -6.4],
    [-2.0, 0.9, -6.4],
    [6.0, 0.18, -6.2],
    [6.0, 0.54, -6.2],
    [7.2, 0.18, -6.5],
  ];
  stackPositions.forEach(([tx, ty, tz]) => {
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(tx, ty, tz);
    tire.castShadow = !isSoftwareGl;
    group.add(tire);
  });

  disposables.push(
    hallGeo,
    signGeo,
    shutterGeo,
    bayInteriorGeo,
    bayDarkMat,
    chestGeo,
    reelGeo,
    portRoofGeo,
    portPostGeo,
    tireGeo,
  );
  return group;
}

function buildPlayStationLounge(
  textures: WorldTextureSet,
  isSoftwareGl: boolean,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(PLAYSTATION_BOUNDS.centerX, 0.36, PLAYSTATION_BOUNDS.centerZ);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.42,
    metalness: 0.45,
  });
  const neonBlueMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x2563eb,
    emissiveIntensity: 1.35,
    roughness: 0.2,
  });
  const signMat = new THREE.MeshStandardMaterial({
    map: textures.playstationSignMap,
    emissiveMap: textures.playstationSignMap,
    emissive: 0xffffff,
    emissiveIntensity: 0.75,
    roughness: 0.3,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.55,
    roughness: 0.15,
    metalness: 0.3,
  });

  const mainGeo = new THREE.BoxGeometry(28, 9.5, 22);
  const main = new THREE.Mesh(mainGeo, bodyMat);
  main.position.set(0, 4.75, 0);
  main.castShadow = !isSoftwareGl;
  main.receiveShadow = true;
  group.add(main);

  const trimGeo = new THREE.BoxGeometry(28.6, 0.55, 22.6);
  const trim = new THREE.Mesh(trimGeo, neonBlueMat);
  trim.position.set(0, 9.5, 0);
  group.add(trim);

  const signGeo = new THREE.PlaneGeometry(24, 3.6);
  const sFront = new THREE.Mesh(signGeo, signMat);
  sFront.position.set(0, 7.2, 11.05);
  const sBack = new THREE.Mesh(signGeo, signMat);
  sBack.position.set(0, 7.2, -11.05);
  sBack.rotation.y = Math.PI;
  group.add(sFront, sBack);

  const winGeo = new THREE.PlaneGeometry(22, 4.0);
  const winF = new THREE.Mesh(winGeo, glassMat);
  winF.position.set(0, 2.4, 11.04);
  group.add(winF);

  disposables.push(
    bodyMat,
    neonBlueMat,
    signMat,
    glassMat,
    mainGeo,
    trimGeo,
    signGeo,
    winGeo,
  );
  return group;
}

export function buildCitiesAndStation(
  assets: WorldAssetBundle,
  textures: WorldTextureSet,
  isSoftwareGl: boolean,
): CitiesAndNatureHandle {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const lsKit = buildLosSantosAssetKit(textures);
  disposables.push(lsKit);

  const towerMaterial = new THREE.MeshStandardMaterial({
    map: textures.towerFacadeMap,
    emissiveMap: textures.towerWindowEmissive,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.08,
    roughness: 0.34,
    metalness: 0.45,
    envMapIntensity: 0.42,
  });
  const towerRoofMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.72,
    metalness: 0.25,
  });
  const streetLampGlowMaterial = lsKit.streetBulbGlowMaterial;
  const stationGlowMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfffbeb,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  });
  disposables.push(towerMaterial, towerRoofMat, stationGlowMaterial);

  // 1. Two Detailed 24/7 Filling Stations
  root.add(
    buildDetailedFillingStation(
      STATION_BOUNDS,
      true,
      textures,
      isSoftwareGl,
      stationGlowMaterial,
      disposables,
    ),
  );
  root.add(
    buildDetailedFillingStation(
      STATION2_BOUNDS,
      false,
      textures,
      isSoftwareGl,
      stationGlowMaterial,
      disposables,
    ),
  );

  // 2. Four Detailed Repair Garages
  GARAGE_LOCATIONS.forEach((g) => {
    root.add(
      buildGarageCompound(g.x, g.z, g.rotY, textures, isSoftwareGl, disposables),
    );
  });

  // 3. PlayStation Gaming Lounge
  root.add(buildPlayStationLounge(textures, isSoftwareGl, disposables));

  // ============================================================================
  // 4. POPULATE LOS SANTOS HOUSES, SKYSCRAPERS, PALMS, UTILITY POLES & POWER LINES
  // ============================================================================
  const coastalHouseTransforms: ModelTransform[][] = lsKit.coastalHouses.map(() => []);
  const buildingTransforms: ModelTransform[][] = assets.buildings.map(() => []);
  const villageHouseTransforms: ModelTransform[][] = assets.villageHouses.map(() => []);
  const bushTransforms: ModelTransform[][] = assets.bushes.map(() => []);
  const glbTreeTransforms: ModelTransform[][] = assets.trees.map(() => []);
  const californiaPalmTransforms: ModelTransform[] = [];
  const flutedPoleTransforms: ModelTransform[] = [];
  const hydrantTransforms: ModelTransform[] = [];
  const utilityPoleTransforms: ModelTransform[] = [];
  const powerLinePolylines: Array<Array<[number, number, number]>> = [];
  const rockTransforms: ModelTransform[] = [];
  const fenceUrbanTransforms: ModelTransform[] = [];
  const fenceWoodTransforms: ModelTransform[] = [];
  const trafficLightTransforms: ModelTransform[] = [];
  const signStopTransforms: ModelTransform[] = [];
  const gasCanTransforms: ModelTransform[] = [];
  const trashcanTransforms: ModelTransform[] = [];

  const towerSpecs: Array<{
    x: number;
    z: number;
    w: number;
    h: number;
    d: number;
    tint: number;
  }> = [];

  [STATION_BOUNDS, STATION2_BOUNDS].forEach((st) => {
    gasCanTransforms.push(
      { x: st.centerX - 15, y: 0.28, z: st.centerZ - 4, rotY: 0.4, scale: 1.1 },
      { x: st.centerX + 15, y: 0.28, z: st.centerZ - 4, rotY: 1.8, scale: 1.1 },
    );
  });
  GARAGE_LOCATIONS.forEach((g) => {
    gasCanTransforms.push(
      { x: g.x - 4, y: 0.36, z: g.z - 5, rotY: 0.5, scale: 1.1 },
      { x: g.x + 5, y: 0.36, z: g.z - 5, rotY: 1.4, scale: 1.1 },
    );
  });

  const populateCity = (
    xRoads: readonly number[],
    zRoads: readonly number[],
    coreCenterX: number,
    coreCenterZ: number,
    seedOffset: number,
  ) => {
    for (let xi = 0; xi < xRoads.length - 1; xi++) {
      for (let zi = 0; zi < zRoads.length - 1; zi++) {
        const bx1 = xRoads[xi] + STREET_WIDTH * 0.5 + 5;
        const bx2 = xRoads[xi + 1] - STREET_WIDTH * 0.5 - 5;
        const bz1 = zRoads[zi] + STREET_WIDTH * 0.5 + 5;
        const bz2 = zRoads[zi + 1] - STREET_WIDTH * 0.5 - 5;
        const cx = (bx1 + bx2) * 0.5;
        const cz = (bz1 + bz2) * 0.5;

        if (
          isInClearedHouseZone(cx, cz) ||
          GARAGE_LOCATIONS.some((g) => Math.hypot(cx - g.x, cz - g.z) < 28) ||
          Math.hypot(cx - PLAYSTATION_BOUNDS.centerX, cz - PLAYSTATION_BOUNDS.centerZ) < 28 ||
          Math.hypot(cx + 700, cz) < 24
        ) {
          continue;
        }

        const blockHash =
          Math.abs(Math.sin((xi + seedOffset) * 31.7 + zi * 73.1) * 9137.4) % 1;
        const distCore = Math.hypot(cx - coreCenterX, cz - coreCenterZ);
        const isCore = distCore < 150;

        if (isCore || blockHash > 0.56) {
          // Real 3D Mid-rise Urban Commercial Row + Palms (boxy procedural towers replaced by City234 GLBs)
          const b1 = (xi + zi) % buildingTransforms.length;
          const b2 = (xi + zi + 2) % buildingTransforms.length;
          buildingTransforms[b1].push({
            x: cx - 11,
            y: 0.36,
            z: cz,
            rotY: zi % 2 === 0 ? Math.PI / 2 : -Math.PI / 2,
            scale: 0.98 + blockHash * 0.16,
          });
          buildingTransforms[b2].push({
            x: cx + 11,
            y: 0.36,
            z: cz,
            rotY: zi % 2 === 0 ? -Math.PI / 2 : Math.PI / 2,
            scale: 0.94 + blockHash * 0.18,
          });
          californiaPalmTransforms.push({
            x: cx,
            y: 0.36,
            z: cz + 24,
            rotY: blockHash * 5,
            scale: 1.0,
          });
          trashcanTransforms.push({ x: cx + 22, y: 0.36, z: cz + 22, rotY: 0.8, scale: 1.0 });
        } else {
          // Continuous Los Santos Multi-Part Coastal Townhouse Street Fronts (NOT isolated 4-corner boxes!)
          const houseRowSpots: Array<[number, number, number]> = [
            [cx - 14.5, cz - 14.5, Math.PI],
            [cx, cz - 14.5, Math.PI],
            [cx + 14.5, cz - 14.5, Math.PI],
            [cx - 14.5, cz + 14.5, 0],
            [cx, cz + 14.5, 0],
            [cx + 14.5, cz + 14.5, 0],
          ];
          houseRowSpots.forEach(([hx, hz, hRot], sIdx) => {
            const typeIdx = (xi * 3 + zi * 5 + sIdx) % coastalHouseTransforms.length;
            coastalHouseTransforms[typeIdx].push({
              x: hx,
              y: 0.36,
              z: hz,
              rotY: hRot,
              scale: 0.96 + ((sIdx * 0.03) % 0.1),
            });
          });
          // Tall California palms + courtyard trees standing along sidewalk
          californiaPalmTransforms.push(
            { x: cx - 22, y: 0.36, z: cz - 24, rotY: blockHash * 4, scale: 0.92 + blockHash * 0.24 },
            { x: cx + 22, y: 0.36, z: cz + 24, rotY: blockHash * 6, scale: 0.96 + blockHash * 0.22 },
          );
          glbTreeTransforms[(xi + zi) % glbTreeTransforms.length].push({
            x: cx,
            y: 0.36,
            z: cz,
            rotY: blockHash * Math.PI * 2,
            scale: 1.15,
          });
          bushTransforms[(xi + zi) % bushTransforms.length].push(
            { x: cx - 10, y: 0.36, z: cz, rotY: 0.5, scale: 1.2 },
            { x: cx + 10, y: 0.36, z: cz, rotY: 1.9, scale: 1.2 },
          );
        }
      }
    }

    // Fluted Corner Street Poles, Fire Hydrants, Utility Poles & Sagging Power Lines along streets!
    for (let xi = 0; xi < xRoads.length; xi++) {
      for (let zi = 0; zi < zRoads.length; zi++) {
        const rx = xRoads[xi];
        const rz = zRoads[zi];
        if (isInCustomDistrict(rx, rz, -10)) continue;

        if ((xi + zi) % 2 === 0) {
          const px = rx + STREET_WIDTH * 0.5 + 1.8;
          const pz = rz + STREET_WIDTH * 0.5 + 1.8;
          if (!isInCustomDistrict(px, pz, -2)) {
            flutedPoleTransforms.push({
              x: px,
              y: 0.36,
              z: pz,
              rotY: Math.PI * 0.75,
              scale: 1.0,
            });
            hydrantTransforms.push({
              x: px + 1.15,
              y: 0.36,
              z: pz + 0.55,
              rotY: 0,
              scale: 1.0,
            });
          }
        }

        if (rz === 0 || rx === 0 || (xi % 2 === 1 && zi % 2 === 1)) {
          const tlx = rx - STREET_WIDTH * 0.5 - 1.3;
          const tlz = rz - (rz === 0 ? 12.8 : STREET_WIDTH * 0.5 + 1.3);
          if (!isInCustomDistrict(tlx, tlz, -2)) {
            trafficLightTransforms.push({
              x: tlx,
              y: 0.36,
              z: tlz,
              rotY: 0,
              scale: 1.0,
            });
          }
        } else if ((xi + zi) % 3 === 0) {
          const sx = rx + STREET_WIDTH * 0.5 + 1.4;
          const sz = rz - STREET_WIDTH * 0.5 - 1.4;
          if (!isInCustomDistrict(sx, sz, -2)) {
            signStopTransforms.push({
              x: sx,
              y: 0.36,
              z: sz,
              rotY: 0,
              scale: 1.0,
            });
          }
        }
      }
    }

    // Run wooden utility poles + overhead sagging power lines along alternating E-W avenues
    for (let zi = 0; zi < zRoads.length; zi += 2) {
      const rz = zRoads[zi];
      if (rz === 0) continue;
      let linePts: Array<[number, number, number]> = [];
      for (let xi = 0; xi < xRoads.length; xi++) {
        const rx = xRoads[xi] - STREET_WIDTH * 0.5 - 2.2;
        const pz = rz - STREET_WIDTH * 0.5 - 2.2;
        if (isInCustomDistrict(rx, pz, -2)) {
          if (linePts.length > 1) powerLinePolylines.push(linePts);
          linePts = [];
          continue;
        }
        utilityPoleTransforms.push({ x: rx, y: 0.36, z: pz, rotY: Math.PI / 2, scale: 1.0 });
        linePts.push([rx, 0.36, pz]);
      }
      if (linePts.length > 1) powerLinePolylines.push(linePts);
    }
  };

  populateCity(CITY1_X_ROADS, CITY1_Z_ROADS, -700, 0, 1);
  populateCity(CITY2_X_ROADS, CITY2_Z_ROADS, 700, 0, 17);
  populateCity(CITY3_X_ROADS, CITY3_Z_ROADS, 0, -760, 31);
  populateCity(STATE4_X_ROADS, STATE4_Z_ROADS, 0, 780, 53);

  // ============================================================================
  // 5. VESPUCCI COASTAL BOULEVARD & VINEWOOD PARKWAY HOUSES, PALMS & POLES!
  // ============================================================================
  const vespucciWirePts: Array<[number, number, number]> = [];
  for (let i = 4; i < VESPUCCI_CURVE_SAMPLES.length - 4; i += 3) {
    const s = VESPUCCI_CURVE_SAMPLES[i];
    const len = Math.hypot(s.tx, s.tz) || 1;
    const nx = -s.tz / len;
    const nz = s.tx / len;
    const roadYaw = Math.atan2(s.tx, s.tz);

    // Multi-story pastel Los Santos beach houses lining BOTH sides of the sweeping curve!
    [-1, 1].forEach((side) => {
      const distOut = side === -1 ? 22.0 : 22.5;
      const hx = s.x + nx * side * distOut;
      const hz = s.z + nz * side * distOut;
      if (!isOnPavedSurface(hx, hz, 2)) {
        const houseIdx = (i + (side === 1 ? 1 : 0)) % coastalHouseTransforms.length;
        coastalHouseTransforms[houseIdx].push({
          x: hx,
          y: terrainHeightAt(hx, hz),
          z: hz,
          rotY: roadYaw + (side === -1 ? Math.PI / 2 : -Math.PI / 2),
          scale: 0.98 + ((i % 3) * 0.05),
        });
      }
    });

    // Tall California Fan Palms & Corner Poles along the curved Vespucci sidewalk!
    if (i % 6 === 0) {
      const px = s.x + nx * 10.2;
      const pz = s.z + nz * 10.2;
      const py = 0.42;
      flutedPoleTransforms.push({
        x: px,
        y: py,
        z: pz,
        rotY: roadYaw - Math.PI / 2,
        scale: 1.0,
      });
      hydrantTransforms.push({ x: px + s.tx * 1.1, y: py, z: pz + s.tz * 1.1, rotY: 0, scale: 1.0 });

      const palmX = s.x - nx * 11.4;
      const palmZ = s.z - nz * 11.4;
      californiaPalmTransforms.push({
        x: palmX,
        y: 0.42,
        z: palmZ,
        rotY: i * 0.7,
        scale: 0.95 + (i % 3) * 0.12,
      });

      // Wooden utility pole + overhead cables along inner coastal curb
      const upX = s.x - nx * 12.6;
      const upZ = s.z - nz * 12.6;
      utilityPoleTransforms.push({
        x: upX,
        y: 0.42,
        z: upZ,
        rotY: roadYaw,
        scale: 1.0,
      });
      vespucciWirePts.push([upX, 0.42, upZ]);
    }
  }
  if (vespucciWirePts.length > 1) powerLinePolylines.push(vespucciWirePts);

  // Vinewood Hills Scenic Parkway Houses, Palms & Trees
  for (let i = 4; i < VINEWOOD_CURVE_SAMPLES.length - 4; i += 4) {
    const s = VINEWOOD_CURVE_SAMPLES[i];
    const len = Math.hypot(s.tx, s.tz) || 1;
    const nx = -s.tz / len;
    const nz = s.tx / len;
    const roadYaw = Math.atan2(s.tx, s.tz);

    const hx = s.x + nx * 21;
    const hz = s.z + nz * 21;
    if (!isOnPavedSurface(hx, hz, 2)) {
      coastalHouseTransforms[i % coastalHouseTransforms.length].push({
        x: hx,
        y: terrainHeightAt(hx, hz),
        z: hz,
        rotY: roadYaw - Math.PI / 2,
        scale: 1.04,
      });
    }
    californiaPalmTransforms.push({
      x: s.x - nx * 10.5,
      y: 0.4,
      z: s.z - nz * 10.5,
      rotY: i * 1.1,
      scale: 1.05,
    });
  }

  // Curved Boulevard & Freeway Palm Trees + Bush Planters (IMG_6044 retaining wall ledges!)
  ALL_CURVED_ROADS.forEach((cr, crIdx) => {
    for (let i = 0; i < cr.samples.length; i += 8) {
      const s = cr.samples[i];
      const len = Math.hypot(s.tx, s.tz) || 1;
      const nx = -s.tz / len;
      const nz = s.tx / len;
      const bx = s.x - nx * (cr.width * 0.5 + cr.sidewalk + 1.8);
      const bz = s.z - nz * (cr.width * 0.5 + cr.sidewalk + 1.8);
      if ((i + crIdx) % 2 === 0) {
        californiaPalmTransforms.push({
          x: bx,
          y: 0.36,
          z: bz,
          rotY: i * 0.6,
          scale: 0.98 + (i % 3) * 0.1,
        });
      }
      bushTransforms[i % bushTransforms.length].push({
        x: s.x + nx * (cr.width * 0.5 + cr.sidewalk + 1.5),
        y: 0.36,
        z: s.z + nz * (cr.width * 0.5 + cr.sidewalk + 1.5),
        rotY: i * 0.4,
        scale: 1.2,
      });
    }
  });

  // Expressway Streetlights & Roadside Fences + Palms
  for (let hx = -1580; hx <= 1580; hx += 48) {
    if (Math.abs(hx) < 120) continue;
    flutedPoleTransforms.push({ x: hx, y: 0.24, z: -14.5, rotY: -Math.PI / 2, scale: 1.05 });
    flutedPoleTransforms.push({ x: hx, y: 0.24, z: 14.5, rotY: Math.PI / 2, scale: 1.05 });

    if (Math.abs(hx) > 280 && (Math.abs(hx) < 430 || Math.abs(hx) > 970)) {
      fenceUrbanTransforms.push(
        { x: hx, y: 0.2, z: -18.5, rotY: 0, scale: 1.35 },
        { x: hx, y: 0.2, z: 18.5, rotY: 0, scale: 1.35 },
      );
      bushTransforms[Math.abs(hx) % bushTransforms.length].push(
        { x: hx + 12, y: 0, z: -21, rotY: hx * 0.2, scale: 1.25 },
        { x: hx - 12, y: 0, z: 21, rotY: hx * 0.3, scale: 1.25 },
      );
      if (Math.abs(hx) % 96 === 0) {
        californiaPalmTransforms.push(
          { x: hx, y: 0, z: -23, rotY: hx * 0.1, scale: 1.08 },
          { x: hx, y: 0, z: 23, rotY: hx * 0.2, scale: 1.04 },
        );
      }
    }
  }
  for (let hz = -1480; hz <= 1480; hz += 48) {
    if (Math.abs(hz) < 120) continue;
    flutedPoleTransforms.push({ x: -14.5, y: 0.24, z: hz, rotY: 0, scale: 1.05 });
    if (Math.abs(hz) > 280 && Math.abs(hz) < 490) {
      fenceUrbanTransforms.push(
        { x: -18.5, y: 0.2, z: hz, rotY: Math.PI / 2, scale: 1.35 },
        { x: 18.5, y: 0.2, z: hz, rotY: Math.PI / 2, scale: 1.35 },
      );
    }
  }

  for (let fx = RACE_ARENA_BOUNDS.minX + 10; fx <= RACE_ARENA_BOUNDS.maxX - 10; fx += 12) {
    fenceUrbanTransforms.push(
      { x: fx, y: 0.08, z: RACE_ARENA_BOUNDS.maxZ - 2, rotY: 0, scale: 1.25 },
    );
  }
  for (let fx = FOOTBALL_STADIUM_BOUNDS.minX + 10; fx <= FOOTBALL_STADIUM_BOUNDS.maxX - 10; fx += 12) {
    fenceUrbanTransforms.push(
      { x: fx, y: 0.2, z: FOOTBALL_STADIUM_BOUNDS.minZ + 4, rotY: 0, scale: 1.25 },
      { x: fx, y: 0.2, z: FOOTBALL_STADIUM_BOUNDS.maxZ - 4, rotY: 0, scale: 1.25 },
    );
  }

  // ============================================================================
  // 6. BLUE ISLAND PALMS, ROCKS & COASTAL VILLAS
  // ============================================================================
  for (let i = 0; i < 42; i++) {
    const ang = (i / 42) * Math.PI * 2;
    const r = 132 + (i % 3) * 14;
    const px = BLUE_ISLAND.islandCenterX + Math.cos(ang) * r;
    const pz = BLUE_ISLAND.islandCenterZ + Math.sin(ang) * r;
    californiaPalmTransforms.push({
      x: px,
      y: terrainHeightAt(px, pz),
      z: pz,
      rotY: ang * 2.1,
      scale: 0.9 + (i % 4) * 0.14,
    });
    if (i % 3 === 0) {
      rockTransforms.push({
        x: BLUE_ISLAND.islandCenterX + Math.cos(ang + 0.1) * (r + 22),
        y: terrainHeightAt(
          BLUE_ISLAND.islandCenterX + Math.cos(ang + 0.1) * (r + 22),
          BLUE_ISLAND.islandCenterZ + Math.sin(ang + 0.1) * (r + 22),
        ),
        z: BLUE_ISLAND.islandCenterZ + Math.sin(ang + 0.1) * (r + 22),
        rotY: ang,
        scale: 1.1 + (i % 3) * 0.4,
      });
    }
  }
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2;
    const hx = BLUE_ISLAND.islandCenterX + Math.cos(ang) * 65;
    const hz = BLUE_ISLAND.islandCenterZ + Math.sin(ang) * 65;
    coastalHouseTransforms[i % coastalHouseTransforms.length].push({
      x: hx,
      y: terrainHeightAt(hx, hz),
      z: hz,
      rotY: -ang + Math.PI / 2,
      scale: 0.95,
    });
  }

  // ============================================================================
  // 7. RAINY SEASON VILLAGE COTTAGES
  // ============================================================================
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    const rad = 52 + (i % 3) * 48;
    const vx = RAINY_VILLAGE.centerX + Math.cos(ang) * rad;
    const vz = RAINY_VILLAGE.centerZ + Math.sin(ang) * rad;
    if (isOnPavedSurface(vx, vz, 8)) continue;

    villageHouseTransforms[i % villageHouseTransforms.length].push({
      x: vx,
      y: 0.09,
      z: vz,
      rotY: -ang + Math.PI / 2,
      scale: 1.0 + (i % 2) * 0.12,
    });
    fenceWoodTransforms.push({
      x: vx + Math.cos(ang) * 9,
      y: 0.09,
      z: vz + Math.sin(ang) * 9,
      rotY: -ang,
      scale: 1.2,
    });
    bushTransforms[i % bushTransforms.length].push({
      x: vx + Math.sin(ang) * 7,
      y: 0.09,
      z: vz - Math.cos(ang) * 7,
      rotY: ang,
      scale: 1.3,
    });
  }

  // ============================================================================
  // 7B. LUSH BUSHES, 3D TREES & FAN PALMS FOR CUSTOM GLB DISTRICTS & CONNECTOR ROADS
  // ============================================================================
  const isOnDistrictRoadSpur = (x: number, z: number): boolean =>
    (Math.abs(x - -540) < 12.5 && z >= -625 && z <= -235) ||
    (Math.abs(z - -600) < 12.5 && x >= -565 && x <= -235) ||
    (Math.abs(z - -134) < 12.5 && x >= -945 && x <= -775) ||
    (Math.abs(x - -860) < 12.5 && z >= -142 && z <= -75) ||
    (Math.abs(x - -540) < 12.5 && z >= 235 && z <= 565) ||
    (Math.abs(z - 540) < 12.5 && x >= -555 && x <= -235) ||
    (Math.abs(z - 679) < 12.5 && x >= -105 && x <= 5) ||
    (Math.abs(z - -130) < 12.5 && x >= 695 && x <= 770) ||
    (Math.abs(z - 895) < 12.5 && x >= -5 && x <= 48) ||
    (Math.abs(x - 148) < 12.5 && z >= 775 && z <= 825) ||
    (Math.abs(x - 540) < 12.5 && z >= -138 && z <= -75) ||
    (Math.abs(z - 260) < 12.5 && x >= 935 && x <= 1165) ||
    (Math.abs(x - 1080) < 12.5 && z >= -5 && z <= 530) ||
    (Math.abs(x - -940) < 12.5 && z >= 865 && z <= 1125) ||
    (Math.abs(z - 1120) < 14.5 && x >= -1060 && x <= -510) ||
    (Math.abs(x - -970) < 12.5 && z >= -815 && z <= -715) ||
    (Math.abs(x - -1320) < 12.5 && z >= -1110 && z <= -950);

  // Route 66 Diner: replace stripped cardboard Background_Trees with dense living 3D backdrop trees & palms
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const dx = THREE.MathUtils.lerp(-926, -794, t);
    const dz = -214 + Math.sin(t * Math.PI) * 14;
    glbTreeTransforms[i % glbTreeTransforms.length].push({
      x: dx,
      y: 0.2,
      z: dz,
      rotY: i * 1.1,
      scale: 1.18 + (i % 3) * 0.18,
    });
    bushTransforms[i % bushTransforms.length].push({
      x: dx + (i % 2 === 0 ? 3 : -3),
      y: 0.2,
      z: dz + 6,
      rotY: i * 0.7,
      scale: 1.45,
    });
    if (i % 3 === 0 && Math.abs(dx - -860) > 22) {
      californiaPalmTransforms.push({
        x: dx,
        y: 0.2,
        z: -145,
        rotY: i * 0.9,
        scale: 1.02,
      });
    }
  }

  // Roadside palms, streetlamps & lush shrubs along new Burger & Pizza and Trailer Park tar avenues
  for (let z = -510; z <= -270; z += 40) {
    californiaPalmTransforms.push(
      { x: -553, y: 0.18, z, rotY: z * 0.1, scale: 1.04 },
      { x: -527, y: 0.18, z, rotY: z * 0.15, scale: 1.08 },
    );
    bushTransforms[Math.abs(z) % bushTransforms.length].push(
      { x: -555, y: 0.16, z: z + 14, rotY: z * 0.2, scale: 1.35 },
      { x: -525, y: 0.16, z: z - 14, rotY: z * 0.3, scale: 1.35 },
    );
    flutedPoleTransforms.push({ x: -549.5, y: 0.32, z: z + 20, rotY: 0, scale: 1.0 });
  }
  for (let x = -390; x <= -270; x += 40) {
    californiaPalmTransforms.push(
      { x, y: 0.18, z: -613, rotY: x * 0.1, scale: 1.02 },
      { x, y: 0.18, z: -587, rotY: x * 0.2, scale: 1.05 },
    );
    bushTransforms[Math.abs(x) % bushTransforms.length].push(
      { x: x + 15, y: 0.16, z: -615, rotY: x * 0.2, scale: 1.3 },
      { x: x - 15, y: 0.16, z: -585, rotY: x * 0.3, scale: 1.3 },
    );
  }
  for (let z = 275; z <= 505; z += 42) {
    californiaPalmTransforms.push(
      { x: -553, y: 0.18, z, rotY: z * 0.12, scale: 1.04 },
      { x: -527, y: 0.18, z, rotY: z * 0.18, scale: 1.08 },
    );
    bushTransforms[z % bushTransforms.length].push(
      { x: -555, y: 0.16, z: z + 14, rotY: z * 0.2, scale: 1.4 },
      { x: -525, y: 0.16, z: z - 14, rotY: z * 0.3, scale: 1.4 },
    );
    flutedPoleTransforms.push({ x: -549.5, y: 0.32, z: z + 18, rotY: 0, scale: 1.0 });
  }
  for (let x = -435; x <= -270; x += 42) {
    californiaPalmTransforms.push(
      { x, y: 0.18, z: 527, rotY: x * 0.1, scale: 1.02 },
      { x, y: 0.18, z: 553, rotY: x * 0.2, scale: 1.06 },
    );
    bushTransforms[Math.abs(x) % bushTransforms.length].push(
      { x: x + 14, y: 0.16, z: 525, rotY: x * 0.2, scale: 1.35 },
      { x: x - 14, y: 0.16, z: 555, rotY: x * 0.3, scale: 1.35 },
    );
  }

  const isNearCityGridRoad = (x: number, z: number): boolean => {
    if (Math.abs(x) < 22 || Math.abs(z) < 22) return true;
    const roadHalf = STREET_WIDTH * 0.5 + 3.5;
    if (x >= -955 && x <= -445 && z >= -255 && z <= 255) {
      if (CITY1_X_ROADS.some((rx) => Math.abs(x - rx) < roadHalf)) return true;
      if (CITY1_Z_ROADS.some((rz) => Math.abs(z - rz) < roadHalf)) return true;
    }
    if (x >= 445 && x <= 955 && z >= -255 && z <= 255) {
      if (CITY2_X_ROADS.some((rx) => Math.abs(x - rx) < roadHalf)) return true;
      if (CITY2_Z_ROADS.some((rz) => Math.abs(z - rz) < roadHalf)) return true;
    }
    if (x >= -255 && x <= 255 && z >= 525 && z <= 1035) {
      if (STATE4_X_ROADS.some((rx) => Math.abs(x - rx) < roadHalf)) return true;
      if (STATE4_Z_ROADS.some((rz) => Math.abs(z - rz) < roadHalf)) return true;
    }
    return false;
  };

  // Framing bushes, palms, streetlights & natural trees around all Custom GLB Districts
  CUSTOM_DISTRICTS.forEach((d, dIdx) => {
    // Skip roadway segments so we don't block cars/lanes on american_road / forest_road
    if (d.dedupeKey === 'american_road' || d.dedupeKey === 'american_intersection') return;

    const w = d.clearMaxX - d.clearMinX;
    const depth = d.clearMaxZ - d.clearMinZ;
    const inset = d.id === 'diner' || d.id === 'laundry_props' ? 14 : 6;
    const minX = d.clearMinX + inset;
    const maxX = d.clearMaxX - inset;
    const minZ = d.clearMinZ + inset;
    const maxZ = d.clearMaxZ - inset;
    const perimeterSteps = d.dedupeKey === 'san_francisco' ? 22 : 14;
    for (let s = 0; s < perimeterSteps; s++) {
      const t = s / (perimeterSteps - 1);
      const edgePoints: Array<[number, number, number]> = [
        [THREE.MathUtils.lerp(minX + 4, maxX - 4, t), minZ, 0],
        [THREE.MathUtils.lerp(minX + 4, maxX - 4, t), maxZ, Math.PI],
        [minX, THREE.MathUtils.lerp(minZ + 6, maxZ - 6, t), Math.PI / 2],
        [maxX, THREE.MathUtils.lerp(minZ + 6, maxZ - 6, t), -Math.PI / 2],
      ];
      edgePoints.forEach(([px, pz, rot], eIdx) => {
        if (isOnDistrictRoadSpur(px, pz) || isNearCityGridRoad(px, pz)) return;
        if (d.dedupeKey === 'forest_night_road' && eIdx >= 2) return;
        if (w > 220 && depth > 220 && s % 2 === 1) return;
        const idxSum = dIdx * 31 + s * 7 + eIdx;
        if (idxSum % 2 === 0) {
          bushTransforms[idxSum % bushTransforms.length].push({
            x: px,
            y: 0.14,
            z: pz,
            rotY: rot + s * 0.5,
            scale: 1.35 + (s % 3) * 0.18,
          });
        }
        if (d.dedupeKey === 'forest_night_road' || d.dedupeKey === 'cider_house') {
          glbTreeTransforms[idxSum % glbTreeTransforms.length].push({
            x: px,
            y: 0.14,
            z: pz,
            rotY: s * 1.1,
            scale: 1.2 + (s % 3) * 0.15,
          });
        } else if (idxSum % 4 === 0) {
          californiaPalmTransforms.push({
            x: px,
            y: 0.14,
            z: pz,
            rotY: s * 0.8 + eIdx,
            scale: 0.96 + (s % 3) * 0.12,
          });
        } else if (d.id === 'trailer_park' && idxSum % 3 === 1) {
          glbTreeTransforms[idxSum % glbTreeTransforms.length].push({
            x: px,
            y: 0.14,
            z: pz,
            rotY: s * 1.3,
            scale: 1.15,
          });
        }
      });
    }
  });

  // East Metro Corridor streetlights & palms (towards Emerald Metro & American Crossroads)
  for (let z = 30; z <= 480; z += 45) {
    flutedPoleTransforms.push({ x: 1070, y: 0.22, z, rotY: 0, scale: 1.04 });
    californiaPalmTransforms.push({ x: 1093, y: 0.2, z: z + 20, rotY: z * 0.2, scale: 1.04 });
  }
  // Rainy Village -> Night Forest Parkway connector trees & streetlamps
  for (let z = 885; z <= 1075; z += 38) {
    flutedPoleTransforms.push({ x: -950, y: 0.2, z, rotY: 0, scale: 1.0 });
    glbTreeTransforms[Math.abs(z) % glbTreeTransforms.length].push(
      { x: -956, y: 0.14, z: z + 14, rotY: z * 0.2, scale: 1.18 },
      { x: -924, y: 0.14, z: z - 12, rotY: z * 0.3, scale: 1.22 },
    );
  }

  // ============================================================================
  // 8. INSTANCED DOWNTOWN SKYSCRAPERS
  // ============================================================================
  if (towerSpecs.length > 0) {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const roofCap = new THREE.BoxGeometry(1.03, 0.9, 1.03);
    const hvacGeo = new THREE.BoxGeometry(0.32, 2.0, 0.32);
    const towerInst = new THREE.InstancedMesh(unitBox, towerMaterial, towerSpecs.length);
    const roofInst = new THREE.InstancedMesh(roofCap, towerRoofMat, towerSpecs.length);
    const hvacInst = new THREE.InstancedMesh(hvacGeo, towerRoofMat, towerSpecs.length);
    towerInst.castShadow = !isSoftwareGl;
    towerInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    towerSpecs.forEach((t, i) => {
      dummy.position.set(t.x, 0.36 + t.h * 0.5, t.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(t.w, t.h, t.d);
      dummy.updateMatrix();
      towerInst.setMatrixAt(i, dummy.matrix);
      tint.setHex(t.tint);
      towerInst.setColorAt(i, tint);

      dummy.position.set(t.x, 0.36 + t.h + 0.45, t.z);
      dummy.scale.set(t.w, 1, t.d);
      dummy.updateMatrix();
      roofInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x + t.w * 0.15, 0.36 + t.h + 1.6, t.z - t.d * 0.12);
      dummy.scale.set(t.w, 1, t.d);
      dummy.updateMatrix();
      hvacInst.setMatrixAt(i, dummy.matrix);
    });
    towerInst.instanceMatrix.needsUpdate = true;
    if (towerInst.instanceColor) towerInst.instanceColor.needsUpdate = true;
    roofInst.instanceMatrix.needsUpdate = true;
    hvacInst.instanceMatrix.needsUpdate = true;
    towerInst.computeBoundingSphere();
    roofInst.computeBoundingSphere();
    hvacInst.computeBoundingSphere();
    root.add(towerInst, roofInst, hvacInst);
    disposables.push(unitBox, roofCap, hvacGeo, towerInst, roofInst, hvacInst);
  }

  // ============================================================================
  // 9. EXPANDED SAN ANDREAS HILLSIDE FORESTS, BEACH PALMS & ROCKS (5.6km ISLAND)
  // ============================================================================
  const procTrunkTransforms: ModelTransform[] = [];
  const procCrownTransforms: ModelTransform[] = [];
  const foliagePalette = [0x3b6324, 0x4b742b, 0x2f531e, 0x597d31, 0x436827];

  const totalForestSamples = 2700;
  for (let i = 0; i < totalForestSamples; i++) {
    const r1 = Math.abs(Math.sin(i * 12.9898 + 4.1414) * 43758.5453) % 1;
    const r2 = Math.abs(Math.sin(i * 78.233 + 1.928) * 29481.7123) % 1;
    const r3 = Math.abs(Math.sin(i * 45.164 + 8.311) * 19283.4129) % 1;

    const tx = (r1 * 2 - 1) * 2350;
    const tz = (r2 * 2 - 1) * 2350;

    if (isOnPavedSurface(tx, tz, 6.0) || isInClearedHouseZone(tx, tz, 12)) continue;
    const inCity1 = tx >= -960 && tx <= -440 && tz >= -260 && tz <= 260;
    const inCity2 = tx >= 440 && tx <= 960 && tz >= -260 && tz <= 260;
    const inCity3 = tx >= -260 && tx <= 260 && tz >= -1020 && tz <= -500;
    const inState4 = tx >= -260 && tx <= 260 && tz >= 520 && tz <= 1040;
    const inOcean =
      Math.hypot(tx - BLUE_ISLAND.oceanCenterX, tz - BLUE_ISLAND.oceanCenterZ) <
      BLUE_ISLAND.oceanRadius + 15;
    if (inCity1 || inCity2 || inCity3 || inState4 || inOcean) continue;

    const ty = terrainHeightAt(tx, tz);
    if (ty < 0.1) continue; // Keep out of ocean shallows

    const scale = 1.05 + r3 * 0.85;
    const rotY = r1 * Math.PI * 2;

    if (i % 5 === 0) {
      californiaPalmTransforms.push({ x: tx, y: ty, z: tz, rotY, scale: 0.88 + r3 * 0.3 });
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
      glbTreeTransforms[i % glbTreeTransforms.length].push({
        x: tx,
        y: ty,
        z: tz,
        rotY,
        scale: scale * 1.1,
      });
    }

    if (i % 3 === 0) {
      bushTransforms[i % bushTransforms.length].push({
        x: tx + (r3 - 0.5) * 5.0,
        y: ty,
        z: tz + (r1 - 0.5) * 5.0,
        rotY: rotY * 1.3,
        scale: 1.05 + r3 * 0.55,
      });
    }
    if (i % 14 === 0) {
      rockTransforms.push({
        x: tx + 3.2,
        y: ty,
        z: tz - 2.6,
        rotY,
        scale: 0.9 + r3 * 0.7,
      });
    }
  }

  // Emit All GPU Instanced Batches (Coastal Multi-Part Houses + Palms + Poles + Hydrants)
  coastalHouseTransforms.forEach((list, idx) =>
    buildInstancedFromGroup(
      root,
      lsKit.coastalHouses[idx],
      list,
      !isSoftwareGl,
      true,
      disposables,
    ),
  );
  buildingTransforms.forEach((list, idx) =>
    buildInstancedFromGroup(root, assets.buildings[idx], list, !isSoftwareGl, true, disposables),
  );
  villageHouseTransforms.forEach((list, idx) =>
    buildInstancedFromGroup(
      root,
      assets.villageHouses[idx],
      list,
      !isSoftwareGl,
      true,
      disposables,
    ),
  );
  glbTreeTransforms.forEach((list, idx) =>
    buildInstancedFromGroup(root, assets.trees[idx], list, false, false, disposables),
  );
  buildInstancedFromGroup(
    root,
    lsKit.californiaPalm,
    californiaPalmTransforms,
    !isSoftwareGl,
    true,
    disposables,
  );
  buildInstancedFromGroup(
    root,
    lsKit.flutedStreetPole,
    flutedPoleTransforms,
    !isSoftwareGl,
    true,
    disposables,
  );
  buildInstancedFromGroup(
    root,
    lsKit.fireHydrant,
    hydrantTransforms,
    false,
    true,
    disposables,
  );
  buildInstancedFromGroup(
    root,
    lsKit.utilityPole,
    utilityPoleTransforms,
    !isSoftwareGl,
    true,
    disposables,
  );
  bushTransforms.forEach((list, idx) =>
    buildInstancedFromGroup(root, assets.bushes[idx], list, false, false, disposables),
  );
  buildInstancedFromGroup(root, assets.fenceUrban, fenceUrbanTransforms, false, false, disposables);
  buildInstancedFromGroup(root, assets.fenceWood, fenceWoodTransforms, false, false, disposables);
  buildInstancedFromGroup(root, assets.rockBoulder, rockTransforms, false, false, disposables);
  buildInstancedFromGroup(root, assets.trafficLight, trafficLightTransforms, false, false, disposables);
  buildInstancedFromGroup(root, assets.signStop, signStopTransforms, false, false, disposables);
  buildInstancedFromGroup(root, assets.gasCan, gasCanTransforms, false, false, disposables);
  buildInstancedFromGroup(root, assets.trashcan, trashcanTransforms, false, false, disposables);

  // ============================================================================
  // 10. REAL SAGGING CATENARY OVERHEAD POWER LINES BETWEEN UTILITY POLES (IMG_6043!)
  // ============================================================================
  if (powerLinePolylines.length > 0) {
    const wireVerts: number[] = [];
    const sagSubDivs = 6;
    for (const polyline of powerLinePolylines) {
      for (let i = 0; i < polyline.length - 1; i++) {
        const [ax, ay, az] = polyline[i];
        const [bx, by, bz] = polyline[i + 1];
        const dist = Math.hypot(bx - ax, bz - az);
        if (dist > 140) continue;
        // 3 parallel overhead cables per span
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
      const wireMat = new THREE.LineBasicMaterial({
        color: 0x16191f,
        transparent: true,
        opacity: 0.85,
      });
      const wires = new THREE.LineSegments(wireGeo, wireMat);
      root.add(wires);
      disposables.push(wireGeo, wireMat);
    }
  }

  // Generated Multi-Part Forest Trees
  if (procTrunkTransforms.length > 0) {
    const procTree = buildProceduralRealTree(textures);
    disposables.push(
      procTree.trunkGeo,
      procTree.trunkMat,
      procTree.crownGeo,
      procTree.crownMat,
    );

    const trunkInst = new THREE.InstancedMesh(
      procTree.trunkGeo,
      procTree.trunkMat,
      procTrunkTransforms.length,
    );
    const crownInst = new THREE.InstancedMesh(
      procTree.crownGeo,
      procTree.crownMat,
      procCrownTransforms.length,
    );
    trunkInst.castShadow = false;
    crownInst.castShadow = false;
    crownInst.receiveShadow = false;

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    procTrunkTransforms.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      crownInst.setMatrixAt(i, dummy.matrix);
      col.setHex(procCrownTransforms[i].tintHex ?? 0x3b6324);
      crownInst.setColorAt(i, col);
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    crownInst.instanceMatrix.needsUpdate = true;
    if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    crownInst.computeBoundingSphere();
    root.add(trunkInst, crownInst);
    disposables.push(trunkInst, crownInst);
  }

  return {
    root,
    towerMaterial,
    streetLampGlowMaterial,
    stationGlowMaterial,
    windowGlowMaterial: lsKit.windowGlowMaterial,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
