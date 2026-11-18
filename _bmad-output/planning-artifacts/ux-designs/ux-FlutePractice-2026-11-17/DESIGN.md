---
name: Gió Trúc
description: Visual identity for FlutePractice, a free, browser-based practice room for self-taught sáo trúc (Vietnamese bamboo flute) learners.
status: final
created: 2026-11-17
updated: 2026-11-17
sources:
  - Kế hoạch Web App Học Sáo.md
  - _bmad-output/brainstorming/brainstorm-beyond-mvp-sao-truc-beginners-2026-11-10/brainstorm.html
  - _bmad-output/brainstorming/brainstorm-beyond-mvp-sao-truc-beginners-2026-11-10/.memlog.md
colors:
  # Light ("Ngày")
  surface: '#FAF8F3'
  surface-container: '#F2EFE7'
  surface-raised: '#FFFFFF'
  on-surface: '#1F2A30'
  on-surface-variant: '#55626A'
  outline: '#8A949A'
  outline-variant: '#DCD8CE'
  primary: '#5BB4E5'
  on-primary: '#0B2A3C'
  primary-strong: '#1F6FA3'
  primary-container: '#DDF0FA'
  on-primary-container: '#0E3F5C'
  accent-bamboo: '#C8962E'
  accent-bamboo-glow: '#F4E3B5'
  feedback-correct: '#237A4B'
  feedback-correct-container: '#DCF2E4'
  feedback-offpitch: '#9A5C00'
  feedback-offpitch-fill: '#E5A23A'
  feedback-offpitch-container: '#FCEBCB'
  feedback-wrong: '#B83227'
  feedback-wrong-container: '#FBE0DC'
  feedback-octave: '#5B4FC4'
  feedback-octave-container: '#E7E4FA'
  staff-ink: '#2B3338'
  # Dark ("Đêm")
  surface-dark: '#10181D'
  surface-container-dark: '#18232A'
  surface-raised-dark: '#1F2C34'
  on-surface-dark: '#E6EEF2'
  on-surface-variant-dark: '#9AAAB3'
  outline-dark: '#5C6B74'
  outline-variant-dark: '#2E3C45'
  primary-dark: '#7CC8F0'
  on-primary-dark: '#062233'
  primary-strong-dark: '#9AD6F5'
  primary-container-dark: '#123A52'
  on-primary-container-dark: '#CBEBFB'
  accent-bamboo-dark: '#E3B65A'
  accent-bamboo-glow-dark: '#4A3A17'
  feedback-correct-dark: '#5FD08F'
  feedback-correct-container-dark: '#173826'
  feedback-offpitch-dark: '#F2B85C'
  feedback-offpitch-container-dark: '#3F2E10'
  feedback-wrong-dark: '#FF8A7A'
  feedback-wrong-container-dark: '#46201C'
  feedback-octave-dark: '#A89CFF'
  feedback-octave-container-dark: '#2B2752'
  staff-ink-dark: '#D5DEE3'
typography:
  display-note:
    fontFamily: Be Vietnam Pro
    fontSize: 112px
    fontWeight: '700'
    lineHeight: '1'
    letterSpacing: -0.03em
  display:
    fontFamily: Be Vietnam Pro
    fontSize: 40px
    fontWeight: '700'
    lineHeight: '1.15'
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Be Vietnam Pro
    fontSize: 28px
    fontWeight: '600'
    lineHeight: '1.25'
  headline-md:
    fontFamily: Be Vietnam Pro
    fontSize: 22px
    fontWeight: '600'
    lineHeight: '1.3'
  title:
    fontFamily: Be Vietnam Pro
    fontSize: 18px
    fontWeight: '600'
    lineHeight: '1.4'
  body-lg:
    fontFamily: Be Vietnam Pro
    fontSize: 18px
    fontWeight: '400'
    lineHeight: '1.6'
  body-md:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: '400'
    lineHeight: '1.6'
  label:
    fontFamily: Be Vietnam Pro
    fontSize: 14px
    fontWeight: '600'
    lineHeight: '1.3'
    letterSpacing: 0.01em
  caption:
    fontFamily: Be Vietnam Pro
    fontSize: 13px
    fontWeight: '400'
    lineHeight: '1.45'
  numeric:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: '500'
    lineHeight: '1.2'
    note: 'font-variant-numeric: tabular-nums — Hz, cents, %, tempo'
  note-label:
    fontFamily: Be Vietnam Pro
    fontSize: 14px
    fontWeight: '600'
    lineHeight: '1.1'
    note: 'Name under each staff note (Đô, Rê… / C, D…)'
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 10px
  lg: 16px
  xl: 24px
  full: 9999px
