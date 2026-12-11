---
title: 'Song practice screen layout, dock and listening states'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: '767960c1e49b3fe21df1ed01a128919048387c13'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/key-song-practice.html'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/key-song-wait-results.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Song is one stacked column: naming controls, the sheet, a wait card, a `<details>` history and a sticky transport bar. There is no right panel, no meta, no position readout and no dock. Loading shows bare text, the count-in is a status line, and Chờ shows no level meter or "Đang nghe" state.

**Approach:** Rebuild the Song surface as the Direction C workspace (D:738-801, E:104-129):
- a 76px sub-header with tags and a position readout;
- a grey stage with the sheet paper;
- a floating dark dock (one toolbar);
- a 304px tabbed panel with one callout slot;
- the count-in pill, the score skeleton, the Chờ mic prompt attached to the dock, the dock mic chip, and the live listening callout.

Only layout and presentation change. Behaviour stays the same.

## Boundaries & Constraints

**Always:**
- Use DESIGN.md tokens only, with no raw hex. Both themes work through the existing `-dark` twins. When a mock disagrees with DESIGN.md or EXPERIENCE.md, the documents win.
- Transport, `waitPractice`/`tempoPractice` and scoring are unchanged. The dock calls the same functions TransportBar calls today. The level meter is driven from refs on rAF (AD-3) via `waitPractice.mic.pitch`, never React state.
- Landmarks: sheet = `main`, panel = `complementary` with a `tablist`, dock = one `toolbar` with arrow-key roving. Focus order: sub-header → sheet → dock → panel. Every dock icon has an accessible name and a tooltip with its shortcut (e.g. "Máy đếm nhịp · M"). Live regions are throttled to at most one announcement per second.
- The sheet's bottom clearance always keeps the dock (and the mic prompt when shown) off the notes.
- Keep these working:
  - all current keys (Space, Esc, `[` `]`, L, M, 1–3, V, ←/→);
  - zoom, drag-to-loop, the cursor and auto-scroll;
  - the WhyHint, the ResultsSheet and the HeadphoneHint, all unchanged;
  - the phone Dialog for extra controls below 768px.
- Every string goes through `t()` in `vi.json` and `en.json`. `npm run check` passes.

**Never:**
- No Results or "Vì sao?" restyle (story 30), no global error/offline states (story 34), and no dark-theme sign-off (story 35).
- No redesign below 1024px: it stays usable with the panel stacked under the sheet and the old bottom bar.
- No new Dexie fields or settings, no route changes, no new transport or scoring API beyond read-only selectors (e.g. the count-in beat).
- No feature-to-feature imports.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Open song | `#/song/starter:trong-com`, 1440×900 | Sub-header with back, crumbs, title, tags (origin, key, time sig, "♩ 96", difficulty), "Ô 1 / N" readout; stage + paper; dock; panel on Hiển thị | Missing score → existing not-found state |
| Loading | Score/sheet not ready | After 150ms (held ≥300ms): sheet skeleton (3 systems), real sub-header/panel, disabled dock, caption "Đang chuẩn bị bản nhạc…"; no bare loading text | Sheet error → existing ErrorNotice |
| Playing / looping | Listen, loop A–B set | Readout "Ô 3 / 8 · lượt lặp 2"; dock loop toggle shows "Ô 1–2" + ✕; callout "Đang lặp ô 1–2 — kéo hai mép A, B để đổi đoạn" | N/A |
| Count-in | Theo nhịp (or metronome on) start | Dark pill at the stage top: "Đếm vào…", sub line, one circle per beat with the current beat jade; gone on the downbeat; never covers the cursor; readout "Đếm vào" | N/A |
| Chờ, no mic | Mode Chờ, mic idle | Mic prompt attached above the dock: "Chế độ Chờ cần micro để nghe bạn thổi.", primary "Bật micro", ghost "Chỉ nghe mẫu" (→ Nghe); sheet clearance grows; Play/Space requests the mic; callout repeats the status | Denied → browser steps + "Thử lại"; "Chỉ nghe mẫu" stays |
| Listening | Mic running + playing (Chờ/Theo nhịp) | Dock mic chip (icon + 5-bar meter, grey below the gate, "Đang nghe"); callout "Đang nghe" with meter, target note name and fingering; announced once; after 8s of gated silence the hint "Mình chưa nghe thấy gì. Kiểm tra micro nhé." | needsGesture/interrupted → existing "Nghe tiếp" in the prompt slot |
| 1024–1279px | Narrow desktop | The panel becomes a drawer opened by "Bảng" in the sub-header; the dock is unchanged | Esc closes the drawer |

