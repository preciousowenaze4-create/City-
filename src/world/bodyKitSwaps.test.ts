import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BMW_M2_COMPETITION_BODY_KIT_CATALOG,
  discoverBuiltInBodyKitsFromNodeNames,
  DODGE_HELLCAT_BODY_KIT_CATALOG,
  matchesBodyKitPreset,
  resolveBodyKitNodeStates,
} from './bodyKitSwaps';

test('cars without Upgrade_* or SWAP_* nodes return null (no empty body swap tab)', () => {
  const result = discoverBuiltInBodyKitsFromNodeNames(
    ['RootNode', 'Car_Body', 'Wheel_FL', 'Wheel_FR', 'pivot_doorL', 'pivot_hood'],
    ['Door_Left_Open', 'Hood_Open'],
  );
  assert.equal(result, null);
});

test('Dodge Hellcat 2015 built-in catalog exposes all 10 body swap slots and 31 upgrade parts', () => {
  assert.equal(DODGE_HELLCAT_BODY_KIT_CATALOG.slots.length, 10);
  const slotIds = DODGE_HELLCAT_BODY_KIT_CATALOG.slots.map((s) => s.id);
  assert.deepEqual(slotIds, [
    'hood',
    'front_bumper',
    'rear_bumper',
    'spoiler',
    'exhaust',
    'fenders',
    'fender_vents',
    'side_skirts',
    'face',
    'roof',
  ]);
  const upgradeCount = DODGE_HELLCAT_BODY_KIT_CATALOG.slots.reduce(
    (sum, s) => sum + s.options.filter((o) => o.id !== 'stock').length,
    0,
  );
  assert.equal(upgradeCount, 31);
  const spoiler = DODGE_HELLCAT_BODY_KIT_CATALOG.slots.find((s) => s.id === 'spoiler');
  assert.ok(spoiler);
  assert.deepEqual(
    spoiler.options.map((o) => o.id),
    ['stock', 'carbon_lip', 'ducktail', 'dual_element', 'gt_wing', 'gt3_big_wing'],
  );
  const exhaust = DODGE_HELLCAT_BODY_KIT_CATALOG.slots.find((s) => s.id === 'exhaust');
  assert.ok(exhaust);
  assert.deepEqual(
    exhaust.options.map((o) => o.id),
    ['stock', 'big_bore', 'dual_oval', 'quad_round', 'demon_six_tip'],
  );
  assert.deepEqual(
    DODGE_HELLCAT_BODY_KIT_CATALOG.presets.map((p) => p.id),
    ['stock', 'full_kit'],
  );
});

test('resolveBodyKitNodeStates hides stock panels when upgrade parts are swapped in', () => {
  const state = resolveBodyKitNodeStates(DODGE_HELLCAT_BODY_KIT_CATALOG, {
    front_bumper: 'demon',
    fenders: 'widebody',
    spoiler: 'ducktail',
    hood: 'demon_air_grabber',
    exhaust: 'demon_six_tip',
  });
  assert.ok(state.show.has('Upgrade_FrontEnd_Demon'));
  assert.ok(state.hide.has('Stock_fbump'));
  assert.ok(state.show.has('Upgrade_WideFenders'));
  assert.ok(state.hide.has('Stock_fF_R'));
  assert.ok(state.hide.has('Stock_fF_L'));
  assert.ok(state.hide.has('Stock_fR_R'));
  assert.ok(state.hide.has('Stock_fR_L'));
  assert.ok(state.show.has('Upgrade_Spoiler_Ducktail'));
  assert.ok(state.hide.has('Upgrade_Spoiler_GTWing'));
  assert.ok(state.show.has('Upgrade_Hood_DemonAirGrabber'));
  assert.ok(state.hide.has('Stock_hood'));
  assert.ok(state.show.has('Upgrade_Exhaust_Demon_SixTip'));
  assert.ok(state.hide.has('Stock_exhaust'));
  assert.ok(state.show.has('Stock_rbump'));
  assert.ok(state.hide.has('Upgrade_RearEnd_Aggressive'));
});

test('matchesBodyKitPreset detects stock and full kit cleanly', () => {
  const [stockPreset, fullPreset] = DODGE_HELLCAT_BODY_KIT_CATALOG.presets;
  assert.equal(matchesBodyKitPreset(DODGE_HELLCAT_BODY_KIT_CATALOG, stockPreset, {}), true);
  assert.equal(matchesBodyKitPreset(DODGE_HELLCAT_BODY_KIT_CATALOG, fullPreset, {}), false);
  assert.equal(
    matchesBodyKitPreset(DODGE_HELLCAT_BODY_KIT_CATALOG, fullPreset, fullPreset.selections),
    true,
  );
  // Full kit keeps roof clean (no cargo box slapped on top)
  assert.equal(fullPreset.selections.roof, 'stock');
});

test('BMW M2 Competition (2018) catalog exposes 8 body swap slots, 32 upgrade parts, and widebody + SWAP_* resolution', () => {
  assert.equal(BMW_M2_COMPETITION_BODY_KIT_CATALOG.slots.length, 8);
  const upgradeCount = BMW_M2_COMPETITION_BODY_KIT_CATALOG.slots.reduce(
    (sum, s) => sum + s.options.filter((o) => o.id !== 'stock').length,
    0,
  );
  assert.equal(upgradeCount, 32);

  const [stockPreset, fullPreset] = BMW_M2_COMPETITION_BODY_KIT_CATALOG.presets;
  assert.equal(matchesBodyKitPreset(BMW_M2_COMPETITION_BODY_KIT_CATALOG, stockPreset, {}), true);
  assert.equal(matchesBodyKitPreset(BMW_M2_COMPETITION_BODY_KIT_CATALOG, fullPreset, fullPreset.selections), true);
  assert.equal(fullPreset.selections.roof, 'stock');

  const wide = resolveBodyKitNodeStates(BMW_M2_COMPETITION_BODY_KIT_CATALOG, {
    widebody: 'widebody',
    exhaust: 'carbon_big',
    spoiler: 'ducktail',
  });
  assert.ok(wide.show.has('WIDEBODY_PARTS'));
  assert.ok(wide.show.has('SWAP_EXHAUST_2_CarbonBig'));
  assert.ok(wide.hide.has('SWAP_EXHAUST_0_Normal'));
  assert.ok(wide.show.has('SWAP_WING_2_Ducktail'));
  assert.ok(wide.hide.has('SWAP_WING_0_Normal'));

  const generic = discoverBuiltInBodyKitsFromNodeNames(
    [
      'WIDEBODY_PARTS',
      'SWAP_FRONT_0_Normal',
      'SWAP_FRONT_1_Aero',
      'SWAP_WING_0_Normal',
      'SWAP_WING_1_GTWing',
    ],
    ['Preview_Body_Stock', 'Preview_Body_Widebody', 'Preview_Spoiler_GTWing'],
  );
  assert.ok(generic);
  assert.ok(generic.slots.some((s) => s.id === 'widebody'));
  assert.ok(generic.slots.some((s) => s.id === 'front_bumper'));
  assert.ok(generic.slots.some((s) => s.id === 'spoiler'));
});
