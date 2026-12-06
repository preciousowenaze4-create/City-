import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type {
  CircuitRaycastHit,
  GroundSample,
  WorldCollisionSystem,
} from './seattleCircuit';
import {
  LONDON_SKYSCRAPER_SITES,
  LONDON_SKYSCRAPER_URL,
  SEATTLE_CIRCUIT_BOUNDS,
  terrainHeightAt,
} from './worldLayout';

export interface LondonSkyscrapersHandle {
  root: THREE.Group;
  collider: WorldCollisionSystem;
  dispose: () => void;
}

// Flat-packed triangle storage (9 vertex floats + 3 normal floats + minY + maxY) = 14 floats
const TRI_STRIDE = 14;
const CELL_SIZE = 10;

interface PlinthFootprint {
  cx: number;
  cz: number;
  cos: number;
  sin: number;
  stepHalfW: number;
  stepHalfD: number;
  plinthHalfW: number;
  plinthHalfD: number;
  coreHalfW: number;
  coreHalfD: number;
  maxY: number;
}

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
const _raycaster = new THREE.Raycaster();
const _normDir = new THREE.Vector3();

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

function collectMaterialTextures(
  mat: THREE.Material,
  disposables: Set<{ dispose: () => void }>,
  maxAnisotropy: number,
): void {
  disposables.add(mat);
  const std = mat as THREE.MeshStandardMaterial & {
    specularColorMap?: THREE.Texture | null;
    clearcoatMap?: THREE.Texture | null;
    clearcoatRoughnessMap?: THREE.Texture | null;
    clearcoatNormalMap?: THREE.Texture | null;
  };

  if ('envMapIntensity' in std && typeof std.envMapIntensity === 'number') {
    std.envMapIntensity = 0.52;
  }

  const textures = [
    std.map,
    std.normalMap,
    std.roughnessMap,
    std.metalnessMap,
    std.aoMap,
    std.emissiveMap,
    std.bumpMap,
    std.alphaMap,
    std.clearcoatMap,
    std.clearcoatRoughnessMap,
    std.clearcoatNormalMap,
    std.specularColorMap,
  ];
  for (let i = 0; i < textures.length; i++) {
    const tex = textures[i];
    if (tex) {
      tex.anisotropy = Math.min(maxAnisotropy, 4);
      tex.needsUpdate = true;
      disposables.add(tex);
    }
  }
}

