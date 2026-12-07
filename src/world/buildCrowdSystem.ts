import * as THREE from 'three';
import { spawnSkinnedPerson, type WorldAssetBundle } from './glbAssetPool';
import {
  BLUE_ISLAND,
  CITY1_X_ROADS,
  CITY1_Z_ROADS,
  CITY2_X_ROADS,
  CITY2_Z_ROADS,
  CITY3_X_ROADS,
  CITY3_Z_ROADS,
  FOOTBALL_STADIUM_BOUNDS,
  GARAGE_LOCATIONS,
  HIGHWAY_WIDTH,
  PLAYSTATION_BOUNDS,
  RACE_ARENA_BOUNDS,
  RAINY_VILLAGE,
  STATE4_X_ROADS,
  STATE4_Z_ROADS,
  STATION2_BOUNDS,
  STATION_BOUNDS,
  STREET_WIDTH,
} from './worldLayout';

export interface CrowdSystemHandle {
  root: THREE.Group;
  totalPeopleCount: number;
  update: (dt: number, elapsed: number, camX: number, camZ: number) => void;
  dispose: () => void;
}

interface HeroWalker {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  y: number;
  speed: number;
  phase: number;
  stationary: boolean;
  facingYaw: number;
  lastUpdate: number;
}

interface CrowdWalker {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  y: number;
  t: number;
  dir: 1 | -1;
  speed: number;
  strideFreq: number;
  phase: number;
  scale: number;
  lastUpdate: number;
}

const _color = new THREE.Color();

// Zero-allocation column-major Matrix4 writer for Ry(yaw) * Rx(tiltX) + scale(sx, sy, sz) + translate(tx, ty, tz)
function writePartMatrix(
  arr: Float32Array,
  idx: number,
  tx: number,
  ty: number,
  tz: number,
  cosY: number,
  sinY: number,
  tiltX: number,
  sx: number,
  sy: number,
  sz: number,
): void {
  const o = idx * 16;
  if (tiltX === 0) {
    arr[o] = cosY * sx;
    arr[o + 1] = 0;
    arr[o + 2] = -sinY * sx;
    arr[o + 3] = 0;
    arr[o + 4] = 0;
    arr[o + 5] = sy;
    arr[o + 6] = 0;
    arr[o + 7] = 0;
    arr[o + 8] = sinY * sz;
    arr[o + 9] = 0;
    arr[o + 10] = cosY * sz;
    arr[o + 11] = 0;
  } else {
    const cx = Math.cos(tiltX);
    const sx_ = Math.sin(tiltX);
    arr[o] = cosY * sx;
    arr[o + 1] = 0;
    arr[o + 2] = -sinY * sx;
    arr[o + 3] = 0;
    arr[o + 4] = sinY * sx_ * sy;
    arr[o + 5] = cx * sy;
    arr[o + 6] = cosY * sx_ * sy;
    arr[o + 7] = 0;
    arr[o + 8] = sinY * cx * sz;
    arr[o + 9] = -sx_ * sz;
    arr[o + 10] = cosY * cx * sz;
    arr[o + 11] = 0;
  }
  arr[o + 12] = tx;
  arr[o + 13] = ty;
  arr[o + 14] = tz;
  arr[o + 15] = 1;
}

