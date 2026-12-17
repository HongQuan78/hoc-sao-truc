---
name: Gió Trúc
description: Visual identity for Gió Trúc (repo name FlutePractice), a free, browser-based practice room for self-taught sáo trúc (Vietnamese bamboo flute) learners. Laptop-first public release, Direction C "Sản phẩm hiện đại".
status: final
created: 2026-11-17
updated: 2026-12-17
sources:
  - Kế hoạch Web App Học Sáo.md
  - _bmad-output/brainstorming/brainstorm-beyond-mvp-sao-truc-beginners-2026-11-10/brainstorm.html
  - _bmad-output/brainstorming/brainstorm-beyond-mvp-sao-truc-beginners-2026-11-10/.memlog.md
  - .working/audit-current-ui.md
  - mockups/direction-c-san-pham-hien-dai.html
# Token notes
# - Consumed by scripts/gen-tokens.ts: colors, typography, rounded, spacing -> src/ui/tokens.css.
#   `components` is documentation for builders; the generator ignores it.
# - A colour without a `-dark` twin keeps its light value in Đêm (dark).
# - Every `-dark` value is [ASSUMPTION]: Direction C defines light only. scripts/contrast.test.ts checks every
#   declared text/fill pair against WCAG AA in both themes (story 35); no `-dark` value had to move.
# - Retired from the 2026-11-17 system (no longer emitted): accent-bamboo -> primary,
#   accent-bamboo-glow -> cursor-wash, feedback-offpitch-fill -> feedback-offpitch,
#   spacing.rail-width (no rail), spacing.transport-height -> spacing.dock-height.
colors:
  # Surfaces (light, "Ngày")
  surface: '#FFFFFF'
  surface-stage: '#F7F8FA'
  surface-container: '#F1F3F5'
  surface-container-high: '#ECEEF1'
  surface-raised: '#FFFFFF'
  surface-sunken: '#FBFBFC'
  on-surface: '#0C0E12'
  on-surface-soft: '#2A2F38'
  on-surface-variant: '#5B6271'
  on-surface-faint: '#9AA1AD'
  outline: '#C4C9D1'
  outline-variant: '#E6E8EC'
  outline-muted: '#D5D9DF'
  outline-strong: '#8B93A1'
  skeleton-highlight: '#F8F9FA'
  scrim: '#0C0E1266'
  focus-ring: '#0B7A53'
  # Brand jade
  primary: '#0F9D6B'
  on-primary: '#FFFFFF'
  on-tone: '#FFFFFF'
  primary-strong: '#0B7A53'
  primary-container: '#E7F6EF'
  on-primary-container: '#0B7A53'
  primary-outline: '#A7E3C9'
  primary-tint: '#BDF5DC'
  cursor-wash: '#0F9D6B1F'
  loop-region: '#0F9D6B0F'
  # Inverse (ink buttons, transport dock)
  inverse-surface: '#0C0E12'
  inverse-surface-container: '#1B1F26'
  inverse-outline: '#2A2F38'
  on-inverse-surface: '#FFFFFF'
  on-inverse-surface-variant: '#C9CED6'
  on-inverse-surface-muted: '#AEB5C0'
  on-inverse-surface-faint: '#8B93A1'
  inverse-primary: '#6EE7B7'
  inverse-primary-container: '#0F9D6B2E'
  # Feedback (shape + colour + word, always)
  feedback-correct: '#0E8A5C'
  feedback-correct-text: '#0B7A53'
  feedback-correct-container: '#E7F6EF'
  feedback-offpitch: '#B45F06'
  feedback-offpitch-text: '#9A5200'
  feedback-offpitch-container: '#FEF3E2'
  feedback-wrong: '#D1342A'
  feedback-wrong-text: '#8A1F17'
  feedback-wrong-container: '#FDECEA'
  feedback-octave: '#5B4FC4'
  feedback-octave-container: '#E7E4FA'
  feedback-octave-text: '#4A3FAE'
  # Engraving
  staff-paper: '#FFFFFF'
  staff-ink: '#0C0E12'
  staff-line: '#5B6271'
  staff-label: '#2A2F38'
  staff-meta: '#5B6271'
  fingering-body: '#F3F4F6'
  fingering-body-stroke: '#C4C9D1'
  fingering-hole-covered: '#0C0E12'
  fingering-hole-open: '#FFFFFF'
  # Elevation (every --shadow-* mix)
  shadow: '#0C0E12'
  # Dark ("Đêm") twins — all [ASSUMPTION], derived conservatively from the light set
  surface-dark: '#0E1014'
  surface-stage-dark: '#090B0E'
  surface-container-dark: '#1B1F26'
  surface-container-high-dark: '#242932'
  surface-raised-dark: '#14171C'
  surface-sunken-dark: '#111318'
  on-surface-dark: '#F1F3F5'
  on-surface-soft-dark: '#D5D9DF'
  on-surface-variant-dark: '#9AA1AD'
  on-surface-faint-dark: '#5B6271'
  outline-dark: '#3A404A'
  outline-variant-dark: '#262B33'
  outline-muted-dark: '#30363F'
  outline-strong-dark: '#6B7380'
  skeleton-highlight-dark: '#2C323C'
  scrim-dark: '#00000099'
  focus-ring-dark: '#6EE7B7'
  primary-strong-dark: '#6EE7B7'
  on-tone-dark: '#0C0E12'
  primary-container-dark: '#0F9D6B2E'
  on-primary-container-dark: '#6EE7B7'
  primary-outline-dark: '#0F9D6B80'
  cursor-wash-dark: '#0F9D6B33'
  loop-region-dark: '#0F9D6B1F'
  inverse-surface-dark: '#1F232B'
  inverse-surface-container-dark: '#2A2F38'
  inverse-outline-dark: '#3A404A'
  feedback-correct-dark: '#3DD68C'
  feedback-correct-text-dark: '#6EE7B7'
  feedback-correct-container-dark: '#0E8A5C29'
  feedback-offpitch-dark: '#F0A04B'
  feedback-offpitch-text-dark: '#FBC27D'
  feedback-offpitch-container-dark: '#B45F0633'
  feedback-wrong-dark: '#F2685E'
  feedback-wrong-text-dark: '#FF9B92'
  feedback-wrong-container-dark: '#D1342A33'
  feedback-octave-dark: '#A89CFF'
  feedback-octave-container-dark: '#2B2752'
  feedback-octave-text-dark: '#C2B9FF'
  staff-paper-dark: '#14171C'
  staff-ink-dark: '#E6E8EC'
  staff-line-dark: '#8B93A1'
  staff-label-dark: '#D5D9DF'
  staff-meta-dark: '#9AA1AD'
  fingering-body-dark: '#1B1F26'
  fingering-body-stroke-dark: '#3A404A'
  fingering-hole-covered-dark: '#E6E8EC'
  fingering-hole-open-dark: '#14171C'
  shadow-dark: '#000000'
