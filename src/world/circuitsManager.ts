import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  EXPANSION_ZONE_BOUNDS,
  LONDON_SKYSCRAPER_LOCATIONS,
  NURBURGRING_BOUNDS,
  SEATTLE_CIRCUIT_BOUNDS,
  SHANGHAI_BOUNDS,
  SPA_1992_BOUNDS,
  SPA_2022_BOUNDS,
  SUZUKA_BOUNDS,
  terrainHeightAt,
  type WorldTrackSpec,
  type WorldZoneId,
} from './worldLayout';

export interface GroundSample {
  hit: boolean;
  y: number;
  normalY: number;
  surface: 'circuit_road' | 'circuit_apron' | 'terrain';
}

export interface CollisionResolution {
  collided: boolean;
  hitCount: number;
  groundY: number;
  pushX: number;
  pushZ: number;
}

export interface CircuitRaycastHit {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  kind: 'road' | 'wall';
}

export interface WorldCollisionSystem {
  isReady: () => boolean;
  isInsideCircuit: (x: number, z: number, margin?: number) => boolean;
  getCircuitBounds: () => typeof SEATTLE_CIRCUIT_BOUNDS;
  sampleGroundHeight: (x: number, z: number, referenceY?: number) => GroundSample;
  resolveSphereCollision: (
    position: THREE.Vector3,
    radius: number,
    height?: number,
    velocity?: THREE.Vector3,
  ) => CollisionResolution;
  raycastCircuit: (
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance?: number,
  ) => CircuitRaycastHit | null;
  getStats: () => {
    roadTriangles: number;
    wallTriangles: number;
    gridCells: number;
  };
}

export interface CircuitMapFeature {
  id: string;
  name: string;
  color: string;
  roadTriangles: Float32Array;
  wallTriangles: Float32Array;
  triStride: number;
}

export interface CircuitsManagerHandle {
  root: THREE.Group;
  collider: WorldCollisionSystem;
  getLoadedCount: () => number;
  getTotalCount: () => number;
  getTrackMapFeatures: () => CircuitMapFeature[];
  prioritizeTrack: (zoneId: WorldZoneId) => void;
  updateLighting: (daylight: number, storm: number) => void;
  dispose: () => void;
}

const SEATTLE_CIRCUIT_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/gran_turismo_3_-_seattle_circuit.glb';
const LONDON_SKYSCRAPER_URL =
  'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/City%20online/free_london_skyscraper.glb';

// Ordered smallest -> largest so tracks appear fast without saturating mobile RAM/bandwidth
export const UPLOADED_TRACK_SPECS: readonly WorldTrackSpec[] = [
  {
    id: 'spa1992',
    name: 'Spa-Francorchamps (1992)',
    shortLabel: 'SPA 1992',
    url: 'https://huggingface.co/datasets/Ddkid/City-online/resolve/main/circuit_de_spa-francorchamps_1992_layout.glb',
    centerX: SPA_1992_BOUNDS.centerX,
    centerZ: SPA_1992_BOUNDS.centerZ,
    targetSpan: 780,
    rotY: 0.25,
    yOffset: 0.35,
    color: '#f43f5e',
  },
  {
    id: 'suzuka',
    name: 'Suzuka Circuit (2001)',
    shortLabel: 'SUZUKA 2001',
    url: 'https://huggingface.co/datasets/Ddkid/City-online/resolve/main/suzuka_circuit_2001_layout.glb',
    centerX: SUZUKA_BOUNDS.centerX,
    centerZ: SUZUKA_BOUNDS.centerZ,
    targetSpan: 780,
    rotY: 0.38,
    yOffset: 0.35,
    color: '#10b981',
  },
  {
    id: 'nurburgring',
    name: 'Nürburgring GP (2016)',
    shortLabel: 'NÜRBURGRING 2016',
    url: 'https://huggingface.co/datasets/Ddkid/City-online/resolve/main/nurburgring_gp_2016_layout.glb',
    centerX: NURBURGRING_BOUNDS.centerX,
    centerZ: NURBURGRING_BOUNDS.centerZ,
    targetSpan: 760,
    rotY: 0.12,
    yOffset: 0.35,
    color: '#0284c7',
  },
  {
    id: 'shanghai',
    name: 'Shanghai Circuit (2018)',
    shortLabel: 'SHANGHAI 2018',
    url: 'https://huggingface.co/datasets/Ddkid/City-online/resolve/main/shanghai_international_circuit_2018_layout.glb',
    centerX: SHANGHAI_BOUNDS.centerX,
    centerZ: SHANGHAI_BOUNDS.centerZ,
    targetSpan: 780,
    rotY: -0.22,
    yOffset: 0.35,
    color: '#d97706',
  },
  {
    id: 'spa2022',
    name: 'Spa-Francorchamps (2022)',
    shortLabel: 'SPA 2022',
    url: 'https://huggingface.co/datasets/Ddkid/City-online/resolve/main/circuit_de_spa-francorchamps_2022_layout.glb',
    centerX: SPA_2022_BOUNDS.centerX,
    centerZ: SPA_2022_BOUNDS.centerZ,
    targetSpan: 800,
    rotY: -0.15,
    yOffset: 0.35,
    color: '#e11d48',
  },
];

