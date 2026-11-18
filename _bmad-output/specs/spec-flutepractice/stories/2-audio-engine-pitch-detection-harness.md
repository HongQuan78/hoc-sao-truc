---
title: 'Audio engine and pitch detection with accuracy and latency harness'
type: 'feature'
created: '2026-11-18'
status: 'done'
route: 'dispatch'
baseline_commit: '253b4e304ecc19337dbe508aefcddc449080f80c'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture/architecture-FlutePractice-2026-11-17/ARCHITECTURE-SPINE.md'
  - '{project-root}/_bmad-output/specs/spec-flutepractice/pitch-and-scoring.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Pitch detection is the highest technical risk, and every later screen (Setup, Tuner, Wait and Tempo modes, lessons) depends on it. Nothing in the repo listens to the mic yet, and nothing proves the ±5c accuracy and <100 ms latency constraints.

**Approach:** Port the prototype's McLeod detector into pure `core/pitch`, run it inside an AudioWorklet together with the gate, clarity filter and median filter, and expose it only through the single `app/audio-engine`, which emits `PitchFrame`s per spine AD-2 and AD-3. A harness proves accuracy on synthetic tones (Vitest) and pipeline latency end to end (Playwright, fake mic WAV), and compares the McLeod port with pitchy.

## Boundaries & Constraints

**Always:**
- The AD-2 rules hold in full:
  - One AudioContext, one mic stream and one worklet, owned only by `app/audio-engine`.
  - The context is created or resumed only inside a user gesture.
  - `getUserMedia` runs with echoCancellation, noiseSuppression and autoGainControl `false`, and sets `navigator.audioSession.type = 'play-and-record'` where supported.
  - Settings change only through `engine.configure({ a4Hz, gateRms, acceptHz })`.
  - `engine.pitch.subscribe(fn) → unsubscribe`. The mic track stops 10 s after the last unsubscribe.
- The AD-3 PitchFrame contract holds:
  - Shape: `{ t, hz, midi, clarity, rms }`. `midi` is fractional, computed with the current `a4Hz`.
  - `t` is the AudioContext time of the window centre, with the median delay already subtracted.
  - `hz` and `midi` are `null` below the gate, at clarity ≤ 0.9, or outside `acceptHz`.
  - Frames reach consumers only through the subscription, never through React state.
- Pipeline parameters per `pitch-and-scoring.md`: window 2048, hop 512, clarity > 0.9, median filter of 5 frames.
- The detector and the note maths are pure TypeScript in `core/pitch`. Note maths: `n = 69 + 12·log2(f/a4)`, `cents = 100·(n − round(n))`.
- Failures (mic denied, no device, unsupported, context failure) come back as `Result` with new `ErrorCode`s. Each new code has `error.<code>.title/next` in both catalogs.
- `statechange` to `interrupted` or `suspended` sets an engine state `needsGesture`. `engine.resume()` is called from a gesture.
- Diagnostics get `sampleRate`, `baseLatency` and `outputLatency` via `setAudioDiagnostics`.
- No cross-origin traffic. The worklet is a same-origin bundled module and is precached.

**Never:**
- No Tuner, Setup or practice UI (stories 3 and 4). No Tone.js. No fingering chart.
- No recording, buffering to storage or uploading of audio.
- pitchy never ships in the app bundle unless the harness shows it is better. The comparison lives in tests only.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Pure tone | Sine at 261.63–2093 Hz, 44.1/48 kHz | Cents error ≤ 5 vs. truth, `midi` correct | N/A |
| Flute-like tone | Fundamental plus harmonics 2–5, 1% noise | ≤ 5c, no octave jump after the median filter | N/A |
| Octave outside the flute range | A tone one octave above the range top, within `acceptHz` | Reported at its true octave | N/A |
| Silence or below the gate | rms < gateRms | Frame with `hz: null`, `midi: null`, rms set | N/A |
| Breath noise | White noise above the gate | `hz: null` (clarity ≤ 0.9) | N/A |
| A4 change | `configure({ a4Hz: 442 })` | 442 Hz reads `midi` ≈ 69.00 | N/A |
| Mic denied / no device / no API | getUserMedia rejects or is absent | `start()` resolves `err('mic.denied' / 'mic.nodevice' / 'mic.unsupported')` | No throw |
| Last unsubscribe | 0 subscribers for 10 s | Mic track stopped; resubscribe within 10 s keeps it | N/A |
| Context interrupted | iOS call or tab switch | State `needsGesture`; `resume()` from a tap restores frames | N/A |
| Latency | Fake-mic WAV, silence then a tone | First voiced frame displayed (rAF) − onset sample time + reported input latency < 100 ms | Harness fails |

