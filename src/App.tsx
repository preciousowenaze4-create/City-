import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GarageLobbyHud } from './components/GarageLobbyHud';
import { LoadingScreen } from './components/LoadingScreen';
import { PWAOverlay } from './components/PWAOverlay';
import { TouchDriveHud } from './components/TouchDriveHud';
import { WorldMapHud } from './components/WorldMapHud';
import {
  getGameSettings,
  subscribeGameSettings,
  type GameSettings,
} from './world/gameSettings';
import {
  OpenWorldEngine,
  type WorldStats,
} from './world/OpenWorldEngine';
import type { TouchControlInput } from './world/openWorldActors';
import type { OpenGeoWorldCityEntry } from './world/openGeoWorldTiles';
import type { SpawnDestination } from './world/spawnCatalog';
import { DEFAULT_DRIVE_CAPABILITIES } from './world/vehicleCapabilities';
import { CUSTOM_DISTRICTS, type WorldZoneId } from './world/worldLayout';

const INITIAL_STATS: WorldStats = {
  loaded: false,
  loadProgress: 1,
  connectionPaused: false,
  districtsLoaded: 0,
  districtsTotal: CUSTOM_DISTRICTS.length,
  peopleCount: 0,
  timeOfDay: 9.8,
  timeMode: 'auto',
  weather: 'clear',
  voicesEnabled: false,
  voicesDesired: false,
  caption: null,
  currentArea: 'CPM Tuning Garage',
  activeZone: 'cpm_garage',
  inVehicle: true,
  nearVehicle: true,
  vehicleLabel: 'BMW M2 CS (2026)',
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

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<OpenWorldEngine | null>(null);

  const [stats, setStats] = useState<WorldStats>(INITIAL_STATS);
  const [contextLost, setContextLost] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [inGarageLobby, setInGarageLobby] = useState(true);
  const [spawnLoadingVisible, setSpawnLoadingVisible] = useState(false);
  const [spawnReady, setSpawnReady] = useState(false);
  const [gameSettings, setGameSettings] = useState<GameSettings>(() => getGameSettings());

  useEffect(() => {
    return subscribeGameSettings(setGameSettings);
  }, []);

  const canvasFilterStyle = useMemo(() => {
    const cc = gameSettings.graphics.colorCorrection;
    if (!cc.enabled) return undefined;
    const parts = [
      `brightness(${cc.brightness}%)`,
      `contrast(${cc.contrast}%)`,
      `saturate(${cc.saturation}%)`,
    ];
    if (cc.preset === 'vivid') parts.push('saturate(128%) contrast(108%)');
    if (cc.preset === 'warm') parts.push('sepia(18%) saturate(112%)');
    if (cc.preset === 'cool') parts.push('hue-rotate(12deg) saturate(106%)');
    if (cc.preset === 'noir') parts.push('grayscale(92%) contrast(118%)');
    return parts.join(' ');
  }, [gameSettings.graphics.colorCorrection]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new OpenWorldEngine(container, {
      onStatsChange: setStats,
      onContextLost: setContextLost,
      onError: setErrorMessage,
    });
    if (typeof window !== 'undefined') {
      (window as unknown as { __engine?: unknown }).__engine = engine;
    }
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSelectZone = useCallback((zone: WorldZoneId) => {
    engineRef.current?.flyToZone(zone);
  }, []);

  const handleSelectCoordinates = useCallback((x: number, z: number) => {
    engineRef.current?.flyToCoordinates(x, z);
  }, []);

  const handleSelectWorldCity = useCallback((city: OpenGeoWorldCityEntry) => {
    return engineRef.current?.travelToOpenGeoWorldCity(city) ?? Promise.resolve(null);
  }, []);

  const handleStartExplore = useCallback(() => {
    engineRef.current?.unlockAudioOnGesture();
    engineRef.current?.setGarageLocked(false);
    setInGarageLobby(false);
  }, []);

  const handleLaunchSpawn = useCallback(async (dest: SpawnDestination) => {
    const engine = engineRef.current;
    setSpawnReady(false);
    setSpawnLoadingVisible(true);
    engine?.unlockAudioOnGesture();

    // Allow the normal first loading screen to fade in cleanly before moving camera/world
    await new Promise((resolve) => window.setTimeout(resolve, 360));

    engine?.clearShowroomCar();
    engine?.setGarageLocked(false);
    setInGarageLobby(false);

    if (engine) {
      if (dest.kind === 'zone') {
        engine.flyToZone(dest.zoneId);
      } else if (dest.kind === 'coords') {
        engine.flyToCoordinates(dest.x, dest.z);
      }
    }

    await new Promise((resolve) => window.setTimeout(resolve, 580));
    setSpawnReady(true);
  }, []);

  const handleSpawnFadeDone = useCallback(() => {
    window.setTimeout(() => {
      setSpawnLoadingVisible(false);
      setSpawnReady(false);
    }, 520);
  }, []);

  const handleReturnToGarage = useCallback(() => {
    engineRef.current?.unlockAudioOnGesture();
    engineRef.current?.setGarageLocked(true);
    setInGarageLobby(true);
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

  const [loadingDismissed, setLoadingDismissed] = useState(false);
  const handleLoadingTap = useCallback(() => {
    engineRef.current?.handleLoadingTap();
  }, []);

  const handleEnterWorld = useCallback(() => {
    engineRef.current?.unlockAudioOnGesture();
    engineRef.current?.setOverlayVisible(false);
    window.setTimeout(() => {
      setLoadingDismissed(true);
    }, 520);
  }, []);

  return (
    <div className="fixed inset-0 h-dvh w-screen overflow-hidden bg-[#0b1220]">
      <div
        ref={mountRef}
        className="h-full w-full"
        style={canvasFilterStyle ? { filter: canvasFilterStyle } : undefined}
      />

      {inGarageLobby ? (
        <GarageLobbyHud
          engineRef={engineRef}
          stats={stats}
          onStartExplore={handleStartExplore}
          onLaunchSpawn={handleLaunchSpawn}
          onCycleGarageView={handleCycleGarageView}
          onResetGarageCamera={handleResetGarageCamera}
          onToggleVoices={handleToggleVoices}
        />
      ) : (
        <>
          <WorldMapHud
            engineRef={engineRef}
            stats={stats}
            onSelectZone={handleSelectZone}
            onSelectCoordinates={handleSelectCoordinates}
            onSelectWorldCity={handleSelectWorldCity}
          />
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
          />
        </>
      )}

      <PWAOverlay />

      {!loadingDismissed && !errorMessage && (
        <LoadingScreen
          stats={stats}
          onEnter={handleEnterWorld}
          onUserTap={handleLoadingTap}
        />
      )}

      {/* Normal First Loading Screen fading smoothly when entering offline / single-player spawn */}
      {spawnLoadingVisible && !errorMessage && (
        <LoadingScreen
          stats={stats}
          mode="spawn"
          spawnReady={spawnReady}
          onEnter={handleSpawnFadeDone}
          onUserTap={handleLoadingTap}
        />
      )}

      {contextLost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0b1220]/95 p-6 text-center">
          <div className="max-w-sm rounded-2xl border border-white/15 bg-slate-900 p-6">
            <h2 className="font-display text-2xl font-bold text-white">
              3D Graphics Paused
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              WebGL context was paused by the device. Reload the page to resume exploring the world.
            </p>
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0b1220]/90 p-6 text-center text-sm text-red-300">
          {errorMessage}
        </div>
      )}
    </div>
  );
}
