import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { CityId } from '../all_world/mountAllWorld';
import { clamp } from './openWorldGeo';
import type { DynamicObstacleProvider, OpenWorldStateHandle } from './openWorldState';
import { SAVED_GARAGE_CONFIG } from './worldLayout';

export interface StreetVehicleModelDef {
  id: string;
  label: string;
  url: string;
  targetLengthM: number;
  yawOffsetRad: number;
  radiusM: number;
}

export const STREET_ONLY_VEHICLE_MODELS: readonly StreetVehicleModelDef[] = [
  {
    id: 'corsa_vela_1992',
    label: 'Corsa Vela (1992)',
    url: '/miami/models/car-concept.glb',
    targetLengthM: 4.55,
    yawOffsetRad: 0,
    radiusM: 1.05,
  },
  {
    id: 'ocean_drive_convertible_1957',
    label: 'Coastal Convertible (1957)',
    url: '/ocean-drive/models/convertible.glb',
    targetLengthM: 4.95,
    yawOffsetRad: 0,
    radiusM: 1.08,
  },
];

interface ParkedCarInstance {
  def: StreetVehicleModelDef;
  pivot: THREE.Group;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  yawVel: number;
  rockPitch: number;
  rockPitchVel: number;
  rockRoll: number;
  rockRollVel: number;
  basePitch: number;
  baseRoll: number;
}

export interface StreetParkedCarsHandle {
  root: THREE.Group;
  update: (dt: number) => void;
  applyImpactImpulse: (hitX: number, hitZ: number, impX: number, impZ: number) => boolean;
  dispose: () => void;
}

const TEX_SLOTS = [
  'map',
  'emissiveMap',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'bumpMap',
  'alphaMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
] as const;

const HEAVY_MOBILE_SLOTS = [
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'bumpMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
] as const;

function downscaleTextureInPlace(tex: THREE.Texture, maxDim: number): void {
  const img = tex.image as { width?: number; height?: number; close?: () => void } | undefined;
  if (!img || !img.width || !img.height) return;
  const maxSide = Math.max(img.width, img.height);
  if (maxSide <= maxDim || typeof document === 'undefined') return;
  const scale = maxDim / maxSide;
  const w = Math.max(4, Math.round(img.width * scale));
  const h = Math.max(4, Math.round(img.height * scale));
  try {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);
    if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
      img.close();
    }
    tex.image = canvas;
    tex.needsUpdate = true;
  } catch {
    // Keep original texture if canvas copy fails
  }
}

function optimizeTemplateScene(
  scene: THREE.Object3D,
  isLowMem: boolean,
  maxAnisotropy: number,
  ownedTextures: Set<THREE.Texture>,
  ownedGeos: Set<THREE.BufferGeometry>,
  ownedMats: Set<THREE.Material>,
): void {
  const toRemove: THREE.Object3D[] = [];
  scene.traverse((obj) => {
    if (/_L1\b|lod1|lod_1/i.test(obj.name || '')) {
      toRemove.push(obj);
    }
  });
  for (const r of toRemove) {
    r.parent?.remove(r);
  }

  const maxTexDim = isLowMem ? 256 : 512;
  const seenTex = new Set<THREE.Texture>();
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = !isLowMem;
    mesh.frustumCulled = true;
    if (mesh.geometry) ownedGeos.add(mesh.geometry);
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of mats) {
      if (!mat) continue;
      ownedMats.add(mat);
      const rec = mat as unknown as Record<string, unknown>;
      if (isLowMem) {
        for (const slot of HEAVY_MOBILE_SLOTS) {
          const t = rec[slot];
          if (t && t instanceof THREE.Texture) {
            try {
              t.dispose();
            } catch {
              // Ignore
            }
            rec[slot] = null;
          }
        }
      }
      for (const slot of TEX_SLOTS) {
        const t = rec[slot];
        if (t && t instanceof THREE.Texture) {
          ownedTextures.add(t);
          if (!seenTex.has(t)) {
            seenTex.add(t);
            downscaleTextureInPlace(t, maxTexDim);
            t.anisotropy = isLowMem ? 1 : Math.min(4, maxAnisotropy);
            t.generateMipmaps = true;
          }
        }
      }
      mat.needsUpdate = true;
    }
  });
}

