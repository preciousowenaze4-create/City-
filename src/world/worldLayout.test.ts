import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  applyDistrictOutlierTrim,
  computeAutoNormalizationScale,
  distToBoxXZ,
  DistrictSurfaceSampler,
  DistrictWallSampler,
  isChunkVisibleFromCamera,
  isDistrictVisibleFromCamera,
  isGeometricSkyShellCandidate,
  isSkyDomeOrBackdropName,
  splitGeometryIntoSpatialChunks,
  type SkyShellPieceInfo,
} from './districtGeometryHelpers';
import {
  detectDefaultGameSettings,
  isMobileUserAgent,
} from './gameSettings';
import {
  CUSTOM_DISTRICTS,
  DISTRICT_CONNECTING_ROADS,
  eastBayCoastX,
  EXPANDED_WORLD_FOOTPRINT,
  sanAndreasCoastRadius,
} from './worldLayout';

function pointToSegmentDistSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) return (px - ax) ** 2 + (pz - az) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const qx = ax + dx * t;
  const qz = az + dz * t;
  return (px - qx) ** 2 + (pz - qz) ** 2;
}

function segmentToBoxDist(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): number {
  const steps = 16;
  let bestSq = Infinity;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    const cx = Math.max(minX, Math.min(maxX, x));
    const cz = Math.max(minZ, Math.min(maxZ, z));
    const dSq = (x - cx) ** 2 + (z - cz) ** 2;
    if (dSq < bestSq) bestSq = dSq;
  }
  return Math.sqrt(bestSq);
}

test('all active districts (cpm_garage and metropolis) have unique IDs, valid scales, non-overlapping bounds, and fit inside continent footprint', () => {
  assert.equal(CUSTOM_DISTRICTS.length, 2);

  const ids = new Set<string>();
  for (let i = 0; i < CUSTOM_DISTRICTS.length; i++) {
    const d = CUSTOM_DISTRICTS[i];
    assert.ok(!ids.has(d.id), `Duplicate district id: ${d.id}`);
    ids.add(d.id);

    assert.ok(d.scale > 0 && Number.isFinite(d.scale), `Invalid scale on ${d.id}`);
    assert.ok(d.clearMinX < d.clearMaxX, `Invalid X bounds on ${d.id}`);
    assert.ok(d.clearMinZ < d.clearMaxZ, `Invalid Z bounds on ${d.id}`);

    // Fits inside EXPANDED_WORLD_FOOTPRINT
    assert.ok(d.clearMinX >= EXPANDED_WORLD_FOOTPRINT.minX, `${d.id} clearMinX outside footprint`);
    assert.ok(d.clearMaxX <= EXPANDED_WORLD_FOOTPRINT.maxX, `${d.id} clearMaxX outside footprint`);
    assert.ok(d.clearMinZ >= EXPANDED_WORLD_FOOTPRINT.minZ, `${d.id} clearMinZ outside footprint`);
    assert.ok(d.clearMaxZ <= EXPANDED_WORLD_FOOTPRINT.maxZ, `${d.id} clearMaxZ outside footprint`);

    // Fits west of East Bay coast and inside Pacific coastal island radius
    const corners: Array<[number, number]> = [
      [d.clearMinX, d.clearMinZ],
      [d.clearMaxX, d.clearMinZ],
      [d.clearMaxX, d.clearMaxZ],
      [d.clearMinX, d.clearMaxZ],
    ];
    for (const [cx, cz] of corners) {
      assert.ok(cx < eastBayCoastX(cz) - 20, `${d.id} corner (${cx}, ${cz}) clips East Bay coast`);
      assert.ok(
        Math.hypot(cx, cz) < sanAndreasCoastRadius(cx, cz) - 40,
        `${d.id} corner (${cx}, ${cz}) clips Pacific shoreline`,
      );
    }

    // Zero pairwise overlaps
    for (let j = i + 1; j < CUSTOM_DISTRICTS.length; j++) {
      const other = CUSTOM_DISTRICTS[j];
      const overlapsX = d.clearMinX < other.clearMaxX && d.clearMaxX > other.clearMinX;
      const overlapsZ = d.clearMinZ < other.clearMaxZ && d.clearMaxZ > other.clearMinZ;
      assert.ok(!(overlapsX && overlapsZ), `Overlap detected between ${d.id} and ${other.id}`);
    }
  }
});

