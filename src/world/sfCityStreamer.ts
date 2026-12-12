import * as THREE from 'three';
import {
  clamp,
  hash01,
  type Rect2D,
  SpatialHash,
  type Vec2Tuple,
} from './openWorldGeo';
import {
  SF_OFFSET_X,
  SF_OFFSET_Z,
  SF_WORLD_BOUNDS,
  isInsideSanFranciscoBounds,
} from './worldLayout';

export interface SfTreeAssetRef {
  broadWood: THREE.BufferGeometry;
  broadLeaf: THREE.BufferGeometry;
  coniferWood: THREE.BufferGeometry;
  coniferLeaf: THREE.BufferGeometry;
  barkMat: THREE.MeshStandardMaterial;
  broadMat: THREE.MeshStandardMaterial;
  coniferMat: THREE.MeshStandardMaterial;
}

export interface SfCityStreamerHandle {
  root: THREE.Group;
  isReady: () => boolean;
  update: (elapsed: number, focusX: number, focusZ: number) => void;
  groundAt: (x: number, z: number) => number | null;
  resolveCircle: (x: number, z: number, r: number) => [number, number];
  describeLocation: (x: number, z: number) => string | null;
  dispose: () => void;
}

interface SfMeta {
  extent: { x0: number; z0: number; x1: number; z1: number };
  cell: number;
  nx: number;
  nz: number;
  tile: number;
  tiles: [number, number];
}

interface SfBuildingsData {
  count: number;
  TC: number;
  TR: number;
  X0: number;
  Z0: number;
  tile: number;
  tileFirst: Uint32Array;
  tileCount: Uint32Array;
  v0: Uint32Array;
  nv: Uint16Array;
  base: Float32Array;
  h: Float32Array;
  minH: Float32Array;
  kind: Uint8Array;
  roof: Uint8Array;
  color: Uint32Array;
  roofColor: Uint32Array;
  verts: Int16Array;
  tileOf: Uint16Array;
}

interface SfRoadEdge {
  id: number;
  name: string;
  cls: string;
  width: number;
  sidewalk: number;
  bridge: boolean;
  tunnel: boolean;
  pts: Array<[number, number]>; // world-offset [x, z]
  ys: number[];
  bbox: Rect2D;
}

interface SfLake {
  name: string;
  level: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

interface SfTree {
  x: number;
  z: number;
  conifer: boolean;
  scale: number;
}

interface SfNamedPlace {
  name: string;
  x: number;
  z: number;
}

interface SfActiveTile {
  key: string;
  tx: number;
  tz: number;
  cx: number;
  cz: number;
  group: THREE.Group;
  disposables: THREE.BufferGeometry[];
  colliders: SpatialHash<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
  deckSegs: Array<{ ax: number; az: number; ay: number; bx: number; bz: number; by: number; hw: number }>;
}

const CLS_NAMES = [
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
  'living_street',
  'busway',
  'road',
  'service',
  'pedestrian',
  'track',
  'motorway_link',
  'trunk_link',
  'primary_link',
  'secondary_link',
  'tertiary_link',
];

const SURF_COLORS: Array<[number, number, number]> = [
  [0.12, 0.25, 0.34], // 0 water seabed
  [0.24, 0.25, 0.28], // 1 asphalt
  [0.64, 0.63, 0.6],  // 2 concrete
  [0.44, 0.56, 0.31], // 3 grass
  [0.85, 0.77, 0.58], // 4 sand
  [0.54, 0.45, 0.34], // 5 dirt
  [0.48, 0.47, 0.45], // 6 rock
  [0.31, 0.44, 0.25], // 7 forest
  [0.49, 0.52, 0.32], // 8 scrub
  [0.54, 0.61, 0.38], // 9 yard
];

async function gunzipBuf(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const u8 = new Uint8Array(buf);
  if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }
  return buf;
}

function parseBuildingsBin(buf: ArrayBuffer): SfBuildingsData {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(
    dv.getUint8(0),
    dv.getUint8(1),
    dv.getUint8(2),
    dv.getUint8(3),
  );
  if (magic !== 'SFB1') {
    throw new Error(`Invalid buildings.bin magic: ${magic}`);
  }
  const count = dv.getUint32(4, true);
  const nverts = dv.getUint32(8, true);
  const TC = dv.getUint16(12, true);
  const TR = dv.getUint16(14, true);
  const X0 = dv.getFloat32(16, true) + SF_OFFSET_X;
  const Z0 = dv.getFloat32(20, true) + SF_OFFSET_Z;
  const T = TC * TR;

  let o = 24;
  const tileFirst = new Uint32Array(buf.slice(o, o + T * 4));
  o += T * 4;
  const tileCount = new Uint32Array(buf.slice(o, o + T * 4));
  o += T * 4;

  const v0 = new Uint32Array(count);
  const nv = new Uint16Array(count);
  const base = new Float32Array(count);
  const h = new Float32Array(count);
  const minH = new Float32Array(count);
  const kind = new Uint8Array(count);
  const roof = new Uint8Array(count);
  const color = new Uint32Array(count);
  const roofColor = new Uint32Array(count);
  const tileOf = new Uint16Array(count);

  for (let i = 0; i < count; i++, o += 28) {
    v0[i] = dv.getUint32(o, true);
    nv[i] = dv.getUint16(o + 4, true);
    base[i] = dv.getInt16(o + 6, true) / 50;
    h[i] = dv.getUint16(o + 8, true) / 10;
    minH[i] = dv.getUint16(o + 10, true) / 10;
    kind[i] = dv.getUint8(o + 13);
    roof[i] = dv.getUint8(o + 14);
    color[i] = dv.getUint32(o + 18, true);
    roofColor[i] = dv.getUint32(o + 22, true);
  }
  const verts = new Int16Array(buf.slice(o, o + nverts * 4));
  for (let t = 0; t < T; t++) {
    const first = tileFirst[t];
    const cnt = tileCount[t];
    for (let k = 0; k < cnt; k++) {
      tileOf[first + k] = t;
    }
  }

  return {
    count,
    TC,
    TR,
    X0,
    Z0,
    tile: 512,
    tileFirst,
    tileCount,
    v0,
    nv,
    base,
    h,
    minH,
    kind,
    roof,
    color,
    roofColor,
    verts,
    tileOf,
  };
}

class SimpleGeoBuilder {
  private pos: number[] = [];
  private norm: number[] = [];
  private col: number[] = [];
  private uv: number[] = [];

