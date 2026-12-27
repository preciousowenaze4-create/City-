import React, { useMemo } from 'react';
import { Monitor, RefreshCw, Smartphone, Wifi, X } from 'lucide-react';
import { generateQrMatrix } from '../world/tvQrMatrix';
import {
  buildTvPairingDeepLink,
  formatTvPairingCodeDisplay,
} from '../world/tvRemoteProtocol';
import type { TvRemoteState } from '../world/tvRemoteSession';

interface TvPairingScreenProps {
  pairingCode: string;
  remoteState: TvRemoteState;
  onRegenerateCode: () => void;
  onExitTvMode: () => void;
}

export const TvPairingScreen: React.FC<TvPairingScreenProps> = ({
  pairingCode,
  remoteState,
  onRegenerateCode,
  onExitTvMode,
}) => {
  const pairingUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://localhost:3000';
    return buildTvPairingDeepLink(origin, pairingCode);
  }, [pairingCode]);

  const qrMatrix = useMemo(() => generateQrMatrix(pairingUrl), [pairingUrl]);

  const qrPaths = useMemo(() => {
    const cells: string[] = [];
    const n = qrMatrix.size;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qrMatrix.modules[r][c]) {
          cells.push(`M${c},${r}h1v1h-1z`);
        }
      }
    }
    return cells.join('');
  }, [qrMatrix]);

  const statusText =
    remoteState.status === 'error'
      ? remoteState.errorMessage || 'Room unavailable. Check Wi-Fi connection.'
      : remoteState.peerConnected
        ? 'Phone paired! Launching TV screen...'
        : 'Ready on Wi-Fi · Waiting for your phone';

  return (
    <div
      data-testid="tv-pairing-screen"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#060a12]/90 p-3 sm:p-6 text-white select-none"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 30,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#060a12',
        color: '#ffffff',
        padding: 16,
      }}
    >
      <div
        className="relative w-full max-w-4xl max-h-[94dvh] overflow-y-auto rounded-3xl border border-sky-400/35 bg-gradient-to-br from-[#0b1322] via-[#09101d] to-[#060a12] p-4 sm:p-8 shadow-[0_28px_90px_rgba(0,0,0,0.85)]"
        style={{
          width: '100%',
          maxWidth: 896,
          backgroundColor: '#0b1322',
          border: '1px solid rgba(56,189,248,0.35)',
          borderRadius: 24,
        }}
      >
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 sm:pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-2xl border border-sky-400/40 bg-sky-500/15 text-sky-300">
              <Monitor className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div>
              <h1 className="font-display text-lg sm:text-2xl font-black tracking-wider uppercase text-white">
                SMART TV SCREEN MODE
              </h1>
              <p className="text-xs sm:text-sm text-slate-300">
                Scan this QR code with your phone or enter the TV code on your phone
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onExitTvMode}
            className="flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/8 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-bold uppercase tracking-wider text-slate-200 transition-colors hover:bg-white/15 hover:text-white active:scale-95"
          >
            <X className="h-4 w-4" />
            <span>Back to Garage</span>
          </button>
        </div>

        {/* Main 2-column pairing layout */}
        <div className="mt-4 sm:mt-6 grid grid-cols-1 items-center gap-4 sm:gap-6 md:grid-cols-[1.25fr_0.9fr]">
          {/* Left: Giant 6-digit code & steps */}
          <div className="flex flex-col gap-4">
            <div className="rounded-2xl border border-sky-400/35 bg-black/50 p-4 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-sky-300">
                  TV PAIRING CODE
                </span>
                <button
                  type="button"
                  onClick={onRegenerateCode}
                  aria-label="Generate new pairing code"
                  className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-2.5 py-1 text-[11px] font-bold text-slate-200 transition-colors hover:bg-white/15 active:scale-95"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>New Code</span>
                </button>
              </div>

              <div
                data-testid="tv-pairing-code-display"
                className="mt-2.5 text-center font-mono text-3xl sm:text-5xl md:text-6xl font-black tracking-[0.18em] whitespace-nowrap text-white tabular-nums [text-shadow:0_0_24px_rgba(56,189,248,0.45)]"
              >
                {formatTvPairingCodeDisplay(pairingCode)}
              </div>

              <div className="mt-3 flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold">
                <Wifi
                  className={`h-4 w-4 shrink-0 ${
                    remoteState.status === 'error'
                      ? 'text-red-400'
                      : remoteState.peerConnected
                        ? 'text-emerald-400'
                        : 'text-sky-400 animate-pulse'
                  }`}
                />
                <span
                  className={
                    remoteState.status === 'error'
                      ? 'text-red-300'
                      : remoteState.peerConnected
                        ? 'text-emerald-300'
                        : 'text-slate-200'
                  }
                >
                  {statusText}
                </span>
              </div>
            </div>

            {/* 3 Clear Steps */}
            <ol className="space-y-2 text-xs sm:text-sm text-slate-200">
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 sm:h-6 sm:w-6 shrink-0 items-center justify-center rounded-full bg-sky-500/25 border border-sky-400/50 font-mono text-[11px] sm:text-xs font-black text-sky-300">
                  1
                </span>
                <span>
                  Point your phone camera at the QR code on your TV, or open the Garage on your phone.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 sm:h-6 sm:w-6 shrink-0 items-center justify-center rounded-full bg-sky-500/25 border border-sky-400/50 font-mono text-[11px] sm:text-xs font-black text-sky-300">
                  2
                </span>
                <span>
                  Tap the <strong className="text-sky-300">TV</strong> button on the right side of your phone&apos;s Garage to scan or enter the code.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 sm:h-6 sm:w-6 shrink-0 items-center justify-center rounded-full bg-sky-500/25 border border-sky-400/50 font-mono text-[11px] sm:text-xs font-black text-sky-300">
                  3
                </span>
                <span>
                  Type <strong className="font-mono text-white">{pairingCode}</strong> into your phone — your TV goes fullscreen and your phone becomes the controller!
                </span>
              </li>
            </ol>
          </div>

          {/* Right: Crisp Scannable QR Card */}
          <div className="flex flex-col items-center justify-center rounded-2xl border border-white/15 bg-white/5 p-4 sm:p-6">
            <div className="rounded-2xl bg-white p-3 shadow-xl">
              <svg
                width="192"
                height="192"
                viewBox={`-2 -2 ${qrMatrix.size + 4} ${qrMatrix.size + 4}`}
                className="h-36 w-36 sm:h-48 sm:w-48"
                shapeRendering="crispEdges"
                role="img"
                aria-label={`QR code to pair phone with TV code ${pairingCode}`}
              >
                <rect
                  x={-2}
                  y={-2}
                  width={qrMatrix.size + 4}
                  height={qrMatrix.size + 4}
                  fill="#ffffff"
                />
                <path d={qrPaths} fill="#090d16" />
              </svg>
            </div>
            <div className="mt-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
              <Smartphone className="h-4 w-4 text-sky-400" />
              <span>Scan With Your Phone</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
