import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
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
  signOutAccount,
  signUpWithEmail,
  subscribeAuthSession,
  type AuthSessionState,
} from '../world/supabaseAuth';

export type CharacterScreenMode = 'select' | 'auth';
type AuthTab = 'signin' | 'signup';
type GenderFilter = 'all' | 'male' | 'female';

interface CharacterSelectScreenProps {
  initialMode?: CharacterScreenMode;
  onContinue: () => void;
  onAuthSuccess: () => void;
}

function PresetBadgeIcon({ icon }: { icon: DriverAvatarPreset['icon'] }) {
  const cls = 'h-3 w-3 text-[#18181b]';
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
  onContinue,
  onAuthSuccess,
}) => {
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<CharacterRoomHandle | null>(null);
  const dragStateRef = useRef<{ active: boolean; pointerId: number; lastX: number }>({
    active: false,
    pointerId: -1,
    lastX: 0,
  });

  const [profile, setProfile] = useState(() => getDriverProfile());
  const [selectedAvatarId, setSelectedAvatarId] = useState(() => getDriverProfile().avatarId);
  const [loadingAvatarId, setLoadingAvatarId] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<AuthSessionState>(() => getAuthSessionState());
  const [mode, setMode] = useState<CharacterScreenMode>(initialMode);
  const [authTab, setAuthTab] = useState<AuthTab>('signin');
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
  const [googleOAuthUrl, setGoogleOAuthUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const anyBusy = busy || googleBusy;

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    const unsubProfile = subscribeDriverProfile((next) => {
      setProfile(next);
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
      } else {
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
        // Switch user to Sign In with their email pre-filled so they log in with the same credentials
        setAuthTab('signin');
        setPassword('');
        setConfirmPassword('');
        setInfoMsg(res.message);
        return;
      }

      const res = await signInWithEmail({ email, password });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setInfoMsg(res.message);
      setPassword('');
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

  const handleSignOut = async () => {
    if (anyBusy) return;
    playUiClickSound();
    setBusy(true);
    try {
      await signOutAccount();
    } finally {
      setBusy(false);
    }
  };

  const handleContinueClick = () => {
    playUiClickSound();
    commitSelection();
    onContinue();
  };

  return (
    <div className="fixed inset-0 z-30 h-dvh w-screen overflow-hidden bg-[#16110d] select-none font-sans">
      {/* Live 3D loft dressing room (drag horizontally to rotate character) */}
      <div
        ref={canvasHostRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`absolute inset-0 h-full w-full touch-none ${
          mode === 'select' ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
        }`}
      />

      {mode === 'select' ? (
        <>
          {/* Left vertical PRESETS rail */}
          <aside
            aria-label="Character presets"
            className="absolute inset-y-0 left-0 z-10 flex w-[112px] sm:w-[132px] flex-col border-r border-white/25 bg-black/52 pl-[max(0.5rem,env(safe-area-inset-left))] pr-2.5 pt-3 pb-3"
          >
            <div className="shrink-0 border-b border-white/45 pb-1.5 text-center">
              <span className="font-display text-[13px] sm:text-sm font-semibold uppercase tracking-[0.14em] text-white/95">
                PRESETS
              </span>
            </div>

            <div className="mt-2.5 flex-1 overflow-y-auto space-y-2 pr-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {visiblePresets.map((preset) => {
                const active = preset.id === selectedAvatarId;
                const isLoading = loadingAvatarId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    aria-pressed={active}
                    className={`group relative block w-full aspect-[1/0.92] overflow-hidden bg-[#27201a] text-left transition-transform active:scale-[0.97] ${
                      active
                        ? 'border-2 border-[#f5d90a] shadow-[0_0_12px_rgba(245,217,10,0.38)]'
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
                        <Loader2 className="h-4 w-4 animate-spin text-[#f5d90a]" />
                      </span>
                    )}
                    {/* Crisp top-right white icon badge */}
                    <span className="absolute top-0 right-0 flex h-[18px] w-[22px] items-center justify-center bg-[#f1f2f4] shadow-sm">
                      <PresetBadgeIcon icon={preset.icon} />
                    </span>
                    {/* Bottom dark label bar */}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/92 via-black/72 to-transparent px-1 pt-3 pb-1 text-center">
                      <span className="block truncate font-display text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-white">
                        {preset.label}
                      </span>
                    </div>
                    {active && (
                      <span className="absolute inset-x-0 bottom-0 h-[4px] bg-[#f5d90a]" />
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Top-right account action (no FPS badge) */}
          <div className="absolute top-3.5 right-[max(1rem,env(safe-area-inset-right))] z-10 flex items-center gap-2">
            {authSession.userId ? (
              <>
                <div className="hidden sm:flex flex-col items-end border border-white/20 bg-black/68 px-3 py-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#f5d90a]">
                    Signed In
                  </span>
                  <span className="max-w-[180px] truncate text-xs text-white/95">
                    {authSession.email ?? profile.displayName}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSignOut}
                  className="flex h-10 items-center gap-1.5 bg-[#f5d90a] px-4 font-display text-sm font-bold text-[#0c0c0e] shadow-md transition-colors hover:bg-[#ffe424] active:scale-[0.98] disabled:opacity-60"
                >
                  <LogOut className="h-4 w-4" strokeWidth={2.5} />
                  <span>Log out</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleOpenAuth}
                className="flex h-10 sm:h-11 min-w-[108px] sm:min-w-[128px] items-center justify-center bg-[#f5d90a] px-5 font-display text-sm sm:text-base font-bold text-[#0c0c0e] shadow-md transition-colors hover:bg-[#ffe424] active:scale-[0.98]"
              >
                Log in
              </button>
            )}
          </div>

          {/* Bottom-center Customize drawer + button */}
          <div className="pointer-events-none absolute left-[120px] sm:left-0 right-3 sm:right-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-10 flex flex-col items-start sm:items-center">
            {customizeOpen && (
              <div className="pointer-events-auto mb-2.5 w-[232px] sm:w-[290px] border border-white/25 bg-[#12100e]/94 p-3 text-white shadow-2xl">
                <label className="block text-[10px] font-bold uppercase tracking-[0.14em] text-white/70">
                  Driver Name
                </label>
                <input
                  type="text"
                  maxLength={28}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setCustomizeOpen(false);
                    }
                  }}
                  placeholder="Enter driver name"
                  className="mt-1 h-9 w-full border border-white/40 bg-black/65 px-2.5 text-sm text-white outline-none focus:border-[#f5d90a]"
                />
                <div className="mt-2.5 flex items-center justify-between gap-1.5">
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
                        className={`flex-1 h-8 text-[11px] font-bold uppercase tracking-wider transition-colors ${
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
                  className="mt-2.5 h-8 w-full border border-[#f5d90a]/80 bg-[#f5d90a]/15 font-display text-xs font-bold uppercase tracking-wider text-[#f5d90a] hover:bg-[#f5d90a]/25"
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
              className="pointer-events-auto flex h-10 sm:h-11 sm:min-w-[172px] items-center justify-center gap-2 bg-black/68 px-3 sm:px-5 font-display text-xs sm:text-base font-semibold text-white transition-colors hover:bg-black/82 active:scale-[0.98]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-white" strokeWidth={2.2} />
              <span>Customize</span>
            </button>
          </div>

          {/* Bottom-right Continue button */}
          <div className="absolute right-[max(0.75rem,env(safe-area-inset-right))] sm:right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-10">
            <button
              type="button"
              onClick={handleContinueClick}
              className="flex h-10 sm:h-11 sm:min-w-[152px] items-center justify-center gap-1.5 sm:gap-2 border-b-[3px] border-[#f5d90a] bg-black/72 px-3.5 sm:px-5 font-display text-xs sm:text-base font-semibold text-white transition-colors hover:bg-black/86 active:scale-[0.98]"
            >
              <Play className="h-3.5 w-3.5 sm:h-4 sm:w-4 fill-white text-white" />
              <span>Continue</span>
            </button>
          </div>
        </>
      ) : (
        /* SIGN IN / SIGN UP overlay matching IMG_6419 (no backdrop-blur over WebGL) */
        <div className="absolute inset-0 z-20 flex flex-col overflow-y-auto bg-black/52">
          {/* Top-left yellow BACK chevron */}
          <div className="flex shrink-0 items-center px-5 pt-4 pb-2 pl-[max(1.25rem,env(safe-area-inset-left))]">
            <button
              type="button"
              disabled={anyBusy}
              onClick={handleBackFromAuth}
              className="flex items-center gap-2.5 text-white transition-opacity hover:opacity-85 disabled:opacity-50"
            >
              <svg viewBox="0 0 26 24" className="h-5 w-5" fill="none" aria-hidden="true">
                <path
                  d="M15 2L5 12L15 22L18 19L11 12L18 5L15 2Z"
                  fill="#f5d90a"
                />
                <rect
                  x="16.5"
                  y="9"
                  width="6"
                  height="6"
                  transform="rotate(45 19.5 12)"
                  fill="#f5d90a"
                />
              </svg>
              <span className="font-display text-sm sm:text-base font-semibold uppercase tracking-wider">
                BACK
              </span>
            </button>
          </div>

          <form
            onSubmit={handleSubmitAuth}
            className="flex flex-1 flex-col items-center justify-center py-2 pb-6"
          >
            {/* Subtle centered SIGN IN / SIGN UP header bar above top yellow line */}
            <div className="flex w-full items-center justify-center gap-8 bg-black/45 py-2 mb-3">
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => handleSwitchTab('signin')}
                className={`font-display text-sm sm:text-base font-bold uppercase tracking-[0.14em] transition-colors ${
                  authTab === 'signin'
                    ? 'text-[#f5d90a] border-b-2 border-[#f5d90a] pb-0.5'
                    : 'text-white/60 hover:text-white/90 pb-0.5'
                }`}
              >
                SIGN IN
              </button>
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => handleSwitchTab('signup')}
                className={`font-display text-sm sm:text-base font-bold uppercase tracking-[0.14em] transition-colors ${
                  authTab === 'signup'
                    ? 'text-[#f5d90a] border-b-2 border-[#f5d90a] pb-0.5'
                    : 'text-white/60 hover:text-white/90 pb-0.5'
                }`}
              >
                SIGN UP
              </button>
            </div>

            {/* Full-width dark band bounded by crisp thin yellow horizontal lines */}
            <div className="w-full border-y-[1.5px] border-[#f5d90a] bg-black/70 px-5 py-5 sm:py-7">
              <div className="mx-auto w-full max-w-[360px] space-y-3">
                {authSession.ready && !authSession.configured && (
                  <div className="border border-amber-400/50 bg-amber-950/60 px-3 py-2 text-xs leading-relaxed text-amber-100">
                    Cloud sign-in is not connected yet. Save{' '}
                    <span className="font-mono font-semibold text-[#f5d90a]">SUPABASE_URL</span>{' '}
                    and{' '}
                    <span className="font-mono font-semibold text-[#f5d90a]">
                      SUPABASE_ANON_KEY
                    </span>{' '}
                    in your Vercel project settings and redeploy, or tap BACK to continue offline.
                  </div>
                )}

                <button
                  type="button"
                  disabled={anyBusy || !authSession.configured}
                  onClick={handleGoogleSignIn}
                  className="flex h-11 w-full items-center justify-center gap-2.5 rounded-[3px] bg-white px-4 text-sm sm:text-[15px] font-bold text-[#111827] shadow-md transition-colors hover:bg-neutral-100 active:scale-[0.99] disabled:opacity-55"
                >
                  {googleBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#111827]" />
                  ) : (
                    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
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
                    className="flex h-10 w-full items-center justify-center rounded-[3px] border border-[#f5d90a] bg-[#f5d90a]/15 px-4 font-display text-xs font-bold uppercase tracking-wider text-[#f5d90a] hover:bg-[#f5d90a]/25"
                  >
                    Open Google Sign-In
                  </a>
                )}

                <div className="flex items-center gap-3 py-0.5">
                  <span className="h-px flex-1 bg-white/25" />
                  <span className="font-display text-[11px] font-semibold uppercase tracking-[0.18em] text-white/60">
                    OR
                  </span>
                  <span className="h-px flex-1 bg-white/25" />
                </div>

                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email"
                  disabled={anyBusy}
                  className="h-11 w-full rounded-[3px] border border-white/80 bg-black/55 px-3.5 text-sm sm:text-base text-white placeholder:text-white/55 outline-none focus:border-[#f5d90a] disabled:opacity-60"
                />

                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={authTab === 'signup' ? 'new-password' : 'current-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    disabled={anyBusy}
                    className="h-11 w-full rounded-[3px] border border-white/80 bg-black/55 pl-3.5 pr-10 text-sm sm:text-base text-white placeholder:text-white/55 outline-none focus:border-[#f5d90a] disabled:opacity-60"
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-white/65 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {authTab === 'signup' && (
                  <div className="relative">
                    <input
                      type={showConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm Password"
                      disabled={anyBusy}
                      className="h-11 w-full rounded-[3px] border border-white/80 bg-black/55 pl-3.5 pr-10 text-sm sm:text-base text-white placeholder:text-white/55 outline-none focus:border-[#f5d90a] disabled:opacity-60"
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowConfirm((v) => !v)}
                      aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-white/65 hover:text-white"
                    >
                      {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                )}

                {authTab === 'signin' && (
                  <div className="pt-1 text-center">
                    <button
                      type="button"
                      disabled={anyBusy || !authSession.configured}
                      onClick={handleForgotPassword}
                      className="font-display text-xs font-bold uppercase tracking-[0.12em] text-white/95 hover:text-[#f5d90a] disabled:opacity-45"
                    >
                      FORGOT YOUR PASSWORD?
                    </button>
                  </div>
                )}

                {errorMsg && (
                  <p
                    role="alert"
                    className="border border-red-400/55 bg-red-950/70 px-3 py-2 text-center text-xs font-medium text-red-100"
                  >
                    {errorMsg}
                  </p>
                )}

                {infoMsg && (
                  <p
                    role="status"
                    className="border border-emerald-400/55 bg-emerald-950/70 px-3 py-2 text-center text-xs font-medium text-emerald-100"
                  >
                    {infoMsg}
                  </p>
                )}
              </div>
            </div>

            {/* Primary yellow CTA below bottom yellow line */}
            <div className="mt-5 flex flex-col items-center gap-2.5">
              <button
                type="submit"
                disabled={anyBusy || !authSession.configured}
                className="flex h-11 min-w-[172px] items-center justify-center gap-2 bg-[#f5d90a] px-8 font-display text-base font-bold text-[#0c0c0e] shadow-lg transition-colors hover:bg-[#ffe424] active:scale-[0.98] disabled:opacity-55"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{authTab === 'signup' ? 'Sign up' : 'Log in'}</span>
              </button>

              <button
                type="button"
                disabled={anyBusy}
                onClick={() => handleSwitchTab(authTab === 'signin' ? 'signup' : 'signin')}
                className="text-xs font-medium text-white/80 hover:text-[#f5d90a] disabled:opacity-50"
              >
                {authTab === 'signin'
                  ? "Don't have an account? Sign up"
                  : 'Already have an account? Sign in'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
