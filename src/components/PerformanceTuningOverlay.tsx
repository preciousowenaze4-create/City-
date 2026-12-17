import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flame, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import type { OpenWorldEngine } from '../world/OpenWorldEngine';
import {
  ENGINE_SWAP_CATALOG,
  getEffectiveVehicleSpecs,
  OTHER_UPGRADE_CATALOG,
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

interface PerformanceTuningOverlayProps {
  car: GarageVehicleSpec;
  upgrade: VehicleUpgradeConfig;
  engineMuted: boolean;
  onToggleMute: () => void;
  onClose: () => void;
  onNotice: (msg: string) => void;
  engineRef: React.RefObject<OpenWorldEngine | null>;
}

type TuningSubTab = 'engine' | 'other';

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
      return upg.exhaustTier === 1;
    case 'exhaust_2':
      return upg.exhaustTier === 2;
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
      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#22c55e] font-display text-[10px] font-black leading-none text-white shadow-[0_0_8px_rgba(34,197,94,0.45)]">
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
  engineRef,
}) => {
  const [subTab, setSubTab] = useState<TuningSubTab>('engine');
  const [selectedEngineId, setSelectedEngineId] = useState<Exclude<EngineSwapId, 'stock'>>(
    upgrade.engineId !== 'stock' ? upgrade.engineId : 'v8_40_biturbo',
  );
  const [selectedOtherId, setSelectedOtherId] = useState<OtherTuningItemId>('sport' === upgrade.tyreCompound.toLowerCase() ? 'tyre_sport' : 'tyre_sport');
  const [revHeld, setRevHeld] = useState(false);
  const [, setArtRev] = useState(0);

  useEffect(() => {
    void preloadAllTuningPartArtwork();
    return subscribeTuningArtworkReady(() => {
      setArtRev((n) => n + 1);
    });
  }, []);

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

  const selectedEngineItem = useMemo(
    () => ENGINE_SWAP_CATALOG.find((e) => e.id === selectedEngineId) ?? ENGINE_SWAP_CATALOG[0],
    [selectedEngineId],
  );
  const selectedOtherItem = useMemo(
    () => OTHER_UPGRADE_CATALOG.find((o) => o.id === selectedOtherId) ?? OTHER_UPGRADE_CATALOG[0],
    [selectedOtherId],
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
    } else {
      updateVehicleUpgrade(car.id, selectedOtherItem.patch);
      const label = [selectedOtherItem.titleTop, selectedOtherItem.titleBottom]
        .filter(Boolean)
        .join(' ');
      onNotice(`${label} EQUIPPED (₦0)`);
    }
    engineRef.current?.triggerShowroomPopBurst();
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
    const hpPct = Math.max(0.14, Math.min(1, previewEff.horsepower / 1450));
    const nmPct = Math.max(0.14, Math.min(1, previewEff.torqueNm / 1500));
    const rpmPct = Math.max(0.35, Math.min(1, previewEff.maxRpm / 9500));
    const tyrePct =
      previewEff.tyreType === 'SEMI-SLICK'
        ? 0.96
        : previewEff.tyreType === 'SPORT'
          ? 0.86
          : previewEff.tyreType === 'OFFROAD'
            ? 0.78
            : 0.70;
    const brakePct = Math.max(0.32, Math.min(1, previewEff.brakeForce / 2600));
    const shiftPct = Math.max(0.32, Math.min(1, 1 - (previewEff.shiftTimeSec - 0.08) / 0.24));
    const aspPct =
      previewEff.upgrade.turboTier >= 3
        ? 0.98
        : previewEff.upgrade.turboTier === 2
          ? 0.86
          : previewEff.upgrade.turboTier === 1
            ? 0.74
            : 0.60;
    const classPct = previewEff.vehicleClass.includes('S+')
      ? 0.96
      : previewEff.vehicleClass === 'S'
        ? 0.82
        : previewEff.vehicleClass === 'T3'
          ? 0.65
          : 0.50;

    const hpText =
      subTab === 'engine'
        ? `${previewEff.horsepower} HP (${previewEff.upgrade.ecuStage >= 2 ? 'STAGE 3' : `${previewEff.maxRpm} RPM`})`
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
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between">
      {/* Top Row: Compact Sound/Rev Controls (left) + Centered ENGINE | OTHER Toggle */}
      <div className="relative flex w-full items-start justify-center px-3 pt-12 sm:pt-14 [@media(max-height:480px)]:pt-11">
        <div className="pointer-events-auto absolute left-3 sm:left-5 top-12 sm:top-14 [@media(max-height:480px)]:top-11 flex items-center gap-1.5">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tuning menu"
            className="flex h-9 w-9 [@media(max-height:480px)]:h-7 [@media(max-height:480px)]:w-7 items-center justify-center rounded-[7px] border border-white/25 bg-[#10151c]/88 text-white transition hover:bg-white/15 active:scale-95"
          >
            <X className="h-4 w-4 [@media(max-height:480px)]:h-3.5 [@media(max-height:480px)]:w-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={engineMuted ? 'Unmute engine audio' : 'Mute engine audio'}
            className="flex h-9 w-9 [@media(max-height:480px)]:h-7 [@media(max-height:480px)]:w-7 items-center justify-center rounded-[7px] border border-white/25 bg-[#10151c]/88 text-white transition hover:bg-white/15 active:scale-95"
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
            className={`flex h-9 [@media(max-height:480px)]:h-7 items-center gap-1.5 rounded-[7px] border px-3 [@media(max-height:480px)]:px-2 font-display text-[11px] [@media(max-height:480px)]:text-[10px] font-extrabold uppercase tracking-wider transition select-none ${
              revHeld
                ? 'border-[#4ade80] bg-[#4ade80] text-[#051b0e] shadow-[0_0_16px_rgba(74,222,128,0.55)]'
                : 'border-white/25 bg-[#10151c]/88 text-white hover:border-[#4ade80]/60'
            }`}
          >
            <Flame className={`h-3.5 w-3.5 ${revHeld ? 'text-[#051b0e]' : 'text-[#f97316]'}`} />
            <span className="whitespace-nowrap">REV</span>
          </button>
        </div>

        {/* Exact Frosted Top Segmented Switch: ENGINE | OTHER */}
        <div
          role="tablist"
          aria-label="Tuning category"
          className="pointer-events-auto inline-flex items-center rounded-[9px] border border-white/25 bg-[#10151c]/88 p-1 [@media(max-height:480px)]:p-0.5 shadow-[0_6px_24px_rgba(0,0,0,0.45)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'engine'}
            onClick={() => setSubTab('engine')}
            className={`min-w-[104px] sm:min-w-[144px] [@media(max-height:480px)]:min-w-[96px] h-8 sm:h-9 [@media(max-height:480px)]:h-7 rounded-[6px] px-4 [@media(max-height:480px)]:px-3 font-display text-xs sm:text-sm [@media(max-height:480px)]:text-[11px] font-extrabold uppercase tracking-wider transition-all whitespace-nowrap ${
              subTab === 'engine'
                ? 'bg-[#4ade80] text-[#051b0e] shadow-[0_0_18px_rgba(74,222,128,0.48)]'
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
            className={`min-w-[104px] sm:min-w-[144px] [@media(max-height:480px)]:min-w-[96px] h-8 sm:h-9 [@media(max-height:480px)]:h-7 rounded-[6px] px-4 [@media(max-height:480px)]:px-3 font-display text-xs sm:text-sm [@media(max-height:480px)]:text-[11px] font-extrabold uppercase tracking-wider transition-all whitespace-nowrap ${
              subTab === 'other'
                ? 'bg-[#4ade80] text-[#051b0e] shadow-[0_0_18px_rgba(74,222,128,0.48)]'
                : 'bg-transparent text-white hover:bg-white/10'
            }`}
          >
            OTHER
          </button>
        </div>
      </div>

      {/* Bottom Half: Horizontal Card Carousel + Right Specifications Panel + RESET / BUY / EQUIP */}
      <div className="flex w-full flex-col items-center px-2 sm:px-5 pb-2.5 sm:pb-4 [@media(max-height:480px)]:pb-1.5">
        <div className="flex w-full max-w-[1320px] items-end justify-center gap-2 sm:gap-3.5 [@media(max-height:480px)]:gap-2">
          {/* Left/Center Column: Portrait Cards + Synced Scrollbar Track */}
          <div className="min-w-0 flex-1 flex flex-col items-center">
            <div
              ref={stripRef}
              onScroll={updateScrollThumb}
              className="pointer-events-auto flex w-full items-stretch gap-2 sm:gap-2.5 [@media(max-height:480px)]:gap-1.5 overflow-x-auto no-scrollbar px-1 py-1 [@media(max-height:480px)]:py-0.5"
            >
              {subTab === 'engine'
                ? ENGINE_SWAP_CATALOG.map((item) => {
                    const selected = item.id === selectedEngineItem.id;
                    const installed = upgrade.engineId === item.id;
                    const artUrl = getTuningPartArtworkUrl(item.artKey);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedEngineId(item.id)}
                        className={`relative flex h-[142px] sm:h-[168px] [@media(max-height:480px)]:h-[96px] w-[96px] sm:w-[114px] [@media(max-height:480px)]:w-[78px] shrink-0 flex-col justify-between overflow-hidden rounded-[8px] bg-[#10151c]/86 transition-all select-none ${
                          selected
                            ? 'border-[2px] border-[#4ade80] shadow-[0_0_18px_rgba(74,222,128,0.45)]'
                            : 'border border-white/25 hover:border-white/50'
                        }`}
                      >
                        <div className="flex min-h-[34px] sm:min-h-[38px] [@media(max-height:480px)]:min-h-[24px] w-full flex-col items-center justify-center px-1.5 pt-1.5 [@media(max-height:480px)]:pt-1 text-center">
                          <span className="block font-display text-[11px] sm:text-[12px] [@media(max-height:480px)]:text-[9.5px] font-extrabold uppercase leading-tight tracking-wide text-white whitespace-nowrap">
                            {item.titleTop}
                          </span>
                          <span className="block font-display text-[9px] sm:text-[10px] [@media(max-height:480px)]:text-[8px] font-bold uppercase leading-tight tracking-wider text-white/85 whitespace-nowrap">
                            {item.titleBottom}
                          </span>
                        </div>

                        <div className="flex min-h-0 flex-1 items-center justify-center px-1.5 py-0.5 [@media(max-height:480px)]:px-1">
                          {artUrl && (
                            <img
                              src={artUrl}
                              alt={`${item.titleTop} ${item.titleBottom}`}
                              draggable={false}
                              className="max-h-full max-w-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.72)]"
                            />
                          )}
                        </div>

                        {installed ? (
                          <div className="flex h-[27px] sm:h-[31px] [@media(max-height:480px)]:h-[20px] w-full items-center justify-center border-t border-[#fde047] bg-[#facc15] font-display text-[10px] sm:text-[11px] [@media(max-height:480px)]:text-[9px] font-extrabold uppercase tracking-wider text-[#0f172a]">
                            INSTALLED
                          </div>
                        ) : (
                          <div className="flex h-[27px] sm:h-[31px] [@media(max-height:480px)]:h-[20px] w-full items-center justify-center border-t border-white/15 bg-[#0b0f14]/92">
                            <NairaZeroBadge />
                          </div>
                        )}
                      </button>
                    );
                  })
                : OTHER_UPGRADE_CATALOG.map((item) => {
                    const selected = item.id === selectedOtherItem.id;
                    const installed = isOtherItemInstalled(item, upgrade);
                    const artUrl = getTuningPartArtworkUrl(item.artKey);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedOtherId(item.id)}
                        className={`relative flex h-[142px] sm:h-[168px] [@media(max-height:480px)]:h-[96px] w-[96px] sm:w-[114px] [@media(max-height:480px)]:w-[78px] shrink-0 flex-col justify-between overflow-hidden rounded-[8px] bg-[#10151c]/86 transition-all select-none ${
                          selected
                            ? 'border-[2px] border-[#4ade80] shadow-[0_0_18px_rgba(74,222,128,0.45)]'
                            : 'border border-white/25 hover:border-white/50'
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

                        <div className="flex min-h-0 flex-1 items-center justify-center px-1.5 py-0.5 [@media(max-height:480px)]:px-1">
                          {artUrl && (
                            <img
                              src={artUrl}
                              alt={`${item.titleTop} ${item.titleBottom}`.trim()}
                              draggable={false}
                              className="max-h-full max-w-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.72)]"
                            />
                          )}
                        </div>

                        {installed ? (
                          <div className="flex h-[27px] sm:h-[31px] [@media(max-height:480px)]:h-[20px] w-full items-center justify-center border-t border-[#fde047] bg-[#facc15] font-display text-[10px] sm:text-[11px] [@media(max-height:480px)]:text-[9px] font-extrabold uppercase tracking-wider text-[#0f172a]">
                            INSTALLED
                          </div>
                        ) : (
                          <div className="flex h-[27px] sm:h-[31px] [@media(max-height:480px)]:h-[20px] w-full items-center justify-center border-t border-white/15 bg-[#0b0f14]/92">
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
                className="relative h-[7px] [@media(max-height:480px)]:h-[5px] w-full cursor-pointer rounded-full border border-white/20 bg-[#0d1117]/88"
              >
                <div
                  className="absolute top-[1px] bottom-[1px] rounded-full bg-white/80 shadow-sm transition-[left,width] duration-75"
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
            className="pointer-events-auto w-[198px] sm:w-[244px] [@media(max-height:480px)]:w-[168px] shrink-0 rounded-[8px] border border-white/25 bg-[#10151c]/88 p-2 sm:p-2.5 [@media(max-height:480px)]:p-1.5 text-white shadow-2xl"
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
                  <div className="mt-0.5 [@media(max-height:480px)]:mt-[1px] h-[3px] [@media(max-height:480px)]:h-[2px] w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full bg-[#4ade80] transition-all duration-200"
                      style={{ width: `${Math.round(row.pct * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {subTab === 'engine' && (
              <div className="mt-2 [@media(max-height:480px)]:mt-1 flex items-center gap-2 [@media(max-height:480px)]:gap-1.5 border-t border-white/15 pt-1.5 [@media(max-height:480px)]:pt-1">
                <ExhaustMufflerIcon className="h-6 w-6 [@media(max-height:480px)]:h-4 [@media(max-height:480px)]:w-4 shrink-0 text-white/85" />
                <div className="min-w-0 font-display text-[9px] [@media(max-height:480px)]:text-[7.5px] font-bold uppercase leading-tight tracking-wide">
                  <span className="block text-white/65 whitespace-nowrap">DYNAMIC EXHAUST:</span>
                  <span className="block line-clamp-2 whitespace-normal text-white">
                    {previewEff.dynamicExhaustDesc}
                  </span>
                </div>
              </div>
            )}
          </aside>
        </div>

        {/* Bottom Action Buttons: RESET + BUY / EQUIP */}
        <div className="pointer-events-auto mt-2 sm:mt-2.5 [@media(max-height:480px)]:mt-1 flex items-center justify-center gap-3 sm:gap-4">
          <button
            type="button"
            onClick={handleResetTab}
            className="flex h-9 sm:h-10 [@media(max-height:480px)]:h-7 min-w-[116px] sm:min-w-[144px] [@media(max-height:480px)]:min-w-[100px] items-center justify-center gap-1.5 rounded-[7px] border border-white/30 bg-[#1e242d]/90 px-5 [@media(max-height:480px)]:px-3.5 font-display text-xs sm:text-sm [@media(max-height:480px)]:text-[11px] font-extrabold uppercase tracking-wider text-white transition hover:bg-[#2a323e] active:scale-95"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>RESET</span>
          </button>

          <button
            type="button"
            onClick={handleEquipSelected}
            className="flex h-9 sm:h-10 [@media(max-height:480px)]:h-7 min-w-[136px] sm:min-w-[168px] [@media(max-height:480px)]:min-w-[116px] items-center justify-center rounded-[7px] bg-[#4ade80] px-6 [@media(max-height:480px)]:px-4 font-display text-xs sm:text-sm [@media(max-height:480px)]:text-[11px] font-extrabold uppercase tracking-wider text-[#051b0e] shadow-[0_0_20px_rgba(74,222,128,0.45)] transition hover:brightness-105 active:scale-95"
          >
            {isSelectedInstalled ? 'INSTALLED' : 'BUY / EQUIP'}
          </button>
        </div>
      </div>
    </div>
  );
};
