import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTvPairingDeepLink,
  computeSteerFromArcPointer,
  createDefaultTvControllerInput,
  extractTvPairingCodeFromScan,
  formatTvPairingCodeDisplay,
  generateTvPairingCode,
  hasSmartTvBrowserGlobal,
  isSmartTvUserAgent,
  isValidTvPairingCode,
  normalizeTvPairingCode,
  parseTvUrlIntent,
  sanitizeTvInputPacket,
  sanitizeTvProfileSyncPayload,
  sanitizeTvTelemetryPacket,
} from './tvRemoteProtocol';
import { generateQrMatrix } from './tvQrMatrix';
import { resolveAppGateState } from '../lib/pwaEnvironment';

test('TV pairing code generator produces 6 valid uppercase non-ambiguous characters', () => {
  for (let i = 0; i < 25; i++) {
    const code = generateTvPairingCode();
    assert.equal(code.length, 6);
    assert.equal(isValidTvPairingCode(code), true);
    assert.equal(/[01OI]/.test(code), false);
  }
  assert.equal(normalizeTvPairingCode('ab-c 234'), 'ABC234');
  assert.equal(formatTvPairingCodeDisplay('ABC234'), 'ABC 234');
});

test('Smart TV browser detection and URL intent routing work across Samsung/LG/TCL/MiTV/Android TV and mobile', () => {
  assert.equal(
    isSmartTvUserAgent(
      'Mozilla/5.0 (SMART-TV; LINUX; Tizen 7.0) AppleWebKit/537.36 (KHTML, like Gecko) Version/7.0 TV Safari/537.36',
    ),
    true,
  );
  assert.equal(
    isSmartTvUserAgent('Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36'),
    true,
  );
  assert.equal(
    isSmartTvUserAgent('Mozilla/5.0 (X11; Linux armv7l) AppleWebKit/537.36 LGE/10.0 Safari/537.36'),
    true,
  );
  assert.equal(
    isSmartTvUserAgent('Mozilla/5.0 (Linux; Android 11; MiTV-MSSP2) AppleWebKit/537.36 Chrome/90.0.4430.210 Safari/537.36'),
    true,
  );
  assert.equal(
    isSmartTvUserAgent('Mozilla/5.0 (Linux; Android 12; TCL Google TV Leanback) AppleWebKit/537.36 Chrome/96.0.4664.104 Safari/537.36'),
    true,
  );
  assert.equal(
    isSmartTvUserAgent('Mozilla/5.0 (Linux armv7l) AppleWebKit/537.36 Chrome/87.0.4280.141 Safari/537.36 OPR/46.0.2207.0 OMI/4.21.0.273.PhilipsTV'),
    true,
  );
  assert.equal(
    isSmartTvUserAgent('Mozilla/5.0 (X11; Linux armv7l) AppleWebKit/537.36 Vewd/4.0 TV Safari/537.36'),
    true,
  );
  assert.equal(
    isSmartTvUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148'),
    false,
  );
  assert.equal(
    isSmartTvUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'),
    false,
  );
  assert.equal(hasSmartTvBrowserGlobal({ PalmSystem: {} }), true);
  assert.equal(hasSmartTvBrowserGlobal({ webOS: {} }), true);
  assert.equal(hasSmartTvBrowserGlobal({ tizen: {} }), true);
  assert.equal(hasSmartTvBrowserGlobal({}), false);

  const tvIntent = parseTvUrlIntent('?tv=1', 'Mozilla/5.0');
  assert.equal(tvIntent.isTvDevice, true);
  assert.equal(tvIntent.startInTvHost, true);
  assert.equal(tvIntent.pairCodeFromUrl, null);

  const lgGlobalIntent = parseTvUrlIntent(
    '',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/108.0.0.0 Safari/537.36',
    true,
  );
  assert.equal(lgGlobalIntent.isTvDevice, true);
  assert.equal(lgGlobalIntent.startInTvHost, true);

  const tvLowIntent = parseTvUrlIntent('?tvlow=1', 'Mozilla/5.0');
  assert.equal(tvLowIntent.isTvDevice, true);
  assert.equal(tvLowIntent.startInTvHost, true);

  const notvIntent = parseTvUrlIntent('?notv=1&tv=1', 'Mozilla/5.0');
  assert.equal(notvIntent.isTvDevice, false);
  assert.equal(notvIntent.startInTvHost, false);

  const phonePairIntent = parseTvUrlIntent('?tvpair=k9m4p2', 'Mozilla/5.0 iPhone');
  assert.equal(phonePairIntent.isTvDevice, false);
  assert.equal(phonePairIntent.startInTvHost, false);
  assert.equal(phonePairIntent.pairCodeFromUrl, 'K9M4P2');

  assert.equal(
    isSmartTvUserAgent(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    ),
    false,
  );
  assert.equal(
    isSmartTvUserAgent('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15'),
    false,
  );

  assert.equal(
    extractTvPairingCodeFromScan('https://garage.example.com/?tvpair=74v8mn'),
    '74V8MN',
  );
  assert.equal(extractTvPairingCodeFromScan('74V 8MN'), '74V8MN');
  assert.equal(extractTvPairingCodeFromScan('https://garage.example.com/'), null);

  assert.equal(
    buildTvPairingDeepLink('https://garage.example.com/', 'k9m 4p2'),
    'https://garage.example.com/?tvpair=K9M4P2',
  );
});

