import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  angleDelta,
  clamp,
  damp,
  rng,
} from './openWorldGeo';
import type {
  DynamicObstacleProvider,
  OpenWorldStateHandle,
  ProjectedRoad,
} from './openWorldState';
import { SAVED_GARAGE_CONFIG } from './worldLayout';

export type CarModelKey =
  | 'sedan'
  | 'sedan-sports'
  | 'hatchback-sports'
  | 'police'
  | 'suv'
  | 'suv-luxury'
  | 'taxi'
  | 'van';

const ALL_CAR_MODELS: readonly CarModelKey[] = [
  'sedan',
  'sedan-sports',
  'hatchback-sports',
  'police',
  'suv',
  'suv-luxury',
  'taxi',
  'van',
];

const CIVILIAN_CAR_MODELS: readonly CarModelKey[] = [
  'sedan',
  'sedan-sports',
  'hatchback-sports',
  'suv',
  'suv-luxury',
  'taxi',
  'van',
];

interface CarHandlingSpec {
  label: string;
  maxFwd: number;
  maxRev: number;
  accel: number;
  brakeDecel: number;
  steerMax: number;
  grip: number;
  rollFactor: number;
  pitchFactor: number;
  camDist: number;
}

const CAR_SPECS: Record<CarModelKey, CarHandlingSpec> = {
  sedan: {
    label: 'Sedan',
    maxFwd: 34,
    maxRev: 13,
    accel: 10.5,
    brakeDecel: 22,
    steerMax: 0.62,
    grip: 7.5,
    rollFactor: 0.045,
    pitchFactor: 0.028,
    camDist: 8.9,
  },
  'sedan-sports': {
    label: 'Sports Coupe',
    maxFwd: 44,
    maxRev: 15,
    accel: 14.5,
    brakeDecel: 26,
    steerMax: 0.65,
    grip: 9.2,
    rollFactor: 0.032,
    pitchFactor: 0.022,
    camDist: 8.6,
  },
  'hatchback-sports': {
    label: 'Hot Hatch',
    maxFwd: 38,
    maxRev: 14,
    accel: 12.8,
    brakeDecel: 24,
    steerMax: 0.68,
    grip: 8.6,
    rollFactor: 0.038,
    pitchFactor: 0.025,
    camDist: 8.4,
  },
  police: {
    label: 'Police Cruiser',
    maxFwd: 41,
    maxRev: 15,
    accel: 13.5,
    brakeDecel: 25,
    steerMax: 0.64,
    grip: 8.8,
    rollFactor: 0.036,
    pitchFactor: 0.024,
    camDist: 9.2,
  },
  suv: {
    label: 'City SUV',
    maxFwd: 32,
    maxRev: 12,
    accel: 9.5,
    brakeDecel: 20,
    steerMax: 0.58,
    grip: 6.8,
    rollFactor: 0.06,
    pitchFactor: 0.034,
    camDist: 9.8,
  },
  'suv-luxury': {
    label: 'Luxury SUV',
    maxFwd: 36,
    maxRev: 13,
    accel: 11.2,
    brakeDecel: 22,
    steerMax: 0.58,
    grip: 7.4,
    rollFactor: 0.05,
    pitchFactor: 0.03,
    camDist: 9.8,
  },
  taxi: {
    label: 'City Taxi',
    maxFwd: 33,
    maxRev: 13,
    accel: 10.2,
    brakeDecel: 21,
    steerMax: 0.62,
    grip: 7.2,
    rollFactor: 0.048,
    pitchFactor: 0.03,
    camDist: 8.9,
  },
  van: {
    label: 'Cargo Van',
    maxFwd: 27,
    maxRev: 11,
    accel: 7.8,
    brakeDecel: 18,
    steerMax: 0.54,
    grip: 5.8,
    rollFactor: 0.068,
    pitchFactor: 0.038,
    camDist: 10.5,
  },
};

const BODY_SCALE = new THREE.Vector3(1.72, 1.44, 2.16);
const WHEEL_SCALE = 1.44;

interface ParsedWheel {
  name: string;
  geometry: THREE.BufferGeometry;
  position: THREE.Vector3;
  radius: number;
}

interface ParsedCarAsset {
  type: CarModelKey;
  body: THREE.BufferGeometry;
  wheels: ParsedWheel[];
  mergedGeometry: THREE.BufferGeometry;
  material: THREE.Material;
  wheelRadius: number;
  minWheelBottomY: number;
}

interface LoadedCharacterAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  nativeHeight: number;
}

export interface TouchControlInput {
  moveX: number; // -1..1 (strafe/steer)
  moveY: number; // -1..1 (+1 forward/throttle, -1 back/reverse)
  sprint: boolean;
  jump: boolean;
  brake: boolean;
  boost: boolean;
}

export interface PlayerActorStatus {
  inVehicle: boolean;
  nearVehicle: boolean;
  vehicleLabel: string;
  speedKmh: number;
  x: number;
  z: number;
  yaw: number;
}

export interface TrafficDotInfo {
  x: number;
  z: number;
  yaw: number;
  isPolice: boolean;
}

export interface OpenWorldActorsHandle {
  root: THREE.Group;
  peopleCount: number;
  update: (
    dt: number,
    elapsed: number,
    mode: 'garage' | 'play' | 'freecam',
    camera: THREE.PerspectiveCamera,
    keys: Record<string, boolean>,
    touch: TouchControlInput,
  ) => void;
  setActiveCameraPose: (out: {
    x: number;
    z: number;
    camX: number;
    camZ: number;
    yaw: number;
  }, camera: THREE.PerspectiveCamera) => void;
  enterOrExitVehicle: () => void;
  summonCarNearPlayer: () => void;
  teleportPlayer: (x: number, z: number, yaw?: number) => void;
  getPlayerStatus: () => PlayerActorStatus;
  getTrafficPositions: () => readonly TrafficDotInfo[];
  getFocusPoint: () => { x: number; z: number };
  dispose: () => void;
}


function findClip(animations: THREE.AnimationClip[], target: string): THREE.AnimationClip | null {
  const lower = target.toLowerCase();
  const exact = animations.find((a) => a.name.toLowerCase() === lower);
  if (exact) return exact;
  return animations.find((a) => a.name.toLowerCase().includes(lower)) ?? null;
}

interface DrivableCarInstance {
  type: CarModelKey;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  frontLeftPivot: THREE.Group;
  frontRightPivot: THREE.Group;
  wheelMeshes: THREE.Mesh[];
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  lateralSlip: number;
  steerAngle: number;
  wheelSpin: number;
  pitch: number;
  roll: number;
  fx: number;
  fz: number;
}

