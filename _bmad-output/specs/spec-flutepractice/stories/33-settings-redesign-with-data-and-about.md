---
title: 'Settings redesign with data and about'
type: 'feature'
created: '2026-12-15'
status: 'done'
baseline_commit: 'edfffe4a12432184aa5c43150aa5a7355ca173b9'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/key-settings.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Settings is still the pre-redesign stack: six plain cards, `choice` button groups, a native `<select>` for the new flute's tông, and an inline calibration block. It has no section index and nothing about storage, the app version or privacy (CAP-13, EXPERIENCE "Public-release Additions").

**Approach:** Rebuild `#/settings` per mockups/key-settings.html: a centred column (header "Cài đặt" + "Mọi thay đổi được lưu ngay trên máy của bạn.") with a sticky section index on the left, and one card of labelled rows per section on the right. Every row has a label, one help line and exactly one control. Every existing setting keeps its behaviour and store. Add one new group, **Dữ liệu & giới thiệu**: storage used, the persistent-storage state with a request button, "Báo lỗi", the app version and the privacy note. No analytics.

**Decisions (human delegated "do your best", 2026-12-15):**
- **Sections (mock order):** Sáo của bạn (profiles, A4, Thêm sáo, Chạy lại thiết lập) · Tên nốt & thế bấm · Giao diện · Xưng hô & ngôn ngữ · Micro & độ trễ · Dữ liệu & giới thiệu.
- **"Báo lỗi":** a "Sao chép thông tin lỗi" button reusing `copyDiagnostics()`; nothing leaves the device, no URL.
- **Calibration:** a modal "Gõ theo nhịp" dialog on `src/ui` `Dialog` (beat dots, "Đã gõ n trên 8", 200×120 pad); same logic and test ids; Results' "Hiệu chỉnh" opens it.
- **Controls (docs win):** theme as a segmented track (Theo máy · Ngày · Đêm); the new flute's tông as 7 compact choice tiles, keeping the accessible group name "Tông của sáo mới".
- **Privacy:** an inline note, no link.
- **Spec length:** kept as one spec (~2,700 tokens).

## Boundaries & Constraints

**Always:**
- DESIGN.md tokens only; no raw hex. Strings go through `t()` in vi.json and en.json, use `{address}`, and unused keys are deleted.
- Writes stay on `useSettingsWriter` / `useProfileStore`; errors stay on `ErrorNotice` (`role=alert`, `data-code`).
- Existing controls keep their semantics: `aria-pressed` buttons for choices and toggles, the address `radiogroup` (vi only), and every test id in the Code Map. Restyle them as segmented tracks and switches; do not swap in components with different roles.
- `?section=` deep links keep working; the flute chip still lands on "Sáo của bạn" with focus on its heading.
- The index highlights the section in view (`aria-current="true"`) and clicking an item scrolls to and focuses that section's heading. It never changes the route.
- Large text keeps the column readable and causes no horizontal overflow (existing e2e at 390px). `npm run check` passes.

**Never:**
- No change to `core/*`, the stores, Dexie schemas, routes or calibration logic (`latencyCalibration`).
- No new behaviour beyond the Dữ liệu group: no reset-data, no export/import, no "Quyền riêng tư" page or external privacy link, no automatic sending of anything.
- No feature-to-feature imports. No redesign below 1024px; keep it usable.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Storage used | `navigator.storage.estimate()` resolves | "Đang dùng 2,4 MB" (vi decimal comma, 1 decimal) + a 220×6 bar filled usage/quota | API missing or rejects → "Trình duyệt không cho biết dung lượng", no bar |
| Persistent on | `persisted()` → true | Jade tag ✓ "Đã bật" | N/A |
| Persistent off | `persisted()` → false | Tag "Chưa bật" + button "Bật lưu trữ lâu dài" → `persist()`; true → tag flips to "Đã bật" | `persist()` false → inline line "Trình duyệt chưa cho phép. Dữ liệu vẫn nằm trên máy này."; API missing → "Trình duyệt này không hỗ trợ", no button |
| Version / privacy | always | "Gió Trúc" · "Phiên bản {__APP_VERSION__}" + "Âm thanh micro chỉ được xử lý ngay trên máy, không ghi âm, không tải lên." | N/A |
| Deep link | `#/settings?section=flute` | Scroll to Sáo của bạn, focus its heading, query dropped (as now) | Unknown key → no-op |
| Add flute | pick a tông, click "Thêm sáo" | Creates the profile as now (no native select) | Store error → `ErrorNotice` as now |
| Calibration | "Hiệu chỉnh" | Existing phases (count-in, taps, result, retry, cancel) with the same test ids and Space key | Uneven taps → existing retry copy |

