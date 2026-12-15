import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Globe,
  Star,
  X,
} from 'lucide-react';
import type { OpenWorldEngine } from '../world/OpenWorldEngine';
import {
  acquireGarageVehicle,
  addCustomVehicleByUrl,
  ENGINE_SOUND_PACKS,
  getCatalogVehicles,
  getGarageInventoryState,
  getOwnedVehicles,
  removeOwnedVehicle,
  resolveEngineProfileForVehicle,
  selectOwnedVehicle,
  setVehicleEngineProfile,
  subscribeGarageVehicles,
  toggleFavoriteVehicle,
  type GarageVehicleSpec,
} from '../world/garageVehicles';
import type { EngineSoundProfile } from '../world/vehicleCapabilities';
import {
  getAllStoredVehicleThumbnails,
  subscribeVehicleThumbnails,
} from '../world/vehicleThumbnails';

export type GarageSubView = 'garage' | 'new_cars';

interface GarageShowroomViewsProps {
  mode: GarageSubView;
  engineRef: React.RefObject<OpenWorldEngine | null>;
  onOpenNewCars: () => void;
  onBackToGarage: () => void;
  onCycleGarageView: () => void;
}

type GarageInlineSheet = 'world_sale' | 'car_upgrade' | 'import_link' | null;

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
        fill="rgba(15, 23, 42, 0.32)"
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
        fill="rgba(15, 23, 42, 0.32)"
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