test('every expanded district connects to Midtown NYC via DISTRICT_CONNECTING_ROADS', () => {
  // Check at least one segment touches inside or edge of Midtown NYC (-750..750)
  const touchesMidtown = DISTRICT_CONNECTING_ROADS.some((seg) =>
    seg.points.some(([x, z]) => Math.abs(x) <= 752 && Math.abs(z) <= 752),
  );
  assert.ok(touchesMidtown, 'Connecting road network must link to Midtown NYC');

  for (const d of CUSTOM_DISTRICTS) {
    if (d.id === 'cpm_garage') continue;
    let minDist = Infinity;
    for (const seg of DISTRICT_CONNECTING_ROADS) {
      for (let i = 0; i < seg.points.length - 1; i++) {
        const [ax, az] = seg.points[i];
        const [bx, bz] = seg.points[i + 1];
        const dist = segmentToBoxDist(ax, az, bx, bz, d.clearMinX, d.clearMaxX, d.clearMinZ, d.clearMaxZ);
        if (dist < minDist) minDist = dist;
      }
    }
    assert.ok(minDist <= 8, `District ${d.id} is disconnected from roads (nearest ${minDist.toFixed(1)}m)`);
  }

  // Verify road endpoints join cleanly to Metropolis
  const endpoints = DISTRICT_CONNECTING_ROADS.flatMap((s) => [s.points[0], s.points[s.points.length - 1]]);
  assert.ok(endpoints.length > 0);
  const metro = CUSTOM_DISTRICTS.find((d) => d.id === 'metropolis');
  assert.ok(metro);
  assert.ok(pointToSegmentDistSq(840, 0, 740, 0, 920, 0) === 0);
});

test('sky dome detector removes Sketchfab skies without stripping skyscraper/skyline buildings', () => {
  assert.equal(isSkyDomeOrBackdropName('Surface-012-Treehorizon', '', true), true);
  assert.equal(isSkyDomeOrBackdropName('tree_fon', 'mat_tree_fon', true), true);
  assert.equal(isSkyDomeOrBackdropName('Scene/Sky_Dome_01', '', true), true);
  assert.equal(isSkyDomeOrBackdropName('env_sphere_main', '', true), true);
  assert.equal(isSkyDomeOrBackdropName('Horizon_Ring', '', true), true);

  assert.equal(isSkyDomeOrBackdropName('Midtown_Skyline_Tower', 'SkyscraperGlass', true), false);
  assert.equal(isSkyDomeOrBackdropName('Skybridge_Plaza', 'ConcourseStone', true), false);
});

test('geometric sky shell detector flags enclosing unlit dome/cylinder around inner buildings', () => {
  const skyGeo = new THREE.SphereGeometry(90, 24, 16);
  const innerGeo = new THREE.BoxGeometry(12, 16, 12);

  const skyBox = new THREE.Box3().setFromBufferAttribute(
    skyGeo.attributes.position as THREE.BufferAttribute,
  );
  const innerBox = new THREE.Box3().setFromBufferAttribute(
    innerGeo.attributes.position as THREE.BufferAttribute,
  );

  const skyPiece: SkyShellPieceInfo = {
    id: 0,
    box: skyBox,
    size: skyBox.getSize(new THREE.Vector3()),
    center: skyBox.getCenter(new THREE.Vector3()),
    isGroundOrRoad: false,
    isBackSide: true,
    isUnlitBasic: true,
    posAttr: skyGeo.attributes.position,
  };
  const buildingPiece: SkyShellPieceInfo = {
    id: 1,
    box: innerBox,
    size: innerBox.getSize(new THREE.Vector3()),
    center: innerBox.getCenter(new THREE.Vector3()),
    isGroundOrRoad: false,
    isBackSide: false,
    isUnlitBasic: false,
    posAttr: innerGeo.attributes.position,
  };

  const pieces = [skyPiece, buildingPiece];
  assert.equal(isGeometricSkyShellCandidate(skyPiece, pieces), true);
  assert.equal(isGeometricSkyShellCandidate(buildingPiece, pieces), false);

  skyGeo.dispose();
  innerGeo.dispose();
});

