import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  angleDelta,
  bboxOf,
  clamp,
  clipPolyline,
  closestOnSeg,
  createOpenWorldMaterials,
  DAVIS_ORIGIN_LAT,
  DAVIS_ORIGIN_LON,
  DAVIS_TILE_X,
  DAVIS_TILE_Y,
  DATA_ZOOM,
  GeoFrame,
  hash01,
  MultiBuilder,
  offsetPolyline,
  orientedBox,
  pointInShape,
  rectsOverlap,
  resamplePolyline,
  rng,
  SpatialHash,
  TILE_EXTENT,
  type GeoBuilder,
  type OpenWorldMaterialKey,
  type OpenWorldMaterialSet,
  type Rect2D,
  type Vec2Tuple,
  type Vec3Tuple,
} from './openWorldGeo';
import {
  ADJACENT_OGW_SECTORS,
  streamOpenGeoWorldCity,
  type OpenGeoWorldCityEntry,
  type StreamedOpenGeoWorldSector,
} from './openGeoWorldTiles';
import {
  createSfCityStreamer,
  type SfCityStreamerHandle,
} from './sfCityStreamer';
import {
  CUSTOM_DISTRICTS,
  describeCameraContext,
  isInsideSanFranciscoBounds,
  SAVED_GARAGE_CONFIG,
  STREET_WIDTH,
  terrainHeightAt,
} from './worldLayout';

export const SIDEWALK_Y = 0.14;
export const ROAD_DECK_Y = 0.03;
export type GroundSurface = 'road' | 'sidewalk' | 'grass' | 'gravel' | 'water';

interface RawBuildingJson {
  id: number;
  o: Vec2Tuple[];
  i?: Vec2Tuple[][];
  t?: string;
  n?: string;
  a?: string;
  c?: string;
  l?: number;
  h?: number;
}

interface RawRoadJson {
  id: number;
  t: string;
  p: Vec2Tuple[];
  n?: string;
  w?: number;
  ow?: number;
  ln?: number;
  sw?: string;
  swl?: string;
  swr?: string;
  swb?: string;
  sv?: string;
  br?: number;
}

interface RawAreaJson {
  k: string;
  o: Vec2Tuple[];
  i?: Vec2Tuple[][];
  n?: string;
}

interface RawJsonData {
  extent?: number;
  buildings?: RawBuildingJson[];
  roads?: RawRoadJson[];
  areas?: RawAreaJson[];
  trees?: Array<[number, number, number?, number?]>;
  places?: Array<{ k?: string; n?: string; p?: Vec2Tuple }>;
}

export interface ProjectedBuilding {
  id: number;
  outer: Vec2Tuple[];
  holes: Vec2Tuple[][];
  bbox: Rect2D;
  cx: number;
  cz: number;
  area: number;
  type: string;
  name?: string;
  amenity?: string;
  colour?: string;
  tagLevels?: number;
  tagH?: number;
}

export interface ProjectedRoad {
  id: number;
  t: string;
  kind: 'car' | 'service' | 'path';
  p: Vec2Tuple[];
  bbox: Rect2D;
  hw: number;
  n?: string;
  ow: boolean;
  lanes: number;
  sw: string;
  swl?: string;
  swr?: string;
  swb?: string;
  sv?: string;
  br: boolean;
}

export interface ProjectedArea {
  k: string;
  o: Vec2Tuple[];
  i: Vec2Tuple[][];
  bbox: Rect2D;
  n?: string;
}

export interface ProjectedTree {
  x: number;
  z: number;
  conifer: boolean;
  scale: number;
}

export interface CarRoadSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  road: ProjectedRoad;
}

export interface DynamicObstacleProvider {
  circles: () => Array<{ x: number; z: number; r: number }>;
}

interface TreeAssetBundle {
  broadWood: THREE.BufferGeometry;
  broadLeaf: THREE.BufferGeometry;
  coniferWood: THREE.BufferGeometry;
  coniferLeaf: THREE.BufferGeometry;
  barkMat: THREE.MeshStandardMaterial;
  broadMat: THREE.MeshStandardMaterial;
  coniferMat: THREE.MeshStandardMaterial;
  windTimeUniform: { value: number };
  dispose: () => void;
}

interface ActiveChunk {
  key: string;
  tx: number;
  tz: number;
  cx: number;
  cz: number;
  centerX: number;
  centerZ: number;
  rect: Rect2D;
  group: THREE.Group;
  treeGroup: THREE.Group;
  disposables: THREE.BufferGeometry[];
  colliders: SpatialHash<{ outer: Vec2Tuple[]; holes: Vec2Tuple[][]; bbox: Rect2D }>;
  raised: SpatialHash<{ ax: number; az: number; bx: number; bz: number; hw: number }>;
  roads: SpatialHash<CarRoadSegment>;
  trees: SpatialHash<{ x: number; z: number; r: number }>;
  carRoads: ProjectedRoad[];
  areas: ProjectedArea[];
}

export interface ExtraTerrainProvider {
  groundAt: (x: number, z: number, hintY?: number) => number | null;
  resolveCircle: (x: number, z: number, r: number) => [number, number];
}

export interface OpenWorldMapData {
  tileSpan: number;
  tileRect: Rect2D;
  areas: readonly ProjectedArea[];
  roads: readonly ProjectedRoad[];
  buildings: readonly ProjectedBuilding[];
  gridMinT: number;
  gridMaxT: number;
  ogwSectors: readonly StreamedOpenGeoWorldSector[];
  sfReady: boolean;
}

export interface OpenWorldStateHandle {
  root: THREE.Group;
  tileSpan: number;
  baseRect: Rect2D;
  update: (
    dt: number,
    elapsed: number,
    focusX: number,
    focusZ: number,
    pauseBgStreaming?: boolean,
    renderDistance?: number,
    propsDistance?: number,
  ) => void;
  groundAt: (x: number, z: number, hintY?: number) => number;
  surfaceAt: (x: number, z: number, hintY?: number) => GroundSurface;
  onRoad: (x: number, z: number, pad?: number) => boolean;
  onSidewalk: (x: number, z: number) => boolean;
  resolveCircle: (x: number, z: number, r: number, ignore?: DynamicObstacleProvider | null) => [number, number];
  nearestRoad: (x: number, z: number, maxD?: number) => { road: ProjectedRoad; x: number; z: number; d: number } | null;
  describeLocation: (x: number, z: number) => string;
  getCarRoadsNear: (x: number, z: number, radius: number) => ProjectedRoad[];
  addObstacle: (obs: DynamicObstacleProvider) => void;
  removeObstacle: (obs: DynamicObstacleProvider) => void;
  loadOpenGeoWorldCity: (city: OpenGeoWorldCityEntry, sectorId?: string) => Promise<StreamedOpenGeoWorldSector>;
  setExtraTerrainProvider: (provider: ExtraTerrainProvider | null) => void;
  getMapRenderData: () => OpenWorldMapData;
  dispose: () => void;
}

const ROAD_WIDTH_BY_TYPE: Record<string, number> = {
  motorway: 11.5,
  trunk: 10.5,
  primary: 9.6,
  secondary: 8.6,
  tertiary: 7.6,
  residential: 6.4,
  unclassified: 6.0,
  living_street: 5.0,
  motorway_link: 6.2,
  trunk_link: 5.8,
  primary_link: 5.4,
  secondary_link: 5.2,
  service: 4.2,
  track: 3.4,
  cycleway: 2.6,
  footway: 1.9,
  pedestrian: 3.8,
  path: 1.6,
  steps: 2.0,
  platform: 2.4,
};

const CAR_ROAD_TYPES = new Set([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'residential',
  'unclassified',
  'living_street',
  'motorway_link',
  'trunk_link',
  'primary_link',
  'secondary_link',
]);

const AREA_MAT: Record<string, OpenWorldMaterialKey> = {
  grass: 'grass',
  wood: 'grass',
  pitch: 'grass',
  farm: 'grass',
  sand: 'grass',
  playground: 'paving',
  track: 'paving',
  parking: 'lot',
  plaza: 'paving',
  water: 'water',
};

const AREA_Y: Record<string, number> = {
  farm: 0.004,
  grass: 0.008,
  wood: 0.008,
  water: 0.01,
  pitch: 0.012,
  track: 0.012,
  playground: 0.012,
  sand: 0.012,
  parking: 0.016,
  plaza: 0.02,
};

const TINT = {
  grass: new THREE.Color(0.95, 1.32, 0.76),
  wood: new THREE.Color(0.78, 1.0, 0.68),
  pitch: new THREE.Color(0.95, 1.35, 0.78),
  farm: new THREE.Color(1.32, 1.15, 0.78),
  sand: new THREE.Color(0.95, 1.32, 0.76),
  playground: new THREE.Color(0.96, 0.98, 1.0),
  track: new THREE.Color(0.88, 0.9, 0.94),
  parking: new THREE.Color(1, 1, 1),
  plaza: new THREE.Color(1, 1, 1),
  water: new THREE.Color('#4d8db0'),
  road: new THREE.Color(1, 1, 1),
  service: new THREE.Color(1.04, 1.04, 1.04),
  white: new THREE.Color('#f2f2ec'),
  yellow: new THREE.Color('#f2c94c'),
  sidewalk: new THREE.Color(1.16, 1.14, 1.1),
  curb: new THREE.Color(1.02, 1.01, 0.98),
  footway: new THREE.Color(1, 1, 1),
  cycleway: new THREE.Color(0.95, 0.98, 1.02),
  path: new THREE.Color(1.22, 1.12, 0.92),
  trim: new THREE.Color('#f7f5ef'),
  glass: new THREE.Color('#5f7d92'),
  glassShop: new THREE.Color('#86a5b6'),
  plinth: new THREE.Color('#8d8a84'),
};

const PAINT_PALETTE: Record<string, string[]> = {
  stucco: ['#f4efe6', '#eadfce', '#e8d7bd', '#dce4e8', '#dfd7c8', '#d4c3aa', '#f2e8dc'],
  brick: ['#c87c6a', '#b66957', '#d8a48f', '#d5b39c', '#a95f4f'],
  brick_light: ['#d7c6b6', '#e8e1d4', '#f1d7c4', '#d9c3a5', '#f6f2ea'],
  siding: ['#ffffff', '#dfe9f1', '#e5ecdc', '#f6eacb', '#e3e0da', '#d6dde3', '#f2e2d9'],
};

const ROOF_PALETTE: Record<string, string[]> = {
  shingles: ['#ffffff', '#d9d4cf', '#c9b8a6', '#b9c1cb', '#e8dccc'],
  clay_tiles: ['#ffffff', '#f2dccc', '#e6c7b5'],
  gravel: ['#b5b2ab', '#a9aaa6', '#c2bdb2'],
};

