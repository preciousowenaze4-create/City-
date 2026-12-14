import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeChaseCameraFraming,
  computeTargetCameraFov,
  DEFAULT_CHASE_PITCH_RAD,
  getDefaultChaseDistance,
  getGarageShowcaseView,
  isLandscapeAspect,
  shouldReapplyGarageFraming,
} from './cameraFraming';

test('aspect orientation detection works for portrait vs landscape', () => {
  assert.equal(isLandscapeAspect(390 / 844), false);
  assert.equal(isLandscapeAspect(844 / 390), true);
  assert.equal(isLandscapeAspect(1440 / 900), true);
});

test('portrait garage preserves 78 deg showcase FOV and closer view', () => {
  const portraitAspect = 390 / 844;
  assert.equal(computeTargetCameraFov(true, portraitAspect), 78);
  const view = getGarageShowcaseView(0, portraitAspect);
  assert.equal(view.position.z, 172.5);
  assert.equal(view.target.y, 1.02);
});

test('landscape garage uses wider FOV and clean bollard-free twin-bay framing', () => {
  const phoneLandscape = 844 / 390;
  const desktopLandscape = 1440 / 900;
  assert.equal(computeTargetCameraFov(true, phoneLandscape), 55);
  assert.equal(computeTargetCameraFov(true, desktopLandscape), 53);

  const lView = getGarageShowcaseView(0, phoneLandscape);
  assert.ok(lView.position.z >= 171.0, 'landscape camera sits ahead of foreground bollards/curb');
  const lDist = Math.hypot(
    lView.position.x - lView.target.x,
    lView.position.z - lView.target.z,
  );

  // Verify the car floor (y=0.256), garage bay lintel (y~4.8), and both bays stay cleanly in frame
  const vFovRad = (computeTargetCameraFov(true, phoneLandscape) * Math.PI) / 180;
  const halfSpanAtCar = lDist * Math.tan(vFovRad * 0.5);
  const halfHorizAtCar = halfSpanAtCar * phoneLandscape;
  const bottomVisibleY = lView.target.y - halfSpanAtCar;
  const topVisibleY = lView.target.y + halfSpanAtCar;
  assert.ok(bottomVisibleY < -2.0, `concrete apron must remain visible below car, got ${bottomVisibleY}`);
  assert.ok(topVisibleY > 5.0, `garage lintel must remain visible above car, got ${topVisibleY}`);
  assert.ok(halfHorizAtCar > 10.5, `both bays + bush must fit horizontally, got ${halfHorizAtCar}`);
});

test('shouldReapplyGarageFraming detects portrait <-> landscape switches cleanly', () => {
  assert.equal(shouldReapplyGarageFraming(390 / 844, 844 / 390), true);
  assert.equal(shouldReapplyGarageFraming(844 / 390, 390 / 844), true);
  assert.equal(shouldReapplyGarageFraming(16 / 9, 16 / 10), false);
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
