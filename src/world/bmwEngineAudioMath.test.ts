import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildEqualPowerFadeIn,
  buildEqualPowerFadeOut,
  computeBmwRunningTargets,
  computeBmwStartupHandoff,
  computeZeroWrapGrainWindow,
  pickNextBmwOffset,
} from './bmwEngineAudioMath';

test('BMW startup handoff preserves crank+bark, fades smoothly from 0 to 1, and never jumps', () => {
  // During crank & catch bark (0..1.00s) with no gas, start plays untouched at 1.0
  for (const t of [0.0, 0.4, 0.85, 0.99, 1.05]) {
    const h = computeBmwStartupHandoff({
      elapsedStartSec: t,
      throttle: 0,
      startDurationSec: 2.091,
      handoffStartSec: null,
    });
    assert.equal(h.shouldStartRun, false, `Expected start-only at ${t}s`);
    assert.equal(h.startGainMul, 1.0);
    assert.equal(h.runBlend, 0.0);
  }

  // After bark settles at 1.08s, crossfade starts smoothly from 0 -> 1 with equal-power energy
  let anchor: number | null = null;
  let prevBlend = 0;
  for (let t = 1.08; t <= 1.95; t += 0.04) {
    const h = computeBmwStartupHandoff({
      elapsedStartSec: t,
      throttle: 0,
      startDurationSec: 2.091,
      handoffStartSec: anchor,
    });
    assert.equal(h.shouldStartRun, true);
    anchor = h.handoffStartSec;
    assert.ok(h.runBlend >= prevBlend - 1e-6, `Crossfade must rise monotonically at ${t}s`);
    assert.ok(h.runBlend - prevBlend <= 0.20, `Crossfade must never jump at ${t}s`);
    const energy = h.startGainMul * h.startGainMul + h.runBlend * h.runBlend;
    assert.ok(Math.abs(energy - 1.0) < 1e-6, `Equal-power energy drifted: ${energy}`);
    prevBlend = h.runBlend;
  }
  assert.equal(prevBlend, 1.0);
});

test('BMW running engine responds powerfully to accelerator, RPM, release, re-press, and gear shifts', () => {
  const idleRpm = 780;
  const redlineRpm = 7600;
  const dt = 0.016;

  // 1. Steady idle stays strong, grounded at ~1.0x pitch (never weak/tiny)
  let load = 0;
  let rpmNorm = 0;
  let out = computeBmwRunningTargets({
    rpm: idleRpm,
    idleRpm,
    redlineRpm,
    throttle: 0,
    smoothedLoad: load,
    smoothedRpmNorm: rpmNorm,
    inGear: false,
    outsideView: true,
    isShiftCut: false,
    dt,
  });
  assert.ok(out.playbackRate >= 0.96 && out.playbackRate <= 1.02);
  assert.ok(out.runGain >= 1.95, `Idle gain must be powerful, got ${out.runGain}`);

  // 2. Pressing accelerator in gear climbs smoothly in pitch, volume, presence EQ, drive, and filter cutoff
  let prevRate = out.playbackRate;
  let prevGain = out.runGain;
  for (let rpm = 1200; rpm <= 6800; rpm += 400) {
    for (let step = 0; step < 6; step++) {
      out = computeBmwRunningTargets({
        rpm,
        idleRpm,
        redlineRpm,
        throttle: 0.9,
        smoothedLoad: load,
        smoothedRpmNorm: rpmNorm,
        inGear: true,
        outsideView: true,
        isShiftCut: false,
        dt,
      });
      load = out.nextSmoothedLoad;
      rpmNorm = out.nextSmoothedRpmNorm;
    }
    assert.ok(out.playbackRate > prevRate, `Pitch must rise at ${rpm} RPM`);
    assert.ok(out.runGain >= prevGain, `Volume must climb at ${rpm} RPM`);
    prevRate = out.playbackRate;
    prevGain = out.runGain;
  }
  assert.ok(out.playbackRate <= 2.24, 'Pitch must stay natural without artificial squealing');
  assert.ok(out.runGain >= 3.0, 'Hard acceleration must sound strong and aggressive');

  // 3. Upshift torque cut dips cleanly without dying
  const shiftOut = computeBmwRunningTargets({
    rpm: 5200,
    idleRpm,
    redlineRpm,
    throttle: 0.9,
    smoothedLoad: load,
    smoothedRpmNorm: rpmNorm,
    inGear: true,
    outsideView: true,
    isShiftCut: true,
    dt,
  });
  assert.equal(shiftOut.cutGain, 0.74);

  // 4. Releasing accelerator settles smoothly back to normal running idle (engine keeps running)
  for (let step = 0; step < 80; step++) {
    out = computeBmwRunningTargets({
      rpm: idleRpm,
      idleRpm,
      redlineRpm,
      throttle: 0,
      smoothedLoad: load,
      smoothedRpmNorm: rpmNorm,
      inGear: false,
      outsideView: true,
      isShiftCut: false,
      dt,
    });
    load = out.nextSmoothedLoad;
    rpmNorm = out.nextSmoothedRpmNorm;
  }
  assert.ok(out.playbackRate >= 0.96 && out.playbackRate <= 1.02);
  assert.ok(out.runGain >= 1.98 && out.runGain <= 2.12);

  // 5. Pressing accelerator again rises naturally again
  for (let step = 0; step < 18; step++) {
    out = computeBmwRunningTargets({
      rpm: 4200,
      idleRpm,
      redlineRpm,
      throttle: 1.0,
      smoothedLoad: load,
      smoothedRpmNorm: rpmNorm,
      inGear: true,
      outsideView: true,
      isShiftCut: false,
      dt,
    });
    load = out.nextSmoothedLoad;
    rpmNorm = out.nextSmoothedRpmNorm;
  }
  assert.ok(out.playbackRate > 1.55);
  assert.ok(out.runGain > 2.85);
});

