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
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { carAudioEngine } from '../world/carAudioEngine';
import type { OpenWorldEngine } from '../world/OpenWorldEngine';
import {
  acquireGarageVehicle,
  addCustomVehicleByUrl,
  ENGINE_SOUND_PACKS,
  getCatalogVehicles,
  getEffectiveVehicleSpecs,
  getGarageInventoryState,
  getOwnedVehicles,
  removeOwnedVehicle,
  resolveEngineProfileForVehicle,
  selectOwnedVehicle,
  setVehicleEngineProfile,
  subscribeGarageVehicles,
  toggleFavoriteVehicle,
  updateVehicleUpgrade,
  type GarageVehicleSpec,
  type TyreCompound,
  type VehicleBodyType,
  type VehicleOrigin,
} from '../world/garageVehicles';
import type { EngineSoundProfile } from '../world/vehicleCapabilities';
import {
  getAllStoredVehicleThumbnails,
  subscribeVehicleThumbnails,
} from '../world/vehicleThumbnails';

export type GarageSubView = 'garage' | 'new_cars' | 'car_upgrade';

interface GarageShowroomViewsProps {
  mode: GarageSubView;
  engineRef: React.RefObject<OpenWorldEngine | null>;
  onOpenNewCars: () => void;
  onOpenCarUpgrade: () => void;
  onBackToGarage: () => void;
  onCycleGarageView: () => void;
}

type GarageInlineSheet = 'world_sale' | 'import_link' | null;
type UpgradeTabId = 'exterior' | 'tuning' | 'gearbox' | 'suspension' | 'cog';

const CLASS_OPTIONS = ['ALL', 'T1', 'T2', 'T3', 'S', 'S+'] as const;
const EXTERIOR_FINISHES = ['Original', 'Frozen Portimao', 'Carbon Black', 'Signal Yellow', 'Alpine White'] as const;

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

function ExteriorSprayIcon({ className = 'h-8 w-8 sm:h-10 sm:w-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={`${className} drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]`} aria-hidden="true">
      <rect x="14" y="18" width="14" height="22" rx="2" stroke="#ffffff" strokeWidth="2.2" />
      <path d="M17 18V13.5H25V18" stroke="#ffffff" strokeWidth="2.1" />
      <rect x="19" y="10" width="4" height="3.5" fill="#ffffff" />
      <path d="M17 24H25V34H17V24Z" stroke="#ffffff" strokeWidth="1.6" />
      <path d="M27 11.5C30 9.5 34 9.5 37 12C39 13.8 39 17.5 36.5 19" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="2 3" />
      <circle cx="31" cy="14" r="1.2" fill="#ffffff" />
      <circle cx="35" cy="16" r="1.2" fill="#ffffff" />
    </svg>
  );
}

function EngineTuningIcon({ className = 'h-8 w-8 sm:h-10 sm:w-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={`${className} drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]`} aria-hidden="true">
      <path
        d="M12 18H16L19 14H29L31 18H36V23L39 25V33H34V37H16L13 33H9V22L12 18Z"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M20 10H28M24 10V14" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="21" cy="26" r="3.2" stroke="#ffffff" strokeWidth="1.8" />
      <circle cx="29.5" cy="28.5" r="2.6" stroke="#ffffff" strokeWidth="1.8" />
    </svg>
  );
}

