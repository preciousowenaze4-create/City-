import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  FlipHorizontal2,
  FlipVertical2,
  Lock,
  Move,
  MoveDiagonal2,
  MoveHorizontal,
  MoveVertical,
  RotateCcw,
  RotateCw,
  Search,
  Star,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type { OpenWorldEngine } from '../world/OpenWorldEngine';
import {
  getGarageInventoryState,
  resetVehicleUpgradeCategory,
  toggleFavoriteVinylShape,
  updateVehicleUpgrade,
  type DecalFontFamily,
  type GarageVehicleSpec,
  type VehicleUpgradeConfig,
  type VehicleVinylLayer,
  type VinylPlacementSide,
} from '../world/garageVehicles';
import {
  COUNTRY_FLAGS,
  DECAL_FONTS,
  filterStickers,
  findDecalDefinition,
  getDecalThumbnailUrl,
  STICKER_CATALOG,
  VINYL_SHAPES,
  type StickerCategory,
  type VinylShapeDefinition,
} from '../world/vinylDecalLibrary';
import {
  getDefaultWheelIdForVehicle,
  getWheelThumbnailUrl,
  WHEEL_CATALOG,
} from '../world/wheelCatalog';
import {
  matchesBodyKitPreset,
  type BuiltInBodyKitCatalog,
  type BuiltInBodyKitPreset,
} from '../world/bodyKitSwaps';

type PaintTargetMode = 'CAR' | 'BODY KIT' | 'WINDOW' | 'WHEELS' | 'CALIPERS' | 'VINYL';
type CarFinishMode = 'MAIN' | 'METALLIC' | 'MATTE' | 'SATIN' | 'CHROME' | 'ORIGINAL';
type WorkshopTrayMode = 'VINYLS' | 'BODY' | 'WHEELS' | 'FLAGS' | 'STICKERS' | 'EDIT';
type WheelAxleScope = 'R' | 'ALL' | 'F';

const BASE_PAINT_TARGETS: readonly PaintTargetMode[] = ['CAR', 'WINDOW', 'WHEELS', 'CALIPERS', 'VINYL'];
const BODY_PAINT_TARGETS: readonly PaintTargetMode[] = ['CAR', 'BODY KIT', 'WINDOW', 'WHEELS', 'CALIPERS', 'VINYL'];
const BASE_TRAY_MODES: readonly WorkshopTrayMode[] = ['VINYLS', 'WHEELS', 'FLAGS', 'STICKERS', 'EDIT'];
const BODY_TRAY_MODES: readonly WorkshopTrayMode[] = ['VINYLS', 'WHEELS', 'BODY', 'FLAGS', 'STICKERS', 'EDIT'];
const CAR_FINISH_MODES: readonly CarFinishMode[] = [
  'MAIN',
  'METALLIC',
  'MATTE',
  'SATIN',
  'CHROME',
  'ORIGINAL',
];
const STICKER_CATEGORIES: ReadonlyArray<{ id: StickerCategory; label: string }> = [
  { id: 'all', label: 'ALL' },
  { id: 'numbers', label: 'NUM' },
  { id: 'racing', label: 'RACE' },
  { id: 'badges', label: 'BADGE' },
  { id: 'tribal', label: 'TRIBAL' },
  { id: 'symbols', label: 'SYM' },
];
const TIRE_TEXT_SWATCHES = ['#FFFFFF', '#FACC15', '#EF4444', '#38BDF8', '#22C55E', '#F97316'];

const VINYL_SIDE_LABELS: Record<VinylPlacementSide, string> = {
  side_both: 'SIDE',
  top: 'HOOD/ROOF',
  front: 'FRONT',
  rear: 'REAR',
};
const VINYL_SIDE_ORDER: readonly VinylPlacementSide[] = ['side_both', 'top', 'front', 'rear'];

const VIRTUAL_TILE_STEP = 60; // 54px tile + 6px gap
const VIRTUAL_OVERSCAN = 5;

function finishModeToConfigString(mode: CarFinishMode): string {
  switch (mode) {
    case 'MAIN':
      return 'Main';
    case 'METALLIC':
      return 'Metallic';
    case 'MATTE':
      return 'Matte';
    case 'SATIN':
      return 'Satin';
    case 'CHROME':
      return 'Chrome';
    case 'ORIGINAL':
    default:
      return 'Original';
  }
}

function configStringToFinishMode(val: string): CarFinishMode {
  const upper = (val || '').toUpperCase();
  if (CAR_FINISH_MODES.includes(upper as CarFinishMode)) {
    return upper as CarFinishMode;
  }
  if (upper.includes('MATTE')) return 'MATTE';
  if (upper.includes('METALLIC')) return 'METALLIC';
  if (upper.includes('SATIN') || upper.includes('FROZEN')) return 'SATIN';
  if (upper.includes('CHROME')) return 'CHROME';
  if (upper === 'ORIGINAL') return 'ORIGINAL';
  return 'MAIN';
}

function hsvToHex(h: number, s: number, v: number): string {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) {
    r = c;
    g = x;
  } else if (hh < 120) {
    r = x;
    g = c;
  } else if (hh < 180) {
    g = c;
    b = x;
  } else if (hh < 240) {
    g = x;
    b = c;
  } else if (hh < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round((n + m) * 255)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToHsv(hex: string): { h: number; s: number; v: number } | null {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0.0001) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max <= 0.0001 ? 0 : d / max;
  return { h, s, v: max };
}

