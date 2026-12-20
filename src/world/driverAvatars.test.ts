import test from 'node:test';
import assert from 'node:assert/strict';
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
  wrapPedForDriverRig,
  type DriverSecondaryMotionSnapshot,
} from './driverAvatars';
import {
  CLIP_FRAME_BYTES,
  CLIP_STRIDE_INT16,
  REMOTE_PEDS_BASE,
  resolveSixPersonLineup,
  sampleBinaryClipFrame,
  type PedClipMeta,
  type PedIndexData,
} from './pedAssetLibrary';

function buildSyntheticBip01Rig(): THREE.Group {
  const root = new THREE.Group();
  const make = (name: string, parent: THREE.Object3D, pos: [number, number, number]) => {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(pos[0], pos[1], pos[2]);
    parent.add(o);
    return o;
  };
  const pelvis = make('Bip01 Pelvis', root, [0, 0.896, 0]);
  const spine = make('Bip01 Spine', pelvis, [0, 0.12, 0]);
  const spine1 = make('Bip01 Spine1', spine, [0, 0.14, 0]);
  const spine2 = make('Bip01 Spine2', spine1, [0, 0.15, 0]);
  const neck = make('Bip01 Neck', spine2, [0, 0.16, 0]);
  make('Bip01 Head', neck, [0, 0.12, 0]);

  const lClav = make('Bip01 L Clavicle', spine2, [-0.08, 0.12, 0]);
  const lUpper = make('Bip01 L UpperArm', lClav, [-0.12, 0, 0]);
  const lFore = make('Bip01 L Forearm', lUpper, [-0.26, -0.02, 0]);
  const lHand = make('Bip01 L Hand', lFore, [-0.24, -0.02, 0]);
  make('Bip01 L Finger1', lHand, [-0.06, -0.04, -0.02]);

  const rClav = make('Bip01 R Clavicle', spine2, [0.08, 0.12, 0]);
  const rUpper = make('Bip01 R UpperArm', rClav, [0.12, 0, 0]);
  const rFore = make('Bip01 R Forearm', rUpper, [0.26, -0.02, 0]);
  const rHand = make('Bip01 R Hand', rFore, [0.24, -0.02, 0]);
  make('Bip01 R Finger1', rHand, [0.06, -0.04, -0.02]);

  const lThigh = make('Bip01 L Thigh', pelvis, [-0.10, -0.05, 0]);
  const lCalf = make('Bip01 L Calf', lThigh, [0, -0.41, 0]);
  const lFoot = make('Bip01 L Foot', lCalf, [0, -0.39, 0]);
  make('Bip01 L Toe0', lFoot, [0, -0.04, -0.14]);

  const rThigh = make('Bip01 R Thigh', pelvis, [0.10, -0.05, 0]);
  const rCalf = make('Bip01 R Calf', rThigh, [0, -0.41, 0]);
  const rFoot = make('Bip01 R Foot', rCalf, [0, -0.39, 0]);
  make('Bip01 R Toe0', rFoot, [0, -0.04, -0.14]);

  root.updateMatrixWorld(true);
  return root;
}

test('default 6-person presets are balanced (3 men / 3 women), unique, and use real ped base URL', () => {
  assert.equal(DRIVER_AVATAR_PRESETS.length, 6);
  const males = DRIVER_AVATAR_PRESETS.filter((p) => p.gender === 'male');
  const females = DRIVER_AVATAR_PRESETS.filter((p) => p.gender === 'female');
  assert.equal(males.length, 3);
  assert.equal(females.length, 3);

  const uniqueIds = new Set(DRIVER_AVATAR_PRESETS.map((p) => p.id));
  assert.equal(uniqueIds.size, 6);

  for (const preset of DRIVER_AVATAR_PRESETS) {
    assert.ok(preset.modelUrl.startsWith(REMOTE_PEDS_BASE));
    assert.ok(preset.modelUrl.endsWith(`${preset.id}.glb`));
    assert.ok(preset.thumbnailUrl.startsWith('data:image/svg+xml'));
  }

  // Legacy saved IDs migrate cleanly; valid swapped ped IDs are preserved
  assert.equal(normalizeAvatarId('driver_m1'), 'male_adult_08');
  assert.equal(normalizeAvatarId('exec_male'), 'male_adult_08');
  assert.equal(getAvatarPresetById('pro_female').id, 'female_adult_01');
  assert.equal(normalizeAvatarId('business_male_02'), 'business_male_02');
});

