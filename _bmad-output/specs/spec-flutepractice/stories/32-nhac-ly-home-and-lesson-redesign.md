---
title: 'Nhạc lý home and lesson redesign'
type: 'feature'
created: '2026-12-15'
status: 'done'
baseline_commit: '0549d64daa186167fb6072f21e5a424c66abc0a9'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/key-theory.html'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/key-lesson.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Nhạc lý is still the pre-redesign look. The home is a plain list: a text "Học tiếp" card, and chapter headings over song-style lesson cards. The Lesson is a narrow stack under a floating ✕, with an unlabelled stepper, plain option buttons, no listening state in Thổi thử, and a bare tap button. Both screens show bare "Đang tải…" text (CAP-12).

**Approach:** Rebuild `#/theory` and `#/lesson/:slug` per mockups/key-theory.html and key-lesson.html, using the existing data only:
- **Home** (page container): a header with overall progress, the "Học tiếp" hero, and four chapter cards. Each chapter card has its progress and lesson rows with exercise-type icons. First-visit and all-done states.
- **Lesson** (focus layout): a lesson bar (✕, breadcrumb + title, "Bước n/m", stepper segments labelled by step type), a centred body column and a footer bar. Restyle every step type: Chọn đáp án right/wrong; Thổi thử with the listening pill + level meter; the round Gõ nhịp pad with a beat lane; the lesson-done card.

Lesson content, grading, saving and navigation rules do not change.

**Decisions (human delegated "do your best", 2026-12-15):**
- **Chapter layout:** each chapter card holds its progress and the lessons as rows (mock), in a 4-up grid.
- **Lesson bar:** ✕, the breadcrumb "Nhạc lý / {chapter}", the title at section-title 15/600, "Bước n/m", a minutes chip and the labelled stepper.
- **Sizes:** the docs win:
  - a 6px stepper with 4px gaps, whose current step is `primary-strong`;
  - quiz tiles at least 56px high, 1px border, 12px radius, 16/600 text, with a kbd badge;
  - a 720px body column;
  - a 160px pad on `primary-container`;
  - a 5-bar meter.
- **Spec length:** kept as one spec (~2,800 tokens).

## Boundaries & Constraints

**Always:**
- DESIGN.md tokens only; no raw hex. Strings go through `t()` in vi.json and en.json, use `{address}`, and unused keys are deleted.
- Feedback is shape + word + colour (`NoteBadge`, `FEEDBACK_STYLE`). Disabled "Tiếp" shows its reason (`aria-describedby`).
- Keyboard: Enter = Tiếp, `1`–`4` = answer, Space = tap (Gõ nhịp only), `←` = back to explanation. Show the hints only on fine pointers.
- Frames never reach React state (AD-3). The Thổi thử level meter is written through refs, like `TestNoteStep.tsx`.
- Every existing theory test id and data attribute stays (the list is in the Code Map).
- Loading uses skeletons via `useDelayedVisibility` (150 ms delay, at least 300 ms shown).
- Reduced motion turns off the pad pulse and the segment transitions. `npm run check` passes.

**Never:**
- No change to `core/lessons`, `core/schemas`, `core/scoring`, `app/practice/*-session.ts`, the stores, Dexie, routes or lesson JSON.
- No feature-to-feature imports.
- No redesign below 1024px; keep it usable.
- No new behaviour from the mocks:
  - no mistake-based suggestion chip ("Gợi ý từ lần luyện…");
  - no "còn khoảng N phút";
  - no "Chọn lại" retry (E:142);
  - no fingering-difference hint ("bịt lỗ 6…");
  - no Space-pauses-listening;
  - no "Thổi đúng x/y nốt" stat;
  - no new gating of "Tiếp" in Gõ nhịp.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| First visit | no progress records | The hero has the kicker "Bắt đầu ở đây", "Đọc khuông nhạc · Bài 1 · 3 phút", the title, "Bắt đầu học", and "Mọi bài đều mở, đây chỉ là thứ tự gợi ý." Header "0 / 10 bài đã học" | N/A |
