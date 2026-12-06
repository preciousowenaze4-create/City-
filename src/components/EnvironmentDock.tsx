import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  CloudRain,
  FolderGit2,
  MapPin,
  Plus,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { OpenWorldEngine, TimeMode, WorldStats } from '../world/OpenWorldEngine';
import { CAMERA_PRESETS, type WorldZoneId } from '../world/worldLayout';

interface EnvironmentDockProps {
  engineRef: React.RefObject<OpenWorldEngine | null>;
  stats: WorldStats;
  onSelectZone: (zone: WorldZoneId) => void;
}

const TIME_MODES: Array<{ id: TimeMode; label: string }> = [
  { id: 'golden', label: 'Golden' },
  { id: 'day', label: 'Day' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'night', label: 'Night' },
  { id: 'auto', label: 'Auto' },
];

const HEIGHT_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 6, label: '6m Small' },
  { value: 11, label: '11m House' },
  { value: 18, label: '18m Villa' },
  { value: 30, label: '30m Tower' },
];

export const EnvironmentDock: React.FC<EnvironmentDockProps> = ({
  engineRef,
  stats,
  onSelectZone,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [glbOpen, setGlbOpen] = useState(false);
  const [glbUrl, setGlbUrl] = useState('');
  const [targetHeight, setTargetHeight] = useState(11);
  const [loadingGlb, setLoadingGlb] = useState(false);
  const [glbStatus, setGlbStatus] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleImportGlb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!engineRef.current || loadingGlb) return;
    setLoadingGlb(true);
    setGlbStatus(null);
    try {
      const res = await engineRef.current.importGithubGlbAtView(
        glbUrl,
        targetHeight,
      );
      setGlbStatus({
        type: 'ok',
        text: `Placed "${res.name}" at (${res.x}, ${res.z})`,
      });
      setGlbUrl('');
    } catch (err) {
      setGlbStatus({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'Unable to load GitHub GLB file.',
      });
    } finally {
      setLoadingGlb(false);
    }
  };

  if (collapsed) {
    return (
      <div className="pointer-events-auto fixed bottom-3 left-1/2 z-20 -translate-x-1/2 pb-safe">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/90 px-3 py-1.5 text-xs font-semibold text-slate-100 shadow-lg transition-colors hover:bg-slate-900"
        >
          <ChevronUp className="h-3.5 w-3.5 text-amber-400" />
          <span>{stats.currentArea}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-20 flex flex-col items-center gap-2 px-3 pb-safe">
      {glbOpen && (
        <form
          onSubmit={handleImportGlb}
          className="pointer-events-auto w-full max-w-lg rounded-xl border border-white/15 bg-slate-950/95 p-3.5 text-slate-100 shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FolderGit2 className="h-4 w-4 text-amber-400" />
              <h3 className="text-xs font-bold tracking-wide uppercase text-white">
                Add House / Model from GitHub (.glb)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setGlbOpen(false)}
              aria-label="Close GitHub GLB panel"
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-1 text-[11px] text-slate-400">
            Paste any public GitHub <code className="text-amber-300">.glb</code> or{' '}
            <code className="text-amber-300">raw.githubusercontent.com</code> link.
            It spawns on the ground right at your camera view.
          </p>

          <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={glbUrl}
              onChange={(e) => setGlbUrl(e.target.value)}
              placeholder="https://github.com/user/repo/blob/main/house.glb"
              className="min-w-0 flex-1 rounded-lg border border-white/15 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
            <select
              value={targetHeight}
              onChange={(e) => setTargetHeight(Number(e.target.value))}
              aria-label="Model height scale"
              className="rounded-lg border border-white/15 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
            >
              {HEIGHT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={loadingGlb || !glbUrl.trim()}
                className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{loadingGlb ? 'Loading GLB...' : 'Spawn at View'}</span>
              </button>

              {stats.customModelCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    engineRef.current?.clearCustomModels();
                    setGlbStatus(null);
                  }}
                  className="flex items-center gap-1 rounded-lg border border-white/15 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                  <span>Clear ({stats.customModelCount})</span>
                </button>
              )}
            </div>

            {glbStatus && (
              <span
                className={`text-[11px] font-medium ${
                  glbStatus.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {glbStatus.text}
              </span>
            )}
          </div>
        </form>
      )}

      <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/90 px-2.5 py-1.5 shadow-xl">
        {/* Zone Selector */}
        <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 px-2 py-1">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          <select
            value={stats.activeZone}
            onChange={(e) => onSelectZone(e.target.value as WorldZoneId)}
            aria-label="Jump to San Andreas zone"
            className="bg-transparent text-xs font-semibold text-white focus:outline-none"
          >
            {CAMERA_PRESETS.map((preset) => (
              <option
                key={preset.id}
                value={preset.id}
                className="bg-slate-900 text-white"
              >
                {preset.label}
              </option>
            ))}
          </select>
        </div>

        {/* Lighting Preset Switcher */}
        <div className="flex items-center rounded-lg border border-white/10 bg-slate-900 p-0.5">
          {TIME_MODES.map((m) => {
            const active = stats.timeMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => engineRef.current?.setTimeMode(m.id)}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Weather Toggle */}
        <button
          type="button"
          onClick={() =>
            engineRef.current?.setWeather(
              stats.weather === 'clear' ? 'rainy' : 'clear',
            )
          }
          title="Toggle weather"
          className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
            stats.weather === 'rainy'
              ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
              : 'border-white/10 bg-slate-900 text-slate-200 hover:bg-slate-800'
          }`}
        >
          {stats.weather === 'rainy' ? (
            <CloudRain className="h-3.5 w-3.5 text-sky-300" />
          ) : (
            <Sun className="h-3.5 w-3.5 text-amber-400" />
          )}
          <span className="hidden sm:inline">
            {stats.weather === 'rainy' ? 'Rain' : 'Clear'}
          </span>
        </button>

        {/* Free GitHub GLB Importer Toggle */}
        <button
          type="button"
          onClick={() => setGlbOpen((prev) => !prev)}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
            glbOpen
              ? 'border-amber-400 bg-amber-500 text-slate-950'
              : 'border-white/10 bg-slate-900 text-amber-300 hover:bg-slate-800'
          }`}
        >
          <FolderGit2 className="h-3.5 w-3.5" />
          <span>GitHub GLB</span>
        </button>

        {/* Ambient Voices Toggle */}
        <button
          type="button"
          onClick={() => engineRef.current?.toggleVoices()}
          aria-label={stats.voicesDesired ? 'Mute city voices' : 'Unmute city voices'}
          className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-slate-900 text-slate-200 hover:bg-slate-800"
        >
          {stats.voicesDesired ? (
            <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <VolumeX className="h-3.5 w-3.5 text-slate-400" />
          )}
        </button>

        {/* Collapse Dock */}
        <button
          type="button"
          onClick={() => {
            setGlbOpen(false);
            setCollapsed(true);
          }}
          aria-label="Hide controls dock"
          className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
