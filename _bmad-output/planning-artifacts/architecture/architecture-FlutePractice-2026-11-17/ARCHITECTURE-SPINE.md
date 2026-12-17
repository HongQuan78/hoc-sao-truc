---
name: 'FlutePractice'
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: 'Functional core, imperative shell (hexagonal: ports & adapters), web and server shells over one shared core'
scope: 'PWA + self-hosted API and database delivering SPEC-flutepractice CAP-1..CAP-22'
status: final
created: '2026-11-17'
updated: '2026-12-17'
binds: [CAP-1, CAP-2, CAP-3, CAP-4, CAP-5, CAP-6, CAP-7, CAP-8, CAP-9, CAP-10, CAP-11, CAP-12, CAP-13, CAP-14, CAP-15, CAP-16, CAP-17, CAP-18, CAP-19, CAP-20, CAP-21, CAP-22]
sources:
  - ../../../specs/spec-flutepractice/SPEC.md
companions:
  - ../../../specs/spec-flutepractice/pitch-and-scoring.md
  - ../../../specs/spec-flutepractice/data-model.md
  - ../ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md
  - ../ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md
---

# Architecture Spine — FlutePractice

## Design Paradigm

**Functional core, imperative shell, with two shells.** All music, pitch, timing, scoring, score-editing logic, data schemas and the HTTP contract are pure TypeScript in `src/core/`. The web shell wraps browser APIs (Web Audio, IndexedDB, OSMD, Tone.js, service worker, `fetch`) behind ports in `src/adapters/`. `src/app/` holds stateful orchestration, and screens in `src/features/` compose it. The server shell (`server/`, an npm workspace) wraps HTTP, auth and Postgres, and reuses the same core.

| Layer | Directory | May import |
| --- | --- | --- |
| Core (pure) | `src/core/` | nothing outside `core/` |
| Adapters | `src/adapters/` | `core/` |
| App (engine, transport, practice, sheet, data, auth, stores, router, i18n, pwa) | `src/app/` | `core/`, `adapters/`, `content/` |
| UI kit (Gió Trúc tokens, shared components) | `src/ui/` | `core/` types only |
| Features (screens) | `src/features/<name>/` | `core/`, `app/`, `ui/`. Never another feature, never `adapters/`. |
| Content (data files) | `src/content/` | none (data only) |
| Server (API workspace) | `server/` | `src/core/` only. The web app never imports `server/`. |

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
  SRV[server/] --> CORE
