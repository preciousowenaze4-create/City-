import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeChaseCameraFraming,
  computeTargetCameraFov,
  DEFAULT_CHASE_PITCH_RAD,
  getDefaultChaseDistance,
  getGarageShowcaseView,
  getUpgradeBayCameraPreset,
  isLandscapeAspect,
  shouldReapplyGarageFraming,
} from './cameraFraming';
import { clusterExhaustBins } from './playerVehicleManager';

import { SAVED_GARAGE_CONFIG } from './worldLayout';

test('aspect orientation detection works for portrait vs landscape', () => {
  assert.equal(isLandscapeAspect(390 / 844), false);
  assert.equal(isLandscapeAspect(844 / 390), true);
  assert.equal(isLandscapeAspect(1440 / 900), true);
});

test('portrait garage preserves 78 deg showcase FOV and closer view', () => {
  const portraitAspect = 390 / 844;
  assert.equal(computeTargetCameraFov(true, portraitAspect), 78);
  const view = getGarageShowcaseView(0, portraitAspect);
  assert.equal(view.position.z, 169.2);
  assert.equal(view.target.y, 1.04);
});

test('landscape garage uses wider FOV and clean courtyard storefront framing', () => {
  const phoneLandscape = 844 / 390;
  const desktopLandscape = 1440 / 900;
  assert.equal(computeTargetCameraFov(true, phoneLandscape), 55);
  assert.equal(computeTargetCameraFov(true, desktopLandscape), 53);

  const lView = getGarageShowcaseView(0, phoneLandscape);
  assert.ok(lView.position.z >= 169.0, 'landscape camera sits cleanly inside the open courtyard');
  const lDist = Math.hypot(
    lView.position.x - lView.target.x,
    lView.position.z - lView.target.z,
  );

  // Verify the car floor (y=0.27), rolling garage door, and storefront header stay cleanly in frame
  const vFovRad = (computeTargetCameraFov(true, phoneLandscape) * Math.PI) / 180;
  const halfSpanAtCar = lDist * Math.tan(vFovRad * 0.5);
  const halfHorizAtCar = halfSpanAtCar * phoneLandscape;
  const bottomVisibleY = lView.target.y - halfSpanAtCar;
  const topVisibleY = lView.target.y + halfSpanAtCar;
  assert.ok(bottomVisibleY < -2.0, `courtyard pavers must remain visible below car, got ${bottomVisibleY}`);
  assert.ok(topVisibleY > 4.4, `car roof and garage header must remain visible above car, got ${topVisibleY}`);
  assert.ok(halfHorizAtCar > 7.2, `wide garage doorway must fit horizontally, got ${halfHorizAtCar}`);
});

test('shouldReapplyGarageFraming detects portrait <-> landscape switches cleanly', () => {
  assert.equal(shouldReapplyGarageFraming(390 / 844, 844 / 390), true);
  assert.equal(shouldReapplyGarageFraming(844 / 390, 390 / 844), true);
  assert.equal(shouldReapplyGarageFraming(16 / 9, 16 / 10), false);
});

test('upgrade bay camera frames front-3/4 (+Z) open hood & car cleanly above bottom tuning cards', () => {
  const engineCam = getUpgradeBayCameraPreset('tuning_engine', 1280 / 800);
  assert.ok(engineCam.position.z > SAVED_GARAGE_CONFIG.upgradeBay.z + 4.0, 'engine bay camera sits on front +Z side of car');
  assert.ok(engineCam.position.y >= 1.9, 'engine bay camera is elevated above open hood');
  assert.ok(engineCam.target.y <= 0.55, 'low target.y keeps car positioned above bottom cards');
  assert.ok(engineCam.target.z > SAVED_GARAGE_CONFIG.upgradeBay.z, 'engine bay target shifts forward into open engine bay');

  const otherCam = getUpgradeBayCameraPreset('tuning_other', 844 / 390);
  assert.ok(otherCam.position.z > SAVED_GARAGE_CONFIG.upgradeBay.z + 4.0, 'other tuning camera sits on front +Z side of car');
  assert.ok(otherCam.target.y <= 0.50, 'low target.y keeps car clear of compact mobile landscape cards');

  const portraitCam = getUpgradeBayCameraPreset('tuning_engine', 390 / 844);
  assert.ok(portraitCam.position.z > engineCam.position.z, 'portrait steps back to fit car width');
});

