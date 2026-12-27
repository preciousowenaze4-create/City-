import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { fetchGlbWithProgress } from './glbCache';
import {
  evaluateGasBayParking,
  findNearestGasStationSite,
  GAS_BAY_HALF_LENGTH_M,
  GAS_BAY_HALF_WIDTH_M,
  GAS_STATION_SITES,
  type GasStationSiteSpec,
} from './gasStationSites';

export interface GasBayMatch {
  stationId: GasStationSiteSpec['id'];
  stationName: string;
  bayIndex: number;
  bayX: number;
  bayZ: number;
  distM: number;
  nozzleConnected: boolean;
}

export interface GasStationFrameResult {
  nearestStationName: string;
  nearestStationDistM: number;
  nearBay: GasBayMatch | null;
  parkHint?: string | null;
}

export interface GasStationManagerHandle {
  root: THREE.Group;
  groundAt: (x: number, z: number) => number | null;
  resolveCircle: (x: number, z: number, r: number, carY?: number) => [number, number];
  warmAt: (x: number, z: number) => void;
  update: (
    dt: number,
    camX: number,
    camZ: number,
    carX: number,
    carZ: number,
    carSpeedKmh: number,
    carFuelPortWorld: THREE.Vector3 | null,
    carFuelPortNormal: THREE.Vector3 | null,
    isRefueling: boolean,
    carYaw?: number,
    resolveFuelPortToward?: (
      pumpWorld: THREE.Vector3,
      outPos: THREE.Vector3,
      outNormal: THREE.Vector3,
    ) => boolean,
  ) => GasStationFrameResult;
  dispose: () => void;
}

interface ColliderAabb {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

interface BayRuntime {
  index: number;
  zoneObj: THREE.Object3D;
  targetObj: THREE.Object3D | null;
  nozzleObj: THREE.Object3D | null;
  hoseObj: THREE.Object3D | null;
  zoneWorld: THREE.Vector3;
  targetWorld: THREE.Vector3;
  pumpAnchorWorld: THREE.Vector3;
  laneDirX: number;
  laneDirZ: number;
  bayOutlineMat: THREE.MeshBasicMaterial | null;
  fuelAction: THREE.AnimationAction | null;
  returnAction: THREE.AnimationAction | null;
  state: 'idle' | 'extending' | 'connected' | 'retracting';
  blend: number;
  hoseTipRestLocal: THREE.Vector3 | null;
  hoseBridgeMesh: THREE.Mesh | null;
  lastBridgeKey: string;
}

interface MountedStation {
  spec: GasStationSiteSpec;
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  bays: BayRuntime[];
  colliders: ColliderAabb[];
  parkLineMats: THREE.MeshStandardMaterial[];
  hoseMat: THREE.Material;
  forecourtY: number;
  disposed: boolean;
}

let sharedLoader: GLTFLoader | null = null;
let sharedDraco: DRACOLoader | null = null;

function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
    sharedLoader.setCrossOrigin('anonymous');
    const base = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/');
    sharedDraco = new DRACOLoader();
    sharedDraco.setDecoderPath(`${base}draco/`);
    sharedLoader.setDRACOLoader(sharedDraco);
    sharedLoader.setMeshoptDecoder(MeshoptDecoder);
  }
  return sharedLoader;
}

function downscaleStationTexture(tex: THREE.Texture, maxDim: number): void {
  const img = tex.image as { width?: number; height?: number } | undefined;
  if (!img || !img.width || !img.height) return;
  const maxSide = Math.max(img.width, img.height);
  if (maxSide <= maxDim || typeof document === 'undefined') return;
  const scale = maxDim / maxSide;
  const w = Math.max(16, Math.round(img.width * scale));
  const h = Math.max(16, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);
  tex.image = canvas;
  tex.needsUpdate = true;
}

function pushCircleOutAabb(
  cx: number,
  cz: number,
  r: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): [number, number] {
  const qx = Math.max(minX, Math.min(maxX, cx));
  const qz = Math.max(minZ, Math.min(maxZ, cz));
  const dx = cx - qx;
  const dz = cz - qz;
  const dSq = dx * dx + dz * dz;
  if (dSq >= r * r) return [cx, cz];
  if (dSq > 1e-6) {
    const d = Math.sqrt(dSq);
    return [qx + (dx / d) * r, qz + (dz / d) * r];
  }
  const penL = cx - minX;
  const penR = maxX - cx;
  const penT = cz - minZ;
  const penB = maxZ - cz;
  const m = Math.min(penL, penR, penT, penB);
  if (m === penL) return [minX - r, cz];
  if (m === penR) return [maxX + r, cz];
  if (m === penT) return [cx, minZ - r];
  return [cx, maxZ + r];
}

