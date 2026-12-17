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

export function CategoryDrawing({ category }: { category: GarageCategory }) {
  const strokeProps = {
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    fill: "none",
  };

  switch (category) {
    case "EXTERIOR":
      return (
        <svg viewBox="0 0 48 48" className="w-10 h-10 sm:w-11 sm:h-11">
          <rect x="13" y="18" width="14" height="22" rx="2.5" {...strokeProps} />
          <path d="M13 24h14M13 35h14" {...strokeProps} />
          <path d="M15 18v-3a5 5 0 0 1 10 0v3" {...strokeProps} />
          <rect x="18" y="9" width="4" height="3" rx="0.8" {...strokeProps} />
          <path
            d="M23 10.5L36 6M23 11L39 11M23 11.5L36 16"
            {...strokeProps}
            strokeDasharray="1.5 2.5"
          />
          <circle cx="38" cy="8.5" r="0.8" fill="currentColor" />
          <circle cx="40" cy="13.5" r="0.8" fill="currentColor" />
        </svg>
      );

    case "TUNING":
      return (
        <svg viewBox="0 0 48 48" className="w-10 h-10 sm:w-11 sm:h-11">
          <path
            d="M17 11h14v5l6 3-3 6v9l-3 3H17l-3-3v-9l-3-6 6-3z"
            {...strokeProps}
          />
          <path d="M19 8h10v3H19zM22 8v3M26 8v3" {...strokeProps} />
          <circle cx="19" cy="21" r="3" {...strokeProps} />
          <circle cx="29" cy="21" r="3" {...strokeProps} />
          <circle cx="24" cy="31" r="4" {...strokeProps} />
          <path
            d="M16.3 22.3L20.3 32.5M31.7 22.3L27.7 32.5M19 18h10"
            {...strokeProps}
          />
          <circle cx="24" cy="31" r="1.2" fill="currentColor" />
        </svg>
      );

    case "GEARBOX":
      return (
        <svg viewBox="0 0 48 48" className="w-10 h-10 sm:w-11 sm:h-11">
          <circle cx="19" cy="29" r="6" {...strokeProps} />
          <circle cx="19" cy="29" r="2.2" {...strokeProps} />
          <path
            d="M19 20v2.5M19 35.5V38M10 29h2.5M25.5 29H28M12.6 22.6l1.8 1.8M23.6 33.6l1.8 1.8M25.4 22.6l-1.8 1.8M14.4 33.6l-1.8 1.8"
            {...strokeProps}
          />
          <circle cx="31" cy="18" r="4.8" {...strokeProps} />
          <circle cx="31" cy="18" r="1.8" {...strokeProps} />
          <path
            d="M31 10.5v2.2M31 23.3v2.2M23.5 18h2.2M36.3 18h2.2M25.7 12.7l1.6 1.6M34.7 21.7l1.6 1.6M36.3 12.7l-1.6 1.6M27.3 21.7l-1.6 1.6"
            {...strokeProps}
          />
        </svg>
      );

    case "SUSPENSION":
      return (
        <svg viewBox="0 0 48 48" className="w-10 h-10 sm:w-11 sm:h-11">
          <circle cx="24" cy="9" r="2.5" {...strokeProps} />
          <circle cx="24" cy="39" r="2.5" {...strokeProps} />
          <path d="M18 13h12M19 34h10" {...strokeProps} />
          <path d="M24 11.5v25" {...strokeProps} />
          <path
            d="M19 16l10 2.5-10 2.5 10 2.5-10 2.5 10 2.5-10 2.5"
            {...strokeProps}
          />
        </svg>
      );

    case "COG":
      return (
        <svg viewBox="0 0 48 48" className="w-10 h-10 sm:w-11 sm:h-11">
          <path
            d="M8 29v-5l3-4 4-6h12l4 6 3 4v5H8z"
            {...strokeProps}
          />
          <path d="M13 20h16M11 25h4M27 25h4" {...strokeProps} />
          <path d="M10 29v3h4v-3M28 29v3h4v-3" {...strokeProps} />
          <path
            d="M40 13v22M36.5 16.5L40 13l3.5 3.5M36.5 31.5L40 35l3.5-3.5"
            {...strokeProps}
          />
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
  audioEnabled = true,
  onToggleAudio,
}) => {
  const [selected, setSelected] = useState<GarageCategory>(activeCategory);

  const handleSelect = (cat: GarageCategory) => {
    setSelected(cat);
    onSelectCategory?.(cat);
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none flex flex-col justify-between p-4 sm:p-6">
      <div className="flex-1 flex items-center justify-between pt-10">
        {/* Left floating indicator & audio toggle */}
        <div className="flex items-center gap-3 pointer-events-auto">
          <div className="flex flex-col items-center gap-1">
            <span className="text-white/90 text-xs font-bold">^</span>
            <div className="w-11 h-11 rounded-full border-2 border-white/85 flex items-center justify-center text-white font-bold text-lg bg-black/20 backdrop-blur-[2px]">
              1
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleAudio}
            aria-label="Toggle engine audio"
            className="p-2 text-white hover:text-emerald-400 transition-colors drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]"
          >
            <svg viewBox="0 0 24 24" className="w-7 h-7" fill="currentColor">
              <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z" />
            </svg>
            {audioEnabled && (
              <span className="block w-2 h-2 rounded-full bg-emerald-400 mx-auto -mt-1 shadow-[0_0_8px_#34d399]" />
            )}
          </button>
        </div>

        {/* Right-side Vehicle Specifications card */}
        <aside className="w-56 sm:w-64 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 p-3.5 text-white shadow-2xl pointer-events-auto">
          <h2 className="text-[11px] font-extrabold tracking-wider uppercase text-white border-b border-white/15 pb-1.5 mb-2 text-center">
            VEHICLE SPECIFICATIONS
          </h2>
          <dl className="space-y-1 text-[11px] font-bold uppercase tracking-wide text-right">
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
              <dd className="text-white">{specs.maxRpm}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-300">TYRE:</dt>
              <dd className="text-white">{specs.tyre}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-300">GEARS:</dt>
              <dd className="text-white">{specs.gears}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-300">DC:</dt>
              <dd className="text-white">{specs.dc}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-300">DRIVING WHEEL:</dt>
              <dd className="text-white">{specs.drivetrain}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-300">BRAKE:</dt>
              <dd className="text-white">{specs.brake}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-300">SHIFT TIME:</dt>
              <dd className="text-white">{specs.shiftTimeSec}S</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-300">ASPIRATION:</dt>
              <dd className="text-white">{specs.aspiration}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-300">CLASS:</dt>
              <dd className="text-white">{specs.carClass}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-300">MILEAGE:</dt>
              <dd className="text-white">{specs.mileageKm}</dd>
            </div>
          </dl>

          <div className="mt-2.5 pt-2 border-t border-white/10 space-y-1.5 text-[10px] font-bold">
            <div className="flex items-center justify-between text-white">
              <span>100%</span>
              <span className="text-slate-300 tracking-widest">H━H</span>
              <span>100%</span>
            </div>
            <div className="flex items-center justify-between text-white">
              <span>100%</span>
              <span className="text-emerald-400 tracking-widest">H━H</span>
              <span>100%</span>
            </div>
          </div>
        </aside>
      </div>

      {/* Bottom Floating Category Bar — NO BLACK DASHBOARD BOX */}
      <nav
        aria-label="Car upgrade categories"
        className="w-full max-w-4xl mx-auto flex items-end justify-around pb-1 sm:pb-2 pointer-events-auto"
      >
        {CATEGORIES.map((category) => {
          const isActive = selected === category;
          return (
            <button
              key={category}
              type="button"
              onClick={() => handleSelect(category)}
              className="group relative flex flex-col items-center gap-1.5 px-2 py-1 bg-transparent border-0 outline-none cursor-pointer transition-transform active:scale-95"
            >
              {isActive && (
                <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-20 h-3 rounded-full bg-emerald-400/45 blur-md pointer-events-none" />
              )}

              <span className="relative z-10 text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] group-hover:text-emerald-300 transition-colors">
                <CategoryDrawing category={category} />
              </span>

              <span className="relative z-10 text-[10px] sm:text-xs font-extrabold tracking-widest uppercase text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                {category}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
