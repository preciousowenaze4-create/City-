import React, { useEffect, useRef, useState } from 'react';
import type { GearMode } from '../world/vehicleCapabilities';

interface GearShifterWidgetProps {
  automatic: boolean;
  gear: GearMode;
  manualGear: number;
  maxGears?: number;
  darkButtons?: boolean;
  onSelectGear: (gear: GearMode, manualGear?: number, notice?: string) => void;
}

const AUTO_SLOTS: readonly GearMode[] = ['P', 'R', 'N', 'D'];

interface GateNode {
  id: '1' | '2' | '3' | '4' | '5' | '6' | 'N' | 'R';
  x: number;
  y: number;
  gear: GearMode;
  manualGear?: number;
  radius: number;
}

// Coordinate space: 220 x 148 SVG/Gate anchored cleanly on the right side
const H_GATE_WIDTH = 220;
const H_GATE_HEIGHT = 148;
const H_GATE_NODES: readonly GateNode[] = [
  { id: '1', x: 28, y: 24, gear: 'M', manualGear: 1, radius: 15 },
  { id: '2', x: 28, y: 124, gear: 'M', manualGear: 2, radius: 15 },
  { id: '3', x: 84, y: 24, gear: 'M', manualGear: 3, radius: 15 },
  { id: 'N', x: 84, y: 74, gear: 'N', radius: 22 },
  { id: '4', x: 84, y: 124, gear: 'M', manualGear: 4, radius: 15 },
  { id: '5', x: 140, y: 24, gear: 'M', manualGear: 5, radius: 15 },
  { id: '6', x: 140, y: 124, gear: 'M', manualGear: 6, radius: 15 },
  { id: 'R', x: 192, y: 124, gear: 'R', radius: 15 },
];