spacing:
  '1': 4px
  '2': 8px
  '3': 12px
  '4': 16px
  '5': 20px
  '6': 24px
  '8': 32px
  '10': 40px
  '12': 48px
  '16': 64px
  rail-width: 88px
  margin-mobile: 16px
  margin-desktop: 32px
  gutter: 24px
  sheet-max-width: 1120px
  transport-height: 72px
  touch-min: 44px
components:
  button-primary:
    background: '{colors.primary}'
    text: '{colors.on-primary}'
    typography: '{typography.label}'
    rounded: '{rounded.full}'
    height: 44px
    paddingX: '{spacing.6}'
  button-secondary:
    background: '{colors.surface-raised}'
    text: '{colors.primary-strong}'
    border: '1px solid {colors.outline-variant}'
    rounded: '{rounded.full}'
    height: 44px
  button-play:
    background: '{colors.primary}'
    icon: '{colors.on-primary}'
    size: 56px
    rounded: '{rounded.full}'
  nav-rail:
    background: '{colors.surface-container}'
    width: '{spacing.rail-width}'
    active-indicator: '{colors.primary-container}'
    active-icon: '{colors.on-primary-container}'
  breath-ribbon:
    track: '{colors.surface-container}'
    zone-correct: '{colors.feedback-correct-container}'
    zone-offpitch: '{colors.feedback-offpitch-container}'
    marker: '{colors.on-surface}'
    height: 56px
    rounded: '{rounded.full}'
  note-card:
    background: '{colors.surface-raised}'
    name: '{typography.display-note}'
    meta: '{typography.numeric}'
    rounded: '{rounded.xl}'
  sheet-canvas:
    background: '{colors.surface-raised}'
    staff: '{colors.staff-ink}'
    note-label: '{typography.note-label}'
    rounded: '{rounded.lg}'
    maxWidth: '{spacing.sheet-max-width}'
  play-cursor:
    color: '{colors.accent-bamboo}'
    glow: '{colors.accent-bamboo-glow}'
    width: 3px
  fingering-diagram:
    hole-covered: '{colors.on-surface}'
    hole-open: '{colors.surface-raised}'
    hole-stroke: '{colors.on-surface}'
    hole-size: 14px
    body: '{colors.accent-bamboo-glow}'
  feedback-chip:
    typography: '{typography.label}'
    rounded: '{rounded.full}'
    height: 28px
  transport-bar:
    background: '{colors.surface-raised}'
    height: '{spacing.transport-height}'
    border-top: '1px solid {colors.outline-variant}'
  song-card:
    background: '{colors.surface-raised}'
    rounded: '{rounded.lg}'
    title: '{typography.title}'
    meta: '{typography.caption}'
  lesson-card:
    background: '{colors.surface-raised}'
    rounded: '{rounded.lg}'
    title: '{typography.title}'
    meta: '{typography.caption}'
    done-mark: '{colors.feedback-correct}'
  lesson-stepper:
    segment-done: '{colors.primary}'
    segment-current: '{colors.accent-bamboo}'
    segment-todo: '{colors.outline-variant}'
    height: 6px
    rounded: '{rounded.full}'
  quiz-option:
    background: '{colors.surface-raised}'
    border: '1px solid {colors.outline-variant}'
    selected-correct: '{colors.feedback-correct-container}'
    selected-wrong: '{colors.feedback-wrong-container}'
    typography: '{typography.title}'
    rounded: '{rounded.lg}'
    minHeight: 56px
  rhythm-pad:
    background: '{colors.primary-container}'
    pulse: '{colors.accent-bamboo}'
    rounded: '{rounded.full}'
    size: 160px
  drop-zone:
    border: '2px dashed {colors.primary}'
    background: '{colors.primary-container}'
    rounded: '{rounded.xl}'
---

## Brand & Style

Gió Trúc ("bamboo wind") is a **calm practice room**, not a game arcade and not a sterile pro tool. The flute is breath moving through bamboo, and the interface borrows that: light, airy surfaces with a warm rice-paper base, a clear sky-blue to guide action, and one warm bamboo-gold reserved for the thing that is *happening right now*, the playing cursor.

