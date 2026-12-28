import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MoreVertical,
  PlusSquare,
  Smartphone,
} from 'lucide-react';
import type { InstallOutcome } from '../hooks/usePWAInstall';
import {
  buildAndroidChromeIntentUrl,
  type MobileEnvironment,
} from '../lib/pwaEnvironment';

interface MobileInstallGateProps {
  env: MobileEnvironment;
  isInstallable: boolean;
  installPromptSettled: boolean;
  justInstalledInBrowser: boolean;
  isOnline?: boolean;
  onInstall: () => Promise<InstallOutcome>;
}

function AppleShareIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 3v12" />
      <path d="m7 8 5-5 5 5" />
      <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  );
}

export const MobileInstallGate: React.FC<MobileInstallGateProps> = ({
  env,
  isInstallable,
  installPromptSettled,
  justInstalledInBrowser,
  onInstall,
}) => {
  const [installing, setInstalling] = useState(false);
  const [copied, setCopied] = useState(false);
  const [installNote, setInstallNote] = useState<string | null>(null);

  const chromeIntentUrl = useMemo(() => {
    if (typeof window === 'undefined' || !env.isAndroid) return null;
    return buildAndroidChromeIntentUrl(window.location.href);
  }, [env.isAndroid]);

  const handleInstallClick = async () => {
    if (installing) return;
    setInstalling(true);
    setInstallNote(null);
    try {
      const outcome = await onInstall();
      if (outcome === 'dismissed') {
        setInstallNote('Installation was cancelled. Tap Install App when you are ready.');
      } else if (outcome === 'unavailable') {
        setInstallNote('Use your browser menu (⋮) and tap Install app / Add to Home screen.');
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleCopyLink = async () => {
    if (typeof window === 'undefined') return;
    const url = window.location.href;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement('input');
        input.value = url;
        input.setAttribute('readonly', '');
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  const browserSourceLabel = env.inAppName ?? env.iosBrowserName ?? 'this browser';

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto overscroll-contain bg-[#0b101b] text-white select-none">
      <div className="my-auto flex w-full flex-col items-center px-0 py-6 short:py-3">
        {/* App Icon + Title */}
        <div className="flex flex-col items-center px-5 text-center">
          <img
            src="/pwa-192x192.png"
            alt="City Online app icon"
            className="h-20 w-20 short:h-14 short:w-14 rounded-2xl border-2 border-[#f5d90a]/80 bg-[#0b101b] shadow-[0_8px_28px_rgba(0,0,0,0.65)]"
          />
          <h1 className="mt-3 short:mt-2 font-display text-2xl short:text-xl font-bold uppercase tracking-[0.12em] text-white">
            City Online
          </h1>
          <p className="mt-1 max-w-xs text-xs short:text-[11px] leading-relaxed text-slate-300">
            Install the app on your phone to launch in fullscreen landscape mode.
          </p>
        </div>

        {/* Full-width dark band framed by signature yellow horizontal lines */}
        <div className="mt-5 short:mt-3 w-full border-y-[1.5px] border-[#f5d90a] bg-[#06090f]/92 px-5 py-5 short:py-3.5 pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))]">
          <div className="mx-auto w-full max-w-sm">
            {env.isIOS ? (
              /* iPhone / iPad Guided 2-Step Add to Home Screen Flow */
              <div className="space-y-3.5 short:space-y-2.5">
                {(env.isInAppBrowser || env.isIOSNonSafariBrowser) && (
                  <div className="border border-amber-400/60 bg-amber-950/55 px-3 py-2.5 text-left">
                    <p className="font-display text-xs font-bold uppercase tracking-wider text-[#f5d90a]">
                      Open in Safari First
                    </p>
                    <p className="mt-1 text-[11px] leading-snug text-amber-100">
                      You are viewing this in <strong className="text-white">{browserSourceLabel}</strong>.
                      Open this link in <strong className="text-white">Safari</strong> first, then follow the 2 steps below to install.
                    </p>
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="mt-2 flex h-8 w-full items-center justify-center gap-1.5 border border-[#f5d90a]/75 bg-black/50 text-[11px] font-semibold text-[#f5d90a] transition-colors hover:bg-[#f5d90a]/15 active:scale-[0.99]"
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copied ? 'Link Copied — Paste in Safari' : 'Copy Link for Safari'}</span>
                    </button>
                  </div>
                )}

                <p className="text-center font-display text-xs font-bold uppercase tracking-[0.14em] text-[#f5d90a]">
                  Install on iPhone
                </p>

                <ol className="space-y-2.5 short:space-y-2">
                  <li className="flex items-center gap-3 border border-white/15 bg-white/[0.04] px-3 py-2.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center bg-[#f5d90a] font-display text-xs font-bold text-[#0b101b]">
                      1
                    </span>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-sky-400/50 bg-sky-500/15 text-sky-300">
                      <AppleShareIcon className="h-5 w-5" />
                    </span>
                    <span className="text-xs leading-snug text-slate-100">
                      Tap the <strong className="text-white">Share</strong> button in Safari&apos;s toolbar.
                    </span>
                  </li>

                  <li className="flex items-center gap-3 border border-white/15 bg-white/[0.04] px-3 py-2.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center bg-[#f5d90a] font-display text-xs font-bold text-[#0b101b]">
                      2
                    </span>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/25 bg-white/10 text-white">
                      <PlusSquare className="h-5 w-5" />
                    </span>
                    <span className="text-xs leading-snug text-slate-100">
                      Tap <strong className="text-white">Add to Home Screen</strong>, then tap{' '}
                      <strong className="text-white">Add</strong>.
                    </span>
                  </li>
                </ol>

                <p className="text-center text-[11px] leading-snug text-slate-400">
                  After adding, launch <strong className="text-slate-200">City Online</strong> from your Home Screen and turn your phone sideways to play.
                </p>
              </div>
            ) : env.isInAppBrowser ? (
              /* Android In-App Browser (WhatsApp, TikTok, Instagram, etc.) */
              <div className="space-y-3.5 text-center">
                <div className="border border-amber-400/60 bg-amber-950/55 px-3 py-2.5 text-left">
                  <p className="font-display text-xs font-bold uppercase tracking-wider text-[#f5d90a]">
                    Open in Chrome First
                  </p>
                  <p className="mt-1 text-[11px] leading-snug text-amber-100">
                    The Install button does not work inside{' '}
                    <strong className="text-white">{env.inAppName ?? 'this in-app browser'}</strong>.
                    Open this link in <strong className="text-white">Chrome</strong> to install the app.
                  </p>
                </div>

                <ol className="space-y-2 text-left text-xs text-slate-200">
                  <li className="flex items-center gap-2.5 border border-white/15 bg-white/[0.04] px-3 py-2">
                    <MoreVertical className="h-4 w-4 shrink-0 text-[#f5d90a]" />
                    <span>
                      Tap the <strong className="text-white">menu (⋮)</strong> at the top corner.
                    </span>
                  </li>
                  <li className="flex items-center gap-2.5 border border-white/15 bg-white/[0.04] px-3 py-2">
                    <ExternalLink className="h-4 w-4 shrink-0 text-[#f5d90a]" />
                    <span>
                      Tap <strong className="text-white">Open in Chrome</strong>, then tap Install.
                    </span>
                  </li>
                </ol>

                {chromeIntentUrl && (
                  <a
                    href={chromeIntentUrl}
                    className="flex h-11 w-full items-center justify-center gap-2 bg-[#f5d90a] font-display text-sm font-bold uppercase tracking-wider text-[#0b101b] shadow-lg transition-colors hover:bg-[#ffe424] active:scale-[0.99]"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>Open in Chrome</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="flex h-9 w-full items-center justify-center gap-1.5 border border-white/30 bg-white/[0.05] text-xs font-semibold text-white transition-colors hover:bg-white/10 active:scale-[0.99]"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-[#f5d90a]" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Link Copied' : 'Copy Link'}</span>
                </button>
              </div>
            ) : justInstalledInBrowser ? (
              /* Android WebAPK accepted inside browser tab */
              <div className="space-y-3 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
                <p className="font-display text-sm font-bold uppercase tracking-wider text-emerald-300">
                  App Installed
                </p>
                <p className="text-xs leading-relaxed text-slate-200">
                  Close this browser tab and open <strong className="text-white">City Online</strong> from your Home Screen. It will launch automatically in fullscreen landscape.
                </p>
              </div>
            ) : isInstallable ? (
              /* Android Chrome / Chromium One-Tap PWA Install */
              <div className="space-y-3 text-center">
                <button
                  type="button"
                  disabled={installing}
                  onClick={handleInstallClick}
                  className="flex h-12 w-full items-center justify-center gap-2.5 bg-[#f5d90a] px-5 font-display text-base font-bold uppercase tracking-wider text-[#0b101b] shadow-[0_6px_22px_rgba(245,217,10,0.28)] transition-colors hover:bg-[#ffe424] active:scale-[0.98] disabled:opacity-65"
                >
                  {installing ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Download className="h-5 w-5" />
                  )}
                  <span>{installing ? 'Installing...' : 'Install App'}</span>
                </button>

                <p className="text-[11px] leading-snug text-slate-300">
                  Tap <strong className="text-white">Install</strong> (not &ldquo;Create shortcut&rdquo;) to add the real fullscreen app with no browser icon.
                </p>

                {installNote && (
                  <p className="border border-amber-400/50 bg-amber-950/55 px-3 py-2 text-[11px] text-amber-100">
                    {installNote}
                  </p>
                )}
              </div>
            ) : !installPromptSettled && !env.isAndroidNonChromium ? (
              /* Brief wait while Chromium evaluates installability */
              <div className="flex flex-col items-center gap-2.5 py-2 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-[#f5d90a]" />
                <p className="font-display text-xs font-semibold uppercase tracking-wider text-slate-200">
                  Preparing Install...
                </p>
              </div>
            ) : (
              /* Android fallback (Firefox, already-installed tab, or manual Chrome menu install) */
              <div className="space-y-3 text-center">
                <div className="flex items-center justify-center gap-2 text-[#f5d90a]">
                  <Smartphone className="h-5 w-5" />
                  <p className="font-display text-xs font-bold uppercase tracking-[0.12em]">
                    {env.isAndroidNonChromium ? 'Open in Chrome to Install' : 'Install from Browser Menu'}
                  </p>
                </div>

                <p className="text-xs leading-relaxed text-slate-200">
                  Tap the browser menu (<strong className="text-white">⋮</strong>) and choose{' '}
                  <strong className="text-white">Install app</strong> →{' '}
                  <strong className="text-white">Install</strong> (do not pick &ldquo;Create shortcut&rdquo;). If an old shortcut with a browser icon is on your phone, remove it first and reinstall from Chrome.
                </p>

                {env.isAndroidNonChromium && chromeIntentUrl && (
                  <a
                    href={chromeIntentUrl}
                    className="flex h-10 w-full items-center justify-center gap-2 bg-[#f5d90a] font-display text-xs font-bold uppercase tracking-wider text-[#0b101b] transition-colors hover:bg-[#ffe424]"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>Open in Chrome</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="flex h-9 w-full items-center justify-center gap-1.5 border border-white/25 bg-white/[0.05] text-xs font-semibold text-white transition-colors hover:bg-white/10"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-[#f5d90a]" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Link Copied' : 'Copy Link'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Footer note */}
        <div className="mt-4 flex flex-col items-center gap-2 px-5 text-center">
          <p className="text-[10.5px] uppercase tracking-[0.12em] text-slate-500">
            Browser gameplay is disabled on mobile
          </p>
        </div>
      </div>
    </div>
  );
};
