import { useCallback, useEffect, useRef, useState } from 'react';
import { EnvironmentDock } from './components/EnvironmentDock';
import { LoadingScreen } from './components/LoadingScreen';
import { PWAOverlay } from './components/PWAOverlay';
import { WorldMapHud } from './components/WorldMapHud';
import {
  OpenWorldEngine,
  type WorldStats,
} from './world/OpenWorldEngine';
import type { WorldZoneId } from './world/worldLayout';

const INITIAL_STATS: WorldStats = {
  loaded: false,
  loadProgress: 1,
  circuitLoaded: false,
  skyscrapersLoaded: false,
  districtsLoaded: 0,
  districtsTotal: 7,
  peopleCount: 0,
  customModelCount: 0,
  timeOfDay: 16.85,
  timeMode: 'golden',
  weather: 'clear',
  voicesEnabled: false,
  voicesDesired: true,
  caption: null,
  currentArea: 'Vespucci Coast',
  activeZone: 'vespucci',
};

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<OpenWorldEngine | null>(null);

  const [stats, setStats] = useState<WorldStats>(INITIAL_STATS);
  const [contextLost, setContextLost] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new OpenWorldEngine(container, {
      onStatsChange: setStats,
      onContextLost: setContextLost,
      onError: setErrorMessage,
    });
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

  const [loadingDismissed, setLoadingDismissed] = useState(false);
  const handleEnterWorld = useCallback(() => {
    engineRef.current?.unlockAudioOnGesture();
    engineRef.current?.setOverlayVisible(false);
    setTimeout(() => {
      setLoadingDismissed(true);
    }, 360);
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0b1220]">
      <div ref={mountRef} className="h-full w-full" />

      <WorldMapHud
        engineRef={engineRef}
        stats={stats}
        onSelectZone={handleSelectZone}
        onSelectCoordinates={handleSelectCoordinates}
      />

      <EnvironmentDock
        engineRef={engineRef}
        stats={stats}
        onSelectZone={handleSelectZone}
      />

      <PWAOverlay />

      {!loadingDismissed && !errorMessage && (
        <LoadingScreen stats={stats} onEnter={handleEnterWorld} />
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
