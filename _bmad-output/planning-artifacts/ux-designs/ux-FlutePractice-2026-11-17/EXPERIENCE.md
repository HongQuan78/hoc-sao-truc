---
name: Gió Trúc
status: final
created: 2026-11-17
updated: 2026-12-17
design: DESIGN.md
sources:
  - Kế hoạch Web App Học Sáo.md
  - _bmad-output/brainstorming/brainstorm-beyond-mvp-sao-truc-beginners-2026-11-10/brainstorm.html
  - _bmad-output/brainstorming/brainstorm-beyond-mvp-sao-truc-beginners-2026-11-10/.memlog.md
  - .working/audit-current-ui.md
  - mockups/direction-c-san-pham-hien-dai.html
---

# Gió Trúc — Experience Spine

> **2026-12-06 update (draft).** This pass prepares the app for a public release, so the scope is UI/UX only and no features are added. It redesigns every screen, laptop-first, using Direction C "Sản phẩm hiện đại". The changes: a top bar with pill tabs replaces the left rail, there is a first-time welcome, every state now has a designed treatment, and the music is engraved to MuseScore standard. The phone layout is deferred.
>
> Decisions from 2026-11-17 that this update doesn't supersede are kept as they were. Items marked `[ASSUMPTION]` fall into two groups: earlier facilitator choices that the user confirmed on 2026-11-17 (kept as traceability markers), and new 2026-12-06 choices that still need review at story time.

## Foundation

- **Product.** Gió Trúc is the public name. "FlutePractice" survives only as the repository name. It is a free, browser-based practice room for self-taught sáo trúc learners.
- **Form factor.** A responsive web app, installable as a PWA. **For this public release it is laptop and desktop first** (designed at 1440 × 900, fully specified down to 1024px wide). The tablet and phone layouts are **deferred, not redesigned**: the existing rules stay in force (see Responsive & Platform) until a later pass.
- **Stack context.** React + TypeScript + Vite. The score is rendered with OpenSheetMusicDisplay, audio uses Web Audio and AudioWorklet, and storage is IndexedDB. There is no UI component library; components follow `DESIGN.md`, whose frontmatter generates `src/ui/tokens.css` (`npm run tokens`). `DESIGN.md` defines the look; this document defines the behaviour.
- **Data posture** (2026-12-17). Accounts are optional. A guest's data lives in the browser; a signed-in learner's songs and history live only on the server and need a connection (see Online-phase Additions). Microphone audio is never recorded or uploaded. Tuner, Nhạc lý and starter songs work offline for everyone.
- **Language** (unchanged). Vietnamese is the default and English is a toggle. All strings are externalised. Note names follow their own setting, separate from the UI language.
- **Quality bar.** On a first visit, Gió Trúc should read as a real product. The current UI, as of 2026-12-06, is the reference for what to move away from (see Inspiration & Anti-patterns).

## Information Architecture

| Surface | Reached from | Purpose |
|---|---|---|
| **Welcome** (Chào mừng) `[ASSUMPTION]` | The first visit only, before Setup | Says what Gió Trúc is in one screen, shows a real engraved preview, and offers "Bắt đầu" (start, which leads to Setup) or "Bỏ qua, xem bài mẫu" (skip and see the sample songs, which leads to Library). |
| **First-run setup** (Thiết lập) | Welcome → Bắt đầu, or re-run from Settings | Three steps: pick the flute tông, allow the mic, and blow one test note with a live listening state. Steps 2 and 3 can be skipped. Hole count is fixed at 6 for now. |
| **Library** (Bài nhạc) | Home; top-bar tab 1 | The starter songs `[ASSUMPTION]` and the user's own imports, as cards. This is the global import entry point (the top-bar "Nhập bài" button) and the drop target. |
| **Import dialog** | "Nhập bài" (top bar or empty state), or dropping a file anywhere | Upload a MusicXML or MIDI file. For MIDI: pick the track, check the quantisation and the time signature. Includes a range check with a transpose suggestion. Ends in a success toast. |
| **Song** (Bài) | A song card (the whole card, or its "Luyện bài" button) | A **full-focus workspace**: the sub-header, the sheet on the stage, a floating transport dock, and a tabbed right panel (Hiển thị · Thông tin · Lần luyện). **Nghe, Chờ and Theo nhịp all happen on this one surface**: the mode switch changes behaviour, not the screen. |
| **Results** (Kết quả) | When a practice run ends on Song | A panel that rises over the stage: the score ring, three metrics and the most-missed bars. "Luyện lại" sets an A–B loop on that bar. |
| **Tuner** (Máy đo nốt) | Top-bar tab 2, or `T` | The note card (big note name, breath ribbon, pitch trail) and the fingering diagram for the detected note. |
| **Theory home** (Nhạc lý) | Top-bar tab 3, `N`, or "Học thêm" links | The "Học tiếp" (continue) card, then four chapters of lesson cards. |
| **Lesson** (Bài học) | A lesson card, or a deep link | A **full-focus** 2–5 minute lesson. The lesson bar (✕, title, stepper) replaces the top bar. |
| **Settings** (Cài đặt) | Top-bar tab 4, or the flute chip | Grouped sections with a sticky section index (see Component Patterns). |

**Shell and navigation (2026-12-06).**
- A 56px **top bar** with **pill tabs** replaces the left nav rail. From left to right: the Gió Trúc lockup (it links to Library), the tabs Bài nhạc · Máy đo nốt · Nhạc lý · Cài đặt, then on the right the **flute chip** ("Sáo Rê · 6 lỗ", which opens Settings → Sáo của bạn, your flute) and the ink **"Nhập bài"** button. The active tab is the filled pill. When Song is open, "Bài nhạc" stays the active tab.
- **Full-focus surfaces** fill the viewport, have no page scroll, and show no page chrome beyond what is listed here.
  - **Song** keeps the top bar exactly as Direction C draws it, so the other tabs stay one click away. It adds a sub-header with a back button, a breadcrumb and the score's title block (tags). `[ASSUMPTION]` Whether to hide the tabs during a running practice is an open question.
  - **Lesson** replaces the top bar with its own lesson bar (✕ to exit).
  - **Welcome and Setup** show the lockup only, with no tabs. A first-time visitor therefore never sees navigation that bounces them back to Setup (fixes audit F2).
- At most one level of dialog, sheet or popover. Results and the "Vì sao?" popover never stack.
- **Surface closure check** (unchanged). Tuner → Tuner. Import → Import dialog. Sheet and auto-play → Song in Nghe. Practice and scoring → Song in Chờ or Theo nhịp, then Results. History → the "Lần luyện" tab. Music theory → Theory home → Lesson, with "Học thêm" deep links back from practice. The first-visit explanation → Welcome.

### Screen inventory

Mocks live in `mockups/`. `mockups/key-screens.html` and `mockups/prototype.html` are from the 2026-11-17 design and are superseded by the files below. If a mock and this document disagree, this document wins.

| Surface | Route | Key-screen mock |
|---|---|---|
| Welcome → Setup steps 1–3 | `#/setup` (Welcome is step 0 `[ASSUMPTION]`; first visits are redirected here from any route) | `mockups/key-welcome-setup.html` |
| Library (with starters, with and without imports, ⋯ menu, delete confirm) | `#/library` | `mockups/key-library.html` |
| Import dialog + full-window drop zone + success toast | An overlay on the current route (opened from Library or by a global drop) | `mockups/key-import.html` |
| Settings | `#/settings` | `mockups/key-settings.html` |
| Loading, empty and error states (app load, song loading skeleton, song not found, unexpected error, offline, import errors) | `#/song/:id` (not found), any route | `mockups/key-states-errors.html` |
| Song — Nghe, loop, right panel | `#/song/:id` | `mockups/key-song-practice.html` |
| Song — Chờ: mic prompt in view, listening state, live feedback, Results | `#/song/:id` (+ Results overlay) | `mockups/key-song-wait-results.html` |
| Tuner (idle, listening, mic not allowed) | `#/tuner` | `mockups/key-tuner.html` |
| Theory home | `#/theory` | `mockups/key-theory.html` |
| Lesson (explain, Chọn đáp án, Thổi thử, done) | `#/lesson/:id` | `mockups/key-lesson.html` |