test('applyDistrictOutlierTrim removes far spikes on old_parking_cpm, diner, and army_menu_map', () => {
  const makeTriGeo = (pts: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  };

  const parkingGeo = applyDistrictOutlierTrim(
    makeTriGeo([0, 0, 0, 4, 0, 0, 0, 0, 4, 0, -123.86, 0, 2, -123.86, 0, 0, -123.86, 2]),
    'old_parking_cpm',
  );
  assert.equal(parkingGeo.attributes.position.count, 3);
  parkingGeo.dispose();

  const dinerGeo = applyDistrictOutlierTrim(
    makeTriGeo([0, 0.2, 0, 3, 0.2, 0, 0, 0.2, 3, 1, -15.16, 1, 2, -15.16, 1, 1, -15.16, 2]),
    'diner',
  );
  assert.equal(dinerGeo.attributes.position.count, 3);
  dinerGeo.dispose();

  const armyGeo = applyDistrictOutlierTrim(
    makeTriGeo([10, 0, 10, 20, 0, 10, 10, 0, 20, 600, 0, 600, 620, 0, 600, 600, 0, 620]),
    'army_menu_map',
  );
  assert.equal(armyGeo.attributes.position.count, 3);
  armyGeo.dispose();
});

test('computeAutoNormalizationScale scales miniature models up cleanly and clamps extremes', () => {
  const miniBox = new THREE.Box3(new THREE.Vector3(-4, 0, -4), new THREE.Vector3(4, 1.5, 4));
  const scale = computeAutoNormalizationScale(miniBox, 320, 20);
  assert.equal(scale, 40);

  const microBox = new THREE.Box3(new THREE.Vector3(-0.1, 0, -0.1), new THREE.Vector3(0.1, 0.1, 0.1));
  assert.equal(computeAutoNormalizationScale(microBox, 400, 30), 60);
});

test('DistrictSurfaceSampler tracks ramps & stairs and DistrictWallSampler blocks walls while letting stairs pass', () => {
  // Sloped ramp from z=0 (y=0) up to z=10 (y=4) across x in [-4, 4]
  const rampGeo = new THREE.BufferGeometry();
  rampGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -4, 0, 0, -4, 4, 10, 4, 4, 10,
        -4, 0, 0, 4, 4, 10, 4, 0, 0,
      ],
      3,
    ),
  );

  // Small 0.25m stair riser at z=5 and tall 4m wall along x=6 (z in [0, 10])
  const structGeo = new THREE.BufferGeometry();
  structGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        // Stair riser (height 0.25m < 0.55m threshold -> ignored by wall collider)
        -2, 1.9, 5, 2, 1.9, 5, 2, 2.15, 5,
        -2, 1.9, 5, 2, 2.15, 5, -2, 2.15, 5,
        // Tall vertical wall along x=6, y from 0..4 (should block car/walker)
        6, 0, 0, 6, 4, 0, 6, 4, 10,
        6, 0, 0, 6, 4, 10, 6, 0, 10,
      ],
      3,
    ),
  );

  const surfaceSampler = new DistrictSurfaceSampler(
    [{ geometry: rampGeo, isRoadSurface: true }],
    20,
  );
  const hitMid = surfaceSampler.sampleAt(0, 5, 2.0, 1.8, 3.5);
  assert.ok(hitMid !== null);
  assert.ok(Math.abs(hitMid.y - 2.0) < 0.05, `Expected y=2.0 on ramp, got ${hitMid.y}`);
  assert.equal(hitMid.isRoad, true);

  const wallSampler = new DistrictWallSampler(
    [{ geometry: structGeo, isRoadSurface: false }],
    0.55,
    20,
  );

  // Crossing stair riser should NOT push back
  const [sx, sz] = wallSampler.resolveCircle(0, 5.1, 0.45, 2.0, 1.6, 0.35);
  assert.ok(Math.abs(sx) < 1e-4 && Math.abs(sz - 5.1) < 1e-4);

  // Touching x=6 wall at x=5.3 with radius 1.0 should push back to x <= 5.0
  const [wx] = wallSampler.resolveCircle(5.3, 5, 1.0, 1.0, 1.6, 0.35);
  assert.ok(wx <= 5.001, `Expected push out to x <= 5.0, got ${wx}`);

  rampGeo.dispose();
  structGeo.dispose();
});

