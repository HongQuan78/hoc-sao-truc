# Success-signal checklist (manual)

The SPEC success signal on real hardware: a learner with a sáo tông Rê and no help goes through first-run setup, a starter song in Chờ (Wait mode), Results and a one-tap drill loop, then repeats it with the network off. `e2e/success-signal.spec.ts` covers the same path with a fake mic; this checklist covers what it can't: a real flute, a real mic, installing the app, and a real offline device.

Run it on the **Cloudflare Pages preview URL** of the branch (`https://<branch>.<project>.pages.dev`). It has a trusted certificate; Chrome won't register the service worker over the self-signed dev certificate, so `npm run dev` on the LAN can't test install or offline.

Start from a clean profile: a new Chrome profile or guest window on desktop; on Android, clear the site's data first (Chrome → ⋮ → Settings → Site settings → All sites → the preview site → Clear & reset).

Do the whole checklist as a guest, without signing in: the success signal must not need an account. A guest's runs are not saved, and Results say so. (The preview URL serves the web app only, so signing in fails there. Accounts are checked by the automated tests against the Docker stack.)

Mark each step **Pass** or **Fail**. For each Fail, write what happened and link the follow-up fix.

## Run 1: desktop Chrome

Device / OS: ____________________  Chrome version: __________  Date: __________  Tester: __________

| # | Step | Expected | Pass / Fail | Notes |
|---|------|----------|-------------|-------|
| 1 | Open the preview URL. | Setup opens at "Bước 1/3". | | |
| 2 | Choose **Rê**, keep **6 lỗ**, tap **Tiếp**. | "Bước 2/3", the mic step. | | |
| 3 | Tap **Bật micro** and allow the mic. | "Bước 3/3", "Thổi một nốt bất kỳ". | | |
| 4 | Blow any steady note on the sáo Rê. | The note's name with ✓ and its fingering. | | |
| 5 | Tap **Vào thư viện**. | The Library with the starter songs. | | |
| 6 | Open **Trống cơm**. | The staff with a name under every note (Đô Rê Mi). | | |
| 7 | Choose **Chờ**, tap play (**Bắt đầu nghe**), and play the song. Miss at least one note on purpose. | The cursor waits on each note; notes turn green ✓, a missed note shows its glyph and colour. | | |
| 8 | Finish the song. | The **Kết quả** sheet: % notes right, mean cents, "—" for on time, the most-missed bars. At the bottom, "Kết quả lần này không được lưu." with **Đăng ký để lưu bài và lần luyện**. No "Lần đầu" or "Tốt nhất" line. | | |
| 9 | Tap **Luyện lại ô nhịp N**, then play. | The A–B button reads "Lặp ô N–N"; the cursor loops on that bar. | | |
| 10 | Install: click the install icon in the address bar (or ⋮ → Cast, save and share → Install page as app). | Gió Trúc opens in its own window. | | |
| 11 | In the installed app window, open DevTools (Ctrl+Shift+I) → Application → Service workers, and wait until it shows "activated and is running". Then reload once while still online (Ctrl+R), so the service worker controls the page. | The Library loads. | | |
| 12 | In the installed app, open Trống cơm and tap play in **Chờ** once. | The mic permission prompt is allowed (or the mic is already granted); the app is listening. | | |
| 13 | Go offline: in the DevTools of the installed app window (from step 11), Network → **Offline**; or turn Wi-Fi off. Reload (Ctrl+R). | The Library loads. No "offline" error. | | |
| 14 | Click **Máy đo nốt** in the left rail, then **Bài nhạc**. | Both screens load offline. | | |
| 15 | Repeat steps 6–9 offline. | Same results as online. | | |
| 16 | Open **Lần luyện** on Trống cơm. | No runs: "Chưa có lượt nào được lưu." and that signing in saves them. | | |
| 17 | Go back online and close the app. | — | | |

## Run 2: Android phone, Chrome

Phone model / Android version: ____________________  Chrome version: __________  Date: __________  Tester: __________

| # | Step | Expected | Pass / Fail | Notes |
|---|------|----------|-------------|-------|
| 1 | Open the preview URL in Chrome. | Setup opens at "Bước 1/3". | | |
| 2 | Tap **Rê**, keep **6 lỗ**, tap **Tiếp**. | "Bước 2/3". | | |
| 3 | Tap **Bật micro** and allow the mic. | "Bước 3/3". | | |
| 4 | Blow any steady note on the sáo Rê. | The note's name with ✓ and its fingering. | | |
| 5 | Tap **Vào thư viện**. | The Library, with the bottom bar (Bài nhạc, Máy đo nốt, Nhạc lý, Cài đặt). | | |
| 6 | Tap **Trống cơm**. | The staff with a name under every note; no sideways scrolling of the page. | | |
| 7 | Tap **Chờ**, tap play, and play the song with the phone propped up. Miss at least one note on purpose. | The cursor waits; notes colour live with glyphs. | | |
| 8 | Finish the song. | The **Kết quả** sheet, with "Kết quả lần này không được lưu." and **Đăng ký để lưu bài và lần luyện**. | | |
| 9 | Tap **Luyện lại ô nhịp N**, then play. | "⋯" → the A–B button reads "Lặp ô N–N"; the cursor loops on that bar. | | |
| 10 | Install: Chrome ⋮ → **Install app** (or **Add to Home screen → Install**). | A Gió Trúc icon on the home screen; it opens full screen, without the address bar. | | |
| 11 | Open the installed app once while online and wait about 10 s (the service worker installs). | — | | |
| 11a | In the installed app, open Trống cơm and tap play in **Chờ** once. | The mic permission prompt is allowed (or the mic is already granted); the app is listening. | | |
| 12 | Turn on **airplane mode** (Wi-Fi and mobile data off). | — | | |
| 13 | Close the app fully (recent apps → swipe away) and open it from the home screen. | The Library loads. | | |
| 14 | Repeat steps 6–9 offline. | Same results as online. | | |
| 15 | Open **Lần luyện** on Trống cơm. | No runs: "Chưa có lượt nào được lưu." and that signing in saves them. | | |
| 16 | Tap **Máy đo nốt** in the bottom bar, then **Bài nhạc**. | Both screens load offline. | | |
| 17 | Turn airplane mode off. | — | | |

## Result

- Desktop Chrome: ☐ all pass  ☐ follow-ups: ______________________
- Android Chrome: ☐ all pass  ☐ follow-ups: ______________________
