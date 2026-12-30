// engine-sound.js
// Engine audio for a Three.js game. Web Audio API only, no network requests.
//
// Sounds used (all from your two videos, embedded in sounds-data.js):
//   start  = starter + catch from the starting video
//   idle   = steady idle, seamless loop
//   load   = steady sustained revs from the revving video, seamless loop
//
// The idle and revving loops run for as long as the engine is on, so the sound never stops
// while you hold the pedal. RPM controls the crossfade between idle and revs, and the pitch.
//
// Setup, once when the game loads:
//   import { createEngineSound } from './engine-sound.js';
//   const engine = await createEngineSound();
//
// Browsers block sound until the first click or key press, so call
// engine.unlock() from that first click (e.g. the "enter garage" button).
//
// Per car:
//   engine.start();                        // key turned
//   engine.setInput({ throttle, gear });   // throttle 0..1 from the pedal, gear 0 = neutral
//   engine.update(dt);                     // call every frame, dt in seconds
//   engine.stop();                         // key off
//
// Hooks for your existing exhaust flames:
//   engine.onPop   = (strength) => {};     // 0..1, hard lift-off at high RPM
//   engine.onFlame = (level) => {};        // 0..1 every frame while on throttle near redline
//
// 3D position: connect engine.output to a PannerNode (or Three's PositionalAudio source).
//
// Multiplayer: send only throttle and gear. Every client runs the same RPM model locally.
// Create one engine per remote car and call setInput() from the incoming broadcast.

import { SOUNDS } from './sounds-data.js';

const CFG = {
  idleRpm: 800,
  redlineRpm: 6600,
  catchAt: 4.0,        // seconds into the start sound where the engine catches
  refRpm: 900,         // rpm where the loops play at their recorded speed (~60 Hz fundamental)
  minRate: 0.8,
  maxRate: 2.4,        // higher playback speed sounds unnatural
};

let ctx = null;
let output = null;
let popBuf = null;
let decodedPromise = null;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function getContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    output = ctx.createGain();
    output.gain.value = 0.9;
    output.connect(ctx.destination);

    // Short decaying noise burst for the exhaust pop
    popBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate);
    const d = popBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.04));
    }
  }
  return ctx;
}

function base64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function decodeAll() {
  if (!decodedPromise) {
    const c = getContext();
    decodedPromise = Promise.all([
      c.decodeAudioData(base64ToArrayBuffer(SOUNDS.start)),
      c.decodeAudioData(base64ToArrayBuffer(SOUNDS.idle)),
      c.decodeAudioData(base64ToArrayBuffer(SOUNDS.load)),
    ]);
  }
  return decodedPromise;
}

function makeLoop(buffer, when) {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const g = ctx.createGain();
  g.gain.value = 0;
  src.connect(g).connect(output);
  src.start(when);
  return { src, g };
}

