---
title: 'Tuner redesign'
type: 'feature'
created: '2026-12-15'
status: 'done'
baseline_commit: '49ad4db05aa9938bc005d9bfca4a5d85c7810714'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/key-tuner.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Tuner is still the pre-redesign single 880px column. Idle shows a grey 112px "—" and a faded card. The mic invite stacks on top of an inert tuner, and mic-denied is an error box with text steps (audit V3, P9; CAP-2).

**Approach:** Rebuild `#/tuner` per mockups/key-tuner.html (M) inside the page container:
- A header row: title, lead, the listening status pill with the level meter, and "Dừng nghe".
- A two-column grid. Left: the note card. Right: the "Thế bấm" fingering card, the "Sáo của bạn" card (tông + A4) and the keyboard hints.
- Note card states:
  - **Idle:** the listening ripple, "Thổi một nốt — mình đang nghe", a sub-line and the room-level chip.
  - **Detected:** the big note + octave, the zone chip, Hz and cents, the zoned cents meter, the 5 s pitch trail and the tip.
  - **Mic not allowed:** one invite that replaces the card.
  - **Mic denied:** a per-browser accordion with "Thử lại".

The model, frame loop, zones, hold and announcements keep their current behaviour. Only presentation changes, plus the room chip.

**Decisions (human delegated "do your best", 2026-12-15):**
- **Room chip:** two states. While no note is shown, the rAF loop takes the median RMS of the last ~2 s of unvoiced, non-air frames and compares it with `engine.config.gateRms`. Below → jade "Phòng đang yên — sẵn sàng". At or above → amber (offpitch tone) "Phòng hơi ồn — thử tăng Ngưỡng ồn", with a link to `#/settings`. The noisy-room banner stays in story 34.
- **"Không cần micro" card:** shown in the right column on mic-denied, with two links: "Nghe bài mẫu" → Library and "Học Nhạc lý" → `#/theory`. The fingering-chart link is left out (no such page).
- **Spec length:** kept as one spec (~2,800 tokens).
- **Mock vs docs:** the Design Notes choices stand (ribbon, 112px note, 5-bar meter, 20px fingering).

## Boundaries & Constraints

**Always:**
- DESIGN.md tokens only (no raw hex); both themes go through the `-dark` twins.
- Feedback is shape + word + colour together (`FEEDBACK_STYLE`, `NoteBadge`).
- Frames never reach React state (AD-3). Ripple, meter, ribbon, trail and room level are written through refs on rAF; React re-renders only on low-rate status changes.
- Live region: "La 4, cao|thấp|chuẩn", at most 1/s, unchanged.
- Space toggles listening. Keep every existing `tuner-*` test id and the `mic-denied-help` id.
- Reduced motion: no ripple animation, no marker glide.
- Strings go through `t()` in vi.json and en.json. Delete unused keys. `npm run check` passes.

**Never:**
- No change to `tuner-model.ts` thresholds, `core/pitch`, `core/scoring`, the engine, Dexie or routes.
- No feature-to-feature imports.
- No redesign below 1024px: keep the phone hero layout usable.
- No address-bar illustration.
- Don't build the noisy-room banner (story 34) or the dark sign-off (story 35).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Mic not yet allowed | engine idle | The header has no pill. The note card is replaced by one invite: ripple (static), "Cho phép micro để mình nghe {address} thổi.", privacy line, "Bật micro" (`tuner-mic-start`). No ribbon or trail is drawn. Right column stays. | Starting → "Đang mở micro…", disabled |
| Idle | running, silent | Pill "Đang nghe" + 5-bar meter. Ripple animates. h2 "Thổi một nốt — mình đang nghe" + sub-line "Giữ hơi đều hai, ba giây…". Room chip. The ribbon and the trail ("Đường cao độ sẽ hiện khi {address} thổi.") are faded. Fingering card ghost: "Chưa có nốt" + "Thổi một nốt để xem thế bấm." No "—" anywhere visible. | N/A |
| Air / 8 s silence | hint air / silence | The idle h2 is replaced by the existing air / silence line | N/A |
| Detected | La4 +12c | Note "La" at display-note with octave "4". Chip "Hơi cao ↑ +12". "443,1 Hz · +12 cent". Ribbon marker in the near zone. Trail drawing. Tip "Hơi cao một chút…". Fingering card: 20px holes, hole numbers 1–6, name toggle, register, placeholder note | Out of chart → `tuner.fingering.outOfRange` |
| Stopped | Dừng nghe / Space | Pill "Đã tạm dừng" (grey). The card shows the stopped line + "Nghe tiếp" (`tuner-stopped`) | N/A |
| needsGesture | context suspended | `tuner-resume` card in the note card slot | N/A |
| Mic denied | `mic.denied` | Pill "Micro bị chặn" (wrong tone). No Dừng nghe. h2 "Trình duyệt đang chặn micro" + intro. Accordion: detected browser first, open, tagged "Trình duyệt của bạn"; the others collapsed with their existing steps. "Thử lại" (`tuner-mic-retry`) + "Chế độ Nghe vẫn dùng được bình thường." | Other errors → `ErrorNotice` + Thử lại |
| No profile | no active flute | The "Sáo của bạn" card is disabled, with `tuner-no-profile` + "Thiết lập sáo" | Write failure → `ErrorNotice` in card |

