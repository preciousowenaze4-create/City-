import React, { useEffect, useState } from "react";
import {
  getExactTuningPartArtworkUrl,
  subscribeTuningArtworkReady,
} from "../world/tuningPartArtwork";

export type GarageCategory =
  | "EXTERIOR"
  | "TUNING"
  | "GEARBOX"
  | "SUSPENSION"
  | "COG";

export interface VehicleSpecs {
  hp: number;
  hpRpm: number;
  torqueNm: number;
  torqueRange: string;
  maxRpm: number;
  tyre: string;
  gears: number;
  dc: number;
  drivetrain: string;
  brake: number;
  shiftTimeSec: number;
  aspiration: string;
  carClass: string;
  mileageKm: string;
}

interface GarageHudOverlayProps {
  specs: VehicleSpecs;
  activeCategory?: GarageCategory;
  onSelectCategory?: (category: GarageCategory) => void;
  audioEnabled?: boolean;
  onToggleAudio?: () => void;
}

const CATEGORY_ART_MAP: Record<GarageCategory, { key: string; alt: string; sizeClass: string }> = {
  EXTERIOR: {
    key: "tab_exterior",
    alt: "Exterior spray paint can",
    sizeClass: "h-9 sm:h-11 [@media(max-height:460px)]:h-8 w-auto max-w-[54px] sm:max-w-[66px]",
  },
  TUNING: {
    key: "tab_tuning",
    alt: "Twin-turbo performance engine",
    sizeClass: "h-9 sm:h-11 [@media(max-height:460px)]:h-8 w-auto max-w-[68px] sm:max-w-[84px]",
  },
  GEARBOX: {
    key: "tab_gearbox",
    alt: "Interlocking steel gearbox gears",
    sizeClass: "h-9 sm:h-11 [@media(max-height:460px)]:h-8 w-auto max-w-[54px] sm:max-w-[66px]",
  },
  SUSPENSION: {
    key: "tab_suspension",
    alt: "Adjustable racing coilover suspension strut",
    sizeClass: "h-10 sm:h-12 [@media(max-height:460px)]:h-8 w-auto max-w-[42px] sm:max-w-[50px]",
  },
  COG: {
    key: "tab_cog",
    alt: "Center of gravity balance coupe",
    sizeClass: "h-8 sm:h-10 [@media(max-height:460px)]:h-7 w-auto max-w-[74px] sm:max-w-[92px]",
  },
};

function useWorkshopTabArtwork(artKey: string): string {
  const [url, setUrl] = useState<string>(() => getExactTuningPartArtworkUrl(artKey));

  useEffect(() => {
    const sync = () => {
      const next = getExactTuningPartArtworkUrl(artKey);
      if (next) setUrl((prev) => (prev === next ? prev : next));
    };
    sync();
    return subscribeTuningArtworkReady(sync);
  }, [artKey]);

  return url;
}

export function SuspensionCoilDrawing({ className = "w-9 h-9" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="17" y1="7" x2="31" y2="7" />
      <line x1="24" y1="7" x2="24" y2="13" />
      <rect x="20" y="13" width="8" height="4" rx="1" />
      <path d="M18 18.5c4-1.5 8-1.5 12 0" />
      <path d="M18 22c4-1.5 8-1.5 12 0" />
      <path d="M18 25.5c4-1.5 8-1.5 12 0" />
      <path d="M18 29c4-1.5 8-1.5 12 0" />
      <rect x="20.5" y="29" width="7" height="9" rx="1" />
      <path d="M21 38v3.5a2.5 2.5 0 0 0 6 0V38" />
    </svg>
  );
}

export function ChassisTopIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="3.5" height="6" rx="0.9" fill="currentColor" />
      <rect x="17.5" y="3" width="3.5" height="6" rx="0.9" fill="currentColor" />
      <rect x="3" y="15" width="3.5" height="6" rx="0.9" fill="currentColor" />
      <rect x="17.5" y="15" width="3.5" height="6" rx="0.9" fill="currentColor" />
      <line x1="6.5" y1="6" x2="17.5" y2="6" />
      <line x1="6.5" y1="18" x2="17.5" y2="18" />
      <line x1="12" y1="6" x2="12" y2="18" />
      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
    </svg>
  );
}

