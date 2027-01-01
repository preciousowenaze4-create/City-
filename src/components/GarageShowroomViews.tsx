import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsLeft,
  ChevronsRight,
  Crown,
  Globe,
  Star,
  X,
} from 'lucide-react';
import {
  AxleDiagramDrawing,
  CarSideIcon,
  CategoryDrawing,
  ChassisTopIcon,
  type GarageCategory,
} from './GarageHudOverlay';
import { carAudioEngine } from '../world/carAudioEngine';
import type { CarUpgradePhase, OpenWorldEngine } from '../world/OpenWorldEngine';
import {
  acquireGarageVehicle,
  addCustomVehicleByUrl,
  ENGINE_SOUND_PACKS,
  getCatalogVehicles,
  getEffectiveVehicleSpecs,
  getFactorySuspensionDefaults,
  getGarageInventoryState,
  getOwnedVehicles,
  removeOwnedVehicle,
  resetVehicleUpgradeCategory,
  selectOwnedVehicle,
  subscribeGarageVehicles,
  toggleFavoriteVehicle,
  updateVehicleUpgrade,
  type GarageVehicleSpec,
  type TyreCompound,
  type VehicleBodyType,
  type VehicleOrigin,
} from '../world/garageVehicles';
import {
  getAllStoredVehicleThumbnails,
  subscribeVehicleThumbnails,
} from '../world/vehicleThumbnails';
import { ExteriorWorkshopOverlay } from './ExteriorWorkshopOverlay';
import {
  PerformanceTuningOverlay,
  type TuningTopBarAction,
} from './PerformanceTuningOverlay';

export type GarageSubView = 'garage' | 'new_cars' | 'car_upgrade';

interface GarageShowroomViewsProps {
  mode: GarageSubView;
  carUpgradePhase: CarUpgradePhase;
  exteriorWorkshopPhase: 'closed' | 'loading' | 'open';
  engineRef: React.RefObject<OpenWorldEngine | null>;
  onOpenNewCars: () => void;
  onOpenCarUpgrade: () => void;
  onOpenExteriorWorkshop: () => void;
  onBackToGarage: () => void;
  onCycleGarageView: () => void;
  onTuningActiveChange?: (active: boolean) => void;
  onOpenTopAction?: (action: TuningTopBarAction) => void;
}

type GarageInlineSheet = 'world_sale' | 'import_link' | null;
type UpgradeTabId = 'exterior' | 'tuning' | 'gearbox' | 'suspension' | 'cog';

const CLASS_OPTIONS = ['ALL', 'T1', 'T2', 'T3', 'S', 'S+'] as const;

const RECT_SLIDER_CLS =
  'h-2.5 w-full cursor-pointer appearance-none border border-white/55 bg-slate-950/70 accent-white [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-[1px] [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_1px_4px_rgba(0,0,0,0.85)] [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:w-6 [&::-moz-range-thumb]:rounded-[1px] [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white';

