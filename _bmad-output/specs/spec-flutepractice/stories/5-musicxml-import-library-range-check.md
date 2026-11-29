---
title: 'MusicXML import, score parsing, Library with starter songs, range check'
type: 'feature'
created: '2026-11-18'
status: 'done'
route: 'dispatch'
baseline_commit: 'a359dbf577aa8ac0393e1d33ccf5fc135307ffa0'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture/architecture-FlutePractice-2026-11-17/ARCHITECTURE-SPINE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `#/library` is a placeholder. A learner can't bring in a song, there are no starter songs, and later stories (sheet, playback, Wait mode) have no parsed score or `ExpectedNote` list to work from (CAP-3, CAP-5).

**Approach:**
- A pure `core/musicxml` parser turns MusicXML into `ExpectedNote[]` following AD-13, and a range check offers a transpose (AD-4/5).
- An `adapters/score` reader handles size, extension, `.mxl` unzip and XML parsing.
- Repositories cover `Score` and `ExpectedNote`. The Dexie v1 tables already exist, so no version bump.
- A library store, a Library screen with starter songs, a global full-window drop zone, and an Import dialog whose preview shows a summary and any out-of-range notes.

## Decisions (human, 2026-11-18)

- **Starter songs:** I transcribe three traditional dân ca, "Trống cơm", "Lý cây đa" and "Bèo dạt mây trôi", as simple single-line MusicXML.
  - Each carries a `provisional: true` content flag until the human checks it by ear.
  - Replacing one is a `contentVersion` bump.
- **Import preview:** a text summary only, with no sheet or OSMD:
  - title, key, time, tempo, note count, lowest–highest note;
  - the out-of-range notes listed by bar.
- **Delete:** imported songs get "Xoá" with a one-step confirm. Starter songs cannot be deleted. Hiding starters is deferred.
- **Scope:** keep the full spec as one story (about 3,300 tokens, accepted).

## Boundaries & Constraints

**Always:**
- **Parse rules (AD-13):**
  - Part 1, voice 1, top note of a chord. Ties are merged into the first note. Grace and cue notes and rests are skipped.
  - `<backup>`/`<forward>` move the time cursor. `<divisions>` changes mid-score are honoured.
  - Sounding midi = written pitch + `<transpose>` chromatic + 12·octave-change.
  - Repeats are unrolled: forward/backward barlines, `times`, and volta `<ending number="1,2">`. `passIndex` counts the passes over a measure. D.C./D.S./coda are not unrolled.
  - **Beat unit = quarter note**, matching `originalTempoBpm`. `beatInMeasure` counts from the measure's actual start, so a pickup starts at 0. `startBeat` is cumulative over the unrolled timeline.
- **Other parse rules:**
  - `PARSER_VERSION = 1` is exported from `core/musicxml`.
  - Only score-partwise is supported.
  - Title comes from `work-title`, then `movement-title`, then the file name without its extension.
  - Tempo comes from the first `<sound tempo>`, else 100. Time and key come from the first `<attributes>`, else 4/4 and 0.
- **Storage:** `Score.musicXml` is the decoded, uncompressed XML text with the BOM stripped, never rewritten. Accepting a transpose sets only `Score.transpose`. `ExpectedNote` rows are cached per `(scoreId, transpose, PARSER_VERSION)`, rebuilt on mismatch, and deleted with their score.
- **Import checks:**
  - Extensions `.musicxml`, `.xml`, `.mxl`.
  - `File.size` ≤ 5 MB is checked before reading.
  - For `.mxl`, the root file comes from `META-INF/container.xml` (else the first non-META `.xml`). The decompressed size is capped at 20 MB.
- **Errors (AD-12):**
  - New `ErrorCode`s: `import.tooLarge`, `import.unsupported`, `import.badFile`, `import.noMelody`. Each has `error.<code>.title`/`.next` in vi and en.
  - Nothing throws across layers. Every error state keeps a "Chọn file khác" button.
