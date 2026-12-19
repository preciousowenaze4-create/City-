import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  Crown,
  Flame,
  RotateCcw,
  Shield,
  ShoppingCart,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { OpenWorldEngine } from '../world/OpenWorldEngine';
import {
  getEffectiveVehicleSpecs,
  getEngineUpgradeCatalogForVehicle,
  getOtherUpgradeCatalogForVehicle,
  getVehicleExhaustTipCount,
  resetVehicleUpgradeCategory,
  updateVehicleUpgrade,
  type EngineSwapId,
  type GarageVehicleSpec,
  type OtherTuningItem,
  type OtherTuningItemId,
  type VehicleUpgradeConfig,
} from '../world/garageVehicles';
import {
  getTuningPartArtworkUrl,
  preloadAllTuningPartArtwork,
  subscribeTuningArtworkReady,
} from '../world/tuningPartArtwork';

export type TuningTopBarAction = 'money' | 'shop' | 'clan' | 'premium';

interface PerformanceTuningOverlayProps {
  car: GarageVehicleSpec;
  upgrade: VehicleUpgradeConfig;
  engineMuted: boolean;
  onToggleMute: () => void;
  onClose: () => void;
  onNotice: (msg: string) => void;
  onOpenTopAction?: (action: TuningTopBarAction) => void;
  engineRef: React.RefObject<OpenWorldEngine | null>;
}

type TuningSubTab = 'engine' | 'other';

function CashBillDarkIcon({ className = 'h-4 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 18" fill="none" className={className} aria-hidden="true">
      <rect
        x="1.5"
        y="3"
        width="21"
        height="12"
        rx="1.5"
        stroke="#4ade80"
        strokeWidth="1.5"
        fill="#0f291c"
      />
      <rect
        x="5"
        y="1"
        width="21"
        height="12"
        rx="1.5"
        stroke="#4ade80"
        strokeWidth="1.5"
        fill="#133825"
      />
      <circle cx="15.5" cy="7" r="2.5" stroke="#4ade80" strokeWidth="1.4" />
      <path d="M8.5 4.2v5.6M22.5 4.2v5.6" stroke="#4ade80" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function GoldCoinDarkIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 22 22" fill="none" className={className} aria-hidden="true">
      <circle cx="11" cy="11" r="9" fill="#3b2d0a" stroke="#facc15" strokeWidth="2" />
      <circle cx="11" cy="11" r="4.8" stroke="#fde047" strokeWidth="1.4" />
    </svg>
  );
}

