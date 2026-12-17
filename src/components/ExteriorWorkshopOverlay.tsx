import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Lock,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Unlock,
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
import { getWheelThumbnailUrl, WHEEL_CATALOG } from '../world/wheelCatalog';

type PaintTargetMode = 'CAR' | 'WINDOW' | 'WHEELS' | 'CALIPERS' | 'VINYL';
type CarFinishMode = 'MAIN' | 'METALLIC' | 'MATTE' | 'SATIN' | 'CHROME' | 'ORIGINAL';
type WorkshopTrayMode = 'VINYLS' | 'WHEELS' | 'FLAGS' | 'STICKERS' | 'EDIT';
type WheelAxleScope = 'R' | 'ALL' | 'F';

const PAINT_TARGETS: readonly PaintTargetMode[] = ['CAR', 'WINDOW', 'WHEELS', 'CALIPERS', 'VINYL'];
const TRAY_MODES: readonly WorkshopTrayMode[] = ['VINYLS', 'WHEELS', 'FLAGS', 'STICKERS', 'EDIT'];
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

const VINYL_SIDE_LABELS: Record<VinylPlacementSide, string> = {
  side_both: 'SIDE',
  top: 'HOOD/ROOF',
  front: 'FRONT',
  rear: 'REAR',
};
const VINYL_SIDE_ORDER: readonly VinylPlacementSide[] = ['side_both', 'top', 'front', 'rear'];

