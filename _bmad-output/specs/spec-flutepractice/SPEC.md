---
id: SPEC-flutepractice
companions:
  - ../../planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md
  - ../../planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md
  - ../../planning-artifacts/architecture/architecture-FlutePractice-2026-11-17/ARCHITECTURE-SPINE.md
  - pitch-and-scoring.md
  - data-model.md
sources:
  - ../../../Kế hoạch Web App Học Sáo.md
---

> **Canonical contract.** This SPEC and the files in `companions:` are the complete, preservation-validated contract for what to build, test, and validate. Source documents listed in frontmatter are for traceability — consult them only if you need narrative rationale or prose color this contract intentionally omits.

# FlutePractice — sáo trúc self-practice web app

## Why

The work has two drivers: a pain and a vision. Beginners learning sáo trúc (Vietnamese bamboo flute) at home have no regular teacher and often can't read staff notation. They can't tell whether a note is right, how far off it is, or whether they kept time. The vision is a free, signup-free browser app that listens through the mic, shows a score with a name under every note, and scores each run, so self-study becomes easy for beginners. The next phase adds a vision: learners keep their songs on every device, share and find songs in a community, and write songs that exist only on paper or in their head. Every trade-off is judged against the mission ("free first, easy for beginners").

## Capabilities

- **CAP-1**
  - **intent:** On first visit, a learner sets up their flute (tông, 6 or 10 holes), allows the mic, confirms a test note, and can optionally calibrate A4 by blowing the flute's lowest note.
  - **success:** A new user goes from first load to a detected test note in 3 steps or fewer. Calibration suggests an A4 between 438 and 445 Hz.
- **CAP-2**
  - **intent:** A learner can open the Tuner directly and see, live, the nearest note name, octave, Hz and cent deviation, with an in-tune zone indicator and a pitch trail of the last few seconds.
  - **success:** The zone shows green at ±10c, amber at ±10–25c and red beyond 25c. A4 is adjustable from 438 to 445 Hz. No note is shown below the noise gate. Latency and accuracy meet the Constraints.
- **CAP-3**
  - **intent:** A signed-in learner can import MusicXML (.musicxml, .xml, .mxl) into their account library. A starter set of public-domain dân ca (folk songs) is available to everyone, guests included.
  - **success:** A valid MusicXML file of 5 MB or less shows up in the Library, survives a reload and appears on the learner's other signed-in devices. A corrupt or oversized file shows a plain-language error with a next step.
- **CAP-4**
  - **intent:** A signed-in learner can import MIDI as an experimental feature. They pick the melody track, preview the quantisation, and confirm or fix the guessed key and time signature. The result is stored as internal MusicXML.
  - **success:** A multi-track .mid file produces a readable score after track selection. The song carries an "experimental" marker. MIDI recorded from live playing (not on the grid) triggers a warning. A MIDI file with no melody track shows a clear error.
- **CAP-5**
  - **intent:** On import, the app flags notes outside the selected flute's range and offers to transpose or keep them.
  - **success:** Out-of-range notes are highlighted, and accepting a suggested transpose brings every note into range.
- **CAP-6**
  - **intent:** A learner sees the full treble staff with a name under every note, in a configurable style (Đô Rê Mi or C D E, with or without octave numbers and accidentals, or off), plus an optional fingering diagram and fingering-based names.
  - **success:** Every note in an imported score has a label that matches the active naming setting. Toggling the diagram or the naming style re-renders without a reload.
- **CAP-7**
  - **intent:** A learner can play a score with flute samples. The cursor follows the music and the page auto-scrolls. Controls: play, pause and stop; tempo set in BPM (♩ = N) from the song's own tempo (from import, else 100 BPM), 25–150% of it in 5 BPM steps without changing pitch, with the original tempo shown and one-tap reset — no % shown; metronome with a one-bar count-in; A–B loop; tap a note to jump there.
  - **success:** At every tempo step the cursor stays on the sounding note and pitch is unchanged. Every learner-facing tempo (dock, presets, history) reads in BPM. The A–B loop repeats exactly the selected bars.
- **CAP-8**
  - **intent:** In Wait mode (Chế độ chờ), the cursor holds on each note until the learner plays it within 50c. A right note in the wrong octave is reported as its own category.
  - **success:** A learner can finish a song with no tempo pressure. Overblown notes show as an octave error, not as a wrong note.
- **CAP-9**
  - **intent:** In Tempo mode (Chế độ theo nhịp), the score runs at the chosen tempo and each note is coloured live: correct, off-pitch (phô), wrong or missed, or octave error.
  - **success:** Each note resolves to one of the four categories using the thresholds in `pitch-and-scoring.md`, with latency compensation applied.
- **CAP-10**
  - **intent:** After each run, the learner sees % notes correct, mean cent deviation, % on time (Tempo mode only) and the most-missed bars, can loop a missed bar with one tap. Signed-in learners can review per-song practice history. Guests see Results for the current run only.
  - **success:** "Luyện lại ô nhịp N" sets an A–B loop on bar N. For a signed-in learner, every finished run appears in that song's history after a reload and on their other devices. A guest's run is never stored, and Results offers sign-up to save it.