test('play chase camera clears entire rear of car and asphalt ground in portrait & landscape', () => {
  for (const aspect of [844 / 390, 1440 / 900, 390 / 844]) {
    const fovDeg = computeTargetCameraFov(false, aspect);
    const fovRad = (fovDeg * Math.PI) / 180;
    const dist = getDefaultChaseDistance(aspect, false);
    const { lookTarget, camPos } = computeChaseCameraFraming({
      carX: 0,
      carY: 0,
      carZ: 0,
      camYaw: 0,
      camPitch: DEFAULT_CHASE_PITCH_RAD,
      camDist: dist,
      camMode: 0,
      aspect,
      groundAt: () => 0,
    });

    // Ray angle from camera down to rear bumper (~2.6m behind car center)
    const camToRearZ = camPos.z - 2.6;
    const lookPitchRad = Math.atan2(camPos.y - lookTarget.y, camPos.z - lookTarget.z);
    const bottomRayAngle = lookPitchRad + fovRad * 0.5;
    const bottomYAtRearBumper = camPos.y - camToRearZ * Math.tan(bottomRayAngle);
    assert.ok(
      bottomYAtRearBumper < -0.35,
      `bottom of viewport at rear bumper should sit well below road (got ${bottomYAtRearBumper} for aspect ${aspect})`,
    );
  }
});

test('chase camera supports zooming closer (pinch in) and farther (pinch out) around car', () => {
  const close = computeChaseCameraFraming({
    carX: 10,
    carY: 0,
    carZ: 20,
    camYaw: 0,
    camPitch: DEFAULT_CHASE_PITCH_RAD,
    camDist: 3.4,
    camMode: 0,
    aspect: 16 / 9,
    groundAt: () => 0,
  });
  const far = computeChaseCameraFraming({
    carX: 10,
    carY: 0,
    carZ: 20,
    camYaw: 0,
    camPitch: DEFAULT_CHASE_PITCH_RAD,
    camDist: 14.0,
    camMode: 0,
    aspect: 16 / 9,
    groundAt: () => 0,
  });
  const closeD = Math.hypot(
    close.camPos.x - close.lookTarget.x,
    close.camPos.y - close.lookTarget.y,
    close.camPos.z - close.lookTarget.z,
  );
  const farD = Math.hypot(
    far.camPos.x - far.lookTarget.x,
    far.camPos.y - far.lookTarget.y,
    far.camPos.z - far.lookTarget.z,
  );
  assert.ok(closeD < 4.0, `Expected close zoom < 4.0m, got ${closeD}`);
  assert.ok(farD > 13.0, `Expected far zoom > 13.0m, got ${farD}`);
});

test('chase camera clears terrain crests halfway between car and camera', () => {
  const { camPos } = computeChaseCameraFraming({
    carX: 0,
    carY: 0,
    carZ: 0,
    camYaw: 0,
    camPitch: DEFAULT_CHASE_PITCH_RAD,
    camDist: 8.0,
    camMode: 0,
    aspect: 16 / 9,
    groundAt: (_x, z) => (z >= 2.5 && z <= 5.5 ? 3.2 : 0),
  });
  assert.ok(
    camPos.y >= 3.2 + 0.48,
    `expected camera to clear midpoint crest (3.68m), got ${camPos.y}`,
  );
});

test('clusterExhaustBins extracts real exhaust pipe barrel tips from vertex clusters', () => {
  const pts: Array<{ x: number; y: number; z: number }> = [];

  // Generate synthetic quad exhaust pipes matching BMW M2 CS geometry:
  // Left Outer: x ~ -0.48, Left Inner: x ~ -0.33, Right Inner: x ~ +0.33, Right Outer: x ~ +0.48
  const pipeCenters = [-0.484, -0.335, 0.335, 0.484];
  for (const cx of pipeCenters) {
    for (let theta = 0; theta < Math.PI * 2; theta += Math.PI / 10) {
      for (let z = 2.78; z <= 2.86; z += 0.02) {
        pts.push({
          x: cx + Math.cos(theta) * 0.048,
          y: 0.378 + Math.sin(theta) * 0.048,
          z,
        });
      }
    }
  }

  const clusters = clusterExhaustBins(pts, 0.014);
  assert.equal(clusters.length, 4, `Expected 4 exhaust clusters, got ${clusters.length}`);
  assert.ok(clusters[0].x < -0.42 && clusters[0].x > -0.54, 'Left outer pipe centered');
  assert.ok(clusters[1].x < -0.28 && clusters[1].x > -0.38, 'Left inner pipe centered');
  assert.ok(clusters[2].x > 0.28 && clusters[2].x < 0.38, 'Right inner pipe centered');
  assert.ok(clusters[3].x > 0.42 && clusters[3].x < 0.54, 'Right outer pipe centered');
  for (const c of clusters) {
    assert.ok(c.radius >= 0.035 && c.radius <= 0.075, 'Tailpipe radius within bounds');
    assert.ok(c.zInner < c.zRim, 'zInner is anchored inside the tailpipe barrel');
  }
});


