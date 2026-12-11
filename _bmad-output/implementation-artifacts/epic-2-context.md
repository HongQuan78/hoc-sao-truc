# Epic 2 Context: UX Redesign (Direction C "Sản phẩm hiện đại")

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Make the existing app ready for a public release under the name **Gió Trúc** by redesigning every screen, laptop-first (designed at 1440 × 900, specified down to 1024px), to the Direction C look: white surfaces, near-black ink type, 1px borders, a top bar with pill tabs, a floating dark transport dock, a tabbed right panel, one bamboo-jade accent, and a sheet engraved to MuseScore standard with drawn fingering diagrams. The epic changes UI and UX only. The four approved additions (Welcome with skip, offline indicator, Settings "Dữ liệu & giới thiệu", multi-part MusicXML picker) are the only new behaviour. Scoring, lesson content, data model and routes stay as they are. The goal is that a first-time visitor sees a real product rather than a hobby page.

## Stories

- Story 24: Gió Trúc rebrand and direction C design tokens
- Story 25: App shell, desktop grid and shared UI primitives
- Story 26: Welcome and first-run setup redesign
- Story 27: Library and import redesign with multi-part MusicXML picker
- Story 28: Sheet engraving to MuseScore grade
- Story 29: Song practice screen layout, dock and listening states
- Story 30: Results sheet and "Vì sao?" redesign
- Story 31: Tuner redesign
- Story 32: Nhạc lý home and lesson redesign
- Story 33: Settings redesign with data and about
- Story 34: Global states, errors and offline indicator
- Story 35: Dark theme for direction C and redesign sign-off

## Requirements & Constraints

- **Name and brand.** "Gió Trúc" appears everywhere a user can see it: document title, PWA manifest, top bar, Welcome and i18n strings. "FlutePractice" stays only as the repo name, and the Dexie database keeps the name `flutepractice`. The logo is a 28px jade tile (radius 25%) with a white bamboo flute tilted −38°. It is used alone for the favicon, PWA icon and splash. Do not recolour the flute, outline the tile or drop the wordmark's diacritics.
- **Accessibility floor.** WCAG 2.2 AA in both themes. Feedback always shows shape, word and colour together. `on-surface-faint` is decorative or disabled only. White text never sits on `#0F9D6B`; text on jade uses `primary-strong`. Targets are at least 24px and the dock's play button is 44px. Focus rings appear on `:focus-visible` only, and hover styles only under `@media (hover: hover)`. Disabled controls show their reason (`aria-describedby`). Live regions are throttled to at most one announcement per second.
- **Landmarks and focus.** Top bar = `banner` + `nav` (tabs use `aria-current="page"`). Sheet = `main`. Right panel = `complementary` with a `tablist`. Dock = one `toolbar` with arrow-key navigation. A "Bỏ qua tới bản nhạc" skip link comes first. Focus order: top bar → sub-header → sheet → dock → panel.
- **Loading.** Skeletons reproduce the final geometry. A skeleton appears only after 150 ms and then stays for at least 300 ms. There is never bare "Đang tải…" text. Shimmer stops under `prefers-reduced-motion`.
- **Motion.** 120 ms for hover and press, 180 ms for tabs, segments and switches, 220 ms for dialogs, Results and the dock prompt (opacity plus an 8px rise), and a 150 ms route cross-fade. No spring or bounce on the tuner marker. Reduced motion turns off the shimmer and the rise, makes auto-scroll jump, and stops the score-ring animation.
- **Banned.** Hover-only actions, anything covering notes, dialogs that open by themselves during practice, stacked overlays (at most one dialog, sheet or popover), "tạm thời" or "sắp có" labels, fingering drawn as text glyphs (●○◐), and a red sea of marks (a bar that is more than 40% wrong gets one "Thử chậm hơn?" chip).
- **Copy.** The voice is a gentle teacher with a `{address}` (xưng hô) slot. It says what happened before what to do, with no exclamation hype and no emoji. Drag-and-drop and keyboard hints show only on fine-pointer devices. Mock copy is a draft until each story reviews it.
- **Privacy.** No analytics and no cross-origin requests. "Báo lỗi" opens a prefilled issue or email link and never sends anything automatically.
- **Out of scope.** Tablet and phone below 1024px are deferred: keep them usable (the old bottom bar is fine) but do not redesign them. 10-hole fingering diagrams are not drawn.

## Technical Decisions

