import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Loader2,
  Play,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  mountCharacterRoomScene,
  type CharacterRoomHandle,
  type LineupStatusInfo,
} from '../world/characterRoomScene';
import {
  formatPedLabel,
  getDriverProfile,
  setDriverProfile,
  subscribeDriverProfile,
} from '../world/driverAvatars';
import { type PedLineupMode } from '../world/pedAssetLibrary';
import { playUiClickSound } from '../world/gameSettings';
import {
  clearOAuthError,
  getAuthSessionState,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
  subscribeAuthSession,
  type AuthSessionState,
} from '../world/supabaseAuth';

export type CharacterScreenMode = 'select' | 'auth';
export type AuthTab = 'signin' | 'signup';

interface CharacterSelectScreenProps {
  initialMode?: CharacterScreenMode;
  initialAuthTab?: AuthTab;
  /** True when opened manually from the garage (Change Driver / Settings Log In) rather than first-time onboarding */
  openedManually?: boolean;
  onContinue: () => void;
  onAuthSuccess: () => void;
  onCancel?: () => void;
}

const MODE_OPTIONS: ReadonlyArray<{ id: PedLineupMode; label: string }> = [
  { id: 'mixed', label: 'Mixed (3W/3S)' },
  { id: 'walk', label: 'Walk' },
  { id: 'stand', label: 'Stand / Idle' },
];

