import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  acquireGarageVehicle,
  addCustomVehicleByUrl,
  ENGINE_SWAP_CATALOG,
  getCatalogVehicles,
  getEffectiveVehicleSpecs,
  getGarageInventoryState,
  getOwnedVehicles,
  getSelectedVehicleSpec,
  getVehicleUpgradeConfig,
  OTHER_UPGRADE_CATALOG,
  removeOwnedVehicle,
  resetVehicleUpgradeCategory,
  resolveRealWorldCarSpecs,
  selectOwnedVehicle,
  toggleFavoriteVinylShape,
  updateVehicleUpgrade,
} from './garageVehicles';
import {
  COUNTRY_FLAGS,
  filterStickers,
  findDecalDefinition,
  STICKER_CATALOG,
  VINYL_SHAPES,
} from './vinylDecalLibrary';
import { getWheelSpecById, WHEEL_CATALOG } from './wheelCatalog';
import { computeWorkshopSideCameraDistance } from './cameraFraming';

test('workshop side-profile camera distance fits car clearly inside booth bounds across desktop and phone', () => {
  const desktopDist = computeWorkshopSideCameraDistance(1440 / 900, 53);
  const mobileLandscapeDist = computeWorkshopSideCameraDistance(844 / 390, 55);
  const portraitDist = computeWorkshopSideCameraDistance(390 / 844, 78);

  assert.ok(desktopDist >= 4.75 && desktopDist <= 7.8);
  assert.ok(mobileLandscapeDist >= 4.75 && mobileLandscapeDist <= 7.8);
  assert.ok(portraitDist >= desktopDist && portraitDist <= 9.8);
});

test('exterior customization defaults to BMW M2 CS stock and free zero-cost catalogs', () => {
  const car = getSelectedVehicleSpec();
  resetVehicleUpgradeCategory(car, 'exterior');

  const upg = getVehicleUpgradeConfig(car);
  assert.equal(upg.exteriorFinish, 'Original');
  assert.equal(upg.exteriorPaintHex, '');
  assert.equal(upg.windowPaintHex, '');
  assert.equal(upg.wheelPaintHex, '');
  assert.equal(upg.wheelStyleId, 'stock');
  assert.equal(upg.wheelSizeFront, 1);
  assert.equal(upg.wheelSizeRear, 1);
  assert.equal(upg.rimSizeFront, 1);
  assert.equal(upg.rimSizeRear, 1);
  assert.equal(upg.wheelWidthFront, 1);
  assert.equal(upg.wheelWidthRear, 1);
  assert.equal(upg.caliperPaintHex, '');
  assert.equal(upg.vinyls.length, 0);

  // Vehicle and all exterior options must cost 0 (₦0 / free)
  assert.equal(car.priceCash, 0);
  assert.equal(car.priceCoins, 0);

  assert.ok(VINYL_SHAPES.length >= 16);
  for (const shape of VINYL_SHAPES) {
    assert.ok(shape.id.length > 0 && shape.label.length > 0);
    assert.equal(shape.priceNaira ?? 0, 0);
  }

  // 60 real 3D wheel options (stock + wheel_01..wheel_59) all at ₦0
  assert.equal(WHEEL_CATALOG.length, 60);
  for (const wheel of WHEEL_CATALOG) {
    assert.equal(wheel.priceNaira, 0);
  }
  assert.equal(getWheelSpecById('wheel_01').id, 'wheel_01');
  assert.equal(getWheelSpecById('wheel_59').id, 'wheel_59');

  // 70+ Country Flags and 2,000+ Stickers all at ₦0
  assert.ok(COUNTRY_FLAGS.length >= 70);
  for (const flag of COUNTRY_FLAGS) {
    assert.equal(flag.category, 'flags');
    assert.equal(flag.priceNaira ?? 0, 0);
  }

  assert.ok(STICKER_CATALOG.length >= 2000);
  for (const st of STICKER_CATALOG.slice(0, 200)) {
    assert.equal(st.category, 'stickers');
    assert.equal(st.priceNaira, 0);
  }
  assert.ok(filterStickers('Nigeria', 'all', false, []).length === 0); // sticker search filters stickers
  assert.ok(filterStickers('01', 'numbers', false, []).length > 0);
  assert.equal(findDecalDefinition('flag_ng')?.label, 'Nigeria');
  assert.equal(findDecalDefinition('sticker_0001')?.category, 'stickers');
});

