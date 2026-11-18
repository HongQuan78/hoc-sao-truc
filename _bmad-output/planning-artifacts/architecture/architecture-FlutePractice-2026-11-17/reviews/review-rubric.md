---
type: architecture-review
target: ../ARCHITECTURE-SPINE.md
spec: ../../../../specs/spec-flutepractice/SPEC.md
companions_read: [pitch-and-scoring.md, data-model.md, stack.md, stories.yaml, DESIGN.md (feedback quartet), EXPERIENCE.md (IA, components, state patterns)]
method: rubric (checklist review)
date: 2026-11-17
verdict: revise-before-build
---

# Rubric Review — FlutePractice MVP Architecture Spine

## Verdict

The spine is strong on its paradigm and audio and runtime invariants (AD-1, AD-2, AD-3, AD-6, AD-7 are well aimed), and it maps all 14 capabilities. However, it **leaves the most important cross-story seam undefined**: how a MusicXML note becomes an `ExpectedNote`, and how that note is matched back to the rendered sheet, cursor, bars and loop. Its **operational envelope is incomplete**: service-worker updates and schema-version skew, storage durability, and device testing over HTTPS before story 16. Several data sources of truth are duplicated in the companion data model, and the spine inherits that duplication instead of settling it. Fix the 2 critical and 9 high findings before story 1 starts. The medium and low items can be folded in at the same time.

## Checklist scorecard

| Checklist item | Result | Notes |
| --- | --- | --- |
| Fixes the real divergence points for the level below, misses none | **Partial** | Missing: ExpectedNote derivation and score-to-render identity (C1), transpose semantics (H2), a home for practice orchestration (H1), the pitch-config path (H4), the hint-to-lesson contract (H7), the fingering-chart schema (M4) |
| Every AD Rule is enforceable and prevents its divergence | **Partial** | AD-1 and AD-11 depend on lint, which TS 7.0.2 currently breaks (H6). AD-6's "1:1" contradicts DESIGN.md (M1). AD-7's latency rule covers one of three latency sources (H5). AD-8's last sentence can't be enforced (L1). AD-10 as worded forbids service-worker updates (C2) |
| Nothing under Deferred lets two units diverge | **Fail (two items)** | Deferring the hosting decision to story 16 also leaves routing mode, base path, HTTPS device testing and CI open (H9, M8). The "Router … choose freely in story 1" item leaves "hash or history" open while it depends on the host |
| Named tech is current | **Pass, one caveat** | Every pinned version matches the npm `latest` tag as of 2026-11-17. Caveat: TypeScript 7.0.x has no stable programmatic API yet, which breaks typescript-eslint (H6). @tonejs/midi was last published in 2022 (L3) |
| Covers CAP-1..14 | **Pass** | Every CAP has a home and governing ADs. A few map rows are incomplete (L7) |
| Altitude dimensions decided, deferred or open, especially the operational envelope | **Fail** | Undecided or unmentioned: the service-worker update policy, schema and app version skew, storage persistence and eviction, dev HTTPS for mic testing on devices, environments (a "preview deploy" is drawn but never defined), operations and diagnostics without telemetry, data backup and export, and a performance budget (C2, H8, H9, M7, L5) |

---

## Critical

### C1 — ExpectedNote derivation and score-to-render identity are undefined

**Where:** AD-5, AD-7, Structural Seed; consumed by stories 5, 6, 7, 8, 9, 10 and 14.

**Problem:** AD-5 correctly forbids reading `ExpectedNote` from OSMD's graphical model. But the spine never says (a) how `core/musicxml` turns MusicXML into the expected sequence, or (b) how an `ExpectedNote` is matched back to the rendered note. That match is needed for live colouring (CAP-8/9), tap-to-jump and cursor sync (CAP-7), the "Vì sao?" tap target (CAP-11) and the most-missed-bar thumbnails and drill loop (CAP-10). Each story will otherwise make its own call on:

- **Repeats and voltas:** does the parser unroll them? OSMD's cursor and the parser must agree, or note indices drift after the first repeat sign.
- **Ties:** one ExpectedNote or two? Scoring a tied note as two notes produces false "missed" results.
- **Grace notes, chords and multiple voices or parts:** which voice is "the melody"? Imported MuseScore files often have two voices or a piano part.
- **Rests and pickup bars:** what does "bar N" mean in "Luyện lại ô nhịp N"? MusicXML `measure@number` (the pickup is often "0", or an implicit measure) and the 0-based measure index differ. The A–B loop (beats) needs a conversion from bar to beat range.
- **Matching key:** an array index is fragile. The renderer adapter needs a key it can compute on its own.

