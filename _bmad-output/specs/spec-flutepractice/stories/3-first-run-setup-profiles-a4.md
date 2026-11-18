---
title: 'First-run setup, flute profiles and A4 calibration'
type: 'feature'
created: '2026-11-18'
status: 'done'
route: 'dispatch'
baseline_commit: '2fdf935c596b05b406265b5ab99e9d0b1c9c3bc9'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture/architecture-FlutePractice-2026-11-17/ARCHITECTURE-SPINE.md'
  - '{project-root}/_bmad-output/specs/spec-flutepractice/data-model.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The app does not yet know which flute the learner holds. A4 is fixed at 440 Hz, the accepted pitch range is a generic default, and there is no fingering chart. A new learner has no guided path from first load to a first detected note (CAP-1). There is also no way to keep several flutes (CAP-13, profiles).

**Approach:** Ship the fingering chart as schema-validated content (AD-9). Derive range and naming from it in `core/`. Persist InstrumentProfiles through a repository, and let `Settings.activeProfileId` pick the active one (AD-4). The engine then takes `a4Hz` and `acceptHz` from that profile. Build the 3-step first-run Setup per EXPERIENCE.md Flow 1, and a "Sáo của bạn" profile section on the Settings screen.

## Boundaries & Constraints

**Always:**
- **Single owners (AD-4):** A4 lives only on `InstrumentProfile.a4Hz`, the active profile only on `Settings.activeProfileId`, and naming only on `Settings.naming`. Range always comes from `core/music.rangeOf(chart)` and is never stored.
- **Engine config:** the config bridge computes `a4Hz` and `acceptHz` from the active profile and its chart. `acceptHz` is the chart range widened by one octave on each side. When no profile exists, it keeps the current defaults.
- **Content:** fingering charts live in `src/content/fingering/`, are validated at load by `core/schemas`, and an invalid chart returns `AppError content.schema`. Entries follow the AD-9 chart shape. A content test fails on an invalid chart.
- **Naming:** `core/naming(midi, naming, chart)` returns `{ key, params }` tokens, which the UI renders with `t()`.
- **Setup:** EXPERIENCE.md Flow 1, at most 3 steps:
  1. Tông and holes.
  2. Mic, through `engine.start()` called from the "Bật micro" tap.
  3. Test note.
- **Re-running and skipping:** Setup can be skipped from step 2 on and re-run from Settings.
- **First load:** with no profile, the app opens `#/setup` instead of the Library.
- **Test-note success:** any in-range note held at least `heldMinMs` (300 ms) within `rightNoteCents` (50c) of a semitone, judged by a pure `core/scoring` held evaluator.
  - The UI shows the big note name with ✓, the copy "Đây là nốt {note}. {address} vừa thổi được nốt đầu tiên.", and the fingering diagram.
  - While the learner is getting there, a "near" state shows amber and an "only air" state (rms ≥ 1.5 × gate with clarity ≤ 0.7) shows "Mới có tiếng gió — thử che bớt lỗ thổi bằng môi dưới."
  - After 8 s of silence: the "Mình chưa nghe thấy gì…" hint.
- **A4 calibration** (optional, step 3):
  - Hold the lowest note, all holes covered, for 2 s.
  - Suggested A4 = `a4 · 2^((measuredMidi − chartLowestMidi)/12)`, rounded to 0.5 Hz.
  - Accept it only if it falls between 438 and 445 Hz. Otherwise say "hold the lowest note" and offer to retry.
  - The learner confirms before anything is written to the active profile.
- **Mic denied:** browser-specific text steps (Chrome, Safari, Firefox; no screenshots) and "Thử lại". The Library stays reachable.
- **Strings and feedback:** every string goes through `t()` with `{address}`. Feedback always pairs a glyph and a word with colour.

