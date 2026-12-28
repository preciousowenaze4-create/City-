import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRoadNavGraph,
  classifyBuildingPinCategory,
  computeRoadRoute,
  createDefaultMapFilters,
  formatNavDistance,
  landmarkGroupToFilter,
  MAP_FILTER_ITEMS,
  trimRouteToCar,
} from './mapNavigation';
import {
  buildMetropolisMapGrid,
  CAR_WASH_FOOTPRINTS,
  GAS_STATION_FOOTPRINTS,
  getGarageMapFootprint,
} from './mapShapes';
import { DISTRICT_CONNECTING_ROADS } from './worldLayout';

test('formatNavDistance formats meters and kilometers cleanly', () => {
  assert.equal(formatNavDistance(0), '0 M');
  assert.equal(formatNavDistance(462), '460 M');
  assert.equal(formatNavDistance(995), '995 M');
  assert.equal(formatNavDistance(1000), '1.0 KM');
  assert.equal(formatNavDistance(1420), '1.4 KM');
});

test('MAP_FILTER_ITEMS contains only real app categories with defaults enabled', () => {
  const defaults = createDefaultMapFilters();
  assert.equal(MAP_FILTER_ITEMS.length, 10);
  for (const item of MAP_FILTER_ITEMS) {
    assert.equal(defaults[item.id], true, `${item.id} should default to true`);
  }
  assert.equal(landmarkGroupToFilter('fuel'), 'fuel');
  assert.equal(landmarkGroupToFilter('garage'), 'garage');
  assert.equal(landmarkGroupToFilter('commercial'), 'shop');
  assert.equal(landmarkGroupToFilter('tower'), 'civic');
  assert.equal(classifyBuildingPinCategory('hotel', 20).group, 'hotel');
  assert.equal(classifyBuildingPinCategory('apartments', 18).group, 'residential');
  assert.equal(classifyBuildingPinCategory('library', 12).group, 'civic');
});

test('GAS_STATION_FOOTPRINTS matches all 3 gas station models with exact bay counts', () => {
  assert.equal(GAS_STATION_FOOTPRINTS.length, 3);
  const byId = new Map(GAS_STATION_FOOTPRINTS.map((g) => [g.id, g]));
  assert.equal(byId.get('hwy95_plaza')?.bays.length, 6);
  assert.equal(byId.get('ocean_causeway')?.bays.length, 4);
  assert.equal(byId.get('metropolis_hub')?.bays.length, 8);
  assert.equal(byId.get('metropolis_hub')?.tanks.length, 4);
  for (const gs of GAS_STATION_FOOTPRINTS) {
    assert.ok(gs.canopy.w > 10 && gs.canopy.d > 5);
    assert.ok(gs.pad.w > gs.canopy.w);
  }
});

test('getGarageMapFootprint includes apron, shell, and 3 bay markers', () => {
  const gf = getGarageMapFootprint();
  assert.equal(gf.bays.length, 3);
  assert.ok(gf.building.w > 20 && gf.building.d > 15);
  assert.ok(gf.lot.w > gf.building.w);
});

test('CAR_WASH_FOOTPRINTS includes all 6 car washes with tunnel, doors, brushes, buildings, and roads', () => {
  assert.equal(CAR_WASH_FOOTPRINTS.length, 6);
  for (const cw of CAR_WASH_FOOTPRINTS) {
    assert.ok(cw.name.length > 0 && cw.shortLabel.length > 0);
    assert.ok(cw.pad.w >= 60 && cw.pad.d >= 60);
    assert.ok(cw.tunnel.w >= 10 && cw.tunnel.d >= 13);
    assert.equal(cw.doors.length, 2);
    assert.equal(cw.brushes.length, 3);
    assert.ok(cw.sideBuildings.length >= 2);
    assert.ok(cw.roadWidth >= 12);
    assert.ok(Number.isFinite(cw.bayX) && Number.isFinite(cw.bayZ));
  }
});

test('buildMetropolisMapGrid creates street grid and building silhouettes within bounds', () => {
  const grid = buildMetropolisMapGrid();
  assert.equal(grid.roads.length, 14);
  assert.ok(grid.buildings.length >= 36);
  for (const pts of grid.roads) {
    for (const [x, z] of pts) {
      assert.ok(x >= 900 && x <= 3240, `road x=${x} out of bounds`);
      assert.ok(z >= -1140 && z <= 1140, `road z=${z} out of bounds`);
    }
  }
});