Two independently built stories (6/7 on OSMD, and 8/9 on core parsing) are almost certain to diverge here. This is the main seam of the product.

**Suggested fix:** Add **AD-13 — ExpectedNote derivation and NoteKey**:

- `core/musicxml` derives ExpectedNote from **the first part, voice 1 (top note of chords)**. Ties are merged into one note, grace notes and rests are skipped, and **repeats are unrolled** (or explicitly not unrolled; pick one and state it).
- Each ExpectedNote carries `measureIndex` (0-based, internal), `measureLabel` (MusicXML `number`, for display), `beatInMeasure`, `startBeat` and `durationBeat` (both after unrolling), and a `passIndex` for repeated passes.
- `NoteKey = ${measureIndex}:${beatInMeasure}:${passIndex}` is the only join key. `adapters/score/osmd-renderer` must expose `keyAt(graphicalNote)` and `elementFor(key)`, computed from OSMD's source measure index and timestamp, never from array order.
- Bars in UI copy use `measureLabel`. `app/transport.loopBars(fromIdx, toIdx)` converts a measure range to a beat range.
- Add a golden-file test fixture set (ties, repeat with volta, pickup bar, two voices) in `core/` that both the parser and the renderer-mapping tests must pass.

### C2 — No service-worker update policy or version-skew strategy, and AD-10's wording forbids updates

**Where:** AD-8, AD-10, Deferred, CAP-14; touched by stories 1, 5, 7, 12, 13 and 16, and by every story that adds a Dexie version or precached asset.

**Problem:**

1. AD-10 says "after install the app makes no network requests". A service worker *must* fetch from its own origin to detect and install updates, so taken literally the rule forbids shipping fixes. Developers will either ignore the rule or block updates.
2. No update policy is chosen (vite-plugin-pwa `registerType: 'autoUpdate'` vs `'prompt'`). An auto-update that reloads mid-practice destroys an in-progress Tempo run. A "prompt" needs UI copy (AD-11), a place in EXPERIENCE.md, and a store.
3. **Schema skew:** AD-8 adds Dexie `version(n).upgrade()` steps. When an old tab is open, a new deploy's upgrade is blocked or the old tab gets `versionchange`. If no one owns `db.on('versionchange')` and `on('blocked')`, the upgrade fails or the tab breaks. Each story that bumps the schema will deal with this differently, or not at all.
4. **Content versioning:** AD-9 says "replacing a file changes behaviour". Under a precaching service worker, that only happens after the service worker updates. The spine doesn't say how a content `schemaVersion` bump relates to the app version.

**Suggested fix:** Amend AD-10 and add an operational rule (or a new AD-14 "Release and update"):

- Change AD-10's Rule to: "No requests to any origin other than the app's own. Same-origin requests are limited to service-worker precache and update checks. No analytics, telemetry or third-party scripts."
- Decide `registerType: 'prompt'`. `app/pwa` owns `useRegisterSW`. The update banner is suppressed while `session.status === 'running'` and shown on Library, Tuner, Theory or Settings with an i18n key such as `app.update.ready`. Add a matching State Patterns row to EXPERIENCE.md.
- `adapters/storage/db.ts` owns `db.on('versionchange', () => { db.close(); notify reload })` and `on('blocked')`. Upgrade steps must be additive and idempotent, and each one has a Vitest migration test that opens a fixture DB at version n−1.
- Content files are precached and versioned with the build. A content `schemaVersion` the loader can't read is an `AppError` with a code, not a crash.

---

## High

### H1 — No home for practice orchestration (the "scoring adapter"), so lessons can't reuse Wait-mode logic without breaking the layer rules

**Where:** AD-6, AD-7, Structural Seed, the layer table. Stories 8, 10, 12 and 14.