test('body paint, window tint, wheel swaps/sizes, wide flags/text, and resets persist cleanly', () => {
  const car = getSelectedVehicleSpec();
  updateVehicleUpgrade(car.id, {
    exteriorFinish: 'Metallic',
    exteriorPaintHex: '#B91C1C',
    windowPaintHex: '#0F0013',
    wheelPaintHex: '#E2E8F0',
    caliperPaintHex: '#22C55E',
    wheelStyleId: 'wheel_01',
    wheelSizeFront: 1.12,
    wheelSizeRear: 1.16,
    rimSizeFront: 1.08,
    rimSizeRear: 1.1,
    wheelWidthFront: 1.24,
    wheelWidthRear: 1.32,
    tireText: 'NITTO NT555',
    tireTextFont: 'Impact',
    tireTextBold: true,
    tireTextItalic: true,
    tireTextColorHex: '#FACC15',
    tireTextSize: 1.15,
    vinyls: [
      {
        id: 'layer_flag_1',
        shapeId: 'flag_ng',
        colorHex: '#FFFFFF',
        side: 'side_both',
        x: 0.15,
        y: -0.04,
        scale: 1.1,
        scaleX: 2.25,
        scaleY: 0.9,
        rotationDeg: 0,
        opacity: 1,
        locked: false,
        flipX: true,
        flipY: false,
      },
      {
        id: 'layer_text_1',
        shapeId: 'letter_t',
        colorHex: '#FACC15',
        side: 'side_both',
        x: 0,
        y: 0.1,
        scale: 1.0,
        scaleX: 1.8,
        scaleY: 1.0,
        rotationDeg: 0,
        opacity: 1,
        locked: false,
        text: 'M2 CS SPEC',
        fontFamily: 'Racing',
        bold: true,
        italic: true,
      },
    ],
  });

  const updated = getVehicleUpgradeConfig(car);
  assert.equal(updated.exteriorFinish, 'Metallic');
  assert.equal(updated.exteriorPaintHex, '#B91C1C');
  assert.equal(updated.windowPaintHex, '#0F0013');
  assert.equal(updated.wheelPaintHex, '#E2E8F0');
  assert.equal(updated.caliperPaintHex, '#22C55E');
  assert.equal(updated.wheelStyleId, 'wheel_01');
  assert.equal(updated.wheelSizeFront, 1.12);
  assert.equal(updated.wheelSizeRear, 1.16);
  assert.equal(updated.rimSizeFront, 1.08);
  assert.equal(updated.wheelWidthRear, 1.32);
  assert.equal(updated.tireText, 'NITTO NT555');
  assert.equal(updated.tireTextFont, 'Impact');
  assert.equal(updated.tireTextBold, true);
  assert.equal(updated.tireTextItalic, true);
  assert.equal(updated.tireTextColorHex, '#FACC15');
  assert.equal(updated.tireTextSize, 1.15);
  assert.equal(updated.vinyls.length, 2);
  assert.equal(updated.vinyls[0].scaleX, 2.25);
  assert.equal(updated.vinyls[0].flipX, true);
  assert.equal(updated.vinyls[0].flipY, false);
  assert.equal(updated.vinyls[1].text, 'M2 CS SPEC');
  assert.equal(updated.vinyls[1].fontFamily, 'Racing');
  assert.equal(updated.vinyls[1].bold, true);
  assert.equal(updated.vinyls[1].italic, true);

  // Wheel size only reset leaves paint/window/wheel style intact
  resetVehicleUpgradeCategory(car, 'wheel_size');
  const afterWheelSizeReset = getVehicleUpgradeConfig(car);
  assert.equal(afterWheelSizeReset.wheelSizeFront, 1);
  assert.equal(afterWheelSizeReset.wheelSizeRear, 1);
  assert.equal(afterWheelSizeReset.rimSizeFront, 1);
  assert.equal(afterWheelSizeReset.wheelWidthRear, 1);
  assert.equal(afterWheelSizeReset.wheelStyleId, 'wheel_01');
  assert.equal(afterWheelSizeReset.windowPaintHex, '#0F0013');
  assert.equal(afterWheelSizeReset.tireText, 'NITTO NT555');

  toggleFavoriteVinylShape('flag_ng');
  assert.ok(getGarageInventoryState().favoriteVinylIds.includes('flag_ng'));
  toggleFavoriteVinylShape('flag_ng');
  assert.ok(!getGarageInventoryState().favoriteVinylIds.includes('flag_ng'));

  // Full exterior reset restores everything cleanly
  resetVehicleUpgradeCategory(car, 'exterior');
  const afterReset = getVehicleUpgradeConfig(car);
  assert.equal(afterReset.exteriorFinish, 'Original');
  assert.equal(afterReset.exteriorPaintHex, '');
  assert.equal(afterReset.windowPaintHex, '');
  assert.equal(afterReset.wheelPaintHex, '');
  assert.equal(afterReset.caliperPaintHex, '');
  assert.equal(afterReset.wheelStyleId, 'stock');
  assert.equal(afterReset.tireText, '');
  assert.equal(afterReset.vinyls.length, 0);
});

test('per-vehicle customization and paint are strictly isolated between BMW M2 CS and Honda Civic Type R', () => {
  acquireGarageVehicle('bmw_m2_cs_2026');
  const owned = getOwnedVehicles();
  const bmw = owned.find((c) => c.id === 'bmw_m2_cs_2026');
  const honda = owned.find((c) => c.id === 'honda_civic_type_r_fd2');
  assert.ok(bmw, 'BMW M2 CS must be owned in garage');
  assert.ok(honda, 'Honda Civic Type R must be owned in garage');

  // Verify distinct sound profile & physics characteristics
  assert.equal(bmw.physics.engineProfile, 'bmw_m2_cs_s58_i6');
  assert.equal(bmw.physics.redlineRpm, 7200);
  assert.equal(honda.physics.engineProfile, 'honda_k20a_i4');
  assert.equal(honda.physics.redlineRpm, 8600);

  // Customize BMW: Blue with Metallic finish and wheel_05
  updateVehicleUpgrade(bmw.id, {
    exteriorFinish: 'Metallic',
    exteriorPaintHex: '#1D4ED8',
    wheelStyleId: 'wheel_05',
    wheelPaintHex: '#FACC15',
  });

  // Customize Honda: Red with Gloss finish and wheel_12
  updateVehicleUpgrade(honda.id, {
    exteriorFinish: 'Gloss',
    exteriorPaintHex: '#DC2626',
    wheelStyleId: 'wheel_12',
    wheelPaintHex: '#1E293B',
  });

  // Select BMW and verify
  selectOwnedVehicle(bmw.id);
  assert.equal(getSelectedVehicleSpec().id, bmw.id);
  const bmwUpg = getVehicleUpgradeConfig(bmw);
  assert.equal(bmwUpg.exteriorPaintHex, '#1D4ED8');
  assert.equal(bmwUpg.wheelStyleId, 'wheel_05');
  assert.equal(bmwUpg.wheelPaintHex, '#FACC15');

  // Switch to Honda and verify strictly isolated state
  selectOwnedVehicle(honda.id);
  assert.equal(getSelectedVehicleSpec().id, honda.id);
  const hondaUpg = getVehicleUpgradeConfig(honda);
  assert.equal(hondaUpg.exteriorPaintHex, '#DC2626');
  assert.equal(hondaUpg.wheelStyleId, 'wheel_12');
  assert.equal(hondaUpg.wheelPaintHex, '#1E293B');

  // Switch back to BMW and verify zero color bleed
  selectOwnedVehicle(bmw.id);
  assert.equal(getSelectedVehicleSpec().id, bmw.id);
  const bmwUpgRecheck = getVehicleUpgradeConfig(bmw);
  assert.equal(bmwUpgRecheck.exteriorPaintHex, '#1D4ED8');
  assert.equal(bmwUpgRecheck.wheelStyleId, 'wheel_05');
  assert.equal(bmwUpgRecheck.wheelPaintHex, '#FACC15');

  // Reset Honda without touching BMW
  resetVehicleUpgradeCategory(honda, 'exterior');
  const hondaAfterReset = getVehicleUpgradeConfig(honda);
  assert.equal(hondaAfterReset.exteriorPaintHex, '');
  assert.equal(hondaAfterReset.wheelStyleId, 'stock');

  const bmwStillCustomized = getVehicleUpgradeConfig(bmw);
  assert.equal(bmwStillCustomized.exteriorPaintHex, '#1D4ED8');
  assert.equal(bmwStillCustomized.wheelStyleId, 'wheel_05');
});