| In progress | Bài 2 at step 3/6 | The hero has the kicker "Học tiếp", the stepper preview, "Đang học · bước 3/6 · Thổi thử" and the ink "Học tiếp" button. The chapter row shows a half-ring disc + "Đang học · bước 3/6" | N/A |
| Chapter done | every lesson in the chapter done | ✓ tile, "Đã học xong chương này", footer "Thêm bài học sẽ có sau." | N/A |
| All done | `continueSuggestion` → null | The hero has "10 / 10 bài", the all-done line and a soft "Mở Bài nhạc" (→ Library). `theory-continue` keeps `data-slug=""` | N/A |
| Loading | lessons or progress not loaded | Skeleton in the final geometry (hero + 4 cards); no "Đang tải…" text | Lesson-load errors are recorded as now |
| Chọn đáp án right | pick the answer | The tile turns `-container` with ✓ + "Đúng"; the other tiles dim; the staff names are revealed; feedback = the why; "Tiếp" enabled | N/A |
| Chọn đáp án wrong | pick a wrong option | The chosen tile ✕; the answer tile is dashed and tagged "Đáp án đúng"; "Chưa đúng — đáp án là X." + why; "Tiếp" enabled; no retry | N/A |
| Thổi thử | mic running | Left card: target note, staff, `FingeringDiagram size={20} numbers`. Right card: `ListeningPill` "Đang nghe" + 5-bar meter, mini ribbon, existing feedback | Silence/no mic → the existing choose fallback; denied → `MicDeniedHelp variant="accordion"` |
| Gõ nhịp | run | The lane shows the count-in, then one chip per onset (Đúng nhịp / Sớm / Muộn from `marks`; the current beat in jade). Round 160px pad (`primary-container`, jade pulse), metronome dots, tally "Đúng nhịp n / m" | N/A |
| Lesson done | last step finished | Card: ✓ "Xong bài.", summary, tags (n/n bước, N phút), the practice link (existing), "Về Nhạc lý", "Học lại từ đầu", next-lesson tile (from `continueSuggestion`, hidden when null) | N/A |
| Not found | bad slug | The restyled `lesson-not-found` card under the lesson bar | N/A |

</frozen-after-approval>

## Code Map

- `src/features/theory/TheoryScreen.tsx`:
  - Rebuild it as `.theory` in the page container. The header pattern follows `.library__head` / `.tuner__head` (`base.css` 2025-2048, 1360-1402). `library__header` is dead.
  - Keep the test ids: `theory-continue` (`data-slug`), `theory-continue-link`, `theory-chapter` (`data-chapter`), `lesson-card` (`data-slug`, `data-done`; now on the row) and `lesson-card-progress`. Keep the texts pinned in `theory.test.tsx`: L124, 126, 130, 141, 151, 181-184, 414.
  - Exercise types per lesson = the distinct `step.type` values, except `explain`. Labels come from `lesson.kind.*`.
  - The hero's right panel shows `MiniStaff` with up to 3 distinct notes from the lesson's steps, or nothing.
- `src/features/theory/LessonScreen.tsx` + `LessonPlayer.tsx`:
  - Replace the floating `BackLink` + h1 with a lesson bar: ✕ (`nav.exitLesson` tooltip "Thoát bài học — tiến độ được lưu"), the crumb, the title, "Bước n/m" and the labelled stepper. The player owns the current step, so it renders the bar; LessonScreen passes the title and exit href. The loading and not-found states render a bar without a stepper.
  - Footer bar: back ("Xem lại giải thích", `lesson-back`) on the left, the hints in the middle, "Tiếp" (`lesson-next`) + Enter kbd on the right.
  - Keep `lesson-player` (`data-step`, `data-step-type`) and `lesson-prompt`. Keep `saveStep`/`markDone`/`backTarget` untouched.
  - Restyle `LessonDone` (`lesson-done`, `lesson-practice-link`).
- `src/features/theory/LessonStepper.tsx` -- Add a label under each segment (`lesson.kind.<type>`; takes `steps`). Keep `role=progressbar`, `lesson-stepper` and `data-state`. The hero preview reuses it without labels.
- `src/features/theory/ChoiceQuestion.tsx` -- Restyle as tiles with kbd badges. Keep `quiz-option` `data-state` and `choice-feedback` `data-result`. Option text is matched with `endsWith` (test L102), so the kbd badge comes before the label.
- `src/features/theory/PlayStep.tsx`:
  - Make it two cards. Add `ListeningPill` + `LevelMeter`, fed from `engine.pitch.subscribe` through refs (`levelOf(frame.rms)`, gated against `engine.config.gateRms`).
  - Use `MicDeniedHelp variant="accordion"`.
  - Keep the test ids: `play-step` (`data-mode`), `mic-note`, `lesson-mic-*`, `lesson-fingering` (`data-midi`), `lesson-shift-note`, `play-feedback`, `lesson-skip`.