export function buildCrowdSystem(
  assets: WorldAssetBundle,
  isSoftwareGl: boolean,
): CrowdSystemHandle {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // ============================================================================
  // 1. HERO ANIMATED SKELETAL GLB PEOPLE (Mechanics, Attendants, Villagers, Gamers)
  // ============================================================================
  const heroWalkers: HeroWalker[] = [];

  const spawnHeroWalker = (
    kind: 'walker' | 'worker' | 'casual',
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    y: number,
    speed: number,
    stationary = false,
    facingYaw = 0,
  ) => {
    const template =
      kind === 'worker'
        ? assets.workerPerson
        : kind === 'casual'
          ? assets.casualPerson
          : assets.walkerPerson;
    const { root: pRoot, mixer, actions } = spawnSkinnedPerson(template);

    if (kind === 'worker') {
      const clipAction = stationary
        ? actions['Idle'] || Object.values(actions)[0]
        : actions['Walk'] || Object.values(actions)[0];
      clipAction?.play();
    } else {
      const clipAction = Object.values(actions)[0];
      if (clipAction) {
        clipAction.time = Math.random() * 2.0;
        clipAction.timeScale = 0.85 + Math.random() * 0.3;
        clipAction.play();
      }
    }

    pRoot.position.set(x1, y, z1);
    root.add(pRoot);

    heroWalkers.push({
      root: pRoot,
      mixer,
      startX: x1,
      startZ: z1,
      endX: x2,
      endZ: z2,
      y,
      speed,
      phase: Math.random(),
      stationary,
      facingYaw,
      lastUpdate: 0,
    });
  };

  // Filling Station Workers & Attendants at BOTH 24/7 Stations
  [STATION_BOUNDS, STATION2_BOUNDS].forEach((st) => {
    const sy = 0.28;
    const zPump = st.centerZ > 0 ? st.centerZ - 12 : st.centerZ + 12;
    spawnHeroWalker('worker', st.centerX - 11, zPump, st.centerX - 11, zPump, sy, 0, true, 0.3);
    spawnHeroWalker('worker', st.centerX + 0.5, zPump, st.centerX + 0.5, zPump, sy, 0, true, -0.4);
    spawnHeroWalker('worker', st.centerX + 11, zPump, st.centerX + 11, zPump, sy, 0, true, 2.5);
    spawnHeroWalker('walker', st.centerX - 24, st.centerZ - 3, st.centerX + 24, st.centerZ - 3, sy, 1.3);
    spawnHeroWalker('walker', st.centerX + 20, st.centerZ + 18, st.centerX - 20, st.centerZ + 18, sy, 1.25);
  });

  // Mechanics standing near the Bays & walking in ALL 4 Garages (like IMG_5979!)
  GARAGE_LOCATIONS.forEach((g) => {
    const gy = 0.35;
    const cos = Math.cos(g.rotY);
    const sin = Math.sin(g.rotY);
    const toWorld = (lx: number, lz: number): [number, number] => [
      g.x + lx * cos + lz * sin,
      g.z - lx * sin + lz * cos,
    ];
    const [m1x, m1z] = toWorld(-2.4, -7.2);
    const [m2x, m2z] = toWorld(6.5, -7.2);
    const [w1x, w1z] = toWorld(-14, -1);
    const [w2x, w2z] = toWorld(14, -1);

    spawnHeroWalker('worker', m1x, m1z, m1x, m1z, gy, 0, true, g.rotY + 0.25);
    spawnHeroWalker('worker', m2x, m2z, m2x, m2z, gy, 0, true, g.rotY - 0.3);
    spawnHeroWalker('walker', w1x, w1z, w2x, w2z, gy, 1.2);
  });

  // PlayStation Gaming Lounge Visitors
  spawnHeroWalker(
    'casual',
    PLAYSTATION_BOUNDS.centerX - 4,
    PLAYSTATION_BOUNDS.centerZ + 13.5,
    PLAYSTATION_BOUNDS.centerX - 4,
    PLAYSTATION_BOUNDS.centerZ + 13.5,
    0.35,
    0,
    true,
    0,
  );
  spawnHeroWalker(
    'walker',
    PLAYSTATION_BOUNDS.centerX - 16,
    PLAYSTATION_BOUNDS.centerZ + 15,
    PLAYSTATION_BOUNDS.centerX + 16,
    PLAYSTATION_BOUNDS.centerZ + 15,
    0.35,
    1.28,
  );

  // Blue Island & Rainy Village Hero Residents
  spawnHeroWalker('casual', BLUE_ISLAND.islandCenterX + 8, BLUE_ISLAND.islandCenterZ + 12, BLUE_ISLAND.islandCenterX + 8, BLUE_ISLAND.islandCenterZ + 12, 2.4, 0, true, 0.5);
  spawnHeroWalker('walker', BLUE_ISLAND.islandCenterX - 40, BLUE_ISLAND.islandCenterZ + 106, BLUE_ISLAND.islandCenterX + 40, BLUE_ISLAND.islandCenterZ + 106, 2.4, 1.3);
  spawnHeroWalker('walker', RAINY_VILLAGE.centerX - 50, RAINY_VILLAGE.centerZ - 10, RAINY_VILLAGE.centerX + 50, RAINY_VILLAGE.centerZ - 10, 0.12, 1.15);
  spawnHeroWalker('walker', RAINY_VILLAGE.centerX + 10, RAINY_VILLAGE.centerZ - 55, RAINY_VILLAGE.centerX + 10, RAINY_VILLAGE.centerZ + 55, 0.12, 1.2);

  // Football Stadium & Race Arena Marshals
  spawnHeroWalker('worker', FOOTBALL_STADIUM_BOUNDS.centerX - 58, FOOTBALL_STADIUM_BOUNDS.centerZ - 42, FOOTBALL_STADIUM_BOUNDS.centerX - 58, FOOTBALL_STADIUM_BOUNDS.centerZ - 42, 0.22, 0, true, 0.4);
  spawnHeroWalker('worker', RACE_ARENA_BOUNDS.centerX - 24, RACE_ARENA_BOUNDS.centerZ - 122, RACE_ARENA_BOUNDS.centerX - 24, RACE_ARENA_BOUNDS.centerZ - 122, 0.12, 0, true, 0.1);

  // ============================================================================
  // 2. 2,500+ GPU-INSTANCED ARTICULATED WALKING CITIZENS ACROSS ALL REGIONS
  // ============================================================================
  const walkers: CrowdWalker[] = [];

  const addSidewalkWalkers = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    y: number,
    count: number,
    seedBase: number,
  ) => {
    for (let i = 0; i < count; i++) {
      const h1 = Math.abs(Math.sin((seedBase + i) * 19.73) * 43758.5) % 1;
      const h2 = Math.abs(Math.sin((seedBase + i) * 81.19) * 29413.2) % 1;
      walkers.push({
        x1,
        z1,
        x2,
        z2,
        y,
        t: h1,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 1.05 + h2 * 0.65,
        strideFreq: 5.5 + h2 * 2.5,
        phase: h1 * Math.PI * 2,
        scale: i % 7 === 0 ? 0.78 + h2 * 0.1 : 0.94 + h2 * 0.14,
        lastUpdate: 0,
      });
    }
  };

  let seed = 10;
  const populateCityWalkers = (
    xRoads: readonly number[],
    zRoads: readonly number[],
  ) => {
    const minX = xRoads[0] + 6;
    const maxX = xRoads[xRoads.length - 1] - 6;
    const minZ = zRoads[0] + 6;
    const maxZ = zRoads[zRoads.length - 1] - 6;

    for (const rz of zRoads) {
      const swOff = (rz === 0 ? HIGHWAY_WIDTH : STREET_WIDTH) * 0.5 + 1.8;
      addSidewalkWalkers(minX, rz - swOff, maxX, rz - swOff, 0.34, 20, seed++);
      addSidewalkWalkers(minX, rz + swOff, maxX, rz + swOff, 0.34, 20, seed++);
    }
    for (const rx of xRoads) {
      const swOff = (rx === 0 ? HIGHWAY_WIDTH : STREET_WIDTH) * 0.5 + 1.8;
      addSidewalkWalkers(rx - swOff, minZ, rx - swOff, maxZ, 0.34, 20, seed++);
      addSidewalkWalkers(rx + swOff, minZ, rx + swOff, maxZ, 0.34, 20, seed++);
    }
  };

  populateCityWalkers(CITY1_X_ROADS, CITY1_Z_ROADS);
  populateCityWalkers(CITY2_X_ROADS, CITY2_Z_ROADS);
  populateCityWalkers(CITY3_X_ROADS, CITY3_Z_ROADS);
  populateCityWalkers(STATE4_X_ROADS, STATE4_Z_ROADS);

  // Expressway Connector Sidewalk Crowds
  addSidewalkWalkers(-450, -14, 450, -14, 0.32, 85, seed++);
  addSidewalkWalkers(-450, 14, 450, 14, 0.32, 85, seed++);
  addSidewalkWalkers(-14, -500, -14, 520, 0.32, 75, seed++);
  addSidewalkWalkers(14, -500, 14, 520, 0.32, 75, seed++);

  // Filling Stations, Football Stadium, Race Arena, PlayStation, Blue Island & Rainy Village Crowds
  [STATION_BOUNDS, STATION2_BOUNDS].forEach((st) => {
    addSidewalkWalkers(st.minX + 6, st.centerZ - 4, st.maxX - 6, st.centerZ - 4, 0.28, 18, seed++);
    addSidewalkWalkers(st.minX + 6, st.centerZ + 18, st.maxX - 6, st.centerZ + 18, 0.28, 18, seed++);
  });
  addSidewalkWalkers(
    FOOTBALL_STADIUM_BOUNDS.centerX - 58,
    FOOTBALL_STADIUM_BOUNDS.centerZ - 44,
    FOOTBALL_STADIUM_BOUNDS.centerX + 58,
    FOOTBALL_STADIUM_BOUNDS.centerZ - 44,
    0.22,
    45,
    seed++,
  );
  addSidewalkWalkers(
    FOOTBALL_STADIUM_BOUNDS.centerX - 58,
    FOOTBALL_STADIUM_BOUNDS.centerZ + 44,
    FOOTBALL_STADIUM_BOUNDS.centerX + 58,
    FOOTBALL_STADIUM_BOUNDS.centerZ + 44,
    0.22,
    45,
    seed++,
  );
  addSidewalkWalkers(
    RACE_ARENA_BOUNDS.centerX - 50,
    RACE_ARENA_BOUNDS.centerZ - 126,
    RACE_ARENA_BOUNDS.centerX + 50,
    RACE_ARENA_BOUNDS.centerZ - 126,
    0.12,
    50,
    seed++,
  );
  addSidewalkWalkers(
    RAINY_VILLAGE.centerX - 110,
    RAINY_VILLAGE.centerZ - 9,
    RAINY_VILLAGE.centerX + 110,
    RAINY_VILLAGE.centerZ - 9,
    0.12,
    42,
    seed++,
  );
  addSidewalkWalkers(
    BLUE_ISLAND.islandCenterX - 95,
    BLUE_ISLAND.islandCenterZ + 109,
    BLUE_ISLAND.islandCenterX + 95,
    BLUE_ISLAND.islandCenterZ + 109,
    2.4,
    36,
    seed++,
  );

  // New City234 District Sidewalk Crowds (Gallery, Metros, Chinatown, San Francisco, Skyline Towers, Forest Trail)
  addSidewalkWalkers(495, -108, 585, -108, 0.36, 22, seed++);
  addSidewalkWalkers(485, -210, 485, -110, 0.36, 16, seed++);
  addSidewalkWalkers(82, -870, 158, -870, 0.36, 14, seed++);
  addSidewalkWalkers(-1045, -800, -895, -800, 0.26, 28, seed++);
  addSidewalkWalkers(1165, 252, 1315, 252, 0.26, 28, seed++);
  addSidewalkWalkers(715, 135, 855, 135, 0.26, 28, seed++);
  addSidewalkWalkers(785, 65, 785, 205, 0.26, 24, seed++);
  addSidewalkWalkers(548, 174, 632, 174, 0.28, 18, seed++);
  addSidewalkWalkers(-235, -540, -155, -540, 0.28, 18, seed++);
  addSidewalkWalkers(-165, 882, -75, 882, 0.28, 18, seed++);
  addSidewalkWalkers(-1520, -1180, -1380, -1180, 0.28, 34, seed++);
  addSidewalkWalkers(820, 608, 1020, 608, 0.26, 22, seed++);
  addSidewalkWalkers(-1020, 1092, -640, 1092, 0.24, 24, seed++);

  // Latest 10 City234 District Crowds (NFS Garage, Lofts, Shard, Hong Kong, New York, London, Estates)
  addSidewalkWalkers(-775, -83, -705, -83, 0.36, 16, seed++);
  addSidewalkWalkers(-695, -83, -625, -83, 0.36, 16, seed++);
  addSidewalkWalkers(-695, 157, -625, 157, 0.36, 16, seed++);
  addSidewalkWalkers(465, 237, 535, 237, 0.36, 18, seed++);
  addSidewalkWalkers(-1260, 112, -1160, 112, 0.28, 18, seed++);
  addSidewalkWalkers(460, 882, 580, 882, 0.28, 18, seed++);
  addSidewalkWalkers(120, -1210, 240, -1210, 0.28, 16, seed++);
  addSidewalkWalkers(1335, 668, 1505, 668, 0.26, 32, seed++);
  addSidewalkWalkers(-450, 1342, -190, 1342, 0.26, 38, seed++);
  addSidewalkWalkers(340, -1188, 620, -1188, 0.26, 38, seed++);

  const count = walkers.length;

  // Articulated 7-part realistic human geometry
  const headGeo = new THREE.SphereGeometry(0.115, 10, 10);
  const hairGeo = new THREE.SphereGeometry(0.122, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const torsoGeo = new THREE.CapsuleGeometry(0.14, 0.34, 4, 8);
  const limbMat = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.03 });
  const skinMat = new THREE.MeshStandardMaterial({ roughness: 0.68, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.04 });

  const armGeo = new THREE.CapsuleGeometry(0.05, 0.42, 4, 6);
  armGeo.translate(0, -0.22, 0);
  const legGeo = new THREE.CapsuleGeometry(0.068, 0.62, 4, 6);
  legGeo.translate(0, -0.34, 0);

  const headInst = new THREE.InstancedMesh(headGeo, skinMat, count);
  const hairInst = new THREE.InstancedMesh(hairGeo, hairMat, count);
  const torsoInst = new THREE.InstancedMesh(torsoGeo, limbMat, count);
  const armLInst = new THREE.InstancedMesh(armGeo, limbMat, count);
  const armRInst = new THREE.InstancedMesh(armGeo, limbMat, count);
  const legLInst = new THREE.InstancedMesh(legGeo, limbMat, count);
  const legRInst = new THREE.InstancedMesh(legGeo, limbMat, count);

  const allInst = [headInst, hairInst, torsoInst, armLInst, armRInst, legLInst, legRInst];
  allInst.forEach((inst) => {
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.frustumCulled = false;
    root.add(inst);
  });

  disposables.push(
    headGeo,
    hairGeo,
    torsoGeo,
    armGeo,
    legGeo,
    limbMat,
    skinMat,
    hairMat,
    ...allInst,
  );

  const skinTones = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0x5c3822, 0xffdbac];
  const hairTones = [0x1c1917, 0x3b2f2f, 0x78350f, 0x451a03, 0x27272a];
  const shirtColors = [
    0x1e293b, 0x334155, 0x991b1b, 0x1e3a8a, 0x065f46, 0xb45309, 0x475569,
    0xe2e8f0, 0x7c2d12, 0x0f766e,
  ];
  const pantColors = [0x0f172a, 0x1e293b, 0x292524, 0x334155, 0x1e3a5f, 0x3f3f46];

  for (let i = 0; i < count; i++) {
    _color.setHex(skinTones[i % skinTones.length]);
    headInst.setColorAt(i, _color);
    _color.setHex(hairTones[(i * 3) % hairTones.length]);
    hairInst.setColorAt(i, _color);
    const shirtHex = shirtColors[(i * 7) % shirtColors.length];
    _color.setHex(shirtHex);
    torsoInst.setColorAt(i, _color);
    armLInst.setColorAt(i, _color);
    armRInst.setColorAt(i, _color);
    _color.setHex(pantColors[(i * 5) % pantColors.length]);
    legLInst.setColorAt(i, _color);
    legRInst.setColorAt(i, _color);
  }
  allInst.forEach((inst) => {
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  });

  const headArr = headInst.instanceMatrix.array as Float32Array;
  const hairArr = hairInst.instanceMatrix.array as Float32Array;
  const torsoArr = torsoInst.instanceMatrix.array as Float32Array;
  const armLArr = armLInst.instanceMatrix.array as Float32Array;
  const armRArr = armRInst.instanceMatrix.array as Float32Array;
  const legLArr = legLInst.instanceMatrix.array as Float32Array;
  const legRArr = legRInst.instanceMatrix.array as Float32Array;

  let frameSlice = 0;
  const NEAR_WALKER_SQ = 320 * 320;
  const NEAR_HERO_SQ = 260 * 260;

  const updateCrowdInternal = (
    dt: number,
    elapsed: number,
    camX: number,
    camZ: number,
    forceAll: boolean,
  ) => {
    for (let h = 0; h < heroWalkers.length; h++) {
      const hw = heroWalkers[h];
      const hx = hw.root.position.x - camX;
      const hz = hw.root.position.z - camZ;
      const nearHero = forceAll || hx * hx + hz * hz < NEAR_HERO_SQ;
      hw.root.visible = forceAll || hx * hx + hz * hz < 450 * 450;
      if (!nearHero) continue;

      const hwDt = forceAll ? dt : Math.min(elapsed - hw.lastUpdate, 0.25);
      hw.lastUpdate = elapsed;
      hw.mixer.update(hwDt > 0 ? hwDt : dt);
      if (hw.stationary) {
        hw.root.rotation.y = hw.facingYaw + Math.sin(elapsed * 0.7 + hw.phase) * 0.08;
        continue;
      }
      const dx = hw.endX - hw.startX;
      const dz = hw.endZ - hw.startZ;
      const len = Math.max(Math.hypot(dx, dz), 0.1);
      hw.phase += (hw.speed * (hwDt > 0 ? hwDt : dt)) / len;
      const ping = hw.phase % 2;
      const forward = ping <= 1;
      const alpha = forward ? ping : 2 - ping;

      hw.root.position.set(hw.startX + dx * alpha, hw.y, hw.startZ + dz * alpha);
      hw.root.rotation.y = Math.atan2(forward ? dx : -dx, forward ? dz : -dz);
    }

    const slice = frameSlice & 3;
    frameSlice += 1;

    if (!forceAll && (frameSlice & 1) === 1) {
      return;
    }

    for (let i = 0; i < count; i++) {
      const w = walkers[i];
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const estX = w.x1 + dx * w.t - camX;
      const estZ = w.z1 + dz * w.t - camZ;
      const isNear = estX * estX + estZ * estZ < NEAR_WALKER_SQ;

      if (!forceAll && !isNear && (i & 3) !== slice) {
        continue;
      }

      const stepDt = forceAll ? dt : Math.min(elapsed - w.lastUpdate, 0.25);
      w.lastUpdate = elapsed;
      const segLen = Math.max(Math.hypot(dx, dz), 0.1);

      w.t += ((w.speed * (stepDt > 0 ? stepDt : dt)) / segLen) * w.dir;
      if (w.t >= 1) {
        w.t = 1;
        w.dir = -1;
      } else if (w.t <= 0) {
        w.t = 0;
        w.dir = 1;
      }

      const px = w.x1 + dx * w.t;
      const pz = w.z1 + dz * w.t;
      const yaw = Math.atan2(dx * w.dir, dz * w.dir);
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);

      const s = w.scale;
      const cycle = elapsed * w.strideFreq + w.phase;
      const swing = Math.sin(cycle) * 0.56;
      const bob = Math.abs(Math.sin(cycle)) * 0.035 * s;

      writePartMatrix(headArr, i, px, w.y + 1.60 * s + bob, pz, cosY, sinY, 0, s, s, s);
      writePartMatrix(hairArr, i, px, w.y + 1.62 * s + bob, pz, cosY, sinY, 0, s, s, s);
      writePartMatrix(
        torsoArr,
        i,
        px,
        w.y + 1.15 * s + bob,
        pz,
        cosY,
        sinY,
        0,
        1.18 * s,
        s,
        0.78 * s,
      );

      const armOff = 0.21 * s;
      writePartMatrix(
        armLArr,
        i,
        px + armOff * cosY,
        w.y + 1.38 * s + bob,
        pz - armOff * sinY,
        cosY,
        sinY,
        -swing * 0.8,
        s,
        s,
        s,
      );
      writePartMatrix(
        armRArr,
        i,
        px - armOff * cosY,
        w.y + 1.38 * s + bob,
        pz + armOff * sinY,
        cosY,
        sinY,
        swing * 0.8,
        s,
        s,
        s,
      );

      const legOff = 0.095 * s;
      writePartMatrix(
        legLArr,
        i,
        px + legOff * cosY,
        w.y + 0.82 * s + bob * 0.5,
        pz - legOff * sinY,
        cosY,
        sinY,
        swing,
        s,
        s,
        s,
      );
      writePartMatrix(
        legRArr,
        i,
        px - legOff * cosY,
        w.y + 0.82 * s + bob * 0.5,
        pz + legOff * sinY,
        cosY,
        sinY,
        -swing,
        s,
        s,
        s,
      );
    }

    for (let k = 0; k < allInst.length; k++) {
      allInst[k].instanceMatrix.needsUpdate = true;
    }
  };

  updateCrowdInternal(0.016, 0, -700, 0, true);

  return {
    root,
    totalPeopleCount: heroWalkers.length + count,
    update: (dt: number, elapsed: number, camX: number, camZ: number) =>
      updateCrowdInternal(dt, elapsed, camX, camZ, false),
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