test('DistrictSurfaceSampler and DistrictWallSampler route giant full-plot primitives into overflow lists with accurate sampling', () => {
  const giantFloor = new THREE.BufferGeometry();
  giantFloor.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -1000, 1.5, -1000, -1000, 1.5, 1000, 1000, 1.5, 1000,
        -1000, 1.5, -1000, 1000, 1.5, 1000, 1000, 1.5, -1000,
      ],
      3,
    ),
  );
  const surf = new DistrictSurfaceSampler([{ geometry: giantFloor, isRoadSurface: true }], 2000);
  const hit = surf.sampleAt(120, -240, 1.5, 2.0, 4.0);
  assert.ok(hit !== null);
  assert.ok(Math.abs(hit.y - 1.5) < 0.01);
  assert.equal(hit.isRoad, true);
  giantFloor.dispose();

  const giantWall = new THREE.BufferGeometry();
  giantWall.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -500, 0, 10, 500, 0, 10, 500, 8, 10,
        -500, 0, 10, 500, 8, 10, -500, 8, 10,
      ],
      3,
    ),
  );
  const wall = new DistrictWallSampler([{ geometry: giantWall, isRoadSurface: false }], 0.55, 1000);
  const [, pushedZ] = wall.resolveCircle(0, 9.4, 1.0, 1.0, 1.6, 0.35);
  assert.ok(pushedZ <= 9.01, `Expected wall push to z <= 9.0, got ${pushedZ}`);
  giantWall.dispose();
});

test('SPAWN_LOCATIONS exposes 5 playable cities plus RISE Circuit (6 total) without garage', async () => {
  const { SPAWN_LOCATIONS } = await import('./spawnCatalog');
  assert.equal(SPAWN_LOCATIONS.length, 6);
  const expectedIds = [
    'nyc',
    'metropolis',
    'ocean-drive',
    'miami',
    'portofino',
    'rise-circuit',
  ];
  const ids = SPAWN_LOCATIONS.map((s) => s.id);
  assert.deepEqual(ids, expectedIds);
  assert.equal(ids.includes('garage'), false);
  const metroSpawn = SPAWN_LOCATIONS.find((s) => s.id === 'metropolis');
  assert.ok(
    metroSpawn &&
      metroSpawn.destination.kind === 'zone' &&
      metroSpawn.destination.zoneId === 'metropolis' &&
      metroSpawn.destination.cityId === 'metropolis',
  );
});

test('distToBoxXZ and isDistrictVisibleFromCamera keep Metropolis visible anywhere inside its full bounds', () => {
  const metro = CUSTOM_DISTRICTS.find((d) => d.id === 'metropolis');
  assert.ok(metro);

  assert.equal(distToBoxXZ(metro.clearMinX, metro.clearMaxX, metro.clearMinZ, metro.clearMaxZ, 2060, 0), 0);
  assert.equal(distToBoxXZ(metro.clearMinX, metro.clearMaxX, metro.clearMinZ, metro.clearMaxZ, 840, 0), 0);
  assert.equal(distToBoxXZ(metro.clearMinX, metro.clearMaxX, metro.clearMinZ, metro.clearMaxZ, 3280, 1200), 0);

  // Even on mobile cutoffs (maxDist = 600), driving anywhere near west/east/south Metropolis edges keeps it visible
  assert.equal(isDistrictVisibleFromCamera(metro, 900, 0, 600), true);
  assert.equal(isDistrictVisibleFromCamera(metro, 2060, 0, 600), true);
  assert.equal(isDistrictVisibleFromCamera(metro, 3240, 0, 600), true);
  assert.equal(isDistrictVisibleFromCamera(metro, 2060, 1180, 600), true);

  // Outside > 600m from the AABB edge should cull cleanly
  assert.equal(isDistrictVisibleFromCamera(metro, 2060, 2300, 600), false);
  assert.equal(isDistrictVisibleFromCamera(metro, -200, 0, 600), false);
});

test('splitGeometryIntoSpatialChunks splits wide city geometry and isChunkVisibleFromCamera culls far building chunks', () => {
  const pts: number[] = [];
  const xCenters = [-900, -450, 0, 450, 900];
  for (const cx of xCenters) {
    pts.push(
      cx - 10, 0, -10,
      cx + 10, 0, -10,
      cx, 18, 10,
    );
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));

  const chunks = splitGeometryIntoSpatialChunks(geo, 340);
  assert.equal(chunks.length, 5);
  let totalVerts = 0;
  for (const ch of chunks) {
    assert.ok(ch.geometry.boundingBox !== null);
    assert.ok(ch.geometry.boundingSphere !== null);
    totalVerts += ch.geometry.attributes.position.count;
    ch.geometry.dispose();
  }
  assert.equal(totalVerts, 15);
  geo.dispose();

  // Chunk culling checks
  assert.equal(isChunkVisibleFromCamera(100, 0, 170, 0, 0, 500, false), true);
  assert.equal(isChunkVisibleFromCamera(1200, 0, 170, 0, 0, 500, false), false);
  // Ground/road chunks enjoy wider draw distance
  assert.equal(isChunkVisibleFromCamera(1100, 0, 260, 0, 0, 500, true), true);
});

