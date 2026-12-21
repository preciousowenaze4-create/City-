import * as THREE from 'three';
import type { TrafficDotInfo } from './openWorldActors';
import type { OpenWorldStateHandle } from './openWorldState';
import {
  createDefaultModularConfig,
  type ModularCharacterConfig,
} from './modularCatalog';
import { loadModularBaseBundle } from './modularCharacterLoader';
import {
  mountModularCharacter,
  type ModularCharacterHandle,
} from './modularCharacterRig';

const MAX_TRAFFIC = 16;
const MAX_PEDS = 12;

interface TrafficUnit {
  group: THREE.Group;
  detailMeshes: THREE.Object3D[];
  aoShadow: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  laneOffset: number;
  turnTimer: number;
  isPolice: boolean;
  active: boolean;
}

interface PedUnit {
  group: THREE.Group;
  modelRoot: THREE.Object3D | null;
  handle: ModularCharacterHandle | null;
  pedId: string | null;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  turnTimer: number;
  phaseOffset: number;
  active: boolean;
  loaded: boolean;
}

export interface AmbientTrafficAndPedsHandle {
  root: THREE.Group;
  update: (
    dt: number,
    playerX: number,
    playerZ: number,
    pedDensityPct: number,
    trafficDensityPct: number,
    propsDistance: number,
    carDetailsDistance: number,
    ambientOcclusion: boolean,
    pairAnimations: boolean,
  ) => void;
  getTrafficDots: () => readonly TrafficDotInfo[];
  getActivePedCount: () => number;
  dispose: () => void;
}

const CAR_PALETTE = [
  0xe2e8f0,
  0x1e293b,
  0x2563eb,
  0xdc2626,
  0x0f766e,
  0xf59e0b,
  0x64748b,
  0xf8fafc,
];

