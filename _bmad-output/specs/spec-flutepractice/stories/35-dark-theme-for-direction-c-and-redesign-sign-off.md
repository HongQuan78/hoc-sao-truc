---
title: 'Dark theme for direction C and redesign sign-off'
type: 'feature'
created: '2026-12-16'
status: 'done'
baseline_commit: '74eee5bb6f7a46b58fff2668d9deab1673529900'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Đêm (dark) already switches every token through `[data-theme="dark"]`, but nothing checks it. Several text-on-fill pairs fail WCAG AA in dark. White text sits on mint `primary-strong-dark` (about 1.5:1) on `.button--accent` and the hovered "Luyện bài" button. White sits on `feedback-wrong-dark` (about 2.9:1) on `.button--destructive`, and white glyphs sit on the light feedback tones in `.sheet-mark`. Shadows built from `on-surface`/`inverse-surface` become light halos, and the browser `theme-color` follows the OS rather than the chosen theme. Story 35 also has to close the redesign: e2e selectors and screenshots, and a review of each screen against its mock.

**Approach:**
- Fix the token pairs in DESIGN.md (the single source), regenerate `tokens.css`, and add a contrast test that fails the build when any declared pair drops below AA in either theme.
- Harden the fragile e2e selectors.
- Capture every redesigned screen in Ngày and Đêm at 1440×900 next to its mockup, then write the findings into a sign-off report.

**Decisions (agent, docs-first):**
- **New token `on-tone`** (light `#FFFFFF`, dark `#0C0E12`): the text or glyph colour on fills that have a light Đêm twin (`primary-strong`, the `feedback-*` bases). It is used by `.button--accent`, `.song-card__practice`, `.button--destructive` and `.sheet-mark`. `on-primary` stays white with no twin: it is the flute and the play glyph on `#0F9D6B`, which never changes ("never recolour the flute").
- **New token `shadow`** (light `#0C0E12`, dark `#000000`): all `--shadow-*` mixes use it, so Đêm shadows stay dark.
- **`applyTheme` writes `<meta name="theme-color">`** to the resolved surface (`#FFFFFF` / `#0E1014`), so a forced theme matches the browser chrome. The manifest stays white, because it cannot vary by theme.
- **Values move only when contrast fails.** A `-dark` value changes only if the contrast test fails it. Each change is recorded in DESIGN.md as still `[ASSUMPTION]`, and the human reviews it visually after this story (done checkpoint).
- **`primary-tint`** (brand wind stroke, tuner ring) keeps its value: it is decorative, the brand rule forbids recolouring it, and the visual review judges it.
- **Human answers (2026-12-16):**
  - **Review deviations:** fix the small ones in this story (CSS or token level: spacing, colour, weight, radius, a missing state style). Append structural ones (layout, new components, behaviour) to `deferred-work.md`.
  - **Screenshots:** an opt-in capture spec (`SIGNOFF=1`, skipped in a normal `npm run e2e`) writes app and mock PNGs for each screen in Ngày and Đêm to the gitignored `test-results/signoff/`. No committed baselines.
  - **Spec size:** kept as one spec (~2,200 tokens).

## Boundaries & Constraints

**Always:**
- Colours come only from DESIGN.md frontmatter through `npm run tokens`; no raw hex in components. `tokens.test.ts` stays green.
- Contrast thresholds: body or label text ≥ 4.5:1, large text (≥ 24px, or ≥ 18.66px bold) and icons or control boundaries ≥ 3:1. Translucent tokens are composited over their stated backdrop before measuring.
- `on-surface-faint` is exempt only where it is decorative or disabled (DESIGN.md).
- `npm run check` passes, and the full `npm run e2e` passes.

