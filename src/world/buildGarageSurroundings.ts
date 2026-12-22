import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SAVED_GARAGE_CONFIG } from './worldLayout';

export interface GarageArrivalSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  yaw: number;
  curvature: number;
}

/**
 * Shared single-source-of-truth sweeping curve arrival path (CPM style):
 * Starts far back behind the stone corner tavern/hotel around the bend,
 * sweeps right past the corner house toward the waiting front camera,
 * then gently straightens into the marked garage showcase bay at `bayEntry`.
 */
const LOT_Y = SAVED_GARAGE_CONFIG.center.y; // 0.24
const BAY_Y = SAVED_GARAGE_CONFIG.bayEntry.y; // 0.256
const ROAD_HALF_WIDTH = 5.0;

// Sweeping curved mountain-village road coming from NW around the corner hotel/tavern
const ARRIVAL_P0 = { x: -266.0, z: 128.0 };
const ARRIVAL_P1 = { x: -236.0, z: 134.0 };
const ARRIVAL_P2 = { x: -224.0, z: 166.0 };
const ARRIVAL_P3 = { x: -208.5, z: SAVED_GARAGE_CONFIG.bayEntry.z };

// Straight final roll-in segment inside the marked bay (fraction of total parametric curve)
const CURVE_FRAC = 0.80;

// Visual road continues farther back beyond P0 so the curve never visibly ends
const ROAD_EXTEND_BACK = { x: -298.0, z: 122.0 };
const ROAD_EXTEND_EAST_P0 = { x: -208.5, z: 162.0 };
const ROAD_EXTEND_EAST_P1 = { x: -175.0, z: 158.0 };
const ROAD_EXTEND_EAST_P2 = { x: -128.0, z: 156.0 };

function cubicPoint(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const inv = 1 - t;
  return (
    inv * inv * inv * p0 +
    3 * inv * inv * t * p1 +
    3 * inv * t * t * p2 +
    t * t * t * p3
  );
}

function cubicDeriv(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const inv = 1 - t;
  return (
    3 * inv * inv * (p1 - p0) +
    6 * inv * t * (p2 - p1) +
    3 * t * t * (p3 - p2)
  );
}

function cubicSecondDeriv(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const inv = 1 - t;
  return 6 * inv * (p2 - 2 * p1 + p0) + 6 * t * (p3 - 2 * p2 + p1);
}

export function sampleGarageArrivalPath(u: number): GarageArrivalSample {
  const clamped = Math.max(0, Math.min(1, u));
  const bay = SAVED_GARAGE_CONFIG.bayEntry;

  if (clamped <= CURVE_FRAC) {
    const t = clamped / CURVE_FRAC;
    const x = cubicPoint(ARRIVAL_P0.x, ARRIVAL_P1.x, ARRIVAL_P2.x, ARRIVAL_P3.x, t);
    const z = cubicPoint(ARRIVAL_P0.z, ARRIVAL_P1.z, ARRIVAL_P2.z, ARRIVAL_P3.z, t);
    const tx = cubicDeriv(ARRIVAL_P0.x, ARRIVAL_P1.x, ARRIVAL_P2.x, ARRIVAL_P3.x, t);
    const tz = cubicDeriv(ARRIVAL_P0.z, ARRIVAL_P1.z, ARRIVAL_P2.z, ARRIVAL_P3.z, t);
    const ddx = cubicSecondDeriv(ARRIVAL_P0.x, ARRIVAL_P1.x, ARRIVAL_P2.x, ARRIVAL_P3.x, t);
    const ddz = cubicSecondDeriv(ARRIVAL_P0.z, ARRIVAL_P1.z, ARRIVAL_P2.z, ARRIVAL_P3.z, t);
    const speedSq = tx * tx + tz * tz;
    const speed = Math.sqrt(Math.max(speedSq, 1e-6));
    const cross = tx * ddz - tz * ddx;
    const curvature = cross / Math.max(speed * speedSq, 1e-5);
    const yaw = Math.atan2(-tx, -tz);
    return { x, z, tx, tz, yaw, curvature };
  }

  const s = (clamped - CURVE_FRAC) / (1 - CURVE_FRAC);
  const x = ARRIVAL_P3.x + (bay.x - ARRIVAL_P3.x) * s;
  const z = bay.z;
  return {
    x,
    z,
    tx: bay.x - ARRIVAL_P3.x,
    tz: 0,
    yaw: -Math.PI * 0.5,
    curvature: 0,
  };
}

function makeAsphaltRoadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#31353c';
    ctx.fillRect(0, 0, size, size);

    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let i = 0; i < 3800; i++) {
      const px = Math.floor(rand() * size);
      const py = Math.floor(rand() * size);
      const shade = 36 + Math.floor(rand() * 34);
      ctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 3})`;
      ctx.fillRect(px, py, 2, 2);
    }
    // Tire wear tracks
    ctx.fillStyle = 'rgba(20, 22, 26, 0.24)';
    ctx.fillRect(0, size * 0.18, size, size * 0.14);
    ctx.fillRect(0, size * 0.68, size, size * 0.14);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.max(1, Math.min(maxAnisotropy, 4));
  tex.needsUpdate = true;
  return tex;
}

function makeMeadowGrassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#536f3c';
    ctx.fillRect(0, 0, size, size);
    let seed = 7731;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let i = 0; i < 4200; i++) {
      const px = Math.floor(rand() * size);
      const py = Math.floor(rand() * size);
      const g = 88 + Math.floor(rand() * 44);
      const r = Math.floor(g * 0.72 + (rand() - 0.5) * 14);
      const b = Math.floor(g * 0.48);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(px, py, 3, 2);
    }
    // Subtle rocky earth patches for natural hillside variation
    for (let i = 0; i < 180; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const rad = 3 + rand() * 8;
      ctx.fillStyle = 'rgba(112, 106, 86, 0.14)';
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = Math.max(1, Math.min(maxAnisotropy, 4));
  tex.needsUpdate = true;
  return tex;
}

function makeConcreteTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#9b9fa6';
    ctx.fillRect(0, 0, size, size);
    let seed = 9001;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let i = 0; i < 900; i++) {
      const px = Math.floor(rand() * size);
      const py = Math.floor(rand() * size);
      const shade = 136 + Math.floor(rand() * 34);
      ctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 2})`;
      ctx.fillRect(px, py, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 1);
  tex.anisotropy = Math.max(1, Math.min(maxAnisotropy, 4));
  tex.needsUpdate = true;
  return tex;
}

function buildStripGeometry(
  points: ReadonlyArray<{ x: number; z: number; y: number; halfW: number; offset?: number }>,
  uTileLen: number,
): THREE.BufferGeometry {
  const n = points.length;
  const positions = new Float32Array(n * 2 * 3);
  const uvs = new Float32Array(n * 2 * 2);
  const indices: number[] = [];

  let accumDist = 0;
  for (let i = 0; i < n; i++) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(n - 1, i + 1)];
    let dx = next.x - prev.x;
    let dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const nx = -dz;
    const nz = dx;
    const off = p.offset ?? 0;

    if (i > 0) {
      accumDist += Math.hypot(p.x - prev.x, p.z - prev.z);
    }

    const vi = i * 2;
    positions[vi * 3 + 0] = p.x + nx * (off - p.halfW);
    positions[vi * 3 + 1] = p.y;
    positions[vi * 3 + 2] = p.z + nz * (off - p.halfW);

    positions[(vi + 1) * 3 + 0] = p.x + nx * (off + p.halfW);
    positions[(vi + 1) * 3 + 1] = p.y;
    positions[(vi + 1) * 3 + 2] = p.z + nz * (off + p.halfW);

    const u = accumDist / uTileLen;
    uvs[vi * 2 + 0] = u;
    uvs[vi * 2 + 1] = 0;
    uvs[(vi + 1) * 2 + 0] = u;
    uvs[(vi + 1) * 2 + 1] = 1;

    if (i < n - 1) {
      const a = vi;
      const b = vi + 1;
      const c = vi + 2;
      const d = vi + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Evaluates natural hillside elevation around the garage valley so orbiting or
 * waiting along the approach road never reveals a flat empty ground horizon.
 */
function hillHeightAt(x: number, z: number): number {
  const gx = x - -192;
  const gz = z - 182;

  // Keep garage building, apron, and sweeping approach road completely flat at LOT_Y
  const inGarageClear = x > -226 && x < -134 && z > 165.5 && z < 230.0;
  if (inGarageClear) return LOT_Y - 0.02;

  // Distance to the sweeping arrival road + east continuation road (keep flat within 8.5m)
  let minRoadDistSq = Infinity;
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    const s = sampleGarageArrivalPath(u);
    const d2 = (x - s.x) ** 2 + (z - s.z) ** 2;
    if (d2 < minRoadDistSq) minRoadDistSq = d2;
  }
  if (z > 149 && z < 168 && x > -228 && x < -120) {
    const d2 = (z - 158.0) ** 2;
    if (d2 < minRoadDistSq) minRoadDistSq = d2;
  }
  if (x < -262 && z > 114 && z < 138) {
    const d2 = (z - 125.0) ** 2;
    if (d2 < minRoadDistSq) minRoadDistSq = d2;
  }

  // Distance from outer perimeter of flat village bowl
  const distCenter = Math.hypot(gx * 0.85, gz * 1.05);
  const baseBowl = THREE.MathUtils.smoothstep(distCenter, 44, 108);
  const roadFlatten = THREE.MathUtils.smoothstep(Math.sqrt(minRoadDistSq), 7.5, 22.0);
  const garageFlatten = (() => {
    const dx = Math.max(0, -226 - x, x - -134);
    const dz = Math.max(0, 166 - z, z - 230);
    return THREE.MathUtils.smoothstep(Math.hypot(dx, dz), 0, 18);
  })();
  // Keep north exit corridor (-179, 62..170) flat for seamless driving out to Midtown NYC
  const exitFlatten =
    z < 170
      ? THREE.MathUtils.smoothstep(Math.abs(x - SAVED_GARAGE_CONFIG.spawnOutside.x), 9, 20)
      : 1;

  const ridge =
    Math.sin(x * 0.041 + z * 0.027) * 2.8 +
    Math.cos(x * 0.022 - z * 0.039) * 3.4 +
    Math.sin((x + z) * 0.068) * 1.1;

  // Taller scenic mountain backdrop behind the curve (west/northwest) & behind garage (south)
  const nwBoost = THREE.MathUtils.smoothstep(-x - 230, 0, 48) * 6.5;
  const southBoost = THREE.MathUtils.smoothstep(z - 228, 0, 44) * 5.2;
  const h =
    (baseBowl * 7.5 + Math.max(0, ridge) * baseBowl + nwBoost + southBoost) *
    roadFlatten *
    garageFlatten *
    exitFlatten;

  return LOT_Y - 0.02 + Math.max(0, h);
}