function extractBumperColliders(
  stationRoot: THREE.Object3D,
  bayCenters: readonly THREE.Vector3[],
  forecourtY: number,
): ColliderAabb[] {
  stationRoot.updateMatrixWorld(true);
  const cellSize = 1.4;
  const occupied = new Map<string, { gx: number; gz: number; minY: number; maxY: number }>();
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const vm = new THREE.Vector3();

  const recordPoint = (px: number, py: number, pz: number) => {
    const relY = py - forecourtY;
    if (relY < 0.36 || relY > 2.1) return;
    // Never place colliders over Red Parking Bays
    for (let i = 0; i < bayCenters.length; i++) {
      const b = bayCenters[i];
      if (Math.hypot(px - b.x, pz - b.z) < 2.65) return;
    }
    const gx = Math.floor(px / cellSize);
    const gz = Math.floor(pz / cellSize);
    const key = `${gx},${gz}`;
    const prev = occupied.get(key);
    if (!prev) {
      occupied.set(key, { gx, gz, minY: py, maxY: py + 0.8 });
    } else {
      if (py < prev.minY) prev.minY = py;
      if (py + 0.8 > prev.maxY) prev.maxY = py + 0.8;
    }
  };

  stationRoot.traverse((obj) => {
    if (/Hose_|NozzleHandle_|ParkLine_|ParkZone_|FuelTarget_/i.test(obj.name || '')) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos || pos.count < 3) return;
    const matWorld = mesh.matrixWorld;
    const index = mesh.geometry.index;
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    const step = triCount > 16000 ? 2 : 1;

    for (let t = 0; t < triCount; t += step) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      v0.fromBufferAttribute(pos, i0).applyMatrix4(matWorld);
      v1.fromBufferAttribute(pos, i1).applyMatrix4(matWorld);
      v2.fromBufferAttribute(pos, i2).applyMatrix4(matWorld);

      const triMinY = Math.min(v0.y, v1.y, v2.y);
      const triMaxY = Math.max(v0.y, v1.y, v2.y);
      if (triMaxY < forecourtY + 0.36 || triMinY > forecourtY + 2.15) continue;

      recordPoint(v0.x, v0.y, v0.z);
      recordPoint(v1.x, v1.y, v1.z);
      recordPoint(v2.x, v2.y, v2.z);
      vm.copy(v0).add(v1).add(v2).multiplyScalar(1 / 3);
      recordPoint(vm.x, vm.y, vm.z);
      // Sample midpoints of large spans (convenience shop walls / curbs)
      if (v0.distanceToSquared(v1) > 2.2) {
        vm.copy(v0).lerp(v1, 0.5);
        recordPoint(vm.x, vm.y, vm.z);
      }
      if (v1.distanceToSquared(v2) > 2.2) {
        vm.copy(v1).lerp(v2, 0.5);
        recordPoint(vm.x, vm.y, vm.z);
      }
      if (v2.distanceToSquared(v0) > 2.2) {
        vm.copy(v2).lerp(v0, 0.5);
        recordPoint(vm.x, vm.y, vm.z);
      }
    }
  });

  // Merge adjacent X cells on matching Z rows into slim tight AABBs
  const visited = new Set<string>();
  const boxes: ColliderAabb[] = [];
  for (const [key, cell] of occupied) {
    if (visited.has(key)) continue;
    visited.add(key);
    let minGx = cell.gx;
    let maxGx = cell.gx;
    let minY = cell.minY;
    let maxY = cell.maxY;
    while (true) {
      const nextKey = `${maxGx + 1},${cell.gz}`;
      const nextCell = occupied.get(nextKey);
      if (!nextCell || visited.has(nextKey)) break;
      visited.add(nextKey);
      maxGx += 1;
      if (nextCell.minY < minY) minY = nextCell.minY;
      if (nextCell.maxY > maxY) maxY = nextCell.maxY;
    }
    while (true) {
      const prevKey = `${minGx - 1},${cell.gz}`;
      const prevCell = occupied.get(prevKey);
      if (!prevCell || visited.has(prevKey)) break;
      visited.add(prevKey);
      minGx -= 1;
      if (prevCell.minY < minY) minY = prevCell.minY;
      if (prevCell.maxY > maxY) maxY = prevCell.maxY;
    }
    boxes.push({
      minX: minGx * cellSize + 0.14,
      maxX: (maxGx + 1) * cellSize - 0.14,
      minZ: cell.gz * cellSize + 0.14,
      maxZ: (cell.gz + 1) * cellSize - 0.14,
      minY: forecourtY - 0.2,
      maxY: Math.max(forecourtY + 2.4, maxY),
    });
  }
  return boxes;
}

