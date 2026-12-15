import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { buildWorkletConfigForProfile } from './carAudioEngine';
import type { EngineSoundProfile } from './vehicleCapabilities';

interface RegisteredProcessorCtor {
  new (options: { processorOptions: { config: unknown; seed?: number } }): {
    process: (
      inputs: Float32Array[][],
      outputs: Float32Array[][],
      params: Record<string, Float32Array>,
    ) => boolean;
  };
}

function loadWorkletProcessor(sampleRate = 48000): RegisteredProcessorCtor {
  const workletPath = path.resolve(process.cwd(), 'public/audio/engine-worklet.js');
  const code = fs.readFileSync(workletPath, 'utf8');
  let registered: RegisteredProcessorCtor | null = null;
  const sandbox = {
    AudioWorkletProcessor: class AudioWorkletProcessor {},
    sampleRate,
    registerProcessor: (name: string, ctor: RegisteredProcessorCtor) => {
      if (name === 'car-combustion-engine') {
        registered = ctor;
      }
    },
    Math,
    Float32Array,
    Float64Array,
    Int32Array,
    Array,
    Number,
    Error,
  };
  vm.runInNewContext(code, sandbox);
  assert.ok(registered, 'car-combustion-engine processor must register');
  return registered;
}

function renderBlocks(
  proc: InstanceType<RegisteredProcessorCtor>,
  blocks: number,
  paramsFn: (blockIdx: number) => {
    rpm: number;
    load: number;
    cut: number;
    combustion: number;
    starter: number;
    twoStep: number;
  },
) {
  const N = 128;
  const ex = new Float32Array(N);
  const exS = new Float32Array(N);
  const inM = new Float32Array(N);
  const inS = new Float32Array(N);
  const me = new Float32Array(N);
  const outs = [[ex, exS, inM, inS, me]];

  let peak = 0;
  let sumSq = 0;
  let totalSamples = 0;

  for (let b = 0; b < blocks; b++) {
    const p = paramsFn(b);
    proc.process([], outs, {
      rpm: new Float32Array([p.rpm]),
      load: new Float32Array([p.load]),
      cut: new Float32Array([p.cut]),
      combustion: new Float32Array([p.combustion]),
      starter: new Float32Array([p.starter]),
      twoStep: new Float32Array([p.twoStep]),
    });
    for (let i = 0; i < N; i++) {
      const mix = ex[i] + inM[i] * 0.8 + me[i] * 0.7;
      assert.ok(Number.isFinite(mix), 'Worklet sample must stay finite');
      peak = Math.max(peak, Math.abs(mix));
      sumSq += mix * mix;
      totalSamples++;
    }
  }
  return {
    peak,
    rms: Math.sqrt(sumSq / Math.max(1, totalSamples)),
  };
}

test('AudioWorklet engine produces clean cranking -> single catch -> steady idle -> rev sweep -> overrun across all 7 profiles', () => {
  const Processor = loadWorkletProcessor(48000);
  const profiles: EngineSoundProfile[] = [
    'bmw_m2_cs_s58_i6',
    'v8_amg',
    'v10_huracan',
    'v6_gtr',
    'i4_turbo',
    'flat6_gt',
    'v8_supercharged',
  ];

  for (const profile of profiles) {
    const { worklet } = buildWorkletConfigForProfile(profile);
    const proc = new Processor({
      processorOptions: { config: worklet, seed: worklet.seed },
    });

    // 1. Key OFF -> silence
    const offRes = renderBlocks(proc, 40, () => ({
      rpm: 0,
      load: 0,
      cut: 0,
      combustion: 0,
      starter: 0,
      twoStep: 0,
    }));
    assert.equal(offRes.rms, 0, `${profile} must be silent when ignition is off`);

    // 2. Cranking (~0.50s = 188 blocks at 48kHz/128) -> audible mechanical starter & compression chug, never louder than idle combustion
    const crankRes = renderBlocks(proc, 188, () => ({
      rpm: 228,
      load: 0.24,
      cut: 0,
      combustion: 0,
      starter: 1,
      twoStep: 0,
    }));
    assert.ok(
      crankRes.rms > 0.012 && crankRes.rms < 0.14 && crankRes.peak < 0.45,
      `${profile} cranking RMS=${crankRes.rms.toFixed(4)} peak=${crankRes.peak.toFixed(3)}`,
    );

    // 3. Smooth crank-to-catch ramp -> steady idle (zero starter) -> clean running sound
    const idleRes = renderBlocks(proc, 375, (b) => {
      const t = b / 375;
      const flare =
        t < 0.08
          ? -550 * (1 - t / 0.08) + 850 * (t / 0.08)
          : t < 0.45
            ? 850 * (1 - (t - 0.08) / 0.37)
            : 0;
      return {
        rpm: 780 + flare,
        load: t < 0.10 ? 0.35 * (1 - t / 0.10) : 0,
        cut: 0,
        combustion: 1,
        starter: 0,
        twoStep: 0,
      };
    });
    assert.ok(
      idleRes.rms > crankRes.rms && idleRes.rms > 0.03 && idleRes.peak < 1.5,
      `${profile} idle RMS=${idleRes.rms.toFixed(4)} vs crank=${crankRes.rms.toFixed(4)} peak=${idleRes.peak.toFixed(3)}`,
    );

    // 4. Full-throttle sweep -> stronger energy & bounded output
    const revRes = renderBlocks(proc, 300, (b) => ({
      rpm: 1200 + (b / 300) * (worklet.redlineRpm - 1400),
      load: 1.0,
      cut: 0,
      combustion: 1,
      starter: 0,
      twoStep: 0,
    }));
    assert.ok(
      revRes.rms > idleRes.rms * 1.15 && revRes.peak < 2.5,
      `${profile} WOT sweep RMS=${revRes.rms.toFixed(4)} vs idle=${idleRes.rms.toFixed(4)}`,
    );

    // 5. Overrun lift & redline cut -> remains audible (no off-throttle drop-out) & finite
    const liftRes = renderBlocks(proc, 120, (b) => ({
      rpm: worklet.redlineRpm - 800 - b * 12,
      load: 0,
      cut: b < 20 ? 0.85 : 0,
      combustion: 1,
      starter: 0,
      twoStep: 0,
    }));
    assert.ok(
      liftRes.rms > 0.02 && liftRes.peak < 2.5,
      `${profile} overrun RMS=${liftRes.rms.toFixed(4)} peak=${liftRes.peak.toFixed(3)}`,
    );
  }
});