**Problem:** AD-7 says the latency offset is applied "in the scoring adapter", and the data-flow diagram shows a "scoring adapter". The Structural Seed has no such module (`adapters/` holds audio, score and storage only), and the capability map puts CAP-8/9 in `features/song`. The stateful loop that subscribes to frames, windows them per target, runs a hold timer, calls `evaluateHeld`/`evaluateTimed`, advances the cursor and writes NoteResults will therefore be built inside `features/song`. Lesson "Thổi thử" (EXPERIENCE.md: "Reuses Tuner detection and Wait-mode rules") lives in `features/theory`, which may not import `features/song`. Story 12 will copy the loop, which is exactly the Wait-vs-lesson divergence AD-6 was written to prevent. "Gõ nhịp" tap evaluation (±100 ms, relaxed at slow tempo) has the same problem with Tempo-mode on-time rules.

**Suggested fix:** Name it in the spine: `app/practice/` holds `createHeldSession(target, cfg)` (Wait mode and Thổi thử), `createTimedSession(expected, transport, cfg)` (Tempo mode) and `createTapSession(beats, transport, cfg)` (Gõ nhịp). This is the *only* place frames meet expected notes and the only place latency is applied. Add `evaluateTap(tapTimes, beatTimes, cfg)` to `core/scoring` so Tempo on-time and Gõ nhịp share one threshold. Update the AD-7 wording, the seed tree, the data-flow diagram, and the CAP-8, CAP-9 and CAP-12 rows.

### H2 — Transpose semantics are ambiguous across written, sounding and displayed pitch

**Where:** AD-4, AD-5, CAP-5, CAP-6, CAP-8. Stories 5, 6 and 8.

**Problem:** AD-4 says "sounding = written + `score.transpose`" and "compare at sounding pitch". It doesn't say: (a) whether accepting the CAP-5 transpose offer sets `score.transpose` or rewrites `musicXml`; (b) whether the sheet *renders* the transposed notes (it must, or the learner reads notes they shouldn't play); (c) which MIDI value `naming()` receives for the label under each note (written or sounding); (d) whether the cached ExpectedNote holds written or sounding MIDI; and (e) what happens to the cache and history when transpose changes after import. Story 5 (transpose offer), story 6 (labels) and story 8 (scoring) can each make a different, individually reasonable choice, and the result is labels that disagree with scoring by a whole step.

**Suggested fix:** Extend AD-4 or AD-5. "`score.transpose` (semitones) is applied at render time to a copy of the MusicXML via `core/musicxml.transpose()`, before lyric injection. The sheet, labels, fingering and ExpectedNote all use the **transposed (sounding) pitch**. The stored `musicXml` is never rewritten. The ExpectedNote cache is keyed by `(scoreId, transpose, parserVersion)`. A PracticeSession records the `transpose` it ran with." If the team prefers to rewrite the MusicXML on accept, state that instead and drop `transpose` from the comparison rule. Either choice is fine, as long as only one exists.

### H3 — Duplicate sources of truth for A4, naming style, range and the active profile

**Where:** AD-4, AD-8, data-model.md. Stories 3, 4, 5, 6 and 15.

**Problem:** data-model.md puts "note-naming style" on **InstrumentProfile** *and* "naming options" on **Settings**. It puts `f_A4` on InstrumentProfile, while CAP-13 lists A4 as a setting and the Tuner (story 3) has its own A4 selector. The "low–high note range" is stored on the profile, while the fingering chart (AD-9) also implies a range. Nothing records which profile is active. AD-4's signature `naming(midi, profile, settings)` passes both and preserves the ambiguity. Story 3 (Tuner A4 selector), story 4 (calibration), story 5 (range check) and story 15 (naming) will pick different owners.

**Suggested fix:** Add a "Single owner" table to AD-8:

- `f_A4`: InstrumentProfile only. The Tuner selector and calibration write to the active profile.
- Naming options: Settings only. Remove the field from the profile in data-model.md.
- Range: derived from the fingering chart for (tông, holes) via `core/music.rangeOf(profile)`. Never stored, or stored only as a cache.
- `activeProfileId`: on Settings.

Change the signature to `naming(midi, namingSettings, chart?)`. Raise the data-model.md edit as a spec change.

### H4 — No defined path from settings into the pitch worklet, and the range filter can hide octave errors

**Where:** AD-2, AD-3, pitch-and-scoring.md step 4. Stories 2, 3, 4, 8 and 15.

