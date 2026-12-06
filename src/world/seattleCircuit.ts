import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  SEATTLE_CIRCUIT_BOUNDS,
  SEATTLE_CIRCUIT_URL,
  terrainHeightAt,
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

export interface SeattleCircuitHandle {
  root: THREE.Group;
  collider: WorldCollisionSystem;
  getMapTriangles: () => {
    roadTris: Float32Array;
    wallTris: Float32Array;
    triStride: number;
  };
  updateLighting: (daylight: number, storm: number) => void;
  dispose: () => void;
}

interface IndexedMatRecord {
  material: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
}

// Flat-packed triangle storage (9 floats per vertex xyz + 3 normal floats + 2 minY/maxY) = 14 floats per triangle
const TRI_STRIDE = 14;
const CELL_SIZE = 14;

function isKeptSeattleNode(nodeName: string): boolean {
  if (!nodeName) return true;
  if (!nodeName.startsWith('backdrop/')) return true;
  // Keep downtown Seattle skyscraper towers sitting inside the core loop;
  // omit distant horizon cards and flat water tiles that would overlap neighboring cities.
  return /^backdrop\/node(12|13|14|15|16|18)_/.test(nodeName);
}

// Scratch vectors for zero-GC collision & raycast queries
const _triA = new THREE.Vector3();
const _triB = new THREE.Vector3();
const _triC = new THREE.Vector3();
const _triAB = new THREE.Vector3();
const _triAC = new THREE.Vector3();
const _triN = new THREE.Vector3();
const _closestPt = new THREE.Vector3();
const _rayE1 = new THREE.Vector3();
const _rayE2 = new THREE.Vector3();
const _rayH = new THREE.Vector3();
const _rayS = new THREE.Vector3();
const _rayQ = new THREE.Vector3();
const _tmpTint = new THREE.Color();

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

