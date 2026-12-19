import * as THREE from 'three';

export type WheelSpokeStyle =
  | 'stock'
  | 'steelie_holes'
  | 'multi_spoke'
  | 'split_5'
  | 'deep_dish_5'
  | 'mesh_y'
  | 'te37_6'
  | 'beadlock'
  | 'aero_disc'
  | 'turbine'
  | 'tri_spoke'
  | 'star_5';

export type WheelTireTread = 'street' | 'semi_slick' | 'offroad';

export interface WheelSpec {
  id: string;
  index: number;
  name: string;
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
  glbUrl?: string;
  priceNaira: 0;
}

const RIM_FINISHES: Array<{
  label: string;
  rimHex: string;
  lipHex: string;
  metalness: number;
  roughness: number;
}> = [
  { label: 'Hyper Silver', rimHex: '#d9dee6', lipHex: '#eef2f6', metalness: 0.88, roughness: 0.18 },
  { label: 'Championship Gold', rimHex: '#d4a024', lipHex: '#e5e7eb', metalness: 0.85, roughness: 0.22 },
  { label: 'Gloss Black', rimHex: '#181b20', lipHex: '#2c313a', metalness: 0.65, roughness: 0.20 },
  { label: 'Machined Chrome', rimHex: '#f1f5f9', lipHex: '#ffffff', metalness: 0.96, roughness: 0.08 },
  { label: 'Volk Bronze', rimHex: '#8d6a43', lipHex: '#9c7850', metalness: 0.80, roughness: 0.26 },
  { label: 'Anthracite Gunmetal', rimHex: '#4b525e', lipHex: '#cbd5e1', metalness: 0.82, roughness: 0.24 },
  { label: 'Rally White', rimHex: '#f4f6f9', lipHex: '#f8fafc', metalness: 0.28, roughness: 0.24 },
  { label: 'Copper Bronze', rimHex: '#b36b3c', lipHex: '#1f2937', metalness: 0.84, roughness: 0.22 },
  { label: 'Stealth Matte Black', rimHex: '#1b1d21', lipHex: '#d4d8df', metalness: 0.35, roughness: 0.56 },
  { label: 'Brushed Titanium', rimHex: '#9aa3b0', lipHex: '#e2e8f0', metalness: 0.90, roughness: 0.16 },
];

const ARCHETYPES: Array<{
  baseName: string;
  brand: string;
  spokeStyle: WheelSpokeStyle;
  spokeCount: number;
  dishDepth: number;
  defaultRimRatio: number;
  centerLock?: boolean;
  tread: WheelTireTread;
}> = [
  { baseName: 'Track Steelie Dish', brand: 'CPM Steel', spokeStyle: 'steelie_holes', spokeCount: 10, dishDepth: 0.85, defaultRimRatio: 0.72, tread: 'street' },
  { baseName: 'Apex 10-Spoke', brand: 'OZ Forge', spokeStyle: 'multi_spoke', spokeCount: 10, dishDepth: 0.25, defaultRimRatio: 0.75, tread: 'street' },
  { baseName: 'Meister Deep 5', brand: 'Work', spokeStyle: 'deep_dish_5', spokeCount: 5, dishDepth: 0.92, defaultRimRatio: 0.73, tread: 'semi_slick' },
  { baseName: 'LM Classic Mesh', brand: 'BBS', spokeStyle: 'mesh_y', spokeCount: 10, dishDepth: 0.72, defaultRimRatio: 0.74, tread: 'street' },
  { baseName: 'TE37 Forged 6', brand: 'Volk', spokeStyle: 'te37_6', spokeCount: 6, dishDepth: 0.45, defaultRimRatio: 0.74, tread: 'semi_slick' },
  { baseName: 'Split-5 Forged', brand: 'HRE', spokeStyle: 'split_5', spokeCount: 5, dishDepth: 0.30, defaultRimRatio: 0.76, tread: 'street' },
  { baseName: 'Trail Beadlock', brand: 'Method', spokeStyle: 'beadlock', spokeCount: 8, dishDepth: 0.62, defaultRimRatio: 0.65, tread: 'offroad' },
  { baseName: 'Rally Multi-12', brand: 'Speedline', spokeStyle: 'multi_spoke', spokeCount: 12, dishDepth: 0.22, defaultRimRatio: 0.72, tread: 'street' },
  { baseName: 'Y-Spoke GT3', brand: 'BBS FI-R', spokeStyle: 'mesh_y', spokeCount: 7, dishDepth: 0.35, defaultRimRatio: 0.76, centerLock: true, tread: 'semi_slick' },
  { baseName: 'Aero Turbofan', brand: 'Rotiform', spokeStyle: 'aero_disc', spokeCount: 16, dishDepth: 0.48, defaultRimRatio: 0.74, centerLock: true, tread: 'semi_slick' },
  { baseName: 'Star Monoblock', brand: 'Enkei', spokeStyle: 'star_5', spokeCount: 5, dishDepth: 0.38, defaultRimRatio: 0.73, tread: 'street' },
  { baseName: 'Directional Blade', brand: 'Vossen', spokeStyle: 'turbine', spokeCount: 10, dishDepth: 0.34, defaultRimRatio: 0.75, tread: 'street' },
  { baseName: 'Super Advan Tri-3', brand: 'Yokohama', spokeStyle: 'tri_spoke', spokeCount: 3, dishDepth: 0.52, defaultRimRatio: 0.72, tread: 'semi_slick' },
  { baseName: 'Heavy Duty 8-Lug', brand: 'Fuel', spokeStyle: 'beadlock', spokeCount: 8, dishDepth: 0.76, defaultRimRatio: 0.67, tread: 'offroad' },
  { baseName: 'Concave Split-7', brand: 'Apex', spokeStyle: 'split_5', spokeCount: 7, dishDepth: 0.42, defaultRimRatio: 0.75, tread: 'semi_slick' },
];

