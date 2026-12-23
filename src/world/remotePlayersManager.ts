import * as THREE from 'three';
import { loadSavedModularConfig } from './modularCatalog';
import { loadModularBaseBundle } from './modularCharacterLoader';
import { mountModularCharacter, type ModularCharacterHandle } from './modularCharacterRig';
import {
  getCatalogVehicles,
  getVehicleUpgradeConfig,
  type GarageVehicleSpec,
} from './garageVehicles';
import type { RemotePlayerRecord } from './onlineMultiplayer';
import {
  createPlayerVehicleInstance,
  type PlayerVehicleInstance,
} from './playerVehicleManager';
import { RemoteCarAudioEngine } from './remoteCarAudio';

interface RemoteCarEntry {
  playerId: string;
  carId: string;
  paintHex: string;
  name: string;
  container: THREE.Group;
  vehicle: PlayerVehicleInstance | null;
  loading: boolean;
  loadToken: number;
  labelSprite: THREE.Sprite;
  labelCanvas: HTMLCanvasElement;
  labelTexture: THREE.CanvasTexture;
  lastLabelText: string;
  curX: number;
  curY: number;
  curZ: number;
  curYaw: number;
  curPitch: number;
  curRoll: number;
  curSteer: number;
  wheelSpin: number;
  lastDistM: number;
  cachedGroundY: number;
  lastGroundX: number;
  lastGroundZ: number;
  lastGroundAtMs: number;
  lastDoorsOpen: boolean;
  lastHoodOpen: boolean;
  lastBootOpen: boolean;
  lastOnFoot: boolean;
  lastHitSeq?: number;
  smokeAccum: number;
  // Remote on-foot human avatar (lazy-loaded only when a nearby friend steps out of their car)
  humanGroup: THREE.Group;
  humanRig: ModularCharacterHandle | null;
  humanLoading: boolean;
  humanX: number;
  humanY: number;
  humanZ: number;
  humanYaw: number;
  humanIsRunning: boolean;
  disposed: boolean;
}

interface PooledSprite {
  sprite: THREE.Sprite;
  active: boolean;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
  startScale: number;
  endScale: number;
  isSpark: boolean;
}

const MAX_DEAD_RECKON_SEC = 0.22;
const ZERO_SHOCKS: [number, number, number, number] = [0, 0, 0, 0];
const MAX_LOADED_CARS_MOBILE = 2;
const MAX_LOADED_CARS_DESKTOP = 6;
const MAX_VFX_CARS_MOBILE = 1;
const MAX_VFX_CARS_DESKTOP = 3;
const MAX_REMOTE_HUMANS_MOBILE = 1;
const MAX_REMOTE_HUMANS_DESKTOP = 3;
const SPAWN_RADIUS_MOBILE_M = 120;
const SPAWN_RADIUS_DESKTOP_M = 280;
const DESPAWN_HYSTERESIS_M = 25;