Routes are unchanged from the current build. The `giotruc.app/#/bai-nhac` URLs in the Direction C board are illustrative only.

## Voice and Tone

The voice is unchanged: a **gentle teacher (thầy hiền)**. The app calls the learner "bạn" by default. `[ASSUMPTION]` A **Xưng hô** (form of address) setting lets the learner pick bạn / anh / chị / bác / em, and every string has a `{xưng hô}` slot. Sentences are short. Each message says what happened before saying what to do, and nothing blames the learner. The brand posture lives in `DESIGN.md` → Brand & Style.

| Do | Don't |
|---|---|
| "Thổi một nốt bất kỳ — mình đang nghe." (Blow any note — I'm listening.) | "Microphone input detected." |
| "Hơi cao một chút. Thổi nhẹ hơn, hoặc xoay sáo ra ngoài." (A little sharp. Blow softer, or roll the flute outward.) | "Pitch error: +32 cents." |
| "Nốt này đúng tên nhưng cao một quãng tám — thổi nhẹ hơn." (Right note, but an octave high — blow softer.) | "Wrong note." |
| "Đúng 18/24 nốt. Ô nhịp 5 khó nhất — luyện riêng nhé?" (18 of 24 right. Bar 5 is the hardest — practise it on its own?) | "Score: 75%. Try again!" |
| "Mình chưa nghe thấy gì. Kiểm tra micro nhé." (I can't hear anything yet. Let's check the mic.) | "Error: no audio signal." |
| "Chế độ Chờ cần micro để nghe bạn thổi." (Wait mode needs the mic to hear you play.) | "Microphone required." |
| "Chưa đúng — đây là Fa, nằm giữa khe thứ nhất." (Not quite — this is Fa, in the first space.) | "Incorrect. −1 point." |
| "Đã thêm “Lý cây đa” vào Bài của bạn." (Added "Lý cây đa" to your songs.) | "Import successful!" |
| "Không tìm thấy bài này. Có thể bài đã bị xoá." (We can't find this song. It may have been deleted.) | "404 Not Found." |
| "Chưa có bài nào của bạn. Nhập bản nhạc bạn muốn tập, mình sẽ vẽ thế bấm cho từng nốt." (You don't have any songs yet. Import the music you want to practise and I'll draw the fingering for every note.) | "No data." |

- Numbers (cents, Hz) are always secondary to words. "Hơi cao" / "hơi thấp" (a little high / low) comes first.
- System copy has no exclamation-mark hype and no emoji. Celebration happens in the visuals.
- Copy never exposes unfinished work. "Bảng bấm tạm thời" (temporary fingering chart) and "sắp có" (coming soon) pills are removed from the UI (fixes audit V7 and F3). Unavailable options are hidden, not advertised.
- Instructions follow the input device. Drag-and-drop hints and keyboard hints appear only on fine-pointer devices (fixes audit L7 and L9 for desktop touchscreens).

## Component Patterns

Behaviour only. Visual specs live in `DESIGN.md` → Components.

### Shell

| Component | Use | Behavioural rules |
|---|---|---|
| Top bar + pill tabs | Every surface except Welcome, Setup and Lesson | The tabs are links (`nav` landmark, `aria-current="page"`). The lockup goes to Library. The flute chip opens Settings at "Sáo của bạn". "Nhập bài" opens the Import dialog over the current surface. |
| Sub-header | Song | The back button returns to the previous Library scroll position. Tags are read-only. The `Space` hint appears only on fine-pointer devices. |
| Right panel (tabs) | Song | **Hiển thị**: note names, fingering diagram on/off, fingering names on/off, and sheet size S/M/L. Every change applies live and is remembered globally. **Thông tin**: origin, key, time signature, tempo, source file and type, the "Thử nghiệm" note for MIDI, and the range check. **Lần luyện**: past sessions (date, mode, tempo in BPM, score), best first. The **callout slot** at the bottom shows one current status at a time, in this priority: mic needed or denied > "Đang nghe" (mini ribbon + level meter + target note) > "Đang lặp ô X–Y" > nothing. At 1024–1279px the panel becomes a drawer toggled from the sub-header. |
| Transport dock | Song | It never covers notes; the sheet reserves the clearance. Controls: Về đầu bài, play/pause, tempo −/+, mode, loop, metronome. In Chờ and Theo nhịp with the mic live, it shows the mic indicator and level meter. It is one `toolbar` with arrow-key navigation. Every icon has a tooltip with its shortcut ("Máy đếm nhịp · M"). |
| Toast `[ASSUMPTION]` | Global | One at a time, `aria-live="polite"`, auto-dismissed after 5s (it stays while hovered or focused), with at most one action. Never shown during a running practice, where it waits until the run ends. |
| Dialog `[ASSUMPTION]` | Import, delete confirm, re-run setup | Focus is trapped, `Esc` closes, focus returns to the trigger. Destructive dialogs default focus to "Huỷ" (cancel). |

### Library

| Component | Use | Behavioural rules |
|---|---|---|
| Song card | Library | **The whole card is one click target** that opens Song: a stretched link on the title, with the art well and body inside it. **"Luyện bài"** is the visible primary action and opens the same Song (in its last-used mode, Nghe by default). The ⋯ button opens a **menu**: "Ẩn" (hide) for starter songs, and "Xoá" (delete) for imports, which opens a confirm dialog with a destructive "Xoá" button and a ghost "Huỷ" (fixes audit L8 and P4). The ⋯ button and its menu sit above the card's link layer and never open the song. |
| Starter song card | Library | `[ASSUMPTION]` Public-domain dân ca with a difficulty tag (Dễ · Vừa · Khó). They can be hidden but not deleted. "Hiện bài mẫu đã ẩn (2)" (show hidden samples) appears at the end of the section when any are hidden. |
| "Bắt đầu ở đây" guidance `[ASSUMPTION]` | Library, until the first practice run is saved | The easiest starter song gets a "Bắt đầu ở đây" (start here) badge. A one-line strip under the page lead links to "Máy đo nốt" (blow your first note) and "Nhạc lý · Bài 1". It disappears after the first saved run. These are existing destinations, not new features (fixes audit F5). |
| Import dialog | Global | Steps appear only when they are needed. MusicXML goes straight to preview. MIDI adds track pick (with a preview of each track), then quantise, then time signature. Out-of-range notes are outlined, with "Dịch giọng +2" (transpose +2) or "Giữ nguyên" (keep as is). "Lưu bài" (save) closes the dialog, shows the toast "Đã thêm “{tên}” vào Bài của bạn" with **"Mở bài"** (open), and scrolls Library to the new card, which gets a 2s jade highlight (fixes audit P3). |
| Drop zone | Global (fine pointer) | Dragging a file over the window shows the full-window zone, and dropping it opens the Import dialog at preview. |

### Song and practice

| Component | Use | Behavioural rules |
|---|---|---|
| Sheet | Song | Auto-scrolls to keep the cursor in the top third. Clicking a note moves the cursor there. Dragging across bars sets an A–B loop, and the A and B flags and edges can then be dragged. `Ctrl` + scroll (or the S/M/L control) zooms. Engraving follows `DESIGN.md` → Sheet engraving standard. |
| Mode switch | Dock | **Nghe** (listen): plays flute samples, no mic. **Chờ** (wait): the cursor waits on each note until it is detected within 50c, with no tempo pressure. **Theo nhịp** (tempo): the score runs at tempo, with a one-bar count-in. Switching mode stops playback. |
| **Mic prompt in view** | Song, in Chờ or Theo nhịp without a live mic | Choosing Chờ or Theo nhịp when the mic isn't live immediately shows the prompt **attached to the top of the dock, centred on the stage, in view**: "Chế độ Chờ cần micro để nghe bạn thổi." with **"Bật micro"** (the one primary) and a ghost "Chỉ nghe mẫu" (switch back to Nghe). The sheet's bottom clearance grows by the prompt's height, so no note is covered. The panel callout repeats the status. Play or `Space` in this state starts the mic request instead of playback. Nothing renders below the score (fixes audit F6). |
| **Listening state** | Song (Chờ / Theo nhịp), Tuner, Setup step 3, Lesson Thổi thử | Whenever the mic is live, the user can see it: a mic icon, the words **"Đang nghe"**, and the **level meter** moving with the input. Below the noise gate the meter greys out, and after 8s of silence the silence hint appears (see State Patterns). On Song, the panel callout also shows the target note's name and fingering, plus the mini breath ribbon. |
| Tempo stepper | Dock | Shows the tempo as BPM ("♩ 86"), never %. It starts at the song's own tempo (the first tempo mark from the file, else 100 BPM) and ranges from 25% to 150% of it, rounded to the step. Each − / + press or `[` `]` key moves 5 BPM; long-press repeats. Below the value, "Gốc ♩ 96" shows the original tempo; tapping it resets. The value is remembered per song. |
| Loop | Dock, sheet | The dock toggle goes through three states: "Đặt điểm A" (set point A), "Đặt điểm B" (a half state showing "A: ô 1"), then "Lặp ô 1–2" with a ✕ to clear. Dragging on the sheet sets the loop directly. While a loop is active, the panel callout reads "Đang lặp ô 1–2 — kéo hai mép A, B để đổi đoạn" (looping bars 1–2 — drag the A and B edges to change the section). |
| Live note feedback | Song in Chờ / Theo nhịp | Each note is marked as it resolves (mark + coloured notehead + coloured label + result word). Clicking a marked note that isn't green opens "Vì sao?". |
| "Vì sao?" hint | A non-green note, or a bar in Results | A popover showing what was heard, the played and target fingerings side by side with the differing hole ringed, one tip, and "Học thêm". Dismissed with `Esc` or a click outside. |
| Results | End of a practice run | Rises over the stage, with the sheet still visible above it. "Đúng nhịp %" (on-time %) is scored only in Theo nhịp; after Chờ it shows "—" with "Chế độ Chờ không chấm nhịp" (Wait mode doesn't score timing). Primary: "Luyện lại ô nhịp {n}" (sets the loop and lowers the tempo to 70% of the song's tempo, rounded to 5 BPM). Secondary: "Chơi lại cả bài" (play the whole song again). `Esc` closes it and keeps the colouring. |

### Tuner, theory and settings

| Component | Use | Behavioural rules |
|---|---|---|
| Breath ribbon | Tuner, panel callout on Song, Thổi thử | Updates continuously (~90 Hz), smoothed with a 3–5 frame median. Below the gate it fades. It holds the last stable note for 600 ms after the sound stops. |
| Note card | Tuner | Shows the note name in the active naming system, the octave, Hz and cents, and the fingering diagram for the detected note. Clicking the diagram toggles the fingering name. **Idle shows "Thổi một nốt — mình đang nghe" and the level meter, never a 112px dash.** |
| Lesson card / Học tiếp | Theory home | Every lesson is open, with a suggested order but no locking. Clicking anywhere on a card opens its lesson. "Học tiếp" resumes at the saved step. |
| Lesson stepper | Lesson | "Tiếp" (next) moves forward. `←` goes back to the nearest explanation step, and "Tiếp" then returns the learner to where they were. ✕ saves the current step. |
| Exercise: Chọn đáp án | Lesson | 2–4 large options (keys `1`–`4`). **A wrong pick reveals the right answer with a one-line why and enables "Tiếp". The copy explains; it does not also say "Thử lại"** (fixes audit P5). There's no score penalty. A right pick shows ✓ and enables "Tiếp". |
| Exercise: Thổi thử | Lesson | Reuses Tuner detection and the Wait-mode rules (target within 50c; ↑8 / ↓8 reported separately). Shows the listening state, a mini ribbon and the target fingering. The footer row has "Bỏ qua" (skip) on the left and "Tiếp" on the right, which becomes enabled after success or skip (fixes audit O3). |
| Exercise: Gõ nhịp | Lesson | Tap the pad or press `Space` along with a visual and audible metronome, judged within ±100 ms (relaxed at slow tempo). One count-in bar, then 2–4 bars. |
| Exercise: Nghe & nhận | Lesson | Plays a short sample, which can be replayed any number of times. The learner picks what they heard. The answer is also shown on a staff or diagram. |
| "Học thêm" link | "Vì sao?", note-label long-press, Results | A deep link to the matching lesson. |
| Settings sections `[ASSUMPTION]` | Settings | Sections, in index order: **Sáo của bạn** (flute profiles, tông as choice tiles, A4); **Hiển thị nốt** (naming, octave numbers, accidentals, fingering names, hole diagram); **Micro & âm thanh** (noise gate, latency calibration); **Giao diện** (theme Ngày / Đêm / Theo máy as a segmented control, large text as a switch, language, xưng hô); **Thiết lập lại** (re-run setup, reset data, both behind confirm dialogs); **Giới thiệu** (about: version and the data-posture sentence "Không ghi âm, không tải lên"). The native `<select>` is replaced by choice tiles or segmented controls (fixes audit L6). |

## State Patterns

Every surface has a designed loading, empty and error treatment. **Loading uses skeletons that match the final layout, so nothing jumps.** A skeleton appears only if loading takes longer than 150 ms, and once shown it stays for at least 300 ms. `[ASSUMPTION]` The real content replaces the skeleton in the same boxes.

### Global

| State | Treatment |
|---|---|
| App boot / route chunk loading | The top bar renders at once. The content area shows the target surface's skeleton. No bare "Đang tải…" text anywhere (fixes audit P1). |
| Unexpected error `[ASSUMPTION]` | A centred full-page empty state: "Có lỗi khi mở trang này." with "Tải lại" (reload, primary) and "Về thư viện" (back to Library, ghost). |
| Offline | Works as normal. Only "Tải bài mẫu" (download starter songs) is disabled if it hasn't been cached, with its reason shown inline. |
| Update available | A toast: "Có bản mới." with "Tải lại". |
| Long continuous practice | After 20 min of continuous blowing, a toast: "Nghỉ một chút cho đỡ chóng mặt nhé." (Take a short break so you don't get dizzy.) Held until the run ends. |

### Per surface

| Surface | Loading | Empty | Error and edge states |
|---|---|---|---|
| **Welcome / Setup** | Static; nothing to load. | — | **Step 1:** "Tiếp" is disabled with the visible reason "Chọn tông sáo để tiếp tục" (pick your flute's key to continue). **Step 2, mic denied:** browser-specific steps (Chrome, Safari, Edge), "Thử lại" and "Bỏ qua bước này" (skip this step); Library stays reachable. **Step 3, only air:** "Mới có tiếng gió — thử che bớt lỗ thổi bằng môi dưới." (Only air so far — try covering more of the blow hole with your lower lip.) **Step 3, silence for 8s:** "Mình chưa nghe thấy gì. Thổi mạnh hơn chút, hoặc chỉnh ngưỡng ồn." (I can't hear anything yet. Blow a bit harder, or adjust the noise gate.) Step 3 always shows the listening state and level meter (fixes audit F4). |
| **Library** | Four card skeletons per section, at the real card size. | **No imports:** the "Bài của bạn" section shows the empty-state well with formats, "Nhập bài", and the MuseScore tip. **All starters hidden:** the "Hiện bài mẫu đã ẩn" link. | **Storage blocked or full:** an inline banner above the sections with the reason; nothing is lost. **Delete:** a confirm dialog. |
| **Import** | Parsing: a skeleton of the preview sheet with "Đang đọc bản nhạc…" (reading the score). | The drop area with formats and "Chọn file" (choose file). | **Bad file, larger than 5 MB, or no melody:** the reason in plain language plus "Chọn file khác" (choose another file); never a dead end. **MIDI:** "Thử nghiệm" tag plus "Nhịp có thể lệch — kiểm tra trước khi luyện." (The rhythm may be off — check it before practising.) **Out of range:** notes outlined, plus the transpose suggestion. **Saved:** toast with "Mở bài". |
| **Song** | The Song skeleton: sub-header tags, the sheet page with staff systems, the dock (disabled) and the panel, all in their final places. A spinner and "Đang chuẩn bị bản nhạc…" (preparing the score) appear under the sheet skeleton. | — | **Not found:** a centred empty state, "Không tìm thấy bài này. Có thể bài đã bị xoá." (We can't find this song. It may have been deleted.) with "Về thư viện"; the top bar stays (fixes audit P2). **Render failed:** the same pattern with "Thử tải lại" (try reloading). **Mic not live in Chờ / Theo nhịp:** the mic prompt in view. **Mic denied:** the prompt turns into steps plus "Thử lại", and "Chỉ nghe mẫu" stays available. **Noisy room:** a dismissible callout suggesting a higher noise gate. **Playback bleed (first Theo nhịp run):** "Đeo tai nghe để mình nghe rõ tiếng sáo của bạn." (Wear headphones so I can hear your flute clearly.) with "Chỉ dùng máy đếm nhịp" (metronome only) or "OK". **Too many misses in a bar:** a single "Thử chậm hơn?" chip that lowers the tempo by 20%, rounded to 5 BPM. |
| **Results** | — | **First run:** "Lần đầu — đây là điểm xuất phát của bạn." (Your first try — this is your starting point.) | **Personal best:** jade ring plus "Tốt nhất từ trước tới giờ" (your best ever). **Consistently late (~120 ms):** "Có vẻ âm thanh bị trễ. Hiệu chỉnh độ trễ?" (Looks like the audio is lagging. Calibrate latency?) |
| **Tuner** | — | **Mic not allowed:** one mic-invite empty state ("Cho phép micro để mình nghe bạn thổi." — allow the mic so I can hear you play — with "Bật micro") replaces the note card. No inert ribbon or trail is drawn (fixes audit P9). **Idle (mic live, silent):** "Thổi một nốt — mình đang nghe" plus the level meter. | **Mic denied:** steps plus "Thử lại". **Only air:** the only-air hint. **Silence for 8s:** the silence hint. **Noisy room:** a banner. |
| **Theory home** | Lesson-card skeletons. | **First visit:** "Học tiếp" suggests "Đọc khuông nhạc · Bài 1" (reading the staff, lesson 1). **Chapter complete:** ✓ plus "Thêm bài học sẽ có sau" (more lessons coming later). | — |
| **Lesson** | A body-column skeleton (illustration block plus 3 text lines). | — | **No mic:** Thổi thử becomes Chọn đáp án, with the note "Bật micro để thổi thử" (turn on the mic to try playing). **Silence for 8s:** "Chọn đáp án thay thế" (answer by choice instead). **Lesson not found:** the error empty state with "Về Nhạc lý". **Exit midway:** saved without a confirm; the card shows "Đang học · bước 3/6" (in progress, step 3/6). |
| **Settings** | A section skeleton. | — | **Re-run setup / reset data:** confirm dialogs. **Latency calibration failed:** an inline retry. |

## Interaction Primitives

Hands are on the flute, so **the keyboard and big, clear targets matter more than precise mouse work.**

- `Space`: play / pause (Song); start or stop listening (Tuner); request the mic when the Wait prompt is showing
- `Esc`: stop, and close the topmost dialog, popover or Results
- `[` / `]`: tempo −5 / +5 BPM
- `L`: set or clear the A–B loop on the current bar
- `M`: metronome on/off
- `1` `2` `3`: mode Nghe / Chờ / Theo nhịp
- `T`: open Tuner; `B`: back to Library; `N`: open Nhạc lý
- In a Lesson: `Enter` = Tiếp, `1`–`4` = answer choice, `Space` = tap in Gõ nhịp
- `←` / `→`: move the cursor one note (when stopped)

**Pointer.** Song cards and lesson cards are whole-card click targets. Hover lifts a card and shows its accent action, but **every action is also visible without hover** ("Luyện bài" and ⋯ are always drawn). Hover styles apply only on hover-capable devices, and focus rings appear only for keyboard focus.

**Motion** `[ASSUMPTION]`. Direction C defines only the skeleton shimmer (1.4s) and the spinner (0.9s).
- 120 ms for hover and press feedback;
- 180 ms for tab, segment and switch changes;
- 220 ms for dialogs, Results and the dock prompt entering (opacity plus an 8px rise);
- 150 ms cross-fade between routes.

The tuner marker glides without spring. Under `prefers-reduced-motion`: no shimmer, no rise, auto-scroll jumps per line, and the score ring doesn't animate (fixes audit P6).

**Banned:** hover-only actions, double-tap gestures, auto-play with sound before a user gesture, dialogs that open by themselves during practice, anything covering notes, and bare loading text.

## Accessibility Floor

Behavioural. Visual contrast lives in `DESIGN.md`.

- WCAG 2.2 AA on all surfaces, in both themes. `{colors.on-surface-faint}` never carries information. Jade behind text uses `{colors.primary-strong}`. The Đêm values are `[ASSUMPTION]` and must be contrast-checked before release.
- Feedback is never colour-only: mark shape + word + colour on the staff, in chips and in Results.
- **Live regions.** Tuner announces the note, then "cao" / "thấp" / "chuẩn" (high / low / in tune), at most once per second (`aria-live="polite"`). Practice announces each new bar number and a summary at the end. Toasts are polite. The listening state announces "Đang nghe" once, when the mic goes live.
- **Landmarks.** Top bar = `banner` + `nav`. Sheet = `main`. Right panel = `complementary`, with a `tablist`. Dock = `toolbar` with arrow-key navigation.
- Focus order follows reading order: top bar → sub-header → sheet → dock → panel. A "Bỏ qua tới bản nhạc" (skip to the music) link comes first.
- Every icon-only control has an accessible name and a tooltip. Disabled controls expose their reason (`aria-describedby`).
- Large-text mode (1.25×, plus one sheet zoom step) and a "Chậm rãi" (unhurried) preference (default tempo 50% of the song's tempo, rounded to 5 BPM, Wait mode as default, reduced celebration).
- Theory exercises never rely on hearing alone, and every answer is a button, never a drag.
- The app always works without the mic (Nghe mode, reading the score), so a mic failure never blocks the product.

## Responsive & Platform

| Width | Behaviour |
|---|---|
| ≥ 1440px | Page content is centred at a maximum of 1344px. Song is a full-bleed workspace: stage plus a 304px panel, with the sheet paper centred in the stage up to 1120px. |
| 1280–1439px | Same layouts. The page container shrinks fluidly, with margins never below 48px. |
| 1024–1279px | The right panel becomes a drawer, opened from a "Bảng" (panel) toggle in the sub-header. Library and theory grids go 3-up. The top-bar tabs stay labelled. |
| < 1024px | **Deferred, not redesigned.** The rules below remain in force until the phone and tablet pass. |

**Deferred tablet and phone rules (from 2026-11-17, deferred, not redesigned):**
- **768–1023px (iPad).** Bottom bar. Landscape: the score is full width, with the mini ribbon in the transport bar. Portrait: the score shows 2–3 systems per screen.
- **Below 768px (phone).** Bottom bar with the same 4 items. The transport bar shows play, tempo and "⋯" (more). Tuner is the hero on phones: the note card fills the screen.
- Song and Lesson hide the bar and show a back arrow (Lesson shows ✕).
- Every touch target is at least 44px.
- Known open defects that the deferred pass must fix: audit S1, S2, S6, L7 and P7 (see Open Questions).

**Platform.**
- iOS: the AudioContext is resumed on the first tap of any "Bật micro" or play button.
- The PWA install hint appears only after the second visit.
- The manifest, `<title>` and icons say **Gió Trúc** and use the jade tile.
- Latency calibration lives in Settings, and is suggested once after the first Theo nhịp run if timing looks consistently late.

## Inspiration & Anti-patterns

- **Lifted from MuseScore (the app and musescore.com), the primary reference.**
  - Engraving quality: thin grey staff lines, precise stems and barlines, justified systems, a single music font, and bar numbers at system starts.
  - The score as paper on a neutral stage, a clear playback cursor, and loop regions drawn on the score with draggable edges.
  - Playback controls kept off the paper.
  - Gió Trúc adds what MuseScore doesn't have: note labels and a drawn fingering diagram under every note, and feedback marks.
- **Lifted from modern product tools (Linear, Notion, Figma)** via Direction C: the top bar with pill tabs, ink primary buttons, 1px borders, a floating dark dock, a tabbed inspector panel, and skeletons in place of spinners.
- **Kept from piano-practice apps such as Simply Piano:** the wait-for-correct-note mode.
- **Kept from good guitar tuners:** a calm, smoothed meter and a pitch trail that shows steadiness.
- **Kept from Vietnamese text-tab culture:** note names under every note.
- **Anti-pattern: the Gió Trúc UI as of 2026-12-06** (see the audit). Specifically:
  - no brand anywhere;
  - a configuration form as the first screen;
  - left-hugging pages at 1440;
  - one card style and one pill for every control;
  - underlined button links;
  - fingering as rows of text circles;
  - two staff renderers;
  - a full-bar gold wash that turns into a mud-brown block in dark mode;
  - a mic prompt below the score;
  - bare "Đang tải…" text;
  - "Ẩn" as the only visible card action;
  - a 112px dash on the tuner.
- **Still rejected:** streaks, leaderboards, confetti, a red sea of mistakes (replaced by "Thử chậm hơn?"), and separate screens for listening and practice.

## Key Flows

### Flow 0: First visit from a shared link (Chị Lan, laptop, 21:30) `[ASSUMPTION]`

The user hasn't described this journey. It reuses Flow 1's persona and climax, and puts a welcome step with a skip in front. Review it at story time.

1. Lan opens a Facebook-group link. She sees **Welcome**: the Gió Trúc lockup, "Học sáo trúc ngay trên trình duyệt" (learn sáo trúc right in your browser), three short rows (an engraved score with fingering for every note, a mic that listens as you play, short theory lessons), and a real "Trống cơm" preview with fingering diagrams.
2. She has a flute, so she clicks **Bắt đầu** (start) and goes into Flow 1. *Alternative:* she's only curious, so she clicks **"Bỏ qua, xem bài mẫu"**. Library opens with the default profile "Sáo Rê · 6 lỗ" `[ASSUMPTION]` shown in the flute chip, and she can change it later in Settings. The "Bắt đầu ở đây" badge points her to "Trống cơm", and she listens in Nghe mode without any mic prompt.
3. **Climax:** in both branches, within one minute she either sees her first note recognised (Flow 1) or hears a real song with its fingering under every note. She never sees a form before she knows what the product is (fixes audit F1).

Failure: the browser blocks storage. The welcome screen still works, and Library shows the storage banner, so she can still listen to the starter songs.

### Flow 1: First note at night (Chị Lan, 35, office worker, apartment, laptop, 21:30)

1. After Welcome → **Bắt đầu**, Setup step 1 asks: "Sáo của bạn tông gì?" (What key is your flute?) She picks the **Rê** tile. "Tiếp" (next) becomes enabled.
2. Step 2: "Cho phép micro để mình nghe bạn thổi." (Allow the mic so I can hear you play.) She clicks **Bật micro** (turn on mic), and Chrome asks for permission.
3. Step 3: "Thổi một nốt bất kỳ — mình đang nghe." (Blow any note — I'm listening.) The **"Đang nghe"** indicator and the level meter are live, so she knows the app hears the room. She blows and gets only hiss. The meter moves but the ribbon stays grey: "Mới có tiếng gió — thử che bớt lỗ thổi bằng môi dưới." (Only air so far — try covering more of the blow hole with your lower lip.)
4. She adjusts her lip. A wobbly tone appears and the marker wanders through amber.
5. **Climax:** the marker settles in the green centre and a huge **Rê** appears with a check: "Đây là nốt Rê. Bạn vừa thổi được nốt đầu tiên." (This is Rê. You just played your first note.) The fingering diagram below shows all six holes covered. She switches the theme to Đêm.
6. "Vào thư viện" (go to the library) takes her to Library, where "Trống cơm" carries "Bắt đầu ở đây".

Failure: mic denied. Step 2 shows the browser-specific steps, "Thử lại" (try again) and "Bỏ qua bước này" (skip this step), and Library stays reachable.

### Flow 2: Learning a song at his own pace (Bác Hùng, 61, retiree, iPad, morning)

> The iPad layout is deferred. The behaviour below holds; the visuals of this flow will be redone in the tablet pass.

1. Bác Hùng's grandson exported "Lý cây đa" from MuseScore and sent it over Zalo. Bác Hùng drags the file onto the app, and the drop zone appears.
2. The Import preview shows the score. "Có 1 nốt thấp hơn sáo của bác." (There is one note lower than your flute can play.) He taps "Dịch giọng lên +2" (transpose up 2), then "Lưu bài" (save). The toast reads "Đã thêm “Lý cây đa” vào Bài của bạn", and he taps "Mở bài" (open).
3. Song opens with large text on. He listens in **Nghe** at ♩ 70 (the song is ♩ 96).
4. He switches to **Chờ**. The mic prompt appears right above the dock: "Chế độ Chờ cần micro để nghe bạn thổi." He taps **Bật micro**. The dock shows "Đang nghe" with the level meter, and the panel callout shows the first target, "Sol", with its fingering.
5. Bar 3: he plays Mi instead of Fa. The note gets the red square ✕ and "Sai · Mi". He taps it, and "Vì sao?" shows both fingerings side by side with the differing hole ringed: "Bác đang bịt lỗ 5 — cần mở ra." (You're covering hole 5 — it needs to be open. The exact hole depends on the final chart.)
6. **Climax:** he reaches the last note, and Results rises over the stage: "Đúng 19/24 nốt. Lần đầu — đây là điểm xuất phát của bác." (19 of 24 notes right. Your first try — this is your starting point.)

Failure: the file is MIDI with three tracks. The import adds a track-pick step that plays a preview of each track.

### Flow 3: Fixing the hard bar (Minh, 17, already plays, desktop, after school)

1. Minh opens a song he imported yesterday. Its card shows "Tốt nhất 72%", and the "Lần luyện" tab lists the run.
2. He chooses **Theo nhịp** at ♩ 85 with headphones on. The mic is already live, so the dock shows "Đang nghe". There's a count-in bar, then the cursor runs.
3. Live feedback: mostly green circles, with amber diamonds labelled "Phô +22c" on bars 9–10 and one "↑8" pill where he overblew.
4. Results: "Đúng nhịp 81%. Ô nhịp 9 khó nhất." (81% on time. Bar 9 is the hardest.) He clicks **Luyện lại ô nhịp 9**. The loop region with its A and B flags covers bar 9, the tempo drops to ♩ 65, and the panel callout reads "Đang lặp ô 9".
5. He loops it six times, watching the mini ribbon in the callout, and the amber turns green.
6. **Climax:** he presses `L` to clear the loop and taps "Gốc ♩ 96" and plays the whole song at full tempo. Results: "Tốt nhất từ trước tới giờ — 91%." (Your best ever — 91%.)

Failure: his timing is consistently late by about 120 ms. "Có vẻ âm thanh bị trễ. Hiệu chỉnh độ trễ?" (Looks like the audio is lagging. Calibrate latency?) opens calibration.

### Flow 4: Reading the staff on a lunch break (Chị Lan, phone, 12:15)

> The phone layout is deferred. The behaviour below holds.

1. Yesterday the "Vì sao?" hint offered "Học thêm: Nốt trên khuông" (learn more: notes on the staff).
2. At lunch she opens **Nhạc lý**. She finished Bài 1 last week, so "Học tiếp" says "Đọc khuông nhạc · Bài 2: Mi, Fa, Sol · 3 phút".
3. Step 1 explains, using a staff engraved like the songs, with Mi, Fa and Sol each tappable to hear it.
4. Step 2, Chọn đáp án: she taps "Fa" and gets a green ✓.
5. Step 3, Thổi thử: she's in the office, so she taps "Bỏ qua" (skip) and gets a Chọn đáp án question instead.
6. That evening she finishes. The last step hides the note names.
7. **Climax:** she reads Mi, Fa and Sol from the bare staff and plays them; each turns green. "Xong bài. Giờ bạn đọc được 3 nốt trên khuông." (Lesson done. You can now read 3 notes on the staff.) The summary links to "Luyện bài có nốt này: Trống cơm" (practise a song with these notes), and on that song she turns note names off in the Hiển thị tab.

Failure: in a noisy room the mic hears nothing. After 8s, Thổi thử offers "Chọn đáp án thay thế" (answer by choice instead).

## Nhạc lý — MVP Lesson Slice

Unchanged. `[ASSUMPTION]` About 10 lessons in 4 chapters. The titles are proposals, and the content needs review by someone who teaches sáo trúc.

| Chapter | Lessons (MVP) | Main exercise types |
|---|---|---|
| **Đọc khuông nhạc** (reading the staff) | 1. Khuông nhạc & khóa Sol (the staff and treble clef) · 2. Mi, Fa, Sol · 3. Đô Rê Mi ↔ C D E & quãng tám (note names and octaves) | Chọn đáp án, Thổi thử |
| **Trường độ & nhịp** (rhythm and time) | 1. Nốt đen & nốt trắng (quarter and half notes) · 2. Đếm phách, nhịp 2/4 – 3/4 – 4/4 (counting beats) · 3. Nốt móc đơn & dấu lặng (eighth notes and rests) | Gõ nhịp, Nghe & nhận |
| **Giọng & tông sáo** (keys and flute tông) | 1. Dấu thăng, dấu giáng (sharps and flats) · 2. Tông sáo là gì? Sáo Rê vs sáo Đô (what a flute's tông is) | Chọn đáp án, Thổi thử |
| **Kỹ thuật sáo** (flute technique) | 1. Bảng bấm & bịt nửa lỗ (fingering chart and half-holing) · 2. Láy, luyến, vuốt, rung — nghe & nhận (ornaments, listen and identify) | Thổi thử, Nghe & nhận (ornaments are not graded by mic) |

Lessons use the learner's flute profile, so fingering and Thổi thử targets always match the flute in their hands.

## Public-release Additions (2026-12-06)

The user approved these four additions for the public release (see `.memlog.md`). They are the only new behaviour in this pass; everything else is a redesign of existing behaviour. Copy in the mocks is draft `[ASSUMPTION]` until it is reviewed in each story.

| Addition | Behaviour | Mock |
|---|---|---|
| **Welcome + skip** | First visit opens Welcome (step 0 of `#/setup`) with "Bắt đầu" and "Xem bài nhạc trước". The skip, and "Bỏ qua thiết lập" on any setup step, creates the default profile "Sáo Rê · 6 lỗ" and goes to Library. Setup can be run again from Settings. | `mockups/key-welcome-setup.html` |
| **Offline indicator** | When the browser goes offline, a "Ngoại tuyến" chip appears in the top bar and a toast explains that saved songs still work. Both clear when the connection returns. Nothing else blocks, except the case in the Offline row of State Patterns. | `mockups/key-states-errors.html` |
| **Settings → Dữ liệu & giới thiệu** | Shows storage used (bar + MB), the persistent-storage state (with a button to ask for it when it is off), "Báo lỗi" (opens a prefilled issue or email link, sends nothing automatically `[ASSUMPTION]`), the app version and a "Quyền riêng tư" note saying that audio never leaves the device. No analytics are added. | `mockups/key-settings.html` |
| **Multi-part MusicXML picker** | A MusicXML file with more than one part (or voice) gets the same "Chọn bè giai điệu" step as MIDI before the preview. Each part is listed with its name, range and note count, and the one that fits the flute best is preselected `[ASSUMPTION]`. A file with one part skips the step. | `mockups/key-import.html` |

## Online-phase Additions (2026-12-17)

Accounts, a server library, Community and the sheet editor (SPEC CAP-15–CAP-20, stories 40–49). Laptop first, same Direction C system: no new visual language, only new surfaces built from existing components plus the few listed in `DESIGN.md` → Accounts, community and editor. Data rules come from `ARCHITECTURE-SPINE.md` (AD-8, AD-14, AD-17, AD-19, AD-21). Copy is draft `[ASSUMPTION]` until reviewed in each story.

### New surfaces

| Surface | Route | Reached from | Purpose |
|---|---|---|---|
| **Sign in** (Đăng nhập) | `#/signin` | Top-bar "Đăng nhập", the guest prompt, the verification link | A centred card: "Tiếp tục với Google", divider "hoặc", email, password, "Quên mật khẩu?", and "Chưa có tài khoản? Đăng ký". Lockup-only shell, like Welcome. |
| **Sign up** (Đăng ký) | `#/signup` | Sign in, the guest prompt, guest Results | Google first, then display name, email, password (rule shown before typing, not after failing). Ends on **"Kiểm tra email"**: the address, "Gửi lại" (resend, 60s cooldown) and "Sai email? Đăng ký lại". |
| **Reset password** | `#/reset` | "Quên mật khẩu?", the reset mail link | Step 1 asks for the email and always answers "Nếu email này có tài khoản, mình đã gửi link đặt lại." (never reveals whether an account exists). Step 2, from the link, sets the new password and signs in. |
| **Moving your songs** `[ASSUMPTION]` | Overlay after the first sign-in on a device with guest data | Automatic (spine AD-18) | A non-dismissable progress card over the dimmed app: "Đang chuyển {n} bài và lịch sử luyện tập vào tài khoản…" with a progress bar. Done → toast "Đã chuyển {n} bài vào tài khoản." Failure → a toast "Chưa chuyển xong — bài vẫn còn trên máy, mình sẽ thử lại lần sau." While moving, "Bài của bạn" shows card skeletons. |
| **Community** (Cộng đồng) | `#/community` | Top-bar tab 5, `C` | Newest-first grid of **post cards** (4-up at 1440), infinite scroll with "Xem thêm" as fallback. No search or filters in this phase `[ASSUMPTION]`. Open to guests. |
| **Post** (Bài đăng) | `#/post/:id` | A post card | The Song workspace (sheet, dock with Nghe · Chờ · Theo nhịp, Results) with a fourth panel tab **Bài đăng** first: author display name, published date, "Thích" with count, **"Lưu về bài của tôi"** (the one primary), then comments. Runs here are never saved (spine AD-21); see State Patterns. |
| **Editor** (Soạn bản nhạc) | `#/editor/:id`, `#/editor/new` | Song sub-header "Sửa bản nhạc", the card ⋯ menu, "Thêm bài" → "Viết bài mới" | A full-focus workspace like Song: sub-header (back, inline-editable title, save state, Hoàn tác / Làm lại, ink **"Lưu"**), the **note-input bar** above the stage, the sheet paper, the transport dock (play, tempo, metronome only) and a right panel with tabs **Ký hiệu** (palette) · **Bài** (title, key, time, tempo) · **Phiên bản** (revisions, read-only list). |
| **New song dialog** | Over Library | "Thêm bài" → "Viết bài mới" | Titled "Viết bài mới": Tên bài, Giọng (choice tiles in two groups, "Hợp với Sáo Rê" first, then "Giọng khác"), Nhịp (2/4, 3/4, 4/4, 6/8 tiles), Tốc độ (♩ stepper, default 90 `[ASSUMPTION]`). "Tạo bài" opens the editor with four empty bars. |
| **Publish dialog** | Over Song | Song sub-header "Đăng lên Cộng đồng" (own songs only) | Preview of the first system, title, the sentence "Mọi người sẽ thấy bài này với tên {displayName}.", and a required checkbox "Mình có quyền chia sẻ bản nhạc này (tự soạn, dân ca, hoặc đã được phép)." `[ASSUMPTION]` pending the spec's copyright question. "Đăng bài" → toast "Đã đăng lên Cộng đồng." with "Xem bài đăng". |

### Shell changes

- **Top bar.** Tabs become Bài nhạc · Máy đo nốt · Nhạc lý · **Cộng đồng** · Cài đặt. On the right: the flute chip, then the ink button **"Thêm bài"** (replaces "Nhập bài"), opening a menu "Nhập file…" / "Viết bài mới" `[ASSUMPTION]`, then the **account control**: a ghost "Đăng nhập" for guests, or a 32px initials avatar for signed-in users (no photos, spine AD-17).
- **Account menu.** Name and email at the top, then "Bài của tôi" (Library), "Bài đã đăng" (Community filtered to mine `[ASSUMPTION]`), "Cài đặt", divider, "Đăng xuất". Signing out needs no confirm unless an editor has unsaved changes; it returns to Library as a guest with the toast "Đã đăng xuất."
- **Guest gating.** For a guest, "Thêm bài", "Lưu về bài của tôi", "Thích", the comment box and "Sửa bản nhạc" stay visible and open the **guest prompt**, never a disabled control.
- **Offline, signed in.** The "Ngoại tuyến" chip shows and the avatar greys out with the tooltip "Ngoại tuyến — bài của bạn sẽ hiện khi có mạng". Tuner, Nhạc lý and starter songs work on the default flute profile; nothing is saved.
- **Settings** gains a **Tài khoản** section first for signed-in users: display name (editable), email (read-only), "Đổi mật khẩu" (email accounts only), "Đăng xuất". Account deletion waits for the spec's privacy decision.

### Component patterns

| Component | Use | Behavioural rules |
|---|---|---|
| Guest prompt | Any gated action | A dialog whose title names the action: "Đăng nhập để lưu bài", "…để thích bài này", "…để bình luận", "…để soạn bài". One line on why, "Tiếp tục với Google" and "Đăng nhập bằng email" (primary pair), ghost "Để sau". After signing in, the user returns to the same route and the action is **not** replayed automatically `[ASSUMPTION]`. |
| Auth form | Sign in, sign up, reset | Labels above fields, errors inline under the field after blur or submit, never toasts. Password show/hide toggle. Submit shows a spinner in the button and keeps its width. "Email hoặc mật khẩu chưa đúng." for any failed sign-in. Unverified email: "Email chưa được xác nhận." with "Gửi lại email". Too many tries: "Thử lại sau ít phút nhé." |
| Post card | Community | Same anatomy as the song card: art well with the engraved opening bars; title; "bởi {displayName}" in `body-sm`; meta row (key · time · ♩); footer with a heart icon and a comment icon, each with its count, as read-only stats, a full-width **"Luyện bài"** and ⋯ (Lưu về bài của tôi, and for the author: Cập nhật bài đăng, Gỡ bài đăng). Whole card opens the post. |
| Reaction | Post panel | One **"Thích"** toggle with count `[ASSUMPTION]` (the spec leaves like vs emoji set open; the toggle can grow into a picker). Optimistic: count changes at once and rolls back with a toast on failure. |
| Comments | Post panel | A "Bình luận ({n})" header, oldest first, the composer pinned at the bottom of the panel (label "Bình luận của bạn", placeholder "Viết bình luận…", hint "Ctrl + Enter để gửi"). Plain text, line breaks kept, links not linkified `[ASSUMPTION]`. 1000-character cap, counter appears from 900. `Ctrl+Enter` sends. Own comments have ⋯ → "Xoá" with confirm. Each comment: display name, relative time ("2 giờ trước"), body. |
| Published state | Own Song sub-header | A tag "Đã đăng". When the song has a newer revision than the post: "Có thay đổi chưa đăng" plus "Cập nhật bài đăng", which republishes the latest revision into the same post. "Gỡ bài đăng" (card ⋯ or account → Bài đã đăng) asks to confirm and says comments and reactions are removed; saved copies stay with their owners. |
| Note-input bar | Editor | A toolbar row above the stage (in lyric entry its right end shows "Space: nốt tiếp · - : nối âm tiết · Esc: xong"): the input-mode toggle **"Nhập nốt (N)"**, durations 1–7 as buttons with their key, dot, rest, tie, accidentals ♭ ♮ ♯, triplet, and "Lời (Ctrl+L)". The active duration is the filled segment. Every button shows its shortcut in its tooltip. |
| Editor canvas | Editor | **Keyboard-first like MuseScore.** Outside input mode, arrows move the selection by note and `Ctrl+←/→` by bar; `Shift` extends it. In input mode, the next note goes at the input cursor (a jade caret on the staff). Each entered note plays briefly through the flute samples `[ASSUMPTION]`. Clicking a note selects it; double-click a lyric to edit it. Over-full bars split the note with a tie (spine AD-19). Note names and fingering under notes follow the Hiển thị settings, as on Song. |
| Palette | Editor panel "Ký hiệu" | Collapsible groups: Trường độ, Dấu hoá, Nối & luyến, Liên ba, Giọng & nhịp, Tốc độ, Nhắc lại & volta, Cường độ, Lời. The panel bottom holds the key-hint strip: A–G with their names in the song's key ("Theo giọng Rê trưởng · F♯ C♯"). Clicking an item applies it to the selection; with nothing selected it explains "Chọn nốt trước". |
| Save | Editor | Explicit: "Lưu" or `Ctrl+S` saves a new revision; beside "Lưu" the sub-header reads "Đã lưu · bản {n}" or "Chưa lưu". No autosave (each save is a revision) `[ASSUMPTION]`. Leaving with unsaved changes asks "Lưu thay đổi trước khi rời?" (Lưu / Không lưu / Huỷ). An app update never reloads an unsaved editor. |
| Revisions | Editor panel "Phiên bản" | Read-only list: "Bản 3 · hôm nay 21:40", newest first, with the one played most recently marked. Restoring an old revision is out of scope `[ASSUMPTION]`. |

### Interaction primitives (editor)

Inside the editor, the global single-letter shortcuts (`T`, `B`, `N`, `C`, `1`–`3`, `L`, `M`) are off; `Space` plays or pauses from the selection.

- `N`: enter or leave note input; `Esc`: leave input, then clear selection
- `1`–`7`: duration (64th … whole, MuseScore order); `.`: dot; `0`: rest
- `A`–`G`: note by letter, placed nearest the previous note; the palette shows the Đô Rê Mi name beside each letter for learners who read solfège
- `↑` / `↓`: semitone; `Ctrl+↑` / `Ctrl+↓`: octave; `+`: tie; `S`: slur; `Ctrl+3`: triplet
- `Ctrl+L`: lyric on the selected note; in lyric entry `Space` moves to the next note, `-` adds a syllable hyphen, `Esc` leaves
- `Ctrl+Z` / `Ctrl+Y`: undo / redo; `Delete`: turn the selection into rests; `Ctrl+S`: save

### State patterns

| Surface | Loading | Empty | Error and edge states |
|---|---|---|---|
| **Sign in / up / reset** | Button spinner only. | — | Inline field errors (above). **Google popup blocked or cancelled:** stays on the page, "Đăng nhập Google chưa xong — thử lại nhé." **Link expired:** "Link đã hết hạn." with "Gửi link mới". |
| **Library (guest)** | As today. | **"Bài của bạn" for a guest:** the empty-state well: "Đăng nhập để lưu bài của bạn và mở trên mọi máy." with "Đăng nhập". Starters stay. Guest songs from before the online phase show as today until they are moved. | — |
| **Library (signed in, offline)** | — | "Bài của bạn cần kết nối mạng. Bài mẫu, Máy đo nốt và Nhạc lý vẫn dùng được." | — |
| **Community** | Post-card skeletons. | "Chưa có bài đăng nào. Bạn có thể là người đầu tiên chia sẻ." with "Viết bài mới" (guest prompt for guests). | **Offline:** "Cộng đồng cần kết nối mạng." **Load failed:** inline retry at the end of the grid. |
| **Post** | The Song skeleton plus a panel skeleton. | **No comments:** "Chưa có bình luận." | **Removed:** "Bài đăng này đã được gỡ." with "Về Cộng đồng". **Results, guest:** "Kết quả lần này không được lưu." with "Đăng ký để lưu bài và lần luyện". **Results, signed in:** "Lần luyện trên bài đăng không được lưu — lưu bài về để theo dõi tiến bộ." with "Lưu về bài của tôi". **Sending too fast:** "Bạn gửi hơi nhanh — đợi một chút rồi thử lại." |
| **Editor** | The Song skeleton with the note-input bar. | **New song:** four empty bars, input mode on, the caret on bar 1, hint "Gõ A–G để thêm nốt, 1–7 để chọn trường độ." | **Save failed (offline):** keep editing, sub-header "Chưa lưu được — mất kết nối" with "Thử lại"; nothing is lost while the tab stays open. **File with several parts or voices:** notice "Bài này có nhiều bè — mình sẽ mở bè giai điệu để sửa." then a melody-only copy. **Starter song:** "Sửa bản nhạc" creates a copy in Bài của bạn first `[ASSUMPTION]`. |
| **Any (session expired)** | — | — | Toast "Phiên đăng nhập đã hết — đăng nhập lại để lưu." The app returns to guest mode; an open editor keeps its unsaved changes and offers "Đăng nhập" `[ASSUMPTION]`. |

### Accessibility additions

- Auth forms: real `<label>`s, `autocomplete` (`email`, `current-password`, `new-password`), errors linked with `aria-describedby`, focus moves to the first invalid field on submit.
- The editor is fully keyboard-operable; the selection and input caret are announced ("Rê, nốt đen, ô 3"); palette groups are a `tree`; the canvas exposes the current bar and note through a live region at most once per second.
- Comments are a list with each author and time in the accessible name; the composer has a visible label and character counter announced from 900.

### Key flows

#### Flow 5: Keeping her songs (Chị Lan, laptop, 21:30, then the office PC next day)

1. Lan has three imported songs and two weeks of history as a guest. Her Library shows "Đăng nhập để lưu bài của bạn và mở trên mọi máy." She clicks **Đăng nhập** → "Đăng ký".
2. She types her name, email and a password; "Kiểm tra email" shows her address. She opens the mail on her phone and taps the link.
3. The laptop tab shows Sign in with "Email đã được xác nhận." She signs in.
4. The **moving** card appears: "Đang chuyển 3 bài và lịch sử luyện tập vào tài khoản…" — two seconds later the toast says "Đã chuyển 3 bài vào tài khoản." The initials "L" sit in the top bar.
5. **Climax:** next day at lunch she signs in on the office PC. "Lý cây đa" is there with "Tốt nhất 72%".

Failure: the Wi-Fi drops during the move. "Chưa chuyển xong — bài vẫn còn trên máy, mình sẽ thử lại lần sau." Next start, the move finishes on its own.

#### Flow 6: Writing his teacher's song (Minh, 17, desktop, evening)

1. Minh's club teacher gave him "Bèo dạt mây trôi" handwritten. He clicks **Thêm bài → Viết bài mới**, types the title, picks **Rê trưởng**, **2/4**, ♩ 72, and clicks "Tạo bài".
2. The editor opens with input mode on. He presses `5` for a quarter note, then types `D` `E` `F` — each note sounds as it lands, and "Rê Mi Fa♯" appears under the notes.
3. He wrote a G where the teacher wrote G♯: `←`, `↑`. A tied note across the bar line happens by itself when he types a half note on beat 2.
4. `Ctrl+L`, he types the lyric "Bèo dạt mây trôi", `Space` between syllables. `Ctrl+S`: "Đã lưu · bản 1".
5. He clicks back to the song, plays it in **Chờ** to check, finds a wrong bar, fixes it — "Đã lưu · bản 2".
6. **Climax:** "Đăng lên Cộng đồng", he ticks "Mình có quyền chia sẻ…" (it's a dân ca), "Đăng bài". The toast offers "Xem bài đăng", and his song is first on Cộng đồng.

Failure: he leaves with unsaved changes; "Lưu thay đổi trước khi rời?" saves him.

#### Flow 7: Finding a song (Bác Hùng, 61, laptop, morning)

1. Bác Hùng is not signed in. He opens **Cộng đồng** and sees "Bèo dạt mây trôi · bởi Minh".
2. He opens the post, listens in **Nghe**, then practises in **Chờ**. Results: "Đúng 15/20 nốt. Kết quả lần này không được lưu." with "Đăng ký để lưu bài và lần luyện".
3. He clicks it and chooses **"Tiếp tục với Google"**. He is back on the same post, signed in.
4. He clicks **"Lưu về bài của tôi"** — toast "Đã lưu “Bèo dạt mây trôi” vào Bài của bạn." with "Mở bài". He taps **Thích** and writes "Cảm ơn cháu Minh, bài hay quá."
5. **Climax:** from his own copy he practises again; this run shows in Lần luyện, and Minh sees one like and one comment on his post.

Failure: he opens the post after Minh unpublished it: "Bài đăng này đã được gỡ." His saved copy, had he saved it, would still be in Bài của bạn.

### Screen inventory additions

| Surface | Route | Key-screen mock |
|---|---|---|
| Sign in, sign up, check email, guest prompt, moving your songs | `#/signin`, `#/signup` (+ overlays) | `mockups/key-auth.html` |
| Community grid, post workspace with Bài đăng panel and comments, publish dialog, removed post, guest Results | `#/community`, `#/post/:id` | `mockups/key-community.html` |
| Editor (input mode, palette, lyrics), new song dialog | `#/editor/:id`, `#/editor/new` | `mockups/key-editor.html` |
| Reset password, account menu, Settings → Tài khoản, Published-state tags | — | Spine only `[ASSUMPTION]`: built from existing auth form, dialog, menu and settings section patterns. |


## Post-MVP Hooks

Unchanged. These are not designed here; they are reserved slots so the IA doesn't block them later.
1. **First-Sound coach**: grows from the Tuner's "only air" state and Flow 1 steps 3–5.
2. **Know-your-flute onboarding**: extends Welcome and Setup.
3. **Truyền khẩu echo mode**: a 4th segment on the dock's mode control.
4. **Folk-song skill path**: a "Lộ trình" (learning path) section in Library that interleaves Nhạc lý lessons with songs.
5. **Ornament detection**: new feedback marks for láy / luyến / vuốt / rung.

## Open Questions

**Carried over from 2026-11-17:**
- The final fingering chart from Hong Quan. Diagrams use the placeholder chart until it arrives, and the UI must not label it "tạm thời" (temporary).
- `[ASSUMPTION]` That a starter library ships, and which songs are truly public domain.
- Who writes and reviews the Nhạc lý lesson content.
- Whether "Chậm rãi" and large-text mode should become a single "Chế độ người lớn tuổi" (senior mode) toggle.

**New on 2026-12-17:**
- Reactions: a single "Thích" is drawn; the spec may choose an emoji set.
- The publish copyright checkbox and its wording wait for the spec's moderation and copyright decision.
- Account deletion and data export in Settings → Tài khoản wait for the privacy decision.
- Community search and filters, and restoring an old revision, are out of scope for this phase.

**New on 2026-12-06:**
- **The phone and tablet pass is deferred.** These audit findings stay unresolved until it happens: S1 (the phone sheet is clipped), S2 (the sheet slides sideways during phone playback), S6 (wasted width on phone engraving), L7 (drag instructions inside the phone import dialog), P7 (unlabelled icons in the phone "⋯" dialog) and the phone half of L2 (the sticky hover pill on the bottom bar; the rule "hover only on hover-capable devices" already covers it).
- Should Song hide the top-bar tabs while a practice run is active, for an even fuller focus? Direction C keeps them visible.
- 10-hole flutes: the drawn diagram covers 6 holes only. The 10-hole option stays hidden until the chart and the diagram exist (audit F3).
- A visitor who doesn't know their flute's tông (audit F1's second point). Welcome's skip path avoids the form, but Setup has no "Mình chưa biết" (I don't know) option. Adding one would be a feature, so it is out of scope for this pass.
- Whether OSMD can meet the engraving standard (SMuFL font, label and fingering rows, cursor limited to the staff band, justified systems), or whether parts of the sheet need a custom SVG layer. To be resolved by the architecture and story work.
- Imported songs are titled from the file name (audit O1, low). Editing the title would be a feature; deferred.
- The Đêm palette is derived, not designed. It needs a visual review before release.
