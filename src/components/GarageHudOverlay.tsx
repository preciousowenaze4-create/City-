import React, { useState } from "react";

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
    >
      {/* Top strut mount & piston rod */}
      <line x1="17" y1="7" x2="31" y2="7" />
      <line x1="24" y1="7" x2="24" y2="13" />
      <rect x="20" y="13" width="8" height="4" rx="1" />

      {/* Tight coilover spring turns */}
      <path d="M18 18.5c4-1.5 8-1.5 12 0" />
      <path d="M18 22c4-1.5 8-1.5 12 0" />
      <path d="M18 25.5c4-1.5 8-1.5 12 0" />
      <path d="M18 29c4-1.5 8-1.5 12 0" />

      {/* Lower shock body & clevis mount */}
      <rect x="20.5" y="29" width="7" height="9" rx="1" />
      <path d="M21 38v3.5a2.5 2.5 0 0 0 6 0V38" />
    </svg>
  );
}

export function AxleDiagramDrawing({
  variant,
  className = "w-10 h-4",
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
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Left & right wheel blocks */}
      <rect x="4" y="4" width="4" height="12" rx="1.2" />
      <rect x="48" y="4" width="4" height="12" rx="1.2" />

      {/* Axle bar & center differential/hub */}
      <line x1="8" y1="10" x2="48" y2="10" />
      {variant === "top" ? (
        <>
          <line x1="28" y1="5" x2="28" y2="15" />
          <circle cx="28" cy="10" r="2.2" />
        </>
      ) : (
        <>
          <rect x="24" y="7" width="8" height="6" rx="1" />
          <line x1="16" y1="7" x2="16" y2="13" />
          <line x1="40" y1="7" x2="40" y2="13" />
        </>
      )}
    </svg>
  );
}

