import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  EXPANSION_ZONE_BOUNDS,
  NURBURGRING_BOUNDS,
  SHANGHAI_BOUNDS,
  SPA_1992_BOUNDS,
  SPA_2022_BOUNDS,
  SUZUKA_BOUNDS,
  terrainHeightAt,
  type WorldTrackSpec,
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
  getCircuitBounds: () => typeof SPA_2022_BOUNDS;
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
  updateLighting: (daylight: number, storm: number) => void;
  dispose: () => void;
}

export const UPLOADED_TRACK_SPECS: readonly WorldTrackSpec[] = [
  {
    id: 'spa2022',
    name: 'Spa-Francorchamps (2022)',
    shortLabel: 'SPA 2022',
    url: 'https://huggingface.co/datasets/Ddkid/City-online/resolve/main/circuit_de_spa-francorchamps_2022_layout.glb',
    centerX: SPA_2022_BOUNDS.centerX,
    centerZ: SPA_2022_BOUNDS.centerZ,
    targetSpan: 1450,
    rotY: -0.18,
    yOffset: 0.24,
    color: '#e11d48',
  },
  {
    id: 'spa1992',
    name: 'Spa-Francorchamps (1992)',
    shortLabel: 'SPA 1992',
    url: 'https://huggingface.co/datasets/Ddkid/City-online/resolve/main/circuit_de_spa-francorchamps_1992_layout.glb',
    centerX: SPA_1992_BOUNDS.centerX,
    centerZ: SPA_1992_BOUNDS.centerZ,
    targetSpan: 1400,
    rotY: 0.35,
    yOffset: 0.24,
    color: '#f43f5e',
  },
  {
    id: 'nurburgring',
    name: 'Nürburgring GP (2016)',
    shortLabel: 'NÜRBURGRING',
    url: 'https://huggingface.co/datasets/Ddkid/City-online/resolve/main/nurburgring_gp_2016_layout.glb',
    centerX: NURBURGRING_BOUNDS.centerX,
    centerZ: NURBURGRING_BOUNDS.centerZ,
    targetSpan: 1350,
    rotY: 0.12,
    yOffset: 0.24,
    color: '#0284c7',
  },
  {
    id: 'shanghai',
    name: 'Shanghai Circuit (2018)',
    shortLabel: 'SHANGHAI',
    url: 'https://huggingface.co/datasets/Ddkid/City-online/resolve/main/shanghai_international_circuit_2018_layout.glb',
    centerX: SHANGHAI_BOUNDS.centerX,
    centerZ: SHANGHAI_BOUNDS.centerZ,
    targetSpan: 1380,
    rotY: -0.25,
    yOffset: 0.24,
    color: '#d97706',
  },
  {
    id: 'suzuka',
    name: 'Suzuka Circuit (2001)',
    shortLabel: 'SUZUKA',
    url: 'https://huggingface.co/datasets/Ddkid/City-online/resolve/main/suzuka_circuit_2001_layout.glb',
    centerX: SUZUKA_BOUNDS.centerX,
    centerZ: SUZUKA_BOUNDS.centerZ,
    targetSpan: 1380,
    rotY: 0.42,
    yOffset: 0.24,
    color: '#10b981',
  },
];

const TRI_STRIDE = 14;
const CELL_SIZE = 16;