**Never:**
- No change to routes, scoring, storage or behaviour. Light (Ngày) values, layout and copy change only to fix a small review deviation (per Decisions), never as an ad-hoc redesign.
- No redesign below 1024px.
- No network, analytics or new runtime dependencies.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Accent button, Đêm | `.button--accent` on `surface-dark` | ink-dark `on-tone` text on mint, ≥ 4.5:1 | Contrast test lists the failing pair by name |
| Destructive, Đêm | Delete-confirm "Xoá" | `on-tone` on `feedback-wrong-dark` ≥ 4.5:1 | same |
| Feedback mark, Đêm | `.sheet-mark--*` on `staff-paper-dark` | glyph `on-tone` ≥ 3:1 on each tone; tone ≥ 3:1 against the paper | same |
| Forced theme | OS light, setting Đêm | `data-theme="dark"` and meta `theme-color` = `#0E1014` | System setting: meta follows the OS change live |
| Shadow, Đêm | card hover, dock, dialog | shadow drawn from `shadow` (black), no light halo | N/A |
| Translucent token | `primary-container-dark` behind `on-primary-container-dark` | composited over `surface-dark`, then measured | N/A |

</frozen-after-approval>

## Code Map

- `_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md` -- frontmatter `colors` (:21-130): add `on-tone`, `on-tone-dark`, `shadow` and `shadow-dark`, and adjust any `-dark` the contrast test fails. Describe `on-tone` in the Colors prose (:707-721).
- `scripts/gen-tokens.ts` -- unchanged. It emits a `-dark` twin under `:root[data-theme="dark"]` (:56-95). Run `npm run tokens` to rewrite `src/ui/tokens.css`.
- New `scripts/contrast.test.ts` -- parses `generateTokensCss` output (reuse `DESIGN_MD_PATH` and the light and dark block split, as `tokens.test.ts:27-31` does). WCAG luminance, alpha compositing over a named backdrop. A table of pairs `{fg, bg, backdrop?, min}` covering: on-surface, -soft and -variant on surface, stage, container and raised; primary-strong text on surface; on-primary-container on primary-container; on-tone on primary-strong and on each feedback base; feedback `-text` on its `-container` and on surface; on-inverse-* on inverse-surface; inverse-primary on inverse-primary-container over inverse-surface; staff ink, line, label and meta on staff-paper; feedback bases on staff-paper (3:1); outline-strong on surface (3:1); focus-ring on surface (3:1); on-primary on primary (3:1, icon).
- `src/ui/base.css` -- `:root` shadows (:6-20) switch to `--color-shadow`. `.button--accent` (:160), `.button--destructive` (:172), `.song-card__practice` hover and focus (:3145-3151) and `.sheet-mark` (:4637) use `--color-on-tone`. Check the other `on-primary` uses (:162 :174 :368 :952 :2025 :2595 :3146 :3151 :4420 :4564 :4947 :7220): keep `on-primary` where the fill is `primary`. The only dark rule today is `.results-ring__track` (:3761).
- `src/app/theme/theme.ts` -- `applyTheme` (:19-28): also set the `meta[name=theme-color]` content (both tags, or replace them with one). Test: `src/app/theme/*.test.ts`.
- `public/theme-boot.js` (:23-33) -- set the same meta on first paint. `index.html:7-8` holds the two media-keyed tags.
- `src/ui/PitchTrail.tsx:39-43` -- raw hex fallbacks are acceptable (used only when a variable is missing); leave them.
- e2e: no stale selectors (audit). Harden `getByText('Lần luyện')` → `getByRole('tab', { name: 'Lần luyện' })` at `tempo-mode.spec.ts:138`, `wait-mode.spec.ts:163` and `success-signal.spec.ts:166`, and add `exact: true` to "Phát" / "Tạm dừng" at `playback.spec.ts:42,60,94,100`. Add a dark smoke spec (`e2e/dark-theme.spec.ts`): set Đêm in Settings, open Library, Song, Tuner and Nhạc lý, and assert `data-theme`, the computed body background `#0E1014` and the meta theme-color.
- Mockups for the review live in `_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/key-*.html` (the welcome-setup, library, import, song-practice, song-wait-results, tuner, theory, lesson, settings and states-errors screens). Playwright can open them as `file://`.
- Sign-off report: new `_bmad-output/implementation-artifacts/redesign-signoff.md`, with one row per screen: mock, Ngày verdict, Đêm verdict, deviations and their disposition.

## Tasks & Acceptance

