import postcss, { type AtRule, type ChildNode, type Declaration, type Root } from 'postcss';

const LAYER_ORDER = ['properties', 'theme', 'base', 'components', 'utilities'] as const;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function linearToSrgb(x: number): number {
  const c = clamp01(x);
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

function parseAlpha(raw: string | undefined): number {
  if (!raw) return 1;
  const s = raw.trim();
  if (s.endsWith('%')) {
    const n = Number.parseFloat(s.slice(0, -1));
    return Number.isFinite(n) ? clamp01(n / 100) : 1;
  }
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? clamp01(n) : 1;
}

function formatRgba(r: number, g: number, b: number, a: number): string {
  const ri = Math.round(clamp01(r) * 255);
  const gi = Math.round(clamp01(g) * 255);
  const bi = Math.round(clamp01(b) * 255);
  if (a >= 0.999) {
    return `rgb(${ri}, ${gi}, ${bi})`;
  }
  const aStr = Number(clamp01(a).toFixed(4)).toString();
  return `rgba(${ri}, ${gi}, ${bi}, ${aStr})`;
}

/**
 * Exact CSS Color 4 OKLab -> sRGB conversion for Chrome < 111 Smart TV browsers.
 */
export function oklabToRgba(L: number, a: number, b: number, alpha = 1): string {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

  return formatRgba(linearToSrgb(rLin), linearToSrgb(gLin), linearToSrgb(bLin), alpha);
}

export function oklchToRgba(L: number, C: number, hDeg: number, alpha = 1): string {
  const rad = (hDeg * Math.PI) / 180;
  return oklabToRgba(L, C * Math.cos(rad), C * Math.sin(rad), alpha);
}

function parseColorChannelNumber(raw: string): number | null {
  const s = raw.trim();
  if (s === 'none') return 0;
  if (s.endsWith('%')) {
    const n = Number.parseFloat(s.slice(0, -1));
    return Number.isFinite(n) ? n / 100 : null;
  }
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function parseHueDegrees(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (s === 'none') return 0;
  if (s.endsWith('deg')) return Number.parseFloat(s.slice(0, -3));
  if (s.endsWith('rad')) return (Number.parseFloat(s.slice(0, -3)) * 180) / Math.PI;
  if (s.endsWith('turn')) return Number.parseFloat(s.slice(0, -4)) * 360;
  if (s.endsWith('grad')) return Number.parseFloat(s.slice(0, -4)) * 0.9;
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function convertOklchMatches(value: string): string {
  return value.replace(
    /oklch\(\s*([^\s/)]+)\s+([^\s/)]+)\s+([^\s/)]+)(?:\s*\/\s*([^)]+))?\s*\)/gi,
    (full, lRaw: string, cRaw: string, hRaw: string, aRaw?: string) => {
      const L = parseColorChannelNumber(lRaw);
      const C = parseColorChannelNumber(cRaw);
      const H = parseHueDegrees(hRaw);
      if (L === null || C === null || H === null || !Number.isFinite(H)) return full;
      return oklchToRgba(L, C, H, parseAlpha(aRaw));
    },
  );
}

function convertOklabMatches(value: string): string {
  return value.replace(
    /oklab\(\s*([^\s/)]+)\s+([^\s/)]+)\s+([^\s/)]+)(?:\s*\/\s*([^)]+))?\s*\)/gi,
    (full, lRaw: string, aRaw: string, bRaw: string, alphaRaw?: string) => {
      const L = parseColorChannelNumber(lRaw);
      const a = parseColorChannelNumber(aRaw);
      const b = parseColorChannelNumber(bRaw);
      if (L === null || a === null || b === null) return full;
      return oklabToRgba(L, a, b, parseAlpha(alphaRaw));
    },
  );
}

function parseRgbTuple(colorStr: string): [number, number, number, number] | null {
  const s = colorStr.trim().toLowerCase();
  if (s === 'transparent') return [0, 0, 0, 0];
  if (s === 'white') return [255, 255, 255, 1];
  if (s === 'black') return [0, 0, 0, 1];

  const hex3 = s.match(/^#([0-9a-f]{3})$/i);
  if (hex3) {
    const h = hex3[1];
    return [
      parseInt(h[0] + h[0], 16),
      parseInt(h[1] + h[1], 16),
      parseInt(h[2] + h[2], 16),
      1,
    ];
  }
  const hex6 = s.match(/^#([0-9a-f]{6})$/i);
  if (hex6) {
    const h = hex6[1];
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
      1,
    ];
  }
  const rgbMatch = s.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d*(?:\.\d+)?))?\s*\)$/,
  );
  if (rgbMatch) {
    return [
      Number.parseFloat(rgbMatch[1]),
      Number.parseFloat(rgbMatch[2]),
      Number.parseFloat(rgbMatch[3]),
      rgbMatch[4] !== undefined ? clamp01(Number.parseFloat(rgbMatch[4])) : 1,
    ];
  }
  return null;
}