test('resolveAppGateState allows Smart TVs, ?tv=1, ?tvpair scans, and direct mobile browsers to boot', () => {
  assert.equal(
    resolveAppGateState({ isMobile: true, isInstalled: false, isTvDevice: true }),
    'ready',
  );
  assert.equal(
    resolveAppGateState({ isMobile: true, isInstalled: false, hasTvPairCode: true }),
    'ready',
  );
  assert.equal(
    resolveAppGateState({ isMobile: true, isInstalled: false, isTvDevice: false }),
    'ready',
  );
});

test('computeSteerFromArcPointer maps top/center/bottom thumb positions symmetrically with deadzone', () => {
  const rect = { left: 0, top: 100, width: 200, height: 240 };
  assert.equal(computeSteerFromArcPointer(100, 220, rect), 0);
  const topLeftSteer = computeSteerFromArcPointer(100, 115, rect);
  const bottomRightSteer = computeSteerFromArcPointer(100, 325, rect);
  assert.ok(topLeftSteer < -0.8, `expected < -0.8 got ${topLeftSteer}`);
  assert.ok(bottomRightSteer > 0.8, `expected > 0.8 got ${bottomRightSteer}`);
});

test('sanitizeTvInputPacket and sanitizeTvTelemetryPacket clamp fields and preserve online room flags', () => {
  const base = createDefaultTvControllerInput();
  const parsed = sanitizeTvInputPacket({
    ...base,
    steer: -99,
    throttle: 4.5,
    gear: 'INVALID',
    manualGear: 99,
    driveCameraIdx: -2,
    horn: 1,
  });
  assert.ok(parsed);
  assert.equal(parsed.steer, -1);
  assert.equal(parsed.throttle, 1);
  assert.equal(parsed.gear, 'D');
  assert.equal(parsed.manualGear, 8);
  assert.equal(parsed.driveCameraIdx, 0);
  assert.equal(parsed.horn, true);

  const tel = sanitizeTvTelemetryPacket({
    speedKmh: 9999,
    rpm: -50,
    engineState: 'running',
    gearLabel: 'S',
    fuelLevel: 150,
    inOnlineRoom: true,
    onlineRoomCount: 6,
    onlineRoomLabel: 'Midtown NYC · GLOBAL',
    tvScreenMode: 'menu',
    tvMenuTab: 'friends',
    tvMenuPrompt: 'friend_id',
    tvNotice: '  Added friend!  ',
  });
  assert.ok(tel);
  assert.equal(tel.speedKmh, 500);
  assert.equal(tel.rpm, 0);
  assert.equal(tel.engineState, 'running');
  assert.equal(tel.gearLabel, 'S');
  assert.equal(tel.fuelLevel, 100);
  assert.equal(tel.inOnlineRoom, true);
  assert.equal(tel.onlineRoomCount, 6);
  assert.equal(tel.onlineRoomLabel, 'Midtown NYC · GLOBAL');
  assert.equal(tel.tvScreenMode, 'menu');
  assert.equal(tel.tvMenuTab, 'friends');
  assert.equal(tel.tvMenuPrompt, 'friend_id');
  assert.equal(tel.tvNotice, 'Added friend!');

  const badMenuTel = sanitizeTvTelemetryPacket({
    tvScreenMode: 'bogus',
    tvMenuTab: 'settings',
    tvMenuPrompt: 'password',
  });
  assert.ok(badMenuTel);
  assert.equal(badMenuTel.tvScreenMode, undefined);
  assert.equal(badMenuTel.tvMenuTab, undefined);
  assert.equal(badMenuTel.tvMenuPrompt, undefined);
});

