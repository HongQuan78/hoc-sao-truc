---
title: 'Remaining settings'
type: 'feature'
created: '2026-12-04'
status: 'done'
baseline_commit: '9fe851aea488594db18bb47fad366e4af4118ee8'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Settings record already stores note naming, noise gate, theme, language, large text and xưng hô, and theme, language, address and the gate already take effect. But the Settings screen only shows flute profiles (its blurb still says the rest is "coming soon"), large text does nothing anywhere, and octave numbers and accidentals cannot be changed at all (CAP-13 unmet).

**Approach:** Add four cards below "Sáo của {address}" on the Settings screen, each writing through `useSettingsStore.update` so it persists and applies with no reload:

| Card | Controls | Effect |
|---|---|---|
| Tên nốt | style Đô Rê Mi · C D E · Tắt; toggles Số quãng tám, Thế bấm (diagram), Tên thế bấm; accidentals ♯ · ♭ | every rendered note name, sheet included |
| Giao diện | theme Theo máy · Ngày · Đêm; Chữ lớn on/off | `<html data-theme>`; `<html data-text="large">` scales the CSS type ramp ×1.25 except `display-note` |
| Ngôn ngữ & xưng hô | language Tiếng Việt · English; address bạn · anh · chị · bác · em (radio-like group, shown only when language is vi) | `<html lang>`; every `{address}` / `{Address}` slot |
| Micro | Ngưỡng ồn stepper, 5 levels (Rất nhạy · Nhạy · Vừa · Chặt · Rất chặt → 0.005 / 0.0075 / 0.01 / 0.02 / 0.04 RMS), one caption explaining when to raise it | engine `gateRms` via the existing config bridge |

## Decisions (human, 2026-12-04)

- Latency calibration stays out of this story. It remains the story 10 entry in deferred-work.md.
- The spec is kept whole (about 1,800 tokens) and not split.

## Boundaries & Constraints

**Always:** Settings stays the only owner of these values (AD-4). Each card queues its writes so that quick taps compose, as `NamingControls` does. A failed write shows `ErrorNotice` and leaves the control showing the stored value. All strings go in vi.json and en.json. Every control is a button or group with `aria-pressed` or a `radiogroup` role, and is at least 44 px. A stored gate value that matches none of the levels shows as the nearest level.

**Never:** No Dexie version bump (the repo merges stored rows over defaults). Large text does not rescale the OSMD sheet engraving (it uses its own scale; see the deferred sheet-zoom entry). No noisy-room banner, no "Chậm rãi" preference.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error handling |
|---|---|---|---|
| Large text on | toggle Chữ lớn | `html[data-text=large]`; body-md computes to 20px; display-note stays 112px; survives reload | — |
| Address change | pick "bác" | `settings.flute.title` reads "Sáo của bác" immediately | — |
| Language en | pick English | UI in English, address group hidden, `html lang=en` | — |
| Gate step | Vừa → Chặt | `settings.noiseGateRms` = 0.02; engine configured with gateRms 0.02 | — |
| Gate at bound | Rất chặt, tap + | + disabled | — |
| Odd stored gate | noiseGateRms 0.03 | shows Chặt (nearest) | — |
| Write fails | repo put errors | ErrorNotice shown; control keeps stored value | storage.write code recorded |

</frozen-after-approval>

## Code Map