</frozen-after-approval>

## Code Map

- `src/features/settings/SettingsScreen.tsx` -- layout root; `useSectionTarget` + `SECTIONS` (only `flute` today). Add the index, the section map for all six, scroll-spy (IntersectionObserver, guard when missing in jsdom).
- `src/features/settings/SettingsCard.tsx` -- `SettingsCard`, `ChoiceGroup` (aria-pressed), `Toggle` (aria-pressed). Becomes the section card + a `SettingsRow` (label, help, control); restyle ChoiceGroup as a segmented track and Toggle as a switch, same semantics.
- `FluteProfiles.tsx` -- profile list (`flute-profile`, `data-profile-id`, `flute-active`, `flute-a4`, rename input "Tên sáo", inline delete confirm "Xoá" ×2, "Dùng sáo này"), native `select#new-flute-tong` (replace; keep the accessible name "Tông của sáo mới"), `flute-add`, link "Chạy lại thiết lập" → `hrefs.setup()`. Section id `flute-profiles`, heading `flute-profiles-title` tabIndex -1.
- `NamingCard.tsx`, `AppearanceCard.tsx`, `LanguageCard.tsx` (address radiogroup L290-334 equivalent), `MicCard.tsx` (`settings-gate`, "Nhạy hơn"/"Chặt hơn", add the 5-step scale from `GATE_LEVELS`), `LatencyCard.tsx` (`settings-latency-*` ids, `consumeOpen()` + scrollIntoView for Results) -- restyle into rows; logic unchanged.
- New `src/features/settings/DataCard.tsx` -- the Dữ liệu & giới thiệu rows; test ids `settings-data`, `settings-storage-used`, `settings-persist[data-state=on|off|denied|unsupported]`, `settings-persist-request`, `settings-report`, `settings-version`.
- New `src/app/storage/estimate.ts` -- `readStorageUsage()` and `readPersistState()` / `requestPersist()` over `navigator.storage`, all resolving (never throwing). Reuse alongside `persist.ts` (`requestPersistentStorage` stays for boot).
- `src/app/error-boundary/diagnostics.ts` -- `copyDiagnostics()`, `app.diagnostics.copy/copied/copyFailed` keys; `__APP_VERSION__` (vite.config.ts, src/vite-env.d.ts).
- `src/ui` -- `Dialog`, `Button`, `IconButton`, `Skeleton`, `useDelayedVisibility`, icons (`FluteIcon`, `SettingsIcon`, `ShieldIcon`, `InfoIcon`). `.choice-tile` CSS (base.css ~3281) may be reused by class, not by importing the library feature.
- `src/ui/base.css` -- replace the "Settings: flute profiles" block (~1217-1249) and the settings use of `.choice-group`/`.choice` (~1085-1120) with a `settings-*` block; `.stepper`, `.segmented`, `.switch` styles as reference.
- `src/content/i18n/vi.json`, `en.json` -- `settings.*` (add `settings.section.*`, `settings.data.*`, help lines).
- `src/features/settings/settings.test.tsx`, `e2e/settings.spec.ts` -- the tông select tests (`fireEvent.change` value 'G') change to clicking a tile; everything else stays.

