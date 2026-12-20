# Vehicle Engine Audio Provenance & Credits

This directory contains recorded vehicle engine audio stems (44.1 kHz, 16-bit mono PCM WAV).  
**Important for maintainers and AI coding tools:** Do NOT replace these recorded stems with synthesized oscillators, and do NOT force single-voice playback of `limiter.wav` / `on_6600.wav`. Per-file durations, measured fundamental frequencies (`measuredF0Hz`), RMS levels, and SHA-256 checksums are recorded in [`manifest.json`](./manifest.json).

## Dodge Challenger SRT Demon (`dodge_challenger_srt_demon/`)
- **Used by profiles:** `dodge_demon_hemi_v8`, `american_v8_muscle`
- **Source:** User-provided real **2015 Dodge V8** recording (key-on cold start, idle, revs, bark):
  - **Source URL:** <https://lyslhrbdfqgghgpwfmth.supabase.co/storage/v1/object/public/Carsand/u_logan-2015-dodgemp3-452473-cut.mp3>
- **Processing:**
  - `start.wav` (`0.00–1.60s`): Original key-on click, crank, cold-start catch bark (`0.64–0.95s`), and built-in idle tail (`1.44–1.60s`) preserved verbatim so tapping the ignition key flows directly into `idle.wav` at `1.0x` native pitch.
  - `idle.wav` (`5.40–7.70s` trimmed to `1.27s`): Unshifted native `1.000x` loop (`~112–114 Hz`, `seam = 0.0000`, `r50 = 1.10`) matching the tail of `start.wav`.
  - `on_1500.wav`–`on_6600.wav` (plus warm coast `off_1600.wav`–`off_5800.wav` and distinct `limiter.wav`): Derived exclusively from steady holds in the same user recording (`10.72–11.96s` @ `108.5 Hz` and `14.14–14.42s` @ `145.5 Hz`), pitch-locked via `ffmpeg` + `rubberband` into a strictly ascending ladder above idle (`120 → 138 → 163 → 191 → 223 → 257 → 290 Hz`, limiter `300 Hz`), with circular envelope leveling and zero-crossing equal-power loops.
  - `pop.wav`: Real exhaust bark clipped directly from `8.42–8.74s` of the same recording.
  - No separate `supercharger.wav` overlay clip is layered on `dodge_demon_hemi_v8` so the uploaded recording plays pure and unobstructed.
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