function GearboxDualIcon({ className = 'h-8 w-8 sm:h-10 sm:w-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={`${className} drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]`} aria-hidden="true">
      <circle cx="19" cy="28" r="7.5" stroke="#ffffff" strokeWidth="2.2" />
      <circle cx="19" cy="28" r="2.6" stroke="#ffffff" strokeWidth="1.8" />
      <path d="M19 18V20.5M19 35.5V38M9 28H11.5M26.5 28H29M12 21L13.8 22.8M24.2 33.2L26 35M12 35L13.8 33.2M24.2 22.8L26 21" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
      <circle cx="32" cy="18" r="5.5" stroke="#ffffff" strokeWidth="2.1" />
      <circle cx="32" cy="18" r="1.9" stroke="#ffffff" strokeWidth="1.6" />
      <path d="M32 10.5V12.5M32 23.5V25.5M24.5 18H26.5M37.5 18H39.5" stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

function SuspensionCoilIcon({ className = 'h-8 w-8 sm:h-10 sm:w-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={`${className} drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]`} aria-hidden="true">
      <rect x="20" y="7" width="8" height="4" rx="1" stroke="#ffffff" strokeWidth="2" />
      <path d="M24 11V37" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="M17 15L31 18L17 21.5L31 24.5L17 28L31 31L18 34.5"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="20" y="37" width="8" height="4" rx="1" stroke="#ffffff" strokeWidth="2" />
    </svg>
  );
}

function CogBalanceIcon({ className = 'h-8 w-8 sm:h-10 sm:w-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={`${className} drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]`} aria-hidden="true">
      <path
        d="M8 23L11.5 14H28.5L32 23H34V32H30.5V35H26.5V32H13.5V35H9.5V32H6V23H8Z"
        stroke="#ffffff"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <circle cx="11.5" cy="27" r="1.8" fill="#ffffff" />
      <circle cx="28.5" cy="27" r="1.8" fill="#ffffff" />
      <path d="M16 26.5H24" stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M40 13V35M40 13L36.8 16.5M40 13L43.2 16.5M40 35L36.8 31.5M40 35L43.2 31.5" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function WheelGripDiagram({
  frontGrip,
  rearGrip,
}: {
  frontGrip: number;
  rearGrip: number;
}) {
  return (
    <div className="mt-2 flex flex-col items-end gap-1 select-none">
      {/* Front Axle */}
      <div className="flex items-center gap-1.5">
        <span className="font-display text-[11px] sm:text-xs font-extrabold tabular-nums text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.98)]">
          {frontGrip}%
        </span>
        <svg viewBox="0 0 44 20" fill="none" className="h-5 w-11 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]" aria-hidden="true">
          <rect x="3" y="2" width="7" height="16" rx="1.5" stroke="#ffffff" strokeWidth="2" />
          <rect x="34" y="2" width="7" height="16" rx="1.5" stroke="#ffffff" strokeWidth="2" />
          <path d="M10 10H34M22 10V19" stroke="#ffffff" strokeWidth="2" />
          <circle cx="22" cy="10" r="2.6" fill="#ffffff" />
        </svg>
        <span className="font-display text-[11px] sm:text-xs font-extrabold tabular-nums text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.98)]">
          {frontGrip}%
        </span>
      </div>
      {/* Rear Axle */}
      <div className="flex items-center gap-1.5">
        <span className="font-display text-[11px] sm:text-xs font-extrabold tabular-nums text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.98)]">
          {rearGrip}%
        </span>
        <svg viewBox="0 0 44 22" fill="none" className="h-5 w-11 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]" aria-hidden="true">
          <rect x="3" y="3" width="7" height="16" rx="1.5" stroke="#ffffff" strokeWidth="2" />
          <rect x="34" y="3" width="7" height="16" rx="1.5" stroke="#ffffff" strokeWidth="2" />
          <path d="M10 11H34M22 2V11" stroke="#ffffff" strokeWidth="2" />
          <circle cx="22" cy="11" r="2.6" fill="#ffffff" />
        </svg>
        <span className="font-display text-[11px] sm:text-xs font-extrabold tabular-nums text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.98)]">
          {rearGrip}%
        </span>
      </div>
    </div>
  );
}

export const GarageShowroomViews: React.FC<GarageShowroomViewsProps> = ({
  mode,
  engineRef,
  onOpenNewCars,
  onOpenCarUpgrade,
  onBackToGarage,
  onCycleGarageView,
}) => {
  const [rightTab, setRightTab] = useState<'all' | 'favorite'>('all');
  const [inlineSheet, setInlineSheet] = useState<GarageInlineSheet>(null);
  const [garageNotice, setGarageNotice] = useState<string | null>(null);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkNameInput, setLinkNameInput] = useState('');
  const [linkBrandInput, setLinkBrandInput] = useState('');
  const [linkDrivetrain, setLinkDrivetrain] = useState<'RWD' | 'AWD' | 'FWD'>('RWD');
  const [linkEngineProfile, setLinkEngineProfile] = useState<EngineSoundProfile | 'auto'>('auto');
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

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const urls = new Set<string>();
    for (const c of catalogCars) urls.add(c.modelUrl);
    for (const c of ownedCars) urls.add(c.modelUrl);
    urls.forEach((url) => {
      if (url && !vehicleThumbs[url]) {
        void engine.ensureVehicleThumbnail(url);
      }
    });
  }, [engineRef, catalogCars, ownedCars, vehicleThumbs]);

  const selectedOwnedCar = useMemo<GarageVehicleSpec | null>(() => {
    if (ownedCars.length === 0) return null;
    return ownedCars.find((car) => car.id === inv.selectedOwnedId) ?? ownedCars[0];
  }, [ownedCars, inv.selectedOwnedId]);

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

  // Focus appropriate camera angle and sync 3D showroom car when view changes
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    if (mode === 'garage' || mode === 'car_upgrade') {
      engine.focusGarageView(0);
      if (selectedOwnedCar?.modelUrl) {
        void engine.previewShowroomCar(selectedOwnedCar.modelUrl);
      } else {
        engine.clearShowroomCar();
      }
      return;
    }

    // New Cars mode: open showroom view in garage courtyard
    engine.focusGarageView(1);
    if (filteredCatalogCars.length === 0) {
      engine.clearShowroomCar();
    }
  }, [mode, engineRef, filteredCatalogCars.length, selectedOwnedCar?.modelUrl]);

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

    void engine.previewShowroomCar(activeCatalogCar.modelUrl);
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
      setIsSwiping(true);
      setSwipeIndex(bounded);
      const el = carouselRef.current;
      if (el) {
        const firstCard = el.firstElementChild as HTMLElement | null;
        const itemWidth = firstCard ? firstCard.offsetWidth + 12 : 124;
        el.scrollTo({ left: bounded * itemWidth, behavior: 'smooth' });
      }
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
      settleTimerRef.current = window.setTimeout(() => {
        setIsSwiping(false);
      }, 220);
    },
    [filteredCatalogCars.length],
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
    removeOwnedVehicle(selectedOwnedCar.id);
    engineRef.current?.clearShowroomCar();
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
    const chosenProfile =
      linkEngineProfile === 'auto'
        ? resolveEngineProfileForVehicle({
            name: linkNameInput,
            brand: linkBrandInput,
            modelUrl: trimmed,
          })
        : linkEngineProfile;
    const created = addCustomVehicleByUrl({
      modelUrl: trimmed,
      name: linkNameInput,
      brand: linkBrandInput,
      drivetrain: linkDrivetrain,
      engineProfile: chosenProfile,
    });
    setLinkUrlInput('');
    setLinkNameInput('');
    setLinkBrandInput('');
    setLinkEngineProfile('auto');
    setInlineSheet(null);
    if (mode === 'new_cars') {
      onBackToGarage();
    }
    void engineRef.current?.previewShowroomCar(created.modelUrl);
    void engineRef.current?.setActiveGarageVehicle(created);
    setGarageNotice(
      `${created.name} added with ${ENGINE_SOUND_PACKS[created.physics.engineProfile].label}`,
    );
  };

  const handleChangeSelectedSound = (profile: EngineSoundProfile) => {
    if (!selectedOwnedCar) return;
    const updated = setVehicleEngineProfile(selectedOwnedCar.id, profile);
    if (updated) {
      void engineRef.current?.setActiveGarageVehicle(updated);
      setGarageNotice(`Exhaust matched: ${ENGINE_SOUND_PACKS[profile].label}`);
    }
  };

  const handleToggleUpgradeAudio = () => {
    engineRef.current?.unlockAudioOnGesture();
    const nextMuted = !engineMuted;
    setEngineMuted(nextMuted);
    carAudioEngine.setMuted(nextMuted);
  };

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
                Exhaust Sound Match
              </label>
              <select
                value={linkEngineProfile}
                onChange={(e) => setLinkEngineProfile(e.target.value as EngineSoundProfile | 'auto')}
                className="w-full rounded border border-white/20 bg-slate-950/90 px-2.5 py-1.5 text-xs text-white focus:border-[#38bdf8] focus:outline-none"
              >
                <option value="auto">Auto-Match Car</option>
                {Object.values(ENGINE_SOUND_PACKS).map((pack) => (
                  <option key={pack.id} value={pack.id}>
                    {pack.label}
                  </option>
                ))}
              </select>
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
          <div className="rounded-sm border border-white/60 bg-slate-950/25 backdrop-blur-[1px] p-1.5 sm:p-2 text-white shadow-sm">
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
            <div className="mb-1 text-center [text-shadow:0_2px_5px_rgba(0,0,0,0.98)]">
              <p className="font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white">
                {activeCatalogCar.brand} {activeCatalogCar.name}
              </p>
            </div>
          )}

          {filteredCatalogCars.length > 0 ? (
            <div
              ref={carouselRef}
              onScroll={handleCarouselScroll}
              className="pointer-events-auto mb-2 flex max-w-full items-end justify-center gap-3 overflow-x-auto no-scrollbar px-2 py-1"
            >
              {filteredCatalogCars.map((car, index) => {
                const selected = index === clampedSwipeIdx;
                const thumbSrc = vehicleThumbs[car.modelUrl] ?? car.thumbnailUrl;
                return (
                  <button
                    key={car.id}
                    type="button"
                    onClick={() => jumpToCatalogIndex(index)}
                    className={`group relative flex h-[54px] sm:h-[68px] w-[108px] sm:w-[134px] shrink-0 flex-col items-center justify-center bg-transparent transition-transform ${
                      selected ? 'scale-110' : 'opacity-85 hover:opacity-100'
                    }`}
                  >
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt={`${car.brand} ${car.name}`}
                        referrerPolicy="no-referrer"
                        className={`h-full w-full object-contain ${
                          selected
                            ? 'drop-shadow-[0_6px_12px_rgba(56,189,248,0.65)]'
                            : 'drop-shadow-[0_5px_8px_rgba(0,0,0,0.7)]'
                        }`}
                      />
                    ) : (
                      <NewCarOutlineIcon className="h-9 w-9 text-white" />
                    )}
                    {selected && (
                      <span className="mt-0.5 h-0.5 w-14 rounded-full bg-[#38bdf8] shadow-[0_0_8px_rgba(56,189,248,0.9)]" />
                    )}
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

          {/* Bottom-Center White GET Button matching Image 2 */}
          {activeCatalogCar && (
            <button
              type="button"
              onClick={handleGetActiveCatalogCar}
              disabled={isSwiping}
              className="pointer-events-auto min-w-[140px] sm:min-w-[172px] rounded-sm border-2 border-[#135b8d] bg-white px-8 py-1.5 sm:py-2 font-display text-sm sm:text-base font-extrabold uppercase tracking-wider text-slate-950 shadow-[0_4px_14px_rgba(0,0,0,0.45)] transition-transform hover:brightness-95 active:scale-95"
            >
              {isOwned ? (
                <span className="inline-flex items-center justify-center gap-1.5 text-[#135b8d]">
                  <Check className="h-4 w-4 stroke-[2.8]" />
                  OWNED
                </span>
              ) : (
                'GET'
              )}
            </button>
          )}
        </div>

        {importLinkModal}
      </>
    );
  }

  // ============================================================================
  // IMAGE 3: CAR UPGRADE SCREEN (Crisp White Text Over Normal Garage Scene)
  // ============================================================================
  if (mode === 'car_upgrade') {
    const eff = selectedOwnedCar ? getEffectiveVehicleSpecs(selectedOwnedCar) : null;
    const upg = eff?.upgrade ?? null;

    return (
      <>
        {/* Mid-Left Gear/Stage Circle & Exhaust Speaker Toggle matching Image 3 */}
        <div className="pointer-events-auto fixed left-4 sm:left-8 top-1/2 -translate-y-1/2 z-20 flex items-center gap-3">
          <div className="flex flex-col items-center gap-0.5">
            <ChevronUp className="h-4 w-4 text-white stroke-[3] drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]" />
            <div className="flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full border-2 border-white bg-transparent font-display text-lg font-extrabold text-white shadow-sm [text-shadow:0_2px_4px_rgba(0,0,0,0.95)]">
              {(upg?.engineStage ?? 0) + 1}
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleUpgradeAudio}
            aria-label={engineMuted ? 'Unmute engine audio' : 'Mute engine audio'}
            className="relative flex h-11 w-11 items-center justify-center text-white transition-transform hover:scale-110 active:scale-95 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]"
          >
            {!engineMuted ? (
              <>
                <Volume2 className="h-8 w-8 stroke-[2.2]" />
                <Check className="absolute -bottom-0.5 -right-0.5 h-4 w-4 text-emerald-400 stroke-[3]" />
              </>
            ) : (
              <VolumeX className="h-8 w-8 stroke-[2.2] text-white/75" />
            )}
          </button>
        </div>

        {/* Top-Right Crisp Gold & White Spec Readouts directly over the normal garage scene (NO heavy black box!) */}
        <aside
          aria-label="Vehicle upgrade specifications"
          className="pointer-events-none fixed top-12 sm:top-14 right-3 sm:right-5 z-20 text-right [text-shadow:0_1px_3px_rgba(0,0,0,0.98),0_0_8px_rgba(0,0,0,0.85)]"
        >
          {eff ? (
            <>
              <dl className="space-y-0.5 font-display text-[11px] sm:text-xs font-extrabold uppercase tracking-wide tabular-nums leading-tight">
                <div>
                  <span className="text-[#fde047]">HP: </span>
                  <span className="text-white">{eff.horsepower}HP ({eff.maxRpm})</span>
                </div>
                <div>
                  <span className="text-[#fde047]">TORQUE: </span>
                  <span className="text-white">{eff.torqueNm}NM (2650-5500)</span>
                </div>
                <div>
                  <span className="text-[#fde047]">MAX RPM: </span>
                  <span className="text-white">{eff.maxRpm}</span>
                </div>
                <div>
                  <span className="text-[#fde047]">TYRE: </span>
                  <span className="text-white">{eff.tyreType}</span>
                </div>
                <div>
                  <span className="text-[#fde047]">GEARS: </span>
                  <span className="text-white">{eff.gears}</span>
                </div>
                <div>
                  <span className="text-[#fde047]">DC: </span>
                  <span className="text-white">{eff.dragCoeff}</span>
                </div>
                <div>
                  <span className="text-[#fde047]">DRIVING WHEEL: </span>
                  <span className="text-white">{eff.drivetrain}</span>
                </div>
                <div>
                  <span className="text-[#fde047]">BRAKE: </span>
                  <span className="text-white">{eff.brakeForce}</span>
                </div>
                <div>
                  <span className="text-[#fde047]">SHIFT TIME: </span>
                  <span className="text-white">{eff.shiftTimeSec.toFixed(2)}S</span>
                </div>
                <div>
                  <span className="text-[#fde047]">ASPIRATION: </span>
                  <span className="text-white">{eff.aspiration}</span>
                </div>
                <div>
                  <span className="text-[#fde047]">CLASS: </span>
                  <span className="text-white">{eff.vehicleClass}</span>
                </div>
                <div>
                  <span className="text-[#fde047]">MILEAGE: </span>
                  <span className="text-white">{eff.mileageKm.toFixed(1)} KM</span>
                </div>
              </dl>

              <WheelGripDiagram frontGrip={eff.frontGrip} rearGrip={eff.rearGrip} />
            </>
          ) : (
            <p className="font-display text-xs font-bold uppercase text-white">
              No vehicle selected
            </p>
          )}
        </aside>

        {/* Compact non-obstructive tuning control drawer when a bottom category is active */}
        {activeUpgradeTab && selectedOwnedCar && upg && (
          <div className="pointer-events-auto fixed left-3 sm:left-6 bottom-24 sm:bottom-28 z-30 w-[268px] sm:w-[320px] rounded-sm border border-white/50 bg-slate-950/55 backdrop-blur-sm p-3 text-white shadow-xl">
            <div className="flex items-center justify-between border-b border-white/20 pb-1.5 mb-2">
              <span className="font-display text-xs font-extrabold uppercase tracking-wider text-[#fde047]">
                {activeUpgradeTab} · {selectedOwnedCar.brand} {selectedOwnedCar.name}
              </span>
              <button
                type="button"
                onClick={() => setActiveUpgradeTab(null)}
                aria-label="Close upgrade options"
                className="text-white/80 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activeUpgradeTab === 'exterior' && (
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase text-white/85">Finish & Model</p>
                <div className="flex flex-wrap gap-1.5">
                  {EXTERIOR_FINISHES.map((finish) => (
                    <button
                      key={finish}
                      type="button"
                      onClick={() => {
                        updateVehicleUpgrade(selectedOwnedCar.id, { exteriorFinish: finish });
                        setGarageNotice(`Finish: ${finish}`);
                      }}
                      className={`rounded-sm border px-2 py-1 font-display text-[10px] font-bold uppercase ${
                        upg.exteriorFinish === finish
                          ? 'border-[#38bdf8] bg-[#135b8d] text-white'
                          : 'border-white/30 bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      {finish}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setInlineSheet('import_link')}
                  className="mt-1 w-full rounded-sm border border-white/40 bg-[#135b8d] py-1.5 font-display text-[11px] font-extrabold uppercase tracking-wider text-white hover:bg-[#1972b0]"
                >
                  + Import Custom .GLB Car Link
                </button>
              </div>
            )}

            {activeUpgradeTab === 'tuning' && (
              <div className="space-y-2.5 max-h-[42vh] overflow-y-auto no-scrollbar">
                <div>
                  <p className="text-[11px] font-bold uppercase text-white/85 mb-1">Engine Stage</p>
                  <div className="grid grid-cols-4 gap-1">
                    {([0, 1, 2, 3] as const).map((stg) => (
                      <button
                        key={stg}
                        type="button"
                        onClick={() => {
                          updateVehicleUpgrade(selectedOwnedCar.id, { engineStage: stg });
                          setGarageNotice(`Engine Stage ${stg === 0 ? 'Stock' : stg}`);
                        }}
                        className={`rounded-sm border py-1 font-display text-[10px] font-extrabold uppercase ${
                          upg.engineStage === stg
                            ? 'border-[#38bdf8] bg-[#135b8d] text-white'
                            : 'border-white/30 bg-white/10 text-white hover:bg-white/20'
                        }`}
                      >
                        {stg === 0 ? 'Stock' : `Stg ${stg}`}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase text-white/85 mb-1">Matched Exhaust Sound</p>
                  <div className="space-y-1">
                    {Object.values(ENGINE_SOUND_PACKS).map((pack) => {
                      const active = selectedOwnedCar.physics.engineProfile === pack.id;
                      return (
                        <button
                          key={pack.id}
                          type="button"
                          onClick={() => handleChangeSelectedSound(pack.id)}
                          className={`flex w-full items-center justify-between rounded-sm border px-2.5 py-1 text-left text-[11px] ${
                            active
                              ? 'border-[#38bdf8] bg-[#135b8d]/80 text-white'
                              : 'border-white/25 bg-white/5 text-white/90 hover:bg-white/15'
                          }`}
                        >
                          <span className="font-bold">{pack.label}</span>
                          {active && <Check className="h-3.5 w-3.5 text-[#38bdf8]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {activeUpgradeTab === 'gearbox' && (
              <div className="space-y-2.5">
                <div>
                  <div className="flex justify-between text-[11px] font-bold uppercase">
                    <span>Forward Gears</span>
                    <span className="text-[#fde047]">{upg.gearCount}</span>
                  </div>
                  <div className="mt-1 grid grid-cols-4 gap-1">
                    {[5, 6, 7, 8].map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => updateVehicleUpgrade(selectedOwnedCar.id, { gearCount: g })}
                        className={`rounded-sm border py-1 font-display text-[11px] font-extrabold ${
                          upg.gearCount === g
                            ? 'border-[#38bdf8] bg-[#135b8d] text-white'
                            : 'border-white/30 bg-white/10 text-white'
                        }`}
                      >
                        {g} SPD
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[11px] font-bold uppercase">
                    <span>Shift Time</span>
                    <span className="text-[#fde047]">{upg.shiftTimeSec.toFixed(2)}S</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={0.35}
                    step={0.01}
                    value={upg.shiftTimeSec}
                    onChange={(e) =>
                      updateVehicleUpgrade(selectedOwnedCar.id, {
                        shiftTimeSec: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full accent-[#38bdf8]"
                  />
                </div>
              </div>
            )}

            {activeUpgradeTab === 'suspension' && (
              <div className="space-y-2.5">
                <div>
                  <div className="flex justify-between text-[11px] font-bold uppercase">
                    <span>Ride Height</span>
                    <span className="text-[#fde047]">
                      {upg.suspensionHeightMm > 0 ? `+${upg.suspensionHeightMm}` : upg.suspensionHeightMm} mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-30}
                    max={30}
                    step={5}
                    value={upg.suspensionHeightMm}
                    onChange={(e) =>
                      updateVehicleUpgrade(selectedOwnedCar.id, {
                        suspensionHeightMm: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full accent-[#38bdf8]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] font-bold uppercase">
                    <span>Brake Force</span>
                    <span className="text-[#fde047]">{upg.brakeForce}</span>
                  </div>
                  <input
                    type="range"
                    min={1000}
                    max={2000}
                    step={50}
                    value={upg.brakeForce}
                    onChange={(e) =>
                      updateVehicleUpgrade(selectedOwnedCar.id, {
                        brakeForce: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full accent-[#38bdf8]"
                  />
                </div>
              </div>
            )}

            {activeUpgradeTab === 'cog' && (
              <div className="space-y-2.5">
                <div>
                  <div className="flex justify-between text-[11px] font-bold uppercase">
                    <span>Weight Bias (Front/Rear)</span>
                    <span className="text-[#fde047]">
                      {upg.cogBias}% / {100 - upg.cogBias}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={35}
                    max={65}
                    step={1}
                    value={upg.cogBias}
                    onChange={(e) =>
                      updateVehicleUpgrade(selectedOwnedCar.id, {
                        cogBias: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full accent-[#38bdf8]"
                  />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase text-white/85 mb-1">Tyre Compound</p>
                  <div className="grid grid-cols-3 gap-1">
                    {(['TOURING', 'SPORT', 'SEMI-SLICK'] as TyreCompound[]).map((compound) => (
                      <button
                        key={compound}
                        type="button"
                        onClick={() =>
                          updateVehicleUpgrade(selectedOwnedCar.id, { tyreCompound: compound })
                        }
                        className={`rounded-sm border py-1 font-display text-[10px] font-extrabold uppercase ${
                          upg.tyreCompound === compound
                            ? 'border-[#38bdf8] bg-[#135b8d] text-white'
                            : 'border-white/30 bg-white/10 text-white'
                        }`}
                      >
                        {compound}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Bottom 5 Upgrade Category Icons directly over the garage floor matching Image 3 */}
        <div className="pointer-events-none fixed inset-x-0 bottom-2.5 sm:bottom-4 z-20 flex flex-col items-center">
          {garageNotice && (
            <div className="mb-2 rounded-sm border border-white/40 bg-slate-950/60 px-3 py-1 text-[11px] font-semibold text-white shadow">
              {garageNotice}
            </div>
          )}

          <nav
            aria-label="Car upgrade categories"
            className="pointer-events-auto flex w-full max-w-3xl items-center justify-around px-3 sm:px-8"
          >
            {(
              [
                { id: 'exterior', label: 'EXTERIOR', icon: ExteriorSprayIcon },
                { id: 'tuning', label: 'TUNING', icon: EngineTuningIcon },
                { id: 'gearbox', label: 'GEARBOX', icon: GearboxDualIcon },
                { id: 'suspension', label: 'SUSPENSION', icon: SuspensionCoilIcon },
                { id: 'cog', label: 'COG', icon: CogBalanceIcon },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = activeUpgradeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveUpgradeTab((cur) => (cur === id ? null : id))}
                  className={`flex flex-col items-center gap-1 transition-transform hover:scale-105 active:scale-95 ${
                    active ? 'scale-105' : ''
                  }`}
                >
                  <Icon className="h-8 w-8 sm:h-10 sm:w-10" />
                  <span
                    className={`font-display text-[10px] sm:text-xs font-extrabold uppercase tracking-wider [text-shadow:0_2px_4px_rgba(0,0,0,0.98)] ${
                      active ? 'text-[#fde047] underline underline-offset-4' : 'text-white'
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </nav>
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

      {/* Right Owned Cars List Panel (ALL / FAVORITE tabs + transparent car cards with NO white box) */}
      <aside
        aria-label="Owned garage vehicles"
        className="pointer-events-auto fixed top-12 sm:top-14 right-2.5 sm:right-5 bottom-12 sm:bottom-14 z-20 flex w-44 sm:w-60 flex-col"
      >
        <div className="grid grid-cols-2 overflow-hidden rounded-sm border border-white/60 shadow-sm">
          <button
            type="button"
            onClick={() => setRightTab('all')}
            className={`py-1.5 font-display text-[11px] sm:text-xs font-extrabold uppercase tracking-wider transition-colors whitespace-nowrap ${
              rightTab === 'all'
                ? 'bg-[#135b8d] text-white'
                : 'bg-transparent text-white hover:bg-white/10 [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]'
            }`}
          >
            ALL
          </button>
          <button
            type="button"
            onClick={() => setRightTab('favorite')}
            className={`border-l border-white/60 py-1.5 font-display text-[11px] sm:text-xs font-extrabold uppercase tracking-wider transition-colors whitespace-nowrap ${
              rightTab === 'favorite'
                ? 'bg-[#135b8d] text-white'
                : 'bg-transparent text-white hover:bg-white/10 [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]'
            }`}
          >
            FAVORITE
          </button>
        </div>

        <div className="mt-2 flex-1 overflow-y-auto no-scrollbar space-y-2 pr-0.5">
          {displayedOwnedCars.length > 0 ? (
            displayedOwnedCars.map((car) => {
              const isSelected = selectedOwnedCar?.id === car.id;
              const isFav = inv.favoriteIds.includes(car.id);
              const thumbSrc = vehicleThumbs[car.modelUrl] ?? car.thumbnailUrl;
              const eff = getEffectiveVehicleSpecs(car);
              return (
                <button
                  key={car.id}
                  type="button"
                  onClick={() => {
                    selectOwnedVehicle(car.id);
                    void engineRef.current?.previewShowroomCar(car.modelUrl);
                    void engineRef.current?.setActiveGarageVehicle(car);
                  }}
                  className={`flex w-full flex-col gap-1 rounded-sm bg-transparent px-2.5 py-2 text-left transition-all ${
                    isSelected
                      ? 'border-2 border-[#38bdf8] shadow-[0_0_12px_rgba(56,189,248,0.4)]'
                      : 'border border-white/45 hover:border-white/80'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1.5">
                    <p className="truncate font-display text-xs font-extrabold uppercase tracking-wide text-white [text-shadow:0_2px_4px_rgba(0,0,0,0.98)]">
                      {car.name}
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      {isFav && (
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" />
                      )}
                      {isSelected && (
                        <Check className="h-4 w-4 text-[#38bdf8] stroke-[2.8] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" />
                      )}
                    </div>
                  </div>

                  <div className="flex h-16 sm:h-20 w-full items-center justify-center overflow-hidden bg-transparent">
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt={`${car.brand} ${car.name}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.65)]"
                      />
                    ) : (
                      <NewCarOutlineIcon className="h-9 w-9 text-white opacity-85" />
                    )}
                  </div>

                  <p className="truncate text-[10px] sm:text-[11px] font-bold text-white/95 tabular-nums [text-shadow:0_2px_4px_rgba(0,0,0,0.98)]">
                    {car.brand} · {eff.horsepower} HP
                  </p>
                </button>
              );
            })
          ) : (
            <div className="rounded-sm border border-white/45 bg-transparent p-2.5 text-center text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]">
              <p className="font-display text-[11px] font-extrabold uppercase tracking-wide text-white">
                {rightTab === 'favorite' ? 'No Favorite Cars' : 'No Owned Cars'}
              </p>
              <p className="mt-1 text-[10px] leading-snug text-white/85">
                {rightTab === 'favorite'
                  ? 'Star an owned car below to pin it here.'
                  : 'Cars you buy or upload appear here. Tap NEW CARS to browse.'}
              </p>
            </div>
          )}
        </div>
      </aside>

      {/* Bottom Center Controls: Favorite (Star), Remove (X), Corner View (Camera) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-2.5 sm:bottom-4 z-20 flex flex-col items-center gap-1.5">
        {garageNotice && (
          <div className="rounded border border-white/20 bg-slate-950/85 px-3 py-1 text-[11px] font-semibold text-white shadow">
            {garageNotice}
          </div>
        )}

        <div className="pointer-events-auto flex items-center gap-5 sm:gap-7">
          <button
            type="button"
            onClick={handleToggleFavorite}
            aria-label="Favorite selected car"
            className="flex h-10 w-10 items-center justify-center rounded-full text-white transition-transform hover:scale-110 active:scale-95"
          >
            <Star
              className={`h-7 w-7 sm:h-8 sm:w-8 drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)] ${
                isSelectedFavorite
                  ? 'fill-amber-400 text-amber-400'
                  : 'fill-white text-white'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={handleRemoveOwned}
            aria-label="Remove selected car"
            className="flex h-10 w-10 items-center justify-center rounded-full text-white transition-transform hover:scale-110 active:scale-95"
          >
            <X className="h-7 w-7 sm:h-8 sm:w-8 stroke-[3] drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)]" />
          </button>

          <button
            type="button"
            onClick={onCycleGarageView}
            aria-label="Cycle garage camera angle"
            className="flex h-10 w-10 items-center justify-center rounded-full text-white transition-transform hover:scale-110 active:scale-95"
          >
            <Camera className="h-7 w-7 sm:h-8 sm:w-8 stroke-[2.2] drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)]" />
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
                Browse showroom models or import any custom .glb car link with its own matched
                engine exhaust sound.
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