function buildDrivableCar(asset: ParsedCarAsset): DrivableCarInstance {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const bodyMesh = new THREE.Mesh(asset.body, asset.material);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  // Lift so tire bottoms touch y = 0 cleanly
  const groundOffset = -asset.minWheelBottomY;
  bodyMesh.position.y = groundOffset;
  bodyPivot.add(bodyMesh);

  const frontLeftPivot = new THREE.Group();
  const frontRightPivot = new THREE.Group();
  const wheelMeshes: THREE.Mesh[] = [];

  for (const w of asset.wheels) {
    const wm = new THREE.Mesh(w.geometry, asset.material);
    wm.castShadow = true;
    wm.receiveShadow = true;
    wheelMeshes.push(wm);

    if (w.name.includes('front') && w.name.includes('left')) {
      frontLeftPivot.position.set(w.position.x, w.position.y + groundOffset, w.position.z);
      frontLeftPivot.add(wm);
      bodyPivot.add(frontLeftPivot);
    } else if (w.name.includes('front') && w.name.includes('right')) {
      frontRightPivot.position.set(w.position.x, w.position.y + groundOffset, w.position.z);
      frontRightPivot.add(wm);
      bodyPivot.add(frontRightPivot);
    } else {
      wm.position.set(w.position.x, w.position.y + groundOffset, w.position.z);
      bodyPivot.add(wm);
    }
  }

  return {
    type: asset.type,
    root,
    bodyPivot,
    frontLeftPivot,
    frontRightPivot,
    wheelMeshes,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    speed: 0,
    lateralSlip: 0,
    steerAngle: 0,
    wheelSpin: 0,
    pitch: 0,
    roll: 0,
    fx: 0,
    fz: -1,
  };
}

function buildAnimatedCharacterRig(
  asset: LoadedCharacterAsset,
  heightMeters = 1.75,
  tintHex?: string,
): {
  root: THREE.Group;
  body: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  actions: Partial<Record<'idle' | 'walk' | 'run', THREE.AnimationAction>>;
} {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const model = SkeletonUtils.clone(asset.scene) as THREE.Group;
  const s = heightMeters / Math.max(asset.nativeHeight, 0.5);
  model.scale.setScalar(s);
  // OpenWorld glTF characters face +Z natively -> rotate PI so yaw=0 faces -Z
  model.rotation.y = Math.PI;

  const tint = tintHex ? new THREE.Color(tintHex) : null;
  const clonedMats = new Map<THREE.Material, THREE.Material>();

  model.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    if (mesh.geometry) {
      mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.6);
    }
    if (tint && !Array.isArray(mesh.material) && mesh.material) {
      const m = mesh.material as THREE.MeshStandardMaterial;
      if (/top|bottom|tailored|casual|suit|shirt|pants/i.test(m.name || '')) {
        let copy = clonedMats.get(m);
        if (!copy) {
          const nm = m.clone();
          if (nm.map) nm.color.copy(tint).lerp(new THREE.Color(0xffffff), 0.35);
          else nm.color.copy(tint);
          clonedMats.set(m, nm);
          copy = nm;
        }
        mesh.material = copy;
      }
    }
  });

  body.add(model);

  const mixer = new THREE.AnimationMixer(model);
  const actions: Partial<Record<'idle' | 'walk' | 'run', THREE.AnimationAction>> = {};
  const idleClip = findClip(asset.animations, 'Idle') ?? asset.animations[0];
  const walkClip = findClip(asset.animations, 'Walk') ?? idleClip;
  const runClip = findClip(asset.animations, 'Run') ?? findClip(asset.animations, 'Jog') ?? walkClip;

  if (idleClip) {
    const a = mixer.clipAction(idleClip);
    a.play();
    a.setEffectiveWeight(1);
    actions.idle = a;
  }
  if (walkClip) {
    const a = mixer.clipAction(walkClip);
    a.play();
    a.setEffectiveWeight(0);
    actions.walk = a;
  }
  if (runClip) {
    const a = mixer.clipAction(runClip);
    a.play();
    a.setEffectiveWeight(0);
    actions.run = a;
  }

  return { root, body, mixer, actions };
}

interface TrafficCarAgent {
  type: CarModelKey;
  road: ProjectedRoad;
  k: number;
  dir: 1 | -1;
  s: number;
  x: number;
  y: number;
  z: number;
  fx: number;
  fz: number;
  speed: number;
  cruise: number;
  stun: number;
  dead: boolean;
}