## Tasks & Acceptance

**Execution:**
- [x] `src/app/storage/estimate.ts` (+ test) -- usage/persist helpers that resolve to a state union -- new data, safe in any browser.
- [x] `src/features/settings/SettingsCard.tsx` -- section card with icon tile + h2, `SettingsRow`, restyled ChoiceGroup/Toggle -- shared row shape.
- [x] `src/features/settings/{FluteProfiles,NamingCard,AppearanceCard,LanguageCard,MicCard,LatencyCard}.tsx` -- regroup into the decided sections, one control per row, help lines; tông picker without native select; calibration dialog -- the redesign.
- [x] `src/features/settings/DataCard.tsx` -- the new group per the matrix -- approved addition.
- [x] `src/features/settings/SettingsScreen.tsx` -- header, sticky index with scroll-spy, section map for every section, section skeleton while profiles/settings load -- navigation.
- [x] `src/ui/base.css` -- the `settings-*` block per DESIGN (index items 36px/radius 9, card radius 14 hairline, rows 16/20 padding with dividers, label 14/600, help 12.5 muted max 440px) -- look.
- [x] `src/content/i18n/{vi,en}.json` -- new and changed keys; delete unused -- copy.
- [x] `settings.test.tsx`, `e2e/settings.spec.ts` -- update the tông picker steps; add tests for each matrix row, index click focus, scroll-spy current item, deep link -- coverage.

**Acceptance Criteria:**
- Given Settings at 1440×900, when it renders, then the index lists every section in order and the cards sit in the centred column per the mock.
- Given the index, when "Dữ liệu & giới thiệu" is clicked, then that section scrolls into view, its heading takes focus and its item is `aria-current`.
- Given Settings is open, when any existing setting is changed, then the same store value is written as before (all existing settings tests pass with only the tông-picker steps changed).
- Given a browser without `navigator.storage`, when Settings opens, then the Dữ liệu rows show their fallbacks and nothing throws.

## Implementation Notes

- Settings is gated on the settings and profile stores' `loaded` (boot always hydrates, even when storage is blocked); `App.test.tsx` flute-chip test now sets `loaded: true`.
- Kept `aria-pressed` semantics: `ChoiceGroup` is a segmented track, `Toggle` a switch; the address control stays a `radiogroup` with its own `settings-seg--wide` class.
- The calibration dialog keeps the visible count "n/8" (an existing test pins it); "Đã gõ n trên 8" is the screen-reader announcement. Closing the dialog cancels a run.
- `.choice`, `.stepper` and `.rhythm-pad` CSS stay because Import, Sheet, Tuner and theory use them.
- Not built on purpose: the mock's live "Ví dụ: …" chips and the ⋯ menu (inline delete kept).
- Review patches: scroll-spy also measures on scroll (rAF); "Báo lỗi" status always rendered and reset per copy; tile group and A4 stepper wiring; dead props removed; tests for add-flute failure, at-end spy, Esc mid-run, copy failure; `settings.spec.ts:99` repaired (the 390px overflow checks now run and pass).
- Verification: `npm run check` green (94 files, 1406 tests); Playwright 18/18.

## Spec Change Log

## Review Triage Log