typography:
  # Be Vietnam Pro ships at 400/500/600/700 only (src/ui/fonts.css). Direction C's 650 is set as 600.
  display-note:
    fontFamily: Be Vietnam Pro
    fontSize: 112px
    fontWeight: '700'
    lineHeight: '1'
    letterSpacing: -0.04em
  display:
    fontFamily: Be Vietnam Pro
    fontSize: 40px
    fontWeight: '700'
    lineHeight: '1.1'
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Be Vietnam Pro
    fontSize: 30px
    fontWeight: '700'
    lineHeight: '1.15'
    letterSpacing: -0.03em
  headline-md:
    fontFamily: Be Vietnam Pro
    fontSize: 22px
    fontWeight: '700'
    lineHeight: '1.1'
    letterSpacing: -0.025em
  title:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: '600'
    lineHeight: '1.35'
    letterSpacing: -0.015em
  section-title:
    fontFamily: Be Vietnam Pro
    fontSize: 15px
    fontWeight: '600'
    lineHeight: '1.3'
  brand:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: '700'
    lineHeight: '1'
    letterSpacing: -0.02em
  body-lg:
    fontFamily: Be Vietnam Pro
    fontSize: 15px
    fontWeight: '400'
    lineHeight: '1.6'
  body-md:
    fontFamily: Be Vietnam Pro
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.55'
    letterSpacing: -0.005em
  body-sm:
    fontFamily: Be Vietnam Pro
    fontSize: 13px
    fontWeight: '400'
    lineHeight: '1.5'
  nav:
    fontFamily: Be Vietnam Pro
    fontSize: 14px
    fontWeight: '500'
    lineHeight: '1.2'
  label:
    fontFamily: Be Vietnam Pro
    fontSize: 13.5px
    fontWeight: '600'
    lineHeight: '1.2'
  label-lg:
    fontFamily: Be Vietnam Pro
    fontSize: 14px
    fontWeight: '600'
    lineHeight: '1.2'
  field-label:
    fontFamily: Be Vietnam Pro
    fontSize: 13px
    fontWeight: '600'
    lineHeight: '1.3'
  caption:
    fontFamily: Be Vietnam Pro
    fontSize: 12.5px
    fontWeight: '400'
    lineHeight: '1.5'
  overline:
    fontFamily: Be Vietnam Pro
    fontSize: 12px
    fontWeight: '500'
    lineHeight: '1.3'
  micro:
    fontFamily: Be Vietnam Pro
    fontSize: 11.5px
    fontWeight: '600'
    lineHeight: '1.2'
  numeric:
    fontFamily: Be Vietnam Pro
    fontSize: 15px
    fontWeight: '700'
    lineHeight: '1.1'
    note: 'font-variant-numeric: tabular-nums — tempo %, Hz, cents, scores'
  numeric-sm:
    fontFamily: Be Vietnam Pro
    fontSize: 11px
    fontWeight: '500'
    lineHeight: '1.1'
    note: 'tabular-nums — the ♩ readout under the tempo %'
  note-label:
    fontFamily: Be Vietnam Pro
    fontSize: 13px
    fontWeight: '500'
    lineHeight: '1.1'
    note: 'Name under each staff note at zoom M. Current or scored notes use weight 600.'
  bar-number:
    fontFamily: Be Vietnam Pro
    fontSize: 11px
    fontWeight: '500'
    lineHeight: '1'
rounded:
  xs: 6px
  sm: 8px
  DEFAULT: 9px
  md: 9px
  lg: 12px
  xl: 14px
  2xl: 16px
  full: 9999px
spacing:
  '1': 4px
  '2': 8px
  '3': 12px
  '4': 16px
  '5': 20px
  '6': 24px
  '7': 28px
  '8': 32px
  '10': 40px
  '12': 48px
  '16': 64px
  page-max-width: 1344px
  margin-desktop: 48px
  gutter: 18px
  section-gap: 34px
  topbar-height: 56px
  subheader-height: 76px
  panel-width: 304px
  stage-padding-x: 24px
  stage-padding-top: 18px
  sheet-max-width: 1120px
  sheet-dock-clearance: 96px
  dock-height: 60px
  dock-offset: 22px
  control-height: 34px
  control-height-lg: 40px
  control-height-sm: 30px
  icon-button: 32px
  reading-max-width: 720px
  target-min: 24px
  touch-min: 44px
  margin-mobile: 16px