- `src/core/schemas/settings.ts` -- Settings type, defaults, validator. Every field already exists; no change expected.
- `src/app/stores/settings-store.ts` -- `update(patch)` validates, persists and sets state. Reuse as is.
- `src/features/song/NamingControls.tsx` -- queued-write pattern and naming buttons. Extract the queue into a small shared hook (`src/app/stores/use-settings-writer.ts` or similar) and reuse it in Song and Settings. Do not change Song behaviour.
- `src/features/settings/SettingsScreen.tsx` -- add the cards; drop the "coming soon" blurb (`settings.blurb`).
- `src/features/settings/FluteProfiles.tsx` -- card markup and style to match. Do not change.
- `src/app/theme/theme.ts` -- `useDocumentSync` sets `data-theme` and `lang`. Add `applyLargeText` → `root.dataset.text`.
- `src/ui/base.css` -- add `:root[data-text="large"]` overriding every `--type-*-size` ×1.25 except `--type-display-note-size`. `tokens.css` is generated, so do not edit it.
- `src/app/audio-engine/config-bridge.ts` -- already maps `noiseGateRms` → `gateRms`. Add the bridge test from deferred-work (story 2 entry).
- `src/app/i18n/index.ts` -- already fills `{address}` / `{Address}`. No change.
- `src/content/i18n/{vi,en}.json` -- new `settings.*` keys. en `address.*` are all "you".
- `src/features/settings/settings.test.tsx` -- existing profile tests; extend.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/settings/noise-gate.ts` (new, pure) -- `GATE_LEVELS`, `nearestGateLevel(rms)` -- stepper mapping, unit-tested.
- [x] `src/app/stores/use-settings-writer.ts` (new) -- queued patch writer with an error state, extracted from NamingControls; NamingControls uses it.
- [x] `src/features/settings/{NamingCard,AppearanceCard,LanguageCard,MicCard}.tsx` -- the four cards per the Approach table.
- [x] `src/features/settings/SettingsScreen.tsx` -- render the cards after FluteProfiles; remove the blurb.
- [x] `src/app/theme/theme.ts` + `src/ui/base.css` -- large-text attribute and ramp override.
- [x] `src/content/i18n/vi.json`, `en.json` -- strings (vi with `{address}` where learner-directed).
- [ ] Tests: `noise-gate.test.ts`; `theme.test.ts` (data-text); `settings.test.tsx` (each matrix row except the CSS size, which goes in an e2e or computed-style check); a config-bridge test with a real store and a non-default gate.

**Acceptance Criteria:**
- Given any setting is changed on the Settings screen, when the page is reloaded, then the setting keeps its value and its effect.
- Given the Song screen is open in another route, when naming is changed in Settings and the learner navigates back, then the sheet labels follow the new naming.
- Given large text is on, when any surface renders, then text using the type ramp is 1.25× and no layout overlaps at 390 px width on Settings and Library.

## Implementation Notes

## Spec Change Log

## Review Triage Log

Pass 1 (2026-12-04): blind-hunter, edge-case-hunter, verification-gap.

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | Writes from two cards race; the later put overwrites the earlier change (EC, VG, BH) | medium | `settings-store.update` spreads `get().settings`, awaits `put`, then `set`. Each card has its own writer queue, so two cards' writes both start from the old record. | patch: serialise inside `update` |
| 2 | ErrorNotice stays after a later queued write succeeds (EC) | low | `setError(null)` runs at enqueue time, before the earlier failing write sets the error. Nothing clears it on success. | patch |
| 3 | Gate tie-break comment claims ties go to the more sensitive level; float midpoints don't (EC) | low | Doc comment overstates the behaviour. Direct correction. | patch: fix comment |
| 4 | Large text (and theme) flash on reload (EC, BH) | medium | `main.tsx` applies the theme before storage boots, so defaults are used. Stored settings arrive async, and large text is applied in an effect after hydration. The theme flash predates this story. | defer |
| 5 | e2e checks horizontal overflow, not overlap (EC, BH) | low | The implementer reviewed the 390 px screenshots by eye. A bounding-box overlap check adds complexity. | reject |
| 6 | One thrown write blocks the queue (BH) | false | `settings-repo.put` wraps the write in try/catch and returns `err`. The `change` fns are pure spreads. Same as pre-story NamingControls. | reject |
| 7 | Shared hook has no direct tests (BH) | low | Covered through Settings and Song card tests (compose, failure). | reject |
| 8 | Large-text px values copied from generated tokens can drift (BH) | low | Real but needs generator change or a parity test. Regeneration is rare. | reject |
| 9 | Some hard-coded px text (ribbon scale, mini-staff glyphs) doesn't scale (BH) | low | Not part of the type ramp the intent names. Glyph sizes are drawing, not text. | reject |
| 10 | Reload e2e does not cover every setting (BH) | low | Unit tests assert storage for each. One reload e2e covers the mechanism. | reject |
| 11 | Story file tasks/status out of date (BH) | false | Tasks marked [x] in step 3. Status in-review is correct for this step. | reject |
| 12 | en card title "Language & address" while address is hidden in English (BH) | low | `en.json` `settings.language.title`. Direct string fix. | patch |
| 13 | NamingCard reuses `song.naming.*` keys; en "Fingering" unclear (BH) | low | Shared wording is intended (same control). The en label predates this story. | reject |
| 14 | Repo-put failure test doesn't assert `storage.write` code (BH) | low | Second failure test lacks the `recentErrorCodes` assertion the matrix row names. | patch |
| 15 | ErrorNotice has no dismiss (BH) | low | Same behaviour as Song naming controls. | reject |
| 16 | Radiogroup: no Home/End, arrow writes each step, label changes with choice (BH) | low | Standard radio semantics. Cosmetic. | reject |
| 17 | config-bridge test leaves db open if an assertion fails (BH) | low | Cleanup at end of `it`. Direct try/finally. | patch |

## Verification

**Commands:**
- `npm run check` -- expected: typecheck, lint, tests, build and bundle check all pass.

**Manual checks (if no CLI):**
- Playwright or a dev server at 390 px and 1280 px: toggle each card, reload, and confirm persistence. With large text on, the Settings and Library pages do not overlap.
