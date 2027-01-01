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
  importGarageStateSnapshot,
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

  // Only the 3 real cars' wheel/tire sets (Hellcat, M2 Competition, X6 M Competition) all at ₦0
  assert.equal(WHEEL_CATALOG.length, 3);
  for (const wheel of WHEEL_CATALOG) {
    assert.equal(wheel.priceNaira, 0);
  }
  assert.equal(getWheelSpecById('wheel_dodge_hellcat').id, 'wheel_dodge_hellcat');
  assert.equal(getWheelSpecById('wheel_bmw_m2_competition').id, 'wheel_bmw_m2_competition');
  assert.equal(getWheelSpecById('wheel_bmw_x6_m_competition').id, 'wheel_bmw_x6_m_competition');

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
    wheelStyleId: 'wheel_bmw_x6_m_competition',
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
  assert.equal(updated.wheelStyleId, 'wheel_bmw_x6_m_competition');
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
  assert.equal(afterWheelSizeReset.wheelStyleId, 'wheel_bmw_x6_m_competition');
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

test('per-vehicle customization and paint are strictly isolated between Dodge Hellcat and custom cars', () => {
  const hellcat = getOwnedVehicles().find((c) => c.id === 'dodge_challenger_srt_hellcat');
  assert.ok(hellcat, 'Dodge Challenger SRT Hellcat must be owned in garage');
  const custom = addCustomVehicleByUrl({
    modelUrl: 'https://example.com/custom_isolation_gt.glb',
    brand: 'Custom',
    name: 'Isolation GT',
  });

  // Customize Hellcat
  updateVehicleUpgrade(hellcat.id, {
    exteriorFinish: 'Metallic',
    exteriorPaintHex: '#1D4ED8',
    wheelStyleId: 'wheel_bmw_m2_competition',
    wheelPaintHex: '#FACC15',
  });

  // Customize Custom car
  updateVehicleUpgrade(custom.id, {
    exteriorFinish: 'Gloss',
    exteriorPaintHex: '#DC2626',
    wheelStyleId: 'wheel_bmw_x6_m_competition',
    wheelPaintHex: '#1E293B',
  });

  selectOwnedVehicle(hellcat.id);
  const hUpg = getVehicleUpgradeConfig(hellcat);
  assert.equal(hUpg.exteriorPaintHex, '#1D4ED8');
  assert.equal(hUpg.wheelStyleId, 'wheel_bmw_m2_competition');
  assert.equal(hUpg.wheelPaintHex, '#FACC15');

  selectOwnedVehicle(custom.id);
  const cUpg = getVehicleUpgradeConfig(custom);
  assert.equal(cUpg.exteriorPaintHex, '#DC2626');
  assert.equal(cUpg.wheelStyleId, 'wheel_bmw_x6_m_competition');
  assert.equal(cUpg.wheelPaintHex, '#1E293B');

  // Reset custom without touching Hellcat
  resetVehicleUpgradeCategory(custom, 'exterior');
  assert.equal(getVehicleUpgradeConfig(custom).exteriorPaintHex, '');
  assert.equal(getVehicleUpgradeConfig(hellcat).exteriorPaintHex, '#1D4ED8');
  removeOwnedVehicle(custom.id);
  selectOwnedVehicle(hellcat.id);
});

