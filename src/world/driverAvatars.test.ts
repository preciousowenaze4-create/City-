import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  computeCabinSeatSpec,
  createAvatarRigController,
  DRIVER_AVATAR_PRESETS,
} from './driverAvatars';

function buildSkeletonFromGlb(filePath: string): THREE.Group {
  const buf = fs.readFileSync(filePath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const nodes: THREE.Object3D[] = gltf.nodes.map((n: {
    name?: string;
    translation?: number[];
    rotation?: number[];
    scale?: number[];
  }) => {
    const o = new THREE.Object3D();
    o.name = n.name || '';
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });
  gltf.nodes.forEach((n: { children?: number[] }, i: number) => {
    (n.children || []).forEach((c) => nodes[i].add(nodes[c]));
  });
  const root = new THREE.Group();
  gltf.scenes[0].nodes.forEach((i: number) => root.add(nodes[i]));
  root.updateMatrixWorld(true);
  return root;
}

test('all 6 human avatar GLBs and thumbnails exist with balanced male/female presets', () => {
  assert.equal(DRIVER_AVATAR_PRESETS.length, 6);
  const males = DRIVER_AVATAR_PRESETS.filter((p) => p.gender === 'male');
  const females = DRIVER_AVATAR_PRESETS.filter((p) => p.gender === 'female');
  assert.equal(males.length, 3);
  assert.equal(females.length, 3);

  for (const preset of DRIVER_AVATAR_PRESETS) {
    const glbPath = path.resolve('public', preset.modelUrl.replace(/^\//, ''));
    const imgPath = path.resolve('public', preset.thumbnailUrl.replace(/^\//, ''));
    assert.ok(fs.existsSync(glbPath), `Missing avatar GLB: ${glbPath}`);
    assert.ok(fs.existsSync(imgPath), `Missing avatar thumbnail: ${imgPath}`);
    assert.ok(fs.statSync(glbPath).size > 500_000, `Avatar GLB too small: ${glbPath}`);
  }
});

test('standing idle lowers both hands naturally to hip height (not T-pose) for male and female rigs', () => {
  for (const file of ['public/models/avatars/exec_male.glb', 'public/models/avatars/exec_female.glb']) {
    const root = buildSkeletonFromGlb(file);
    const rig = createAvatarRigController(root);
    rig.applyStandingIdle(0.5);

    const lHand = new THREE.Vector3();
    const rHand = new THREE.Vector3();
    const lFoot = new THREE.Vector3();
    assert.ok(rig.getBoneModelPosition('LeftHand', lHand));
    assert.ok(rig.getBoneModelPosition('RightHand', rHand));
    assert.ok(rig.getBoneModelPosition('LeftFoot', lFoot));

    // In T-pose hands are at x = ±0.68, y = 1.47; relaxed idle brings them beside the hips
    assert.ok(lHand.x > 0.14 && lHand.x < 0.36, `${file} LeftHand.x=${lHand.x}`);
    assert.ok(rHand.x < -0.14 && rHand.x > -0.36, `${file} RightHand.x=${rHand.x}`);
    assert.ok(lHand.y > 0.72 && lHand.y < 1.12, `${file} LeftHand.y=${lHand.y}`);
    assert.ok(rHand.y > 0.72 && rHand.y < 1.12, `${file} RightHand.y=${rHand.y}`);
    assert.ok(lFoot.y >= 0.04 && lFoot.y <= 0.18, `${file} LeftFoot.y=${lFoot.y}`);
  }
});

test('seated driver grips steering wheel, turns left-hand-up on right steer, and keeps feet inside footwell', () => {
  const root = buildSkeletonFromGlb('public/models/avatars/exec_male.glb');
  const rig = createAvatarRigController(root);
  const wheelCenter = new THREE.Vector3(0, rig.hipsHeightM + 0.34, 0.50);
  const wheelRadius = 0.20;
  const floorY = rig.hipsHeightM - 0.34;

  // Straight ahead
  rig.applySeatedDrive(0, 0, wheelCenter, wheelRadius, floorY, 0.56, false);
  const lStraight = new THREE.Vector3();
  const rStraight = new THREE.Vector3();
  const lFoot = new THREE.Vector3();
  const rFoot = new THREE.Vector3();
  rig.getBoneModelPosition('LeftHand', lStraight);
  rig.getBoneModelPosition('RightHand', rStraight);
  rig.getBoneModelPosition('LeftFoot', lFoot);
  rig.getBoneModelPosition('RightFoot', rFoot);

  assert.ok(Math.abs(lStraight.y - rStraight.y) < 0.06, 'Hands level when steering straight');
  assert.ok(lFoot.z <= 0.62 && rFoot.z <= 0.62, `Feet must stay behind firewall: ${lFoot.z}, ${rFoot.z}`);
  assert.ok(lFoot.y >= floorY - 0.03 && rFoot.y >= floorY - 0.03, 'Feet stay above cabin floor');

  // Steer RIGHT (steerRad > 0): left hand goes UP, right hand goes DOWN
  rig.applySeatedDrive(0.45, 0.2, wheelCenter, wheelRadius, floorY, 0.56, false);
  const lRight = new THREE.Vector3();
  const rRight = new THREE.Vector3();
  rig.getBoneModelPosition('LeftHand', lRight);
  rig.getBoneModelPosition('RightHand', rRight);
  assert.ok(lRight.y > rRight.y + 0.12, `Right turn should raise left hand (${lRight.y}) above right (${rRight.y})`);

  // Steer LEFT (steerRad < 0): right hand goes UP, left hand goes DOWN
  rig.applySeatedDrive(-0.45, 0.4, wheelCenter, wheelRadius, floorY, 0.56, false);
  const lLeft = new THREE.Vector3();
  const rLeft = new THREE.Vector3();
  rig.getBoneModelPosition('LeftHand', lLeft);
  rig.getBoneModelPosition('RightHand', rLeft);
  assert.ok(rLeft.y > lLeft.y + 0.12, `Left turn should raise right hand (${rLeft.y}) above left (${lLeft.y})`);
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
  assert.ok(bmwSeat.hipPos.y + 0.79 * bmwSeat.avatarScale < 1.39 * s, 'Head clears BMW roof');

  const hondaSeat = computeCabinSeatSpec({
    vehicleId: 'honda_civic_type_r_fd2',
    carUnitScale: s,
    chassisMin: new THREE.Vector3(-0.90 * s, 0, -2.25 * s),
    chassisMax: new THREE.Vector3(0.90 * s, 1.43 * s, 2.25 * s),
    steeringWheelLocalPos: new THREE.Vector3(0.356 * s, 0.806 * s, -0.408 * s),
    frontAxleZ: -1.38 * s,
    rearAxleZ: 1.32 * s,
  });
  assert.equal(hondaSeat.isRhd, true);
  assert.ok(hondaSeat.hipPos.y + 0.79 * hondaSeat.avatarScale < 1.43 * s, 'Head clears Honda roof');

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
  assert.ok(dodgeSeat.hipPos.y + 0.79 * dodgeSeat.avatarScale < 1.45 * s, 'Head clears Dodge roof');
});
