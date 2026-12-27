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
import { PhoneTvController } from './components/PhoneTvController';
import { PWAOverlay } from './components/PWAOverlay';
import { ReusableLoadingOverlay } from './components/ReusableLoadingOverlay';
import { TouchDriveHud } from './components/TouchDriveHud';
import { TvConsoleGarageHud } from './components/TvConsoleGarageHud';
import { TvDriveHud } from './components/TvDriveHud';
import { TvPairingScreen } from './components/TvPairingScreen';
import { WorldMapHud } from './components/WorldMapHud';
import { usePWAInstall } from './hooks/usePWAInstall';
import { resolveAppGateState } from './lib/pwaEnvironment';
import { carAudioEngine } from './world/carAudioEngine';
import {
  getDriverProfile,
  hasCompletedOnboarding,
  markOnboardingCompleted,
  setDriverProfile,
} from './world/driverAvatars';
import {
  getGameSettings,
  subscribeGameSettings,
  type GameSettings,
} from './world/gameSettings';
import {
  buildVehicleExchangePayload,
  getOwnedVehicles,
  getSelectedVehicleSpec,
  receiveExchangedVehicle,
} from './world/garageVehicles';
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
  getServerRegionByCode,
  makePrivateRoomId,
  makePublicRoomId,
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
import {
  generateTvPairingCode,
  isSmartTvEnvironment,
  parseTvUrlIntent,
  sanitizeTvProfileSyncPayload,
  type DeviceSessionRole,
  type TvProfileSyncPayload,
  type TvTelemetryPacket,
} from './world/tvRemoteProtocol';
import { tvRemoteSession, type TvRemoteState } from './world/tvRemoteSession';
import { DEFAULT_DRIVE_CAPABILITIES, vehicleHornAudio } from './world/vehicleCapabilities';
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
  fuelLevel: 78,
  isRefueling: false,
  nearGasBay: false,
  nearGasStationName: 'I-95 Fuel Plaza',
  nearestGasStationDistM: 1000,
  nozzleConnected: false,
  fuelLitersSession: 0,
  fuelCostSession: 0,
  fuelNotice: null,
};

