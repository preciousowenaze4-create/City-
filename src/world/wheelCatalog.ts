import * as THREE from 'three';

export type WheelSpokeStyle =
  | 'stock'
  | 'hellcat_split7'
  | 'm2_y_spoke'
  | 'x6m_star_spoke';

export type WheelTireTread = 'street' | 'semi_slick' | 'offroad';

export interface WheelSpec {
  id: string;
  carId: string;
  index: number;
  name: string;
  shortLabel: string;
  brand: string;
  spokeStyle: WheelSpokeStyle;
  spokeCount: number;
  rimHex: string;
  lipHex: string;
  metalness: number;
  roughness: number;
  dishDepth: number; // 0..1
  defaultRimRatio: number; // 0.62..0.76
  centerLock?: boolean;
  tread: WheelTireTread;
  modelUrl: string;
  fallbackUrl?: string;
  priceNaira: 0;
}

export const WHEEL_CATALOG: readonly WheelSpec[] = [
  {
    id: 'wheel_dodge_hellcat',
    carId: 'dodge_challenger_srt_hellcat',
    index: 0,
    name: 'Dodge Challenger SRT Hellcat',
    shortLabel: 'HELLCAT',
    brand: 'Dodge SRT',
    spokeStyle: 'hellcat_split7',
    spokeCount: 7,
    rimHex: '#1f232b',
    lipHex: '#353c48',
    metalness: 0.78,
    roughness: 0.24,
    dishDepth: 0.34,
    defaultRimRatio: 0.71,
    tread: 'street',
    modelUrl: '/models/vehicles/dodge_challenger_hellcat_2015.glb',
    fallbackUrl:
      'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/Dodge_Challenger_Hellcat_2015.glb',
    priceNaira: 0,
  },
  {
    id: 'wheel_bmw_m2_competition',
    carId: 'bmw_m2_competition_2018',
    index: 1,
    name: 'BMW M2 Competition',
    shortLabel: 'M2 COMP',
    brand: 'BMW M',
    spokeStyle: 'm2_y_spoke',
    spokeCount: 5,
    rimHex: '#cfd6e0',
    lipHex: '#eef2f6',
    metalness: 0.88,
    roughness: 0.18,
    dishDepth: 0.30,
    defaultRimRatio: 0.74,
    tread: 'semi_slick',
    modelUrl: '/models/vehicles/bmw_m2_competition_2018.glb',
    fallbackUrl:
      'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/BMW_M2_Competition_2018%20(1).glb',
    priceNaira: 0,
  },
  {
    id: 'wheel_bmw_x6_m_competition',
    carId: 'bmw_x6_m_competition_2020',
    index: 2,
    name: 'BMW X6 M Competition',
    shortLabel: 'X6 M',
    brand: 'BMW M',
    spokeStyle: 'x6m_star_spoke',
    spokeCount: 6,
    rimHex: '#2b313c',
    lipHex: '#d8dee8',
    metalness: 0.84,
    roughness: 0.22,
    dishDepth: 0.38,
    defaultRimRatio: 0.72,
    tread: 'street',
    modelUrl:
      'https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Car%20garage/BMW_X6_M_Competition_2020%20(1).glb',
    priceNaira: 0,
  },
];

export function getWheelSpecById(id: string | undefined | null): WheelSpec {
  if (!id) return WHEEL_CATALOG[0];
  return WHEEL_CATALOG.find((w) => w.id === id) ?? WHEEL_CATALOG[0];
}

export function getDefaultWheelIdForVehicle(vehicle?: {
  id?: string | null;
  modelUrl?: string | null;
  name?: string | null;
} | null): string | null {
  if (!vehicle) return null;
  const id = (vehicle.id || '').toLowerCase();
  const url = (vehicle.modelUrl || '').toLowerCase();
  const name = (vehicle.name || '').toLowerCase();
  if (id === 'dodge_challenger_srt_hellcat' || url.includes('hellcat') || name.includes('hellcat')) {
    return 'wheel_dodge_hellcat';
  }
  if (
    id === 'bmw_m2_competition_2018' ||
    url.includes('m2_competition') ||
    name.includes('m2 competition')
  ) {
    return 'wheel_bmw_m2_competition';
  }
  if (
    id === 'bmw_x6_m_competition_2020' ||
    url.includes('x6_m_competition') ||
    name.includes('x6 m')
  ) {
    return 'wheel_bmw_x6_m_competition';
  }
  return null;
}

