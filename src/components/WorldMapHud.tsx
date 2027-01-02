import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BedDouble,
  Building2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  EyeOff,
  Flag,
  Fuel,
  Home,
  Landmark,
  LocateFixed,
  MapPin,
  Minus,
  Navigation,
  Plus,
  ShoppingBag,
  Square,
  Trash2,
  Trees,
  Warehouse,
  X,
} from 'lucide-react';
import type { AllWorldMinimapSnapshot } from '../all_world/mountAllWorld';
import {
  buildRoadNavGraph,
  computeRoadRoute,
  createDefaultMapFilters,
  formatNavDistance,
  landmarkGroupToFilter,
  MAP_FILTER_ITEMS,
  trimRouteToCar,
  type ActiveMapRoute,
  type MapFilterCategory,
  type RoadNavGraph,
} from '../world/mapNavigation';
import {
  buildMetropolisMapGrid,
  CAR_WASH_FOOTPRINTS,
  GAS_STATION_FOOTPRINTS,
} from '../world/mapShapes';
import type { CameraPose, OpenWorldEngine, WorldStats } from '../world/OpenWorldEngine';
import type { OpenGeoWorldCityEntry } from '../world/openGeoWorldTiles';
import { WORLD_VANTAGES } from '../world/spawnCatalog';
import { DISTRICT_CONNECTING_ROADS, WORLD_HALF_EXTENT, type WorldZoneId } from '../world/worldLayout';
import {
  getAtlasVectorIndex,
  getCachedWorldMapAtlas,
  loadWorldMapAtlas,
} from '../world/worldAtlas';
import {
  buildVectorMapIndex,
  computeMinimapNorthAngleRad,
  computeMinimapRotationRad,
  renderVectorMapScene,
  type WorldMapVectorIndex,
} from '../world/worldMapRenderer';

const METROPOLIS_NAV_GRID = buildMetropolisMapGrid();

