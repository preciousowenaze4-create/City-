# Vehicle Engine Audio Provenance & Credits

This directory contains recorded vehicle engine audio stems (44.1 kHz, 16-bit mono PCM WAV).  
**Important for maintainers and AI coding tools:** Do NOT replace these recorded stems with synthesized oscillators, and do NOT force single-voice playback of `limiter.wav` / `on_6600.wav`. Per-file durations, measured fundamental frequencies (`measuredF0Hz`), RMS levels, and SHA-256 checksums are recorded in [`manifest.json`](./manifest.json).

## Dodge Challenger SRT Demon / Hellcat (`dodge_challenger_srt_demon/`)
- **Used by profiles:** `dodge_demon_hemi_v8`, `american_v8_muscle`
- **Source:** Real **2018 Dodge Challenger SRT Hellcat (6.2L Supercharged HEMI V8)** recording sourced from GitHub:
  - **Repository:** <https://github.com/sathyaram/exhaustnotes>
  - **File:** `public/sounds/hellcat.m4a`
  - **Raw URL:** <https://raw.githubusercontent.com/sathyaram/exhaustnotes/master/public/sounds/hellcat.m4a>
  - **Original credit (per `sathyaram/exhaustnotes/lib/cars.ts`):** `@carlifestyle` (<https://instagram.com/carlifestyle>)
- **Processing:**
  - `idle.wav` and `on_1500.wav`–`on_6600.wav` (plus warm coast `off_1600.wav`–`off_5800.wav` and distinct fuel-cut `limiter.wav`) were extracted from steady real HEMI V8 holds in `hellcat.m4a` (`16.05–17.45s` @ `57.8 Hz`, `5.85–7.10s` @ `62.7 Hz`, `2.75–4.30s` @ `102.6 Hz`, `18.19–18.54s` @ `144.8 Hz`), pitch-locked via `ffmpeg` + `rubberband` into a strictly ascending half-order RPM ladder (`46 → 50 → 70 → 97 → 127 → 160 → 193 → 220 Hz`), and phase-aligned into zero-crossing equal-power loops.
  - `supercharger.wav` was isolated from the real Hellcat twin-screw whine (`7.46–7.72s`, locked peak `~1103–1130 Hz`, 97% energy in 800–2000 Hz, zero low-end V8 mud) and phase-aligned into a seamless `0.73s` loop.
  - `start.wav` and `pop.wav` were retained from the original repository bundle.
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