export const GarageShowroomViews: React.FC<GarageShowroomViewsProps> = ({
  mode,
  engineRef,
  onOpenNewCars,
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
    return (
      ownedCars.find((car) => car.id === inv.selectedOwnedId) ?? ownedCars[0]
    );
  }, [ownedCars, inv.selectedOwnedId]);

  const displayedOwnedCars = useMemo(() => {
    if (rightTab === 'favorite') {
      return ownedCars.filter((car) => inv.favoriteIds.includes(car.id));
    }
    return ownedCars;
  }, [ownedCars, inv.favoriteIds, rightTab]);

  // New Cars horizontal swipe showroom state
  const carouselRef = useRef<HTMLDivElement>(null);
  const settleTimerRef = useRef<number | null>(null);
  const [swipeIndex, setSwipeIndex] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);

  const clampedSwipeIdx =
    catalogCars.length > 0
      ? Math.min(Math.max(0, swipeIndex), catalogCars.length - 1)
      : 0;
  const activeCatalogCar =
    catalogCars.length > 0 ? catalogCars[clampedSwipeIdx] : null;

  // Focus appropriate camera angle and sync 3D showroom car when view changes
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    if (mode === 'garage') {
      engine.focusGarageView(0);
      if (selectedOwnedCar?.modelUrl) {
        void engine.previewShowroomCar(selectedOwnedCar.modelUrl);
      } else {
        engine.clearShowroomCar();
      }
      return;
    }

    // New Cars mode: point directly at center courtyard floor
    engine.focusGarageView(1);
    if (catalogCars.length === 0) {
      engine.clearShowroomCar();
    }
  }, [mode, engineRef, catalogCars.length, selectedOwnedCar?.modelUrl]);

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
    if (!el || catalogCars.length === 0) return;

    setIsSwiping(true);
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
    }

    const firstCard = el.firstElementChild as HTMLElement | null;
    const itemWidth = firstCard ? firstCard.offsetWidth + 10 : 158;
    const nextIdx = Math.round(el.scrollLeft / itemWidth);
    const bounded = Math.min(Math.max(0, nextIdx), catalogCars.length - 1);
    setSwipeIndex(bounded);

    settleTimerRef.current = window.setTimeout(() => {
      setIsSwiping(false);
    }, 150);
  }, [catalogCars.length]);

  const jumpToCatalogIndex = useCallback(
    (nextIdx: number) => {
      if (catalogCars.length === 0) return;
      const bounded = Math.min(Math.max(0, nextIdx), catalogCars.length - 1);
      setIsSwiping(true);
      setSwipeIndex(bounded);
      const el = carouselRef.current;
      if (el) {
        const firstCard = el.firstElementChild as HTMLElement | null;
        const itemWidth = firstCard ? firstCard.offsetWidth + 10 : 158;
        el.scrollTo({ left: bounded * itemWidth, behavior: 'smooth' });
      }
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
      settleTimerRef.current = window.setTimeout(() => {
        setIsSwiping(false);
      }, 220);
    },
    [catalogCars.length],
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
      setGarageNotice(`${activeCatalogCar.name} added to your Garage`);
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

  if (mode === 'new_cars') {
    const isOwned = activeCatalogCar
      ? inv.ownedIds.includes(activeCatalogCar.id)
      : false;

    return (
      <>
        {/* Bottom-centered Horizontal Swipe Showroom (IMG_6180 layout) */}
        <div className="pointer-events-none fixed inset-x-0 bottom-2 sm:bottom-4 z-20 flex flex-col items-center px-3 sm:px-6">
          {/* Index Counter Badge matching 140 / 218 pill above the swipe deck */}
          <div className="pointer-events-auto mb-2 flex items-center gap-2">
            <div className="flex h-10 w-10 sm:h-11 sm:w-11 flex-col items-center justify-center rounded-full border-2 border-white bg-[#135b8d] text-white shadow-lg">
              <span className="font-display text-[11px] sm:text-xs font-extrabold leading-none tabular-nums">
                {catalogCars.length > 0 ? clampedSwipeIdx + 1 : 0}
              </span>
              <span className="my-0.5 h-px w-5 bg-white/70" />
              <span className="font-display text-[10px] sm:text-[11px] font-bold leading-none tabular-nums text-white/90">
                {catalogCars.length}
              </span>
            </div>

            {activeCatalogCar && (
              <div className="flex items-center gap-2.5 rounded-sm border border-slate-300 bg-white/92 backdrop-blur-md px-3 py-1.5 text-slate-950 shadow-lg">
                <div className="text-left">
                  <p className="font-display text-xs sm:text-sm font-extrabold uppercase tracking-wide leading-tight text-slate-950">
                    {activeCatalogCar.brand} {activeCatalogCar.name}
                  </p>
                  <p className="text-[10px] sm:text-[11px] font-medium text-slate-600 tabular-nums">
                    {activeCatalogCar.horsepower} HP · {activeCatalogCar.weightKg} kg ·{' '}
                    {activeCatalogCar.drivetrain}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGetActiveCatalogCar}
                  disabled={isSwiping}
                  className={`rounded-sm px-3.5 py-1.5 font-display text-xs font-extrabold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                    isOwned
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#135b8d] text-white hover:bg-[#1972b0] active:brightness-90'
                  }`}
                >
                  {isOwned ? (
                    <span className="inline-flex items-center gap-1">
                      <Check className="h-3.5 w-3.5" />
                      OWNED
                    </span>
                  ) : (
                    'GET'
                  )}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setInlineSheet('import_link')}
              className="rounded-sm border border-white/60 bg-[#135b8d] px-3 py-2 font-display text-[11px] font-extrabold uppercase tracking-wider text-white shadow-lg hover:bg-[#1972b0] whitespace-nowrap"
            >
              + Car Link
            </button>
          </div>

          {garageNotice && (
            <div className="mb-2 rounded-sm border border-slate-300 bg-white/92 px-3 py-1 text-[11px] font-semibold text-slate-900 shadow">
              {garageNotice}
            </div>
          )}

          {/* Horizontal Swipe Strip */}
          {catalogCars.length > 0 ? (
            <div className="pointer-events-auto relative flex w-full max-w-3xl items-center gap-1.5">
              <button
                type="button"
                onClick={() => jumpToCatalogIndex(clampedSwipeIdx - 1)}
                disabled={clampedSwipeIdx === 0}
                aria-label="Previous car"
                className="flex h-12 w-9 shrink-0 items-center justify-center rounded-sm border border-slate-300 bg-white/88 text-slate-900 shadow-md transition-colors hover:bg-white disabled:opacity-40"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>

              <div
                ref={carouselRef}
                onScroll={handleCarouselScroll}
                className="flex flex-1 snap-x snap-mandatory items-center gap-2.5 overflow-x-auto no-scrollbar px-2 py-1"
              >
                {catalogCars.map((car, index) => {
                  const selected = index === clampedSwipeIdx;
                  const alreadyOwned = inv.ownedIds.includes(car.id);
                  const thumbSrc = vehicleThumbs[car.modelUrl] ?? car.thumbnailUrl;
                  return (
                    <button
                      key={car.id}
                      type="button"
                      onClick={() => jumpToCatalogIndex(index)}
                      className={`flex h-[94px] sm:h-[106px] w-[148px] sm:w-[162px] shrink-0 snap-center flex-col justify-between rounded-sm border px-2 py-1.5 text-left transition-all ${
                        selected
                          ? 'border-[#135b8d] ring-2 ring-[#38bdf8]/80 bg-gradient-to-b from-white/95 via-slate-50/90 to-slate-200/90 text-slate-950 shadow-lg scale-[1.02]'
                          : 'border-white/90 bg-gradient-to-b from-white/78 via-slate-100/72 to-slate-200/76 text-slate-900 hover:bg-white/90 shadow-md'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 w-full">
                        <span className="truncate font-display text-[11px] font-extrabold uppercase tracking-wide text-slate-950">
                          {car.name}
                        </span>
                        {alreadyOwned && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 stroke-[2.6]" />
                        )}
                      </div>

                      <div className="flex flex-1 min-h-0 w-full items-center justify-center overflow-hidden py-0.5">
                        {thumbSrc ? (
                          <img
                            src={thumbSrc}
                            alt={`${car.brand} ${car.name}`}
                            referrerPolicy="no-referrer"
                            className="h-full max-h-[50px] sm:max-h-[56px] w-full object-contain drop-shadow-[0_4px_6px_rgba(15,23,42,0.28)]"
                          />
                        ) : (
                          <NewCarOutlineIcon className="h-8 w-8 text-slate-700 opacity-75" />
                        )}
                      </div>

                      <div className="flex w-full items-center justify-between text-[10px] font-semibold text-slate-700 tabular-nums">
                        <span className="truncate">{car.brand}</span>
                        <span className="shrink-0">{car.horsepower} HP</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => jumpToCatalogIndex(clampedSwipeIdx + 1)}
                disabled={clampedSwipeIdx >= catalogCars.length - 1}
                aria-label="Next car"
                className="flex h-12 w-9 shrink-0 items-center justify-center rounded-sm border border-slate-300 bg-white/88 text-slate-900 shadow-md transition-colors hover:bg-white disabled:opacity-40"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          ) : (
            <div className="pointer-events-auto flex w-full max-w-xl items-center justify-between gap-3 rounded-sm border border-slate-300 bg-white/92 px-3.5 py-2.5 text-slate-950 shadow-lg">
              <div className="min-w-0">
                <p className="font-display text-xs sm:text-sm font-extrabold uppercase tracking-wide">
                  New Cars Showroom Empty
                </p>
                <p className="truncate text-[10px] sm:text-xs text-slate-600">
                  Swipe track is ready. Upload car files next to ground and claim vehicles here.
                </p>
              </div>
              <button
                type="button"
                onClick={onBackToGarage}
                className="flex h-9 shrink-0 items-center gap-1 rounded-sm bg-[#135b8d] px-3 font-display text-xs font-bold uppercase tracking-wide text-white hover:bg-[#1972b0] whitespace-nowrap"
              >
                <ChevronLeft className="h-4 w-4" />
                Back
              </button>
            </div>
          )}
        </div>
      </>
    );
  }

  // GARAGE MODE (IMG_6172 layout with our existing top bar preserved)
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
            onClick={() =>
              setInlineSheet((cur) => (cur === 'car_upgrade' ? null : 'car_upgrade'))
            }
            className="pointer-events-auto flex w-20 sm:w-24 flex-col items-center gap-0.5 transition-transform hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
          >
            <CarUpgradeOutlineIcon />
            <span className="font-display text-[11px] sm:text-xs font-extrabold tracking-wider text-white uppercase whitespace-nowrap [text-shadow:0_2px_4px_rgba(0,0,0,0.95)]">
              CAR UPGRADE
            </span>
          </button>
        </div>
      </nav>

      {/* Right Owned Cars List Panel (ALL / FAVORITE tabs + owned cars) */}
      <aside
        aria-label="Owned garage vehicles"
        className="pointer-events-auto fixed top-12 sm:top-14 right-2.5 sm:right-5 bottom-12 sm:bottom-14 z-20 flex w-44 sm:w-60 flex-col"
      >
        <div className="grid grid-cols-2 overflow-hidden rounded-sm border border-slate-300 shadow-md">
          <button
            type="button"
            onClick={() => setRightTab('all')}
            className={`py-1.5 font-display text-[11px] sm:text-xs font-extrabold uppercase tracking-wider transition-colors whitespace-nowrap ${
              rightTab === 'all'
                ? 'bg-[#135b8d] text-white'
                : 'bg-white text-slate-900 hover:bg-slate-100'
            }`}
          >
            ALL
          </button>
          <button
            type="button"
            onClick={() => setRightTab('favorite')}
            className={`border-l border-slate-300 py-1.5 font-display text-[11px] sm:text-xs font-extrabold uppercase tracking-wider transition-colors whitespace-nowrap ${
              rightTab === 'favorite'
                ? 'bg-[#135b8d] text-white'
                : 'bg-white text-slate-900 hover:bg-slate-100'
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
              return (
                <button
                  key={car.id}
                  type="button"
                  onClick={() => {
                    selectOwnedVehicle(car.id);
                    void engineRef.current?.previewShowroomCar(car.modelUrl);
                    void engineRef.current?.setActiveGarageVehicle(car);
                  }}
                  className={`flex w-full flex-col gap-1 rounded-sm border px-2.5 py-2 text-left transition-all shadow-md ${
                    isSelected
                      ? 'border-[#135b8d] ring-2 ring-[#38bdf8]/80 bg-gradient-to-b from-white/95 via-slate-50/90 to-slate-200/90 text-slate-950'
                      : 'border-white/90 bg-gradient-to-b from-white/78 via-slate-100/72 to-slate-200/76 text-slate-900 hover:bg-white/90'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1.5">
                    <p className="truncate font-display text-xs font-extrabold uppercase tracking-wide text-slate-950">
                      {car.name}
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      {isFav && (
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                      )}
                      {isSelected && (
                        <Check className="h-3.5 w-3.5 text-[#135b8d] stroke-[2.6]" />
                      )}
                    </div>
                  </div>

                  <div className="flex h-16 sm:h-20 w-full items-center justify-center overflow-hidden">
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt={`${car.brand} ${car.name}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-contain drop-shadow-[0_6px_8px_rgba(15,23,42,0.28)]"
                      />
                    ) : (
                      <NewCarOutlineIcon className="h-9 w-9 text-slate-700 opacity-75" />
                    )}
                  </div>

                  <p className="truncate text-[10px] font-semibold text-slate-700 tabular-nums">
                    {car.brand} · {car.horsepower} HP
                  </p>
                </button>
              );
            })
          ) : (
            <div className="rounded-sm border border-white/90 bg-white/85 backdrop-blur-sm p-2.5 text-center text-slate-900 shadow-md">
              <p className="font-display text-[11px] font-extrabold uppercase tracking-wide text-slate-950">
                {rightTab === 'favorite' ? 'No Favorite Cars' : 'No Owned Cars'}
              </p>
              <p className="mt-1 text-[10px] leading-snug text-slate-600">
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

      {/* Inline Detail Drawer for WORLD SALE, CAR UPGRADE, or IMPORT CAR LINK */}
      {inlineSheet && (
        <div
          className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4"
          onClick={() => setInlineSheet(null)}
        >
          <div
            className="w-full max-w-md max-h-[86vh] overflow-y-auto rounded-lg border border-white/15 bg-slate-900/95 p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-display text-base sm:text-lg font-bold tracking-wide uppercase">
                {inlineSheet === 'world_sale'
                  ? 'World Sale Marketplace'
                  : inlineSheet === 'import_link'
                    ? 'Import Car by Link (.glb)'
                    : 'Car Upgrade & Exhaust'}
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

            {inlineSheet === 'world_sale' ? (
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
            ) : inlineSheet === 'import_link' ? (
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
            ) : (
              <div className="mt-4 space-y-3 text-sm text-slate-200">
                {selectedOwnedCar ? (
                  <>
                    <div className="rounded border border-white/10 bg-white/5 p-3">
                      <p className="font-display text-sm font-bold uppercase text-white">
                        {selectedOwnedCar.brand} {selectedOwnedCar.name}
                      </p>
                      <p className="mt-1 text-xs text-slate-300 tabular-nums">
                        {selectedOwnedCar.horsepower} HP · {selectedOwnedCar.weightKg} kg ·{' '}
                        {selectedOwnedCar.drivetrain}
                      </p>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-300 mb-1.5">
                        Matched Real Engine Sound
                      </label>
                      <div className="grid grid-cols-1 gap-1.5">
                        {Object.values(ENGINE_SOUND_PACKS).map((pack) => {
                          const active = selectedOwnedCar.physics.engineProfile === pack.id;
                          return (
                            <button
                              key={pack.id}
                              type="button"
                              onClick={() => handleChangeSelectedSound(pack.id)}
                              className={`flex items-center justify-between rounded border px-3 py-1.5 text-left text-xs transition-colors ${
                                active
                                  ? 'border-[#38bdf8] bg-[#135b8d]/50 text-white'
                                  : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                              }`}
                            >
                              <div>
                                <p className="font-semibold text-white">{pack.label}</p>
                                <p className="text-[10px] text-slate-300">{pack.shortDesc}</p>
                              </div>
                              {active && <Check className="h-4 w-4 text-[#38bdf8] shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-xs sm:text-sm text-slate-300">
                    No vehicle parked in your owned slots yet. Acquire or upload a car first to
                    tune engine weight, physics, sound, and exterior parts.
                  </p>
                )}
                <div className="flex justify-between gap-2 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => setInlineSheet('import_link')}
                    className="rounded bg-[#135b8d] px-3.5 py-2 font-display text-xs font-bold uppercase tracking-wide text-white hover:bg-[#1972b0]"
                  >
                    + Import Car Link
                  </button>
                  <button
                    type="button"
                    onClick={() => setInlineSheet(null)}
                    className="rounded border border-white/15 bg-white/5 px-4 py-2 font-display text-xs font-bold uppercase tracking-wide text-white hover:bg-white/10"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
