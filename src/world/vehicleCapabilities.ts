import type * as THREE from 'three';

export type GearMode = 'P' | 'R' | 'N' | 'D' | 'M';
export type DriveTrainMode = '2H' | '4H' | '4L' | 'AWD';
export type EngineIgnitionState = 'off' | 'cranking' | 'running';

export type EngineSoundProfile =
  | 'bmw_m2_cs_s58_i6'
  | 'v8_amg'
  | 'v10_huracan'
  | 'v6_gtr'
  | 'i4_turbo'
  | 'flat6_gt'
  | 'v8_supercharged';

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

  if (/door_left_open|door_right_open|doorfrontleft|doorfrontright|animate_door_frontleft|animate_door_frontright/.test(allText)) {
    caps.hasOpeningDoors = true;
  }
  if (/hood_open|animate_hood/.test(allText)) {
    caps.hasOpeningHood = true;
  }
  if (/boot_open|trunk|tailgate|animate_trunk/.test(allText)) {
    caps.hasOpeningTrunk = true;
  }
  if (/headlight|chassislight|trunklight|frontbumper_mm_lights|body_mm_lights/.test(allText)) {
    caps.hasLowBeamLights = true;
    caps.hasHighBeamLights = true;
  }
  if (/turn_signal|blinker|indicator_left|indicator_right/.test(allText)) {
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
  private gain: GainNode | null = null;

  public setActive(active: boolean): void {
    if (typeof window === 'undefined') return;
    if (!active) {
      if (this.gain && this.ctx) {
        this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.gain) {
      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 920;
      filter.Q.value = 1.6;

      const oscA = this.ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 415;

      const oscB = this.ctx.createOscillator();
      oscB.type = 'sawtooth';
      oscB.frequency.value = 523;

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);

      oscA.start();
      oscB.start();

      this.oscA = oscA;
      this.oscB = oscB;
      this.gain = gain;
    }

    this.gain.gain.setTargetAtTime(0.16, this.ctx.currentTime, 0.015);
  }

  public dispose(): void {
    try {
      this.oscA?.stop();
      this.oscB?.stop();
      this.oscA?.disconnect();
      this.oscB?.disconnect();
      this.gain?.disconnect();
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close();
      }
    } catch {
      // Ignore cleanup errors
    }
    this.oscA = null;
    this.oscB = null;
    this.gain = null;
    this.ctx = null;
  }
}

export const vehicleHornAudio = new VehicleHornAudio();
