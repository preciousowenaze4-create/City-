import enginesRowOneUrl from '../assets/images/engines_row_one_1797504850072.jpg';
import enginesRowTwoUrl from '../assets/images/engines_row_two_1797504850474.jpg';
import enginesRowThreeUrl from '../assets/images/engines_row_three_1797504851172.jpg';
import partsTurbosExhaustUrl from '../assets/images/parts_turbos_exhaust_1797504852353.jpg';
import partsTyresGridUrl from '../assets/images/parts_tyres_grid_1797504853503.jpg';
import partsTuningHardwareUrl from '../assets/images/parts_tuning_hardware_1797504855613.jpg';
import tabExteriorSprayUrl from '../assets/images/tab_exterior_spray_1797668390459.jpg';
import tabGearboxGearsUrl from '../assets/images/tab_gearbox_gears_1797668390846.jpg';
import tabSuspensionCoiloverUrl from '../assets/images/tab_suspension_coilover_1797668392265.jpg';
import tabCogBalanceUrl from '../assets/images/tab_cog_balance_1797668394305.jpg';
import exhaustSingleUrl from '../assets/images/exhaust_single_pipe_1798282163557.jpg';
import exhaustTwinUrl from '../assets/images/exhaust_twin_pipes_1798282164269.jpg';
import exhaustTripleUrl from '../assets/images/exhaust_triple_pipes_1798282162987.jpg';
import exhaustQuadUrl from '../assets/images/exhaust_quad_pipes_1798282165603.jpg';

/**
 * Photorealistic studio sprite-sheet slicer for Engine swaps, Performance parts, and Workshop tabs.
 * Loads the bundled PBR studio renders once, keys out the uniform `#10151c`
 * dark slate studio background using perimeter-seeded BFS + anti-aliased edge feathering,
 * and caches tight-cropped transparent PNG DataURLs in memory.
 */

interface SpriteCellSpec {
  sheetUrl: string;
  cols: number;
  rows: number;
  col: number;
  row: number;
  padFracX?: number;
  padFracY?: number;
  scaleBias?: number;
  keyInteriorBg?: boolean;
  softMistRect?: { x0: number; y0: number; x1: number; y1: number };
  tightAspect?: boolean;
}