- `src/features/theory/TapStep.tsx`:
  - Add the beat lane (count-in cells, then onset cells with chips from `byOnset`), the metronome dots (from `beat`) and the tally.
  - Keep the pad handlers, the Space listener and the test ids: `tap-step` (`data-phase`), `rhythm-pad`, `tap-marks`, `tap-summary`, `tap-start`.
- `src/features/theory/ListenStep.tsx` -- Restyle only (`listen-play`).
- `src/ui/icons` -- Add `TapIcon` and `ListenIcon` (speaker). Choose = `CheckIcon`, play = `MicIcon`.
- Reuse from `src/ui`: `Button`/`ButtonLink`/`IconButton`, `Card`, `NoteBadge`, `ListeningPill`, `LevelMeter`, `FingeringDiagram`, `MiniStaff`, `Skeleton`/`useDelayedVisibility`, `Notice`.
- `src/ui/base.css`:
  - Replace 4603-4801 (the Nhạc lý block) with `.theory*`, `.lesson-bar*`, `.lesson__body`, `.lesson-foot`, `.quiz-tile`, `.beat-lane`, `.rhythm-pad`, `.lesson-done`.
  - Drop the uses of `.song-list`/`.library__section` from theory.
  - Grid: 4-up at ≥1280px, 3-up at 1024–1279px (E:223).
- `src/content/i18n/vi.json` / `en.json` -- `theory.*` L93-108, `lesson.*` L109-162.
- Tests: `src/features/theory/theory.test.tsx`. There is no e2e spec for theory.

## Tasks & Acceptance

**Execution:**
- [x] `src/ui/icons/*`, `src/ui/index.ts` -- TapIcon, ListenIcon.
- [x] `src/features/theory/LessonStepper.tsx` -- labelled segments, plus a compact variant for the hero.
- [x] `src/features/theory/TheoryScreen.tsx` -- header + overall progress, hero (first-visit / in-progress / all-done), chapter cards with rows, the skeleton.
- [x] `src/features/theory/LessonScreen.tsx`, `LessonPlayer.tsx` -- lesson bar, body column, footer bar, done card, loading skeleton, not-found.
- [x] `src/features/theory/ChoiceQuestion.tsx`, `PlayStep.tsx`, `TapStep.tsx`, `ListenStep.tsx` -- the step layouts from the matrix.
- [x] `src/ui/base.css` -- the new rules; delete the dead theory/lesson rules.
- [x] `src/content/i18n/vi.json`, `en.json` -- new strings; remove unused ones.
- [x] `src/features/theory/theory.test.tsx` -- update the pinned tests. Add tests for:
  - first-visit and all-done hero;
  - chapter progress "x/y";
  - exercise-type icons per row;
  - the skeleton (no "Đang tải");
  - stepper labels;
  - the wrong answer revealing "Đáp án đúng";
  - the Thổi thử meter written from frames;
  - beat-lane chips from taps;
  - the next-lesson tile.

**Acceptance Criteria:**
- Given 1440×900 with mixed progress, when `#/theory` shows, then the header, the hero and all four chapter cards are visible, centred in the 1344px container.
- Given a lesson at 1440×900, when any step shows, then the lesson bar, the prompt, the step body and the footer "Tiếp" are visible without scrolling. Tab order: ✕ → step controls → back → Tiếp.
- Given `npm run check` and `npx playwright test`, then all pass, except the known `settings.spec.ts:99`.

## Implementation Notes

- Implemented by a subagent from this spec.
- New files:
  - `LessonBar.tsx`;
  - `step-kind.ts` (the step icons, the exercise types per lesson, the hero notes).
- New icons: `TapIcon` and `ListenIcon`.
- `ChoiceQuestion` change:
  - `onCorrect` became `onAnswered`.
  - A wrong pick reveals the answer and closes the question (matrix row, E:142). Before this story, a retry was required until the right pick. Nghe & nhận shares the component, so the same rule applies there.
  - The Thổi thử choice fallback passes `retry`, so every target must still be named correctly.
