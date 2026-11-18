---
review: adversarial
target: ../ARCHITECTURE-SPINE.md
units: ../../../../specs/spec-flutepractice/stories.yaml (stories 1–16)
companions_read: [SPEC.md, data-model.md, pitch-and-scoring.md, EXPERIENCE.md]
date: 2026-11-17
---

# Adversarial review: ARCHITECTURE-SPINE (FlutePractice MVP)

## Verdict

The spine is solid on layering, I/O and the audio singleton. It leaves the **derived-score pipeline** under-specified: transpose, ExpectedNote identity and caching, cursor ownership, and Wait-mode resolution. It also leaves the **ownership of mutable config** (A4, naming, active profile, latency) under-specified. In each of these places, two stories can obey every AD to the letter and still produce code that disagrees. Twelve holes are listed below, ranked by likelihood × damage. Holes 1–6 should be closed before story 5 starts.

## Method

For each hole I name two stories (A, B). For each one I write down an implementation that obeys AD-1…AD-12 exactly as written. Then I show where the two meet and break. A hole is listed only when the spine text allows both implementations. The fix is one enforceable rule, written as a sentence that could go into the spine.

Severity: **Critical** = wrong scoring or corrupt history that ships silently. **High** = visible functional break or rework across stories. **Medium** = inconsistency or a latent sync/migration bug. **Low** = cosmetic or local.

---

## H1 — Transpose: written vs sounding, and stale ExpectedNote cache (Critical)

**Pair:** Story 5 (range check + "Dịch giọng +2") × Story 6 (sheet labels) × Story 8 (Wait-mode scoring).

- **Story 5, obeying AD-5** ("Score.musicXml is the single score representation"): implements "Dịch giọng +2" by rewriting the pitches in `Score.musicXml`, so the staff the learner sees is in range (Flow 2 shows the transposed note labelled "Sol"). It *also* sets `Score.transpose = +2`, because data-model.md has that field and AD-4 says "Sounding pitch = written MIDI + score.transpose".
- **Story 8, obeying AD-4:** compares `ExpectedNote.midi + score.transpose` against the measured pitch. That is a **double transposition**: the target is now +4.
- **Alternative Story 5:** sets only `Score.transpose`. Then **Story 6, obeying AD-4**, labels via `naming(writtenMidi)`. The staff and the labels show the untransposed notes ("Mi"), while scoring expects F♯. The learner plays exactly what is printed and gets red.
- **The cache:** AD-5 caches `ExpectedNote[]` in Dexie but says nothing about the key or invalidation. Story 5 might cache sounding MIDI and Story 8 might add the transpose again. Or a later transpose change, or a parser fix in Story 11 (ties in MIDI-converted scores), leaves stale rows. Every `NoteResult.noteIndex` in history then points at a different note.

**Damage:** every transposed song, every re-imported song, and every song touched after a parser change scores wrong or shows wrong history, and nothing errors.

**Proposed rule (tighten AD-4/AD-5):**
> Transposition is applied once, at import or on "Dịch giọng", by rewriting `Score.musicXml` and resetting `Score.transpose` to the instrument's written-to-sounding interval (0 for sáo trúc). `ExpectedNote.midi` stores sounding MIDI. The ExpectedNote cache is keyed by `(scoreId, sha256(musicXml), PARSER_VERSION)` and is rebuilt on any mismatch. A rebuild that changes the note count or order marks earlier PracticeSessions of that score as `legacy` so they are not re-coloured.

---

## H2 — ExpectedNote ↔ rendered note ↔ bar: no shared identity or normalisation policy (Critical)

**Pair:** Story 6 / Story 8 (colouring notes on the OSMD sheet) × Story 9 (most-missed bars, "Luyện lại ô nhịp N").

