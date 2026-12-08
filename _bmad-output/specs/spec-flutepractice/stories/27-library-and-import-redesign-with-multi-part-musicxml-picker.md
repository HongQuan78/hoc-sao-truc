---
title: 'Library and import redesign with multi-part MusicXML picker'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: '700023c9fbf2bb72c87a7f825c3825d519e70b69'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/key-library.html'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/key-import.html'
---

<frozen-after-approval reason="human-owned intent â€” do not modify unless human renegotiates">

## Intent

**Problem:** Library is a plain list of raw buttons with inline áº¨n/XoÃ¡, bare "Äang táº£iâ€¦" text and no feedback after an import. The import dialog shows the range check as text only. A MusicXML file with several parts silently uses part 1, so a piano or Ä‘Ã n tranh part can become the "melody".

**Approach:** Rebuild Library per `mockups/key-library.html` on the story-25 primitives. Each song is a stretched-link `Card` with an engraved preview of its opening, "Luyá»‡n bÃ i" and a â‹¯ `Menu` (starter: áº¨n; import: XoÃ¡ â†’ confirm `Dialog`). Add the empty "BÃ i cá»§a báº¡n" call to action, the card skeleton, the "Hiá»‡n bÃ i máº«u Ä‘Ã£ áº©n (n)" disclosure and the after-import toast "ÄÃ£ thÃªm â€œ{tÃªn}â€ vÃ o BÃ i cá»§a báº¡n" with "Má»Ÿ bÃ i". Restyle the import dialog and the drop overlay per `mockups/key-import.html`: drop zone, parsing skeleton, preview with a range strip, and the error frame. Give multi-part MusicXML a "Chá»n bÃ¨ giai Ä‘iá»‡u" step that lists each part's name, note count and range, with the best-fitting part preselected.

## Boundaries & Constraints

**Always:**
- Use only `ui` primitives and tokens; no raw hex.
- Every string goes through `t()` in both `vi.json` and `en.json`, using the `{address}` slot.
- When the mock and DESIGN.md/EXPERIENCE.md disagree, the docs win: toast 5s with â€œ â€ quotes, "LÆ°u bÃ i", menu items "áº¨n"/"XoÃ¡", a hidden-starters link and no "Má»›i táº­p sÃ¡o?" tile, a parsing skeleton rather than a progress bar, no loading caption.
- Drag-and-drop hints and the overlay appear on fine pointers only.
- Keep these test ids and accessible names: `song-card`, the title link named after the song, `song-card-best`, `hidden-starters`, `experimental-chip`, `import-*`, `midi-*`, and the button names áº¨n, Hiá»‡n láº¡i, XoÃ¡, Nháº­p bÃ i, Chá»n file khÃ¡c, Tiáº¿p tá»¥c, Quay láº¡i.
- Starters can never be deleted.
- The MIDI flow works as it does today.
- `npm run check` passes.

**Never:**
- No route changes.
- No scoring changes.
- No new Dexie tables or indexes.
- No OSMD engraving work (story 28).
- No storage-full banner or offline chip (story 34).
- No phone redesign below 1024px.
- No dark-theme tuning.
- No search, sort or filter.
- No "Báº¯t Ä‘áº§u á»Ÿ Ä‘Ã¢y" badge or strip (deferred).

