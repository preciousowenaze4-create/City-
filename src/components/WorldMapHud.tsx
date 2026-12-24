import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair, MapPin, Minus, Plus, X } from 'lucide-react';
import type { AllWorldMinimapSnapshot } from '../all_world/mountAllWorld';
import type { CameraPose, OpenWorldEngine, WorldStats } from '../world/OpenWorldEngine';
import type { OpenGeoWorldCityEntry } from '../world/openGeoWorldTiles';
import { WORLD_VANTAGES } from '../world/spawnCatalog';
import { SAVED_GARAGE_CONFIG, WORLD_HALF_EXTENT, type WorldZoneId } from '../world/worldLayout';
import {
  bakeWorldMapCanvas,
  drawMapIconBadge,
  drawPlayerArrow,
  MAP_CANVAS_SIZE,
  worldToMapPx,
} from '../world/worldMapRenderer';

interface WorldMapHudProps {
  engineRef: React.RefObject<OpenWorldEngine | null>;
  stats: WorldStats;
  onSelectZone: (zone: WorldZoneId) => void;
  onSelectCoordinates: (x: number, z: number) => void;
  onSelectWorldCity: (
    city: OpenGeoWorldCityEntry,
  ) => Promise<{ x: number; z: number; cityName: string } | null>;
  onSelectCity?: (cityOrSpawnId: string) => void;
  onReturnToGarage?: () => void;
}

const DEFAULT_CAM_POSE: CameraPose = {
  x: -180,
  z: 178,
  camX: -195,
  camZ: 134,
  yaw: Math.atan2(15, -44),
};

const FALLBACK_VANTAGES = WORLD_VANTAGES.map((v) => ({
  id: v.id,
  label: v.label,
  x: v.x,
  z: v.z,
}));

