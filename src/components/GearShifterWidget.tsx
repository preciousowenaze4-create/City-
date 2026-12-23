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
  id: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | 'N' | 'R';
  x: number;
  y: number;
  gear: GearMode;
  manualGear?: number;
  radius: number;
}

const H_GATE_HEIGHT = 148;
function buildHGateLayout(maxGears: number): { width: number; nodes: GateNode[]; railXs: number[]; rX: number } {
  const cols = maxGears >= 7 ? 4 : 3;
  const spacing = cols === 4 ? 48 : 56;
  const startX = 24;
  const railXs: number[] = [];
  const nodes: GateNode[] = [];
  for (let c = 0; c < cols; c++) {
    const x = startX + c * spacing;
    railXs.push(x);
    const topGear = c * 2 + 1;
    const botGear = c * 2 + 2;
    if (topGear <= maxGears) {
      nodes.push({ id: String(topGear) as GateNode['id'], x, y: 24, gear: 'M', manualGear: topGear, radius: 14.5 });
    }
    if (botGear <= maxGears) {
      nodes.push({ id: String(botGear) as GateNode['id'], x, y: 124, gear: 'M', manualGear: botGear, radius: 14.5 });
    }
  }
  const midX = railXs[1] ?? startX;
  nodes.push({ id: 'N', x: midX, y: 74, gear: 'N', radius: 21 });
  const rX = railXs[railXs.length - 1] + spacing;
  nodes.push({ id: 'R', x: rX, y: 124, gear: 'R', radius: 14.5 });
  return { width: rX + 26, nodes, railXs, rX };
}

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
  const autoStartSlotRef = useRef<GearMode>('D');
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
    const safeMaxGears = Math.max(5, Math.min(8, maxGears));
    const layout = buildHGateLayout(safeMaxGears);
    const currentHLabel: GateNode['id'] =
      gear === 'R'
        ? 'R'
        : gear === 'M'
          ? (String(Math.max(1, Math.min(safeMaxGears, manualGear))) as GateNode['id'])
          : 'N';

    const findNearestGateNode = (clientX: number, clientY: number): GateNode['id'] | null => {
      const el = gateContainerRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return null;
      const gx = ((clientX - rect.left) / rect.width) * layout.width;
      const gy = ((clientY - rect.top) / rect.height) * H_GATE_HEIGHT;

      let bestId: GateNode['id'] | null = null;
      let bestDist = Infinity;
      for (const node of layout.nodes) {
        const d = Math.hypot(gx - node.x, gy - node.y);
        if (d < bestDist && d <= 44) {
          bestDist = d;
          bestId = node.id;
        }
      }
      return bestId;
    };

    const handleHRestPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore on browsers where pointer capture is unavailable
      }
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
      const chosen = layout.nodes.find((n) => n.id === finalHit);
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

    const displaySlot = hoverGateId ?? currentHLabel;

    return (
      <div className="relative flex items-center justify-end">
        {/* Expanded SVG H-Gate Track Overlay (anchored right-side) */}
        {gateOpen && (
          <div
            ref={gateContainerRef}
            className={`pointer-events-none absolute right-0 bottom-0 z-30 h-[132px] sm:h-[148px] ${
              safeMaxGears >= 7 ? 'w-[228px] sm:w-[254px]' : 'w-[198px] sm:w-[220px]'
            } ${textShadowClass}`}
          >
            <svg
              viewBox={`0 0 ${layout.width} ${H_GATE_HEIGHT}`}
              className="h-full w-full overflow-visible"
              fill="none"
            >
              {/* H-Pattern Tracks */}
              {layout.railXs.map((rx) => (
                <line
                  key={rx}
                  x1={rx}
                  y1="24"
                  x2={rx}
                  y2="124"
                  stroke="rgba(255,255,255,0.92)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              ))}
              {/* Horizontal Neutral crossbar + Curved R Dog-Leg */}
              <path
                d={`M ${layout.railXs[0]} 74 L ${layout.rX - 18} 74 Q ${layout.rX} 74 ${layout.rX} 92 L ${layout.rX} 124`}
                stroke="rgba(255,255,255,0.92)"
                strokeWidth="2.4"
                strokeLinecap="round"
              />

              {/* Gear Nodes */}
              {layout.nodes.map((node) => {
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

        {/* Rest State Single White-Outlined Gear Circle (Image 6) */}
        <button
          type="button"
          aria-label={`H-pattern manual shifter, current gear ${currentHLabel}. Hold and drag to shift`}
          onPointerDown={handleHRestPointerDown}
          onPointerMove={handleHRestPointerMove}
          onPointerUp={handleHRestPointerUp}
          onPointerCancel={handleHRestPointerUp}
          onLostPointerCapture={handleHRestPointerUp}
          className={`flex h-10 w-10 tall-sm:h-12 tall-sm:w-12 items-center justify-center rounded-full border-2 font-display text-base tall-sm:text-xl font-black transition-all touch-none ${textShadowClass} ${baseCircleSurface} ${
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
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore on browsers where pointer capture is unavailable
      }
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
  // PART 2A: AUTOMATIC P-R-N-D SWIPE-TO-REVEAL SHIFTER (Car Parking style)
  // Rest state shows ONLY the active gear (e.g. D); holding & dragging reveals P/R/N/D.
  // =========================================================================
  const activeAutoSlot: GearMode = gear === 'M' ? 'D' : gear;
  const activeIndex = Math.max(0, AUTO_SLOTS.indexOf(activeAutoSlot));
  // Each slot occupies 44px step (36/40px button + 6/8px gap)
  const slotStepPx = 46;
  const computeSlotFromPointerY = (clientY: number): GearMode => {
    const rect = autoColRef.current?.getBoundingClientRect();
    if (!rect || rect.height < 8) return activeAutoSlot;
    const relY = Math.max(0, Math.min(0.999, (clientY - rect.top) / rect.height));
    const idx = Math.floor(relY * AUTO_SLOTS.length);
    return AUTO_SLOTS[idx] ?? 'D';
  };

  const handleAutoPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore on browsers where pointer capture is unavailable
    }
    autoPointerIdRef.current = e.pointerId;
    autoStartRef.current = { x: e.clientX, y: e.clientY };
    autoStartSlotRef.current = activeAutoSlot;
    enteredSeqDuringDragRef.current = false;
    setAutoDragging(true);
    setHoverAutoSlot(activeAutoSlot);
  };

  const handleAutoPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (autoPointerIdRef.current !== e.pointerId || enteredSeqDuringDragRef.current) return;
    e.stopPropagation();

    const dx = e.clientX - autoStartRef.current.x;
    const dy = e.clientY - autoStartRef.current.y;

    // Swiping left deliberately from D onto M engages Sequential Manual (+/-) and collapses P-R-N-D
    if (
      autoStartSlotRef.current === 'D' &&
      dx < -44 &&
      Math.abs(dx) > Math.abs(dy) * 1.4
    ) {
      enteredSeqDuringDragRef.current = true;
      autoPointerIdRef.current = null;
      setAutoDragging(false);
      setHoverAutoSlot(null);
      setSeqManualMode(true);
      onSelectGear('M', Math.max(1, manualGear || 1), 'Manual Shift (M)');
      return;
    }

    const chosen = computeSlotFromPointerY(e.clientY);
    if (chosen !== hoverAutoSlot) {
      setHoverAutoSlot(chosen);
    }
    if (chosen !== gear) {
      onSelectGear(chosen, undefined, `Gear: ${chosen}`);
    }
  };

  const handleAutoPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (autoPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    const distMoved = Math.hypot(
      e.clientX - autoStartRef.current.x,
      e.clientY - autoStartRef.current.y,
    );
    if (distMoved > 6 && !enteredSeqDuringDragRef.current) {
      const chosen = computeSlotFromPointerY(e.clientY);
      if (chosen !== gear) {
        onSelectGear(chosen, undefined, `Gear: ${chosen}`);
      }
    }
    autoPointerIdRef.current = null;
    setAutoDragging(false);
    setHoverAutoSlot(null);
  };

  const displayAutoSlot = hoverAutoSlot ?? activeAutoSlot;
  // Anchor the expanded rail to the slot where the press began so it never jumps mid-drag
  const anchorSlot: GearMode = autoDragging ? autoStartSlotRef.current : activeAutoSlot;
  const anchorIndex = Math.max(0, AUTO_SLOTS.indexOf(anchorSlot));
  const bottomOffsetPx = -(AUTO_SLOTS.length - 1 - anchorIndex) * slotStepPx;

  return (
    <div
      className="relative flex h-10 w-10 tall-sm:h-12 tall-sm:w-12 items-center justify-end touch-none select-none"
      onPointerDown={handleAutoPointerDown}
      onPointerMove={handleAutoPointerMove}
      onPointerUp={handleAutoPointerUp}
      onPointerCancel={handleAutoPointerUp}
      onLostPointerCapture={handleAutoPointerUp}
      role="listbox"
      aria-label={`Gear shifter, current gear ${activeAutoSlot}. Hold and drag vertically to shift P R N D, swipe left for manual M`}
    >
      {/* Collapsed rest state: ONLY the active gear button is visible */}
      {!autoDragging && (
        <div
          className={`flex h-10 w-10 tall-sm:h-12 tall-sm:w-12 items-center justify-center rounded-full border-2 font-display text-base tall-sm:text-xl font-black transition-all ${textShadowClass} ${baseCircleSurface} ${activeCircleGlow}`}
        >
          {activeAutoSlot}
        </div>
      )}

      {/* Expanded drag state: reveal P-R-N-D rail + optional M swipe-left target */}
      {autoDragging && (
        <div
          className="pointer-events-none absolute right-0 z-30 flex items-end justify-end"
          style={{ bottom: `${Math.min(0, bottomOffsetPx)}px` }}
        >
          <div
            className={`mr-2.5 mb-0.5 flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-2 border-dashed border-sky-300/85 font-display text-sm font-black text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.6)] ${
              darkButtons ? 'bg-black/45' : 'bg-slate-950/30'
            } ${textShadowClass}`}
          >
            M
          </div>

          <div
            ref={autoColRef}
            className="flex flex-col items-center gap-1.5 sm:gap-2 rounded-full border border-white/25 bg-slate-950/55 p-1 shadow-2xl"
          >
            {AUTO_SLOTS.map((slot) => {
              const isCurrent = displayAutoSlot === slot;
              return (
                <div
                  key={slot}
                  className={`flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-2 font-display text-sm sm:text-base font-black transition-all ${textShadowClass} ${baseCircleSurface} ${
                    isCurrent ? activeCircleGlow : 'opacity-85'
                  }`}
                >
                  {slot}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