export function CarSideIcon({ className = "w-5 h-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 16"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 10.5l1.2-2.6 4.2-1.1 4.2-3.4h7.4l4.1 3.3 5.2 1.1 1.7 1.8v2.2h-2.5" />
      <line x1="10.2" y1="11.8" x2="21.8" y2="11.8" />
      <line x1="2" y1="11.8" x2="4.4" y2="11.8" />
      <circle cx="7.3" cy="11.8" r="2.4" />
      <circle cx="24.6" cy="11.8" r="2.4" />
    </svg>
  );
}

export function AxleDiagramDrawing({
  variant,
  className = "w-9 h-3.5",
}: {
  variant: "top" | "bottom";
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 56 20"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="4" y="3" width="5" height="14" rx="1.2" fill="currentColor" fillOpacity="0.22" />
      <rect x="47" y="3" width="5" height="14" rx="1.2" fill="currentColor" fillOpacity="0.22" />
      <line x1="9" y1="10" x2="47" y2="10" />
      {variant === "top" ? (
        <>
          <line x1="28" y1="4.5" x2="28" y2="15.5" />
          <circle cx="28" cy="10" r="2.4" fill="currentColor" />
        </>
      ) : (
        <>
          <rect x="23" y="6.5" width="10" height="7" rx="1.2" fill="currentColor" fillOpacity="0.28" />
          <line x1="16" y1="6.5" x2="16" y2="13.5" />
          <line x1="40" y1="6.5" x2="40" y2="13.5" />
        </>
      )}
    </svg>
  );
}

function CategoryFallbackSvg({ category }: { category: GarageCategory }) {
  const stroke = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.65,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  switch (category) {
    case "EXTERIOR":
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8 sm:w-10 sm:h-10" {...stroke} aria-hidden="true">
          <rect x="13" y="18" width="13" height="21" rx="2" />
          <line x1="13" y1="24" x2="26" y2="24" />
          <path d="M15 18v-3a4.5 4.5 0 0 1 9 0v3" />
          <rect x="17.5" y="9" width="4" height="3" rx="0.8" />
          <line x1="22.5" y1="10.5" x2="35" y2="6.5" strokeDasharray="1.5 2.5" />
          <line x1="22.5" y1="11" x2="38" y2="11" strokeDasharray="1.5 2.5" />
        </svg>
      );
    case "TUNING":
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8 sm:w-10 sm:h-10" {...stroke} aria-hidden="true">
          <rect x="19" y="8" width="10" height="3.5" rx="0.8" />
          <path d="M16.5 11.5h15v5l5.5 3-2.5 5v8.5l-2.5 2.5H17l-2.5-2.5V24.5L12 19.5l4.5-3z" />
          <circle cx="19" cy="21" r="2.6" />
          <circle cx="29" cy="21" r="2.6" />
          <circle cx="24" cy="30.5" r="3.6" />
        </svg>
      );
    case "GEARBOX":
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8 sm:w-10 sm:h-10" {...stroke} aria-hidden="true">
          <circle cx="18.5" cy="29" r="5.5" />
          <circle cx="18.5" cy="29" r="2" />
          <circle cx="31" cy="17.5" r="4.4" />
          <circle cx="31" cy="17.5" r="1.5" />
        </svg>
      );
    case "SUSPENSION":
      return <SuspensionCoilDrawing className="w-8 h-8 sm:w-10 sm:h-10" />;
    case "COG":
      return (
        <svg viewBox="0 0 48 48" className="w-8 h-8 sm:w-10 sm:h-10" {...stroke} aria-hidden="true">
          <path d="M8 29v-4.5l3-3.5 3.5-5.5h12l3.5 5.5 3 3.5V29H8z" />
          <line x1="40" y1="13" x2="40" y2="35" />
          <polyline points="36.5,16.5 40,13 43.5,16.5" />
          <polyline points="36.5,31.5 40,35 43.5,31.5" />
        </svg>
      );
  }
}

