---
title: 'Sheet view with note names and fingering diagrams'
type: 'feature'
created: '2026-11-22'
status: 'done'
route: 'dispatch'
baseline_commit: '95b9da009bc3b710e817c1e7c231022514c18059'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture/architecture-FlutePractice-2026-11-17/ARCHITECTURE-SPINE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `#/song/:id` is a placeholder. A learner can't see a song's staff, and later stories (playback cursor, Wait-mode colouring) have no renderer or NoteKey mapping to project onto (CAP-6, AD-13).

**Approach:**
- A pure `core/musicxml` render-copy builder takes the stored score's `XmlNode`, rewrites it to sounding pitch (`<transpose>` + `Score.transpose`), adds `<lyric>` lines to the melody notes, and serialises it back to a string. The stored `musicXml` is never touched.
- `adapters/score/osmd-renderer` wraps OpenSheetMusicDisplay 2.3.1 (lazy chunk) with `render`, `keyAt(graphicalNote)`, `elementFor(key)` and `dispose`.
- `app/sheet` joins them, building the labels from `naming()` + `t()` and the active profile's chart.
- The Song screen shows the title, the sheet canvas and a "Tên nốt" control row. The row writes `Settings.naming`, and the sheet re-renders without a reload.

## Decisions (human, 2026-11-22)

- **Inline fingering diagram:** a lyric line of hole glyphs, `●` closed, `○` open and `◐` half, with hole 1 (nearest the blow hole) first. This keeps AD-5's lyrics-only rule. `ui/FingeringDiagram` is not used on the sheet.
- **Zoom:** deferred to story 7 with the other sheet-canvas interactions.
- **Scope:** keep the full spec as one story (about 2,800 tokens, accepted).

## Boundaries & Constraints

**Always:**
- **Sounding pitch:**
  - Every pitch in the render copy is written + `<transpose>` chromatic + 12·octave-change + `Score.transpose`, and the `<transpose>` elements are removed.
  - When the total shift ≠ 0, `<key><fifths>` moves by the shift (normalised to −6..+6). Respelling uses sharps for fifths ≥ 0 and flats otherwise.
  - With no shift, the pitches are left byte-for-byte as written.
- **Labels:**
  - Only melody notes get lyrics (the notes `parseScore` keeps: part 1, voice 1, top of a chord, the first note of a tie). Other voices, lower chord notes, tie continuations, grace notes and rests get none.
  - Lyric lines are in this order, each only when enabled:
    1. the name, via `naming()` (style ≠ off);
    2. the fingering diagram (`holeDiagram`);
    3. the fingering name (`fingeringNames`).
  - A midi outside the chart gets "—" on the diagram and fingering-name lines.
  - Existing `<lyric>` elements in the render copy are removed first.
- **Naming setting:** `NamingSettings.style` gains `'off'`. The control is a segmented "Đô Rê Mi · C D E · Tắt" plus toggles for "Thế bấm" (diagram) and "Tên thế bấm". All of them write through `useSettingsStore.update`, which keeps `Settings` the only owner (AD-4). Tuner and other `naming()` callers treat `'off'` as `'solfege'`.
- **NoteKey mapping (AD-13):**
  - `keyAt` is computed from the OSMD source measure index and the entry timestamp in quarter beats, never from array order.
  - A tie continuation maps to the key of its tie start. A lower chord note maps to its chord's key. Voice ≠ 1, grace notes and rests map to `null`.
  - A source measure visited on several passes returns its pass-0 key, and `elementFor` ignores the pass.
- **Golden fixtures:** for every fixture in `test-fixtures/musicxml/golden.ts`, the set of `measureIndex:beatInMeasure` from `keyAt` over the OSMD-loaded sheet equals the golden rows with the pass dropped.
- **Rendering:**
  - The title is not drawn by OSMD, and auto-resize is on.
  - Staff and lyric colours come from the theme tokens (`staff-ink`, `on-surface`), re-read on theme change.
  - The canvas is a `surface-raised` card capped at `sheet-max-width`.
  - The sheet group has an `aria-label`.