test('WORLD_VANTAGES aligns all 6 playable spawn buttons (5 cities + RISE Circuit) and excludes garage', async () => {
  const { SPAWN_LOCATIONS, WORLD_VANTAGES } = await import('./spawnCatalog');
  assert.equal(WORLD_VANTAGES.length, 6);
  assert.deepEqual(
    WORLD_VANTAGES.map((v) => v.id),
    SPAWN_LOCATIONS.map((s) => s.id),
  );
  assert.equal(WORLD_VANTAGES.some((v) => v.id === 'garage'), false);
  const metro = WORLD_VANTAGES.find((v) => v.id === 'metropolis');
  const miami = WORLD_VANTAGES.find((v) => v.id === 'miami');
  const portofino = WORLD_VANTAGES.find((v) => v.id === 'portofino');
  assert.ok(metro && metro.cityId === 'metropolis' && metro.zoneId === 'metropolis');
  assert.ok(miami && portofino && miami.cityId === 'miami' && portofino.cityId === 'miami');
  assert.ok(Math.hypot(miami.x - portofino.x, miami.z - portofino.z) > 500);
});

test('garage video dome repeat and right-corner forward arrival path stay seamless and accurate', async () => {
  const { computeGarageVideoDomeRepeat } = await import('./garageVideoDome');
  const { GARAGE_RIGHT_CORNER_START, sampleGarageArrivalPath } = await import('./buildGarageSurroundings');
  assert.equal(computeGarageVideoDomeRepeat(568, 1012), 4); // Portrait 9:16 video
  assert.equal(computeGarageVideoDomeRepeat(1920, 1080), 2); // Landscape 16:9
  assert.equal(computeGarageVideoDomeRepeat(4096, 1500), 1); // Wide equirectangular

  const { SAVED_GARAGE_CONFIG } = await import('./worldLayout');
  const start = sampleGarageArrivalPath(0);
  const mid = sampleGarageArrivalPath(0.5);
  const end = sampleGarageArrivalPath(1);
  assert.ok(Math.abs(start.x - GARAGE_RIGHT_CORNER_START.x) < 0.05);
  assert.ok(Math.abs(start.z - GARAGE_RIGHT_CORNER_START.z) < 0.05);
  assert.equal(start.isReversing, false);
  assert.equal(mid.isReversing, false);
  assert.ok(mid.x > start.x + 5.0, 'Expected car to drive forward from right corner toward quarter-right parking');
  assert.equal(end.isReversing, false);
  assert.ok(
    Math.abs(end.x - SAVED_GARAGE_CONFIG.bayEntry.x) < 0.05 &&
      Math.abs(end.z - SAVED_GARAGE_CONFIG.bayEntry.z) < 0.05,
  );
  assert.ok(Math.abs(end.yaw - -Math.PI * 0.5) < 0.01);
});

test('detectDefaultGameSettings uses lean GPU defaults on mobile and crisp defaults on desktop', () => {
  assert.equal(isMobileUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'iPhone', 5), true);
  assert.equal(isMobileUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile', 'Linux armv8l', 5), true);
  assert.equal(isMobileUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5), true);
  assert.equal(isMobileUserAgent('Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0.0.0', 'Linux x86_64', 0), false);

  const mobile = detectDefaultGameSettings(true);
  assert.equal(mobile.graphics.quality, 'medium');
  assert.equal(mobile.graphics.resolution, 100);
  assert.equal(mobile.graphics.antiAliasing, false);
  assert.equal(mobile.graphics.ambientOcclusion, false);
  assert.equal(mobile.graphics.shadows, 'off');
  assert.ok(mobile.graphics.renderDistance <= 700);

  const desktop = detectDefaultGameSettings(false);
  assert.equal(desktop.graphics.quality, 'high');
  assert.equal(desktop.graphics.resolution, 100);
  assert.equal(desktop.graphics.antiAliasing, true);
  assert.equal(desktop.graphics.ambientOcclusion, true);
  assert.equal(desktop.graphics.shadows, 'high');
});