```

## Invariants & Rules

### AD-1 — Pure core owns all shared logic; layers are lint-enforced

- **Binds:** all
- **Prevents:**
  - note naming, cent maths, scoring or metrics being re-implemented, slightly differently, in Tuner, Song and Lessons
  - web and server disagreeing on a song, a schema or a payload
- **Rule:**
  - **Core only:** pitch→note/cents conversion, note naming, range, transposition, MusicXML→ExpectedNote parsing, the editable score model (AD-19), note/tap evaluation, metrics, timing alignment, schemas, error codes and the HTTP contract (`core/api`: paths, request and response types, validators) live only in `core/`.
  - **Purity:** `core/` imports nothing from DOM, Web Audio, Dexie, OSMD, Tone.js, React, Node, Fastify, Drizzle or Better Auth.
  - **Enforcement:** CI enforces the layer table with `eslint-plugin-boundaries`. The `server` element may import only `core`.

### AD-2 — One AudioEngine, one AudioContext, one config path

- **Binds:** CAP-1, CAP-2, CAP-7, CAP-8, CAP-9, CAP-12, CAP-13, CAP-19
- **Prevents:**
  - each screen opening its own mic or AudioContext (mic and playback on different clocks)
  - stories pushing settings into the worklet in their own ways
- **Rule:**
  - **Ownership:** `app/audioEngine` is the only owner of the AudioContext, the mic `MediaStream` and the pitch AudioWorklet. Editor playback uses the same engine and transport.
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

- **Binds:** CAP-1, CAP-2, CAP-5, CAP-6, CAP-11, CAP-12, CAP-13, CAP-19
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
  - **Names:** `core/naming(midi, namingSettings, chart)` returns `{ key, params }` tokens that the UI renders through `t()`. Display strings are never persisted. The editor shows the same names under notes as the sheet does.

### AD-5 — MusicXML is the single score representation; transpose is derived

- **Binds:** CAP-3, CAP-4, CAP-5, CAP-6, CAP-7, CAP-8, CAP-9, CAP-17, CAP-19, CAP-20
- **Prevents:**
  - MIDI, editor and MusicXML songs taking separate code paths
  - transposition being applied twice, or labels disagreeing with scoring
  - the scorer depending on renderer internals
- **Rule:**
  - **Storage:** a song is stored as normalised, uncompressed MusicXML. `.mxl` is unzipped and MIDI converted at import. The editor writes MusicXML only through `core/score-model.toMusicXml()` (AD-19). A stored revision is never rewritten; an editor save creates a new revision (AD-20).
  - **Transposition:** `score.transpose` (semitones) is applied by `core/musicxml.transpose()` to a derived copy. The rendered sheet, labels, fingering and `ExpectedNote` all use that transposed (sounding) pitch.
  - **Cache:** `ExpectedNote[]` comes only from `core/` parsing (AD-13), keyed `(scoreId, revision, transpose, PARSER_VERSION)`. Guests may persist it in IndexedDB. For signed-in users it is held in memory only.
  - **Render copy:** labels and fingering are injected as lyrics into the render copy only. Song lyrics written in the editor stay in the score; injected labels use a separate lyric line so the two never merge.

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
  - **ScoringConfig:** one `ScoringConfig` with these defaults:
    - `rightNoteCents: 50`, `zones: { in: 10, near: 25 }`
    - `heldMinMs: 300`, `durationRatio: 0.7`
    - `onTimeMs(tempoPct) = max(100, 100 * 100 / tempoPct)`, with the tap window using the same function
  - **Held evaluation:** advances only on `correct` or `offpitch`, and the first attempt is the one persisted.
  - **Metrics:** defined only in `core/scoring/metrics.ts`:
    - %correct = (correct + offpitch) / scored
    - meanCents is taken over correct ∪ offpitch
    - on-time % is taken over notes with a detected onset, in Tempo mode only

### AD-7 — Transport is the only clock and the only position owner

- **Binds:** CAP-7, CAP-8, CAP-9, CAP-10, CAP-12, CAP-13, CAP-19
- **Prevents:**
  - cursor, playback and scorer drifting apart
  - Wait mode or the editor moving the OSMD cursor itself
  - Tone.Transport becoming a second clock
  - latency being compensated twice
- **Rule:**
  - **Clock:** `app/transport` converts beats to AudioContext seconds, applying tempo and the A–B loop. Tone.js is used only for voices scheduled at transport-given times; `Tone.Transport` is not used.
  - **Position:** `useTransportStore = { positionBeat, currentNoteKey, tempoPct, loop, mode, playing }` is mutated only by transport actions. The OSMD cursor is a read-only projection of it, through `app/sheet`.
  - **Latency:** two device offsets exist:
    - `Settings.device.micOffsetMs` defaults to `(outputLatency + baseLatency)` when uncalibrated.
    - `Settings.device.tapOffsetMs` covers taps.
  - **Alignment:** both offsets are applied only through `core/timing.align()`, which is called only from `app/practice` (AD-14).

### AD-8 — Repository ports, two adapters, one data-mode owner

- **Binds:** CAP-3, CAP-4, CAP-10, CAP-12, CAP-13, CAP-14, CAP-15, CAP-16
- **Prevents:**
  - stores and features branching on "signed in?" each in their own way
  - signed-in user data leaking into IndexedDB
  - an in-flight write from one user landing in another user's data after sign-out or a switch
  - schema drift from undeclared fields
  - an open tab breaking upgrades
- **Rule:**
  - **Ports:** each persisted table has a repository interface in `core/ports`. Settings has two: `SyncedSettingsRepo` (everything except `device`) and `DeviceSettingsRepo` (`device.*`).
  - **Adapters:** `adapters/storage` implements every port over one Dexie database (`flutepractice`). `adapters/remote` implements every port except `DeviceSettingsRepo` over `/api/v1`. `DeviceSettingsRepo` is always Dexie, for everyone, in its own `DeviceSettings` row (Dexie version 3).
  - **Data mode:** `app/data` is the only owner of the data mode, a state machine `unknown → guest | migrating → remote`. It picks the adapter. Stores, `app/practice` and `app/library` call `app/data`, never an adapter. Lint allows only `app/data/**` to import `adapters/storage` or `adapters/remote`. Moving today's direct repository imports behind `app/data` is the first online story.
  - **Epoch:** each mode change starts a new epoch `{ mode, userId }`. Every operation is stamped with the epoch at its start and dropped with `auth.sessionChanged` if the epoch has changed. Sign-out and user switch abort the active run, flush or editor save, clear in-memory caches, then swap. Other tabs learn of the change through `BroadcastChannel` and reload.
  - **Unknown:** when a previously signed-in device (`DeviceSettings.lastSignedIn`) starts offline, the mode stays `unknown`. No user row is written anywhere, first-run setup is suppressed, and the Tuner, lessons and starter songs run on an in-memory default profile `[ASSUMPTION]`.
  - **Signed-in rule:** in `remote` mode no user row is written to IndexedDB.
  - **Schemas:** every persisted field is declared in a `core/schemas` type per table. Both adapters and the server validate with it. Adding a field means updating `data-model.md`, the schema and a migration on each side that stores it.
  - **Identifiers and timestamps:** IDs are `crypto.randomUUID()`, generated by the client. Starter songs are `starter:<slug>` plus a `contentVersion`. They come from content for every user, are never server rows, and history may reference them by ID. Timestamps are epoch ms.
  - **NoteResult:** stores `noteKey`, `measureIndex`, `expectedMidi`, `measuredMidi` (fractional, sounding), `centsFromTarget` (folded to the target's octave when the state is `octave`), `state` and `onsetMs`, so history never depends on re-parsing.
  - **Dexie upgrades:** additive `version(n).upgrade()` steps only, each with a migration test. `db.ts` handles `versionchange` (close, then prompt a reload) and `blocked`. `navigator.storage.persist()` is called on first guest data.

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

### AD-10 — Same-origin only; user data never cached on the device

- **Binds:** CAP-14, CAP-15, CAP-16, privacy constraint
- **Prevents:** privacy leaks, signed-in data persisting on the device through the service worker, offline breakage of guest features, and assets silently left out of the precache.
- **Rule:**
  - **Network:** the web app requests only its own origin. The only cross-origin traffic is the top-level navigation to Google during sign-in (AD-17). No analytics, telemetry, CDN or third-party scripts, on web or server. Audio never leaves memory.
  - **API caching:** the service worker treats `/api/*` as NetworkOnly and never serves the app shell for it (AD-24). API responses are never precached or runtime-cached, and carry `no-store` (AD-22).
  - **Precache:** fonts, flute samples, all starter songs and lessons are self-hosted and precached, within a 15 MB total budget with explicit `globPatterns` and `maximumFileSizeToCacheInBytes`.
  - **Bundles:** OSMD and Tone.js load lazily, only on `/song/*`, `/lesson/*`, `/post/*` and `/editor/*`. The initial JS is 250 KB gzip or less.

### AD-11 — Strings via catalog with address slot

- **Binds:** all UI, CAP-13
- **Prevents:** hard-coded Vietnamese or English text, and inconsistent xưng hô.
- **Rule:**
  - **Catalog:** every user-facing string, including tokens from `core/` (AD-4) and server error codes (AD-22), goes through `t(key, params)` against `content/i18n/{vi,en}`. The server never returns display text.
  - **Keys:** keys are namespaced by feature.
  - **Address:** learner-directed strings use `{address}`, filled from Settings.
  - **Enforcement:** `react/jsx-no-literals` enforces this in CI.

### AD-12 — Typed results at boundaries, one error registry

- **Binds:** CAP-1, CAP-3, CAP-4, CAP-5, CAP-12, CAP-14, CAP-15, CAP-16, CAP-17, CAP-19
- **Prevents:** inconsistent error handling, codes declared by each story on its own, and raw exception text reaching the learner.
- **Rule:**
  - **Results:** operations that can fail (import, mic, AudioContext, storage, content load, network, editor ops) return `Result<T, AppError>`, where `AppError = { code: ErrorCode, detail? }`.
  - **Registry:** `ErrorCode` is a single string-literal union in `core/errors.ts`, shared with the server. A unit test requires `error.<code>.title` and `error.<code>.next` keys to exist in both catalogs.
  - **Boundaries:** nothing is thrown across layers.
  - **Error boundary:** a top-level React error boundary shows an i18n error with "Copy diagnostics". The diagnostics cover app version, UA, sampleRate, latencies and the last 20 error codes, are kept in memory only, and are never sent anywhere.

### AD-13 — ExpectedNote derivation and NoteKey

- **Binds:** CAP-6, CAP-7, CAP-8, CAP-9, CAP-10, CAP-11, CAP-19
- **Prevents:** the parser and OSMD disagreeing on ties, chords, repeats or pickup bars, which would put colours on the wrong notes or make "Luyện lại ô nhịp N" loop the wrong bar.
- **Rule:**
  - **Derivation:** `core/musicxml` derives ExpectedNote from part 1, voice 1, using the top note of chords. Ties are merged, grace notes and rests are skipped, and repeats are unrolled with a `passIndex`.
  - **Fields:** each note carries `measureIndex` (0-based), `measureLabel` (MusicXML `number`), `beatInMeasure`, `startBeat`, `durationBeat`, `passIndex` and `midi` (sounding).
  - **Join key:** `NoteKey = measureIndex:beatInMeasure:passIndex` is the only join key. `adapters/score/osmd-renderer` exposes `keyAt(graphicalNote)` and `elementFor(key)`, computed from OSMD source measure and timestamp, never from array order. The beat in a NoteKey always passes through `core/musicxml.roundBeat()`, so tuplets join.
  - **Bars:** UI text uses `measureLabel`, and loops are expressed as measure ranges.
  - **Fixtures:** one set of golden fixtures (ties, repeat with volta, pickup bar, two voices, chords, tuplets, lyrics) must pass the parser, renderer-mapping and editor round-trip tests.

### AD-14 — Practice orchestration lives in `app/practice`

- **Binds:** CAP-8, CAP-9, CAP-10, CAP-12, CAP-17
- **Prevents:**
  - lesson exercises copying Wait-mode logic
  - inconsistent run boundaries and personal-best rules
  - settings changing underneath a run
  - a guest or offline run being saved in a way the spec rules out
- **Rule:**
  - **Sessions:** `app/practice` exposes `createHeldSession` (Wait mode, Thổi thử, the setup test note), `createTimedSession` (Tempo mode) and `createTapSession` (Gõ nhịp). It is the only place where frames or taps meet expected notes, and the only caller of `core/timing.align()`.
  - **Runs:** a run is one pass from its start to the song end or loop point B.
    - Each loop pass is its own `PracticeSession`, with `abSection` set.
    - Runs stopped early are discarded.
    - `NoteResult` is unique on `(sessionId, noteKey)`.
  - **Snapshot:** a run captures `{ profile, ScoringConfig, offsets, transpose, tempoPct, scoreRevision }` at start.
  - **Changes during a run:** changing any of these ends the run, except tempo, where the transport re-anchors at the current beat.
  - **Saving:** finished runs are saved through `app/data` only in `remote` mode and only for a library or starter song. Guests' runs and runs on `post:*` are shown and then dropped. A signed-in save that fails with `network.offline` shows Results with the notice; nothing is queued.
  - **Personal best:** compares only sessions with the same `abSection` and `scoreRevision`.

### AD-15 — Release, update and version-skew policy

- **Binds:** CAP-14, CAP-21, CAP-22, all stories that add Dexie versions, DB migrations, API fields, precached assets or content
- **Prevents:** an update reloading mid-practice, version skew between service worker, schema and API, and content updates that never arrive.
- **Rule:**
  - **Update prompt:** vite-plugin-pwa uses `registerType: 'prompt'`, owned by `app/pwa`. The update banner (`app.update.ready`) is suppressed while a practice run, lesson or unsaved editor session is active.
  - **Content versions:** content files ship versioned with the build. A content `schemaVersion` the loader can't read returns an `AppError`; it never crashes the app.
  - **API skew:** changes inside `/api/v1` are additive. The web app sends `X-App-Build`. The server answers `app.updateRequired` below `MIN_CLIENT_BUILD`, and the web app then shows the update banner even mid-session. Responses are validated in strip mode (unknown fields dropped). Unknown error codes map to `error.unknown`. A breaking change means `/api/v2`.

### AD-16 — The server is the only owner of signed-in data

- **Binds:** CAP-3, CAP-10, CAP-13, CAP-16, CAP-17, CAP-18, CAP-19, CAP-20
- **Prevents:**
  - one user reading, overwriting or referencing another's rows
  - retries (upload, save) creating duplicates
  - a stale tab writing into the wrong account
  - server and client accepting different shapes
- **Rule:**
  - **Ownership:** every user-owned row carries `ownerId`, set from the session. Every read and write is scoped to the session user. Rows of other owners answer 404.
  - **Keys:** UUID tables upsert by `(ownerId, id)`. Natural-key tables are keyed `(ownerId, naturalKey)`: Settings by owner, LessonProgress by lesson slug, SongPref by score ID.
  - **References:** every UUID a write references (score, profile, session, post) must belong to the session user. `starter:*` and `post:*` IDs are exempt from the ownership check.
  - **Idempotency:** replaying a request changes nothing.
  - **Session match:** every write carries `X-Expected-User` from the client's epoch (AD-8). A mismatch with the session answers `auth.sessionChanged`.
  - **Validation:** every write is validated with the `core/schemas` and `core/api` validators, and MusicXML per AD-25, before touching the database.

### AD-17 — Auth: Better Auth, cookie sessions, one guard

- **Binds:** CAP-15, CAP-16, CAP-17, CAP-18
- **Prevents:**
  - tokens in JavaScript or browser storage
  - open redirects and account takeover through account linking
  - each feature inventing its own "please sign in" handling
  - hand-rolled password, verification or OAuth code
- **Rule:**
  - **Server:** Better Auth is mounted at `/api/auth/*`, with email+password and the Google provider, and its tables in the Drizzle schema (AD-23). Sessions live in Postgres. The cookie is httpOnly, Secure and SameSite=Lax. `trustedOrigins` is `[PUBLIC_ORIGIN]` only. No access tokens reach JavaScript.
  - **Verification:** email+password accounts must verify their email before the first sign-in. Reset uses Better Auth's reset flow. Mail links are built only from `PUBLIC_ORIGIN`.
  - **Redirects:** every callback URL (Google, verification, reset, errors) must match `^/#/[a-z0-9/_-]*$`. Anything else becomes `/#/library`.
  - **Linking:** Google links to an existing account only when both the Google email and the account email are verified.
  - **Profile data:** only email, display name and verification state are kept. The Google avatar URL is not stored or shown.
  - **Mail:** all mail goes through one `Mailer` port in `server/`. In development it is the Mailpit container.
  - **Client:** `app/auth` owns the session store, read from Better Auth's session endpoint at start and after each auth action. Any 401 from `/api/v1` resets it to signed-out through `app/data`. Routes that need an account go through one guard in `app/router`, which shows the sign-in prompt (CAP-15), never an error.

### AD-18 — First sign-in upload of guest data

- **Binds:** CAP-16
- **Prevents:** data lost, duplicated or uploaded into the wrong account, and a device keeping a second copy afterwards.
- **Rule:**
  - **Owner:** `app/data/migrate-local` is the only code that moves guest data. It runs in the `migrating` mode (AD-8), holding a `navigator.locks` lock so only one tab uploads, and guest writes are refused while it runs.
  - **Target:** the first batch records `meta.migrationTargetUserId` in Dexie. An interrupted upload resumes only for that user. Under any other user, the app asks before uploading.
  - **What:** profiles, imported songs, song preferences, sessions, note results and lesson progress. Starter songs are never uploaded. One score per batch.
  - **Merge:** profiles, songs, sessions and results are unioned. Lesson progress keeps whichever is done or further along. For synced settings and song preferences, the account's row wins if it exists `[ASSUMPTION]`.
  - **Delete:** local user tables are cleared only after every batch is confirmed, then the mode moves to `remote`. `DeviceSettings` stays.

### AD-19 — Editor works on a pure score model

- **Binds:** CAP-19, CAP-20
- **Prevents:**
  - edits made on XML text or OSMD objects
  - an edited song that no longer parses or practises
  - undo/redo drifting from what is saved
- **Rule:**
  - **Model:** `core/score-model` defines `EditableScore`: one part, one voice, with notes, rests, durations, dots, tuplets, ties, slurs, accidentals, key, time and tempo changes, repeats and voltas, dynamics, and lyrics. Every event has a stable model ID.
  - **Edits:** all changes are pure operations: `apply(score, op) → Result<EditableScore, AppError>` with `invert(op)`. Undo and redo are an operation stack. Operations reject over-full bars unless they split notes with ties.
  - **Conversion:** `fromMusicXml` and `toMusicXml` live in `core/score-model`. A round-trip of every golden fixture (AD-13) is lossless for the model's features. `toMusicXml` output must derive ExpectedNote without error.
  - **Unsupported input:** a song with extra parts or voices opens, after a notice, as a melody-only copy (part 1, voice 1, as AD-13 derives it).
  - **Rendering:** the editor renders `toMusicXml(model)` through `app/sheet` and OSMD after each operation (debounced). The render copy writes each event's model ID as the MusicXML note `id`, and clicks map back by that ID. Playback uses the transport (AD-7).
  - **Speed:** the first editor story benchmarks re-render. The budget is 150 ms on a 100-bar score on desktop; above it, only the edited system re-renders `[ASSUMPTION]`.
  - **New songs:** a blank score is `EditableScore` built from title, key, time signature and tempo, then saved as a normal song with `source: 'editor'`.

### AD-20 — Score revisions

- **Binds:** CAP-10, CAP-19
- **Prevents:** history colouring notes that have since been edited, two owners of a song's MusicXML, and saves overwriting or duplicating each other.
- **Rule:**
  - **Storage:** MusicXML lives only in immutable `ScoreRevision (scoreId, revision, revisionId, musicXml)` rows. `Score` holds metadata and `latestRevision`, which only the server sets.
  - **Saving:** a save is `POST /api/v1/scores/:id/revisions { revisionId, baseRevision, musicXml }`. `revisionId` is a client UUID, so a retry is a no-op. The server assigns the next number. If two saves race, the later becomes the newer revision; neither is lost.
  - **Metadata:** Score metadata changes only by PATCH of named fields, never by a full-row upsert.
  - **History:** `PracticeSession.scoreRevision` records the revision played. For starter songs it is the `contentVersion`. History and Results render that revision.

### AD-21 — Community posts, saves, reactions and comments

- **Binds:** CAP-17, CAP-18
- **Prevents:**
  - a post changing when the author edits their song
  - saved copies breaking when the author unpublishes
  - script injection through comments
  - personal data leaking through public pages
  - practice of a post creating stored rows
- **Rule:**
  - **Post:** a `Post` holds a MusicXML snapshot plus `sourceScoreId` (unique) and `sourceRevision`. Republish replaces the snapshot and keeps the same post ID. Unpublish deletes the post, its reactions and comments.
  - **Save:** "save to my songs" is a server-side copy into a new `Score` owned by the saver, with `savedFromPostId`.
  - **Reactions:** one per `(postId, userId)`. `kind` comes from a closed union in `core`.
  - **Comments:** plain text, length-capped, rendered only as text (no HTML or markdown). Authors may delete their own.
  - **Public data:** public responses carry only `{ userId, displayName }` for people. A contract test enforces it.
  - **Access:** reads are public. Writes need a session. Lists use cursor pagination, newest first.
  - **Practice:** a post opens as an in-memory score with ID `post:<postId>`. Runs on it are never saved, for guests or signed-in users (AD-14). Saving the song first makes runs count.

### AD-22 — API conventions

- **Binds:** CAP-15, CAP-16, CAP-17, CAP-18, CAP-19, CAP-20
- **Prevents:** each endpoint inventing its own errors, time format, CSRF handling, caching or size limits.
- **Rule:**
  - **Paths:** `/api/v1/*`. Paths and payload types come from `core/api`.
  - **Body:** only the JSON body parser is registered; anything else is 415. The body limit is 64 KB, and 8 MB on score routes. The 5 MB song limit applies to normalised MusicXML (AD-25).
  - **CSRF:** one Fastify `onRequest` hook rejects every non-GET `/api/v1` request whose `Origin` is not `PUBLIC_ORIGIN`. GET never changes data. An integration test sends a cross-origin POST.
  - **Errors:** non-2xx responses carry `{ code: ErrorCode }` from `core/errors.ts`. `adapters/remote` turns every response into `Result<T, AppError>`. A failed fetch is `network.offline`.
  - **Caching:** every `/api` response is `Cache-Control: no-store`.
  - **Time:** epoch ms on the wire. The database uses `timestamptz`.
  - **Limits:** auth routes use Better Auth's rate limit. Writes, comments, publishes and saves are rate-limited per user, and public reads per IP.

### AD-23 — Database schema and migrations

- **Binds:** CAP-16, CAP-17, CAP-18, CAP-20, CAP-21, CAP-22
- **Prevents:** schema changes outside version control, a server starting against an old schema, and account removal leaving orphan rows.
- **Rule:**
  - **Schema:** PostgreSQL 18. One Drizzle schema in `server/src/db/schema.ts`, including the Better Auth tables.
  - **Migrations:** generated by drizzle-kit, committed, forward-only. The API applies pending migrations at start, before it listens.
  - **Ownership:** user-owned tables reference the user with `ON DELETE CASCADE`.

### AD-24 — Containers, build and environments

- **Binds:** CAP-14, CAP-15, CAP-21, CAP-22
- **Prevents:** "works on my machine" setups, cross-origin dev setups that hide cookie bugs, the service worker swallowing auth links, and secrets baked into images.
- **Rule:**
  - **Services:** `docker compose` runs `web` (Caddy: serves the built app, proxies `/api` to `api`, local HTTPS), `api` (Node 24, bundled server), `db` (`postgres:18.7-alpine`, named volume mounted at `/var/lib/postgresql`) and `mail` (Mailpit, development only). `db` and `api` have health checks; `api` starts after `db` is healthy.
  - **One command:** `docker compose up` from a clean clone starts the full stack with dev seed data. `npm run dev` (Vite, proxying `/api` to the compose API) remains for hot reload. Both keep the app and API on one origin.
  - **Headers:** Caddy sets a CSP (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `form-action 'self' https://accounts.google.com`), `X-Content-Type-Options: nosniff` and a Referrer-Policy, plus HSTS in production. An e2e test checks them.
  - **Service worker:** `navigateFallbackDenylist: [/^\/api\//]`, so auth callbacks and mail links reach the server. A Playwright test covers it.
  - **Server build:** `server/` is type-checked with `tsc --noEmit` (bundler resolution, `types: ["node"]`, including `../src/core`) and bundled with esbuild to `dist/main.js`, which the image runs.
  - **Config:** environment variables only, including `PUBLIC_ORIGIN`. `.env.example` is committed. No secrets in images or the repo.
  - **Images:** multi-stage builds for `web` and `api`. CI builds them; nothing is pushed or deployed (CD is out of scope).

### AD-25 — Untrusted MusicXML

- **Binds:** CAP-3, CAP-4, CAP-16, CAP-17, CAP-19
- **Prevents:** XML entity attacks, zip bombs, oversized songs and script hidden in score text reaching the server, other users or the renderer.
- **Rule:**
  - **Parser port:** `core/musicxml` works only on its `XmlNode` port. The web adapter is the existing `adapters/score/xml-tree.ts` (`DOMParser`); the server adapter uses `@xmldom/xmldom`.
  - **Rejects:** DOCTYPE, entity declarations and processing instructions are rejected.
  - **Limits:** `core/limits.ts` caps normalised size (5 MB), note count, nesting depth and text length. `.mxl` unzip caps the unzipped total at 10 MB, 20 entries and a 100:1 ratio.
  - **Server:** every MusicXML write is re-parsed on the server, and only core's normalised output is stored.
  - **Fixtures:** a hostile set (XXE, billion laughs, zip bomb, script in lyrics and credits) must pass the parser, server and renderer tests.

## Consistency Conventions

| Concern | Convention |
| --- | --- |
| Naming | Files `kebab-case.ts`. Components `PascalCase.tsx`. Types `PascalCase` with no `I` prefix. Store hooks `useXStore`. Entity names exactly as in `data-model.md`. DB tables and columns `snake_case`, mapped to camelCase by Drizzle. |
| Units | Field names carry the unit: `hz`, `midi`, `cents`, `beat`, `t` (AudioContext s), `at` (epoch ms), `ms`. |
| State | Zustand stores in `app/stores/` (settings, profile, library, transport, session, theory, auth, community, editor). Mutation only through store actions. Persistence only through `app/data`. No global event bus. |
| Styling | `ui/tokens.css` is generated from DESIGN.md tokens. Dark mode via `[data-theme]`. No raw hex in components. |
| Routing | **Hash routing**: `#/library`, `#/song/:id`, `#/tuner`, `#/theory`, `#/lesson/:slug`, `#/settings`, `#/setup`, `#/community`, `#/post/:id`, `#/editor/new`, `#/editor/:id`, `#/signin`, `#/signup`, `#/reset`. |
| Server layout | `server/src/routes` (HTTP only), `server/src/services` (rules, ownership), `server/src/db` (Drizzle schema, migrations, queries), `server/src/auth`, `server/src/mail`. Routes never query the DB directly. |
| Logging | Server logs structured JSON to stdout (Fastify's logger). No passwords, cookies, email bodies or MusicXML in logs. No third-party error tracking. |
| Environments | `local` (`docker compose up`, or `npm run dev` + compose API/DB; `@vitejs/plugin-basic-ssl` for mic tests on LAN devices). `production`: HTTPS, hashed assets immutable, `index.html` and `sw.js` served `no-cache`; defined when CD is built. |
| Repo & CI | npm workspaces: root (web) + `server/`. Node 24 LTS. CI jobs on every push and PR: `check` (typecheck, lint incl. boundaries + no-literals, Vitest, build, bundle check), `e2e` (Playwright), `server` (typecheck, lint, unit), `integration` (`postgres:18.7-alpine` service, migrations, API tests incl. ownership, idempotency, CSRF and hostile MusicXML), `images` (build `web` and `api`, no push). Google sign-in is tested against a stubbed provider; real Google is checked by hand. Branch protection on `main` requires all of them. No deploy job. |
| Testing | Vitest for `core/`: synthetic-tone pitch accuracy, golden MusicXML fixtures (AD-13), editor operation and round-trip tests (AD-19), migration tests (AD-8, AD-23), content and i18n coverage tests (AD-9, AD-12). Server: unit tests for services; integration tests against a real Postgres for ownership, idempotency and auth flows. Playwright on Chromium with `--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<absolute.wav>%noloop` and context `permissions: ['microphone']`; online-phase e2e runs against the compose stack with Mailpit. |
| Accessibility | Feedback uses glyph + word + colour via `ui/feedback-style.ts` (AD-6). Live regions are throttled to at most 1 per second. The editor is fully keyboard-operable. |

## Stack

| Name | Version |
| --- | --- |
| Node.js (LTS; 26 is now active LTS, upgrade deferred) | 24 |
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
| OpenSheetMusicDisplay (3.0.0 has breaking changes; upgrade deferred) | 2.3.1 |
| Tone.js (pinned exactly) | 15.1.22 |
| @tonejs/midi (unmaintained since 2022; isolated behind `midi-to-musicxml`) | 2.0.28 |
| vite-plugin-pwa | 2.0.0 |
| Vitest | 5.1.0 |
| @playwright/test | 1.65.1 |
| Fastify | 5.12.10 |
| Better Auth | 1.7.30 |
| Drizzle ORM | 0.45.4 |
| drizzle-kit | 0.31.11 |
| pg (node-postgres) | 8.23.1 |
| PostgreSQL (image `postgres:18.7-alpine`) | 18.7 |
| Caddy (image `caddy:2.11`) | 2.11 |
| Mailpit (image `axllent/mailpit:v1.35`, dev only) | 1.35 |
| @xmldom/xmldom (server XmlNode adapter) | 0.9.12 |
| esbuild (server bundle) | 0.28.2 |

## Structural Seed

```text
src/
  core/            # music/ pitch/ timing/ scoring/ musicxml/ score-model/ (EditableScore, ops, to/from MusicXML) schemas/ ports/ api/ errors.ts
  adapters/
    audio/         # pitch-worklet.ts, mic.ts, voices.ts
    score/         # osmd-renderer.ts (lyrics, keyAt/elementFor), mxl-unzip.ts, midi-to-musicxml.ts
    storage/       # Dexie: db.ts, *-repo.ts (guest + device settings)
    remote/        # fetch client for /api/v1, *-repo.ts (signed-in)
  app/             # audio-engine/ transport/ practice/ sheet/ data/ (selector, migrate-local) auth/ stores/ router/ i18n/ pwa/ error-boundary/
  ui/
  features/        # setup/ library/ tuner/ song/ theory/ settings/ auth/ community/ editor/
  content/
server/
  src/             # routes/ services/ db/ (schema.ts, migrations/) auth/ mail/ xml/ (xmldom XmlNode adapter) main.ts
  Dockerfile
Dockerfile         # web: build dist → caddy
Caddyfile
compose.yaml
.env.example
```

```mermaid
flowchart LR
  subgraph Browser
    FEAT[features] --> DATA[app/data selector]
    DATA -->|guest| DEX[(IndexedDB via adapters/storage)]
    DATA -->|signed in| REM[adapters/remote]
    AUTH[app/auth session] --> DATA
    SW[service worker: precache app, NetworkOnly /api]
  end
  REM -->|same-origin /api/v1| CADDY[web: Caddy]
  CADDY --> API[api: Fastify + Better Auth]
  API --> PG[(db: Postgres 18)]
  API --> MAIL[Mailer → Mailpit in dev]
  AUTH -.top-level redirect.-> GOOGLE[Google sign-in]
```

```mermaid
flowchart LR
  MIC[Mic] --> WK[pitch worklet] -->|PitchFrame| ENG[app/audio-engine]
  STORES[(settings / profile stores)] -->|configure| ENG
  ENG --> TUN[Tuner UI]
  ENG --> PR[app/practice]
  XML[(song MusicXML revision)] --> TP[core transpose + parse] --> EXP[ExpectedNote + NoteKey]
  EXP --> PR
  TR[app/transport clock] --> PR
  TR --> VO[voices Tone.js]
  TR --> SH[app/sheet → OSMD cursor]
  PR -->|NoteEvaluation| SH
  PR -->|signed in only| DATA2[app/data]
  ED[features/editor] -->|ops| SM[core/score-model] -->|toMusicXml| SH
  SM -->|save| DATA2
```

```mermaid
erDiagram
  User ||--o{ Score : owns
  User ||--o{ InstrumentProfile : owns
  User ||--o| Settings : owns
  Score ||--o{ ScoreRevision : versions
  Score ||--o| Post : published_as
  Post ||--o{ Reaction : receives
  Post ||--o{ Comment : receives
  Post ||--o{ Score : saved_as_copy
  Score ||--o{ PracticeSession : practised_in
  InstrumentProfile ||--o{ PracticeSession : used_in
  PracticeSession ||--o{ NoteResult : records
```

```mermaid
flowchart LR
  PUSH[push / PR] --> CHECK[check] & E2E[e2e] & SRV[server] & INT[integration: Postgres service] & IMG[images: build web + api]
  CHECK & E2E & SRV & INT & IMG --> GATE[branch protection on main]
```

## Capability → Architecture Map

| Capability | Lives in | Governed by |
| --- | --- | --- |
| CAP-1 Setup | `features/setup`, `app/audio-engine`, `app/practice` | AD-2, AD-4, AD-9, AD-12, AD-14 |
| CAP-2 Tuner | `features/tuner`, `app/audio-engine`, `core/pitch` | AD-2, AD-3, AD-4, AD-6 |
| CAP-3 MusicXML import + library | `features/library`, `adapters/score`, `app/data` | AD-5, AD-8, AD-12, AD-16, AD-25 |
| CAP-4 MIDI import | `features/library`, `adapters/score/midi-to-musicxml` | AD-5, AD-12 |
| CAP-5 Range check | `core/music` | AD-4, AD-5 |
| CAP-6 Sheet + names | `features/song`, `app/sheet`, `adapters/score/osmd-renderer` | AD-4, AD-5, AD-9, AD-13 |
| CAP-7 Playback | `app/transport`, `adapters/audio/voices` | AD-2, AD-7 |
| CAP-8 Wait mode | `features/song`, `app/practice`, `core/scoring` | AD-3, AD-6, AD-13, AD-14 |
| CAP-9 Tempo mode | `features/song`, `app/practice`, `app/transport` | AD-6, AD-7, AD-14 |
| CAP-10 Results + history | `features/song`, `core/scoring/metrics`, `app/data` | AD-6, AD-8, AD-14, AD-20 |
| CAP-11 "Vì sao?" | `features/song`, `content/hints.json` | AD-4, AD-6, AD-9, AD-11 |
| CAP-12 Nhạc lý | `features/theory`, `app/practice`, `content/lessons` | AD-2, AD-6, AD-9, AD-11, AD-14 |
| CAP-13 Settings | `features/settings`, `app/stores`, `app/data` | AD-2, AD-4, AD-7, AD-8, AD-16 |
| CAP-14 Offline PWA | `app/pwa`, vite-plugin-pwa config, `public/` | AD-8, AD-10, AD-15 |
| CAP-15 Accounts | `features/auth`, `app/auth`, `app/router`, `server/src/auth` | AD-10, AD-17, AD-22, AD-24 |
| CAP-16 Account library | `app/data`, `adapters/remote`, `server/src/services` | AD-8, AD-16, AD-18, AD-23 |
| CAP-17 Community | `features/community`, `server/src/services` | AD-5, AD-14, AD-21, AD-22, AD-25 |
| CAP-18 Reactions + comments | `features/community`, `server/src/services` | AD-11, AD-21, AD-22 |
| CAP-19 Sheet editor | `features/editor`, `core/score-model`, `app/sheet` | AD-5, AD-7, AD-13, AD-19, AD-20 |
| CAP-20 Create from scratch | `features/editor`, `core/score-model` | AD-19, AD-20 |
| CAP-21 Containerised stack | `compose.yaml`, `Dockerfile`, `server/Dockerfile`, `Caddyfile` | AD-23, AD-24 |
| CAP-22 CI | `.github/workflows/ci.yml` | AD-1, AD-15, AD-24, Repo & CI convention |

## Deferred

- **Production hosting, TLS, backups and CD:** decided when the project is deployed. AD-24 images and env-only config keep any container host possible.
- **Production email provider:** behind the `Mailer` port (AD-17). Open in the spec.
- **Moderation (reports, hiding posts and comments) and privacy obligations (account deletion, export, minimum age, consent):** open in the spec. **Gate:** no public deployment until they are decided. AD-17 keeps user fields minimal and AD-23's cascade keeps deletion a single delete; moderation would add a role and a `hidden` flag without changing AD-21.
- **Storage quotas** (songs, revisions per song, total size): set before public deployment; rate limits (AD-22) apply now.
- **OSMD 3 and Node 26 upgrades:** separate stories, each with the golden fixtures and pitch harness as the gate.
- **Reaction kinds:** a single like or a fixed emoji set. Either fits AD-21's closed union.
- **Rate-limit storage:** Better Auth's default in-memory store while there is one API instance. Revisit with horizontal scaling.
- **Router and i18n libraries, flute sample source:** already settled by the MVP stories.
- **Python music21 conversion:** a non-goal. It would replace `midi-to-musicxml` behind AD-5.
