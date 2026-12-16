import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  Crosshair,
  Eye,
  EyeOff,
  Flag,
  Fuel,
  Gamepad2,
  Globe,
  Home,
  Loader2,
  Minus,
  Navigation,
  Palmtree,
  Plus,
  Search,
  Store,
  Trophy,
  Wrench,
  X,
} from 'lucide-react';
import type { CameraPose, OpenWorldEngine, WorldStats } from '../world/OpenWorldEngine';
import {
  searchOpenGeoWorldCities,
  WORLD_CITY_DIRECTORY,
  type OpenGeoWorldCityEntry,
} from '../world/openGeoWorldTiles';
import { WORLD_HALF_EXTENT, type WorldZoneId } from '../world/worldLayout';
import {
  bakeWorldMapCanvas,
  buildWorldMapLocations,
  drawMapIconBadge,
  drawPlayerArrow,
  ensureSfMapBaseLoaded,
  MAP_CANVAS_SIZE,
  WORLD_MAP_LOCATIONS,
  worldToMapPx,
  type MapPinCategory,
  type WorldMapLocation,
} from '../world/worldMapRenderer';

type WorldRegionFilter = 'ALL' | 'USA' | 'NIGERIA' | 'EUROPE' | 'ASIA' | 'AFRICA';

const WORLD_REGION_CHIPS: ReadonlyArray<{ id: WorldRegionFilter; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'USA', label: 'USA' },
  { id: 'NIGERIA', label: 'Nigeria' },
  { id: 'EUROPE', label: 'Europe' },
  { id: 'ASIA', label: 'Asia' },
  { id: 'AFRICA', label: 'Africa' },
];

function matchesRegionFilter(
  city: OpenGeoWorldCityEntry,
  filter: WorldRegionFilter,
): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'USA') return city.country === 'United States';
  if (filter === 'NIGERIA') return city.country === 'Nigeria';
  if (filter === 'EUROPE') return city.region === 'Europe';
  if (filter === 'ASIA') return city.region === 'Asia';
  if (filter === 'AFRICA') return city.region === 'Africa';
  return true;
}

