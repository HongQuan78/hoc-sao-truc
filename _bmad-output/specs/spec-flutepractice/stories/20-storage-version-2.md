---
title: 'Storage version 2'
type: 'feature'
created: '2026-12-05'
status: 'done'
baseline_commit: 'ba53004a82bfaa068bb7f80c862192373bda330c'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/specs/spec-flutepractice/data-model.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The database is still at Dexie version 1. Four storage items are deferred (deferred-work.md, stories 1, 5 and 7):
- Tempo is session-only, but the EXPERIENCE.md tempo stepper says "the value is remembered per song".
- Starter songs can't be hidden, but EXPERIENCE.md says they "can't be deleted, only hidden".
- A stored starter whose slug no longer ships stays invisible forever.
- Nothing defines what an older build does with a newer database.

A planning probe showed that Dexie 4 lets a v1 build open a v2 database. The v1 `shape` validator rejects undeclared fields, so a new field on Score or Settings would make that row invalid in v1.

**Approach:** Dexie `version(2)` adds a `SongPref` table, with a migration test from a seeded v1 database. It holds the per-song tempo and the hidden flag. The transport restores the tempo when a song loads and saves it when it changes. The Library can hide starters, show them again, and lists retired starters. This build refuses to use a database newer than it knows and shows the existing `storage.version` reload notice.

**Decisions (human, 2026-12-05):**
1. **Storage.** A new `SongPref` table `{scoreId, tempoPct?, hidden?}`, keyed by `scoreId`. Score and Settings rows stay exactly as in v1, so a v1 build on a v2 database keeps working and ignores the new table. No v1 row is rewritten, so `version(2)` needs no `upgrade()` callback, only `stores()`.
2. **Un-hide.** A starter card has "Ẩn" (no confirm). Below the starters list, a "Bài mẫu đã ẩn ({n})" disclosure (shown only when n > 0) lists each hidden starter with "Hiện lại". A starter that is shown again returns to its place in content order.
3. **Retired starters.** A stored `starter:<slug>` whose slug isn't in the loaded content appears under "Bài của {address}" with a "Bài mẫu cũ" origin line. It is playable, keeps its history, and can be deleted like an import (its hidden flag is ignored). If the slug ships again, it goes back to being a starter.

## Boundaries & Constraints

**Always:**
- Repositories validate every write (AD-8). Every new field goes in `data-model.md` and in its `core/schemas` type.
- The migration preserves every v1 row.
- Deleting a song also deletes its SongPref, in the same transaction.
- Saved tempo values pass through `clampTempo`.
- New strings go in vi.json and en.json.
- Hiding a starter keeps its history. A hidden song's deep link still opens it.

**Never:**
- No change to the Score, Settings, PracticeSession or NoteResult shapes.
- No rewriting of `musicXml`.
- No read-only mode for a newer database.
- No JSON export or import.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Upgrade | v1 DB seeded with settings, a profile, a starter, an import with sessions and note results, and lesson progress, opened by this build | verno 2; every v1 row reads back unchanged; SongPref empty | Upgrade failure → existing `storage.blocked` path, defaults hydrate |
| Newer DB | DB at version 3 opened by this build | `openDb` returns `storage.version` with no read or write; the reload notice shows | N/A |
| Older build | v2 DB with a stored tempo and a hidden starter, opened by a plain Dexie `version(1).stores(SCHEMA_V1)` | Opens; every Score and Settings row passes `validateScore` and `validateSettings`; a Settings write succeeds and leaves SongPref intact | N/A |
| Tempo restore | Song stored at 70 %, opened again | Transport `tempoPct` is 70 after load; a song never set gets 100 | Missing or invalid record → 100 |
| Tempo save | Stepper, `[`/`]`, long-press or the "Thử chậm hơn?" chip changes tempo | The last value is stored for that song and survives reload | Write failure → error code recorded, playback unaffected |
| Hide / un-hide | "Ẩn" on a starter, then "Hiện lại" in the disclosure | It leaves the list and the disclosure reads (1), then it returns to its content-order place and the disclosure disappears | Write failure → inline ErrorNotice, state unchanged |
| Retired starter | Stored `starter:<slug>` not in content, with history | Listed among the learner's songs with "Bài mẫu cũ" and its best score; delete removes the score, cache, history and SongPref | N/A |

</frozen-after-approval>

## Code Map

