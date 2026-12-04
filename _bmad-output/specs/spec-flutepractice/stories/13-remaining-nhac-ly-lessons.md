---
title: 'Remaining Nhạc lý lessons'
type: 'feature'
created: '2026-12-03'
status: 'done'
baseline_commit: 'cf5a2f57d5516fca21449e36d08e8da7e17e1db9'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md'
  - '{project-root}/_bmad-output/specs/spec-flutepractice/stories/12-nhac-ly-lesson-player-first-lesson.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Only "Mi, Fa, Sol" ships, so CAP-12's "about 10 lessons in 4 chapters" is unmet: three chapters are empty and the first-visit "Học tiếp" cannot suggest "Đọc khuông nhạc · Bài 1".

**Approach:** Add the nine remaining lessons of the EXPERIENCE.md "Nhạc lý — MVP Lesson Slice" as schema-validated JSON on the story 12 player, with vi/en prose, plus the small player extensions those lessons need (flat spelling on the staff, timed listen sounds).

| Chapter | Slug (order) | Main exercises |
|---|---|---|
| staff | `khuong-nhac-khoa-sol` (1), `mi-fa-sol` (2, exists), `ten-not-quang-tam` (3) | choose, play |
| rhythm | `not-den-not-trang` (1), `dem-phach` (2), `not-moc-don-dau-lang` (3) | tap, listen |
| keys | `dau-thang-dau-giang` (1), `tong-sao` (2) | choose, play |
| technique | `bang-bam-nua-lo` (1), `lay-luyen-vuot-rung` (2) | play, listen |

## Decisions (human, 2026-12-03)

- **Note values:** taught by text, timed listen steps and tap steps only. The MiniStaff is not extended with stems, rests or time signatures.
- **Ornaments:** láy (a short grace note via `beats`) and luyến (listen `legato: true`: notes held into the next with no gap, against detached notes) are synthesised and identified by ear. Vuốt and rung are explained in text and tested with a choose step on their description; real audio is deferred until recordings exist.
- **Teacher review:** lessons ship as normal content. The pending sáo trúc teacher review is logged in `deferred-work.md`.
- **Size:** keep the full spec (~2,200 tokens) as one goal.

## Boundaries & Constraints

**Always:**
- Each lesson: 4–8 steps, 2–5 minutes, explain steps alternating with exercises, warm second-person copy in the EXPERIENCE.md voice (no points, no "XP"), every prose key in both catalogs.
- Topics follow the "Học thêm" targets of story 14: `staff.notes` resolves to "Mi, Fa, Sol", `rhythm.counting` to "Đếm phách", `keys.tong` to "Tông sáo là gì?". Lesson 1 of the staff chapter declares `staff.basics`, not `staff.notes`.
- Every play step stays playable on every shipped 6-hole chart under one octave shift (existing content test). Every lesson keeps the mic fallback.
- `practiceSong` only names a shipped song (`trong-com`, `ly-cay-da`, `beo-dat-may-troi`).
- Schema changes are additive: "Mi, Fa, Sol" and the tap fixture stay valid unchanged; `LESSON_SCHEMA_VERSION` stays 1.

**Never:**
- No Dexie change, no new route, no `hints.json` or "Học thêm" links (story 14), no ornament grading by mic, no network-fetched or unlicensed audio, no points, badges or locking.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| First visit | no progress | "Học tiếp" suggests "Đọc khuông nhạc · Bài 1: Khuông nhạc & khóa Sol" | N/A |
| All chapters | Theory home | Every chapter lists its lessons as "Bài n"; none shows "Thêm bài học sẽ có sau" until all its lessons are done | N/A |
| Flat note | step with `spelling: "flat"`, MIDI 70 | Staff draws B with ♭; names read "Si♭" / "B♭" | N/A |
| Timed listen | `beats: [1, 2]` | Notes sound 1 beat then 2 beats at the step tempo; replay repeats it | Clicks/sound silent if samples fail; answers still work |
| Rest in a listen | `sound: [67, null, 67]` | Silence of that slot's beats | N/A |
| Luyến vs tách | listen with `legato: true` vs without | Legato notes run into each other with no gap; detached notes have a clear gap | N/A |
| Invalid new field | `beats` length ≠ `sound` length, or `null` without `beats` | Content test fails (`content.schema`) | Loader skips the file |

</frozen-after-approval>

## Code Map

