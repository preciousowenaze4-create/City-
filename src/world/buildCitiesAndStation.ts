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
  // 1. REALISTIC CALIFORNIA PALMS, STREETLIGHTS, UTILITY POLES & FOLIAGE ONLY
  // (All fake boxy houses, dummy buildings, stations, arenas & garages removed)
  // ============================================================================
  const bushTransforms: ModelTransform[][] = assets.bushes.map(() => []);
  const glbTreeTransforms: ModelTransform[][] = assets.trees.map(() => []);
  const californiaPalmTransforms: ModelTransform[] = [];
  const flutedPoleTransforms: ModelTransform[] = [];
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
      californiaPalmTransforms.push({
        x: palmX,
        y: 0.42,
        z: palmZ,
        rotY: i * 0.7,
        scale: 0.95 + (i % 3) * 0.12,
      });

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

  // Vinewood Hills Scenic Parkway Palms
  for (let i = 4; i < VINEWOOD_CURVE_SAMPLES.length - 4; i += 4) {
    const s = VINEWOOD_CURVE_SAMPLES[i];
    const len = Math.hypot(s.tx, s.tz) || 1;
    const nx = -s.tz / len;
    const nz = s.tx / len;

    californiaPalmTransforms.push({
      x: s.x - nx * 10.5,
      y: 0.4,
      z: s.z - nz * 10.5,
      rotY: i * 1.1,
      scale: 1.05,
    });
  }

  // Curved Boulevard & Freeway Palm Trees + Bush Planters
  ALL_CURVED_ROADS.forEach((cr, crIdx) => {
    for (let i = 0; i < cr.samples.length; i += 8) {
      const s = cr.samples[i];
      const len = Math.hypot(s.tx, s.tz) || 1;
      const nx = -s.tz / len;
      const nz = s.tx / len;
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
      const rx = s.x + nx * (cr.width * 0.5 + cr.sidewalk + 1.5);
      const rz = s.z + nz * (cr.width * 0.5 + cr.sidewalk + 1.5);
      if (!isInCustomDistrict(rx, rz, 2)) {
        bushTransforms[i % bushTransforms.length].push({
          x: rx,
          y: 0.36,
          z: rz,
          rotY: i * 0.4,
          scale: 1.2,
        });
      }
    }
  });

  // Trimmed Expressway Streetlights, Barriers & Roadside Palms (within -980..1130 & -1000..1020)
  for (let hx = -980; hx <= 1130; hx += 48) {
    if (Math.abs(hx) < 120) continue;
    flutedPoleTransforms.push({ x: hx, y: 0.24, z: -14.5, rotY: -Math.PI / 2, scale: 1.05 });
    flutedPoleTransforms.push({ x: hx, y: 0.24, z: 14.5, rotY: Math.PI / 2, scale: 1.05 });

    if (!isInCustomDistrict(hx, -20, 4) && !isInCustomDistrict(hx, 20, 4)) {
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
  for (let hz = -1000; hz <= 1020; hz += 48) {
    if (Math.abs(hz) < 120) continue;
    if (!isInCustomDistrict(-14.5, hz, 4)) {
      flutedPoleTransforms.push({ x: -14.5, y: 0.24, z: hz, rotY: 0, scale: 1.05 });
    }
    if (Math.abs(hz) > 220 && Math.abs(hz) < 420) {
      fenceUrbanTransforms.push(
        { x: -18.5, y: 0.2, z: hz, rotY: Math.PI / 2, scale: 1.35 },
        { x: 18.5, y: 0.2, z: hz, rotY: Math.PI / 2, scale: 1.35 },
      );
    }
  }

  // Key Expressway & Boulevard Signal Intersections
  const keySignals: Array<[number, number]> = [
    [-540, 0],
    [540, 0],
    [700, 0],
    [0, -600],
    [0, 540],
    [0, 740],
    [-860, 0],
  ];
  keySignals.forEach(([sx, sz]) => {
    trafficLightTransforms.push({ x: sx - 13, y: 0.28, z: sz - 13, rotY: 0, scale: 1.0 });
    signStopTransforms.push({ x: sx + 13, y: 0.28, z: sz + 13, rotY: Math.PI, scale: 1.0 });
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
  // 3. REAL SUPABASE DISTRICT TREES, PALMS, STREETLAMPS & CONNECTOR AVENUE PROPS
  // ============================================================================
  // Route 66 Diner living 3D backdrop trees & palms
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

  // Westside N-S Boulevard (-540, -580..540) streetlamps, palms & utility poles
  const westsideWirePts: Array<[number, number, number]> = [];
  for (let z = -560; z <= 520; z += 48) {
    if (Math.abs(z) < 42 || isInCustomDistrict(-540, z, 0)) continue;
    californiaPalmTransforms.push(
      { x: -553, y: 0.18, z, rotY: z * 0.1, scale: 1.04 },
      { x: -527, y: 0.18, z, rotY: z * 0.15, scale: 1.08 },
    );
    bushTransforms[Math.abs(z) % bushTransforms.length].push(
      { x: -555, y: 0.16, z: z + 14, rotY: z * 0.2, scale: 1.35 },
      { x: -525, y: 0.16, z: z - 14, rotY: z * 0.3, scale: 1.35 },
    );
    flutedPoleTransforms.push({ x: -549.5, y: 0.32, z: z + 20, rotY: 0, scale: 1.0 });
    utilityPoleTransforms.push({ x: -552, y: 0.24, z, rotY: 0, scale: 1.0 });
    westsideWirePts.push([-552, 0.24, z]);
  }
  if (westsideWirePts.length > 1) powerLinePolylines.push(westsideWirePts);

  // Burger & Pizza -> Central Road Hub avenue (-400..-190, -600)
  for (let x = -460; x <= -200; x += 48) {
    californiaPalmTransforms.push(
      { x, y: 0.18, z: -613, rotY: x * 0.1, scale: 1.02 },
      { x, y: 0.18, z: -587, rotY: x * 0.2, scale: 1.05 },
    );
    flutedPoleTransforms.push({ x: x + 12, y: 0.32, z: -611, rotY: -Math.PI / 2, scale: 1.0 });
  }

  // Trailer Park -> Tunnel Road avenue (-480..-260, 540)
  for (let x = -460; x <= -270; x += 48) {
    californiaPalmTransforms.push(
      { x, y: 0.18, z: 527, rotY: x * 0.1, scale: 1.02 },
      { x, y: 0.18, z: 553, rotY: x * 0.2, scale: 1.06 },
    );
    flutedPoleTransforms.push({ x: x + 10, y: 0.32, z: 529, rotY: -Math.PI / 2, scale: 1.0 });
  }

  // East Metro Corridor, Forest Valley & Outer City Connectors
  for (let z = 30; z <= 480; z += 45) {
    flutedPoleTransforms.push({ x: 1070, y: 0.22, z, rotY: 0, scale: 1.04 });
    californiaPalmTransforms.push({ x: 1093, y: 0.2, z: z + 20, rotY: z * 0.2, scale: 1.04 });
  }
  for (let z = 840; z <= 1075; z += 42) {
    flutedPoleTransforms.push({ x: -950, y: 0.2, z, rotY: 0, scale: 1.0 });
    glbTreeTransforms[Math.abs(z) % glbTreeTransforms.length].push(
      { x: -956, y: 0.14, z: z + 14, rotY: z * 0.2, scale: 1.18 },
      { x: -924, y: 0.14, z: z - 12, rotY: z * 0.3, scale: 1.22 },
    );
  }
  for (let x = 1110; x <= 1320; x += 50) {
    flutedPoleTransforms.push({ x, y: 0.22, z: 569, rotY: -Math.PI / 2, scale: 1.04 });
    californiaPalmTransforms.push({ x: x + 22, y: 0.2, z: 593, rotY: x * 0.2, scale: 1.06 });
  }
  for (let z = 1245; z <= 1350; z += 45) {
    flutedPoleTransforms.push({ x: -331, y: 0.22, z, rotY: 0, scale: 1.04 });
    californiaPalmTransforms.push({ x: -308, y: 0.2, z: z + 15, rotY: z * 0.2, scale: 1.06 });
  }

  // Framing bushes, palms & streetlights around building GLB districts (skip roads/terrains)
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

    const w = d.clearMaxX - d.clearMinX;
    const depth = d.clearMaxZ - d.clearMinZ;
    const inset = d.id === 'diner' || d.id === 'laundry_props' ? 14 : 6;
    const minX = d.clearMinX + inset;
    const maxX = d.clearMaxX - inset;
    const minZ = d.clearMinZ + inset;
    const maxZ = d.clearMaxZ - inset;
    const perimeterSteps = d.dedupeKey === 'san_francisco' ? 22 : 12;

    for (let s = 0; s < perimeterSteps; s++) {
      const t = s / (perimeterSteps - 1);
      const edgePoints: Array<[number, number, number]> = [
        [THREE.MathUtils.lerp(minX + 4, maxX - 4, t), minZ, 0],
        [THREE.MathUtils.lerp(minX + 4, maxX - 4, t), maxZ, Math.PI],
        [minX, THREE.MathUtils.lerp(minZ + 6, maxZ - 6, t), Math.PI / 2],
        [maxX, THREE.MathUtils.lerp(minZ + 6, maxZ - 6, t), -Math.PI / 2],
      ];
      edgePoints.forEach(([px, pz, rot], eIdx) => {
        if (isOnPavedSurface(px, pz, -2)) return;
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
        if (
          d.dedupeKey === 'forest_night_road' ||
          d.dedupeKey === 'cider_house' ||
          d.dedupeKey === 'pine_garden'
        ) {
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
        if (s === 0 && eIdx === 0) {
          trashcanTransforms.push({ x: px + 2, y: 0.2, z: pz + 2, rotY: 0.4, scale: 1.0 });
        }
      });
    }
  });

  // ============================================================================
  // 4. EXPANDED SAN ANDREAS HILLSIDE FORESTS, BEACH PALMS & ROCKS (5.6km ISLAND)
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

    if (isOnPavedSurface(tx, tz, 8.0) || isInCustomDistrict(tx, tz, 18)) continue;
    const inOcean =
      Math.hypot(tx - BLUE_ISLAND.oceanCenterX, tz - BLUE_ISLAND.oceanCenterZ) <
      BLUE_ISLAND.oceanRadius + 15;
    if (inOcean) continue;

    const ty = terrainHeightAt(tx, tz);
    if (ty < 0.1) continue;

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

  // Emit All GPU Instanced Foliage & Street Infrastructure Batches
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