test('BMW dual-phase non-repetitive grain offsets and equal-power curves stay smooth and varied', () => {
  const fadeIn = buildEqualPowerFadeIn();
  const fadeOut = buildEqualPowerFadeOut();
  assert.equal(fadeIn.length, fadeOut.length);
  for (let i = 0; i < fadeIn.length; i++) {
    const e = fadeIn[i] * fadeIn[i] + fadeOut[i] * fadeOut[i];
    assert.ok(Math.abs(e - 1.0) < 1e-5, `Curve energy mismatch at ${i}: ${e}`);
  }

  let prev = 0.05;
  for (let i = 0; i < 40; i++) {
    const next = pickNextBmwOffset({ minSec: 0.02, maxSec: 1.09, prevOffsetSec: prev });
    assert.ok(next >= 0.02 && next <= 1.09);
    assert.ok(Math.abs(next - prev) >= 0.25, `Offset repeated too closely: ${prev} -> ${next}`);
    prev = next;
  }

  // Verify real BMW WAV assets are intact (no deleted files restored, no unrelated audio wired)
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/bmw_m2_competition/start.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/bmw_m2_competition/start_idle.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/bmw_m2_competition/idle.wav')));
});

test('BMW upgrades amplify audio power and aggression while preserving stock baseline and limiter cut', () => {
  const baseInput = {
    rpm: 6200,
    idleRpm: 780,
    redlineRpm: 7600,
    throttle: 0.95,
    smoothedLoad: 0.9,
    smoothedRpmNorm: 0.8,
    inGear: true,
    outsideView: true,
    isShiftCut: false,
    dt: 0.016,
  };

  const stock = computeBmwRunningTargets(baseInput);
  const stockExplicitZero = computeBmwRunningTargets({
    ...baseInput,
    engineTier: 0,
    exhaustTier: 0,
    turboTier: 0,
    ecuStage: 0,
    exhaustBurble: false,
    exhaustShot: false,
    isLimiterCut: false,
  });
  assert.deepEqual(stock, stockExplicitZero);
  assert.equal(stock.upgradeAggression, 0);
  assert.equal(stock.cutGain, 1.0);

  const upgraded = computeBmwRunningTargets({
    ...baseInput,
    engineTier: 5,
    exhaustTier: 2,
    turboTier: 2,
    ecuStage: 2,
    exhaustShot: true,
  });
  assert.ok(upgraded.upgradeAggression > 0.7);
  assert.ok(upgraded.runGain > stock.runGain);
  assert.ok(upgraded.lowShelfDb > stock.lowShelfDb);
  assert.ok(upgraded.presenceDb > stock.presenceDb);
  assert.ok(upgraded.driveAmt > stock.driveAmt);
  assert.ok(upgraded.lowpassHz > stock.lowpassHz);
  assert.ok(upgraded.playbackRate > stock.playbackRate);
  assert.ok(upgraded.playbackRate <= 2.38);

  const limiterCut = computeBmwRunningTargets({
    ...baseInput,
    engineTier: 3,
    isLimiterCut: true,
  });
  assert.equal(limiterCut.cutGain, 0.44);
});