export function CategoryDrawing({ category }: { category: GarageCategory }) {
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
        <svg viewBox="0 0 48 48" className="w-9 h-9 sm:w-10 sm:h-10" {...stroke}>
          <rect x="13" y="18" width="13" height="21" rx="2" />
          <line x1="13" y1="24" x2="26" y2="24" />
          <line x1="13" y1="34" x2="26" y2="34" />
          <path d="M15 18v-3a4.5 4.5 0 0 1 9 0v3" />
          <rect x="17.5" y="9" width="4" height="3" rx="0.8" />
          <line x1="22.5" y1="10.5" x2="35" y2="6.5" strokeDasharray="1.5 2.5" />
          <line x1="22.5" y1="11" x2="38" y2="11" strokeDasharray="1.5 2.5" />
          <line x1="22.5" y1="11.5" x2="35" y2="15.5" strokeDasharray="1.5 2.5" />
        </svg>
      );

    case "TUNING":
      return (
        <svg viewBox="0 0 48 48" className="w-9 h-9 sm:w-10 sm:h-10" {...stroke}>
          <rect x="19" y="8" width="10" height="3.5" rx="0.8" />
          <path d="M16.5 11.5h15v5l5.5 3-2.5 5v8.5l-2.5 2.5H17l-2.5-2.5V24.5L12 19.5l4.5-3z" />
          <circle cx="19" cy="21" r="2.6" />
          <circle cx="29" cy="21" r="2.6" />
          <circle cx="24" cy="30.5" r="3.6" />
          <line x1="16.5" y1="22" x2="20.5" y2="31" />
          <line x1="31.5" y1="22" x2="27.5" y2="31" />
        </svg>
      );

    case "GEARBOX":
      return (
        <svg viewBox="0 0 48 48" className="w-9 h-9 sm:w-10 sm:h-10" {...stroke}>
          <circle cx="18.5" cy="29" r="5.5" />
          <circle cx="18.5" cy="29" r="2" />
          <path d="M18.5 21v2.5M18.5 34.5V37M10.5 29H13M24 29h2.5M12.8 23.3l1.8 1.8M22.4 32.9l1.8 1.8M24.2 23.3l-1.8 1.8M14.6 32.9l-1.8 1.8" />
          <circle cx="31" cy="17.5" r="4.4" />
          <circle cx="31" cy="17.5" r="1.5" />
          <path d="M31 11v2M31 22v2M24.5 17.5h2M35.5 17.5h2M26.4 12.9l1.5 1.5M34.1 20.6l1.5 1.5M35.6 12.9l-1.5 1.5M27.9 20.6l-1.5 1.5" />
        </svg>
      );

    case "SUSPENSION":
      return <SuspensionCoilDrawing className="w-9 h-9 sm:w-10 sm:h-10" />;

    case "COG":
      return (
        <svg viewBox="0 0 48 48" className="w-9 h-9 sm:w-10 sm:h-10" {...stroke}>
          <path d="M8 29v-4.5l3-3.5 3.5-5.5h12l3.5 5.5 3 3.5V29H8z" />
          <line x1="13" y1="20" x2="27" y2="20" />
          <line x1="10.5" y1="24.5" x2="14.5" y2="24.5" />
          <line x1="25.5" y1="24.5" x2="29.5" y2="24.5" />
          <rect x="9.5" y="29" width="4" height="3" rx="0.8" />
          <rect x="26.5" y="29" width="4" height="3" rx="0.8" />
          {/* Vertical COG height arrow */}
          <line x1="40" y1="13" x2="40" y2="35" />
          <polyline points="36.5,16.5 40,13 43.5,16.5" />
          <polyline points="36.5,31.5 40,35 43.5,31.5" />
        </svg>
      );
  }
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
      <aside className="absolute top-12 sm:top-14 right-2.5 sm:right-5 w-[198px] sm:w-[236px] max-h-[calc(100vh-145px)] overflow-y-auto rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 px-3 py-2.5 text-white shadow-2xl pointer-events-auto">
        <h2 className="text-[10px] sm:text-[11px] font-extrabold tracking-wider uppercase text-center border-b border-white/15 pb-1.5 mb-2">
          VEHICLE SPECIFICATIONS
        </h2>

        <dl className="space-y-1 text-[9.5px] sm:text-[10.5px] font-bold uppercase tracking-wide leading-tight">
          <div className="flex justify-between gap-2">
            <dt className="text-slate-300">HP:</dt>
            <dd className="text-amber-300">
              {specs.hp}HP ({specs.hpRpm})
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-300">TORQUE:</dt>
            <dd className="text-amber-300">
              {specs.torqueNm}NM ({specs.torqueRange})
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-300">MAX RPM:</dt>
            <dd>{specs.maxRpm}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-300">TYRE:</dt>
            <dd>{specs.tyre}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-300">GEARS:</dt>
            <dd>{specs.gears}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-300">DC:</dt>
            <dd>{specs.dc}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-300">DRIVING WHEEL:</dt>
            <dd>{specs.drivetrain}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-300">BRAKE:</dt>
            <dd>{specs.brake}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-300">SHIFT TIME:</dt>
            <dd>{specs.shiftTimeSec}S</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-300">ASPIRATION:</dt>
            <dd>{specs.aspiration}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-300">CLASS:</dt>
            <dd>{specs.carClass}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-300">MILEAGE:</dt>
            <dd>{specs.mileageKm}</dd>
          </div>
        </dl>

        {/* Axle & Suspension Status Diagrams */}
        <div className="mt-2 pt-1.5 border-t border-white/10 space-y-1 text-[9px] sm:text-[10px] font-bold">
          <div className="flex items-center justify-between">
            <span>100%</span>
            <AxleDiagramDrawing variant="top" />
            <span>100%</span>
          </div>
          <div className="flex items-center justify-between text-emerald-400">
            <span>100%</span>
            <AxleDiagramDrawing variant="bottom" />
            <span>100%</span>
          </div>
        </div>
      </aside>

      {/* Five Bottom Floating Category Buttons (No Dark Bar Behind Them) */}
      <nav
        aria-label="Car upgrade categories"
        className="absolute bottom-2 sm:bottom-3 left-0 right-0 max-w-4xl mx-auto px-3 flex items-end justify-around pointer-events-auto"
      >
        {CATEGORIES.map((category) => {
          const isActive = selected === category;
          return (
            <button
              key={category}
              type="button"
              onClick={() => handleSelect(category)}
              className="group relative flex flex-col items-center gap-1 px-2 py-0.5 bg-transparent border-0 outline-none cursor-pointer transition-transform active:scale-95"
            >
              {isActive && (
                <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-20 h-2.5 rounded-full bg-emerald-400/50 blur-md pointer-events-none" />
              )}

              <span className="relative z-10 text-white group-hover:text-emerald-300 transition-colors">
                <CategoryDrawing category={category} />
              </span>

              <span className="relative z-10 text-[9.5px] sm:text-[11px] font-extrabold tracking-widest uppercase whitespace-nowrap">
                {category}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