</frozen-after-approval>

## Code Map

- `src/features/song/SongScreen.tsx` -- Root `div.song-workspace` L75 with `SubHeader` (only `back`/`title` today, slots `crumbs`/`tags`/`actions` unused) and the stacked `section.song` L77-102. Rebuild it into sub-header + body (stage with sheet and dock, plus panel). Keep `SongBody`, `useWhyHint`, ResultsSheet, HeadphoneHint and WhyHint.
- `src/features/song/TransportBar.tsx` -- Becomes the dock, and keeps its wiring:
  - play (`togglePlay` L167, `aria-busy`, disabled unless ready);
  - `StepButton` −/+ with repeat-on-hold;
  - `ModeSwitch` L139 (keep `button` + `aria-pressed` + `data-mode`, which tests and e2e rely on);
  - `ExtraControls` L94: Stop → relabel "Về đầu bài" and move it to the front (`transport.stop()` already returns to the loop start or bar 1), metronome, "Tiếng sáo" (tempo only), loop `cycleLoop`/`loopText` L40;
  - the phone branch `usePhone` L35;
  - the error and interrupted cards.
  - The count-in status line L220 is replaced by the pill.
- `src/features/song/WaitPanel.tsx` -- `MicCard` L22 (states invite/paused/error, `MicDeniedHelp`, retry) moves into the dock-attached prompt. Keep `useAnnouncer` L89 and the `wait-live` region.
- `src/features/song/NamingControls.tsx` -- Moves into the Hiển thị tab. The three naming choices move to `SegmentedControl`. Thế bấm and Tên thế bấm become `Switch`. Add "Cỡ bản nhạc" S·M·L → `useSheetZoomStore.setZoom` (0.85/1/1.25), in memory as in story 22.
- `src/features/song/PracticeHistory.tsx` -- The `<details>` becomes the Lần luyện tab content. Keep the `practice-history`/`history-*` test ids. e2e clicks `getByText('Lần luyện')`, so the tab must carry that text.
- `src/features/song/SheetCanvas.tsx` -- L98 bare "Đang vẽ bản nhạc…" → the skeleton via `useDelayedVisibility`. Keep `data-state` and every stage test id.
- `src/features/song/use-transport-shortcuts.ts` -- Unchanged keys. Make sure the arrow-skip inside `[role=toolbar]` still holds for the dock.
- `src/ui/` primitives to reuse: `SubHeader`, `SegmentedControl`, `Switch`, `Skeleton`, `useDelayedVisibility`, `LevelMeter` (+`levelOf`), `ListeningPill`, `Toolbar`, `IconButton`, `Notice`, `FingeringDiagram`, icons (Play/Pause/Stop/Loop/Metronome/Mic/Close/Back).
  - Add `src/ui/Tabs.tsx` (tablist/tab/tabpanel, roving arrows) and a CSS-only tooltip (`data-tip`, shown on hover and `:focus-visible`).
- Meter driver reference: `src/features/setup/TestNoteStep.tsx` L120-150 (`useLiveMeters`, gated = `rms < config.gateRms`). Silence: `SILENCE_HINT_MS` in `src/app/practice/held-session.ts`.
- Data:
  - `Score` (`title`, `originalTempoBpm`, `timeSignature`, `keyFifths`, `source`) via `useLibraryStore`.
  - Starter `originKey`/`difficulty` via `src/app/content/songs.ts`.
  - `keyLabel` (`src/features/library/import-frame.tsx` L25) moves to `src/app/` or `src/core/` so both features import it.
  - Position: `useTransportStore` `bars`, `currentNoteKey`, `countingIn`; `transport.currentNote()` gives `measureIndex`.
  - Loop pass count and count-in beat: expose them read-only from the transport store if they are not there yet.
- CSS `src/ui/base.css`:
  - `.song-workspace`/`.song` L2527-2556 (the comment at L2533 anticipates this story);
  - `.transport*`/`.mode-switch`/`.song__wait-card` L2827-2910;
  - `.history*` L2912-2940;
  - `.level-meter`/`.listening-pill` L3183-3250.
  - Spacing tokens already exist: `subheader-height`, `panel-width`, `stage-padding-*`, `sheet-max-width`, `sheet-dock-clearance`, `dock-height`, `dock-offset`; plus the `inverse-*` colours.