**Decisions:**
- **Unpicked parts:** a multi-part import stores only the chosen part's MusicXML. The other `<score-part>` and `<part>` elements are removed. The part-list and part keep the chosen part's id and name, so the parser, render copy and `Score` schema stay unchanged.
- **"Báº¯t Ä‘áº§u á»Ÿ Ä‘Ã¢y" badge and strip:** deferred to `deferred-work.md`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Single-part MusicXML | 1 part | Goes straight to preview | N/A |
| Multi-part MusicXML | 2+ parts with notes | "Chá»n bÃ¨ giai Ä‘iá»‡u" radio list: name, "N ná»‘t Â· Low â€“ High", "Vá»«a táº§m sÃ¡o" tag or "CÃ³ N ná»‘t ngoÃ i táº§m sÃ¡o". Best fit is preselected (fewest out-of-range notes, then highest average pitch). "Tiáº¿p tá»¥c" opens the preview for that part | A part with no notes is not listed. 0 usable parts â†’ `import.noMelody` error frame |
| Bad / large / unknown file | parse fails | Error frame with title, hint and file row; "ÄÃ³ng" + primary "Chá»n file khÃ¡c" | Never a dead end |
| Save | preview â†’ "LÆ°u bÃ i" | Dialog closes, `#/library` opens, the new card scrolls into view with a 2s jade highlight, toast with "Má»Ÿ bÃ i" â†’ song | Save fails â†’ error notice in the dialog, which stays open |
| Delete import | â‹¯ â†’ XoÃ¡ | Confirm dialog (focus on "Huá»·"); "XoÃ¡" removes the song and its history | Failure â†’ error toast; the card stays |
| Hide starter | â‹¯ â†’ áº¨n | Card leaves the grid; the "Hiá»‡n bÃ i máº«u Ä‘Ã£ áº©n (n)" link appears; focus moves to it | N/A |
| Loading | `!loaded` | Card skeletons after 150ms, kept at least 300ms | N/A |

</frozen-after-approval>

## Code Map

**Library**
- `src/features/library/LibraryScreen.tsx` -- rewrite. Sections, hidden disclosure, focus moves (`focusTo` L37-53, keep the behaviour), `loadPracticeSummaries` (L8-21).
- `src/features/library/SongCard.tsx` -- rewrite on `Card href`, `Menu`, `Button`. Keep the origin keys, difficulty, best score and MIDI chip.
- `src/app/stores/library-store.ts` -- `splitLibrary` L188, `remove` L122 (the repo cascades the history delete), `setHidden` L135, `expectedNotes(scoreId)` L139 (preview notes come from here), `openImport` / `closeImport` L160.

**Import**
- `src/features/library/ImportDialog.tsx`
  - Phases `choose | reading | error | preview | midi` (L28).
  - `Preview` L56-167 holds the range logic (`activeRange`, `rangeReport`); keep it and restyle.
  - `MidiFlow` L185-382: the track step L258-292 is the pattern for the part step.
  - `saved()` L413 is where the toast and highlight go.
  - The stale-read ticket L396-404 stays.
- `src/app/library/import.ts`
  - `prepareImport` L76 and the MusicXML branch.
  - `ImportDraft` L38: add `parts` (id, name, notes) for multi-part files.
  - Features reach `adapters/score` only through this file.
- `src/core/musicxml/parse.ts` -- `melodyPart` L354-360 takes part 1. Expose the part list and a per-part parse; keep the other rules (voice 1, top note of a chord).
- `src/core/midi/convert.ts` L25/L48 -- `meloCandidates` / `preferredCandidate`; reuse the range-fit idea.

**Shell and shared UI**
- `src/App.tsx` -- `DropZone` L136/L172, lazy dialog L75/L174, `ToastHost` L108, `toast()` from `src/app/toast`.
- `src/ui/index.ts` primitives:
  - `Card` (as `li`, `href`, `linkLabel`), `Menu` (destructive tone), `Dialog` (`initialFocusRef`, `footer`), `Notice`, `Skeleton` with `useDelayedVisibility`, `Button` variants, `DropZone`, `MiniStaff`, `UploadIcon`.

**Lint and tests**
- Features may import core, app, ui and their own folder only; `ui` takes type-only imports from `core`.
- `src/features/library/library.test.tsx` (describes L48, L94, L120, L281, L400) and `src/app/library/library.test.ts`.
- `src/test-fixtures/musicxml/two-voices.musicxml` has 2 parts (Flute, Bass).