</frozen-after-approval>

## Code Map

- `src/features/tuner/TunerScreen.tsx` -- `TunerScreen` (mic state → `micCard` branches L297-353), `TunerFingering` L67, `TunerControls` L115. Restructure into a header, a grid, `NoteCard` (state switch) and a right column. Keep the `refs`/`text`/`useTunerLoop` wiring, the `listen()` gesture rule and the Space handler.
- `src/features/tuner/use-tuner-loop.ts` -- The rAF loop that writes the ribbon, numbers, live region and trail. Extend it to write the level meter (`levelOf(frame.rms)`, `data-gated` vs `engine.config.gateRms`) and the room level through new refs. Don't touch the model.
- `src/features/tuner/tuner-model.ts` -- Read-only. The `hint` (idle/air/silence/in/sharp/flat) drives the h2 and tip.
- Reuse from `src/ui`:
  - `LevelMeter`/`levelOf`, `ListeningPill` (label + paused);
  - `BreathRibbon`, `PitchTrail`/`drawPitchTrail`;
  - `FingeringDiagram` (`size={20} numbers`), `NoteBadge`, `FEEDBACK_STYLE`;
  - `Button`, `Card`, `Notice`, icons (`MicIcon`).
  - Song's equivalent loop: `features/song/use-live-mic.ts` `useLevelMeter` (pattern only, don't import).
- `src/app/mic/MicDeniedHelp.tsx` + `browser.ts` -- Restyle as an accordion (`<details>` per browser, detected one `open` with the tag). Also used by Setup `MicStep.tsx`, Song `MicPrompt.tsx` and Theory `PlayStep.tsx`, so keep its default rendering compatible. Add an opt-in `variant="accordion"` rather than changing the others.
- `src/ui/base.css` L1359-1432 `.tuner*` -- Replace. Page container per `.library` (centred 1344, 12-col: note card spans 8, the right column 4). Add `.tuner-ripple` (3 animated rings + 2 static + 64px jade disc, 2.4s, off under reduced motion) and `.room-chip`. Header pattern as in `.library__head`/`__title`/`__lead`.
- `src/content/i18n/vi.json` L29-69 `tuner.*`, L424-437 `mic.denied.*`; `en.json` mirrors them.
- Tests: `src/features/tuner/tuner.test.tsx` (pins note/octave/chip/hint/hz/cents/a4/tongs/stopped/resume/mic flows; `tuner-note` currently reads "—" when idle, L181) and `e2e/tuner.spec.ts` (chip text `✓Chuẩn`, `.ribbon` `data-zone`, `.trail__canvas`).

## Tasks & Acceptance

**Execution:**
- [x] `src/app/mic/MicDeniedHelp.tsx` -- Add the `accordion` variant (detected browser first, open, "Trình duyệt của bạn" tag). Default unchanged.
- [x] `src/features/tuner/use-tuner-loop.ts` -- Write the meter and the room level on rAF. Reset them on cleanup.
- [x] `src/features/tuner/TunerScreen.tsx` (+ `NoteCard.tsx`, `TunerSide.tsx` if it grows past ~400 lines) -- The header, grid and state matrix above. Idle never renders the "—" glyph visibly. `tuner-note` is absent/empty when idle.
- [x] `src/ui/base.css` -- New tuner layout, ripple, room chip, note card, fingering card. Remove the dead `.tuner*` rules.
- [x] `src/content/i18n/vi.json`, `en.json` -- New strings: lead, idle h2/sub, trail empty, room chip, Chưa có nốt, Thế bấm, Sáo của bạn, A4 hint, denied h2/pill/listen-still-works, card titles, keyboard hints. Use `{address}`. Remove unused keys.
- [x] `src/features/tuner/tuner.test.tsx`, `e2e/tuner.spec.ts` -- Update the pinned tests. Add tests for:
  - idle (no "—", ripple, pill, meter written from frames);
  - the room chip state(s);
  - invite replaces the card (no ribbon/trail);
  - denied accordion order and open state;
  - stopped pill;
  - the fingering ghost vs detected 20px with numbers.

**Acceptance Criteria:**
- Given 1440×900 and a running mic, when the page shows, then the header, the note card and the right column are visible without scrolling, and nothing hugs the left edge.
- Given keyboard only, when the user tabs through the page, then the order is header actions → note card controls → fingering toggle → Sáo của bạn. Focus rings appear only on `:focus-visible`.
- Given `npm run check` and `npx playwright test`, then all pass, except the pre-existing `settings.spec.ts:99`.

## Implementation Notes

- Implemented by a subagent from this spec.
- New files:
  - `NoteCard.tsx` (the state switch: invite / idle / detected / stopped / resume / denied / other errors);
  - `TunerSide.tsx` ("Thế bấm" or "Không cần micro", "Sáo của bạn", the Space hint);
  - `tuner-text.ts`.