- `nav.exitLesson` is now the tooltip text "Thoát bài học — tiến độ được lưu".
- The lesson bar and footer are `div`s: a `header` inside a section was read as a banner in jsdom.
- `keys.ts` and `options.ts` differ only in line endings.
- At verification: `npm run check` passed with 1380 tests. `npx playwright test` passed 15 of 17. One failure is the known `settings.spec.ts:99`. The other is `playback.spec.ts:70`, which timed out under load and passed 3/3 in isolation.

## Spec Change Log

## Review Triage Log

| # | Layer | Finding | Verdict | Evidence | Route |
|---|-------|---------|---------|----------|-------|
| 1 | edge | Going back to a wrongly answered choose step shows the right tile and "Đúng rồi" | medium | `initiallySolved={already}` sets picked = answer; reachable via Tiếp from an explain step | patch |
| 2 | edge, blind | The beat lane lights "Gõ đi" on several cells in the same beat | medium | `Math.floor(onset) === at`; `not-moc-don-dau-lang.json` has onsets [0, 0.5, …] | patch |
| 3 | blind | The exercise-type tooltips are hidden by the stretched link | low | `.theory-row__link::after` inset 0 sits above `.theory-row__types`; direct CSS fix | patch |
| 4 | edge, blind | firstVisit counts progress for removed slugs | low | `Object.keys(progress).length`; a one-line direct fix | patch |
| 5 | edge, blind | The not-found page has no h1 | low | The title was demoted to h2; a direct fix (the loading state is transient and keeps none) | patch |
| 6 | verif | A wrong pick in the play fallback (`retry`) is untested | medium | Pre-verified: every fallback test picks the right answer | patch (test) |
| 7 | verif | A wrong pick in Nghe & nhận is untested | medium | Pre-verified: the listen tests always pick `step.answer` | patch (test) |
| 8 | verif | The footer hints and the non-choose disabled reasons are untested | low | Pre-verified; presentational text | defer |
| 9 | edge, blind | Wrong answers now pass choose/listen steps (a grading/navigation change) | false | The frozen matrix row "Chọn đáp án wrong … Tiếp enabled; no retry" and E:142 require it; surfaced to the human | reject |
| 10 | edge, blind | `useNextLesson` has an unhandled rejection | false | `loadLessons` collects errors into `{lessons, errors}` and does not reject; TheoryScreen uses the same pattern | reject |
| 11 | edge, blind | The hint omits "1–n" in the Thổi thử fallback; stale hints after answering; "Enter tiếp" while disabled | low | Hint text only; the fix needs the play mode plumbed into the player | reject |
| 12 | blind | The loading skeletons are silent to screen readers | low | `aria-busy` is set; adding a status needs new copy, against the spec's no-"Đang tải" rule | reject |
| 13 | blind | The done tags always read "n/n bước" | low | Matches the mock's "6/6 bước"; stats are excluded by the Never list | reject |
| 14 | blind | The ✕ accessible name is long | low | The spec chose this tooltip; IconButton uses the label as its tooltip | reject |
| 15 | blind | "Thêm bài học sẽ có sau." repeats; near-duplicate strings | low | Each repeat matches a mock state (chapter complete, all done) | reject |
| 16 | blind | The progress segments overflow as lessons grow | low | 10 lessons × 22px fits; no growth is planned | reject |
| 17 | blind | The legend is hard-coded | low | It mirrors the 4 exercise types in the mock legend | reject |
| 18 | blind | The hero staff notes are clickable | false | `LessonStaff` sets `onNoteClick` only when `hearable`; the hero does not pass it | reject |
| 19 | edge | Empty lesson list → "0 / 0 bài … đã học xong" | low | The lessons are bundled; unreachable in practice, and the fix adds a branch | reject |
| 20 | edge | An onset beyond `bars × bpb` gets no lane cell | low | The content never does this; the fix adds a clamp | reject |

## Design Notes

Where the mock and the docs disagree, the docs win, except for the decisions above:
- "Bắt đầu ở đây" (E:116), not "Bắt đầu từ đây".
- The done tag is "Đã học xong", as the tests pin.
- The page has a 32px top padding.
- Thổi thử keeps the mini ribbon (E:143).

## Verification

**Commands:**
- `npm run check` -- expected: all green.
- `npx playwright test` -- expected: pass, except the known `settings.spec.ts:99`.

**Manual checks:**
- `npm run dev` at 1440×900. Check:
  - `#/theory` in its first-visit, in-progress and all-done states;
  - a lesson through every step type, including a wrong answer, Thổi thử with the mic and Gõ nhịp with Space;
  - the done card.