- **Range (CAP-5):**
  - Out of range = sounding midi outside `rangeOf(loadChart(active tông, holes))`.
  - The suggestion is the smallest |k| (ties → positive) in −12..+12 that puts every note in range. "Dịch giọng {k}" and "Giữ nguyên" are offered.
  - If no k fits, only "Giữ nguyên" is offered, with a note saying so.
  - The preview lists the affected notes by `measureLabel` and name token, with a count-based higher/lower line using `{address}`.
- **Starter songs:**
  - Each is a schema-validated content file in `src/content/songs/` (schemaVersion, slug, title, originKey, difficulty 1–3, contentVersion, provisional, musicXml), bundled so the JS glob precaches it.
  - Upserted at boot as `starter:<slug>` when `contentVersion` changes, keeping history (AD-8/9/15). An unreadable schemaVersion → `content.schema`, skipped, app keeps running.
- **Persistence:** `navigator.storage.persist()` is requested on the first successful import (AD-8).
- **UI and layers:** every string goes through `t()`. Targets ≥ 44px. Esc closes the dialog, focus is trapped while it's open and returned to its opener. Layer rules hold: the feature goes via `app/library/`, never `adapters/`.

**Never:**
- No OSMD or sheet rendering. Outlining notes on the sheet is story 6.
- No MIDI (story 11). A `.mid` file → `import.unsupported`.
- No Dexie version bump, no change to the `Score`/`ExpectedNote` fields or the NoteKey format.
- No cross-origin fetches. No new dependency except `fflate@0.8.3`, pinned exactly.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Happy .musicxml | 40 KB valid file, in range | Preview → "Lưu vào thư viện" → card appears, survives reload | N/A |
| Happy .mxl | Zipped score with container.xml | Same as above, stored XML uncompressed | N/A |
| Too large | 6 MB file | No read attempted | `import.tooLarge` + "Chọn file khác" |
| Wrong type | `.mid`, `.pdf` | — | `import.unsupported` |
| Corrupt | Malformed XML, broken zip, timewise, zip > 20 MB inflated | — | `import.badFile` |
| No melody | Part 1 voice 1 has only rests | — | `import.noMelody` |
| Out of range | 1 note below range | "Có 1 nốt thấp hơn sáo của {address}" + "Dịch giọng +2" / "Giữ nguyên"; accept → transpose 2, all in range | N/A |
| Drop on any screen | File dragged over window | Full-window drop zone; drop opens Import dialog | Drag leave hides it |

</frozen-after-approval>

## Code Map

- `src/core/schemas/score.ts`, `expected-note.ts` -- existing `Score`/`ExpectedNote` + validators; reuse unchanged.
- `src/core/schemas/validate.ts` -- home-made `Check` toolkit (`shape`, `oneOf`, `optional`…, `validator()` → `content.schema`); use for the song content schema.
- `src/core/errors.ts` -- `ERROR_CODES` union; add import codes. `src/app/i18n/i18n.test.ts` enforces catalog parity and `error.<code>.title/.next`; keys `^[a-z][a-zA-Z]*(\.[a-zA-Z]+)+$`.
- `src/core/music/index.ts` -- `rangeOf`, `inRange`, `naming()` / `NameToken`. Add pure range-check/suggest helpers here.
- `src/core/result.ts` -- `ok`/`err`/`Result`.
- `src/adapters/storage/db.ts` -- v1 already has `Score` (`id, source, importedAt`) and `ExpectedNote` (compound `[scoreId+transpose+parserVersion+noteKey]`, index `[scoreId+transpose+parserVersion]`, `scoreId`). `toWriteError` for failures. Do not edit `SCHEMA_V1`.
- `src/adapters/storage/profile-repo.ts` -- repo pattern to copy (validate on write, skip invalid on list, never throw).
- `src/app/storage/boot.ts` -- `bootStorage()` hydrates stores; add starter upsert + library hydrate.
- `src/app/content/fingering.ts` -- `loadChart(tong, holes)`; `src/app/stores/profile-store.ts` -- `useActiveProfile()`.
- `src/app/stores/*-store.ts` -- zustand 5 pattern: actions get db via `useStorageStore.getState().db`, return `Result`, `recordErrorCode` on failure.
- `src/features/library/LibraryScreen.tsx` -- placeholder to replace. `src/app/router/routes.ts` -- `hrefs.song(id)` for card links.
- `src/App.tsx` -- composition root; mount the global drop zone + Import dialog here (next to `StorageNotice`/`UpdateBanner`).
- `src/ui/base.css` -- `.button--primary/--secondary`, `.card`, `.notice--error`, `.visually-hidden`; `ui/tokens.css` for colours. No dialog primitive exists yet.
- `src/content/i18n/{vi,en}.json` -- add `library.*`, `import.*`, `error.import*` keys.
- `vite.config.ts` -- `PRECACHE_GLOBS`; songs bundled as JS need no glob change. `scripts/check-bundle.mjs` enforces the budgets.
- `eslint.config.js`, `scripts/lint-rules.test.ts`, `config-bridge.ts` -- do not change.