- `ListeningPill` gained a `blocked` state and a children slot (for the meter). `MicOffIcon` is new. `MicDeniedHelp` has `variant="accordion"`.
- Room chip: the median RMS over a 2 s window of unvoiced, non-air frames. It turns noisy when the window spans ≥ 1.5 s and the median is ≥ the gate, and goes back to quiet below 0.8 × gate. It resets to quiet when the loop stops.
- Judgement calls:
  - the zone chip adds an ↑/↓ arrow ("∿Hơi cao ↑+18");
  - no "T" shortcut hint (no such shortcut exists);
  - with no profile, A4 shows 440,0 Hz disabled;
  - the denied header carries `role="alert"` + `data-code`.
- At verification: `npm run check` passed with 1372 tests. `npx playwright test` passed 16 of 17; the one failure is the known `settings.spec.ts:99`.

## Spec Change Log

## Review Triage Log

| # | Layer | Finding | Verdict | Evidence | Route |
|---|-------|---------|---------|----------|-------|
| 1 | edge, blind | The room chip turns noisy after ~0.2 s of noise (20 frames), not over ~2 s | medium | `ROOM_MIN_FRAMES = 20` at a ~10.7 ms hop; spec: median of the last ~2 s | patch (1.5 s span rule) |
| 2 | edge | The room chip flickers when the median hovers at the gate | low | A single threshold with no hysteresis; the fix folds into #1 | patch (back to quiet below 0.8 × gate) |
| 3 | verif | The room reset across stop/resume is untested | medium | Pre-verified: no test has a noisy room across a stop | patch (test) |
| 4 | edge | The room test title says "~2 s" but flips after about 0.33 s | low | The test follows #1 | patch (test) |
| 5 | blind | The keyboard order test checks less than its title says | low | Compares DOM order only; 'Rê' is the tông tile | patch (rename) |
| 6 | blind | `mic.denied.yours` hard-codes "bạn" | low | Direct correction to `{address}` | patch |
| 7 | blind | The e2e layout check skips the right margin | low | Only `x >= 48` and the bottom are asserted | patch |
| 8 | blind | The ghost diagram is always 6 holes | false | Only 6-hole charts exist (`src/content/fingering/*-6.json`), so a 10-hole profile has no chart. 10-hole diagrams are out of scope (epic) | reject |
| 9 | edge | A profile without a chart is told "Chọn sáo" | low | Only a 10-hole profile reaches this; 10-hole is out of scope, and the fix adds a branch | reject |
| 10 | blind | The room work runs on every rAF (sort and shift) | low | About 190 numbers per frame; negligible cost | reject |
| 11 | blind | The vi kbd label says "Space" | false | Matches the existing `song.kbd.space` "Space" and the mock | reject |
| 12 | blind | Other mic errors get no "Không cần micro" card or pill | low | The matrix specifies ErrorNotice + Thử lại for other errors | reject |
| 13 | blind | Thử lại has no starting feedback | false | `listen()` clears startError; the engine goes to 'starting', so the view becomes the invite with the disabled "Đang mở micro…" | reject |
| 14 | blind | The noisy link goes to the top of Settings | low | Settings is redesigned in story 33; no anchor exists yet | reject |
| 15 | blind | `medianOf` has no direct unit test | low | Covered through the room tests; the caller guards against an empty list | reject |
| 16 | blind | The hint h2 changes text and isn't announced | low | The old hint `<p>` wasn't announced either; the live region speaks notes as the spec says | reject |
| 17 | blind | The header meter freezes if frames stall while running | low | Unlikely; it needs an engine stall with state 'running' | reject |
| 18 | blind | New controls have no focus-visible rule | false | Global `:focus-visible` rule at `base.css` L73 | reject |
| 19 | edge | startError can be shown while the engine runs | false | startError is set only from a failed start(), which leaves the engine in 'error'; same precedence as before the change | reject |

## Design Notes

Where the mock and the docs differ, the docs win (epic rule) unless the story text is explicit:
- **Cents meter:** keep the `BreathRibbon` pill with the bamboo-node marker and the ±10/±25 zones (D:636-642, D:869). The story's "cents meter with zones" is that ribbon. The mock's coloured needle is not adopted.
- **Note size:** `display-note` 112px (D:727), not 150px.
- **Level meter:** five bars (D:868), shown in the header pill and the room chip.
- **Idle copy:** "Thổi một nốt — mình đang nghe" (D:870, E:139).
- **Fingering size:** 20px holes with numbers. The story says "large drawn fingering", and the 4-column card fits the mock's 20px. This overrides D:852's 14px.
- **Tông:** choice tiles (epic: no segmented control for 7 options).
- **Grid:** 8 | 4 of the 12-column grid, instead of the mock's `1fr 392px`.

## Verification

**Commands:**
- `npm run check` -- expected: all green.
- `npx playwright test` -- expected: pass, except the known `settings.spec.ts:99`.

**Manual checks:**
- `npm run dev` at 1440×900, `#/tuner`. Check:
  - the invite;
  - idle (ripple, chip);
  - blowing a note (Chrome fake mic or a real flute);
  - Space stop/start;
  - mic denied (block it in site settings): the accordion and "Thử lại".
