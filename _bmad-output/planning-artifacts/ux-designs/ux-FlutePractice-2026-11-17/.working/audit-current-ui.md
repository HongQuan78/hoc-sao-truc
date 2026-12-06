# Current UI audit: FlutePractice (pre-public)

Date: 2026-12-06 · Branch: `feat/ux-professional-polish` (at `b2470d3`) · Build: production `vite build`, served with `vite preview`. Chromium via Playwright, fake mic, service worker blocked.
Viewports: phone 390×844 @2x (touch), desktop 1440×900 @1x. Themes: light and dark, using `prefers-color-scheme` emulation. The default setting is `theme: 'system'`.
Screenshots: `.working/audit/*.png` (101 files). Names follow `NN-screen-state-{phone|desktop}-{light|dark}.png`.

> Note on full-page shots: phone full-page captures show the fixed bottom bar at the 844 px mark, partway down the image, and desktop full-page captures show the rail's background ending at 900 px. Both come from how the screenshots are stitched, not from layout bugs. The `*-viewport-*` shots show what a user actually sees.

This audit describes problems only. It does not propose a palette, a font or a new visual direction.

---

## 1. Screens captured

| Screen | Route | Files (code) | Screenshots |
|---|---|---|---|
| First-run setup, step 1 (flute key) | `#/setup` (redirect from `#/library` when there is no profile) | `src/features/setup/SetupScreen.tsx`, `FluteStep.tsx`, `src/app/router/first-run.ts` | `01-first-visit-setup-step1-*` (4), `01b-setup-step1-selected-*` |
| Setup step 2 (mic) | `#/setup` | `MicStep.tsx` | `02-setup-step2-mic-*` |
| Setup step 3 (test note) | `#/setup` | `TestNoteStep.tsx`, `Calibration.tsx` | `03-setup-step3-testnote-*` |
| Library | `#/library` | `src/features/library/LibraryScreen.tsx`, `SongCard.tsx` | `10-library-*` (4), `15-library-with-import-*`, `16-library-delete-confirm-*`, `17-library-hidden-starters-*` |
| Import dialog (empty / preview / out-of-range) | overlay on Library | `ImportDialog.tsx`, `src/ui/Dialog.tsx`, `DropZone.tsx` | `11-import-dialog-empty-*` (4), `12-import-dialog-preview-*`, `13-import-preview-two-voices-*`, `14-after-import-*` |
| Song / practice: loading | `#/song/starter:trong-com` | `src/features/song/SongScreen.tsx`, `SheetCanvas.tsx` | `20-song-loading-*` |
| Song: Nghe (listen) | `#/song/:id` | `SongScreen.tsx`, `TransportBar.tsx`, `NamingControls.tsx`, `src/app/sheet/*` | `21-song-listen-*`, `21-song-listen-viewport-*` |
| Staff close-up (clipped to `.sheet`) | same | `src/app/sheet/render-copy.ts`, `use-sheet.ts` | `22-song-staff-zoom-*`, `28-song-lycayda-staff-zoom-*` |
| Song: Chờ (wait) mode, mic invite / mic on | same | `WaitPanel.tsx` | `23-song-wait-mode-*`, `24-song-wait-mode-mic-on-*` |
| Song: Theo nhịp (tempo) mode | same | `TransportBar.tsx` | `25-song-tempo-mode-*` |
| Song: playing | same | same | `26-song-playing-*` |
| Song: "⋯" more-controls dialog (phone) | same | `TransportBar.tsx` + `Dialog.tsx` | `27-song-more-dialog-phone-light` |
| Song not found (error) | `#/song/does-not-exist` | `SongScreen.tsx` | `29-song-not-found-*` |
| Tuner | `#/tuner` | `src/features/tuner/TunerScreen.tsx`, `src/ui/BreathRibbon.tsx`, `PitchTrail.tsx` | `30-tuner-*` (light: mic already on; dark: mic invite) |
| Theory home (Nhạc lý) | `#/theory` | `src/features/theory/TheoryScreen.tsx` | `40-theory-*` |
| Lesson player | `#/lesson/khuong-nhac-khoa-sol` | `LessonScreen.tsx`, `LessonPlayer.tsx`, `LessonStaff.tsx`, `ChoiceQuestion.tsx`, `PlayStep.tsx` | `41-lesson-*`, `42-lesson-s2…s5-*` |
| Settings | `#/settings` | `src/features/settings/*` | `50-settings-*` |