function convertColorMixMatches(value: string, varColors: Map<string, string>): string {
  return value.replace(
    /color-mix\(\s*in\s+(?:oklab|srgb|oklch|lab)\s*,\s*(var\(\s*(--[a-z0-9_-]+)\s*\)|#[0-9a-f]{3,6}|rgb\([^)]*\)|rgba\([^)]*\)|white|black)\s+(\d+(?:\.\d+)?)%\s*,\s*transparent\s*\)/gi,
    (full, colorToken: string, varName: string | undefined, pctRaw: string) => {
      const pct = Number.parseFloat(pctRaw);
      if (!Number.isFinite(pct)) return full;
      const resolved = varName ? varColors.get(varName) : colorToken;
      if (!resolved) return full;
      const rgb = parseRgbTuple(resolved);
      if (!rgb) return full;
      const nextAlpha = clamp01(rgb[3] * (pct / 100));
      const aStr = Number(nextAlpha.toFixed(4)).toString();
      return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${aStr})`;
    },
  );
}

/**
 * Unwraps Tailwind v4 `@layer` blocks into ordered top-level CSS and downgrades
 * Chrome 111+ colors (`oklch`, `oklab`, `color-mix`) and `dvh/svh/lvh` viewport units
 * so Chrome 87+ / Android TV / older Smart TV browsers render 100% of the UI cleanly.
 */
export function transformCssForLegacySmartTv(inputCss: string): string {
  const root: Root = postcss.parse(inputCss);

  // 1. Unwrap top-level @layer blocks in canonical cascade order
  const bucketMap = new Map<string, ChildNode[]>();
  const otherNodes: ChildNode[] = [];
  let sawLayer = false;

  for (const node of [...root.nodes]) {
    if (node.type === 'atrule' && (node as AtRule).name === 'layer') {
      sawLayer = true;
      const atRule = node as AtRule;
      // Drop bare `@layer theme, base, components, utilities;` statements
      if (!atRule.nodes || atRule.nodes.length === 0) {
        atRule.remove();
        continue;
      }
      const layerName = atRule.params.trim() || 'anonymous';
      let bucket = bucketMap.get(layerName);
      if (!bucket) {
        bucket = [];
        bucketMap.set(layerName, bucket);
      }
      for (const child of [...atRule.nodes]) {
        child.remove();
        bucket.push(child);
      }
      atRule.remove();
    } else {
      node.remove();
      otherNodes.push(node);
    }
  }

  if (sawLayer) {
    const orderedNames = [
      ...LAYER_ORDER.filter((name) => bucketMap.has(name)),
      ...[...bucketMap.keys()].filter(
        (name) => !(LAYER_ORDER as readonly string[]).includes(name),
      ),
    ];
    for (const name of orderedNames) {
      const nodes = bucketMap.get(name);
      if (nodes) {
        for (const n of nodes) {
          root.append(n);
        }
      }
    }
    for (const n of otherNodes) {
      root.append(n);
    }
  } else {
    for (const n of otherNodes) {
      root.append(n);
    }
  }

  // 2. First pass: convert oklch() & oklab() to rgb()/rgba(), collect custom color vars
  const varColors = new Map<string, string>();
  root.walkDecls((decl: Declaration) => {
    if (decl.value.includes('oklch(')) {
      decl.value = convertOklchMatches(decl.value);
    }
    if (decl.value.includes('oklab(')) {
      decl.value = convertOklabMatches(decl.value);
    }
    if (decl.prop.startsWith('--color-')) {
      const trimmed = decl.value.trim();
      if (parseRgbTuple(trimmed)) {
        varColors.set(decl.prop, trimmed);
      }
    }
  });

  // Ensure fundamental color tokens exist even if defined indirectly
  if (!varColors.has('--color-white')) varColors.set('--color-white', '#fff');
  if (!varColors.has('--color-black')) varColors.set('--color-black', '#000');

  // 3. Second pass: convert color-mix(...) and add vh/vw fallbacks before dvh/svh/lvh
  root.walkDecls((decl: Declaration) => {
    if (decl.value.includes('color-mix(')) {
      decl.value = convertColorMixMatches(decl.value, varColors);
    }
    if (/\b\d+(?:\.\d+)?(?:dvh|svh|lvh|dvw|svw|lvw)\b/i.test(decl.value)) {
      const fallbackVal = decl.value
        .replace(/(\d+(?:\.\d+)?)(?:dvh|svh|lvh)\b/gi, '$1vh')
        .replace(/(\d+(?:\.\d+)?)(?:dvw|svw|lvw)\b/gi, '$1vw');
      const prev = decl.prev();
      const alreadyHasFallback =
        prev?.type === 'decl' &&
        (prev as Declaration).prop === decl.prop &&
        (prev as Declaration).value === fallbackVal;
      if (!alreadyHasFallback && fallbackVal !== decl.value) {
        decl.cloneBefore({ prop: decl.prop, value: fallbackVal });
      }
    }
  });

  return root.toString();
}
