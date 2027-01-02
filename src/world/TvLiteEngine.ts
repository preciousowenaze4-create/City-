import type { CityId } from '../all_world/mountAllWorld';
import { carAudioEngine } from './carAudioEngine';
import { getGameSettings, type GameSettings } from './gameSettings';
import {
  getEffectiveVehicleSpecs,
  getSelectedVehicleSpec,
  type GarageVehicleSpec,
} from './garageVehicles';
import type { OpenGeoWorldCityEntry } from './openGeoWorldTiles';
import type { TouchControlInput } from './openWorldActors';
import type { OpenWorldMapData } from './openWorldState';
import type {
  CameraPose,
  OpenWorldListeners,
  TimeMode,
  WorldStats,
} from './OpenWorldEngine';
import { TV_MAX_FRAMEBUFFER_HEIGHT, TV_MAX_FRAMEBUFFER_WIDTH } from './tvGraphicsProfile';
import { DEFAULT_DRIVE_CAPABILITIES, type EngineIgnitionState } from './vehicleCapabilities';
import { CUSTOM_DISTRICTS, type WorldZoneId } from './worldLayout';

interface CityTheme {
  id: CityId;
  label: string;
  skyTop: string;
  skyBottom: string;
  sunColor: string;
  groundColor: string;
  roadColor: string;
  shoulderColor: string;
  buildingColors: readonly string[];
  palmTrees: boolean;
  nightSky: boolean;
}

const CITY_THEMES: Record<string, CityTheme> = {
  nyc: {
    id: 'nyc',
    label: 'Midtown NYC',
    skyTop: '#2663a8',
    skyBottom: '#b8d7f0',
    sunColor: '#fff3c4',
    groundColor: '#2d343d',
    roadColor: '#262b33',
    shoulderColor: '#7a828c',
    buildingColors: ['#364152', '#475569', '#2b3544', '#526074'],
    palmTrees: false,
    nightSky: false,
  },
  miami: {
    id: 'miami',
    label: 'Miami Beach',
    skyTop: '#0d74b8',
    skyBottom: '#9fe4f7',
    sunColor: '#ffe799',
    groundColor: '#d9c598',
    roadColor: '#31363f',
    shoulderColor: '#cbd5e1',
    buildingColors: ['#f8fafc', '#e2e8f0', '#bae6fd', '#fed7aa'],
    palmTrees: true,
    nightSky: false,
  },
  'ocean-drive': {
    id: 'ocean-drive',
    label: 'Ocean Drive',
    skyTop: '#16133a',
    skyBottom: '#b0487a',
    sunColor: '#ff9a62',
    groundColor: '#242938',
    roadColor: '#1f2430',
    shoulderColor: '#94a3b8',
    buildingColors: ['#332c54', '#43386b', '#273554', '#5e3c6b'],
    palmTrees: true,
    nightSky: true,
  },
  metropolis: {
    id: 'metropolis',
    label: 'Metropolis',
    skyTop: '#1d4f91',
    skyBottom: '#c7dff7',
    sunColor: '#ffffff',
    groundColor: '#353c45',
    roadColor: '#232830',
    shoulderColor: '#8b95a5',
    buildingColors: ['#3b495e', '#4f5d75', '#2d3748', '#64748b'],
    palmTrees: false,
    nightSky: false,
  },
  'rise-circuit': {
    id: 'rise-circuit',
    label: 'RISE Circuit',
    skyTop: '#1e5aa8',
    skyBottom: '#d6e6f5',
    sunColor: '#fff6d1',
    groundColor: '#2e5d34',
    roadColor: '#292c33',
    shoulderColor: '#dc2626',
    buildingColors: ['#334155', '#475569', '#1e293b', '#64748b'],
    palmTrees: false,
    nightSky: false,
  },
  garage: {
    id: 'garage',
    label: 'Garage',
    skyTop: '#141923',
    skyBottom: '#232b3b',
    sunColor: '#fde68a',
    groundColor: '#1e2430',
    roadColor: '#2b3240',
    shoulderColor: '#475569',
    buildingColors: ['#1e293b', '#334155'],
    palmTrees: false,
    nightSky: true,
  },
};