const TRI_STRIDE = 14;
const CELL_SIZE = 20;

const _triA = new THREE.Vector3();
const _triB = new THREE.Vector3();
const _triC = new THREE.Vector3();
const _triAB = new THREE.Vector3();
const _triAC = new THREE.Vector3();
const _triN = new THREE.Vector3();
const _tmpTint = new THREE.Color();
const _closestPt = new THREE.Vector3();

function closestPointOnTri(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
  out: THREE.Vector3,
): void {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;

  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    out.set(ax, ay, az);
    return;
  }

  const bpx = px - bx;
  const bpy = py - by;
  const bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) {
    out.set(bx, by, bz);
    return;
  }

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    out.set(ax + abx * v, ay + aby * v, az + abz * v);
    return;
  }

  const cpx = px - cx;
  const cpy = py - cy;
  const cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) {
    out.set(cx, cy, cz);
    return;
  }

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    out.set(ax + acx * w, ay + acy * w, az + acz * w);
    return;
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    out.set(bx + (cx - bx) * w, by + (cy - by) * w, bz + (cz - bz) * w);
    return;
  }

  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  out.set(
    ax + abx * v + acx * w,
    ay + aby * v + acy * w,
    az + abz * v + acz * w,
  );
}

/**
 * Builds stacked rubber tire barrier walls + asphalt entry tie-pads around circuit edges
 * so incomplete road edges or track gaps look finished and realistic.
 */
