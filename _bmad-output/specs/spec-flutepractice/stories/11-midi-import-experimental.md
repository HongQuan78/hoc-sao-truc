---
title: 'MIDI import (experimental)'
type: 'feature'
created: '2026-11-29'
status: 'done'
baseline_commit: '7c86bc6a6709ef224ddaed4b5cc8785f072331c4'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/specs/spec-flutepractice/SPEC.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Learners whose songs exist only as `.mid` cannot import them. CAP-4: pick the melody track, preview the quantisation, confirm or fix the guessed key and time signature, store the result as internal MusicXML marked "Thử nghiệm", warn on off-grid (live-played) MIDI, and give a clear error when no melody track exists.

**Approach:** `@tonejs/midi@2.0.28` decodes bytes in `adapters/score/midi-to-musicxml.ts` (the only file importing it) into a neutral `MidiSong` shape. Pure `core/midi` picks candidate tracks, reduces to a monophonic line, quantises, guesses key and time signature, scores off-grid-ness and writes MusicXML that the existing `parseScore` reads. The Import dialog adds MIDI steps (track → quantise → key/time) before the existing preview and range check; saving stores `source: 'midi'`.

## Decisions (human, 2026-11-29)

- **Track pick:** text info per candidate (name, instrument, note count, lowest–highest note); no audio preview.
- **Quantise preview:** grid choice (⅛, 1/16, ⅛-triplet) with live stats (notes moved, off-grid %, resulting note count); no rendered staff in the dialog.
- **Size:** keep the full spec (~1,900 tokens) as one goal.

## Boundaries & Constraints

**Always:**
- One score path (AD-5): converted MusicXML goes through the same `parseXmlTree` → `parseScore` → range check → `saveImport` as MusicXML imports; the stored string is never rewritten afterwards.
- Typed results, no throws across layers (AD-12); reuse `import.tooLarge`, `import.badFile`, `import.noMelody`; every new string in both catalogs.
- 5 MB limit and `.mid`/`.midi` accepted by picker and drop zone.
- The MIDI converter and `@tonejs/midi` load only with the lazy Import dialog (initial-JS budget, `npm run check`).

**Never:**
- No server-side or music21 conversion; no change to `parseScore`/`PARSER_VERSION`; no DB schema migration (`source: 'midi'` already exists).
- No polyphonic or multi-part output: one part, one voice.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Single melody track | 1-track on-grid .mid | Skips track pick; quantise step; key/time prefilled from file meta-events | N/A |
| Multi-track | 3 tracks incl. drums (ch 10) | Drums and empty tracks hidden; candidates listed with name, note count, range; highest-pitched-average melodic track preselected | N/A |
| Chords in track | overlapping notes | Top note kept, overlaps truncated | N/A |
| No meta key/time | file lacks events | Key guessed from pitch-class profile, time defaults 4/4; both editable | N/A |
| Off-grid | live-recorded timing (>25% onsets off grid by > ⅓ step) | Warning line shown at quantise step and preview | Save still allowed |
| No melody | only drums or zero notes | — | `import.noMelody` with MIDI-specific next step, "Chọn file khác" |
| Corrupt bytes | not a valid SMF | — | `import.badFile` |
| Saved | any MIDI | Song card shows "Thử nghiệm" chip, "Đã nhập · MIDI" origin and the warning line | N/A |

</frozen-after-approval>

## Code Map

