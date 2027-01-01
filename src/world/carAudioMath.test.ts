import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  computeEngineStemMix,
  computeLoadWeights,
  computeMultiBandWeights,
  computeSpatialCarAudio,
  estimateEffectivePitchHz,
} from './carAudioMath';
import {
  computeSynchronizedDriveRpm,
  EngineFlameEmitter,
  runDefaultSyncSweep,
  ThrottleLoadController,
} from './engineAudioController';
import { ENGINE_SOUND_PACKS, resolveEngineProfileForVehicle } from './garageVehicles';

const BMW_STEM_RPMS = ENGINE_SOUND_PACKS.bmw_m2_cs_s58_i6.clips.stemRpms!;
const BMW_IDLE_RPM = ENGINE_SOUND_PACKS.bmw_m2_cs_s58_i6.idleRpm;
const BMW_REDLINE_RPM = ENGINE_SOUND_PACKS.bmw_m2_cs_s58_i6.redlineRpm;

test('BMW M2 CS audio pitch climbs strictly monotonically from idle to redline', () => {
  const baseHz = {
    idle: 39.0,
    onLow: 80.0,
    onHigh: 250.0,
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
  assert.ok(loops.length >= 7);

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

test('All 8 vehicle real-recording packs keep full multi-RPM onLoops/offLoops, real twin-screw SC body, and clean startup/decel engine code', () => {
  const publicDir = path.resolve(process.cwd(), 'public');

  const readWav = (urlPath: string) => {
    const cleanPath = urlPath.split('?')[0].replace(/^\//, '');
    const full = path.join(publicDir, cleanPath);
    assert.ok(fs.existsSync(full), `Missing audio asset: ${urlPath}`);
    const buf = fs.readFileSync(full);
    assert.equal(buf.toString('ascii', 0, 4), 'RIFF', `${urlPath} must be RIFF`);
    assert.equal(buf.toString('ascii', 8, 12), 'WAVE', `${urlPath} must be WAVE`);
    const sr = buf.readUInt32LE(24);
    assert.ok(sr === 44100 || sr === 48000, `${urlPath} sample rate must be 44.1kHz or 48kHz (got ${sr})`);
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
    if (clips.startOnly || clips.singleRevLoop) {
      assert.ok(clips.continuousStartIdle, `${profile} pack must define continuousStartIdle`);
      const idleWav = readWav(clips.idle);
      const seam = Math.abs(idleWav.samples[0] - idleWav.samples[idleWav.samples.length - 1]);
      assert.ok(seam < 0.005, `${clips.idle} loop seam discontinuity too large: ${seam}`);
      const startIdleWav = readWav(clips.continuousStartIdle);
      assert.ok(startIdleWav.samples.length / startIdleWav.sr >= 2.0, `${clips.continuousStartIdle} too short`);
      const startWav = readWav(clips.start);
      const binRms = (fromSec: number, toSec: number) => {
        const i0 = Math.floor(fromSec * startWav.sr);
        const i1 = Math.min(startWav.samples.length, Math.floor(toSec * startWav.sr));
        let sum = 0;
        for (let i = i0; i < i1; i++) sum += startWav.samples[i] * startWav.samples[i];
        return Math.sqrt(sum / Math.max(1, i1 - i0));
      };
      const isX6m = profile === 'bmw_x6_m_competition_s63_v8';
      const barkRms = isX6m ? binRms(0.72, 1.48) : binRms(0.80, 1.00);
      const settleRms = isX6m ? binRms(1.52, 1.95) : binRms(1.05, 1.26);
      assert.ok(
        barkRms > settleRms * 1.5,
        `${profile} start.wav must catch bark (${barkRms.toFixed(3)}) then settle into idle (${settleRms.toFixed(3)})`,
      );
      if (clips.singleRevLoop) {
        assert.equal(clips.onLoops?.length ?? 0, 1, `${profile} singleRevLoop pack must define exactly 1 rev loop`);
        const revWav = readWav(clips.onLoops![0].url);
        assert.ok(revWav.samples.length / revWav.sr >= 2.0, `${clips.onLoops![0].url} too short`);
        const revSeam = Math.abs(revWav.samples[0] - revWav.samples[revWav.samples.length - 1]);
        assert.ok(revSeam < 0.005, `${clips.onLoops![0].url} loop seam discontinuity too large: ${revSeam}`);
        const win50 = Math.floor(revWav.sr * 0.05);
        const chunks50 = Math.floor(revWav.samples.length / win50);
        let min50 = Infinity;
        let max50 = 0;
        for (let c = 0; c < chunks50; c++) {
          let sq = 0;
          for (let i = 0; i < win50; i++) {
            const v = revWav.samples[c * win50 + i];
            sq += v * v;
          }
          const rms = Math.sqrt(sq / win50);
          if (rms < min50) min50 = rms;
          if (rms > max50) max50 = rms;
        }
        const ratio50 = max50 / Math.max(1e-6, min50);
        assert.ok(
          ratio50 <= 1.5,
          `${clips.onLoops![0].url} envelope wavers too much (50ms max/min RMS = ${ratio50.toFixed(2)})`,
        );
      } else {
        assert.equal(clips.onLoops?.length ?? 0, 0, `${profile} startOnly pack must not ship fake onLoops`);
      }
      continue;
    }
    if (profile === 'librecorsa_f1_2026') {
      assert.ok(clips.onLoops && clips.onLoops.length >= 10, `${profile} must preserve >= 10 real onLoops stems`);
      assert.ok(clips.limiter, `${profile} must include limiter stem`);
    } else {
      assert.ok(clips.onLoops && clips.onLoops.length >= 7, `${profile} must preserve >= 7 real onLoops stems`);
      assert.ok(clips.offLoops && clips.offLoops.length >= 5, `${profile} must preserve >= 5 offLoops references`);
      assert.ok(clips.limiter, `${profile} must include limiter stem`);
    }

    const loopUrls = [
      clips.idle,
      clips.onLow,
      clips.onHigh,
      ...clips.onLoops.map((l) => l.url),
      ...(clips.supercharger ? [clips.supercharger] : []),
    ];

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
      const maxRatio = profile === 'librecorsa_f1_2026' ? 2.5 : 1.35;
      assert.ok(
        ratio50 <= maxRatio,
        `${url} envelope wavers too much (50ms max/min RMS = ${ratio50.toFixed(2)})`,
      );
    }

    if (clips.pop) {
      const { sr, samples } = readWav(clips.pop);
      assert.ok(samples.length / sr >= 0.10, `${clips.pop} too short`);
    }

    // Verify start.wav has initial cold-start catch bark followed by settled tail (or authentic F1 starter)
    const startWav = readWav(clips.start);
    if (profile !== 'librecorsa_f1_2026') {
      const startSamples = startWav.samples;
      const binRms = (fromSec: number, toSec: number) => {
        const i0 = Math.floor(fromSec * startWav.sr);
        const i1 = Math.min(startSamples.length, Math.floor(toSec * startWav.sr));
        let sum = 0;
        for (let i = i0; i < i1; i++) sum += startSamples[i] * startSamples[i];
        return Math.sqrt(sum / Math.max(1, i1 - i0));
      };
      if (clips.continuousStartIdle) {
        const startIdleWav = readWav(clips.continuousStartIdle);
        assert.ok(startIdleWav.samples.length / startIdleWav.sr >= 2.0, `${clips.continuousStartIdle} too short`);
        const barkRms = binRms(0.80, 1.00);
        const settleRms = binRms(1.05, 1.26);
        assert.ok(
          barkRms > settleRms * 1.5,
          `${profile} start.wav must catch bark (${barkRms.toFixed(3)}) then settle into idle (${settleRms.toFixed(3)})`,
        );
      } else {
        const barkRms = binRms(0.45, 0.85);
        const settleRms = binRms(1.05, 1.42);
        assert.ok(
          barkRms > settleRms * 1.25,
          `${profile} start.wav must bark once (${barkRms.toFixed(3)}) then settle cleanly (${settleRms.toFixed(3)})`,
        );
      }
    } else {
      assert.ok(startWav.samples.length / startWav.sr >= 0.5, 'F1 start.wav must be authentic recording >= 0.5s');
    }
  }

  // Verify runtime audio engine uses full multi-band onLoops while avoiding cracked offLoops decel switching and zero synth buzzers
  const engineSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/world/carAudioEngine.ts'), 'utf8');
  assert.ok(engineSrc.includes('on: LoopVoice[];'), 'CarAudioEngine must use full multi-band onLoops array');
  assert.ok(engineSrc.includes('computeMultiBandWeights'), 'CarAudioEngine must crossfade smooth multi-band stems');
  assert.ok(!engineSrc.includes('offLoops'), 'CarAudioEngine must avoid mixing cracked offLoops during pedal release');
  assert.ok(
    (engineSrc.match(/createOscillator/g) ?? []).length <= 1 && !engineSrc.includes('engineOsc'),
    'CarAudioEngine must NOT synthesize fake engine buzzers with raw oscillators',
  );
  assert.ok(!engineSrc.includes('makeInline6RaspCurve'), 'CarAudioEngine must NOT use synthetic waveshaper buzz distortion');
  assert.ok(!engineSrc.includes('getOverrunCrackBuffer'), 'CarAudioEngine must use real pop.wav stems rather than synthesized overrun cracks');
  assert.ok(engineSrc.includes('linearRampToValueAtTime(0, fadeAt + 0.11)'), 'Start clip must fade smoothly before EOF');
  assert.ok(engineSrc.includes('atQuietIdle'), 'Supercharger must silence at quiet idle');
  assert.ok(engineSrc.includes('superchargerLowpass'), 'Supercharger must apply smooth lowpass filter');

  // Verify openWorldActors removes synthetic post-crank flare bounce and suppresses mid-coast D downshift RPM spikes
  const actorsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/world/openWorldActors.ts'), 'utf8');
  assert.ok(actorsSrc.includes('carState.flareTimer = 0;') && !actorsSrc.includes('flarePeak * Math.pow'), 'Startup flare bounce must be disabled');
  assert.ok(actorsSrc.includes('isCoastingOffGas'), 'Automatic D must guard against mid-coast downshift RPM spikes');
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
      onLow: 53.3,
      onHigh: 193.3,
    });
    assert.ok(effHz > prevHondaHz, `Expected Honda monotonic pitch at ${rpm} RPM`);
    prevHondaHz = effHz;
  }

  // Dodge Hellcat V8 multi-band stem weights climb strictly monotonically from 760 idle to 6600 redline
  const hellcatPack = ENGINE_SOUND_PACKS.dodge_hellcat_v8;
  let prevHellcatHz = 0;
  for (let rpm = hellcatPack.idleRpm; rpm <= hellcatPack.redlineRpm; rpm += 200) {
    const mix = computeEngineStemMix({
      rpm,
      throttle: 0.9,
      smoothedLoad: 0.9,
      idleRpm: hellcatPack.idleRpm,
      redlineRpm: hellcatPack.redlineRpm,
      stemRpms: hellcatPack.clips.stemRpms!,
      inGear: true,
      sportMode: true,
    });
    const effHz = estimateEffectivePitchHz(mix, {
      idle: 62.0,
      onLow: 94.0,
      onHigh: 382.0,
    });
    assert.ok(effHz > prevHellcatHz, `Expected Hellcat monotonic pitch at ${rpm} RPM`);
    prevHellcatHz = effHz;
  }

  // BMW M2 CS must receive bmw_m2_cs_s58_i6
  const bmwProfile = resolveEngineProfileForVehicle({
    brand: 'BMW',
    name: 'M2 CS',
  });
  assert.equal(bmwProfile, 'bmw_m2_cs_s58_i6');

  // BMW M2 Competition (2018) uses its own uploaded start + continuous idle profile (no rev clips yet)
  const bmwCompProfile = resolveEngineProfileForVehicle({
    brand: 'BMW',
    name: 'M2 Competition (2018)',
  });
  assert.equal(bmwCompProfile, 'bmw_m2_competition_s55_i6');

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

test('audio provenance manifest documents Dodge Challenger SRT Hellcat, BMW M2 CS, and Honda Civic Type R with Demon removed', () => {
  const vehiclesDir = path.resolve(process.cwd(), 'public/audio/vehicles');
  const creditsPath = path.join(vehiclesDir, 'CREDITS.md');
  const manifestPath = path.join(vehiclesDir, 'manifest.json');

  assert.ok(fs.existsSync(creditsPath), 'CREDITS.md must exist for audio provenance');
  assert.ok(fs.existsSync(manifestPath), 'manifest.json must exist for audio provenance');

  const credits = fs.readFileSync(creditsPath, 'utf8');
  assert.ok(credits.includes('dodge_challenger_srt_hellcat'), 'CREDITS.md must document Dodge Hellcat provenance');
  assert.ok(credits.includes('bmw_m2_cs'), 'CREDITS.md must document BMW M2 CS provenance');
  assert.ok(credits.includes('honda_civic_type_r'), 'CREDITS.md must document Honda Civic Type R provenance');

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.packs.dodge_challenger_srt_demon, undefined, 'Dodge Demon pack must be removed from manifest.json');
  assert.ok(manifest.packs.dodge_challenger_srt_hellcat, 'manifest.json must list dodge_challenger_srt_hellcat');
  assert.equal(
    Object.keys(manifest.packs.dodge_challenger_srt_hellcat.files).length,
    21,
    'dodge_challenger_srt_hellcat pack must catalog all 21 CPM WAV stems',
  );
  assert.ok(manifest.packs.bmw_m2_cs, 'manifest.json must list bmw_m2_cs');
  assert.ok(manifest.packs.honda_civic_type_r, 'manifest.json must list honda_civic_type_r');
  assert.ok(manifest.packs.american_v8_muscle, 'manifest.json must list american_v8_muscle');
  assert.equal(
    fs.existsSync(path.join(vehiclesDir, 'dodge_challenger_srt_demon')),
    false,
    'Old Dodge Demon audio folder must be deleted',
  );
  assert.ok(
    fs.existsSync(path.join(vehiclesDir, 'dodge_challenger_srt_hellcat/start.wav')),
    'Dodge Hellcat CPM audio folder and stems must exist on disk',
  );
});

test('computeSpatialCarAudio attenuates smoothly with walking distance, highlights rear exhaust vs front supercharger, and pans stereo', () => {
  const baseCar = {
    exhaustPos: { x: 0, y: 0.36, z: 2.2 },
    enginePos: { x: 0, y: 0.72, z: -1.45 },
    centerPos: { x: 0, y: 0.65, z: 0 },
    exhaustOutDir: { x: 0, y: 0, z: 1 },
    listenerRight: { x: 1, y: 0, z: 0 },
    insideCabin: false,
  };

  const nearRear = computeSpatialCarAudio({
    ...baseCar,
    listenerPos: { x: 0, y: 1.2, z: 4.4 },
  });
  const walkMid = computeSpatialCarAudio({
    ...baseCar,
    listenerPos: { x: 0, y: 1.6, z: 25 },
  });
  const walkFar = computeSpatialCarAudio({
    ...baseCar,
    listenerPos: { x: 0, y: 1.6, z: 85 },
  });
  const walkOutOfRange = computeSpatialCarAudio({
    ...baseCar,
    listenerPos: { x: 0, y: 1.6, z: 165 },
  });

  assert.ok(nearRear.engineGain > 0.95);
  assert.ok(nearRear.exhaustPopGain > walkMid.exhaustPopGain * 3);
  assert.ok(walkMid.engineGain > walkFar.engineGain);
  assert.ok(walkFar.engineGain > 0 && walkFar.engineGain < 0.12);
  assert.equal(walkOutOfRange.engineGain, 0);
  assert.ok(nearRear.airLowpassHz > walkMid.airLowpassHz);
  assert.ok(walkMid.airLowpassHz > walkFar.airLowpassHz);

  // Camera in front of hood accentuates supercharger & muffles rear tailpipe crack vs standing behind exhaust
  const frontHood = computeSpatialCarAudio({
    ...baseCar,
    listenerPos: { x: 0, y: 1.2, z: -3.6 },
  });
  assert.ok(frontHood.superchargerMul > nearRear.superchargerMul);
  assert.ok(frontHood.exhaustLowpassHz < nearRear.exhaustLowpassHz);
  assert.ok(nearRear.exhaustPopGain > frontHood.exhaustPopGain);

  // Car to the right of camera pans positive; car to the left pans negative
  const carRight = computeSpatialCarAudio({
    ...baseCar,
    listenerPos: { x: -12, y: 1.5, z: 0 },
  });
  const carLeft = computeSpatialCarAudio({
    ...baseCar,
    listenerPos: { x: 12, y: 1.5, z: 0 },
  });
  assert.ok(carRight.enginePan > 0.5 && carRight.exhaustPan > 0.5);
  assert.ok(carLeft.enginePan < -0.5 && carLeft.exhaustPan < -0.5);

  // Closed cockpit keeps balanced stereo centered regardless of world camera vectors
  const cabin = computeSpatialCarAudio({
    ...baseCar,
    listenerPos: { x: -50, y: 1.5, z: 80 },
    insideCabin: true,
  });
  assert.equal(cabin.enginePan, 0);
  assert.equal(cabin.exhaustPan, 0);
  assert.ok(cabin.engineGain > 0.85);

  // CPM wall/enclosure resonance boosts exhaust bass, pop gain, and reverb wet mix
  const nearWallRear = computeSpatialCarAudio({
    ...baseCar,
    listenerPos: { x: 0, y: 1.2, z: 4.4 },
    wallReflection01: 0.85,
    enclosure01: 0.75,
  });
  assert.ok(nearWallRear.reverbWetGain > nearRear.reverbWetGain);
  assert.ok(nearWallRear.exhaustPopGain > nearRear.exhaustPopGain);
  assert.ok(nearWallRear.rearBassDb > nearRear.rearBassDb);

  // Front hood accentuates front engine presence vs rear exhaust accentuating deep tailpipe bass
  assert.ok(frontHood.frontPresenceDb > nearRear.frontPresenceDb);
  assert.ok(nearRear.rearBassDb > frontHood.rearBassDb);
});

test('ThrottleLoadController responds crisply to quick blips and fires single lift-off overrun per release', () => {
  const ctrl = new ThrottleLoadController();
  let tMs = 1000;

  // Quick pedal stab to 1.0 over 40ms
  let out = ctrl.update({ throttle: 1.0, rpmNorm: 0.45, dt: 0.04, nowMs: tMs });
  assert.ok(out.blipSnapActive, 'Sudden throttle stab should activate blipSnapActive');
  assert.ok(out.smoothedLoad > 0.65, `Load should snap sharply on blip (got ${out.smoothedLoad.toFixed(3)})`);
  assert.equal(out.liftOffOverrun, false);

  // Hold briefly then lift off completely at elevated RPM -> triggers overrun once
  tMs += 30;
  out = ctrl.update({ throttle: 0.9, rpmNorm: 0.62, dt: 0.03, nowMs: tMs });
  assert.equal(out.liftOffOverrun, false);

  tMs += 20;
  out = ctrl.update({ throttle: 0, rpmNorm: 0.62, dt: 0.02, nowMs: tMs });
  assert.equal(out.liftOffOverrun, true, 'Releasing throttle after a strong blip at high RPM must trigger lift-off overrun');
  assert.ok(out.liftOffStrength > 0.5);

  // Immediate subsequent zero-throttle frames must NOT re-trigger
  tMs += 20;
  const followUp = ctrl.update({ throttle: 0, rpmNorm: 0.55, dt: 0.02, nowMs: tMs });
  assert.equal(followUp.liftOffOverrun, false);
});

test('computeSynchronizedDriveRpm prevents low-speed redline pinning, climbs monotonically in gear, drops cleanly on upshifts, and blips cleanly in Neutral', () => {
  // At 0..10 km/h in 1st gear with full throttle, RPM must NOT pin at redline
  const fromRest = computeSynchronizedDriveRpm({
    gearMode: 'D',
    activeGearNum: 1,
    liveGears: 7,
    currentRpm: 780,
    speedMs: 0,
    rearWheelSpeedKmh: 0,
    throttle: 1.0,
    brake: false,
    clutchDisengaged: 0,
    idleRpm: 780,
    redlineRpm: 7600,
    activeRatio: 4.81,
    finalDrive: 3.46,
    tireRadiusM: 0.333,
    rearWheelSpinSlip: 0.10,
    torquePowerFactor: 1.0,
    gearEngageDipTimer: 0,
    airborne: false,
    driftMode: false,
    isElectric: false,
    topSpeedKmh: 280,
    engineTier: 0,
    elapsedSec: 1.0,
    dt: 0.016,
  });
  assert.ok(
    fromRest.targetRpm < 2200,
    `1st gear from 0 km/h must not pin near redline (targetRpm=${fromRest.targetRpm})`,
  );

  // Gear upshift from D1 @ 55 km/h into D2 drops RPM crisply
  const inFirstAt55 = computeSynchronizedDriveRpm({
    gearMode: 'D',
    activeGearNum: 1,
    liveGears: 7,
    currentRpm: 6800,
    speedMs: 55 / 3.6,
    rearWheelSpeedKmh: 55,
    throttle: 1.0,
    brake: false,
    clutchDisengaged: 0,
    idleRpm: 780,
    redlineRpm: 7600,
    activeRatio: 4.81,
    finalDrive: 3.46,
    tireRadiusM: 0.333,
    rearWheelSpinSlip: 0.05,
    torquePowerFactor: 1.0,
    gearEngageDipTimer: 0,
    airborne: false,
    driftMode: false,
    isElectric: false,
    topSpeedKmh: 280,
    engineTier: 0,
    elapsedSec: 3.0,
    dt: 0.016,
  });
  const shiftedToSecond = computeSynchronizedDriveRpm({
    gearMode: 'D',
    activeGearNum: 2,
    liveGears: 7,
    currentRpm: inFirstAt55.nextRpm,
    speedMs: 55 / 3.6,
    rearWheelSpeedKmh: 55,
    throttle: 1.0,
    brake: false,
    clutchDisengaged: 0,
    idleRpm: 780,
    redlineRpm: 7600,
    activeRatio: 2.59,
    finalDrive: 3.46,
    tireRadiusM: 0.333,
    rearWheelSpinSlip: 0.05,
    torquePowerFactor: 1.0,
    gearEngageDipTimer: 0.22,
    airborne: false,
    driftMode: false,
    isElectric: false,
    topSpeedKmh: 280,
    engineTier: 0,
    elapsedSec: 3.02,
    dt: 0.05,
  });
  assert.ok(
    shiftedToSecond.coupledWheelRpm < inFirstAt55.coupledWheelRpm * 0.65,
    'Upshifting from D1 to D2 at 55 km/h must drop coupled RPM in ratio proportion',
  );
  assert.ok(
    shiftedToSecond.nextRpm < inFirstAt55.nextRpm,
    'Upshift dip must drop live RPM smoothly rather than staying pinned',
  );

  // Neutral free-rev blip snaps upward and decays back toward idle on release
  let nRpm = 780;
  for (let i = 0; i < 6; i++) {
    nRpm = computeSynchronizedDriveRpm({
      gearMode: 'N',
      activeGearNum: 0,
      liveGears: 7,
      currentRpm: nRpm,
      speedMs: 0,
      rearWheelSpeedKmh: 0,
      throttle: 1.0,
      brake: false,
      clutchDisengaged: 1,
      idleRpm: 780,
      redlineRpm: 7600,
      activeRatio: 4.81,
      finalDrive: 3.46,
      tireRadiusM: 0.333,
      rearWheelSpinSlip: 0,
      torquePowerFactor: 1.0,
      gearEngageDipTimer: 0,
      airborne: false,
      driftMode: false,
      isElectric: false,
      topSpeedKmh: 280,
      engineTier: 1,
      elapsedSec: 4.0 + i * 0.03,
      dt: 0.03,
    }).nextRpm;
  }
  assert.ok(nRpm > 5200, `Neutral blip should snap RPM up rapidly (got ${Math.round(nRpm)})`);

  const peakNeutral = nRpm;
  for (let i = 0; i < 20; i++) {
    nRpm = computeSynchronizedDriveRpm({
      gearMode: 'N',
      activeGearNum: 0,
      liveGears: 7,
      currentRpm: nRpm,
      speedMs: 0,
      rearWheelSpeedKmh: 0,
      throttle: 0,
      brake: false,
      clutchDisengaged: 1,
      idleRpm: 780,
      redlineRpm: 7600,
      activeRatio: 4.81,
      finalDrive: 3.46,
      tireRadiusM: 0.333,
      rearWheelSpinSlip: 0,
      torquePowerFactor: 1.0,
      gearEngageDipTimer: 0,
      airborne: false,
      driftMode: false,
      isElectric: false,
      topSpeedKmh: 280,
      engineTier: 1,
      elapsedSec: 4.2 + i * 0.03,
      dt: 0.03,
    }).nextRpm;
  }
  assert.ok(nRpm < peakNeutral - 2000, 'Neutral RPM must drop cleanly after pedal release');

  // Default sync sweep covers 0..190 km/h with automatic gear progression
  const sweep = runDefaultSyncSweep();
  assert.ok(sweep.length >= 15);
  assert.ok(sweep[0].coupledRpm < 1000);
  assert.ok(sweep[sweep.length - 1].gear >= 3, 'Sweep from 0..190 km/h must progress through multiple gears');

  // Manual Gear 1 (M) hits tight redline limiter bounce (never pins flat) and drops crisply on release
  const redlineRpm = 7600;
  let manualRpm = 7480;
  let sawNegativeRipple = false;
  let sawLimiterActive = false;
  for (let i = 0; i < 16; i++) {
    const out = computeSynchronizedDriveRpm({
      gearMode: 'M',
      activeGearNum: 1,
      liveGears: 7,
      currentRpm: manualRpm,
      speedMs: 22.0,
      rearWheelSpeedKmh: 79.2,
      throttle: 1.0,
      brake: false,
      clutchDisengaged: 0,
      idleRpm: 780,
      redlineRpm,
      activeRatio: 4.81,
      finalDrive: 3.46,
      tireRadiusM: 0.333,
      rearWheelSpinSlip: 0.04,
      torquePowerFactor: 1.0,
      gearEngageDipTimer: 0,
      airborne: false,
      driftMode: false,
      isElectric: false,
      topSpeedKmh: 280,
      engineTier: 2,
      elapsedSec: 5.0 + i * 0.015,
      dt: 0.015,
    });
    manualRpm = out.nextRpm;
    if (out.atLimiter) sawLimiterActive = true;
    if (out.limiterRippleRpm < -100) sawNegativeRipple = true;
  }
  assert.ok(sawLimiterActive, 'Manual Gear 1 at redline must flag atLimiter');
  assert.ok(sawNegativeRipple, 'Manual Gear 1 limiter must actively bounce RPM down on fuel cuts');

  const manualPeak = manualRpm;
  for (let i = 0; i < 18; i++) {
    const decelSpeedMs = Math.max(6.0, 18.0 - i * 0.72);
    const rel = computeSynchronizedDriveRpm({
      gearMode: 'M',
      activeGearNum: 1,
      liveGears: 7,
      currentRpm: manualRpm,
      speedMs: decelSpeedMs,
      rearWheelSpeedKmh: decelSpeedMs * 3.6,
      throttle: 0,
      brake: false,
      clutchDisengaged: 0,
      idleRpm: 780,
      redlineRpm,
      activeRatio: 4.81,
      finalDrive: 3.46,
      tireRadiusM: 0.333,
      rearWheelSpinSlip: 0,
      torquePowerFactor: 1.0,
      gearEngageDipTimer: 0,
      airborne: false,
      driftMode: false,
      isElectric: false,
      topSpeedKmh: 280,
      engineTier: 2,
      elapsedSec: 5.3 + i * 0.02,
      dt: 0.02,
    });
    manualRpm = rel.nextRpm;
  }
  assert.ok(manualRpm < manualPeak - 2500, `Expected crisp off-gas RPM drop in M1 (${manualPeak} -> ${manualRpm})`);
});

test('EngineFlameEmitter emits crisp transient pops and decays to zero within 250ms', () => {
  const emitter = new EngineFlameEmitter();
  const seenKinds: string[] = [];
  const unsub = emitter.onFlameBurst((ev) => seenKinds.push(ev.kind));

  const ev = emitter.emitBurst({ kind: 'overrun', intensity: 0.85, decayMs: 75, rpm: 5400, speedKmh: 62, gearLabel: 'D2' });
  assert.equal(ev.kind, 'overrun');
  assert.equal(ev.popIndex, 1);
  assert.deepEqual(seenKinds, ['overrun']);
  assert.ok(emitter.getFlameLevel() >= 0.8);

  // Decay over 250ms without nitro -> must extinguish completely
  for (let i = 0; i < 10; i++) {
    emitter.update(0.025, 0);
  }
  assert.equal(emitter.getFlameLevel(), 0, 'Exhaust flame burst must extinguish completely within 250ms');
  unsub();
});

test('Automatic D shifting with no-bounce hysteresis never falls back to lower gear after upshift', () => {
  const ratios = [4.81, 2.59, 1.70, 1.28, 1.00, 0.84, 0.67];
  const finalDrive = 3.46;
  const tireRadius = 0.333;
  const idleRpm = 780;
  const redlineRpm = 7600;
  const wheelRpm = (speedMs: number, ratio: number) =>
    (Math.abs(speedMs) / (2 * Math.PI * tireRadius)) * 60 * Math.max(0.25, ratio * finalDrive);

  for (const throttle of [0.3, 0.5, 0.7, 1.0]) {
    let g = 1;
    let lastShift = -10;
    let lastUpshift = -10;
    let speedMs = 0;
    const gearHistory: number[] = [1];

    for (let step = 0; step < 500; step++) {
      const t = step * 0.02;
      speedMs += Math.max(0.6, (1 - speedMs / 80) * 8.0 * throttle) * 0.02;
      const shiftUpRpm = idleRpm + (redlineRpm - idleRpm) * Math.min(0.91, Math.max(0.38, 0.38 + throttle * 0.5));
      const shiftDownRpm = idleRpm + (redlineRpm - idleRpm) * Math.min(0.34, Math.max(0.14, 0.14 + throttle * 0.16));
      if (t - lastShift > 0.36) {
        const curWheel = wheelRpm(speedMs, ratios[g - 1]);
        if (g < ratios.length && curWheel >= shiftUpRpm && throttle > 0.06) {
          g++;
          lastShift = t;
          lastUpshift = t;
          gearHistory.push(g);
        } else if (g > 1) {
          const lowerWheel = wheelRpm(speedMs, ratios[g - 2]);
          if (
            curWheel < shiftDownRpm &&
            lowerWheel < shiftUpRpm * 0.78 &&
            lowerWheel < redlineRpm * 0.84 &&
            t - lastUpshift >= 0.75
          ) {
            g--;
            lastShift = t;
            gearHistory.push(g);
          }
        }
      }
    }

    for (let i = 1; i < gearHistory.length; i++) {
      assert.ok(
        gearHistory[i] > gearHistory[i - 1],
        `Gear hunted backward at throttle=${throttle}: ${gearHistory.join('->')}`,
      );
    }
    assert.ok(gearHistory[gearHistory.length - 1] >= 2, `Should upshift cleanly at throttle=${throttle}`);
  }
});