interface SidewalkPedestrian {
  rig: ReturnType<typeof buildAnimatedCharacterRig>;
  road: ProjectedRoad;
  k: number;
  dir: 1 | -1;
  s: number;
  side: 1 | -1;
  speed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

function nodeKey(x: number, z: number): string {
  return `${Math.round(x * 2)}_${Math.round(z * 2)}`;
}

export async function createOpenWorldActors(options: {
  worldState: OpenWorldStateHandle;
  maxAnisotropy: number;
  isIOS: boolean;
  isMobile: boolean;
  isSoftwareGl: boolean;
  domElement: HTMLElement;
}): Promise<OpenWorldActorsHandle> {
  const { worldState, maxAnisotropy, isIOS, isMobile, isSoftwareGl, domElement } = options;
  const root = new THREE.Group();
  root.name = 'OpenWorldActorsRoot';

  const loader = new GLTFLoader();
  const aniso = isIOS ? 1 : Math.min(maxAnisotropy, isMobile ? 2 : 4);
  const ownedDisposables: Array<{ dispose: () => void }> = [];

  // 1. Load Human Character GLBs (man.glb + woman.glb)
  const loadCharAsset = async (file: string): Promise<LoadedCharacterAsset | null> => {
    try {
      const gltf = await loader.loadAsync(`/openworld/characters/${file}`);
      gltf.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const nativeHeight = Math.max(0.5, box.max.y - box.min.y);
      gltf.scene.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const m = obj as THREE.Mesh;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (!mat) continue;
          const std = mat as THREE.MeshStandardMaterial;
          std.envMapIntensity = 0.45;
          if (std.transparent) {
            std.transparent = false;
            std.alphaTest = 0.4;
            std.depthWrite = true;
          }
          if (std.map) std.map.anisotropy = aniso;
          if (std.normalMap) std.normalMap.anisotropy = aniso;
        }
      });
      return {
        scene: gltf.scene,
        animations: gltf.animations,
        nativeHeight,
      };
    } catch {
      return null;
    }
  };

  // 2. Load Vehicle GLBs (/openworld/vehicles/*.glb)
  const loadCarAsset = async (type: CarModelKey): Promise<ParsedCarAsset | null> => {
    try {
      const gltf = await loader.loadAsync(`/openworld/vehicles/${type}.glb`);
      gltf.scene.updateMatrixWorld(true);
      const wheels: ParsedWheel[] = [];
      const bodyParts: THREE.BufferGeometry[] = [];
      let sharedMat: THREE.Material | null = null;

      gltf.scene.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const m = obj as THREE.Mesh;
        if (!sharedMat) {
          sharedMat = Array.isArray(m.material) ? m.material[0] : m.material;
          if (sharedMat) {
            const std = sharedMat as THREE.MeshStandardMaterial;
            std.envMapIntensity = 0.72;
            std.roughness = Math.min(std.roughness ?? 0.55, 0.58);
            if (std.map) std.map.anisotropy = aniso;
            ownedDisposables.push(std);
          }
        }
        const geo = m.geometry.clone();
        if (m.name.startsWith('wheel')) {
          const isRoadWheel = /-(left|right)$/.test(m.name);
          geo.scale(isRoadWheel ? 0.82 : WHEEL_SCALE, WHEEL_SCALE, WHEEL_SCALE);
          const worldPos = m.getWorldPosition(new THREE.Vector3()).multiply(BODY_SCALE);
          geo.computeBoundingBox();
          const c = geo.boundingBox!.getCenter(new THREE.Vector3());
          geo.translate(-c.x, -c.y, -c.z);
          worldPos.add(c);
          geo.computeBoundingBox();
          const posAttr = geo.attributes.position;
          let radius = 0.42;
          for (let i = 0; i < posAttr.count; i++) {
            const r = Math.hypot(posAttr.getY(i), posAttr.getZ(i));
            if (r > radius) radius = r;
          }
          wheels.push({ name: m.name, geometry: geo, position: worldPos, radius });
          ownedDisposables.push(geo);
        } else {
          geo.applyMatrix4(m.matrixWorld);
          geo.scale(BODY_SCALE.x, BODY_SCALE.y, BODY_SCALE.z);
          const nonIdx = geo.index ? geo.toNonIndexed() : geo;
          if (nonIdx !== geo) geo.dispose();
          bodyParts.push(nonIdx);
        }
      });

      if (!bodyParts.length || !sharedMat) return null;
      const body = bodyParts.length > 1 ? mergeGeometries(bodyParts, false) : bodyParts[0];
      if (!body) return null;
      if (bodyParts.length > 1) {
        bodyParts.forEach((g) => g.dispose());
      }
      body.computeBoundingBox();
      ownedDisposables.push(body);

      // Fit wheel lateral offset cleanly inside wheel arches
      const halfWidth = (body.boundingBox!.max.x - body.boundingBox!.min.x) * 0.5;
      let minWheelBottomY = 0;
      let firstWheel = true;
      let wheelRadius = 0.43;
      for (const w of wheels) {
        w.geometry.computeBoundingBox();
        if (/-(left|right)$/.test(w.name)) {
          const sign = Math.sign(w.position.x) || (w.name.includes('right') ? 1 : -1);
          const tireHalfW = (w.geometry.boundingBox!.max.x - w.geometry.boundingBox!.min.x) * 0.5;
          w.position.x = sign * Math.max(0.68, halfWidth - tireHalfW * 0.85);
        }
        const bot = w.position.y + w.geometry.boundingBox!.min.y;
        if (firstWheel || bot < minWheelBottomY) {
          minWheelBottomY = bot;
          firstWheel = false;
        }
        wheelRadius = Math.max(wheelRadius, w.radius);
      }

      // Merged geometry for high-FPS instanced traffic rendering (local +Z / -Z aligned cleanly: glTF car faces -Z/check!)
      // NOTE: Kenney Car Kit models face +Z natively -> let's rotate merged & drivable root or check axis.
      // Let's inspect vertices: in Kenney Car Kit / vehicles.js, cars face +Z locally so rotating by PI faces -Z when yaw=0!
      const mergeList: THREE.BufferGeometry[] = [body.index ? body.toNonIndexed() : body.clone()];
      for (const w of wheels) {
        const wg = w.geometry.clone();
        wg.translate(w.position.x, w.position.y - minWheelBottomY, w.position.z);
        mergeList.push(wg.index ? wg.toNonIndexed() : wg);
        if (wg !== mergeList[mergeList.length - 1]) wg.dispose();
      }
      mergeList[0].translate(0, -minWheelBottomY, 0);
      const mergedGeometry = mergeGeometries(mergeList, false) || body.clone();
      mergeList.forEach((g) => g.dispose());
      // Rotate car model PI so local forward is -Z when yaw = 0 (matches our forward = (-sin(yaw), -cos(yaw)))
      mergedGeometry.rotateY(Math.PI);
      ownedDisposables.push(mergedGeometry);

      return {
        type,
        body,
        wheels,
        mergedGeometry,
        material: sharedMat,
        wheelRadius,
        minWheelBottomY,
      };
    } catch {
      return null;
    }
  };

  const [manAsset, womanAsset, ...carResults] = await Promise.all([
    loadCharAsset('man.glb'),
    loadCharAsset('woman.glb'),
    ...ALL_CAR_MODELS.map((t) => loadCarAsset(t)),
  ]);

  const carAssets = new Map<CarModelKey, ParsedCarAsset>();
  carResults.forEach((asset) => {
    if (asset) carAssets.set(asset.type, asset);
  });

  // Ensure drivable cars face -Z at yaw = 0 cleanly by rotating bodyPivot.rotation.y = Math.PI
  const createOrientedCar = (type: CarModelKey, x: number, z: number, yaw: number): DrivableCarInstance | null => {
    const asset = carAssets.get(type) ?? carAssets.get('sedan-sports') ?? carAssets.values().next().value;
    if (!asset) return null;
    const car = buildDrivableCar(asset);
    car.bodyPivot.rotation.y = Math.PI;
    car.x = x;
    car.z = z;
    car.y = worldState.groundAt(x, z);
    car.yaw = yaw;
    car.fx = -Math.sin(yaw);
    car.fz = -Math.cos(yaw);
    car.root.position.set(x, car.y, z);
    car.root.rotation.y = yaw;
    root.add(car.root);
    return car;
  };

  // ==========================================================================
  // PLAYER HUMAN (HIDDEN IN GARAGE LOBBY; SPAWNS ON STREET WHEN PRESSING START)
  // ==========================================================================
  if (!manAsset) {
    throw new Error('Failed to load open-world character GLB (/openworld/characters/man.glb)');
  }
  const outsidePt = SAVED_GARAGE_CONFIG.spawnOutside;
  const isNearGarageCompound = (x: number, z: number, pad = 28): boolean => {
    const b = SAVED_GARAGE_CONFIG.clearBounds;
    return (
      x >= b.minX - pad &&
      x <= b.maxX + pad &&
      z >= b.minZ - pad &&
      z <= b.maxZ + pad
    );
  };

  const playerRig = buildAnimatedCharacterRig(manAsset, 1.82);
  playerRig.root.visible = false;
  root.add(playerRig.root);

  const playerState: {
    x: number;
    y: number;
    z: number;
    vy: number;
    yaw: number;
    speed: number;
    grounded: boolean;
    wIdle: number;
    wWalk: number;
    wRun: number;
    camYaw: number;
    camPitch: number;
    camDist: number;
    lookIdleT: number;
  } = {
    x: outsidePt.x,
    y: worldState.groundAt(outsidePt.x, outsidePt.z),
    z: outsidePt.z,
    vy: 0,
    yaw: Math.PI,
    speed: 0,
    grounded: true,
    wIdle: 1,
    wWalk: 0,
    wRun: 0,
    camYaw: Math.PI,
    camPitch: 0.22,
    camDist: 6.2,
    lookIdleT: 0,
  };
  playerRig.root.position.set(playerState.x, playerState.y, playerState.z);
  playerRig.root.rotation.y = playerState.yaw;

  // Existing open-world vehicles placed on city streets strictly outside & clear of the garage compound
  const parkedCars: DrivableCarInstance[] = [];
  const mainRoad = worldState.nearestRoad(outsidePt.x - 14, outsidePt.z - 8, 90);
  const mainCarX = mainRoad && !isNearGarageCompound(mainRoad.x, mainRoad.z, 34) ? mainRoad.x : outsidePt.x - 14;
  const mainCarZ = mainRoad && !isNearGarageCompound(mainRoad.x, mainRoad.z, 34) ? mainRoad.z : outsidePt.z;
  const mainCar = createOrientedCar('sedan-sports', mainCarX, mainCarZ, -Math.PI * 0.5);
  if (mainCar) parkedCars.push(mainCar);

  const extraParkedSpecs: Array<{ type: CarModelKey; x: number; z: number; yaw: number }> = [
    { type: 'suv-luxury', x: -162, z: 24, yaw: Math.PI * 0.5 },
    { type: 'taxi', x: 68, z: 96, yaw: -Math.PI * 0.5 },
    { type: 'hatchback-sports', x: 240, z: 210, yaw: 0 },
  ];
  for (const ps of extraParkedSpecs) {
    const rHit = worldState.nearestRoad(ps.x, ps.z, 80);
    const px = rHit ? rHit.x : ps.x;
    const pz = rHit ? rHit.z : ps.z;
    if (isNearGarageCompound(px, pz, 34)) continue;
    const pc = createOrientedCar(ps.type, px, pz, ps.yaw);
    if (pc) parkedCars.push(pc);
  }

  let activeVehicle: DrivableCarInstance | null = null;

  // Register player + parked cars as obstacle circles for traffic/pedestrians
  const parkedObstacle: DynamicObstacleProvider = {
    circles: () => {
      const list: Array<{ x: number; z: number; r: number }> = [];
      for (const c of parkedCars) {
        if (c === activeVehicle) continue;
        list.push(
          { x: c.x + c.fx * 1.48, z: c.z + c.fz * 1.48, r: 1.32 },
          { x: c.x - c.fx * 1.48, z: c.z - c.fz * 1.48, r: 1.32 },
        );
      }
      return list;
    },
  };
  worldState.addObstacle(parkedObstacle);

  // ==========================================================================
  // LIVE DRIVING AI TRAFFIC SYSTEM (ON REAL OPEN-WORLD ROADS)
  // ==========================================================================
  const MAX_TRAFFIC = isIOS ? 14 : isMobile ? 18 : 24;
  const trafficCars: TrafficCarAgent[] = [];
  const trafficInstances = new Map<CarModelKey, THREE.InstancedMesh>();
  const trafficRand = rng(202612);
  let trafficSpawnTimer = 0;

  for (const type of ALL_CAR_MODELS) {
    const asset = carAssets.get(type);
    if (!asset) continue;
    const im = new THREE.InstancedMesh(asset.mergedGeometry, asset.material, MAX_TRAFFIC);
    im.count = 0;
    im.castShadow = !isSoftwareGl && !isIOS;
    im.receiveShadow = true;
    im.frustumCulled = false;
    root.add(im);
    trafficInstances.set(type, im);
    ownedDisposables.push(im);
  }

  const trafficObstacle: DynamicObstacleProvider = {
    circles: () => {
      const list: Array<{ x: number; z: number; r: number }> = [];
      for (let i = 0; i < trafficCars.length; i++) {
        const c = trafficCars[i];
        list.push(
          { x: c.x + c.fx * 1.52, z: c.z + c.fz * 1.52, r: 1.24 },
          { x: c.x - c.fx * 1.52, z: c.z - c.fz * 1.52, r: 1.24 },
        );
      }
      return list;
    },
  };
  worldState.addObstacle(trafficObstacle);

  // Build spatial node map for road junctions around current nearby roads
  const roadNodeMap = new Map<string, Array<{ road: ProjectedRoad; k: number }>>();
  let roadCacheFocusX = Number.NaN;
  let roadCacheFocusZ = Number.NaN;
  let cachedRoads: ProjectedRoad[] = [];

  const refreshNearbyRoadGraph = (fx: number, fz: number) => {
    if (Math.hypot(fx - roadCacheFocusX, fz - roadCacheFocusZ) < 95 && cachedRoads.length > 0) {
      return;
    }
    roadCacheFocusX = fx;
    roadCacheFocusZ = fz;
    cachedRoads = worldState.getCarRoadsNear(fx, fz, 360);
    roadNodeMap.clear();
    for (let ri = 0; ri < cachedRoads.length; ri++) {
      const r = cachedRoads[ri];
      for (let k = 0; k < r.p.length; k++) {
        const key = nodeKey(r.p[k][0], r.p[k][1]);
        let arr = roadNodeMap.get(key);
        if (!arr) {
          arr = [];
          roadNodeMap.set(key, arr);
        }
        arr.push({ road: r, k });
      }
    }
  };

  const segOf = (c: TrafficCarAgent) => {
    const a = c.road.p[c.k];
    const b = c.road.p[c.k + c.dir];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1e-5;
    return { a, b, tx: dx / len, tz: dz / len, len };
  };

  const placeTrafficCar = (c: TrafficCarAgent, dt: number, snap: boolean) => {
    const seg = segOf(c);
    const laneOffset = c.road.hw * 0.48; // keep cleanly inside right lane
    const targetX = seg.a[0] + seg.tx * c.s - seg.tz * laneOffset;
    const targetZ = seg.a[1] + seg.tz * c.s + seg.tx * laneOffset;
    if (snap) {
      c.x = targetX;
      c.z = targetZ;
      c.fx = seg.tx;
      c.fz = seg.tz;
    } else {
      c.x = damp(c.x, targetX, 9, dt);
      c.z = damp(c.z, targetZ, 9, dt);
      const curYaw = Math.atan2(-c.fx, -c.fz);
      const tgtYaw = Math.atan2(-seg.tx, -seg.tz);
      const ny = curYaw + angleDelta(curYaw, tgtYaw) * (1 - Math.exp(-8 * dt));
      c.fx = -Math.sin(ny);
      c.fz = -Math.cos(ny);
    }
    c.y = worldState.groundAt(c.x, c.z);
  };

  const spawnTrafficCar = (fx: number, fz: number, allowClose: boolean) => {
    refreshNearbyRoadGraph(fx, fz);
    if (!cachedRoads.length) return;
    const minD = allowClose ? 24 : 52;
    const maxD = 260;

    for (let tries = 0; tries < 14; tries++) {
      const road = cachedRoads[Math.floor(trafficRand() * cachedRoads.length)];
      if (!road || road.p.length < 2) continue;
      const k = Math.floor(trafficRand() * (road.p.length - 1));
      const a = road.p[k];
      const b = road.p[k + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 10) continue;
      const s = 3 + trafficRand() * (len - 6);
      const x = a[0] + ((b[0] - a[0]) * s) / len;
      const z = a[1] + ((b[1] - a[1]) * s) / len;
      if (isNearGarageCompound(x, z, 42)) continue;
      const dist = Math.hypot(x - fx, z - fz);
      if (dist < minD || dist > maxD) continue;
      if (trafficCars.some((c) => Math.hypot(c.x - x, c.z - z) < 22)) continue;
      if (parkedCars.some((p) => Math.hypot(p.x - x, p.z - z) < 16)) continue;

      const policeCount = trafficCars.filter((c) => c.type === 'police').length;
      const type: CarModelKey =
        policeCount < 2 && carAssets.has('police')
          ? 'police'
          : CIVILIAN_CAR_MODELS[Math.floor(trafficRand() * CIVILIAN_CAR_MODELS.length)];
      if (!carAssets.has(type)) continue;

      const dir: 1 | -1 = road.ow ? 1 : trafficRand() < 0.5 ? 1 : -1;
      const baseCruise = road.t === 'primary' || road.t === 'secondary' ? 14.5 : 10.8;
      const car: TrafficCarAgent = {
        type,
        road,
        k: dir > 0 ? k : k + 1,
        dir,
        s: dir > 0 ? s : len - s,
        x,
        y: 0,
        z,
        fx: 0,
        fz: -1,
        speed: baseCruise * 0.75,
        cruise: baseCruise * (0.85 + trafficRand() * 0.25),
        stun: 0,
        dead: false,
      };
      placeTrafficCar(car, 0.016, true);
      trafficCars.push(car);
      return;
    }
  };

  // Pre-seed live driving cars right around city & Garage street so streets are immediately alive!
  refreshNearbyRoadGraph(outsidePt.x, outsidePt.z);
  for (let i = 0; i < Math.min(MAX_TRAFFIC, 14); i++) {
    spawnTrafficCar(outsidePt.x, outsidePt.z, true);
  }

  // ==========================================================================
  // LIVE ANIMATED SIDEWALK PEDESTRIANS
  // ==========================================================================
  const MAX_PEDS = isIOS ? 8 : isMobile ? 12 : 16;
  const pedRand = rng(90421);
  const PED_TINTS = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#e2e8f0'];
  const peds: SidewalkPedestrian[] = [];

  for (let i = 0; i < MAX_PEDS; i++) {
    if (!cachedRoads.length) break;
    const road = cachedRoads[Math.floor(pedRand() * cachedRoads.length)];
    if (!road || road.p.length < 2) continue;
    const k = Math.floor(pedRand() * (road.p.length - 1));
    const a = road.p[k];
    const b = road.p[k + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 8) continue;
    const side: 1 | -1 = pedRand() < 0.5 ? 1 : -1;
    const dir: 1 | -1 = pedRand() < 0.5 ? 1 : -1;
    const s = pedRand() * len;
    const tx = (b[0] - a[0]) / len;
    const tz = (b[1] - a[1]) / len;
    const swOffset = road.hw + 1.5;
    const px = a[0] + tx * s - tz * swOffset * side;
    const pz = a[1] + tz * s + tx * swOffset * side;
    if (isNearGarageCompound(px, pz, 48)) continue;
    const asset = (i % 2 === 0 ? manAsset : womanAsset) ?? manAsset;
    if (!asset) continue;
    const rig = buildAnimatedCharacterRig(asset, 1.7 + pedRand() * 0.12, PED_TINTS[i % PED_TINTS.length]);
    rig.root.position.set(px, worldState.groundAt(px, pz), pz);
    if (rig.actions.walk) {
      rig.actions.walk.setEffectiveWeight(1);
      rig.actions.idle?.setEffectiveWeight(0);
    }
    root.add(rig.root);
    peds.push({
      rig,
      road,
      k: dir > 0 ? k : k + 1,
      dir,
      s: dir > 0 ? s : len - s,
      side,
      speed: 1.35 + pedRand() * 0.55,
      x: px,
      y: worldState.groundAt(px, pz),
      z: pz,
      yaw: Math.atan2(-tx * dir, -tz * dir),
    });
  }

  // ==========================================================================
  // POINTER CAMERA LOOK / ZOOM FOR PLAY MODE (DOES NOT BLOCK HUD BUTTONS)
  // ==========================================================================
  let lookPointerId: number | null = null;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let currentMode: 'garage' | 'play' | 'freecam' = 'garage';

  const onPointerDown = (e: PointerEvent) => {
    if (currentMode !== 'play' || lookPointerId !== null) return;
    lookPointerId = e.pointerId;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  };

  const onPointerMove = (e: PointerEvent) => {
    if (currentMode !== 'play' || e.pointerId !== lookPointerId) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    playerState.camYaw -= dx * 0.0055;
    playerState.camPitch = clamp(playerState.camPitch + dy * 0.0045, -0.15, 1.15);
    playerState.lookIdleT = 2.0;
  };

  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerId === lookPointerId) {
      lookPointerId = null;
    }
  };

  const onWheel = (e: WheelEvent) => {
    if (currentMode !== 'play') return;
    playerState.camDist = clamp(playerState.camDist + e.deltaY * 0.006, 3.0, 18.0);
  };

  domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  domElement.addEventListener('wheel', onWheel, { passive: true });

  // Reusable math objects (zero per-frame heap allocations)
  const _mat = new THREE.Matrix4();
  const _quat = new THREE.Quaternion();
  const _pos = new THREE.Vector3();
  const _scale = new THREE.Vector3(1, 1, 1);
  const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _lookVec = new THREE.Vector3();
  const _camTargetPos = new THREE.Vector3();
  const trafficDots: TrafficDotInfo[] = [];

  const updateTraffic = (dt: number, fx: number, fz: number) => {
    // Despawn far cars
    for (let i = trafficCars.length - 1; i >= 0; i--) {
      const c = trafficCars[i];
      if (c.dead || Math.hypot(c.x - fx, c.z - fz) > 360) {
        trafficCars.splice(i, 1);
      }
    }

    trafficSpawnTimer -= dt;
    if (trafficSpawnTimer <= 0 && trafficCars.length < MAX_TRAFFIC) {
      trafficSpawnTimer = trafficCars.length < MAX_TRAFFIC * 0.5 ? 0.08 : 0.45;
      spawnTrafficCar(fx, fz, false);
    }

    for (let i = 0; i < trafficCars.length; i++) {
      const c = trafficCars[i];
      let targetSpeed = c.cruise;
      if (c.stun > 0) {
        c.stun -= dt;
        targetSpeed = 0;
      }

      // Gap check against other traffic cars, player, and player's vehicle
      let minGap = Infinity;
      const testGap = (ox: number, oz: number, lenPad: number) => {
        const rx = ox - c.x;
        const rz = oz - c.z;
        const along = rx * c.fx + rz * c.fz;
        const lat = Math.abs(rx * c.fz - rz * c.fx);
        if (along > 0 && along < 48 && lat < 2.6) {
          minGap = Math.min(minGap, along - lenPad);
        }
      };

      for (let j = 0; j < trafficCars.length; j++) {
        if (i !== j) testGap(trafficCars[j].x, trafficCars[j].z, 5.8);
      }
      if (activeVehicle) {
        testGap(activeVehicle.x, activeVehicle.z, 5.8);
      } else if (currentMode === 'play') {
        testGap(playerState.x, playerState.z, 2.8);
      }
      for (const pc of parkedCars) {
        if (pc !== activeVehicle) testGap(pc.x, pc.z, 5.8);
      }

      if (minGap < 22) {
        targetSpeed = Math.min(targetSpeed, Math.max(0, (minGap - 3.2) * 0.9));
      }

      const accelRate = c.speed < targetSpeed ? 3.2 : 8.5;
      c.speed = damp(c.speed, targetSpeed, accelRate, dt);
      const stepDist = Math.max(0, c.speed * dt);
      c.s += stepDist;

      let guard = 0;
      while (guard++ < 4) {
        const seg = segOf(c);
        if (c.s < seg.len) break;
        c.s -= seg.len;
        const nextIdx = c.k + c.dir;
        const pt = c.road.p[nextIdx];
        const candidates: Array<{ road: ProjectedRoad; k: number; d: 1 | -1 }> = [];
        const nodeEntries = roadNodeMap.get(nodeKey(pt[0], pt[1])) ?? [];

        for (const ent of nodeEntries) {
          for (const d of [1, -1] as const) {
            const n = ent.k + d;
            if (n < 0 || n >= ent.road.p.length) continue;
            if (ent.road.ow && d < 0) continue;
            if (ent.road === c.road && ent.k === nextIdx && d === -c.dir) continue;
            const dx = ent.road.p[n][0] - ent.road.p[ent.k][0];
            const dz = ent.road.p[n][1] - ent.road.p[ent.k][1];
            const dl = Math.hypot(dx, dz) || 1;
            const dot = (dx * c.fx + dz * c.fz) / dl;
            if (dot < -0.55) continue;
            candidates.push({ road: ent.road, k: ent.k, d });
          }
        }

        if (candidates.length > 0) {
          const pick = candidates[Math.floor(trafficRand() * candidates.length)];
          c.road = pick.road;
          c.k = pick.k;
          c.dir = pick.d;
        } else {
          // Dead end: smoothly reverse on two-way street or mark dead for respawn
          if (c.road.ow || nextIdx + c.dir < 0 || nextIdx + c.dir >= c.road.p.length) {
            if (c.road.ow) {
              c.dead = true;
              break;
            }
            c.k = nextIdx;
            c.dir = (c.dir === 1 ? -1 : 1) as 1 | -1;
            c.speed = 0;
          } else {
            c.k = nextIdx;
          }
        }
      }

      if (!c.dead) {
        placeTrafficCar(c, dt, false);
      }
    }

    // Write InstancedMesh transforms & refresh minimap traffic list
    const counts = new Map<CarModelKey, number>();
    trafficDots.length = 0;

    for (let i = 0; i < trafficCars.length; i++) {
      const c = trafficCars[i];
      if (c.dead) continue;
      // Never show traffic cars inside or beside the garage compound during showcase
      if (currentMode === 'garage' && isNearGarageCompound(c.x, c.z, 95)) continue;
      const im = trafficInstances.get(c.type);
      if (!im) continue;
      const idx = counts.get(c.type) ?? 0;
      if (idx >= MAX_TRAFFIC) continue;
      counts.set(c.type, idx + 1);

      const yaw = Math.atan2(-c.fx, -c.fz);
      _euler.set(0, yaw, 0);
      _quat.setFromEuler(_euler);
      _pos.set(c.x, c.y, c.z);
      _mat.compose(_pos, _quat, _scale);
      im.setMatrixAt(idx, _mat);

      trafficDots.push({
        x: c.x,
        z: c.z,
        yaw,
        isPolice: c.type === 'police',
      });
    }

    for (const [type, im] of trafficInstances.entries()) {
      const cnt = counts.get(type) ?? 0;
      im.count = cnt;
      im.instanceMatrix.needsUpdate = true;
    }
  };

  const updatePedestrians = (dt: number, fx: number, fz: number) => {
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (Math.hypot(p.x - fx, p.z - fz) > 380 && cachedRoads.length > 0) {
        const road = cachedRoads[Math.floor(pedRand() * cachedRoads.length)];
        if (road && road.p.length >= 2) {
          const k = Math.floor(pedRand() * (road.p.length - 1));
          const pa = road.p[k];
          const pb = road.p[k + 1];
          const plen = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
          if (plen >= 6) {
            p.road = road;
            p.k = k;
            p.dir = 1;
            p.s = pedRand() * plen;
          }
        }
      }
      const a = p.road.p[p.k];
      const b = p.road.p[p.k + p.dir];
      if (!a || !b) continue;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1e-5;
      p.s += p.speed * dt;
      if (p.s >= len) {
        p.s = 0;
        const nextK = p.k + p.dir;
        if (nextK + p.dir >= 0 && nextK + p.dir < p.road.p.length) {
          p.k = nextK;
        } else {
          p.k = nextK;
          p.dir = (p.dir === 1 ? -1 : 1) as 1 | -1;
        }
      }
      const sa = p.road.p[p.k];
      const sb = p.road.p[p.k + p.dir];
      if (!sa || !sb) continue;
      const sdx = sb[0] - sa[0];
      const sdz = sb[1] - sa[1];
      const slen = Math.hypot(sdx, sdz) || 1e-5;
      const tx = sdx / slen;
      const tz = sdz / slen;
      const swOff = p.road.hw + 1.5;
      p.x = sa[0] + tx * p.s - tz * swOff * p.side;
      p.z = sa[1] + tz * p.s + tx * swOff * p.side;
      p.y = worldState.groundAt(p.x, p.z);
      p.yaw = Math.atan2(-tx, -tz);
      p.rig.root.visible = !isNearGarageCompound(p.x, p.z, 52) && currentMode !== 'garage';
      p.rig.root.position.set(p.x, p.y, p.z);
      p.rig.root.rotation.y = p.yaw;
      if (p.rig.root.visible) {
        p.rig.mixer?.update(dt);
      }
    }
  };

  const updatePlayerOnFoot = (
    dt: number,
    keys: Record<string, boolean>,
    touch: TouchControlInput,
  ) => {
    let inX = touch.moveX;
    let inY = touch.moveY;
    if (keys['KeyW'] || keys['ArrowUp']) inY += 1;
    if (keys['KeyS'] || keys['ArrowDown']) inY -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) inX += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) inX -= 1;

    const mag = Math.hypot(inX, inY);
    if (mag > 1) {
      inX /= mag;
      inY /= mag;
    }

    const sprinting = touch.sprint || Boolean(keys['ShiftLeft'] || keys['ShiftRight']) || mag > 0.85;
    const maxSpeed = sprinting ? 6.8 : 3.2;

    // Camera-relative horizontal movement
    const sinC = Math.sin(playerState.camYaw);
    const cosC = Math.cos(playerState.camYaw);
    // Forward of camYaw (from camera toward look target is (-sinC, -cosC))
    const fwdX = -sinC;
    const fwdZ = -cosC;
    const rightX = cosC;
    const rightZ = -sinC;

    const wishX = fwdX * inY + rightX * inX;
    const wishZ = fwdZ * inY + rightZ * inX;
    const wishLen = Math.hypot(wishX, wishZ);

    if (wishLen > 0.05) {
      const targetYaw = Math.atan2(-wishX, -wishZ);
      playerState.yaw += angleDelta(playerState.yaw, targetYaw) * (1 - Math.exp(-12 * dt));
      playerState.speed = damp(playerState.speed, maxSpeed * Math.min(1, wishLen), 10, dt);
    } else {
      playerState.speed = damp(playerState.speed, 0, 12, dt);
    }

    const moveX = -Math.sin(playerState.yaw) * playerState.speed * dt;
    const moveZ = -Math.cos(playerState.yaw) * playerState.speed * dt;
    const [rx, rz] = worldState.resolveCircle(playerState.x + moveX, playerState.z + moveZ, 0.36);
    playerState.x = rx;
    playerState.z = rz;

    const groundY = worldState.groundAt(playerState.x, playerState.z);
    if ((touch.jump || keys['Space']) && playerState.grounded) {
      playerState.vy = 5.6;
      playerState.grounded = false;
    }
    playerState.vy -= 16.5 * dt;
    playerState.y += playerState.vy * dt;
    if (playerState.y <= groundY) {
      playerState.y = groundY;
      playerState.vy = 0;
      playerState.grounded = true;
    }

    // Animation crossfade
    const s = playerState.speed;
    const tgtIdle = s < 0.35 ? 1 : 0;
    const tgtWalk = s >= 0.35 && s < 4.8 ? 1 : 0;
    const tgtRun = s >= 4.8 ? 1 : 0;
    playerState.wIdle = damp(playerState.wIdle, tgtIdle, 9, dt);
    playerState.wWalk = damp(playerState.wWalk, tgtWalk, 9, dt);
    playerState.wRun = damp(playerState.wRun, tgtRun, 9, dt);

    playerRig.actions.idle?.setEffectiveWeight(playerState.wIdle);
    playerRig.actions.walk?.setEffectiveWeight(playerState.wWalk);
    playerRig.actions.run?.setEffectiveWeight(playerState.wRun);
    playerRig.mixer?.update(dt);

    playerRig.root.visible = true;
    playerRig.root.position.set(playerState.x, playerState.y, playerState.z);
    playerRig.root.rotation.y = playerState.yaw;
    playerRig.body.rotation.x = playerState.speed > 4.6 ? -0.1 : 0;
  };

  const updatePlayerVehicle = (
    car: DrivableCarInstance,
    dt: number,
    keys: Record<string, boolean>,
    touch: TouchControlInput,
  ) => {
    const spec = CAR_SPECS[car.type] ?? CAR_SPECS.sedan;
    let throttle = touch.moveY;
    let steerInput = touch.moveX;
    if (keys['KeyW'] || keys['ArrowUp']) throttle += 1;
    if (keys['KeyS'] || keys['ArrowDown']) throttle -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) steerInput += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) steerInput -= 1;

    throttle = clamp(throttle, -1, 1);
    steerInput = clamp(steerInput, -1, 1);
    const braking = touch.brake || Boolean(keys['Space']);
    const boosting = touch.boost || Boolean(keys['ShiftLeft'] || keys['ShiftRight']);

    const maxSpeed = spec.maxFwd * (boosting ? 1.24 : 1);
    const accel = spec.accel * (boosting ? 1.4 : 1);

    let targetPitch = 0;
    if (braking) {
      car.speed = damp(car.speed, 0, 5.5, dt);
      targetPitch = Math.sign(car.speed) * spec.pitchFactor * 1.4;
    } else if (throttle > 0.05) {
      if (car.speed < -0.6) {
        car.speed = Math.min(0, car.speed + spec.brakeDecel * dt);
      } else {
        car.speed = Math.min(maxSpeed, car.speed + accel * throttle * dt);
        targetPitch = -spec.pitchFactor * throttle;
      }
    } else if (throttle < -0.05) {
      if (car.speed > 0.6) {
        car.speed = Math.max(0, car.speed - spec.brakeDecel * dt);
        targetPitch = spec.pitchFactor;
      } else {
        car.speed = Math.max(-spec.maxRev, car.speed + accel * 0.72 * throttle * dt);
        targetPitch = spec.pitchFactor * 0.6;
      }
    } else {
      car.speed = damp(car.speed, 0, 1.4, dt);
    }

    const speedRatio = clamp(Math.abs(car.speed) / 28, 0, 1);
    const steerLimit = spec.steerMax / (1 + speedRatio * 1.25);
    const targetSteer = -steerInput * steerLimit;
    car.steerAngle = damp(car.steerAngle, targetSteer, 11, dt);

    const turnDirection = car.speed >= 0 ? 1 : -1;
    const angularVel =
      (car.speed / 2.65) * Math.tan(car.steerAngle) * clamp(spec.grip / 8.0, 0.75, 1.15);
    car.yaw += angularVel * dt * turnDirection;
    car.fx = -Math.sin(car.yaw);
    car.fz = -Math.cos(car.yaw);

    const nx = car.x + car.fx * car.speed * dt;
    const nz = car.z + car.fz * car.speed * dt;
    const [rx, rz] = worldState.resolveCircle(nx, nz, 1.65, null);
    if (Math.hypot(rx - nx, rz - nz) > 0.04) {
      car.speed *= 0.45;
    }
    car.x = rx;
    car.z = rz;
    car.y = worldState.groundAt(car.x, car.z);

    // Wheel spin & steering visual + suspension tilt
    car.wheelSpin += (car.speed * dt) / 0.44;
    car.frontLeftPivot.rotation.y = car.steerAngle;
    car.frontRightPivot.rotation.y = car.steerAngle;
    for (let i = 0; i < car.wheelMeshes.length; i++) {
      car.wheelMeshes[i].rotation.x = car.wheelSpin;
    }

    const targetRoll = -steerInput * clamp(Math.abs(car.speed) / 16, 0, 1) * spec.rollFactor;
    car.pitch = damp(car.pitch, targetPitch, 7, dt);
    car.roll = damp(car.roll, targetRoll, 7, dt);

    car.root.position.set(car.x, car.y, car.z);
    car.root.rotation.y = car.yaw;
    car.bodyPivot.rotation.x = car.pitch;
    car.bodyPivot.rotation.z = car.roll;

    playerState.x = car.x;
    playerState.y = car.y;
    playerState.z = car.z;
    playerState.yaw = car.yaw;
    playerState.speed = Math.abs(car.speed);
    playerRig.root.visible = false;

    playerState.lookIdleT = Math.max(0, playerState.lookIdleT - dt);
    if (Math.abs(car.speed) > 1.2 && playerState.lookIdleT <= 0) {
      playerState.camYaw += angleDelta(playerState.camYaw, car.yaw) * (1 - Math.exp(-3.2 * dt));
    }
  };

  const updateChaseCamera = (dt: number, camera: THREE.PerspectiveCamera) => {
    const targetH = activeVehicle ? 1.95 : 1.48;
    _lookVec.set(playerState.x, playerState.y + targetH, playerState.z);
    if (activeVehicle) {
      const lead = clamp(activeVehicle.speed * 0.06, -0.6, 2.2);
      _lookVec.x += activeVehicle.fx * lead;
      _lookVec.z += activeVehicle.fz * lead;
    }

    const dist = activeVehicle ? (CAR_SPECS[activeVehicle.type]?.camDist ?? 9.2) : playerState.camDist;
    const cp = Math.cos(playerState.camPitch);
    const sp = Math.sin(playerState.camPitch);
    // Camera sits behind look target (+sin(camYaw), +cos(camYaw))
    const camX = _lookVec.x + Math.sin(playerState.camYaw) * cp * dist;
    const camY = Math.max(
      _lookVec.y + sp * dist,
      worldState.groundAt(
        _lookVec.x + Math.sin(playerState.camYaw) * cp * dist,
        _lookVec.z + Math.cos(playerState.camYaw) * cp * dist,
      ) + 0.65,
    );
    const camZ = _lookVec.z + Math.cos(playerState.camYaw) * cp * dist;

    _camTargetPos.set(camX, camY, camZ);
    camera.position.lerp(_camTargetPos, 1 - Math.exp(-14 * dt));
    camera.lookAt(_lookVec);
  };

  const findNearestEnterableCar = (maxD = 5.6): DrivableCarInstance | null => {
    let best: DrivableCarInstance | null = null;
    let bestD = maxD;
    for (const pc of parkedCars) {
      const d = Math.hypot(pc.x - playerState.x, pc.z - playerState.z);
      if (d < bestD) {
        bestD = d;
        best = pc;
      }
    }
    return best;
  };

  const enterOrExitVehicle = () => {
    if (activeVehicle) {
      // Exit beside left driver door
      const rightX = Math.cos(activeVehicle.yaw);
      const rightZ = -Math.sin(activeVehicle.yaw);
      const [ex, ez] = worldState.resolveCircle(
        activeVehicle.x - rightX * 2.45,
        activeVehicle.z - rightZ * 2.45,
        0.4,
      );
      activeVehicle.speed = 0;
      activeVehicle = null;
      playerState.x = ex;
      playerState.z = ez;
      playerState.y = worldState.groundAt(ex, ez);
      playerState.vy = 0;
      playerState.speed = 0;
      playerState.grounded = true;
      playerRig.root.visible = true;
      playerRig.root.position.set(playerState.x, playerState.y, playerState.z);
      return;
    }

    // Check parked drivable cars first
    const nearParked = findNearestEnterableCar(5.8);
    if (nearParked) {
      activeVehicle = nearParked;
      playerState.camYaw = nearParked.yaw;
      playerState.camPitch = 0.24;
      playerRig.root.visible = false;
      return;
    }

    // Or take a passing civilian traffic car within 6.5m
    for (let i = 0; i < trafficCars.length; i++) {
      const tc = trafficCars[i];
      if (tc.type === 'police') continue;
      if (Math.hypot(tc.x - playerState.x, tc.z - playerState.z) < 6.5) {
        const yaw = Math.atan2(-tc.fx, -tc.fz);
        const type = tc.type;
        trafficCars.splice(i, 1);
        const grabbed = createOrientedCar(type, tc.x, tc.z, yaw);
        if (grabbed) {
          parkedCars.push(grabbed);
          activeVehicle = grabbed;
          playerState.camYaw = yaw;
          playerState.camPitch = 0.24;
          playerRig.root.visible = false;
        }
        return;
      }
    }
  };

  const summonCarNearPlayer = () => {
    const targetCar = activeVehicle ?? mainCar ?? parkedCars[0];
    if (!targetCar) return;
    const nearR = worldState.nearestRoad(playerState.x, playerState.z, 35);
    let tx = playerState.x + 4.8;
    let tz = playerState.z + 2.8;
    if (nearR) {
      tx = nearR.x;
      tz = nearR.z;
    }
    const [rx, rz] = worldState.resolveCircle(tx, tz, 1.65, null);
    targetCar.x = rx;
    targetCar.z = rz;
    targetCar.y = worldState.groundAt(rx, rz);
    targetCar.speed = 0;
    targetCar.root.position.set(rx, targetCar.y, rz);
    if (activeVehicle === targetCar) {
      playerState.x = rx;
      playerState.z = rz;
      playerState.y = targetCar.y;
    }
  };

  const teleportPlayer = (x: number, z: number, yaw?: number) => {
    const [rx, rz] = worldState.resolveCircle(x, z, activeVehicle ? 1.65 : 0.4, null);
    const ry = worldState.groundAt(rx, rz);
    const ny = typeof yaw === 'number' ? yaw : playerState.yaw;
    playerState.x = rx;
    playerState.y = ry;
    playerState.z = rz;
    playerState.vy = 0;
    playerState.speed = 0;
    playerState.yaw = ny;
    playerState.camYaw = ny;
    if (activeVehicle) {
      activeVehicle.x = rx;
      activeVehicle.y = ry;
      activeVehicle.z = rz;
      activeVehicle.yaw = ny;
      activeVehicle.speed = 0;
      activeVehicle.fx = -Math.sin(ny);
      activeVehicle.fz = -Math.cos(ny);
      activeVehicle.root.position.set(rx, ry, rz);
      activeVehicle.root.rotation.y = ny;
    } else {
      playerRig.root.position.set(rx, ry, rz);
      playerRig.root.rotation.y = ny;
    }
  };

  return {
    root,
    peopleCount: peds.length + 1,
    update: (dt, _elapsed, mode, camera, keys, touch) => {
      currentMode = mode;

      // Focus for traffic streaming: in garage lobby watch garage street outside, otherwise watch player/camera
      const focusX = mode === 'garage' ? outsidePt.x : mode === 'freecam' ? camera.position.x : playerState.x;
      const focusZ = mode === 'garage' ? outsidePt.z : mode === 'freecam' ? camera.position.z : playerState.z;

      refreshNearbyRoadGraph(focusX, focusZ);
      updateTraffic(dt, focusX, focusZ);
      updatePedestrians(dt, focusX, focusZ);

      if (mode === 'garage') {
        // Keep garage showcase completely clear: no human or street cars inside/beside the garage
        playerRig.root.visible = false;
        for (const pc of parkedCars) {
          pc.root.visible = false;
        }
        return;
      }

      for (const pc of parkedCars) {
        pc.root.visible = true;
      }

      if (mode === 'play') {
        if (activeVehicle) {
          updatePlayerVehicle(activeVehicle, dt, keys, touch);
        } else {
          updatePlayerOnFoot(dt, keys, touch);
        }
        updateChaseCamera(dt, camera);
      } else {
        // Free-cam mode: still tick idle animations on player & parked cars
        playerRig.root.visible = !activeVehicle;
        playerRig.mixer?.update(dt);
      }
    },
    setActiveCameraPose: (out, camera) => {
      if (currentMode === 'play') {
        out.x = playerState.x;
        out.z = playerState.z;
        out.camX = camera.position.x;
        out.camZ = camera.position.z;
        out.yaw = playerState.yaw;
      }
    },
    enterOrExitVehicle,
    summonCarNearPlayer,
    teleportPlayer,
    getPlayerStatus: () => {
      const nearCar = activeVehicle ?? findNearestEnterableCar(5.8);
      const nearTraffic = !nearCar && !activeVehicle
        ? trafficCars.some(
            (tc) =>
              tc.type !== 'police' &&
              Math.hypot(tc.x - playerState.x, tc.z - playerState.z) < 6.5,
          )
        : false;
      return {
        inVehicle: Boolean(activeVehicle),
        nearVehicle: Boolean(nearCar) || nearTraffic,
        vehicleLabel: activeVehicle ? CAR_SPECS[activeVehicle.type].label : 'Sports Coupe',
        speedKmh: Math.round(playerState.speed * 3.6),
        x: playerState.x,
        z: playerState.z,
        yaw: playerState.yaw,
      };
    },
    getTrafficPositions: () => trafficDots,
    getFocusPoint: () => ({ x: playerState.x, z: playerState.z }),
    dispose: () => {
      domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      domElement.removeEventListener('wheel', onWheel);
      worldState.removeObstacle(parkedObstacle);
      worldState.removeObstacle(trafficObstacle);
      ownedDisposables.forEach((d) => d.dispose());
    },
  };
}