- **Tokens.** `DESIGN.md` frontmatter (colors, typography, rounded, spacing) is the single source. `npm run tokens` (scripts/gen-tokens.ts) generates `src/ui/tokens.css`, and the generator ignores the frontmatter's `components` block. Dark mode uses `[data-theme]` with the `-dark` twins; a colour without a twin keeps its light value. Components never contain raw hex.
- **Feedback tokens.** Each of the four feedback categories (correct, off-pitch, wrong, octave) has a base colour, a `-container` fill and a `-text` colour, each with a `-dark` twin. Text in a feedback colour, such as caption words, uses the `-text` token, not the base colour. The octave violet is an `[ASSUMPTION]` carried over from the older system, because octave errors must stay a separate category.
- **Retired token names** (rename every use): `accent-bamboo` → `primary`, `accent-bamboo-glow` → `cursor-wash`, `feedback-offpitch-fill` → `feedback-offpitch`, `transport-height` → `dock-height`. `rail-width` is removed.
- **Font.** Be Vietnam Pro, self-hosted at weights 400, 500, 600 and 700 only; Direction C's 650 is set as 600. Live numbers use tabular numerals. Score symbols come from one SMuFL font (Bravura or Leland, `[ASSUMPTION]`). The score never uses a third face.
- **Layers** (lint-enforced). Shared primitives go in `src/ui/` (core types only). Screens go in `src/features/<name>/` and never import another feature or `adapters/`. Every string goes through `t()`, and `react/jsx-no-literals` is enforced in CI. Feedback glyph, word and style map through `ui/feedback-style.ts`; `wrong` and `missed` share one style.
- **Behaviour must not move.** Transport stays the only clock and position owner, and the OSMD cursor is a read-only projection of it. `app/practice` owns sessions. `core/scoring` owns evaluation and metrics. The AudioEngine is the only owner of the mic, and PitchFrames are drawn from refs on `requestAnimationFrame`, never through React state. Note-to-graphic mapping uses `NoteKey` through `keyAt` and `elementFor`. Labels and fingering are injected only into the render copy.
- **Engraving.** It is unclear whether OSMD can meet the standard (SMuFL font, label and fingering rows, a cursor limited to the staff band, justified systems) or whether a custom SVG layer is needed. Story 28 starts with a spike and stops for the human's decision. One engraving standard serves every staff in the product: the sheet, card previews, lessons, import preview, "Vì sao?" and Results thumbnails. This retires the separate lesson staff.
- **Fingering chart.** It stays the swappable placeholder content file.
- **Updates and toasts.** The update toast ("Có bản mới." with "Tải lại") is suppressed during a practice run or a lesson.
- **Routes** are unchanged (hash routes). Welcome is step 0 of `#/setup`.
- **E2E.** Playwright selectors and screenshots that change across stories 24–34 are updated in story 35.

## UX & Interaction Patterns

- **Shell.**
  - The top bar is 56px. Left to right: the lockup (links to Library); tabs Bài nhạc · Máy đo nốt · Nhạc lý · Cài đặt; then, on the right, the flute chip (opens Settings → Sáo của bạn) and the ink "Nhập bài" button (opens Import over the current surface).
  - Welcome and Setup show the lockup only. Lesson replaces the top bar with a lesson bar (✕, title, stepper).
  - Page surfaces centre in a 1344px container with 48px minimum margins and a 12-column grid with 18px gutters.
  - Song is a full-bleed workspace: a 76px sub-header, a grey stage, sheet paper up to 1120px wide with 96px bottom clearance, and a 304px right panel. At 1024–1279px the panel becomes a drawer.
- **Buttons and controls.**
  - The ink `button-primary` is the single main action per surface. Jade means "on / now / you"; it is not used for every button.
  - Link-buttons are never underlined. Disabled buttons use a neutral fill and always show a visible reason.
  - Use a segmented control for 2–4 visible options, a switch for on/off, a toggle button for stateful actions (a dashed jade border marks the half-set loop state), and choice tiles for picking the flute tông. Native `<select>` is not used.
- **Dock.** Về đầu bài, play (a 44px jade square), tempo −/+ (25–150% in 5% steps), mode (Nghe · Chờ · Theo nhịp), loop toggle (Đặt điểm A → Đặt điểm B → Lặp ô X–Y ✕), metronome, and the mic chip with a level meter when the mic is live. Every icon has a tooltip that includes its shortcut.
- **Mic prompt.** It sits attached to the top of the dock, in view. The sheet clearance grows by the prompt's height, and `Space` requests the mic.
- **Panel callout priority.** Mic needed or denied > "Đang nghe" > "Đang lặp ô X–Y" > nothing.
- **Listening state.** Wherever the mic is live (Song, Tuner, Setup step 3, Lesson Thổi thử), show a mic icon, "Đang nghe" and a 5-bar level meter that greys out below the noise gate. After 8s of silence, show the silence hint.
- **Dialogs and toasts.** Dialogs trap focus, close on `Esc` and return focus to the trigger; destructive dialogs default focus to "Huỷ". Toasts show one at a time, are polite, auto-dismiss after 5s (paused on hover or focus), carry at most one action, and are held during a running practice.
- **Cards.** The whole card is one click target (a stretched link). "Luyện bài" and ⋯ are always visible, and the ⋯ menu never opens the song. Hover turns the border to ink, lifts the card and switches "Luyện bài" to the accent button.
- **Keyboard.** `Space` play/pause, `Esc` close or stop, `[` `]` tempo, `L` loop, `M` metronome, `1`–`3` mode, `T`/`B`/`N` navigation, `←`/`→` move the note cursor when stopped. In lessons: `Enter` = Tiếp, `1`–`4` = answer, `Space` = tap.
- **Visual references.** `mockups/direction-c-san-pham-hien-dai.html` and `mockups/key-*.html`, all under `_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/`. When a mock disagrees with DESIGN.md or EXPERIENCE.md, the documents win. `key-screens.html` and `prototype.html` are superseded visually.

## Cross-Story Dependencies

- **Story 24 comes first.** Its tokens and renamed CSS variables feed every later story. Until 25–35 land, screens may look half-migrated.
- **Story 25's shell and primitives** are reused by stories 26–34: buttons, cards, segmented control, switch, ⋯ menu, dialog, toast, notice/banner, step progress and skeletons.
- **Story 28's engraving outcome** (OSMD styling or a custom SVG layer) affects story 29 (the sheet within the Song layout), story 30 (bar thumbnails, side-by-side fingerings), story 31 (large drawn fingering), story 32 (lesson staff), and story 27 (card previews and import preview). Story 28 has a spec checkpoint and a done checkpoint: the human compares the Trống cơm sheet against MuseScore.
- **Story 34** restyles states that earlier screen stories introduce, and adds the "Ngoại tuyến" chip to story 25's top bar.
- **Story 35** depends on all of 24–34. Every `-dark` value is an `[ASSUMPTION]`, so after this story the human reviews each screen visually in dark mode.
