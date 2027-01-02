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
import type { OnlineLaunchPayload } from './components/OnlineLobbyScreen';
import { OnlineRoomHud } from './components/OnlineRoomHud';
import { PhoneTvController } from './components/PhoneTvController';
import { PWAOverlay } from './components/PWAOverlay';
import { ReusableLoadingOverlay } from './components/ReusableLoadingOverlay';
import { TouchDriveHud } from './components/TouchDriveHud';
import { TvConsoleGarageHud, TV_CONSOLE_TABS } from './components/TvConsoleGarageHud';
import { TvDriveHud } from './components/TvDriveHud';
import { TvPairingScreen } from './components/TvPairingScreen';
import { WorldMapHud } from './components/WorldMapHud';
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
  acquireGarageVehicle,
  buildVehicleExchangePayload,
  getCatalogVehicles,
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
  ONLINE_SERVERS,
  onlineMultiplayer,
  type OnlineSnapshot,
} from './world/onlineMultiplayer';
import {
  OpenWorldEngine,
  type WorldStats,
} from './world/OpenWorldEngine';
import { TvLiteEngine } from './world/TvLiteEngine';
import type { TouchControlInput } from './world/openWorldActors';
import type { OpenGeoWorldCityEntry } from './world/openGeoWorldTiles';
import type { CityId } from './all_world/mountAllWorld';
import { SPAWN_LOCATIONS, type SpawnDestination } from './world/spawnCatalog';
import {
  generateTvPairingCode,
  isSmartTvEnvironment,
  parseTvUrlIntent,
  sanitizeTvProfileSyncPayload,
  setRememberedTvDevice,
  type DeviceSessionRole,
  type TvCatalogCarSummary,
  type TvConsoleTab,
  type TvMenuNavCommand,
  type TvOwnedCarSummary,
  type TvProfileSyncPayload,
  type TvScreenMode,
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
  const tvLiteEngineRef = useRef<TvLiteEngine | null>(null);
  const tvActiveEngineRef = useRef<OpenWorldEngine | TvLiteEngine | null>(null);
  const getAnyEngine = useCallback(
    (): OpenWorldEngine | TvLiteEngine | null =>
      engineRef.current ?? tvLiteEngineRef.current,
    [],
  );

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
  const [tvEngineBootAttempt, setTvEngineBootAttempt] = useState(0);
  const [forceTvLiteMode, setForceTvLiteMode] = useState(false);
  const [syncedTvProfile, setSyncedTvProfile] = useState<TvProfileSyncPayload | null>(null);
  const pendingTvProfileRef = useRef<TvProfileSyncPayload | null>(null);

  // PS5-style TV Console menu state (0 WebGL / 0 VRAM while tvScreenMode === 'menu')
  const [tvScreenMode, setTvScreenMode] = useState<TvScreenMode>('menu');
  const [tvMenuTab, setTvMenuTab] = useState<TvConsoleTab>('home');
  const [tvFocusIndex, setTvFocusIndex] = useState(0);
  const [tvMenuPrompt, setTvMenuPrompt] = useState<'friend_id' | undefined>(undefined);
  const [tvSelectedCountry, setTvSelectedCountry] = useState<string>(
    () => onlineMultiplayer.getSnapshot().myCountry || 'GLOBAL',
  );
  const [tvSelectedCityId, setTvSelectedCityId] = useState<string>('nyc');
  const [tvDriveMode, setTvDriveMode] = useState<'solo' | 'online'>('solo');
  const [tvFriendsOnly, setTvFriendsOnly] = useState(false);
  const [tvNotice, setTvNotice] = useState<string | undefined>(undefined);
  const [tvOnlineSnap, setTvOnlineSnap] = useState<OnlineSnapshot>(() =>
    onlineMultiplayer.getSnapshot(),
  );
  const tvNoticeTimerRef = useRef<number | null>(null);
  const pendingTvBootActionRef = useRef<
    | null
    | { kind: 'view3d' }
    | { kind: 'drive_solo'; cityId: string }
    | {
        kind: 'drive_online';
        country: string;
        cityId: string;
        cityLabel: string;
        friendsOnly: boolean;
        followFriendId?: string;
      }
  >(null);

  const flashTvNotice = useCallback((msg: string, durationMs = 4500) => {
    setTvNotice(msg);
    if (tvNoticeTimerRef.current !== null) {
      window.clearTimeout(tvNoticeTimerRef.current);
    }
    tvNoticeTimerRef.current = window.setTimeout(() => {
      setTvNotice(undefined);
      tvNoticeTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    if (deviceRole !== 'tv_host') return;
    setTvOnlineSnap(onlineMultiplayer.getSnapshot());
    const unsub = onlineMultiplayer.subscribe(setTvOnlineSnap);
    return () => unsub();
  }, [deviceRole]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('notv') === '1') {
      setRememberedTvDevice(false);
      return;
    }
    if (tvIntent.startInTvHost) {
      setRememberedTvDevice(true);
    }
  }, [tvIntent.startInTvHost]);

  useEffect(() => {
    // Only non-TV standalone devices auto-boot the 3D engine immediately.
    // Smart TV hosts keep WebGL completely off (0 MB VRAM) during pairing & console menus.
    // Paired phone controllers also shut down their own 3D engine and mute local sound
    // so 100% of graphics and audio run strictly on the TV.
    if (deviceRole === 'standalone') {
      setTvEngineReadyToBoot(true);
    } else if (deviceRole === 'phone_controller') {
      setTvEngineReadyToBoot(false);
      carAudioEngine.setMuted(true);
      vehicleHornAudio.setActive(false);
    }
  }, [deviceRole]);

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
    if (deviceRole === 'tv_host' || tvIntent.isTvDevice) return undefined;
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
  }, [
    deviceRole,
    tvIntent.isTvDevice,
    gameSettings.graphics.colorCorrection,
    gameSettings.graphics.bloom,
  ]);

  useEffect(() => {
    if (!tvEngineReadyToBoot) return;
    const container = mountRef.current;
    if (!container) return;

    const isTvSession = deviceRole === 'tv_host' || tvIntent.isTvDevice;
    let mountedWebGL: OpenWorldEngine | null = null;
    let mountedLite: TvLiteEngine | null = null;

    const wirePendingTvLaunch = (activeEngine: OpenWorldEngine | TvLiteEngine) => {
      const pendingBoot = pendingTvBootActionRef.current;
      if (deviceRole === 'tv_host' && pendingBoot && pendingBoot.kind !== 'view3d') {
        pendingTvBootActionRef.current = null;
        activeEngine.unlockAudioOnGesture();
        if (!tvAudioMutedRef.current) {
          carAudioEngine.setMuted(false);
        }
        if (pendingBoot.kind === 'drive_solo') {
          window.setTimeout(() => {
            void handleSelectCityRef.current(pendingBoot.cityId).catch((err) => {
              const msg = err instanceof Error ? err.message : 'Unable to launch city on TV.';
              tvLaunchErrorRef.current = msg;
              setSpawnLoadingVisible(false);
              setSpawnLoadingProgress(undefined);
              flashTvNotice(msg);
            });
          }, 80);
        } else if (pendingBoot.kind === 'drive_online') {
          const matchedDest = SPAWN_LOCATIONS.find(
            (loc) => loc.id === pendingBoot.cityId || loc.destination.cityId === pendingBoot.cityId,
          )?.destination;
          const dest: SpawnDestination = matchedDest ?? {
            kind: 'coords',
            x: 0,
            z: 0,
            areaLabel: pendingBoot.cityLabel,
            cityId: pendingBoot.cityId as CityId,
          };
          const myId = onlineMultiplayer.getSnapshot().myPlayerId;
          const roomId = pendingBoot.friendsOnly
            ? makePrivateRoomId(myId)
            : makePublicRoomId(pendingBoot.country, pendingBoot.cityId);
          window.setTimeout(() => {
            void handleLaunchOnlineRef
              .current({
                room: {
                  roomId,
                  country: pendingBoot.country,
                  cityId: pendingBoot.cityId,
                  cityLabel: pendingBoot.cityLabel,
                  friendsOnly: pendingBoot.friendsOnly,
                  showCustomBody: true,
                  hostFriendId: pendingBoot.followFriendId,
                },
                dest,
                followFriendId: pendingBoot.followFriendId,
              })
              .catch((err) => {
                const msg =
                  err instanceof Error
                    ? err.message
                    : 'Internet connection is required to join an online room.';
                tvLaunchErrorRef.current = msg;
                setSpawnLoadingVisible(false);
                setSpawnLoadingProgress(undefined);
                flashTvNotice(msg);
              });
          }, 80);
        }
      } else {
        if (pendingBoot?.kind === 'view3d') {
          pendingTvBootActionRef.current = null;
        }
        const pendingProfile = pendingTvProfileRef.current;
        if (pendingProfile) {
          const chosen =
            pendingProfile.ownedCars.find((c) => c.carId === pendingProfile.selectedCarId) ??
            pendingProfile.ownedCars[0];
          if (chosen) {
            const applied = receiveExchangedVehicle(chosen.vehicle);
            if (applied) {
              void activeEngine.setActiveGarageVehicle(applied).then(() => {
                void activeEngine.previewShowroomCar(applied.modelUrl, applied.id).then(() => {
                  if (deviceRole === 'tv_host') {
                    activeEngine.snapShowroomToShowcase();
                  }
                });
              });
            }
          }
        } else if (deviceRole === 'tv_host') {
          const selected = getSelectedVehicleSpec();
          void activeEngine.previewShowroomCar(selected.modelUrl, selected.id).then(() => {
            activeEngine.snapShowroomToShowcase();
          });
        }
      }
    };

    try {
      const pendingBoot = pendingTvBootActionRef.current;
      if (isTvSession && forceTvLiteMode) {
        throw new Error('TV_LITE_FORCED');
      }
      const engine = new OpenWorldEngine(container, {
        onStatsChange: setStats,
        onContextLost: (lost) => {
          if (lost && isTvSession) {
            if (!pendingTvBootActionRef.current) {
              pendingTvBootActionRef.current = {
                kind: 'drive_solo',
                cityId: tvSelectedCityIdRef.current || 'nyc',
              };
            }
            setForceTvLiteMode(true);
            setContextLost(false);
            return;
          }
          setContextLost(lost);
        },
        onError: (msg) => {
          if (isTvSession) {
            console.warn('[App] WebGL error on Smart TV, switching to TV Lite mode:', msg);
            if (!pendingTvBootActionRef.current) {
              pendingTvBootActionRef.current = {
                kind: 'drive_solo',
                cityId: tvSelectedCityIdRef.current || 'nyc',
              };
            }
            setForceTvLiteMode(true);
            return;
          }
          setErrorMessage(msg);
        },
        forceSmartTv: deviceRole === 'tv_host',
        skipInitialShowroom:
          deviceRole === 'tv_host' && (!pendingBoot || pendingBoot.kind !== 'view3d'),
      });
      mountedWebGL = engine;
      const autostartParam =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('autostart') === '1';
      engine.setOverlayVisible(!autostartParam && deviceRole !== 'tv_host');
      if (typeof window !== 'undefined') {
        (window as unknown as { __engine?: unknown }).__engine = engine;
      }
      engineRef.current = engine;
      tvLiteEngineRef.current = null;
      tvActiveEngineRef.current = engine;
      wirePendingTvLaunch(engine);

      return () => {
        engine.dispose();
        engineRef.current = null;
        if (tvActiveEngineRef.current === engine) {
          tvActiveEngineRef.current = null;
        }
      };
    } catch (err) {
      if (isTvSession) {
        console.warn('[App] WebGL2 unavailable on Smart TV, starting TV Lite Drive engine:', err);
        const lite = new TvLiteEngine(container, {
          onStatsChange: setStats,
          onContextLost: setContextLost,
          onError: setErrorMessage,
          forceSmartTv: true,
          skipInitialShowroom: true,
        });
        mountedLite = lite;
        engineRef.current = null;
        tvLiteEngineRef.current = lite;
        tvActiveEngineRef.current = lite;
        setErrorMessage(null);
        setContextLost(false);
        if (typeof window !== 'undefined') {
          (window as unknown as { __engine?: unknown }).__engine = lite;
        }
        wirePendingTvLaunch(lite);
        flashTvNotice('TV Compatibility Mode active — ready to drive!', 3200);
        return () => {
          lite.dispose();
          tvLiteEngineRef.current = null;
          if (tvActiveEngineRef.current === lite) {
            tvActiveEngineRef.current = null;
          }
        };
      }
      console.error('[App] Failed to initialize 3D engine:', err);
      setErrorMessage(err instanceof Error ? err.message : 'Failed to initialize 3D graphics');
      void mountedWebGL;
      void mountedLite;
      return undefined;
    }
  }, [tvEngineReadyToBoot, tvEngineBootAttempt, forceTvLiteMode]);

  const handleSelectZone = useCallback(
    (zone: WorldZoneId) => {
      const engine = getAnyEngine();
      engine?.ensureWorkshopHidden();
      engine?.flyToZone(zone);
    },
    [getAnyEngine],
  );

  const handleSelectCoordinates = useCallback(
    (x: number, z: number) => {
      const engine = getAnyEngine();
      engine?.ensureWorkshopHidden();
      engine?.flyToCoordinates(x, z);
    },
    [getAnyEngine],
  );

  const waitTwoFrames = () =>
    new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );

  const handleSelectWorldCity = useCallback(
    async (city: OpenGeoWorldCityEntry) => {
      const engine = getAnyEngine();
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
    },
    [getAnyEngine],
  );

  const handleStartExplore = useCallback(async () => {
    const engine = getAnyEngine();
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
      engine.renderImmediateFrame();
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
  }, [getAnyEngine]);

  const handleLaunchSpawn = useCallback(
    async (dest: SpawnDestination) => {
      const engine = getAnyEngine();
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
        engine.renderImmediateFrame();
        await waitTwoFrames();
      } else {
        setInGarageLobby(false);
      }
    } catch (err) {
      console.error('[App] Failed to launch spawn destination:', err);
      if ((deviceRole === 'tv_host' || tvIntent.isTvDevice) && !forceTvLiteMode) {
        pendingTvBootActionRef.current = {
          kind: 'drive_solo',
          cityId: dest.cityId ?? tvSelectedCityIdRef.current ?? 'nyc',
        };
        setForceTvLiteMode(true);
        return;
      }
      setErrorMessage(
        err instanceof Error ? err.message : `Unable to load ${labelName}. Please try again.`,
      );
    } finally {
      engine?.setOverlayVisible(false);
      setSpawnLoadingVisible(false);
      setSpawnLoadingProgress(undefined);
    }
  }, [deviceRole, forceTvLiteMode, getAnyEngine, tvIntent.isTvDevice]);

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

      getAnyEngine()?.setOnlineRoomActive(true, payload.room.showCustomBody);
      await handleLaunchSpawn(finalDest);

      // Snap beside the friend's latest real-time position in case they drove while the city loaded
      const activeEngineAfterSpawn = getAnyEngine();
      if (payload.followFriendId && activeEngineAfterSpawn) {
        const latestRec = onlineMultiplayer.getRemotePlayersMap().get(payload.followFriendId);
        if (latestRec) {
          const offset = computeSpawnOffsetNearFriend(
            latestRec.state.x,
            latestRec.state.z,
            latestRec.state.yaw,
          );
          activeEngineAfterSpawn.teleportPlayer(offset.x, offset.z, offset.yaw);
        }
      }
    },
    [getAnyEngine, handleLaunchSpawn],
  );

  const handleTeleportToFriend = useCallback(
    (friendId: string) => {
      const rec = onlineMultiplayer.getRemotePlayersMap().get(friendId);
      const engine = getAnyEngine();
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
    },
    [getAnyEngine],
  );

  const handleReturnToGarage = useCallback(async () => {
    const engine = getAnyEngine();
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
      await waitTwoFrames();
      setInGarageLobby(true);
    } finally {
      setSpawnLoadingVisible(false);
      setSpawnLoadingProgress(undefined);
    }
  }, [deviceRole, getAnyEngine]);

  const handleCycleGarageView = useCallback(() => {
    getAnyEngine()?.cycleGarageCornerView();
  }, [getAnyEngine]);

  const handleResetGarageCamera = useCallback(() => {
    getAnyEngine()?.resetGarageShowcase();
  }, [getAnyEngine]);

  const handleToggleVoices = useCallback(() => {
    getAnyEngine()?.toggleVoices();
  }, [getAnyEngine]);

  const handleTouchChange = useCallback(
    (next: Partial<TouchControlInput>) => {
      getAnyEngine()?.setTouchControl(next);
    },
    [getAnyEngine],
  );

  const handleToggleIgnition = useCallback(() => {
    getAnyEngine()?.toggleVehicleIgnition();
  }, [getAnyEngine]);

  const handleRepairVehicle = useCallback(() => {
    getAnyEngine()?.repairPlayerVehicle();
  }, [getAnyEngine]);

  const handleToggleFreeCam = useCallback(() => {
    getAnyEngine()?.toggleFreeCam();
  }, [getAnyEngine]);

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

  useEffect(() => {
    if (loadingDismissed || deviceRole === 'tv_host' || errorMessage) {
      (window as unknown as { __hideInstantSplash?: () => void }).__hideInstantSplash?.();
    }
  }, [loadingDismissed, deviceRole, errorMessage]);

  const handleLoadingTap = useCallback(() => {
    engineRef.current?.handleLoadingTap();
  }, []);

  const handlePrepareGarageAudio = useCallback(() => {
    if (deviceRole === 'phone_controller') return;
    if (!tvAudioMutedRef.current) {
      carAudioEngine.setMuted(false);
    }
    engineRef.current?.unlockAudioOnGesture();
    carAudioEngine.startGarageEngineOnGesture();
    if (carAudioEngine.isAudioContextRunning()) {
      carAudioEngine.updateGarageEngine({ rpm: 820, throttle: 0.08, speedKmh: 0, dt: 0.016 });
    }
  }, [deviceRole]);

  const handleCheckGarageAudioReady = useCallback(() => {
    if (deviceRole === 'phone_controller' || tvAudioMutedRef.current) return true;
    const ready = carAudioEngine.isGarageAudioReady();
    if (ready) {
      carAudioEngine.updateGarageEngine({ rpm: 820, throttle: 0.06, speedKmh: 0, dt: 0.032 });
    }
    return ready;
  }, [deviceRole]);

  const handleEnterWorld = useCallback(() => {
    handlePrepareGarageAudio();
    engineRef.current?.renderImmediateFrame();
    setLoadingDismissed(true);
  }, [handlePrepareGarageAudio]);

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
  const tvScreenModeRef = useRef<TvScreenMode>(tvScreenMode);
  tvScreenModeRef.current = tvScreenMode;
  const tvMenuTabRef = useRef<TvConsoleTab>(tvMenuTab);
  tvMenuTabRef.current = tvMenuTab;
  const tvFocusIndexRef = useRef<number>(tvFocusIndex);
  tvFocusIndexRef.current = tvFocusIndex;
  const tvMenuPromptRef = useRef<'friend_id' | undefined>(tvMenuPrompt);
  tvMenuPromptRef.current = tvMenuPrompt;
  const tvSelectedCountryRef = useRef<string>(tvSelectedCountry);
  tvSelectedCountryRef.current = tvSelectedCountry;
  const tvSelectedCityIdRef = useRef<string>(tvSelectedCityId);
  tvSelectedCityIdRef.current = tvSelectedCityId;
  const tvDriveModeRef = useRef<'solo' | 'online'>(tvDriveMode);
  tvDriveModeRef.current = tvDriveMode;
  const tvFriendsOnlyRef = useRef<boolean>(tvFriendsOnly);
  tvFriendsOnlyRef.current = tvFriendsOnly;
  const tvNoticeRef = useRef<string | undefined>(tvNotice);
  tvNoticeRef.current = tvNotice;
  const handleSelectCityRef = useRef(handleSelectCity);
  handleSelectCityRef.current = handleSelectCity;
  const handleLaunchOnlineRef = useRef(handleLaunchOnline);
  handleLaunchOnlineRef.current = handleLaunchOnline;
  const handleReturnToGarageRef = useRef(handleReturnToGarage);
  handleReturnToGarageRef.current = handleReturnToGarage;

  const returnTvToConsoleHome = useCallback(() => {
    vehicleHornAudio.setActive(false);
    getAnyEngine()?.setOnlineRoomActive(false);
    void onlineMultiplayer.leaveRoom(true);
    pendingTvBootActionRef.current = null;
    tvLaunchErrorRef.current = null;
    setErrorMessage(null);
    setSpawnLoadingVisible(false);
    setSpawnLoadingProgress(undefined);
    setTvMenuPrompt(undefined);
    setTvScreenMode('menu');
    setInGarageLobby(true);
    // Dispose WebGL cleanly so low-memory Smart TVs return to 0 MB GPU VRAM
    setTvEngineReadyToBoot(false);
  }, [getAnyEngine]);

  const selectTvConsoleCar = useCallback(
    (car: TvOwnedCarSummary) => {
      const applied = receiveExchangedVehicle(car.vehicle);
      setSyncedTvProfile((prev) => (prev ? { ...prev, selectedCarId: car.carId } : prev));
      if (pendingTvProfileRef.current) {
        pendingTvProfileRef.current = {
          ...pendingTvProfileRef.current,
          selectedCarId: car.carId,
        };
      }
      const activeEng = getAnyEngine();
      if (applied && activeEng) {
        void activeEng.setActiveGarageVehicle(applied).then(() => {
          void activeEng.previewShowroomCar(applied.modelUrl, applied.id).then(() => {
            activeEng.snapShowroomToShowcase();
          });
        });
      }
      flashTvNotice(`Selected ${car.name}`);
    },
    [flashTvNotice, getAnyEngine],
  );

  const enterTvView3d = useCallback(() => {
    setErrorMessage(null);
    setTvMenuPrompt(undefined);
    pendingTvBootActionRef.current = { kind: 'view3d' };
    setTvScreenMode('view3d');
    setInGarageLobby(true);
    setTvEngineReadyToBoot(true);
    setTvEngineBootAttempt((n) => n + 1);
  }, []);

  const launchTvDrive = useCallback(
    (override?: {
      mode?: 'solo' | 'online';
      friendsOnly?: boolean;
      cityId?: string;
      country?: string;
      cityLabel?: string;
      followFriendId?: string;
    }) => {
      const mode = override?.mode ?? tvDriveModeRef.current;
      const friendsOnly = override?.friendsOnly ?? tvFriendsOnlyRef.current;
      const cityId = override?.cityId ?? tvSelectedCityIdRef.current;
      const country = override?.country ?? tvSelectedCountryRef.current;
      const loc = SPAWN_LOCATIONS.find((l) => l.id === cityId) ?? SPAWN_LOCATIONS[0];
      const cityLabel = override?.cityLabel ?? loc.title;
      const followFriendId = override?.followFriendId;

      tvLaunchErrorRef.current = null;
      setErrorMessage(null);
      setTvMenuPrompt(undefined);
      setSpawnLoadingLabel(`Loading ${cityLabel}...`);
      setSpawnLoadingProgress(0.04);
      setSpawnLoadingVisible(true);
      const activeEng = getAnyEngine();
      activeEng?.unlockAudioOnGesture();
      if (!tvAudioMutedRef.current) {
        carAudioEngine.setMuted(false);
      }
      setTvScreenMode('driving');
      setInGarageLobby(false);

      if (activeEng) {
        if (mode === 'online' || followFriendId) {
          const myId = onlineMultiplayer.getSnapshot().myPlayerId;
          const roomId = friendsOnly
            ? makePrivateRoomId(myId)
            : makePublicRoomId(country, loc.id);
          void handleLaunchOnlineRef
            .current({
              room: {
                roomId,
                country,
                cityId: loc.id,
                cityLabel,
                friendsOnly,
                showCustomBody: true,
                hostFriendId: followFriendId,
              },
              dest: loc.destination,
              followFriendId,
            })
            .catch((err) => {
              const msg =
                err instanceof Error
                  ? err.message
                  : 'Internet connection is required to join an online room.';
              tvLaunchErrorRef.current = msg;
              setSpawnLoadingVisible(false);
              setSpawnLoadingProgress(undefined);
              flashTvNotice(msg);
            });
        } else {
          void handleSelectCityRef.current(loc.id).catch((err) => {
            const msg = err instanceof Error ? err.message : 'Unable to launch city on TV.';
            tvLaunchErrorRef.current = msg;
            setSpawnLoadingVisible(false);
            setSpawnLoadingProgress(undefined);
            flashTvNotice(msg);
          });
        }
        return;
      }

      // Lazy-boot 3D engine (or TV Lite fallback) and run launch immediately once ready
      pendingTvBootActionRef.current =
        mode === 'online' || followFriendId
          ? {
              kind: 'drive_online',
              country,
              cityId: loc.id,
              cityLabel,
              friendsOnly,
              followFriendId,
            }
          : { kind: 'drive_solo', cityId: loc.id };
      setTvEngineReadyToBoot(true);
      setTvEngineBootAttempt((n) => n + 1);
    },
    [flashTvNotice, getAnyEngine],
  );

  const handleTvMenuNav = useCallback(
    (cmd: TvMenuNavCommand) => {
      const tab = tvMenuTabRef.current;
      const tabIds = TV_CONSOLE_TABS.map((t) => t.id);
      const tabIdx = tabIds.indexOf(tab);

      if (cmd === 'l1' || cmd === 'r1') {
        const nextIdx = (tabIdx + (cmd === 'r1' ? 1 : -1) + tabIds.length) % tabIds.length;
        setTvMenuPrompt(undefined);
        setTvMenuTab(tabIds[nextIdx]);
        setTvFocusIndex(0);
        return;
      }
      if (cmd === 'back') {
        if (tvMenuPromptRef.current) {
          setTvMenuPrompt(undefined);
          return;
        }
        if (tab !== 'home') {
          setTvMenuTab('home');
          setTvFocusIndex(0);
        }
        return;
      }

      const ownedCars = pendingTvProfileRef.current?.ownedCars ?? [];
      const catalogCars = pendingTvProfileRef.current?.catalogCars ?? [];
      const displayCars = catalogCars.length > 0 ? catalogCars : ownedCars;
      const friends = onlineMultiplayer
        .getFriendStatuses()
        .sort((a, b) => (a.online !== b.online ? (a.online ? -1 : 1) : b.addedAt - a.addedAt));

      const itemCount =
        tab === 'home'
          ? 4
          : tab === 'cars'
            ? Math.max(1, displayCars.length)
            : tab === 'world'
              ? ONLINE_SERVERS.length + SPAWN_LOCATIONS.length
              : tab === 'friends'
                ? 3 + friends.length
                : 5;

      if (cmd === 'up' || cmd === 'down' || cmd === 'left' || cmd === 'right') {
        const step =
          tab === 'home'
            ? cmd === 'left'
              ? -1
              : cmd === 'right'
                ? 1
                : cmd === 'up'
                  ? -2
                  : 2
            : tab === 'cars'
              ? cmd === 'left'
                ? -1
                : cmd === 'right'
                  ? 1
                  : cmd === 'up'
                    ? -3
                    : 3
              : tab === 'world'
                ? cmd === 'left'
                  ? -1
                  : cmd === 'right'
                    ? 1
                    : cmd === 'up'
                      ? -6
                      : 6
                : cmd === 'up' || cmd === 'left'
                  ? -1
                  : 1;
        setTvFocusIndex((prev) => (prev + step + itemCount) % itemCount);
        return;
      }

      if (cmd === 'confirm') {
        const idx = tvFocusIndexRef.current % itemCount;
        if (tab === 'home') {
          if (idx === 0) launchTvDrive();
          else if (idx === 1) enterTvView3d();
          else if (idx === 2) {
            setTvMenuTab('cars');
            setTvFocusIndex(0);
          } else {
            setTvMenuTab('friends');
            setTvFocusIndex(0);
          }
          return;
        }
        if (tab === 'cars' && displayCars[idx]) {
          const picked = displayCars[idx];
          if ('owned' in picked && !picked.owned) {
            acquireGarageVehicle(picked.carId);
            const updatedProfile = pendingTvProfileRef.current;
            if (updatedProfile) {
              const nextOwned = updatedProfile.ownedCars.some((c) => c.carId === picked.carId)
                ? updatedProfile.ownedCars
                : [...updatedProfile.ownedCars, picked];
              const nextCatalog = updatedProfile.catalogCars?.map((c) =>
                c.carId === picked.carId ? { ...c, owned: true } : c,
              );
              const nextP: TvProfileSyncPayload = {
                ...updatedProfile,
                selectedCarId: picked.carId,
                ownedCars: nextOwned,
                catalogCars: nextCatalog,
              };
              pendingTvProfileRef.current = nextP;
              setSyncedTvProfile(nextP);
            }
            selectTvConsoleCar(picked);
            flashTvNoticeRef.current(`Bought ${picked.name} (₦0 Free)!`);
          } else {
            selectTvConsoleCar(picked);
          }
          return;
        }
        if (tab === 'world') {
          if (idx < ONLINE_SERVERS.length) {
            const srv = ONLINE_SERVERS[idx];
            setTvSelectedCountry(srv.code);
            onlineMultiplayer.setCountry(srv.code);
            flashTvNotice(`Server region: ${srv.label}`);
          } else {
            const loc = SPAWN_LOCATIONS[idx - ONLINE_SERVERS.length];
            if (loc) {
              setTvSelectedCityId(loc.id);
              flashTvNotice(`Destination: ${loc.title}`);
            }
          }
          return;
        }
        if (tab === 'friends') {
          if (idx === 0) {
            setTvMenuPrompt('friend_id');
          } else if (idx === 1) {
            launchTvDrive({ mode: 'online', friendsOnly: true });
          } else if (idx === 2) {
            launchTvDrive({ mode: 'online', friendsOnly: false });
          } else {
            const f = friends[idx - 3];
            if (f?.online && f.live) {
              launchTvDrive({
                mode: 'online',
                country: f.live.country,
                cityId: f.live.cityId,
                cityLabel: f.live.cityLabel,
                followFriendId: f.id,
              });
            } else if (f) {
              flashTvNotice(`${f.lastKnownName || f.id} is offline right now.`);
            }
          }
          return;
        }
        if (tab === 'drive') {
          if (idx === 0) {
            setTvDriveMode('solo');
            setTvFriendsOnly(false);
          } else if (idx === 1) {
            setTvDriveMode('online');
            setTvFriendsOnly(false);
          } else if (idx === 2) {
            setTvDriveMode('online');
            setTvFriendsOnly(true);
          } else if (idx === 3) {
            launchTvDrive();
          } else {
            enterTvView3d();
          }
        }
      }
    },
    [enterTvView3d, flashTvNotice, launchTvDrive, selectTvConsoleCar],
  );

  const handleTvMenuNavRef = useRef(handleTvMenuNav);
  handleTvMenuNavRef.current = handleTvMenuNav;
  const returnTvToConsoleHomeRef = useRef(returnTvToConsoleHome);
  returnTvToConsoleHomeRef.current = returnTvToConsoleHome;
  const enterTvView3dRef = useRef(enterTvView3d);
  enterTvView3dRef.current = enterTvView3d;
  const launchTvDriveRef = useRef(launchTvDrive);
  launchTvDriveRef.current = launchTvDrive;
  const flashTvNoticeRef = useRef(flashTvNotice);
  flashTvNoticeRef.current = flashTvNotice;

  // Allow LG TV Magic Remote arrow keys / Enter / Back on the zero-WebGL console menu
  useEffect(() => {
    if (deviceRole !== 'tv_host' || !tvRemoteState.peerConnected || tvScreenMode !== 'menu') {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleTvMenuNavRef.current('up');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleTvMenuNavRef.current('down');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleTvMenuNavRef.current('left');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleTvMenuNavRef.current('right');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleTvMenuNavRef.current('confirm');
      } else if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        handleTvMenuNavRef.current('back');
      } else if (e.key === 'q' || e.key === 'Q') {
        handleTvMenuNavRef.current('l1');
      } else if (e.key === 'e' || e.key === 'E') {
        handleTvMenuNavRef.current('r1');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deviceRole, tvRemoteState.peerConnected, tvScreenMode]);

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
      getAnyEngine()?.unlockAudioOnGesture();
      setTvAudioUnlocked(true);
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [deviceRole, tvAudioUnlocked, getAnyEngine]);

  // Start Smart TV Host listener room while deviceRole === 'tv_host'
  useEffect(() => {
    if (deviceRole !== 'tv_host') return;
    let cancelled = false;
    let lastAutoIgnitionAt = 0;

    void tvRemoteSession.startTvHost(tvPairingCode, {
      onPeerConnected: () => {
        if (cancelled) return;
        setLoadingDismissed(true);
        setErrorMessage(null);
        // Stay in zero-WebGL PS5 Console Menu until user chooses View 3D or Drive!
        setInGarageLobby(true);
        setTvScreenMode('menu');
        setTvMenuTab('home');
        setTvFocusIndex(0);
        setTvMenuPrompt(undefined);
        setTvEngineReadyToBoot(false);
      },
      onPeerDisconnected: () => {
        if (cancelled) return;
        vehicleHornAudio.setActive(false);
        getAnyEngine()?.setTouchControl({
          steer: 0,
          throttle: 0,
          brake: false,
          brakePressure: 0,
          handbrake: false,
          boost: false,
        });
        returnTvToConsoleHomeRef.current();
      },
      onInput: (pkt) => {
        if (cancelled) return;
        const eng = getAnyEngine();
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
        const eng = getAnyEngine();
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
        } else if (act.type === 'trigger_car_wash') {
          eng?.triggerCarWash();
        } else if (act.type === 'toggle_enter_exit_car') {
          eng?.enterOrExitVehicle();
        } else if (act.type === 'toggle_hood') {
          eng?.toggleHood();
        } else if (act.type === 'toggle_boot') {
          eng?.toggleBoot();
        } else if (act.type === 'on_foot_move') {
          eng?.setOnFootMove(act.x, act.y, act.run);
        } else if (act.type === 'on_foot_orbit') {
          eng?.orbitOnFootCamera(act.dx, act.dy);
        } else if (act.type === 'remove_friend') {
          onlineMultiplayer.removeFriendById(act.friendId);
          flashTvNoticeRef.current(`Removed ${act.friendId}`);
        } else if (act.type === 'buy_car') {
          const ok = acquireGarageVehicle(act.carId);
          if (ok) {
            const prof = pendingTvProfileRef.current;
            const foundCat = prof?.catalogCars?.find((c) => c.carId === act.carId);
            if (prof && foundCat) {
              const nextOwned = prof.ownedCars.some((c) => c.carId === foundCat.carId)
                ? prof.ownedCars
                : [...prof.ownedCars, foundCat];
              const nextCatalog = prof.catalogCars?.map((c) =>
                c.carId === foundCat.carId ? { ...c, owned: true } : c,
              );
              const nextP: TvProfileSyncPayload = {
                ...prof,
                selectedCarId: foundCat.carId,
                ownedCars: nextOwned,
                catalogCars: nextCatalog,
              };
              pendingTvProfileRef.current = nextP;
              setSyncedTvProfile(nextP);
              selectTvConsoleCar(foundCat);
              flashTvNoticeRef.current(`Bought ${foundCat.name} (₦0 Free)!`);
            }
          }
        } else if (act.type === 'menu_nav') {
          handleTvMenuNavRef.current(act.cmd);
        } else if (act.type === 'menu_set_tab') {
          setTvMenuPrompt(undefined);
          setTvMenuTab(act.tab);
          setTvFocusIndex(0);
        } else if (act.type === 'tv_request_text_submit' && act.field === 'friend_id') {
          setTvMenuPrompt(undefined);
          const query = act.value.trim();
          if (query) {
            void onlineMultiplayer.lookupAndAddFriendById(query).then((res) => {
              flashTvNoticeRef.current(res.message);
            });
          }
        } else if (act.type === 'tv_view_3d') {
          enterTvView3dRef.current();
        } else if (act.type === 'tv_start_drive') {
          launchTvDriveRef.current();
        } else if (act.type === 'tv_return_console_home') {
          returnTvToConsoleHomeRef.current();
        } else if (act.type === 'launch_city') {
          launchTvDriveRef.current({ mode: 'solo', cityId: act.cityId });
        } else if (act.type === 'launch_online_tv') {
          launchTvDriveRef.current({
            mode: 'online',
            country: act.country,
            cityId: act.cityId,
            cityLabel: act.cityLabel,
            friendsOnly: act.friendsOnly,
            followFriendId: act.followFriendId,
          });
        } else if (act.type === 'return_garage') {
          returnTvToConsoleHomeRef.current();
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
      const eng = getAnyEngine();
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
        dirtLevel: snapStats.dirtLevel ?? 0,
        nearCarWash: Boolean(snapStats.nearCarWash),
        isWashing: Boolean(snapStats.isWashing),
        carWashProgress: snapStats.carWashProgress ?? 0,
        isFlipped: Boolean(snapStats.isFlipped),
        driveCameraIdx: eng?.getDriveCameraIdx() ?? 0,
        inOnlineRoom: Boolean(onlineSnap.activeRoom),
        onlineRoomCount: onlineSnap.activeRoom ? Math.max(1, onlineSnap.roomMembers.length) : 0,
        onlineRoomLabel: onlineSnap.activeRoom
          ? `${onlineSnap.activeRoom.cityLabel} · ${getServerRegionByCode(onlineSnap.activeRoom.country).shortLabel}`
          : undefined,
        launchError: tvLaunchErrorRef.current ?? undefined,
        tvScreenMode: tvScreenModeRef.current,
        tvMenuTab: tvMenuTabRef.current,
        tvMenuPrompt: tvMenuPromptRef.current,
        tvNotice: tvNoticeRef.current,
        onFoot: Boolean(tel?.onFoot),
        nearDriverDoor: Boolean(tel?.nearDriverDoor),
        playerMode: tel?.playerMode,
        doorsOpen: Boolean(tel?.doorsOpen),
        hoodOpen: Boolean(tel?.hoodOpen),
        bootOpen: Boolean(tel?.bootOpen),
      });
    }, 85);
    return () => window.clearInterval(id);
  }, [deviceRole, tvRemoteState.peerConnected]);

  const handleConnectToTv = useCallback(async (code: string): Promise<boolean> => {
    setPhoneTelemetry(null);
    return tvRemoteSession.connectPhone(code, {
      onConnected: () => {
        setDeviceRole('phone_controller');
        setTvEngineReadyToBoot(false);
        carAudioEngine.setMuted(true);
        vehicleHornAudio.setActive(false);
        const driver = getDriverProfile();
        const auth = getAuthSessionState();
        const owned = getOwnedVehicles();
        const ownedIdSet = new Set(owned.map((c) => c.id));
        const catalog = getCatalogVehicles();
        const activeSpec = getSelectedVehicleSpec();
        const catalogCars: TvCatalogCarSummary[] = catalog.map((car) => {
          const v = buildVehicleExchangePayload(car);
          return {
            carId: v.carId,
            name: v.name,
            brand: v.brand,
            horsepower: v.horsepower,
            drivetrain: v.drivetrain,
            paintHex: v.paintHex,
            priceNaira: 0,
            priceCoins: 0,
            owned: ownedIdSet.has(car.id),
            vehicle: v,
          };
        });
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
          catalogCars,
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
        carAudioEngine.setMuted(false);
        setDeviceRole('standalone');
        setTvEngineReadyToBoot(true);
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
    carAudioEngine.setMuted(false);
    setDeviceRole('standalone');
    setTvEngineReadyToBoot(true);
    setPhoneTelemetry(null);
    setSyncedTvProfile(null);
  }, []);

  const handleEnterTvHostMode = useCallback(() => {
    setRememberedTvDevice(true);
    tvRemoteSession.disconnect(false);
    pendingTvProfileRef.current = null;
    pendingTvBootActionRef.current = null;
    setSyncedTvProfile(null);
    onlineMultiplayer.setTvPairedPlayerIdentity(null);
    setErrorMessage(null);
    setTvMenuPrompt(undefined);
    setTvNotice(undefined);
    setTvScreenMode('menu');
    setTvMenuTab('home');
    setTvFocusIndex(0);
    setInGarageLobby(true);
    setTvEngineReadyToBoot(false);
    setLoadingDismissed(true);
    setTvPairingCode(generateTvPairingCode());
    setDeviceRole('tv_host');
  }, []);

  const handleExitTvHostMode = useCallback(() => {
    setRememberedTvDevice(false);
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
    getAnyEngine()?.unlockAudioOnGesture();
    setTvAudioUnlocked(true);
    if (tvAudioMutedRef.current) {
      carAudioEngine.setMuted(false);
      setTvAudioMuted(false);
    }
  }, [getAnyEngine]);

  const handleToggleTvMute = useCallback(() => {
    getAnyEngine()?.unlockAudioOnGesture();
    setTvAudioUnlocked(true);
    const nextMuted = !tvAudioMutedRef.current;
    setTvAudioMuted(nextMuted);
    carAudioEngine.setMuted(nextMuted);
    if (nextMuted) {
      vehicleHornAudio.setActive(false);
    }
  }, [getAnyEngine]);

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
              screenMode={tvScreenMode === 'view3d' ? 'view3d' : 'menu'}
              activeTab={tvMenuTab}
              focusIndex={tvFocusIndex}
              selectedCountry={tvSelectedCountry}
              selectedCityId={tvSelectedCityId}
              driveMode={tvDriveMode}
              friendsOnly={tvFriendsOnly}
              onlineSnap={tvOnlineSnap}
              tvNotice={tvNotice}
              tvMenuPrompt={tvMenuPrompt}
              audioUnlocked={tvAudioUnlocked}
              audioMuted={tvAudioMuted}
              onUnlockAudio={handleUnlockTvAudio}
              onToggleMute={handleToggleTvMute}
              onDisconnectTv={handleExitTvHostMode}
              onSelectTab={(tab) => {
                setTvMenuPrompt(undefined);
                setTvMenuTab(tab);
                setTvFocusIndex(0);
              }}
              onSelectCar={selectTvConsoleCar}
              onBuyCar={(car) => {
                acquireGarageVehicle(car.carId);
                setSyncedTvProfile((prev) => {
                  if (!prev) return prev;
                  const nextOwned = prev.ownedCars.some((c) => c.carId === car.carId)
                    ? prev.ownedCars
                    : [...prev.ownedCars, car];
                  const nextCatalog = prev.catalogCars?.map((c) =>
                    c.carId === car.carId ? { ...c, owned: true } : c,
                  );
                  const nextP: TvProfileSyncPayload = {
                    ...prev,
                    selectedCarId: car.carId,
                    ownedCars: nextOwned,
                    catalogCars: nextCatalog,
                  };
                  pendingTvProfileRef.current = nextP;
                  return nextP;
                });
                selectTvConsoleCar(car);
                flashTvNotice(`Bought ${car.name} (₦0 Free)!`);
              }}
              onSelectCountry={(code) => {
                setTvSelectedCountry(code);
                onlineMultiplayer.setCountry(code);
                flashTvNotice(`Server region: ${getServerRegionByCode(code).label}`);
              }}
              onSelectCity={(id) => {
                setTvSelectedCityId(id);
                const loc = SPAWN_LOCATIONS.find((l) => l.id === id);
                if (loc) flashTvNotice(`Destination: ${loc.title}`);
              }}
              onSetDriveMode={setTvDriveMode}
              onSetFriendsOnly={setTvFriendsOnly}
              onPromptFriendId={() => setTvMenuPrompt('friend_id')}
              onRemoveFriend={(id) => {
                onlineMultiplayer.removeFriendById(id);
                flashTvNotice(`Removed ${id}`);
              }}
              onJoinFriend={(friendId, country, cityId, cityLabel) =>
                launchTvDrive({
                  mode: 'online',
                  country,
                  cityId,
                  cityLabel,
                  followFriendId: friendId,
                })
              }
              onLaunchDrive={(override) => launchTvDrive(override)}
              onEnterView3d={enterTvView3d}
              onReturnHome={returnTvToConsoleHome}
            />
          )
        ) : (
          <>
            <WorldMapHud
              engineRef={tvActiveEngineRef}
              stats={stats}
              tvMode={true}
              onSelectZone={handleSelectZone}
              onSelectCoordinates={handleSelectCoordinates}
              onSelectWorldCity={handleSelectWorldCity}
              onSelectCity={handleSelectCity}
            />
            <OnlineRoomHud onTeleportToFriend={handleTeleportToFriend} />
            <TvDriveHud
              engineRef={tvActiveEngineRef}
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
            onPrepareGarageAudio={handlePrepareGarageAudio}
            onCheckGarageAudioReady={handleCheckGarageAudioReady}
            onOpenTvMode={handleEnterTvHostMode}
          />
        )}

      <AuthLoadingOverlay
        visible={Boolean(authTransition) && !errorMessage}
        label={authTransition?.label ?? 'Loading...'}
        complete={Boolean(authTransition?.complete)}
        initialProgress={authTransition?.initialProgress ?? 14}
      />

      {/* Clean solid #121212 LOADING... screen shared across City spawn, District entry, and World City travel */}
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
              {deviceRole === 'tv_host' && (
                <>
                  <button
                    type="button"
                    data-testid="error-retry-tv-drive"
                    onClick={() => {
                      setErrorMessage(null);
                      setForceTvLiteMode(true);
                      launchTvDrive();
                    }}
                    className="rounded-lg bg-amber-600 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-white hover:bg-amber-500"
                  >
                    Start TV Lite Drive
                  </button>
                  <button
                    type="button"
                    data-testid="error-back-tv-garage"
                    onClick={returnTvToConsoleHome}
                    className="rounded-lg bg-emerald-600 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-white hover:bg-emerald-500"
                  >
                    Back to TV Garage
                  </button>
                </>
              )}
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
                    if (deviceRole === 'tv_host' || tvIntent.isTvDevice) {
                      setRememberedTvDevice(true);
                      url.searchParams.set('tv', '1');
                      url.searchParams.set('tvlow', '1');
                    } else {
                      url.searchParams.set('lowmem', '1');
                    }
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
  return <GameApp />;
}