// Cached preview thumbnails for the 3 real car wheel/tire sets
const wheelThumbCache = new Map<string, string>();

export function getWheelThumbnailUrl(spec: WheelSpec): string {
  const existing = wheelThumbCache.get(spec.id);
  if (existing) return existing;
  if (typeof document === 'undefined') return '';

  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const cx = size * 0.5;
  const cy = size * 0.5;
  const tireOuter = 44;
  const rimOuter = spec.spokeStyle === 'x6m_star_spoke' ? 32 : 33;

  // Rubber tire sidewall & tread blocks
  ctx.beginPath();
  ctx.arc(cx, cy, tireOuter, 0, Math.PI * 2);
  ctx.fillStyle = '#111419';
  ctx.fill();

  ctx.strokeStyle = '#1e232b';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (tireOuter - 4), cy + Math.sin(a) * (tireOuter - 4));
    ctx.lineTo(cx + Math.cos(a) * tireOuter, cy + Math.sin(a) * tireOuter);
    ctx.stroke();
  }

  // Dark inner barrel & brake shadow
  ctx.beginPath();
  ctx.arc(cx, cy, rimOuter - 1, 0, Math.PI * 2);
  ctx.fillStyle = '#090b0f';
  ctx.fill();

  // Machined outer lip
  ctx.beginPath();
  ctx.arc(cx, cy, rimOuter, 0, Math.PI * 2);
  ctx.arc(cx, cy, rimOuter - 3.6, 0, Math.PI * 2, true);
  ctx.fillStyle = spec.lipHex;
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = spec.rimHex;
  ctx.strokeStyle = spec.rimHex;

  if (spec.spokeStyle === 'm2_y_spoke') {
    // 788M crisp interlocking Y-spoke pairs
    for (let i = 0; i < 10; i++) {
      ctx.save();
      ctx.rotate((i / 10) * Math.PI * 2);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(-3.8, -rimOuter + 3.5);
      ctx.moveTo(0, -6);
      ctx.lineTo(3.8, -rimOuter + 3.5);
      ctx.stroke();
      ctx.restore();
    }
  } else if (spec.spokeStyle === 'x6m_star_spoke') {
    // 809M Bi-color machined Star-Spoke split pairs
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i / 6) * Math.PI * 2);
      ctx.strokeStyle = spec.rimHex;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-2.5, -7);
      ctx.lineTo(-6.2, -rimOuter + 3.5);
      ctx.moveTo(2.5, -7);
      ctx.lineTo(6.2, -rimOuter + 3.5);
      ctx.stroke();

      ctx.strokeStyle = spec.lipHex;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-2.5, -7);
      ctx.lineTo(-6.2, -rimOuter + 3.5);
      ctx.moveTo(2.5, -7);
      ctx.lineTo(6.2, -rimOuter + 3.5);
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // Dodge Hellcat 7-Split Y/Fork Forged Spokes
    for (let i = 0; i < 7; i++) {
      ctx.save();
      ctx.rotate((i / 7) * Math.PI * 2);
      ctx.strokeStyle = spec.lipHex;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(-1.5, -7);
      ctx.lineTo(-5.0, -rimOuter + 3.5);
      ctx.moveTo(1.5, -7);
      ctx.lineTo(5.0, -rimOuter + 3.5);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Center hub & 5 lug nuts
  ctx.beginPath();
  ctx.arc(0, 0, 7.6, 0, Math.PI * 2);
  ctx.fillStyle = spec.rimHex;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = spec.brand === 'Dodge SRT' ? '#dc2626' : '#1d4ed8';
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  for (let b = 0; b < 5; b++) {
    const a = (b / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 5.2, Math.sin(a) * 5.2, 1.0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const url = canvas.toDataURL('image/png');
  wheelThumbCache.set(spec.id, url);
  return url;
}

// ============================================================================
// TIRE COMPOUND TEXTURES & SIDEWALL LETTERING
// ============================================================================

export type WheelTyreCompound = 'OFFROAD' | 'TOURING' | 'SPORT' | 'SEMI-SLICK';

const compoundTireTexCache = new Map<
  WheelTyreCompound,
  { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }
>();
let sharedTireLatheGeo: THREE.LatheGeometry | null = null;

export function getCompoundTireTextures(
  compound: WheelTyreCompound,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null {
  if (typeof document === 'undefined') return null;
  const cached = compoundTireTexCache.get(compound);
  if (cached) return cached;

  const w = 512;
  const h = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d');
  if (!cCtx || !bCtx) return null;

  const baseRubber =
    compound === 'OFFROAD'
      ? '#262b33'
      : compound === 'SEMI-SLICK'
        ? '#14171d'
        : compound === 'SPORT'
          ? '#1a1e25'
          : '#1e222a';
  cCtx.fillStyle = baseRubber;
  cCtx.fillRect(0, 0, w, h);

  bCtx.fillStyle = compound === 'SEMI-SLICK' ? '#dadada' : '#cfcfcf';
  bCtx.fillRect(0, 0, w, h);

  cCtx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let gx = 0; gx < w; gx += 4) {
    cCtx.fillRect(gx, 0, 1, h);
  }

  const grooveDark = '#050608';
  const grooveBump = '#101010';
  const midGroove = '#090b0f';
  const midBump = '#303030';

  const drawGrooveLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    lw: number,
    isMid = false,
  ) => {
    for (const shift of [-w, 0, w]) {
      cCtx.lineCap = 'round';
      cCtx.lineJoin = 'round';
      cCtx.lineWidth = lw;
      cCtx.strokeStyle = isMid ? midGroove : grooveDark;
      cCtx.beginPath();
      cCtx.moveTo(x1 + shift, y1);
      cCtx.lineTo(x2 + shift, y2);
      cCtx.stroke();

      bCtx.lineCap = 'round';
      bCtx.lineJoin = 'round';
      bCtx.lineWidth = lw;
      bCtx.strokeStyle = isMid ? midBump : grooveBump;
      bCtx.beginPath();
      bCtx.moveTo(x1 + shift, y1);
      bCtx.lineTo(x2 + shift, y2);
      bCtx.stroke();
    }
  };

  if (compound === 'OFFROAD') {
    cCtx.fillStyle = grooveDark;
    bCtx.fillStyle = grooveBump;
    const stepX = 64;
    for (let x = 0; x < w; x += stepX) {
      for (const shift of [-w, 0, w]) {
        cCtx.beginPath();
        cCtx.moveTo(x + shift, 0);
        cCtx.lineTo(x + 28 + shift, 0);
        cCtx.lineTo(x + 22 + shift, 66);
        cCtx.lineTo(x - 6 + shift, 66);
        cCtx.closePath();
        cCtx.fill();

        bCtx.beginPath();
        bCtx.moveTo(x + shift, 0);
        bCtx.lineTo(x + 28 + shift, 0);
        bCtx.lineTo(x + 22 + shift, 66);
        bCtx.lineTo(x - 6 + shift, 66);
        bCtx.closePath();
        bCtx.fill();

        const xo = x + 32;
        cCtx.beginPath();
        cCtx.moveTo(xo + shift, 256);
        cCtx.lineTo(xo + 28 + shift, 256);
        cCtx.lineTo(xo + 22 + shift, 190);
        cCtx.lineTo(xo - 6 + shift, 190);
        cCtx.closePath();
        cCtx.fill();

        bCtx.beginPath();
        bCtx.moveTo(xo + shift, 256);
        bCtx.lineTo(xo + 28 + shift, 256);
        bCtx.lineTo(xo + 22 + shift, 190);
        bCtx.lineTo(xo - 6 + shift, 190);
        bCtx.closePath();
        bCtx.fill();
      }
      drawGrooveLine(x + 14, 62, x + 46, 128, 12);
      drawGrooveLine(x + 46, 128, x + 16, 194, 12);
      drawGrooveLine(x + 36, 46, x + 64, 72, 10);
      drawGrooveLine(x + 4, 184, x + 32, 210, 10);
      drawGrooveLine(x + 24, 96, x + 42, 96, 3, true);
      drawGrooveLine(x + 54, 160, x + 72, 160, 3, true);
    }
    for (const cy of [64, 192]) {
      drawGrooveLine(0, cy, w, cy, 8);
    }
  } else if (compound === 'SEMI-SLICK') {
    for (const cy of [76, 180]) {
      drawGrooveLine(0, cy, w, cy, 11);
    }
    drawGrooveLine(0, 128, w, 128, 5, true);
    for (let x = 0; x < w; x += 64) {
      drawGrooveLine(x + 6, 4, x + 34, 74, 8);
      drawGrooveLine(x + 38, 252, x + 66, 182, 8);
    }
  } else if (compound === 'SPORT') {
    for (const cy of [84, 114, 142, 172]) {
      drawGrooveLine(0, cy, w, cy, 8);
    }
    for (let x = 0; x < w; x += 44) {
      drawGrooveLine(x, 82, x + 30, 8, 6);
      drawGrooveLine(x + 14, 174, x + 44, 248, 6);
      drawGrooveLine(x + 8, 86, x + 22, 112, 4, true);
      drawGrooveLine(x + 24, 144, x + 38, 170, 4, true);
    }
  } else {
    for (const cy of [72, 108, 148, 184]) {
      drawGrooveLine(0, cy, w, cy, 7);
    }
    for (let x = 0; x < w; x += 36) {
      drawGrooveLine(x, 68, x + 20, 10, 5);
      drawGrooveLine(x + 18, 188, x + 38, 246, 5);
      drawGrooveLine(x + 6, 74, x + 16, 106, 3.5, true);
      drawGrooveLine(x + 22, 150, x + 32, 182, 3.5, true);
      drawGrooveLine(x + 10, 112, x + 24, 144, 3, true);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.repeat.set(6, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.repeat.set(6, 1);
  bumpMap.anisotropy = 4;

  const pair = { map, bumpMap };
  compoundTireTexCache.set(compound, pair);
  return pair;
}

function getSharedTireGeometry(): THREE.LatheGeometry {
  if (sharedTireLatheGeo) return sharedTireLatheGeo;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.50, -0.14),
    new THREE.Vector2(0.74, -0.30),
    new THREE.Vector2(0.88, -0.43),
    new THREE.Vector2(0.955, -0.425),
    new THREE.Vector2(0.992, -0.35),
    new THREE.Vector2(1.00, -0.26),
    new THREE.Vector2(1.00, 0.26),
    new THREE.Vector2(0.992, 0.35),
    new THREE.Vector2(0.955, 0.425),
    new THREE.Vector2(0.88, 0.43),
    new THREE.Vector2(0.74, 0.30),
    new THREE.Vector2(0.50, 0.14),
    new THREE.Vector2(0.50, -0.14),
  ];
  const geo = new THREE.LatheGeometry(pts, 44);
  geo.rotateX(Math.PI * 0.5);
  const posAttr = geo.attributes.position;
  const uvAttr = geo.attributes.uv;
  if (posAttr && uvAttr) {
    for (let i = 0; i < posAttr.count; i++) {
      const px = posAttr.getX(i);
      const py = posAttr.getY(i);
      const pz = posAttr.getZ(i);
      const r = Math.hypot(px, py);
      const u = Math.atan2(py, px) / (Math.PI * 2) + 0.5;
      const v = r >= 0.945 ? Math.max(0.02, Math.min(0.98, pz / 0.85 + 0.5)) : 0.01;
      uvAttr.setXY(i, u, v);
    }
    uvAttr.needsUpdate = true;
  }
  geo.computeVertexNormals();
  sharedTireLatheGeo = geo;
  return geo;
}

export interface Custom3DWheelHandle {
  group: THREE.Group;
  applyScale: (wheelSize: number, rimSize: number, widthScale: number) => void;
  applyTint: (hex: string) => void;
  applyTyreCompound: (compound: WheelTyreCompound) => void;
  dispose: () => void;
}

/**
 * Lightweight fallback assembly used briefly only while a donor car GLB wheel is streaming.
 */
export function buildCustom3DWheelGroup(
  spec: WheelSpec,
  baseTireRadius: number,
  baseTireWidth: number,
  initialCompound: WheelTyreCompound = 'TOURING',
): Custom3DWheelHandle {
  const group = new THREE.Group();
  group.name = `CustomWheel3D_${spec.id}`;

  const geosToDispose: THREE.BufferGeometry[] = [];
  const matsToDispose: THREE.Material[] = [];

  const tireMaps = getCompoundTireTextures(initialCompound);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x181a1f,
    roughness: 0.80,
    metalness: 0.04,
    map: tireMaps?.map ?? null,
    bumpMap: tireMaps?.bumpMap ?? null,
    bumpScale: 0.016,
  });
  matsToDispose.push(tireMat);

  const tireMesh = new THREE.Mesh(getSharedTireGeometry(), tireMat);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  group.add(tireMesh);

  const rimGroup = new THREE.Group();
  group.add(rimGroup);

  const baseRimColor = new THREE.Color(spec.rimHex);
  const rimMat = new THREE.MeshStandardMaterial({
    color: baseRimColor.clone(),
    metalness: spec.metalness,
    roughness: spec.roughness,
  });
  const backDiscMat = new THREE.MeshStandardMaterial({
    color: 0x050608,
    metalness: 0,
    roughness: 0.95,
  });
  matsToDispose.push(rimMat, backDiscMat);

  const backDiscGeo = new THREE.CircleGeometry(0.92, 24);
  geosToDispose.push(backDiscGeo);
  const backDisc = new THREE.Mesh(backDiscGeo, backDiscMat);
  backDisc.position.z = 0.25;
  rimGroup.add(backDisc);

  const spokeGeo = new THREE.BoxGeometry(0.09, 0.74, 0.075);
  geosToDispose.push(spokeGeo);
  const n = Math.max(5, spec.spokeCount);
  for (let i = 0; i < n; i++) {
    const holder = new THREE.Group();
    holder.rotation.z = (i / n) * Math.PI * 2;
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.position.set(0, 0.50, 0.34);
    holder.add(spoke);
    rimGroup.add(holder);
  }

  const applyScale = (wheelSize: number, rimSize: number, widthScale: number) => {
    const clampedWheel = Math.max(0.74, Math.min(1.30, wheelSize || 1));
    const clampedWidth = Math.max(0.70, Math.min(1.50, widthScale || 1));
    const effRadius = baseTireRadius * clampedWheel;
    const effWidth = baseTireWidth * clampedWidth;
    tireMesh.scale.set(effRadius, effRadius, effWidth);
    const effRimRatio = Math.max(0.52, Math.min(0.86, spec.defaultRimRatio * (rimSize || 1)));
    const rimRad = effRadius * effRimRatio;
    rimGroup.scale.set(rimRad, rimRad, effWidth * 0.98);
  };

  const applyTint = (hex: string) => {
    if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
      rimMat.color.set(hex);
    } else {
      rimMat.color.copy(baseRimColor);
    }
  };

  const applyTyreCompound = (compound: WheelTyreCompound) => {
    const nextMaps = getCompoundTireTextures(compound);
    tireMat.color.setHex(
      compound === 'OFFROAD' ? 0x1e2228 : compound === 'SEMI-SLICK' ? 0x121419 : 0x181a1f,
    );
    tireMat.roughness = compound === 'SEMI-SLICK' ? 0.58 : compound === 'OFFROAD' ? 0.90 : 0.80;
    tireMat.map = nextMaps?.map ?? null;
    tireMat.bumpMap = nextMaps?.bumpMap ?? null;
    tireMat.bumpScale = compound === 'OFFROAD' ? 0.042 : compound === 'SEMI-SLICK' ? 0.008 : 0.016;
    tireMat.needsUpdate = true;
  };

  applyScale(1, 1, 1);

  return {
    group,
    applyScale,
    applyTint,
    applyTyreCompound,
    dispose: () => {
      for (const g of geosToDispose) g.dispose();
      for (const m of matsToDispose) m.dispose();
    },
  };
}

