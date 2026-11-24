---
title: 'Results, practice history and drill loop'
type: 'feature'
created: '2026-11-24'
status: 'done'
baseline_commit: 'edd30fc9d2305982b4ab46848a2cf0f400ada76e'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/specs/spec-flutepractice/data-model.md'
  - '{project-root}/_bmad-output/specs/spec-flutepractice/pitch-and-scoring.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A finished Chờ run colours the sheet, then vanishes. The learner gets no score, no idea which bars to drill, and no record of progress (CAP-10).

**Approach:**
- `core/scoring/metrics.ts` (pure): run metrics per pitch-and-scoring.md, most-missed bars, personal-best / first-run verdict.
- `adapters/storage/practice-repo.ts`: saves a `PracticeSession` + its `NoteResult` rows in one transaction, lists a song's sessions newest first, deletes a song's history.
- `app/practice` saves every *finished* run (never discarded ones) and publishes the Results to `usePracticeStore`.
- `features/song`: a Results sheet (ring, three metrics, most-missed bars with "Luyện lại ô nhịp {n}", "Chơi lại cả bài") and a "Lần luyện" history list.
- `features/library`: each song card shows its best score and last practised date.

## Decisions (human, 2026-11-24)

- **Results on loops:** the sheet opens only when listening ends — at the song end, or when the learner stops (Esc / stop) after ≥ 1 finished loop pass, showing the *last* finished pass. Loop passes keep saving and drilling is never interrupted. A stop with no finished pass shows nothing.
- **Library card:** included — "Tốt nhất {pct}% · {date}" (best % correct over all the song's sessions, last session date); nothing when the song has no history.
- **History placement:** a collapsible "Lần luyện" section under the sheet at every width.
- **Scope:** one story (about 2,400 tokens, accepted).

## Boundaries & Constraints

**Always:**
- **Metrics:** % correct = (correct + offpitch) / run notes; mean cents = mean |centsFromTarget| over correct + offpitch (null if none); % on time is null in Chờ and shows "—" with "Chế độ Chờ không chấm nhịp".
- **Most-missed bars:** misses = wrong + octave + missed, grouped by unrolled bar (`measureIndex:passIndex` from noteKey). Top 3 bars with ≥ 1 miss, by misses desc, then miss share desc, then play order. Label = `measureLabel`.
- **Luyện lại:** sets the transport loop on that bar's timeline index, seeks to it, closes the sheet, stays in Chờ. Tempo unchanged.
- **Chơi lại cả bài:** clears the loop, seeks to the start, closes the sheet and starts listening (it is a gesture).
- **Verdict:** compared with earlier sessions of the same score, mode and `abSection` (AD-14). None earlier → "Lần đầu — đây là điểm xuất phát của bạn." Strictly above the earlier best → gold ring rim + "Tốt nhất từ trước tới giờ".
- **Persistence (AD-8):** session + rows written atomically through the repo, validated by `core/schemas`. `abSection` = loop bars' `measureIndex` range, null without a loop. `snapshot.offsets` from `Settings.device` (null mic offset → 0). `requestPersistentStorage()` after the first saved session. Deleting an imported song also deletes its sessions and rows. A save failure shows Results anyway plus an `ErrorNotice`.
- **Results sheet:** one level only, Esc / ✕ closes it and keeps the colouring; focus trapped; every string through `t()` (vi/en); targets ≥ 44px; ring shows glyph+word legend, not colour alone (AD-6).
- **History:** "Lần luyện" lists the song's sessions newest first (date-time, mode, section "Cả bài" or "Ô {a}–{b}", % correct, mean cents), reloaded after a save; empty state text when none.

**Never:**
- No Theo nhịp, on-time scoring or latency (story 10); no "Vì sao?" or "Học thêm" links (story 14).
- No mini-staff thumbnails in the bar list (label text only); no re-colouring the sheet from a past session.
- No Dexie version bump: the v1 tables and indexes already fit.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| First finish | 24 notes: 17 correct, 2 offpitch, 4 wrong, 1 octave; no history | Saved; Results 79%, "Lần đầu…"; bar list ranked | N/A |
| Personal best | Earlier best 72% same section; now 91% | Gold rim + "Tốt nhất…" | N/A |
| Other section | Best 95% on loop bars 3–4; full-song run 80% | Not compared; first full-song → "Lần đầu" | N/A |
| Clean run | All correct | Bar list shows "Không có ô nhịp nào sai" | N/A |
| Discarded | Stop mid-run | Nothing saved, no Results | N/A |
| Drill | Tap "Luyện lại ô nhịp 9" | Loop = bar 9, cursor at its first note, sheet closed | N/A |
| Reload | Finish run, reload page | Run listed in "Lần luyện" | N/A |
| Save fails | DB write rejects | Results shown + error notice; nothing half-written | Result, no throw |

</frozen-after-approval>

## Code Map

- `src/core/schemas/{practice-session,note-result}.ts` -- `PracticeSession`, `AbSection`, `RunSnapshot` (persisted shape, needs non-null profile + offsets), `NoteResult`, validators. Unchanged.
- `src/adapters/storage/db.ts` -- v1 has `PracticeSession: 'id, scoreId, profileId, at, [scoreId+at]'`, `NoteResult: '[sessionId+noteKey], sessionId'`. Use `toStorageError`/`toWriteError`. Repo pattern: `score-repo.ts` (+ `score-repo.test.ts` with fake-indexeddb). Extend `score-repo.remove` transaction (or `library-store.remove`) to cascade sessions/rows.
- `src/core/scoring/wait-run.ts` -- `WaitRun.notes/results/status`, `barKeyOf`. New `metrics.ts` beside it, exported via `index.ts`.
- `src/app/practice/wait-session.ts` -- `publish()` sees `status` go `finished` (two places in `onFrame`: `ended` and `wrapped`). Save there via an injected `saveRun` dep (keeps the session testable with `fakeSource()`). `store.ts` -- add `results summary` (`metrics`, `bars`, `verdict`, `saveError`, `sheetOpen`). Store `RunSnapshot.profile` may be null → skip saving, still show Results.
- `src/app/practice/index.ts` -- wire `saveRun` with `useStorageStore.getState().db`, `useSettingsStore` device offsets, transport `bars`/`loop` for `abSection`.
- `src/app/transport/transport.ts` -- `setLoop({startMeasure,endMeasure})` takes **timeline** indices (l.444); `seek`, `bars` in store. Map a bar key → timeline index via `bars` (`measureIndex`+`passIndex`).
- `src/ui/Dialog.tsx` -- focus trap/Esc; add a `variant="sheet"` (slides up from bottom) rather than a new component.
- `src/features/song/{SongScreen,WaitPanel}.tsx` -- mount `ResultsSheet` and `PracticeHistory`; WaitPanel's live-region summary stays.
- `src/app/storage/persist.ts` -- `requestPersistentStorage()`.
- `src/features/library/{SongCard,LibraryScreen}.tsx` -- add the best/last line; load summaries once via the repo (`listForScore` or a `summaries()` over the `[scoreId+at]` index).
- `src/content/i18n/{vi,en}.json` -- `song.results.*`, `song.history.*`, `library.best`; parity test enforces both.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/scoring/metrics.ts` (+ test) -- metrics, most-missed bars, verdict; every matrix row with numbers.
- [x] `src/adapters/storage/practice-repo.ts` (+ test) -- `saveRun`, `listForScore`, `removeForScore`; atomic, validated; cascade on song delete.
- [x] `src/app/practice/{wait-session,store,index}.ts` (+ test) -- save finished runs only, publish Results; sheet opens on song end or on a stop after a finished loop pass (last pass), never mid-loop.
- [x] `src/features/library/*` (+ test) -- best % and last practised date on cards.
- [x] `src/ui/Dialog.tsx` + `src/ui/base.css` -- sheet variant, ring styles with dark twins.
- [x] `src/features/song/ResultsSheet.tsx`, `PracticeHistory.tsx`, `SongScreen.tsx` (+ tests) -- Results actions, history list.
- [x] `src/content/i18n/{vi,en}.json` -- strings.
- [x] `e2e/wait-mode.spec.ts` -- finish a starter song with the fake mic, see Results, tap Luyện lại, reload and find the run in history.

**Acceptance Criteria:**
- Given a finished Chờ run, when it ends, then exactly one `PracticeSession` and one `NoteResult` per run note are stored, and they validate.
- Given `npm run check` and `npm run e2e`, then all pass.

## Implementation Notes

- `abSection` is captured in the app `RunSnapshot` when a run starts (from the transport loop via `abSectionOf`, min/max `measureIndex` over the loop's bars), so a loop cleared mid-run still saves the old pass with its section.
- Saving lives in `app/practice/save-run.ts` (`createRunSaver`): saves are queued so a quick second loop pass compares with the first; the verdict is computed against the sessions stored before this one. Device offsets join the snapshot at save time.
- Results open on the song end, or on any stop/seek that ends listening after ≥ 1 finished loop pass (the transport store can't tell a stop from a seek). Resuming from pause keeps the pending pass; a fresh start clears it.
- History/Library reads go through `app/practice/history.ts` (imported by path so the Library chunk doesn't pull in the transport). `sectionOne` ("Ô {a}") is used when a loop is a single bar.
- Cascade on song delete is in `score-repo.remove`'s transaction via `deleteSessionsOf`.

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter, edge-case-hunter, verification-gap), 2026-11-24.

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | A seek after a finished loop pass opens Results (blind, edge ×2) | low | Real: in Chờ a seek ends listening (story 8), and `endRun` can't tell it from a stop. Listening has ended, so drilling is already broken off. A fix needs a stop reason from the transport (new state). | reject |
| 2 | Gold rim on an unrounded gain that shows the same % (blind, edge) | low | `verdictOf` compares raw `pctCorrect` while the UI rounds. Direct correction. | patch |
| 3 | History read failure shows the empty state; Library summaries drop errors (blind, edge ×2) | low | Real, but only when the DB is broken or missing, and StorageNotice already explains that. The fix adds an error state. | reject |
| 4 | Run without a flute profile isn't saved and gives no notice (blind, edge ×2) | low | The first-run redirect and Setup always create a profile first (`first-run.ts`). A profile can only be missing via a deep link on a fresh install. | reject |
| 5 | Results sheet doesn't name the scored section (blind) | low | Feature addition, not a defect. | reject |
| 6 | `other` verdict renders nothing (blind) | low | The spec defines only the first and best texts. Changing that means editing the spec. | reject |
| 7 | "No database" has two error codes (blind) | low | `history.ts` uses `storage.blocked`; save-run and library-store use `storage.write`. One-word fix. | patch |
| 8 | `mostMissedBars` parses noteKey (blind) | false | The spec says to group by "`measureIndex:passIndex` from noteKey". The format is fixed by AD-13. | reject |
| 9 | `drillBar` silent when the bar isn't found (blind, edge) | false | MissedBars come from the loaded song's run notes, and a song change clears `summary`. So `i < 0` can't happen. | reject |
| 10 | `summaries()` scans every session (blind) | low | Local IndexedDB, MVP data volumes. Perf only. | reject |
| 11 | Library "best" mixes sections (blind) | low | Matches the human decision ("best over all the song's sessions"). | reject |
| 12 | History row fields run together for screen readers (blind) | low | `textContent` concatenates the spans. Adding separators is a direct fix. | patch |
| 13 | en plurals ("1 cents") (blind) | low | Cosmetic; a fix needs plural support in i18n. | reject |
| 14 | Late save after leaving or changing mode updates state (blind, edge ×2) | false | `clear()` nulls `summary`, so the patch only bumps `historyVersion`. That just reloads the list, and the stored session is real. Version going 0→1 still re-runs the effect. | reject |
| 15 | `listForScore` failure → no verdict, no notice (edge) | low | DB-broken case only; the fix adds a notice path. | reject |
| 16 | Invalid earlier sessions skipped silently (edge) | maybe-false | Needs rows that the same app wrote and that fail validation. Would only be low. | reject |
| 17 | `abSectionOf` → null when bars are empty or stale (edge) | false | A loop can only be set with a loaded song; `bars` comes from the same load. | reject |
| 18 | Run finishes with null scoreId (edge) | false | Listening requires `songStatus: 'ready'`, which needs a loaded scoreId. | reject |
| 19 | Loop-cleared-mid-run save site untested (verif-gap) | medium | Pre-verified. Deleting `finishRun(tracker.run, false)` keeps every test green. | patch |
| 20 | `requestPersistentStorage` after a save untested (verif-gap) | medium | Pre-verified; no persist stub in the save-run tests. | patch |
| 21 | ResultsSheet ErrorNotice untested in the UI (verif-gap) | medium | Pre-verified; only the store is asserted. | patch |
| 22 | Looped-section history labels untested (verif-gap) | medium | Pre-verified; only "Cả bài" is checked. | patch |

## Verification

**Commands:**
- `npm run check` -- expected: all steps pass.
- `npm run e2e` -- expected: playback and wait-mode specs green.

**Manual checks:**
- `npm run dev`: finish a starter song in Chờ, check the ring, metrics and bar list, drill a bar, reload and see the history entry.
