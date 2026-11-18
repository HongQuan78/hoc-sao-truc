# Source Extract — FlutePractice (Web App Học Sáo)

Sources: (P) `Kế hoạch Web App Học Sáo.md` (plan, Nov 10 2026, author Hong Quan); (B) `brainstorm.html` "From Hiss to Tone" (post-MVP brainstorm keepsake); (M) `.memlog.md` (brainstorm log, status complete, 2026-11-10).

## 1. Product summary
- **What:** Browser web app for self-practice on flute: listens through the mic, tells whether the note is right and how many cents off; displays a score imported from MIDI or MusicXML with a cursor that runs in tempo. Every note on the staff has its name below it (Đô, Rê, Mi… or C, D, E…) so learners who cannot read staff can still play along. (P)
- **For whom:** Beginners learning at home, no regular teacher, not fluent at reading staff notation. (P) Narrowed to **sáo trúc only** (Vietnamese bamboo flute). (P, decision)
- **Why / mission:** "App is free first; mission = make self-study of bamboo flute easy for beginners." (M) Zero signup, offline, free. (B/M)
- **Key gap found in brainstorm:** MVP assumes learner can already produce a tone and read notes; the real day-1 wall is making any sound at all. (M)

## 2. Users / personas
Plan user groups (P):
| Group | Need | Features |
|---|---|---|
| Beginner (Người mới bắt đầu) | Know if note is right; get used to the staff | Tuner, note names under staff, wait mode |
| Can already play songs (Người đã chơi được bài) | Learn new songs, fix off-pitch (phô), keep rhythm | MIDI/MusicXML import, slow playback, loop, scoring |
| Teacher (Giáo viên) | Assign songs, view progress | Song library, practice history (later phase) |

Brainstorm personas (M/B), no personal names given:
- **The silent blower** — cannot make any sound when blowing (user-originated persona).
- **Office worker, 35** — short on time, lives in an apartment (noise).
- **Retiree, 60** — needs big text, slow pace, Vietnamese.
- **Kid, 9, with parent** — practises with a parent watching.
- **Facebook-group self-learner** — learns from text sheets shared online (Facebook/YouTube).
- Also mentioned: diaspora learners; foreigners who bought a sáo as a souvenir in Vietnam (English mode). (M)
- Named person: **Hong Quan** — plan author/owner; will supply the fingering chart. (P)
- Devices: desktop web first; must scale to tablet/phone; iPhone/iPad Safari explicitly tested. [INFERRED: kid/retiree personas likely on phone/tablet — not stated]

## 3. Features
### MVP (P) — four blocks
1. **Tuner (Máy đo nốt và chuẩn âm):** continuous display of nearest note name, octave (e.g. A5), Hz, cents deviation; needle or colour bar (green ±10 c, yellow ±10–25 c, red >25 c); adjustable A4 (default 440, 438–445 Hz); choose flute type and key (tông) to bound frequency range and naming; pitch-over-time graph for last few seconds; volume indicator + noise threshold (no note shown below it).
2. **Score import (Nhập bản nhạc):** MusicXML (.musicxml, .xml, .mxl) direct; MIDI (.mid) via conversion (choose track, quantize, guess key signature, bar division → internal MusicXML); multi-track melody selection; range check flags out-of-range notes and suggests transpose; save to personal library (IndexedDB). MIDI treated as **experimental**.
3. **Sheet & auto-play (Sheet nhạc và phát tự động):** full staff (treble clef, key/time signature, bars); note name under each note — options: Đô Rê Mi (solfège) / C D E, with/without octave number, with/without accidentals, can be turned off; Play/Pause/Stop, following cursor, auto-scroll; tempo 25–150% without pitch change; metronome + 1-bar count-in; A–B loop; tap a note to jump cursor; playback uses flute samples.
4. **Practice & scoring (Chế độ luyện tập và chấm điểm):** **Wait mode (Chế độ chờ)** — cursor waits until correct note (<50 c); **Tempo mode (Chế độ theo nhịp)** — score runs at tempo, compared in real time; per-note colouring: green (correct, in tune), yellow (right note but off-pitch / phô), red (wrong or missed); results table: % correct notes, mean cents, % on-time, most-missed bars; per-song practice history.
- Plan says MVP done in ~8 weeks = MusicXML, sheet with note names, auto-play, wait mode; tuner built first (highest tech risk).
- Fingering-hole diagram beside note name (toggleable) — decided as display option (P decision; MVP vs later not explicit [INFERRED: intended early]).

### Later (P)
- Accounts + sync (phase 3, backend); teacher library / assign songs; optional Python music21 MIDI service.