- **Story 8, obeying AD-5** (ExpectedNote is never read from OSMD): the core parser emits notes in its own order. To colour note `i`, the feature walks OSMD's cursor `i` times. This is allowed, because it reads *position* from OSMD, not ExpectedNotes.
- The core parser and OSMD disagree on **ties** (one note or two?), **chords** (top note or all?), **grace notes**, **multiple voices**, **rests**, and **repeats/voltas** (does ExpectedNote unroll them? OSMD's cursor does follow repeats). From the first disagreement onward, colours land on the wrong notes.
- **Story 9** reports "Ô nhịp 5 khó nhất" using `ExpectedNote.bar`. Is that the 0-based measure index, the MusicXML `number` attribute, or the playback-order bar after unrolling? Dân ca often start with a **pickup bar**, so the index is one less than the printed bar number. **Story 7's** A–B loop is set by dragging over printed bars. "Luyện lại ô nhịp 5" then loops a different bar from the one named.

**Damage:** wrong colours (feedback contradicts the ear), "Vì sao?" opens on the wrong note, and the drill loop targets the wrong bar. That last one breaks the success signal.

**Proposed rule (new AD, or extend AD-5):**
> `core/musicxml` defines the one normalisation policy: first voice of the first part, ties merged, grace notes and rests excluded, chords reduced to the top note, repeats unrolled into playback order. Every ExpectedNote carries `sourceRef = {measureIdx, measureNumber, voice, onsetDivisions}`. `bar` means the printed `measureNumber`. Renderer, cursor and loop code map to notes only through `sourceRef`, never by counting.

---

## H3 — Who owns cursor position? Transport vs Wait-mode advance vs OSMD (High)

**Pair:** Story 7 (transport, cursor, tap-to-jump, A–B loop) × Story 8 (Wait mode) × Story 9 ("Luyện lại" sets the loop).

- **Story 7, obeying AD-7:** `app/transport` keeps a clock-driven `positionBeat`, and the cursor follows it.
- **Story 8:** Wait mode has no clock. AD-7 only says transport "alone converts beats to seconds"; it does not say transport owns *position*. So Story 8 advances the cursor directly on each resolved note (via an app-level OSMD wrapper calling `cursor.next()`), and keeps the current note index in the `session` store.
- Now there are two positions. Pressing Play after Wait mode starts from transport's stale beat. `←/→` and tap-to-jump update one position but not the other. Story 9's "Luyện lại" sets a loop in transport, which Wait mode ignores.
- The store list (settings, profile, library, session, theory) has **no transport store**. Story 7 may put tempo and loop in `session`, and Story 10 may create `useTransportStore`.
- **Related spine gap:** features may not import `adapters/` directly, but no `app/` module is named to wrap `adapters/score/osmd-renderer`. Story 6 has to invent one.

**Proposed rule (tighten AD-7):**
> `app/transport` is the only owner of `{positionBeat, currentNoteIdx, tempoPct, loop, mode, playing}`, exposed through `useTransportStore`. Clock ticks, Wait-mode advances, tap-to-jump, arrow keys, loop changes and Results "Luyện lại" are all transport actions. The OSMD cursor (via `app/sheet`, the only wrapper of `osmd-renderer`) is a read-only projection of `currentNoteIdx`.

---

## H4 — "evaluateHeld" leaves Wait/lesson resolution semantics open (High)

**Pair:** Story 8 (Wait mode) × Story 12 (lesson "Thổi thử"), with Story 9 (Results %) downstream.

AD-6 fixes the function name and the vocabulary but not the semantics. Each of these differences obeys AD-6:

| Question | Story 8 could… | Story 12 could… |
|---|---|---|
| What is a "held" attempt? There is no note duration in seconds in Wait mode, so the >70% rule from pitch-and-scoring has no denominator | ≥ 300 ms of stable frames | ≥ 5 consecutive frames |
| Does `octave` advance the cursor / pass the step? | No (keep waiting) | Yes ("reported separately") |
| Does `offpitch` (within 50c, outside ±10c) advance? | Yes | Yes |
| Which state is persisted when the learner plays wrong first and right later? | Final (`correct`) | n/a |
| What counts as a "miss" for the "Thử chậm hơn?" chip in Wait mode, where `missed` cannot occur? | Wrong attempts per bar | — |

**Story 9** then reports "Đúng 19/24" (Flow 2 implies grading on the *first attempt*). If Story 8 persisted *final* states, the result is always 24/24. Who buffers the frames is also unstated: `evaluateHeld(frames…)` takes an array, but frames arrive by subscription, so each feature writes its own segmentation.

**Proposed rule (tighten AD-6):**
> `core/scoring` exports a pure reducer `heldStep(state, frame, target, cfg) → {state, attempt?}`. An attempt is ≥ `cfg.heldMinMs` of continuously voiced frames. The step advances only on `correct | offpitch`. The **first** attempt's state is the one persisted. Wait mode, lessons and Setup's test note all use this reducer unchanged.

---

## H5 — The worklet's range gate makes octave errors undetectable and "Giữ nguyên" notes unplayable (High)

**Pair:** Story 2 (pipeline) × Story 5 ("Giữ nguyên" keep out-of-range notes) × Story 8 (octave errors, Wait mode).

- **Story 2, obeying AD-3** ("after gating, clarity filtering … per pitch-and-scoring.md"): pitch-and-scoring step 4 accepts a frame only if "the frequency is within the selected flute's range". So the worklet emits `hz: null` outside the profile range.
- **Story 8** must report overblown notes as `octave` (CAP-8 success). An overblow on any of the top notes lands above the range and becomes `null`, so it is reported as silence, never as an octave error.
- **Story 5** lets the learner choose "Giữ nguyên". **Story 8's** Wait mode then waits forever on a note the pipeline is not allowed to hear, and there is no skip.

**Proposed rule (tighten AD-3):**
> The worklet's frequency gate is the flute profile range widened by one octave each side (so octave errors stay visible). Range-vs-score checks belong only to `core/music`. Wait mode must offer a skip for any ExpectedNote outside the active profile's range.

---

## H6 — Engine config has no single owner: A4, tông, noise gate, mid-session changes (High)

**Pair:** Story 3 (Tuner "A4 and tông selectors") × Story 4 (profile + A4 calibration) × Story 15 (noise gate), plus any running practice session.

- AD-3 says the worklet emits `midi`, so the worklet needs f_A4, the gate threshold and the range. AD-2 names who owns the engine, but **not who pushes config to it**.
- **Story 3** reasonably keeps the Tuner's A4/tông selectors as local screen state and calls a new `engine.configure({a4})`. Or it leaves the worklet alone and recomputes cents from `hz` in the feature. That recompute is "using core/pitch", so AD-1 is obeyed.
- **Story 4** writes `InstrumentProfile.f_A4`. The Tuner now shows a different A4 from the one the scorer uses. Changing the Tuner's tông does not change the active profile, so fingering diagrams on Song disagree with the Tuner.
- **Mid-session:** the learner changes A4, the noise gate or the profile during a run, or taps "Thử chậm hơn?" in Theo nhịp mode (Story 8 chip × Story 10). `PracticeSession` holds one `profileId` and one `tempo %`. The NoteResult cents in that session are then measured against two references, and on-time scoring changes in the middle of the run.

**Proposed rule (tighten AD-2):**
> `app/audioEngine` derives its worklet config (f_A4, gate, range) only from the settings/profile stores through one internal subscription. Features never configure the engine, and Tuner selectors are store actions on the active profile. A practice run snapshots `{profile, ScoringConfig, latencyOffsetMs, tempoPct}` at start. Any change to these during a run ends the run (it is saved only if complete), except tempo, where transport re-anchors at the current beat and the session stores the tempo per note.

---

## H7 — Note naming has two owners, and the active profile has no home (Medium-High)

**Pair:** Story 4 (profiles) × Story 15 (naming settings) × Story 6 (labels).

- data-model.md puts "note-naming style" on **InstrumentProfile** *and* "naming options" on **Settings**. AD-4's `naming(midi, profile, settings)` takes both and does not say which one wins.
- **Story 4** writes the naming style on the profile. **Story 15** writes it to Settings. **Story 6** reads one of the two, and toggling the other "does nothing".
- The data model has no `activeProfileId` anywhere. One story adds `Settings.activeProfileId`, another adds `InstrumentProfile.isActive`. Both are valid under AD-8 (see H11).

**Proposed rule:**
> Naming options live only in `Settings`. `InstrumentProfile` holds only physical facts (tông, holes, f_A4, range). The active profile is `Settings.activeProfileId`, and `naming()` reads style from settings and fingering from the profile.

---

## H8 — Time semantics: what PitchFrame.t means, what the latency offset means, and double compensation (Medium-High)

**Pair:** Story 2 (worklet timestamps) × Story 10 (tap calibration + compensation) × Story 12 (Gõ nhịp taps).

- AD-3 says `t` is in AudioContext seconds but not **which instant**. It could be the start, centre or end of the 2048-sample window (43 ms wide), before or after the 3–5-frame median delay (another ~20–40 ms). Story 2 picks "end of the newest hop". Story 10 assumes "sound onset". That is a systematic error of 40+ ms against a ±100 ms on-time window.
- pitch-and-scoring says to compensate with `baseLatency + outputLatency` *and* offers tap calibration. **Story 10** stores a calibrated offset (which already contains output latency). The **scoring adapter**, obeying AD-7 ("applied in exactly one place"), applies the offset *plus* `outputLatency`. That is still technically one place, but it subtracts output latency twice.
- **Story 12's** Gõ nhịp taps are not frames, so AD-7's one place does not cover them. Story 12 either ignores the offset (taps are marked late on Bluetooth headphones) or applies it locally, which makes a second place.

**Proposed rule (tighten AD-3/AD-7):**
> `PitchFrame.t` is the estimated AudioContext time of the sound at the centre of the analysis window, with the median-filter delay already subtracted in the worklet. `Settings.latencyOffsetMs` is the single total correction (measured − expected); `baseLatency`/`outputLatency` serve only as its default when uncalibrated. It is applied by one function `core/timing.align(t, offset)`, which both the scoring adapter and the tap exercises call.

---

## H9 — Run boundaries, loops, and metric definitions (Medium-High)

**Pair:** Story 8 (live colouring) × Story 9 (Results, history, personal best) × Story 10 (on-time %).

- Flow 3 loops bar 9 six times. Is that one PracticeSession with six NoteResults per note index, or six sessions? Is a run stopped half-way persisted? Story 9 can choose either answer, and **"personal best"** then compares a 1-bar loop's 100% against full-song runs (a false gold rim).
- AD-6 fixes `NoteState` but not the **metrics**. Does `offpitch` count toward "% notes correct"? Is "mean cents" averaged over `correct` only, or `correct + offpitch`? Does on-time % include missed notes? Stories 9 and 10 each compute these inside `features/song`, which AD-1 does not stop, because metrics are not listed as "music logic".
- AD-3 allows "note resolved" facts into stores, but does not say which store accumulates them. Story 8 keeps them in a component ref; Story 9 expects them in `useSessionStore`.

**Proposed rule (extend AD-6):**
> A run is one pass from the start position to the song end or loop point B. Each loop pass is its own PracticeSession with `abSection` set, and runs stopped early are discarded. NoteResult is unique on `(sessionId, noteIdx)`. `core/scoring/metrics.ts` alone defines %correct = (correct + offpitch) / scored, meanCents over correct ∪ offpitch, and on-time % over notes with a detected onset. Personal best compares only sessions with equal `abSection`.

---

## H10 — NoteResult field semantics are underdetermined (Medium)

**Pair:** Story 9 (persists NoteResult) × Story 14 ("Vì sao?" from Results and history).

data-model.md has "measured pitch, cent deviation". Story 9 stores `measuredHz` and cents relative to the *nearest* note. Story 14 needs the *detected note* ("Bạn thổi Fa") and the deviation *from the target* ("Phô +22c"). For octave errors it also needs the deviation after folding the octave. Both stories obey AD-4 ("numeric") and the units convention.

**Proposed rule:**
> NoteResult stores `measuredMidi` (fractional, sounding, the median over the attempt) and `centsFromTarget` (after folding to the target's octave when the state is `octave`). Nothing else is persisted, and the detected name is always `naming(round(measuredMidi))`.

---

## H11 — Undeclared persisted fields slip past AD-8; starter songs have two owners (Medium)

**Pair A:** Story 7 ("tempo remembered per song") × Story 5 (starter songs "can't be deleted, only hidden") × Story 11 ("Thử nghiệm" marker).

None of these fields exist in data-model.md. Dexie only versions *indexes*, so Story 7 adds `score.tempoPct` and Story 11 adds `score.experimental` **without any `version(n).upgrade()`**. That literally obeys AD-8, but there is no schema, the shape drifts (`tempoPct` vs `tempoPercent`), and phase-3 sync breaks.

**Pair B:** Story 5 (starter songs) × Story 9 (history `scoreId`).

AD-9 makes starter songs content and AD-8 makes Score a repository record with `randomUUID()` ids. Story 5 seeds starters into Dexie with fresh UUIDs on each install, or reads them live from `content/` with content ids. After a content update (the real fingering chart arrives, or a corrected starter song), either the history detaches or ExpectedNote indices shift (see H1).

**Proposed rule (tighten AD-8):**
> Every persisted field is declared in one `core/schemas` type per table, and repositories validate writes against it; adding a field means updating data-model.md and the schema. Starter songs are seeded into `Score` with the deterministic id `starter:<contentId>` and a `contentVersion`. A content version bump rewrites `musicXml` through the H1 cache-rebuild path.

---

## H12 — NoteState "only vocabulary" collides with non-note feedback and core string output (Medium-Low)

**Pair A:** Story 3 (Tuner zones green/amber/red at ±10/±25c) × Story 12 (Gõ nhịp early/on-time/late).

AD-6 says `NoteState` is *the only* result vocabulary and that colours map from it 1:1. Story 3 then maps amber to `offpitch` and red to `wrong` (a ±30c tone is labelled "wrong"). Story 12 forces taps into `correct/missed`. Alternatively the stories invent their own states and break the letter of AD-6. Either way, the screens' glyphs and words diverge.

**Pair B:** Story 6 (core/naming returns "bịt 3 lỗ") × Story 15 (EN language).

Core cannot import `t()`, so Story 6 hard-codes Vietnamese fingering names in `core/`. AD-11's "components contain no string literals" does not cover core. English users then see Vietnamese fingering names.

**Proposed rule:**
> `NoteState` is the only vocabulary for *scored notes*. Live tuning uses `TuneZone = 'in' | 'near' | 'far'` and taps use `TapTiming = 'early' | 'ontime' | 'late'`, all defined in `core/` with 1:1 glyph+word+colour maps. `core/naming` returns `{key, params}` tokens rendered through `t()`, never display strings.

---

## Lower-ranked observations (not ranked as holes)

- **Lesson target encoding** (Stories 12/13): AD-9 types the step list but does not say whether a "play" target is absolute MIDI or a scale degree relative to the profile's tông. EXPERIENCE says targets "always match the flute in their hands". Suggested fix: "Lesson play targets are written MIDI, validated against the active profile's range at load, falling back to Chọn đáp án when out of range."
- **Hint → lesson mapping** (Story 14 × Story 13): the lesson ids Story 14 links to must be stable content keys, with the mapping in `content/` and not in `features/song`.
- **Mic stop/restart on every subscribe change** (AD-2): toggling Nghe↔Chờ re-runs `getUserMedia`, which may re-prompt on some Safari builds. Consider keeping the track alive for a short grace period. Verify in Story 16.

## Summary table

| # | Hole | Stories | Severity | L×D rank |
|---|---|---|---|---|
| H1 | Transpose written/sounding + ExpectedNote cache key | 5 × 6 × 8 (+11) | Critical | 1 |
| H2 | ExpectedNote ↔ rendered note/bar identity & normalisation | 6 × 8 × 9 × 7 | Critical | 2 |
| H3 | Cursor/position ownership; no transport store; no OSMD app wrapper | 7 × 8 × 9 | High | 3 |
| H4 | Wait/lesson held-note resolution semantics | 8 × 12 × 9 | High | 4 |
| H5 | Worklet range gate kills octave errors; "Giữ nguyên" infinite wait | 2 × 5 × 8 | High | 5 |
| H6 | Engine config owner (A4/tông/gate); mid-session changes | 3 × 4 × 15 × 8/10 | High | 6 |
| H7 | Naming on profile and Settings; no active-profile home | 4 × 15 × 6 | Medium-High | 7 |
| H8 | PitchFrame.t instant; latency offset definition; taps | 2 × 10 × 12 | Medium-High | 8 |
| H9 | Run boundaries, loops, metric definitions, personal best | 8 × 9 × 10 | Medium-High | 9 |
| H10 | NoteResult field semantics | 9 × 14 | Medium | 10 |
| H11 | Undeclared fields bypass AD-8; starter-song identity | 5 × 7 × 11 × 9 | Medium | 11 |
| H12 | NoteState monopoly vs zones/taps; core string output | 3 × 12 × 6 × 15 | Medium-Low | 12 |