- `src/content/lessons/mi-fa-sol.json` -- the content pattern to copy (step shapes, key naming `lesson.<camelSlug>.<step>.<part>`)
- `src/core/schemas/lesson-content.ts` -- `validateLesson`, `stepRules`, `lessonKeys`; add optional step `spelling: 'sharp' | 'flat'` and listen `beats` / `bpm` / `legato` (null rests allowed only with `beats`)
- `src/core/lessons/{topics,index}.ts` -- closed `TOPICS` (all needed topics exist), `stepSoundingNotes`/`stepShift` (must skip `null` rests)
- `src/ui/MiniStaff.tsx` (+ `MiniStaff.test.ts`) -- sharp-only spelling at lines ~23–37 and accidental at ~103; add flat spelling (upper letter + ♭)
- `src/core/music` naming -- note-name rendering used by option buttons; must honour the step's spelling
- `src/app/theory/lesson-audio.ts` -- `playNotes` uses a fixed `NOTE_S = 0.7`; add optional beats + bpm, rests as gaps, and `legato` (each note lasts its full slot plus a short overlap; otherwise 90% of the slot, as now)
- `src/features/theory/{ListenStep,ChooseStep,PlayStep,…}.tsx` -- pass spelling and timing through; no behaviour change otherwise
- `src/content/i18n/{vi,en}.json` -- add `lesson.<lesson>.*` keys next to `lesson.miFaSol.*`
- `src/app/content/lessons.test.ts` -- already checks validity, slug = file, topics, catalog keys, practice songs and per-chart play fit for every bundled lesson; extend, don't duplicate
- `src/content/fingering/*-6.json` -- placeholder chromatic charts; half-hole entries exist (e.g. sáo Rê 77 = `coverHalf`)

## Tasks & Acceptance

**Execution:**
- [x] `src/core/schemas/lesson-content.ts` (+ test) -- additive `spelling`, listen `beats`/`bpm` (40–200, default 80)/`legato`, `null` rests with rules -- lessons need flats and rhythm sounds
- [x] `src/core/lessons/index.ts` -- ignore rests in sounding notes and shifts
- [x] `src/ui/MiniStaff.tsx`, note naming -- flat spelling (+ tests: 70 flat → B♭ position)
- [x] `src/app/theory/lesson-audio.ts`, `features/theory` steps -- timed listen playback and spelling pass-through
- [x] `src/content/lessons/*.json` -- the nine lessons in the Intent table
- [x] `src/content/i18n/{vi,en}.json` -- all lesson prose
- [x] `src/app/content/lessons.test.ts` -- exactly 10 lessons, the order table above, chapters non-empty, topic → lesson resolution for story 14's three links, every lesson 4–8 steps
- [x] `src/features/theory/theory.test.tsx` -- first visit suggests `khuong-nhac-khoa-sol`; timed listen calls `playNotes` with beats
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- log the teacher review of all ten lessons, and real recordings for vuốt and rung

**Acceptance Criteria:**
- Given a fresh profile, when the learner opens Nhạc lý, then all four chapters show their lessons and "Học tiếp" names "Khuông nhạc & khóa Sol".
- Given the mic is denied, when the learner runs any lesson end to end, then it completes and is marked done.
- Given sáo Fa or sáo Sol, when any play step opens, then its targets keep written order and intervals.

## Implementation Notes

- Spelling: optional step `spelling` on explain/choose/play/listen. `LessonStaff` uses the step's spelling, else the learner's sharp/flat setting, for both the staff (`MiniStaffNote.spelling`, `staffPosition(midi, spelling)`, `accidentalOf`) and names (`noteNameOf` overrides `naming.accidentals`).
- Listen timing: `beats` (one per `sound` slot), `bpm` (40–200, default 80, only with `beats`), `legato`; `null` rests only with `beats`; a sound of only rests is rejected. The schedule is the pure `scheduleNotes` in `app/theory/lesson-audio.ts` (untimed slot 0.7 s; legato = full slot + 40 ms overlap; detached = 90% of the slot).
- Láy is `beats: [0.25, 2]` (La into Sol). Vuốt and rung are two choose steps on their descriptions.
- Half-hole play target is written F4 (sáo Rê: F5 = `coverHalf`); the content test asserts it.
- The test-only tap fixture still sits in the rhythm chapter in `theory.test.tsx` (order 1, sorted after `not-den-not-trang` by slug).
- Not done here: the manual phone-width run of each lesson with the mic blocked and listening to every timed listen step.

## Spec Change Log

## Review Triage Log

Review pass 1 (blind-hunter BH, edge-case-hunter EC, verification-gap VG):