**Never:**
- No Tuner screen (story 4), no Tone.js playback, no noise-gate or latency settings UI (stories 10 and 15).
- No hard-coded fingerings in code. The placeholder must be swappable by editing content only.
- No storing display names, ranges or A4 anywhere except the profile.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| First visit | No profile | `#/library` → `#/setup` | N/A |
| Choose flute | Tông Rê, 6 holes, then Tiếp | Profile created and made active, A4 440; engine `acceptHz` = chart range ± octave | Repo write fails → i18n error, stay on step |
| Test note | Steady Rê ±20c for 300 ms | ✓ "Đây là nốt Rê…", fingering shown | N/A |
| Only air | rms high, clarity low | "Mới có tiếng gió…" | N/A |
| Silence 8 s | No voiced frames | "Mình chưa nghe thấy gì…" | N/A |
| Calibrate | Lowest note reads +20c at 440 | Suggests 445.0, writes it on confirm | Outside 438–445 → retry message, no write |
| Mic denied | `start()` returns `mic.denied` | Browser steps + Thử lại; "Bỏ qua" goes to Library | No throw |
| Skip | Skip at step 2 or 3 | Profile kept, goes to Library, no redirect next load | N/A |
| Profiles | Add, rename, switch, delete | The active profile drives the engine; the last profile can't be deleted; deleting the active one activates another | Validation via schema |
| Bad chart | Chart JSON fails the schema | `content.schema` AppError, setup shows the error | No crash |

**Decisions (2026-11-18):**
- **Tông and holes:** setup offers 7 tông with 6 holes: Đô, Rê, Mi, Fa, Sol, La, Si♭. "10 lỗ" is shown disabled with "sắp có". Each tông has its own placeholder chart file, marked "Bảng bấm tạm thời" in the UI. They are generated from the prototype's relative 6-hole pattern.
- **Lowest note** (all holes covered), as sounding MIDI: Đô5 = C5 (72), Rê5 = D5 (74), Mi5 = E5 (76), Fa5 = F5 (77), Sol4 = G4 (67), La4 = A4 (69), Si♭4 = B♭4 (70). Each chart covers every semitone from the lowest note up to two octaves above it (relative 0–24, 25 entries). Register is `base` for 0–11, `high` for 12–23, and `high2` for 24.
- **Size:** the full spec is kept at about 2,700 tokens, accepted by the human.

</frozen-after-approval>

## Code Map

