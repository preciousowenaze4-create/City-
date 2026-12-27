import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectSoftwareGlRendererString,
  formatTvGraphicsError,
  getWebGLInitAttempts,
} from './tvGraphicsProfile';

test('Smart TV WebGL init attempts disable antialias, stencil, and high-performance powerPreference', () => {
  const tvAttempts = getWebGLInitAttempts({
    isSmartTv: true,
    isMobile: false,
    isIOS: false,
  });
  assert.ok(tvAttempts.length >= 2);
  for (const attempt of tvAttempts) {
    assert.equal(attempt.options.antialias, false);
    assert.equal(attempt.options.stencil, false);
    assert.equal(attempt.options.failIfMajorPerformanceCaveat, false);
    assert.notEqual(attempt.options.powerPreference, 'high-performance');
    assert.equal(attempt.options.precision, 'mediump');
  }
  assert.equal(tvAttempts[0].options.powerPreference, 'low-power');
  assert.equal(tvAttempts[1].options.powerPreference, 'default');
});

test('Desktop WebGL init attempts step down to safe low-power fallback if primary fails', () => {
  const desktopAttempts = getWebGLInitAttempts({
    isSmartTv: false,
    isMobile: false,
    isIOS: false,
  });
  assert.equal(desktopAttempts[0].options.antialias, true);
  assert.equal(desktopAttempts[0].options.powerPreference, 'high-performance');
  assert.equal(desktopAttempts[1].options.antialias, false);
  assert.equal(desktopAttempts[1].options.powerPreference, 'low-power');
  assert.equal(desktopAttempts[1].options.failIfMajorPerformanceCaveat, false);
});

test('detectSoftwareGlRendererString identifies SwiftShader and llvmpipe renderers', () => {
  assert.equal(
    detectSoftwareGlRendererString('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))'),
    true,
  );
  assert.equal(detectSoftwareGlRendererString('llvmpipe (LLVM 15.0.7, 256 bits)'), true);
  assert.equal(detectSoftwareGlRendererString('Apple GPU'), false);
  assert.equal(detectSoftwareGlRendererString('Mali-G52 MC2'), false);
});

test('formatTvGraphicsError returns clear plain-language Smart TV messages', () => {
  const noGl2 = formatTvGraphicsError({
    err: new Error('Error creating WebGL context.'),
    isSmartTv: true,
    hasWebGL2: false,
  });
  assert.match(noGl2, /WebGL2/i);
  assert.match(noGl2, /Smart TV/i);

  const lowMem = formatTvGraphicsError({
    err: new Error('Error creating WebGL context.'),
    isSmartTv: true,
    hasWebGL2: true,
  });
  assert.match(lowMem, /memory/i);
  assert.match(lowMem, /Retry/i);
});
