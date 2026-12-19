import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Compass,
  Eye,
  EyeOff,
  Loader2,
  Play,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Zap,
} from 'lucide-react';
import {
  mountCharacterRoomScene,
  type CharacterRoomHandle,
} from '../world/characterRoomScene';
import {
  DRIVER_AVATAR_PRESETS,
  getDriverProfile,
  setDriverProfile,
  subscribeDriverProfile,
  type DriverAvatarPreset,
} from '../world/driverAvatars';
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
type GenderFilter = 'all' | 'male' | 'female';

interface CharacterSelectScreenProps {
  initialMode?: CharacterScreenMode;
  initialAuthTab?: AuthTab;
  /** True when opened manually from the garage (Change Driver / Settings Log In) rather than first-time onboarding */
  openedManually?: boolean;
  onContinue: () => void;
  onAuthSuccess: () => void;
  onCancel?: () => void;
}

function PresetBadgeIcon({ icon }: { icon: DriverAvatarPreset['icon'] }) {
  const cls = 'h-2.5 w-2.5 tall-sm:h-3 tall-sm:w-3 text-[#18181b]';
  switch (icon) {
    case 'shirt':
      return <Shirt className={cls} strokeWidth={2.4} />;
    case 'sparkles':
      return <Sparkles className={cls} strokeWidth={2.4} />;
    case 'compass':
      return <Compass className={cls} strokeWidth={2.4} />;
    case 'sun':
      return <Sun className={cls} strokeWidth={2.4} />;
    case 'zap':
      return <Zap className={cls} strokeWidth={2.4} />;
    case 'star':
      return <Star className={cls} strokeWidth={2.4} />;
  }
}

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
  const [loadingAvatarId, setLoadingAvatarId] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<AuthSessionState>(() => getAuthSessionState());
  const [mode, setMode] = useState<CharacterScreenMode>(initialMode);
  const [authTab, setAuthTab] = useState<AuthTab>(initialAuthTab);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('all');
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
      onLoadingChange: setLoadingAvatarId,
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

  // Keep the auth overlay sized exactly to the visible viewport above mobile keyboards (especially iOS landscape)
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

  const visiblePresets = useMemo(() => {
    if (genderFilter === 'all') return DRIVER_AVATAR_PRESETS;
    return DRIVER_AVATAR_PRESETS.filter((p) => p.gender === genderFilter);
  }, [genderFilter]);

  const commitSelection = () => {
    const trimmed = nameDraft.trim().slice(0, 28);
    setDriverProfile({
      avatarId: selectedAvatarId,
      displayName: trimmed || 'Driver',
    });
  };

  const handleSelectPreset = (presetId: string) => {
    playUiClickSound();
    setSelectedAvatarId(presetId);
    roomRef.current?.setAvatarId(presetId);
    roomRef.current?.resetYaw();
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
    roomRef.current?.addDragYaw(dx * 0.011);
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
    setAuthLoadingText('Connecting to Google...');
    try {
      const res = await signInWithGoogle();
      if (!res.ok) {
        setAuthLoadingText(null);
        setErrorMsg(res.message);
        return;
      }
      if (res.oauthUrl && res.oauthUrl.startsWith('https://')) {
        setAuthLoadingText(null);
        setGoogleOAuthUrl(res.oauthUrl);
        setInfoMsg(res.message);
      } else {
        setAuthLoadingText('Redirecting to Google...');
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
        setAuthTab('signin');
        setPassword('');
        setConfirmPassword('');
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
    <div className="fixed inset-0 z-30 overflow-hidden bg-[#16110d] font-sans">
      {/* Live 3D loft dressing room (drag horizontally to rotate character) */}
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
          {/* Left vertical PRESETS rail — expands by safe-area-inset-left so iPhone landscape Dynamic Island never squishes cards */}
          <aside
            aria-label="Character presets"
            className="absolute inset-y-0 left-0 z-10 flex w-[calc(92px+env(safe-area-inset-left))] short:w-[calc(82px+env(safe-area-inset-left))] tall-sm:w-[calc(116px+env(safe-area-inset-left))] flex-col border-r border-white/25 bg-black/56 pl-[max(0.5rem,env(safe-area-inset-left))] pr-2 pt-2 short:pt-1.5 pb-2 short:pb-1.5 select-none"
          >
            <div className="shrink-0 border-b border-white/45 pb-1 text-center">
              <span className="font-display text-[11px] short:text-[10px] tall-sm:text-xs font-semibold uppercase tracking-[0.12em] text-white/95">
                PRESETS
              </span>
            </div>

            <div className="mt-1.5 flex-1 overflow-y-auto overscroll-contain touch-pan-y space-y-1.5 pr-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {visiblePresets.map((preset) => {
                const active = preset.id === selectedAvatarId;
                const isLoading = loadingAvatarId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    aria-pressed={active}
                    className={`group relative block w-full aspect-[1/0.88] overflow-hidden bg-[#27201a] text-left transition-transform active:scale-[0.97] ${
                      active
                        ? 'border-2 border-[#f5d90a] shadow-[0_0_10px_rgba(245,217,10,0.38)]'
                        : 'border border-white/45 hover:border-white/85'
                    }`}
                  >
                    <img
                      src={preset.thumbnailUrl}
                      alt={preset.label}
                      draggable={false}
                      className="h-full w-full object-cover object-[50%_14%] scale-125"
                    />
                    {isLoading && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/55">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#f5d90a]" />
                      </span>
                    )}
                    <span className="absolute top-0 right-0 flex h-[14px] w-[16px] tall-sm:h-[17px] tall-sm:w-[20px] items-center justify-center bg-[#f1f2f4]/95 shadow-sm">
                      <PresetBadgeIcon icon={preset.icon} />
                    </span>
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/92 via-black/72 to-transparent px-1 pt-2.5 pb-0.5 text-center">
                      <span className="block truncate font-display text-[8px] tall-sm:text-[10px] font-bold uppercase tracking-wider text-white">
                        {preset.label}
                      </span>
                    </div>
                    {active && (
                      <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[#f5d90a]" />
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Top-right Log in button — shown ONLY for guests (never show Log out here; Log out lives in Settings) */}
          {!isSignedIn && (
            <div className="absolute top-2.5 short:top-2 right-[max(0.75rem,env(safe-area-inset-right))] z-10 flex items-center gap-1.5 select-none">
              <button
                type="button"
                onClick={handleOpenAuth}
                className="flex h-8 short:h-7 tall-sm:h-10 min-w-[84px] short:min-w-[74px] tall-sm:min-w-[116px] items-center justify-center bg-[#f5d90a] px-3.5 short:px-3 tall-sm:px-5 font-display text-xs short:text-[11px] tall-sm:text-sm font-bold text-[#0c0c0e] shadow-md transition-colors hover:bg-[#ffe424] active:scale-[0.98]"
              >
                Log in
              </button>
            </div>
          )}

          {/* Bottom-center Customize drawer + button */}
          <div className="pointer-events-none absolute left-[calc(100px+env(safe-area-inset-left))] short:left-[calc(90px+env(safe-area-inset-left))] tall-sm:left-0 right-[calc(108px+env(safe-area-inset-right))] short:right-[calc(100px+env(safe-area-inset-right))] tall-sm:right-0 bottom-[max(0.65rem,env(safe-area-inset-bottom))] z-10 flex flex-col items-center">
            {customizeOpen && (
              <div className="pointer-events-auto mb-2 w-full max-w-[232px] short:max-w-[220px] tall-sm:max-w-[270px] max-h-[65vh] overflow-y-auto border border-white/25 bg-[#12100e]/95 p-2.5 short:p-2 text-white shadow-2xl">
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
                    if (e.key === 'Enter') {
                      setCustomizeOpen(false);
                    }
                  }}
                  placeholder="Enter driver name"
                  className="select-text mt-1 h-8 short:h-7 w-full border border-white/40 bg-black/65 px-2 text-xs text-white outline-none focus:border-[#f5d90a]"
                />
                <div className="mt-2 flex items-center justify-between gap-1">
                  {(['all', 'male', 'female'] as const).map((g) => {
                    const selected = genderFilter === g;
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => {
                          playUiClickSound();
                          setGenderFilter(g);
                        }}
                        className={`flex-1 h-7 short:h-6 text-[10px] font-bold uppercase tracking-wider transition-colors ${
                          selected
                            ? 'bg-[#f5d90a] text-[#0c0c0e]'
                            : 'border border-white/25 bg-black/50 text-white/80 hover:text-white'
                        }`}
                      >
                        {g === 'all' ? 'All (6)' : g === 'male' ? 'Men' : 'Women'}
                      </button>
                    );
                  })}
                </div>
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

            <button
              type="button"
              onClick={() => {
                playUiClickSound();
                setCustomizeOpen((v) => !v);
              }}
              className="pointer-events-auto flex h-8 short:h-7 tall-sm:h-10 tall-sm:min-w-[152px] items-center justify-center gap-1.5 bg-black/72 px-3 short:px-2.5 tall-sm:px-5 font-display text-xs short:text-[11px] tall-sm:text-sm font-semibold text-white transition-colors hover:bg-black/86 active:scale-[0.98]"
            >
              <SlidersHorizontal className="h-3 w-3 tall-sm:h-4 tall-sm:w-4 text-white" strokeWidth={2.2} />
              <span>Customize</span>
            </button>
          </div>

          {/* Bottom-right Continue (first-time guest only) or Done (when manually changing driver) */}
          <div className="absolute right-[max(0.65rem,env(safe-area-inset-right))] bottom-[max(0.65rem,env(safe-area-inset-bottom))] z-20 select-none">
            <button
              type="button"
              onClick={handleContinueClick}
              className="flex h-8 short:h-7 tall-sm:h-10 tall-sm:min-w-[132px] items-center justify-center gap-1.5 border-b-[3px] border-[#f5d90a] bg-black/78 px-3 short:px-2.5 tall-sm:px-5 font-display text-xs short:text-[11px] tall-sm:text-sm font-semibold text-white transition-colors hover:bg-black/92 active:scale-[0.98]"
            >
              {openedManually || isSignedIn ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#f5d90a]" strokeWidth={2.8} />
                  <span>Done</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 tall-sm:h-3.5 tall-sm:w-3.5 fill-white text-white" />
                  <span>Continue</span>
                </>
              )}
            </button>
          </div>
        </>
      ) : (
        /* SIGN IN / SIGN UP overlay (compact, landscape-safe, visualViewport keyboard-aware, no backdrop-blur) */
        <div
          ref={authOverlayRef}
          className="fixed inset-x-0 top-0 z-20 flex h-full flex-col overflow-hidden bg-black/58"
        >
          {/* Single compact header bar: BACK on left, SIGN IN / SIGN UP tabs centered on short landscape */}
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

          {/* Scrollable content area using my-auto (never justify-center on a scroll container) */}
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
                {/* Tab bar above yellow band on portrait/desktop (moved into header on short landscape) */}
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

                {/* Full-width dark band bounded by crisp thin yellow horizontal lines */}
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

                    {/* Responsive field grid: single column in portrait/desktop, 2-column compact in landscape */}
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

                {/* Primary yellow CTA below bottom yellow line — compact row on landscape */}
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
