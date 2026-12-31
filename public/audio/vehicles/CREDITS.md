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
- **Source:** Authentic 44.1 kHz 16-bit mono PCM stems rebuilt from scratch exclusively from the user's real Dodge Challenger recordings (`/assets/aistudio/v12044gd0000cue1ecvog65naajo895g_81767551.mov` for cold-start crank, catch bark, and steady V8 idle; `/assets/aistudio/v14044g50000d8acun7og65spfnha4jg_8520673a.mov` for low-RPM V8 burble; `/assets/aistudio/v14044g50000d8acun7og65spfnha4jg_cc6acf89.mov` for crisp rolling HEMI V8 pull bands and isolated twin-screw `supercharger.wav`), with zero CPM screen-recording audio copied.
- **Verified properties:** Pitch-stabilized, cylinder-phase-locked seamless constant-RPM loops (`ratio50 <= 1.20`, seam `= 0.00000`) ascending monotonically across RPM bands (exact SHA-256 checksums in `manifest.json`).

See [`manifest.json`](./manifest.json) for machine-readable source metadata and SHA-256 checksums for every `.wav` file.

