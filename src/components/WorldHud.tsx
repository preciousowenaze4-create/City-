import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  CloudRain,
  Compass,
  Moon,
  Sun,
  Sunrise,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { WeatherMode } from '../world/buildAtmosphere';
import type { TimeMode, WorldStats } from '../world/OpenWorldEngine';
import { CAMERA_PRESETS, type WorldZoneId } from '../world/worldLayout';

interface WorldHudProps {
  stats: WorldStats;
  onSelectZone: (zone: WorldZoneId) => void;
  onSelectTimeMode: (mode: TimeMode) => void;
  onChangeTime: (hours: number) => void;
  onToggleWeather: (mode: WeatherMode) => void;
  onToggleVoices: () => void;
}

function formatClock(hours: number): string {
  const normalized = ((hours % 24) + 24) % 24;
  const totalMinutes = Math.floor(normalized * 60);
  const h24 = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export const WorldHud: React.FC<WorldHudProps> = ({
  stats,
  onSelectZone,
  onSelectTimeMode,
  onChangeTime,
  onToggleWeather,
  onToggleVoices,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'h' || e.key === 'H') {
        setCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const timeModes: { id: TimeMode; label: string; icon: React.ReactNode }[] = [
    { id: 'auto', label: 'Auto', icon: <Clock className="h-3.5 w-3.5" /> },
    { id: 'day', label: 'Day', icon: <Sun className="h-3.5 w-3.5" /> },
    { id: 'sunset', label: 'Sunset', icon: <Sunrise className="h-3.5 w-3.5" /> },
    { id: 'night', label: 'Night', icon: <Moon className="h-3.5 w-3.5" /> },
  ];

  const nextWeather: WeatherMode = stats.weather === 'rainy' ? 'clear' : 'rainy';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none">
      {/* Top-Left Compact World Readout */}
      <div className="pointer-events-none fixed top-0 left-0 p-3 pt-safe sm:p-4">
        <div className="rounded-lg border border-white/10 bg-slate-950/88 px-3 py-1.5 shadow-lg">
          <div className="flex items-center gap-2 text-xs text-slate-200 whitespace-nowrap">
            <span className="font-display text-sm font-bold tracking-wider text-white uppercase">
              City Online
            </span>
            <span className="text-slate-500">·</span>
            <span className="font-medium text-sky-300">{stats.currentArea}</span>
            <span className="text-slate-500">·</span>
            <span className="font-medium tabular-nums text-amber-300">
              {formatClock(stats.timeOfDay)}
            </span>
            {stats.loaded && (
              <>
                <span className="hidden sm:inline text-slate-500">·</span>
                <span className="hidden sm:inline tabular-nums text-slate-300">
                  {stats.peopleCount.toLocaleString()} Citizens
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Unified Collapsible Bottom Control Dock */}
      <div className="pointer-events-auto fixed bottom-0 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-3xl pb-safe">
        {/* Live Nearby Human Dialogue Subtitle */}
        {stats.caption && (
          <div className="mb-2 flex justify-center">
            <div className="max-w-xl rounded-lg border border-white/10 bg-slate-950/92 px-3.5 py-1.5 text-center shadow-lg">
              <span className="text-[11px] font-semibold text-amber-300">
                {stats.caption.speaker}:{' '}
              </span>
              <span className="text-xs text-slate-100">
                &ldquo;{stats.caption.text}&rdquo;
              </span>
            </div>
          </div>
        )}

        {collapsed ? (
          <div className="mb-2 flex justify-center">
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              className="flex items-center gap-2 rounded-xl border border-white/15 bg-slate-950/92 px-4 py-2 text-xs font-semibold text-white shadow-xl transition-colors hover:bg-slate-900 active:scale-95 whitespace-nowrap shrink-0"
            >
              <Compass className="h-3.5 w-3.5 text-red-400" />
              <span>Map &amp; World Controls</span>
              <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
            </button>
          </div>
        ) : (
          <div className="mb-2 rounded-2xl border border-white/15 bg-slate-950/92 p-2.5 shadow-2xl sm:p-3">
            {/* Header Row */}
            <div className="mb-2 flex items-center justify-between gap-2 px-1">
              <span className="text-[11px] font-medium text-slate-400 truncate">
                {stats.circuitLoaded && stats.skyscrapersLoaded
                  ? 'Swipe to orbit · Pinch zoom · Two-finger pan · 4 Cities, Seattle Circuit, Towers, Garages, Stations, Stadium, Island & Village'
                  : !stats.circuitLoaded && !stats.skyscrapersLoaded
                    ? 'Swipe to orbit · Streaming Seattle Circuit & London Skyscrapers...'
                    : !stats.circuitLoaded
                      ? 'Swipe to orbit · Streaming Seattle Circuit GLB...'
                      : 'Swipe to orbit · Streaming London Skyscrapers GLB...'}
              </span>
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Hide controls"
                className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0"
              >
                <span>Hide</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* 10 Region Quick-Fly Buttons */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 no-scrollbar">
              {CAMERA_PRESETS.map((preset) => {
                const active = stats.activeZone === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectZone(preset.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'bg-slate-900 text-slate-300 border border-white/10 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Day/Night + Weather + Real Voices + 24h Slider */}
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
              <div className="flex flex-wrap items-center gap-1">
                {timeModes.map((mode) => {
                  const active = stats.timeMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onSelectTimeMode(mode.id)}
                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'bg-slate-900 text-slate-300 border border-white/10 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {mode.icon}
                      <span>{mode.label}</span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => onToggleWeather(nextWeather)}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    stats.weather === 'rainy'
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'bg-slate-900 text-slate-300 border border-white/10 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <CloudRain className="h-3.5 w-3.5" />
                  <span>{stats.weather === 'rainy' ? 'Rainy' : 'Clear'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleVoices}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    stats.voicesDesired
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'bg-slate-900 text-slate-300 border border-white/10 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {stats.voicesDesired ? (
                    <Volume2 className="h-3.5 w-3.5" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                  <span>Voices</span>
                </button>
              </div>

              <div className="flex flex-1 min-w-[120px] items-center gap-2 pl-1">
                <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
                  24h Sky
                </span>
                <input
                  type="range"
                  min={0}
                  max={23.95}
                  step={0.05}
                  value={stats.timeOfDay}
                  onChange={(e) => onChangeTime(parseFloat(e.target.value))}
                  aria-label="Time of day"
                  className="h-1.5 w-full cursor-pointer accent-amber-400"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
