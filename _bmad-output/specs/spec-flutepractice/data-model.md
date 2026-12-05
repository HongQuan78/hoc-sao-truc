# Data Model

The MVP stores everything in the browser's IndexedDB. In phase 3 the same tables sync to a server. Rules for access, schemas and upgrades are in ARCHITECTURE-SPINE.md AD-8; a field added here must also be added to its `core/schemas` type.

IDs are `crypto.randomUUID()` unless noted. Timestamps are epoch ms. Display names (note names, labels) are derived at render time and never stored.

| Table | Key fields | Notes |
|---|---|---|
| InstrumentProfile | id, name, flute type, tông, holes (6/10), f_A4 | Sole owner of f_A4; the Tuner selector and calibration write here. Range is derived from the fingering chart for (tông, holes), never stored. One user can have several flutes. |
| Score | id, title, source (midi/musicxml/starter), musicXml, transpose (semitones), original tempo, time signature, key signature, import date, contentVersion (starter only) | musicXml is normalised, uncompressed and never rewritten; transposition is applied to a derived copy. MIDI is stored as MusicXML after conversion. Starter songs use id `starter:<slug>` and are upserted when contentVersion changes, keeping history. |
| ExpectedNote | scoreId, noteKey, measureIndex (0-based), measureLabel, beatInMeasure, startBeat, durationBeat, passIndex, midi (sounding) | Derived cache, keyed (scoreId, transpose, parserVersion), rebuilt on mismatch. noteKey = `measureIndex:beatInMeasure:passIndex` is the only join key. Derivation rules: spine AD-13. |
| PracticeSession | id, scoreId, profileId, at, mode, tempo %, abSection, snapshot {profile, ScoringConfig, offsets, transpose, tempoPct}, % correct, mean cents, % on time | One run = one pass from start to song end or loop point B; each loop pass is its own session; runs stopped early are discarded. Personal best compares only equal abSection. |
| NoteResult | sessionId, noteKey, measureIndex, expectedMidi, measuredMidi (fractional, sounding), centsFromTarget, state (correct/offpitch/wrong/missed/octave), onsetMs | Unique on (sessionId, noteKey). centsFromTarget is folded to the target's octave for octave errors. Self-contained so history never needs re-parsing. Used to colour the sheet and find most-missed bars. |
| LessonProgress | lessonId (stable slug), current step, done, updated | Nhạc lý progress (CAP-12). |
| Settings | activeProfileId, naming options, theme, language, large text, xưng hô, noise gate, device.micOffsetMs, device.tapOffsetMs, device.headphoneHintSeen, device.latencyHintSeen | Single record (CAP-13). Sole owner of naming options and the active profile. `device.*` fields are per-device and excluded from future sync; micOffsetMs defaults to outputLatency + baseLatency until calibrated. headphoneHintSeen (default false) records that the Theo nhịp headphone hint was shown. latencyHintSeen (default false) records that the Results "audio looks late, calibrate?" suggestion was shown. The Độ trễ tap-along calibration sets micOffsetMs and tapOffsetMs together; Đặt lại returns them to null and 0. A stored row is read merged over the defaults (deep for device and naming), so a row written before a field existed still reads. A new field is not free, though: an older build's validator rejects undeclared fields, so it would treat a row carrying the field as invalid. New per-learner data goes in a new table instead (see SongPref). |
| SongPref | scoreId (key), tempoPct?, hidden? | Added in storage version 2. Per-song learner preferences, kept out of Score so the Score and Settings rows stay exactly as in version 1. tempoPct is the last tempo % set for the song, passed through `clampTempo`; absent means 100 %. It is written once a burst of changes settles (~0.5 s) and flushed when the song is left. hidden (starters only) removes a starter from the starters list; the song keeps its history and its deep link still opens it. A row with neither field is deleted. Deleting a song deletes its SongPref in the same transaction. A stored `starter:<slug>` whose slug no longer ships is a retired starter: it is listed with the learner's songs, its hidden flag is ignored, and it can be deleted like an import. |

## Versions

| Version | Change | Upgrade |
|---|---|---|
| 1 | Every table above except SongPref. | — |
| 2 | Adds SongPref (`scoreId`). | `stores()` only, no `upgrade()`: no version-1 row is rewritten. |

A version-1 build can open a version-2 database (Dexie 4) and ignores SongPref; every Score and Settings row still passes its version-1 validator. A build that finds a database newer than it knows (native IndexedDB version > its version × 10) closes it before any read or write and shows the `storage.version` reload notice; there is no read-only mode.
