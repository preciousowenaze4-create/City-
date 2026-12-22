import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthLoadingOverlay } from './components/AuthLoadingOverlay';
import {
  CharacterSelectScreen,
  type AuthTab,
  type CharacterScreenMode,
} from './components/CharacterSelectScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GarageLobbyHud } from './components/GarageLobbyHud';
import { LoadingScreen } from './components/LoadingScreen';
import { MobileInstallGate } from './components/MobileInstallGate';
import type { OnlineLaunchPayload } from './components/OnlineLobbyScreen';
import { OnlineRoomHud } from './components/OnlineRoomHud';
import { PWAOverlay } from './components/PWAOverlay';
import { ReusableLoadingOverlay } from './components/ReusableLoadingOverlay';
import { RotateLandscapeGate } from './components/RotateLandscapeGate';
import { TouchDriveHud } from './components/TouchDriveHud';
import { WorldMapHud } from './components/WorldMapHud';
import { usePWAInstall } from './hooks/usePWAInstall';
import { resolveAppGateState } from './lib/pwaEnvironment';
import {
  hasCompletedOnboarding,
  markOnboardingCompleted,
} from './world/driverAvatars';
import {
  getGameSettings,
  subscribeGameSettings,
  type GameSettings,
} from './world/gameSettings';
import { getSelectedVehicleSpec } from './world/garageVehicles';
import {
  consumeJustSignedInViaOAuth,
  getAuthSessionState,
  hasPendingOAuthCallbackInUrl,
  initSupabaseAuth,
  signOutAccount,
  subscribeAuthSession,
  type AuthSessionState,
} from './world/supabaseAuth';
import {
  computeSpawnOffsetNearFriend,
  onlineMultiplayer,
} from './world/onlineMultiplayer';
import {
  OpenWorldEngine,
  type WorldStats,
} from './world/OpenWorldEngine';
import type { TouchControlInput } from './world/openWorldActors';
import type { OpenGeoWorldCityEntry } from './world/openGeoWorldTiles';
import type { CityId } from './all_world/mountAllWorld';
import { SPAWN_LOCATIONS, type SpawnDestination } from './world/spawnCatalog';
import { DEFAULT_DRIVE_CAPABILITIES } from './world/vehicleCapabilities';
import { CUSTOM_DISTRICTS, type WorldZoneId } from './world/worldLayout';

const INITIAL_STATS: WorldStats = {
  loaded: false,
  loadProgress: 1,
  connectionPaused: false,
  districtsLoaded: 0,
  districtsTotal: CUSTOM_DISTRICTS.length,
  peopleCount: 0,
  timeOfDay: 12.5,
  timeMode: 'day',
  weather: 'clear',
  voicesEnabled: false,
  voicesDesired: false,
  caption: null,
  currentArea: 'Garage',
  activeZone: 'cpm_garage',
  inVehicle: true,
  nearVehicle: true,
  playerMode: 'driving',
  nearDriverDoor: false,
  nearPassengerDoor: false,
  nearHood: false,
  nearTrunk: false,
  hoodOpen: false,
  bootOpen: false,
  vehicleLabel: 'Civic Type R (FD2)',
  vehicleHealth: 100,
  engineState: 'off',
  capabilities: DEFAULT_DRIVE_CAPABILITIES,
  speedKmh: 0,
  rpm: 0,
  gearLabel: 'P',
  driveTrain: '2H',
  wheelSteerRad: 0,
  freeCam: false,
  mapRevision: 0,
  carUpgradePhase: 'idle',
};

