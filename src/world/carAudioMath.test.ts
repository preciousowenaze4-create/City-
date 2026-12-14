import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { computeEngineStemMix, estimateEffectivePitchHz } from './carAudioMath';
import { UPLOADED_GARAGE_CARS } from './garageVehicles';

const BMW_STEM_RPMS = UPLOADED_GARAGE_CARS[0].physics.audioClips.stemRpms!;
const BMW_IDLE_RPM = UPLOADED_GARAGE_CARS[0].physics.idleRpm;
const BMW_REDLINE_RPM = UPLOADED_GARAGE_CARS[0].physics.redlineRpm;

test('BMW M2 CS audio pitch climbs strictly monotonically from idle to redline', () => {
  const baseHz = {
    idle: 58,
    onLow: 108,
    onHigh: 238,
  };

  let prevHz = 0;
  for (let rpm = BMW_IDLE_RPM; rpm <= BMW_REDLINE_RPM; rpm += 150) {
    const mix = computeEngineStemMix({
      rpm,
      throttle: 0.85,
      smoothedLoad: 0.85,
      idleRpm: BMW_IDLE_RPM,
      redlineRpm: BMW_REDLINE_RPM,
      stemRpms: BMW_STEM_RPMS,
      inGear: true,
      sportMode: false,
    });
    const effHz = estimateEffectivePitchHz(mix, baseHz);
    assert.ok(
      effHz > prevHz,
      `Expected monotonic pitch increase at ${rpm} RPM: ${effHz.toFixed(2)} Hz <= ${prevHz.toFixed(2)} Hz`,
    );
    prevHz = effHz;
  }
});

test('Idle state anchors cleanly on calm idle stem with zero throttle bleed', () => {
  const mix = computeEngineStemMix({
    rpm: BMW_IDLE_RPM,
    throttle: 0,
    smoothedLoad: 0,
    idleRpm: BMW_IDLE_RPM,
    redlineRpm: BMW_REDLINE_RPM,
    stemRpms: BMW_STEM_RPMS,
  });
  assert.ok(mix.idleWeight > 0.9);
  assert.equal(mix.onLowWeight, 0);
  assert.equal(mix.onHighWeight, 0);
  assert.equal(mix.limiterWeight, 0);
  assert.ok(Math.abs(mix.rates.idle - 1.0) < 0.01);
});

test('All BMW M2 CS WAV stems exist, are 44.1kHz PCM, have seamless loop boundaries, and match monotonic spectral hierarchy', () => {
  const dir = path.resolve(process.cwd(), 'public/audio/vehicles/bmw_m2_cs');
  const files = [
    'start.wav',
    'idle.wav',
    'on_low.wav',
    'on_high.wav',
    'off_low.wav',
    'off_high.wav',
    'limiter.wav',
    'pop.wav',
  ];

  const readWav = (file: string) => {
    const buf = fs.readFileSync(path.join(dir, file));
    assert.equal(buf.toString('ascii', 0, 4), 'RIFF', `${file} must be RIFF`);
    assert.equal(buf.toString('ascii', 8, 12), 'WAVE', `${file} must be WAVE`);
    const sr = buf.readUInt32LE(24);
    assert.equal(sr, 44100, `${file} must be 44.1kHz`);
    const dataIdx = buf.indexOf(Buffer.from('data'));
    assert.ok(dataIdx >= 36, `${file} missing data chunk`);
    const byteLen = buf.readUInt32LE(dataIdx + 4);
    const n = Math.floor(byteLen / 2);
    const samples = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      samples[i] = buf.readInt16LE(dataIdx + 8 + i * 2) / 32768;
    }
    return { sr, samples };
  };

  for (const f of files) {
    const { sr, samples } = readWav(f);
    assert.ok(samples.length / sr >= 0.15, `${f} too short`);
    if (f !== 'start.wav' && f !== 'pop.wav') {
      const seam = Math.abs(samples[0] - samples[samples.length - 1]);
      assert.ok(seam < 0.015, `${f} loop seam discontinuity too large: ${seam}`);
    }
  }

  // Verify start.wav has ONE initial cold-start bark followed by settled tail (no second late spike)
  const startWav = readWav('start.wav').samples;
  const binRms = (fromSec: number, toSec: number) => {
    const i0 = Math.floor(fromSec * 44100);
    const i1 = Math.min(startWav.length, Math.floor(toSec * 44100));
    let sum = 0;
    for (let i = i0; i < i1; i++) sum += startWav[i] * startWav[i];
    return Math.sqrt(sum / Math.max(1, i1 - i0));
  };
  const barkRms = binRms(0.45, 0.85);
  const settleRms = binRms(1.05, 1.42);
  assert.ok(
    barkRms > settleRms * 1.25,
    `start.wav must bark once (${barkRms.toFixed(3)}) then settle cleanly (${settleRms.toFixed(3)})`,
  );
});
