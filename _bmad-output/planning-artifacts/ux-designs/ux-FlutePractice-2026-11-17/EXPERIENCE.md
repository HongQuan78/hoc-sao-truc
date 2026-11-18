---
name: FlutePractice
status: final
created: 2026-11-17
updated: 2026-11-17
design: DESIGN.md
sources:
  - Kế hoạch Web App Học Sáo.md
  - _bmad-output/brainstorming/brainstorm-beyond-mvp-sao-truc-beginners-2026-11-10/brainstorm.html
  - _bmad-output/brainstorming/brainstorm-beyond-mvp-sao-truc-beginners-2026-11-10/.memlog.md
---

# FlutePractice — Experience Spine

> Items marked `[ASSUMPTION]` were chosen by the facilitator after the user said "work as your best" (see `.memlog.md`). The user confirmed them on 2026-11-17. The only items still open are the Nhạc lý lesson titles and content review, which are listed under Open Questions.

## Foundation

- **Form factor:** a responsive web app installable as a PWA. It is **desktop-first** (the plan decision), and must stay fully usable on tablets (iPad, landscape and portrait) and phones (Safari iOS 16+, Chrome Android).
- **Stack context:** React + TypeScript + Vite. The score is rendered with OpenSheetMusicDisplay, note names are injected as lyrics, audio uses Web Audio and AudioWorklet, and storage is IndexedDB. There is no UI component library; components follow `DESIGN.md` (Gió Trúc). `DESIGN.md` is the visual identity reference, and this document defines the behaviour.
- **Data posture:** no accounts. Everything lives in the browser, the microphone audio is never recorded or uploaded, and the app works offline once loaded.
- **Language:** Vietnamese is the default and English is a toggle. All strings are externalised, and note names follow their own setting, separate from the UI language.

## Information Architecture

| Surface | Reached from | Purpose |
|---|---|---|
| **First-run setup** (Thiết lập) | First visit only, re-runnable from Settings | Pick the flute key (tông) and hole count, allow the mic, blow one test note, and optionally calibrate A4. Takes 3 steps and can be skipped after the mic step. |
| **Library** (Bài nhạc) | Home, rail item 1 | The starter songs `[ASSUMPTION]` plus the user's imports. Each card shows best score and last practised date. This is also the import entry point. |
| **Import dialog** | Library "Nhập bài" button, or a file dropped anywhere | Upload MusicXML or MIDI. For MIDI: pick the track, preview the quantisation, fix the time signature. Includes a range check with a transpose suggestion. |
| **Song** (Bài) | Song card | The score with note names, plus a transport bar. **Listening, Wait-mode practice and Tempo-mode practice all happen on this same surface**: the mode switch changes behaviour, not the screen. |
| **Results** (Kết quả) | When a practice run ends on Song | An overlay sheet on top of Song showing the score ring, three metrics and the most-missed bars. "Luyện lại" sets an A–B loop on that bar and returns to Song. |
| **Tuner** (Máy đo nốt) | Rail item 2, or the keyboard shortcut `T` | Big note name, breath ribbon, pitch trail and fingering diagram for that note. For long tones and checking intonation. |
| **Theory home** (Nhạc lý) | Rail item 3, the shortcut `N`, or "Học thêm" links from practice | Four chapters: **Đọc khuông nhạc** (reading the staff), **Trường độ & nhịp** (rhythm and time), **Giọng & tông sáo** (keys and flute tông), **Kỹ thuật sáo** (flute technique). Each lesson card shows its length and a done mark. A "Học tiếp" (continue) card sits at the top. |
| **Lesson** (Bài học) | Lesson card, or a deep link from practice | A 2–5 minute lesson of 4–8 steps. Explanation steps alternate with exercises: Chọn đáp án, Thổi thử, Gõ nhịp, Nghe & nhận. It ends with a summary and a "Luyện bài có nốt này" (practise a song with this) link. |
| **Settings** (Cài đặt) | Rail item 4 | Flute profiles, A4 value, note naming (Đô Rê Mi / C D E, octave numbers, accidentals, fingering names, hole diagram), noise gate, latency calibration, theme, language, large-text mode, form of address (xưng hô). |