**Decisions (2026-11-18):**
- **Human flute test:** a hidden raw readout at `#/dev/pitch` ships in every build and is not linked from nav. It has a "Bật micro" button (the gesture that starts the engine) and shows the live note name and octave, Hz, cents, rms level and clarity, plus a latency figure. Its strings go through `t()`. It lives in `src/features/dev-pitch/` and uses only `engine.pitch.subscribe`, reading into refs and drawing on rAF. The Playwright harness drives this same page. Visual polish is not required.
- **Size:** the full spec is kept at about 2,500 tokens, accepted by the human.

</frozen-after-approval>

## Code Map

- `src/core/` -- pure layer, no DOM. Add `pitch/` here. `core/errors.ts` `ERROR_CODES` is the registry to extend, and `i18n.test.ts` enforces catalog keys per code.
- `src/core/schemas/settings.ts` -- `noiseGateRms` (default 0.01) is the gate source. A4 lives on InstrumentProfile, and there's no profile store yet (story 3), so `app/` configures with the default 440 Hz.
- `src/app/error-boundary/diagnostics.ts` -- `setAudioDiagnostics()` already exists; call it after context creation.
- `src/adapters/` -- only `storage/` exists. Add `audio/` (`pitch-worklet.ts`, `mic.ts`).
- `src/app/stores/settings-store.ts` -- the source for `configure()` derivation.
- `public/_headers` CSP -- `script-src 'self'` already covers a same-origin worklet module. Verify, and don't widen it.
- `vite.config.ts` -- the worklet must load as a bundled same-origin URL that `PRECACHE_GLOBS` (`**/*.js`) matches.
- Prototype `mockups/prototype.html` lines 1168–1205 (`detectPitch`) is the McLeod source to port. Lines 1271–1286 show the gate, clarity and median handling. Its thresholds (0.86 clarity, a fixed 140–2600 Hz range) are superseded by this spec.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/pitch/mcleod.ts` -- pure `detectPitch(buf, sampleRate, minHz, maxHz) → { hz, clarity, rms }`, ported from the prototype with preallocated buffers -- AD-1
- [x] `src/core/pitch/note-math.ts`, `median.ts`, `frame.ts` -- `hzToMidi(hz, a4)`, `centsOf(midi)`, median ring buffer, `PitchFrame` type and a pure `makeFrame()` applying gate, clarity and `acceptHz` -- AD-3
- [x] `src/adapters/audio/pitch-worklet.ts` -- AudioWorkletProcessor that windows 2048 with hop 512, calls core, applies the median filter, timestamps the frame with `currentTime` minus half a window and the median delay, posts frames, and takes config messages -- AD-3
- [x] `src/adapters/audio/mic.ts` -- `openMic() → Result<MediaStream, AppError>` with the constraints; maps NotAllowed, NotFound, Overconstrained and missing API to codes -- AD-2, AD-12
- [x] `src/app/audio-engine/` -- singleton `engine`: `start()` (gesture), `resume()`, `configure()`, `pitch.subscribe()`, `state` (`idle | starting | running | needsGesture | error`), 10 s idle mic stop, diagnostics; plus a store bridge that derives `configure()` from settings -- AD-2
- [x] `src/core/errors.ts`, `src/content/i18n/{vi,en}.json` -- add `mic.denied`, `mic.nodevice`, `mic.unsupported`, `audio.context` with title and next text in the gentle-teacher voice -- AD-12
- [x] `src/test-fixtures/` + `scripts/gen-pitch-wav.mjs` -- deterministic synthetic WAVs (silence then tones) for Playwright -- spine Testing
- [x] `src/core/pitch/*.test.ts` -- the accuracy matrix rows; pitchy vs. McLeod comparison table printed and asserted (McLeod is kept unless pitchy has a lower max error) -- harness
- [x] `e2e/pitch-latency.spec.ts`, `playwright.config.ts` -- Chromium fake-mic WAV; drives the engine through a test page, asserts latency and accuracy rows -- harness
- [x] `eslint.config.js`, `scripts/lint-rules.test.ts` -- forbid `AudioContext`, `webkitAudioContext` and `navigator.mediaDevices` outside `src/app/audio-engine/**` and `src/adapters/audio/**`, and prove it -- AD-2
- [x] `.github/workflows/ci.yml`, `package.json` -- `npm run e2e` job (installs Chromium) -- CI
- [x] `src/features/dev-pitch/DevPitchScreen.tsx`, `src/app/router/routes.ts`, `src/App.tsx` -- hidden `#/dev/pitch` route (hideNav false, no nav item); readout per the Decisions; exposes the measured latency in a `data-testid` for Playwright -- human checkpoint

**Acceptance Criteria:**
- Given `npm run check` and `npm run e2e`, both pass in CI.
- Given features or other app modules, lint forbids touching the AudioContext or `getUserMedia` outside `app/audio-engine` and `adapters/audio`.
- Given the comparison run, the spec's Implementation Notes record the McLeod and pitchy max/mean cents error and the decision.
- Given a production build, the initial JS stays ≤ 250 KB gzip and the worklet is precached.

## Implementation Notes

- **McLeod vs. pitchy (2026-11-18):** `src/core/pitch/pitchy-comparison.test.ts`, 370 single 2048-sample windows (C4–C7 every semitone at 44.1 and 48 kHz; pure tones at 0/+17/−31/+44 c detune plus flute-like tones with harmonics 2–5 and 1 % noise):

  | Detector | Misses | Max \|cents\| | Mean \|cents\| |
  |---|---|---|---|
  | McLeod port | 0 | 0.51 | 0.025 |
  | pitchy 4.1.0 | 0 | 0.51 | 0.025 |

  **Decision: keep the McLeod port.** pitchy does not have a lower max error (identical figures: same NSDF + parabolic method), so it stays a devDependency used only by the harness test and never enters the app bundle.
- **E2E harness (local, Chromium headless, fake-mic WAV `onset-tones.wav`):** latency per onset 57–61 ms (limit 100); the five tones (A4, C5, G5, D6, A6) read at their true notes, median |cents| ≤ 0.06, max |cents| per segment ≤ 2.93.
- **Streaming pipeline in core:** windowing (2048/512), gate, clarity, `acceptHz`, 5-frame median, timestamps and the onset tag live in pure `core/pitch/pipeline.ts`; `adapters/audio/pitch-worklet.ts` only feeds it channel 0 with `currentFrame`. Vitest drives exactly what ships.
- **Octave rule:** the detector searches up to `sampleRate/4`, not just `acceptHz.max`, so a tone above the range is rejected as out of range instead of being folded down an octave into it.
- **Median:** a frame stays unvoiced if its own reading is unvoiced; a voiced centre takes the median of the voiced frames in the 5-window (even count → the middle value nearer the centre's own reading, never an average across an octave). Delay 2 hops, already subtracted from `t`.
- **Defaults until story 3:** `a4Hz` 440 and `acceptHz` = C4–C7 widened one octave each side (C3–C8), via `app/audio-engine/config-bridge.ts`; `gateRms` follows `Settings.noiseGateRms`.
- **Engine extras beyond the spec surface:** `engine.lastError`, `engine.subscribeState()`, `engine.config`, and `engine.timing()` (context time + baseLatency + track latency) used by the dev readout for the latency figure.
- **CSP:** unchanged; `script-src 'self'` covers `audioWorklet.addModule` of the same-origin chunk `assets/pitch-worklet-*.js`. `scripts/check-bundle.mjs` now fails if that chunk is not precached or lands in the initial JS.
- **Onset tag (debug):** armed when a hop's RMS reaches `gateRms`, re-armed when a hop's RMS falls below it; it marks the first sample ≥ gate in that hop or the one before (exact on clean input, at most two hops early on a noisy mic). The pipeline has `reset()`; the worklet resets on empty input and on a `reset` message the engine posts when the mic stops; `configure()` clears the median window.
- **Fixture:** `scripts/gen-pitch-wav.mjs` regenerates `src/test-fixtures/pitch/onset-tones.wav` (gitignored, deterministic) and the committed truth table `onset-tones.json` on every `npm run e2e`.

## Spec Change Log

## Review Triage Log

Review pass 1 (2026-11-18). Layers: blind, edge-case, verification-gap.

| # | Finding | Verdict | Route | Evidence |
|---|---------|---------|-------|----------|
| 1 | `connect()` catch stops the old stream; a new mic stays live if `createNode` throws | medium | patch | `stream = mic.value` is assigned after the throwing calls. |
| 2 | Track `ended` is not handled; the engine stays `running` on a dead mic | medium | patch | No `ended` listener in `engine.ts`. Unplugging is an everyday event. |
| 3 | `start()` fast path leaves the engine stuck in `error` after a failed `resume()` | medium | patch | `onContextState` ignores `error`, and the fast path never sets state. |
| 4 | `needsGesture` auto-recovery and `resume()` rejection are untested | medium | patch | Verification-gap (pre-verified). |
| 5 | `AbortError` / `InvalidStateError` map to `mic.denied` | medium | patch | The `default:` branch in `micErrorFrom`. Firefox raises AbortError for a busy device. |
| 6 | Onset armed by a single-sample peak vs. an RMS gate | medium | patch | On a real mic noise floor the onset sticks early, distorting the checkpoint latency figure. |
| 7 | Median and pipeline state are not reset on configure or input loss | low | patch | `configure()` swaps config only, and `reset()` is never called. A direct fix. |
| 8 | "Allocation-free" comments are wrong | low | patch | Per-hop frame objects and postMessage. A comment fix. |
| 9 | `centsOf` documents (−50, 50] but returns [−50, 50) | low | patch | `Math.round(x.5)` rounds up. |
| 10 | English "{cents} cent" | low | patch | Grammar; a direct correction. |
| 11 | Lint misses OfflineAudioContext, AudioWorkletNode, MediaRecorder, webkitGetUserMedia | low | patch | Adding names to the existing list. |
| 12 | DevPitchScreen state race; unbounded latencies list | low | patch | A direct replacement with `useSyncExternalStore` plus a cap. |
| 13 | e2e never checks onset times against the WAV truth table | medium | patch | A late connect would tag onsets mid-tone and pass with falsely low latency. |
| 14 | Settings → engine bridge wiring is untested | medium | defer | Verification-gap disposition. No UI changes the gate until the settings story. |
| 15 | Tones below `acceptHz` (mains hum) may be reported an octave up | maybe-false | defer | `maxLag` is sized to `acceptHz.min`. Settle with a 60/100 Hz harmonic test. |
| 16 | NSDF cost O(N·maxLag) in one `process()` call could cause dropouts on low-end phones | maybe-false | defer | Settle at the human checkpoint on iPad and phone, or with a timing benchmark. |
| 17 | DC offset could keep the NSDF positive and suppress detection | maybe-false | defer | Settle with a test adding DC to a tone; the fix is mean subtraction. |
| 18 | A closed context is never handled | low | reject | The engine never closes the context, and browsers do not close it on their own. |
| 19 | `gateRms` ≤ 0 / NaN and `a4Hz` ≤ 0 are not validated | low | reject | No UI or writer can set these yet. |
| 20 | Segment split flake and the unclosed last segment on the dev page | low | reject | e2e passed on 4 of 4 runs. Dev-only harness. |
| 21 | Generated JSON fixture is committed; the generator duplicates test-signals | low | reject | The generator is deterministic, so the output is identical. |
| 22 | e2e `retries: 1` on a perf gate | low | reject | A retry still requires a fully passing run, and it protects against CI noise. |
| 23 | Debug `onsetT` and the hidden route ship to production | false | reject | The hidden route was the human's decision; `onsetT` is a few bytes per frame. |
| 24 | Bridge subscription leaks under HMR | low | reject | Dev-only HMR artefact. |
| 25 | `?worker&url` may not load in `vite dev` | low | reject | The human tests via preview deploy (production build), which e2e covers. |

## Design Notes

- **Latency truth:** the worklet tags the first above-gate sample's context time (`onsetT`) in a debug field of the frame. On the main thread, the harness records `ctx.currentTime` in the rAF callback that first draws a voiced frame. Latency = display − onset + `baseLatency` + mic `track.getSettings().latency` (0 if absent). This avoids needing to know when the WAV starts.
- **Worklet loading:** `import url from './pitch-worklet.ts?worker&url'`, then `ctx.audioWorklet.addModule(url)`. Vite bundles the core imports into the worklet chunk.

## Verification

**Commands:**
- `npm run check` -- expected: all stages pass, including the new pitch tests
- `npm run e2e` -- expected: latency < 100 ms, and accuracy ≤ 5c on the WAV tones

**Manual checks (if no CLI):**
- Human checkpoint: blow a real sáo trúc into the mic via the chosen readout and confirm stable notes and cents.
