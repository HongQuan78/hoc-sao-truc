# Deferred Work

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/1-app-shell-tooling-ci-offline-pwa.md`
  summary: Decide and test what an older build does when IndexedDB holds a newer schema. Dexie 4 opens the newer database as-is, and the strict settings validation means a later write could overwrite a newer record.
  evidence: The db test "never throws when the stored DB is newer" accepts either outcome, so this is not yet verified either way. Settle it by fixing the contract (a storage.version prompt, or read-only mode) when the first version(2) lands.
  resolved: story 20 (`openDb` refuses a database newer than `SCHEMA_VERSION` with the `storage.version` reload notice, no read or write; no read-only mode). Version 2 adds a SongPref table instead of Score/Settings fields, so a v1 build on a v2 database still validates every row.

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/2-audio-engine-pitch-detection-harness.md`
  summary: Add a test that the exported engine follows a non-default Settings.noiseGateRms through the config bridge.
  evidence: The only bridge test uses a stub engine. Nothing can change the gate until the settings story, so add the test there.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/2-audio-engine-pitch-detection-harness.md`
  summary: Check that tones below acceptHz.min, such as 50/60/100 Hz hum with harmonics, give hz null and are not reported an octave up.
  evidence: maybe-false, medium if true. maxLag is sized to acceptHz.min. Settle with a harmonic-rich 60 Hz and 100 Hz test in mcleod.test.ts.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/2-audio-engine-pitch-detection-harness.md`
  summary: Check the audio-thread cost of the O(N·maxLag) NSDF on low-end phones and the iPad. Move to FFT autocorrelation if there are dropouts.
  evidence: maybe-false, medium if true. About 755k multiply-adds every fourth render quantum. Settle at the human checkpoint on real devices, or with a benchmark.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/2-audio-engine-pitch-detection-harness.md`
  summary: Check whether a mic DC offset keeps the NSDF positive and suppresses detection. The fix would be subtracting the window mean.
  evidence: maybe-false, medium if true. Settle with a test adding a DC offset to a flute-like tone.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/5-musicxml-import-library-range-check.md`
  summary: Let learners hide starter songs in the Library (EXPERIENCE says starters "can't be deleted, only hidden").
  evidence: The human chose delete-for-imports only in story 5. Hiding needs a Settings field and a Dexie version(2) migration with its test.
  resolved: story 20 ("Ẩn" on starter cards and a "Bài mẫu đã ẩn ({n})" disclosure with "Hiện lại"). The flag lives in the new SongPref table (Dexie version 2), not in a Settings field.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/5-musicxml-import-library-range-check.md`
  summary: Decide what happens to a stored `starter:<slug>` Score whose slug no longer ships in content (currently hidden from the Library and kept forever with its cache and history).
  evidence: low. `splitLibrary` drops starter rows not in the loaded starters map. It only matters once a later build removes or renames a starter.
  resolved: story 20 (a stored starter whose slug no longer ships is listed with the learner's songs as "Bài mẫu cũ", playable, with its history, and deletable with its cache, history and SongPref).
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/5-musicxml-import-library-range-check.md`
  summary: Prove the `.mxl` inflate cap holds for an archive that under-declares `originalSize`. fflate truncates silently without a CRC check.
  evidence: maybe-false, medium if true. Settle with a fixture whose central directory is patched to a small size, asserting `import.badFile` and bounded memory.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/5-musicxml-import-library-range-check.md`
  summary: Test the soft fallbacks in the library store (`saveImport` keeps the Score when the ExpectedNote write fails; `expectedNotes` returns rebuilt rows when caching fails).
  evidence: low. The trigger is narrow (IDB quota or write errors). Pin it when story 6+ first consumes `expectedNotes`.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/6-sheet-view-note-names-fingering.md`
  summary: Sheet zoom (pinch and Ctrl+scroll, per the EXPERIENCE sheet canvas row), to be added with the story 7 sheet interactions.
  evidence: The human chose to defer zoom from story 6 on 2026-11-22.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/6-sheet-view-note-names-fingering.md`
  summary: At phone width (about 390px) with the default hole-diagram line on, the diagrams overlap in tight bars such as four eighth notes. Fix with story 7 zoom or a smaller diagram lyric font.
  evidence: Seen in the story 6 Playwright check. Raising OSMD's lyric stretch didn't help. The default settings show diagrams, so most phone users will see it.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/7-playback-cursor-tempo-metronome-ab-loop.md`
  summary: Remember the playback tempo per song (EXPERIENCE tempo stepper row), with a Score field and a Dexie version(2) migration.
  evidence: The human chose session-only tempo in story 7 on 2026-11-22 to avoid the first irreversible schema step there.
  resolved: story 20 (the tempo is saved per song in the new SongPref table, Dexie version 2, instead of a Score field; restored on load, one trailing write per burst, flushed on leave).
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/7-playback-cursor-tempo-metronome-ab-loop.md`
  summary: Sheet gestures (pinch and Ctrl+scroll zoom, drag across bars to set an A–B loop with draggable handles) and the phone-width diagram overlap.
  evidence: The human deferred them again in story 7 on 2026-11-22. Loops are set with the A–B button and L only.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/7-playback-cursor-tempo-metronome-ab-loop.md`
  summary: Honour tempo changes inside a song (later `<sound tempo>` / `<metronome>` marks) in the parser and the transport's beat→time mapping.
  evidence: `core/musicxml/parse.ts` reads only the first `<sound tempo>` (story 5). Story 7 playback now plays the whole song at one bpm, so songs with a tempo change play at the wrong speed after it.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/10-tempo-mode-latency-calibration.md`
  summary: Latency calibration (CAP-13): a Settings "Độ trễ" card showing the offsets, a tap-along calibration (4 lead-in + 8 clicks at 100 BPM; tapOffsetMs = median tap lag; micOffsetMs = tapOffsetMs + engine input latency, the human's option A of 2026-11-29; fewer than 6 taps or a spread of 60 ms or more → try again), a reset, and the once-only "Có vẻ âm thanh bị trễ. Hiệu chỉnh độ trễ?" suggestion after a Theo nhịp run (median onsetMs ≥ 60 ms over ≥ 8 onsets).
  evidence: Split from story 10 on 2026-11-29 (spec about 2,700 tokens). Tempo mode ships first with the default mic offset (outputLatency + baseLatency).
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/11-midi-import-experimental.md`
  summary: Engraving quality of MIDI-converted MusicXML — add `<tuplet>` start/stop brackets for triplet groups and split notes along beat/compound-meter boundaries instead of greedy longest-value-first.
  evidence: Unverified (medium if true). `core/midi/musicxml.ts` writes `<time-modification>` without `<tuplet>` and `pieces()` ignores beat position; settle by importing a syncopated and a triplet MIDI and inspecting the OSMD render on the Song screen.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/12-nhac-ly-lesson-player-first-lesson.md`
  summary: lesson-audio may keep dead voices and an old clock if the engine replaces its AudioContext after the lesson lease is released.
  evidence: maybe-false (review pass 2, BH2-7); settle by checking whether `engine.startOutput` ever creates a new AudioContext after the first.
  resolved: story 18 (`lesson-audio` tracks the context its voices were built on and rebuilds them on a new one). The engine's `ensureContext` only creates a new AudioContext after the old one is `closed`, and no app code closes it, so the fix is defensive.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/12-nhac-ly-lesson-player-first-lesson.md`
  summary: `src/App.test.tsx` "a song deep link hides the nav…" times out about 1 in 3 full-suite runs (lazy Song screen still "Đang tải…").
  evidence: maybe-false whether story 12's larger suite causes it; settle by running the baseline (1bad7f8) suite several times.
  resolved: story 18 (the cold lazy Song chunk import outlasted findByRole's 1 s; the test now warms it in beforeAll and waits up to 5 s).
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/13-remaining-nhac-ly-lessons.md`
  summary: A sáo trúc teacher reviews all ten Nhạc lý lessons (titles, prose in vi and en, exercise choices, the half-hole and ornament explanations) and the lesson slice in EXPERIENCE.md.
  evidence: The human chose on 2026-12-03 to ship the lessons as normal content and log the pending review here (EXPERIENCE.md Open Questions: "Who writes and reviews the Nhạc lý lesson content").
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/13-remaining-nhac-ly-lessons.md`
  summary: Real, licensed recordings of vuốt (slide) and rung (vibrato) for the "Láy, luyến, vuốt, rung" lesson, turning its two description-based choose steps into Nghe & nhận steps.
  evidence: The human deferred real audio on 2026-12-03 until recordings exist; láy and luyến are synthesised from the flute samples, vuốt and rung are explained in text only.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/15-remaining-settings.md`
  summary: Large text and the stored theme flash on reload. The first paint uses the default ramp and theme, then switches once IndexedDB hydrates the stored Settings.
  evidence: medium. `main.tsx` calls `applyTheme` before `bootStorage` resolves, so it sees DEFAULT_SETTINGS, and `applyLargeText` runs in an effect after hydration. The theme half predates story 15. A fix needs a synchronous mirror (e.g. localStorage of theme and largeText read in `index.html`) or a render gate until settings load.
  resolved: story 18 (a localStorage paint hint of theme and largeText, applied before first paint by `public/theme-boot.js`).
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/16-end-to-end-success-signal-check.md`
  summary: JSON export and import of the library (imported songs) and practice history, as a backup and a way to move data between browsers or devices.
  evidence: The human kept it out of the MVP on 2026-12-04 ("do your best"). Target platforms are desktop and Android Chrome, which evict IndexedDB only under storage pressure, and the app already requests persistent storage. Revisit if iOS/Safari becomes a target (7-day eviction for non-installed sites) or when accounts and sync are planned.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/17-latency-calibration.md`
  summary: Test the Độ trễ card's "Tự động ({n} ms)" text (`defaultMicOffsetMs`, outputLatency + baseLatency rounded) with known engine timing, or tighten the e2e regex.
  evidence: medium (review pass 1, verification-gap). jsdom has no engine timing, so only bare "Tự động" is asserted; the e2e check accepts any suffix.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/17-latency-calibration.md`
  summary: Check whether a calibration started from Settings gets the mic track's latency in `inputLatencyS`, or only baseLatency because the mic is not open.
  evidence: maybe-false, medium if true. `engine.ts` adds `track.getSettings().latency` only when a track exists. Settle at the real-device calibration by logging `engine.timing()` during a Settings run with and without the mic opened first.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/19-pitch-engine-hardening.md`
  summary: Run the "Đo hiệu năng" benchmark on `#/dev/pitch` on a low-end Android phone in Chrome (iOS/iPad is no longer a target) and report p95 and the verdict while listening for gaps. Move to FFT autocorrelation if the verdict is "at risk" or the audio has gaps.
  evidence: maybe-false, medium if true. Story 19 shipped the benchmark; only real devices settle the audio-thread cost. The main-thread time is a proxy for the worklet.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/19-pitch-engine-hardening.md`
  summary: Check that mains hum (50/60/100 Hz with harmonics) mixed under a played flute note still gives the right note within 5 cents, not a lower clarity (missed note) or an octave error.
  evidence: maybe-false, medium if true (review pass 1, BH8). Story 19 tests hum alone. Settle with a C4–C7 flute-like tone plus hum at 10–30 % of its level in mcleod.test.ts.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/22-sheet-zoom-drag-to-loop-and-phone-diagram-overlap.md`
  summary: Reuse the last fitted page width in the renderer's overlap fit, so a phone does not redraw the sheet 2–5 times on every zoom, settings change and resize.
  evidence: medium (review pass 1, #10). `fittedRender` resets `container.style.width` and re-fits from the container width on every drawing; cost on a slow phone with a long song is not measured.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/22-sheet-zoom-drag-to-loop-and-phone-diagram-overlap.md`
  summary: Check the touch paths on a real Android phone and the iPad: long-press-then-drag loop, pinch zoom (page zoom must not trigger), handle drag, and whether a long-press release still taps.
  evidence: medium (review pass 1, #11, #25). Unit tests fake PointerEvents with MouseEvents and the e2e covers mouse only, so `touch-action`, browser scroll takeover and click-after-long-press are unverified.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/24-gio-truc-rebrand-and-direction-c-design-tokens.md`
  summary: Add a test that `scripts/gen-icons.mjs` reproduces the committed `public/icons/*.png` bytes, and that the maskable motif stays inside the 80% safe circle.
  evidence: low. No test ties the PNGs to their generator; editing the script without running `npm run icons` would go unnoticed. The fix needs `gen-icons.mjs` to export its render function.
- source_spec: `_bmad-output/specs/spec-flutepractice/stories/26-welcome-and-first-run-setup-redesign.md`
  summary: Announce the setup step 3 success to screen readers by keeping one polite live region mounted across the listening and success states and putting the success sentence in it.
  evidence: medium (review pass 1, #12, #24). Pre-existing: both before and after story 26 the `role=status` region unmounts when the result arrives and the success markup is not live, so a screen-reader user hears nothing when the first note is recognised.

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/27-library-and-import-redesign-with-multi-part-musicxml-picker.md`
  summary: Library "Bắt đầu ở đây" badge on the easiest starter plus the strip linking to Máy đo nốt and Nhạc lý · Bài 1, shown until the first saved practice run (EXPERIENCE.md).
  evidence: Not in story 27's stories.yaml description; the human chose to defer it at the story 27 spec checkpoint.

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/27-library-and-import-redesign-with-multi-part-musicxml-picker.md`
  summary: Multi-part MusicXML import parses every part several times up front (listParts, parseScore per part with a full tempoMap, keepOnlyPart and serialisation per part), roughly quadratic in the part count.
  evidence: maybe-false, medium if true (unverified). Settle by timing prepareImport on a ~5 MB orchestral file with 15+ parts; if the dialog stalls, reuse listParts' notes and run keepOnlyPart/serialise only for the part being saved.

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/28-sheet-engraving-to-musescore-grade.md`
  summary: Feedback captions under the labels have no collision handling, so neighbouring captions ("Phô +22c", "Sai · Mi") may overlap on dense bars.
  evidence: maybe-false, would be medium. Captions are absolutely placed at each notehead centre with no spacing reserved. Settle it by rendering a 16th-note MIDI import in Chờ with several off-pitch/wrong notes in a row at zoom 1.

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/30-results-sheet-and-vi-sao-redesign.md`
  summary: Live listening card in the Chờ "Đang nghe" panel callout — heard note in red ("Mình nghe Mi"), target note, ringed target fingering and the "Bạn thổi Mi, bài cần Fa♯" message (mock key-song-wait-results.html M:138-144, M:255-259).
  evidence: Story 29 deferred it to story 30, but story 30's text covers only Results and "Vì sao?"; the human chose to defer it on 2026-12-15.

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/30-results-sheet-and-vi-sao-redesign.md`
  summary: Carry the finished pass's per-note rows and snapshot (tempoPct, scoring) in `RunSummary` so Results after an A–B loop pass shows bar thumbnails, detail lines and the tempo tag instead of the counts-only fallback.
  evidence: wait-session/timed-session `newRun` replaces store results/noteKeys/snapshot before the loop-pass Results open on stop; story 30 guards by runId and falls back to counts only (triage #1).

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/32-nhac-ly-home-and-lesson-redesign.md`
  summary: Add tests for the lesson footer key hints (`lesson-hints`) and for the play/listen/tap "Tiếp" disabled reasons (`lesson-next-reason`).
  evidence: Story 32 review (verification-gap): no test asserts the hint text per step type or the non-choose reasons, so a wrong count or a wrong reason key would ship unnoticed.

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/33-settings-redesign-with-data-and-about.md`
  summary: Large text scales the body from 14px to 20px (≈1.43×) instead of 125%, because the large-text token ramp sets `--type-body-md-size: 20px` from the old 16px base.
  evidence: Found while repairing `e2e/settings.spec.ts:99` in story 33; DESIGN/EXPERIENCE say "Chữ lớn" is 125%. Pre-existing token issue, untouched by story 33; the e2e now only asserts "larger than before".

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/35-dark-theme-for-direction-c-and-redesign-sign-off.md`
  summary: Library card previews, the import preview, the Nhạc lý hero and the lesson staves are still the `MiniStaff` whole-note strip (first ~8 noteheads, no key or time signature, stems, beams or barlines), while key-library.html and key-lesson.html show them engraved to the one sheet standard (DESIGN.md → Sheet engraving standard).
  evidence: Story 35 sign-off (library row). Story 27 used MiniStaff "until story 28 replaces them"; story 28 kept other staves out of scope, so the replacement was never scheduled. Structural (a new engraving path for small previews).

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/35-dark-theme-for-direction-c-and-redesign-sign-off.md`
  summary: In Đêm the ink `button-primary` (`inverse-surface-dark` #1F232B) sits about 1.2:1 from the dark surfaces, so the one main action (Results "Luyện lại ô khó", Lesson "Tiếp", Welcome "Bắt đầu", "Nhập bài") reads like a secondary button.
  evidence: Story 35 sign-off captures (`test-results/signoff/*--dem.png`). Not a WCAG failure (the label is 15:1 on its fill), so the "values move only when contrast fails" rule kept it. Decide at the human Đêm review: a lighter ink twin, or a jade/inverted primary in Đêm.

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/35-dark-theme-for-direction-c-and-redesign-sign-off.md`
  summary: The A/B loop-flag letters (`.sheet__handle`, white 10.5px/700 on `primary` #0F9D6B) are text at about 3.5:1, below AA 4.5:1, in both themes; the contrast gate only lists `on-primary` on `primary` as a 3:1 icon pair.
  evidence: Story 35 edge-case review (base.css `.sheet__handle` color on-primary, flag fill primary; DESIGN.md loop-region "white 10.5px/700 letter"). Pre-existing since story 28. Fix options: a `primary-strong` flag fill, or larger letters (≥ 18.66px bold), or treat the letter as non-text with an accessible name on the handle; it needs a design call.

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/36-tempo-in-bpm.md`
  summary: The Lần luyện history rows show no tempo, though EXPERIENCE.md (Right panel → Lần luyện) asks for "tempo in BPM" on each past session.
  evidence: Story 36 blind review. Pre-existing: `PracticeHistory.tsx` never rendered tempo; PracticeSession already stores `tempoPct`, so the row can show `♩ round(base × tempoPct / 100)`.

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/38-server-workspace-and-docker-stack.md`
  summary: Server typecheck, unit tests and bundle (`npm run server:check`) are not in CI, and the bundled entry `dist/main.js` (missing-env exit 1, migrations folder resolution, real pg migrate/ping) is never executed by a test.
  evidence: Story 38 verification-gap review. `npm run check` and root Vitest skip `server/`; story 38 forbids CI changes. Story 39's `server` and `integration` jobs should run `server:check` and start the bundle against Postgres 18.7 (including a missing-env child-process check and a restart that skips applied migrations).

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/38-server-workspace-and-docker-stack.md`
  summary: `trustProxy: true` and the Vite dev proxy let a client set `X-Forwarded-For`, and dev requests through Vite carry the dev-server Origin rather than `PUBLIC_ORIGIN`.
  evidence: Story 38 blind + edge-case review. Harmless now (nothing reads `request.ip` or `Origin`), but story 40's CSRF Origin hook and rate limits must restrict trusted proxies (compose network/loopback) and decide how `npm run dev` satisfies the Origin check.

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/38-server-workspace-and-docker-stack.md`
  summary: Fastify's default 404/413/415/500 bodies (`{statusCode, error, message}`) do not follow AD-22's `{ code: ErrorCode }`.
  evidence: Story 38 blind review. Needs new ErrorCodes and an error/not-found handler; story 42 (first real API surface) should add them.
