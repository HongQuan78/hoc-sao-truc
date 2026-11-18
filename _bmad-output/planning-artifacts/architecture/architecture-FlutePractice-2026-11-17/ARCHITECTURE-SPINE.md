---
name: 'FlutePractice MVP'
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: 'Functional core, imperative shell (hexagonal: ports & adapters)'
scope: 'Browser-only PWA delivering SPEC-flutepractice CAP-1..CAP-14'
status: final
created: '2026-11-17'
updated: '2026-11-17'
binds: [CAP-1, CAP-2, CAP-3, CAP-4, CAP-5, CAP-6, CAP-7, CAP-8, CAP-9, CAP-10, CAP-11, CAP-12, CAP-13, CAP-14]
sources:
  - ../../../specs/spec-flutepractice/SPEC.md
companions:
  - ../../../specs/spec-flutepractice/pitch-and-scoring.md
  - ../../../specs/spec-flutepractice/data-model.md
  - ../ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md
  - ../ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md
---

# Architecture Spine — FlutePractice MVP

## Design Paradigm

**Functional core, imperative shell.** All music, pitch, timing and scoring logic is pure TypeScript in `core/`. Browser APIs (Web Audio, IndexedDB, OSMD, Tone.js, service worker) sit behind ports in `adapters/`. `app/` holds the stateful orchestration: the audio engine, transport, practice sessions and stores. Screens in `features/` compose these.

| Layer | Directory | May import |
| --- | --- | --- |
| Core (pure) | `src/core/` | nothing outside `core/` |
| Adapters | `src/adapters/` | `core/` |
| App (engine, transport, practice, sheet, stores, router, i18n, pwa) | `src/app/` | `core/`, `adapters/`, `content/` |
| UI kit (Gió Trúc tokens, shared components) | `src/ui/` | `core/` types only |
| Features (screens) | `src/features/<name>/` | `core/`, `app/`, `ui/` — never another feature, never `adapters/` |
| Content (data files) | `src/content/` | none (data only) |

```mermaid
graph TD
  F[features/*] --> APP[app]
  F --> UI[ui]
  F --> CORE[core]
  APP --> AD[adapters]
  APP --> CORE
  APP --> CONTENT[content]
  AD --> CORE
  UI --> CORE
```

## Invariants & Rules

### AD-1 — Pure core owns all music logic; layers are lint-enforced

- **Binds:** all
- **Prevents:** note naming, cent maths, scoring or metrics being re-implemented, slightly differently, in Tuner, Song and Lessons.
- **Rule:** These live only in `core/`: pitch→note/cents conversion, note naming, range, transposition, MusicXML→ExpectedNote parsing, note/tap evaluation, metrics, timing alignment, schemas and error codes. `core/` has no imports from DOM, Web Audio, Dexie, OSMD, Tone.js or React. The layer table is enforced in CI from story 1 by `eslint-plugin-boundaries`.

### AD-2 — One AudioEngine, one AudioContext, one config path

- **Binds:** CAP-1, CAP-2, CAP-7, CAP-8, CAP-9, CAP-12, CAP-13
- **Prevents:**
  - each screen opening its own mic or AudioContext (iOS failures, mic and playback on different clocks)
  - stories pushing settings into the worklet in their own ways
- **Rule:**
  - **Ownership:** `app/audioEngine` is the only owner of the AudioContext, the mic `MediaStream` and the pitch AudioWorklet.
  - **Context creation:** the context is created or resumed only inside a user-gesture handler. `Tone.setContext(ctx)` is called immediately after creation, before any other Tone code runs.
  - **Mic:** opens with echoCancellation, noiseSuppression and autoGainControl `false`. Where supported, `navigator.audioSession.type = 'play-and-record'`.
  - **Interruptions:** on `statechange` to `interrupted` or `suspended`, the engine prompts (i18n) and resumes on the next gesture.
  - **Config:** pitch parameters change only through `engine.configure({ a4Hz, gateRms, acceptHz })`, which `app/` derives from the settings and profile stores. Features never configure the engine.
  - **Consumers:** they call `engine.pitch.subscribe(fn) → unsubscribe`. The mic track stops 10 s after the last unsubscribe.

### AD-3 — PitchFrame contract, outside React state

- **Binds:** CAP-2, CAP-8, CAP-9, CAP-11, CAP-12
- **Prevents:**
  - consumers disagreeing on the meaning or timing of a frame
  - around 90 Hz of updates going through React or Zustand
  - octave errors being filtered out as silence