- **CAP-11**
  - **intent:** Tapping a note that wasn't played correctly explains what was heard, compares the played and target fingering, gives one tip, and links to the matching Nhạc lý (music theory) lesson.
  - **success:** Every non-green note opens a hint naming the detected note and the target note, with a working lesson link.
- **CAP-12**
  - **intent:** A learner can study music theory through short interactive lessons in four chapters (reading the staff, rhythm and time, keys and flute tông, flute technique). Exercise types: choose the answer, play it on the flute, tap the rhythm, listen and identify.
  - **success:** About 10 lessons of 2–5 minutes each are available, and progress is saved locally. Every "play it" exercise can be completed without a mic by falling back to choose-the-answer.
- **CAP-13**
  - **intent:** A learner can manage flute profiles, A4, note naming, noise gate, latency calibration (tapping along with the metronome), theme (light or dark), language (VI or EN), large text and form of address (xưng hô).
  - **success:** Every setting persists across sessions and takes effect without a reload. Signed-in settings follow the learner to other devices, except per-device ones (mic and tap offsets, hint flags). Guest settings stay on the device.
- **CAP-14**
  - **intent:** The app installs as a PWA. Starter songs, lessons, the Tuner and a guest's own data work without a network connection. A signed-in learner's songs and history need a connection. Offline, a signed-in learner still gets the Tuner, lessons and starter songs on a default flute profile, and nothing is saved.
  - **success:** With the network disabled after the first load, a guest can open a starter song, practise it and see Results. A signed-in learner who starts offline sees the offline notice instead of their songs, can still tune and play a starter song, and nothing is written to the device.
- **CAP-15**
  - **intent:** A visitor can sign up and sign in with email and password (with email verification and password reset) or with Google, and can sign out. Guests keep Community browsing, the Tuner, Nhạc lý and practice of community and starter songs. The library, import, editor, publishing, saving, reactions and comments need an account.
  - **success:** Sign-up by email, then verification, then sign-in works end to end, and so does Google sign-in. A reset link sets a new password. A guest who opens a signed-in-only feature gets a sign-in prompt, not an error.
- **CAP-16**
  - **intent:** A signed-in learner's songs, flute profiles, practice history, lesson progress and settings live only in the server database and are read from it on every device. Nothing is kept on the device. On the first sign-in on a device, all existing local data is uploaded to the account automatically, then removed from the device once the server confirms.
  - **success:** A learner with local songs and history signs in, and on a second device sees the same songs, history and lesson progress with nothing lost or duplicated. The first device then holds none of that data in IndexedDB.
- **CAP-17**
  - **intent:** A signed-in author can publish one of their songs as a post on the Community page. Anyone, guests included, can browse and open posts. Signed-in users can save a copy of a post's song into their own songs.
  - **success:** A published song appears on the Community page for a signed-out browser. A saved copy shows in the saver's Library, can be practised and edited, and stays when the author unpublishes.
- **CAP-18**
  - **intent:** Signed-in users can react to and comment on community posts.
  - **success:** A reaction and a comment from user B appear on user A's post for every viewer after a reload. A user can remove their own reaction or comment.
- **CAP-19**
  - **intent:** A signed-in learner can edit any of their own songs in a sheet editor, on one melody staff, with full notation: notes, rests, durations, dots, tuplets, ties, slurs, accidentals, key, time and tempo changes, repeats, dynamics and optional lyrics. The editor has undo/redo and playback.
  - **success:** Every listed notation element can be added, changed and deleted, and survives saving and reopening. An edited song plays, practises and scores with the existing pipeline. Past runs still show the notes they were played against.
- **CAP-20**
  - **intent:** A signed-in learner can create a song from scratch by choosing a title, key, time signature and tempo, then writing it in the editor.
  - **success:** A song written from a blank score can be saved, practised in Wait mode and published.
- **CAP-21**
  - **intent:** A developer can start the whole stack (web, API, database) locally with one command from a clean clone. Production images build ready to deploy.
  - **success:** On a clean machine with only Docker installed, one command brings up a working app with seeded dev data, and sign-up works against the local database.
- **CAP-22**
  - **intent:** Every push and pull request runs the frontend checks, backend tests, database-backed integration tests and the Docker image builds.
  - **success:** A failing backend test, a failing integration test or a broken image build fails the run and blocks merge to main.

## Constraints