test('Honda Civic Type R model is compressed (< 3MB) with Draco and WebP for lag-free mobile loading', () => {
  const modelPath = path.resolve('public/models/vehicles/honda_civic_type_r.glb');
  assert.ok(fs.existsSync(modelPath), 'honda_civic_type_r.glb must exist in public/models/vehicles/');
  const stats = fs.statSync(modelPath);
  // Compressed size must be under 3.0 MB (was 10.02 MB)
  assert.ok(stats.size < 3.0 * 1024 * 1024, `Size should be < 3MB, got ${(stats.size / 1024 / 1024).toFixed(2)} MB`);
  assert.ok(stats.size > 1.5 * 1024 * 1024, `Size should be > 1.5MB to preserve full geometry & textures, got ${(stats.size / 1024 / 1024).toFixed(2)} MB`);
});

test('all engine swaps and performance upgrades cost ₦0 and match catalog structure', () => {
  assert.equal(ENGINE_SWAP_CATALOG.length, 9);
  for (const engine of ENGINE_SWAP_CATALOG) {
    assert.equal(engine.priceNaira, 0);
    assert.ok(engine.baseHp >= 350);
    assert.ok(engine.baseNm >= 450);
    assert.ok(engine.redlineRpm >= 6800);
  }

  assert.equal(OTHER_UPGRADE_CATALOG.length, 16);
  for (const part of OTHER_UPGRADE_CATALOG) {
    assert.equal(part.priceNaira, 0);
    assert.ok(part.artKey.length > 0);
  }
  assert.ok(OTHER_UPGRADE_CATALOG.some((p) => p.id === 'exhaust_burble'));
  assert.ok(OTHER_UPGRADE_CATALOG.some((p) => p.id === 'exhaust_shot'));
  assert.ok(OTHER_UPGRADE_CATALOG.some((p) => p.id === 'gearbox_1'));
});

test('real-world car horsepower and specs scale accurately for Dodge, Mercedes-Benz, McLaren, BMW, and Honda', () => {
  const demon = resolveRealWorldCarSpecs({ name: 'Challenger SRT Demon 170', brand: 'Dodge', modelUrl: 'dodge_demon.glb' });
  assert.ok(demon.horsepower >= 840);
  assert.ok(demon.torqueNm >= 1000);
  assert.equal(demon.vehicleClass, 'S+');

  const hellcat = resolveRealWorldCarSpecs({ name: 'Charger SRT Hellcat Redeye', brand: 'Dodge', modelUrl: 'dodge_charger_hellcat.glb' });
  assert.ok(hellcat.horsepower >= 707);
  assert.ok(hellcat.torqueNm >= 880);

  const amgBlack = resolveRealWorldCarSpecs({ name: 'AMG GT Black Series', brand: 'Mercedes-Benz', modelUrl: 'amg_gt_black_series.glb' });
  assert.equal(amgBlack.horsepower, 720);
  assert.equal(amgBlack.torqueNm, 800);

  const mclaren765 = resolveRealWorldCarSpecs({ name: '765LT Spider', brand: 'McLaren', modelUrl: 'mclaren_765lt.glb' });
  assert.ok(mclaren765.horsepower >= 755);
  assert.equal(mclaren765.vehicleClass, 'S+');

  const mclarenP1 = resolveRealWorldCarSpecs({ name: 'P1 GTR', brand: 'McLaren', modelUrl: 'mclaren_p1.glb' });
  assert.ok(mclarenP1.horsepower >= 900);

  const civicFl5 = resolveRealWorldCarSpecs({ name: 'Civic Type R FL5 2023', brand: 'Honda', modelUrl: 'civic_fl5_2023.glb' });
  assert.equal(civicFl5.horsepower, 315);
  assert.equal(civicFl5.drivetrain, 'FWD');
});

