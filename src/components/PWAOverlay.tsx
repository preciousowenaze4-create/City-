import React, { useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAOverlay: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  return (
    <>
      {/* Discreet top-right mobile install action (auto-hides once installed) */}
      {!isInstalled && (isInstallable || isIOS) && (
        <div className="pointer-events-auto fixed top-0 right-0 z-20 p-3 pt-safe">
          {isInstallable ? (
            <button
              type="button"
              onClick={install}
              className="flex items-center gap-2 rounded-lg border border-white/15 bg-slate-950/90 px-3.5 py-2 text-xs font-semibold text-white shadow-lg transition-colors hover:bg-slate-900 active:scale-95 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-red-400" />
              <span>Install App</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="flex items-center gap-2 rounded-lg border border-white/15 bg-slate-950/90 px-3.5 py-2 text-xs font-semibold text-white shadow-lg transition-colors hover:bg-slate-900 active:scale-95 whitespace-nowrap shrink-0"
            >
              <Share className="h-3.5 w-3.5 text-red-400" />
              <span>Add to Home</span>
            </button>
          )}
        </div>
      )}

      {/* Offline indicator */}
      {!isOnline && (
        <div className="pointer-events-none fixed bottom-4 left-4 z-20 flex items-center gap-2 rounded-lg border border-amber-400/30 bg-slate-950/92 px-3 py-1.5 text-xs font-medium text-amber-200 shadow-lg pb-safe">
          <WifiOff className="h-3.5 w-3.5 text-amber-400" />
          <span>Offline Mode</span>
        </div>
      )}

      {/* iOS Safari Add to Home Screen Guide */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center">
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold tracking-wide text-white">
                Add to Home Screen
              </h2>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install guide"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
              Install <strong className="text-white">City Online</strong> as a full-screen mobile app on your iPhone or iPad:
            </p>
            <ol className="mt-3 space-y-2 text-sm text-slate-300">
              <li>1. Tap the <strong className="text-white">Share</strong> icon in Safari&apos;s toolbar.</li>
              <li>2. Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