### Post-MVP ideas (brainstorm, recommended order) (M/B)
1. **First-Sound coach** — air-vs-tone meter ("only air hiss" / "breathy tone" / "clear tone"), hot/cold meter, Air-to-tone progress bar (filling bamboo), front-camera embouchure mirror with overlay, diagnosis wizard (no sound after 30 s), bottle warm-up, lip-shape cards, half-the-hole rule visual, breath-pressure meter, celebrate first sound (confetti + audio-free "my first note" badge).
2. **Know-your-flute onboarding + fingering diagrams** — Flute health check, "Which flute do I have?" wizard (auto tông detection), Fingering-name mode (e.g. "bịt 3 lỗ"), fingering diagram beside every note (6-hole and 10-hole), Hole-by-hole unlock, Leaky-finger detector.
3. **Truyền khẩu echo mode** (oral transmission) — app plays phrase, student echoes; phrase-by-phrase 4-note chunks; ear-first (hear 3× before playing).
4. **Skill-tree path of free folk songs** — Folk song path (public-domain dân ca/children songs by difficulty), Song stories, skill tree (first sound, 3 notes, all low register, high octave, first ornament, first full song), streaks, effort rewards, Day-7 wall check-in.
5. **Ornament detection** (later, higher risk) — Ornament school: láy (grace/trill), luyến (slur), vuốt (slide/bend), rung (vibrato); Vibrato meter; Slide (vuốt) detector; Tonguing (đánh lưỡi) trainer.
Other notable ideas: Text-tab view / Import text-tab / Lyric-line view (karaoke highlight); Virtual thầy persona; Master recordings; Busy-adult 5-minute session; Quiet-mode practice; Retiree mode; Kid mode with parent (animal characters, parent dashboard); falling-notes "highway" view; star ratings; practice log; duet mode; map of Vietnam (Bắc/Trung/Nam) song collection; Wordle-like daily challenge; speed trainer; breath marks auto-inserted; one-tap "why" on red notes; adaptive thresholds; rituals (opening breaths, closing "song of the day", "Lên lớp" graduation screen, tiny concert, first-flute naming, emoji reflection); Tết / Trung Thu packs; voice commands ("chậm lại", "lặp lại đoạn này"); print paper mode; QR from flute sellers; mascot (little bamboo/bird).

## 4. Screens / pages / routes
Explicit or clearly implied in (P): first-run onboarding (flute type/key, mic permission, test note); optional A4 calibration; import (drag-drop) with MIDI track-select + quantize preview + time-signature fix; transpose prompt; score/sheet view with player controls; practice-mode setup (mode, tempo, A–B section); live practice view; results table (tap bad bars to drill); standalone **Tuner** screen; personal library; practice history; settings (note naming, flute profiles, noise gate, latency calibration). No URL routes named. Brainstorm adds: skill tree/path map, first-sound coach, know-your-flute wizard, parent dashboard, "Lên lớp" ceremony screen.

## 5. User flows (P)
Main flow: 1) first open → choose flute & key, allow mic, blow any note to test; 2) optional calibration: blow lowest note → app suggests A4; 3) import by drag-drop (MIDI: pick melody track, preview quantization, fix time signature; out-of-range: transpose or keep); 4) view sheet with names, Play to hear sample; 5) choose mode (wait/tempo), tempo, section; 6) play along, notes coloured live; 7) results → tap most-missed bar to loop it. Side flow: open Tuner directly for long tones/intonation. Latency calibration by tapping with metronome.

## 6. Tech stack & platform constraints (P)
- Frontend-only PWA for MVP; React + TypeScript + Vite, Zustand; Web Audio API + AudioWorklet + pitchy (MPM) or YIN; OpenSheetMusicDisplay (VexFlow) — note names injected as lyrics; @tonejs/midi; Tone.js + flute samples; IndexedDB via Dexie; optional Python music21; phase 3 Supabase or Node API.
- Audio: getUserMedia with echoCancellation/noiseSuppression/autoGainControl OFF; 2048-sample frames, hop 512 (~90 readings/s); RMS gate (user-adjustable); clarity >0.9; median filter 3–5 frames.
- NFRs: blow-to-display latency <100 ms; 60 fps cursor; ±5 cent accuracy in quiet room; Chrome/Edge/Firefox current, Safari 16+ macOS/iOS; usable on tablet & phone; HTTPS required; audio never recorded/uploaded; offline with saved songs; import ≤5 MB with clear errors; AudioContext starts only after user tap (iOS).
- Headphones recommended in tempo mode (playback bleeds into mic), or metronome-only.
- No account in MVP; all data local. Desktop-first.