test('live tuning upgrades scale HP, torque, brakes, shift time, aggression tier, and exhaust flames without switching to fake loops', async () => {
  const { ENGINE_SOUND_PACKS, getEngineAggressionTier } = await import('./garageVehicles');
  const forbiddenFakeFolders = ['turbo_i4_sport', 'american_v8_muscle', 'exotic_v10_supercar', 'modern_gt_v6'];
  for (const pack of Object.values(ENGINE_SOUND_PACKS)) {
    for (const folder of forbiddenFakeFolders) {
      assert.ok(!pack.clips.idle.includes(`/${folder}/`), `${pack.id} must not point to fake loop folder ${folder}`);
    }
  }
  assert.ok(getEngineAggressionTier('stock') === 0);
  assert.ok(getEngineAggressionTier('i4_20_turbo') === 1);
  assert.ok(getEngineAggressionTier('v8_40_biturbo') > getEngineAggressionTier('i4_20_turbo'));
  assert.ok(getEngineAggressionTier('v12_60_twinturbo') > getEngineAggressionTier('v8_40_biturbo'));

  const owned = getOwnedVehicles();
  const bmw = owned.find((c) => c.id === 'bmw_m2_cs_2026');
  assert.ok(bmw);
  resetVehicleUpgradeCategory(bmw, 'tuning');

  const stockEff = getEffectiveVehicleSpecs(bmw);
  assert.equal(stockEff.horsepower, 523);
  assert.equal(stockEff.engineSoundProfile, 'bmw_m2_cs_s58_i6');

  // Preview V8 4.0L Biturbo keeps car's real recorded sound pack while boosting specs & aggression
  const previewV8 = getEffectiveVehicleSpecs(bmw, { engineId: 'v8_40_biturbo' });
  assert.equal(previewV8.horsepower, 850);
  assert.equal(previewV8.torqueNm, 1050);
  assert.equal(previewV8.engineSoundProfile, 'bmw_m2_cs_s58_i6');
  assert.ok(previewV8.exhaustFlameIntensity > stockEff.exhaustFlameIntensity);

  // Preview EXHAUST BURBLE & EXHAUST SHOT
  const burbleEff = getEffectiveVehicleSpecs(bmw, { exhaustBurble: true, exhaustTier: 1 });
  assert.ok(burbleEff.dynamicExhaustDesc.includes('BURBLE'));
  const shotEff = getEffectiveVehicleSpecs(bmw, { exhaustShot: true, exhaustTier: 2 });
  assert.ok(shotEff.dynamicExhaustDesc.includes('SHOTGUN') || shotEff.dynamicExhaustDesc.includes('FLAME'));
  assert.ok(shotEff.exhaustFlameIntensity >= 2.2);

  const gearboxOnly = getEffectiveVehicleSpecs(bmw, { gearboxTier: 1, shiftTimeSec: 0.095 });
  assert.equal(gearboxOnly.shiftTimeSec, 0.095);

  // Equip Engine + Triple Turbo + Race Exhaust + ECU + Brembo 6-Pot + Racing Gearbox + Offroad Tyre + Exhaust Shot
  updateVehicleUpgrade(bmw.id, {
    engineId: 'v12_60_twinturbo',
    turboTier: 3,
    exhaustTier: 2,
    exhaustShot: true,
    ecuStage: 2,
    engineStage: 3,
    brakeTier: 2,
    brakeForce: 2450,
    gearboxTier: 1,
    shiftTimeSec: 0.095,
    tyreCompound: 'OFFROAD',
  });

  const tunedEff = getEffectiveVehicleSpecs(bmw);
  assert.ok(tunedEff.horsepower > 1600);
  assert.ok(tunedEff.torqueNm > 1800);
  assert.equal(tunedEff.brakeForce, 2450);
  assert.equal(tunedEff.shiftTimeSec, 0.075);
  assert.equal(tunedEff.tyreType, 'OFFROAD');
  assert.equal(tunedEff.engineSoundProfile, 'bmw_m2_cs_s58_i6');
  assert.ok(tunedEff.exhaustFlameIntensity >= 2.2);

  // Reset engine tab only leaves OTHER upgrades intact
  resetVehicleUpgradeCategory(bmw, 'tuning_engine');
  const afterEngineReset = getEffectiveVehicleSpecs(bmw);
  assert.equal(afterEngineReset.upgrade.engineId, 'stock');
  assert.equal(afterEngineReset.upgrade.turboTier, 3);
  assert.equal(afterEngineReset.upgrade.brakeForce, 2450);
  assert.equal(afterEngineReset.upgrade.exhaustShot, true);

  // Reset OTHER tab restores brakes, turbo, tyres, exhaust flags, and shifts cleanly
  resetVehicleUpgradeCategory(bmw, 'tuning_other');
  const afterAllReset = getEffectiveVehicleSpecs(bmw);
  assert.equal(afterAllReset.horsepower, 523);
  assert.equal(afterAllReset.upgrade.turboTier, 0);
  assert.equal(afterAllReset.upgrade.exhaustTier, 0);
  assert.equal(afterAllReset.upgrade.exhaustShot, false);
  assert.equal(afterAllReset.upgrade.exhaustBurble, false);
  assert.equal(afterAllReset.tyreType, 'SPORT');
});

test('3D exhaust hardware stages, 1x1 white paint texture, zero whistle oscillator, and offline city search work cleanly', async () => {
  const { getExhaustVisualSpec, getWhitePaintMap } = await import('./playerVehicleManager');
  const { searchOpenGeoWorldCities } = await import('./openGeoWorldTiles');

  const stockEx = getExhaustVisualSpec({ exhaustTier: 0, exhaustBurble: false, exhaustShot: false });
  assert.equal(stockEx.stage, 0);
  assert.equal(stockEx.extensionZ, 0);

  const burbleEx = getExhaustVisualSpec({ exhaustTier: 0, exhaustBurble: true, exhaustShot: false });
  assert.equal(burbleEx.stage, 1);
  assert.ok(burbleEx.extensionZ > 0 && burbleEx.radiusScale > 1);

  const sportEx = getExhaustVisualSpec({ exhaustTier: 1, exhaustBurble: false, exhaustShot: false });
  assert.equal(sportEx.stage, 1);

  const shotEx = getExhaustVisualSpec({ exhaustTier: 2, exhaustBurble: true, exhaustShot: true });
  assert.equal(shotEx.stage, 2);
  assert.ok(shotEx.extensionZ > sportEx.extensionZ);
  assert.ok(shotEx.radiusScale > sportEx.radiusScale);

  const whiteTex = getWhitePaintMap();
  const data = (whiteTex.image as { data?: Uint8Array })?.data;
  assert.ok(data && data.length === 4);
  assert.deepEqual(Array.from(data), [255, 255, 255, 255]);

  const audioSrc = fs.readFileSync(path.resolve('src/world/carAudioEngine.ts'), 'utf8');
  assert.ok(!audioSrc.includes('turboWhineOsc'), 'High-pitched turbo whistle oscillator must stay removed');
  assert.ok(audioSrc.includes('triggerEquipEngineVoice'), 'Instant equip voice trigger must exist');

  const lagosHits = await searchOpenGeoWorldCities('Lagos');
  assert.ok(lagosHits.some((c) => c.name.includes('Lagos')));
});

