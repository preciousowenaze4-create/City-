import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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
    assert.ok(clips.onLoops && clips.onLoops.length >= 7, `${profile} must preserve >= 7 real onLoops stems`);
    assert.ok(clips.offLoops && clips.offLoops.length >= 5, `${profile} must preserve >= 5 offLoops references`);
    assert.ok(clips.limiter, `${profile} must include limiter stem`);

    const loopUrls = [
      clips.idle,
      clips.onLow,
      clips.onHigh,
      ...clips.onLoops.map((l) => l.url),
      ...(clips.supercharger ? [clips.supercharger] : []),
    ];

    if (profile === 'dodge_demon_hemi_v8') {
      assert.ok(
        clips.supercharger && clips.supercharger.includes('/dodge_challenger_srt_demon/'),
        `${profile} must expose real Dodge supercharger.wav clip`,
      );
      // Verify Dodge supercharger is deep mechanical twin-screw rotor roar (majority of energy below 1500 Hz, not a shrill whistle)
      const scWav = readWav(clips.supercharger);
      const fftN = 4096;
      const slice = scWav.samples.subarray(0, Math.min(fftN, scWav.samples.length));
      let lowBandEnergy = 0;
      let highWhistleEnergy = 0;
      for (let binHz = 200; binHz <= 3200; binHz += 40) {
        let re = 0;
        let im = 0;
        const w = (2 * Math.PI * binHz) / scWav.sr;
        for (let i = 0; i < slice.length; i++) {
          re += slice[i] * Math.cos(w * i);
          im -= slice[i] * Math.sin(w * i);
        }
        const mag2 = re * re + im * im;
        if (binHz < 1500) lowBandEnergy += mag2;
        else highWhistleEnergy += mag2;
      }
      assert.ok(
        lowBandEnergy > highWhistleEnergy * 1.6,
        `Dodge supercharger must have deep mechanical body (<1.5kHz=${lowBandEnergy.toFixed(1)}) stronger than high whistle (${highWhistleEnergy.toFixed(1)})`,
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
        ratio50 <= 1.35,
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

  // Verify runtime audio engine uses full multi-band onLoops while avoiding cracked offLoops decel switching
  const engineSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/world/carAudioEngine.ts'), 'utf8');
  assert.ok(engineSrc.includes('on: LoopVoice[];'), 'CarAudioEngine must use full multi-band onLoops array');
  assert.ok(engineSrc.includes('computeMultiBandWeights'), 'CarAudioEngine must crossfade smooth multi-band stems');
  assert.ok(!engineSrc.includes('offLoops'), 'CarAudioEngine must avoid mixing cracked offLoops during pedal release');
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

test('Dodge SRT Demon/Hellcat real GitHub stems match manifest checksums, climb strictly in pitch, keep distinct limiter, and dump supercharger on lift-off', () => {
  const vehiclesDir = path.resolve(process.cwd(), 'public/audio/vehicles');
  const demonDir = path.join(vehiclesDir, 'dodge_challenger_srt_demon');
  const creditsPath = path.join(vehiclesDir, 'CREDITS.md');
  const manifestPath = path.join(vehiclesDir, 'manifest.json');

  assert.ok(fs.existsSync(creditsPath), 'CREDITS.md must exist for audio provenance');
  assert.ok(fs.existsSync(manifestPath), 'manifest.json must exist for audio provenance');

  const credits = fs.readFileSync(creditsPath, 'utf8');
  assert.ok(
    credits.includes('https://github.com/sathyaram/exhaustnotes'),
    'CREDITS.md must cite real GitHub Dodge Hellcat recording repo',
  );
  assert.ok(credits.includes('bmw_m2_cs'), 'CREDITS.md must document BMW M2 CS provenance');
  assert.ok(credits.includes('honda_civic_type_r'), 'CREDITS.md must document Honda Civic Type R provenance');

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const demonPack = manifest.packs.dodge_challenger_srt_demon;
  assert.ok(demonPack, 'manifest.json must list dodge_challenger_srt_demon');
  assert.equal(demonPack.repository, 'https://github.com/sathyaram/exhaustnotes');

  const onStems = ['on_1500.wav', 'on_2100.wav', 'on_2900.wav', 'on_3800.wav', 'on_4800.wav', 'on_5800.wav', 'on_6600.wav'];
  let prevF0 = 0;
  for (const name of onStems) {
    const full = path.join(demonDir, name);
    assert.ok(fs.existsSync(full), `Missing Dodge stem: ${name}`);
    const sha = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
    const meta = demonPack.files[name];
    assert.ok(meta, `Manifest missing metadata for ${name}`);
    assert.equal(sha, meta.sha256, `SHA-256 mismatch for ${name}`);
    assert.ok(
      meta.measuredF0Hz > prevF0,
      `Expected monotonic ascending f0 for ${name}: ${meta.measuredF0Hz} Hz <= ${prevF0} Hz`,
    );
    prevF0 = meta.measuredF0Hz;
  }

  const on6600Sha = crypto.createHash('sha256').update(fs.readFileSync(path.join(demonDir, 'on_6600.wav'))).digest('hex');
  const limiterSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(demonDir, 'limiter.wav'))).digest('hex');
  assert.notEqual(on6600Sha, limiterSha, 'limiter.wav must be distinct from on_6600.wav');

  const scSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(demonDir, 'supercharger.wav'))).digest('hex');
  assert.equal(scSha, demonPack.files['supercharger.wav'].sha256);
  assert.ok(
    demonPack.files['supercharger.wav'].measuredF0Hz >= 900 &&
      demonPack.files['supercharger.wav'].measuredF0Hz <= 1300,
    `Real Hellcat supercharger peak must sit cleanly around 900-1300 Hz, got ${demonPack.files['supercharger.wav'].measuredF0Hz} Hz`,
  );

  // Confirm carAudioEngine uses smooth multi-band playback for Dodge and dumps SC immediately on lift-off
  const engineSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/world/carAudioEngine.ts'), 'utf8');
  assert.ok(!engineSrc.includes('else if (isDodgeDemon)'), 'Dodge must use multi-band crossfading instead of single-voice hero hack');
  assert.ok(engineSrc.includes('loadInput < 0.05 || rpmNorm < 0.18'), 'Supercharger must bypass immediately when throttle is released');
  assert.ok(!engineSrc.includes('boostRpm * 0.14'), 'Supercharger must not retain an off-throttle boost floor');
});