**Problem:** The worklet needs A4, the RMS gate threshold (user-adjustable, CAP-13) and the accepted frequency range. The spine defines `engine.pitch.subscribe` but no way to configure the engine, so story 3 (Tuner A4), story 4 (calibration) and story 15 (noise gate) will each find their own way to post messages to the worklet. AD-3 also doesn't say whether `PitchFrame.midi` already includes A4. Separately, pitch-and-scoring.md accepts only frequencies "within the selected flute's range". An overblown top-register note, which is the main case for octave errors in CAP-8, lies above that range and would be dropped as silence, so the separate octave-error category, a required feature, could never fire for those notes.

**Suggested fix:** Add to AD-2 and AD-3: "`engine.configure({ a4Hz, gateRms, acceptHz: [lo, hi] })` is the only way to set pitch parameters. `app` derives it from the settings and profile stores and calls it on change. `PitchFrame.midi` is computed with the current `a4Hz`, and consumers never reapply A4. `acceptHz` is the flute range **widened by one octave on each side** so octave errors stay detectable." Add a story 2 harness test: a tone one octave above the top note yields a frame, not null.

### H5 — The latency model covers one source of three, and the tap calibration measures the wrong path

**Where:** AD-7, pitch-and-scoring.md Edge handling, CAP-9, CAP-13, the Gõ nhịp exercise. Stories 10 and 12.

**Problem:** AD-7 compensates only the "calibrated latency offset". pitch-and-scoring.md also requires `baseLatency` and `outputLatency`. Mic input latency, worklet buffering (a 2048-sample window is about 43 ms, so the detected onset lags the true one) and the median filter delay (2–3 hops) are separate again. Tap-along calibration measures output plus human tap latency, which applies to Gõ nhịp but not to blow-to-mic onset. Without a defined model, story 10 may add `outputLatency` on top of a tap offset that already includes it, and story 12 may compensate nothing.

**Suggested fix:** Define in AD-7: `LatencyModel = { outputSec: ctx.outputLatency + ctx.baseLatency, analysisSec: (window/2 + medianDelay·hop)/sampleRate, userTapOffsetMs }`. The rules: **mic onset alignment** uses `outputSec + analysisSec` (the learner plays along with what they hear). **Tap alignment** uses `userTapOffsetMs` only. Both are computed in `core/timing` and applied only in `app/practice` (H1). Story 10's harness checks a synthetic onset against a known beat within the 100 ms window.

### H6 — TypeScript 7.0.2 breaks the lint that enforces AD-1 and AD-11

**Where:** Stack, AD-1 ("enforced by a lint rule"), AD-11 ("Components contain no string literals").

**Problem:** TypeScript 7.0 (the native Go compiler, GA July 2026) has no stable programmatic API yet; one is expected in 7.1. typescript-eslint, which every ESLint TS setup uses for parsing even without type information, can't load it, and reports describe ESLint crashing on startup. The two most important enforcement mechanisms in the spine, the import-boundary rule and the no-JSX-literals rule, therefore can't run with the stack as pinned. The pin is current; the problem is that it can't run the lint.

**Suggested fix:** In the Stack table, pin `typescript` at **6.0.x** under the `typescript` name (used by ESLint, typescript-eslint and the editor) and optionally add the native compiler (`@typescript/native-preview` or `typescript@7` under an alias) for `tsc --noEmit` speed. Alternatively, name a non-typescript-eslint enforcement path (for example Oxlint or Biome with an import-restriction rule plus a custom no-literal rule) and state it in AD-1. Either way, name the concrete rules: e.g. `eslint-plugin-boundaries` or `import/no-restricted-paths` for AD-1, and `react/jsx-no-literals` or `i18next/no-literal-string` for AD-11. Re-check when TS 7.1 ships.

### H7 — No contract between "Vì sao?" hints, tips and lessons (stable lesson IDs and topics), and lesson text vs the i18n catalog is undefined

**Where:** AD-9, AD-11, CAP-11, CAP-12. Stories 12, 13 and 14.