const VIRTUAL_TILE_STEP = 72; // 66px tile + 6px gap
const VIRTUAL_OVERSCAN = 4;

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
  const [notice, setNotice] = useState<string | null>(null);

  // Wheel Sizer Scope (R | ALL | F) matching IMG_6308
  const [wheelScope, setWheelScope] = useState<WheelAxleScope>('ALL');

  // Search & category filter for 74 Country Flags and 2,400+ Stickers
  const [flagSearch, setFlagSearch] = useState('');
  const [stickerSearch, setStickerSearch] = useState('');
  const [stickerCategory, setStickerCategory] = useState<StickerCategory>('all');

  // Windowed horizontal scroll state for 60 FPS virtualized lists
  const stripScrollRef = useRef<HTMLDivElement>(null);
  const [scrollLeftPx, setScrollLeftPx] = useState(0);
  const [viewportWidthPx, setViewportWidthPx] = useState(760);

  // Local HSV state for crisp 2D spectrum + vertical luminance bar
  const [hue, setHue] = useState(218);
  const [sat, setSat] = useState(0.86);
  const [val, setVal] = useState(0.88);
  const [hexDraft, setHexDraft] = useState(upgrade.exteriorPaintHex || '#1D4ED8');

  const inv = getGarageInventoryState();
  const favShapeIds = inv.favoriteVinylIds;

  const activeLayer = useMemo<VehicleVinylLayer | null>(() => {
    if (!upgrade.vinyls.length) return null;
    return upgrade.vinyls.find((v) => v.id === selectedLayerId) ?? upgrade.vinyls[upgrade.vinyls.length - 1];
  }, [upgrade.vinyls, selectedLayerId]);

  // Measure horizontal tray viewport width on resize/mode change
  useEffect(() => {
    const el = stripScrollRef.current;
    if (!el) return;
    const updateWidth = () => {
      setViewportWidthPx(Math.max(320, el.clientWidth || 760));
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

  // Reset layer selection when switching cars
  useEffect(() => {
    setSelectedLayerId(upgrade.vinyls[upgrade.vinyls.length - 1]?.id ?? null);
  }, [car.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep HSV handle synced when switching paint target or vehicle (never touches camera)
  useEffect(() => {
    let targetHex = '';
    if (paintTarget === 'CAR') targetHex = upgrade.exteriorPaintHex || '#1E4D8C';
    else if (paintTarget === 'WINDOW') targetHex = upgrade.windowPaintHex || '#0F0013';
    else if (paintTarget === 'WHEELS') targetHex = upgrade.wheelPaintHex || '#D4AF37';
    else if (paintTarget === 'CALIPERS') targetHex = upgrade.caliperPaintHex || '#DC2626';
    else if (paintTarget === 'VINYL') targetHex = activeLayer?.colorHex || '#FFFFFF';

    const parsed = hexToHsv(targetHex);
    if (parsed) {
      setHue(parsed.h);
      setSat(parsed.s);
      setVal(parsed.v);
      setHexDraft(targetHex.toUpperCase());
    }
  }, [car.id, paintTarget, activeLayer?.id, upgrade.exteriorPaintHex, upgrade.windowPaintHex, upgrade.wheelPaintHex, upgrade.caliperPaintHex]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 2200);
    return () => window.clearTimeout(t);
  }, [notice]);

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

  useEffect(() => {
    return () => {
      flushPaintPersist();
    };
  }, [flushPaintPersist]);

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
      }, 90);
    },
    [car.id],
  );

  const applyHexToActiveTarget = useCallback(
    (nextHex: string, immediateCommit = false) => {
      const clean = nextHex.toUpperCase();
      setHexDraft(clean);

      if (paintTarget === 'CAR') {
        const nextFinish =
          upgrade.exteriorFinish === 'Original' ? 'Main' : upgrade.exteriorFinish;
        engineRef.current?.previewShowroomPaintDirect({
          exteriorPaintHex: clean,
          exteriorFinish: nextFinish,
        });
        const patch = {
          exteriorPaintHex: clean,
          exteriorFinish: nextFinish,
        };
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
        const nextVinyls = upgrade.vinyls.map((v) =>
          v.id === activeLayer.id ? { ...v, colorHex: clean } : v,
        );
        updateVehicleUpgrade(car.id, { vinyls: nextVinyls });
      }
    },
    [
      car.id,
      paintTarget,
      activeLayer,
      upgrade.exteriorFinish,
      upgrade.vinyls,
      engineRef,
      flushPaintPersist,
      schedulePaintPersist,
    ],
  );

  // Render 2D Hue-Saturation spectrum canvas
  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);
  const [draggingSpectrum, setDraggingSpectrum] = useState(false);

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

    const whiteGrad = ctx.createLinearGradient(0, 0, 0, h * 0.55);
    whiteGrad.addColorStop(0, 'rgba(255,255,255,1)');
    whiteGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = whiteGrad;
    ctx.fillRect(0, 0, w, h * 0.55);

    const blackGrad = ctx.createLinearGradient(0, h * 0.45, 0, h);
    blackGrad.addColorStop(0, 'rgba(0,0,0,0)');
    blackGrad.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = blackGrad;
    ctx.fillRect(0, h * 0.45, w, h * 0.55);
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
      const nextVal = ny <= 0.5 ? val : Math.max(0.22, val * (1 - (ny - 0.5) * 1.56));
      setHue(nextHue);
      setSat(nextSat);
      const hex = hsvToHex(nextHue, nextSat, nextVal);
      applyHexToActiveTarget(hex);
    },
    [val, applyHexToActiveTarget],
  );

  const handleBrightnessChange = (nextVal: number) => {
    setVal(nextVal);
    const hex = hsvToHex(hue, sat, nextVal);
    applyHexToActiveTarget(hex);
  };

  const handleCycleTarget = (dir: -1 | 1) => {
    const idx = PAINT_TARGETS.indexOf(paintTarget);
    let nextIdx = (idx + dir + PAINT_TARGETS.length) % PAINT_TARGETS.length;
    if (PAINT_TARGETS[nextIdx] === 'VINYL' && upgrade.vinyls.length === 0) {
      nextIdx = (nextIdx + dir + PAINT_TARGETS.length) % PAINT_TARGETS.length;
    }
    setPaintTarget(PAINT_TARGETS[nextIdx]);
  };

  const handleCycleTrayMode = (dir: -1 | 1) => {
    const idx = TRAY_MODES.indexOf(trayMode);
    const nextIdx = (idx + dir + TRAY_MODES.length) % TRAY_MODES.length;
    setTrayMode(TRAY_MODES[nextIdx]);
    setBarCollapsed(false);
  };

  const currentCarFinishMode = configStringToFinishMode(upgrade.exteriorFinish);

  const handleCycleFinishOrSide = (dir: -1 | 1) => {
    if (paintTarget === 'WINDOW' || paintTarget === 'WHEELS' || paintTarget === 'CALIPERS') {
      return;
    }
    if (paintTarget === 'VINYL' && activeLayer && !activeLayer.locked) {
      const curIdx = VINYL_SIDE_ORDER.indexOf(activeLayer.side);
      const nextSide =
        VINYL_SIDE_ORDER[(curIdx + dir + VINYL_SIDE_ORDER.length) % VINYL_SIDE_ORDER.length];
      const nextVinyls = upgrade.vinyls.map((v) =>
        v.id === activeLayer.id ? { ...v, side: nextSide } : v,
      );
      updateVehicleUpgrade(car.id, { vinyls: nextVinyls });
      // Camera angle intentionally preserved!
      setNotice(`Placement: ${VINYL_SIDE_LABELS[nextSide]} (₦0)`);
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
    setNotice(`Finish: ${nextMode} (₦0)`);
  };

  const updateActiveLayer = useCallback(
    (patch: Partial<VehicleVinylLayer>) => {
      if (!activeLayer || activeLayer.locked) return;
      updateVehicleUpgrade(car.id, {
        vinyls: upgrade.vinyls.map((v) =>
          v.id === activeLayer.id ? { ...v, ...patch } : v,
        ),
      });
    },
    [car.id, activeLayer, upgrade.vinyls],
  );

  const handleAddDecalShape = (shape: VinylShapeDefinition) => {
    // Tapping "T" while an existing unlocked Text layer is already selected edits it instead of duplicating
    if (shape.id === 'letter_t' && activeLayer?.shapeId === 'letter_t' && !activeLayer.locked) {
      setPaintTarget('VINYL');
      setNotice('Editing custom text · ₦0 Free');
      return;
    }
    if (upgrade.vinyls.length >= 10) {
      setNotice('Max 10 decal layers reached — delete one to add more');
      return;
    }
    const defaultSide: VinylPlacementSide =
      shape.id === 'twin_stripe' ? 'top' : 'side_both';
    const newLayer: VehicleVinylLayer = {
      id: `vn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      shapeId: shape.id,
      side: defaultSide,
      x: 0,
      y: defaultSide === 'top' ? 0 : 0.06,
      scale: defaultSide === 'top' ? 1.65 : shape.category === 'flags' ? 0.92 : 0.85,
      scaleX: shape.category === 'flags' ? 1.35 : 1.0,
      scaleY: 1.0,
      rotationDeg: 0,
      colorHex:
        shape.id === 'letter_t'
          ? '#FFFFFF'
          : shape.defaultColor ?? (shape.category === 'flags' ? '#FFFFFF' : '#FFFFFF'),
      opacity: 1,
      locked: false,
      ...(shape.id === 'letter_t'
        ? {
            text: 'Text',
            fontFamily: 'Arial' as DecalFontFamily,
            bold: true,
            italic: false,
          }
        : {}),
    };
    const nextVinyls = [...upgrade.vinyls, newLayer];
    updateVehicleUpgrade(car.id, { vinyls: nextVinyls });
    setSelectedLayerId(newLayer.id);
    if (shape.id === 'letter_t') {
      setPaintTarget('VINYL');
    }
    // Preserve existing camera angle cleanly (NO focusWorkshopView reset!)
    setNotice(`Applied ${shape.label} · ₦0 Free`);
  };

  const handleSelectWheel = (wheelId: string, wheelName: string) => {
    updateVehicleUpgrade(car.id, { wheelStyleId: wheelId });
    setNotice(`3D Wheel: ${wheelName} · ₦0 Free`);
  };

  const handleWidenOrShorten = (deltaX: number) => {
    if (!activeLayer || activeLayer.locked) return;
    const curX = activeLayer.scaleX ?? 1;
    const nextX = Math.max(0.3, Math.min(3.4, Number((curX + deltaX).toFixed(2))));
    updateActiveLayer({ scaleX: nextX });
  };

  const handleDeleteActiveVinyl = () => {
    if (!activeLayer) {
      setNotice('No decal selected to delete');
      return;
    }
    if (activeLayer.locked) {
      setNotice('Unlock layer before deleting');
      return;
    }
    const nextVinyls = upgrade.vinyls.filter((v) => v.id !== activeLayer.id);
    updateVehicleUpgrade(car.id, { vinyls: nextVinyls });
    setSelectedLayerId(nextVinyls[nextVinyls.length - 1]?.id ?? null);
    setNotice('Decal removed');
  };

  const handleToggleActiveLock = () => {
    if (!activeLayer) return;
    const nextLocked = !activeLayer.locked;
    const nextVinyls = upgrade.vinyls.map((v) =>
      v.id === activeLayer.id ? { ...v, locked: nextLocked } : v,
    );
    updateVehicleUpgrade(car.id, { vinyls: nextVinyls });
    setNotice(nextLocked ? 'Decal layer locked' : 'Decal layer unlocked');
  };

  const handleResetTargetPaint = () => {
    if (paintTarget === 'CAR') {
      updateVehicleUpgrade(car.id, { exteriorFinish: 'Original', exteriorPaintHex: '' });
      setNotice(`Body paint reset to Factory ${car.name}`);
    } else if (paintTarget === 'WINDOW') {
      updateVehicleUpgrade(car.id, { windowPaintHex: '' });
      setNotice('Window glass reset to Factory Tint');
    } else if (paintTarget === 'WHEELS') {
      updateVehicleUpgrade(car.id, { wheelPaintHex: '' });
      setNotice('Wheels reset to Factory Finish');
    } else if (paintTarget === 'CALIPERS') {
      updateVehicleUpgrade(car.id, { caliperPaintHex: '' });
      setNotice('Calipers reset to Factory M Compound');
    } else if (paintTarget === 'VINYL' && activeLayer && !activeLayer.locked) {
      updateActiveLayer({
        colorHex: '#FFFFFF',
        x: 0,
        y: 0.06,
        rotationDeg: 0,
        scale: 0.85,
        scaleX: 1,
        scaleY: 1,
      });
      setNotice('Decal layer reset');
    }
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
    return filterStickers(
      stickerSearch,
      stickerCategory,
      vinylTab === 'favorite',
      favShapeIds,
    );
  }, [vinylTab, favShapeIds, stickerSearch, stickerCategory]);

  // Compute windowed virtual slice for STICKERS (and FLAGS / WHEELS) so DOM stays < 32 tiles at all times
  const activeDecalList =
    trayMode === 'VINYLS'
      ? displayedVinylShapes
      : trayMode === 'FLAGS'
        ? displayedFlags
        : trayMode === 'STICKERS'
          ? displayedStickers
          : [];

  const virtualTotalCount =
    trayMode === 'WHEELS' ? WHEEL_CATALOG.length : activeDecalList.length;
  const virtualStartIdx = Math.max(
    0,
    Math.floor(scrollLeftPx / VIRTUAL_TILE_STEP) - VIRTUAL_OVERSCAN,
  );
  const visibleTileCount = Math.ceil(viewportWidthPx / VIRTUAL_TILE_STEP) + VIRTUAL_OVERSCAN * 2;
  const virtualEndIdx = Math.min(virtualTotalCount, virtualStartIdx + visibleTileCount);
  const leftSpacerWidth = virtualStartIdx * VIRTUAL_TILE_STEP;
  const rightSpacerWidth = Math.max(0, (virtualTotalCount - virtualEndIdx) * VIRTUAL_TILE_STEP);

  // Wheel Sizer slider read/write helpers (scoped to R | ALL | F)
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

  const updateWheelDimension = (
    dim: 'wheelSize' | 'rimSize' | 'wheelWidth',
    nextVal: number,
  ) => {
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
  const handleDotTopPct = Math.max(4, Math.min(96, sat * 0.5 * 100));

  const lowerTargetBarText =
    paintTarget === 'WINDOW'
      ? 'COLOR'
      : paintTarget === 'WHEELS'
        ? 'RIM PAINT'
        : paintTarget === 'CALIPERS'
          ? 'CALIPER'
          : paintTarget === 'VINYL' && activeLayer
            ? VINYL_SIDE_LABELS[activeLayer.side]
            : currentCarFinishMode;

  const isTextLayerActive = activeLayer?.shapeId === 'letter_t';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Top-Right Workshop Quick Action Icons (Trash, Lock, Reset Exterior) */}
      <div
        data-testid="workshop-top-actions"
        className={`pointer-events-auto fixed top-1.5 [@media(min-height:600px)]:top-3 z-30 flex items-center gap-1.5 transition-[right] ${
          trayMode === 'WHEELS'
            ? 'right-[172px] [@media(min-height:600px)]:right-[226px]'
            : 'right-2 [@media(min-height:600px)]:right-4'
        }`}
      >
        <button
          type="button"
          onClick={handleDeleteActiveVinyl}
          title="Delete selected decal"
          aria-label="Delete selected decal"
          disabled={!activeLayer}
          className="flex h-7 w-7 [@media(min-height:600px)]:h-8 [@media(min-height:600px)]:w-8 items-center justify-center rounded-[2px] border border-white/55 bg-slate-900/80 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] transition-colors hover:bg-red-600/85 disabled:opacity-40"
        >
          <Trash2 className="h-3.5 w-3.5 [@media(min-height:600px)]:h-4 [@media(min-height:600px)]:w-4" />
        </button>

        <button
          type="button"
          onClick={handleToggleActiveLock}
          title={activeLayer?.locked ? 'Unlock decal layer' : 'Lock decal layer'}
          aria-label={activeLayer?.locked ? 'Unlock decal layer' : 'Lock decal layer'}
          disabled={!activeLayer}
          className={`flex h-7 w-7 [@media(min-height:600px)]:h-8 [@media(min-height:600px)]:w-8 items-center justify-center rounded-[2px] border drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] transition-colors disabled:opacity-40 ${
            activeLayer?.locked
              ? 'border-amber-400 bg-amber-500/85 text-slate-950'
              : 'border-white/55 bg-slate-900/80 text-white hover:bg-white/20'
          }`}
        >
          {activeLayer?.locked ? (
            <Lock className="h-3.5 w-3.5 [@media(min-height:600px)]:h-4 [@media(min-height:600px)]:w-4" />
          ) : (
            <Unlock className="h-3.5 w-3.5 [@media(min-height:600px)]:h-4 [@media(min-height:600px)]:w-4" />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            resetVehicleUpgradeCategory(car, 'exterior');
            setSelectedLayerId(null);
            setNotice(`Exterior reset to Factory ${car.brand} ${car.name}`);
          }}
          title="Reset all paint, wheels, window tint, and decals"
          aria-label="Reset all exterior customization"
          className="flex h-7 w-7 [@media(min-height:600px)]:h-8 [@media(min-height:600px)]:w-8 items-center justify-center rounded-[2px] border border-white/55 bg-slate-900/80 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] transition-colors hover:bg-white/20"
        >
          <RotateCcw className="h-3.5 w-3.5 [@media(min-height:600px)]:h-4 [@media(min-height:600px)]:w-4" />
        </button>
      </div>

      {/* ====================================================================
          TOP-LEFT CUSTOM TEXT EDITOR BOX ("T" Tool matching IMG_6308)
          Positioned in upper left corner, completely clear of bottom tray, car, and color picker
      ==================================================================== */}
      {isTextLayerActive && activeLayer && (
        <div
          data-testid="custom-text-editor"
          className="pointer-events-auto fixed top-10 [@media(min-height:600px)]:top-13 left-2 [@media(min-height:600px)]:left-4 z-30 flex w-[164px] [@media(min-height:600px)]:w-[196px] flex-col gap-1 rounded-[2px] border border-white/55 bg-slate-900/90 p-1.5 text-white shadow-lg"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="font-display text-[9px] [@media(min-height:600px)]:text-[10px] font-extrabold uppercase tracking-wider text-sky-200 [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]">
              CUSTOM TEXT · ₦0
            </span>
            <button
              type="button"
              onClick={() => setPaintTarget('VINYL')}
              className="rounded-[2px] border border-white/40 bg-white/15 px-1.5 py-0.5 font-display text-[9px] font-bold uppercase text-white hover:bg-[#135b8d]"
            >
              COLOR
            </button>
          </div>

          <input
            type="text"
            value={activeLayer.text ?? 'Text'}
            maxLength={24}
            aria-label="Custom decal text"
            disabled={activeLayer.locked}
            onChange={(e) => updateActiveLayer({ text: e.target.value })}
            placeholder="Text"
            className="h-6 [@media(min-height:600px)]:h-7 w-full rounded-[2px] border border-white/70 bg-white px-2 text-center font-display text-[11px] [@media(min-height:600px)]:text-xs font-bold text-slate-950 focus:outline-none disabled:opacity-50"
          />

          {/* Font Cycle Bar (< Arial >) */}
          <div className="flex h-6 [@media(min-height:600px)]:h-7 items-center justify-between overflow-hidden rounded-[2px] border border-white/60 bg-white text-slate-950">
            <button
              type="button"
              aria-label="Previous text font"
              disabled={activeLayer.locked}
              onClick={() => {
                const cur = DECAL_FONTS.indexOf(activeLayer.fontFamily ?? 'Arial');
                const next = DECAL_FONTS[(cur - 1 + DECAL_FONTS.length) % DECAL_FONTS.length];
                updateActiveLayer({ fontFamily: next });
              }}
              className="flex h-full w-6 items-center justify-center bg-[#135b8d] text-white hover:bg-[#1972b0] disabled:opacity-50"
            >
              <ChevronLeft className="h-3.5 w-3.5 stroke-[3]" />
            </button>
            <span className="font-display text-[10px] [@media(min-height:600px)]:text-[11px] font-extrabold tracking-wide">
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
              className="flex h-full w-6 items-center justify-center bg-[#135b8d] text-white hover:bg-[#1972b0] disabled:opacity-50"
            >
              <ChevronRight className="h-3.5 w-3.5 stroke-[3]" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-[9px] [@media(min-height:600px)]:text-[10px] font-extrabold uppercase [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]">
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={activeLayer.bold !== false}
                disabled={activeLayer.locked}
                onChange={(e) => updateActiveLayer({ bold: e.target.checked })}
                className="h-3 w-3 [@media(min-height:600px)]:h-3.5 [@media(min-height:600px)]:w-3.5 accent-[#135b8d]"
              />
              <span>BOLD</span>
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(activeLayer.italic)}
                disabled={activeLayer.locked}
                onChange={(e) => updateActiveLayer({ italic: e.target.checked })}
                className="h-3 w-3 [@media(min-height:600px)]:h-3.5 [@media(min-height:600px)]:w-3.5 accent-[#135b8d]"
              />
              <span>ITALIC</span>
            </label>
          </div>
        </div>
      )}

      {/* ====================================================================
          FLOATING TOP-RIGHT WHEEL SIZER (Image 4 clean style, zero black slab)
          Positioned top-right with generous vertical gap above Color Picker
      ==================================================================== */}
      {trayMode === 'WHEELS' && (
        <div
          data-testid="wheel-sizer-panel"
          className="pointer-events-auto fixed top-1.5 [@media(min-height:600px)]:top-3 right-2 [@media(min-height:600px)]:right-4 z-30 flex w-[154px] [@media(min-height:600px)]:w-[198px] flex-col gap-1 rounded-[2px] border border-white/45 bg-slate-900/90 p-1.5 text-white shadow-lg"
        >
          {/* R | ALL | F Selector */}
          <div className="grid grid-cols-3 overflow-hidden rounded-[2px] border border-white/65 bg-white/10">
            {(['R', 'ALL', 'F'] as const).map((scope) => (
              <button
                key={scope}
                type="button"
                aria-label={`Wheel axle ${scope}`}
                onClick={() => setWheelScope(scope)}
                className={`py-0.5 [@media(min-height:600px)]:py-1 font-display text-[10px] [@media(min-height:600px)]:text-[11px] font-extrabold uppercase transition-colors ${
                  wheelScope === scope
                    ? 'bg-[#135b8d] text-white'
                    : 'text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] hover:bg-white/15'
                }`}
              >
                {scope}
              </button>
            ))}
          </div>

          <label className="flex flex-col gap-0.5 text-[9px] [@media(min-height:600px)]:text-[10px] font-extrabold uppercase tracking-wider [text-shadow:0_1px_2px_rgba(0,0,0,0.9)]">
            <div className="flex items-center justify-between">
              <span>WHEEL SIZE</span>
              <span className="font-mono text-[9px] [@media(min-height:600px)]:text-[10px] text-sky-200">
                {wheelSizeVal.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              aria-label="Wheel size"
              min={0.74}
              max={1.3}
              step={0.01}
              value={wheelSizeVal}
              onChange={(e) => updateWheelDimension('wheelSize', Number(e.target.value))}
              className="h-2 w-full accent-white cursor-pointer"
            />
          </label>

          <label className="flex flex-col gap-0.5 text-[9px] [@media(min-height:600px)]:text-[10px] font-extrabold uppercase tracking-wider [text-shadow:0_1px_2px_rgba(0,0,0,0.9)]">
            <div className="flex items-center justify-between">
              <span>RIM SIZE</span>
              <span className="font-mono text-[9px] [@media(min-height:600px)]:text-[10px] text-sky-200">
                {rimSizeVal.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              aria-label="Rim size"
              min={0.72}
              max={1.28}
              step={0.01}
              value={rimSizeVal}
              onChange={(e) => updateWheelDimension('rimSize', Number(e.target.value))}
              className="h-2 w-full accent-white cursor-pointer"
            />
          </label>

          <label className="flex flex-col gap-0.5 text-[9px] [@media(min-height:600px)]:text-[10px] font-extrabold uppercase tracking-wider [text-shadow:0_1px_2px_rgba(0,0,0,0.9)]">
            <div className="flex items-center justify-between">
              <span>WIDTH</span>
              <span className="font-mono text-[9px] [@media(min-height:600px)]:text-[10px] text-sky-200">
                {wheelWidthVal.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              aria-label="Wheel width"
              min={0.7}
              max={1.5}
              step={0.01}
              value={wheelWidthVal}
              onChange={(e) => updateWheelDimension('wheelWidth', Number(e.target.value))}
              className="h-2 w-full accent-white cursor-pointer"
            />
          </label>

          <button
            type="button"
            onClick={() => {
              resetVehicleUpgradeCategory(car, 'wheel_size');
              setNotice('Wheel size reset to Stock · ₦0');
            }}
            className="mt-0.5 flex h-6 [@media(min-height:600px)]:h-7 w-full items-center justify-center rounded-[2px] border border-white/65 bg-white/15 font-display text-[9px] [@media(min-height:600px)]:text-[10px] font-extrabold uppercase tracking-wider text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] transition-colors hover:bg-[#135b8d]"
          >
            RESET WHEEL SIZE
          </button>
        </div>
      )}

      {notice && (
        <div className="pointer-events-none fixed top-11 [@media(min-height:600px)]:top-14 left-1/2 -translate-x-1/2 z-30 rounded-[2px] border border-white/45 bg-slate-900/90 px-3 py-1 font-display text-[11px] font-bold uppercase tracking-wider text-white shadow">
          {notice}
        </div>
      )}

      {/* ====================================================================
          BOTTOM-RIGHT COLOR PICKER CARD (< CAR / WINDOW / RIMS / CALIPERS >)
      ==================================================================== */}
      <div
        data-testid="color-picker-panel"
        className="pointer-events-auto fixed right-2 [@media(min-height:600px)]:right-4 bottom-1.5 [@media(min-height:600px)]:bottom-3 z-30 flex items-end gap-1.5"
      >
        {/* Reset button + Vertical Luminance / Brightness Bar */}
        <div className="flex flex-col items-center justify-end gap-1 pb-0.5">
          <button
            type="button"
            onClick={handleResetTargetPaint}
            title={`Reset ${paintTarget.toLowerCase()} color`}
            aria-label={`Reset ${paintTarget.toLowerCase()} color`}
            className="flex h-5 w-5 [@media(min-height:600px)]:h-6 [@media(min-height:600px)]:w-6 items-center justify-center rounded-full border border-white/65 bg-slate-900/45 text-white hover:bg-[#135b8d]"
          >
            <RotateCcw className="h-3 w-3 [@media(min-height:600px)]:h-3.5 [@media(min-height:600px)]:w-3.5" />
          </button>
          <div className="relative flex h-[96px] [@media(min-height:600px)]:h-[138px] w-4 items-center justify-center">
            <div className="h-full w-1.5 rounded-full border border-white/60 bg-gradient-to-b from-white via-slate-400 to-black" />
            <input
              type="range"
              aria-label="Color brightness"
              min={0.22}
              max={1}
              step={0.01}
              value={val}
              onChange={(e) => handleBrightnessChange(Number(e.target.value))}
              onPointerUp={flushPaintPersist}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [writing-mode:vertical-lr] [direction:rtl]"
            />
            <div
              style={{ bottom: `${Math.round(((val - 0.22) / 0.78) * 86 + 6)}%` }}
              className="pointer-events-none absolute left-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-[2px] border border-white bg-[#135b8d] shadow"
            />
          </div>
        </div>

        {/* Main Color Picker Card (< CAR | WINDOW | RIMS | CALIPERS | VINYL >) */}
        <div className="relative flex w-[150px] [@media(min-height:600px)]:w-[186px] flex-col gap-1">
          <div className="overflow-hidden rounded-[2px] border border-white/65 bg-slate-900/30 shadow-xl">
            {/* Target Row: < CAR / WINDOW / RIMS / CALIPERS / VINYL > */}
            <div className="flex h-6 [@media(min-height:600px)]:h-7 items-center justify-between bg-white text-slate-950">
              <button
                type="button"
                aria-label="Previous paint target"
                onClick={() => handleCycleTarget(-1)}
                className="flex h-full w-6 [@media(min-height:600px)]:w-7 items-center justify-center text-[#135b8d] hover:bg-slate-200"
              >
                <ChevronLeft className="h-4 w-4 stroke-[3]" />
              </button>
              <span
                data-testid="paint-target-label"
                className="font-display text-[11px] [@media(min-height:600px)]:text-xs font-extrabold uppercase tracking-wider"
              >
                {paintTarget === 'WHEELS' ? 'RIMS' : paintTarget}
              </span>
              <button
                type="button"
                aria-label="Next paint target"
                onClick={() => handleCycleTarget(1)}
                className="flex h-full w-6 [@media(min-height:600px)]:w-7 items-center justify-center text-[#135b8d] hover:bg-slate-200"
              >
                <ChevronRight className="h-4 w-4 stroke-[3]" />
              </button>
            </div>

            {/* 2D Rainbow Spectrum Picker */}
            <div
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setDraggingSpectrum(true);
                pickFromSpectrum(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (!draggingSpectrum) return;
                pickFromSpectrum(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                setDraggingSpectrum(false);
                flushPaintPersist();
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
              onPointerCancel={() => {
                setDraggingSpectrum(false);
                flushPaintPersist();
              }}
              className="relative h-[70px] [@media(min-height:600px)]:h-[104px] w-full cursor-crosshair touch-none"
            >
              <canvas
                ref={spectrumCanvasRef}
                width={186}
                height={104}
                className="h-full w-full block"
              />
              <div
                style={{
                  left: `${handleDotLeftPct}%`,
                  top: `${handleDotTopPct}%`,
                  backgroundColor: /^#[0-9A-Fa-f]{6}$/.test(hexDraft) ? hexDraft : '#1D4ED8',
                }}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-3.5 w-3.5 [@media(min-height:600px)]:h-4 [@media(min-height:600px)]:w-4 rounded-full border-2 border-[#0284c7] ring-1 ring-white shadow"
              />
            </div>

            {/* Finish / Color / Side Row */}
            <div className="flex h-6 [@media(min-height:600px)]:h-7 items-center justify-between bg-white text-slate-950">
              <button
                type="button"
                aria-label="Previous finish mode"
                onClick={() => handleCycleFinishOrSide(-1)}
                className="flex h-full w-6 [@media(min-height:600px)]:w-7 items-center justify-center text-[#135b8d] hover:bg-slate-200"
              >
                <ChevronLeft className="h-4 w-4 stroke-[3]" />
              </button>
              <span className="font-display text-[10px] [@media(min-height:600px)]:text-xs font-extrabold uppercase tracking-wider">
                {lowerTargetBarText}
              </span>
              <button
                type="button"
                aria-label="Next finish mode"
                onClick={() => handleCycleFinishOrSide(1)}
                className="flex h-full w-6 [@media(min-height:600px)]:w-7 items-center justify-center text-[#135b8d] hover:bg-slate-200"
              >
                <ChevronRight className="h-4 w-4 stroke-[3]" />
              </button>
            </div>
          </div>

          {/* #COLOR CODE Hex Input Bar (₦0 Free badge) */}
          <div className="flex h-6 [@media(min-height:600px)]:h-7 items-center justify-between gap-1 rounded-[2px] border border-white/55 bg-slate-900/85 px-2">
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
                    setHue(parsed.h);
                    setSat(parsed.s);
                    setVal(parsed.v);
                  }
                  applyHexToActiveTarget(raw, true);
                }
              }}
              placeholder="#COLOR CODE"
              className="w-full bg-transparent text-center font-display text-[10px] [@media(min-height:600px)]:text-[11px] font-bold uppercase tracking-wider text-white placeholder:text-white/75 focus:outline-none"
            />
            <span className="shrink-0 font-display text-[10px] font-extrabold text-emerald-300 [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]">
              ₦0
            </span>
          </div>
        </div>
      </div>

      {/* ====================================================================
          BOTTOM-LEFT / CENTER TRAY (< VINYLS | WHEELS | FLAGS | STICKERS | EDIT >)
          Clean borderless horizontal strip matching Image 2 & Image 4 (zero black dashboard box)
      ==================================================================== */}
      <div className="pointer-events-none fixed left-2 [@media(min-height:600px)]:left-4 right-[196px] [@media(min-height:600px)]:right-[248px] bottom-1.5 [@media(min-height:600px)]:bottom-3 z-30 flex flex-col gap-1">
        {/* Top Control Strip: ALL / FAVORITE + Layer Count + Quick Widen/Shorten + < MODE > */}
        <div className="pointer-events-auto flex flex-wrap items-end justify-between gap-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {trayMode !== 'WHEELS' && trayMode !== 'EDIT' ? (
              <div className="flex overflow-hidden rounded-[2px] border border-white/65 bg-slate-900/85">
                <button
                  type="button"
                  onClick={() => setVinylTab('all')}
                  className={`px-2.5 [@media(min-height:600px)]:px-3.5 py-0.5 [@media(min-height:600px)]:py-1 font-display text-[10px] [@media(min-height:600px)]:text-xs font-extrabold uppercase tracking-wider transition-colors ${
                    vinylTab === 'all'
                      ? 'bg-[#135b8d] text-white'
                      : 'text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] hover:bg-white/15'
                  }`}
                >
                  ALL
                </button>
                <button
                  type="button"
                  onClick={() => setVinylTab('favorite')}
                  className={`border-l border-white/65 px-2.5 [@media(min-height:600px)]:px-3 py-0.5 [@media(min-height:600px)]:py-1 font-display text-[10px] [@media(min-height:600px)]:text-xs font-extrabold uppercase tracking-wider transition-colors ${
                    vinylTab === 'favorite'
                      ? 'bg-[#135b8d] text-white'
                      : 'text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] hover:bg-white/15'
                  }`}
                >
                  FAVORITE
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1 rounded-[2px] border border-white/55 bg-slate-900/85 px-2 py-0.5 [@media(min-height:600px)]:py-1 text-[10px] font-extrabold uppercase text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]">
                {trayMode === 'WHEELS' ? (
                  <span>60 WHEELS · ₦0</span>
                ) : (
                  <span>EDIT LAYER · ₦0</span>
                )}
              </div>
            )}

            <span className="font-display text-xs [@media(min-height:600px)]:text-sm font-extrabold tabular-nums text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]">
              {upgrade.vinyls.length} / 10
            </span>

            {/* Instant SHORTEN / WIDEN quick buttons whenever a decal is placed (for flags, stickers, text) */}
            {activeLayer && trayMode !== 'WHEELS' && (
              <div className="flex items-center overflow-hidden rounded-[2px] border border-white/55 bg-slate-900/85">
                <button
                  type="button"
                  aria-label="Shorten decal horizontally"
                  disabled={activeLayer.locked}
                  onClick={() => handleWidenOrShorten(-0.2)}
                  className="px-1.5 py-0.5 font-display text-[9px] [@media(min-height:600px)]:text-[10px] font-extrabold uppercase text-white hover:bg-[#135b8d] disabled:opacity-40"
                >
                  SHORTEN -
                </button>
                <span className="border-x border-white/30 px-1.5 py-0.5 font-mono text-[9px] [@media(min-height:600px)]:text-[10px] font-bold text-sky-200">
                  {(activeLayer.scaleX ?? 1).toFixed(1)}x
                </span>
                <button
                  type="button"
                  aria-label="Widen decal horizontally"
                  disabled={activeLayer.locked}
                  onClick={() => handleWidenOrShorten(0.2)}
                  className="px-1.5 py-0.5 font-display text-[9px] [@media(min-height:600px)]:text-[10px] font-extrabold uppercase text-white hover:bg-[#135b8d] disabled:opacity-40"
                >
                  WIDEN +
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-col items-end sm:items-center gap-0.5">
            <div className="flex items-center gap-1">
              {/* Quick Mode Pills for 1-tap switching on large screens */}
              <div className="hidden lg:flex items-center overflow-hidden rounded-[2px] border border-white/55 bg-slate-900/85">
                {TRAY_MODES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setTrayMode(m);
                      setBarCollapsed(false);
                    }}
                    className={`px-2 py-0.5 font-display text-[10px] font-extrabold uppercase tracking-wider transition-colors ${
                      trayMode === m
                        ? 'bg-[#135b8d] text-white'
                        : 'text-white/90 [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] hover:bg-white/15'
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
                className="flex h-4 w-8 items-center justify-center text-white/90 hover:text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
              >
                {barCollapsed ? (
                  <ChevronUp className="h-4 w-4 stroke-[2.8]" />
                ) : (
                  <ChevronDown className="h-4 w-4 stroke-[2.8]" />
                )}
              </button>
            </div>

            <div className="flex h-6 [@media(min-height:600px)]:h-7 items-center overflow-hidden rounded-[2px] border border-white/65 bg-white text-slate-950 shadow">
              <button
                type="button"
                aria-label="Previous customization category"
                onClick={() => handleCycleTrayMode(-1)}
                className="flex h-full w-6 [@media(min-height:600px)]:w-7 items-center justify-center bg-[#135b8d] text-white hover:bg-[#1972b0]"
              >
                <ChevronLeft className="h-4 w-4 stroke-[3]" />
              </button>
              <span
                data-testid="workshop-tray-mode-label"
                className="min-w-[78px] [@media(min-height:600px)]:min-w-[88px] text-center font-display text-[11px] [@media(min-height:600px)]:text-xs font-extrabold uppercase tracking-wider"
              >
                {trayMode}
              </span>
              <button
                type="button"
                aria-label="Next customization category"
                onClick={() => handleCycleTrayMode(1)}
                className="flex h-full w-6 [@media(min-height:600px)]:w-7 items-center justify-center bg-[#135b8d] text-white hover:bg-[#1972b0]"
              >
                <ChevronRight className="h-4 w-4 stroke-[3]" />
              </button>
            </div>
          </div>
        </div>

        {/* Sub-filter Strip for FLAGS search & STICKERS 2,400+ categories + search */}
        {!barCollapsed && trayMode === 'FLAGS' && (
          <div className="pointer-events-auto flex items-center gap-2 rounded-[2px] border border-white/45 bg-slate-900/85 px-2 py-0.5 text-white">
            <Search className="h-3.5 w-3.5 shrink-0 text-white/75" />
            <input
              type="text"
              value={flagSearch}
              onChange={(e) => setFlagSearch(e.target.value)}
              aria-label="Search country flags"
              placeholder={`Search ${COUNTRY_FLAGS.length} country flags (Nigeria, USA, Japan, Germany...)`}
              className="w-full bg-transparent font-display text-[11px] font-bold text-white placeholder:text-white/70 focus:outline-none"
            />
            {flagSearch && (
              <button
                type="button"
                onClick={() => setFlagSearch('')}
                className="text-[10px] font-extrabold uppercase text-sky-200"
              >
                CLEAR
              </button>
            )}
          </div>
        )}

        {!barCollapsed && trayMode === 'STICKERS' && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-1.5 rounded-[2px] border border-white/45 bg-slate-900/85 px-2 py-0.5 text-white">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {STICKER_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setStickerCategory(cat.id)}
                  className={`shrink-0 rounded-[2px] border px-2 py-0.5 font-display text-[10px] font-extrabold uppercase transition-colors ${
                    stickerCategory === cat.id
                      ? 'border-sky-300 bg-[#135b8d] text-white'
                      : 'border-white/35 bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            <div className="flex min-w-[130px] flex-1 items-center gap-1.5 border-l border-white/25 pl-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-white/75" />
              <input
                type="text"
                value={stickerSearch}
                onChange={(e) => setStickerSearch(e.target.value)}
                aria-label="Search stickers"
                placeholder={`Search ${STICKER_CATALOG.length} stickers (#01, drift, apex...)`}
                className="w-full bg-transparent font-display text-[11px] font-bold text-white placeholder:text-white/70 focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Virtualized Horizontal Strip (Transparent edge-less tray — NO black dashboard box!) */}
        {!barCollapsed && trayMode !== 'EDIT' && (
          <div
            ref={stripScrollRef}
            onScroll={(e) => setScrollLeftPx(e.currentTarget.scrollLeft)}
            data-testid="workshop-horizontal-strip"
            className="pointer-events-auto flex items-stretch gap-1.5 overflow-x-auto no-scrollbar bg-transparent p-0"
          >
            {virtualTotalCount === 0 ? (
              <div className="flex h-14 w-full items-center justify-center rounded-[2px] border border-white/35 bg-white/10 px-3 text-xs font-bold uppercase text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]">
                {vinylTab === 'favorite'
                  ? 'No favorites yet — tap the star on any item'
                  : 'No matching items found'}
              </div>
            ) : (
              <>
                {leftSpacerWidth > 0 && (
                  <div
                    aria-hidden="true"
                    style={{ width: `${leftSpacerWidth}px` }}
                    className="shrink-0"
                  />
                )}

                {trayMode === 'WHEELS'
                  ? WHEEL_CATALOG.slice(virtualStartIdx, virtualEndIdx).map((w) => {
                      const isActive =
                        (upgrade.wheelStyleId || 'stock') === w.id;
                      const thumb = getWheelThumbnailUrl(w);
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => handleSelectWheel(w.id, w.name)}
                          title={`${w.name} (${w.brand}) · ₦0 Free`}
                          aria-label={`Select wheel ${w.name}`}
                          className={`relative flex w-[66px] shrink-0 flex-col items-center justify-between overflow-hidden rounded-[2px] border transition-colors cursor-pointer ${
                            isActive
                              ? 'border-[#22c55e] bg-emerald-500/20 shadow-[0_0_0_1px_rgba(34,197,94,0.65)]'
                              : 'border-white/55 bg-white/[0.08] hover:border-white'
                          }`}
                        >
                          <span className="absolute top-0.5 left-1 font-mono text-[8px] font-bold text-white/85 [text-shadow:0_1px_2px_rgba(0,0,0,0.9)]">
                            {w.index === 0 ? 'STK' : `#${w.index}`}
                          </span>
                          <div className="flex h-9 [@media(min-height:600px)]:h-11 w-full items-center justify-center pt-1 pb-0.5">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={w.name}
                                className="h-8 w-8 [@media(min-height:600px)]:h-9 [@media(min-height:600px)]:w-9 object-contain pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
                                draggable={false}
                              />
                            ) : (
                              <span className="text-[9px] text-white">RIM</span>
                            )}
                          </div>
                          <div className="flex w-full items-center justify-center gap-1 border-t border-white/30 bg-slate-900/35 py-0.5">
                            <span className="inline-flex h-3 w-3 items-center justify-center rounded-[1px] bg-emerald-500/25 text-[8px] font-black text-emerald-300">
                              ₦
                            </span>
                            <span className="font-display text-[10px] font-extrabold tabular-nums text-emerald-300 [text-shadow:0_1px_2px_rgba(0,0,0,0.9)]">
                              0
                            </span>
                          </div>
                        </button>
                      );
                    })
                  : activeDecalList.slice(virtualStartIdx, virtualEndIdx).map((item) => {
                      const isFav = favShapeIds.includes(item.id);
                      const isUsedOnCar = upgrade.vinyls.some((v) => v.shapeId === item.id);
                      const thumbUrl = getDecalThumbnailUrl(item.id, '#ffffff');
                      return (
                        <div
                          key={item.id}
                          className={`relative flex w-[66px] shrink-0 flex-col items-center justify-between overflow-hidden rounded-[2px] border transition-colors ${
                            isUsedOnCar
                              ? 'border-[#22c55e] bg-emerald-500/20 shadow-[0_0_0_1px_rgba(34,197,94,0.65)]'
                              : 'border-white/55 bg-white/[0.08] hover:border-white'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavoriteVinylShape(item.id);
                            }}
                            aria-label={`Favorite ${item.label}`}
                            className="absolute top-0.5 right-0.5 z-10 p-0.5 text-white/70 hover:text-amber-400 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
                          >
                            <Star
                              className={`h-3 w-3 ${
                                isFav ? 'fill-amber-400 text-amber-400' : ''
                              }`}
                            />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleAddDecalShape(item)}
                            title={`Apply ${item.label} (₦0 Free)`}
                            aria-label={`Apply ${item.label}`}
                            className="flex w-full flex-col items-center pt-1 pb-0.5 cursor-pointer"
                          >
                            <div className="flex h-9 [@media(min-height:600px)]:h-11 w-full items-center justify-center">
                              {thumbUrl ? (
                                <img
                                  src={thumbUrl}
                                  alt={item.label}
                                  className="h-8 w-10 [@media(min-height:600px)]:h-10 [@media(min-height:600px)]:w-12 object-contain pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
                                  draggable={false}
                                />
                              ) : (
                                <span className="font-display text-[9px] font-bold text-white px-1 truncate [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]">
                                  {item.label}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex w-full items-center justify-center gap-1 border-t border-white/30 bg-slate-900/35 py-0.5">
                              <span className="inline-flex h-3 w-3 items-center justify-center rounded-[1px] bg-emerald-500/25 text-[8px] font-black text-emerald-300">
                                ₦
                              </span>
                              <span className="font-display text-[10px] font-extrabold tabular-nums text-emerald-300 [text-shadow:0_1px_2px_rgba(0,0,0,0.9)]">
                                0
                              </span>
                            </div>
                          </button>
                        </div>
                      );
                    })}

                {rightSpacerWidth > 0 && (
                  <div
                    aria-hidden="true"
                    style={{ width: `${rightSpacerWidth}px` }}
                    className="shrink-0"
                  />
                )}
              </>
            )}
          </div>
        )}

        {/* Active Layer Editor (Pos X/Y, Scale, WIDEN/SHORTEN Stretch, Rotate, Side, Text) */}
        {!barCollapsed && trayMode === 'EDIT' && (
          <div className="pointer-events-auto rounded-[2px] border border-white/55 bg-slate-900/90 p-2 text-white">
            {upgrade.vinyls.length > 0 && activeLayer ? (
              <div className="space-y-1.5">
                {/* Active layer chips */}
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-1">
                  {upgrade.vinyls.map((v, i) => {
                    const active = v.id === activeLayer.id;
                    const def = findDecalDefinition(v.shapeId);
                    const chipLabel =
                      v.shapeId === 'letter_t'
                        ? `"${(v.text || 'Text').slice(0, 10)}"`
                        : def?.label ?? v.shapeId.replace(/_/g, ' ');
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setSelectedLayerId(v.id);
                          setPaintTarget('VINYL');
                        }}
                        className={`shrink-0 rounded-[2px] border px-2 py-0.5 font-display text-[10px] font-extrabold uppercase ${
                          active
                            ? 'border-[#38bdf8] bg-[#135b8d] text-white'
                            : 'border-white/35 bg-white/10 text-white/90'
                        }`}
                      >
                        #{i + 1} {chipLabel} · ₦0
                      </button>
                    );
                  })}
                </div>

                {/* Placement side switcher (Camera intentionally preserved!) */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {VINYL_SIDE_ORDER.map((side) => (
                    <button
                      key={side}
                      type="button"
                      disabled={activeLayer.locked}
                      onClick={() => updateActiveLayer({ side })}
                      className={`rounded-[2px] border px-2 py-0.5 font-display text-[10px] font-extrabold uppercase disabled:opacity-45 ${
                        activeLayer.side === side
                          ? 'border-[#38bdf8] bg-[#135b8d] text-white'
                          : 'border-white/35 bg-white/10 text-white/90'
                      }`}
                    >
                      {VINYL_SIDE_LABELS[side]}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setPaintTarget('VINYL')}
                    className={`ml-auto rounded-[2px] border px-2 py-0.5 font-display text-[10px] font-extrabold uppercase ${
                      paintTarget === 'VINYL'
                        ? 'border-emerald-400 bg-emerald-600 text-white'
                        : 'border-white/35 bg-white/10 text-white'
                    }`}
                  >
                    TINT COLOR
                  </button>
                </div>

                {/* X, Y, Scale, Width (Widen/Shorten), Height, Rotate sliders */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[10px] font-bold uppercase">
                  <label className="flex flex-col gap-0.5">
                    <span>POS X ({activeLayer.x.toFixed(2)})</span>
                    <input
                      type="range"
                      aria-label="Decal X position"
                      min={-0.95}
                      max={0.95}
                      step={0.02}
                      disabled={activeLayer.locked}
                      value={activeLayer.x}
                      onChange={(e) => updateActiveLayer({ x: Number(e.target.value) })}
                      className="h-2 accent-white cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-0.5">
                    <span>POS Y ({activeLayer.y.toFixed(2)})</span>
                    <input
                      type="range"
                      aria-label="Decal Y position"
                      min={-0.95}
                      max={0.95}
                      step={0.02}
                      disabled={activeLayer.locked}
                      value={activeLayer.y}
                      onChange={(e) => updateActiveLayer({ y: Number(e.target.value) })}
                      className="h-2 accent-white cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-0.5">
                    <span>SCALE ({activeLayer.scale.toFixed(2)}X)</span>
                    <input
                      type="range"
                      aria-label="Decal scale"
                      min={0.2}
                      max={2.4}
                      step={0.05}
                      disabled={activeLayer.locked}
                      value={activeLayer.scale}
                      onChange={(e) => updateActiveLayer({ scale: Number(e.target.value) })}
                      className="h-2 accent-white cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-0.5">
                    <span>WIDTH ({(activeLayer.scaleX ?? 1).toFixed(2)}X)</span>
                    <input
                      type="range"
                      aria-label="Decal horizontal width"
                      min={0.3}
                      max={3.4}
                      step={0.05}
                      disabled={activeLayer.locked}
                      value={activeLayer.scaleX ?? 1}
                      onChange={(e) => updateActiveLayer({ scaleX: Number(e.target.value) })}
                      className="h-2 accent-white cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-0.5">
                    <span>HEIGHT ({(activeLayer.scaleY ?? 1).toFixed(2)}X)</span>
                    <input
                      type="range"
                      aria-label="Decal vertical height"
                      min={0.3}
                      max={2.4}
                      step={0.05}
                      disabled={activeLayer.locked}
                      value={activeLayer.scaleY ?? 1}
                      onChange={(e) => updateActiveLayer({ scaleY: Number(e.target.value) })}
                      className="h-2 accent-white cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-0.5">
                    <span>ROTATE ({Math.round(activeLayer.rotationDeg)}°)</span>
                    <input
                      type="range"
                      aria-label="Decal rotation"
                      min={-180}
                      max={180}
                      step={5}
                      disabled={activeLayer.locked}
                      value={activeLayer.rotationDeg}
                      onChange={(e) =>
                        updateActiveLayer({ rotationDeg: Number(e.target.value) })
                      }
                      className="h-2 accent-white cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <div className="flex h-12 items-center justify-center text-xs font-bold uppercase text-white/85">
                Pick a vinyl, flag, sticker, or &quot;T&quot; text (₦0 Free) to place and edit it on your car
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