interface PlacedProp {
  x: number;
  z: number;
  y?: number;
  rotY: number;
  scale: number;
  tint?: number;
}

interface NormalizedModelParts {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  minY: number;
  dispose: () => void;
}

function loadAndNormalizeModel(
  loader: GLTFLoader,
  url: string,
  maxAnisotropy: number,
): Promise<NormalizedModelParts | null> {
  return new Promise((resolve) => {
    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        const minY = Number.isFinite(box.min.y) ? box.min.y : 0;

        // Group sub-meshes by material key so each model becomes minimal instanced draw calls
        const byMat = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
        const allMats: THREE.Material[] = [];

        root.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          if (!mesh.geometry) return;
          const g = mesh.geometry.clone();
          g.applyMatrix4(mesh.matrixWorld);
          // Ground bottom-center cleanly to y = 0
          g.translate(0, -minY, 0);
          // Normalize to non-indexed for safe merging across sub-parts
          const nonIdx = g.index ? g.toNonIndexed() : g;
          if (nonIdx !== g) g.dispose();
          if (!nonIdx.getAttribute('normal')) {
            nonIdx.computeVertexNormals();
          }

          const srcMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as
            | THREE.MeshStandardMaterial
            | undefined;
          const hasVC = Boolean(nonIdx.getAttribute('color'));
          const matKey = `${hasVC ? 'vc' : 'nc'}_${srcMat?.color?.getHexString() ?? 'ffffff'}`;
          let bucket = byMat.get(matKey);
          if (!bucket) {
            const mat = new THREE.MeshStandardMaterial({
              color: hasVC ? 0xffffff : (srcMat?.color ?? 0xdcdcdc),
              vertexColors: hasVC,
              roughness: 0.86,
              metalness: 0.02,
              envMapIntensity: 0.34,
            });
            if (srcMat?.map) {
              srcMat.map.colorSpace = THREE.SRGBColorSpace;
              srcMat.map.anisotropy = Math.max(1, Math.min(maxAnisotropy, 4));
              mat.map = srcMat.map;
            }
            bucket = { mat, geos: [] };
            byMat.set(matKey, bucket);
            allMats.push(mat);
          }
          bucket.geos.push(nonIdx);
        });

        // Strip extra mismatched attributes before merging geometries in each bucket
        const geometries: THREE.BufferGeometry[] = [];
        const materials: THREE.Material[] = [];
        for (const bucket of byMat.values()) {
          const commonAttrs = ['position', 'normal', ...(bucket.geos[0].getAttribute('color') ? ['color'] : [])];
          const cleaned = bucket.geos.map((g) => {
            for (const attr of Object.keys(g.attributes)) {
              if (!commonAttrs.includes(attr)) g.deleteAttribute(attr);
            }
            return g;
          });
          const merged = cleaned.length === 1 ? cleaned[0] : mergeGeometries(cleaned, false);
          if (cleaned.length > 1) cleaned.forEach((c) => c.dispose());
          if (merged) {
            merged.computeBoundingSphere();
            geometries.push(merged);
            materials.push(bucket.mat);
          } else {
            bucket.mat.dispose();
          }
        }

        // Dispose raw loaded source meshes/materials
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.geometry?.dispose();
            const ms = Array.isArray(m.material) ? m.material : [m.material];
            ms.forEach((mat) => mat?.dispose?.());
          }
        });

        if (geometries.length === 0) {
          resolve(null);
          return;
        }

        resolve({
          geometries,
          materials,
          minY,
          dispose: () => {
            geometries.forEach((g) => g.dispose());
            materials.forEach((m) => m.dispose());
          },
        });
      },
      undefined,
      () => resolve(null),
    );
  });
}

