import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Armchair,
  Backpack,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Footprints,
  Glasses,
  Layers,
  Loader2,
  Package,
  Palette,
  PersonStanding,
  RotateCcw,
  Scissors,
  Search,
  Shirt,
  Smile,
  Sparkles,
  UserRound,
  VenetianMask,
  Watch,
  X,
} from 'lucide-react';
import {
  mountCharacterRoomScene,
  type CharacterRoomHandle,
  type DressingRoomStatus,
  type RoomCameraFocus,
} from '../world/characterRoomScene';
import {
  getDriverProfile,
  setDriverProfile,
  subscribeDriverProfile,
} from '../world/driverAvatars';
import {
  MODULAR_ANIMS,
  MODULAR_BUILD_PRESETS,
  MODULAR_EYE_COLORS,
  MODULAR_HAIR_COLORS,
  MODULAR_SKIN_TONES,
  createDefaultModularConfig,
  getAccessoriesForSex,
  getFacePresetsForSex,
  getGarmentsForSex,
  getHairPresetsForSex,
  getPacksForSex,
  loadSavedModularConfig,
  sanitizeModularConfigForSex,
  saveModularConfig,
  type ModularAnimCategory,
  type ModularAppearanceCategory,
  type ModularCharacterConfig,
  type ModularSectionTab,
  type ModularSex,
  type ModularWardrobeCategory,
} from '../world/modularCatalog';
import { disposeModularThumbStudio } from '../world/modularThumbRenderer';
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
import {
  ModularAccessoryThumb,
  ModularAnimThumb,
  ModularFaceThumb,
  ModularGarmentThumb,
  ModularHairThumb,
  ModularPackThumb,
} from './ModularThumb';

export type CharacterScreenMode = 'select' | 'auth';
export type AuthTab = 'signin' | 'signup';

interface CharacterSelectScreenProps {
  initialMode?: CharacterScreenMode;
  initialAuthTab?: AuthTab;
  openedManually?: boolean;
  onContinue: () => void;
  onAuthSuccess: () => void;
  onCancel?: () => void;
}

const WARDROBE_RAILS: ReadonlyArray<{
  id: ModularWardrobeCategory;
  label: string;
  focus: RoomCameraFocus;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'hats',
    label: 'Hats & Helmets',
    focus: 'head',
    icon: ({ className }) => (
      <svg viewBox="0 0 24 24" className={className} fill="currentColor">
        <path d="M4 15c0-4.5 3.6-8 8-8s8 3.5 8 8h2v2H2v-2h2z" />
      </svg>
    ),
  },
  { id: 'glasses', label: 'Eyewear', focus: 'head', icon: Glasses },
  { id: 'masks', label: 'Masks & Chains', focus: 'head', icon: VenetianMask },
  { id: 'tops', label: 'Tops & Dresses', focus: 'full', icon: Shirt },
  { id: 'outerwear', label: 'Jackets & Coats', focus: 'full', icon: Layers },
  {
    id: 'bottoms',
    label: 'Pants & Skirts',
    focus: 'full',
    icon: ({ className }) => (
      <svg viewBox="0 0 24 24" className={className} fill="currentColor">
        <path d="M6 3h12l1 18h-4.5L12 10.5 9.5 21H5L6 3z" />
      </svg>
    ),
  },
  { id: 'shoes', label: 'Shoes & Boots', focus: 'shoes', icon: Footprints },
  { id: 'bags', label: 'Bags & Gear', focus: 'bag', icon: Backpack },
  { id: 'watches', label: 'Watches', focus: 'full', icon: Watch },
];

const APPEARANCE_RAILS: ReadonlyArray<{
  id: ModularAppearanceCategory;
  label: string;
  focus: RoomCameraFocus;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'face', label: 'Face / Head', focus: 'head', icon: UserRound },
  { id: 'hair', label: 'Hair & Color', focus: 'head', icon: Scissors },
  { id: 'skin', label: 'Skin Tone', focus: 'head', icon: Palette },
  { id: 'eyes', label: 'Eye Color', focus: 'head', icon: Eye },
  { id: 'build', label: 'Body Build', focus: 'full', icon: PersonStanding },
];

