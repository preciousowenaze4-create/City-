import type * as THREE from 'three';
import { getGameSettings } from './gameSettings';

export type GearMode = 'P' | 'R' | 'N' | 'D' | 'M';
export type DriveTrainMode = '2H' | '4H' | '4L' | 'AWD';
export type EngineIgnitionState = 'off' | 'cranking' | 'running';

export type EngineSoundProfile =
  | 'no_audio'
  | 'bmw_m2_competition_s55_i6'
  | 'bmw_x6_m_competition_s63_v8'
  | 'bmw_m2_cs_s58_i6'
  | 'honda_k20a_i4'
  | 'polestar_4_ev'
  | 'turbo_i4_sport'
  | 'american_v8_muscle'
  | 'dodge_hellcat_v8'
  | 'exotic_v10_supercar'
  | 'modern_gt_v6'
  | 'librecorsa_f1_2026';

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
  silent?: boolean;
  startOnly?: boolean;
  singleRevLoop?: boolean;
  continuousStartIdle?: string;
  idleLoopStartSec?: number;
  idleLoopEndSec?: number;
  limiter?: string;
  pop?: string;
  pops?: readonly string[];
  revBlip?: string;
  supercharger?: string;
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
  // Special car abilities discovered from .glb parts/bones/animations & real vehicle specs:
  hasSiren: boolean;
  hasSpoilerWing: boolean;
  hasActiveAeroWing: boolean;
  hasConvertibleRoof: boolean;
  hasFlyingWings: boolean;
  hasBounceSuspension: boolean;
  hasValvedExhaust: boolean;
  hasOnePedalEv: boolean;
  hasVtecBoost: boolean;
  hasDriftMode: boolean;
}

export interface VehicleInspectMeta {
  name?: string;
  brand?: string;
  modelUrl?: string;
  isElectric?: boolean;
  drivetrain?: 'RWD' | 'FWD' | 'AWD';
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
  hasActiveAeroWing: false,
  hasConvertibleRoof: false,
  hasFlyingWings: false,
  hasBounceSuspension: false,
  hasValvedExhaust: false,
  hasOnePedalEv: false,
  hasVtecBoost: false,
  hasDriftMode: false,
};

