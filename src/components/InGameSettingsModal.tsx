import React, { useState } from 'react';
import {
  applyGraphicsQualityPreset,
  playUiClickSound,
  updateGameSettings,
  type CarDrivetrainOption,
  type ColorFilterPreset,
  type FrameRateLimit,
  type GameSettings,
  type GraphicsQualityPreset,
  type IncomingCallsPolicy,
  type ShadowQualityLevel,
  type TimeLightingPreset,
} from '../world/gameSettings';

export type SettingsTabKey = 'interface' | 'graphics' | 'car' | 'other';

interface InGameSettingsModalProps {
  settings: GameSettings;
  onResume: () => void;
  onReturnToMenu: () => void;
  onOpenEditHud: () => void;
}

const QUALITY_STEPS: readonly GraphicsQualityPreset[] = [
  'fast',
  'low',
  'medium',
  'high',
  'ultra',
];

const FPS_STEPS: readonly FrameRateLimit[] = [30, 45, 60, 90, 120];
const SHADOW_STEPS: readonly ShadowQualityLevel[] = ['off', 'low', 'medium', 'high'];

const CheckboxItem: React.FC<{
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  compact?: boolean;
}> = ({ label, checked, onChange, compact = false }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    onClick={() => {
      playUiClickSound();
      onChange(!checked);
    }}
    className={`group flex items-center gap-2 text-left transition-opacity active:scale-[0.98] ${
      compact ? 'py-0.5' : 'py-1'
    }`}
  >
    <span
      className={`flex h-4 w-4 sm:h-[18px] sm:w-[18px] shrink-0 items-center justify-center rounded-[4px] border transition-all ${
        checked
          ? 'border-sky-300 bg-gradient-to-b from-[#38bdf8] to-[#0284c7] text-white shadow-[0_0_10px_rgba(56,189,248,0.65)]'
          : 'border-white/30 bg-white/5 text-transparent group-hover:border-white/55'
      }`}
    >
      {checked && (
        <svg viewBox="0 0 14 14" className="h-3 w-3" fill="none">
          <path
            d="M3 7.2L5.8 10L11 4.2"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
    <span className="font-sans text-[10px] sm:text-[11px] font-bold uppercase tracking-wide text-white/90 group-hover:text-white">
      {label}
    </span>
  </button>
);

const RadioItem: React.FC<{
  label: string;
  selected: boolean;
  onSelect: () => void;
}> = ({ label, selected, onSelect }) => (
  <button
    type="button"
    role="radio"
    aria-checked={selected}
    onClick={() => {
      playUiClickSound();
      onSelect();
    }}
    className="group flex items-center gap-2 py-0.5 text-left transition-opacity active:scale-[0.98]"
  >
    <span
      className={`flex h-4 w-4 sm:h-[18px] sm:w-[18px] shrink-0 items-center justify-center rounded-full border transition-all ${
        selected
          ? 'border-sky-300 bg-sky-500/20 shadow-[0_0_10px_rgba(56,189,248,0.7)]'
          : 'border-white/35 bg-white/5 group-hover:border-white/60'
      }`}
    >
      {selected && (
        <span className="h-2 w-2 rounded-full bg-gradient-to-b from-sky-300 to-blue-500 shadow-[0_0_6px_rgba(56,189,248,0.9)]" />
      )}
    </span>
    <span className="font-sans text-[10px] sm:text-[11px] font-bold uppercase tracking-wide text-white/90 group-hover:text-white">
      {label}
    </span>
  </button>
);

const CyanSliderRow: React.FC<{
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (val: number) => void;
  tickCount?: number;
  stackLabel?: boolean;
}> = ({
  label,
  valueLabel,
  min,
  max,
  step = 1,
  value,
  onChange,
  tickCount = 0,
  stackLabel = false,
}) => {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;

  if (stackLabel) {
    return (
      <div className="flex flex-col gap-1">
        <span className="font-sans text-[10px] sm:text-[11px] font-bold uppercase tracking-wide text-slate-200">
          {label}
        </span>
        <div className="flex items-center gap-2.5">
          <div className="relative flex h-5 flex-1 items-center">
            <div className="h-[5px] w-full overflow-hidden rounded-full bg-slate-800/95 ring-1 ring-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#0284c7] to-[#38bdf8]"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div
              className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#28c5ff] shadow-[0_0_8px_rgba(56,189,248,0.9)]"
              style={{ left: `${pct}%` }}
            />
            <input
              type="range"
              aria-label={label}
              min={min}
              max={max}
              step={step}
              value={value}
              onChange={(e) => onChange(Number(e.target.value))}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </div>
          <span className="w-10 text-right font-sans text-[11px] font-bold text-white/90 tabular-nums">
            {valueLabel}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[minmax(92px,auto)_1fr_44px] items-center gap-2 py-[2px]">
      <span className="truncate font-sans text-[9.5px] sm:text-[10.5px] font-bold uppercase tracking-wide text-slate-200">
        {label}
      </span>
      <div className="relative flex h-4 items-center">
        <div className="relative h-[4px] w-full overflow-hidden rounded-full bg-slate-800/95 ring-1 ring-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#0284c7] to-[#38bdf8]"
            style={{ width: `${pct}%` }}
          />
          {tickCount > 1 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-[1px]">
              {Array.from({ length: tickCount }).map((_, idx) => (
                <span key={idx} className="h-2 w-[1px] bg-white/30" />
              ))}
            </div>
          )}
        </div>
        <div
          className="pointer-events-none absolute top-1/2 h-3.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-[3px] border border-white/80 bg-white shadow-[0_0_8px_rgba(255,255,255,0.65)]"
          style={{ left: `${pct}%` }}
        />
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
      <span className="text-right font-sans text-[10px] sm:text-[11px] font-bold uppercase text-white/90 tabular-nums">
        {valueLabel}
      </span>
    </div>
  );
};

export const InGameSettingsModal: React.FC<InGameSettingsModalProps> = ({
  settings,
  onResume,
  onReturnToMenu,
  onOpenEditHud,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabKey>('interface');
  const [colorModalOpen, setColorModalOpen] = useState(false);

  const tabs: Array<{ id: SettingsTabKey; label: string }> = [
    { id: 'interface', label: 'INTERFACE' },
    { id: 'graphics', label: 'GRAPHICS' },
    { id: 'car', label: 'CAR' },
    { id: 'other', label: 'OTHER' },
  ];

  const qualityIndex = Math.max(0, QUALITY_STEPS.indexOf(settings.graphics.quality));
  const fpsIndex = Math.max(0, FPS_STEPS.indexOf(settings.graphics.frameRate));
  const shadowIndex = Math.max(0, SHADOW_STEPS.indexOf(settings.graphics.shadows));

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/55 p-2 sm:p-4 backdrop-blur-[2px]"
      onClick={onResume}
    >
      <div
        className="flex w-full max-w-[740px] flex-col items-center gap-2.5 sm:gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Main Rounded Settings Panel */}
        <div className="w-full overflow-hidden rounded-2xl border border-white/20 bg-gradient-to-b from-[#171c22]/96 to-[#10141a]/98 shadow-[0_18px_50px_rgba(0,0,0,0.8)]">
          {/* Top 4-Tab Bar */}
          <div className="grid grid-cols-4 border-b border-white/15 bg-[#1b2128]/90">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    playUiClickSound();
                    setColorModalOpen(false);
                    setActiveTab(tab.id);
                  }}
                  className={`py-2.5 sm:py-3 font-sans text-[11px] sm:text-xs font-extrabold uppercase tracking-wider transition-all ${
                    active
                      ? 'bg-gradient-to-b from-[#2bc8ff] to-[#0092d6] text-white shadow-[0_0_20px_rgba(14,165,233,0.45)]'
                      : 'text-white/85 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Tab Body */}
          <div className="max-h-[60dvh] overflow-y-auto px-4 py-3.5 sm:px-6 sm:py-5">
            {/* ==============================================================
                TAB 1: INTERFACE
               ============================================================== */}
            {activeTab === 'interface' && (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-8">
                {/* Left Column: CONTROL */}
                <div className="flex flex-col gap-2">
                  <div className="border-b border-white/15 pb-1">
                    <span className="font-sans text-[11px] font-extrabold uppercase tracking-wider text-[#22c0ff]">
                      CONTROL
                    </span>
                  </div>

                  <div className="mt-0.5 flex flex-col gap-1">
                    <CheckboxItem
                      label="ARROW"
                      checked={settings.interface.steerMode === 'arrow'}
                      onChange={() =>
                        updateGameSettings((s) => ({
                          ...s,
                          interface: { ...s.interface, steerMode: 'arrow' },
                        }))
                      }
                    />
                    <CheckboxItem
                      label="WHEEL"
                      checked={settings.interface.steerMode === 'wheel'}
                      onChange={() =>
                        updateGameSettings((s) => ({
                          ...s,
                          interface: { ...s.interface, steerMode: 'wheel' },
                        }))
                      }
                    />
                    <CheckboxItem
                      label="TILT"
                      checked={settings.interface.steerMode === 'tilt'}
                      onChange={() =>
                        updateGameSettings((s) => ({
                          ...s,
                          interface: { ...s.interface, steerMode: 'tilt' },
                        }))
                      }
                    />
                  </div>

                  <div className="mt-1">
                    <CyanSliderRow
                      label="STEERING SENSITIVITY"
                      valueLabel={`${settings.interface.steeringSensitivity}%`}
                      min={10}
                      max={150}
                      step={5}
                      value={settings.interface.steeringSensitivity}
                      stackLabel
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          interface: { ...s.interface, steeringSensitivity: val },
                        }))
                      }
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      playUiClickSound();
                      onOpenEditHud();
                    }}
                    className="mt-2 w-full rounded-xl border-2 border-[#0ea5e9] bg-[#0ea5e9]/10 py-2 font-sans text-xs font-extrabold uppercase tracking-wider text-white shadow-[0_0_14px_rgba(14,165,233,0.22)] transition-colors hover:bg-[#0ea5e9]/25 active:scale-[0.98]"
                  >
                    EDIT HUD
                  </button>
                </div>

                {/* Right Column: UI */}
                <div className="flex flex-col gap-2">
                  <div className="border-b border-white/15 pb-1">
                    <span className="font-sans text-[11px] font-extrabold uppercase tracking-wider text-[#22c0ff]">
                      UI
                    </span>
                  </div>

                  <div className="mt-0.5 flex flex-col gap-1">
                    <CheckboxItem
                      label="SHOW FPS"
                      checked={settings.interface.showFps}
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          interface: { ...s.interface, showFps: val },
                        }))
                      }
                    />
                    <CheckboxItem
                      label="DARK BUTTONS"
                      checked={settings.interface.darkButtons}
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          interface: { ...s.interface, darkButtons: val },
                        }))
                      }
                    />
                    <div className="flex items-center gap-6">
                      <CheckboxItem
                        label="KPH"
                        checked={settings.interface.speedUnit === 'kph'}
                        onChange={() =>
                          updateGameSettings((s) => ({
                            ...s,
                            interface: { ...s.interface, speedUnit: 'kph' },
                          }))
                        }
                      />
                      <CheckboxItem
                        label="MPH"
                        checked={settings.interface.speedUnit === 'mph'}
                        onChange={() =>
                          updateGameSettings((s) => ({
                            ...s,
                            interface: { ...s.interface, speedUnit: 'mph' },
                          }))
                        }
                      />
                    </div>
                    <CheckboxItem
                      label="ANALOG ACCELERATOR"
                      checked={settings.interface.analogAccelerator}
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          interface: { ...s.interface, analogAccelerator: val },
                        }))
                      }
                    />
                    <CheckboxItem
                      label="ANALOG CLUTCH"
                      checked={settings.interface.analogClutch}
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          interface: { ...s.interface, analogClutch: val },
                        }))
                      }
                    />
                    <CheckboxItem
                      label="ANALOG BRAKE"
                      checked={settings.interface.analogBrake}
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          interface: { ...s.interface, analogBrake: val },
                        }))
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ==============================================================
                TAB 2: GRAPHICS
               ============================================================== */}
            {activeTab === 'graphics' && !colorModalOpen && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1.15fr_1fr] sm:gap-6">
                {/* Left Column: Performance & Distance Sliders */}
                <div className="flex flex-col gap-1.5">
                  <CyanSliderRow
                    label="QUALITY:"
                    valueLabel={settings.graphics.quality.toUpperCase()}
                    min={0}
                    max={QUALITY_STEPS.length - 1}
                    step={1}
                    tickCount={QUALITY_STEPS.length}
                    value={qualityIndex}
                    onChange={(idx) => {
                      const preset = QUALITY_STEPS[idx] ?? 'medium';
                      updateGameSettings((s) => ({
                        ...s,
                        graphics: applyGraphicsQualityPreset(s.graphics, preset),
                      }));
                    }}
                  />
                  <CyanSliderRow
                    label="RESOLUTION:"
                    valueLabel={`${settings.graphics.resolution}%`}
                    min={20}
                    max={100}
                    step={5}
                    value={settings.graphics.resolution}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        graphics: { ...s.graphics, resolution: val },
                      }))
                    }
                  />
                  <CyanSliderRow
                    label="RENDER DISTANCE:"
                    valueLabel={String(settings.graphics.renderDistance)}
                    min={100}
                    max={2000}
                    step={50}
                    value={settings.graphics.renderDistance}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        graphics: { ...s.graphics, renderDistance: val },
                      }))
                    }
                  />
                  <CyanSliderRow
                    label="PROPS DISTANCE:"
                    valueLabel={String(settings.graphics.propsDistance)}
                    min={20}
                    max={400}
                    step={10}
                    value={settings.graphics.propsDistance}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        graphics: { ...s.graphics, propsDistance: val },
                      }))
                    }
                  />
                  <CyanSliderRow
                    label="CAR DETAILS DISTANCE:"
                    valueLabel={String(settings.graphics.carDetailsDistance)}
                    min={10}
                    max={200}
                    step={10}
                    value={settings.graphics.carDetailsDistance}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        graphics: { ...s.graphics, carDetailsDistance: val },
                      }))
                    }
                  />
                  <CyanSliderRow
                    label="FRAME RATE:"
                    valueLabel={String(settings.graphics.frameRate)}
                    min={0}
                    max={FPS_STEPS.length - 1}
                    step={1}
                    tickCount={FPS_STEPS.length}
                    value={fpsIndex}
                    onChange={(idx) => {
                      const cap = FPS_STEPS[idx] ?? 60;
                      updateGameSettings((s) => ({
                        ...s,
                        graphics: { ...s.graphics, frameRate: cap },
                      }));
                    }}
                  />
                  <CyanSliderRow
                    label="SHADOWS:"
                    valueLabel={settings.graphics.shadows.toUpperCase()}
                    min={0}
                    max={SHADOW_STEPS.length - 1}
                    step={1}
                    tickCount={SHADOW_STEPS.length}
                    value={shadowIndex}
                    onChange={(idx) => {
                      const lvl = SHADOW_STEPS[idx] ?? 'medium';
                      updateGameSettings((s) => ({
                        ...s,
                        graphics: { ...s.graphics, shadows: lvl },
                      }));
                    }}
                  />
                  <CyanSliderRow
                    label="SHADOW DISTANCE:"
                    valueLabel={String(settings.graphics.shadowDistance)}
                    min={20}
                    max={200}
                    step={10}
                    value={settings.graphics.shadowDistance}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        graphics: { ...s.graphics, shadowDistance: val },
                      }))
                    }
                  />
                  <CyanSliderRow
                    label="CAMERA EFFECTS:"
                    valueLabel={`${settings.graphics.cameraEffects}%`}
                    min={0}
                    max={100}
                    step={5}
                    value={settings.graphics.cameraEffects}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        graphics: { ...s.graphics, cameraEffects: val },
                      }))
                    }
                  />
                </div>

                {/* Right Column: Lighting Radios + Effect Checkboxes + Color Correction */}
                <div className="flex flex-col justify-between gap-2.5">
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      {(
                        [
                          { id: 'night', label: 'NIGHT' },
                          { id: 'evening', label: 'EVENING' },
                          { id: 'day', label: 'DAY' },
                        ] as Array<{ id: TimeLightingPreset; label: string }>
                      ).map((opt) => (
                        <RadioItem
                          key={opt.id}
                          label={opt.label}
                          selected={settings.graphics.timePreset === opt.id}
                          onSelect={() =>
                            updateGameSettings((s) => ({
                              ...s,
                              graphics: { ...s.graphics, timePreset: opt.id },
                            }))
                          }
                        />
                      ))}
                    </div>
                    <RadioItem
                      label="DAY/NIGHT CYCLE"
                      selected={settings.graphics.timePreset === 'cycle'}
                      onSelect={() =>
                        updateGameSettings((s) => ({
                          ...s,
                          graphics: { ...s.graphics, timePreset: 'cycle' },
                        }))
                      }
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                    <CheckboxItem
                      compact
                      label="ANTI ALIASING"
                      checked={settings.graphics.antiAliasing}
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          graphics: { ...s.graphics, antiAliasing: val },
                        }))
                      }
                    />
                    <CheckboxItem
                      compact
                      label="MOTION BLUR"
                      checked={settings.graphics.motionBlur}
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          graphics: { ...s.graphics, motionBlur: val },
                        }))
                      }
                    />
                    <CheckboxItem
                      compact
                      label="AMBIENT OCCLUSION"
                      checked={settings.graphics.ambientOcclusion}
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          graphics: { ...s.graphics, ambientOcclusion: val },
                        }))
                      }
                    />
                    <CheckboxItem
                      compact
                      label="VIGNETTE"
                      checked={settings.graphics.vignette}
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          graphics: { ...s.graphics, vignette: val },
                        }))
                      }
                    />
                    <CheckboxItem
                      compact
                      label="BLOOM"
                      checked={settings.graphics.bloom}
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          graphics: { ...s.graphics, bloom: val },
                        }))
                      }
                    />
                    <CheckboxItem
                      compact
                      label="HIDE SMOKE"
                      checked={settings.graphics.hideSmoke}
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          graphics: { ...s.graphics, hideSmoke: val },
                        }))
                      }
                    />
                    <CheckboxItem
                      compact
                      label="SHOW MIRRORS"
                      checked={settings.graphics.showMirrors}
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          graphics: { ...s.graphics, showMirrors: val },
                        }))
                      }
                    />
                    <CheckboxItem
                      compact
                      label="VFX"
                      checked={settings.graphics.vfx}
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          graphics: { ...s.graphics, vfx: val },
                        }))
                      }
                    />
                    <CheckboxItem
                      compact
                      label="HIDE SKIDMARKS"
                      checked={settings.graphics.hideSkidmarks}
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          graphics: { ...s.graphics, hideSkidmarks: val },
                        }))
                      }
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      playUiClickSound();
                      setColorModalOpen(true);
                    }}
                    className="mt-1 w-full rounded-xl bg-gradient-to-b from-[#2bc8ff] to-[#0094d8] py-2 font-sans text-xs font-extrabold uppercase tracking-wider text-white shadow-[0_0_16px_rgba(14,165,233,0.45)] transition-transform hover:brightness-110 active:scale-[0.98]"
                  >
                    COLOR CORRECTION
                  </button>
                </div>
              </div>
            )}

            {/* Color Correction Sub-Panel */}
            {activeTab === 'graphics' && colorModalOpen && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-white/15 pb-2">
                  <span className="font-sans text-xs font-extrabold uppercase tracking-wider text-[#22c0ff]">
                    COLOR CORRECTION
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      playUiClickSound();
                      setColorModalOpen(false);
                    }}
                    className="rounded-lg border border-white/25 bg-white/10 px-3 py-1 font-sans text-[10px] font-bold uppercase text-white hover:bg-white/20"
                  >
                    BACK
                  </button>
                </div>

                <CheckboxItem
                  label="ENABLE COLOR CORRECTION"
                  checked={settings.graphics.colorCorrection.enabled}
                  onChange={(val) =>
                    updateGameSettings((s) => ({
                      ...s,
                      graphics: {
                        ...s.graphics,
                        colorCorrection: { ...s.graphics.colorCorrection, enabled: val },
                      },
                    }))
                  }
                />

                <div className="flex flex-wrap gap-2">
                  {(['default', 'vivid', 'warm', 'cool', 'noir'] as ColorFilterPreset[]).map(
                    (preset) => {
                      const active = settings.graphics.colorCorrection.preset === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            playUiClickSound();
                            updateGameSettings((s) => ({
                              ...s,
                              graphics: {
                                ...s.graphics,
                                colorCorrection: {
                                  ...s.graphics.colorCorrection,
                                  enabled: preset !== 'default' ? true : s.graphics.colorCorrection.enabled,
                                  preset,
                                },
                              },
                            }));
                          }}
                          className={`rounded-lg border px-3 py-1.5 font-sans text-[10px] font-extrabold uppercase tracking-wider transition-all ${
                            active
                              ? 'border-sky-300 bg-sky-500/35 text-white shadow-[0_0_12px_rgba(56,189,248,0.5)]'
                              : 'border-white/20 bg-white/5 text-white/80 hover:bg-white/15'
                          }`}
                        >
                          {preset}
                        </button>
                      );
                    },
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <CyanSliderRow
                    label="BRIGHTNESS"
                    valueLabel={`${settings.graphics.colorCorrection.brightness}%`}
                    min={70}
                    max={130}
                    step={2}
                    value={settings.graphics.colorCorrection.brightness}
                    stackLabel
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        graphics: {
                          ...s.graphics,
                          colorCorrection: {
                            ...s.graphics.colorCorrection,
                            enabled: true,
                            brightness: val,
                          },
                        },
                      }))
                    }
                  />
                  <CyanSliderRow
                    label="CONTRAST"
                    valueLabel={`${settings.graphics.colorCorrection.contrast}%`}
                    min={70}
                    max={130}
                    step={2}
                    value={settings.graphics.colorCorrection.contrast}
                    stackLabel
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        graphics: {
                          ...s.graphics,
                          colorCorrection: {
                            ...s.graphics.colorCorrection,
                            enabled: true,
                            contrast: val,
                          },
                        },
                      }))
                    }
                  />
                  <CyanSliderRow
                    label="SATURATION"
                    valueLabel={`${settings.graphics.colorCorrection.saturation}%`}
                    min={0}
                    max={160}
                    step={5}
                    value={settings.graphics.colorCorrection.saturation}
                    stackLabel
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        graphics: {
                          ...s.graphics,
                          colorCorrection: {
                            ...s.graphics.colorCorrection,
                            enabled: true,
                            saturation: val,
                          },
                        },
                      }))
                    }
                  />
                </div>
              </div>
            )}

            {/* ==============================================================
                TAB 3: CAR
               ============================================================== */}
            {activeTab === 'car' && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-6">
                {/* Col 1: Assists & Transmission */}
                <div className="flex flex-col gap-1.5">
                  <CheckboxItem
                    label="ABS"
                    checked={settings.car.abs}
                    onChange={(val) =>
                      updateGameSettings((s) => ({ ...s, car: { ...s.car, abs: val } }))
                    }
                  />
                  <CheckboxItem
                    label="TCS"
                    checked={settings.car.tcs}
                    onChange={(val) =>
                      updateGameSettings((s) => ({ ...s, car: { ...s.car, tcs: val } }))
                    }
                  />
                  <CheckboxItem
                    label="ESP"
                    checked={settings.car.esp}
                    onChange={(val) =>
                      updateGameSettings((s) => ({ ...s, car: { ...s.car, esp: val } }))
                    }
                  />
                  <CheckboxItem
                    label="STABILIZATION"
                    checked={settings.car.stabilization}
                    onChange={(val) =>
                      updateGameSettings((s) => ({ ...s, car: { ...s.car, stabilization: val } }))
                    }
                  />
                  <CheckboxItem
                    label="AUTOMATIC"
                    checked={settings.car.automatic}
                    onChange={(val) =>
                      updateGameSettings((s) => ({ ...s, car: { ...s.car, automatic: val } }))
                    }
                  />
                  <CheckboxItem
                    label="SPEED-ADAPTIVE STEERING"
                    checked={settings.car.speedAdaptiveSteering}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        car: { ...s.car, speedAdaptiveSteering: val },
                      }))
                    }
                  />
                </div>

                {/* Col 2: Drivetrain Radios & Parktronic */}
                <div className="flex flex-col gap-2">
                  {(['AWD', 'RWD', 'FWD'] as CarDrivetrainOption[]).map((dtOpt) => (
                    <RadioItem
                      key={dtOpt}
                      label={dtOpt}
                      selected={settings.car.drivetrain === dtOpt}
                      onSelect={() =>
                        updateGameSettings((s) => ({
                          ...s,
                          car: { ...s.car, drivetrain: dtOpt },
                        }))
                      }
                    />
                  ))}
                  <div className="pt-1">
                    <CheckboxItem
                      label="PARKTRONIC"
                      checked={settings.car.parktronic}
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          car: { ...s.car, parktronic: val },
                        }))
                      }
                    />
                  </div>
                </div>

                {/* Col 3: Drift Mode */}
                <div className="flex flex-col gap-2">
                  <RadioItem
                    label="DRIFT MODE"
                    selected={settings.car.driftMode}
                    onSelect={() =>
                      updateGameSettings((s) => {
                        const nextDrift = !s.car.driftMode;
                        return {
                          ...s,
                          car: {
                            ...s.car,
                            driftMode: nextDrift,
                            drivetrain: nextDrift ? 'RWD' : s.car.drivetrain,
                          },
                        };
                      })
                    }
                  />
                </div>
              </div>
            )}

            {/* ==============================================================
                TAB 4: OTHER (NO SOCIAL MEDIA ICONS)
               ============================================================== */}
            {activeTab === 'other' && (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-3 sm:gap-5">
                {/* Col 1: WORLD DENSITY */}
                <div className="flex flex-col gap-2.5">
                  <div className="border-b border-white/15 pb-1">
                    <span className="font-sans text-[11px] font-extrabold uppercase tracking-wider text-[#22c0ff]">
                      WORLD DENSITY
                    </span>
                  </div>
                  <CyanSliderRow
                    label="PEDESTRIAN DENSITY:"
                    valueLabel={`${settings.other.pedestrianDensity}%`}
                    min={0}
                    max={100}
                    step={5}
                    value={settings.other.pedestrianDensity}
                    stackLabel
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        other: { ...s.other, pedestrianDensity: val },
                      }))
                    }
                  />
                  <CyanSliderRow
                    label="TRAFFIC CAR DENSITY:"
                    valueLabel={`${settings.other.trafficCarDensity}%`}
                    min={0}
                    max={100}
                    step={5}
                    value={settings.other.trafficCarDensity}
                    stackLabel
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        other: { ...s.other, trafficCarDensity: val },
                      }))
                    }
                  />
                </div>

                {/* Col 2: AUDIO */}
                <div className="flex flex-col gap-1.5">
                  <div className="border-b border-white/15 pb-1">
                    <span className="font-sans text-[11px] font-extrabold uppercase tracking-wider text-[#22c0ff]">
                      AUDIO
                    </span>
                  </div>
                  {(
                    [
                      { key: 'soundVolume', label: 'SOUND VOLUME:' },
                      { key: 'ambienceVolume', label: 'AMBIENCE VOLUME:' },
                      { key: 'carVolume', label: 'CAR VOLUME:' },
                      { key: 'uiVolume', label: 'UI VOLUME:' },
                      { key: 'sfxVolume', label: 'SFX VOLUME:' },
                      { key: 'tiresVolume', label: 'TIRES VOLUME:' },
                      { key: 'musicVolume', label: 'MUSIC VOLUME:' },
                    ] as const
                  ).map((item) => (
                    <CyanSliderRow
                      key={item.key}
                      label={item.label}
                      valueLabel={`${settings.other[item.key]}%`}
                      min={0}
                      max={100}
                      step={5}
                      value={settings.other[item.key]}
                      stackLabel
                      onChange={(val) =>
                        updateGameSettings((s) => ({
                          ...s,
                          other: { ...s.other, [item.key]: val },
                        }))
                      }
                    />
                  ))}
                </div>

                {/* Col 3: MULTI PLAYER */}
                <div className="flex flex-col gap-1">
                  <div className="border-b border-white/15 pb-1">
                    <span className="font-sans text-[11px] font-extrabold uppercase tracking-wider text-[#22c0ff]">
                      MULTI PLAYER
                    </span>
                  </div>

                  <CheckboxItem
                    compact
                    label="IGNORE FRIEND REQUEST"
                    checked={settings.other.ignoreFriendRequest}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        other: { ...s.other, ignoreFriendRequest: val },
                      }))
                    }
                  />
                  <CheckboxItem
                    compact
                    label="IGNORE RACING REQUEST"
                    checked={settings.other.ignoreRacingRequest}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        other: { ...s.other, ignoreRacingRequest: val },
                      }))
                    }
                  />
                  <CheckboxItem
                    compact
                    label="IGNORE CAR SALE/TRADE"
                    checked={settings.other.ignoreCarSaleTrade}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        other: { ...s.other, ignoreCarSaleTrade: val },
                      }))
                    }
                  />
                  <CheckboxItem
                    compact
                    label="HIDE CHAT"
                    checked={settings.other.hideChat}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        other: { ...s.other, hideChat: val },
                      }))
                    }
                  />
                  <CheckboxItem
                    compact
                    label="HIDE PLAYERS' NICKNAMES"
                    checked={settings.other.hidePlayersNicknames}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        other: { ...s.other, hidePlayersNicknames: val },
                      }))
                    }
                  />
                  <CheckboxItem
                    compact
                    label="VOICE CHAT"
                    checked={settings.other.voiceChat}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        other: { ...s.other, voiceChat: val },
                      }))
                    }
                  />
                  <CheckboxItem
                    compact
                    label="VOICE REDUCTION"
                    checked={settings.other.voiceReduction}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        other: { ...s.other, voiceReduction: val },
                      }))
                    }
                  />

                  <div className="my-1 flex flex-col gap-1">
                    <span className="font-sans text-[10px] font-bold uppercase tracking-wide text-slate-300">
                      INCOMING CALLS
                    </span>
                    <select
                      aria-label="Incoming calls policy"
                      value={settings.other.incomingCalls}
                      onChange={(e) => {
                        playUiClickSound();
                        const val = e.target.value as IncomingCallsPolicy;
                        updateGameSettings((s) => ({
                          ...s,
                          other: { ...s.other, incomingCalls: val },
                        }));
                      }}
                      className="w-full rounded-lg border border-white/25 bg-[#111822] px-2.5 py-1.5 font-sans text-[11px] font-bold uppercase text-white outline-none focus:border-sky-400"
                    >
                      <option value="everyone">FROM EVERYONE</option>
                      <option value="friends">FRIENDS ONLY</option>
                      <option value="nobody">NOBODY</option>
                    </select>
                  </div>

                  <CheckboxItem
                    compact
                    label="GAMEPAD"
                    checked={settings.other.gamepad}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        other: { ...s.other, gamepad: val },
                      }))
                    }
                  />
                  <CheckboxItem
                    compact
                    label="PAIR ANIMATIONS"
                    checked={settings.other.pairAnimations}
                    onChange={(val) =>
                      updateGameSettings((s) => ({
                        ...s,
                        other: { ...s.other, pairAnimations: val },
                      }))
                    }
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Action Buttons: MENU (white) & RESUME (cyan) */}
        <div className="flex w-full items-center justify-between gap-4 px-1">
          <button
            type="button"
            onClick={() => {
              playUiClickSound();
              onReturnToMenu();
            }}
            className="h-10 sm:h-11 w-40 sm:w-52 rounded-xl bg-gradient-to-b from-white to-slate-200 font-sans text-xs sm:text-sm font-extrabold uppercase tracking-wider text-slate-900 shadow-[0_6px_20px_rgba(0,0,0,0.45)] transition-transform hover:brightness-105 active:scale-95"
          >
            MENU
          </button>
          <button
            type="button"
            onClick={() => {
              playUiClickSound();
              onResume();
            }}
            className="h-10 sm:h-11 w-40 sm:w-52 rounded-xl bg-gradient-to-b from-[#2bc8ff] to-[#0094d8] font-sans text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white shadow-[0_6px_22px_rgba(14,165,233,0.5)] transition-transform hover:brightness-110 active:scale-95"
          >
            RESUME
          </button>
        </div>
      </div>
    </div>
  );
};
