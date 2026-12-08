---
title: 'App shell, desktop grid and shared UI primitives'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: '92e84ff108b021a31975013d5d237d1efe0ad8cd'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The app still uses the left nav rail and ad-hoc controls, so stories 26–34 have no direction C shell or shared primitives to build on.

**Approach:** Replace the rail with the direction C top bar (lockup, pill tabs, flute chip, "Nhập bài"), add the sub-header pattern, the centred 1344px 12-column page grid, landmarks and a skip link. Build the shared primitives in `src/ui/`: buttons, card, segmented control, switch, ⋯ menu, dialog with scrim, toast, notice in three tones, step progress, and skeleton with a 150ms show delay and 300ms minimum.

## Boundaries & Constraints

**Always:** Primitives live in `src/ui/`, take all text as props (ui cannot import `t()`), and use tokens only (no raw hex). Every new string goes through `t()` in both `vi.json` and `en.json`. Focus rings on `:focus-visible` only; hover styles only under `@media (hover: hover)`; targets ≥ 24px. Motion: 120ms hover/press, 180ms tabs/segments/switch, 220ms dialog (opacity + 8px rise); rise and shimmer off under `prefers-reduced-motion`. Dialog traps focus, `Esc` closes, focus returns to the trigger. Toast: one at a time, `aria-live="polite"`, auto-dismisses after 5s, paused on hover or focus, at most one action. Where DESIGN.md and a mock disagree, DESIGN.md wins. `npm run check` passes.

**Never:** No screen redesigns (Library, Song layout/dock/panel, Results, Tuner, Lesson, Settings, Setup screens belong to stories 26–33); screens adopt the primitives in their own stories. Phone/tablet below 1024px is not redesigned: the existing bottom bar stays. No route changes beyond an optional `?section=` query on `#/settings`. No offline chip (story 34). No Playwright screenshot updates (story 35). Do not change Transport, practice, scoring or audio code.

</frozen-after-approval>

## Code Map

- `src/App.tsx:34-92` -- composition root: `NAV`, `NAV_SECTION`, `<AppShell nav banners>`, Suspense fallback `t('app.loading')` (bare text — replace with a skeleton), DropZone + lazy ImportDialog. Gets the flute chip label and `openImport` here and passes them as props.
- `src/ui/AppShell.tsx` -- renders NavRail + main + BottomBar; becomes TopBar(header) + banners + main + BottomBar. Takes a `layout: 'page' | 'workspace' | 'focus' | 'setup'` prop.
- `src/ui/NavRail.tsx` -- delete; move `NavItem`/`NavProps` types to the new top bar file. `BottomBar.tsx` stays for <1024px.
- `src/ui/TopBar.tsx` -- current back/✕ link used by `SongScreen.tsx:74` and `LessonScreen.tsx:98`. Rename the component to `BackLink` (keep behaviour) so the new `AppTopBar` owns the name space cleanly.
- `src/app/router/routes.ts:23,51` -- `FULL_HEIGHT={song,lesson}` → `hideNav`. Replace `hideNav` with a `layout` field: song → `workspace`, lesson → `focus`, setup → `setup`, everything else → `page`.
- `src/app/stores/profile-store.ts:123` -- `useActiveProfile()` gives `{tong, holes}`; reuse key `settings.flute.summary`-style formatting for the chip ("Sáo Rê · 6 lỗ" → new key `shell.fluteChip`).
- `src/app/library/library-store.ts:160` -- `openImport()` for "Nhập bài".
- `src/features/settings/SettingsScreen.tsx`, `FluteProfiles.tsx:172` -- add `id="flute-profiles"` on the section; when the route query has `section=flute`, scroll it into view and focus its heading. `routes.ts:31` `matchPattern` already drops the query, so read it from the location in SettingsScreen.
- `src/app/pwa/UpdateBanner.tsx`, `src/app/storage/StorageNotice.tsx`, `src/app/error-boundary/ErrorNotice.tsx` -- switch markup to the new `Notice` primitive (tones ok/warn/err); behaviour unchanged.
- `src/ui/Dialog.tsx` -- already has focus trap, Esc, return focus, scrim, sheet variant. Restyle to the `dialog` component spec (title `headline-md`, ✕ icon-button, footer on `surface-sunken`, ≤720px, scrim token); add `initialFocusRef` for destructive dialogs (default focus "Huỷ").
- `src/ui/icons.tsx` -- add Flute, Upload, Chevron icons (16px, stroke 1.75).
- `src/ui/base.css` -- replace shell ranges 153-285 (`.app-shell`, `.nav-rail`, `.nav-item`, `.bottom-bar`) and buttons 111-151; dialog 816-873; banner 299-333; `.notice` ~470. Keep `.choice` styles (screens migrate later).
- `eslint.config.js:37-47,179-188` -- ui import rules and `react/jsx-no-literals`; no change needed.
- Tests: `src/ui/app-shell.test.tsx` (expects `.nav-rail`), `src/App.test.tsx:36-60` (expects 2 navigations), `src/ui/dialog.test.tsx`. `e2e/success-signal.spec.ts:54` selects nav by name "Điều hướng chính" + visible — keep `nav.label` on the top bar nav so it keeps passing.
- Specs from DESIGN.md frontmatter `components` (lines ~288-682): `app-top-bar`, `brand-lockup`, `nav-tab`, `flute-chip`, `sub-header`, `button-*`, `icon-button`, `song-card`, `segmented-control`, `switch`, `menu`, `dialog`, `toast`, `skeleton`, `lesson-stepper`, `callout`. Notice tones and step progress exist only in `mockups/key-states-errors.html` / `key-welcome-setup.html`.