## Tasks & Acceptance

**Execution:**
- [x] `src/core/musicxml/parse.ts` -- Add `listParts(root)` returning `{id, name}[]` for parts with notes. Add an optional `partId` to `parseScore`/`readScore` (default stays part 1) -- the import needs a summary per part.
- [x] `src/app/library/import.ts` -- MusicXML with 2+ usable parts returns `kind:'parts'` with a draft per part, plus `preferredPart(drafts, range)` (fewest out-of-range notes, then highest average pitch). When saving, store the MusicXML returned by a new core `keepOnlyPart(root, partId)` (in `parse.ts` or a sibling, serialised with the existing serializer), so the stored file has one part -- keeps the core pure and the dialog thin.
- [x] `src/ui/RangeStrip.tsx` -- SVG with `role="img"` and an aria-label: note-name ticks, the flute range in jade-soft, the song range in ink, out-of-range spans as dashed `feedback-wrong` outlines; MIDI numbers in, labels passed in -- reused by the Settings/tuner stories.
- [x] `src/ui/DropZone.tsx` -- Overlay per the mock (92% stage, inset dashed jade box, icon, h2 and sub as props), fine pointer only, above the top bar.
- [x] `src/features/library/ImportDialog.tsx` + `PartStep.tsx` --
  - Drop-zone phase: dashed box, "Chá»n file", format chips, MuseScore tip, "BÃ i chá»‰ lÆ°u trÃªn mÃ¡y cá»§a báº¡n." and "ÄÃ³ng".
  - Reading: a preview skeleton plus "Äang Ä‘á»c báº£n nháº¡câ€¦".
  - Error frame with a file row and title/hint per error code.
  - Preview: filename chip, `MiniStaff` of the opening, the field grid, `RangeStrip`, the out-of-range choice or the all-in-range note, and footer "Chá»n file khÃ¡c" + "LÆ°u bÃ i".
  - The part step (`data-testid="import-parts"`, a radiogroup with arrow keys) with "Tiáº¿p tá»¥c" and "Chá»n file khÃ¡c".
  - MIDI steps reuse the new frame.
- [x] `src/features/library/SongCard.tsx` --
  - `Card` as `li` with `href`.
  - An art well with a `MiniStaff` of the first ~8 notes (loaded lazily via `expectedNotes`, an empty well until then).
  - Title, origin, meta row (time, â™©, difficulty tag with its word, "Tá»‘t nháº¥t N%").
  - Full-width "Luyá»‡n bÃ i" plus â‹¯ `Menu` ("Tuá»³ chá»n khÃ¡c").
  - The XoÃ¡ confirm `Dialog`: title "XoÃ¡ â€œ{tÃªn}â€ khá»i thÆ° viá»‡n?" and the history warning; focus starts on "Huá»·".
  - Errors go to a toast.
- [x] `src/features/library/LibraryScreen.tsx` --
  - H1, lead, fine-pointer drop hint.
  - Section headers with count pills, a 4/3-column grid, and an "Nháº­p bÃ i khÃ¡c" dashed tile when imports exist.
  - The empty-state well for "BÃ i cá»§a báº¡n".
  - The skeleton grid, the hidden disclosure (`hidden-starters`, "Hiá»‡n láº¡i" per card), and the 2s highlight plus scroll-into-view for the card whose id equals the store's `lastImportedId`.