function isInsideGaragePad(cityId: CityId, x: number, z: number, pad = 16): boolean {
  if (cityId !== 'garage' && cityId !== 'nyc') return false;
  const b = SAVED_GARAGE_CONFIG.clearBounds;
  return x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad;
}

interface CandidateSpot {
  x: number;
  z: number;
  yaw: number;
  distSq: number;
}

function pickRoadsideSpots(
  worldState: OpenWorldStateHandle,
  cityId: CityId,
  count: number,
  spawn: { x: number; z: number; yaw: number },
): Array<{ x: number; z: number; yaw: number }> {
  const chosen: Array<{ x: number; z: number; yaw: number }> = [];

  const canPlace = (x: number, z: number): boolean => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (isInsideGaragePad(cityId, x, z, 14)) return false;
    const dSpawn = Math.hypot(x - spawn.x, z - spawn.z);
    if (dSpawn < 11) return false;
    for (const prev of chosen) {
      if (Math.hypot(x - prev.x, z - prev.z) < 12) return false;
    }
    const surf = worldState.surfaceAt(x, z, 1);
    if (surf === 'water') return false;
    const [rx, rz] = worldState.resolveCircle(x, z, 1.85);
    if (Math.hypot(rx - x, rz - z) > 0.35) return false;
    const h = worldState.groundAt(x, z, 1);
    if (!Number.isFinite(h) || h < -0.35 || h > 1.8) return false;
    return true;
  };

  if (cityId === 'ocean-drive') {
    // West parking strip along Ocean Drive (x ≈ -22.6) & right lane edge
    const presets = [
      { x: -22.5, z: 4, yaw: 0 },
      { x: -22.5, z: -18, yaw: 0 },
      { x: -22.5, z: -42, yaw: 0 },
      { x: -22.5, z: 42, yaw: 0 },
      { x: -22.5, z: 62, yaw: 0 },
      { x: -22.5, z: -66, yaw: 0 },
      { x: -22.5, z: 96, yaw: 0 },
      { x: -22.5, z: -96, yaw: 0 },
    ];
    for (const p of presets) {
      if (chosen.length >= count) break;
      if (canPlace(p.x, p.z)) chosen.push(p);
    }
  }

  // Sample real primary/secondary/residential roads near spawn from minimap snapshot
  const snap = worldState.getMapRenderData().allWorldMap;
  const candidates: CandidateSpot[] = [];
  if (snap && Array.isArray(snap.roads) && snap.roads.length > 0) {
    for (let r = 0; r < snap.roads.length; r++) {
      const pts = snap.roads[r];
      if (!pts || pts.length < 2) continue;
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i][0];
        const az = pts[i][1];
        const bx = pts[i + 1][0];
        const bz = pts[i + 1][1];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 14) continue;
        const mx = (ax + bx) * 0.5;
        const mz = (az + bz) * 0.5;
        const dSq = (mx - spawn.x) * (mx - spawn.x) + (mz - spawn.z) * (mz - spawn.z);
        if (dSq < 18 * 18 || dSq > 220 * 220) continue;
        const tx = (bx - ax) / segLen;
        const tz = (bz - az) / segLen;
        // Curb-side offset perpendicular to road centerline
        const nx = -tz;
        const nz = tx;
        const yaw = Math.atan2(-tx, -tz);
        for (const side of [-1, 1]) {
          candidates.push({
            x: mx + nx * side * 3.2,
            z: mz + nz * side * 3.2,
            yaw: side > 0 ? yaw : yaw + Math.PI,
            distSq: dSq,
          });
        }
      }
    }
    candidates.sort((a, b) => a.distSq - b.distSq);
    for (const c of candidates) {
      if (chosen.length >= count) break;
      if (canPlace(c.x, c.z)) {
        chosen.push({ x: c.x, z: c.z, yaw: c.yaw });
      }
    }
  }

  // Fallback spots along the spawn street if road data was sparse
  if (chosen.length < count) {
    const fwdX = -Math.sin(spawn.yaw);
    const fwdZ = -Math.cos(spawn.yaw);
    const rightX = Math.cos(spawn.yaw);
    const rightZ = -Math.sin(spawn.yaw);
    for (let k = 1; k <= 12 && chosen.length < count; k++) {
      const side = k % 2 === 0 ? -1 : 1;
      const dist = 16 + k * 14;
      const cx = spawn.x + fwdX * dist + rightX * side * 3.4;
      const cz = spawn.z + fwdZ * dist + rightZ * side * 3.4;
      if (canPlace(cx, cz)) {
        chosen.push({ x: cx, z: cz, yaw: side > 0 ? spawn.yaw : spawn.yaw + Math.PI });
      }
    }
  }

  return chosen;
}