  public tri(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    x3: number,
    y3: number,
    z3: number,
    r: number,
    g: number,
    b: number,
    nx: number,
    ny: number,
    nz: number,
    u1: number,
    v1: number,
    u2: number,
    v2: number,
    u3: number,
    v3: number,
  ): void {
    this.pos.push(x1, y1, z1, x2, y2, z2, x3, y3, z3);
    this.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.col.push(r, g, b, r, g, b, r, g, b);
    this.uv.push(u1, v1, u2, v2, u3, v3);
  }

  public addWallQuad(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    y0: number,
    y1: number,
    r: number,
    g: number,
    b: number,
    uvScale = 0.14,
  ): void {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return;
    // Outward normal for CCW ring on XZ (Y-up: right-hand cross of edge (dx,0,dz) x (0,1,0) = (-dz, 0, dx) or (dz, 0, -dx))
    const nx = dz / len;
    const nz = -dx / len;
    const u1 = len * uvScale;
    const v1 = (y1 - y0) * uvScale;
    this.tri(
      ax, y0, az,
      bx, y0, bz,
      bx, y1, bz,
      r, g, b, nx, 0, nz,
      0, 0, u1, 0, u1, v1,
    );
    this.tri(
      ax, y0, az,
      bx, y1, bz,
      ax, y1, az,
      r, g, b, nx, 0, nz,
      0, 0, u1, v1, 0, v1,
    );
  }