function disposeObjectTree(obj: THREE.Object3D): void {
  const geoSet = new Set<THREE.BufferGeometry>();
  const matSet = new Set<THREE.Material>();
  const texSet = new Set<THREE.Texture>();
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && !geoSet.has(mesh.geometry)) {
      geoSet.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
    for (const m of mats) {
      if (matSet.has(m)) continue;
      matSet.add(m);
      const rec = m as unknown as Record<string, unknown>;
      for (const k of [
        'map',
        'normalMap',
        'roughnessMap',
        'metalnessMap',
        'emissiveMap',
        'aoMap',
        'alphaMap',
      ]) {
        const t = rec[k];
        if (t instanceof THREE.Texture && !texSet.has(t)) {
          texSet.add(t);
          t.dispose();
        }
      }
      m.dispose();
    }
  });
}

const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _tmpVecC = new THREE.Vector3();
const _tmpParentPos = new THREE.Vector3();
const _tmpLook = new THREE.Vector3();
const _tmpMat = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpParentQuat = new THREE.Quaternion();
const _tmpZero = new THREE.Vector3(0, 0, 0);
const _tmpUp = new THREE.Vector3(0, 1, 0);
const _tmpPts = [
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
];

export function createGasStationManager(options: {
  parent: THREE.Group;
  isMobile: boolean;
  isIOS: boolean;
  isSoftwareGl: boolean;
  isSmartTv?: boolean;
  maxAnisotropy: number;
}): GasStationManagerHandle {
  const { parent, isMobile, isIOS, isSoftwareGl, isSmartTv = false, maxAnisotropy } = options;
  const lowMem = isMobile || isIOS || isSoftwareGl || isSmartTv;
  const mountRadius = isSmartTv ? 0 : lowMem ? 380 : 580;
  const evictRadius = isSmartTv ? 0 : lowMem ? 720 : 1150;
  const maxMounted = isSmartTv ? 0 : lowMem ? 1 : 2;
  const maxTexDim = isSoftwareGl || isSmartTv ? 128 : lowMem ? 512 : 1024;

  const root = new THREE.Group();
  root.name = 'GasStationsRoot';
  parent.add(root);

  // Lightweight painted forecourt tarmac pads visible immediately even before GLB streams in
  const padGeo = new THREE.PlaneGeometry(1, 1);
  padGeo.rotateX(-Math.PI / 2);
  const padMats: THREE.Material[] = [];
  const signPostGeo = new THREE.CylinderGeometry(0.18, 0.22, 6.2, 8);
  const signHeadGeo = new THREE.BoxGeometry(2.8, 1.8, 0.28);
  const signPostMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0x450a0a,
    roughness: 0.4,
    metalness: 0.35,
  });
  for (const site of GAS_STATION_SITES) {
    const pm = new THREE.MeshStandardMaterial({
      color: site.groundColor,
      roughness: 0.9,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    padMats.push(pm);
    const pad = new THREE.Mesh(padGeo, pm);
    pad.scale.set(site.groundWidth, 1, site.groundDepth);
    pad.position.set(site.x, 0.025, site.z);
    pad.receiveShadow = !isSoftwareGl;
    root.add(pad);

    // Subtle tall highway beacon pole off-lane so players spot stations from far down the bridge
    const pole = new THREE.Mesh(signPostGeo, signPostMat);
    pole.position.set(site.x - site.groundWidth * 0.42, 3.1, site.z - site.groundDepth * 0.38);
    const head = new THREE.Mesh(signHeadGeo, signPostMat);
    head.position.set(pole.position.x, 6.1, pole.position.z);
    root.add(pole, head);
  }

  const mounted = new Map<GasStationSiteSpec['id'], MountedStation>();
  const inFlight = new Set<GasStationSiteSpec['id']>();
  let disposed = false;

  const parseStationGltf = async (spec: GasStationSiteSpec): Promise<GLTF> => {
    const loader = getLoader();
    try {
      const buf = await fetchGlbWithProgress(spec.localUrl, {
        expectedBytes: 3_000_000,
        allowOfflineSkip: true,
      });
      if (buf && buf.byteLength > 100) {
        return await loader.parseAsync(buf, spec.localUrl);
      }
    } catch {
      // Fallback to network / Supabase URL
    }
    try {
      return await loader.loadAsync(spec.localUrl);
    } catch {
      return await loader.loadAsync(spec.remoteUrl);
    }
  };

  const mountStation = async (spec: GasStationSiteSpec): Promise<void> => {
    if (disposed || mounted.has(spec.id) || inFlight.has(spec.id)) return;
    inFlight.add(spec.id);
    try {
      const gltf = await parseStationGltf(spec);
      if (disposed || mounted.has(spec.id)) {
        disposeObjectTree(gltf.scene);
        return;
      }

      const group = new THREE.Group();
      group.name = `GasStation_${spec.id}`;
      group.position.set(spec.x, 0.04, spec.z);
      group.rotation.y = spec.rotY;

      const stationScene = gltf.scene;
      // Align forecourt floor height (ParkZone_1.y) to world 0.04
      stationScene.updateMatrixWorld(true);
      const parkZone1 = stationScene.getObjectByName('ParkZone_1');
      let localFloorY = spec.forecourtLocalY;
      if (parkZone1) {
        parkZone1.getWorldPosition(_tmpVecA);
        localFloorY = _tmpVecA.y;
      }
      stationScene.position.y -= localFloorY;
      group.add(stationScene);
      group.updateMatrixWorld(true);

      const parkLineMats: THREE.MeshStandardMaterial[] = [];
      let hoseMat: THREE.Material = new THREE.MeshStandardMaterial({
        color: 0x16181c,
        roughness: 0.72,
        metalness: 0.08,
      });

      const aniso = isSoftwareGl ? 1 : Math.min(4, maxAnisotropy);
      stationScene.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = !lowMem && !/ParkZone|ParkLine|Hose/i.test(mesh.name || '');
        mesh.receiveShadow = !isSoftwareGl;

        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (!m) continue;
          const rec = m as unknown as Record<string, unknown>;
          for (const k of ['map', 'emissiveMap']) {
            const t = rec[k];
            if (t instanceof THREE.Texture) {
              t.colorSpace = THREE.SRGBColorSpace;
              t.anisotropy = aniso;
              downscaleStationTexture(t, maxTexDim);
            }
          }
          for (const k of ['normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) {
            const t = rec[k];
            if (t instanceof THREE.Texture) {
              t.anisotropy = Math.min(2, aniso);
              downscaleStationTexture(t, Math.min(512, maxTexDim));
            }
          }
          if (m.name === 'Hose_Black') {
            hoseMat = m;
          }
          if (m instanceof THREE.MeshStandardMaterial && /ParkLine/i.test(m.name || '')) {
            m.color.setHex(0xef4444);
            m.emissive.setHex(0xdc2626);
            m.emissiveIntensity = 0.55;
            m.roughness = 0.45;
            if (!parkLineMats.includes(m)) {
              parkLineMats.push(m);
            }
          }
        }
      });

      const mixer = new THREE.AnimationMixer(stationScene);
      const clipsByName = new Map<string, THREE.AnimationClip>();
      for (const clip of gltf.animations || []) {
        if (clip?.name) clipsByName.set(clip.name, clip);
      }

      const bays: BayRuntime[] = [];
      const bayCenters: THREE.Vector3[] = [];
      for (let i = 1; i <= spec.bayCount + 2; i++) {
        const zoneObj = stationScene.getObjectByName(`ParkZone_${i}`);
        if (!zoneObj) continue;
        const targetObj = stationScene.getObjectByName(`FuelTarget_${i}`) ?? null;
        const nozzleObj = stationScene.getObjectByName(`NozzleHandle_${i}`) ?? null;
        const hoseObj = stationScene.getObjectByName(`Hose_${i}`) ?? null;

        const zoneWorld = new THREE.Vector3();
        zoneObj.getWorldPosition(zoneWorld);
        bayCenters.push(zoneWorld.clone());

        const targetWorld = new THREE.Vector3();
        if (targetObj) {
          targetObj.getWorldPosition(targetWorld);
        } else {
          targetWorld.copy(zoneWorld).add(new THREE.Vector3(0, 1.0, 0));
        }

        const fuelClip = clipsByName.get(`Fuel_${i}`);
        const returnClip = clipsByName.get(`Return_${i}`);
        const fuelAction = fuelClip ? mixer.clipAction(fuelClip) : null;
        const returnAction = returnClip ? mixer.clipAction(returnClip) : null;
        if (fuelAction) {
          fuelAction.setLoop(THREE.LoopOnce, 1);
          fuelAction.clampWhenFinished = true;
        }
        if (returnAction) {
          returnAction.setLoop(THREE.LoopOnce, 1);
          returnAction.clampWhenFinished = true;
        }

        let hoseTipRestLocal: THREE.Vector3 | null = null;
        if (targetObj && hoseObj) {
          hoseTipRestLocal = targetWorld.clone();
        }

        const pumpAnchorWorld = new THREE.Vector3();
        if (nozzleObj) {
          nozzleObj.getWorldPosition(pumpAnchorWorld);
        } else {
          pumpAnchorWorld.copy(targetWorld);
        }

        // All 3 gas station islands run along local X axis (rotated by spec.rotY in world space)
        const laneDirX = Math.cos(spec.rotY);
        const laneDirZ = -Math.sin(spec.rotY);

        // Build crisp, slightly larger painted red parking bay outline box around each ParkZone_k
        const bayOutlineMat = new THREE.MeshBasicMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        const bayOutlineGroup = new THREE.Group();
        bayOutlineGroup.name = `BayOutline_${i}`;
        bayOutlineGroup.position.set(
          zoneWorld.x - spec.x,
          0.032,
          zoneWorld.z - spec.z,
        );
        const borderT = 0.16;
        const boxLen = GAS_BAY_HALF_LENGTH_M * 2;
        const boxWid = GAS_BAY_HALF_WIDTH_M * 2;
        const railGeoX = new THREE.PlaneGeometry(boxLen, borderT);
        railGeoX.rotateX(-Math.PI / 2);
        const railGeoZ = new THREE.PlaneGeometry(borderT, boxWid);
        railGeoZ.rotateX(-Math.PI / 2);
        const railN = new THREE.Mesh(railGeoX, bayOutlineMat);
        railN.position.set(0, 0, -GAS_BAY_HALF_WIDTH_M);
        const railS = new THREE.Mesh(railGeoX, bayOutlineMat);
        railS.position.set(0, 0, GAS_BAY_HALF_WIDTH_M);
        const railE = new THREE.Mesh(railGeoZ, bayOutlineMat);
        railE.position.set(GAS_BAY_HALF_LENGTH_M, 0, 0);
        const railW = new THREE.Mesh(railGeoZ, bayOutlineMat);
        railW.position.set(-GAS_BAY_HALF_LENGTH_M, 0, 0);
        bayOutlineGroup.add(railN, railS, railE, railW);
        // Apply inverse station rotY only if station rotated (rotY = 0 keeps local == world)
        group.add(bayOutlineGroup);

        bays.push({
          index: i,
          zoneObj,
          targetObj,
          nozzleObj,
          hoseObj,
          zoneWorld,
          targetWorld,
          pumpAnchorWorld,
          laneDirX,
          laneDirZ,
          bayOutlineMat,
          fuelAction,
          returnAction,
          state: 'idle',
          blend: 0,
          hoseTipRestLocal,
          hoseBridgeMesh: null,
          lastBridgeKey: '',
        });
      }

      root.add(group);
      const colliders = extractBumperColliders(group, bayCenters, 0.04);

      mounted.set(spec.id, {
        spec,
        group,
        mixer,
        bays,
        colliders,
        parkLineMats,
        hoseMat,
        forecourtY: 0.04,
        disposed: false,
      });
    } catch (err) {
      console.warn(`[GasStationManager] Failed to load station ${spec.id}:`, err);
    } finally {
      inFlight.delete(spec.id);
    }
  };

  const evictStation = (id: GasStationSiteSpec['id']): void => {
    const st = mounted.get(id);
    if (!st || st.disposed) return;
    st.disposed = true;
    st.mixer.stopAllAction();
    for (const bay of st.bays) {
      if (bay.hoseBridgeMesh) {
        root.remove(bay.hoseBridgeMesh);
        bay.hoseBridgeMesh.geometry.dispose();
        bay.hoseBridgeMesh = null;
      }
    }
    root.remove(st.group);
    disposeObjectTree(st.group);
    mounted.delete(id);
  };

  const updateHoseBridge = (
    st: MountedStation,
    bay: BayRuntime,
    fromWorld: THREE.Vector3,
    toWorld: THREE.Vector3,
    toNormal: THREE.Vector3 | null,
    visible: boolean,
  ): void => {
    if (!visible || fromWorld.distanceToSquared(toWorld) < 0.015) {
      if (bay.hoseBridgeMesh) bay.hoseBridgeMesh.visible = false;
      return;
    }
    const nx = toNormal ? Math.round(toNormal.x * 10) : 0;
    const nz = toNormal ? Math.round(toNormal.z * 10) : 0;
    const key = `${Math.round(fromWorld.x * 40)},${Math.round(fromWorld.y * 40)},${Math.round(fromWorld.z * 40)}|${Math.round(toWorld.x * 40)},${Math.round(toWorld.y * 40)},${Math.round(toWorld.z * 40)}|${nx},${nz}`;
    if (!bay.hoseBridgeMesh || bay.lastBridgeKey !== key) {
      bay.lastBridgeKey = key;
      _tmpPts[0].copy(fromWorld);
      // Rise slightly off the pump dispenser first, then drape naturally toward the rear fuel flap normal
      _tmpPts[1].copy(fromWorld).lerp(toWorld, 0.30);
      _tmpPts[1].y = Math.max(fromWorld.y, toWorld.y) - 0.08;
      _tmpPts[2].copy(toWorld);
      if (toNormal) {
        _tmpPts[2].addScaledVector(toNormal, 0.55);
      } else {
        _tmpPts[2].copy(fromWorld).lerp(toWorld, 0.72);
      }
      _tmpPts[2].y = Math.min(fromWorld.y, toWorld.y) - 0.20;
      _tmpPts[3].copy(toWorld);

      const curve = new THREE.CatmullRomCurve3(_tmpPts);
      const nextGeo = new THREE.TubeGeometry(curve, 12, 0.024, 6, false);
      if (bay.hoseBridgeMesh) {
        bay.hoseBridgeMesh.geometry.dispose();
        bay.hoseBridgeMesh.geometry = nextGeo;
      } else {
        bay.hoseBridgeMesh = new THREE.Mesh(nextGeo, st.hoseMat);
        bay.hoseBridgeMesh.castShadow = !lowMem;
        root.add(bay.hoseBridgeMesh);
      }
    }
    bay.hoseBridgeMesh.visible = true;
  };

  return {
    root,
    groundAt: (x: number, z: number): number | null => {
      for (let i = 0; i < GAS_STATION_SITES.length; i++) {
        const s = GAS_STATION_SITES[i];
        const hw = s.groundWidth * 0.5;
        const hd = s.groundDepth * 0.5;
        if (Math.abs(x - s.x) <= hw && Math.abs(z - s.z) <= hd) {
          return 0.04;
        }
      }
      return null;
    },
    resolveCircle: (x: number, z: number, r: number, carY?: number): [number, number] => {
      if (mounted.size === 0) return [x, z];
      let cx = x;
      let cz = z;
      const hasCarY = typeof carY === 'number' && Number.isFinite(carY);
      for (const st of mounted.values()) {
        if (Math.hypot(cx - st.spec.x, cz - st.spec.z) > 105) continue;
        for (let iter = 0; iter < 2; iter++) {
          for (let i = 0; i < st.colliders.length; i++) {
            const c = st.colliders[i];
            if (hasCarY && ((carY as number) > c.maxY - 0.25 || (carY as number) + 1.6 < c.minY)) {
              continue;
            }
            if (cx + r < c.minX || cx - r > c.maxX || cz + r < c.minZ || cz - r > c.maxZ) {
              continue;
            }
            [cx, cz] = pushCircleOutAabb(cx, cz, r, c.minX, c.maxX, c.minZ, c.maxZ);
          }
        }
      }
      return [cx, cz];
    },
    warmAt: (x: number, z: number) => {
      if (isSmartTv || maxMounted <= 0) return;
      const nearest = findNearestGasStationSite(x, z);
      if (nearest.distanceM <= mountRadius) {
        void mountStation(nearest.site);
      }
    },
    update: (
      dt: number,
      camX: number,
      camZ: number,
      carX: number,
      carZ: number,
      carSpeedKmh: number,
      carFuelPortWorld: THREE.Vector3 | null,
      carFuelPortNormal: THREE.Vector3 | null,
      isRefueling: boolean,
      carYaw = 0,
      resolveFuelPortToward?: (
        pumpWorld: THREE.Vector3,
        outPos: THREE.Vector3,
        outNormal: THREE.Vector3,
      ) => boolean,
    ): GasStationFrameResult => {
      const refX = carX;
      const refZ = carZ;
      const camRefX = Number.isFinite(camX) ? camX : refX;
      const camRefZ = Number.isFinite(camZ) ? camZ : refZ;

      const nearestInfo = findNearestGasStationSite(refX, refZ);

      // Stream closest station(s) cleanly and evict distant ones beyond hysteresis radius
      if (!isSmartTv && maxMounted > 0) {
        for (const site of GAS_STATION_SITES) {
          const dCar = Math.hypot(refX - site.x, refZ - site.z);
          const dCam = Math.hypot(camRefX - site.x, camRefZ - site.z);
          const dMin = Math.min(dCar, dCam);

          if (dMin <= mountRadius && !mounted.has(site.id) && !inFlight.has(site.id)) {
            if (mounted.size >= maxMounted) {
              let farthestId: GasStationSiteSpec['id'] | null = null;
              let farthestD = -1;
              for (const [mId, mSt] of mounted) {
                const md = Math.hypot(refX - mSt.spec.x, refZ - mSt.spec.z);
                if (md > farthestD) {
                  farthestD = md;
                  farthestId = mId;
                }
              }
              if (farthestId && farthestD > dMin + 80) {
                evictStation(farthestId);
              }
            }
            if (mounted.size < maxMounted) {
              void mountStation(site);
            }
          } else if (dMin > evictRadius && mounted.has(site.id)) {
            evictStation(site.id);
          }
        }
      }

      let activeBayMatch: GasBayMatch | null = null;
      let parkHint: string | null = null;
      const portPosTmp = new THREE.Vector3();
      const portNormTmp = new THREE.Vector3();

      for (const st of mounted.values()) {
        const distToStation = Math.hypot(refX - st.spec.x, refZ - st.spec.z);
        const glowTarget = distToStation < 65 ? 1.15 : 0.45;
        for (let i = 0; i < st.parkLineMats.length; i++) {
          st.parkLineMats[i].emissiveIntensity = glowTarget;
        }

        // Evaluate strict rectangle + heading alignment for every bay at this station
        let bestBay: BayRuntime | null = null;
        let bestBayDist = Infinity;
        let hintBay: BayRuntime | null = null;
        let hintCheck: ReturnType<typeof evaluateGasBayParking> | null = null;

        if (distToStation < 95) {
          for (let i = 0; i < st.bays.length; i++) {
            const bay = st.bays[i];
            const check = evaluateGasBayParking({
              carX,
              carZ,
              carYaw,
              carSpeedKmh,
              bayX: bay.zoneWorld.x,
              bayZ: bay.zoneWorld.z,
              laneDirX: bay.laneDirX,
              laneDirZ: bay.laneDirZ,
            });
            const isParkedValid = check.insideRect && check.aligned;
            if (bay.bayOutlineMat) {
              bay.bayOutlineMat.color.setHex(isParkedValid ? 0x22c55e : 0xef4444);
              bay.bayOutlineMat.opacity = isParkedValid ? 0.92 : distToStation < 65 ? 0.80 : 0.45;
            }
            if (isParkedValid && (check.stopped || isRefueling) && check.distM < bestBayDist) {
              bestBayDist = check.distM;
              bestBay = bay;
            } else if (check.nearBayHint && (!hintCheck || check.distM < hintCheck.distM)) {
              hintBay = bay;
              hintCheck = check;
            }
          }
        }

        if (!bestBay && hintBay && hintCheck && !parkHint) {
          if (!hintCheck.insideRect) {
            parkHint = 'Park inside the red bay';
          } else if (!hintCheck.aligned) {
            parkHint = 'Align car straight with pump';
          } else if (!hintCheck.stopped) {
            parkHint = 'Stop car to pump fuel';
          }
        }

        const safeDt = Math.min(0.05, Math.max(0.001, dt));
        let anyBayActive = false;

        for (let i = 0; i < st.bays.length; i++) {
          const bay = st.bays[i];
          const shouldRefuelHere =
            Boolean(isRefueling && bestBay === bay && Math.abs(carSpeedKmh) <= 3.5);

          if (shouldRefuelHere && (bay.state === 'idle' || bay.state === 'retracting')) {
            bay.state = 'extending';
            if (bay.returnAction) bay.returnAction.stop();
            if (bay.fuelAction) {
              const dur = bay.fuelAction.getClip().duration || 2.0;
              bay.fuelAction.reset();
              bay.fuelAction.time = bay.blend * dur;
              bay.fuelAction.setEffectiveWeight(1);
              bay.fuelAction.play();
            }
          } else if (!shouldRefuelHere && (bay.state === 'extending' || bay.state === 'connected')) {
            bay.state = 'retracting';
            if (bay.fuelAction) bay.fuelAction.stop();
            if (bay.returnAction) {
              const dur = bay.returnAction.getClip().duration || 2.0;
              bay.returnAction.reset();
              bay.returnAction.time = (1 - bay.blend) * dur;
              bay.returnAction.setEffectiveWeight(1);
              bay.returnAction.play();
            }
          }

          if (bay.state !== 'idle') {
            anyBayActive = true;
            if (bay.state === 'extending') {
              if (bay.fuelAction) {
                const dur = Math.max(0.1, bay.fuelAction.getClip().duration);
                bay.blend = Math.min(1, bay.fuelAction.time / dur);
                if (bay.blend >= 0.995) {
                  bay.blend = 1;
                  bay.state = 'connected';
                }
              } else {
                bay.blend = Math.min(1, bay.blend + safeDt * 0.9);
                if (bay.blend >= 1) bay.state = 'connected';
              }
            } else if (bay.state === 'retracting') {
              if (bay.returnAction) {
                const dur = Math.max(0.1, bay.returnAction.getClip().duration);
                bay.blend = Math.max(0, 1 - bay.returnAction.time / dur);
                if (bay.blend <= 0.01) {
                  bay.blend = 0;
                  bay.state = 'idle';
                  bay.returnAction.stop();
                }
              } else {
                bay.blend = Math.max(0, bay.blend - safeDt * 0.9);
                if (bay.blend <= 0) bay.state = 'idle';
              }
            }
          }
        }

        if (anyBayActive) {
          st.mixer.update(safeDt);
        }

        // Dynamic hose/nozzle stretches cleanly from pump dispenser to the rear-quarter fuel flap facing the pump
        for (let i = 0; i < st.bays.length; i++) {
          const bay = st.bays[i];
          if (bay.nozzleObj && bay.blend > 0.30 && bestBay === bay) {
            let hasPort = false;
            if (resolveFuelPortToward && resolveFuelPortToward(bay.pumpAnchorWorld, portPosTmp, portNormTmp)) {
              hasPort = true;
            } else if (carFuelPortWorld) {
              portPosTmp.copy(carFuelPortWorld);
              if (carFuelPortNormal) portNormTmp.copy(carFuelPortNormal);
              else portNormTmp.set(0, 0, 0);
              hasPort = true;
            }
            if (hasPort) {
              const reach = THREE.MathUtils.smoothstep(bay.blend, 0.30, 0.96);
              _tmpVecA.copy(bay.pumpAnchorWorld);
              _tmpVecB.copy(portPosTmp);
              const hasNorm = portNormTmp.lengthSq() > 0.01;
              if (hasNorm) {
                _tmpVecB.addScaledVector(portNormTmp, 0.12);
              }
              _tmpVecC.copy(_tmpVecA).lerp(_tmpVecB, reach);

              if (bay.nozzleObj.parent) {
                bay.nozzleObj.parent.updateMatrixWorld(true);
                _tmpParentPos.copy(_tmpVecC);
                bay.nozzleObj.parent.worldToLocal(_tmpParentPos);
                bay.nozzleObj.position.copy(_tmpParentPos);

                if (reach > 0.25) {
                  _tmpLook.copy(portPosTmp).sub(_tmpVecC);
                  if (_tmpLook.lengthSq() > 1e-5) {
                    _tmpLook.normalize();
                    _tmpMat.lookAt(_tmpZero, _tmpLook, _tmpUp);
                    _tmpQuat.setFromRotationMatrix(_tmpMat);
                    bay.nozzleObj.quaternion.slerp(
                      bay.nozzleObj.parent
                        .getWorldQuaternion(_tmpParentQuat)
                        .invert()
                        .multiply(_tmpQuat),
                      reach * 0.85,
                    );
                  }
                }
              }

              updateHoseBridge(
                st,
                bay,
                bay.pumpAnchorWorld,
                _tmpVecC,
                hasNorm ? portNormTmp : null,
                reach > 0.08,
              );
              continue;
            }
          }
          updateHoseBridge(st, bay, _tmpVecA, _tmpVecA, null, false);
        }

        if (bestBay) {
          activeBayMatch = {
            stationId: st.spec.id,
            stationName: st.spec.shortLabel,
            bayIndex: bestBay.index,
            bayX: bestBay.zoneWorld.x,
            bayZ: bestBay.zoneWorld.z,
            distM: bestBayDist,
            nozzleConnected: bestBay.state === 'connected' || bestBay.blend >= 0.75,
          };
        }
      }

      return {
        nearestStationName: nearestInfo.site.shortLabel,
        nearestStationDistM: Math.round(nearestInfo.distanceM),
        nearBay: activeBayMatch,
        parkHint,
      };
    },
    dispose: () => {
      disposed = true;
      for (const id of Array.from(mounted.keys())) {
        evictStation(id);
      }
      parent.remove(root);
      padGeo.dispose();
      signPostGeo.dispose();
      signHeadGeo.dispose();
      signPostMat.dispose();
      for (const pm of padMats) pm.dispose();
    },
  };
}