export const WHEEL_CATALOG: readonly WheelSpec[] = (() => {
  const list: WheelSpec[] = [
    {
      id: 'stock',
      index: 0,
      name: 'Factory M2 CS (827M)',
      brand: 'BMW M',
      spokeStyle: 'stock',
      spokeCount: 10,
      rimHex: '#d4a024',
      lipHex: '#d4a024',
      metalness: 0.85,
      roughness: 0.22,
      dishDepth: 0.24,
      defaultRimRatio: 0.72,
      tread: 'semi_slick',
      priceNaira: 0,
    },
  ];

  // Build 59 distinct real 3D custom wheel options (total 60 items matching user requirement)
  let count = 1;
  for (let pass = 0; pass < 4 && count < 60; pass++) {
    for (let a = 0; a < ARCHETYPES.length && count < 60; a++) {
      const arch = ARCHETYPES[a];
      // Ensure wheel #1 is the iconic deep-dish Track Steelie from IMG_6308, #2 Gloss Black Multi-Spoke, etc.
      const finishIdx = (a * 3 + pass * 4) % RIM_FINISHES.length;
      const fin = pass === 0 && a === 0 ? RIM_FINISHES[0] : RIM_FINISHES[finishIdx];
      list.push({
        id: `wheel_${String(count).padStart(2, '0')}`,
        index: count,
        name: `${arch.baseName} · ${fin.label}`,
        brand: arch.brand,
        spokeStyle: arch.spokeStyle,
        spokeCount: arch.spokeCount,
        rimHex: fin.rimHex,
        lipHex: fin.lipHex,
        metalness: fin.metalness,
        roughness: fin.roughness,
        dishDepth: arch.dishDepth,
        defaultRimRatio: arch.defaultRimRatio,
        centerLock: arch.centerLock,
        tread: arch.tread,
        priceNaira: 0,
      });
      count += 1;
    }
  }
  return list;
})();

export function getWheelSpecById(id: string | undefined | null): WheelSpec {
  if (!id) return WHEEL_CATALOG[0];
  return WHEEL_CATALOG.find((w) => w.id === id) ?? WHEEL_CATALOG[0];
}

