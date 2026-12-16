import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Lock,
  RotateCcw,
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
  type GarageVehicleSpec,
  type VehicleUpgradeConfig,
  type VehicleVinylLayer,
  type VinylPlacementSide,
} from '../world/garageVehicles';
import {
  drawVinylShapeOnCanvas,
  VINYL_SHAPES,
  type VinylShapeDefinition,
} from '../world/vinylDecalLibrary';

type PaintTargetMode = 'CAR' | 'WHEELS' | 'CALIPERS' | 'VINYL';
type CarFinishMode = 'MAIN' | 'METALLIC' | 'MATTE' | 'SATIN' | 'CHROME' | 'ORIGINAL';
type VinylBarMode = 'VINYLS' | 'EDIT';

const PAINT_TARGETS: readonly PaintTargetMode[] = ['CAR', 'WHEELS', 'CALIPERS', 'VINYL'];
const CAR_FINISH_MODES: readonly CarFinishMode[] = [
  'MAIN',
  'METALLIC',
  'MATTE',
  'SATIN',
  'CHROME',
  'ORIGINAL',
];
const VINYL_SIDE_LABELS: Record<VinylPlacementSide, string> = {
  side_both: 'SIDE',
  top: 'HOOD/ROOF',
  front: 'FRONT',
  rear: 'REAR',
};
const VINYL_SIDE_ORDER: readonly VinylPlacementSide[] = ['side_both', 'top', 'front', 'rear'];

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