**Execution:**
- [x] `DESIGN.md`, `src/ui/tokens.css` -- add `on-tone`/`shadow` (+ `-dark`), regenerate -- the source of every fix.
- [x] `scripts/contrast.test.ts` -- the pair table and the AA check in both themes, then adjust any failing `-dark` value in DESIGN.md -- the Accessibility Floor gate.
- [x] `src/ui/base.css` -- the shadows and the `on-tone` call sites -- fixes the failing pairs and the halos.
- [x] `src/app/theme/theme.ts`, `public/theme-boot.js` (+ test) -- meta theme-color follows the resolved theme.
- [x] `e2e/*.spec.ts` -- selector hardening plus `dark-theme.spec.ts` -- story 35's e2e scope.
- [x] `e2e/signoff.spec.ts` (opt-in), `_bmad-output/implementation-artifacts/redesign-signoff.md`, small fixes in `src/ui/base.css`, structural ones in `deferred-work.md` -- capture, compare and close -- the sign-off.

**Acceptance Criteria:**
- Given the token table, when `npm run check` runs, then the contrast test passes in Ngày and Đêm, and lowering any listed pair below its threshold fails it with the pair's name.
- Given Đêm on each redesigned screen, when it renders at 1440×900, then no text is unreadable and no shadow reads as a light glow.
- Given the redesign, when the sign-off report is read, then every mock screen has a Ngày and an Đêm verdict and every deviation has a disposition.
- Given `npm run e2e`, when it runs, then all specs pass, including the dark smoke spec.

## Implementation Notes

- New tokens: `on-tone` (`#FFFFFF`, dark `#0C0E12`) and `shadow` (`#0C0E12`, dark `#000000`). Once `on-tone` existed, every declared pair passed in both themes, including the pairs the review added (captions on staff paper, labels in the cursor and loop washes, containers over raised and container surfaces). No `-dark` value moved, so all of them stay `[ASSUMPTION]`.
- `scripts/contrast.test.ts` composites translucent tokens over their backdrop and names each failing pair. It throws on a missing dark block or a colour it cannot parse. The test tying `THEME_COLOR` to DESIGN.md lives in `theme-boot.test.ts`, because the node tsconfig has no DOM lib.
- Shadows: every drop shadow mixes `--color-shadow`. The ink-button and dock inset highlights keep `on-inverse-surface` on purpose.
- Sign-off fixes:
  - The `.callout__target` wrap (in the 304px panel the words now keep their line and the diagram wraps below them).
  - A skeleton layout shift. The 300 ms-minimum sheet skeleton stayed in normal flow after `ready`, so the sheet jumped about 451px. A drag in that window looped the wrong bar, which made `playback.spec.ts:70` fail intermittently from before this story. The held skeleton is now drawn over the stage instead.
- Deferred: MiniStaff previews (not yet engraved); the weak ink primary button in Đêm (for the human review); the A/B flag letters at 3.5:1 (pre-existing).
- Verification: `npm run check` is green (97 files, 1438 tests). `npm run e2e`: 19 passed, 11 skipped (the opt-in sign-off capture).

## Spec Change Log

## Review Triage Log