function GameApp() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<OpenWorldEngine | null>(null);

  const [stats, setStats] = useState<WorldStats>(INITIAL_STATS);
  const [contextLost, setContextLost] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [inGarageLobby, setInGarageLobby] = useState(true);
  const [spawnLoadingVisible, setSpawnLoadingVisible] = useState(false);
  const [spawnLoadingLabel, setSpawnLoadingLabel] = useState('Loading city...');
  const [spawnLoadingProgress, setSpawnLoadingProgress] = useState<number | undefined>(undefined);
  const [cityTravelLoading, setCityTravelLoading] = useState(false);
  const [gameSettings, setGameSettings] = useState<GameSettings>(() => getGameSettings());
  const [authSession, setAuthSession] = useState<AuthSessionState>(() => getAuthSessionState());

  useEffect(() => {
    initSupabaseAuth();
    void onlineMultiplayer.acquireAppPresence();
    const unsubSettings = subscribeGameSettings(setGameSettings);
    const unsubAuth = subscribeAuthSession(setAuthSession);
    return () => {
      unsubSettings();
      unsubAuth();
      onlineMultiplayer.releaseAppPresence();
    };
  }, []);

  const canvasFilterStyle = useMemo(() => {
    const isMobileDevice =
      typeof navigator !== 'undefined' &&
      /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobileDevice) return undefined;
    const cc = gameSettings.graphics.colorCorrection;
    const bloom = gameSettings.graphics.bloom;
    if (!cc.enabled && !bloom) return undefined;
    const parts: string[] = [];
    if (cc.enabled) {
      parts.push(`brightness(${cc.brightness}%)`);
      parts.push(`contrast(${cc.contrast}%)`);
      parts.push(`saturate(${cc.saturation}%)`);
      if (cc.preset === 'vivid') parts.push('saturate(128%) contrast(108%)');
      if (cc.preset === 'warm') parts.push('sepia(18%) saturate(112%)');
      if (cc.preset === 'cool') parts.push('hue-rotate(12deg) saturate(106%)');
      if (cc.preset === 'noir') parts.push('grayscale(92%) contrast(118%)');
    }
    if (bloom) {
      parts.push('brightness(106%) saturate(114%) contrast(103%)');
    }
    return parts.join(' ');
  }, [gameSettings.graphics.colorCorrection, gameSettings.graphics.bloom]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    try {
      const engine = new OpenWorldEngine(container, {
        onStatsChange: setStats,
        onContextLost: setContextLost,
        onError: setErrorMessage,
      });
      const autostartParam =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('autostart') === '1';
      engine.setOverlayVisible(!autostartParam);
      if (typeof window !== 'undefined') {
        (window as unknown as { __engine?: unknown }).__engine = engine;
      }
      engineRef.current = engine;

      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      console.error('[App] Failed to initialize 3D engine:', err);
      setErrorMessage(err instanceof Error ? err.message : 'Failed to initialize 3D graphics');
      return undefined;
    }
  }, []);

  const handleSelectZone = useCallback((zone: WorldZoneId) => {
    engineRef.current?.ensureWorkshopHidden();
    engineRef.current?.flyToZone(zone);
  }, []);

  const handleSelectCoordinates = useCallback((x: number, z: number) => {
    engineRef.current?.ensureWorkshopHidden();
    engineRef.current?.flyToCoordinates(x, z);
  }, []);

  const waitTwoFrames = () =>
    new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );

  const handleSelectWorldCity = useCallback(async (city: OpenGeoWorldCityEntry) => {
    const engine = engineRef.current;
    if (!engine) return null;
    setSpawnLoadingLabel(`Loading ${city.name}...`);
    setSpawnLoadingProgress(undefined);
    setCityTravelLoading(true);
    try {
      engine.ensureWorkshopHidden();
      engine.setOverlayVisible(true);
      await waitTwoFrames();
      const res = await Promise.race([
        engine.travelToOpenGeoWorldCity(city),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 45_000)),
      ]);
      engine.setOverlayVisible(false);
      engine.renderImmediateFrame();
      await waitTwoFrames();
      return res;
    } finally {
      engine.setOverlayVisible(false);
      setCityTravelLoading(false);
      setSpawnLoadingProgress(undefined);
    }
  }, []);

  const handleStartExplore = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    setSpawnLoadingLabel('Loading city...');
    setSpawnLoadingProgress(0.04);
    setSpawnLoadingVisible(true);
    try {
      engine.setOverlayVisible(true);
      await waitTwoFrames();
      await Promise.race([
        engine.prepareWorldSpawn(undefined, (fraction, label) => {
          setSpawnLoadingProgress(fraction);
          if (label) setSpawnLoadingLabel(label);
        }),
        new Promise<void>((resolve) => window.setTimeout(resolve, 45_000)),
      ]);
      setSpawnLoadingProgress(1);
      setInGarageLobby(false);
      engine.setOverlayVisible(false);
      await waitTwoFrames();
    } finally {
      engine.setOverlayVisible(false);
      setSpawnLoadingVisible(false);
      setSpawnLoadingProgress(undefined);
    }
  }, []);

  const handleLaunchSpawn = useCallback(async (dest: SpawnDestination) => {
    const engine = engineRef.current;
    const labelName =
      dest.areaLabel?.trim() ||
      (dest.cityId === 'miami'
        ? 'Miami Beach'
        : dest.cityId === 'ocean-drive'
          ? 'Ocean Drive'
          : dest.cityId === 'metropolis'
            ? 'Metropolis'
            : dest.cityId === 'garage'
              ? 'Garage'
              : 'Midtown NYC');
    setSpawnLoadingLabel(`Loading ${labelName}...`);
    setSpawnLoadingProgress(0.04);
    setSpawnLoadingVisible(true);

    try {
      engine?.setOverlayVisible(true);
      await waitTwoFrames();
      if (engine) {
        await Promise.race([
          engine.prepareWorldSpawn(
            dest.kind === 'zone'
              ? {
                  kind: 'zone',
                  zoneId: dest.zoneId,
                  cityId: dest.cityId,
                  areaLabel: dest.areaLabel,
                }
              : {
                  kind: 'coords',
                  x: dest.x,
                  z: dest.z,
                  yaw: dest.yaw,
                  areaLabel: dest.areaLabel,
                  cityId: dest.cityId,
                },
            (fraction, label) => {
              setSpawnLoadingProgress(fraction);
              if (label) setSpawnLoadingLabel(label);
            },
          ),
          new Promise<void>((resolve) => window.setTimeout(resolve, 45_000)),
        ]);
        setSpawnLoadingProgress(1);
        setInGarageLobby(false);
        engine.setOverlayVisible(false);
        await waitTwoFrames();
      } else {
        setInGarageLobby(false);
      }
    } finally {
      engine?.setOverlayVisible(false);
      setSpawnLoadingVisible(false);
      setSpawnLoadingProgress(undefined);
    }
  }, []);

  const handleSelectCity = useCallback(
    async (cityOrSpawnId: string) => {
      const matched = SPAWN_LOCATIONS.find((loc) => loc.id === cityOrSpawnId);
      if (matched) {
        await handleLaunchSpawn(matched.destination);
        return;
      }
      await handleLaunchSpawn({
        kind: 'coords',
        x: 0,
        z: 0,
        areaLabel: cityOrSpawnId,
        cityId: cityOrSpawnId as CityId,
      });
    },
    [handleLaunchSpawn],
  );

  const handleLaunchOnline = useCallback(
    async (payload: OnlineLaunchPayload) => {
      engineRef.current?.unlockAudioOnGesture();
      const joined = await onlineMultiplayer.joinRoom(payload.room);
      if (!joined.ok) {
        throw new Error(
          joined.error ?? 'Internet connection is required to join an online room.',
        );
      }

      let finalDest = payload.dest;
      if (payload.followFriendId) {
        const friendCoords = await onlineMultiplayer.waitForFriendCoords(
          payload.followFriendId,
          2800,
        );
        if (friendCoords) {
          const offset = computeSpawnOffsetNearFriend(
            friendCoords.x,
            friendCoords.z,
            friendCoords.yaw,
          );
          finalDest = {
            kind: 'coords',
            x: offset.x,
            z: offset.z,
            yaw: offset.yaw,
            areaLabel: payload.room.cityLabel,
            cityId: payload.dest.cityId,
          };
        }
      }

      engineRef.current?.setOnlineRoomActive(true, payload.room.showCustomBody);
      await handleLaunchSpawn(finalDest);

      // Snap beside the friend's latest real-time position in case they drove while the city loaded
      if (payload.followFriendId && engineRef.current) {
        const latestRec = onlineMultiplayer.getRemotePlayersMap().get(payload.followFriendId);
        if (latestRec) {
          const offset = computeSpawnOffsetNearFriend(
            latestRec.state.x,
            latestRec.state.z,
            latestRec.state.yaw,
          );
          engineRef.current.teleportPlayer(offset.x, offset.z, offset.yaw);
        }
      }
    },
    [handleLaunchSpawn],
  );

  const handleTeleportToFriend = useCallback((friendId: string) => {
    const rec = onlineMultiplayer.getRemotePlayersMap().get(friendId);
    const engine = engineRef.current;
    if (!engine) return;
    if (rec) {
      const offset = computeSpawnOffsetNearFriend(rec.state.x, rec.state.z, rec.state.yaw);
      engine.teleportPlayer(offset.x, offset.z, offset.yaw);
      return;
    }
    const lobby = onlineMultiplayer.findOnlinePlayerById(friendId);
    if (lobby && typeof lobby.x === 'number' && typeof lobby.z === 'number') {
      const offset = computeSpawnOffsetNearFriend(lobby.x, lobby.z, 0);
      engine.teleportPlayer(offset.x, offset.z, offset.yaw);
    }
  }, []);

  const handleReturnToGarage = useCallback(async () => {
    const engine = engineRef.current;
    engine?.setOnlineRoomActive(false);
    void onlineMultiplayer.leaveRoom(true);
    if (!engine) {
      setInGarageLobby(true);
      return;
    }
    engine.unlockAudioOnGesture();
    setSpawnLoadingLabel('Returning to Garage...');
    setSpawnLoadingProgress(undefined);
    setSpawnLoadingVisible(true);
    try {
      await waitTwoFrames();
      await Promise.race([
        engine.returnToGarage(),
        new Promise<void>((resolve) => window.setTimeout(resolve, 20_000)),
      ]);
      setSpawnLoadingProgress(1);
      engine.setOverlayVisible(false);
      engine.renderImmediateFrame();
      setInGarageLobby(true);
    } finally {
      setSpawnLoadingVisible(false);
      setSpawnLoadingProgress(undefined);
    }
  }, []);

  const handleCycleGarageView = useCallback(() => {
    engineRef.current?.cycleGarageCornerView();
  }, []);

  const handleResetGarageCamera = useCallback(() => {
    engineRef.current?.resetGarageShowcase();
  }, []);

  const handleToggleVoices = useCallback(() => {
    engineRef.current?.toggleVoices();
  }, []);

  const handleTouchChange = useCallback((next: Partial<TouchControlInput>) => {
    engineRef.current?.setTouchControl(next);
  }, []);

  const handleToggleIgnition = useCallback(() => {
    engineRef.current?.toggleVehicleIgnition();
  }, []);

  const handleRepairVehicle = useCallback(() => {
    engineRef.current?.repairPlayerVehicle();
  }, []);

  const handleToggleFreeCam = useCallback(() => {
    engineRef.current?.toggleFreeCam();
  }, []);

  const isAutostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  // Capture synchronously on first render BEFORE initSupabaseAuth strips ?code= from the URL
  const [returningFromOAuth, setReturningFromOAuth] = useState(() =>
    hasPendingOAuthCallbackInUrl(),
  );
  const [authTransition, setAuthTransition] = useState<{
    label: string;
    complete: boolean;
    initialProgress: number;
  } | null>(() =>
    hasPendingOAuthCallbackInUrl()
      ? { label: 'Signing in with Google...', complete: false, initialProgress: 18 }
      : null,
  );
  const [loadingDismissed, setLoadingDismissed] = useState(
    () => isAutostart || hasPendingOAuthCallbackInUrl(),
  );
  // Launch directly into the Garage without forcing slow multi-character download;
  // users open the upgraded 3D Driver Dressing Room anytime via bottom-left DRIVER.
  const [characterScreenOpen, setCharacterScreenOpen] = useState(false);
  const [characterScreenManual, setCharacterScreenManual] = useState(false);
  const [characterScreenMode, setCharacterScreenMode] = useState<CharacterScreenMode>('select');
  const [characterAuthTab, setCharacterAuthTab] = useState<AuthTab>('signin');
  const enteringGarageRef = useRef(false);
  const syncedCloudCarUserIdRef = useRef<string | null>(null);
  const statsLoadedRef = useRef(stats.loaded);
  statsLoadedRef.current = stats.loaded;

  // Keep only one active WebGL render loop at a time so there is zero lag
  const authBlocksEngine = Boolean(authTransition && !authTransition.complete);
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setOverlayVisible(
        !loadingDismissed || characterScreenOpen || authBlocksEngine,
      );
    }
  }, [loadingDismissed, characterScreenOpen, authBlocksEngine]);

  const handleLoadingTap = useCallback(() => {
    engineRef.current?.handleLoadingTap();
  }, []);

  const handleEnterWorld = useCallback(() => {
    engineRef.current?.unlockAudioOnGesture();
    engineRef.current?.renderImmediateFrame();
    setLoadingDismissed(true);
  }, []);

  const enterGarageWithLoading = useCallback(async (label: string, initialProgress = 64) => {
    if (enteringGarageRef.current) return;
    enteringGarageRef.current = true;
    markOnboardingCompleted();
    setAuthTransition({ label, complete: false, initialProgress });
    setLoadingDismissed(true);
    setCharacterScreenOpen(false);
    setCharacterScreenManual(false);
    try {
      const engine = engineRef.current;
      engine?.unlockAudioOnGesture();
      // Wait briefly for the 3D garage courtyard to finish initial boot so it never pops in empty
      if (!statsLoadedRef.current) {
        await new Promise<void>((resolve) => {
          const startedAt = Date.now();
          const poll = window.setInterval(() => {
            if (statsLoadedRef.current || Date.now() - startedAt >= 3600) {
              window.clearInterval(poll);
              resolve();
            }
          }, 80);
        });
      }
      if (engine) {
        const spec = getSelectedVehicleSpec();
        await Promise.race([
          Promise.allSettled([
            engine.setActiveGarageVehicle(spec),
            engine.previewShowroomCar(spec.modelUrl, spec.id),
          ]),
          new Promise<void>((resolve) => window.setTimeout(resolve, 2600)),
        ]);
        engine.setOverlayVisible(false);
        engine.renderImmediateFrame();
      }
      setAuthTransition({ label: 'Ready', complete: true, initialProgress: 100 });
      await new Promise<void>((resolve) => window.setTimeout(resolve, 140));
    } finally {
      setAuthTransition(null);
      enteringGarageRef.current = false;
    }
  }, []);

  const handleContinueOrDone = useCallback(() => {
    markOnboardingCompleted();
    const engine = engineRef.current;
    engine?.unlockAudioOnGesture();
    setCharacterScreenOpen(false);
    setCharacterScreenManual(false);
    if (engine) {
      engine.setOverlayVisible(false);
      const spec = getSelectedVehicleSpec();
      void engine.setActiveGarageVehicle(spec);
      void engine.previewShowroomCar(spec.modelUrl, spec.id);
    }
  }, []);

  const handleAuthSuccess = useCallback(() => {
    setReturningFromOAuth(false);
    void enterGarageWithLoading('Loading your garage...', 78);
  }, [enterGarageWithLoading]);

  const handleCancelCharacterScreen = useCallback(() => {
    setCharacterScreenOpen(false);
    setCharacterScreenManual(false);
    if (engineRef.current && loadingDismissed) {
      engineRef.current.setOverlayVisible(false);
    }
  }, [loadingDismissed]);

  const handleOpenCharacterScreen = useCallback(
    (mode: CharacterScreenMode = 'select', authTab: AuthTab = 'signin') => {
      setCharacterScreenManual(true);
      setCharacterScreenMode(mode);
      setCharacterAuthTab(authTab);
      setCharacterScreenOpen(true);
    },
    [],
  );

  // Handle Google OAuth redirect return, restored sessions on boot, and OAuth errors cleanly
  useEffect(() => {
    if (authSession.oauthError) {
      setReturningFromOAuth(false);
      setAuthTransition(null);
      setLoadingDismissed(true);
      setCharacterScreenMode('auth');
      setCharacterScreenOpen(true);
      return;
    }

    if (authSession.justSignedInViaOAuth && authSession.userId) {
      consumeJustSignedInViaOAuth();
      setReturningFromOAuth(false);
      syncedCloudCarUserIdRef.current = authSession.userId;
      void enterGarageWithLoading('Loading your garage...');
      return;
    }

    if (returningFromOAuth && authSession.ready && !authSession.userId) {
      setReturningFromOAuth(false);
      setAuthTransition(null);
      if (!hasCompletedOnboarding()) {
        setCharacterScreenMode('auth');
        setCharacterScreenOpen(true);
      }
      return;
    }

    // If a returning player already has a signed-in session, never keep them trapped on first-time picker
    if (authSession.userId) {
      markOnboardingCompleted();
      if (characterScreenOpen && !characterScreenManual) {
        syncedCloudCarUserIdRef.current = authSession.userId;
        if (loadingDismissed) {
          void enterGarageWithLoading('Loading your garage...');
        } else {
          setCharacterScreenOpen(false);
        }
        return;
      }
      // Once cloud save restores on a normal reload, sync the showroom car in place if in garage lobby
      if (
        !returningFromOAuth &&
        syncedCloudCarUserIdRef.current !== authSession.userId &&
        inGarageLobby &&
        stats.carUpgradePhase === 'idle' &&
        engineRef.current
      ) {
        syncedCloudCarUserIdRef.current = authSession.userId;
        const spec = getSelectedVehicleSpec();
        void engineRef.current.setActiveGarageVehicle(spec);
        void engineRef.current.previewShowroomCar(spec.modelUrl, spec.id);
      }
    } else if (authSession.ready) {
      syncedCloudCarUserIdRef.current = null;
    }
  }, [
    authSession.justSignedInViaOAuth,
    authSession.userId,
    authSession.oauthError,
    authSession.ready,
    returningFromOAuth,
    characterScreenOpen,
    characterScreenManual,
    loadingDismissed,
    inGarageLobby,
    stats.carUpgradePhase,
    enterGarageWithLoading,
  ]);

  // Safety guard so returningFromOAuth can never hang indefinitely if auth callback settles slowly
  useEffect(() => {
    if (!returningFromOAuth) return;
    const t = window.setTimeout(() => {
      setReturningFromOAuth(false);
      if (authSession.userId) {
        void enterGarageWithLoading('Loading your garage...');
      } else {
        setAuthTransition(null);
        if (!hasCompletedOnboarding()) {
          setCharacterScreenMode('auth');
          setCharacterScreenOpen(true);
        }
      }
    }, 9000);
    return () => window.clearTimeout(t);
  }, [returningFromOAuth, authSession.userId, enterGarageWithLoading]);

  const handleSignOut = useCallback(async () => {
    syncedCloudCarUserIdRef.current = null;
    await signOutAccount();
  }, []);

  return (
    <div className="fixed inset-0 h-dvh w-screen overflow-hidden bg-[#0b1220]">
      <div
        ref={mountRef}
        className="h-full w-full"
        style={canvasFilterStyle ? { filter: canvasFilterStyle } : undefined}
      />

      {inGarageLobby && gameSettings.graphics.vignette && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[5]"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(0,0,0,0) 48%, rgba(0,0,0,0.62) 100%)',
          }}
        />
      )}

      {inGarageLobby ? (
        <GarageLobbyHud
          engineRef={engineRef}
          stats={stats}
          onStartExplore={handleStartExplore}
          onLaunchSpawn={handleLaunchSpawn}
          onLaunchOnline={handleLaunchOnline}
          onCycleGarageView={handleCycleGarageView}
          onResetGarageCamera={handleResetGarageCamera}
          onToggleVoices={handleToggleVoices}
          authSession={authSession}
          onOpenCharacterScreen={handleOpenCharacterScreen}
          onSignOut={handleSignOut}
        />
      ) : (
        <>
          <WorldMapHud
            engineRef={engineRef}
            stats={stats}
            onSelectZone={handleSelectZone}
            onSelectCoordinates={handleSelectCoordinates}
            onSelectWorldCity={handleSelectWorldCity}
            onSelectCity={handleSelectCity}
          />
          <OnlineRoomHud onTeleportToFriend={handleTeleportToFriend} />
          <TouchDriveHud
            engineRef={engineRef}
            stats={stats}
            capabilities={stats.capabilities}
            onTouchChange={handleTouchChange}
            onToggleIgnition={handleToggleIgnition}
            onRepairVehicle={handleRepairVehicle}
            onToggleFreeCam={handleToggleFreeCam}
            onToggleVoices={handleToggleVoices}
            onReturnToGarage={handleReturnToGarage}
            onTeleportToFriend={handleTeleportToFriend}
          />
        </>
      )}

      <PWAOverlay />

      {loadingDismissed && characterScreenOpen && !authTransition && !errorMessage && (
        <ErrorBoundary>
          <CharacterSelectScreen
            initialMode={characterScreenMode}
            initialAuthTab={characterAuthTab}
            openedManually={characterScreenManual}
            onContinue={handleContinueOrDone}
            onAuthSuccess={handleAuthSuccess}
            onCancel={handleCancelCharacterScreen}
          />
        </ErrorBoundary>
      )}

      {!loadingDismissed && !errorMessage && (
        <LoadingScreen
          stats={stats}
          onEnter={handleEnterWorld}
          onUserTap={handleLoadingTap}
        />
      )}

      <AuthLoadingOverlay
        visible={Boolean(authTransition) && !errorMessage}
        label={authTransition?.label ?? 'Loading...'}
        complete={Boolean(authTransition?.complete)}
        initialProgress={authTransition?.initialProgress ?? 14}
      />

      {/* Solid Pure-Black Loading Screen shared across City spawn, District entry, and World City travel */}
      <ReusableLoadingOverlay
        visible={(spawnLoadingVisible || cityTravelLoading) && !errorMessage}
        label={spawnLoadingLabel}
        progress={spawnLoadingProgress}
      />

      {contextLost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0b1220]/95 p-6 text-center select-none">
          <div className="max-w-sm rounded-2xl border border-white/15 bg-slate-900 p-6 shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-white">
              3D Graphics Paused
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              Graphics were paused by the system.
            </p>
            <button
              type="button"
              onClick={() => {
                const recovered = engineRef.current?.resumeFromContextLoss() ?? false;
                if (recovered) {
                  setContextLost(false);
                } else {
                  window.location.reload();
                }
              }}
              className="mt-4 rounded-lg bg-red-600 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-white hover:bg-red-500"
            >
              Resume Exploring
            </button>
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0b1220]/95 p-6 text-center select-none">
          <div className="max-w-sm rounded-2xl border border-white/15 bg-slate-900 p-6 shadow-2xl">
            <h2 className="font-display text-xl font-bold text-white uppercase tracking-wide">
              Notice
            </h2>
            <p className="mt-2 text-xs text-slate-300 leading-relaxed">
              {errorMessage}
            </p>
            <button
              type="button"
              onClick={() => {
                setErrorMessage(null);
                setInGarageLobby(true);
              }}
              className="mt-4 rounded-lg bg-red-600 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-white hover:bg-red-500"
            >
              Enter Garage Dashboard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const {
    env,
    isMobile,
    isIOS,
    isInstalled,
    isInstallable,
    installPromptSettled,
    justInstalledInBrowser,
    isPortrait,
    install,
  } = usePWAInstall();

  const gateState = resolveAppGateState({
    isMobile,
    isInstalled,
    isPortrait,
  });

  // Only start mounting the 3D engine & loading screen once desktop or installed landscape is reached.
  // If an already-started installed mobile player tilts back to portrait, overlay RotateLandscapeGate
  // without unmounting the engine so their session is preserved.
  const [hasStartedGame, setHasStartedGame] = useState(() => !isMobile || (isInstalled && !isPortrait));

  useEffect(() => {
    if (gateState === 'ready' && !hasStartedGame) {
      setHasStartedGame(true);
    }
  }, [gateState, hasStartedGame]);

  if (gateState === 'install_gate') {
    return (
      <MobileInstallGate
        env={env}
        isInstallable={isInstallable}
        installPromptSettled={installPromptSettled}
        justInstalledInBrowser={justInstalledInBrowser}
        onInstall={install}
      />
    );
  }

  if (!hasStartedGame && gateState === 'rotate_gate') {
    return <RotateLandscapeGate isIOS={isIOS} />;
  }

  return (
    <>
      <GameApp />
      {gateState === 'rotate_gate' && <RotateLandscapeGate isIOS={isIOS} />}
    </>
  );
}
