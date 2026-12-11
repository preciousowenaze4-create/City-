import React, { useRef, useState } from 'react';
import {
  ArrowUp,
  Compass,
  Footprints,
  Video,
  Wrench,
} from 'lucide-react';
import type { WorldStats } from '../world/OpenWorldEngine';
import type { TouchControlInput } from '../world/openWorldActors';

interface TouchDriveHudProps {
  stats: WorldStats;
  onTouchChange: (next: Partial<TouchControlInput>) => void;
  onToggleFreeCam: () => void;
  onReturnToGarage: () => void;
}

export const TouchDriveHud: React.FC<TouchDriveHudProps> = ({
  stats,
  onTouchChange,
  onToggleFreeCam,
  onReturnToGarage,
}) => {
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerIdRef = useRef<number | null>(null);
  const [knobPos, setKnobPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = Math.max(24, rect.width * 0.38);
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnobPos({ x: dx, y: dy });
    const nx = dx / maxR;
    const ny = -dy / maxR;
    onTouchChange({
      moveX: nx,
      moveY: ny,
      sprint: Math.hypot(nx, ny) > 0.78,
    });
  };

  const resetJoystick = () => {
    joyPointerIdRef.current = null;
    setKnobPos({ x: 0, y: 0 });
    onTouchChange({
      moveX: 0,
      moveY: 0,
      sprint: false,
    });
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Top-Center Street / District Location Pill */}
      <div className="pointer-events-none fixed top-3 left-1/2 -translate-x-1/2 pt-safe hidden sm:flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-900/85 px-3.5 py-1.5 shadow-lg">
        <Compass className="h-3.5 w-3.5 text-sky-400" />
        <span className="max-w-[220px] truncate text-xs font-semibold tracking-wide text-white">
          {stats.currentArea}
        </span>
      </div>

      {/* Top-Right Compact Controls: Free Cam / Play Toggle, Return to Garage */}
      <div className="pointer-events-auto fixed top-3 right-3 pt-safe sm:top-4 sm:right-4 flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleFreeCam}
          className={`flex items-center gap-1.5 rounded border px-2.5 py-2 font-display text-[11px] font-bold tracking-wider uppercase shadow-md transition-transform active:scale-95 ${
            stats.freeCam
              ? 'border-sky-400 bg-sky-500 text-slate-950'
              : 'border-white/20 bg-slate-900/85 text-white hover:bg-slate-800'
          }`}
        >
          {stats.freeCam ? (
            <Footprints className="h-3.5 w-3.5" />
          ) : (
            <Video className="h-3.5 w-3.5 text-emerald-400" />
          )}
          <span>{stats.freeCam ? 'Play' : 'Cam'}</span>
        </button>

        <button
          type="button"
          onClick={onReturnToGarage}
          className="flex items-center gap-1.5 rounded border border-white/20 bg-slate-900/85 px-2.5 py-2 font-display text-[11px] font-bold tracking-wider uppercase text-white shadow-md transition-transform hover:bg-slate-800 active:scale-95"
        >
          <Wrench className="h-3.5 w-3.5 text-amber-400" />
          <span>Garage</span>
        </button>
      </div>

      {/* Play Mode Touch Controls (hidden during Free Cam) */}
      {!stats.freeCam && (
        <>
          {/* Bottom-Left Virtual Thumb Stick */}
          <div className="pointer-events-auto fixed bottom-4 left-4 pb-safe sm:bottom-6 sm:left-6">
            <div
              ref={joyBaseRef}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                joyPointerIdRef.current = e.pointerId;
                updateJoystick(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (joyPointerIdRef.current !== e.pointerId) return;
                e.stopPropagation();
                updateJoystick(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                if (joyPointerIdRef.current !== e.pointerId) return;
                e.stopPropagation();
                resetJoystick();
              }}
              onPointerCancel={(e) => {
                if (joyPointerIdRef.current !== e.pointerId) return;
                e.stopPropagation();
                resetJoystick();
              }}
              className="relative flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center rounded-full border-2 border-white/30 bg-slate-950/45 touch-none"
            >
              <div
                style={{
                  transform: `translate3d(${knobPos.x}px, ${knobPos.y}px, 0)`,
                }}
                className="h-12 w-12 rounded-full border-2 border-white/80 bg-white/30 shadow-lg"
              />
            </div>
          </div>

          {/* Bottom-Right Jump Button */}
          <div className="pointer-events-auto fixed right-4 bottom-4 pb-safe sm:right-6 sm:bottom-6 flex items-end gap-2.5">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                onTouchChange({ jump: true });
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onTouchChange({ jump: false });
              }}
              onPointerCancel={() => onTouchChange({ jump: false })}
              className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-white/30 bg-slate-900/80 text-white shadow-lg active:scale-95 touch-none"
              aria-label="Jump"
            >
              <ArrowUp className="h-6 w-6" />
            </button>
          </div>
        </>
      )}
    </div>
  );
};
