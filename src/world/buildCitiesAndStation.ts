import * as THREE from 'three';
import type { WorldAssetBundle } from './glbAssetPool';
import { buildInstancedFromGroup, type ModelTransform } from './instancingUtils';
import { buildLosSantosAssetKit } from './losSantosArchitecture';
import type { WorldTextureSet } from './proceduralTextures';
import {
  ALL_CURVED_ROADS,
  BLUE_ISLAND,
  CUSTOM_DISTRICTS,
  DESERT_STATE,
  GLACIER_STATE,
  HARBOR_STATE,
  HIGHWAY_WIDTH,
  isInCustomDistrict,
  isInGlacierState,
  isOnPavedSurface,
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
  updateParticles: (dt: number, elapsed: number) => void;
  dispose: () => void;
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
  const streetLampGlowMaterial = lsKit.streetBulbGlowMaterial;
  const stationGlowMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfffbeb,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  });
  disposables.push(towerMaterial, stationGlowMaterial);

  // ============================================================================
  // 1. STREETLIGHTS, WIRE NETS, GANTRIES, POLES & ARRANGED BOULEVARD TREES
  // ============================================================================
  const bushTransforms: ModelTransform[][] = assets.bushes.map(() => []);
  const glbTreeTransforms: ModelTransform[][] = assets.trees.map(() => []);
  const californiaPalmTransforms: ModelTransform[] = [];
  const flutedPoleTransforms: ModelTransform[] = [];
  const doubleStreetlightTransforms: ModelTransform[] = [];
  const streetWireNetTransforms: ModelTransform[] = [];
  const highwayGantryTransforms: ModelTransform[] = [];
  const hydrantTransforms: ModelTransform[] = [];
  const utilityPoleTransforms: ModelTransform[] = [];
  const powerLinePolylines: Array<Array<[number, number, number]>> = [];
  const rockTransforms: ModelTransform[] = [];
  const fenceUrbanTransforms: ModelTransform[] = [];
  const trafficLightTransforms: ModelTransform[] = [];
  const signStopTransforms: ModelTransform[] = [];
  const trashcanTransforms: ModelTransform[] = [];

  // Real CC0 GitHub Model Instance Queues
  const ghHouse2StoryTransforms: ModelTransform[] = [];
  const ghTownhouseTransforms: ModelTransform[] = [];
  const ghApartmentTransforms: ModelTransform[] = [];
  const ghSkyscraperTransforms: ModelTransform[] = [];
  const ghModernHouseTransforms: ModelTransform[] = [];
  const ghVillaTransforms: ModelTransform[] = [];
  const ghMallTransforms: ModelTransform[] = [];
  const ghChaletTransforms: ModelTransform[] = [];
  const ghDesertVillaTransforms: ModelTransform[] = [];
  const ghSnowPineTransforms: ModelTransform[] = [];
  const ghIcebergTransforms: ModelTransform[] = [];
  const ghCactusTransforms: ModelTransform[] = [];
  const ghDesertRockTransforms: ModelTransform[] = [];
  const ghBushTransforms: ModelTransform[] = [];
  const ghBridgeTransforms: ModelTransform[] = [];

  const hwHalf = HIGHWAY_WIDTH * 0.5; // 23m
  const poleOff = hwHalf + 2.5; // 25.5m
  const netOff = hwHalf + 4.0; // 27.0m
  const fenceOff = hwHalf + 4.8; // 27.8m
  const treeOff = hwHalf + 8.5; // 31.5m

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
      flutedPoleTransforms.push({
        x: px,
        y: py,
        z: pz,
        rotY: roadYaw - Math.PI / 2,
        scale: 1.0,
      });
      hydrantTransforms.push({
        x: px + s.tx * 1.1,
        y: py,
        z: pz + s.tz * 1.1,
        rotY: 0,
        scale: 1.0,
      });

      const palmX = s.x - nx * 21.5;
      const palmZ = s.z - nz * 21.5;
      if (!isInCustomDistrict(palmX, palmZ, 4)) {
        californiaPalmTransforms.push({
          x: palmX,
          y: 0.42,
          z: palmZ,
          rotY: i * 0.7,
          scale: 1.0 + (i % 3) * 0.12,
        });
      }

      const upX = s.x - nx * 23.0;
      const upZ = s.z - nz * 23.0;
      if (!isInCustomDistrict(upX, upZ, 4)) {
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
  }
  if (vespucciWirePts.length > 1) powerLinePolylines.push(vespucciWirePts);

  // Vinewood Hills Scenic Parkway Palms
  for (let i = 4; i < VINEWOOD_CURVE_SAMPLES.length - 4; i += 4) {
    const s = VINEWOOD_CURVE_SAMPLES[i];
    const len = Math.hypot(s.tx, s.tz) || 1;
    const nx = -s.tz / len;
    const nz = s.tx / len;
    const px = s.x - nx * 19.5;
    const pz = s.z - nz * 19.5;
    if (!isInCustomDistrict(px, pz, 4)) {
      californiaPalmTransforms.push({
        x: px,
        y: 0.4,
        z: pz,
        rotY: i * 1.1,
        scale: 1.08,
      });
    }
  }

  // Curved Boulevard & Freeway Palms + Streetlights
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
        californiaPalmTransforms.push({
          x: bx,
          y: 0.36,
          z: bz,
          rotY: i * 0.6,
          scale: 1.02 + (i % 3) * 0.1,
        });
      }
      const lx = s.x + nx * (cr.width * 0.5 + 1.8);
      const lz = s.z + nz * (cr.width * 0.5 + 1.8);
      if (!isInCustomDistrict(lx, lz, 4)) {
        flutedPoleTransforms.push({
          x: lx,
          y: 0.36,
          z: lz,
          rotY: roadYaw - Math.PI / 2,
          scale: 1.0,
        });
      }
    }
  });

  // Cross-Map E-W Expressway (46m wide, [-2780, 2780]): Streetlights, Wire Nets, Barriers & Arranged Trees
  for (let hx = -2780; hx <= 2780; hx += 48) {
    if (Math.abs(hx) < 185) continue; // Overpass clearance
    const crossesRoad =
      isOnPavedSurface(hx, -34, 0) || isOnPavedSurface(hx, 34, 0);

    if (!crossesRoad && !isInCustomDistrict(hx, -poleOff, 4)) {
      flutedPoleTransforms.push({ x: hx, y: 0.24, z: -poleOff, rotY: -Math.PI / 2, scale: 1.08 });
    }
    if (!crossesRoad && !isInCustomDistrict(hx, poleOff, 4)) {
      flutedPoleTransforms.push({ x: hx, y: 0.24, z: poleOff, rotY: Math.PI / 2, scale: 1.08 });
    }

    if (!crossesRoad && !isInCustomDistrict(hx, 0, 6)) {
      doubleStreetlightTransforms.push({ x: hx, y: 0.55, z: 0, rotY: Math.PI / 2, scale: 1.15 });
    }

    if (!crossesRoad && !isInCustomDistrict(hx, -fenceOff, 4)) {
      fenceUrbanTransforms.push({ x: hx, y: 0.2, z: -fenceOff, rotY: 0, scale: 1.35 });
    }
    if (!crossesRoad && !isInCustomDistrict(hx, fenceOff, 4)) {
      fenceUrbanTransforms.push({ x: hx, y: 0.2, z: fenceOff, rotY: 0, scale: 1.35 });
    }

    if (Math.abs(hx) % 96 < 48) {
      if (
        !isOnPavedSurface(hx, -treeOff, 3) &&
        !isInCustomDistrict(hx, -treeOff, 8) &&
        Math.abs(terrainHeightAt(hx, -treeOff)) < 1.5
      ) {
        if (hx < DESERT_STATE.maxX) {
          californiaPalmTransforms.push({ x: hx, y: 0, z: -treeOff, rotY: hx * 0.1, scale: 1.12 });
        } else if (Math.abs(hx) % 192 < 96) {
          californiaPalmTransforms.push({ x: hx, y: 0, z: -treeOff, rotY: hx * 0.1, scale: 1.15 });
        } else {
          glbTreeTransforms[Math.abs(hx) % glbTreeTransforms.length].push({
            x: hx,
            y: 0,
            z: -treeOff,
            rotY: hx * 0.15,
            scale: 1.05,
          });
        }
      }
      if (
        !isOnPavedSurface(hx, treeOff, 3) &&
        !isInCustomDistrict(hx, treeOff, 8) &&
        Math.abs(terrainHeightAt(hx, treeOff)) < 1.5
      ) {
        if (hx < DESERT_STATE.maxX) {
          californiaPalmTransforms.push({ x: hx, y: 0, z: treeOff, rotY: hx * 0.2, scale: 1.1 });
        } else if (Math.abs(hx) % 192 < 96) {
          californiaPalmTransforms.push({ x: hx, y: 0, z: treeOff, rotY: hx * 0.2, scale: 1.12 });
        } else {
          glbTreeTransforms[Math.abs(hx + 48) % glbTreeTransforms.length].push({
            x: hx,
            y: 0,
            z: treeOff,
            rotY: hx * 0.22,
            scale: 1.05,
          });
        }
      }
    }
  }

  // Chain-link steel wire street safety nets along E-W expressway
  for (let wx = -2700; wx <= 2700; wx += 14) {
    if (Math.abs(wx) < 185) continue;
    if (!isOnPavedSurface(wx, -34, 0) && !isInCustomDistrict(wx, -netOff, 3)) {
      streetWireNetTransforms.push({ x: wx, y: 0.28, z: -netOff, rotY: 0, scale: 1.0 });
    }
    if (!isOnPavedSurface(wx, 34, 0) && !isInCustomDistrict(wx, netOff, 3)) {
      streetWireNetTransforms.push({ x: wx, y: 0.28, z: netOff, rotY: 0, scale: 1.0 });
    }
  }

  // Cross-Map N-S Expressway (46m wide, [-2780, 2780]): Double Streetlights, Poles, Trees & Wire Nets
  for (let hz = -2780; hz <= 2780; hz += 48) {
    if (Math.abs(hz) < 140) continue;
    const crossesRoad =
      isOnPavedSurface(-34, hz, 0) || isOnPavedSurface(34, hz, 0);

    if (!crossesRoad && !isInCustomDistrict(-poleOff, hz, 4)) {
      flutedPoleTransforms.push({ x: -poleOff, y: 0.24, z: hz, rotY: 0, scale: 1.08 });
    }
    if (!crossesRoad && !isInCustomDistrict(poleOff, hz, 4)) {
      flutedPoleTransforms.push({ x: poleOff, y: 0.24, z: hz, rotY: Math.PI, scale: 1.08 });
    }
    if (!crossesRoad && !isInCustomDistrict(0, hz, 6)) {
      doubleStreetlightTransforms.push({ x: 0, y: 0.26, z: hz, rotY: 0, scale: 1.15 });
    }
    if (
      !crossesRoad &&
      Math.abs(hz) > 220 &&
      Math.abs(hz) < 1500 &&
      !isInCustomDistrict(0, hz, 6)
    ) {
      streetWireNetTransforms.push(
        { x: -netOff, y: 0.26, z: hz, rotY: Math.PI / 2, scale: 1.0 },
        { x: netOff, y: 0.26, z: hz, rotY: Math.PI / 2, scale: 1.0 },
      );
    }
    if (Math.abs(hz) % 96 < 48) {
      [-treeOff, treeOff].forEach((sideX, sIdx) => {
        if (
          !isOnPavedSurface(sideX, hz, 3) &&
          !isInCustomDistrict(sideX, hz, 8) &&
          Math.abs(terrainHeightAt(sideX, hz)) < 1.5
        ) {
          if (Math.abs(hz) % 192 < 96) {
            californiaPalmTransforms.push({
              x: sideX,
              y: 0,
              z: hz,
              rotY: hz * 0.14 + sIdx,
              scale: 1.12,
            });
          } else {
            glbTreeTransforms[Math.abs(hz + sIdx) % glbTreeTransforms.length].push({
              x: sideX,
              y: 0,
              z: hz,
              rotY: hz * 0.18,
              scale: 1.05,
            });
          }
        }
      });
    }
  }

  // Overhead Steel Truss Highway Sign Gantries across wide 46m freeway gateways
  [
    { x: -2020, z: 0, rotY: Math.PI / 2 },
    { x: -1560, z: 0, rotY: Math.PI / 2 },
    { x: -330, z: 0, rotY: Math.PI / 2 },
    { x: 330, z: 0, rotY: Math.PI / 2 },
    { x: 1380, z: 0, rotY: Math.PI / 2 },
    { x: 2020, z: 0, rotY: Math.PI / 2 },
    { x: 0, z: -1800, rotY: 0 },
    { x: 0, z: -560, rotY: 0 },
    { x: 0, z: 620, rotY: 0 },
    { x: 0, z: 1620, rotY: 0 },
  ].forEach((g) => {
    if (!isInCustomDistrict(g.x, g.z, 10)) {
      highwayGantryTransforms.push({ x: g.x, y: 0.24, z: g.z, rotY: g.rotY, scale: 1.0 });
    }
  });

  // Key Expressway & State Signal Intersections
  const keySignals: Array<[number, number]> = [
    [-2200, 0],
    [-975, 0],
    [-600, 0],
    [245, 0],
    [520, 0],
    [1180, 0],
    [0, -1000],
    [0, 960],
    [0, 1460],
    [1050, -1780],
    [1270, 760],
  ];
  keySignals.forEach(([sx, sz]) => {
    trafficLightTransforms.push({ x: sx - 25, y: 0.28, z: sz - 25, rotY: 0, scale: 1.05 });
    trafficLightTransforms.push({ x: sx + 25, y: 0.28, z: sz + 25, rotY: Math.PI, scale: 1.05 });
    signStopTransforms.push({ x: sx + 25, y: 0.28, z: sz - 25, rotY: -Math.PI / 2, scale: 1.05 });
  });

  // ============================================================================
  // 2. GRAND BRIDGES (GLACIER SUSPENSION BRIDGE & EAST HARBOR CAUSEWAY)
  // ============================================================================
  // Each gh_bridge is ~110.6m long along local X, 42m tall, 17.8m wide
  [1235, 1345, 1455, 1565].forEach((bx) => {
    ghBridgeTransforms.push({
      x: bx,
      y: -2.0,
      z: GLACIER_STATE.bridgeZ,
      rotY: 0,
      scale: 1.0,
    });
  });

  [2000, 2110, 2220].forEach((bx) => {
    ghBridgeTransforms.push({
      x: bx,
      y: -2.0,
      z: HARBOR_STATE.bridgeZ,
      rotY: 0,
      scale: 1.0,
    });
  });

  // ============================================================================
  // 3. ISLANDS, DESERT BOULEVARD & FROSTPEAK GLACIER INFRASTRUCTURE
  // ============================================================================
  // Blue Island Tropical Palms & Coastal Rocks
  for (let i = 0; i < 42; i++) {
    const ang = (i / 42) * Math.PI * 2;
    const r = 132 + (i % 3) * 14;
    const px = BLUE_ISLAND.islandCenterX + Math.cos(ang) * r;
    const pz = BLUE_ISLAND.islandCenterZ + Math.sin(ang) * r;
    const py = Math.max(0, terrainHeightAt(px, pz));
    californiaPalmTransforms.push({
      x: px,
      y: py,
      z: pz,
      rotY: ang * 2.1,
      scale: 0.95 + (i % 4) * 0.14,
    });
    if (i % 3 === 0) {
      const rx = BLUE_ISLAND.islandCenterX + Math.cos(ang + 0.1) * (r + 22);
      const rz = BLUE_ISLAND.islandCenterZ + Math.sin(ang + 0.1) * (r + 22);
      rockTransforms.push({
        x: rx,
        y: Math.max(-0.5, terrainHeightAt(rx, rz)),
        z: rz,
        rotY: ang,
        scale: 1.1 + (i % 3) * 0.4,
      });
    }
  }

  // East Harbor Island Arranged Coastal Palms & Streetlights
  for (let i = 0; i < 48; i++) {
    const ang = (i / 48) * Math.PI * 2;
    const r = HARBOR_STATE.islandRadius - 62 - (i % 2) * 18;
    const px = HARBOR_STATE.islandCenterX + Math.cos(ang) * r;
    const pz = HARBOR_STATE.islandCenterZ + Math.sin(ang) * r;
    if (isOnPavedSurface(px, pz, 4) || isInCustomDistrict(px, pz, 8)) continue;
    const py = terrainHeightAt(px, pz);
    if (py < 0.3) continue;
    californiaPalmTransforms.push({
      x: px,
      y: py,
      z: pz,
      rotY: ang * 1.8,
      scale: 1.05 + (i % 3) * 0.14,
    });
  }
  for (let hx = 2320; hx <= 2940; hx += 64) {
    flutedPoleTransforms.push({ x: hx, y: 1.9, z: HARBOR_STATE.bridgeZ - 16.5, rotY: -Math.PI / 2, scale: 1.02 });
    flutedPoleTransforms.push({ x: hx + 32, y: 1.9, z: HARBOR_STATE.bridgeZ + 16.5, rotY: Math.PI / 2, scale: 1.02 });
  }

  // Bone County Desert N-S Boulevard (-2200, z = -1020..1060)
  const desertWirePts: Array<[number, number, number]> = [];
  for (let z = -1000; z <= 1040; z += 56) {
    if (Math.abs(z) < 62) continue;
    flutedPoleTransforms.push({ x: -2220, y: 0.24, z, rotY: 0, scale: 1.05 });
    flutedPoleTransforms.push({ x: -2180, y: 0.24, z: z + 28, rotY: Math.PI, scale: 1.05 });
    utilityPoleTransforms.push({ x: -2223, y: 0.24, z, rotY: 0, scale: 1.0 });
    desertWirePts.push([-2223, 0.24, z]);
    if (Math.abs(z) % 112 < 56) {
      californiaPalmTransforms.push({ x: -2225, y: 0.1, z, rotY: z * 0.12, scale: 1.08 });
      californiaPalmTransforms.push({ x: -2175, y: 0.1, z: z + 28, rotY: z * 0.22, scale: 1.06 });
    }
  }
  if (desertWirePts.length > 1) powerLinePolylines.push(desertWirePts);

  // Frostpeak Glacier State Avenues & Arranged Snow Pines
  for (let x = 1660; x <= 2260; x += 56) {
    flutedPoleTransforms.push({ x, y: 0.24, z: GLACIER_STATE.bridgeZ - 19, rotY: -Math.PI / 2, scale: 1.05 });
    flutedPoleTransforms.push({ x, y: 0.24, z: GLACIER_STATE.bridgeZ + 19, rotY: Math.PI / 2, scale: 1.05 });
    if (Math.abs(x - GLACIER_STATE.centerX) > 36) {
      ghSnowPineTransforms.push({ x, y: 0, z: GLACIER_STATE.bridgeZ - 26, rotY: x * 0.2, scale: 1.05 });
      ghSnowPineTransforms.push({ x: x + 28, y: 0, z: GLACIER_STATE.bridgeZ + 26, rotY: x * 0.3, scale: 1.02 });
    }
  }
  for (let z = -2500; z <= -1680; z += 56) {
    if (Math.abs(z - GLACIER_STATE.bridgeZ) < 34) continue;
    flutedPoleTransforms.push({ x: GLACIER_STATE.centerX - 19, y: 0.24, z, rotY: 0, scale: 1.05 });
    flutedPoleTransforms.push({ x: GLACIER_STATE.centerX + 19, y: 0.24, z: z + 28, rotY: Math.PI, scale: 1.05 });
    ghSnowPineTransforms.push({
      x: GLACIER_STATE.centerX - 27,
      y: 0,
      z,
      rotY: z * 0.18,
      scale: 1.08,
    });
    ghSnowPineTransforms.push({
      x: GLACIER_STATE.centerX + 27,
      y: 0,
      z: z + 28,
      rotY: z * 0.25,
      scale: 1.0,
    });
  }

  // Existing Metro District Spurs: Streetlights, Wire Nets & Utility Wires
  const westsideWirePts: Array<[number, number, number]> = [];
  for (let z = -960; z <= -340; z += 52) {
    if (isInCustomDistrict(-400, z, 2)) continue;
    flutedPoleTransforms.push({ x: -419, y: 0.28, z, rotY: 0, scale: 1.04 });
    flutedPoleTransforms.push({ x: -381, y: 0.28, z: z + 26, rotY: Math.PI, scale: 1.04 });
    utilityPoleTransforms.push({ x: -421, y: 0.24, z, rotY: 0, scale: 1.0 });
    westsideWirePts.push([-421, 0.24, z]);
  }
  if (westsideWirePts.length > 1) powerLinePolylines.push(westsideWirePts);

  const swWirePts: Array<[number, number, number]> = [];
  for (let z = 45; z <= 470; z += 52) {
    flutedPoleTransforms.push({ x: -719, y: 0.28, z, rotY: 0, scale: 1.04 });
    utilityPoleTransforms.push({ x: -721, y: 0.24, z, rotY: 0, scale: 1.0 });
    swWirePts.push([-721, 0.24, z]);
  }
  if (swWirePts.length > 1) powerLinePolylines.push(swWirePts);

  const eastsideWirePts: Array<[number, number, number]> = [];
  for (let z = 45; z <= 730; z += 52) {
    if (isInCustomDistrict(1270, z, 2)) continue;
    doubleStreetlightTransforms.push({ x: 1270, y: 0.24, z, rotY: 0, scale: 1.05 });
    flutedPoleTransforms.push({ x: 1251, y: 0.24, z: z + 24, rotY: 0, scale: 1.04 });
    streetWireNetTransforms.push(
      { x: 1250, y: 0.24, z, rotY: Math.PI / 2, scale: 1.0 },
      { x: 1290, y: 0.24, z, rotY: Math.PI / 2, scale: 1.0 },
    );
    utilityPoleTransforms.push({ x: 1249, y: 0.24, z, rotY: 0, scale: 1.0 });
    eastsideWirePts.push([1249, 0.24, z]);
  }
  if (eastsideWirePts.length > 1) powerLinePolylines.push(eastsideWirePts);

  const southWirePts: Array<[number, number, number]> = [];
  for (let x = -1040; x <= -30; x += 52) {
    flutedPoleTransforms.push({ x, y: 0.24, z: 1441, rotY: -Math.PI / 2, scale: 1.04 });
    streetWireNetTransforms.push({ x, y: 0.24, z: 1440, rotY: 0, scale: 1.0 });
    utilityPoleTransforms.push({ x, y: 0.24, z: 1439, rotY: Math.PI / 2, scale: 1.0 });
    southWirePts.push([x, 0.24, 1439]);
  }
  if (southWirePts.length > 1) powerLinePolylines.push(southWirePts);

  // Framing corner streetlamps, hydrants & trashcans around GLB districts
  const SKIP_PERIMETER_KEYS = new Set([
    'american_road',
    'american_intersection',
    'road_hub',
    'road_1',
    'tunnel_road',
    'terrain',
    'forest_mountains',
  ]);

  CUSTOM_DISTRICTS.forEach((d, dIdx) => {
    if (SKIP_PERIMETER_KEYS.has(d.dedupeKey)) return;
    const minX = d.clearMinX + 4;
    const maxX = d.clearMaxX - 4;
    const minZ = d.clearMinZ + 4;
    const maxZ = d.clearMaxZ - 4;
    const corners: Array<[number, number, number]> = [
      [minX, minZ, 0],
      [maxX, minZ, -Math.PI / 2],
      [minX, maxZ, Math.PI / 2],
      [maxX, maxZ, Math.PI],
    ];
    corners.forEach(([px, pz, rot], cIdx) => {
      if (isOnPavedSurface(px, pz, -2)) return;
      if ((dIdx + cIdx) % 2 === 0) {
        flutedPoleTransforms.push({ x: px, y: 0.2, z: pz, rotY: rot, scale: 1.0 });
      }
      if (cIdx === 0) {
        trashcanTransforms.push({ x: px + 2, y: 0.2, z: pz + 2, rotY: 0.4, scale: 1.0 });
      }
      if (cIdx === 1 && dIdx % 2 === 0) {
        hydrantTransforms.push({ x: px - 2, y: 0.2, z: pz + 2, rotY: 0, scale: 1.0 });
      }
    });
  });

  // ============================================================================
  // 4. REAL TEXTURED GITHUB BUILDINGS ACROSS OPEN URBAN/SUBURBAN/ISLAND BLOCKS
  // ============================================================================
  const placedBuildings: Array<{ x: number; z: number }> = [];
  const canPlaceBuilding = (bx: number, bz: number, minDist = 54): boolean => {
    for (let i = 0; i < placedBuildings.length; i++) {
      const dx = bx - placedBuildings[i].x;
      const dz = bz - placedBuildings[i].z;
      if (dx * dx + dz * dz < minDist * minDist) return false;
    }
    return true;
  };

  // Urban & Suburban Grid Blocks + East Harbor Island + Outer Pockets
  const step = 84;
  for (let gx = -1640; gx <= 1640; gx += step) {
    for (let gz = -1520; gz <= 1520; gz += step) {
      const r1 = hash01(gx, gz, 1.3);
      const r2 = hash01(gx, gz, 2.7);
      const r3 = hash01(gx, gz, 4.1);
      const bx = gx + (r1 - 0.5) * 18;
      const bz = gz + (r2 - 0.5) * 18;

      if (bx < DESERT_STATE.maxX + 40) continue;
      if (isInGlacierState(bx, bz)) continue;
      if (isOnPavedSurface(bx, bz, 28)) continue;
      if (isInCustomDistrict(bx, bz, 32)) continue;
      const by = terrainHeightAt(bx, bz);
      if (Math.abs(by) > 0.25) continue;
      if (!canPlaceBuilding(bx, bz, 56)) continue;

      placedBuildings.push({ x: bx, z: bz });

      // Snap orientation cleanly to cardinal city blocks
      const rotCardinal = Math.floor(r3 * 4) * (Math.PI / 2);
      const distCenter = Math.hypot(bx, bz);
      const nearCorridor = Math.abs(bx) < 360 || Math.abs(bz) < 360;

      if (distCenter < 920 || (nearCorridor && r3 < 0.65)) {
        // High-rise / mid-rise downtown & commercial boulevard buildings
        if (r1 < 0.26) {
          ghSkyscraperTransforms.push({
            x: bx,
            y: by,
            z: bz,
            rotY: rotCardinal,
            scale: 0.85 + r2 * 0.35,
          });
        } else if (r1 < 0.56) {
          ghApartmentTransforms.push({
            x: bx,
            y: by,
            z: bz,
            rotY: rotCardinal,
            scale: 0.9 + r2 * 0.28,
          });
        } else if (r1 < 0.78) {
          ghMallTransforms.push({
            x: bx,
            y: by,
            z: bz,
            rotY: rotCardinal,
            scale: 0.9 + r2 * 0.2,
          });
        } else {
          ghTownhouseTransforms.push({
            x: bx,
            y: by,
            z: bz,
            rotY: rotCardinal,
            scale: 1.0 + r2 * 0.2,
          });
        }
      } else {
        // Suburban neighborhood: real 2-story upstairs houses, villas, modern homes & townhouses
        if (r1 < 0.3) {
          ghHouse2StoryTransforms.push({
            x: bx,
            y: by,
            z: bz,
            rotY: rotCardinal,
            scale: 0.95 + r2 * 0.22,
          });
        } else if (r1 < 0.54) {
          ghModernHouseTransforms.push({
            x: bx,
            y: by,
            z: bz,
            rotY: rotCardinal,
            scale: 0.95 + r2 * 0.22,
          });
        } else if (r1 < 0.76) {
          ghVillaTransforms.push({
            x: bx,
            y: by,
            z: bz,
            rotY: rotCardinal,
            scale: 0.9 + r2 * 0.2,
          });
        } else if (r1 < 0.9) {
          ghTownhouseTransforms.push({
            x: bx,
            y: by,
            z: bz,
            rotY: rotCardinal,
            scale: 1.0 + r2 * 0.22,
          });
        } else {
          ghApartmentTransforms.push({
            x: bx,
            y: by,
            z: bz,
            rotY: rotCardinal,
            scale: 0.85 + r2 * 0.2,
          });
        }

        // Arrange yard bush & tall tree next to residential lots when clear of roads
        const yardX = bx + 22;
        const yardZ = bz + 18;
        if (!isOnPavedSurface(yardX, yardZ, 8) && !isInCustomDistrict(yardX, yardZ, 12)) {
          ghBushTransforms.push({ x: yardX, y: by, z: yardZ, rotY: r2 * 6.2, scale: 1.0 + r3 * 0.3 });
          if (r2 > 0.45) {
            glbTreeTransforms[Math.floor(r1 * 10) % glbTreeTransforms.length].push({
              x: bx - 22,
              y: by,
              z: bz + 16,
              rotY: r1 * 6.2,
              scale: 0.95 + r3 * 0.22,
            });
          }
        }
      }
    }
  }

  // East Harbor Island Town Buildings (2360..3120, 400..1120)
  for (let hx = 2360; hx <= 3100; hx += 82) {
    for (let hz = 420; hz <= 1100; hz += 82) {
      const r1 = hash01(hx, hz, 6.4);
      const r2 = hash01(hx, hz, 7.1);
      const bx = hx + (r1 - 0.5) * 14;
      const bz = hz + (r2 - 0.5) * 14;
      if (Math.hypot(bx - HARBOR_STATE.islandCenterX, bz - HARBOR_STATE.islandCenterZ) > HARBOR_STATE.islandRadius - 75) {
        continue;
      }
      if (isOnPavedSurface(bx, bz, 26) || isInCustomDistrict(bx, bz, 28)) continue;
      const by = terrainHeightAt(bx, bz);
      if (by < 1.1) continue;
      if (!canPlaceBuilding(bx, bz, 54)) continue;
      placedBuildings.push({ x: bx, z: bz });

      const rotCardinal = Math.floor(r2 * 4) * (Math.PI / 2);
      if (r1 < 0.35) {
        ghVillaTransforms.push({ x: bx, y: by, z: bz, rotY: rotCardinal, scale: 0.95 + r2 * 0.15 });
      } else if (r1 < 0.65) {
        ghModernHouseTransforms.push({ x: bx, y: by, z: bz, rotY: rotCardinal, scale: 1.0 + r2 * 0.15 });
      } else if (r1 < 0.85) {
        ghHouse2StoryTransforms.push({ x: bx, y: by, z: bz, rotY: rotCardinal, scale: 1.0 });
      } else {
        ghMallTransforms.push({ x: bx, y: by, z: bz, rotY: rotCardinal, scale: 0.85 });
      }
    }
  }

  // ============================================================================
  // 5. FROSTPEAK GLACIER ICE STATE (CHALETS, SNOW PINES & MASSIVE ICEBERGS)
  // ============================================================================
  // Alpine Chalets in flat Glacier Town (dist < 640)
  for (let gx = GLACIER_STATE.centerX - 580; gx <= GLACIER_STATE.centerX + 580; gx += 76) {
    for (let gz = GLACIER_STATE.centerZ - 580; gz <= GLACIER_STATE.centerZ + 580; gz += 76) {
      const r1 = hash01(gx, gz, 11.2);
      const r2 = hash01(gx, gz, 13.7);
      const bx = gx + (r1 - 0.5) * 14;
      const bz = gz + (r2 - 0.5) * 14;
      if (Math.hypot(bx - GLACIER_STATE.centerX, bz - GLACIER_STATE.centerZ) > 610) continue;
      if (isOnPavedSurface(bx, bz, 22) || isInCustomDistrict(bx, bz, 24)) continue;
      const by = terrainHeightAt(bx, bz);
      if (Math.abs(by) > 0.3) continue;

      const rotCardinal = Math.floor(r1 * 4) * (Math.PI / 2);
      ghChaletTransforms.push({
        x: bx,
        y: by,
        z: bz,
        rotY: rotCardinal,
        scale: 0.95 + r2 * 0.3,
      });

      const px = bx + 20;
      const pz = bz + 16;
      if (!isOnPavedSurface(px, pz, 8)) {
        ghSnowPineTransforms.push({
          x: px,
          y: Math.max(0, terrainHeightAt(px, pz)),
          z: pz,
          rotY: r2 * Math.PI * 2,
          scale: 0.95 + r1 * 0.4,
        });
      }
    }
  }

  // Snowy Pines & Icebergs across Glacier State slopes and Glacial Bay
  for (let i = 0; i < 420; i++) {
    const r1 = hash01(i, 3.1, 17.5);
    const r2 = hash01(i, 7.4, 23.1);
    const r3 = hash01(i, 9.2, 29.8);
    const gx = GLACIER_STATE.centerX + (r1 * 2 - 1) * 1020;
    const gz = GLACIER_STATE.centerZ + (r2 * 2 - 1) * 1020;
    if (!isInGlacierState(gx, gz)) continue;
    if (isOnPavedSurface(gx, gz, 12) || isInCustomDistrict(gx, gz, 20)) continue;
    const gy = terrainHeightAt(gx, gz);
    if (gy < 0) continue;

    if (gy > 22 && i % 5 === 0) {
      ghIcebergTransforms.push({
        x: gx,
        y: gy - 1.5,
        z: gz,
        rotY: r3 * Math.PI * 2,
        scale: 0.9 + r1 * 0.85,
      });
    } else {
      ghSnowPineTransforms.push({
        x: gx,
        y: gy,
        z: gz,
        rotY: r3 * Math.PI * 2,
        scale: 0.85 + r1 * 0.65,
      });
    }
  }

  // Glacial Bay Channel Icebergs (north & south of Glacier Bridge)
  for (let i = 0; i < 18; i++) {
    const r1 = hash01(i, 5.1, 31.2);
    const r2 = hash01(i, 8.7, 37.9);
    const ix = 1210 + r1 * 370;
    const side = i % 2 === 0 ? -1 : 1;
    const iz = GLACIER_STATE.bridgeZ + side * (72 + r2 * 195);
    if (Math.hypot(ix - 1395, iz - -1780) < 285) {
      ghIcebergTransforms.push({
        x: ix,
        y: -2.5,
        z: iz,
        rotY: r1 * Math.PI * 2,
        scale: 0.75 + r2 * 0.9,
      });
    }
  }

  // ============================================================================
  // 6. BONE COUNTY DRY SAND DESERT STATE (VILLAS, CACTI & SANDSTONE ROCKS)
  // ============================================================================
  // Arranged Desert Villas along Desert Boulevard (x = -2200) & flat desert settlements
  for (let z = -960; z <= 1020; z += 92) {
    if (Math.abs(z) < 75) continue;
    [-2278, -2122].forEach((vx, sideIdx) => {
      if (isOnPavedSurface(vx, z, 22) || isInCustomDistrict(vx, z, 24)) return;
      const vy = terrainHeightAt(vx, z);
      if (Math.abs(vy) > 0.35) return;
      ghDesertVillaTransforms.push({
        x: vx,
        y: vy,
        z,
        rotY: sideIdx === 0 ? Math.PI / 2 : -Math.PI / 2,
        scale: 1.0 + hash01(vx, z, 2.2) * 0.25,
      });
    });
  }

  // Scattered Cacti, Sandstone Rocks & Dry Desert Scrub across Sand Dunes
  for (let i = 0; i < 650; i++) {
    const r1 = hash01(i, 4.3, 41.7);
    const r2 = hash01(i, 6.8, 43.9);
    const r3 = hash01(i, 9.1, 47.3);
    const dx = DESERT_STATE.minX + 80 + r1 * (DESERT_STATE.maxX - DESERT_STATE.minX - 140);
    const dz = DESERT_STATE.minZ + 80 + r2 * (DESERT_STATE.maxZ - DESERT_STATE.minZ - 160);
    if (isOnPavedSurface(dx, dz, 14) || isInCustomDistrict(dx, dz, 18)) continue;
    const dy = terrainHeightAt(dx, dz);
    if (dy < 0) continue;

    if (i % 3 === 0) {
      ghDesertRockTransforms.push({
        x: dx,
        y: dy - 0.3,
        z: dz,
        rotY: r3 * Math.PI * 2,
        scale: 0.8 + r1 * 1.15,
      });
    } else if (i % 7 === 0) {
      ghBushTransforms.push({
        x: dx,
        y: dy,
        z: dz,
        rotY: r2 * Math.PI * 2,
        scale: 0.75 + r3 * 0.45,
        tintHex: 0xa39252, // sun-baked dry desert scrub
      });
    } else {
      ghCactusTransforms.push({
        x: dx,
        y: dy,
        z: dz,
        rotY: r3 * Math.PI * 2,
        scale: 0.85 + r2 * 0.65,
      });
    }
  }

  // ============================================================================
  // 7. EXPANDED HILLSIDE FORESTS, ARRANGED PARKWAY TREES & BUSHES
  // ============================================================================
  const procTrunkTransforms: ModelTransform[] = [];
  const procCrownTransforms: ModelTransform[] = [];
  const foliagePalette = [0x3b6324, 0x4b742b, 0x2f531e, 0x597d31, 0x436827];

  const totalForestSamples = 3400;
  for (let i = 0; i < totalForestSamples; i++) {
    const r1 = hash01(i, 1.1, 51.4);
    const r2 = hash01(i, 2.3, 53.7);
    const r3 = hash01(i, 3.7, 59.2);

    const tx = (r1 * 2 - 1) * 3350;
    const tz = (r2 * 2 - 1) * 3350;

    if (tx < DESERT_STATE.maxX || isInGlacierState(tx, tz)) continue;
    if (isOnPavedSurface(tx, tz, 11.0) || isInCustomDistrict(tx, tz, 22)) continue;

    const ty = terrainHeightAt(tx, tz);
    if (ty < 8.5) continue;

    const scale = 1.0 + r3 * 0.72;
    const rotY = r1 * Math.PI * 2;

    if (i % 5 === 0) {
      californiaPalmTransforms.push({ x: tx, y: ty, z: tz, rotY, scale: 0.92 + r3 * 0.32 });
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
        scale: scale * 1.08,
      });
    }

    if (i % 4 === 0 && ty > 11.5) {
      if (i % 8 === 0) {
        ghBushTransforms.push({
          x: tx + (r3 - 0.5) * 5.0,
          y: ty,
          z: tz + (r1 - 0.5) * 5.0,
          rotY: rotY * 1.3,
          scale: 0.95 + r3 * 0.5,
        });
      } else {
        bushTransforms[i % bushTransforms.length].push({
          x: tx + (r3 - 0.5) * 5.0,
          y: ty,
          z: tz + (r1 - 0.5) * 5.0,
          rotY: rotY * 1.3,
          scale: 1.05 + r3 * 0.55,
        });
      }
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

  // Emit Original Street Infrastructure & Foliage GPU Instanced Batches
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
    assets.streetlight,
    doubleStreetlightTransforms,
    !isSoftwareGl,
    false,
    disposables,
  );
  buildInstancedFromGroup(
    root,
    lsKit.streetWireNet,
    streetWireNetTransforms,
    false,
    true,
    disposables,
  );
  buildInstancedFromGroup(
    root,
    lsKit.highwayGantry,
    highwayGantryTransforms,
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
  buildInstancedFromGroup(root, assets.rockBoulder, rockTransforms, false, false, disposables);
  buildInstancedFromGroup(root, assets.trafficLight, trafficLightTransforms, false, false, disposables);
  buildInstancedFromGroup(root, assets.signStop, signStopTransforms, false, false, disposables);
  buildInstancedFromGroup(root, assets.trashcan, trashcanTransforms, false, false, disposables);

  // Emit All 15 Real CC0 GitHub GLB Batches via GPU InstancedMesh
  const castShadows = !isSoftwareGl;
  buildInstancedFromGroup(root, assets.ghHouse2Story, ghHouse2StoryTransforms, castShadows, true, disposables);
  buildInstancedFromGroup(root, assets.ghTownhouse, ghTownhouseTransforms, castShadows, true, disposables);
  buildInstancedFromGroup(root, assets.ghApartment, ghApartmentTransforms, castShadows, true, disposables);
  buildInstancedFromGroup(root, assets.ghSkyscraper, ghSkyscraperTransforms, castShadows, true, disposables);
  buildInstancedFromGroup(root, assets.ghModernHouse, ghModernHouseTransforms, castShadows, true, disposables);
  buildInstancedFromGroup(root, assets.ghVilla, ghVillaTransforms, castShadows, true, disposables);
  buildInstancedFromGroup(root, assets.ghMall, ghMallTransforms, castShadows, true, disposables);
  buildInstancedFromGroup(root, assets.ghChalet, ghChaletTransforms, castShadows, true, disposables);
  buildInstancedFromGroup(root, assets.ghDesertVilla, ghDesertVillaTransforms, castShadows, true, disposables);
  buildInstancedFromGroup(root, assets.ghSnowPine, ghSnowPineTransforms, false, true, disposables);
  buildInstancedFromGroup(root, assets.ghIceberg, ghIcebergTransforms, castShadows, true, disposables);
  buildInstancedFromGroup(root, assets.ghCactus, ghCactusTransforms, false, true, disposables);
  buildInstancedFromGroup(root, assets.ghDesertRock, ghDesertRockTransforms, false, true, disposables);
  buildInstancedFromGroup(root, assets.ghBush, ghBushTransforms, false, false, disposables);
  buildInstancedFromGroup(root, assets.ghBridge, ghBridgeTransforms, castShadows, true, disposables);

  // ============================================================================
  // 8. SAGGING CATENARY OVERHEAD POWER LINES BETWEEN UTILITY POLES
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

  // ============================================================================
  // 9. ATMOSPHERIC DUST MOTES & GLACIER SNOW FLURRIES (LIGHTWEIGHT THREE.POINTS)
  // ============================================================================
  const particleSprite = createSoftParticleSprite();
  disposables.push(particleSprite);

  const dustCount = isSoftwareGl ? 650 : 1400;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const r1 = hash01(i, 1.7, 71.1);
    const r2 = hash01(i, 3.9, 73.3);
    const r3 = hash01(i, 5.2, 79.7);
    // Concentrate extra dust motes in Bone County Sand Desert & across sunny urban streets
    const inDesertBias = i % 2 === 0;
    const px = inDesertBias
      ? DESERT_STATE.minX + r1 * (DESERT_STATE.maxX - DESERT_STATE.minX + 350)
      : (r1 * 2 - 1) * 3200;
    const pz = inDesertBias
      ? DESERT_STATE.minZ + r2 * (DESERT_STATE.maxZ - DESERT_STATE.minZ)
      : (r2 * 2 - 1) * 3200;
    dustPositions[i * 3] = px;
    dustPositions[i * 3 + 1] = 2.0 + r3 * 48.0;
    dustPositions[i * 3 + 2] = pz;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    map: particleSprite,
    color: 0xf7e4b4,
    size: 4.2,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  root.add(dustPoints);
  disposables.push(dustGeo, dustMat);

  const snowCount = isSoftwareGl ? 450 : 900;
  const snowPositions = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    const r1 = hash01(i, 2.4, 83.1);
    const r2 = hash01(i, 4.8, 89.3);
    const r3 = hash01(i, 6.1, 97.7);
    snowPositions[i * 3] = GLACIER_STATE.centerX + (r1 * 2 - 1) * 950;
    snowPositions[i * 3 + 1] = 2.0 + r3 * 90.0;
    snowPositions[i * 3 + 2] = GLACIER_STATE.centerZ + (r2 * 2 - 1) * 950;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  const snowMat = new THREE.PointsMaterial({
    map: particleSprite,
    color: 0xf0f8ff,
    size: 3.4,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;
  root.add(snowPoints);
  disposables.push(snowGeo, snowMat);

  const updateParticles = (dt: number, elapsed: number) => {
    const dustArr = dustGeo.attributes.position.array as Float32Array;
    for (let i = 0; i < dustCount; i++) {
      const i3 = i * 3;
      dustArr[i3] += (2.8 + Math.sin(elapsed * 0.4 + i) * 1.4) * dt;
      dustArr[i3 + 1] += Math.sin(elapsed * 0.9 + i * 0.7) * 0.45 * dt;
      dustArr[i3 + 2] += (1.1 + Math.cos(elapsed * 0.35 + i) * 0.9) * dt;
      if (dustArr[i3] > 3400) dustArr[i3] = -3400;
      if (dustArr[i3 + 2] > 3400) dustArr[i3 + 2] = -3400;
      if (dustArr[i3 + 1] < 1.8) dustArr[i3 + 1] = 48.0;
      if (dustArr[i3 + 1] > 52.0) dustArr[i3 + 1] = 2.2;
    }
    dustGeo.attributes.position.needsUpdate = true;

    const snowArr = snowGeo.attributes.position.array as Float32Array;
    const minSX = GLACIER_STATE.centerX - 950;
    const maxSX = GLACIER_STATE.centerX + 950;
    for (let i = 0; i < snowCount; i++) {
      const i3 = i * 3;
      snowArr[i3] += Math.sin(elapsed * 0.8 + i) * 1.8 * dt;
      snowArr[i3 + 1] -= 5.8 * dt;
      snowArr[i3 + 2] += Math.cos(elapsed * 0.65 + i * 0.5) * 1.4 * dt;
      if (snowArr[i3 + 1] < 1.5) snowArr[i3 + 1] = 92.0;
      if (snowArr[i3] < minSX) snowArr[i3] = maxSX;
      if (snowArr[i3] > maxSX) snowArr[i3] = minSX;
    }
    snowGeo.attributes.position.needsUpdate = true;
  };

  return {
    root,
    towerMaterial,
    streetLampGlowMaterial,
    stationGlowMaterial,
    windowGlowMaterial: lsKit.windowGlowMaterial,
    updateParticles,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