// Cached preview thumbnails for all 60 wheels (generated lazily & cached as DataURLs)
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
  const rimOuter = spec.spokeStyle === 'beadlock' ? 29 : 33;

  // Rubber tire ring
  ctx.beginPath();
  ctx.arc(cx, cy, tireOuter, 0, Math.PI * 2);
  ctx.fillStyle = '#111419';
  ctx.fill();

  // Tire tread notches on outer ring
  ctx.strokeStyle = spec.tread === 'offroad' ? '#2c323b' : '#1e232b';
  ctx.lineWidth = spec.tread === 'offroad' ? 3 : 1.6;
  const lugs = spec.tread === 'offroad' ? 18 : 28;
  for (let i = 0; i < lugs; i++) {
    const a = (i / lugs) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (tireOuter - 4), cy + Math.sin(a) * (tireOuter - 4));
    ctx.lineTo(cx + Math.cos(a) * tireOuter, cy + Math.sin(a) * tireOuter);
    ctx.stroke();
  }

  // Inner dark brake shadow
  ctx.beginPath();
  ctx.arc(cx, cy, rimOuter - 2, 0, Math.PI * 2);
  ctx.fillStyle = '#090b0f';
  ctx.fill();

  // Rim outer lip
  ctx.beginPath();
  ctx.arc(cx, cy, rimOuter, 0, Math.PI * 2);
  ctx.arc(cx, cy, rimOuter - 4.2, 0, Math.PI * 2, true);
  ctx.fillStyle = spec.lipHex;
  ctx.fill();

  // Spokes / disc preview matching spokeStyle
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = spec.rimHex;
  ctx.strokeStyle = spec.rimHex;

  if (spec.spokeStyle === 'steelie_holes' || spec.spokeStyle === 'aero_disc') {
    ctx.beginPath();
    ctx.arc(0, 0, rimOuter - 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    const holeCount = spec.spokeCount;
    const hr = spec.spokeStyle === 'aero_disc' ? 2.4 : 4.2;
    for (let i = 0; i < holeCount; i++) {
      const a = (i / holeCount) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * (rimOuter * 0.62), Math.sin(a) * (rimOuter * 0.62), hr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  } else {
    const n = spec.spokeCount;
    for (let i = 0; i < n; i++) {
      ctx.save();
      ctx.rotate((i / n) * Math.PI * 2);
      if (spec.spokeStyle === 'mesh_y' || spec.spokeStyle === 'split_5') {
        ctx.lineWidth = spec.spokeStyle === 'mesh_y' ? 2.4 : 3.2;
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(-4.5, -rimOuter + 4);
        ctx.moveTo(0, -6);
        ctx.lineTo(4.5, -rimOuter + 4);
        ctx.stroke();
      } else if (spec.spokeStyle === 'tri_spoke') {
        ctx.fillRect(-5.5, -rimOuter + 4, 11, rimOuter - 10);
      } else if (spec.spokeStyle === 'turbine') {
        ctx.beginPath();
        ctx.moveTo(-2, -7);
        ctx.lineTo(4.5, -rimOuter + 4);
        ctx.lineTo(8, -rimOuter + 4);
        ctx.lineTo(1.5, -7);
        ctx.closePath();
        ctx.fill();
      } else {
        const sw = spec.spokeCount <= 6 ? 5.2 : 3.0;
        ctx.fillRect(-sw * 0.5, -rimOuter + 4, sw, rimOuter - 10);
      }
      ctx.restore();
    }
  }

  // Center hub & lugs
  ctx.beginPath();
  ctx.arc(0, 0, 8.2, 0, Math.PI * 2);
  ctx.fillStyle = spec.rimHex;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = spec.centerLock ? '#ef4444' : '#0f172a';
  ctx.fill();

  if (!spec.centerLock) {
    ctx.fillStyle = '#e2e8f0';
    for (let b = 0; b < 5; b++) {
      const a = (b / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 5.6, Math.sin(a) * 5.6, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (spec.spokeStyle === 'beadlock') {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, rimOuter - 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  const url = canvas.toDataURL('image/png');
  wheelThumbCache.set(spec.id, url);
  return url;
}

// ============================================================================
// REAL 3D WHEEL / RIM / TIRE GEOMETRY BUILDER
// ============================================================================

export type WheelTyreCompound = 'OFFROAD' | 'TOURING' | 'SPORT' | 'SEMI-SLICK';

const compoundTireTexCache = new Map<
  WheelTyreCompound,
  { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }
>();
let sharedTireLatheGeo: THREE.LatheGeometry | null = null;
let sharedOffroadLugGeo: THREE.BufferGeometry | null = null;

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

  // Solid deep rubber base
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

  // Micro rubber grain across tread surface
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
    // Bold staggered A/T + M/T mud blocks & alternating shoulder notches matching OFFROAD reference
    // Carve deep interlocking void channels between raised sculpted lugs
    cCtx.fillStyle = grooveDark;
    bCtx.fillStyle = grooveBump;
    const stepX = 64;
    for (let x = 0; x < w; x += stepX) {
      // Shoulder voids (alternating wide/narrow lugs on both edges)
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
      // Interlocking zig-zag center terrain channels
      drawGrooveLine(x + 14, 62, x + 46, 128, 12);
      drawGrooveLine(x + 46, 128, x + 16, 194, 12);
      drawGrooveLine(x + 36, 46, x + 64, 72, 10);
      drawGrooveLine(x + 4, 184, x + 32, 210, 10);
      // Center block sipes
      drawGrooveLine(x + 24, 96, x + 42, 96, 3, true);
      drawGrooveLine(x + 54, 160, x + 72, 160, 3, true);
    }
    // Thin jagged circumferential divider channels
    for (const cy of [64, 192]) {
      drawGrooveLine(0, cy, w, cy, 8);
    }
  } else if (compound === 'SEMI-SLICK') {
    // Sleek R-compound track slick: smooth contact crown + 2 deep twin main grooves + curved aero shoulder cuts
    for (const cy of [88, 168]) {
      cCtx.fillStyle = grooveDark;
      bCtx.fillStyle = grooveBump;
      cCtx.fillRect(0, cy - 4, w, 8);
      bCtx.fillRect(0, cy - 4, w, 8);
    }
    // Subtle center spine channel + curved track evacuation slits
    cCtx.fillStyle = midGroove;
    bCtx.fillStyle = midBump;
    cCtx.fillRect(0, 126, w, 4);
    bCtx.fillRect(0, 126, w, 4);

    const pitch = 64;
    for (let x = 0; x < w; x += pitch) {
      drawGrooveLine(x + 6, 18, x + 34, 82, 5.5);
      drawGrooveLine(x + 38, 238, x + 66, 174, 5.5);
      drawGrooveLine(x + 22, 94, x + 38, 118, 3.2, true);
      drawGrooveLine(x + 54, 162, x + 70, 138, 3.2, true);
    }
  } else if (compound === 'SPORT') {
    // Symmetric directional V-chevron performance grooves + center rib matching SPORT reference
    for (const cy of [94, 162]) {
      cCtx.fillStyle = grooveDark;
      bCtx.fillStyle = grooveBump;
      cCtx.fillRect(0, cy - 3.5, w, 7);
      bCtx.fillRect(0, cy - 3.5, w, 7);
    }
    cCtx.fillStyle = grooveDark;
    bCtx.fillStyle = grooveBump;
    cCtx.fillRect(0, 125.5, w, 5);
    bCtx.fillRect(0, 125.5, w, 5);

    const pitch = 42.666;
    for (let i = 0; i < 12; i++) {
      const x = i * pitch;
      // Swept directional V grooves from center out to shoulders
      drawGrooveLine(x + 24, 118, x + 6, 20, 6.2);
      drawGrooveLine(x + 24, 138, x + 6, 236, 6.2);
      // Secondary intermediate sipes between main chevrons
      drawGrooveLine(x + 42, 86, x + 30, 28, 3.2, true);
      drawGrooveLine(x + 42, 170, x + 30, 228, 3.2, true);
    }
  } else {
    // TOURING multi-rib street channels + fine rain sipes matching TOURING reference
    for (const cy of [76, 108, 148, 180]) {
      cCtx.fillStyle = grooveDark;
      bCtx.fillStyle = grooveBump;
      cCtx.fillRect(0, cy - 3.5, w, 7);
      bCtx.fillRect(0, cy - 3.5, w, 7);
    }
    const pitch = 32;
    for (let i = 0; i < 16; i++) {
      const x = i * pitch;
      drawGrooveLine(x + 4, 22, x + 14, 72, 4.2);
      drawGrooveLine(x + 4, 234, x + 14, 184, 4.2);
      drawGrooveLine(x + 18, 82, x + 26, 104, 2.8, true);
      drawGrooveLine(x + 18, 174, x + 26, 152, 2.8, true);
      drawGrooveLine(x + 8, 114, x + 18, 142, 2.6, true);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.repeat.set(compound === 'OFFROAD' ? 5 : 6, 1);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.generateMipmaps = false;
  bumpMap.minFilter = THREE.LinearFilter;
  bumpMap.magFilter = THREE.LinearFilter;
  bumpMap.repeat.set(compound === 'OFFROAD' ? 5 : 6, 1);

  const pair = { map, bumpMap };
  compoundTireTexCache.set(compound, pair);
  return pair;
}

/**
 * Compact beveled mud-terrain lug ring around unit radius (r = 0.992, spin axis +Z)
 * reserved strictly for aftermarket custom beadlock/offroad wheel builds.
 */
export function getSharedOffroadLugGeometry(): THREE.BufferGeometry {
  if (sharedOffroadLugGeo) return sharedOffroadLugGeo;

  const teethCount = 24;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const pushBox = (
    cx: number,
    cy: number,
    cz: number,
    ang: number,
    radH: number,
    tangW: number,
    axialLen: number,
  ) => {
    const hw = tangW * 0.5;
    const hh = radH * 0.5;
    const hd = axialLen * 0.5;

    const unitVerts = [
      [-hw, -hh, -hd],
      [hw, -hh, -hd],
      [hw * 0.78, hh, -hd * 0.85],
      [-hw * 0.78, hh, -hd * 0.85],
      [-hw, -hh, hd],
      [hw, -hh, hd],
      [hw * 0.78, hh, hd * 0.85],
      [-hw * 0.78, hh, hd * 0.85],
    ];

    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    const worldVerts = unitVerts.map(([lx, ly, lz]) => [
      cx + lx * cosA - ly * sinA,
      cy + lx * sinA + ly * cosA,
      cz + lz,
    ]);

    const faces: Array<{ idx: [number, number, number, number]; n: [number, number, number] }> = [
      { idx: [0, 3, 2, 1], n: [0, 0, -1] },
      { idx: [4, 5, 6, 7], n: [0, 0, 1] },
      { idx: [0, 1, 5, 4], n: [sinA, -cosA, 0] },
      { idx: [3, 7, 6, 2], n: [-sinA, cosA, 0] },
      { idx: [1, 2, 6, 5], n: [cosA, sinA, 0] },
      { idx: [0, 4, 7, 3], n: [-cosA, -sinA, 0] },
    ];

    for (const f of faces) {
      const baseV = positions.length / 3;
      for (const vi of f.idx) {
        const v = worldVerts[vi];
        positions.push(v[0], v[1], v[2]);
        normals.push(f.n[0], f.n[1], f.n[2]);
      }
      indices.push(baseV, baseV + 1, baseV + 2, baseV, baseV + 2, baseV + 3);
    }
  };

  for (let i = 0; i < teethCount; i++) {
    const ang = (i / teethCount) * Math.PI * 2;
    const alt = i % 2 === 0 ? 1 : -1;
    const rCenter = 0.996;
    const cx = Math.cos(ang) * rCenter;
    const cy = Math.sin(ang) * rCenter;
    pushBox(cx, cy, alt * 0.25, ang - Math.PI * 0.5, 0.036, 0.13, 0.30);
    pushBox(cx, cy, -alt * 0.06, ang - Math.PI * 0.5, 0.032, 0.11, 0.22);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  sharedOffroadLugGeo = geo;
  return geo;
}

function getSharedTireGeometry(): THREE.LatheGeometry {
  if (sharedTireLatheGeo) return sharedTireLatheGeo;
  // Lathe revolved around Y axis; outer radius = 1.0, width = 0.86 (rounded shoulder profile)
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
  // Rotate so spin axis is +Z (outward) and radial plane is XY
  geo.rotateX(Math.PI * 0.5);
  // Remap UVs so V=[0..1] covers only the tread crown & shoulder bevel while sidewalls stay solid clean rubber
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
 * Builds a complete, precision 3D wheel + tire assembly for any of the 60 WheelSpec options.
 * Oriented with spin axis along +Z (outward face at +Z) and scaled to exact tireRadius & tireWidth.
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

  // 1. Rubber Tire Mesh + Sculpted 3D Offroad Lug Ring
  const resolveCompound = (c: WheelTyreCompound): WheelTyreCompound =>
    spec.tread === 'offroad' ? 'OFFROAD' : c;
  const effInitCompound = resolveCompound(initialCompound);
  const tireMaps = getCompoundTireTextures(effInitCompound);
  const tireMat = new THREE.MeshStandardMaterial({
    color: effInitCompound === 'OFFROAD' ? 0x1e2228 : 0x181a1f,
    roughness: effInitCompound === 'SEMI-SLICK' ? 0.58 : effInitCompound === 'OFFROAD' ? 0.90 : 0.80,
    metalness: 0.04,
    map: tireMaps?.map ?? null,
    bumpMap: tireMaps?.bumpMap ?? null,
    bumpScale: effInitCompound === 'OFFROAD' ? 0.042 : effInitCompound === 'SEMI-SLICK' ? 0.008 : 0.016,
  });
  matsToDispose.push(tireMat);

  const tireMesh = new THREE.Mesh(getSharedTireGeometry(), tireMat);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  group.add(tireMesh);

  const lugMat = new THREE.MeshStandardMaterial({
    color: 0x171a20,
    roughness: 0.92,
    metalness: 0.03,
  });
  matsToDispose.push(lugMat);
  const offroadLugMesh = new THREE.Mesh(getSharedOffroadLugGeometry(), lugMat);
  offroadLugMesh.visible = effInitCompound === 'OFFROAD';
  group.add(offroadLugMesh);

  // 2. Rim Group (scales independently with RIM SIZE!)
  const rimGroup = new THREE.Group();
  group.add(rimGroup);

  const baseRimColor = new THREE.Color(spec.rimHex);
  const baseLipColor = new THREE.Color(spec.lipHex);

  const rimMat = new THREE.MeshStandardMaterial({
    color: baseRimColor.clone(),
    metalness: spec.metalness,
    roughness: spec.roughness,
  });
  const lipMat = new THREE.MeshStandardMaterial({
    color: baseLipColor.clone(),
    metalness: Math.min(0.98, spec.metalness + 0.08),
    roughness: Math.max(0.08, spec.roughness - 0.04),
  });
  const innerBarrelMat = new THREE.MeshStandardMaterial({
    color: 0x050608,
    metalness: 0.0,
    roughness: 0.95,
  });
  const hardwareMat = new THREE.MeshStandardMaterial({
    color: spec.centerLock ? 0xdc2626 : 0xe2e8f0,
    metalness: 0.92,
    roughness: 0.14,
  });
  matsToDispose.push(rimMat, lipMat, innerBarrelMat, hardwareMat);

  // Outer Stepped Lip & Inner Barrel (normalized rim radius = 1.0, outer lip sits proud at z = +0.49)
  const faceZ = 0.46 - spec.dishDepth * 0.15;
  const barrelPts: THREE.Vector2[] = [
    new THREE.Vector2(0.88, -0.43),
    new THREE.Vector2(1.01, -0.43),
    new THREE.Vector2(1.01, 0.49),
    new THREE.Vector2(0.94, 0.49),
    new THREE.Vector2(0.91, faceZ),
    new THREE.Vector2(0.88, faceZ),
    new THREE.Vector2(0.88, -0.43),
  ];
  const barrelGeo = new THREE.LatheGeometry(barrelPts, 36);
  barrelGeo.rotateX(Math.PI * 0.5);
  barrelGeo.computeVertexNormals();
  geosToDispose.push(barrelGeo);

  const barrelMesh = new THREE.Mesh(barrelGeo, lipMat);
  rimGroup.add(barrelMesh);

  // Dark Backing Plate inside barrel (sits behind face/spokes and in front of tire bead so cutouts stay dark)
  const backDiscGeo = new THREE.CircleGeometry(0.89, 28);
  geosToDispose.push(backDiscGeo);
  const backDisc = new THREE.Mesh(backDiscGeo, innerBarrelMat);
  backDisc.position.z = faceZ - 0.075;
  rimGroup.add(backDisc);

  // Beadlock accent ring if offroad
  if (spec.spokeStyle === 'beadlock') {
    const ringGeo = new THREE.TorusGeometry(0.97, 0.035, 8, 28);
    geosToDispose.push(ringGeo);
    const ringMesh = new THREE.Mesh(ringGeo, hardwareMat);
    ringMesh.position.z = 0.48;
    rimGroup.add(ringMesh);
  }

  // 3. Spokes / Face Geometry matching spokeStyle
  const n = Math.max(3, spec.spokeCount);
  if (spec.spokeStyle === 'steelie_holes' || spec.spokeStyle === 'aero_disc') {
    // Deep dish face disc with radial ring of cutouts (extruded ShapeGeometry)
    const discShape = new THREE.Shape();
    discShape.absarc(0, 0, 0.91, 0, Math.PI * 2, false);
    const holeR = spec.spokeStyle === 'aero_disc' ? 0.07 : 0.115;
    const holeRingR = 0.62;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const hole = new THREE.Path();
      hole.absarc(Math.cos(a) * holeRingR, Math.sin(a) * holeRingR, holeR, 0, Math.PI * 2, true);
      discShape.holes.push(hole);
    }
    const discGeo = new THREE.ExtrudeGeometry(discShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
      curveSegments: 16,
    });
    geosToDispose.push(discGeo);
    const discMesh = new THREE.Mesh(discGeo, rimMat);
    discMesh.position.z = faceZ - 0.03;
    rimGroup.add(discMesh);
  } else {
    // 3D Concave Spoke Assembly
    const spokeThickZ = 0.075;
    if (spec.spokeStyle === 'mesh_y' || spec.spokeStyle === 'split_5') {
      const barGeo = new THREE.BoxGeometry(spec.spokeStyle === 'mesh_y' ? 0.068 : 0.095, 0.74, spokeThickZ);
      geosToDispose.push(barGeo);
      for (let i = 0; i < n; i++) {
        const spokeAngle = (i / n) * Math.PI * 2;
        const pairGroup = new THREE.Group();
        pairGroup.rotation.z = spokeAngle;

        for (const sgn of [-1, 1]) {
          const leg = new THREE.Mesh(barGeo, rimMat);
          leg.position.set(sgn * 0.115, 0.50, faceZ + 0.01);
          leg.rotation.z = -sgn * 0.24;
          leg.rotation.x = -0.10; // concave dish angle
          pairGroup.add(leg);
        }
        rimGroup.add(pairGroup);
      }
    } else if (spec.spokeStyle === 'turbine') {
      const bladeGeo = new THREE.BoxGeometry(0.11, 0.74, spokeThickZ);
      geosToDispose.push(bladeGeo);
      for (let i = 0; i < n; i++) {
        const spoke = new THREE.Mesh(bladeGeo, rimMat);
        const a = (i / n) * Math.PI * 2;
        spoke.rotation.z = a + 0.24;
        spoke.position.set(Math.cos(a + Math.PI * 0.5) * 0.52, Math.sin(a + Math.PI * 0.5) * 0.52, faceZ);
        rimGroup.add(spoke);
      }
    } else {
      const spokeWidth =
        spec.spokeStyle === 'tri_spoke'
          ? 0.24
          : spec.spokeStyle === 'deep_dish_5' || spec.spokeStyle === 'star_5'
            ? 0.165
            : spec.spokeStyle === 'te37_6'
              ? 0.145
              : 0.088;
      const spokeGeo = new THREE.BoxGeometry(spokeWidth, 0.74, spokeThickZ);
      geosToDispose.push(spokeGeo);
      for (let i = 0; i < n; i++) {
        const holder = new THREE.Group();
        holder.rotation.z = (i / n) * Math.PI * 2;
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        spoke.position.set(0, 0.52, faceZ + 0.01);
        spoke.rotation.x = -spec.dishDepth * 0.16;
        holder.add(spoke);
        rimGroup.add(holder);
      }
    }
  }

  // 4. Center Forged Hub + Lug Nuts / Center Lock
  const hubGeo = new THREE.CylinderGeometry(0.22, 0.25, 0.12, 20);
  hubGeo.rotateX(Math.PI * 0.5);
  geosToDispose.push(hubGeo);
  const hubMesh = new THREE.Mesh(hubGeo, rimMat);
  hubMesh.position.z = faceZ + 0.02;
  rimGroup.add(hubMesh);

  if (spec.centerLock) {
    const nutGeo = new THREE.CylinderGeometry(0.095, 0.11, 0.09, 8);
    nutGeo.rotateX(Math.PI * 0.5);
    geosToDispose.push(nutGeo);
    const nutMesh = new THREE.Mesh(nutGeo, hardwareMat);
    nutMesh.position.z = faceZ + 0.07;
    rimGroup.add(nutMesh);
  } else {
    const lugGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.06, 8);
    lugGeo.rotateX(Math.PI * 0.5);
    geosToDispose.push(lugGeo);
    for (let b = 0; b < 5; b++) {
      const a = (b / 5) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, hardwareMat);
      lug.position.set(Math.cos(a) * 0.14, Math.sin(a) * 0.14, faceZ + 0.065);
      rimGroup.add(lug);
    }
  }

  const applyScale = (wheelSize: number, rimSize: number, widthScale: number) => {
    const clampedWheel = Math.max(0.74, Math.min(1.30, wheelSize || 1));
    const clampedWidth = Math.max(0.70, Math.min(1.50, widthScale || 1));
    const effRadius = baseTireRadius * clampedWheel;
    const effWidth = baseTireWidth * clampedWidth;

    tireMesh.scale.set(effRadius, effRadius, effWidth);
    offroadLugMesh.scale.set(effRadius * 0.99, effRadius * 0.99, effWidth * 0.95);

    const effRimRatio = Math.max(
      0.52,
      Math.min(0.86, spec.defaultRimRatio * (rimSize || 1)),
    );
    const rimRad = effRadius * effRimRatio;
    rimGroup.scale.set(rimRad, rimRad, effWidth * 0.98);
  };

  const applyTint = (hex: string) => {
    if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
      rimMat.color.set(hex);
      lipMat.color.set(hex).lerp(baseLipColor, 0.28);
    } else {
      rimMat.color.copy(baseRimColor);
      lipMat.color.copy(baseLipColor);
    }
  };

  const applyTyreCompound = (compound: WheelTyreCompound) => {
    const eff = resolveCompound(compound);
    const nextMaps = getCompoundTireTextures(eff);
    tireMat.color.setHex(eff === 'OFFROAD' ? 0x1e2228 : eff === 'SEMI-SLICK' ? 0x121419 : 0x181a1f);
    tireMat.roughness = eff === 'SEMI-SLICK' ? 0.58 : eff === 'OFFROAD' ? 0.90 : 0.80;
    tireMat.map = nextMaps?.map ?? null;
    tireMat.bumpMap = nextMaps?.bumpMap ?? null;
    tireMat.bumpScale = eff === 'OFFROAD' ? 0.042 : eff === 'SEMI-SLICK' ? 0.008 : 0.016;
    tireMat.needsUpdate = true;
    offroadLugMesh.visible = eff === 'OFFROAD';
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

/**
 * Curved annular ring matching the rounded black tire sidewall shoulder profile.
 * Outer radius = 1.0 (normalized), Z rises along the rubber bulge so text hugs the tire
 * cleanly without clipping or floating at any viewing angle.
 */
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
    // Slight convex curve matching tire rubber shoulder profile (relative to unit tire half-width)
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

/**
 * Draws curved racing tire lettering twice around the transparent annular sidewall canvas
 * (top arc + opposing bottom arc) so text looks authentic on the black rubber sidewall.
 */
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
      // Thin dark rubber outline for crisp contrast against matte tire flesh
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.lineWidth = Math.max(2, fontPx * 0.11);
      ctx.lineJoin = 'round';
      ctx.strokeText(ch, 0, 0);
      ctx.fillStyle = fillCol;
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    }
  };

  // Top arc (reads left-to-right at top of tire) + bottom arc (reads right-side-up at bottom)
  drawArcText(-Math.PI * 0.5, false);
  drawArcText(Math.PI * 0.5, true);
  ctx.restore();
}