function buildTireBarriersAndEntryPads(
  root: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
): void {
  const group = new THREE.Group();
  group.name = 'circuit-tire-patches';

  const tireGeo = new THREE.TorusGeometry(0.46, 0.21, 7, 14);
  tireGeo.rotateX(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.05,
  });

  const tireTransforms: Array<{ x: number; y: number; z: number; hex: number }> = [];
  const addTireStackRow = (x1: number, z1: number, x2: number, z2: number, spacing = 1.45) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(2, Math.floor(len / spacing));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = x1 + (x2 - x1) * t;
      const z = z1 + (z2 - z1) * t;
      const stripe = Math.floor(i / 3) % 2 === 0 ? 0xb91c1c : 0xe2e8f0;
      tireTransforms.push({ x, y: 0.22, z, hex: 0x18181b });
      tireTransforms.push({ x, y: 0.62, z, hex: stripe });
    }
  };

  // Patch the junctions where tie-roads enter each uploaded circuit & expansion zone
  const entryGates: Array<[number, number, number, number]> = [
    [SPA_1992_BOUNDS.centerX - 18, SPA_1992_BOUNDS.maxZ - 2, SPA_1992_BOUNDS.centerX - 18, SPA_1992_BOUNDS.maxZ + 22],
    [SPA_1992_BOUNDS.centerX + 18, SPA_1992_BOUNDS.maxZ - 2, SPA_1992_BOUNDS.centerX + 18, SPA_1992_BOUNDS.maxZ + 22],
    [SUZUKA_BOUNDS.centerX - 160 - 18, SUZUKA_BOUNDS.maxZ - 2, SUZUKA_BOUNDS.centerX - 160 - 18, SUZUKA_BOUNDS.maxZ + 24],
    [SUZUKA_BOUNDS.centerX - 160 + 18, SUZUKA_BOUNDS.maxZ - 2, SUZUKA_BOUNDS.centerX - 160 + 18, SUZUKA_BOUNDS.maxZ + 24],
    [NURBURGRING_BOUNDS.centerX - 18, NURBURGRING_BOUNDS.maxZ - 2, NURBURGRING_BOUNDS.centerX - 18, NURBURGRING_BOUNDS.maxZ + 22],
    [NURBURGRING_BOUNDS.centerX + 18, NURBURGRING_BOUNDS.maxZ - 2, NURBURGRING_BOUNDS.centerX + 18, NURBURGRING_BOUNDS.maxZ + 22],
    [SHANGHAI_BOUNDS.minX - 24, SHANGHAI_BOUNDS.centerZ - 18, SHANGHAI_BOUNDS.minX + 2, SHANGHAI_BOUNDS.centerZ - 18],
    [SHANGHAI_BOUNDS.minX - 24, SHANGHAI_BOUNDS.centerZ + 18, SHANGHAI_BOUNDS.minX + 2, SHANGHAI_BOUNDS.centerZ + 18],
    [SPA_2022_BOUNDS.maxX - 2, SPA_2022_BOUNDS.centerZ - 18, SPA_2022_BOUNDS.maxX + 24, SPA_2022_BOUNDS.centerZ - 18],
    [SPA_2022_BOUNDS.maxX - 2, SPA_2022_BOUNDS.centerZ + 18, SPA_2022_BOUNDS.maxX + 24, SPA_2022_BOUNDS.centerZ + 18],
    [EXPANSION_ZONE_BOUNDS.centerX - 24, EXPANSION_ZONE_BOUNDS.maxZ - 4, EXPANSION_ZONE_BOUNDS.centerX - 24, EXPANSION_ZONE_BOUNDS.maxZ + 28],
    [EXPANSION_ZONE_BOUNDS.centerX + 24, EXPANSION_ZONE_BOUNDS.maxZ - 4, EXPANSION_ZONE_BOUNDS.centerX + 24, EXPANSION_ZONE_BOUNDS.maxZ + 28],
  ];
  entryGates.forEach(([x1, z1, x2, z2]) => addTireStackRow(x1, z1, x2, z2, 1.5));

  if (tireTransforms.length > 0) {
    const inst = new THREE.InstancedMesh(tireGeo, tireMat, tireTransforms.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    tireTransforms.forEach((t, idx) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, idx * 0.4, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      col.setHex(t.hex);
      inst.setColorAt(idx, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
    disposables.push(tireGeo, tireMat, inst);
  }

  root.add(group);
}

/**
 * Builds the Big Open Space expansion zone (North Sector: 0, -2220),
 * 1100m x 1100m clean paved tarmac ready for upcoming user uploads.
 */
function buildExpansionReserveZone(
  root: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
  isSoftwareGl: boolean,
): void {
  const group = new THREE.Group();
  group.name = 'expansion-reserve-zone';
  const bounds = EXPANSION_ZONE_BOUNDS;
  const w = bounds.maxX - bounds.minX;
  const d = bounds.maxZ - bounds.minZ;

  const tarmacGeo = new THREE.PlaneGeometry(w, d);
  tarmacGeo.rotateX(-Math.PI / 2);
  const tarmacMat = new THREE.MeshStandardMaterial({
    color: 0x222832,
    roughness: 0.84,
    metalness: 0.04,
  });
  const tarmac = new THREE.Mesh(tarmacGeo, tarmacMat);
  tarmac.position.set(bounds.centerX, 0.2, bounds.centerZ);
  tarmac.receiveShadow = true;
  group.add(tarmac);
  disposables.push(tarmacGeo, tarmacMat);

  const curbGeo = new THREE.BoxGeometry(w + 6, 0.34, d + 6);
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.88,
  });
  const curb = new THREE.Mesh(curbGeo, curbMat);
  curb.position.set(bounds.centerX, 0.14, bounds.centerZ);
  curb.receiveShadow = true;
  group.add(curb);
  disposables.push(curbGeo, curbMat);

  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.75,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  disposables.push(lineMat);

  for (let z = bounds.minZ + 110; z <= bounds.maxZ - 110; z += 110) {
    const lineGeo = new THREE.PlaneGeometry(w - 80, 1.2);
    lineGeo.rotateX(-Math.PI / 2);
    const line = new THREE.Mesh(lineGeo, lineMat);
    line.position.set(bounds.centerX, 0.22, z);
    group.add(line);
    disposables.push(lineGeo);
  }

  // Entrance Overhead Steel Arch Gate
  const archPillarGeo = new THREE.BoxGeometry(1.6, 11, 1.6);
  const archBeamGeo = new THREE.BoxGeometry(44, 2.8, 2.2);
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.42,
    metalness: 0.65,
  });
  disposables.push(archPillarGeo, archBeamGeo, steelMat);

  const archGroup = new THREE.Group();
  archGroup.position.set(bounds.centerX, 0, bounds.maxZ - 10);
  const pL = new THREE.Mesh(archPillarGeo, steelMat);
  pL.position.set(-20, 5.5, 0);
  pL.castShadow = !isSoftwareGl;
  const pR = new THREE.Mesh(archPillarGeo, steelMat);
  pR.position.set(20, 5.5, 0);
  pR.castShadow = !isSoftwareGl;
  const beam = new THREE.Mesh(archBeamGeo, steelMat);
  beam.position.set(0, 10.2, 0);
  beam.castShadow = !isSoftwareGl;
  archGroup.add(pL, pR, beam);
  group.add(archGroup);

  root.add(group);
}

