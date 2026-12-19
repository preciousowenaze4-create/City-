import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  computeCabinSeatSpec,
  computeSteeringWheelSpinRad,
  createAvatarRigController,
  createDriverSecondaryMotionState,
  createSteeringWheelGripAnchors,
  DRIVER_AVATAR_PRESETS,
  getAvatarPresetById,
  normalizeAvatarId,
  STEERING_WHEEL_BONE_REGEX,
  stepDriverSecondaryMotion,
  type DriverSecondaryMotionSnapshot,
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

test('all 6 young casual avatar GLBs and thumbnails exist with no suits/coats and balanced genders', () => {
  assert.equal(DRIVER_AVATAR_PRESETS.length, 6);
  const males = DRIVER_AVATAR_PRESETS.filter((p) => p.gender === 'male');
  const females = DRIVER_AVATAR_PRESETS.filter((p) => p.gender === 'female');
  assert.equal(males.length, 3);
  assert.equal(females.length, 3);

  const forbidden = /\b(suit|coat|blazer|exec|executive|tie|tux|elder|senior|old)\b/i;
  for (const preset of DRIVER_AVATAR_PRESETS) {
    assert.ok(!forbidden.test(preset.id), `Unexpected formal/old id: ${preset.id}`);
    assert.ok(!forbidden.test(preset.label), `Unexpected formal/old label: ${preset.label}`);
    assert.ok(!forbidden.test(preset.role), `Unexpected formal/old role: ${preset.role}`);
    const glbPath = path.resolve('public', preset.modelUrl.replace(/^\//, ''));
    const imgPath = path.resolve('public', preset.thumbnailUrl.replace(/^\//, ''));
    assert.ok(fs.existsSync(glbPath), `Missing avatar GLB: ${glbPath}`);
    assert.ok(fs.existsSync(imgPath), `Missing avatar thumbnail: ${imgPath}`);
    assert.ok(fs.statSync(glbPath).size > 500_000, `Avatar GLB too small: ${glbPath}`);
  }

  // Legacy saved IDs migrate cleanly
  assert.equal(normalizeAvatarId('exec_male'), 'driver_m1');
  assert.equal(getAvatarPresetById('pro_female').id, 'driver_f3');
});

test('standing idle lowers both hands naturally to hip height (not T-pose) for male and female rigs', () => {
  for (const file of [
    'public/models/avatars/driver_m1.glb',
    'public/models/avatars/driver_f1.glb',
    'public/models/avatars/driver_f2.glb',
  ]) {
    const root = buildSkeletonFromGlb(file);
    const rig = createAvatarRigController(root);
    rig.applyStandingIdle(0.5);

    const lHand = new THREE.Vector3();
    const rHand = new THREE.Vector3();
    const lFoot = new THREE.Vector3();
    assert.ok(rig.getBoneModelPosition('LeftHand', lHand));
    assert.ok(rig.getBoneModelPosition('RightHand', rHand));
    assert.ok(rig.getBoneModelPosition('LeftFoot', lFoot));

    assert.ok(lHand.x > 0.12 && lHand.x < 0.38, `${file} LeftHand.x=${lHand.x}`);
    assert.ok(rHand.x < -0.12 && rHand.x > -0.38, `${file} RightHand.x=${rHand.x}`);
    assert.ok(lHand.y > 0.68 && lHand.y < 1.15, `${file} LeftHand.y=${lHand.y}`);
    assert.ok(rHand.y > 0.68 && rHand.y < 1.15, `${file} RightHand.y=${rHand.y}`);
    assert.ok(lFoot.y >= 0.03 && lFoot.y <= 0.2, `${file} LeftFoot.y=${lFoot.y}`);
  }
});

test('steering wheel regex matches BMW/Honda/generic wheels and spins clockwise right (9-oclock UP)', () => {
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

  // Spin right (+spinRight around forward column axis): 9-o'clock goes UP, 3-o'clock goes DOWN
  swBone.quaternion.setFromAxisAngle(colAxis, spinRight);
  chassis.updateMatrixWorld(true);
  const leftTurned = new THREE.Vector3();
  const rightTurned = new THREE.Vector3();
  anchors.computeChassisGrips(chassis, leftTurned, rightTurned);
  assert.ok(
    leftTurned.y > leftNeutral.y + 0.14 && rightTurned.y < rightNeutral.y - 0.14,
    `Right turn expected left UP (${leftTurned.y} vs ${leftNeutral.y}) and right DOWN (${rightTurned.y} vs ${rightNeutral.y})`,
  );
});

test('all 6 avatars lock both palms tightly onto the steering wheel rim across steer angles and suspension jolts', () => {
  const steerAngles = [0, 0.25, 0.52, -0.25, -0.52];
  const tiltRad = 0.36;
  const wheelRadius = 0.19;
  const colAxisAvatar = new THREE.Vector3(0, -Math.sin(tiltRad), Math.cos(tiltRad)).normalize();

  const cases = [
    { name: 'rest', opts: {} },
    { name: 'jolt', opts: { bounceY: -0.05, torsoPitch: -0.18, torsoRoll: -0.16 } },
  ];

  for (const preset of DRIVER_AVATAR_PRESETS) {
    const file = path.resolve('public', preset.modelUrl.replace(/^\//, ''));
    const root = buildSkeletonFromGlb(file);
    const rig = createAvatarRigController(root);
    // Matches computeCabinSeatSpec: hipZ = swZ + 0.30*s, hipY = swY - 0.31*s, scale = 0.85*s
    const wheelCenter = new THREE.Vector3(0, rig.hipsHeightM + 0.31 / 0.85, 0.30 / 0.85);
    const floorY = rig.hipsHeightM - 0.34;

    for (const c of cases) {
      for (const steer of steerAngles) {
        const spin = computeSteeringWheelSpinRad(steer);
        // Avatar faces +Z, +X is left (9 o'clock), -X is right (3 o'clock).
        // Around forward axis (0, -sinT, +cosT), axis x (+1,0,0) = (0, +cosT, +sinT),
        // so +spin moves +X (left) UP (+Y) on right steer (matching chassis RotY(PI)).
        const q = new THREE.Quaternion().setFromAxisAngle(colAxisAvatar, spin);
        const gripL = new THREE.Vector3(wheelRadius, 0, 0).applyQuaternion(q).add(wheelCenter);
        const gripR = new THREE.Vector3(-wheelRadius, 0, 0).applyQuaternion(q).add(wheelCenter);

        rig.applySeatedDrive(steer, 0.2, wheelCenter, wheelRadius, floorY, 0.56, false, {
          gripLeftAvatar: gripL,
          gripRightAvatar: gripR,
          wheelTiltRad: tiltRad,
          ...c.opts,
        });

        const palmL = new THREE.Vector3();
        const palmR = new THREE.Vector3();
        assert.ok(rig.getPalmModelPosition('left', palmL));
        assert.ok(rig.getPalmModelPosition('right', palmR));

        const errL = palmL.distanceTo(gripL);
        const errR = palmR.distanceTo(gripR);
        assert.ok(
          errL < 0.035 && errR < 0.035,
          `${preset.id} [${c.name}] steer=${steer}: palmL err=${errL.toFixed(4)}m, palmR err=${errR.toFixed(4)}m`,
        );

        if (steer >= 0.45 && c.name === 'rest') {
          assert.ok(
            palmL.y > palmR.y + 0.16,
            `${preset.id} right steer should raise left palm (${palmL.y.toFixed(3)} vs ${palmR.y.toFixed(3)})`,
          );
          // Also verify synthetic wheel fallback (when a car has no steering-wheel bone, e.g. Dodge)
          rig.applySeatedDrive(steer, 0.2, wheelCenter, wheelRadius, floorY, 0.56, false);
          rig.getPalmModelPosition('left', palmL);
          rig.getPalmModelPosition('right', palmR);
          assert.ok(
            palmL.y > palmR.y + 0.16,
            `${preset.id} fallback right steer should raise left palm (${palmL.y.toFixed(3)} vs ${palmR.y.toFixed(3)})`,
          );
        }
        if (steer <= -0.45 && c.name === 'rest') {
          assert.ok(
            palmR.y > palmL.y + 0.16,
            `${preset.id} left steer should raise right palm (${palmR.y.toFixed(3)} vs ${palmL.y.toFixed(3)})`,
          );
        }
      }
    }

    // Feet remain inside footwell at rest straight ahead
    rig.applySeatedDrive(0, 0, wheelCenter, wheelRadius, floorY, 0.56, false);
    const lFoot = new THREE.Vector3();
    const rFoot = new THREE.Vector3();
    rig.getBoneModelPosition('LeftFoot', lFoot);
    rig.getBoneModelPosition('RightFoot', rFoot);
    assert.ok(lFoot.z <= 0.62 && rFoot.z <= 0.62, `${preset.id} feet behind firewall`);
    assert.ok(lFoot.y >= floorY - 0.03 && rFoot.y >= floorY - 0.03, `${preset.id} feet above floor`);
  }
});

test('secondary motion spring reacts visibly to bumps and cornering while staying bounded', () => {
  const st = createDriverSecondaryMotionState();
  const out: DriverSecondaryMotionSnapshot = {
    bounceY: 0,
    torsoPitch: 0,
    torsoRoll: 0,
    headPitch: 0,
    headRoll: 0,
    revVibe: 0,
  };

  // Initialize at rest
  stepDriverSecondaryMotion(st, { steerRad: 0, elapsed: 0, chassisBounceY: 0 }, 0.016, out);
  assert.equal(Math.abs(out.bounceY) < 0.01, true);

  // Sharp upward bump + hard cornering
  let maxBounce = 0;
  let maxRoll = 0;
  for (let i = 1; i <= 25; i++) {
    stepDriverSecondaryMotion(
      st,
      {
        steerRad: 0.4,
        elapsed: i * 0.016,
        chassisBounceY: i === 1 ? 0.18 : 0.02,
        shockOffsets: i === 1 ? [0.14, 0.14, 0.1, 0.1] : [0, 0, 0, 0],
        latAccel: 8.5,
        lonAccel: -7.0,
        speedMs: 22,
        isBraking: true,
        rpm01: 0.8,
      },
      0.016,
      out,
    );
    maxBounce = Math.max(maxBounce, Math.abs(out.bounceY));
    maxRoll = Math.max(maxRoll, Math.abs(out.torsoRoll));
    assert.ok(Number.isFinite(out.bounceY) && Math.abs(out.bounceY) <= 0.12);
    assert.ok(Number.isFinite(out.torsoPitch) && Math.abs(out.torsoPitch) <= 0.45);
    assert.ok(Number.isFinite(out.torsoRoll) && Math.abs(out.torsoRoll) <= 0.45);
    assert.ok(Number.isFinite(out.headPitch) && Math.abs(out.headPitch) <= 0.55);
    assert.ok(Number.isFinite(out.headRoll) && Math.abs(out.headRoll) <= 0.55);
  }
  assert.ok(maxBounce > 0.008, `Expected visible bounce response, got ${maxBounce}`);
  assert.ok(maxRoll > 0.025, `Expected visible cornering roll response, got ${maxRoll}`);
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