## Tasks & Acceptance

**Execution:**
- [x] `src/app/router/routes.ts`, `use-route.ts` -- replace `hideNav` with `layout` -- the shell needs four layouts, not a boolean.
- [x] `src/ui/AppTopBar.tsx` (+ delete `NavRail.tsx`) -- `<header role=banner>` 56px: lockup link to Library (28px jade tile reusing the favicon SVG + "Gió Trúc" wordmark), `<nav aria-label>` of 4 pill tabs (`aria-current="page"`), right group with flute chip (link to `#/settings?section=flute`) and ink "Nhập bài" button. Prop `variant: 'full' | 'lockup'` -- the setup layout shows the lockup only.
- [x] `src/ui/AppShell.tsx` -- skip link first ("Bỏ qua tới nội dung chính" on pages, "Bỏ qua tới bản nhạc" on workspace; both target `main#main`, `tabIndex=-1`), then top bar (none on `focus`), banners, `<main id="main">`. `page` wraps content in `.page` (max 1344px, ≥48px side margins, 32px top, 12-col grid utility `.grid-12` with 18px gutters); `workspace` is full-height with no page scroll; below 1024px the top bar keeps only lockup + "Nhập bài" and BottomBar shows -- the shell for every later story.
- [x] `src/ui/SubHeader.tsx` -- 76px row: 32px bordered back icon-button, optional overline breadcrumb, `headline-md` title, optional `tags` and right-aligned `actions` slot. `SongScreen.tsx` uses it in place of `TopBar` with back + title only (tags/shortcut hint are story 29).
- [x] `src/ui/TopBar.tsx` → `BackLink.tsx` -- rename; LessonScreen keeps its ✕ bar.
- [x] `src/ui/Button.tsx` -- `Button` and `ButtonLink` with variants `primary | primary-lg | accent | secondary | ghost | destructive | link` and `IconButton` (32px, required `label`, optional `bordered`); `disabledReason` renders visible text wired by `aria-describedby`; link variant never underlined.
- [x] `src/ui/Card.tsx` -- bordered card with optional stretched link (`href` + `linkLabel`) so the whole card is one target while inner buttons/menus stay above it.
- [x] `src/ui/SegmentedControl.tsx` -- `role=radiogroup` of 2–4 `role=radio` segments, arrow keys move and select, roving tabindex.
- [x] `src/ui/Switch.tsx` -- `<button role=switch aria-checked>` 36×21 with label prop.
- [x] `src/ui/Menu.tsx` -- ⋯ menu-button: `aria-haspopup="menu"`, Enter/Space/ArrowDown open and focus the first item, arrows/Home/End move, Esc or outside click closes and returns focus, item `tone="destructive"`; click events do not propagate to a card link.
- [x] `src/ui/Dialog.tsx` -- restyle per `dialog`, add `title`, `footer`, `initialFocusRef`.
- [x] `src/ui/Toast.tsx` + `src/app/toast/toast-store.ts` + `<ToastHost>` in `App.tsx` -- queue shows one toast at a time, 5s auto-dismiss paused on hover/focus, optional single action, `hold(true|false)` API so practice can defer it later; bottom-centre placement.
- [x] `src/ui/Notice.tsx` -- `tone: 'ok' | 'warn' | 'err'`, optional title/action, `variant: 'inline' | 'bar'` (the full-width bar under the top bar); migrate UpdateBanner, StorageNotice, ErrorNotice markup.
- [x] `src/ui/StepProgress.tsx` -- numbered 22px steps with connectors, done/current/upcoming, current step `aria-current="step"`, upcoming in `on-surface-variant`.
- [x] `src/ui/Skeleton.tsx` + `src/ui/use-delayed-visibility.ts` -- block skeleton with shimmer (off under reduced motion), `aria-hidden`, and a hook that shows after 150ms and keeps showing for ≥300ms; replace the App Suspense / `holdForSetup` fallback with a page skeleton.
- [x] `src/ui/icons.tsx`, `src/ui/index.ts` -- new icons and exports.
- [x] `src/ui/base.css` -- styles for all the above from DESIGN.md tokens; remove rail styles.
- [x] `src/content/i18n/vi.json`, `en.json` -- `shell.*` keys (skip links, fluteChip, import, menu labels, toast dismiss).
- [x] Tests: update `app-shell.test.tsx`, `App.test.tsx`, `dialog.test.tsx`; add `src/ui/primitives.test.tsx` (segmented arrows, switch toggle, menu keyboard + no propagation, disabled reason describedby, toast queue/5s/pause, skeleton 150/300 timing with fake timers, step progress aria).