- **Rule:**
  - **Shape:** the worklet emits `PitchFrame = { t, hz: number | null, midi: number | null /* fractional, computed with current a4Hz */, clarity, rms }` after the gate, clarity filter and median filter (`pitch-and-scoring.md`). Consumers never reapply A4.
  - **Timestamp:** `t` is the estimated AudioContext time of the sound at the centre of the analysis window, with the median-filter delay already subtracted in the worklet.
  - **Range:** `acceptHz` is the flute's range (from the chart, AD-4) widened by one octave on each side.
  - **Delivery:** frames reach consumers only through the subscription. UI reads them into refs and draws on `requestAnimationFrame`. Only low-rate derived facts enter stores.

### AD-4 — Numeric pitch identity, single owners, derived names

- **Binds:** CAP-1, CAP-2, CAP-5, CAP-6, CAP-11, CAP-12, CAP-13
- **Prevents:**
  - stale labels after a settings change
  - two places storing A4, naming style, range or the active profile
  - Vietnamese strings hard-coded in core
- **Rule:**
  - **Identity:** notes are identified by MIDI number, plus cents where measured.
  - **Single owners:**
    - `f_A4` → `InstrumentProfile`. The Tuner selector and calibration write to the active profile.
    - Naming options → `Settings` only.
    - Active profile → `Settings.activeProfileId`.
    - Range → derived from the fingering chart for (tông, holes) by `core/music.rangeOf()`, never stored.
  - **Names:** `core/naming(midi, namingSettings, chart)` returns `{ key, params }` tokens that the UI renders through `t()`. Display strings are never persisted.

### AD-5 — MusicXML is the single score representation; transpose is derived

- **Binds:** CAP-3, CAP-4, CAP-5, CAP-6, CAP-7, CAP-8, CAP-9
- **Prevents:**
  - MIDI and MusicXML taking separate code paths
  - transposition being applied twice, or labels disagreeing with scoring
  - the scorer depending on renderer internals
- **Rule:**
  - **Storage:** `Score.musicXml` stores the imported score as normalised, uncompressed MusicXML. `.mxl` is unzipped and MIDI is converted at import. The stored string is never rewritten.
  - **Transposition:** `score.transpose` (semitones) is applied by `core/musicxml.transpose()` to a derived copy. The rendered sheet, labels, fingering and `ExpectedNote` all use that transposed (sounding) pitch.
  - **Cache:** `ExpectedNote[]` comes only from `core/` parsing (AD-13). It is cached under the key `(scoreId, transpose, PARSER_VERSION)` and rebuilt when the key doesn't match.
  - **Render copy:** labels and fingering are injected as lyrics into the render copy only.

### AD-6 — One evaluator, one config, explicit vocabularies

- **Binds:** CAP-2, CAP-8, CAP-9, CAP-10, CAP-11, CAP-12
- **Prevents:** Wait mode, Tempo mode, Tuner and lesson exercises grading or labelling the same input differently.
- **Rule:**
  - **Evaluators:** `core/scoring` has pure evaluators `evaluateHeld`, `evaluateTimed` and `evaluateTap`, all returning `NoteEvaluation = { state: NoteState, cents?, octaveDir?: 1 | -1, onsetMs? }`.
  - **Vocabularies:**
    - `NoteState = 'correct' | 'offpitch' | 'wrong' | 'missed' | 'octave'` is used for scored notes only.
    - `TuneZone = 'in' | 'near' | 'far'` is the Tuner's.
    - `TapTiming = 'early' | 'ontime' | 'late'` is for taps.
  - **Visual mapping:** each vocabulary maps to glyph + i18n word + DESIGN.md style through `ui/feedback-style.ts`. `wrong` and `missed` share one style.
  - **ScoringConfig:** one `ScoringConfig` with these defaults, tuned at the story 2 and story 8 checkpoints:
    - `rightNoteCents: 50`, `zones: { in: 10, near: 25 }`
    - `heldMinMs: 300`, `durationRatio: 0.7`
    - `onTimeMs(tempoPct) = max(100, 100 * 100 / tempoPct)`, with the tap window using the same function
  - **Held evaluation:** advances only on `correct` or `offpitch`, and the first attempt is the one persisted.
  - **Metrics:** defined only in `core/scoring/metrics.ts`:
    - %correct = (correct + offpitch) / scored
    - meanCents is taken over correct ∪ offpitch
    - on-time % is taken over notes with a detected onset, in Tempo mode only