components:
  brand-lockup:
    tile: '{colors.primary}'
    tile-size: 28px
    tile-rounded: 25%
    mark: '{colors.on-primary}'
    wind-stroke: '{colors.primary-tint}'
    wordmark: '{typography.brand}'
    wordmark-color: '{colors.on-surface}'
    gap: 9px
  app-top-bar:
    background: '{colors.surface}'
    height: '{spacing.topbar-height}'
    paddingX: 20px
    gap: 28px
    border-bottom: '1px solid {colors.outline-variant}'
  nav-tab:
    height: 34px
    paddingX: '{spacing.3}'
    gap: 7px
    rounded: '{rounded.sm}'
    typography: '{typography.nav}'
    text: '{colors.on-surface-variant}'
    active-background: '{colors.surface-container}'
    active-text: '{colors.on-surface}'
    active-weight: '600'
    icon-size: 16px
  flute-chip:
    height: 30px
    paddingX: 10px
    rounded: '{rounded.sm}'
    border: '1px solid {colors.outline-variant}'
    text: '{colors.on-surface-variant}'
    typography: '{typography.body-sm}'
  button-primary:
    background: '{colors.inverse-surface}'
    text: '{colors.on-inverse-surface}'
    typography: '{typography.label}'
    height: '{spacing.control-height}'
    paddingX: 14px
    rounded: '{rounded.md}'
    shadow: 'inset 0 1px 0 #FFFFFF26, 0 1px 2px #0C0E1240'
  button-primary-lg:
    height: '{spacing.control-height-lg}'
    paddingX: 18px
    typography: '{typography.label-lg}'
  button-accent:
    background: '{colors.primary-strong}'
    text: '{colors.on-tone}'
    typography: '{typography.label}'
    height: '{spacing.control-height}'
    rounded: '{rounded.md}'
  button-secondary:
    background: '{colors.surface-container}'
    text: '{colors.on-surface}'
    typography: '{typography.label}'
    height: '{spacing.control-height}'
    rounded: '{rounded.md}'
  button-ghost:
    background: transparent
    text: '{colors.on-surface-variant}'
    hover-background: '{colors.surface-container}'
    rounded: '{rounded.md}'
  button-destructive:
    background: '{colors.feedback-wrong}'
    text: '{colors.on-tone}'
    typography: '{typography.label}'
    height: '{spacing.control-height}'
    rounded: '{rounded.md}'
  button-disabled:
    background: '{colors.surface-container}'
    text: '{colors.on-surface-faint}'
    shadow: none
  icon-button:
    size: '{spacing.icon-button}'
    rounded: '{rounded.sm}'
    icon: '{colors.on-surface-variant}'
    bordered: '1px solid {colors.outline-variant}'
  icon:
    viewBox: 24
    stroke-width: 1.75
    linecap: round
    size: 16px
  focus-ring:
    outline: '2px solid {colors.focus-ring}'
    offset: 2px
  sub-header:
    height: '{spacing.subheader-height}'
    paddingX: '{spacing.6}'
    gap: '{spacing.4}'
    border-bottom: '1px solid {colors.outline-variant}'
    crumbs: '{typography.overline}'
    crumbs-color: '{colors.on-surface-variant}'
    title: '{typography.headline-md}'
  tag:
    height: 26px
    paddingX: 9px
    rounded: 7px
    background: '{colors.surface-container}'
    text: '{colors.on-surface-soft}'
    typography: '{typography.caption}'
  tag-positive:
    background: '{colors.primary-container}'
    text: '{colors.on-primary-container}'
    weight: '600'
  kbd:
    typography: '{typography.micro}'
    border: '1px solid {colors.outline-variant}'
    border-bottom-width: 2px
    rounded: 5px
    paddingX: 6px
  stage:
    background: '{colors.surface-stage}'
    padding: '{spacing.stage-padding-top} {spacing.stage-padding-x} 0'
  sheet-paper:
    background: '{colors.staff-paper}'
    border: '1px solid {colors.outline-variant}'
    rounded: '{rounded.xl}'
    padding: '6px 22px {spacing.sheet-dock-clearance}'
    maxWidth: '{spacing.sheet-max-width}'
  transport-dock:
    background: '{colors.inverse-surface}'
    text: '{colors.on-inverse-surface}'
    rounded: '{rounded.2xl}'
    padding: '8px 10px'
    gap: 6px
    height: '{spacing.dock-height}'
    offset-bottom: '{spacing.dock-offset}'
    shadow: '0 18px 40px -12px #0C0E1273, inset 0 0 0 1px #FFFFFF14'
    separator: '1px x 26px {colors.inverse-outline}, margin 0 6px'
  dock-play:
    size: '{spacing.touch-min}'
    rounded: '{rounded.lg}'
    background: '{colors.primary}'
    icon: '{colors.on-primary}'
  dock-icon-button:
    size: 36px
    size-sm: 28px
    rounded: 10px
    icon: '{colors.on-inverse-surface-variant}'
  dock-tempo:
    value: '{typography.numeric}'
    sub: '{typography.numeric-sm}'
    sub-color: '{colors.on-inverse-surface-faint}'
    minWidth: 52px
  dock-segmented:
    track: '{colors.inverse-surface-container}'
    track-rounded: 10px
    track-padding: 3px
    segment-height: 32px
    segment-paddingX: 14px
    segment-rounded: '{rounded.sm}'
    text: '{colors.on-inverse-surface-muted}'
    active-background: '{colors.on-inverse-surface}'
    active-text: '{colors.inverse-surface}'
  dock-toggle:
    height: 36px
    paddingX: 11px
    rounded: 10px
    text: '{colors.on-inverse-surface-variant}'
    on-background: '{colors.inverse-primary-container}'
    on-text: '{colors.inverse-primary}'
  right-panel:
    width: '{spacing.panel-width}'
    background: '{colors.surface}'
    border-left: '1px solid {colors.outline-variant}'
    padding: '14px 18px'
    gap: 18px
  panel-tabs:
    border-bottom: '1px solid {colors.outline-variant}'
    tab-padding: '8px 10px'
    typography: '{typography.label}'
    text: '{colors.on-surface-variant}'
    active-text: '{colors.on-surface}'
    active-indicator: '2px solid {colors.on-surface}'
  field:
    label: '{typography.field-label}'
    help: '{typography.caption}'
    help-color: '{colors.on-surface-variant}'
  segmented-control:
    track: '{colors.surface-container}'
    track-rounded: '{rounded.md}'
    track-padding: 3px
    segment-height: '{spacing.control-height-sm}'
    segment-rounded: 7px
    text: '{colors.on-surface-variant}'
    active-background: '{colors.surface-raised}'
    active-text: '{colors.on-surface}'
    active-shadow: '0 1px 2px #0C0E1224, 0 0 0 1px #0C0E120F'
  switch:
    width: 36px
    height: 21px
    knob: 16px
    track-off: '{colors.outline-strong}'
    track-on: '{colors.primary}'
    knob-color: '{colors.surface-raised}'
    knob-shadow: '0 1px 2px #0000003D'
  toggle-button:
    height: '{spacing.control-height}'
    rounded: '{rounded.md}'
    border: '1px solid {colors.outline-variant}'
    on-background: '{colors.primary-container}'
    on-border: '{colors.primary-outline}'
    on-text: '{colors.on-primary-container}'
    pending-border: '1px dashed {colors.primary}'
  choice-tile:
    background: '{colors.surface-raised}'
    border: '1px solid {colors.outline-variant}'
    rounded: '{rounded.lg}'
    minHeight: 64px
    selected-border: '2px solid {colors.primary}'
    selected-background: '{colors.primary-container}'
  callout:
    background: '{colors.primary-container}'
    rounded: '{rounded.lg}'
    padding: '12px 14px'
    heading: '{typography.field-label}'
    heading-color: '{colors.on-primary-container}'
    body: '{typography.caption}'
    body-color: '{colors.on-surface-soft}'
  song-card:
    background: '{colors.surface-raised}'
    border: '1px solid {colors.outline-variant}'
    rounded: '{rounded.xl}'
    art-background: '{colors.surface-stage}'
    art-padding: '56px 16px 44px'
    body-padding: '14px 16px'
    title: '{typography.title}'
    origin: '{typography.body-sm}'
    meta: '{typography.caption}'
    hover-border: '{colors.on-surface}'
    hover-shadow: '0 10px 30px -12px #0C0E1240'
  card-badge:
    background: '{colors.primary-container}'
    text: '{colors.on-primary-container}'
    typography: '{typography.micro}'
    rounded: '{rounded.xs}'
    padding: '2px 7px'
  difficulty-tag:
    easy-background: '{colors.primary-container}'
    easy-text: '{colors.on-primary-container}'
    medium-background: '{colors.feedback-offpitch-container}'
    medium-text: '{colors.feedback-offpitch-text}'
    rounded: '{rounded.xs}'
    padding: '1px 7px'
  section-header:
    title: '{typography.section-title}'
    count-background: '{colors.surface-container}'
    count-text: '{colors.on-surface-variant}'
    count-rounded: 10px
  empty-state:
    background: '{colors.surface-sunken}'
    border: '1.5px dashed {colors.outline-muted}'
    rounded: '{rounded.2xl}'
    padding: '26px 28px'
    icon-tile: 56px
    icon-tile-rounded: '{rounded.xl}'
    icon-color: '{colors.primary}'
    icon-tile-shadow: '0 2px 6px #0C0E120F'
    title: '{typography.title}'
  format-chip:
    background: '{colors.surface-raised}'
    border: '1px solid {colors.outline-variant}'
    rounded: '{rounded.xs}'
    font: 'ui-monospace, Consolas, monospace, 12px'
  skeleton:
    base: '{colors.surface-container-high}'
    highlight: '{colors.skeleton-highlight}'
    shimmer: 'linear-gradient(90deg, base 0%, highlight 40%, base 80%), 300% size, 1.4s linear infinite'
    rounded: '{rounded.xs}'
  spinner:
    size: 12px
    border: '2px solid {colors.surface-container-high}'
    active: '{colors.primary}'
    duration: 0.9s
  toast:
    background: '{colors.inverse-surface}'
    text: '{colors.on-inverse-surface}'
    rounded: '{rounded.lg}'
    shadow: '0 18px 40px -12px #0C0E1273'
  dialog:
    background: '{colors.surface-raised}'
    border: '1px solid {colors.outline-variant}'
    rounded: '{rounded.2xl}'
    shadow: '0 1px 2px #00000014, 0 20px 60px -12px #0000003D'
    scrim: '{colors.scrim}'
  menu:
    background: '{colors.surface-raised}'
    border: '1px solid {colors.outline-variant}'
    rounded: '{rounded.lg}'
    item-height: '{spacing.control-height}'
    shadow: '0 10px 30px -12px #0C0E1240'
  staff:
    staff-space: 10px
    line: '{colors.staff-line}'
    line-width: 0.11sp
    ink: '{colors.staff-ink}'
    stem-width: 0.13sp
    barline-width: 0.16sp
    notehead: 'ellipse 1.2sp x 0.84sp, rotated -20deg'
    system-pitch: 18sp
    bar-number: '{typography.bar-number}'
    bar-number-color: '{colors.staff-meta}'
  note-label:
    typography: '{typography.note-label}'
    color: '{colors.staff-label}'
    baseline-below-staff: 3.6sp
  play-cursor:
    color: '{colors.primary}'
    width: 0.22sp
    rounded: 0.11sp
    extends: '1.1sp above and 1.2sp below the staff'
    note-wash: '{colors.cursor-wash}'
    note-wash-width: 2.3sp
  loop-region:
    fill: '{colors.loop-region}'
    edge: '0.16sp solid {colors.primary}'
    rounded: 0.5sp
    flag-size: '1.7sp x 1.6sp'
    flag-fill: '{colors.primary}'
    flag-text: '{colors.on-primary}, 10.5px, 700'
  fingering-diagram:
    body: '{colors.fingering-body}'
    body-stroke: '{colors.fingering-body-stroke}'
    body-size-inline: '5.4sp x 1.55sp'
    divider: '{colors.fingering-body-stroke}'
    hole-covered: '{colors.fingering-hole-covered}'
    hole-open: '{colors.fingering-hole-open}'
    hole-stroke: '{colors.fingering-hole-covered}'
    hole-radius-inline: 0.32sp
    current-stroke: '{colors.primary}'
  feedback-mark:
    size: 17px
    glyph: '{colors.on-tone}'
    correct: 'circle, {colors.feedback-correct}, check'
    offpitch: 'diamond, {colors.feedback-offpitch}, wave'
    wrong: 'rounded square, {colors.feedback-wrong}, cross'
    octave: 'pill, {colors.feedback-octave}, ↑8 / ↓8'
  level-meter:
    bars: 5
    bar-width: 3px
    gap: 2px
    height: 16px
    active: '{colors.primary}'
    inactive: '{colors.outline-muted}'
    on-dock-inactive: '{colors.inverse-outline}'
  breath-ribbon:
    track: '{colors.surface-container}'
    zone-correct: '{colors.feedback-correct-container}'
    zone-offpitch: '{colors.feedback-offpitch-container}'
    marker: '{colors.on-surface}'
    height: 48px
    rounded: '{rounded.full}'
  note-card:
    background: '{colors.surface-raised}'
    border: '1px solid {colors.outline-variant}'
    rounded: '{rounded.2xl}'
    name: '{typography.display-note}'
    meta: '{typography.numeric}'
  lesson-card:
    background: '{colors.surface-raised}'
    border: '1px solid {colors.outline-variant}'
    rounded: '{rounded.xl}'
    title: '{typography.title}'
    meta: '{typography.caption}'
    done-mark: '{colors.feedback-correct}'
  lesson-stepper:
    segment-done: '{colors.primary}'
    segment-current: '{colors.primary-strong}'
    segment-todo: '{colors.outline-variant}'
    height: 6px
    gap: 4px
    rounded: '{rounded.full}'
  quiz-option:
    background: '{colors.surface-raised}'
    border: '1px solid {colors.outline-variant}'
    rounded: '{rounded.lg}'
    minHeight: 56px
    typography: '{typography.title}'
    selected-correct: '{colors.feedback-correct-container}'
    selected-wrong: '{colors.feedback-wrong-container}'
  rhythm-pad:
    background: '{colors.primary-container}'
    pulse: '{colors.primary}'
    rounded: '{rounded.full}'
    size: 160px
  results-panel:
    background: '{colors.surface-raised}'
    rounded: '{rounded.2xl}'
    maxWidth: '{spacing.reading-max-width}'
    shadow: '0 1px 2px #00000014, 0 20px 60px -12px #0000003D'
  drop-zone:
    border: '2px dashed {colors.primary}'
    background: '{colors.primary-container}'
    rounded: '{rounded.2xl}'