const ANIMATION_RAILS: ReadonlyArray<{
  id: ModularAnimCategory;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'idle', label: 'Stand / Idle', icon: PersonStanding },
  { id: 'walk', label: 'Walk Styles', icon: Footprints },
  { id: 'run', label: 'Run & Jump', icon: Activity },
  { id: 'emote', label: 'Emotes', icon: Sparkles },
  { id: 'phone', label: 'Phone Poses', icon: Smile },
  { id: 'sit', label: 'Sit Down', icon: Armchair },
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

  const [config, setConfig] = useState<ModularCharacterConfig>(() => loadSavedModularConfig());
  const [nameDraft, setNameDraft] = useState(() => getDriverProfile().displayName);
  const [editingName, setEditingName] = useState(false);

  const [sectionTab, setSectionTab] = useState<ModularSectionTab>('wardrobe');
  const [wardrobeCat, setWardrobeCat] = useState<ModularWardrobeCategory>('tops');
  const [appearanceCat, setAppearanceCat] = useState<ModularAppearanceCategory>('face');
  const [animCat, setAnimCat] = useState<ModularAnimCategory>('idle');
  const [searchQuery, setSearchQuery] = useState('');

  const [roomStatus, setRoomStatus] = useState<DressingRoomStatus>({
    loading: true,
    loadProgress: 4,
    loadStage: 'Loading character...',
    garmentBusy: false,
    error: null,
  });

  const [authSession, setAuthSession] = useState<AuthSessionState>(() => getAuthSessionState());
  const [mode, setMode] = useState<CharacterScreenMode>(initialMode);
  const [authTab, setAuthTab] = useState<AuthTab>(initialAuthTab);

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

  useEffect(() => { setMode(initialMode); }, [initialMode]);
  useEffect(() => { setAuthTab(initialAuthTab); }, [initialAuthTab]);

  useEffect(() => {
    const unsubProfile = subscribeDriverProfile((next) => setNameDraft(next.displayName));
    const unsubAuth = subscribeAuthSession(setAuthSession);
    return () => { unsubProfile(); unsubAuth(); };
  }, []);

  useEffect(() => {
    if (!authLoadingText) { setAuthLinePct(18); return; }
    const timer = window.setInterval(() => {
      setAuthLinePct((prev) =>
        prev >= 90 ? prev : Math.min(90, prev + Math.max(1.5, (90 - prev) * 0.16)),
      );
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
    const handle = mountCharacterRoomScene(host, {
      initialConfig: config,
      onStatusChange: setRoomStatus,
    });
    roomRef.current = handle;
    return () => {
      handle.dispose();
      roomRef.current = null;
      disposeModularThumbStudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    roomRef.current?.setDimmed(mode === 'auth');
  }, [mode]);

  useEffect(() => {
    if (!roomRef.current) return;
    if (sectionTab === 'appearance') {
      const r = APPEARANCE_RAILS.find((x) => x.id === appearanceCat);
      roomRef.current.setCameraFocus(r?.focus ?? 'head');
    } else if (sectionTab === 'wardrobe') {
      const r = WARDROBE_RAILS.find((x) => x.id === wardrobeCat);
      roomRef.current.setCameraFocus(r?.focus ?? 'full');
    } else if (sectionTab === 'animations' && animCat === 'sit') {
      roomRef.current.setCameraFocus('sit');
    } else {
      roomRef.current.setCameraFocus('full');
    }
  }, [sectionTab, appearanceCat, wardrobeCat, animCat]);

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

  const applyConfigPatch = useCallback((patch: Partial<ModularCharacterConfig>) => {
    playUiClickSound();
    setConfig((prev) => {
      const merged = { ...prev, ...patch };
      const sanitized = sanitizeModularConfigForSex(merged, merged.sex);
      saveModularConfig(sanitized);
      roomRef.current?.setConfig(sanitized);
      return sanitized;
    });
  }, []);

  const switchSex = (targetSex: ModularSex) => {
    if (targetSex === config.sex) return;
    playUiClickSound();
    setConfig((prev) => {
      const next = sanitizeModularConfigForSex({ ...prev, sex: targetSex }, targetSex);
      saveModularConfig(next);
      roomRef.current?.setConfig(next);
      return next;
    });
  };

  const facesForSex = useMemo(() => getFacePresetsForSex(config.sex), [config.sex]);
  const activeFaceIdx = Math.max(0, facesForSex.findIndex((f) => f.id === config.facePresetId));
  const activeFace = facesForSex[activeFaceIdx] ?? facesForSex[0];

  const cyclePerson = (dir: -1 | 1) => {
    if (facesForSex.length === 0) return;
    const nextIdx = (activeFaceIdx + dir + facesForSex.length) % facesForSex.length;
    const f = facesForSex[nextIdx];
    applyConfigPatch({
      facePresetId: f.id,
      skinHex: f.skinHex,
      eyeHex: f.eyeHex,
      hairStyleId: f.hairStyleId,
      hairColor: f.hairColor,
    });
  };

  const equippedTags = useMemo(() => {
    const tags: Array<{ key: string; label: string; clear: () => void }> = [];
    if (config.hatId !== 'none') tags.push({ key: 'hat', label: 'Hat / Helmet', clear: () => applyConfigPatch({ hatId: 'none' }) });
    if (config.glassesId !== 'none') tags.push({ key: 'gls', label: 'Eyewear', clear: () => applyConfigPatch({ glassesId: 'none' }) });
    if (config.maskId !== 'none') tags.push({ key: 'mask', label: 'Mask / Chain', clear: () => applyConfigPatch({ maskId: 'none' }) });
    if (config.outerwearId !== 'none') tags.push({ key: 'out', label: 'Jacket / Coat', clear: () => applyConfigPatch({ outerwearId: 'none' }) });
    if (config.topId !== 'none') tags.push({ key: 'top', label: 'Top / Dress', clear: () => applyConfigPatch({ topId: 'none' }) });
    if (config.bottomId !== 'none') tags.push({ key: 'bot', label: 'Bottoms', clear: () => applyConfigPatch({ bottomId: 'none' }) });
    if (config.footwearId !== 'none') tags.push({ key: 'shoe', label: 'Shoes', clear: () => applyConfigPatch({ footwearId: 'none' }) });
    if (config.bagId !== 'none') tags.push({ key: 'bag', label: 'Backpack', clear: () => applyConfigPatch({ bagId: 'none' }) });
    if (config.watchId !== 'none') tags.push({ key: 'watch', label: 'Watch', clear: () => applyConfigPatch({ watchId: 'none' }) });
    return tags;
  }, [config, applyConfigPatch]);

  const normQ = searchQuery.trim().toLowerCase();

  const garmentItems = useMemo(() => {
    if (
      wardrobeCat !== 'tops' &&
      wardrobeCat !== 'outerwear' &&
      wardrobeCat !== 'bottoms' &&
      wardrobeCat !== 'shoes'
    ) return [];
    const list = getGarmentsForSex(wardrobeCat, config.sex);
    if (!normQ) return list;
    return list.filter((it) => it.id === 'none' || it.label.toLowerCase().includes(normQ) || it.shortLabel.toLowerCase().includes(normQ));
  }, [wardrobeCat, config.sex, normQ]);

  const accessoryItems = useMemo(() => {
    if (
      wardrobeCat !== 'hats' &&
      wardrobeCat !== 'glasses' &&
      wardrobeCat !== 'masks' &&
      wardrobeCat !== 'bags' &&
      wardrobeCat !== 'watches'
    ) return [];
    const list = getAccessoriesForSex(wardrobeCat, config.sex);
    if (!normQ) return list;
    return list.filter((it) => it.id === 'none' || it.label.toLowerCase().includes(normQ) || it.shortLabel.toLowerCase().includes(normQ));
  }, [wardrobeCat, config.sex, normQ]);

  const hairPresets = useMemo(() => getHairPresetsForSex(config.sex), [config.sex]);
  const packsForSex = useMemo(() => getPacksForSex(config.sex), [config.sex]);
  const animsForCat = useMemo(
    () => MODULAR_ANIMS.filter((a) => a.category === animCat && (!normQ || a.label.toLowerCase().includes(normQ))),
    [animCat, normQ],
  );

  const activeFieldVal = (cat: ModularWardrobeCategory): string => {
    switch (cat) {
      case 'hats': return config.hatId;
      case 'glasses': return config.glassesId;
      case 'masks': return config.maskId;
      case 'tops': return config.topId;
      case 'outerwear': return config.outerwearId;
      case 'bottoms': return config.bottomId;
      case 'shoes': return config.footwearId;
      case 'bags': return config.bagId;
      case 'watches': return config.watchId;
    }
  };

  const patchForCat = (cat: ModularWardrobeCategory, id: string): Partial<ModularCharacterConfig> => {
    switch (cat) {
      case 'hats': return { hatId: id };
      case 'glasses': return { glassesId: id };
      case 'masks': return { maskId: id };
      case 'tops': return id.startsWith('top_dress_') ? { topId: id, bottomId: 'none' } : { topId: id };
      case 'outerwear': return { outerwearId: id };
      case 'bottoms':
        return config.topId.startsWith('top_dress_') && id !== 'none'
          ? { topId: config.sex === 'female' ? 'top_f_tee_white' : 'top_m_tee_white', bottomId: id }
          : { bottomId: id };
      case 'shoes': return { footwearId: id };
      case 'bags': return { bagId: id };
      case 'watches': return { watchId: id };
    }
  };

  const handleBackExit = () => {
    playUiClickSound();
    saveModularConfig(config);
    setDriverProfile({ displayName: nameDraft.trim().slice(0, 28) || 'Driver' });
    onContinue();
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
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
  };

  // Auth handlers
  const handleInputFocus = useCallback((e: React.FocusEvent<HTMLInputElement>) => {
    const target = e.currentTarget;
    window.setTimeout(() => target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 180);
  }, []);
  const handleBackFromAuth = () => {
    if (anyBusy) return;
    playUiClickSound();
    setErrorMsg(null); setInfoMsg(null); setGoogleOAuthUrl(null); clearOAuthError();
    if (openedManually && initialMode === 'auth' && onCancel) { onCancel(); return; }
    setMode('select');
  };
  const handleSwitchTab = (tab: AuthTab) => {
    if (anyBusy || tab === authTab) return;
    playUiClickSound();
    setAuthTab(tab); setErrorMsg(null); setInfoMsg(null); setGoogleOAuthUrl(null); clearOAuthError();
    setPassword(''); setConfirmPassword('');
  };
  const handleGoogleSignIn = async () => {
    if (anyBusy) return;
    playUiClickSound();
    setErrorMsg(null); setInfoMsg(null); setGoogleOAuthUrl(null); clearOAuthError();
    setGoogleBusy(true);
    try {
      const res = await signInWithGoogle();
      if (!res.ok) { setErrorMsg(res.message); return; }
      if (res.oauthUrl && res.oauthUrl.startsWith('https://')) {
        setGoogleOAuthUrl(res.oauthUrl);
        setInfoMsg(res.message);
      }
    } finally { setGoogleBusy(false); }
  };
  const handleSubmitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (anyBusy) return;
    playUiClickSound();
    setErrorMsg(null); setInfoMsg(null); setGoogleOAuthUrl(null); clearOAuthError();
    setBusy(true);
    try {
      if (authTab === 'signup') {
        const res = await signUpWithEmail({ email, password, confirmPassword });
        if (!res.ok) { setErrorMsg(res.message); return; }
        setPassword(''); setConfirmPassword('');
        if (!res.requiresEmailConfirm) {
          setAuthLinePct(82); setAuthLoadingText('Preparing your garage...'); onAuthSuccess(); return;
        }
        setAuthTab('signin'); setInfoMsg(res.message); return;
      }
      setAuthLoadingText('Signing in...');
      const res = await signInWithEmail({ email, password });
      if (!res.ok) { setAuthLoadingText(null); setErrorMsg(res.message); return; }
      setPassword(''); setAuthLinePct(76); setAuthLoadingText('Loading your garage...'); onAuthSuccess();
    } finally { setBusy(false); }
  };
  const handleForgotPassword = async () => {
    if (anyBusy) return;
    playUiClickSound();
    setErrorMsg(null); setInfoMsg(null); setGoogleOAuthUrl(null);
    setBusy(true);
    try {
      const res = await sendPasswordReset(email);
      if (!res.ok) setErrorMsg(res.message); else setInfoMsg(res.message);
    } finally { setBusy(false); }
  };

  const inputBaseClass =
    'select-text h-9 short:h-8 tall-sm:h-10 w-full rounded-[3px] border border-white/80 bg-black/60 px-2.5 text-[13px] short:text-xs text-white placeholder:text-white/55 outline-none focus:border-[#f5d90a] disabled:opacity-60';

  return (
    <div className="fixed inset-0 z-30 overflow-hidden bg-[#19130f] font-sans">
      {/* Full-viewport 3D Brick & Warm Wood Dressing Room */}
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

      {/* Non-blocking loading progress while real 3D character loads (all UI stays active!) */}
      {mode === 'select' && roomStatus.loading && (
        <>
          <div className="pointer-events-none fixed left-0 right-0 top-0 z-30 h-[2px] bg-white/10">
            <div
              className="h-full bg-[#f5d90a] transition-[width] duration-150"
              style={{ width: `${Math.max(6, Math.min(100, roomStatus.loadProgress))}%` }}
            />
          </div>
          <div className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-2 border border-white/20 bg-[#1a1510]/80 px-4 py-2.5 text-white backdrop-blur-sm">
            <Loader2 className="h-5 w-5 animate-spin text-[#f5d90a]" />
            <span className="text-[11px] font-bold uppercase tracking-[0.08em]">
              {roomStatus.loadStage || 'Loading character...'} {Math.round(roomStatus.loadProgress)}%
            </span>
          </div>
        </>
      )}

      {mode === 'select' ? (
        <>
          {/* TOP-LEFT: < BACK + Driver Name */}
          <div className="pointer-events-none fixed top-2.5 short:top-2 left-[max(0.75rem,env(safe-area-inset-left))] z-20 flex items-center gap-3 select-none">
            <button
              type="button"
              onClick={handleBackExit}
              className="pointer-events-auto flex items-center gap-1.5 text-white transition-opacity hover:opacity-85 active:scale-95"
            >
              <svg viewBox="0 0 26 24" className="h-4 w-4 tall-sm:h-5 tall-sm:w-5" fill="none" aria-hidden="true">
                <path d="M15 2L5 12L15 22L18 19L11 12L18 5L15 2Z" fill="#f5d90a" />
                <rect x="16.5" y="9" width="6" height="6" transform="rotate(45 19.5 12)" fill="#f5d90a" />
              </svg>
              <span className="font-display text-sm short:text-xs font-bold uppercase tracking-wider [text-shadow:0_1px_4px_rgba(0,0,0,0.9)]">
                BACK
              </span>
            </button>

            {editingName ? (
              <input
                type="text"
                autoFocus
                maxLength={28}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={() => {
                  setEditingName(false);
                  setDriverProfile({ displayName: nameDraft.trim().slice(0, 28) || 'Driver' });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setEditingName(false);
                    setDriverProfile({ displayName: nameDraft.trim().slice(0, 28) || 'Driver' });
                  }
                }}
                className="pointer-events-auto h-7 w-36 rounded-sm border border-[#f5d90a] bg-black/75 px-2 text-xs font-semibold text-white outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditingName(true)}
                className="pointer-events-auto truncate max-w-[160px] rounded-sm bg-black/42 px-2 py-0.5 text-xs font-semibold text-white/95 hover:bg-black/62"
              >
                {nameDraft || 'Driver'}
              </button>
            )}
          </div>

          {/* LEFT SECTION TABS */}
          <div className="pointer-events-auto fixed left-[max(0.75rem,env(safe-area-inset-left))] top-[15%] z-20 flex w-[138px] sm:w-[152px] flex-col gap-1.5 select-none">
            {(
              [
                { id: 'appearance', label: 'Appearance', icon: UserRound },
                { id: 'wardrobe', label: 'Wardrobe', icon: Shirt },
                { id: 'animations', label: 'Animations', icon: Sparkles },
                { id: 'packs', label: 'PACKS', icon: Package },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = sectionTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    playUiClickSound();
                    setSectionTab(t.id);
                    setSearchQuery('');
                  }}
                  className={`flex items-center gap-2.5 px-3 py-2 short:py-1.5 text-left text-xs font-bold tracking-wide transition-all border ${
                    active
                      ? 'bg-[#f4f5f7] text-[#111318] border-white shadow-md'
                      : 'bg-black/52 text-white/90 border-white/15 hover:bg-black/72'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* BOTTOM-LEFT: Equipped items quick-remove & DONE */}
          <div className="pointer-events-auto fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-20 flex w-[178px] sm:w-[196px] flex-col gap-1 border border-white/18 bg-black/78 p-2 select-none">
            {equippedTags.length === 0 ? (
              <div className="py-1 text-center text-[10px] font-medium text-white/65">
                All outer items removed
              </div>
            ) : (
              <div className="max-h-24 overflow-y-auto space-y-1 pr-0.5">
                {equippedTags.map((tag) => (
                  <div
                    key={tag.key}
                    className="flex items-center justify-between gap-1 border-b border-white/10 pb-0.5 text-[10px] font-semibold uppercase text-white/90"
                  >
                    <span className="truncate">{tag.label}</span>
                    <button
                      type="button"
                      title={`Remove ${tag.label}`}
                      onClick={tag.clear}
                      className="text-red-400 hover:text-red-300"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-1 pt-1">
              <button
                type="button"
                onClick={() => {
                  const def = createDefaultModularConfig(config.sex);
                  saveModularConfig(def);
                  setConfig(def);
                  roomRef.current?.setConfig(def);
                  playUiClickSound();
                }}
                className="flex h-7 items-center justify-center gap-1 border border-white/20 bg-white/10 px-2 text-[10px] font-bold uppercase text-white/85 hover:bg-white/20"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
              <button
                type="button"
                onClick={handleBackExit}
                className="flex h-7 flex-1 items-center justify-center border border-[#f5d90a] bg-[#f5d90a]/20 text-[10px] font-bold uppercase tracking-wider text-white hover:bg-[#f5d90a]/35"
              >
                DONE
              </button>
            </div>
          </div>

          {/* RIGHT SIDEBAR */}
          <div className="pointer-events-auto fixed bottom-0 right-0 top-2 z-20 flex w-[238px] sm:w-[270px] flex-col pr-[max(0.25rem,env(safe-area-inset-right))] pb-[max(0.35rem,env(safe-area-inset-bottom))] select-none">
            {/* TOP-RIGHT CPM Balance Row (honest ₦ 0 & 0 coins matching reference layout) */}
            <div className="mr-10 mb-1.5 flex items-center justify-end gap-1.5">
              <div className="flex h-6 items-center gap-1.5 border border-white/20 bg-black/62 pl-1 pr-2">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#5cb85c] text-[10px] font-black text-white">
                  ₦
                </span>
                <span className="text-[11px] font-bold tabular-nums text-white">0</span>
              </div>
              <div className="flex h-6 items-center gap-1.5 border border-white/20 bg-black/62 pl-1 pr-2">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#f5c518] text-[9px] font-black text-[#181408]">
                  C
                </span>
                <span className="text-[11px] font-bold tabular-nums text-white">0</span>
              </div>
            </div>

            {/* < PERSON > & < MALE / FEMALE > */}
            <div className="mr-10 space-y-1 pb-1.5">
              <div className="flex h-7 items-center justify-between border border-white/18 bg-black/58 px-1">
                <button
                  type="button"
                  onClick={() => cyclePerson(-1)}
                  className="flex h-6 w-6 items-center justify-center text-white/85 hover:text-[#f5d90a]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="flex items-center gap-1.5 truncate text-[11px] font-bold uppercase tracking-wider text-white">
                  <UserRound className="h-3.5 w-3.5 text-[#f5d90a]" />
                  {activeFace?.label ?? 'PERSON'}
                </span>
                <button
                  type="button"
                  onClick={() => cyclePerson(1)}
                  className="flex h-6 w-6 items-center justify-center text-white/85 hover:text-[#f5d90a]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="flex h-7 items-center justify-between border border-white/18 bg-black/58 px-1">
                <button
                  type="button"
                  onClick={() => switchSex(config.sex === 'male' ? 'female' : 'male')}
                  className="flex h-6 w-6 items-center justify-center text-white/85 hover:text-[#f5d90a]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="text-[11px] font-bold uppercase tracking-wider text-white">
                  {config.sex === 'female' ? '♀ FEMALE' : '♂ MALE'}
                </span>
                <button
                  type="button"
                  onClick={() => switchSex(config.sex === 'male' ? 'female' : 'male')}
                  className="flex h-6 w-6 items-center justify-center text-white/85 hover:text-[#f5d90a]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {sectionTab !== 'packs' && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-white/50" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Filter ${sectionTab}...`}
                    className="h-6 w-full border border-white/15 bg-black/52 pl-6 pr-2 text-[10px] text-white placeholder:text-white/45 outline-none focus:border-[#f5d90a]"
                  />
                </div>
              )}
            </div>

            {/* Scrollable 3-column grid + Far-Right Vertical Icon Rail */}
            <div className="flex min-h-0 flex-1 gap-1 overflow-hidden">
              <div className="flex-1 overflow-y-auto pr-0.5 pb-4 [scrollbar-width:thin]">
                {/* WARDROBE */}
                {sectionTab === 'wardrobe' && (
                  <div className="grid grid-cols-3 gap-1">
                    {garmentItems.map((it) => {
                      const active = activeFieldVal(wardrobeCat) === it.id;
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() =>
                            applyConfigPatch(
                              patchForCat(wardrobeCat, active && it.id !== 'none' ? 'none' : it.id),
                            )
                          }
                          className={`group flex flex-col overflow-hidden border transition-all ${
                            active
                              ? 'border-[#f5d90a] bg-white/18 shadow-md'
                              : 'border-white/18 bg-black/55 hover:border-white/45'
                          }`}
                        >
                          <div className="aspect-square w-full overflow-hidden">
                            <ModularGarmentThumb item={it} />
                          </div>
                          <div
                            className={`w-full truncate px-1 py-0.5 text-center text-[8px] font-bold uppercase ${
                              active ? 'bg-[#f5d90a] text-[#0c0c0e]' : 'bg-black/72 text-white/90'
                            }`}
                          >
                            {active && it.id !== 'none' ? 'WEARING' : it.shortLabel}
                          </div>
                        </button>
                      );
                    })}

                    {accessoryItems.map((it) => {
                      const active = activeFieldVal(wardrobeCat) === it.id;
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() =>
                            applyConfigPatch(
                              patchForCat(wardrobeCat, active && it.id !== 'none' ? 'none' : it.id),
                            )
                          }
                          className={`group flex flex-col overflow-hidden border transition-all ${
                            active
                              ? 'border-[#f5d90a] bg-white/18 shadow-md'
                              : 'border-white/18 bg-black/55 hover:border-white/45'
                          }`}
                        >
                          <div className="aspect-square w-full overflow-hidden">
                            <ModularAccessoryThumb item={it} />
                          </div>
                          <div
                            className={`w-full truncate px-1 py-0.5 text-center text-[8px] font-bold uppercase ${
                              active ? 'bg-[#f5d90a] text-[#0c0c0e]' : 'bg-black/72 text-white/90'
                            }`}
                          >
                            {active && it.id !== 'none' ? 'WEARING' : it.shortLabel}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* APPEARANCE */}
                {sectionTab === 'appearance' && appearanceCat === 'face' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {facesForSex.map((f) => {
                      const active = config.facePresetId === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() =>
                            applyConfigPatch({
                              facePresetId: f.id,
                              skinHex: f.skinHex,
                              eyeHex: f.eyeHex,
                              hairStyleId: f.hairStyleId,
                              hairColor: f.hairColor,
                            })
                          }
                          className={`flex flex-col overflow-hidden border transition-all ${
                            active
                              ? 'border-[#f5d90a] bg-white/18'
                              : 'border-white/18 bg-black/55 hover:border-white/45'
                          }`}
                        >
                          <div className="h-20 w-full">
                            <ModularFaceThumb face={f} />
                          </div>
                          <div
                            className={`w-full truncate px-1 py-0.5 text-center text-[9px] font-bold uppercase ${
                              active ? 'bg-[#f5d90a] text-[#0c0c0e]' : 'bg-black/72 text-white/90'
                            }`}
                          >
                            {f.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {sectionTab === 'appearance' && appearanceCat === 'hair' && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-3 gap-1">
                      {hairPresets.map((h) => {
                        const active = config.hairStyleId === h.hairFileId;
                        return (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() =>
                              applyConfigPatch({
                                hairStyleId: active && h.hairFileId !== 'none' ? 'none' : h.hairFileId,
                              })
                            }
                            className={`flex flex-col overflow-hidden border ${
                              active
                                ? 'border-[#f5d90a] bg-white/18'
                                : 'border-white/18 bg-black/55 hover:border-white/45'
                            }`}
                          >
                            <div className="aspect-square w-full">
                              <ModularHairThumb hair={h} color={config.hairColor} />
                            </div>
                            <div
                              className={`w-full truncate px-1 py-0.5 text-center text-[8px] font-bold uppercase ${
                                active ? 'bg-[#f5d90a] text-[#0c0c0e]' : 'bg-black/72 text-white/90'
                              }`}
                            >
                              {h.label}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-4 gap-1 border-t border-white/15 pt-1.5">
                      {MODULAR_HAIR_COLORS.map((sw) => {
                        const active = config.hairColor.toLowerCase() === sw.hex.toLowerCase();
                        return (
                          <button
                            key={sw.id}
                            type="button"
                            title={sw.label}
                            onClick={() => applyConfigPatch({ hairColor: sw.hex })}
                            className={`h-7 border ${active ? 'border-[#f5d90a] scale-105' : 'border-white/25'}`}
                            style={{ background: sw.hex }}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}

                {sectionTab === 'appearance' && appearanceCat === 'skin' && (
                  <div className="grid grid-cols-3 gap-1">
                    {MODULAR_SKIN_TONES.map((sk) => {
                      const active = config.skinHex.toLowerCase() === sk.hex.toLowerCase();
                      return (
                        <button
                          key={sk.id}
                          type="button"
                          onClick={() => applyConfigPatch({ skinHex: sk.hex })}
                          className={`flex flex-col overflow-hidden border ${
                            active ? 'border-[#f5d90a]' : 'border-white/20 hover:border-white/50'
                          }`}
                        >
                          <div className="h-10 w-full" style={{ background: sk.hex }} />
                          <div
                            className={`w-full truncate px-1 py-0.5 text-center text-[8px] font-bold uppercase ${
                              active ? 'bg-[#f5d90a] text-[#0c0c0e]' : 'bg-black/75 text-white/90'
                            }`}
                          >
                            {sk.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {sectionTab === 'appearance' && appearanceCat === 'eyes' && (
                  <div className="grid grid-cols-3 gap-1">
                    {MODULAR_EYE_COLORS.map((ec) => {
                      const active = config.eyeHex.toLowerCase() === ec.hex.toLowerCase();
                      return (
                        <button
                          key={ec.id}
                          type="button"
                          onClick={() => applyConfigPatch({ eyeHex: ec.hex })}
                          className={`flex flex-col items-center gap-1 border p-1.5 ${
                            active ? 'border-[#f5d90a] bg-white/18' : 'border-white/18 bg-black/58'
                          }`}
                        >
                          <span
                            className="h-7 w-7 rounded-full border-2 border-white/60 shadow-inner"
                            style={{ background: `radial-gradient(circle at 38% 38%, ${ec.hex}, #0b0b0e 120%)` }}
                          />
                          <span className="w-full truncate text-center text-[8px] font-bold uppercase text-white">
                            {ec.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {sectionTab === 'appearance' && appearanceCat === 'build' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {MODULAR_BUILD_PRESETS.map((b) => {
                      const active = config.buildId === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => applyConfigPatch({ buildId: b.id })}
                          className={`border px-2 py-3 text-center text-[10px] font-bold uppercase ${
                            active
                              ? 'border-[#f5d90a] bg-[#f5d90a] text-[#0c0c0e]'
                              : 'border-white/20 bg-black/62 text-white hover:border-white/50'
                          }`}
                        >
                          {b.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* ANIMATIONS */}
                {sectionTab === 'animations' && (
                  <div className="grid grid-cols-3 gap-1">
                    {animsForCat.map((anim) => {
                      const active = config.animId === anim.id;
                      return (
                        <button
                          key={anim.id}
                          type="button"
                          onClick={() => {
                            applyConfigPatch({ animId: anim.id });
                            if (anim.seatVisible) roomRef.current?.setCameraFocus('sit');
                            else roomRef.current?.setCameraFocus('full');
                          }}
                          className={`flex flex-col overflow-hidden border transition-all ${
                            active
                              ? 'border-[#f5d90a] bg-white/18'
                              : 'border-white/18 bg-black/55 hover:border-white/45'
                          }`}
                        >
                          <div className="h-16 w-full">
                            <ModularAnimThumb anim={anim} />
                          </div>
                          <div
                            className={`w-full truncate px-1 py-0.5 text-center text-[8px] font-bold uppercase ${
                              active ? 'bg-[#f5d90a] text-[#0c0c0e]' : 'bg-black/72 text-white/90'
                            }`}
                          >
                            {active ? 'USING' : anim.shortLabel}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* PACKS */}
                {sectionTab === 'packs' && (
                  <div className="grid grid-cols-1 gap-1.5">
                    {packsForSex.map((pk) => (
                      <button
                        key={pk.id}
                        type="button"
                        onClick={() => applyConfigPatch(pk.config)}
                        className="flex items-center gap-2 border border-white/20 bg-black/62 p-1.5 text-left hover:border-[#f5d90a]"
                      >
                        <ModularPackThumb pack={pk} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[10px] font-bold uppercase text-white">
                            {pk.label}
                          </div>
                          <div className="text-[9px] leading-tight text-white/65">
                            {pk.subtitle}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Far-Right Vertical Category Icon Rail */}
              {sectionTab !== 'packs' && (
                <div className="flex w-9 shrink-0 flex-col gap-0.5 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {sectionTab === 'wardrobe' &&
                    WARDROBE_RAILS.map((r) => {
                      const Icon = r.icon;
                      const active = wardrobeCat === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          title={r.label}
                          onClick={() => {
                            playUiClickSound();
                            setWardrobeCat(r.id);
                            setSearchQuery('');
                          }}
                          className={`flex h-9 w-9 shrink-0 items-center justify-center transition-colors ${
                            active
                              ? 'bg-[#c9a326]/92 text-white'
                              : 'bg-black/52 text-white/75 hover:bg-black/75 hover:text-white'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </button>
                      );
                    })}

                  {sectionTab === 'appearance' &&
                    APPEARANCE_RAILS.map((r) => {
                      const Icon = r.icon;
                      const active = appearanceCat === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          title={r.label}
                          onClick={() => {
                            playUiClickSound();
                            setAppearanceCat(r.id);
                            setSearchQuery('');
                          }}
                          className={`flex h-9 w-9 shrink-0 items-center justify-center transition-colors ${
                            active
                              ? 'bg-[#c9a326]/92 text-white'
                              : 'bg-black/52 text-white/75 hover:bg-black/75 hover:text-white'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </button>
                      );
                    })}

                  {sectionTab === 'animations' &&
                    ANIMATION_RAILS.map((r) => {
                      const Icon = r.icon;
                      const active = animCat === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          title={r.label}
                          onClick={() => {
                            playUiClickSound();
                            setAnimCat(r.id);
                            setSearchQuery('');
                          }}
                          className={`flex h-9 w-9 shrink-0 items-center justify-center transition-colors ${
                            active
                              ? 'bg-[#c9a326]/92 text-white'
                              : 'bg-black/52 text-white/75 hover:bg-black/75 hover:text-white'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </button>
                      );
                    })}
                </div>
              )}
            </div>
          </div>

          {roomStatus.error && (
            <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2.5 border border-red-400/60 bg-red-950/92 px-3 py-1.5 text-[11px] text-red-100">
              <span>{roomStatus.error}</span>
              <button
                type="button"
                onClick={() => roomRef.current?.retryLoad()}
                className="border border-red-200/70 bg-red-800/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white hover:bg-red-700"
              >
                Retry
              </button>
            </div>
          )}
        </>
      ) : (
        /* SIGN IN / SIGN UP overlay */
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
                <rect x="16.5" y="9" width="6" height="6" transform="rotate(45 19.5 12)" fill="#f5d90a" />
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
                      className="h-full bg-gradient-to-r from-[#f5d90a] via-amber-300 to-white transition-[width] duration-150 ease-out"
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
                          <span className="font-mono font-semibold text-[#f5d90a]">SUPABASE_ANON_KEY</span>{' '}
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
                          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
                            <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.51 5.51 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.57-5.15 3.57-8.65z" />
                            <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3a7.17 7.17 0 0 1-10.69-3.77H1.4v3.09A12 12 0 0 0 12 24z" />
                            <path fill="#FBBC05" d="M5.39 14.32A7.2 7.2 0 0 1 5 12c0-.81.14-1.6.39-2.32V6.59H1.4A12 12 0 0 0 0 12c0 1.94.46 3.77 1.4 5.41l3.99-3.09z" />
                            <path fill="#EA4335" d="M12 4.77c1.76 0 3.35.61 4.6 1.8l3.45-3.45C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.4 6.59l3.99 3.09A7.16 7.16 0 0 1 12 4.77z" />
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
                        <p role="alert" className="border border-red-400/55 bg-red-950/75 px-2.5 py-1.5 text-center text-[11px] font-medium text-red-100">
                          {errorMsg}
                        </p>
                      )}
                      {infoMsg && (
                        <p role="status" className="border border-emerald-400/55 bg-emerald-950/75 px-2.5 py-1.5 text-center text-[11px] font-medium text-emerald-100">
                          {infoMsg}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 short:mt-2 flex flex-col short:flex-row items-center justify-center gap-2 short:gap-4 px-4 select-none">
                    <button
                      type="submit"
                      disabled={anyBusy || !authSession.configured}
                      className="flex h-9 short:h-8 tall-sm:h-10 min-w-[148px] short:min-w-[128px] items-center justify-center gap-1.5 bg-[#f5d90a] px-6 font-display text-xs tall-sm:text-sm font-bold text-[#0c0c0e] shadow-lg hover:bg-[#ffe424] disabled:opacity-55"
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
