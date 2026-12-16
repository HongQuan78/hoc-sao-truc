# Redesign sign-off (story 35)

Date: 2026-12-16. Spec: `_bmad-output/specs/spec-flutepractice/stories/35-dark-theme-for-direction-c-and-redesign-sign-off.md`.

**How it was captured.** Run `SIGNOFF=1 npx playwright test signoff --project=chromium-fake-mic`. The opt-in spec `e2e/signoff.spec.ts` writes `test-results/signoff/<screen>--mock.png`, `--ngay.png` and `--dem.png` at 1440×900. The folder is gitignored and Playwright clears it on every run. The mocks are Direction C, which is light only, so each Đêm capture was reviewed against DESIGN.md (readability, translucent washes, dark shadows) instead of a mock. Where a mock and DESIGN.md disagree, DESIGN.md wins.

**Caveats.**
- The mocks were captured with network blocked, so they render in fallback fonts, not Be Vietnam Pro from Google Fonts. Type comparisons against a mock are approximate.
- The capture never produced a Phô (off-pitch) mark. Its Đêm glyph was judged from the token pairs (`on-tone` on `feedback-offpitch-dark` 9.05:1, the tone on `staff-paper-dark` 8.41:1), not seen on screen.

**Accessibility floor.** `scripts/contrast.test.ts` checks every declared token pair in each theme, including captions on the sheet paper, labels inside the cursor wash and loop region, and tinted chips over cards and containers, and all of them pass. The only fixes needed were the new `on-tone` token (ink on the mint and coral Đêm fills) and the new `shadow` token (black in Đêm). No `-dark` value had to move.

**Dispositions.** *Fixed* means a small CSS or token fix made in story 35. *Deferred* means a structural item appended to `deferred-work.md`. *Known* means an item that was already in `deferred-work.md`. *Human* means it is left for the human Đêm review at the done checkpoint.

| Screen | Mock | Ngày | Đêm | Deviations and disposition |
|---|---|---|---|---|
| Welcome and setup | `key-welcome-setup.html` | Matches: two-column hero, lockup only, ink "Bắt đầu" and a secondary skip | Readable; the preview paper, the fingering card and the "✓ Đúng" chip all use dark twins | The preview staff is a MiniStaff (noteheads only) rather than engraved bars → **Deferred** (MiniStaff item). The ink "Bắt đầu" is weak in Đêm → **Human** |
| Library | `key-library.html` | Layout, cards, section counts and the empty well match | Readable; the card art wells are dark and the hover lift is a dark shadow | (1) The card previews are MiniStaff noteheads, not engraved opening bars → **Deferred**. (2) The "Mới tập sáo?" 4th-column card and "Bắt đầu ở đây" strip are missing → **Known** (story 27 item). (3) The ink "Nhập bài" is weak in Đêm → **Human** |
| Import | `key-import.html` | Dialog, drop well, format chips, MuseScore tip and footer match | Readable; the dialog shadow is dark over the scrim, and the "MIDI: thử nghiệm" chip passes (offpitch text on container) | The import preview staff is a MiniStaff → **Deferred** (MiniStaff item) |
| Song practice (Nghe / Theo nhịp) | `key-song-practice.html` | Sub-header tags, paper, labels, fingering row, dock and panel tabs match | Sheet paper, ink, labels and diagrams switch to their twins; the cursor wash is translucent; the dock separates from the stage by its inset border and black shadow | none |
| Song Chờ with marks | `key-song-wait-results.html` (Chờ) | Marks, captions, the "Thử chậm hơn?" chip and the panel callout match | Mark glyphs are ink on the light tones (`on-tone`); captions use the `-text` twins | (1) In the "Đang nghe" callout, the 14px-hole diagram squeezed the words to one per line and overflowed the 304px panel (both themes) → **Fixed** (`.callout__target` wraps, `src/ui/base.css`). (2) The live "Mình nghe Mi" listening card is missing → **Known** (story 30 item) |
| Results | `key-song-wait-results.html` (Kết quả) | Score ring, stat blocks, the most-missed bar with thumbnail and chips, history and actions match | Readable; chips use container and text twins; the ring track uses the dark surface | The ink "Luyện lại ô khó" barely stands out from the secondary "Chơi lại cả bài" in Đêm → **Human** |
| Tuner | `key-tuner.html` | Note card, chip, Hz and cents, ribbon zones, pitch trail, fingering card and flute settings match. Tông uses choice tiles, not the mock's segmented row, because DESIGN.md (choice tile) wins | Readable; the ribbon and trail zones are translucent tints, not opaque blocks | none |
| Nhạc lý home | `key-theory.html` | "Bắt đầu ở đây" hero, chapter cards, lesson rows and type legend match | Readable | The hero staff is a MiniStaff → **Deferred** (MiniStaff item) |
| Lesson | `key-lesson.html` | Lesson bar, labelled stepper, 720px column, one primary "Tiếp" and Enter hint match | Readable; the current stepper segment is mint (`primary-strong` twin) | (1) The lesson staves are MiniStaff whole notes, not engraved → **Deferred** (MiniStaff item). (2) The ink "Tiếp" is weak in Đêm → **Human** |
| Settings | `key-settings.html` | Sticky section index plus section cards (Sáo, Tên nốt, Giao diện, Xưng hô, Micro, Dữ liệu) match | Readable; segmented active chips, switches (off track `outline-strong`, 3.98:1) and disabled reasons are all legible | none |
| States and errors | `key-states-errors.html` | Not-found page (centred empty state with starter shortcuts), "Ngoại tuyến" chip and toast match | Readable; the offline chip uses offpitch text on its container; the toast shadow is dark | none |

## Left for the human Đêm review (done checkpoint)

- Every `-dark` value is still `[ASSUMPTION]`. Story 35 added `on-tone` and `shadow` only.
- The ink primary button in Đêm (`inverse-surface-dark` #1F232B on #0E1014 / #14171C) loses its "single main action" weight. This is logged in `deferred-work.md`.
- `primary-tint` (the logo's wind stroke) keeps its value, as the spec decided.
- Walk the spec's manual checks with Đêm forced in Settings: the browser chrome should turn dark (meta `theme-color` #0E1014).