### AD-7 — Transport is the only clock and the only position owner

- **Binds:** CAP-7, CAP-8, CAP-9, CAP-10, CAP-12, CAP-13
- **Prevents:**
  - cursor, playback and scorer drifting apart
  - Wait mode moving the OSMD cursor itself
  - Tone.Transport becoming a second clock
  - latency being compensated twice
- **Rule:**
  - **Clock:** `app/transport` converts beats to AudioContext seconds, applying tempo % and the A–B loop. Tone.js is used only for voices scheduled at transport-given times; `Tone.Transport` is not used.
  - **Position:** `useTransportStore = { positionBeat, currentNoteKey, tempoPct, loop, mode, playing }` is mutated only by transport actions. The OSMD cursor is a read-only projection of it, through `app/sheet`.
  - **Latency:** two device offsets exist:
    - `Settings.device.micOffsetMs` defaults to `(outputLatency + baseLatency)` when uncalibrated.
    - `Settings.device.tapOffsetMs` covers taps.
  - **Alignment:** both offsets are applied only through `core/timing.align()`, which is called only from `app/practice` (AD-14).

### AD-8 — Repositories own persistence, with declared schemas

- **Binds:** CAP-3, CAP-4, CAP-10, CAP-12, CAP-13, CAP-14
- **Prevents:**
  - schema drift from undeclared fields
  - starter songs getting two identities
  - history shifting when content or parsing changes
  - an open tab breaking upgrades
  - silent loss of data to browser eviction