export async function mountStreetParkedCars(options: {
  worldState: OpenWorldStateHandle;
  cityId: CityId;
  isLowMem: boolean;
  maxAnisotropy: number;
}): Promise<StreetParkedCarsHandle> {
  const { worldState, cityId, isLowMem, maxAnisotropy } = options;
  const root = new THREE.Group();
  root.name = 'StreetParkedCarsRoot';

  const ownedTextures = new Set<THREE.Texture>();
  const ownedGeos = new Set<THREE.BufferGeometry>();
  const ownedMats = new Set<THREE.Material>();
  const instances: ParkedCarInstance[] = [];
  const obstacleCircles: Array<{ x: number; z: number; r: number }> = [];
  let disposed = false;

  const targetCount = isLowMem ? 4 : 8;
  const spawn = worldState.getSpawnPoint();
  const spots = pickRoadsideSpots(worldState, cityId, targetCount, spawn);

  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('/draco/');
  loader.setDRACOLoader(draco);
  loader.setMeshoptDecoder(MeshoptDecoder);

  const loadedTemplates: Array<{ def: StreetVehicleModelDef; gltf: GLTF; scale: number; minY: number; cx: number; cz: number; rotateExtraY: number }> = [];
  const baseUrl = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/');

  for (const def of STREET_ONLY_VEHICLE_MODELS) {
    if (disposed) break;
    const url = def.url.startsWith('/') ? `${baseUrl}${def.url.slice(1)}` : def.url;
    try {
      const gltf = await loader.loadAsync(url);
      if (disposed) {
        const tmpT = new Set<THREE.Texture>();
        const tmpG = new Set<THREE.BufferGeometry>();
        const tmpM = new Set<THREE.Material>();
        optimizeTemplateScene(gltf.scene, isLowMem, 1, tmpT, tmpG, tmpM);
        tmpG.forEach((g) => g.dispose());
        tmpM.forEach((m) => m.dispose());
        tmpT.forEach((t) => t.dispose());
        break;
      }
      optimizeTemplateScene(gltf.scene, isLowMem, maxAnisotropy, ownedTextures, ownedGeos, ownedMats);
      gltf.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const isAlongX = size.x > size.z * 1.18;
      const longest = Math.max(size.x, size.z, 0.5);
      const scale = def.targetLengthM / longest;
      loadedTemplates.push({
        def,
        gltf,
        scale,
        minY: box.min.y,
        cx: center.x,
        cz: center.z,
        rotateExtraY: (isAlongX ? Math.PI * 0.5 : 0) + def.yawOffsetRad,
      });
    } catch (err) {
      console.warn(`[streetParkedCars] Could not load ${def.url}:`, err);
    }
  }
  draco.dispose();

  if (!disposed && loadedTemplates.length > 0 && spots.length > 0) {
    for (let i = 0; i < spots.length; i++) {
      const spot = spots[i];
      const tpl = loadedTemplates[i % loadedTemplates.length];
      const clone = SkeletonUtils.clone(tpl.gltf.scene);
      const inner = new THREE.Group();
      clone.scale.setScalar(tpl.scale);
      clone.position.set(-tpl.cx * tpl.scale, -tpl.minY * tpl.scale, -tpl.cz * tpl.scale);
      inner.add(clone);
      inner.rotation.y = tpl.rotateExtraY;

      const pivot = new THREE.Group();
      pivot.name = `ParkedCar_${tpl.def.id}_${i}`;
      pivot.add(inner);
      pivot.rotation.order = 'YXZ';

      const fwdX = -Math.sin(spot.yaw);
      const fwdZ = -Math.cos(spot.yaw);
      const rightX = Math.cos(spot.yaw);
      const rightZ = -Math.sin(spot.yaw);
      const hC = worldState.groundAt(spot.x, spot.z, 1);
      const hF = worldState.groundAt(spot.x + fwdX * 1.4, spot.z + fwdZ * 1.4, hC);
      const hR = worldState.groundAt(spot.x - fwdX * 1.4, spot.z - fwdZ * 1.4, hC);
      const hLeft = worldState.groundAt(spot.x - rightX * 0.8, spot.z - rightZ * 0.8, hC);
      const hRight = worldState.groundAt(spot.x + rightX * 0.8, spot.z + rightZ * 0.8, hC);
      const basePitch = clamp(Math.atan2(hF - hR, 2.8), -0.3, 0.3);
      const baseRoll = clamp(-Math.atan2(hLeft - hRight, 1.6), -0.3, 0.3);
      const gy = Math.max(hC, (hF + hR + hLeft + hRight) * 0.25);

      pivot.position.set(spot.x, gy, spot.z);
      pivot.rotation.set(basePitch, spot.yaw, baseRoll);
      root.add(pivot);

      instances.push({
        def: tpl.def,
        pivot,
        x: spot.x,
        y: gy,
        z: spot.z,
        yaw: spot.yaw,
        vx: 0,
        vz: 0,
        yawVel: 0,
        rockPitch: 0,
        rockPitchVel: 0,
        rockRoll: 0,
        rockRollVel: 0,
        basePitch,
        baseRoll,
      });
      // Two obstacle circles per parked car (front & rear half)
      obstacleCircles.push({ x: spot.x, z: spot.z, r: tpl.def.radiusM });
      obstacleCircles.push({ x: spot.x, z: spot.z, r: tpl.def.radiusM });
    }
  }

  const syncObstacleCircles = () => {
    for (let i = 0; i < instances.length; i++) {
      const car = instances[i];
      const fx = -Math.sin(car.yaw) * 1.25;
      const fz = -Math.cos(car.yaw) * 1.25;
      const c0 = obstacleCircles[i * 2];
      const c1 = obstacleCircles[i * 2 + 1];
      if (c0) {
        c0.x = car.x + fx;
        c0.z = car.z + fz;
      }
      if (c1) {
        c1.x = car.x - fx;
        c1.z = car.z - fz;
      }
    }
  };
  syncObstacleCircles();

  const obstacleProvider: DynamicObstacleProvider = {
    circles: () => obstacleCircles,
  };
  if (!disposed && instances.length > 0) {
    worldState.addObstacle(obstacleProvider);
  }

  const applyImpactImpulse = (hitX: number, hitZ: number, impX: number, impZ: number): boolean => {
    if (disposed || instances.length === 0) return false;
    let bestIdx = -1;
    let bestD = 3.2;
    for (let i = 0; i < instances.length; i++) {
      const d = Math.hypot(instances[i].x - hitX, instances[i].z - hitZ);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) return false;
    const car = instances[bestIdx];
    const scale = 0.28;
    car.vx = clamp(car.vx + impX * scale, -14, 14);
    car.vz = clamp(car.vz + impZ * scale, -14, 14);
    const rx = hitX - car.x;
    const rz = hitZ - car.z;
    const torqueY = rx * impZ - rz * impX;
    car.yawVel = clamp(car.yawVel + torqueY * 0.045, -3.2, 3.2);
    const fwdX = -Math.sin(car.yaw);
    const fwdZ = -Math.cos(car.yaw);
    const rightX = Math.cos(car.yaw);
    const rightZ = -Math.sin(car.yaw);
    car.rockPitchVel += clamp((impX * fwdX + impZ * fwdZ) * 0.06, -1.8, 1.8);
    car.rockRollVel += clamp(-(impX * rightX + impZ * rightZ) * 0.08, -2.2, 2.2);
    return true;
  };

  const update = (dt: number) => {
    if (disposed || instances.length === 0) return;
    const safeDt = Math.min(Math.max(dt, 0.001), 0.04);
    let anyMoved = false;
    for (let i = 0; i < instances.length; i++) {
      const car = instances[i];
      const linSpd = Math.hypot(car.vx, car.vz);
      if (
        linSpd > 0.02 ||
        Math.abs(car.yawVel) > 0.01 ||
        Math.abs(car.rockPitch) > 0.001 ||
        Math.abs(car.rockPitchVel) > 0.001 ||
        Math.abs(car.rockRoll) > 0.001 ||
        Math.abs(car.rockRollVel) > 0.001
      ) {
        anyMoved = true;
        car.x += car.vx * safeDt;
        car.z += car.vz * safeDt;
        car.yaw += car.yawVel * safeDt;
        const drag = Math.exp(-5.5 * safeDt);
        car.vx *= drag;
        car.vz *= drag;
        car.yawVel *= Math.exp(-6.2 * safeDt);
        if (Math.hypot(car.vx, car.vz) < 0.02) {
          car.vx = 0;
          car.vz = 0;
        }
        if (Math.abs(car.yawVel) < 0.008) car.yawVel = 0;

        // Keep pushed parked cars outside solid buildings
        const [rx, rz] = worldState.resolveCircle(car.x, car.z, car.def.radiusM, obstacleProvider);
        car.x = rx;
        car.z = rz;
        car.y = worldState.groundAt(car.x, car.z, car.y);

        // Suspension rock spring-damper
        car.rockPitchVel += (-car.rockPitch * 42 - car.rockPitchVel * 7.5) * safeDt;
        car.rockPitch = clamp(car.rockPitch + car.rockPitchVel * safeDt, -0.22, 0.22);
        car.rockRollVel += (-car.rockRoll * 46 - car.rockRollVel * 7.8) * safeDt;
        car.rockRoll = clamp(car.rockRoll + car.rockRollVel * safeDt, -0.25, 0.25);

        car.pivot.position.set(car.x, car.y, car.z);
        car.pivot.rotation.set(car.basePitch + car.rockPitch, car.yaw, car.baseRoll + car.rockRoll);
      }
    }
    if (anyMoved) {
      syncObstacleCircles();
    }
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    worldState.removeObstacle(obstacleProvider);
    instances.length = 0;
    obstacleCircles.length = 0;
    root.clear();
    for (const g of ownedGeos) {
      try {
        g.dispose();
      } catch {
        // Ignore
      }
    }
    for (const m of ownedMats) {
      try {
        m.dispose();
      } catch {
        // Ignore
      }
    }
    for (const t of ownedTextures) {
      try {
        t.dispose();
      } catch {
        // Ignore
      }
    }
    ownedGeos.clear();
    ownedMats.clear();
    ownedTextures.clear();
  };

  return { root, update, applyImpactImpulse, dispose };
}
