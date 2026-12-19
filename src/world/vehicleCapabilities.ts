import type * as THREE from 'three';
import { getGameSettings } from './gameSettings';

export type GearMode = 'P' | 'R' | 'N' | 'D' | 'M';
export type DriveTrainMode = '2H' | '4H' | '4L' | 'AWD';
export type EngineIgnitionState = 'off' | 'cranking' | 'running';

export type EngineSoundProfile =
  | 'bmw_m2_cs_s58_i6'
  | 'honda_k20a_i4'
  | 'polestar_4_ev'
  | 'turbo_i4_sport'
  | 'american_v8_muscle'
  | 'exotic_v10_supercar'
  | 'modern_gt_v6';

export interface EngineRpmLoopClip {
  rpm: number;
  url: string;
}

export interface VehicleAudioClips {
  start: string;
  idle: string;
  onLow: string;
  onHigh: string;
  offLow: string;
  offHigh: string;
  limiter?: string;
  pop?: string;
  onLoops?: readonly EngineRpmLoopClip[];
  offLoops?: readonly EngineRpmLoopClip[];
  stemRpms?: {
    idle?: number;
    onLow?: number;
    onHigh?: number;
    offLow?: number;
    offHigh?: number;
  };
}

export interface VehiclePhysicsProfile {
  engineProfile: EngineSoundProfile;
  audioClips: VehicleAudioClips;
  horsepower: number;
  weightKg: number;
  topSpeedKmh: number;
  zeroToHundredSec: number;
  redlineRpm: number;
  idleRpm: number;
  drivetrain: 'RWD' | 'FWD' | 'AWD';
  maxSteerDeg: number;
  gears: number;
  gearRatios?: readonly number[];
  finalDrive?: number;
  weightDistributionFront?: number;
  tireRadiusM?: number;
  peakTorqueRpm?: number;
  peakPowerRpm?: number;
  frontalAreaM2?: number;
  isElectric?: boolean;
}

export interface VehicleCapabilities {
  hasSteerableFrontWheels: boolean;
  hasLowBeamLights: boolean;
  hasHighBeamLights: boolean;
  hasTurnSignals: boolean;
  hasHazardLights: boolean;
  hasHorn: boolean;
  hasHandbrake: boolean;
  hasParkingBrake: boolean;
  hasSportMode: boolean;
  hasNitrous: boolean;
  hasDrivetrainSwitch: boolean;
  hasDoorLocks: boolean;
  hasManualShifter: boolean;
  hasCruiseControl: boolean;
  hasTractionControl: boolean;
  hasOpeningDoors: boolean;
  hasOpeningHood: boolean;
  hasOpeningTrunk: boolean;
  exhaustTipCount?: number;
  // Special car abilities discovered from .glb parts/bones/animations:
  hasSiren: boolean;
  hasSpoilerWing: boolean;
  hasConvertibleRoof: boolean;
  hasFlyingWings: boolean;
}

export const DEFAULT_DRIVE_CAPABILITIES: VehicleCapabilities = {
  hasSteerableFrontWheels: true,
  hasLowBeamLights: true,
  hasHighBeamLights: true,
  hasTurnSignals: false,
  hasHazardLights: false,
  hasHorn: true,
  hasHandbrake: true,
  hasParkingBrake: true,
  hasSportMode: true,
  hasNitrous: true,
  hasDrivetrainSwitch: false,
  hasDoorLocks: true,
  hasManualShifter: true,
  hasCruiseControl: true,
  hasTractionControl: true,
  hasOpeningDoors: false,
  hasOpeningHood: false,
  hasOpeningTrunk: false,
  hasSiren: false,
  hasSpoilerWing: false,
  hasConvertibleRoof: false,
  hasFlyingWings: false,
};

export function inspectModelCapabilities(
  root: THREE.Object3D | null | undefined,
  animationNames: readonly string[] = [],
  base: Partial<VehicleCapabilities> = {},
): VehicleCapabilities {
  const caps: VehicleCapabilities = {
    ...DEFAULT_DRIVE_CAPABILITIES,
    ...base,
  };

  const animLower = animationNames.map((n) => n.toLowerCase());
  const nodeLower: string[] = [];
  if (root) {
    root.traverse((obj) => {
      if (obj.name) nodeLower.push(obj.name.toLowerCase());
    });
  }

  const allText = [...animLower, ...nodeLower].join(' ');

  if (/door_left_open|door_right_open|door_frontleft|door_frontright|doorfrontleft|doorfrontright|animate_door_frontleft|animate_door_frontright|door_open|dummy_front_left/.test(allText)) {
    caps.hasOpeningDoors = true;
  }
  if (/hood_open|animate_hood/.test(allText)) {
    caps.hasOpeningHood = true;
  }
  if (/boot_open|trunk|tailgate|animate_trunk|bootdoor/.test(allText)) {
    caps.hasOpeningTrunk = true;
  }
  if (/headlight|light_head|chassislight|trunklight|frontbumper_mm_lights|body_mm_lights|doorlights|rearlightglow/.test(allText)) {
    caps.hasLowBeamLights = true;
    caps.hasHighBeamLights = true;
  }
  if (/turn_signal|blinker|indicator_left|indicator_right|light_turn/.test(allText)) {
    caps.hasTurnSignals = true;
    caps.hasHazardLights = true;
  }
  if (/siren|police_light|lightbar|beacon/.test(allText)) {
    caps.hasSiren = true;
  }
  if (/wing_fly|flight_wing|hover_wing|jet_wing/.test(allText)) {
    caps.hasFlyingWings = true;
  }
  if (/active_spoiler|aero_wing/.test(allText)) {
    caps.hasSpoilerWing = true;
  }
  if (/convertible|soft_top|roof_open/.test(allText)) {
    caps.hasConvertibleRoof = true;
  }

  return caps;
}