- **Rule:**
  - **Database and access:** one Dexie database (`flutepractice`) in `adapters/storage/db.ts`, with one repository per table. Features and stores reach data only through repositories.
  - **Schemas:** every persisted field is declared in a `core/schemas` type per table, and repositories validate writes against it. Adding a field means updating both `data-model.md` and the schema.
  - **Identifiers and timestamps:** IDs are `crypto.randomUUID()`. Starter songs are the exception, with the ID `starter:<slug>` plus a `contentVersion`; they are upserted when the content version changes, and history is kept. Timestamps are epoch ms.
  - **NoteResult:** stores `noteKey`, `measureIndex`, `expectedMidi`, `measuredMidi` (fractional, sounding), `centsFromTarget` (folded to the target's octave when the state is `octave`), `state` and `onsetMs`, so history never depends on re-parsing.
  - **Schema upgrades:** schema changes happen only through additive `version(n).upgrade()` steps, each with a migration test. `db.ts` handles `versionchange` (close, then prompt a reload) and `blocked`.
  - **Durability:** `navigator.storage.persist()` is called on the first import or the first finished session.
  - **Device settings:** device-specific settings live under `Settings.device.*` and are excluded from future sync.

### AD-9 — Content is versioned, schema-validated data with stable IDs

- **Binds:** CAP-1, CAP-3, CAP-6, CAP-11, CAP-12, CAP-13
- **Prevents:**
  - the fingering chart, songs, lessons or tips being hard-coded
  - "Học thêm" links breaking when content changes
- **Rule:**
  - **Files:** `src/content/` holds fingering charts, starter songs, lessons, `hints.json` and the i18n catalogs. Each carries a `schemaVersion` and is validated at load by `core/schemas`.
  - **Fingering chart:** `{ schemaVersion, tong, holes: 6 | 10, entries: [{ midi /* sounding */, holes: ('closed' | 'open' | 'half')[], register, nameKey, alt? }] }`.
  - **Lessons:** IDs are stable slugs that are never renamed. Each lesson declares `topics` from a closed `Topic` union. Steps are typed `explain | choose | play | tap | listen`. `play` targets are written MIDI and are validated against the active range; when out of range they fall back to `choose`.
  - **Hints:** `hints.json` maps `(NoteState, context) → { tipKey, topic }`, and the topic resolves to the first lesson that declares it.
  - **Prose:** all lesson and tip text lives in the i18n catalogs.
  - **Validation:** a content test fails on an unresolvable topic or an invalid file.

### AD-10 — No cross-origin traffic; bounded precache

- **Binds:** CAP-14, privacy constraint
- **Prevents:** privacy leaks, offline breakage, and assets silently left out of the precache.
- **Rule:**
  - **Network:** no requests to any origin other than the app's own. Same-origin requests are limited to service-worker precache and update checks. No analytics, telemetry or third-party scripts. Audio never leaves memory.
  - **Precache:** fonts, flute samples, all starter songs and lessons are self-hosted and precached, within a 15 MB total precache budget with explicit `globPatterns` and `maximumFileSizeToCacheInBytes`.
  - **Bundles:** OSMD and Tone.js load lazily, only on `/song/*` and `/lesson/*`. The initial JS is 250 KB gzip or less.

### AD-11 — Strings via catalog with address slot

- **Binds:** all UI, CAP-13
- **Prevents:** hard-coded Vietnamese or English text, and inconsistent xưng hô.
- **Rule:**
  - **Catalog:** every user-facing string, including tokens from `core/` (AD-4), goes through `t(key, params)` against `content/i18n/{vi,en}`.
  - **Keys:** keys are namespaced by feature.
  - **Address:** learner-directed strings use `{address}`, filled from Settings.
  - **Enforcement:** `react/jsx-no-literals` enforces this in CI.

### AD-12 — Typed results at boundaries, one error registry

- **Binds:** CAP-1, CAP-3, CAP-4, CAP-5, CAP-12, CAP-14
- **Prevents:** inconsistent error handling, codes declared by each story on its own, and raw exception text reaching the learner.
- **Rule:**
  - **Results:** operations that can fail (import, mic, AudioContext, storage, content load) return `Result<T, AppError>`, where `AppError = { code: ErrorCode, detail? }`.
  - **Registry:** `ErrorCode` is a single string-literal union in `core/errors.ts`. A unit test requires `error.<code>.title` and `error.<code>.next` keys to exist in both catalogs.
  - **Boundaries:** nothing is thrown across layers.
  - **Error boundary:** a top-level React error boundary shows an i18n error with "Copy diagnostics". The diagnostics cover app version, UA, sampleRate, latencies and the last 20 error codes, are kept in memory only, and are never sent anywhere.

### AD-13 — ExpectedNote derivation and NoteKey

- **Binds:** CAP-6, CAP-7, CAP-8, CAP-9, CAP-10, CAP-11
- **Prevents:** the parser and OSMD disagreeing on ties, chords, repeats or pickup bars, which would put colours on the wrong notes or make "Luyện lại ô nhịp N" loop the wrong bar.
- **Rule:**
  - **Derivation:** `core/musicxml` derives ExpectedNote from part 1, voice 1, using the top note of chords. Ties are merged, grace notes and rests are skipped, and repeats are unrolled with a `passIndex`.
  - **Fields:** each note carries `measureIndex` (0-based), `measureLabel` (MusicXML `number`), `beatInMeasure`, `startBeat`, `durationBeat`, `passIndex` and `midi` (sounding).
  - **Join key:** `NoteKey = measureIndex:beatInMeasure:passIndex` is the only join key. `adapters/score/osmd-renderer` exposes `keyAt(graphicalNote)` and `elementFor(key)`, computed from OSMD source measure and timestamp, never from array order.
  - **Bars:** UI text uses `measureLabel`, and loops are expressed as measure ranges.
  - **Fixtures:** one set of golden fixtures (ties, repeat with volta, pickup bar, two voices, chords) must pass both parser and renderer-mapping tests.

### AD-14 — Practice orchestration lives in `app/practice`

- **Binds:** CAP-8, CAP-9, CAP-10, CAP-12
- **Prevents:**
  - lesson exercises copying Wait-mode logic
  - inconsistent run boundaries and personal-best rules
  - settings changing underneath a run
- **Rule:**
  - **Sessions:** `app/practice` exposes `createHeldSession` (Wait mode, Thổi thử, the setup test note), `createTimedSession` (Tempo mode) and `createTapSession` (Gõ nhịp). It is the only place where frames or taps meet expected notes, and the only caller of `core/timing.align()`.
  - **Runs:** a run is one pass from its start to the song end or loop point B.
    - Each loop pass is its own `PracticeSession`, with `abSection` set.
    - Runs stopped early are discarded.
    - `NoteResult` is unique on `(sessionId, noteKey)`.
  - **Snapshot:** a run captures `{ profile, ScoringConfig, offsets, transpose, tempoPct }` at start.
  - **Changes during a run:** changing any of these ends the run, except tempo, where the transport re-anchors at the current beat.
  - **Personal best:** compares only sessions with the same `abSection`.

### AD-15 — Release and update policy

- **Binds:** CAP-14, all stories that add Dexie versions, precached assets or content
- **Prevents:** an update reloading mid-practice, version skew between the service worker and the schema, and content updates that never arrive.
- **Rule:**
  - **Update prompt:** vite-plugin-pwa uses `registerType: 'prompt'`, owned by `app/pwa`. The update banner (`app.update.ready`) is suppressed while a practice run or lesson is active.
  - **Content versions:** content files ship versioned with the build. A content `schemaVersion` the loader can't read returns an `AppError`; it never crashes the app.

## Consistency Conventions

| Concern | Convention |
| --- | --- |
| Naming | Files `kebab-case.ts`. Components `PascalCase.tsx`. Types `PascalCase` with no `I` prefix. Store hooks `useXStore`. Entity names exactly as in `data-model.md`. |
| Units | Field names carry the unit: `hz`, `midi`, `cents`, `beat`, `t` (AudioContext s), `at` (epoch ms), `ms`. |
| State | Zustand stores in `app/stores/` (settings, profile, library, transport, session, theory). Mutation only through store actions. Persistence only through repositories. No global event bus. |
| Styling | `ui/tokens.css` is generated from DESIGN.md tokens. Dark mode via `[data-theme]`. No raw hex in components. |
| Routing | **Hash routing**: `#/library`, `#/song/:id`, `#/tuner`, `#/theory`, `#/lesson/:slug`, `#/settings`, `#/setup`. |
| Environments | `local` (`vite --host` + `@vitejs/plugin-basic-ssl` for mic tests on phones and tablets on the LAN), `preview` (one HTTPS deploy per branch), `production` (HTTPS; hashed assets immutable; `index.html` and `sw.js` served `no-cache`). |
| Repo & CI | `git init` and CI in story 1. Every push runs typecheck, lint (boundaries + no-literals), Vitest and build. Node 24 LTS. |
| Testing | Vitest for `core/`: synthetic-tone pitch accuracy, golden MusicXML fixtures (AD-13), migration tests (AD-8), content and i18n coverage tests (AD-9, AD-12). Playwright on Chromium with `--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<absolute.wav>%noloop` and context `permissions: ['microphone']`. Story 16 tests WebKit/iPad by hand, including installing to the home screen. |
| Accessibility | Feedback uses glyph + word + colour via `ui/feedback-style.ts` (AD-6). Live regions are throttled to at most 1 per second. |

## Stack

| Name | Version |
| --- | --- |
| Node.js (LTS) | 24 |
| create-vite (template `react-ts`) | 9.3.4 |
| React | 19.3.1 |
| Vite | 8.3.8 |
| @vitejs/plugin-react | 6.3.0 |
| @vitejs/plugin-basic-ssl | 2.3.0 |
| TypeScript (6.x: typescript-eslint requires < 6.1) | 6.0.3 |
| ESLint | 10.15.0 |
| typescript-eslint | 8.73.0 |
| eslint-plugin-boundaries | 7.4.4 |
| Zustand | 5.1.0 |
| Dexie | 4.4.7 |
| OpenSheetMusicDisplay | 2.3.1 |
| Tone.js (pinned exactly) | 15.1.22 |
| @tonejs/midi (unmaintained since 2022; isolated behind `midi-to-musicxml`) | 2.0.28 |
| pitchy (optional; only if it beats the ported McLeod detector) | 4.1.0 |
| vite-plugin-pwa | 2.0.0 |
| Vitest | 5.1.0 |
| @playwright/test | 1.65.1 |

## Structural Seed

```text
src/
  core/            # music/ (naming, range, transpose) pitch/ timing/ scoring/ (evaluators, metrics) musicxml/ (parse, NoteKey) schemas/ errors.ts
  adapters/
    audio/         # pitch-worklet.ts (McLeod + gate + median), mic.ts, voices.ts (Tone.js on shared ctx)
    score/         # osmd-renderer.ts (lyrics, keyAt/elementFor), mxl-unzip.ts, midi-to-musicxml.ts
    storage/       # db.ts (versions, versionchange), *-repo.ts
  app/             # audio-engine/ transport/ practice/ sheet/ stores/ router i18n pwa/ error-boundary
  ui/              # tokens.css, feedback-style.ts, Ribbon, NoteCard, FingeringDiagram, FeedbackChip, TransportBar…
  features/        # setup/ library/ tuner/ song/ (sheet, practice UI, results, why-hint) theory/ settings/
  content/         # fingering/ songs/ lessons/ hints.json i18n/{vi,en}.json
  test-fixtures/   # golden MusicXML, WAV pitch fixtures
public/
  samples/ fonts/  # precached
```

```mermaid
flowchart LR
  MIC[Mic] --> WK[pitch worklet] -->|PitchFrame| ENG[app/audio-engine]
  STORES[(settings / profile stores)] -->|configure| ENG
  ENG --> TUN[Tuner UI]
  ENG --> PR[app/practice]
  XML[(Score.musicXml)] --> TP[core transpose + parse] --> EXP[ExpectedNote + NoteKey]
  EXP --> PR
  TR[app/transport clock] --> PR
  TR --> VO[voices Tone.js]
  TR --> SH[app/sheet → OSMD cursor]
  PR -->|NoteEvaluation| SH
  PR --> REPO[(PracticeSession / NoteResult)]
```

```mermaid
flowchart LR
  DEV[local: vite --host + basic-ssl] --> PREV[preview: per-branch HTTPS deploy] --> PROD[production: static HTTPS host]
  PROD --> SW[service worker: precache + prompt update]
  SW --> BROWSER[learner browser, offline-capable]
```

```mermaid
erDiagram
  Settings ||--o| InstrumentProfile : activeProfileId
  InstrumentProfile ||--o{ PracticeSession : used_in
  Score ||--o{ ExpectedNote : derives
  Score ||--o{ PracticeSession : practised_in
  PracticeSession ||--o{ NoteResult : records
```

## Capability → Architecture Map

| Capability | Lives in | Governed by |
| --- | --- | --- |
| CAP-1 Setup | `features/setup`, `app/audio-engine`, `app/practice` | AD-2, AD-4, AD-9, AD-12, AD-14 |
| CAP-2 Tuner | `features/tuner`, `app/audio-engine`, `core/pitch` | AD-2, AD-3, AD-4, AD-6 |
| CAP-3 MusicXML import + library | `features/library`, `adapters/score`, `adapters/storage` | AD-5, AD-8, AD-9, AD-12 |
| CAP-4 MIDI import | `features/library`, `adapters/score/midi-to-musicxml` | AD-5, AD-12 |
| CAP-5 Range check | `core/music` | AD-4, AD-5 |
| CAP-6 Sheet + names | `features/song`, `app/sheet`, `adapters/score/osmd-renderer` | AD-4, AD-5, AD-9, AD-13 |
| CAP-7 Playback | `app/transport`, `adapters/audio/voices` | AD-2, AD-7 |
| CAP-8 Wait mode | `features/song`, `app/practice`, `core/scoring` | AD-3, AD-6, AD-13, AD-14 |
| CAP-9 Tempo mode | `features/song`, `app/practice`, `app/transport` | AD-6, AD-7, AD-14 |
| CAP-10 Results + history | `features/song`, `core/scoring/metrics`, `adapters/storage` | AD-6, AD-8, AD-14 |
| CAP-11 "Vì sao?" | `features/song`, `content/hints.json` | AD-4, AD-6, AD-9, AD-11 |
| CAP-12 Nhạc lý | `features/theory`, `app/practice`, `content/lessons` | AD-2, AD-6, AD-9, AD-11, AD-14 |
| CAP-13 Settings | `features/settings`, `app/stores` | AD-2, AD-4, AD-7, AD-8, AD-11 |
| CAP-14 Offline PWA | `app/pwa`, vite-plugin-pwa config, `public/` | AD-8, AD-10, AD-15 |

## Deferred

- **Static host provider:** any HTTPS static host satisfies the Environments convention and AD-10. Pick it in story 1 together with preview deploys.
- **Router and i18n libraries:** free choice in story 1, as long as they follow hash routing, AD-11 and the boundaries lint.
- **pitchy vs. the ported McLeod detector:** decided by story 2's harness. The PitchFrame contract (AD-3) stays the same either way.
- **Flute sample source and licence:** story 7. It must fit the AD-10 precache budget.
- **Phase-3 sync backend:** AD-8's IDs, timestamps and `device.*` split keep sync possible. Out of scope for the MVP.
- **Python music21 conversion:** a non-goal. It would replace `midi-to-musicxml` behind AD-5.
- **Open:** whether the MVP should include JSON export and import of the library and history, as a safety net against Safari's 7-day eviction for learners who haven't installed the app.