- **Errors (AD-12):** new `ErrorCode` `sheet.render` with vi/en `.title`/`.next`. An unknown id shows a "Không tìm thấy bài" state with a link back to the Library. Nothing throws across layers.
- **Layers and bundle:**
  - `opensheetmusicdisplay@2.3.1` is pinned exactly and imported only in `adapters/score/osmd-renderer.ts`. It is dynamically imported so it stays out of the initial JS, which must remain ≤ 250 KB gzip.
  - Any OSMD inert URLs are added to `INERT_URL_PREFIXES` by exact prefix only.
  - Every string goes through `t()`. Targets ≥ 44px.

**Never:**
- No cursor, playback, tap-to-jump, A–B loop or note colouring (stories 7–8).
- No Settings screen work beyond the Song control row (story 15).
- No Dexie version bump. No change to `Score`, `ExpectedNote`, `PARSER_VERSION` or the NoteKey format.
- No stored or persisted render copy. No cross-origin fetches.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Starter song | `#/song/starter:trong-com`, defaults | Staff with "Rê/Mi/…" under every melody note, diagrams shown | N/A |
| Transposed import | `Score.transpose = 2` | Staff, key signature and labels all 2 semitones up vs the file | N/A |
| Toggle style | Đô Rê Mi → C D E → Tắt | Labels change, then the name line disappears; no reload; persists after reload | `update` failure → recorded error, previous render kept |
| Toggle diagram | Thế bấm off | Diagram line disappears | N/A |
| Unknown id | `#/song/nope` | "Không tìm thấy bài" + back to Library | N/A |
| OSMD fails | Malformed stored XML / OSMD throws | Error card `sheet.render` with "Về thư viện" | No throw |
| Repeat score | Volta fixture | Each drawn note labelled once; `keyAt` gives the pass-0 key | N/A |

</frozen-after-approval>

## Code Map

- `src/core/musicxml/{xml-node.ts,parse.ts,index.ts}` -- `XmlNode` + helpers (`child`, `childrenNamed`, `el`…), `parseScore`, `noteKeyOf` (beat rounded 1e-6), unroll. Add `render-copy.ts` (`buildRenderCopy(root, {shift, labelFor})`, `serializeXml`) here; reuse the parser's melody-selection rules instead of duplicating them where possible. Nothing in core serialises XML yet.
- `src/core/music/index.ts` -- `naming(midi, settings, chart)` → `NoteNameToken` (with `.fingering`), `fingeringFor`, `fingeringNameOf`. Map `'off'` → solfege keys here.
- `src/core/schemas/settings.ts` -- `NamingSettings.style` `oneOf('solfege','letter')`: add `'off'`. The other fields (`octaveNumbers`, `accidentals`, `fingeringNames`, `holeDiagram`) stay unchanged.
- `src/core/errors.ts` + `src/content/i18n/{vi,en}.json` -- add `sheet.render`, `song.*` and naming-control strings. `i18n.test.ts` enforces parity.
- `src/test-fixtures/musicxml/golden.ts` -- `FIXTURES`, `GOLDEN` (rows `[noteKey, midi, startBeat, durationBeat, measureLabel]`), `xmlToNode`. Reuse unchanged.
- `src/adapters/score/xml-tree.ts` -- `parseXmlTree(text)` (DOMParser → `XmlNode`). Add `osmd-renderer.ts` beside it.
- `src/app/stores/library-store.ts` -- `scores` (find by id; starters are `starter:<slug>`), `loaded`. `settings-store.ts` -- `useSettingsStore(s => s.settings.naming)`, `update({naming: {...naming, x}})` (shallow merge). `profile-store.ts` -- `useActiveProfile()`. `app/content/fingering.ts` -- `loadChart(tong, holes)`.
- `src/features/song/SongScreen.tsx` -- placeholder to replace (already lazy in `App.tsx`, `hideNav`). Features may not import adapters, so go through `app/sheet`.
- `vite.config.ts` -- the `osmd` codeSplitting group already exists, and `**/*.js` precache covers it (5 MB per file cap). `scripts/check-bundle.mjs` -- `INERT_URL_PREFIXES`.
- Tests run on jsdom with no canvas: OSMD `load()` (model only) should work, but `render()` can't lay out. Mapping tests use the loaded model, and render is mocked at the adapter boundary in screen tests.