class VehicleHornAudio {
  private ctx: AudioContext | null = null;
  private oscA: OscillatorNode | null = null;
  private oscB: OscillatorNode | null = null;
  private oscC: OscillatorNode | null = null;
  private gain: GainNode | null = null;

  public setActive(active: boolean): void {
    if (typeof window === 'undefined') return;
    if (!active) {
      if (this.gain && this.ctx) {
        this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.016);
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.gain) {
      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      // Dual automotive diaphragm resonance + mild brass saturation
      const shaper = this.ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = (i / 255) * 2 - 1;
        curve[i] = Math.tanh(x * 2.1);
      }
      shaper.curve = curve;

      const lowCut = this.ctx.createBiquadFilter();
      lowCut.type = 'highpass';
      lowCut.frequency.value = 260;
      lowCut.Q.value = 0.8;

      const hornFormant = this.ctx.createBiquadFilter();
      hornFormant.type = 'peaking';
      hornFormant.frequency.value = 1150;
      hornFormant.Q.value = 1.4;
      hornFormant.gain.value = 5.5;

      const warmLp = this.ctx.createBiquadFilter();
      warmLp.type = 'lowpass';
      warmLp.frequency.value = 2650;
      warmLp.Q.value = 1.1;

      const oscA = this.ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 408;

      const oscB = this.ctx.createOscillator();
      oscB.type = 'sawtooth';
      oscB.frequency.value = 514;

      const oscC = this.ctx.createOscillator();
      oscC.type = 'triangle';
      oscC.frequency.value = 204;

      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.35;

      oscA.connect(shaper);
      oscB.connect(shaper);
      oscC.connect(subGain);
      subGain.connect(shaper);

      shaper.connect(lowCut);
      lowCut.connect(hornFormant);
      hornFormant.connect(warmLp);
      warmLp.connect(gain);
      gain.connect(this.ctx.destination);

      oscA.start();
      oscB.start();
      oscC.start();

      this.oscA = oscA;
      this.oscB = oscB;
      this.oscC = oscC;
      this.gain = gain;
    }

    const s = getGameSettings();
    const vol = (s.other.soundVolume / 100) * (s.other.sfxVolume / 100);
    this.gain.gain.setTargetAtTime(0.26 * vol, this.ctx.currentTime, 0.009);
  }

  public dispose(): void {
    try {
      this.oscA?.stop();
      this.oscB?.stop();
      this.oscC?.stop();
      this.oscA?.disconnect();
      this.oscB?.disconnect();
      this.oscC?.disconnect();
      this.gain?.disconnect();
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close();
      }
    } catch {
      // Ignore cleanup errors
    }
    this.oscA = null;
    this.oscB = null;
    this.oscC = null;
    this.gain = null;
    this.ctx = null;
  }
}

export const vehicleHornAudio = new VehicleHornAudio();

class ParktronicAudio {
  private ctx: AudioContext | null = null;
  private lastBeepMs = 0;

  public tick(distanceM: number | null): void {
    if (typeof window === 'undefined' || distanceM === null || distanceM > 4.2) return;
    const s = getGameSettings();
    if (!s.car.parktronic) return;
    const vol = (s.other.soundVolume / 100) * (s.other.sfxVolume / 100);
    if (vol <= 0.01) return;

    const nowMs = performance.now();
    const intervalMs = distanceM < 1.1 ? 120 : distanceM < 2.2 ? 260 : 520;
    if (nowMs - this.lastBeepMs < intervalMs) return;
    this.lastBeepMs = nowMs;

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(distanceM < 1.1 ? 1560 : 1180, now);
      gain.gain.setValueAtTime(0.055 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } catch {
      // Ignore audio unlock issues
    }
  }
}

export const parktronicAudio = new ParktronicAudio();