## Tasks & Acceptance

**Execution:**
- [x] `package.json` -- add `fflate@0.8.3` exact -- `.mxl` unzip.
- [x] `src/core/errors.ts`, `src/content/i18n/{vi,en}.json` -- import error codes + strings for library, import and range -- AD-11/12.
- [x] `src/core/musicxml/{xml-node.ts,parse.ts,index.ts}` -- `XmlNode` minimal tree type, `parseScore(root, fileName)` → `Result<{meta, notes}>` per Always rules, `PARSER_VERSION`, `transposeNotes(notes, k)` -- core stays DOM-free.
- [x] `src/core/music/range-check.ts` -- `checkRange(notes, range)` → out-of-range list + `suggestTranspose` -- CAP-5.
- [x] `src/test-fixtures/musicxml/*.musicxml` + `src/core/musicxml/parse.test.ts` -- golden fixtures (ties, repeat with volta, pickup, two voices, chords, grace, divisions change, transpose element) with expected NoteKey/midi/beat tables, shared with story 6.
- [x] `src/adapters/score/{read-file.ts,mxl-unzip.ts,xml-tree.ts}` + tests -- size/extension checks, unzip with inflate cap, DOMParser → `XmlNode`, typed errors.
- [x] `src/adapters/storage/{score-repo.ts,expected-note-repo.ts}` + tests -- CRUD, cascade delete, cache get/replace by key.
- [x] `src/core/schemas/song-content.ts`, `src/content/songs/*.json`, `src/app/content/songs.ts` + content test -- load and validate starters.
- [x] `src/app/library/import.ts`, `src/app/stores/library-store.ts`, `src/app/storage/boot.ts` -- import pipeline, save with transpose, delete, starter upsert, hydrate, `persist()`.
- [x] `src/ui/Dialog.tsx`, `src/ui/DropZone.tsx` -- reusable modal (focus trap, Esc, one level) and full-window overlay.
- [x] `src/features/library/{LibraryScreen,SongCard,ImportDialog}.tsx` + tests, `src/App.tsx` -- Library list (starters first, then imports newest first, empty "Bài của bạn" zone), "Nhập bài" button, preview/range/error states.

**Acceptance Criteria:**
- Given a fresh install, when the Library opens, then the starter songs show with difficulty dots and origin line, and they still show offline after a reload.
- Given an imported song, when the app reloads, then its card is still in the Library, and its ExpectedNotes for the current transpose are cached under `PARSER_VERSION`.
- Given out-of-range notes and an accepted suggestion, when the song is saved, then `checkRange` over the transposed notes returns none.
- Given an imported song, when the learner chooses "Xoá" and confirms, then the score and its ExpectedNote rows are gone, and starter cards offer no delete.
- Given `npm run check`, then typecheck, lint (incl. no-literals and boundaries), tests and bundle budgets pass.