- [x] `src/app/stores/library-store.ts` -- `lastImportedId` set by `saveImport`, cleared after the highlight.
- [x] `src/ui/base.css` -- `.library-*`, `.song-card*`, `.empty-state`, `.import-*`, `.range-strip`, `.drop-overlay`, `.part-choice`, the highlight keyframe (none under reduced motion); remove dead `.song-list` rules.
- [x] `src/content/i18n/vi.json`, `en.json` -- new `library.*` / `import.*` keys; delete the unused ones.
- [x] Tests:
  - `library.test.tsx`: update for the menus, confirm dialog, skeleton, empty state and toast.
  - Add: part step shown for `two-voices.musicxml` with the preselection; single-part file skips it; menu never navigates; delete confirm focus is on Huá»·; save shows the toast and "Má»Ÿ bÃ i" opens the song.
  - `parse.test.ts` / `library.test.ts`: `listParts`, `partId`, `preferredPart`, and `keepOnlyPart` (the stored XML re-parses to the same notes as the chosen part, and has one part). The part step's note reads that the other parts are not saved, not the mock's "BÃ¨ cÃ²n láº¡i khÃ´ng bá»‹ xoÃ¡â€¦".
  - `primitives.test.tsx`: `RangeStrip`.

**Acceptance Criteria:**
- Given Library at 1440Ã—900, then starters and imports show as 4-up cards with every action visible without hover, and clicking anywhere on a card except "Luyá»‡n bÃ i"/â‹¯ opens the song.
- Given no imports, then "BÃ i cá»§a báº¡n" shows the empty well with "Nháº­p bÃ i" opening the dialog.
- Given the dialog preview, then the range strip and text describe the same range and out-of-range count.
- Given `npm run check`, then typecheck, lint, Vitest, build and the bundle budget pass.

## Implementation Notes

- Implemented by a subagent from this spec. `npm run check` is green (89 files, 1288 tests after review fixes; initial JS ~156 KB gzip), and `e2e/success-signal.spec.ts` passes on desktop and Android. Visual pass at 1440×900 via a throwaway Playwright script (deleted).
- New helpers: `listParts`, `parseScore(…, partId)`, `keepOnlyPart` (core); `preferredPart`, `kind:'parts'` (app); `RangeStrip` (ui); `ImportPreview`, `PartStep` (`PartsFlow`), `import-frame` (shared footer, file row, format chips, radio `ChoiceList`).
- `keepOnlyPart` copies tempo marks that only removed parts carried into the kept part (`<sound tempo>` with `<offset>`), so the tempo map is unchanged.
- One usable part that is not part 1 is stored as only that part (no part step).
- MIDI track step now uses the same radio list; key/time steps still use native `<select>` (unchanged behaviour, out of scope).
- Old `.song-list`/`.song-card__link` CSS kept: Nhạc lý still uses it.
- Orchestrator fix: the after-import toast lost its trailing period to match EXPERIENCE.md.

## Spec Change Log

## Review Triage Log