  public build(): THREE.BufferGeometry | null {
    if (this.pos.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    return g;
  }
}

export function createSfCityStreamer(options: {
  maxAnisotropy: number;
  isIOS: boolean;
  isMobile: boolean;
  isSoftwareGl: boolean;
  treeAssets: SfTreeAssetRef;
  onReady?: () => void;
}): SfCityStreamerHandle {
  const { maxAnisotropy, isIOS, isMobile, isSoftwareGl, treeAssets, onReady } = options;
  const root = new THREE.Group();
  root.name = 'SanFrancisco1To1Metropolis';

  const disposables: Array<{ dispose: () => void }> = [];
  const texLoader = new THREE.TextureLoader();
  const aniso = isIOS ? 1 : Math.min(maxAnisotropy, isMobile ? 2 : 4);

  const loadTex = (url: string, isColor: boolean, repeat = 1) => {
    const t = texLoader.load(url);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = aniso;
    disposables.push(t);
    return t;
  };

  const stuccoCol = loadTex('/sfmap/pbr/stucco_color.jpg', true, 1);
  const stuccoNor = loadTex('/sfmap/pbr/stucco_normal.jpg', false, 1);
  const roofCol = loadTex('/sfmap/pbr/roof_color.jpg', true, 1);
  const roofNor = loadTex('/sfmap/pbr/roof_normal.jpg', false, 1);
  const concreteCol = loadTex('/sfmap/pbr/concrete_color.jpg', true, 1);
  const concreteNor = loadTex('/sfmap/pbr/concrete_normal.jpg', false, 1);
  const rockCol = loadTex('/sfmap/pbr/rock_color.jpg', true, 1);
  const asphaltTex = loadTex('/openworld/textures/asphalt.jpg', true, 1);
  const asphaltNor = loadTex('/openworld/textures/asphalt-normal.jpg', false, 1);
  const modernGlassTex = loadTex('/opengeoworld/facades/modern-1.jpg', true, 1);

  const terrainMat = new THREE.MeshStandardMaterial({
    map: rockCol,
    vertexColors: true,
    roughness: 0.91,
    metalness: 0.02,
    envMapIntensity: 0.25,
  });

  const wallMat = new THREE.MeshStandardMaterial({
    map: stuccoCol,
    normalMap: isIOS ? null : stuccoNor,
    normalScale: new THREE.Vector2(0.55, 0.55),
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.06,
    envMapIntensity: 0.48,
  });

  const towerGlassMat = new THREE.MeshStandardMaterial({
    map: modernGlassTex,
    vertexColors: true,
    roughness: 0.22,
    metalness: 0.32,
    envMapIntensity: 1.05,
  });

  const roofMat = new THREE.MeshStandardMaterial({
    map: roofCol,
    normalMap: isIOS ? null : roofNor,
    normalScale: new THREE.Vector2(0.45, 0.45),
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.05,
    envMapIntensity: 0.35,
  });

  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    normalMap: isIOS ? null : asphaltNor,
    normalScale: new THREE.Vector2(0.4, 0.4),
    color: new THREE.Color('#3b4048'),
    roughness: 0.78,
    metalness: 0.06,
    envMapIntensity: 0.28,
  });

  const deckMat = new THREE.MeshStandardMaterial({
    map: concreteCol,
    normalMap: isIOS ? null : concreteNor,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: new THREE.Color('#c8c5bd'),
    roughness: 0.82,
    metalness: 0.06,
    envMapIntensity: 0.35,
  });

  const lakeTimeUniform = { value: 0 };
  const lakeWaterMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1a7ba8'),
    roughness: 0.14,
    metalness: 0.28,
    envMapIntensity: 1.25,
    transparent: true,
    opacity: 0.9,
  });
  lakeWaterMat.onBeforeCompile = (sh) => {
    sh.uniforms.uLakeT = lakeTimeUniform;
    sh.vertexShader = 'varying vec2 vLakeXZ;\n' + sh.vertexShader;
    sh.vertexShader = sh.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      vLakeXZ = (modelMatrix * vec4(transformed, 1.0)).xz;`,
    );
    sh.fragmentShader = 'uniform float uLakeT;\nvarying vec2 vLakeXZ;\n' + sh.fragmentShader;
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `#include <normal_fragment_begin>
      vec2 lr = vec2(cos(vLakeXZ.x * 1.4 + uLakeT * 1.2), sin(vLakeXZ.y * 1.6 - uLakeT * 0.95));
      normal = normalize(normal + mat3(viewMatrix) * vec3(lr.x, 0.0, lr.y) * 0.05);`,
    );
  };

  disposables.push(
    terrainMat,
    wallMat,
    towerGlassMat,
    roofMat,
    roadMat,
    deckMat,
    lakeWaterMat,
  );

  let ready = false;
  let disposed = false;
  let meta: SfMeta | null = null;
  let heightGrid: Int16Array | null = null;
  let surfGrid: Uint8Array | null = null;
  let bldData: SfBuildingsData | null = null;
  let roadsByTile: Map<number, SfRoadEdge[]> = new Map();
  let tileTrees: Map<number, SfTree[]> = new Map();
  let lakes: SfLake[] = [];
  let namedPlaces: SfNamedPlace[] = [];

  const activeTiles = new Map<string, SfActiveTile>();
  const farGroup = new THREE.Group();
  farGroup.name = 'SfFarSkylineAndLandmarks';
  root.add(farGroup);

  const heightAtLocal = (wx: number, wz: number): number => {
    if (!meta || !heightGrid) return 0;
    const x0 = meta.extent.x0 + SF_OFFSET_X;
    const z0 = meta.extent.z0 + SF_OFFSET_Z;
    const inv = 1 / meta.cell;
    const fx = (wx - x0) * inv;
    const fz = (wz - z0) * inv;
    const i = clamp(Math.floor(fx), 0, meta.nx - 2);
    const j = clamp(Math.floor(fz), 0, meta.nz - 2);
    const tx = clamp(fx - i, 0, 1);
    const tz = clamp(fz - j, 0, 1);
    const k = j * meta.nx + i;
    const a = heightGrid[k];
    const b = heightGrid[k + 1];
    const c = heightGrid[k + meta.nx];
    const d = heightGrid[k + meta.nx + 1];
    return ((a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz) * 0.01;
  };

  const surfAtLocal = (wx: number, wz: number): number => {
    if (!meta || !surfGrid) return 3;
    const x0 = meta.extent.x0 + SF_OFFSET_X;
    const z0 = meta.extent.z0 + SF_OFFSET_Z;
    const i = clamp(Math.round((wx - x0) / meta.cell), 0, meta.nx - 1);
    const j = clamp(Math.round((wz - z0) / meta.cell), 0, meta.nz - 1);
    return surfGrid[j * meta.nx + i];
  };

  const buildFarSkylineAndHeroes = () => {
    if (!bldData || !meta) return;

    // 1. Merge tall skyline towers (h >= 24m) across all 178,202 buildings for dramatic horizon silhouette
    const skyWall = new SimpleGeoBuilder();
    const skyRoof = new SimpleGeoBuilder();
    const B = bldData;

    for (let i = 0; i < B.count; i++) {
      const h = B.h[i];
      if (h < 24 || B.nv[i] < 3) continue;
      const t = B.tileOf[i];
      const ox = B.X0 + (t % B.TC) * B.tile;
      const oz = B.Z0 + Math.floor(t / B.TC) * B.tile;
      const y0 = B.base[i] + B.minH[i] - 1.5;
      const y1 = B.base[i] + h;
      const n = B.nv[i];
      const vStart = B.v0[i] * 2;
      const cInt = B.color[i];
      const cr = ((cInt >> 16) & 255) / 255 || 0.78;
      const cg = ((cInt >> 8) & 255) / 255 || 0.8;
      const cb = (cInt & 255) / 255 || 0.84;

      let cx = 0;
      let cz = 0;
      const ring: Vec2Tuple[] = [];
      for (let k = 0; k < n; k++) {
        const px = ox + B.verts[vStart + k * 2] / 16;
        const pz = oz + B.verts[vStart + k * 2 + 1] / 16;
        ring.push([px, pz]);
        cx += px;
        cz += pz;
      }
      cx /= n;
      cz /= n;

      for (let k = 0; k < n; k++) {
        const p = ring[k];
        const q = ring[(k + 1) % n];
        skyWall.addWallQuad(p[0], p[1], q[0], q[1], y0, y1, cr, cg, cb, 0.08);
        skyRoof.tri(cx, y1, cz, p[0], y1, p[1], q[0], y1, q[1], cr * 0.72, cg * 0.74, cb * 0.78, 0, 1, 0, 0, 0, 1, 0, 0, 1);
      }
    }

    const farWallGeo = skyWall.build();
    const farRoofGeo = skyRoof.build();
    if (farWallGeo) {
      const m = new THREE.Mesh(farWallGeo, towerGlassMat);
      m.receiveShadow = true;
      farGroup.add(m);
      disposables.push(farWallGeo);
    }
    if (farRoofGeo) {
      const m = new THREE.Mesh(farRoofGeo, roofMat);
      farGroup.add(m);
      disposables.push(farRoofGeo);
    }

    // 2. Iconic San Francisco Hero Landmarks (Golden Gate Bridge, Bay Bridge, Transamerica Pyramid, Salesforce Tower, Sutro Tower, Coit Tower, Ferry Building)
    const orangeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#c2412a'),
      roughness: 0.48,
      metalness: 0.25,
      envMapIntensity: 0.65,
    });
    const transMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e2e8f0'),
      roughness: 0.35,
      metalness: 0.15,
      envMapIntensity: 0.85,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#94a3b8'),
      roughness: 0.36,
      metalness: 0.72,
      envMapIntensity: 0.95,
    });
    disposables.push(orangeMat, transMat, steelMat);

    // Golden Gate Bridge (origin [-4742, -4564] + SF offset, dir [-0.0918, -0.9958], span 1280m, towerTop 227m)
    {
      const gg = new THREE.Group();
      const ox = -4742 + SF_OFFSET_X;
      const oz = -4564 + SF_OFFSET_Z;
      const dirX = -0.0918;
      const dirZ = -0.9958;
      gg.position.set(ox, 0, oz);
      gg.rotation.y = Math.atan2(-dirX, -dirZ);

      const towerLegG = new THREE.BoxGeometry(4.2, 227, 6.2);
      const strutG = new THREE.BoxGeometry(27.4, 5.5, 4.4);
      const deckSpanG = new THREE.BoxGeometry(25, 4.2, 2100);
      const cableG = new THREE.CylinderGeometry(0.45, 0.45, 1980, 6);
      disposables.push(towerLegG, strutG, deckSpanG, cableG);

      for (const s of [0, -1280]) {
        for (const l of [-13.7, 13.7]) {
          const leg = new THREE.Mesh(towerLegG, orangeMat);
          leg.position.set(l, 113.5, s);
          leg.castShadow = !isSoftwareGl;
          gg.add(leg);
        }
        for (const h of [100, 145, 185, 220]) {
          const strut = new THREE.Mesh(strutG, orangeMat);
          strut.position.set(0, h, s);
          gg.add(strut);
        }
      }
      const roadDeck = new THREE.Mesh(deckSpanG, deckMat);
      roadDeck.position.set(0, 74, -640);
      gg.add(roadDeck);

      for (const l of [-13.7, 13.7]) {
        const cab = new THREE.Mesh(cableG, orangeMat);
        cab.rotation.x = Math.PI * 0.5;
        cab.position.set(l, 152, -640);
        gg.add(cab);
      }
      farGroup.add(gg);
    }

    // Bay Bridge West Span (SF [2525.8, -1254.6] -> YBI [4590.8, -3682.5])
    {
      const sfX = 2525.8 + SF_OFFSET_X;
      const sfZ = -1254.6 + SF_OFFSET_Z;
      const ybiX = 4590.8 + SF_OFFSET_X;
      const ybiZ = -3682.5 + SF_OFFSET_Z;
      const dx = ybiX - sfX;
      const dz = ybiZ - sfZ;
      const spanLen = Math.hypot(dx, dz);

      const bay = new THREE.Group();
      bay.position.set(sfX, 0, sfZ);
      bay.rotation.y = Math.atan2(-dx, -dz);

      const pylonG = new THREE.BoxGeometry(3.5, 158, 4.5);
      const bayDeckG = new THREE.BoxGeometry(20, 4, spanLen);
      disposables.push(pylonG, bayDeckG);

      for (const s of [649, 1372, 1750, 2128, 2831]) {
        for (const l of [-10.6, 10.6]) {
          const leg = new THREE.Mesh(pylonG, steelMat);
          leg.position.set(l, 79, -s);
          bay.add(leg);
        }
      }
      const upperDeck = new THREE.Mesh(bayDeckG, deckMat);
      upperDeck.position.set(0, 58, -spanLen * 0.5);
      bay.add(upperDeck);
      farGroup.add(bay);
    }

    // Transamerica Pyramid (1463.8, -2249.4)
    {
      const tx = 1463.8 + SF_OFFSET_X;
      const tz = -2249.4 + SF_OFFSET_Z;
      const ty = Math.max(0, heightAtLocal(tx, tz));
      const pyrG = new THREE.ConeGeometry(28, 260, 4);
      disposables.push(pyrG);
      const pyr = new THREE.Mesh(pyrG, transMat);
      pyr.position.set(tx, ty + 130, tz);
      pyr.rotation.y = Math.PI * 0.25 + 0.157;
      pyr.castShadow = !isSoftwareGl;
      farGroup.add(pyr);
    }

    // Salesforce Tower (1979.5, -1651.5)
    {
      const sx = 1979.5 + SF_OFFSET_X;
      const sz = -1651.5 + SF_OFFSET_Z;
      const sy = Math.max(0, heightAtLocal(sx, sz));
      const sfG = new THREE.CylinderGeometry(16, 26, 326, 16);
      disposables.push(sfG);
      const sfTower = new THREE.Mesh(sfG, towerGlassMat);
      sfTower.position.set(sx, sy + 163, sz);
      sfTower.castShadow = !isSoftwareGl;
      farGroup.add(sfTower);
    }

    // Coit Tower (1195.3, -3049.4)
    {
      const cx = 1195.3 + SF_OFFSET_X;
      const cz = -3049.4 + SF_OFFSET_Z;
      const cy = Math.max(0, heightAtLocal(cx, cz));
      const coitG = new THREE.CylinderGeometry(5.6, 6.4, 64, 14);
      disposables.push(coitG);
      const coit = new THREE.Mesh(coitG, transMat);
      coit.position.set(cx, cy + 32, cz);
      coit.castShadow = !isSoftwareGl;
      farGroup.add(coit);
    }

    // Sutro Tower (-2947.2, 2182)
    {
      const ux = -2947.2 + SF_OFFSET_X;
      const uz = 2182 + SF_OFFSET_Z;
      const uy = Math.max(0, heightAtLocal(ux, uz));
      const legG = new THREE.CylinderGeometry(1.4, 3.8, 298, 6);
      disposables.push(legG);
      for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
        const leg = new THREE.Mesh(legG, orangeMat);
        leg.position.set(ux + Math.cos(a) * 8, uy + 149, uz + Math.sin(a) * 8);
        farGroup.add(leg);
      }
    }

    // Embarcadero / Crissy Field Waterfront GTA Street-Race Gates (strictly ZERO cars/humans)
    {
      const gateArchG = new THREE.BoxGeometry(22, 1.2, 1.2);
      const gatePostG = new THREE.BoxGeometry(0.9, 8.2, 0.9);
      const gateMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#f59e0b'),
        emissive: new THREE.Color('#f59e0b'),
        emissiveIntensity: 0.75,
      });
      disposables.push(gateArchG, gatePostG, gateMat);

      const gates: Array<[number, number, number]> = [
        [2240 + SF_OFFSET_X, -2250 + SF_OFFSET_Z, 0.6],
        [1520 + SF_OFFSET_X, -3420 + SF_OFFSET_Z, 1.4],
        [-2100 + SF_OFFSET_X, -3480 + SF_OFFSET_Z, 1.5],
      ];
      for (const [gx, gz, yaw] of gates) {
        const gy = Math.max(0.5, heightAtLocal(gx, gz));
        const g = new THREE.Group();
        g.position.set(gx, gy, gz);
        g.rotation.y = yaw;
        const p1 = new THREE.Mesh(gatePostG, gateMat);
        p1.position.set(-10.5, 4.1, 0);
        const p2 = new THREE.Mesh(gatePostG, gateMat);
        p2.position.set(10.5, 4.1, 0);
        const bar = new THREE.Mesh(gateArchG, gateMat);
        bar.position.set(0, 8.2, 0);
        g.add(p1, p2, bar);
        farGroup.add(g);
      }
    }
  };

  const buildTile = (tx: number, tz: number): SfActiveTile => {
    const key = `${tx}_${tz}`;
    const B = bldData!;
    const tileOx = B.X0 + tx * B.tile;
    const tileOz = B.Z0 + tz * B.tile;
    const cx = tileOx + B.tile * 0.5;
    const cz = tileOz + B.tile * 0.5;

    const group = new THREE.Group();
    group.name = `sf_tile_${key}`;
    const localDisposables: THREE.BufferGeometry[] = [];
    const colliders = new SpatialHash<{ minX: number; maxX: number; minZ: number; maxZ: number }>(36);
    const deckSegs: SfActiveTile['deckSegs'] = [];

    // 1. High-Res Terrain Patch (64x64 @ 8m step covering the 512m tile + skirt)
    {
      const N = 65;
      const step = B.tile / (N - 1);
      const tPos = new Float32Array(N * N * 3);
      const tNor = new Float32Array(N * N * 3);
      const tCol = new Float32Array(N * N * 3);
      const tUv = new Float32Array(N * N * 2);
      const tIdx: number[] = [];

      let v = 0;
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const x = tileOx + i * step;
          const z = tileOz + j * step;
          const sc = surfAtLocal(x, z);
          let y = heightAtLocal(x, z);
          if (sc === 0 && y < 0.15) y = Math.min(y, -2.5);

          tPos[v * 3] = x;
          tPos[v * 3 + 1] = y;
          tPos[v * 3 + 2] = z;

          const hx = (heightAtLocal(x + 4, z) - heightAtLocal(x - 4, z)) / 8;
          const hz = (heightAtLocal(x, z + 4) - heightAtLocal(x, z - 4)) / 8;
          const l = Math.hypot(hx, 1, hz) || 1;
          tNor[v * 3] = -hx / l;
          tNor[v * 3 + 1] = 1 / l;
          tNor[v * 3 + 2] = -hz / l;

          const rgb = SURF_COLORS[sc] || SURF_COLORS[3];
          tCol[v * 3] = rgb[0];
          tCol[v * 3 + 1] = rgb[1];
          tCol[v * 3 + 2] = rgb[2];
          tUv[v * 2] = x / 48;
          tUv[v * 2 + 1] = z / 48;
          v++;
        }
      }
      for (let j = 0; j < N - 1; j++) {
        for (let i = 0; i < N - 1; i++) {
          const a = j * N + i;
          const b = a + 1;
          const c = a + N;
          const d = c + 1;
          tIdx.push(a, c, b, b, c, d);
        }
      }
      const tGeo = new THREE.BufferGeometry();
      tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
      tGeo.setAttribute('normal', new THREE.BufferAttribute(tNor, 3));
      tGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
      tGeo.setAttribute('uv', new THREE.BufferAttribute(tUv, 2));
      tGeo.setIndex(tIdx);
      tGeo.computeBoundingSphere();

      const tMesh = new THREE.Mesh(tGeo, terrainMat);
      tMesh.receiveShadow = true;
      group.add(tMesh);
      localDisposables.push(tGeo);
    }

    // 2. Real Lakes inside this tile (105 lakes across SF parks & reservoirs)
    {
      const tMaxX = tileOx + B.tile;
      const tMaxZ = tileOz + B.tile;
      for (let li = 0; li < lakes.length; li++) {
        const lk = lakes[li];
        if (lk.x1 < tileOx || lk.x0 > tMaxX || lk.z1 < tileOz || lk.z0 > tMaxZ) continue;
        const x0 = Math.max(tileOx, lk.x0);
        const x1 = Math.min(tMaxX, lk.x1);
        const z0 = Math.max(tileOz, lk.z0);
        const z1 = Math.min(tMaxZ, lk.z1);
        if (x1 - x0 < 2 || z1 - z0 < 2) continue;

        const wGeo = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
        wGeo.rotateX(-Math.PI / 2);
        const wMesh = new THREE.Mesh(wGeo, lakeWaterMat);
        wMesh.position.set((x0 + x1) * 0.5, lk.level + 0.12, (z0 + z1) * 0.5);
        group.add(wMesh);
        localDisposables.push(wGeo);
      }
    }

    // 3. All Real Buildings in this 512m Tile (from 178,202 total footprints)
    {
      const wallBuilder = new SimpleGeoBuilder();
      const glassBuilder = new SimpleGeoBuilder();
      const roofBuilder = new SimpleGeoBuilder();

      const tIdx = tz * B.TC + tx;
      if (tx >= 0 && tx < B.TC && tz >= 0 && tz < B.TR) {
        const first = B.tileFirst[tIdx];
        const count = B.tileCount[tIdx];
        for (let i = first; i < first + count; i++) {
          const n = B.nv[i];
          if (n < 3) continue;
          const h = Math.max(2.6, B.h[i]);
          const minH = B.minH[i];
          const y0 = B.base[i] + minH - (minH > 1 ? 0 : 1.8);
          const y1 = B.base[i] + h;
          const vStart = B.v0[i] * 2;
          const isTower = h >= 22 || B.kind[i] === 3 || B.kind[i] === 5;
          const targetWall = isTower ? glassBuilder : wallBuilder;

          const cInt = B.color[i];
          const rcInt = B.roofColor[i];
          const seed = hash01(i * 37 + 13);
          const cr = cInt ? ((cInt >> 16) & 255) / 255 : 0.8 + seed * 0.14;
          const cg = cInt ? ((cInt >> 8) & 255) / 255 : 0.77 + seed * 0.14;
          const cb = cInt ? (cInt & 255) / 255 : 0.72 + seed * 0.15;
          const rr = rcInt ? ((rcInt >> 16) & 255) / 255 : cr * 0.74;
          const rg = rcInt ? ((rcInt >> 8) & 255) / 255 : cg * 0.72;
          const rb = rcInt ? (rcInt & 255) / 255 : cb * 0.7;

          let minX = Infinity;
          let maxX = -Infinity;
          let minZ = Infinity;
          let maxZ = -Infinity;
          let sumX = 0;
          let sumZ = 0;
          const ring: Vec2Tuple[] = [];
          for (let k = 0; k < n; k++) {
            const px = tileOx + B.verts[vStart + k * 2] / 16;
            const pz = tileOz + B.verts[vStart + k * 2 + 1] / 16;
            ring.push([px, pz]);
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (pz < minZ) minZ = pz;
            if (pz > maxZ) maxZ = pz;
            sumX += px;
            sumZ += pz;
          }
          const bCx = sumX / n;
          const bCz = sumZ / n;

          if (minH < 2.2) {
            colliders.insert(minX, minZ, maxX, maxZ, { minX, maxX, minZ, maxZ });
          }

          const pitchH = B.roof[i] === 1 || B.roof[i] === 2 ? Math.min(2.6, h * 0.25) : 0;
          for (let k = 0; k < n; k++) {
            const p = ring[k];
            const q = ring[(k + 1) % n];
            targetWall.addWallQuad(p[0], p[1], q[0], q[1], y0, y1, cr, cg, cb, 0.14);
            roofBuilder.tri(
              bCx, y1 + pitchH, bCz,
              p[0], y1, p[1],
              q[0], y1, q[1],
              rr, rg, rb,
              0, 1, 0,
              0.5, 0.5, 0, 0, 1, 0,
            );
          }
        }
      }

      const wGeo = wallBuilder.build();
      if (wGeo) {
        const m = new THREE.Mesh(wGeo, wallMat);
        m.castShadow = !isSoftwareGl;
        m.receiveShadow = true;
        group.add(m);
        localDisposables.push(wGeo);
      }
      const gGeo = glassBuilder.build();
      if (gGeo) {
        const m = new THREE.Mesh(gGeo, towerGlassMat);
        m.castShadow = !isSoftwareGl;
        m.receiveShadow = true;
        group.add(m);
        localDisposables.push(gGeo);
      }
      const rGeo = roofBuilder.build();
      if (rGeo) {
        const m = new THREE.Mesh(rGeo, roofMat);
        m.receiveShadow = true;
        group.add(m);
        localDisposables.push(rGeo);
      }
    }

    // 4. All Real Roads, Sidewalks & Bridges in this 512m Tile
    {
      const tIdx = tz * B.TC + tx;
      const tileEdges = roadsByTile.get(tIdx);
      if (tileEdges && tileEdges.length > 0) {
        const rPos: number[] = [];
        const rNor: number[] = [];
        const rUv: number[] = [];
        const rIdx: number[] = [];
        let vBase = 0;

        const dPos: number[] = [];
        const dNor: number[] = [];
        const dUv: number[] = [];
        const dIdx: number[] = [];
        let dvBase = 0;

        for (let ei = 0; ei < tileEdges.length; ei++) {
          const e = tileEdges[ei];
          if (e.tunnel || e.pts.length < 2) continue;
          const hw = Math.max(2.2, e.width * 0.5);
          const sw = e.bridge ? hw + 1.2 : hw + Math.min(2.2, e.sidewalk);

          let sAcc = 0;
          for (let k = 0; k < e.pts.length - 1; k++) {
            const ax = e.pts[k][0];
            const az = e.pts[k][1];
            const ay = e.ys[k] + (e.bridge ? 0.15 : 0.14);
            const bx = e.pts[k + 1][0];
            const bz = e.pts[k + 1][1];
            const by = e.ys[k + 1] + (e.bridge ? 0.15 : 0.14);
            const dx = bx - ax;
            const dz = bz - az;
            const len = Math.hypot(dx, dz);
            if (len < 0.1) continue;
            const nx = -dz / len;
            const nz = dx / len;
            const u0 = sAcc * 0.1;
            const u1 = (sAcc + len) * 0.1;
            sAcc += len;

            if (e.bridge) {
              deckSegs.push({ ax, az, ay, bx, bz, by, hw: sw });
            }

            // Road asphalt ribbon
            rPos.push(
              ax - nx * hw, ay, az - nz * hw,
              ax + nx * hw, ay, az + nz * hw,
              bx - nx * hw, by, bz - nz * hw,
              bx + nx * hw, by, bz + nz * hw,
            );
            rNor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
            rUv.push(0, u0, 1, u0, 0, u1, 1, u1);
            rIdx.push(vBase, vBase + 2, vBase + 1, vBase + 1, vBase + 2, vBase + 3);
            vBase += 4;

            // Sidewalk / Bridge curb deck slightly below asphalt edges
            if (sw > hw + 0.3) {
              const syA = ay - 0.04;
              const syB = by - 0.04;
              dPos.push(
                ax - nx * sw, syA, az - nz * sw,
                ax + nx * sw, syA, az + nz * sw,
                bx - nx * sw, syB, bz - nz * sw,
                bx + nx * sw, syB, bz + nz * sw,
              );
              dNor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
              dUv.push(0, u0, 2, u0, 0, u1, 2, u1);
              dIdx.push(dvBase, dvBase + 2, dvBase + 1, dvBase + 1, dvBase + 2, dvBase + 3);
              dvBase += 4;
            }
          }
        }

        if (rPos.length > 0) {
          const rGeo = new THREE.BufferGeometry();
          rGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
          rGeo.setAttribute('normal', new THREE.Float32BufferAttribute(rNor, 3));
          rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
          rGeo.setIndex(rIdx);
          rGeo.computeBoundingSphere();
          const rm = new THREE.Mesh(rGeo, roadMat);
          rm.receiveShadow = true;
          group.add(rm);
          localDisposables.push(rGeo);
        }
        if (dPos.length > 0) {
          const dGeo = new THREE.BufferGeometry();
          dGeo.setAttribute('position', new THREE.Float32BufferAttribute(dPos, 3));
          dGeo.setAttribute('normal', new THREE.Float32BufferAttribute(dNor, 3));
          dGeo.setAttribute('uv', new THREE.Float32BufferAttribute(dUv, 2));
          dGeo.setIndex(dIdx);
          dGeo.computeBoundingSphere();
          const dm = new THREE.Mesh(dGeo, deckMat);
          dm.receiveShadow = true;
          group.add(dm);
          localDisposables.push(dGeo);
        }
      }
    }

    // 5. Real Trees in this 512m Tile (from 10,842 trees)
    {
      const tIdx = tz * B.TC + tx;
      const trees = tileTrees.get(tIdx);
      if (trees && trees.length > 0) {
        const broadMats: THREE.Matrix4[] = [];
        const coniferMats: THREE.Matrix4[] = [];
        const tmp = new THREE.Object3D();
        for (let i = 0; i < trees.length; i++) {
          const tr = trees[i];
          const gy = heightAtLocal(tr.x, tr.z);
          if (gy < 0.2) continue;
          tmp.position.set(tr.x, gy - 0.1, tr.z);
          tmp.rotation.set(0, hash01(i * 19 + tIdx) * Math.PI * 2, 0);
          tmp.scale.setScalar(tr.scale);
          tmp.updateMatrix();
          if (tr.conifer) coniferMats.push(tmp.matrix.clone());
          else broadMats.push(tmp.matrix.clone());
        }
        const addBatch = (
          woodGeo: THREE.BufferGeometry,
          leafGeo: THREE.BufferGeometry,
          leafMat: THREE.MeshStandardMaterial,
          mats: THREE.Matrix4[],
        ) => {
          if (mats.length === 0) return;
          const wInst = new THREE.InstancedMesh(woodGeo, treeAssets.barkMat, mats.length);
          const lInst = new THREE.InstancedMesh(leafGeo, leafMat, mats.length);
          wInst.castShadow = !isSoftwareGl;
          lInst.castShadow = !isSoftwareGl;
          lInst.receiveShadow = true;
          for (let i = 0; i < mats.length; i++) {
            wInst.setMatrixAt(i, mats[i]);
            lInst.setMatrixAt(i, mats[i]);
          }
          wInst.instanceMatrix.needsUpdate = true;
          lInst.instanceMatrix.needsUpdate = true;
          wInst.computeBoundingSphere();
          lInst.computeBoundingSphere();
          group.add(wInst, lInst);
        };
        addBatch(treeAssets.broadWood, treeAssets.broadLeaf, treeAssets.broadMat, broadMats);
        addBatch(treeAssets.coniferWood, treeAssets.coniferLeaf, treeAssets.coniferMat, coniferMats);
      }
    }

    return { key, tx, tz, cx, cz, group, disposables: localDisposables, colliders, deckSegs };
  };

  // Start background streaming of 21MB SF dataset so core Davis + Garage boot stays instant
  void (async () => {
    try {
      const metaRes = await fetch('/sfmap/meta.json');
      if (!metaRes.ok || disposed) return;
      const m = (await metaRes.json()) as SfMeta;

      const [hBuf, sBuf, rBuf, bBuf, xBuf] = await Promise.all([
        fetch('/sfmap/height.bin.gz').then((r) => r.arrayBuffer()).then(gunzipBuf),
        fetch('/sfmap/surf.bin.gz').then((r) => r.arrayBuffer()).then(gunzipBuf),
        fetch('/sfmap/roads.json.gz').then((r) => r.arrayBuffer()).then(gunzipBuf),
        fetch('/sfmap/buildings.bin.gz').then((r) => r.arrayBuffer()).then(gunzipBuf),
        fetch('/sfmap/extras.json.gz').then((r) => r.arrayBuffer()).then(gunzipBuf),
      ]);
      if (disposed) return;

      // Reconstruct Int16 heightmap residuals
      const resArr = new Int16Array(hBuf);
      const hArr = new Int16Array(m.nx * m.nz);
      hArr[0] = resArr[0];
      for (let i = 1; i < m.nx; i++) hArr[i] = resArr[i] + hArr[i - 1];
      for (let j = 1; j < m.nz; j++) {
        const o = j * m.nx;
        const u = o - m.nx;
        hArr[o] = resArr[o] + hArr[u];
        for (let i = 1; i < m.nx; i++) {
          hArr[o + i] = resArr[o + i] + hArr[o + i - 1] + hArr[u + i] - hArr[u + i - 1];
        }
      }

      const td = new TextDecoder();
      const roadsRaw = JSON.parse(td.decode(rBuf)) as {
        names: string[];
        pts: number[];
        edges: Array<number[]>;
      };
      const extrasRaw = JSON.parse(td.decode(xBuf)) as {
        lakes?: Array<{ name?: string; level: number; x0: number; z0: number; x1: number; z1: number }>;
        trees?: Array<[number, number]>;
        named?: Array<[string, number, number]>;
        peaks?: Array<[string, number, number]>;
      };

      const parsedBld = parseBuildingsBin(bBuf);
      const edgeMap = new Map<number, SfRoadEdge[]>();
      const P = roadsRaw.pts;

      for (let ei = 0; ei < roadsRaw.edges.length; ei++) {
        const E = roadsRaw.edges[ei];
        const nameIdx = E[2];
        const clsIdx = E[3];
        const width = E[6] || 8;
        const sidewalk = E[7] || 2;
        const flags = E[9] || 0;
        const p0 = E[10];
        const np = E[11];
        const pts: Array<[number, number]> = [];
        const ys: number[] = [];
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (let k = 0; k < np; k++) {
          const o = (p0 + k) * 3;
          const px = P[o] + SF_OFFSET_X;
          const pz = P[o + 1] + SF_OFFSET_Z;
          pts.push([px, pz]);
          ys.push(P[o + 2]);
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (pz < minZ) minZ = pz;
          if (pz > maxZ) maxZ = pz;
        }
        const edge: SfRoadEdge = {
          id: ei,
          name: roadsRaw.names[nameIdx] || '',
          cls: CLS_NAMES[clsIdx] || 'residential',
          width,
          sidewalk,
          bridge: Boolean(flags & 1),
          tunnel: Boolean(flags & 2),
          pts,
          ys,
          bbox: { minX, maxX, minZ, maxZ },
        };

        const tx0 = clamp(Math.floor((minX - parsedBld.X0) / parsedBld.tile), 0, parsedBld.TC - 1);
        const tx1 = clamp(Math.floor((maxX - parsedBld.X0) / parsedBld.tile), 0, parsedBld.TC - 1);
        const tz0 = clamp(Math.floor((minZ - parsedBld.Z0) / parsedBld.tile), 0, parsedBld.TR - 1);
        const tz1 = clamp(Math.floor((maxZ - parsedBld.Z0) / parsedBld.tile), 0, parsedBld.TR - 1);
        for (let tz = tz0; tz <= tz1; tz++) {
          for (let tx = tx0; tx <= tx1; tx++) {
            const k = tz * parsedBld.TC + tx;
            let arr = edgeMap.get(k);
            if (!arr) edgeMap.set(k, (arr = []));
            arr.push(edge);
          }
        }
      }

      const tMap = new Map<number, SfTree[]>();
      const rawTrees = extrasRaw.trees ?? [];
      for (let i = 0; i < rawTrees.length; i++) {
        const wx = rawTrees[i][0] + SF_OFFSET_X;
        const wz = rawTrees[i][1] + SF_OFFSET_Z;
        const tx = Math.floor((wx - parsedBld.X0) / parsedBld.tile);
        const tz = Math.floor((wz - parsedBld.Z0) / parsedBld.tile);
        if (tx < 0 || tx >= parsedBld.TC || tz < 0 || tz >= parsedBld.TR) continue;
        const k = tz * parsedBld.TC + tx;
        let arr = tMap.get(k);
        if (!arr) tMap.set(k, (arr = []));
        const hVal = hash01(i * 43 + 7);
        arr.push({
          x: wx,
          z: wz,
          conifer: hVal < 0.34,
          scale: 0.85 + hVal * 0.48,
        });
      }

      meta = m;
      heightGrid = hArr;
      surfGrid = new Uint8Array(sBuf);
      bldData = parsedBld;
      roadsByTile = edgeMap;
      tileTrees = tMap;
      lakes = (extrasRaw.lakes ?? []).map((lk) => ({
        name: lk.name || 'San Francisco Lake',
        level: lk.level,
        x0: lk.x0 + SF_OFFSET_X,
        z0: lk.z0 + SF_OFFSET_Z,
        x1: lk.x1 + SF_OFFSET_X,
        z1: lk.z1 + SF_OFFSET_Z,
      }));
      namedPlaces = [
        ...(extrasRaw.peaks ?? []).map((p) => ({
          name: p[0],
          x: p[1] + SF_OFFSET_X,
          z: p[2] + SF_OFFSET_Z,
        })),
      ];

      buildFarSkylineAndHeroes();
      ready = true;
      onReady?.();
    } catch {
      // Keep core world resilient if SF archive fails to load
    }
  })();

  let lastUpdateCheck = -10;
  const buildRadius = isIOS ? 820 : isMobile ? 1150 : 1650;
  const unloadRadius = isIOS ? 1300 : isMobile ? 1750 : 2400;

  return {
    root,
    isReady: () => ready,
    update: (elapsed: number, focusX: number, focusZ: number) => {
      lakeTimeUniform.value = elapsed;
      if (!ready || !bldData) return;

      if (elapsed - lastUpdateCheck < 0.14) return;
      lastUpdateCheck = elapsed;

      // Unload out-of-range tiles
      for (const [k, t] of activeTiles.entries()) {
        if (Math.hypot(t.cx - focusX, t.cz - focusZ) > unloadRadius) {
          root.remove(t.group);
          t.disposables.forEach((g) => g.dispose());
          activeTiles.delete(k);
        }
      }

      if (!isInsideSanFranciscoBounds(focusX, focusZ, buildRadius)) return;

      // Stream nearest missing 512m tile around focus
      const B = bldData;
      const minTx = clamp(Math.floor((focusX - buildRadius - B.X0) / B.tile), 0, B.TC - 1);
      const maxTx = clamp(Math.floor((focusX + buildRadius - B.X0) / B.tile), 0, B.TC - 1);
      const minTz = clamp(Math.floor((focusZ - buildRadius - B.Z0) / B.tile), 0, B.TR - 1);
      const maxTz = clamp(Math.floor((focusZ + buildRadius - B.Z0) / B.tile), 0, B.TR - 1);

      let best: { tx: number; tz: number; d: number } | null = null;
      for (let tz = minTz; tz <= maxTz; tz++) {
        for (let tx = minTx; tx <= maxTx; tx++) {
          const k = `${tx}_${tz}`;
          if (activeTiles.has(k)) continue;
          const cx = B.X0 + (tx + 0.5) * B.tile;
          const cz = B.Z0 + (tz + 0.5) * B.tile;
          const d = Math.hypot(cx - focusX, cz - focusZ);
          if (d <= buildRadius && (!best || d < best.d)) {
            best = { tx, tz, d };
          }
        }
      }

      if (best) {
        const tile = buildTile(best.tx, best.tz);
        activeTiles.set(tile.key, tile);
        root.add(tile.group);
      }
    },
    groundAt: (x: number, z: number) => {
      if (!ready || !isInsideSanFranciscoBounds(x, z)) return null;
      if (bldData) {
        const tx = Math.floor((x - bldData.X0) / bldData.tile);
        const tz = Math.floor((z - bldData.Z0) / bldData.tile);
        const tile = activeTiles.get(`${tx}_${tz}`);
        if (tile) {
          for (let i = 0; i < tile.deckSegs.length; i++) {
            const s = tile.deckSegs[i];
            const dx = s.bx - s.ax;
            const dz = s.bz - s.az;
            const l2 = dx * dx + dz * dz || 1;
            const t = clamp(((x - s.ax) * dx + (z - s.az) * dz) / l2, 0, 1);
            const d = Math.hypot(x - (s.ax + dx * t), z - (s.az + dz * t));
            if (d <= s.hw) return s.ay + (s.by - s.ay) * t;
          }
        }
      }
      return Math.max(0, heightAtLocal(x, z));
    },
    resolveCircle: (x: number, z: number, r: number): [number, number] => {
      if (!ready || !bldData || !isInsideSanFranciscoBounds(x, z)) return [x, z];
      let cx = x;
      let cz = z;
      const tx = Math.floor((cx - bldData.X0) / bldData.tile);
      const tz = Math.floor((cz - bldData.Z0) / bldData.tile);
      const tile = activeTiles.get(`${tx}_${tz}`);
      if (!tile) return [cx, cz];
      const near = tile.colliders.near(cx, cz, r + 4);
      for (let i = 0; i < near.length; i++) {
        const b = near[i];
        const clX = clamp(cx, b.minX, b.maxX);
        const clZ = clamp(cz, b.minZ, b.maxZ);
        const dx = cx - clX;
        const dz = cz - clZ;
        const d = Math.hypot(dx, dz);
        if (d < r) {
          if (d > 1e-4) {
            cx = clX + (dx / d) * r;
            cz = clZ + (dz / d) * r;
          } else {
            const dL = Math.abs(cx - b.minX);
            const dR = Math.abs(b.maxX - cx);
            const dT = Math.abs(cz - b.minZ);
            const dB = Math.abs(b.maxZ - cz);
            const m = Math.min(dL, dR, dT, dB);
            if (m === dL) cx = b.minX - r;
            else if (m === dR) cx = b.maxX + r;
            else if (m === dT) cz = b.minZ - r;
            else cz = b.maxZ + r;
          }
        }
      }
      return [cx, cz];
    },
    describeLocation: (x: number, z: number): string | null => {
      if (!ready || !isInsideSanFranciscoBounds(x, z)) return null;
      if (bldData) {
        const tx = clamp(Math.floor((x - bldData.X0) / bldData.tile), 0, bldData.TC - 1);
        const tz = clamp(Math.floor((z - bldData.Z0) / bldData.tile), 0, bldData.TR - 1);
        const edges = roadsByTile.get(tz * bldData.TC + tx);
        if (edges) {
          let bestName = '';
          let bestD = 38;
          for (let i = 0; i < edges.length; i++) {
            const e = edges[i];
            if (!e.name) continue;
            if (x < e.bbox.minX - 38 || x > e.bbox.maxX + 38 || z < e.bbox.minZ - 38 || z > e.bbox.maxZ + 38) continue;
            for (let k = 0; k < e.pts.length - 1; k++) {
              const ax = e.pts[k][0];
              const az = e.pts[k][1];
              const bx = e.pts[k + 1][0];
              const bz = e.pts[k + 1][1];
              const dx = bx - ax;
              const dz = bz - az;
              const l2 = dx * dx + dz * dz || 1;
              const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
              const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
              if (d < bestD) {
                bestD = d;
                bestName = e.name;
              }
            }
          }
          if (bestName) return `${bestName} · San Francisco`;
        }
      }
      for (let i = 0; i < lakes.length; i++) {
        const lk = lakes[i];
        if (x >= lk.x0 && x <= lk.x1 && z >= lk.z0 && z <= lk.z1) {
          return `${lk.name} · San Francisco`;
        }
      }
      for (let i = 0; i < namedPlaces.length; i++) {
        if (Math.hypot(x - namedPlaces[i].x, z - namedPlaces[i].z) < 220) {
          return `${namedPlaces[i].name} · San Francisco`;
        }
      }
      return 'San Francisco Bay Metropolis';
    },
    dispose: () => {
      disposed = true;
      for (const t of activeTiles.values()) {
        root.remove(t.group);
        t.disposables.forEach((g) => g.dispose());
      }
      activeTiles.clear();
      disposables.forEach((d) => d.dispose());
    },
  };
}
