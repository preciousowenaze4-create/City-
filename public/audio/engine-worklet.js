// Multi-cylinder physical combustion engine synthesizer (AudioWorkletProcessor).
// Self-contained real-time crank-angle DSP: supports 4/6/8/10/12 cylinders,
// twin-bank exhaust headers, collector, muffler valve flap, twin tailpipes,
// intake plenum/runner/howl formants, valvetrain, starter motor, turbocharger,
// supercharger whine, overrun afterfire pops, and ignition-cut blats.
//
// Output channels (5-ch mid/side per voice):
//   [0] exhaust mid  [1] exhaust side  [2] intake mid  [3] intake side  [4] mech (centre)

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;
const TINY = 1e-15;
const ANTI_DENORMAL = 1e-20;

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const smoothstep = (x, lo, hi) => {
  const t = clamp((x - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const onePoleCoef = (tauS, sr) => (tauS <= 0 ? 1 : 1 - Math.exp(-1 / (tauS * sr)));
const decayCoef = (tauS, sr) => Math.exp(-1 / (tauS * sr));

class Comb {
  constructor(delayS, feedback, lpHz, sr, minScale = 1) {
    this.base = Math.max(1, delayS * sr);
    this.len = Math.ceil(this.base) + 4;
    this.buf = new Float32Array(this.len);
    this.w = 0;
    this.g = feedback;
    this.c = 1 - Math.exp((-TWO_PI * lpHz) / sr);
    this.lp = 0;
    this.minD = Math.max(1, this.base * minScale);
  }
  tick(x, scale = 1) {
    let d = this.base * scale;
    if (d < this.minD) d = this.minD;
    const di = d | 0;
    const f = d - di;
    let i0 = this.w - di;
    if (i0 < 0) i0 += this.len;
    let i1 = i0 - 1;
    if (i1 < 0) i1 += this.len;
    const v = this.buf[i0] + f * (this.buf[i1] - this.buf[i0]);
    this.lp += this.c * (v - this.lp) + ANTI_DENORMAL;
    const y = x + this.g * this.lp;
    this.buf[this.w] = y;
    if (++this.w >= this.len) this.w = 0;
    return y;
  }
}

class Svf {
  constructor() {
    this.ic1 = 0;
    this.ic2 = 0;
    this.a1 = 0;
    this.a2 = 0;
    this.a3 = 0;
    this.k = 1;
    this.band = 0;
  }
  set(hz, q, sr) {
    const g = Math.tan((Math.PI * clamp(hz, 10, sr * 0.45)) / sr);
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }
  copy(o) {
    this.k = o.k;
    this.a1 = o.a1;
    this.a2 = o.a2;
    this.a3 = o.a3;
  }
  tick(x) {
    const v3 = x + ANTI_DENORMAL - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    this.band = v1;
    return v2;
  }
  bp(x) {
    this.tick(x);
    return this.k * this.band;
  }
}

class DcBlock {
  constructor(r) {
    this.r = r;
    this.x1 = 0;
    this.y1 = 0;
  }
  tick(x) {
    let y = x - this.x1 + this.r * this.y1;
    if (y < TINY && y > -TINY) y = 0;
    this.x1 = x;
    this.y1 = y;
    return y;
  }
}

class Env {
  constructor() {
    this.s0 = 0;
    this.s1 = 0;
    this.s2 = 0;
    this.k0 = 0;
    this.k1 = 0;
    this.k2 = 0;
    this.ka = 0;
  }
  set(kd, ka) {
    this.k0 = kd;
    this.ka = ka;
    this.k1 = kd * ka;
    this.k2 = kd * ka * ka;
  }
  add(amp, frac) {
    const f0 = Math.pow(this.k0, frac);
    const fa = Math.pow(this.ka, frac);
    this.s0 += amp * f0;
    this.s1 += amp * f0 * fa;
    this.s2 += amp * f0 * fa * fa;
  }
  decay() {
    this.s0 *= this.k0;
    this.s1 *= this.k1;
    this.s2 *= this.k2;
    if (this.s0 < TINY && this.s0 > -TINY) {
      this.s0 = 0;
      this.s1 = 0;
      this.s2 = 0;
    }
  }
  value() {
    return this.s0 - 2 * this.s1 + this.s2;
  }
}

const R_RASP = 0;
const R_FLAP = 1;
const R_HOLLOW = 2;
const R_INTAKE = 3;
const R_TURB = 4;
const R_S3C = 5;
const R_S3S = 6;
const R_S6C = 7;
const R_S6S = 8;
const R_S15C = 9;
const R_S15S = 10;
const R_WHINE = 11;
const R_WOBBLE = 12;
const R_DSCALE = 13;
const R_TWHINE = 14;
const R_TWHOOSH = 15;
const R_SCWHINE = 16;
const R_MECH0 = 17;

class CarCombustionProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 0, minValue: 0, maxValue: 12000, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'cut', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'combustion', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'starter', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'twoStep', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    const C = opts.config;
    if (!C) throw new Error('car-combustion-engine worklet: processorOptions.config is required');
    this.C = C;
    const sr = sampleRate;
    this.sr = sr;

    this.noiseState = (((opts.seed || 1) * 2654435761) | 0) || 1;
    this.randState = (((opts.seed || 1) * 40503 + 0x5bd1e995) | 0) || 7;

    const S = C.smoothing;
    this.aRpm = onePoleCoef(S.rpmTauS, sr);
    this.aLoad = onePoleCoef(S.loadTauS, sr);
    this.aCut = onePoleCoef(S.cutTauS, sr);
    this.aComb = onePoleCoef(S.combustionTauS, sr);
    this.aStart = onePoleCoef(S.starterTauS, sr);
    this.initialized = false;
    this.rpmS = 0;
    this.loadS = 0;
    this.cutS = 0;
    this.combS = 0;
    this.startS = 0;
    this.twoS = 0;

    const N = C.firingOrder.length;
    this.nCyl = N;
    this.slotDeg = 720 / N;
    this.firingIntervals = Array.isArray(C.firingIntervalsDeg) && C.firingIntervalsDeg.length === N
      ? C.firingIntervalsDeg
      : null;
    this.bo = N / 4;
    this.cylOfSlot = new Int32Array(N);
    this.bankOfCyl = new Int32Array(N + 1);
    this.imbDeg = new Float64Array(N + 1);
    this.imbUnit = new Float64Array(N + 1);
    this.bankGain = new Float64Array(N + 1);
    for (let s = 0; s < N; s++) this.cylOfSlot[s] = C.firingOrder[s];
    for (let c = 1; c <= N; c++) {
      this.bankOfCyl[c] = c >= C.bankBFirstCylinder ? 1 : 0;
      const bankB = this.bankOfCyl[c] === 1;
      this.imbDeg[c] = (this.rand() * 2 - 1) * C.imbalance.timingDeg + (bankB ? C.bankB.timingDeg : 0);
      this.imbUnit[c] = this.rand() * 2 - 1;
      this.bankGain[c] = bankB ? C.bankB.gain : 1;
    }
    this.imbSpread = C.imbalance.gainLo;
    this.slotIdx = 0;
    this.slotBase = 0;
    this.nextFire = this.imbDeg[this.cylOfSlot[0]];
    this.theta = Math.min(0, this.nextFire) - 1;
    this.tickAngle = 1e9;
    this.lump = 0;
    this.lumpSigma = 0;

    this.zr = 0;
    this.zi = 0;
    this.resyncPhasor();

    let maxM = 4;
    this.mechPow = new Int32Array(C.mech.orders.length);
    this.mechTrig = false;
    for (let i = 0; i < C.mech.orders.length; i++) {
      const m = C.mech.orders[i] / this.bo;
      if (Math.abs(m - Math.round(m)) > 1e-9) this.mechTrig = true;
      this.mechPow[i] = Math.round(m);
      if (m > maxM) maxM = Math.round(m);
    }
    this.nPow = maxM + 1;
    this.powR = new Float64Array(this.nPow);
    this.powI = new Float64Array(this.nPow);

    this.envD = [new Env(), new Env()];
    this.envU = [new Env(), new Env()];
    this.envThump = new Env();
    this.envIntake = new Env();
    this.envPop = new Env();
    this.envBlat = new Env();
    this.envTick = new Env();
    this.popCountdown = -1;
    this.popPendingAmp = 0;
    this.popPendingDecay = 0.99;
    this.burstLeft = 0;
    this.sinceBurst = 1e9;
    this.energy = 0;
    this.energyTarget = 0;
    this.armed = false;
    this.sinceLift = 1e9;
    this.wasLoaded = false;

    this.nRamps = R_MECH0 + C.mech.orders.length;
    this.rampCur = new Float64Array(this.nRamps);
    this.rampInc = new Float64Array(this.nRamps);
    this.rampTgt = new Float64Array(this.nRamps);
    this.firstBlock = true;
    this.dScale = 1;
    this.aDScale = onePoleCoef(C.exhaust.gasTemp.tauS, sr);

    const X = C.exhaust;
    const minScale = 1 / (1 + X.gasTemp.amount * 1.2);
    this.hdrA = new Comb(X.headerA.delayS, X.headerA.feedback, X.headerA.lpHz, sr, minScale);
    this.hdrB = new Comb(X.headerB.delayS, X.headerB.feedback, X.headerB.lpHz, sr, minScale);
    this.main = new Comb(X.main.delayS, X.main.feedback, X.main.lpHz, sr, minScale);
    this.muf1 = new Comb(X.muffler1.delayS, X.muffler1.feedback, X.muffler1.lpHz, sr);
    this.muf2 = new Comb(X.muffler2.delayS, X.muffler2.feedback, X.muffler2.lpHz, sr);
    this.tailL = new Comb(X.tail.delayS, X.tail.feedback, X.tail.lpHz, sr);
    this.tailR = new Comb(X.tail2.delayS, X.tail2.feedback, X.tail2.lpHz, sr);
    this.exLp = new Svf();
    this.exLpSide = new Svf();
    this.dcPulseA = new DcBlock(C.pulseDcR);
    this.dcPulseB = new DcBlock(C.pulseDcR);
    this.dcEx = new DcBlock(C.dcR);
    this.dcExS = new DcBlock(C.dcR);
    this.dcIn = new DcBlock(C.dcR);
    this.dcInS = new DcBlock(C.dcR);
    this.dcMe = new DcBlock(C.dcR);
    this.turbLp = 0;
    this.turbLp2 = 0;
    this.turbC = 1 - Math.exp((-TWO_PI * C.pulse.turbulenceLpHz) / sr);
    this.turbNorm = 1 / Math.sqrt(this.turbC / (2 - this.turbC) / 3);
    this.raspHpLp = 0;
    this.raspHpC = 1 - Math.exp((-TWO_PI * C.rasp.hpHz) / sr);
    this.raspLp = new Svf();
    this.raspLp.set(C.rasp.lpHz, 0.5412, sr);
    this.raspLp2 = new Svf();
    this.raspLp2.set(C.rasp.lpHz, 1.3066, sr);

    this.plenum = new Svf();
    this.plenum.set(C.intake.plenum.hz, C.intake.plenum.q, sr);
    this.runner = new Svf();
    this.howl = new Svf();
    this.inSide = new Svf();
    this.inSide.set(C.intake.side.hz, C.intake.side.q, sr);
    this.inDirect = 0;
    this.inDirectC = 1 - Math.exp((-TWO_PI * C.intake.directLpHz) / sr);

    this.tickBp = new Svf();
    this.tickBp.set(C.mech.tick.bpHz, C.mech.tick.q, sr);
    this.tickBp2 = new Svf();
    this.tickBp2.set(C.mech.tick.bpHz, C.mech.tick.q, sr);
    this.envTick.set(decayCoef(C.mech.tick.decayS, sr), decayCoef(C.mech.tick.attackS, sr));
    this.nOrders = C.mech.orders.length;
    this.starterPhase = 0;
    this.starterMotorBp = new Svf();
    this.starterGearBp = new Svf();
    this.starterMotorBp.set(420, 2.2, sr);
    this.starterGearBp.set(920, 2.6, sr);

    this.kA = decayCoef(C.pulse.attackS, sr);
    this.u = C.pulse.rarefaction;
    this.kIA = decayCoef(C.intake.attackS, sr);
    this.aEnergy = 0;
    this.pulseAmp = 0;
    this.fullAmp = 0;
    this.jitDeg = 0;
    this.jitGain = 0;
    this.popProb = 0;
    this.tickAmp = 0;
    this.thumpAmp = 0;
    this.whineInc = 0;
    this.kPopA = decayCoef(C.overrun.attackS, sr);
    this.envThump.set(decayCoef(C.starter.thumpDecayS, sr), decayCoef(C.starter.thumpAttackS, sr));
    this.envBlat.set(decayCoef(C.cut.blatDecayS, sr), decayCoef(C.cut.blatAttackS, sr));
    this.envPop.set(0.99, this.kPopA);
    this.blockS = 128 / sr;

    const T = C.turbo;
    this.turbo = !!T;
    this.boost = 0;
    this.shaft = 0;
    this.tPhase = 0;
    this.tInc = 0;
    this.bovArmed = false;
    this.sinceBov = 1e9;
    this.prevCut = 0;
    this.flPhase = 0;
    this.flInc = 0;
    this.envBov = new Env();
    if (T) {
      this.whooshBp = new Svf();
      this.tWhineBp = new Svf();
      this.tWhineBp.set(T.whine.hzLo, 4.2, sr);
      this.bovBp = new Svf();
      this.bovBp.set(T.bov.hzStart, T.bov.q, sr);
      this.envBov.set(decayCoef(T.bov.decayS, sr), decayCoef(T.bov.attackS, sr));
      this.bovPeak = 1e-9;
    }

    this.supercharger = !!C.supercharger;
    this.scPhase = 0;
    this.scInc = 0;
    this.scBp = new Svf();
    if (C.supercharger) {
      this.scBp.set(C.supercharger.hzLo, 4.8, sr);
    }
  }

  rand() {
    let s = this.randState;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.randState = s;
    return (s >>> 0) / 4294967296;
  }

  noise() {
    let s = this.noiseState;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.noiseState = s;
    return (s >>> 0) / 2147483648 - 1;
  }

  gauss() {
    return (this.rand() + this.rand() + this.rand() - 1.5) * 2;
  }

  resyncPhasor() {
    const a = this.bo * this.theta * DEG;
    this.zr = Math.cos(a);
    this.zi = Math.sin(a);
  }

  pulseSpectrum(w, td, ta, tu, u) {
    this.pRe = 0;
    this.pIm = 0;
    this.addG(w, td, ta, 1 + u);
    this.addG(w, tu, ta, -u);
  }

  addG(w, tau, ta, g) {
    this.addF(w, tau, g);
    this.addF(w, 1 / (1 / tau + 1 / ta), -2 * g);
    this.addF(w, 1 / (1 / tau + 2 / ta), g);
  }

  addF(w, tau, g) {
    const d = 1 + w * w * tau * tau;
    this.pRe += (g * tau) / d;
    this.pIm -= (g * w * tau * tau) / d;
  }

  setRamp(i, v) {
    this.rampTgt[i] = v;
  }

  setRampPhasor(iRe, a) {
    const m = Math.hypot(this.pRe, this.pIm) || 1;
    this.rampTgt[iRe] = (a * this.pRe) / m;
    this.rampTgt[iRe + 1] = (a * this.pIm) / m;
  }

  updateBlock() {
    const C = this.C;
    const P = C.pulse;
    const sr = this.sr;
    const rpm = this.rpmS;
    const load = this.loadS;
    const red = C.redlineRpm;
    const rpmN = clamp(rpm / red, 0, 1.2);
    const rpmN1 = clamp(rpmN, 0, 1);
    const fFire = (rpm * this.nCyl) / 120;
    const T = fFire > 1 ? 1 / fFire : 1;
    const td = clamp(lerp(P.decayFracLo, P.decayFracHi, rpmN1) * T, P.decayMinS, P.decayMaxS);
    const ta = P.attackS;
    const tu = td * P.rarefactionTauMul;
    const kA = this.kA;
    this.envD[0].set(decayCoef(td, sr), kA);
    this.envD[1].set(decayCoef(td, sr), kA);
    this.envU[0].set(decayCoef(tu, sr), kA);
    this.envU[1].set(decayCoef(tu, sr), kA);
    this.envIntake.set(decayCoef(td * C.intake.decayMul, sr), this.kIA);

    if (this.turbo) this.updateTurbo(rpm, load, rpmN1);

    if (this.supercharger) {
      const SC = C.supercharger;
      const scFreq = lerp(SC.hzLo, SC.hzHi, rpmN1);
      this.scInc = (TWO_PI * scFreq) / sr;
      this.scBp.set(scFreq, 4.8, sr);
      const scAmp = SC.level * Math.pow(rpmN1, 1.15) * (SC.loadMin + (1 - SC.loadMin) * load) * this.combS;
      this.setRamp(R_SCWHINE, scAmp);
    } else {
      this.setRamp(R_SCWHINE, 0);
    }

    const idleFloor = P.idleLoad * (1 - smoothstep(rpm, P.idleLoadFadeRpm[0], P.idleLoadFadeRpm[1]));
    const tl = this.turbo ? C.turbo.torqueLag : 0;
    const effLoad = Math.max(load * (1 - tl + tl * this.boost), idleFloor, P.minLoad);
    const rpmGain = lerp(P.rpmGainLo, P.rpmGainHi, rpmN1);
    // Compensate pulse RMS energy narrowing at higher firing frequencies so high-RPM pull stays full and present
    const dutyComp = clamp(Math.sqrt(clamp((0.32 * T) / Math.max(td, 1e-4), 0.7, 2.2)), 0.85, 1.48);
    this.pulseAmp = Math.pow(effLoad, P.loadExponent) * rpmGain * dutyComp;
    this.fullAmp = rpmGain * dutyComp;
    this.jitDeg = lerp(C.jitter.timingDegLo, C.jitter.timingDegHi, rpmN1);
    this.jitGain = lerp(C.jitter.gainLo, C.jitter.gainHi, rpmN1);
    this.imbSpread = lerp(C.imbalance.gainLo, C.imbalance.gainHi, rpmN1);
    this.lumpSigma = lerp(C.lump.sigmaLo, C.lump.sigmaHi, smoothstep(rpm, C.lump.fadeRpm[0], C.lump.fadeRpm[1]));
    this.setRamp(R_TURB, P.turbulence + P.turbulenceOffLoad * (1 - load));

    const w3 = TWO_PI * fFire;
    const Su = C.support;
    const s3 = lerp(Su.order3Lo, Su.order3Hi, rpmN1);
    this.pulseSpectrum(w3, td, ta, tu, this.u);
    const m3 = (2 * Math.hypot(this.pRe, this.pIm)) / T;
    this.setRampPhasor(R_S3C, s3 * m3);
    this.pulseSpectrum(2 * w3, td, ta, tu, this.u);
    const m6 = (2 * Math.hypot(this.pRe, this.pIm)) / T;
    this.setRampPhasor(R_S6C, Su.order6 * m6);
    this.pulseSpectrum(0.5 * w3, td, ta, tu, this.u);
    this.setRampPhasor(R_S15C, Su.order1_5 * m3 * (1 + s3));
    this.aEnergy = onePoleCoef(Math.max(Su.followerPeriods * T, Su.followerMinS), sr);

    const X = C.exhaust;
    const flapOpen = load * smoothstep(rpm, X.flapOpenRpm[0], X.flapOpenRpm[1]);
    this.setRamp(R_FLAP, lerp(X.flapMixClosed, X.flapMixOpen, flapOpen));
    const L = X.lowpass;
    const fc = Math.min(L.maxHz, L.baseHz + L.perRpmHz * rpm * (L.loadMin + (1 - L.loadMin) * load));
    this.exLp.set(fc, L.q, sr);
    this.exLpSide.copy(this.exLp);
    this.setRamp(R_HOLLOW, X.hollow * (1 - load) * smoothstep(rpm, X.hollowRpm[0], X.hollowRpm[1]));
    this.setRamp(R_DSCALE, 1 / (1 + X.gasTemp.amount * load * rpmN));

    const R = C.rasp;
    this.setRamp(
      R_RASP,
      R.level *
        smoothstep(rpm, R.startRpm, R.fullRpm) *
        (R.loadMin + (1 - R.loadMin) * load) *
        (1 + R.cutGain * this.cutS),
    );

    const I = C.intake;
    const lvl = I.levelBase + I.levelRange * load * Math.pow(rpmN1, I.levelExp);
    let bump = 1;
    for (let i = 0; i < I.flapBumps.length; i++) {
      const b = I.flapBumps[i];
      bump += b.gain * smoothstep(rpm, b.rpm - b.width, b.rpm + b.width);
    }
    this.setRamp(R_INTAKE, lvl * bump * I.gain * smoothstep(rpm, I.presenceRpm[0], I.presenceRpm[1]));
    this.runner.set(lerp(I.runner.hzLo, I.runner.hzHi, rpmN1), I.runner.q, sr);
    this.howl.set(lerp(I.howl.hzLo, I.howl.hzHi, rpmN1), I.howl.q, sr);

    const M = C.mech;
    const presence = smoothstep(rpm, 0, M.presenceRpm);
    const mr = Math.pow(rpmN1, M.ampRpmExp);
    for (let i = 0; i < this.nOrders; i++) {
      this.setRamp(R_MECH0 + i, lerp(M.ampLo[i], M.ampHi[i], mr) * presence * M.gain);
    }
    this.tickAmp = lerp(M.tick.levelLo, M.tick.levelHi, rpmN1) * presence;

    const O = C.overrun;
    if (load > O.armLoad) {
      this.wasLoaded = true;
      this.armed = false;
    } else if (this.wasLoaded && load < O.liftLoad) {
      this.wasLoaded = false;
      this.armed = true;
      this.sinceLift = 0;
    }
    if (this.armed) {
      this.sinceLift += this.blockS;
      const fade = Math.max(0, 1 - this.sinceLift / O.windowS);
      if (fade <= 0) this.armed = false;
      this.popProb =
        (O.probBase + O.probPerRpm * rpmN) *
        fade *
        smoothstep(rpm, O.minRpm, O.fullRpm) *
        this.combS *
        (load < O.liftLoad ? 1 : 0);
    } else {
      this.popProb = 0;
    }
    this.sinceBurst += this.blockS;

    const St = C.starter;
    const crankOnly = this.startS * (1 - this.combS);
    this.thumpAmp = St.thumpGain * crankOnly;
    const motorCenterHz = clamp((rpm * St.whineOrder) / 60, 220, 720);
    this.whineInc = motorCenterHz / sr;
    this.starterMotorBp.set(motorCenterHz * 0.85, 2.0, sr);
    this.starterGearBp.set(motorCenterHz * 1.95, 2.8, sr);
    this.setRamp(R_WHINE, St.whineLevel * crankOnly);
    this.setRamp(R_WOBBLE, St.wobble * crankOnly);

    for (let i = 0; i < this.nRamps; i++) {
      if (this.firstBlock) this.rampCur[i] = this.rampTgt[i];
      this.rampInc[i] = (this.rampTgt[i] - this.rampCur[i]) / 128;
    }
    if (this.firstBlock) this.dScale = this.rampTgt[R_DSCALE];
    this.firstBlock = false;
  }

  updateTurbo(rpm, load, rpmN1) {
    const T = this.C.turbo;
    const B = T.bov;
    const dt = this.blockS;
    const avail = smoothstep(rpm, T.spoolRpm[0], T.spoolRpm[1]);
    const target = load * avail * this.combS * (1 - T.cutDump * this.cutS);
    const tauB = target > this.boost ? T.spoolTauS : T.dumpTauS;
    this.boost += (target - this.boost) * (1 - Math.exp(-dt / tauB));

    const sTarget = Math.max(this.boost, T.shaftIdle * rpmN1 * this.combS);
    const tauS = sTarget > this.shaft ? T.shaftUpTauS : T.shaftDownTauS;
    this.shaft += (sTarget - this.shaft) * (1 - Math.exp(-dt / tauS));

    this.sinceBov += dt;
    if (load > B.armLoad && this.boost > B.armBoost) this.bovArmed = true;
    let g = 0;
    if (this.bovArmed && load < B.liftLoad) {
      g = 1;
      this.bovArmed = false;
    } else if (this.prevCut < 0.5 && this.cutS >= 0.5 && this.boost > B.armBoost * 0.6) {
      g = B.shiftGain;
    }
    this.prevCut = this.cutS;
    if (g > 0 && this.sinceBov > B.minIntervalS) {
      const amp = B.level * g * clamp(this.boost / Math.max(B.armBoost, 1e-3), 0, 1.6);
      this.envBov.add(amp, 0);
      this.bovPeak = Math.max(amp, 1e-9);
      this.boost *= 1 - B.dump;
      this.sinceBov = 0;
    }
    const bovNorm = clamp(this.envBov.s0 / this.bovPeak, 0, 1);
    this.bovBp.set(lerp(B.hzEnd, B.hzStart, bovNorm), B.q, this.sr);
    this.flInc = (TWO_PI * B.flutterHz * (0.45 + 0.55 * bovNorm)) / this.sr;

    const W = T.whine;
    const H = T.whoosh;
    const whineHz = lerp(W.hzLo, W.hzHi, this.shaft);
    this.tInc = (TWO_PI * whineHz) / this.sr;
    this.tWhineBp.set(whineHz, 4.2, this.sr);
    this.setRamp(R_TWHINE, W.level * Math.pow(this.shaft, 1.5) * (W.loadMin + (1 - W.loadMin) * load));
    this.whooshBp.set(lerp(H.hzLo, H.hzHi, this.shaft), H.q, this.sr);
    this.setRamp(R_TWHOOSH, H.level * this.boost);
  }

  fire(frac) {
    const C = this.C;
    const slot = this.slotIdx;
    const cyl = this.cylOfSlot[slot];
    const bank = this.bankOfCyl[cyl];

    this.lump = C.lump.rho * this.lump + Math.sqrt(1 - C.lump.rho * C.lump.rho) * this.lumpSigma * this.gauss();
    const cg =
      (1 + this.imbUnit[cyl] * this.imbSpread) *
      this.bankGain[cyl] *
      (1 + this.jitGain * this.gauss()) *
      Math.max(0, 1 + this.lump);

    let amp = this.pulseAmp * this.combS * cg;
    if (this.cutS > 0.001 && this.rand() < this.cutS) {
      const T = C.twoStep;
      const two = this.twoS;
      if (this.loadS > 0.3 && this.rand() < lerp(C.cut.blatProb, T.blatProb, two)) {
        this.envBlat.add(this.fullAmp * lerp(C.cut.blatGain, T.blatGain, two) * this.loadS * this.combS * cg, frac);
      }
      if (two > 0.01 && this.popCountdown < 0 && this.sinceBurst > T.minBangSpacingS && this.rand() < T.bangProb * two) {
        this.schedulePop(lerp(T.delayMinS, T.delayMaxS, this.rand()), T.bangGain * two);
        this.burstLeft = this.rand() < T.burstProb ? 1 + Math.floor(this.rand() * 2) : 0;
        this.sinceBurst = 0;
      }
      amp = 0;
    }
    if (amp > 0) {
      this.envD[bank].add(amp, frac);
      this.envU[bank].add(amp, frac);
    }
    this.energyTarget = this.pulseAmp * this.combS * (this.cutS > 0.5 ? 0 : 1);

    if (this.thumpAmp > 1e-5) {
      this.envThump.add(this.thumpAmp * cg, frac);
      // Gentle intake manifold pumping during starter cranking
      this.envIntake.add(0.45 * cg, frac);
    } else {
      this.envIntake.add(cg, frac);
    }
    if (this.tickAmp > 0) this.envTick.add(this.tickAmp * cg, frac);
    this.tickAngle = this.theta + C.mech.tick.secondTickDeg;

    if (this.popProb > 0 && this.popCountdown < 0 && this.sinceBurst > C.overrun.minBurstSpacingS && this.rand() < this.popProb) {
      const O = C.overrun;
      this.burstLeft = this.rand() < O.burstProb ? 1 + Math.floor(this.rand() * 2) : 0;
      this.schedulePop(lerp(O.delayMinS, O.delayMaxS, this.rand()));
      this.sinceBurst = 0;
    }

    const stepDeg = this.firingIntervals ? this.firingIntervals[slot] : this.slotDeg;
    this.slotIdx = (slot + 1) % this.nCyl;
    this.slotBase += stepDeg;
    this.nextFire = this.slotBase + this.imbDeg[this.cylOfSlot[this.slotIdx]] + this.gauss() * this.jitDeg;
  }

  schedulePop(delayS, gainMul = 1) {
    const O = this.C.overrun;
    this.popCountdown = Math.round(delayS * this.sr);
    this.popPendingAmp = this.fullAmp * lerp(O.gainMin, O.gainMax, this.rand()) * gainMul;
    this.popPendingDecay = decayCoef(lerp(O.decayMinS, O.decayMaxS, this.rand()), this.sr);
  }

  process(_inputs, outputs, params) {
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const chE = out[0];
    const chES = out[1];
    const chI = out[2];
    const chIS = out[3];
    const chM = out[4];
    const N = chE.length;
    const C = this.C;
    const sr = this.sr;
    const rpmT = params.rpm[0];
    const loadT = params.load[0];
    const cutT = params.cut[0];
    const combT = params.combustion[0];
    const startT = params.starter[0];
    this.twoS = params.twoStep ? params.twoStep[0] : 0;

    if (!this.initialized) {
      this.rpmS = rpmT;
      this.loadS = loadT;
      this.cutS = cutT;
      this.combS = combT;
      this.startS = startT;
      this.initialized = true;
    }

    this.updateBlock();

    const u = this.u;
    const X = C.exhaust;
    const I = C.intake;
    const O = C.overrun;
    const St = C.starter;
    const hdrWet = X.headerWet;
    const mainWet = X.mainWet;
    const popNoise = O.noiseMix;
    const blatNoise = C.cut.blatNoise;
    const sideTail = X.stereo.tailSide;
    const sideBank = X.stereo.bankSide;
    const inSideLvl = I.side.level;
    const nOrders = this.nOrders;
    const orders = C.mech.orders;
    const mechPow = this.mechPow;
    const mechTrig = this.mechTrig;
    const rc = this.rampCur;
    const ri = this.rampInc;
    const nR = this.nRamps;
    const nPow = this.nPow;
    const powR = this.powR;
    const powI = this.powI;
    const eDA = this.envD[0];
    const eDB = this.envD[1];
    const eUA = this.envU[0];
    const eUB = this.envU[1];
    const aDS = this.aDScale;

    for (let n = 0; n < N; n++) {
      for (let i = 0; i < nR; i++) rc[i] += ri[i];

      this.rpmS += this.aRpm * (rpmT - this.rpmS);
      this.loadS += this.aLoad * (loadT - this.loadS);
      this.cutS += this.aCut * (cutT - this.cutS);
      this.combS += this.aComb * (combT - this.combS);
      this.startS += this.aStart * (startT - this.startS);

      const wobble = rc[R_WOBBLE];
      const rpmEff = wobble > 1e-9 ? this.rpmS * (1 + wobble * 2 * this.zr * this.zi) : this.rpmS;
      const dTh = (rpmEff * 6) / sr;
      this.theta += dTh;

      const a = this.bo * dTh * DEG;
      const a2 = a * a;
      const ca = 1 - a2 * 0.5 + (a2 * a2) / 24;
      const sa = a * (1 - a2 / 6);
      const zr = this.zr * ca - this.zi * sa;
      this.zi = this.zr * sa + this.zi * ca;
      this.zr = zr;

      eDA.decay();
      eDB.decay();
      eUA.decay();
      eUB.decay();
      this.envIntake.decay();
      this.envThump.decay();
      this.envPop.decay();
      this.envBlat.decay();
      this.envTick.decay();
      if (this.turbo) this.envBov.decay();

      if (dTh > 0) {
        if (this.theta >= this.nextFire) this.fire((this.theta - this.nextFire) / dTh);
        if (this.theta >= this.tickAngle) {
          if (this.tickAmp > 0) this.envTick.add(this.tickAmp, (this.theta - this.tickAngle) / dTh);
          this.tickAngle = 1e9;
        }
      }
      if (this.theta >= 720) {
        this.theta -= 720;
        this.nextFire -= 720;
        this.slotBase -= 720;
        if (this.tickAngle < 1e8) this.tickAngle -= 720;
        this.resyncPhasor();
      }
      if (this.popCountdown >= 0 && this.popCountdown-- === 0) {
        this.envPop.set(this.popPendingDecay, this.kPopA);
        this.envPop.add(this.popPendingAmp, 0);
        if (this.burstLeft > 0) {
          this.burstLeft--;
          this.schedulePop(lerp(O.burstGapMinS, O.burstGapMaxS, this.rand()));
        }
      }

      this.energy += this.aEnergy * (this.energyTarget - this.energy);
      this.dScale += aDS * (rc[R_DSCALE] - this.dScale);

      powR[0] = 1;
      powI[0] = 0;
      for (let m = 1; m < nPow; m++) {
        powR[m] = powR[m - 1] * this.zr - powI[m - 1] * this.zi;
        powI[m] = powR[m - 1] * this.zi + powI[m - 1] * this.zr;
      }

      const white = this.noise();
      const white2 = this.noise();
      this.turbLp += this.turbC * (white - this.turbLp);
      this.turbLp2 += this.turbC * (white2 - this.turbLp2);
      const nT = this.turbLp * this.turbNorm;
      const nT2 = this.turbLp2 * this.turbNorm;
      const tm = 1 + rc[R_TURB] * nT;

      let pA = ((1 + u) * eDA.value() - u * eUA.value()) * tm;
      let pB = ((1 + u) * eDB.value() - u * eUB.value()) * tm;

      const E = this.energy;
      const sup =
        E *
        (powR[2] * rc[R_S3C] -
          powI[2] * rc[R_S3S] +
          powR[4] * rc[R_S6C] -
          powI[4] * rc[R_S6S] +
          powR[1] * rc[R_S15C] -
          powI[1] * rc[R_S15S]);
      const thump = this.envThump.value() * (0.7 + 0.3 * nT);
      const hollow = rc[R_HOLLOW];
      const pump = hollow > 1e-9 ? hollow * nT * (0.5 + 0.5 * powR[2]) : 0;

      pA = this.dcPulseA.tick(pA + 0.5 * (sup + thump) + pump);
      pB = this.dcPulseB.tick(pB + 0.5 * (sup + thump) + pump);

      const ds = this.dScale;
      const hA = this.hdrA.tick(pA, ds);
      const hB = this.hdrB.tick(pB, ds);
      let x = (pA + pB) * (1 - hdrWet) + (hA + hB) * hdrWet;

      x += this.envPop.value() * (1 - popNoise + popNoise * nT);
      x += this.envBlat.value() * (1 - blatNoise + blatNoise * nT);

      const m = this.main.tick(x, ds);
      x = x * (1 - mainWet) + m * mainWet;

      const muff = 0.5 * (this.muf1.tick(x) + this.muf2.tick(x));
      const flap = rc[R_FLAP];
      x = x * (1 - flap) + muff * flap;

      const tL = this.tailL.tick(x);
      const tR = this.tailR.tick(x);
      const mid = 0.5 * (tL + tR);
      const side = sideTail * 0.5 * (tL - tR) + sideBank * (hA - hB);

      this.raspHpLp += this.raspHpC * (mid - this.raspHpLp);
      const hp = (mid - this.raspHpLp) * C.rasp.drive;
      const rasp = this.raspLp2.tick(this.raspLp.tick(hp / Math.sqrt(1 + hp * hp)));
      const ex = this.exLp.tick(mid) + rc[R_RASP] * rasp;

      chE[n] = this.dcEx.tick(ex * X.gain);
      if (chES) chES[n] = this.dcExS.tick(this.exLpSide.tick(side) * X.gain);

      const lvlI = rc[R_INTAKE];
      if (chI) {
        const env = this.envIntake.value();
        const src = env * (I.tonal + I.noise * nT2);
        this.inDirect += this.inDirectC * (src - this.inDirect);
        const y =
          this.plenum.bp(src) * I.plenum.gain +
          this.runner.bp(src) * I.runner.gain +
          this.howl.bp(src) * I.howl.gain +
          this.inDirect * I.direct;
        let tb = 0;
        let tbS = 0;
        if (this.turbo) {
          // Aerodynamic turbo compressor rush & BOV flutter (zero artificial pure sine oscillators)
          const tw = rc[R_TWHINE];
          if (tw > 1e-7) tb += tw * this.tWhineBp.bp(white2);
          const wh = rc[R_TWHOOSH];
          if (wh > 1e-7) tb += wh * this.whooshBp.bp(white2);
          const eb = this.envBov.value();
          if (eb > 1e-6 || eb < -1e-6) {
            this.flPhase += this.flInc;
            if (this.flPhase > TWO_PI) this.flPhase -= TWO_PI;
            const fd = this.C.turbo.bov.flutter;
            const c = 0.5 + 0.5 * Math.cos(this.flPhase);
            const b = eb * (1 - fd + fd * c * c) * this.bovBp.bp(white);
            tb += b;
            tbS = 0.35 * b;
          }
        }
        chI[n] = this.dcIn.tick(y * lvlI + tb);
        if (chIS) chIS[n] = this.dcInS.tick(this.inSide.bp(env * nT) * inSideLvl * lvlI + tbS);
      }

      if (chM) {
        let mech = 0;
        if (mechTrig) {
          const th = this.theta * DEG;
          for (let k = 0; k < nOrders; k++) mech += rc[R_MECH0 + k] * Math.sin(orders[k] * th);
        } else {
          for (let k = 0; k < nOrders; k++) mech += rc[R_MECH0 + k] * powI[mechPow[k]];
        }
        mech += this.tickBp2.bp(this.tickBp.bp(this.envTick.value() * white));
        const scAmp = rc[R_SCWHINE];
        if (scAmp > 1e-6) {
          this.scPhase += this.scInc;
          if (this.scPhase > TWO_PI) this.scPhase -= TWO_PI;
          // Blend narrowband blower airflow with faint rotor harmonic rather than a raw sine tone
          mech += scAmp * (0.75 * this.scBp.bp(white2) + 0.25 * Math.sin(this.scPhase));
        }
        const whine = rc[R_WHINE];
        if (whine > 1e-6) {
          // Physical geared DC brushed starter motor: compression-modulated motor/gear noise + very faint mechanical hum
          const compMod = 0.52 + 0.48 * clamp(0.5 + 0.5 * this.zr, 0, 1);
          this.starterPhase += this.whineInc * (rpmEff / Math.max(this.rpmS, 1));
          if (this.starterPhase >= 1) this.starterPhase -= 1;
          const sp = this.starterPhase * TWO_PI;
          const motorBody =
            this.starterMotorBp.bp(white) * 1.15 +
            this.starterGearBp.bp(white2) * 0.72 +
            0.12 * Math.sin(sp) +
            St.whineNoise * white * 4;
          mech += whine * compMod * motorBody;
        }
        chM[n] = this.dcMe.tick(mech);
      }
    }

    for (let i = 0; i < nR; i++) rc[i] = this.rampTgt[i];
    return true;
  }
}

registerProcessor('car-combustion-engine', CarCombustionProcessor);