const SPRITE_ATLAS_MAP: Record<string, SpriteCellSpec> = {
  // Engines Row 1 (1 row x 3 cols)
  i4_20_turbo: { sheetUrl: enginesRowOneUrl, cols: 3, rows: 1, col: 0, row: 0, padFracX: 0.025, padFracY: 0.04, scaleBias: 0.94 },
  i6_25_twincam: { sheetUrl: enginesRowOneUrl, cols: 3, rows: 1, col: 1, row: 0, padFracX: 0.025, padFracY: 0.04, scaleBias: 0.95 },
  v6_30_twinturbo: { sheetUrl: enginesRowOneUrl, cols: 3, rows: 1, col: 2, row: 0, padFracX: 0.025, padFracY: 0.04, scaleBias: 0.94 },

  // Engines Row 2 (1 row x 3 cols; extra horizontal pad skips faint divider hairlines)
  v6_38_supercharged: { sheetUrl: enginesRowTwoUrl, cols: 3, rows: 1, col: 0, row: 0, padFracX: 0.04, padFracY: 0.04, scaleBias: 0.95 },
  v8_50_hemi: { sheetUrl: enginesRowTwoUrl, cols: 3, rows: 1, col: 1, row: 0, padFracX: 0.04, padFracY: 0.04, scaleBias: 0.96 },
  v8_40_biturbo: { sheetUrl: enginesRowTwoUrl, cols: 3, rows: 1, col: 2, row: 0, padFracX: 0.04, padFracY: 0.04, scaleBias: 0.94 },

  // Engines Row 3 (1 row x 3 cols)
  v10_50_racing: { sheetUrl: enginesRowThreeUrl, cols: 3, rows: 1, col: 0, row: 0, padFracX: 0.025, padFracY: 0.04, scaleBias: 0.94 },
  v10_52_exotic: { sheetUrl: enginesRowThreeUrl, cols: 3, rows: 1, col: 1, row: 0, padFracX: 0.025, padFracY: 0.04, scaleBias: 0.94 },
  v12_60_twinturbo: { sheetUrl: enginesRowThreeUrl, cols: 3, rows: 1, col: 2, row: 0, padFracX: 0.025, padFracY: 0.04, scaleBias: 0.95 },

  // Turbos & Quad Exhaust (2 rows x 2 cols)
  turbo_1: { sheetUrl: partsTurbosExhaustUrl, cols: 2, rows: 2, col: 0, row: 0, padFracX: 0.025, padFracY: 0.025, scaleBias: 0.92 },
  turbo_2: { sheetUrl: partsTurbosExhaustUrl, cols: 2, rows: 2, col: 1, row: 0, padFracX: 0.025, padFracY: 0.025, scaleBias: 0.95 },
  turbo_3: { sheetUrl: partsTurbosExhaustUrl, cols: 2, rows: 2, col: 0, row: 1, padFracX: 0.025, padFracY: 0.025, scaleBias: 0.93 },
  exhaust_1: { sheetUrl: partsTurbosExhaustUrl, cols: 2, rows: 2, col: 1, row: 1, padFracX: 0.025, padFracY: 0.025, scaleBias: 0.94 },

  // Performance Tyres (2 rows x 2 cols)
  tyre_offroad: { sheetUrl: partsTyresGridUrl, cols: 2, rows: 2, col: 0, row: 0, padFracX: 0.025, padFracY: 0.025, scaleBias: 0.90 },
  tyre_touring: { sheetUrl: partsTyresGridUrl, cols: 2, rows: 2, col: 1, row: 0, padFracX: 0.025, padFracY: 0.025, scaleBias: 0.90 },
  tyre_sport: { sheetUrl: partsTyresGridUrl, cols: 2, rows: 2, col: 0, row: 1, padFracX: 0.025, padFracY: 0.025, scaleBias: 0.90 },
  tyre_semislick: { sheetUrl: partsTyresGridUrl, cols: 2, rows: 2, col: 1, row: 1, padFracX: 0.025, padFracY: 0.025, scaleBias: 0.90 },

  // Exhaust hardware matching each car's EXACT real pipe count (1, 2, 3, or 4)
  exhaust_single: { sheetUrl: exhaustSingleUrl, cols: 1, rows: 1, col: 0, row: 0, padFracX: 0.02, padFracY: 0.02, scaleBias: 0.94 },
  exhaust_twin: { sheetUrl: exhaustTwinUrl, cols: 1, rows: 1, col: 0, row: 0, padFracX: 0.02, padFracY: 0.02, scaleBias: 0.95 },
  exhaust_triple: { sheetUrl: exhaustTripleUrl, cols: 1, rows: 1, col: 0, row: 0, padFracX: 0.02, padFracY: 0.02, scaleBias: 0.95 },
  exhaust_quad: { sheetUrl: exhaustQuadUrl, cols: 1, rows: 1, col: 0, row: 0, padFracX: 0.02, padFracY: 0.02, scaleBias: 0.95 },

  // Tuning Hardware (2 rows x 3 cols)
  exhaust_2: { sheetUrl: exhaustTwinUrl, cols: 1, rows: 1, col: 0, row: 0, padFracX: 0.02, padFracY: 0.02, scaleBias: 0.94 },
  exhaust_burble: { sheetUrl: exhaustTwinUrl, cols: 1, rows: 1, col: 0, row: 0, padFracX: 0.02, padFracY: 0.02, scaleBias: 0.94 },
  exhaust_shot: { sheetUrl: exhaustTwinUrl, cols: 1, rows: 1, col: 0, row: 0, padFracX: 0.02, padFracY: 0.02, scaleBias: 0.95 },
  ecu_1: { sheetUrl: partsTuningHardwareUrl, cols: 3, rows: 2, col: 1, row: 0, padFracX: 0.02, padFracY: 0.03, scaleBias: 0.90 },
  brake_1: { sheetUrl: partsTuningHardwareUrl, cols: 3, rows: 2, col: 2, row: 0, padFracX: 0.02, padFracY: 0.03, scaleBias: 0.91 },
  brake_2: { sheetUrl: partsTuningHardwareUrl, cols: 3, rows: 2, col: 0, row: 1, padFracX: 0.02, padFracY: 0.03, scaleBias: 0.91 },
  intercooler_1: { sheetUrl: partsTuningHardwareUrl, cols: 3, rows: 2, col: 1, row: 1, padFracX: 0.02, padFracY: 0.03, scaleBias: 0.94 },
  gearbox_1: { sheetUrl: partsTuningHardwareUrl, cols: 3, rows: 2, col: 2, row: 1, padFracX: 0.02, padFracY: 0.03, scaleBias: 0.94 },

  // Workshop Bottom Navigation Tab Artwork (tight-aspect transparent renders)
  tab_exterior: {
    sheetUrl: tabExteriorSprayUrl,
    cols: 1,
    rows: 1,
    col: 0,
    row: 0,
    padFracX: 0.02,
    padFracY: 0.02,
    scaleBias: 0.98,
    softMistRect: { x0: 0.545, y0: 0.04, x1: 0.96, y1: 0.215 },
    tightAspect: true,
  },
  tab_tuning: {
    sheetUrl: enginesRowOneUrl,
    cols: 3,
    rows: 1,
    col: 2,
    row: 0,
    padFracX: 0.025,
    padFracY: 0.04,
    scaleBias: 0.98,
    tightAspect: true,
  },
  tab_gearbox: {
    sheetUrl: tabGearboxGearsUrl,
    cols: 1,
    rows: 1,
    col: 0,
    row: 0,
    padFracX: 0.02,
    padFracY: 0.02,
    scaleBias: 0.98,
    keyInteriorBg: true,
    tightAspect: true,
  },
  tab_suspension: {
    sheetUrl: tabSuspensionCoiloverUrl,
    cols: 1,
    rows: 1,
    col: 0,
    row: 0,
    padFracX: 0.02,
    padFracY: 0.02,
    scaleBias: 0.98,
    keyInteriorBg: true,
    tightAspect: true,
  },
  tab_cog: {
    sheetUrl: tabCogBalanceUrl,
    cols: 1,
    rows: 1,
    col: 0,
    row: 0,
    padFracX: 0.02,
    padFracY: 0.02,
    scaleBias: 0.98,
    tightAspect: true,
  },
};