Not captured: the Results sheet (it needs a scored Wait/Tempo run with a real pitch stream), the lesson "done" card (step 5 needs a detected Sol), the update banner, the storage notice, the headphone hint, the "Vì sao?" hint, and the dev pitch screen.

---

## 2. Findings

Severity: **H** = hurts a first-time visitor's trust or blocks understanding · **M** = noticeable roughness · **L** = detail.

### 2.1 Visual style

| # | Observed | Why it reads as amateur or unclear | Sev |
|---|---|---|---|
| V1 | The app has no identity anywhere: no name, logo or wordmark in the rail, the bottom bar, the setup screen or the library header (`01-*`, `10-*`). The spec's brand name "Gió Trúc" never appears. The manifest says "FlutePractice". | A public visitor can't tell what product they are in. Every screen opens on a bare page title ("Bài nhạc", "Thiết lập"), so the app feels like a template or demo. | H |
| V2 | Links styled as buttons keep the browser's default underline: "Bắt đầu học" (`40-theory-*`), "Về thư viện" (`29-song-not-found-*`), "Bỏ qua" (`02/03-setup-*`), "Chạy lại thiết lập" (`50-settings-*`). `.button` in `src/ui/base.css` (around line 112) never sets `text-decoration: none`. Buttons that are real `<button>`s next to them have no underline. | Underlined text inside a pill is a classic unstyled-HTML tell. Two kinds of button look different for no reason. | H |
| V3 | In the tuner's idle state the note name is "—" rendered at 112 px, which shows as a flat grey slab, with a tiny "– · –" below it (`30-tuner-*`). | It looks like a broken loading bar or a redaction box, not "no note yet". It is the largest element on the tuner card. | H |
| V4 | Every screen uses one card style: white, thin beige border, large radius. Library cards, lesson cards, the setup card, the settings flute card, the tuner card and the sheet canvas all look identical (`10-*`, `40-*`, `50-*`, `21-*`). There is no imagery, illustration, iconography inside cards, or variation in emphasis. | It looks flat and generic. Nothing signals "music" or "flute" on the home screen apart from the words. Hierarchy comes only from font size. | M |
| V5 | All selectable options are the same outlined pill: tông picker, naming toggles, theme, address form ("bạn/anh/chị…"), mode switch, and hole count (`01-*`, `21-*`, `50-*`). The selected state is a light-blue fill with a darker border, and unselected pills sit on an off-white page with a very low-contrast border. | Toggles, radio groups and segmented controls all look alike, so users can't tell multi-select from single-select at a glance. Settings in particular reads as a wall of pills. | M |
| V6 | Disabled buttons ("Tiếp" in `01-*`, "Xoá" and "Đặt lại" in `50-*`, "Tiếp" in `42-lesson-*`) are a washed-out primary or ghost outline with very low contrast, and there is no visible reason for the disabled state unless helper text happens to be nearby. | Faded primary buttons look broken rather than "not yet". | M |
| V7 | Two different fingering visuals: the lesson uses a drawn bamboo body with numbered holes (`42-lesson-s5-play-*`), while the song sheet uses rows of text glyphs `●●○○○○` (`22-*`). The lesson also shows the caption "Bảng bấm tạm thời" (temporary fingering chart). | The polished version appears only deep inside a lesson. The main practice surface gets the cruder version. "Temporary" copy exposed to users signals unfinished work. | M |
| V8 | Two different staff renderers: the lesson's custom `LessonStaff` draws stemless filled ovals on its own lines (`41-lesson-step1-*`), while songs use OSMD engraving (`21-*`). Line weight, notehead shape and clef size differ. | The same app shows music in two visual dialects. | M |
| V9 | Dark mode: the current-bar wash turns into an opaque mud-brown block (`21-song-listen-viewport-desktop-dark`). The tuner zones become brown and dark-green slabs (`30-tuner-phone-dark`). | Dark mode looks like an automatic inversion rather than a designed theme. | M |
| V10 | The difficulty dots (●○○) on song cards have no label or legend (`10-*`). | Unlabelled dots can be read as progress, rating or pagination. | L |
| V11 | Raised cards with a soft shadow (setup, tuner, theory "Học tiếp") sit next to flat bordered cards (library, lessons) on the same visual level. | Elevation looks arbitrary. | L |

### 2.2 Layout & navigation