test('sanitizeTvProfileSyncPayload validates identity, provider, balances, and owned cars', () => {
  const safe = sanitizeTvProfileSyncPayload({
    displayName: '   AceDriver   ',
    avatarId: 'modular_female_01',
    playerId: 'id: abc-1234',
    signedInEmail: 'ace@example.com',
    authProvider: 'google',
    selectedCarId: 'bmw_m2_cs',
    cash: -400,
    coins: 120.6,
    ownedCars: [
      {
        carId: 'bmw_m2_cs',
        vehicle: {
          carId: 'bmw_m2_cs',
          name: 'BMW M2 CS',
          brand: 'BMW',
          modelUrl: '/models/bmw_m2_cs.glb',
          horsepower: 444,
          torqueNm: 550,
          weightKg: 1550,
          drivetrain: 'RWD',
          engineProfile: 'bmw_m2_cs_s58_i6',
          paintHex: '#1D4ED8',
          exteriorFinish: 'Metallic',
          vinylCount: 0,
          modCount: 2,
          upgradePatch: {},
        },
      },
      {
        // Unsafe javascript: URL must be dropped cleanly
        carId: 'bad_car',
        vehicle: {
          carId: 'bad_car',
          name: 'Bad',
          brand: 'X',
          modelUrl: 'javascript:alert(1)',
        },
      },
    ],
  });
  assert.ok(safe);
  assert.equal(safe.displayName, 'AceDriver');
  assert.equal(safe.avatarId, 'modular_female_01');
  assert.equal(safe.playerId, 'IDABC1234');
  assert.equal(safe.authProvider, 'google');
  assert.equal(safe.cash, 0);
  assert.equal(safe.coins, 121);
  assert.equal(safe.ownedCars.length, 1);
  assert.equal(safe.ownedCars[0].carId, 'bmw_m2_cs');
  assert.equal(safe.selectedCarId, 'bmw_m2_cs');
});

test('generateQrMatrix produces valid square QR matrix with intact 7x7 finder patterns', () => {
  const qr = generateQrMatrix('https://garage.example.com/?tvpair=K9M4P2');
  assert.ok(qr.size >= 21 && qr.size <= 41);
  assert.equal(qr.modules.length, qr.size);
  assert.equal(qr.modules[0].length, qr.size);
  assert.equal(qr.modules[0][0], true);
  assert.equal(qr.modules[0][6], true);
  assert.equal(qr.modules[6][0], true);
  assert.equal(qr.modules[3][3], true);
  assert.equal(qr.modules[1][1], false);
  assert.equal(qr.modules[0][qr.size - 1], true);
  assert.equal(qr.modules[3][qr.size - 4], true);
  assert.equal(qr.modules[qr.size - 1][0], true);
  assert.equal(qr.modules[qr.size - 4][3], true);
});