---

## Brand & Style

Gió Trúc ("bamboo wind") is now a **confident, modern product** in the class of Linear, Notion and the MuseScore web player. It is not a hobby page or a game arcade. The 2026-12-06 redesign keeps the brand root (the name, the bamboo flute, Be Vietnam Pro, Vietnamese-first copy) and replaces the earlier rice-paper, sky-blue and left-rail look with Direction C, "Sản phẩm hiện đại": white surfaces, near-black type at heavy weights with tight tracking, crisp 1px borders, a floating dark transport dock, a tabbed right panel and a single **bamboo-jade** accent.

The audience hasn't changed: learners who are often alone, unsure and a little embarrassed. The posture is still **patient and legible**, but it is expressed now through precision rather than softness. The hierarchy is clear, there are very few colours at once, the music is engraved to MuseScore standard, and there is never a red wall of failure. Culture comes through the bamboo-flute mark, the drawn fingering diagram and Vietnamese typography. Ornament, dragons and brush fonts are not used.

**Logo and wordmark.** The mark is a 28px jade tile (`{colors.primary}`, corner radius 25% of the tile). Inside it, a white bamboo flute is tilted −38°, with one node line and four holes in jade, and a pale wind stroke (`{colors.primary-tint}`) curls beneath it. The wordmark "Gió Trúc" is set in `{typography.brand}`, with `{colors.on-surface}` and a 9px gap from the tile.
- Use the lockup (tile + wordmark) at the left of the top bar, on Welcome and on Setup. Use the tile alone for the favicon, the PWA icon and the loading splash.
- Minimum tile size is 20px. Keep clear space of a quarter of the tile on every side.
- Never recolour the flute, outline the tile, put the tile on jade, or set the wordmark without its diacritics. On dark surfaces the tile stays jade and the wordmark turns `{colors.on-surface}` (its Đêm twin).
- The public name is **Gió Trúc** everywhere a user can see it: the document title, the manifest, the top bar and the welcome screen. "FlutePractice" remains only as the repository name.

Two moods share one system: **Ngày** (light, as Direction C defines it) and **Đêm** (dark, for evening practice). Both follow the OS by default, with a manual override in Settings. `[ASSUMPTION]` Direction C defines only light values. The Đêm twins in the frontmatter are derived conservatively and must be contrast-checked at build.

## Colors