- `src/adapters/storage/db.ts` -- `SCHEMA_V1`, the `FlutePracticeDb` constructor, `openDb`. A probe showed that Dexie 4 reports `verno` as the declared version even when the database on disk is newer. Detect a newer database from `db.backendDB().version` (the native version is Dexie version × 10).
- `src/adapters/storage/db.test.ts` -- has the `freshName()` and `opened` cleanup pattern. Replace the either-outcome test "never throws when the stored DB is newer".
- `src/adapters/storage/score-repo.ts` -- `remove(id)` deletes ExpectedNote, sessions and the Score in one transaction. Copy its repo pattern (validate, then `toStorageError`/`toWriteError`).
- `src/core/schemas/validate.ts` -- `shape` rejects undeclared fields; `optional`, `bool` and `positive` exist. `index.ts` re-exports the schemas.
- `src/app/storage/boot.ts` -- `bootLibrary` hydrates `useLibraryStore` with scores and the starters map.
- `src/app/stores/library-store.ts` -- `hydrate`, `remove` (refuses starter ids today), `splitLibrary` (drops starters that are not in the map).
- `src/app/transport/transport.ts` -- `load()` (:564) resets `tempoPct` to `TEMPO_DEFAULT_PCT`. `setTempo` (:477) is the only place tempo changes; the stepper, the keys and the chip (`app/practice/wait-practice.ts:144`) all call it. `index.ts` `loadSong` builds `LoadedSong` from the library store.
- `src/core/timing/index.ts` -- `clampTempo`, `TEMPO_DEFAULT_PCT`.
- `src/features/library/LibraryScreen.tsx`, `SongCard.tsx` -- the starter section, the "Xoá" confirm pattern, `data-testid`s.
- `src/content/i18n/{vi,en}.json` -- `library.*` keys (around line 530). `error.storage.version.*` already exists.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/schemas/song-pref.ts` (+ index export) -- `SongPref` and `validateSongPref`: non-empty `scoreId`, optional positive `tempoPct`, optional bool `hidden` -- declared schema (AD-8).
- [x] `src/adapters/storage/db.ts` -- add `SCHEMA_V2 = {...SCHEMA_V1, SongPref: 'scoreId'}`, `version(2).stores(SCHEMA_V2)`, the `SongPref` table and `SCHEMA_VERSION = 2`. `openDb` closes and returns `storage.version` when the on-disk version is newer than `SCHEMA_VERSION` -- newer-DB contract.
- [x] `src/adapters/storage/song-pref-repo.ts` -- `list()` skips invalid rows. `patch(scoreId, {tempoPct?, hidden?})` reads, merges, validates and puts, and deletes the record when it has neither field -- score-repo Result pattern.
- [x] `src/adapters/storage/score-repo.ts` -- `remove` also deletes the SongPref row inside its transaction.
- [x] `src/app/stores/library-store.ts` -- add `prefs` (hydrated with scores), `setHidden(id, bool)` and `saveTempo(id, pct)` (clamped). `remove` allows retired starters. `splitLibrary` returns `{starters, hidden, imports}`, with retired starters among the imports (newest first) -- one owner for library state.
- [x] `src/app/storage/boot.ts` -- load the SongPref list into the library store. A failed read records the code and hydrates `{}`.
- [x] `src/app/transport/transport.ts`, `index.ts` -- `LoadedSong.tempoPct` comes from the prefs, and `load()` applies it (clamped, default 100). Tempo changes for the loaded song go through `saveTempo`. A long-press burst becomes one trailing write (about 0.5 s), and a pending write is flushed on unload or on loading another song.
- [x] `src/features/library/LibraryScreen.tsx`, `SongCard.tsx` -- "Ẩn" on starter cards, the hidden disclosure with "Hiện lại", the retired origin line and delete. Keyboard reachable, existing button classes.
- [x] `src/content/i18n/{vi,en}.json` -- `library.hide`, `library.unhide`, `library.hiddenStarters` ({n}), `library.origin.retired`.
- [x] `_bmad-output/specs/spec-flutepractice/data-model.md` -- add the SongPref row and remove the "never stored" assumptions it contradicts.
- [x] Tests -- one per matrix row in `db.test.ts`, `song-pref-repo.test.ts`, the library-store and library screen tests (split, hide, un-hide, retired card and delete, saveTempo clamp), and `transport.test.ts` (restore on load, save, coalesce, flush).

**Acceptance Criteria:**
- Given a learner set a song to 70 % yesterday, when they open it today, then the stepper shows 70 % and playback runs at 70 %.
- Given all three starters are hidden, when the Library opens, then the starters list is empty and the disclosure reads "Bài mẫu đã ẩn (3)".
- Given the v2 database is opened by the v1 build, when it reads the Library and Settings, then nothing is missing or reset.

## Implementation Notes

- Newer-DB detection compares `floor(db.backendDB().version / 10)` with `SCHEMA_VERSION` right after `open()`, then closes. Nothing is read or written (a test reopens the newer DB and checks its rows and native version are unchanged).
- `SongPrefRepo.patch` runs read–merge–validate–put in one `rw` transaction. An invalid stored row is replaced, not merged. `setHidden(id, false)` clears the field (`undefined`), so a row with no tempo is deleted.
- A starter is current when its slug is shipped (a bundled song file name, `shippedStarterSlugs()`), whether or not the file loaded; retired otherwise. `remove` refuses every current starter. A shipped starter whose file failed to load is listed nowhere. `splitLibrary` takes `prefs` as an optional third argument.
- The transport takes optional `saveTempo`, `setTimeout` and `clearTimeout` deps. `TEMPO_SAVE_DELAY_MS = 500`. A pending write is flushed on `load()` and `unload()`. The new `flushTempo()` is also called from a `pagehide` listener in `app/transport/index.ts`, so a change made just before a reload is kept. Tempo changes made while a song is still loading are not saved, and `load()` replaces them with the stored tempo.
- data-model.md: added the SongPref row and a Versions table. Replaced the Settings claim "a new field needs no Dexie version bump": an older build's `shape` validator rejects undeclared fields.

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter BH, edge-case-hunter EC, verification-gap VG):

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | BH1, EC1, EC2, EC9, VG-other: a shipped starter whose file fails to load (or `remove` before hydrate) counts as retired and can be deleted with its history | medium | `isCurrentStarter` checks the loaded `starters` map; `loadStarterSongs` skips failed files; the old `isStarterId` guard is gone. The glob keys in `app/content/songs.ts` name every shipped slug without loading | patch |
| 2 | BH3, EC7: native version 21 (Dexie auto-patch) would be refused; the detail can show a fraction | low | `openDb` compares the raw native version with `SCHEMA_VERSION × 10`; `Math.floor` is a direct correction | patch |
| 3 | VG: the `pagehide` flush has no test | low | No test dispatches `pagehide`; deleting the listener keeps the suite green | patch |
| 4 | BH7, EC8: matrix row "Tempo save → write failure recorded, playback unaffected" has no test | low | No test makes `saveTempo` fail | patch |
| 5 | BH7, EC8: matrix row "Upgrade failure → storage.blocked, defaults hydrate" has no new test | false | The existing storage.test "hydrates an empty library when the database open fails" covers the open/upgrade failure path, which this story does not change | reject |
| 6 | BH8a: the closed-DB repo test accepts storage.write or storage.version | low | Dexie throws DatabaseClosedError, so `toWriteError` gives storage.write; tightening is direct | patch |
| 7 | BH8b: "hidden flag ignored" is not asserted | false | The test asserts the disclosure is absent, three starter cards show, and the retired card sits under the learner's songs | reject |
| 8 | BH6: keyboard focus falls to `<body>` after Ẩn / Hiện lại | medium | The focused button unmounts when its card moves lists; it happens every time a keyboard user hides a song | patch |
| 9 | BH12: deferred-work.md still lists the four items as open | low | Earlier stories added `resolved:` lines; a direct doc fix | patch |
| 10 | BH2, EC6: a hidden flag on a retired song brings it back hidden when its slug ships again | false | Retired cards have no Ẩn, so the flag can only predate retirement; keeping the learner's earlier choice is consistent with Decision 3 | reject |
| 11 | BH4, EC3: reopening a song within milliseconds of leaving can read the old tempo | low | `prefs` updates after the IDB write; navigation takes far longer than the write, and the fix (optimistic update and rollback) adds state | reject |
| 12 | BH5, EC4: the `pagehide` write may not commit before teardown; no `visibilitychange` flush | low | Loses only a change made < 0.5 s before closing; targets are desktop and Android Chrome | reject |
| 13 | EC5: after a failed save, reopening in the same session restores the old tempo | low | Needs a storage failure first; fix adds retry state | reject |
| 14 | BH9: the storage.version text says "another tab" when the newer DB came from a rollback | low | Reachable only by deploying an older build; the spec reuses the existing notice | reject |
| 15 | BH10: with no DB, each settled tempo change records storage.write | low | Only after storage already failed; bounded by user actions | reject |
| 16 | BH11: SongPref rows can outlive their Score (cross-tab race) | low | A few bytes, never shown; fix adds boot cleanup | reject |
| 17 | BH13: logs empty, `hydrate` default wipes prefs, no build id in the Versions table | false | The logs fill during review; `hydrate` has two callers (boot success passes prefs, the failure path means none) | reject |
| 18 | BH14a: `setPending` after the card unmounts | false | React 18+ ignores it without a warning or a leak | reject |
| 19 | BH14b: "changes while loading are not saved" rests on `song` being null | false | `load()` sets `song = null` explicitly and a test pins the behaviour | reject |

## Verification

**Commands:**
- `npm run typecheck`, `npm run lint`, `npx vitest run` -- all green
- `npm run build` -- succeeds within the precache budget

**Manual checks:**
- With the dev server, set a song's tempo, reload and reopen the song: the tempo is kept. Hide and un-hide a starter.
