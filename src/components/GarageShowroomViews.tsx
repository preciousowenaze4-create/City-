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
import type { CarUpgradePhase, OpenWorldEngine } from '../world/OpenWorldEngine';
import {
  acquireGarageVehicle,
  addCustomVehicleByUrl,
  DEFAULT_GEAR_RATIOS,
  getCatalogVehicles,
  getEffectiveVehicleSpecs,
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

export type GarageSubView = 'garage' | 'new_cars' | 'car_upgrade';

interface GarageShowroomViewsProps {
  mode: GarageSubView;
  carUpgradePhase: CarUpgradePhase;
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

function ExteriorSprayIcon({ className = 'h-9 w-9 sm:h-11 sm:w-11' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={`${className} drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]`}
      aria-hidden="true"
    >
      {/* Fine-line spray can body */}
      <rect x="9.5" y="18.5" width="10.5" height="20" rx="1.2" stroke="#ffffff" strokeWidth="1.5" />
      <path d="M9.5 18.5L12 14.5H17.5L20 18.5" stroke="#ffffff" strokeWidth="1.5" strokeLinejoin="round" />
      {/* Nozzle */}
      <rect x="13" y="11" width="3.5" height="3.5" rx="0.5" stroke="#ffffff" strokeWidth="1.5" />
      <path d="M14.75 12.6H16.5" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
      {/* Subtle vertical label arc inside can */}
      <path d="M17.5 23.5C14.2 25.5 14.2 31.5 17.5 33.5" stroke="#ffffff" strokeWidth="1.35" strokeLinecap="round" />
      <path d="M12 22.5V34.5" stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
      {/* Delicate spray mist cloud billowing top-right */}
      <path
        d="M21 12.8C23.2 10.6 26.8 10.2 29.8 11.2C31.6 9.8 34.8 9.8 36.8 11.2C39 12.8 39 16.2 36.5 17.8C34.4 19.1 31.2 18.7 29.4 17.4C27.2 18.3 24.4 17.2 23.4 15.2C22.2 15 21.4 14 21 12.8Z"
        stroke="#ffffff"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M18 12.4L20.5 11.6M18 13.3L20.8 14.2" stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function EngineTuningIcon({ className = 'h-9 w-9 sm:h-11 sm:w-11' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={`${className} drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]`}
      aria-hidden="true"
    >
      {/* Top intake plenum / oil cap */}
      <path d="M21 9H27V11H21V9Z" stroke="#ffffff" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M18.5 11H29.5V15.5H18.5V11Z" stroke="#ffffff" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M21.2 11V15.5M24 11V15.5M26.8 11V15.5" stroke="#ffffff" strokeWidth="1.25" />
      {/* Left & right angled cylinder heads */}
      <path d="M12.5 17L16.5 14.5L19.5 19.5L15.8 22.5L12.5 17Z" stroke="#ffffff" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M35.5 17L31.5 14.5L28.5 19.5L32.2 22.5L35.5 17Z" stroke="#ffffff" strokeWidth="1.5" strokeLinejoin="round" />
      {/* Angled head bolts / spark tips */}
      <path d="M11 15L13.5 16.5M37 15L34.5 16.5" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
      {/* Main engine timing cover block */}
      <path
        d="M16 22.5L14.5 27.5L17.8 34.5H30.2L33.5 27.5L32 22.5"
        stroke="#ffffff"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Pulleys & timing belt loop */}
      <circle cx="26.2" cy="21" r="2.8" stroke="#ffffff" strokeWidth="1.5" />
      <circle cx="26.2" cy="21" r="0.9" stroke="#ffffff" strokeWidth="1.2" />
      <circle cx="21.5" cy="29.5" r="3.2" stroke="#ffffff" strokeWidth="1.5" />
      <circle cx="21.5" cy="29.5" r="1.1" stroke="#ffffff" strokeWidth="1.2" />
      <circle cx="28.8" cy="29" r="1.8" stroke="#ffffff" strokeWidth="1.4" />
      <path
        d="M23.6 19.8L18.5 28.4M28.8 22.2L30.4 28.4M22.2 32.6L28.8 30.8"
        stroke="#ffffff"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      {/* Oil pan / sump */}
      <path d="M19.5 34.5H28.5V37.2H26.5V39H21.5V37.2H19.5V34.5Z" stroke="#ffffff" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function GearboxDualIcon({ className = 'h-9 w-9 sm:h-11 sm:w-11' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={`${className} drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]`}
      aria-hidden="true"
    >
      {/* Lower-left precision spur gear (10 teeth) */}
      <path
        d="M17.3 18.7H20.3L20.9 20.8C21.5 21 22.1 21.2 22.7 21.6L24.5 20.4L26.6 22.5L25.4 24.3C25.8 24.9 26 25.5 26.2 26.1L28.3 26.7V29.7L26.2 30.3C26 30.9 25.8 31.5 25.4 32.1L26.6 33.9L24.5 36L22.7 34.8C22.1 35.2 21.5 35.4 20.9 35.6L20.3 37.7H17.3L16.7 35.6C16.1 35.4 15.5 35.2 14.9 34.8L13.1 36L11 33.9L12.2 32.1C11.8 31.5 11.6 30.9 11.4 30.3L9.3 29.7V26.7L11.4 26.1C11.6 25.5 11.8 24.9 12.2 24.3L11 22.5L13.1 20.4L14.9 21.6C15.5 21.2 16.1 21 16.7 20.8L17.3 18.7Z"
        stroke="#ffffff"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="18.8" cy="28.2" r="4.1" stroke="#ffffff" strokeWidth="1.4" />
      <circle cx="18.8" cy="28.2" r="1.8" stroke="#ffffff" strokeWidth="1.4" />

      {/* Upper-right precision spur gear (8 teeth) */}
      <path
        d="M28.3 9.2H30.9L31.4 11C31.9 11.2 32.4 11.4 32.9 11.7L34.4 10.6L36.2 12.4L35.1 13.9C35.4 14.4 35.6 14.9 35.8 15.4L37.6 15.9V18.5L35.8 19C35.6 19.5 35.4 20 35.1 20.5L36.2 22L34.4 23.8L32.9 22.7C32.4 23 31.9 23.2 31.4 23.4L30.9 25.2H28.3L27.8 23.4C27.3 23.2 26.8 23 26.3 22.7L24.8 23.8L23 22L24.1 20.5C23.8 20 23.6 19.5 23.4 19L21.6 18.5V15.9L23.4 15.4C23.6 14.9 23.8 14.4 24.1 13.9L23 12.4L24.8 10.6L26.3 11.7C26.8 11.4 27.3 11.2 27.8 11L28.3 9.2Z"
        stroke="#ffffff"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="29.6" cy="17.2" r="3.1" stroke="#ffffff" strokeWidth="1.4" />
      <circle cx="29.6" cy="17.2" r="1.3" stroke="#ffffff" strokeWidth="1.3" />
    </svg>
  );
}

function SuspensionCoilIcon({ className = 'h-9 w-9 sm:h-11 sm:w-11' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={`${className} drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]`}
      aria-hidden="true"
    >
      {/* Top mounting eyelet */}
      <circle cx="24" cy="8.2" r="2.1" stroke="#ffffff" strokeWidth="1.5" />
      {/* Top hat & upper spring perch */}
      <rect x="20" y="10.8" width="8" height="2.2" rx="0.6" stroke="#ffffff" strokeWidth="1.5" />
      <rect x="17.5" y="13" width="13" height="2.2" rx="0.6" stroke="#ffffff" strokeWidth="1.5" />
      {/* Central threaded damper shaft & body */}
      <path d="M22.3 15.2V34.6M25.7 15.2V34.6" stroke="#ffffff" strokeWidth="1.4" />
      {/* Helical coil spring wraps */}
      <path
        d="M19 16.8L29.5 19.4M29.5 19.4L18.5 22M18.5 22L29.5 24.6M29.5 24.6L18.5 27.2M18.5 27.2L29.5 29.8M29.5 29.8L19 32.4"
        stroke="#ffffff"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Lower collar perch & bottom mounting eyelet */}
      <rect x="19.5" y="34.6" width="9" height="2.2" rx="0.6" stroke="#ffffff" strokeWidth="1.5" />
      <path d="M24 36.8V38.6" stroke="#ffffff" strokeWidth="1.5" />
      <circle cx="24" cy="40.7" r="2.1" stroke="#ffffff" strokeWidth="1.5" />
    </svg>
  );
}

function CogBalanceIcon({ className = 'h-9 w-9 sm:h-11 sm:w-11' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={`${className} drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]`}
      aria-hidden="true"
    >
      {/* Front-view car silhouette outline */}
      <path
        d="M9.5 21.5L12 15.2H26L28.5 21.5"
        stroke="#ffffff"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M11.4 20.6L13.2 16.5H24.8L26.6 20.6H11.4Z"
        stroke="#ffffff"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      {/* Hood, grille, headlights & bumper */}
      <rect x="7.5" y="21.5" width="23" height="7.5" rx="1.2" stroke="#ffffff" strokeWidth="1.5" />
      <rect x="9" y="23.3" width="3.8" height="2.2" rx="0.4" stroke="#ffffff" strokeWidth="1.35" />
      <rect x="25.2" y="23.3" width="3.8" height="2.2" rx="0.4" stroke="#ffffff" strokeWidth="1.35" />
      <rect x="14.5" y="23.3" width="9" height="3.2" rx="0.5" stroke="#ffffff" strokeWidth="1.35" />
      <path d="M7.5 27.2H29.5" stroke="#ffffff" strokeWidth="1.25" opacity="0.85" />
      {/* Side mirrors */}
      <path d="M9.5 20.2H7.2M28.5 20.2H30.8" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
      {/* Front wheels */}
      <path d="M8.8 29V32.4H13V29M25 29V32.4H29.2V29" stroke="#ffffff" strokeWidth="1.5" strokeLinejoin="round" />

      {/* Clean vertical double-headed height / COG arrow beside car */}
      <path
        d="M36.5 14.5V32.5M33.5 18L36.5 14.5L39.5 18M33.5 29L36.5 32.5L39.5 29"
        stroke="#ffffff"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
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
  carUpgradePhase,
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

    if (mode === 'car_upgrade') {
      // Do NOT snap camera back outside; stepCarUpgradeSequence smoothly drives car + camera inside the middle bay
      if (selectedOwnedCar?.modelUrl) {
        void engine.previewShowroomCar(selectedOwnedCar.modelUrl);
      }
      return;
    }

    setActiveUpgradeTab(null);
    engine.setShowroomUpgradeTab(null);

    if (mode === 'garage') {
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

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setShowroomUpgradeTab(
      mode === 'car_upgrade' && carUpgradePhase === 'ready' ? activeUpgradeTab : null,
    );
  }, [mode, carUpgradePhase, activeUpgradeTab, engineRef]);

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
    void engineRef.current?.previewShowroomCar(created.modelUrl);
    void engineRef.current?.setActiveGarageVehicle(created);
    setGarageNotice(`${created.name} added to Garage (BMW M2 CS S58 Audio)`);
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
      const normX = Math.max(0.12, Math.min(0.88, (clientX - rect.left) / rect.width));
      const normY = Math.max(0.15, Math.min(0.85, (clientY - rect.top) / rect.height));
      // Silhouette nose faces RIGHT: left drag biases rear (0.30), right drag biases front (0.70)
      const cogLongitudinal = Number((0.30 + ((normX - 0.12) / 0.76) * 0.40).toFixed(2));
      // Top is higher CG (0.85), bottom is lower CG (0.15)
      const cogHeight = Number((0.85 - ((normY - 0.15) / 0.70) * 0.70).toFixed(2));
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
                BMW M2 CS (S58 Twin-Turbo I6)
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
  // IMAGE 3: CAR UPGRADE SCREEN (Drive-In -> Door Close -> Fade-In Crisp White UI)
  // ============================================================================
  if (mode === 'car_upgrade') {
    const eff = selectedOwnedCar ? getEffectiveVehicleSpecs(selectedOwnedCar) : null;
    const upg = eff?.upgrade ?? null;
    const upgradeUiReady = carUpgradePhase === 'ready';

    return (
      <>
        {/* Only fade in Car Upgrade UI AFTER car parks inside middle bay and middle door closes/locks */}
        <div
          className={`transition-opacity ${
            upgradeUiReady
              ? 'opacity-100 duration-500'
              : 'pointer-events-none opacity-0 duration-150'
          }`}
        >
          {/* Mid-Left Gear/Stage Circle & Exhaust Speaker Toggle */}
          <div
            className={`${
              upgradeUiReady ? 'pointer-events-auto' : 'pointer-events-none'
            } fixed left-4 sm:left-8 top-1/2 -translate-y-1/2 z-20 flex items-center gap-3`}
          >
            <div className="flex flex-col items-center gap-0.5">
              <ChevronUp className="h-4 w-4 text-white stroke-[2.6] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]" />
              <div className="flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full border-[1.75px] border-white bg-transparent font-display text-lg font-bold text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]">
                {(upg?.engineStage ?? 0) + 1}
              </div>
            </div>

            <button
              type="button"
              onClick={handleToggleUpgradeAudio}
              aria-label={engineMuted ? 'Unmute engine audio' : 'Mute engine audio'}
              className="relative flex h-11 w-11 items-center justify-center text-white transition-transform hover:scale-110 active:scale-95 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
            >
              {!engineMuted ? (
                <>
                  <Volume2 className="h-8 w-8 stroke-[1.9]" />
                  <Check className="absolute -bottom-0.5 -right-0.5 h-4 w-4 text-emerald-400 stroke-[3]" />
                </>
              ) : (
                <VolumeX className="h-8 w-8 stroke-[1.9] text-white/75" />
              )}
            </button>
          </div>

          {/* Top-Right Crisp White Spec Readouts directly over the garage scene (NO dark boxes!) */}
          <aside
            aria-label="Vehicle upgrade specifications"
            className="pointer-events-none fixed top-12 sm:top-14 right-3 sm:right-5 z-20 text-right [text-shadow:0_1px_3px_rgba(0,0,0,0.98),0_0_6px_rgba(0,0,0,0.8)]"
          >
            {eff ? (
              <>
                <dl className="space-y-0.5 font-display text-[11px] sm:text-xs font-bold uppercase tracking-wider tabular-nums leading-tight text-white">
                  <div>
                    <span className="text-white/90">HP: </span>
                    <span className="font-extrabold text-white">{eff.horsepower}HP ({eff.maxRpm})</span>
                  </div>
                  <div>
                    <span className="text-white/90">TORQUE: </span>
                    <span className="font-extrabold text-white">{eff.torqueNm}NM (2650-5500)</span>
                  </div>
                  <div>
                    <span className="text-white/90">MAX RPM: </span>
                    <span className="font-extrabold text-white">{eff.maxRpm}</span>
                  </div>
                  <div>
                    <span className="text-white/90">TYRE: </span>
                    <span className="font-extrabold text-white">{eff.tyreType}</span>
                  </div>
                  <div>
                    <span className="text-white/90">GEARS: </span>
                    <span className="font-extrabold text-white">{eff.gears}</span>
                  </div>
                  <div>
                    <span className="text-white/90">DC: </span>
                    <span className="font-extrabold text-white">{eff.dragCoeff}</span>
                  </div>
                  <div>
                    <span className="text-white/90">DRIVING WHEEL: </span>
                    <span className="font-extrabold text-white">{eff.drivetrain}</span>
                  </div>
                  <div>
                    <span className="text-white/90">BRAKE: </span>
                    <span className="font-extrabold text-white">{eff.brakeForce}</span>
                  </div>
                  <div>
                    <span className="text-white/90">SHIFT TIME: </span>
                    <span className="font-extrabold text-white">{eff.shiftTimeSec.toFixed(2)}S</span>
                  </div>
                  <div>
                    <span className="text-white/90">ASPIRATION: </span>
                    <span className="font-extrabold text-white">{eff.aspiration}</span>
                  </div>
                  <div>
                    <span className="text-white/90">CLASS: </span>
                    <span className="font-extrabold text-white">{eff.vehicleClass}</span>
                  </div>
                  <div>
                    <span className="text-white/90">MILEAGE: </span>
                    <span className="font-extrabold text-white">{eff.mileageKm.toFixed(1)} KM</span>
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

          {/* Interactive Upgrade Panels matching IMG_6298 (COG), IMG_6299 (Suspension), IMG_6300 (Gearbox) */}
          {upgradeUiReady && activeUpgradeTab && selectedOwnedCar && upg && (
            <>
              {/* EXTERIOR & TUNING: Left-side compact non-obstructive panel */}
              {(activeUpgradeTab === 'exterior' || activeUpgradeTab === 'tuning') && (
                <div className="pointer-events-auto fixed left-3 sm:left-6 bottom-24 sm:bottom-28 z-30 w-[280px] sm:w-[330px] rounded-sm border border-white/50 bg-slate-950/65 backdrop-blur-sm p-3 text-white shadow-xl">
                  <div className="flex items-center justify-between border-b border-white/20 pb-1.5 mb-2.5">
                    <span className="font-display text-xs font-extrabold uppercase tracking-wider text-white">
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
                    <div className="space-y-2.5">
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
                    <div className="space-y-3">
                      <div>
                        <p className="text-[11px] font-bold uppercase text-white/85 mb-1">
                          Engine Stage (Live S58 Spec)
                        </p>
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
                        <div className="flex justify-between font-display text-[11px] font-extrabold uppercase tracking-wide">
                          <span>ENGINE HEIGHT:</span>
                          <span className="tabular-nums text-white">
                            {upg.engineHeightMm > 0 ? `+${upg.engineHeightMm}` : upg.engineHeightMm} MM
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-25}
                          max={60}
                          step={1}
                          value={upg.engineHeightMm}
                          onChange={(e) =>
                            updateVehicleUpgrade(selectedOwnedCar.id, {
                              engineHeightMm: Number(e.target.value),
                            })
                          }
                          className={`mt-1.5 ${RECT_SLIDER_CLS}`}
                        />
                      </div>

                      <div className="rounded-sm border border-white/20 bg-white/5 px-2.5 py-1.5">
                        <p className="text-[10px] font-bold uppercase text-white/65">Locked Sound Profile</p>
                        <p className="font-display text-[11px] font-extrabold uppercase tracking-wide text-sky-300">
                          BMW M2 CS · S58 Twin-Turbo I6
                        </p>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            resetVehicleUpgradeCategory(selectedOwnedCar, 'tuning');
                            setGarageNotice('Engine tuning reset');
                          }}
                          className="rounded-sm border-2 border-[#135b8d] bg-white px-4 py-1 font-display text-xs font-extrabold uppercase tracking-wider text-slate-950 hover:brightness-95"
                        >
                          RESET
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* GEARBOX (IMG_6300): GEAR RATIO panel */}
              {activeUpgradeTab === 'gearbox' && (
                <div className="pointer-events-auto fixed inset-x-0 top-12 sm:top-16 bottom-20 sm:bottom-24 z-30 flex flex-col items-center justify-center px-3">
                  <div className="flex max-h-full w-full max-w-[460px] flex-col rounded-sm border border-white/20 bg-slate-950/65 px-4 py-3 text-white shadow-2xl backdrop-blur-[2px]">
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
                        setGarageNotice(`Gearbox reset (${DEFAULT_GEAR_RATIOS.length} SPD)`);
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
                  <div className="w-full max-w-[660px] max-h-full overflow-y-auto rounded-sm border border-white/20 bg-slate-950/65 px-4 py-3 text-white shadow-2xl backdrop-blur-[2px]">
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

                    {/* STEERING MAX ANGLE & STRUTS VISIBILITY */}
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

                      <button
                        type="button"
                        onClick={() =>
                          updateVehicleUpgrade(selectedOwnedCar.id, {
                            showSuspensionStruts: !upg.showSuspensionStruts,
                          })
                        }
                        className={`rounded-sm border px-3 py-1 font-display text-[11px] font-extrabold uppercase tracking-wider transition-colors ${
                          upg.showSuspensionStruts
                            ? 'border-[#38bdf8] bg-[#135b8d] text-white'
                            : 'border-white/40 bg-white/10 text-white/80 hover:bg-white/20'
                        }`}
                      >
                        STRUTS: {upg.showSuspensionStruts ? 'VISIBLE' : 'HIDDEN'}
                      </button>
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
                        setGarageNotice('Suspension reset to factory M2 CS');
                      }}
                      className="min-w-[116px] rounded-sm border-2 border-[#135b8d] bg-white px-6 py-1.5 font-display text-sm font-extrabold uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-95"
                    >
                      RESET
                    </button>
                  </div>
                </div>
              )}

              {/* COG (IMG_6298): CENTER OF GRAVITY (TOUCH&DRAG) + RESET */}
              {activeUpgradeTab === 'cog' && (
                <>
                  <div className="pointer-events-auto fixed right-3 sm:right-6 bottom-24 sm:bottom-28 z-30 w-[236px] sm:w-[272px] rounded-sm border border-white/25 bg-slate-950/65 p-3 text-white shadow-2xl backdrop-blur-[2px]">
                    <div className="flex items-start justify-between">
                      <span className="w-4" />
                      <div className="text-center leading-tight">
                        <p className="font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider">
                          CENTER OF GRAVITY:
                        </p>
                        <p className="font-display text-[11px] font-bold uppercase tracking-wider text-white/85">
                          (TOUCH&amp;DRAG)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveUpgradeTab(null)}
                        aria-label="Close center of gravity"
                        className="text-white/75 hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Touch & Drag Car Silhouette Area */}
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
                      className="relative mt-2 h-[96px] sm:h-[110px] w-full cursor-grab touch-none select-none active:cursor-grabbing"
                    >
                      {/* Clean white BMW coupe side silhouette */}
                      <svg
                        viewBox="0 0 240 100"
                        fill="none"
                        className="h-full w-full pointer-events-none"
                        aria-hidden="true"
                      >
                        <path
                          d="M22 66L24 52L34 45L60 30C78 21 106 20 132 25L168 38L206 44C215 46 220 53 220 62L216 70H194C194 59 185 51 174 51C163 51 154 59 154 70H86C86 59 77 51 66 51C55 51 46 59 46 70H26L22 66Z"
                          fill="#ffffff"
                        />
                        <path
                          d="M66 34L86 26H122L148 37H66V34Z"
                          fill="#1e293b"
                          opacity="0.35"
                        />
                        <circle cx="66" cy="70" r="15" stroke="#ffffff" strokeWidth="3.2" fill="#0f172a" />
                        <circle cx="66" cy="70" r="7" stroke="#ffffff" strokeWidth="1.8" />
                        <circle cx="174" cy="70" r="15" stroke="#ffffff" strokeWidth="3.2" fill="#0f172a" />
                        <circle cx="174" cy="70" r="7" stroke="#ffffff" strokeWidth="1.8" />
                      </svg>

                      {/* Blue-ringed draggable CG dot */}
                      {(() => {
                        const dotLeftPct =
                          (0.12 + ((upg.cogLongitudinal - 0.3) / 0.4) * 0.76) * 100;
                        const dotTopPct =
                          (0.85 - ((upg.cogHeight - 0.15) / 0.7) * 0.7) * 100;
                        return (
                          <div
                            style={{
                              left: `${Math.max(10, Math.min(90, dotLeftPct))}%`,
                              top: `${Math.max(12, Math.min(86, dotTopPct))}%`,
                            }}
                            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-6 w-6 rounded-full border-[2.5px] border-[#0284c7] bg-slate-500/70 shadow-[0_0_8px_rgba(2,132,199,0.85)]"
                          />
                        );
                      })()}
                    </div>

                    <div className="mt-1 flex items-center justify-between font-display text-[10px] font-bold uppercase text-white/85 tabular-nums">
                      <span>
                        F/R: {Math.round(upg.cogLongitudinal * 100)}% /{' '}
                        {100 - Math.round(upg.cogLongitudinal * 100)}%
                      </span>
                      <span>CGH: {eff?.cgHeightM.toFixed(2)}M</span>
                    </div>

                    <div className="mt-2 grid grid-cols-3 gap-1">
                      {(['TOURING', 'SPORT', 'SEMI-SLICK'] as TyreCompound[]).map((compound) => (
                        <button
                          key={compound}
                          type="button"
                          onClick={() =>
                            updateVehicleUpgrade(selectedOwnedCar.id, { tyreCompound: compound })
                          }
                          className={`rounded-sm border py-0.5 font-display text-[9px] font-extrabold uppercase ${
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

                  {/* Bottom-center white RESET button matching IMG_6298 */}
                  <div className="pointer-events-none fixed inset-x-0 bottom-20 sm:bottom-24 z-30 flex justify-center">
                    <button
                      type="button"
                      onClick={() => {
                        resetVehicleUpgradeCategory(selectedOwnedCar, 'cog');
                        setGarageNotice('Center of gravity reset (52% / 48%)');
                      }}
                      className="pointer-events-auto min-w-[132px] rounded-sm border-2 border-[#135b8d] bg-white px-7 py-1.5 font-display text-sm font-extrabold uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-95"
                    >
                      RESET
                    </button>
                  </div>
                </>
              )}
            </>
          )}

          {/* Bottom 5 Thin-Line Upgrade Category Icons directly over the garage floor matching reference */}
          <div className="pointer-events-none fixed inset-x-0 bottom-2.5 sm:bottom-4 z-20 flex flex-col items-center">
            {garageNotice && (
              <div className="mb-2 rounded-sm border border-white/40 bg-slate-950/60 px-3 py-1 text-[11px] font-semibold text-white shadow">
                {garageNotice}
              </div>
            )}

            <nav
              aria-label="Car upgrade categories"
              className={`${
                upgradeUiReady ? 'pointer-events-auto' : 'pointer-events-none'
              } flex w-full max-w-3xl items-center justify-around px-3 sm:px-8`}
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
                    className={`flex flex-col items-center gap-0.5 transition-transform hover:scale-105 active:scale-95 ${
                      active ? 'scale-105' : ''
                    }`}
                  >
                    <Icon className="h-9 w-9 sm:h-11 sm:w-11" />
                    <span
                      className={`font-display text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.06em] text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.98)] ${
                        active ? 'underline underline-offset-4 decoration-2' : ''
                      }`}
                    >
                      {label}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>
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