const _triA = new THREE.Vector3();
const _triB = new THREE.Vector3();
const _triC = new THREE.Vector3();
const _triAB = new THREE.Vector3();
const _triAC = new THREE.Vector3();
const _triN = new THREE.Vector3();
const _tmpTint = new THREE.Color();
const _closestPt = new THREE.Vector3();
const _rayE1 = new THREE.Vector3();
const _rayE2 = new THREE.Vector3();
const _rayH = new THREE.Vector3();
const _rayS = new THREE.Vector3();
const _rayQ = new THREE.Vector3();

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
 * Builds the Big Open Space expansion zone (North-West Sector: -950, -1200),
 * paved asphalt tarmac, concrete borders, and entrance tie-roads.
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

  // 1. Heavy Asphalt Plateau
  const tarmacGeo = new THREE.PlaneGeometry(w, d);
  tarmacGeo.rotateX(-Math.PI / 2);
  const tarmacMat = new THREE.MeshStandardMaterial({
    color: 0x1e242d,
    roughness: 0.82,
    metalness: 0.05,
  });
  const tarmac = new THREE.Mesh(tarmacGeo, tarmacMat);
  tarmac.position.set(bounds.centerX, 0.22, bounds.centerZ);
  tarmac.receiveShadow = true;
  group.add(tarmac);
  disposables.push(tarmacGeo, tarmacMat);

  // 2. Concrete Curb Edge
  const curbGeo = new THREE.BoxGeometry(w + 4, 0.32, d + 4);
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.88,
  });
  const curb = new THREE.Mesh(curbGeo, curbMat);
  curb.position.set(bounds.centerX, 0.16, bounds.centerZ);
  curb.receiveShadow = true;
  group.add(curb);
  disposables.push(curbGeo, curbMat);

  // 3. Paddock/Runway Painted Markings
  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.75,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  disposables.push(lineMat);

  for (let z = bounds.minZ + 80; z <= bounds.maxZ - 80; z += 90) {
    const lineGeo = new THREE.PlaneGeometry(w - 60, 1.2);
    lineGeo.rotateX(-Math.PI / 2);
    const line = new THREE.Mesh(lineGeo, lineMat);
    line.position.set(bounds.centerX, 0.24, z);
    group.add(line);
    disposables.push(lineGeo);
  }

  // 4. Large Entrance Overhead Arch Sign: "EXPANSION ZONE - READY FOR YOUR NEXT UPLOADS"
  const archPillarGeo = new THREE.BoxGeometry(1.6, 11, 1.6);
  const archBeamGeo = new THREE.BoxGeometry(44, 2.8, 2.2);
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.42,
    metalness: 0.65,
  });
  disposables.push(archPillarGeo, archBeamGeo, steelMat);

  const archGroup = new THREE.Group();
  archGroup.position.set(bounds.centerX, 0, bounds.maxZ - 12);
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

  // Connecting Feeder Tie-Roads linking Expansion Zone to Grand Highway (matches TIE_ROAD_CORRIDORS)
  const tieRoadMat = new THREE.MeshStandardMaterial({
    color: 0x272c35,
    roughness: 0.82,
    metalness: 0.05,
  });
  disposables.push(tieRoadMat);

  // Link Eastward to North Highway (Z = -1580, from X = -600 to X = 0)
  const linkEastGeo = new THREE.PlaneGeometry(600, 22);
  linkEastGeo.rotateX(-Math.PI / 2);
  const linkEast = new THREE.Mesh(linkEastGeo, tieRoadMat);
  linkEast.position.set(-300, 0.21, bounds.centerZ);
  linkEast.receiveShadow = true;
  group.add(linkEast);

  // Link Southward toward Nürburgring & West Highway (X = -1050, Z = -1130 to -890)
  const linkSouthGeo = new THREE.PlaneGeometry(22, 245);
  linkSouthGeo.rotateX(-Math.PI / 2);
  const linkSouth = new THREE.Mesh(linkSouthGeo, tieRoadMat);
  linkSouth.position.set(bounds.centerX, 0.21, -1012);
  linkSouth.receiveShadow = true;
  group.add(linkSouth);
  disposables.push(linkEastGeo, linkSouthGeo);

  root.add(group);
}

/**
 * Builds ground transition aprons under each circuit zone so GLB tracks sit flush
 * on the terrain with zero floating gaps or exposed seams at tie-road junctions.
 */
function buildCircuitGroundAprons(
  root: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
): void {
  const group = new THREE.Group();
  group.name = 'circuit-ground-aprons';

  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x2a3129,
    roughness: 0.94,
    metalness: 0.02,
  });
  disposables.push(apronMat);

  const zones = [
    SPA_2022_BOUNDS,
    SPA_1992_BOUNDS,
    NURBURGRING_BOUNDS,
    SHANGHAI_BOUNDS,
    SUZUKA_BOUNDS,
  ];
  zones.forEach((b) => {
    const w = b.maxX - b.minX + 40;
    const d = b.maxZ - b.minZ + 40;
    const geo = new THREE.PlaneGeometry(w, d);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, apronMat);
    mesh.position.set(b.centerX, 0.08, b.centerZ);
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.push(geo);
  });

  root.add(group);
}