- `src/core/schemas/instrument-profile.ts` -- the existing profile type (`tong`, `holes`, `a4Hz`). Reuse it; it has no range field, so add none.
- `src/core/schemas/settings.ts` -- `activeProfileId`, `naming`, `address`. `DEFAULT_SETTINGS.activeProfileId` is null.
- `src/adapters/storage/db.ts` -- the `InstrumentProfile` table already exists in v1, so no schema bump is needed. `settings-repo.ts` already has `put`; add `profile-repo.ts` next to it.
- `src/app/stores/settings-store.ts` -- currently read-only (`hydrate`). Add write actions that persist through the repository. `boot.ts` hydrates it.
- `src/app/audio-engine/config-bridge.ts` -- `deriveEngineConfig(settings)` today returns the default A4 and acceptHz. Extend it to read the active profile and chart, and keep the defaults when there is no profile.
- `src/core/pitch` -- `hzToMidi`, `centsOf` and `PitchFrame` to reuse. The `debug` field is optional.
- `src/features/setup/SetupScreen.tsx`, `src/features/settings/SettingsScreen.tsx` -- placeholders to replace. `#/setup` and `#/settings` routes already exist.
- `src/core/errors.ts` -- has the `mic.*` and `content.schema` codes. Add `storage.write` if repo writes need it, with catalog keys.
- Prototype `mockups/prototype.html` lines 1106–1160 has the placeholder chart (relative pattern, hole 1 nearest the blow hole, 0.5 = half), `fingerName`, and the horizontal SVG diagram to port into `ui/FingeringDiagram`.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/schemas/fingering-chart.ts`, `src/content/fingering/*.json` -- AD-9 schema plus placeholder charts per the decision; a content test validates every file -- AD-9
- [x] `src/core/music/` -- `rangeOf(chart)`, `fingeringFor(midi, chart)`, `naming(midi, naming, chart)` tokens -- AD-1, AD-4
- [x] `src/core/scoring/held.ts` -- pure held evaluator for "any note", returning `correct | offpitch` once held ≥ heldMinMs within 50c, plus near/air/silence signals -- AD-6
- [x] `src/app/practice/held-session.ts` -- `createHeldSession` (setup variant) subscribing to `engine.pitch` and feeding the evaluator -- AD-14
- [x] `src/adapters/storage/profile-repo.ts`, `src/app/stores/profile-store.ts`, `settings-store.ts` -- CRUD with validation; active-profile switch via Settings -- AD-8
- [x] `src/app/content/fingering.ts` -- load and validate the chart for (tông, holes) → `Result` -- AD-9, AD-12
- [x] `src/app/audio-engine/config-bridge.ts` -- `a4Hz`, `acceptHz` from active profile and chart -- AD-2, AD-4
- [x] `src/app/router` + `src/App.tsx` -- first-load redirect to `#/setup` when there is no profile -- CAP-1
- [x] `src/ui/FingeringDiagram.tsx`, `src/ui/NoteBadge` (glyph + word) -- DESIGN.md fingering-diagram (sizes 10/14/20) -- DESIGN.md
- [x] `src/features/setup/` -- the 3 steps, calibration, denied and skip states -- CAP-1
- [x] `src/features/settings/` -- "Sáo của bạn" profile list: add, rename, delete, activate, A4 stepper 438–445 (0.5 steps), re-run Setup -- CAP-13
- [x] i18n `setup.*`, `settings.flute.*`, `fingering.*`, `note.*` in vi and en -- AD-11
- [x] Tests: the matrix rows (core unit tests, store/repo with fake-indexeddb, Setup component tests with a fake engine)

**Acceptance Criteria:**
- Given a new browser, when the learner picks a flute, allows the mic and holds a note, then the ✓ appears within the 3 steps and a reload lands on the Library.
- Given two profiles at A4 440 and 443, when the active one is switched, then `engine.config.a4Hz` follows without a reload.
- Given `npm run check` and `npm run e2e`, both pass, and the initial JS stays ≤ 250 KB gzip.

## Implementation Notes

- **Chart shape:** adds an optional `placeholder?: boolean` to the AD-9 chart so "Bảng bấm tạm thời" is driven by content, not code. Validation also enforces hole count = `chart.holes` and strictly ascending `midi`. `nameKey` is a `fingering.name.*` template; `core/music.fingeringNameOf` fills `{n, closed, half}` from the holes. Charts are generated by `scripts/gen-fingering.mjs` into `src/content/fingering/<tong>-6.json`.
- **Register `high2`** renders via the catalog key `fingering.register.highest` (the i18n key lint forbids digits).
- **`{Address}`** slot added to `translate()`: sentence-initial capitalised form of address (used by `setup.test.success`).
- **New error code `storage.write`** for failed repository writes (settings and profiles); catalog keys added.
- **Re-running setup** activates an existing profile with the chosen (tông, holes) instead of creating a duplicate. Settings "Thêm sáo" creates without activating.
- **First-load redirect** applies only to `#/library` (incl. unknown paths that resolve there); other deep links (e.g. `#/dev/pitch`) are untouched. The Library waits for profiles to load before deciding.
- **Boot** repairs a dangling `activeProfileId` to the first valid profile.

## Spec Change Log

## Review Triage Log

Review pass 1 (2026-11-18). Layers: blind, edge-case, verification-gap.

| # | Finding | Verdict | Route | Evidence |
|---|---------|---------|-------|----------|
| 1 | DB open failure → redirect to Setup → `storage.write` lockout; a blocked open leaves the Library loading forever | medium | patch | `boot.ts` hydrates `[]` with `loaded=true` on failure, and `first-run` ignores the storage issue. |
| 2 | Active-id repair writes DEFAULT_SETTINGS over a stored row that failed validation | medium | patch | The repair runs after the defaults fallback. |
| 3 | Held: one dropout resets the hold; a pause can resolve instantly | medium | patch | There is no gap tracking in `evaluateHeld`. A 2 s calibration hold spans about 190 frames. |
| 4 | Calibration accepts any note; the wrong note is reported as "out of range"; scaling from engine A4 is untested | medium | patch | `target: 'any'` in `Calibration.tsx`. Verification-gap (pre-verified). |
| 5 | Out-of-range (`far`) signal shows nothing on the test-note step | medium | patch | TestNoteStep has no branch for far/wrong/octave. |
| 6 | A4 stepper double tap moves only 0.5 Hz; duplicated formatHz/ErrorText | low | patch | Steps are computed from the render-time prop. Direct fixes. |
| 7 | "Tiếp" activates the first matching profile instead of the active one | low | patch | First-match lookup. A direct correction. |
| 8 | iOS Chrome/Firefox get desktop mic-help steps | low | patch | `detectBrowser` maps CriOS/FxiOS to desktop. iOS permissions follow Safari. |
| 9 | `toWriteError` and failing Settings put / profile delete are untested | medium | patch | Verification-gap (pre-verified). |
| 10 | The offpitch test note shows the "✓ Đúng" badge | low | reject | The frozen intent mandates ✓ for test-note success, which covers correct and offpitch. |
| 11 | Reload after success re-renders Setup step 1, not the Library | false | reject | An app load starts at `/` → `#/library`. With a profile stored there is no redirect, which is tested. Reloading the `#/setup` URL re-runs Setup by design. |
| 12 | Chart JSON files are missing from the diff | false | reject | The diff generator excluded `src/content/fingering`. The 7 files exist and are committed with the change. |
| 13 | Overlapping `settings-store.update` calls can lose a change | low | reject | No current flow overlaps writes. Serialising adds complexity. |
| 14 | `remove` moves the active pointer before deleting; non-existent id returns ok; business rules surface as `storage.write` | low | reject | The UI disables deleting the last profile and only passes listed ids. |
| 15 | `create` saves, then activate fails, and it returns an error | low | reject | Rare double failure. The profile is listed on the next render. |
| 16 | Invalid profile rows are dropped silently with no diagnostic | low | reject | Rows are only written through the validated repo. |
| 17 | Engine error/idle on step 3 shows a blank listener; `resume()` failure is silent | low | reject | A track `ended` moves to `needsGesture` (story 2), which shows the resume tap. |
| 18 | MicStep `start()` rejection leaves the button busy | false | reject | `engine.start()` returns a Result and never rejects. |
| 19 | A chart load failure at step 2/3 gives no way back | low | reject | Charts are bundled content validated by a test. |
| 20 | Unknown tông is shown as Đô; the schema doesn't restrict tông or midi range | low | reject | Profiles are created only from `TONGS`. |
| 21 | Chart cache key is case-folded | low | reject | Callers pass `TONGS` constants only. |
| 22 | `rightNoteCents` never fires for `'any'` | false | reject | Nearest-semitone cents are always ≤ 50 by definition, which matches the spec's rule. |
| 23 | Default flute names are frozen in one language | low | reject | They are user-renamable labels. |
| 24 | Setup leaves the mic running | false | reject | Unmount unsubscribes, and the engine stops the mic 10 s later (AD-2). |
| 25 | No Back button; can't retry the test note; chart fallback not recorded; i18n regrouping churn | low | reject | Not required by the intent. Cosmetic or diagnostic only. |

## Design Notes

- **Chart shape:** store one JSON file per (tông, holes) with sounding `midi`, per AD-9. The placeholder files may be generated from one relative pattern by a script, but the app only ever reads the JSON.
- **Held evaluator:** keep `evaluateHeld` general (target `midi | 'any'`) so story 8's Wait mode reuses it unchanged.

## Verification

**Commands:**
- `npm run check` -- expected: all stages pass
- `npm run e2e` -- expected: passes (existing harness unaffected)

**Manual checks (if no CLI):**
- In a fresh profile: complete Setup with a real flute, try "Bỏ qua", deny the mic once, calibrate A4, and switch profiles in Settings.