export function inspectModelCapabilities(
  root: THREE.Object3D | null | undefined,
  animationNames: readonly string[] = [],
  base: Partial<VehicleCapabilities> = {},
  vehicleMeta?: VehicleInspectMeta,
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
  const metaText = [vehicleMeta?.brand ?? '', vehicleMeta?.name ?? '', vehicleMeta?.modelUrl ?? '']
    .join(' ')
    .toLowerCase();
  const isEv =
    Boolean(vehicleMeta?.isElectric) ||
    /polestar|tesla|taycan|rimac|lucid|rivian|ev6|ioniq|etron|e-tron|\bmodel\s+[s3xy]\b|cybertruck|\bev\b/.test(
      metaText,
    );

  // Doors (covers BMW Animate_Door_*, DOOR_L/R, Honda Door_*, Polestar Dummy_Front_Left*, custom door_fl/fr/rl/rr & door_open anims)
  if (
    /door_left_open|door_right_open|door_frontleft|door_frontright|doorfrontleft|doorfrontright|animate_door_frontleft|animate_door_frontright|door_open|doors_open|dummy_front_left|dummy_front_right|dummy_rear_left|dummy_rear_right|door_fl|door_fr|fl_door|fr_door|left_door|right_door|driver_door|passenger_door|\bdoor_l\b|\bdoor_r\b/.test(
      allText,
    )
  ) {
    caps.hasOpeningDoors = true;
  }

  // Hood / bonnet / frunk
  if (/hood_open|animate_hood|bonnet|frunk_open|\bhood\b/.test(allText) && !isEv) {
    caps.hasOpeningHood = true;
  }
  if (/hood_open|animate_hood|frunk_open|frunk/.test(allText) && isEv) {
    caps.hasOpeningHood = true;
  }

  // Trunk / boot / tailgate
  if (/boot_open|trunk_open|trunk|tailgate|animate_trunk|bootdoor|hatch/.test(allText)) {
    caps.hasOpeningTrunk = true;
  }

  // Headlights, DRLs, side lights & turn pointers
  if (
    /headlight|light_head|chassislight|trunklight|frontbumper_mm_lights|body_mm_lights|doorlights|rearlightglow|headlightglow|whiteglowfx|lighta|drl|daytime/.test(
      allText,
    )
  ) {
    caps.hasLowBeamLights = true;
    caps.hasHighBeamLights = true;
  }
  if (
    /turn_signal|blinker|indicator_left|indicator_right|indicator_hazard|light_turn|signallight|amber|lighta|whiteglowfx|rearlightglow|light_head/.test(
      allText,
    )
  ) {
    caps.hasTurnSignals = true;
    caps.hasHazardLights = true;
  }

  // Police / emergency siren & lightbar (exclude cosmetic aftermarket roof lightbar body-kit swaps)
  const emergencyText = allText.replace(/(?:upgrade_|preview_)?roof_lightbar/gi, ' ');
  if (
    /siren|police_light|police_lightbar|emergency_light|beacon|emergency/.test(emergencyText) ||
    /police|sheriff|interceptor|ambulance|swat|patrol/.test(metaText)
  ) {
    caps.hasSiren = true;
  }

  // Flying / hover / eVTOL capabilities (read from GLB or real vehicle name)
  if (
    /wing_fly|flight_wing|hover_wing|jet_wing|rotor_blade|propeller|thruster_fly|evtol/.test(allText) ||
    /flying|evtol|hovercar|hover_car|aerocar|aircar|drone_car|jetcar|delorean.*fly|spinner/.test(metaText)
  ) {
    caps.hasFlyingWings = true;
  }

  // Active deployable rear aero wing / spoiler
  if (
    /active_spoiler|aero_wing|rear_wing_anim|spoiler_open|wing_open/.test(allText) ||
    /porsche.*(gt3|gt2|turbo|panamera|taycan)|mclaren|bugatti|pagani|koenigsegg|amg\s*gt\s*black|aventador|huracan|revuelto|sf90|laferrari|ferrari.*(pista|xx)|zenvo|valkyrie|jesko|r8/.test(
      metaText,
    )
  ) {
    caps.hasSpoilerWing = true;
    caps.hasActiveAeroWing = true;
  }

  // Convertible / roadster / spyder roof
  if (
    /convertible|soft_top|roof_open|hardtop_open|targa_roof/.test(allText) ||
    /convertible|cabrio|spyder|spider|roadster|drophead|volante|speedster|targa/.test(metaText)
  ) {
    caps.hasConvertibleRoof = true;
  }

  // Bouncing hydraulic / E-Active Body Control suspension (e.g. Mercedes GLE/GLS/Maybach/G-Class, lowriders)
  if (
    /hydraulic|lowrider|bounce_susp|e_active|eactive|airmatic|air_ride/.test(allText) ||
    /\b(gle|gls|maybach|g63|g550|g500|g-class|g\s*wagon|lowrider|impala|cadillac.*64|lincoln.*town|hydraulics|bounce)\b/.test(
      metaText,
    )
  ) {
    caps.hasBounceSuspension = true;
  }

  // Powertrain / model-authentic driving toggles (never hardcoded across unrelated cars)
  if (isEv) {
    caps.hasOnePedalEv = true;
    caps.hasValvedExhaust = false;
    caps.hasVtecBoost = false;
    caps.hasDriftMode =
      vehicleMeta?.drivetrain === 'AWD' ||
      /polestar|taycan|model\s*[s3xy]|plaid|ev6|ioniq|etron|rimac/.test(metaText);
  } else {
    caps.hasOnePedalEv = false;
    caps.hasValvedExhaust =
      /bmw\s*m|m2|m3|m4|m5|m8|amg|porsche|ferrari|lamborghini|mclaren|audi\s*rs|rs6|rs7|rs3|mustang|camaro|corvette|gtr|gt-r|supra|aston/.test(
        metaText,
      );
    caps.hasVtecBoost = /honda|acura|civic|type\s*r|s2000|nsx|integra|vtec/.test(metaText);
    caps.hasDriftMode =
      /bmw\s*m|m2|m3|m4|m5|m8|amg|mustang|camaro|corvette|supra|silvia|skyline|350z|370z|rx-7|rx7|gr86|brz|drift/.test(
        metaText,
      );
  }

  // Polestar 4 has no front ICE engine hood hinge, keep trunk only when GLB says so
  if (/polestar_4|polestar\s*4/.test(metaText)) {
    caps.hasOpeningHood = false;
    caps.hasOpeningTrunk = true;
    caps.hasOpeningDoors = true;
    caps.hasValvedExhaust = false;
    caps.hasOnePedalEv = true;
    caps.hasDriftMode = true;
  }

  // LibreCorsa LC26 Formula prototype has single-seater monocoque (no doors/hood/trunk), active aero and central tailpipe
  if (/librecorsa|lc26|f12026/i.test(metaText) || /f12026|librecorsa/.test(allText)) {
    caps.hasOpeningDoors = false;
    caps.hasOpeningHood = false;
    caps.hasOpeningTrunk = false;
    caps.hasTurnSignals = false;
    caps.hasHazardLights = false;
    caps.hasSpoilerWing = true;
    caps.hasActiveAeroWing = true;
    caps.hasValvedExhaust = false;
    caps.hasDriftMode = true;
    caps.exhaustTipCount = 1;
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