| # | Observed | Why | Sev |
|---|---|---|---|
| L1 | Desktop content is left-aligned in a column of about 840–1150 px, leaving 300–600 px of empty canvas on the right at 1440 (`01-*-desktop`, `10-*-desktop`, `30-*-desktop`, `50-*-desktop`). The Library header's "Nhập bài" button aligns to a 1120 px edge while the cards stop at about 955 px. The lesson player, by contrast, is centred (`41-*-desktop`). | Pages look unfinished or unresponsive at common laptop widths. Alignment rules change from screen to screen. | H |
| L2 | The nav rail is icons with tiny labels and no app mark, no grouping and no footer (`10-*-desktop`). The bottom bar on phone is fine structurally, but a touch device keeps a sticky grey hover pill on whichever item the pointer last crossed ("Cài đặt" in `30-tuner-phone-light`, `40-theory-phone-light`). | The rail feels like scaffolding. The stray hover pill on phone looks like a second active tab. | M |
| L3 | On Song, the note-naming controls (two rows of pills, the second row unlabeled: "Thế bấm" / "Tên thế bấm") sit above the sheet and take about 230 px of the phone viewport before any music shows (`21-song-listen-viewport-phone-light`). DESIGN.md puts note-name settings in the transport bar. | The most important thing on the screen, the music, starts halfway down the phone screen. The unlabeled second row is cryptic. | H |
| L4 | Song on desktop: the transport bar floats as a rounded card over the sheet, and the last system is hidden behind it until you scroll (`21-song-listen-viewport-desktop-*`, `23-*`). The "Lần luyện" (history) disclosure is a full-width bordered strip with no indicator that it expands (`21-song-listen-desktop-light`). | The bar overlapping content looks unintentional. The history strip looks like an empty input field. | M |
| L5 | Song header: the back chevron is on its own line, then the title, with no metadata (key, tempo, origin, difficulty, best score) (`21-*`). | It feels thin and doesn't orient the learner about what they're about to play. | M |
| L6 | Settings is one long ungrouped scroll of about 3,500 px on phone (`50-settings-phone-light`). It mixes a native `<select>` ("Tông của sáo mới: Rê ▾") with custom pills, uses a lone "Chữ lớn" toggle pill, and has no About/version/privacy/help section. | It looks like a developer options page. The native select breaks the visual language. | M |
| L7 | The import dialog on phone is a centred modal with a long paragraph that says to drag a file into the window (`11-import-dialog-empty-phone-light`). The library's empty state also says "Kéo file MusicXML vào đây" (drag here) on phone (`10-library-phone-*`). | Drag-and-drop instructions on a phone are wrong for the device. | M |
| L8 | Song cards are clickable only on the title (`.song-card__link`). The title has no visual link affordance until hover. The only visible button on each starter card is "Ẩn" (Hide) (`10-*`). | A first-time user's strongest visual cue on the home screen is to hide the songs. There is no clear "Practise" or "Open" action. | H |
| L9 | Keyboard-shortcut hints ("Phím cách: bật hoặc tắt nghe", "Phím: Enter = Tiếp, 1–4 …") show on phone too (`30-tuner-phone-light`, `41-lesson-step1-phone-light`). | Irrelevant on touch devices. It adds noise. | L |

### 2.3 First-time experience

| # | Observed | Why | Sev |
|---|---|---|---|
| F1 | The very first screen is "Thiết lập · Bước 1/3" with a form: pick a tông and hole count (`01-first-visit-*`). There is no welcome, no explanation of what the app does, no preview of a song, no value statement, and no skip on step 1. | A visitor arriving from a shared link meets a configuration form before seeing any reason to stay. "What key is your flute?" assumes they already own one and know its key. | H |
| F2 | The full main nav (Bài nhạc, Máy đo nốt, Nhạc lý, Cài đặt) shows during setup (`01-*`, `02-*`). Tapping "Bài nhạc" bounces straight back to setup while no profile exists (`first-run.ts`). | The nav suggests freedom the app doesn't give. It reads as a bug. | M |
| F3 | Step 1's "Tiếp" (Next) is disabled with no hint until a tông is picked. "10 lỗ sắp có" (10 holes coming soon) is a greyed-out pill (`01-*`). | Advertising an unavailable option on the very first screen draws attention to what's missing. | M |
| F4 | Step 3 (test note) is a card with one sentence, "Thổi một nốt bất kỳ — mình đang nghe.", and empty white space. There is no level meter, no listening animation and no indication the mic is live (`03-setup-step3-testnote-*`). | Users can't tell whether the app is working. This is exactly the moment EXPERIENCE.md Flow 1 calls the climax. | H |
| F5 | After setup or skip, the Library has no "start here" guidance: three equally weighted starter cards, no recommended first song, and no link to the lessons or tuner (`10-*`). | A beginner doesn't know whether to tune, learn theory or play. | M |
| F6 | Choosing "Chờ" (Wait mode) on a song changes only the pill. The required "Bật micro" (turn on mic) card appears **below** the whole sheet, off-screen (`23-song-wait-mode-desktop-light` at y≈1240; phone requires scrolling past every bar). | The core practice mode appears to do nothing. The user has to discover the mic prompt by scrolling. | H |

