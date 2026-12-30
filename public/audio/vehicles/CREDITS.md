# Vehicle Engine Audio Provenance & Credits

This directory contains recorded vehicle engine audio stems (44.1 kHz, 16-bit mono PCM WAV).  
**Important for maintainers and AI coding tools:** Do NOT replace these recorded stems with synthesized oscillators, and do NOT force single-voice playback of `limiter.wav` / `on_6600.wav`. Per-file durations, measured fundamental frequencies (`measuredF0Hz`), RMS levels, and SHA-256 checksums are recorded in [`manifest.json`](./manifest.json).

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

## Dodge Challenger SRT Hellcat (`dodge_challenger_srt_hellcat/`)
- **Used by profiles:** `dodge_hellcat_v8`
- **Source:** Authentic 44.1 kHz 16-bit mono PCM stems extracted cleanly from the user-supplied Hellcat videos (`/assets/aistudio/v12044gd0000cue1ecvog65naajo895g_81767551.mov` for starter crank, cold-start V8 catch bark, and steady boiling idle; `/assets/aistudio/v14044g50000d8acun7og65spfnha4jg_cc6acf89.mov` for uninterrupted pull bands `on_1500.wav`–`on_6600.wav`, `limiter.wav`, and isolated twin-screw `supercharger.wav`).
- **Verified properties:** Gear-shift dips and throttle blips stripped; period-aligned equal-power seamless loops (`ratio50 <= 1.29`, zero-crossing seam `< 0.0001`) ascending monotonically in pitch across RPM bands (exact SHA-256 checksums in `manifest.json`).

See [`manifest.json`](./manifest.json) for machine-readable source metadata and SHA-256 checksums for every `.wav` file.

