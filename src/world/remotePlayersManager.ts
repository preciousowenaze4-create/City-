import * as THREE from 'three';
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
  curSteer: number;
  wheelSpin: number;
  lastDistM: number;
  cachedGroundY: number;
  lastGroundX: number;
  lastGroundZ: number;
  lastGroundAtMs: number;
  disposed: boolean;
}

const MAX_DEAD_RECKON_SEC = 0.22;
const ZERO_SHOCKS: [number, number, number, number] = [0, 0, 0, 0];
const MAX_LOADED_CARS_MOBILE = 2;
const MAX_LOADED_CARS_DESKTOP = 6;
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

  // Online dot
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
  private showCustomBody = true;
  private active = false;
  private isLoadingAnyVehicle = false;

  constructor(options: { isMobile?: boolean; isSoftwareGl?: boolean }) {
    this.root.name = 'RemoteMultiplayerPlayers';
    this.isMobile = Boolean(options.isMobile);
    this.isSoftwareGl = Boolean(options.isSoftwareGl);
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
      // Keep remote player cars ultra-fast on mobile: no extra shadow casters or real-time SpotLights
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
        allowVfx: false,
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
    if (entry.vehicle) {
      entry.vehicle.dispose();
      entry.vehicle = null;
    }
    entry.labelTexture.dispose();
    (entry.labelSprite.material as THREE.SpriteMaterial).dispose();
  }

  public clearAll(): void {
    this.remoteAudio.clearAll();
    for (const entry of this.entries.values()) {
      this.disposeEntry(entry);
    }
    this.entries.clear();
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

    // Remove players who left the room
    for (const [pid, entry] of Array.from(this.entries.entries())) {
      if (!remoteMap.has(pid)) {
        this.disposeEntry(entry);
        this.entries.delete(pid);
      }
    }

    const nowMs = performance.now();
    const blinkOn = Math.floor(elapsed * 2.4) % 2 === 0;
    const maxLoadedCars = this.isMobile ? MAX_LOADED_CARS_MOBILE : MAX_LOADED_CARS_DESKTOP;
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
    for (let i = 0; i < sortedRecords.length; i++) {
      const { rec, distM } = sortedRecords[i];
      if (i < maxLoadedCars && distM <= spawnRadiusM) {
        eligibleModelIds.add(rec.playerId);
      }
      if (i < maxLoadedCars && distM <= despawnRadiusM) {
        retainModelIds.add(rec.playerId);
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
        container.rotation.y = st.yaw;
        this.root.add(container);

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
          curSteer: st.str,
          wheelSpin: 0,
          lastDistM: -1,
          cachedGroundY: st.y,
          lastGroundX: Number.NaN,
          lastGroundZ: Number.NaN,
          lastGroundAtMs: -1e9,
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

      if (distJumpSq > 48 * 48) {
        // Instant snap for genuine teleports
        entry.curX = targetX;
        entry.curY = targetY;
        entry.curZ = targetZ;
        entry.curYaw = st.yaw;
      } else {
        const posAlpha = 1 - Math.exp(-12 * dt);
        const yawAlpha = 1 - Math.exp(-14 * dt);
        entry.curX += (targetX - entry.curX) * posAlpha;
        entry.curY += (targetY - entry.curY) * posAlpha;
        entry.curZ += (targetZ - entry.curZ) * posAlpha;
        entry.curYaw += wrapAngleDelta(entry.curYaw, st.yaw) * yawAlpha;
      }

      entry.curSteer = THREE.MathUtils.damp(entry.curSteer, st.str, 14, dt);
      entry.container.position.set(entry.curX, entry.curY, entry.curZ);
      entry.container.rotation.y = entry.curYaw;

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
          idleVibration: Math.abs(st.spd) < 0.5 ? 0.002 : 0,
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
        const leftSig = (st.sig === -1 || st.sig === 2) && blinkOn;
        const rightSig = (st.sig === 1 || st.sig === 2) && blinkOn;
        entry.vehicle.setLights(
          st.lgt === 1,
          false,
          st.brk === 1,
          true,
          st.rev === 1,
          leftSig,
          rightSig,
        );
      }

      // Redraw floating name tag only when player name or rounded distance changes by >= 5 m
      const distM = Math.hypot(entry.curX - localX, entry.curZ - localZ);
      const bucketDist = distM < 8 ? 0 : Math.round(distM / 5) * 5;
      const key = `${entry.name}|${bucketDist}`;
      if (key !== entry.lastLabelText) {
        entry.lastLabelText = key;
        entry.lastDistM = distM;
        drawNameplate(entry.labelCanvas, entry.name, bucketDist > 0 ? bucketDist : null);
        entry.labelTexture.needsUpdate = true;
      }
      // Subtle distance-aware scale so distant friends stay easy to spot without giant tags up close
      const spriteScale = Math.min(2.2, Math.max(0.85, 0.72 + distM * 0.012));
      entry.labelSprite.scale.set(5.2 * spriteScale, 0.88 * spriteScale, 1);
      entry.labelSprite.position.set(0, 2.95 + Math.min(4.5, distM * 0.025), 0);
    }

    // Update real-time spatial engine audio for nearby friends (capped voices on mobile)
    this.remoteAudio.update(dt, remoteMap, localX, localZ, listenerYaw, this.isMobile);
  }

  public dispose(): void {
    this.clearAll();
    this.remoteAudio.dispose();
  }
}