export function CategoryDrawing({
  category,
  active = false,
}: {
  category: GarageCategory;
  active?: boolean;
}) {
  const meta = CATEGORY_ART_MAP[category];
  const artUrl = useWorkshopTabArtwork(meta.key);
  const [failed, setFailed] = useState(false);

  if (artUrl && !failed) {
    return (
      <span className="flex h-10 sm:h-12 [@media(max-height:460px)]:h-8 items-end justify-center">
        <img
          src={artUrl}
          alt={meta.alt}
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`${meta.sizeClass} object-contain select-none transition-transform duration-150 ${
            active
              ? "scale-[1.06] drop-shadow-[0_3px_10px_rgba(74,222,128,0.45)]"
              : "brightness-[0.96] group-hover:scale-[1.05] group-hover:brightness-105 drop-shadow-[0_3px_8px_rgba(0,0,0,0.92)]"
          }`}
        />
      </span>
    );
  }

  return (
    <span className="flex h-10 sm:h-12 [@media(max-height:460px)]:h-8 items-end justify-center">
      <CategoryFallbackSvg category={category} />
    </span>
  );
}

const CATEGORIES: GarageCategory[] = [
  "EXTERIOR",
  "TUNING",
  "GEARBOX",
  "SUSPENSION",
  "COG",
];

