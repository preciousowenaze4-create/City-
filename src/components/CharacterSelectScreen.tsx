import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Backpack,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Footprints,
  Glasses,
  Hand,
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
  X,
} from 'lucide-react';
import {
  mountCharacterRoomScene,
  type CharacterRoomHandle,
  type DressingRoomStatus,
  type RoomCameraFocus,
} from '../world/characterRoomScene';
import {
  formatPedLabel,
  getDriverProfile,
  getDriverWardrobe,
  inferPedGenderFromId,
  resetDriverWardrobe,
  setDriverProfile,
  setDriverWardrobe,
  subscribeDriverProfile,
} from '../world/driverAvatars';
import {
  ANIMATION_CATALOG,
  BODY_BUILD_ITEMS,
  FACIAL_STYLE_ITEMS,
  HAIR_COLOR_SWATCHES,
  HAIR_STYLE_RECIPES,
  OUTFIT_PACKS,
  PED_HEAD_CATALOG,
  SKIN_TONE_PRESETS,
  WARDROBE_CATALOG,
  getTotalWardrobeItemCount,
  type AnimationCatalogItem,
  type AnimationCategory,
  type AppearanceCategory,
  type WardrobeCategory,
  type WardrobeConfig,
  type WardrobeSectionTab,
} from '../world/wardrobeCatalog';
import type { PedAnimState, PedGender } from '../world/pedAssetLibrary';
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
  AnimationThumb,
  BuildThumb,
  FacialThumb,
  HairThumb,
  HeadThumb,
  PackThumb,
  SkinThumb,
  WardrobeItemThumb,
} from './WardrobeThumbnail';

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
  id: WardrobeCategory;
  label: string;
  focus: RoomCameraFocus;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'hats', label: 'Headwear', focus: 'head', icon: ({ className }) => (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor">
      <path d="M4 15c0-4.5 3.6-8 8-8s8 3.5 8 8h2v2H2v-2h2z" />
    </svg>
  ) },
  { id: 'glasses', label: 'Eyewear', focus: 'head', icon: Glasses },
  { id: 'masks', label: 'Masks & Chains', focus: 'head', icon: VenetianMask },
  { id: 'shirts', label: 'Tops & Jackets', focus: 'full', icon: Shirt },
  { id: 'gloves', label: 'Gloves & Watches', focus: 'full', icon: Hand },
  { id: 'bags', label: 'Bags & Gear', focus: 'full', icon: Backpack },
  { id: 'pants', label: 'Pants & Knickers', focus: 'full', icon: ({ className }) => (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor">
      <path d="M6 3h12l1 18h-4.5L12 10.5 9.5 21H5L6 3z" />
    </svg>
  ) },
  { id: 'shoes', label: 'Shoes & Boots', focus: 'shoes', icon: Footprints },
];

const APPEARANCE_RAILS: ReadonlyArray<{
  id: AppearanceCategory;
  label: string;
  focus: RoomCameraFocus;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'head', label: 'Head Swap', focus: 'head', icon: UserRound },
  { id: 'hair', label: 'Hairstyles', focus: 'head', icon: Scissors },
  { id: 'skin', label: 'Skin Tone', focus: 'head', icon: Palette },
  { id: 'facial', label: 'Beard & Face', focus: 'head', icon: Smile },
  { id: 'build', label: 'Body Build', focus: 'full', icon: PersonStanding },
];

const ANIMATION_RAILS: ReadonlyArray<{
  id: AnimationCategory;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'idle', label: 'Stand / Idle', icon: PersonStanding },
  { id: 'walk', label: 'Walk Styles', icon: Footprints },
  { id: 'run', label: 'Run Styles', icon: Activity },
  { id: 'emote', label: 'Emotes', icon: Sparkles },
  { id: 'phone', label: 'Phone & Props', icon: Smile },
  { id: 'sit', label: 'Sit Poses', icon: Hand },
];