- Audio is processed on the device only. It is never recorded or uploaded, for guests and signed-in users alike. HTTPS is required.
- The app talks only to its own origin, API included. The only third party is Google sign-in. No analytics, telemetry, CDN or third-party scripts. All assets, including every starter song and lesson, are self-hosted and precached.
- Accounts, an API and a database, self-hosted and each running in its own container (stack in the adopted `ARCHITECTURE-SPINE.md`). IndexedDB holds only guest data and per-device settings. A signed-in learner's data lives only in the server database, with no copy on the device and no sync.
- Blow-to-display latency is under 100 ms. The cursor runs at 60 fps. Pitch error is under ±5c in a quiet room.
- Supported browsers: current Chrome, Edge and Firefox, plus Safari 16+ on macOS. iOS and iPadOS are not target platforms. The AudioContext starts only after a user tap. The app is usable on tablets and phones.
- Desktop-first responsive UI. Vietnamese is the default; English is available.
- Supports sáo trúc only.
- Every song, whether imported, edited, created or shared, is stored as MusicXML and must render and practise with the existing pipeline.
- Community posts and comments are user-generated content in a product that serves beginners.
- CD is not built until the project is deployed. CI builds images but deploys nothing.
- Feedback is never colour-only (always glyph plus word). WCAG 2.2 AA.
- Import files are 5 MB at most, with clear errors when a file is corrupt or has no melody track.
- MusicXML takes priority. MIDI ships as experimental.
- Build order: the tuner comes first (highest technical risk). The plan's first cut (about 8 weeks) is tuner, MusicXML, sheet with note names, auto-play and Wait mode. After it come CAP-9 (Tempo mode), then CAP-4 (MIDI), then CAP-12 (Nhạc lý).
- Fingering diagrams use a placeholder chart until Hong Quan supplies the real one, and must be swappable without code changes.
- Visual identity and behaviour follow the adopted `DESIGN.md` and `EXPERIENCE.md`. Technical structure, stack versions and cross-cutting rules follow the adopted `ARCHITECTURE-SPINE.md`.

## Non-goals

- Teacher features: assigning songs, viewing students' progress.
- Other instruments (Western flute, recorder).
- Recording or uploading audio.
- JSON export and import of the library and history (revisit if iOS becomes a target or with accounts and sync).
- Ornament detection (láy, luyến, vuốt, rung). In the MVP, ornaments are taught by listening only.
- Post-MVP learning features: First-Sound coach, Truyền khẩu echo mode, folk-song skill path, camera-based features.
- A server-side Python music21 MIDI conversion service.
- Streaks, leaderboards, points and badges.
- CD and production deployment (until the project is deployed).
- Multi-part or accompaniment scores.
- Real-time co-editing.
- Follows, feeds, direct messages and user profiles beyond the Community page.

## Success signal

- A learner who can't read staff notation, with a sáo tông Rê and no help, gets through the following in one sitting on desktop Chrome and on an Android phone with Chrome: first-run setup, a starter song in Wait mode (with note names and live feedback), Results, and a one-tap drill loop on the most-missed bar. They then repeat the same session with the network off. Checked by `e2e/success-signal.spec.ts` and the manual `docs/success-signal-checklist.md`.
- From a clean clone, one command starts the stack. User A signs up by email, and the songs already in that browser appear in the account. A creates a song with lyrics and publishes it. Guest B opens it on Community and practises it, then signs up with Google, saves it, reacts and comments. A sees both. CI passes on the pull request that delivers it.

## Assumptions

- The success signal (one sitting, two named platforms) was inferred; the plan gives no metric target.
- Starter songs are always available offline (architecture precaches everything). This overrides the `EXPERIENCE.md` offline row where "Tải bài mẫu" is disabled when uncached; that row needs a bmad-ux update.
- BPM range keeps today's limits (25–150% of the song's tempo); the user named no range.
- Songs with tempo changes: the control shows and sets the first tempo mark; later marks scale by the same ratio.
- Starter dân ca stay bundled, precached and open to guests offline, so the first success scenario runs signed-out with nothing saved between runs.
- "All melody, full notation" means one melody staff (no second voice). The CAP-19 notation list is Claude's reading of "full".
- Saving an edit creates a new revision of the song. Each practice run keeps the revision it was played on.
- A post is a snapshot. Edits to the author's song don't change it until the author republishes. Saved copies are independent.
- A signed-in run that ends while offline still shows Results but isn't saved, and the offline notice says why.
- If the same song is saved from two tabs, the later save wins as a new revision.
- Tempo presets keep their ratios, rounded to 5 BPM: drill loop 70%, "Thử chậm hơn?" −20%, Chậm rãi 50%. Storage may keep the ratio internally (no schema change).

## Open Questions

- The plan's roadmap (4 phases, 3 gates) was an embedded diagram, so its contents aren't in the text. What are the phases and their gates?
- When will the final fingering chart from Hong Quan arrive?
- Which starter dân ca are confirmed public domain?
- Which sáo trúc teacher reviews the ten shipped Nhạc lý lessons, and when will licensed vuốt and rung recordings be available?
- Moderation: can users report posts and comments, and who hides them? Who answers for copyright in published songs, and what is the takedown path?
- Privacy law: account deletion and data export (Vietnam PDPD Decree 13/2023, and GDPR if there are EU users). Is there a minimum age, given that learners may be children?
- Reactions: a single "like", or a fixed set of emoji?
- Which email service sends verification and reset mail?
