import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  Crosshair,
  Eye,
  EyeOff,
  Flag,
  Fuel,
  Gamepad2,
  Home,
  Minus,
  Navigation,
  Palmtree,
  Plus,
  Store,
  Trophy,
  Wrench,
  X,
} from 'lucide-react';
import type { CameraPose, OpenWorldEngine, WorldStats } from '../world/OpenWorldEngine';
import { WORLD_HALF_EXTENT, type WorldZoneId } from '../world/worldLayout';
import {
  bakeWorldMapCanvas,
  drawMapIconBadge,
  drawPlayerArrow,
  MAP_CANVAS_SIZE,
  WORLD_MAP_LOCATIONS,
  worldToMapPx,
  type MapPinCategory,
  type WorldMapLocation,
} from '../world/worldMapRenderer';

interface WorldMapHudProps {
  engineRef: React.RefObject<OpenWorldEngine | null>;
  stats: WorldStats;
  onSelectZone: (zone: WorldZoneId) => void;
  onSelectCoordinates: (x: number, z: number) => void;
  onReturnToGarage?: () => void;
}

const DEFAULT_CAM_POSE: CameraPose = {
  x: -180,
  z: 178,
  camX: -195,
  camZ: 134,
  yaw: Math.atan2(15, -44),
};

function CategoryBadgeIcon({ category }: { category: MapPinCategory }) {
  const cls = 'h-3 w-3 text-white';
  switch (category) {
    case 'fuel':
      return <Fuel className={cls} />;
    case 'garage':
      return <Wrench className={cls} />;
    case 'race':
      return <Flag className={cls} />;
    case 'football':
      return <Trophy className={cls} />;
    case 'island':
      return <Palmtree className={cls} />;
    case 'village':
      return <Home className={cls} />;
    case 'gaming':
      return <Gamepad2 className={cls} />;
    case 'district':
      return <Store className={cls} />;
    case 'tower':
    case 'city':
    default:
      return <Building2 className={cls} />;
  }
}

