# Pitch Detection and Scoring

Implementation rules for these behaviours (ownership, contracts, where code lives) are in ARCHITECTURE-SPINE.md AD-2, AD-3, AD-6, AD-7 and AD-14.

## Audio pipeline

1. `getUserMedia` with echoCancellation, noiseSuppression and autoGainControl **off**, because these filters distort pitch.
2. An AudioWorklet collects frames of 2048 samples (~43 ms at 48 kHz) with a hop of 512, giving about 90 readings per second.
3. RMS volume gate: frames below the threshold are skipped. The user can adjust the threshold.
4. McLeod (MPM), ported from the UX prototype, finds the fundamental frequency; the pitchy library replaces it only if it measures better. A result is accepted only if clarity is above 0.9 and the frequency is within the selected flute's range widened by one octave on each side, so octave errors stay detectable.
5. A median filter over 3–5 frames removes jitter and momentary octave jumps. Its delay is subtracted from each frame's timestamp.
6. Frequency is converted to a note number and a cent deviation:

   n = 69 + 12·log2(f / f_A4), cents = 100·(n − round(n))

   f_A4 defaults to 440 Hz and is configurable from 438 to 445 Hz. n is the MIDI note number (69 = A4).

## Per-note scoring

Defaults below are the starting ScoringConfig, tuned at the story 2 and story 8 checkpoints.

| Criterion | Measure | Threshold |
|---|---|---|
| Right note | Median pitch over the note's duration vs. the note on the sheet (sounding pitch, after transpose) | Within 50c |
| Intonation | Mean deviation once the note is right | Good ±10c; acceptable ±25c |
| On time | Note onset vs. the expected beat | max(100, 10000 / tempo%) ms — 100 ms at 100% and above, wider when slower; taps use the same window |
| Held long enough | Share of the note's duration with correct pitch | Over 70%, and at least 300 ms |

Note states: **correct** (right and in tune), **off-pitch / phô** (right note, outside ±10c), **wrong or missed**, and **octave error** (right name, wrong octave). An octave error is reported separately and never counted as a wrong note. Wrong and missed share one visual style.

Tuner zones (not scored): in ±10c, near ±10–25c, far beyond 25c. Tap timing: early, on time, late.

**Wait mode** advances only on correct or off-pitch. The first attempt at each note is the one recorded.

## Run metrics

- **% correct** = (correct + off-pitch) / scored notes.
- **Mean cents** over correct and off-pitch notes.
- **% on time** over notes with a detected onset, Tempo mode only.

## Edge handling

- **Latency:** the mic offset defaults to the AudioContext's `baseLatency` + `outputLatency`; tap-along calibration with the metronome refines it. A separate tap offset covers rhythm taps. Offsets are applied once, at scoring time only.
- **Playback leaking into the mic:** recommend headphones in Tempo mode, or offer metronome-only playback.
- **Noisy rooms and poor phone mics:** rely on the volume gate and clarity threshold, and check the mic at setup.
- **Safari/iOS:** start the AudioContext only after a user tap, resume after an interruption on the next tap, and test on iPhone and iPad early.