function addInstancedGroup(
  parent: THREE.Group,
  model: NormalizedModelParts,
  placements: PlacedProp[],
  castShadow: boolean,
  receiveShadow: boolean,
  tints?: THREE.Color[],
): void {
  if (placements.length === 0) return;
  const dummy = new THREE.Object3D();
  for (let p = 0; p < model.geometries.length; p++) {
    const inst = new THREE.InstancedMesh(model.geometries[p], model.materials[p], placements.length);
    inst.castShadow = castShadow;
    inst.receiveShadow = receiveShadow;
    for (let i = 0; i < placements.length; i++) {
      const pl = placements[i];
      const y = pl.y ?? hillHeightAt(pl.x, pl.z) - 0.08;
      dummy.position.set(pl.x, y, pl.z);
      dummy.rotation.set(0, pl.rotY, 0);
      dummy.scale.setScalar(pl.scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      if (tints && tints.length > 0 && pl.tint !== undefined) {
        inst.setColorAt(i, tints[Math.floor(pl.tint * tints.length) % tints.length]);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    parent.add(inst);
  }
}

export interface GarageSurroundingsHandle {
  root: THREE.Group;
  dispose: () => void;
}

/**
 * Builds the Car Parking Multiplayer inspired Garage valley:
 * - Sweeping curved asphalt mountain road emerging from behind a stone corner tavern/hotel
 * - Rolling lush meadow embankments around 360 degrees so zero flat void shows
 * - Real fetched Draco-compressed CC0 3D houses, tavern/hotel, restaurant, pine stands,
 *   broadleaf oaks, maples, bushes, and boulders (87 KB total, instanced for mobile FPS!)
 */
export function buildGarageSurroundings(
  maxAnisotropy: number,
  isMobile: boolean,
): GarageSurroundingsHandle {
  const root = new THREE.Group();
  root.name = 'GarageSurroundings';
  const propsGroup = new THREE.Group();
  propsGroup.name = 'GarageRealAssets';
  root.add(propsGroup);

  let disposed = false;
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const asphaltTex = track(makeAsphaltRoadTexture(maxAnisotropy));
  const grassTex = track(makeMeadowGrassTexture(maxAnisotropy));
  const concreteTex = track(makeConcreteTexture(maxAnisotropy));

  const asphaltMat = track(
    new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.9,
      metalness: 0.04,
      envMapIntensity: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const concreteMat = track(
    new THREE.MeshStandardMaterial({
      map: concreteTex,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.24,
    }),
  );

  const grassMat = track(
    new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.18,
    }),
  );

  const paintWhiteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xeef2f6,
      roughness: 0.72,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );

  const paintYellowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf2b92e,
      roughness: 0.68,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );

  // 1. Sculpted Rolling Green Hillside Bowl (100% hides flat void from every orbit angle!)
  const terrainW = 240;
  const terrainD = 220;
  const segX = isMobile ? 42 : 60;
  const segZ = isMobile ? 38 : 56;
  const terrainGeo = track(new THREE.PlaneGeometry(terrainW, terrainD, segX, segZ));
  terrainGeo.rotateX(-Math.PI / 2);
  terrainGeo.translate(-194, 0, 182);
  const posAttr = terrainGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    posAttr.setY(i, hillHeightAt(vx, vz));
  }
  posAttr.needsUpdate = true;
  terrainGeo.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(terrainGeo, grassMat);
  terrainMesh.receiveShadow = !isMobile;
  root.add(terrainMesh);

  // 2. Sweeping Curved Asphalt Road + Visual Back & East Continuations
  const curveSamples: Array<{ x: number; z: number; y: number; halfW: number }> = [];
  // Extended lead-in behind P0 so road disappears behind the mountain curve
  for (let i = 0; i < 6; i++) {
    const f = i / 6;
    curveSamples.push({
      x: THREE.MathUtils.lerp(ROAD_EXTEND_BACK.x, ARRIVAL_P0.x, f),
      z: THREE.MathUtils.lerp(ROAD_EXTEND_BACK.z, ARRIVAL_P0.z, f),
      y: LOT_Y + 0.022,
      halfW: ROAD_HALF_WIDTH,
    });
  }
  // Exact arrival Bezier curve matching the car's trajectory
  const curveSteps = 32;
  for (let i = 0; i <= curveSteps; i++) {
    const u = i / curveSteps;
    const s = sampleGarageArrivalPath(u);
    const onApron = s.z >= 167.5;
    curveSamples.push({
      x: s.x,
      z: s.z,
      y: onApron ? BAY_Y + 0.008 : LOT_Y + 0.022,
      halfW: u > 0.72 ? 3.2 : ROAD_HALF_WIDTH,
    });
  }
  const curveRoadGeo = track(buildStripGeometry(curveSamples, 9));
  const curveRoadMesh = new THREE.Mesh(curveRoadGeo, asphaltMat);
  curveRoadMesh.receiveShadow = !isMobile;
  root.add(curveRoadMesh);

  // Secondary east road sweeping past the front of the garage apron & corner restaurant
  const eastSamples: Array<{ x: number; z: number; y: number; halfW: number }> = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    eastSamples.push({
      x: cubicPoint(ROAD_EXTEND_EAST_P0.x, -196.0, ROAD_EXTEND_EAST_P1.x, ROAD_EXTEND_EAST_P2.x, t),
      z: cubicPoint(ROAD_EXTEND_EAST_P0.z, 162.5, ROAD_EXTEND_EAST_P1.z, ROAD_EXTEND_EAST_P2.z, t),
      y: LOT_Y + 0.02,
      halfW: 4.5,
    });
  }
  const eastRoadGeo = track(buildStripGeometry(eastSamples, 9));
  const eastRoadMesh = new THREE.Mesh(eastRoadGeo, asphaltMat);
  root.add(eastRoadMesh);

  // Raised concrete curbs hugging the sweeping outer curve
  const outerCurbPts = curveSamples.slice(0, 32).map((p) => ({
    x: p.x,
    z: p.z,
    y: p.y + 0.06,
    halfW: 0.45,
    offset: -ROAD_HALF_WIDTH - 0.35,
  }));
  const innerCurbPts = curveSamples.slice(0, 26).map((p) => ({
    x: p.x,
    z: p.z,
    y: p.y + 0.06,
    halfW: 0.45,
    offset: ROAD_HALF_WIDTH + 0.35,
  }));
  const outerCurbGeo = track(buildStripGeometry(outerCurbPts, 6));
  const innerCurbGeo = track(buildStripGeometry(innerCurbPts, 6));
  root.add(new THREE.Mesh(outerCurbGeo, concreteMat));
  root.add(new THREE.Mesh(innerCurbGeo, concreteMat));

  // Double yellow edge lines along the sweeping curve (exact CPM aesthetic from IMG_6496!)
  const yellowStrips: THREE.BufferGeometry[] = [];
  for (const off of [-ROAD_HALF_WIDTH + 0.38, ROAD_HALF_WIDTH - 0.38]) {
    const pts = curveSamples.slice(0, 30).map((p) => ({
      x: p.x,
      z: p.z,
      y: p.y + 0.014,
      halfW: 0.1,
      offset: off,
    }));
    yellowStrips.push(buildStripGeometry(pts, 4));
  }
  const mergedYellow = mergeGeometries(yellowStrips, false);
  yellowStrips.forEach((g) => g.dispose());
  if (mergedYellow) {
    track(mergedYellow);
    root.add(new THREE.Mesh(mergedYellow, paintYellowMat));
  }

  // Crisp dashed white centerline + showcase bay frame
  const whiteGeos: THREE.BufferGeometry[] = [];
  for (let i = 1; i < curveSamples.length - 4; i += 2) {
    const a = curveSamples[i];
    const b = curveSamples[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) continue;
    const g = new THREE.PlaneGeometry(Math.min(len * 0.72, 1.8), 0.14);
    g.rotateX(-Math.PI / 2);
    g.rotateY(-Math.atan2(dz, dx));
    g.translate((a.x + b.x) * 0.5, a.y + 0.014, (a.z + b.z) * 0.5);
    whiteGeos.push(g);
  }
  const bay = SAVED_GARAGE_CONFIG.bayEntry;
  const bayW = 5.4;
  const bayD = 2.85;
  const pushLine = (x: number, y: number, z: number, lenX: number, wZ: number) => {
    const g = new THREE.PlaneGeometry(lenX, wZ);
    g.rotateX(-Math.PI / 2);
    g.translate(x, y, z);
    whiteGeos.push(g);
  };
  pushLine(bay.x, BAY_Y + 0.014, bay.z - bayD * 0.5, bayW, 0.12);
  pushLine(bay.x, BAY_Y + 0.014, bay.z + bayD * 0.5, bayW, 0.12);
  pushLine(bay.x + bayW * 0.5, BAY_Y + 0.014, bay.z, 0.14, bayD + 0.12);
  const mergedWhite = mergeGeometries(whiteGeos, false);
  whiteGeos.forEach((g) => g.dispose());
  if (mergedWhite) {
    track(mergedWhite);
    root.add(new THREE.Mesh(mergedWhite, paintWhiteMat));
  }

  // Rubber wheel-stop bar at front of showcase bay
  const stopBarGeo = track(new THREE.BoxGeometry(0.18, 0.08, 1.9));
  const stopBarMat = track(
    new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.85, metalness: 0.08 }),
  );
  const stopBar = new THREE.Mesh(stopBarGeo, stopBarMat);
  stopBar.position.set(bay.x + 2.35, BAY_Y + 0.04, bay.z);
  root.add(stopBar);

  // 3. Asynchronously Load & Instance ALL 12 Real Fetched Draco-Compressed GitHub/Polyfork GLBs (87 KB total!)
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('/draco/');
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  const loadAll = async () => {
    const names = [
      'corner_tavern',
      'corner_restaurant',
      'house_twostory',
      'house_cottage',
      'house_chalet',
      'house_family',
      'tree_pine_stand',
      'tree_oak',
      'tree_maple',
      'bush_round',
      'bush_wild',
      'rock_boulder',
    ] as const;

    const loaded = await Promise.all(
      names.map((n) => loadAndNormalizeModel(gltfLoader, `/models/garage/${n}.glb`, maxAnisotropy)),
    );
    dracoLoader.dispose();

    if (disposed) {
      loaded.forEach((m) => m?.dispose());
      return;
    }

    const byName = new Map<string, NormalizedModelParts>();
    names.forEach((n, idx) => {
      const mod = loaded[idx];
      if (mod) {
        byName.set(n, mod);
        track(mod);
      }
    });

    // Helper checks clear zones (garage pad, arrival road, waiting camera cone)
    let seed = 42071;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    const isClearOfRoadAndPad = (x: number, z: number, margin = 2.0): boolean => {
      // Garage building + full asphalt parking apron (including front bays)
      if (x > -230 - margin && x < -130 + margin && z > 152 - margin && z < 230 + margin) return false;
      // Waiting camera sightline cone from (-193, 173) looking NW toward (-228, 148)
      if (x > -220 && x < -184 && z > 149 && z < 185) return false;
      // Sweeping arrival road centerline
      for (let i = 0; i < curveSamples.length; i += 2) {
        const s = curveSamples[i];
        const minR = s.halfW + margin;
        if ((x - s.x) ** 2 + (z - s.z) ** 2 < minR * minR) return false;
      }
      // East secondary road
      for (let i = 0; i < eastSamples.length; i += 2) {
        const s = eastSamples[i];
        const minR = s.halfW + margin;
        if ((x - s.x) ** 2 + (z - s.z) ** 2 < minR * minR) return false;
      }
      return true;
    };

    // --- Hero Corner Stone Hotel/Tavern & Restaurant sitting on the INSIDE curve (matches IMG_6496!) ---
    const cornerTavern = byName.get('corner_tavern');
    if (cornerTavern) {
      addInstancedGroup(
        propsGroup,
        cornerTavern,
        [{ x: -209.5, z: 141.5, y: LOT_Y - 0.04, rotY: Math.PI * 0.62, scale: 1.15 }],
        !isMobile,
        true,
      );
    }
    const cornerRest = byName.get('corner_restaurant');
    if (cornerRest) {
      addInstancedGroup(
        propsGroup,
        cornerRest,
        [{ x: -193.5, z: 143.5, y: LOT_Y - 0.04, rotY: Math.PI * 0.5, scale: 1.1 }],
        !isMobile,
        true,
      );
    }

    // --- Real Residential Houses / Chalets / Cottages ringing all sides of the Garage ---
    const chalet = byName.get('house_chalet');
    if (chalet) {
      addInstancedGroup(
        propsGroup,
        chalet,
        [
          { x: -249.0, z: 162.0, rotY: Math.PI * 0.22, scale: 1.05 }, // Outer curve backdrop left
          { x: -168.0, z: 138.0, rotY: Math.PI * 0.05, scale: 1.08 }, // North-east row
          { x: -214.0, z: 242.0, rotY: Math.PI * 1.0, scale: 1.12 },  // Directly behind garage SW
        ],
        false,
        true,
      );
    }
    const twoStory = byName.get('house_twostory');
    if (twoStory) {
      addInstancedGroup(
        propsGroup,
        twoStory,
        [
          { x: -252.0, z: 184.0, rotY: Math.PI * 0.48, scale: 1.12 },
          { x: -146.0, z: 142.0, rotY: Math.PI * 0.02, scale: 1.12 },
          { x: -164.0, z: 244.0, rotY: Math.PI * 0.96, scale: 1.15 },
        ],
        false,
        true,
      );
    }
    const cottage = byName.get('house_cottage');
    if (cottage) {
      addInstancedGroup(
        propsGroup,
        cottage,
        [
          { x: -244.0, z: 212.0, rotY: Math.PI * 0.52, scale: 1.08 },
          { x: -120.0, z: 178.0, rotY: -Math.PI * 0.48, scale: 1.1 },
          { x: -190.0, z: 244.0, rotY: Math.PI * 1.04, scale: 1.12 },
        ],
        false,
        true,
      );
    }
    const family = byName.get('house_family');
    if (family) {
      addInstancedGroup(
        propsGroup,
        family,
        [
          { x: -124.0, z: 212.0, rotY: -Math.PI * 0.5, scale: 1.05 },
          { x: -138.0, z: 240.0, rotY: Math.PI * 0.85, scale: 1.06 },
          { x: -228.0, z: 118.0, rotY: Math.PI * 0.12, scale: 1.02 },
        ],
        false,
        true,
      );
    }

    // --- Real Pine Stands, Broadleaf Oaks, and Autumn Maples (dense CPM hillside forest!) ---
    const pineSpots: PlacedProp[] = [];
    const oakSpots: PlacedProp[] = [];
    const mapleSpots: PlacedProp[] = [];
    const bushRoundSpots: PlacedProp[] = [];
    const bushWildSpots: PlacedProp[] = [];
    const rockSpots: PlacedProp[] = [];

    // Ringing the entire garage valley (360 degrees!) and along the sweeping outer curve hill
    const pushForestTree = (x: number, z: number, minS = 1.05, maxS = 1.75) => {
      if (!isClearOfRoadAndPad(x, z, 2.8)) return;
      // Avoid clipping directly inside placed houses
      const houseKeep = [
        [-209.5, 141.5, 9.5],
        [-193.5, 143.5, 6.8],
        [-249.0, 162.0, 7.2],
        [-168.0, 138.0, 7.2],
        [-214.0, 242.0, 7.2],
        [-252.0, 184.0, 6.8],
        [-146.0, 142.0, 6.8],
        [-164.0, 244.0, 6.8],
        [-244.0, 212.0, 6.8],
        [-120.0, 178.0, 6.8],
        [-190.0, 244.0, 6.8],
        [-124.0, 212.0, 6.8],
        [-138.0, 240.0, 6.8],
        [-228.0, 118.0, 6.8],
      ];
      for (let i = 0; i < houseKeep.length; i++) {
        const h = houseKeep[i];
        if ((x - h[0]) ** 2 + (z - h[1]) ** 2 < h[2] * h[2]) return;
      }
      const r = rand();
      const prop: PlacedProp = {
        x,
        z,
        rotY: rand() * Math.PI * 2,
        scale: minS + rand() * (maxS - minS),
        tint: rand(),
      };
      if (r < 0.56) {
        pineSpots.push(prop);
      } else if (r < 0.84) {
        oakSpots.push(prop);
      } else {
        mapleSpots.push(prop);
      }
    };

    const ringStep = isMobile ? 11.5 : 9.0;
    for (let x = -286; x <= -102; x += ringStep) {
      for (let z = 104; z <= 264; z += ringStep) {
        const jx = x + (rand() - 0.5) * 6.5;
        const jz = z + (rand() - 0.5) * 6.5;
        // Skip interior center where garage + corner plaza sit
        const dx = jx - -186;
        const dz = jz - 188;
        if (dx * dx * 0.6 + dz * dz < 1400) continue;
        pushForestTree(jx, jz, 1.05, 1.82);
      }
    }

    // Extra iconic tall conifers right behind the corner tavern/hotel (matches IMG_6496 skyline!)
    pineSpots.push(
      { x: -204, z: 127, rotY: 0.4, scale: 2.0, tint: 0.2 },
      { x: -218, z: 129, rotY: 1.5, scale: 1.85, tint: 0.5 },
      { x: -188, z: 130, rotY: 2.3, scale: 1.9, tint: 0.8 },
      { x: -234, z: 152, rotY: 0.9, scale: 1.55, tint: 0.4 },
    );
    mapleSpots.push(
      { x: -222, z: 134, rotY: 1.1, scale: 1.65, tint: 0.3 }, // Warm golden tree accent like IMG_6496
      { x: -242, z: 146, rotY: 2.6, scale: 1.55, tint: 0.7 },
    );

    // Lush Bushes & Foundation Shrubs lining the curve, corner hotel/tavern, and garage flanks
    for (let i = 0; i < curveSamples.length - 4; i += 2) {
      const s = curveSamples[i];
      if (s.z < 171) {
        // Outer hillside shoulder bushes
        const ox = s.x - 7.0 - rand() * 3.5;
        const oz = s.z + (rand() - 0.5) * 2.5;
        if (isClearOfRoadAndPad(ox, oz, 1.3)) {
          (rand() < 0.55 ? bushRoundSpots : bushWildSpots).push({
            x: ox,
            z: oz,
            rotY: rand() * Math.PI * 2,
            scale: 1.45 + rand() * 1.15,
            tint: rand(),
          });
        }
      }
    }
    // Dense bushes ringing garage apron left/right edges & back wall border
    const borderBushes: Array<[number, number]> = [
      [-228.0, 174], [-228.8, 178], [-228.2, 184], [-229.5, 192], [-229.0, 200],
      [-228.5, 210], [-229.5, 220], [-227.0, 230],
      [-132.0, 174], [-131.5, 182], [-132.2, 192], [-131.8, 204], [-132.0, 216], [-132.5, 228],
      [-218, 231], [-204, 232], [-188, 231], [-174, 232], [-156, 231], [-142, 231],
      [-218, 150], [-215, 148], [-203, 149], [-196, 150], [-186, 150],
      [-175, 150], [-162, 150], [-150, 150],
    ];
    for (const [bx, bz] of borderBushes) {
      if (!isClearOfRoadAndPad(bx, bz, 0.8)) continue;
      (rand() < 0.5 ? bushRoundSpots : bushWildSpots).push({
        x: bx + (rand() - 0.5) * 1.2,
        z: bz + (rand() - 0.5) * 1.2,
        rotY: rand() * Math.PI * 2,
        scale: 1.5 + rand() * 1.2,
        tint: rand(),
      });
    }

    // Natural boulders anchoring the steep outer curve hillside
    for (let i = 0; i < (isMobile ? 10 : 18); i++) {
      const rx = -275 + rand() * 52;
      const rz = 132 + rand() * 55;
      if (!isClearOfRoadAndPad(rx, rz, 2.2)) continue;
      rockSpots.push({
        x: rx,
        z: rz,
        rotY: rand() * Math.PI * 2,
        scale: 1.2 + rand() * 1.5,
      });
    }

    const subtleFoliageTints = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xeef6e8),
      new THREE.Color(0xf6f2df),
      new THREE.Color(0xe4efe0),
    ];

    const pineMod = byName.get('tree_pine_stand');
    if (pineMod) addInstancedGroup(propsGroup, pineMod, pineSpots, false, false, subtleFoliageTints);
    const oakMod = byName.get('tree_oak');
    if (oakMod) addInstancedGroup(propsGroup, oakMod, oakSpots, false, false, subtleFoliageTints);
    const mapleMod = byName.get('tree_maple');
    if (mapleMod) addInstancedGroup(propsGroup, mapleMod, mapleSpots, false, false, subtleFoliageTints);
    const bRound = byName.get('bush_round');
    if (bRound) addInstancedGroup(propsGroup, bRound, bushRoundSpots, false, false, subtleFoliageTints);
    const bWild = byName.get('bush_wild');
    if (bWild) addInstancedGroup(propsGroup, bWild, bushWildSpots, false, false, subtleFoliageTints);
    const rockMod = byName.get('rock_boulder');
    if (rockMod) addInstancedGroup(propsGroup, rockMod, rockSpots, false, false);
  };

  void loadAll();

  return {
    root,
    dispose: () => {
      disposed = true;
      dracoLoader.dispose();
      for (const d of disposables) {
        d.dispose();
      }
      propsGroup.clear();
      root.clear();
    },
  };
}