## Tasks & Acceptance

**Execution:**
- [x] `package.json` -- add `opensheetmusicdisplay@2.3.1` exact.
- [x] `src/core/schemas/settings.ts`, `src/core/music/index.ts` (+ tests) -- `'off'` style, solfege fallback.
- [x] `src/core/errors.ts`, `src/content/i18n/{vi,en}.json` -- `sheet.render`, Song screen and control strings.
- [x] `src/core/musicxml/render-copy.ts` + `render-copy.test.ts` -- sounding-pitch rewrite, key shift and respelling, lyric injection for melody notes only, removal of existing lyrics, serialise. Test on golden fixtures (transpose, chords, ties, two-voices).
- [x] `src/adapters/score/osmd-renderer.ts` + `osmd-renderer.test.ts` -- lazy OSMD load/render/dispose, theme colours, `keyAt`/`elementFor`, golden mapping test over every fixture.
- [x] `src/app/sheet/{render-copy.ts,use-sheet.ts,index.ts}` + test -- build labels from settings, chart and `t()`. Mount/re-render/dispose on score, naming, profile or theme change. Return `Result`.
- [x] `src/features/song/{SongScreen,SheetCanvas,NamingControls}.tsx` + tests -- loading, not-found, error and loaded states, and the control row writing settings.
- [x] `scripts/check-bundle.mjs` -- inert OSMD URLs only if the gate flags them.

**Acceptance Criteria:**
- Given a loaded song, when a naming control changes, then the sheet re-renders with the new labels without a reload, and the choice survives an app reload.
- Given any golden fixture, when the renderer mapping runs, then its pass-less key set equals the parser's.
- Given `npm run check`, then typecheck, lint (boundaries, no-literals), tests and the bundle budgets pass, with OSMD in a lazy chunk.

## Implementation Notes

