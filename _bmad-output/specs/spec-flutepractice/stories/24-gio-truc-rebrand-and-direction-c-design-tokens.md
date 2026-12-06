---
title: 'Gió Trúc rebrand and direction C design tokens'
type: 'feature'
created: '2026-12-06'
status: 'done'
baseline_commit: '6a380345d9d0572b90643bf1076589cba743c590'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** DESIGN.md was rewritten on 2026-12-06 for direction C, so `src/ui/tokens.css` is stale and `scripts/tokens.test.ts` fails. The CSS still uses token names DESIGN.md no longer emits. The app is still called "FlutePractice" publicly, and its icons are the old sky-blue and gold flute.

**Approach:** Regenerate the tokens and fix the test. Rename every use of a retired token. Rename everything the user can see to "Gió Trúc", and redraw the favicon and PWA icons as the jade logo tile from the direction C mockup. Change only tokens and branding; layouts stay as they are.

## Boundaries & Constraints

**Always:** DESIGN.md frontmatter stays the only source of tokens, and `src/ui/tokens.css` is only ever written by `npm run tokens`. Every retired name gets its new one: `accent-bamboo` → `primary`, `accent-bamboo-glow` → `cursor-wash`, `feedback-offpitch-fill` → `feedback-offpitch`, `transport-height` → `dock-height`. `rail-width` is removed. `npm run check` passes. The icon PNGs are produced by `npm run icons` and committed.

**Never:** No layout, component or markup changes; a half-migrated look is expected until stories 25–35 land. Don't touch internal identifiers: the Dexie name `flutepractice`, the `FlutePracticeDb` class, the `flutepractice.paint-hint` key, the `flutepractice-pitch` worklet name, the MIDI `<software>` tag, `package.json` name. No new font weights and no SMuFL font (story 28). Don't edit DESIGN.md. Don't update Playwright screenshots (story 35).

</frozen-after-approval>

## Code Map

- `scripts/gen-tokens.ts` -- generator; works as is. Only its comment on line 62 names the retired `feedback-offpitch-fill`.
- `scripts/tokens.test.ts` -- the dark-twin test asserts the old `#10181D`/`#FAF8F3`; the new surface is `#FFFFFF` (light) and `#0E1014` (dark).
- `src/ui/tokens.css` -- generated. The new output drops `--color-accent-bamboo`, `--color-accent-bamboo-glow`, `--color-feedback-offpitch-fill`, `--spacing-rail-width` (88px), `--spacing-transport-height` (72px) and `--type-label-letter-spacing` (0.01em; `label` no longer has letterSpacing). It adds about 100 new variables.
- `src/ui/base.css` -- uses every retired variable: accent-bamboo(-glow) on lines ~341–1483, feedback-offpitch-fill ~1509, rail-width 179, transport-height 1237, label-letter-spacing 97/121/382. It already defines local shell vars in `:root` (`--rail-width-compact: 72px`).
- `src/ui/PitchTrail.tsx:39-43` -- reads `--color-feedback-offpitch-fill` and has old-palette hex fallbacks.
- `src/app/sheet/use-sheet.ts` -- reads `--color-on-surface` and `--color-staff-ink`, which still exist. Leave it alone.
- `index.html` -- `<title>FlutePractice</title>`; theme-color meta `#FAF8F3`/`#10181D`.
- `vite.config.ts:39-49` -- manifest `name`, `short_name`, `background_color` `#FAF8F3`, `theme_color` `#5BB4E5`.
- `src/content/i18n/vi.json`, `en.json` -- `app.name` and the `error.storage.blocked.*` strings say FlutePractice.
- `scripts/gen-icons.mjs` -- dependency-free PNG rasteriser (supersampled `shade(u,v)`). It draws the old motif, and its colour constants name the old tokens.
- `public/favicon.svg` -- old motif.
- Logo source: `_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/direction-c-san-pham-hien-dai.html` line 118, a 32-unit SVG: tile `rx=8` in `#0F9D6B`; flute rotated −38° about the centre, a white rect `x4 y13.3 w24 h5.4 rx2.7`; node line at x=12.2 in jade; holes at x 7.6, 16.2, 19.4, 22.6 (r≈1) in jade; wind path `M5.5 25.5c3.2-2.2 6-0.6 8.6-1.8 2.2-1 3-2.8 5.4-3`, stroke `#BDF5DC`, width 1.7, round caps.