### 2.4 Polish & feedback states

| # | Observed | Why | Sev |
|---|---|---|---|
| P1 | All loading states are bare text in the top-left of an empty page: "Đang tải…" (`20-song-loading-*`), `app.loading` as the Suspense fallback in `App.tsx`, "library.loading", and "Đang vẽ bản nhạc…". There is no skeleton, spinner or reserved layout. | It looks like an unstyled fallback. The page jumps when the content arrives. | H |
| P2 | Song not found is just a heading, one line and an underlined pill, top-left on an empty page, with no illustration or suggestion (`29-song-not-found-*`). | The error state looks like a debug page. | M |
| P3 | After saving an import, the dialog closes and the user is left on the Library with no confirmation. The new song is below the fold on phone (`14-after-import-phone-light`). | No success feedback. The user can't tell whether the import worked. | M |
| P4 | Delete confirmation is inline text inside the card with "Xoá" and "Huỷ" as identical secondary pills. The destructive action isn't distinguished (`16-library-delete-confirm-*`). | It is easy to tap the wrong one, and it looks unconsidered. | M |
| P5 | Lesson wrong answer: the correct answer is revealed (dashed green outline plus "đáp án là 5 dòng") **and** the copy says "Thử lại nhé" (try again) while "Tiếp" stays disabled (`42-lesson-s2-wrong-phone-light`). | Mixed signals: the user is told the answer, then asked to guess again. | M |
| P6 | Transitions: apart from the results sheet's `sheet-up` and a few opacity fades in `base.css`, route changes, dialog open and close, tab switches and mode switches are instant cuts. The "⋯" dialog and the import dialog appear abruptly. | The app feels static and web-page-like rather than app-like. | L |
| P7 | The "⋯" more dialog on phone holds two unlabeled icon buttons (stop, metronome) plus "Đặt điểm A", with no titles under the icons (`27-song-more-dialog-phone-light`). | The meaning of the icons is unclear, especially the metronome glyph. | M |
| P8 | Focus or hover styling sticks on touch: a card title is underlined in blue after the dialog closes ("Lý cây đa" in `14-after-import-phone-light`). The "⋯" button keeps a heavy focus ring after Escape (`28-song-lycayda-staff-zoom-phone-light`). | It looks like random highlighted text. | L |
| P9 | The idle tuner shows the full ribbon, trail, hint text and fingering placeholder while nothing is heard (`30-tuner-phone-dark`). In the dark capture, the mic-invite card is stacked above an inert tuner card. | Lots of empty chrome with no affordance until the mic starts. | M |

### 2.5 Sheet music & notes