| # | Finding | Verdict | Evidence / route |
|---|---------|---------|------------------|
| VG1 | `lessonAudio.playNotes` passing `timing` to `scheduleNotes` never runs in a test | low | Pre-verified gap: `lesson-audio.test.ts` tests only the pure schedule; theory tests mock `playNotes`; patch (test with mocked engine/voices) |
| VG2 / BH12 | Step `spelling` tested only on the flat choose step under the default sharp setting | low | Pre-verified gap; explain, solved listen and sharp play steps, and a flat-preferring learner untested; patch (tests) |
| EC1 | Mic wrong-note feedback names the heard note without the step's spelling | low | `PlayStep.tsx:215` `name(status.attempt.note)` while the target uses `step.spelling`; one argument; patch |
| EC2 | `scheduleNotes` gives NaN if `beats` is shorter than the sound | false | The only caller passes validated content; the schema rejects a length mismatch |
| EC3 | `scheduleNotes` with bpm ≤ 0 | false | Schema bounds bpm to 40–200; the default applies when absent |
| EC4 / BH13 | `beats` has no per-slot or total upper bound | low | Only a content typo reaches it; content is test-covered; fix adds a guard; reject |
| EC5 | Half-hole test hides a null shift behind `!` | low | `lessons.test.ts:86` `stepShift(...)!`; `m + null` coerces; patch (assert non-null) |
| EC6 / BH6 | Test claims "explanations alternating with exercises" but only counts | low | `lessons.test.ts:56-65`; "Mi, Fa, Sol" itself has 3 exercises in a row, so the rule is loose; patch (rename the test to what it checks) |
| BH1 | Tên-nốt intro sends learners to a naming option Settings doesn't have | medium | `SettingsScreen` shows only `settings.blurb` ("…sẽ có sớm"); naming lands in story 15; patch (drop the clause in vi/en) |
| BH2 | Key signatures never taught; half-hole lesson links a song with no half-hole notes | medium | All three songs are `fifths 2` (F♯, C♯); on sáo Rê F♯ is a plain cover; patch (add a key-signature explain step to `dau-thang-dau-giang`; drop `practiceSong` from `bang-bam-nua-lo` and relax the test) |
| BH3 | Rhythm listen reveal staff shows noteheads with no rest | low | Follows the human decision (staff unchanged); the why text already states the rest; fix adds branches; reject |
| BH4 | Láy step: no plain version to compare, gap before Sol, grace note too long | medium | `hearLay` plays only `[69, 67]`, not legato, 0.25 beat = 187 ms; patch (content: plain Sol, rest, then a 0.125-beat legato láy into Sol; options "Lần 1"/"Lần 2") |
| BH5 | Luyến vs tách: 75 ms gap may be inaudible; steps differ by melodic direction | medium | Detached = 90% of a 0.75 s slot; legato 67→71 vs detached 71→67; patch (content: same melody, detached with explicit rests) |
| BH7a | `dem-phach` readSig repeats the sentence just before it | low | Intro states 4/4 = 4 beats; direct content edit; patch (ask about 3/4) |
| BH7b | `hearBar` mixes pitch and accent without saying so | false | Prompt already says "Nốt cao là phách mạnh" |
| BH8 | "Rê = all 6 holes covered" checked on no chart | low | Holds on D (62+12 = 74, all closed) but untested; patch (assert in content test) |
| BH9 | Fingering prose may not match the diagram | false | `FingeringDiagram` documents hole 1 nearest the blow hole; opening from the far end raises the pitch |
| BH10 | Copy voice/gloss inconsistencies | false | "Mình" is the app's voice (`lesson.play.listening`); en glosses explain Vietnamese terms to English readers; the tap run repeats across its bars |
| BH11 | Explain/listen notes never checked for a valid octave shift | low | Per-chart test asserts non-null only for play; patch (assert for every step with sounding notes; fix content if one fails) |
| BH14 | Manual listening check not logged as deferred | low | The manual check is handed to the human at presentation; reject |

## Design Notes

Half-hole lesson: lessons fold by octaves only, so a written note is a half-hole fingering on some tông and not on others. The explain text says "Trên một số sáo, nốt này cần bịt nửa lỗ — nhìn sơ đồ bấm", and the play step's written target is a half-hole note on sáo Rê (the default chart).

Listen timing example:

```json
{ "type": "listen", "sound": [67, 67, null, 67], "beats": [1, 1, 1, 1], "bpm": 80, "notes": [67, 67, 67], … }
```

## Verification

**Commands:**
- `npm run check` -- expected: typecheck, lint, tests, build and bundle gate pass

**Manual checks:**
- Phone-width run through each new lesson once with the mic blocked; listen to every timed listen step.
