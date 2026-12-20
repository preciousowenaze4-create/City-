import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  computeEngineStemMix,
  computeLoadWeights,
  computeMultiBandWeights,
  estimateEffectivePitchHz,
} from './carAudioMath';
import { ENGINE_SOUND_PACKS, resolveEngineProfileForVehicle, UPLOADED_GARAGE_CARS } from './garageVehicles';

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

test('Multi-band and load weights preserve equal-power sum of squares across RPM range', () => {
  const loops = ENGINE_SOUND_PACKS.bmw_m2_cs_s58_i6.clips.onLoops!;
  assert.ok(loops.length >= 6);

  for (let rpm = 1200; rpm <= 7400; rpm += 250) {
    const w = computeMultiBandWeights(rpm, loops);
    const active = w.filter((x) => x > 1e-6);
    assert.ok(active.length >= 1 && active.length <= 2, `At most 2 bands active at ${rpm}`);
    const powerSum = w.reduce((acc, x) => acc + x * x, 0);
    assert.ok(
      Math.abs(powerSum - 1) < 1e-6,
      `Equal-power sum at ${rpm} was ${powerSum}`,
    );
  }

  for (let load = 0; load <= 1.0001; load += 0.1) {
    const lw = computeLoadWeights(load);
    const power = lw.on * lw.on + lw.off * lw.off;
    assert.ok(Math.abs(power - 1) < 1e-6);
  }
});