export function buildCircuitsManager(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  onProgress?: (
    loaded: number,
    total: number,
    name: string,
    info?: { seattleReady: boolean; skyscrapersReady: boolean },
  ) => void,
): CircuitsManagerHandle {
  const root = new THREE.Group();
  root.name = 'circuits-manager-root';

  const disposables: Array<{ dispose: () => void }> = [];
  const mapFeatures: CircuitMapFeature[] = [];
  const trackedMaterials: Array<{
    material: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
    baseColor: THREE.Color;
  }> = [];

  // Compact Spatial Hash Collision Grid
  const roadTriData: number[] = [];
  const wallTriData: number[] = [];
  const roadGrid = new Map<number, number[]>();
  const wallGrid = new Map<number, number[]>();

  const cellHash = (cx: number, cz: number): number =>
    ((cx + 8192) << 14) | ((cz + 8192) & 0x3fff);

  const registerCells = (
    grid: Map<number, number[]>,
    triIndex: number,
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number,
  ) => {
    const cx0 = Math.floor(minX / CELL_SIZE);
    const cx1 = Math.floor(maxX / CELL_SIZE);
    const cz0 = Math.floor(minZ / CELL_SIZE);
    const cz1 = Math.floor(maxZ / CELL_SIZE);
    // Avoid catastrophic map blowup on huge outlier triangles
    if ((cx1 - cx0) * (cz1 - cz0) > 64) return;
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const key = cellHash(cx, cz);
        let bucket = grid.get(key);
        if (!bucket) {
          bucket = [];
          grid.set(key, bucket);
        }
        bucket.push(triIndex);
      }
    }
  };

  const pushTri = (
    data: number[],
    grid: Map<number, number[]>,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    nx: number,
    ny: number,
    nz: number,
  ) => {
    const triIndex = data.length / TRI_STRIDE;
    const minY = Math.min(ay, by, cy);
    const maxY = Math.max(ay, by, cy);
    data.push(ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, minY, maxY);
    registerCells(
      grid,
      triIndex,
      Math.min(ax, bx, cx),
      Math.min(az, bz, cz),
      Math.max(ax, bx, cx),
      Math.max(az, bz, cz),
    );
  };

  // Build Expansion Zone & tire-wall/entry patches immediately (zero giant grey slabs!)
  buildExpansionReserveZone(root, disposables, isSoftwareGl);
  buildTireBarriersAndEntryPads(root, disposables);

  let disposed = false;
  let loadedCount = 0;
  let seattleReady = false;
  let skyscrapersReady = false;
  const totalCount = UPLOADED_TRACK_SPECS.length;

  const draco = new DRACOLoader();
  draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);

  const downscaleTextureSafe = (tex: THREE.Texture) => {
    const img = tex.image as
      | { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number }
      | undefined;
    if (!img) return;
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    const maxDim = isSoftwareGl ? 256 : 512;
    if (w <= maxDim && h <= maxDim) return;
    const scale = maxDim / Math.max(w, h);
    const nw = Math.max(32, Math.round(w * scale));
    const nh = Math.max(32, Math.round(h * scale));
    const cvs = document.createElement('canvas');
    cvs.width = nw;
    cvs.height = nh;
    const ctx = cvs.getContext('2d');
    if (ctx) {
      ctx.drawImage(img as CanvasImageSource, 0, 0, nw, nh);
      tex.image = cvs;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.needsUpdate = true;
    }
  };

  const processLoadedObject = (
    objRoot: THREE.Object3D,
    maxSampleTrisPerObject: number,
    mapCollector?: { roadTris: number[]; wallTris: number[] },
    allowCastShadow = false,
  ) => {
    const meshes: THREE.Mesh[] = [];
    let totalObjTris = 0;
    objRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = allowCastShadow && !isSoftwareGl;
        mesh.receiveShadow = !isSoftwareGl;
        disposables.push(mesh.geometry);

        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          if (!m) return;
          disposables.push(m);
          if ('map' in m && m.map) {
            const tex = m.map as THREE.Texture;
            if (mesh.visible) {
              downscaleTextureSafe(tex);
            }
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = Math.min(maxAnisotropy, 2);
            tex.needsUpdate = true;
            disposables.push(tex);
          }
          if ('color' in m && m.color) {
            trackedMaterials.push({
              material: m as THREE.MeshStandardMaterial,
              baseColor: (m as THREE.MeshStandardMaterial).color.clone(),
            });
          }
        });

        if (!mesh.visible) return;
        const geo = mesh.geometry;
        const pos = geo.attributes.position;
        if (pos) {
          const index = geo.index;
          totalObjTris += index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
          meshes.push(mesh);
        }
      }
    });

    // Safe uniform stride sampling so 1.3M-triangle circuits take < 15ms and < 5MB RAM!
    const sampleStep = Math.max(1, Math.floor(totalObjTris / maxSampleTrisPerObject));

    for (const mesh of meshes) {
      const geo = mesh.geometry;
      const pos = geo.attributes.position;
      const index = geo.index;
      const mw = mesh.matrixWorld;
      const triTotal = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);

      for (let t = 0; t < triTotal; t += sampleStep) {
        const i0 = index ? index.getX(t * 3) : t * 3;
        const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

        _triA.fromBufferAttribute(pos, i0).applyMatrix4(mw);
        _triB.fromBufferAttribute(pos, i1).applyMatrix4(mw);
        _triC.fromBufferAttribute(pos, i2).applyMatrix4(mw);

        _triAB.subVectors(_triB, _triA);
        _triAC.subVectors(_triC, _triA);
        _triN.crossVectors(_triAB, _triAC);
        const lenSq = _triN.lengthSq();
        if (lenSq < 1e-7) continue;
        _triN.multiplyScalar(1 / Math.sqrt(lenSq));

        if (_triN.y >= 0.55) {
          pushTri(
            roadTriData,
            roadGrid,
            _triA.x, _triA.y, _triA.z,
            _triB.x, _triB.y, _triB.z,
            _triC.x, _triC.y, _triC.z,
            _triN.x, _triN.y, _triN.z,
          );
          mapCollector?.roadTris.push(
            _triA.x, _triA.y, _triA.z,
            _triB.x, _triB.y, _triB.z,
            _triC.x, _triC.y, _triC.z,
            _triN.x, _triN.y, _triN.z,
            Math.min(_triA.y, _triB.y, _triC.y),
            Math.max(_triA.y, _triB.y, _triC.y),
          );
        } else if (Math.abs(_triN.y) < 0.55 && Math.max(_triA.y, _triB.y, _triC.y) >= 0.3) {
          pushTri(
            wallTriData,
            wallGrid,
            _triA.x, _triA.y, _triA.z,
            _triB.x, _triB.y, _triB.z,
            _triC.x, _triC.y, _triC.z,
            _triN.x, _triN.y, _triN.z,
          );
          mapCollector?.wallTris.push(
            _triA.x, _triA.y, _triA.z,
            _triB.x, _triB.y, _triB.z,
            _triC.x, _triC.y, _triC.z,
            _triN.x, _triN.y, _triN.z,
            Math.min(_triA.y, _triB.y, _triC.y),
            Math.max(_triA.y, _triB.y, _triC.y),
          );
        }
      }
    }
  };

  // 1. Load 3 London Skyscrapers (1 model fetch cloned x3 across City 1, City 2, City 3)
  const loadLondonSkyscrapers = async (): Promise<void> => {
    try {
      const gltf = await loader.loadAsync(LONDON_SKYSCRAPER_URL);
      if (disposed) return;
      const baseScene = gltf.scene;
      baseScene.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(baseScene);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const rawCenter = rawBox.getCenter(new THREE.Vector3());

      for (const loc of LONDON_SKYSCRAPER_LOCATIONS) {
        const clone = baseScene.clone(true);
        const scale = loc.targetHeight / Math.max(rawSize.y, 1);
        const wrapper = new THREE.Group();
        wrapper.name = loc.id;
        clone.scale.setScalar(scale);
        clone.position.set(
          -rawCenter.x * scale,
          0.2 - rawBox.min.y * scale,
          -rawCenter.z * scale,
        );
        wrapper.rotation.y = loc.rotY;
        wrapper.position.set(loc.x, 0, loc.z);
        wrapper.add(clone);
        root.add(wrapper);
        wrapper.updateMatrixWorld(true);
        processLoadedObject(wrapper, 8000, undefined, true);
      }
      skyscrapersReady = true;
      onProgress?.(loadedCount, totalCount, 'London Skyscrapers', {
        seattleReady,
        skyscrapersReady,
      });
    } catch (err) {
      console.warn('London skyscraper stream warning:', err);
    }
  };

  // 2. Load Seattle Circuit into cleared City 2 SE block
  const loadSeattleCircuit = async (): Promise<void> => {
    try {
      const gltf = await loader.loadAsync(SEATTLE_CIRCUIT_URL);
      if (disposed) return;
      const scene = gltf.scene;
      scene.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(scene);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const rawCenter = rawBox.getCenter(new THREE.Vector3());
      const span = SEATTLE_CIRCUIT_BOUNDS.maxX - SEATTLE_CIRCUIT_BOUNDS.minX;
      const scale = span / Math.max(rawSize.x, rawSize.z, 1);

      const wrapper = new THREE.Group();
      wrapper.name = 'seattle';
      scene.scale.setScalar(scale);
      scene.position.set(
        -rawCenter.x * scale,
        0.24 - rawBox.min.y * scale,
        -rawCenter.z * scale,
      );
      wrapper.position.set(SEATTLE_CIRCUIT_BOUNDS.centerX, 0, SEATTLE_CIRCUIT_BOUNDS.centerZ);
      wrapper.add(scene);
      root.add(wrapper);
      wrapper.updateMatrixWorld(true);

      const mapCollector = { roadTris: [] as number[], wallTris: [] as number[] };
      processLoadedObject(wrapper, 22000, mapCollector, false);
      mapFeatures.push({
        id: 'seattle',
        name: 'Seattle Circuit',
        color: '#f97316',
        roadTriangles: new Float32Array(mapCollector.roadTris),
        wallTriangles: new Float32Array(mapCollector.wallTris),
        triStride: TRI_STRIDE,
      });
      seattleReady = true;
      onProgress?.(loadedCount, totalCount, 'Seattle Circuit', {
        seattleReady,
        skyscrapersReady,
      });
    } catch (err) {
      console.warn('Seattle circuit stream warning:', err);
    }
  };

  /**
   * Analyzes individual meshes of a track GLB so giant outer horizon/tree skirts
   * (e.g. top-ext.001 or advert backdrops extending 2-3x beyond the track) don't
   * shrink the actual circuit or push the pitlane/asphalt 20m up in the air.
   */
  const computeCoreTrackMetrics = (scene: THREE.Object3D) => {
    const entries: Array<{
      mesh: THREE.Mesh;
      box: THREE.Box3;
      spanXZ: number;
      tris: number;
      matName: string;
    }> = [];

    scene.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const geo = mesh.geometry;
      const pos = geo.attributes.position;
      if (!pos) return;
      const index = geo.index;
      const tris = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
      geo.computeBoundingBox();
      if (!geo.boundingBox) return;
      const box = geo.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
      const size = box.getSize(new THREE.Vector3());
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      entries.push({
        mesh,
        box,
        spanXZ: Math.max(size.x, size.z),
        tris,
        matName: mat?.name || '',
      });
    });

    if (entries.length === 0) {
      const fallback = new THREE.Box3().setFromObject(scene);
      const size = fallback.getSize(new THREE.Vector3());
      const center = fallback.getCenter(new THREE.Vector3());
      return {
        centerX: center.x,
        centerZ: center.z,
        spanXZ: Math.max(size.x, size.z, 1),
        groundY: fallback.min.y,
      };
    }

    const dense = entries.filter((e) => e.tris >= 800);
    const sample = dense.length >= 4 ? dense : entries;
    const sortedSpans = sample.map((e) => e.spanXZ).sort((a, b) => a - b);
    const refSpan = sortedSpans[Math.floor(sortedSpans.length * 0.78)] || sortedSpans[sortedSpans.length - 1];

    // Core circuit meshes exclude oversized distant backdrop skirts
    const core = sample.filter(
      (e) => e.spanXZ <= refSpan * 1.45 && !/top-ext/i.test(e.matName),
    );
    const activeCore = core.length > 0 ? core : sample;

    const coreBox = new THREE.Box3();
    const minYList: number[] = [];
    for (const item of activeCore) {
      coreBox.union(item.box);
      minYList.push(item.box.min.y);
    }
    minYList.sort((a, b) => a - b);

    // Hide huge outer backdrop skirts that would poke past the circuit sector into city streets
    for (const item of entries) {
      if (item.spanXZ > refSpan * 1.55 || (/top-ext/i.test(item.matName) && item.spanXZ > refSpan)) {
        item.mesh.visible = false;
      }
    }

    const coreSize = coreBox.getSize(new THREE.Vector3());
    const coreCenter = coreBox.getCenter(new THREE.Vector3());
    const groundY = minYList[Math.floor(minYList.length * 0.12)] ?? coreBox.min.y;

    return {
      centerX: coreCenter.x,
      centerZ: coreCenter.z,
      spanXZ: Math.max(coreSize.x, coreSize.z, 1),
      groundY,
    };
  };

  // 3. Sequential Queue for the 5 Uploaded Hugging Face Tracks (supports click-to-prioritize)
  const pendingQueue: WorldTrackSpec[] = [...UPLOADED_TRACK_SPECS];
  const startedIds = new Set<string>();
  let queueRunning = false;

  const loadSingleTrack = async (spec: WorldTrackSpec): Promise<void> => {
    if (disposed) return;
    try {
      const gltf = await loader.loadAsync(spec.url);
      if (disposed) return;

      const scene = gltf.scene;
      scene.updateMatrixWorld(true);

      const metrics = computeCoreTrackMetrics(scene);
      const scale = spec.targetSpan / metrics.spanXZ;

      const wrapper = new THREE.Group();
      wrapper.name = spec.id;
      scene.scale.setScalar(scale);
      scene.position.set(
        -metrics.centerX * scale,
        spec.yOffset - metrics.groundY * scale,
        -metrics.centerZ * scale,
      );

      wrapper.rotation.y = spec.rotY;
      wrapper.position.set(spec.centerX, 0, spec.centerZ);
      wrapper.add(scene);
      root.add(wrapper);
      wrapper.updateMatrixWorld(true);

      const mapCollector = { roadTris: [] as number[], wallTris: [] as number[] };
      processLoadedObject(wrapper, 22000, mapCollector, false);

      mapFeatures.push({
        id: spec.id,
        name: spec.name,
        color: spec.color,
        roadTriangles: new Float32Array(mapCollector.roadTris),
        wallTriangles: new Float32Array(mapCollector.wallTris),
        triStride: TRI_STRIDE,
      });

      loadedCount += 1;
      onProgress?.(loadedCount, totalCount, spec.name, {
        seattleReady,
        skyscrapersReady,
      });
    } catch (err) {
      console.warn(`Could not stream track ${spec.name}:`, err);
    }
  };

  const runQueue = async (): Promise<void> => {
    if (queueRunning) return;
    queueRunning = true;

    // First bring in Seattle Circuit & 3 London Skyscrapers (fast ~2s)
    await Promise.all([loadLondonSkyscrapers(), loadSeattleCircuit()]);

    // Then stream each uploaded Hugging Face circuit cleanly 1 at a time
    while (!disposed && pendingQueue.length > 0) {
      const nextSpec = pendingQueue.shift()!;
      if (startedIds.has(nextSpec.id)) continue;
      startedIds.add(nextSpec.id);
      await loadSingleTrack(nextSpec);
    }
    queueRunning = false;
  };

  void runQueue();

  const prioritizeTrack = (zoneId: WorldZoneId): void => {
    const idx = pendingQueue.findIndex((s) => s.id === zoneId);
    if (idx > 0) {
      const [spec] = pendingQueue.splice(idx, 1);
      pendingQueue.unshift(spec);
    }
  };

  const sampleGroundHeight = (
    x: number,
    z: number,
    referenceY = 100,
  ): GroundSample => {
    const cx = Math.floor(x / CELL_SIZE);
    const cz = Math.floor(z / CELL_SIZE);
    const bucket = roadGrid.get(cellHash(cx, cz));

    if (bucket && bucket.length > 0) {
      let bestY = -Infinity;
      let bestNy = 1;

      for (let i = 0; i < bucket.length; i++) {
        const o = bucket[i] * TRI_STRIDE;
        const ax = roadTriData[o];
        const ay = roadTriData[o + 1];
        const az = roadTriData[o + 2];
        const bx = roadTriData[o + 3];
        const by = roadTriData[o + 4];
        const bz = roadTriData[o + 5];
        const cxv = roadTriData[o + 6];
        const cyv = roadTriData[o + 7];
        const czv = roadTriData[o + 8];

        const v0x = cxv - ax;
        const v0z = czv - az;
        const v1x = bx - ax;
        const v1z = bz - az;
        const v2x = x - ax;
        const v2z = z - az;

        const denom = v0x * v1z - v1x * v0z;
        if (Math.abs(denom) < 1e-8) continue;
        const inv = 1 / denom;
        const u = (v2x * v1z - v1x * v2z) * inv;
        const v = (v0x * v2z - v2x * v0z) * inv;
        if (u < -0.001 || v < -0.001 || u + v > 1.001) continue;

        const hitY = ay + u * (cyv - ay) + v * (by - ay);
        const ny = roadTriData[o + 10];
        if (hitY <= referenceY + 2.0 && hitY > bestY) {
          bestY = hitY;
          bestNy = ny;
        }
      }

      if (bestY > -Infinity) {
        return { hit: true, y: bestY, normalY: bestNy, surface: 'circuit_road' };
      }
    }

    return {
      hit: false,
      y: terrainHeightAt(x, z),
      normalY: 1,
      surface: 'terrain',
    };
  };

  const resolveSphereCollision = (
    position: THREE.Vector3,
    radius: number,
    height = 1.6,
    velocity?: THREE.Vector3,
  ) => {
    const ground = sampleGroundHeight(position.x, position.z, position.y + 1.2);
    let collided = false;
    let hitCount = 0;
    let pushX = 0;
    let pushZ = 0;

    const cx0 = Math.floor((position.x - radius) / CELL_SIZE);
    const cx1 = Math.floor((position.x + radius) / CELL_SIZE);
    const cz0 = Math.floor((position.z - radius) / CELL_SIZE);
    const cz1 = Math.floor((position.z + radius) / CELL_SIZE);

    const checkMinY = position.y + 0.18;
    const checkMaxY = position.y + height;
    const probeY = position.y + height * 0.45;
    const radiusSq = radius * radius;

    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const bucket = wallGrid.get(cellHash(cx, cz));
        if (!bucket) continue;

        for (let i = 0; i < bucket.length; i++) {
          const triIdx = bucket[i];
          const o = triIdx * TRI_STRIDE;
          if (wallTriData[o + 13] < checkMinY || wallTriData[o + 12] > checkMaxY) {
            continue;
          }

          closestPointOnTri(
            position.x,
            probeY,
            position.z,
            wallTriData[o],
            wallTriData[o + 1],
            wallTriData[o + 2],
            wallTriData[o + 3],
            wallTriData[o + 4],
            wallTriData[o + 5],
            wallTriData[o + 6],
            wallTriData[o + 7],
            wallTriData[o + 8],
            _closestPt,
          );

          const dx = position.x - _closestPt.x;
          const dz = position.z - _closestPt.z;
          const dSqXZ = dx * dx + dz * dz;
          const dy = probeY - _closestPt.y;
          if (dSqXZ + dy * dy >= radiusSq) continue;

          const distXZ = Math.sqrt(dSqXZ);
          const nx = distXZ > 1e-4 ? dx / distXZ : wallTriData[o + 9];
          const nz = distXZ > 1e-4 ? dz / distXZ : wallTriData[o + 11];

          const penetration = radius - distXZ;
          if (penetration > 0) {
            position.x += nx * penetration;
            position.z += nz * penetration;
            pushX += nx * penetration;
            pushZ += nz * penetration;
            collided = true;
            hitCount += 1;

            if (velocity) {
              const vn = velocity.x * nx + velocity.z * nz;
              if (vn < 0) {
                velocity.x -= vn * nx;
                velocity.z -= vn * nz;
              }
            }
          }
        }
      }
    }

    return {
      collided,
      hitCount,
      groundY: ground.y,
      pushX,
      pushZ,
    };
  };

  const raycastCircuit = (
    origin: THREE.Vector3,
    _direction: THREE.Vector3,
    _maxDistance = 300,
  ): CircuitRaycastHit | null => {
    const ground = sampleGroundHeight(origin.x, origin.z, origin.y);
    if (ground.hit) {
      return {
        distance: Math.abs(origin.y - ground.y),
        point: new THREE.Vector3(origin.x, ground.y, origin.z),
        normal: new THREE.Vector3(0, 1, 0),
        kind: 'road',
      };
    }
    return null;
  };

  const collider: WorldCollisionSystem = {
    isReady: () => seattleReady || skyscrapersReady || loadedCount > 0,
    isInsideCircuit: (x: number, z: number, margin = 20) =>
      [
        SEATTLE_CIRCUIT_BOUNDS,
        SPA_1992_BOUNDS,
        SUZUKA_BOUNDS,
        NURBURGRING_BOUNDS,
        SHANGHAI_BOUNDS,
        SPA_2022_BOUNDS,
      ].some(
        (b) =>
          x >= b.minX - margin &&
          x <= b.maxX + margin &&
          z >= b.minZ - margin &&
          z <= b.maxZ + margin,
      ),
    getCircuitBounds: () => SEATTLE_CIRCUIT_BOUNDS,
    sampleGroundHeight,
    resolveSphereCollision,
    raycastCircuit,
    getStats: () => ({
      roadTriangles: roadTriData.length / TRI_STRIDE,
      wallTriangles: wallTriData.length / TRI_STRIDE,
      gridCells: roadGrid.size + wallGrid.size,
    }),
  };

  return {
    root,
    collider,
    getLoadedCount: () => loadedCount,
    getTotalCount: () => totalCount,
    getTrackMapFeatures: () => mapFeatures,
    prioritizeTrack,
    updateLighting: (daylight: number, storm: number) => {
      const brightness = (0.55 + daylight * 0.45) * (1 - storm * 0.14);
      const coolShift = 1 - daylight;
      _tmpTint.setRGB(
        brightness * (1 - coolShift * 0.08),
        brightness * (1 - coolShift * 0.03),
        brightness * (1 + coolShift * 0.06),
      );
      for (let i = 0; i < trackedMaterials.length; i++) {
        const rec = trackedMaterials[i];
        rec.material.color.copy(rec.baseColor).multiply(_tmpTint);
      }
    },
    dispose: () => {
      disposed = true;
      draco.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}
