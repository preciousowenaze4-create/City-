import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { carAudioEngine } from '../world/carAudioEngine';
import { setDriverProfile, type DriverProfileState } from '../world/driverAvatars';
import {
  APP_LANGUAGE_OPTIONS,
  applyGraphicsQualityPreset,
  flushGameSettings,
  getGameSettings,
  playUiClickSound,
  resetGameSettingsToDefaults,
  subscribeGameSettings,
  updateGameSettings,
  type AppLanguage,
  type GameSettings,
  type SteerMode,
} from '../world/gameSettings';
import type { OpenWorldEngine } from '../world/OpenWorldEngine';

interface GarageSettingsOverlayProps {
  engineRef: React.RefObject<OpenWorldEngine | null>;
  driverProfile: DriverProfileState;
  onClose: () => void;
  onSaveProgress: () => void;
}

const APP_VERSION = '1.0.0';

function SettingToggle({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => {
        playUiClickSound();
        onToggle();
      }}
      className="group flex w-full items-center gap-2 py-[3px] short:py-[1.5px] text-left transition-opacity active:opacity-80"
    >
      <span
        className={`flex h-[17px] w-[17px] short:h-[15px] short:w-[15px] shrink-0 items-center justify-center rounded-[3px] border transition-colors ${
          checked
            ? 'border-[#f5d90a] bg-[#f5d90a] text-[#0c0e12]'
            : 'border-white/35 bg-white/[0.04] text-transparent group-hover:border-white/65'
        }`}
      >
        <Check className="h-3 w-3 short:h-2.5 short:w-2.5" strokeWidth={3.2} />
      </span>
      <span className="truncate font-display text-[11.5px] short:text-[10.5px] sm:text-xs font-bold uppercase tracking-[0.06em] text-white/90 group-hover:text-white">
        {label}
      </span>
    </button>
  );
}

function VolumeRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <label className="block py-[2px] short:py-[1px]">
      <div className="mb-[2px] flex items-center justify-between gap-2">
        <span className="font-display text-[10px] short:text-[9.5px] sm:text-[10.5px] font-bold uppercase tracking-[0.07em] text-white/85">
          {label}
        </span>
        <span className="font-display text-[9.5px] short:text-[9px] font-semibold tabular-nums text-[#f5d90a]">
          {value}%
        </span>
      </div>
      <div className="relative flex h-3.5 items-center">
        <div className="h-[2px] w-full bg-white/25">
          <div className="h-full bg-[#f5d90a]" style={{ width: `${value}%` }} />
        </div>
        <div
          className="pointer-events-none absolute top-1/2 h-3 w-3.5 short:h-2.5 short:w-3 -translate-x-1/2 -translate-y-1/2 border border-black/40 bg-white shadow-sm"
          style={{ left: `${value}%` }}
        />
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          aria-label={label}
        />
      </div>
    </label>
  );
}