export interface TireSidewallTextOptions {
  text: string;
  fontFamily?: 'Arial' | 'Impact' | 'Oswald' | 'Racing' | 'Monospace';
  bold?: boolean;
  italic?: boolean;
  colorHex?: string;
  sizeScale?: number;
}

let sharedSidewallRingGeo: THREE.BufferGeometry | null = null;

export function getSharedTireSidewallTextGeometry(): THREE.BufferGeometry {
  if (sharedSidewallRingGeo) return sharedSidewallRingGeo;
  const innerR = 0.69;
  const outerR = 0.945;
  const geo = new THREE.RingGeometry(innerR, outerR, 64, 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r = Math.hypot(x, y);
    const t = Math.max(0, Math.min(1, (r - innerR) / (outerR - innerR)));
    const zCurve = Math.sin(t * Math.PI * 0.85) * 0.032 + 0.014;
    pos.setZ(i, zCurve);
    uv.setXY(i, 0.5 + (x / outerR) * 0.495, 0.5 + (y / outerR) * 0.495);
  }
  pos.needsUpdate = true;
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  sharedSidewallRingGeo = geo;
  return geo;
}

function resolveSidewallFontCss(family?: TireSidewallTextOptions['fontFamily']): string {
  switch (family) {
    case 'Impact':
      return 'Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif';
    case 'Oswald':
      return '"Oswald", "Arial Narrow", sans-serif';
    case 'Racing':
      return '"Russo One", "Impact", "Arial Black", sans-serif';
    case 'Monospace':
      return '"Courier New", Consolas, monospace';
    case 'Arial':
    default:
      return 'Arial, Helvetica, sans-serif';
  }
}