- `src/adapters/score/read-file.ts` -- `scoreFileKind`, `SCORE_FILE_ACCEPT`, `MAX_FILE_BYTES`; add `'midi'` kind and `.mid,.midi`
- `src/adapters/score/xml-tree.ts` -- `parseXmlTree` to turn generated MusicXML into an `XmlNode`
- `src/app/library/import.ts` -- `prepareImport` → `ImportDraft`; extend to a MIDI branch returning candidates, plus a `convertMidi(choice)` that yields an `ImportDraft` with `source`
- `src/core/musicxml/parse.ts` -- `parseScore`, `ScoreMeta`, `DEFAULT_TIME_SIGNATURE`; read-only, used to validate converter output
- `src/app/stores/library-store.ts:62` -- `saveImport` hardcodes `source: 'musicxml'`; take source from input
- `src/features/library/ImportDialog.tsx` -- `Phase` union; add MIDI step phases before `preview`; `Preview` shows chip + warning when source is midi
- `src/features/library/SongCard.tsx` -- origin line `library.origin.imported`; add MIDI origin and chip
- `src/core/errors.ts` -- registry; no new codes expected
- `src/content/i18n/{vi,en}.json` -- `import.*`, `error.import.*`; update `unsupported.next`/`blurb` that say MIDI comes later
- `eslint.config.*` -- core forbids libraries; adapters may import `@tonejs/midi`

## Tasks & Acceptance

**Execution:**
- [x] `package.json` -- add `@tonejs/midi` 2.0.28 exact -- spine pin
- [x] `src/core/midi/{types,convert,key,quantise,musicxml}.ts` + `index.ts` -- `MidiSong` shape, `meloCandidates`, `monophonic`, `quantise(grid)`, `offGridRatio`, `guessKeyFifths`, `toMusicXml({notes, keyFifths, time, tempoBpm, title})` with ties across barlines and rests -- pure, testable conversion
- [x] `src/adapters/score/midi-to-musicxml.ts` -- `decodeMidi(bytes): Result<MidiSong>` wrapping `@tonejs/midi` in try/catch -- isolation of the unmaintained lib
- [x] `src/adapters/score/read-file.ts`, `src/app/library/import.ts` -- MIDI branch and conversion API -- one import entry point
- [x] `src/app/stores/library-store.ts` -- persist `source` -- marker
- [x] `src/features/library/ImportDialog.tsx`, `SongCard.tsx`, `src/ui/base.css` -- steps, chip, warning -- UX
- [x] i18n catalogs -- new keys VI/EN
- [x] Tests: `src/core/midi/midi.test.ts` (matrix rows, round trip: converted XML → `parseScore` yields expected midis/beats), `src/adapters/score/score.test.ts` (decode of a fixture built with `@tonejs/midi` writer, corrupt bytes), `src/features/library/library.test.tsx` (multi-track pick → save → card chip)

**Acceptance Criteria:**
- Given a 3-track .mid, when the learner picks the melody track and saves, then the Song screen renders a readable score whose notes match the track's quantised pitches.
- Given a saved MIDI song, when the Library loads after a reload, then its card shows the "Thử nghiệm" chip.
- Given the learner changes key or time signature at the key/time step, when saved, then the stored MusicXML carries the edited `<fifths>` and `<time>`.

## Implementation Notes

- Off-grid warning is judged against the learner's chosen grid (>25% of onsets more than ⅓ step off); onsets exactly ⅓ off (triplets on a straight grid) don't count.
- The off-grid flag is not persisted (no schema change), so every MIDI card shows the generic `library.midiWarning`.
- `vite.config.ts`: the `tone` chunk rule matched all `@tonejs/*`; `@tonejs/midi` is excluded so the Import dialog doesn't load Tone.js.
- `ErrorNotice` gained an optional `nextKey` for MIDI-specific next steps; `isMidiFileName` routes them.
- Test fixtures (`src/test-fixtures/midi/build.ts`) also import `@tonejs/midi`; its 2.0.28 writer emits a wrong key-signature byte, so the builder rewrites it. Reading is unaffected.
- `@tonejs/midi` splits tracks per channel/program for every format (`splitTracks`), so format-0 files with drums on channel 10 are handled.

## Spec Change Log

## Review Triage Log

Review pass 1 (blind-hunter BH, edge-case-hunter EC, verification-gap VG):