function clampNum(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

interface ExteriorWorkshopOverlayProps {
  car: GarageVehicleSpec;
  upgrade: VehicleUpgradeConfig;
  engineRef: React.RefObject<OpenWorldEngine | null>;
}

export const ExteriorWorkshopOverlay: React.FC<ExteriorWorkshopOverlayProps> = ({
  car,
  upgrade,
  engineRef,
}) => {
  const [paintTarget, setPaintTarget] = useState<PaintTargetMode>('CAR');
  const [vinylTab, setVinylTab] = useState<'all' | 'favorite'>('all');
  const [trayMode, setTrayMode] = useState<WorkshopTrayMode>('VINYLS');
  const [barCollapsed, setBarCollapsed] = useState(false);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(
    () => upgrade.vinyls[upgrade.vinyls.length - 1]?.id ?? null,
  );
  const [showGizmo, setShowGizmo] = useState(false);
  const [pendingPlaceShape, setPendingPlaceShape] = useState<VinylShapeDefinition | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Wheel Sizer Scope (R | ALL | F) matching IMG_6415
  const [wheelScope, setWheelScope] = useState<WheelAxleScope>('ALL');

  // Search & category filter for Country Flags and 2,400+ Stickers
  const [flagSearch, setFlagSearch] = useState('');
  const [stickerSearch, setStickerSearch] = useState('');
  const [stickerCategory, setStickerCategory] = useState<StickerCategory>('all');

  // Windowed horizontal scroll state for 60 FPS virtualized lists
  const stripScrollRef = useRef<HTMLDivElement>(null);
  const [scrollLeftPx, setScrollLeftPx] = useState(0);
  const [viewportWidthPx, setViewportWidthPx] = useState(720);

  // Local HSV state for compact 2D spectrum + vertical luminance bar
  const [hue, setHue] = useState(218);
  const [sat, setSat] = useState(0.86);
  const [val, setVal] = useState(0.88);
  const [spectrumY, setSpectrumY] = useState(0.43);
  const [hexDraft, setHexDraft] = useState(upgrade.exteriorPaintHex || '#1D4ED8');
  const isDraggingPickerRef = useRef(false);

  const inv = getGarageInventoryState();
  const favShapeIds = inv.favoriteVinylIds;

  const activeLayer = useMemo<VehicleVinylLayer | null>(() => {
    if (!upgrade.vinyls.length) return null;
    if (!selectedLayerId) return null;
    return upgrade.vinyls.find((v) => v.id === selectedLayerId) ?? null;
  }, [upgrade.vinyls, selectedLayerId]);

  const activeLayerRef = useRef<VehicleVinylLayer | null>(activeLayer);
  activeLayerRef.current = activeLayer;
  const upgradeRef = useRef(upgrade);
  upgradeRef.current = upgrade;

  const [liveBodyKitCatalog, setLiveBodyKitCatalog] = useState<BuiltInBodyKitCatalog | null>(null);
  const [bodyKitThumbs, setBodyKitThumbs] = useState<Record<string, string>>({});
  const [bodyKitThumbsReady, setBodyKitThumbsReady] = useState(false);
  const [pendingBodyKit, setPendingBodyKit] = useState<{
    slotId: string;
    prevOptionId: string;
    nextOptionId: string;
    label: string;
  } | null>(null);
  const [pendingWheel, setPendingWheel] = useState<{
    prevWheelId: string;
    nextWheelId: string;
    label: string;
  } | null>(null);

  // Always prefer the real catalog discovered from the currently loaded GLB
  const bodyKitCatalog = useMemo<BuiltInBodyKitCatalog | null>(
    () => liveBodyKitCatalog ?? engineRef.current?.getActiveBodyKitCatalog() ?? car.builtInBodyKits ?? null,
    [liveBodyKitCatalog, car.builtInBodyKits, car.id, engineRef],
  );
  const availableTrayModes = bodyKitCatalog ? BODY_TRAY_MODES : BASE_TRAY_MODES;
  const availablePaintTargets = bodyKitCatalog ? BODY_PAINT_TARGETS : BASE_PAINT_TARGETS;

  // Reset BODY tab cleanly if user switches to a car without built-in body swaps
  useEffect(() => {
    if (trayMode === 'BODY' && !bodyKitCatalog) {
      setTrayMode('VINYLS');
    }
    if (paintTarget === 'BODY KIT' && !bodyKitCatalog) {
      setPaintTarget('CAR');
    }
  }, [bodyKitCatalog, paintTarget, trayMode]);

  // Reset cached live catalog & real 3D thumbnails when switching cars
  useEffect(() => {
    setLiveBodyKitCatalog(null);
    setBodyKitThumbs({});
    setBodyKitThumbsReady(false);
    setPendingBodyKit(null);
  }, [car.id]);

  // Pull real 3D WebGL thumbnails rendered straight from this car's loaded GLB parts
  useEffect(() => {
    let cancelled = false;
    let timerId = 0;
    const syncCatalogAndThumbs = (attemptsLeft: number) => {
      if (cancelled) return;
      const activeCat = engineRef.current?.getActiveBodyKitCatalog() ?? null;
      if (activeCat) {
        setLiveBodyKitCatalog(activeCat);
      }
      if (trayMode === 'BODY') {
        const thumbs = engineRef.current?.getShowroomBodyKitPartThumbnails() ?? {};
        if (Object.keys(thumbs).length > 0) {
          setBodyKitThumbs(thumbs);
          setBodyKitThumbsReady(true);
          return;
        }
      } else if (activeCat) {
        return;
      }
      if (attemptsLeft > 0) {
        timerId = window.setTimeout(() => syncCatalogAndThumbs(attemptsLeft - 1), 220);
      } else if (trayMode === 'BODY') {
        setBodyKitThumbsReady(true);
      }
    };
    syncCatalogAndThumbs(16);
    return () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
    };
  }, [trayMode, car.id, engineRef]);

  // Auto-switch paint target cleanly when entering WHEELS / BODY / EDIT mode (matching CPM)
  useEffect(() => {
    if (trayMode === 'WHEELS') {
      setPendingPlaceShape(null);
      setShowGizmo(false);
      setPaintTarget('WHEELS');
    } else if (trayMode === 'BODY') {
      setPendingPlaceShape(null);
      setShowGizmo(false);
      if (bodyKitCatalog) {
        setPaintTarget('BODY KIT');
      }
    } else if (trayMode === 'EDIT' && activeLayer) {
      setShowGizmo(true);
      setPaintTarget('VINYL');
    }
  }, [trayMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Measure horizontal tray viewport width on resize/mode change
  useEffect(() => {
    const el = stripScrollRef.current;
    if (!el) return;
    const updateWidth = () => {
      setViewportWidthPx(Math.max(280, el.clientWidth || 720));
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, [trayMode, barCollapsed]);

  // Reset horizontal scroll position cleanly when switching tray tabs
  useEffect(() => {
    if (stripScrollRef.current) {
      stripScrollRef.current.scrollLeft = 0;
    }
    setScrollLeftPx(0);
  }, [trayMode, vinylTab, stickerCategory]);

  // Reset layer selection & pending placement when switching cars
  useEffect(() => {
    setSelectedLayerId(upgrade.vinyls[upgrade.vinyls.length - 1]?.id ?? null);
    setShowGizmo(false);
    setPendingPlaceShape(null);
  }, [car.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep HSV handle synced when switching paint target or vehicle
  useEffect(() => {
    if (isDraggingPickerRef.current) return;
    let targetHex = '';
    if (paintTarget === 'CAR') targetHex = upgrade.exteriorPaintHex || '#1E4D8C';
    else if (paintTarget === 'BODY KIT') targetHex = upgrade.bodyKitPaintHex || upgrade.exteriorPaintHex || '#373737';
    else if (paintTarget === 'WINDOW') targetHex = upgrade.windowPaintHex || '#0F0013';
    else if (paintTarget === 'WHEELS') targetHex = upgrade.wheelPaintHex || '#D4AF37';
    else if (paintTarget === 'CALIPERS') targetHex = upgrade.caliperPaintHex || '#DC2626';
    else if (paintTarget === 'VINYL') targetHex = activeLayer?.colorHex || '#FFFFFF';

    const parsed = hexToHsv(targetHex);
    if (parsed) {
      if (parsed.s > 0.005 && parsed.v > 0.005) {
        setHue(parsed.h);
      }
      setSat(parsed.s);
      setVal(parsed.v);
      setSpectrumY(parsed.v < 0.995 ? 0.5 + (1 - parsed.v) * 0.5 : parsed.s * 0.5);
      setHexDraft(targetHex.toUpperCase());
    }
  }, [
    car.id,
    paintTarget,
    activeLayer?.id,
    upgrade.exteriorPaintHex,
    upgrade.bodyKitPaintHex,
    upgrade.windowPaintHex,
    upgrade.wheelPaintHex,
    upgrade.caliperPaintHex,
  ]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 2200);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Always restore OrbitControls on unmount
  useEffect(() => {
    return () => {
      engineRef.current?.setShowroomOrbitEnabled(true);
    };
  }, [engineRef]);

  const pendingPaintPatchRef = useRef<{
    carId: string;
    patch: Partial<VehicleUpgradeConfig>;
  } | null>(null);
  const paintPersistTimerRef = useRef<number>(0);

  const flushPaintPersist = useCallback(() => {
    if (paintPersistTimerRef.current) {
      window.clearTimeout(paintPersistTimerRef.current);
      paintPersistTimerRef.current = 0;
    }
    const pending = pendingPaintPatchRef.current;
    if (pending) {
      pendingPaintPatchRef.current = null;
      updateVehicleUpgrade(pending.carId, pending.patch);
    }
  }, []);

  useEffect(() => () => flushPaintPersist(), [flushPaintPersist]);

  const schedulePaintPersist = useCallback(
    (patch: Partial<VehicleUpgradeConfig>) => {
      pendingPaintPatchRef.current = { carId: car.id, patch };
      if (paintPersistTimerRef.current) return;
      paintPersistTimerRef.current = window.setTimeout(() => {
        paintPersistTimerRef.current = 0;
        const pending = pendingPaintPatchRef.current;
        if (pending) {
          pendingPaintPatchRef.current = null;
          updateVehicleUpgrade(pending.carId, pending.patch);
        }
      }, 80);
    },
    [car.id],
  );

  // Fast 60 FPS live preview + deferred persistence for vinyl drag / scale / rotate / color spectrum
  const pendingVinylsRef = useRef<{
    carId: string;
    vinyls: VehicleVinylLayer[];
  } | null>(null);
  const vinylPersistTimerRef = useRef<number>(0);
  const vinylPreviewRafRef = useRef<number>(0);
  const queuedVinylPreviewRef = useRef<VehicleVinylLayer[] | null>(null);
  const dragLayerOverrideRef = useRef<VehicleVinylLayer | null>(null);

  const flushVinylPersist = useCallback(() => {
    if (vinylPreviewRafRef.current) {
      window.cancelAnimationFrame(vinylPreviewRafRef.current);
      vinylPreviewRafRef.current = 0;
    }
    if (queuedVinylPreviewRef.current) {
      engineRef.current?.previewShowroomVinylsDirect(queuedVinylPreviewRef.current);
      queuedVinylPreviewRef.current = null;
    }
    if (vinylPersistTimerRef.current) {
      window.clearTimeout(vinylPersistTimerRef.current);
      vinylPersistTimerRef.current = 0;
    }
    const pending = pendingVinylsRef.current;
    dragLayerOverrideRef.current = null;
    if (pending) {
      pendingVinylsRef.current = null;
      updateVehicleUpgrade(pending.carId, { vinyls: pending.vinyls });
    }
  }, [engineRef]);

  useEffect(() => () => flushVinylPersist(), [flushVinylPersist]);

  const scheduleVinylLiveUpdate = useCallback(
    (nextVinyls: VehicleVinylLayer[], activeOverride: VehicleVinylLayer | null, immediateCommit = false) => {
      dragLayerOverrideRef.current = activeOverride;
      queuedVinylPreviewRef.current = nextVinyls;
      if (!vinylPreviewRafRef.current) {
        vinylPreviewRafRef.current = window.requestAnimationFrame(() => {
          vinylPreviewRafRef.current = 0;
          const v = queuedVinylPreviewRef.current;
          if (v) {
            queuedVinylPreviewRef.current = null;
            engineRef.current?.previewShowroomVinylsDirect(v);
          }
        });
      }

      pendingVinylsRef.current = { carId: car.id, vinyls: nextVinyls };
      if (immediateCommit) {
        flushVinylPersist();
        return;
      }
      if (vinylPersistTimerRef.current) return;
      vinylPersistTimerRef.current = window.setTimeout(() => {
        vinylPersistTimerRef.current = 0;
        const pending = pendingVinylsRef.current;
        if (pending) {
          pendingVinylsRef.current = null;
          updateVehicleUpgrade(pending.carId, { vinyls: pending.vinyls });
        }
      }, 120);
    },
    [car.id, engineRef, flushVinylPersist],
  );

  const applyHexToActiveTarget = useCallback(
    (nextHex: string, immediateCommit = false) => {
      const clean = nextHex.toUpperCase();
      setHexDraft(clean);

      if (paintTarget === 'CAR') {
        const nextFinish = upgrade.exteriorFinish === 'Original' ? 'Main' : upgrade.exteriorFinish;
        engineRef.current?.previewShowroomPaintDirect({
          exteriorPaintHex: clean,
          exteriorFinish: nextFinish,
        });
        const patch = { exteriorPaintHex: clean, exteriorFinish: nextFinish };
        if (immediateCommit) {
          pendingPaintPatchRef.current = { carId: car.id, patch };
          flushPaintPersist();
        } else {
          schedulePaintPersist(patch);
        }
      } else if (paintTarget === 'BODY KIT') {
        engineRef.current?.previewShowroomPaintDirect({ bodyKitPaintHex: clean });
        const patch = { bodyKitPaintHex: clean };
        if (immediateCommit) {
          pendingPaintPatchRef.current = { carId: car.id, patch };
          flushPaintPersist();
        } else {
          schedulePaintPersist(patch);
        }
      } else if (paintTarget === 'WINDOW') {
        engineRef.current?.previewShowroomPaintDirect({ windowPaintHex: clean });
        const patch = { windowPaintHex: clean };
        if (immediateCommit) {
          pendingPaintPatchRef.current = { carId: car.id, patch };
          flushPaintPersist();
        } else {
          schedulePaintPersist(patch);
        }
      } else if (paintTarget === 'WHEELS') {
        engineRef.current?.previewShowroomPaintDirect({ wheelPaintHex: clean });
        const patch = { wheelPaintHex: clean };
        if (immediateCommit) {
          pendingPaintPatchRef.current = { carId: car.id, patch };
          flushPaintPersist();
        } else {
          schedulePaintPersist(patch);
        }
      } else if (paintTarget === 'CALIPERS') {
        engineRef.current?.previewShowroomPaintDirect({ caliperPaintHex: clean });
        const patch = { caliperPaintHex: clean };
        if (immediateCommit) {
          pendingPaintPatchRef.current = { carId: car.id, patch };
          flushPaintPersist();
        } else {
          schedulePaintPersist(patch);
        }
      } else if (paintTarget === 'VINYL') {
        if (!activeLayer || activeLayer.locked) return;
        const baseVinyls =
          pendingVinylsRef.current?.carId === car.id
            ? pendingVinylsRef.current.vinyls
            : upgradeRef.current.vinyls;
        let updatedLayer: VehicleVinylLayer | null = null;
        const nextVinyls = baseVinyls.map((v) => {
          if (v.id !== activeLayer.id) return v;
          updatedLayer = { ...v, colorHex: clean };
          return updatedLayer;
        });
        scheduleVinylLiveUpdate(nextVinyls, updatedLayer, immediateCommit);
      }
    },
    [
      car.id,
      paintTarget,
      activeLayer,
      upgrade.exteriorFinish,
      engineRef,
      flushPaintPersist,
      schedulePaintPersist,
      scheduleVinylLiveUpdate,
    ],
  );

  // Render 2D Hue-Saturation spectrum canvas
  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);
  const brightnessTrackRef = useRef<HTMLDivElement>(null);
  const [draggingSpectrum, setDraggingSpectrum] = useState(false);
  const [draggingBrightness, setDraggingBrightness] = useState(false);

  useEffect(() => {
    const canvas = spectrumCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    const hueGrad = ctx.createLinearGradient(0, 0, w, 0);
    hueGrad.addColorStop(0, '#ff0000');
    hueGrad.addColorStop(0.17, '#ffff00');
    hueGrad.addColorStop(0.33, '#00ff00');
    hueGrad.addColorStop(0.5, '#00ffff');
    hueGrad.addColorStop(0.67, '#0000ff');
    hueGrad.addColorStop(0.83, '#ff00ff');
    hueGrad.addColorStop(1, '#ff0000');
    ctx.fillStyle = hueGrad;
    ctx.fillRect(0, 0, w, h);

    const whiteGrad = ctx.createLinearGradient(0, 0, 0, h * 0.5);
    whiteGrad.addColorStop(0, 'rgba(255,255,255,1)');
    whiteGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = whiteGrad;
    ctx.fillRect(0, 0, w, h * 0.5);

    const blackGrad = ctx.createLinearGradient(0, h * 0.5, 0, h);
    blackGrad.addColorStop(0, 'rgba(0,0,0,0)');
    blackGrad.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = blackGrad;
    ctx.fillRect(0, h * 0.5, w, h * 0.5);
  }, []);

  const pickFromSpectrum = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = spectrumCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const nextHue = nx * 360;
      const nextSat = ny <= 0.5 ? ny * 2 : 1;
      const nextVal = ny <= 0.5 ? 1 : Math.max(0, 1 - (ny - 0.5) * 2);
      setHue(nextHue);
      setSat(nextSat);
      setVal(nextVal);
      setSpectrumY(ny);
      applyHexToActiveTarget(hsvToHex(nextHue, nextSat, nextVal));
    },
    [applyHexToActiveTarget],
  );

  const handleBrightnessChange = useCallback(
    (nextValRaw: number) => {
      const nextVal = Math.max(0, Math.min(1, nextValRaw));
      setVal(nextVal);
      setSpectrumY(nextVal < 0.995 ? 0.5 + (1 - nextVal) * 0.5 : sat * 0.5);
      applyHexToActiveTarget(hsvToHex(hue, sat, nextVal));
    },
    [hue, sat, applyHexToActiveTarget],
  );

  const pickFromBrightnessBar = useCallback(
    (clientY: number) => {
      const track = brightnessTrackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      if (rect.height <= 0) return;
      const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const nextVal = Number((1 - ny).toFixed(3));
      handleBrightnessChange(nextVal);
    },
    [handleBrightnessChange],
  );

  const handleCycleTarget = (dir: -1 | 1) => {
    const idx = availablePaintTargets.indexOf(paintTarget);
    let nextIdx = (idx + dir + availablePaintTargets.length) % availablePaintTargets.length;
    if (availablePaintTargets[nextIdx] === 'VINYL' && upgrade.vinyls.length === 0) {
      nextIdx = (nextIdx + dir + availablePaintTargets.length) % availablePaintTargets.length;
    }
    setPaintTarget(availablePaintTargets[nextIdx]);
  };

  const handleCycleTrayMode = (dir: -1 | 1) => {
    const idx = availableTrayModes.indexOf(trayMode);
    const nextIdx = (idx + dir + availableTrayModes.length) % availableTrayModes.length;
    setTrayMode(availableTrayModes[nextIdx]);
    setBarCollapsed(false);
  };

  const handleSelectBodyKitOption = (slotId: string, optionId: string, label: string) => {
    const savedOptionId = upgrade.bodyKitSlots?.[slotId] || 'stock';
    // Track original saved option so tapping X cancels the preview (or removes an already-equipped part back to stock)
    const prevOptionId =
      pendingBodyKit && pendingBodyKit.slotId === slotId
        ? pendingBodyKit.prevOptionId
        : savedOptionId === optionId
          ? 'stock'
          : savedOptionId;
    const nextSlots: Record<string, string> = {
      ...(upgrade.bodyKitSlots ?? {}),
      [slotId]: optionId,
    };
    engineRef.current?.previewShowroomBodyKitDirect(nextSlots, true);
    setPendingBodyKit({ slotId, prevOptionId, nextOptionId: optionId, label });
    setNotice(`Preview: ${label}`);
  };

  const handleConfirmPendingBodyKit = () => {
    if (!pendingBodyKit) return;
    const { slotId, nextOptionId, label } = pendingBodyKit;
    const nextSlots: Record<string, string> = {
      ...(upgrade.bodyKitSlots ?? {}),
      [slotId]: nextOptionId,
    };
    engineRef.current?.previewShowroomBodyKitDirect(nextSlots, true);
    updateVehicleUpgrade(car.id, { bodyKitSlots: { [slotId]: nextOptionId } });
    setPendingBodyKit(null);
    setNotice(`Installed: ${label}`);
  };

  const handleCancelPendingBodyKit = () => {
    if (!pendingBodyKit) return;
    const { slotId, prevOptionId } = pendingBodyKit;
    const revertSlots: Record<string, string> = {
      ...(upgrade.bodyKitSlots ?? {}),
      [slotId]: prevOptionId,
    };
    engineRef.current?.previewShowroomBodyKitDirect(revertSlots, true);
    updateVehicleUpgrade(car.id, { bodyKitSlots: { [slotId]: prevOptionId } });
    setPendingBodyKit(null);
    setNotice('Removed / Cancelled');
  };

  const handleSelectBodyKitPreset = (preset: BuiltInBodyKitPreset) => {
    setPendingBodyKit(null);
    engineRef.current?.previewShowroomBodyKitDirect(preset.selections, true);
    updateVehicleUpgrade(car.id, { bodyKitSlots: { ...preset.selections } });
    setNotice(`Body Preset: ${preset.label}`);
  };

  const currentCarFinishMode = configStringToFinishMode(upgrade.exteriorFinish);

  const handleCycleFinishOrSide = (dir: -1 | 1) => {
    if (
      paintTarget === 'WINDOW' ||
      paintTarget === 'WHEELS' ||
      paintTarget === 'CALIPERS' ||
      paintTarget === 'BODY KIT'
    ) {
      return;
    }
    if (paintTarget === 'VINYL' && activeLayer && !activeLayer.locked) {
      const curIdx = VINYL_SIDE_ORDER.indexOf(activeLayer.side);
      const nextSide =
        VINYL_SIDE_ORDER[(curIdx + dir + VINYL_SIDE_ORDER.length) % VINYL_SIDE_ORDER.length];
      updateVehicleUpgrade(car.id, {
        vinyls: upgrade.vinyls.map((v) =>
          v.id === activeLayer.id ? { ...v, side: nextSide } : v,
        ),
      });
      setNotice(`Side: ${VINYL_SIDE_LABELS[nextSide]}`);
      return;
    }
    const idx = CAR_FINISH_MODES.indexOf(currentCarFinishMode);
    const nextMode =
      CAR_FINISH_MODES[(idx + dir + CAR_FINISH_MODES.length) % CAR_FINISH_MODES.length];
    const nextFinishStr = finishModeToConfigString(nextMode);
    updateVehicleUpgrade(car.id, {
      exteriorFinish: nextFinishStr,
      ...(nextMode === 'ORIGINAL' ? { exteriorPaintHex: '' } : {}),
    });
    setNotice(`Finish: ${nextMode}`);
  };

  const updateActiveLayer = useCallback(
    (patch: Partial<VehicleVinylLayer>, liveDragOnly = false) => {
      const cur = dragLayerOverrideRef.current ?? activeLayerRef.current;
      if (!cur || cur.locked) return;
      const baseVinyls =
        pendingVinylsRef.current?.carId === car.id
          ? pendingVinylsRef.current.vinyls
          : upgradeRef.current.vinyls;
      let updatedLayer: VehicleVinylLayer | null = null;
      const nextVinyls = baseVinyls.map((v) => {
        if (v.id !== cur.id) return v;
        updatedLayer = { ...v, ...patch };
        return updatedLayer;
      });
      if (liveDragOnly) {
        scheduleVinylLiveUpdate(nextVinyls, updatedLayer, false);
      } else {
        dragLayerOverrideRef.current = null;
        pendingVinylsRef.current = null;
        if (vinylPersistTimerRef.current) {
          window.clearTimeout(vinylPersistTimerRef.current);
          vinylPersistTimerRef.current = 0;
        }
        updateVehicleUpgrade(car.id, { vinyls: nextVinyls });
      }
    },
    [car.id, scheduleVinylLiveUpdate],
  );

  // Place a new sticker/vinyl directly at the tapped (side, x, y) coordinate on the car body
  const commitPlaceShapeAt = useCallback(
    (shape: VinylShapeDefinition, side: VinylPlacementSide, x: number, y: number) => {
      const curVinyls = upgradeRef.current.vinyls;
      if (curVinyls.length >= 10) {
        setNotice('Max 10 layers — delete one first');
        setPendingPlaceShape(null);
        return;
      }
      const newLayer: VehicleVinylLayer = {
        id: `vn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        shapeId: shape.id,
        side,
        x: clampNum(x, -0.95, 0.95),
        y: clampNum(y, -0.95, 0.95),
        scale: side === 'top' ? 1.25 : shape.category === 'flags' ? 0.92 : 0.85,
        scaleX: shape.category === 'flags' ? 1.35 : 1.0,
        scaleY: 1.0,
        rotationDeg: 0,
        colorHex:
          shape.id === 'letter_t'
            ? '#FFFFFF'
            : shape.defaultColor ?? '#FFFFFF',
        opacity: 1,
        locked: false,
        flipX: false,
        flipY: false,
        ...(shape.id === 'letter_t'
          ? {
              text: 'Text',
              fontFamily: 'Arial' as DecalFontFamily,
              bold: true,
              italic: false,
            }
          : {}),
      };
      updateVehicleUpgrade(car.id, { vinyls: [...curVinyls, newLayer] });
      setSelectedLayerId(newLayer.id);
      setPendingPlaceShape(null);
      setShowGizmo(true);
      setPaintTarget('VINYL');
      setNotice(`${shape.label} placed · drag handles to adjust`);
    },
    [car.id],
  );

  // Tapping any vinyl/flag/sticker enters CPM-style "Tap car body to place" mode!
  const handleSelectDecalFromTray = (shape: VinylShapeDefinition) => {
    if (shape.id === 'letter_t' && activeLayer?.shapeId === 'letter_t' && !activeLayer.locked) {
      setShowGizmo(true);
      setPaintTarget('VINYL');
      setNotice('Editing text · drag handles on car');
      return;
    }
    if (upgrade.vinyls.length >= 10) {
      setNotice('Max 10 layers — delete one first');
      return;
    }
    setPendingPlaceShape(shape);
    setShowGizmo(false);
    setNotice(`Tap the car body to place ${shape.label}`);
  };

  const handleDuplicateActiveLayer = () => {
    if (!activeLayer) return;
    if (upgrade.vinyls.length >= 10) {
      setNotice('Max 10 layers reached');
      return;
    }
    const copy: VehicleVinylLayer = {
      ...activeLayer,
      id: `vn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      x: clampNum(activeLayer.x + 0.14, -0.95, 0.95),
      y: clampNum(activeLayer.y + 0.04, -0.95, 0.95),
      locked: false,
    };
    updateVehicleUpgrade(car.id, { vinyls: [...upgrade.vinyls, copy] });
    setSelectedLayerId(copy.id);
    setShowGizmo(true);
    setPaintTarget('VINYL');
    setNotice('Layer duplicated');
  };

  const handleSelectWheel = (wheelId: string, wheelName: string) => {
    const savedWheelId = upgrade.wheelStyleId || 'stock';
    const prevWheelId = pendingWheel
      ? pendingWheel.prevWheelId
      : savedWheelId === wheelId
        ? 'stock'
        : savedWheelId;
    updateVehicleUpgrade(car.id, { wheelStyleId: wheelId });
    setPendingWheel({ prevWheelId, nextWheelId: wheelId, label: wheelName });
    setNotice(`Preview Rim: ${wheelName}`);
  };

  const handleConfirmPendingWheel = () => {
    if (!pendingWheel) return;
    const { label } = pendingWheel;
    setPendingWheel(null);
    setNotice(`Installed Rim: ${label}`);
  };

  const handleCancelPendingWheel = () => {
    if (!pendingWheel) return;
    updateVehicleUpgrade(car.id, { wheelStyleId: pendingWheel.prevWheelId });
    setPendingWheel(null);
    setNotice('Rim Cancelled');
  };

  const handleDeleteActiveVinyl = () => {
    if (!activeLayer) {
      setNotice('No layer selected');
      return;
    }
    if (activeLayer.locked) {
      setNotice('Unlock layer before deleting');
      return;
    }
    const nextVinyls = upgrade.vinyls.filter((v) => v.id !== activeLayer.id);
    updateVehicleUpgrade(car.id, { vinyls: nextVinyls });
    const nextSel = nextVinyls[nextVinyls.length - 1]?.id ?? null;
    setSelectedLayerId(nextSel);
    setShowGizmo(Boolean(nextSel));
    setNotice('Layer removed');
  };

  const handleToggleActiveLock = () => {
    if (!activeLayer) return;
    const nextLocked = !activeLayer.locked;
    updateVehicleUpgrade(car.id, {
      vinyls: upgrade.vinyls.map((v) =>
        v.id === activeLayer.id ? { ...v, locked: nextLocked } : v,
      ),
    });
    setNotice(nextLocked ? 'Layer locked' : 'Layer unlocked');
  };

  const handleResetTargetPaint = () => {
    if (paintTarget === 'CAR') {
      updateVehicleUpgrade(car.id, { exteriorFinish: 'Original', exteriorPaintHex: '' });
      setNotice('Body paint reset');
    } else if (paintTarget === 'BODY KIT') {
      updateVehicleUpgrade(car.id, { bodyKitPaintHex: '' });
      engineRef.current?.previewShowroomPaintDirect({ bodyKitPaintHex: '' });
      setNotice('Body kit color reset to factory');
    } else if (paintTarget === 'WINDOW') {
      updateVehicleUpgrade(car.id, { windowPaintHex: '' });
      setNotice('Window tint reset');
    } else if (paintTarget === 'WHEELS') {
      updateVehicleUpgrade(car.id, { wheelPaintHex: '' });
      setNotice('Rim paint reset');
    } else if (paintTarget === 'CALIPERS') {
      updateVehicleUpgrade(car.id, { caliperPaintHex: '' });
      setNotice('Calipers reset');
    } else if (paintTarget === 'VINYL' && activeLayer && !activeLayer.locked) {
      updateActiveLayer({
        colorHex: '#FFFFFF',
        rotationDeg: 0,
        scale: 0.85,
        scaleX: 1,
        scaleY: 1,
        flipX: false,
        flipY: false,
      });
      setNotice('Layer reset');
    }
  };

  // =========================================================================
  // TAP-ON-CAR-BODY PLACEMENT HANDLER (distinguishes quick tap vs orbit drag)
  // =========================================================================
  const placeTapStartRef = useRef<{ x: number; y: number } | null>(null);

  const handlePlacementPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    placeTapStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePlacementPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = placeTapStartRef.current;
    placeTapStartRef.current = null;
    if (!pendingPlaceShape || !start) return;
    const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (dist > 14) return; // User dragged to orbit camera; ignore as placement tap

    const hit = engineRef.current?.raycastShowroomCarBody(e.clientX, e.clientY);
    if (!hit) {
      setNotice('Tap directly on the painted car body');
      return;
    }
    commitPlaceShapeAt(pendingPlaceShape, hit.side, hit.x, hit.y);
  };

  // =========================================================================
  // ON-BODY INTERACTIVE GIZMO (60 FPS DOM-ref projection, zero React re-renders)
  // =========================================================================
  const gizmoSvgRef = useRef<SVGSVGElement>(null);
  const gizmoLineScaleRef = useRef<SVGLineElement>(null);
  const gizmoLineRotRef = useRef<SVGLineElement>(null);
  const gizmoMoveBtnRef = useRef<HTMLButtonElement>(null);
  const gizmoScaleBtnRef = useRef<HTMLButtonElement>(null);
  const gizmoRotBtnRef = useRef<HTMLButtonElement>(null);
  const gizmoCenterScreenRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    if (!showGizmo || !activeLayer || pendingPlaceShape || trayMode === 'WHEELS') return;
    let rafId = 0;

    const tick = () => {
      const layer = dragLayerOverrideRef.current ?? activeLayerRef.current;
      const engine = engineRef.current;
      const svg = gizmoSvgRef.current;
      const moveBtn = gizmoMoveBtnRef.current;
      const scaleBtn = gizmoScaleBtnRef.current;
      const rotBtn = gizmoRotBtnRef.current;
      const lineScale = gizmoLineScaleRef.current;
      const lineRot = gizmoLineRotRef.current;

      if (layer && engine && svg && moveBtn && scaleBtn && rotBtn && lineScale && lineRot) {
        const proj = engine.projectShowroomDecalToScreen({
          side: layer.side,
          x: layer.x,
          y: layer.y,
        });
        if (proj && proj.visible) {
          gizmoCenterScreenRef.current.x = proj.x;
          gizmoCenterScreenRef.current.y = proj.y;
          const rDist = clampNum(56 * Math.min(1.5, Math.max(0.75, layer.scale || 1)), 44, 88);
          const scaleX = proj.x - rDist * 0.92;
          const scaleY = proj.y - rDist * 0.72;
          const rotX = proj.x;
          const rotY = proj.y - rDist * 0.96;

          moveBtn.style.opacity = '1';
          moveBtn.style.transform = `translate3d(${proj.x}px, ${proj.y}px, 0) translate(-50%, -50%)`;
          scaleBtn.style.opacity = '1';
          scaleBtn.style.transform = `translate3d(${scaleX}px, ${scaleY}px, 0) translate(-50%, -50%)`;
          rotBtn.style.opacity = '1';
          rotBtn.style.transform = `translate3d(${rotX}px, ${rotY}px, 0) translate(-50%, -50%)`;

          lineScale.setAttribute('x1', String(proj.x));
          lineScale.setAttribute('y1', String(proj.y));
          lineScale.setAttribute('x2', String(scaleX));
          lineScale.setAttribute('y2', String(scaleY));
          lineRot.setAttribute('x1', String(proj.x));
          lineRot.setAttribute('y1', String(proj.y));
          lineRot.setAttribute('x2', String(rotX));
          lineRot.setAttribute('y2', String(rotY));
          svg.style.opacity = '1';
        } else {
          svg.style.opacity = '0';
          moveBtn.style.opacity = '0';
          scaleBtn.style.opacity = '0';
          rotBtn.style.opacity = '0';
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [showGizmo, activeLayer?.id, pendingPlaceShape, trayMode, engineRef]); // eslint-disable-line react-hooks/exhaustive-deps

  // Shared pointer drag handler for On-Body Move / Scale / Rotate + Left Diamond Pad
  const startHandleDrag = (
    mode: 'move' | 'scale_widen' | 'rotate' | 'pad_w' | 'pad_h' | 'pad_s',
    e: React.PointerEvent<HTMLElement>,
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const layer = activeLayerRef.current;
    if (!layer || layer.locked) return;

    const targetEl = e.currentTarget;
    targetEl.setPointerCapture(e.pointerId);
    engineRef.current?.setShowroomOrbitEnabled(false);

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startScale = layer.scale || 1;
    const startScaleX = layer.scaleX ?? 1;
    const startScaleY = layer.scaleY ?? 1;
    const startRot = layer.rotationDeg || 0;
    const center = { ...gizmoCenterScreenRef.current };
    const startAngle = Math.atan2(startClientY - center.y, startClientX - center.x);
    const startDist = Math.max(20, Math.hypot(startClientX - center.x, startClientY - center.y));

    const onMove = (ev: PointerEvent) => {
      if (mode === 'move') {
        const hit = engineRef.current?.raycastShowroomCarBody(ev.clientX, ev.clientY);
        if (hit) {
          updateActiveLayer({ side: hit.side, x: hit.x, y: hit.y }, true);
        }
      } else if (mode === 'scale_widen') {
        const curDist = Math.max(12, Math.hypot(ev.clientX - center.x, ev.clientY - center.y));
        const ratio = curDist / startDist;
        updateActiveLayer(
          { scale: clampNum(Number((startScale * ratio).toFixed(2)), 0.2, 2.4) },
          true,
        );
      } else if (mode === 'rotate') {
        const ang = Math.atan2(ev.clientY - center.y, ev.clientX - center.x);
        const degDelta = ((ang - startAngle) * 180) / Math.PI;
        let next = Math.round(startRot + degDelta);
        while (next > 180) next -= 360;
        while (next < -180) next += 360;
        updateActiveLayer({ rotationDeg: next }, true);
      } else if (mode === 'pad_w') {
        const dx = ev.clientX - startClientX;
        updateActiveLayer(
          { scaleX: clampNum(Number((startScaleX + dx * 0.014).toFixed(2)), 0.3, 3.4) },
          true,
        );
      } else if (mode === 'pad_h') {
        const dy = startClientY - ev.clientY;
        updateActiveLayer(
          { scaleY: clampNum(Number((startScaleY + dy * 0.012).toFixed(2)), 0.3, 2.4) },
          true,
        );
      } else if (mode === 'pad_s') {
        const d = ev.clientX - startClientX + (startClientY - ev.clientY) * 0.6;
        updateActiveLayer(
          { scale: clampNum(Number((startScale + d * 0.008).toFixed(2)), 0.2, 2.4) },
          true,
        );
      }
    };

    const onEnd = () => {
      flushVinylPersist();
      engineRef.current?.setShowroomOrbitEnabled(true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      if (targetEl.hasPointerCapture(e.pointerId)) {
        targetEl.releasePointerCapture(e.pointerId);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  // Filtered datasets
  const displayedVinylShapes = useMemo(() => {
    if (vinylTab === 'favorite') {
      return VINYL_SHAPES.filter((s) => favShapeIds.includes(s.id));
    }
    return VINYL_SHAPES;
  }, [vinylTab, favShapeIds]);

  const displayedFlags = useMemo(() => {
    const base =
      vinylTab === 'favorite'
        ? COUNTRY_FLAGS.filter((f) => favShapeIds.includes(f.id))
        : COUNTRY_FLAGS;
    const q = flagSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter((f) => f.label.toLowerCase().includes(q) || f.id.toLowerCase().includes(q));
  }, [vinylTab, favShapeIds, flagSearch]);

  const displayedStickers = useMemo(() => {
    return filterStickers(stickerSearch, stickerCategory, vinylTab === 'favorite', favShapeIds);
  }, [vinylTab, favShapeIds, stickerSearch, stickerCategory]);

  const activeDecalList =
    trayMode === 'VINYLS'
      ? displayedVinylShapes
      : trayMode === 'FLAGS'
        ? displayedFlags
        : trayMode === 'STICKERS'
          ? displayedStickers
          : [];

  const virtualTotalCount = trayMode === 'WHEELS' ? WHEEL_CATALOG.length : activeDecalList.length;
  const virtualStartIdx = Math.max(
    0,
    Math.floor(scrollLeftPx / VIRTUAL_TILE_STEP) - VIRTUAL_OVERSCAN,
  );
  const visibleTileCount = Math.ceil(viewportWidthPx / VIRTUAL_TILE_STEP) + VIRTUAL_OVERSCAN * 2;
  const virtualEndIdx = Math.min(virtualTotalCount, virtualStartIdx + visibleTileCount);
  const leftSpacerWidth = virtualStartIdx * VIRTUAL_TILE_STEP;
  const rightSpacerWidth = Math.max(0, (virtualTotalCount - virtualEndIdx) * VIRTUAL_TILE_STEP);

  // Wheel Sizer slider helpers (scoped to R | ALL | F)
  const wheelSizeVal =
    wheelScope === 'R'
      ? upgrade.wheelSizeRear
      : wheelScope === 'F'
        ? upgrade.wheelSizeFront
        : Number(((upgrade.wheelSizeFront + upgrade.wheelSizeRear) * 0.5).toFixed(2));
  const rimSizeVal =
    wheelScope === 'R'
      ? upgrade.rimSizeRear
      : wheelScope === 'F'
        ? upgrade.rimSizeFront
        : Number(((upgrade.rimSizeFront + upgrade.rimSizeRear) * 0.5).toFixed(2));
  const wheelWidthVal =
    wheelScope === 'R'
      ? upgrade.wheelWidthRear
      : wheelScope === 'F'
        ? upgrade.wheelWidthFront
        : Number(((upgrade.wheelWidthFront + upgrade.wheelWidthRear) * 0.5).toFixed(2));

  const updateWheelDimension = (dim: 'wheelSize' | 'rimSize' | 'wheelWidth', nextVal: number) => {
    const patch: Partial<VehicleUpgradeConfig> = {};
    if (dim === 'wheelSize') {
      if (wheelScope === 'F' || wheelScope === 'ALL') patch.wheelSizeFront = nextVal;
      if (wheelScope === 'R' || wheelScope === 'ALL') patch.wheelSizeRear = nextVal;
    } else if (dim === 'rimSize') {
      if (wheelScope === 'F' || wheelScope === 'ALL') patch.rimSizeFront = nextVal;
      if (wheelScope === 'R' || wheelScope === 'ALL') patch.rimSizeRear = nextVal;
    } else if (dim === 'wheelWidth') {
      if (wheelScope === 'F' || wheelScope === 'ALL') patch.wheelWidthFront = nextVal;
      if (wheelScope === 'R' || wheelScope === 'ALL') patch.wheelWidthRear = nextVal;
    }
    updateVehicleUpgrade(car.id, patch);
  };

  const handleDotLeftPct = Math.max(4, Math.min(96, (hue / 360) * 100));
  const handleDotTopPct = Math.max(4, Math.min(96, spectrumY * 100));

  const lowerTargetBarText =
    paintTarget === 'WINDOW'
      ? 'COLOR'
      : paintTarget === 'BODY KIT'
        ? 'PART'
        : paintTarget === 'WHEELS'
          ? 'MAIN'
          : paintTarget === 'CALIPERS'
            ? 'CALIPER'
            : paintTarget === 'VINYL' && activeLayer
              ? VINYL_SIDE_LABELS[activeLayer.side]
              : currentCarFinishMode;

  const isTextLayerActive = activeLayer?.shapeId === 'letter_t';
  const showActiveDecalControls = Boolean(
    activeLayer && showGizmo && trayMode !== 'WHEELS' && trayMode !== 'BODY' && !pendingPlaceShape,
  );
  const activeLayerThumb = activeLayer ? getDecalThumbnailUrl(activeLayer.shapeId, '#FFFFFF') : '';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* ====================================================================
          FULL-SCREEN TAP-ON-BODY PLACEMENT LAYER (when a sticker/vinyl is picked)
          Quick tap places decal on car body; drag still lets user orbit camera!
      ==================================================================== */}
      {pendingPlaceShape && (
        <div
          data-testid="decal-tap-placement-layer"
          onPointerDown={handlePlacementPointerDown}
          onPointerUp={handlePlacementPointerUp}
          className="pointer-events-auto fixed inset-0 z-10 cursor-crosshair"
        />
      )}

      {pendingPlaceShape && (
        <div className="pointer-events-auto fixed top-11 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-[2px] border border-sky-300/75 bg-slate-950/88 px-2.5 py-1 text-white shadow-lg">
          <span className="font-display text-[10px] font-bold uppercase tracking-wider text-sky-200 whitespace-nowrap">
            Tap car body to place &quot;{pendingPlaceShape.label}&quot;
          </span>
          <button
            type="button"
            onClick={() =>
              commitPlaceShapeAt(
                pendingPlaceShape,
                pendingPlaceShape.id === 'twin_stripe' ? 'top' : 'side_both',
                0,
                0.04,
              )
            }
            className="rounded-[2px] border border-white/40 bg-[#135b8d] px-1.5 py-0.5 font-display text-[9px] font-extrabold uppercase text-white hover:bg-[#1972b0] whitespace-nowrap"
          >
            Center
          </button>
          <button
            type="button"
            onClick={() => setPendingPlaceShape(null)}
            className="rounded-[2px] border border-white/35 bg-white/10 px-1.5 py-0.5 font-display text-[9px] font-extrabold uppercase text-white hover:bg-red-600/80 whitespace-nowrap"
          >
            Cancel
          </button>
        </div>
      )}

      {/* ====================================================================
          ON-BODY INTERACTIVE GIZMO (Move / Scale / Rotate handles on car body)
          Matches IMG_6413 & IMG_6414
      ==================================================================== */}
      {showActiveDecalControls && activeLayer && (
        <div className="pointer-events-none fixed inset-0 z-20">
          <svg
            ref={gizmoSvgRef}
            className="pointer-events-none fixed inset-0 h-full w-full transition-opacity duration-100"
            style={{ opacity: 0 }}
          >
            <line
              ref={gizmoLineScaleRef}
              stroke="rgba(56,189,248,0.8)"
              strokeWidth="1.5"
              strokeDasharray="3 2"
            />
            <line
              ref={gizmoLineRotRef}
              stroke="rgba(56,189,248,0.8)"
              strokeWidth="1.5"
              strokeDasharray="3 2"
            />
          </svg>

          {/* Center Move Handle */}
          <button
            ref={gizmoMoveBtnRef}
            type="button"
            aria-label="Drag to move decal on car body"
            disabled={activeLayer.locked}
            onPointerDown={(e) => startHandleDrag('move', e)}
            style={{ opacity: 0, left: 0, top: 0 }}
            className="pointer-events-auto fixed flex h-7 w-7 items-center justify-center rounded-full border border-sky-200/90 bg-sky-500/55 text-white shadow cursor-grab active:cursor-grabbing disabled:opacity-30 touch-none"
          >
            <Move className="h-3.5 w-3.5 stroke-[2.4]" />
          </button>

          {/* Top-Left Scale Handle */}
          <button
            ref={gizmoScaleBtnRef}
            type="button"
            aria-label="Drag to resize decal"
            disabled={activeLayer.locked}
            onPointerDown={(e) => startHandleDrag('scale_widen', e)}
            style={{ opacity: 0, left: 0, top: 0 }}
            className="pointer-events-auto fixed flex h-6 w-6 items-center justify-center rounded-full border border-sky-200/90 bg-sky-600/60 text-white shadow cursor-nwse-resize disabled:opacity-30 touch-none"
          >
            <MoveDiagonal2 className="h-3 w-3 stroke-[2.4]" />
          </button>

          {/* Top-Right Rotate Handle */}
          <button
            ref={gizmoRotBtnRef}
            type="button"
            aria-label="Drag to rotate decal"
            disabled={activeLayer.locked}
            onPointerDown={(e) => startHandleDrag('rotate', e)}
            style={{ opacity: 0, left: 0, top: 0 }}
            className="pointer-events-auto fixed flex h-6 w-6 items-center justify-center rounded-full border border-sky-200/90 bg-sky-600/60 text-white shadow cursor-crosshair disabled:opacity-30 touch-none"
          >
            <RotateCw className="h-3 w-3 stroke-[2.4]" />
          </button>
        </div>
      )}

      {/* ====================================================================
          COMPACT LEFT-SIDE CPM DIAMOND CONTROL PAD (Widen / Height / Scale / Rotate)
          Matches IMG_6413 & IMG_6414
      ==================================================================== */}
      {showActiveDecalControls && activeLayer && (
        <div
          data-testid="decal-diamond-pad"
          className="pointer-events-auto fixed left-2.5 [@media(min-height:600px)]:left-4 top-1/2 -translate-y-[58%] z-30 flex flex-col items-center gap-2"
        >
          <div className="relative flex h-[96px] w-[106px] items-center justify-center">
            {/* Subtle axis guide hairlines */}
            <div className="pointer-events-none absolute left-[24px] top-1/2 h-[1.5px] w-[54px] -translate-y-1/2 bg-white/45" />
            <div className="pointer-events-none absolute left-[42px] top-[34px] h-[44px] w-[1.5px] -translate-x-1/2 bg-white/45" />
            <div className="pointer-events-none absolute left-[42px] top-[38px] h-[42px] w-[1.5px] origin-top -rotate-45 bg-white/45" />

            {/* Center diamond thumbnail */}
            <div className="relative z-10 flex h-10 w-10 -translate-x-2 rotate-45 items-center justify-center overflow-hidden rounded-[2px] border-2 border-white bg-slate-950/75 shadow-lg">
              {activeLayerThumb ? (
                <img
                  src={activeLayerThumb}
                  alt="Selected decal"
                  className="h-7 w-7 -rotate-45 object-contain"
                  draggable={false}
                />
              ) : (
                <span className="-rotate-45 text-[9px] font-bold text-white">T</span>
              )}
            </div>

            {/* Right: Horizontal Stretch / Widen (↔) */}
            <button
              type="button"
              aria-label="Drag to widen or shorten decal"
              disabled={activeLayer.locked}
              onPointerDown={(e) => startHandleDrag('pad_w', e)}
              title="Drag left/right to widen"
              className="absolute right-0 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full border border-white/85 bg-white/90 text-slate-900 shadow cursor-ew-resize hover:bg-sky-100 disabled:opacity-40 touch-none"
            >
              <MoveHorizontal className="h-3.5 w-3.5 stroke-[2.5]" />
            </button>

            {/* Bottom: Vertical Height (↕) */}
            <button
              type="button"
              aria-label="Drag to adjust decal height"
              disabled={activeLayer.locked}
              onPointerDown={(e) => startHandleDrag('pad_h', e)}
              title="Drag up/down for height"
              className="absolute bottom-0 left-[42px] -translate-x-1/2 flex h-7 w-7 items-center justify-center rounded-full border border-white/85 bg-white/90 text-slate-900 shadow cursor-ns-resize hover:bg-sky-100 disabled:opacity-40 touch-none"
            >
              <MoveVertical className="h-3.5 w-3.5 stroke-[2.5]" />
            </button>

            {/* Bottom-right diagonal: Uniform Scale (⤢) */}
            <button
              type="button"
              aria-label="Drag to scale decal"
              disabled={activeLayer.locked}
              onPointerDown={(e) => startHandleDrag('pad_s', e)}
              title="Drag to resize"
              className="absolute bottom-2 right-2 flex h-6 w-6 items-center justify-center rounded-full border border-white/85 bg-white/90 text-slate-900 shadow cursor-nwse-resize hover:bg-sky-100 disabled:opacity-40 touch-none"
            >
              <MoveDiagonal2 className="h-3 w-3 stroke-[2.5]" />
            </button>
          </div>

          {/* Compact Rotation slider right below diamond */}
          <div className="flex w-[104px] items-center gap-1.5">
            <RotateCw className="h-3 w-3 shrink-0 text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" />
            <input
              type="range"
              aria-label="Decal rotation slider"
              min={-180}
              max={180}
              step={2}
              disabled={activeLayer.locked}
              value={activeLayer.rotationDeg || 0}
              onChange={(e) => updateActiveLayer({ rotationDeg: Number(e.target.value) })}
              className="h-1.5 w-full accent-white cursor-pointer"
            />
          </div>
        </div>
      )}

      {/* ====================================================================
          COMPACT TOP-RIGHT QUICK ACTIONS (Trash, Lock, Reset)
      ==================================================================== */}
      <div
        data-testid="workshop-top-actions"
        className={`pointer-events-auto fixed top-1.5 [@media(min-height:600px)]:top-2.5 z-30 flex items-center gap-1 transition-[right] ${
          trayMode === 'WHEELS'
            ? 'right-[166px] [@media(min-height:600px)]:right-[198px]'
            : 'right-2 [@media(min-height:600px)]:right-3.5'
        }`}
      >
        <button
          type="button"
          onClick={handleDeleteActiveVinyl}
          title="Delete selected decal"
          aria-label="Delete selected decal"
          disabled={!activeLayer}
          className="flex h-6 w-6 [@media(min-height:600px)]:h-7 [@media(min-height:600px)]:w-7 items-center justify-center rounded-[2px] border border-white/45 bg-slate-950/65 text-white transition-colors hover:bg-red-600/85 disabled:opacity-35"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={handleToggleActiveLock}
          title={activeLayer?.locked ? 'Unlock layer' : 'Lock layer'}
          aria-label={activeLayer?.locked ? 'Unlock decal layer' : 'Lock decal layer'}
          disabled={!activeLayer}
          className={`flex h-6 w-6 [@media(min-height:600px)]:h-7 [@media(min-height:600px)]:w-7 items-center justify-center rounded-[2px] border transition-colors disabled:opacity-35 ${
            activeLayer?.locked
              ? 'border-amber-400 bg-amber-500/85 text-slate-950'
              : 'border-white/45 bg-slate-950/65 text-white hover:bg-white/20'
          }`}
        >
          {activeLayer?.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
        </button>

        <span className="px-1 font-display text-[11px] font-extrabold tabular-nums text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.95)]">
          {upgrade.vinyls.length}/10
        </span>

        <button
          type="button"
          onClick={() => {
            resetVehicleUpgradeCategory(car, 'exterior');
            setSelectedLayerId(null);
            setShowGizmo(false);
            setPendingPlaceShape(null);
            setNotice(`Exterior reset to stock ${car.name}`);
          }}
          title="Reset all paint, wheels, tire text, and decals"
          aria-label="Reset all exterior customization"
          className="flex h-6 w-6 [@media(min-height:600px)]:h-7 [@media(min-height:600px)]:w-7 items-center justify-center rounded-[2px] border border-white/45 bg-slate-950/65 text-white transition-colors hover:bg-white/20"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* ====================================================================
          COMPACT RIGHT-SIDE VERTICAL LAYER & FLIP RAIL (matches IMG_6413/6414)
      ==================================================================== */}
      {showActiveDecalControls && activeLayer && (
        <div className="pointer-events-auto fixed right-2 [@media(min-height:600px)]:right-3.5 top-10 [@media(min-height:600px)]:top-12 z-30 flex flex-col items-end gap-1">
          {/* Active layer mini tile + flip/mirror actions */}
          <div className="flex items-start gap-1">
            <div className="flex flex-col gap-1">
              <button
                type="button"
                aria-label="Flip decal horizontally"
                disabled={activeLayer.locked}
                onClick={() => updateActiveLayer({ flipX: !activeLayer.flipX })}
                title="Flip horizontal"
                className={`flex h-6 w-6 items-center justify-center rounded-[2px] border text-white transition-colors disabled:opacity-35 ${
                  activeLayer.flipX
                    ? 'border-sky-300 bg-[#135b8d]'
                    : 'border-white/45 bg-slate-950/65 hover:bg-white/20'
                }`}
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Flip decal vertically"
                disabled={activeLayer.locked}
                onClick={() => updateActiveLayer({ flipY: !activeLayer.flipY })}
                title="Flip vertical"
                className={`flex h-6 w-6 items-center justify-center rounded-[2px] border text-white transition-colors disabled:opacity-35 ${
                  activeLayer.flipY
                    ? 'border-sky-300 bg-[#135b8d]'
                    : 'border-white/45 bg-slate-950/65 hover:bg-white/20'
                }`}
              >
                <FlipVertical2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Duplicate decal"
                onClick={handleDuplicateActiveLayer}
                title="Duplicate"
                className="flex h-6 w-6 items-center justify-center rounded-[2px] border border-white/45 bg-slate-950/65 text-white hover:bg-white/20"
              >
                <Copy className="h-3 w-3" />
              </button>
            </div>

            {/* Layer thumbnail stack */}
            <div className="flex max-h-[124px] flex-col gap-1 overflow-y-auto no-scrollbar">
              {upgrade.vinyls
                .slice()
                .reverse()
                .map((layer) => {
                  const isSel = layer.id === activeLayer.id;
                  const thumb = getDecalThumbnailUrl(layer.shapeId, '#FFFFFF');
                  return (
                    <button
                      key={layer.id}
                      type="button"
                      onClick={() => {
                        setSelectedLayerId(layer.id);
                        setShowGizmo(true);
                        setPaintTarget('VINYL');
                      }}
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border-2 bg-slate-950/75 transition-colors ${
                        isSel
                          ? 'border-[#22c55e]'
                          : 'border-white/35 opacity-75 hover:opacity-100'
                      }`}
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt="Layer"
                          className="h-6 w-6 object-contain pointer-events-none"
                          draggable={false}
                        />
                      ) : (
                        <span className="text-[8px] font-bold text-white">T</span>
                      )}
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          CPM-Style Floating X (Cancel/Remove) & Check (Confirm/Install) Stack
          Appears beside the car when tapping a body swap or wheel option!
      ==================================================================== */}
      {((trayMode === 'BODY' && pendingBodyKit) || (trayMode === 'WHEELS' && pendingWheel)) && (
        <div
          data-testid="workshop-confirm-stack"
          className="pointer-events-auto fixed left-7 sm:left-11 top-[46%] -translate-y-1/2 z-40 flex flex-col gap-1 rounded-[4px] bg-slate-950/55 p-1 shadow-[0_4px_14px_rgba(0,0,0,0.45)] backdrop-blur-[2px]"
        >
          <button
            type="button"
            data-testid="workshop-cancel-part"
            aria-label="Cancel or remove part"
            title="Cancel / Remove"
            onClick={() => {
              if (trayMode === 'BODY') handleCancelPendingBodyKit();
              else handleCancelPendingWheel();
            }}
            className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-[3px] bg-white text-black shadow hover:bg-slate-100 active:scale-95 transition-transform cursor-pointer"
          >
            <X className="h-5 w-5 stroke-[3.5]" />
          </button>
          <button
            type="button"
            data-testid="workshop-confirm-part"
            aria-label="Confirm and install part"
            title="Confirm / Install"
            onClick={() => {
              if (trayMode === 'BODY') handleConfirmPendingBodyKit();
              else handleConfirmPendingWheel();
            }}
            className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-[3px] bg-[#1471a1] text-white shadow hover:bg-[#1982b8] active:scale-95 transition-transform cursor-pointer"
          >
            <Check className="h-5 w-5 stroke-[3.5]" />
          </button>
        </div>
      )}

      {/* ====================================================================
          COMPACT TOP-RIGHT WHEEL SIZER (Car Silhouette R — ALL — F + Sliders)
          Matches IMG_6415 cleanly without obstructing the car!
      ==================================================================== */}
      {trayMode === 'WHEELS' && (
        <div
          data-testid="wheel-sizer-panel"
          className="pointer-events-auto fixed top-1 [@media(min-height:600px)]:top-2.5 right-2 [@media(min-height:600px)]:right-3.5 z-30 flex w-[152px] [@media(min-height:600px)]:w-[180px] flex-col gap-1 text-white"
        >
          {/* Minimalist White Car Silhouette + R — ALL — F Axle Switch */}
          <div className="flex flex-col items-center">
            <svg viewBox="0 0 120 34" className="h-7 w-[112px] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
              <path
                d="M12 24 L10 18 L24 14 L42 6 L78 6 L96 14 L110 18 L108 24"
                fill="none"
                stroke="#ffffff"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              <line x1="36" y1="24" x2="84" y2="24" stroke="#ffffff" strokeWidth="2.4" />
              <circle cx="25" cy="24" r="7.5" fill="rgba(15,23,42,0.85)" stroke="#ffffff" strokeWidth="2.4" />
              <circle cx="95" cy="24" r="7.5" fill="rgba(15,23,42,0.85)" stroke="#ffffff" strokeWidth="2.4" />
            </svg>
            <div className="relative mt-0.5 flex w-full items-center justify-between px-1">
              <div className="pointer-events-none absolute left-2 right-2 top-1/2 h-[1.5px] -translate-y-1/2 bg-white/60" />
              {(['R', 'ALL', 'F'] as const).map((scope) => {
                const active = wheelScope === scope;
                return (
                  <button
                    key={scope}
                    type="button"
                    aria-label={`Wheel axle ${scope}`}
                    onClick={() => setWheelScope(scope)}
                    className={`relative z-10 flex h-5 items-center justify-center rounded-full px-1.5 font-display text-[9px] font-extrabold uppercase transition-colors ${
                      active
                        ? 'bg-white text-slate-950 shadow'
                        : 'text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] hover:text-amber-200'
                    }`}
                  >
                    {scope}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex flex-col gap-0 text-[8px] [@media(min-height:600px)]:text-[9px] font-extrabold uppercase tracking-wider [text-shadow:0_1px_2px_rgba(0,0,0,0.95)]">
            <input
              type="range"
              aria-label="Wheel size"
              min={0.74}
              max={1.3}
              step={0.01}
              value={wheelSizeVal}
              onChange={(e) => updateWheelDimension('wheelSize', Number(e.target.value))}
              className="h-2.5 w-full accent-white cursor-pointer"
            />
            <div className="flex items-center justify-between">
              <span>WHEEL SIZE</span>
              <span className="font-mono text-sky-200 tabular-nums">{wheelSizeVal.toFixed(2)}x</span>
            </div>
          </label>

          <label className="flex flex-col gap-0 text-[8px] [@media(min-height:600px)]:text-[9px] font-extrabold uppercase tracking-wider [text-shadow:0_1px_2px_rgba(0,0,0,0.95)]">
            <input
              type="range"
              aria-label="Rim size"
              min={0.72}
              max={1.28}
              step={0.01}
              value={rimSizeVal}
              onChange={(e) => updateWheelDimension('rimSize', Number(e.target.value))}
              className="h-2.5 w-full accent-white cursor-pointer"
            />
            <div className="flex items-center justify-between">
              <span>RIM SIZE</span>
              <span className="font-mono text-sky-200 tabular-nums">{rimSizeVal.toFixed(2)}x</span>
            </div>
          </label>

          <label className="flex flex-col gap-0 text-[8px] [@media(min-height:600px)]:text-[9px] font-extrabold uppercase tracking-wider [text-shadow:0_1px_2px_rgba(0,0,0,0.95)]">
            <input
              type="range"
              aria-label="Wheel width"
              min={0.7}
              max={1.5}
              step={0.01}
              value={wheelWidthVal}
              onChange={(e) => updateWheelDimension('wheelWidth', Number(e.target.value))}
              className="h-2.5 w-full accent-white cursor-pointer"
            />
            <div className="flex items-center justify-between">
              <span>WIDTH</span>
              <span className="font-mono text-sky-200 tabular-nums">{wheelWidthVal.toFixed(2)}x</span>
            </div>
          </label>

          <button
            type="button"
            onClick={() => {
              resetVehicleUpgradeCategory(car, 'wheel_size');
              setNotice('Wheel size reset');
            }}
            className="flex h-5 items-center justify-center gap-1 rounded-[2px] border border-white/45 bg-slate-950/60 font-display text-[8px] font-extrabold uppercase tracking-wider text-white hover:bg-[#135b8d]"
          >
            <RotateCcw className="h-2.5 w-2.5" />
            <span>RESET WHEEL SIZE</span>
          </button>
        </div>
      )}

      {notice && !pendingPlaceShape && (
        <div className="pointer-events-none fixed top-2 left-1/2 -translate-x-1/2 z-30 rounded-[3px] border border-white/25 bg-slate-950/75 px-2.5 py-0.5 font-display text-[9px] font-bold uppercase tracking-wider text-white/95 shadow">
          {notice}
        </div>
      )}

      {/* ====================================================================
          COMPACT SIDE-CAR TEXT EDITOR (left of Bottom-Right Color Picker!)
          - In WHEELS mode: edits curved text written on the BLACK TIRE FLESH (IMG_6415!)
          - In VINYL/TEXT mode: edits the selected "T" body decal text (IMG_6414!)
      ==================================================================== */}
      {trayMode === 'WHEELS' && (
        <div
          data-testid="tire-text-editor"
          className="pointer-events-auto fixed bottom-1.5 [@media(min-height:600px)]:bottom-3 right-[162px] [@media(min-height:600px)]:right-[194px] z-30 flex w-[124px] [@media(min-height:600px)]:w-[138px] flex-col gap-1 rounded-[2px] border border-white/40 bg-slate-950/75 p-1 text-white"
        >
          {/* Font cycle bar */}
          <div className="flex h-5 items-center justify-between overflow-hidden rounded-[2px] bg-white/90 text-slate-950">
            <button
              type="button"
              aria-label="Previous tire text font"
              onClick={() => {
                const cur = DECAL_FONTS.indexOf(upgrade.tireTextFont || 'Arial');
                const next = DECAL_FONTS[(cur - 1 + DECAL_FONTS.length) % DECAL_FONTS.length];
                updateVehicleUpgrade(car.id, { tireTextFont: next });
              }}
              className="flex h-full w-4 items-center justify-center text-[#135b8d] hover:bg-slate-200"
            >
              <ChevronLeft className="h-3 w-3 stroke-[3]" />
            </button>
            <span className="truncate font-display text-[9px] font-extrabold">
              {upgrade.tireTextFont || 'Arial'}
            </span>
            <button
              type="button"
              aria-label="Next tire text font"
              onClick={() => {
                const cur = DECAL_FONTS.indexOf(upgrade.tireTextFont || 'Arial');
                const next = DECAL_FONTS[(cur + 1) % DECAL_FONTS.length];
                updateVehicleUpgrade(car.id, { tireTextFont: next });
              }}
              className="flex h-full w-4 items-center justify-center text-[#135b8d] hover:bg-slate-200"
            >
              <ChevronRight className="h-3 w-3 stroke-[3]" />
            </button>
          </div>

          <div className="flex items-center justify-between text-[8px] font-extrabold uppercase">
            <label className="flex items-center gap-0.5 cursor-pointer">
              <input
                type="checkbox"
                checked={upgrade.tireTextBold !== false}
                onChange={(e) => updateVehicleUpgrade(car.id, { tireTextBold: e.target.checked })}
                className="h-2.5 w-2.5 accent-[#135b8d]"
              />
              <span>BOLD</span>
            </label>
            <label className="flex items-center gap-0.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(upgrade.tireTextItalic)}
                onChange={(e) => updateVehicleUpgrade(car.id, { tireTextItalic: e.target.checked })}
                className="h-2.5 w-2.5 accent-[#135b8d]"
              />
              <span>ITALIC</span>
            </label>
          </div>

          <input
            type="text"
            value={upgrade.tireText || ''}
            maxLength={18}
            aria-label="Tire sidewall text"
            onChange={(e) => updateVehicleUpgrade(car.id, { tireText: e.target.value })}
            placeholder="TIRE TEXT..."
            className="h-6 w-full rounded-[2px] border border-white/35 bg-black/75 px-1.5 text-center font-display text-[9px] font-bold uppercase tracking-wider text-white placeholder:text-white/45 focus:border-sky-300 focus:outline-none"
          />

          <div className="flex items-center justify-between gap-0.5">
            {TIRE_TEXT_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Tire text color ${hex}`}
                onClick={() => updateVehicleUpgrade(car.id, { tireTextColorHex: hex })}
                style={{ backgroundColor: hex }}
                className={`h-3.5 w-3.5 rounded-[2px] border ${
                  (upgrade.tireTextColorHex || '#FFFFFF').toUpperCase() === hex
                    ? 'border-white ring-1 ring-sky-400'
                    : 'border-white/35'
                }`}
              />
            ))}
            {upgrade.tireText && (
              <button
                type="button"
                aria-label="Clear tire text"
                onClick={() => updateVehicleUpgrade(car.id, { tireText: '' })}
                className="flex h-3.5 w-3.5 items-center justify-center rounded-[2px] bg-white/15 text-white hover:bg-red-600"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {trayMode !== 'WHEELS' && isTextLayerActive && activeLayer && (
        <div
          data-testid="custom-text-editor"
          className="pointer-events-auto fixed bottom-1.5 [@media(min-height:600px)]:bottom-3 right-[162px] [@media(min-height:600px)]:right-[194px] z-30 flex w-[124px] [@media(min-height:600px)]:w-[138px] flex-col gap-1 rounded-[2px] border border-white/40 bg-slate-950/75 p-1 text-white"
        >
          <div className="flex h-5 items-center justify-between overflow-hidden rounded-[2px] bg-white/90 text-slate-950">
            <button
              type="button"
              aria-label="Previous text font"
              disabled={activeLayer.locked}
              onClick={() => {
                const cur = DECAL_FONTS.indexOf(activeLayer.fontFamily ?? 'Arial');
                const next = DECAL_FONTS[(cur - 1 + DECAL_FONTS.length) % DECAL_FONTS.length];
                updateActiveLayer({ fontFamily: next });
              }}
              className="flex h-full w-4 items-center justify-center text-[#135b8d] hover:bg-slate-200 disabled:opacity-45"
            >
              <ChevronLeft className="h-3 w-3 stroke-[3]" />
            </button>
            <span className="truncate font-display text-[9px] font-extrabold">
              {activeLayer.fontFamily ?? 'Arial'}
            </span>
            <button
              type="button"
              aria-label="Next text font"
              disabled={activeLayer.locked}
              onClick={() => {
                const cur = DECAL_FONTS.indexOf(activeLayer.fontFamily ?? 'Arial');
                const next = DECAL_FONTS[(cur + 1) % DECAL_FONTS.length];
                updateActiveLayer({ fontFamily: next });
              }}
              className="flex h-full w-4 items-center justify-center text-[#135b8d] hover:bg-slate-200 disabled:opacity-45"
            >
              <ChevronRight className="h-3 w-3 stroke-[3]" />
            </button>
          </div>

          <div className="flex items-center justify-between text-[8px] font-extrabold uppercase">
            <label className="flex items-center gap-0.5 cursor-pointer">
              <input
                type="checkbox"
                checked={activeLayer.bold !== false}
                disabled={activeLayer.locked}
                onChange={(e) => updateActiveLayer({ bold: e.target.checked })}
                className="h-2.5 w-2.5 accent-[#135b8d]"
              />
              <span>BOLD</span>
            </label>
            <label className="flex items-center gap-0.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(activeLayer.italic)}
                disabled={activeLayer.locked}
                onChange={(e) => updateActiveLayer({ italic: e.target.checked })}
                className="h-2.5 w-2.5 accent-[#135b8d]"
              />
              <span>ITALIC</span>
            </label>
          </div>

          <input
            type="text"
            value={activeLayer.text ?? 'Text'}
            maxLength={24}
            aria-label="Custom decal text"
            disabled={activeLayer.locked}
            onChange={(e) => updateActiveLayer({ text: e.target.value })}
            placeholder="TEXT..."
            className="h-6 w-full rounded-[2px] border border-white/35 bg-black/75 px-1.5 text-center font-display text-[9px] font-bold uppercase tracking-wider text-white placeholder:text-white/45 focus:border-sky-300 focus:outline-none disabled:opacity-50"
          />
        </div>
      )}

      {/* ====================================================================
          COMPACT BOTTOM-RIGHT COLOR PICKER (< CAR / WINDOW / RIMS / CALIPERS / VINYL >)
          Matches IMG_6413, IMG_6414 & IMG_6415
      ==================================================================== */}
      <div
        data-testid="color-picker-panel"
        className="pointer-events-auto fixed right-2 [@media(min-height:600px)]:right-3.5 bottom-1.5 [@media(min-height:600px)]:bottom-3 z-30 flex items-end gap-1"
      >
        {/* Reset + Vertical Brightness Bar */}
        <div className="flex flex-col items-center justify-end gap-1 pb-0.5">
          <button
            type="button"
            onClick={handleResetTargetPaint}
            title={`Reset ${paintTarget.toLowerCase()} color`}
            aria-label={`Reset ${paintTarget.toLowerCase()} color`}
            className="flex h-4 w-4 items-center justify-center rounded-full border border-white/60 bg-slate-950/60 text-white hover:bg-[#135b8d]"
          >
            <RotateCcw className="h-2.5 w-2.5" />
          </button>
          <div
            ref={brightnessTrackRef}
            role="slider"
            aria-label="Color brightness"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(val * 100)}
            tabIndex={0}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              isDraggingPickerRef.current = true;
              setDraggingBrightness(true);
              pickFromBrightnessBar(e.clientY);
            }}
            onPointerMove={(e) => {
              if (!draggingBrightness) return;
              pickFromBrightnessBar(e.clientY);
            }}
            onPointerUp={(e) => {
              isDraggingPickerRef.current = false;
              setDraggingBrightness(false);
              flushPaintPersist();
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }}
            onPointerCancel={() => {
              isDraggingPickerRef.current = false;
              setDraggingBrightness(false);
              flushPaintPersist();
            }}
            className="relative flex h-[78px] [@media(min-height:600px)]:h-[100px] w-4 items-center justify-center cursor-ns-resize touch-none"
          >
            <div className="h-full w-1.5 rounded-full border border-white/50 bg-gradient-to-b from-white via-slate-500 to-black pointer-events-none" />
            <div
              style={{ bottom: `${Math.round(val * 88 + 2)}%` }}
              className="pointer-events-none absolute left-1/2 -translate-x-1/2 h-2.5 w-3 rounded-[1px] border border-white bg-[#135b8d] shadow"
            />
          </div>
        </div>

        {/* Main Spectrum Card */}
        <div className="relative flex w-[134px] [@media(min-height:600px)]:w-[162px] flex-col gap-0.5">
          <div className="overflow-hidden rounded-[2px] border border-white/55 bg-slate-950/35 shadow-xl">
            <div className="flex h-5 [@media(min-height:600px)]:h-6 items-center justify-between bg-white text-slate-950">
              <button
                type="button"
                aria-label="Previous paint target"
                onClick={() => handleCycleTarget(-1)}
                className="flex h-full w-5 items-center justify-center text-[#135b8d] hover:bg-slate-200"
              >
                <ChevronLeft className="h-3.5 w-3.5 stroke-[3]" />
              </button>
              <span
                data-testid="paint-target-label"
                className="font-display text-[10px] [@media(min-height:600px)]:text-[11px] font-extrabold uppercase tracking-wider"
              >
                {paintTarget === 'WHEELS' ? 'RIMS' : paintTarget}
              </span>
              <button
                type="button"
                aria-label="Next paint target"
                onClick={() => handleCycleTarget(1)}
                className="flex h-full w-5 items-center justify-center text-[#135b8d] hover:bg-slate-200"
              >
                <ChevronRight className="h-3.5 w-3.5 stroke-[3]" />
              </button>
            </div>

            <div
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                isDraggingPickerRef.current = true;
                setDraggingSpectrum(true);
                pickFromSpectrum(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (!draggingSpectrum) return;
                pickFromSpectrum(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                isDraggingPickerRef.current = false;
                setDraggingSpectrum(false);
                flushPaintPersist();
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
              onPointerCancel={() => {
                isDraggingPickerRef.current = false;
                setDraggingSpectrum(false);
                flushPaintPersist();
              }}
              className="relative h-[58px] [@media(min-height:600px)]:h-[78px] w-full cursor-crosshair touch-none"
            >
              <canvas
                ref={spectrumCanvasRef}
                width={162}
                height={78}
                className="h-full w-full block"
              />
              <div
                style={{
                  left: `${handleDotLeftPct}%`,
                  top: `${handleDotTopPct}%`,
                  backgroundColor: /^#[0-9A-Fa-f]{6}$/.test(hexDraft) ? hexDraft : '#1D4ED8',
                }}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-3 w-3 rounded-full border-2 border-[#0284c7] ring-1 ring-white shadow"
              />
            </div>

            <div className="flex h-5 items-center justify-between bg-white text-slate-950">
              <button
                type="button"
                aria-label="Previous finish mode"
                onClick={() => handleCycleFinishOrSide(-1)}
                className="flex h-full w-5 items-center justify-center text-[#135b8d] hover:bg-slate-200"
              >
                <ChevronLeft className="h-3.5 w-3.5 stroke-[3]" />
              </button>
              <span className="font-display text-[9px] [@media(min-height:600px)]:text-[10px] font-extrabold uppercase tracking-wider">
                {lowerTargetBarText}
              </span>
              <button
                type="button"
                aria-label="Next finish mode"
                onClick={() => handleCycleFinishOrSide(1)}
                className="flex h-full w-5 items-center justify-center text-[#135b8d] hover:bg-slate-200"
              >
                <ChevronRight className="h-3.5 w-3.5 stroke-[3]" />
              </button>
            </div>
          </div>

          <div className="flex h-5 items-center justify-between gap-1 rounded-[2px] border border-white/45 bg-slate-950/85 px-1.5">
            <input
              type="text"
              value={hexDraft}
              maxLength={7}
              aria-label="Hex color code"
              onChange={(e) => {
                const raw = e.target.value.toUpperCase();
                setHexDraft(raw);
                if (/^#[0-9A-F]{6}$/.test(raw)) {
                  const parsed = hexToHsv(raw);
                  if (parsed) {
                    if (parsed.s > 0.005 && parsed.v > 0.005) setHue(parsed.h);
                    setSat(parsed.s);
                    setVal(parsed.v);
                    setSpectrumY(parsed.v < 0.995 ? 0.5 + (1 - parsed.v) * 0.5 : parsed.s * 0.5);
                  }
                  applyHexToActiveTarget(raw, true);
                }
              }}
              placeholder="#FFFFFF"
              className="w-full bg-transparent text-center font-display text-[9px] font-bold uppercase tracking-wider text-white placeholder:text-white/60 focus:outline-none"
            />
            <span className="shrink-0 font-display text-[9px] font-extrabold text-emerald-300">
              ₦0
            </span>
          </div>
        </div>
      </div>

      {/* ====================================================================
          COMPACT BOTTOM-LEFT / CENTER TRAY (< VINYLS | WHEELS | FLAGS | STICKERS | EDIT >)
      ==================================================================== */}
      <div
        className={`pointer-events-none fixed left-2 [@media(min-height:600px)]:left-3.5 bottom-1.5 [@media(min-height:600px)]:bottom-3 z-30 flex flex-col gap-1 ${
          trayMode === 'WHEELS' || isTextLayerActive
            ? 'right-[296px] [@media(min-height:600px)]:right-[344px]'
            : 'right-[166px] [@media(min-height:600px)]:right-[196px]'
        }`}
      >
        {/* Top Action Row: CPM Decal Buttons (✓ ✕ Copy Reset ★) + Mode Switcher */}
        <div className="pointer-events-auto flex flex-wrap items-end justify-between gap-1">
          <div className="flex items-center gap-1">
            {showActiveDecalControls && activeLayer ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Done editing decal"
                  onClick={() => setShowGizmo(false)}
                  title="Done"
                  className="flex h-6 w-6 items-center justify-center rounded-[2px] border border-sky-300/80 bg-[#135b8d] text-white hover:bg-[#1972b0]"
                >
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                </button>
                <button
                  type="button"
                  aria-label="Remove decal"
                  disabled={activeLayer.locked}
                  onClick={handleDeleteActiveVinyl}
                  title="Remove"
                  className="flex h-6 w-6 items-center justify-center rounded-[2px] border border-white/55 bg-white text-slate-950 hover:bg-red-500 hover:text-white disabled:opacity-40"
                >
                  <X className="h-3.5 w-3.5 stroke-[3]" />
                </button>
                <button
                  type="button"
                  aria-label="Duplicate active decal"
                  onClick={handleDuplicateActiveLayer}
                  title="Duplicate"
                  className="flex h-6 w-6 items-center justify-center rounded-[2px] border border-white/45 bg-slate-950/75 text-white hover:bg-white/20"
                >
                  <Copy className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  aria-label="Favorite active decal shape"
                  onClick={() => toggleFavoriteVinylShape(activeLayer.shapeId)}
                  title="Favorite"
                  className="flex h-6 w-6 items-center justify-center rounded-[2px] border border-white/45 bg-slate-950/75 text-white hover:text-amber-300"
                >
                  <Star
                    className={`h-3 w-3 ${
                      favShapeIds.includes(activeLayer.shapeId)
                        ? 'fill-amber-400 text-amber-400'
                        : ''
                    }`}
                  />
                </button>
              </div>
            ) : trayMode === 'BODY' && bodyKitCatalog ? (
              <div className="flex items-center gap-1">
                {bodyKitCatalog.presets.map((preset) => {
                  const isActivePreset = matchesBodyKitPreset(
                    bodyKitCatalog,
                    preset,
                    upgrade.bodyKitSlots,
                  );
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectBodyKitPreset(preset)}
                      className={`rounded-[2px] border px-2 py-0.5 font-display text-[9px] font-extrabold uppercase tracking-wider transition-colors ${
                        isActivePreset
                          ? 'border-[#22c55e] bg-emerald-600/85 text-white'
                          : 'border-white/55 bg-slate-950/75 text-white hover:bg-white/15'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            ) : trayMode !== 'WHEELS' && trayMode !== 'EDIT' ? (
              <div className="flex overflow-hidden rounded-[2px] border border-white/55 bg-slate-950/75">
                <button
                  type="button"
                  onClick={() => setVinylTab('all')}
                  className={`px-2 py-0.5 font-display text-[9px] font-extrabold uppercase tracking-wider transition-colors ${
                    vinylTab === 'all' ? 'bg-[#135b8d] text-white' : 'text-white hover:bg-white/15'
                  }`}
                >
                  ALL
                </button>
                <button
                  type="button"
                  onClick={() => setVinylTab('favorite')}
                  className={`border-l border-white/45 px-2 py-0.5 font-display text-[9px] font-extrabold uppercase tracking-wider transition-colors ${
                    vinylTab === 'favorite'
                      ? 'bg-[#135b8d] text-white'
                      : 'text-white hover:bg-white/15'
                  }`}
                >
                  FAV
                </button>
              </div>
            ) : (
              <span className="font-display text-[9px] font-extrabold uppercase tracking-wider text-white/90 [text-shadow:0_1px_2px_rgba(0,0,0,0.9)]">
                {trayMode === 'WHEELS' ? `${WHEEL_CATALOG.length} TIRES · ₦0` : 'EDIT LAYER'}
              </span>
            )}
          </div>

          {/* Center-right Mode Switcher (< VINYLS | [BODY] | WHEELS | FLAGS | STICKERS | EDIT >) */}
          <div className="flex items-center gap-1">
            <div className="hidden xl:flex items-center overflow-hidden rounded-[2px] border border-white/45 bg-slate-950/75">
              {availableTrayModes.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setTrayMode(m);
                    setBarCollapsed(false);
                  }}
                  className={`px-1.5 py-0.5 font-display text-[9px] font-extrabold uppercase tracking-wider transition-colors ${
                    trayMode === m
                      ? 'bg-[#135b8d] text-white'
                      : 'text-white/85 hover:bg-white/15'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setBarCollapsed((c) => !c)}
              aria-label={barCollapsed ? 'Expand tray' : 'Collapse tray'}
              className="flex h-5 w-5 items-center justify-center text-white/90 hover:text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
            >
              {barCollapsed ? (
                <ChevronUp className="h-3.5 w-3.5 stroke-[2.8]" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 stroke-[2.8]" />
              )}
            </button>

            <div className="flex h-5 [@media(min-height:600px)]:h-6 items-center overflow-hidden rounded-[2px] border border-white/55 bg-white text-slate-950 shadow">
              <button
                type="button"
                aria-label="Previous customization category"
                onClick={() => handleCycleTrayMode(-1)}
                className="flex h-full w-5 items-center justify-center bg-[#135b8d] text-white hover:bg-[#1972b0]"
              >
                <ChevronLeft className="h-3.5 w-3.5 stroke-[3]" />
              </button>
              <span
                data-testid="workshop-tray-mode-label"
                className="min-w-[64px] text-center font-display text-[10px] font-extrabold uppercase tracking-wider"
              >
                {trayMode}
              </span>
              <button
                type="button"
                aria-label="Next customization category"
                onClick={() => handleCycleTrayMode(1)}
                className="flex h-full w-5 items-center justify-center bg-[#135b8d] text-white hover:bg-[#1972b0]"
              >
                <ChevronRight className="h-3.5 w-3.5 stroke-[3]" />
              </button>
            </div>
          </div>
        </div>

        {/* Sub-filter Strip for FLAGS search & STICKERS 2,400+ categories + search */}
        {!barCollapsed && trayMode === 'FLAGS' && (
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-[2px] border border-white/35 bg-slate-950/75 px-2 py-0.5 text-white">
            <Search className="h-3 w-3 shrink-0 text-white/75" />
            <input
              type="text"
              value={flagSearch}
              onChange={(e) => setFlagSearch(e.target.value)}
              aria-label="Search country flags"
              placeholder={`Search ${COUNTRY_FLAGS.length} flags...`}
              className="w-full bg-transparent font-display text-[10px] font-bold text-white placeholder:text-white/60 focus:outline-none"
            />
            {flagSearch && (
              <button
                type="button"
                onClick={() => setFlagSearch('')}
                className="text-[9px] font-extrabold uppercase text-sky-200"
              >
                CLEAR
              </button>
            )}
          </div>
        )}

        {!barCollapsed && trayMode === 'STICKERS' && (
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-[2px] border border-white/35 bg-slate-950/75 px-1.5 py-0.5 text-white">
            <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
              {STICKER_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setStickerCategory(cat.id)}
                  className={`shrink-0 rounded-[2px] border px-1.5 py-0.5 font-display text-[9px] font-extrabold uppercase transition-colors ${
                    stickerCategory === cat.id
                      ? 'border-sky-300 bg-[#135b8d] text-white'
                      : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            <div className="flex min-w-[90px] flex-1 items-center gap-1 border-l border-white/20 pl-1.5">
              <Search className="h-3 w-3 shrink-0 text-white/75" />
              <input
                type="text"
                value={stickerSearch}
                onChange={(e) => setStickerSearch(e.target.value)}
                aria-label="Search stickers"
                placeholder="Search..."
                className="w-full bg-transparent font-display text-[10px] font-bold text-white placeholder:text-white/60 focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Real Built-in GLB Body Swaps Strip — grouped cleanly step by step with zero blank black boxes */}
        {!barCollapsed && trayMode === 'BODY' && bodyKitCatalog && (
          <div
            data-testid="workshop-bodykit-strip"
            className="pointer-events-auto flex items-end gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
          >
            {bodyKitCatalog.slots.map((slot) => {
              const currentOptId =
                pendingBodyKit && pendingBodyKit.slotId === slot.id
                  ? pendingBodyKit.nextOptionId
                  : upgrade.bodyKitSlots?.[slot.id] || slot.defaultOptionId;
              const realOptions = slot.options.filter((opt) => {
                if (opt.id === 'stock' || opt.showNodes.length === 0) return false;
                if (bodyKitThumbsReady) {
                  return Boolean(bodyKitThumbs[`${slot.id}:${opt.id}`]);
                }
                return true;
              });
              if (realOptions.length === 0) return null;
              return (
                <div
                  key={slot.id}
                  data-testid={`bodykit-group-${slot.id}`}
                  className="flex shrink-0 flex-col gap-[2px] border-l border-white/25 pl-1.5 first:border-l-0 first:pl-0"
                >
                  <span className="px-0.5 font-display text-[7px] font-extrabold uppercase tracking-widest text-white/75 leading-none [text-shadow:0_1px_2px_rgba(0,0,0,0.9)]">
                    {slot.shortLabel} ({realOptions.length})
                  </span>
                  <div className="flex items-stretch gap-1">
                    {realOptions.map((opt) => {
                      const active = currentOptId === opt.id;
                      const thumbKey = `${slot.id}:${opt.id}`;
                      const thumbSrc = bodyKitThumbs[thumbKey];
                      return (
                        <button
                          key={thumbKey}
                          type="button"
                          onClick={() => handleSelectBodyKitOption(slot.id, opt.id, opt.label)}
                          aria-label={`${slot.label}: ${opt.label}`}
                          aria-pressed={active}
                          title={`${slot.label} — ${opt.label}`}
                          className={`group flex h-[58px] w-[66px] shrink-0 flex-col items-center justify-between overflow-hidden rounded-[2px] border-2 bg-slate-900/80 p-0.5 text-white transition-all cursor-pointer ${
                            active
                              ? 'border-[#22c55e] shadow-[0_0_0_1px_rgba(34,197,94,0.75)]'
                              : 'border-white/50 hover:border-white'
                          }`}
                        >
                          <div className="flex flex-1 w-full items-center justify-center overflow-hidden">
                            {thumbSrc ? (
                              <img
                                src={thumbSrc}
                                alt={`${slot.label} ${opt.label}`}
                                className="h-10 w-full object-contain drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] transition-transform group-active:scale-95"
                                draggable={false}
                              />
                            ) : (
                              <div className="h-3 w-3 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                            )}
                          </div>
                          <span
                            className={`w-full truncate text-center font-display text-[7px] font-extrabold uppercase tracking-wider leading-tight py-[1px] ${
                              active ? 'bg-[#22c55e] text-slate-950' : 'bg-white/10 text-white/90'
                            }`}
                          >
                            {opt.shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Compact Virtualized Horizontal Strip */}
        {!barCollapsed && trayMode !== 'EDIT' && trayMode !== 'BODY' && (
          <div
            ref={stripScrollRef}
            onScroll={(e) => setScrollLeftPx(e.currentTarget.scrollLeft)}
            data-testid="workshop-horizontal-strip"
            className="pointer-events-auto flex items-stretch gap-1.5 overflow-x-auto no-scrollbar bg-transparent p-0"
          >
            {virtualTotalCount === 0 ? (
              <div className="flex h-12 w-full items-center justify-center rounded-[2px] border border-white/30 bg-slate-950/55 px-3 text-[10px] font-bold uppercase text-white">
                {vinylTab === 'favorite'
                  ? 'No favorites yet — tap ★ on any item'
                  : 'No matching items'}
              </div>
            ) : (
              <>
                {leftSpacerWidth > 0 && (
                  <div aria-hidden="true" style={{ width: `${leftSpacerWidth}px` }} className="shrink-0" />
                )}

                {trayMode === 'WHEELS'
                  ? WHEEL_CATALOG.slice(virtualStartIdx, virtualEndIdx).map((w) => {
                      const ownWheelId = getDefaultWheelIdForVehicle(car);
                      const curWheelId = upgrade.wheelStyleId || 'stock';
                      const isActive =
                        curWheelId === w.id ||
                        (curWheelId === 'stock' && ownWheelId === w.id);
                      const thumb = getWheelThumbnailUrl(w);
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => handleSelectWheel(w.id, w.name)}
                          title={`${w.name} (${w.brand}) · ₦0`}
                          aria-label={`Select wheel ${w.name}`}
                          className={`relative flex w-[70px] shrink-0 flex-col items-center justify-between overflow-hidden rounded-[2px] border transition-colors cursor-pointer ${
                            isActive
                              ? 'border-[#22c55e] bg-emerald-500/20 shadow-[0_0_0_1px_rgba(34,197,94,0.65)]'
                              : 'border-white/50 bg-slate-950/45 hover:border-white'
                          }`}
                        >
                          <div className="flex h-9 w-full items-center justify-center pt-0.5">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={w.name}
                                className="h-8 w-8 object-contain pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
                                draggable={false}
                              />
                            ) : (
                              <span className="text-[8px] text-white">RIM</span>
                            )}
                          </div>
                          <div className="flex w-full flex-col items-center border-t border-white/25 bg-slate-950/65 px-1 py-0.5">
                            <span className="w-full truncate text-center font-display text-[7px] font-extrabold uppercase tracking-wider text-white">
                              {w.shortLabel}
                            </span>
                            <span className="font-display text-[7px] font-extrabold tabular-nums text-emerald-300">
                              ₦0
                            </span>
                          </div>
                        </button>
                      );
                    })
                  : activeDecalList.slice(virtualStartIdx, virtualEndIdx).map((item) => {
                      const isFav = favShapeIds.includes(item.id);
                      const isPending = pendingPlaceShape?.id === item.id;
                      const isUsedOnCar = upgrade.vinyls.some((v) => v.shapeId === item.id);
                      const thumbUrl = getDecalThumbnailUrl(item.id, '#ffffff');
                      return (
                        <div
                          key={item.id}
                          className={`relative flex w-[54px] shrink-0 flex-col items-center justify-between overflow-hidden rounded-[2px] border transition-colors ${
                            isPending
                              ? 'border-sky-300 bg-sky-500/35 shadow-[0_0_0_1px_rgba(56,189,248,0.85)]'
                              : isUsedOnCar
                                ? 'border-[#22c55e] bg-emerald-500/20'
                                : 'border-white/50 bg-slate-950/45 hover:border-white'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavoriteVinylShape(item.id);
                            }}
                            aria-label={`Favorite ${item.label}`}
                            className="absolute top-0.5 right-0.5 z-10 p-0.5 text-white/65 hover:text-amber-400"
                          >
                            <Star
                              className={`h-2.5 w-2.5 ${
                                isFav ? 'fill-amber-400 text-amber-400' : ''
                              }`}
                            />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSelectDecalFromTray(item)}
                            title={`Tap to place ${item.label} on car body (₦0)`}
                            aria-label={`Place ${item.label}`}
                            className="flex w-full flex-col items-center pt-0.5 cursor-pointer"
                          >
                            <div className="flex h-9 w-full items-center justify-center">
                              {thumbUrl ? (
                                <img
                                  src={thumbUrl}
                                  alt={item.label}
                                  className="h-7 w-9 object-contain pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
                                  draggable={false}
                                />
                              ) : (
                                <span className="px-0.5 font-display text-[8px] font-bold text-white truncate">
                                  {item.label}
                                </span>
                              )}
                            </div>
                            <div className="flex w-full items-center justify-center border-t border-white/25 bg-slate-950/60 py-0.5">
                              <span className="font-display text-[8px] font-extrabold tabular-nums text-emerald-300">
                                ₦0
                              </span>
                            </div>
                          </button>
                        </div>
                      );
                    })}

                {rightSpacerWidth > 0 && (
                  <div aria-hidden="true" style={{ width: `${rightSpacerWidth}px` }} className="shrink-0" />
                )}
              </>
            )}
          </div>
        )}

        {/* Active Layer Sliders Panel (EDIT tab) */}
        {!barCollapsed && trayMode === 'EDIT' && (
          <div className="pointer-events-auto rounded-[2px] border border-white/40 bg-slate-950/82 p-1.5 text-white">
            {upgrade.vinyls.length > 0 && activeLayer ? (
              <div className="space-y-1">
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {upgrade.vinyls.map((v, i) => {
                    const active = v.id === activeLayer.id;
                    const def = findDecalDefinition(v.shapeId);
                    const chipLabel =
                      v.shapeId === 'letter_t'
                        ? `"${(v.text || 'Text').slice(0, 8)}"`
                        : def?.label ?? v.shapeId.replace(/_/g, ' ');
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setSelectedLayerId(v.id);
                          setShowGizmo(true);
                          setPaintTarget('VINYL');
                        }}
                        className={`shrink-0 rounded-[2px] border px-1.5 py-0.5 font-display text-[9px] font-extrabold uppercase ${
                          active
                            ? 'border-sky-300 bg-[#135b8d] text-white'
                            : 'border-white/30 bg-white/10 text-white/85'
                        }`}
                      >
                        #{i + 1} {chipLabel}
                      </button>
                    );
                  })}
                  <div className="ml-auto flex shrink-0 items-center gap-1">
                    {VINYL_SIDE_ORDER.map((side) => (
                      <button
                        key={side}
                        type="button"
                        disabled={activeLayer.locked}
                        onClick={() => updateActiveLayer({ side })}
                        className={`rounded-[2px] border px-1.5 py-0.5 font-display text-[8px] font-extrabold uppercase disabled:opacity-40 ${
                          activeLayer.side === side
                            ? 'border-sky-300 bg-[#135b8d] text-white'
                            : 'border-white/25 bg-white/10 text-white/85'
                        }`}
                      >
                        {VINYL_SIDE_LABELS[side]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-[9px] font-bold uppercase">
                  <label className="flex flex-col">
                    <span>X {activeLayer.x.toFixed(2)}</span>
                    <input
                      type="range"
                      min={-0.95}
                      max={0.95}
                      step={0.02}
                      disabled={activeLayer.locked}
                      value={activeLayer.x}
                      onChange={(e) => updateActiveLayer({ x: Number(e.target.value) })}
                      className="h-1.5 accent-white cursor-pointer"
                    />
                  </label>
                  <label className="flex flex-col">
                    <span>Y {activeLayer.y.toFixed(2)}</span>
                    <input
                      type="range"
                      min={-0.95}
                      max={0.95}
                      step={0.02}
                      disabled={activeLayer.locked}
                      value={activeLayer.y}
                      onChange={(e) => updateActiveLayer({ y: Number(e.target.value) })}
                      className="h-1.5 accent-white cursor-pointer"
                    />
                  </label>
                  <label className="flex flex-col">
                    <span>SIZE {activeLayer.scale.toFixed(2)}x</span>
                    <input
                      type="range"
                      min={0.2}
                      max={2.4}
                      step={0.05}
                      disabled={activeLayer.locked}
                      value={activeLayer.scale}
                      onChange={(e) => updateActiveLayer({ scale: Number(e.target.value) })}
                      className="h-1.5 accent-white cursor-pointer"
                    />
                  </label>
                  <label className="flex flex-col">
                    <span>WIDE {(activeLayer.scaleX ?? 1).toFixed(2)}x</span>
                    <input
                      type="range"
                      min={0.3}
                      max={3.4}
                      step={0.05}
                      disabled={activeLayer.locked}
                      value={activeLayer.scaleX ?? 1}
                      onChange={(e) => updateActiveLayer({ scaleX: Number(e.target.value) })}
                      className="h-1.5 accent-white cursor-pointer"
                    />
                  </label>
                  <label className="flex flex-col">
                    <span>TALL {(activeLayer.scaleY ?? 1).toFixed(2)}x</span>
                    <input
                      type="range"
                      min={0.3}
                      max={2.4}
                      step={0.05}
                      disabled={activeLayer.locked}
                      value={activeLayer.scaleY ?? 1}
                      onChange={(e) => updateActiveLayer({ scaleY: Number(e.target.value) })}
                      className="h-1.5 accent-white cursor-pointer"
                    />
                  </label>
                  <label className="flex flex-col">
                    <span>ROT {Math.round(activeLayer.rotationDeg)}°</span>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={2}
                      disabled={activeLayer.locked}
                      value={activeLayer.rotationDeg}
                      onChange={(e) => updateActiveLayer({ rotationDeg: Number(e.target.value) })}
                      className="h-1.5 accent-white cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <div className="flex h-10 items-center justify-center text-[10px] font-bold uppercase text-white/80">
                Pick a vinyl, flag, sticker, or &quot;T&quot; text and tap the car body to place it
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