- **Neutrals carry the product.** `{colors.surface}` (white) is the app chrome, the page and the panels. `{colors.surface-stage}` is the cool grey "music stand" behind the sheet paper and inside card art wells. `{colors.surface-container}` is the fill for the active nav tab, secondary buttons, segmented tracks and tags. `{colors.surface-sunken}` is the floor of empty-state wells.
- **Ink.** `{colors.on-surface}` (#0C0E12) is used for titles, body text and the primary button. `{colors.on-surface-soft}` is for tags, note labels and callout text. `{colors.on-surface-variant}` is for secondary text, help text, inactive tabs and icons. `{colors.on-surface-faint}` (#9AA1AD) is **decorative or disabled only**: it is about 2.5:1 on white, so it never carries information. `[ASSUMPTION]` Direction C sets panel help text and bar numbers in #9AA1AD; to meet AA they use `{colors.on-surface-variant}` and `{colors.staff-meta}` instead.
- **Borders.** `{colors.outline-variant}` (#E6E8EC) is the default 1px hairline on cards, bars, panels and the sheet paper. `{colors.outline-muted}` is the dashed border of empty wells. `{colors.outline}` is the stroke of the fingering body. `{colors.outline-strong}` is reserved for control boundaries that must reach 3:1. `[ASSUMPTION]` The switch's off track uses it instead of Direction C's #D5D9DF, which is too faint for WCAG 1.4.11.
- **Primary action is ink, not colour.** The main call to action on a surface (such as "Nhập bài" or "Bắt đầu") is the near-black `button-primary` on `{colors.inverse-surface}`. This is what makes the UI read as a product rather than a template.
- **Bamboo jade `{colors.primary}` (#0F9D6B)** is the brand accent, and it means **"on / now / you"**. It is used for the logo tile, the play button, the play cursor and its note wash (`{colors.cursor-wash}`), the loop region (`{colors.loop-region}`) and its A/B flags, switches that are on, active toggles, the level meter, and the "Đang luyện" (in practice) badge. It replaces the old bamboo-gold "now" accent and the sky-blue primary.
  - White text on #0F9D6B is only 3.5:1. Jade fills behind **text** therefore use `{colors.primary-strong}` (#0B7A53, 5.4:1), for example the hovered "Luyện bài" button. #0F9D6B with a white glyph is fine for icon-only controls such as the play button.
  - Jade text on light surfaces uses `{colors.primary-strong}`. Tinted panels use `{colors.primary-container}` with `{colors.on-primary-container}`.
  - On the dark dock, the active state is `{colors.inverse-primary-container}` with `{colors.inverse-primary}` text.
  - **`{colors.on-tone}`** is the text or glyph colour on fills that have a light Đêm twin: `{colors.primary-strong}` (`button-accent`, the hovered "Luyện bài") and the feedback bases (`button-destructive`, feedback-mark glyphs). It is white in Ngày and ink (#0C0E12) in Đêm, because white on the mint and coral Đêm tones fails AA (about 1.5:1 and 2.9:1). `{colors.on-primary}` stays white with no twin: it is for glyphs and letters on the unchanged #0F9D6B fill (the logo flute, the play glyph, the A/B loop-flag letters, the done step dot, the drop-overlay icon, selected tông ticks), which is the same in both themes.
- **Feedback quartet.** Each colour always comes with a shape and a word (see Components → Feedback marks).
  - `{colors.feedback-correct}`: đúng (right note, in tune). Circle with a check.
  - `{colors.feedback-offpitch}`: phô (right note, off pitch). Diamond with a wave. It is amber, not red: being slightly off is progress, not failure.
  - `{colors.feedback-wrong}`: sai / bỏ lỡ (wrong or missed). Rounded square with a cross.
  - `{colors.feedback-octave}`: right name, wrong octave. Pill with ↑8 / ↓8. `[ASSUMPTION]` Direction C has no octave colour. This violet is carried over from the 2026-11-17 system, because the plan requires octave errors to be a separate category.
  - Fills (noteheads, marks) use the base tone. Text uses the `*-text` tone; `{colors.feedback-correct-text}` is `[ASSUMPTION]`, because #0E8A5C is 4.4:1 and just misses AA for small text. Tinted rows and chips use the `*-container` tone.
- **Engraving colours** (`staff-*`, `fingering-*`) are separate tokens, so the sheet can be tuned independently of the UI. Staff lines are `{colors.staff-line}`, a grey lighter than the ink, as MuseScore does it. Noteheads, stems, beams, barlines and clefs are `{colors.staff-ink}`.
- **Đêm.** All `*-dark` twins are `[ASSUMPTION]`. Washes and containers become **translucent jade or feedback tints** (8-digit hex), never opaque blocks. This fixes the "mud-brown" current-bar wash from the audit. The sheet paper turns `{colors.staff-paper}` dark, with light ink.

## Typography

**Be Vietnam Pro** is used throughout, self-hosted at weights 400, 500, 600 and 700. It treats Vietnamese diacritics as first-class, so "Đô", "Rê", "phô", "luyến" and "bịt 3 lỗ" never collide with the line above. Direction C uses weight 650 in a few places; it is set as 600 because no 650 face is shipped.

- **Product hierarchy.** Page titles use `{typography.headline-lg}` (30/700, −0.03em). The Song and Lesson title in the sub-header uses `{typography.headline-md}` (22/700, −0.025em). Card and empty-state titles use `{typography.title}` (16/600). Section headers use `{typography.section-title}`. Base UI text is `{typography.body-md}` (14px, −0.005em tracking), and page leads use `{typography.body-lg}`.
- **Controls.** Buttons and panel tabs use `{typography.label}` (13.5/600), nav tabs use `{typography.nav}` (14/500, and 600 when active), and field labels use `{typography.field-label}`. Help text, tags and meta use `{typography.caption}`, breadcrumbs use `{typography.overline}`, and badges and `kbd` use `{typography.micro}`.
- **Numbers.** `{typography.numeric}` and `{typography.numeric-sm}` always use tabular numerals, so tempo, Hz, cents and scores don't jitter as they change.
- `{typography.display}` (40px) appears only on the Welcome hero. `{typography.display-note}` (112px) is reserved for the tuner's detected note name. It must never render a placeholder dash (see Note card).
- **Score text.** Every piece of text inside the score (note labels, the tempo mark, bar numbers, fingering names) is set in Be Vietnam Pro. Musical symbols (clefs, time-signature digits, accidentals, rests) come from one SMuFL music font. `[ASSUMPTION]` Bravura, which OSMD/VexFlow already supports, or Leland, which MuseScore uses. Direction C's Times New Roman time signature is a stand-in. There is never a third face (audit S5).
- **Large-text mode** (for Bác Hùng) scales the UI ramp by 1.25×, except `display-note`, and steps the sheet zoom up one size.

## Layout & Spacing

The base unit is 4px. Direction C's exact measures are kept even where they fall off the grid: 18px gutters, a 34px section gap, 76px sub-header.

**Desktop grid (designed at 1440 × 900).**
- **App shell.** A full-bleed top bar (`{spacing.topbar-height}`, 20px side padding). Below it, either a **page** or a **workspace**.
- **Page surfaces** (Library, Tuner, Nhạc lý, Settings, error pages) use a centred container. Its maximum width is `{spacing.page-max-width}` (1344px), with `{spacing.margin-desktop}` (48px) minimum side margins and 32px top padding. Inside it is a 12-column grid with `{spacing.gutter}` (18px) gutters, so one column is about 95.5px and a 3-column span is 322.5px, which is exactly one library card. At 1440 the container fills edge to edge minus the margins; above 1440 it stays 1344px wide and **centres** in the window. Nothing hugs the left edge any more (fixes audit L1). Sections are separated by `{spacing.section-gap}`.
- **Workspace surfaces** (Song) are full-bleed. Under the top bar sits the sub-header (`{spacing.subheader-height}`). Below that, the body is a flex row: the **stage** (fills the space, `{colors.surface-stage}`, padding `{spacing.stage-padding-top}` / `{spacing.stage-padding-x}`) and the **right panel** (`{spacing.panel-width}`, 304px). The sheet paper fills the stage width up to `{spacing.sheet-max-width}` and centres inside the stage. Its bottom padding (`{spacing.sheet-dock-clearance}`, 96px) is reserved so the floating dock never covers a note (fixes L4).
- **Focus columns** (the Lesson body, the Welcome text column, setup cards, dialogs and Results) use `{spacing.reading-max-width}` (720px) or narrower, centred.
- **Settings** `[ASSUMPTION]`: a 3-column sticky section index on the left, with section cards in the remaining 9 columns.

**Breakpoints** (laptop-first):
- At ≥ 1280px, the layouts above apply.
- At 1024–1279px, the right panel becomes a drawer toggled from the sub-header, library cards go 3-up, and the dock is unchanged.
- Below 1024px (tablet and phone) is **deferred**. It is not redesigned in this pass; see EXPERIENCE.md → Responsive & Platform. `{spacing.margin-mobile}` and `{spacing.touch-min}` stay defined for that later pass.

**Targets.** Desktop controls are 30–40px tall (`control-height-sm` / `control-height` / `control-height-lg`), and nothing is smaller than `{spacing.target-min}` (WCAG 2.2 AA). The dock's play button is `{spacing.touch-min}`.

## Elevation & Depth

Depth comes from **borders and tonal layers first**. Surfaces step from white chrome to the grey stage to white paper, all outlined with 1px `{colors.outline-variant}`. Cards are flat at rest. Shadows are used for a small, fixed set of things, so elevation always means something:

| Level | Used by | Shadow |
|---|---|---|
| 0, flat | cards, sheet paper, panels, bars | none (1px border) |
| 1, pressed-in control | active segment, switch knob | `0 1px 2px #0C0E1224, 0 0 0 1px #0C0E120F` |
| 1, ink button | `button-primary` | `inset 0 1px 0 #FFFFFF26, 0 1px 2px #0C0E1240` |
| 2, hover lift | hovered song or lesson card (border turns `{colors.on-surface}`), menus | `0 10px 30px -12px #0C0E1240` |
| 3, floating | transport dock, toasts | `0 18px 40px -12px #0C0E1273` + `inset 0 0 0 1px #FFFFFF14` |
| 4, modal | dialogs, Results, "Vì sao?" popover | `0 1px 2px #00000014, 0 20px 60px -12px #0000003D` over `{colors.scrim}` |

Every drop shadow mixes `{colors.shadow}` (ink in Ngày, black in Đêm), never an ink or inverse token whose Đêm twin is light, so a Đêm shadow never reads as a light halo. The inset highlights of the ink button and the floating dock are the exception: they intentionally mix `{colors.on-inverse-surface}`.

The dialog shadow and scrim are `[ASSUMPTION]`: they reuse the frame shadow from the Direction C board. Setup cards, the tuner card and theory cards are **flat**, which ends the arbitrary mix of raised and flat cards (audit V11). In Đêm, levels 2–4 keep their shadows and rely more on the 1px border.

## Shapes

Radii are crisp and stepped by role. A product UI reads sharper than the old pill-everything system.

- `{rounded.xs}` (6px): badges, difficulty tags, format chips. Tags are 7px and `kbd` is 5px.
- `{rounded.sm}` (8px): nav tabs, the flute chip, icon buttons, segments inside a segmented control (7px).
- `{rounded.md}` (9px): buttons, segmented tracks, toggle buttons.
- `{rounded.lg}` (12px): the dock play button, callouts, choice tiles, quiz options, menus, toasts.
- `{rounded.xl}` (14px): song cards, lesson cards, the sheet paper.
- `{rounded.2xl}` (16px): the transport dock, empty-state wells, dialogs, the Results panel, the note card, the drop zone.
- `{rounded.full}`: only for things that are physically round or tubular: the fingering body, fingering holes, the breath ribbon, the rhythm pad, the stepper segments and the switch.

**Pills are no longer the default button shape** (fixes audit V5). The bamboo node now lives in the logo and as the divider in the fingering body.

## Components

Visual specs. Behaviour lives in EXPERIENCE.md → Component Patterns.

### Shell

- **Top bar** (`app-top-bar`). From left to right: the brand lockup; the nav as **pill tabs** (`nav-tab`: a 16px icon + label for Bài nhạc, Máy đo nốt, Nhạc lý and Cài đặt, with the active tab on `{colors.surface-container}` at weight 600); then, aligned right, the **flute chip** (`flute-chip`, "Sáo Rê · 6 lỗ", with a flute icon) and the ink "Nhập bài" button. The top bar replaces the left nav rail. On Welcome and Setup it shows only the lockup. On Lesson it is replaced by the lesson bar.
- **Sub-header** (`sub-header`, workspace surfaces). A bordered 32px back icon button; a breadcrumb in `{typography.overline}` ("Bài nhạc / Bài mẫu"); the title in `headline-md`; then a row of **tags** giving the score's title block: origin, key with its accidentals ("Rê trưởng · F♯ C♯"), time signature, "♩ = 96", and difficulty as `tag-positive`. Aligned right is a shortcut hint (`kbd` "Space" plus "phát / dừng" in `{colors.on-surface-variant}`), shown only on fine-pointer devices.
- **Right panel** (`right-panel`). Three **panel tabs** (`panel-tabs`), underlined with a 2px ink indicator:
  - **Hiển thị** (display): Tên nốt as a segmented control (Đô Rê Mi · C D E · Tắt); Thế bấm and Tên thế bấm as switches, each with one line of help text; Cỡ bản nhạc as a segmented control (S · M · L).
  - **Thông tin** (info): song metadata, source and the range check.
  - **Lần luyện** (practice sessions): the history list.
  
  The bottom of the panel holds one **callout** slot (`callout`, pushed down with `margin-top: auto`) for "what is happening now", for example "Đang lặp ô 1–2", "Đang nghe" or "Chế độ Chờ cần micro".
- **Transport dock** (`transport-dock`). A floating dark bar centred at the bottom of the stage, `{spacing.dock-offset}` above its edge. From left to right:
  - "Về đầu bài" (back to start, `dock-icon-button`);
  - **play** (`dock-play`: a 44px jade square with a white glyph);
  - a separator; **tempo** (a 28px − button, "100%" in `numeric` over "♩ 96" in `numeric-sm`, and a + button);
  - a separator; **mode** (`dock-segmented`: Nghe · Chờ · Theo nhịp, with the active segment white on ink);
  - a separator; the **loop toggle** (`dock-toggle`: "Ô 1–2" plus a clear ✕ when on);
  - the **metronome toggle**;
  - and in Chờ or Theo nhịp with the mic live, the **mic indicator** (a mic icon plus a `level-meter` drawn in on-dock colours). `[ASSUMPTION]` Its position, just left of the mode control, is not in the Direction C board.
  
  Every dock icon has a tooltip and an accessible name.

### Controls

Each kind of control looks different, so users can tell them apart (fixes audit V5):

- **Buttons.**
  - `button-primary` (ink) is the one main action on a surface.
  - `button-accent` (`{colors.primary-strong}`) is used only for a card's hovered or focused "Luyện bài".
  - `button-secondary` (fill), `button-ghost` (text-only, for "Bỏ qua" and "Huỷ") and `button-destructive` (Xoá, inside confirm dialogs only; `[ASSUMPTION]`, not in Direction C).
  
  Links styled as buttons **never** show an underline. The disabled state (`button-disabled`) is a neutral fill with faint text and no shadow, never a washed-out primary, and it always comes with a visible reason (fixes V2 and V6).
- **Segmented control.** Single choice among 2–4 options that are always visible, such as Tên nốt, Cỡ bản nhạc, theme or language. It has a grey track and the active segment is a white raised chip.
- **Switch.** An on/off setting (`switch`).
- **Toggle button.** A stateful action (loop A–B, metronome, the off-dock variant). It is outlined at rest and jade-tinted when on. A dashed jade border shows a half-set state, such as "Đặt điểm B" (set point B) with an "A: ô 1" pill.
- **Choice tile** `[ASSUMPTION]`. A large single choice with explanation, used for picking the flute tông in Setup and Settings. It is a bordered tile showing the tông name in `title` and its range in `caption`. When selected it gets a 2px jade border on `{colors.primary-container}`.
- **Menu** (`menu`). The ⋯ overflow on cards: a raised list with 34px items. Destructive items use `{colors.feedback-wrong-text}`.
- **Focus.** `focus-ring` (a 2px `{colors.focus-ring}` outline with a 2px offset) appears on `:focus-visible` only. Hover styles apply only under `@media (hover: hover)`, so nothing stays highlighted after a touch or after Escape (fixes audit L2 and P8). `[ASSUMPTION]` Direction C doesn't draw a focus ring.

### Cards and collections

- **Song card** (`song-card`, 4-up at 1440). It has two parts:
  - **The art well**: `{colors.surface-stage}` with a 1px bottom border, showing an engraved preview of the opening bars (the same `staff` component at a small size) and an optional `card-badge` top-left, such as "Đang luyện".
  - **The body**: the title (`title`), the origin line (`body-sm`, variant), a meta row (time signature · "♩ 96" · difficulty tag · "Tốt nhất 72%" right-aligned in ink, weight 600), and a footer with a full-width **"Luyện bài"** button (`button-secondary` with a play icon) next to a ⋯ `icon-button`.
  
  On hover or focus, the border turns `{colors.on-surface}`, the card lifts to level 2, and "Luyện bài" turns `button-accent`. The difficulty tag always carries its word ("Dễ", "Vừa", "Khó"), so it isn't confused with feedback amber. Imported MIDI songs add a "Thử nghiệm" tag.
- **Section header** (`section-header`). A `section-title` plus a count pill ("Bài mẫu  4").
- **Lesson card** (`lesson-card`). The same anatomy as a song card, without the art well. It has a 32px chapter glyph tile (staff, note value, key signature or flute), the title in `title` (always larger than its meta; fixes audit O2), "3 phút" in caption, and when done a ✓ `feedback-correct` mark with "Đã học". The **"Học tiếp"** (continue) card spans the full row, shows the `lesson-stepper` progress and has an ink "Học tiếp" button.
- **Empty state** (`empty-state`). A dashed well with a 56px white icon tile (jade icon), a `title`, 1–2 lines of body text (maximum 700px), optional format chips (`.musicxml` `.mxl` `.mid` · "tối đa 5 MB"), and the action aligned right: an ink `button-primary-lg` with a one-line tip below it. The same component is used, centred and without the dashed border, for full-page errors (for example "Không tìm thấy bài này"; fixes audit P2).
- **Skeletons** (`skeleton`). Grey blocks with a 1.4s linear shimmer. Each skeleton **reproduces the final geometry**: the Song skeleton is the sub-header tags, a sheet page with a centred title bar, five 1.5px staff lines per system and a row of label pills, plus the dock and panel drawn in their real places (disabled). The Library skeleton is four card skeletons. A `spinner` (12px, jade arc) with one line of caption ("Đang chuẩn bị bản nhạc…") sits under the sheet skeleton only. Under `prefers-reduced-motion` the shimmer stops (fixes audit P1).
- **Toast** `[ASSUMPTION]`. An ink pill anchored bottom-centre on pages, or just above the dock on Song. It has one sentence and at most one text action ("Mở bài"), and auto-dismisses after 5s.
- **Dialog** `[ASSUMPTION]`. A raised `{rounded.2xl}` panel at level 4. Its header has a title (`headline-md`) and a ✕ icon button. The footer has its actions aligned right: secondary then primary, or ghost "Huỷ" then destructive "Xoá".

### Sheet engraving standard (MuseScore-grade)

All music in the product, including the Song sheet, card previews, lesson illustrations, the import preview, "Vì sao?" thumbnails and Results bar thumbnails, uses **one engraving standard**. That retires the separate lesson staff (fixes audit V8 and S10). Sizes are in staff spaces (sp). At zoom M, 1sp = 10px. `[ASSUMPTION]` Zoom S is 8px and zoom L is 12px.

- **Staff.**
  - Lines are 0.11sp in `{colors.staff-line}`.
  - Stems are 0.13sp, barlines 0.16sp, and ledger lines match the staff lines; all of these use `{colors.staff-ink}`.
  - Noteheads are ellipses of 1.2 × 0.84sp tilted −20°. Half notes are hollow, with a white inner ellipse.
  - Systems sit 18sp apart. They are justified to the full paper width, with bars distributed evenly (no ragged last system except at the final bar). Only the first system is indented.
  - Bar numbers (`bar-number`, `{colors.staff-meta}`) sit 1.6sp above the top line at the start of each system.
  - The tempo mark "♩ = 96" (`body-md` size, ink) sits above the first system.
  
  The paper has no title block; the sub-header is the title block. This answers audit S8.
- **Note labels.** One label line, 3.6sp below the bottom staff line, in `{typography.note-label}` and `{colors.staff-label}`. Labels never overlap ledger lines, the cursor wash or each other. When they would collide, the line spreads the notes (audit S4).
- **Fingering diagram** (`fingering-diagram`), drawn and never typed (fixes audit S3 and V7):
  - **Shape.** A horizontal bamboo body: a 5.4 × 1.55sp pill in `{colors.fingering-body}` with a `{colors.fingering-body-stroke}` outline. A thin node divider at its centre splits the **six holes into 3 + 3**. Holes have a radius of 0.32sp. Covered holes are filled `{colors.fingering-hole-covered}`. Open holes are `{colors.fingering-hole-open}` with a 1px ink ring. `[ASSUMPTION]` A half-holed hole has only its left half filled, because Direction C doesn't draw half-holing.
  - **Inline placement.** The diagram sits 1.4sp below the note label, centred under the note.
  - **The note under the cursor.** Its diagram's outline and covered holes turn `{colors.primary}`, with a 1.9px outline.
  - **Sizes.** There are three, all the same drawing: inline (above), the tuner and lesson size (holes 14px, with hole numbers 1–6 shown below), and the "Vì sao?" comparison size (holes 20px, with the hole that differs ringed in `{colors.feedback-wrong}`).
  - **10-hole flute.** Not drawn in this pass; see Open Questions.
- **Play cursor** (`play-cursor`). A 0.22sp jade bar with rounded ends. It extends 1.1sp above and 1.2sp below the staff, and **never into the label row**. Behind the current note is a 2.3sp-wide `{colors.cursor-wash}` column. The current note's label turns `{colors.primary-strong}` at weight 600. A full-bar wash is no longer used.
- **Loop region** (`loop-region`). `{colors.loop-region}` spans the looped bars, from 1.6sp above the staff down through the fingering row, with 0.5sp corners. Each edge is a 0.16sp jade line, and the edges are the drag handles. Square jade **flags "A" and "B"** (1.7 × 1.6sp, white 10.5px/700 letter) sit on the top of each edge.
- **Feedback marks** (`feedback-mark`). Glyphs are `{colors.on-tone}`: white in Ngày, ink on the lighter Đêm tones. These are 17px glyphs centred 3.2sp above the top staff line over each scored note. The notehead takes the feedback colour, the note label takes the `*-text` colour at weight 600, and a second caption line under the label names the result. Shape, colour and word always appear together:
  - **Đúng**: a circle in `{colors.feedback-correct}` with a 2px `{colors.on-tone}` check. Caption "Đúng".
  - **Phô**: a diamond (a square rotated 45° with 3px corners) in `{colors.feedback-offpitch}` with a `{colors.on-tone}` wave. Caption "Phô +22c".
  - **Sai**: a rounded square in `{colors.feedback-wrong}` with a `{colors.on-tone}` cross. Caption "Sai · Mi" (what was heard).
  - **Quãng tám** `[ASSUMPTION]`: a 22 × 17px pill in `{colors.feedback-octave}` with "↑8" or "↓8" in `{colors.on-tone}`. Caption "Quãng tám".
  
  Unplayed notes stay ink. A legend using the same marks appears in the panel and in Results.
- **"Vì sao?" popover.** A level-4 card with a `{colors.feedback-wrong-container}` header strip ("Vì sao? Bạn thổi Mi, bài cần Fa♯."), two fingering diagrams side by side (played vs target), one tip and a "Học thêm" link.
- **Dark sheet.** The paper, ink, lines and labels switch to their Đêm twins, and the cursor and loop washes become translucent tints (fixes audit V9 and S9).

### Practice and learning components

- **Level meter** `[ASSUMPTION]` (`level-meter`). Five 3px bars, 16px tall, filling in jade with input level. Below the noise gate the bars fall back to `{colors.outline-muted}`, or `{colors.inverse-outline}` on the dock. It sits next to a mic icon and the words "Đang nghe" (listening) wherever the mic is live: the dock, the Tuner hero, Setup step 3 and Lesson "Thổi thử".
- **Breath ribbon** (`breath-ribbon`). A 48px pill from −50 to +50 cents. The centre zone (±10c) is `feedback-correct-container`, the shoulders (±25c) are `feedback-offpitch-container`, and the marker is a bamboo-node shape in ink. It is restyled from the 2026-11-17 spec; the behaviour is unchanged.
- **Note card** (Tuner hero). A bordered `{rounded.2xl}` card that holds the note name in `display-note`, Hz and cents in `numeric`, the ribbon and the pitch trail. **Idle (nothing heard)**: instead of a 112px "—", the card shows a `headline-md` line in `{colors.on-surface-variant}`, "Thổi một nốt — mình đang nghe", plus the level meter (fixes audit V3). Before the mic is allowed, the whole card is replaced by one mic-invite empty state. It does not stack on top of an inert tuner (fixes P9).
- **Lesson bar** `[ASSUMPTION]`. It replaces the top bar on Lesson: a ✕ icon button, the lesson title (`section-title`) and the `lesson-stepper` (6px rounded segments with 4px gaps: done in jade, current in `{colors.primary-strong}`, to-do in `outline-variant`). The lesson body is a 720px column on `{colors.surface-stage}`. A footer action row has secondary actions on the left ("Xem lại giải thích", "Bỏ qua") and **one** primary on the right ("Tiếp"); fixes audit O3.
- **Quiz option, rhythm pad.** Same anatomy as before, with tokens updated: the rhythm pad pulses jade on each beat, quiz options are `{rounded.lg}`, and after an answer they tint to the correct or wrong container and show the matching feedback mark.
- **Results panel** `[ASSUMPTION]` (`results-panel`). A 720px level-4 panel rising over the stage, with the score still visible above it. It contains the score ring segmented in the feedback colours, three stat blocks (`numeric` value over a caption), the "Các ô nhịp hay sai" (most-missed bars) list with mini-staff thumbnails, and actions. A personal best adds a 2px `{colors.primary}` ring and a "Tốt nhất" badge, replacing the old gold rim.
- **Drop zone.** Full-window on file drag: a dashed jade border on `{colors.primary-container}` with `{rounded.2xl}`, and a centred icon tile plus "Thả file để nhập bài" (drop the file to import).
- **Welcome hero** `[ASSUMPTION]`. A two-column layout centred in the page container:
  - Left: the lockup, a `display` headline, a `body-lg` lead, three short value rows (icon + `body-md`), the ink "Bắt đầu" (`button-primary-lg`) and a ghost "Bỏ qua, xem bài mẫu" (skip, see the sample songs).
  - Right: a raised sheet-paper preview of "Trống cơm" with fingering diagrams and one jade cursor, drawn with the real engraving components.

### Accounts, community and editor (2026-12-17)

Built from the components above; new parts only. `[ASSUMPTION]` throughout until the key-screen mocks are reviewed.

- **Top bar additions.** A fifth `nav-tab` "Cộng đồng" (people icon). "Nhập bài" becomes the ink **"Thêm bài"** button with a chevron that opens a `menu`. The **account control** sits last: guests get a `button-ghost` "Đăng nhập"; signed-in users get an **initials avatar** (32px circle, `{colors.primary-container}` fill, `{colors.primary-strong}` initial in `label` weight 600, 1px `{colors.outline}` ring). Offline, the avatar drops to `{colors.surface-container}` with `{colors.on-surface-variant}` initial.
- **Auth card** (`auth-card`). A 440px `{rounded.2xl}` card at level 1 centred on `{colors.surface-stage}`, lockup above it. Inside: `headline-md` title, one `body-md` lead, the **Google button** (`button-secondary` full width with the multicolour Google "G" mark at 18px, the only third-party mark in the product), an "hoặc" divider (1px lines with the word in `caption`), then fields and an ink `button-primary` full width. Fields: 44px, `{rounded.lg}`, 1px `{colors.outline}`, label above in `label`; error state is a `{colors.feedback-wrong}` border plus the message in `{colors.feedback-wrong-text}` `body-sm` with an icon.
- **Progress card** (moving your songs). A 480px level-4 card over a scrim, an icon tile, `title`, a 6px jade progress bar on `{colors.surface-container}`, and one caption line.
- **Post card** (`post-card`). The song-card anatomy, with "bởi {displayName}" under the title and a stats row of a 16px heart and a 16px speech-bubble icon with `numeric-sm` counts in `{colors.on-surface-variant}`.
- **Post panel tab** "Bài đăng". Author row (initials avatar 28px, display name in `title`, date in `caption`); the **like toggle** (`toggle-button` with a heart icon: outline at rest, `{colors.primary-strong}` filled heart and tinted container when on, count beside it); "Lưu về bài của tôi" as the panel's ink primary; then the **comment list** (each item: 24px avatar, name in `label` 600, time in `caption`, body in `body-md`, 12px vertical rhythm, 1px dividers) and the **composer** pinned at the panel bottom (auto-growing textarea up to 6 lines, ink "Gửi" button, counter in `caption`).
- **Published tag.** `tag-positive` "Đã đăng"; the stale variant is an amber-free neutral tag "Có thay đổi chưa đăng" with a text action.
- **Note-input bar** (`note-input-bar`). A 48px bordered strip on `{colors.surface}` across the top of the stage: the "Nhập nốt" toggle (jade when on), a segmented group of seven **duration buttons** drawn as real note glyphs (SMuFL, `staff-ink`), then dot, rest, tie, ♭ ♮ ♯, triplet and "Lời" as icon buttons; each button shows its key as a `kbd` in its tooltip.
- **Editor canvas.** The sheet paper and engraving standard unchanged. **Selection:** selected notes and their stems turn `{colors.primary-strong}` with a `{colors.cursor-wash}` rounded box behind; a range selection is a `{colors.loop-region}` box without flags. **Input caret:** a 0.22sp jade vertical bar with a small duration glyph above the staff showing the next note's value; a ghost notehead in `{colors.primary}` at 40% follows the pitch that would be entered. **Lyrics:** one line below the note labels and fingering row, `body-md` in `staff-ink`, the lyric being typed on a `{colors.primary-container}` chip.
- **Palette** (`palette`). In the right panel: collapsible groups with a `label` header and a chevron; items are 40px square tiles with the engraved symbol, a tooltip with its name and shortcut. Unavailable items for the selection are hidden, not disabled.
- **Save state.** In the editor sub-header: "Đã lưu · bản 3" in `caption` with a check, "Chưa lưu" with a 6px amber dot `[ASSUMPTION]`, "Chưa lưu được — mất kết nối" in `{colors.feedback-wrong-text}`.

Visual references, if a mock disagrees with this document, this document wins:
- `mockups/direction-c-san-pham-hien-dai.html`, the chosen direction;
- the key screens at `mockups/key-{slug}.html` (see EXPERIENCE.md → Screen inventory).

The 2026-11-17 `mockups/key-screens.html` and `mockups/prototype.html` are superseded visually. Their behaviour still applies where EXPERIENCE.md keeps it.

## Do's and Don'ts

- **Do** make the ink `button-primary` the single main action per surface. Jade is for on, now and brand, not for every button.
- **Do** pair every feedback colour with its shape and its word, on the staff, in chips and in Results.
- **Do** draw fingering as the bamboo diagram everywhere. **Don't** ever render it as text glyphs (●○◐).
- **Do** keep the dock floating with the sheet's bottom clearance reserved. **Don't** let any bar, banner or prompt cover notes.
- **Do** centre page content in the 1344px container. **Don't** left-align a page and leave the right side of a 1440 screen empty.
- **Do** use skeletons that match the final layout. **Don't** show bare "Đang tải…" text or let the page jump.
- **Do** use tabular numerals for every live number.
- **Do** keep washes translucent in Đêm.
- **Don't** underline button-styled links, and **don't** show a disabled button without its reason.
- **Don't** use `{colors.on-surface-faint}` for information. **Don't** put white text on #0F9D6B; use `{colors.primary-strong}`.
- **Don't** fill the sheet with red. When more than 40% of a bar is wrong, the bar gets a single "Thử chậm hơn?" (try slower?) chip instead of a field of crosses.
- **Don't** animate the tuner marker with spring or bounce.
- **Don't** use stock "oriental" decoration (lanterns, dragons, brush-stroke fonts). The bamboo mark and the fingering diagram carry the culture.
- **Don't** reuse the 2026-11-17 look: rice-paper surfaces, a sky-blue fill, pill-shaped everything, the left rail, or the gold full-bar wash.