test('BMW X6 M Competition S63 V8 handoff preserves full cold start and running tone responds smoothly to throttle, shifts, and release', () => {
  // Idle start plays full starter crank + cold-start V8 roar + settle before melting into idle.wav
  for (const t of [0.0, 0.7, 1.2, 2.5, 4.4]) {
    const h = computeBmwStartupHandoff({
      elapsedStartSec: t,
      throttle: 0,
      startDurationSec: 6.5,
      handoffStartSec: null,
      variant: 'x6m_s63',
    });
    assert.equal(h.shouldStartRun, false, `Expected start_idle untouched at ${t}s`);
  }
  const hIdleStart = computeBmwStartupHandoff({
    elapsedStartSec: 4.65,
    throttle: 0,
    startDurationSec: 6.5,
    handoffStartSec: null,
    variant: 'x6m_s63',
  });
  assert.equal(hIdleStart.shouldStartRun, true);
  const hEarlyGas = computeBmwStartupHandoff({
    elapsedStartSec: 1.56,
    throttle: 0.75,
    startDurationSec: 6.5,
    handoffStartSec: null,
    variant: 'x6m_s63',
  });
  assert.equal(hEarlyGas.shouldStartRun, true);

  // Check equal-power handoff curve completes cleanly to 1.0
  const hDone = computeBmwStartupHandoff({
    elapsedStartSec: 5.9,
    throttle: 0,
    startDurationSec: 6.5,
    handoffStartSec: 4.65,
    variant: 'x6m_s63',
  });
  assert.equal(hDone.runBlend, 1.0);
  assert.ok(hDone.startGainMul < 1e-5);

  // Idle -> WOT climb -> instant gas-release drop
  const idleOut = computeBmwRunningTargets({
    rpm: 750,
    idleRpm: 750,
    redlineRpm: 7200,
    throttle: 0,
    smoothedLoad: 0,
    smoothedRpmNorm: 0,
    inGear: false,
    outsideView: true,
    isShiftCut: false,
    variant: 'x6m_s63',
    dt: 0.016,
  });
  assert.ok(idleOut.playbackRate >= 0.96 && idleOut.playbackRate <= 1.01);
  assert.ok(idleOut.runGain >= 2.02 && idleOut.runGain <= 2.15);

  const wotOut = computeBmwRunningTargets({
    rpm: 6400,
    idleRpm: 750,
    redlineRpm: 7200,
    throttle: 1.0,
    smoothedLoad: 0.95,
    smoothedRpmNorm: 0.86,
    inGear: true,
    outsideView: true,
    isShiftCut: false,
    variant: 'x6m_s63',
    dt: 0.016,
  });
  assert.ok(wotOut.playbackRate > 1.85 && wotOut.playbackRate < 2.20);
  assert.ok(wotOut.runGain > 3.5);
  assert.ok(wotOut.lowpassHz > 9000);

  // Releasing gas in gear immediately drops gain and lowpass brightness
  let load = wotOut.nextSmoothedLoad;
  let rpmN = wotOut.nextSmoothedRpmNorm;
  let rel = wotOut;
  for (let i = 0; i < 12; i++) {
    rel = computeBmwRunningTargets({
      rpm: 6000,
      idleRpm: 750,
      redlineRpm: 7200,
      throttle: 0,
      smoothedLoad: load,
      smoothedRpmNorm: rpmN,
      inGear: true,
      outsideView: true,
      isShiftCut: false,
      variant: 'x6m_s63',
      dt: 0.016,
    });
    load = rel.nextSmoothedLoad;
    rpmN = rel.nextSmoothedRpmNorm;
  }
  assert.ok(rel.runGain < wotOut.runGain - 1.0, `Expected crisp release drop: ${wotOut.runGain} -> ${rel.runGain}`);
  assert.ok(rel.lowpassHz < wotOut.lowpassHz - 4000, `Expected crisp LP drop: ${wotOut.lowpassHz} -> ${rel.lowpassHz}`);

  // Verify real X6 M WAV assets exist
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/bmw_x6_m_competition/start.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/bmw_x6_m_competition/start_idle.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/bmw_x6_m_competition/idle.wav')));
});

test('computeZeroWrapGrainWindow prevents loop wrapping at M2 high RPM and X6 M spans and preserves offset separation', () => {
  const m2Rate = 2.38;
  const m2End = 1.23;
  const m2Win = computeZeroWrapGrainWindow({
    startSec: 0.02,
    endSec: m2End,
    xfadeDurSec: 0.22,
    playbackRate: m2Rate,
    targetDwellSec: 0.56,
  });
  assert.ok(m2Win.safeMaxSec > m2Win.safeMinSec);
  assert.ok(
    m2Win.safeMaxSec + (m2Win.dwellSec + m2Win.xfadeDurSec) * m2Rate <= m2End,
    'M2 high-RPM grain must finish crossfade before reaching endSec',
  );

  const x6mRate = 2.15;
  const x6mEnd = 6.40;
  const x6mWin = computeZeroWrapGrainWindow({
    startSec: 1.04,
    endSec: x6mEnd,
    xfadeDurSec: 0.28,
    playbackRate: x6mRate,
    targetDwellSec: 0.95,
  });
  assert.ok(x6mWin.safeMaxSec > x6mWin.safeMinSec + 0.5);
  assert.ok(
    x6mWin.safeMaxSec + (x6mWin.dwellSec + x6mWin.xfadeDurSec) * x6mRate <= x6mEnd,
    'X6 M grain must finish crossfade before reaching endSec',
  );

  let prev = 0.04;
  const minSep = Math.min((m2Win.safeMaxSec - m2Win.safeMinSec) * 0.35, 0.28);
  for (let i = 0; i < 100; i++) {
    const next = pickNextBmwOffset({
      minSec: m2Win.safeMinSec,
      maxSec: m2Win.safeMaxSec,
      prevOffsetSec: prev,
    });
    assert.ok(next >= m2Win.safeMinSec && next <= m2Win.safeMaxSec);
    assert.ok(Math.abs(next - prev) >= minSep - 1e-6, `Insufficient separation: ${prev} -> ${next}`);
    prev = next;
  }
});