test('buildRoadNavGraph and computeRoadRoute follow L-shaped road network and bridges', () => {
  const roads: Array<Array<[number, number]>> = [
    [
      [0, 0],
      [200, 0],
      [200, 200],
    ],
    [
      [0, 0],
      [0, 200],
    ],
  ];
  const classes = ['primary', 'residential'];
  const graph = buildRoadNavGraph(roads, classes);
  const route = computeRoadRoute(graph, 0, 0, 200, 200, 'Corner Station');

  assert.equal(route.label, 'Corner Station');
  assert.ok(route.points.length >= 3, 'route should bend through the road corner');
  assert.ok(Math.abs(route.totalDistM - 400) < 10, `expected ~400m route, got ${route.totalDistM}`);
  const cornerHit = route.points.some(([x, z]) => Math.abs(x - 200) < 5 && Math.abs(z) < 5);
  assert.equal(cornerHit, true, 'route must pass through road corner (200,0)');
});

test('Midtown NYC East 47th connects directly into Metropolis Central Expressway and grid', () => {
  const metro = buildMetropolisMapGrid();
  const bridge = DISTRICT_CONNECTING_ROADS[0];
  assert.ok(bridge.points[0][0] === 750 && bridge.points[0][1] === 27);
  const allRoads = [
    bridge.points as Array<[number, number]>,
    ...metro.roads,
  ];
  const allClasses = [bridge.roadClass, ...metro.roadClasses];
  const graph = buildRoadNavGraph(allRoads, allClasses);
  const route = computeRoadRoute(graph, 750, 27, 2060, 0, 'Metropolis');
  assert.ok(route.points.length >= 4, 'route should follow bridge + Metropolis grid');
  assert.ok(route.totalDistM > 1200 && route.totalDistM < 1800, `unexpected dist ${route.totalDistM}`);
});

test('trimRouteToCar shortens route as car drives and clears on arrival', () => {
  const route = {
    destX: 300,
    destZ: 0,
    label: 'Fuel Plaza',
    points: [
      [0, 0],
      [150, 0],
      [300, 0],
    ] as Array<[number, number]>,
    totalDistM: 300,
  };
  const mid = trimRouteToCar(route, 150, 0);
  assert.equal(mid.arrived, false);
  assert.ok(Math.abs(mid.remainingM - 150) < 2);

  const arrived = trimRouteToCar(route, 290, 5);
  assert.equal(arrived.arrived, true);
  assert.equal(arrived.points.length, 0);
  assert.equal(arrived.remainingM, 0);
});

test('unified world-map atlas.json contains all 6 connected cities, buildings, roads, and RISE GP track', async () => {
  const fs = await import('node:fs');
  const atlas = JSON.parse(fs.readFileSync('public/world-map/atlas.json', 'utf8')) as {
    v: number;
    oceanDriveX: number;
    buildings: Array<Array<[number, number]>>;
    majorRoads: Array<Array<[number, number]>>;
    minorRoads: Array<Array<[number, number]>>;
    trackLines: Array<Array<[number, number]>>;
    pitLines: Array<Array<[number, number]>>;
    landmarks?: Array<{ name: string; x: number; z: number; district: string; group: string }>;
  };
  assert.equal(atlas.v, 1);
  assert.equal(atlas.oceanDriveX, -1680);
  assert.ok(atlas.buildings.length > 4000, `expected >4000 buildings, got ${atlas.buildings.length}`);
  assert.ok(
    atlas.majorRoads.length + atlas.minorRoads.length > 800,
    'expected >800 unified road segments across all 6 cities',
  );
  assert.equal(atlas.trackLines.length, 1);
  assert.ok(atlas.trackLines[0].length > 200, 'RISE GP track loop should be detailed');
  assert.equal(atlas.pitLines.length, 1);
  assert.ok(atlas.pitLines[0].length > 20, 'RISE GP pit lane should be present');
  assert.ok(Array.isArray(atlas.landmarks) && atlas.landmarks.length >= 100, 'expected >=100 global landmarks in atlas');
  const lmDistricts = new Set(atlas.landmarks.map((l) => l.district));
  for (const required of ['nyc', 'metropolis', 'ocean-drive', 'miami', 'rise_gp', 'fuel', 'wash']) {
    assert.ok(lmDistricts.has(required), `atlas landmarks missing district "${required}"`);
  }

  const pts = atlas.buildings.flat();
  const minX = Math.min(...pts.map((p) => p[0]));
  const maxX = Math.max(...pts.map((p) => p[0]));
  const minZ = Math.min(...pts.map((p) => p[1]));
  const maxZ = Math.max(...pts.map((p) => p[1]));
  assert.ok(minX < -1600, `Ocean Drive buildings missing (minX=${minX})`);
  assert.ok(maxX > 3000, `Metropolis buildings missing (maxX=${maxX})`);
  assert.ok(minZ < -3000, `Miami Beach buildings missing (minZ=${minZ})`);
  assert.ok(maxZ > 900, `Midtown NYC buildings missing (maxZ=${maxZ})`);

  const trackZ = atlas.trackLines[0].map((p) => p[1]);
  assert.ok(Math.min(...trackZ) > 1000 && Math.max(...trackZ) > 2000, 'RISE GP track positioned south of NYC');
});