The product serves people who are often alone, unsure and a little embarrassed: a learner who can't yet get a sound out, an office worker practising quietly at night, a retiree squinting at small text. The visual posture is **patient and legible**. Big type where it matters (the note you are playing), generous spacing, very few colours at once, and never a red wall of failure. Cultural flavour comes through the bamboo node motif, the fingering diagram and Vietnamese-first typography. It does not come through ornament, dragons or decoration.

Two moods share one system: **Ngày** (day, light) and **Đêm** (night, dark) for evening apartment practice. Both follow the OS setting by default.

## Colors

- **Rice paper `{colors.surface}`** is the canvas. Warm and soft, so a 30-minute session doesn't feel clinical. `{colors.surface-raised}` (pure white) is used only for the sheet canvas and cards, so the score always reads as "the paper on the music stand".
- **Sky blue `{colors.primary}`** is the decided brand colour (xanh dương nhạt). It is a light colour, so it is used as a **fill with dark text** (`{colors.on-primary}`) on primary buttons, the play button and the active nav pill. For blue text, links and icons on light surfaces, use `{colors.primary-strong}`, never the light primary itself.
- **Bamboo gold `{colors.accent-bamboo}`** has one job: the play cursor and the "now" highlight (the current bar wash and the current note on the staff). In lessons, "now" also covers the current stepper segment, the rhythm-pad beat pulse and the note currently being asked for. The tuner ribbon marker stays `{colors.on-surface}`, because zone tints already carry its meaning. Do not spend it on buttons or decoration, or the eye loses track of "where am I".
- **Feedback quartet.** Each feedback colour comes with a shape and a word (see Components → feedback-chip):
  - `{colors.feedback-correct}`: đúng (right note, in tune), with a check mark.
  - `{colors.feedback-offpitch}`: phô (right note, off pitch), with a wave mark. Amber, not red: being slightly off is progress, not failure.
  - `{colors.feedback-wrong}`: sai / bỏ lỡ (wrong or missed), with a cross.
  - `{colors.feedback-octave}`: right name, wrong octave (overblown), with ↑8 / ↓8. This is its own category, as the plan requires, so learners don't think they played the wrong note.
- **Containers** (`*-container`) tint backgrounds behind chips, ribbon zones and result rows. Text on a container always uses the matching strong tone.
- **Dark mode** uses the `*-dark` twins. Feedback tones are lifted brighter to keep AA contrast on `{colors.surface-dark}`.

## Typography

**Be Vietnam Pro** is used throughout. It was designed with Vietnamese diacritics as first-class citizens, so "Đô", "Rê", "phô", "luyến" and "bịt 3 lỗ" never collide with the line above.

- `{typography.display-note}` (112px) is reserved for the tuner's current note name. It should be readable from a music stand an arm's length away.
- `{typography.note-label}` sits under every staff note. It is bold and compact, and it is the bridge for learners who can't read staff notation yet.
- `{typography.numeric}` always uses tabular numerals, so Hz and cents values don't jitter sideways as they change ~90 times a second.
- **Large-text mode** (for Bác Hùng) scales the whole ramp by 1.25×, except `display-note`, which is already huge.

## Layout & Spacing

The base unit is 4px. Desktop uses a left `nav-rail` (`{spacing.rail-width}`) and a content column with `{spacing.margin-desktop}` margins. The sheet canvas is capped at `{spacing.sheet-max-width}` so a line of music stays scannable. The **transport bar** is pinned to the bottom of the Song surface (`{spacing.transport-height}`) and acts as the "music stand ledge" where play, tempo, loop and mode controls live.

On phones the rail becomes a bottom bar, margins drop to `{spacing.margin-mobile}`, and the transport bar compresses to play + tempo + a "more" sheet. Every touch target is at least `{spacing.touch-min}`, because hands are often busy holding a flute and taps will be clumsy.

## Elevation & Depth

Depth comes mostly from **tonal layering**: surface → container → raised white. Shadows are rare and soft (`0 2px 12px rgba(31,42,48,0.08)`), used for the transport bar, dialogs and the floating "Vì sao?" hint. In dark mode, shadows give way to slightly lighter raised surfaces.

## Shapes