interface SkylineBar {
  offset: number;
  width: number;
  height: number;
  colorIdx: number;
  litWindows: boolean;
}

function buildSkyline(): SkylineBar[] {
  const bars: SkylineBar[] = [];
  for (let i = 0; i < 42; i++) {
    bars.push({
      offset: i / 42,
      width: 0.025 + ((i * 17) % 10) * 0.004,
      height: 0.09 + ((i * 31) % 17) * 0.011,
      colorIdx: i,
      litWindows: i % 2 === 0,
    });
  }
  return bars;
}

export class TvLiteEngine {
  private container: HTMLElement;
  private listeners: OpenWorldListeners;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private disposed = false;
  private frameId = 0;
  private lastTickMs = 0;

  private activeSpec: GarageVehicleSpec = getSelectedVehicleSpec();
  private activeCityId: CityId = 'nyc';
  private activeAreaLabel = 'Midtown NYC';
  private inGarage = false;
  private overlayVisible = false;
  private menuPaused = false;
  private timeMode: TimeMode = 'day';
  private settings: GameSettings = getGameSettings();

  private touchControl: TouchControlInput = {
    moveX: 0,
    moveY: 0,
    steer: 0,
    throttle: 0,
    brake: false,
    brakePressure: 0,
    handbrake: false,
    boost: false,
    gear: 'D',
    manualGear: 1,
    cruiseControl: false,
    lowBeam: false,
    highBeam: false,
    leftSignal: false,
    rightSignal: false,
    hazard: false,
    sportMode: false,
    driftAssist: false,
    driveTrain: '2H',
    doorsOpen: false,
    hoodOpen: false,
    bootOpen: false,
    driveCameraIdx: 0,
    sprint: false,
    jump: false,
  };
  private keys: Record<string, boolean> = {};

  private engineState: EngineIgnitionState = 'running';
  private x = 0;
  private z = 0;
  private yaw = 0;
  private speedMs = 0;
  private rpm = 820;
  private wheelRoll = 0;
  private roadScroll = 0;
  private roadCurve = 0;
  private roadLaneOffset = 0;
  private fuelLevel = 84;
  private blinkPhase = 0;
  private lastStatsEmitMs = 0;
  private skyline: SkylineBar[] = buildSkyline();