export async function loadLondonSkyscrapers(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): Promise<LondonSkyscrapersHandle> {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(LONDON_SKYSCRAPER_URL);
  const rawScene = gltf.scene;
  rawScene.updateMatrixWorld(true);

  const disposableSet = new Set<{ dispose: () => void }>();

  // Prepare shared geometries, materials, and shadow flags once on the loaded model
  // Keep castShadow off on high-poly glass/facade meshes (142k tris per copy!) and use a 12-tri shadow core proxy instead
  rawScene.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    disposableSet.add(mesh.geometry);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (let i = 0; i < mats.length; i++) {
      if (mats[i]) {
        collectMaterialTextures(mats[i], disposableSet, maxAnisotropy);
      }
    }
  });

  // Normalize scale and ground pivot (min.y = 0, centered XZ) cleanly inside a 65m x 65m city block
  const rawBox = new THREE.Box3().setFromObject(rawScene);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const targetHeight = 96;
  const scaleByHeight = targetHeight / Math.max(rawSize.y, 1);
  const maxRawXZ = Math.max(rawSize.x, rawSize.z);
  const scaleByFootprint = maxRawXZ > 0 ? 48 / maxRawXZ : scaleByHeight;
  const uniformScale = Math.min(scaleByHeight, scaleByFootprint);

  const templateWrapper = new THREE.Group();
  templateWrapper.name = 'london-skyscraper-template';
  rawScene.scale.multiplyScalar(uniformScale);
  templateWrapper.add(rawScene);
  templateWrapper.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(templateWrapper);
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  const scaledSize = scaledBox.getSize(new THREE.Vector3());
  rawScene.position.set(
    rawScene.position.x - scaledCenter.x,
    rawScene.position.y - scaledBox.min.y,
    rawScene.position.z - scaledCenter.z,
  );
  templateWrapper.updateMatrixWorld(true);

  // Architectural granite plinth + stepped concrete skirt materials shared across all 3 copies
  const plinthGraniteMat = new THREE.MeshStandardMaterial({
    color: 0x3f4752,
    roughness: 0.72,
    metalness: 0.14,
    envMapIntensity: 0.25,
  });
  const stepSlateMat = new THREE.MeshStandardMaterial({
    color: 0x646e7a,
    roughness: 0.84,
    metalness: 0.06,
    envMapIntensity: 0.18,
  });
  const bollardMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.4,
    metalness: 0.72,
    envMapIntensity: 0.35,
  });

  const plinthW = Math.min(52, scaledSize.x + 4.2);
  const plinthD = Math.min(52, scaledSize.z + 4.2);
  const stepW = Math.min(57, plinthW + 4.4);
  const stepD = Math.min(57, plinthD + 4.4);

  const plinthGeo = new THREE.BoxGeometry(plinthW, 0.28, plinthD);
  const stepGeo = new THREE.BoxGeometry(stepW, 0.14, stepD);
  const bollardGeo = new THREE.CylinderGeometry(0.16, 0.19, 0.95, 8);
  const shadowCoreGeo = new THREE.BoxGeometry(
    Math.max(8, scaledSize.x * 0.56),
    Math.max(20, scaledSize.y * 0.88),
    Math.max(8, scaledSize.z * 0.56),
  );
  const shadowCoreMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });

  disposableSet.add(plinthGraniteMat);
  disposableSet.add(stepSlateMat);
  disposableSet.add(bollardMetalMat);
  disposableSet.add(plinthGeo);
  disposableSet.add(stepGeo);
  disposableSet.add(bollardGeo);
  disposableSet.add(shadowCoreGeo);
  disposableSet.add(shadowCoreMat);

  const root = new THREE.Group();
  root.name = 'london-skyscrapers-root';

  const siteCollidableObjects: THREE.Object3D[] = [];
  const footprints: PlinthFootprint[] = [];
  const towerHeight = scaledSize.y;

  // Duplicate and place the London Skyscraper across 3 distinct city zones with varied orientations
  LONDON_SKYSCRAPER_SITES.forEach((site, idx) => {
    const siteGroup = new THREE.Group();
    siteGroup.name = site.id;
    siteGroup.position.set(site.cx, 0.34, site.cz);
    siteGroup.rotation.y = site.rotY;

    // Stepped plaza border sitting flush on the 0.34m block curb
    const stepMesh = new THREE.Mesh(stepGeo, stepSlateMat);
    stepMesh.position.y = 0.07;
    stepMesh.receiveShadow = !isSoftwareGl;
    siteGroup.add(stepMesh);

    // Granite plinth base hugging the tower skirt cleanly (y = 0.34 .. 0.62)
    const plinthMesh = new THREE.Mesh(plinthGeo, plinthGraniteMat);
    plinthMesh.position.y = 0.14;
    plinthMesh.castShadow = !isSoftwareGl;
    plinthMesh.receiveShadow = !isSoftwareGl;
    siteGroup.add(plinthMesh);

    // Corner plaza bollards around the outer step perimeter
    const bx = stepW * 0.5 - 1.1;
    const bz = stepD * 0.5 - 1.1;
    const cornerOffsets: Array<[number, number]> = [
      [-bx, -bz],
      [bx, -bz],
      [-bx, bz],
      [bx, bz],
    ];
    for (let c = 0; c < cornerOffsets.length; c++) {
      const bollard = new THREE.Mesh(bollardGeo, bollardMetalMat);
      bollard.position.set(cornerOffsets[c][0], 0.475 + 0.14, cornerOffsets[c][1]);
      bollard.castShadow = !isSoftwareGl;
      siteGroup.add(bollard);
    }

    // Share geometries & materials on cloned copies (first instance moves template, others clone)
    const towerCopy = idx === 0 ? templateWrapper : templateWrapper.clone(true);
    // Seat 4cm into the granite plinth top (0.28 - 0.04 = 0.24) for zero floating seam at any angle
    towerCopy.position.set(0, 0.24, 0);
    siteGroup.add(towerCopy);

    // Lightweight 12-triangle hidden inner shadow-caster core so skyscraper casts crisp shadows with zero GPU lag
    if (!isSoftwareGl) {
      const shadowCore = new THREE.Mesh(shadowCoreGeo, shadowCoreMat);
      shadowCore.position.set(0, scaledSize.y * 0.44 + 0.24, 0);
      shadowCore.castShadow = true;
      shadowCore.receiveShadow = false;
      siteGroup.add(shadowCore);
    }

    root.add(siteGroup);
    siteGroup.updateMatrixWorld(true);
    siteCollidableObjects.push(towerCopy, plinthMesh, stepMesh);

    footprints.push({
      cx: site.cx,
      cz: site.cz,
      cos: Math.cos(site.rotY),
      sin: Math.sin(site.rotY),
      stepHalfW: stepW * 0.5,
      stepHalfD: stepD * 0.5,
      plinthHalfW: plinthW * 0.5,
      plinthHalfD: plinthD * 0.5,
      // Solid inner core prism well inside the curved glass perimeter to guarantee zero tunneling
      coreHalfW: scaledSize.x * 0.34,
      coreHalfD: scaledSize.z * 0.34,
      maxY: 0.58 + towerHeight,
    });
  });

  // Build spatial hash grid of lower/ground-level wall triangles across all 3 skyscraper copies
  const wallTriData: number[] = [];
  const wallGrid = new Map<number, number[]>();

  const cellHash = (cx: number, cz: number): number =>
    ((cx + 4096) << 13) | ((cz + 4096) & 0x1fff);

  const registerCells = (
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
        let bucket = wallGrid.get(key);
        if (!bucket) {
          bucket = [];
          wallGrid.set(key, bucket);
        }
        bucket.push(triIndex);
      }
    }
  };

  const _meshBox = new THREE.Box3();
  const meshesToIndex: THREE.Mesh[] = [];
  for (let oIdx = 0; oIdx < siteCollidableObjects.length; oIdx++) {
    siteCollidableObjects[oIdx].traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      _meshBox.setFromObject(mesh);
      if (_meshBox.isEmpty() || _meshBox.max.y < 0.35 || _meshBox.min.y > 26) {
        return;
      }
      meshesToIndex.push(mesh);
    });
  }

  for (let mIdx = 0; mIdx < meshesToIndex.length; mIdx++) {
    if (mIdx > 0 && mIdx % 6 === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
    const mesh = meshesToIndex[mIdx];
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

        const minY = Math.min(_triA.y, _triB.y, _triC.y);
        const maxY = Math.max(_triA.y, _triB.y, _triC.y);
        // Index ground-level & lower-story walls (0.34m..26m) for fast exact horizontal collisions
        if (maxY < 0.35 || minY > 26) continue;

        _triAB.subVectors(_triB, _triA);
        _triAC.subVectors(_triC, _triA);
        _triN.crossVectors(_triAB, _triAC);
        const lenSq = _triN.lengthSq();
        if (lenSq < 1e-6) continue;
        _triN.multiplyScalar(1 / Math.sqrt(lenSq));

        if (Math.abs(_triN.y) < 0.72) {
          const triIndex = wallTriData.length / TRI_STRIDE;
          wallTriData.push(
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
            minY,
            maxY,
          );
          registerCells(
            triIndex,
            Math.min(_triA.x, _triB.x, _triC.x),
            Math.min(_triA.z, _triB.z, _triC.z),
            Math.max(_triA.x, _triB.x, _triC.x),
            Math.max(_triA.z, _triB.z, _triC.z),
          );
      }
    }
  }

  const wallTris = new Float32Array(wallTriData);
  const wallCount = wallTris.length / TRI_STRIDE;
  const wallStamps = new Uint32Array(wallCount);
  let stampSeq = 1;

  const nextStamp = (): number => {
    stampSeq += 1;
    if (stampSeq >= 0xfffffffe) {
      wallStamps.fill(0);
      stampSeq = 1;
    }
    return stampSeq;
  };

  const sampleGroundHeight = (x: number, z: number): GroundSample => {
    for (let i = 0; i < footprints.length; i++) {
      const fp = footprints[i];
      if (Math.abs(x - fp.cx) > 33 || Math.abs(z - fp.cz) > 33) continue;

      const dx = x - fp.cx;
      const dz = z - fp.cz;
      // Rotate world delta into site local frame (rotationY = site.rotY)
      const lx = dx * fp.cos - dz * fp.sin;
      const lz = dx * fp.sin + dz * fp.cos;

      if (Math.abs(lx) <= fp.plinthHalfW && Math.abs(lz) <= fp.plinthHalfD) {
        return { hit: true, y: 0.62, normalY: 1, surface: 'circuit_apron' };
      }
      if (Math.abs(lx) <= fp.stepHalfW && Math.abs(lz) <= fp.stepHalfD) {
        return { hit: true, y: 0.48, normalY: 1, surface: 'circuit_apron' };
      }
      return { hit: true, y: 0.352, normalY: 1, surface: 'circuit_apron' };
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
  ): {
    collided: boolean;
    hitCount: number;
    groundY: number;
    pushX: number;
    pushZ: number;
  } => {
    const ground = sampleGroundHeight(position.x, position.z);
    let collided = false;
    let hitCount = 0;
    let pushX = 0;
    let pushZ = 0;

    // Quick proximity reject when not near any of the 3 skyscraper plazas
    let nearAnySite = false;
    const maxCheckDist = 42 + radius;
    for (let i = 0; i < footprints.length; i++) {
      const fp = footprints[i];
      if (
        Math.abs(position.x - fp.cx) <= maxCheckDist &&
        Math.abs(position.z - fp.cz) <= maxCheckDist
      ) {
        nearAnySite = true;
        break;
      }
    }

    if (!nearAnySite) {
      return {
        collided: false,
        hitCount: 0,
        groundY: ground.y,
        pushX: 0,
        pushZ: 0,
      };
    }

    // 1. Exact lower-story triangle & granite plinth wall collision
    const cx0 = Math.floor((position.x - radius) / CELL_SIZE);
    const cx1 = Math.floor((position.x + radius) / CELL_SIZE);
    const cz0 = Math.floor((position.z - radius) / CELL_SIZE);
    const cz1 = Math.floor((position.z + radius) / CELL_SIZE);

    const stamp = nextStamp();
    const checkMinY = position.y + 0.25;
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

    // 2. Solid interior OBB core guard across full skyscraper height (prevents tunneling inside hollow glass facade)
    for (let i = 0; i < footprints.length; i++) {
      const fp = footprints[i];
      if (position.y > fp.maxY || position.y + height < 0.34) continue;

      const dx = position.x - fp.cx;
      const dz = position.z - fp.cz;
      const lx = dx * fp.cos - dz * fp.sin;
      const lz = dx * fp.sin + dz * fp.cos;

      const clampedX = THREE.MathUtils.clamp(lx, -fp.coreHalfW, fp.coreHalfW);
      const clampedZ = THREE.MathUtils.clamp(lz, -fp.coreHalfD, fp.coreHalfD);
      const sepX = lx - clampedX;
      const sepZ = lz - clampedZ;
      const distSq = sepX * sepX + sepZ * sepZ;

      if (distSq < radiusSq) {
        let localPushX = 0;
        let localPushZ = 0;
        let localNx = 0;
        let localNz = 0;

        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          localNx = sepX / dist;
          localNz = sepZ / dist;
          const pen = radius - dist;
          localPushX = localNx * pen;
          localPushZ = localNz * pen;
        } else {
          // Deep inside OBB: push out toward nearest face
          const penX = fp.coreHalfW - Math.abs(lx) + radius;
          const penZ = fp.coreHalfD - Math.abs(lz) + radius;
          if (penX < penZ) {
            localNx = lx >= 0 ? 1 : -1;
            localPushX = localNx * penX;
          } else {
            localNz = lz >= 0 ? 1 : -1;
            localPushZ = localNz * penZ;
          }
        }

        // Rotate local push & normal back to world XZ
        const worldPushX = localPushX * fp.cos + localPushZ * fp.sin;
        const worldPushZ = -localPushX * fp.sin + localPushZ * fp.cos;
        const worldNx = localNx * fp.cos + localNz * fp.sin;
        const worldNz = -localNx * fp.sin + localNz * fp.cos;

        position.x += worldPushX;
        position.z += worldPushZ;
        pushX += worldPushX;
        pushZ += worldPushZ;
        collided = true;
        hitCount += 1;

        if (velocity) {
          const vn = velocity.x * worldNx + velocity.z * worldNz;
          if (vn < 0) {
            velocity.x -= vn * worldNx;
            velocity.z -= vn * worldNz;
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
    const dirLen = direction.length();
    if (dirLen < 1e-6) return null;
    _normDir.copy(direction).multiplyScalar(1 / dirLen);

    const best: { hit: CircuitRaycastHit | null } = { hit: null };
    const stamp = nextStamp();
    const steps = Math.max(1, Math.ceil(maxDistance / (CELL_SIZE * 0.5)));
    const stepLen = maxDistance / steps;

    for (let s = 0; s <= steps; s++) {
      const distWalk = s * stepLen;
      const sx = origin.x + _normDir.x * distWalk;
      const sz = origin.z + _normDir.z * distWalk;
      const cx = Math.floor(sx / CELL_SIZE);
      const cz = Math.floor(sz / CELL_SIZE);

      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const bucket = wallGrid.get(cellHash(cx + ox, cz + oz));
          if (!bucket) continue;

          for (let i = 0; i < bucket.length; i++) {
            const triIdx = bucket[i];
            if (wallStamps[triIdx] === stamp) continue;
            wallStamps[triIdx] = stamp;

            const o = triIdx * TRI_STRIDE;
            const ax = wallTris[o];
            const ay = wallTris[o + 1];
            const az = wallTris[o + 2];
            _rayE1.set(wallTris[o + 3] - ax, wallTris[o + 4] - ay, wallTris[o + 5] - az);
            _rayE2.set(wallTris[o + 6] - ax, wallTris[o + 7] - ay, wallTris[o + 8] - az);

            _rayH.crossVectors(_normDir, _rayE2);
            const a = _rayE1.dot(_rayH);
            if (Math.abs(a) < 1e-6) continue;

            const f = 1 / a;
            _rayS.set(origin.x - ax, origin.y - ay, origin.z - az);
            const u = f * _rayS.dot(_rayH);
            if (u < 0 || u > 1) continue;

            _rayQ.crossVectors(_rayS, _rayE1);
            const v = f * _normDir.dot(_rayQ);
            if (v < 0 || u + v > 1) continue;

            const t = f * _rayE2.dot(_rayQ);
            if (t > 1e-4 && t <= maxDistance) {
              if (!best.hit || t < best.hit.distance) {
                best.hit = {
                  distance: t,
                  point: new THREE.Vector3(
                    origin.x + _normDir.x * t,
                    origin.y + _normDir.y * t,
                    origin.z + _normDir.z * t,
                  ),
                  normal: new THREE.Vector3(
                    wallTris[o + 9],
                    wallTris[o + 10],
                    wallTris[o + 11],
                  ),
                  kind: 'wall',
                };
              }
            }
          }
        }
      }
      if (best.hit && best.hit.distance < distWalk) break;
    }

    // If upper tower story is targeted above 26m, fall back to full mesh raycast
    if (!best.hit && origin.y + _normDir.y * maxDistance > 24) {
      _raycaster.set(origin, _normDir);
      _raycaster.near = 0.05;
      _raycaster.far = maxDistance;
      const hits = _raycaster.intersectObjects(siteCollidableObjects, true);
      if (hits.length > 0) {
        const hit = hits[0];
        best.hit = {
          distance: hit.distance,
          point: hit.point.clone(),
          normal: hit.face ? hit.face.normal.clone() : new THREE.Vector3(0, 1, 0),
          kind: 'wall',
        };
      }
    }

    return best.hit;
  };

  const collider: WorldCollisionSystem = {
    isReady: () => true,
    isInsideCircuit: () => false,
    getCircuitBounds: () => SEATTLE_CIRCUIT_BOUNDS,
    sampleGroundHeight,
    resolveSphereCollision,
    raycastCircuit,
    getStats: () => ({
      roadTriangles: 0,
      wallTriangles: wallCount,
      gridCells: wallGrid.size,
    }),
  };

  return {
    root,
    collider,
    dispose: () => {
      disposableSet.forEach((d) => d.dispose());
    },
  };
}