- Desktop: a left nav rail with 4 items (Bài nhạc · Máy đo nốt · Nhạc lý · Cài đặt). Phones: a bottom bar with the same 4 items. The Song and Lesson surfaces hide the bar and show a back arrow (Lesson shows ✕ to exit), to give the content full height.
- At most one level of dialogs or sheets. The Results sheet and the "Vì sao?" (why?) hint never stack.
- **Surface closure check:** each MVP block in the plan has a home. Tuner → Tuner. Import → Import dialog. Sheet and auto-play → Song in "Nghe" (listen) mode. Practice and scoring → Song in "Chờ" / "Theo nhịp" modes, then Results. History is the per-song "Lần luyện" (practice sessions) list on the Song info panel. The music-theory need (added 2026-11-17) is covered by Theory home → Lesson, and is linked back into practice through "Học thêm" deep links.

## Voice and Tone

The voice is a **gentle teacher (thầy hiền)**. The app calls the learner "bạn" by default. `[ASSUMPTION]` A **Xưng hô** (form of address) setting lets the learner choose bạn / anh / chị / bác / em, and every string uses a `{xưng hô}` slot. Flow 2 shows "bác" because Bác Hùng picked it. The app speaks in short sentences, describes what happened before saying what to do, and never blames. Brand posture lives in `DESIGN.md` → Brand & Style.