- Tests that pin today's markup:
  - `song.test.tsx`: "Đang mở bài…" L208, "Đang vẽ bản nhạc…", naming `aria-pressed` buttons;
  - `transport-bar.test.tsx`: "Dừng", phone dialog L307;
  - `wait-mode.test.tsx` and `tempo-mode.test.tsx`: mode buttons, `wait-mic-*`;
  - `App.test`: no "Đang tải…".

## Tasks & Acceptance

**Execution:**
- [x] `src/ui/Tabs.tsx`, `src/ui/index.ts`, `src/ui/base.css` -- Tabs primitive and a tooltip style. Tested with roving and `aria-selected`.
- [x] `src/app/…` (keyLabel move, plus a read-only count-in beat and loop pass selector in `src/app/transport/` if missing) -- Feeds the meta tags, the readout and the pill without new behaviour.
- [x] `src/features/song/SongSubHeader.tsx` (new) -- Back, crumbs "Bài nhạc / Bài mẫu" (or "Bài của bạn"), title, tags, the position readout pill (the formats in the matrix plus "Ô 3 / 8 · chờ nốt 3" in Chờ), the fine-pointer `kbd` hint, and the "Bảng" drawer toggle at 1024–1279px.
- [x] `src/features/song/SongPanel.tsx` (new) -- Tabs Hiển thị (NamingControls + Cỡ bản nhạc) / Thông tin (origin, key, time sig, tempo, source + MIDI "Thử nghiệm" note, range from `runNotes()` midi) / Lần luyện (PracticeHistory). Callout slot by priority: mic needed/denied > Đang nghe > Đang lặp > none.
- [x] `src/features/song/TransportBar.tsx` → dock -- Groups in this order: Về đầu bài | play 44px | tempo −, "100%" over "♩ 96", + | mode | loop toggle, metronome, Tiếng sáo (tempo only), mic chip (live only). Use separators and tooltips. Hold the disabled state while loading, with the reason given.
- [x] `src/features/song/MicPrompt.tsx` (from WaitPanel `MicCard`), `src/features/song/ListeningCallout.tsx`, `src/features/song/CountInPill.tsx` -- As in the matrix. The prompt reports its height to the sheet clearance (a CSS var). Silence is 8s gated against `config.gateRms`.
- [x] `src/features/song/SheetCanvas.tsx` -- Skeleton (3 systems, clef block, 5 lines, label/diagram pills, shimmer off under reduced motion) with the caption. `SongScreen` replaces "Đang mở bài…" with the same skeleton.
- [x] `src/ui/base.css` -- Stage, paper (max 1120, padding 6/22/clearance), dock (absolute, centred, `bottom: dock-offset`, `inverse-surface`, `rounded.2xl`), panel and drawer, callout, pill, and prompt (220ms opacity + 8px rise; none under reduced motion). Remove the dead `.song__wait-card`/`.history` details styles.
- [x] `src/content/i18n/vi.json`, `en.json` -- New strings. Delete keys that are no longer used.
- [x] Tests -- Update the pinned tests. Add tests for: readout formats, callout priority, prompt → Chỉ nghe mẫu switches to Nghe, Play in Chờ with no mic requests the mic, the meter gating attribute, the silence hint after 8s (fake timers), the count-in pill circles, the skeleton timing, tab switching, and drawer open/Esc.

**Acceptance Criteria:**
- Given 1440×900 and Trống cơm, when the page settles, then the sub-header is 76px, the panel is 304px with role `complementary`, the dock is one `toolbar` floating 22px above the stage bottom, and the last system's lowest label row sits above the dock's top edge.
- Given Chờ with the mic prompt shown, when the sheet is scrolled to the end, then no note or label is under the prompt or the dock.
- Given keyboard-only use, when tabbing from the sub-header, then focus goes sub-header → sheet → dock (arrow keys move inside) → panel.
- Given `npm run check` and `npx playwright test`, then all pass.

## Implementation Notes