| # | Source | Finding | Verdict | Evidence / route |
|---|--------|---------|---------|------------------|
| 1 | verification-gap, blind | `on-tone` call sites (accent, destructive, card "Luyện bài", sheet marks) are never checked in Đêm; reverting one still passes every test | medium | Pre-verified: the dark smoke spec reads only body, meta and token. Patch: assert the hovered card's computed colour in `dark-theme.spec.ts`. |
| 2 | verification-gap, blind | Đêm shadows are checked only through the `--color-shadow` token, never a real `box-shadow` | medium | Pre-verified. Patch: assert the hovered card's computed shadow is black. |
| 3 | verification-gap | The `.callout__target` wrap fix has no layout test | low | jsdom cannot measure layout, and an e2e bounding-box test costs more than it protects; the fix would not be a direct correction. Rejected. |
| 4 | blind, edge | The contrast table misses pairs the app renders: feedback `-text` on staff paper, labels on cursor-wash/loop-region over paper, containers over surface-container and surface-raised | medium | `staff-paper-dark` ≠ `surface-dark`, and these captions are the most-read text on the sheet. Patch: add the pairs. |
| 5 | blind, edge | Contrast parsing silently falls back to light (dark selector missing, an unparsed or 7-digit hex) | low | `indexOf` returns -1, so the "dark block" becomes the whole file; the regex accepts 7 digits. Direct fix. Patch. |
| 6 | blind | `THEME_COLOR` and theme-boot.js duplicate the surface hexes with nothing tying them to DESIGN.md | medium | Changing `surface-dark` would leave the browser chrome colour stale, with no test failing. Patch: a unit test against the generated tokens. |
| 7 | blind | DESIGN.md mark bullets still say "white" glyphs after the new on-tone sentence | low | Lines ~866–869 contradict the new sentence. Direct fix. Patch. |
| 8 | blind | The sign-off capture never produces a Phô mark | low | `waitWithMarks` plays an octave slip, a wrong note and correct notes only. Patch: a caveat in the report; the token pair is already gated. |
| 9 | blind | `playNote` may queue stale notes in the capture loops | low | The captures completed; this is opt-in tooling only, and the fix adds waits and branches. Rejected. |
| 10 | blind | Mock captures use fallback fonts and the report doesn't say so | low | `page.route` aborts http(s) requests. Patch: a caveat in the report. |
| 11 | blind | `.callout__target > div` / `> svg` depend on the exact child structure; svg `height:auto` without a viewBox | low | `FingeringDiagram` emits a viewBox (:50, :101), and the structure matches ListeningCallout today. Rejected. |
| 12 | blind | Spec status and sprint status disagree | false | Sprint status moves at step 5 by design. |
| 13 | blind | The spec's working sections are empty | false | Implementation Notes are filled at step 5; the Spec Change Log is empty because there was no loopback. |
| 14 | edge | The dark smoke spec only uses hash `goto`, so the boot-script path never runs end-to-end | low | Hash-only navigation stays in the same document. Direct fix: one reload plus asserts. Patch. |
| 15 | edge | `.callout__target > div` with `flex: 1 0 auto` cannot shrink, so long text overflows in Chữ lớn or English | medium | flex-shrink 0 with a max-content basis exceeds the 304px panel. Patch: `flex: 1 1 auto; min-width: 0`. |
| 16 | edge | The sign-off states-errors capture uses a fixed sleep and may capture a blank page | low | Direct fix: wait for the heading. Patch. |
| 17 | edge | `SIGNOFF=1` without `--project` makes the projects overwrite each other's PNGs | false | `android-chrome` has `testMatch: 'success-signal.spec.ts'`, so only one project runs the sign-off spec. |
| 18 | edge | The claim "on-primary is only the flute and the play glyph" is false: the A/B flag letters are white 10.5px text on #0F9D6B (about 3.5:1) | medium | `.sheet__handle` uses on-primary. Patch the prose; the flag-letter AA failure predates this story (story 28), so it is deferred. |
| 19 | edge | The claim "every shadow colour mixes `shadow`" is false: ink-button and float keep `on-inverse-surface` inset highlights | low | The highlights are intentional. Patch: reword the prose. |
| 20 | verification run (orchestrator) | `e2e/playback.spec.ts:70` drag-to-loop reads "Ô 1–11", and it also fails at baseline 74eee5b | high | A real layout shift: the 300 ms-minimum `.sheet-skeleton` stays in normal flow above `.sheet__stage` after `data-state=ready`, then drops away, so the drawing jumps about 451px mid-drag and a drag or tap lands on the wrong bar. It predates this story, but story 35 owns keeping e2e green. Patch: once the sheet is ready, the skeleton is drawn over the stage (absolutely positioned). Playback spec 3/3 passed, and the stress probe passed 48/48. |

## Verification

**Commands:**
- `npm run tokens && npm run check` -- expected: tokens are in sync; lint, types, unit tests (including contrast), build and bundle check pass.
- `npm run e2e` -- expected: every spec passes on both projects.

**Manual checks:**
- In Settings, toggle Đêm and walk Library, Song (Chờ with marks, Results), Tuner, Nhạc lý, Lesson and Settings: check readability, that shadows stay dark, and that the browser chrome is dark.