function playPop(strength) {
  const src = ctx.createBufferSource();
  src.buffer = popBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 900 + 600 * strength;
  filter.Q.value = 0.8;
  const g = ctx.createGain();
  const now = ctx.currentTime;
  g.gain.setValueAtTime(0.15 + 0.5 * strength, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
  src.connect(filter).connect(g).connect(output);
  src.start(now);
}

export async function createEngineSound() {
  getContext();
  const [startBuf, idleBuf, loadBuf] = await decodeAll();

  let nodes = null;
  let rpm = CFG.idleRpm;
  let prevThrottle = 0;
  const input = { throttle: 0, gear: 0 };

  const engine = {
    output,
    onPop: null,
    onFlame: null,
    rpm: () => rpm,

    // Call from the first click/keypress so the browser allows sound
    unlock() {
      if (ctx.state === 'suspended') return ctx.resume();
      return Promise.resolve();
    },

    start() {
      if (ctx.state === 'suspended') ctx.resume();
      if (nodes) this.stop(true);

      const t0 = ctx.currentTime + 0.02;
      const catchTime = t0 + CFG.catchAt;

      // Starter sound, faded out right after the catch
      const startSrc = ctx.createBufferSource();
      startSrc.buffer = startBuf;
      const startGain = ctx.createGain();
      startGain.gain.setValueAtTime(1, catchTime + 0.1);
      startGain.gain.linearRampToValueAtTime(0, catchTime + 0.6);
      startSrc.connect(startGain).connect(output);
      startSrc.start(t0);

      // Idle and revving loops start at the catch and keep running until stop()
      nodes = {
        startSrc,
        catchTime,
        idle: makeLoop(idleBuf, catchTime),
        load: makeLoop(loadBuf, catchTime),
      };
      rpm = CFG.idleRpm;
      prevThrottle = 0;
    },

    setInput({ throttle, gear }) {
      if (throttle !== undefined) input.throttle = clamp(throttle, 0, 1);
      if (gear !== undefined) input.gear = gear; // 0 = neutral, 1..8 = in gear
    },

    update(dt) {
      const throttle = input.throttle;
      const inGear = input.gear > 0;

      // RPM model with a rev limiter just above redline
      const ceiling = rpm >= CFG.redlineRpm - 50 ? CFG.redlineRpm - 300 : CFG.redlineRpm;
      const target = CFG.idleRpm + throttle * (ceiling - CFG.idleRpm);
      // Rising is slower under load (in gear), free in neutral. Falling is faster in gear (engine braking).
      const rampRate = target > rpm ? (inGear ? 2.2 : 5.5) : (inGear ? 3.0 : 2.5);
      rpm += (target - rpm) * (1 - Math.exp(-rampRate * dt));
      rpm = clamp(rpm, CFG.idleRpm * 0.95, CFG.redlineRpm);

      // Overrun pop: hard lift-off while revving high
      const liftOff = prevThrottle > 0.6 && throttle < 0.15;
      if (liftOff && nodes && rpm > CFG.idleRpm + 2500) {
        const s = clamp((rpm - 2500) / (CFG.redlineRpm - 2500), 0.2, 1);
        playPop(s);
        this.onPop?.(s);
      }
      prevThrottle = throttle;

      // Flame level for the existing exhaust effect
      const nearRedline = clamp((rpm - CFG.redlineRpm * 0.85) / (CFG.redlineRpm * 0.15), 0, 1);
      this.onFlame?.(nearRedline * clamp((throttle - 0.7) / 0.3, 0, 1));

      if (!nodes) return;
      const now = ctx.currentTime;
      if (now < nodes.catchTime) return; // starter is still playing

      // Crossfade idle to revs as RPM rises. Both loops keep playing.
      const frac = clamp((rpm - CFG.idleRpm) / (CFG.redlineRpm - CFG.idleRpm), 0, 1);
      const loadMix = clamp(frac * 1.1 + throttle * 0.3, 0, 1);
      const vol = 0.6 + 0.4 * throttle;
      const tc = 0.06;
      nodes.idle.g.gain.setTargetAtTime((1 - loadMix) * 0.9 * vol, now, tc);
      nodes.load.g.gain.setTargetAtTime((0.12 + loadMix * 0.88) * vol, now, tc);

      // Pitch rises with RPM. Square-root curve keeps it climbing without sounding like a chipmunk.
      const pitch = clamp(Math.sqrt(rpm / CFG.refRpm), CFG.minRate, CFG.maxRate);
      nodes.idle.src.playbackRate.setTargetAtTime(pitch, now, tc);
      nodes.load.src.playbackRate.setTargetAtTime(pitch, now, tc);
    },

    stop(instant = false) {
      if (!nodes) return;
      const n = nodes;
      nodes = null;
      const now = ctx.currentTime;
      const fade = instant ? 0.01 : 0.4;
      for (const layer of [n.idle, n.load]) {
        layer.g.gain.cancelScheduledValues(now);
        layer.g.gain.setTargetAtTime(0, now, fade / 3);
        layer.src.stop(now + fade + 0.05);
      }
      try { n.startSrc.stop(now + fade + 0.05); } catch (_) { /* already ended */ }
    },
  };

  return engine;
}