export const GearShifterWidget: React.FC<GearShifterWidgetProps> = ({
  automatic,
  gear,
  manualGear,
  maxGears = 6,
  darkButtons = false,
  onSelectGear,
}) => {
  // Sequential +/- mode when in Automatic settings (activated by swiping left from P-R-N-D onto M)
  const [seqManualMode, setSeqManualMode] = useState(false);
  const [autoDragging, setAutoDragging] = useState(false);
  const [hoverAutoSlot, setHoverAutoSlot] = useState<GearMode | 'M' | null>(null);

  // H-Pattern Gate expanded state when automatic === false
  const [gateOpen, setGateOpen] = useState(false);
  const [hoverGateId, setHoverGateId] = useState<GateNode['id'] | null>(null);

  const autoColRef = useRef<HTMLDivElement | null>(null);
  const autoPointerIdRef = useRef<number | null>(null);
  const autoStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const enteredSeqDuringDragRef = useRef(false);

  const seqMRef = useRef<HTMLButtonElement | null>(null);
  const seqPointerIdRef = useRef<number | null>(null);
  const seqStartXRef = useRef(0);

  const gateContainerRef = useRef<HTMLDivElement | null>(null);
  const gatePointerIdRef = useRef<number | null>(null);
  const gateStartRef = useRef<{ x: number; y: number; moved: boolean }>({
    x: 0,
    y: 0,
    moved: false,
  });

  // Reset sub-modes cleanly when switching between Automatic & H-Pattern Manual in settings
  useEffect(() => {
    setAutoDragging(false);
    setHoverAutoSlot(null);
    setGateOpen(false);
    setHoverGateId(null);
    autoPointerIdRef.current = null;
    seqPointerIdRef.current = null;
    gatePointerIdRef.current = null;
    if (!automatic) {
      setSeqManualMode(false);
    }
  }, [automatic]);

  const baseCircleSurface = darkButtons
    ? 'bg-black/55 border-white/85 text-white'
    : 'bg-transparent border-white/85 text-white';

  const activeCircleGlow =
    'border-sky-300 text-white shadow-[0_0_16px_rgba(56,189,248,0.95)] ring-2 ring-sky-300/70 scale-110';

  const textShadowClass = 'drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]';

  // =========================================================================
  // PART 2B: H-PATTERN MANUAL SHIFTER (automatic === false)
  // =========================================================================
  if (!automatic) {
    const currentHLabel: GateNode['id'] =
      gear === 'R'
        ? 'R'
        : gear === 'M'
          ? (String(Math.max(1, Math.min(6, manualGear))) as GateNode['id'])
          : 'N';

    const findNearestGateNode = (clientX: number, clientY: number): GateNode['id'] | null => {
      const el = gateContainerRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return null;
      const gx = ((clientX - rect.left) / rect.width) * H_GATE_WIDTH;
      const gy = ((clientY - rect.top) / rect.height) * H_GATE_HEIGHT;

      let bestId: GateNode['id'] | null = null;
      let bestDist = Infinity;
      for (const node of H_GATE_NODES) {
        const d = Math.hypot(gx - node.x, gy - node.y);
        if (d < bestDist && d <= 44) {
          bestDist = d;
          bestId = node.id;
        }
      }
      return bestId;
    };

    const handleHRestPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      gatePointerIdRef.current = e.pointerId;
      gateStartRef.current = { x: e.clientX, y: e.clientY, moved: false };
      setGateOpen(true);
      setHoverGateId(currentHLabel);
    };

    const handleHRestPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
      if (gatePointerIdRef.current !== e.pointerId) return;
      e.stopPropagation();
      const distMoved = Math.hypot(
        e.clientX - gateStartRef.current.x,
        e.clientY - gateStartRef.current.y,
      );
      if (distMoved > 6) {
        gateStartRef.current.moved = true;
      }
      const hit = findNearestGateNode(e.clientX, e.clientY);
      if (hit) {
        setHoverGateId(hit);
      }
    };

    const handleHRestPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
      if (gatePointerIdRef.current !== e.pointerId) return;
      e.stopPropagation();
      gatePointerIdRef.current = null;

      const finalHit =
        findNearestGateNode(e.clientX, e.clientY) ?? hoverGateId ?? currentHLabel;
      const chosen = H_GATE_NODES.find((n) => n.id === finalHit);
      if (chosen) {
        if (chosen.gear === 'M') {
          onSelectGear('M', chosen.manualGear ?? 1, `Manual Gear ${chosen.manualGear ?? 1}`);
        } else if (chosen.gear === 'R') {
          onSelectGear('R', undefined, 'Reverse (R)');
        } else {
          onSelectGear('N', undefined, 'Neutral (N)');
        }
      }
      setGateOpen(false);
      setHoverGateId(null);
    };

    const stepHGate = (delta: 1 | -1) => {
      // Order: R <-> N <-> 1 <-> 2 <-> 3 <-> 4 <-> 5 <-> 6
      const clampedMax = Math.max(1, Math.min(6, maxGears));
      if (delta === 1) {
        if (gear === 'R') {
          onSelectGear('N', undefined, 'Neutral (N)');
        } else if (gear !== 'M') {
          onSelectGear('M', 1, 'Manual Gear 1');
        } else if (manualGear < clampedMax) {
          const next = manualGear + 1;
          onSelectGear('M', next, `Manual Gear ${next}`);
        }
      } else {
        if (gear === 'M') {
          if (manualGear > 1) {
            const next = manualGear - 1;
            onSelectGear('M', next, `Manual Gear ${next}`);
          } else {
            onSelectGear('N', undefined, 'Neutral (N)');
          }
        } else if (gear === 'N' || gear === 'P' || gear === 'D') {
          onSelectGear('R', undefined, 'Reverse (R)');
        }
      }
    };

    const displaySlot = hoverGateId ?? currentHLabel;

    return (
      <div className="relative flex items-center justify-end gap-1.5 sm:gap-2">
        {/* Expanded SVG H-Gate Track Overlay (anchored right-side) */}
        {gateOpen && (
          <div
            ref={gateContainerRef}
            className={`pointer-events-none absolute right-0 bottom-0 z-30 h-[132px] w-[198px] sm:h-[148px] sm:w-[220px] ${textShadowClass}`}
          >
            <svg
              viewBox={`0 0 ${H_GATE_WIDTH} ${H_GATE_HEIGHT}`}
              className="h-full w-full overflow-visible"
              fill="none"
            >
              {/* H-Pattern Tracks */}
              <line
                x1="28"
                y1="24"
                x2="28"
                y2="124"
                stroke="rgba(255,255,255,0.92)"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <line
                x1="84"
                y1="24"
                x2="84"
                y2="124"
                stroke="rgba(255,255,255,0.92)"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <line
                x1="140"
                y1="24"
                x2="140"
                y2="124"
                stroke="rgba(255,255,255,0.92)"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              {/* Horizontal Neutral crossbar + Curved R Dog-Leg */}
              <path
                d="M 28 74 L 174 74 Q 192 74 192 92 L 192 124"
                stroke="rgba(255,255,255,0.92)"
                strokeWidth="2.4"
                strokeLinecap="round"
              />

              {/* Gear Nodes */}
              {H_GATE_NODES.map((node) => {
                const isSelected = displaySlot === node.id;
                const fill = darkButtons
                  ? isSelected
                    ? 'rgba(14,165,233,0.42)'
                    : 'rgba(0,0,0,0.58)'
                  : isSelected
                    ? 'rgba(56,189,248,0.28)'
                    : 'rgba(15,23,42,0.12)';
                return (
                  <g key={node.id}>
                    {isSelected && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={node.radius + 4}
                        stroke="rgba(56,189,248,0.75)"
                        strokeWidth="2"
                      />
                    )}
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={node.radius}
                      fill={fill}
                      stroke={isSelected ? '#38bdf8' : 'rgba(255,255,255,0.95)'}
                      strokeWidth={node.id === 'N' ? '2.8' : '2.2'}
                    />
                    <text
                      x={node.x}
                      y={node.y + (node.id === 'N' ? 7 : 5)}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={node.id === 'N' ? '20' : '14'}
                      fontWeight="800"
                      fontFamily="system-ui, sans-serif"
                    >
                      {node.id}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}

        {/* Quick Multi-Touch +/- Paddles beside H-Gate so you can shift Gears 1-6 while holding gas */}
        {!gateOpen && (
          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              aria-label="Quick shift up"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                stepHGate(1);
              }}
              className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full border-2 font-display text-sm sm:text-base font-black transition-transform active:scale-90 touch-none ${textShadowClass} ${baseCircleSurface} hover:border-sky-300`}
            >
              +
            </button>
            <button
              type="button"
              aria-label="Quick shift down"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                stepHGate(-1);
              }}
              className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full border-2 font-display text-sm sm:text-base font-black transition-transform active:scale-90 touch-none ${textShadowClass} ${baseCircleSurface} hover:border-sky-300`}
            >
              -
            </button>
          </div>
        )}

        {/* Rest State Single White-Outlined Gear Circle (Image 6) */}
        <button
          type="button"
          aria-label={`H-pattern manual shifter, current gear ${currentHLabel}. Hold and drag to shift`}
          onPointerDown={handleHRestPointerDown}
          onPointerMove={handleHRestPointerMove}
          onPointerUp={handleHRestPointerUp}
          onPointerCancel={handleHRestPointerUp}
          onLostPointerCapture={handleHRestPointerUp}
          className={`flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full border-2 font-display text-lg sm:text-xl font-black transition-all touch-none ${textShadowClass} ${baseCircleSurface} ${
            gateOpen ? 'opacity-0 pointer-events-none' : 'opacity-100 hover:scale-105'
          }`}
        >
          {currentHLabel}
        </button>
      </div>
    );
  }

  // =========================================================================
  // PART 2A (COLLAPSED): SEQUENTIAL MANUAL (+/-) STACK (Image 5 left column)
  // =========================================================================
  if (seqManualMode) {
    const stepManual = (delta: 1 | -1) => {
      const next = Math.max(1, Math.min(maxGears, (gear === 'M' ? manualGear : 1) + delta));
      onSelectGear('M', next, `Manual Gear M${next}`);
    };

    const handleMPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      seqPointerIdRef.current = e.pointerId;
      seqStartXRef.current = e.clientX;
    };

    const handleMPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
      if (seqPointerIdRef.current !== e.pointerId) return;
      e.stopPropagation();
      const dx = e.clientX - seqStartXRef.current;
      if (dx > 34) {
        seqPointerIdRef.current = null;
        setSeqManualMode(false);
        onSelectGear('D', undefined, 'Automatic (D)');
      }
    };

    const handleMPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
      if (seqPointerIdRef.current !== e.pointerId) return;
      e.stopPropagation();
      seqPointerIdRef.current = null;
    };

    return (
      <div className="flex flex-col items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          aria-label="Shift up"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            stepManual(1);
          }}
          className={`flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-2 font-display text-lg font-black transition-transform active:scale-90 touch-none ${textShadowClass} ${baseCircleSurface} hover:border-sky-300`}
        >
          +
        </button>

        <button
          ref={seqMRef}
          type="button"
          aria-label="Manual mode M, swipe right to return to P R N D"
          onPointerDown={handleMPointerDown}
          onPointerMove={handleMPointerMove}
          onPointerUp={handleMPointerUp}
          onPointerCancel={handleMPointerUp}
          onLostPointerCapture={handleMPointerUp}
          className={`relative flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-2 font-display text-sm font-black transition-all touch-none ${textShadowClass} ${baseCircleSurface} ${activeCircleGlow}`}
        >
          <span>M</span>
          <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-sky-400 px-1 text-[9px] font-black text-slate-950 shadow">
            {gear === 'M' ? manualGear : 1}
          </span>
        </button>

        <button
          type="button"
          aria-label="Shift down"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            stepManual(-1);
          }}
          className={`flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-2 font-display text-xl font-black transition-transform active:scale-90 touch-none ${textShadowClass} ${baseCircleSurface} hover:border-sky-300`}
        >
          -
        </button>
      </div>
    );
  }

  // =========================================================================
  // PART 2A: AUTOMATIC P-R-N-D SWIPE COLUMN (Image 5 right column)
  // =========================================================================
  const handleAutoPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    autoPointerIdRef.current = e.pointerId;
    autoStartRef.current = { x: e.clientX, y: e.clientY };
    enteredSeqDuringDragRef.current = false;
    setAutoDragging(true);

    const rect = autoColRef.current?.getBoundingClientRect();
    if (rect && rect.height > 8) {
      const relY = Math.max(0, Math.min(0.999, (e.clientY - rect.top) / rect.height));
      const idx = Math.floor(relY * AUTO_SLOTS.length);
      const chosen = AUTO_SLOTS[idx] ?? 'D';
      setHoverAutoSlot(chosen);
      if (chosen !== gear) {
        onSelectGear(chosen, undefined, `Gear: ${chosen}`);
      }
    }
  };

  const handleAutoPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (autoPointerIdRef.current !== e.pointerId || enteredSeqDuringDragRef.current) return;
    e.stopPropagation();

    const dx = e.clientX - autoStartRef.current.x;
    const rect = autoColRef.current?.getBoundingClientRect();

    // Swiping left onto M engages Sequential Manual (+/-) and immediately collapses P-R-N-D
    if (dx < -34 || (rect && e.clientX < rect.left - 18)) {
      enteredSeqDuringDragRef.current = true;
      autoPointerIdRef.current = null;
      setAutoDragging(false);
      setHoverAutoSlot(null);
      setSeqManualMode(true);
      onSelectGear('M', Math.max(1, manualGear || 1), 'Manual Shift (M)');
      return;
    }

    if (rect && rect.height > 8) {
      const relY = Math.max(0, Math.min(0.999, (e.clientY - rect.top) / rect.height));
      const idx = Math.floor(relY * AUTO_SLOTS.length);
      const chosen = AUTO_SLOTS[idx] ?? 'D';
      if (chosen !== hoverAutoSlot) {
        setHoverAutoSlot(chosen);
      }
      if (chosen !== gear) {
        onSelectGear(chosen, undefined, `Gear: ${chosen}`);
      }
    }
  };

  const handleAutoPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (autoPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    autoPointerIdRef.current = null;
    setAutoDragging(false);
    setHoverAutoSlot(null);
  };

  const activeAutoSlot = hoverAutoSlot ?? (gear === 'M' ? 'D' : gear);

  return (
    <div className="relative flex items-end justify-end">
      {/* Swipe-Left Manual (M) Hint Target beside D while holding P-R-N-D */}
      {autoDragging && (
        <div
          className={`pointer-events-none mr-2.5 mb-0.5 flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-2 border-dashed border-sky-300/85 font-display text-sm font-black text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.6)] ${
            darkButtons ? 'bg-black/45' : 'bg-transparent'
          } ${textShadowClass}`}
        >
          M
        </div>
      )}

      <div
        ref={autoColRef}
        role="listbox"
        aria-label="Automatic gear shifter P R N D. Hold and drag vertically to shift, swipe left for manual M"
        onPointerDown={handleAutoPointerDown}
        onPointerMove={handleAutoPointerMove}
        onPointerUp={handleAutoPointerUp}
        onPointerCancel={handleAutoPointerUp}
        onLostPointerCapture={handleAutoPointerUp}
        className="flex flex-col items-center gap-1.5 sm:gap-2 touch-none select-none"
      >
        {AUTO_SLOTS.map((slot) => {
          const isCurrent = activeAutoSlot === slot;
          return (
            <div
              key={slot}
              className={`flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-2 font-display text-sm sm:text-base font-black transition-all ${textShadowClass} ${baseCircleSurface} ${
                isCurrent ? activeCircleGlow : 'opacity-90'
              }`}
            >
              {slot}
            </div>
          );
        })}
      </div>
    </div>
  );
};