function VinylShapeTileCanvas({
  shape,
}: {
  shape: VinylShapeDefinition;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.save();
    ctx.translate(c.width * 0.5, c.height * 0.5);
    drawVinylShapeOnCanvas(ctx, shape.id, c.width * 0.78, '#ffffff');
    ctx.restore();
  }, [shape.id]);

  return (
    <canvas
      ref={canvasRef}
      width={72}
      height={72}
      className="h-9 w-9 sm:h-11 sm:w-11 pointer-events-none"
    />
  );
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
  const [vinylBarMode, setVinylBarMode] = useState<VinylBarMode>('VINYLS');
  const [barCollapsed, setBarCollapsed] = useState(false);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(
    () => upgrade.vinyls[upgrade.vinyls.length - 1]?.id ?? null,
  );
  const [notice, setNotice] = useState<string | null>(null);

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

  // Keep HSV handle synced when switching target (< CAR > / WHEELS / CALIPERS / VINYL)
  useEffect(() => {
    let targetHex = '';
    if (paintTarget === 'CAR') targetHex = upgrade.exteriorPaintHex || '#1E4D8C';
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
  }, [paintTarget, activeLayer?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 2200);
    return () => window.clearTimeout(t);
  }, [notice]);

  const applyHexToActiveTarget = useCallback(
    (nextHex: string) => {
      const clean = nextHex.toUpperCase();
      setHexDraft(clean);

      if (paintTarget === 'CAR') {
        const nextFinish =
          upgrade.exteriorFinish === 'Original' ? 'Main' : upgrade.exteriorFinish;
        updateVehicleUpgrade(car.id, {
          exteriorPaintHex: clean,
          exteriorFinish: nextFinish,
        });
      } else if (paintTarget === 'WHEELS') {
        updateVehicleUpgrade(car.id, { wheelPaintHex: clean });
      } else if (paintTarget === 'CALIPERS') {
        updateVehicleUpgrade(car.id, { caliperPaintHex: clean });
      } else if (paintTarget === 'VINYL') {
        if (!activeLayer || activeLayer.locked) return;
        const nextVinyls = upgrade.vinyls.map((v) =>
          v.id === activeLayer.id ? { ...v, colorHex: clean } : v,
        );
        updateVehicleUpgrade(car.id, { vinyls: nextVinyls });
      }
    },
    [car.id, paintTarget, activeLayer, upgrade.exteriorFinish, upgrade.vinyls],
  );

  // Render 2D Hue-Saturation spectrum canvas whenever luminance (val) changes
  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);
  const [draggingSpectrum, setDraggingSpectrum] = useState(false);

  useEffect(() => {
    const canvas = spectrumCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    // Horizontal Rainbow Hue + Vertical Saturation fade (white/gray at top or bottom? Look at IMG_6303:
    // top row is pale white-tinted saturation -> center/bottom is vivid rainbow, luminance bar controls value)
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

    // Top white tint (low saturation at top -> full saturation near middle)
    const whiteGrad = ctx.createLinearGradient(0, 0, 0, h * 0.55);
    whiteGrad.addColorStop(0, 'rgba(255,255,255,1)');
    whiteGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = whiteGrad;
    ctx.fillRect(0, 0, w, h * 0.55);

    // Bottom dark/luminance fade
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
      const nextVal = ny <= 0.5 ? val : Math.max(0.06, val * (1 - (ny - 0.5) * 1.85));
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

  const currentCarFinishMode = configStringToFinishMode(upgrade.exteriorFinish);

  const handleCycleFinishOrSide = (dir: -1 | 1) => {
    if (paintTarget === 'VINYL' && activeLayer && !activeLayer.locked) {
      const curIdx = VINYL_SIDE_ORDER.indexOf(activeLayer.side);
      const nextSide =
        VINYL_SIDE_ORDER[(curIdx + dir + VINYL_SIDE_ORDER.length) % VINYL_SIDE_ORDER.length];
      const nextVinyls = upgrade.vinyls.map((v) =>
        v.id === activeLayer.id ? { ...v, side: nextSide } : v,
      );
      updateVehicleUpgrade(car.id, { vinyls: nextVinyls });
      engineRef.current?.focusWorkshopView(nextSide);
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

  const handleAddVinylShape = (shape: VinylShapeDefinition) => {
    if (upgrade.vinyls.length >= 10) {
      setNotice('Max 10 vinyl layers reached — delete one to add more');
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
      scale: defaultSide === 'top' ? 1.65 : 0.85,
      rotationDeg: 0,
      colorHex: shape.defaultColor ?? '#FFFFFF',
      opacity: 1,
      locked: false,
    };
    const nextVinyls = [...upgrade.vinyls, newLayer];
    updateVehicleUpgrade(car.id, { vinyls: nextVinyls });
    setSelectedLayerId(newLayer.id);
    engineRef.current?.focusWorkshopView(defaultSide);
    setNotice(`Applied ${shape.label} · ₦0 Free`);
  };

  const handleDeleteActiveVinyl = () => {
    if (!activeLayer) {
      setNotice('No vinyl selected to delete');
      return;
    }
    if (activeLayer.locked) {
      setNotice('Unlock layer before deleting');
      return;
    }
    const nextVinyls = upgrade.vinyls.filter((v) => v.id !== activeLayer.id);
    updateVehicleUpgrade(car.id, { vinyls: nextVinyls });
    setSelectedLayerId(nextVinyls[nextVinyls.length - 1]?.id ?? null);
    setNotice('Vinyl removed');
  };

  const handleToggleActiveLock = () => {
    if (!activeLayer) return;
    const nextLocked = !activeLayer.locked;
    const nextVinyls = upgrade.vinyls.map((v) =>
      v.id === activeLayer.id ? { ...v, locked: nextLocked } : v,
    );
    updateVehicleUpgrade(car.id, { vinyls: nextVinyls });
    setNotice(nextLocked ? 'Vinyl layer locked' : 'Vinyl layer unlocked');
  };

  const handleResetTargetPaint = () => {
    if (paintTarget === 'CAR') {
      updateVehicleUpgrade(car.id, { exteriorFinish: 'Original', exteriorPaintHex: '' });
      setNotice('Body paint reset to Factory M2 CS');
    } else if (paintTarget === 'WHEELS') {
      updateVehicleUpgrade(car.id, { wheelPaintHex: '' });
      setNotice('Wheels reset to Factory Gold/Alloy');
    } else if (paintTarget === 'CALIPERS') {
      updateVehicleUpgrade(car.id, { caliperPaintHex: '' });
      setNotice('Calipers reset to Factory M Compound');
    } else if (paintTarget === 'VINYL' && activeLayer && !activeLayer.locked) {
      const nextVinyls = upgrade.vinyls.map((v) =>
        v.id === activeLayer.id ? { ...v, colorHex: '#FFFFFF', x: 0, y: 0.06, rotationDeg: 0, scale: 0.85 } : v,
      );
      updateVehicleUpgrade(car.id, { vinyls: nextVinyls });
      setNotice('Vinyl layer reset');
    }
  };

  const displayedShapes = useMemo(() => {
    if (vinylTab === 'favorite') {
      return VINYL_SHAPES.filter((s) => favShapeIds.includes(s.id));
    }
    return VINYL_SHAPES;
  }, [vinylTab, favShapeIds]);

  const handleDotLeftPct = Math.max(4, Math.min(96, (hue / 360) * 100));
  const handleDotTopPct = Math.max(4, Math.min(96, (sat * 0.5) * 100));

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Top-Right Workshop Quick Action Icons (Trash, Lock, Reset Exterior) next to FPS pill */}
      <div className="pointer-events-auto fixed top-12 sm:top-14 right-20 sm:right-24 z-30 flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleDeleteActiveVinyl}
          title="Delete selected vinyl"
          aria-label="Delete selected vinyl"
          disabled={!activeLayer}
          className="flex h-8 w-8 items-center justify-center rounded-sm border border-white/40 bg-slate-950/65 text-white transition-colors hover:bg-red-600/80 disabled:opacity-40"
        >
          <Trash2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={handleToggleActiveLock}
          title={activeLayer?.locked ? 'Unlock vinyl layer' : 'Lock vinyl layer'}
          aria-label={activeLayer?.locked ? 'Unlock vinyl layer' : 'Lock vinyl layer'}
          disabled={!activeLayer}
          className={`flex h-8 w-8 items-center justify-center rounded-sm border transition-colors disabled:opacity-40 ${
            activeLayer?.locked
              ? 'border-amber-400 bg-amber-500/80 text-slate-950'
              : 'border-white/40 bg-slate-950/65 text-white hover:bg-slate-800'
          }`}
        >
          {activeLayer?.locked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={() => {
            resetVehicleUpgradeCategory(car, 'exterior');
            setSelectedLayerId(null);
            setNotice('Exterior reset to Factory BMW M2 CS');
          }}
          title="Reset all paint and vinyls"
          aria-label="Reset all exterior paint and vinyls"
          className="flex h-8 w-8 items-center justify-center rounded-sm border border-white/40 bg-slate-950/65 text-white transition-colors hover:bg-slate-800"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
      </div>

      {notice && (
        <div className="pointer-events-none fixed top-13 sm:top-16 left-1/2 -translate-x-1/2 z-30 rounded-sm border border-white/35 bg-slate-950/85 px-3 py-1 font-display text-[11px] font-bold uppercase tracking-wider text-white shadow">
          {notice}
        </div>
      )}

      {/* ====================================================================
          BOTTOM-RIGHT COLOR PICKER CARD MATCHING IMG_6303
      ==================================================================== */}
      <div className="pointer-events-auto fixed right-2 sm:right-4 bottom-2 sm:bottom-3 z-30 flex items-end gap-1.5">
        {/* Vertical Luminance / Brightness Bar */}
        <div className="flex flex-col items-center justify-end pb-1">
          <div className="relative flex h-[126px] sm:h-[146px] w-4 items-center justify-center">
            <div className="h-full w-1.5 rounded-full border border-white/50 bg-gradient-to-b from-white via-slate-400 to-black" />
            <input
              type="range"
              aria-label="Color brightness"
              min={0.08}
              max={1}
              step={0.01}
              value={val}
              onChange={(e) => handleBrightnessChange(Number(e.target.value))}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [writing-mode:vertical-lr] [direction:rtl]"
            />
            <div
              style={{ bottom: `${Math.round(((val - 0.08) / 0.92) * 86 + 6)}%` }}
              className="pointer-events-none absolute left-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-[2px] border border-white bg-[#135b8d] shadow"
            />
          </div>
        </div>

        {/* Main Color Picker Card (< CAR > / Spectrum / < MAIN > / #COLOR CODE) */}
        <div className="relative flex w-[156px] sm:w-[186px] flex-col gap-1">
          {/* Top-left floating Spray Reset button matching IMG_6303 */}
          <button
            type="button"
            onClick={handleResetTargetPaint}
            title={`Reset ${paintTarget.toLowerCase()} paint`}
            aria-label={`Reset ${paintTarget.toLowerCase()} paint`}
            className="flex h-6 w-6 items-center justify-center rounded-full border border-white/50 bg-slate-950/75 text-white hover:bg-[#135b8d]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <div className="overflow-hidden rounded-[2px] border border-white/60 bg-slate-950/85 shadow-2xl">
            {/* Target Row: < CAR > */}
            <div className="flex h-7 items-center justify-between bg-white text-slate-950">
              <button
                type="button"
                aria-label="Previous paint target"
                onClick={() => handleCycleTarget(-1)}
                className="flex h-full w-7 items-center justify-center text-[#135b8d] hover:bg-slate-200"
              >
                <ChevronLeft className="h-4 w-4 stroke-[3]" />
              </button>
              <span className="font-display text-xs font-extrabold uppercase tracking-wider">
                {paintTarget}
              </span>
              <button
                type="button"
                aria-label="Next paint target"
                onClick={() => handleCycleTarget(1)}
                className="flex h-full w-7 items-center justify-center text-[#135b8d] hover:bg-slate-200"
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
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
              onPointerCancel={() => setDraggingSpectrum(false)}
              className="relative h-[86px] sm:h-[104px] w-full cursor-crosshair touch-none"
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
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-4 w-4 rounded-full border-2 border-[#0284c7] ring-1 ring-white shadow"
              />
            </div>

            {/* Finish / Side Row: < MAIN > */}
            <div className="flex h-7 items-center justify-between bg-white text-slate-950">
              <button
                type="button"
                aria-label="Previous finish mode"
                onClick={() => handleCycleFinishOrSide(-1)}
                className="flex h-full w-7 items-center justify-center text-[#135b8d] hover:bg-slate-200"
              >
                <ChevronLeft className="h-4 w-4 stroke-[3]" />
              </button>
              <span className="font-display text-[11px] sm:text-xs font-extrabold uppercase tracking-wider">
                {paintTarget === 'VINYL' && activeLayer
                  ? VINYL_SIDE_LABELS[activeLayer.side]
                  : currentCarFinishMode}
              </span>
              <button
                type="button"
                aria-label="Next finish mode"
                onClick={() => handleCycleFinishOrSide(1)}
                className="flex h-full w-7 items-center justify-center text-[#135b8d] hover:bg-slate-200"
              >
                <ChevronRight className="h-4 w-4 stroke-[3]" />
              </button>
            </div>
          </div>

          {/* #COLOR CODE Hex Input Bar (₦0 Free badge included cleanly) */}
          <div className="flex h-7 items-center justify-between gap-1 rounded-[2px] border border-white/50 bg-slate-950/90 px-2">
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
                  applyHexToActiveTarget(raw);
                }
              }}
              placeholder="#COLOR CODE"
              className="w-full bg-transparent text-center font-display text-[11px] font-bold uppercase tracking-wider text-white placeholder:text-white/70 focus:outline-none"
            />
            <span className="shrink-0 font-display text-[10px] font-extrabold text-emerald-400">
              ₦0
            </span>
          </div>
        </div>
      </div>

      {/* ====================================================================
          BOTTOM-LEFT / CENTER VINYLS BAR MATCHING IMG_6303 (₦0 ALL ITEMS)
      ==================================================================== */}
      <div className="pointer-events-none fixed left-2 sm:left-4 right-[188px] sm:right-[224px] bottom-2 sm:bottom-3 z-30 flex flex-col gap-1">
        {/* Top Row: ALL / FAVORITE + X / 10 + < VINYLS > + Collapse Chevron */}
        <div className="pointer-events-auto flex flex-wrap items-end justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <div className="flex overflow-hidden rounded-[2px] border border-white/60 bg-slate-950/60">
              <button
                type="button"
                onClick={() => setVinylTab('all')}
                className={`px-3 sm:px-4 py-1 font-display text-[10px] sm:text-xs font-extrabold uppercase tracking-wider transition-colors ${
                  vinylTab === 'all' ? 'bg-[#135b8d] text-white' : 'text-white hover:bg-white/10'
                }`}
              >
                ALL
              </button>
              <button
                type="button"
                onClick={() => setVinylTab('favorite')}
                className={`border-l border-white/60 px-2.5 sm:px-3.5 py-1 font-display text-[10px] sm:text-xs font-extrabold uppercase tracking-wider transition-colors ${
                  vinylTab === 'favorite' ? 'bg-[#135b8d] text-white' : 'text-white hover:bg-white/10'
                }`}
              >
                FAVORITE
              </button>
            </div>
            <span className="font-display text-xs sm:text-sm font-extrabold tabular-nums text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.98)]">
              {upgrade.vinyls.length} / 10
            </span>
          </div>

          <div className="flex flex-col items-center gap-0.5">
            <button
              type="button"
              onClick={() => setBarCollapsed((c) => !c)}
              aria-label={barCollapsed ? 'Expand vinyl tray' : 'Collapse vinyl tray'}
              className="flex h-5 w-12 items-center justify-center text-white/85 hover:text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
            >
              {barCollapsed ? (
                <ChevronUp className="h-5 w-5 stroke-[2.8]" />
              ) : (
                <ChevronDown className="h-5 w-5 stroke-[2.8]" />
              )}
            </button>

            <div className="flex h-7 items-center overflow-hidden rounded-[2px] border border-white/60 bg-white text-slate-950 shadow">
              <button
                type="button"
                aria-label="Toggle vinyl mode"
                onClick={() => setVinylBarMode((m) => (m === 'VINYLS' ? 'EDIT' : 'VINYLS'))}
                className="flex h-full w-7 items-center justify-center bg-[#135b8d] text-white hover:bg-[#1972b0]"
              >
                <ChevronLeft className="h-4 w-4 stroke-[3]" />
              </button>
              <span className="min-w-[82px] text-center font-display text-xs font-extrabold uppercase tracking-wider">
                {vinylBarMode}
              </span>
              <button
                type="button"
                aria-label="Toggle vinyl mode"
                onClick={() => setVinylBarMode((m) => (m === 'VINYLS' ? 'EDIT' : 'VINYLS'))}
                className="flex h-full w-7 items-center justify-center bg-[#135b8d] text-white hover:bg-[#1972b0]"
              >
                <ChevronRight className="h-4 w-4 stroke-[3]" />
              </button>
            </div>
          </div>
        </div>

        {/* Expanded Vinyl Shapes Strip OR Active Vinyl Layer Transform Controls */}
        {!barCollapsed && vinylBarMode === 'VINYLS' && (
          <div className="pointer-events-auto flex items-stretch gap-1.5 overflow-x-auto no-scrollbar rounded-[2px] border border-white/30 bg-black/75 p-1">
            {displayedShapes.length > 0 ? (
              displayedShapes.map((shape) => {
                const isFav = favShapeIds.includes(shape.id);
                const isUsedOnCar = upgrade.vinyls.some((v) => v.shapeId === shape.id);
                return (
                  <div
                    key={shape.id}
                    className={`relative flex w-[56px] sm:w-[66px] shrink-0 flex-col items-center justify-between overflow-hidden rounded-[2px] border transition-colors ${
                      isUsedOnCar
                        ? 'border-[#22c55e] bg-slate-900'
                        : 'border-white/25 bg-black/90 hover:border-white/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavoriteVinylShape(shape.id);
                      }}
                      aria-label={`Favorite ${shape.label}`}
                      className="absolute top-0.5 right-0.5 z-10 p-0.5 text-white/40 hover:text-amber-400"
                    >
                      <Star
                        className={`h-3 w-3 ${
                          isFav ? 'fill-amber-400 text-amber-400' : ''
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAddVinylShape(shape)}
                      title={`Apply ${shape.label} (₦0 Free)`}
                      className="flex w-full flex-col items-center pt-1 pb-0.5 cursor-pointer"
                    >
                      <VinylShapeTileCanvas shape={shape} />
                      <div className="mt-0.5 flex w-full items-center justify-center gap-1 border-t border-white/15 bg-black/95 py-0.5">
                        <span className="inline-flex h-3 w-3 items-center justify-center rounded-[1px] bg-emerald-500/20 text-[8px] font-black text-emerald-400">
                          ₦
                        </span>
                        <span className="font-display text-[10px] font-extrabold tabular-nums text-emerald-400">
                          0
                        </span>
                      </div>
                    </button>
                  </div>
                );
              })
            ) : (
              <div className="flex h-14 w-full items-center justify-center px-3 text-xs font-bold uppercase text-white/75">
                No favorite vinyls yet — tap the star on any shape
              </div>
            )}
          </div>
        )}

        {/* Active Layer Editor (Switch via < VINYLS > arrow to < EDIT > to adjust position, scale, rotate, side) */}
        {!barCollapsed && vinylBarMode === 'EDIT' && (
          <div className="pointer-events-auto rounded-[2px] border border-white/35 bg-slate-950/90 p-2 text-white">
            {upgrade.vinyls.length > 0 && activeLayer ? (
              <div className="space-y-1.5">
                {/* Active layer chips */}
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-1">
                  {upgrade.vinyls.map((v, i) => {
                    const active = v.id === activeLayer.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setSelectedLayerId(v.id);
                          setPaintTarget('VINYL');
                          engineRef.current?.focusWorkshopView(v.side);
                        }}
                        className={`shrink-0 rounded-[2px] border px-2 py-0.5 font-display text-[10px] font-extrabold uppercase ${
                          active
                            ? 'border-[#38bdf8] bg-[#135b8d] text-white'
                            : 'border-white/30 bg-white/10 text-white/80'
                        }`}
                      >
                        #{i + 1} {v.shapeId.replace('_', ' ')} · ₦0
                      </button>
                    );
                  })}
                </div>

                {/* Placement side switcher */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {VINYL_SIDE_ORDER.map((side) => (
                    <button
                      key={side}
                      type="button"
                      disabled={activeLayer.locked}
                      onClick={() => {
                        const next = upgrade.vinyls.map((v) =>
                          v.id === activeLayer.id ? { ...v, side } : v,
                        );
                        updateVehicleUpgrade(car.id, { vinyls: next });
                        engineRef.current?.focusWorkshopView(side);
                      }}
                      className={`rounded-[2px] border px-2 py-0.5 font-display text-[10px] font-extrabold uppercase disabled:opacity-45 ${
                        activeLayer.side === side
                          ? 'border-[#38bdf8] bg-[#135b8d] text-white'
                          : 'border-white/30 bg-white/10 text-white/85'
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
                        : 'border-white/30 bg-white/10 text-white'
                    }`}
                  >
                    TINT COLOR
                  </button>
                </div>

                {/* X, Y, Scale, Rotate sliders */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-bold uppercase">
                  <label className="flex flex-col gap-0.5">
                    <span>POS X ({activeLayer.x.toFixed(2)})</span>
                    <input
                      type="range"
                      min={-0.95}
                      max={0.95}
                      step={0.02}
                      disabled={activeLayer.locked}
                      value={activeLayer.x}
                      onChange={(e) => {
                        const valNum = Number(e.target.value);
                        updateVehicleUpgrade(car.id, {
                          vinyls: upgrade.vinyls.map((v) =>
                            v.id === activeLayer.id ? { ...v, x: valNum } : v,
                          ),
                        });
                      }}
                      className="h-2 accent-white cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-0.5">
                    <span>POS Y ({activeLayer.y.toFixed(2)})</span>
                    <input
                      type="range"
                      min={-0.95}
                      max={0.95}
                      step={0.02}
                      disabled={activeLayer.locked}
                      value={activeLayer.y}
                      onChange={(e) => {
                        const valNum = Number(e.target.value);
                        updateVehicleUpgrade(car.id, {
                          vinyls: upgrade.vinyls.map((v) =>
                            v.id === activeLayer.id ? { ...v, y: valNum } : v,
                          ),
                        });
                      }}
                      className="h-2 accent-white cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-0.5">
                    <span>SCALE ({activeLayer.scale.toFixed(2)}X)</span>
                    <input
                      type="range"
                      min={0.2}
                      max={2.4}
                      step={0.05}
                      disabled={activeLayer.locked}
                      value={activeLayer.scale}
                      onChange={(e) => {
                        const valNum = Number(e.target.value);
                        updateVehicleUpgrade(car.id, {
                          vinyls: upgrade.vinyls.map((v) =>
                            v.id === activeLayer.id ? { ...v, scale: valNum } : v,
                          ),
                        });
                      }}
                      className="h-2 accent-white cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-0.5">
                    <span>ROTATE ({Math.round(activeLayer.rotationDeg)}°)</span>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={5}
                      disabled={activeLayer.locked}
                      value={activeLayer.rotationDeg}
                      onChange={(e) => {
                        const valNum = Number(e.target.value);
                        updateVehicleUpgrade(car.id, {
                          vinyls: upgrade.vinyls.map((v) =>
                            v.id === activeLayer.id ? { ...v, rotationDeg: valNum } : v,
                          ),
                        });
                      }}
                      className="h-2 accent-white cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <div className="flex h-12 items-center justify-center text-xs font-bold uppercase text-white/75">
                Switch back to VINYLS and tap any shape (₦0 Free) to place on your car
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