test('resolveSixPersonLineup enforces 3 unique men + 3 unique women, skips missing IDs, and swaps males while keeping women locked', () => {
  const sampleIndex: PedIndexData = {
    avatars: [
      { id: 'male_adult_08', g: 'm', h: 1.826, hip: 0.896 },
      { id: 'sports_male_04', g: 'm', h: 1.81, hip: 0.89 },
      { id: 'male_adult_01', g: 'm', h: 1.8, hip: 0.88 },
      { id: 'male_adult_02', g: 'm', h: 1.79, hip: 0.88 },
      { id: 'business_male_01', g: 'm', h: 1.83, hip: 0.9 },
      { id: 'business_male_02', g: 'm', h: 1.81, hip: 0.89 },
      { id: 'sports_female_02', g: 'f', h: 1.737, hip: 0.928 },
      { id: 'female_adult_12', g: 'f', h: 1.727, hip: 0.924 },
      { id: 'female_adult_01', g: 'f', h: 1.72, hip: 0.91 },
      { id: 'female_adult_02', g: 'f', h: 1.71, hip: 0.9 },
    ],
  };

  const base = resolveSixPersonLineup(sampleIndex, 0);
  assert.equal(base.males.length, 3);
  assert.equal(base.females.length, 3);
  assert.equal(new Set(base.ordered.map((s) => s.id)).size, 6);
  // sports_male_01, sports_male_02, female_adult_16 are absent from sampleIndex
  assert.deepEqual(base.missingRequested, ['sports_male_01', 'sports_male_02', 'female_adult_16']);
  assert.equal(base.males[0], 'male_adult_08');
  assert.equal(base.females[0], 'sports_female_02');
  assert.equal(base.females[1], 'female_adult_12');

  const swapped = resolveSixPersonLineup(sampleIndex, 3);
  assert.equal(swapped.males.length, 3);
  assert.equal(swapped.females.length, 3);
  assert.deepEqual(swapped.females, base.females, 'Women must remain locked during Swap Males');
  assert.notDeepEqual(swapped.males, base.males, 'Males must cycle on Swap Males');
  assert.equal(new Set(swapped.ordered.map((s) => s.id)).size, 6);
});

test('sampleBinaryClipFrame decodes 139 Int16LE stride (278 bytes/frame) with mm->m pelvis and normalized slerpQuaternions', () => {
  assert.equal(CLIP_STRIDE_INT16, 139);
  assert.equal(CLIP_FRAME_BYTES, 278);

  const bones = 34;
  const buf = new Int16Array(CLIP_STRIDE_INT16 * 2);
  // Frame 0: pelvis at [0, 895, 0] mm, identity quat on bone 0
  buf[0] = 0;
  buf[1] = 895;
  buf[2] = 0;
  buf[3 + 0] = 0;
  buf[3 + 1] = 0;
  buf[3 + 2] = 0;
  buf[3 + 3] = 32767;

  // Frame 1: pelvis at [0, 915, 0] mm, 90deg Y rotation on bone 0
  const half = Math.round(Math.SQRT1_2 * 32767);
  buf[CLIP_STRIDE_INT16 + 1] = 915;
  buf[CLIP_STRIDE_INT16 + 3 + 1] = half;
  buf[CLIP_STRIDE_INT16 + 3 + 3] = half;

  const meta: PedClipMeta = {
    g: 'm',
    fps: 10,
    loop: true,
    frames: 2,
    dur: 0.2,
    off: 0,
  };
  const outPos = new THREE.Vector3();
  const outQuats = Array.from({ length: bones }, () => new THREE.Quaternion());
  const ok = sampleBinaryClipFrame(
    buf,
    meta,
    0.05, // halfway between frame 0 and frame 1
    bones,
    outPos,
    outQuats,
    new THREE.Quaternion(),
    new THREE.Quaternion(),
  );
  assert.equal(ok, true);
  assert.ok(Math.abs(outPos.y - 0.905) < 0.002, `Expected ~0.905m, got ${outPos.y}`);
  assert.ok(Math.abs(outQuats[0].length() - 1) < 1e-4, 'Sampled quaternion must stay normalized');
  assert.ok(outQuats[0].y > 0.3 && outQuats[0].y < 0.45, `Expected ~45deg slerp y, got ${outQuats[0].y}`);
});