**Acceptance Criteria:**
- Given a page route at ≥1024px, when it renders, then a `banner` holds the lockup, a `nav` with 4 tabs (the current one `aria-current="page"`), the flute chip with the active profile's tông and hole count, and "Nhập bài"; content sits in a centred container ≤1344px wide.
- Given any route, when the user presses Tab first, then the skip link appears and activating it moves focus to `main`.
- Given `#/song/:id`, then the top bar shows with "Bài nhạc" active, the sub-header shows back + title, and the page does not scroll; given `#/lesson/:slug`, then no top bar shows; given `#/setup`, then only the lockup shows.
- Given the flute chip, when activated, then Settings opens scrolled to "Sáo của bạn" with its heading focused; given "Nhập bài", when activated, then the Import dialog opens over the current route.
- Given a width below 1024px, then the bottom bar navigation works as before.
- Given a lazy screen that loads in under 150ms, then no skeleton flashes; given one slower, then the skeleton stays at least 300ms and no "Đang tải…" text appears.
- Given `npm run check`, then typecheck, lint (layers, jsx-no-literals), Vitest, build and bundle check pass.

## Implementation Notes

- Implemented by a subagent from this spec; `npm run check` green (89 files, 1240 tests, initial JS 149.7 KB gzip). `e2e/success-signal.spec.ts` passes on desktop and Android.
- `App.tsx` loads screens through a small loader cache instead of `React.lazy` + Suspense, so the shell can hold `PageSkeleton` for its 300ms minimum; a failed chunk is rethrown so the ErrorBoundary still catches it.
- app/ cannot import ui/, so `UpdateBanner`, `StorageNotice` and `ErrorNotice` reproduce the `Notice` markup by class name.
- `.button`, `.icon-button` and `.dialog` were restyled in place, so existing screens already pick up the direction C buttons; `.card`, `.choice` and the legacy `.notice` in ImportDialog are untouched. Coarse pointers keep 44px targets.
- Setup shows no bottom bar at any width (lockup only). Song's old column scrolls inside `.song-workspace` under the sub-header until story 29.
- Shadows use `color-mix` on tokens (no raw hex).
- Desktop e2e: the 390px large-text test expects a 16px body and gets 14px (story 24 token, unchanged here; story 35 updates e2e).

## Spec Change Log

## Review Triage Log