| # | Observed | Why | Sev |
|---|---|---|---|
| S1 | **Phone sheet is clipped on the right.** Every system is cut mid-note: fingering glyph rows end in a half circle "●●●(" and the last note label is cut ("L", "Rê" partially) (`21-song-listen-phone-light`, `28-song-lycayda-staff-zoom-phone-light`). Most systems show only 1–3 notes. | It looks broken. Story 22 made it scroll sideways, but nothing shows that it can scroll. | H |
| S2 | **During playback on phone the sheet scrolls sideways and the clef and bar numbers disappear off the left.** The staff ends at about two-thirds width with a blank right third, and the current-bar wash runs past the staff end (`26-song-playing-phone-light`). | It looks broken mid-playback, which is the most-watched moment. | H |
| S3 | Inline fingering is text: each note gets a row of six Unicode circles (`●○◐`) rendered as an OSMD lyric line (`src/app/sheet/render-copy.ts` `holeGlyphs`). There is no bamboo body, no 3+3 hole grouping and no hole numbering. On phone the rows run into each other: "●●○○○○●○○○○○●●" (`21-song-listen-viewport-phone-light`). DESIGN.md specifies a drawn diagram with 10 px holes. | It reads as placeholder text. Neighbouring diagrams merge into one string, so you can't tell which circles belong to which note. | H |
| S4 | The current-bar wash (bamboo glow) covers the top half of the first lyric label ("La" is cut horizontally) and the 3 px cursor line runs through the label (`22-song-staff-zoom-desktop-light`). The wash also covers the tempo mark and clef of system 1. | Overlap with text looks like a rendering bug. | M |
| S5 | Mixed typography inside the score: OSMD's serif for the tempo mark "♩ = 96" and time signature, the app's sans for labels, and a sharp glyph "Fa♯" in a third face, visibly different weight and baseline (`22-*`). Note labels are regular weight and larger than DESIGN.md's bold 14 px `note-label`. | The score looks assembled from parts rather than typeset. | M |
| S6 | Phone engraving wastes width: every system repeats clef and key signature, followed by a large left indent of about 80 px before the first note (`21-song-listen-viewport-phone-light`). There is a large white band (about 70 px) at the top of the sheet card, and big vertical gaps between systems. | Very little music per screen. A 12-bar folk song becomes about 2,500 px of scrolling. | M |
| S7 | Desktop: uneven system fill. Some systems have 2 bars, the last has 1.5 bars, then ragged white (`21-song-listen-desktop-light`). Bar numbers sit only at system starts in small text, and bar 11's number renders in a different colour. | It looks like default library output with no tuning. | L |
| S8 | No title block on the score (title, origin, tempo, key) and no visible measure or "where am I" indicator outside playback. | Doesn't look like a real score. | L |
| S9 | Dark theme: the staff is rendered in light ink (good), but the wash becomes an opaque brown rectangle that lowers contrast behind the notes (`22-song-staff-zoom-desktop-dark`). | Notes inside the current bar are harder to read. | M |
| S10 | Lesson staff (`LessonStaff`) draws noteheads without stems or ledger context, with a heavy clef that doesn't match the OSMD clef (`41-lesson-step1-*`). | Inconsistent with the song sheet. Looks hand-drawn. | L |

### 2.6 Other

| # | Observed | Why | Sev |
|---|---|---|---|
| O1 | Imported songs are titled from the file name ("two-voices", lowercase, hyphenated) (`15-library-with-import-*`). | It looks raw next to the curated starters. | L |
| O2 | The Theory "Học tiếp" card heading puts the chapter and meta line ("Đọc khuông nhạc · Bài 1 · 3 phút") larger than the lesson title. The lesson cards have no chapter glyph, done ✓ or progress (`40-theory-*`). | The hierarchy is inverted. The list gives no sense of progress. | M |
| O3 | The lesson play step stacks three buttons on two rows ("Bỏ qua", then "Xem lại giải thích" + disabled "Tiếp") under the mic card (`42-lesson-s5-play-desktop-light`). | The button layout is confusing. | L |

---

## 3. Implementation vs DESIGN.md drift

| DESIGN.md says | Implementation | Evidence |
|---|---|---|
| Brand "Gió Trúc"; bamboo-node motif as ribbon tick, section divider and progress separator | No brand mark anywhere. The node appears only as the tuner marker (I-beam shape). No dividers. Stepper segments are plain bars. | `10-*`, `30-*`, `41-*` |
| Fingering diagram: bamboo body, filled/hollow/half holes, **inline under note label at 10 px holes** | Inline version is Unicode text glyphs inside OSMD lyrics. The drawn `FingeringDiagram` is used only in lessons and the tuner. | `22-*` vs `42-lesson-s5-*`; `render-copy.ts` |
| `note-label`: 14 px, weight 600, compact | Sheet labels render regular weight and visibly larger | `22-*` |
| Transport bar: pinned bottom, `border-top`, 72 px, contains "settings for note names" | Floating rounded card with shadow. Naming controls live above the sheet. | `21-*` |
| Play cursor 3 px bamboo line + glow wash on current bar | Present, but the wash overlaps labels and turns opaque brown in dark mode | `22-*` |
| Drop zone: dashed **sky-blue** on `primary-container`, `rounded.xl` | Library empty state uses grey dashed `--color-outline` on the page background. The full-window drop zone was not captured. | `10-*`, `base.css` `.library__empty` |
| Song card: title, origin, difficulty dots, best score, last practised date | Has a "Ẩn"/"Xoá" button as its only visible action. Best score and date are absent until played. Not tested with history. | `10-*` |
| Lesson card: chapter glyph, ✓ when done; "Học tiếp" shows `lesson-stepper` progress | No glyph and no stepper on the Học tiếp card | `40-*` |
| Breath ribbon: "note name shows '—'" when below the gate | Implemented literally, but at 112 px the em dash renders as a grey slab | `30-*` |
| Shadows rare: transport, dialogs, "Vì sao?" only | Shadows also on the setup card, tuner card, theory Học tiếp card and mic-invite cards | `01-*`, `30-*`, `40-*` |
| Layout: content column with 32 px desktop margins; sheet capped at 1120 | Matches literally, but leaves the right side empty at 1440. The lesson column is centred while every other screen is left-aligned. | `10-*-desktop`, `41-*-desktop` |
| "Don't show more than one primary button per surface" | Mostly followed | — |
| Large-text mode ×1.25 | Present (Settings → "Chữ lớn"). Not audited visually. | — |

