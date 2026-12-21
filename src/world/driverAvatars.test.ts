import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  computeCabinSeatSpec,
  computeSteeringWheelSpinRad,
  createSteeringWheelGripAnchors,
  DRIVER_AVATAR_PRESETS,
  getAvatarPresetById,
  normalizeAvatarId,
  STEERING_WHEEL_BONE_REGEX,
} from './driverAvatars';
import {
  createDefaultModularConfig,
  MODULAR_BAGS,
  MODULAR_BOTTOMS,
  MODULAR_GLASSES,
  MODULAR_HAIR_PRESETS,
  MODULAR_HATS,
  MODULAR_SHOES,
  MODULAR_TOPS,
} from './modularCatalog';

test('modular 53-bone driver presets are paired male/female and normalize legacy avatar IDs cleanly', () => {
  assert.equal(DRIVER_AVATAR_PRESETS.length, 2);
  assert.equal(DRIVER_AVATAR_PRESETS[0].gender, 'male');
  assert.equal(DRIVER_AVATAR_PRESETS[1].gender, 'female');
  assert.ok(DRIVER_AVATAR_PRESETS[0].thumbnailUrl.startsWith('data:image/svg+xml'));
  assert.ok(DRIVER_AVATAR_PRESETS[1].thumbnailUrl.startsWith('data:image/svg+xml'));

  // Any legacy IDs map onto modular male/female 53-bone presets without fallback meshes
  assert.equal(normalizeAvatarId('male_adult_08'), 'modular_male_01');
  assert.equal(normalizeAvatarId('driver_m1'), 'modular_male_01');
  assert.equal(normalizeAvatarId('sports_female_02'), 'modular_female_01');
  assert.equal(getAvatarPresetById('female_adult_12').id, 'modular_female_01');
});

test('modular catalog includes curated male/female clothing, hair, and wearable GLB accessories', () => {
  const defMale = createDefaultModularConfig('male');
  const defFemale = createDefaultModularConfig('female');
  assert.equal(defMale.sex, 'male');
  assert.equal(defFemale.sex, 'female');
  assert.ok(MODULAR_HAIR_PRESETS.length >= 9);
  assert.ok(MODULAR_TOPS.length >= 6);
  assert.ok(MODULAR_BOTTOMS.length >= 6);
  assert.ok(MODULAR_SHOES.length >= 4);
  assert.ok(MODULAR_HATS.length >= 5);
  assert.ok(MODULAR_GLASSES.length >= 4);
  assert.ok(MODULAR_BAGS.length >= 4);

  // Female-tailored bottoms include skirts/shorts tagged for female avatars
  assert.ok(MODULAR_BOTTOMS.some((b) => b.gender === 'f'));
  assert.ok(MODULAR_TOPS.some((t) => t.gender === 'f' || t.gender === 'unisex'));
});

test('steering wheel regex matches BMW/Honda/generic wheels and grip anchors rotate with wheel spin', () => {
  assert.ok(STEERING_WHEEL_BONE_REGEX.test('Animate_Steering_Wheel_21'));
  assert.ok(STEERING_WHEEL_BONE_REGEX.test('SteeringWheel_Spin'));
  assert.ok(STEERING_WHEEL_BONE_REGEX.test('steering_wheel'));

  const spinRight = computeSteeringWheelSpinRad(0.45);
  assert.ok(spinRight > 0.8 && spinRight <= 1.48, `Expected positive spin, got ${spinRight}`);
  assert.equal(computeSteeringWheelSpinRad(-0.45), -spinRight);

  const chassis = new THREE.Group();
  const swBone = new THREE.Object3D();
  swBone.position.set(-0.52, 1.24, -0.26);
  chassis.add(swBone);

  const colAxis = new THREE.Vector3(0, -0.381, -0.925).normalize();
  const anchors = createSteeringWheelGripAnchors({
    steeringWheelBone: swBone,
    chassisGroup: chassis,
    wheelCenterChassis: swBone.position.clone(),
    columnAxisChassis: colAxis,
    rimRadiusChassis: 0.24,
  });

  const leftNeutral = new THREE.Vector3();
  const rightNeutral = new THREE.Vector3();
  anchors.computeChassisGrips(chassis, leftNeutral, rightNeutral);
  assert.ok(leftNeutral.x < rightNeutral.x - 0.4, '9-oclock grip is on car left (-X)');
  assert.ok(Math.abs(leftNeutral.y - rightNeutral.y) < 1e-4);

  swBone.quaternion.setFromAxisAngle(colAxis, spinRight);
  chassis.updateMatrixWorld(true);
  const leftTurned = new THREE.Vector3();
  const rightTurned = new THREE.Vector3();
  anchors.computeChassisGrips(chassis, leftTurned, rightTurned);
  assert.ok(leftTurned.y > leftNeutral.y + 0.14 && rightTurned.y < rightNeutral.y - 0.14);
});

test('computeCabinSeatSpec detects LHD BMW/Dodge and RHD Honda and keeps head below roof', () => {
  const s = 1.42;
  const bmwSeat = computeCabinSeatSpec({
    vehicleId: 'bmw_m2_cs_2026',
    carUnitScale: s,
    chassisMin: new THREE.Vector3(-0.95 * s, 0, -2.25 * s),
    chassisMax: new THREE.Vector3(0.95 * s, 1.39 * s, 2.25 * s),
    steeringWheelLocalPos: new THREE.Vector3(-0.375 * s, 0.879 * s, -0.188 * s),
    frontAxleZ: -1.39 * s,
    rearAxleZ: 1.35 * s,
  });
  assert.equal(bmwSeat.isRhd, false);
  assert.ok(bmwSeat.hipPos.y + 0.79 * bmwSeat.avatarScale < 1.39 * s);

  const hondaSeat = computeCabinSeatSpec({
    vehicleId: 'honda_civic_type_r_fd2',
    carUnitScale: s,
    chassisMin: new THREE.Vector3(-0.9 * s, 0, -2.25 * s),
    chassisMax: new THREE.Vector3(0.9 * s, 1.43 * s, 2.25 * s),
    steeringWheelLocalPos: new THREE.Vector3(0.356 * s, 0.806 * s, -0.408 * s),
    frontAxleZ: -1.38 * s,
    rearAxleZ: 1.32 * s,
  });
  assert.equal(hondaSeat.isRhd, true);
  assert.ok(hondaSeat.hipPos.y + 0.79 * hondaSeat.avatarScale < 1.43 * s);

  const dodgeSeat = computeCabinSeatSpec({
    vehicleId: 'dodge_challenger_srt_demon_2018',
    carUnitScale: s,
    chassisMin: new THREE.Vector3(-0.99 * s, 0, -2.5 * s),
    chassisMax: new THREE.Vector3(0.99 * s, 1.45 * s, 2.5 * s),
    steeringWheelLocalPos: null,
    frontAxleZ: -1.39 * s,
    rearAxleZ: 1.55 * s,
  });
  assert.equal(dodgeSeat.isRhd, false);
  assert.ok(dodgeSeat.hipPos.y + 0.79 * dodgeSeat.avatarScale < 1.45 * s);
});
