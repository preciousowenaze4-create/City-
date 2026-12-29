import assert from 'node:assert/strict';
import test from 'node:test';
import { CAR_WASH_SITES, getCarWashBayWorldCenter } from '../world/carWashSites.ts';
import { GAS_STATION_SITES } from '../world/gasStationSites.ts';
import { SAVED_GARAGE_CONFIG } from '../world/worldLayout.ts';
import { filterMapWorldRegionData, shouldStripFloatingRoof } from './regionDataFilter.ts';

function rectPoly(cx: number, cz: number, hw: number, hd: number): Array<[number, number]> {
  return [
    [cx - hw, cz - hd],
    [cx + hw, cz - hd],
    [cx + hw, cz + hd],
    [cx - hw, cz + hd],
  ];
}

test('shouldStripFloatingRoof removes low floating roofs and keeps genuine skybridges', () => {
  assert.equal(shouldStripFloatingRoof({ mh: 1.8, h: 6, t: 'commercial' }), true);
  assert.equal(shouldStripFloatingRoof({ mh: 2.5, h: 4.5, t: 'roof' }), true);
  assert.equal(shouldStripFloatingRoof({ mh: 5.5, h: 12, t: 'bridge' }), false);
  assert.equal(shouldStripFloatingRoof({ mh: 0, h: 20, t: 'office' }), false);
});

test('filterMapWorldRegionData clears garage exits, car washes, gas stations, RISE circuit, and road lanes while keeping valid block buildings and skybridges', () => {
  const so = SAVED_GARAGE_CONFIG.spawnOutside;
  const wash = getCarWashBayWorldCenter(CAR_WASH_SITES[0]);
  const gas = GAS_STATION_SITES[0];

  const data = {
    roads: [
      { p: [[0, 0], [100, 0]] as Array<[number, number]>, c: 'primary', l: 4 },
    ],
    buildings: [
      // Blocking garage spawnOutside
      { p: rectPoly(so.x, so.z, 5, 5), h: 12, mh: 0 },
      // Blocking car wash bay
      { p: rectPoly(wash.x, wash.z, 6, 6), h: 10, mh: 0 },
      // Blocking gas station forecourt
      { p: rectPoly(gas.x, gas.z, 6, 6), h: 10, mh: 0 },
      // Inside RISE circuit clear box
      { p: rectPoly(120, 1500, 15, 15), h: 14, mh: 0 },
      // Blocking local drivable road lane
      { p: rectPoly(50, 0, 4, 4), h: 15, mh: 0 },
      // Low floating roof
      { p: rectPoly(250, 250, 8, 8), h: 6, mh: 1.2, t: 'roof' },
      // High skybridge crossing a road -> MUST survive
      { p: rectPoly(50, 0, 6, 12), h: 18, mh: 6.5, t: 'office' },
      // Valid building set well back from road -> MUST survive
      { p: rectPoly(50, 48, 8, 8), h: 22, mh: 0 },
    ],
    trees: [
      [50, 0] as [number, number],
      [so.x, so.z] as [number, number],
      [50, 48] as [number, number],
    ],
    signals: [
      [gas.x, gas.z] as [number, number],
      [350, 350] as [number, number],
    ],
    lamps: [
      [120, 1500] as [number, number],
      [350, 350] as [number, number],
    ],
  };

  const result = filterMapWorldRegionData(data);
  assert.equal(result.removedBuildings, 6);
  assert.equal(data.buildings.length, 2);
  assert.equal(data.buildings[0].mh, 6.5, 'high skybridge should be preserved');
  assert.equal(data.buildings[1].h, 22, 'set-back block building should be preserved');

  assert.equal(data.trees.length, 1);
  assert.deepEqual(data.trees[0], [50, 48]);
  assert.equal(data.signals.length, 1);
  assert.deepEqual(data.signals[0], [350, 350]);
  assert.equal(data.lamps.length, 1);
  assert.deepEqual(data.lamps[0], [350, 350]);
});
