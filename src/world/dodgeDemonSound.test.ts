import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  computeDodgeMixAndPitch,
  DODGE_ENGINE_CFG,
  loadDodgeSoundsData,
  stepDodgeRpmModel,
} from './dodgeDemonSound';

test('Dodge SRT Demon embedded sounds-data module loads non-empty start, idle, and load MP3 streams', async () => {
  const sounds = await loadDodgeSoundsData();
  assert.ok(sounds, 'loadDodgeSoundsData must load SOUNDS');
  assert.ok(sounds.start.length > 50_000, 'start stream must be populated');
  assert.ok(sounds.idle.length > 5_000, 'idle stream must be populated');
  assert.ok(sounds.load.length > 10_000, 'load stream must be populated');
});

test('Dodge RPM model matches engine-sound_1320f181.js neutral/gear ramp, 6600->6300 rev limiter, lift-off pops, and flames', () => {
  assert.equal(DODGE_ENGINE_CFG.idleRpm, 800);
  assert.equal(DODGE_ENGINE_CFG.redlineRpm, 6600);
  assert.equal(DODGE_ENGINE_CFG.catchAt, 4.0);
  assert.equal(DODGE_ENGINE_CFG.refRpm, 900);

  // Neutral ramps up faster (5.5) than in gear (2.2)
  const neutralStep = stepDodgeRpmModel({
    prevRpm: 800,
    prevThrottle: 0,
    throttle: 1,
    gear: 0,
    dt: 0.05,
    hasActiveNodes: true,
  });
  const gearStep = stepDodgeRpmModel({
    prevRpm: 800,
    prevThrottle: 0,
    throttle: 1,
    gear: 1,
    dt: 0.05,
    hasActiveNodes: true,
  });
  assert.ok(neutralStep.rpm > gearStep.rpm, 'Neutral rev must climb faster than loaded gear pull');

  // Limiter drops ceiling from 6600 to 6300 once rpm >= 6550
  const limiterStep = stepDodgeRpmModel({
    prevRpm: 6560,
    prevThrottle: 1,
    throttle: 1,
    gear: 0,
    dt: 0.05,
    hasActiveNodes: true,
  });
  assert.ok(limiterStep.rpm < 6560, 'Rev limiter must bounce RPM down toward 6300');
  assert.ok(limiterStep.flameLevel > 0.85, 'Redline WOT must trigger exhaust flame level');

  // Lift-off overrun pop fires only when prevThrottle > 0.6, throttle < 0.15, and rpm > 3300
  const popStep = stepDodgeRpmModel({
    prevRpm: 5200,
    prevThrottle: 0.9,
    throttle: 0.0,
    gear: 0,
    dt: 0.016,
    hasActiveNodes: true,
  });
  assert.ok(popStep.popStrength > 0.4, 'Hard lift-off at 5200 RPM must trigger exhaust pop');

  const noPopIdle = stepDodgeRpmModel({
    prevRpm: 1600,
    prevThrottle: 0.9,
    throttle: 0.0,
    gear: 0,
    dt: 0.016,
    hasActiveNodes: true,
  });
  assert.equal(noPopIdle.popStrength, 0, 'Low-RPM lift-off must not trigger pop');
});

test('Dodge mix & sqrt pitch formula matches engine-sound_1320f181.js curves across 800..6600 RPM', () => {
  const idleMix = computeDodgeMixAndPitch(800, 0);
  assert.ok(Math.abs(idleMix.pitch - Math.sqrt(800 / 900)) < 1e-6);
  assert.ok(idleMix.idleGain > idleMix.loadGain);

  const highMix = computeDodgeMixAndPitch(6600, 1);
  assert.equal(highMix.pitch, DODGE_ENGINE_CFG.maxRate);
  assert.ok(Math.abs(highMix.idleGain - 0) < 1e-6);
  assert.ok(Math.abs(highMix.loadGain - 1.0) < 1e-6);

  const actorsSrc = fs.readFileSync(path.resolve('src/world/openWorldActors.ts'), 'utf8');
  assert.ok(actorsSrc.includes('isDodgeDemon ? 4.0 : 0.36'), 'Ignition crankTimer must match catchAt = 4.0');
  const carAudioSrc = fs.readFileSync(path.resolve('src/world/carAudioEngine.ts'), 'utf8');
  assert.ok(!carAudioSrc.includes('dodge_challenger_srt_hellcat'), 'CarAudioEngine must not reference deleted WAV folder');
});