## Tasks & Acceptance

**Execution:**
- [x] `src/ui/tokens.css` -- run `npm run tokens` -- regenerate from the direction C frontmatter.
- [x] `scripts/tokens.test.ts` -- assert `#FFFFFF` light and `#0E1014` dark surface, and that none of the retired variable names is emitted -- fixes the failing test and guards the renames.
- [x] `scripts/gen-tokens.ts` -- update the stale comment example -- no behaviour change.
- [x] `src/ui/base.css` -- rename the retired variables. Give `.nav-rail` a local `--rail-width: 88px` next to `--rail-width-compact`. Drop the three `letter-spacing: var(--type-label-letter-spacing)` lines -- keeps the current layout working without retired tokens.
- [x] `src/ui/PitchTrail.tsx` -- read `--color-feedback-offpitch`, and update the fallbacks to the direction C hexes -- rename.
- [x] `index.html`, `vite.config.ts` -- title and manifest name/short_name "Gió Trúc". theme-color meta `#FFFFFF` light and `#0E1014` dark. Manifest `background_color` `#FFFFFF`, `theme_color` `#FFFFFF` -- public rename and colours.
- [x] `src/content/i18n/vi.json`, `en.json` -- replace "FlutePractice" with "Gió Trúc" in all user-facing strings -- public rename.
- [x] `scripts/gen-icons.mjs` + `public/icons/*.png` -- redraw `shade()` as the mockup logo (jade tile with 25% radius, white flute at −38°, jade node and holes, mint wind stroke). Maskable and apple variants are full-bleed jade with the motif inside the 80% safe zone. Run `npm run icons`.
- [x] `public/favicon.svg` -- replace with the mockup logo SVG (viewBox 0 0 32 32).

**Acceptance Criteria:**
- Given the repo, when `npm run check` runs, then typecheck, lint, all Vitest tests (including tokens.test.ts), build and bundle check pass.
- Given `src/` and `scripts/`, when searched for `accent-bamboo`, `feedback-offpitch-fill`, `spacing-rail-width`, `transport-height` and `type-label-letter-spacing`, then nothing outside DESIGN.md and the retired-names test list matches.
- Given the built app, when opened, then the tab title and the manifest name are "Gió Trúc", and the favicon and PWA icons show the jade tile with a white flute.
- Given `src/` user-visible strings (i18n catalogs, index.html, manifest), when searched for "FlutePractice", then there are no matches; internal identifiers are unchanged.
- Given the Song screen, when played, then the cursor, loop region and tuner still use the accent (now jade), with no unset-variable fallbacks.

## Design Notes

Choices made without asking (the human may override at the checkpoint):
- The manifest and light `theme-color` are white (`#FFFFFF`), not jade. The direction C top bar is white, so jade browser chrome would clash; the jade stays in the icon.
- `label` lost its 0.01em tracking in DESIGN.md, so the three rules that used it lose their letter-spacing rather than getting a hard-coded value.
- The nav rail still exists until story 25. It keeps its 88px width through a local, non-token variable in `base.css`, the same way `--rail-width-compact` already works.
- The transport bar's min-height follows `dock-height` (60px instead of 72px). It is a direct token rename, accepted as part of the half-migrated look.

## Verification

**Commands:**
- `npm run tokens && git diff --stat src/ui/tokens.css` -- expected: regenerated file.
- `npm run icons` -- expected: 4 PNGs written.
- `npm run check` -- expected: all green.

**Manual checks:**
- Open `public/icons/icon-512.png` and `icon-maskable-512.png` and compare them with the mockup lockup tile.

## Implementation Notes

