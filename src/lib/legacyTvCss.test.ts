import test from 'node:test';
import assert from 'node:assert/strict';
import {
  oklabToRgba,
  oklchToRgba,
  transformCssForLegacySmartTv,
} from './legacyTvCss';

test('transformCssForLegacySmartTv unwraps @layer in cascade order (base before utilities)', () => {
  const raw = `
    @layer theme, base, utilities;
    @layer utilities { .p-4 { padding: 1rem; } }
    @layer base { button { padding: 0; } }
    @layer theme { :root { --color-sky-400: oklch(74.6% 0.16 232.661); } }
  `;
  const out = transformCssForLegacySmartTv(raw);
  assert.equal(out.includes('@layer'), false);
  const idxBase = out.indexOf('button');
  const idxUtil = out.indexOf('.p-4');
  assert.ok(idxBase >= 0 && idxUtil > idxBase, 'utilities must come after base');
  assert.equal(out.includes('oklch('), false);
  assert.match(out, /--color-sky-400:\s*rgb\(\d+,\s*\d+,\s*\d+\)/);
});

test('transformCssForLegacySmartTv converts color-mix with Tailwind color variables to rgba()', () => {
  const raw = `
    @layer theme { :root { --color-sky-400: oklch(74.6% 0.16 232.661); --color-white: #fff; } }
    @layer utilities {
      .bg-white\\/10 { background-color: color-mix(in oklab, var(--color-white) 10%, transparent); }
      .border-sky { border-color: color-mix(in oklab, var(--color-sky-400) 40%, transparent); }
    }
  `;
  const out = transformCssForLegacySmartTv(raw);
  assert.match(out, /rgba\(255,\s*255,\s*255,\s*0\.1\)/);
  assert.match(out, /border-color:\s*rgba\(\d+,\s*\d+,\s*\d+,\s*0\.4\)/);
  assert.equal(out.includes('color-mix('), false);
});

test('transformCssForLegacySmartTv converts oklab() and adds vh fallback before dvh', () => {
  const raw = `
    .box {
      color: oklab(67.0323% -0.0846364 -0.100599 / 0.8);
      height: 100dvh;
    }
  `;
  const out = transformCssForLegacySmartTv(raw);
  assert.equal(out.includes('oklab('), false);
  assert.match(out, /rgba\(\d+,\s*\d+,\s*\d+,\s*0\.8\)/);
  assert.ok(out.indexOf('height: 100vh') >= 0);
  assert.ok(out.indexOf('height: 100vh') < out.indexOf('height: 100dvh'));
});

test('oklchToRgba and oklabToRgba produce accurate white and black', () => {
  assert.equal(oklchToRgba(1, 0, 0, 1), 'rgb(255, 255, 255)');
  assert.equal(oklchToRgba(0, 0, 0, 1), 'rgb(0, 0, 0)');
  assert.equal(oklabToRgba(1, 0, 0, 0.5), 'rgba(255, 255, 255, 0.5)');
});