export function createAmbientTrafficAndPeds(
  worldState: OpenWorldStateHandle,
): AmbientTrafficAndPedsHandle {
  const root = new THREE.Group();
  root.name = 'AmbientTrafficAndPedestrians';

  const disposables: Array<{ dispose: () => void }> = [];

  // Shared traffic geometries & materials for ultra-low draw calls
  const bodyGeo = new THREE.BoxGeometry(1.9, 0.72, 4.35);
  const cabinGeo = new THREE.BoxGeometry(1.62, 0.58, 2.25);
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10);
  wheelGeo.rotateZ(Math.PI * 0.5);
  const headLampGeo = new THREE.BoxGeometry(0.32, 0.14, 0.08);
  const tailLampGeo = new THREE.BoxGeometry(0.36, 0.14, 0.08);
  const lightbarGeo = new THREE.BoxGeometry(0.95, 0.14, 0.28);

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.15,
    metalness: 0.7,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.85,
  });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const policeBarMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  const carBodyMats = CAR_PALETTE.map(
    (c) =>
      new THREE.MeshStandardMaterial({
        color: c,
        roughness: 0.32,
        metalness: 0.45,
      }),
  );

  const aoGeo = new THREE.PlaneGeometry(2.35, 4.95);
  aoGeo.rotateX(-Math.PI * 0.5);
  const aoMat = new THREE.MeshBasicMaterial({
    color: 0x050810,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  disposables.push(
    bodyGeo,
    cabinGeo,
    wheelGeo,
    headLampGeo,
    tailLampGeo,
    lightbarGeo,
    aoGeo,
    glassMat,
    tireMat,
    headMat,
    tailMat,
    policeBarMat,
    aoMat,
    ...carBodyMats,
  );

  const trafficPool: TrafficUnit[] = [];
  for (let i = 0; i < MAX_TRAFFIC; i++) {
    const isPolice = i === 0 || i === 7;
    const g = new THREE.Group();
    const detailMeshes: THREE.Object3D[] = [];
    const mat = isPolice ? carBodyMats[1] : carBodyMats[i % carBodyMats.length];

    const body = new THREE.Mesh(bodyGeo, mat);
    body.position.y = 0.62;
    g.add(body);

    const aoShadow = new THREE.Mesh(aoGeo, aoMat);
    aoShadow.position.y = 0.04;
    aoShadow.visible = false;
    g.add(aoShadow);

    const cabin = new THREE.Mesh(cabinGeo, glassMat);
    cabin.position.set(0, 1.24, -0.1);
    g.add(cabin);
    detailMeshes.push(cabin);

    if (isPolice) {
      const bar = new THREE.Mesh(lightbarGeo, policeBarMat);
      bar.position.set(0, 1.58, -0.1);
      g.add(bar);
      detailMeshes.push(bar);
    }

    const wheelOffsets: Array<[number, number]> = [
      [-0.88, -1.35],
      [0.88, -1.35],
      [-0.88, 1.35],
      [0.88, 1.35],
    ];
    for (const [wx, wz] of wheelOffsets) {
      const w = new THREE.Mesh(wheelGeo, tireMat);
      w.position.set(wx, 0.34, wz);
      g.add(w);
      detailMeshes.push(w);
    }

    for (const sx of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(headLampGeo, headMat);
      hl.position.set(sx, 0.65, -2.18);
      g.add(hl);
      detailMeshes.push(hl);
      const tl = new THREE.Mesh(tailLampGeo, tailMat);
      tl.position.set(sx, 0.68, 2.18);
      g.add(tl);
      detailMeshes.push(tl);
    }

    g.visible = false;
    root.add(g);

    trafficPool.push({
      group: g,
      detailMeshes,
      aoShadow,
      x: 0,
      y: 0,
      z: 0,
      yaw: (i % 4) * (Math.PI * 0.5),
      speed: 9.5 + (i % 5) * 1.4,
      laneOffset: (i % 2 === 0 ? 1 : -1) * 3.5,
      turnTimer: 4 + (i % 6) * 2.5,
      isPolice,
      active: false,
    });
  }

  // Real 53-bone modular pedestrian pool (ZERO legacy ped GLBs, ZERO fake box dummies)
  const pedPool: PedUnit[] = [];
  for (let i = 0; i < MAX_PEDS; i++) {
    const g = new THREE.Group();
    g.visible = false;
    root.add(g);

    pedPool.push({
      group: g,
      modelRoot: null,
      handle: null,
      pedId: null,
      x: 0,
      y: 0,
      z: 0,
      yaw: (i * 1.13) % (Math.PI * 2),
      speed: 1.25 + (i % 4) * 0.16,
      turnTimer: 5 + (i % 5) * 3,
      phaseOffset: i * 0.57,
      active: false,
      loaded: false,
    });
  }

  let disposed = false;

  // Populate modular street pedestrians asynchronously from the shared 53-bone base bundle
  void (async () => {
    try {
      const bundle = await loadModularBaseBundle();
      if (disposed) return;

      const skinTones = ['#d8a98a', '#c9936e', '#8e5a3c', '#e6be9e', '#6f442b', '#b87c54'];
      const shirtIdsM = ['top_m_tee_white', 'top_m_tee_black', 'top_m_tee_navy', 'top_m_tee_red', 'top_m_tee_green', 'top_m_hoodie_grey'];
      const shirtIdsF = ['top_f_tee_white', 'top_f_tee_black', 'top_f_tee_rose', 'top_f_tee_navy', 'top_f_hoodie_grey', 'top_f_blazer_ivory'];
      const hairM = ['hair_m_short', 'hair_m_fade', 'hair_m_fade', 'hair_m_short', 'hair_m_afro', 'hair_m_locs'];
      const hairF = ['hair_f_bun', 'hair_f_bob', 'hair_f_long', 'hair_f_ponytail', 'hair_f_bob', 'hair_f_long'];

      for (let i = 0; i < pedPool.length; i++) {
        if (disposed) break;
        const unit = pedPool[i];
        const isFemale = i % 2 === 1;
        const sex = isFemale ? 'female' : 'male';
        const baseCfg = createDefaultModularConfig(sex);
        const cfg: ModularCharacterConfig = {
          ...baseCfg,
          skinHex: skinTones[i % skinTones.length],
          topId: isFemale ? shirtIdsF[i % shirtIdsF.length] : shirtIdsM[i % shirtIdsM.length],
          hairStyleId: isFemale ? hairF[i % hairF.length] : hairM[i % hairM.length],
        };
        const inst = mountModularCharacter(bundle, cfg, false);
        if (disposed) {
          inst.dispose();
          break;
        }
        unit.group.add(inst.root);
        unit.modelRoot = inst.root;
        unit.handle = inst;
        unit.pedId = `modular_${sex}_${i + 1}`;
        unit.loaded = true;
      }
    } catch {
      // Bundle unavailable — zero fake dummies spawned
    }
  })();

  const respawnAroundPlayer = (
    idx: number,
    px: number,
    pz: number,
    minR: number,
    maxR: number,
    clearRadius: number,
  ): [number, number, number] => {
    const angle = (idx * 2.39996 + Math.random() * 0.8) % (Math.PI * 2);
    const dist = minR + Math.random() * (maxR - minR);
    const tx = px + Math.cos(angle) * dist;
    const tz = pz + Math.sin(angle) * dist;
    const [rx, rz] = worldState.resolveCircle(tx, tz, clearRadius);
    const ry = worldState.groundAt(rx, rz);
    return [rx, ry, rz];
  };

  const trafficDots: TrafficDotInfo[] = [];
  let activePedCount = 0;
  let frameCounter = 0;
  let elapsedSec = 0;

  return {
    root,
    update: (
      dt,
      playerX,
      playerZ,
      pedDensityPct,
      trafficDensityPct,
      propsDistance,
      carDetailsDistance,
      ambientOcclusion,
      pairAnimations,
    ) => {
      frameCounter = (frameCounter + 1) & 1023;
      const safeDt = Math.min(dt, 0.05);
      elapsedSec += safeDt;
      const maxRange = Math.max(48, Math.min(360, propsDistance * 1.25));
      const detailSq = Math.max(10, carDetailsDistance) ** 2;
      const nearPhysicsSq = 48 * 48;
      const targetTraffic = Math.round(
        (Math.max(0, Math.min(100, trafficDensityPct)) / 100) * MAX_TRAFFIC,
      );
      const targetPeds = Math.round(
        (Math.max(0, Math.min(100, pedDensityPct)) / 100) * MAX_PEDS,
      );

      trafficDots.length = 0;
      for (let i = 0; i < MAX_TRAFFIC; i++) {
        const u = trafficPool[i];
        if (i >= targetTraffic) {
          u.active = false;
          u.group.visible = false;
          continue;
        }
        const dxP = u.x - playerX;
        const dzP = u.z - playerZ;
        const distSq = dxP * dxP + dzP * dzP;
        if (!u.active || distSq > maxRange * maxRange) {
          const [rx, ry, rz] = respawnAroundPlayer(
            i,
            playerX,
            playerZ,
            Math.min(28, maxRange * 0.35),
            maxRange * 0.85,
            2.4,
          );
          u.x = rx;
          u.y = ry;
          u.z = rz;
          u.yaw = Math.floor(Math.random() * 4) * (Math.PI * 0.5);
          u.active = true;
        }
        const fwdX = -Math.sin(u.yaw);
        const fwdZ = -Math.cos(u.yaw);
        const nx = u.x + fwdX * u.speed * safeDt;
        const nz = u.z + fwdZ * u.speed * safeDt;

        const runHeavyQuery = distSq <= nearPhysicsSq || ((i + frameCounter) & 1) === 0;
        if (runHeavyQuery) {
          const [rx, rz] = worldState.resolveCircle(nx, nz, 1.5);
          const hitDist = Math.hypot(rx - nx, rz - nz);
          if (hitDist > 0.12) {
            u.yaw += (i % 2 === 0 ? 1 : -1) * Math.PI * 0.5;
          } else {
            u.x = rx;
            u.z = rz;
          }
          u.y = worldState.groundAt(u.x, u.z, u.y);
        } else {
          u.x = nx;
          u.z = nz;
        }

        const pdx = u.x - playerX;
        const pdz = u.z - playerZ;
        const curDistSq = pdx * pdx + pdz * pdz;
        if (curDistSq < 20) {
          u.yaw += 0.04;
        }

        u.turnTimer -= safeDt;
        if (u.turnTimer <= 0) {
          u.turnTimer = 7 + Math.random() * 8;
          if (Math.random() < 0.45) {
            u.yaw += (Math.random() < 0.5 ? 1 : -1) * (Math.PI * 0.5);
          }
        }

        const showDetails = curDistSq <= detailSq;
        for (let m = 0; m < u.detailMeshes.length; m++) {
          if (u.detailMeshes[m].visible !== showDetails) {
            u.detailMeshes[m].visible = showDetails;
          }
        }
        u.aoShadow.visible = ambientOcclusion && curDistSq <= detailSq * 1.44;

        u.group.position.set(u.x, u.y, u.z);
        u.group.rotation.y = u.yaw;
        u.group.visible = true;

        trafficDots.push({
          x: u.x,
          z: u.z,
          yaw: u.yaw,
          isPolice: u.isPolice,
        });
      }

      activePedCount = 0;
      const pedRange = Math.max(24, Math.min(maxRange * 0.72, 165));
      const pedRangeSq = pedRange * pedRange;
      for (let i = 0; i < MAX_PEDS; i++) {
        const p = pedPool[i];
        if (i >= targetPeds || !p.loaded || !p.handle) {
          p.active = false;
          p.group.visible = false;
          continue;
        }
        const dxP = p.x - playerX;
        const dzP = p.z - playerZ;
        const distSq = dxP * dxP + dzP * dzP;
        if (!p.active || distSq > pedRangeSq) {
          const [rx, ry, rz] = respawnAroundPlayer(
            i + 37,
            playerX,
            playerZ,
            Math.min(14, pedRange * 0.3),
            pedRange * 0.85,
            0.7,
          );
          p.x = rx;
          p.y = ry;
          p.z = rz;
          p.yaw = Math.random() * Math.PI * 2;
          p.active = true;
        }

        // Modular character faces +Z; set movement forward along +Z of group
        const fwdX = Math.sin(p.yaw);
        const fwdZ = Math.cos(p.yaw);
        const nx = p.x + fwdX * p.speed * safeDt;
        const nz = p.z + fwdZ * p.speed * safeDt;

        const runHeavyQuery = distSq <= nearPhysicsSq || ((i + frameCounter) & 1) === 0;
        if (runHeavyQuery) {
          const [rx, rz] = worldState.resolveCircle(nx, nz, 0.55);
          if (Math.hypot(rx - nx, rz - nz) > 0.06) {
            p.yaw += Math.PI * 0.65;
          } else {
            p.x = rx;
            p.z = rz;
          }
          p.y = worldState.groundAt(p.x, p.z, p.y);
        } else {
          p.x = nx;
          p.z = nz;
        }

        p.turnTimer -= safeDt;
        if (p.turnTimer <= 0) {
          p.turnTimer = 4 + Math.random() * 6;
          p.yaw += (Math.random() - 0.5) * 1.6;
        }
        p.group.position.set(p.x, p.y, p.z);
        p.group.rotation.y = p.yaw;

        if (pairAnimations && distSq <= 75 * 75) {
          p.handle.setLocomotionPose(
            'walk',
            Math.min(1, Math.max(0.3, p.speed / 1.4)),
            elapsedSec + p.phaseOffset,
          );
        } else {
          p.handle.setLocomotionPose('idle', 0, elapsedSec + p.phaseOffset);
        }
        p.handle.update(elapsedSec + p.phaseOffset, safeDt);

        p.group.visible = true;
        activePedCount += 1;
      }
    },
    getTrafficDots: () => trafficDots,
    getActivePedCount: () => activePedCount,
    dispose: () => {
      disposed = true;
      for (const p of pedPool) {
        if (p.modelRoot) {
          p.group.remove(p.modelRoot);
          p.modelRoot = null;
        }
        if (p.handle) {
          p.handle.dispose();
          p.handle = null;
        }
      }
      disposables.forEach((d) => d.dispose());
    },
  };
}
