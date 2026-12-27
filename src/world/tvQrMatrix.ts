// Lightweight deterministic QR Code generator (Byte mode, ECC-M, Versions 1..6)
// Zero external network requests — renders directly to boolean matrix for SVG/Canvas.

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const work = new Uint8Array(data.length + ecCount);
  work.set(data, 0);
  for (let i = 0; i < data.length; i++) {
    const coef = work[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        work[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return work.slice(data.length);
}

// Versions 1..6 ECC-M (medium 15% recovery) parameters:
// [version, size, totalCodewords, ecPerBlock, blocks]
const VERSION_SPECS_M: ReadonlyArray<
  readonly [version: number, size: number, dataBytes: number, ecPerBlock: number, blocks: number, align: number[]]
> = [
  [1, 21, 16, 10, 1, []],
  [2, 25, 28, 16, 1, [6, 18]],
  [3, 29, 44, 26, 1, [6, 22]],
  [4, 33, 64, 18, 2, [6, 26]],
  [5, 37, 86, 24, 2, [6, 30]],
  [6, 41, 108, 16, 4, [6, 34]],
];

const MASK_FNS: ReadonlyArray<(r: number, c: number) => boolean> = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function computeFormatBits(eccIndicator: number, maskIdx: number): number {
  const data = (eccIndicator << 3) | maskIdx;
  let rem = data << 10;
  const gen = 0x537;
  for (let bit = 14; bit >= 10; bit--) {
    if (rem & (1 << bit)) {
      rem ^= gen << (bit - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function penaltyScore(grid: Uint8Array, size: number): number {
  let score = 0;
  // Rule 1: runs of 5+ same color in rows and cols
  for (let r = 0; r < size; r++) {
    let runLen = 1;
    for (let c = 1; c < size; c++) {
      if (grid[r * size + c] === grid[r * size + c - 1]) {
        runLen++;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }
  for (let c = 0; c < size; c++) {
    let runLen = 1;
    for (let r = 1; r < size; r++) {
      if (grid[r * size + c] === grid[(r - 1) * size + c]) {
        runLen++;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = grid[r * size + c];
      if (
        v === grid[r * size + c + 1] &&
        v === grid[(r + 1) * size + c] &&
        v === grid[(r + 1) * size + c + 1]
      ) {
        score += 3;
      }
    }
  }
  return score;
}

export interface QrMatrixResult {
  version: number;
  size: number;
  modules: boolean[][];
}

export function generateQrMatrix(text: string): QrMatrixResult {
  const bytes = new TextEncoder().encode(text);
  const spec =
    VERSION_SPECS_M.find(([, , dataBytes]) => bytes.length + 2 <= dataBytes) ??
    VERSION_SPECS_M[VERSION_SPECS_M.length - 1];
  const [version, size, dataCapacity, ecPerBlock, blocks, alignCoords] = spec;

  const maxPayload = Math.min(bytes.length, dataCapacity - 2);
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  // Byte mode indicator (0100) + 8-bit character count (versions 1..9)
  pushBits(0b0100, 4);
  pushBits(maxPayload, 8);
  for (let i = 0; i < maxPayload; i++) {
    pushBits(bytes[i], 8);
  }
  // Terminator up to 4 zero bits
  const totalBits = dataCapacity * 8;
  for (let i = 0; i < 4 && bits.length < totalBits; i++) {
    bits.push(0);
  }
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }
  let padToggle = false;
  while (bits.length < totalBits) {
    pushBits(padToggle ? 0x11 : 0xec, 8);
    padToggle = !padToggle;
  }

  const dataCodewords = new Uint8Array(dataCapacity);
  for (let i = 0; i < dataCapacity; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) {
      b = (b << 1) | bits[i * 8 + j];
    }
    dataCodewords[i] = b;
  }

  // Split into RS blocks & interleave
  const blockData: Uint8Array[] = [];
  const blockEc: Uint8Array[] = [];
  const baseBlockLen = Math.floor(dataCapacity / blocks);
  const extraBlocks = dataCapacity % blocks;
  let offset = 0;
  for (let b = 0; b < blocks; b++) {
    const len = baseBlockLen + (b >= blocks - extraBlocks ? 1 : 0);
    const slice = dataCodewords.slice(offset, offset + len);
    offset += len;
    blockData.push(slice);
    blockEc.push(rsComputeEc(slice, ecPerBlock));
  }

  const interleaved: number[] = [];
  const maxDataLen = baseBlockLen + (extraBlocks > 0 ? 1 : 0);
  for (let i = 0; i < maxDataLen; i++) {
    for (let b = 0; b < blocks; b++) {
      if (i < blockData[b].length) interleaved.push(blockData[b][i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (let b = 0; b < blocks; b++) {
      interleaved.push(blockEc[b][i]);
    }
  }

  const baseGrid = new Uint8Array(size * size);
  const reserved = new Uint8Array(size * size);

  const setFixed = (r: number, c: number, dark: number) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    baseGrid[r * size + c] = dark ? 1 : 0;
    reserved[r * size + c] = 1;
  };

  const placeFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inBox &&
          (dr === 0 ||
            dr === 6 ||
            dc === 0 ||
            dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFixed(r, c, dark ? 1 : 0);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const bit = i % 2 === 0 ? 1 : 0;
    setFixed(6, i, bit);
    setFixed(i, 6, bit);
  }

  // Alignment patterns
  for (const ar of alignCoords) {
    for (const ac of alignCoords) {
      if (reserved[ar * size + ac]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
          setFixed(ar + dr, ac + dc, dark ? 1 : 0);
        }
      }
    }
  }

  // Reserve format info cells & dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      reserved[8 * size + i] = 1;
      reserved[i * size + 8] = 1;
    }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8 * size + (size - 1 - i)] = 1;
  }
  for (let i = 0; i < 7; i++) {
    reserved[(size - 1 - i) * size + 8] = 1;
  }
  setFixed(size - 8, 8, 1);

  // Convert interleaved bytes to bit stream
  const streamBits: number[] = [];
  for (const byte of interleaved) {
    for (let b = 7; b >= 0; b--) {
      streamBits.push((byte >>> b) & 1);
    }
  }

  // Place data bits in standard zig-zag column pairs
  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx;
        if (!reserved[r * size + c]) {
          baseGrid[r * size + c] = bitIdx < streamBits.length ? streamBits[bitIdx++] : 0;
        }
      }
    }
    upward = !upward;
  }

  // Evaluate all 8 masks and pick lowest penalty
  let bestGrid = baseGrid;
  let bestScore = Infinity;

  for (let m = 0; m < MASK_FNS.length; m++) {
    const candidate = new Uint8Array(baseGrid);
    const maskFn = MASK_FNS[m];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!reserved[r * size + c] && maskFn(r, c)) {
          candidate[r * size + c] ^= 1;
        }
      }
    }

    // Format info for ECC-M (0b00)
    const fmt = computeFormatBits(0b00, m);
    const writeFmt = (idx: number, r: number, c: number) => {
      candidate[r * size + c] = (fmt >>> idx) & 1;
    };
    const topLeftCoords: Array<[number, number]> = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
    ];
    for (let i = 0; i < 15; i++) {
      const bit = (fmt >>> i) & 1;
      candidate[topLeftCoords[i][0] * size + topLeftCoords[i][1]] = bit;
      if (i < 7) {
        writeFmt(i, size - 1 - i, 8);
      } else {
        writeFmt(i, 8, size - 15 + i);
      }
    }

    const score = penaltyScore(candidate, size);
    if (score < bestScore) {
      bestScore = score;
      bestGrid = candidate;
    }
  }

  const modules: boolean[][] = [];
  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) {
      row.push(bestGrid[r * size + c] === 1);
    }
    modules.push(row);
  }

  return { version, size, modules };
}
