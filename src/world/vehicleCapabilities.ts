import type * as THREE from 'three';

export type GearMode = 'P' | 'R' | 'N' | 'D' | 'M';
export type DriveTrainMode = '2H' | '4H' | '4L' | 'AWD';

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
  // Auto-discovered per uploaded car model when cars are added later
  hasSiren: boolean;
  hasSpoilerWing: boolean;
  hasConvertibleRoof: boolean;
  hasOpeningTrunk: boolean;
  hasFlyingWings: boolean;
}

export const DEFAULT_DRIVE_CAPABILITIES: VehicleCapabilities = {
  hasSteerableFrontWheels: true,
  hasLowBeamLights: true,
  hasHighBeamLights: true,
  hasTurnSignals: true,
  hasHazardLights: true,
  hasHorn: true,
  hasHandbrake: true,
  hasParkingBrake: true,
  hasSportMode: true,
  hasNitrous: true,
  hasDrivetrainSwitch: true,
  hasDoorLocks: true,
  hasManualShifter: true,
  hasCruiseControl: true,
  hasTractionControl: true,
  hasSiren: false,
  hasSpoilerWing: false,
  hasConvertibleRoof: false,
  hasOpeningTrunk: false,
  hasFlyingWings: false,
};

/**
 * Inspects a loaded 3D vehicle scene graph so controls automatically adapt to
 * whatever physical features (headlights, sirens, trunk, wings, roof) exist on the car.
 */
export function inspectModelCapabilities(
  root: THREE.Object3D | null | undefined,
  animationNames: readonly string[] = [],
  base: Partial<VehicleCapabilities> = {},
): VehicleCapabilities {
  const caps: VehicleCapabilities = {
    ...DEFAULT_DRIVE_CAPABILITIES,
    ...base,
  };
  if (!root) return caps;

  const foundNames: string[] = [...animationNames.map((n) => n.toLowerCase())];
  root.traverse((obj) => {
    if (obj.name) foundNames.push(obj.name.toLowerCase());
  });
  const joined = foundNames.join(' ');

  if (/siren|police_light|lightbar|beacon/.test(joined)) {
    caps.hasSiren = true;
  }
  if (/wing_fly|flight_wing|hover_wing|jet_wing|transform/.test(joined)) {
    caps.hasFlyingWings = true;
  }
  if (/trunk|boot|tailgate|rear_hatch/.test(joined)) {
    caps.hasOpeningTrunk = true;
  }
  if (/spoiler|aero_wing|rear_wing/.test(joined)) {
    caps.hasSpoilerWing = true;
  }
  if (/convertible|soft_top|roof_open|sunroof/.test(joined)) {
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
      oscA.frequency.value = 405;

      const oscB = this.ctx.createOscillator();
      oscB.type = 'sawtooth';
      oscB.frequency.value = 510;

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