export function buildCircuitsManager(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  onProgress?: (loaded: number, total: number, name: string) => void,
): CircuitsManagerHandle {
  const root = new THREE.Group();
  root.name = 'circuits-manager-root';

  const disposables: Array<{ dispose: () => void }> = [];
  const mapFeatures: CircuitMapFeature[] = [];
  const trackedMaterials: Array<{
    material: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
    baseColor: THREE.Color;
  }> = [];

  // Spatial hash collision grid for all loaded circuits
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

  // Build the Big Open Expansion Zone and ground transition aprons immediately
  buildExpansionReserveZone(root, disposables, isSoftwareGl);
  buildCircuitGroundAprons(root, disposables);

  let loadedCount = 0;
  const totalCount = UPLOADED_TRACK_SPECS.length;
  const loader = new GLTFLoader();

  // Async progressive track streamer
  const loadTrack = async (spec: WorldTrackSpec): Promise<void> => {
    try {
      const gltf = await loader.loadAsync(spec.url);
      const scene = gltf.scene;
      scene.updateMatrixWorld(true);

      const rawBox = new THREE.Box3().setFromObject(scene);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const rawCenter = rawBox.getCenter(new THREE.Vector3());

      const maxRawXZ = Math.max(rawSize.x, rawSize.z, 1);
      const scale = spec.targetSpan / maxRawXZ;

      // Center & scale scene around origin before rotating in wrapper so rotation stays centered
      const wrapper = new THREE.Group();
      wrapper.name = spec.id;
      scene.scale.setScalar(scale);
      scene.position.set(
        -rawCenter.x * scale,
        spec.yOffset - rawBox.min.y * scale,
        -rawCenter.z * scale,
      );

      wrapper.rotation.y = spec.rotY;
      wrapper.position.set(spec.centerX, 0, spec.centerZ);
      wrapper.add(scene);
      root.add(wrapper);
      wrapper.updateMatrixWorld(true);

      const trackRoadTris: number[] = [];
      const trackWallTris: number[] = [];

      // Process meshes, materials, and extract road & barrier collision triangles
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = !isSoftwareGl;
          mesh.receiveShadow = !isSoftwareGl;
          disposables.push(mesh.geometry);

          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => {
            if (!m) return;
            disposables.push(m);
            if ('map' in m && m.map) {
              const tex = m.map as THREE.Texture;
              tex.colorSpace = THREE.SRGBColorSpace;
              tex.anisotropy = Math.min(maxAnisotropy, 4);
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

          const geo = mesh.geometry;
          const pos = geo.attributes.position;
          if (!pos) return;
          const index = geo.index;
          const mw = mesh.matrixWorld;
          const triTotal = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);

          for (let t = 0; t < triTotal; t++) {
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
              // Road / Track surface
              pushTri(
                roadTriData,
                roadGrid,
                _triA.x,
                _triA.y,
                _triA.z,
                _triB.x,
                _triB.y,
                _triB.z,
                _triC.x,
                _triC.y,
                _triC.z,
                _triN.x,
                _triN.y,
                _triN.z,
              );
              trackRoadTris.push(
                _triA.x,
                _triA.y,
                _triA.z,
                _triB.x,
                _triB.y,
                _triB.z,
                _triC.x,
                _triC.y,
                _triC.z,
                _triN.x,
                _triN.y,
                _triN.z,
                Math.min(_triA.y, _triB.y, _triC.y),
                Math.max(_triA.y, _triB.y, _triC.y),
              );
            } else if (Math.abs(_triN.y) < 0.55 && Math.max(_triA.y, _triB.y, _triC.y) >= 0.3) {
              // Barrier / Wall / Grandstand
              pushTri(
                wallTriData,
                wallGrid,
                _triA.x,
                _triA.y,
                _triA.z,
                _triB.x,
                _triB.y,
                _triB.z,
                _triC.x,
                _triC.y,
                _triC.z,
                _triN.x,
                _triN.y,
                _triN.z,
              );
              trackWallTris.push(
                _triA.x,
                _triA.y,
                _triA.z,
                _triB.x,
                _triB.y,
                _triB.z,
                _triC.x,
                _triC.y,
                _triC.z,
                _triN.x,
                _triN.y,
                _triN.z,
                Math.min(_triA.y, _triB.y, _triC.y),
                Math.max(_triA.y, _triB.y, _triC.y),
              );
            }
          }
        }
      });

      mapFeatures.push({
        id: spec.id,
        name: spec.name,
        color: spec.color,
        roadTriangles: new Float32Array(trackRoadTris),
        wallTriangles: new Float32Array(trackWallTris),
        triStride: TRI_STRIDE,
      });

      loadedCount += 1;
      onProgress?.(loadedCount, totalCount, spec.name);
    } catch (err) {
      console.warn(`Could not stream track ${spec.name}:`, err);
    }
  };

  // Launch parallel background loads for all 5 circuits
  UPLOADED_TRACK_SPECS.forEach((spec) => {
    loadTrack(spec);
  });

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
    direction: THREE.Vector3,
    maxDistance = 300,
  ): CircuitRaycastHit | null => {
    // Basic fast ground raycast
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
    isReady: () => loadedCount > 0,
    isInsideCircuit: (x: number, z: number, margin = 20) =>
      [SPA_2022_BOUNDS, SPA_1992_BOUNDS, NURBURGRING_BOUNDS, SHANGHAI_BOUNDS, SUZUKA_BOUNDS].some(
        (b) =>
          x >= b.minX - margin &&
          x <= b.maxX + margin &&
          z >= b.minZ - margin &&
          z <= b.maxZ + margin,
      ),
    getCircuitBounds: () => SPA_2022_BOUNDS,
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
    updateLighting: (daylight: number, storm: number) => {
      const brightness = (0.34 + daylight * 0.66) * (1 - storm * 0.16);
      const coolShift = 1 - daylight;
      _tmpTint.setRGB(
        brightness * (1 - coolShift * 0.12),
        brightness * (1 - coolShift * 0.05),
        brightness * (1 + coolShift * 0.08),
      );
      for (let i = 0; i < trackedMaterials.length; i++) {
        const rec = trackedMaterials[i];
        rec.material.color.copy(rec.baseColor).multiply(_tmpTint);
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