export const WorldMapHud: React.FC<WorldMapHudProps> = ({
  engineRef,
  stats,
  onSelectZone,
  onSelectCoordinates,
  onSelectCity,
}) => {
  const [mapOpen, setMapOpen] = useState(false);

  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bakedMapRef = useRef<HTMLCanvasElement | null>(null);
  const allWorldSnapRef = useRef<AllWorldMinimapSnapshot | null>(null);
  const mapDirtyRef = useRef(true);

  const viewRef = useRef({
    centerX: 0,
    centerZ: 0,
    targetCenterX: 0,
    targetCenterZ: 0,
    zoom: 0.42,
    targetZoom: 0.42,
    dragging: false,
  });

  useEffect(() => {
    const data = engineRef.current?.getOpenWorldMapData() ?? null;
    allWorldSnapRef.current = data?.allWorldMap ?? null;
    if (!data) {
      bakedMapRef.current = null;
      mapDirtyRef.current = true;
      return;
    }
    const bake = () => {
      bakedMapRef.current = bakeWorldMapCanvas(data);
      mapDirtyRef.current = true;
    };
    if (mapOpen) {
      bake();
      return;
    }
    // Defer heavy 1024x1024 map canvas bake until after city spawn settles
    const delayMs =
      typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
        ? 1400
        : 450;
    const timer = window.setTimeout(bake, delayMs);
    return () => window.clearTimeout(timer);
  }, [stats.loaded, stats.mapRevision, engineRef, mapOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'm' || e.key === 'M') {
        setMapOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setMapOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const scrollFullMapTo = useCallback((worldX: number, worldZ: number, zoom?: number) => {
    const v = viewRef.current;
    v.targetCenterX = Math.max(-WORLD_HALF_EXTENT, Math.min(WORLD_HALF_EXTENT, worldX));
    v.targetCenterZ = Math.max(-WORLD_HALF_EXTENT, Math.min(WORLD_HALF_EXTENT, worldZ));
    if (typeof zoom === 'number') {
      v.targetZoom = Math.max(0.075, Math.min(8.5, zoom));
    }
    mapDirtyRef.current = true;
  }, []);

  useEffect(() => {
    if (!mapOpen) return;
    const pose: CameraPose = { ...DEFAULT_CAM_POSE };
    engineRef.current?.getCameraPose(pose);
    const v = viewRef.current;
    v.centerX = pose.x;
    v.centerZ = pose.z;
    v.targetCenterX = pose.x;
    v.targetCenterZ = pose.z;
    v.zoom = 0.52;
    v.targetZoom = 0.52;
    mapDirtyRef.current = true;
  }, [mapOpen, engineRef]);

  // Circular Radar Minimap loop (runs ONLY while mapOpen is false)
  useEffect(() => {
    if (mapOpen) return;
    let rafId = 0;
    const pose: CameraPose = { ...DEFAULT_CAM_POSE };

    let lastRadarDrawMs = 0;
    let lastDrawnX = NaN;
    let lastDrawnZ = NaN;
    let lastDrawnYaw = NaN;

    const isMobile =
      typeof navigator !== 'undefined' &&
      (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth < 820);

    const minRadarIntervalMs = isMobile ? 66 : 42;
    const drawRadar = (nowMs: number) => {
      const elapsed = nowMs - lastRadarDrawMs;
      if (elapsed < minRadarIntervalMs) {
        rafId = requestAnimationFrame(drawRadar);
        return;
      }

      engineRef.current?.getCameraPose(pose);
      const moved =
        Math.hypot(
          pose.x - (isNaN(lastDrawnX) ? 0 : lastDrawnX),
          pose.z - (isNaN(lastDrawnZ) ? 0 : lastDrawnZ),
        ) > 0.25;
      const turned =
        Math.abs(pose.yaw - (isNaN(lastDrawnYaw) ? 0 : lastDrawnYaw)) > 0.015;

      if (!moved && !turned && elapsed < 320) {
        rafId = requestAnimationFrame(drawRadar);
        return;
      }

      lastRadarDrawMs = nowMs;
      lastDrawnX = pose.x;
      lastDrawnZ = pose.z;
      lastDrawnYaw = pose.yaw;

      const canvas = miniCanvasRef.current;
      const mapSheet = bakedMapRef.current;
      if (canvas && mapSheet) {
        const dpr = isMobile
          ? Math.min(window.devicePixelRatio || 1, 1.25)
          : Math.min(window.devicePixelRatio || 1, 1.75);
        const cssW = canvas.clientWidth || 100;
        const cssH = canvas.clientHeight || 100;
        const targetW = Math.round(cssW * dpr);
        const targetH = Math.round(cssH * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, cssW, cssH);

          const cx = cssW * 0.5;
          const cy = cssH * 0.5;
          const radius = Math.min(cx, cy);

          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.clip();

          ctx.fillStyle = 'rgba(28, 32, 38, 0.56)';
          ctx.fillRect(0, 0, cssW, cssH);

          const pxPerMeter = radius / 185;
          const sheetScale = (pxPerMeter * (WORLD_HALF_EXTENT * 2)) / MAP_CANVAS_SIZE;
          const focusPxX = worldToMapPx(pose.x);
          const focusPxY = worldToMapPx(pose.z);

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(-pose.yaw);
          ctx.scale(sheetScale, sheetScale);
          if (mapSheet.width > 0 && mapSheet.height > 0) {
            ctx.drawImage(mapSheet, -focusPxX, -focusPxY);
          }
          ctx.restore();

          // Subtle radar landmark pips clamped inside rim
          const awSnap = allWorldSnapRef.current;
          if (awSnap) {
            const cosR = Math.cos(-pose.yaw);
            const sinR = Math.sin(-pose.yaw);
            for (let i = 0; i < awSnap.landmarks.length; i++) {
              const lm = awSnap.landmarks[i];
              const dxW = lm.x - pose.x;
              const dzW = lm.z - pose.z;
              const rx = (dxW * cosR - dzW * sinR) * pxPerMeter;
              const ry = (dxW * sinR + dzW * cosR) * pxPerMeter;
              const d = Math.hypot(rx, ry);
              const maxR = radius - 3.5;
              const sx = d > maxR ? cx + (rx / d) * maxR : cx + rx;
              const sy = d > maxR ? cy + (ry / d) * maxR : cy + ry;
              ctx.beginPath();
              ctx.arc(sx, sy, d > maxR ? 1.8 : 2.4, 0, Math.PI * 2);
              ctx.fillStyle = lm.color || '#facc15';
              ctx.fill();
            }
          }

          drawPlayerArrow(ctx, cx, cy, 0, 6.8);

          ctx.restore();

          const northAngle = -pose.yaw - Math.PI * 0.5;
          const nx = cx + Math.cos(northAngle) * (radius - 2.5);
          const ny = cy + Math.sin(northAngle) * (radius - 2.5);
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.beginPath();
          ctx.arc(nx, ny, 5.4, 0, Math.PI * 2);
          ctx.fillStyle = '#0f172a';
          ctx.fill();
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
          ctx.fillStyle = '#facc15';
          ctx.font = '800 6.8px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('N', nx, ny + 0.4);
          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(drawRadar);
    };

    rafId = requestAnimationFrame(drawRadar);
    return () => cancelAnimationFrame(rafId);
  }, [mapOpen, engineRef]);

  // Fullscreen Map loop showing round continent shape + NYC/Miami/Ocean Drive streets, buildings & landmarks
  useEffect(() => {
    if (!mapOpen) return;
    let rafId = 0;
    const pose: CameraPose = { ...DEFAULT_CAM_POSE };
    let lastCx = NaN;
    let lastCz = NaN;
    let lastZoom = NaN;
    let lastPx = NaN;
    let lastPz = NaN;
    let lastPyaw = NaN;
    let lastSheet: HTMLCanvasElement | null = null;

    const drawFullMap = () => {
      const canvas = fullCanvasRef.current;
      const mapSheet = bakedMapRef.current;
      if (canvas && mapSheet) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssW = canvas.clientWidth || window.innerWidth;
        const cssH = canvas.clientHeight || window.innerHeight;
        const targetW = Math.round(cssW * dpr);
        const targetH = Math.round(cssH * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
          mapDirtyRef.current = true;
        }

        const v = viewRef.current;
        if (!v.dragging) {
          const dx = v.targetCenterX - v.centerX;
          const dz = v.targetCenterZ - v.centerZ;
          if (Math.abs(dx) > 0.05) v.centerX += dx * 0.16;
          else v.centerX = v.targetCenterX;
          if (Math.abs(dz) > 0.05) v.centerZ += dz * 0.16;
          else v.centerZ = v.targetCenterZ;
        }
        const dZoom = v.targetZoom - v.zoom;
        if (Math.abs(dZoom) > 0.0005) v.zoom += dZoom * 0.18;
        else v.zoom = v.targetZoom;

        engineRef.current?.getCameraPose(pose);

        const viewChanged =
          mapDirtyRef.current ||
          v.dragging ||
          Math.abs(v.centerX - lastCx) > 0.05 ||
          Math.abs(v.centerZ - lastCz) > 0.05 ||
          Math.abs(v.zoom - lastZoom) > 0.0004 ||
          Math.abs(pose.x - lastPx) > 0.1 ||
          Math.abs(pose.z - lastPz) > 0.1 ||
          Math.abs(pose.yaw - lastPyaw) > 0.01 ||
          mapSheet !== lastSheet;

        if (viewChanged) {
          mapDirtyRef.current = false;
          lastCx = v.centerX;
          lastCz = v.centerZ;
          lastZoom = v.zoom;
          lastPx = pose.x;
          lastPz = pose.z;
          lastPyaw = pose.yaw;
          lastSheet = mapSheet;

          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.scale(dpr, dpr);
            ctx.clearRect(0, 0, cssW, cssH);

            const originX = cssW * 0.5;
            const originY = cssH * 0.5;

            const basePxPerMeter = Math.min(cssW, cssH) / 4800;
            const pxPerMeter = basePxPerMeter * v.zoom;
            const sheetScale = (pxPerMeter * (WORLD_HALF_EXTENT * 2)) / MAP_CANVAS_SIZE;

            const focusPxX = worldToMapPx(v.centerX);
            const focusPxY = worldToMapPx(v.centerZ);

            ctx.save();
            ctx.translate(originX, originY);
            ctx.scale(sheetScale, sheetScale);
            if (mapSheet.width > 0 && mapSheet.height > 0) {
              ctx.drawImage(mapSheet, -focusPxX, -focusPxY);
            }
            ctx.restore();

            // Garage pin (visible while NYC/unified world or garage is mounted)
            const awSnap = allWorldSnapRef.current;
            const showGaragePin = true;
            if (showGaragePin) {
              const gx = originX + (SAVED_GARAGE_CONFIG.spawnOutside.x - v.centerX) * pxPerMeter;
              const gz = originY + (SAVED_GARAGE_CONFIG.spawnOutside.z - v.centerZ) * pxPerMeter;
              drawMapIconBadge(ctx, 'garage', gx, gz, 5.5, '#ef4444', false);
              if (v.zoom >= 0.45) {
                ctx.fillStyle = '#f8fafc';
                ctx.font = '600 10px system-ui, sans-serif';
                ctx.fillText('Garage', gx + 8, gz + 3.5);
              }
            }

            // Landmarks from unified 5-city world (districts + fuel stations highlighted early)
            if (awSnap) {
              for (let i = 0; i < awSnap.landmarks.length; i++) {
                const lm = awSnap.landmarks[i];
                const isDistrictPin = lm.group === 'district';
                const isFuelPin = lm.group === 'fuel';
                const lx = originX + (lm.x - v.centerX) * pxPerMeter;
                const ly = originY + (lm.z - v.centerZ) * pxPerMeter;
                if (lx < -40 || lx > cssW + 40 || ly < -40 || ly > cssH + 40) continue;
                const radius = isFuelPin
                  ? v.zoom >= 0.6
                    ? 7.2
                    : 5.8
                  : isDistrictPin
                    ? v.zoom >= 0.75
                      ? 5.2
                      : 4.2
                    : v.zoom >= 0.9
                      ? 4.5
                      : 3.2;
                drawMapIconBadge(
                  ctx,
                  isFuelPin ? 'fuel' : isDistrictPin ? 'district' : 'city',
                  lx,
                  ly,
                  radius,
                  lm.color || '#38bdf8',
                  false,
                );
                if (isDistrictPin) {
                  ctx.beginPath();
                  ctx.arc(lx, ly, radius + 0.8, 0, Math.PI * 2);
                  ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
                  ctx.lineWidth = 1.1;
                  ctx.stroke();
                }
                if (isFuelPin ? v.zoom >= 0.35 : isDistrictPin ? v.zoom >= 0.45 : v.zoom >= 0.85) {
                  ctx.fillStyle = isFuelPin ? '#fde047' : isDistrictPin ? '#f8fafc' : 'rgba(241, 245, 249, 0.9)';
                  ctx.font =
                    isFuelPin || isDistrictPin
                      ? '700 10.5px system-ui, sans-serif'
                      : '600 10px system-ui, sans-serif';
                  ctx.fillText(lm.name, lx + radius + 3.5, ly + 3.5);
                }
              }
            }

            const camScreenX = originX + (pose.x - v.centerX) * pxPerMeter;
            const camScreenY = originY + (pose.z - v.centerZ) * pxPerMeter;

            drawPlayerArrow(ctx, camScreenX, camScreenY, pose.yaw, 10);

            ctx.restore();
          }
        }
      }

      rafId = requestAnimationFrame(drawFullMap);
    };

    rafId = requestAnimationFrame(drawFullMap);
    return () => cancelAnimationFrame(rafId);
  }, [mapOpen, engineRef]);

  const handleRecenterOnPlayer = useCallback(() => {
    const pose: CameraPose = { ...DEFAULT_CAM_POSE };
    engineRef.current?.getCameraPose(pose);
    scrollFullMapTo(pose.x, pose.z, 0.85);
  }, [engineRef, scrollFullMapTo]);

  const dragStateRef = useRef<{
    activePointers: Map<number, { x: number; y: number }>;
    lastPanX: number;
    lastPanY: number;
    downX: number;
    downY: number;
    movedDist: number;
    lastPinchDist: number | null;
  }>({
    activePointers: new Map(),
    lastPanX: 0,
    lastPanY: 0,
    downX: 0,
    downY: 0,
    movedDist: 0,
    lastPinchDist: null,
  });

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const ds = dragStateRef.current;
    ds.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    ds.lastPanX = e.clientX;
    ds.lastPanY = e.clientY;
    if (ds.activePointers.size === 1) {
      ds.downX = e.clientX;
      ds.downY = e.clientY;
      ds.movedDist = 0;
    } else {
      ds.movedDist = 999;
    }
    viewRef.current.dragging = true;

    if (ds.activePointers.size === 2) {
      const pts = Array.from(ds.activePointers.values());
      ds.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ds = dragStateRef.current;
    if (!ds.activePointers.has(e.pointerId)) return;
    ds.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const canvas = fullCanvasRef.current;
    if (!canvas) return;
    const cssW = canvas.clientWidth || window.innerWidth;
    const cssH = canvas.clientHeight || window.innerHeight;
    const basePxPerMeter = Math.min(cssW, cssH) / 4800;

    if (ds.activePointers.size === 2) {
      ds.movedDist = 999;
      const pts = Array.from(ds.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (ds.lastPinchDist && ds.lastPinchDist > 4) {
        const factor = dist / ds.lastPinchDist;
        viewRef.current.targetZoom = Math.max(
          0.075,
          Math.min(8.5, viewRef.current.targetZoom * factor),
        );
      }
      ds.lastPinchDist = dist;
      mapDirtyRef.current = true;
      return;
    }

    const dx = e.clientX - ds.lastPanX;
    const dy = e.clientY - ds.lastPanY;
    ds.lastPanX = e.clientX;
    ds.lastPanY = e.clientY;
    ds.movedDist = Math.max(ds.movedDist, Math.hypot(e.clientX - ds.downX, e.clientY - ds.downY));

    const pxPerMeter = basePxPerMeter * viewRef.current.zoom;
    const nx = Math.max(
      -WORLD_HALF_EXTENT,
      Math.min(WORLD_HALF_EXTENT, viewRef.current.centerX - dx / pxPerMeter),
    );
    const nz = Math.max(
      -WORLD_HALF_EXTENT,
      Math.min(WORLD_HALF_EXTENT, viewRef.current.centerZ - dy / pxPerMeter),
    );
    viewRef.current.centerX = nx;
    viewRef.current.centerZ = nz;
    viewRef.current.targetCenterX = nx;
    viewRef.current.targetCenterZ = nz;
    mapDirtyRef.current = true;
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ds = dragStateRef.current;
    const wasSingleTap = e.type === 'pointerup' && ds.activePointers.size === 1 && ds.movedDist < 6;
    ds.activePointers.delete(e.pointerId);
    if (ds.activePointers.size < 2) ds.lastPinchDist = null;
    if (ds.activePointers.size === 0) {
      viewRef.current.dragging = false;
    }

    if (wasSingleTap) {
      const canvas = fullCanvasRef.current;
      const awSnap = allWorldSnapRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const cssW = canvas.clientWidth || rect.width || window.innerWidth;
        const cssH = canvas.clientHeight || rect.height || window.innerHeight;
        const clickX = e.clientX - rect.left;
        const clickY = e.clientY - rect.top;
        const v = viewRef.current;
        const pxPerMeter = (Math.min(cssW, cssH) / 4800) * v.zoom;
        const originX = cssW * 0.5;
        const originY = cssH * 0.5;

        let bestTarget: { x: number; z: number; score: number } | null = null;
        const showGaragePin = !awSnap?.cityId || awSnap.cityId === 'garage' || awSnap.cityId === 'nyc';
        if (showGaragePin) {
          const gx = originX + (SAVED_GARAGE_CONFIG.spawnOutside.x - v.centerX) * pxPerMeter;
          const gz = originY + (SAVED_GARAGE_CONFIG.spawnOutside.z - v.centerZ) * pxPerMeter;
          const d = Math.hypot(clickX - gx, clickY - gz);
          if (d <= 18) {
            bestTarget = {
              x: SAVED_GARAGE_CONFIG.spawnOutside.x,
              z: SAVED_GARAGE_CONFIG.spawnOutside.z,
              score: d,
            };
          }
        }

        if (awSnap) {
          for (let i = 0; i < awSnap.landmarks.length; i++) {
            const lm = awSnap.landmarks[i];
            const lx = originX + (lm.x - v.centerX) * pxPerMeter;
            const ly = originY + (lm.z - v.centerZ) * pxPerMeter;
            const d = Math.hypot(clickX - lx, clickY - ly);
            if (d <= 18) {
              const score = d - (lm.group === 'district' ? 4 : 0);
              if (!bestTarget || score < bestTarget.score) {
                bestTarget = { x: lm.x, z: lm.z, score };
              }
            }
          }
        }

        if (bestTarget) {
          setMapOpen(false);
          onSelectCoordinates(bestTarget.x, bestTarget.z);
        }
      }
    }
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.16 : 0.86;
    viewRef.current.targetZoom = Math.max(
      0.075,
      Math.min(8.5, viewRef.current.targetZoom * factor),
    );
    mapDirtyRef.current = true;
  };

  const vantages = allWorldSnapRef.current?.districtVantages ?? FALLBACK_VANTAGES;

  if (!mapOpen) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 select-none">
        <div className="pointer-events-auto fixed top-[max(env(safe-area-inset-top),6px)] left-[max(calc(env(safe-area-inset-left)*0.18),4px)]">
          <button
            type="button"
            onClick={() => setMapOpen(true)}
            aria-label="Open map"
            className="relative h-[60px] w-[60px] sm:h-[68px] sm:w-[68px] md:h-[78px] md:w-[78px] rounded-full overflow-hidden border border-white/35 bg-neutral-900/30 shadow-[0_4px_14px_rgba(0,0,0,0.45)] transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <canvas ref={miniCanvasRef} className="block h-full w-full grayscale-[0.72] contrast-110 opacity-90" />
          </button>
          <div className="pointer-events-none absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 border-r-[2px] border-b-[2px] border-white/90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]" />
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-30 select-none bg-slate-950/38">
      <canvas
        ref={fullCanvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        onWheel={handleCanvasWheel}
        className="block h-full w-full touch-none cursor-grab active:cursor-grabbing"
      />

      <div className="pointer-events-auto fixed bottom-4 left-1/2 z-40 -translate-x-1/2 flex flex-wrap items-center justify-center gap-1.5 rounded-lg border border-white/20 bg-slate-950/92 p-1.5 shadow-xl pb-safe">
        {vantages.map((v) => {
          const activeCity = allWorldSnapRef.current?.cityId;
          const vantageMeta = WORLD_VANTAGES.find((w) => w.id === v.id);
          const targetCityId = vantageMeta?.cityId ?? v.id;
          const needsCitySwap =
            Boolean(onSelectCity) &&
            activeCity === 'garage' &&
            targetCityId !== 'garage';
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => {
                setMapOpen(false);
                if (needsCitySwap && onSelectCity) {
                  onSelectCity(v.id);
                } else if (vantageMeta?.zoneId) {
                  onSelectZone(vantageMeta.zoneId);
                } else if (vantageMeta) {
                  onSelectCoordinates(vantageMeta.x, vantageMeta.z);
                } else {
                  onSelectCoordinates(v.x, v.z);
                }
              }}
              className="flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-500/30 active:scale-95"
            >
              <MapPin className="h-3.5 w-3.5 text-sky-400" />
              {v.label}
            </button>
          );
        })}
      </div>

      <div className="pointer-events-auto fixed top-3 right-3 z-40 flex flex-col items-center gap-2.5 pt-safe sm:top-4 sm:right-4">
        <button
          type="button"
          onClick={() => setMapOpen(false)}
          aria-label="Close map"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-900/70 text-white border border-white/20 shadow-lg transition-transform hover:bg-slate-800 active:scale-95"
        >
          <X className="h-6 w-6 stroke-[2.5]" />
        </button>

        <button
          type="button"
          onClick={handleRecenterOnPlayer}
          aria-label="Center map on camera"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/70 text-white border border-white/20 shadow-lg transition-transform hover:bg-slate-800 active:scale-95"
        >
          <Crosshair className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => {
            viewRef.current.targetZoom = Math.min(8.5, viewRef.current.targetZoom * 1.3);
            mapDirtyRef.current = true;
          }}
          aria-label="Zoom in map"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/70 text-white border border-white/20 shadow-lg transition-transform hover:bg-slate-800 active:scale-95"
        >
          <Plus className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => {
            viewRef.current.targetZoom = Math.max(0.075, viewRef.current.targetZoom * 0.77);
            mapDirtyRef.current = true;
          }}
          aria-label="Zoom out map"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/70 text-white border border-white/20 shadow-lg transition-transform hover:bg-slate-800 active:scale-95"
        >
          <Minus className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
};