export const CharacterSelectScreen: React.FC<CharacterSelectScreenProps> = ({
  initialMode = 'select',
  initialAuthTab = 'signin',
  openedManually = false,
  onContinue,
  onAuthSuccess,
  onCancel,
}) => {
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const authOverlayRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<CharacterRoomHandle | null>(null);
  const dragStateRef = useRef<{ active: boolean; pointerId: number; lastX: number }>({
    active: false,
    pointerId: -1,
    lastX: 0,
  });

  const [selectedAvatarId, setSelectedAvatarId] = useState(() => getDriverProfile().avatarId);
  const [lineupMode, setLineupMode] = useState<PedLineupMode>('mixed');
  const [lineupStatus, setLineupStatus] = useState<LineupStatusInfo>({
    slots: [],
    missingRequested: [],
    usingBinaryClips: false,
    baseUrl: '',
    loading: true,
    error: null,
  });
  const [authSession, setAuthSession] = useState<AuthSessionState>(() => getAuthSessionState());
  const [mode, setMode] = useState<CharacterScreenMode>(initialMode);
  const [authTab, setAuthTab] = useState<AuthTab>(initialAuthTab);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState(() => getDriverProfile().displayName);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [authLoadingText, setAuthLoadingText] = useState<string | null>(null);
  const [authLinePct, setAuthLinePct] = useState(18);
  const [googleOAuthUrl, setGoogleOAuthUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const anyBusy = busy || googleBusy || authLoadingText !== null;
  const isSignedIn = Boolean(authSession.userId);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    setAuthTab(initialAuthTab);
  }, [initialAuthTab]);

  useEffect(() => {
    const unsubProfile = subscribeDriverProfile((next) => {
      setSelectedAvatarId(next.avatarId);
      setNameDraft(next.displayName);
      roomRef.current?.setAvatarId(next.avatarId);
    });
    const unsubAuth = subscribeAuthSession(setAuthSession);
    return () => {
      unsubProfile();
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    if (!authLoadingText) {
      setAuthLinePct(18);
      return;
    }
    const timer = window.setInterval(() => {
      setAuthLinePct((prev) => (prev >= 90 ? prev : Math.min(90, prev + Math.max(1.5, (90 - prev) * 0.16))));
    }, 90);
    return () => window.clearInterval(timer);
  }, [authLoadingText]);

  useEffect(() => {
    if (!authSession.oauthError) return;
    setErrorMsg(authSession.oauthError);
    setInfoMsg(null);
    setMode('auth');
    clearOAuthError();
  }, [authSession.oauthError]);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    const handle = mountCharacterRoomScene(host, getDriverProfile().avatarId, {
      onLineupChange: setLineupStatus,
    });
    roomRef.current = handle;
    return () => {
      handle.dispose();
      roomRef.current = null;
    };
  }, []);

  useEffect(() => {
    roomRef.current?.setDimmed(mode === 'auth');
  }, [mode]);

  useEffect(() => {
    if (mode !== 'auth') return;
    const el = authOverlayRef.current;
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!el || !vv) return;

    const syncViewport = () => {
      el.style.height = `${Math.round(vv.height)}px`;
      el.style.top = `${Math.max(0, Math.round(vv.offsetTop))}px`;
    };
    syncViewport();
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    return () => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
    };
  }, [mode]);

  useEffect(() => {
    if (mode !== 'auth') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !anyBusy) {
        setMode('select');
        setErrorMsg(null);
        setInfoMsg(null);
        setGoogleOAuthUrl(null);
        clearOAuthError();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, anyBusy]);

  const handleInputFocus = useCallback((e: React.FocusEvent<HTMLInputElement>) => {
    const target = e.currentTarget;
    window.setTimeout(() => {
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 180);
  }, []);

  const commitSelection = () => {
    const trimmed = nameDraft.trim().slice(0, 28);
    setDriverProfile({
      avatarId: selectedAvatarId,
      displayName: trimmed || 'Driver',
    });
  };

  const handleSelectSlot = (pedId: string) => {
    playUiClickSound();
    setSelectedAvatarId(pedId);
    roomRef.current?.setAvatarId(pedId);
  };

  const handleSetMode = (nextMode: PedLineupMode) => {
    playUiClickSound();
    setLineupMode(nextMode);
    roomRef.current?.setMode(nextMode);
  };

  const handleSwapMales = () => {
    playUiClickSound();
    roomRef.current?.swapMales();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== 'select') return;
    dragStateRef.current = { active: true, pointerId: e.pointerId, lastX: e.clientX };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStateRef.current;
    if (!ds.active || ds.pointerId !== e.pointerId) return;
    const dx = e.clientX - ds.lastX;
    ds.lastX = e.clientX;
    roomRef.current?.addDragYaw(dx * 0.009);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStateRef.current;
    if (ds.pointerId === e.pointerId) {
      ds.active = false;
      ds.pointerId = -1;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
  };

  const handleOpenAuth = () => {
    playUiClickSound();
    commitSelection();
    setCustomizeOpen(false);
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleOAuthUrl(null);
    clearOAuthError();
    setAuthTab('signin');
    setMode('auth');
  };

  const handleBackFromAuth = () => {
    if (anyBusy) return;
    playUiClickSound();
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleOAuthUrl(null);
    clearOAuthError();
    if (openedManually && initialMode === 'auth' && onCancel) {
      onCancel();
      return;
    }
    setMode('select');
  };

  const handleSwitchTab = (tab: AuthTab) => {
    if (anyBusy || tab === authTab) return;
    playUiClickSound();
    setAuthTab(tab);
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleOAuthUrl(null);
    clearOAuthError();
    setPassword('');
    setConfirmPassword('');
  };

  const handleGoogleSignIn = async () => {
    if (anyBusy) return;
    playUiClickSound();
    commitSelection();
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleOAuthUrl(null);
    clearOAuthError();
    setGoogleBusy(true);
    try {
      const res = await signInWithGoogle();
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      if (res.oauthUrl && res.oauthUrl.startsWith('https://')) {
        setGoogleOAuthUrl(res.oauthUrl);
        setInfoMsg(res.message);
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSubmitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (anyBusy) return;
    playUiClickSound();
    commitSelection();
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleOAuthUrl(null);
    clearOAuthError();
    setBusy(true);
    try {
      if (authTab === 'signup') {
        const res = await signUpWithEmail({ email, password, confirmPassword });
        if (!res.ok) {
          setErrorMsg(res.message);
          return;
        }
        setPassword('');
        setConfirmPassword('');
        if (!res.requiresEmailConfirm) {
          setAuthLinePct(82);
          setAuthLoadingText('Preparing your garage...');
          onAuthSuccess();
          return;
        }
        setAuthTab('signin');
        setInfoMsg(res.message);
        return;
      }

      setAuthLoadingText('Signing in...');
      const res = await signInWithEmail({ email, password });
      if (!res.ok) {
        setAuthLoadingText(null);
        setErrorMsg(res.message);
        return;
      }
      setPassword('');
      setAuthLinePct(76);
      setAuthLoadingText('Loading your garage...');
      onAuthSuccess();
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    if (anyBusy) return;
    playUiClickSound();
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleOAuthUrl(null);
    setBusy(true);
    try {
      const res = await sendPasswordReset(email);
      if (!res.ok) {
        setErrorMsg(res.message);
      } else {
        setInfoMsg(res.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleContinueClick = () => {
    playUiClickSound();
    commitSelection();
    onContinue();
  };

  const inputBaseClass =
    'select-text h-9 short:h-8 tall-sm:h-10 w-full rounded-[3px] border border-white/80 bg-black/60 px-2.5 short:px-2.5 text-[13px] short:text-xs tall-sm:text-sm text-white placeholder:text-white/55 outline-none focus:border-[#f5d90a] disabled:opacity-60';

  return (
    <div className="fixed inset-0 z-30 overflow-hidden bg-[#d8dde5] font-sans">
      {/* Full-viewport 3D studio with 6-person real ped lineup (3 men / 3 women) */}
      <div
        ref={canvasHostRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`absolute inset-0 h-full w-full select-none ${
          mode === 'select'
            ? 'touch-none cursor-grab active:cursor-grabbing'
            : 'pointer-events-none cursor-default'
        }`}
      />

      {mode === 'select' ? (
        <>
          {/* Compact top-left studio label */}
          <div className="pointer-events-none absolute top-2.5 short:top-2 left-[max(0.75rem,env(safe-area-inset-left))] z-10 select-none">
            <div className="border-l-[3px] border-[#f5c400] bg-black/72 px-2.5 py-1 text-white">
              <div className="font-display text-[11px] short:text-[10px] font-bold uppercase tracking-[0.12em]">
                6-Person Lineup
              </div>
              <div className="text-[10px] short:text-[9px] text-white/75">
                3 Men · 3 Women · Drag to rotate
              </div>
            </div>
            {lineupStatus.loading && (
              <div className="mt-1 inline-flex items-center gap-1.5 bg-black/70 px-2 py-0.5 text-[10px] text-white/90">
                <Loader2 className="h-3 w-3 animate-spin text-[#f5c400]" />
                <span>Loading models...</span>
              </div>
            )}
            {lineupStatus.error && (
              <div className="mt-1 max-w-[260px] border border-red-400/50 bg-red-950/85 px-2 py-1 text-[10px] text-red-100">
                {lineupStatus.error}
              </div>
            )}
            {!lineupStatus.loading && lineupStatus.missingRequested.length > 0 && (
              <div className="mt-1 max-w-[290px] bg-black/68 px-2 py-1 text-[9px] leading-snug text-white/80">
                Skipped missing in index.json: {lineupStatus.missingRequested.join(', ')}
              </div>
            )}
          </div>

          {/* Top-right Log in button — shown ONLY for guests */}
          {!isSignedIn && (
            <div className="absolute top-2.5 short:top-2 right-[max(0.75rem,env(safe-area-inset-right))] z-10 flex items-center gap-1.5 select-none">
              <button
                type="button"
                onClick={handleOpenAuth}
                className="flex h-8 short:h-7 tall-sm:h-9 min-w-[80px] items-center justify-center bg-[#f5d90a] px-3.5 font-display text-xs short:text-[11px] font-bold text-[#0c0c0e] shadow-md transition-colors hover:bg-[#ffe424] active:scale-[0.98]"
              >
                Log in
              </button>
            </div>
          )}

          {/* Compact bottom lineup dock (keeps all 6 people clear from head to toe) */}
          <div className="pointer-events-none absolute inset-x-0 bottom-[max(0.6rem,env(safe-area-inset-bottom))] z-10 flex flex-col items-center gap-1.5 px-[max(0.6rem,env(safe-area-inset-left))] pr-[max(0.6rem,env(safe-area-inset-right))]">
            {customizeOpen && (
              <div className="pointer-events-auto w-full max-w-[248px] border border-white/25 bg-[#12100e]/95 p-2.5 text-white shadow-2xl">
                <label className="block text-[9px] font-bold uppercase tracking-[0.14em] text-white/70">
                  Driver Name
                </label>
                <input
                  type="text"
                  maxLength={28}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onFocus={handleInputFocus}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setCustomizeOpen(false);
                  }}
                  placeholder="Enter driver name"
                  className="select-text mt-1 h-8 short:h-7 w-full border border-white/40 bg-black/65 px-2 text-xs text-white outline-none focus:border-[#f5d90a]"
                />
                <button
                  type="button"
                  onClick={() => {
                    playUiClickSound();
                    setCustomizeOpen(false);
                  }}
                  className="mt-2 h-7 short:h-6 w-full border border-[#f5d90a]/80 bg-[#f5d90a]/15 font-display text-[11px] font-bold uppercase tracking-wider text-[#f5d90a] hover:bg-[#f5d90a]/25"
                >
                  Done
                </button>
              </div>
            )}

            {/* 6 clickable real slots (3 men left, 3 women right) */}
            {lineupStatus.slots.length > 0 && (
              <div className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {lineupStatus.slots.map((slot) => {
                  const active = slot.id === selectedAvatarId;
                  return (
                    <button
                      key={`${slot.slotIndex}_${slot.id}`}
                      type="button"
                      onClick={() => handleSelectSlot(slot.id)}
                      aria-pressed={active}
                      className={`shrink-0 border px-2 py-1 text-left transition-colors ${
                        active
                          ? 'border-[#f5d90a] bg-black/88 text-white'
                          : 'border-white/25 bg-black/68 text-white/80 hover:border-white/60 hover:text-white'
                      }`}
                    >
                      <div className="font-display text-[9px] font-bold uppercase tracking-wider leading-tight">
                        {formatPedLabel(slot.id)}
                      </div>
                      <div className="text-[8px] uppercase tracking-wider text-white/65">
                        {slot.g === 'm' ? 'Male' : 'Female'} · {slot.state === 'walk' ? 'Walk' : 'Stand'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Primary controls row: Mode toggles, Swap Males, Customize, Continue/Done */}
            <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5">
              <div className="flex items-center border border-white/25 bg-black/78">
                {MODE_OPTIONS.map((opt) => {
                  const active = lineupMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSetMode(opt.id)}
                      aria-pressed={active}
                      className={`h-8 short:h-7 px-2.5 short:px-2 font-display text-[10px] short:text-[9px] font-bold uppercase tracking-wider transition-colors ${
                        active
                          ? 'bg-[#f5d90a] text-[#0c0c0e]'
                          : 'text-white/80 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={lineupStatus.loading}
                onClick={handleSwapMales}
                className="flex h-8 short:h-7 items-center gap-1.5 border border-white/30 bg-black/78 px-2.5 font-display text-[10px] short:text-[9px] font-bold uppercase tracking-wider text-white transition-colors hover:border-[#f5d90a] hover:text-[#f5d90a] disabled:opacity-50"
              >
                <RefreshCw className="h-3 w-3" strokeWidth={2.3} />
                <span>Swap Males</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playUiClickSound();
                  setCustomizeOpen((v) => !v);
                }}
                className="flex h-8 short:h-7 items-center gap-1.5 border border-white/25 bg-black/78 px-2.5 font-display text-[10px] short:text-[9px] font-semibold uppercase tracking-wider text-white transition-colors hover:bg-black/92"
              >
                <SlidersHorizontal className="h-3 w-3" strokeWidth={2.2} />
                <span>Customize</span>
              </button>

              <button
                type="button"
                onClick={handleContinueClick}
                className="flex h-8 short:h-7 min-w-[98px] items-center justify-center gap-1.5 border-b-[3px] border-[#f5d90a] bg-black/84 px-3.5 font-display text-[11px] short:text-[10px] font-bold uppercase tracking-wider text-white transition-colors hover:bg-black/95"
              >
                {openedManually || isSignedIn ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#f5d90a]" strokeWidth={2.8} />
                    <span>Done</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3 fill-white text-white" />
                    <span>Continue</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </>
      ) : (
        /* SIGN IN / SIGN UP overlay (compact, landscape-safe, visualViewport keyboard-aware, no backdrop-blur) */
        <div
          ref={authOverlayRef}
          className="fixed inset-x-0 top-0 z-20 flex h-full flex-col overflow-hidden bg-black/58"
        >
          <header className="relative flex shrink-0 items-center justify-between px-3 py-2 short:py-1.5 tall-sm:px-5 tall-sm:py-3 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] select-none">
            <button
              type="button"
              disabled={anyBusy}
              onClick={handleBackFromAuth}
              className="flex items-center gap-1.5 text-white transition-opacity hover:opacity-85 disabled:opacity-50"
            >
              <svg viewBox="0 0 26 24" className="h-4 w-4 tall-sm:h-5 tall-sm:w-5" fill="none" aria-hidden="true">
                <path d="M15 2L5 12L15 22L18 19L11 12L18 5L15 2Z" fill="#f5d90a" />
                <rect
                  x="16.5"
                  y="9"
                  width="6"
                  height="6"
                  transform="rotate(45 19.5 12)"
                  fill="#f5d90a"
                />
              </svg>
              <span className="font-display text-xs tall-sm:text-sm font-semibold uppercase tracking-wider">
                BACK
              </span>
            </button>

            <div className="hidden short:flex items-center gap-6">
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => handleSwitchTab('signin')}
                className={`font-display text-xs font-bold uppercase tracking-[0.14em] pb-0.5 transition-colors ${
                  authTab === 'signin'
                    ? 'text-[#f5d90a] border-b-2 border-[#f5d90a]'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                SIGN IN
              </button>
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => handleSwitchTab('signup')}
                className={`font-display text-xs font-bold uppercase tracking-[0.14em] pb-0.5 transition-colors ${
                  authTab === 'signup'
                    ? 'text-[#f5d90a] border-b-2 border-[#f5d90a]'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                SIGN UP
              </button>
            </div>

            <span className="w-12" aria-hidden="true" />
          </header>

          {authLoadingText ? (
            <div className="flex flex-1 flex-col items-center justify-center pb-8 select-none">
              <div className="w-full border-y-[1.5px] border-[#f5d90a] bg-black/78 px-6 py-6 short:py-4">
                <div className="mx-auto flex w-full max-w-[340px] flex-col items-center gap-3 short:gap-2">
                  <span className="font-display text-xs sm:text-sm font-bold uppercase tracking-[0.18em] text-white">
                    {authLoadingText}
                  </span>
                  <div className="relative h-[3px] w-full overflow-hidden bg-white/18">
                    <div
                      className="h-full bg-gradient-to-r from-[#f5d90a] via-amber-300 to-white shadow-[0_0_10px_rgba(245,217,10,0.85)] transition-[width] duration-150 ease-out"
                      style={{ width: `${Math.round(authLinePct)}%` }}
                    />
                  </div>
                  <span className="font-display text-[11px] font-semibold tabular-nums tracking-[0.2em] text-[#f5d90a]">
                    {Math.round(authLinePct)}%
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y">
              <form
                onSubmit={handleSubmitAuth}
                className="flex min-h-full w-full flex-col items-center pb-[max(0.75rem,env(safe-area-inset-bottom))]"
              >
                <div className="my-auto flex w-full flex-col items-center py-1 short:py-0.5">
                  <div className="flex short:hidden w-full items-center justify-center gap-7 bg-black/45 py-1.5 mb-2 select-none">
                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={() => handleSwitchTab('signin')}
                      className={`font-display text-xs tall-sm:text-sm font-bold uppercase tracking-[0.14em] pb-0.5 transition-colors ${
                        authTab === 'signin'
                          ? 'text-[#f5d90a] border-b-2 border-[#f5d90a]'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      SIGN IN
                    </button>
                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={() => handleSwitchTab('signup')}
                      className={`font-display text-xs tall-sm:text-sm font-bold uppercase tracking-[0.14em] pb-0.5 transition-colors ${
                        authTab === 'signup'
                          ? 'text-[#f5d90a] border-b-2 border-[#f5d90a]'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      SIGN UP
                    </button>
                  </div>

                  <div className="w-full border-y-[1.5px] border-[#f5d90a] bg-black/72 px-4 py-3.5 short:py-2 tall-sm:py-5 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
                    <div className="mx-auto w-full max-w-[320px] short:max-w-[460px] space-y-2 short:space-y-1.5">
                      {authSession.ready && !authSession.configured && (
                        <div className="border border-amber-400/50 bg-amber-950/65 px-2.5 py-1.5 text-[11px] short:text-[10px] leading-snug text-amber-100">
                          Cloud sign-in is not connected yet. Save{' '}
                          <span className="font-mono font-semibold text-[#f5d90a]">SUPABASE_URL</span>{' '}
                          and{' '}
                          <span className="font-mono font-semibold text-[#f5d90a]">
                            SUPABASE_ANON_KEY
                          </span>{' '}
                          in Vercel and redeploy, or tap BACK to play offline.
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={anyBusy || !authSession.configured}
                        onClick={handleGoogleSignIn}
                        className="flex h-9 short:h-8 tall-sm:h-10 w-full items-center justify-center gap-2 rounded-[3px] bg-white px-3 text-xs tall-sm:text-sm font-bold text-[#111827] shadow-md transition-colors hover:bg-neutral-100 active:scale-[0.99] disabled:opacity-55"
                      >
                        {googleBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#111827]" />
                        ) : (
                          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 tall-sm:h-4 tall-sm:w-4 shrink-0" aria-hidden="true">
                            <path
                              fill="#4285F4"
                              d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.51 5.51 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.57-5.15 3.57-8.65z"
                            />
                            <path
                              fill="#34A853"
                              d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3a7.17 7.17 0 0 1-10.69-3.77H1.4v3.09A12 12 0 0 0 12 24z"
                            />
                            <path
                              fill="#FBBC05"
                              d="M5.39 14.32A7.2 7.2 0 0 1 5 12c0-.81.14-1.6.39-2.32V6.59H1.4A12 12 0 0 0 0 12c0 1.94.46 3.77 1.4 5.41l3.99-3.09z"
                            />
                            <path
                              fill="#EA4335"
                              d="M12 4.77c1.76 0 3.35.61 4.6 1.8l3.45-3.45C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.4 6.59l3.99 3.09A7.16 7.16 0 0 1 12 4.77z"
                            />
                          </svg>
                        )}
                        <span>Continue with Google</span>
                      </button>

                      {googleOAuthUrl && googleOAuthUrl.startsWith('https://') && (
                        <a
                          href={googleOAuthUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex h-8 w-full items-center justify-center rounded-[3px] border border-[#f5d90a] bg-[#f5d90a]/15 px-3 font-display text-[11px] font-bold uppercase tracking-wider text-[#f5d90a] hover:bg-[#f5d90a]/25"
                        >
                          Open Google Sign-In
                        </a>
                      )}

                      <div className="flex items-center gap-2.5 select-none">
                        <span className="h-px flex-1 bg-white/25" />
                        <span className="font-display text-[10px] font-semibold uppercase tracking-[0.18em] text-white/60">
                          OR
                        </span>
                        <span className="h-px flex-1 bg-white/25" />
                      </div>

                      <div className="grid grid-cols-1 short:grid-cols-2 gap-2 short:gap-1.5">
                        <input
                          type="email"
                          inputMode="email"
                          autoComplete="email"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          enterKeyHint="next"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          onFocus={handleInputFocus}
                          placeholder="Email"
                          disabled={anyBusy}
                          className={`${inputBaseClass} ${authTab === 'signup' ? 'short:col-span-2' : ''}`}
                        />

                        <div className="relative">
                          <input
                            type={showPassword ? 'text' : 'password'}
                            autoComplete={authTab === 'signup' ? 'new-password' : 'current-password'}
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            enterKeyHint={authTab === 'signup' ? 'next' : 'done'}
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            onFocus={handleInputFocus}
                            placeholder="Password"
                            disabled={anyBusy}
                            className={`${inputBaseClass} pr-8`}
                          />
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-white/65 hover:text-white"
                          >
                            {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                        </div>

                        {authTab === 'signup' && (
                          <div className="relative">
                            <input
                              type={showConfirm ? 'text' : 'password'}
                              autoComplete="new-password"
                              autoCapitalize="none"
                              autoCorrect="off"
                              spellCheck={false}
                              enterKeyHint="done"
                              required
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              onFocus={handleInputFocus}
                              placeholder="Confirm Password"
                              disabled={anyBusy}
                              className={`${inputBaseClass} pr-8`}
                            />
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={() => setShowConfirm((v) => !v)}
                              aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                              className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-white/65 hover:text-white"
                            >
                              {showConfirm ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                          </div>
                        )}
                      </div>

                      {authTab === 'signin' && (
                        <div className="text-center short:text-right">
                          <button
                            type="button"
                            disabled={anyBusy || !authSession.configured}
                            onClick={handleForgotPassword}
                            className="font-display text-[10px] font-bold uppercase tracking-[0.12em] text-white/90 hover:text-[#f5d90a] disabled:opacity-45"
                          >
                            FORGOT YOUR PASSWORD?
                          </button>
                        </div>
                      )}

                      {errorMsg && (
                        <p
                          role="alert"
                          className="border border-red-400/55 bg-red-950/75 px-2.5 py-1.5 text-center text-[11px] short:text-[10px] font-medium leading-snug text-red-100"
                        >
                          {errorMsg}
                        </p>
                      )}

                      {infoMsg && (
                        <p
                          role="status"
                          className="border border-emerald-400/55 bg-emerald-950/75 px-2.5 py-1.5 text-center text-[11px] short:text-[10px] font-medium leading-snug text-emerald-100"
                        >
                          {infoMsg}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 short:mt-2 flex flex-col short:flex-row items-center justify-center gap-2 short:gap-4 px-4 select-none">
                    <button
                      type="submit"
                      disabled={anyBusy || !authSession.configured}
                      className="flex h-9 short:h-8 tall-sm:h-10 min-w-[148px] short:min-w-[128px] items-center justify-center gap-1.5 bg-[#f5d90a] px-6 font-display text-xs tall-sm:text-sm font-bold text-[#0c0c0e] shadow-lg transition-colors hover:bg-[#ffe424] active:scale-[0.98] disabled:opacity-55"
                    >
                      {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>{authTab === 'signup' ? 'Sign up' : 'Log in'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={() => handleSwitchTab(authTab === 'signin' ? 'signup' : 'signin')}
                      className="text-[11px] font-medium text-white/85 hover:text-[#f5d90a] disabled:opacity-50"
                    >
                      {authTab === 'signin'
                        ? "Don't have an account? Sign up"
                        : 'Already have an account? Sign in'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