| # | Source | Finding | Verdict | Evidence / route |
|---|--------|---------|---------|------------------|
| 1 | blind, edge | Scroll-spy measures only on IntersectionObserver threshold crossings; a tall section's top can pass 120px with no callback | medium | `SettingsScreen.tsx` `measure` runs only from the IO callback and `release`; the scroll listener only re-arms the settle timer. Patch: measure on scroll via rAF. |
| 2 | blind, edge | A pick on a page that cannot scroll / already in place reverts after 150 ms | low | Needs a non-scrolling Settings page or a pick at its own position; at 1440×900 the page is long and an in-place pick measures to itself. Rejected (unlikely; fix adds state). |
| 3 | blind, edge | "Báo lỗi" status: empty live region is `display:none`, and a repeat copy does not change the text | low | `.settings-row__status:empty { display:none }` and `setCopied(await …)` without reset. Patch: keep the region rendered, reset before each copy. |
| 4 | blind | "Báo lỗi" help says to paste into a message but names no recipient | medium | `settings.data.reportHelp` has no destination; the frozen decision rules out a URL and the repo has no contact. intent_gap: surfaced to the human at step 5; code not reverted because the fix is one copy line. |
| 5 | blind, edge | "Đang dùng 0,0 MB" below 50 kB | low | `estimate()` includes the PWA precache (~3.6 MB, bundle check), so a real install never reports < 50 kB. Rejected. |
| 6 | edge | e2e usage regex breaks at ≥ 1000 MB | false | The e2e profile is fresh; usage is a few MB. |
| 7 | blind | Usage read once; bar has no text alternative | low | The text "Đang dùng n MB" carries the value; the bar is decorative. Rejected. |
| 8 | blind | `denied` lost on revisit; throw maps to different states in the two helpers | low | Revisit shows "Chưa bật" + the request button again, which is correct; throws are browser-internal. Rejected. |
| 9 | blind | Tông tiles lack `aria-describedby`; profile A4 stepper lacks `valueLabelledBy` | low | Confirmed in `FluteProfiles.tsx`; MicCard passes both. Patch (direct wiring). |
| 10 | blind | Row labels repeat the button text ("Thêm sáo", "Chạy lại thiết lập") | low | Matches the mock's copy. Rejected. |
| 11 | blind | Dead API: `ChoiceGroup.wide` unused while LanguageCard hand-writes the class; `SettingsRow.className` unused | low | Confirmed. Patch: use `wide` in LanguageCard, delete `className`. |
| 12 | blind | Section ids repeated between `SECTIONS` and the JSX | low | Duplicate source of truth, but tests cover the index click and deep link; refactor not a direct correction. Rejected. |
| 13 | blind | CSS magic numbers (index 86px offset, raw px radii), switch `scale(1.25)` | low | No raw hex; cosmetic misalignment only if the lead wraps. Rejected. |
| 14 | blind | Spec/sprint status mismatch; empty notes | false | Sprint status moves to review at step 5 by design; notes are filled at this step. |
| 15 | blind | MicCard import order; error placement differs per row | low | Lint passes; per-row notices sit next to the failed control. Rejected. |
| 16 | blind (matrix audit) | No test for the "Add flute" store-error matrix row | medium | No test drives `flute-add` with a failing store. Patch: add one. |
| 17 | edge | Persist request sets state after unmount | low | React 18 ignores it silently. Rejected. |
| 18 | edge | `Element.prototype.scrollIntoView` assigned and never restored in tests | low | `settings.test.tsx:417,455,497`; `unstubAllGlobals` does not undo it. Patch: restore. |
| 19 | edge (claim) | Some rows hold several buttons or none, against "exactly one control" | low | Profile rows and the version row follow the mock. Rejected. |
| 20 | verification-gap | 390px large-text overflow assertion never runs (stale 16px body expectation) | medium | `e2e/settings.spec.ts:105` expects 16px; Direction C body is 14px. Patch: assert the 1.25 ratio so the overflow check runs. |
| 21 | verification-gap | At-end "keep the picked section" scroll-spy branch untested | medium | Pre-verified. Patch: add a jsdom test. |
| 22 | verification-gap | Closing the calibration dialog mid-run untested | medium | Pre-verified; the dialog adds Esc/close during a run. Patch: add a test. |
| 23 | verification-gap | "Báo lỗi" copy-failure message untested | medium | Pre-verified. Patch: add a test. |

## Verification

**Commands:**
- `npm run check` -- expected: lint, typecheck, unit tests, build and bundle check pass.
- `npx playwright test e2e/settings.spec.ts` -- expected: pass (the known `settings.spec.ts:99` failure stays the only one if it still fails on the baseline).