## Implementation Notes

- **Measure length** is the measure's actual content (max cursor over all voices), so an underfull bar (not only a pickup) is as long as its notes. An empty bar falls back to the time signature.
- **Tie merging** happens on the unrolled timeline: a tie-stop merges only into an open tie of the same sounding midi that ends exactly where it starts. Otherwise it becomes a new note.
- **`.mxl` inflate cap:** declared entry sizes are checked against the 20 MB budget before inflating. fflate allocates exactly the declared size and never grows the buffer, so an archive that lies about its size can't get past the cap.
- **Starter songs** ship without a DOCTYPE, so no DTD URL lands in the bundle (`check-bundle` same-origin gate). Each one is its own lazy JS chunk, precached by the `**/*.js` glob. The ExpectedNote cache for a starter is rebuilt whenever its content changes, because the cache key has no contentVersion.
- **Initial bundle:** `ImportDialog` is lazy, which keeps fflate out of the initial JS. Boot pulls in only the DOMParser tree builder and the parser.
- **Melodies:** the three starter transcriptions are simple pentatonic single-line versions that fit a 6-hole sáo Rê (D5–E6). They are `provisional: true` and need a by-ear check; replacing one means bumping its `contentVersion`.
- **Matrix audit (orchestrator):** added an end-to-end `.mxl` test (`src/app/library/library.test.ts`: read → save → reload, stored XML uncompressed). `npm run check` passes: 39 test files, 432 tests, none skipped.

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter, edge-case-hunter, verification-gap), 2026-11-18.

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | `unroll`: a backward repeat after a volta jumps back to the first section's start | medium | Traced: in `\|: A \| B(1.) :\| C(2.) \| D \| E :\|`, B is skipped on pass 2, so `repeatStart`/`pass` are never reset. E jumps to A with pass 3 (blind + edge + verif-gap). | patch |
| 2 | `ly-cay-da.json` measures numbered 0,2..11, so bar "1" is missing | medium | Confirmed from the measure numbers in the content file. Every bar label is off by one. | patch |
| 3 | Dialog: Esc and Tab trap stop working once the focused body button unmounts (choose→reading) | medium | `onKeyDown` is on the dialog div. The "Chọn file" button unmounts on phase change, so focus falls to body. | patch |
| 4 | Duplicate noteKeys when voice-less notes overlap after `<backup>` (Dexie PK collapses rows) | low | A note without `<voice>` defaults to 1. Overlapping onsets give the same key, and `bulkPut` keeps only the last. Rare, but the fix is direct. | patch |
| 5 | `upsertStarter`: Score updated, then the cache replace fails, so the old content's cache is served forever | low | Same cache key, and the contentVersion check skips the retry. Only on an IDB write failure. Fix: clear the cache before the put. | patch |
| 6 | Key/time only from the first `<attributes>` | low | Matches the frozen rule as written. Rare. Rejected. | reject |
| 7 | Tempo ignores `<metronome>` / mid-piece `<sound>` | low | Spec says the first `<sound tempo>`, else 100. Rejected. | reject |
| 8 | Non-UTF-8 files (an `encoding=` declaration, or UTF-16 without a BOM) rejected as `import.badFile` | low | Confirmed: `decodeXmlBytes` ignores the XML declaration. Legacy exports exist. Direct fix. | patch |
| 9 | `.mxl` container `full-path` with a leading `./` or `/`, or percent-encoding | low | Real but rare. Direct normalisation. | patch |
| 10 | Timewise reported as damaged | false | The spec supports partwise only, and `import.badFile` is the intended code. | reject |
| 11 | Out-of-range list has one row per note, repeated per pass | medium | Confirmed in `Preview`: no grouping and no pass de-dup. The spec says "listed by bar". | patch |
| 12 | No profile (drop during setup) → range section silently missing | low | Only before first-run setup. Rare. Rejected. | reject |
| 13 | DropZone hides on any `dragleave` whose `relatedTarget` is null (Safari reports null in-window) | medium | Safari reports null `relatedTarget` on dragleave, so the overlay flickers. Rely on the depth counter only. | patch |
| 14 | A backdrop click discards the preview, or an in-flight save, which then rewrites the hash | medium | `onMouseDown` on the backdrop closes unconditionally. Esc and ✕ remain. | patch |
| 15 | Delete confirm stays enabled during the remove (double call); focus lost on unmount | low | A double remove is harmless (idempotent delete). Disabling while pending is direct; focus loss rejected as low. | patch |
| 16 | Orphan starter rows (slug removed from content) are hidden and kept forever | low | Only when a starter is removed in a later build. | defer |
| 17 | Corrupt stored starter row resets the transpose | low | Needs an invalid stored row. Rare. Rejected. | reject |
| 18 | `.mxl` under-declared `originalSize` safety is untested; fflate truncates silently | maybe-false | Would settle with a patched-central-directory fixture asserting `import.badFile` and bounded memory. | defer |
| 19 | Parse runs synchronously, so "Đang đọc file…" may never paint | low | Real for large files. Direct fix: yield once before parsing. | patch |
| 20 | English "1 note(s) are lower…", "{n} sharp(s)" | low | Cosmetic. Direct rephrase in en.json. | patch |
| 21 | Re-importing the same file creates indistinguishable duplicates | low | Duplicates allowed by design. Rejected. | reject |
| 22 | Refusing a starter delete reports `storage.write` | low | The UI never offers it. Rejected. | reject |
| 23 | Range changes while the preview is open leave a stale transpose | false | The dialog is modal and the profile can't change while it is open. | reject |
| 24 | `saveImport` rejecting leaves Save disabled | false | The repos never throw, and `crypto.randomUUID` exists under the required HTTPS. | reject |
| 25 | Import saved during boot vanishes when hydrate runs | false | Saving needs a click on a preview long after the boot hydrate. Not reachable in practice. | reject |
| 26 | Negative `<duration>` moves the cursor backwards | low | Malformed input. Direct clamp. | patch |
| 27 | Library `loaded` not asserted when the DB can't open (verif-gap) | low | Confirmed there is no assertion. | patch |
| 28 | Stale-read ticket guard / re-drop while open untested (verif-gap) | low | Confirmed there is no test. | patch |
| 29 | DropZone nested enter/leave depth untested (verif-gap) | low | Confirmed. Pairs with #13. | patch |
| 30 | Cache-write partial-failure fallbacks untested (verif-gap) | low | Deliberate soft fallbacks, narrow trigger. | defer |
| 31 | `inRange` duplicated in range-check.ts | low | Same behaviour today, and a value import would create a cycle. Rejected. | reject |
| 32 | Duplicate-noteKey claim on the AC (edge, claim) | low | Same root cause as #4. | patch (#4) |
| 33 | Esc claim on the spec task (edge, claim) | medium | Same root cause as #3. | patch (#3) |

## Design Notes

`XmlNode = { name: string; attrs: Record<string,string>; children: XmlNode[]; text: string }`. The adapter builds it from `DOMParser`, so `core/musicxml` stays pure and is fed directly in tests. Volta unroll in golden example `|: A | B :|` with ending 1 on B and ending 2 on C gives `A(p0) B(p0) A(p1) C(p0)`. `passIndex` counts visits to that measure, not the repeat number.

## Verification

**Commands:**
- `npm run check` -- expected: all steps pass.
- `npx vitest run src/core/musicxml src/adapters/score src/adapters/storage` -- expected: golden and repo tests green.

**Manual checks (if no CLI):**
- `npm run dev`: drag a `.mxl` over the window → overlay. Drop → preview → save → card. Reload → card persists. Drop a 6 MB file → "Chọn file khác".