export function renderTireSidewallTextCanvas(
  canvas: HTMLCanvasElement,
  opts: TireSidewallTextOptions,
): void {
  const size = 512;
  if (canvas.width !== size) canvas.width = size;
  if (canvas.height !== size) canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, size, size);
  const raw = (opts.text || '').trim().toUpperCase();
  if (!raw) return;

  const cx = size * 0.5;
  const cy = size * 0.5;
  const scale = Math.max(0.65, Math.min(1.35, opts.sizeScale ?? 1));
  const textRadius = size * 0.415;
  const basePx = raw.length <= 6 ? 34 : raw.length <= 10 ? 29 : raw.length <= 14 ? 25 : 21;
  const fontPx = Math.round(basePx * scale);
  const weight = opts.bold === false ? '600' : '900';
  const italic = opts.italic ? 'italic ' : '';
  const fontCss = resolveSidewallFontCss(opts.fontFamily);
  const fillCol =
    opts.colorHex && /^#[0-9a-fA-F]{6}$/.test(opts.colorHex) ? opts.colorHex : '#FFFFFF';

  ctx.save();
  ctx.font = `${italic}${weight} ${fontPx}px ${fontCss}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const drawArcText = (centerAngleRad: number, flipForBottom: boolean) => {
    const chars = Array.from(raw);
    const track = Math.max(2, fontPx * 0.14);
    const widths = chars.map((ch) => Math.max(fontPx * 0.36, ctx.measureText(ch).width + track));
    const totalArcLen = widths.reduce((a, b) => a + b, 0);
    const maxArcLen = textRadius * Math.PI * 0.86;
    const compress = totalArcLen > maxArcLen ? maxArcLen / totalArcLen : 1;
    const effectiveTotal = totalArcLen * compress;
    const totalAngle = effectiveTotal / textRadius;

    let cursor = centerAngleRad - totalAngle * 0.5;
    for (let i = 0; i < chars.length; i++) {
      const charIdx = flipForBottom ? chars.length - 1 - i : i;
      const ch = chars[charIdx];
      const w = widths[charIdx] * compress;
      const dAngle = w / textRadius;
      const a = cursor + dAngle * 0.5;
      cursor += dAngle;

      const x = cx + Math.cos(a) * textRadius;
      const y = cy + Math.sin(a) * textRadius;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(flipForBottom ? a - Math.PI * 0.5 : a + Math.PI * 0.5);
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.lineWidth = Math.max(2, fontPx * 0.11);
      ctx.lineJoin = 'round';
      ctx.strokeText(ch, 0, 0);
      ctx.fillStyle = fillCol;
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    }
  };

  drawArcText(-Math.PI * 0.5, false);
  drawArcText(Math.PI * 0.5, true);
  ctx.restore();
}