- `core/musicxml/parse.ts` now keeps the source `<note>` on each raw event and exports `melodySources(root)`, so the render copy labels exactly the notes `parseScore` keeps (no duplicated selection rules). ExpectedNote output and `PARSER_VERSION` are unchanged.
- The render copy also pads shorter parts with empty measures: OSMD stops at the shortest part (the two-voices fixture lost bar 2 without it).
- Key shift normalises to −5..+6 (a 6-fifths shift is spelt with sharps). When the total shift ≠ 0, written `<accidental>` elements are dropped and OSMD derives them from the new key.
- Without an active profile there is no chart, so the diagram and fingering-name lines show "—".
- The adapter tests stub `HTMLCanvasElement.getContext` (OSMD measures lyric text while loading); with that stub, full `render()` works in jsdom and `elementFor` is tested too.
- `scripts/check-bundle.mjs`: two OSMD inert URLs added (JSZip error text, VexFlow warning text).
- Known limit: at phone width (~390px) with hole diagrams on, a measure of four eighth notes can't fit its diagrams and they overlap. Fixing it needs zoom or a narrower lyric font (story 7).

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter, edge-case-hunter, verification-gap), 2026-11-22.

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | Theme change → re-render untested (verif-gap) | medium | Pre-verified: no test changes `data-theme` after mount; only `expect.any(String)` on colours. | patch |
| 2 | Profile change → re-render untested (verif-gap; blind also lists language) | medium | Pre-verified: one profile in `beforeEach`, never switched. | patch |
| 3 | `elementFor` index goes stale after OSMD `autoResize` redraw | medium | `index` is cleared only in `draw()`. autoResize redraws the SVG, so cached groups detach. Story 7 cursor/colouring will hit it (blind + edge). | patch |
| 4 | Index built while a queued draw awaits `load` survives the new render | low | `index = null` runs before `load`, and `elementFor` during load rebuilds from the old sheet. Same root cause as #3. | patch (#3) |
| 5 | Fast taps on naming controls lose an update; double toggle writes the same value | medium | `update` is not optimistic. Each click spreads the `naming` it read before the previous write resolved, and toggles use the render-closure value (blind + edge). | patch |
| 6 | `elementFor` for a chord may return the lower note | maybe-false | OSMD draws a chord as one VexFlow StaveNote group, so all notes likely share one element. Would settle by comparing `getSVGGElement` across a chord's notes. Low if true. | reject |
| 7 | Tie across volta endings: OSMD links it but the parser starts a new note | low | Real but rare; the fix mirrors the parser's contiguity check (added branches). | reject |
| 8 | Measure no pass visits still gets a key | low | Malformed volta numbering only. Guard adds complexity. | reject |
| 9 | Mid-score `<transpose>` change without `<key>` keeps the stale key shift | low | Confirmed in `toSounding`. Rare in practice; the fix adds branches. | reject |
| 10 | Fifths +6 spells pc 5 as F, not E♯ | low | Correct pitch, odd spelling with a natural sign. Moving the boundary only moves the issue to C♭. | reject |
| 11 | Octave-only shift respells and drops courtesy accidentals | low | Pitch correct, cosmetic. Needs a new branch. | reject |
| 12 | −5..+6 instead of −6..+6 | false | −5..+6 is inside −6..+6, and ±6 are the same circle position. Fixing it would edit the spec. | reject |
| 13 | Padded measures numbered by position and bare | low | Only non-melody parts get padded; their numbers and labels are never used. | reject |
| 14 | Golden mapping test calls `keyOfSourceNote`, not `keyAt` on drawn notes | low | `keyAt` is a thin wrapper, but drawn `GraphicalNote`s are untested and the fake-canvas render makes a check cheap. | patch |
| 15 | OSMD tests don't dispose instances | false | `loadModel` uses `autoResize: false`, so no listeners are left. | reject |
| 16 | Segmented control uses `aria-pressed` instead of radios | low | Same `.choice` + `aria-pressed` pattern as ImportDialog and FluteStep. | reject |
| 17 | `song.id` key now unused by the UI | low | Still used by `i18n.test.ts` and the router test as a param example. Harmless. | reject |
| 18 | `serializeXml` orders mixed content wrongly | low | MusicXML has no meaningful mixed content, and the tree builder drops comments. | reject |
| 19 | Theme observer misses non-attribute token changes; `currentColor` fallback | low | Themes only switch through `data-theme`. | reject |
| 20 | Raw px in `.song__missing` / `.sheet__canvas` | low | Cosmetic; matches other raw values in base.css. | reject |
| 21 | Phone-width diagram overlap not tracked | medium | Real at about 390px with defaults. It follows from the human's zoom deferral; tracked in deferred-work with zoom. | defer |
| 22 | i18n `{address}` only in vi strings | false | `translate` fills it from Settings; en simply doesn't use it. | reject |

## Design Notes

Render-copy example: a melody note D5 in a score with `<transpose><chromatic>0` and `Score.transpose = 2`, defaults (solfege, diagram on). It becomes `<pitch><step>E</step><octave>5</octave></pitch>`, with `<lyric number="1"><text>Mi</text></lyric><lyric number="2"><text>●●●●●○</text></lyric>` , and the key fifths go from 2 to 4. `labelFor` gets `{measureIndex, beatInMeasure, midi}` and returns the line texts. It lives in core and stays string-agnostic, because `app/sheet` supplies the translated text.

## Verification

**Commands:**
- `npm run check` -- expected: all steps pass.
- `npx vitest run src/core/musicxml src/adapters/score src/features/song` -- expected: render-copy, golden mapping and screen tests green.

**Manual checks:**
- `npm run dev`: open a starter song, switch Đô Rê Mi → C D E → Tắt, toggle Thế bấm, reload, and check the choices persist. Switch to the Đêm theme and check the staff stays readable. Open a transposed import and check that the key signature moved.