## 7. Visual / brand / tone hints
- **Decided:** desktop web UI first, **primary colour light blue (xanh dương nhạt)**, responsive to phone. (P)
- Feedback colours: green / yellow / red (tuner and note colouring), always paired with icon or text. (P)
- Language: **Vietnamese default, English available.** (P) Retiree mode: no English jargon, Vietnamese voice. (M)
- Tone (brainstorm): gentle, encouraging, forgiving; "virtual thầy corrects gently"; celebrate effort; friendly mascot (bamboo/bird); cultural references — thầy–trò, truyền khẩu, dân ca, Tết, Trung Thu, regions Bắc/Trung/Nam. (M)
- Brainstorm keepsake's own styling (paper/bamboo/seal-red/leaf-green, serif) is the artifact's look, **not** a product decision. [INFERRED: may inspire motifs such as bamboo progress bar, flute-hole nav; conflicts with decided light-blue primary]

## 8. Sáo trúc domain specifics
- Keys (tông): e.g. sáo trúc tông Đô (C), tông Rê (D); each flute crafted to different A4 standard (438–445 Hz). (P)
- Holes: 6-hole and 10-hole sáo; fingering diagram filled vs empty circles; blow hole with ~1/3 covered by lower lip; all-holes-covered note used for key detection; all-open = easiest note. (M)
- Naming: default **true pitch** (Đô, Rê, Mi, Fa…); fingering-based names optional (e.g. "bịt 3 lỗ" = cover 3 holes), mapped per tông; risk of confusion between keys. (P/M)
- Fingering chart pending from Hong Quan; mock UI uses a temporary fingering chart. (P)
- Octave errors: overblowing jumps an octave; report "right name, wrong octave" separately; high octave = đô cao. (P/M)
- Tone is near-sinusoidal → MPM/YIN sufficient; MPM clarity doubles as air-vs-tone meter. (P/M)
- Formula: n = 69 + 12·log2(f/fA4); cents = 100·(n − round(n)). (P)
- Scoring thresholds: right note <50 c; intonation good ±10, acceptable ±25 c; timing <100 ms (relaxed by tempo); duration >70%. (P)
- Ornaments: láy, luyến, vuốt, rung (rung hơi); articulation đánh lưỡi. Vietnamese beginners learn from text-tab Đô Rê Mi sheets. (M)
- Ensemble: đàn bầu mentioned. (M)

## 9. Decisions & open questions
Decided (P, 10/11/2026): sáo trúc only; default true-pitch names, fingering names optional, hole diagram togglable; no accounts in MVP, IndexedDB only; desktop-first, light blue primary, responsive. Also: prioritise MusicXML, MIDI experimental; tuner first.
Brainstorm (M): coach-recommended post-MVP order (see §3); "Know your flute" = merger of health check + key detection + fingering-name mode; brainstorm stance switched to coach ideating at user's request.
Open: provide a built-in copyright-free song library or only user import? (P, unchecked). Final fingering chart pending. Timeline estimates to revise after phase 0. [INFERRED open: which brainstorm items enter roadmap; teacher features scope]

## 10. UX concerns
- Accessibility: correct/wrong colour must be paired with icon or text (P); haptic rhythm for hearing-impaired (M); large fonts for retirees (M); kid mode (M).
- Motion: brainstorm keepsake honours prefers-reduced-motion [INFERRED relevance]; confetti/celebrations proposed (M).
- Audio latency <100 ms, compensation via baseLatency/outputLatency, tap calibration; mic permission + HTTPS; iOS AudioContext only after tap; mic check step at start; noisy rooms/poor phone mics; playback bleed → headphones hint, auto-duck backing (M).
- Privacy: no recording/upload (P); brainstorm items like "my first note" badge are audio-free, squeak museum opt-in local only (M). Camera features (embouchure mirror, posture, hand tracking) raise permission/privacy UX [INFERRED].
- i18n: Vietnamese default + English; diacritics in note names (Đô, Rê) [INFERRED: font must support Vietnamese]; note-naming toggles.
- Beginner cognitive load: progressive notation (fingering icons first, staff later), forgiving adaptive thresholds, one-tap "why" with fix (e.g. too sharp = blow softer / roll flute out), effort-based rewards. (M)
- Health: dizziness warning and rest timer after long continuous blowing. (M)
- Apartment noise: quiet-mode fingering drills. Hands-free: voice commands since hands are on flute. (M)
- Error states: corrupt file, no melody track, out-of-range notes, MIDI mis-quantization warnings. (P)