| # | Layer | Finding | Verdict | Evidence | Route |
|---|-------|---------|---------|----------|-------|
| 1 | blind, edge | Preview staff shifts with the chosen transpose but the range strip, range text and strip label keep the original span | medium | `ImportPreview.tsx` L51 adds `transpose` to the staff only; `RangeStrip song` and label use `meta.lowestMidi/highestMidi` and the untransposed count (L122-132) | patch |
| 2 | edge | "Hiện lại" failure is silent and unguarded against double clicks (regression from the old runAction path) | medium | `LibraryScreen.tsx` L242 `void setHidden(id,false)`; no toast, no pending state | patch |
| 3 | edge | Huỷ / Esc during an in-flight delete closes the dialog while the song is still deleted | low | `SongCard.tsx` Huỷ and `onClose` ignore `pending`; direct disable | patch |
| 4 | edge | PartStep focuses its heading on first mount under StrictMode (dev) | low | `main.tsx` uses StrictMode; the effect runs twice, the 2nd sees `moved=true` | patch |
| 5 | edge | Whitespace-only part name gives the MiniStaff a blank label | low | `PartStep.tsx` L61 uses `p.name` untrimmed; direct correction | patch |
| 6 | edge | Sizes just under 1 MiB render as "1024 KB" | low | `import-frame.tsx` L35 rounds after the threshold check; direct correction | patch |
| 7 | blind | Focus ring removed from the section heading that receives focus after delete | low | `base.css` L1460 `outline:none` on `:focus`; scope to `:not(:focus-visible)` | patch |
| 8 | blind | en `library.added` keeps a trailing period vi dropped | low | Direct string correction | patch |
| 9 | verif | Card opening art untested (notes, transpose) | medium | No library test looks inside `song-card__art` | patch (test) |
| 10 | verif, blind | Highlight never shown to clear after `HIGHLIGHT_MS` | medium | Test at library.test.tsx:172 never advances time | patch (test) |
| 11 | verif, blind | DropZone coarse-pointer branch never exercised | medium | No `matchMedia` stub in DropZone tests | patch (test) |
| 12 | blind | Another part's tempo mark at the same beat wins over the chosen part's | false | Same rule as before the change: `tempoMap` lists the melody part first and the later mark wins; `keepOnlyPart` preserves that map by design | reject |
| 13 | edge | `lastImportedId` stays set if the score is removed before Library lists it | low | Needs a delete between save and Library render; harmless stale id | reject |
| 14 | edge | `saveImport` throwing leaves "Lưu bài" disabled | low | Repos return `Result`; no throw path shown | reject |
| 15 | edge, blind | `<part>` without an id is never offered | false | MusicXML requires `id` on `<part>`/`<score-part>`; such a file is malformed | reject |
| 16 | edge, blind | Hidden starters listed as rows, not cards; cannot be opened while hidden | low | Spec Design Notes choose a disclosure with "Hiện lại"; unhide restores the card | reject |
| 17 | blind | Part hint counts only usable parts; unnamed part numbered by list position | low | The count matches the list shown; renumbering needs the file index plumbed through | reject |
| 18 | blind | Saved title has no part name; two parts of one file give identical cards | low | Rare (same file imported twice); adds naming behaviour not in the intent | reject |
| 19 | blind | Multi-part files parsed several times up front (quadratic in parts) | maybe-false | Would need a large many-part fixture timing; medium if a 5 MB orchestral file freezes the dialog | defer |
| 20 | blind | One usable part stored as-is, empty parts included | low | Pre-existing: every file was stored as-is before this story | reject |
| 21 | blind | Every card loads its notes on mount; spelling ignores transpose | low | Libraries are small; story 28 replaces the previews | reject |
| 22 | blind | "Luyện bài" duplicates the card link | false | DESIGN.md song-card specifies both the stretched link and the "Luyện bài" button | reject |
| 23 | blind | Duplicate preview-label keys; delete dialog reuses `import.close`; MuseScore tips differ slightly | low | Cosmetic key hygiene; no user harm | reject |
| 24 | blind | `ImportError` duplicates `ErrorNotice`; footer button order differs per step | low | Cosmetic; not a direct correction | reject |
| 25 | blind | Missing tests: no-profile part pick, "Chọn file khác" from parts, tempo marks past the kept part's end | low | `preferredPart` null-range covered in app tests; the rest are narrow paths | reject |

## Design Notes

- **Card and import previews** use the existing `MiniStaff` with the first notes, not OSMD. Story 28 replaces them with the shared engraving. This keeps Library light, since it renders up to dozens of cards.
- **Hidden starters:** the docs ask for a link at the end of "BÃ i máº«u". The link toggles a disclosure that lists the hidden starters with "Hiá»‡n láº¡i", which keeps the current unhide path and test id.
- **Highlight via store, not URL:** `lastImportedId` avoids changing routes.

## Verification

**Commands:**
- `npm run check` -- expected: all green.
- `npx playwright test e2e/success-signal.spec.ts` -- expected: passes (card title link unchanged).

**Manual checks:**
- `npm run dev` at 1440Ã—900:
  - Import `two-voices.musicxml`: the part step appears with Flute preselected, then preview, then save, then the toast and the highlighted card.
  - Drag a file over Song: the overlay covers the top bar.