| Do | Don't |
|---|---|
| "Thổi một nốt bất kỳ — mình đang nghe." (Blow any note — I'm listening.) | "Microphone input detected." |
| "Hơi cao một chút. Thổi nhẹ hơn, hoặc xoay sáo ra ngoài." (A little sharp. Blow softer, or roll the flute outward.) | "Pitch error: +32 cents." |
| "Nốt này đúng tên nhưng cao một quãng tám — thổi nhẹ hơn." (Right note, but an octave high — blow softer.) | "Wrong note." |
| "Đúng 18/24 nốt. Ô nhịp 5 khó nhất — luyện riêng nhé?" (18 of 24 notes right. Bar 5 is the hardest — practise it on its own?) | "Score: 75%. Try again!" |
| "Mình chưa nghe thấy gì. Kiểm tra micro nhé." (I can't hear anything yet. Let's check the mic.) | "Error: no audio signal." |
| "Nốt nằm trên dòng kẻ thứ nhất là Mi. Thổi thử Mi nhé." (The note on the first line is Mi. Try playing Mi.) | "Question 3/8: Identify the note." |
| "Chưa đúng — đây là Fa, nằm giữa khe thứ nhất. Thử lại nhé." (Not quite — this is Fa, in the first space. Try again.) | "Incorrect. −1 point." |
| "Xong bài. Giờ bạn đọc được 3 nốt trên khuông." (Lesson done. You can now read 3 notes on the staff.) | "Lesson complete! +50 XP" |
| "Chưa có bài nào của riêng bạn. Kéo file MusicXML vào đây." (You don't have any songs of your own yet. Drag a MusicXML file here.) | "No data." |

- Numbers (cents, Hz) are always *secondary* to words. Cents are shown, but "hơi cao" / "hơi thấp" (a little high / low) leads.
- No exclamation-mark hype and no emoji in system copy. Celebration happens in the visuals (the score ring filling), not in the words.

## Component Patterns

Behaviour only. Visual specs live in `DESIGN.md` → Components.

| Component | Use | Behavioural rules |
|---|---|---|
| Breath ribbon | Tuner, mini version on Song | Updates continuously (~90 Hz), smoothed with a 3–5 frame median. Below the noise gate it shows "—" and fades. It holds the last stable note for 600 ms after the sound stops so the learner can read it. |
| Note card | Tuner | Note name in the active naming system, octave, Hz and cents, with a fingering diagram for the detected note. Tapping the diagram toggles the fingering name ("bịt 3 lỗ"). |
| Sheet canvas | Song | Auto-scrolls to keep the cursor in the top third. Tapping or clicking a note moves the cursor there. Dragging across bars sets an A–B loop, and the loop handles can then be dragged. A pinch or `Ctrl` + scroll zooms. |
| Mode switch | Song transport | **Nghe** (listen): plays flute samples, no mic. **Chờ** (wait): the cursor waits on each note until it is detected within 50c, and there is no tempo pressure. **Theo nhịp** (tempo): the score runs at tempo, with a one-bar count-in. Switching mode stops playback. |
| Tempo stepper | Song transport | 25–150% in 5% steps. `−`/`+` buttons, `[` `]` keys, long-press to repeat. The value is remembered per song. |
| Live note feedback | Song in Chờ / Theo nhịp | Each note is coloured when it resolves. Off-pitch, wrong and octave notes get a glyph. Clicking a coloured note opens the "Vì sao?" hint. |
| "Vì sao?" hint | Tapping a non-green note, or the Results bar list | A small popover: what was heard ("Bạn thổi Fa, bài cần Mi" — you played Fa, the song needs Mi), a fingering comparison (played vs target) and one tip. Dismissed by tapping outside or pressing `Esc`. |
| Results sheet | End of a practice run | Slides up over Song. The "đúng nhịp %" (on-time %) metric is scored only in Theo nhịp mode; after a Chờ run it shows "—" with "Chế độ Chờ không chấm nhịp" (Wait mode doesn't score timing). Primary action: "Luyện lại ô nhịp {n}" (sets the loop). Secondary: "Chơi lại cả bài" (play the whole song again). Pressing `Esc` closes it and keeps the score visible with its colouring. |
| Import dialog | Library | Steps appear only when needed. MusicXML goes straight to preview. MIDI adds track pick, then quantise, then time signature. If notes are out of range it offers "Dịch giọng +2" (transpose +2) or "Giữ nguyên" (keep as is). |
| Drop zone | Global | Dragging a file anywhere shows a full-window drop zone, and dropping it opens the Import dialog. |
| Lesson card | Theory home | Title, length ("3 phút"), and a done mark ✓ once finished. Every lesson is open; there's a suggested order but no locking. Tapping a card opens the Lesson. |
| Lesson stepper | Lesson | Progress is shown as bamboo-node segments. "Tiếp" (next) moves forward. `←` goes back to the nearest explanation step, and "Tiếp" then returns the learner to where they were. Leaving with ✕ saves the current step, and "Học tiếp" resumes from there. |
| Exercise: Chọn đáp án | Lesson | 2–4 large answer buttons (keys `1`–`4`). A wrong pick shows the right answer with a one-line why, then allows a retry. There's no score penalty. |
| Exercise: Thổi thử | Lesson | Reuses Tuner detection and Wait-mode rules (target note within 50c, ↑8/↓8 reported separately). Shows a mini breath ribbon and the target fingering, which can be hidden on the final step. "Bỏ qua" (skip) is always available. |
| Exercise: Gõ nhịp | Lesson | Tap the pad or press `Space` along with a visual and audible metronome. Each tap is marked early, on time or late within ±100 ms (relaxed at slow tempo). After one count-in bar, the learner taps 2–4 bars. |
| Exercise: Nghe & nhận | Lesson | The app plays a short sample, such as a note, a rhythm or an ornament, and the learner picks what they heard. It can be replayed any number of times. |
| "Học thêm" link | "Vì sao?" hint, note-label long-press, Results | A deep link to the matching lesson. Examples: from a wrong note to "Nốt trên khuông", from a low on-time score to "Đếm phách", from an out-of-range transpose to "Tông sáo là gì?". |
| Starter song card | Library | `[ASSUMPTION]` Public-domain dân ca, tagged by difficulty (1–3 dots). They can't be deleted, only hidden. |

## State Patterns

| State | Surface | Treatment |
|---|---|---|
| Mic not yet allowed | Setup, Tuner, Song (practice modes) | An inline card: "Cho phép micro để mình nghe bạn thổi." (Allow the mic so I can hear you play.) It has a single "Bật micro" (turn on mic) button. The AudioContext starts only on that tap, as iOS requires. |
| Mic denied | Same | Steps for the specific browser (with screenshots for Safari and Chrome) and a "Thử lại" (try again) button. Nghe mode on Song stays available. |
| Silence / below the noise gate | Tuner | The ribbon fades and the note shows "—". After 8 s: "Mình chưa nghe thấy gì. Thổi mạnh hơn chút, hoặc chỉnh ngưỡng ồn." (I can't hear anything yet. Blow a bit harder, or adjust the noise gate.) |
| Only air, no tone | Tuner, Setup test note | Pitch clarity stays low while RMS is high: "Mới có tiếng gió — thử che bớt lỗ thổi bằng môi dưới." (Only air so far — try covering more of the blow hole with your lower lip.) This is a seed for the post-MVP First-Sound coach. |
| Noisy room | Tuner, Song | Background RMS stays high: a dismissible banner suggests raising the noise gate. |
| Playback bleed | Song, Theo nhịp mode | The first time, a hint: "Đeo tai nghe để mình nghe rõ tiếng sáo của bạn." (Wear headphones so I can hear your flute clearly.) Choices: "Chỉ dùng máy đếm nhịp" (metronome only) or "OK". |
| Library: no imports | Library | The starter songs show, plus a dashed "Bài của bạn" (your songs) zone with the drop invitation. |
| Import: bad file / >5 MB / no melody | Import dialog | Plain-language reason and what to try next (for example, "File MIDI này không có bè giai điệu rõ ràng. Thử xuất lại từ MuseScore dạng MusicXML." — this MIDI file has no clear melody part; try exporting it again from MuseScore as MusicXML). Never a dead end: there is always a "Chọn file khác" (choose another file) button. |
| MIDI experimental | Import preview, Song card | A "Thử nghiệm" chip and one line: "Nhịp có thể lệch — kiểm tra trước khi luyện." (The rhythm may be off — check it before practising.) |
| Out-of-range notes | Import preview | The affected notes are outlined, with a transpose suggestion. |
| Too many misses in a bar | Song, during practice | The bar gets a single "Thử chậm hơn?" chip that sets the tempo to −20% when tapped, instead of a field of red. |
| First practice result | Results | No comparison to a previous score. "Lần đầu — đây là điểm xuất phát của bạn." (Your first try — this is your starting point.) |
| Personal best | Results | The score ring gets a gold rim, with "Tốt nhất từ trước tới giờ" (your best ever). |
| Theory: no mic | Lesson | "Thổi thử" steps automatically become "Chọn đáp án", with the note "Bật micro để thổi thử" (turn on the mic to try playing). The lesson can still be completed. |
| Theory: first visit | Theory home | The "Học tiếp" card suggests "Đọc khuông nhạc · Bài 1" (reading the staff, lesson 1). |
| Theory: all lessons in a chapter done | Theory home | The chapter shows a ✓ and "Thêm bài học sẽ có sau" (more lessons coming later). No badges or points. |
| Lesson exit mid-way | Lesson | No confirmation dialog. Progress is saved automatically, and the card shows "Đang học · bước 3/6" (in progress, step 3/6). |
| Offline | Global | The app works as normal. Only "Tải bài mẫu" (download starter songs) is disabled if it hasn't been cached. |
| Long continuous practice | Song, Tuner | After 20 min of continuous blowing, a gentle toast: "Nghỉ một chút cho đỡ chóng mặt nhé." (Take a short break so you don't get dizzy.) |

## Interaction Primitives

Hands are on the flute, so **the keyboard and big targets matter more than precision mouse work.**

- `Space`: play / pause (Song), or start/stop listening (Tuner)
- `Esc`: stop and close the topmost sheet or popover
- `[` / `]`: tempo −5% / +5%
- `L`: set or clear the A–B loop on the current bar
- `M`: metronome on/off
- `1` `2` `3`: mode Nghe / Chờ / Theo nhịp
- `T`: open Tuner; `B`: back to Library; `N`: open Nhạc lý
- In a Lesson: `Enter` = Tiếp, `1`–`4` = answer choice, `Space` = tap in Gõ nhịp
- `←` / `→`: move the cursor one note (when stopped)

Touch: every target is at least 44px. On tablets, the transport bar is reachable with the thumbs in landscape. **Banned:** hover-only actions, double-tap gestures, auto-play with sound before a user tap, and dialogs that open by themselves during practice.

## Accessibility Floor

Behavioural. Visual contrast lives in `DESIGN.md`.

- WCAG 2.2 AA on all surfaces, in both themes.
- Feedback is never colour-only. Glyph + word + colour on chips. On the staff, glyphs above non-green notes.
- Live regions: Tuner announces the note name, then "cao" / "thấp" / "chuẩn" (high / low / in tune), at most once per second (`aria-live="polite"`), so screen-reader users get usable feedback without being flooded. Practice announces the bar number at each new bar, and a summary when the run ends.
- Large-text mode (1.25×) and a "Chậm rãi" (unhurried) preference: the default tempo becomes 50%, Wait mode is the default, and celebrations are reduced.
- `prefers-reduced-motion`: the auto-scroll jumps per line instead of gliding, and the score ring doesn't animate.
- Focus order follows reading order. The transport bar is a single `toolbar` with arrow-key navigation inside it.
- Theory exercises never rely on hearing alone. Gõ nhịp shows a visual metronome pulse, and Nghe & nhận also shows the answer as a staff or diagram once answered. Every answer is a button, never a drag.
- The app always works without the mic (Nghe mode, reading the score), so a mic failure never blocks the whole product.

## Responsive & Platform

| Breakpoint | Behavior |
|---|---|
| ≥ 1280px | Rail, plus the Song layout with the score on the left (~70%) and an info panel (mini ribbon, fingering for the current note, practice history) on the right. |
| 1024–1279px | Rail collapses to icons. The info panel becomes a toggle drawer. |
| 768–1023px (iPad) | Bottom bar. Landscape: score full width with the mini ribbon in the transport bar. Portrait: the score shows 2–3 systems per screen. |
| < 768px (phone) | Bottom bar. The transport bar shows play, tempo and "⋯" (more). Tuner is the hero on phones: the note card fills the screen. |

- iOS: the AudioContext is resumed on the first tap of any "Bật micro" or Play button. The PWA install hint appears only after the second visit.
- Latency calibration (tapping along with the metronome) lives in Settings and is suggested once, after the first Theo nhịp run if timing looks consistently late.

## Inspiration & Anti-patterns

- **Kept from piano-practice apps such as Simply Piano:** the wait-for-correct-note mode that removes tempo pressure for beginners.
- **Kept from good guitar tuners:** a calm, smoothed meter instead of a jittery needle. The pitch trail shows steadiness, not just the current value.
- **Kept from Vietnamese text-tab culture:** note names under every note, so a staff-illiterate learner can still play along.
- **Rejected for the MVP — streaks, leaderboards, confetti on every song:** they work against the "gentle teacher" voice and the embarrassment-prone audience. Celebrating effort is post-MVP (from the brainstorm) and should be done quietly.
- **Rejected — a red sea of mistakes:** replaced by the per-bar "Thử chậm hơn?" chip.
- **Rejected — separate screens for listen and practice:** one Song surface with a mode switch keeps the learner's place in the music.

## Key Flows

### Flow 1: First note at night (Chị Lan, 35, office worker, apartment, laptop, 21:30)

1. Lan has just bought a sáo tông Rê. She opens the site from a Facebook group link. A first-run card says: "Chào bạn. Sáo của bạn tông gì?" (Hi. What key is your flute?) She picks **Rê**, then **6 lỗ** (6 holes).
2. "Cho phép micro để mình nghe bạn thổi." She taps **Bật micro**, and Chrome asks for permission.
3. "Thổi một nốt bất kỳ — mình đang nghe." She blows: there's only hiss. The ribbon stays grey and the card says: "Mới có tiếng gió — thử che bớt lỗ thổi bằng môi dưới."
4. She adjusts her lip and tries again. A wobbly tone appears and the ribbon marker wanders through the amber zone.
5. **Climax:** the marker settles into the green centre and a huge **Rê** appears with a check mark: "Đây là nốt Rê. Bạn vừa thổi được nốt đầu tiên." (This is Rê. You just played your first note.) The fingering diagram below lights up all six holes covered. She grins, glances at the wall to her neighbour, and switches the theme to Đêm.
6. "Vào thư viện" (go to the library) takes her to Library, which has three starter songs ready.

Failure: mic denied. The card shows browser-specific steps and "Thử lại", and Library stays reachable.

### Flow 2: Learning a song at his own pace (Bác Hùng, 61, retiree, iPad, morning)

1. Bác Hùng's grandson exported "Lý cây đa" from MuseScore and sent it over Zalo. Bác Hùng opens FlutePractice on the iPad and drags the file from Files onto the screen. The drop zone appears.
2. The Import preview shows the score. One note is out of range: "Có 1 nốt thấp hơn sáo của bác." (There is one note lower than your flute can play.) Suggestion: "Dịch giọng lên +2". He taps it.
3. The Song surface opens with large text on (he turned it on in Settings). He taps **Nghe** and listens to the whole song at 75%.
4. He switches to **Chờ**. The cursor sits on the first note, labelled "Sol" with its fingering diagram underneath. He plays it, the note turns green and the cursor steps forward.
5. Bar 3 has a leap. He plays Mi instead of Fa and the note turns red with a cross. He taps it, and "Vì sao?" shows both fingerings side by side, with the differing hole circled: "Bác đang bịt lỗ 5 — cần mở ra." (You're covering hole 5 — it needs to be open. The exact hole depends on the final fingering chart.)
6. **Climax:** he reaches the last note. The Results sheet slides up with the ring filled 80% green: "Đúng 19/24 nốt. Lần đầu — đây là điểm xuất phát của bác." (19 of 24 notes right. Your first try — this is your starting point.) He calls his grandson to show him.

Failure: the file is MIDI with three tracks. The import adds a track-pick step, with a preview playing each track.

### Flow 3: Fixing the hard bar (Minh, 17, already plays, desktop, after school)

1. Minh opens a song he imported yesterday. Song shows his last result: 72%.
2. He chooses **Theo nhịp** at 90% with headphones on. There's a count-in bar, then the cursor runs.
3. Live feedback: mostly green, with amber "∿ Phô +22c" on the high notes in bars 9–10 and one "↑8" where he overblew.
4. Results: "Đúng nhịp 81%. Ô nhịp 9 khó nhất." He clicks **Luyện lại ô nhịp 9**. The loop is set on bar 9 and the tempo drops to 70%.
5. He loops it six times, watching the mini ribbon in the transport bar. He relaxes his breath, and the amber turns green.
6. **Climax:** he presses `L` to clear the loop and plays the full song at 100%. The Results ring has a gold rim: "Tốt nhất từ trước tới giờ — 91%."

Failure: timing is consistently late by about 120 ms. After the run: "Có vẻ âm thanh bị trễ. Hiệu chỉnh độ trễ?" (Looks like the audio is lagging. Calibrate latency?) This opens the tap calibration.

### Flow 4: Reading the staff on a lunch break (Chị Lan, phone, 12:15)

1. Yesterday, in Wait mode, Lan kept mixing up Mi and Fa. The "Vì sao?" hint had a "Học thêm: Nốt trên khuông" (learn more: notes on the staff) link, and she saved it for later.
2. At lunch she opens the site on her phone and taps **Nhạc lý**. She finished Bài 1 last week, so the "Học tiếp" card says "Đọc khuông nhạc · Bài 2: Mi, Fa, Sol · 3 phút".
3. Step 1 explains: a staff with Mi on the first line, Fa in the first space and Sol on the second line, each one tappable so it plays its sound.
4. Step 2, Chọn đáp án: a note on the first space. She taps "Fa" and gets a green ✓.
5. Step 3, Thổi thử: "Thổi nốt này" (play this note), with the target's fingering diagram. She's in the office, so she taps "Bỏ qua" and gets a Chọn đáp án question instead.
6. That evening at home she finishes the lesson. The last step hides the note names and shows three notes on a bare staff.
7. **Climax:** she reads Mi, Fa, Sol from the staff alone and plays them. Each turns green. "Xong bài. Giờ bạn đọc được 3 nốt trên khuông." The summary card links to "Luyện bài có nốt này: Trống cơm". She taps it, and on the song she turns note names *off* for the first time.

Failure: in a noisy room, the mic keeps hearing nothing. After 8 s the Thổi thử step offers "Chọn đáp án thay thế" (answer by choice instead).

## Nhạc lý — MVP Lesson Slice

`[ASSUMPTION]` About 10 lessons in 4 chapters. Titles are proposals; the content needs review by someone who teaches sáo trúc.

| Chapter | Lessons (MVP) | Main exercise types |
|---|---|---|
| **Đọc khuông nhạc** (reading the staff) | 1. Khuông nhạc & khóa Sol (the staff and treble clef) · 2. Mi, Fa, Sol · 3. Đô Rê Mi ↔ C D E & quãng tám (note names and octaves) | Chọn đáp án, Thổi thử |
| **Trường độ & nhịp** (rhythm and time) | 1. Nốt đen & nốt trắng (quarter and half notes) · 2. Đếm phách, nhịp 2/4 – 3/4 – 4/4 (counting beats, time signatures) · 3. Nốt móc đơn & dấu lặng (eighth notes and rests) | Gõ nhịp, Nghe & nhận |
| **Giọng & tông sáo** (keys and flute tông) | 1. Dấu thăng, dấu giáng (sharps and flats) · 2. Tông sáo là gì? Sáo Rê vs sáo Đô (what a flute's tông is) | Chọn đáp án, Thổi thử |
| **Kỹ thuật sáo** (flute technique) | 1. Bảng bấm & bịt nửa lỗ (fingering chart and half-holing) · 2. Láy, luyến, vuốt, rung — nghe & nhận (ornaments, listen and identify) | Thổi thử, Nghe & nhận (ornaments are not graded by mic; ornament detection is post-MVP) |

Lessons use the user's flute profile (tông, 6 or 10 holes), so fingering and "Thổi thử" targets always match the flute in their hands.

## Post-MVP Hooks

These are not designed here. They are reserved slots, so the MVP IA doesn't block them later (brainstorm order):
1. **First-Sound coach**: grows from the Tuner's "only air" state and Flow 1 steps 3–5.
2. **Know-your-flute onboarding**: extends First-run setup (auto key detection, fingering-name mode).
3. **Truyền khẩu echo mode**: a 4th mode on the Song mode switch.
4. **Folk-song skill path**: Library gains a "Lộ trình" (learning path) tab. It should interleave Nhạc lý lessons with songs, so the theory content is reused rather than duplicated.
5. **Ornament detection**: new feedback glyphs for láy / luyến / vuốt / rung.

## Open Questions

- Final fingering chart from Hong Quan. Until it arrives, fingering diagrams in the mocks use a placeholder chart.
- `[ASSUMPTION]` That a starter song library ships. It needs confirmation and a list of songs that are truly public domain.
- Who writes and reviews the Nhạc lý lesson content (needs a sáo trúc teacher's eye).
- Whether the "Chậm rãi" preference and large-text mode should be a single "Chế độ người lớn tuổi" (senior mode) toggle.

Visual references: [key screens mockup](mockups/key-screens.html) · [interactive prototype](mockups/prototype.html). If a mockup and this document disagree, this document wins.