const DOOR_COLORS = ['#8c3b2f', '#2f4f6f', '#3f6b4a', '#f4f1ea', '#7a5236', '#1f2a33'];
const AWNING_COLORS = ['#c0392b', '#2e7d5b', '#1f4e79', '#d68910', '#6c3483', '#117a65'];

function shadeColor(c: THREE.Color, factor: number): THREE.Color {
  return new THREE.Color(c.r * factor, c.g * factor, c.b * factor);
}

function colorFromTag(tag?: string): THREE.Color | null {
  if (!tag) return null;
  if (/^#[0-9a-f]{6}$/i.test(tag) || /^#[0-9a-f]{3}$/i.test(tag)) {
    return new THREE.Color(tag);
  }
  return null;
}

function isInsideCpmGarageBay(x: number, z: number, margin = 0): boolean {
  const b = SAVED_GARAGE_CONFIG.clearBounds;
  return (
    x >= b.minX - margin &&
    x <= b.maxX + margin &&
    z >= b.minZ - margin &&
    z <= b.maxZ + margin
  );
}

function overlapsAnyCustomDistrict(bbox: Rect2D, margin = 8): boolean {
  for (let i = 0; i < CUSTOM_DISTRICTS.length; i++) {
    const d = CUSTOM_DISTRICTS[i];
    if (
      bbox.maxX >= d.clearMinX - margin &&
      bbox.minX <= d.clearMaxX + margin &&
      bbox.maxZ >= d.clearMinZ - margin &&
      bbox.minZ <= d.clearMaxZ + margin
    ) {
      return true;
    }
  }
  return false;
}

function pointInAnyCustomDistrict(x: number, z: number, margin = 4): boolean {
  for (let i = 0; i < CUSTOM_DISTRICTS.length; i++) {
    const d = CUSTOM_DISTRICTS[i];
    if (
      x >= d.clearMinX - margin &&
      x <= d.clearMaxX + margin &&
      z >= d.clearMinZ - margin &&
      z <= d.clearMaxZ + margin
    ) {
      return true;
    }
  }
  return false;
}

