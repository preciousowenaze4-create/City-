import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, Keyboard, Loader2, QrCode, Tv, Wifi, X } from 'lucide-react';
import { getBrowserMobileEnvironment } from '../lib/pwaEnvironment';
import {
  extractTvPairingCodeFromScan,
  isValidTvPairingCode,
  normalizeTvPairingCode,
} from '../world/tvRemoteProtocol';
import type { TvRemoteState } from '../world/tvRemoteSession';

interface PhoneTvConnectModalProps {
  tvRemoteState: TvRemoteState;
  initialCode?: string;
  initialError?: string | null;
  onConnectToTv: (code: string) => Promise<boolean> | boolean;
  onClose: () => void;
  onEnterDesktopTvMode?: () => void;
}

export const PhoneTvConnectModal: React.FC<PhoneTvConnectModalProps> = ({
  tvRemoteState,
  initialCode = '',
  initialError = null,
  onConnectToTv,
  onClose,
  onEnterDesktopTvMode,
}) => {
  const [mode, setMode] = useState<'code' | 'scan'>('code');
  const [codeInput, setCodeInput] = useState(() => normalizeTvPairingCode(initialCode));
  const [localError, setLocalError] = useState<string | null>(initialError);
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'scanning' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanRafRef = useRef<number | null>(null);
  const scannedLockRef = useRef(false);

  const isMobileDevice = getBrowserMobileEnvironment().isMobile;

  useEffect(() => {
    const norm = normalizeTvPairingCode(initialCode);
    if (norm) setCodeInput(norm);
  }, [initialCode]);

  const stopCamera = useCallback(() => {
    if (scanRafRef.current !== null) {
      window.cancelAnimationFrame(scanRafRef.current);
      scanRafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // Real rear-camera QR code scanner (works on iOS Safari via jsQR + BarcodeDetector when present)
  useEffect(() => {
    if (mode !== 'scan') {
      stopCamera();
      return;
    }

    let cancelled = false;
    scannedLockRef.current = false;
    setCameraStatus('starting');
    setCameraError(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('error');
      setCameraError(
        'Camera access requires HTTPS or a supported browser. Type the 6-digit code from your TV instead.',
      );
      return;
    }

    const startScanner = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        await video.play();
        if (cancelled) return;
        setCameraStatus('scanning');

        type NativeBarcodeDetector = {
          detect: (src: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
        };
        const BarcodeDetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts?: { formats?: string[] }) => NativeBarcodeDetector;
          }
        ).BarcodeDetector;
        const nativeDetector = BarcodeDetectorCtor
          ? new BarcodeDetectorCtor({ formats: ['qr_code'] })
          : null;

        let lastScanMs = 0;
        const tickScan = async (now: number) => {
          if (cancelled || scannedLockRef.current) return;
          if (now - lastScanMs >= 140 && video.readyState >= 2 && video.videoWidth > 0) {
            lastScanMs = now;
            let rawScanned: string | null = null;

            if (nativeDetector) {
              try {
                const hits = await nativeDetector.detect(video);
                if (hits.length > 0 && hits[0].rawValue) {
                  rawScanned = hits[0].rawValue;
                }
              } catch {
                // Fall through to jsQR canvas frame decode
              }
            }

            if (!rawScanned) {
              const canvas = canvasRef.current;
              if (canvas) {
                const maxSide = 640;
                const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
                const w = Math.max(120, Math.round(video.videoWidth * scale));
                const h = Math.max(120, Math.round(video.videoHeight * scale));
                if (canvas.width !== w || canvas.height !== h) {
                  canvas.width = w;
                  canvas.height = h;
                }
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(video, 0, 0, w, h);
                  const img = ctx.getImageData(0, 0, w, h);
                  const decoded = jsQR(img.data, img.width, img.height, {
                    inversionAttempts: 'attemptBoth',
                  });
                  if (decoded?.data) {
                    rawScanned = decoded.data;
                  }
                }
              }
            }

            if (rawScanned) {
              const extracted = extractTvPairingCodeFromScan(rawScanned);
              if (extracted) {
                scannedLockRef.current = true;
                stopCamera();
                setCodeInput(extracted);
                setLocalError(null);
                setMode('code');
                await onConnectToTv(extracted);
                return;
              }
            }
          }

          if (!cancelled && !scannedLockRef.current) {
            scanRafRef.current = window.requestAnimationFrame((t) => {
              void tickScan(t);
            });
          }
        };

        scanRafRef.current = window.requestAnimationFrame((t) => {
          void tickScan(t);
        });
      } catch (err) {
        if (cancelled) return;
        setCameraStatus('error');
        const msg = err instanceof Error ? err.message : '';
        if (/notallowed|permission|denied/i.test(msg)) {
          setCameraError(
            'Camera permission was blocked. Allow camera access or switch to Type TV Code.',
          );
        } else {
          setCameraError(
            'Could not start phone camera. Switch to Type TV Code and enter the 6-digit code shown on your TV.',
          );
        }
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [mode, onConnectToTv, stopCamera]);

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 sm:p-4"
      onClick={() => {
        stopCamera();
        onClose();
      }}
    >
      <div
        data-testid="tv-connect-modal"
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl border border-sky-400/40 bg-[#0b1322] p-4 sm:p-6 text-white shadow-[0_24px_70px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-400/40 bg-sky-500/15 text-sky-300">
              <Tv className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate font-display text-base sm:text-lg font-black tracking-wide uppercase text-white">
                Connect Phone to TV
              </h2>
              <p className="text-[11px] text-slate-300">
                Scan the QR code on your TV or type the TV&apos;s 6-digit code
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close TV pairing"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switch Tabs: Type TV Code | Scan TV QR */}
        <div className="mt-3.5 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-black/40 p-1">
          <button
            type="button"
            data-testid="tv-mode-code-tab"
            onClick={() => {
              setLocalError(null);
              setMode('code');
            }}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-extrabold uppercase tracking-wider transition-colors ${
              mode === 'code'
                ? 'bg-sky-500 text-slate-950 shadow'
                : 'text-slate-300 hover:bg-white/8 hover:text-white'
            }`}
          >
            <Keyboard className="h-3.5 w-3.5 shrink-0" />
            <span>Type TV Code</span>
          </button>
          <button
            type="button"
            data-testid="tv-mode-scan-tab"
            onClick={() => {
              setLocalError(null);
              setMode('scan');
            }}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-extrabold uppercase tracking-wider transition-colors ${
              mode === 'scan'
                ? 'bg-sky-500 text-slate-950 shadow'
                : 'text-slate-300 hover:bg-white/8 hover:text-white'
            }`}
          >
            <QrCode className="h-3.5 w-3.5 shrink-0" />
            <span>Scan TV QR</span>
          </button>
        </div>

        {mode === 'scan' ? (
          <div className="mt-3.5 space-y-3">
            <div className="relative overflow-hidden rounded-2xl border border-sky-400/40 bg-black aspect-[4/3] max-h-[220px] sm:max-h-[260px] w-full flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />

              {cameraStatus === 'scanning' && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-36 w-36 rounded-2xl border-2 border-sky-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]" />
                </div>
              )}

              {cameraStatus === 'starting' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/90 text-xs font-bold text-slate-200">
                  <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
                  <span>Starting phone camera...</span>
                </div>
              )}

              {cameraStatus === 'error' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-slate-950/95 p-4 text-center">
                  <Camera className="h-7 w-7 text-amber-400" />
                  <p className="text-xs font-medium text-slate-200 leading-relaxed">
                    {cameraError}
                  </p>
                  <button
                    type="button"
                    onClick={() => setMode('code')}
                    className="rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-950 hover:bg-sky-400"
                  >
                    Type TV Code Instead
                  </button>
                </div>
              )}
            </div>
            <p className="text-center text-[11px] font-medium text-slate-300">
              Point your phone camera at the QR code shown on your Smart TV screen.
            </p>
          </div>
        ) : (
          <form
            className="mt-3.5 space-y-3.5"
            onSubmit={async (e) => {
              e.preventDefault();
              const normalized = normalizeTvPairingCode(codeInput);
              if (!isValidTvPairingCode(normalized)) {
                setLocalError('Enter all 6 characters shown on your TV screen.');
                return;
              }
              setLocalError(null);
              await onConnectToTv(normalized);
            }}
          >
            <div>
              <label
                htmlFor="tv-pair-code-input"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-sky-300"
              >
                Code Shown on Your TV Screen
              </label>
              <input
                id="tv-pair-code-input"
                data-testid="tv-pair-code-input"
                type="text"
                autoFocus
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={7}
                value={codeInput}
                onChange={(e) => {
                  setLocalError(null);
                  setCodeInput(normalizeTvPairingCode(e.target.value));
                }}
                placeholder="A B C 2 3 4"
                className="select-text mt-1.5 h-12 w-full rounded-xl border-2 border-sky-400/45 bg-black/65 px-4 text-center font-mono text-2xl font-black tracking-[0.28em] text-white placeholder:text-slate-500 outline-none focus:border-sky-400"
              />
            </div>

            {(localError || (tvRemoteState.status === 'error' && tvRemoteState.errorMessage)) && (
              <p
                role="alert"
                className="rounded-xl border border-red-400/50 bg-red-950/60 px-3 py-2 text-xs font-medium text-red-200"
              >
                {localError || tvRemoteState.errorMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={tvRemoteState.status === 'connecting'}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-sky-500 font-display text-sm font-black tracking-wider uppercase text-slate-950 shadow-lg transition-colors hover:bg-sky-400 active:scale-[0.98] disabled:opacity-60"
            >
              {tvRemoteState.status === 'connecting' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Connecting to TV...</span>
                </>
              ) : (
                <>
                  <Wifi className="h-4 w-4" />
                  <span>Connect Phone to TV</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* Helpful footer: never invites mobile phones to turn into TV host */}
        <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
          <span className="text-[11px] text-slate-400">
            Open the game on your Smart TV first to see its code &amp; QR.
          </span>
          {!isMobileDevice && onEnterDesktopTvMode && (
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onEnterDesktopTvMode();
              }}
              className="shrink-0 text-[11px] font-extrabold uppercase tracking-wider text-amber-300 hover:text-amber-200"
            >
              Open TV Display
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