- Implemented by a subagent from this spec. `npm run check` is green: 1324 vitest tests, initial JS 157.5 KB gzip.
- New read-only transport state: `countInBeat`, `countInBeats`, `countInBpm`, `loopPass`, and `transport.currentNoteInBar()`.
- `keyLabel` moved to `src/app/i18n`.
- Workspace layout: `AppShell` no longer renders `main`. Song owns `main#main` (`.song-stage__scroll`), and the skip link targets it.
- Auto-scroll in `use-sheet-cursor.ts` now scrolls the nearest scrollable ancestor.
- New files:
  - `src/ui/Tabs.tsx`;
  - in `src/features/song/`: `SongSubHeader`, `SongPanel`, `ListeningCallout` (callout priority), `MicPrompt`, `CountInPill`, `SheetSkeleton`, `use-live-mic.ts`, `song-meta.ts`.
- `WaitPanel` now holds only the announcer.
- Deviations from the spec:
  - The Thông tin range comes from the library's `expectedNotes`, not `runNotes()`.
  - The key tag uses the existing `keyLabel` wording ("2 dấu thăng").
  - Dock tooltips are CSS-only, through `data-tip`.
- Test changes:
  - One `wait-mode.test.tsx` test (two full runs) got a 20 s timeout. It was slow under the parallel full suite.
  - `playback.spec.ts` zoom test: a box missing during a redraw now reads as height 0.
- Added at verification:
  - the e2e test `e2e/song-layout.spec.ts`: 76px sub-header, 304px panel, and no note, label or diagram under the dock, with or without the Chờ prompt (passes);
  - the denied-state "Chỉ nghe mẫu" assertion in `wait-mode.test.tsx`.
- Known failure that predates this story: `e2e/settings.spec.ts:99` expects a 16px body font and gets 14px. It comes from story 24/25 type tokens and is untouched by this diff; selector and screenshot churn belongs to story 35.

## Spec Change Log

## Review Triage Log