function ExhaustMufflerIcon({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M5 27L11 21M11 21L19 13C20.4 11.6 22.6 11.6 24 13L25 14C26.4 15.4 26.4 17.6 25 19L17 27C15.6 28.4 13.4 28.4 12 27L11 26"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M23.5 12.5L29.5 6.5C30.4 5.6 31.8 6.4 31.4 7.7L29.6 11.2L26 14.8"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M15.5 17.5L19.5 21.5"
        stroke="#4ade80"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PedestalPlatformSvg({ selected }: { selected: boolean }) {
  return (
    <svg
      viewBox="0 0 120 38"
      fill="none"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-1 bottom-0.5 h-[28px] sm:h-[32px] [@media(max-height:480px)]:h-[18px] w-[calc(100%-8px)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`pedTop-${selected ? 's' : 'n'}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={selected ? '#425257' : '#3d4652'} />
          <stop offset="55%" stopColor={selected ? '#263335' : '#252c36'} />
          <stop offset="100%" stopColor="#141920" />
        </linearGradient>
      </defs>
      {/* Ambient contact shadow under pedestal */}
      <polygon
        points="4,22 60,37 116,22 60,12"
        fill="rgba(0,0,0,0.65)"
      />
      {/* Left front beveled skirt */}
      <polygon
        points="10,16 60,29 60,35 10,22"
        fill="#151b23"
      />
      {/* Right front beveled skirt */}
      <polygon
        points="60,29 110,16 110,22 60,35"
        fill="#0d1218"
      />
      {/* Diamond metallic top deck */}
      <polygon
        points="10,16 60,3 110,16 60,29"
        fill={`url(#pedTop-${selected ? 's' : 'n'})`}
        stroke={selected ? 'rgba(74,222,128,0.45)' : 'rgba(255,255,255,0.22)'}
        strokeWidth="0.9"
      />
      {/* Crisp bevel rim highlights */}
      <path
        d="M10 16 L60 29 L110 16"
        stroke={selected ? 'rgba(134,239,172,0.55)' : 'rgba(226,232,240,0.34)'}
        strokeWidth="1.05"
      />
    </svg>
  );
}

function isOtherItemInstalled(item: OtherTuningItem, upg: VehicleUpgradeConfig): boolean {
  switch (item.id) {
    case 'turbo_1':
      return upg.turboTier === 1;
    case 'turbo_2':
      return upg.turboTier === 2;
    case 'turbo_3':
      return upg.turboTier === 3;
    case 'tyre_offroad':
      return upg.tyreCompound === 'OFFROAD';
    case 'tyre_touring':
      return upg.tyreCompound === 'TOURING';
    case 'tyre_sport':
      return upg.tyreCompound === 'SPORT';
    case 'tyre_semislick':
      return upg.tyreCompound === 'SEMI-SLICK';
    case 'exhaust_1':
      return upg.exhaustTier === 1 && !upg.exhaustBurble;
    case 'exhaust_2':
      return upg.exhaustTier === 2 && !upg.exhaustShot;
    case 'exhaust_burble':
      return upg.exhaustBurble;
    case 'exhaust_shot':
      return upg.exhaustShot;
    case 'ecu_1':
      return upg.ecuStage >= 2;
    case 'brake_1':
      return upg.brakeTier === 1;
    case 'brake_2':
      return upg.brakeTier === 2;
    case 'intercooler_1':
      return upg.intercoolerTier >= 1;
    case 'gearbox_1':
      return upg.gearboxTier >= 1;
    default:
      return false;
  }
}

function NairaZeroBadge() {
  return (
    <span className="inline-flex items-center justify-center gap-1.5">
      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#22c55e] font-display text-[10px] font-black leading-none text-white shadow-[0_0_8px_rgba(34,197,94,0.5)]">
        ₦
      </span>
      <span className="font-display text-xs sm:text-[13px] font-extrabold tabular-nums text-white">
        0
      </span>
    </span>
  );
}

export const PerformanceTuningOverlay: React.FC<PerformanceTuningOverlayProps> = ({
  car,
  upgrade,
  engineMuted,
  onToggleMute,
  onClose,
  onNotice,
  onOpenTopAction,
  engineRef,
}) => {
  const [subTab, setSubTab] = useState<TuningSubTab>('engine');
  const [selectedEngineId, setSelectedEngineId] = useState<Exclude<EngineSwapId, 'stock'>>(
    upgrade.engineId !== 'stock' ? upgrade.engineId : 'v8_40_biturbo',
  );
  const [selectedOtherId, setSelectedOtherId] = useState<OtherTuningItemId>('tyre_sport');
  const [revHeld, setRevHeld] = useState(false);
  const [, setArtRev] = useState(0);
  const [fps, setFps] = useState(60);
  const [scannedExhaustCount, setScannedExhaustCount] = useState<number | null>(
    () => engineRef.current?.getShowroomExhaustTipCount() ?? null,
  );

  useEffect(() => {
    void preloadAllTuningPartArtwork();
    return subscribeTuningArtworkReady(() => {
      setArtRev((n) => n + 1);
    });
  }, []);

  // Reset scanned count immediately on car switch so previous car's shape never leaks
  useEffect(() => {
    setScannedExhaustCount(null);
  }, [car.id]);

  // Sample live engine FPS & scanned exhaust count cleanly on a 500ms interval without a competing rAF loop
  useEffect(() => {
    const readTelemetry = () => {
      const engineFps = engineRef.current?.getFps();
      if (engineFps && engineFps > 5) {
        setFps(Math.min(120, Math.round(engineFps)));
      }
      const tips = engineRef.current?.getShowroomExhaustTipCount();
      if (typeof tips === 'number') {
        setScannedExhaustCount((prev) => (prev === tips ? prev : tips));
      }
    };
    readTelemetry();
    const id = window.setInterval(readTelemetry, 500);
    return () => window.clearInterval(id);
  }, [engineRef, car.id]);

  const stripRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingTrackRef = useRef(false);
  const [thumbMetrics, setThumbMetrics] = useState<{ leftPct: number; widthPct: number }>({
    leftPct: 0,
    widthPct: 55,
  });

  // Keep selected card synced if active vehicle changes
  useEffect(() => {
    setSelectedEngineId(upgrade.engineId !== 'stock' ? upgrade.engineId : 'v8_40_biturbo');
    setSelectedOtherId('tyre_sport');
  }, [car.id, upgrade.engineId]);

  // Open hood on ENGINE tab, close hood on OTHER tab, clear rev hold on unmount
  useEffect(() => {
    engineRef.current?.setShowroomUpgradeTab(
      subTab === 'engine' ? 'tuning_engine' : 'tuning_other',
    );
  }, [subTab, engineRef]);

  useEffect(() => {
    const eng = engineRef.current;
    return () => {
      eng?.setShowroomRevHeld(false);
    };
  }, [engineRef]);

  const updateScrollThumb = useCallback(() => {
    const el = stripRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    if (scrollWidth <= clientWidth + 2) {
      setThumbMetrics({ leftPct: 0, widthPct: 100 });
      return;
    }
    const widthPct = Math.max(16, Math.min(90, (clientWidth / scrollWidth) * 100));
    const maxScroll = Math.max(1, scrollWidth - clientWidth);
    const leftPct = (scrollLeft / maxScroll) * (100 - widthPct);
    setThumbMetrics({ leftPct, widthPct });
  }, []);

  useEffect(() => {
    const raf = window.requestAnimationFrame(updateScrollThumb);
    window.addEventListener('resize', updateScrollThumb);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateScrollThumb);
    };
  }, [subTab, car.id, updateScrollThumb]);

  const scrollStripFromTrackPointer = useCallback((clientX: number) => {
    const track = trackRef.current;
    const strip = stripRef.current;
    if (!track || !strip) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth);
    if (maxScroll <= 0) return;
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    strip.scrollLeft = frac * maxScroll;
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (draggingTrackRef.current) {
        scrollStripFromTrackPointer(e.clientX);
      }
    };
    const onUp = () => {
      draggingTrackRef.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [scrollStripFromTrackPointer]);

  const exhaustTipCount = useMemo(
    () => getVehicleExhaustTipCount(car, scannedExhaustCount),
    [car, scannedExhaustCount],
  );
  const otherCatalog = useMemo(
    () => getOtherUpgradeCatalogForVehicle(car, scannedExhaustCount),
    [car, scannedExhaustCount],
  );

  // If the selected upgrade was filtered out (e.g., exhaust item on an EV), fall back cleanly
  useEffect(() => {
    if (!otherCatalog.some((o) => o.id === selectedOtherId)) {
      const fallback = otherCatalog.find((o) => o.id === 'tyre_sport') ?? otherCatalog[0];
      if (fallback) {
        setSelectedOtherId(fallback.id);
      }
    }
  }, [otherCatalog, selectedOtherId]);

  const engineCatalog = useMemo(
    () => getEngineUpgradeCatalogForVehicle(car),
    [car],
  );
  const selectedEngineItem = useMemo(
    () => engineCatalog.find((e) => e.id === selectedEngineId) ?? engineCatalog[0],
    [engineCatalog, selectedEngineId],
  );
  const selectedOtherItem = useMemo(
    () => otherCatalog.find((o) => o.id === selectedOtherId) ?? otherCatalog[0],
    [otherCatalog, selectedOtherId],
  );

  // Live preview effective specs for the highlighted card
  const previewEff = useMemo(() => {
    if (subTab === 'engine') {
      return getEffectiveVehicleSpecs(car, { engineId: selectedEngineItem.id });
    }
    return getEffectiveVehicleSpecs(car, selectedOtherItem.patch);
  }, [car, subTab, selectedEngineItem, selectedOtherItem]);

  const isSelectedInstalled =
    subTab === 'engine'
      ? upgrade.engineId === selectedEngineItem.id
      : isOtherItemInstalled(selectedOtherItem, upgrade);

  const handleEquipSelected = () => {
    engineRef.current?.unlockAudioOnGesture();
    if (subTab === 'engine') {
      updateVehicleUpgrade(car.id, { engineId: selectedEngineItem.id });
      onNotice(`${selectedEngineItem.titleTop} ${selectedEngineItem.titleBottom} EQUIPPED (₦0)`);
      engineRef.current?.triggerShowroomEquipRev({ engineSwapped: true });
    } else {
      updateVehicleUpgrade(car.id, selectedOtherItem.patch);
      const label = [selectedOtherItem.titleTop, selectedOtherItem.titleBottom]
        .filter(Boolean)
        .join(' ');
      onNotice(`${label} EQUIPPED (₦0)`);
      engineRef.current?.triggerShowroomEquipRev({
        engineSwapped: false,
        exhaustUpgraded: selectedOtherItem.id.startsWith('exhaust'),
      });
    }
  };

  const handleResetTab = () => {
    engineRef.current?.unlockAudioOnGesture();
    if (subTab === 'engine') {
      resetVehicleUpgradeCategory(car, 'tuning_engine');
      onNotice(`${car.brand} ${car.name} ENGINE RESET TO STOCK`);
    } else {
      resetVehicleUpgradeCategory(car, 'tuning_other');
      onNotice(`${car.brand} ${car.name} PERFORMANCE PARTS RESET TO STOCK`);
    }
  };

  const startRev = () => {
    setRevHeld(true);
    engineRef.current?.setShowroomRevHeld(true);
  };

  const stopRev = () => {
    setRevHeld(false);
    engineRef.current?.setShowroomRevHeld(false);
  };

  // Pre-compute normalized bar widths for the 8 specification rows
  const specRows = useMemo(() => {
    const hpPct = Math.max(0.16, Math.min(1, previewEff.horsepower / 1600));
    const nmPct = Math.max(0.16, Math.min(1, previewEff.torqueNm / 1700));
    const rpmPct = Math.max(0.38, Math.min(1, previewEff.maxRpm / 9500));
    const tyrePct =
      previewEff.tyreType === 'SEMI-SLICK'
        ? 0.96
        : previewEff.tyreType === 'SPORT'
          ? 0.86
          : previewEff.tyreType === 'OFFROAD'
            ? 0.78
            : 0.70;
    const brakePct = Math.max(0.35, Math.min(1, previewEff.brakeForce / 2600));
    const shiftPct = Math.max(0.32, Math.min(1, 1 - (previewEff.shiftTimeSec - 0.08) / 0.24));
    const aspPct =
      previewEff.upgrade.turboTier >= 3
        ? 0.98
        : previewEff.upgrade.turboTier === 2
          ? 0.86
          : previewEff.upgrade.turboTier === 1
            ? 0.74
            : 0.62;
    const classPct = previewEff.vehicleClass.includes('S+')
      ? 0.96
      : previewEff.vehicleClass.startsWith('S')
        ? 0.84
        : previewEff.vehicleClass.startsWith('T4')
          ? 0.74
          : previewEff.vehicleClass.startsWith('T3')
            ? 0.65
            : 0.50;

    const hpText =
      subTab === 'engine'
        ? `${previewEff.horsepower} HP (${
            previewEff.upgrade.ecuStage >= 2
              ? 'STAGE 3 TUNED'
              : `${previewEff.maxRpm} RPM`
          })`
        : `${previewEff.horsepower} HP @ ${previewEff.maxRpm} RPM`;

    return [
      { label: 'HP', value: hpText, pct: hpPct },
      { label: 'TORQUE', value: `${previewEff.torqueNm} NM (2000-5800)`, pct: nmPct },
      { label: 'MAX RPM', value: `${previewEff.maxRpm}`, pct: rpmPct },
      { label: 'TYRE', value: previewEff.tyreDesc, pct: tyrePct },
      { label: 'BRAKE', value: previewEff.brakeDesc, pct: brakePct },
      { label: 'SHIFT TIME', value: previewEff.shiftDesc, pct: shiftPct },
      { label: 'ASPIRATION', value: previewEff.aspiration, pct: aspPct },
      { label: 'CLASS', value: previewEff.vehicleClass, pct: classPct },
    ];
  }, [previewEff, subTab]);

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between select-none">
      {/* Top Section: Exact Dark Translucent Status Bar + Centered ENGINE | OTHER Switcher */}
      <div className="flex w-full flex-col items-center">
        <header className="pointer-events-auto flex h-10 sm:h-11 [@media(max-height:480px)]:h-9 w-full items-center border-b border-white/15 bg-[#0c141d]/94 text-white shadow-[0_2px_12px_rgba(0,0,0,0.45)]">
          {/* Far-Left Teal/Blue Square Back Button */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to car upgrade bay"
            className="flex h-full w-11 sm:w-12 shrink-0 items-center justify-center bg-[#0d5879] text-white transition hover:bg-[#106c95] active:brightness-90"
          >
            <ChevronLeft className="h-6 w-6 stroke-[2.8]" />
          </button>

          {/* Scrollable Wallet / Status Strip (all zero-cost / clean) */}
          <div className="flex h-full min-w-0 flex-1 items-center overflow-x-auto no-scrollbar">
            {/* Cash Counter (₦0 / 0) */}
            <div className="flex h-full shrink-0 items-center gap-2 border-r border-white/15 px-3 sm:px-4">
              <CashBillDarkIcon className="h-4 w-5 shrink-0" />
              <span className="font-display text-xs sm:text-sm font-extrabold tabular-nums text-white">
                0
              </span>
            </div>

            {/* Gold Coin Counter (0) */}
            <div className="flex h-full shrink-0 items-center gap-1.5 border-r border-white/15 px-3 sm:px-4">
              <GoldCoinDarkIcon className="h-4 w-4 shrink-0" />
              <span className="font-display text-xs sm:text-sm font-extrabold tabular-nums text-white">
                0
              </span>
            </div>

            {/* GET MONEY */}
            <button
              type="button"
              onClick={() => onOpenTopAction?.('money')}
              className="flex h-full shrink-0 items-center gap-1.5 border-r border-white/15 px-2.5 sm:px-3.5 text-white transition hover:bg-white/10 whitespace-nowrap"
            >
              <span className="flex h-4 w-5 items-center justify-center rounded-[2px] border border-white/75 text-[10px] font-extrabold text-white">
                $
              </span>
              <span className="font-display text-[11px] sm:text-xs font-bold uppercase tracking-wide">
                GET MONEY
              </span>
            </button>

            {/* SHOP */}
            <button
              type="button"
              onClick={() => onOpenTopAction?.('shop')}
              className="relative flex h-full shrink-0 items-center gap-1.5 border-r border-white/15 px-2.5 sm:px-3.5 text-white transition hover:bg-white/10 whitespace-nowrap"
            >
              <ShoppingCart className="h-4 w-4 fill-white text-white" />
              <span className="font-display text-[11px] sm:text-xs font-bold uppercase tracking-wide">
                SHOP
              </span>
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 font-display text-[9px] font-black leading-none text-white">
                1
              </span>
            </button>

            {/* CLAN */}
            <button
              type="button"
              onClick={() => onOpenTopAction?.('clan')}
              className="flex h-full shrink-0 items-center gap-1.5 border-r border-white/15 px-2.5 sm:px-3.5 text-white transition hover:bg-white/10 whitespace-nowrap"
            >
              <Shield className="h-4 w-4 fill-white text-white" />
              <span className="font-display text-[11px] sm:text-xs font-bold uppercase tracking-wide">
                CLAN
              </span>
            </button>

            {/* Gold BUY PREMIUM CTA */}
            <button
              type="button"
              onClick={() => onOpenTopAction?.('premium')}
              className="mx-1.5 flex h-7 sm:h-8 shrink-0 items-center gap-1.5 rounded-[4px] border border-[#fef08a] bg-gradient-to-b from-[#ffe23b] to-[#f0b400] px-3 sm:px-4 text-slate-950 shadow-[0_2px_10px_rgba(250,204,21,0.3)] transition hover:brightness-105 active:scale-[0.98] whitespace-nowrap"
            >
              <Crown className="h-3.5 w-3.5 fill-slate-950 text-slate-950" />
              <span className="font-display text-[10px] sm:text-xs font-black uppercase leading-none tracking-wide">
                BUY PREMIUM
              </span>
            </button>

            <div className="min-w-2 flex-1" />
          </div>

          {/* Top-Right Live Green-Dot FPS Badge */}
          <div className="flex h-full shrink-0 items-center gap-1.5 border-l border-white/10 px-2.5 sm:px-4">
            <span className="h-2 w-2 rounded-full bg-[#4ade80] shadow-[0_0_8px_#4ade80]" />
            <span className="font-display text-xs sm:text-sm font-extrabold tabular-nums text-white whitespace-nowrap">
              {fps} <span className="text-[10px] font-bold text-white/80">FPS</span>
            </span>
          </div>
        </header>

        {/* Center Top Tab Switcher: ENGINE | OTHER */}
        <div className="mt-2 sm:mt-3 [@media(max-height:480px)]:mt-1 flex w-full justify-center px-3">
          <div
            role="tablist"
            aria-label="Tuning category"
            className="pointer-events-auto inline-flex items-center rounded-[10px] border border-white/25 bg-[#121923]/92 p-1 [@media(max-height:480px)]:p-0.5 shadow-[0_8px_24px_rgba(0,0,0,0.48)]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'engine'}
              onClick={() => setSubTab('engine')}
              className={`min-w-[112px] sm:min-w-[152px] [@media(max-height:480px)]:min-w-[96px] h-8 sm:h-9 [@media(max-height:480px)]:h-7 rounded-[7px] px-4 [@media(max-height:480px)]:px-3 font-display text-xs sm:text-sm [@media(max-height:480px)]:text-[11px] font-extrabold uppercase tracking-wider transition-all whitespace-nowrap ${
                subTab === 'engine'
                  ? 'bg-gradient-to-b from-[#55ee8e] to-[#34d36b] text-[#052411] shadow-[0_0_20px_rgba(74,222,128,0.6)]'
                  : 'bg-transparent text-white hover:bg-white/10'
              }`}
            >
              ENGINE
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'other'}
              onClick={() => setSubTab('other')}
              className={`min-w-[112px] sm:min-w-[152px] [@media(max-height:480px)]:min-w-[96px] h-8 sm:h-9 [@media(max-height:480px)]:h-7 rounded-[7px] px-4 [@media(max-height:480px)]:px-3 font-display text-xs sm:text-sm [@media(max-height:480px)]:text-[11px] font-extrabold uppercase tracking-wider transition-all whitespace-nowrap ${
                subTab === 'other'
                  ? 'bg-gradient-to-b from-[#55ee8e] to-[#34d36b] text-[#052411] shadow-[0_0_20px_rgba(74,222,128,0.6)]'
                  : 'bg-transparent text-white hover:bg-white/10'
              }`}
            >
              OTHER
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Half: Horizontal Card Carousel + Right Specifications Panel + RESET / BUY / EQUIP */}
      <div className="relative flex w-full flex-col items-center px-2 sm:px-5 pb-2.5 sm:pb-4 [@media(max-height:480px)]:pb-1.5">
        <div className="flex w-full max-w-[1360px] items-end justify-center gap-2 sm:gap-3.5 [@media(max-height:480px)]:gap-2">
          {/* Left/Center Column: Portrait Cards + Synced Scrollbar Track */}
          <div className="min-w-0 flex-1 flex flex-col items-center">
            <div
              ref={stripRef}
              onScroll={updateScrollThumb}
              className="pointer-events-auto flex w-full items-stretch gap-2 sm:gap-2.5 [@media(max-height:480px)]:gap-1.5 overflow-x-auto no-scrollbar px-1 py-1 [@media(max-height:480px)]:py-0.5"
            >
              {subTab === 'engine'
                ? engineCatalog.map((item) => {
                    const selected = item.id === selectedEngineItem.id;
                    const installed = upgrade.engineId === item.id;
                    const artUrl = getTuningPartArtworkUrl(item.artKey);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedEngineId(item.id)}
                        className={`relative flex h-[150px] sm:h-[178px] [@media(max-height:480px)]:h-[100px] w-[96px] sm:w-[114px] [@media(max-height:480px)]:w-[78px] shrink-0 flex-col justify-between overflow-hidden rounded-[9px] transition-colors select-none ${
                          selected
                            ? 'border-[2px] border-[#4ade80] bg-gradient-to-b from-[#1a2e26]/95 via-[#101c18]/95 to-[#0b1310]/98 shadow-[0_0_22px_rgba(74,222,128,0.58),inset_0_0_16px_rgba(74,222,128,0.16)]'
                            : 'border border-white/25 bg-gradient-to-b from-[#171f2b]/92 via-[#10161f]/94 to-[#0b0f15]/96 hover:border-white/50'
                        }`}
                      >
                        <div className="flex min-h-[34px] sm:min-h-[38px] [@media(max-height:480px)]:min-h-[24px] w-full flex-col items-center justify-center px-1.5 pt-1.5 [@media(max-height:480px)]:pt-1 text-center">
                          <span className="block max-w-full truncate font-display text-[10.5px] sm:text-[11.5px] [@media(max-height:480px)]:text-[9px] font-extrabold uppercase leading-tight tracking-wide text-white">
                            {item.titleTop}
                          </span>
                          <span className="block max-w-full truncate font-display text-[8.5px] sm:text-[9.5px] [@media(max-height:480px)]:text-[7.5px] font-bold uppercase leading-tight tracking-wider text-white/85">
                            {item.titleBottom}
                          </span>
                        </div>

                        <div className="relative flex min-h-0 flex-1 items-center justify-center px-1.5 pb-3.5 [@media(max-height:480px)]:px-1 [@media(max-height:480px)]:pb-2">
                          <PedestalPlatformSvg selected={selected} />
                          {artUrl && (
                            <img
                              src={artUrl}
                              alt={`${item.titleTop} ${item.titleBottom}`}
                              draggable={false}
                              className="relative z-10 max-h-full max-w-full object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.82)]"
                            />
                          )}
                        </div>

                        {installed ? (
                          <div className="flex h-[27px] sm:h-[31px] [@media(max-height:480px)]:h-[20px] w-full items-center justify-center border-t border-[#fef08a] bg-gradient-to-b from-[#fde047] to-[#eab308] font-display text-[10px] sm:text-[11px] [@media(max-height:480px)]:text-[9px] font-extrabold uppercase tracking-wider text-[#0f172a]">
                            INSTALLED
                          </div>
                        ) : (
                          <div className="flex h-[27px] sm:h-[31px] [@media(max-height:480px)]:h-[20px] w-full items-center justify-center border-t border-white/15 bg-[#090d13]/92">
                            <NairaZeroBadge />
                          </div>
                        )}
                      </button>
                    );
                  })
                : otherCatalog.map((item) => {
                    const selected = item.id === selectedOtherItem.id;
                    const installed = isOtherItemInstalled(item, upgrade);
                    const artUrl = getTuningPartArtworkUrl(item.artKey);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedOtherId(item.id)}
                        className={`relative flex h-[150px] sm:h-[178px] [@media(max-height:480px)]:h-[100px] w-[96px] sm:w-[114px] [@media(max-height:480px)]:w-[78px] shrink-0 flex-col justify-between overflow-hidden rounded-[9px] transition-colors select-none ${
                          selected
                            ? 'border-[2px] border-[#4ade80] bg-gradient-to-b from-[#1a2e26]/95 via-[#101c18]/95 to-[#0b1310]/98 shadow-[0_0_22px_rgba(74,222,128,0.58),inset_0_0_16px_rgba(74,222,128,0.16)]'
                            : 'border border-white/25 bg-gradient-to-b from-[#171f2b]/92 via-[#10161f]/94 to-[#0b0f15]/96 hover:border-white/50'
                        }`}
                      >
                        <div className="flex min-h-[34px] sm:min-h-[38px] [@media(max-height:480px)]:min-h-[24px] w-full flex-col items-center justify-center px-1.5 pt-1.5 [@media(max-height:480px)]:pt-1 text-center">
                          <span className="block font-display text-[11px] sm:text-[12px] [@media(max-height:480px)]:text-[9.5px] font-extrabold uppercase leading-tight tracking-wide text-white whitespace-nowrap">
                            {item.titleTop}
                          </span>
                          {item.titleBottom && (
                            <span className="block font-display text-[9px] sm:text-[10px] [@media(max-height:480px)]:text-[8px] font-bold uppercase leading-tight tracking-wider text-white/85 whitespace-nowrap">
                              {item.titleBottom}
                            </span>
                          )}
                        </div>

                        <div className="relative flex min-h-0 flex-1 items-center justify-center px-1.5 pb-3.5 [@media(max-height:480px)]:px-1 [@media(max-height:480px)]:pb-2">
                          <PedestalPlatformSvg selected={selected} />
                          {artUrl && (
                            <img
                              src={artUrl}
                              alt={`${item.titleTop} ${item.titleBottom}`.trim()}
                              draggable={false}
                              className="relative z-10 max-h-full max-w-full object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.82)]"
                            />
                          )}
                        </div>

                        {installed ? (
                          <div className="flex h-[27px] sm:h-[31px] [@media(max-height:480px)]:h-[20px] w-full items-center justify-center border-t border-[#fef08a] bg-gradient-to-b from-[#fde047] to-[#eab308] font-display text-[10px] sm:text-[11px] [@media(max-height:480px)]:text-[9px] font-extrabold uppercase tracking-wider text-[#0f172a]">
                            INSTALLED
                          </div>
                        ) : (
                          <div className="flex h-[27px] sm:h-[31px] [@media(max-height:480px)]:h-[20px] w-full items-center justify-center border-t border-white/15 bg-[#090d13]/92">
                            <NairaZeroBadge />
                          </div>
                        )}
                      </button>
                    );
                  })}
            </div>

            {/* Horizontal Slider Bar Track beneath the cards */}
            <div className="pointer-events-auto mt-1.5 [@media(max-height:480px)]:mt-1 w-full px-1">
              <div
                ref={trackRef}
                onPointerDown={(e) => {
                  draggingTrackRef.current = true;
                  scrollStripFromTrackPointer(e.clientX);
                }}
                className="relative h-[7px] [@media(max-height:480px)]:h-[5px] w-full cursor-pointer rounded-full border border-white/22 bg-[#0c121a]/92"
              >
                <div
                  className="absolute top-[1px] bottom-[1px] rounded-full bg-gradient-to-b from-white to-slate-300 shadow-[0_0_8px_rgba(255,255,255,0.35)] transition-[left,width] duration-75"
                  style={{
                    left: `${thumbMetrics.leftPct}%`,
                    width: `${thumbMetrics.widthPct}%`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Right Specifications Panel matching Reference Images 1 & 2 */}
          <aside
            aria-label={subTab === 'engine' ? 'Engine specifications' : 'Performance specifications'}
            className="pointer-events-auto w-[206px] sm:w-[254px] [@media(max-height:480px)]:w-[174px] shrink-0 rounded-[9px] border border-white/25 bg-[#0e151f]/94 p-2.5 sm:p-3 [@media(max-height:480px)]:p-1.5 text-white shadow-2xl"
          >
            <h3 className="border-b border-white/15 pb-1 [@media(max-height:480px)]:pb-0.5 mb-1.5 [@media(max-height:480px)]:mb-1 font-display text-[10px] sm:text-[11px] [@media(max-height:480px)]:text-[9px] font-extrabold uppercase tracking-wider text-white whitespace-nowrap">
              {subTab === 'engine' ? 'ENGINE SPECIFICATIONS' : 'PERFORMANCE SPECIFICATIONS'}
            </h3>

            <div className="space-y-1.5 [@media(max-height:480px)]:space-y-0.5">
              {specRows.map((row) => (
                <div key={row.label}>
                  <div className="truncate font-display text-[9px] sm:text-[10px] [@media(max-height:480px)]:text-[8px] font-bold uppercase tracking-wide text-white tabular-nums">
                    <span className="text-white/75">{row.label}: </span>
                    <span>{row.value}</span>
                  </div>
                  <div className="mt-0.5 [@media(max-height:480px)]:mt-[1px] h-[3.5px] [@media(max-height:480px)]:h-[2px] w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#22c55e] to-[#4ade80] transition-all duration-200"
                      style={{ width: `${Math.round(row.pct * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {exhaustTipCount > 0 ? (
              <div className="mt-2 [@media(max-height:480px)]:mt-1 flex items-center gap-2 [@media(max-height:480px)]:gap-1.5 border-t border-white/15 pt-1.5 [@media(max-height:480px)]:pt-1">
                <ExhaustMufflerIcon className="h-6 w-6 [@media(max-height:480px)]:h-4 [@media(max-height:480px)]:w-4 shrink-0 text-white/85" />
                <div className="min-w-0 font-display text-[9px] [@media(max-height:480px)]:text-[7.5px] font-bold uppercase leading-tight tracking-wide">
                  <span className="block text-white/65 whitespace-nowrap">
                    {exhaustTipCount === 1
                      ? 'SINGLE EXHAUST:'
                      : exhaustTipCount === 2
                        ? 'TWIN EXHAUST:'
                        : 'QUAD EXHAUST:'}
                  </span>
                  <span className="block line-clamp-2 whitespace-normal text-white">
                    {previewEff.dynamicExhaustDesc}
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-2 [@media(max-height:480px)]:mt-1 flex items-center gap-2 [@media(max-height:480px)]:gap-1.5 border-t border-white/15 pt-1.5 [@media(max-height:480px)]:pt-1">
                <Shield className="h-5 w-5 [@media(max-height:480px)]:h-3.5 [@media(max-height:480px)]:w-3.5 shrink-0 text-[#4ade80]" />
                <div className="min-w-0 font-display text-[9px] [@media(max-height:480px)]:text-[7.5px] font-bold uppercase leading-tight tracking-wide">
                  <span className="block text-white/65 whitespace-nowrap">EXHAUST SYSTEM:</span>
                  <span className="block line-clamp-2 whitespace-normal text-white">
                    {car.physics.isElectric ? 'NONE · DUAL MOTOR EV' : 'NONE ON BODY SHAPE'}
                  </span>
                </div>
              </div>
            )}
          </aside>
        </div>

        {/* Bottom Action Row: Subtle Sound/Rev corner + Centered RESET + BUY / EQUIP */}
        <div className="relative mt-2 sm:mt-2.5 [@media(max-height:480px)]:mt-1 flex w-full max-w-[1360px] items-center justify-center">
          {/* Compact Sound Mute & Live Exhaust Rev Trigger (bottom-left corner) */}
          <div className="pointer-events-auto absolute left-0 flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={engineMuted ? 'Unmute engine audio' : 'Mute engine audio'}
              className="flex h-8 sm:h-9 [@media(max-height:480px)]:h-7 w-8 sm:w-9 [@media(max-height:480px)]:w-7 items-center justify-center rounded-[7px] border border-white/25 bg-[#121923]/92 text-white transition hover:bg-white/15 active:scale-95"
            >
              {engineMuted ? (
                <VolumeX className="h-4 w-4 [@media(max-height:480px)]:h-3.5 [@media(max-height:480px)]:w-3.5 text-white/70" />
              ) : (
                <Volume2 className="h-4 w-4 [@media(max-height:480px)]:h-3.5 [@media(max-height:480px)]:w-3.5 text-[#4ade80]" />
              )}
            </button>

            <button
              type="button"
              onPointerDown={startRev}
              onPointerUp={stopRev}
              onPointerLeave={stopRev}
              onPointerCancel={stopRev}
              className={`flex h-8 sm:h-9 [@media(max-height:480px)]:h-7 items-center gap-1 rounded-[7px] border px-2.5 [@media(max-height:480px)]:px-2 font-display text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider transition ${
                revHeld
                  ? 'border-[#4ade80] bg-[#4ade80] text-[#052411] shadow-[0_0_16px_rgba(74,222,128,0.6)]'
                  : 'border-white/25 bg-[#121923]/92 text-white hover:border-[#4ade80]/60'
              }`}
            >
              <Flame className={`h-3.5 w-3.5 ${revHeld ? 'text-[#052411]' : 'text-[#f97316]'}`} />
              <span className="whitespace-nowrap">REV</span>
            </button>
          </div>

          <div className="pointer-events-auto flex items-center justify-center gap-3 sm:gap-4">
            <button
              type="button"
              onClick={handleResetTab}
              className="flex h-9 sm:h-10 [@media(max-height:480px)]:h-7 min-w-[116px] sm:min-w-[144px] [@media(max-height:480px)]:min-w-[100px] items-center justify-center gap-1.5 rounded-[7px] border border-white/30 bg-[#1a222d]/94 px-5 [@media(max-height:480px)]:px-3.5 font-display text-xs sm:text-sm [@media(max-height:480px)]:text-[11px] font-extrabold uppercase tracking-wider text-white transition hover:bg-[#26303f] active:scale-95"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>RESET</span>
            </button>

            <button
              type="button"
              onClick={handleEquipSelected}
              className="flex h-9 sm:h-10 [@media(max-height:480px)]:h-7 min-w-[136px] sm:min-w-[168px] [@media(max-height:480px)]:min-w-[116px] items-center justify-center rounded-[7px] bg-gradient-to-b from-[#55ee8e] to-[#34d36b] px-6 [@media(max-height:480px)]:px-4 font-display text-xs sm:text-sm [@media(max-height:480px)]:text-[11px] font-extrabold uppercase tracking-wider text-[#052411] shadow-[0_0_22px_rgba(74,222,128,0.52)] transition hover:brightness-105 active:scale-95"
            >
              {isSelectedInstalled ? 'INSTALLED' : 'BUY / EQUIP'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