function GameApp() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<OpenWorldEngine | null>(null);

  const tvIntent = useMemo(
    () =>
      parseTvUrlIntent(
        typeof window !== 'undefined' ? window.location.search : '',
        typeof navigator !== 'undefined' ? navigator.userAgent : '',
        isSmartTvEnvironment(),
      ),
    [],
  );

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

  const [deviceRole, setDeviceRole] = useState<DeviceSessionRole>(() =>
    tvIntent.startInTvHost ? 'tv_host' : 'standalone',
  );
  const [tvPairingCode, setTvPairingCode] = useState<string>(() => generateTvPairingCode());
  const [tvRemoteState, setTvRemoteState] = useState<TvRemoteState>(() =>
    tvRemoteSession.getState(),
  );
  const [phoneTelemetry, setPhoneTelemetry] = useState<TvTelemetryPacket | null>(null);
  const [autoOpenTvCode, setAutoOpenTvCode] = useState<string | null>(() => tvIntent.pairCodeFromUrl);
  const [tvAudioUnlocked, setTvAudioUnlocked] = useState(false);
  const [tvAudioMuted, setTvAudioMuted] = useState(false);
  const [tvBoostReserve, setTvBoostReserve] = useState(1);
  const [tvEngineReadyToBoot, setTvEngineReadyToBoot] = useState<boolean>(
    () => !tvIntent.startInTvHost,
  );
  const [syncedTvProfile, setSyncedTvProfile] = useState<TvProfileSyncPayload | null>(null);
  const pendingTvProfileRef = useRef<TvProfileSyncPayload | null>(null);

  useEffect(() => {
    if (deviceRole !== 'tv_host' || tvRemoteState.peerConnected) {
      setTvEngineReadyToBoot(true);
    }
  }, [deviceRole, tvRemoteState.peerConnected]);

  useEffect(() => {
    initSupabaseAuth();
    void onlineMultiplayer.acquireAppPresence();
    const unsubSettings = subscribeGameSettings(setGameSettings);
    const unsubAuth = subscribeAuthSession(setAuthSession);
    const unsubTv = tvRemoteSession.subscribe(setTvRemoteState);
    return () => {
      unsubSettings();
      unsubAuth();
      unsubTv();
      tvRemoteSession.disconnect(false);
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
    if (!tvEngineReadyToBoot) return;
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
      engine.setOverlayVisible(!autostartParam && deviceRole !== 'tv_host');
      if (typeof window !== 'undefined') {
        (window as unknown as { __engine?: unknown }).__engine = engine;
      }
      engineRef.current = engine;

      const pendingProfile = pendingTvProfileRef.current;
      if (pendingProfile) {
        const chosen =
          pendingProfile.ownedCars.find((c) => c.carId === pendingProfile.selectedCarId) ??
          pendingProfile.ownedCars[0];
        if (chosen) {
          const applied = receiveExchangedVehicle(chosen.vehicle);
          if (applied) {
            void engine.setActiveGarageVehicle(applied).then(() => {
              void engine.previewShowroomCar(applied.modelUrl, applied.id).then(() => {
                if (deviceRole === 'tv_host') {
                  engine.snapShowroomToShowcase();
                }
              });
            });
          }
        }
      } else if (deviceRole === 'tv_host') {
        const selected = getSelectedVehicleSpec();
        void engine.previewShowroomCar(selected.modelUrl, selected.id).then(() => {
          engine.snapShowroomToShowcase();
        });
      }

      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      console.error('[App] Failed to initialize 3D engine:', err);
      setErrorMessage(err instanceof Error ? err.message : 'Failed to initialize 3D graphics');
      return undefined;
    }
  }, [tvEngineReadyToBoot]);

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
    } catch (err) {
      console.error('[App] Failed to launch explore world:', err);
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to load the city right now. Please try again.',
      );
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
            : dest.cityId === 'rise-circuit'
              ? 'RISE Circuit'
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
    } catch (err) {
      console.error('[App] Failed to launch spawn destination:', err);
      setErrorMessage(
        err instanceof Error ? err.message : `Unable to load ${labelName}. Please try again.`,
      );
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
      if (deviceRole === 'tv_host') {
        engine.snapShowroomToShowcase();
      } else {
        engine.renderImmediateFrame();
      }
      setInGarageLobby(true);
    } finally {
      setSpawnLoadingVisible(false);
      setSpawnLoadingProgress(undefined);
    }
  }, [deviceRole]);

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
    () =>
      isAutostart ||
      hasPendingOAuthCallbackInUrl() ||
      tvIntent.startInTvHost ||
      Boolean(tvIntent.pairCodeFromUrl),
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

  // Keep fresh refs for async TV host callbacks
  const inGarageLobbyRef = useRef(inGarageLobby);
  inGarageLobbyRef.current = inGarageLobby;
  const statsRef = useRef(stats);
  statsRef.current = stats;
  const tvAudioMutedRef = useRef(tvAudioMuted);
  tvAudioMutedRef.current = tvAudioMuted;
  const tvBoostReserveRef = useRef(tvBoostReserve);
  tvBoostReserveRef.current = tvBoostReserve;
  const tvLaunchErrorRef = useRef<string | null>(null);
  const handleSelectCityRef = useRef(handleSelectCity);
  handleSelectCityRef.current = handleSelectCity;
  const handleLaunchOnlineRef = useRef(handleLaunchOnline);
  handleLaunchOnlineRef.current = handleLaunchOnline;
  const handleReturnToGarageRef = useRef(handleReturnToGarage);
  handleReturnToGarageRef.current = handleReturnToGarage;

  // Pause local 3D engine while this device acts purely as the wireless phone controller
  useEffect(() => {
    engineRef.current?.setMenuPaused(deviceRole === 'phone_controller');
    return () => {
      if (deviceRole === 'phone_controller') {
        engineRef.current?.setMenuPaused(false);
      }
    };
  }, [deviceRole]);

  // Unlock TV audio on first user interaction anywhere on TV window
  useEffect(() => {
    if (deviceRole !== 'tv_host' || tvAudioUnlocked) return;
    const unlock = () => {
      engineRef.current?.unlockAudioOnGesture();
      setTvAudioUnlocked(true);
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [deviceRole, tvAudioUnlocked]);

  // Start Smart TV Host listener room while deviceRole === 'tv_host'
  useEffect(() => {
    if (deviceRole !== 'tv_host') return;
    let cancelled = false;
    let lastAutoIgnitionAt = 0;

    void tvRemoteSession.startTvHost(tvPairingCode, {
      onPeerConnected: () => {
        if (cancelled) return;
        setLoadingDismissed(true);
        setTvEngineReadyToBoot(true);
        engineRef.current?.setOverlayVisible(false);
      },
      onPeerDisconnected: () => {
        if (cancelled) return;
        vehicleHornAudio.setActive(false);
        engineRef.current?.setTouchControl({
          steer: 0,
          throttle: 0,
          brake: false,
          brakePressure: 0,
          handbrake: false,
          boost: false,
        });
        if (!inGarageLobbyRef.current) {
          void handleReturnToGarageRef.current();
        }
      },
      onInput: (pkt) => {
        if (cancelled) return;
        const eng = engineRef.current;
        if (eng) {
          if (
            pkt.throttle > 0.15 &&
            eng.getDriveTelemetry().engineState === 'off' &&
            performance.now() - lastAutoIgnitionAt > 1200
          ) {
            lastAutoIgnitionAt = performance.now();
            eng.toggleVehicleIgnition();
          }
          eng.setTouchControl({
            steer: pkt.steer,
            throttle: pkt.throttle,
            brake: pkt.brake,
            brakePressure: pkt.brakePressure,
            handbrake: pkt.handbrake,
            boost: pkt.boost,
            gear: pkt.gear,
            manualGear: pkt.manualGear,
            lowBeam: pkt.lowBeam,
            highBeam: pkt.highBeam,
            leftSignal: pkt.leftSignal,
            rightSignal: pkt.rightSignal,
            hazard: pkt.hazard,
            sportMode: pkt.sportMode,
            driftAssist: pkt.driftAssist,
            driveTrain: pkt.driveTrain,
            doorsOpen: pkt.doorsOpen,
            hoodOpen: pkt.hoodOpen,
            bootOpen: pkt.bootOpen,
            driveCameraIdx: pkt.driveCameraIdx,
          });
        }
        vehicleHornAudio.setActive(Boolean(pkt.horn) && !tvAudioMutedRef.current);
      },
      onAction: (act) => {
        if (cancelled) return;
        const eng = engineRef.current;
        if (act.type === 'sync_profile') {
          const safe = sanitizeTvProfileSyncPayload(act.profile);
          if (!safe) return;
          pendingTvProfileRef.current = safe;
          setSyncedTvProfile(safe);
          setDriverProfile({
            displayName: safe.displayName,
            avatarId: safe.avatarId,
          });
          onlineMultiplayer.setTvPairedPlayerIdentity(safe.playerId);
          const chosen =
            safe.ownedCars.find((c) => c.carId === safe.selectedCarId) ?? safe.ownedCars[0];
          if (chosen) {
            const applied = receiveExchangedVehicle(chosen.vehicle);
            if (applied && eng) {
              void eng.setActiveGarageVehicle(applied).then(() => {
                void eng.previewShowroomCar(applied.modelUrl, applied.id).then(() => {
                  eng.snapShowroomToShowcase();
                });
              });
            }
          }
          return;
        }
        if (act.type === 'sync_vehicle' || act.type === 'select_garage_car') {
          const applied = receiveExchangedVehicle(act.vehicle);
          if (applied && eng) {
            void eng.setActiveGarageVehicle(applied).then(() => {
              void eng.previewShowroomCar(applied.modelUrl, applied.id).then(() => {
                eng.snapShowroomToShowcase();
              });
            });
          }
          if (act.type === 'select_garage_car') {
            setSyncedTvProfile((prev) =>
              prev ? { ...prev, selectedCarId: act.vehicle.carId } : prev,
            );
            if (pendingTvProfileRef.current) {
              pendingTvProfileRef.current = {
                ...pendingTvProfileRef.current,
                selectedCarId: act.vehicle.carId,
              };
            }
          }
          return;
        }
        if (act.type === 'cycle_garage_camera') {
          eng?.cycleGarageCornerView();
          return;
        }
        if (act.type === 'reset_garage_camera') {
          eng?.snapShowroomToShowcase();
          return;
        }
        if (act.type === 'set_garage_time') {
          eng?.setTimeMode(act.mode);
          return;
        }
        if (act.type === 'toggle_ignition') {
          eng?.toggleVehicleIgnition();
        } else if (act.type === 'repair_vehicle') {
          eng?.repairPlayerVehicle();
        } else if (act.type === 'unflip_vehicle') {
          eng?.unflipVehicle();
        } else if (act.type === 'launch_city') {
          tvLaunchErrorRef.current = null;
          void handleSelectCityRef.current(act.cityId).catch((err) => {
            const msg = err instanceof Error ? err.message : 'Unable to launch city on TV.';
            tvLaunchErrorRef.current = msg;
          });
        } else if (act.type === 'launch_online_tv') {
          tvLaunchErrorRef.current = null;
          const matchedDest = SPAWN_LOCATIONS.find(
            (loc) => loc.destination.cityId === act.cityId,
          )?.destination;
          const dest: SpawnDestination = matchedDest ?? {
            kind: 'coords',
            x: 0,
            z: 0,
            areaLabel: act.cityLabel,
            cityId: act.cityId as CityId,
          };
          const myId = onlineMultiplayer.getSnapshot().myPlayerId;
          const roomId = act.friendsOnly
            ? makePrivateRoomId(myId)
            : makePublicRoomId(act.country, act.cityId);
          void handleLaunchOnlineRef
            .current({
              room: {
                roomId,
                country: act.country,
                cityId: act.cityId,
                cityLabel: act.cityLabel,
                friendsOnly: act.friendsOnly,
                showCustomBody: true,
                hostFriendId: act.followFriendId,
              },
              dest,
              followFriendId: act.followFriendId,
            })
            .catch((err) => {
              const msg =
                err instanceof Error
                  ? err.message
                  : 'Internet connection is required to join an online room.';
              tvLaunchErrorRef.current = msg;
            });
        } else if (act.type === 'return_garage') {
          tvLaunchErrorRef.current = null;
          void handleReturnToGarageRef.current();
        }
      },
    });

    return () => {
      cancelled = true;
      vehicleHornAudio.setActive(false);
    };
  }, [deviceRole, tvPairingCode]);

  // Stream live telemetry & nitrous bar updates from TV -> Phone while paired
  useEffect(() => {
    if (deviceRole !== 'tv_host' || !tvRemoteState.peerConnected) return;
    let lastTick = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.25, Math.max(0.01, (now - lastTick) / 1000));
      lastTick = now;
      const eng = engineRef.current;
      const boosting = Boolean(eng?.isBoostHeld());
      const nextReserve = Math.max(
        0,
        Math.min(1, tvBoostReserveRef.current + (boosting ? -0.26 * dt : 0.14 * dt)),
      );
      if (Math.abs(nextReserve - tvBoostReserveRef.current) > 0.015) {
        setTvBoostReserve(nextReserve);
      }
      const tel = eng?.getDriveTelemetry();
      const snapStats = statsRef.current;
      const onlineSnap = onlineMultiplayer.getSnapshot();
      tvRemoteSession.sendTelemetry({
        ts: Date.now(),
        speedKmh: tel?.speedKmh ?? snapStats.speedKmh,
        rpm: tel?.rpm ?? snapStats.rpm,
        redlineRpm: tel?.redlineRpm ?? 7600,
        gearLabel: tel?.gearLabel ?? snapStats.gearLabel,
        engineState: tel?.engineState ?? snapStats.engineState,
        vehicleLabel: snapStats.vehicleLabel,
        currentArea: snapStats.currentArea,
        cityId: eng?.getActiveCityId() ?? 'nyc',
        inGarage: inGarageLobbyRef.current,
        boostReserve: nextReserve,
        fuelLevel: tel?.fuelLevel ?? snapStats.fuelLevel,
        isFlipped: Boolean(snapStats.isFlipped),
        driveCameraIdx: eng?.getDriveCameraIdx() ?? 0,
        inOnlineRoom: Boolean(onlineSnap.activeRoom),
        onlineRoomCount: onlineSnap.activeRoom ? Math.max(1, onlineSnap.roomMembers.length) : 0,
        onlineRoomLabel: onlineSnap.activeRoom
          ? `${onlineSnap.activeRoom.cityLabel} · ${getServerRegionByCode(onlineSnap.activeRoom.country).shortLabel}`
          : undefined,
        launchError: tvLaunchErrorRef.current ?? undefined,
      });
    }, 85);
    return () => window.clearInterval(id);
  }, [deviceRole, tvRemoteState.peerConnected]);

  const handleConnectToTv = useCallback(async (code: string): Promise<boolean> => {
    setPhoneTelemetry(null);
    return tvRemoteSession.connectPhone(code, {
      onConnected: () => {
        setDeviceRole('phone_controller');
        const driver = getDriverProfile();
        const auth = getAuthSessionState();
        const owned = getOwnedVehicles();
        const activeSpec = getSelectedVehicleSpec();
        const profilePayload: TvProfileSyncPayload = {
          displayName: driver.displayName,
          avatarId: driver.avatarId,
          playerId: onlineMultiplayer.getSnapshot().myPlayerId,
          signedInEmail: auth.email,
          authProvider: auth.authProvider,
          selectedCarId: activeSpec.id,
          ownedCars: owned.map((car) => {
            const v = buildVehicleExchangePayload(car);
            return {
              carId: v.carId,
              name: v.name,
              brand: v.brand,
              horsepower: v.horsepower,
              drivetrain: v.drivetrain,
              paintHex: v.paintHex,
              vehicle: v,
            };
          }),
          cash: 0,
          coins: 0,
        };
        setSyncedTvProfile(profilePayload);
        tvRemoteSession.sendAction({
          type: 'sync_profile',
          profile: profilePayload,
          ts: Date.now(),
        });
        tvRemoteSession.sendAction({
          type: 'sync_vehicle',
          vehicle: buildVehicleExchangePayload(activeSpec),
          ts: Date.now(),
        });
      },
      onDisconnected: () => {
        setDeviceRole('standalone');
        setPhoneTelemetry(null);
        setSyncedTvProfile(null);
      },
      onTelemetry: (tel) => {
        setPhoneTelemetry(tel);
      },
    });
  }, []);

  const handleCancelTvConnect = useCallback(() => {
    if (deviceRole === 'standalone') {
      tvRemoteSession.disconnect(false);
    }
  }, [deviceRole]);

  const handleDisconnectPhoneController = useCallback(() => {
    tvRemoteSession.disconnect(true);
    setDeviceRole('standalone');
    setPhoneTelemetry(null);
    setSyncedTvProfile(null);
  }, []);

  const handleEnterTvHostMode = useCallback(() => {
    tvRemoteSession.disconnect(false);
    pendingTvProfileRef.current = null;
    setSyncedTvProfile(null);
    onlineMultiplayer.setTvPairedPlayerIdentity(null);
    setErrorMessage(null);
    setInGarageLobby(true);
    setTvEngineReadyToBoot(false);
    setLoadingDismissed(true);
    setTvPairingCode(generateTvPairingCode());
    setDeviceRole('tv_host');
  }, []);

  const handleExitTvHostMode = useCallback(() => {
    vehicleHornAudio.setActive(false);
    carAudioEngine.setMuted(false);
    setTvAudioMuted(false);
    pendingTvProfileRef.current = null;
    setSyncedTvProfile(null);
    onlineMultiplayer.setTvPairedPlayerIdentity(null);
    tvRemoteSession.disconnect(true);
    setTvEngineReadyToBoot(true);
    setDeviceRole('standalone');
    if (!inGarageLobbyRef.current) {
      void handleReturnToGarageRef.current();
    }
  }, []);

  const handleUnlockTvAudio = useCallback(() => {
    engineRef.current?.unlockAudioOnGesture();
    setTvAudioUnlocked(true);
    if (tvAudioMutedRef.current) {
      carAudioEngine.setMuted(false);
      setTvAudioMuted(false);
    }
  }, []);

  const handleToggleTvMute = useCallback(() => {
    engineRef.current?.unlockAudioOnGesture();
    setTvAudioUnlocked(true);
    const nextMuted = !tvAudioMutedRef.current;
    setTvAudioMuted(nextMuted);
    carAudioEngine.setMuted(nextMuted);
    if (nextMuted) {
      vehicleHornAudio.setActive(false);
    }
  }, []);

  return (
    <div className="fixed inset-0 h-full w-full overflow-hidden bg-[#0b1220]">
      <div
        ref={mountRef}
        className="h-full w-full"
        style={canvasFilterStyle ? { filter: canvasFilterStyle } : undefined}
      />

      {inGarageLobby && deviceRole !== 'phone_controller' && gameSettings.graphics.vignette && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[5]"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(0,0,0,0) 48%, rgba(0,0,0,0.62) 100%)',
          }}
        />
      )}

      {deviceRole === 'phone_controller' ? (
        <PhoneTvController
          remoteState={tvRemoteState}
          telemetry={phoneTelemetry}
          syncedProfile={syncedTvProfile}
          onSendInput={(pkt) => tvRemoteSession.sendInput(pkt)}
          onSendAction={(act) => tvRemoteSession.sendAction(act)}
          onDisconnect={handleDisconnectPhoneController}
        />
      ) : deviceRole === 'tv_host' ? (
        inGarageLobby ? (
          !tvRemoteState.peerConnected ? (
            <TvPairingScreen
              pairingCode={tvPairingCode}
              remoteState={tvRemoteState}
              onRegenerateCode={() => setTvPairingCode(generateTvPairingCode())}
              onExitTvMode={handleExitTvHostMode}
            />
          ) : (
            <TvConsoleGarageHud
              stats={stats}
              remoteState={tvRemoteState}
              profile={syncedTvProfile}
              audioUnlocked={tvAudioUnlocked}
              audioMuted={tvAudioMuted}
              onUnlockAudio={handleUnlockTvAudio}
              onToggleMute={handleToggleTvMute}
              onDisconnectTv={handleExitTvHostMode}
            />
          )
        ) : (
          <>
            <WorldMapHud
              engineRef={engineRef}
              stats={stats}
              tvMode={true}
              onSelectZone={handleSelectZone}
              onSelectCoordinates={handleSelectCoordinates}
              onSelectWorldCity={handleSelectWorldCity}
              onSelectCity={handleSelectCity}
            />
            <OnlineRoomHud onTeleportToFriend={handleTeleportToFriend} />
            <TvDriveHud
              engineRef={engineRef}
              stats={stats}
              remoteState={tvRemoteState}
              boostReserve={tvBoostReserve}
              driverName={syncedTvProfile?.displayName}
              playerId={syncedTvProfile?.playerId}
              audioUnlocked={tvAudioUnlocked}
              audioMuted={tvAudioMuted}
              onUnlockAudio={handleUnlockTvAudio}
              onToggleMute={handleToggleTvMute}
              onDisconnectTv={handleExitTvHostMode}
            />
          </>
        )
      ) : inGarageLobby ? (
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
          tvRemoteState={tvRemoteState}
          onConnectToTv={handleConnectToTv}
          onCancelTvConnect={handleCancelTvConnect}
          onEnterTvHostMode={handleEnterTvHostMode}
          autoOpenTvCode={autoOpenTvCode}
          onConsumeAutoOpenTvCode={() => setAutoOpenTvCode(null)}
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

      {!loadingDismissed &&
        !errorMessage &&
        tvEngineReadyToBoot &&
        deviceRole !== 'tv_host' && (
          <LoadingScreen
            stats={stats}
            onEnter={handleEnterWorld}
            onUserTap={handleLoadingTap}
            onOpenTvMode={handleEnterTvHostMode}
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
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#0b1220]/95 p-6 text-center select-none"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 40,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#0b1220',
            padding: 24,
            textAlign: 'center',
          }}
        >
          <div className="max-w-md rounded-2xl border border-white/15 bg-slate-900 p-6 shadow-2xl">
            <h2 className="font-display text-xl font-bold text-white uppercase tracking-wide">
              {deviceRole === 'tv_host' || tvIntent.isTvDevice
                ? 'TV Graphics Notice'
                : 'Notice'}
            </h2>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              {errorMessage}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                data-testid="error-switch-tv-mode"
                onClick={() => {
                  handleEnterTvHostMode();
                }}
                className="rounded-lg bg-sky-600 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-white hover:bg-sky-500"
              >
                {deviceRole === 'tv_host'
                  ? 'Show Pairing Code'
                  : 'TV Mode (QR Code)'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    const url = new URL(window.location.href);
                    url.searchParams.set('tvlow', '1');
                    url.searchParams.delete('tv');
                    window.location.replace(url.toString());
                  }
                }}
                className="rounded-lg border border-sky-400/50 bg-sky-500/20 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-sky-200 hover:bg-sky-500/30"
              >
                {deviceRole === 'tv_host' || tvIntent.isTvDevice
                  ? 'Retry Ultra-Light TV'
                  : 'Retry Low Memory'}
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg border border-white/20 bg-white/10 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-white hover:bg-white/20"
              >
                Reload
              </button>
            </div>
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
    isInstalled,
    isInstallable,
    installPromptSettled,
    justInstalledInBrowser,
    isPortrait,
    install,
  } = usePWAInstall();

  const tvIntent = useMemo(
    () =>
      parseTvUrlIntent(
        typeof window !== 'undefined' ? window.location.search : '',
        typeof navigator !== 'undefined' ? navigator.userAgent : '',
        isSmartTvEnvironment(),
      ),
    [],
  );

  const gateState = resolveAppGateState({
    isMobile,
    isInstalled,
    isPortrait,
    isTvDevice: tvIntent.isTvDevice,
    hasTvPairCode: Boolean(tvIntent.pairCodeFromUrl),
  });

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

  return <GameApp />;
}
