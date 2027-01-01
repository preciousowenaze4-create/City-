import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeAtmosphereFogDensity,
  computeEffectiveDrawDistance,
  computeTargetRenderPixelRatio,
  getCityVegetationBudget,
  getDeviceDrawDistanceProfile,
} from './renderClarity';

test('clear daytime atmosphere has zero fog across all render distances', () => {
  for (const renderDistance of [400, 560, 950, 2000]) {
    assert.equal(
      computeAtmosphereFogDensity({ storm: 0, daylight: 1.0, renderDistance }),
      0,
    );
    assert.equal(
      computeAtmosphereFogDensity({ storm: 0, daylight: 0.4, renderDistance }),
      0,
    );
  }
});

test('night clear sky keeps micro atmospheric depth and storm scales higher without haze wall', () => {
  const nightClear = computeAtmosphereFogDensity({
    storm: 0,
    daylight: 0.0,
    renderDistance: 950,
  });
  const stormLowDist = computeAtmosphereFogDensity({
    storm: 1.0,
    daylight: 1.0,
    renderDistance: 450,
  });
  const stormHighDist = computeAtmosphereFogDensity({
    storm: 1.0,
    daylight: 1.0,
    renderDistance: 1600,
  });
  assert.equal(nightClear, 0.00001);
  assert.ok(stormHighDist > nightClear);
  assert.ok(stormLowDist >= stormHighDist);
  assert.ok(stormLowDist < 0.0002);
});

test('render pixel ratio sharpens mobile and iOS open-world views cleanly', () => {
  const iosPlay = computeTargetRenderPixelRatio({
    devicePixelRatio: 3,
    isSoftwareGl: false,
    isIOS: true,
    isMobile: true,
    garageLocked: false,
    resolutionPercent: 100,
  });
  const androidPlay = computeTargetRenderPixelRatio({
    devicePixelRatio: 3,
    isSoftwareGl: false,
    isIOS: false,
    isMobile: true,
    garageLocked: false,
    resolutionPercent: 100,
  });
  const software = computeTargetRenderPixelRatio({
    devicePixelRatio: 2,
    isSoftwareGl: true,
    isIOS: false,
    isMobile: false,
    garageLocked: false,
    resolutionPercent: 100,
  });
  assert.ok(iosPlay >= 1.25);
  assert.ok(androidPlay >= 1.35);
  assert.equal(software, 1);
});

test('mobile and iOS vegetation budgets stay compact while preserving trees', () => {
  const desktop = getCityVegetationBudget({ desk: true, isIOS: false });
  const android = getCityVegetationBudget({ desk: false, isIOS: false });
  const ios = getCityVegetationBudget({ desk: false, isIOS: true });
  const smartTv = getCityVegetationBudget({ desk: false, isIOS: false, isSmartTv: true });
  assert.ok(desktop.nearMax > android.nearMax);
  assert.ok(android.nearMax > ios.nearMax);
  assert.ok(ios.nearMax >= 20);
  assert.ok(smartTv.nearMax <= ios.nearMax);
  assert.ok(smartTv.maxShrubs <= ios.maxShrubs);
  assert.ok(smartTv.maxGrass <= ios.maxGrass);
  assert.ok(ios.maxShrubs > 0 && ios.maxShrubs < desktop.maxShrubs);
  assert.ok(ios.maxGrass > 0 && ios.maxGrass < android.maxGrass && android.maxGrass < desktop.maxGrass);
});

test('Smart TV pixel ratio strictly caps WebGL framebuffer to <= 720x405 on 1080p/4K TVs', () => {
  const tv720 = computeTargetRenderPixelRatio({
    devicePixelRatio: 2,
    isSoftwareGl: false,
    isIOS: false,
    isMobile: true,
    isSmartTv: true,
    garageLocked: false,
    resolutionPercent: 100,
    viewportWidth: 1280,
    viewportHeight: 720,
  });
  const tv1080 = computeTargetRenderPixelRatio({
    devicePixelRatio: 2,
    isSoftwareGl: false,
    isIOS: false,
    isMobile: true,
    isSmartTv: true,
    garageLocked: true,
    resolutionPercent: 65,
    viewportWidth: 1920,
    viewportHeight: 1080,
  });
  const tv4k = computeTargetRenderPixelRatio({
    devicePixelRatio: 2,
    isSoftwareGl: false,
    isIOS: false,
    isMobile: true,
    isSmartTv: true,
    garageLocked: true,
    resolutionPercent: 85,
    viewportWidth: 3840,
    viewportHeight: 2160,
  });
  assert.equal(tv720, 0.5625);
  assert.equal(tv1080, 0.375);
  assert.equal(tv4k, 0.1875);
});

test('per-device CPM camera far plane stays tight enough to avoid multi-km lag while protecting garage dome', () => {
  const tv = getDeviceDrawDistanceProfile({ isSmartTv: true });
  const ios = getDeviceDrawDistanceProfile({ isIOS: true });
  const android = getDeviceDrawDistanceProfile({ isAndroid: true });
  const desktop = getDeviceDrawDistanceProfile({});

  assert.ok(tv.cameraFar <= 600);
  assert.ok(ios.cameraFar <= 900);
  assert.ok(android.cameraFar <= 1050);
  assert.ok(desktop.cameraFar <= 1500);
  assert.ok(tv.fogFar < tv.cameraFar && ios.fogFar < ios.cameraFar);

  const effGarage = computeEffectiveDrawDistance({
    profile: tv,
    renderDistanceSetting: 400,
    garageLocked: true,
  });
  assert.ok(effGarage.cameraFar >= 480);

  const effStorm = computeEffectiveDrawDistance({
    profile: ios,
    renderDistanceSetting: 1000,
    garageLocked: false,
    storm: 0.7,
  });
  assert.ok(effStorm.fogFar < ios.fogFar);
});
