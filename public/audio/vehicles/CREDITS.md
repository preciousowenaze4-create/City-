# Vehicle Engine Audio Provenance & Credits

This directory contains recorded vehicle engine audio stems (44.1 kHz, 16-bit mono PCM WAV).  
**Important for maintainers and AI coding tools:** Do NOT replace these recorded stems with synthesized oscillators, and do NOT force single-voice playback of `limiter.wav` / `on_6600.wav`. Per-file durations, measured fundamental frequencies (`measuredF0Hz`), RMS levels, and SHA-256 checksums are recorded in [`manifest.json`](./manifest.json).

## Dodge Challenger SRT Demon (`dodge_challenger_srt_demon/`)
- **Used by profiles:** `dodge_demon_hemi_v8`, `american_v8_muscle`
- **Sources:**
  - **Cold start (`start.wav`):** Kept verbatim from the user's original **2015 Dodge V8** recording: <https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Carsand/u_logan-2015-dodgemp3-452473-cut.mp3>
  - **Post-start idle, revs, coast, limiter & pop:** User-provided real V8 recording (`public/assets/aistudio/ScreenRecording_12-22-2026_11-58-31_PM_1_b3a1af7f.mp3`, 48 kHz stereo, 5.664 s).
- **Processing:**
  - `start.wav` (`0.00–1.60s`): Original key-on click, crank, cold-start catch bark (`0.64–0.95s`), and built-in idle tail (`1.44–1.60s`) preserved byte-for-byte untouched so tapping the ignition key flows directly into `idle.wav` at `1.0x` native pitch.
  - `idle.wav` (`0.72–1.44s` trimmed to `1.284s`): Dead-steady unshifted `1.00x` V8 idle loop (`50.6 Hz` fundamental / `101.2 Hz` firing harmonic, zero auto-rev, `corr = 0.83`).
  - `on_1500.wav`–`on_6600.wav` & `limiter.wav`: Pure time-domain `soxr` pitch-resampled (zero phase-vocoder `rubberband` artifacts) from the full 720 ms steady V8 idle slice into a strictly ascending ladder (`1.18x → 2.90x`, `119.4 → 293.5 Hz`, rising RMS `0.148 → 0.198`) with asymmetric open-pipe exhaust bark saturation & EQ matching the uploaded MP3's roar spectrum (`hi` energy climbing from `1.4%` at idle to `20.8%` at redline), plus a distinct `3.08x` (`311.7 Hz`) `limiter.wav` with smooth 15.5 Hz fuel-cut bounce.
  - `off_1600.wav`–`off_5800.wav`: Low coast stems (`off_1600`, `off_2400`) built from the real `2.86–3.30s` liftoff/overrun burble; upper coast stems (`off_3400`–`off_5800`) built from warm low-passed resampled steady V8 slices so deceleration stays thick and natural.
  - `pop.wav`: Real exhaust rev crack clipped directly from `4.08–4.38s` of the new recording.
  - No separate `supercharger.wav` overlay clip is layered on `dodge_demon_hemi_v8` so the recording plays pure and unobstructed.
- **Aliases:** `on_low.wav` (= `on_1500.wav`), `on_high.wav` (= `on_5800.wav`), `off_low.wav` (= `off_1600.wav`), `off_high.wav` (= `off_4600.wav`).
- **Distinct limiter:** `limiter.wav` is a separate audio file with fuel-cut flutter (verified distinct SHA-256 from `on_6600.wav`).

## BMW M2 CS (`bmw_m2_cs/`)
- **Used by profiles:** `bmw_m2_cs_s58_i6`, `exotic_v10_supercar`
- **Source:** Recorded inline-6 RPM loop stems sourced from GitHub (prior project build; exact upstream repository URL/commit was not preserved inside this imported workspace because no `.git` history is present).
- **Verified properties:** Steady autocorrelation fundamentals ascending cleanly across `on_1600.wav`–`on_7000.wav` (exact SHA-256 checksums in `manifest.json`).

## Honda Civic Type R (`honda_civic_type_r/`)
- **Used by profiles:** `honda_k20a_i4`
- **Source:** Recorded inline-4 RPM loop stems sourced from GitHub (prior project build; exact upstream repository URL/commit was not preserved inside this imported workspace because no `.git` history is present).
- **Verified properties:** Steady autocorrelation fundamentals ascending cleanly from `53.3 Hz` (`on_1600.wav`) to `277.4 Hz` (`on_8200.wav`) (exact SHA-256 checksums in `manifest.json`).

## Other Packs
- `modern_gt_v6/`, `turbo_i4_sport/`, `american_v8_muscle/` (legacy folder), `exotic_v10_supercar/` (legacy folder): Recorded stems carried over from the imported GitHub repository (exact upstream URLs not preserved without `.git` history).
- `polestar_4/`: EV sound stems bundled in the imported GitHub repository.

See [`manifest.json`](./manifest.json) for machine-readable source metadata and SHA-256 checksums for every `.wav` file.