| # | Layer | Finding | Verdict | Evidence | Route |
|---|-------|---------|---------|----------|-------|
| 1 | blind, edge | The listening live region is hidden at drawer widths | medium | `listening-live` sits in `PanelCallout` inside `.song-panel`, which is `display:none` at 1024–1279px until "Bảng" is opened, so screen readers never hear "Đang nghe" | patch |
| 2 | blind | The silence hint and target note are not visible when the drawer is closed | low | By design, the panel content lives in the drawer at these widths, and the dock mic chip stays visible. Fixing it would need a second surface | reject |
| 3 | blind, edge | The drawer stays open after the viewport leaves 1024–1279 | low | `usePanelDrawer` never resets `open`: widen to 1280 or more and back, and it reopens with `aria-expanded` stale. A media-change listener is a direct fix | patch |
| 4 | blind | The drawer has no outside-click close and no inert background | low | Neither DESIGN.md nor EXPERIENCE.md asks for either; Esc and the toggle work. The fix adds focus-trap machinery | reject |
| 5 | blind, edge | The disabled reason always says "preparing", even on error or empty | medium | `TransportBar` L313-319 renders `song.preparing` whenever `songStatus !== 'ready'`, including `error` and `empty` | patch |
| 6 | blind | Sighted users never see the disabled reason | low | While loading, the visible skeleton caption "Đang chuẩn bị bản nhạc…" says it; on error, the visible `ErrorNotice` card says it | reject |
| 7 | blind | `role=status` regions are mounted already filled (count-in pill, skeleton caption) | low | Some screen readers skip them, but the count-in is also audible clicks and the skeleton sets `aria-busy`. The fix is a persistent region per component | reject |
| 8 | blind | The paused mic prompt has no "Chỉ nghe mẫu" | low | `MicPrompt` L49-58 offers only "Nghe tiếp", while the invite and denied prompts offer the way out. Adding the button is direct | patch |
| 9 | blind | The paused callout repeats the prompt text | false | E:126: the panel callout repeats the status by design | reject |
| 10 | blind, verif | Count-in beat, beats and BPM are never computed under test | medium | Only `song-layout.test` writes the store directly; `transport.test.ts` asserts `countingIn` only | patch (test) |
| 11 | blind, verif | `loopPass` is never driven through the transport | medium | The readout test hard-codes `loopPass`; no transport test asserts it | patch (test) |
| 12 | verif | `currentNoteInBar` is only checked at note 1 | medium | The only assertion is at `0:0:0`. A mid-bar note and a repeat pass are untested | patch (test) |
| 13 | verif | Stage auto-scroll (`scrollParent`) is untested | medium | `cursor.test.tsx` only spies on `window.scrollBy`, and jsdom `scrollHeight` is 0, so the container path never runs | patch (test) |
| 14 | blind, edge, verif | The workspace has no `main` landmark while Song boots; skip-link focus is untested | low | `App.tsx` L171 renders `PageSkeleton` or null inside the workspace `div` while the lazy Song chunk loads, so the landmark is missing on every cold open. `app-shell.test` never tests the workspace skip link | patch |
| 15 | blind | `CountInPill` never re-measures its position during the count-in | low | The count-in lasts one bar; scrolling or zooming inside it is unlikely. The fix is an observer | reject |
| 16 | blind | Tab panels are always focusable | false | APG Tabs recommends `tabindex=0` on panels; the extra stop is the documented pattern | reject |
| 17 | blind | `useSongNotes` shows stale notes after a transpose and maps a load failure to "none" | low | Transpose cannot change from the Song screen; a failed `expectedNotes` would also fail the sheet's load | reject |
| 18 | blind | Key tag may not match a transposed song | maybe-false | Library cards (story 27) use the same `keyLabel(score.keyFifths)`. To settle it, check whether import stores `keyFifths` before or after transpose; it would only be low | reject |
| 19 | blind | History empty text says "lượt" while the tab says "Lần luyện" | low | Both are natural Vietnamese; cosmetic | reject |
| 20 | blind | The e2e spec uses fixed `waitForTimeout` | low | `song-layout.spec.ts` sleeps 300ms after scrolling. `expect.poll` is a direct swap | patch |
| 21 | blind | The 20s timeout masks a slow test | low | The test was already 3.6s at baseline and is only slow under the parallel full suite; no behaviour is hidden | reject |
| 22 | edge | `loopPass` misses the wrap on loops of 1 beat or less | low | The frame compares against the whole-beat-throttled `positionBeat`; only a one-note bar of 1 beat or less triggers it | reject |
| 23 | edge | `setLoop` while playing past B starts at pass 1, so the first real pass reads 2 | low | Needs a drag-set loop behind the cursor during playback; rare. The fix adds a branch | reject |
| 24 | edge | `countInBpm` is stale after `[`/`]` during the count-in | low | The count-in is one bar (about 1–2s) | reject |
| 25 | edge | Readout total ignores pickup or renumbered bars | medium | `readoutOf` mixes `measureLabel` (a printed number, 0 for a pickup) with `printedBars` (a count), so a pickup song ends on "Ô 8 / 9" | patch |
| 26 | edge | Range uses `expectedNotes`, not `runNotes()` as the spec says | false | The whole-song range is the right fact for Thông tin (the import range check). `runNotes()` would shift with the cursor; the deviation is noted in Implementation Notes | reject |

## Design Notes

Decisions where the docs and mocks disagree (the docs win; the human can override at the checkpoint):
- **Level meter:** 5 bars (D:868), not the mock's 7.
- **Mic prompt copy and ghost button:** per E:126, not the KSW Tuner copy.
- **Clearance:** grows with the prompt (E:126).
- **Live listening state:** in the panel callout slot (D:791, E:105), not above the tabs.
- **Mic chip:** last in the dock, and only while live (the D:792-799 list order and the mock). There is no "Micro đang tắt" chip.
- **Skeleton caption:** under the sheet skeleton (E:170).
- **Count-in tempo:** rounded to a whole BPM.
- **Mode buttons:** stay `aria-pressed` buttons styled as the dock segmented control, so the e2e mode selectors survive (story 35 owns selector churn).
- **HeadphoneHint:** stays the current dialog. Moving it into the panel is left for a later story.
- **Mock live card details** (heard note in red, fingering comparison) belong to story 30's live feedback and are not built here.

## Verification

**Commands:**
- `npm run check` -- expected: all green.
- `npx playwright test` -- expected: pass (playback, wait-mode, tempo-mode, success-signal, sheet-phone).

**Manual checks:**
- `npm run dev` at 1440×900 and at 1200×800, `#/song/starter:trong-com`: Nghe playing with a loop, the Theo nhịp count-in, Chờ before the mic, Chờ listening (fake mic), and loading (throttled). Light and dark screenshots.
