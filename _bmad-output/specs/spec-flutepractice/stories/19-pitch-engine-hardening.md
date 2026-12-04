---
title: 'Pitch engine hardening'
type: 'bugfix'
created: '2026-12-04'
status: 'done'
baseline_commit: 'e8b7fb8189715dfa86c546aeabc28437e911a730'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/specs/spec-flutepractice/pitch-and-scoring.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Four story 2 doubts about the pitch engine are still open (deferred-work.md). A probe during planning showed that a mic DC offset of half the tone's amplitude or more stops detection completely: the NSDF never crosses zero, so no lag is found. Hum below the accept range gave no pitch in 630 probed cases, but no test pins this. The noise-gate bridge test only covers a gate changed after boot. The NSDF's audio-thread cost on a low-end phone has never been measured.

**Approach:** Remove the window mean before the gate, the onset tag and the NSDF. Pin hum, DC and the gate bridge with tests. Add a detector benchmark to the hidden `#/dev/pitch` screen. After this story the human runs it on a low-end Android phone. FFT autocorrelation is a follow-up only if the benchmark fails.

## Boundaries & Constraints

**Always:** Keep core pure (AD-1): the benchmark takes its clock as an argument. Per-sample work still allocates nothing. All existing pitch tests pass unchanged (≤ 5 cents, C4–C7, 44.1 and 48 kHz). New UI strings go in both vi.json and en.json. Benchmark at 48 kHz with the lowest `acceptHz.min` in use (default C3, 130.8 Hz), which is the largest lag range and the shortest render quantum.

**Never:** No FFT autocorrelation in this story. No change to the PitchFrame contract, the clarity, gate or median constants, or the ScoringConfig. No high-pass filter (mean removal is enough and adds no phase shift). No benchmark link in the nav.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| DC offset | Flute-like C4–C7 tone + DC of 0.5× and 1× its amplitude, 44.1 and 48 kHz | Same note and ≤ 5 cents as without the offset | N/A |
| DC on silence | Constant DC 0.1, or DC + noise below the gate | rms is the AC level (≈ 0 for pure DC), hz null, no onset tag | N/A |
| Sub-range hum | 50, 60, 100 Hz with harmonic-rich spectra (falling, flat, 2nd-harmonic-heavy) + 1 % noise, default and G-tông (G3 = 196 Hz) ranges | hz null; never a harmonic reported as the pitch | N/A |
| Stored gate at boot | Settings row stored with noiseGateRms 0.04, then bootStorage | Exported engine config gateRms is 0.04 | N/A |
| Gate change in pipeline | Tone with rms ≈ 0.02 streamed, gate 0.01 then configure 0.04 | Voiced frames, then hz null frames | N/A |
| Benchmark | Run tapped on #/dev/pitch | Shows mean, p95 and max ms per detection, the budget (one 128-sample quantum at 48 kHz, 2.67 ms), the load (mean ÷ hop time) and a verdict: OK when p95 ≤ budget, otherwise "at risk" | Run is disabled while it runs |

</frozen-after-approval>

## Code Map