export const GarageSettingsOverlay: React.FC<GarageSettingsOverlayProps> = ({
  engineRef,
  driverProfile,
  onClose,
  onSaveProgress,
}) => {
  const [settings, setSettings] = useState<GameSettings>(() => getGameSettings());
  const [nameDraft, setNameDraft] = useState(driverProfile.displayName);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const langMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return subscribeGameSettings(setSettings);
  }, []);

  useEffect(() => {
    setNameDraft(driverProfile.displayName);
  }, [driverProfile.displayName]);

  useEffect(() => {
    if (!langMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [langMenuOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (termsOpen) {
          setTermsOpen(false);
        } else if (langMenuOpen) {
          setLangMenuOpen(false);
        } else {
          flushGameSettings();
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [termsOpen, langMenuOpen, onClose]);

  const currentLang =
    APP_LANGUAGE_OPTIONS.find((item) => item.code === settings.interface.language) ??
    APP_LANGUAGE_OPTIONS[0];

  const isFastQuality = settings.graphics.quality === 'fast' || settings.graphics.quality === 'low';

  const commitDriverName = (raw: string) => {
    const cleaned = raw.trim().slice(0, 28) || 'Driver';
    setNameDraft(cleaned);
    if (cleaned !== driverProfile.displayName) {
      setDriverProfile({ displayName: cleaned });
    }
  };

  const setSteerMode = (mode: SteerMode) => {
    updateGameSettings((prev) => ({
      ...prev,
      interface: { ...prev.interface, steerMode: mode },
    }));
  };

  const setLanguage = (code: AppLanguage) => {
    playUiClickSound();
    updateGameSettings((prev) => ({
      ...prev,
      interface: { ...prev.interface, language: code },
    }));
    setLangMenuOpen(false);
  };

  const setVolume = (
    key: 'soundVolume' | 'ambienceVolume' | 'carVolume' | 'uiVolume' | 'sfxVolume' | 'tiresVolume',
    val: number,
  ) => {
    engineRef.current?.unlockAudioOnGesture();
    if (carAudioEngine.isMuted() && key === 'soundVolume' && val > 0) {
      carAudioEngine.setMuted(false);
    }
    const next = updateGameSettings((prev) => ({
      ...prev,
      other: { ...prev.other, [key]: val },
    }));
    carAudioEngine.setVolumeLevels({
      master: next.other.soundVolume / 100,
      ambience: next.other.ambienceVolume / 100,
      car: next.other.carVolume / 100,
      sfx: next.other.sfxVolume / 100,
      tires: next.other.tiresVolume / 100,
      music: next.other.musicVolume / 100,
    });
  };

  const toggleEffect = (
    key: 'antiAliasing' | 'motionBlur' | 'ambientOcclusion' | 'vignette' | 'bloom',
  ) => {
    updateGameSettings((prev) => ({
      ...prev,
      graphics: { ...prev.graphics, [key]: !prev.graphics[key] },
    }));
  };

  const handleResetDefaults = () => {
    playUiClickSound();
    const defaults = resetGameSettingsToDefaults();
    carAudioEngine.setMuted(false);
    carAudioEngine.setVolumeLevels({
      master: defaults.other.soundVolume / 100,
      ambience: defaults.other.ambienceVolume / 100,
      car: defaults.other.carVolume / 100,
      sfx: defaults.other.sfxVolume / 100,
      tires: defaults.other.tiresVolume / 100,
      music: defaults.other.musicVolume / 100,
    });
    setNotice('Default preferences restored.');
    window.setTimeout(() => setNotice(null), 2400);
  };

  const handleDone = () => {
    playUiClickSound();
    commitDriverName(nameDraft);
    flushGameSettings();
    onClose();
  };

  const handleSaveProgressClick = () => {
    playUiClickSound();
    commitDriverName(nameDraft);
    flushGameSettings();
    onSaveProgress();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Garage Preferences"
      className="pointer-events-auto fixed inset-0 z-40 flex flex-col bg-[#06090e]/74 text-white select-none"
      onClick={handleDone}
    >
      {/* Main scrollable container (my-auto avoids clipping on short landscape phones) */}
      <div
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 pt-2.5 pb-1.5 short:px-4 short:pt-2 short:pb-1 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="my-auto mx-auto flex w-full max-w-[780px] flex-col gap-2 short:gap-1.5">
          {/* Two-column preferences grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 short:gap-1.5">
            {/* LEFT COLUMN: Steering, Language, Audio Mix */}
            <div className="flex flex-col gap-2 short:gap-1.5">
              {/* Steering Controls */}
              <section className="border border-white/15 bg-[#0b0f17]/84 px-3.5 py-2.5 short:px-3 short:py-1.5">
                <div className="grid grid-cols-[96px_1fr] short:grid-cols-[86px_1fr] items-start gap-2">
                  <h3 className="pt-0.5 font-display text-[11px] short:text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#f5d90a]">
                    Steering
                  </h3>
                  <div className="flex flex-col">
                    <SettingToggle
                      label="Buttons"
                      checked={settings.interface.steerMode === 'arrow'}
                      onToggle={() => setSteerMode('arrow')}
                    />
                    <SettingToggle
                      label="Steering Wheel"
                      checked={settings.interface.steerMode === 'wheel'}
                      onToggle={() => setSteerMode('wheel')}
                    />
                    <SettingToggle
                      label="Motion Tilt"
                      checked={settings.interface.steerMode === 'tilt'}
                      onToggle={() => setSteerMode('tilt')}
                    />
                  </div>
                </div>
              </section>

              {/* Language */}
              <section className="border border-white/15 bg-[#0b0f17]/84 px-3.5 py-2 short:px-3 short:py-1.5">
                <div className="grid grid-cols-[96px_1fr] short:grid-cols-[86px_1fr] items-center gap-2">
                  <h3 className="font-display text-[11px] short:text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#f5d90a]">
                    Language
                  </h3>
                  <div ref={langMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        playUiClickSound();
                        setLangMenuOpen((v) => !v);
                      }}
                      className="flex h-7 short:h-6 w-full items-center justify-between gap-2 border border-white/30 bg-white px-2.5 text-[#0c0e12] transition-colors hover:bg-slate-100"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span className="border border-[#0c0e12]/25 bg-[#0c0e12] px-1 py-[1px] font-display text-[8.5px] font-bold leading-none text-[#f5d90a]">
                          {currentLang.tag}
                        </span>
                        <span className="font-display text-[11px] short:text-[10px] font-extrabold uppercase tracking-wider">
                          {currentLang.label}
                        </span>
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#0c0e12]/70" />
                    </button>

                    {langMenuOpen && (
                      <div className="absolute inset-x-0 top-full z-50 mt-0.5 border border-white/25 bg-[#0d121c] shadow-2xl">
                        {APP_LANGUAGE_OPTIONS.map((item) => {
                          const active = item.code === currentLang.code;
                          return (
                            <button
                              key={item.code}
                              type="button"
                              onClick={() => setLanguage(item.code)}
                              className={`flex w-full items-center justify-between px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors ${
                                active
                                  ? 'bg-[#f5d90a] text-[#0c0e12]'
                                  : 'text-white/90 hover:bg-white/10'
                              }`}
                            >
                              <span className="flex items-center gap-2">
                                <span
                                  className={`px-1 py-[1px] font-display text-[8.5px] font-bold leading-none ${
                                    active
                                      ? 'bg-[#0c0e12] text-[#f5d90a]'
                                      : 'bg-white/15 text-white/80'
                                  }`}
                                >
                                  {item.tag}
                                </span>
                                <span>{item.label}</span>
                              </span>
                              {active && <Check className="h-3 w-3" strokeWidth={3} />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Audio Mix */}
              <section className="flex-1 border border-white/15 bg-[#0b0f17]/84 px-3.5 py-2 short:px-3 short:py-1.5">
                <div className="grid grid-cols-[96px_1fr] short:grid-cols-[86px_1fr] items-start gap-2">
                  <h3 className="pt-0.5 font-display text-[11px] short:text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#f5d90a]">
                    Audio Mix
                  </h3>
                  <div className="flex flex-col gap-0.5">
                    <VolumeRow
                      label="Master"
                      value={settings.other.soundVolume}
                      onChange={(v) => setVolume('soundVolume', v)}
                    />
                    <VolumeRow
                      label="Ambience"
                      value={settings.other.ambienceVolume}
                      onChange={(v) => setVolume('ambienceVolume', v)}
                    />
                    <VolumeRow
                      label="Engine"
                      value={settings.other.carVolume}
                      onChange={(v) => setVolume('carVolume', v)}
                    />
                    <VolumeRow
                      label="Interface"
                      value={settings.other.uiVolume}
                      onChange={(v) => setVolume('uiVolume', v)}
                    />
                    <VolumeRow
                      label="Effects"
                      value={settings.other.sfxVolume}
                      onChange={(v) => setVolume('sfxVolume', v)}
                    />
                    <VolumeRow
                      label="Tires"
                      value={settings.other.tiresVolume}
                      onChange={(v) => setVolume('tiresVolume', v)}
                    />
                  </div>
                </div>
              </section>
            </div>

            {/* RIGHT COLUMN: Graphics, Visual Effects, Driver Name */}
            <div className="flex flex-col gap-2 short:gap-1.5">
              {/* Graphics Preset */}
              <section className="border border-white/15 bg-[#0b0f17]/84 px-3.5 py-2.5 short:px-3 short:py-1.5">
                <div className="grid grid-cols-[96px_1fr] short:grid-cols-[86px_1fr] items-start gap-2">
                  <h3 className="pt-0.5 font-display text-[11px] short:text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#f5d90a]">
                    Graphics
                  </h3>
                  <div className="flex flex-col">
                    <SettingToggle
                      label="Performance"
                      checked={isFastQuality}
                      onToggle={() =>
                        updateGameSettings((prev) => ({
                          ...prev,
                          graphics: applyGraphicsQualityPreset(prev.graphics, 'fast'),
                        }))
                      }
                    />
                    <SettingToggle
                      label="High Detail"
                      checked={!isFastQuality}
                      onToggle={() =>
                        updateGameSettings((prev) => ({
                          ...prev,
                          graphics: applyGraphicsQualityPreset(prev.graphics, 'high'),
                        }))
                      }
                    />
                  </div>
                </div>
              </section>

              {/* Visual Effects */}
              <section className="border border-white/15 bg-[#0b0f17]/84 px-3.5 py-2.5 short:px-3 short:py-1.5">
                <div className="grid grid-cols-[96px_1fr] short:grid-cols-[86px_1fr] items-start gap-2">
                  <h3 className="pt-0.5 font-display text-[11px] short:text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#f5d90a]">
                    Effects
                  </h3>
                  <div className="flex flex-col">
                    <SettingToggle
                      label="Edge Smoothing"
                      checked={settings.graphics.antiAliasing}
                      onToggle={() => toggleEffect('antiAliasing')}
                    />
                    <SettingToggle
                      label="Speed Blur"
                      checked={settings.graphics.motionBlur}
                      onToggle={() => toggleEffect('motionBlur')}
                    />
                    <SettingToggle
                      label="Ambient Occlusion"
                      checked={settings.graphics.ambientOcclusion}
                      onToggle={() => toggleEffect('ambientOcclusion')}
                    />
                    <SettingToggle
                      label="Lens Vignette"
                      checked={settings.graphics.vignette}
                      onToggle={() => toggleEffect('vignette')}
                    />
                    <SettingToggle
                      label="Light Bloom"
                      checked={settings.graphics.bloom}
                      onToggle={() => toggleEffect('bloom')}
                    />
                  </div>
                </div>
              </section>

              {/* Driver Name */}
              <section className="flex flex-1 flex-col justify-center border border-white/15 bg-[#0b0f17]/84 px-3.5 py-2.5 short:px-3 short:py-2">
                <label
                  htmlFor="garage-driver-name"
                  className="mb-1.5 font-display text-[11px] short:text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#f5d90a]"
                >
                  Driver Name
                </label>
                <input
                  id="garage-driver-name"
                  type="text"
                  maxLength={28}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onBlur={() => commitDriverName(nameDraft)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder="Enter your driver name"
                  className="select-text h-9 short:h-8 w-full border border-white/30 bg-black/55 px-3 text-center font-display text-xs sm:text-sm font-bold uppercase tracking-wider text-white placeholder:text-white/35 outline-none transition-colors focus:border-[#f5d90a]"
                />
                <p className="mt-1.5 text-[10px] short:text-[9px] text-white/45">
                  Shown on your profile and synced automatically when signed in.
                </p>
              </section>
            </div>
          </div>

          {notice && (
            <p
              role="status"
              className="mx-auto border border-[#f5d90a]/55 bg-[#0b0f17]/95 px-3 py-1 text-[10.5px] font-semibold text-[#f5d90a]"
            >
              {notice}
            </p>
          )}

          {/* Bottom 3-Button Action Row */}
          <div className="grid grid-cols-3 gap-2 short:gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleDone}
              className="flex h-10 short:h-8.5 items-center justify-center border border-white/25 bg-white px-2 font-display text-xs short:text-[11px] font-extrabold uppercase tracking-wider text-[#0c0e12] shadow-sm transition-colors hover:bg-slate-100 active:scale-[0.98]"
            >
              Done
            </button>
            <button
              type="button"
              onClick={handleResetDefaults}
              className="flex h-10 short:h-8.5 items-center justify-center border border-white/30 bg-[#101622]/92 px-2 font-display text-[10.5px] sm:text-xs short:text-[10px] font-extrabold uppercase tracking-wide text-white shadow-sm transition-colors hover:border-[#f5d90a] hover:bg-[#172032] active:scale-[0.98]"
            >
              Reset Defaults
            </button>
            <button
              type="button"
              onClick={handleSaveProgressClick}
              className="flex h-10 short:h-8.5 items-center justify-center border-b-[3px] border-[#f5d90a] bg-white px-2 font-display text-[10.5px] sm:text-xs short:text-[10px] font-extrabold uppercase tracking-wide text-[#0c0e12] shadow-sm transition-colors hover:bg-slate-100 active:scale-[0.98]"
            >
              Save Progress
            </button>
          </div>
        </div>
      </div>

      {/* Subtle footer version & terms bar */}
      <div
        className="flex shrink-0 items-center justify-between px-3 pb-[max(0.45rem,env(safe-area-inset-bottom))] pt-1 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="border border-white/20 bg-black/75 px-2.5 py-0.5 font-display text-[9.5px] font-semibold tabular-nums tracking-wider text-white/75">
          Version {APP_VERSION}
        </span>
        <button
          type="button"
          onClick={() => {
            playUiClickSound();
            setTermsOpen(true);
          }}
          className="border border-white/25 bg-black/75 px-3 py-0.5 font-display text-[9.5px] font-bold uppercase tracking-[0.12em] text-white/85 transition-colors hover:border-[#f5d90a] hover:text-[#f5d90a]"
        >
          Terms
        </button>
      </div>

      {/* In-app Terms & Privacy sheet */}
      {termsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setTermsOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[80dvh] overflow-y-auto border-y-[1.5px] border-[#f5d90a] bg-[#0b0f17] p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
              <h2 className="font-display text-sm font-extrabold uppercase tracking-[0.12em] text-[#f5d90a]">
                Terms &amp; Privacy
              </h2>
              <button
                type="button"
                onClick={() => setTermsOpen(false)}
                aria-label="Close terms"
                className="flex h-7 w-7 items-center justify-center border border-white/20 bg-white/5 text-white hover:bg-white/15"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-300">
              <p>
                Preferences, driver name, and garage progress are stored locally on your device so
                you can continue seamlessly both online and offline.
              </p>
              <p>
                When you choose to sign in, your vehicles, tuning setup, settings, and driver
                profile sync securely to your account. You can export, sign out, or permanently
                delete your saved cloud data anytime from Account &amp; Cloud Save.
              </p>
              <p className="text-slate-400">
                Graphics, steering, and audio preferences apply immediately and can be reset to
                factory defaults with one tap.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTermsOpen(false)}
              className="mt-4 h-9 w-full bg-[#f5d90a] font-display text-xs font-extrabold uppercase tracking-wider text-[#0c0e12] hover:bg-[#ffe424]"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