test('upgraded Dodge Challenger Hellcat 2015 GLB is present, old cars deleted, and VEHICLE_WORLD_SCALE is big like CPM', async () => {
  const { VEHICLE_WORLD_SCALE } = await import('./playerVehicleManager');
  assert.ok(VEHICLE_WORLD_SCALE >= 1.75, `VEHICLE_WORLD_SCALE must be big like CPM, got ${VEHICLE_WORLD_SCALE}`);
  assert.ok(fs.existsSync(path.resolve('public/models/vehicles/dodge_challenger_hellcat_2015.glb')));
  assert.equal(fs.existsSync(path.resolve('public/models/vehicles/dodge_challenger_srt_hellcat.glb')), false);
  assert.equal(fs.existsSync(path.resolve('public/models/vehicles/bmw_m2_cs.glb')), false);
  assert.equal(fs.existsSync(path.resolve('public/models/vehicles/honda_civic_type_r.glb')), false);
  assert.equal(fs.existsSync(path.resolve('public/models/vehicles/librecorsa_lc26.glb')), false);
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
  const hellcat = owned.find((c) => c.id === 'dodge_challenger_srt_hellcat');
  assert.ok(hellcat);
  resetVehicleUpgradeCategory(hellcat, 'tuning');

  const stockEff = getEffectiveVehicleSpecs(hellcat);
  assert.equal(stockEff.horsepower, 717);
  assert.equal(stockEff.engineSoundProfile, 'dodge_hellcat_v8');

  // Preview V8 4.0L Biturbo keeps Dodge's own native Hellcat audio while scaling specs above stock 717 HP
  const previewV8 = getEffectiveVehicleSpecs(hellcat, { engineId: 'v8_40_biturbo' });
  assert.equal(previewV8.horsepower, 1040);
  assert.ok(previewV8.torqueNm > stockEff.torqueNm);
  assert.equal(previewV8.engineSoundProfile, 'dodge_hellcat_v8');
  assert.ok(previewV8.exhaustFlameIntensity > stockEff.exhaustFlameIntensity);

  // Preview EXHAUST BURBLE & EXHAUST SHOT
  const burbleEff = getEffectiveVehicleSpecs(hellcat, { exhaustBurble: true, exhaustTier: 1 });
  assert.ok(burbleEff.dynamicExhaustDesc.includes('BURBLE'));
  const shotEff = getEffectiveVehicleSpecs(hellcat, { exhaustShot: true, exhaustTier: 2 });
  assert.ok(shotEff.dynamicExhaustDesc.includes('SHOTGUN') || shotEff.dynamicExhaustDesc.includes('FLAME'));
  assert.ok(shotEff.exhaustFlameIntensity >= 2.2);

  const gearboxOnly = getEffectiveVehicleSpecs(hellcat, { gearboxTier: 1, shiftTimeSec: 0.095 });
  assert.equal(gearboxOnly.shiftTimeSec, 0.095);

  // Equip Engine + Triple Turbo + Race Exhaust + ECU + Brembo 6-Pot + Racing Gearbox + Offroad Tyre + Exhaust Shot
  updateVehicleUpgrade(hellcat.id, {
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

  const tunedEff = getEffectiveVehicleSpecs(hellcat);
  assert.ok(tunedEff.horsepower > 1600);
  assert.ok(tunedEff.torqueNm > 1800);
  assert.equal(tunedEff.brakeForce, 2450);
  assert.equal(tunedEff.shiftTimeSec, 0.075);
  assert.equal(tunedEff.tyreType, 'OFFROAD');
  assert.equal(tunedEff.engineSoundProfile, 'dodge_hellcat_v8');
  assert.ok(tunedEff.exhaustFlameIntensity >= 2.2);

  // Reset engine tab only leaves OTHER upgrades intact
  resetVehicleUpgradeCategory(hellcat, 'tuning_engine');
  const afterEngineReset = getEffectiveVehicleSpecs(hellcat);
  assert.equal(afterEngineReset.upgrade.engineId, 'stock');
  assert.equal(afterEngineReset.upgrade.turboTier, 3);
  assert.equal(afterEngineReset.upgrade.brakeForce, 2450);
  assert.equal(afterEngineReset.upgrade.exhaustShot, true);

  // Reset OTHER tab restores brakes, turbo, tyres, exhaust flags, and shifts cleanly
  resetVehicleUpgradeCategory(hellcat, 'tuning_other');
  const afterAllReset = getEffectiveVehicleSpecs(hellcat);
  assert.equal(afterAllReset.horsepower, 717);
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

test('Dodge Challenger SRT Hellcat (2015) cannot be deleted from garage while custom cars remain removable', () => {
  removeOwnedVehicle('dodge_challenger_srt_hellcat');

  const owned = getOwnedVehicles();
  const catalog = getCatalogVehicles();
  assert.ok(owned.some((c) => c.id === 'dodge_challenger_srt_hellcat'), 'Dodge Hellcat must remain owned');
  assert.ok(catalog.some((c) => c.id === 'dodge_challenger_srt_hellcat'), 'Dodge Hellcat must remain in catalog');

  const custom = addCustomVehicleByUrl({
    modelUrl: 'https://example.com/custom_gt.glb',
    brand: 'Custom',
    name: 'Test GT',
  });
  assert.ok(getOwnedVehicles().some((c) => c.id === custom.id));

  removeOwnedVehicle(custom.id);
  assert.ok(!getOwnedVehicles().some((c) => c.id === custom.id));
  assert.ok(getOwnedVehicles().some((c) => c.id === 'dodge_challenger_srt_hellcat'));
});

test('Old cars are removed and catalog has Dodge Challenger SRT Hellcat (2015), BMW M2 Competition (2018), and silent purchasable BMW X6 M Competition (2020)', async () => {
  const { UPLOADED_GARAGE_CARS, ENGINE_SOUND_PACKS, getEffectiveVehicleSpecs } = await import('./garageVehicles');
  assert.equal(
    UPLOADED_GARAGE_CARS.length,
    3,
    'Catalog must contain Dodge Hellcat 2015, BMW M2 Competition 2018, and BMW X6 M Competition 2020',
  );
  for (const removedId of ['polestar_4_2026', 'dodge_challenger_srt_demon_2018', 'bmw_m2_cs_2026', 'honda_civic_type_r_fd2', 'librecorsa_lc26']) {
    assert.equal(
      UPLOADED_GARAGE_CARS.some((c) => c.id === removedId),
      false,
      `${removedId} must be removed from catalog`,
    );
  }
  const hellcat = UPLOADED_GARAGE_CARS[0];
  assert.equal(hellcat.id, 'dodge_challenger_srt_hellcat');
  assert.equal(hellcat.brand, 'Dodge');
  assert.equal(hellcat.priceCash, 0);
  assert.equal(hellcat.priceCoins, 0);
  assert.equal(hellcat.horsepower, 717);
  assert.equal(hellcat.weightKg, 2015);
  assert.equal(hellcat.torqueNm, 889);
  assert.equal(hellcat.drivetrain, 'RWD');
  assert.equal(hellcat.physics.engineProfile, 'dodge_hellcat_v8');
  assert.equal(hellcat.physics.redlineRpm, 6600);
  assert.equal(hellcat.physics.idleRpm, 760);
  assert.ok(hellcat.builtInBodyKits && hellcat.builtInBodyKits.slots.length === 10);
  assert.ok(fs.existsSync(path.resolve('public/models/vehicles/dodge_challenger_hellcat_2015.glb')));
  assert.equal(fs.existsSync(path.resolve('public/models/vehicles/dodge_challenger_srt_hellcat.glb')), false);
  assert.ok(fs.existsSync(path.resolve('public/models/vehicles/thumb_hellcat.jpg')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/dodge_challenger_srt_hellcat/start.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/dodge_challenger_srt_hellcat/idle.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/dodge_challenger_srt_hellcat/supercharger.wav')));
  assert.equal(fs.existsSync(path.resolve('src/world/dodgeDemonSound.ts')), false);
  assert.equal(ENGINE_SOUND_PACKS.dodge_hellcat_v8.idleRpm, 760);
  assert.equal(ENGINE_SOUND_PACKS.dodge_hellcat_v8.redlineRpm, 6600);
  assert.ok(
    ENGINE_SOUND_PACKS.dodge_hellcat_v8.clips.start.startsWith('/audio/vehicles/dodge_challenger_srt_hellcat/start.wav?v=real_hellcat4'),
    'Hellcat start stem must point to dodge_challenger_srt_hellcat start.wav',
  );
  assert.ok(
    ENGINE_SOUND_PACKS.dodge_hellcat_v8.clips.idle.startsWith('/audio/vehicles/dodge_challenger_srt_hellcat/idle.wav?v=real_hellcat4'),
    'Hellcat idle stem must point to dodge_challenger_srt_hellcat idle.wav',
  );
  assert.ok(
    ENGINE_SOUND_PACKS.dodge_hellcat_v8.clips.supercharger?.startsWith('/audio/vehicles/dodge_challenger_srt_hellcat/supercharger.wav?v=real_hellcat4'),
    'Hellcat supercharger stem must point to dodge_challenger_srt_hellcat supercharger.wav',
  );
  assert.equal(
    ENGINE_SOUND_PACKS.dodge_hellcat_v8.clips.start.includes('/bmw_m2_cs/'),
    false,
    'Hellcat start must NOT use BMW audio',
  );

  // 2nd car: BMW M2 Competition (2018) with uploaded cold-start + live banner sound only (zero rev loops or pops)
  const m2Comp = UPLOADED_GARAGE_CARS[1];
  assert.equal(m2Comp.id, 'bmw_m2_competition_2018');
  assert.equal(m2Comp.brand, 'BMW');
  assert.equal(m2Comp.thumbnailUrl, '/models/vehicles/thumb_bmw_m2_competition.jpg');
  assert.equal(m2Comp.priceCash, 0);
  assert.equal(m2Comp.priceCoins, 0);
  assert.equal(m2Comp.physics.engineProfile, 'bmw_m2_competition_s55_i6');
  assert.equal(m2Comp.physics.audioClips.silent, undefined);
  assert.equal(m2Comp.physics.audioClips.startOnly, true);
  assert.equal(m2Comp.physics.audioClips.singleRevLoop, false);
  assert.ok(m2Comp.physics.audioClips.continuousStartIdle?.includes('/bmw_m2_competition/start_idle.wav'));
  assert.ok(
    typeof m2Comp.physics.audioClips.idleLoopStartSec === 'number' &&
      typeof m2Comp.physics.audioClips.idleLoopEndSec === 'number' &&
      m2Comp.physics.audioClips.idleLoopEndSec > m2Comp.physics.audioClips.idleLoopStartSec,
  );
  assert.equal(m2Comp.physics.audioClips.onLoops?.length ?? 0, 0, 'BMW M2 Competition must not include rev onLoops');
  assert.equal(m2Comp.physics.audioClips.offLoops?.length ?? 0, 0, 'BMW M2 Competition must not include offLoops');
  assert.equal(m2Comp.physics.audioClips.limiter, undefined, 'BMW M2 Competition must not include limiter stem');
  assert.equal(m2Comp.physics.audioClips.pop, undefined, 'BMW M2 Competition must not include pop stem');
  assert.equal(m2Comp.capabilities?.exhaustTipCount, 4);
  assert.ok(m2Comp.builtInBodyKits && m2Comp.builtInBodyKits.slots.length === 8);
  assert.ok(fs.existsSync(path.resolve('public/models/vehicles/bmw_m2_competition_2018.glb')));
  assert.ok(fs.existsSync(path.resolve('public/models/vehicles/thumb_bmw_m2_competition.jpg')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/bmw_m2_competition/start.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/bmw_m2_competition/idle.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/bmw_m2_competition/start_idle.wav')));
  assert.equal(fs.existsSync(path.resolve('public/audio/vehicles/bmw_m2_competition/rev.wav')), false, 'Removed rev.wav must stay deleted');
  assert.equal(fs.existsSync(path.resolve('public/audio/vehicles/bmw_m2_competition/on_1600.wav')), false, 'Removed rev loop WAVs must stay deleted');
  assert.equal(fs.existsSync(path.resolve('public/audio/vehicles/bmw_m2_competition/pop.wav')), false, 'Removed pop.wav must stay deleted');
  assert.equal('no_audio' in ENGINE_SOUND_PACKS, false, 'ENGINE_SOUND_PACKS must not contain empty no_audio entry');

  // Engine swaps on BMW M2 Competition keep its uploaded banner start+idle audio intact
  const swappedM2 = getEffectiveVehicleSpecs(m2Comp, { engineId: 'v8_40_biturbo' });
  assert.equal(swappedM2.engineSoundProfile, 'bmw_m2_competition_s55_i6');
  assert.equal(swappedM2.swapSoundProfile, 'bmw_m2_competition_s55_i6');
  assert.equal(swappedM2.swapAudioClips?.startOnly, true);
  assert.ok(swappedM2.swapAudioClips?.continuousStartIdle?.includes('/bmw_m2_competition/start_idle.wav'));

  // Older save that only seeded Hellcat must immediately grant bmw_m2_competition_2018 in ownedIds
  const prevInv = getGarageInventoryState();
  importGarageStateSnapshot({
    ownedIds: ['dodge_challenger_srt_hellcat'],
    seededBuiltInIds: ['dodge_challenger_srt_hellcat'],
    accountStarterSeeded: true,
    favoriteIds: [],
    favoriteVinylIds: [],
    selectedOwnedId: 'dodge_challenger_srt_hellcat',
    customCars: [],
    upgradeOverrides: {},
  });
  assert.ok(
    getOwnedVehicles().some((c) => c.id === 'bmw_m2_competition_2018'),
    'Newly added built-in BMW M2 Competition must appear immediately in garage',
  );
  importGarageStateSnapshot(prevInv);

  const { computeSuperchargerAggression: calcScAgg, resolveEngineProfileForVehicle: resolveProf } =
    await import('./garageVehicles');
  assert.equal(resolveProf({ brand: 'Dodge', name: 'Challenger SRT Hellcat' }), 'dodge_hellcat_v8');
  assert.equal(resolveProf({ brand: 'BMW', name: 'M2 Competition (2018)' }), 'bmw_m2_competition_s55_i6');
  assert.ok(
    calcScAgg({ profile: 'dodge_hellcat_v8', engineId: 'stock', turboTier: 0, ecuStage: 0 }) >= 1.0,
    'Dodge Hellcat must have active supercharger whine even stock',
  );
  assert.equal(
    calcScAgg({ profile: 'bmw_m2_competition_s55_i6', engineId: 'stock', turboTier: 3, ecuStage: 2 }),
    0,
    'BMW M2 Competition must have 0 supercharger whine',
  );
  // 3rd car: BMW X6 M Competition (2020) — purchasable dealership car, real uploaded S63 V8 audio, 7 built-in body swap slots (40 parts)
  const x6m = UPLOADED_GARAGE_CARS[2];
  assert.equal(x6m.id, 'bmw_x6_m_competition_2020');
  assert.equal(x6m.brand, 'BMW');
  assert.equal(x6m.thumbnailUrl, '/models/vehicles/thumb_bmw_x6_m_competition.jpg');
  assert.ok(x6m.priceCash > 0, 'BMW X6 M Competition must be purchasable in the dealership');
  assert.equal(x6m.physics.engineProfile, 'bmw_x6_m_competition_s63_v8');
  assert.equal(x6m.physics.audioClips.silent, undefined);
  assert.equal(x6m.physics.audioClips.startOnly, true);
  assert.equal(x6m.physics.audioClips.singleRevLoop, false);
  assert.ok(x6m.physics.audioClips.continuousStartIdle?.includes('/bmw_x6_m_competition/start_idle.wav'));
  assert.equal(x6m.physics.audioClips.onLoops?.length ?? 0, 0, 'BMW X6 M Competition must not include fake rev onLoops');
  assert.equal(x6m.physics.audioClips.offLoops?.length ?? 0, 0, 'BMW X6 M Competition must not include fake offLoops');
  assert.equal(x6m.capabilities?.exhaustTipCount, 4);
  assert.equal(x6m.capabilities?.hasBounceSuspension, true, 'BMW X6 M Competition must enable bounce suspension');
  assert.notEqual(m2Comp.capabilities?.hasBounceSuspension, true, 'BMW M2 Competition must NOT have bounce suspension');
  assert.notEqual(UPLOADED_GARAGE_CARS[0].capabilities?.hasBounceSuspension, true, 'Dodge Hellcat must NOT have bounce suspension');
  assert.ok(x6m.builtInBodyKits && x6m.builtInBodyKits.slots.length === 7);
  const totalX6mOptions = x6m.builtInBodyKits.slots.reduce((sum, s) => sum + s.options.length, 0);
  assert.equal(totalX6mOptions, 40, 'X6 M body swap catalog must cover all 40 GLB options');
  assert.equal(
    x6m.builtInBodyKits.slots.every((s) => s.options.every((o) => Boolean(o.animationName))),
    true,
    'Every X6 M body swap option must map to its built-in Preview_* GLB animation',
  );
  assert.ok(fs.existsSync(path.resolve('public/models/vehicles/thumb_bmw_x6_m_competition.jpg')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/bmw_x6_m_competition/start.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/bmw_x6_m_competition/idle.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/bmw_x6_m_competition/start_idle.wav')));
  const swappedX6m = getEffectiveVehicleSpecs(x6m, { engineId: 'v8_40_biturbo' });
  assert.equal(swappedX6m.engineSoundProfile, 'bmw_x6_m_competition_s63_v8');
  assert.equal(swappedX6m.swapSoundProfile, 'bmw_x6_m_competition_s63_v8');
  assert.equal(swappedX6m.swapAudioClips?.startOnly, true);
  assert.ok(swappedX6m.swapAudioClips?.continuousStartIdle?.includes('/bmw_x6_m_competition/start_idle.wav'));
  assert.equal(
    resolveProf({ brand: 'BMW', name: 'X6 M Competition (2020)' }),
    'bmw_x6_m_competition_s63_v8',
    'BMW X6 M Competition must resolve to its uploaded S63 V8 audio profile',
  );
  assert.equal(
    getOwnedVehicles().some((c) => c.id === 'bmw_x6_m_competition_2020'),
    false,
    'Purchasable BMW X6 M Competition must not be auto-granted on default inventory',
  );
  assert.equal(
    calcScAgg({ profile: 'bmw_x6_m_competition_s63_v8', engineId: 'stock', turboTier: 3, ecuStage: 2 }),
    0,
    'BMW X6 M Competition twin-turbo V8 must have 0 supercharger whine',
  );
});

test('upgrade shop reads each car exhaust shape: hides exhausts on 0-pipe EV and respects GLB scan on custom cars', async () => {
  const { getOtherUpgradeCatalogForVehicle, getVehicleExhaustTipCount } = await import('./garageVehicles');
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
  removeOwnedVehicle(customEv.id);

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

test('capabilities auto-detect real features and never trigger fake siren or EV mode on Hellcat', async () => {
  const { inspectModelCapabilities } = await import('./vehicleCapabilities');
  const { UPLOADED_GARAGE_CARS } = await import('./garageVehicles');
  const hellcatCar = UPLOADED_GARAGE_CARS.find((c) => c.id === 'dodge_challenger_srt_hellcat');
  assert.ok(hellcatCar);

  const hellcatCaps = inspectModelCapabilities(
    null,
    ['Upgrade_Roof_LightBar', 'Stock_hood', 'Stock_trunk'],
    hellcatCar.capabilities,
    {
      brand: 'Dodge',
      name: 'Challenger SRT Hellcat (2015)',
      modelUrl: '/models/vehicles/dodge_challenger_hellcat_2015.glb',
      isElectric: false,
      drivetrain: 'RWD',
    },
  );
  assert.equal(hellcatCaps.hasSiren, false);
  assert.equal(hellcatCaps.hasOnePedalEv, false);
  assert.equal(hellcatCaps.hasOpeningHood, true);
  assert.equal(hellcatCaps.hasOpeningTrunk, true);
  assert.equal(inspectModelCapabilities(null, [], {}, { brand: 'Mercedes-AMG', name: 'GLE 63 S' }).hasBounceSuspension, true);
  assert.equal(inspectModelCapabilities(null, [], {}, { brand: 'Porsche', name: '911 GT3 RS' }).hasActiveAeroWing, true);
});

test('real articulated coilover shock assemblies exist in playerVehicleManager', () => {
  const playerMgrSrc = fs.readFileSync(path.resolve('src/world/playerVehicleManager.ts'), 'utf8');
  assert.ok(playerMgrSrc.includes('WheelWellShockRig_'), 'Wheel-well articulated coilover shock assemblies must be present');
  assert.ok(!playerMgrSrc.includes('CoiloverStrut_'), 'Legacy stub CoiloverStrut_ must stay removed');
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
