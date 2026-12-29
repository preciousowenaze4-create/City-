import test from 'node:test';
import assert from 'node:assert/strict';
import {
  discoverBuiltInBodyKitsFromNodeNames,
  DODGE_HELLCAT_BODY_KIT_CATALOG,
  matchesBodyKitPreset,
  resolveBodyKitNodeStates,
} from './bodyKitSwaps';

test('cars without Upgrade_* nodes return null (no empty body swap tab)', () => {
  const result = discoverBuiltInBodyKitsFromNodeNames(
    ['RootNode', 'Car_Body', 'Wheel_FL', 'Wheel_FR', 'pivot_doorL', 'pivot_hood'],
    ['Door_Left_Open', 'Hood_Open'],
  );
  assert.equal(result, null);
});

test('Dodge Hellcat built-in catalog exposes all 8 animated body swap slots and Stock/Full Kit presets', () => {
  assert.equal(DODGE_HELLCAT_BODY_KIT_CATALOG.slots.length, 8);
  const slotIds = DODGE_HELLCAT_BODY_KIT_CATALOG.slots.map((s) => s.id);
  assert.deepEqual(slotIds, [
    'front_bumper',
    'rear_bumper',
    'fenders',
    'side_skirts',
    'spoiler',
    'hood',
    'face',
    'roof',
  ]);
  const spoiler = DODGE_HELLCAT_BODY_KIT_CATALOG.slots.find((s) => s.id === 'spoiler');
  assert.ok(spoiler);
  assert.deepEqual(
    spoiler.options.map((o) => o.id),
    ['stock', 'ducktail', 'gt_wing'],
  );
  assert.deepEqual(
    DODGE_HELLCAT_BODY_KIT_CATALOG.presets.map((p) => p.id),
    ['stock', 'full_kit'],
  );
});

test('resolveBodyKitNodeStates hides stock panels when upgrade parts are swapped in', () => {
  const state = resolveBodyKitNodeStates(DODGE_HELLCAT_BODY_KIT_CATALOG, {
    front_bumper: 'aggressive',
    fenders: 'widebody',
    spoiler: 'ducktail',
    hood: 'power_bulge',
  });
  assert.ok(state.show.has('Upgrade_FrontBumper_Aggressive'));
  assert.ok(state.hide.has('Stock_fbump'));
  assert.ok(state.show.has('Upgrade_WideFenders'));
  assert.ok(state.hide.has('Stock_fF_R'));
  assert.ok(state.hide.has('Stock_fF_L'));
  assert.ok(state.hide.has('Stock_fR_R'));
  assert.ok(state.hide.has('Stock_fR_L'));
  assert.ok(state.show.has('Upgrade_Spoiler_Ducktail'));
  assert.ok(state.hide.has('Upgrade_Spoiler_GTWing'));
  assert.ok(state.show.has('Upgrade_Hood_PowerBulge'));
  assert.ok(state.hide.has('Stock_hood'));
  assert.ok(state.show.has('Stock_rbump'));
  assert.ok(state.hide.has('Upgrade_RearBumper_Aggressive'));
});

test('matchesBodyKitPreset detects stock and full kit cleanly', () => {
  const [stockPreset, fullPreset] = DODGE_HELLCAT_BODY_KIT_CATALOG.presets;
  assert.equal(matchesBodyKitPreset(DODGE_HELLCAT_BODY_KIT_CATALOG, stockPreset, {}), true);
  assert.equal(matchesBodyKitPreset(DODGE_HELLCAT_BODY_KIT_CATALOG, fullPreset, {}), false);
  assert.equal(
    matchesBodyKitPreset(DODGE_HELLCAT_BODY_KIT_CATALOG, fullPreset, fullPreset.selections),
    true,
  );
});
