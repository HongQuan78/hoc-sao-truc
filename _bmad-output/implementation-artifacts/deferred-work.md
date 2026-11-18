# Deferred Work

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/1-app-shell-tooling-ci-offline-pwa.md`
  summary: Decide and test what an older build does when IndexedDB holds a newer schema. Dexie 4 opens the newer database as-is, and the strict settings validation means a later write could overwrite a newer record.
  evidence: The db test "never throws when the stored DB is newer" accepts either outcome, so this is not yet verified either way. Settle it by fixing the contract (a storage.version prompt, or read-only mode) when the first version(2) lands.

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