| # | Finding | Verdict | Evidence / route |
|---|---------|---------|------------------|
| BH1 | vi `trackHint` "Bè trống" reads as empty tracks | low | Ambiguous Vietnamese; patch |
| BH2 / VG-o1 | Corrupt .mid shows MusicXML title and next step | medium | `midiNextKey` only covers noMelody; patch |
| BH3 / EC7 | "moved" counts chord tones dropped later | low | `melodyLine` counts on raw `quantise`; patch |
| BH4 | Default ⅛ grid merges sixteenths | low | Default per Design Notes; resulting note count is shown live; reject |
| BH5 | Triplets lack `<tuplet>` brackets | maybe-false | Needs an OSMD render to judge; defer (unverified medium) |
| BH6 | Greedy splitting ignores beat grouping | maybe-false | Needs an OSMD render to judge readability; defer with BH5 |
| BH7 | C major spells B♭ as A♯ | low | Sharp table used for fifths 0; direct table fix; patch |
| BH8 | Key guess major-only | low | Relative major gives same signature; editable and labelled guessed; reject |
| BH9 | Only first tempo/time/key event | low | Per Design Notes; rare mid-song changes, fix adds branches; reject |
| BH10 | Format-0 multi-channel drums mix into melody | false | `@tonejs/midi` `splitTracks` splits by channel/program for all formats (Midi.js:72) |
| BH11 / EC5 | Back to track step wipes key/time edits | low | `leaveTrackStep` always re-prefills; patch |
| BH12 | Focus lost on step change | low | Step body replaced; patch (focus heading) |
| BH13 | `@tonejs/midi` isolation not enforced by lint | low | No restriction exists; patch |
| BH14 | Test gaps (Song render, .mid tooLarge, Back) | low | tooLarge is checked before kind (shared path); Back test added via patch; Song render → manual check |
| BH15 | Off-grid flag not stored | false | Spec forbids schema change; card wording is per EXPERIENCE.md "MIDI experimental" |
| BH16 | `nextKey` typed as string | false | `TFunction` takes `string` everywhere; i18n coverage test guards keys |
| BH17 | Blurb lists only `.mid` | low | Direct text fix; patch. Test-comment placement and empty notes: reject / notes filled |
| VG1 | Non-preselected track pick untested | medium | Flow test ends on preselected track with a file key; patch |
| VG2 | No bundle check keeps `@tonejs/midi` lazy and out of tone chunk | medium | check-bundle has no such check; patch |
| VG3 | Flat-key decode untested | low | Only `D` asserted; patch |
| VG4 | MusicXML source/marker untested | low | No assertion on `source`; patch |
| EC1 | Huge tick builds a giant MusicXML string | medium | `toMusicXml` loops over `ceil(lastEnd/barLength)` bars; patch (bar cap) |
| EC2 | Absurd tempo accepted | low | No range check in `decodeMidi`; patch |
| EC3 | `keySignatures` unsorted | low | Header.js sorts tempos and time signatures only; patch |
| EC4 | 33/8 silently written as 4/4 | low | Rare; reject |
| EC6 | Stale convert error after Back | low | `error` not cleared on step change; patch |
| EC8 | Zero-track SMF shows badFile not noMelody | low | Rare and still a clear error; reject |
| EC9 | midi < 12 writes octave −1 | low | Unrealistic for a melody track; reject |
| EC10 | Title ".mid" for a file named ".mid" | low | Unlikely; reject |

## Design Notes

Key guess: Krumhansl–Schmuckler major profile correlation over duration-weighted pitch classes, mapped to fifths −7..7 (prefer fewer accidentals on ties). Time signature: first SMF time-signature event, else 4/4. Tempo: first tempo event, else `DEFAULT_TEMPO_BPM`. Quantise default ⅛ note; durations snap to at least one step. Pickups are not inferred (bar 1 starts at tick 0, leading rest kept).

## Verification

**Commands:**
- `npm run check` -- expected: typecheck, lint, tests, build and bundle gate pass