Shapes are rounded and organic, echoing a bamboo tube. Buttons, chips and the breath ribbon are pills (`{rounded.full}`). Cards and the sheet canvas use `{rounded.lg}`. Hero cards (the tuner's note card, the drop zone) use `{rounded.xl}`. Fingering holes are perfect circles. The **bamboo node** (a short horizontal band with slightly bulged ends) is the one decorative shape. It appears as the ribbon's centre tick, a section divider and a progress-bar segment separator.

## Components

- **Breath ribbon (tuner meter).** A horizontal pill showing −50 to +50 cents. The centre zone is tinted `{colors.feedback-correct-container}` (±10c) with amber shoulders (±25c). The marker is a bamboo-node shape that glides smoothly (no needle bounce). The current note name sits above it in `display-note`, with Hz and cents in `numeric` below. When the input is below the noise gate, the marker fades to `{colors.outline}` and the note name shows "—".
- **Pitch trail.** A thin line graph of the last ~5 seconds behind the ribbon, coloured by zone. It shows how *steady* a long tone is.
- **Sheet canvas.** A white card with the staff in `{colors.staff-ink}` and a `note-label` under each note. In practice mode, notes already played are tinted with their feedback colour, and a small feedback glyph appears above any note that wasn't correct. The current bar gets an `{colors.accent-bamboo-glow}` wash, and the cursor is a 3px `{colors.accent-bamboo}` line.
- **Fingering diagram.** A horizontal bamboo body (`accent-bamboo-glow`) with 6 or 10 holes. Filled holes are covered, hollow holes are open, and a half-filled hole means half-holing. It shows up in three sizes: inline under the note label (10px holes), on the tuner card (14px) and in the "Vì sao?" sheet (20px).
- **Feedback chip.** A pill with a glyph and a word: `✓ Đúng`, `∿ Phô +18c`, `✕ Sai`, `↑8 Quãng tám`. The colour is never the only signal.
- **Transport bar.** From left to right: play/pause (`button-play`), stop, tempo stepper (25–150%), metronome toggle, A–B loop, mode segmented control (Nghe · Chờ · Theo nhịp), and settings for note names.
- **Song card.** Title, origin line ("Dân ca Bắc Bộ" or "Đã nhập · MusicXML"), difficulty dots, best score and last practised date. MIDI imports carry an "Thử nghiệm" (experimental) chip.
- **Drop zone.** A dashed sky-blue border on `primary-container`. It appears full-window whenever a file is dragged over the app.
- **Lesson card.** A white card with a small chapter glyph (staff, note-value, key signature or flute), the title, a length caption and a ✓ when done. "Học tiếp" is a wider version that shows `lesson-stepper` progress.
- **Lesson stepper.** A row of bamboo-node segments across the top of a Lesson. Finished segments are `{colors.primary}`, the current one is `{colors.accent-bamboo}`, which counts as the "now" state, and the rest are `{colors.outline-variant}`.
- **Lesson body.** A single centred column with a 720px max width. Explanation steps pair a large illustration (staff, rhythm or fingering, drawn with the same staff and diagram components as Song) with 1–3 lines of `body-lg`.
- **Quiz option.** A large pill-cornered button. After answering, the picked option tints `feedback-correct-container` or `feedback-wrong-container` and shows its glyph, and the right answer is outlined.
- **Rhythm pad.** A large round `primary-container` pad that pulses bamboo gold on each beat. Each tap leaves a small dot on a beat line above: green for on time, amber for early or late.
- **Results card.** A large score ring split into feedback colours, plus three numbers (đúng nốt %, độ lệch TB in cents, đúng nhịp %) and a "Các ô nhịp hay sai" (most-missed bars) list. Each bar is a mini staff thumbnail with a "Luyện lại" (drill) button.

Visual references: [key screens mockup](mockups/key-screens.html) · [interactive prototype](mockups/prototype.html). If a mockup and this document disagree, this document wins.

## Do's and Don'ts

- **Do** pair every feedback colour with a glyph and a word.
- **Do** use `{colors.primary-strong}` for blue text, and `{colors.primary}` only as a fill behind dark text.
- **Do** keep bamboo gold exclusive to the cursor and the "now" state.
- **Do** use tabular numerals for every live number.
- **Don't** fill the sheet with red. When more than 40% of a bar is wrong, the bar gets a single soft "Thử chậm hơn?" (try slower?) chip instead of a sea of crosses.
- **Don't** animate the tuner marker with spring or bounce. It must feel steady, like a breath.
- **Don't** use stock "oriental" decoration (lanterns, dragons, brush-stroke fonts). The bamboo node and the fingering diagram carry the culture.
- **Don't** show more than one primary button per surface.