test('Bip01 rig wraps native -Z forward into +Z driver space and binds sanitized bone names', () => {
  const bip = buildSyntheticBip01Rig();
  const wrapped = wrapPedForDriverRig(bip);
  assert.equal(bip.rotation.y, Math.PI);

  const rig = createAvatarRigController(wrapped);
  assert.ok(rig.hipsHeightM > 0.8 && rig.hipsHeightM < 1.0);
  assert.ok(rig.heightM > 1.65 && rig.heightM < 1.95);

  rig.applyStandingIdle(0.4);
  const lHand = new THREE.Vector3();
  const rHand = new THREE.Vector3();
  const lFoot = new THREE.Vector3();
  assert.ok(rig.getBoneModelPosition('LeftHand', lHand));
  assert.ok(rig.getBoneModelPosition('RightHand', rHand));
  assert.ok(rig.getBoneModelPosition('LeftFoot', lFoot));
  assert.ok(lHand.x > 0 && rHand.x < 0, 'Wrapper maps Bip01 L hand to +X and R hand to -X');
  assert.ok(lFoot.y >= 0 && lFoot.y < 0.25);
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

  swBone.quaternion.setFromAxisAngle(colAxis, spinRight);
  chassis.updateMatrixWorld(true);
  const leftTurned = new THREE.Vector3();
  const rightTurned = new THREE.Vector3();
  anchors.computeChassisGrips(chassis, leftTurned, rightTurned);
  assert.ok(leftTurned.y > leftNeutral.y + 0.14 && rightTurned.y < rightNeutral.y - 0.14);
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

  stepDriverSecondaryMotion(st, { steerRad: 0, elapsed: 0, chassisBounceY: 0 }, 0.016, out);
  assert.equal(Math.abs(out.bounceY) < 0.01, true);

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
  assert.ok(maxBounce > 0.008);
  assert.ok(maxRoll > 0.025);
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

test('driver hands never flip behind shoulder plane even under extreme rim target', () => {
  const bip = buildSyntheticBip01Rig();
  const wrapped = wrapPedForDriverRig(bip);
  const rig = createAvatarRigController(wrapped);
  const wheelCenter = new THREE.Vector3(0, rig.hipsHeightM + 0.30, 0.36);

  rig.applySeatedDrive(0.85, 0.2, wheelCenter, 0.19, rig.hipsHeightM - 0.28, 0.52, false, {
    gripLeftAvatar: new THREE.Vector3(0.35, rig.hipsHeightM + 0.32, -0.35), // deliberately behind torso
    gripRightAvatar: new THREE.Vector3(-0.35, rig.hipsHeightM + 0.32, -0.35),
    isRhd: false,
  });

  const lSh = new THREE.Vector3();
  const rSh = new THREE.Vector3();
  const lHand = new THREE.Vector3();
  const rHand = new THREE.Vector3();
  assert.ok(rig.getBoneModelPosition('LeftShoulder', lSh));
  assert.ok(rig.getBoneModelPosition('RightShoulder', rSh));
  assert.ok(rig.getBoneModelPosition('LeftHand', lHand));
  assert.ok(rig.getBoneModelPosition('RightHand', rHand));
  assert.ok(lHand.z > lSh.z + 0.08, `Left hand must stay in front of shoulder: ${lHand.z} vs ${lSh.z}`);
  assert.ok(rHand.z > rSh.z + 0.08, `Right hand must stay in front of shoulder: ${rHand.z} vs ${rSh.z}`);
});

test('gear-shift reach moves cabin-side hand toward console shifter (right on LHD, left on RHD)', () => {
  const bipL = buildSyntheticBip01Rig();
  const rigL = createAvatarRigController(wrapPedForDriverRig(bipL));
  const wheelCenter = new THREE.Vector3(0, rigL.hipsHeightM + 0.30, 0.36);
  const rBase = new THREE.Vector3();
  const rShift = new THREE.Vector3();
  const lBase = new THREE.Vector3();
  const lShift = new THREE.Vector3();

  rigL.applySeatedDrive(0, 0.2, wheelCenter, 0.19, rigL.hipsHeightM - 0.28, 0.52, false, {
    isRhd: false,
    shiftProgress: 0,
  });
  rigL.getBoneModelPosition('RightHand', rBase);
  rigL.getBoneModelPosition('LeftHand', lBase);

  rigL.applySeatedDrive(0, 0.2, wheelCenter, 0.19, rigL.hipsHeightM - 0.28, 0.52, false, {
    isRhd: false,
    shiftProgress: 1,
  });
  rigL.getBoneModelPosition('RightHand', rShift);
  rigL.getBoneModelPosition('LeftHand', lShift);
  assert.ok(rShift.distanceTo(rBase) > 0.12, 'LHD right hand must reach for console shifter');
  assert.ok(lShift.distanceTo(lBase) < 0.03, 'LHD left hand stays on steering rim');

  // RHD: left hand shifts
  rigL.applySeatedDrive(0, 0.2, wheelCenter, 0.19, rigL.hipsHeightM - 0.28, 0.52, false, {
    isRhd: true,
    shiftProgress: 0,
  });
  rigL.getBoneModelPosition('LeftHand', lBase);
  rigL.getBoneModelPosition('RightHand', rBase);

  rigL.applySeatedDrive(0, 0.2, wheelCenter, 0.19, rigL.hipsHeightM - 0.28, 0.52, false, {
    isRhd: true,
    shiftProgress: 1,
  });
  rigL.getBoneModelPosition('LeftHand', lShift);
  rigL.getBoneModelPosition('RightHand', rShift);
  assert.ok(lShift.distanceTo(lBase) > 0.12, 'RHD left hand must reach for console shifter');
  assert.ok(rShift.distanceTo(rBase) < 0.03, 'RHD right hand stays on steering rim');
});

test('applySeatedPassenger rests hands naturally on lap and feet forward in footwell', () => {
  const bip = buildSyntheticBip01Rig();
  const rig = createAvatarRigController(wrapPedForDriverRig(bip));
  const floorY = rig.hipsHeightM - 0.28;
  rig.applySeatedPassenger(0.5, floorY, 0.52);

  const lHand = new THREE.Vector3();
  const rHand = new THREE.Vector3();
  const lFoot = new THREE.Vector3();
  assert.ok(rig.getBoneModelPosition('LeftHand', lHand));
  assert.ok(rig.getBoneModelPosition('RightHand', rHand));
  assert.ok(rig.getBoneModelPosition('LeftFoot', lFoot));
  assert.ok(lHand.z > 0.14 && rHand.z > 0.14, 'Passenger hands rest forward over thighs/lap');
  assert.ok(lHand.y < rig.hipsHeightM + 0.24 && rHand.y < rig.hipsHeightM + 0.24);
  assert.ok(lFoot.z > 0.25 && lFoot.y >= floorY - 0.05);
});

test('wardrobe catalog contains real 3D GLB wearables with zero fake prices, 53 heads, and black-to-fair skin tones', async () => {
  const cat = await import('./wardrobeCatalog');
  const total = cat.getTotalWardrobeItemCount();
  assert.ok(total >= 140, `Expected >= 140 curated real items/swatches, got ${total}`);
  assert.equal(cat.PED_HEAD_CATALOG.length - 1, 53, 'All 53 real scanned Bip01 heads included');
  assert.ok(
    cat.SKIN_TONE_PRESETS.some((s) => s.group === 'black' && s.targetLuma <= 0.2),
    'Includes deep black / ebony skin tones',
  );
  // Every hat, glasses, bag, mask/headphones, and shoe item must reference a verified real 3D .glb/.gltf model
  for (const physicalCat of ['hats', 'glasses', 'masks', 'bags', 'shoes'] as const) {
    for (const item of cat.WARDROBE_CATALOG[physicalCat]) {
      if (item.id === 'none') continue;
      assert.ok(item.model && item.model.url.length > 10, `${item.id} must have a real 3D model URL`);
    }
  }
  assert.ok(
    cat.WARDROBE_CATALOG.shoes.some((s) => s.shoeLeftModel && s.shoeRightModel),
    'Includes paired left/right sneaker meshes',
  );
  for (const list of Object.values(cat.WARDROBE_CATALOG)) {
    for (const item of list) {
      assert.equal(item.price, 0, `Wardrobe item ${item.id} must have zero fake price`);
    }
  }
});

test('real 3D GLB wearables align accurately onto male_adult_08 and sports_female_02 Bip01 landmarks', async () => {
  (globalThis as any).self = globalThis;
  (globalThis as any).ProgressEvent = class { constructor(public type: string) {} };
  (globalThis as any).createImageBitmap = async () => ({ width: 2, height: 2, close() {} });

  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js');
  const { buildAlignedWearableFromGltf, computeExactWorldVertexBounds } = await import('./wearableAssetLoader');
  const { measureAndTagPedGeometry, placeWearableIntoMount } = await import('./wardrobeRig');
  const cat = await import('./wardrobeCatalog');

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  const loadPed = async (url: string, gender: 'm' | 'f') => {
    const res = await fetch(url);
    assert.ok(res.ok, `Fetch ped ${url}`);
    const gltf = await loader.parseAsync(await res.arrayBuffer(), '');
    gltf.scene.updateMatrixWorld(true);
    let sm: THREE.SkinnedMesh | null = null;
    gltf.scene.traverse((o: any) => {
      if (o.isSkinnedMesh && !sm && !/LOD[12]/i.test(o.name || '')) sm = o;
    });
    assert.ok(sm);
    const anchors = measureAndTagPedGeometry(sm!, gender);
    return { sm: sm!, anchors };
  };

  const loadAsset = async (url: string) => {
    const res = await fetch(url);
    assert.ok(res.ok, `Fetch asset ${url}`);
    return url.endsWith('.gltf')
      ? loader.parseAsync(await res.text(), url.slice(0, url.lastIndexOf('/') + 1))
      : loader.parseAsync(await res.arrayBuffer(), '');
  };

  const male = await loadPed('https://raw.githubusercontent.com/Aarymanv/hillbomb-sf/main/public/assets/peds/male_adult_08.glb', 'm');
  const female = await loadPed('https://raw.githubusercontent.com/Aarymanv/hillbomb-sf/main/public/assets/peds/sports_female_02.glb', 'f');

  const glasses = cat.getWardrobeItem('glasses', 'gls_khronos_obsidian');
  const motoHelm = cat.getWardrobeItem('hats', 'hat_moto_agv');
  const schoolBag = cat.getWardrobeItem('bags', 'bag_school_navy');
  const converse = cat.getWardrobeItem('shoes', 'shoe_converse_hi');

  const [glsGltf, helmGltf, bagGltf, shoeGltf] = await Promise.all([
    loadAsset(glasses.model!.url),
    loadAsset(motoHelm.model!.url),
    loadAsset(schoolBag.model!.url),
    loadAsset(converse.model!.url),
  ]);

  for (const ped of [male, female]) {
    const mount = new THREE.Group();

    // 1. Glasses sit slightly forward of noseTipZ, eye height matches, ear-span ~skullWidth
    const aGls = buildAlignedWearableFromGltf(glsGltf, glasses.model!);
    const gGls = placeWearableIntoMount(mount, aGls, 'glasses', glasses, ped.anchors);
    const bGls = computeExactWorldVertexBounds(gGls);
    assert.ok(bGls.min.z < ped.anchors.noseTipZ, 'Glasses lenses must sit forward of noseTipZ');
    assert.ok(bGls.max.z > ped.anchors.noseTipZ + 0.08, 'Glasses temples must reach back toward ears');
    assert.ok(bGls.min.y < ped.anchors.eyeY && bGls.max.y > ped.anchors.eyeY, 'Glasses lenses cover eyeY');
    mount.remove(gGls);

    // 2. Moto Helmet sits cleanly over crown & chin without dropping below chest
    const aHlm = buildAlignedWearableFromGltf(helmGltf, motoHelm.model!);
    const gHlm = placeWearableIntoMount(mount, aHlm, 'hats', motoHelm, ped.anchors);
    const bHlm = computeExactWorldVertexBounds(gHlm);
    assert.ok(bHlm.max.y > ped.anchors.crownY, 'Helmet shell clears top of skull crownY');
    assert.ok(bHlm.min.y > ped.anchors.headPivotY - 0.12, 'Helmet jaw stays above upper chest');
    mount.remove(gHlm);

    // 3. School Backpack sits flush behind chestBackZ with compact real backpack size (<= 0.35m wide)
    const aBag = buildAlignedWearableFromGltf(bagGltf, schoolBag.model!);
    const gBag = placeWearableIntoMount(mount, aBag, 'bags', schoolBag, ped.anchors);
    const bBag = computeExactWorldVertexBounds(gBag);
    const bagSz = bBag.getSize(new THREE.Vector3());
    assert.ok(bagSz.x <= 0.34, `Backpack width too large: ${bagSz.x}`);
    assert.ok(bBag.max.z > ped.anchors.chestBackZ + 0.08, 'Backpack body protrudes behind back');
    assert.ok(bBag.max.y <= ped.anchors.torsoTopY + 0.03, 'Backpack top sits below neck');
    mount.remove(gBag);

    // 4. Converse Hi-Tops sit centered on Left & Right feet at floor y >= -0.01
    const aShoeL = buildAlignedWearableFromGltf(shoeGltf, converse.shoeLeftModel!);
    const gShoeL = placeWearableIntoMount(mount, aShoeL, 'shoes', converse, ped.anchors, true);
    const bShoeL = computeExactWorldVertexBounds(gShoeL);
    const lCt = bShoeL.getCenter(new THREE.Vector3());
    assert.ok(Math.abs(bShoeL.min.y) < 0.02, `Left shoe floor alignment off: minY=${bShoeL.min.y}`);
    assert.ok(lCt.distanceTo(ped.anchors.lFootBox.center) < 0.05, 'Left shoe centered over left foot');
    mount.remove(gShoeL);
  }
});