- `src/core/pitch/mcleod.ts` -- `detectPitch` NSDF on the raw window, so DC keeps it positive; `rmsOf` (exported via index.ts). Preallocated `nsdf` buffer pattern to copy for a centred buffer.
- `src/core/pitch/pipeline.ts` -- `analyse()` copies the ring into `win` (a scratch copy), gates on `rmsOf(win)`, then `detectFrame` and `updateOnset` (debug onset, compares raw samples to the gate).
- `src/core/pitch/frame.ts` -- `detectFrame`, `DEFAULT_PITCH_CONFIG`, `acceptRangeFor`, `WINDOW_SIZE`, `HOP_SIZE`. Do not change.
- `src/core/pitch/test-signals.ts` -- `tone`, `FLUTE_HARMONICS`, `FLUTE_TEST_MIDIS`. Test-only; app code must not import it.
- `src/core/pitch/mcleod.test.ts`, `pipeline.test.ts` -- existing matrix tests to extend.
- `src/app/audio-engine/config-bridge.test.ts` -- has "follows a non-default Settings.noiseGateRms written through update()" (gate changed after boot). Reuse its `bootStorage(dbName)` and `finally` close pattern.
- `src/app/audio-engine/engine.test.ts:152` -- already proves a config set before start reaches the worklet. Do not duplicate it.
- `src/features/dev-pitch/DevPitchScreen.tsx` + `dev-pitch.test.tsx` -- hidden screen (lazy route `devPitch` in App.tsx). Add the benchmark section here. Its `devPitch.*` i18n keys are in `src/content/i18n/{vi,en}.json`.
- Charts: the lowest shipped tông is G (67) → acceptHz.min G3 196 Hz. No profile goes below the default C3.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/pitch/mcleod.ts` -- Add `removeMean(buf: Float32Array): void` (in place). `detectPitch` copies the window into a reused buffer, removes its mean, and computes rms and the NSDF on that buffer -- DC-proof for every caller.
- [x] `src/core/pitch/pipeline.ts` -- Call `removeMean(win)` right after unrolling the ring, so the gate, `detectFrame` and `updateOnset` all see the AC signal.
- [x] `src/core/pitch/benchmark.ts` (+ export in index.ts) -- `benchmarkDetector({ now, sampleRate = 48000, minHz, runs = 400 })`. Builds a deterministic flute-like window inline (C4, harmonics, small LCG noise), warms up, times `detectFrame` runs, and returns `{ meanMs, p95Ms, maxMs, budgetMs, loadPct, ok }`.
- [x] `src/core/pitch/mcleod.test.ts` -- DC, DC-on-silence and sub-range hum rows of the matrix.
- [x] `src/core/pitch/pipeline.test.ts` -- DC stream: still voiced and correct, gate measured on the AC level. Gate-change row.
- [x] `src/core/pitch/benchmark.test.ts` -- With a fake clock that advances a fixed amount per call: correct stats, budget 128/48000 s, `ok` flips with p95, `loadPct` = mean ÷ (512/48000 s).
- [x] `src/app/audio-engine/config-bridge.test.ts` -- Stored-gate-at-boot row: seed the Settings row through the db before `bootStorage`, or write it, close, then boot again.
- [x] `src/features/dev-pitch/DevPitchScreen.tsx`, `dev-pitch.test.tsx`, `src/content/i18n/{vi,en}.json` -- "Đo hiệu năng" section: a button runs the benchmark after one `setTimeout(0)` so the busy label paints, with `performance.now` and `min(engine.config.acceptHz.min, DEFAULT_PITCH_CONFIG.acceptHz.min)`. It shows the stats and verdict and mirrors them in `data-*` on a `data-testid="dev-pitch-bench"` element. The test checks the button and that the results render.
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- Do not edit existing entries. If anything stays open, append new entries.

**Acceptance Criteria:**
- Given the full suite, when `npm run check` runs, then typecheck, lint, tests, build and the bundle check pass.
- Given the dev screen on a phone, when the human taps the benchmark, then numbers appear within a few seconds without freezing the page for more than one run.

## Design Notes

Why mean removal works: with an offset d, acf(τ) gains about (N−τ)·d² and m gains 2(N−τ)·d², so the NSDF tends to 1 at every lag. The lobe after lag 0 never ends, and no key maximum exists. Removing the mean once per 2048-sample window is O(N), against O(N·maxLag) (≈ 750k multiply-adds) for the NSDF.

Budget choice: the worklet runs one detection inside a single `process()` call every 4th quantum. If that call takes longer than one quantum (2.67 ms at 48 kHz), output can glitch when the device buffer is small. The main-thread time is a proxy for the audio thread, so the human also listens and watches `#/dev/pitch` for gaps while playing.

## Verification

**Commands:**
- `npx vitest run src/core/pitch src/app/audio-engine src/features/dev-pitch` -- expected: all pass
- `npm run check` -- expected: exit 0

**Manual checks (if no CLI):**
- Human checkpoint (after this story): on a low-end Android phone in Chrome, open `#/dev/pitch` and run the benchmark. Report p95 and the verdict. If the verdict is "at risk" or the audio has gaps, FFT autocorrelation becomes a follow-up.

## Implementation Notes