test('All 7 vehicle real-recording WAV packs exist, are 44.1kHz PCM, have seamless loops, and single-bark start.wav', () => {
  const publicDir = path.resolve(process.cwd(), 'public');

  const readWav = (urlPath: string) => {
    const full = path.join(publicDir, urlPath.replace(/^\//, ''));
    assert.ok(fs.existsSync(full), `Missing audio asset: ${urlPath}`);
    const buf = fs.readFileSync(full);
    assert.equal(buf.toString('ascii', 0, 4), 'RIFF', `${urlPath} must be RIFF`);
    assert.equal(buf.toString('ascii', 8, 12), 'WAVE', `${urlPath} must be WAVE`);
    const sr = buf.readUInt32LE(24);
    assert.equal(sr, 44100, `${urlPath} must be 44.1kHz`);
    const dataIdx = buf.indexOf(Buffer.from('data'));
    assert.ok(dataIdx >= 36, `${urlPath} missing data chunk`);
    const byteLen = buf.readUInt32LE(dataIdx + 4);
    const n = Math.floor(byteLen / 2);
    const samples = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      samples[i] = buf.readInt16LE(dataIdx + 8 + i * 2) / 32768;
    }
    return { sr, samples };
  };

  for (const [profile, pack] of Object.entries(ENGINE_SOUND_PACKS)) {
    const { clips } = pack;
    assert.ok(clips.onLoops && clips.onLoops.length >= 6, `${profile} needs >= 6 onLoops`);
    assert.ok(clips.offLoops && clips.offLoops.length >= 4, `${profile} needs >= 4 offLoops`);

    const loopUrls = [
      clips.idle,
      clips.onLow,
      clips.onHigh,
      clips.offLow,
      clips.offHigh,
      ...(clips.limiter ? [clips.limiter] : []),
      ...(clips.supercharger ? [clips.supercharger] : []),
      ...clips.onLoops.map((l) => l.url),
      ...clips.offLoops.map((l) => l.url),
    ];

    if (profile === 'dodge_demon_hemi_v8') {
      assert.ok(
        clips.supercharger && clips.supercharger.includes('/dodge_challenger_srt_demon/'),
        `${profile} must expose real Dodge supercharger.wav clip`,
      );
    }

    for (const url of loopUrls) {
      const { sr, samples } = readWav(url);
      assert.ok(samples.length / sr >= 0.15, `${url} too short`);
      const seam = Math.abs(samples[0] - samples[samples.length - 1]);
      assert.ok(seam < 0.005, `${url} loop seam discontinuity too large: ${seam}`);

      const win50 = Math.floor(sr * 0.05);
      const chunks50 = Math.floor(samples.length / win50);
      let min50 = Infinity;
      let max50 = 0;
      for (let c = 0; c < chunks50; c++) {
        let sq = 0;
        for (let i = 0; i < win50; i++) {
          const v = samples[c * win50 + i];
          sq += v * v;
        }
        const rms = Math.sqrt(sq / win50);
        if (rms < min50) min50 = rms;
        if (rms > max50) max50 = rms;
      }
      const ratio50 = max50 / Math.max(1e-6, min50);
      assert.ok(
        ratio50 <= 1.45,
        `${url} envelope wavers too much (50ms max/min RMS = ${ratio50.toFixed(2)})`,
      );
    }

    if (clips.pop) {
      const { sr, samples } = readWav(clips.pop);
      assert.ok(samples.length / sr >= 0.10, `${clips.pop} too short`);
    }

    // Verify start.wav has ONE initial cold-start catch bark followed by monotonic settled tail
    const startSamples = readWav(clips.start).samples;
    const binRms = (fromSec: number, toSec: number) => {
      const i0 = Math.floor(fromSec * 44100);
      const i1 = Math.min(startSamples.length, Math.floor(toSec * 44100));
      let sum = 0;
      for (let i = i0; i < i1; i++) sum += startSamples[i] * startSamples[i];
      return Math.sqrt(sum / Math.max(1, i1 - i0));
    };
    const barkRms = binRms(0.45, 0.85);
    const settleRms = binRms(1.05, 1.42);
    assert.ok(
      barkRms > settleRms * 1.25,
      `${profile} start.wav must bark once (${barkRms.toFixed(3)}) then settle cleanly (${settleRms.toFixed(3)})`,
    );
  }
});

test('resolveEngineProfileForVehicle gives distinct authentic profiles and never reuses BMW sound for Honda or other cars', () => {
  // Honda Civic Type R (including 2020/2023+ models) must receive honda_k20a_i4, NEVER BMW
  const hondaProfile = resolveEngineProfileForVehicle({
    brand: 'Honda',
    name: 'Civic Type R',
  });
  assert.equal(hondaProfile, 'honda_k20a_i4');
  assert.notEqual(hondaProfile, 'bmw_m2_cs_s58_i6');

  const honda2023Profile = resolveEngineProfileForVehicle({
    brand: 'Honda',
    name: 'Civic Type R 2023',
  });
  assert.equal(honda2023Profile, 'honda_k20a_i4');
  assert.notEqual(honda2023Profile, 'bmw_m2_cs_s58_i6');

  // Honda K20A multi-band stem weights climb smoothly from 880 idle to 8600 redline
  const hondaPack = ENGINE_SOUND_PACKS.honda_k20a_i4;
  let prevHondaHz = 0;
  for (let rpm = hondaPack.idleRpm; rpm <= hondaPack.redlineRpm; rpm += 200) {
    const mix = computeEngineStemMix({
      rpm,
      throttle: 0.9,
      smoothedLoad: 0.9,
      idleRpm: hondaPack.idleRpm,
      redlineRpm: hondaPack.redlineRpm,
      stemRpms: hondaPack.clips.stemRpms!,
      inGear: true,
      sportMode: true,
    });
    const effHz = estimateEffectivePitchHz(mix, {
      idle: 29.3,
      onLow: 80.0,
      onHigh: 193.3,
    });
    assert.ok(effHz > prevHondaHz, `Expected Honda monotonic pitch at ${rpm} RPM`);
    prevHondaHz = effHz;
  }

  // BMW M2 CS must receive bmw_m2_cs_s58_i6
  const bmwProfile = resolveEngineProfileForVehicle({
    brand: 'BMW',
    name: 'M2 CS',
  });
  assert.equal(bmwProfile, 'bmw_m2_cs_s58_i6');

  // American muscle / V8
  const v8Profile = resolveEngineProfileForVehicle({
    brand: 'Ford',
    name: 'Mustang GT V8',
  });
  assert.equal(v8Profile, 'american_v8_muscle');

  // Supercar V10
  const v10Profile = resolveEngineProfileForVehicle({
    brand: 'Lamborghini',
    name: 'Huracan V10',
  });
  assert.equal(v10Profile, 'exotic_v10_supercar');

  // Modern 2020+ Turbo I4 Sport
  const turboI4Profile = resolveEngineProfileForVehicle({
    brand: 'Volkswagen',
    name: 'Golf R 2.0T',
  });
  assert.equal(turboI4Profile, 'turbo_i4_sport');

  // Modern GT V6
  const v6Profile = resolveEngineProfileForVehicle({
    brand: 'Nissan',
    name: 'GT-R Twin-Turbo V6',
  });
  assert.equal(v6Profile, 'modern_gt_v6');
});