**Problem:** Story 14 must deep-link from a note error ("wrong note Mi vs Fa", "low on-time score", "out-of-range transpose") to "the matching lesson". The lessons are written in stories 12 and 13. Nothing fixes stable lesson IDs, a topic or tag vocabulary that hints can resolve, or where the "one tip" text lives (AD-9 lists fingering, songs, lessons and i18n, but not tips or hint rules). It also isn't fixed whether lesson prose sits inline in lesson files (per language) or as keys in `content/i18n`. AD-11's `{address}` param has to reach lesson text too. Three stories will build three conventions, and links will break when content changes.

**Suggested fix:** Extend AD-9:

- Lesson IDs are stable slugs (`staff-mi-fa-sol`), never renamed. The route is `/lesson/:slug`.
- Each lesson declares `topics: Topic[]` from a closed `Topic` union in `core/schemas` (`staff-reading`, `octave`, `rhythm-counting`, `tong`, …).
- `content/hints.json` maps `(NoteState, context) → { tipKey, topic }`. The hint resolves `topic` to the first lesson that declares it.
- All lesson and tip prose lives in `content/i18n/{vi,en}` under `lesson.<slug>.*` and `hint.*`, using `{address}`. Lesson files hold structure and keys only.
- A content-validation unit test fails if any hint topic resolves to no lesson.

### H8 — Storage durability is not addressed: browser eviction can erase the library and history

**Where:** AD-8, CAP-3 ("survives a reload"), CAP-10, CAP-14. Operational envelope.

**Problem:** IndexedDB is "best-effort" storage. Safari (iOS and macOS, a named target platform) deletes all script-writable storage for sites that haven't been used for 7 days, unless the PWA is installed to the home screen. Other browsers evict under storage pressure. For a weekly hobby learner who doesn't install the app, imported songs, profiles, calibration and practice history can silently disappear. No accounts or backend exist to recover them. The spine says nothing about this.

**Suggested fix:** Add to AD-8: "On the first import or the first finished session, call `navigator.storage.persist()` once and record the result in Settings. Show `storage.persist.denied` guidance (install as an app) when it returns false." Add an Open Question, or a small MVP item, for **JSON export and import of the library and history** (the repositories make it cheap). Add an EXPERIENCE.md state for "data was cleared". Story 16 should include an "install to home screen on iPad" step.

### H9 — Hosting, dev HTTPS and routing mode are deferred too late, and the deferral lets stories diverge

**Where:** Deferred ("Hosting provider and CI … decide before story 16"), the Routing convention ("Hash or history"), the deployment diagram.

**Problem:**

- `getUserMedia` needs a secure context. `vite dev` on `localhost` works only on the dev machine. Story 2's done checkpoint ("the human tests on a real sáo trúc") and pitch-and-scoring.md ("test on iPhone and iPad early") need the app served over **HTTPS on a LAN or a preview URL** in week one, not at story 16.
- History routing needs an SPA fallback on the host *and* a matching service-worker `navigateFallback`. Some hosts serve from a subpath (base path), which changes the service-worker scope, the manifest `start_url` and the router basename. Story 1 chooses the router while the host is unknown, so story 1 and story 16 can conflict, and "Học thêm" deep links can break offline.
- The deployment diagram draws a "preview deploy" environment that nothing defines.

**Suggested fix:**

- **Decide hash routing now** (works on any static host, under any base path, and offline without fallback config), or decide the host now and pick history routing with its fallback.
- Add to Consistency Conventions: "Dev mic testing uses `vite --host` with `@vitejs/plugin-basic-ssl` (or mkcert)."
- Move "choose static host and preview deploys" to **story 1 or 2**. Define two environments: `preview` (one per branch, HTTPS) and `production` (HTTPS, immutable hashed assets, `sw.js` and `index.html` served `no-cache`).

---

## Medium

### M1 — AD-6's "1:1 mapping" contradicts the DESIGN.md quartet, and NoteState lacks the data the chips need

AD-6 defines **five** states, while DESIGN.md defines a **quartet** where `wrong` and `missed` share one colour and glyph ("sai / bỏ lỡ"). The octave chip needs a direction (↑8 / ↓8) and the off-pitch chip shows signed cents ("∿ Phô +18c"), and `NoteState` carries neither. **Fix:** reword AD-6 so that "`NoteState` (5 values) maps to the 4 DESIGN.md feedback styles through a single `ui/feedback-style.ts` table". Define `NoteEvaluation = { state, cents?: number, octaveDir?: 1 | -1, onsetMs?: number }` as the evaluator output, and persist it as NoteResult.

