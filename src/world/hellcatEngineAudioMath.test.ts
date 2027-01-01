import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { computeZeroWrapGrainWindow } from './bmwEngineAudioMath';
import {
  computeHellcatRunningTargets,
  computeHellcatStartupHandoff,
  pickNextHellcatOffset,
  selectHellcatBandIndex,
} from './hellcatEngineAudioMath';

const HELLCAT_BANDS = [1500, 2100, 2900, 3800, 4800, 5800, 6600];

test('Hellcat startup handoff preserves crank+bark once and crossfades smoothly with equal power', () => {
  for (const t of [0.0, 0.35, 0.65, 0.85, 0.92]) {
    const h = computeHellcatStartupHandoff({
      elapsedStartSec: t,
      throttle: 0,
      startDurationSec: 1.46,
      handoffStartSec: null,
    });
    assert.equal(h.shouldStartRun, false, `Expected start-only at ${t}s`);
    assert.equal(h.startGainMul, 1.0);
    assert.equal(h.runBlend, 0.0);
  }

  let anchor: number | null = null;
  let prevBlend = 0;
  for (let t = 0.95; t <= 1.46; t += 0.04) {
    const h = computeHellcatStartupHandoff({
      elapsedStartSec: t,
      throttle: 0,
      startDurationSec: 1.46,
      handoffStartSec: anchor,
    });
    assert.equal(h.shouldStartRun, true);
    anchor = h.handoffStartSec;
    assert.ok(h.runBlend >= prevBlend - 1e-6);
    assert.ok(h.runBlend - prevBlend <= 0.22);
    const energy = h.startGainMul * h.startGainMul + h.runBlend * h.runBlend;
    assert.ok(Math.abs(energy - 1.0) < 1e-6);
    prevBlend = h.runBlend;
  }
  assert.equal(prevBlend, 1.0);

  // Early gas hands off cleanly after bark without cutting crank
  const early = computeHellcatStartupHandoff({
    elapsedStartSec: 0.80,
    throttle: 0.9,
    startDurationSec: 1.46,
    handoffStartSec: null,
  });
  assert.equal(early.shouldStartRun, true);
});

test('Hellcat running targets escalate across RPM stems, silence SC at idle, chop aggressively on limiter, and scale with upgrades', () => {
  let load = 0;
  let rpmNorm = 0;
  let bandIdx = 0;
  const idle = computeHellcatRunningTargets({
    rpm: 760,
    idleRpm: 760,
    redlineRpm: 6600,
    throttle: 0,
    smoothedLoad: load,
    smoothedRpmNorm: rpmNorm,
    inGear: false,
    outsideView: true,
    isShiftCut: false,
    isLimiterCut: false,
    bandRpms: HELLCAT_BANDS,
    currentBandIndex: bandIdx,
    dt: 0.016,
  });
  assert.ok(idle.idleGain >= 0.85 && idle.idleGain <= 1.2);
  assert.equal(idle.superchargerGain, 0);
  assert.equal(idle.cutGain, 1.0);

  let last = idle;
  for (let rpm = 1400; rpm <= 6500; rpm += 300) {
    for (let s = 0; s < 6; s++) {
      last = computeHellcatRunningTargets({
        rpm,
        idleRpm: 760,
        redlineRpm: 6600,
        throttle: 0.95,
        smoothedLoad: load,
        smoothedRpmNorm: rpmNorm,
        inGear: true,
        outsideView: true,
        isShiftCut: false,
        isLimiterCut: false,
        bandRpms: HELLCAT_BANDS,
        currentBandIndex: bandIdx,
        dt: 0.016,
      });
      load = last.nextSmoothedLoad;
      rpmNorm = last.nextSmoothedRpmNorm;
      bandIdx = last.targetBandIndex;
    }
  }
  assert.equal(bandIdx, HELLCAT_BANDS.length - 1);
  assert.ok(last.driveGain >= 0.95 && last.driveGain <= 1.5);
  assert.ok(last.superchargerGain > 0.08 && last.superchargerGain <= 0.28);
  assert.ok(last.lowpassHz > 11000);
  assert.ok(last.driveAmt <= 0.28);

  // Stock limiter cut chops aggressively (never weak 0.84)
  const stockLim = computeHellcatRunningTargets({
    rpm: 6550,
    idleRpm: 760,
    redlineRpm: 6600,
    throttle: 1.0,
    smoothedLoad: 0.95,
    smoothedRpmNorm: 0.98,
    inGear: true,
    outsideView: true,
    isShiftCut: false,
    isLimiterCut: true,
    bandRpms: HELLCAT_BANDS,
    currentBandIndex: 6,
    dt: 0.016,
  });
  assert.ok(stockLim.cutGain <= 0.36);

  // Upgraded Hellcat is even stronger, brighter, and chops harder while preserving clean headroom
  const upgLim = computeHellcatRunningTargets({
    rpm: 6550,
    idleRpm: 760,
    redlineRpm: 6600,
    throttle: 1.0,
    smoothedLoad: 0.95,
    smoothedRpmNorm: 0.98,
    inGear: true,
    outsideView: true,
    isShiftCut: false,
    isLimiterCut: true,
    engineTier: 5,
    exhaustTier: 2,
    turboTier: 2,
    ecuStage: 2,
    exhaustShot: true,
    bandRpms: HELLCAT_BANDS,
    currentBandIndex: 6,
    dt: 0.016,
  });
  assert.ok(upgLim.cutGain < stockLim.cutGain);
  assert.ok(upgLim.driveGain > stockLim.driveGain);
  assert.ok(upgLim.presenceDb > stockLim.presenceDb && upgLim.presenceDb <= 4.6);
  assert.ok(upgLim.driveAmt > stockLim.driveAmt && upgLim.driveAmt <= 0.28);
  assert.ok(upgLim.lowpassHz > stockLim.lowpassHz);
});

test('Hellcat grain offset picker avoids repeating offsets and band selector applies hysteresis', () => {
  let prev = 0.05;
  for (let i = 0; i < 40; i++) {
    const next = pickNextHellcatOffset({ minSec: 0.02, maxSec: 0.46, prevOffsetSec: prev });
    assert.ok(next >= 0.02 && next <= 0.46);
    assert.ok(Math.abs(next - prev) >= 0.16, `Offset too close: ${prev} -> ${next}`);
    prev = next;
  }

  // Hysteresis prevents rapid chatter near midpoint (1800 between 1500 and 2100)
  assert.equal(selectHellcatBandIndex(1840, HELLCAT_BANDS, 0, 170), 0);
  assert.equal(selectHellcatBandIndex(1950, HELLCAT_BANDS, 0, 170), 1);

  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/dodge_challenger_srt_hellcat/start.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/dodge_challenger_srt_hellcat/idle.wav')));
  assert.ok(fs.existsSync(path.resolve('public/audio/vehicles/dodge_challenger_srt_hellcat/pop.wav')));
});

test('Hellcat short 0.520s stem uses safe zero-wrap grain bounds under pitch boost', () => {
  const rate = 1.24;
  const endSec = 0.498;
  const win = computeZeroWrapGrainWindow({
    startSec: 0.022,
    endSec,
    xfadeDurSec: 0.14,
    playbackRate: rate,
    targetDwellSec: 0.24,
    minDwellSec: 0.10,
  });
  assert.ok(win.safeMaxSec > win.safeMinSec);
  assert.ok(
    win.safeMaxSec + (win.dwellSec + win.xfadeDurSec) * rate <= endSec,
    'Short Hellcat grain must crossfade out before buffer end',
  );
});