function createTreeAssets(
  maxAnisotropy: number,
  isIOS: boolean,
  isMobile: boolean,
): TreeAssetBundle {
  const loader = new THREE.TextureLoader();
  const aniso = isIOS ? 1 : Math.min(maxAnisotropy, isMobile ? 2 : 4);
  const windTimeUniform = { value: 0 };

  const loadNatTex = (file: string, isColor: boolean, repeat = false) => {
    const t = loader.load(`/openworld/nature/${file}`);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    return t;
  };

  const barkColor = loadNatTex('bark.jpg', true, true);
  const barkNormal = loadNatTex('bark-normal.jpg', false, true);
  const broadTex = loadNatTex('broadleaf.png', true, false);
  const needlesTex = loadNatTex('needles.png', true, false);

  const addSway = (mat: THREE.MeshStandardMaterial, leaf: boolean) => {
    mat.customProgramCacheKey = () => `ow-tree-sway-${leaf ? 'leaf' : 'wood'}`;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTreeTime = windTimeUniform;
      sh.vertexShader = 'uniform float uTreeTime;\n' + sh.vertexShader;
      sh.vertexShader = sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 treeOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          treeOrigin = instanceMatrix[3].xyz;
        #endif
        float phase = dot(treeOrigin.xz, vec2(0.17, 0.13));
        float bend = pow(max(position.y, 0.0) / 8.0, 2.0);
        vec2 windDir = vec2(0.45, 0.22);
        transformed.xz += windDir * bend * (sin(uTreeTime * 1.35 + phase) * 0.16 + sin(uTreeTime * 0.65 + phase) * 0.08);
        ${leaf ? 'transformed.xz += windDir * sin(uTreeTime * 3.1 + position.x * 3.0 + position.z * 2.0 + phase) * 0.03 * min(position.y / 3.0, 1.0);' : ''}`,
      );
    };
  };

  const barkMat = new THREE.MeshStandardMaterial({
    map: barkColor,
    normalMap: isIOS ? null : barkNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.96,
    color: '#b2a18c',
    envMapIntensity: 0.45,
  });
  addSway(barkMat, false);

  const broadMat = new THREE.MeshStandardMaterial({
    map: broadTex,
    alphaTest: 0.4,
    alphaToCoverage: !isIOS,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.88,
    envMapIntensity: 0.65,
  });
  addSway(broadMat, true);

  const coniferMat = new THREE.MeshStandardMaterial({
    map: needlesTex,
    alphaTest: 0.4,
    alphaToCoverage: !isIOS,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.88,
    envMapIntensity: 0.65,
  });
  addSway(coniferMat, true);

  const buildTreeKind = (pine: boolean) => {
    const R = rng(pine ? 44123 : 19871);
    const height = pine ? 11.5 : 8.6;
    const crownY = height * (pine ? 0.52 : 0.6);
    const woodGeos: THREE.BufferGeometry[] = [];
    const leafGeos: THREE.BufferGeometry[] = [];

    const makeLimb = (
      a: THREE.Vector3,
      b: THREE.Vector3,
      r0: number,
      r1: number,
    ) => {
      const len = a.distanceTo(b);
      const g = new THREE.CylinderGeometry(r1, r0, len, 5, 1, false);
      g.translate(0, len * 0.5, 0);
      const q = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        b.clone().sub(a).normalize(),
      );
      g.applyQuaternion(q);
      g.translate(a.x, a.y, a.z);
      woodGeos.push(g);
    };

    const trunkTop = new THREE.Vector3(0.08, pine ? height - 1.2 : crownY, 0.05);
    makeLimb(new THREE.Vector3(0, 0, 0), trunkTop, pine ? 0.24 : 0.28, pine ? 0.05 : 0.14);

    const bCount = pine ? 20 : 14;
    for (let i = 0; i < bCount; i++) {
      const level = i / bCount;
      const angle = i * 2.39996 + (R() - 0.5) * 0.4;
      const y = pine ? 2.4 + level * (height - 3.6) : crownY - 1.1 + level * 3.0;
      const radius = pine ? 2.3 * (1 - level) + 0.35 : 2.55 * Math.sqrt(Math.max(0.15, 1 - (level - 0.45) ** 2));
      const end = new THREE.Vector3(Math.sin(angle) * radius, y + (pine ? -0.2 : 0.7), Math.cos(angle) * radius);
      const start = new THREE.Vector3(0, Math.min(trunkTop.y, y - 0.45), 0);
      makeLimb(start, end, 0.05, 0.015);

      const cards = isIOS ? 3 : pine ? 7 : 5;
      for (let j = 0; j < cards; j++) {
        const p = end.clone().multiplyScalar(0.55 + R() * 0.5);
        p.y = y + (R() - 0.4) * (pine ? 0.6 : 1.3);
        p.x += (R() - 0.5) * 1.1;
        p.z += (R() - 0.5) * 1.1;
        const size = (pine ? 1.5 + R() * 0.45 : 1.85 + R() * 0.6);
        const card = new THREE.PlaneGeometry(size * (pine ? 0.68 : 1), size, 1, 1);
        card.rotateX((R() - 0.5) * 1.8 + (pine ? 0.9 : 0.2));
        card.rotateY(angle + (R() - 0.5) * 2.8);
        card.translate(p.x, p.y, p.z);
        const pos = card.attributes.position;
        const norm = card.attributes.normal;
        const cols = new Float32Array(pos.count * 3);
        const shade = 0.72 + R() * 0.28;
        const nVec = new THREE.Vector3();
        for (let k = 0; k < pos.count; k++) {
          nVec.set(pos.getX(k), (pos.getY(k) - crownY) * 0.55 + 1.8, pos.getZ(k)).normalize();
          norm.setXYZ(k, nVec.x, nVec.y, nVec.z);
          cols[k * 3] = shade;
          cols[k * 3 + 1] = shade;
          cols[k * 3 + 2] = shade;
        }
        card.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        leafGeos.push(card);
      }
    }

    const wood = mergeGeometries(woodGeos, false) || new THREE.BufferGeometry();
    const leaf = mergeGeometries(leafGeos, false) || new THREE.BufferGeometry();
    woodGeos.forEach((g) => g.dispose());
    leafGeos.forEach((g) => g.dispose());
    wood.computeBoundingSphere();
    leaf.computeBoundingSphere();
    if (leaf.boundingSphere) leaf.boundingSphere.radius += 0.8;
    return { wood, leaf };
  };

  const broad = buildTreeKind(false);
  const conifer = buildTreeKind(true);

  return {
    broadWood: broad.wood,
    broadLeaf: broad.leaf,
    coniferWood: conifer.wood,
    coniferLeaf: conifer.leaf,
    barkMat,
    broadMat,
    coniferMat,
    windTimeUniform,
    dispose: () => {
      broad.wood.dispose();
      broad.leaf.dispose();
      conifer.wood.dispose();
      conifer.leaf.dispose();
      barkColor.dispose();
      barkNormal.dispose();
      broadTex.dispose();
      needlesTex.dispose();
      barkMat.dispose();
      broadMat.dispose();
      coniferMat.dispose();
    },
  };
}

function pickFrom<T>(arr: readonly T[], r: number): T {
  return arr[Math.floor(clamp(r, 0, 0.9999) * arr.length)];
}

function classifyBuildingStyle(b: ProjectedBuilding): string {
  const t = b.type;
  if (t === 'roof' || t === 'carport') return 'canopy';
  if (t === 'church' || t === 'cathedral' || t === 'chapel' || b.amenity === 'place_of_worship') {
    return 'church';
  }
  if (t === 'shed' || t === 'garage' || t === 'garages') return 'shed';
  if (t === 'warehouse' || t === 'industrial' || t === 'hangar') return 'warehouse';
  if (t === 'house' || t === 'detached' || t === 'semidetached_house' || t === 'bungalow') {
    return 'house';
  }
  if (t === 'apartments' || t === 'dormitory' || t === 'hotel') return 'apartments';
  if (t === 'retail' || t === 'commercial' || t === 'supermarket' || t === 'kiosk') {
    return 'shopfront';
  }
  if (t === 'school' || t === 'university' || t === 'college' || t === 'hospital' || t === 'civic' || t === 'public') {
    return 'civic';
  }
  const lv = b.tagLevels || 0;
  if (lv >= 4) return 'apartments';
  if (b.area < 45) return 'shed';
  if (b.area < 230) return 'house';
  return b.area > 2500 ? 'warehouse' : 'shopfront';
}

function computeBuildingLayout(b: ProjectedBuilding, style: string, r: number) {
  let lv = b.tagLevels ? Math.max(1, Math.round(b.tagLevels)) : 0;
  switch (style) {
    case 'house':
      if (!lv) lv = r < 0.65 ? 1 : 2;
      return { levels: lv, groundH: 3.0, floorH: 3.0, h: b.tagH || lv * 3.0 + 0.4 };
    case 'shopfront':
      if (!lv) lv = r < 0.5 ? 1 : r < 0.88 ? 2 : 3;
      return { levels: lv, groundH: 4.6, floorH: 3.6, h: b.tagH || 4.6 + (lv - 1) * 3.6 + 0.6 };
    case 'apartments':
      if (!lv) lv = r < 0.45 ? 2 : 3;
      return { levels: lv, groundH: 3.1, floorH: 3.1, h: b.tagH || lv * 3.1 + 0.6 };
    case 'civic':
      if (!lv) lv = r < 0.4 ? 2 : r < 0.8 ? 3 : 4;
      return { levels: lv, groundH: 3.8, floorH: 3.8, h: b.tagH || lv * 3.8 + 0.6 };
    case 'church':
      return { levels: 1, groundH: 7, floorH: 7, h: b.tagH || 7.5 };
    case 'canopy':
      return { levels: 1, groundH: 4, floorH: 4, h: 4.2 };
    case 'warehouse':
      return { levels: 1, groundH: 7, floorH: 7, h: b.tagH || 7 + r * 3 };
    default:
      return { levels: 1, groundH: 2.8, floorH: 2.8, h: b.tagH || 2.8 };
  }
}

function buildBuildingsInto(
  mb: MultiBuilder,
  buildings: readonly ProjectedBuilding[],
  isMobile: boolean,
): void {
  const plain = mb.get('plain');
  const glass = mb.get('glass');

  for (let bi = 0; bi < buildings.length; bi++) {
    const b = buildings[bi];
    const seedBase = b.id % 100000;
    const r = (salt: number) => hash01(seedBase + salt * 7919);
    const style = classifyBuildingStyle(b);
    const lay = computeBuildingLayout(b, style, r(0));

    let wallKey: OpenWorldMaterialKey = 'stucco';
    if (style === 'house') {
      wallKey =
        r(1) < 0.42
          ? 'ogw_house'
          : r(1) < 0.72
            ? 'ogw_render'
            : r(1) < 0.9
              ? 'ogw_stone'
              : 'ogw_modern';
    } else if (style === 'shopfront') {
      wallKey =
        r(1) < 0.25
          ? 'ogw_shop'
          : r(1) < 0.48
            ? 'ogw_shop_alt'
            : r(1) < 0.72
              ? 'ogw_brick'
              : r(1) < 0.88
                ? 'brick_light'
                : 'ogw_stone';
    } else if (style === 'apartments') {
      wallKey =
        lay.levels >= 5 || lay.h >= 16
          ? r(1) < 0.45
            ? 'ogw_modern'
            : r(1) < 0.8
              ? 'ogw_modern_alt'
              : 'ogw_stone'
          : r(1) < 0.32
            ? 'ogw_render'
            : r(1) < 0.62
              ? 'ogw_stone'
              : r(1) < 0.85
                ? 'ogw_brick'
                : 'brick';
    } else if (style === 'civic') {
      wallKey = r(1) < 0.45 ? 'ogw_stone' : r(1) < 0.78 ? 'ogw_render' : 'ogw_brick';
    } else if (style === 'warehouse') {
      wallKey = r(1) < 0.65 ? 'metal' : 'concrete';
    } else if (style === 'church') {
      wallKey = r(1) < 0.65 ? 'ogw_stone' : 'ogw_brick';
    } else if (style === 'shed') {
      wallKey = r(1) < 0.5 ? 'siding' : 'metal';
    }

    let wallCol = colorFromTag(b.colour);
    if (wallCol) {
      if (wallKey !== 'brick' && wallKey !== 'brick_light') wallKey = 'stucco';
    } else if (wallKey.startsWith('ogw_')) {
      const tintVal = 0.94 + r(2) * 0.12;
      wallCol = new THREE.Color(tintVal, tintVal, tintVal * 0.98);
    } else if (PAINT_PALETTE[wallKey]) {
      wallCol = new THREE.Color(pickFrom(PAINT_PALETTE[wallKey], r(2)));
    } else {
      const v = 0.88 + r(2) * 0.14;
      wallCol = new THREE.Color(v, v * 0.98, v * 0.96);
    }

    // Use sleek flat modern architectural roofs across Davis instead of old pitched village huts
    const pitched = style === 'church';
    const roofKey: OpenWorldMaterialKey = pitched
      ? r(4) < 0.32
        ? 'ogw_tiles'
        : r(4) < 0.64
          ? 'ogw_slate'
          : r(4) < 0.85
            ? 'ogw_zinc'
            : 'clay_tiles'
      : 'gravel';
    const roofCol = roofKey.startsWith('ogw_')
      ? new THREE.Color(0.96, 0.97, 1.0)
      : new THREE.Color(pickFrom(ROOF_PALETTE[roofKey] ?? ROOF_PALETTE.gravel, r(5)));
    const trimCol = TINT.trim;
    const doorCol = new THREE.Color(pickFrom(DOOR_COLORS, r(6)));
    const awningCol = new THREE.Color(pickFrom(AWNING_COLORS, r(7)));

    const wallBuilder = mb.get(wallKey);
    const ring = b.outer;
    const h = lay.h;
    const edgeDirs: Array<{
      ax: number;
      az: number;
      bx: number;
      bz: number;
      len: number;
      dx: number;
      dz: number;
      nx: number;
      nz: number;
    }> = [];

    for (let i = 0; i < ring.length; i++) {
      const p = ring[i];
      const q = ring[(i + 1) % ring.length];
      const dx = q[0] - p[0];
      const dz = q[1] - p[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.15) continue;
      // Outer ring is CCW in XZ: outward normal pointing RIGHT of (dx, dz) -> (-dz, dx) wait:
      // In Y-up (X right, Z south): CCW in (X, Z) means positive area in (X, Z), so going along (dx, dz),
      // interior is on the LEFT (-dz, dx) and exterior is on the RIGHT (dz, -dx)!
      // Check: square (0,0)->(1,0)->(1,1)->(0,1): edge 0->1 has dx=1, dz=0, interior z>0, exterior z<0 => (dz, -dx) = (0, -1)!
      const nx = dz / len;
      const nz = -dx / len;
      const tx = dx / len;
      const tz = dz / len;
      edgeDirs.push({ ax: p[0], az: p[1], bx: q[0], bz: q[1], len, dx: tx, dz: tz, nx, nz });

      if (style === 'canopy') {
        wallBuilder.uvWall(tx, tz);
        wallBuilder.quad([p[0], h - 0.5, p[1]], [q[0], h - 0.5, q[1]], [q[0], h, q[1]], [p[0], h, p[1]], wallCol, [nx, 0, nz]);
      } else {
        // Plinth
        plain.quad([p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], 0.3, q[1]], [p[0], 0.3, p[1]], TINT.plinth, [nx, 0, nz]);
        wallBuilder.uvWall(tx, tz);
        wallBuilder.quad([p[0], 0.3, p[1]], [q[0], 0.3, q[1]], [q[0], h, q[1]], [p[0], h, p[1]], wallCol, [nx, 0, nz]);
      }
    }

    // Roof
    if (pitched && b.holes.length === 0 && b.area < 1600) {
      const box = orientedBox(ring);
      const overhang = 0.42;
      const HL = box.hu + overhang;
      const HS = box.hv + overhang;
      const pitch = 0.52;
      const rise = Math.min(4.2, Math.max(0.85, HS * pitch));
      const P = (su: number, sv: number, yy: number): Vec3Tuple => [
        box.cx + box.ux * su + box.vx * sv,
        yy,
        box.cz + box.uz * su + box.vz * sv,
      ];
      const A = P(-HL, -HS, h);
      const B = P(HL, -HS, h);
      const C = P(HL, HS, h);
      const D = P(-HL, HS, h);
      const ridge = HL > HS * 1.15 ? HL : Math.max(0, HL - HS);
      const R1 = P(-ridge, 0, h + rise);
      const R2 = P(ridge, 0, h + rise);
      const rf = mb.get(roofKey);
      const s = rf.scale;
      rf.uvCustom((x, _y, z) => [
        (x * box.ux + z * box.uz) / s,
        ((x * box.vx + z * box.vz) * 1.12) / s,
      ]);
      rf.quad(A, B, R2, R1, roofCol, [0, 1, 0]);
      rf.quad(C, D, R1, R2, shadeColor(roofCol, 0.93), [0, 1, 0]);
      rf.uvCustom((x, _y, z) => [
        (x * box.vx + z * box.vz) / s,
        ((x * box.ux + z * box.uz) * 1.12) / s,
      ]);
      rf.tri(B[0], B[1], B[2], C[0], C[1], C[2], R2[0], R2[1], R2[2], shadeColor(roofCol, 0.86), 0, 1, 0);
      rf.tri(D[0], D[1], D[2], A[0], A[1], A[2], R1[0], R1[1], R1[2], shadeColor(roofCol, 0.95), 0, 1, 0);
      plain.quad(A, B, C, D, trimCol, [0, -1, 0]);
    } else {
      const rf = mb.get(roofKey);
      rf.uvPlanar();
      rf.fillShape(b.outer, b.holes, h, roofCol, 1);
      // Clean parapet rim on commercial / apartments / civic roofs
      if (style !== 'canopy' && style !== 'shed') {
        const ph = 0.45;
        for (let i = 0; i < edgeDirs.length; i++) {
          const e = edgeDirs[i];
          plain.quad([e.ax, h, e.az], [e.bx, h, e.bz], [e.bx, h + ph, e.bz], [e.ax, h + ph, e.az], trimCol, [e.nx, 0, e.nz]);
        }
      }
    }

    // Facade windows, doors, shopfronts & awnings (photo-textured ogw_* facades already include baked architectural glazing)
    if (style === 'canopy' || wallKey.startsWith('ogw_')) continue;

    let frontIdx = 0;
    let bestLen = 0;
    for (let i = 0; i < edgeDirs.length; i++) {
      if (edgeDirs[i].len > bestLen) {
        bestLen = edgeDirs[i].len;
        frontIdx = i;
      }
    }

    const maxEdges = isMobile ? Math.min(edgeDirs.length, 6) : edgeDirs.length;
    for (let ei = 0; ei < maxEdges; ei++) {
      const e = edgeDirs[ei];
      if (e.len < 2.1) continue;
      const isFront = ei === frontIdx;

      const fRect = (
        builder: typeof plain,
        t0: number,
        t1: number,
        y0: number,
        y1: number,
        off: number,
        c: THREE.Color,
      ) => {
        const ax = e.ax + e.dx * t0 + e.nx * off;
        const az = e.az + e.dz * t0 + e.nz * off;
        const bx = e.ax + e.dx * t1 + e.nx * off;
        const bz = e.az + e.dz * t1 + e.nz * off;
        builder.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], c, [e.nx, 0, e.nz]);
      };

      if (style === 'shopfront' && isFront) {
        const nBays = Math.max(1, Math.round(e.len / 3.4));
        const bw = e.len / nBays;
        const doorBay = Math.floor(nBays / 2);
        for (let k = 0; k < nBays; k++) {
          const t = (k + 0.5) * bw;
          const w = bw - 0.55;
          if (w < 0.9) continue;
          if (k === doorBay) {
            fRect(plain, t - w * 0.5, t + w * 0.5, 0, 3.3, 0.08, trimCol);
            fRect(glass, t - 0.6, t + 0.6, 0, 2.5, 0.14, TINT.glass);
          } else {
            fRect(plain, t - w * 0.5, t + w * 0.5, 0.35, 3.3, 0.08, trimCol);
            fRect(glass, t - w * 0.5 + 0.12, t + w * 0.5 - 0.12, 0.48, 3.2, 0.14, TINT.glassShop);
          }
        }
        if (r(8 + ei) < 0.6 && e.len > 3) {
          const awY = 3.55;
          const P = (t: number, o: number, yy: number): Vec3Tuple => [
            e.ax + e.dx * t + e.nx * o,
            yy,
            e.az + e.dz * t + e.nz * o,
          ];
          plain.quad(
            P(0.25, 0.08, awY),
            P(e.len - 0.25, 0.08, awY),
            P(e.len - 0.25, 1.05, awY - 0.45),
            P(0.25, 1.05, awY - 0.45),
            awningCol,
            [e.nx, 0.9, e.nz],
          );
        }
        // Upper floors
        for (let f = 1; f < Math.min(lay.levels, 6); f++) {
          const wy0 = lay.groundH + (f - 1) * lay.floorH + 0.9;
          for (let k = 0; k < nBays; k++) {
            const t = (k + 0.5) * bw;
            fRect(plain, t - 0.68, t + 0.68, wy0 - 0.08, wy0 + 1.55, 0.08, trimCol);
            fRect(glass, t - 0.6, t + 0.6, wy0, wy0 + 1.48, 0.14, TINT.glass);
          }
        }
      } else if (style === 'house' || style === 'apartments' || style === 'civic' || style === 'shopfront') {
        const bayW = style === 'civic' ? 2.8 : 3.4;
        const nBays = Math.max(1, Math.round(e.len / bayW));
        const bw = e.len / nBays;
        const doorBay = isFront ? Math.floor(nBays / 2) : -1;
        const maxFloors = Math.min(lay.levels, 10);
        for (let f = 0; f < maxFloors; f++) {
          const yBase = f === 0 ? 0 : lay.groundH + (f - 1) * lay.floorH;
          for (let k = 0; k < nBays; k++) {
            const t = (k + 0.5) * bw;
            if (f === 0 && k === doorBay) {
              fRect(plain, t - 0.62, t + 0.62, 0, 2.3, 0.08, trimCol);
              fRect(plain, t - 0.48, t + 0.48, 0.05, 2.18, 0.14, doorCol);
              continue;
            }
            const ww = Math.min(1.2, bw * 0.45);
            if (ww < 0.45) continue;
            const wy0 = yBase + 0.95;
            const wh = style === 'civic' ? 1.7 : 1.25;
            fRect(plain, t - ww * 0.5 - 0.07, t + ww * 0.5 + 0.07, wy0 - 0.07, wy0 + wh + 0.07, 0.08, trimCol);
            fRect(glass, t - ww * 0.5, t + ww * 0.5, wy0, wy0 + wh, 0.14, TINT.glass);
          }
        }
      } else if (style === 'warehouse' && isFront && e.len > 6) {
        fRect(plain, e.len * 0.5 - 2.0, e.len * 0.5 + 2.0, 0, 4.0, 0.08, TINT.plinth);
      }
    }
  }
}

function buildChunkGeometry(
  tx: number,
  tz: number,
  cx: number,
  cz: number,
  rect: Rect2D,
  offX: number,
  offZ: number,
  baseAreas: readonly ProjectedArea[],
  baseRoads: readonly ProjectedRoad[],
  baseBuildings: readonly ProjectedBuilding[],
  baseTrees: readonly ProjectedTree[],
  matSet: OpenWorldMaterialSet,
  treeAssets: TreeAssetBundle,
  isMobile: boolean,
  isSoftwareGl: boolean,
): ActiveChunk {
  const key = `${tx}_${tz}_${cx}_${cz}`;
  const group = new THREE.Group();
  group.name = `ow_chunk_${key}`;

  const mb = new MultiBuilder(matSet);

  const colliders = new SpatialHash<{ outer: Vec2Tuple[]; holes: Vec2Tuple[][]; bbox: Rect2D }>(32);
  const raised = new SpatialHash<{ ax: number; az: number; bx: number; bz: number; hw: number }>(28);
  const roadsHash = new SpatialHash<CarRoadSegment>(36);
  const treesHash = new SpatialHash<{ x: number; z: number; r: number }>(24);
  const chunkCarRoads: ProjectedRoad[] = [];
  const chunkAreas: ProjectedArea[] = [];

  // 1. Real Open-World Areas (parks, grass, parking lots, water, plazas, pitches)
  for (let i = 0; i < baseAreas.length; i++) {
    const ba = baseAreas[i];
    const shiftedBbox: Rect2D = {
      minX: ba.bbox.minX + offX,
      maxX: ba.bbox.maxX + offX,
      minZ: ba.bbox.minZ + offZ,
      maxZ: ba.bbox.maxZ + offZ,
    };
    if (!rectsOverlap(shiftedBbox, rect, 2)) continue;
    // Assign large areas to the chunk containing their center so they aren't duplicated 4x
    const acx = (shiftedBbox.minX + shiftedBbox.maxX) * 0.5;
    const acz = (shiftedBbox.minZ + shiftedBbox.maxZ) * 0.5;
    if (acx < rect.minX || acx >= rect.maxX || acz < rect.minZ || acz >= rect.maxZ) {
      continue;
    }
    if (overlapsAnyCustomDistrict(shiftedBbox, -12)) continue;
    // Keep clean CPM Garage Boulevard corridor free of overlapping OSM grass/farm/wood patches
    if (
      (ba.k === 'grass' || ba.k === 'wood' || ba.k === 'farm') &&
      acx >= -700 &&
      acx <= 1420 &&
      acz >= -560 &&
      acz < 420
    ) {
      continue;
    }

    const matKey = AREA_MAT[ba.k];
    if (!matKey) continue;
    const outer = ba.o.map(([x, z]): Vec2Tuple => [x + offX, z + offZ]);
    const holes = ba.i.map((ring) => ring.map(([x, z]): Vec2Tuple => [x + offX, z + offZ]));
    const y = AREA_Y[ba.k] ?? 0.01;
    const tint = TINT[ba.k as keyof typeof TINT] ?? TINT.grass;
    mb.get(matKey).uvPlanar().fillShape(outer, holes, y, tint, 1);
    chunkAreas.push({ k: ba.k, o: outer, i: holes, bbox: shiftedBbox, n: ba.n });
  }

  // 2. Real Open-World Streets, Lane Markings, Sidewalks, Curbs & Footpaths
  const roadBuilder = mb.get('road');
  const lotBuilder = mb.get('lot');
  const paintBuilder = mb.get('paint');
  const swBuilder = mb.get('sidewalk');
  const pathBuilder = mb.get('paving');
  const gravelBuilder = mb.get('pathGravel');

  const ribbon = (
    b: GeoBuilder,
    pts: ReadonlyArray<Vec2Tuple>,
    hw: number,
    y: number,
    c: THREE.Color,
  ) => {
    if (pts.length < 2) return;
    const L = offsetPolyline(pts, -hw);
    const R = offsetPolyline(pts, hw);
    for (let i = 0; i < pts.length - 1; i++) {
      b.quad(
        [L[i][0], y, L[i][1]],
        [R[i][0], y, R[i][1]],
        [R[i + 1][0], y, R[i + 1][1]],
        [L[i + 1][0], y, L[i + 1][1]],
        c,
        [0, 1, 0],
      );
    }
  };

  const streetSideTreeSpots: Array<{ x: number; z: number; conifer: boolean; scale: number }> = [];
  const clipBox: Rect2D = {
    minX: rect.minX - 18,
    maxX: rect.maxX + 18,
    minZ: rect.minZ - 18,
    maxZ: rect.maxZ + 18,
  };

  for (let i = 0; i < baseRoads.length; i++) {
    const br = baseRoads[i];
    const shiftedBbox: Rect2D = {
      minX: br.bbox.minX + offX,
      maxX: br.bbox.maxX + offX,
      minZ: br.bbox.minZ + offZ,
      maxZ: br.bbox.maxZ + offZ,
    };
    if (!rectsOverlap(shiftedBbox, rect, 14)) continue;
    const shiftedPts = br.p.map(([x, z]): Vec2Tuple => [x + offX, z + offZ]);
    const clippedSegs = clipPolyline(shiftedPts, clipBox);

    for (let si = 0; si < clippedSegs.length; si++) {
      const segPts = clippedSegs[si];
      if (segPts.length < 2) continue;

      // Skip any road/service/path segment entering the CPM Garage compound before adding traffic routes or tarmac
      const midPt = segPts[Math.floor(segPts.length * 0.5)];
      if (
        isInsideCpmGarageBay(midPt[0], midPt[1], 4) ||
        segPts.some(([px, pz]) => isInsideCpmGarageBay(px, pz, 2))
      ) {
        continue;
      }

      const worldRoad: ProjectedRoad = {
        ...br,
        p: segPts,
        bbox: bboxOf(segPts),
      };

      if (br.kind === 'car') {
        chunkCarRoads.push(worldRoad);
        for (let k = 0; k < segPts.length - 1; k++) {
          const a = segPts[k];
          const b = segPts[k + 1];
          const segBbox = bboxOf([a, b]);
          roadsHash.insert(segBbox.minX - br.hw, segBbox.minZ - br.hw, segBbox.maxX + br.hw, segBbox.maxZ + br.hw, {
            ax: a[0],
            az: a[1],
            bx: b[0],
            bz: b[1],
            road: worldRoad,
          });
        }
      }

      if (br.kind === 'car') {
        const roadY = br.br ? 0.35 : ROAD_DECK_Y;
        roadBuilder.uvPlanar();
        ribbon(roadBuilder, segPts, br.hw, roadY, TINT.road);

        // Center lane lines (yellow double/dashed on collector/arterial streets)
        if (br.t === 'secondary' || br.t === 'tertiary' || br.t === 'primary' || br.t === 'trunk') {
          const offA = offsetPolyline(segPts, -0.14);
          const offB = offsetPolyline(segPts, 0.14);
          ribbon(paintBuilder, offA, 0.065, roadY + 0.008, TINT.yellow);
          ribbon(paintBuilder, offB, 0.065, roadY + 0.008, TINT.yellow);
        } else if (br.t === 'residential' && br.hw >= 3.0) {
          const samples = resamplePolyline(segPts, 4.5);
          for (let sIdx = 0; sIdx + 1 < samples.length; sIdx += 2) {
            const p0 = samples[sIdx];
            const p1 = samples[sIdx + 1];
            ribbon(paintBuilder, [[p0.x, p0.z], [p1.x, p1.z]], 0.06, roadY + 0.008, TINT.white);
          }
        }

        // Raised concrete sidewalks on residential / tertiary / secondary streets
        if (
          br.sw !== 'no' &&
          !br.br &&
          (br.t === 'residential' || br.t === 'tertiary' || br.t === 'secondary' || br.t === 'primary')
        ) {
          const swWidth = br.t === 'secondary' || br.t === 'primary' ? 2.4 : 1.9;
          const swHw = swWidth * 0.5;
          for (const side of [-1, 1] as const) {
            const swLine = offsetPolyline(segPts, side * (br.hw + 0.9 + swHw));
            const L = offsetPolyline(swLine, -swHw);
            const R = offsetPolyline(swLine, swHw);
            for (let k = 0; k < swLine.length - 1; k++) {
              const pA = swLine[k];
              const pB = swLine[k + 1];
              if (pointInAnyCustomDistrict((pA[0] + pB[0]) * 0.5, (pA[1] + pB[1]) * 0.5, 2)) continue;
              const dx = pB[0] - pA[0];
              const dz = pB[1] - pA[1];
              const len = Math.hypot(dx, dz) || 1;
              swBuilder.uvAlong(dx / len, dz / len);
              swBuilder.quad(
                [L[k][0], SIDEWALK_Y, L[k][1]],
                [R[k][0], SIDEWALK_Y, R[k][1]],
                [R[k + 1][0], SIDEWALK_Y, R[k + 1][1]],
                [L[k + 1][0], SIDEWALK_Y, L[k + 1][1]],
                TINT.sidewalk,
                [0, 1, 0],
              );
              const rb = bboxOf([pA, pB]);
              raised.insert(rb.minX - swHw, rb.minZ - swHw, rb.maxX + swHw, rb.maxZ + swHw, {
                ax: pA[0],
                az: pA[1],
                bx: pB[0],
                bz: pB[1],
                hw: swHw,
              });
            }

            // Plant boulevard trees cleanly in the tree lawn strip beside street
            if (br.t === 'residential' || br.t === 'tertiary' || br.t === 'secondary') {
              const lawnLine = offsetPolyline(segPts, side * (br.hw + 0.55));
              const lawnSamples = resamplePolyline(lawnLine, 16);
              for (let ls = 1; ls < lawnSamples.length; ls++) {
                const sp = lawnSamples[ls];
                if (
                  sp.x < rect.minX ||
                  sp.x >= rect.maxX ||
                  sp.z < rect.minZ ||
                  sp.z >= rect.maxZ
                ) {
                  continue;
                }
                const h = hash01(Math.round(sp.x * 3) + Math.round(sp.z * 7));
                if (h < 0.42) {
                  streetSideTreeSpots.push({
                    x: sp.x,
                    z: sp.z,
                    conifer: h < 0.08,
                    scale: 0.78 + h * 0.55,
                  });
                }
              }
            }
          }
        }
      } else if (br.kind === 'service') {
        lotBuilder.uvPlanar();
        ribbon(lotBuilder, segPts, br.hw, 0.024, TINT.service);
      } else {
        const pb = br.t === 'path' || br.t === 'track' ? gravelBuilder : pathBuilder;
        pb.uvPlanar();
        ribbon(pb, segPts, br.hw, 0.032, br.t === 'cycleway' ? TINT.cycleway : TINT.footway);
      }
    }
  }

  // 3. Modern Urban Buildings & Contemporary Residences (old sheds/shacks & garage compound strictly excluded)
  const chunkBuildings: ProjectedBuilding[] = [];
  for (let i = 0; i < baseBuildings.length; i++) {
    const bb = baseBuildings[i];
    if (
      bb.area < 85 ||
      bb.type === 'shed' ||
      bb.type === 'garage' ||
      bb.type === 'garages' ||
      bb.type === 'roof' ||
      bb.type === 'carport'
    ) {
      continue;
    }
    const wcx = bb.cx + offX;
    const wcz = bb.cz + offZ;
    if (wcx < rect.minX || wcx >= rect.maxX || wcz < rect.minZ || wcz >= rect.maxZ) {
      continue;
    }
    const shiftedBbox: Rect2D = {
      minX: bb.bbox.minX + offX,
      maxX: bb.bbox.maxX + offX,
      minZ: bb.bbox.minZ + offZ,
      maxZ: bb.bbox.maxZ + offZ,
    };
    if (overlapsAnyCustomDistrict(shiftedBbox, 14)) continue;
    // Keep clean CPM Garage Boulevard corridor free of cluttered Davis OSM shacks/sheds
    if (wcx >= -700 && wcx <= 1420 && wcz >= -560 && wcz < 420) continue;
    // Also protect garage spawn outside & approach road
    if (
      shiftedBbox.maxX >= SAVED_GARAGE_CONFIG.clearBounds.minX - 36 &&
      shiftedBbox.minX <= SAVED_GARAGE_CONFIG.clearBounds.maxX + 36 &&
      shiftedBbox.maxZ >= 20 &&
      shiftedBbox.minZ <= SAVED_GARAGE_CONFIG.clearBounds.maxZ + 24
    ) {
      continue;
    }
    const outer = bb.outer.map(([x, z]): Vec2Tuple => [x + offX, z + offZ]);
    const holes = bb.holes.map((ring) => ring.map(([x, z]): Vec2Tuple => [x + offX, z + offZ]));
    chunkBuildings.push({
      ...bb,
      outer,
      holes,
      bbox: shiftedBbox,
      cx: wcx,
      cz: wcz,
    });
    colliders.insert(
      shiftedBbox.minX,
      shiftedBbox.minZ,
      shiftedBbox.maxX,
      shiftedBbox.maxZ,
      { outer, holes, bbox: shiftedBbox },
    );
  }
  if (chunkBuildings.length > 0) {
    buildBuildingsInto(mb, chunkBuildings, isMobile);
  }

  // Assemble chunk meshes cleanly
  const { meshes, geos: disposables } = mb.buildMeshes(!isSoftwareGl && !isMobile, true);
  for (let i = 0; i < meshes.length; i++) {
    group.add(meshes[i]);
  }

  // 4. Instanced Botanical Trees (from 6288.json trees + street lawn spots, avoiding buildings/roads/districts)
  const broadMatrices: THREE.Matrix4[] = [];
  const coniferMatrices: THREE.Matrix4[] = [];
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpP = new THREE.Vector3();
  const tmpS = new THREE.Vector3();
  const upAxis = new THREE.Vector3(0, 1, 0);

  const tryPlaceTree = (wx: number, wz: number, conifer: boolean, sc: number, rotSeed: number) => {
    if (pointInAnyCustomDistrict(wx, wz, 5) || isInsideCpmGarageBay(wx, wz, 14)) return;
    // Skip if inside any building collider or road
    const nearCols = colliders.near(wx, wz, 1.5);
    for (let k = 0; k < nearCols.length; k++) {
      if (pointInShape(wx, wz, nearCols[k].outer, nearCols[k].holes)) return;
    }
    const nearSegs = roadsHash.near(wx, wz, 2);
    for (let k = 0; k < nearSegs.length; k++) {
      const s = nearSegs[k];
      if (closestOnSeg(wx, wz, s.ax, s.az, s.bx, s.bz).d < s.road.hw + 0.4) return;
    }
    const nearTrees = treesHash.near(wx, wz, 4.5);
    for (let k = 0; k < nearTrees.length; k++) {
      if (Math.hypot(wx - nearTrees[k].x, wz - nearTrees[k].z) < 4.5) return;
    }

    treesHash.insert(wx - 0.45, wz - 0.45, wx + 0.45, wz + 0.45, { x: wx, z: wz, r: 0.35 });
    tmpP.set(wx, 0, wz);
    tmpQ.setFromAxisAngle(upAxis, rotSeed * Math.PI * 2);
    tmpS.set(sc, sc, sc);
    tmpM.compose(tmpP, tmpQ, tmpS);
    if (conifer) coniferMatrices.push(tmpM.clone());
    else broadMatrices.push(tmpM.clone());
  };

  for (let i = 0; i < baseTrees.length; i++) {
    const bt = baseTrees[i];
    const wx = bt.x + offX;
    const wz = bt.z + offZ;
    if (wx < rect.minX || wx >= rect.maxX || wz < rect.minZ || wz >= rect.maxZ) continue;
    tryPlaceTree(wx, wz, bt.conifer, bt.scale, hash01(i * 37));
  }
  for (let i = 0; i < streetSideTreeSpots.length; i++) {
    const sp = streetSideTreeSpots[i];
    tryPlaceTree(sp.x, sp.z, sp.conifer, sp.scale, hash01(i * 91 + 7));
  }

  const treeGroup = new THREE.Group();
  treeGroup.name = `${group.name}_trees`;
  group.add(treeGroup);

  const addTreeBatch = (
    woodGeo: THREE.BufferGeometry,
    leafGeo: THREE.BufferGeometry,
    leafMat: THREE.MeshStandardMaterial,
    mats: THREE.Matrix4[],
  ) => {
    if (mats.length === 0) return;
    const woodInst = new THREE.InstancedMesh(woodGeo, treeAssets.barkMat, mats.length);
    const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, mats.length);
    woodInst.castShadow = false;
    leafInst.castShadow = !isSoftwareGl && !isMobile;
    leafInst.receiveShadow = true;
    for (let i = 0; i < mats.length; i++) {
      woodInst.setMatrixAt(i, mats[i]);
      leafInst.setMatrixAt(i, mats[i]);
    }
    woodInst.instanceMatrix.needsUpdate = true;
    leafInst.instanceMatrix.needsUpdate = true;
    woodInst.computeBoundingSphere();
    leafInst.computeBoundingSphere();
    treeGroup.add(woodInst, leafInst);
  };

  addTreeBatch(treeAssets.broadWood, treeAssets.broadLeaf, treeAssets.broadMat, broadMatrices);
  addTreeBatch(treeAssets.coniferWood, treeAssets.coniferLeaf, treeAssets.coniferMat, coniferMatrices);

  return {
    key,
    tx,
    tz,
    cx,
    cz,
    centerX: (rect.minX + rect.maxX) * 0.5,
    centerZ: (rect.minZ + rect.maxZ) * 0.5,
    rect,
    group,
    treeGroup,
    disposables,
    colliders,
    raised,
    roads: roadsHash,
    trees: treesHash,
    carRoads: chunkCarRoads,
    areas: chunkAreas,
  };
}

export async function createOpenWorldState(options: {
  maxAnisotropy: number;
  isIOS: boolean;
  isMobile: boolean;
  isSoftwareGl: boolean;
  onMapDataUpdated?: () => void;
}): Promise<OpenWorldStateHandle> {
  const { maxAnisotropy, isIOS, isMobile, isSoftwareGl, onMapDataUpdated } = options;
  const root = new THREE.Group();
  root.name = 'OpenWorldStateRoot';

  const frame = new GeoFrame(DAVIS_ORIGIN_LAT, DAVIS_ORIGIN_LON);
  const baseRect = frame.tileRect(DATA_ZOOM, DAVIS_TILE_X, DAVIS_TILE_Y);
  const tileSpan = baseRect.maxX - baseRect.minX;
  const chunkGridN = 4;
  const chunkSpan = tileSpan / chunkGridN;

  let raw: RawJsonData = {
    extent: TILE_EXTENT,
    buildings: [],
    roads: [],
    areas: [],
    trees: [],
  };
  try {
    const res = await fetch(
      `/openworld/data/detail/${DATA_ZOOM}/${DAVIS_TILE_X}/${DAVIS_TILE_Y}.json`,
    );
    if (res.ok) {
      raw = (await res.json()) as RawJsonData;
    }
  } catch {
    // Graceful offline fallback when Davis detail tile is not yet cached
  }
  const proj = frame.tileProjector(
    DATA_ZOOM,
    DAVIS_TILE_X,
    DAVIS_TILE_Y,
    raw.extent ?? TILE_EXTENT,
  );

  // Project Davis base tile data once into local meters for tile (0, 0)
  const baseBuildings: ProjectedBuilding[] = [];
  for (const rb of raw.buildings ?? []) {
    if (!Array.isArray(rb.o) || rb.o.length < 3) continue;
    const outer = rb.o.map(([px, py]) => proj(px, py));
    const holes = (Array.isArray(rb.i) ? rb.i : []).map((hr) =>
      Array.isArray(hr) ? hr.map(([px, py]) => proj(px, py)) : [],
    ).filter((hr) => hr.length >= 3);
    const bbox = bboxOf(outer);
    const area = Math.abs(
      outer.reduce((acc, p, i) => {
        const q = outer[(i + 1) % outer.length];
        return acc + (p[0] * q[1] - q[0] * p[1]);
      }, 0) * 0.5,
    );
    baseBuildings.push({
      id: rb.id,
      outer,
      holes,
      bbox,
      cx: (bbox.minX + bbox.maxX) * 0.5,
      cz: (bbox.minZ + bbox.maxZ) * 0.5,
      area,
      type: rb.t || 'yes',
      name: rb.n,
      amenity: rb.a,
      colour: rb.c,
      tagLevels: typeof rb.l === 'number' ? rb.l : undefined,
      tagH: typeof rb.h === 'number' ? rb.h : undefined,
    });
  }

  const baseRoads: ProjectedRoad[] = [];
  for (const rr of raw.roads ?? []) {
    if (!Array.isArray(rr.p) || rr.p.length < 2) continue;
    const pts = rr.p.map(([px, py]) => proj(px, py));
    const t = rr.t || 'residential';
    const kind: 'car' | 'service' | 'path' = CAR_ROAD_TYPES.has(t)
      ? 'car'
      : t === 'service'
        ? 'service'
        : 'path';
    const w = rr.w ?? ROAD_WIDTH_BY_TYPE[t] ?? 6.2;
    baseRoads.push({
      id: rr.id,
      t,
      kind,
      p: pts,
      bbox: bboxOf(pts),
      hw: w * 0.5,
      n: rr.n,
      ow: Boolean(rr.ow),
      lanes: typeof rr.ln === 'number' ? rr.ln : kind === 'car' ? 2 : 1,
      sw: rr.sw ?? 'yes',
      swl: rr.swl,
      swr: rr.swr,
      swb: rr.swb,
      sv: rr.sv,
      br: Boolean(rr.br),
    });
  }

  const baseAreas: ProjectedArea[] = [];
  for (const ra of raw.areas ?? []) {
    if (!Array.isArray(ra.o) || ra.o.length < 3 || !AREA_MAT[ra.k]) continue;
    const outer = ra.o.map(([px, py]) => proj(px, py));
    const holes = (Array.isArray(ra.i) ? ra.i : []).map((hr) =>
      Array.isArray(hr) ? hr.map(([px, py]) => proj(px, py)) : [],
    ).filter((hr) => hr.length >= 3);
    baseAreas.push({
      k: ra.k,
      o: outer,
      i: holes,
      bbox: bboxOf(outer),
      n: ra.n,
    });
  }

  const baseTrees: ProjectedTree[] = [];
  for (let i = 0; i < (raw.trees?.length ?? 0); i++) {
    const rt = raw.trees![i];
    const [wx, wz] = proj(rt[0], rt[1]);
    const h = hash01(i * 19 + 5);
    baseTrees.push({
      x: wx,
      z: wz,
      conifer: (rt[2] ?? 0) === 1 || h < 0.22,
      scale: 0.85 + h * 0.45,
    });
  }

  const matSet = createOpenWorldMaterials(maxAnisotropy, isIOS, isMobile, isSoftwareGl);
  const treeAssets = createTreeAssets(maxAnisotropy, isIOS, isMobile);
  const sfCity: SfCityStreamerHandle = createSfCityStreamer({
    maxAnisotropy,
    isIOS,
    isMobile,
    isSoftwareGl,
    treeAssets,
    onReady: () => onMapDataUpdated?.(),
  });
  root.add(sfCity.root);

  let extraTerrain: ExtraTerrainProvider | null = null;

  // Authentic single Davis city tile + adjacent & real-time streamed OpenGeoWorld cities
  const GRID_MIN_T = 0;
  const GRID_MAX_T = 0;
  const activeChunks = new Map<string, ActiveChunk>();
  const ogwSectors = new Map<string, StreamedOpenGeoWorldSector>();
  const ogwLoading = new Map<string, Promise<StreamedOpenGeoWorldSector>>();
  const obstacles = new Set<DynamicObstacleProvider>();

  const buildRadius = isIOS ? 760 : isMobile ? 980 : 1380;
  const unloadRadius = isIOS ? 1200 : isMobile ? 1500 : 2100;

  const ensureChunk = (tx: number, tz: number, cx: number, cz: number): ActiveChunk => {
    const key = `${tx}_${tz}_${cx}_${cz}`;
    const existing = activeChunks.get(key);
    if (existing) return existing;

    const offX = tx * tileSpan;
    const offZ = tz * tileSpan;
    const rect: Rect2D = {
      minX: baseRect.minX + offX + cx * chunkSpan,
      maxX: baseRect.minX + offX + (cx + 1) * chunkSpan,
      minZ: baseRect.minZ + offZ + cz * chunkSpan,
      maxZ: baseRect.minZ + offZ + (cz + 1) * chunkSpan,
    };

    const chunk = buildChunkGeometry(
      tx,
      tz,
      cx,
      cz,
      rect,
      offX,
      offZ,
      baseAreas,
      baseRoads,
      baseBuildings,
      baseTrees,
      matSet,
      treeAssets,
      isMobile,
      isSoftwareGl,
    );
    activeChunks.set(key, chunk);
    root.add(chunk.group);
    return chunk;
  };

  const ensureOgwChunk = (
    sector: StreamedOpenGeoWorldSector,
    cx: number,
    cz: number,
  ): ActiveChunk => {
    const key = `ogw_${sector.sectorId}_${cx}_${cz}`;
    const existing = activeChunks.get(key);
    if (existing) return existing;

    const gridN = 2;
    const spanX = (sector.rect.maxX - sector.rect.minX) / gridN;
    const spanZ = (sector.rect.maxZ - sector.rect.minZ) / gridN;
    const rect: Rect2D = {
      minX: sector.rect.minX + cx * spanX,
      maxX: sector.rect.minX + (cx + 1) * spanX,
      minZ: sector.rect.minZ + cz * spanZ,
      maxZ: sector.rect.minZ + (cz + 1) * spanZ,
    };

    const chunk = buildChunkGeometry(
      99,
      99,
      cx,
      cz,
      rect,
      0,
      0,
      sector.areas,
      sector.roads,
      sector.buildings,
      sector.trees,
      matSet,
      treeAssets,
      isMobile,
      isSoftwareGl,
    );
    chunk.key = key;
    activeChunks.set(key, chunk);
    root.add(chunk.group);
    return chunk;
  };

  const disposeSectorChunks = (sectorId: string) => {
    const prefix = `ogw_${sectorId}_`;
    for (const [k, ch] of activeChunks.entries()) {
      if (k.startsWith(prefix)) {
        root.remove(ch.group);
        ch.disposables.forEach((g) => g.dispose());
        activeChunks.delete(k);
      }
    }
  };

  const loadOpenGeoWorldCity = async (
    city: OpenGeoWorldCityEntry,
    explicitSectorId?: string,
  ): Promise<StreamedOpenGeoWorldSector> => {
    for (const sec of ogwSectors.values()) {
      if (sec.cityId === city.id || (Math.abs(sec.lat - city.lat) < 0.008 && Math.abs(sec.lon - city.lon) < 0.008)) {
        for (let cx = 0; cx < 2; cx++) {
          for (let cz = 0; cz < 2; cz++) {
            ensureOgwChunk(sec, cx, cz);
          }
        }
        return sec;
      }
    }

    const sectorId = explicitSectorId || city.sectorId || 'ogw_global';
    const existingJob = ogwLoading.get(sectorId);
    if (existingJob) {
      const done = await existingJob;
      if (done.cityId === city.id) return done;
    }

    const anchor =
      ADJACENT_OGW_SECTORS.find((a) => a.sectorId === sectorId) ??
      ADJACENT_OGW_SECTORS[ADJACENT_OGW_SECTORS.length - 1];

    const job = (async () => {
      const sector = await streamOpenGeoWorldCity({
        sectorId: anchor.sectorId,
        city,
        offsetX: anchor.offsetX,
        offsetZ: anchor.offsetZ,
        radiusM: anchor.radiusM,
      });
      disposeSectorChunks(anchor.sectorId);
      ogwSectors.set(anchor.sectorId, sector);
      for (let cx = 0; cx < 2; cx++) {
        for (let cz = 0; cz < 2; cz++) {
          ensureOgwChunk(sector, cx, cz);
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        }
      }
      onMapDataUpdated?.();
      return sector;
    })();

    ogwLoading.set(sectorId, job);
    try {
      return await job;
    } finally {
      if (ogwLoading.get(sectorId) === job) {
        ogwLoading.delete(sectorId);
      }
    }
  };

  // Eagerly build central chunks around CPM Tuning Garage (-180, 189) & city downtown
  const bootCenters: Array<[number, number]> = [
    [-180, 189],
    [-180, -80],
    [240, 200],
    [240, 680],
  ];
  for (const [bx, bz] of bootCenters) {
    const tx = clamp(Math.floor((bx - baseRect.minX) / tileSpan), GRID_MIN_T, GRID_MAX_T);
    const tz = clamp(Math.floor((bz - baseRect.minZ) / tileSpan), GRID_MIN_T, GRID_MAX_T);
    const localX = bx - (baseRect.minX + tx * tileSpan);
    const localZ = bz - (baseRect.minZ + tz * tileSpan);
    const cx = clamp(Math.floor(localX / chunkSpan), 0, chunkGridN - 1);
    const cz = clamp(Math.floor(localZ / chunkSpan), 0, chunkGridN - 1);
    ensureChunk(tx, tz, cx, cz);
  }

  let lastStreamCheck = -10;
  let nextBgSectorIdx = 0;
  let lastBgSectorAttempt = 1.5;

  const nearChunks = (x: number, z: number, r = 0): ActiveChunk[] => {
    const out: ActiveChunk[] = [];
    for (const ch of activeChunks.values()) {
      if (
        x >= ch.rect.minX - r &&
        x <= ch.rect.maxX + r &&
        z >= ch.rect.minZ - r &&
        z <= ch.rect.maxZ + r
      ) {
        out.push(ch);
      }
    }
    return out;
  };

  const onRoad = (x: number, z: number, pad = 0): boolean => {
    const chunks = nearChunks(x, z, 18);
    for (let ci = 0; ci < chunks.length; ci++) {
      const segs = chunks[ci].roads.near(x, z, Math.max(2, pad));
      for (let si = 0; si < segs.length; si++) {
        const s = segs[si];
        if (closestOnSeg(x, z, s.ax, s.az, s.bx, s.bz).d < s.road.hw + pad) {
          return true;
        }
      }
    }
    return false;
  };

  const onSidewalk = (x: number, z: number): boolean => {
    const chunks = nearChunks(x, z, 6);
    for (let ci = 0; ci < chunks.length; ci++) {
      const segs = chunks[ci].raised.near(x, z, 1);
      for (let si = 0; si < segs.length; si++) {
        const s = segs[si];
        if (closestOnSeg(x, z, s.ax, s.az, s.bx, s.bz).d <= s.hw) {
          return true;
        }
      }
    }
    return false;
  };

  const groundAt = (x: number, z: number, hintY?: number): number => {
    const extraH = extraTerrain?.groundAt(x, z, hintY);
    if (extraH !== null && extraH !== undefined) return extraH;
    const sfH = sfCity.groundAt(x, z, hintY);
    if (sfH !== null) return sfH;
    const th = terrainHeightAt(x, z);
    if (th < -0.5 || th > 0.8) return th;
    if (isInsideCpmGarageBay(x, z, 0)) return 0.24;
    if (onSidewalk(x, z)) return SIDEWALK_Y;
    if (onRoad(x, z, 0)) return ROAD_DECK_Y;

    // Check OpenGeoWorld streamed road decks & bridges
    for (const sec of ogwSectors.values()) {
      if (
        x >= sec.rect.minX - 10 &&
        x <= sec.rect.maxX + 10 &&
        z >= sec.rect.minZ - 10 &&
        z <= sec.rect.maxZ + 10
      ) {
        for (let ri = 0; ri < sec.roads.length; ri++) {
          const rd = sec.roads[ri];
          if (
            x >= rd.bbox.minX - rd.hw &&
            x <= rd.bbox.maxX + rd.hw &&
            z >= rd.bbox.minZ - rd.hw &&
            z <= rd.bbox.maxZ + rd.hw
          ) {
            for (let pi = 0; pi < rd.p.length - 1; pi++) {
              const q = closestOnSeg(x, z, rd.p[pi][0], rd.p[pi][1], rd.p[pi + 1][0], rd.p[pi + 1][1]);
              if (q.d <= rd.hw + 0.5) {
                return rd.br ? 0.35 : ROAD_DECK_Y;
              }
            }
          }
        }
        return 0;
      }
    }

    return 0;
  };

  const CONNECTOR_ROADS: ReadonlyArray<readonly [number, number, number, number, 'ew' | 'ns']> = [
    [-2815, -40, 4270, STREET_WIDTH, 'ew'],
    [2385, -40, 1930, STREET_WIDTH, 'ew'],
    [2800, 720, 1100, STREET_WIDTH, 'ew'],
    [275, -1850, 6150, STREET_WIDTH, 'ew'],
    [675, 2250, 6150, STREET_WIDTH, 'ew'],
    [-1250, 200, 4600, STREET_WIDTH, 'ns'],
    [-3650, -1025, 4850, STREET_WIDTH, 'ns'],
    [180, -2435, 3830, STREET_WIDTH, 'ns'],
    [180, 2935, 2830, STREET_WIDTH, 'ns'],
    [2250, 25, 4450, STREET_WIDTH, 'ns'],
    [3350, -350, 5200, STREET_WIDTH, 'ns'],
    [-2050, 3100, 1700, STREET_WIDTH, 'ns'],
    [2700, -1200, 1180, STREET_WIDTH, 'ns'],
  ];

  const onConnectorRoad = (x: number, z: number): boolean => {
    for (let i = 0; i < CONNECTOR_ROADS.length; i++) {
      const [cx, cz, len, width, dir] = CONNECTOR_ROADS[i];
      const hw = (dir === 'ew' ? len : width) * 0.5;
      const hd = (dir === 'ew' ? width : len) * 0.5;
      if (Math.abs(x - cx) <= hw && Math.abs(z - cz) <= hd) {
        return true;
      }
    }
    return false;
  };

  const surfaceAt = (x: number, z: number, hintY?: number): GroundSurface => {
    const extraH = extraTerrain?.groundAt(x, z, hintY);
    if (extraH !== null && extraH !== undefined) return 'road';
    if (isInsideCpmGarageBay(x, z, 2)) return 'road';
    if (pointInAnyCustomDistrict(x, z, 0)) return 'road';
    if (onConnectorRoad(x, z)) return 'road';
    if (onRoad(x, z, 0.25)) return 'road';
    if (onSidewalk(x, z)) return 'sidewalk';

    for (const sec of ogwSectors.values()) {
      if (
        x >= sec.rect.minX - 10 &&
        x <= sec.rect.maxX + 10 &&
        z >= sec.rect.minZ - 10 &&
        z <= sec.rect.maxZ + 10
      ) {
        for (let ri = 0; ri < sec.roads.length; ri++) {
          const rd = sec.roads[ri];
          if (
            x >= rd.bbox.minX - rd.hw &&
            x <= rd.bbox.maxX + rd.hw &&
            z >= rd.bbox.minZ - rd.hw &&
            z <= rd.bbox.maxZ + rd.hw
          ) {
            for (let pi = 0; pi < rd.p.length - 1; pi++) {
              if (closestOnSeg(x, z, rd.p[pi][0], rd.p[pi][1], rd.p[pi + 1][0], rd.p[pi + 1][1]).d <= rd.hw + 0.5) {
                return 'road';
              }
            }
          }
        }
        return 'grass';
      }
    }

    if (isInsideSanFranciscoBounds(x, z)) {
      const sfH = sfCity.groundAt(x, z, hintY);
      if (sfH !== null && sfH > -0.3) return 'road';
      return 'water';
    }

    const th = terrainHeightAt(x, z);
    if (th < -0.55) return 'water';

    const chunks = nearChunks(x, z, 2);
    for (let ci = 0; ci < chunks.length; ci++) {
      const areas = chunks[ci].areas;
      for (let ai = 0; ai < areas.length; ai++) {
        const a = areas[ai];
        if (
          x < a.bbox.minX ||
          x > a.bbox.maxX ||
          z < a.bbox.minZ ||
          z > a.bbox.maxZ
        ) {
          continue;
        }
        if (pointInShape(x, z, a.o, a.i)) {
          if (a.k === 'parking' || a.k === 'plaza' || a.k === 'playground' || a.k === 'track') return 'road';
          if (a.k === 'water') return 'water';
          if (a.k === 'sand' || a.k === 'grass' || a.k === 'wood' || a.k === 'pitch' || a.k === 'farm') return 'grass';
        }
      }
    }

    return 'grass';
  };


  const nearestRoad = (
    x: number,
    z: number,
    maxD = 45,
  ): { road: ProjectedRoad; x: number; z: number; d: number } | null => {
    let best: { road: ProjectedRoad; x: number; z: number; d: number } | null = null;
    const chunks = nearChunks(x, z, maxD);
    for (let ci = 0; ci < chunks.length; ci++) {
      const segs = chunks[ci].roads.near(x, z, maxD);
      for (let si = 0; si < segs.length; si++) {
        const s = segs[si];
        const q = closestOnSeg(x, z, s.ax, s.az, s.bx, s.bz);
        if (q.d <= maxD && (!best || q.d < best.d)) {
          best = { road: s.road, x: q.x, z: q.z, d: q.d };
        }
      }
    }
    return best;
  };

  const resolveCircle = (
    x: number,
    z: number,
    r: number,
    ignore: DynamicObstacleProvider | null = null,
  ): [number, number] => {
    let cx = x;
    let cz = z;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;

      for (const ob of obstacles) {
        if (ob === ignore) continue;
        const circles = ob.circles();
        for (let i = 0; i < circles.length; i++) {
          const c = circles[i];
          const dx = cx - c.x;
          const dz = cz - c.z;
          const d = Math.hypot(dx, dz);
          const minD = r + c.r;
          if (d < minD) {
            const inv = 1 / (d || 1e-5);
            cx = c.x + dx * inv * minD;
            cz = c.z + dz * inv * minD;
            moved = true;
          }
        }
      }

      const chunks = nearChunks(cx, cz, r + 2);
      for (let ci = 0; ci < chunks.length; ci++) {
        const ch = chunks[ci];
        const cols = ch.colliders.near(cx, cz, r + 1);
        for (let bi = 0; bi < cols.length; bi++) {
          const b = cols[bi];
          if (
            cx < b.bbox.minX - r ||
            cx > b.bbox.maxX + r ||
            cz < b.bbox.minZ - r ||
            cz > b.bbox.maxZ + r
          ) {
            continue;
          }
          const inside = pointInShape(cx, cz, b.outer, b.holes);
          let bestDist = Infinity;
          let bx = cx;
          let bz = cz;
          const rings = [b.outer, ...b.holes];
          for (let ri = 0; ri < rings.length; ri++) {
            const ring = rings[ri];
            for (let k = 0; k < ring.length; k++) {
              const p = ring[k];
              const q = ring[(k + 1) % ring.length];
              const hit = closestOnSeg(cx, cz, p[0], p[1], q[0], q[1]);
              if (hit.d < bestDist) {
                bestDist = hit.d;
                bx = hit.x;
                bz = hit.z;
              }
            }
          }
          if (inside) {
            const dx = bx - cx;
            const dz = bz - cz;
            const l = Math.hypot(dx, dz) || 1e-5;
            cx = bx + (dx / l) * r;
            cz = bz + (dz / l) * r;
            moved = true;
          } else if (bestDist < r) {
            const dx = cx - bx;
            const dz = cz - bz;
            const l = bestDist || 1e-5;
            cx = bx + (dx / l) * r;
            cz = bz + (dz / l) * r;
            moved = true;
          }
        }

        const trees = ch.trees.near(cx, cz, r + 0.8);
        for (let ti = 0; ti < trees.length; ti++) {
          const tr = trees[ti];
          const dx = cx - tr.x;
          const dz = cz - tr.z;
          const d = Math.hypot(dx, dz);
          const minD = r + tr.r;
          if (d < minD) {
            const inv = 1 / (d || 1e-5);
            cx = tr.x + dx * inv * minD;
            cz = tr.z + dz * inv * minD;
            moved = true;
          }
        }
      }

      if (extraTerrain) {
        const [ex, ez] = extraTerrain.resolveCircle(cx, cz, r);
        if (ex !== cx || ez !== cz) {
          cx = ex;
          cz = ez;
          moved = true;
        }
      }

      if (isInsideSanFranciscoBounds(cx, cz)) {
        const [sx, sz] = sfCity.resolveCircle(cx, cz, r);
        if (sx !== cx || sz !== cz) {
          cx = sx;
          cz = sz;
          moved = true;
        }
      }

      if (!moved) break;
    }
    return [cx, cz];
  };

  return {
    root,
    tileSpan,
    baseRect,
    update: (
      _dt: number,
      elapsed: number,
      focusX: number,
      focusZ: number,
      pauseBgStreaming = false,
      renderDistance = 1000,
      propsDistance = 180,
    ) => {
      matSet.updateWater(elapsed);
      treeAssets.windTimeUniform.value = elapsed;
      if (pauseBgStreaming) return;
      sfCity.update(elapsed, focusX, focusZ);

      if (elapsed - lastStreamCheck < 0.16) return;
      lastStreamCheck = elapsed;

      const effBuildRadius = clamp(renderDistance * 0.95, 220, buildRadius);
      const effUnloadRadius = Math.max(effBuildRadius + 320, Math.min(unloadRadius, renderDistance * 1.65));
      const visRadius = Math.max(340, renderDistance * 1.25);
      const treeVisRadius = Math.max(120, propsDistance * 2.2);

      // Stream adjacent OpenGeoWorld real-world city sectors only on proximity (no idle boot downloads)
      void nextBgSectorIdx;
      void lastBgSectorAttempt;

      // Stream any nearby OpenGeoWorld sector if player approaches directly
      for (const anchor of ADJACENT_OGW_SECTORS) {
        if (Math.hypot(focusX - anchor.offsetX, focusZ - anchor.offsetZ) < 1950) {
          const loadedSec = ogwSectors.get(anchor.sectorId);
          if (!loadedSec && !ogwLoading.has(anchor.sectorId)) {
            void loadOpenGeoWorldCity(anchor.defaultCity, anchor.sectorId).catch(() => {});
          } else if (loadedSec) {
            for (let cx = 0; cx < 2; cx++) {
              for (let cz = 0; cz < 2; cz++) {
                ensureOgwChunk(loadedSec, cx, cz);
              }
            }
          }
        }
      }

      // Unload distant chunks & apply Render/Props distance visibility culling
      for (const [key, ch] of activeChunks.entries()) {
        const d = Math.hypot(ch.centerX - focusX, ch.centerZ - focusZ);
        if (d > effUnloadRadius) {
          root.remove(ch.group);
          ch.disposables.forEach((g) => g.dispose());
          activeChunks.delete(key);
        } else {
          ch.group.visible = d <= visRadius;
          ch.treeGroup.visible = propsDistance >= 30 && d <= treeVisRadius;
        }
      }

      // Build nearest missing Davis chunk within effBuildRadius (max 1 per tick)
      let bestCandidate: { tx: number; tz: number; cx: number; cz: number; dist: number } | null = null;
      const minTx = clamp(Math.floor((focusX - effBuildRadius - baseRect.minX) / tileSpan), GRID_MIN_T, GRID_MAX_T);
      const maxTx = clamp(Math.floor((focusX + effBuildRadius - baseRect.minX) / tileSpan), GRID_MIN_T, GRID_MAX_T);
      const minTz = clamp(Math.floor((focusZ - effBuildRadius - baseRect.minZ) / tileSpan), GRID_MIN_T, GRID_MAX_T);
      const maxTz = clamp(Math.floor((focusZ + effBuildRadius - baseRect.minZ) / tileSpan), GRID_MIN_T, GRID_MAX_T);

      for (let tx = minTx; tx <= maxTx; tx++) {
        for (let tz = minTz; tz <= maxTz; tz++) {
          const tileOx = baseRect.minX + tx * tileSpan;
          const tileOz = baseRect.minZ + tz * tileSpan;
          for (let cx = 0; cx < chunkGridN; cx++) {
            for (let cz = 0; cz < chunkGridN; cz++) {
              const key = `${tx}_${tz}_${cx}_${cz}`;
              if (activeChunks.has(key)) continue;
              const centerX = tileOx + (cx + 0.5) * chunkSpan;
              const centerZ = tileOz + (cz + 0.5) * chunkSpan;
              const d = Math.hypot(centerX - focusX, centerZ - focusZ);
              if (d <= effBuildRadius && (!bestCandidate || d < bestCandidate.dist)) {
                bestCandidate = { tx, tz, cx, cz, dist: d };
              }
            }
          }
        }
      }

      if (bestCandidate) {
        ensureChunk(bestCandidate.tx, bestCandidate.tz, bestCandidate.cx, bestCandidate.cz);
      }
    },
    groundAt,
    surfaceAt,
    onRoad,
    onSidewalk,
    resolveCircle,
    nearestRoad,
    describeLocation: (x: number, z: number) => {
      if (isInsideCpmGarageBay(x, z, 18)) return 'CPM Tuning Garage';
      let ogwCity: string | null = null;
      for (const sec of ogwSectors.values()) {
        if (
          x >= sec.rect.minX &&
          x <= sec.rect.maxX &&
          z >= sec.rect.minZ &&
          z <= sec.rect.maxZ
        ) {
          ogwCity = sec.cityName;
          break;
        }
      }
      const roadHit = nearestRoad(x, z, 28);
      if (roadHit?.road.n) {
        return ogwCity ? `${roadHit.road.n} · ${ogwCity}` : roadHit.road.n;
      }
      if (ogwCity) return ogwCity;
      const chunks = nearChunks(x, z, 4);
      for (let i = 0; i < chunks.length; i++) {
        for (let j = 0; j < chunks[i].areas.length; j++) {
          const a = chunks[i].areas[j];
          if (a.n && a.k !== 'parking' && pointInShape(x, z, a.o, a.i)) {
            return a.n;
          }
        }
      }
      const sfPlace = sfCity.describeLocation(x, z);
      if (sfPlace) return sfPlace;
      return describeCameraContext(x, z);
    },
    getCarRoadsNear: (x: number, z: number, radius: number) => {
      const seen = new Set<ProjectedRoad>();
      const out: ProjectedRoad[] = [];
      const chunks = nearChunks(x, z, radius);
      for (let ci = 0; ci < chunks.length; ci++) {
        const list = chunks[ci].carRoads;
        for (let ri = 0; ri < list.length; ri++) {
          const r = list[ri];
          if (!seen.has(r)) {
            seen.add(r);
            out.push(r);
          }
        }
      }
      return out;
    },
    addObstacle: (obs: DynamicObstacleProvider) => {
      obstacles.add(obs);
    },
    removeObstacle: (obs: DynamicObstacleProvider) => {
      obstacles.delete(obs);
    },
    loadOpenGeoWorldCity,
    setExtraTerrainProvider: (provider: ExtraTerrainProvider | null) => {
      extraTerrain = provider;
    },
    getMapRenderData: () => ({
      tileSpan,
      tileRect: baseRect,
      areas: baseAreas,
      roads: baseRoads,
      buildings: baseBuildings.filter((b) => b.area >= 85 && b.type !== 'shed' && b.type !== 'garage' && b.type !== 'garages'),
      gridMinT: GRID_MIN_T,
      gridMaxT: GRID_MAX_T,
      ogwSectors: Array.from(ogwSectors.values()),
      sfReady: sfCity.isReady(),
    }),
    dispose: () => {
      sfCity.dispose();
      for (const ch of activeChunks.values()) {
        root.remove(ch.group);
        ch.disposables.forEach((g) => g.dispose());
      }
      activeChunks.clear();
      ogwSectors.clear();
      matSet.dispose();
      treeAssets.dispose();
    },
  };
}