const SPRITE_CACHE = new Map<string, string>();
const IMAGE_PROMISES = new Map<string, Promise<HTMLImageElement | null>>();
const LISTENERS = new Set<() => void>();
let preloadPromise: Promise<void> | null = null;

function notifyArtworkListeners(): void {
  for (const listener of LISTENERS) {
    listener();
  }
}

function loadSheetImage(url: string): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  const existing = IMAGE_PROMISES.get(url);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
  IMAGE_PROMISES.set(url, promise);
  return promise;
}

/**
 * Slices a cell from a decoded studio sprite sheet, runs a perimeter-seeded BFS flood fill
 * to strip only the surrounding dark slate `#10151c` background (never erasing dark rubber
 * sidewalls or iron shadows deep inside the object), applies 1px smoothstep edge feathering,
 * and tight-crops onto a clean 320x320 transparent PNG.
 */
function sliceStudioCellToPng(
  img: HTMLImageElement,
  cell: SpriteCellSpec,
): string | null {
  if (typeof document === 'undefined') return null;

  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  if (imgW <= 0 || imgH <= 0) return null;

  const cellW = imgW / cell.cols;
  const cellH = imgH / cell.rows;
  const padX = cellW * (cell.padFracX ?? 0.03);
  const padY = cellH * (cell.padFracY ?? 0.03);

  const sx = Math.max(0, Math.round(cell.col * cellW + padX));
  const sy = Math.max(0, Math.round(cell.row * cellH + padY));
  const sw = Math.max(16, Math.round(cellW - padX * 2));
  const sh = Math.max(16, Math.round(cellH - padY * 2));

  // Work at max 384px resolution per cell for sub-5ms slicing
  const maxDim = 384;
  const workScale = Math.min(1, maxDim / Math.max(sw, sh));
  const w = Math.max(16, Math.round(sw * workScale));
  const h = Math.max(16, Math.round(sh * workScale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!wCtx) return null;

  wCtx.clearRect(0, 0, w, h);
  wCtx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);

  const imgData = wCtx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Estimate studio background RGB from the 4 outer corners of the padded cell
  const corners = [
    0,
    (w - 1) * 4,
    (h - 1) * w * 4,
    ((h - 1) * w + (w - 1)) * 4,
  ];
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  for (const idx of corners) {
    bgR += data[idx];
    bgG += data[idx + 1];
    bgB += data[idx + 2];
  }
  bgR = Math.round(bgR / 4);
  bgG = Math.round(bgG / 4);
  bgB = Math.round(bgB / 4);

  const total = w * h;
  const bgVisited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;

  const isBgLike = (pIdx: number): boolean => {
    const off = pIdx * 4;
    const r = data[off];
    const g = data[off + 1];
    const b = data[off + 2];
    const dr = r - bgR;
    const dg = g - bgG;
    const db = b - bgB;
    const distSq = dr * dr + dg * dg + db * db;
    // Uniform dark slate background sits close to corner RGB with low chroma
    if (distSq <= 22 * 22) return true;
    const maxCh = Math.max(r, g, b);
    const minCh = Math.min(r, g, b);
    return distSq <= 30 * 30 && maxCh - minCh <= 12 && r + g + b <= (bgR + bgG + bgB) + 42;
  };

  const enqueue = (pIdx: number) => {
    if (bgVisited[pIdx]) return;
    if (!isBgLike(pIdx)) return;
    bgVisited[pIdx] = 1;
    queue[qTail++] = pIdx;
  };

  // Seed flood fill around the entire outer rectangle perimeter
  for (let x = 0; x < w; x++) {
    enqueue(x);
    enqueue((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    enqueue(y * w);
    enqueue(y * w + (w - 1));
  }

  while (qHead < qTail) {
    const p = queue[qHead++];
    const px = p % w;
    const py = (p - px) / w;
    if (px > 0) enqueue(p - 1);
    if (px + 1 < w) enqueue(p + 1);
    if (py > 0) enqueue(p - w);
    if (py + 1 < h) enqueue(p + w);
  }

  // Optional interior background punch-out (e.g. gear lightening holes & coilover spring gaps)
  if (cell.keyInteriorBg) {
    const bgSum = bgR + bgG + bgB;
    for (let p = 0; p < total; p++) {
      if (bgVisited[p]) continue;
      const off = p * 4;
      const r = data[off];
      const g = data[off + 1];
      const b = data[off + 2];
      const maxCh = Math.max(r, g, b);
      const minCh = Math.min(r, g, b);
      if (
        Math.abs(r - bgR) <= 15 &&
        Math.abs(g - bgG) <= 15 &&
        Math.abs(b - bgB) <= 18 &&
        b >= r - 2 &&
        maxCh - minCh <= 22 &&
        r + g + b <= bgSum + 30
      ) {
        bgVisited[p] = 1;
      }
    }
  }

  const mistRect = cell.softMistRect;
  const mistX0 = mistRect ? Math.floor(mistRect.x0 * w) : -1;
  const mistY0 = mistRect ? Math.floor(mistRect.y0 * h) : -1;
  const mistX1 = mistRect ? Math.ceil(mistRect.x1 * w) : -1;
  const mistY1 = mistRect ? Math.ceil(mistRect.y1 * h) : -1;
  const bgLuma = bgR * 0.299 + bgG * 0.587 + bgB * 0.114;

  // Clear background pixels & track tight foreground bounding box
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;

  for (let p = 0; p < total; p++) {
    const off = p * 4;
    const px = p % w;
    const py = (p - px) / w;

    // Soft translucent mist extraction for spray-can plume without halo or eating solid metal
    if (mistRect && px >= mistX0 && px <= mistX1 && py >= mistY0 && py <= mistY1) {
      const r = data[off];
      const g = data[off + 1];
      const b = data[off + 2];
      const luma = r * 0.299 + g * 0.587 + b * 0.114;
      const diff = luma - bgLuma;
      if (diff < 110) {
        const t = Math.max(0, Math.min(1, (diff - 8) / 78));
        if (t <= 0.02) {
          data[off + 3] = 0;
          continue;
        }
        const boost = 1 / Math.max(0.32, t);
        data[off] = Math.min(255, Math.round(bgR + (r - bgR) * boost));
        data[off + 1] = Math.min(255, Math.round(bgG + (g - bgG) * boost));
        data[off + 2] = Math.min(255, Math.round(bgB + (b - bgB) * boost));
        data[off + 3] = Math.round(Math.pow(t, 0.9) * 240);
        if (data[off + 3] > 28) {
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
        continue;
      }
    }

    if (bgVisited[p]) {
      data[off + 3] = 0;
      continue;
    }

    // 1px soft edge feather against adjacent removed background
    const touchesBg =
      (px > 0 && bgVisited[p - 1]) ||
      (px + 1 < w && bgVisited[p + 1]) ||
      (py > 0 && bgVisited[p - w]) ||
      (py + 1 < h && bgVisited[p + w]);

    if (touchesBg) {
      const dr = data[off] - bgR;
      const dg = data[off + 1] - bgG;
      const db = data[off + 2] - bgB;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      const t = Math.max(0, Math.min(1, (dist - 16) / 28));
      data[off + 3] = Math.round(t * 255);
    }

    if (data[off + 3] > 28) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
  }

  wCtx.putImageData(imgData, 0, 0);

  if (maxX <= minX || maxY <= minY) {
    return null;
  }

  const fgW = maxX - minX + 1;
  const fgH = maxY - minY + 1;

  const outCanvas = document.createElement('canvas');
  let outW: number;
  let outH: number;
  let dstX: number;
  let dstY: number;
  let dstW: number;
  let dstH: number;

  if (cell.tightAspect) {
    const maxOut = 320;
    const pad = 4;
    const s = Math.min(1, (maxOut - pad * 2) / Math.max(fgW, fgH));
    dstW = Math.max(16, Math.round(fgW * s));
    dstH = Math.max(16, Math.round(fgH * s));
    outW = dstW + pad * 2;
    outH = dstH + pad * 2;
    dstX = pad;
    dstY = pad;
  } else {
    // Render centered & tight-cropped onto a square 320x320 transparent PNG
    const outSize = 320;
    outW = outSize;
    outH = outSize;
    const targetFrac = cell.scaleBias ?? 0.93;
    const drawScale = Math.min(
      (outSize * targetFrac) / fgW,
      (outSize * targetFrac) / fgH,
    );
    dstW = fgW * drawScale;
    dstH = fgH * drawScale;
    dstX = (outSize - dstW) * 0.5;
    dstY = (outSize - dstH) * 0.5;
  }

  outCanvas.width = outW;
  outCanvas.height = outH;
  const oCtx = outCanvas.getContext('2d');
  if (!oCtx) return null;

  oCtx.clearRect(0, 0, outW, outH);
  oCtx.imageSmoothingEnabled = true;
  oCtx.imageSmoothingQuality = 'high';
  oCtx.drawImage(workCanvas, minX, minY, fgW, fgH, dstX, dstY, dstW, dstH);

  return outCanvas.toDataURL('image/png');
}

export function preloadAllTuningPartArtwork(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (preloadPromise) return preloadPromise;

  const entries = Object.entries(SPRITE_ATLAS_MAP);
  preloadPromise = Promise.all(
    entries.map(async ([artKey, cell]) => {
      if (SPRITE_CACHE.has(artKey)) return;
      const img = await loadSheetImage(cell.sheetUrl);
      if (!img) return;
      const png = sliceStudioCellToPng(img, cell);
      if (png) {
        SPRITE_CACHE.set(artKey, png);
        notifyArtworkListeners();
      }
    }),
  ).then(() => {
    notifyArtworkListeners();
  });

  return preloadPromise;
}

export function subscribeTuningArtworkReady(listener: () => void): () => void {
  LISTENERS.add(listener);
  return () => {
    LISTENERS.delete(listener);
  };
}

export function getTuningPartArtworkUrl(artKey: string): string {
  const cached = SPRITE_CACHE.get(artKey) ?? SPRITE_CACHE.get('v8_40_biturbo');
  if (cached) return cached;

  if (typeof window !== 'undefined' && !preloadPromise) {
    void preloadAllTuningPartArtwork();
  }
  return '';
}

export function getExactTuningPartArtworkUrl(artKey: string): string {
  const cached = SPRITE_CACHE.get(artKey);
  if (cached) return cached;

  if (typeof window !== 'undefined' && !preloadPromise) {
    void preloadAllTuningPartArtwork();
  }
  return '';
}

// Lazy-loaded on demand via getTuningPartArtworkUrl() / PerformanceTuningOverlay mount
// so mobile/iPhone boot stays fast, cool, and low-memory.
