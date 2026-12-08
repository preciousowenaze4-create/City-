import * as THREE from 'three';
import type { WorldAssetBundle } from './glbAssetPool';
import { buildInstancedFromGroup, type ModelTransform } from './instancingUtils';
import { buildLosSantosAssetKit } from './losSantosArchitecture';
import type { WorldTextureSet } from './proceduralTextures';
import {
  ALL_CURVED_ROADS,
  BLUE_ISLAND,
  CUSTOM_DISTRICTS,
  isInCustomDistrict,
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
  // 1. STREETLIGHTS, STREET WIRE NETS, OVERHEAD GANTRIES, POLES & PALMS ONLY
  // (All urban/roadside bushes removed; bushes kept only on outer mountain hills)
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

  // Vespucci Coastal Boulevard palms, fluted poles, hydrants & power lines
  const vespucciWirePts: Array<[number, number, number]> = [];
  for (let i = 4; i < VESPUCCI_CURVE_SAMPLES.length - 4; i += 3) {
    const s = VESPUCCI_CURVE_SAMPLES[i];
    const len = Math.hypot(s.tx, s.tz) || 1;
    const nx = -s.tz / len;
    const nz = s.tx / len;
    const roadYaw = Math.atan2(s.tx, s.tz);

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
      hydrantTransforms.push({
        x: px + s.tx * 1.1,
        y: py,
        z: pz + s.tz * 1.1,
        rotY: 0,
        scale: 1.0,
      });

      const palmX = s.x - nx * 11.4;
      const palmZ = s.z - nz * 11.4;
      if (!isInCustomDistrict(palmX, palmZ, 2)) {
        californiaPalmTransforms.push({
          x: palmX,
          y: 0.42,
          z: palmZ,
          rotY: i * 0.7,
          scale: 0.95 + (i % 3) * 0.12,
        });
      }

      const upX = s.x - nx * 12.6;
      const upZ = s.z - nz * 12.6;
      if (!isInCustomDistrict(upX, upZ, 2)) {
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

  // Vinewood Hills Scenic Parkway Palms (no bushes on roadside)
  for (let i = 4; i < VINEWOOD_CURVE_SAMPLES.length - 4; i += 4) {
    const s = VINEWOOD_CURVE_SAMPLES[i];
    const len = Math.hypot(s.tx, s.tz) || 1;
    const nx = -s.tz / len;
    const nz = s.tx / len;
    const px = s.x - nx * 10.5;
    const pz = s.z - nz * 10.5;
    if (!isInCustomDistrict(px, pz, 2)) {
      californiaPalmTransforms.push({
        x: px,
        y: 0.4,
        z: pz,
        rotY: i * 1.1,
        scale: 1.05,
      });
    }
  }

  // Curved Boulevard & Freeway Palms + Streetlights (ZERO urban bushes)
  ALL_CURVED_ROADS.forEach((cr, crIdx) => {
    for (let i = 0; i < cr.samples.length; i += 8) {
      const s = cr.samples[i];
      const len = Math.hypot(s.tx, s.tz) || 1;
      const nx = -s.tz / len;
      const nz = s.tx / len;
      const roadYaw = Math.atan2(s.tx, s.tz);
      const bx = s.x - nx * (cr.width * 0.5 + cr.sidewalk + 1.8);
      const bz = s.z - nz * (cr.width * 0.5 + cr.sidewalk + 1.8);
      if ((i + crIdx) % 2 === 0 && !isInCustomDistrict(bx, bz, 2)) {
        californiaPalmTransforms.push({
          x: bx,
          y: 0.36,
          z: bz,
          rotY: i * 0.6,
          scale: 0.98 + (i % 3) * 0.1,
        });
      }
      const lx = s.x + nx * (cr.width * 0.5 + 1.6);
      const lz = s.z + nz * (cr.width * 0.5 + 1.6);
      if (!isInCustomDistrict(lx, lz, 2)) {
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

  // Cross-Map E-W Expressway: Double Median Streetlights, Street Wire Nets, Barriers & Palms
  for (let hx = -1300; hx <= 1360; hx += 44) {
    if (Math.abs(hx) < 165) continue;
    flutedPoleTransforms.push({ x: hx, y: 0.24, z: -20.5, rotY: -Math.PI / 2, scale: 1.05 });
    flutedPoleTransforms.push({ x: hx, y: 0.24, z: 20.5, rotY: Math.PI / 2, scale: 1.05 });

    // Double-arm center median streetlights along open expressway stretches
    if (
      Math.abs(hx - -980) > 28 &&
      Math.abs(hx - -760) > 28 &&
      Math.abs(hx - -580) > 28 &&
      Math.abs(hx - -110) > 28 &&
      Math.abs(hx - 220) > 28 &&
      Math.abs(hx - 483) > 28 &&
      Math.abs(hx - 1018) > 28
    ) {
      doubleStreetlightTransforms.push({ x: hx, y: 0.55, z: 0, rotY: Math.PI / 2, scale: 1.05 });
    }

    if (!isOnPavedSurface(hx, -24, -1) && !isInCustomDistrict(hx, -24, 4)) {
      fenceUrbanTransforms.push({ x: hx, y: 0.2, z: -22.2, rotY: 0, scale: 1.35 });
    }
    if (!isOnPavedSurface(hx, 24, -1) && !isInCustomDistrict(hx, 24, 4)) {
      fenceUrbanTransforms.push({ x: hx, y: 0.2, z: 22.2, rotY: 0, scale: 1.35 });
    }
    if (Math.abs(hx) % 88 === 0) {
      if (!isInCustomDistrict(hx, -26, 4)) {
        californiaPalmTransforms.push({ x: hx, y: 0, z: -25.5, rotY: hx * 0.1, scale: 1.08 });
      }
      if (!isInCustomDistrict(hx, 26, 4)) {
        californiaPalmTransforms.push({ x: hx, y: 0, z: 25.5, rotY: hx * 0.2, scale: 1.04 });
      }
    }
  }

  // Chain-link steel wire street safety nets along expressways (leaving road openings clear!)
  for (let wx = -1260; wx <= 1320; wx += 12) {
    if (Math.abs(wx) < 170) continue;
    if (!isOnPavedSurface(wx, -21.8, 0) && !isInCustomDistrict(wx, -22, 3)) {
      streetWireNetTransforms.push({ x: wx, y: 0.28, z: -21.6, rotY: 0, scale: 1.0 });
    }
    if (!isOnPavedSurface(wx, 21.8, 0) && !isInCustomDistrict(wx, 22, 3)) {
      streetWireNetTransforms.push({ x: wx, y: 0.28, z: 21.6, rotY: 0, scale: 1.0 });
    }
  }

  // Cross-Map N-S Expressway: Double Streetlights, Streetlights & Wire Nets
  for (let hz = -1130; hz <= 1330; hz += 44) {
    if (Math.abs(hz) < 120) continue;
    if (hz > -890 && hz < -630) continue; // city_road_hub
    if (hz > 455 && hz < 505) continue; // tunnel_road
    if (!isInCustomDistrict(-20.5, hz, 4)) {
      flutedPoleTransforms.push({ x: -20.5, y: 0.24, z: hz, rotY: 0, scale: 1.05 });
    }
    if (!isInCustomDistrict(20.5, hz, 4)) {
      flutedPoleTransforms.push({ x: 20.5, y: 0.24, z: hz, rotY: Math.PI, scale: 1.05 });
    }
    if (Math.abs(hz - -250) > 25 && Math.abs(hz - 745) > 25 && Math.abs(hz - 1145) > 25) {
      doubleStreetlightTransforms.push({ x: 0, y: 0.26, z: hz, rotY: 0, scale: 1.05 });
    }
    if (Math.abs(hz) > 200 && Math.abs(hz) < 430) {
      streetWireNetTransforms.push(
        { x: -21.6, y: 0.26, z: hz, rotY: Math.PI / 2, scale: 1.0 },
        { x: 21.6, y: 0.26, z: hz, rotY: Math.PI / 2, scale: 1.0 },
      );
    }
  }

  // Overhead Steel Truss Highway Sign Gantries across main freeway gateways
  highwayGantryTransforms.push(
    { x: -340, y: 0.24, z: 0, rotY: Math.PI / 2, scale: 1.0 },
    { x: 340, y: 0.24, z: 0, rotY: Math.PI / 2, scale: 1.0 },
    { x: -910, y: 0.24, z: 0, rotY: Math.PI / 2, scale: 1.0 },
    { x: 960, y: 0.24, z: 0, rotY: Math.PI / 2, scale: 1.0 },
    { x: 0, y: 0.24, z: -380, rotY: 0, scale: 1.0 },
    { x: 0, y: 0.24, z: 620, rotY: 0, scale: 1.0 },
  );

  // Key Expressway & Boulevard Signal Intersections
  const keySignals: Array<[number, number]> = [
    [-980, 0],
    [-580, 0],
    [-110, 0],
    [220, 0],
    [483, 0],
    [1018, 0],
    [0, -760],
    [0, 745],
    [0, 1145],
    [-295, 385],
    [442, 745],
  ];
  keySignals.forEach(([sx, sz]) => {
    trafficLightTransforms.push({ x: sx - 19, y: 0.28, z: sz - 19, rotY: 0, scale: 1.0 });
    trafficLightTransforms.push({ x: sx + 19, y: 0.28, z: sz + 19, rotY: Math.PI, scale: 1.0 });
    signStopTransforms.push({ x: sx + 19, y: 0.28, z: sz - 19, rotY: -Math.PI / 2, scale: 1.0 });
  });

  // ============================================================================
  // 2. BLUE ISLAND TROPICAL PALMS & COASTAL ROCKS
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

  // ============================================================================
  // 3. DISTRICT AVENUES: STREETLIGHTS, WIRE NETS, UTILITY WIRES & PALMS (NO BUSHES)
  // ============================================================================
  // Westside N-S Boulevard (-320, -730..-270) streetlights, palms, wire nets & utility lines
  const westsideWirePts: Array<[number, number, number]> = [];
  for (let z = -730; z <= -270; z += 44) {
    if (isInCustomDistrict(-320, z, 0)) continue;
    flutedPoleTransforms.push({ x: -335, y: 0.32, z, rotY: 0, scale: 1.02 });
    flutedPoleTransforms.push({ x: -305, y: 0.32, z: z + 22, rotY: Math.PI, scale: 1.02 });
    utilityPoleTransforms.push({ x: -337, y: 0.24, z, rotY: 0, scale: 1.0 });
    westsideWirePts.push([-337, 0.24, z]);
  }
  if (westsideWirePts.length > 1) powerLinePolylines.push(westsideWirePts);

  // SW Boulevard (-580, 35..365 & -295, 405..725) streetlights & utility poles
  const swWirePts: Array<[number, number, number]> = [];
  for (let z = 45; z <= 365; z += 44) {
    flutedPoleTransforms.push({ x: -595, y: 0.3, z, rotY: 0, scale: 1.02 });
    utilityPoleTransforms.push({ x: -597, y: 0.24, z, rotY: 0, scale: 1.0 });
    swWirePts.push([-597, 0.24, z]);
  }
  if (swWirePts.length > 1) powerLinePolylines.push(swWirePts);

  for (let z = 405; z <= 725; z += 44) {
    flutedPoleTransforms.push({ x: -310, y: 0.3, z, rotY: 0, scale: 1.02 });
    californiaPalmTransforms.push({ x: -278, y: 0.18, z, rotY: z * 0.1, scale: 1.04 });
  }

  // East Midtown Avenue (1018, 40..550) double streetlights, wire nets & overhead wires
  const eastsideWirePts: Array<[number, number, number]> = [];
  for (let z = 45; z <= 550; z += 46) {
    if (Math.abs(z - 220) < 22 || Math.abs(z - 480) < 22) continue;
    doubleStreetlightTransforms.push({ x: 1018, y: 0.24, z, rotY: 0, scale: 1.0 });
    flutedPoleTransforms.push({ x: 1003, y: 0.24, z: z + 20, rotY: 0, scale: 1.04 });
    streetWireNetTransforms.push(
      { x: 1002.2, y: 0.24, z, rotY: Math.PI / 2, scale: 1.0 },
      { x: 1033.8, y: 0.24, z, rotY: Math.PI / 2, scale: 1.0 },
    );
    utilityPoleTransforms.push({ x: 1001, y: 0.24, z, rotY: 0, scale: 1.0 });
    eastsideWirePts.push([1001, 0.24, z]);
  }
  if (eastsideWirePts.length > 1) powerLinePolylines.push(eastsideWirePts);

  // Southside NYC <-> Forest Parkway Boulevard (z = 1145, -750..-25) streetlights & utility lines
  const southWirePts: Array<[number, number, number]> = [];
  for (let x = -740; x <= -40; x += 48) {
    flutedPoleTransforms.push({ x, y: 0.24, z: 1130, rotY: -Math.PI / 2, scale: 1.04 });
    streetWireNetTransforms.push({ x, y: 0.24, z: 1129, rotY: 0, scale: 1.0 });
    utilityPoleTransforms.push({ x, y: 0.24, z: 1128, rotY: Math.PI / 2, scale: 1.0 });
    southWirePts.push([x, 0.24, 1128]);
  }
  if (southWirePts.length > 1) powerLinePolylines.push(southWirePts);

  // NE Metro Avenue (205, -730..-295) & North-West Parkway (z = -810, -820..-200)
  for (let z = -730; z <= -295; z += 48) {
    flutedPoleTransforms.push({ x: 190, y: 0.24, z, rotY: 0, scale: 1.02 });
    californiaPalmTransforms.push({ x: 221, y: 0.2, z, rotY: z * 0.15, scale: 1.04 });
  }
  for (let x = -820; x <= -200; x += 52) {
    flutedPoleTransforms.push({ x, y: 0.24, z: -795, rotY: -Math.PI / 2, scale: 1.02 });
    californiaPalmTransforms.push({ x, y: 0.2, z: -826, rotY: x * 0.12, scale: 1.04 });
  }

  // Framing corner streetlamps, hydrants & trashcans around building GLB districts (NO bushes!)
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
  // 4. EXPANDED SAN ANDREAS HILLSIDE FORESTS & MOUNTAIN BUSHES (OUTER HILLS ONLY)
  // ============================================================================
  const procTrunkTransforms: ModelTransform[] = [];
  const procCrownTransforms: ModelTransform[] = [];
  const foliagePalette = [0x3b6324, 0x4b742b, 0x2f531e, 0x597d31, 0x436827];

  const totalForestSamples = 2200;
  for (let i = 0; i < totalForestSamples; i++) {
    const r1 = Math.abs(Math.sin(i * 12.9898 + 4.1414) * 43758.5453) % 1;
    const r2 = Math.abs(Math.sin(i * 78.233 + 1.928) * 29481.7123) % 1;
    const r3 = Math.abs(Math.sin(i * 45.164 + 8.311) * 19283.4129) % 1;

    const tx = (r1 * 2 - 1) * 2350;
    const tz = (r2 * 2 - 1) * 2350;

    if (isOnPavedSurface(tx, tz, 10.0) || isInCustomDistrict(tx, tz, 22)) continue;
    const inOcean =
      Math.hypot(tx - BLUE_ISLAND.oceanCenterX, tz - BLUE_ISLAND.oceanCenterZ) <
      BLUE_ISLAND.oceanRadius + 15;
    if (inOcean) continue;

    const ty = terrainHeightAt(tx, tz);
    // Keep mountain trees & bushes strictly on outer high mountain ridges (y > 8.5)
    if (ty < 8.5) continue;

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

    if (i % 4 === 0 && ty > 12.0) {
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

  // Emit All GPU Instanced Street Infrastructure & Outer Mountain Foliage Batches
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

  // ============================================================================
  // 5. REAL SAGGING CATENARY OVERHEAD POWER LINES BETWEEN UTILITY POLES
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