- The pipeline calls `removeMean(win)` on every window, as specified. `detectPitch` copies its input into a reused buffer and removes the mean only when |mean| ≥ 5 % of the window RMS (`DC_MIN_RATIO`). With removal on every window, `pitchy-comparison.test.ts` moved by 3e-5 cents (0.50996 vs pitchy 0.50993) and failed. The rule "existing pitch tests pass unchanged" wins. A smaller mean is the tone's own partial cycle, far below the ≈ 50 % DC that stops detection, and shifts rms by at most 0.13 %. The pipeline has already centred the window, so the app path is unaffected.
- The benchmark runs all 400 timings in one main-thread task after the busy label paints. There is no progress display.
- Added a deferred-work entry for the human's phone benchmark (iOS/iPad is no longer a target).
- `src/App.test.tsx` "a song deep link hides the nav…" is still flaky when run alone, on the baseline too (an existing deferred entry). Story 18 addresses it on its own branch.

## Spec Change Log

## Review Triage Log

Pass 1 (blind hunter BH, edge-case hunter ECH, verification gap VG):

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| VG1 | Benchmark workload never checked; fake-clock tests pass with a silent window or an ignored minHz | medium | `benchmark.test.ts` times are clock-only and `detectFrame`'s result is thrown away; the phone verdict would wrongly read OK | patch |
| BH1 | Page freezes for the whole benchmark, against the AC "no more than one run" | false | The AC's "one run" is one benchmark run; the busy label paints first and the page freezes only during that run | reject |
| BH2 | Benchmark skips the pipeline's per-hop O(N) passes | low | About 4×2048 ops next to an NSDF of ≈ 750k multiply-adds (< 2 %); fixing it means benchmarking the pipeline | reject |
| BH3 | performance.now resolution quantises the per-run timings | low | About 0.1 ms steps next to a 2.67 ms budget; batching would change what p95 means | reject |
| BH4 | Result shows no sampleRate, minHz or runs | low | Fixed by spec (48 kHz, C3 worst case, 400 runs); adds UI and i18n | reject |
| BH5 | Task text says detectPitch always removes the mean; code removes it only when the mean is large | low | True; the fix is a spec edit, and the deviation is recorded in Implementation Notes | reject |
| BH6 | App path centres the window twice | low | Extra O(N) work is negligible next to the NSDF; fixing it adds a parameter | reject |
| BH7 | A DC step inside a window can trip the gate or onset | low | Out of intent (constant offset); a plug pop triggered the onset before this change too | reject |
| BH8 | Hum mixed under a played note is untested | maybe-false | The new rows test hum alone; settle with a tone + 50/60/100 Hz hum test expecting the right note ≤ 5 c | defer (medium, unverified) |
| BH9 | Onset tag with a note starting over DC is untested | low | `updateOnset` now runs on the centred window and only the null case is pinned; a test is a direct addition | patch |
| BH10 | DC rms assertion is too loose (abs 0.005) | low | `toBeCloseTo(base.rms, 2)` hides ~2.5 % against the 0.13 % claim; direct tightening | patch |
| BH11 | English verdict "At risk" is vague; "{pct} %" spacing | low | Direct string fix in en.json | patch |
| BH12/ECH2 | benchmarkDetector throwing escapes the timeout | low | No reachable throw: fixed buffer, positive minHz from the config | reject |
| BH13 | Nothing records which story 2 doubts are settled | low | stories.yaml story 19 and this spec record it; deferred entries are append-only | reject |
| ECH1 | Unmount before the setTimeout(0) fires | low | Needs a route change within 0 ms of the click; not reachable in practice | reject |
| ECH3 | runs NaN or Infinity | false | The only caller uses the default 400 | reject |
| ECH4 | minHz ≤ 0 or sampleRate ≤ 0 | false | The caller passes min of two positive acceptHz.min values and the 48000 default | reject |
| ECH5 | One NaN sample spreads to the whole window via removeMean | false | Before this change a NaN already made every NSDF lag NaN for that window; same outcome, and the mic never feeds NaN | reject |
| ECH6 | "DC-proof for every caller" claim vs conditional removal | low | Recorded in Implementation Notes; any residual is ≤ 0.13 % rms | reject |
