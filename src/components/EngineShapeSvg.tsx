import React from 'react';
import type { EngineLayoutShape } from '../world/garageVehicles';

interface EngineShapeSvgProps {
  layout: EngineLayoutShape;
  coverHex: string;
  accentHex: string;
  selected?: boolean;
}

/**
 * Distinct, layout-accurate silhouette artwork so each engine swap (I4, I6, V6, V8, V10, V12,
 * and EV Dual/Tri/Quad drive units) has an unmistakable shape matching the real powertrain.
 */
export const EngineShapeSvg: React.FC<EngineShapeSvgProps> = ({
  layout,
  coverHex,
  accentHex,
  selected = false,
}) => {
  const glow = selected ? accentHex : 'rgba(255,255,255,0.18)';

  if (layout === 'EV_DUAL' || layout === 'EV_TRI' || layout === 'EV_QUAD') {
    const count = layout === 'EV_QUAD' ? 4 : layout === 'EV_TRI' ? 3 : 2;
    const motors: Array<[number, number]> =
      count === 4
        ? [
            [24, 24],
            [56, 24],
            [24, 52],
            [56, 52],
          ]
        : count === 3
          ? [
              [40, 22],
              [22, 52],
              [58, 52],
            ]
          : [
              [26, 38],
              [54, 38],
            ];
    return (
      <svg
        viewBox="0 0 80 76"
        className="relative z-10 h-[56px] w-[62px] sm:h-[68px] sm:w-[74px] [@media(max-height:480px)]:h-[40px] [@media(max-height:480px)]:w-[44px] drop-shadow-[0_6px_10px_rgba(0,0,0,0.85)]"
        aria-hidden="true"
      >
        {/* Flat skateboard cooling chassis */}
        <rect
          x="10"
          y="12"
          width="60"
          height="52"
          rx="8"
          fill="#0f172a"
          stroke={glow}
          strokeWidth={selected ? '2' : '1.2'}
        />
        {/* High-voltage orange copper busbars */}
        <line x1="26" y1="24" x2="54" y2="52" stroke="#f97316" strokeWidth="3.2" strokeLinecap="round" opacity="0.9" />
        <line x1="54" y1="24" x2="26" y2="52" stroke="#f97316" strokeWidth="3.2" strokeLinecap="round" opacity="0.9" />
        {/* Electric drive motors */}
        {motors.map(([cx, cy], idx) => (
          <g key={idx}>
            <circle cx={cx} cy={cy} r="10.5" fill={coverHex} stroke="#cbd5e1" strokeWidth="1.6" />
            <circle cx={cx} cy={cy} r="5.5" fill="#1e293b" stroke={accentHex} strokeWidth="1.4" />
            <circle cx={cx} cy={cy} r="2" fill={accentHex} />
          </g>
        ))}
        {/* Center SiC Inverter */}
        <rect x="30" y="31" width="20" height="14" rx="2.5" fill="#334155" stroke={accentHex} strokeWidth="1.3" />
        <path d="M41 33.5L36.5 39H40L39 42.5L43.5 37H40L41 33.5Z" fill={accentHex} />
      </svg>
    );
  }

  if (layout === 'I4' || layout === 'I6') {
    const cyls = layout === 'I6' ? 6 : 4;
    const width = layout === 'I6' ? 64 : 48;
    const x0 = (80 - width) / 2;
    const gap = width / cyls;
    return (
      <svg
        viewBox="0 0 80 76"
        className="relative z-10 h-[56px] w-[62px] sm:h-[68px] sm:w-[74px] [@media(max-height:480px)]:h-[40px] [@media(max-height:480px)]:w-[44px] drop-shadow-[0_6px_10px_rgba(0,0,0,0.85)]"
        aria-hidden="true"
      >
        {/* Exhaust runners */}
        {Array.from({ length: cyls }).map((_, i) => {
          const cx = x0 + gap * (i + 0.5);
          return (
            <line
              key={`r-${i}`}
              x1={cx}
              y1="48"
              x2={cx}
              y2="61"
              stroke="#cbd5e1"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          );
        })}
        <rect x={x0 + 2} y="58" width={width - 4} height="5" rx="2.5" fill="#94a3b8" />
        {/* Intake runners */}
        {Array.from({ length: cyls }).map((_, i) => {
          const cx = x0 + gap * (i + 0.5);
          return (
            <line
              key={`in-${i}`}
              x1={cx}
              y1="15"
              x2={cx}
              y2="26"
              stroke="#64748b"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          );
        })}
        {/* Main inline engine block & valve cover */}
        <rect
          x={x0 - 2}
          y="24"
          width={width + 4}
          height="26"
          rx="4"
          fill="#1e293b"
          stroke={glow}
          strokeWidth={selected ? '2' : '1.2'}
        />
        <rect
          x={x0 + 1}
          y="27"
          width={width - 2}
          height="20"
          rx="3"
          fill={coverHex}
        />
        <rect x={x0 + 4} y="34" width={width - 8} height="4.5" rx="2" fill={accentHex} opacity="0.92" />
        {/* Individual coil packs / cylinders */}
        {Array.from({ length: cyls }).map((_, i) => {
          const cx = x0 + gap * (i + 0.5);
          return <circle key={`c-${i}`} cx={cx} cy="36.2" r="2.2" fill="#0f172a" />;
        })}
        {/* Front timing pulley */}
        <circle cx={x0 - 4} cy="37" r="4.5" fill="#475569" stroke="#cbd5e1" strokeWidth="1.2" />
      </svg>
    );
  }

  // V-Series engines: V6 (3/bank), V8 (4/bank), V10 (5/bank), V12 (6/bank)
  const perBank = layout === 'V12' ? 6 : layout === 'V10' ? 5 : layout === 'V8' ? 4 : 3;
  const blockW = layout === 'V12' ? 64 : layout === 'V10' ? 58 : layout === 'V8' ? 52 : 44;
  const x0 = (80 - blockW) / 2;
  const gap = blockW / perBank;

  return (
    <svg
      viewBox="0 0 80 76"
      className="relative z-10 h-[56px] w-[62px] sm:h-[68px] sm:w-[74px] [@media(max-height:480px)]:h-[40px] [@media(max-height:480px)]:w-[44px] drop-shadow-[0_6px_10px_rgba(0,0,0,0.85)]"
      aria-hidden="true"
    >
      {/* Aluminum valley crankcase */}
      <rect
        x={x0 - 1}
        y="17"
        width={blockW + 2}
        height="42"
        rx="5"
        fill="#1e293b"
        stroke={glow}
        strokeWidth={selected ? '2' : '1.2'}
      />
      {/* Upper V-bank cylinder head */}
      <rect x={x0 + 1} y="15" width={blockW - 2} height="15" rx="3" fill={coverHex} stroke="#94a3b8" strokeWidth="1" />
      {/* Lower V-bank cylinder head */}
      <rect x={x0 + 1} y="46" width={blockW - 2} height="15" rx="3" fill={coverHex} stroke="#94a3b8" strokeWidth="1" />
      {/* Center intake plenum / ITB / blower strip */}
      <rect x={x0 + 3} y="32" width={blockW - 6} height="12" rx="2.5" fill="#0f172a" stroke={accentHex} strokeWidth="1.2" />
      {/* Exact cylinder ports & velocity stacks per bank */}
      {Array.from({ length: perBank }).map((_, i) => {
        const cx = x0 + gap * (i + 0.5);
        return (
          <g key={`v-${i}`}>
            <rect x={cx - 2.3} y="20" width="4.6" height="5" rx="1" fill={accentHex} opacity="0.92" />
            <rect x={cx - 2.3} y="51" width="4.6" height="5" rx="1" fill={accentHex} opacity="0.92" />
            <circle cx={cx} cy="38" r={layout === 'V10' ? '2.4' : '1.8'} fill="#cbd5e1" />
          </g>
        );
      })}
      {/* Header stubs top/bottom */}
      {Array.from({ length: perBank }).map((_, i) => {
        const cx = x0 + gap * (i + 0.5);
        return (
          <g key={`h-${i}`}>
            <line x1={cx} y1="15" x2={cx} y2="9" stroke="#94a3b8" strokeWidth="2.4" strokeLinecap="round" />
            <line x1={cx} y1="61" x2={cx} y2="67" stroke="#94a3b8" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        );
      })}
      {/* Front serpentine pulley */}
      <circle cx={x0 - 3} cy="38" r="5" fill="#334155" stroke="#e2e8f0" strokeWidth="1.3" />
    </svg>
  );
};