### M2 — Starter-song identity across content updates is undefined

Starter songs are content (AD-9) but appear in the Library and get PracticeSessions keyed by `scoreId` (UUID per AD-8). If story 5 copies them into Dexie with random UUIDs, then replacing the content file (AD-9's stated goal) won't update them and can duplicate them on re-seed. If they are read live, the Score repository must merge two sources. **Fix:** "Starter songs keep a stable content ID (`starter:ly-cay-da`) as their `Score.id`. They are seeded or upserted by ID when the content version changes, keeping user history." Do the same for `LessonProgress`: clamp `currentStep` when a lesson's step count changes.

### M3 — The ExpectedNote cache and NoteResult history aren't protected against parser or transpose changes

NoteResult references a "note index". If the parser rules change (C1) or the transpose changes (H2), cached indices shift and old sessions' most-missed bars point at the wrong bars. **Fix:** key the cache by `(scoreId, transpose, parserVersion)` and rebuild it on mismatch. NoteResult stores `noteKey`, `measureIndex` and `expectedMidi` as a snapshot, so history doesn't depend on re-parsing.

### M4 — The fingering-chart schema isn't fixed, but four stories and a future external chart depend on it

AD-9 requires a swappable chart "per tông × hole count" but doesn't define its shape. Stories 4, 6, 12 and 14 (the diagram, fingering names, the played-vs-target comparison, Thổi thử targets) all read it, and the real chart from Hong Quan must drop in with no code change. That only works if the schema can express it on the first attempt. **Fix:** define it in `core/schemas` now: `{ schemaVersion, tong, holes: 6|10, entries: [{ midi /* sounding */, holes: ('closed'|'open'|'half')[], register: 'low'|'mid'|'high', nameKey, alt?: boolean }] }`. State that range is derived from it (H3) and that lookups are by sounding MIDI. Ask Hong Quan to check the schema early.

### M5 — Some ScoringConfig parameters are missing

The one-config rule is good, but these values are unspecified, so each story will make up its own: (a) the Wait-mode and Thổi thử **minimum hold** before "correct" (pitch-and-scoring.md's ">70% of duration" doesn't apply to untimed notes); (b) the on-time **relaxation function** ("relaxed at slower tempos"); (c) the Tuner's green, amber and red zone limits (±10 / ±25c), which should come from the same source as the scoring intonation bands. **Fix:** list every `ScoringConfig` field and default in AD-6 (for example `heldMinMs: 300`, `onTimeMs(tempoPct) = max(100, 100·100/tempoPct)`, `zones: {good: 10, ok: 25}`), and mark the provisional ones for the story 2 or story 8 checkpoints to tune.

### M6 — The AD-10 precache envelope isn't sized and contradicts EXPERIENCE.md

vite-plugin-pwa's default `globPatterns` exclude audio, and Workbox skips files over 2 MiB by default. Flute samples, OSMD (a large bundle) and fonts need explicit config, and a total precache budget matters on phones. EXPERIENCE.md's Offline row ("'Tải bài mẫu' is disabled if it hasn't been cached") implies lazily downloaded starter songs, which AD-10 rules out. **Fix:** state a precache budget (for example ≤ 15 MB), sample formats (one compressed format with a fallback, e.g. `.m4a` and `.ogg`), and explicit `globPatterns` and `maximumFileSizeToCacheInBytes`. Either precache all starter songs (and remove the EXPERIENCE.md row) or allow same-origin runtime caching for them (and say so in AD-10).

### M7 — No operations or diagnostics model when telemetry is forbidden

AD-10 correctly bans telemetry. But with no backend and no telemetry, nothing tells the team about failures (for example iPad AudioWorklet or mic failures) in the field. **Fix:** record a decision under Deferred or a new "Operations" section: "No remote error reporting. A top-level React error boundary shows an i18n error with 'Copy diagnostics' (app version, UA, AudioContext sampleRate, base and output latency, last 20 AppError codes, kept in memory only). Support goes through the Facebook group or by email." This keeps the privacy constraint and makes bug reports usable.

### M8 — Deferring CI leaves AD-1 and AD-11 unenforced for 15 stories

"Enforced by a lint rule" means little if nothing runs the rule before merge. The project isn't a git repo yet. **Fix:** put "git init plus a minimal CI (typecheck, lint, Vitest, build) on every push" in story 1 and keep only the *host provider* deferred. Without CI, add at least a pre-commit hook.

---

## Low

### L1 — AD-8's last sentence can't be enforced and contradicts Settings

"Records are never hard-coupled to device-specific values" can't be checked, and Settings deliberately stores a device-specific latency offset and noise gate. **Fix:** replace it with "Device-specific values (latency offset, noise gate) live in Settings under `device.*` and are excluded from future sync."

### L2 — AD-12 doesn't name the owner of `ErrorCode`

Without one registry file, each story will declare its own codes. **Fix:** "`ErrorCode` is a string-literal union in `core/errors.ts`. Adding a code requires an i18n key `error.<code>.title|next` (enforced by a unit test that checks every code against the catalog)." Also clarify that React render errors are caught by the error boundary (M7), since "nothing thrown across a layer boundary" doesn't cover React.

### L3 — Dependency health

`@tonejs/midi` 2.0.28 was last published in April 2022, and `pitchy` 4.1.0 in January 2024. Both are current but unmaintained. The risk is low because both sit behind adapters and pitchy is optional. **Fix:** note in the Stack table that both are isolated behind `adapters/score/midi-to-musicxml` and `adapters/audio/pitch-worklet`, so either can be replaced without touching anything else.

### L4 — iOS audio-session behaviour isn't in AD-2

With the mic active, iOS switches to play-and-record, which can route playback to the receiver at low volume. The AudioContext can also enter an `interrupted` state (phone call, app switch). **Fix:** add to AD-2: "The engine sets `navigator.audioSession.type = 'play-and-record'` where supported, listens for `statechange`, and resumes on the next user gesture with an i18n prompt."

### L5 — No performance budget

The Constraints call for 60 fps and less than 100 ms latency, but there is no load or bundle budget, and OSMD plus Tone.js are heavy for phones. **Fix:** "Route-level code splitting: OSMD and Tone.js load only on `/song/*` and `/lesson/*`. The initial JS for Library and Tuner is ≤ 250 KB gzip."

### L6 — The deployment diagram shows an undefined environment

"Preview deploy" appears with no definition (see H9). **Fix:** define it or remove it from the diagram.

### L7 — Some Capability → Architecture rows are incomplete

- CAP-4 omits `features/library` (the track-pick and quantisation-preview UI).
- CAP-11 omits `content/` (tips and hint mapping, H7) and AD-11.
- CAP-12 omits `app/audioEngine` and `core/scoring` and AD-2/AD-3 (Thổi thử), and `app/transport` (Gõ nhịp, Nghe & nhận).
- CAP-14 omits AD-8 (persistence, H8) and the update policy (C2).

**Fix:** update the rows when H1, H7 and C2 land.

---

## What is good (keep)

- The paradigm and layer table are clear and suited to the problem. Keeping music logic pure in `core/` with Vitest on synthetic tones is the right way to handle the tuner's technical risk.
- AD-2 (one AudioContext, gesture-gated, DSP filters off, subscriber-counted mic) and AD-3 (frames kept out of React, a typed `PitchFrame`) prevent the most common Web Audio PWA failures.
- AD-4 (MIDI number as identity, names derived at render time) prevents the tông Rê/Đô and naming-toggle bugs.
- AD-6 puts every grading rule in one evaluator, one config and one vocabulary.
- AD-9 makes the fingering chart and lessons swappable, which directly serves the two biggest content open questions.
- All 14 stack pins match the npm `latest` versions as of 2026-11-17.

## Sources consulted for tech currency

- `npm view <pkg> version` for all 14 stack entries, run 2026-11-17. All matched the pins.
- `npm view @tonejs/midi time.modified` (2022-04-07) and `npm view pitchy time.modified` (2024-01-04).
- `npm view vite-plugin-pwa peerDependencies`: supports Vite ^8.
- [Announcing TypeScript 7.0](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/), [InfoQ: TypeScript 7 released](https://infoq.com/news/2026/08/typescript-7-released/), and [TypeScript 7.0 migration readiness (ESLint blockers)](https://ecorpit.com/typescript-7-migration-readiness-eslint-astro-blockers-2026/). These report no stable API in 7.0 and typescript-eslint blocked until 7.1.