function wrapAngleDelta(current: number, target: number): number {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function findVehicleSpecById(carId: string): GarageVehicleSpec {
  const catalog = getCatalogVehicles();
  return catalog.find((c) => c.id === carId) ?? catalog[0];
}

function makeSoftPuffTexture(innerHex: string, midRgba: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, innerHex);
    g.addColorStop(0.5, midRgba);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawNameplate(
  canvas: HTMLCanvasElement,
  name: string,
  distanceM: number | null,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const safeName = (name || 'Driver').trim().slice(0, 20).toUpperCase();
  const text =
    distanceM !== null && distanceM >= 8
      ? `${safeName} · ${Math.round(distanceM)}M`
      : safeName;

  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  const metrics = ctx.measureText(text);
  const padX = 18;
  const pillW = Math.min(w - 16, Math.max(92, Math.ceil(metrics.width) + padX * 2 + 16));
  const pillH = 40;
  const x = (w - pillW) * 0.5;
  const y = (h - pillH) * 0.5;
  const r = 8;

  ctx.fillStyle = 'rgba(7, 13, 22, 0.86)';
  ctx.beginPath();
  ctx.roundRect(x, y, pillW, pillH, r);
  ctx.fill();

  ctx.strokeStyle = 'rgba(13, 163, 214, 0.92)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(x, y, pillW, pillH, r);
  ctx.stroke();

  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(x + 15, y + pillH * 0.5, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + 28, y + pillH * 0.5 + 1);
}

function createNameplateSprite(name: string): {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 64;
  drawNameplate(canvas, name, null);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(5.4, 0.9, 1);
  sprite.position.set(0, 3.25, 0);
  sprite.renderOrder = 20;
  return { sprite, canvas, texture };
}

export class RemotePlayersManager {
  public readonly root = new THREE.Group();
  private readonly entries = new Map<string, RemoteCarEntry>();
  private readonly isMobile: boolean;
  private readonly isSoftwareGl: boolean;
  private readonly remoteAudio = new RemoteCarAudioEngine();
  private readonly fxGroup = new THREE.Group();
  private readonly smokeTex: THREE.CanvasTexture;
  private readonly sparkTex: THREE.CanvasTexture;
  private readonly smokePool: PooledSprite[] = [];
  private readonly sparkPool: PooledSprite[] = [];
  private smokeCursor = 0;
  private sparkCursor = 0;
  private showCustomBody = true;
  private active = false;
  private isLoadingAnyVehicle = false;

  constructor(options: { isMobile?: boolean; isSoftwareGl?: boolean }) {
    this.root.name = 'RemoteMultiplayerPlayers';
    this.isMobile = Boolean(options.isMobile);
    this.isSoftwareGl = Boolean(options.isSoftwareGl);

    this.fxGroup.name = 'RemoteFxPool';
    this.root.add(this.fxGroup);
    this.smokeTex = makeSoftPuffTexture('rgba(232,235,240,0.88)', 'rgba(205,210,218,0.42)');
    this.sparkTex = makeSoftPuffTexture('rgba(255,235,140,1)', 'rgba(255,140,35,0.65)');

    const maxSmoke = this.isMobile ? 24 : 56;
    for (let i = 0; i < maxSmoke; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.fxGroup.add(sprite);
      this.smokePool.push({
        sprite,
        active: false,
        age: 0,
        life: 0.9,
        vx: 0,
        vy: 0,
        vz: 0,
        startScale: 0.4,
        endScale: 2.0,
        isSpark: false,
      });
    }

    const maxSparks = this.isMobile ? 14 : 28;
    for (let i = 0; i < maxSparks; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.sparkTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.fxGroup.add(sprite);
      this.sparkPool.push({
        sprite,
        active: false,
        age: 0,
        life: 0.35,
        vx: 0,
        vy: 0,
        vz: 0,
        startScale: 0.25,
        endScale: 0.05,
        isSpark: true,
      });
    }
  }

  private spawnSmokePuff(x: number, y: number, z: number, vx: number, vy: number, vz: number, intensity: number): void {
    const p = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.smokePool.length;
    p.active = true;
    p.age = 0;
    p.life = 0.65 + intensity * 0.55 + Math.random() * 0.2;
    p.vx = vx + (Math.random() - 0.5) * 0.9;
    p.vy = vy + Math.random() * 0.65;
    p.vz = vz + (Math.random() - 0.5) * 0.9;
    p.startScale = 0.48 + intensity * 0.25;
    p.endScale = 1.9 + intensity * 1.45;
    p.sprite.position.set(x, y, z);
    p.sprite.scale.setScalar(p.startScale);
    (p.sprite.material as THREE.SpriteMaterial).opacity = 0.42 * intensity;
    p.sprite.visible = true;
  }

  private spawnSparkBurst(x: number, y: number, z: number, severity: number): void {
    const count = Math.min(this.isMobile ? 5 : 9, Math.max(3, Math.round(severity * 8)));
    for (let i = 0; i < count; i++) {
      const p = this.sparkPool[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkPool.length;
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 5.2 * severity;
      p.active = true;
      p.age = 0;
      p.life = 0.22 + Math.random() * 0.22;
      p.vx = Math.cos(ang) * spd;
      p.vy = 1.6 + Math.random() * 3.8 * severity;
      p.vz = Math.sin(ang) * spd;
      p.startScale = 0.28 + severity * 0.2;
      p.endScale = 0.04;
      p.sprite.position.set(x, y, z);
      p.sprite.scale.setScalar(p.startScale);
      (p.sprite.material as THREE.SpriteMaterial).opacity = 0.95;
      p.sprite.visible = true;
    }
  }

  private stepFxPools(dt: number): void {
    for (const p of this.smokePool) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const t = p.age / p.life;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      p.vx *= 1 - Math.min(0.9, dt * 1.4);
      p.vz *= 1 - Math.min(0.9, dt * 1.4);
      p.sprite.scale.setScalar(p.startScale + (p.endScale - p.startScale) * t);
      (p.sprite.material as THREE.SpriteMaterial).opacity = (1 - t) * (1 - t) * 0.42;
    }
    for (const p of this.sparkPool) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const t = p.age / p.life;
      p.vy -= 11.5 * dt;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      p.sprite.scale.setScalar(p.startScale + (p.endScale - p.startScale) * t);
      (p.sprite.material as THREE.SpriteMaterial).opacity = 1 - t;
    }
  }

  public unlockAudio(): void {
    this.remoteAudio.unlock();
  }

  public setActive(active: boolean, showCustomBody = true): void {
    this.active = active;
    const bodyChanged = this.showCustomBody !== showCustomBody;
    this.showCustomBody = showCustomBody;
    this.root.visible = active;
    if (!active) {
      this.clearAll();
      return;
    }
    this.remoteAudio.unlock();
    if (bodyChanged) {
      for (const entry of this.entries.values()) {
        this.applyPaintToEntry(entry, entry.paintHex);
      }
    }
  }

  private applyPaintToEntry(entry: RemoteCarEntry, paintHex: string): void {
    if (!entry.vehicle) return;
    const spec = findVehicleSpecById(entry.carId);
    const base = getVehicleUpgradeConfig(spec);
    entry.vehicle.applyTuningVisuals({
      ...base,
      exteriorPaintHex: this.showCustomBody ? paintHex : '',
      vinyls: [],
    });
  }

  private ensureHumanRigForEntry(entry: RemoteCarEntry): void {
    if (entry.humanRig || entry.humanLoading || entry.disposed) return;
    entry.humanLoading = true;
    void loadModularBaseBundle()
      .then((bundle) => {
        if (entry.disposed) return;
        const rig = mountModularCharacter(bundle, loadSavedModularConfig(), false);
        entry.humanRig = rig;
        rig.root.traverse((obj: THREE.Object3D) => {
          obj.castShadow = false;
          obj.receiveShadow = false;
        });
        entry.humanGroup.add(rig.root);
      })
      .catch(() => {
        // Leave entry alive; retry safely next time friend exits car
      })
      .finally(() => {
        entry.humanLoading = false;
      });
  }

  private disposeHumanRigForEntry(entry: RemoteCarEntry): void {
    if (entry.humanRig) {
      entry.humanGroup.remove(entry.humanRig.root);
      entry.humanRig.dispose();
      entry.humanRig = null;
    }
    entry.humanGroup.visible = false;
  }

  private unloadVehicleForEntry(entry: RemoteCarEntry): void {
    entry.loadToken++;
    entry.loading = false;
    if (entry.vehicle) {
      entry.container.remove(entry.vehicle.root);
      entry.vehicle.dispose();
      entry.vehicle = null;
    }
  }

  private async loadVehicleForEntry(entry: RemoteCarEntry, carId: string, paintHex: string): Promise<void> {
    if (entry.loading || entry.disposed || this.isLoadingAnyVehicle) return;
    entry.loading = true;
    this.isLoadingAnyVehicle = true;
    const myToken = ++entry.loadToken;
    const spec = findVehicleSpecById(carId);
    try {
      const inst = await createPlayerVehicleInstance(spec, {
        isMobile: this.isMobile,
        isSoftwareGl: this.isSoftwareGl,
        maxAnisotropy: this.isMobile ? 2 : 4,
        remoteLightweight: true,
      });
      if (entry.disposed || entry.loadToken !== myToken) {
        inst.dispose();
        return;
      }
      inst.headlightLeft.visible = false;
      inst.headlightRight.visible = false;
      inst.headlightLeft.intensity = 0;
      inst.headlightRight.intensity = 0;
      inst.root.traverse((obj) => {
        obj.castShadow = false;
        obj.receiveShadow = false;
      });
      inst.setRenderOptions({
        ambientOcclusion: !this.isMobile,
        showFineDetails: !this.isMobile,
        showHeadlightBeams: false,
        allowVfx: true,
      });

      if (entry.vehicle) {
        entry.container.remove(entry.vehicle.root);
        entry.vehicle.dispose();
      }
      entry.vehicle = inst;
      entry.carId = spec.id;
      entry.paintHex = paintHex;
      entry.container.add(inst.root);
      this.applyPaintToEntry(entry, paintHex);
      inst.setDoorsOpen(entry.lastDoorsOpen);
      inst.setHoodOpen(entry.lastHoodOpen);
      inst.setBootOpen(entry.lastBootOpen);
      inst.setDriverVisible?.(!entry.lastOnFoot);
    } catch {
      // Leave lightweight label container alive; retry happens on next vehicle cycle
    } finally {
      if (entry.loadToken === myToken) {
        entry.loading = false;
      }
      this.isLoadingAnyVehicle = false;
    }
  }

  private disposeEntry(entry: RemoteCarEntry): void {
    entry.disposed = true;
    entry.loadToken++;
    this.root.remove(entry.container);
    this.root.remove(entry.humanGroup);
    if (entry.vehicle) {
      entry.vehicle.dispose();
      entry.vehicle = null;
    }
    this.disposeHumanRigForEntry(entry);
    entry.labelTexture.dispose();
    (entry.labelSprite.material as THREE.SpriteMaterial).dispose();
  }

  public clearAll(): void {
    this.remoteAudio.clearAll();
    for (const entry of this.entries.values()) {
      this.disposeEntry(entry);
    }
    this.entries.clear();
    for (const p of this.smokePool) {
      p.active = false;
      p.sprite.visible = false;
    }
    for (const p of this.sparkPool) {
      p.active = false;
      p.sprite.visible = false;
    }
  }

  public update(
    dt: number,
    remoteMap: ReadonlyMap<string, RemotePlayerRecord>,
    localX: number,
    localZ: number,
    listenerYaw: number,
    groundAt: (x: number, z: number) => number,
    elapsed: number,
  ): void {
    if (!this.active) return;

    this.stepFxPools(dt);

    for (const [pid, entry] of Array.from(this.entries.entries())) {
      if (!remoteMap.has(pid)) {
        this.disposeEntry(entry);
        this.entries.delete(pid);
      }
    }

    const nowMs = performance.now();
    const blinkOn = Math.floor(elapsed * 2.4) % 2 === 0;
    const maxLoadedCars = this.isMobile ? MAX_LOADED_CARS_MOBILE : MAX_LOADED_CARS_DESKTOP;
    const maxVfxCars = this.isMobile ? MAX_VFX_CARS_MOBILE : MAX_VFX_CARS_DESKTOP;
    const maxRemoteHumans = this.isMobile ? MAX_REMOTE_HUMANS_MOBILE : MAX_REMOTE_HUMANS_DESKTOP;
    const spawnRadiusM = this.isMobile ? SPAWN_RADIUS_MOBILE_M : SPAWN_RADIUS_DESKTOP_M;
    const despawnRadiusM = spawnRadiusM + DESPAWN_HYSTERESIS_M;

    const sortedRecords = Array.from(remoteMap.values())
      .map((rec) => ({
        rec,
        distM: Math.hypot(rec.state.x - localX, rec.state.z - localZ),
      }))
      .sort((a, b) => a.distM - b.distM);

    const eligibleModelIds = new Set<string>();
    const retainModelIds = new Set<string>();
    const vfxEligibleIds = new Set<string>();
    const humanEligibleIds = new Set<string>();
    for (let i = 0; i < sortedRecords.length; i++) {
      const { rec, distM } = sortedRecords[i];
      if (i < maxLoadedCars && distM <= spawnRadiusM) {
        eligibleModelIds.add(rec.playerId);
      }
      if (i < maxLoadedCars && distM <= despawnRadiusM) {
        retainModelIds.add(rec.playerId);
      }
      if (i < maxVfxCars && distM <= 110) {
        vfxEligibleIds.add(rec.playerId);
      }
      if (humanEligibleIds.size < maxRemoteHumans && rec.state.ft === 1 && distM <= 95) {
        humanEligibleIds.add(rec.playerId);
      }
    }

    for (const { rec } of sortedRecords) {
      const pid = rec.playerId;
      let entry = this.entries.get(pid);
      const st = rec.state;
      if (!entry) {
        const container = new THREE.Group();
        container.name = `RemotePlayer_${pid}`;
        const plate = createNameplateSprite(rec.name);
        container.add(plate.sprite);
        container.position.set(st.x, st.y, st.z);
        container.rotation.order = 'YXZ';
        container.rotation.set(st.pch ?? 0, st.yaw, st.rll ?? 0);
        this.root.add(container);

        const humanGroup = new THREE.Group();
        humanGroup.name = `RemoteHuman_${pid}`;
        humanGroup.visible = false;
        this.root.add(humanGroup);

        entry = {
          playerId: pid,
          carId: rec.carId,
          paintHex: rec.paintHex,
          name: rec.name,
          container,
          vehicle: null,
          loading: false,
          loadToken: 0,
          labelSprite: plate.sprite,
          labelCanvas: plate.canvas,
          labelTexture: plate.texture,
          lastLabelText: '',
          curX: st.x,
          curY: st.y,
          curZ: st.z,
          curYaw: st.yaw,
          curPitch: st.pch ?? 0,
          curRoll: st.rll ?? 0,
          curSteer: st.str,
          wheelSpin: 0,
          lastDistM: -1,
          cachedGroundY: st.y,
          lastGroundX: Number.NaN,
          lastGroundZ: Number.NaN,
          lastGroundAtMs: -1e9,
          lastDoorsOpen: st.dr === 1,
          lastHoodOpen: st.hd === 1,
          lastBootOpen: st.tr === 1,
          lastOnFoot: st.ft === 1,
          smokeAccum: 0,
          humanGroup,
          humanRig: null,
          humanLoading: false,
          humanX: st.fx ?? st.x,
          humanY: st.fy ?? st.y,
          humanZ: st.fz ?? st.z,
          humanYaw: st.fyaw ?? st.yaw,
          humanIsRunning: false,
          disposed: false,
        };
        this.entries.set(pid, entry);
      } else {
        entry.name = rec.name;
      }

      if (!retainModelIds.has(pid)) {
        if (entry.vehicle || entry.loading) {
          this.unloadVehicleForEntry(entry);
        }
      } else if (eligibleModelIds.has(pid)) {
        if (rec.carId !== entry.carId && !entry.loading && !this.isLoadingAnyVehicle) {
          void this.loadVehicleForEntry(entry, rec.carId, rec.paintHex);
        } else if (!entry.vehicle && !entry.loading && !this.isLoadingAnyVehicle) {
          void this.loadVehicleForEntry(entry, rec.carId, rec.paintHex);
        } else if (entry.vehicle && rec.paintHex !== entry.paintHex) {
          entry.paintHex = rec.paintHex;
          this.applyPaintToEntry(entry, rec.paintHex);
        }
      } else if (entry.vehicle && rec.paintHex !== entry.paintHex) {
        entry.paintHex = rec.paintHex;
        this.applyPaintToEntry(entry, rec.paintHex);
      }

      // Dead-reckoning prediction (clamped so lagging connections never overshoot wildly)
      const ageSec = Math.max(0, Math.min(MAX_DEAD_RECKON_SEC, (nowMs - rec.receivedAtMs) / 1000));
      const targetX = st.x + rec.vx * ageSec;
      const targetZ = st.z + rec.vz * ageSec;
      const movedSq =
        (targetX - entry.lastGroundX) * (targetX - entry.lastGroundX) +
        (targetZ - entry.lastGroundZ) * (targetZ - entry.lastGroundZ);
      if (
        !Number.isFinite(entry.lastGroundX) ||
        movedSq > 0.35 * 0.35 ||
        nowMs - entry.lastGroundAtMs > 250
      ) {
        const sampledY = groundAt(targetX, targetZ);
        if (Number.isFinite(sampledY)) {
          entry.cachedGroundY = sampledY;
        }
        entry.lastGroundX = targetX;
        entry.lastGroundZ = targetZ;
        entry.lastGroundAtMs = nowMs;
      }
      const groundY = entry.cachedGroundY;
      const targetY = Number.isFinite(groundY) ? Math.max(groundY, st.y - 0.15) : st.y;

      const distJumpSq =
        (targetX - entry.curX) * (targetX - entry.curX) +
        (targetZ - entry.curZ) * (targetZ - entry.curZ);

      const targetPitch = st.pch ?? 0;
      const targetRoll = st.rll ?? 0;
      if (distJumpSq > 48 * 48) {
        entry.curX = targetX;
        entry.curY = targetY;
        entry.curZ = targetZ;
        entry.curYaw = st.yaw;
        entry.curPitch = targetPitch;
        entry.curRoll = targetRoll;
      } else {
        const posAlpha = 1 - Math.exp(-12 * dt);
        const yawAlpha = 1 - Math.exp(-14 * dt);
        entry.curX += (targetX - entry.curX) * posAlpha;
        entry.curY += (targetY - entry.curY) * posAlpha;
        entry.curZ += (targetZ - entry.curZ) * posAlpha;
        entry.curYaw += wrapAngleDelta(entry.curYaw, st.yaw) * yawAlpha;
        entry.curPitch += wrapAngleDelta(entry.curPitch, targetPitch) * yawAlpha;
        entry.curRoll += wrapAngleDelta(entry.curRoll, targetRoll) * yawAlpha;
      }

      entry.curSteer = THREE.MathUtils.damp(entry.curSteer, st.str, 14, dt);
      entry.container.position.set(entry.curX, entry.curY, entry.curZ);
      entry.container.rotation.order = 'YXZ';
      entry.container.rotation.set(entry.curPitch, entry.curYaw, entry.curRoll);

      const allowFx = vfxEligibleIds.has(pid);
      const doorsOpen = st.dr === 1;
      const hoodOpen = st.hd === 1;
      const bootOpen = st.tr === 1;
      const onFoot = st.ft === 1;

      if (entry.vehicle) {
        const speedMs = st.spd / 3.6;
        const radius = Math.max(0.24, entry.vehicle.wheelRadius || 0.34);
        entry.wheelSpin += (speedMs * dt) / radius;
        entry.vehicle.applyDynamics({
          steerRad: entry.curSteer,
          wheelRollAngle: entry.wheelSpin,
          chassisPitch: 0,
          chassisRoll: 0,
          chassisBounceY: 0,
          idleVibration: Math.abs(st.spd) < 0.5 && st.ign !== 0 ? 0.002 : 0,
          shockOffsets: ZERO_SHOCKS,
          isReversing: st.rev === 1,
          speedMs,
          throttle:
            typeof st.thr === 'number' && Number.isFinite(st.thr)
              ? st.thr
              : Math.abs(st.spd) > 1
                ? 0.5
                : 0,
          isBraking: st.brk === 1,
          dt,
        });
        entry.vehicle.updateAnimation(dt);

        // Live sync exhaust flames when friend revs/pops
        const flameVal = allowFx ? (st.flm ?? 0) : 0;
        entry.vehicle.setExhaustFx(flameVal * 0.85, flameVal, elapsed, 1.0);

        // Live sync doors, bonnet (hood), trunk (boot), and driver seated inside
        if (doorsOpen !== entry.lastDoorsOpen) {
          entry.lastDoorsOpen = doorsOpen;
          entry.vehicle.setDoorsOpen(doorsOpen);
        }
        if (hoodOpen !== entry.lastHoodOpen) {
          entry.lastHoodOpen = hoodOpen;
          entry.vehicle.setHoodOpen(hoodOpen);
        }
        if (bootOpen !== entry.lastBootOpen) {
          entry.lastBootOpen = bootOpen;
          entry.vehicle.setBootOpen(bootOpen);
        }
        if (onFoot !== entry.lastOnFoot) {
          entry.lastOnFoot = onFoot;
          entry.vehicle.setDriverVisible?.(!onFoot);
        }

        const leftSig = (st.sig === -1 || st.sig === 2) && blinkOn;
        const rightSig = (st.sig === 1 || st.sig === 2) && blinkOn;
        entry.vehicle.setLights(
          st.lgt === 1,
          false,
          st.brk === 1,
          st.ign !== 0,
          st.rev === 1,
          leftSig,
          rightSig,
        );
      }

      // Emit lightweight pooled tire smoke straight off rear tires when drifting/burning out
      const smokeVal = st.smk ?? 0;
      if (allowFx && smokeVal > 0.14) {
        entry.smokeAccum += dt;
        const interval = this.isMobile ? 0.065 : 0.04;
        if (entry.smokeAccum >= interval) {
          entry.smokeAccum = 0;
          const sinY = Math.sin(entry.curYaw);
          const cosY = Math.cos(entry.curYaw);
          const rearX = entry.curX + sinY * 1.4;
          const rearZ = entry.curZ + cosY * 1.4;
          const sideOff = 0.82;
          this.spawnSmokePuff(rearX - cosY * sideOff, entry.curY + 0.18, rearZ + sinY * sideOff, -sinY * 0.4, 0.75, -cosY * 0.4, smokeVal);
          this.spawnSmokePuff(rearX + cosY * sideOff, entry.curY + 0.18, rearZ - sinY * sideOff, -sinY * 0.4, 0.75, -cosY * 0.4, smokeVal);
        }
      }

      // Emit crisp spark burst on real collision impact
      if (typeof st.hit === 'number' && Number.isFinite(st.hit)) {
        if (entry.lastHitSeq === undefined) {
          entry.lastHitSeq = st.hit;
        } else if (st.hit !== entry.lastHitSeq) {
          entry.lastHitSeq = st.hit;
          if (allowFx) {
            this.spawnSparkBurst(entry.curX, entry.curY + 0.65, entry.curZ, st.hsev ?? 0.55);
          }
        }
      }

      // Sync lazy-loaded remote human avatar walking beside their parked car
      if (humanEligibleIds.has(pid) && onFoot && typeof st.fx === 'number' && typeof st.fz === 'number') {
        this.ensureHumanRigForEntry(entry);
        const hAlpha = 1 - Math.exp(-12 * dt);
        const targetHy = Number.isFinite(st.fy) ? (st.fy as number) : groundAt(st.fx, st.fz);
        if (Math.hypot(st.fx - entry.humanX, st.fz - entry.humanZ) > 20) {
          entry.humanX = st.fx;
          entry.humanY = targetHy;
          entry.humanZ = st.fz;
          entry.humanYaw = st.fyaw ?? entry.humanYaw;
        } else {
          entry.humanX += (st.fx - entry.humanX) * hAlpha;
          entry.humanY += (targetHy - entry.humanY) * hAlpha;
          entry.humanZ += (st.fz - entry.humanZ) * hAlpha;
          if (typeof st.fyaw === 'number') {
            entry.humanYaw += wrapAngleDelta(entry.humanYaw, st.fyaw) * hAlpha;
          }
        }
        entry.humanGroup.visible = true;
        entry.humanGroup.position.set(entry.humanX, entry.humanY, entry.humanZ);
        entry.humanGroup.rotation.set(0, entry.humanYaw, 0);

        if (entry.humanRig) {
          const hSpd = st.fspd ?? 0;
          if (entry.humanIsRunning) {
            if (hSpd < 2.25) entry.humanIsRunning = false;
          } else if (hSpd > 2.85) {
            entry.humanIsRunning = true;
          }
          if (entry.humanIsRunning) {
            entry.humanRig.setLocomotionPose('run', Math.min(1, Math.max(0.55, hSpd / 4.2)), elapsed);
          } else if (hSpd > 0.14) {
            entry.humanRig.setLocomotionPose('walk', Math.min(1, Math.max(0.35, hSpd / 1.7)), elapsed);
          } else {
            entry.humanRig.setLocomotionPose('idle', 0, elapsed);
          }
          entry.humanRig.update(elapsed, dt);
        }
      } else if (entry.humanGroup.visible) {
        entry.humanGroup.visible = false;
        if (!humanEligibleIds.has(pid) && entry.humanRig) {
          this.disposeHumanRigForEntry(entry);
        }
      }

      // Name tag moves smoothly above the walking human when outside, or above the car when inside
      const distM = Math.hypot(entry.curX - localX, entry.curZ - localZ);
      const bucketDist = distM < 8 ? 0 : Math.round(distM / 5) * 5;
      const key = `${entry.name}|${bucketDist}`;
      if (key !== entry.lastLabelText) {
        entry.lastLabelText = key;
        entry.lastDistM = distM;
        drawNameplate(entry.labelCanvas, entry.name, bucketDist > 0 ? bucketDist : null);
        entry.labelTexture.needsUpdate = true;
      }
      const spriteScale = Math.min(2.2, Math.max(0.85, 0.72 + distM * 0.012));
      entry.labelSprite.scale.set(5.2 * spriteScale, 0.88 * spriteScale, 1);
      entry.labelSprite.position.set(0, 2.95 + Math.min(4.5, distM * 0.025), 0);
    }

    // Update real-time spatial engine, tire screech & impact audio for nearby friends
    this.remoteAudio.update(dt, remoteMap, localX, localZ, listenerYaw, this.isMobile);
  }

  public dispose(): void {
    this.clearAll();
    this.remoteAudio.dispose();
    this.smokeTex.dispose();
    this.sparkTex.dispose();
  }
}