- Implemented by a subagent from this spec; `npm run check` green (87 files, 1212 tests). Every `var(--…)` under `src/` resolves to a defined variable.
- `gen-icons.mjs` rasterises the mockup logo in its 32-unit space (rotated-frame tests for the flute, holes and node; the wind stroke as a sampled cubic Bézier). Maskable and apple icons scale the motif by 0.8, because the wind tail, counting its round cap, reaches about 15.0 units from the centre (12.0 after scaling), inside the 80% safe circle of radius 12.8.
- The renames are 1:1 per the frozen list, so some states now share a colour: the tap-line off-pitch dot fill equals its border, and the lesson stepper's done and current segments are both `primary`. Stories 25 and 32 restyle these.

## Spec Change Log

## Review Triage Log

| # | Layer | Finding | Verdict | Evidence | Route |
|---|-------|---------|---------|----------|-------|
| 1 | edge, blind | White `on-primary` text on jade in `.button--primary` | medium | `on-primary` is #FFFFFF on #0F9D6B (≈3.4:1), so AA text contrast fails; DESIGN.md `button-primary` is ink | patch |
| 2 | edge | `.transport__play` white icon on jade | false | DESIGN.md `dock-play` specifies `on-primary` on `primary`; it is an icon (3:1 non-text, met) | reject |
| 3 | edge | `.sheet__handle` white A/B label on jade | medium | The 13px label on a `primary` dot fails AA text contrast | patch (dot → primary-strong) |
| 4 | edge | `.results__best` text in `primary` | medium | #0F9D6B on white ≈3.4:1 for normal text | patch |
| 5 | edge | Results rim matches the correct segments | low | Personal best is also stated in `.results__best` text; story 30 redesigns Results; intent accepts a half-migrated look | reject |
| 6 | edge | Mini-staff current vs correct note both green | low | DESIGN gives no current colour for the old mini-staff, which story 28 retires and story 32 restyles; intent accepts a half-migrated look | reject |
| 7 | blind | Lesson stepper current = done | medium | Both `primary`; DESIGN.md `lesson-stepper.segment-current` is `primary-strong` | patch |
| 8 | edge | Fingering body nearly invisible (translucent cursor-wash) | medium | DESIGN.md `fingering-diagram` names `fingering-body`/`-stroke` tokens | patch |
| 9 | edge | `--rail-width` declared in `:root`, not `.nav-rail` | false | The spec said to put it "next to `--rail-width-compact`", which lives in `:root` | reject |
| 10 | edge, blind | Safe-zone comment says 14.2 units | low | With the 0.85 cap half-width the reach is ≈15.0 (12.0 scaled); a direct comment fix | patch |
| 11 | verif, blind | No test that CSS var references resolve | medium | Only the generator output is tested; a typo would make the cursor transparent with CI still green | patch |
| 12 | verif | No byte-sync test for icon PNGs | low | Icons were checked visually; the generator needs a render export first | defer |
| 13 | blind | Stale bamboo/gold comments | low | Direct comment corrections in 6 files | patch |
| 14 | blind | README and success-signal checklist still say FlutePractice | low | README title is the repo name, which is allowed; the tester checklist names the installed app wrongly | patch (checklist only) |
| 15 | blind | Dark PWA splash/chrome white; meta not updated on in-app theme | false | Pre-existing (the old manifest was also light-only and nothing ever updated the meta); the dark meta tag is set | reject |
| 16 | blind | Story status in-review vs sprint in-progress | false | Sprint sync to review happens when the step-05 presentation finishes | reject |
| 17 | blind | Old-palette hex values in tests | low | Arbitrary test inputs; no behaviour depends on them | reject |
| 18 | blind | Dark theme cursor uses light jade | false | #0F9D6B on #0E1014 ≈5.5:1, above 3:1; dark twins belong to story 35 | reject |
| 19 | blind | Off-pitch tap dot fill equals border | false | Matches the correct dot (solid fill and border); the frozen rename maps fill → `feedback-offpitch` | reject |