test('BMW M2 CS and Honda Civic Type R cannot be deleted from garage while custom cars remain removable', () => {
  removeOwnedVehicle('bmw_m2_cs_2026');
  removeOwnedVehicle('honda_civic_type_r_fd2');

  const owned = getOwnedVehicles();
  const catalog = getCatalogVehicles();
  assert.ok(owned.some((c) => c.id === 'bmw_m2_cs_2026'), 'BMW M2 CS must remain owned');
  assert.ok(owned.some((c) => c.id === 'honda_civic_type_r_fd2'), 'Honda Civic Type R must remain owned');
  assert.ok(catalog.some((c) => c.id === 'bmw_m2_cs_2026'), 'BMW M2 CS must remain in catalog');

  const custom = addCustomVehicleByUrl({
    modelUrl: 'https://example.com/custom_gt.glb',
    brand: 'Custom',
    name: 'Test GT',
  });
  assert.ok(getOwnedVehicles().some((c) => c.id === custom.id));

  removeOwnedVehicle(custom.id);
  assert.ok(!getOwnedVehicles().some((c) => c.id === custom.id));
  assert.ok(getOwnedVehicles().some((c) => c.id === 'bmw_m2_cs_2026'));
});

test('Polestar 4 (2026) EV and Dodge Challenger SRT Demon are removed; BMW M2 CS, Honda Civic Type R, and LibreCorsa LC26 remain with real audio', async () => {
  const { UPLOADED_GARAGE_CARS, ENGINE_SOUND_PACKS, getEngineUpgradeCatalogForVehicle } =
    await import('./garageVehicles');
  const evModelPath = path.resolve('public/models/vehicles/polestar_4_2026.glb');
  assert.equal(fs.existsSync(evModelPath), false, 'polestar_4_2026.glb must be deleted');
  assert.equal(
    UPLOADED_GARAGE_CARS.some((c) => c.id === 'polestar_4_2026'),
    false,
    'Polestar 4 must not be in UPLOADED_GARAGE_CARS',
  );
  assert.equal(UPLOADED_GARAGE_CARS.length, 4, 'Exactly 4 built-in cars must exist in catalog');
  for (const c of UPLOADED_GARAGE_CARS) {
    assert.equal(c.priceCash, 0, `${c.id} should be free`);
    assert.equal(c.priceCoins, 0, `${c.id} should be free`);
    assert.ok(
      fs.existsSync(path.resolve('public', c.modelUrl.replace(/^\//, ''))),
      `Missing model GLB for ${c.id}: ${c.modelUrl}`,
    );
    if (c.thumbnailUrl) {
      assert.ok(
        fs.existsSync(path.resolve('public', c.thumbnailUrl.replace(/^\//, ''))),
        `Missing thumbnail for ${c.id}: ${c.thumbnailUrl}`,
      );
    }
  }
  assert.equal(
    getOwnedVehicles().some((c) => c.id === 'polestar_4_2026'),
    false,
    'Polestar 4 must not appear in owned vehicles',
  );

  const lc26 = UPLOADED_GARAGE_CARS.find((c) => c.id === 'librecorsa_lc26');
  assert.ok(lc26, 'LibreCorsa LC26 must be in permanent catalog');
  assert.equal(lc26.brand, 'LibreCorsa');
  assert.equal(lc26.horsepower, 980);
  assert.equal(lc26.weightKg, 768);
  assert.equal(lc26.physics.engineProfile, 'librecorsa_f1_2026');
  assert.equal(lc26.physics.redlineRpm, 13000);
  assert.equal(lc26.physics.idleRpm, 4000);
  assert.equal(lc26.capabilities.hasOpeningDoors, false);
  assert.equal(lc26.capabilities.hasActiveAeroWing, true);
  assert.equal(lc26.capabilities.hasSpoilerWing, true);
  assert.ok(fs.existsSync(path.resolve('public/models/vehicles/librecorsa_lc26.glb')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/librecorsa_lc26/start.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/librecorsa_lc26/idle.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/librecorsa_lc26/on_4000.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/librecorsa_lc26/on_13000.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/librecorsa_lc26/limiter.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/librecorsa_lc26/pop.wav')));

  assert.equal(
    UPLOADED_GARAGE_CARS.some((c) => c.id === 'dodge_challenger_srt_demon_2018'),
    false,
    'Dodge Challenger SRT Demon must be completely removed from catalog',
  );
  assert.equal(
    fs.existsSync(path.resolve('public/models/vehicles/dodge_challenger_srt_demon.glb')),
    false,
    'Dodge Demon GLB must be deleted',
  );
  assert.equal(
    fs.existsSync(path.resolve('public/audio/vehicles/dodge_challenger_srt_demon')),
    false,
    'Dodge Demon audio directory must be deleted',
  );
  assert.ok(
    ENGINE_SOUND_PACKS.american_v8_muscle.clips.idle.includes('/bmw_m2_cs/'),
    'Muscle V8 profile must point to real recorded audio folder (no fake loop)',
  );

  // Newly uploaded Dodge Challenger SRT Hellcat (with real-time weight, HP, built-in animated body swaps & real Hellcat video audio)
  const hellcat = UPLOADED_GARAGE_CARS.find((c) => c.id === 'dodge_challenger_srt_hellcat');
  assert.ok(hellcat, 'Dodge Challenger SRT Hellcat must be in catalog');
  assert.equal(hellcat.brand, 'Dodge');
  assert.equal(hellcat.horsepower, 717);
  assert.equal(hellcat.weightKg, 2015);
  assert.equal(hellcat.torqueNm, 889);
  assert.equal(hellcat.drivetrain, 'RWD');
  assert.equal(hellcat.physics.engineProfile, 'dodge_hellcat_v8');
  assert.equal(hellcat.physics.redlineRpm, 6200);
  assert.equal(hellcat.physics.idleRpm, 720);
  assert.ok(hellcat.builtInBodyKits && hellcat.builtInBodyKits.slots.length === 8);
  assert.ok(fs.existsSync(path.resolve('public/models/vehicles/dodge_challenger_srt_hellcat.glb')));
  assert.ok(fs.existsSync(path.resolve('public/models/vehicles/thumb_hellcat.jpg')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/dodge_challenger_srt_hellcat/start.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/dodge_challenger_srt_hellcat/idle.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/dodge_challenger_srt_hellcat/supercharger.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/dodge_challenger_srt_hellcat/on_1500.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/dodge_challenger_srt_hellcat/on_6600.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/dodge_challenger_srt_hellcat/pop.wav')));
  assert.equal(
    ENGINE_SOUND_PACKS.dodge_hellcat_v8.clips.supercharger,
    '/audio/vehicles/dodge_challenger_srt_hellcat/supercharger.wav',
  );
  assert.equal(
    ENGINE_SOUND_PACKS.dodge_hellcat_v8.clips.start.includes('/bmw_m2_cs/'),
    false,
    'Hellcat start.wav must NOT use BMW audio',
  );
  const { computeSuperchargerAggression: calcScAgg, resolveEngineProfileForVehicle: resolveProf } =
    await import('./garageVehicles');
  assert.equal(resolveProf({ brand: 'Dodge', name: 'Challenger SRT Hellcat' }), 'dodge_hellcat_v8');
  assert.ok(
    calcScAgg({ profile: 'dodge_hellcat_v8', engineId: 'stock', turboTier: 0, ecuStage: 0 }) >= 1.0,
    'Dodge Hellcat must have active supercharger whine even stock',
  );
});

test('upgrade shop reads each car exhaust shape: hides exhausts on 0-pipe EV, single-pipe only on Honda, quad on BMW, and respects GLB scan on custom cars', async () => {
  const { getOtherUpgradeCatalogForVehicle, getVehicleExhaustTipCount } = await import('./garageVehicles');
  const owned = getOwnedVehicles();
  const honda = owned.find((c) => c.id === 'honda_civic_type_r_fd2');
  const bmw = owned.find((c) => c.id === 'bmw_m2_cs_2026');
  assert.ok(honda && bmw);

  // Synthetic custom EV with 0 exhaust pipes -> all exhaust items completely hidden
  const customEv = addCustomVehicleByUrl({
    modelUrl: 'https://example.com/custom_ev_gt.glb',
    brand: 'CustomEV',
    name: 'Test EV',
    drivetrain: 'AWD',
    engineProfile: 'polestar_4_ev',
  });
  const evWithZeroPipes = {
    ...customEv,
    physics: { ...customEv.physics, isElectric: true, engineProfile: 'polestar_4_ev' as const },
    capabilities: { ...customEv.capabilities, exhaustTipCount: 0 },
  };
  assert.equal(getVehicleExhaustTipCount(evWithZeroPipes), 0);
  const evCatalog = getOtherUpgradeCatalogForVehicle(evWithZeroPipes, 4);
  assert.equal(evCatalog.filter((p) => p.category === 'exhaust').length, 0);
  assert.ok(evCatalog.some((p) => p.category === 'tyre'));
  assert.ok(evCatalog.some((p) => p.category === 'brake'));
  assert.ok(evCatalog.some((p) => p.id === 'ecu_1'));
  removeOwnedVehicle(customEv.id);

  // Honda Civic Type R FD2 has 1 exhaust pipe -> strictly SINGLE pipe upgrades (no TWIN/QUAD)
  assert.equal(getVehicleExhaustTipCount(honda), 1);
  const hondaCatalog = getOtherUpgradeCatalogForVehicle(honda, 1);
  const hondaExhausts = hondaCatalog.filter((p) => p.category === 'exhaust');
  assert.equal(hondaExhausts.length, 4);
  for (const item of hondaExhausts) {
    assert.ok(item.titleTop.includes('SINGLE'), `Honda exhaust ${item.id} must be SINGLE, got "${item.titleTop}"`);
    assert.ok(!item.titleTop.includes('TWIN') && !item.titleTop.includes('QUAD'));
    assert.ok(item.summaryLine.includes('SINGLE-PIPE'));
  }

  // BMW M2 CS has 4 exhaust pipes -> QUAD pipe upgrades
  assert.equal(getVehicleExhaustTipCount(bmw), 4);
  const bmwCatalog = getOtherUpgradeCatalogForVehicle(bmw, 4);
  const bmwExhausts = bmwCatalog.filter((p) => p.category === 'exhaust');
  assert.equal(bmwExhausts.length, 4);
  for (const item of bmwExhausts) {
    assert.ok(item.titleTop.includes('QUAD'), `BMW exhaust ${item.id} must be QUAD, got "${item.titleTop}"`);
  }

  // Custom car with no declared exhaustTipCount obeys live 3D GLB scan
  const custom = addCustomVehicleByUrl({
    modelUrl: 'https://example.com/custom_scan_car.glb',
    brand: 'Custom',
    name: 'Scan Coupe',
  });
  assert.equal(getOtherUpgradeCatalogForVehicle(custom, 0).filter((p) => p.category === 'exhaust').length, 0);
  const customSingle = getOtherUpgradeCatalogForVehicle(custom, 1).filter((p) => p.category === 'exhaust');
  assert.equal(customSingle.length, 4);
  assert.ok(customSingle.every((p) => p.titleTop.includes('SINGLE')));
  removeOwnedVehicle(custom.id);
});

test('car-specific engine upgrades have distinct names, shapes, and sound profiles; capabilities auto-detect real features', async () => {
  const { getEngineUpgradeCatalogForVehicle, getEffectiveVehicleSpecs } = await import('./garageVehicles');
  const { inspectModelCapabilities } = await import('./vehicleCapabilities');
  const owned = getOwnedVehicles();
  const honda = owned.find((c) => c.id === 'honda_civic_type_r_fd2');
  const bmw = owned.find((c) => c.id === 'bmw_m2_cs_2026');
  assert.ok(honda && bmw);

  const syntheticEv = {
    ...bmw,
    id: 'synthetic_ev_test',
    brand: 'Electric',
    name: 'EV GT',
    drivetrain: 'AWD' as const,
    physics: {
      ...bmw.physics,
      isElectric: true,
      engineProfile: 'polestar_4_ev' as const,
      gears: 1,
    },
    capabilities: { ...bmw.capabilities, exhaustTipCount: 0 },
  };

  const bmwEngines = getEngineUpgradeCatalogForVehicle(bmw);
  const hondaEngines = getEngineUpgradeCatalogForVehicle(honda);
  const evEngines = getEngineUpgradeCatalogForVehicle(syntheticEv);

  // Distinct car-specific names
  assert.ok(bmwEngines.some((e) => e.titleTop.includes('S58')));
  assert.ok(bmwEngines.some((e) => e.titleTop.includes('S85')));
  assert.ok(hondaEngines.some((e) => e.titleTop.includes('K20A')));
  assert.ok(hondaEngines.some((e) => e.titleTop.includes('J35')));
  assert.ok(evEngines.every((e) => e.layout.startsWith('EV_')));
  assert.ok(evEngines.every((e) => e.soundProfile === 'polestar_4_ev'));

  // Engine swaps switch effective sound profile & shape metadata
  const bmwV10 = getEffectiveVehicleSpecs(bmw, { engineId: 'v10_50_racing' });
  assert.equal(bmwV10.effectiveEngineLayout, 'V10');
  assert.equal(bmwV10.swapSoundProfile, 'exotic_v10_supercar');
  assert.ok(bmwV10.effectiveEngineName?.includes('S85'));

  const hondaK20 = getEffectiveVehicleSpecs(honda, { engineId: 'i4_20_turbo' });
  assert.equal(hondaK20.effectiveEngineLayout, 'I4');
  assert.equal(hondaK20.swapSoundProfile, 'honda_k20a_i4');

  const evQuad = getEffectiveVehicleSpecs(syntheticEv, { engineId: 'v10_50_racing' });
  assert.equal(evQuad.effectiveEngineLayout, 'EV_QUAD');
  assert.equal(evQuad.swapSoundProfile, 'polestar_4_ev');
  assert.equal(evQuad.exhaustFlameIntensity, 0);

  // Auto-detected special capabilities
  const gleCaps = inspectModelCapabilities(null, [], {}, { brand: 'Mercedes-AMG', name: 'GLE 63 S' });
  assert.equal(gleCaps.hasBounceSuspension, true);
  assert.equal(gleCaps.hasFlyingWings, false);

  const bmwCaps = inspectModelCapabilities(null, ['Animate_Hood_1'], {}, { brand: 'BMW', name: 'M2 CS', drivetrain: 'RWD' });
  assert.equal(bmwCaps.hasValvedExhaust, true);
  assert.equal(bmwCaps.hasOnePedalEv, false);
  assert.equal(bmwCaps.hasBounceSuspension, false);

  const evCaps = inspectModelCapabilities(
    null,
    ['door_open', 'door_close', 'trunk_open', 'trunk_close'],
    {},
    { brand: 'Electric', name: 'EV GT', modelUrl: 'custom_ev.glb', isElectric: true, drivetrain: 'AWD' },
  );
  assert.equal(evCaps.hasOpeningDoors, true);
  assert.equal(evCaps.hasOpeningTrunk, true);
  assert.equal(evCaps.hasOpeningHood, false);
  assert.equal(evCaps.hasOnePedalEv, true);
  assert.equal(evCaps.hasValvedExhaust, false);

  const gt3Caps = inspectModelCapabilities(null, [], {}, { brand: 'Porsche', name: '911 GT3 RS' });
  assert.equal(gt3Caps.hasActiveAeroWing, true);

  const flyCaps = inspectModelCapabilities(null, ['rotor_blade_spin'], {}, { brand: 'Aero', name: 'Flying Car eVTOL' });
  assert.equal(flyCaps.hasFlyingWings, true);

  // Regression: local /models/vehicles/ paths must never match EV regex "model\s*[s3xy]"
  // and Hellcat Upgrade_Roof_LightBar must never trigger police siren.
  const { UPLOADED_GARAGE_CARS } = await import('./garageVehicles');
  const hellcatCar = UPLOADED_GARAGE_CARS.find((c) => c.id === 'dodge_challenger_srt_hellcat');
  const civicCar = UPLOADED_GARAGE_CARS.find((c) => c.id === 'honda_civic_type_r_fd2');
  const bmwCar = UPLOADED_GARAGE_CARS.find((c) => c.id === 'bmw_m2_cs_2026');
  assert.ok(hellcatCar && civicCar && bmwCar);

  const hellcatCaps = inspectModelCapabilities(
    null,
    ['Upgrade_Roof_LightBar', 'Preview_Roof_LightBar', 'Stock_hood', 'Stock_trunk'],
    hellcatCar.capabilities,
    {
      brand: 'Dodge',
      name: 'Challenger SRT Hellcat',
      modelUrl: '/models/vehicles/dodge_challenger_srt_hellcat.glb',
      isElectric: false,
      drivetrain: 'RWD',
    },
  );
  assert.equal(hellcatCaps.hasSiren, false);
  assert.equal(hellcatCaps.hasOnePedalEv, false);
  assert.equal(hellcatCaps.hasOpeningHood, true);
  assert.equal(hellcatCaps.hasOpeningTrunk, true);

  const civicLocalCaps = inspectModelCapabilities(
    null,
    [],
    civicCar.capabilities,
    {
      brand: civicCar.brand,
      name: civicCar.name,
      modelUrl: '/models/vehicles/honda_civic_type_r_fd2.glb',
      isElectric: false,
      drivetrain: 'FWD',
    },
  );
  assert.equal(civicLocalCaps.hasOnePedalEv, false);
  assert.equal(civicLocalCaps.hasVtecBoost, true);

  const bmwLocalCaps = inspectModelCapabilities(
    null,
    [],
    bmwCar.capabilities,
    {
      brand: bmwCar.brand,
      name: bmwCar.name,
      modelUrl: '/models/vehicles/bmw_m2_cs_2026.glb',
      isElectric: false,
      drivetrain: 'RWD',
    },
  );
  assert.equal(bmwLocalCaps.hasOnePedalEv, false);
  assert.equal(bmwLocalCaps.hasValvedExhaust, true);
});

test('supercharger scaling and per-car authentic factory suspension defaults work with zero fake struts', async () => {
  const {
    computeSuperchargerAggression,
    getFactorySuspensionDefaults,
    UPLOADED_GARAGE_CARS,
  } = await import('./garageVehicles');

  const bmw = UPLOADED_GARAGE_CARS.find((c) => c.id === 'bmw_m2_cs_2026');
  const honda = UPLOADED_GARAGE_CARS.find((c) => c.id === 'honda_civic_type_r_fd2');
  assert.ok(bmw && honda);

  // BMW / Honda stock turbo/NA cars stay 0 unless supercharged V6 swap is equipped
  assert.equal(computeSuperchargerAggression({ profile: bmw.physics.engineProfile, engineId: 'stock', turboTier: 3, ecuStage: 2 }), 0);
  assert.equal(computeSuperchargerAggression({ profile: honda.physics.engineProfile, engineId: 'stock', turboTier: 2, ecuStage: 2 }), 0);
  assert.ok(computeSuperchargerAggression({ profile: honda.physics.engineProfile, engineId: 'v6_38_supercharged', turboTier: 0, ecuStage: 0 }) > 0);

  // Per-car authentic factory suspension defaults & zero fake struts
  const bmwSusp = getFactorySuspensionDefaults(bmw);
  const hondaSusp = getFactorySuspensionDefaults(honda);
  assert.equal(bmwSusp.travelFront, 0.13);
  assert.equal(bmwSusp.stiffnessFront, 54000);
  assert.equal(hondaSusp.travelFront, 0.12);
  assert.equal(hondaSusp.stiffnessFront, 48000);

  resetVehicleUpgradeCategory(bmw, 'suspension');
  const bmwUpg = getVehicleUpgradeConfig(bmw);
  assert.equal(bmwUpg.suspensionTravelFront, 0.13);
  assert.equal(bmwUpg.suspensionStiffnessFront, 54000);
  assert.equal(bmwUpg.showSuspensionStruts, false);

  const playerMgrSrc = fs.readFileSync(path.resolve('src/world/playerVehicleManager.ts'), 'utf8');
  assert.ok(!playerMgrSrc.includes('CoiloverStrut_'), 'Fake CoiloverStrut_ cylinders must be removed');
});

test('Dodge Hellcat paint never turns white when engine starts and engine upgrades keep native Hellcat audio', async () => {
  const THREE = await import('three');
  const { setupVehicleLightsController } = await import('./playerVehicleManager');
  const { UPLOADED_GARAGE_CARS, getEffectiveVehicleSpecs } = await import('./garageVehicles');

  const hellcat = UPLOADED_GARAGE_CARS.find((c) => c.id === 'dodge_challenger_srt_hellcat');
  assert.ok(hellcat);

  // 1. Engine upgrades must preserve the car's own real recorded Hellcat V8 audio
  for (const engineId of ['v8_50_hemi', 'v8_40_biturbo', 'v10_52_exotic', 'v12_60_twinturbo'] as const) {
    const eff = getEffectiveVehicleSpecs(hellcat, { engineId });
    assert.equal(eff.swapSoundProfile, 'dodge_hellcat_v8', `Engine ${engineId} must keep Hellcat audio`);
    assert.equal(eff.swapAudioClips?.idle, hellcat.physics.audioClips.idle);
  }

  // 2. Shared Paint_Material1 referenced by Upgrade_Headlight_Brows must NEVER be lit white
  const root = new THREE.Group();
  const paintMat = new THREE.MeshStandardMaterial({
    name: 'HellcatDodge_ChallengerSRTHellcat_2015Paint_Material1',
    color: new THREE.Color(0.2402, 0.7666, 0.0),
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
  });
  const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), paintMat);
  bodyMesh.name = 'Stock_fbump';
  const upgradeGroup = new THREE.Group();
  upgradeGroup.name = 'Upgrade_Headlight_Brows';
  const browMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.1), paintMat);
  browMesh.name = 'Headlight_Brows_part0';
  upgradeGroup.add(browMesh);

  const lightMat = new THREE.MeshStandardMaterial({
    name: 'HellcatDodge_ChallengerSRTHellcat_2015LightA_Material1',
    color: 0xffffff,
  });
  const lightMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), lightMat);
  lightMesh.name = 'Hellcat:Light_Geo_lo_F';

  root.add(bodyMesh, upgradeGroup, lightMesh);

  const lightsCtrl = setupVehicleLightsController(root);
  lightsCtrl.apply(true, true, false, true, false, false, false);

  assert.equal(paintMat.emissive.getHex(), 0x000000, 'Body paint emissive must stay 0x000000 when engine/lights are ON');
  assert.equal(paintMat.emissiveIntensity, 0, 'Body paint emissiveIntensity must stay 0 when engine/lights are ON');
  assert.ok(lightMat.emissiveIntensity > 0, 'Actual headlight lens material must still glow when lights are ON');
});