interface WorldMapHudProps {
  engineRef: React.RefObject<OpenWorldEngine | null>;
  stats: WorldStats;
  onSelectZone: (zone: WorldZoneId) => void;
  onSelectCoordinates: (x: number, z: number) => void;
  onSelectWorldCity: (
    city: OpenGeoWorldCityEntry,
  ) => Promise<{ x: number; z: number; cityName: string } | null>;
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
  onSelectWorldCity,
}) => {
  const [mapOpen, setMapOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<'locations' | 'world'>('locations');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hiddenIds, setHiddenIds] = useState<Record<string, boolean>>({});
  const [mapLocations, setMapLocations] = useState<WorldMapLocation[]>([...WORLD_MAP_LOCATIONS]);

  const [cityQuery, setCityQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<WorldRegionFilter>('ALL');
  const [cityResults, setCityResults] = useState<OpenGeoWorldCityEntry[]>([
    ...WORLD_CITY_DIRECTORY,
  ]);
  const [searchingCities, setSearchingCities] = useState(false);
  const [streamingCityName, setStreamingCityName] = useState<string | null>(null);
  const [sfMapTick, setSfMapTick] = useState(0);

  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bakedMapRef = useRef<HTMLCanvasElement | null>(null);
  const mapDirtyRef = useRef(true);
  const locationsRef = useRef<WorldMapLocation[]>(mapLocations);
  locationsRef.current = mapLocations;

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

  useEffect(() => {
    ensureSfMapBaseLoaded(() => setSfMapTick((t) => t + 1));
  }, []);

  // Bake & refresh joined 2048x2048 world map + dynamic pins incrementally
  useEffect(() => {
    const data = engineRef.current?.getOpenWorldMapData() ?? null;
    bakedMapRef.current = bakeWorldMapCanvas(data);
    setMapLocations(buildWorldMapLocations(data?.ogwSectors));
    mapDirtyRef.current = true;
  }, [stats.loaded, stats.mapRevision, sfMapTick, engineRef]);

  // Instant local region filtering + debounced abortable Nominatim global city search
  useEffect(() => {
    let active = true;
    const trimmed = cityQuery.trim();
    const regionBase = WORLD_CITY_DIRECTORY.filter((c) =>
      matchesRegionFilter(c, regionFilter),
    );
    if (!trimmed) {
      setCityResults(regionBase);
      setSearchingCities(false);
      return;
    }

    const qLower = trimmed.toLowerCase();
    const immediateLocal = regionBase.filter(
      (c) =>
        c.name.toLowerCase().includes(qLower) ||
        c.country.toLowerCase().includes(qLower) ||
        c.region.toLowerCase().includes(qLower),
    );
    setCityResults(immediateLocal);
    setSearchingCities(true);

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchOpenGeoWorldCities(trimmed, controller.signal)
        .then((res) => {
          if (!active) return;
          const filtered =
            regionFilter === 'ALL'
              ? res
              : res.filter(
                  (c) =>
                    matchesRegionFilter(c, regionFilter) ||
                    c.id.startsWith('nom_'),
                );
          setCityResults(filtered.length > 0 ? filtered : immediateLocal);
          setSearchingCities(false);
        })
        .catch(() => {
          if (active) setSearchingCities(false);
        });
    }, 240);

    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [cityQuery, regionFilter]);

  // Keyboard shortcuts: M toggles map, Escape closes map (ignored while typing in search)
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
      v.targetZoom = Math.max(0.075, Math.min(8.5, zoom));
    }
    mapDirtyRef.current = true;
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
    v.zoom = 0.85;
    v.targetZoom = 0.85;
    mapDirtyRef.current = true;
  }, [mapOpen, engineRef]);

  // Circular Radar Minimap 60fps loop (runs ONLY while mapOpen is false)
  useEffect(() => {
    if (mapOpen) return;
    let rafId = 0;
    const pose: CameraPose = { ...DEFAULT_CAM_POSE };

    let lastRadarDrawMs = 0;
    let lastDrawnX = NaN;
    let lastDrawnZ = NaN;
    let lastDrawnYaw = NaN;
    let lastTrafficCount = -1;

    const isMobile =
      typeof navigator !== 'undefined' &&
      (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth < 820);

    const drawRadar = (nowMs: number) => {
      const elapsed = nowMs - lastRadarDrawMs;
      if (elapsed < 42) {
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
      const traffic = engineRef.current?.getTrafficPositions() ?? [];
      const trafficChanged = traffic.length !== lastTrafficCount;

      if (!moved && !turned && !trafficChanged && elapsed < 320) {
        rafId = requestAnimationFrame(drawRadar);
        return;
      }

      lastRadarDrawMs = nowMs;
      lastDrawnX = pose.x;
      lastDrawnZ = pose.z;
      lastDrawnYaw = pose.yaw;
      lastTrafficCount = traffic.length;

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

          // Clip strictly inside circular disc
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.clip();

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
          const locs = locationsRef.current;
          for (let i = 0; i < locs.length; i++) {
            const loc = locs[i];
            if (hidden[loc.id]) continue;
            const dx = (loc.x - pose.x) * pxPerMeter;
            const dy = (loc.z - pose.z) * pxPerMeter;
            const rx = dx * cosY - dy * sinY;
            const ry = dx * sinY + dy * cosY;
            const dist = Math.hypot(rx, ry);
            if (dist > radius - 4) {
              if (Math.hypot(loc.x - pose.x, loc.z - pose.z) > 1200) continue;
              const clampScale = (radius - 7) / Math.max(dist, 1);
              drawMapIconBadge(
                ctx,
                loc.category,
                cx + rx * clampScale,
                cy + ry * clampScale,
                4.8,
                loc.color,
              );
            } else {
              drawMapIconBadge(ctx, loc.category, cx + rx, cy + ry, 5.4, loc.color);
            }
          }

          // Center directional chevron arrow pointing UP
          drawPlayerArrow(ctx, cx, cy, 0, 6.8);

          ctx.restore();

          // Rotating North "N" compass pill on the outer circular rim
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

  // Fullscreen Map smart loop (redraws only when camera/pan/zoom/pins move)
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
    let lastSel: string | null = null;
    let lastHidden = hiddenIdsRef.current;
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

        const activeSel = selectedIdRef.current;
        const hidden = hiddenIdsRef.current;
        const viewChanged =
          mapDirtyRef.current ||
          v.dragging ||
          Math.abs(v.centerX - lastCx) > 0.05 ||
          Math.abs(v.centerZ - lastCz) > 0.05 ||
          Math.abs(v.zoom - lastZoom) > 0.0004 ||
          Math.abs(pose.x - lastPx) > 0.1 ||
          Math.abs(pose.z - lastPz) > 0.1 ||
          Math.abs(pose.yaw - lastPyaw) > 0.01 ||
          activeSel !== lastSel ||
          hidden !== lastHidden ||
          mapSheet !== lastSheet;

        if (viewChanged) {
          mapDirtyRef.current = false;
          lastCx = v.centerX;
          lastCz = v.centerZ;
          lastZoom = v.zoom;
          lastPx = pose.x;
          lastPz = pose.z;
          lastPyaw = pose.yaw;
          lastSel = activeSel;
          lastHidden = hidden;
          lastSheet = mapSheet;

          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.scale(dpr, dpr);
            ctx.clearRect(0, 0, cssW, cssH);

            // Leave space for the left joined map + World Cities column
            const leftPanelReserve = cssW >= 640 ? 228 : 178;
            const originX = leftPanelReserve + (cssW - leftPanelReserve) * 0.5;
            const originY = cssH * 0.5;

            const basePxPerMeter = Math.min(cssW - leftPanelReserve, cssH) / 4800;
            const pxPerMeter = basePxPerMeter * v.zoom;
            const sheetScale = (pxPerMeter * (WORLD_HALF_EXTENT * 2)) / MAP_CANVAS_SIZE;

            const focusPxX = worldToMapPx(v.centerX);
            const focusPxY = worldToMapPx(v.centerZ);

            // Draw joined continent: 1:1 SF + Bay Bridge + Davis + Metro GP + World Cities + Districts
            ctx.save();
            ctx.translate(originX, originY);
            ctx.scale(sheetScale, sheetScale);
            ctx.drawImage(mapSheet, -focusPxX, -focusPxY);
            ctx.restore();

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

            const locs = locationsRef.current;
            ctx.font = '600 10px system-ui, -apple-system, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';

            for (let i = 0; i < locs.length; i++) {
              const loc = locs[i];
              if (hidden[loc.id]) continue;
              const sx = originX + (loc.x - v.centerX) * pxPerMeter;
              const sy = originY + (loc.z - v.centerZ) * pxPerMeter;
              if (sx < -40 || sx > cssW + 40 || sy < -40 || sy > cssH + 40) continue;

              const isSel = activeSel === loc.id;
              const pinRadius = isSel ? 12.5 : v.zoom > 1.25 ? 10.5 : 9;
              drawMapIconBadge(ctx, loc.category, sx, sy, pinRadius, loc.color, isSel);

              if (isSel || v.zoom >= 0.8 || loc.ogwSectorId || loc.zoneId === 'sf_downtown' || loc.zoneId === 'sf_golden_gate' || loc.zoneId === 'metro_gp_circuit') {
                ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
                ctx.fillText(loc.label, sx + 1, sy + pinRadius + 4);
                ctx.fillStyle = isSel ? '#fde047' : '#ffffff';
                ctx.fillText(loc.label, sx, sy + pinRadius + 3);
              }
            }

            // Player directional chevron arrow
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

  // Select any World City from the directory or live search
  const handleSelectGlobalCity = useCallback(
    async (city: OpenGeoWorldCityEntry) => {
      setStreamingCityName(city.name);
      try {
        const res = await onSelectWorldCity(city);
        if (res) {
          const targetSectorId = city.sectorId ?? 'ogw_global';
          setSelectedId(`ogw_pin_${targetSectorId}`);
          scrollFullMapTo(res.x, res.z, 2.0);
        }
      } finally {
        setStreamingCityName(null);
      }
    },
    [onSelectWorldCity, scrollFullMapTo],
  );

  // Select a location from the left list or by tapping directly on a map pin
  const handleSelectLocation = useCallback(
    (loc: WorldMapLocation) => {
      setSelectedId(loc.id);
      setHiddenIds((prev) => (prev[loc.id] ? { ...prev, [loc.id]: false } : prev));
      scrollFullMapTo(loc.x, loc.z, loc.targetZoom ?? 1.85);
      if (loc.ogwSectorId) {
        const cityMatch = WORLD_CITY_DIRECTORY.find((c) => c.sectorId === loc.ogwSectorId);
        if (cityMatch) {
          void handleSelectGlobalCity(cityMatch);
          return;
        }
      }
      if (loc.zoneId) {
        onSelectZone(loc.zoneId);
      } else {
        onSelectCoordinates(loc.x, loc.z);
      }
    },
    [scrollFullMapTo, handleSelectGlobalCity, onSelectZone, onSelectCoordinates],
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

  const allHidden = mapLocations.every((l) => hiddenIds[l.id]);
  const handleToggleAll = useCallback(() => {
    if (allHidden) {
      setHiddenIds({});
    } else {
      const next: Record<string, boolean> = {};
      locationsRef.current.forEach((l) => {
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
    const leftPanelReserve = cssW >= 640 ? 228 : 178;
    const basePxPerMeter = Math.min(cssW - leftPanelReserve, cssH) / 4800;

    if (ds.activePointers.size === 2) {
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
      ds.moved = true;
      mapDirtyRef.current = true;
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
    mapDirtyRef.current = true;
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ds = dragStateRef.current;
    ds.activePointers.delete(e.pointerId);
    if (ds.activePointers.size < 2) ds.lastPinchDist = null;
    if (ds.activePointers.size === 0) {
      viewRef.current.dragging = false;

      if (!ds.moved && fullCanvasRef.current) {
        const rect = fullCanvasRef.current.getBoundingClientRect();
        const tapX = e.clientX - rect.left;
        const tapY = e.clientY - rect.top;
        const cssW = rect.width;
        const cssH = rect.height;
        const leftPanelReserve = cssW >= 640 ? 228 : 178;
        const originX = leftPanelReserve + (cssW - leftPanelReserve) * 0.5;
        const originY = cssH * 0.5;
        const basePxPerMeter = Math.min(cssW - leftPanelReserve, cssH) / 4800;
        const pxPerMeter = basePxPerMeter * viewRef.current.zoom;

        let nearest: WorldMapLocation | null = null;
        let bestDist = 24;
        for (const loc of locationsRef.current) {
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
      0.075,
      Math.min(8.5, viewRef.current.targetZoom * factor),
    );
    mapDirtyRef.current = true;
  };

  if (!mapOpen) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 select-none">
        {/* Top-Left Compact Circular Radar Minimap with corner bracket */}
        <div className="pointer-events-auto fixed top-[max(env(safe-area-inset-top),6px)] left-[max(env(safe-area-inset-left),10px)]">
          <button
            type="button"
            onClick={() => setMapOpen(true)}
            aria-label="Open world map"
            className="relative h-[60px] w-[60px] sm:h-[68px] sm:w-[68px] md:h-[78px] md:w-[78px] rounded-full overflow-hidden border border-white/35 bg-neutral-900/30 shadow-[0_4px_14px_rgba(0,0,0,0.45)] transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <canvas ref={miniCanvasRef} className="block h-full w-full grayscale-[0.72] contrast-110 opacity-90" />
          </button>
          {/* Crisp bottom-right corner bracket: ⌟ */}
          <div className="pointer-events-none absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 border-r-[2px] border-b-[2px] border-white/90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]" />
        </div>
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

      {/* Left Vertical Column: Map Controls + Mode Switch (ALL MAP / WORLD CITIES) */}
      <div className="pointer-events-auto fixed top-2.5 bottom-2.5 left-2.5 z-40 flex w-[178px] sm:w-[228px] flex-col gap-1 pt-safe pb-safe">
        <div className="flex gap-1">
          <button
            type="button"
            onClick={handleToggleAll}
            className="flex h-7 flex-1 items-center justify-center gap-1 rounded bg-sky-600/95 px-1.5 text-[10px] font-bold tracking-wider text-white shadow transition-colors hover:bg-sky-500 active:scale-[0.98]"
          >
            {allHidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            <span>{allHidden ? 'SHOW ALL' : 'HIDE ALL'}</span>
          </button>

          <button
            type="button"
            onClick={handleRecenterOnPlayer}
            className="flex h-7 items-center gap-1 rounded bg-amber-400/95 px-2 text-[10px] font-bold tracking-wider text-slate-950 shadow transition-colors hover:bg-amber-300 active:scale-[0.98]"
          >
            <Navigation className="h-3 w-3 fill-slate-950" />
            <span>PLAYER</span>
          </button>
        </div>

        {/* Mode Switcher Tabs: ALL MAP vs WORLD CITIES */}
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => setPanelTab('locations')}
            className={`flex h-7 items-center justify-center gap-1 rounded border text-[10px] font-bold tracking-wider transition-colors ${
              panelTab === 'locations'
                ? 'border-sky-400 bg-slate-800/95 text-sky-300'
                : 'border-white/15 bg-slate-900/75 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Building2 className="h-3 w-3" />
            <span>ALL MAP</span>
          </button>

          <button
            type="button"
            onClick={() => setPanelTab('world')}
            className={`flex h-7 items-center justify-center gap-1 rounded border text-[10px] font-bold tracking-wider transition-colors ${
              panelTab === 'world'
                ? 'border-emerald-400 bg-slate-800/95 text-emerald-300'
                : 'border-white/15 bg-slate-900/75 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Globe className="h-3 w-3" />
            <span>WORLD CITIES</span>
          </button>
        </div>

        {streamingCityName && (
          <div className="flex items-center gap-1.5 rounded border border-emerald-400/40 bg-emerald-950/90 px-2 py-1 text-[10px] font-semibold text-emerald-200 shadow">
            <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
            <span className="truncate">Streaming {streamingCityName}...</span>
          </div>
        )}

        {panelTab === 'locations' ? (
          <div className="flex-1 overflow-y-auto pr-0.5 space-y-1 no-scrollbar">
            {mapLocations.map((loc) => {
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
        ) : (
          <>
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                placeholder="Search any city..."
                aria-label="Search any world city"
                className="h-8 w-full rounded border border-white/20 bg-slate-900/90 pr-7 pl-7 text-[11px] font-medium text-white placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none"
              />
              {searchingCities ? (
                <Loader2 className="absolute right-2 h-3.5 w-3.5 animate-spin text-emerald-400" />
              ) : (
                cityQuery && (
                  <button
                    type="button"
                    onClick={() => setCityQuery('')}
                    aria-label="Clear city search"
                    className="absolute right-1.5 rounded p-0.5 text-slate-400 hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )
              )}
            </div>

            <div className="flex flex-wrap gap-1">
              {WORLD_REGION_CHIPS.map((chip) => {
                const active = regionFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setRegionFilter(chip.id)}
                    className={`rounded border px-1.5 py-0.5 text-[9px] font-bold tracking-wide transition-colors ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                        : 'border-white/15 bg-slate-900/75 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-y-auto pr-0.5 space-y-1 no-scrollbar">
              {cityResults.length === 0 ? (
                <div className="rounded border border-white/10 bg-slate-900/75 px-2.5 py-2 text-[10.5px] text-slate-300">
                  {searchingCities
                    ? 'Searching world cities...'
                    : 'No matching city found. Try another city name.'}
                </div>
              ) : (
                cityResults.map((city) => (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => void handleSelectGlobalCity(city)}
                    className="flex w-full items-center gap-1.5 rounded border border-white/10 bg-slate-900/80 px-2 py-1.5 text-left transition-colors hover:border-emerald-400/50 hover:bg-slate-800/95 active:scale-[0.98]"
                  >
                    <span
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-white/80"
                      style={{ backgroundColor: city.color }}
                    >
                      <Globe className="h-2.5 w-2.5 text-white" />
                    </span>
                    <div className="min-w-0 flex-1 leading-tight">
                      <div className="truncate text-[10.5px] font-semibold text-white">
                        {city.name}
                      </div>
                      <div className="truncate text-[9px] text-slate-400">
                        {city.country}
                        {city.sectorId ? ' · Joined Map' : ' · Live Stream'}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </>
        )}
      </div>

      {/* Top-Right Close (X), Center Pin & Zoom Controls */}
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