  constructor(container: HTMLElement, listeners: OpenWorldListeners) {
    this.container = container;
    this.listeners = listeners;

    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    this.canvas = document.createElement('canvas');
    this.canvas.width = TV_MAX_FRAMEBUFFER_WIDTH;
    this.canvas.height = TV_MAX_FRAMEBUFFER_HEIGHT;
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.display = 'block';
    this.canvas.style.imageRendering = 'auto';
    container.appendChild(this.canvas);

    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.bindEvents();
    this.syncAudioProfile();
    this.emitStats(true);
    this.startLoop();
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keys[e.code] = true;
    if (e.code === 'KeyE') {
      this.toggleVehicleIgnition();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
  };

  private syncAudioProfile(): void {
    const eff = getEffectiveVehicleSpecs(this.activeSpec);
    carAudioEngine.setProfile(eff.swapSoundProfile, eff.swapAudioClips, {
      idleRpm: this.activeSpec.physics.idleRpm,
      redlineRpm: eff.maxRpm || this.activeSpec.physics.redlineRpm,
    });
  }

  private startLoop(): void {
    if (this.frameId || this.disposed) return;
    this.lastTickMs = performance.now();
    const tick = (now: number) => {
      if (this.disposed) return;
      const dt = Math.min(0.06, Math.max(0.008, (now - this.lastTickMs) / 1000));
      this.lastTickMs = now;
      if (!this.menuPaused) {
        this.stepSimulation(dt);
        this.renderFrame();
      }
      if (now - this.lastStatsEmitMs > 120) {
        this.lastStatsEmitMs = now;
        this.emitStats(false);
      }
      this.frameId = window.requestAnimationFrame(tick);
    };
    this.frameId = window.requestAnimationFrame(tick);
  }

  private stepSimulation(dt: number): void {
    this.blinkPhase += dt;
    const keySteer =
      (this.keys['KeyA'] || this.keys['ArrowLeft'] ? -1 : 0) +
      (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0);
    const keyThrottle = this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0;
    const keyBrake =
      this.keys['KeyS'] || this.keys['ArrowDown'] || this.keys['Space'] ? 1 : 0;
    const keyBoost = this.keys['ShiftLeft'] || this.keys['ShiftRight'];

    const rawThrottle = this.touchControl.throttle ?? 0;
    const rawSteer = this.touchControl.steer ?? 0;
    const throttle = Math.max(rawThrottle, keyThrottle);
    const steer = Math.abs(rawSteer) > 0.04 ? rawSteer : keySteer;
    const brakeAmt = this.touchControl.brake
      ? Math.max(0.6, this.touchControl.brakePressure ?? 0.85)
      : keyBrake;
    const handbrake = Boolean(this.touchControl.handbrake || this.keys['Space']);
    const boost = Boolean((this.touchControl.boost || keyBoost) && throttle > 0.15);

    if (throttle > 0.12 && this.engineState === 'off') {
      this.engineState = 'running';
    }

    const gear = this.touchControl.gear;
    const canDrive = this.engineState === 'running' && !this.inGarage && gear !== 'P' && gear !== 'N';
    const eff = getEffectiveVehicleSpecs(this.activeSpec);
    const maxSpeedMs = (eff.topSpeedKmh || this.activeSpec.physics?.topSpeedKmh || 265) / 3.6;
    const accelForce =
      ((this.activeSpec.horsepower ?? 380) / 320) * (this.touchControl.sportMode ? 1.25 : 1) * (boost ? 1.45 : 1);

    if (canDrive) {
      if (gear === 'R') {
        if (throttle > 0.05) {
          this.speedMs = Math.max(-16, this.speedMs - throttle * 11 * dt);
        } else if (brakeAmt > 0.05) {
          this.speedMs += Math.sign(-this.speedMs) * Math.min(Math.abs(this.speedMs), brakeAmt * 22 * dt);
        }
      } else {
        if (throttle > 0.05) {
          this.speedMs = Math.min(maxSpeedMs * (boost ? 1.12 : 1), this.speedMs + throttle * 18 * accelForce * dt);
        }
        if (brakeAmt > 0.05 || handbrake) {
          const decel = (handbrake ? 32 : 26 * brakeAmt) * dt;
          if (Math.abs(this.speedMs) <= decel) {
            this.speedMs = 0;
          } else {
            this.speedMs -= Math.sign(this.speedMs) * decel;
          }
        }
      }
    }

    // Rolling drag
    if (throttle <= 0.05 || !canDrive) {
      const drag = (1.6 + Math.abs(this.speedMs) * 0.06) * dt;
      if (Math.abs(this.speedMs) <= drag) {
        this.speedMs = 0;
      } else {
        this.speedMs -= Math.sign(this.speedMs) * drag;
      }
    }

    const absSpeed = Math.abs(this.speedMs);
    const turnAuthority = Math.min(1, absSpeed / 6) * (handbrake ? 1.35 : 1);
    const steerDelta = steer * 1.45 * turnAuthority * dt * (this.speedMs < 0 ? -1 : 1);
    this.yaw += steerDelta;
    this.roadCurve = this.roadCurve * (1 - 5 * dt) + steer * Math.min(1, absSpeed / 14) * 5 * dt;
    this.roadLaneOffset = Math.max(-0.85, Math.min(0.85, this.roadLaneOffset + steer * Math.min(1, absSpeed / 8) * 0.75 * dt));

    this.x += Math.sin(this.yaw) * this.speedMs * dt;
    this.z += Math.cos(this.yaw) * this.speedMs * dt;
    this.roadScroll += this.speedMs * dt;
    this.wheelRoll += this.speedMs * dt * 2.8;

    const redline = this.activeSpec.physics?.redlineRpm ?? 7400;
    const idleRpm = this.activeSpec.physics?.idleRpm ?? 780;
    if (this.engineState === 'off') {
      this.rpm = Math.max(0, this.rpm - 4500 * dt);
    } else if (gear === 'P' || gear === 'N') {
      const revTarget = idleRpm + throttle * (redline - idleRpm) * 0.92;
      this.rpm += (revTarget - this.rpm) * Math.min(1, 9 * dt);
    } else {
      const speedRatio = Math.min(1, absSpeed / Math.max(25, maxSpeedMs));
      const simGear = Math.max(1, Math.min(6, Math.floor(speedRatio * 5.8) + 1));
      const gearFrac = (speedRatio * 5.8) % 1;
      const targetRpm = Math.max(
        idleRpm + throttle * 1100,
        idleRpm + (0.28 + gearFrac * 0.68) * (redline - idleRpm) + (boost ? 650 : 0),
      );
      this.rpm += (Math.min(redline, targetRpm) - this.rpm) * Math.min(1, 8.5 * dt);
      void simGear;
    }

    if (this.engineState === 'running' && absSpeed > 2) {
      this.fuelLevel = Math.max(5, this.fuelLevel - dt * 0.04);
    }

    carAudioEngine.update({
      ignition: this.engineState,
      rpm: this.rpm,
      throttle,
      speedKmh: absSpeed * 3.6,
      slip: handbrake && absSpeed > 6 ? 0.6 : 0,
      garageSoftMode: this.inGarage,
      inGear: gear !== 'P' && gear !== 'N',
      gearNumber: Math.max(1, Math.min(6, Math.floor((absSpeed / Math.max(25, maxSpeedMs)) * 5.8) + 1)),
      sportMode: Boolean(this.touchControl.sportMode),
      atLimiter: this.rpm >= redline * 0.95,
      surface: 'road',
      brake: brakeAmt > 0.1,
      outsideView: true,
      dt,
    });
  }

  private renderFrame(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const theme = CITY_THEMES[this.inGarage ? 'garage' : this.activeCityId] ?? CITY_THEMES.nyc;
    const isNight =
      this.timeMode === 'night' || (this.timeMode !== 'day' && theme.nightSky);
    const horizonY = Math.round(h * 0.44);

    // 1. Sky
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    skyGrad.addColorStop(0, isNight ? '#0a0f1f' : theme.skyTop);
    skyGrad.addColorStop(1, isNight ? '#243054' : theme.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, horizonY);

    if (isNight) {
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      for (let i = 0; i < 28; i++) {
        const sx = ((i * 193 + Math.round(this.yaw * 40)) % w + w) % w;
        const sy = (i * 71) % Math.max(20, horizonY - 24);
        ctx.fillRect(sx, sy, i % 4 === 0 ? 2 : 1.5, i % 4 === 0 ? 2 : 1.5);
      }
    } else {
      // Sun disc
      const sunX = w * 0.72 - ((this.yaw * 90) % 140);
      const sunY = horizonY * 0.36;
      ctx.fillStyle = theme.sunColor;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 22, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Parallax City Skyline
    const yawShift = ((this.yaw / (Math.PI * 2)) % 1 + 1) % 1;
    for (let i = 0; i < this.skyline.length; i++) {
      const b = this.skyline[i];
      const bx = (((b.offset - yawShift + 1) % 1) * 1.15 - 0.08) * w;
      const bw = b.width * w;
      const bh = b.height * h;
      const by = horizonY - bh;
      const bCol = theme.buildingColors[b.colorIdx % theme.buildingColors.length];
      ctx.fillStyle = isNight ? '#172033' : bCol;
      ctx.fillRect(bx, by, bw + 1, bh);

      if (isNight && b.litWindows) {
        ctx.fillStyle = 'rgba(253, 224, 130, 0.52)';
        for (let wy = by + 6; wy < horizonY - 6; wy += 9) {
          for (let wx = bx + 4; wx < bx + bw - 5; wx += 7) {
            if (((wx + wy) | 0) % 3 !== 0) {
              ctx.fillRect(wx, wy, 3, 4);
            }
          }
        }
      }
    }

    // 3. Ground Plane
    ctx.fillStyle = isNight ? '#141a24' : theme.groundColor;
    ctx.fillRect(0, horizonY, w, h - horizonY);

    // 4. Pseudo-3D Perspective Road
    const slices = 38;
    const roadBotHalfW = w * 0.44;
    const roadTopHalfW = w * 0.055;
    const laneShift = -this.roadLaneOffset * (w * 0.2);

    for (let i = 0; i < slices; i++) {
      const t0 = i / slices;
      const t1 = (i + 1) / slices;
      const p0 = t0 * t0;
      const p1 = t1 * t1;
      const y0 = horizonY + p0 * (h - horizonY);
      const y1 = horizonY + p1 * (h - horizonY);
      const hw0 = roadTopHalfW + p0 * (roadBotHalfW - roadTopHalfW);
      const hw1 = roadTopHalfW + p1 * (roadBotHalfW - roadTopHalfW);
      const cx0 = w * 0.5 + this.roadCurve * (1 - t0) * (1 - t0) * 95 + laneShift * p0;
      const cx1 = w * 0.5 + this.roadCurve * (1 - t1) * (1 - t1) * 95 + laneShift * p1;

      const worldDist = 4 / Math.max(0.06, t0 + 0.05);
      const stripeOn = Math.floor((worldDist + this.roadScroll * 0.6) * 0.55) % 2 === 0;

      // Shoulders / curbs
      const curbExtra0 = hw0 * 0.1;
      const curbExtra1 = hw1 * 0.1;
      ctx.fillStyle =
        this.activeCityId === 'rise-circuit'
          ? stripeOn
            ? '#dc2626'
            : '#f8fafc'
          : stripeOn
            ? theme.shoulderColor
            : '#525b68';
      ctx.beginPath();
      ctx.moveTo(cx0 - hw0 - curbExtra0, y0);
      ctx.lineTo(cx0 + hw0 + curbExtra0, y0);
      ctx.lineTo(cx1 + hw1 + curbExtra1, y1 + 1);
      ctx.lineTo(cx1 - hw1 - curbExtra1, y1 + 1);
      ctx.closePath();
      ctx.fill();

      // Asphalt surface
      ctx.fillStyle = stripeOn ? theme.roadColor : '#20242c';
      ctx.beginPath();
      ctx.moveTo(cx0 - hw0, y0);
      ctx.lineTo(cx0 + hw0, y0);
      ctx.lineTo(cx1 + hw1, y1 + 1);
      ctx.lineTo(cx1 - hw1, y1 + 1);
      ctx.closePath();
      ctx.fill();

      // Dashed center & lane lines
      if (stripeOn) {
        ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
        const lw0 = Math.max(1, hw0 * 0.025);
        const lw1 = Math.max(1.5, hw1 * 0.025);
        ctx.beginPath();
        ctx.moveTo(cx0 - lw0, y0);
        ctx.lineTo(cx0 + lw0, y0);
        ctx.lineTo(cx1 + lw1, y1 + 1);
        ctx.lineTo(cx1 - lw1, y1 + 1);
        ctx.closePath();
        ctx.fill();
      }

      // Roadside streetlamps / trees every few slices
      if (i > 4 && i % 7 === 0) {
        const sideScale = p1;
        const postH = 18 + sideScale * 68;
        const leftX = cx1 - hw1 - curbExtra1 - 10 - sideScale * 28;
        const rightX = cx1 + hw1 + curbExtra1 + 10 + sideScale * 28;
        for (const px of [leftX, rightX]) {
          if (theme.palmTrees) {
            ctx.fillStyle = '#5b4032';
            ctx.fillRect(px - 2 * sideScale, y1 - postH, 4 * sideScale + 1, postH);
            ctx.fillStyle = isNight ? '#14532d' : '#16a34a';
            ctx.beginPath();
            ctx.arc(px, y1 - postH, 10 * sideScale + 3, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = '#64748b';
            ctx.fillRect(px - 1.5, y1 - postH, 3, postH);
            ctx.fillStyle = isNight ? '#fef08a' : '#e2e8f0';
            ctx.beginPath();
            ctx.arc(px, y1 - postH, 3 + sideScale * 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // 5. Headlight cones at night
    if (this.touchControl.lowBeam || this.touchControl.highBeam || isNight) {
      const beamAlpha = this.touchControl.highBeam ? 0.22 : 0.13;
      const grad = ctx.createLinearGradient(0, h * 0.78, 0, horizonY + 12);
      grad.addColorStop(0, `rgba(254, 249, 195, ${beamAlpha})`);
      grad.addColorStop(1, 'rgba(254, 249, 195, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(w * 0.42, h * 0.8);
      ctx.lineTo(w * 0.58, h * 0.8);
      ctx.lineTo(w * 0.68, horizonY + 12);
      ctx.lineTo(w * 0.32, horizonY + 12);
      ctx.closePath();
      ctx.fill();
    }

    // 6. Player Vehicle (rear-3D chase view)
    const carX = w * 0.5;
    const carY = h * 0.82;
    const bodyRoll = (this.touchControl.steer ?? 0) * 0.05;
    const paintHex = getEffectiveVehicleSpecs(this.activeSpec).upgrade.exteriorPaintHex;
    const carPaint =
      paintHex && /^#[0-9a-fA-F]{6}$/.test(paintHex) ? paintHex : '#38bdf8';
    const isBraking = Boolean(
      this.touchControl.brake || this.touchControl.handbrake || this.keys['Space'],
    );
    const blinkOn = Math.floor(this.blinkPhase * 2.5) % 2 === 0;
    const leftSignal = blinkOn && (this.touchControl.leftSignal || this.touchControl.hazard);
    const rightSignal = blinkOn && (this.touchControl.rightSignal || this.touchControl.hazard);

    ctx.save();
    ctx.translate(carX, carY);
    ctx.rotate(bodyRoll);

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.beginPath();
    ctx.ellipse(0, 30, 88, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rear tires
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-74, 4, 22, 28);
    ctx.fillRect(52, 4, 22, 28);

    // Lower bumper & diffuser
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-68, 4, 136, 20);

    // Main painted rear body
    ctx.fillStyle = carPaint;
    ctx.beginPath();
    ctx.moveTo(-70, 6);
    ctx.lineTo(-64, -18);
    ctx.lineTo(-42, -40);
    ctx.lineTo(42, -40);
    ctx.lineTo(64, -18);
    ctx.lineTo(70, 6);
    ctx.closePath();
    ctx.fill();

    // Rear windshield
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(-48, -18);
    ctx.lineTo(-36, -35);
    ctx.lineTo(36, -35);
    ctx.lineTo(48, -18);
    ctx.closePath();
    ctx.fill();

    // Tail & brake lights
    ctx.fillStyle = isBraking ? '#ff2a2a' : '#b91c1c';
    ctx.fillRect(-62, -10, 26, 9);
    ctx.fillRect(36, -10, 26, 9);

    // Turn signals
    if (leftSignal) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-65, -10, 9, 9);
    }
    if (rightSignal) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(56, -10, 9, 9);
    }

    // Exhaust tips & boost/limiter flames
    ctx.fillStyle = '#64748b';
    ctx.fillRect(-42, 17, 12, 6);
    ctx.fillRect(30, 17, 12, 6);
    const showFlame =
      this.touchControl.boost ||
      (this.engineState === 'running' && this.rpm > (this.activeSpec.physics?.redlineRpm ?? 7400) * 0.88);
    if (showFlame) {
      ctx.fillStyle = this.touchControl.boost ? '#38bdf8' : '#fb923c';
      ctx.beginPath();
      ctx.ellipse(-36, 24, 5, 11, 0, 0, Math.PI * 2);
      ctx.ellipse(36, 24, 5, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // License plate
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-16, -2, 32, 10);

    ctx.restore();
  }

  public setOverlayVisible(visible: boolean): void {
    this.overlayVisible = visible;
  }

  public setMenuPaused(paused: boolean): void {
    this.menuPaused = paused;
  }

  public unlockAudioOnGesture(): void {
    void carAudioEngine.unlock();
  }

  public renderImmediateFrame(): void {
    this.renderFrame();
  }

  public ensureWorkshopHidden(): void {}

  public flyToZone(zoneId: WorldZoneId): void {
    const spec = CUSTOM_DISTRICTS.find((d) => d.id === zoneId);
    if (spec) {
      this.x = spec.centerX;
      this.z = spec.centerZ;
      this.activeAreaLabel = spec.label;
      this.emitStats(true);
    }
  }

  public flyToCoordinates(x: number, z: number): void {
    this.x = x;
    this.z = z;
    this.emitStats(true);
  }

  public async travelToOpenGeoWorldCity(city: OpenGeoWorldCityEntry): Promise<{
    x: number;
    z: number;
    cityName: string;
  } | null> {
    this.activeAreaLabel = city.name;
    this.inGarage = false;
    this.emitStats(true);
    return { x: this.x, z: this.z, cityName: city.name };
  }

  public async prepareWorldSpawn(
    dest?:
      | { kind: 'zone'; zoneId: WorldZoneId; cityId?: CityId; areaLabel?: string }
      | { kind: 'coords'; x: number; z: number; yaw?: number; cityId?: CityId; areaLabel?: string },
    onProgress?: (fraction: number, label?: string) => void,
  ): Promise<void> {
    const cityId: CityId = dest?.cityId ?? 'nyc';
    this.activeCityId = cityId;
    this.inGarage = cityId === 'garage';
    const theme = CITY_THEMES[cityId];
    this.activeAreaLabel = dest?.areaLabel?.trim() || theme?.label || 'Midtown NYC';
    if (dest?.kind === 'coords') {
      this.x = dest.x;
      this.z = dest.z;
      if (typeof dest.yaw === 'number') this.yaw = dest.yaw;
    }
    this.speedMs = 0;
    this.engineState = 'running';
    onProgress?.(0.5, `Loading ${this.activeAreaLabel}...`);
    this.renderFrame();
    onProgress?.(1, `${this.activeAreaLabel} ready`);
    this.emitStats(true);
  }

  public async returnToGarage(): Promise<void> {
    this.inGarage = true;
    this.speedMs = 0;
    this.activeCityId = 'garage';
    this.activeAreaLabel = 'Garage';
    this.renderFrame();
    this.emitStats(true);
  }

  public setOnlineRoomActive(_active: boolean, _showCustomBody?: boolean): void {}

  public teleportPlayer(x: number, z: number, yaw?: number): void {
    this.x = x;
    this.z = z;
    if (typeof yaw === 'number') this.yaw = yaw;
    this.renderFrame();
  }

  public async setActiveGarageVehicle(spec: GarageVehicleSpec): Promise<void> {
    this.activeSpec = spec;
    this.syncAudioProfile();
    this.emitStats(true);
  }

  public async previewShowroomCar(_modelUrl: string, _id?: string): Promise<void> {
    this.renderFrame();
  }

  public snapShowroomToShowcase(): void {
    this.renderFrame();
  }

  public cycleGarageCornerView(): void {}
  public resetGarageShowcase(): void {}
  public toggleVoices(): void {}

  public setTouchControl(next: Partial<TouchControlInput>): void {
    this.touchControl = { ...this.touchControl, ...next };
  }

  public toggleVehicleIgnition(): void {
    this.engineState = this.engineState === 'off' ? 'running' : 'off';
    this.emitStats(true);
  }

  public repairPlayerVehicle(): void {}
  public unflipVehicle(): void {}
  public toggleFreeCam(): void {}
  public handleLoadingTap(): void {}
  public resumeFromContextLoss(): boolean {
    return true;
  }
  public triggerCarWash(): boolean {
    return false;
  }
  public enterOrExitVehicle(): void {}
  public setOnFootMove(_x: number, _y: number, _run: boolean): void {}
  public orbitOnFootCamera(_dx: number, _dy: number): void {}
  public toggleHood(): void {}
  public toggleBoot(): void {}
  public setTimeMode(mode: TimeMode): void {
    this.timeMode = mode;
    this.renderFrame();
    this.emitStats(true);
  }

  public getActiveCityId(): CityId | null {
    return this.activeCityId;
  }

  public isBoostHeld(): boolean {
    return Boolean(this.touchControl.boost);
  }

  public getDriveCameraIdx(): number {
    return this.touchControl.driveCameraIdx ?? 0;
  }

  public getDriveTelemetry() {
    const absSpeed = Math.abs(this.speedMs);
    const gear = this.touchControl.gear;
    const gearLabel =
      gear === 'P' || gear === 'R' || gear === 'N'
        ? gear
        : gear === 'M'
          ? String(this.touchControl.manualGear || 1)
          : String(Math.max(1, Math.min(6, Math.floor((absSpeed / 70) * 5.8) + 1)));
    return {
      speedKmh: absSpeed * 3.6,
      rpm: this.rpm,
      redlineRpm: this.activeSpec.physics?.redlineRpm ?? 7400,
      gearLabel,
      wheelSteerRad: this.touchControl.steer * 0.48,
      vehicleHealth: 100,
      engineState: this.engineState,
      fuelLevel: this.fuelLevel,
      isRefueling: false,
      onFoot: false,
      nearDriverDoor: false,
      playerMode: 'driving',
      doorsOpen: Boolean(this.touchControl.doorsOpen),
      hoodOpen: Boolean(this.touchControl.hoodOpen),
      bootOpen: Boolean(this.touchControl.bootOpen),
    };
  }

  public getOpenWorldMapData(): OpenWorldMapData | null {
    return null;
  }

  public getCameraPose(out: CameraPose): CameraPose {
    out.x = this.x;
    out.z = this.z;
    out.camX = this.x - Math.sin(this.yaw) * 6;
    out.camZ = this.z - Math.cos(this.yaw) * 6;
    out.yaw = this.yaw;
    out.carYaw = this.yaw;
    return out;
  }

  private emitStats(_force: boolean): void {
    const tel = this.getDriveTelemetry();
    const stats: WorldStats = {
      loaded: true,
      loadProgress: 100,
      connectionPaused: false,
      districtsLoaded: 1,
      districtsTotal: CUSTOM_DISTRICTS.length,
      peopleCount: 0,
      timeOfDay: this.timeMode === 'night' ? 22 : 12.5,
      timeMode: this.timeMode,
      weather: 'clear',
      voicesEnabled: false,
      voicesDesired: false,
      caption: null,
      currentArea: this.activeAreaLabel,
      activeZone: this.activeCityId === 'metropolis' ? 'metropolis' : 'cpm_garage',
      inVehicle: true,
      nearVehicle: true,
      playerMode: 'driving',
      nearDriverDoor: false,
      nearPassengerDoor: false,
      nearHood: false,
      nearTrunk: false,
      hoodOpen: tel.hoodOpen,
      bootOpen: tel.bootOpen,
      vehicleLabel: `${this.activeSpec.brand} ${this.activeSpec.name}`.trim(),
      vehicleHealth: 100,
      engineState: this.engineState,
      capabilities: {
        ...DEFAULT_DRIVE_CAPABILITIES,
        ...this.activeSpec.capabilities,
      },
      speedKmh: tel.speedKmh,
      rpm: tel.rpm,
      gearLabel: tel.gearLabel,
      driveTrain: this.touchControl.driveTrain ?? '2H',
      wheelSteerRad: tel.wheelSteerRad,
      freeCam: false,
      mapRevision: 1,
      carUpgradePhase: 'idle',
      fuelLevel: this.fuelLevel,
      isRefueling: false,
      nearGasBay: false,
      nearGasStationName: 'I-95 Fuel Plaza',
      nearestGasStationDistM: 1000,
      nozzleConnected: false,
      fuelLitersSession: 0,
      fuelCostSession: 0,
      fuelNotice: null,
    };
    this.listeners.onStatsChange(stats);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.frameId) {
      window.cancelAnimationFrame(this.frameId);
      this.frameId = 0;
    }
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.canvas.width = 0;
    this.canvas.height = 0;
    if (this.canvas.parentNode === this.container) {
      this.container.removeChild(this.canvas);
    }
    void this.overlayVisible;
    void this.settings;
  }
}
