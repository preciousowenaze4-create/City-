import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getGarageInventoryState,
  getSelectedVehicleSpec,
  getVehicleUpgradeConfig,
  resetVehicleUpgradeCategory,
  toggleFavoriteVinylShape,
  updateVehicleUpgrade,
} from './garageVehicles';
import { VINYL_SHAPES } from './vinylDecalLibrary';

test('exterior customization defaults to BMW M2 CS stock and free zero-cost vinyl library', () => {
  const car = getSelectedVehicleSpec();
  resetVehicleUpgradeCategory(car, 'exterior');

  const upg = getVehicleUpgradeConfig(car);
  assert.equal(upg.exteriorFinish, 'Original');
  assert.equal(upg.exteriorPaintHex, '');
  assert.equal(upg.wheelPaintHex, '');
  assert.equal(upg.caliperPaintHex, '');
  assert.equal(upg.vinyls.length, 0);

  // Vehicle and all vinyl shapes must cost 0 (₦0 / free)
  assert.equal(car.priceCash, 0);
  assert.equal(car.priceCoins, 0);
  assert.ok(VINYL_SHAPES.length >= 16);
  for (const shape of VINYL_SHAPES) {
    assert.ok(shape.id.length > 0 && shape.label.length > 0);
  }
});

test('exterior paint hex, wheel/caliper hex, vinyl layers, and favorites update & reset cleanly', () => {
  const car = getSelectedVehicleSpec();
  updateVehicleUpgrade(car.id, {
    exteriorFinish: 'Metallic',
    exteriorPaintHex: '#B91C1C',
    wheelPaintHex: '#E2E8F0',
    caliperPaintHex: '#22C55E',
    vinyls: [
      {
        id: 'layer_test_1',
        shapeId: VINYL_SHAPES[0].id,
        colorHex: '#FFFFFF',
        side: 'side_both',
        x: 0.15,
        y: -0.04,
        scale: 1.1,
        rotationDeg: 15,
        opacity: 1,
        locked: false,
      },
    ],
  });

  const updated = getVehicleUpgradeConfig(car);
  assert.equal(updated.exteriorFinish, 'Metallic');
  assert.equal(updated.exteriorPaintHex, '#B91C1C');
  assert.equal(updated.wheelPaintHex, '#E2E8F0');
  assert.equal(updated.caliperPaintHex, '#22C55E');
  assert.equal(updated.vinyls.length, 1);
  assert.equal(updated.vinyls[0].side, 'side_both');

  toggleFavoriteVinylShape(VINYL_SHAPES[2].id);
  assert.ok(getGarageInventoryState().favoriteVinylIds.includes(VINYL_SHAPES[2].id));
  toggleFavoriteVinylShape(VINYL_SHAPES[2].id);
  assert.ok(!getGarageInventoryState().favoriteVinylIds.includes(VINYL_SHAPES[2].id));

  resetVehicleUpgradeCategory(car, 'exterior');
  const afterReset = getVehicleUpgradeConfig(car);
  assert.equal(afterReset.exteriorFinish, 'Original');
  assert.equal(afterReset.exteriorPaintHex, '');
  assert.equal(afterReset.wheelPaintHex, '');
  assert.equal(afterReset.caliperPaintHex, '');
  assert.equal(afterReset.vinyls.length, 0);
});