export const WorldMapHud: React.FC<WorldMapHudProps> = ({
  engineRef,
  stats,
  onSelectZone,
  onSelectCoordinates,
}) => {
  const [mapOpen, setMapOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hiddenIds, setHiddenIds] = useState<Record<string, boolean>>({});

  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bakedMapRef = useRef<HTMLCanvasElement | null>(null);

  // Fullscreen map camera state (smoothed target pan & zoom)
  const viewRef = useRef({
    centerX: -178,
    centerZ: 190,
    targetCenterX: -178,
    targetCenterZ: 190,
    zoom: 1.0,
    targetZoom: 1.0,
    dragging: false,
  });

  const hiddenIdsRef = useRef(hiddenIds);
  hiddenIdsRef.current = hiddenIds;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  // Bake the offscreen 2048x2048 real-world map on mount & re-bake with OpenWorld state streets/buildings once loaded
  useEffect(() => {
    const data = engineRef.current?.getOpenWorldMapData() ?? null;
    bakedMapRef.current = bakeWorldMapCanvas(data);
  }, [stats.loaded, engineRef]);

  // Keyboard shortcuts: M toggles map, Escape closes map (ignored while typing)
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

  // Helper: smooth scroll full map so chosen world coordinate sits cleanly centered in visible map space
  const scrollFullMapTo = useCallback((worldX: number, worldZ: number, zoom?: number) => {
    const v = viewRef.current;
    v.targetCenterX = Math.max(-WORLD_HALF_EXTENT, Math.min(WORLD_HALF_EXTENT, worldX));
    v.targetCenterZ = Math.max(-WORLD_HALF_EXTENT, Math.min(WORLD_HALF_EXTENT, worldZ));
    if (typeof zoom === 'number') {
      v.targetZoom = Math.max(0.12, Math.min(6.5, zoom));
    }
  }, []);

  // When opening the fullscreen map, center smoothly on the live 3D camera location
  useEffect(() => {
    if (!mapOpen) return;
    const pose: CameraPose = { ...DEFAULT_CAM_POSE };
    engineRef.current?.getCameraPose(pose);
    const v = viewRef.current;
    v.centerX = pose.x;
    v.centerZ = pose.z;
    v.targetCenterX = pose.x;
    v.targetCenterZ = pose.z;
    v.zoom = 1.05;
    v.targetZoom = 1.05;
  }, [mapOpen, engineRef]);

  // Circular Radar Minimap 60fps loop (runs ONLY while mapOpen is false)
  useEffect(() => {
    if (mapOpen) return;
    let rafId = 0;
    const pose: CameraPose = { ...DEFAULT_CAM_POSE };

    const drawRadar = () => {
      const canvas = miniCanvasRef.current;
      const mapSheet = bakedMapRef.current;
      if (canvas && mapSheet) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
          engineRef.current?.getCameraPose(pose);

          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, cssW, cssH);

          const cx = cssW * 0.5;
          const cy = cssH * 0.5;
          const radius = Math.min(cx, cy);

          // Clip strictly inside circular disc
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.clip();

          // Translucent grey/charcoal radar backing matching IMG_6003
          ctx.fillStyle = 'rgba(28, 32, 38, 0.56)';
          ctx.fillRect(0, 0, cssW, cssH);

          // Map scale: ~185m radius visible inside the circular radar
          const pxPerMeter = radius / 185;
          const sheetScale = (pxPerMeter * (WORLD_HALF_EXTENT * 2)) / MAP_CANVAS_SIZE;
          const focusPxX = worldToMapPx(pose.x);
          const focusPxY = worldToMapPx(pose.z);

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(-pose.yaw);
          ctx.scale(sheetScale, sheetScale);
          ctx.drawImage(mapSheet, -focusPxX, -focusPxY);
          ctx.restore();

          // Project live traffic dots & POI badges in rotated radar frame
          const cosY = Math.cos(-pose.yaw);
          const sinY = Math.sin(-pose.yaw);
          const traffic = engineRef.current?.getTrafficPositions() ?? [];
          for (let i = 0; i < traffic.length; i++) {
            const t = traffic[i];
            const dx = (t.x - pose.x) * pxPerMeter;
            const dy = (t.z - pose.z) * pxPerMeter;
            const rx = dx * cosY - dy * sinY;
            const ry = dx * sinY + dy * cosY;
            if (rx * rx + ry * ry <= (radius - 4) * (radius - 4)) {
              ctx.beginPath();
              ctx.arc(cx + rx, cy + ry, 2.3, 0, Math.PI * 2);
              ctx.fillStyle = t.isPolice ? '#38bdf8' : '#fde047';
              ctx.fill();
            }
          }

          // Upright POI badges around the circular radar
          const hidden = hiddenIdsRef.current;
          for (let i = 0; i < WORLD_MAP_LOCATIONS.length; i++) {
            const loc = WORLD_MAP_LOCATIONS[i];
            if (hidden[loc.id]) continue;
            const dx = (loc.x - pose.x) * pxPerMeter;
            const dy = (loc.z - pose.z) * pxPerMeter;
            const rx = dx * cosY - dy * sinY;
            const ry = dx * sinY + dy * cosY;
            const dist = Math.hypot(rx, ry);
            if (dist > radius - 4) {
              if (Math.hypot(loc.x - pose.x, loc.z - pose.z) > 1200) continue;
              const clampScale = (radius - 9) / Math.max(dist, 1);
              drawMapIconBadge(
                ctx,
                loc.category,
                cx + rx * clampScale,
                cy + ry * clampScale,
                6.5,
                loc.color,
              );
            } else {
              drawMapIconBadge(ctx, loc.category, cx + rx, cy + ry, 7.5, loc.color);
            }
          }

          // Center directional chevron arrow pointing UP
          drawPlayerArrow(ctx, cx, cy, 0, 8.5);

          ctx.restore();

          // Rotating North "N" compass pill on the outer circular rim (outside clip)
          const northAngle = -pose.yaw - Math.PI * 0.5;
          const nx = cx + Math.cos(northAngle) * (radius - 3);
          const ny = cy + Math.sin(northAngle) * (radius - 3);
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.beginPath();
          ctx.arc(nx, ny, 7.2, 0, Math.PI * 2);
          ctx.fillStyle = '#0f172a';
          ctx.fill();
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
          ctx.fillStyle = '#facc15';
          ctx.font = '800 8px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('N', nx, ny + 0.5);
          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(drawRadar);
    };

    rafId = requestAnimationFrame(drawRadar);
    return () => cancelAnimationFrame(rafId);
  }, [mapOpen, engineRef]);

  // Fullscreen Map 60fps loop (runs ONLY while mapOpen is true)
  useEffect(() => {
    if (!mapOpen) return;
    let rafId = 0;
    const pose: CameraPose = { ...DEFAULT_CAM_POSE };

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
        }

        const v = viewRef.current;
        if (!v.dragging) {
          v.centerX += (v.targetCenterX - v.centerX) * 0.16;
          v.centerZ += (v.targetCenterZ - v.centerZ) * 0.16;
        }
        v.zoom += (v.targetZoom - v.zoom) * 0.18;

        const ctx = canvas.getContext('2d');
        if (ctx) {
          engineRef.current?.getCameraPose(pose);

          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, cssW, cssH);

          // Leave subtle space for the left POI column so focused places sit centered cleanly
          const leftPanelReserve = cssW >= 640 ? 196 : 164;
          const originX = leftPanelReserve + (cssW - leftPanelReserve) * 0.5;
          const originY = cssH * 0.5;

          const basePxPerMeter = Math.min(cssW - leftPanelReserve, cssH) / 2800;
          const pxPerMeter = basePxPerMeter * v.zoom;
          const sheetScale = (pxPerMeter * (WORLD_HALF_EXTENT * 2)) / MAP_CANVAS_SIZE;

          const focusPxX = worldToMapPx(v.centerX);
          const focusPxY = worldToMapPx(v.centerZ);

          // Draw real-world roads, houses, buildings, ocean, island, and Seattle Circuit
          ctx.save();
          ctx.translate(originX, originY);
          ctx.scale(sheetScale, sheetScale);
          ctx.drawImage(mapSheet, -focusPxX, -focusPxY);
          ctx.restore();

          // Draw subtle navigation crosshair centered on player camera spot (like IMG_6004)
          const camScreenX = originX + (pose.x - v.centerX) * pxPerMeter;
          const camScreenY = originY + (pose.z - v.centerZ) * pxPerMeter;

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(camScreenX, 0);
          ctx.lineTo(camScreenX, cssH);
          ctx.moveTo(0, camScreenY);
          ctx.lineTo(cssW, camScreenY);
          ctx.stroke();

          // Draw all visible POI circular badges with crisp compact white names when zoomed
          const hidden = hiddenIdsRef.current;
          const activeSel = selectedIdRef.current;
          ctx.font = '600 10px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';

          for (let i = 0; i < WORLD_MAP_LOCATIONS.length; i++) {
            const loc = WORLD_MAP_LOCATIONS[i];
            if (hidden[loc.id]) continue;
            const sx = originX + (loc.x - v.centerX) * pxPerMeter;
            const sy = originY + (loc.z - v.centerZ) * pxPerMeter;
            if (sx < -40 || sx > cssW + 40 || sy < -40 || sy > cssH + 40) continue;

            const isSel = activeSel === loc.id;
            const pinRadius = isSel ? 12.5 : v.zoom > 1.25 ? 10.5 : 9;
            drawMapIconBadge(ctx, loc.category, sx, sy, pinRadius, loc.color, isSel);

            if (isSel || v.zoom >= 1.15) {
              ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
              ctx.fillText(loc.label, sx + 1, sy + pinRadius + 4);
              ctx.fillStyle = isSel ? '#fde047' : '#ffffff';
              ctx.fillText(loc.label, sx, sy + pinRadius + 3);
            }
          }

          // Live traffic dots on fullscreen map
          const traffic = engineRef.current?.getTrafficPositions() ?? [];
          for (let i = 0; i < traffic.length; i++) {
            const t = traffic[i];
            const tx = originX + (t.x - v.centerX) * pxPerMeter;
            const ty = originY + (t.z - v.centerZ) * pxPerMeter;
            if (tx < -10 || tx > cssW + 10 || ty < -10 || ty > cssH + 10) continue;
            ctx.beginPath();
            ctx.arc(tx, ty, v.zoom > 1.2 ? 3.2 : 2.4, 0, Math.PI * 2);
            ctx.fillStyle = t.isPolice ? '#38bdf8' : '#fde047';
            ctx.fill();
          }

          // Draw Player/Camera directional chevron arrow at live camera focus
          drawPlayerArrow(ctx, camScreenX, camScreenY, pose.yaw, 10);

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(drawFullMap);
    };

    rafId = requestAnimationFrame(drawFullMap);
    return () => cancelAnimationFrame(rafId);
  }, [mapOpen, engineRef]);

  // Select a location from the left list or by tapping directly on a map pin
  const handleSelectLocation = useCallback(
    (loc: WorldMapLocation) => {
      setSelectedId(loc.id);
      setHiddenIds((prev) => (prev[loc.id] ? { ...prev, [loc.id]: false } : prev));
      scrollFullMapTo(loc.x, loc.z, loc.targetZoom ?? 1.85);
      if (loc.zoneId) {
        onSelectZone(loc.zoneId);
      } else {
        onSelectCoordinates(loc.x, loc.z);
      }
    },
    [scrollFullMapTo, onSelectZone, onSelectCoordinates],
  );

  // Recenter map onto current live camera position
  const handleRecenterOnPlayer = useCallback(() => {
    const pose: CameraPose = { ...DEFAULT_CAM_POSE };
    engineRef.current?.getCameraPose(pose);
    setSelectedId(null);
    scrollFullMapTo(pose.x, pose.z, 1.35);
  }, [engineRef, scrollFullMapTo]);

  const toggleVisibility = useCallback((id: string) => {
    setHiddenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const allHidden = WORLD_MAP_LOCATIONS.every((l) => hiddenIds[l.id]);
  const handleToggleAll = useCallback(() => {
    if (allHidden) {
      setHiddenIds({});
    } else {
      const next: Record<string, boolean> = {};
      WORLD_MAP_LOCATIONS.forEach((l) => {
        next[l.id] = true;
      });
      setHiddenIds(next);
    }
  }, [allHidden]);

  // Pointer drag, pinch zoom, wheel zoom & direct pin tap on fullscreen canvas
  const dragStateRef = useRef<{
    activePointers: Map<number, { x: number; y: number }>;
    lastPanX: number;
    lastPanY: number;
    startTapX: number;
    startTapY: number;
    moved: boolean;
    lastPinchDist: number | null;
  }>({
    activePointers: new Map(),
    lastPanX: 0,
    lastPanY: 0,
    startTapX: 0,
    startTapY: 0,
    moved: false,
    lastPinchDist: null,
  });

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const ds = dragStateRef.current;
    ds.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    ds.lastPanX = e.clientX;
    ds.lastPanY = e.clientY;
    ds.startTapX = e.clientX;
    ds.startTapY = e.clientY;
    ds.moved = false;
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
    const leftPanelReserve = cssW >= 640 ? 196 : 164;
    const basePxPerMeter = Math.min(cssW - leftPanelReserve, cssH) / 2800;

    if (ds.activePointers.size === 2) {
      const pts = Array.from(ds.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (ds.lastPinchDist && ds.lastPinchDist > 4) {
        const factor = dist / ds.lastPinchDist;
        viewRef.current.targetZoom = Math.max(
          0.12,
          Math.min(6.5, viewRef.current.targetZoom * factor),
        );
      }
      ds.lastPinchDist = dist;
      ds.moved = true;
      return;
    }

    const dx = e.clientX - ds.lastPanX;
    const dy = e.clientY - ds.lastPanY;
    if (Math.hypot(e.clientX - ds.startTapX, e.clientY - ds.startTapY) > 6) {
      ds.moved = true;
    }
    ds.lastPanX = e.clientX;
    ds.lastPanY = e.clientY;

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
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ds = dragStateRef.current;
    ds.activePointers.delete(e.pointerId);
    if (ds.activePointers.size < 2) ds.lastPinchDist = null;
    if (ds.activePointers.size === 0) {
      viewRef.current.dragging = false;

      // Tap directly on a POI badge on the fullscreen map to scroll & go there
      if (!ds.moved && fullCanvasRef.current) {
        const rect = fullCanvasRef.current.getBoundingClientRect();
        const tapX = e.clientX - rect.left;
        const tapY = e.clientY - rect.top;
        const cssW = rect.width;
        const cssH = rect.height;
        const leftPanelReserve = cssW >= 640 ? 196 : 164;
        const originX = leftPanelReserve + (cssW - leftPanelReserve) * 0.5;
        const originY = cssH * 0.5;
        const basePxPerMeter = Math.min(cssW - leftPanelReserve, cssH) / 2800;
        const pxPerMeter = basePxPerMeter * viewRef.current.zoom;

        let nearest: WorldMapLocation | null = null;
        let bestDist = 24;
        for (const loc of WORLD_MAP_LOCATIONS) {
          if (hiddenIds[loc.id]) continue;
          const sx = originX + (loc.x - viewRef.current.centerX) * pxPerMeter;
          const sy = originY + (loc.z - viewRef.current.centerZ) * pxPerMeter;
          const d = Math.hypot(tapX - sx, tapY - sy);
          if (d < bestDist) {
            bestDist = d;
            nearest = loc;
          }
        }
        if (nearest) {
          handleSelectLocation(nearest);
        }
      }
    }
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.16 : 0.86;
    viewRef.current.targetZoom = Math.max(
      0.12,
      Math.min(6.5, viewRef.current.targetZoom * factor),
    );
  };

  if (!mapOpen) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 select-none">
        {/* Top-Left Circular Radar Minimap ONLY (placed strictly on LEFT side per request) */}
        <button
          type="button"
          onClick={() => setMapOpen(true)}
          aria-label="Open world map"
          className="pointer-events-auto fixed top-3 left-3 pt-safe sm:top-4 sm:left-4 h-[104px] w-[104px] sm:h-[120px] sm:w-[120px] rounded-full overflow-hidden border-2 border-white/40 shadow-[0_6px_24px_rgba(0,0,0,0.5)] transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-sky-400"
        >
          <canvas ref={miniCanvasRef} className="block h-full w-full" />
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-30 select-none bg-slate-950/38">
      {/* Interactive Fullscreen Real-Environment World Map */}
      <canvas
        ref={fullCanvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        onWheel={handleCanvasWheel}
        className="block h-full w-full touch-none cursor-grab active:cursor-grabbing"
      />

      {/* Left Vertical Column matching IMG_6004: HIDE ALL, MY VIEW, and arranged white-label rows */}
      <div className="pointer-events-auto fixed top-2.5 bottom-2.5 left-2.5 z-40 flex w-[166px] sm:w-[196px] flex-col gap-1 pt-safe pb-safe">
        <button
          type="button"
          onClick={handleToggleAll}
          className="flex h-8 shrink-0 items-center justify-center gap-1.5 rounded bg-sky-600/95 px-2 text-xs font-bold tracking-wider text-white shadow transition-colors hover:bg-sky-500 active:scale-[0.98]"
        >
          {allHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          <span>{allHidden ? 'SHOW ALL' : 'HIDE ALL'}</span>
        </button>

        <button
          type="button"
          onClick={handleRecenterOnPlayer}
          className="flex h-7 shrink-0 items-center gap-2 rounded bg-amber-400/95 px-2.5 text-[11px] font-bold tracking-wider text-slate-950 shadow transition-colors hover:bg-amber-300 active:scale-[0.98]"
        >
          <Navigation className="h-3 w-3 fill-slate-950" />
          <span>PLAYER</span>
        </button>

        <div className="flex-1 overflow-y-auto pr-0.5 space-y-1 no-scrollbar">
          {WORLD_MAP_LOCATIONS.map((loc) => {
            const isHidden = Boolean(hiddenIds[loc.id]);
            const isSelected = selectedId === loc.id;
            return (
              <div key={loc.id} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => toggleVisibility(loc.id)}
                  aria-label={isHidden ? `Show ${loc.label}` : `Hide ${loc.label}`}
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded border transition-colors ${
                    isHidden
                      ? 'border-white/10 bg-slate-900/45 text-slate-500'
                      : 'border-white/15 bg-slate-900/80 text-white hover:bg-slate-800'
                  }`}
                >
                  {isHidden ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectLocation(loc)}
                  className={`flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded border px-1.5 text-left transition-colors active:scale-[0.98] ${
                    isSelected
                      ? 'border-amber-300 bg-slate-800/95 text-amber-200'
                      : 'border-white/10 bg-slate-900/75 text-white hover:bg-slate-800/90'
                  } ${isHidden ? 'opacity-55' : ''}`}
                >
                  <span
                    className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-white/80"
                    style={{ backgroundColor: loc.color }}
                  >
                    <CategoryBadgeIcon category={loc.category} />
                  </span>
                  <span className="truncate text-[10.5px] font-semibold tracking-wide text-white">
                    {loc.label}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Top-Right Close (X), Center Pin & Zoom Controls matching IMG_6004 */}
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
            viewRef.current.targetZoom = Math.min(6.5, viewRef.current.targetZoom * 1.3);
          }}
          aria-label="Zoom in map"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/70 text-white border border-white/20 shadow-lg transition-transform hover:bg-slate-800 active:scale-95"
        >
          <Plus className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => {
            viewRef.current.targetZoom = Math.max(0.12, viewRef.current.targetZoom * 0.77);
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