function NewCarOutlineIcon({ className = 'h-8 w-8 sm:h-10 sm:w-10' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={`${className} drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)]`}
      aria-hidden="true"
    >
      <path
        d="M11 22L14.5 13.5C15.2 11.8 16.8 11 18.6 11H29.4C31.2 11 32.8 11.8 33.5 13.5L37 22"
        stroke="#ffffff"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8 23.5C8 21.8 9.3 20.5 11 20.5H37C38.7 20.5 40 21.8 40 23.5V31.5H36.5V34.5C36.5 35.6 35.6 36.5 34.5 36.5H31.5C30.4 36.5 29.5 35.6 29.5 34.5V31.5H18.5V34.5C18.5 35.6 17.6 36.5 16.5 36.5H13.5C12.4 36.5 11.5 35.6 11.5 34.5V31.5H8V23.5Z"
        stroke="#ffffff"
        strokeWidth="2.3"
        strokeLinejoin="round"
        fill="rgba(15, 23, 42, 0.25)"
      />
      <circle cx="14" cy="26" r="2" fill="#ffffff" />
      <circle cx="34" cy="26" r="2" fill="#ffffff" />
      <path d="M20 26.5H28" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function CarUpgradeOutlineIcon({ className = 'h-8 w-8 sm:h-10 sm:w-10' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={`${className} drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)]`}
      aria-hidden="true"
    >
      <path
        d="M8 29.5C8 27.6 9.5 26 11.4 26H36.6C38.5 26 40 27.6 40 29.5V35H36.8V37.2C36.8 38.2 36 39 35 39H32.2C31.2 39 30.4 38.2 30.4 37.2V35H17.6V37.2C17.6 38.2 16.8 39 15.8 39H13C12 39 11.2 38.2 11.2 37.2V35H8V29.5Z"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinejoin="round"
        fill="rgba(15, 23, 42, 0.25)"
      />
      <path
        d="M13 26L16 19.5H20.5M35 26L32 19.5H27.5"
        stroke="#ffffff"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M24 23V12.5M20.5 11.5C20.5 13.7 22 15.2 24 15.2C26 15.2 27.5 13.7 27.5 11.5"
        stroke="#ffffff"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

function BrandLogoBadge({
  brand,
  className = 'h-4 w-4',
}: {
  brand: string;
  className?: string;
}) {
  const norm = (brand || '').trim().toLowerCase();
  if (norm.includes('bmw')) {
    return (
      <svg
        viewBox="0 0 32 32"
        className={`shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] ${className}`}
        aria-label="BMW logo"
      >
        <circle cx="16" cy="16" r="15" fill="#0b0d10" stroke="#e2e8f0" strokeWidth="1.6" />
        <circle cx="16" cy="16" r="9.4" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.9" />
        <path d="M16 16 L16 6.6 A9.4 9.4 0 0 0 6.6 16 Z" fill="#1c69d4" />
        <path d="M16 16 L25.4 16 A9.4 9.4 0 0 1 16 25.4 Z" fill="#1c69d4" />
        <line x1="16" y1="6.6" x2="16" y2="25.4" stroke="#e2e8f0" strokeWidth="0.7" />
        <line x1="6.6" y1="16" x2="25.4" y2="16" stroke="#e2e8f0" strokeWidth="0.7" />
        <circle cx="16" cy="16" r="14.2" fill="none" stroke="#1e293b" strokeWidth="0.5" opacity="0.7" />
      </svg>
    );
  }
  if (norm.includes('dodge')) {
    return (
      <svg
        viewBox="0 0 32 32"
        className={`shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] ${className}`}
        aria-label="Dodge logo"
      >
        <circle cx="16" cy="16" r="14.5" fill="#0f1115" stroke="#94a3b8" strokeWidth="1.3" />
        <polygon points="9,23 16,9 20,9 13,23" fill="#dc2626" />
        <polygon points="15.5,23 22.5,9 26.5,9 19.5,23" fill="#ef4444" />
      </svg>
    );
  }
  const initial = (brand || '?').trim().charAt(0).toUpperCase() || '?';
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-slate-300/80 bg-slate-900/90 font-display text-[9px] font-black leading-none text-white shadow ${className}`}
      aria-label={`${brand} logo`}
    >
      {initial}
    </span>
  );
}

export const GarageShowroomViews: React.FC<GarageShowroomViewsProps> = ({
  mode,
  carUpgradePhase,
  exteriorWorkshopPhase,
  engineRef,
  onOpenNewCars,
  onOpenCarUpgrade,
  onOpenExteriorWorkshop,
  onBackToGarage,
  onCycleGarageView,
  onTuningActiveChange,
  onOpenTopAction,
}) => {
  const [rightTab, setRightTab] = useState<'all' | 'favorite'>('all');
  const [inlineSheet, setInlineSheet] = useState<GarageInlineSheet>(null);
  const [garageNotice, setGarageNotice] = useState<string | null>(null);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkNameInput, setLinkNameInput] = useState('');
  const [linkBrandInput, setLinkBrandInput] = useState('');
  const [linkDrivetrain, setLinkDrivetrain] = useState<'RWD' | 'AWD' | 'FWD'>('RWD');
  const [, setVersion] = useState(0);
  const [vehicleThumbs, setVehicleThumbs] = useState<Record<string, string>>(() =>
    getAllStoredVehicleThumbnails(),
  );

  // New Cars filters (only filters real cars in the project/uploaded by user — never invents fake cars)
  const [scopeFilter, setScopeFilter] = useState<'NEW' | 'ALL' | 'PREMIUM'>('ALL');
  const [originFilter, setOriginFilter] = useState<VehicleOrigin | null>(null);
  const [bodyFilter, setBodyFilter] = useState<VehicleBodyType | null>(null);
  const [classIdx, setClassIdx] = useState(0);

  // Car Upgrade screen state
  const [activeUpgradeTab, setActiveUpgradeTab] = useState<UpgradeTabId | null>(null);
  const [highlightedCategory, setHighlightedCategory] = useState<GarageCategory>('TUNING');
  const [engineMuted, setEngineMuted] = useState(() => carAudioEngine.isMuted());

  const catalogCars = getCatalogVehicles();
  const inv = getGarageInventoryState();
  const ownedCars = getOwnedVehicles();

  useEffect(() => {
    return subscribeGarageVehicles(() => setVersion((v) => v + 1));
  }, []);

  useEffect(() => {
    setVehicleThumbs(getAllStoredVehicleThumbnails());
    return subscribeVehicleThumbnails(() => {
      setVehicleThumbs(getAllStoredVehicleThumbnails());
    });
  }, []);

  // Capture authentic 3D GLB thumbnails on demand for built-in showroom cars
  // (single cached render per car — avoids bulk readbacks while showing exact GLB shape & paint).
  useEffect(() => {
    const targetIds = ['dodge_challenger_srt_hellcat'];
    const pendingCar = targetIds
      .map((id) => catalogCars.find((c) => c.id === id) ?? ownedCars.find((c) => c.id === id))
      .find((car): car is GarageVehicleSpec => Boolean(car && !vehicleThumbs[car.modelUrl]));
    if (!pendingCar) return;
    let cancelled = false;
    let attempts = 0;
    let timer: number | null = null;
    const capture = () => {
      if (cancelled) return;
      const eng = engineRef.current;
      if (!eng) {
        if (attempts < 12) {
          attempts += 1;
          timer = window.setTimeout(capture, 350);
        }
        return;
      }
      void eng.ensureVehicleThumbnail(pendingCar.modelUrl);
    };
    timer = window.setTimeout(capture, 250);
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [catalogCars, ownedCars, vehicleThumbs, engineRef]);

  const selectedOwnedCar = useMemo<GarageVehicleSpec | null>(() => {
    if (ownedCars.length === 0) return null;
    return ownedCars.find((car) => car.id === inv.selectedOwnedId) ?? ownedCars[0];
  }, [ownedCars, inv.selectedOwnedId]);

  const [cogSideThumb, setCogSideThumb] = useState<{ key: string; url: string } | null>(null);
  const selectedCogAppearanceKey = useMemo(() => {
    if (!selectedOwnedCar) return '';
    const u = getEffectiveVehicleSpecs(selectedOwnedCar).upgrade;
    return [
      selectedOwnedCar.id,
      selectedOwnedCar.modelUrl,
      u.exteriorPaintHex,
      u.exteriorFinish,
      u.windowPaintHex,
      u.wheelPaintHex,
      u.wheelStyleId,
      u.caliperPaintHex,
      u.vinyls.length,
    ].join('|');
  }, [selectedOwnedCar, inv]);

  useEffect(() => {
    if (
      mode !== 'car_upgrade' ||
      carUpgradePhase !== 'ready' ||
      activeUpgradeTab !== 'cog' ||
      !selectedOwnedCar ||
      !selectedCogAppearanceKey
    ) {
      return;
    }
    let cancelled = false;
    let retryTimer: number | null = null;
    let attempts = 0;

    const capture = () => {
      if (cancelled) return;
      const engine = engineRef.current;
      if (!engine) return;
      const url = engine.captureShowroomSideProfile(selectedCogAppearanceKey);
      if (url) {
        setCogSideThumb({ key: selectedCogAppearanceKey, url });
        return;
      }
      if (attempts < 8) {
        attempts += 1;
        retryTimer = window.setTimeout(capture, 150);
      }
    };

    const rafId = window.requestAnimationFrame(capture);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [mode, carUpgradePhase, activeUpgradeTab, selectedOwnedCar, selectedCogAppearanceKey, engineRef]);

  const displayedOwnedCars = useMemo(() => {
    if (rightTab === 'favorite') {
      return ownedCars.filter((car) => inv.favoriteIds.includes(car.id));
    }
    return ownedCars;
  }, [ownedCars, inv.favoriteIds, rightTab]);

  const activeClassFilter = CLASS_OPTIONS[classIdx] ?? 'ALL';

  const filteredCatalogCars = useMemo(() => {
    return catalogCars.filter((car) => {
      const eff = getEffectiveVehicleSpecs(car);
      if (scopeFilter === 'NEW' && car.isNew === false) return false;
      if (scopeFilter === 'PREMIUM' && !car.isPremium) return false;
      if (originFilter && (car.origin ?? 'EUROPE') !== originFilter) return false;
      if (bodyFilter && (car.bodyType ?? 'SPORT') !== bodyFilter) return false;
      if (activeClassFilter !== 'ALL' && eff.vehicleClass !== activeClassFilter) return false;
      return true;
    });
  }, [catalogCars, scopeFilter, originFilter, bodyFilter, activeClassFilter]);

  // New Cars horizontal showroom state
  const carouselRef = useRef<HTMLDivElement>(null);
  const settleTimerRef = useRef<number | null>(null);
  const [swipeIndex, setSwipeIndex] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);

  const clampedSwipeIdx =
    filteredCatalogCars.length > 0
      ? Math.min(Math.max(0, swipeIndex), filteredCatalogCars.length - 1)
      : 0;
  const activeCatalogCar =
    filteredCatalogCars.length > 0 ? filteredCatalogCars[clampedSwipeIdx] : null;

  // Focus appropriate camera angle when switching top-level showroom mode
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (mode === 'car_upgrade') return;

    setActiveUpgradeTab(null);
    engine.setShowroomUpgradeTab(null);

    if (mode === 'garage') {
      engine.focusGarageView(0);
      return;
    }

    engine.focusGarageView(1);
    if (filteredCatalogCars.length === 0) {
      engine.clearShowroomCar();
    }
  }, [mode, engineRef, filteredCatalogCars.length]);

  // Sync 3D showroom car when active car changes in garage / car_upgrade
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (mode !== 'garage' && mode !== 'car_upgrade') return;

    if (selectedOwnedCar?.modelUrl) {
      void engine.previewShowroomCar(selectedOwnedCar.modelUrl, selectedOwnedCar.id);
    } else if (mode === 'garage') {
      engine.clearShowroomCar();
    }
  }, [mode, engineRef, selectedOwnedCar?.modelUrl, selectedOwnedCar?.id]);

  const isTuningOverlayVisible =
    mode === 'car_upgrade' &&
    carUpgradePhase === 'ready' &&
    exteriorWorkshopPhase === 'closed' &&
    activeUpgradeTab === 'tuning';

  useEffect(() => {
    onTuningActiveChange?.(isTuningOverlayVisible);
    return () => onTuningActiveChange?.(false);
  }, [isTuningOverlayVisible, onTuningActiveChange]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (isTuningOverlayVisible) {
      // PerformanceTuningOverlay drives 'tuning_engine' vs 'tuning_other' directly
      return;
    }
    engine.setShowroomUpgradeTab(
      mode === 'car_upgrade' && carUpgradePhase === 'ready' && exteriorWorkshopPhase === 'closed'
        ? activeUpgradeTab
        : null,
    );
  }, [mode, carUpgradePhase, exteriorWorkshopPhase, activeUpgradeTab, isTuningOverlayVisible, engineRef]);

  // Ground-snap the focused catalog car automatically once swiping stops
  useEffect(() => {
    if (mode !== 'new_cars') return;
    const engine = engineRef.current;
    if (!engine) return;

    if (!activeCatalogCar || isSwiping) {
      if (!activeCatalogCar) {
        engine.clearShowroomCar();
      }
      return;
    }

    void engine.previewShowroomCar(activeCatalogCar.modelUrl, activeCatalogCar.id);
  }, [mode, activeCatalogCar, isSwiping, engineRef]);

  // Clear temporary notice cleanly
  useEffect(() => {
    if (!garageNotice) return;
    const id = window.setTimeout(() => setGarageNotice(null), 2600);
    return () => window.clearTimeout(id);
  }, [garageNotice]);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, []);

  const handleCarouselScroll = useCallback(() => {
    const el = carouselRef.current;
    if (!el || filteredCatalogCars.length === 0) return;

    setIsSwiping(true);
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
    }

    const firstCard = el.firstElementChild as HTMLElement | null;
    const itemWidth = firstCard ? firstCard.offsetWidth + 12 : 124;
    const nextIdx = Math.round(el.scrollLeft / itemWidth);
    const bounded = Math.min(Math.max(0, nextIdx), filteredCatalogCars.length - 1);
    setSwipeIndex(bounded);

    settleTimerRef.current = window.setTimeout(() => {
      setIsSwiping(false);
    }, 150);
  }, [filteredCatalogCars.length]);

  const jumpToCatalogIndex = useCallback(
    (nextIdx: number) => {
      if (filteredCatalogCars.length === 0) return;
      const bounded = Math.min(Math.max(0, nextIdx), filteredCatalogCars.length - 1);
      setSwipeIndex(bounded);
      const target = filteredCatalogCars[bounded];
      if (target) {
        void engineRef.current?.previewShowroomCar(target.modelUrl, target.id);
      }
      const el = carouselRef.current;
      if (el) {
        const firstCard = el.firstElementChild as HTMLElement | null;
        const itemWidth = firstCard ? firstCard.offsetWidth + 12 : 124;
        el.scrollTo({ left: bounded * itemWidth, behavior: 'smooth' });
      }
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
      setIsSwiping(false);
    },
    [engineRef, filteredCatalogCars],
  );

  const handleToggleFavorite = () => {
    if (!selectedOwnedCar) {
      setGarageNotice('Get a car from New Cars first to favorite it');
      return;
    }
    toggleFavoriteVehicle(selectedOwnedCar.id);
  };

  const handleRemoveOwned = () => {
    if (!selectedOwnedCar) {
      setGarageNotice('No owned car selected in the garage');
      return;
    }
    if (!selectedOwnedCar.isCustomLink) {
      setGarageNotice(`${selectedOwnedCar.brand} ${selectedOwnedCar.name} cannot be removed`);
      return;
    }
    const removedName = selectedOwnedCar.name;
    removeOwnedVehicle(selectedOwnedCar.id);
    setGarageNotice(`${removedName} removed from Garage`);
  };

  const handleGetActiveCatalogCar = () => {
    if (!activeCatalogCar) return;
    const added = acquireGarageVehicle(activeCatalogCar.id);
    if (added) {
      void engineRef.current?.setActiveGarageVehicle(activeCatalogCar);
      setGarageNotice(`${activeCatalogCar.name} ready in your Garage`);
    }
  };

  const handleImportCarByLink = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = linkUrlInput.trim();
    if (!/^https?:\/\/|^\/models\//i.test(trimmed)) {
      setGarageNotice('Paste a valid https:// .glb car model URL');
      return;
    }
    const created = addCustomVehicleByUrl({
      modelUrl: trimmed,
      name: linkNameInput,
      brand: linkBrandInput,
      drivetrain: linkDrivetrain,
    });
    setLinkUrlInput('');
    setLinkNameInput('');
    setLinkBrandInput('');
    setInlineSheet(null);
    if (mode === 'new_cars') {
      onBackToGarage();
    }
    void engineRef.current?.previewShowroomCar(created.modelUrl, created.id);
    void engineRef.current?.setActiveGarageVehicle(created);
    const packLabel =
      created.physics.engineProfile === 'no_audio'
        ? 'No Audio Yet'
        : (ENGINE_SOUND_PACKS[created.physics.engineProfile]?.label ?? 'Authentic Engine Audio');
    setGarageNotice(`${created.name} added to Garage (${packLabel})`);
  };

  const handleToggleUpgradeAudio = () => {
    engineRef.current?.unlockAudioOnGesture();
    const nextMuted = !engineMuted;
    setEngineMuted(nextMuted);
    carAudioEngine.setMuted(nextMuted);
  };

  const cogBoxRef = useRef<HTMLDivElement>(null);
  const [draggingCog, setDraggingCog] = useState(false);

  const applyCogFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      if (!selectedOwnedCar || !cogBoxRef.current) return;
      const rect = cogBoxRef.current.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const normX = Math.max(0.1, Math.min(0.9, (clientX - rect.left) / rect.width));
      const normY = Math.max(0.14, Math.min(0.86, (clientY - rect.top) / rect.height));
      // Real car nose faces RIGHT: left drag pushes weight REAR (0.30, raises nose), right pushes FRONT (0.70)
      const cogLongitudinal = Number((0.3 + ((normX - 0.1) / 0.8) * 0.4).toFixed(2));
      // Top is higher CG (0.85), bottom is lower CG (0.15)
      const cogHeight = Number((0.85 - ((normY - 0.14) / 0.72) * 0.7).toFixed(2));
      updateVehicleUpgrade(selectedOwnedCar.id, { cogLongitudinal, cogHeight });
    },
    [selectedOwnedCar],
  );

  // Shared Import Link Modal (used across Garage, New Cars, and Car Upgrade)
  const importLinkModal = inlineSheet === 'import_link' && (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-4"
      onClick={() => setInlineSheet(null)}
    >
      <div
        className="w-full max-w-md max-h-[86vh] overflow-y-auto rounded-lg border border-white/20 bg-slate-900/95 p-5 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="font-display text-base sm:text-lg font-bold tracking-wide uppercase">
            Import Car by Link (.glb)
          </h2>
          <button
            type="button"
            onClick={() => setInlineSheet(null)}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleImportCarByLink} className="mt-4 space-y-3 text-xs sm:text-sm text-slate-200">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-300 mb-1">
              Car Model Link (.glb)
            </label>
            <input
              type="url"
              required
              value={linkUrlInput}
              onChange={(e) => setLinkUrlInput(e.target.value)}
              placeholder="https://.../my_car.glb"
              className="w-full rounded border border-white/20 bg-slate-950/90 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#38bdf8] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-300 mb-1">
                Brand
              </label>
              <input
                type="text"
                value={linkBrandInput}
                onChange={(e) => setLinkBrandInput(e.target.value)}
                placeholder="e.g. AMG, Nissan, Porsche"
                className="w-full rounded border border-white/20 bg-slate-950/90 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-[#38bdf8] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-300 mb-1">
                Model Name
              </label>
              <input
                type="text"
                value={linkNameInput}
                onChange={(e) => setLinkNameInput(e.target.value)}
                placeholder="e.g. GT-R R35, Huracan"
                className="w-full rounded border border-white/20 bg-slate-950/90 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-[#38bdf8] focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-300 mb-1">
                Drivetrain
              </label>
              <select
                value={linkDrivetrain}
                onChange={(e) => setLinkDrivetrain(e.target.value as 'RWD' | 'AWD' | 'FWD')}
                className="w-full rounded border border-white/20 bg-slate-950/90 px-2.5 py-1.5 text-xs text-white focus:border-[#38bdf8] focus:outline-none"
              >
                <option value="RWD">RWD</option>
                <option value="AWD">AWD</option>
                <option value="FWD">FWD</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-300 mb-1">
                Sound Profile
              </label>
              <div className="rounded border border-white/15 bg-slate-950/90 px-2.5 py-1.5 text-xs font-semibold text-sky-300">
                Auto-matched (S58 I6 / Honda K20A)
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-white/10 pt-3">
            <button
              type="button"
              onClick={() => setInlineSheet(null)}
              className="rounded border border-white/15 bg-white/5 px-4 py-2 font-display text-xs font-bold uppercase tracking-wide text-white hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded bg-[#135b8d] px-4 py-2 font-display text-xs font-bold uppercase tracking-wide text-white hover:bg-[#1972b0]"
            >
              Add To Garage
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  // ============================================================================
  // IMAGE 2: NEW CARS / CAR SELECTION SCREEN (No Fake Cars, No Black Dashboard Box)
  // ============================================================================
  if (mode === 'new_cars') {
    const isOwned = activeCatalogCar ? inv.ownedIds.includes(activeCatalogCar.id) : false;
    const activeSpecs = activeCatalogCar ? getEffectiveVehicleSpecs(activeCatalogCar) : null;

    return (
      <>
        {/* Left Filter Panel matching Image 2 (compact, translucent, never under the car) */}
        <aside
          aria-label="Filter showroom vehicles"
          className="pointer-events-auto fixed top-13 sm:top-16 left-2.5 sm:left-4 z-20 flex flex-col gap-1.5 w-[188px] sm:w-[228px]"
        >
          <div className="rounded-sm border border-white/60 bg-slate-950/80 p-1.5 sm:p-2 text-white shadow-sm">
            {/* Row 1: NEW | ALL | PREMIUM */}
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => {
                  setScopeFilter('NEW');
                  setSwipeIndex(0);
                }}
                className={`flex items-center justify-center gap-1 rounded-[2px] py-1 font-display text-[10px] sm:text-[11px] font-bold uppercase tracking-wider transition-colors ${
                  scopeFilter === 'NEW'
                    ? 'bg-[#135b8d] text-white'
                    : 'text-white hover:bg-white/10 [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]'
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                NEW
              </button>
              <button
                type="button"
                onClick={() => {
                  setScopeFilter('ALL');
                  setOriginFilter(null);
                  setBodyFilter(null);
                  setClassIdx(0);
                  setSwipeIndex(0);
                }}
                className={`rounded-[2px] py-1 font-display text-[10px] sm:text-[11px] font-bold uppercase tracking-wider transition-colors ${
                  scopeFilter === 'ALL' && !originFilter && !bodyFilter && activeClassFilter === 'ALL'
                    ? 'bg-[#135b8d] text-white'
                    : 'text-white hover:bg-white/10 [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]'
                }`}
              >
                ALL
              </button>
              <button
                type="button"
                onClick={() => {
                  setScopeFilter('PREMIUM');
                  setSwipeIndex(0);
                }}
                className={`flex items-center justify-center gap-1 rounded-[2px] py-1 font-display text-[10px] sm:text-[11px] font-bold uppercase tracking-wider transition-colors ${
                  scopeFilter === 'PREMIUM'
                    ? 'bg-[#135b8d] text-white'
                    : 'text-white hover:bg-white/10 [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]'
                }`}
              >
                <Crown className="h-3 w-3 fill-amber-400 text-amber-400" />
                PREMIUM
              </button>
            </div>

            {/* Row 2: EUROPE | JAPAN | USA */}
            <div className="mt-1 grid grid-cols-3 gap-1">
              {(['EUROPE', 'JAPAN', 'USA'] as const).map((origin) => {
                const active = originFilter === origin;
                return (
                  <button
                    key={origin}
                    type="button"
                    onClick={() => {
                      setOriginFilter((cur) => (cur === origin ? null : origin));
                      setSwipeIndex(0);
                    }}
                    className={`rounded-[2px] py-1 font-display text-[10px] sm:text-[11px] font-bold uppercase tracking-wider transition-colors ${
                      active
                        ? 'bg-[#135b8d] text-white'
                        : 'text-white hover:bg-white/10 [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]'
                    }`}
                  >
                    {origin}
                  </button>
                );
              })}
            </div>

            {/* Row 3: SEDAN | SPORT | OFFROAD */}
            <div className="mt-1 grid grid-cols-3 gap-1">
              {(['SEDAN', 'SPORT', 'OFFROAD'] as const).map((body) => {
                const active = bodyFilter === body;
                return (
                  <button
                    key={body}
                    type="button"
                    onClick={() => {
                      setBodyFilter((cur) => (cur === body ? null : body));
                      setSwipeIndex(0);
                    }}
                    className={`rounded-[2px] py-1 font-display text-[10px] sm:text-[11px] font-bold uppercase tracking-wider transition-colors ${
                      active
                        ? 'bg-[#135b8d] text-white'
                        : 'text-white hover:bg-white/10 [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]'
                    }`}
                  >
                    {body}
                  </button>
                );
              })}
            </div>

            {/* Row 4: CLASS < ALL > */}
            <div className="mt-1.5 flex items-center justify-between border-t border-white/25 pt-1.5 px-1">
              <span className="font-display text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]">
                CLASS
              </span>
              <div className="flex items-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  aria-label="Previous class"
                  onClick={() => {
                    setClassIdx((i) => (i - 1 + CLASS_OPTIONS.length) % CLASS_OPTIONS.length);
                    setSwipeIndex(0);
                  }}
                  className="flex h-5 w-5 items-center justify-center rounded-[2px] bg-[#135b8d] text-white hover:bg-[#1972b0]"
                >
                  <ChevronLeft className="h-3.5 w-3.5 stroke-[2.6]" />
                </button>
                <span className="min-w-[26px] text-center font-display text-[10px] sm:text-[11px] font-extrabold uppercase text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]">
                  {activeClassFilter}
                </span>
                <button
                  type="button"
                  aria-label="Next class"
                  onClick={() => {
                    setClassIdx((i) => (i + 1) % CLASS_OPTIONS.length);
                    setSwipeIndex(0);
                  }}
                  className="flex h-5 w-5 items-center justify-center rounded-[2px] bg-[#135b8d] text-white hover:bg-[#1972b0]"
                >
                  <ChevronRight className="h-3.5 w-3.5 stroke-[2.6]" />
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setInlineSheet('import_link')}
            className="self-start rounded-sm border border-white/60 bg-[#135b8d]/90 px-2.5 py-1 font-display text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-white shadow hover:bg-[#1972b0]"
          >
            + Car Link
          </button>
        </aside>

        {/* Top-Right Spec Readouts matching Image 2 (no heavy black dashboard box) */}
        <aside
          aria-label="Selected showroom vehicle specs"
          className="pointer-events-none fixed top-12 sm:top-14 right-2.5 sm:right-4 z-20 w-[132px] sm:w-[152px]"
        >
          <div className="rounded-sm border border-white/45 bg-slate-950/20 px-2 py-1.5 text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.98)]">
            <div className="flex items-center justify-between border-b border-white/25 pb-1">
              <span className="text-[10px] font-bold uppercase text-white/85">PRICE</span>
              <span className="font-display text-xs sm:text-sm font-extrabold tabular-nums text-emerald-400">
                {activeCatalogCar ? activeCatalogCar.priceCash : '—'}
              </span>
            </div>
            <div className="mt-1 space-y-0.5 font-display text-[10px] sm:text-[11px] font-bold uppercase tracking-wide tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-white/75">HP</span>
                <span>{activeSpecs ? `${activeSpecs.horsepower} HP` : '—'}</span>
              </div>
              <div className="flex items-center justify-between border-t border-white/15 pt-0.5">
                <span className="text-white/75">NM</span>
                <span>{activeSpecs ? `${activeSpecs.torqueNm} NM` : '—'}</span>
              </div>
              <div className="flex items-center justify-between border-t border-white/15 pt-0.5">
                <span className="text-white/75">GEARS</span>
                <span>{activeSpecs ? activeSpecs.gears : '—'}</span>
              </div>
              <div className="flex items-center justify-between border-t border-white/15 pt-0.5">
                <span className="text-white/75">MASS</span>
                <span>{activeCatalogCar ? activeCatalogCar.weightKg : '—'}</span>
              </div>
              <div className="flex items-center justify-between border-t border-white/15 pt-0.5">
                <span className="text-white/75">DC</span>
                <span>{activeSpecs ? activeSpecs.dragCoeff : '—'}</span>
              </div>
              <div className="flex items-center justify-between border-t border-white/15 pt-0.5">
                <span className="text-white/75">TURBO</span>
                <span className="truncate ml-1">{activeSpecs ? activeSpecs.aspiration : '—'}</span>
              </div>
              <div className="flex items-center justify-between border-t border-white/15 pt-0.5">
                <span className="text-white/75">CLASS</span>
                <span>{activeSpecs ? activeSpecs.vehicleClass : '—'}</span>
              </div>
            </div>
          </div>
        </aside>

        {/* Left & Right Big White Navigation Arrows (<< and >>) over the open garage */}
        <button
          type="button"
          onClick={() => jumpToCatalogIndex(clampedSwipeIdx - 1)}
          disabled={clampedSwipeIdx <= 0}
          aria-label="Previous car"
          className="pointer-events-auto fixed left-3 sm:left-8 bottom-20 sm:bottom-28 z-20 flex h-12 w-12 items-center justify-center text-white transition-transform hover:scale-110 active:scale-95 disabled:opacity-35 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]"
        >
          <ChevronsLeft className="h-9 w-9 sm:h-11 sm:w-11 stroke-[2.6]" />
        </button>

        <button
          type="button"
          onClick={() => jumpToCatalogIndex(clampedSwipeIdx + 1)}
          disabled={clampedSwipeIdx >= filteredCatalogCars.length - 1}
          aria-label="Next car"
          className="pointer-events-auto fixed right-3 sm:right-8 bottom-20 sm:bottom-28 z-20 flex h-12 w-12 items-center justify-center text-white transition-transform hover:scale-110 active:scale-95 disabled:opacity-35 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]"
        >
          <ChevronsRight className="h-9 w-9 sm:h-11 sm:w-11 stroke-[2.6]" />
        </button>

        {/* Bottom Open Car Strip + GET Button (NO black dashboard box, NO white card boxes) */}
        <div className="pointer-events-none fixed inset-x-0 bottom-2.5 sm:bottom-4 z-20 flex flex-col items-center px-14 sm:px-20">
          {garageNotice && (
            <div className="mb-1.5 rounded-sm border border-white/40 bg-slate-950/60 px-3 py-1 text-[11px] font-semibold text-white shadow">
              {garageNotice}
            </div>
          )}

          {activeCatalogCar && (
            <div className="mb-1 flex items-center justify-center gap-1.5 [text-shadow:0_2px_5px_rgba(0,0,0,0.98)]">
              <BrandLogoBadge brand={activeCatalogCar.brand} className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
              <p className="font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white">
                {activeCatalogCar.brand} {activeCatalogCar.name}
              </p>
            </div>
          )}

          {filteredCatalogCars.length > 0 ? (
            <div
              ref={carouselRef}
              onScroll={handleCarouselScroll}
              className="pointer-events-auto mb-1.5 flex max-w-full items-end justify-center gap-2 overflow-x-auto no-scrollbar px-2 py-1"
            >
              {filteredCatalogCars.map((car, index) => {
                const selected = index === clampedSwipeIdx;
                const thumbSrc =
                  car.id === 'dodge_challenger_srt_hellcat' || !car.thumbnailUrl
                    ? (vehicleThumbs[car.modelUrl] ?? car.thumbnailUrl)
                    : (car.thumbnailUrl ?? vehicleThumbs[car.modelUrl]);
                const carOwned = inv.ownedIds.includes(car.id);
                return (
                  <button
                    key={car.id}
                    type="button"
                    onClick={() => jumpToCatalogIndex(index)}
                    className={`group relative flex h-[48px] sm:h-[60px] w-[86px] sm:w-[108px] shrink-0 flex-col overflow-hidden rounded-[3px] bg-[#0d131d] transition-all ${
                      selected
                        ? 'border-2 border-[#f5d90a] scale-105 shadow-[0_4px_14px_rgba(245,217,10,0.35)]'
                        : 'border border-white/30 opacity-85 hover:border-white/75 hover:opacity-100'
                    }`}
                  >
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt={`${car.brand} ${car.name}`}
                        decoding="sync"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover object-center"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <NewCarOutlineIcon className="h-7 w-7 text-white" />
                      </div>
                    )}
                    <span className="pointer-events-none absolute left-1 top-1 flex items-center">
                      <BrandLogoBadge brand={car.brand} className="h-3.5 w-3.5" />
                    </span>
                    {carOwned && (
                      <span className="absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#135b8d] text-white shadow">
                        <Check className="h-2.5 w-2.5 stroke-[3.2]" />
                      </span>
                    )}
                    <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/88 via-black/45 to-transparent px-1 pb-0.5 pt-2 text-left font-display text-[8px] font-bold uppercase tracking-wider text-white truncate">
                      {car.name.replace(/\s*\([^)]*\)\s*$/, '')}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="pointer-events-auto mb-2 flex items-center gap-3 rounded-sm border border-white/40 bg-slate-950/35 px-3.5 py-2 text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]">
              <span className="font-display text-xs font-bold uppercase tracking-wide">
                No cars match this filter
              </span>
              <button
                type="button"
                onClick={() => {
                  setScopeFilter('ALL');
                  setOriginFilter(null);
                  setBodyFilter(null);
                  setClassIdx(0);
                }}
                className="rounded-sm bg-[#135b8d] px-2.5 py-1 font-display text-[11px] font-extrabold uppercase tracking-wider text-white hover:bg-[#1972b0]"
              >
                Show All
              </button>
            </div>
          )}

          {/* Compact Bottom-Center GET Button */}
          {activeCatalogCar && (
            <button
              type="button"
              onClick={handleGetActiveCatalogCar}
              disabled={isSwiping}
              className="pointer-events-auto min-w-[96px] sm:min-w-[114px] rounded-[3px] border border-[#135b8d] border-b-[3px] border-b-[#f5d90a] bg-white px-5 py-1 sm:py-1.5 font-display text-xs sm:text-[13px] font-extrabold uppercase tracking-[0.12em] text-slate-950 shadow-[0_4px_12px_rgba(0,0,0,0.45)] transition-transform hover:brightness-95 active:scale-95"
            >
              {isOwned ? (
                <span className="inline-flex items-center justify-center gap-1 text-[#135b8d]">
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                  In Garage
                </span>
              ) : (
                'Get'
              )}
            </button>
          )}
        </div>

        {importLinkModal}
      </>
    );
  }

  // ============================================================================
  // IMAGE 3: CAR UPGRADE SCREEN (Drive-In -> Door Close -> Fade-In Crisp White UI)
  // ============================================================================
  if (mode === 'car_upgrade') {
    const eff = selectedOwnedCar ? getEffectiveVehicleSpecs(selectedOwnedCar) : null;
    const upg = eff?.upgrade ?? null;
    const upgradeUiReady = carUpgradePhase === 'ready';

    if (exteriorWorkshopPhase === 'open' && selectedOwnedCar && upg) {
      return (
        <>
          <ExteriorWorkshopOverlay
            car={selectedOwnedCar}
            upgrade={upg}
            engineRef={engineRef}
          />
          {importLinkModal}
        </>
      );
    }

    return (
      <>
        {/* Only fade in Car Upgrade UI AFTER car parks inside middle bay and middle door closes/locks */}
        <div
          className={`fixed inset-0 z-20 pointer-events-none select-none overflow-hidden transition-opacity ${
            upgradeUiReady
              ? 'opacity-100 duration-500'
              : 'opacity-0 duration-150'
          }`}
        >
          {/* 1. LEFT CONTROLS — Fixed middle-left, zero overlap */}
          {activeUpgradeTab !== 'tuning' && activeUpgradeTab !== 'cog' && (
            <div
              className={`${
                upgradeUiReady ? 'pointer-events-auto' : 'pointer-events-none'
              } absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 flex items-center gap-2 sm:gap-2.5`}
            >
              <div className="flex flex-col items-center gap-0.5">
                <ChevronUp
                  className="h-4 w-4 sm:h-5 sm:w-5 text-white stroke-[2.6] drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]"
                  aria-hidden="true"
                />
                <div className="flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-full border-[1.8px] border-white/90 bg-black/35 font-display text-sm sm:text-lg font-extrabold text-white shadow-[0_3px_10px_rgba(0,0,0,0.65)]">
                  {(upg?.engineStage ?? 0) + 1}
                </div>
              </div>

              {(() => {
                const carHasNoAudio =
                  selectedOwnedCar?.physics.engineProfile === 'no_audio' ||
                  Boolean(selectedOwnedCar?.physics.audioClips.silent);
                return (
                  <button
                    type="button"
                    onClick={handleToggleUpgradeAudio}
                    aria-label={
                      carHasNoAudio
                        ? 'No engine audio uploaded yet'
                        : engineMuted
                          ? 'Unmute engine audio'
                          : 'Mute engine audio'
                    }
                    className="relative mt-4 flex items-center justify-center p-1 text-white transition-transform hover:scale-105 active:scale-95 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]"
                  >
                    {!engineMuted && !carHasNoAudio ? (
                      <>
                        <svg viewBox="0 0 24 24" className="h-6 w-6 sm:h-7 sm:w-7" fill="currentColor" aria-hidden="true">
                          <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z" />
                        </svg>
                        <Check
                          className="pointer-events-none absolute -right-0.5 bottom-0 h-3.5 w-3.5 sm:h-4 sm:w-4 text-[#4ade80] stroke-[3.4] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
                          aria-hidden="true"
                        />
                      </>
                    ) : (
                      <svg viewBox="0 0 24 24" className="h-6 w-6 sm:h-7 sm:w-7 text-white/65" fill="currentColor" aria-hidden="true">
                        <path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z" />
                      </svg>
                    )}
                  </button>
                );
              })()}
            </div>
          )}

          {/* 2. RIGHT SPECS PANEL — Sleek compact CPM slate card, right-aligned gold labels + white values */}
          {activeUpgradeTab !== 'tuning' && (
            <aside
              aria-label="Vehicle specifications"
              className={`${
                upgradeUiReady ? 'pointer-events-auto' : 'pointer-events-none'
              } absolute top-10 sm:top-12 [@media(max-height:460px)]:top-9 right-2 sm:right-4 w-[156px] sm:w-[196px] [@media(max-height:460px)]:w-[148px] max-h-[calc(100vh-118px)] overflow-y-auto no-scrollbar rounded-[6px] bg-[#141c26]/90 border border-white/25 px-2.5 py-1.5 sm:px-3 sm:py-2 text-white shadow-[0_12px_30px_rgba(0,0,0,0.68)]`}
            >
              <h2 className="font-display text-[10px] sm:text-[12px] [@media(max-height:460px)]:text-[9px] font-extrabold tracking-[0.06em] uppercase text-white border-b border-white/20 pb-1 mb-1.5 text-center leading-none">
                VEHICLE SPECIFICATIONS
              </h2>

              {eff ? (
                <>
                  {(() => {
                    const torqueRange =
                      selectedOwnedCar?.id === 'bmw_x6_m_competition_2020'
                        ? '1800-5600'
                        : selectedOwnedCar?.id === 'bmw_m2_competition_2018'
                          ? '2350-5230'
                          : selectedOwnedCar?.id === 'bmw_m2_cs_2026'
                            ? '2650-5500'
                            : selectedOwnedCar?.physics.peakTorqueRpm
                              ? `${selectedOwnedCar.physics.peakTorqueRpm}`
                              : `${Math.round(eff.maxRpm * 0.65)}`;
                    const hpRpm =
                      selectedOwnedCar?.physics.peakPowerRpm && !upg?.engineId
                        ? selectedOwnedCar.physics.peakPowerRpm
                        : eff.maxRpm;
                    const shortAspiration =
                      eff.aspiration.length > 14
                        ? eff.aspiration.replace(/\s+\d\.\dL.*$/i, '').trim()
                        : eff.aspiration;
                    return (
                      <dl className="space-y-[2px] [@media(min-height:560px)]:space-y-[3px] font-display text-[9px] sm:text-[10.5px] [@media(max-height:460px)]:text-[8px] font-bold uppercase tracking-[0.03em] leading-[1.2] tabular-nums">
                        <div className="flex justify-end items-baseline gap-1">
                          <dt className="text-[#facc15]">HP:</dt>
                          <dd className="text-white">
                            {eff.horsepower}HP ({hpRpm})
                          </dd>
                        </div>
                        <div className="flex justify-end items-baseline gap-1">
                          <dt className="text-[#facc15]">TORQUE:</dt>
                          <dd className="text-white">
                            {eff.torqueNm}NM ({torqueRange})
                          </dd>
                        </div>
                        <div className="flex justify-end items-baseline gap-1">
                          <dt className="text-[#facc15]">MAX RPM:</dt>
                          <dd className="text-white">{eff.maxRpm}</dd>
                        </div>
                        <div className="flex justify-end items-baseline gap-1">
                          <dt className="text-[#facc15]">TYRE:</dt>
                          <dd className="text-white">{eff.tyreType}</dd>
                        </div>
                        <div className="flex justify-end items-baseline gap-1">
                          <dt className="text-[#facc15]">GEARS:</dt>
                          <dd className="text-white">{eff.gears}</dd>
                        </div>
                        <div className="flex justify-end items-baseline gap-1">
                          <dt className="text-[#facc15]">DC:</dt>
                          <dd className="text-white">{eff.dragCoeff}</dd>
                        </div>
                        <div className="flex justify-end items-baseline gap-1">
                          <dt className="text-[#facc15]">DRIVING WHEEL:</dt>
                          <dd className="text-white">{eff.drivetrain}</dd>
                        </div>
                        <div className="flex justify-end items-baseline gap-1">
                          <dt className="text-[#facc15]">BRAKE:</dt>
                          <dd className="text-white">{eff.brakeForce}</dd>
                        </div>
                        <div className="flex justify-end items-baseline gap-1">
                          <dt className="text-[#facc15]">SHIFT TIME:</dt>
                          <dd className="text-white">{eff.shiftTimeSec.toFixed(2)}S</dd>
                        </div>
                        <div className="flex justify-end items-baseline gap-1">
                          <dt className="text-[#facc15]">ASPIRATION:</dt>
                          <dd className="text-white whitespace-nowrap">{shortAspiration}</dd>
                        </div>
                        <div className="flex justify-end items-baseline gap-1">
                          <dt className="text-[#facc15]">CLASS:</dt>
                          <dd className="text-white">{eff.vehicleClass}</dd>
                        </div>
                        <div className="flex justify-end items-baseline gap-1">
                          <dt className="text-[#facc15]">MILEAGE:</dt>
                          <dd className="text-white">{eff.mileageKm.toFixed(1)} KM</dd>
                        </div>
                      </dl>
                    );
                  })()}

                  <div className="mt-1.5 pt-1.5 border-t border-white/15 space-y-1 font-display text-[8.5px] sm:text-[10px] [@media(max-height:460px)]:text-[7.5px] font-bold leading-none tabular-nums">
                    <div className="flex items-center gap-1 text-white">
                      <ChassisTopIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-white/95" />
                      <span className="ml-auto">{eff.frontGrip}%</span>
                      <AxleDiagramDrawing variant="top" className="h-3 w-7 sm:h-3.5 sm:w-8 shrink-0" />
                      <span>{eff.frontGrip}%</span>
                    </div>
                    <div className="flex items-center gap-1 text-[#4ade80]">
                      <CarSideIcon className="h-3 w-4 sm:h-3.5 sm:w-5 shrink-0 text-[#4ade80]" />
                      <span className="ml-auto">{eff.rearGrip}%</span>
                      <AxleDiagramDrawing variant="bottom" className="h-3 w-7 sm:h-3.5 sm:w-8 shrink-0" />
                      <span>{eff.rearGrip}%</span>
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-center font-display text-[10px] font-bold uppercase text-white/80">
                  No vehicle selected
                </p>
              )}
            </aside>
          )}

          {/* Interactive Upgrade Panels */}
          {upgradeUiReady && activeUpgradeTab && selectedOwnedCar && upg && (
            <>
              {/* TUNING: Exact ENGINE | OTHER cards + Specifications + RESET / BUY / EQUIP */}
              {activeUpgradeTab === 'tuning' && (
                <PerformanceTuningOverlay
                  car={selectedOwnedCar}
                  upgrade={upg}
                  engineMuted={engineMuted}
                  onToggleMute={handleToggleUpgradeAudio}
                  onClose={() => setActiveUpgradeTab(null)}
                  onNotice={setGarageNotice}
                  onOpenTopAction={onOpenTopAction}
                  engineRef={engineRef}
                />
              )}

              {/* GEARBOX (IMG_6300): GEAR RATIO panel */}
              {activeUpgradeTab === 'gearbox' && (
                <div className="pointer-events-auto fixed inset-x-0 top-10 sm:top-12 bottom-20 sm:bottom-24 z-30 flex flex-col items-center justify-center px-3">
                  <div className="flex max-h-full w-full max-w-[460px] flex-col rounded-sm border border-white/20 bg-slate-950/85 px-4 py-3 text-white shadow-2xl">
                    <div className="flex items-center justify-between pb-2">
                      <span className="w-5" />
                      <h3 className="font-display text-base sm:text-lg font-extrabold uppercase tracking-wider text-white">
                        GEAR RATIO:
                      </h3>
                      <button
                        type="button"
                        onClick={() => setActiveUpgradeTab(null)}
                        aria-label="Close gear ratio"
                        className="text-white/75 hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="flex-1 space-y-2 overflow-y-auto pr-2">
                      {/* FINAL DRIVE */}
                      <div className="grid grid-cols-[54px_1fr_44px_42px] items-center gap-2">
                        <span className="font-display text-xs sm:text-sm font-extrabold uppercase tracking-wide">
                          FINAL
                        </span>
                        <input
                          type="range"
                          min={2.2}
                          max={4.5}
                          step={0.01}
                          value={upg.finalDrive}
                          onChange={(e) =>
                            updateVehicleUpgrade(selectedOwnedCar.id, {
                              finalDrive: Number(e.target.value),
                            })
                          }
                          className={RECT_SLIDER_CLS}
                        />
                        <span className="text-right font-display text-xs sm:text-sm font-extrabold tabular-nums">
                          {upg.finalDrive.toFixed(2)}
                        </span>
                        <div className="flex items-center justify-end gap-0.5">
                          <button
                            type="button"
                            aria-label="Decrease final drive"
                            onClick={() =>
                              updateVehicleUpgrade(selectedOwnedCar.id, {
                                finalDrive: Number(Math.max(2.2, upg.finalDrive - 0.05).toFixed(2)),
                              })
                            }
                            className="flex h-6 w-5 items-center justify-center text-white hover:text-[#38bdf8]"
                          >
                            <ChevronLeft className="h-4 w-4 stroke-[3]" />
                          </button>
                          <button
                            type="button"
                            aria-label="Increase final drive"
                            onClick={() =>
                              updateVehicleUpgrade(selectedOwnedCar.id, {
                                finalDrive: Number(Math.min(4.5, upg.finalDrive + 0.05).toFixed(2)),
                              })
                            }
                            className="flex h-6 w-5 items-center justify-center text-white hover:text-[#38bdf8]"
                          >
                            <ChevronRight className="h-4 w-4 stroke-[3]" />
                          </button>
                        </div>
                      </div>

                      {/* #1 .. #8 GEARS */}
                      {upg.gearRatios.map((ratio, idx) => {
                        const activeGearSlot = idx < upg.gearCount;
                        const updateRatio = (nextVal: number) => {
                          const clamped = Number(Math.max(0.4, Math.min(6.5, nextVal)).toFixed(2));
                          const nextRatios = upg.gearRatios.map((r, i) => (i === idx ? clamped : r));
                          updateVehicleUpgrade(selectedOwnedCar.id, { gearRatios: nextRatios });
                        };
                        return (
                          <div
                            key={idx}
                            className={`grid grid-cols-[54px_1fr_44px_42px] items-center gap-2 ${
                              activeGearSlot ? 'opacity-100' : 'opacity-40'
                            }`}
                          >
                            <span className="font-display text-xs sm:text-sm font-extrabold uppercase tracking-wide">
                              #{idx + 1}
                            </span>
                            <input
                              type="range"
                              min={0.4}
                              max={6.5}
                              step={0.01}
                              value={ratio}
                              onChange={(e) => updateRatio(Number(e.target.value))}
                              className={RECT_SLIDER_CLS}
                            />
                            <span className="text-right font-display text-xs sm:text-sm font-extrabold tabular-nums">
                              {ratio.toFixed(2)}
                            </span>
                            <div className="flex items-center justify-end gap-0.5">
                              <button
                                type="button"
                                aria-label={`Decrease gear ${idx + 1}`}
                                onClick={() => updateRatio(ratio - 0.05)}
                                className="flex h-6 w-5 items-center justify-center text-white hover:text-[#38bdf8]"
                              >
                                <ChevronLeft className="h-4 w-4 stroke-[3]" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Increase gear ${idx + 1}`}
                                onClick={() => updateRatio(ratio + 0.05)}
                                className="flex h-6 w-5 items-center justify-center text-white hover:text-[#38bdf8]"
                              >
                                <ChevronRight className="h-4 w-4 stroke-[3]" />
                              </button>
                            </div>
                          </div>
                        );
                      })}

                      {/* Gear Count & Shift Time */}
                      <div className="mt-2 grid grid-cols-2 gap-3 border-t border-white/15 pt-2">
                        <div>
                          <span className="block font-display text-[10px] font-bold uppercase text-white/75 mb-1">
                            FORWARD GEARS ({upg.gearCount})
                          </span>
                          <div className="grid grid-cols-4 gap-1">
                            {[5, 6, 7, 8].map((g) => (
                              <button
                                key={g}
                                type="button"
                                onClick={() => updateVehicleUpgrade(selectedOwnedCar.id, { gearCount: g })}
                                className={`rounded-sm border py-0.5 font-display text-[10px] font-extrabold ${
                                  upg.gearCount === g
                                    ? 'border-[#38bdf8] bg-[#135b8d] text-white'
                                    : 'border-white/30 bg-white/10 text-white'
                                }`}
                              >
                                {g}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between font-display text-[10px] font-bold uppercase text-white/75 mb-1">
                            <span>SHIFT TIME</span>
                            <span className="text-white tabular-nums">{upg.shiftTimeSec.toFixed(2)}S</span>
                          </div>
                          <input
                            type="range"
                            min={0.08}
                            max={0.35}
                            step={0.01}
                            value={upg.shiftTimeSec}
                            onChange={(e) =>
                              updateVehicleUpgrade(selectedOwnedCar.id, {
                                shiftTimeSec: Number(e.target.value),
                              })
                            }
                            className={RECT_SLIDER_CLS}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveUpgradeTab(null);
                        setGarageNotice('Gearbox tuning saved');
                      }}
                      className="min-w-[116px] rounded-sm border-2 border-[#135b8d] bg-white px-6 py-1.5 font-display text-sm font-extrabold uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-95"
                    >
                      DONE
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetVehicleUpgradeCategory(selectedOwnedCar, 'gearbox');
                        setGarageNotice(`Gearbox reset (${selectedOwnedCar.physics.gears} SPD)`);
                      }}
                      className="min-w-[116px] rounded-sm border-2 border-[#135b8d] bg-white px-6 py-1.5 font-display text-sm font-extrabold uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-95"
                    >
                      RESET
                    </button>
                  </div>
                </div>
              )}

              {/* SUSPENSION (IMG_6299): TRAVEL, STIFFNESS, INCLINE, OFFSET, STEERING MAX ANGLE, STRUTS */}
              {activeUpgradeTab === 'suspension' && (
                <div className="pointer-events-auto fixed inset-x-0 top-12 sm:top-16 bottom-20 sm:bottom-24 z-30 flex flex-col items-center justify-center px-3">
                  <div className="w-full max-w-[660px] max-h-full overflow-y-auto rounded-sm border border-white/20 bg-slate-950/85 px-4 py-3 text-white shadow-2xl">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                      {/* TRAVEL: FRONT / REAR */}
                      <div>
                        <p className="text-center font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider mb-1">
                          TRAVEL:
                        </p>
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-[54px_1fr_42px] items-center gap-2">
                            <span className="font-display text-xs font-extrabold uppercase">FRONT:</span>
                            <input
                              type="range"
                              min={0.08}
                              max={0.38}
                              step={0.01}
                              value={upg.suspensionTravelFront}
                              onChange={(e) =>
                                updateVehicleUpgrade(selectedOwnedCar.id, {
                                  suspensionTravelFront: Number(e.target.value),
                                })
                              }
                              className={RECT_SLIDER_CLS}
                            />
                            <span className="text-right font-display text-xs sm:text-sm font-extrabold tabular-nums">
                              {upg.suspensionTravelFront.toFixed(2)}
                            </span>
                          </div>
                          <div className="grid grid-cols-[54px_1fr_42px] items-center gap-2">
                            <span className="font-display text-xs font-extrabold uppercase">REAR:</span>
                            <input
                              type="range"
                              min={0.08}
                              max={0.38}
                              step={0.01}
                              value={upg.suspensionTravelRear}
                              onChange={(e) =>
                                updateVehicleUpgrade(selectedOwnedCar.id, {
                                  suspensionTravelRear: Number(e.target.value),
                                })
                              }
                              className={RECT_SLIDER_CLS}
                            />
                            <span className="text-right font-display text-xs sm:text-sm font-extrabold tabular-nums">
                              {upg.suspensionTravelRear.toFixed(2)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* STIFFNESS: FRONT / REAR */}
                      <div>
                        <p className="text-center font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider mb-1">
                          STIFFNESS:
                        </p>
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-[1fr_52px_36px] items-center gap-1.5">
                            <input
                              type="range"
                              min={15000}
                              max={80000}
                              step={1000}
                              value={upg.suspensionStiffnessFront}
                              onChange={(e) =>
                                updateVehicleUpgrade(selectedOwnedCar.id, {
                                  suspensionStiffnessFront: Number(e.target.value),
                                })
                              }
                              className={RECT_SLIDER_CLS}
                            />
                            <span className="text-right font-display text-xs sm:text-sm font-extrabold tabular-nums">
                              {upg.suspensionStiffnessFront}
                            </span>
                            <div className="flex items-center justify-end gap-0.5">
                              <button
                                type="button"
                                aria-label="Decrease front stiffness"
                                onClick={() =>
                                  updateVehicleUpgrade(selectedOwnedCar.id, {
                                    suspensionStiffnessFront: Math.max(
                                      15000,
                                      upg.suspensionStiffnessFront - 1000,
                                    ),
                                  })
                                }
                                className="flex h-5 w-4 items-center justify-center hover:text-[#38bdf8]"
                              >
                                <ChevronLeft className="h-4 w-4 stroke-[3]" />
                              </button>
                              <button
                                type="button"
                                aria-label="Increase front stiffness"
                                onClick={() =>
                                  updateVehicleUpgrade(selectedOwnedCar.id, {
                                    suspensionStiffnessFront: Math.min(
                                      80000,
                                      upg.suspensionStiffnessFront + 1000,
                                    ),
                                  })
                                }
                                className="flex h-5 w-4 items-center justify-center hover:text-[#38bdf8]"
                              >
                                <ChevronRight className="h-4 w-4 stroke-[3]" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-[1fr_52px_36px] items-center gap-1.5">
                            <input
                              type="range"
                              min={15000}
                              max={80000}
                              step={1000}
                              value={upg.suspensionStiffnessRear}
                              onChange={(e) =>
                                updateVehicleUpgrade(selectedOwnedCar.id, {
                                  suspensionStiffnessRear: Number(e.target.value),
                                })
                              }
                              className={RECT_SLIDER_CLS}
                            />
                            <span className="text-right font-display text-xs sm:text-sm font-extrabold tabular-nums">
                              {upg.suspensionStiffnessRear}
                            </span>
                            <div className="flex items-center justify-end gap-0.5">
                              <button
                                type="button"
                                aria-label="Decrease rear stiffness"
                                onClick={() =>
                                  updateVehicleUpgrade(selectedOwnedCar.id, {
                                    suspensionStiffnessRear: Math.max(
                                      15000,
                                      upg.suspensionStiffnessRear - 1000,
                                    ),
                                  })
                                }
                                className="flex h-5 w-4 items-center justify-center hover:text-[#38bdf8]"
                              >
                                <ChevronLeft className="h-4 w-4 stroke-[3]" />
                              </button>
                              <button
                                type="button"
                                aria-label="Increase rear stiffness"
                                onClick={() =>
                                  updateVehicleUpgrade(selectedOwnedCar.id, {
                                    suspensionStiffnessRear: Math.min(
                                      80000,
                                      upg.suspensionStiffnessRear + 1000,
                                    ),
                                  })
                                }
                                className="flex h-5 w-4 items-center justify-center hover:text-[#38bdf8]"
                              >
                                <ChevronRight className="h-4 w-4 stroke-[3]" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* INCLINE (CAMBER): FRONT / REAR */}
                      <div className="pt-1">
                        <p className="text-center font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider mb-1">
                          INCLINE:
                        </p>
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-[54px_1fr_42px] items-center gap-2">
                            <span className="font-display text-xs font-extrabold uppercase">FRONT:</span>
                            <input
                              type="range"
                              min={-12}
                              max={4}
                              step={0.25}
                              value={upg.camberFront}
                              onChange={(e) =>
                                updateVehicleUpgrade(selectedOwnedCar.id, {
                                  camberFront: Number(e.target.value),
                                })
                              }
                              className={RECT_SLIDER_CLS}
                            />
                            <span className="text-right font-display text-xs sm:text-sm font-extrabold tabular-nums">
                              {upg.camberFront.toFixed(2)}
                            </span>
                          </div>
                          <div className="grid grid-cols-[54px_1fr_42px] items-center gap-2">
                            <span className="font-display text-xs font-extrabold uppercase">REAR:</span>
                            <input
                              type="range"
                              min={-12}
                              max={4}
                              step={0.25}
                              value={upg.camberRear}
                              onChange={(e) =>
                                updateVehicleUpgrade(selectedOwnedCar.id, {
                                  camberRear: Number(e.target.value),
                                })
                              }
                              className={RECT_SLIDER_CLS}
                            />
                            <span className="text-right font-display text-xs sm:text-sm font-extrabold tabular-nums">
                              {upg.camberRear.toFixed(2)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* OFFSET: FRONT / REAR */}
                      <div className="pt-1">
                        <p className="text-center font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider mb-1">
                          OFFSET:
                        </p>
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-[1fr_42px] items-center gap-2">
                            <input
                              type="range"
                              min={-0.08}
                              max={0.14}
                              step={0.005}
                              value={upg.offsetFront}
                              onChange={(e) =>
                                updateVehicleUpgrade(selectedOwnedCar.id, {
                                  offsetFront: Number(e.target.value),
                                })
                              }
                              className={RECT_SLIDER_CLS}
                            />
                            <span className="text-right font-display text-xs sm:text-sm font-extrabold tabular-nums">
                              {upg.offsetFront.toFixed(2)}
                            </span>
                          </div>
                          <div className="grid grid-cols-[1fr_42px] items-center gap-2">
                            <input
                              type="range"
                              min={-0.08}
                              max={0.14}
                              step={0.005}
                              value={upg.offsetRear}
                              onChange={(e) =>
                                updateVehicleUpgrade(selectedOwnedCar.id, {
                                  offsetRear: Number(e.target.value),
                                })
                              }
                              className={RECT_SLIDER_CLS}
                            />
                            <span className="text-right font-display text-xs sm:text-sm font-extrabold tabular-nums">
                              {upg.offsetRear.toFixed(2)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* STEERING MAX ANGLE & REAL FACTORY SUSPENSION SPEC */}
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-2">
                      <div className="flex flex-1 min-w-[230px] items-center gap-2.5">
                        <span className="font-display text-[11px] sm:text-xs font-extrabold uppercase leading-tight">
                          STEERING<br />MAX ANGLE:
                        </span>
                        <input
                          type="range"
                          min={24}
                          max={55}
                          step={1}
                          value={upg.steeringMaxAngle}
                          onChange={(e) =>
                            updateVehicleUpgrade(selectedOwnedCar.id, {
                              steeringMaxAngle: Number(e.target.value),
                            })
                          }
                          className={`flex-1 ${RECT_SLIDER_CLS}`}
                        />
                        <span className="w-7 text-right font-display text-sm font-extrabold tabular-nums">
                          {upg.steeringMaxAngle}
                        </span>
                      </div>

                      <div className="rounded-sm border border-[#38bdf8]/40 bg-[#0d3b5c]/60 px-3 py-1 font-display text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-sky-100">
                        {getFactorySuspensionDefaults(selectedOwnedCar).specLabel}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveUpgradeTab(null);
                        setGarageNotice('Suspension setup saved');
                      }}
                      className="min-w-[116px] rounded-sm border-2 border-[#135b8d] bg-white px-6 py-1.5 font-display text-sm font-extrabold uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-95"
                    >
                      SAVE
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetVehicleUpgradeCategory(selectedOwnedCar, 'suspension');
                        setGarageNotice(`Suspension reset to factory ${selectedOwnedCar.name}`);
                      }}
                      className="min-w-[116px] rounded-sm border-2 border-[#135b8d] bg-white px-6 py-1.5 font-display text-sm font-extrabold uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-95"
                    >
                      RESET
                    </button>
                  </div>
                </div>
              )}

              {/* COG: Compact dark-slate panel on left with real selected car side profile + working draw bars */}
              {activeUpgradeTab === 'cog' && (() => {
                const frontPct = Math.round(upg.cogLongitudinal * 100);
                const rearPct = 100 - frontPct;
                const heightPct = Math.round(upg.cogHeight * 100);
                const heightBoost =
                  0.78 + Math.max(0, Math.min(1, (upg.cogHeight - 0.15) / 0.7)) * 0.75;
                // Negative CSS rotate raises RIGHT side (front nose) when weight shifts rearward (< 0.52)
                const noseTiltDeg = Math.max(
                  -6.5,
                  Math.min(4.5, (0.52 - upg.cogLongitudinal) * -16 * heightBoost),
                );
                const carLiftPx = Math.max(-5, Math.min(3, (0.42 - upg.cogHeight) * 7));
                const activeSideUrl =
                  cogSideThumb?.key === selectedCogAppearanceKey ? cogSideThumb.url : null;
                const dotLeftPct = (0.1 + ((upg.cogLongitudinal - 0.3) / 0.4) * 0.8) * 100;
                const dotTopPct = (0.86 - ((upg.cogHeight - 0.15) / 0.7) * 0.72) * 100;
                const stockFrontPct = Math.round(
                  (selectedOwnedCar.physics.weightDistributionFront ?? 0.52) * 100,
                );
                return (
                  <>
                    <div className="pointer-events-auto fixed left-2.5 sm:left-4 bottom-[70px] sm:bottom-[84px] z-30 w-[208px] sm:w-[244px] rounded-[6px] border border-white/25 bg-[#141c26]/92 p-2 sm:p-2.5 text-white shadow-[0_12px_30px_rgba(0,0,0,0.72)]">
                      <div className="flex items-center justify-between border-b border-white/15 pb-1">
                        <div className="min-w-0 leading-none">
                          <p className="font-display text-[10px] sm:text-[11px] font-extrabold uppercase tracking-[0.07em] text-white">
                            CENTER OF GRAVITY
                          </p>
                          <div className="mt-0.5 flex items-center gap-1 min-w-0">
                            <BrandLogoBadge brand={selectedOwnedCar.brand} className="h-3 w-3" />
                            <p className="truncate font-display text-[8px] font-bold uppercase tracking-[0.08em] text-[#38bdf8]">
                              {selectedOwnedCar.brand} {selectedOwnedCar.name}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveUpgradeTab(null)}
                          aria-label="Close center of gravity"
                          className="ml-1 flex h-5 w-5 shrink-0 items-center justify-center rounded text-white/70 hover:bg-white/10 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Real Selected Car Side-Profile Drag Pad */}
                      <div
                        ref={cogBoxRef}
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setDraggingCog(true);
                          applyCogFromPointer(e.clientX, e.clientY);
                        }}
                        onPointerMove={(e) => {
                          if (!draggingCog) return;
                          applyCogFromPointer(e.clientX, e.clientY);
                        }}
                        onPointerUp={(e) => {
                          if (draggingCog) {
                            setDraggingCog(false);
                            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                              e.currentTarget.releasePointerCapture(e.pointerId);
                            }
                          }
                        }}
                        onPointerCancel={() => setDraggingCog(false)}
                        className="relative mt-1.5 h-[72px] sm:h-[84px] w-full cursor-grab overflow-hidden rounded-[4px] border border-white/15 bg-[#0b1017]/90 touch-none select-none active:cursor-grabbing"
                      >
                        {/* Subtle balance crosshair */}
                        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/10" />
                        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/10" />
                        <div className="pointer-events-none absolute inset-x-2 bottom-1.5 h-px bg-white/20" />
                        <span className="pointer-events-none absolute left-1.5 top-1 font-display text-[7px] font-bold uppercase tracking-wider text-white/40">
                          REAR
                        </span>
                        <span className="pointer-events-none absolute right-1.5 top-1 font-display text-[7px] font-bold uppercase tracking-wider text-white/40">
                          FRONT
                        </span>

                        {activeSideUrl ? (
                          <img
                            src={activeSideUrl}
                            alt={`${selectedOwnedCar.brand} ${selectedOwnedCar.name} side profile`}
                            draggable={false}
                            style={{
                              transform: `translateY(${carLiftPx}px) rotate(${noseTiltDeg.toFixed(2)}deg)`,
                            }}
                            className="pointer-events-none h-full w-full object-contain px-2 py-1 transition-transform duration-75 drop-shadow-[0_4px_8px_rgba(0,0,0,0.65)]"
                          />
                        ) : (
                          <div className="pointer-events-none flex h-full w-full items-center justify-center text-white/35">
                            <CarSideIcon className="h-7 w-14 opacity-50" />
                          </div>
                        )}

                        {/* Draggable glowing CG dot */}
                        <div
                          style={{
                            left: `${Math.max(9, Math.min(91, dotLeftPct))}%`,
                            top: `${Math.max(13, Math.min(87, dotTopPct))}%`,
                          }}
                          className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex h-4.5 w-4.5 items-center justify-center rounded-full border-2 border-[#38bdf8] bg-[#0ea5e9]/35 shadow-[0_0_10px_rgba(56,189,248,0.9)] ${
                            draggingCog ? 'scale-115' : ''
                          }`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-white" />
                        </div>
                      </div>

                      {/* Working Horizontal & Vertical Draw Bars */}
                      <div className="mt-2 space-y-1.5">
                        <div>
                          <div className="mb-0.5 flex items-center justify-between font-display text-[8.5px] font-bold uppercase tracking-wide text-white/80 tabular-nums">
                            <span>REAR {rearPct}%</span>
                            <span className="text-[#38bdf8]">WEIGHT</span>
                            <span>FRONT {frontPct}%</span>
                          </div>
                          <input
                            type="range"
                            min={30}
                            max={70}
                            step={1}
                            value={frontPct}
                            aria-label="Weight balance rear to front"
                            onChange={(e) => {
                              const nextFront = Number(e.target.value) / 100;
                              updateVehicleUpgrade(selectedOwnedCar.id, {
                                cogLongitudinal: Number(nextFront.toFixed(2)),
                              });
                            }}
                            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-[#38bdf8]"
                          />
                        </div>

                        <div>
                          <div className="mb-0.5 flex items-center justify-between font-display text-[8.5px] font-bold uppercase tracking-wide text-white/80 tabular-nums">
                            <span>LOW</span>
                            <span className="text-[#fbbf24]">
                              CGH {eff?.cgHeightM.toFixed(2)}M
                            </span>
                            <span>HIGH</span>
                          </div>
                          <input
                            type="range"
                            min={15}
                            max={85}
                            step={1}
                            value={heightPct}
                            aria-label="Center of gravity height low to high"
                            onChange={(e) => {
                              const nextHeight = Number(e.target.value) / 100;
                              updateVehicleUpgrade(selectedOwnedCar.id, {
                                cogHeight: Number(nextHeight.toFixed(2)),
                              });
                            }}
                            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-[#fbbf24]"
                          />
                        </div>
                      </div>

                      <div className="mt-2 grid grid-cols-3 gap-1">
                        {(['TOURING', 'SPORT', 'SEMI-SLICK'] as TyreCompound[]).map((compound) => (
                          <button
                            key={compound}
                            type="button"
                            onClick={() =>
                              updateVehicleUpgrade(selectedOwnedCar.id, { tyreCompound: compound })
                            }
                            className={`rounded-[3px] border py-0.5 font-display text-[8.5px] font-extrabold uppercase tracking-wide transition-colors ${
                              upg.tyreCompound === compound
                                ? 'border-[#38bdf8] bg-[#135b8d] text-white'
                                : 'border-white/20 bg-white/5 text-white/80 hover:bg-white/10'
                            }`}
                          >
                            {compound}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Compact bottom-center RESET button clear of both side panels */}
                    <div className="pointer-events-none fixed inset-x-0 bottom-[70px] sm:bottom-[84px] z-30 flex justify-center">
                      <button
                        type="button"
                        onClick={() => {
                          resetVehicleUpgradeCategory(selectedOwnedCar, 'cog');
                          setGarageNotice(
                            `Center of gravity reset (${stockFrontPct}% / ${100 - stockFrontPct}%)`,
                          );
                        }}
                        className="pointer-events-auto min-w-[104px] rounded-[4px] border-2 border-[#135b8d] bg-white px-5 py-1 font-display text-[11px] sm:text-xs font-extrabold uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-95 active:scale-95"
                      >
                        RESET
                      </button>
                    </div>
                  </>
                );
              })()}
            </>
          )}

          {/* 3. BOTTOM FLOATING CATEGORY ROW — Seamless floor scrim, photorealistic studio icons, NO BOX */}
          {activeUpgradeTab !== 'tuning' ? (
            <>
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 sm:h-24 [@media(max-height:460px)]:h-16 bg-gradient-to-t from-black/62 via-black/20 to-transparent" />

              {garageNotice && (
                <div className="pointer-events-none absolute bottom-[72px] sm:bottom-[86px] left-1/2 -translate-x-1/2 rounded-sm border border-white/35 bg-[#0b1119]/85 px-3 py-1 font-display text-[10.5px] font-bold tracking-wide text-white shadow-lg whitespace-nowrap">
                  {garageNotice}
                </div>
              )}

              <nav
                aria-label="Car upgrade categories"
                className={`${
                  upgradeUiReady ? 'pointer-events-auto' : 'pointer-events-none'
                } absolute bottom-1.5 sm:bottom-2.5 left-0 right-0 max-w-4xl mx-auto px-3 flex items-end justify-around`}
              >
                {(
                  [
                    { id: 'exterior', category: 'EXTERIOR' },
                    { id: 'tuning', category: 'TUNING' },
                    { id: 'gearbox', category: 'GEARBOX' },
                    { id: 'suspension', category: 'SUSPENSION' },
                    { id: 'cog', category: 'COG' },
                  ] as const
                ).map(({ id, category }) => {
                  const isActive = activeUpgradeTab
                    ? activeUpgradeTab === id
                    : highlightedCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => {
                        setHighlightedCategory(category);
                        if (id === 'exterior') {
                          setActiveUpgradeTab(null);
                          onOpenExteriorWorkshop();
                          return;
                        }
                        setActiveUpgradeTab((cur) => (cur === id ? null : id));
                      }}
                      className="group relative flex flex-col items-center gap-0.5 sm:gap-1 px-2.5 sm:px-4 py-0.5 bg-transparent border-0 outline-none cursor-pointer transition-transform active:scale-95"
                    >
                      {isActive && (
                        <>
                          <span className="pointer-events-none absolute -inset-x-2 -bottom-1.5 h-14 sm:h-16 bg-[radial-gradient(ellipse_at_bottom,rgba(74,222,128,0.34),rgba(74,222,128,0.08)_55%,transparent_78%)]" />
                          <span className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 w-16 sm:w-20 h-[2px] bg-gradient-to-r from-transparent via-[#4ade80] to-transparent" />
                        </>
                      )}

                      <span className="relative z-10 text-white">
                        <CategoryDrawing category={category} active={isActive} />
                      </span>

                      <span
                        className={`relative z-10 font-display text-[9px] sm:text-[11px] [@media(max-height:460px)]:text-[8.5px] font-extrabold tracking-[0.08em] uppercase whitespace-nowrap [text-shadow:0_2px_6px_rgba(0,0,0,0.98)] ${
                          isActive ? 'text-white' : 'text-white/90 group-hover:text-white'
                        }`}
                      >
                        {category}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </>
          ) : (
            garageNotice && (
              <div className="pointer-events-none fixed inset-x-0 top-24 sm:top-28 z-40 flex justify-center">
                <div className="rounded-sm border border-[#4ade80]/60 bg-[#0b0f14]/90 px-3.5 py-1 font-display text-[11px] font-bold uppercase tracking-wider text-white shadow-lg">
                  {garageNotice}
                </div>
              </div>
            )
          )}
        </div>

        {importLinkModal}
      </>
    );
  }

  // ============================================================================
  // IMAGE 1: GARAGE MODE (Owned Cars List with Transparent Cards — NO white background!)
  // ============================================================================
  const isSelectedFavorite = selectedOwnedCar
    ? inv.favoriteIds.includes(selectedOwnedCar.id)
    : false;

  return (
    <>
      {/* Left Vertical Action Stack: NEW CARS, WORLD SALE, CAR UPGRADE */}
      <nav
        aria-label="Garage showroom actions"
        className="pointer-events-none fixed inset-y-0 left-0 z-20 flex flex-col justify-center pt-10"
      >
        <div className="flex flex-col items-start gap-3 sm:gap-5 pl-3 sm:pl-7">
          <button
            type="button"
            onClick={() => {
              setInlineSheet(null);
              onOpenNewCars();
            }}
            className="pointer-events-auto flex w-20 sm:w-24 flex-col items-center gap-0.5 transition-transform hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
          >
            <NewCarOutlineIcon />
            <span className="font-display text-[11px] sm:text-xs font-extrabold tracking-wider text-white uppercase whitespace-nowrap [text-shadow:0_2px_4px_rgba(0,0,0,0.95)]">
              NEW CARS
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setInlineSheet((cur) => (cur === 'world_sale' ? null : 'world_sale'))
            }
            className="pointer-events-auto flex w-20 sm:w-24 flex-col items-center gap-0.5 transition-transform hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
          >
            <Globe className="h-8 w-8 sm:h-10 sm:w-10 text-white stroke-[1.9] drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)]" />
            <span className="font-display text-[11px] sm:text-xs font-extrabold tracking-wider text-white uppercase whitespace-nowrap [text-shadow:0_2px_4px_rgba(0,0,0,0.95)]">
              WORLD SALE
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setInlineSheet(null);
              onOpenCarUpgrade();
            }}
            className="pointer-events-auto flex w-20 sm:w-24 flex-col items-center gap-0.5 transition-transform hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
          >
            <CarUpgradeOutlineIcon />
            <span className="font-display text-[11px] sm:text-xs font-extrabold tracking-wider text-white uppercase whitespace-nowrap [text-shadow:0_2px_4px_rgba(0,0,0,0.95)]">
              CAR UPGRADE
            </span>
          </button>
        </div>
      </nav>

      {/* Sleek Narrow Right Owned Cars Strip (instant studio car renders with reflections) */}
      <aside
        aria-label="Owned garage vehicles"
        className="pointer-events-auto fixed top-11 sm:top-13 right-2 sm:right-3.5 bottom-10 sm:bottom-12 z-20 flex w-[118px] sm:w-[142px] flex-col"
      >
        <div className="grid grid-cols-2 overflow-hidden rounded-[2px] border border-white/55 bg-[#0b1019]/75 shadow-sm">
          <button
            type="button"
            onClick={() => setRightTab('all')}
            className={`py-1 font-display text-[9.5px] sm:text-[10.5px] font-extrabold uppercase tracking-[0.09em] transition-colors whitespace-nowrap ${
              rightTab === 'all'
                ? 'bg-[#135b8d] text-white'
                : 'text-white/90 hover:bg-white/10'
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setRightTab('favorite')}
            className={`border-l border-white/45 py-1 font-display text-[9.5px] sm:text-[10.5px] font-extrabold uppercase tracking-[0.09em] transition-colors whitespace-nowrap ${
              rightTab === 'favorite'
                ? 'bg-[#135b8d] text-white'
                : 'text-white/90 hover:bg-white/10'
            }`}
          >
            Fav
          </button>
        </div>

        <div className="mt-1.5 flex-1 overflow-y-auto no-scrollbar space-y-1.5 pr-0.5">
          {displayedOwnedCars.length > 0 ? (
            displayedOwnedCars.map((car) => {
              const isSelected = selectedOwnedCar?.id === car.id;
              const isFav = inv.favoriteIds.includes(car.id);
              const thumbSrc =
                car.id === 'dodge_challenger_srt_hellcat' || !car.thumbnailUrl
                  ? (vehicleThumbs[car.modelUrl] ?? car.thumbnailUrl)
                  : (car.thumbnailUrl ?? vehicleThumbs[car.modelUrl]);
              const eff = getEffectiveVehicleSpecs(car);
              const shortName = car.name.replace(/\s*\([^)]*\)\s*$/, '');
              return (
                <button
                  key={car.id}
                  type="button"
                  onClick={() => {
                    if (selectedOwnedCar?.id === car.id) return;
                    selectOwnedVehicle(car.id);
                    void engineRef.current?.setActiveGarageVehicle(car);
                  }}
                  className={`group relative flex w-full flex-col overflow-hidden rounded-[3px] bg-[#0d131d] text-left transition-all ${
                    isSelected
                      ? 'border-2 border-[#f5d90a] shadow-[0_0_12px_rgba(245,217,10,0.35)]'
                      : 'border border-white/30 hover:border-white/75'
                  }`}
                >
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#0d131d]">
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt={`${car.brand} ${car.name}`}
                        decoding="sync"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover object-center transition-transform duration-150 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <NewCarOutlineIcon className="h-7 w-7 text-white opacity-80" />
                      </div>
                    )}

                    <span className="pointer-events-none absolute left-1 top-1 flex items-center">
                      <BrandLogoBadge brand={car.brand} className="h-3.5 w-3.5" />
                    </span>

                    {/* Top badges: Favorite star + active check */}
                    <div className="pointer-events-none absolute right-1 top-1 flex items-center gap-0.5">
                      {isFav && (
                        <Star className="h-3 w-3 fill-amber-400 text-amber-400 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]" />
                      )}
                      {isSelected && (
                        <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#f5d90a] text-[#0c0e12] shadow">
                          <Check className="h-2.5 w-2.5 stroke-[3.2]" />
                        </span>
                      )}
                    </div>

                    {/* Sleek bottom reflection scrim with compact model name + HP */}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-baseline justify-between gap-1 bg-gradient-to-t from-black/92 via-black/55 to-transparent px-1.5 pb-1 pt-3">
                      <span className="truncate font-display text-[8.5px] sm:text-[9.5px] font-extrabold uppercase tracking-wider text-white">
                        {shortName}
                      </span>
                      <span className="shrink-0 font-display text-[8px] font-bold tabular-nums text-[#f5d90a]">
                        {eff.horsepower}HP
                      </span>
                    </div>
                  </div>
                </button>
              );
            })
          ) : (
            <div className="rounded-[3px] border border-white/30 bg-[#0b1019]/75 p-2 text-center text-white">
              <p className="font-display text-[10px] font-extrabold uppercase tracking-wide text-white">
                {rightTab === 'favorite' ? 'No Favorites' : 'Garage Empty'}
              </p>
              <p className="mt-0.5 text-[9px] leading-snug text-white/75">
                {rightTab === 'favorite'
                  ? 'Tap the star below to pin a car.'
                  : 'Open New Cars to claim rides.'}
              </p>
            </div>
          )}
        </div>
      </aside>

      {/* Bottom Center Controls (Compact): Favorite (Star), Remove (X), Camera Angle */}
      <div className="pointer-events-none fixed inset-x-0 bottom-2 sm:bottom-3 z-20 flex flex-col items-center gap-1">
        {garageNotice && (
          <div className="rounded-[2px] border border-white/25 bg-slate-950/90 px-2.5 py-0.5 text-[10.5px] font-semibold text-white shadow">
            {garageNotice}
          </div>
        )}

        <div className="pointer-events-auto flex items-center gap-4 sm:gap-5">
          <button
            type="button"
            onClick={handleToggleFavorite}
            aria-label="Favorite selected car"
            className="flex h-8 w-8 items-center justify-center rounded-full text-white transition-transform hover:scale-110 active:scale-95"
          >
            <Star
              className={`h-5 w-5 sm:h-6 sm:w-6 drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)] ${
                isSelectedFavorite
                  ? 'fill-amber-400 text-amber-400'
                  : 'fill-white text-white'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={handleRemoveOwned}
            aria-label={
              selectedOwnedCar?.isCustomLink
                ? 'Remove imported car'
                : 'Built-in garage cars cannot be removed'
            }
            className={`flex h-8 w-8 items-center justify-center rounded-full text-white transition-transform hover:scale-110 active:scale-95 ${
              selectedOwnedCar?.isCustomLink ? 'opacity-100' : 'opacity-45'
            }`}
          >
            <X className="h-5 w-5 sm:h-6 sm:w-6 stroke-[2.8] drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)]" />
          </button>

          <button
            type="button"
            onClick={onCycleGarageView}
            aria-label="Cycle garage camera angle"
            className="flex h-8 w-8 items-center justify-center rounded-full text-white transition-transform hover:scale-110 active:scale-95"
          >
            <Camera className="h-5 w-5 sm:h-6 sm:w-6 stroke-[2.1] drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)]" />
          </button>
        </div>
      </div>

      {/* World Sale Drawer */}
      {inlineSheet === 'world_sale' && (
        <div
          className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => setInlineSheet(null)}
        >
          <div
            className="w-full max-w-md max-h-[86vh] overflow-y-auto rounded-lg border border-white/15 bg-slate-900/95 p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-display text-base sm:text-lg font-bold tracking-wide uppercase">
                World Sale Marketplace
              </h2>
              <button
                type="button"
                onClick={() => setInlineSheet(null)}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm text-slate-200">
              <p className="text-xs sm:text-sm text-slate-300">
                Browse showroom models or import any custom .glb car link into your garage.
              </p>
              <div className="flex justify-end gap-2 border-t border-white/10 pt-3">
                <button
                  type="button"
                  onClick={() => setInlineSheet('import_link')}
                  className="rounded border border-white/20 bg-white/10 px-4 py-2 font-display text-xs font-bold uppercase tracking-wide text-white hover:bg-white/20"
                >
                  + Import Link
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInlineSheet(null);
                    onOpenNewCars();
                  }}
                  className="rounded bg-[#135b8d] px-4 py-2 font-display text-xs font-bold uppercase tracking-wide text-white hover:bg-[#1972b0]"
                >
                  Open New Cars
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {importLinkModal}
    </>
  );
};