const WARDROBE_FIELD_BY_CAT: Readonly<Record<WardrobeCategory, keyof WardrobeConfig>> = {
  hats: 'hatId',
  glasses: 'glassesId',
  masks: 'maskId',
  shirts: 'shirtId',
  gloves: 'glovesId',
  bags: 'bagId',
  pants: 'pantsId',
  shoes: 'shoesId',
};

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
  const [wardrobe, setWardrobe] = useState<WardrobeConfig>(() => getDriverWardrobe());
  const [nameDraft, setNameDraft] = useState(() => getDriverProfile().displayName);
  const [editingName, setEditingName] = useState(false);

  const [sectionTab, setSectionTab] = useState<WardrobeSectionTab>('wardrobe');
  const [wardrobeCat, setWardrobeCat] = useState<WardrobeCategory>('hats');
  const [appearanceCat, setAppearanceCat] = useState<AppearanceCategory>('head');
  const [animCat, setAnimCat] = useState<AnimationCategory>('idle');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeAnimPreviewId, setActiveAnimPreviewId] = useState('anim_idle_neutral_01');

  const [roomStatus, setRoomStatus] = useState<DressingRoomStatus>(() => ({
    avatarId: getDriverProfile().avatarId,
    gender: inferPedGenderFromId(getDriverProfile().avatarId) === 'female' ? 'f' : 'm',
    malePool: ['male_adult_08', 'sports_male_04', 'male_adult_01'],
    femalePool: ['sports_female_02', 'female_adult_12', 'female_adult_01'],
    usingBinaryClips: false,
    loading: true,
    error: null,
  }));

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
  const isSignedIn = Boolean(authSession.userId);
  const totalCatalogCount = useMemo(() => getTotalWardrobeItemCount(), []);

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
      setWardrobe(next.wardrobe);
      roomRef.current?.setAvatarId(next.avatarId);
      roomRef.current?.setWardrobe(next.wardrobe);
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
    const prof = getDriverProfile();
    const handle = mountCharacterRoomScene(host, prof.avatarId, {
      initialWardrobe: prof.wardrobe,
      onStatusChange: setRoomStatus,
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

  // Auto-focus camera smoothly when browsing head, shoes, or full body categories
  useEffect(() => {
    if (!roomRef.current) return;
    if (sectionTab === 'appearance') {
      const r = APPEARANCE_RAILS.find((x) => x.id === appearanceCat);
      roomRef.current.setCameraFocus(r?.focus ?? 'head');
    } else if (sectionTab === 'wardrobe') {
      const r = WARDROBE_RAILS.find((x) => x.id === wardrobeCat);
      roomRef.current.setCameraFocus(r?.focus ?? 'full');
    } else {
      roomRef.current.setCameraFocus('full');
    }
  }, [sectionTab, appearanceCat, wardrobeCat]);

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

  const currentGender: PedGender =
    roomStatus.femalePool.includes(selectedAvatarId) ||
    (!roomStatus.malePool.includes(selectedAvatarId) &&
      inferPedGenderFromId(selectedAvatarId) === 'female')
      ? 'f'
      : 'm';

  const activeGenderPool = currentGender === 'f' ? roomStatus.femalePool : roomStatus.malePool;
  const activePersonIdx = Math.max(0, activeGenderPool.indexOf(selectedAvatarId));

  const cycleGender = (dir: -1 | 1) => {
    playUiClickSound();
    const targetGender: PedGender =
      dir === 1 ? (currentGender === 'm' ? 'f' : 'm') : currentGender === 'f' ? 'm' : 'f';
    const pool = targetGender === 'f' ? roomStatus.femalePool : roomStatus.malePool;
    if (pool.length === 0) return;
    setDriverProfile({ avatarId: pool[0] });
  };

  const cyclePerson = (dir: -1 | 1) => {
    playUiClickSound();
    const pool = activeGenderPool;
    if (pool.length === 0) return;
    const nextIdx = (activePersonIdx + dir + pool.length) % pool.length;
    setDriverProfile({ avatarId: pool[nextIdx] });
  };

  const patchWardrobe = (patch: Partial<WardrobeConfig>) => {
    playUiClickSound();
    roomRef.current?.setHoverWardrobe(null);
    setDriverWardrobe(patch);
  };

  const equippedSummary = useMemo(() => {
    const tags: Array<{ key: string; label: string; clearPatch: Partial<WardrobeConfig> }> = [];
    if (wardrobe.headId !== '__match__') {
      tags.push({ key: 'head', label: 'Head Swap', clearPatch: { headId: '__match__' } });
    }
    if (wardrobe.skinToneId !== '__original__') {
      tags.push({ key: 'skin', label: 'Skin Tone', clearPatch: { skinToneId: '__original__' } });
    }
    if (wardrobe.hairStyleId !== '__original__') {
      tags.push({ key: 'hair', label: 'Hairstyle', clearPatch: { hairStyleId: '__original__' } });
    }
    if (wardrobe.facialStyleId !== 'none') {
      tags.push({ key: 'facial', label: 'Facial Style', clearPatch: { facialStyleId: 'none' } });
    }
    (Object.keys(WARDROBE_FIELD_BY_CAT) as WardrobeCategory[]).forEach((cat) => {
      const field = WARDROBE_FIELD_BY_CAT[cat];
      if (wardrobe[field] !== 'none') {
        const rail = WARDROBE_RAILS.find((r) => r.id === cat);
        tags.push({
          key: cat,
          label: rail?.label ?? cat.toUpperCase(),
          clearPatch: { [field]: 'none' },
        });
      }
    });
    return tags;
  }, [wardrobe]);

  const handleBackExit = () => {
    playUiClickSound();
    setDriverProfile({ displayName: nameDraft.trim().slice(0, 28) || 'Driver' });
    if (onCancel && openedManually) {
      onContinue();
    } else {
      onContinue();
    }
  };

  const handlePreviewAnimation = (item: AnimationCatalogItem) => {
    playUiClickSound();
    setActiveAnimPreviewId(item.id);
    const modeMap: Record<AnimationCatalogItem['slotTarget'], PedAnimState> = {
      idle: 'stand',
      walk: 'walk',
      run: 'run',
      sit: 'sit',
      emote: 'emote',
    };
    const fieldMap: Record<AnimationCatalogItem['slotTarget'], keyof WardrobeConfig> = {
      idle: 'idleClipId',
      walk: 'walkClipId',
      run: 'runClipId',
      sit: 'sitClipId',
      emote: 'emoteClipId',
    };
    setDriverWardrobe({ [fieldMap[item.slotTarget]]: item.clipBase });
    roomRef.current?.setPreviewAnimation(item.clipBase, modeMap[item.slotTarget]);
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
        // ignore
      }
    }
  };

  // Filtered active grid items
  const normQ = searchQuery.trim().toLowerCase();

  const filteredWardrobeItems = useMemo(() => {
    const list = WARDROBE_CATALOG[wardrobeCat];
    if (!normQ) return list;
    return list.filter(
      (it) =>
        it.id === 'none' ||
        it.label.toLowerCase().includes(normQ) ||
        it.style.toLowerCase().includes(normQ),
    );
  }, [wardrobeCat, normQ]);

  const filteredHeads = useMemo(() => {
    if (!normQ) return PED_HEAD_CATALOG;
    return PED_HEAD_CATALOG.filter(
      (h) =>
        h.avatarId === '__match__' ||
        h.label.toLowerCase().includes(normQ) ||
        h.badge.toLowerCase().includes(normQ),
    );
  }, [normQ]);

  const filteredAnims = useMemo(
    () =>
      ANIMATION_CATALOG.filter(
        (a) =>
          a.category === animCat &&
          (!normQ || a.label.toLowerCase().includes(normQ)),
      ),
    [animCat, normQ],
  );

  // Auth Handlers
  const handleOpenAuth = () => {
    playUiClickSound();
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
      if (!res.ok) setErrorMsg(res.message);
      else setInfoMsg(res.message);
    } finally {
      setBusy(false);
    }
  };

  const inputBaseClass =
    'select-text h-9 short:h-8 tall-sm:h-10 w-full rounded-[3px] border border-white/80 bg-black/60 px-2.5 text-[13px] short:text-xs text-white placeholder:text-white/55 outline-none focus:border-[#f5d90a] disabled:opacity-60';

  return (
    <div className="fixed inset-0 z-30 overflow-hidden bg-[#19130f] font-sans">
      {/* Full-viewport 3D Brick & Warm Wood CPM Dressing Room */}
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
                className="pointer-events-auto h-7 w-36 border border-[#f5d90a] bg-black/80 px-2 text-xs font-semibold text-white outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditingName(true)}
                className="pointer-events-auto border border-white/20 bg-black/50 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-white/90 hover:border-[#f5d90a]"
              >
                {nameDraft} · {totalCatalogCount}+ Items
              </button>
            )}

            {roomStatus.loading && (
              <div className="inline-flex items-center gap-1 bg-black/65 px-2 py-0.5 text-[10px] text-white/90">
                <Loader2 className="h-3 w-3 animate-spin text-[#f5d90a]" />
                <span>Loading...</span>
              </div>
            )}
          </div>

          {/* LEFT VERTICAL NAV STACK (Appearance | Wardrobe | Animations | PACKS) */}
          <div className="pointer-events-none fixed left-[max(0.75rem,env(safe-area-inset-left))] top-[14%] short:top-[13%] z-20 flex w-[142px] sm:w-[172px] flex-col gap-1.5 select-none">
            {(
              [
                { id: 'appearance', label: 'Appearance', icon: UserRound },
                { id: 'wardrobe', label: 'Wardrobe', icon: Shirt },
                { id: 'animations', label: 'Animations', icon: Sparkles },
                { id: 'packs', label: 'PACKS', icon: Package },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = sectionTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    playUiClickSound();
                    setSectionTab(tab.id);
                    setSearchQuery('');
                  }}
                  className={`pointer-events-auto flex h-9 short:h-8 items-center gap-2.5 px-3 text-left text-xs short:text-[11px] font-semibold tracking-wide shadow-md transition-colors ${
                    active
                      ? 'bg-[#f4f4f5] text-[#111318]'
                      : 'border border-white/15 bg-black/52 text-white hover:bg-black/70'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* BOTTOM-LEFT EQUIPPED / BASKET STATUS BOX (Zero Fake Money / Zero Prices) */}
          <div className="pointer-events-auto fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-20 w-[166px] sm:w-[196px] border border-white/20 bg-black/62 text-white shadow-xl select-none">
            {equippedSummary.length === 0 ? (
              <div className="flex items-center gap-2 px-3 py-2.5 text-[11px] text-white/75">
                <Shirt className="h-3.5 w-3.5 shrink-0 text-white/60" />
                <span>Equipped: Default</span>
              </div>
            ) : (
              <div className="p-2">
                <div className="max-h-[90px] overflow-y-auto space-y-1 pr-0.5 [scrollbar-width:thin]">
                  {equippedSummary.map((entry) => (
                    <div
                      key={entry.key}
                      className="flex items-center justify-between gap-1.5 border-b border-white/10 pb-0.5 text-[10px]"
                    >
                      <span className="truncate font-semibold uppercase tracking-wide text-white/90">
                        {entry.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => patchWardrobe(entry.clearPatch)}
                        aria-label={`Remove ${entry.label}`}
                        className="text-red-400 hover:text-red-300"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      playUiClickSound();
                      resetDriverWardrobe();
                    }}
                    className="flex items-center gap-1 border border-white/25 bg-white/10 px-2 py-1 text-[10px] font-semibold uppercase hover:bg-white/20"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBackExit}
                    className="flex-1 border-b-2 border-[#f5d90a] bg-white/15 py-1 text-center text-[10px] font-bold uppercase tracking-wider text-white hover:bg-white/25"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* CENTER-TOP GUEST SIGN IN (Optional, zero cash/gold balances!) */}
          {!isSignedIn && (
            <div className="pointer-events-auto fixed top-2.5 short:top-2 left-1/2 -translate-x-1/2 z-20 hidden sm:block">
              <button
                type="button"
                onClick={handleOpenAuth}
                className="h-7 bg-[#f5d90a] px-3 font-display text-[11px] font-bold text-[#0c0c0e] shadow hover:bg-[#ffe424]"
              >
                Log in
              </button>
            </div>
          )}

          {/* RIGHT SIDEBAR: < PERSON > / < MALE | FEMALE > + 3-COL GRID + FAR-RIGHT ICON RAIL */}
          <div className="pointer-events-auto fixed top-2.5 short:top-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] right-[max(0.5rem,env(safe-area-inset-right))] z-20 flex flex-col gap-1.5 w-[258px] sm:w-[306px] select-none">
            {/* < PERSON > switcher */}
            <div className="flex h-7 shrink-0 items-center justify-between border border-white/20 bg-black/68 px-1.5 text-white">
              <button
                type="button"
                onClick={() => cyclePerson(-1)}
                aria-label="Previous character"
                className="flex h-6 w-7 items-center justify-center text-white/85 hover:text-[#f5d90a]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
                <UserRound className="h-3.5 w-3.5 text-white/90" />
                <span>
                  PERSON ({activePersonIdx + 1}/{Math.max(1, activeGenderPool.length)})
                </span>
              </div>
              <button
                type="button"
                onClick={() => cyclePerson(1)}
                aria-label="Next character"
                className="flex h-6 w-7 items-center justify-center text-white/85 hover:text-[#f5d90a]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* < MALE / FEMALE > switcher */}
            <div className="flex h-7 shrink-0 items-center justify-between border border-white/20 bg-black/68 px-1.5 text-white">
              <button
                type="button"
                onClick={() => cycleGender(-1)}
                aria-label="Switch gender"
                className="flex h-6 w-7 items-center justify-center text-white/85 hover:text-[#f5d90a]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
                <span>{currentGender === 'f' ? '♀ FEMALE' : '♂ MALE'}</span>
              </div>
              <button
                type="button"
                onClick={() => cycleGender(1)}
                aria-label="Switch gender"
                className="flex h-6 w-7 items-center justify-center text-white/85 hover:text-[#f5d90a]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Compact search filter for 1,100+ items */}
            <div className="relative shrink-0">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-white/55" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Filter ${sectionTab}...`}
                className="h-6 w-full border border-white/20 bg-black/60 pl-6 pr-6 text-[10px] text-white placeholder:text-white/45 outline-none focus:border-[#f5d90a]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-white/60 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* Main Right Area: 3-col Grid + Far-Right Vertical Icon Rail */}
            <div className="flex min-h-0 flex-1 gap-1.5">
              {/* 3-Column Scrollable Grid */}
              <div className="min-h-0 flex-1 overflow-y-auto pr-0.5 [scrollbar-width:thin]">
                {/* APPEARANCE TAB */}
                {sectionTab === 'appearance' && (
                  <>
                    {appearanceCat === 'head' && (
                      <div className="grid grid-cols-3 gap-1">
                        {filteredHeads.map((h) => {
                          const active = wardrobe.headId === (h.avatarId === '__match__' ? '__match__' : h.avatarId);
                          const val = h.avatarId === '__match__' ? '__match__' : h.avatarId;
                          return (
                            <button
                              key={h.id}
                              type="button"
                              onClick={() => patchWardrobe({ headId: val })}
                              className={`flex flex-col items-center justify-between border bg-black/58 p-1 transition-colors ${
                                active ? 'border-[#f5d90a]' : 'border-white/18 hover:border-white/55'
                              }`}
                            >
                              <div className="flex h-12 items-center justify-center">
                                <HeadThumb item={h} />
                              </div>
                              <div className="w-full truncate bg-black/70 px-1 py-0.5 text-center text-[8px] font-bold uppercase text-white/90">
                                {h.avatarId === '__match__' ? 'ORIG HEAD' : h.badge}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {appearanceCat === 'hair' && (
                      <div className="space-y-1.5">
                        {/* Hair Color Swatches */}
                        <div className="grid grid-cols-8 gap-1 border border-white/15 bg-black/58 p-1">
                          {HAIR_COLOR_SWATCHES.map((sw) => {
                            const active = wardrobe.hairColor.toLowerCase() === sw.hex.toLowerCase();
                            return (
                              <button
                                key={sw.id}
                                type="button"
                                title={sw.label}
                                onClick={() => patchWardrobe({ hairColor: sw.hex })}
                                className={`h-5 w-full rounded-sm border ${
                                  active ? 'border-[#f5d90a] scale-105' : 'border-white/30'
                                }`}
                                style={{ backgroundColor: sw.hex }}
                              />
                            );
                          })}
                        </div>
                        {/* Hairstyle Cards */}
                        <div className="grid grid-cols-3 gap-1">
                          {HAIR_STYLE_RECIPES.map((hr) => {
                            const active = wardrobe.hairStyleId === hr.id;
                            return (
                              <button
                                key={hr.id}
                                type="button"
                                onClick={() => patchWardrobe({ hairStyleId: hr.id })}
                                className={`flex flex-col items-center justify-between border bg-black/58 p-1 transition-colors ${
                                  active ? 'border-[#f5d90a]' : 'border-white/18 hover:border-white/55'
                                }`}
                              >
                                <div className="flex h-12 items-center justify-center">
                                  <HairThumb item={hr} colorHex={wardrobe.hairColor} />
                                </div>
                                <div className="w-full truncate bg-black/70 px-1 py-0.5 text-center text-[8px] font-bold uppercase text-white/90">
                                  {hr.label}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {appearanceCat === 'skin' && (
                      <div className="grid grid-cols-3 gap-1">
                        {SKIN_TONE_PRESETS.map((sk) => {
                          const active = wardrobe.skinToneId === sk.id;
                          return (
                            <button
                              key={sk.id}
                              type="button"
                              onClick={() => patchWardrobe({ skinToneId: sk.id })}
                              className={`flex flex-col items-center justify-between border bg-black/58 p-1 transition-colors ${
                                active ? 'border-[#f5d90a]' : 'border-white/18 hover:border-white/55'
                              }`}
                            >
                              <div className="flex h-12 items-center justify-center">
                                <SkinThumb item={sk} />
                              </div>
                              <div className="w-full truncate bg-black/70 px-1 py-0.5 text-center text-[8px] font-bold uppercase text-white/90">
                                {sk.label}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {appearanceCat === 'facial' && (
                      <div className="grid grid-cols-3 gap-1">
                        {FACIAL_STYLE_ITEMS.map((fc) => {
                          const active = wardrobe.facialStyleId === fc.id;
                          return (
                            <button
                              key={fc.id}
                              type="button"
                              onClick={() => patchWardrobe({ facialStyleId: fc.id })}
                              className={`flex flex-col items-center justify-between border bg-black/58 p-1 transition-colors ${
                                active ? 'border-[#f5d90a]' : 'border-white/18 hover:border-white/55'
                              }`}
                            >
                              <div className="flex h-12 items-center justify-center">
                                <FacialThumb item={fc} />
                              </div>
                              <div className="w-full truncate bg-black/70 px-1 py-0.5 text-center text-[8px] font-bold uppercase text-white/90">
                                {fc.label}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {appearanceCat === 'build' && (
                      <div className="grid grid-cols-3 gap-1">
                        {BODY_BUILD_ITEMS.map((bb) => {
                          const active = wardrobe.bodyBuildId === bb.id;
                          return (
                            <button
                              key={bb.id}
                              type="button"
                              onClick={() => patchWardrobe({ bodyBuildId: bb.id })}
                              className={`flex flex-col items-center justify-between border bg-black/58 p-1 transition-colors ${
                                active ? 'border-[#f5d90a]' : 'border-white/18 hover:border-white/55'
                              }`}
                            >
                              <div className="flex h-12 items-center justify-center">
                                <BuildThumb item={bb} />
                              </div>
                              <div className="w-full truncate bg-black/70 px-1 py-0.5 text-center text-[8px] font-bold uppercase text-white/90">
                                {bb.label}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                {/* WARDROBE TAB (8 Categories, 1,150+ Items, ZERO Prices) */}
                {sectionTab === 'wardrobe' && (
                  <div className="grid grid-cols-3 gap-1">
                    {filteredWardrobeItems.map((item) => {
                      const field = WARDROBE_FIELD_BY_CAT[wardrobeCat];
                      const active = wardrobe[field] === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => patchWardrobe({ [field]: item.id })}
                          onMouseEnter={() =>
                            roomRef.current?.setHoverWardrobe({ [field]: item.id })
                          }
                          onMouseLeave={() => roomRef.current?.setHoverWardrobe(null)}
                          className={`flex flex-col items-center justify-between border bg-black/58 p-1 transition-colors ${
                            active ? 'border-[#f5d90a]' : 'border-white/18 hover:border-white/55'
                          }`}
                        >
                          <div className="flex h-12 items-center justify-center">
                            <WardrobeItemThumb item={item} />
                          </div>
                          <div
                            className={`w-full truncate px-1 py-0.5 text-center text-[8px] font-bold uppercase ${
                              active ? 'bg-[#f5d90a] text-[#0c0c0e]' : 'bg-black/72 text-white/90'
                            }`}
                          >
                            {active ? 'EQUIPPED' : item.shortLabel}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* ANIMATIONS TAB */}
                {sectionTab === 'animations' && (
                  <div className="grid grid-cols-3 gap-1">
                    {filteredAnims.map((anim) => {
                      const active =
                        activeAnimPreviewId === anim.id ||
                        wardrobe.idleClipId === anim.clipBase ||
                        wardrobe.walkClipId === anim.clipBase ||
                        wardrobe.runClipId === anim.clipBase ||
                        wardrobe.sitClipId === anim.clipBase;
                      return (
                        <button
                          key={anim.id}
                          type="button"
                          onClick={() => handlePreviewAnimation(anim)}
                          className={`flex flex-col items-center justify-between border bg-black/58 p-1 transition-colors ${
                            active ? 'border-[#f5d90a]' : 'border-white/18 hover:border-white/55'
                          }`}
                        >
                          <div className="flex h-12 items-center justify-center">
                            <AnimationThumb item={anim} active={active} />
                          </div>
                          <div
                            className={`w-full truncate px-1 py-0.5 text-center text-[8px] font-bold uppercase ${
                              active ? 'bg-[#f5d90a] text-[#0c0c0e]' : 'bg-black/72 text-white/90'
                            }`}
                          >
                            {active ? 'USING' : anim.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* PACKS TAB */}
                {sectionTab === 'packs' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {OUTFIT_PACKS.map((pk) => (
                      <button
                        key={pk.id}
                        type="button"
                        onClick={() => patchWardrobe(pk.config)}
                        className="flex flex-col items-center justify-between border border-white/20 bg-black/62 p-1.5 text-center hover:border-[#f5d90a]"
                      >
                        <PackThumb item={pk} />
                        <div className="mt-1 w-full truncate text-[9px] font-bold uppercase text-white">
                          {pk.label}
                        </div>
                        <div className="w-full truncate text-[8px] text-white/65">
                          {pk.subtitle}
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
                          className={`relative flex h-9 w-9 shrink-0 items-center justify-center transition-colors ${
                            active
                              ? 'bg-[#c9a326]/90 text-white'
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
                              ? 'bg-[#c9a326]/90 text-white'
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
                              ? 'bg-[#c9a326]/90 text-white'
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
            <div className="fixed bottom-2 left-1/2 -translate-x-1/2 z-30 border border-red-400/60 bg-red-950/90 px-3 py-1 text-[10px] text-red-100">
              {roomStatus.error}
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