| # | Layer | Finding | Verdict | Evidence | Route |
|---|-------|---------|---------|----------|-------|
| 1 | verif, blind | Failed screen chunk reaching ErrorBoundary untested | medium | No test makes a loader reject; deleting the rethrow would leave an endless skeleton with CI green | patch (test) |
| 2 | verif, blind | App skeleton wiring untested (only the hook) | medium | App tests assert only `aria-busy` and absent text | patch (test) |
| 3 | verif, blind | ToastHost store→UI wiring untested | medium | Toast tests use a local host; `key`, dismiss id and action mapping are unexercised | patch (test) |
| 4 | blind | Failed chunk errors cached forever in `loaded` | false | The ErrorBoundary's only recovery is `window.location.reload()` (ErrorBoundary.tsx:17), which clears the module map | reject |
| 5 | blind, edge | Second flute-chip activation does nothing | medium | Effect keyed on the query value; same hash → no change → no scroll/focus | patch |
| 6 | blind | Coarse-pointer 44px rule misses new controls | low | `@media (pointer: coarse)` covers only `.button`/`.icon-button`; touch laptops ≥1024px meet the 34px tabs; direct CSS addition | patch |
| 7 | blind | Action toasts vanish before keyboard users reach them (WCAG 2.2.1) | false | The 5s auto-dismiss is the documented EXPERIENCE.md rule the frozen intent restates; UpdateBanner, the only action-bearing message today, stays a persistent notice | reject |
| 8 | blind | Toast doc comment names `shell.toast.dismiss` | low | Key is `shell.toastDismiss`; direct correction | patch |
| 9 | blind | Menu with every item disabled: modulo 0, nothing focused | low | No caller passes all-disabled items; fix adds a guard branch | reject |
| 10 | blind | Menu list can be clipped (no collision handling) | low | No Menu caller yet; positioning belongs to the first caller's story (27) | reject |
| 11 | blind | StepProgress done state not exposed to AT; key collision on duplicate names | medium | Done vs upcoming differ by colour/icon only; `key={name}` | patch (adds `doneLabel` prop on an unused new component) |
| 12 | blind, edge | Card `href` without `linkLabel` gives unnamed stretched link | low | Optional type; type-only union fix | patch |
| 13 | blind, verif | Song has no back button / heading while library loads | medium | SubHeader rendered only when `loaded`; the old back bar always rendered | patch |
| 14 | blind | Song still shows "Đang tải…" data-loading text | false | AC covers lazy screen chunks; `song.loading` is the library-data state, pre-existing and owned by story 29's listening/loading states | reject |
| 15 | blind | PageSkeleton is Library-shaped on Song/Lesson | low | Chunks are precached, so the 150ms threshold is rarely crossed; per-layout skeletons add components | reject |
| 16 | blind | Workspace skip link targets `main`, not the sheet | low | Label/target per spec; story 29 makes the sheet the main region | reject |
| 17 | blind, edge | Toast raised by bottom-bar height on layouts without one | low | `.toast-viewport` offset not scoped to `data-bottom-bar='shown'`; direct CSS selector fix | patch |
| 18 | blind | `shell.more` unused, `settingsSection` takes any string, `clear` untested | low | Reserved for Menu callers / cosmetic | reject |
| 19 | blind | `toast.hold` has no caller | false | The spec says no caller is migrated; the API exists for practice to use later | reject |
| 20 | edge | Toast unmount drops focus to body | medium | Dismissing via keyboard removes the focused element | patch |
| 21 | edge | `action.onAction` throwing blocks the queue | low | Callers are app code; adds a try/finally guard for an undemonstrated state | reject |
| 22 | edge | Hovered linked card's transform puts the next card over an open menu | low | No Card+Menu caller yet; story 27 composes them | reject |
| 23 | edge | `app.loading` i18n key orphaned | low | No remaining reference; direct deletion | patch |
| 24 | edge | Outside click doesn't return focus to the ⋯ button | false | The click moves focus to what was clicked, as the APG menu-button pattern expects; only Esc returns focus | reject |
| 25 | edge | Song workspace on phones has no tab navigation | false | Pre-existing: Song hid the nav before this change (`FULL_HEIGHT`) | reject |
| 26 | verif (other) | Song SubHeader missing while loading | medium | Same as #13 | patch (with #13) |

## Design Notes

Choices made without asking (the human may override at the checkpoint):
- **Song keeps the full top bar** ("Bài nhạc" active) as Direction C draws it, plus the sub-header; "full-focus" means full-height, no page scroll and no page container. Lesson is the only route without the top bar.
- **Flute chip deep link** uses `#/settings?section=flute`, read by SettingsScreen; no new route.
- **Below 1024px** the top bar drops tabs and the flute chip (the bottom bar has the tabs) but keeps the lockup and "Nhập bài", so phones keep an import entry.
- **Toast store** lives in `src/app/toast/` because ui cannot hold app state; no current caller is migrated to toasts (UpdateBanner stays a notice until story 34 decides).
- Notice and step progress have no DESIGN.md component; they follow the mocks with token colours, and upcoming steps use `on-surface-variant` (faint fails AA).

## Verification

**Commands:**
- `npm run check` -- expected: all green.
- `npx playwright test e2e/success-signal.spec.ts` -- expected: still passes (nav selected by name).

**Manual checks:**
- `npm run dev` at 1440×900: Library, Tuner, Nhạc lý, Settings, Song, Lesson, Setup match the shell rules above; Tab order starts with the skip link; at 900px width the bottom bar appears.