export const GarageHudOverlay: React.FC<GarageHudOverlayProps> = ({
  specs,
  activeCategory = "TUNING",
  onSelectCategory,
}) => {
  const [selected, setSelected] = useState<GarageCategory>(activeCategory);

  const handleSelect = (cat: GarageCategory) => {
    setSelected(cat);
    onSelectCategory?.(cat);
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none overflow-hidden">
      {/* Right-Side Horsepower & Vehicle Specifications Card */}
      <aside className="absolute top-10 sm:top-12 right-2 sm:right-4 w-[158px] sm:w-[196px] max-h-[calc(100vh-124px)] overflow-y-auto no-scrollbar rounded-[6px] bg-[#141c26]/90 border border-white/25 px-2.5 py-1.5 sm:px-3 sm:py-2 text-white shadow-[0_12px_30px_rgba(0,0,0,0.68)] pointer-events-auto">
        <h2 className="font-display text-[10px] sm:text-[12px] font-extrabold tracking-[0.06em] uppercase text-center border-b border-white/20 pb-1 mb-1.5 leading-none">
          VEHICLE SPECIFICATIONS
        </h2>

        <dl className="space-y-[2px] sm:space-y-[3px] font-display text-[9px] sm:text-[10.5px] font-bold uppercase tracking-[0.03em] leading-[1.2] tabular-nums">
          <div className="flex justify-end items-baseline gap-1">
            <dt className="text-[#facc15]">HP:</dt>
            <dd className="text-white">{specs.hp}HP ({specs.hpRpm})</dd>
          </div>
          <div className="flex justify-end items-baseline gap-1">
            <dt className="text-[#facc15]">TORQUE:</dt>
            <dd className="text-white">{specs.torqueNm}NM ({specs.torqueRange})</dd>
          </div>
          <div className="flex justify-end items-baseline gap-1">
            <dt className="text-[#facc15]">MAX RPM:</dt>
            <dd className="text-white">{specs.maxRpm}</dd>
          </div>
          <div className="flex justify-end items-baseline gap-1">
            <dt className="text-[#facc15]">TYRE:</dt>
            <dd className="text-white">{specs.tyre}</dd>
          </div>
          <div className="flex justify-end items-baseline gap-1">
            <dt className="text-[#facc15]">GEARS:</dt>
            <dd className="text-white">{specs.gears}</dd>
          </div>
          <div className="flex justify-end items-baseline gap-1">
            <dt className="text-[#facc15]">DC:</dt>
            <dd className="text-white">{specs.dc}</dd>
          </div>
          <div className="flex justify-end items-baseline gap-1">
            <dt className="text-[#facc15]">DRIVING WHEEL:</dt>
            <dd className="text-white">{specs.drivetrain}</dd>
          </div>
          <div className="flex justify-end items-baseline gap-1">
            <dt className="text-[#facc15]">BRAKE:</dt>
            <dd className="text-white">{specs.brake}</dd>
          </div>
          <div className="flex justify-end items-baseline gap-1">
            <dt className="text-[#facc15]">SHIFT TIME:</dt>
            <dd className="text-white">{specs.shiftTimeSec}S</dd>
          </div>
          <div className="flex justify-end items-baseline gap-1">
            <dt className="text-[#facc15]">ASPIRATION:</dt>
            <dd className="text-white whitespace-nowrap">{specs.aspiration}</dd>
          </div>
          <div className="flex justify-end items-baseline gap-1">
            <dt className="text-[#facc15]">CLASS:</dt>
            <dd className="text-white">{specs.carClass}</dd>
          </div>
          <div className="flex justify-end items-baseline gap-1">
            <dt className="text-[#facc15]">MILEAGE:</dt>
            <dd className="text-white">{specs.mileageKm}</dd>
          </div>
        </dl>

        {/* Axle & Suspension Status Diagrams */}
        <div className="mt-1.5 pt-1.5 border-t border-white/15 space-y-1 font-display text-[8.5px] sm:text-[10px] font-bold leading-none tabular-nums">
          <div className="flex items-center gap-1 text-white">
            <ChassisTopIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 text-white/95" />
            <span className="ml-auto">100%</span>
            <AxleDiagramDrawing variant="top" className="w-7 h-3 sm:w-8 sm:h-3.5 shrink-0" />
            <span>100%</span>
          </div>
          <div className="flex items-center gap-1 text-[#4ade80]">
            <CarSideIcon className="w-4 h-3 sm:w-5 sm:h-3.5 shrink-0 text-[#4ade80]" />
            <span className="ml-auto">100%</span>
            <AxleDiagramDrawing variant="bottom" className="w-7 h-3 sm:w-8 sm:h-3.5 shrink-0" />
            <span>100%</span>
          </div>
        </div>
      </aside>

      {/* Seamless floor scrim for crisp label contrast without any bar box */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 sm:h-24 bg-gradient-to-t from-black/60 via-black/18 to-transparent" />

      {/* Five Bottom Floating Category Buttons */}
      <nav
        aria-label="Car upgrade categories"
        className="absolute bottom-1.5 sm:bottom-2.5 left-0 right-0 max-w-4xl mx-auto px-3 flex items-end justify-around pointer-events-auto"
      >
        {CATEGORIES.map((category) => {
          const isActive = selected === category;
          return (
            <button
              key={category}
              type="button"
              onClick={() => handleSelect(category)}
              className="group relative flex flex-col items-center gap-0.5 sm:gap-1 px-2.5 py-0.5 bg-transparent border-0 outline-none cursor-pointer transition-transform active:scale-95"
            >
              {isActive && (
                <>
                  <span className="pointer-events-none absolute inset-x-0 -bottom-1 h-14 bg-[radial-gradient(ellipse_at_bottom,rgba(74,222,128,0.34),rgba(74,222,128,0.08)_55%,transparent_78%)]" />
                  <span className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 w-16 sm:w-20 h-[2px] bg-gradient-to-r from-transparent via-[#4ade80] to-transparent" />
                </>
              )}

              <span className="relative z-10 text-white">
                <CategoryDrawing category={category} active={isActive} />
              </span>

              <span
                className={`relative z-10 font-display text-[9.5px] sm:text-[11px] font-extrabold tracking-[0.08em] uppercase whitespace-nowrap [text-shadow:0_2px_6px_rgba(0,0,0,0.98)] ${
                  isActive ? "text-white" : "text-white/90 group-hover:text-white"
                }`}
              >
                {category}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