interface WorldMapHudProps {
  engineRef: React.RefObject<Pick<OpenWorldEngine, 'getOpenWorldMapData' | 'getCameraPose'> | null>;
  stats: WorldStats;
  onSelectZone: (zone: WorldZoneId) => void;
  onSelectCoordinates: (x: number, z: number) => void;
  onSelectWorldCity: (
    city: OpenGeoWorldCityEntry,
  ) => Promise<{ x: number; z: number; cityName: string } | null>;
  onSelectCity?: (cityOrSpawnId: string) => void;
  onReturnToGarage?: () => void;
  tvMode?: boolean;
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

const MIN_ZOOM = 0.14;
const MAX_ZOOM = 14.0;
const BASE_MAP_SPAN_M = 4800;

function renderFilterBadgeIcon(id: MapFilterCategory): React.ReactNode {
  const cls = 'h-3 w-3 text-white';
  switch (id) {
    case 'fuel':
      return <Fuel className={cls} />;
    case 'garage':
      return <Warehouse className={cls} />;
    case 'city':
      return <Building2 className={cls} />;
    case 'race':
      return <Flag className={cls} />;
    case 'hotel':
      return <BedDouble className={cls} />;
    case 'shop':
      return <ShoppingBag className={cls} />;
    case 'residential':
      return <Home className={cls} />;
    case 'civic':
      return <Landmark className={cls} />;
    case 'park':
      return <Trees className={cls} />;
    case 'buildings':
    default:
      return <Square className={cls} />;
  }
}

export const WorldMapHud: React.FC<WorldMapHudProps> = ({
  engineRef,
  stats,
  onSelectZone,
  onSelectCoordinates,
  onSelectCity,
  tvMode = false,
}) => {
  const [mapOpen, setMapOpen] = useState(false);
  const [filters, setFilters] = useState<Record<MapFilterCategory, boolean>>(() =>
    createDefaultMapFilters(),
  );
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [activeRoute, setActiveRoute] = useState<ActiveMapRoute | null>(null);
  const [remainingDistM, setRemainingDistM] = useState<number>(0);

  const [atlasVersion, setAtlasVersion] = useState(0);
  const atlasNavBuiltRef = useRef(false);
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const allWorldSnapRef = useRef<AllWorldMinimapSnapshot | null>(null);
  const vectorIndexRef = useRef<WorldMapVectorIndex | null>(null);
  const navGraphRef = useRef<RoadNavGraph | null>(null);
  const filtersRef = useRef(filters);
  const activeRouteRef = useRef<ActiveMapRoute | null>(null);
  const trimmedPtsRef = useRef<Array<[number, number]> | null>(null);
  const lastReportedDistRef = useRef<number>(-1);
  const mapDirtyRef = useRef(true);

  useEffect(() => {
    filtersRef.current = filters;
    mapDirtyRef.current = true;
  }, [filters]);

  useEffect(() => {
    activeRouteRef.current = activeRoute;
    if (!activeRoute) {
      trimmedPtsRef.current = null;
      lastReportedDistRef.current = -1;
      setRemainingDistM(0);
    } else {
      trimmedPtsRef.current = activeRoute.points;
      lastReportedDistRef.current = activeRoute.totalDistM;
      setRemainingDistM(activeRoute.totalDistM);
    }
    mapDirtyRef.current = true;
  }, [activeRoute]);

  const viewRef = useRef({
    centerX: 0,
    centerZ: 0,
    targetCenterX: 0,
    targetCenterZ: 0,
    zoom: 1.05,
    targetZoom: 1.05,
    dragging: false,
  });

  // Pre-fetch the compact unified 6-city world atlas once (cached in memory + SW)
  useEffect(() => {
    let active = true;
    const cached = getCachedWorldMapAtlas();
    if (cached) {
      vectorIndexRef.current = getAtlasVectorIndex(allWorldSnapRef.current?.landmarks);
      mapDirtyRef.current = true;
      return;
    }
    void loadWorldMapAtlas().then((loaded) => {
      if (!active || !loaded) return;
      vectorIndexRef.current = getAtlasVectorIndex(allWorldSnapRef.current?.landmarks);
      mapDirtyRef.current = true;
      setAtlasVersion((v) => v + 1);
    });
    return () => {
      active = false;
    };
  }, []);

  // Keep vector index synced with unified atlas (+ active city landmarks) without stalling boot
  useEffect(() => {
    const data = engineRef.current?.getOpenWorldMapData() ?? null;
    const snap = data?.allWorldMap ?? null;
    allWorldSnapRef.current = snap;

    const atlasIdx = getAtlasVectorIndex(snap?.landmarks);
    if (atlasIdx) {
      vectorIndexRef.current = atlasIdx;
      mapDirtyRef.current = true;
    } else if (snap) {
      vectorIndexRef.current = buildVectorMapIndex(snap);
      mapDirtyRef.current = true;
    } else {
      vectorIndexRef.current = null;
      mapDirtyRef.current = true;
    }

    // Build A* road navigation graph LAZILY only when the fullscreen map is open (eliminates boot/drive lag)
    if (!mapOpen) return;

    const atlas = getCachedWorldMapAtlas();
    if (atlas) {
      if (!atlasNavBuiltRef.current) {
        const navRoads: Array<ReadonlyArray<readonly [number, number]>> = [
          ...atlas.majorRoads,
          ...atlas.minorRoads,
          ...atlas.trackLines,
          ...CAR_WASH_FOOTPRINTS.map((cw) => [
            [cw.roadStartX, cw.roadStartZ] as const,
            [cw.roadEndX, cw.roadEndZ] as const,
            [cw.bayX, cw.bayZ] as const,
          ]),
        ];
        const navClasses: string[] = [
          ...atlas.majorRoads.map(() => 'primary'),
          ...atlas.minorRoads.map(() => 'secondary'),
          ...atlas.trackLines.map(() => 'primary'),
          ...CAR_WASH_FOOTPRINTS.map(() => 'secondary'),
        ];
        navGraphRef.current = buildRoadNavGraph(
          navRoads as Array<Array<[number, number]>>,
          navClasses,
        );
        atlasNavBuiltRef.current = true;
        mapDirtyRef.current = true;
      }
      return;
    }

    if (snap) {
      const navRoads: Array<ReadonlyArray<readonly [number, number]>> = [
        ...(snap.roads || []),
        ...DISTRICT_CONNECTING_ROADS.map((s) => s.points),
        ...METROPOLIS_NAV_GRID.roads,
        ...CAR_WASH_FOOTPRINTS.map((cw) => [
          [cw.roadStartX, cw.roadStartZ] as const,
          [cw.roadEndX, cw.roadEndZ] as const,
          [cw.bayX, cw.bayZ] as const,
        ]),
      ];
      const navClasses: string[] = [
        ...(snap.roadClasses || []),
        ...DISTRICT_CONNECTING_ROADS.map((s) => s.roadClass),
        ...METROPOLIS_NAV_GRID.roadClasses,
        ...CAR_WASH_FOOTPRINTS.map(() => 'secondary'),
      ];
      navGraphRef.current = buildRoadNavGraph(
        navRoads as Array<Array<[number, number]>>,
        navClasses,
      );
      mapDirtyRef.current = true;
    }
  }, [stats.loaded, stats.mapRevision, engineRef, mapOpen, atlasVersion]);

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
      v.targetZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
    }
    mapDirtyRef.current = true;
  }, []);

  // When opening fullscreen map, frame centered on player at a crisp city-block zoom
  useEffect(() => {
    if (!mapOpen) return;
    const pose: CameraPose = { ...DEFAULT_CAM_POSE };
    engineRef.current?.getCameraPose(pose);
    const v = viewRef.current;
    v.centerX = pose.x;
    v.centerZ = pose.z;
    v.targetCenterX = pose.x;
    v.targetCenterZ = pose.z;
    v.zoom = 1.65;
    v.targetZoom = 1.65;
    mapDirtyRef.current = true;
  }, [mapOpen, engineRef]);

  // Circular Minimap loop (runs ONLY while mapOpen is false)
  useEffect(() => {
    if (mapOpen) return;
    let rafId = 0;
    const pose: CameraPose = { ...DEFAULT_CAM_POSE };

    let lastRadarDrawMs = 0;
    let lastDrawnX = NaN;
    let lastDrawnZ = NaN;
    let lastDrawnYaw = NaN;
    let lastDrawnCarYaw = NaN;
    let lastIndexRef: WorldMapVectorIndex | null = null;
    let lastRouteRef: ActiveMapRoute | null = null;

    const isMobile =
      typeof navigator !== 'undefined' &&
      (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth < 820);
    const minRadarIntervalMs = isMobile ? 80 : 48;

    const drawRadar = (nowMs: number) => {
      const elapsed = nowMs - lastRadarDrawMs;
      if (elapsed < minRadarIntervalMs) {
        rafId = requestAnimationFrame(drawRadar);
        return;
      }

      engineRef.current?.getCameraPose(pose);
      const currentRoute = activeRouteRef.current;
      const currentIndex = vectorIndexRef.current;

      const moved =
        Math.hypot(
          pose.x - (isNaN(lastDrawnX) ? 0 : lastDrawnX),
          pose.z - (isNaN(lastDrawnZ) ? 0 : lastDrawnZ),
        ) > 0.22;
      const carHeading = pose.carYaw ?? pose.yaw;
      const turned =
        Math.abs(pose.yaw - (isNaN(lastDrawnYaw) ? 0 : lastDrawnYaw)) > 0.012 ||
        Math.abs(carHeading - (isNaN(lastDrawnCarYaw) ? 0 : lastDrawnCarYaw)) > 0.012;
      const dataChanged = currentIndex !== lastIndexRef || currentRoute !== lastRouteRef || mapDirtyRef.current;

      if (!moved && !turned && !dataChanged && elapsed < 320) {
        rafId = requestAnimationFrame(drawRadar);
        return;
      }

      lastRadarDrawMs = nowMs;
      lastDrawnX = pose.x;
      lastDrawnZ = pose.z;
      lastDrawnYaw = pose.yaw;
      lastDrawnCarYaw = carHeading;
      lastIndexRef = currentIndex;
      lastRouteRef = currentRoute;
      mapDirtyRef.current = false;

      // Trim blue GPS route live behind the car and clear upon arrival
      let drawRoutePts: Array<[number, number]> | null = null;
      if (currentRoute) {
        const trimmed = trimRouteToCar(currentRoute, pose.x, pose.z);
        if (trimmed.arrived) {
          activeRouteRef.current = null;
          trimmedPtsRef.current = null;
          lastReportedDistRef.current = -1;
          setActiveRoute(null);
          setRemainingDistM(0);
        } else {
          drawRoutePts = trimmed.points;
          trimmedPtsRef.current = trimmed.points;
          if (Math.abs(trimmed.remainingM - lastReportedDistRef.current) >= 5) {
            lastReportedDistRef.current = trimmed.remainingM;
            setRemainingDistM(trimmed.remainingM);
          }
        }
      }

      const canvas = miniCanvasRef.current;
      if (canvas) {
        const dpr = isMobile
          ? Math.min(window.devicePixelRatio || 1, 1.5)
          : Math.min(window.devicePixelRatio || 1, 2);
        const cssW = canvas.clientWidth || 78;
        const cssH = canvas.clientHeight || 78;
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

          // ~155m radar view radius matching crisp CPM street visibility
          const pxPerMeter = radius / 155;

          renderVectorMapScene(ctx, {
            index: currentIndex,
            viewX: pose.x,
            viewZ: pose.z,
            pxPerMeter,
            rotRad: computeMinimapRotationRad(pose.yaw),
            width: cssW,
            height: cssH,
            filters: filtersRef.current,
            routePts: drawRoutePts,
            destPin: currentRoute ? { x: currentRoute.destX, z: currentRoute.destZ } : null,
            showLabels: false,
            isMini: true,
            zoom: 1,
            playerX: pose.x,
            playerZ: pose.z,
            playerYaw: carHeading,
          });

          ctx.restore();

          // Subtle rotating N compass pip on circular rim
          const northAngle = computeMinimapNorthAngleRad(pose.yaw);
          const nx = cx + Math.cos(northAngle) * (radius - 2.5);
          const ny = cy + Math.sin(northAngle) * (radius - 2.5);
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.beginPath();
          ctx.arc(nx, ny, 5.2, 0, Math.PI * 2);
          ctx.fillStyle = '#0f172a';
          ctx.fill();
          ctx.lineWidth = 1.1;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
          ctx.fillStyle = '#38bdf8';
          ctx.font = '800 6.5px system-ui, sans-serif';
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

  // Fullscreen crisp transparent CPM Vector Map loop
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
    let lastIndexRef: WorldMapVectorIndex | null = null;
    let lastRouteRef: ActiveMapRoute | null = null;

    const drawFullMap = () => {
      const canvas = fullCanvasRef.current;
      if (canvas) {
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
          if (Math.abs(dx) > 0.05) v.centerX += dx * 0.18;
          else v.centerX = v.targetCenterX;
          if (Math.abs(dz) > 0.05) v.centerZ += dz * 0.18;
          else v.centerZ = v.targetCenterZ;
        }
        const dZoom = v.targetZoom - v.zoom;
        if (Math.abs(dZoom) > 0.0005) v.zoom += dZoom * 0.2;
        else v.zoom = v.targetZoom;

        engineRef.current?.getCameraPose(pose);
        const currentIndex = vectorIndexRef.current;
        const currentRoute = activeRouteRef.current;

        const carHeading = pose.carYaw ?? pose.yaw;
        const viewChanged =
          mapDirtyRef.current ||
          v.dragging ||
          Math.abs(v.centerX - lastCx) > 0.05 ||
          Math.abs(v.centerZ - lastCz) > 0.05 ||
          Math.abs(v.zoom - lastZoom) > 0.0005 ||
          Math.abs(pose.x - lastPx) > 0.1 ||
          Math.abs(pose.z - lastPz) > 0.1 ||
          Math.abs(carHeading - lastPyaw) > 0.01 ||
          currentIndex !== lastIndexRef ||
          currentRoute !== lastRouteRef;

        if (viewChanged) {
          mapDirtyRef.current = false;
          lastCx = v.centerX;
          lastCz = v.centerZ;
          lastZoom = v.zoom;
          lastPx = pose.x;
          lastPz = pose.z;
          lastPyaw = carHeading;
          lastIndexRef = currentIndex;
          lastRouteRef = currentRoute;

          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.scale(dpr, dpr);
            ctx.clearRect(0, 0, cssW, cssH);

            const basePxPerMeter = Math.min(cssW, cssH) / BASE_MAP_SPAN_M;
            const pxPerMeter = basePxPerMeter * v.zoom;

            renderVectorMapScene(ctx, {
              index: currentIndex,
              viewX: v.centerX,
              viewZ: v.centerZ,
              pxPerMeter,
              rotRad: 0,
              width: cssW,
              height: cssH,
              filters: filtersRef.current,
              routePts: currentRoute ? (trimmedPtsRef.current ?? currentRoute.points) : null,
              destPin: currentRoute ? { x: currentRoute.destX, z: currentRoute.destZ } : null,
              showLabels: true,
              isMini: false,
              zoom: v.zoom,
              playerX: pose.x,
              playerZ: pose.z,
              playerYaw: carHeading,
            });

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
    scrollFullMapTo(pose.x, pose.z, 2.0);
  }, [engineRef, scrollFullMapTo]);

  const handleViewAllCities = useCallback(() => {
    const canvas = fullCanvasRef.current;
    const cssW = canvas?.clientWidth || window.innerWidth || 1280;
    const cssH = canvas?.clientHeight || window.innerHeight || 720;
    // Fit all 6 cities (Ocean Drive -2100..Metropolis 3350, Miami -3850..RISE GP 2250)
    const worldSpanX = 5600;
    const worldSpanZ = 6200;
    const fitPxPerM = Math.min(cssW / worldSpanX, cssH / worldSpanZ) * 0.9;
    const basePxPerM = Math.min(cssW, cssH) / BASE_MAP_SPAN_M;
    const fitZoom = fitPxPerM / Math.max(basePxPerM, 1e-4);
    scrollFullMapTo(590, -802, fitZoom);
  }, [scrollFullMapTo]);

  const allFiltersVisible = MAP_FILTER_ITEMS.every((item) => filters[item.id]);

  const handleToggleAllFilters = () => {
    const nextVal = !allFiltersVisible;
    const next = createDefaultMapFilters();
    for (const item of MAP_FILTER_ITEMS) {
      next[item.id] = nextVal;
    }
    setFilters(next);
  };

  const handleToggleFilter = (id: MapFilterCategory) => {
    setFilters((prev) => ({ ...prev, [id]: !prev[id] }));
  };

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
    const basePxPerMeter = Math.min(cssW, cssH) / BASE_MAP_SPAN_M;

    if (ds.activePointers.size === 2) {
      ds.movedDist = 999;
      const pts = Array.from(ds.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (ds.lastPinchDist && ds.lastPinchDist > 4) {
        const factor = dist / ds.lastPinchDist;
        viewRef.current.targetZoom = Math.max(
          MIN_ZOOM,
          Math.min(MAX_ZOOM, viewRef.current.targetZoom * factor),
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
    const wasSingleTap = e.type === 'pointerup' && ds.activePointers.size === 1 && ds.movedDist < 7;
    ds.activePointers.delete(e.pointerId);
    if (ds.activePointers.size < 2) ds.lastPinchDist = null;
    if (ds.activePointers.size === 0) {
      viewRef.current.dragging = false;
    }

    if (!wasSingleTap) return;

    const canvas = fullCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cssW = canvas.clientWidth || rect.width || window.innerWidth;
    const cssH = canvas.clientHeight || rect.height || window.innerHeight;
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const v = viewRef.current;
    const pxPerMeter = (Math.min(cssW, cssH) / BASE_MAP_SPAN_M) * v.zoom;
    const originX = cssW * 0.5;
    const originY = cssH * 0.5;

    let targetX = v.centerX + (clickX - originX) / pxPerMeter;
    let targetZ = v.centerZ + (clickY - originY) / pxPerMeter;
    let targetLabel =
      targetX > 860
        ? 'Metropolis'
        : targetX < -1050
          ? 'Ocean Drive'
          : targetZ > 1050
            ? 'RISE Circuit'
            : targetZ < -980
              ? targetZ > -1450 && targetX < 420
                ? 'Portofino Tower'
                : 'Miami Beach'
              : 'Midtown NYC';

    // Snap directly onto any Gas Station, Car Wash, or landmark badge tapped within 30px
    let bestScore = Infinity;

    if (filtersRef.current.fuel) {
      for (let i = 0; i < GAS_STATION_FOOTPRINTS.length; i++) {
        const gs = GAS_STATION_FOOTPRINTS[i];
        const lx = originX + (gs.x - v.centerX) * pxPerMeter;
        const ly = originY + (gs.z - v.centerZ) * pxPerMeter;
        const d = Math.hypot(clickX - lx, clickY - ly);
        if (d <= 32) {
          const score = d - 8;
          if (score < bestScore) {
            bestScore = score;
            targetX = gs.x;
            targetZ = gs.z;
            targetLabel = gs.name;
          }
        }
      }
    }

    for (let i = 0; i < CAR_WASH_FOOTPRINTS.length; i++) {
      const cw = CAR_WASH_FOOTPRINTS[i];
      const lx = originX + (cw.bayX - v.centerX) * pxPerMeter;
      const ly = originY + (cw.bayZ - v.centerZ) * pxPerMeter;
      const d = Math.hypot(clickX - lx, clickY - ly);
      if (d <= 32) {
        const score = d - 8;
        if (score < bestScore) {
          bestScore = score;
          targetX = cw.bayX;
          targetZ = cw.bayZ;
          targetLabel = cw.name;
        }
      }
    }

    const vecLandmarks = vectorIndexRef.current?.landmarks;
    if (vecLandmarks && vecLandmarks.length > 0) {
      for (let i = 0; i < vecLandmarks.length; i++) {
        const entry = vecLandmarks[i];
        const lm = entry.lm;
        if (!filtersRef.current[entry.filter]) continue;
        const lx = originX + (lm.x - v.centerX) * pxPerMeter;
        const ly = originY + (lm.z - v.centerZ) * pxPerMeter;
        const d = Math.hypot(clickX - lx, clickY - ly);
        if (d <= 26) {
          const boost = lm.group === 'fuel' || lm.group === 'garage' ? 5 : lm.group === 'city' ? 3 : 0;
          const score = d - boost;
          if (score < bestScore) {
            bestScore = score;
            targetX = lm.x;
            targetZ = lm.z;
            targetLabel = lm.name;
          }
        }
      }
    } else {
      const awSnap = allWorldSnapRef.current;
      if (awSnap) {
        for (let i = 0; i < awSnap.landmarks.length; i++) {
          const lm = awSnap.landmarks[i];
          const filterId = landmarkGroupToFilter(lm.group);
          if (!filtersRef.current[filterId]) continue;
          const lx = originX + (lm.x - v.centerX) * pxPerMeter;
          const ly = originY + (lm.z - v.centerZ) * pxPerMeter;
          const d = Math.hypot(clickX - lx, clickY - ly);
          if (d <= 26) {
            const boost = lm.group === 'fuel' || lm.group === 'garage' ? 5 : lm.group === 'city' ? 3 : 0;
            const score = d - boost;
            if (score < bestScore) {
              bestScore = score;
              targetX = lm.x;
              targetZ = lm.z;
              targetLabel = lm.name;
            }
          }
        }
      }
    }

    const pose: CameraPose = { ...DEFAULT_CAM_POSE };
    engineRef.current?.getCameraPose(pose);
    const route = computeRoadRoute(
      navGraphRef.current,
      pose.x,
      pose.z,
      targetX,
      targetZ,
      targetLabel,
    );
    activeRouteRef.current = route;
    trimmedPtsRef.current = route.points;
    setActiveRoute(route);
    setRemainingDistM(route.totalDistM);
    mapDirtyRef.current = true;
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    viewRef.current.targetZoom = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, viewRef.current.targetZoom * factor),
    );
    mapDirtyRef.current = true;
  };

  const vantages = allWorldSnapRef.current?.districtVantages ?? FALLBACK_VANTAGES;
  const visibleFilterItems = filtersExpanded ? MAP_FILTER_ITEMS : MAP_FILTER_ITEMS.slice(0, 3);

  // --- Closed state: circular top-left minimap on phone/desktop, or bottom-left radar on Smart TV ---
  if (!mapOpen) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 select-none">
        <div
          className={`pointer-events-auto fixed flex flex-col items-start gap-1 ${
            tvMode
              ? 'bottom-6 left-7'
              : 'top-[max(env(safe-area-inset-top),6px)] left-[max(calc(env(safe-area-inset-left)*0.18),4px)]'
          }`}
        >
          <div className="relative">
            <button
              type="button"
              onClick={() => setMapOpen(true)}
              aria-label="Open map"
              className={`relative block overflow-hidden shadow-[0_4px_18px_rgba(0,0,0,0.65)] transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-sky-400 ${
                tvMode
                  ? 'h-[124px] w-[124px] lg:h-[144px] lg:w-[144px] rounded-2xl border-2 border-sky-400/55 bg-slate-950/75'
                  : 'h-[60px] w-[60px] sm:h-[68px] sm:w-[68px] md:h-[78px] md:w-[78px] rounded-full border border-white/45 bg-neutral-900/40'
              }`}
            >
              <canvas ref={miniCanvasRef} className="block h-full w-full" />
            </button>
            <div className="pointer-events-none absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 border-r-[2px] border-b-[2px] border-white/90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]" />
          </div>

          {activeRoute && remainingDistM > 0 && (
            <div
              className="flex items-center gap-1 rounded bg-slate-950/78 border border-sky-400/50 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white shadow-md"
              data-testid="minimap-route-distance"
            >
              <Navigation className="h-2.5 w-2.5 fill-sky-400 text-sky-400" />
              <span>{formatNavDistance(remainingDistM)}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- Open state: transparent floating vector map + CPM left filter panel + blue GPS bar ---
  return (
    <div className="fixed inset-0 z-30 select-none bg-slate-950/24">
      <canvas
        ref={fullCanvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        onWheel={handleCanvasWheel}
        className="block h-full w-full touch-none cursor-grab active:cursor-grabbing"
      />

      {/* Left-hand CPM-style Category Filter Panel (collapsed: 3 items, expanded: all 10) */}
      <div className="pointer-events-auto fixed top-3 left-3 z-40 flex w-[142px] flex-col gap-1 pt-safe sm:w-[156px]">
        <button
          type="button"
          onClick={handleToggleAllFilters}
          className="flex items-center justify-center gap-1.5 rounded bg-sky-600/95 px-2.5 py-1.5 text-[11px] font-black tracking-wide text-white shadow-md border border-sky-300/40 transition-colors hover:bg-sky-500 active:scale-95"
        >
          {allFiltersVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {allFiltersVisible ? 'HIDE ALL' : 'SHOW ALL'}
        </button>

        <button
          type="button"
          onClick={handleRecenterOnPlayer}
          className="flex items-center gap-2 rounded bg-slate-900/72 px-2 py-1 text-left text-[10px] font-extrabold tracking-wide text-white border border-white/15 hover:bg-slate-800/85 active:scale-95"
        >
          <LocateFixed className="h-3.5 w-3.5 text-sky-400 shrink-0" />
          <span className="truncate">PLAYER</span>
        </button>

        <div className="flex max-h-[54vh] flex-col gap-1 overflow-y-auto pr-0.5">
          {visibleFilterItems.map((item) => {
            const active = filters[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleToggleFilter(item.id)}
                className={`flex items-center gap-1.5 rounded px-1.5 py-1 text-left text-[9.5px] font-extrabold tracking-wide border transition-opacity active:scale-95 ${
                  active
                    ? 'bg-slate-900/72 border-white/18 text-white'
                    : 'bg-slate-950/50 border-white/8 text-slate-400 opacity-65'
                }`}
              >
                {active ? (
                  <Eye className="h-3 w-3 shrink-0 text-white/90" />
                ) : (
                  <EyeOff className="h-3 w-3 shrink-0 text-slate-400" />
                )}
                <span
                  className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border border-white/80"
                  style={{ backgroundColor: item.color }}
                >
                  {renderFilterBadgeIcon(item.id)}
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setFiltersExpanded((prev) => !prev)}
          aria-label={filtersExpanded ? 'Collapse map filters' : 'Expand map filters'}
          className="flex items-center justify-center rounded bg-slate-900/78 py-1 text-white border border-white/20 shadow hover:bg-slate-800 active:scale-95"
        >
          {filtersExpanded ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Top-center Active Blue GPS Route Bar */}
      {activeRoute && (
        <div
          className="pointer-events-auto fixed top-3 left-1/2 z-40 -translate-x-1/2 flex items-center gap-2 rounded-lg border border-sky-400/55 bg-slate-950/90 px-3 py-1.5 text-white shadow-xl pt-safe"
          data-testid="active-route-banner"
        >
          <Navigation className="h-4 w-4 shrink-0 fill-sky-400 text-sky-400" />
          <div className="flex flex-col leading-tight max-w-[140px] sm:max-w-[200px]">
            <span className="truncate text-[11px] font-extrabold text-sky-300">
              {activeRoute.label}
            </span>
            <span className="text-[10px] font-bold text-white/90">
              {formatNavDistance(remainingDistM || activeRoute.totalDistM)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const tx = activeRoute.destX;
              const tz = activeRoute.destZ;
              setMapOpen(false);
              onSelectCoordinates(tx, tz);
            }}
            className="rounded bg-sky-600 px-2 py-1 text-[10px] font-black tracking-wide text-white hover:bg-sky-500 active:scale-95"
          >
            GO NOW
          </button>
          <button
            type="button"
            onClick={() => setActiveRoute(null)}
            aria-label="Clear blue route"
            className="rounded bg-slate-800 p-1 text-slate-200 hover:bg-slate-700 active:scale-95"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Bottom 6-City Quick-Jump Strip */}
      <div className="pointer-events-auto fixed bottom-3 left-1/2 z-40 -translate-x-1/2 flex max-w-[96vw] flex-wrap items-center justify-center gap-1 rounded-lg border border-white/20 bg-slate-950/88 p-1 shadow-xl pb-safe">
        {vantages.map((v) => {
          const activeCity = allWorldSnapRef.current?.cityId;
          const vantageMeta = WORLD_VANTAGES.find((w) => w.id === v.id);
          const targetCityId = vantageMeta?.cityId ?? v.id;
          const needsCitySwap =
            Boolean(onSelectCity) &&
            targetCityId !== activeCity;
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
              className="flex items-center gap-1 rounded border border-white/10 bg-white/8 px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-sky-500/35 active:scale-95"
            >
              <MapPin className="h-3 w-3 text-sky-400" />
              {v.label}
            </button>
          );
        })}
        <button
          type="button"
          data-testid="map-view-all-cities-btn"
          onClick={handleViewAllCities}
          className="flex items-center gap-1 rounded border border-sky-400/50 bg-sky-500/25 px-2.5 py-1 text-[11px] font-black text-sky-100 transition-colors hover:bg-sky-500/45 active:scale-95"
        >
          <Navigation className="h-3 w-3 text-sky-300" />
          All Cities
        </button>
      </div>

      {/* Right-side Map Controls: Close X, Recenter, +, - */}
      <div className="pointer-events-auto fixed top-3 right-3 z-40 flex flex-col items-center gap-2 pt-safe sm:top-4 sm:right-4">
        <button
          type="button"
          onClick={() => setMapOpen(false)}
          aria-label="Close map"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-900/75 text-white border border-white/25 shadow-lg transition-transform hover:bg-slate-800 active:scale-95"
        >
          <X className="h-6 w-6 stroke-[2.5]" />
        </button>

        <button
          type="button"
          onClick={handleRecenterOnPlayer}
          aria-label="Center map on camera"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/75 text-white border border-white/25 shadow-lg transition-transform hover:bg-slate-800 active:scale-95"
        >
          <Crosshair className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => {
            viewRef.current.targetZoom = Math.min(MAX_ZOOM, viewRef.current.targetZoom * 1.35);
            mapDirtyRef.current = true;
          }}
          aria-label="Zoom in map"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/75 text-white border border-white/25 shadow-lg transition-transform hover:bg-slate-800 active:scale-95"
        >
          <Plus className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => {
            viewRef.current.targetZoom = Math.max(MIN_ZOOM, viewRef.current.targetZoom * 0.74);
            mapDirtyRef.current = true;
          }}
          aria-label="Zoom out map"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/75 text-white border border-white/25 shadow-lg transition-transform hover:bg-slate-800 active:scale-95"
        >
          <Minus className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
};