export async function loadSeattleCircuit(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): Promise<SeattleCircuitHandle> {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(SEATTLE_CIRCUIT_URL);
  const rawScene = gltf.scene;
  rawScene.updateMatrixWorld(true);

  const trackedMaterials: IndexedMatRecord[] = [];
  const seenMatIds = new Set<number>();
  const disposables: Array<{ dispose: () => void }> = [];
  const sceneryMeshes: THREE.Mesh[] = [];
  const flatRoadYCandidates: number[] = [];
  const meshBox = new THREE.Box3();
  const meshSize = new THREE.Vector3();
  const sceneryBox = new THREE.Box3();

  // 1. Filter out distant horizon backdrop billboards & underground -20m anchors,
  //    compute exact scenery road-deck Y and bounds, and prep materials/shadows.
  const markDisallowedSubtree = (obj: THREE.Object3D, parentKept: boolean) => {
    const kept = parentKept && isKeptSeattleNode(obj.name);
    if (!kept) {
      obj.visible = false;
      return;
    }

    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      meshBox.setFromObject(mesh);
      if (meshBox.isEmpty() || meshBox.max.y < -1.5) {
        mesh.visible = false;
        return;
      }

      meshBox.getSize(meshSize);
      const isBackdropTower = obj.name.startsWith('backdrop/') ||
        (mesh.parent?.name?.startsWith('backdrop/') ?? false);

      if (!isBackdropTower) {
        sceneryBox.union(meshBox);
        if (
          meshSize.y < 0.35 &&
          meshBox.min.y >= -0.25 &&
          meshBox.min.y <= 0.5 &&
          Math.max(meshSize.x, meshSize.z) > 15
        ) {
          flatRoadYCandidates.push(meshBox.min.y);
        }
      }

      const isTallBuilding = meshBox.max.y > 3.0;
      mesh.castShadow = !isSoftwareGl && isTallBuilding;
      mesh.receiveShadow = !isSoftwareGl;
      sceneryMeshes.push(mesh);

      disposables.push(mesh.geometry);
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (!m || seenMatIds.has(m.id)) return;
        seenMatIds.add(m.id);
        disposables.push(m);

        const tex = (m as THREE.MeshBasicMaterial).map;
        if (tex) {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = Math.min(maxAnisotropy, 4);
          tex.needsUpdate = true;
          disposables.push(tex);
        }

        if (
          (m as THREE.MeshBasicMaterial).isMeshBasicMaterial ||
          (m as THREE.MeshStandardMaterial).isMeshStandardMaterial
        ) {
          const typedMat = m as THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
          trackedMaterials.push({
            material: typedMat,
            baseColor: typedMat.color.clone(),
          });
        }
      });
    }

    for (let i = 0; i < obj.children.length; i++) {
      markDisallowedSubtree(obj.children[i], kept);
    }
  };

  markDisallowedSubtree(rawScene, true);

  // 2. Scale uniformly and ground Seattle Circuit cleanly inside the cleared City 2 SE zone
  const rawSize = sceneryBox.getSize(new THREE.Vector3());
  const rawCenter = sceneryBox.getCenter(new THREE.Vector3());

  flatRoadYCandidates.sort((a, b) => a - b);
  const roadBaseY =
    flatRoadYCandidates.length > 0
      ? flatRoadYCandidates[Math.floor(flatRoadYCandidates.length * 0.25)]
      : 0.027;

  const targetWidth = SEATTLE_CIRCUIT_BOUNDS.maxX - SEATTLE_CIRCUIT_BOUNDS.minX;
  const targetDepth = SEATTLE_CIRCUIT_BOUNDS.maxZ - SEATTLE_CIRCUIT_BOUNDS.minZ;
  const circuitScale = Math.min(
    targetWidth / Math.max(rawSize.x, 1),
    targetDepth / Math.max(rawSize.z, 1),
  );

  const root = new THREE.Group();
  root.name = 'seattle-circuit-root';
  rawScene.scale.setScalar(circuitScale);
  rawScene.position.set(
    SEATTLE_CIRCUIT_BOUNDS.centerX - rawCenter.x * circuitScale,
    0.21 - roadBaseY * circuitScale,
    SEATTLE_CIRCUIT_BOUNDS.centerZ - rawCenter.z * circuitScale,
  );
  root.add(rawScene);
  root.updateMatrixWorld(true);

  // 3. Build Fast Spatial Hash Grid Colliders for Road & Building Triangles
  const roadTriData: number[] = [];
  const wallTriData: number[] = [];
  const roadGrid = new Map<number, number[]>();
  const wallGrid = new Map<number, number[]>();

  const cellHash = (cx: number, cz: number): number =>
    ((cx + 4096) << 13) | ((cz + 4096) & 0x1fff);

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

  for (let mIdx = 0; mIdx < sceneryMeshes.length; mIdx++) {
    if (mIdx > 0 && mIdx % 10 === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
    const mesh = sceneryMeshes[mIdx];
    const geo = mesh.geometry;
    const pos = geo.attributes.position;
    if (!pos) continue;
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

      const maxY = Math.max(_triA.y, _triB.y, _triC.y);
      if (maxY < -0.5) continue;

      if (_triN.y >= 0.65) {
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
      } else if (Math.abs(_triN.y) < 0.65 && maxY >= 0.32) {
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
      }
    }
  }

  const roadTris = new Float32Array(roadTriData);
  const wallTris = new Float32Array(wallTriData);
  const roadCount = roadTris.length / TRI_STRIDE;
  const wallCount = wallTris.length / TRI_STRIDE;
  const wallStamps = new Uint32Array(wallCount);
  const rayRoadStamps = new Uint32Array(roadCount);
  let stampSeq = 1;

  const nextStamp = (arr: Uint32Array): number => {
    stampSeq += 1;
    if (stampSeq >= 0xfffffffe) {
      arr.fill(0);
      stampSeq = 1;
    }
    return stampSeq;
  };

  const isInsideCircuit = (x: number, z: number, margin = 0): boolean =>
    x >= SEATTLE_CIRCUIT_BOUNDS.minX - margin &&
    x <= SEATTLE_CIRCUIT_BOUNDS.maxX + margin &&
    z >= SEATTLE_CIRCUIT_BOUNDS.minZ - margin &&
    z <= SEATTLE_CIRCUIT_BOUNDS.maxZ + margin;

  const sampleGroundHeight = (
    x: number,
    z: number,
    referenceY = 100,
  ): GroundSample => {
    if (!isInsideCircuit(x, z, 18)) {
      return {
        hit: false,
        y: terrainHeightAt(x, z),
        normalY: 1,
        surface: 'terrain',
      };
    }

    const cx = Math.floor(x / CELL_SIZE);
    const cz = Math.floor(z / CELL_SIZE);
    const bucket = roadGrid.get(cellHash(cx, cz));

    let bestY = -Infinity;
    let bestNy = 1;
    let fallbackLowY = Infinity;
    let fallbackNy = 1;

    if (bucket) {
      for (let i = 0; i < bucket.length; i++) {
        const o = bucket[i] * TRI_STRIDE;
        const ax = roadTris[o];
        const ay = roadTris[o + 1];
        const az = roadTris[o + 2];
        const bx = roadTris[o + 3];
        const by = roadTris[o + 4];
        const bz = roadTris[o + 5];
        const cxv = roadTris[o + 6];
        const cyv = roadTris[o + 7];
        const czv = roadTris[o + 8];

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
        const ny = roadTris[o + 10];
        if (hitY <= referenceY + 2.0 && hitY > bestY) {
          bestY = hitY;
          bestNy = ny;
        }
        if (hitY < fallbackLowY) {
          fallbackLowY = hitY;
          fallbackNy = ny;
        }
      }
    }

    if (bestY > -Infinity) {
      return { hit: true, y: bestY, normalY: bestNy, surface: 'circuit_road' };
    }
    if (fallbackLowY < Infinity) {
      return { hit: true, y: fallbackLowY, normalY: fallbackNy, surface: 'circuit_road' };
    }
    return { hit: false, y: 0.1, normalY: 1, surface: 'circuit_apron' };
  };

  const resolveSphereCollision = (
    position: THREE.Vector3,
    radius: number,
    height = 1.6,
    velocity?: THREE.Vector3,
  ): CollisionResolution => {
    const ground = sampleGroundHeight(position.x, position.z, position.y + 1.2);
    let collided = false;
    let hitCount = 0;
    let pushX = 0;
    let pushZ = 0;

    if (isInsideCircuit(position.x, position.z, radius + 4)) {
      const cx0 = Math.floor((position.x - radius) / CELL_SIZE);
      const cx1 = Math.floor((position.x + radius) / CELL_SIZE);
      const cz0 = Math.floor((position.z - radius) / CELL_SIZE);
      const cz1 = Math.floor((position.z + radius) / CELL_SIZE);

      const stamp = nextStamp(wallStamps);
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
            if (wallStamps[triIdx] === stamp) continue;
            wallStamps[triIdx] = stamp;

            const o = triIdx * TRI_STRIDE;
            if (wallTris[o + 13] < checkMinY || wallTris[o + 12] > checkMaxY) {
              continue;
            }

            closestPointOnTri(
              position.x,
              probeY,
              position.z,
              wallTris[o],
              wallTris[o + 1],
              wallTris[o + 2],
              wallTris[o + 3],
              wallTris[o + 4],
              wallTris[o + 5],
              wallTris[o + 6],
              wallTris[o + 7],
              wallTris[o + 8],
              _closestPt,
            );

            const dx = position.x - _closestPt.x;
            const dz = position.z - _closestPt.z;
            const dSqXZ = dx * dx + dz * dz;
            const dy = probeY - _closestPt.y;
            if (dSqXZ + dy * dy >= radiusSq) continue;

            const distXZ = Math.sqrt(dSqXZ);
            let nx: number;
            let nz: number;
            if (distXZ > 1e-4) {
              nx = dx / distXZ;
              nz = dz / distXZ;
            } else {
              nx = wallTris[o + 9];
              nz = wallTris[o + 11];
              const nLen = Math.hypot(nx, nz) || 1;
              nx /= nLen;
              nz /= nLen;
            }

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
    }

    return {
      collided,
      hitCount,
      groundY: ground.y,
      pushX,
      pushZ,
    };
  };

  const testRayGrid = (
    grid: Map<number, number[]>,
    tris: Float32Array,
    stamps: Uint32Array,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDistance: number,
    kind: 'road' | 'wall',
    best: { hit: CircuitRaycastHit | null },
  ) => {
    const stamp = nextStamp(stamps);
    const steps = Math.max(1, Math.ceil(maxDistance / (CELL_SIZE * 0.5)));
    const stepLen = maxDistance / steps;

    for (let s = 0; s <= steps; s++) {
      const distWalk = s * stepLen;
      const sx = origin.x + dir.x * distWalk;
      const sz = origin.z + dir.z * distWalk;
      const cx = Math.floor(sx / CELL_SIZE);
      const cz = Math.floor(sz / CELL_SIZE);

      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const bucket = grid.get(cellHash(cx + ox, cz + oz));
          if (!bucket) continue;

          for (let i = 0; i < bucket.length; i++) {
            const triIdx = bucket[i];
            if (stamps[triIdx] === stamp) continue;
            stamps[triIdx] = stamp;

            const o = triIdx * TRI_STRIDE;
            const ax = tris[o];
            const ay = tris[o + 1];
            const az = tris[o + 2];
            _rayE1.set(tris[o + 3] - ax, tris[o + 4] - ay, tris[o + 5] - az);
            _rayE2.set(tris[o + 6] - ax, tris[o + 7] - ay, tris[o + 8] - az);

            _rayH.crossVectors(dir, _rayE2);
            const a = _rayE1.dot(_rayH);
            if (Math.abs(a) < 1e-6) continue;

            const f = 1 / a;
            _rayS.set(origin.x - ax, origin.y - ay, origin.z - az);
            const u = f * _rayS.dot(_rayH);
            if (u < 0 || u > 1) continue;

            _rayQ.crossVectors(_rayS, _rayE1);
            const v = f * dir.dot(_rayQ);
            if (v < 0 || u + v > 1) continue;

            const t = f * _rayE2.dot(_rayQ);
            if (t > 1e-4 && t <= maxDistance) {
              if (!best.hit || t < best.hit.distance) {
                best.hit = {
                  distance: t,
                  point: new THREE.Vector3(
                    origin.x + dir.x * t,
                    origin.y + dir.y * t,
                    origin.z + dir.z * t,
                  ),
                  normal: new THREE.Vector3(
                    tris[o + 9],
                    tris[o + 10],
                    tris[o + 11],
                  ),
                  kind,
                };
              }
            }
          }
        }
      }
      if (best.hit && best.hit.distance < distWalk) break;
    }
  };

  const raycastCircuit = (
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance = 300,
  ): CircuitRaycastHit | null => {
    const dirLen = direction.length();
    if (dirLen < 1e-6) return null;
    const normDir = direction.clone().multiplyScalar(1 / dirLen);
    const best: { hit: CircuitRaycastHit | null } = { hit: null };
    testRayGrid(roadGrid, roadTris, rayRoadStamps, origin, normDir, maxDistance, 'road', best);
    testRayGrid(wallGrid, wallTris, wallStamps, origin, normDir, maxDistance, 'wall', best);
    return best.hit;
  };

  const collider: WorldCollisionSystem = {
    isReady: () => true,
    isInsideCircuit,
    getCircuitBounds: () => SEATTLE_CIRCUIT_BOUNDS,
    sampleGroundHeight,
    resolveSphereCollision,
    raycastCircuit,
    getStats: () => ({
      roadTriangles: roadCount,
      wallTriangles: wallCount,
      gridCells: roadGrid.size + wallGrid.size,
    }),
  };

  let lastDaylight = -1;
  let lastStorm = -1;

  return {
    root,
    collider,
    getMapTriangles: () => ({
      roadTris,
      wallTris,
      triStride: TRI_STRIDE,
    }),
    updateLighting: (daylight: number, storm: number) => {
      if (
        Math.abs(daylight - lastDaylight) < 0.005 &&
        Math.abs(storm - lastStorm) < 0.01
      ) {
        return;
      }
      lastDaylight = daylight;
      lastStorm = storm;
      // Modulate unlit GT3 textures smoothly across 24h Day/Night & Rain without losing baked shading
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