### Where the spec itself is weak (relative to the owner's goals)

- **No empty, loading, error or success state specs.** DESIGN.md has no component for skeletons, spinners, toasts or error pages. EXPERIENCE.md lists copy but no visuals. The current bare-text states follow from that gap.
- **No motion spec** beyond "the tuner marker doesn't bounce". Route, dialog and sheet transitions, and mode-switch feedback, are undefined.
- **No brand or identity elements** are defined (logo, wordmark, app header, icon style) beyond colour and font. There is nothing to put in the rail or on first-run.
- **No onboarding or landing surface.** EXPERIENCE.md jumps straight to the setup card. Nothing defines what a visitor without a flute, or a visitor evaluating the app, sees first.
- **Phone sheet behaviour is under-specified.** It doesn't cover how many bars per system, horizontal scroll affordances, how the cursor follows in two dimensions, or label density limits. The spec is desktop-first.
- **Selection controls aren't differentiated.** It specifies pills for buttons and chips but no distinct segmented-control, toggle or radio treatment, so everything became the same pill.
- **Score typography.** It doesn't say how OSMD's own fonts (tempo, time signature, accidentals, bar numbers) should match the UI font, or how dense label lines should stack.
- **Dark-mode tints** are defined as "glow" twins (`accent-bamboo-glow-dark #4A3A17`) with no opacity or blending rule, which produces the opaque brown wash.

---

## 4. Top 10 issues by impact on a first-time visitor

1. **S1/S2: The phone sheet is clipped and shifts sideways during playback.** Notes and fingering are cut off and the clef disappears. The core screen looks broken. (`21-song-listen-viewport-phone-light`, `26-song-playing-phone-light`)
2. **F1: The first screen is a configuration form** with no welcome, no product explanation and no way to look around first. (`01-first-visit-setup-step1-*`)
3. **S3: Inline fingering is rows of text circles** that run together on phone. The app's key cultural and learning element looks like placeholder text. (`22-*`, `21-song-listen-viewport-phone-light`)
4. **V1: There is no product identity** (no name or mark in the shell or on setup). The app reads as a template. (`10-*`, `01-*`)
5. **F6: Wait mode looks dead.** Its mic prompt renders below the whole score, off-screen. (`23-song-wait-mode-*`)
6. **L8: The Library's only visible action is "Ẩn" (Hide).** Songs have no obvious Practise or Open affordance. (`10-*`)
7. **P1: Loading states are bare "Đang tải…" text on an empty page.** There are no skeletons or spinners, and the layout jumps. (`20-song-loading-*`)
8. **V2: Underlined text inside pill buttons** on several primary actions ("Bắt đầu học", "Về thư viện", "Bỏ qua"), which is a strong unstyled-HTML tell. (`40-*`, `29-*`, `02-*`)
9. **L1: Desktop layouts are left-aligned with a large empty right side**, and alignment is inconsistent (the lesson is centred, other screens are not). (`10-*-desktop`, `50-*-desktop`)
10. **V3 and F4: The tuner and the setup test note give no sense of "listening".** The tuner shows a grey slab instead of a note, and the setup test step is an empty card with no live indicator. (`30-*`, `03-setup-step3-*`)
